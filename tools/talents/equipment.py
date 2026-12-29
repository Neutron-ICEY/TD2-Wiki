"""Join equipment records, fixed effect bindings and current combat grants by UID."""
import re
from collections import defaultdict

from tools.equipment.admission import fragment
from tools.equipment.weapons_native import WEAPON_CLASS_ICONS
from tools.publish import require
from tools.publish.bundle import read_json
from .text import TAG, native, reader, segments

ARMOR = dict(mask='面具', chest='防弹衣', holster='枪套', backpack='背包', gloves='手套', kneepads='护膝')
MODES = ('PvE', 'PvP')


def models(root, records, pages, combat, image):
    art = read_json(root / 'data/equipment/gear-art.json')
    items, weapons, sets = {}, {}, {}
    for entity, record in records.items():
        fields, template = record['fields'], record['template']
        title = pages[entity]
        if template == '装备组信息':
            sets[entity] = dict(zh=fields['装备组名称'], en=fields['英文原名'],
                                i=image(record['visuals']['logo']), items={})
        if template == '奇特装备信息':
            uid = entity.split(':')[1].upper()
            items[uid] = dict(n=fields['装备名称'], s=fields['装备部位'], q='exotic', e=fields['英文原名'],
                              i=image(record['visuals']['inventory']['asset_ref']), l=title)
        for collection, rows in record['collections'].items():
            for row in rows['rows']:
                if collection == '武器型号资料':
                    model = row['data']
                    uid, slot, name = model['装备UID'], model['group'], model['装备名称']
                    q = model['kind'] if model['kind'] in ('named', 'exotic') else 'high'
                    link = title + ('#' + fragment(name) if q == 'named' and model['base_uid'] else '')
                    ref = model['asset_ref']
                    weapons[uid] = model
                else:
                    uid = row['装备UID']
                    slot = row.get('装备部位') or collection.removesuffix('型号资料')
                    name = row.get('装备名称') or row['中文名称']
                    q = {'具名装备资料': 'named', '装备资料': 'set'}.get(collection, 'high')
                    link = title + ('#named-' + row['stable_id'] if q == 'named' else '')
                    ref = art[uid]['asset_ref']
                    if q == 'set' and slot in ('chest', 'backpack'):
                        sets[entity]['items'][slot] = uid
                require(uid not in items, 'Duplicate equipment model: ' + uid)
                items[uid] = dict(n=name, s=slot, q=q, i=image(ref), l=link)
                if q == 'exotic':
                    items[uid]['e'] = fields['英文原名']
    for uid, model in combat['items'].items():
        item = items[uid]
        require((model['name'], model['slot'], pages[model['wikiId']]) ==
                (item['n'], item['s'], item['l'].partition('#')[0]), 'Combat model mismatch: ' + uid)
    require(len(items) == len(combat['items']) + len(weapons), 'Incomplete equipment catalog')
    return items, weapons, sets


def fixed_effects(root, records, definitions, sets):
    bindings = {}
    for entity in read_json(root / 'data/equipment/native-map.json')['entities']:
        for binding in entity['bindings']:
            if '/talent/' in binding['source']:
                for selector in binding['records']:
                    target = selector['id']
                    key = entity['id'], target['效果ID'], target['模式']
                    uid = binding['uid'].upper()
                    require(bindings.setdefault(key, uid) == uid, 'Conflicting talent binding: ' + uid)
    effects, order = defaultdict(dict), {}
    for entity, record in records.items():
        for index, effect in enumerate(record['effects']):
            if not effect.get('名称'):
                continue
            key, mode = effect['效果ID'], effect['模式']
            uid = key.rsplit('_', 1)[-1].upper() if entity.startswith('weapon:') else bindings[entity, key, mode]
            order.setdefault(uid, index)
            name = TAG.sub('', reader(effect['名称'])).strip()
            value = name, reader(effect['描述'])
            require(effects[uid].setdefault(mode, value) == value, 'Inconsistent shared talent: ' + uid)
            if entity in sets:
                part = {'set_chest': 'c', 'set_backpack': 'b', 'set_unlock': 'u'}[definitions[uid]['category']]
                require(sets[entity].setdefault(part, uid) == uid, 'Unexpected set effect: ' + uid)
    require(set(effects) == {u for u, row in definitions.items() if 'parameters' not in row},
            'Check talent definitions against fixed effects')
    return effects, order


