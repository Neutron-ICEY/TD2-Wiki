"""Project weapon dismantling rules into the Wiki's level-40 item Reader."""
import argparse
import json
from hashlib import sha256
from pathlib import Path

from tools.equipment import native_tree as tree
from tools.equipment.crafting import DECON, bracket_amount, currency_requirement
from tools.prototype_topic.__main__ import lua

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path('data/equipment/weapon-dismantling.json')
MODULE = Path('wiki/modules/TD2武器分解数据.lua')
REGISTRY_ID = 'weapon-dismantling-data'
CATEGORY_TAGS = {
    'AssaultRifle': 'Economy_AssaultRifle',
    'Rifle': 'Economy_Rifle',
    'SniperRifle': 'Economy_MarksmanRifle',
    'SubMachinegun': 'Economy_SMG',
    'LightMachinegun': 'Economy_LightMachineGun',
    'Shotgun': 'Economy_Shotgun',
    'Pistol': 'Economy_Pistol',
}


def read_native(source):
    content = source.read_bytes()
    wanted = {'Economy_Gun', 'Exotic', *CATEGORY_TAGS.values()}
    definitions = {}
    for node in tree.walk(tree.parse(content.decode('utf-8-sig', errors='replace'))):
        if not node['header'].startswith('DeconstructionDefinition '):
            continue
        tag = tree.prop(node, 'myTag')
        if tag not in wanted:
            continue
        if tag in definitions:
            raise ValueError('Duplicate dismantling economy tag: ' + tag)
        profiles = {}
        for quality in node['children'][0]['children']:
            rows = []
            for entry in tree.walk(quality):
                if entry['header'].startswith('DeconstructionCurrency '):
                    rows.append({
                        **currency_requirement(entry),
                        'chance_percent': float(tree.prop(entry, 'myChance', '100')),
                        'perk': tree.prop(entry, 'myActivatedWithPerk', 'FALSE') == 'TRUE',
                        'extra_quantity': tree.prop(entry, 'myUseExtraQuantityBonus', 'FALSE') == 'TRUE',
                    })
            profiles[tree.prop(quality, 'myQuality', 'Grey')] = rows
        definitions[tag] = profiles
    if definitions.keys() != wanted:
        raise ValueError('Incomplete weapon dismantling definitions')
    return {'source': DECON, 'source_sha256': sha256(content).hexdigest(), 'rules': definitions}


def project(source, materials, registry):
    """Publish configured quantities, preserving perk eligibility and currency identity."""
    catalog = {item['uid']: item for item in materials['materials']}
    assets = {row['id']: row for row in registry if row['kind'] == 'assets'}
    by_title = {row['title'].split(':', 1)[-1]: row for row in assets.values()}
    relationships = set()
    qualities = {'Grey': 'gray', 'Green': 'green', 'Blue': 'blue',
                 'Purple': 'purple', 'Orange': 'high_end', 'Exotic': 'exotic'}

    def display(rows):
        result = []
        for row in rows:
            uid = row['currency_uid']
            material = catalog[uid]
            key = 'material-icon-' + uid.lower()
            icon = assets.get(key)
            if icon is None:
                registered = [item for item in by_title.values() if
                              item.get('content_sha256') == material['icon'].get('sha256') or
                              any(uid in source for source in item.get('naming', {}).get('evidence', []))]
                if len(registered) != 1:
                    raise ValueError('Weapon dismantling material needs one registered icon: ' + uid)
                icon = registered[0]
            relationships.add(icon['id'])
            result.append({
                'anchor': 'material-' + uid.lower(),
                'name': material['name']['zh'],
                'quality': qualities[material['quality']],
                'amount': bracket_amount(row['brackets']),
                'chance': int(row['chance_percent']),
                'perk': row['perk'],
                'extra': row['extra_quantity'],
            })
        return result

    rules = source['rules']
    groups = {group: display(rules[tag]['Orange']) for group, tag in CATEGORY_TAGS.items()}
    if any(len(rows) != 1 for rows in groups.values()):
        raise ValueError('Review changed weapon alloy rules')
    data = {
        'base': display(rules['Economy_Gun']['Orange']),
        'alloys': groups,
        'exotic': display(rules['Exotic']['Exotic']),
        'prototype': display(rules['Economy_Gun']['Prototype']),
        'perk': materials['terms']['perk'],
    }
    return data, sorted(relationships)


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def generate(root, check=False):
    source = json.loads((root / SOURCE).read_bytes())
    registry_file = root / 'publishing/registry.json'
    raw_registry = json.loads(registry_file.read_bytes())
    entry, = (row for row in raw_registry['entries'] if row['id'] == REGISTRY_ID)
    if entry['source'] != MODULE.as_posix() or entry['ownership'] != 'generated':
        raise ValueError('Weapon dismantling output is not registered as generated')
    materials = json.loads((root / 'data/materials/catalog.json').read_bytes())
    data, refs = project(source, materials, raw_registry['entries'])
    output = ('-- Generated by tools.equipment.weapon_dismantle.\nreturn ' + lua(data) + '\n').encode('utf-8')
    target = root / MODULE
    unchanged = target.is_file() and target.read_bytes() == output and entry['asset_relationships'] == refs
    if not unchanged and check:
        raise ValueError('Stale weapon dismantling data or asset relationships')
    if not unchanged:
        entry['asset_relationships'] = refs
        target.write_bytes(output)
        registry_file.write_bytes(encoded(raw_registry))
    return len(refs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('extract', 'generate', 'check', 'check-native'))
    mode = parser.parse_args().mode
    if mode in {'extract', 'check-native'}:
        result = encoded(read_native(ROOT/'resources/game/current/raw_files'/DECON))
        if mode == 'extract':
            (ROOT / SOURCE).write_bytes(result)
        elif (ROOT / SOURCE).read_bytes() != result:
            raise ValueError('Native weapon dismantling snapshot is stale')
    else:
        print('Weapon dismantling assets:', generate(ROOT, check=mode == 'check'))


if __name__ == '__main__':
    main()
