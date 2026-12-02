"""Resolve reviewed mission and Guardian rewards against the quartermaster's item identities."""
import re
from tools.equipment import native_tree as tree
from .native import block, identity, scalar

JUICE = 'hunter/game system data/juice/'
MISSION_FILES = ('mm31_tombs', 'mm32_lowline', 'mm33_wall_street', 'mm34_tanker', 'sm_nz40_sm44')
AREA = JUICE+'pearl/pearl_dru.mpearlarea'
TUTORIAL = JUICE+'ui/loadingtips/hunter_fullscreen_tip_boo_quartermaster_first_time.mloadingtip'
QUARTERMASTER_UI = 'hunter/nodes/compounds/boo_skillsetdetails.mcompoundnode.decompiled'
CENTRAL_PARK_PICKUP = 'hunter/scripts/scr_dru_mm53_thepearl_beat09.mscript.decompiled'


def item_reward(source, owner, reference, variant):
    path, reward = source.linked(owner,reference,'.mreward')
    if (not reward['header'].startswith('RewardItem ') or
            scalar(reward,'myItemTypeFile').lower()!=variant['source'] or
            scalar(reward,'myIsRewardUsedAsTeaser','FALSE')!='FALSE'):
        raise ValueError('Skill reward does not grant the expected item: '+path)
    return dict(reward_uid=identity(reward), reward_source=path)


def central_park_pickup(source, by_boo):
    mission_path = JUICE+'mission/mm53_thepearl.mmission'
    mission = source.item(mission_path,'Mission')
    graph = source.native.file(CENTRAL_PARK_PICKUP).read_text('utf8')
    group = re.search(r'^\t\t\[124281\] = \{(.*?)^\t\t\},',graph,re.M|re.S)
    if not group or 'myMissionUID = #'+identity(mission)+',' not in graph:
        raise ValueError('Central Park pickup mission or script group changed')
    body = group[1]
    def node(number, kind):
        match = re.search(r'^\t{5}\['+str(number)+r'\] = \{(.*?)^\t{5}\},',body,re.M|re.S)
        if not match or '"'+kind+'"' not in match[1]:
            raise ValueError('Central Park pickup node changed: '+str(number))
        return match[1]
    # The prop interaction iterates players, checks the owned BOO variant and
    # wires the successful branch to a specific RewardItem (not the mission reward).
    wires = {s.strip().rstrip(',') for s in body.splitlines()}
    expected = {'124339 0 124284 20','124285 -101 124321 50','124321 75 125933 0','125935 0 125933 1',
                '125933 10 125936 1','125936 3 124342 2','124343 0 124342 1','124321 75 124342 0'}
    if not expected<=wires:
        raise ValueError('Central Park skill interaction or reward connections changed')
    node(124284,'Script:ScriptPropSpawn')
    node(124285,'script/prop interaction listener')
    node(124321,'Script:AgentIterator')
    node(125933,'Script:BaseOfOperationHasSkillModNode')
    node(125936,'native:ImpulseSelect')
    node(124342,'Script:Reward')
    boo_uid = re.search(r'#&([0-9A-F]{32}),',node(125935,'RShared:BOOSkillMod'))[1]
    if boo_uid not in by_boo:
        if any(v['mod_tag']=='Pulse_Howl' for v,_ in by_boo.values()):
            raise ValueError('Central Park pickup no longer grants the reviewed BOO variant')
        return
    v,grant = by_boo[boo_uid]
    reward = item_reward(source,v['boo_source'],grant,v)
    if '#&'+reward['reward_uid']+',' not in node(124343,'RShared:Reward'):
        raise ValueError('Central Park skill pickup reward identity changed')
    prop_name = re.search(r'value = "([^"]+)"',node(124339,'native:Constant'))[1]
    prop, = [n for n in source.read(JUICE+'dynamicpropspawn/dynamicpropspawnlist.juice')['children']
             if n['header'].partition(' < uid=')[0]=='DynamicSpecificInteractionPropSpawnInfo '+prop_name]
    interaction = scalar(prop,'myInteraction')
    interaction_set, = source.read(interaction)['children']
    entry, = block(interaction_set,'myList')['children']
    ref = tree.reference(scalar(entry,'myParams'))
    params = source.item(JUICE+'interaction/interactionpresets.juice','InteractionParams',ref['uid'])
    action = source.localized(block(block(params,'myActionList'),'InteractionAction Interact'),'myUILabel')
    v['pickup'] = dict(source=CENTRAL_PARK_PICKUP,mission_source=mission_path,mission_uid=identity(mission),
                       mission_name=source.localized(mission,'myHeadingText'),prop=prop_name,action=action,**reward)


def bind_acquisition(source, families):
    by_boo, by_reward = {}, {}
    for family in families.values():
        for v in family['variants']:
            boo = source.item(v['boo_source'],'BOOSkillMod',v['boo_uid'])
            grant = scalar(boo,'myReward')
            if grant and not grant.endswith('NULLREFERENCE'):
                by_boo[v['boo_uid']] = (v,grant)
                uid = tree.reference(grant)['uid']
                if uid in by_reward:
                    raise ValueError('Ambiguous skill reward identity '+uid)
                by_reward[uid] = v

    central_park_pickup(source,by_boo)
    for name in MISSION_FILES:
        path = JUICE+'mission/'+name+'.mmission'
        mission = source.item(path,'Mission')
        group_path, group = source.linked(path,scalar(mission,'myReward'),'.mreward')
        for line,_ in block(group,'myRewardReferences')['properties']:
            if not line.startswith('RewardItem ') or line.endswith('NULLREFERENCE'):
                continue
            reference = line[line.index('<'):]
            v = by_reward.get(tree.reference(reference)['uid'])
            if v is None:
                continue
            if 'mission' in v:
                raise ValueError('Multiple direct mission rewards for '+v['uid'])
            v['mission'] = dict(source=path,uid=identity(mission),name=source.localized(mission,'myHeadingText'),
                                group_source=group_path,group_uid=identity(group),
                                **item_reward(source,group_path,reference,v))

    area = source.item(AREA,'PearlArea')
    for boss in block(area,'myGuardians')['children']:
        mod = scalar(boss,'mySkillMod')
        if not mod or mod.endswith('NULLREFERENCE'):
            continue
        pair = by_boo.get(tree.reference(mod)['uid'])
        if pair is None:
            continue
        v, grant = pair
        reward = scalar(boss,'mySkillModReward')
        if tree.reference(reward)!=tree.reference(grant) or 'guardian' in v:
            raise ValueError('Guardian reward identity requires review: '+boss['header'])
        v['guardian'] = dict(source=AREA,area_uid=identity(area),area=source.localized(area,'myName'),
                             key=boss['header'],name=source.localized(boss,'myName'),
                             **item_reward(source,v['boo_source'],grant,v))

    pages = block(source.item(TUTORIAL,'LoadingTip'),'myFullScreenList')
    return dict(source=TUTORIAL, platform=source.localized(block(pages,'FullScreenTip "Panel 1 Play"'),'myDescription'),
                variant=source.localized(block(pages,'FullScreenTip "Panel 2 Skill"'),'myDescription'))
