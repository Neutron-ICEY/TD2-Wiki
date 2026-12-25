"""Expertise upgrade costs and proficiency projections. No rounding of kill XP."""
from decimal import Decimal, ROUND_FLOOR, ROUND_HALF_UP

from tools.publish import require
from tools.publish.bundle import read_json
from .equipment import ARMOR

ROUNDING = {'floor': ROUND_FLOOR, 'nearest': ROUND_HALF_UP}


def costs(source):
    """Round once per material and level, before summing any interval."""
    bill = {}
    rounding = ROUNDING[source['rounding']]
    for category, ranges in source['costs'].items():
        levels = []
        for block in ranges:
            last = len(source['points']) if block['last'] == -1 else block['last']
            require(block['first'] == len(levels) + 1 and last >= block['first'],
                    'Non-contiguous expertise levels: ' + category)
            for level in range(block['first'], last + 1):
                row = {}
                for uid, formula in block['formulas'].items():
                    a, b, c = map(Decimal, map(str, formula))
                    amount = a * level ** 2 + b * level + c
                    require(uid in source['materials'] and amount >= 0, 'Invalid cost: ' + uid)
                    units = int(amount.to_integral_value(rounding=rounding))
                    if units:
                        row[uid] = units
                levels.append(row)
        require(len(levels) == len(source['points']) == 30, 'Incomplete expertise levels')
        bill[category] = levels
    return bill


def project(root, cfg, skills, image):
    materials = {v['uid']: v for v in read_json(root / 'data/materials/catalog.json')['materials']}
    mat, donations = {}, []
    for uid, rule in cfg['materials'].items():
        row = materials[uid]
        m = dict(zh=row['name']['zh'], q=row['group'], i=image(rule['asset_ref']))
        if 'batch' in rule:
            require(100 % rule['rank_pct'] == 0, 'Non-integral material donation: ' + uid)
            m['d'] = [rule['batch'], rule['batch'] * 100 // rule['rank_pct']]
        mat[uid] = m
    for key in ('Brand/Gearset', 'Others'):
        pct = cfg['items'][key]
        require(100 % pct == 0, 'Non-integral item donation')
        donations.append(dict(xp=cfg['rank_xp'] * pct // 100, per=100 // pct))
    rules = read_json(root / 'data/brand-sets/equipment-base-rules.json')['部位']
    armor = {slot: rules[slot]['base_armor'] for slot in ARMOR}
    variants = []
    for family in skills['families'].values():
        for uid, v in family['variants'].items():
            variants.append(dict(u=uid, f=family['zh'], n=v['zh'], a=v['attribute'], i=image(v['icon'])))
    return {'mat': mat, 'bill': costs(cfg), 'armor': armor, 'skill': variants, 'global': cfg['points'],
            'rank': cfg['rank_xp'], 'ranks': cfg['ranks'], 'pointsPerRank': cfg['points_per_rank'],
            'itemDonate': donations, 'kill': cfg['base_xp_40'], 'shares': cfg['kill'],
            'bonus': cfg['brand_gearset_bonus']}
