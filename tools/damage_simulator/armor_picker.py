"""Build the slot picker from the Navbox order and actual loadout rules."""
from collections import defaultdict
import json

from tools.brand_sets.navbox import SECTIONS, project
from tools.equipment.weapons_native import WeaponNative
from .combat_catalog import PROTOTYPES, RAW


def armor_picker(root, combat, view, icon_by_filename):
    navigation = project(root)
    by_identity = defaultdict(list)
    for uid, item in combat['items'].items():
        if '复制品' in item['name']:
            continue
        rule_id = item.get('rule', {}).get('id', '')
        if (item['quality'] == 'Orange' and item['slot'] in ('chest', 'backpack')
                and not rule_id.startswith('named:') and not any(
                    combat['grants'].get(uid, {}).get(k) for k in ('OrangeChoice', 'OrangeFixed'))):
            continue
        identity = rule_id.removeprefix('named:') if rule_id.startswith('named:') else item['wikiId']
        by_identity[identity].append((uid, item))

    native_items = json.loads(PROTOTYPES.read_bytes())['items']
    game = WeaponNative(RAW)
    def representative_key(uid):
        source = native_items[uid]['source']
        quality = game.scalar(game.record(source, uid), 'myQuality')
        return quality != combat['items'][uid]['quality'], uid

    groups = []
    for key, label in SECTIONS:
        rows = []
        for nav in navigation[key]:
            identity = nav.get('stable_id') or nav['entity_id']
            models = by_identity.pop(identity, [])
            variants = defaultdict(lambda: defaultdict(list))
            for uid, item in models:
                model = view['items'].get(uid, {})
                quality = item['quality']
                grants = combat['grants'].get(uid, {})
                # All non-cosmetic fields consumed by ordinary and Prototype equipment.
                ordinary = {k: value for k, value in item.items() if k != 'name'}
                config = view['configs'].get(model.get('config'))
                socket = view['socketOwners'].get(model.get('socketOwner'))
                signature = [ordinary, grants.get(quality+'Choice', []), grants.get(quality+'Fixed', []),
                             config, socket, [model.get(k) for k in
                             ('status', 'baseQualities', 'genType', 'layoutType', 'layoutSubType')]]
                if not config and model.get('status') != 'excluded':
                    signature.append(uid)
                variants[item['slot']][json.dumps(signature, sort_keys=True)].append(uid)
            for slot, rules in variants.items():
                for members in rules.values():
                    uid = min(members, key=representative_key) if len(members) > 1 else members[0]
                    name = nav['name']
                    if len(rules) > 1:
                        name += ' · ' + combat['items'][uid]['name']
                    rows.append(dict(uid=uid, members=members, name=name, slot=slot,
                                     icon=icon_by_filename[nav['icon']] if nav['icon'] else None))
        groups.append(dict(key=key, label=label, rows=rows))
    if by_identity:
        raise ValueError('Armor missing from the equipment Navbox: ' + ', '.join(by_identity))
    return groups
