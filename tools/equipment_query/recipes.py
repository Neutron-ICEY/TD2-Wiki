"""Project individual level 40 recipes using the Reader's acquisition and costing rules."""
import json
import subprocess

from tools.brand_sets.slots import SLOT_LABELS
from tools.equipment.crafting import requirements
from tools.publish import require
from tools.publish.bundle import read_json

MONEY = '4F5DDEA2539EBF9C00001554F176623B'
PURPOSES = {'craft': '制作图纸', 'reconfigure': '重新配置图纸', 'conversion': '外观转换图纸'}
SOURCES = {
    'retaliation_blueprint': 'retaliation', 'incursion_blueprint': 'paradise',
    'field_research_blueprint': 'spec', 'reconstructed_cache': '@rebuilt',
    'settlement_blueprint': 'projects', 'mission_boss_blueprint': 'boss', 'mission_cache_blueprint': 'boss',
    'summit_blueprint': 'summit', 'summit_challenge_blueprint': 'summit', 'vendor': 'inaya',
    'lullaby_pack': '', 'ruthless_pack': '',
}


def acquisition(root):
    # Use the same exclusions and origin/condition handling as the equipment pages.
    script = """
const r = process.cwd(), a = require('./tools/equipment/acquisition.cjs');
const c = require('./tools/equipment/crafting.cjs').load(r);
const d = require('./tools/equipment/database.cjs').load(r);
const {facts, byTarget} = a.resolve(c, d, a.rules(r));
process.stdout.write(JSON.stringify({facts, byTarget}));
"""
    return json.loads(subprocess.check_output(['node', '-e', script], cwd=root))


def confirmed(crafting, routes):
    """A configured output alone does not prove the player could obtain its blueprint."""
    for uid, bp in crafting['blueprints'].items():
        if bp['random'] or not bp['obtainable']:
            continue
        target, = bp['targets']
        if bp['purpose'] == 'craft':
            if not any(r['kind'] == 'craft' and r['entry'] == uid for r in routes.get(target, ())):
                continue
        elif not routes.get(uid):
            continue
        cost = requirements(crafting, uid, quality='Orange', item_level=40)
        yield uid, target, bp['purpose'], cost


def materials_used(root):
    crafting = read_json(root / 'data/equipment/crafting.json')
    recipes = confirmed(crafting, acquisition(root)['byTarget'])
    return {uid for _, _, _, cost in recipes for uid in cost['currencies'] if uid != MONEY}


def paper_source(method):
    kind, text = method['kind'], method['text']
    if kind == 'blueprint_reward_pool':
        return {'完成计划': 'projects', '接管警戒等级3以上的控制点': 'control'}[text]
    if kind == 'progression_blueprint':
        for token, key in [('高峰大厦', 'summit'), ('铁驹行动', 'ironhorse'),
                           ('招募依娜亚', 'inaya'), ('计划', 'projects')]:
            if token in text:
                return key
        raise ValueError('Unknown progression blueprint source: ' + text)
    return SOURCES[kind]


def origins(methods, fact, purpose):
    result = list(dict.fromkeys((paper_source(m), m['text']) for m in methods))
    if fact.get('blueprintGroups') and result and len({key for key, _ in result}) == 1:
        # Preserve the Reader's combined alternatives, e.g. 需持有 A 或 B.
        group, = (g for g in fact['blueprintGroups'] if g['title'] == PURPOSES[purpose])
        return [(result[0][0], text) for text in group['methods']]
    return result


def item_tags(nodes):
    for node in nodes:
        for prop in node['properties']:
            if prop.startswith('myItemTag '):
                yield prop.split(' ', 1)[1]
        yield from item_tags(node['children'])


