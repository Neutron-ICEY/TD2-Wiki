"""Project the PvE threat inputs not present in the shared combat and equipment catalogs."""
import argparse
import ast
from functools import lru_cache
import hashlib
import json
import os
import re
from pathlib import Path
from tempfile import NamedTemporaryFile

from tools.equipment import native_tree as tree
from tools.equipment.weapons_native import WeaponNative
from tools.skills.catalog import provenance
from tools.game_resources import consumed_build
from tools.skills.formulas import expression
from tools.skills.native import Skills
from .__main__ import OUTPUT, ROOT, read, serialize
from .combat_catalog import COMBAT, ROLES
from .prototype_view import VIEW

SKILL_RECORDS = ROOT / 'data/skills/records.json'
DEST = OUTPUT.with_name('threat.json')
HUNTER = 'hunter/game system data/'
ROGUE = 'rogue/game system data/juice/'
ATTR = ROGUE + 'attribute/dictionary/'
ITEM = HUNTER + 'juice/item/'
SCRIPT = 'hunter/skillscript/'
INPUTS = {
    'W': 'Weapon.ThreatPerBullet', 'F': 'WeaponThreatPerBulletFlatBonus',
    'P': 'WeaponThreatPerBulletPositiveModBonus', 'N': 'WeaponThreatPerBulletNegativeModBonus',
    'Dp': 'WeaponThreatPerBulletDamageModPositiveFlatBonus',
    'Dn': 'WeaponThreatPerBulletDamageModNegativeFlatBonus',
    'Gp': 'ThreatTotalGeneratedPositiveModBonus', 'Gn': 'ThreatTotalGeneratedNegativeModBonus',
}
FINALS = {'B': 'ThreatPerBulletFinal', 'D': 'ThreatPerBulletDamageModFinal', 'G': 'ThreatTotalGeneratedModFinal'}


@lru_cache(maxsize=None)
def document(raw, source):
    return tree.parse((raw / source).read_text('utf-8-sig'))


def one(rows):
    row, = rows
    return row


def named(raw, source, header):
    return one(n for n in tree.walk(document(raw, source)) if n['header'].split(' <')[0] == header)


def loc(source, node):
    return f"{source}:{node['line']}"


def formula_tree(node, fields):
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return node.value
    if isinstance(node, (ast.Name, ast.Attribute)):
        return one(k for k, v in fields.items() if v.lower() == ast.unparse(node))
    if isinstance(node, ast.BinOp):
        op = {ast.Add: '+', ast.Sub: '-', ast.Mult: '*'}[type(node.op)]
        return [op, formula_tree(node.left, fields), formula_tree(node.right, fields)]
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'max' and len(node.args) == 2 and not node.keywords:
        return ['max', *(formula_tree(arg, fields) for arg in node.args)]
    raise ValueError('Unreviewed threat expression: ' + ast.unparse(node))


def attributes(raw_root, paths):
    schema = HUNTER + 'fruit/weapon/weapon.fruit'
    paths.add(schema)
    field, = (text.split() for text in (raw_root / schema).read_text('utf8').splitlines()
              if text.strip().startswith('float myThreatPerBullet '))
    result = {'W': {'name': INPUTS['W'], 'type': field[0], 'default': float(field[2]), 'source': schema}}
    for key, name in {**INPUTS, **FINALS}.items():
        if key == 'W':
            continue
        file = 'attribute_dictionary' if key == 'G' else 'weapon_dictionary' if key in FINALS else '_bonus_dictionary'
        source = ATTR + file + '.mdict'
        paths.add(source)
        n = named(raw_root, source, 'AttributeDefinition ' + name)
        raw = tree.prop(n, 'myOriginalFormula').strip('"')
        if tree.child(n, 'mySpecializations'):
            raise ValueError('Review threat attribute specializations: ' + name)
        row = {'name': name, 'uid': n['header'].split('uid=')[1].split()[0],
               'type': tree.prop(n, 'myBonusType'), 'source': loc(source, n)}
        if key in FINALS:
            row.update(raw=raw, expr=formula_tree(expression(raw), INPUTS))
        else:
            row['default'] = float(raw)
        result[key] = row
    return result


