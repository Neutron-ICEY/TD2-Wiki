"""Extract schedule candidates through enabled slots and reviewed native identities."""
from tools.equipment.crafting import scalar
from tools.equipment.native_tree import child, prop, walk
from .native import (ANNOUNCEMENTS, GENERIC, GLOBAL, JUICE, PROJECTS, WRAPPERS,
                     children, interval, kind, link, media, name, one, references, uid, valid_uid)
from .snapshots import check_period, fingerprint, rule_id, status, unique

# Native calendar type captions, independent of editorial activity classification.
TYPES = {
    'GameScheduleEntrySeasonWrapperGenericEvent': (
        'mySeasonWrapperGenericEvent', GENERIC, 'mySeasonWrapperPosterTextureString',
        'mySeasonWrapperIconString', '81EF474E66A77DB60006B5B0B9CBCCAE'),
    'GameScheduleEntryGlobalEvent': (
        'myGlobalEvent', GLOBAL, 'mySeasonWrapperPosterTextureString',
        'myIconString', '81EF474E66A77DB60006B5B1FF9297C4'),
    'GameScheduleEntrySeasonWrapperAnnouncement': (
        'mySeasonWrapperAnnouncement', ANNOUNCEMENTS, 'myBackgroundTexture',
        'myIconSprite', '1B4546E267C707B4000BF2BE13DC23A4'),
}
PROJECT_LABEL = 'F3127A025BF3E918001A7602B334A83E'
JOURNEY = 'projects/projectsseasonaljourney.juice'
TRACKS = 'rewards/rewardtracksettings.juice'


def reward_set(record):
    tracks = {}
    seen = set()
    for key in ('Normal', 'VIP'):
        tiers = {}
        for tier in children(record, 'my' + key + 'TierRewards'):
            level = int(prop(tier, 'myScore'))
            if level <= 0 or level in seen:
                raise ValueError('Duplicate or invalid season reward level')
            tiers[str(level)] = link(tier, 'myNormalReward')['uid']
            seen.add(level)
        tracks[key] = tiers
    if not seen or seen != set(range(1, max(seen) + 1)):
        raise ValueError('Incomplete reward levels')
    return {'uid': uid(record), 'tracks': tracks}


def journey(export, period):
    # Follow projects attached to the enabled first scout, never all projects in this file.
    group = one((n for n in children(period, 'myOffsetManualEntries')
                 if name(n) == 'SCOUT_01' and prop(n, 'myGameSchedule') in export.enabled), 'first scout')
    scout = one((n for n in children(group, 'myEntries') if kind(n) == 'GameScheduleEntryProject'), 'scout project')
    projects = []
    for identity in references(scout, 'myAdditionalProjects'):
        project = export.record(JOURNEY, identity, 'Project')
        if prop(project, 'myUIType') != 'SeasonalJourney':
            raise ValueError('Unexpected journey project: ' + identity)
        # Objective blocks lack individual UIDs. Keep the official description GUIDs under the project.
        objectives = [export.localized(n, 'myDescription')['guid'] for n in children(project, 'myObjectives')]
        required = int(prop(project, 'myMinObjectivesCompletedRequirement'))
        if not 0 < required <= len(set(objectives)) == len(objectives):
            raise ValueError('Invalid journey objective references')
        projects.append({'uid': identity, 'required': required, 'objectives': objectives})
    if not projects or len({p['uid'] for p in projects}) != len(projects):
        raise ValueError('Missing or duplicate journey stages')
    return {'path': JOURNEY, 'scout_uid': link(scout, 'myProject')['uid'], 'projects': projects}


def modifier_stages(export, attribute):
    result = {}
    for event in export.doc(GENERIC)['children']:
        if prop(event, 'myHideFromTimeline') != 'TRUE' or not prop(event, 'myBonusRewardEvent'):
            continue
        ref = link(event, 'myBonusRewardEvent')
        if not ref['name'].lower().startswith('bonusrewardevent_y8s4_stage'):
            continue
        path, bonus = export.bonus(ref)
        value = one((n for n in walk(bonus) if prop(n, 'myAttributeUID') == attribute), 'ISAC stage')
        if name(value) != 'y8s4_season9_isac_core_max_stage_allowed':
            raise ValueError('Wrong stage attribute')
        unique(result, uid(event), {'uid': uid(bonus), 'path': path, 'attribute': attribute,
                                    'value': float(prop(value, 'myValue'))})
    return result


