"""Project sealed historical records and event handbooks without reading a newer game build."""
from copy import deepcopy
from datetime import date, datetime
import re

from .details import check_bindings
from .native import valid_uid
from .sections import plain, reward_icon, season_label, section_data
from .snapshots import check_period, chronological, unique


def tabs(refs, code, page):
    destinations = {}
    for key in ('overview', 'modifiers', 'journey', 'pass', 'manhunt', 'calendar'):
        target = page if key == 'overview' else page + '-' + key
        if target in refs.by_id:
            entity = 'season:' + code + ('' if key == 'overview' else ':' + key)
            destinations[key] = refs.page(target, entity=entity)
    return destinations


def reward_art(refs, art):
    sheets = {k: dict(file=refs.asset(s['file']), columns=s['columns']) for k, s in art['sheets'].items()}
    for identity, row in art['items'].items():
        valid_uid(identity)
        if 'sheet' in row and (row['sheet'] not in sheets or row['cell'] < 0):
            raise ValueError('Invalid reward artwork: ' + identity)
    icons = dict(modifiers='modifiers', journey='journey', seasonPass='pass', manhunt='manhunt',
                 calendar='calendar', star='global-event-star', gear='reward-gear', material='reward-materials',
                 recording='reward-collectible', bounty='bounty')
    icons.update(combat='objective-combat', world='objective-living-world', activities='objective-activities',
                 progression='objective-progression', equipment='objective-equipment')
    resolved = {k: refs.asset('ui-season-' + v) for k, v in icons.items()}
    resolved['atlas'] = refs.asset('ui-global-event')
    return dict(items=art['items'], sheets=sheets, comms={u: refs.asset(v) for u, v in art['comms'].items()},
                icons=resolved)


def updates(refs, records, sources):
    """Join reviewed announcements to overview rows. Never change the game schedules."""
    unique(records, 'launch', dict(id='launch', title='', name=plain(sources['launch']['name']), year=1))
    seen = set()
    for key, source in sources.items():
        if key not in records:
            raise ValueError('Unknown update season: ' + key)
        row = records[key]
        if 'start' in source or 'finish' in source:
            if row.get('target'):
                raise ValueError('Cannot override the schedule of a season page: ' + key)
            for field in ('start', 'finish'):
                row[field] = int(datetime.fromisoformat(source[field] + 'T08:00:00Z').timestamp())
            check_period(row)
        gear, notices = [], []
        for kind, items in source['gear'].items():
            group = dict(label={'gearset': '装备组', 'brand': '品牌套装', 'exotic': '奇特物品'}[kind], items=[])
            for item in items:
                page = refs.page(item['page'], entity=item['entity'])
                refs.policy.check(item['entity'].split(':')[1])
                group['items'].append(dict(page=page, name=plain(item['label'])))
            gear.append(group)
        for notice in source['notices']:
            url = notice['url']
            if url in seen or not re.fullmatch(
                    r'https://(?:www\.ubisoft\.com/en-us/game/the-division/the-division-2/news-updates/[A-Za-z0-9/-]+'
                    r'|steamcommunity\.com/games/2221490/announcements/detail/[0-9]+)', url):
                raise ValueError('Invalid or duplicate announcement: ' + url)
            seen.add(url)
            when = date.fromisoformat(notice['date']).isoformat()
            notices.append(dict(date=when, title=plain(notice['title']), url=url, patch=notice.get('patch'),
                                summary=plain(notice['summary']) if notice.get('summary') else None))
        notices.sort(key=lambda item: item['date'], reverse=True)
        row['updates'] = dict(highlights=[plain(text) for text in source['highlights']], gear=gear, notices=notices)


