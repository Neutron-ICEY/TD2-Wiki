"""Assemble the query from the same admitted entities as the Reader and talent pages."""
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
import math
import re

from tools import talents
from tools.brand_sets.slots import SLOT_LABELS
from tools.equipment.admission import Admission, check_equipment
from tools.equipment.weapons import GROUPS, hosted
from tools.publish import require
from tools.publish.bundle import read_json
from tools.resource_topic.__main__ import project as material_project
from tools.search_index import search_index
from tools.talents.text import reader, TAG
from . import recipes, sources


def label(value):
    return re.sub(r'\s*\n+\s*', '', TAG.sub('', reader(value)))


def weapon_stats(stats):
    def shown(*keys):
        return next((math.floor(stats[k]) for k in keys if stats.get(k) is not None), None)

    def rounded(value):
        return None if value is None else float(Decimal(value).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))

    require(not stats.get('damage_precision') and not (stats.get('dps_range') and stats.get('dps') is None),
            'Check weapon damage range or precision')
    reload_ms = stats.get('reload_ui')
    return dict(dps=shown('dps'), damage=shown('damage_ui', 'damage_with_mods', 'base_damage'),
                rpm=shown('rpm_with_mods', 'rpm'), mag=shown('magazine_with_mods', 'magazine'),
                reload=None if stats.get('reload_unnecessary') or reload_ms is None or reload_ms < 0
                else rounded(reload_ms / 1000), acc=rounded(stats.get('accuracy_compare')),
                stab=rounded(stats.get('stability_compare')), range=shown('optimal_with_mods', 'optimal'))


def equipment(records, pages, files, talent_catalog, facts):
    book = talent_catalog.data['talent-index']
    families = {s['zh']: s for s in book['S']}
    talents_by_host = {}
    for tid, talent in book['T'].items():
        for uid in talent['o']:
            talents_by_host.setdefault(uid, tid)
    items, meta, ids = {}, {}, {}

    def add(uid, sid, en, *, parent=None, weapon=None, effect=None):
        require(uid not in ids and sid not in items, 'Duplicate query item: ' + uid)
        ids[uid] = sid
        item = talent_catalog.items[uid]
        category = GROUPS[item['s']] if weapon else SLOT_LABELS[item['s']]
        o = items[sid] = dict(z=item['n'], e=en, t='weapon' if weapon else 'gear', c=category, k=item['q'],
                              i=item['i'], url=sources.address(item['l']), r=[])
        m = meta[sid] = {}
        if parent:
            m['parent'] = parent
            if not weapon:
                o['s'] = items[parent]['z']
        if weapon:
            stats = weapon['stats']
            m.update(uid=uid.lower(), stats=weapon_stats(stats), noReload=bool(stats.get('reload_unnecessary')))
            if stats.get('fire_cycle'):
                m['mode'] = stats['fire_cycle']['mode']
        # Keep the first displayed effect for weapons that have several fixed talents.
        tid = effect or next(iter(item.get('x', [])), talents_by_host.get(uid))
        if tid:
            talent = book['T'][tid]
            require(talent['i'] and uid in talent['o'], 'Missing query talent or icon: ' + uid)
            m.update(tid=tid, talent=label(talent['zh']), icon=talent['i'])

    for eid, entity in records.items():
        fields = entity['fields']
        cols = entity['collections']
        effects = [e for e in entity['effects'] if e['模式'] == 'PvE']
        if entity['template'] == '武器信息':
            for row in cols['武器型号资料']['rows']:
                model = row['data']
                if model['kind'] == 'signature':
                    continue
                sid = row['stable_id'] if hosted(model) else eid
                if model['kind'] == 'named' and not hosted(model):
                    # The Reader's sources use the model ID even for an independent named page.
                    require(not facts[eid]['equipment'] and not facts[eid]['hasBlueprint'],
                            'Ambiguous standalone named sources: ' + eid)
                    facts[eid] = facts.pop(row['stable_id'])
                effect = next((e['效果ID'].rsplit('_', 1)[1].upper() for e in effects
                               if e['所属装备'] == row['stable_id'] and e['名称']), None)
                add(model['装备UID'], sid, model['英文原名'], parent=eid if hosted(model) else None,
                    weapon=model, effect=effect)
            continue
        if entity['template'] == '奇特装备信息':
            add(eid.split(':')[1].upper(), eid, fields['英文原名'])
            continue
        grouped = entity['template'] == '装备组信息'
        name = fields['装备组名称' if grouped else '套装全称']
        logo = 'equipment-improvised-icon' if eid == 'page:临时制作' else entity['visuals']['logo']
        items[eid] = dict(z=name, e=fields['英文原名'], t='gear', k='gearset' if grouped else 'brand',
                          i=files[logo], url=sources.address(pages[eid]), r=[])
        m = meta[eid] = dict(parts=[], bonuses=[])
        for key, group in cols.items():
            for row in group['rows']:
                if key == '具名装备资料':
                    add(row['装备UID'], row['stable_id'], row['英文原名'], parent=eid)
                else:
                    slot = SLOT_LABELS[row.get('装备部位') or key.removesuffix('型号资料')]
                    m['parts'].append(dict(uid=row['装备UID'], slot=slot, n=row.get('中文名称') or row['装备名称'],
                                           e=row.get('英文名称') or row.get('英文原名')))
        for e in effects:
            if e.get('件数') and e.get('属性'):
                m['bonuses'].append([int(e['件数']), label(e['属性']), float(e['数值']), e.get('单位', '')])
        if grouped:
            family = families[name]
            m.update(tid=family['u'], talent=label(book['T'][family['u']]['zh']),
                     more=[label(book['T'][family[k]]['zh']) for k in ('c', 'b')])
    return items, meta, ids


