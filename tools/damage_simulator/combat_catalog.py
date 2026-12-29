"""Build the additive combat catalog from the reviewed build and maintained Wiki records."""
from collections import defaultdict
from functools import lru_cache
import gzip
import hashlib
import json
from pathlib import Path
import re

from tools.enemies import catalog
from tools.enemies.mechanics import definitions, dictionaries, evaluate, progression
from tools.equipment.weapons_native import WeaponNative
from tools.equipment.native import display_markup, richtext
from tools.equipment.admission import Admission, check_combat_npcs
from tools.equipment import native_tree
from tools.equipment.native_attributes import AttributeRolls, roll_value, display_roll
from tools.equipment.rules import EquipmentRules
from tools.equipment.prototypes.generation import resolved_pool
from .__main__ import BASIS, OUTPUT, RAW, ROOT, encode, read, serialize
from .prototype_view import VIEW, project

COMBAT = OUTPUT.with_name('combat.json')
PROTOTYPES = ROOT/'data/equipment/prototypes.json'
SLOTS = ('mask', 'chest', 'holster', 'backpack', 'gloves', 'kneepads')
REPRESENTATIVES = dict(bla_assault='assault', bla_rusher='rusher', bla_sniper='sniper',
                       mil_heavyweapons='heavy', bla_tank='tank', end_bigdog='bigdog',
                       hun_hunter_a='hunter')
ROLES = ('None', 'Veteran', 'Elite', 'Named')


def lines(path):
    with gzip.open(path, 'rt', encoding='utf8') as stream:
        yield from map(json.loads, stream)


def default_parameters(talent):
    block = next((p for layer in talent['layers'] for p in layer['parameters'] if p['scope'] == 'myBonusList'), {})
    result = []
    for member in block.get('members', []):
        fields = dict(s.split(' ', 1) for s in member['fields'] if ' ' in s)
        if 'myValue' in fields and 'myAttributeUID' in fields:
            result.append(dict(uid=fields['myAttributeUID'], key=member['declaration'].partition(' ')[2].strip('"'),
                               value=float(fields['myValue'])))
    return result


def talent_catalog(base, bindings):
    # Keep reviewed grant ownership and graph classification separate from native parameters.
    if bindings['build'] != base['build'] or set(bindings['talents']) != {t['uid'] for t in base['talents']}:
        raise ValueError('Talent binding scope changed')
    native = WeaponNative(RAW)
    result = {}
    for talent in base['talents']:
        uid = talent['uid']
        row = native.record(talent['source'], uid)
        def label(field):
            for language in ('zh','en'):
                try:
                    text = native.text(row,field,language)
                except (ValueError,KeyError):
                    continue
                if text:
                    return display_markup(text) if field=='myToolTipText' else text
        params = default_parameters(talent)
        for param in params:
            try:
                param['attribute'] = native.attribute_record(param['uid'])['internal_name']
            except KeyError:
                continue
        result[uid] = dict(bindings['talents'][uid], name=re.sub(r'</?color\b[^>]*>', '', label('myUIName') or talent['name']).strip(),
                           native=talent['name'], params=params, tooltip=label('myToolTipText'),
                           source=talent['source'], line=talent['layers'][0]['line'])
    # The frozen native census includes unreleased hosts. A shared talent can
    # still be granted by another item, so filter the host, not its effects.
    blocked = Admission.load(ROOT).blocked()
    grants = {uid: group for uid, group in bindings['grants'].items() if uid not in blocked}
    if any(uid not in result for group in grants.values() for choices in group.values() for uid in choices):
        raise ValueError('Unreviewed talent in grants')
    return result, grants


