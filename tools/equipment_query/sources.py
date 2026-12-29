"""Bind acquisition labels, reviewed reward groups and map points to query items."""
import re
from urllib.parse import quote, urlencode

from tools.publish import require
from tools.publish.bundle import read_json
from tools.season_topic import snapshots

ACTIVITIES = {
    'loot': '常规战利品', 'mission': '任务与据点首领', 'bounty': '悬赏', 'control': '控制点',
    'retaliation': '报复行动', 'classified': '机密任务', 'manhunt': '猎捕行动', 'boss': '指定首领与任务',
    'centralpark': '中央公园残响', 'projects': '计划与聚落', 'summit': '高峰大厦', 'countdown': '倒计时',
    'descent': '逃出生天', 'paradise': '失乐园', 'brokenrain': '破雨行动', 'darkhours': '黑暗时刻行动',
    'ironhorse': '铁驹行动', 'darkzone': '暗区', 'conflict': '冲突战', 'levelup': '国土战略局等级',
    'spec': '专长', 'vendor': '商人', 'inaya': '依娜亚', 'season': '赛季奖励', 'event': '活动获取',
    'veteran': '老兵奖励', 'preorder': '预购奖励',
}


def address(title):
    return '/wiki/' + quote(title.replace(' ', '_'), safe='/:()#')


def source(row, caches):
    text = row['text']
    for key, box in caches.items():
        if text == box['n'] or text.startswith(box['n'] + ' '):
            return '@' + key
    if row['category'] == 'specialization':
        return 'spec'
    if row['category'] == 'event':
        return 'event'
    if row['category'] == 'drop':
        return {'战利品掉落': 'loot', '暗区战利品掉落': 'darkzone'}[text]
    for pattern, key in (
        ('^机密任务', 'classified'), ('首次通关大师难度必定获得', 'manhunt'),
        ('中央公园|^击败守护者获得对应部位装备', 'centralpark'), ('高峰大厦', 'summit'),
        ('^失乐园', 'paradise'), ('^破雨', 'brokenrain'), ('^黑暗时刻', 'darkhours'), ('^铁驹', 'ironhorse'),
        ('^普罗米修斯终端', 'conflict'), ('^商人轮换出售$', 'vendor'),
        ('^击败|^尚未获得|一次性任务奖励|潮汐之潭的气垫船|避风港猎人箱|猎人箱解锁后可在卡西', 'boss'),
    ):
        if re.search(pattern, text):
            return key
    raise ValueError('Unknown acquisition method: ' + text)


def links(root, pages, reviewed, ids, items):
    locations = {p['uid']: p for p in read_json(root / 'data/map/locations.json')}
    map_url = address(pages['map']) + '#'
    maps, points, hunt = {}, {}, {}
    for key, region, layers in (
        ('control', 'dc', 'control'), ('classified', 'dc', 'classified'),
        ('darkzone', 'dc', 'darkzone'), ('descent', 'dc', 'descent'),
        ('mission', 'dc', 'main,stronghold'), ('centralpark', 'westside', 'centralpark'),
        ('paradise', 'meret', 'incursion'), ('brokenrain', 'dam', 'incursion'),
        ('projects', 'dc', 'settlement'), ('inaya', 'dc', 'settlement'),
    ):
        params = dict(region=region, layer=layers)
        for layer in layers.split(','):
            found = [p for p in locations.values() if p['region'] == region and p['layer'] == layer]
            require(found, 'Missing map layer: ' + layer)
            if key == 'inaya':
                params['id'], = (p['uid'] for p in found if p['name'] == '白宫')
        maps[key] = map_url + urlencode(params, safe=',')
    for key in ('classified', 'manhunt'):
        expected = {sid for sid, item in items.items() if any(k == key for k, _ in item['eq'])}
        require({ids[u] for u in reviewed[key]} == expected, 'Check mission rewards: ' + key)
        for uid, row in reviewed[key].items():
            sid = ids[uid]
            if key == 'manhunt':
                hunt[sid] = address(pages['season-' + row['season'] + '-manhunt'])
                if not row.get('point'):
                    continue
                row = row['point']
            p = locations[row]
            if key == 'classified':
                require(p['layer'] == 'classified', 'Invalid classified assignment: ' + row)
            params = dict(region=p['region'], layer=p['layer'], id=row)
            points[sid] = dict(name=p['name'], key=key, url=map_url + urlencode(params))
    return dict(pages={pages[k]: address(pages[k]) for k in ('talent-index', 'resource-index')},
                maps=maps, hunt=hunt, points=points)


