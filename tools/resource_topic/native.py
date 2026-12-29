"""Read the native currency catalogue for the 资源 page from the current game resources.

Only ``data/materials/catalog.json`` is produced (by ``python -m tools.resource_topic extract``).
Everything is read from ``resources/game/current`` (or ``TD2_GAME_ROOT``); nothing else is written.
"""
import csv
import hashlib
import os
import re
import struct
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
GAME = Path(os.environ.get('TD2_GAME_ROOT') or ROOT / 'resources/game/current')
RAW = GAME / 'raw_files'
JUICE = RAW / 'hunter/game system data/juice'
CURRENCY_FILES = ['currencies.rejuice', 'trinketcurrencies.juice', 'eventcurrencies.juice', 'y8s3_currencies.juice']
REFERENCE_FILES = {
    'craft': 'crafting/crafting_definitions.juice',
    'dismantle': 'crafting/deconstruction_definitions.juice',
    'optimize': 'crafting/optimization_definitions.juice',
    'prototype': 'crafting/prototypegear_definitions.juice',
    'calibrate': 'crafting/tinkering_definitions.juice',
}
# Official UI terms the page reuses: item qualities and the perk that unlocks rare dismantle yields
# ("Deconstruction 2": "Chance for a rare material to be awarded when deconstructing.").
TERMS = {'Grey': 'AA40FD0E5AEC6D29025FA255C773F55E', 'Green': 'AA40FD0E5AEC6D29025FA25668ABA379',
         'Blue': 'AA40FD0E5AEC6D29025FA2575B22B4C5', 'Purple': 'AA40FD0E5AEC6D29025FA2582D4CA69D',
         'Orange': 'AA40FD0E5AEC6D29025FA25975CD7F6F', 'GearSet': '79E3C8B65B9FCA18001CE466CFFD7A72',
         'Exotic': '79E3C8B65B9FCA18001CE4649B56A2D6', 'Prototype': 'FD24090564C3784B00037D75CE31B826',
         'perk': '5D3E35F45BBE1E250002E355E05950C7'}
GUID = re.compile(r'guid = #([0-9A-F]{32})')
UID = re.compile(r'\b([0-9A-F]{32})\b')

# Catalogue groups, in page order. Membership comes from the native resource-menu categories
# (ui/pouch_config.juice); the "Materials" category is split by currency quality into the crafting
# station headings (ui/graphs/crafting_resources.muigraph). Labels are those official strings.
POUCH_CONFIG = 'ui/pouch_config.juice'
GROUPS = [
    ('base', 'Materials', 'Grey', '79E3C8B65B976F7700093B123C056607'),
    ('standard', 'Materials', 'Green', '79E3C8B65B976F7A00093B665C5E76AB'),
    ('specialized', 'Materials', 'Blue', '79E3C8B65B976F9700093FB7D1010B45'),
    ('superior', 'Materials', 'Purple', '79E3C8B65B976FA5000940CA116A95D6'),
    ('brand', 'Materials', 'Orange', '79E3C8B65BF3D6940004527178752290'),
    ('gearset', 'Materials', 'GearSet', '79E3C8B65BF3D53C00044E2D37FFBDAA'),
    ('exotic', 'Exotic Materials', None, 'FB6E28D2688CD6ED0002A49D67A2C2B7'),
    ('optimization', 'Optimization', None, 'B3CF2E925F841A3800037882B41D9497'),
]
# Native currencies outside the catalogue, with the reason recorded in the completeness report.
EXCLUDED = [
    (r'^Reaper_Crafting_', 'descent', '下降模式专用材料，只在该模式内持有'),
    (r'^(ApparelCache|GearCache)_Key_', 'key', '贮藏箱钥匙'),
    (r'^Trinket_DZ_', 'dark-zone-trade', '暗区交易物品'),
    (r'^Y5S2_ChristmasEvent_', 'event-stash', '冬季活动补给储物箱'),
]
TYPE_REASONS = {'Money': ('money', '货币'), 'Monetization': ('premium', '商城与通行证货币'),
                'Consumable': ('consumable', '消耗品'), 'Ammo': ('ammo', '弹药'),
                'GlobalEvents': ('global-event', '全球活动积分'), 'Trinket': ('trinket', '武器挂件'),
                'Abstract': ('internal', '内部计数，不在资源栏显示'), 'Resource': ('resource', '其他资源')}


