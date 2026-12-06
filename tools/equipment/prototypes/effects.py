from collections import defaultdict
import posixpath
import re

from tools.asset_import.native_graph import frames
from tools.equipment import native_tree as tree
from tools.equipment.native_attributes import native_categories
from tools.equipment.weapon_damage import SETTINGS
from tools.skills.native import block, identity
from .source import fields


def graph_path(owner, path):
    return posixpath.normpath(posixpath.join(posixpath.dirname(owner),path) if path.startswith('.') else path).lower()


def script_graph(game, source, node):
    path = graph_path(source, tree.prop(node,'myGraphFilename').strip('"'))
    scripts, pending, scope_rows = [], [path], {}
    while pending:
        owner = pending.pop()
        if owner in scope_rows:
            continue
        game.paths.add('raw_files/'+owner+'.decompiled')
        scopes = []
        for scope, frame in frames(owner,game.raw).items():
            nodes = frame['nodes']
            operations = []
            for i, n in nodes.items():
                typ = n.get('type','')
                if not typ:
                    continue
                props = {k:v for k,v in n.items() if k not in ('line','type','lastId','pins','graph')}
                if 'myAttributeUID' in n:
                    game.attributes.add(n['myAttributeUID'].removeprefix('#&'))
                operations.append(dict(node=i,type=typ,fields=props,line=n['line']))
                filename = n.get('filename')
                if filename and typ=='SkillScript:RunSkillScript':
                    wrapper = graph_path(owner, filename)
                    script, = game.read(wrapper)['children']
                    linked = graph_path(wrapper,tree.prop(script,'myGraphFilename'))
                    scripts.append(dict(source=wrapper,uid=identity(script),graph=linked))
                    pending.append(linked)
                elif filename and filename.lower().endswith('.mcompoundnode'):
                    pending.append(graph_path(owner,filename))
            if operations:
                scopes.append(dict(scope=list(scope),nodes=operations,connections=frame['edges']))
        scope_rows[owner] = scopes
    sheet = next((c for c in node['children'] if c['header'].startswith('myPropertySheet')),None)
    props = fields(sheet) if sheet else {}
    return dict(uid=identity(node),source=source,graph=path,propertySheet=props,invokes=scripts), scope_rows


def parameters(game, node, name):
    result = []
    for p in block(node,name)['children']:
        uid = tree.prop(p,'myAttributeUID')
        game.attributes.add(uid)
        if p['header'].startswith('CurveFormulaBonusAttributeRef '):
            result.append(dict(attribute=uid, **{k:float(tree.prop(p,'my'+k,'0')) for k in 'ABC'}))
        elif p['header'].startswith('BonusAttributeRef '):
            result.append(dict(attribute=uid,value=float(tree.prop(p,'myValue','0'))))
        else:
            raise ValueError('Unreviewed augment parameter '+p['header'])
    return result


def preset_parameter_sources(game, groups, evidence):
    declared = {s.get('preset') for group in groups.values() for s in group['slots']}
    references = {}
    for uid,talent_ids in evidence.get('presetParameterBindings',{}).items():
        if uid not in declared:
            continue
        for tid in talent_ids:
            if tid not in game.ids:
                continue
            src,node = game.locate(tid,{'Talent'})
            modes = {'default':parameters(game,node,'myBonusList')}
            for override in block(node,'myTalentOverrides')['children']:
                if tree.prop(override,'myUseOverrideBonusList')=='TRUE':
                    modes[tree.prop(override,'myOverrideType','PvP')] = parameters(game,override,'myOverrideBonusList')
            if any(p['attribute']==uid for rows in modes.values() for p in rows):
                references.setdefault(uid,{})[tid] = dict(source=src,line=node['line'],
                    name=game.localized(node,'myUIName',True),parameters=modes)
    return references


def augments(game, uids):
    rows, graphs = {}, {}
    for uid in sorted(uids):
        source, node = game.locate(uid,{'Talent'})
        script_source, script = game.linked(source,tree.prop(node,'mySkillScript'),'.mskillscriptjuice')
        binding, script_graphs = script_graph(game,script_source,script)
        graphs.update(script_graphs)
        branches = {'default':dict(parameters=parameters(game,node,'myBonusList'),
                                    curves=parameters(game,block(node,'myAugmentTalentOverrides'),'myOverrideBonusList'))}
        for override in block(node,'myTalentOverrides')['children']:
            mode = tree.prop(override,'myOverrideType','PvP')
            if tree.prop(override,'myUseOverrideBonusList') != 'TRUE' or set(fields(override)) - {'myOverrideType','myUseOverrideBonusList'}:
                raise ValueError('Review augment mode switches '+uid)
            branches[mode] = dict(parameters=parameters(game,override,'myOverrideBonusList'), curves=[])
        for override in block(node,'myPvPAugmentOverrides')['children']:
            mode = tree.prop(override,'myOverrideType','PvP')
            branches[mode]['curves'] = parameters(game,block(override,'myOverrideBonusCurve'),'myOverrideBonusList')
        rows[uid] = dict(source=source,line=node['line'], name=game.localized(node,'myUIName'),
                         description=game.localized(node,'myToolTipText'),sprite=game.register_icon(node),
                         branches=branches,script=binding)
        game._icon_owners.add(uid)
    return rows, graphs


def attributes(game, layout_uids, panel, shared, pools, augments, primary):
    dictionary = game.dictionary
    category = native_categories(game.read(SETTINGS))
    ids = defaultdict(list)
    for key, row in shared['identities'].items():
        if row.get('native_uid'):
            ids[row['native_uid']].append(key)
    for rule in shared['rules']:
        if rule.get('native_uid') and rule['attribute_id'] not in ids[rule['native_uid']]:
            ids[rule['native_uid']].append(rule['attribute_id'])
    # Follow exact dictionary symbols, including mode specializations. Keep formulas in
    # their own attribute definitions so a shared final stat has one owner.
    pattern = re.compile(r'[A-Za-z_]\w*')
    inputs, consumers = defaultdict(set), defaultdict(set)
    for uid, row in dictionary.by_uid.items():
        for expression in [row['formula'],*(s for pair in row['branches'] for s in pair)]:
            for token in pattern.findall(expression or ''):
                matches = dictionary.names.get(token.lower(),[])
                if len(matches)==1 and matches[0] != uid:
                    inputs[uid].add(matches[0])
                    consumers[matches[0]].add(uid)
    initial = set(game.attributes) | set(panel) | set(panel.values())
    wanted = initial | {u for key in initial for u in consumers[key]}
    wanted.update(u for key in panel.values() for u in inputs[key])
    result = {}
    roles = dict(roll={u for p in pools.values() for u in p.get('rolls',{})}, schematic=layout_uids,
                 primary=set(primary), panelInput=set(panel), panelOutput=set(panel.values()),
                 augmentParameter={p['attribute'] for t in augments.values() for b in t['branches'].values() for p in b['parameters']})
    for uid in sorted(wanted):
        if uid in dictionary.ambiguous or uid not in dictionary.by_uid:
            raise ValueError('Unresolved attribute definition '+uid)
        d = dictionary.by_uid[uid]
        result[uid] = dict(d, roles=[k for k,v in roles.items() if uid in v],
                           wikiAttributeIds=sorted(ids[uid]),categories=sorted(category.get(uid,[])),
                           formulaInputs=sorted(inputs[uid] & wanted),consumers=sorted(consumers[uid] & wanted))
    return result
