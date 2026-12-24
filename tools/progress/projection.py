"""Deterministic Wiki projection from reviewed snapshots, independent of the game installation."""
from hashlib import sha256
from math import isfinite
from pathlib import Path
from types import SimpleNamespace
import re

from tools.generation import apply, plan
from tools.identity import ROOT, raw_json
from tools.publish.bundle import safe_path
from tools.season_topic.projection import lua
from tools.season_topic.sections import season_label

OWNER = 'tools.progress'
MAP_OWNER = 'tools.progress.map'
FILES = ('progress/common', 'progress/tracks', 'progress/collections', 'progress/commendations',
         'progress/recordings', 'progress/sources', 'progress/videos', 'progress/admission',
         'progress/provenance', 'progress/completion', 'map/atlas', 'map/layers', 'map/locations', 'map/evidence')
ASSET = re.compile(r'"(TD2-[^"\n/]+\.(?:png|jpg|webp|ogg|webm))"')


def vp9_limit(clip):
    """Only clips with a reviewed transient-preserving encode set this field."""
    value = clip.get('vp9_qmax')
    if 'vp9_qmax' in clip and (type(value) is not int or not 1 <= value <= 63):
        raise ValueError('Invalid VP9 quantizer limit: ' + str(value))
    return value


def unique(rows, key='uid'):
    result = {}
    for row in rows:
        identity = row[key]
        if not identity or identity in result:
            raise ValueError(f'Missing or duplicate {key}: {identity}')
        result[identity] = row
    return result


def load(root):
    index = raw_json(root / 'data/progress/index.json')
    if index['schema_version'] != 1 or not index['source_id'] or set(index['files']) != set(FILES):
        raise ValueError('Incomplete progress snapshot index')
    data = {}
    for key, digest in index['files'].items():
        path = safe_path(root, 'data/' + key + '.json')
        if sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError('Unreviewed progress snapshot: ' + key)
        data[Path(key).name] = raw_json(path)
    if index['source_id'] != data['admission']['source_id']:
        raise ValueError('Collectible admission from another snapshot')
    return data


# This subset alone follows the reviewed season name. Keep other archive text verbatim.
Y6S3_HUNT = 'F46FC1EF6784E4C000036DFD97830FE3'


def hunt_titles(root):
    season = unique(raw_json(root / 'data/seasons/catalog.json'), 'id')['y6s3']
    refs = SimpleNamespace(routes=raw_json(root / 'data/events/presentation.json'))
    short = season_label(refs, season, season['name'])
    return '猎捕行动：' + season['name'], '猎捕行动：' + short, short


def completion_reward(evidence, raw, credits):
    """Native curves can confirm credits, but the final XP comes from an in-game measurement."""
    result = {'credits': credits}
    if credits != evidence['measured']['credits'] or not evidence['native']:
        return result
    for path, digest in evidence['native'].items():
        source = safe_path(raw, path)
        if not source.is_file() or sha256(source.read_bytes()).hexdigest() != digest:
            return result
    return dict(result, xp=evidence['measured']['xp'])


def link_seasons(root, by_id, sources):
    """The permanent page may exist without a recording. Only link anchors present in that season."""
    hunts = {}
    for key, row in by_id.items():
        if key.startswith('season-') and key.endswith('-manhunt-data'):
            source = safe_path(root, row['source']).read_text('utf8')
            hunts[key.removesuffix('-data')] = set(re.findall(r'recording = \{\s*uid = "([0-9A-F]{32})"', source))
    for uid, row in sources.items():
        if row['kind'] != 'hunt':
            continue
        page = 'season-' + row['season'].lower() + '-manhunt'
        if page in by_id and page in hunts:
            row['page'] = page
            if uid in hunts[page]:
                row['anchor'] = 'recording-' + uid


def inventory(data):
    return unique(row for group in data['collections'] for section in group['groups']
                  for part in section['subsets'] for row in part['rows'])


def check_cues(uid, info, audio):
    duration = float(info['duration'])
    if not isfinite(duration) or duration <= 0 or not info['turns']:
        raise ValueError('Missing timeline: ' + uid)
    for language in ('zh', 'en'):
        last = 0
        for turn in info['turns']:
            cues = turn[language] if audio else [turn]
            if not cues:
                raise ValueError('Missing translation: ' + uid)
            for cue in cues:
                start, end = float(cue['at']), float(cue['stop'])
                # Native speakers can overlap. Independent Ogg duration rounding is below one ms.
                if not (last <= start < end <= duration + .001 and cue['text' if audio else language]):
                    raise ValueError('Invalid ' + language + ' timeline: ' + uid)
                last = start