def set_effects(raw, records, mapping, attrs, combat, paths):
    sets = {}
    for binding in mapping['entities']:
        entity = records[binding['id']]
        rows = [e for e in entity['effects'] if e.get('模式') == 'PvE' and e.get('属性ID') == 'bonus_increased_threat']
        if not rows:
            continue
        effect = one(rows)
        src = one({b['source'] for b in binding['bindings'] if b['source'].endswith('.mgearset')})
        unlocks = one(n for n in tree.walk(document(raw, src)) if n['header'] == 'myUnlocks')
        native = [(n, b) for n in unlocks['children'] for b in tree.child(n, 'myEffects')['children']
                  if tree.prop(b, 'myAttributeUID') == attrs['P']['uid']]
        unlock, bonus = one(native)
        count, value = int(tree.prop(unlock, 'myRequiredNumberOfItems')), float(tree.prop(bonus, 'myValue'))
        if count != int(effect['件数']) or value != float(effect['数值']) / 100:
            raise ValueError('Reader / native set discrepancy: ' + src)
        paths.add(src)
        key = binding['id']
        projected = one(r for r in combat['sets'][key]['effects'] if r.get('pieces') == count
                        and r.get('value') == value * 100 and r.get('unit') == '%'
                        and r['name'] == effect['属性'] and r['id'] == effect['效果ID'])
        sets[key] = projected['id']
    return sets


def thrower_preset(combat):
    """Bind the extra archetype to existing growth rows, without generating a parallel HP table."""
    def binding(name):
        uid, npc = one((uid, n) for uid, n in combat['npcs'].items() if n['native'] == name)
        if npc['archetype'] != 'Thrower' or not npc['profile']:
            raise ValueError('Invalid thrower binding: ' + name)
        return uid, npc

    def roles(row):
        # combat_catalog.growth keys non-Cleaner throwers by progression, role and faction flag.
        progression, minimum, flag = row['profile'].split('/')
        if minimum != row['role'] or flag != '0':
            raise ValueError('Review thrower progression: ' + row['native'])
        return {role: f'{progression}/{role}/{flag}' for role in ROLES[ROLES.index(minimum):]}

    uid, base = binding('bla_thrower')
    legendary, leg = binding('leg_thrower')
    named_uid, named_row = binding('leg_thrower_named')
    if named_row['role'] != 'Named' or leg['faction'] != 'Legendary' or named_row['faction'] != 'Legendary':
        raise ValueError('Review legendary thrower bindings')
    return dict(uid=uid, profiles=roles(base), legendaryUid=legendary, legendaryProfiles=roles(leg),
                legendaryNamed=dict(uid=named_uid, profile=named_row['profile']))


def melee_preset(combat):
    # The standard Black Tusk tank does not use MeleeThreatProfile.
    uid, row = one((uid, n) for uid, n in combat['npcs'].items() if n['native'] == 'cul_tank')
    if row['archetype'] != 'Tank' or row['role'] != 'Elite':
        raise ValueError('Review melee tank archetype or rank')
    return dict(uid=uid, profiles={row['role']: row['profile']})


def npc_bindings(combat, thrower):
    """Mirror encounter.representativeNpc for every supported level-40 party size."""
    uids = {}
    count = 0
    for key, preset in {**combat['representatives'], 'thrower': thrower, 'melee': melee_preset(combat)}.items():
        for difficulty in range(1, 7):
            for role, growth in preset['profiles'].items():
                uid = preset['uid']
                if difficulty == 5:
                    if role == 'Named':
                        named_row = preset['legendaryNamed']
                        if named_row is None:
                            continue
                        uid, growth = named_row['uid'], named_row['profile']
                    elif role in preset.get('legendaryProfiles', {}):
                        uid, growth = preset['legendaryUid'], preset['legendaryProfiles'][role]
                cases = combat['profiles'][growth]['cases']
                for party in range(1, 5):
                    pair = cases.get(f'40/{difficulty}/{party}')
                    if not pair or pair[0] <= 0 or pair[1] < 0:
                        raise ValueError(f'Missing 40/{difficulty}/{party} growth: {key}/{role}')
                uids[uid] = None
                count += 1
    return list(uids), count