def season_record(export, period, ref, admission):
    path, wrapper = export.follow('seasonwrapper', ref, '.mseasonwrapper')
    start, finish = interval(period)
    key = admission['id']
    if name(wrapper).casefold() != 'seasonwrapper_' + key:
        raise ValueError('Wrapper and reviewed season disagree')
    record = dict(id=key, uid=uid(wrapper), start=start, finish=finish,
                  status=admission['status'], evidence=admission['evidence'],
                  schedule=WRAPPERS, schedule_uid=export.slots['mySeasonWrapperSchedule']['uid'],
                  period_uid=uid(period), wrapper=path, name=export.localized(wrapper, 'myShortDescription'),
                  title=export.localized(wrapper, 'myTitle'), summary=export.localized(wrapper, 'myDescription'),
                  media=media(wrapper, 'mySecondaryStoreTexture', 'mySeasonPassIcon'))
    check_period(record)
    if key == 'y8s4':
        tiers_path, tiers = export.follow('rewards', link(wrapper, 'myTieredRewardSet'), '.mtieredrewardset')
        record['pass'] = dict(reward_set(tiers), path=tiers_path)
        record['journey'] = journey(export, period)
        record['campaign_uid'] = link(wrapper, 'mySeasonalCampaign')['uid']
        record['modifier_stages'] = modifier_stages(export, '04B83DF56ABFA60300038A8AF257CE64')
    return record


def event_rule(export, season, ref, spec, admission):
    _, path, image, icon, label = spec
    node = export.record(path, ref['uid'])
    hidden = prop(node, 'myHideFromTimeline') == 'TRUE'
    if (name(node).casefold() != ref['name'].strip('"').casefold()
            or hidden and not (path == ANNOUNCEMENTS and admission.get('retained_hidden_announcement'))):
        raise ValueError('Invalid event reference: ' + ref['uid'])
    category = admission['category']
    if (path == GLOBAL) != (category == 'global') or category == 'project':
        raise ValueError('Conflicting native event type: ' + ref['uid'])
    rule = dict(uid=uid(node), definition=admission['id'], status=admission['status'], category=category,
                path=path, name=export.localized(node, 'myTitle'), media=media(node, image, icon),
                kind={'guid': label, 'zh': export.text(label)})
    for key, field in [('summary', 'myShortDescription'), ('description', 'myDescription')]:
        value = prop(node, field, '')
        if value.strip('"') and 'enabled = false' not in value:
            rule[key] = export.localized(node, field)
    if hidden:
        rule['hidden_in_game_timeline'] = True
    if path == GLOBAL:
        rule.update(export.global_rules(node))
    if path == GENERIC and prop(node, 'myBonusRewardEvent'):
        bonus = link(node, 'myBonusRewardEvent')
        bonus_path, source = export.bonus(bonus)
        rule['bonus'] = {'uid': uid(source), 'path': bonus_path}
    if prop(node, 'myType') == 'EventPass':
        track = export.record(TRACKS, valid_uid(prop(node, 'myUID')), 'RewardTrack')
        tiers = link(track, 'myTieredRewardSet')
        rule['event_pass'] = {'track_uid': uid(track), 'track_path': TRACKS, 'uid': tiers['uid']}
        if 'pass' in season:
            table = season['pass']
            event_pass = export.record(table['path'], tiers['uid'], 'TieredRewardSet')
            if uid(event_pass) == table['uid'] or name(event_pass) != tiers['name']:
                raise ValueError('Ambiguous event and season passes')
            rule['event_pass'].update(reward_set(event_pass), path=table['path'])
    return rule