def localization(language):
    """Official menu strings: the CSV pack first, then the compiled pack for GUIDs it lacks."""
    folder = RAW / 'hunter/localization/packages' / language
    texts = {}
    with (folder / 'menus.locpack').open(encoding='utf-8-sig', newline='') as stream:
        for row in csv.reader(stream):
            if len(row) > 2 and row[2]:
                texts.setdefault(row[0], row[2].replace('\r\n', '\n'))
    data = (folder / 'menus.locpackbin').read_bytes()
    version, count = struct.unpack_from('<II', data)
    if version != 2:
        raise ValueError('Unreviewed localization package version ' + str(version))
    offset = 8
    for _ in range(count):
        a, b, _revision, size = struct.unpack_from('<QQiH', data, offset)
        offset += 22
        if size:
            texts.setdefault(f'{a:016X}{b:016X}', data[offset:offset + size].decode('utf-8').replace('\r\n', '\n'))
        offset += size
        offset += 2 + struct.unpack_from('<H', data, offset)[0]
    if offset != len(data):
        raise ValueError('Unexpected localization package length')
    return texts


def field(body, name):
    # A few exported currency fields carry a leading "- " marker (GSW myUIName, Brand F1 myDescription). Its
    # meaning is undocumented; the bound text itself still says enabled = true and resolves in both languages.
    match = re.search(r'^\t(?:- )?' + name + r' (.*)$', body, re.M)
    return match[1].strip() if match else None


def text_binding(raw, zh, en):
    match = raw and GUID.search(raw)
    if not match:
        return None
    guid = match[1]
    return dict(guid=guid, zh=zh.get(guid), en=en.get(guid), enabled='enabled = false' not in raw)


def currencies():
    zh, en = localization('simplifiedchinese'), localization('english')
    rows = []
    for name in CURRENCY_FILES:
        text = (JUICE / 'currencies' / name).read_text(encoding='utf-8')
        for m in re.finditer(r'^CurrencyDefinition (\S+) < uid=([0-9A-F]{32}) >\n\{\n(.*?)\n\}', text, re.S | re.M):
            internal, uid, body = m[1], m[2], m[3]
            row = dict(uid=uid, internal=internal, source='hunter/game system data/juice/currencies/' + name,
                       type=field(body, 'myCurrencyType') or 'Abstract',
                       quality=field(body, 'myCurrencyQuality') or 'Grey',
                       binding=field(body, 'myCurrencyBinding') or 'Character')
            limits = re.search(r'myStackingLimits\n\t\{(.*?)\n\t\}', body, re.S)
            if limits and 'myHasUpperCap TRUE' in limits[1]:
                row['cap'] = re.search(r'myUpperCap (.+)', limits[1])[1].strip().strip('"')
            sprite = field(body, 'myIconSprite') or ''
            if (s := re.search(r'mySpriteId = (-?\d+), mySpritesheet = F?\\"([^"\\]+)', sprite)):
                row['sprite'] = dict(id=int(s[1]), sheet=s[2])
            row['name'] = text_binding(field(body, 'myUIName'), zh, en)
            row['description'] = text_binding(field(body, 'myDescription'), zh, en)
            rows.append(row)
    return rows



CAPACITY_PERK = 'base of operations/boo_perk_crafting_mats_caps.mbooperk'
CAPACITY_FORMULA = RAW / 'rogue/game system data/juice/attribute/dictionary/talent_dictionary.mdict'


