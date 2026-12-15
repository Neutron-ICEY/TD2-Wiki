"""Build and serve the Wiki loadout calculators on loopback."""
import argparse
from collections import defaultdict
import errno
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import unquote, urlsplit
import webbrowser

from PIL import Image

from tools.search_index import search_index
from tools.asset_import.native_icons import native_binding
from tools.equipment.native import parameter
from tools.equipment.weapons_native import WeaponNative
from tools.skills.media import Media, mask, png, sprite_id
from .__main__ import ROOT, OUTPUT, SCOPE
from .combat_catalog import COMBAT
from .prototype_view import VIEW
from .threat_catalog import DEST as THREAT, validate_projection
from .armor_picker import armor_picker

# A review can keep its existing loopback server live while another build is inspected.
OUTPUT_NAME = os.environ.get('TD2_WIKI_UI_OUTPUT', 'damage-simulator-wiki-ui')
if not re.fullmatch(r'damage-simulator-wiki-ui(?:-[a-z0-9]+)*', OUTPUT_NAME):
    raise ValueError('Invalid Wiki simulator build directory name')
DEST = ROOT / 'dist' / OUTPUT_NAME
UI_DIR = ROOT / 'simulator/wiki-ui'
REGISTRY = ROOT / 'publishing/registry.json'
RECORDS = ROOT / 'data/equipment/records.json'
EXOTIC_TALENTS = ROOT / 'data/exotic-gear/talents.json'
BRAND_TALENTS = ROOT / 'data/brand-sets/talents.json'
WEAPON_NAVBOX_TALENTS = ROOT / 'data/equipment/weapon-navbox-talents.json'

UI_ICON_RELS = {
    'slot:mask': 'equipment_slot/mask',
    'slot:chest': 'equipment_slot/chest',
    'slot:backpack': 'equipment_slot/backpack',
    'slot:gloves': 'equipment_slot/gloves',
    'slot:holster': 'equipment_slot/holster',
    'slot:kneepads': 'equipment_slot/kneepads',
    'core:red': 'core_minor/red',
    'core:blue': 'core_minor/blue',
    'core:yellow': 'core_minor/yellow',
    'row:mod': 'equipment_row/mod_slot',
    'row:major': 'equipment_row/major_attribute',
    'row:minor': 'equipment_row/minor_attribute',
}
UI_ICON_FILENAMES = {
    'row:talent': 'TD2-UI-TalentSlot-Icon.png',
    'state:named': 'TD2-UI-Named-Icon.png',
    'state:proficient': 'TD2-UI-Proficient-Icon.png',
    'state:red': 'TD2-UI-Red-Icon.png',
    'state:blue': 'TD2-UI-Blue-Icon.png',
    'state:yellow': 'TD2-UI-Yellow-Icon.png',
    'state:gear_mod': 'TD2-UI-GearModSlot-Icon.png',
    'mod:red': 'TD2-UI-ModOffense-Icon.png',
    'mod:blue': 'TD2-UI-ModDefense-Icon.png',
    'mod:yellow': 'TD2-UI-ModUtility-Icon.png',
    'core:weapon': 'TD2-UI-CoreAttributeWeapon-Icon.png',
    'weapon:minor': 'TD2-UI-AttributeWeapon-Icon.png',
    'ammo:AssaultRifle': 'TD2-UI-ARAmmo-Icon.png',
    'ammo:Rifle': 'TD2-UI-RifleAmmo-Icon.png',
    'ammo:SniperRifle': 'TD2-UI-MarksmanAmmo-Icon.png',
    'ammo:SubMachinegun': 'TD2-UI-SMGAmmo-Icon.png',
    'ammo:LightMachinegun': 'TD2-UI-LMGAmmo-Icon.png',
    'ammo:Shotgun': 'TD2-UI-ShotgunAmmo-Icon.png',
    'ammo:Pistol': 'TD2-UI-PistolAmmo-Icon.png',
    'wmod:OpticsSocket': 'TD2-UI-ModOptics-Icon.png',
    'wmod:MuzzleSocket': 'TD2-UI-ModMuzzle-Icon.png',
    'wmod:UnderbarrelSocket': 'TD2-UI-ModUnderbarrel-Icon.png',
    'wmod:MagazineSocket': 'TD2-UI-ModMagazine-Icon.png',
    'proto:bg': 'TD2-UI-PrototypeBG-Pattern.png',
    'proto:bg2': 'TD2-UI-PrototypeBG2-Pattern.png',
    'proto:quality': 'TD2-UI-PrototypeQuality-Pattern.png',
}
SCHEMATIC_MARKER_SPRITES = (
    ('schematic:add', 'hunter/ui/spritesheets/ui_generic_menu_spritesheet_3.spritesheet', 923041048, (640, 640, 768, 768)),
    ('schematic:replace', 'hunter/ui/spritesheets/ui_generic_menu_spritesheet_3.spritesheet', 675806809, (768, 640, 896, 768)),
    ('schematic:scale', 'hunter/ui/spritesheets/ui_generic_menu_spritesheet_3.spritesheet', 815563604, (896, 640, 1024, 768)),
)