def npc_profiles(native, combat, uids, paths):
    schema = HUNTER + 'fruit/ai/threatprofiles.fruit'
    profile = HUNTER + 'juice/ai/threatprofiles/threatprofiles.juice'
    paths.update((schema, profile))
    rows = {n['header'].split()[1]: n for n in document(native.root, profile)['children']}

    def effective(name, kind):
        defaults = named(native.root, schema, 'class ' + kind)
        values = {s.split()[1]: float(s.split()[2]) for s, _ in defaults['properties'] if s.startswith('float ')}
        flags = {s.split()[1]: s.split()[2] == 'TRUE' for s, _ in defaults['properties'] if s.startswith('bool ')}
        chain = []
        while name:
            if name in chain:
                raise ValueError('Threat profile cycle: ' + name)
            if not rows[name]['header'].startswith(kind + ' '):
                raise ValueError('Profile type mismatch: ' + name)
            chain.append(name)
            name = rows[name]['header'].partition(' : ')[2]
        for key in reversed(chain):
            for text, _ in rows[key]['properties']:
                field, value = text.split(maxsplit=1)
                if field in values:
                    values[field] = float(value)
                elif field in flags:
                    flags[field] = value == 'TRUE'
                else:
                    raise ValueError('Unreviewed profile field: ' + field)
        return {**values, **flags}

    result = []
    for uid in uids:
        npc = combat['npcs'][uid]
        row = native.record(npc['source'], uid)
        if row['internal_name'] != npc['native']:
            raise ValueError('NPC identity mismatch: ' + uid)
        action = native.scalar(row, 'myActionThreatProfile').removeprefix('= ')
        base = native.scalar(row, 'myBaseThreatProfile').removeprefix('= ')
        result.append(dict(uid=uid, base=base, action=action,
                           fields={**effective(action, 'ActionThreatProfile'), **effective(base, 'BaseThreatProfile')}))
    return result


def decoy(raw_root, paths):
    dictionary = ATTR + 'player_skill_dictionary.mdict'
    fields = {'base': 'Decoy_Distraction_Threat_Base', 'bonus': 'Decoy_Distraction_Threat_mod_Bonus'}
    base, bonus, final = [named(raw_root, dictionary, 'AttributeDefinition ' + name) for name in
                          (fields['base'], fields['bonus'], 'Decoy_Distraction_Threat_Final')]
    if any(tree.child(n, 'mySpecializations') for n in (base, bonus, final)):
        raise ValueError('Review decoy threat specializations')
    bonus_uid = bonus['header'].split('uid=')[1].split()[0]
    final_uid = final['header'].split('uid=')[1].split()[0]
    raw = tree.prop(final, 'myOriginalFormula').strip('"')
    src = ITEM + 'skill_tier_decoy_distraction.mskilltier'
    bonuses = {0: float(tree.prop(bonus, 'myOriginalFormula', '0'))}
    for n in tree.walk(document(raw_root, src)):
        if n['header'].startswith('SkillTierUnlock '):
            value = tree.child(tree.child(n, 'myEffects'), 'BonusAttributeRef Threat')
            if tree.prop(value, 'myAttributeUID') != bonus_uid:
                raise ValueError('Review decoy tier target')
            bonuses[int(tree.prop(n, 'myRequiredAttributeValue'))] = float(tree.prop(value, 'myValue'))
    graph = SCRIPT + 'skill_player_decoy_update.mskillscriptgraph.decompiled'
    paths.update((dictionary, src, graph))
    text = (raw_root / graph).read_text('utf8')
    attribute = re.search(r'\[41004\] = \{([^{}]*)\}', text)
    if not attribute or final_uid not in attribute[1] or '"Agent:Attribute"' not in attribute[1]:
        raise ValueError('Review decoy threat attribute on the player')

    def constant(node):
        block = re.search(r'\[' + str(node) + r'\] = \{([^{}]*)\}', text)
        return float(re.search(r'\bvalue = (-?[\d.]+),', block[1])[1])
    # These edges distinguish values sent to the node from unrelated nearby constants.
    for edge in ('41008 0 41004 1', '41004 0 41009 1', '41009 0 41002 2', '40951 0 40950 1',
                 '41013 0 41009 2', '41126 0 41125 2', '41135 0 41134 2',
                 # The same enemy must be mechanical AND have a valid owner.
                 '41075 75 41120 1', '41075 75 41123 1', '41123 0 41124 1',
                 '41120 0 41121 1', '41124 0 41121 2', '41121 0 41117 1',
                 '41016 0 41125 1', '41125 0 41117 2', '41016 0 41117 3',
                 '41117 0 40944 2', '41134 0 41129 2', '41070 0 41066 2'):
        if edge + ',' not in text:
            raise ValueError('Review decoy wiring: ' + edge)
    return dict(base=float(tree.prop(base, 'myOriginalFormula')), expr=formula_tree(expression(raw), fields),
                dictionary=loc(dictionary, final), tiers=[bonuses[i] for i in range(8)],
                scale=constant(41013), mech=constant(41126), owner=constant(41135),
                radius=constant(40951), source=graph)


