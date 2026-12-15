"""Export the reviewed enemy navigation independently of the model and encounter previews."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from PIL import Image
from tools.identity import ROOT, asset, raw_json
from tools.publish import require
from tools.skills.media import Media, mask


OUTPUT = ROOT / 'data/enemies/navigation.json'
SHEETS = {'initial.png': 'ui-enemy-navigation', 'classes.png': 'ui-enemy-classes'}


def categories(index):
    factions, classes = index['factions'], index['classes']
    named = 16 << index['tags'].index('named')
    objects = sum(16 << index['tags'].index(tag) for tag in ('summon', 'device'))
    standalone = set()
    for _, _, faction, role, flags, *_ in index['units']:
        # In the exported index, bits 2–3 are zero only for admitted units.
        if flags & (0b1100 | objects):
            continue
        # Hunters and rogue agents have a faction identity even with only named examples.
        if flags & named and factions[faction][1].get('name') != classes[role][1]['name']:
            continue
        standalone.add(role)
    for uid, entry in factions:
        if entry.get('name') and entry.get('icon'):
            yield 'factions', 'faction/' + uid, entry
    for i, (kind, entry) in enumerate(classes):
        if i not in standalone or entry['group'] not in ('common', 'exclusive', 'machine'):
            continue
        if '/' in kind or (kind.startswith('BigDog') and kind != 'BigDog'):
            continue
        yield 'classes', 'class/' + kind, entry


def projection(product):
    settings = raw_json(product/'audit/settings.json')
    index = raw_json(product/'site/data/index.json')
    bindings = raw_json(product/'audit/icon-bindings.json')
    sprites = raw_json(product/'audit/sprites.json')
    require({'encounter', 'devices', 'icons'} <= set(settings['enabled']), 'Incomplete enemy navigation')
    sheets = {}
    for file, key in SHEETS.items():
        record = asset(key)
        path = ROOT/record['source']
        require(path.read_bytes() == (product/'site/icons'/file).read_bytes()
                and sha256(path.read_bytes()).hexdigest() == record['content_sha256'],
                'Review the registered enemy sheet: ' + key)
        with Image.open(path) as image:
            sheets[file] = image.convert('RGBA')
    # Reader-only glyphs still require native pixel checks.
    for file in {cell['sheet'] for cell in sprites.values()} - SHEETS.keys():
        require(file in {'devices.png','looter.png'}, 'Unregistered reader sheet')
        with Image.open(product/'site/icons'/file) as image:
            sheets[file] = image.convert('RGBA')
    # A reader substitution has its own native atlas cell. Verify the displayed pixels.
    native = {}
    for group in (bindings['factions'], bindings['units'], bindings.get('reserved', {})):
        for row in group.values():
            for proof in (row['native'], row.get('replacement')):
                if proof and proof['name']:
                    native[proof['name']] = proof
    media = Media(ROOT)
    cells = {}
    for name, cell in sprites.items():
        require(name in native, 'Missing enemy sprite evidence: ' + name)
        proof = native[name]
        atlas, _, glyphs = media.atlas(proof['atlas'], [proof['sprite']])
        source, box = glyphs[proof['sprite']]
        crop = atlas.crop(box)
        icon = mask(crop) or crop.convert('RGBA')
        x, y, w, h = cell['rect']
        require(source == name and icon.size == (w, h)
                and sheets[cell['sheet']].crop((x, y, x+w, y+h)).tobytes() == icon.tobytes(),
                'Enemy icon differs from native sprite: ' + name)
        if cell['sheet'] not in SHEETS:
            continue
        cells[cell['id']] = dict(asset_ref=SHEETS[cell['sheet']], rect=[x, y, w, h, *sheets[cell['sheet']].size],
                                 sprite=name, sheet=proof['atlas'], sprite_id=proof['sprite'])
    result = dict(generator='tools.enemy_reader.navigation', build=settings['build'],
                  source_id=settings['source'], factions=[], classes=[])
    for group, uid, entry in categories(index):
        require(entry.get('icon') in cells, 'Missing enemy icon: ' + uid)
        result[group].append(dict(uid=uid, name=entry['name'], **cells[entry['icon']]))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('product', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    data = projection(args.product.resolve(strict=True))
    if args.write:
        OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', 'utf8', newline='\n')
    else:
        require(data == raw_json(OUTPUT), 'Enemy navigation is stale')
    print(len(data['factions']), 'factions,', len(data['classes']), 'classes')