def complete_armor_grants(items, grants, prototypes, talents):
    # The grant census indexes an item's default quality. Multi-quality armor can
    # inherit its Orange talent slot from ChestBase or BackpackBase.
    for uid, item in items.items():
        if (item['quality'] != 'Orange' or item['slot'] not in ('chest', 'backpack')
                or item['rule']['id'].startswith('named:') or grants.get(uid, {}).get('OrangeChoice')
                or grants.get(uid, {}).get('OrangeFixed')):
            continue
        model = prototypes['items'].get(uid)
        if not model or model['status'] != 'configured':
            continue
        base = prototypes['configs'][model['config']]['baseSlots'].get('Orange', {})
        group = prototypes['slotGroups'].get(base.get('talentSlots'), {})
        slots = group.get('slots', [])
        if not slots:
            continue
        slot, = slots
        if slot.get('preset') or slot.get('isRemoved') or not slot.get('pools'):
            raise ValueError(f'Unexpected ordinary armor talent slot: {uid}')
        choices = set()
        for pool_uid in slot['pools']:
            pool = resolved_pool(prototypes['talentPools'], pool_uid)
            choices.update(set(pool['members']) - set(pool['removed']))
        if choices - talents.keys():
            raise ValueError(f'Unbound Orange talent pool: {uid}')
        if choices:
            grants.setdefault(uid, {})['OrangeChoice'] = sorted(choices)


def gear_catalog(records, attrs, prototype_items):
    items, sets = {}, {}
    for wiki_id, e in records.items():
        fields = e['fields']
        if wiki_id.startswith('exotic:'):
            uid = wiki_id.split(':')[1].upper()
            slots = [dict(rule=v.get('属性规则'),pool=v.get('候选池'),kind=v['类型']) for v in e['slots']]
            items[uid] = dict(name=fields['装备名称'],slot=fields['装备部位'],wikiId=wiki_id,quality='Exotic',
                              slots=slots,mods=int(fields.get('插件槽数') or 0),
                              ninja=fields.get('英文原名')=='NinjaBike Messenger Backpack')
            continue
        unbranded = fields.get('资料类型') == 'unbranded'
        if not wiki_id.startswith('set:') and not unbranded:
            continue
        quality = 'GearSet' if e['template']=='装备组信息' else 'Orange'
        if not unbranded:
            effects = [dict(pieces=int(b['件数']),slot=b.get('部位'),name=b.get('属性') or b.get('名称'),
                            value=float(b['数值']) if b.get('数值') else None,unit=b.get('单位'),id=b['效果ID'])
                       for b in e['effects'] if b.get('模式')=='PvE' and b.get('件数') and str(b['件数']).isdigit()]
            sets[wiki_id] = dict(name=fields.get('套装全称') or fields.get('装备组名称'), effects=effects,quality=quality)
        rules = {r['id']:r for r in e.get('rules', [])}
        for key, coll in e['collections'].items():
            for r in coll['rows']:
                uid = r.get('装备UID')
                slot = r.get('装备部位') or key.removesuffix('型号资料')
                if slot not in SLOTS:
                    continue
                if not uid and key == slot + '型号资料':
                    # A formal model row may omit the UID. Require agreement with a
                    # configured native item in its own brand, slot and both locales.
                    subtype = dict(mask='Mask', chest='BodyArmor', backpack='Backpack',
                                   holster='Holster', gloves='Gloves', kneepads='Kneepad')[slot]
                    matches = [u for u, model in prototype_items.items()
                               if model['wikiId'] == wiki_id and model['layoutSubType'] == subtype
                               and model['kind'] in ('brand', 'gear_set') and model['status'] == 'configured'
                               and model['name'].get('zh') == r.get('中文名称')
                               and model['name'].get('en', '').strip() == r.get('英文名称')]
                    if len(matches) != 1:
                        raise ValueError(f'Unresolved native armor model: {wiki_id}/{slot}/{r.get("中文名称")}')
                    uid, = matches
                if not uid:
                    continue
                rule = rules.get('named:'+r.get('stable_id','')) or rules.get('slot:'+slot)
                if rule:
                    items[uid] = dict(name=r.get('装备名称') or r.get('中文名称'),slot=slot,wikiId=wiki_id,
                                      quality=quality,rule=rule,mods=rule['mods'])
                    if unbranded:
                        items[uid]['unbranded'] = fields['套装全称']
    rules = {}
    for r in attrs['rules']:
        ident = r['attribute_id']
        native = r.get('native_roll',{}).get('curve_endpoints',{})
        endpoints = native.get('Orange') or native.get('Exotic') or native.get('GearSet')
        maximum = r.get('display_max') or (endpoints and endpoints[-1])
        identity = attrs['identities'].get(ident) or next((a for a in attrs['core_attributes'] if a['id']==ident),{})
        name = identity.get('zh_name',ident)
        rules[r['id']] = dict(id=ident,name=name,uid=r.get('native_uid'),maximum=float(maximum) if maximum else None,
                              minimum=float(endpoints[0]) if endpoints else None, constant=r.get('constant',False),
                              unit=identity.get('unit_type'),core=r.get('core_type'))
    return items,sets,rules,{r['id']:r['rules'] for r in attrs['pools']}