def catalog(root, pages, combat, definitions, admission, image):
    records = read_json(root / 'data/equipment/records.json')['entities']
    items, weapons, sets = models(root, records, pages, combat, image)
    effects, order = fixed_effects(root, records, definitions, sets)
    slots, owners = defaultdict(set), defaultdict(list)
    for host, groups in combat['grants'].items():
        for kind, ids in groups.items():
            if kind == 'specialization':
                continue
            for uid in ids:
                slots[uid].add(items[host]['s'])
                if kind != 'OrangeChoice':
                    owners[uid].append(host)
    result, text, perfect = {}, {}, {}
    slot_order = [*WEAPON_CLASS_ICONS, 'SignatureWeapon', *ARMOR]
    for uid, row in definitions.items():
        source = combat['talents'][uid]
        if uid in effects:
            name = effects[uid]['PvE'][0]
            require(effects[uid]['PvP'][0] == name, 'Inconsistent mode labels: ' + uid)
            text[uid] = [effects[uid][mode][1] for mode in MODES]
        else:
            name = source['name']
            text[uid] = native(row, source)
        admission.check(uid, name, row['en'])
        name = re.sub(r'\s*\n\s*', ' / ', name)
        require(name == source['name'].replace('\n', ' / '), 'Combat talent mismatch: ' + uid + ' ' + name)
        ref = row['asset_ref']
        require(ref or name == '……但不能碰', 'Missing talent sprite: ' + uid)
        value = dict(c=row['category'], zh=name, en=row['en'], i=image(ref) if ref else None,
                     s=sorted(slots[uid], key=slot_order.index), o=owners[uid])
        if row.get('requirement'):
            value['q'] = row['requirement']
        if 'base' in row:
            base = row['base']
            require(base not in perfect and definitions[base]['category'].replace('_ordinary', '_perfect') ==
                    row['category'], 'Ambiguous perfect talent: ' + uid)
            if row['basis'] == 'name_stem_only':
                require(re.sub('^Perfect(?:ly)? ', '', row['en']) == definitions[base]['en'] and
                        source['native'].lower().split('_perfect')[0] == combat['talents'][base]['native'].lower(),
                        'Recheck named talent: ' + uid)
            else:
                require(row['basis'] == 'native_parent', 'Unrecognized pairing source: ' + uid)
            perfect[base] = uid
        result[uid] = value
    entries = []
    for uid, talent in result.items():
        base = definitions[uid].get('base')
        for i, attr in enumerate(('b', 'p')):
            body = segments(text[uid][i], text[base][i] if base else None)
            # In a comparison, reserve gold for changed numbers on the perfect side.
            if not base and (uid in perfect or talent['c'].endswith('_perfect')):
                body = [[value, 'o' if color == 'g' else color] for value, color in body]
            if not i or body != talent['b']:
                talent[attr] = body
        if not base and re.fullmatch(r'(weapon|gear)_(ordinary|perfect|unique)', talent['c']):
            entries.append({'id': uid, **({'f': perfect[uid]} if uid in perfect else {})})
        if talent['c'].endswith('_exotic'):
            for item in talent['o']:
                items[item].setdefault('x', []).append(uid)
    for item in items.values():
        if item['q'] == 'exotic':
            item['x'].sort(key=order.get)
    for group in sets.values():
        require(group.get('u') in result, 'Missing four-piece talent: ' + group['zh'])
        for part, slot in (('c', 'chest'), ('b', 'backpack')):
            require(result[group[part]]['o'] == [group['items'][slot]], 'Check set enhancement: ' + group['zh'])
    return result, entries, items, list(sets.values()), weapons
