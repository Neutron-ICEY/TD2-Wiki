"""Match admitted Reader gear to native collectible records, visuals and inventory art."""
from collections import defaultdict
from pathlib import PurePosixPath

from tools.equipment import native_tree as tree
from tools.equipment.prototypes.source import Source, read_json, target

QUALITIES = ('Grey', 'Green', 'Blue', 'Purple', 'Orange', 'GearSet', 'Prototype')


def visuals(node):
    return tuple(tree.prop(node, 'my' + sex + 'VisualGearName').strip('"').lower()
                 for sex in ('Male', 'Female'))


def collect(root):
    game = Source(root, {})
    equipment = root/'data/equipment'
    items = read_json(equipment/'prototypes.json')['items']
    records = read_json(equipment/'records.json')['entities']
    owners = {row['装备UID'].upper(): (key, group)
              for key, entity in records.items() if entity.get('kind') in ('brand_set', 'gear_set')
              for group, collection in entity['collections'].items() for row in collection['rows']}
    palettes = defaultdict(lambda: defaultdict(list))
    links = defaultdict(set)
    for path in sorted(game.raw.glob('*/game system data/juice/item/appearance*gear*.mitem')):
        appearance = game.item(path.relative_to(game.raw).as_posix(), 'AppearanceItem')
        quality = tree.prop(appearance, 'myQuality')
        number = int(tree.prop(appearance, 'myGearColorPaletteNumber', '-1'))
        targets = {target(line) for line, _ in tree.child(appearance, 'myAppearanceItems')['properties']}
        for uid in targets & owners.keys():
            palettes[uid][quality].append(number)
            links[uid, quality].add(frozenset(targets))

    catalog, sources, meshes, parents = {}, {}, {}, {}
    for uid in sorted(owners):
        item = items[uid]
        row = game.native.record(item['source'], uid)
        if '_crafted_' in item['source']:
            parents[uid] = next((p['resource_uid'] for p in game.native.lineage(row)
                                 if p['resource_uid'] != uid and p['resource_uid'] in owners), None)
        base = visuals(game.owner(row, 'myMaleVisualGearName'))
        owner = game.owner(row, 'myVisualAndNameOverrides')
        overrides = tree.child(owner, 'myVisualAndNameOverrides')['children'] if owner else []
        variants = catalog[uid] = []
        if uid not in palettes:
            quality = 'GearSet' if item.get('baseQualities') == ['GearSet'] else 'Unknown'
            meshes[uid, quality] = base
            variants.append({'quality': quality})
            continue
        for quality in sorted(palettes[uid], key=QUALITIES.index):
            numbers = sorted(palettes[uid][quality])
            if numbers != [-1] and numbers != list(range(1, len(numbers) + 1)):
                raise ValueError(f'Unexpected gear palettes: {uid} {quality} {numbers}')
            variant = {'quality': quality, 'versions': len(numbers)}
            visual = base
            if variants:
                branch, = [v for v in overrides if tree.prop(v, 'myMinQuality') == quality]
                visual = visuals(branch)
                mesh = PurePosixPath(visual[0]).stem
                filename = (PurePosixPath(item['source']).stem + '_' + mesh + '.png').lower()
                image = PurePosixPath(item['image']).with_name(filename)
                name = game.localized(branch, 'myUIName')
                for lang in ('zh', 'en'):
                    if name[lang] != item['name'][lang]:
                        variant[lang] = name[lang]
                asset = variant['asset_ref'] = f'gear-art-{uid.lower()}-{quality.lower()}'
                sources[asset] = ('resources/game/current/' + str(image), name['en'])
            meshes[uid, quality] = visual
            variants.append(variant)

    # Only merge a generated replica with its actual parent. A plain model may
    # itself be a blueprint target, or share one visual with a different model.
    merged = []
    for uid, parent in parents.items():
        if not parent or owners[parent] != owners[uid] or not palettes[uid]:
            continue
        if all(links[uid, q] == links[parent, q] and meshes[uid, q] == meshes[parent, q]
               for q in palettes[uid]):
            merged.append(uid)

    originals = defaultdict(list)
    named = []
    for (uid, quality), visual in meshes.items():
        brand, group = owners[uid]
        if group == '具名装备资料':
            if len(catalog[uid]) != 1:
                raise ValueError(f'Review multi-quality named collectible: {uid}')
            named.append((uid, quality))
        elif uid not in merged:
            originals[brand, items[uid]['layoutSubType'], visual].append((uid, quality))

    reused, independent, unresolved = {}, [], []
    for uid, quality in named:
        item = items[uid]
        groups = links[uid, quality]
        matches = originals[owners[uid][0], item['layoutSubType'], meshes[uid, quality]]
        if groups:
            # A dedicated collectible can use another mesh with a distinct skin.
            if groups == {frozenset([uid])}:
                art = (root/'resources/game/current'/item['image']).read_bytes()
                if not any(art == (root/'resources/game/current'/items[other]['image']).read_bytes()
                           for other, _ in matches):
                    independent.append(uid)
                    continue
            matches = [(other, q) for other, q in matches if q == quality
                       and all(other in group for group in groups)]
        if len(matches) == 1:
            original, q = matches[0]
            reused[uid] = {'uid': original, 'quality': q}
        else:
            unresolved.append(uid)
    # Impetus has a verified wearable model and palette, but no collectible link.
    distinct_visuals = []
    impetus = 'B00501356982E761000373AEE32F2668'
    if impetus in unresolved and (impetus, 'Unknown') in meshes:
        item = items[impetus]
        node = game.item(item['source'], 'ArmorItem', impetus)
        models = tuple(PurePosixPath(path).stem for path in meshes[impetus, 'Unknown'])
        icon = PurePosixPath(tree.prop(node, 'myIcon').strip('"')).with_suffix('.png')
        if (tree.prop(node, 'myIsNamed') != 'TRUE'
                or models != ('pm_v_y7s3_ann10_impetus', 'pf_v_y7s3_ann10_impetus')
                or target(tree.prop(node, 'myGearColorOverride')) != '8E90FBCB698AEE6E000703C7AA47EA2E'
                or item['image'] != 'images/' + str(icon)):
            raise ValueError('Review Impetus wearable appearance')
        distinct_visuals.append(impetus)
    return dict(variants=catalog, merged=merged, reused=reused, independent=independent,
                unresolved=unresolved, distinct_visuals=distinct_visuals), sources
