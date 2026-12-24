"""Project facts selected by the enabled season, never by a file-name prefix."""
import re
from tools import recordings
from .native import children, child, kind, link, name, one, prop, references, uid

JOURNEY_UI = 'hunter/ui/graphs/mainmenu_seasonaljourney.muigraph.decompiled'
DEFAULTS = 'hunter/game system data/fruit/projects/projectobjectives.fruit'
SCOUTS = 'projects/projectsscouts.juice'


def objective_labels(export, required):
    # The UI wires each enum input to a typed converter and then a localized constant.
    graph = export.read(JOURNEY_UI)
    blocks = {m[2]: m[3] for m in re.finditer(r'(?=^(\t*)\[(\d+)] = {\n(.*?)^\1},)', graph, re.S | re.M)}
    inputs = {(dest, int(pin)): src for src, dest, pin in
              re.findall(r'^\s*(\d+) 0 (\d+) (\d+),', graph, re.M)}
    choices = []
    for node, block in blocks.items():
        if not block.lstrip().startswith('selectorType = "Project Objective Type"'):
            continue
        labels = {}
        for pin, value in enumerate(re.findall(r'^\s*"(\w+)",', block, re.M), 2):
            if value not in required:
                continue
            converter = inputs.get((node, pin))
            text = blocks.get(inputs.get((converter, 1)), '')
            if 'contextComment = "objective type"' not in text:
                continue
            guid = re.search(r'guid = #([A-F0-9]{32}),', text)[1]
            labels[value] = dict(guid=guid, zh=export.text(guid))
        if labels.keys() == required:
            choices.append(labels)
    return one(choices, 'journey objective type bindings')


def objective(export, node, rewards, scout):
    count = prop(node, 'myRequiredAmount')
    key = kind(node).replace('ProjectObjective', '')
    data = dict(type=key, amount=int(count or 1), default=count is None,
                task=export.localized(node, 'myDescription'), group=rewards.project(node))
    if scout:
        data['clue'] = export.localized(node, 'myAdditionalText')
    if child(node, 'myProjects'):
        data['requires'] = references(node, 'myProjects')
    if data['amount'] < 1:
        raise ValueError('Invalid objective count')
    return data


def journey(export, season, rewards):
    if not re.search(r'class ProjectObjective .*?\n\{[^}]*\bint myRequiredAmount 1\b', export.read(DEFAULTS)):
        raise ValueError('Project objective default has changed')
    stages = []
    source = season['journey']
    for item in source['projects']:
        project = export.record(source['path'], item['uid'], 'Project')
        targets = [objective(export, n, rewards, False) for n in children(project, 'myObjectives')]
        stages.append(dict(uid=uid(project), name=export.localized(project, 'myName'),
                           group=rewards.project(project), tasks=targets))
    types = {t['type'] for stage in stages for t in stage['tasks']}
    return dict(ui=JOURNEY_UI, defaults=DEFAULTS, types=objective_labels(export, types), stages=stages)


def collectible(export, ref, subset):
    path, node = export.follow('collectibles', ref, '.mcollectible')
    return dialogue(export, path, node, subset)


def dialogue(export, path, node, subset):
    if link(node, 'mySubSet')['uid'] != subset or prop(node, 'myNarrativeLogType') != 'Audio':
        raise ValueError('Foreign scout recording')
    sequence = prop(node, 'myAudioLogSequence').strip('"').lower() + '.decompiled'
    return dict(uid=uid(node), path=path, name=export.localized(node, 'myHeaderText', english=True),
                description=export.localized(node, 'myDescriptionText'), sequence=sequence,
                **recordings.timeline(export.read(sequence)))