def add_equipment_talent_icons(combat, prototype, manifest, crops):
    """Bind equipment grants and set effects by native UID, including inherited sprites."""
    uids = {uid for grants in combat['grants'].values() for kind, group in grants.items()
            if kind != 'specialization' for uid in group}
    uids.update(effect['id'].rsplit('_', 1)[-1].upper()
                for item in combat['sets'].values() for effect in item['effects'] if effect['value'] is None)
    game = WeaponNative(ROOT / 'resources/game/current/raw_files')
    talents = manifest['talents']
    sheets = defaultdict(lambda: defaultdict(list))
    for uid in sorted((uids & combat['talents'].keys()) - talents.keys()):
        talent = combat['talents'][uid]
        (sheet, sid), _ = native_binding(game, {'source': talent['source'], 'uid': uid})
        key = sheet + '#' + str(sid)
        sprite = prototype['sprites'].get(key)
        if sprite:
            ref = next(iter(sprite['asset_refs']), key)
            talents[uid] = manifest['prototypeAssets'][ref]
        else:
            sheets[sheet][sid].append(uid)

    media = Media(ROOT)
    for sheet, cells in sheets.items():
        _, _, atlas = media.atlas(sheet, set(cells))
        for sid, owners in cells.items():
            if sid not in atlas:
                # This equipment talent references a missing map glyph in build 26862566.
                if owners == ['B00501356A46875E00037922C2B385C7'] and sid == -936392079:
                    talents[owners[0]] = None
                    continue
                raise ValueError(f'Missing talent sprite {sheet}#{sid} for {owners}')
            url = f'assets/talent-sprites/{Path(sheet).stem}-{sid}.png'
            if crops is not None:
                crops.setdefault(sheet, {})[sid] = (url, atlas[sid][1])
            for uid in owners:
                talents[uid] = url

    by_name = defaultdict(set)
    for uid in uids & combat['talents'].keys():
        by_name[combat['talents'][uid]['name']].add(talents.get(uid))
    for name, paths in by_name.items():
        if len(paths) == 1 and None not in paths:
            manifest['talentsByName'][name] = next(iter(paths))
        else:
            manifest['talentsByName'].pop(name, None)


def talent_display_parameters():
    game = WeaponNative(ROOT / 'resources/game/current/raw_files')
    result = {}
    for uid, talent in json.loads(COMBAT.read_bytes())['data']['talents'].items():
        indices = sorted({int(n) for n in re.findall(r'\{(\d+)\}', talent['tooltip'] or '')})
        if not indices:
            continue
        record = game.record(talent['source'], uid)
        fields = game.collection(record, 'myBonusList')[1]
        # Native placeholders index all declarations, including entries with an implicit zero.
        attributes = [f for f in fields if f['field'] == 'myAttributeUID']
        values = {}
        for i in indices:
            field = attributes[i]
            attr = game.attribute(field['raw_value'].upper())
            raw = next((f['raw_value'] for f in fields if f['context'] == field['context'] and f['field'] == 'myValue'), '0')
            values[i] = parameter({'raw': raw, 'type': attr['myBonusType'], 'round': attr.get('myRoundMode')})
        result[uid] = values
    return result