def capacity(paths):
    """Formula caps: ``ResourcePouchCapacityFinal`` and the base-of-operations perk levels that raise it.

    Chain: BOOPerk level → myReward (RewardTalent) → myTalent → ResourcePouchCapacityBonus myValue.
    Raises when any link is missing, so a changed native layout is reviewed instead of guessed.
    """
    zh, en = localization('simplifiedchinese'), localization('english')
    formula = re.search(r'AttributeDefinition ResourcePouchCapacityFinal < uid=[0-9A-F]{32} >\s*\{\s*'
                        r'myOriginalFormula "(\d+) \+ ResourcePouchCapacityBonus"',
                        CAPACITY_FORMULA.read_text(encoding='utf-8'))
    if not formula:
        raise ValueError('Unreviewed ResourcePouchCapacityFinal formula')
    text = (JUICE / CAPACITY_PERK).read_text(encoding='utf-8')
    perk = re.search(r'^BOOPerk (\S+) < uid=([0-9A-F]{32}) >\n\{\n\tmyName (.*)$', text, re.M)
    levels = []
    for m in re.finditer(r'BOOPerkLevel "[^"]+"\n\t\t\{\n(.*?)\n\t\t\}', text, re.S):
        body = m[1]
        reward = re.search(r'myReward < uid=[0-9A-F]{32} > = (\S+) ([0-9A-F]{32})', body)
        reward_path = JUICE / 'rewards' / (reward[1] + '.mreward')
        reward_text = reward_path.read_text(encoding='utf-8')
        talent = re.search(r'myTalent < uid=[0-9A-F]{32} > = (\S+) ([0-9A-F]{32})', reward_text)
        talent_path = JUICE / 'talent' / (talent[1] + '.mtalent')
        talent_text = talent_path.read_text(encoding='utf-8')
        paths.update((reward_path, talent_path))
        if talent[2] not in talent_text:
            raise ValueError('Capacity talent UID mismatch: ' + talent[1])
        bonus = re.search(r'BonusAttributeRef ResourcePouchCapacityBonus\s*\{\s*myAttributeUID [0-9A-F]{32}\s*'
                          r'myValue ([\d.]+)', talent_text)
        cost = re.search(r'myCurrency < uid=[0-9A-F]{32} > = (\S+) ([0-9A-F]{32})\s*myCurrencyAmount (\d+)', body)
        required = re.search(r'myRequiredLevel (\d+)', body)
        levels.append(dict(name=text_binding(field(body.replace('\t\t\t', '\t'), 'myName'), zh, en),
                           description=text_binding(field(body.replace('\t\t\t', '\t'), 'myDescription'), zh, en),
                           bonus=int(float(bonus[1])), talent=talent[1],
                           cost=dict(currency=cost[2], amount=int(cost[3])),
                           required_level=int(required[1]) if required else None))
    if not levels:
        raise ValueError('No capacity perk levels found')
    return dict(final_constant=int(formula[1]), perk=dict(uid=perk[2], internal=perk[1],
                name=text_binding(perk[3], zh, en), source='hunter/game system data/juice/' + CAPACITY_PERK),
                levels=levels)


def pouch_categories():
    """Currency UID → native resource-menu category name."""
    text = (JUICE / POUCH_CONFIG).read_text(encoding='utf-8')
    found = {}
    for m in re.finditer(r'^\tPouchCategory ("[^"]+"|\S+)\n\t\{\n(.*?)\n\t\}', text, re.S | re.M):
        for uid in re.findall(r'CurrencyDefinition "[^"]*" < uid=[0-9A-F]{32} > = \S+ ([0-9A-F]{32})', m[2]):
            found[uid] = m[1].strip('"')
    return found


def group_labels():
    zh = localization('simplifiedchinese')
    return [dict(key=key, label=zh[guid], guid=guid) for key, _category, _quality, guid in GROUPS]