def attachments():
    native = WeaponNative(RAW)
    result = {}
    folder = 'hunter/game system data/juice/item'
    for path in sorted((RAW/folder).glob('w_mod_*.mitem')):
        stem = path.stem
        if any(word in stem for word in ('template','_exotic','_signature','_immersion','_named','_npc')):
            continue
        source = folder+'/'+path.name
        mod = native.definition(source,name=stem)
        if not mod:
            continue
        groups = native.collection(mod,'myModTags')[1]
        tags = [p['raw_value'] for p in groups if p.get('value_type')=='ItemModTag']
        props = native.collection(mod,'myAttributeBonuses')[1]
        bonuses = []
        for p in props:
            if p['field']=='myValue':
                attr = next(x['raw_value'] for x in props if x['field']=='myAttributeUID' and x['context']==p['context'])
                record=native.attribute_record(attr)
                fields=[f for f in record['fields'] if f['field']=='myUIName' and f['context'][-1]['resource_uid']==attr]
                label=native.localization('zh').get(fields[0]['guid'],'') if fields else ''
                bonuses.append(dict(uid=attr,name=richtext(label),native=record['internal_name'],value=float(p['raw_value'])))
        if tags and bonuses:
            try:
                name = richtext(native.text(mod,'myUIName'))
            except (KeyError,ValueError):
                name = stem
            result[mod['resource_uid']] = dict(name=name or stem, tags=tags, bonuses=bonuses,source=source)
    return result


def weapon_catalog(base, records):
    from .weapons import weapon_defaults
    from tools.equipment.weapon_projection import primary_event_parameters
    native = WeaponNative(RAW)
    defaults = weapon_defaults(native)
    formal = {r['data']['装备UID']:r['data'] for e in records.values()
              for r in e['collections'].get('武器型号资料',{}).get('rows',[])}
    result = {}
    for weapon in base['weapons']:
        uid=weapon['uid']
        row=formal[uid]
        item = native.record(weapon['source'],uid)
        gun = native.linked(item,'myWeapon')
        _,fire,_ = native.collection(gun,'myFireEvents')
        explicit = primary_event_parameters(fire,weapon['mode']) if weapon['mode'] else {}
        rounds = native.scalar(gun,'myRoundsAddedPerReload', defaults.get('myRoundsAddedPerReload'))
        result[uid]=dict(rolls=row.get('attributes',[]), sockets=[s for s in row.get('sockets',[]) if s['slot']!='WeaponSkin'],
                         expertise=row.get('expertise',[]),nativeFlags=weapon['unsupported'],
                         burstSize=int(explicit.get('myRoundsPerBurst',3)),
                         burstRpm=int(explicit.get('myBurstRPMOverride',0)) or weapon['rpm'],
                         burstsPerMinute=int(explicit.get('mySequenceBurstsPerMin',60)),
                         reloadRounds=int(rounds),
                         chargeLimitSeconds=float(explicit.get('myMaxDuration',5)) if weapon['mode']=='ChargedFireEvent' else None,
                         wind={p['field']:p['raw_value'] for p in fire if any(c['resource_type']=='myWindUpConfig' for c in p['context'])})
    return result