def graph_node(text, node, kind):
    block = re.search(r'^[ \t]*\[' + str(node) + r'\] = \{([^{}]*)\}', text, re.M)
    if not block or f'type = "{kind}"' not in block[1]:
        raise ValueError(f'Review graph node {node} ({kind})')
    return text.count('\n', 0, block.start()) + 1, block[1]


def derived_scripts(raw, paths):
    channel = 'SkillScript:ChangeHealth'
    result = {}
    for key, name, node in [('negotiator', 'gearset_negotiatorsdilemma_warlock', 878),
                            ('turmoil', 'talent_bewildered', 76), ('echo', 'augment_echo', 26),
                            ('bloom', 'weapon_blossom_harvest', 339)]:
        source = SCRIPT + 'skillscript_' + name + '.mskillscriptgraph.decompiled'
        paths.add(source)
        text = (raw / source).read_text('utf8')
        line, _ = graph_node(text, node, channel)
        # Only the explicit script graph is known. Native consumers may still emit detection messages.
        if re.search(r'\btype = "[^"]*(?:FireEvent|FireWeapon|ShootProjectile|DetectionHit)', text, re.I):
            raise ValueError('Review additional script detection path: ' + name)
        result[key] = dict(channel=channel, node=node, explicitDetectionHit=False, source=f'{source}:{line}')
        if key != 'turmoil':
            continue
        graph_node(text, 113, 'SkillScript:FindAgentsInSphere')
        graph_node(text, 120, 'Script:CombinationFilterAnd')
        edges = ['120 0 113 2', '116 0 120 6', '119 0 120 7', '121 0 120 8']
        excluded = []
        for port, (value, test, negate) in enumerate(
                [(216, 211, 215), (217, 220, 221), (218, 223, 224), (219, 226, 227), (254, 255, 256)], 1):
            _, block = graph_node(text, value, 'native:Constant')
            graph_node(text, test, 'RShared_AgentFilterNPCArchetypeNode')
            graph_node(text, negate, 'Script:CombinationFilterNot')
            edges.extend([f'{value} 0 {test} 1', f'{test} 0 {negate} 1', f'{negate} 0 120 {port}'])
            excluded.append(re.search(r'value = "(\w+)",\s+valueType = "BT::NPCArchetypeEnum"', block)[1])
        if any(edge + ',' not in text for edge in edges):
            raise ValueError('Review Turmoil recipient filters')
        result[key]['excludedArchetypes'] = excluded
    return result