def catalog(refs, facts, results, summaries, events):
    """Overview data includes the announcement history but not the detailed section contents."""
    library = facts['supplements']
    records, seen = {}, set()
    home = {s['id']: s for s in summaries}
    for row in library['catalog']:
        key = row['id']
        check_period(row)
        if not row['evidence'] or row['status'] != 'approved' or valid_uid(row['uid']) in seen:
            raise ValueError('Unapproved or duplicate season: ' + key)
        seen.add(row['uid'])
        if key in facts['seasons'] and key not in home:
            continue
        if key in facts['seasons'] or key in library:
            identity = facts['seasons'].get(key) or library[key]['identity']
            if any(row[k] != identity[k] for k in ('id', 'uid', 'start', 'finish', 'period_uid')):
                raise ValueError('Mismatched season snapshot: ' + key)
        compact = {k: row.get(k) for k in ('id', 'year', 'title', 'name', 'start', 'finish', 'prime', 'core')}
        compact['name'] = season_label(refs, row, compact['name'])
        compact.update({k: refs.asset(row.get(k)) for k in ('banner', 'dossier')})
        if key not in home:
            compact.update({k: refs.asset(row.get(k)) for k in ('image', 'icon')})
        unique(records, key, compact)
    for key, summary in home.items():
        records.setdefault(key, {'year': int(key[1:].split('s')[0])}).update(summary, scheduled=True)
    for key, row in records.items():
        if key in library:
            saved = library[key]
            season, source = saved['identity'], saved['source']
            validate_archive(season, source)
            row['target'] = refs.page('season-' + key, entity='season:' + key)
        if not row.get('target'):
            continue
        row['tabs'] = tabs(refs, key, row['target'])
        if key in library:
            if 'journey' not in season:
                if set(row['tabs']) != {'overview', 'pass'} or row.get('prime') or row.get('core'):
                    raise ValueError('Unexpected section for event pass: ' + key)
                row['passLevels'] = len(source['tiers'])
            results.update(section_data(refs, source, season, row['tabs'], library['voices']))
        hunt = results.get(row['target'] + '-manhunt-data')
        if hunt:
            row['scouts'] = [{k: week[k] for k in ('week', 'title', 'start')}
                             for week in hunt['weeks'] if week['start'] is not None]
            if row.get('prime') != hunt['target']:
                raise ValueError('Mismatched prime target: ' + key)
        if row.get('core'):
            core = row['core']
            mods = results[row['target'] + '-modifiers-data']['groups']
            if not any(m['uid'] == core['uid'] and m['name'] == core['name'] for m in mods[0]['items']):
                raise ValueError('Mismatched global modifier: ' + key)
            row['core'] = dict(core, file=refs.asset('ui-isac-global-sheet'))
        promotions = []
        for e in events:
            if key not in e['seasons'] or e['category'] != 'limited' or not e.get('target'):
                continue
            promotion = {k: e[k] for k in ('name', 'start', 'finish', 'target', 'icon', 'image')}
            if e['definition'] == 'polar-light':
                promotion['art'] = refs.asset(library['winter']['art'])
            promotions.append(promotion)
        if promotions:
            row['events'] = promotions
    updates(refs, records, library['updates'])
    results['season-catalog'] = sorted(records.values(), key=chronological)
    results['season-reward-look'] = reward_art(refs, library['art'])


def validate_archive(season, source):
    if season['status'] != 'approved' or not season['evidence'] or season['pass']['uid'] != source['pass_uid']:
        raise ValueError('Wrong season references: ' + season['id'])
    tracks = season['pass']['tracks']
    levels = source['tiers']
    if (not levels or len(levels) != sum(len(values) for values in tracks.values())
            or any(t['level'] != i or tracks[t['track']].get(str(i)) != t['uid'] for i, t in enumerate(levels, 1))):
        raise ValueError('Wrong season pass track')
    if 'journey' not in season:
        if set(source) != {'tiers', 'pass_uid', 'rewards', 'observations'}:
            raise ValueError('Unexpected event pass content')
        check_bindings(source)
        return
    if source.get('modifiers', {}).get('season') != season['uid']:
        raise ValueError('Wrong season references: ' + season['id'])
    stages = source['journey']['stages']
    projects = season['journey']['projects']
    if (not projects or len({p['uid'] for p in projects}) != len(projects)
            or [s['uid'] for s in stages] != [p['uid'] for p in projects]
            or any(not 0 < p['required'] <= len(s['tasks']) for p, s in zip(projects, stages))):
        raise ValueError('Wrong season journey')
    m = source['manhunt']
    week_ids = [w['week'] for w in m['weeks']]
    clips = [w['comms']['uid'] for w in m['weeks']] + [c['uid'] for c in m['extra']]
    if week_ids != sorted(set(week_ids)) or len(clips) != len(set(clips)):
        raise ValueError('Duplicate scout or transmission')
    for w in m['weeks']:
        if (w['offset'] is None) != (w['schedule']['ref'] == '0' * 32):
            raise ValueError('Inconsistent scout opening')


def winter_project(refs, results, events, rules, winter):
    """The project has its own window and a stable anchor on the enclosing event."""
    project = events[winter['occurrence']]
    parent = refs.routes['occurrence_pages'][project['id']]['parent']
    detail = results[events[parent]['target'] + '-data']
    challenge_goals = winter['community']
    if set(challenge_goals.values()) != {g['goal'] for g in detail['goals']}:
        raise ValueError('Community goal does not match the approved rewards')
    for challenge in detail['challenges']:
        challenge['goal'] = challenge_goals[challenge['uid']]
    items = {item['uid']: item for group in detail['collection'] for item in group['items']}
    detail['collection'] = [dict(title=plain(g['title']), count=len(g['items']),
                                 items=[items.pop(uid) for uid in g['items']]) for g in winter['groups']]
    if items:
        raise ValueError('Unassigned collection entries')
    info = winter['project']
    days = []
    steps = rules[project['rule']]['steps']
    for index, (day, step) in enumerate(zip(info['days'], steps, strict=True), 1):
        if (day['uid'] != step['uid'] or day['day'] != index or day['start'] != project['start'] + (index - 1) * 86400
                or day['required'] not in (1, len(day['objectives'])) or not day['objectives']
                or not project['start'] <= day['start'] < project['finish']):
            raise ValueError('Project schedule and step order disagree')
        tasks = [plain(t['zh']).rstrip('。') + '。' if t['zh'] else plain(t['action_zh']) + ' × ' + str(t['amount'])
                 for t in day['objectives']]
        days.append(dict(day=day['day'], start=day['start'], tasks=tasks, any=day['required'] < len(tasks)))
    detail.update(art=refs.asset(winter['art']), project=dict(info, days=days, window=project))