def roll_options(weapons):
    native=WeaponNative(RAW)
    rules=EquipmentRules(native)
    rules.index()
    reader=AttributeRolls(rules)
    selected={(p,q) for w in weapons.values() for r in w['rolls'] if not r.get('id')
              for p in r.get('pools',[]) for q in ('Orange','Exotic')}
    gear_pools=[u for u,(_,name) in rules.pools.items() if name in ('GearModOffensive','GearModDefensive','GearModUtility')]
    selected.update((u,'Orange') for u in gear_pools)
    options={}
    for pool,quality in sorted(selected):
        path,document,rows=reader.pool(pool)
        # Gear mod lists import named curves from the build's main attribute list.
        for line,_ in document['properties']:
            match=re.fullmatch(r'include "([^"]+\.mitemgenerationattributelists)"',line)
            if match:
                headers={n['header'] for n in document['children']}
                imported=reader.document(RAW/match[1])
                document['children'].extend(n for n in imported['children'] if n['header'] not in headers and
                                            n['header'].startswith(('ItemGenerationBracketedCurve ','QualityCurveModifierList ')))
        entries=[]
        for row in rows:
            uid=native_tree.prop(row,'myAttribute')
            if not uid or uid in {r['id'] for r in entries}:
                continue
            bounds=reader.range(uid,[pool],quality)
            definition=native.attribute(uid)
            low,unit=display_roll(roll_value(bounds,0),definition)
            high,_=display_roll(roll_value(bounds,1),definition)
            guid=native.attribute_locale(uid)
            entries.append(dict(id=uid,name=richtext(native.localization('zh').get(guid,'')),minimum=float(low),maximum=float(high),
                                unit=unit,source=path.relative_to(RAW).as_posix()))
        options[pool+'/'+quality]=entries
    return options,gear_pools


def enemy_batch():
    return catalog.batch_path(read(ROOT/'data/enemies/atlas.json'))


