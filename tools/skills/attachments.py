"""Join slot tags, modifier rolls, cosmetics and specialization unlocks by identity."""
import re
from tools.asset_import.text_evidence import metadata_literal_value
from tools.equipment import native_tree as tree
from tools.equipment.weapon_damage import SETTINGS, f32, generation_curve_value, level_power_bounds
from tools.equipment.native_attributes import roll_value
from .native import TAGS, block, identity, image_path, refs, scalar, sprite, tags


# Confirmed by the build 26862566 acquisition audit. Preserve both native identities.
DEVELOPMENT_ITEMS = {
    'B005013565F04CD90005328856CF92C1': 'developer_item',
    '5D4179F15D14BB4B000339A596734EEC': 'developer_cache',
}
DEFLECT_DURATION = 'F34855CA5CB88E4B00072FD56CD900BD'


def specializations(source):
    elements = {}
    for p in source.raw.glob('*/game system data/juice/playerspecializations/*.mplayerspecializationelement'):
        rel = p.relative_to(source.raw).as_posix()
        for n in source.read(rel)['children']:
            item = scalar(n, 'myItemType')
            if n['header'].startswith('PlayerSpecializationElementItem ') and item and not item.endswith('NULLREFERENCE'):
                elements[identity(n)] = (tree.reference(item)['uid'], rel, int(scalar(n,'myCost','0')))
    result = {}
    for p in source.raw.glob('*/game system data/juice/playerspecializations/*.mplayerspecialization'):
        rel = p.relative_to(source.raw).as_posix()
        n = source.item(rel,'PlayerSpecialization')
        for slot in tree.walk(block(n,'myElementGridByLevels')):
            link = scalar(slot,'myElement')
            if not link or link.endswith('NULLREFERENCE'):
                continue
            elem = tree.reference(link)['uid']
            if elem in elements:
                item, path, cost = elements[elem]
                result.setdefault(item, []).append(dict(uid=identity(n), name=source.localized(n,'myName'),
                    sprite=sprite(n), source=rel, element=elem, element_source=path, cost=cost))
    return result


def roll_reference(value):
    match = re.fullmatch(r'= (.+) 0{32}',value)
    if not match:
        raise ValueError('Unrecognized skill mod value reference '+value)
    return match[1].strip('"')


def mod_configs(source):
    version = tree.item_generation_version(source.native)
    base = 'hunter/game system data/juice/itemgeneration/'
    path = base+f'configs/configs_mods_skills_{version}.mitemgenerationconfigs'
    pools_path = base+f'attributelists/skillmod_attributelist_{version}.mitemgenerationattributelists'
    curves_path = base+f'attributelists/attributelist_{version}.mitemgenerationattributelists'
    definitions = source.read(pools_path)
    if 'include "'+curves_path+'"' not in [line.lower() for line,_ in definitions['properties']]:
        raise ValueError('Skill mod attribute curves include changed')
    def brackets(node):
        return [dict(max_power=int(scalar(r,'myMaxPower','-1')),a=scalar(r,'myA','0'),b=scalar(r,'myB','0'),c=scalar(r,'myC','0'))
                for r in node['children']]
    def multipliers(node):
        return {scalar(r,'myQuality','Grey'):scalar(r,'myModifier','1') for r in node['children']}
    curves = {n['header'].split(' ',1)[1].strip('"'):brackets(n) for n in source.read(curves_path)['children']
              if n['header'].startswith('ItemGenerationBracketedCurve ')}
    modifiers = {n['header'].split(' ',1)[1].strip('"'):multipliers(n) for n in definitions['children']
                 if n['header'].startswith('QualityCurveModifierList ')}
    def attribute(node):
        values = dict(line.split(' ',1) for line,_ in node['properties'])
        for key, catalog, decode in [('myRangeMin',curves,brackets),('myRangeMax',curves,brackets),
                                     ('myQualityModifiers',modifiers,multipliers)]:
            inline = tree.child(node,key)
            if inline is not None:
                values[key] = decode(inline)
            elif key in values and roll_reference(values[key]) not in catalog:
                raise ValueError('Unresolved native skill mod '+key+' '+values[key])
        return values
    pools, configs = {}, {}
    for node in definitions['children']:
        if node['header'].startswith('AttributeListContainer '):
            pools[identity(node)] = [attribute(a) for a in block(node,'myAttributes')['children']]
    for node in source.read(path)['children']:
        link = scalar(node,'myItemGenerationConfigLink')
        if not link or link.endswith('NULLREFERENCE'):
            continue
        key = tree.reference(link)['uid']
        if key in configs:
            raise ValueError('Ambiguous skill attachment configuration ' + key)
        qualities = {}
        for quality in block(node,'myAttributeSlots')['children']:
            slots = []
            for slot in block(quality,'mySlots')['children']:
                links = refs(block(slot,'myPossibleAttributeLists'))
                pool_ids = [r['uid'] for r in links]
                if not all(uid in pools for uid in pool_ids):
                    raise ValueError('Unknown skill attachment attribute pool')
                preset = scalar(slot,'myPresetAttribute')
                slots.append(dict(pools=pool_ids, preset=preset if preset and int(preset,16) else None,
                                  preset_percentage=tree.prop(slot,'myPresetPercentage')))
            qualities[scalar(quality,'myQuality','Grey')] = slots
        configs[key] = qualities
    definitions, = [n for n in tree.walk(source.read(SETTINGS)) if n['header']=='myPowerDefinitions']
    level = 40
    return configs, dict(config_source=path,pool_source=pools_path,curve_source=curves_path,level=level,
                         power_source=SETTINGS, power_range=list(level_power_bounds(definitions, level)),
                         curves=curves,quality_modifiers=modifiers,pools=pools)


