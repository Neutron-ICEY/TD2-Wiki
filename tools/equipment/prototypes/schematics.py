import re

from tools.asset_import.native_graph import frames
from tools.equipment import native_tree as tree
from tools.skills.native import block, identity, tags
from .source import GSD, ITEM_SCHEMA, JUICE, fields, numbers, target


def system(game, crafting):
    source = JUICE+'crafting/prototypegear_definitions.juice'
    schema = GSD+'fruit/crafting/prototypegeardefinitions.fruit'
    n, = game.read(source)['children']
    def setting(key):
        return int(tree.prop(n,key,game.default(schema,'PrototypeGearDefinitions',key)))
    xp_source = JUICE+'class/xpsystem.rejuice'
    xp, = [z for z in tree.walk(game.read(xp_source)) if z['header']=='myPrototypeGearXP']
    xp_schema = GSD+'fruit/class/xpsystem.fruit'
    xp_values = {key:float(tree.prop(xp,key,game.default(xp_schema,'PrototypeGearXP',key)))
                 for key in ('myPrototypeXPPercentage','myPrototypeXPPerLevelSQ','myPrototypeXPPerLevel','myPrototypeXPBase','myPrototypeMaxLevel')}
    panel = {tree.prop(a,'myAttributeUID'):tree.prop(a,'myUIStatsOverrideAttributeUID')
             for a in block(n,'myAugmentBonusUIStatsOverrides')['children']}
    currency = target(tree.prop(n,'myCurrency'))
    csource = crafting['currencies'][currency]['source']
    cur = game.item(csource,'CurrencyDefinition',currency)
    rules = {}
    for row in block(n,'myLayoutSourceInfos')['children']:
        label = game.localized(row,'mySourceText',optional=True)
        if label is None:
            raise ValueError('Unbound source text at line '+str(row['line']))
        rules[label['guid']] = dict(text=label,tags=tags(row,'myItemTags'),introductionLevel=int(tree.prop(row,'myIntroductionLevel','0')))
    tips, tutorial_images = {}, {}
    for p in sorted(game.raw.glob(JUICE+'ui/loadingtips/*prototype*')):
        src = p.relative_to(game.raw).as_posix()
        doc = game.read(src)
        for z in tree.walk(doc):
            for line, line_no in z['properties']:
                key = line.split(' ',1)[0]
                if 'guid = #' in line:
                    value = game.localized(z,key,optional=True)
                    if value:
                        tips[value['guid']] = dict(source=src,field=key,text=value)
                if key in ('myImage','myReminderImage'):
                    img = 'images/hunter/baked/ui/loose_images/tutorials/'+line.split(' ',1)[1].strip('"').lower()+'.png'
                    if (game.root/'resources/game/current'/img).is_file():
                        game.paths.add(img)
                        tutorial_images.setdefault(img,[]).append(dict(source=src,field=key,line=line_no))
    # SourceInfo selects when ANY listed item tag matches, according to the class declaration.
    game.text(GSD+'fruit/crafting/sourceinfo.fruit')
    switches = {}
    for namespace in ('hunter','rogue'):
        for directory in ('ui','nodes/compounds'):
            for file in sorted((game.raw/namespace/directory).rglob('*.decompiled')):
                raw = file.read_bytes()
                if b'RClient_' not in raw:
                    continue
                calls = {m.decode() for m in re.findall(rb'type = "(RClient_\w+)"',raw)
                         if b'AugmentedReality' not in m and any(word in m for word in
                         (b'Prototype',b'Schematic',b'Augment',b'TerminalAttribute',b'LayoutReplacement'))}
                if calls:
                    path = file.relative_to(game.raw).as_posix()
                    switches[path] = sorted(calls)
                    game.paths.add('raw_files/'+path)
    lab = 'hunter/nodes/compounds/item_protolab.mcompoundnode.decompiled'
    lab_text = game.text(lab)
    availability = {tuple(re.findall(r'"(\w+)"',s)) for s in re.findall(
        r'selectorType = "RShared:PrototypeLayoutReplaceAttributeAvailability",\s*storedEnum = \{([^}]+)\}',lab_text)}
    states, = availability
    warnings = {}
    for key,guid in [('duplicate','3F3558C96AB27463000713997ECD8156'),('namedAttribute','3F3558C96AB274A9000713B4CD7C8CE0'),
                     ('namedTalent','3F3558C96AB26CE70009A40DC1FB48F1')]:
        if 'guid = #'+guid not in lab_text:
            raise ValueError('Missing prototype laboratory replacement warning '+guid)
        warnings[key] = dict(guid=guid,**{lang:game.native.localization(lang).get(guid) for lang in ('en','zh')})
    tinkering = JUICE+'crafting/tinkering_definitions.juice'
    excluded, = [tags(z,'myExcludedQualities') for z in game.read(tinkering)['children'] if tree.child(z,'myExcludedQualities')]
    season = 'hunter/skillscript/skillscript_y8s4_s20_season9_coremodifier.mskillscriptgraph.decompiled'
    season_bonuses, tuning = [], []
    for scope, frame in frames(season.removesuffix('.decompiled'),game.raw).items():
        for i,v in frame['nodes'].items():
            if 'myAttributeUID' in v:
                uid = v['myAttributeUID'].removeprefix('#&')
                key = (game.dictionary.by_uid.get(uid) or {}).get('key','').lower()
                if v.get('type')=='SkillScript:AddAttributeBonus' and key.startswith('augment_'):
                    season_bonuses.append(dict(attribute=uid,node=i,line=v['line'],scope=list(scope)))
                    game.attributes.add(uid)
                if 'augment_efficiency_' in key and key.startswith('y8s4_'):
                    tuning.append(dict(attribute=uid,node=i,line=v['line']))
                    game.attributes.add(uid)
    game.paths.add('raw_files/'+season)
    modifier_src = JUICE+'gameplaymodifier/gameplaymodifier_isac_y8s4_season9_coremodifier.mgameplaymodifier'
    modifier, = game.read(modifier_src)['children']
    rule_ref, = block(modifier,'myPlayerTalentRules')['properties']
    rule_src, rule = game.linked(modifier_src,rule_ref[0][rule_ref[0].index('<'):],'.mtalentrules')
    action, = [z for z in tree.walk(rule) if z['header'].startswith('RunSkillScript ')]
    wrapper_src, wrapper = game.linked(rule_src,tree.prop(action,'mySkillScript'),'.mskillscriptjuice')
    from .effects import graph_path
    wrapper_graph = graph_path(wrapper_src,tree.prop(wrapper,'myGraphFilename'))+'.decompiled'
    script_source = season.replace('.mskillscriptgraph.decompiled','.mskillscriptjuice')
    script, = game.read(script_source)['children']
    if 'filename = "'+script_source+'"' not in game.text(wrapper_graph) or graph_path(script_source,tree.prop(script,'myGraphFilename'))+'.decompiled'!=season:
        raise ValueError('Season modifier no longer runs the reviewed augment efficiency script')
    season_binding = dict(modifier=identity(modifier),source=modifier_src,description=game.localized(modifier,'myDescription',True),
                          rule=identity(rule),ruleSource=rule_src,wrapper=identity(wrapper),wrapperSource=wrapper_src,
                          wrapperGraph=wrapper_graph,script=identity(script),scriptSource=script_source)
    conversion_ids = []
    for uid, v in crafting['material_conversions'].items():
        if currency == v['currency_uid'] or any(currency in str(crafting['crafting_rules'].get(t,{})) for t in v['tags']):
            conversion_ids.append(uid)
    return dict(source=source,schema=schema,quality='Prototype',minItemLevel=setting('myMinItemLevelRequirement'),
                upgradeCost=setting('myUpgradeCost'),changeLayoutCost=setting('myChangeLayoutCost'),
                levelCosts=[int(v) for v in numbers(block(n,'myLevelCosts'))],
                changeAugmentCosts=[int(v) for v in numbers(block(n,'myRerollCosts'))],
                terminalChanceSettings=numbers(block(n,'myDropChancesForTerminalAttributes')),
                xp=dict(source=xp_source,schema=xp_schema,**xp_values),panelOverrides=panel,sourceInfo=rules,
                currency=dict(uid=currency,source=csource,name=game.localized(cur,'myUIName'),
                              description=game.localized(cur,'myDescription'),sprite=game.register_icon(cur),
                              binding=tree.prop(cur,'myCurrencyBinding'),stacking=fields(block(cur,'myStackingLimits'))),
                conversionBlueprints=sorted(conversion_ids),tips=tips,tutorialImages=tutorial_images,uiBindings=switches,
                layoutSlotRules=dict(source=lab,states=list(states),warnings=warnings),
                tinkering=dict(source=tinkering,excludedQualities=excluded),
                seasonBonuses=dict(source=season,grants=season_bonuses,tuning=tuning,binding=season_binding))


