"""Optional, independently sealed season sections and their recording manifests."""
from collections import Counter
import re

from tools import recordings
from .modifiers import modifiers
from .projects import journey, manhunt
from .rewards import Rewards, season_pass
from .native import JUICE, one, valid_uid


def weapon_binding(entity, uid, model):
    link = dict(entity=entity, kind={'named': '具名武器', 'exotic': '奇特武器'}[model['kind']])
    if model['kind'] == 'named' and model['base_uid']:
        link['redirect'] = 'weapon-named-' + uid.lower()
    return link


def equipment_links(items, mapping):
    """Bind historical items by UID and native path at review, without copying current display names."""
    result = {}
    for key, field in [('entities', 'bindings'), ('weapons', 'items')]:
        for page in mapping[key]:
            for ref in page[field]:
                identity = ref.get('uid', '').upper()
                if identity not in items:
                    continue
                if identity in result or ref['source'].lower() != JUICE + items[identity]['path']:
                    raise ValueError('Ambiguous equipment binding: ' + identity)
                if field == 'items':
                    result[identity] = weapon_binding(page['id'], identity, ref)
                    continue
                row = result[identity] = dict(entity=page['id'])
                if page['id'].startswith('exotic:'):
                    row['kind'] = '奇特装备'
                else:
                    record = one(ref['records'], identity)['id']
                    if 'stable_id' in record and record['stable_id'] == 'gear_' + identity.lower():
                        row.update(kind='具名装备', anchor='named-' + record['stable_id'])
                    elif record.get('装备UID') == identity:
                        row['kind'] = '装备组'
                    else:
                        raise ValueError('No matching item record')
    return result


def read_sections(export, season, observations):
    rewards = Rewards(export)
    stages = journey(export, season, rewards)
    campaign = manhunt(export, season, rewards)
    tiers = season_pass(export, season['pass'], rewards)
    equipment = modifiers(export, season, stages, rewards)
    return dict(schema_version=1, season=season['id'], wrapper=season['uid'],
                pass_uid=season['pass']['uid'], tiers=tiers, journey=stages,
                modifiers=equipment, manhunt=campaign, rewards=rewards.resolve(),
                observations=observations)


def check_audio(clip, track):
    rate = track['sample_rate']
    if (rate != recordings.RATE or track['samples'] != round(clip['duration'] * rate)
            or not re.fullmatch('[0-9a-f]{96}', track['peaks']) or not 0 < track['gain'] <= 1
            or not re.fullmatch('[0-9a-f]{64}', track['content_sha256']) or track['bytes'] < 1
            or not clip['events'] or len(clip['events']) != len(track['sources'])):
        raise ValueError('Invalid recording metadata')
    for event, source in zip(clip['events'], track['sources']):
        if (source['guid'] != valid_uid(event['guid']) or source['sample'] != round(rate * event['start'])
                or source['count'] <= 0 or abs(source['count'] - rate * event['duration']) > 1
                or source['sample'] + source['count'] > min(track['samples'], round(rate * event['end']) + 1)
                or not re.fullmatch('[0-9a-f]{64}', source['pcm_sha256'])
                or not source['file'].endswith('_' + str(event['oasis']) + '.wav')):
            raise ValueError('Wrong audio segment for ' + event['guid'])


def check_bindings(sections):
    rewards = sections['rewards']
    items = rewards['items']
    bindings = sections['observations']['equipment']
    equipment = {table['item'] for table in rewards['loot'].values()
                 if 'item' in table and items[table['item']]['type'] in {'ArmorItem', 'WeaponItem'}}
    if (not equipment <= bindings.keys() <= items.keys()
            or any(valid_uid(k) != item['uid'] for k, item in items.items())):
        raise ValueError('Missing or mismatched season reward binding')
    for key, link in bindings.items():
        kind = link['kind']
        if kind == '具名武器':
            # Only a model on another weapon's page needs a redirect to its section.
            entity = link['entity']
            expected = dict(entity=entity, kind=kind)
            if entity != 'weapon:' + key.lower():
                expected['redirect'] = 'weapon-named-' + key.lower()
            if not re.fullmatch('weapon:[a-f0-9]{32}', entity) or link != expected:
                raise ValueError('Wrong season equipment identity: ' + key)
        if (items[key]['type'] != ('WeaponItem' if kind.endswith('武器') else 'ArmorItem')
                or kind == '具名装备' and link.get('anchor') != 'named-gear_' + key.lower()
                or kind == '奇特装备' and link['entity'] != 'exotic:' + key.lower()
                or kind == '奇特武器' and link['entity'] != 'weapon:' + key.lower()):
            raise ValueError('Wrong season equipment identity: ' + key)