def roll_attributes(slot, pools):
    if slot['preset']:
        return (slot['preset'],)
    return tuple(dict.fromkeys(row['myAttribute'] for uid in slot['pools'] for row in pools[uid]))


def roll_range(row, slot, quality, settings):
    def resolve(field, catalog, default=None):
        value = row.get(field, default)
        return settings[catalog][roll_reference(value)] if isinstance(value,str) else value

    def endpoint(field, power):
        for bracket in resolve(field, 'curves'):
            if bracket['max_power']==-1 or power <= bracket['max_power']:
                return generation_curve_value(power,bracket['a'],bracket['b'],bracket['c'])
        raise ValueError('No skill modifier curve at Power '+str(power))

    low_power, high_power = settings['power_range']
    low, high = endpoint('myRangeMin',low_power), endpoint('myRangeMax',high_power)
    multiplier = f32(resolve('myQualityModifiers','quality_modifiers',{}).get(quality,1))
    preset = slot['preset_percentage']
    bounds = (low, high, multiplier)
    if preset is not None and float(preset)>=0:
        result = roll_value(bounds, f32(f32(preset)*f32(.01)))
        return result,result
    return roll_value(bounds, 0), roll_value(bounds, 1)


def roll_values(slots, quality, settings):
    result = {}
    for slot in slots:
        for pool in slot['pools']:
            for row in settings['pools'][pool]:
                uid = row['myAttribute']
                if slot['preset'] and slot['preset']!=uid:
                    continue
                bounds = roll_range(row,slot,quality,settings)
                if uid in result and bounds!=result[uid]:
                    raise ValueError('Ambiguous skill modifier curve '+uid)
                result[uid] = bounds
    return result