def layouts(game, rules):
    result, attribute_ids = {}, set()
    for uid, bindings in game.ids.items():
        if not any(row[0]=='PrototypeLayout' for row in bindings):
            continue
        source, node = game.locate(uid,{'PrototypeLayout'})
        row_tags = tags(node,'myTags')
        row = dict(source=source,line=node['line'],name=game.localized(node,'myUIName',optional=True),
                   quality=tree.prop(node,'myQuality',game.default(ITEM_SCHEMA,'Item','myQuality')),
                   description=game.localized(node,'myDescription',optional=True),sprite=game.register_icon(node),
                   type=tree.prop(node,'myLayoutType',game.default(ITEM_SCHEMA,'PrototypeLayout','myLayoutType')),
                   subType=tree.prop(node,'myLayoutSubType',game.default(ITEM_SCHEMA,'PrototypeLayout','myLayoutSubType')),
                   minExpertise=int(tree.prop(node,'myMinExpertise',game.default(ITEM_SCHEMA,'PrototypeLayout','myMinExpertise'))),
                   unlockedByDefault=tree.prop(node,'myIsUnlockedByDefault',game.default(ITEM_SCHEMA,'PrototypeLayout','myIsUnlockedByDefault'))=='TRUE',
                   tags=row_tags,sourceInfo=[k for k,v in rules.items() if set(v['tags']).intersection(row_tags)])
        for field, name in [('myAddAttributes','add'),('myReplaceAttributes','replace'),('myReplaceValues','replaceValues')]:
            values = []
            for n in block(node,field)['children']:
                kind = n['header'].split()[0]
                key = 'myPercentage' if name=='replaceValues' else 'myValue'
                value = {mode:float(tree.prop(n,k,game.default(ITEM_SCHEMA,kind,k)))
                         for mode,k in [('pve',key),('pvp',key+'PvP')]}
                value['pvpAuthored'] = tree.prop(n,key+'PvP') is not None
                if name != 'replaceValues':
                    value['attribute'] = tree.prop(n,'myAttributeUID')
                    attribute_ids.add(value['attribute'])
                elif not all(0 <= value[mode] <= 1 for mode in ('pve','pvp')):
                    raise ValueError(f'Invalid schematic calibration percentile: {source}:{n["line"]}')
                if name=='replace':
                    value['coreOnly'] = tree.prop(n,'myIsCore',game.default(ITEM_SCHEMA,kind,'myIsCore'))=='TRUE'
                values.append(value)
            row[name] = values
        row['replaceTalent'] = target(tree.prop(node,'myReplaceTalent'))
        result[uid] = row
    game.attributes.update(attribute_ids)
    return result, attribute_ids


def replacement_talents(game, layouts):
    result = {}
    for uid in sorted({r['replaceTalent'] for r in layouts.values() if r['replaceTalent']}):
        source,node = game.locate(uid,{'Talent'})
        native = game.native.record(source,uid)
        row = dict(source=source,line=node['line'])
        for field,key in [('myUIName','name'),('myToolTipText','description'),('myIconSprite','sprite')]:
            owner = game.owner(native,field)
            row[key] = (game.register_icon(owner) if key=='sprite' else game.localized(owner,field,True)) if owner else None
        game._icon_owners.add(uid)
        result[uid] = row
    return result