def recipes(crafting, facts, routes, items, meta, materials):
    plans, targets, random = {}, {}, {}

    def owner(uid):
        item = crafting['items'][uid]
        eid = item['entity_id']
        if item['kind'] != 'named':
            return eid
        if item['record_id'] in items:
            return item['record_id']
        require(eid.startswith('weapon:') and items[eid]['k'] == 'named',
                'Unmatched named crafting item: ' + uid)
        return eid

    def consumes(tag, sid, action):
        # A required item is distinct from a currency and may refer to a specific crafting variant.
        providers = [u for u, it in crafting['items'].items() if tag in it['tags']]
        if action == 'reconfigure':
            require(any(owner(u) == sid for u in providers), 'Mismatched reconfiguration input: ' + sid)
            return [sid, items[sid]['z']]
        source, = {owner(u) for u in providers}
        label = items[source]['z']
        if tag == 'Desert_Eagle':
            label = '顶级 ' + label
        elif tag == 'Model_686_CQF':
            label = '制作版' + label
        elif tag.startswith('Crafting_CQE_Item_Component_'):
            label += ' · 枪套'
        choices = {x['entry'] for u in providers for x in routes.get(u, ()) if x['kind'] == 'craft'}
        if action == 'craft' and choices:
            exact, = choices
            return [source, label, exact]
        return [source, label]

    for uid, target, action, cost in confirmed(crafting, routes):
        sid, model = owner(target), crafting['items'][target]
        slot = SLOT_LABELS.get(model['slot'], '')
        item = items[sid]
        sources = origins(routes.get(uid, ()), facts[sid], action)
        amounts = cost['currencies']
        price = amounts.pop(MONEY)
        require(price > 0 and all(k in materials and n > 0 for k, n in amounts.items()),
                'Unknown ingredient or invalid cost: ' + uid)
        used = [consumes(t, sid, action) for t in item_tags(cost['item_requirements'])]
        require(action == 'craft' or len(used) == 1, 'Check consumed item: ' + uid)
        targets[uid] = dict(uid=target)
        if 'parts' in meta[sid]:
            parts = meta[sid]['parts']
            part = next((p for p in parts if p['uid'] == target), None)
            if part is None:
                # Petrov and Wyvern have separately identified craft-only models.
                require(model['name'] and 'Crafting_Armor' in model['tags'], 'Unmatched equipment model: ' + target)
                part = dict(uid=target, slot=slot, n=model['name'] + '（制作版）')
                parts.append(part)
            require(part['slot'] == slot, 'Equipment slot mismatch: ' + target)
            targets[uid]['model'] = part['n']
        plans[uid] = dict(id=sid, op=action, slot=slot, sources=sources, m=list(amounts.items()), price=price, use=used)
        item['r'].append(uid)

    for bp in crafting['blueprints'].values():
        if bp['random'] and bp['obtainable']:
            for target in bp['targets']:
                sid = owner(target)
                require(any(p['uid'] == target for p in meta[sid]['parts']), 'Invalid random target: ' + target)
                random.setdefault(sid, []).append(dict(target=target, name=bp['name']))

    for plan in plans.values():
        for source, _, *pin in plan['use']:
            if pin:
                require(plans[pin[0]]['id'] == source and plans[pin[0]]['op'] == 'craft',
                        'Invalid consumed item recipe: ' + pin[0])
    slots = list(SLOT_LABELS.values())
    for sid, item in items.items():
        ids = item['r']
        ids.sort(key=lambda u: (list(PURPOSES).index(plans[u]['op']), not plans[u]['sources'],
                                slots.index(plans[u]['slot']) if plans[u]['slot'] else 0))
        if 'parts' in meta[sid]:
            # A shared source heading in the per-slot matrix must apply to every column.
            require(all(plans[u]['op'] == 'craft' and plans[u]['sources'] == plans[ids[0]]['sources'] for u in ids),
                    'Distinct equipment recipe sources need separate columns: ' + sid)
        direct = [r['text'] for r in facts[sid]['equipment']]
        for op, label in [('craft', '制作台制作'), ('conversion', '制作台外观转换')]:
            require(any(t.startswith(label) for t in direct) == any(plans[u]['op'] == op for u in ids),
                    'Reader and recipe disagree: ' + sid)
    return plans, targets, random