def attach(source, families):
    from tools.equipment.admission import Admission
    blocked = Admission.load(source.raw.parents[3]).blocked()
    specs = specializations(source)
    def tree_reward(uid):
        matches = specs.get(uid,[])
        if len(matches)>1:
            raise ValueError('Ambiguous specialization reward '+uid)
        return matches[0] if matches else None
    tag_names = {}
    for node in tree.walk(source.read(TAGS)):
        if scalar(node,'myTag') and scalar(node,'myUIName'):
            tag_names[scalar(node,'myTag')] = source.localized(node,'myUIName',True)
    sockets = {}
    currency_path = 'hunter/game system data/juice/currencies/currencies.rejuice'
    for f in families.values():
        f['skins'] = []
        for slot in f['sockets']:
            slot['names'] = [tag_names.get(tag) for tag in slot['tags']]
            slot['mods'] = []
            for tag in slot['tags']:
                if tag in sockets:
                    raise ValueError('Ambiguous player skill slot tag ' + tag)
                sockets[tag] = (f,slot)
        for v in f['variants']:
            v['specialization'] = tree_reward(v['uid'])
            if v['cost']:
                currency = source.item(currency_path, 'CurrencyDefinition', v['cost']['currency']['uid'])
                v['cost']['name'] = source.localized(currency,'myUIName',True)
                if v['cost']['amount']:
                    v['cost'].update(sprite=sprite(currency), color=scalar(currency,'myColor'))
            boo = source.item(v['boo_source'], 'BOOSkillMod', v['boo_uid'])
            v['expansion'] = scalar(boo,'myIsExpansionMod','FALSE') == 'TRUE'
            v['specialization_only'] = scalar(boo,'myIsSpecializationMod','FALSE') == 'TRUE'
            campaign_path = scalar(boo,'myPrimeTargetCampaignPlaylistSource').lower()
            if campaign_path:
                campaign = source.item(campaign_path,'PrimeTargetCampaignPlaylist')
                v['campaign'] = dict(source=campaign_path, uid=identity(campaign),
                    name=source.localized(block(campaign,'myTargetInformation'),'myName'))
    configs, settings = mod_configs(source)
    pools = settings['pools']
    used_pools = {}
    paths = sorted(source.raw.glob('*/game system data/juice/item/s_mod_attachment*.mitem'))
    parents = {n['header'].partition(' : ')[2].lower() for path in paths
               for n in source.read(path.relative_to(source.raw).as_posix())['children']}
    for path in paths:
        if path.stem.lower() in parents:
            continue
        rel = path.relative_to(source.raw).as_posix()
        for node in source.read(rel)['children']:
            matches = [sockets[t] for t in tags(node,'myModTags') if t in sockets]
            if not matches:
                continue
            (family,slot), = matches
            uid = identity(node)
            if uid in blocked:
                continue
            item = dict(uid=uid, name=source.localized(node,'myUIName',optional=True), source=rel)
            if item['name'] and not item['name']['zh']:
                literal = re.search(r'\btext = (.*?), type =', scalar(node,'myUIName'))
                if literal:
                    item['name']['embedded'] = metadata_literal_value(literal[1])
            if node['header'].startswith('SkillVFXModItem '):
                if slot['slot'] != 'SkillSkin':
                    raise ValueError('VFX item outside skin socket ' + uid)
                item['art'] = image_path(node,'myLogoTexture')
                family['skins'].append(item)
                continue
            link = scalar(node,'myItemGenerationConfig')
            config = tree.reference(link)['uid'] if link and not link.endswith('NULLREFERENCE') else None
            quality = configs.get(config)
            item.update(config=config, qualities=quality, tags=tags(node,'myTags'),specialization=tree_reward(uid))
            if scalar(node,'myShouldGenerateItem') == 'FALSE':
                for bonus in block(node,'myAttributeBonuses')['children']:
                    if not bonus['header'].startswith('BonusAttributeRef '):
                        raise ValueError('Unrecognized fixed skill mod effect '+uid)
                    attr = scalar(bonus,'myAttributeUID')
                    item.setdefault('fixed_bonuses',[]).append(dict(attribute=attr,value=float(scalar(bonus,'myValue'))))
                    source.used.add(attr)
            if item['specialization']:
                item['preset_level'] = float(scalar(node,'myPrescriptedLevel'))
                if int(item['preset_level']) != settings['level']:
                    raise ValueError('Specialization mod level changed: '+uid)
            if uid in DEVELOPMENT_ITEMS:
                if item['specialization'] or 'Loot' in item['tags'] or item['qualities']:
                    raise ValueError('Development item acquisition changed: '+uid)
                item['availability'] = DEVELOPMENT_ITEMS[uid]
            elif not item['specialization'] and 'Loot' not in item['tags']:
                item['availability'] = 'unconfirmed'
            slot['mods'].append(item)
            for slots in (quality or {}).values():
                for selection in slots:
                    for pool in selection['pools']:
                        used_pools[pool] = pools[pool]
                        source.used.update(r['myAttribute'] for r in pools[pool])
                    if selection['preset']:
                        source.used.add(selection['preset'])
    settings['pools'] = used_pools
    curve_names = {roll_reference(r[k]) for rows in used_pools.values() for r in rows
                   for k in ('myRangeMin','myRangeMax') if isinstance(r[k],str)}
    settings['curves'] = {k:settings['curves'][k] for k in sorted(curve_names)}
    return settings
