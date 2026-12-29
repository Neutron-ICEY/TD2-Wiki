"""Material catalogue for the 资源 page.

``extract``   reads the current game resources and writes ``data/materials/catalog.json``.
``generate``  projects the catalogue, Registry and brand/gear-set bindings into ``wiki/modules/TD2资源数据.lua``.
``check``     compares the module with a fresh projection without writing.

All inputs are read and the whole output rendered before any file is touched.
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from tools import generation  # noqa: E402
from tools.equipment.admission import Admission  # noqa: E402
from tools.identity import registry  # noqa: E402
from tools.prototype_topic.__main__ import lua  # noqa: E402
from tools.resource_topic import material_names  # noqa: E402
from tools.search_index import search_index  # noqa: E402

CATALOG = ROOT / 'data/materials/catalog.json'
TARGET = ROOT / 'wiki/modules/TD2资源数据.lua'
UI = ROOT / 'data/brand-sets/equipment-ui.json'
GEAR_SETS = ROOT / 'data/gear-sets/sets.json'
REGISTRY = ROOT / 'publishing/registry.json'
# English labels the shared image namer refuses as-is; the reviewed label drops the quote marks only.
NAME_REVIEW = {'83ED36DA5E8F07F0000360504E28813F': 'Walker, Harris & Co. RNGR Polymers'}

# Wiki quality classes shared with 模板:TD2材料行 (td2-material-<quality>).
QUALITY = {'Grey': 'gray', 'Green': 'green', 'Blue': 'blue', 'Purple': 'purple', 'Orange': 'high_end',
           'GearSet': 'gear_set', 'Exotic': 'exotic', 'Prototype': 'prototype', 'Yellow': 'gray'}
WEAPON_TYPES = {'Assault Rifle': '突击步枪', 'Light Machine Gun': '轻机枪', 'Marksman Rifle': '射手步枪',
                'Pistol': '手枪', 'Rifle': '步枪', 'Shotgun': '霰弹枪', 'Submachine Gun': '冲锋枪'}
SLOTS = {'Backpack': '背包', 'Chest': '护甲', 'Gloves': '手套', 'Holster': '枪套', 'Kneepads': '护膝', 'Mask': '面具'}
# Crafting recipe families → player terms. Order is the display order; every family must match one rule.
# Families are ``recipe@quality``; Exotic tiers of optimization recipes are consumed by exotic blueprints.
CRAFT_USES = [
    (r'^Crafting_(AssaultRifle|LMG|MMR|Pistol|Rifle|SMG|Shotgun|Weapons)@', 'weapon', '制作武器'),
    (r'^Crafting_(Backpack|Chest|Gloves|Holster|Kneepads|Mask|Gear)@', 'gear', '制作装备'),
    (r'^Crafting_(WM_\w+|WeaponMod)@', 'mod', '制作武器改造模块'),
    (r'^Crafting_(GM_\w+|GearMod)@', 'mod', '制作装备改造模块'),
    (r'^Crafting_(SM_\w+|SkillMod)@', 'mod', '制作技能改造模块'),
    (r'^Crafting_Brand_', 'brand', '制作品牌装备物品'),
    (r'^Crafting_GearSet_', 'gearset', '制作装备组物品'),
    (r'^Crafting_Optimization_\w+@Exotic', 'exotic', '制作奇特物品'),
    (r'^Crafting_Optimization_', 'optimization', '制作优化材料'),
    (r'^Crafting_BenchUpgrade_', None, '升级制作台'),
    (r'^Crafting_REM_', 'exotic', '转换报复行动材料'),
    (r'^Crafting_Conversion_Exo_to_Proto@', 'prototype', '兑换原型核心'),
    (r'^Crafting_Conversion_Proto_to_Exo@', 'exotic', '兑换奇特零件'),
    (r'Cache@', None, '制作贮藏箱'),
    (r'Exotic', 'exotic', '制作奇特物品'),
]
DISMANTLE = {'Gun': '武器', 'Armor': '装备', 'Gear Mods': '装备改造模块', 'Skill Mods': '技能改造模块',
             'Exotic': '奇特物品', 'Gear Set': '装备组物品', 'LMG': '轻机枪', 'SMG': '冲锋枪',
             **WEAPON_TYPES, **SLOTS}
DISMANTLE_SKIP = {'April Fools Fake Exotic'}
USE_FACETS = [('weapon', '武器'), ('gear', '装备'), ('mod', '改造模块'), ('brand', '品牌'),
              ('gearset', '装备组'), ('optimization', '优化'), ('calibration', '校准'),
              ('exotic', '奇特物品'), ('prototype', '原型')]


def extract():
    from tools.resource_topic import native
    rows = native.currencies()
    catalog, excluded = [], []
    categories = native.pouch_categories()
    for row in rows:
        group, reason = native.classify(row, categories)
        if group:
            catalog.append(dict(row, group=group))
        else:
            excluded.append(dict(uid=row['uid'], internal=row['internal'], type=row['type'],
                                 name=(row['name'] or {}).get('zh') or (row['name'] or {}).get('en'), **reason))
    uids = {r['uid'] for r in catalog}
    refs = native.references(uids)
    yields = native.dismantle_yields(uids)
    paths = set()
    crafted = native.crafted_sources(uids, paths)
    icons = native.icon_digests(catalog)
    for row in catalog:
        row['references'] = refs[row['uid']]
        row['dismantle'] = yields[row['uid']]
        row['crafted'] = crafted[row['uid']]
        icon = icons.get(row['uid'])
        if icon:
            row['icon'] = {k: v for k, v in icon.items() if k != 'image'}
    zh = native.localization('simplifiedchinese')
    terms = {key: zh[guid] for key, guid in native.TERMS.items()}
    # Perk costs name their currency by the official UI name (SHD Tech is outside the catalogue).
    currency_names = {r['uid']: (r['name'] or {}).get('zh') for r in rows}
    capacity = native.capacity(paths)
    build = native.catalog_build(paths, catalog, icons)
    for level in capacity['levels']:
        level['cost']['name'] = currency_names.get(level['cost']['currency'])
    return dict(build=build, terms=terms, groups=native.group_labels(),
                capacity=capacity, materials=catalog, excluded=excluded), icons


def grouped(n):
    return f'{int(n):,}'


def cap_text(raw, capacity):
    """Native cap as players read it: the highest holding cap once every applicable upgrade is unlocked.

    ``N + ResourcePouchCapacityFinal`` resolves to N + the formula constant; every level of the
    base-of-operations perk adds its ResourcePouchCapacityBonus. ``base`` keeps the no-upgrade value for
    the capacity section; cards show only ``text``.
    """
    if raw is None:
        return None
    match = re.fullmatch(r'(\d+)(?: \+ ResourcePouchCapacityFinal)?', raw)
    if not match:
        raise ValueError('Unreviewed cap formula: ' + raw)
    if 'ResourcePouch' not in raw:
        return dict(value=int(match[1]), text=grouped(match[1]))
    base = int(match[1]) + capacity['final_constant']
    top = base + sum(lv['bonus'] for lv in capacity['levels'])
    return dict(value=top, text=grouped(top), base=grouped(base), upgrade=True)


def capacity_section(capacity, groups):
    """Data for the 材料容量与升级 section: one row per run of groups sharing the same cap rule.

    Each group's most common cap is its rule; other caps are listed as named exceptions (page anchors).
    The perk table repeats the official level names and descriptions with their native costs.
    """
    rows = []
    for g in groups:
        caps = {}
        for item in g['items']:
            cap = item['cap']
            caps.setdefault((cap['text'], cap.get('base'), bool(cap.get('upgrade'))), []).append(item)
        main = max(caps, key=lambda k: len(caps[k]))
        exceptions = [dict(text=k[0], items=[dict(id=i['id'], name=i['name']) for i in v])
                      for k, v in sorted(caps.items(), key=lambda kv: -int(kv[0][0].replace(',', ''))) if k != main]
        rule = dict(text=main[0], base=main[1], upgrade=main[2])
        if rows and not exceptions and not rows[-1]['exceptions'] and rows[-1]['rule'] == rule:
            rows[-1]['groups'].append(g['label'])
            continue
        rows.append(dict(groups=[g['label']], rule=rule, exceptions=exceptions))
    levels = [dict(name=lv['name']['zh'], description=lv['description']['zh'], bonus=grouped(lv['bonus']),
                   cost=dict(name=lv['cost'].get('name'), amount=lv['cost']['amount']))
              for lv in capacity['levels']]
    if any(not lv['cost']['name'] for lv in levels):
        raise ValueError('Capacity perk cost currency has no official name')
    return dict(rows=rows, perk=dict(name=capacity['perk']['name']['zh'], levels=levels))


def rich(text):
    """Native colour tags → Reader spans; gear-set names keep the gear-set colour."""
    def colour(m):
        cls = 'td2-text-gearset' if m[1] == 'gearset_green' else 'td2-text-orange'
        return '<span class="' + cls + '">' + m[2] + '</span>'
    text = re.sub(r'<color name="?([a-z_ ]+)"?>(.*?)</color>', colour, text, flags=re.S)
    if re.search(r'<(?!/?span\b)[a-z]', text):
        raise ValueError('Unreviewed rich text: ' + text[:60])
    return [p.strip() for p in re.split(r'\n\s*\n', text.strip()) if p.strip()]


def dismantle_sources(rows, terms):
    """One line per dismantle family: per-quality amounts for level-40 items, chance and perk gate."""
    out, families = [], {}
    for row in rows:
        family = row['family']
        if family in DISMANTLE_SKIP or family.startswith('CQD_'):
            continue
        if family.startswith('Brand '):
            label = '拆解该品牌装备物品'
        elif family.startswith('Gear Set '):
            label = '拆解该装备组物品'
        elif family in DISMANTLE:
            label = '拆解' + DISMANTLE[family]
        else:
            raise ValueError('Unmapped dismantle family ' + family)
        amount = row['amount']
        if amount.get('myA') or amount.get('myB'):
            raise ValueError('Unreviewed level-scaled dismantle amount for ' + family)
        if label not in families:
            families[label] = dict(label=label, yields=[], perk=False)
            out.append(families[label])
        entry = families[label]
        entry['perk'] = entry['perk'] or row['perk']
        chance = row['chance'] if row['chance'] not in (None, 100.0) else None
        entry['yields'].append(dict(quality=terms[row['quality']], amount=grouped(amount.get('myC', 0)),
                                    chance=grouped(chance) + '%' if chance else None))
    for entry in out:
        chances = {y['chance'] for y in entry['yields']}
        # A chance shared by every quality is stated once for the family.
        if len(chances) == 1 and None not in chances:
            entry['chance'] = chances.pop()
            for y in entry['yields']:
                y['chance'] = None
        if len(entry['yields']) == 1 and entry['label'].startswith('拆解该'):
            entry['detail'] = '每件 ' + entry['yields'][0]['amount']
            entry['yields'] = []
        entry['perk'] = terms['perk'] if entry['perk'] else None
    return out


def owners(display):
    """Brand and gear-set entity IDs keyed by their material currency UID."""
    out = {}
    for info in display.values():
        if info.get('brand_ref'):
            out[info['native']['currency_uid'].upper()] = info['brand_ref']
    for s in json.loads(GEAR_SETS.read_text(encoding='utf-8'))['sets']:
        uid = ((s.get('material') or {}).get('currency_uid') or '').upper()
        if uid:
            out[uid] = s['id']
    return out


def project(catalog, entries=None):
    if entries is None:
        entries = registry(ROOT)
    pages = {e['related_entity']: e['id'] for e in entries if e.get('kind') == 'pages' and e.get('related_entity')}
    files_by_sha, files_by_uid, asset_ids = {}, {}, {}
    for e in entries:
        if e.get('namespace') != 6:
            continue
        title = e['title'].split(':', 1)[1]
        asset_ids[title] = e['id']
        if e.get('content_sha256'):
            files_by_sha.setdefault(e['content_sha256'], title)
        for line in (e.get('naming') or {}).get('evidence', []):
            for uid in re.findall(r'\b([0-9A-F]{32})\b', line.upper()):
                files_by_uid.setdefault(uid, title)
    display = json.loads(UI.read_text(encoding='utf-8'))['material_display']
    owner = owners(display)
    aliases = {row['native']['currency_uid']: row['aliases'] for row in display.values() if row.get('aliases')}
    groups = {g['key']: dict(key=g['key'], label=g['label'], items=[]) for g in catalog['groups']}
    labels = set()
    names = material_names(catalog, Admission.load(ROOT))

    def anchor(uid):
        return dict(id='material-' + uid.lower(), name=names[uid])

    makes = {}
    for m in catalog['materials']:
        for craft in m['crafted']:
            for uid in craft['inputs']:
                makes.setdefault(uid, [])
                if m['uid'] not in makes[uid]:
                    makes[uid].append(m['uid'])
    for m in catalog['materials']:
        name = m['name'] or {}
        zh, en = name.get('zh'), name.get('en')
        if not (zh or en):
            # No official name: kept out of the page and listed in the completeness report.
            continue
        desc = (m['description'] or {}).get('zh')
        refs = m['references']
        facets, ranks = set(), set()
        for family in refs.get('craft', []):
            rank = next((i for i, r in enumerate(CRAFT_USES) if re.search(r[0], family)), None)
            if rank is None:
                raise ValueError('Unmapped crafting family ' + family + ' for ' + m['internal'])
            ranks.add(rank)
            if CRAFT_USES[rank][1]:
                facets.add(CRAFT_USES[rank][1])
        uses = [CRAFT_USES[i][2] for i in sorted(ranks)]
        optimize = [c for c in refs.get('optimize', []) if c]
        if optimize:
            facets.add('optimization')
            order = list(WEAPON_TYPES) + list(SLOTS)
            targets = [WEAPON_TYPES.get(c) or SLOTS.get(c) for c in sorted(optimize, key=lambda c: order.index(c) if c in order else -1)]
            if None in targets:
                raise ValueError('Unmapped optimization category for ' + m['internal'])
            uses.append('优化所有武器与装备' if len(targets) == len(WEAPON_TYPES) + len(SLOTS) else '优化' + '、'.join(targets))
        for family in refs.get('calibrate', []):
            uses.append({'Gear': '校准装备', 'Weapons': '校准武器'}[family])
            facets.add('calibration')
        if refs.get('prototype'):
            uses.append('提升原型强化等级、更换强化')
            facets.add('prototype')
        sources = dismantle_sources(m['dismantle'], catalog['terms'])
        for craft in m['crafted']:
            sources.append(dict(label='制作站制作', detail='每次 ' + str(craft['amount']),
                                inputs=[anchor(u) for u in craft['inputs']]))
        icon = m.get('icon') or {}
        file = files_by_uid.get(m['uid']) or (icon.get('sha256') and files_by_sha.get(icon['sha256']))
        entity = owner.get(m['uid'])
        item = dict(id='material-' + m['uid'].lower(), uid=m['uid'], name=zh or en, nameEn=en if zh else None,
                    quality=QUALITY[m['quality']], cap=cap_text(m.get('cap'), catalog['capacity']), account=m['binding'] == 'Account',
                    description=rich(desc) if desc else None, uses=uses, sources=sources,
                    makes=[anchor(u) for u in makes.get(m['uid'], [])],
                    facets=[k for k, _ in USE_FACETS if k in facets], icon=file or None,
                    page=pages.get(entity) if entity else None)
        groups[m['group']]['items'].append(item)
        labels.add(item['name'])
        if item['uid'] in aliases:
            item['aliases'] = aliases[item['uid']]
            labels.update(item['aliases'])
    readings = search_index({'materials': sorted(labels)})['readings']
    assets = sorted({asset_ids[i['icon']] for g in groups.values() for i in g['items'] if i.get('icon')})
    if any(not i['cap'] for g in groups.values() for i in g['items']):
        raise ValueError('Material without a native cap; review the capacity section')
    return dict(build=catalog['build'], facets=[dict(key=k, label=l) for k, l in USE_FACETS],
                groups=list(groups.values()), readings=readings,
                capacity=capacity_section(catalog['capacity'], list(groups.values()))), assets


def render(data):
    head = ('-- 由 python -m tools.resource_topic generate 从 data/materials/catalog.json 与 Registry 生成，勿手改。\n'
            '-- build ' + data['build'] + '\n')
    return head + 'return ' + lua(data) + '\n'


def registry_text(entries_update):
    raw = json.loads(REGISTRY.read_text(encoding='utf-8'))
    entries_update(raw['entries'])
    return json.dumps(raw, ensure_ascii=False, indent=2) + '\n'


def icon_entries(catalog, icons):
    """New material icons: native cuts for named materials that no registered file covers yet."""
    from tools.brand_sets.equipment import asset_image_name
    entries = registry(ROOT)
    known = {e['content_sha256'] for e in entries if e.get('content_sha256')}
    known_uids = {u for e in entries for line in (e.get('naming') or {}).get('evidence', [])
                  for u in re.findall(r'[0-9A-F]{32}', line)}
    files, rows, review = {}, [], []
    for m in catalog['materials']:
        icon = icons.get(m['uid']) or {}
        en = (m['name'] or {}).get('en')
        if m['uid'] in known_uids or icon.get('sha256') in known or not en:
            continue
        if icon.get('status') != 'cut' or not icon['image'].getchannel('A').getbbox():
            # An empty cut means the native cell is not the shown icon; it needs a manual source.
            review.append(dict(uid=m['uid'], name=en, reason=icon.get('status') if icon.get('status') != 'cut' else 'empty-cut'))
            continue
        label = NAME_REVIEW.get(m['uid'], en)
        name = asset_image_name('Material', label, 'Icon')
        if name in files:
            raise ValueError('Duplicate icon file name ' + name)
        files[name] = png_bytes(icon['image'])
        rows.append({
            'id': 'material-icon-' + m['uid'].lower(), 'kind': 'assets', 'namespace': 6,
            'title': 'File:' + name, 'source': 'assets/' + name, 'related_entity': None,
            'ownership': 'manual', 'change_reason': '资源页材料图标，由原生图集切出；尚未上传。',
            'asset_relationships': [],
            'naming': {'scheme': 'td2-en-v1', 'category': 'Material', 'subtype': '', 'english_label': label,
                       'evidence': ['native currency ' + m['uid'] + ' ' + m['source'] + ' myUIName/en'],
                       'status': 'review' if m['uid'] in NAME_REVIEW else 'ready'},
            'content_sha256': hashlib.sha256(files[name]).hexdigest()})
    return files, rows, review


def png_bytes(image):
    from tools.skills.media import png
    return png(image)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['extract', 'icons', 'generate', 'check'])
    args = parser.parse_args()
    if args.mode in ('extract', 'icons'):
        catalog, icons = extract()
        material_names(catalog, Admission.load(ROOT))
        if args.mode == 'extract':
            text = json.dumps(catalog, ensure_ascii=False, indent=1) + '\n'
            CATALOG.parent.mkdir(parents=True, exist_ok=True)
            CATALOG.write_text(text, encoding='utf-8', newline='\n')
            print(CATALOG.relative_to(ROOT))
            return
        files, rows, review = icon_entries(catalog, icons)
        text = registry_text(lambda entries: entries.extend(rows))
        for name, data in files.items():
            (ROOT / 'assets' / name).write_bytes(data)
        REGISTRY.write_text(text, encoding='utf-8', newline='\n')
        print(len(files), 'icons registered;', len(review), 'need review')
        for row in review:
            print('  review', row['uid'], row['name'], row['reason'])
        return
    data, assets = project(json.loads(CATALOG.read_text(encoding='utf-8')))
    from tools.equipment_query.recipes import materials_used
    used = materials_used(ROOT)
    for group in data['groups']:
        for item in group['items']:
            if item['uid'] in used:
                item['usedInRecipes'] = True
                used.remove(item['uid'])
    if used:
        raise ValueError('Recipe ingredients absent from the resource page: ' + str(sorted(used)))
    text = render(data)

    def relate(entries):
        entry = next(e for e in entries if e['id'] == 'resource-data')
        entry['asset_relationships'] = assets
    registry_after = registry_text(relate)
    relative = TARGET.relative_to(ROOT).as_posix()
    batch = generation.plan(ROOT, {relative: text}, json.loads(registry_after), {relative: 'tools.resource_topic'})
    changed = REGISTRY.read_text(encoding='utf-8') != registry_after
    generation.apply(batch, check=args.mode == 'check')
    if args.mode == 'check':
        if changed:
            raise SystemExit('resource-data asset relationships are out of date')
        print('up to date')
        return
    if changed:
        REGISTRY.write_text(registry_after, encoding='utf-8', newline='\n')
    print(TARGET.relative_to(ROOT))


if __name__ == '__main__':
    main()
