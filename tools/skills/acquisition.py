"""Resolve reviewed mission and Guardian rewards against the quartermaster's item identities."""
from tools.equipment import native_tree as tree
from .native import block, identity, scalar

JUICE = 'hunter/game system data/juice/'
MISSION_FILES = ('mm31_tombs', 'mm32_lowline', 'mm33_wall_street', 'mm34_tanker', 'sm_nz40_sm44')
AREA = JUICE+'pearl/pearl_dru.mpearlarea'
TUTORIAL = JUICE+'ui/loadingtips/hunter_fullscreen_tip_boo_quartermaster_first_time.mloadingtip'
QUARTERMASTER_UI = 'hunter/nodes/compounds/boo_skillsetdetails.mcompoundnode.decompiled'


def item_reward(source, owner, reference, variant):
    path, reward = source.linked(owner,reference,'.mreward')
    if (not reward['header'].startswith('RewardItem ') or
            scalar(reward,'myItemTypeFile').lower()!=variant['source'] or
            scalar(reward,'myIsRewardUsedAsTeaser','FALSE')!='FALSE'):
        raise ValueError('Skill reward does not grant the expected item: '+path)
    return dict(reward_uid=identity(reward), reward_source=path)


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