def build_asset_manifest(prototype_crops=None):
    reg_data = json.loads(REGISTRY.read_text(encoding='utf-8'))
    rec_data = json.loads(RECORDS.read_text(encoding='utf-8'))
    exotic_talents = {
        t['id']: t
        for t in json.loads(EXOTIC_TALENTS.read_text(encoding='utf-8')).get('talents', [])
    }
    entries = reg_data.get('entries', [])
    by_id = {e['id']: e for e in entries if e.get('kind') == 'assets' and e.get('source')}
    by_rel = {}
    by_filename = {}
    for e in entries:
        if e.get('kind') != 'assets' or not e.get('source'):
            continue
        src = e['source']
        if e.get('related_entity') and '/skins/' not in src:
            by_rel.setdefault(e['related_entity'], src)
        by_filename.setdefault(Path(src).name, src)

    entities = rec_data.get('entities', {})
    sets = {}
    exotics = {}
    gear_art = {}
    art_fit = {}
    weapons = {}
    english_names = {}
    for ent in entities.values():
        for collection in ent.get('collections', {}).values():
            for row in collection.get('rows', []):
                data = row.get('data', row)
                if uid := data.get('装备UID'):
                    english_names[uid.upper()] = data.get('英文原名') or data.get('英文名称') or english_names.get(uid.upper())
    referenced = set()

    def register(target_dict, key, asset_path):
        if not asset_path:
            return
        full = ROOT / asset_path
        if full.is_file() and not full.is_symlink() and not full.is_junction():
            rel = asset_path.replace('\\', '/')
            target_dict[key] = rel
            referenced.add(rel)

    for eid, ent in entities.items():
        kind = ent.get('kind')
        if kind in ('brand_set', 'gear_set'):
            logo_id = (ent.get('visuals') or {}).get('logo')
            src = by_id.get(logo_id, {}).get('source') if logo_id else None
            register(sets, eid, src)
        elif kind == 'exotic_gear':
            inventory = ent['visuals']['inventory']['asset_ref']
            register(gear_art, eid.split(':')[1].upper(), by_id[inventory]['source'])
            # The navigation emblem is separate from the inventory item art.
            src = None
            for eff in ent.get('effects') or []:
                tid = eff.get('图标')
                if tid and tid in exotic_talents:
                    aref = (exotic_talents[tid].get('icon') or {}).get('asset_ref')
                    if aref and aref in by_id:
                        src = by_id[aref].get('source')
                        break
            if not src:
                ref_id = ((ent.get('visuals') or {}).get('inventory') or {}).get('asset_ref')
                src = by_id.get(ref_id, {}).get('source') if ref_id else by_rel.get(eid)
            register(exotics, eid, src)
        elif eid.startswith('weapon:'):
            rows = ((ent.get('collections') or {}).get('武器型号资料') or {}).get('rows') or []
            for row in rows:
                data = row.get('data') or {}
                uid = (data.get('装备UID') or '').upper()
                if not uid:
                    continue
                ref_id = data.get('asset_ref')
                src = by_id.get(ref_id, {}).get('source') if ref_id else by_rel.get(eid)
                register(weapons, uid, src)
                if src and data.get('art_fit'):
                    art_fit[src] = data['art_fit']

    deployments = {}
    for kind, ref in {
        'decoy': 'skill-symbol-skill-decoy',
        'turret': 'skill-symbol-skill-turret-assault',
        'drone': 'skill-symbol-skill-drone-assault',
    }.items():
        register(deployments, kind, by_id[ref]['source'])
        if kind not in deployments:
            raise ValueError('Missing deployment icon: ' + ref)

    ui_icons = {}
    for key, rel in UI_ICON_RELS.items():
        register(ui_icons, key, by_rel.get(rel))
    for key, fname in UI_ICON_FILENAMES.items():
        register(ui_icons, key, by_filename.get(fname))
    ui_icons['star'] = 'assets/ui/star.png'
    equipped_sheet = 'hunter/ui/spritesheets/ui_inventory_equipped_spritesheet.spritesheet'
    for slot, name, origin in [('primary', 'equipped_primary', (64, 0)),
                               ('secondary', 'equipped_secondARY', (64, 128)),
                               ('sidearm', 'equipped_sidearm', (192, 0))]:
        url = f'assets/inventory/equipped-{slot}.png'
        ui_icons['equipped:' + slot] = url
        if prototype_crops is not None:
            x, y = origin
            prototype_crops.setdefault(equipped_sheet, {})[sprite_id(name)] = (url, (x, y, x + 64, y + 128))
    for key, sheet, sid, bounds in SCHEMATIC_MARKER_SPRITES:
        url = f'assets/prototype-sprites/{Path(sheet).stem}-{sid}.png'
        ui_icons[key] = url
        if prototype_crops is not None:
            prototype_crops.setdefault(sheet, {})[sid] = (url, bounds)

    # Real per-talent icons (by uppercase native UID and by Chinese talent name)
    talents_by_uid = {}
    talents_by_name = {}
    for t in exotic_talents.values():
        aref = (t.get('icon') or {}).get('asset_ref')
        src = by_id.get(aref, {}).get('source') if aref else None
        if src and t.get('native_uid'):
            register(talents_by_uid, t['native_uid'].upper(), src)
    if WEAPON_NAVBOX_TALENTS.is_file():
        wnt = json.loads(WEAPON_NAVBOX_TALENTS.read_text(encoding='utf-8'))
        for uid, rec in wnt.items():
            aref = rec.get('asset_ref') if isinstance(rec, dict) else None
            src = by_id.get(aref, {}).get('source') if aref else None
            if src:
                register(talents_by_uid, uid.upper(), src)
    if BRAND_TALENTS.is_file():
        bt = json.loads(BRAND_TALENTS.read_text(encoding='utf-8'))
        for t in bt.get('talents', []):
            aref = (t.get('icon') or {}).get('asset_ref')
            src = by_id.get(aref, {}).get('source') if aref else None
            if src and t.get('zh_name'):
                register(talents_by_name, t['zh_name'], src)
    for e in entries:
        if e.get('kind') != 'assets' or not e.get('source'):
            continue
        rel_ent = e.get('related_entity') or ''
        if rel_ent.startswith('talent/gear_effect:'):
            uid = rel_ent.rsplit('_', 1)[-1].upper()
            if len(uid) == 32:
                register(talents_by_uid, uid, e['source'])

    prototype_data = json.loads(VIEW.read_bytes())
    prototype_assets = {}
    for item in prototype_data['items'].values():
        if ref := item['asset_ref']:
            register(prototype_assets,ref,by_id[ref]['source'])
        if image := item['image']:
            register(prototype_assets,image,'resources/game/current/'+image)
    for key,sprite in prototype_data['sprites'].items():
        for ref in sprite['asset_refs']:
            register(prototype_assets,ref,by_id[ref]['source'])
        if not sprite['asset_refs']:
            sheet = sprite['sheet']
            url = 'assets/prototype-sprites/'+Path(sheet).stem+'-'+str(sprite['id'])+'.png'
            prototype_assets[key] = url
            if prototype_crops is not None:
                prototype_crops.setdefault(sheet,{})[sprite['id']] = (url,tuple(sprite['bounds']))

    combat = json.loads(COMBAT.read_bytes())['data']
    for uid, item in prototype_data['items'].items():
        sprite = prototype_data['sprites'].get(item['sprite'], {})
        ref = item['asset_ref'] or item['image'] or next(iter(sprite.get('asset_refs', [])), item['sprite'])
        if ref in prototype_assets:
            target = weapons if item['layoutType'] == 'Weapon' else gear_art
            target.setdefault(uid, prototype_assets[ref])

    # Both Hana-U chest records specify the very same male AND female appearance.
    # Only the ordinary owner's filename has a baked inventory render for that mesh.
    wizard = '40EFA9D56A9ECB1E000395BAEE0D0B53'
    hana = '4CDCE5B25A9FB7290008687A19794C5D'
    if not prototype_data['items'][wizard]['image']:
        game = WeaponNative(ROOT / 'resources/game/current/raw_files')
        item_path = 'hunter/game system data/juice/item/player_gear_chest_q_01'
        named = game.record(item_path + '_named.mitem', wizard)
        base = game.record(item_path + '.mitem', hana)
        for field in ('myMaleVisualGearName', 'myFemaleVisualGearName'):
            if not game.scalar(named, field) or game.scalar(named, field) != game.scalar(base, field):
                raise ValueError('Review the inventory render for the named Hana-U chest')
        gear_art[wizard] = gear_art[hana]
    if missing := combat['items'].keys() - gear_art.keys():
        raise ValueError(f'Missing inventory art for {sorted(missing)}')

    for source in sorted((set(gear_art.values()) | set(weapons.values())) - art_fit.keys()):
        if source not in referenced:
            continue  # Atlas fallback icons already use their sprite cell.
        with Image.open(ROOT / source) as image:
            box = image.convert('RGBA').getchannel('A').getbbox()
            if not box:
                raise ValueError('Empty inventory art: ' + source)
            left, top, right, bottom = box
            x, y = max(0, left - 2), max(0, top - 2)
            art_fit[source] = dict(width=image.width, height=image.height, x=x, y=y,
                                   w=min(image.width, right + 2) - x, h=min(image.height, bottom + 2) - y)

    picker = armor_picker(ROOT, combat, prototype_data, by_filename)
    referenced.update(row['icon'] for group in picker for row in group['rows'] if row['icon'])
    aliases = {}
    def names(*values):
        return list(dict.fromkeys(v for v in values if v))
    for w in json.loads(OUTPUT.read_bytes())['data']['weapons']:
        aliases[w['uid']] = names(w['name'], english_names.get(w['uid']))
    for group in picker:
        for row in group['rows']:
            entity = entities[combat['items'][row['uid']]['wikiId']]
            members = row['members']
            aliases[row['uid']] = names(row['name'], entity['fields'].get('套装全称'), entity['fields'].get('装备组名称'),
                entity['fields'].get('英文原名'), *(combat['items'][uid]['name'] for uid in members),
                *(english_names.get(uid) for uid in members))
    manifest = {
        'armorPicker': picker,
        'gear': gear_art,
        'artFit': art_fit,
        'prototypeAssets': prototype_assets,
        'weapons': weapons,
        'sets': sets,
        'exotics': exotics,
        'talents': talents_by_uid,
        'talentsByName': talents_by_name,
        'ui': ui_icons,
        'deployments': deployments,
        # Page titles come from the Registry so the runtime never hard-codes a Wiki address.
        'pages': {
            'guide': next(e['title'] for e in entries if e['id'] == 'site-damage-simulator-guide'),
            'threatGuide': next(e['title'] for e in entries if e['id'] == 'site-threat-calculator-guide'),
        },
    }
    add_equipment_talent_icons(combat, prototype_data, manifest, prototype_crops)
    return manifest, referenced, search_index(aliases)