def device_weapon(native, npc, default_w, detection):
    _, props, _ = native.collection(npc, 'myPrimaryWeapons')
    source = one(props)['raw_value'].strip('"')
    head = one(row for row in native.document(source)['resources'] if row['resource_type'] == 'Weapon')
    weapon = next(row for row in native.lineage(head) if row['internal_name'])
    owner, props, _ = native.collection(head, 'myFireEvents')
    event = one({p['context'][len(owner['parents']) + 2]['resource_type'] for p in props})
    if event != 'FullAutoFireEvent':
        raise ValueError('Review deployment fire event: ' + event)
    override = [p['raw_value'] for p in props if p['field'] == 'myCausesDetectionHit']
    causes_hit = one(override) if override else detection
    return dict(item=source, uid=weapon['resource_uid'], name=weapon['internal_name'],
                source=f"{weapon['_source']}:{weapon['location']['line_lf']}", event=event,
                W=float(native.scalar(head, 'myThreatPerBullet', default_w)), rpm=int(native.scalar(head, 'myRPM')),
                myDetectionSoundType=native.scalar(head, 'myDetectionSoundType').removeprefix('= '),
                myCausesDetectionHit=causes_hit == 'TRUE')


def skill_values(skills, records, variant, paths):
    tiers = skills.tier_data(variant['uid'])
    paths.update([variant['source'], *tiers['sources']])
    panel = variant['stats']
    fields = {key: one(uid for uid in panel['attributes']
                       if records['attributes'][uid]['key'].endswith('_' + key + '_Final'))
              for key in ('damage', 'duration')}
    used = set()
    values = []
    for level in range(8):
        active = {uid: e['value'] for uid, e in tiers['pve'][level-1]['effects'].items()} if level else {}
        evaluate = skills.dictionary.evaluator('pve', active, used, {tiers['required_attribute']: level})
        row = {key: round(evaluate(uid), 9) for key, uid in fields.items()}
        for key, uid in fields.items():
            if row[key] != panel['values']['pve'][level][panel['attributes'].index(uid)]:
                raise ValueError('Skill projection differs from native dictionary: ' + uid)
        values.append(row)
    paths.update(skills.dictionary.by_uid[uid]['source'] for uid in used)
    return values


def device_cadence(native, npc, key, paths):
    """Follow normal-control BT:Shoot inputs 10 (duration) and 11 (pre-aim)."""
    source = native.scalar(npc, 'myBehavior').strip('"') + '.decompiled'
    paths.add(source)
    # Behavior nodes also carry nested editor positions, unlike skill script nodes.
    text = re.sub(r'editorData = \{[^{}]*\},', '', (native.root / source).read_text('utf8'))
    edges = {(int(dst), int(port)): (int(src), int(out)) for src, out, dst, port in
             re.findall(r'^[ \t]*(\d+) (-?\d+) (\d+) (\d+),', text, re.M)}

    def linked(node, port, output=0):
        src, out = edges[node, port]
        if out != output:
            raise ValueError('Review behavior input in ' + source)
        return src

    def constant(node):
        _, block = graph_node(text, node, 'native:Constant')
        return float(re.search(r'value = ([\d.]+),\s+valueType = "float"', block)[1])

    def limits(shoot, port):
        if key == 'turret':
            value = constant(linked(shoot, port))
            return [value, value]
        generator = linked(shoot, port, -101)
        _, block = graph_node(text, generator, 'internal:Compound')
        if 'name = "generators/random/randomize value by range"' not in block:
            raise ValueError('Review drone timing generator')
        bounds = []
        for end in (101, 102):
            convert = linked(generator, end)
            graph_node(text, convert, 'internal:TypeSelectByLabel')
            bounds.append(constant(linked(convert, 1)))
        return bounds

    # The turret's ordered and autonomous attack branches must agree.
    nodes = [25901, 25934] if key == 'turret' else [25694]
    timings = []
    for node in nodes:
        graph_node(text, node, 'BT:Shoot')
        timings.append(dict(burst=limits(node, 10), aim=limits(node, 11)))
    if timings[0] != timings[-1]:
        raise ValueError('Review divergent turret timing')
    return dict(source=source, nodes=nodes, **timings[0])