def classify(row, categories):
    category = categories.get(row['uid'])
    for key, wanted, quality, _guid in GROUPS:
        if category == wanted and quality in (None, row['quality']):
            return key, None
    if category in {wanted for _k, wanted, _q, _g in GROUPS}:
        raise ValueError('Unreviewed quality in resource category: ' + row['internal'])
    for rule, key, reason in EXCLUDED:
        if re.search(rule, row['internal']):
            return None, dict(key=key, reason=reason)
    if row['type'] == 'Resource' and category is None:
        return None, dict(key='unlisted', reason='不在资源栏任何分类中')
    key, reason = TYPE_REASONS.get(row['type'], ('other', '非制作材料'))
    return None, dict(key=key, reason=reason)


def references(uids):
    """Enclosing native block names for each currency UID, per definition family."""
    found = {uid: {kind: set() for kind in REFERENCE_FILES} for uid in uids}
    for kind, rel in REFERENCE_FILES.items():
        stack, previous = [], ''
        for line in (JUICE / rel).read_text(encoding='utf-8').split('\n'):
            text = line.strip()
            if text == '{':
                stack.append(previous)
            elif text == '}':
                stack and stack.pop()
            else:
                for uid in UID.findall(text):
                    if uid in found:
                        # Root object > definition list > family (recipe, category or dismantle source).
                        # Top-level cost templates and the shared crafting pool only list currencies.
                        named = [h for h in stack if h]
                        if kind == 'prototype':
                            # The prototype definition names its single upgrade currency at the root.
                            found[uid][kind].add('PrototypeGear')
                        elif len(named) > 2 and not any('SharedCrafting' in h for h in named):
                            family = re.sub(r'^\w+ ', '', named[2]).split(' : ')[0].strip('"')
                            # A crafting recipe's quality tier decides what it makes (e.g. Exotic tiers of
                            # optimization recipes are used by exotic blueprints).
                            quality = next((h.split(' ', 1)[1].strip('"').replace(' ', '') for h in named if h.startswith('CraftingCurrencyQuality ')), None)
                            found[uid][kind].add(family + '@' + quality if kind == 'craft' and quality else family)
                previous = text
    return {uid: {k: sorted(v) for k, v in kinds.items() if v} for uid, kinds in found.items()}


def blocks(text):
    """Juice text → nested ``(header, lines, children)``; enough for the regular definition files."""
    root = ('', [], [])
    stack, previous = [root], None
    for line in text.split('\n'):
        stripped = line.strip()
        if stripped == '{':
            node = (previous or '', [], [])
            if previous is not None and stack[-1][1] and stack[-1][1][-1] == previous:
                stack[-1][1].pop()
            stack[-1][2].append(node)
            stack.append(node)
        elif stripped == '}':
            stack.pop()
        elif stripped:
            stack[-1][1].append(stripped)
        previous = stripped
    return root