def project_background(export, project, slot_type):
    override = prop(project, 'myBackgroundImageOverride', '').strip('"')
    if override:
        return override
    native = export.native
    slots = native.document(JUICE + 'projects/projectslots.juice')['resources']
    slot_uid, = (row['resource_uid'] for row in slots if scalar(native, row, 'mySlotType') == slot_type)
    sources = native.document(JUICE + 'projects/projectsources.juice')
    index, = (l['source_index'] for l in sources['links'] if l['field'] == 'ProjectSlot' and l['target_uid'] == slot_uid)
    return scalar(native, sources['resources'][index], 'myBackgroundImage')


def project_rule(export, pool, slot, admission):
    projects = [export.record(PROJECTS, link(entry, 'myProject')['uid'], 'Project')
                for entry in children(pool, 'myEntries')]
    if not projects or len({uid(p) for p in projects}) != len(projects):
        raise ValueError('Empty or duplicate ordered project')
    first = projects[0]
    steps = [dict(uid=uid(p), name=export.localized(p, 'myName')) for p in projects]
    if 'enabled = false' in prop(first, 'myProjectSourceNameOverride', ''):
        names = [p['name']['zh'] for p in steps]
        title = names[0].partition(' - 第 ')[0]
        if names != [f'{title} - 第 {i} 天' for i in range(1, len(names) + 1)]:
            raise ValueError('No verified shared project heading')
        heading = {'zh': title, 'derived_from': 'steps'}
    else:
        heading = export.localized(first, 'myProjectSourceNameOverride')
    slot_type = slot.removeprefix('my').removesuffix('Schedule')
    art = media(first, 'myBackgroundImageOverride', 'myProjectIconOverride')
    art['texture'] = project_background(export, first, slot_type)
    if admission['category'] != 'project':
        raise ValueError('Wrong project classification')
    return dict(uid=uid(pool), definition=admission['id'], status=admission['status'], category='project',
                path=PROJECTS, name=heading, steps=steps, media=art,
                kind={'guid': PROJECT_LABEL, 'zh': export.text(PROJECT_LABEL)})