def deployments(native_root, native, attrs, paths):
    records, skills = read(SKILL_RECORDS), Skills(native_root)
    schema = HUNTER + 'fruit/weapon/weapon.fruit'
    detection = one(line.split()[2] for line in (native.root / schema).read_text('utf8').splitlines()
                    if line.strip().startswith('bool myCausesDetectionHit '))
    devices = {}
    for key, name, graph, nodes in [
            ('turret', 'turret_assault', 'rogue/skillscript/skill_player_turret_deploy', (2484, 2504)),
            ('drone', 'drone_assault', 'rogue/skillscript/skill_player_drone_surveyor', (21602,))]:
        variant = one(v for f in records['families'].values() for v in f['variants']
                      if v['source'] == ROGUE + 'item/s_mod_' + name + '.mitem')
        graph += '.mskillscriptgraph.decompiled'
        paths.add(graph)
        text = (native.root / graph).read_text('utf8')
        source = HUNTER + 'juice/ai/npc/player_' + name + '.mnpc'
        for node in nodes:
            _, block = graph_node(text, node, 'SkillScript:SpawnNPC')
            if f'myNPCFile = "{source}"' not in block:
                raise ValueError('Review spawn binding: ' + name)
        npc = one(row for row in native.document(source)['resources'] if row['resource_type'] == 'NPC')
        devices[key] = dict(skillUid=variant['uid'], uid=npc['resource_uid'], name=npc['internal_name'],
                            source=f"{source}:{npc['location']['line_lf']}", graph=graph, spawnNodes=nodes,
                            myAddedBaseThreat=float(native.scalar(npc, 'myAddedBaseThreat')),
                            myIgnoreThreats=native.scalar(npc, 'myIgnoreThreats') == 'TRUE',
                            base=native.scalar(npc, 'myBaseThreatProfile').removeprefix('= '),
                            action=native.scalar(npc, 'myActionThreatProfile').removeprefix('= '),
                            cadence=device_cadence(native, npc, key, paths),
                            weapon=device_weapon(native, npc, attrs['W']['default'], detection),
                            tiers=skill_values(skills, records, variant, paths))
    return devices


def verified_catalog(path):
    content = path.read_bytes()
    envelope = json.loads(content)
    if serialize(envelope['data']) != content:
        raise ValueError(f'Invalid catalog checksum or encoding: {path.name}')
    return envelope


def shared_catalogs():
    projection, combat = verified_catalog(OUTPUT), verified_catalog(COMBAT)
    data, db = projection['data'], combat['data']
    if (data['schema'] != 1 or db['schema'] != 2 or db['baseRevision'] != projection['sha256']
            or data['build'] != db['build']):
        raise ValueError('Damage catalog revision mismatch')
    if (db['prototypeView'] != VIEW.relative_to(ROOT).as_posix()
            or hashlib.sha256(VIEW.read_bytes()).hexdigest() != db['inputs'][db['prototypeView']]):
        raise ValueError('Prototype view revision mismatch')
    return projection, combat


def validate_projection():
    """Preview and packaging also require the current skill records."""
    if validate_shared_projection() != hashlib.sha256(SKILL_RECORDS.read_bytes()).hexdigest():
        raise ValueError('Threat catalog revision mismatch')