def crafted_sources(uids, paths):
    """Per currency: workbench blueprints whose crafted resource item grants it, with the recipe inputs.

    Blueprint → ``myCraftedItem`` ResourceItem → ``myCurrencyResource`` × ``myResourceValue``; the
    recipe is the crafting definition whose ``myTag`` the blueprint carries, at the blueprint's
    quality override.
    """
    items = JUICE / 'item'
    resources, blueprints = {}, []
    for path in items.glob('*.mitem'):
        text = path.read_text(encoding='utf-8', errors='replace')
        for m in re.finditer(r'^ResourceItem \S+ < uid=([0-9A-F]{32}) >.*?^\}', text, re.S | re.M):
            body = m[0]
            currency = re.search(r'myCurrencyResource < uid=[0-9A-F]{32} > = \S+ ([0-9A-F]{32})', body)
            amount = re.search(r'myResourceValue (\d+)', body)
            if currency and currency[1] in uids:
                resources[m[1]] = (currency[1], int(amount[1]) if amount else 1, path)
        for m in re.finditer(r'^CraftingBlueprintItem (\S+) < uid=([0-9A-F]{32}) >.*?^\}', text, re.S | re.M):
            crafted = re.search(r'myCraftedItem < uid=[0-9A-F]{32} > = \S+ ([0-9A-F]{32})', m[0])
            if crafted:
                quality = re.search(r'myCraftedItemQualityOverride (\w+)', m[0])
                blueprints.append(dict(name=m[1], path=path, item=crafted[1], quality=quality and quality[1],
                                       tags=re.findall(r'ItemTag "[^"]*" (\S+)', m[0])))
    recipes = {}
    root = blocks((JUICE / REFERENCE_FILES['craft']).read_text(encoding='utf-8'))
    for top in root[2]:
        for listing in top[2]:
            if listing[0] != 'myCraftingCurrencyDefinitions':
                continue
            for recipe in listing[2]:
                tag = value(recipe, 'myTag')
                tiers = {}
                for qualities in recipe[2]:
                    for tier in qualities[2]:
                        found = []
                        def walk(node):
                            for line in node[1]:
                                if line.startswith('myCurrencyDefinition '):
                                    found.append(UID.findall(line)[-1])
                            for child in node[2]:
                                walk(child)
                        walk(tier)
                        tiers[(value(tier, 'myQuality') or tier[0].split(' ', 1)[-1]).strip('"').replace(' ', '')] = found
                if tag:
                    recipes[tag] = tiers
    out = {uid: [] for uid in uids}
    for bp in blueprints:
        if bp['item'] not in resources:
            continue
        currency, amount, item_path = resources[bp['item']]
        paths.update((item_path, bp['path']))
        tags = sorted((t for t in bp['tags'] if t in recipes), key=len)
        tiers = recipes[tags[-1]] if tags else {}
        inputs = tiers.get(bp['quality']) or []
        out[currency].append(dict(blueprint=bp['name'], amount=amount, recipe=tags[-1] if tags else None,
                                  inputs=[u for u in dict.fromkeys(inputs) if u != DEFAULT_CURRENCY]))
    return out


DEFAULT_CURRENCY = '4F5DDEA2539EBF9C00001554F176623B'


def value(node, name):
    return next((line.split(' ', 1)[1] for line in node[1] if line.split(' ', 1)[0] == name), None)


def dismantle_yields(uids):
    """Per currency: dismantle source family, item quality, chance, perk gate and top-bracket amount."""
    root = blocks((JUICE / REFERENCE_FILES['dismantle']).read_text(encoding='utf-8'))
    out = {uid: [] for uid in uids}
    for definition in root[2][0][2][0][2]:
        family = re.sub(r'^\w+ ', '', definition[0]).strip('"')
        for qualities in definition[2]:
            for quality in qualities[2]:
                for currencies in quality[2]:
                    for entry in currencies[2]:
                        uid = next((UID.findall(line)[-1] for line in entry[1] if line.startswith('myCurrencyDefinition ')), None)
                        if uid not in out:
                            continue
                        brackets = next((c[2] for c in entry[2] if c[0] == 'myBracketedAmounts'), [])
                        top = brackets[-1] if brackets else ('', [], [])
                        out[uid].append(dict(
                            family=family, quality=value(quality, 'myQuality') or quality[0].split(' ', 1)[1].strip('"'),
                            chance=float(value(entry, 'myChance')) if value(entry, 'myChance') else None,
                            perk=value(entry, 'myActivatedWithPerk') == 'TRUE',
                            amount={k: float(value(top, k)) for k in ('myA', 'myB', 'myC') if value(top, k)},
                            level=value(top, 'myMinItemLevel')))
    return out