def other_comms(export, season, weeks, paths):
    """Audit a curated list against the prime playlist, without inventing weeks or drops."""
    wrapper = export.record(season['wrapper'], season['uid'], 'SeasonWrapper')
    path, campaign = export.follow('primetargetcampaign', link(wrapper, 'mySeasonalCampaign'), '.mprimetargetcampaign')
    playlist, main = export.follow('primetargetcampaign', link(campaign, 'myPrimeTargetPlaylist'),
                                   '.mprimetargetcampaignplaylist')
    subset = link(main, 'myCollectibleSubSet')['uid']
    seen, clips = set(), []
    for week in weeks:
        clip = week['comms']
        node = export.record(clip['path'], clip['uid'], 'Collectible')
        if link(node, 'mySubSet')['uid'] != subset or clip['uid'] in seen:
            raise ValueError('Invalid weekly manhunt recording')
        seen.add(clip['uid'])
    for source in paths:
        node = one(export.doc(source)['children'], source)
        if kind(node) != 'Collectible' or uid(node) in seen:
            raise ValueError('Invalid or repeated extra transmission: ' + source)
        seen.add(uid(node))
        clips.append(dialogue(export, source, node, subset))
    return dict(path=path, campaign_uid=uid(campaign), primary=playlist, primary_uid=uid(main), subset=subset,
                projects=SCOUTS, extra=clips)


def manhunt(export, season, rewards):
    wrapper = export.record(season['wrapper'], season['uid'])
    path, campaign = export.follow('primetargetcampaign', link(wrapper, 'mySeasonalCampaign'), '.mprimetargetcampaign')
    if uid(campaign) != season['campaign_uid']:
        raise ValueError('Campaign does not belong to wrapper')
    primary_path, primary = export.follow('primetargetcampaign', link(campaign, 'myPrimeTargetPlaylist'),
                                          '.mprimetargetcampaignplaylist')
    target = export.localized(child(primary, 'myTargetInformation'), 'myName')
    subset = link(primary, 'myCollectibleSubSet')['uid']
    playlists = child(campaign, 'mySecondaryTargetPlaylists')
    scouts_path, playlist = export.follow('primetargetcampaign', link(playlists, 'PrimeTargetCampaignPlaylist Scouts'),
                                          '.mprimetargetcampaignplaylist')
    final = one(children(playlist, 'myActivities'), 'last scout')
    period = export.record(season['schedule'], season['period_uid'])
    weeks = []
    for row in children(period, 'myOffsetManualEntries'):
        if prop(row, 'myGameSchedule') not in export.enabled or not re.fullmatch(r'SCOUT_\d+', name(row)):
            continue
        if prop(row, 'myTimeUnit') != 'Days':
            raise ValueError('Unknown scout offset unit')
        slot = one((n for n in children(row, 'myEntries') if kind(n) == 'GameScheduleEntryProject'), name(row))
        project = export.record(SCOUTS, link(slot, 'myProject')['uid'], 'Project')
        if prop(project, 'myUIType') != 'Manhunt':
            raise ValueError('Wrong scout project')
        group = rewards.project(project)
        ref = one((r['collectible'] for r in rewards.groups[group]['entries'] if 'collectible' in r), 'comms reward')
        weeks.append(dict(week=int(name(row).split('_')[1]), uid=uid(project), slot=uid(row), entry=uid(slot),
                          offset=int(prop(row, 'myOffset')), duration=int(prop(row, 'myDuration')),
                          hvt=prop(project, 'myIsHVT') == 'TRUE', name=export.localized(project, 'myName'),
                          intel=export.localized(project, 'myDescription'), group=group,
                          ordered=prop(project, 'myCompleteObjectivesInOrder') == 'TRUE',
                          tasks=[objective(export, n, rewards, True) for n in children(project, 'myObjectives')],
                          comms=collectible(export, ref, subset)))
    weeks.sort(key=lambda w: w['offset'])
    if (not weeks or weeks[0]['uid'] != season['journey']['scout_uid']
            or weeks[-1]['uid'] != prop(final, 'myProject')):
        raise ValueError('Scout playlist and calendar disagree')
    recordings.resolve(export.read, [week['comms'] for week in weeks])
    return dict(path=path, target=target, primary=primary_path, primary_uid=uid(primary),
                playlist=scouts_path, playlist_uid=uid(playlist), subset=subset, projects=SCOUTS, weeks=weeks)
