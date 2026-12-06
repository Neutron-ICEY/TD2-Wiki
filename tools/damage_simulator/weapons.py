"""Resolve the default discharge and raw physical endpoints of each mapped item."""
from math import floor, isclose
import re

from tools.equipment import native_tree as tree, weapon_damage
from tools.equipment.weapon_projection import primary_event_parameters

SCHEMA = 'hunter/game system data/fruit/weapon/weapon.fruit'
ORDINARY = {'FullAutoFireEvent', 'SemiAutoFireEvent'}


def weapon_defaults(native):
    doc = tree.parse(native.file(SCHEMA).read_text('utf-8-sig'))
    node, = [n for n in doc['children'] if n['header'].startswith('class Weapon <')]
    return {m[1]: m[2] for line, _ in node['properties']
            if (m := re.match(r'\w+\s+(my\w+)\s+([-\w.]+)\b', line))}


def project_weapon(native, group, binding, row, scales, defaults, rules):
    uid = binding['uid']
    item = native.record(binding['source'], uid)
    weapon = native.linked(item, 'myWeapon')
    lineage = list(native.lineage(weapon))
    fields = dict(defaults)
    for ancestor in reversed(lineage):
        fields.update(native.direct(ancestor))
    owner, fire, links = native.collection(weapon, 'myFireEvents')
    stats = row['stats']
    modes = list(dict.fromkeys(c['resource_type'] for p in fire for c in p['context']
                               if c['resource_type'].endswith('FireEvent')))
    if modes != stats['fire_events'] or (row['kind'], row['group']) != (binding['kind'], binding['group']):
        raise ValueError(f'Formal weapon identity or firing mode drift: {uid}')
    mode = modes[0] if modes else None
    first = next((p['context'][:i+1] for p in fire for i,c in enumerate(p['context'])
                  if c['resource_type'] == mode), None)
    if first:
        fire = [p for p in fire if p['context'][:len(first)] == first]
        links = [link for link in links if link['context'][:len(first)] == first]
    params = primary_event_parameters(fire, mode) if mode else {}
    pellets = int(params.get('myBulletsPerRound', 1))
    fixed = [mod for slot in row['sockets'] if slot.get('fixed') for mod in slot['mods']]
    quality = 'Exotic' if binding['kind'] in ('exotic', 'signature') else 'Orange'
    reasons = []
    if binding['kind'] != 'normal':
        reasons.append('special-item-or-prescribed-talent')
    elif row.get('fixed_talent_bonuses'):
        reasons.append('fixed-talent-consumer')
    if mode not in ORDINARY:
        reasons.append('fire-mode:' + ','.join(modes))
    if int(fields['myRoundsAddedPerReload']) != -1 or stats.get('reload_per_round'):
        reasons.append('incremental-reload')
    if any(p['field'] == 'myProjectileType' and p['raw_value'] != 'BulletHitScan' for p in fire):
        reasons.append('special-projectile')
    if any(l['field'] in ('myImpactSkillScript', 'myTrajectorySkillScript', 'myProjectileSkillScript') for l in links):
        reasons.append('scripted-payload')
    if any(c['resource_type'] == 'myWindUpConfig' for p in fire for c in p['context']):
        reasons.append('wind-up')
    if stats.get('default_damage_pending') or 'base_damage' not in stats:
        reasons.append('unresolved-damage')
    if stats.get('reload_unnecessary'):
        reasons.append('special-ammo')
    if any(slot.get('fixed') and len(slot['mods']) != 1 for slot in row['sockets']):
        reasons.append('ambiguous-fixed-socket')
    # M1 accepts the actual fixed writes on common weapons. A new consumer needs review.
    supported_bonuses = {'4F5DDEA253EB6DD100001F28FCDEFA52', '43A2C97052209A23000004D8D5EC4528'}
    if any(b['uid'] not in supported_bonuses for m in fixed for b in m['bonuses']):
        reasons.append('unreviewed-fixed-modifier')

    override = [p for p in fire if any(c['resource_type'] == 'myWeaponOverride' for c in p['context'])]
    damage_props = native.collection(weapon, 'myDamages')[1]
    def physical(field):
        for props in (override, damage_props):
            value = weapon_damage.physical_entry(props, field)
            if value is not None:
                return value
        return weapon_damage.f32(fields[field])

    near, far = physical('myDamageMax'), physical('myDamageMin')
    scale = scales[quality] if binding['kind'] != 'signature' and not binding.get('damage_excluded') else None
    configs = [v['target_uid'] for v in native.references(item,'myItemGenerationConfig')[1]]
    generation_sources = []
    if not reasons:
        config, = configs
        choice, = rules.configs[config]
        primary, proof = rules.reader.resolve(*choice, weapon_damage.primary_range)
        if (not primary or primary.get('myAttribute') != weapon_damage.PRIMARY
                or any(float(primary.get(k,0)) for k in ('myMin','myMax'))):
            raise ValueError(f'Unreviewed generation interval: {uid}')
        generation_sources = sorted({r['file'] for r in proof})
        recomputed = weapon_damage.base_volley(native, weapon, fire, near, pellets, scale)
        if recomputed != stats['base_damage'] or pellets != stats['pellets']:
            raise ValueError(f'Native generation disagrees with maintained weapon {uid}')
    profiles = stats.get('distance_damage', [])
    profile = next((p for p in profiles if p['mode'] == mode), None)
    if profile is None:
        reasons.append('unresolved-distance')
    elif not reasons and any(profile[k] != floor(weapon_damage.f32(v * max(0.5,scale)))
                             for k,v in [('near',near),('far',far)]):
        raise ValueError(f'Native physical endpoints differ from maintained profile: {uid}')
    rpm = float(params.get('myRPMOverride', 0)) or float(fields['myRPM'])
    for key, field in [('rpm','myRPM'), ('magazine','myClipSize'), ('reload','myReloadTimeMS')]:
        if key in stats and not isclose(stats[key], float(fields[field]), abs_tol=1e-5):
            raise ValueError(f'Native {field} differs from maintained {uid}')
    if fields['myReloadTimeMS'] == '-1' or rpm <= 0:
        reasons.append('unresolved-cadence')
    return dict(uid=uid, wikiId=group['id'], name=row['装备名称'], kind=binding['kind'], category=binding['group'],
                weaponUid=weapon['resource_uid'], source=binding['source'], weaponSource=weapon['_source'],
                lineage=[r['_source'] for r in lineage], fireSource=owner['_source'] if owner else None,
                quality=quality, level=int(float(native.scalar(item,'myPrescriptedLevel'))) if binding['kind']=='signature' else 40,
                generationConfig=configs, generationSources=generation_sources,
                baseScale=scale, physicalNear=near, physicalFar=far, preAffixVolley=stats.get('base_damage'),
                mode=mode, modes=modes, pellets=pellets, rpm=rpm, rpmSpread=[int(fields['myRPMFluctuationMin']),int(fields['myRPMFluctuationMax'])],
                magazine=int(fields['myClipSize']), reloadMs=float(fields['myReloadTimeMS']),
                emptyReloadMs=float(fields['myEmptyClipFirstRoundReloadTimeMS']), autoDelayMs=float(fields['myAutoReloadDelayMS']),
                range={k:profile[k] for k in ('optimal','long','limit')} if profile else None,
                criticalChance=float(fields['myCriticalHitChance']), criticalModifier=float(fields['myCriticalHitDamageModifier']),
                headMultiplier=float(fields['myDamageMultiplierHead']), threatPerBullet=float(fields['myThreatPerBullet']),
                modesNative={k:v for k,v in fields.items() if 'pvp' in k.lower()},
                fixedMods=[dict(uid=m['uid'],source=m['source'],bonuses=m['bonuses']) for m in fixed],
                unsupported=reasons)