def check_provenance(data, rows):
    admission, proofs = data['admission'], data['provenance']
    saved = set(admission['included'])
    if (len(saved) != len(admission['included']) or saved != rows.keys() or saved & admission['withheld'].keys()
            or saved | admission['withheld'].keys() != proofs.keys()):
        raise ValueError('Collectible identity changed without review')
    unique(data['collections'], 'id')
    unique(part for group in data['collections'] for section in group['groups'] for part in section['subsets'])
    for group in data['collections']:
        parts = [part for section in group['groups'] for part in section['subsets']]
        unique(parts, 'id')
        if sum(len(part['rows']) for part in parts) != group['total']:
            raise ValueError('Inconsistent collectible count: ' + group['id'])
        for part in parts:
            for row in part['rows']:
                uid = row['uid']
                proof = proofs[uid]
                if not proof['file'] or proof['subset'] != part['uid']:
                    raise ValueError('Wrong collectible group: ' + uid)
                source = data['sources'].get(uid, {})
                if source.get('kind') != proof.get('kind'):
                    raise ValueError('Wrong collectible source: ' + uid)
                if source and not (proof.get('evidence') or proof.get('points')):
                    raise ValueError('Missing source evidence: ' + uid)
                if 'region' in source and not proof.get('points'):
                    raise ValueError('Missing placement: ' + uid)
                if 'place' in source and source['place']['uid'] != proof.get('mission_uid'):
                    raise ValueError('Mismatched source mission: ' + uid)


def validate(data, by_id):
    rows = inventory(data)
    check_provenance(data, rows)
    if not data['sources'].keys() <= rows.keys():
        raise ValueError('Unknown collectible source UID')
    reward = data['common']['completion']
    evidence = data['completion']
    if (set(reward) != {'credits', 'xp'} or any(type(v) is not int or v <= 0 for v in reward.values())
            or evidence['level'] != 40 or evidence['directives'] != 0 or not evidence['native']
            or reward != evidence['measured']):
        raise ValueError('Completion reward differs from the verified measurement')
    unique(data['tracks'])
    unique(data['tracks'], 'id')
    for group in data['tracks']:
        unique(group['rows'])
    unique(data['commendations']['groups'])
    unique(r for group in data['commendations']['groups'] for r in group['rows'])
    regions = unique(data['atlas'], 'id')
    places = unique(data['locations'])
    if data['evidence'].keys() != places.keys() or not all(data['evidence'].values()):
        raise ValueError('Map evidence does not match locations')
    layers = unique((r for group in data['layers'] for r in group['layers']), 'id')
    for layer in layers.values():
        if layer.get('page') and layer['page'] not in by_id:
            raise ValueError('Unregistered event: ' + layer['page'])
    for row in [*places.values(), *data['sources'].values()]:
        if 'region' in row:
            region = regions[row['region']]
            if not (0 <= row['x'] - region['west'] <= region['width']
                    and 0 <= region['north'] - row['z'] <= region['height']):
                raise ValueError('Point outside region: ' + row['region'])
        if row.get('layer') and row['layer'] not in layers:
            raise ValueError('Unknown map layer')
        if row.get('place'):
            target = places[row['place']['uid']]
            if any(target[k] != row['place'][k] for k in ('region', 'layer')):
                raise ValueError('Incorrect map link')
    tracks = {f"{t['id']}-{i}": row for t in data['tracks'] for i, row in enumerate(t['rows'], 1)}
    for uid, place in places.items():
        if place.get('task') and tracks[place['task']]['place']['uid'] != uid:
            raise ValueError('Incorrect task link: ' + uid)
        for entry in place.get('gains') or []:
            if data['sources'][entry['uid']]['place']['uid'] != uid or entry['name'] != rows[entry['uid']]['name']:
                raise ValueError('Incorrect mission reward: ' + entry['uid'])
    playable = {uid for uid, row in rows.items() if row.get('time')}
    footage = {r['uid'] for group in data['collections'] if group['id'] == 'foundfootage'
               for g in group['groups'] for part in g['subsets'] for r in part['rows']}
    if playable != data['recordings'].keys() or footage != data['videos'].keys():
        raise ValueError('Unresolved media dependencies')
    for kind in ('recordings', 'videos'):
        for uid, info in data[kind].items():
            check_cues(uid, info, kind == 'recordings')
            asset = by_id[info['asset_ref']]
            if asset['content_sha256'] != info['content_sha256'] or asset['title'].split(':', 1)[1] != info['file']:
                raise ValueError('Media changed: ' + uid)
            if kind == 'recordings':
                identity = asset['native_recording']
                if (not re.fullmatch(r'[0-9a-f]{64}', info['native_sha256'])
                        or len(info['lines']) != len(info['turns'])
                        or any(not name.lower().endswith(f'_{number}.wem') for number, name in info['lines'])):
                    raise ValueError('Unresolved voice event: ' + uid)
                if (identity['uid'] != uid or identity['language'] != 'en' or
                        identity['sequence'].lower() != info['sequence'].lower() or rows[uid]['time'] != info['duration']):
                    raise ValueError('Wrong English track: ' + uid)
                continue
            vp9_limit(info)
            if (info['uid'] != uid or asset['related_entity'] != f'collectible:{uid.lower()}:en' or not info['file'].endswith('.webm')
                or not 0 < info['bytes'] <= 9_961_472 or abs(info['frames'] / 30 - float(info['duration'])) > .05
                or not (info.get('subtitle_source') or {}).get('package', '').endswith('.mbinksub')
                or any(not re.fullmatch(r'[0-9a-f]{64}', info.get(key, ''))
                       for key in ('bink_sha256', 'master_sha256', 'english_pcm_sha256'))):
                raise ValueError('Wrong video or over budget: ' + uid)