def npc_catalog(basis, enemies=None):
    if enemies is None:
        enemies = enemy_batch()
        catalog.batch_origin(enemies)
    blocked = Admission.load(ROOT).blocked()
    inventory={r['path']:r for r in lines(enemies/'inventory.jsonl.gz') if r['path'].endswith('.mnpc')}
    dictionary=dictionaries()
    progs=definitions("*/game system data/juice/attribute/progression/*.mattrib","AttributeProgression")
    profiles={}
    rows={}
    @lru_cache(None)
    def growth(uid,role,cleaner,archetype=None):
        key=uid+'/'+role+'/'+str(int(cleaner))
        if archetype:
            key+='/'+archetype
        try:
            prog=progression({'fields':{'myAttributeProgression':{'uid':uid}}},progs)
        except ValueError:
            profiles[key]=dict(cases={},sources=[p for p,_ in progs[uid]],issue='unresolved-progression-parent')
            return key
        cases={}
        for level in [30,40]:
            for difficulty in range(1,7):
                for party in range(1,5):
                    params=dict(basis['npcCommonInputs'])
                    params.update({'agent.level':level,'agent.missiondifficulty':difficulty,'playercountfinal':party,
                                   'npc_isfactioncleaner':int(cleaner)})
                    if archetype:
                        params['npc_isarchetype'+archetype]=1
                    for value in ('Elite','Veteran','Named'):
                        params['agent.isrole'+value.lower()]=int(role==value)
                    values=[evaluate(k,dictionary,params,prog['base_by_uid'],set()).get('value') for k in ('healthfinal','npcarmorfinal')]
                    if all(v is not None for v in values):
                        cases[f'{level}/{difficulty}/{party}']=values
        profiles[key]=dict(cases=cases,sources=prog['files'])
        return key
    presets={}
    legendary_named={}
    legendary_base={}
    for r in lines(enemies/'npcs.jsonl.gz'):
        if r['uid'].upper() in blocked or inventory['raw_files/'+r['source']]['source_id']!=basis['sourceId']:
            continue
        f=r['fields']
        faction=(f.get('myDefaultFaction') or {})
        fact=faction.get('name') if isinstance(faction,dict) else faction
        name=r['name']
        role=f.get('myMinRole') or 'None'
        category='ordinary'
        if r['kind']=='alias' or re.search(r'(?:^|_)(?:legacy|test|old|debug|template|unused|prototype|default)(?:_|$)',name,re.I):
            category='alias-or-template'
        elif r['filter_evidence']=='art_prefixed_ui_and_vision_disabled' or f.get('myIsPlotNPC')=='TRUE':
            category='noncombat'
        elif r['filter_evidence']!='explicitly_aggressive_faction':
            category='unconfirmed-hostility'
        elif any(k in name for k in ('raid','legendary','_vir','reaper','specop','_dz','_pvp','_incursion')):
            category='special-mode'
        elif any(s in name for s in ('turret','drone','summon','decoy','deployable')):
            category='deployable'
        elif (f.get('myIsHuman')!='TRUE' or r['weakpoints'] or any(k in name for k in ('tank','boss','hunter','named','shield'))):
            category='special-routing'
        ref=str(f.get('myAttributeProgression') or '')
        candidates=re.findall(r'[0-9a-fA-F]{32}',ref)
        uid=next((u.upper() for u in reversed(candidates) if u.upper() in progs),None)
        profile=None
        if uid and category in ('ordinary','special-routing'):
            profile=growth(uid,role,name.startswith('cle_'))
        archetype=f.get('myArchetype')
        if fact=='Legendary' and role=='Named' and archetype and name=='leg_'+archetype.lower()+'_named':
            if archetype in legendary_named:
                raise ValueError('Duplicate standard Legendary Named NPC: '+archetype)
            legendary_named[archetype]=(r,uid)
        if fact=='Legendary' and archetype and name=='leg_'+archetype.lower():
            legendary_base[archetype]=(r,uid,role)
        if name in REPRESENTATIVES:
            kind=REPRESENTATIVES[name]
            roles={tier:growth(uid,tier,False,kind if kind in ('sniper','rusher') else None)
                   for tier in ROLES[ROLES.index(role):]}
            if any(len(profiles[key]['cases'])!=48 for key in roles.values()):
                raise ValueError('Incomplete representative growth: '+name)
            presets[kind]=dict(uid=r['uid'],profiles=roles)
        if category=='ordinary' and (not profile or not profiles[profile]['cases']):
            category='missing-progression'
        title=f.get('myUIName')
        rows[r['uid']]=dict(name=(title.get('zh') if isinstance(title,dict) else None) or name, native=name,source=r['source'],
                            faction=fact,archetype=f.get('myArchetype'),role=role,group=category,profile=profile,
                            parts=[str(w.get('name') or w.get('header') or '') for w in r['weakpoints'] if isinstance(w,dict)])
    if set(presets)!=set(REPRESENTATIVES.values()):
        raise ValueError('Missing representative NPC')
    for kind,preset in presets.items():
        arch_name=rows[preset['uid']]['archetype']
        base_match=legendary_base.get(arch_name)
        if base_match is not None:
            base_rec,base_prog,base_min=base_match
            if base_prog:
                leg_roles={tier:growth(base_prog,tier,False,kind if kind in ('sniper','rusher') else None)
                           for tier in ROLES[ROLES.index(base_min):] if tier in preset['profiles']}
                if all(f'40/5/{n}' in profiles[p]['cases'] for p in leg_roles.values() for n in range(1,5)):
                    preset['legendaryProfiles']=leg_roles
                    preset['legendaryUid']=base_rec['uid']
        match=legendary_named.get(arch_name)
        preset['legendaryNamed']=None if kind!='hunter' else dict(uid=preset['uid'],profile=preset['profiles']['Named'])
        if match is None:
            continue
        record,prog_uid=match
        if not prog_uid or not rows[record['uid']]['profile']:
            raise ValueError('Missing standard Legendary growth: '+record['name'])
        profile=growth(prog_uid,'Named',False,kind if kind in ('sniper','rusher') else None)
        if not all(f'40/5/{n}' in profiles[profile]['cases'] for n in range(1,5)):
            raise ValueError('Incomplete standard Legendary growth: '+record['name'])
        part={'tank':'HeadArmor','bigdog':'ChestArmor'}.get(kind)
        if part and not any((p.get('body') or {}).get('name')==part and p.get('gauge')=='DestructibleArmor_Base'
                            for p in record['weakpoints']):
            raise ValueError('Unreviewed standard Legendary plate: '+record['name'])
        preset['legendaryNamed']=dict(uid=record['uid'],profile=profile)
    return rows,profiles,presets