def extract(export, approvals, previous, now):
    """Read new evidence only for unfrozen identities. The caller can inspect, never publish, this diff."""
    facts = {k: {} for k in ('seasons', 'rules', 'occurrences', 'details', 'sections', 'audio')}
    # Independently sealed historical seasons and handbooks are not rebuilt by schedule review.
    if 'supplements' in previous:
        facts['supplements'] = previous['supplements']
    pending = []
    frozen = set()
    for key in ('seasons', 'occurrences'):
        for identity, row in previous.get(key, {}).items():
            if status(row, now) != 'archived':
                continue
            facts[key][identity] = row
            if key == 'seasons':
                for part in ('sections', 'audio'):
                    if identity in previous.get(part, {}):
                        facts[part][identity] = previous[part][identity]
            if key == 'occurrences':
                frozen.add((row['entry_uid'], row.get('period_key')))
                version = row['rule']
                rule = facts['rules'][version] = previous['rules'][version]
                if 'detail' in rule:
                    facts['details'][rule['detail']] = previous['details'][rule['detail']]

    def decision(identity, role):
        row = approvals.get(identity)
        if not row or row['status'] != 'approved':
            pending.append({'uid': identity, 'status': row['status'] if row else 'pending', 'role': role})
            return None
        if row['role'] != role:
            raise ValueError('Wrong native identity role: ' + identity)
        return row

    def register(rule, row, admission):
        if rule['definition'] == 'polar-light':
            from .polar_light import detail
            key = row['seasons'][0] + '-polar-light'
            observations = previous.get('details', {}).get(key, {}).get('observations', {})
            data = detail(export, rule, observations)
            unique(facts['details'], key, data)
            rule.update(detail=key, detail_sha256=fingerprint(data))
        version = rule_id(rule)
        if facts['rules'].setdefault(version, rule) != rule:
            raise ValueError('Conflicting rules: ' + version)
        prior = previous.get('occurrences', {}).get(row['id'])
        row.update(uid=rule['uid'], rule=version, definition=rule['definition'],
                   status=prior['status'] if prior else 'pending', evidence=admission['evidence'])
        check_period(row)
        if prior != row:
            # Admission of a definition does not approve a new opening or revision.
            row['status'] = 'pending'
            pending.append({'uid': row['entry_uid'], 'role': 'occurrence', 'status': 'pending'})
        unique(facts['occurrences'], row['id'], row)

    seasons = facts['seasons']
    frozen_wrappers = {s['uid'] for s in seasons.values()}
    if frozen_wrappers and not any(a['role'] == 'season' and a['status'] == 'approved'
                                   and a['uid'] not in frozen_wrappers for a in approvals.values()):
        return facts, pending
    for period, ref in export.periods():
        if ref['uid'] in frozen_wrappers or ref['uid'] not in approvals and interval(period)[1] <= now:
            continue
        selected = decision(ref['uid'], 'season')
        if not selected:
            continue
        season = season_record(export, period, ref, selected)
        if season != previous.get('seasons', {}).get(season['id']):
            season['status'] = 'pending'
            pending.append({'uid': season['uid'], 'role': 'season', 'status': 'pending'})
        unique(seasons, season['id'], season)
        key = season['id']
        if key in previous.get('sections', {}):
            from .details import read_sections
            before = previous['sections'][key]
            candidate = read_sections(export, season, before['observations'])
            facts['sections'][key] = candidate
            if candidate != before:
                pending.append({'uid': season['uid'], 'role': 'sections', 'status': 'pending'})
            # A recording is tied to the reviewed event sequence, never re-encoded on review.
            if key in previous.get('audio', {}):
                facts['audio'][key] = previous['audio'][key]
        for group in children(period, 'myOffsetManualEntries'):
            schedule = prop(group, 'myGameSchedule')
            if schedule not in export.enabled:
                continue
            for entry in children(group, 'myEntries'):
                spec = TYPES.get(kind(entry))
                if not spec or (uid(entry), None) in frozen:
                    continue
                binding = link(entry, spec[0])
                admitted = decision(binding['uid'], 'event')
                if not admitted:
                    continue
                if prop(group, 'myTimeUnit') != 'Days':
                    raise ValueError('Unsupported schedule unit')
                offset, duration = (int(prop(group, k)) for k in ('myOffset', 'myDuration'))
                start = season['start'] + offset * 86400
                end = season['finish'] if duration == -1 else min(season['finish'], start + duration * 86400)
                if start < season['start']:
                    raise ValueError('Event starts before its wrapper')
                row = dict(id='entry-' + uid(entry).lower(), entry_uid=uid(entry), group_uid=uid(group),
                           seasons=[season['id']], schedule_uid=schedule, start=start, finish=end)
                register(event_rule(export, season, binding, spec, admitted), row, admitted)
    for slot, ref in export.slots.items():
        if not (slot.startswith('myCustomEvent') and slot.endswith('Schedule')):
            continue
        path, schedule = export.follow('scheduling', ref, '.mgameschedule')
        for period in children(schedule, 'myPeriods'):
            if (uid(schedule), name(period)) in frozen:
                continue
            start, finish = interval(period)
            windows = sorted(k for k, s in seasons.items() if start < s['finish'] and s['start'] < finish)
            if not windows:
                continue
            pool_settings = child(period, 'myPoolSettings')
            pool_ref = link(pool_settings, 'myPool')
            admitted = decision(pool_ref['uid'], 'event')
            if not admitted:
                continue
            if prop(pool_settings, 'myPoolSelectionMethod') != 'OrderedFromStart':
                raise ValueError('Expected ordered project pool')
            pool_path, pool = export.follow('scheduling', pool_ref, '.mgameschedulepool')
            row = dict(id='pool-' + uid(schedule).lower() + '-' + fingerprint(name(period))[:12],
                       entry_uid=uid(schedule), period_key=name(period), schedule=path, pool=pool_path,
                       seasons=windows, start=start, finish=finish)
            register(project_rule(export, pool, slot, admitted), row, admitted)
    return facts, pending