def write_bytes_if_changed(payload: bytes, target: Path):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and target.read_bytes() == payload:
        return
    with NamedTemporaryFile(dir=target.parent, delete=False) as handle:
        tmp = Path(handle.name)
    try:
        tmp.write_bytes(payload)
        os.replace(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)


def information_icon(entries):
    return next(row for row in entries if row['id'] == 'td2-ui-damage-simulator-information-icon')


def assets(pages):
    files = {p.name: p for p in (ROOT / 'simulator').glob('*.mjs')}
    files.update({'threat/' + p.name: p for p in (ROOT / 'simulator/threat').glob('*.mjs')})
    if UI_DIR.is_dir():
        for p in sorted(UI_DIR.rglob('*')):
            if p.is_file() and (p.suffix in {'.mjs', '.css'}
                                or p.parent == UI_DIR / 'presets' and p.suffix == '.json'):
                rel = p.relative_to(UI_DIR).as_posix()
                prefix = 'wiki-ui/' if p.suffix in {'.mjs', '.json'} else 'sim/'
                files[prefix + rel] = p
    files['ui/search/index.mjs'] = ROOT / 'ui/search/index.mjs'
    files['wiki-ui/compatibility.mjs'] = Path(__file__).with_name('huiji') / 'native-only.mjs'
    for name in ('artwork-ready.mjs', 'header.js', 'host.js', 'loader.js', 'picker-art.mjs', 'shell.css', 'loader.css'):
        files['ui/calculators/' + name] = ROOT / 'ui/calculators' / name
    files.update({
        'assets/ui/information.png': ROOT / information_icon(pages.values())['source'],
        'sim/reader.css': ROOT / 'ui/brand-sets/brand-sets.css',
        'sim/reader.js': ROOT / 'ui/brand-sets/brand-sets.js',
        'sim/wiki-background.png': ROOT / 'assets/site/damage-simulator/TD2-UI-DamageSimulator-Background.png',
        'sim/embed.wiki': ROOT / pages['site-damage-simulator']['source'],
        'data/game-updates.json': ROOT / 'data/game-updates.json',
        'data/projection.json': OUTPUT,
        'threat/embed.wiki': ROOT / pages['site-threat-calculator']['source'],
        'data/threat.json': THREAT,
        'data/combat.json': COMBAT,
        'data/prototypes.json': VIEW,
        'data/scope.json': SCOPE,
    })
    return files