def event_handbook(refs, results, rules, openings, library):
    book = library['handbook']
    events = {o['id']: o for o in openings}

    def introduction(row):
        source = row['source']
        if source.get('rule'):
            version = rules[source['rule']]
            if version['uid'] != source['uid'] or version['definition'] != row['definition']:
                raise ValueError('Wrong event rule identity')
        elif not all(valid_uid(source[k]) for k in ('uid', 'group', 'wrapper', 'entry')):
            raise ValueError('Missing historical event evidence')
        value = {k: deepcopy(v) for k, v in row.items() if k not in ('source', 'target')}
        for slot in ('icon', 'art', 'image'):
            if slot in value:
                value[slot] = refs.asset(value[slot])
        return value

    booklet = book['global_events']
    intros = {}
    for intro in booklet['events']:
        unique(intros, intro['definition'], introduction(intro))
    for key, run in book['occurrences'].items():
        event = events[run['occurrence']]
        rule = rules[run['rule']]
        intro = intros[rule['definition']]
        if (event['rule'] != run['rule'] or event['target'] != key
                or any(day['day'] != i for i, day in enumerate(run['days'], 1))
                or [t['uid'] for day in run['days'] for t in day['tasks']] != rule['challenges']):
            raise ValueError('Global event occurrence or challenges changed: ' + key)
        grants = book['grants']
        for tier, main, alt in zip(run['track'], rule['rewards'], rule['alternate_rewards'], strict=True):
            if bool(tier.get('alternate')) != bool(alt):
                raise ValueError('Wrong alternate reward slot')
            for field, achievement in (('item', main), ('alternate', alt)):
                if not achievement:
                    continue
                uid = tier[field]['uid']
                refs.policy.check(uid)
                group = grants['groups'][grants['achievements'][achievement]]
                pool = [e.get('item') or grants['loot'][e['table']]['item'] for e in group['entries']]
                if pool != [uid] or uid not in grants['items']:
                    raise ValueError('Global reward outside the approved pools: ' + achievement)
        intro['target'] = key
        results[key + '-data'] = dict(event=event, definition=event['definition'], name=event['name'], icon=intro['icon'],
                                     art=intro['art'], summary=run['summary'], track=run['track'], days=run['days'])
    results['global-event-index'] = dict(events=list(intros.values()), rules=booklet['rules'])
    # These two surges refer to whole material families. Link to the corresponding
    # equipment index sections without changing the reviewed drop-pool evidence.
    indexes = {'gear-set-surge': ('td2-index-gear_sets', '装备组索引'),
               'brand-surge': ('td2-index-brands', '品牌索引')}
    groups = []
    for group in book['rotation']['groups']:
        rows = [introduction(item) for item in group['events']]
        for row in rows:
            if row['definition'] == 'kenly':
                promo = '<span class="sd-emphasis">肯利学院远征现已登场！</span>'
                row['description'] = [line for line in row['description'] if line != promo]
            if row['definition'] in indexes:
                anchor, label = indexes[row['definition']]
                row['index'] = dict(target=refs.page('equipment-index'), anchor=anchor, label=label)
                row['yields'] = [{k: v for k, v in group_data.items() if k != 'missing'}
                                 for group_data in row['yields']]
            if reward := row.get('reward'):
                refs.policy.check(reward['uid'])
                if image := reward_icon(refs, reward['uid']):
                    row['reward'] = dict(reward, image=image)
            for increase in row.get('yields') or []:
                for mat in increase['items'] or []:
                    if mat['target']:
                        # Keep the sealed label and link selection, resolve the destination by currency UID.
                        refs.policy.check_material(mat['uid'], mat['name'])
                        mat.update(target=refs.page('resource-index'), anchor='material-' + mat['uid'].lower())
                    else:
                        refs.policy.check(mat['uid'])
        groups.append(dict(group, events=rows))
    sheet = book['rotation']['sheet']
    results['rotation-event-index'] = dict(groups=groups, sheet=dict(sheet, file=refs.asset(sheet['file'])))
    winter_project(refs, results, events, rules, library['winter'])