def target_scaling(files, npcs, presets):
    def block(path, header):
        file=RAW/'hunter/game system data'/path
        files.append(file)
        root=native_tree.parse(file.read_text('utf8'))
        node,=(n for n in native_tree.walk(root) if n['header']==header)
        return node

    for kind, part in [('tank', 'WeakPoint "Head Armor"'), ('bigdog', 'WeakPoint BodyArmor')]:
        file=RAW/npcs[presets[kind]['uid']]['source']
        files.append(file)
        point,=(node for node in native_tree.walk(native_tree.parse(file.read_text('utf8'))) if node['header']==part)
        if native_tree.prop(point,'myStaggerGaugeName')!='DestructibleArmor_Base':
            raise ValueError('Unreviewed plate gauge: '+kind)
    tiers=block('juice/infinitedifficulty/infinitedifficulty.juice','myScaleFactors')
    escalation=[1.0]
    for row in tiers['children']:
        # The ordinary Heroic selector only accepts the four permanent tiers.
        if native_tree.prop(row,'myIsSeasonal') == 'TRUE':
            if native_tree.prop(row,'myDifficultyTier') != '10':
                raise ValueError('Unreviewed seasonal tier')
            continue
        hp=float(native_tree.prop(row,'myHpScale'))
        if int(native_tree.prop(row,'myDifficultyTier'))!=len(escalation) or hp!=float(native_tree.prop(row,'myArmorScale')):
            raise ValueError('Unreviewed escalation tier')
        escalation.append(hp)
    if len(escalation)!=5:
        raise ValueError('Unreviewed number of Heroic escalation tiers')
    gauge=block('juice/stagger/stagger.juice','StaggerGauge DestructibleArmor_Base')
    if native_tree.prop(gauge,'myScalingBase')!='Health':
        raise ValueError('Unreviewed plate health basis')
    base=float(native_tree.prop(gauge,'mySizeMultiplier'))
    defaults=block('fruit/stagger/stagger.fruit','class StaggerGauge')
    def field(name):
        return float(native_tree.prop(gauge,name) or native_tree.prop(defaults,'float '+name))
    if field('myPointsPerDamage')!=1 or field('myOutOfCoverPointsMultiplier')!=1 or field('myStaggerTriggerPercentage')!=1:
        raise ValueError('Unreviewed plate damage conversion')
    return dict(escalation=escalation,plateHealthRatio={role:base*field('my'+role+'SizeMultiplierModifier')
                                                       for role in ROLES[1:]})