def attributes(root, meta):
    categories = {b['zh_name']: b['category'] for b in read_json(root / 'data/brand-sets/bonuses.json')['attributes']}
    counts = Counter(row[1] for m in meta.values() for row in m.get('bonuses', []))
    groups = [('offense', '武器'), ('defense', '防御'), ('utility', '技能与通用'), (None, '其他')]
    result = [[name, [n for n, _ in counts.most_common() if categories.get(n) == k]] for k, name in groups]
    require(sum(len(group) for _, group in result) == len(counts), 'Unknown bonus group')
    return result


def search(book, meta, attrs):
    aliases = {}

    def alias(key, *terms):
        aliases[key] = list(dict.fromkeys(label(t) for t in terms if t))

    for sid, item in book['items'].items():
        m = meta[sid]
        parent = book['items'].get(m.get('parent'), {})
        ticket = next((text for k, text in item['eq'] if k in ('classified', 'manhunt')), None)
        alias('i:' + sid, item['z'], item['e'], item.get('s'), parent.get('z'), parent.get('e'), m.get('talent'),
              *m.pop('more', []), ticket, book['links']['points'].get(sid, {}).get('name'))
        for part in m.get('parts', []):
            alias('p:' + part['uid'], part['n'], part.pop('e', None))
    for key, act in book['acts'].items():
        alias('s:' + key, act['n'], *{'loot': ['目标战利品'], 'event': ['限时活动', '极光活动', '万圣节活动']}.get(key, []))
    for key, cache in book['caches'].items():
        alias('s:@' + key, cache['n'])
    for uid, mat in book['mats'].items():
        alias('m:' + uid, mat['n'], mat.pop('e', None), *mat.pop('aliases', []))
    for _, names in attrs:
        for name in names:
            alias('b:' + name, name)
    return search_index(aliases)


def catalog(root, entries, talent_catalog=None):
    pages = {r['id']: r['title'] for r in entries if r['kind'] == 'pages' and r['namespace'] == 0}
    hosts = {r['related_entity']: pages[r['id']] for r in entries if r['id'] in pages and r.get('related_entity')}
    files = {r['id']: r['title'].split(':', 1)[1] for r in entries if r['kind'] == 'assets'}
    records = read_json(root / 'data/equipment/records.json')
    crafting = read_json(root / 'data/equipment/crafting.json')
    check_equipment(Admission.load(root), records, crafting)
    reviewed = read_json(root / 'data/equipment/query-sources.json')
    materials, _ = material_project(read_json(root / 'data/materials/catalog.json'), entries)
    require(reviewed['build'] == str(materials['build']) == str(read_json(root / 'data/damage-simulator/combat.json')['data']['build']),
            'Check query sources against the current game build')
    mats = {m['uid']: dict(n=m['name'], e=m['nameEn'], i=m['icon'], q=m['quality'], aliases=m.get('aliases', []))
            for group in materials['groups'] for m in group['items']}
    reader = recipes.acquisition(root)
    facts = reader['facts']
    items, meta, ids = equipment(records['entities'], hosts, files, talent_catalog or talents.project(root, entries), facts)
    book = sources.attach(root, pages, reviewed, ids, crafting, facts, items)
    plans, targets, random = recipes.recipes(crafting, facts, reader['byTarget'], items, meta, mats)
    require(all(item['r'] or item['eq'] for item in items.values()), 'Missing item source')
    book.update(items=items, blueprints=plans, mats=mats)
    attrs = attributes(root, meta)
    index = search(book, meta, attrs)
    info = dict(meta=meta, targets=targets, random=random, attrs=attrs, index=index)
    art = {row['i'] for row in (*items.values(), *mats.values())}
    art.update(m['icon'] for m in meta.values() if m.get('icon'))
    require(art <= set(files.values()), 'Unregistered query asset')
    return book, info, sorted(art)
