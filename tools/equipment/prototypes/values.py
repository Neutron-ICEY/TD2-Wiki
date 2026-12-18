"""Version-bound item-generation and augment tooltip calculations."""
from hashlib import sha256
from pathlib import Path

from tools.asset_import.static_formats import rva_offset
from tools.equipment.native_attributes import display_roll
from tools.equipment.weapon_damage import f32, generation_curve_value
from .generation import QUALITIES
from .source import read_json


EVIDENCE = 'evidence/equipment/prototype-client-27309401.json'


def verify_client(root, client):
    proof = read_json(root/EVIDENCE)
    with Path(client).open('rb') as stream:
        data = stream.read()
    if len(data)!=proof['bytes'] or sha256(data).hexdigest()!=proof['sha256']:
        raise ValueError('Client differs from the reviewed executable')
    for window in proof['windows']:
        start = rva_offset(data,int(window['rva'],16))
        if sha256(data[start:start+window['size']]).hexdigest()!=window['sha256']:
            raise ValueError('Client evidence differs: '+window['meaning'])


def display(raw, definition):
    fmt = dict(myBonusType=definition['bonus'],myUnit=definition['unit'],
               myRoundMode=definition['rounding'],myUINumDecimals=definition['decimals'])
    return display_roll(raw,fmt)[0]


def fixed_display(roll,quality,percentage,definition):
    fraction = f32(f32(percentage)*f32(.01))
    special = quality=='Prototype' and roll['prototypeMax']>0
    a,b = roll['rollEndpoints' if special else 'powerEndpoints']
    value = f32(a+f32(f32(b-a)*fraction))
    if not special:
        modifier = roll['qualityModifier'] if quality=='Prototype' else roll['baseModifiers'].get(quality,1)
        value = f32(value*f32(modifier))
    return display(value,definition)


def apply_values(root, build, version, pools, settings, augments, attributes, primary, power):
    proof = read_json(root/EVIDENCE)
    if (build,version)!=(proof['build'],proof['generation']):
        return dict(status='requires-client-review')
    for curve in primary.values():
        brackets = sorted(curve['brackets'], key=lambda b:float('inf') if int(b['myMaxPower'])==-1 else int(b['myMaxPower']))
        bracket = next(b for b in brackets if int(b['myMaxPower'])==-1 or power<=int(b['myMaxPower']))
        value = generation_curve_value(power,*(bracket.get('my'+k,0) for k in 'ABC'))
        curve['levelValues'] = {
            q:{g:f32(f32(value*f32(m))*f32(curve['qualityModifiers'][q])) for g,m in (curve['genTypes'] or {'*':1}).items()}
            for q in (*QUALITIES,'Prototype') if q in curve['qualityModifiers']}
    for pool in pools.values():
        for uid, roll in pool.get('rolls',{}).items():
            low,high = roll['powerEndpoints']
            quality = f32(roll['qualityModifier'])
            maximum = f32(roll['prototypeMax'])
            if maximum>0:
                maximum = max(quality,maximum)
                lo = f32(roll['maxCurveAtMinPower']*quality)
                hi = f32(high*maximum)
                range_at_max = [f32(high*quality),hi]
            else:
                lo,hi = f32(low*quality),f32(high*quality)
                range_at_max = [lo,hi]
            roll.update(rollEndpoints=[lo,hi],rangeQueryEndpoints=range_at_max,
                        displayEndpoints=[display(x,attributes[uid]) for x in (lo,hi)])
            roll['baseDisplayEndpoints'] = {
                q:[display(f32(x*f32(roll['baseModifiers'].get(q,1))),attributes[uid]) for x in (low,high)]
                for q in QUALITIES}
    xp = settings['xp']
    levels = range(1,int(xp['myPrototypeMaxLevel'])+1)
    xp['requiredForNextLevel'] = [
        int(f32(f32(f32(f32((n-1)*xp['myPrototypeXPPerLevel'])+xp['myPrototypeXPBase'])
                        +f32((n-1)**2*xp['myPrototypeXPPerLevelSQ']))+0.5)) for n in levels[:-1]]
    for talent in augments.values():
        for branch in talent['branches'].values():
            curves = {c['attribute']:c for c in branch['curves']}
            if curves.keys()-{p['attribute'] for p in branch['parameters']}:
                raise ValueError('Augment curve has no matching bonus parameter')
            for p in branch['parameters']:
                uid = p['attribute']
                curve = curves.get(uid)
                if curve:
                    a,b,c = (f32(curve[k]) for k in 'ABC')
                    p['levelValues'] = [f32(f32(f32(f32(a*(n-1))+b)*(n-1))+c) for n in levels]
                else:
                    p['levelValues'] = [f32(p['value'])]*len(levels)
                p['displayValues'] = [display(v,attributes[uid]) for v in p['levelValues']]
                # The hidden roll timer has zero tooltip decimals. Keep sub-second cooldowns in the panel.
                if attributes[uid]['unit']=='Seconds':
                    p['displayValues'] = [format(v,'.7g') if v and shown=='0' else shown
                                          for v,shown in zip(p['levelValues'],p['displayValues'],strict=True)]
    return dict(status='verified-client',source=EVIDENCE,sha256=sha256((root/EVIDENCE).read_bytes()).hexdigest())