def rewards(root, reviewed, ids, crafting):
    # Only the reviewed season track and event cache, not every route in the installed client.
    facts = snapshots.load(root)
    admitted, _, _ = snapshots.approved(facts, snapshots.admission(root))
    season = facts['sections'][reviewed['season']]
    topic, = (s for s in facts['supplements']['catalog'] if s['id'] == reviewed['season'])
    require(season['wrapper'] == topic['uid'] and topic['status'] == 'approved' and
            any(s['uid'] == topic['uid'] for s in admitted), 'Unreviewed season rewards')
    tiers, extra = {}, {}
    tables = season['rewards']
    for tier in season['tiers']:
        for entry in tables['groups'][tier['group']]['entries']:
            if 'table' not in entry:
                continue
            uid = tables['loot'][entry['table']]['item']
            if uid in crafting['items']:
                track = {'VIP': 'VIP', 'Normal': '普通'}[tier['track']]
                tiers.setdefault(ids[uid], []).append(f"{track} {tier['level']} 级")
    for sid, labels in tiers.items():
        extra[sid] = [['season', topic['name'] + '赛季：' + '、'.join(labels)]]
    cache = {u for r in crafting['routes']['season_weapon_cache'].values()
             if r['entry_uid'] == reviewed['event_cache'] and '_proto_' not in r['table'] for u in r['targets']}
    require(cache and tiers, 'Empty seasonal equipment rewards')
    for uid in sorted(cache):
        extra.setdefault(ids[uid], []).append(['event', '限时活动的装备贮藏箱有几率开出'])
    for uid, row in reviewed['extra'].items():
        rows = extra.setdefault(ids[uid], [])
        if not any(key == row[0] for key, _ in rows):
            rows.append(row)
    return extra


def attach(root, pages, reviewed, ids, crafting, facts, items):
    caches, rates = reviewed['caches'], reviewed['rates']
    acts = {k: dict(n=v) for k, v in ACTIVITIES.items()}
    acts['loot']['hint'] = '常规掉落与目标战利品'
    for cache in caches.values():
        require(all(w['act'] in acts for w in cache['ways']), 'Unknown cache source: ' + cache['n'])
    extra = rewards(root, reviewed, ids, crafting)
    for sid, item in items.items():
        direct = [(source(m, caches), m['text']) for m in facts[sid]['equipment']
                  if m['category'] != 'craft' and not (m['category'] == 'event' and sid in extra)]
        item['eq'] = extra.get(sid, []) + direct
    for key, group in rates.items():
        for index, row in enumerate(group['rows']):
            targets, detail, odds = row
            require(len(odds) == len(group['cols']) and all(n is None or 0 <= n <= 100 for n in odds),
                    'Invalid drop rates: ' + key)
            if key == 'retaliation':
                continue
            # One entry in the table represents one roll, even when two items share it.
            rows = [items[ids[uid]] for uid in targets]
            row[0] = '或'.join(o['z'] for o in rows)
            for item in rows:
                if not any(k == key for k, _ in item['eq']):
                    item['eq'].insert(0, (key, detail))
                item.setdefault('rate', {})[key] = index
    return dict(acts=acts, caches=caches, rates=rates, links=links(root, pages, reviewed, ids, items))