def collect_combat(prototypes=None, view_bytes=None):
    basis=read(BASIS)
    enemies = enemy_batch()
    origin = catalog.batch_origin(enemies)
    envelope=read(OUTPUT)
    base=envelope['data']
    binding = ROOT / 'evidence/damage-simulator' / ('talent-bindings-'+basis['build']+'.json')
    key = binding.relative_to(ROOT).as_posix()
    if (base['build'] != basis['build'] or hashlib.sha256(binding.read_bytes()).hexdigest()!=basis['research'][key]
            or read(enemies/'coverage.json')['manifest_sha256']!=read(ROOT/'resources/game/source.json')['manifest_sha256']):
        raise ValueError('Combat sources differ from the reviewed build')
    files=[ROOT/'data/equipment/records.json',ROOT/'data/equipment/attributes.json',binding,
           enemies/'npcs.jsonl.gz',enemies/'inventory.jsonl.gz']
    records=read(files[0])['entities']
    attrs=read(files[1])
    talents,grants=talent_catalog(base,read(binding))
    # This rule's evaluation period is in the rule body, outside the talent bonus list.
    for talent in talents.values():
        if talent['native'].removesuffix('_perfect') == 'warlock_talent_bonus_armor_grants_damage':
            rule = RAW / next(ref[0] for ref in talent['rules'] if 'bonus_armor_grants_damage' in ref[0])
            period = re.search(r'^\s*myEvaluationTimer\s+([0-9.]+)\s*$', rule.read_text('utf8'), re.MULTILINE)
            if not period or float(period[1]) <= 0:
                raise ValueError(f'Missing stacking evaluation period in {rule}')
            talent['periodSeconds'] = float(period[1])
            if rule not in files:
                files.append(rule)
    if prototypes is None:
        prototypes = read(PROTOTYPES)
    items,sets,rules,pools=gear_catalog(records,attrs,prototypes['items'])
    fixed_file=ROOT/'data/brand-sets/fixed-minor-presets.json'
    for preset in read(fixed_file)['presets']:
        identity=attrs['identities'][preset['minor_attribute_id']]
        rules[preset['id']]=dict(id=preset['minor_attribute_id'],name=identity['zh_name'],uid=identity['native_uid'],
                                 maximum=float(preset['value']),minimum=float(preset['value']),constant=True,
                                 unit=identity.get('unit_type'),core=None)
    files.append(fixed_file)
    weapons=weapon_catalog(base,records)
    options,gear_pools=roll_options(weapons)
    npcs,profiles,presets=npc_catalog(basis,enemies)
    check_combat_npcs(Admission.load(ROOT), npcs)
    files.append(ROOT/'data/equipment/admission.json')
    scaling=target_scaling(files,npcs,presets)
    complete_armor_grants(items, grants, prototypes, talents)
    if view_bytes is None:
        view_bytes = encode(project(prototypes))+b'\n'
    generation = base['generation']
    if (prototypes['build']!=base['build'] or prototypes['generation']!=f"code{generation['code']}_data{generation['data']}"):
        raise ValueError('Prototype and combat catalog versions differ')
    linked = prototypes['augments'].keys() | prototypes['replacementTalents'].keys() | prototypes['ordinaryTalentSprites'].keys()
    if linked-talents.keys():
        raise ValueError('Unresolved combat talent UIDs: '+str(sorted(linked-talents.keys())))
    models = {item['modelUid'] for item in prototypes['items'].values() if item['layoutType']=='Weapon'}
    if models-weapons.keys():
        raise ValueError('Unresolved Prototype weapon models: '+str(sorted(models-weapons.keys())))
    files.append(PROTOTYPES)
    # The published combat revision includes the original NPC export keys, independent of storage.
    hashes = {(f'{origin}/{p.name}' if p.parent == enemies else p.relative_to(ROOT).as_posix()):
              hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
    view_path = VIEW.relative_to(ROOT).as_posix()
    hashes[view_path] = hashlib.sha256(view_bytes).hexdigest()
    return dict(schema=2,build=base['build'],baseRevision=envelope['sha256'],items=items,sets=sets,rollRules=rules,
                pools=pools,weapons=weapons,rollOptions=options,gearModPools=gear_pools,attachments=attachments(),talents=talents,
                grants=grants,npcs=npcs,profiles=profiles,representatives=presets,targetScaling=scaling,
                prototypeCatalog=PROTOTYPES.relative_to(ROOT).as_posix(),
                prototypeView=view_path,inputs=hashes)


if __name__=='__main__':
    import argparse
    import os
    from tempfile import NamedTemporaryFile
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['generate','check'])
    args=parser.parse_args()
    db=read(PROTOTYPES)
    view=encode(project(db))+b'\n'
    content=serialize(collect_combat(db,view))
    if args.action=='check':
        for path,blob in ((VIEW,view),(COMBAT,content)):
            if not path.is_file() or blob!=path.read_bytes():
                raise SystemExit('Projection differs: '+path.name)
    else:
        staged = {}
        try:
            for path,blob in ((VIEW,view),(COMBAT,content)):
                with NamedTemporaryFile(dir=path.parent,delete=False) as handle:
                    staged[path] = Path(handle.name)
                    handle.write(blob)
            for path,temp in staged.items():
                os.replace(temp,path)
        finally:
            for temp in staged.values():
                temp.unlink(missing_ok=True)
    print(f'{args.action} {COMBAT.name} {len(content):,} bytes')
