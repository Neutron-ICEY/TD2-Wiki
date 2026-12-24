"""Re-extract into a new review directory. No writes to the active snapshots or Wiki."""
import json
import os
from pathlib import Path
import subprocess
import sys

from tools.identity import ROOT

PARTS = ('baked', 'models', 'buildings', 'places', 'raids', 'dam', 'audio', 'videos', 'subtitle_reference')


def read(path):
    return json.loads(path.read_text('utf8'))


def prepare(output, exports, config):
    paths = {}
    meta = read(ROOT / 'resources/game/source.json')
    active = {key: meta['sources'][key] for key in meta['source_counts'] if key in meta['sources']}
    daily = active[config['source_id']]
    names = set(config['sessions'])
    if set(PARTS) - names or any(not key.startswith('audio_') for key in names - set(PARTS)):
        raise ValueError('Expected complete export session list')
    for key, name in config['sessions'].items():
        folder = (exports / name).resolve(strict=True)
        if folder.parent != exports.resolve() or not (folder / 'export').is_dir():
            raise ValueError(f'Invalid export directory for {key}')
        run, source = read(folder / 'export.json'), read(folder / 'source.json')
        if (not run['ok'] or run['failed'] or not source['integrity']['direct_entries'].get('matched')
                or run['integrity'] != source['integrity'] or source['game_build'] != daily['game_build']
                or source['source_container_sha256'] != daily['source_container_sha256']):
            raise ValueError(f'Incomplete or mismatched export for {key}')
        paths[key] = str(folder)
    output = output.resolve()
    if output.is_relative_to(exports.resolve()):
        raise ValueError('Review output cannot be inside a native export')
    if output.is_relative_to(ROOT) and not output.is_relative_to(ROOT / 'dist'):
        raise ValueError('Review output must be separate from maintained sources')
    output.mkdir(parents=True, exist_ok=False)
    for sub in ('data/map', 'data/progress', 'assets/map', 'assets/site'):
        (output / sub).mkdir(parents=True)
    (output / 'sessions.json').write_bytes(json.dumps(paths, ensure_ascii=False, indent=2).encode())
    (output / 'subtitle-matches.json').write_bytes(json.dumps(config.get('subtitle_matches', {}), indent=2).encode())
    return output


def run(output, *stages):
    env = dict(os.environ, TD2_PROGRESS_REVIEW=str(output), PYTHONDONTWRITEBYTECODE='1', PYTHONUTF8='1')
    for name in stages:
        print(f'Reading {name}', flush=True)
        with (output / (name + '.log')).open('w', encoding='utf8') as log:
            subprocess.run([sys.executable, '-B', '-m', 'tools.progress.native.' + name],
                           cwd=ROOT, env=env, stdout=log, check=True)


def records(data):
    '''Compare stable identities as well as their group, order and cross-links.'''
    from .projection import inventory, unique
    inventory(data)
    result = {}
    for group in data['collections']:
        for section in group['groups']:
            for part in section['subsets']:
                for order, row in enumerate(part['rows']):
                    result['collectible', row['uid']] = [group['id'], section.get('name'), part['id'], order, row]
    for kind, source in [('mission', data['tracks']), ('commendation', data['commendations']['groups'])]:
        for group in unique(source).values():
            unique(group['rows'])
            result[kind + '-group', group['uid']] = {k: v for k, v in group.items() if k != 'rows'}
            for order, row in enumerate(group['rows']):
                result[kind, group['uid'] + '/' + row['uid']] = [order, row]
    for kind in ('sources', 'recordings', 'videos', 'provenance', 'evidence'):
        result.update({(kind, uid): row for uid, row in data[kind].items()})
    for kind, key in [('atlas', 'id'), ('locations', 'uid')]:
        result.update({(kind, uid): row for uid, row in unique(data[kind], key).items()})
    for key in ('common', 'layers'):
        result[key, 'all'] = data[key]
    result['commendation', 'tiers'] = data['commendations']['tiers']
    result['collections', 'groups'] = [
        {**group, 'groups': [{**section, 'subsets': [
            {k: v for k, v in part.items() if k != 'rows'} for part in section['subsets']
        ]} for section in group['groups']]} for group in data['collections']
    ]
    return result


def differences(before, after):
    '''Missing entries require investigation. No removal is proposed by the review.'''
    changes = []
    for kind, key in sorted(before.keys() | after.keys()):
        identity = kind, key
        if identity not in before:
            decision = 'pending'
        elif identity not in after:
            decision = 'retain-history'
        elif before[identity] != after[identity]:
            decision = 'review'
        else:
            continue
        changes.append(dict(kind=kind, key=key, decision=decision,
                            before=before.get(identity), after=after.get(identity)))
    return changes


def compare(output, config):
    from .projection import FILES, load
    from .provenance import write
    write(output, ROOT / 'resources/game/current/raw_files')
    saved = load(ROOT)
    proposed = {Path(key).name: read(output / 'data' / (key + '.json')) for key in FILES
                if key not in ('progress/videos', 'progress/admission', 'progress/completion')}
    proposed['videos'] = read(output / 'video-subtitles.json')
    # Asset IDs, approved cuts and encodings are maintained independently of native exports.
    for uid, row in saved['videos'].items():
        saved['videos'][uid] = {k: row[k] for k in ('uid', 'bink', 'bink_sha256', 'subtitle_source', 'turns') if k in row}
    for row in saved['recordings'].values():
        row.pop('asset_ref')
    before, after = records(saved), records(proposed)
    for uid, reason in saved['admission']['withheld'].items():
        before['withheld', uid] = reason
    for uid, row in read(output / 'evidence.json').items():
        if ('collectible', uid) not in after:
            after['withheld', uid] = 'placeholder' if row['group'] in (
                'ClassifiedAssignment_CA07', 'ClassifiedAssignment_CABOSS') else 'unassigned'
    for row in read(ROOT / 'publishing/registry.json')['entries']:
        if row['source'].startswith(('assets/progress/', 'assets/map/')) or row['source'] in (
                'assets/site/TD2-UI-Progress-Icon.png', 'assets/site/TD2-UI-Map-Icon.png'):
            before['image', row['source']] = row['content_sha256']
    for row in read(output / 'asset-proposals.json'):
        after['image', row['source']] = row['content_sha256']
    changes = differences(before, after)
    report = dict(source_id=config['source_id'], baseline=saved['admission']['source_id'], changes=changes)
    (output / 'differences.json').write_bytes((json.dumps(report, ensure_ascii=False, indent=2) + '\n').encode())
    return changes