def export_atlas(sheet, wanted, sprite_id):
    """Fallback for two export quirks the shared strict reader rejects (Retaliation materials):
    an atlas whose declared sprite count includes unnamed cells (ui_loot_spritesheet_3: 64 cells, one with
    myName ""), and a texture baked at an exact integer fraction of its declared size (ui_perks_spritesheet:
    declared 1024, PNG 512). Cell coordinates are normalized, so bounds scale to the exported PNG."""
    import io
    from PIL import Image
    text = (RAW / (sheet + '.decompiled')).read_text('utf8')
    texture = 'images/' + str(PurePosixPath(re.search(r'myTexture = "([^"]+)"', text)[1].lower()).with_suffix('.png'))
    image = Image.open(io.BytesIO((GAME / texture).read_bytes()))
    declared = tuple(int(re.search('myTexture' + k + r' = (\d+)', text)[1]) for k in ('Width', 'Height'))
    if declared[0] % image.width or declared[1] % image.height or declared[0] // image.width != declared[1] // image.height:
        raise ValueError('Atlas texture is not an even downscale ' + sheet)
    cells = re.findall(r'\{([^{}]*\bmyName = "[^"]*"[^{}]*)\}', text)
    if len(cells) != int(re.search(r'mySpriteCount = (\d+)', text)[1]):
        raise ValueError('Incomplete native atlas ' + sheet)
    found = {}
    for cell in cells:
        name = re.search(r'myName = "([^"]*)"', cell)[1]
        if name and wanted in {sprite_id(name), sprite_id(name.lower())}:
            x, y, w, h = [float(re.search(r'my' + k + r' = ([^,\s}]+)', cell)[1]) for k in 'XYWH']
            found[wanted] = (name, tuple(round(v * n) for v, n in zip((x, y, x + w, y + h), image.size * 2)))
    return image, texture, found


def icon_digests(rows):
    """SHA-256 of each sprite cut the same way as the registered material icons (white mask PNG)."""
    from tools.skills.media import Media, mask, png, sprite_id
    media = Media(ROOT)
    media.current = GAME
    out = {}
    for row in rows:
        sprite = row.get('sprite')
        if not sprite:
            continue
        try:
            image, texture, cells = media.atlas(sprite['sheet'], {sprite['id']})
        except ValueError as error:
            try:
                image, texture, cells = export_atlas(sprite['sheet'], sprite['id'], sprite_id)
            except ValueError:
                out[row['uid']] = dict(status='atlas-review', error=str(error))
                continue
        if sprite['id'] not in cells:
            out[row['uid']] = dict(status='sprite-missing')
            continue
        name, rect = cells[sprite['id']]
        cut = mask(image.crop(rect))
        if cut is None:
            out[row['uid']] = dict(status='channels-review', sprite=name)
            continue
        out[row['uid']] = dict(status='cut', sprite=name, texture=texture, bounds=list(rect),
                               sha256=hashlib.sha256(png(cut)).hexdigest(), image=cut)
    return out


def catalog_build(paths, rows, icons):
    """Use the actual material definitions, recipe outputs, localization and atlas inputs."""
    from tools.game_resources import consumed_build, digest
    from tools.skills.catalog import provenance

    paths.update((JUICE / CAPACITY_PERK, CAPACITY_FORMULA, JUICE / POUCH_CONFIG))
    paths.update(JUICE / 'currencies' / name for name in CURRENCY_FILES)
    paths.update(JUICE / name for name in REFERENCE_FILES.values())
    paths.update(RAW / 'hunter/localization/packages' / language / name
                 for language in ('simplifiedchinese', 'english') for name in ('menus.locpack', 'menus.locpackbin'))
    paths.update(RAW / (row['sprite']['sheet'].lower() + '.decompiled') for row in rows if row.get('sprite'))
    paths.update(GAME / icon['texture'] for icon in icons.values() if icon.get('texture'))
    relative = {path.relative_to(GAME).as_posix() for path in paths}
    current = ROOT / 'resources/game/current'
    if GAME.resolve() != current.resolve():
        for name in relative:
            if digest(GAME / name) != digest(current / name):
                raise ValueError('Unverified material input outside registered resources: ' + name)
    return consumed_build(provenance(ROOT, relative)['batches'])