def validate_shared_projection():
    """Check the distributed catalogs against the same skill input digest."""
    projection, combat = shared_catalogs()
    data = verified_catalog(DEST)['data']
    if (data['schema'] != 4 or data['build'] != projection['data']['build']
            or data.get('skillsRevision') != projection['data']['evidence']['files']['data/skills/records.json']
            or data['baseRevision'] != projection['sha256'] or data['combatRevision'] != combat['sha256']):
        raise ValueError('Threat catalog revision mismatch')
    db = combat['data']
    thrower = thrower_preset(db)
    uids, _ = npc_bindings(db, thrower)
    if (data['thrower'] != thrower or data['melee'] != melee_preset(db)
            or any('mySkillBaseThreat' not in p['fields'] for p in data['profiles'])
            or [p['uid'] for p in data['profiles']] != uids
            or len(data['decoy']['tiers']) != 8):
        raise ValueError('Incomplete threat profiles or decoy tiers')
    if (set(data['devices']) != {'turret', 'drone'}
            or any(len(d['tiers']) != 8 or any(t['damage'] <= 0 or t['duration'] <= 0 for t in d['tiers'])
                   or any(not 0 < d['cadence'][k][0] <= d['cadence'][k][1] for k in ('burst', 'aim'))
                   or d['weapon']['rpm'] <= 0 or not d['weapon']['myCausesDetectionHit']
                   for d in data['devices'].values())
            or set(data['derived']) != {'negotiator', 'turmoil', 'echo', 'bloom'}
            or any(row['channel'] != 'SkillScript:ChangeHealth' or row['explicitDetectionHit']
                   for row in data['derived'].values())
            or not data['derived']['turmoil']['excludedArchetypes']):
        raise ValueError('Incomplete deployment or derived damage inputs')
    for key, effect in data['setEffects'].items():
        if not any(row['id'] == effect for row in db['sets'][key]['effects']):
            raise ValueError('Threat set effect is not in the combat catalog: ' + effect)
    return data['skillsRevision']


def project(native_root=ROOT):
    document.cache_clear()
    projection, combat = shared_catalogs()
    data, db = projection['data'], combat['data']
    records = ROOT / 'data/equipment/records.json'
    if hashlib.sha256(records.read_bytes()).hexdigest() != db['inputs']['data/equipment/records.json']:
        raise ValueError('Combat equipment bindings are stale')
    paths = set()
    raw = native_root / 'resources/game/current/raw_files'
    game = WeaponNative(raw)
    attrs = attributes(raw, paths)
    if attrs['B']['raw'] != data['formulas']['threatperbulletfinal']['base']:
        raise ValueError('Review bullet threat in the shared projection')
    sets = set_effects(raw, read(records)['entities'], read(ROOT / 'data/equipment/native-map.json'), attrs, db, paths)
    thrower = thrower_preset(db)
    uids, _ = npc_bindings(db, thrower)
    profiles = npc_profiles(game, db, uids, paths)
    script = decoy(raw, paths)
    devices = deployments(native_root, game, attrs, paths)
    derived = derived_scripts(raw, paths)
    proof = provenance(native_root, {'raw_files/' + path for path in paths.union(game.cache)})
    if (set(proof['batches']) != {data['sourceId']} or
            consumed_build(proof['batches']) != data['build']):
        raise ValueError('Unexpected threat input version')
    return dict(schema=4, skillsRevision=hashlib.sha256(SKILL_RECORDS.read_bytes()).hexdigest(),
                devices=devices, derived=derived, melee=melee_preset(db),
                build=data['build'], baseRevision=projection['sha256'], combatRevision=combat['sha256'],
                attrs=attrs, setEffects=sets, thrower=thrower, profiles=profiles, decoy=script, evidence=proof)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('generate', 'check'))
    parser.add_argument('--native-root', type=Path, default=ROOT,
                        help='Read resources/game and its manifest from this checkout. Output remains local.')
    args = parser.parse_args()
    dataset = project(args.native_root.resolve())
    content = serialize(dataset)
    if not DEST.is_file() or content != DEST.read_bytes():
        if args.action == 'check':
            raise SystemExit('Threat projection differs from the selected inputs')
        with NamedTemporaryFile(dir=DEST.parent, delete=False) as f:
            f.write(content)
        os.replace(f.name, DEST)
    print(f"{args.action}: {len(dataset['profiles'])} NPC profiles, {len(dataset['setEffects'])} set effects, "
          f"{len(dataset['decoy']['tiers'])} decoy tiers, {len(dataset['devices'])} armed devices")


if __name__ == '__main__':
    main()