def build():
    validate_projection()
    registered = {row['id']: row for row in json.loads(REGISTRY.read_bytes())['entries']}
    files = assets(registered)
    if DEST.resolve() != ROOT.resolve() / 'dist' / DEST.name:
        raise ValueError('Build destination leaves the expected project directory')
    if DEST.exists():
        for path in [DEST, *DEST.rglob('*')]:
            if path.is_symlink() or path.is_junction():
                raise ValueError('Unexpected linked entry in build output')

    # Remove a byte-identical research dictionary left by older mixed-purpose builds.
    stale = DEST / 'compat/d2bt/reference/options.json'
    if stale.is_file():
        original = ROOT / 'simulator/compat/d2bt/reference/options.json'
        if not original.is_file() or original.read_bytes() != stale.read_bytes():
            raise ValueError('Unexpected dictionary in static output; select a fresh build directory')
        stale.unlink()
    crops = {}
    manifest, referenced, search = build_asset_manifest(crops)
    files['assets/ui/star.png'] = ROOT / 'resources/game/current/images/hunter/baked/ui/loose_icons/locstring_icons/globalevents_starfilled.png'
    files.update({rel: ROOT / rel for rel in referenced})
    for rel, src in files.items():
        if (not src.is_file() or src.is_symlink() or src.is_junction()
                or not src.resolve().is_relative_to(ROOT) or not (DEST / rel).resolve().is_relative_to(DEST)):
            raise ValueError(f'Invalid simulator input or destination: {rel}')

    # Keep the public mount URL while preserving the runtime module tree used by the optional importer.
    template = (ROOT/'wiki/templates/TD2计算器.wiki').read_text('utf8').split('<includeonly>')[1].split('</includeonly>')[0]
    html = (UI_DIR / 'index.html').read_text('utf8')
    payloads = {
        'data/picker-search.json': json.dumps(search, ensure_ascii=False, separators=(',', ':')).encode(),
        'data/talent-display.json': json.dumps(talent_display_parameters(), separators=(',', ':')).encode(),
    }
    for tool, path, entry, article_id, style in (
            ('damage', 'sim', 'app', 'site-damage-simulator', 'sim'),
            ('threat', 'threat', 'threat-app', 'site-threat-calculator', 'threat')):
        title = registered[article_id]['title']
        article = files[path + '/embed.wiki'].read_text('utf8').replace('__NOTOC__', '')
        tag = '{{TD2计算器|' + tool + '}}'
        if article.count(tag) != 1:
            raise ValueError('Invalid calculator mount: ' + tool)
        page = html.replace('<!-- calculator -->', article.replace(tag, template.replace('{{{1}}}', tool)))
        payloads[path + '/index.html'] = page.replace('{{title}}', title).replace('{{style}}', style).encode()
        payloads[path + '/app.mjs'] = f"""import {{mount}} from '../ui/calculators/host.js';
for (const root of document.querySelectorAll('[data-calculator="{tool}"]')) {{
  mount(root, async () => (await import('../wiki-ui/{entry}.mjs')).start);
}}
""".encode()
    media = Media(ROOT)
    for sheet, targets in crops.items():
        atlas, _, cells = media.atlas(sheet, set(targets), {sid: bounds for sid, (_, bounds) in targets.items()})
        for sid, (url, bounds) in targets.items():
            if cells[sid][1] != bounds or url in payloads or url in files:
                raise ValueError('Invalid or duplicate sprite crop: ' + url)
            cell = atlas.crop(bounds)
            payloads[url] = png(mask(cell) or cell.convert('RGBA'))
    allowed = files.keys() | payloads.keys()
    for group, entries in manifest.items():
        if group in ('armorPicker', 'pages'):
            continue
        paths = entries.keys() if group == 'artFit' else entries.values()
        if missing := set(paths) - allowed - {None}:
            raise ValueError(f'Unbound simulator assets in {group}: {sorted(missing)}')

    for rel, src in files.items():
        write_bytes_if_changed(src.read_bytes(), DEST / rel)
    for rel, data in payloads.items():
        write_bytes_if_changed(data, DEST / rel)
    manifest_path = 'data/assets-manifest.json'
    write_bytes_if_changed(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')).encode(), DEST / manifest_path)
    return frozenset(allowed | {manifest_path})


class StaticWikiSim(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def __init__(self, *args, allowed, research_files, **kwargs):
        self.allowed = allowed
        self.research_files = research_files
        super().__init__(*args, directory=str(DEST), **kwargs)

    def handle_one_request(self):
        # Navigation can drop an idle HTTP/1.1 connection while we await the next request line.
        self.raw_requestline = None
        try:
            super().handle_one_request()
        except ConnectionResetError:
            if self.raw_requestline is not None:
                raise
            self.close_connection = True

    def send_head(self):
        name = unquote(urlsplit(self.path).path)
        if name == '/wiki/Special:FilePath/TD2-UI-DamageSimulator-Background.png':
            name = '/sim/wiki-background.png'
        # Only the loopback research server can read the private compatibility module and dictionary.
        if name in self.research_files:
            source = self.research_files[name]
            if not source.is_file():
                self.send_error(404)
                return None
            self.send_response(200)
            self.send_header('Content-Type', self.guess_type(name))
            self.send_header('Content-Length', str(source.stat().st_size))
            self.end_headers()
            return source.open('rb')
        if name in ('/', '/sim', '/sim/', '/threat', '/threat/'):
            entry = '/threat/' if name.startswith('/threat') else '/sim/'
            if name != entry:
                self.send_response(302)
                self.send_header('Location', entry)
                self.send_header('Content-Length', '0')
                self.end_headers()
                return None
            name = entry + 'index.html'
        if name.removeprefix('/') not in self.allowed:
            self.send_error(404)
            return None
        self.path = name
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header(
            'Content-Security-Policy',
            "default-src 'self'; script-src 'self'; worker-src 'self'; "
            "connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'"
        )
        super().end_headers()

    def guess_type(self, path):
        if path.endswith('.mjs'):
            return 'text/javascript'
        return super().guess_type(path)

    def log_message(self, format, *args):
        pass


def server(port=8768):
    allowed = build()
    compat = ROOT / 'simulator/compat/d2bt'
    research_files = {}
    dictionary = compat / 'reference/options.json'
    if dictionary.is_file():
        research_files = {'/wiki-ui/compatibility.mjs': UI_DIR / 'compatibility.mjs',
            **{'/compat/d2bt/' + p.relative_to(compat).as_posix(): p
               for p in [*compat.glob('*.mjs'), dictionary]}}
        if any(not p.resolve().is_relative_to((ROOT / 'simulator').resolve()) for p in research_files.values()):
            raise ValueError('Research preview input leaves simulator directory')
    handler = functools.partial(StaticWikiSim, allowed=allowed, research_files=research_files)
    for candidate in ([0] if port == 0 else range(port, min(65536, port + 32))):
        try:
            return ThreadingHTTPServer(('127.0.0.1', candidate), handler)
        except OSError as exc:
            if not port or (exc.errno != errno.EADDRINUSE and
                            getattr(exc, 'winerror', None) not in (10013, 10048)):
                raise
    raise OSError('No available loopback port in the requested range')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('build', 'serve'), default='serve', nargs='?')
    parser.add_argument('--calculator', choices=('damage', 'threat'), default='damage')
    parser.add_argument('--port', type=int, default=8768)
    parser.add_argument('--open', action='store_true', help='Open in the default browser')
    args = parser.parse_args()
    if args.action == 'build':
        print(f'{len(build())} files -> {DEST}')
        return
    with server(args.port) as http:
        entry = 'sim' if args.calculator == 'damage' else 'threat'
        url = f'http://127.0.0.1:{http.server_port}/{entry}/'
        print(f'TD2 Wiki  {url}  (Ctrl+C to stop)', flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