def project(root, entries, data):
    by_id = unique(entries, 'id')
    validate(data, by_id)
    link_seasons(root, by_id, data['sources'])
    outputs = {}

    def emit(key, path, title, text):
        if key in outputs or len(text.encode()) >= 2097152:
            raise ValueError('Invalid or duplicate output: ' + key)
        outputs[key] = (path, title, text)

    def module(key, title, value):
        emit('progress-' + key + '-data', 'wiki/modules/progress/' + key + '.lua',
             'Module:TD2进度数据/' + title, 'return ' + lua(value) + '\n')

    def page(key, name, call):
        emit('progress-index' if key == 'progress' else 'progress-' + key, 'wiki/pages/progress/' + key + '.wiki',
             '进度' if key == 'progress' else '进度/' + name, '{{TD2进度页|' + call + '}}\n')

    _, hunt_name, hunt_short = hunt_titles(root)
    module('common', '目录', data['common'])
    module('progress', '进度', data['tracks'])
    module('commendations', '功勋', data['commendations'])
    module('sources', '获取方式', data['sources'])
    page('progress', '进度', '进度')
    page('commendations', '功勋', '功勋')
    for group in data['collections']:
        name, key = group['name'], group['id']
        page('collectibles-' + key, '收藏品/' + name, '收藏品|' + name)
        for section in group['groups']:
            for part in section['subsets']:
                if part['uid'] == Y6S3_HUNT and (part['name'], part.get('short')) != (hunt_name, hunt_short):
                    raise ValueError('Collectible title does not match Y6S3')
                clips = []
                for row in part['rows']:
                    if row['uid'] in data['recordings']:
                        clip = data['recordings'][row['uid']]
                        clips.append(dict(uid=row['uid'], file=clip['file'], voice=clip['voice'], turns=clip['turns']))
                if not clips:
                    continue
                sub = key + '-' + part['id'].removeprefix(key + '-')
                part['page'] = sub
                target = name + '/' + part['name'].replace('/', '／')
                module('recordings-' + sub, '录音/' + target, clips)
                page('collectibles-' + sub, '收藏品/' + target, '收藏品|' + name + '|' + part['name'])
        module('collectibles-' + key, '收藏品/' + name, group['groups'])
    movies = {uid: {k: row[k] for k in ('file', 'duration', 'turns')} for uid, row in data['videos'].items()}
    emit('module-progress-videos', 'wiki/modules/progress/videos.lua', 'Module:TD2进度数据/视频', 'return ' + lua(movies) + '\n')
    from .map import project_map
    project_map(emit, data)
    return outputs


def dependencies(text, names):
    return sorted({names[name] for name in ASSET.findall(text)})


def batch(root=ROOT):
    registry = raw_json(root / 'publishing/registry.json')
    entries = registry['entries']
    data = load(root)
    outputs = project(root, entries, data)
    by_id = {r['id']: r for r in entries if r.get('generator') in (OWNER, MAP_OWNER)}
    if outputs.keys() != by_id.keys():
        raise ValueError('Incomplete progress/map targets: ' + str(sorted(outputs.keys() ^ by_id.keys())))
    names = {r['title'].split(':', 1)[1]: r['id'] for r in entries if r['kind'] == 'assets'}
    texts, owners, used = {}, {}, set()
    for key, (path, title, text) in outputs.items():
        row = by_id[key]
        if row['source'] != path or row['title'] != title or row['namespace'] != (828 if path.endswith('.lua') else 0):
            raise ValueError('Wrong progress/map identity: ' + key)
        if sorted(row['asset_relationships']) != dependencies(text, names):
            raise ValueError('Review asset relationships: ' + key)
        used.update(row['asset_relationships'])
        texts[path] = text
        owners[path] = MAP_OWNER if key == 'map' or key.startswith('map-') else OWNER
    assets = {r['id']: r for r in entries if r['kind'] == 'assets'}
    for key in sorted(used):
        asset = assets[key]
        path = safe_path(root, asset['source'])
        if sha256(path.read_bytes()).hexdigest() != asset['content_sha256']:
            raise ValueError('Changed progress or map asset: ' + asset['source'])
    for clip in [*data['recordings'].values(), *data['videos'].values()]:
        if clip['asset_ref'] not in used or (root / assets[clip['asset_ref']]['source']).stat().st_size != clip['bytes']:
            raise ValueError('Invalid media dependency: ' + clip['file'])
    return plan(root, texts, registry, owners)


def generate(root=ROOT, check=True):
    return apply(batch(root), check=check)
