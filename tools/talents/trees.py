"""Project the visible specialization trees and check their prerequisites and point budgets."""
import re
from graphlib import TopologicalSorter

from tools.publish import require
from tools.publish.bundle import safe_path
from .text import TAG, segments

ORDER = ('Firewall', 'Gunner', 'Technician', 'Demolitionist', 'Sharpshooter', 'Survivalist')


def layout(tree):
    slots = {s['index']: s for s in tree['slots']}
    require(len(slots) == len(tree['slots']), 'Repeated specialization slot')
    # Survivalist slots 7 and 24 grant the very same three elements. Slot 7 also covers branch 19.
    if tree['name']['en'] == 'Survivalist':
        def chain(i):
            return [lv['element'] for lv in slots[i]['levels']]

        require(chain(7) == chain(24) and len(chain(7)) == 3 and
                all(slots[7][k] == slots[19][k] for k in ('row', 'column')), 'Recheck Survivalist layout')
        del slots[7]
        require(len(slots) == 26, 'Unexpected Survivalist node count')
    require(slots[0]['levels'] and tree['elements'][slots[0]['levels'][0]['element']]['role'] == 'signature',
            'Missing signature weapon')
    where, occupied = {}, set()
    for i, slot in slots.items():
        point = slot['row'], slot['column']
        # The hidden weapon slot is drawn at the centre, spanning two rows and two columns.
        area = {(2, 3), (2, 4), (3, 3), (3, 4)} if i == 0 else {point}
        require(occupied.isdisjoint(area), f'Overlapping specialization nodes: {point}')
        require(0 <= point[0] < 6 and 0 <= point[1] < 8, 'Specialization slot outside the tree')
        occupied.update(area)
        for level, row in enumerate(slot['levels'], 1):
            uid = row['element']
            require(uid not in where, 'Repeated specialization element: ' + uid)
            where[uid] = [i, level]
    require(where.keys() == tree['elements'].keys(), 'Missing specialization element')
    return slots, where


def branches(nodes, tree):
    costs = {n['s']: sum(v['p'] for v in n['lv']) for n in nodes}
    total = sum(costs.values())
    graph = {n['s']: {s for v in n['lv'] for s, _ in v['q'] if s != n['s']} for n in nodes}
    require(set(TopologicalSorter(graph).static_order()) == graph.keys(), 'Invalid prerequisite graph')
    caps = []
    for node in nodes:
        if node['k'] == 'branch':
            cap = node['cap']
            targets = [s for s, deps in graph.items() if node['s'] in deps]
            expected = [15] * 7 if cap == 45 else [5, 5]
            require([costs[s] for s in targets] == expected, 'Check shared specialization branch')
            total -= sum(expected) - cap
            node['to'] = targets
            caps.append(cap)
    require(sorted(caps) == ([5, 45] if tree['name']['en'] == 'Technician' else [45]) and
            total == tree['cap'] == 165, 'Incorrect specialization cap')


def reward(root, registry, node, first, last, skills, items, weapons, image, spec_uid, grants):
    role = first['role']
    name = first.get('name')
    node['d'] = segments(first.get('description'))
    if role == 'branch':
        node['cap'] = first['cap']
    if 'asset_ref' in first:
        node['i'] = image(first['asset_ref'])
    if role in ('signature', 'sidearm'):
        uid = last['uid']
        item = items[uid]
        node.update(w=uid, t=grants[uid]['ExoticFixed' if role == 'signature' else 'OrangeFixed'])
        if role == 'signature':
            node['i'] = item['i']
        name = dict(zh=item['n'], en=weapons[uid]['英文原名'])
    if 'family' in first:
        family = skills['families'][first['family']]
        node['f'] = family['zh']
        node['l'] = registry['skill-family-' + first['family'].split(':')[1]]['title']
        if role == 'skill':
            item = family['variants'][first['uid']]
            node['d'] = item['description']
            node['i'] = image(item['icon'])
            redirect = registry['skill-variant-' + first['uid'].lower()]
            source = safe_path(root, redirect['source']).read_text('utf8')
            target = re.search(r'\[\[([^]|]+)\]\]', source)
            require(target and target[1].startswith(node['l'] + '#'), 'Missing skill target: ' + first['uid'])
            node['l'] = target[1]
        else:
            require(role == 'skill_mod', 'Unexpected skill reward')
            item = family['mods'][first['uid']]
        require(item['spec'] == spec_uid, 'Skill belongs to another specialization')
        name = item
    for lang in ('zh', 'en'):
        node[lang] = TAG.sub('', name[lang] or '').strip()
    if first.get('bonuses'):
        node['b'] = [[v['name'], f"{v['value']:+g}" if v['native'] == 'WeaponClipSizeFlatBonus'
                      else f"{v['value'] * 100:+g}%"] for v in first['bonuses']]


def project(root, registry, trees, skills, combat, talents, items, weapons, admission, image):
    result, pending = [], []
    by_name = {s['name']['en']: s for s in trees}
    require(set(ORDER) == by_name.keys() and len(trees) == len(ORDER), 'Unexpected specialization roster')
    for name in ORDER:
        tree = by_name[name]
        admission.check(tree['uid'])
        slots, where = layout(tree)
        elements = tree['elements']
        granted = {e['uid'] for e in elements.values() if e['role'] == 'talent'}
        require(granted == set(combat['grants'][tree['uid']]['specialization']), 'Talent mismatch: ' + name)
        nodes = []
        for i, slot in slots.items():
            chain = slot['levels']
            first, last = elements[chain[0]['element']], elements[chain[-1]['element']]
            role = first['role']
            node = dict(s=i, r=slot['row'], c=slot['column'], k=role, lv=[])
            for level in chain:
                el = elements[level['element']]
                require(role == el['role'] and el['cost'] >= 0, 'Invalid specialization level')
                lv = dict(p=el['cost'], q=[where[u] for u in level['requires']])
                require(all(s != i or rank <= len(node['lv']) for s, rank in lv['q']),
                        'Invalid prerequisite within slot')
                if role == 'talent':
                    lv['t'] = el['uid']
                elif 'uid' in el:
                    uid = el['uid']
                    # Only explicitly reviewed pending rewards may enter an offline, blocked candidate.
                    if admission.reviews.get(uid, {}).get('status') == 'pending':
                        pending.append(uid)
                    else:
                        admission.check(uid)
                    if 'level_text' in el:
                        lv['d'] = TAG.sub('', el['level_text']).strip()
                node['lv'].append(lv)
            if role == 'talent':
                node['i'] = talents[first['uid']]['i']
            else:
                reward(root, registry, node, first, last, skills, items, weapons, image, tree['uid'], combat['grants'])
            nodes.append(node)
        branches(nodes, tree)
        result.append(dict(zh=tree['name']['zh'], en=name, i=image(tree['asset_ref']), cap=tree['cap'], n=nodes))
    return result, sorted(set(pending))