def check_sections(season, sections, audio):
    if (sections['schema_version'] != 1 or sections['wrapper'] != season['uid']
            or sections['season'] != season['id'] or sections['pass_uid'] != season['pass']['uid']
            or sections['observations'].get('scout_availability') != 'until-season-finish'):
        raise ValueError('Unreviewed season sections')
    check_bindings(sections)
    tiers = sections['tiers']
    tracks = season['pass']['tracks']
    if (len(tiers) != sum(map(len, tracks.values())) or any(
            t['level'] != i or tracks[t['track']][str(i)] != valid_uid(t['uid']) for i, t in enumerate(tiers, 1))):
        raise ValueError('Season pass does not match its wrapper')
    stages = sections['journey']['stages']
    if [dict(uid=s['uid'], objectives=[t['task']['guid'] for t in s['tasks']]) for s in stages] != [
            dict(uid=p['uid'], objectives=p['objectives']) for p in season['journey']['projects']]:
        raise ValueError('Journey project mismatch')
    mods = sections['modifiers']['entries']
    groups = sections['rewards']['groups']
    unlocks = Counter((r['modifier'], s['uid']) for s in stages
                      for r in groups[s['group']]['entries'] if 'modifier' in r)
    if (unlocks != Counter((m['uid'], m['stage']) for m in mods if not m['default'])
            or len({valid_uid(m['uid']) for m in mods}) != len(mods)
            or any(m['default'] == bool(m['stage']) for m in mods)):
        raise ValueError('Broken modifier unlocks')
    scouts = sections['manhunt']['weeks']
    if (not scouts or scouts[0]['uid'] != season['journey']['scout_uid']
            or len({valid_uid(s['uid']) for s in scouts}) != len(scouts)
            or len({valid_uid(s['comms']['uid']) for s in scouts}) != len(scouts)):
        raise ValueError('Scout identity mismatch')
    last = -1
    for projects in (stages, scouts):
        tasks = [t for project in projects for t in project['tasks']]
        if (len({valid_uid(t['task']['guid']) for t in tasks}) != len(tasks)
                or any(t['amount'] < 1 or (t['default'] and t['amount'] != 1) or not t['task']['zh']
                       or t['group'] not in groups for t in tasks)):
            raise ValueError('Invalid or duplicate project objective')
    if audio and (audio['schema_version'] != 1 or audio['wrapper'] != season['uid']
                  or audio['language'] != 'en' or audio['codec'] != 'vorbis'):
        raise ValueError('Wrong recording manifest')
    recordings_by_id = dict(audio['tracks']) if audio else {}
    for i, s in enumerate(scouts, 1):
        if (s['week'] != i or not last < s['offset'] or season['start'] + s['offset'] * 86400 >= season['finish']
                or not s['tasks'] or not all(t['clue']['zh'] and t['task']['zh'] for t in s['tasks'])):
            raise ValueError('Invalid scout release or clue')
        last = s['offset']
        clip = s['comms']
        if [g['collectible']['uid'] for g in groups[s['group']]['entries'] if 'collectible' in g] != [clip['uid']]:
            raise ValueError('Wrong comms reward')
        recordings.captions(clip)
        if clip['uid'] in recordings_by_id:
            check_audio(clip, recordings_by_id.pop(clip['uid']))
    if recordings_by_id:
        raise ValueError('Unrelated season recording')
