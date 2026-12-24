"""Recover dialogue, language variants and native Bink identity for local review."""
import csv
from hashlib import file_digest
from io import StringIO
import json
import re
import struct

from tools.season_topic.native import JUICE, Export, prop, uid
from .audio import phrase
from .paths import OUT, RAW, SESSIONS


def digest(path):
    with path.open('rb') as stream:
        return file_digest(stream, 'sha256').hexdigest()


def timing(path):
    with path.open('rb') as stream:
        magic, _, frames, _, _, _, _, rate, scale = struct.unpack('<4s8I', stream.read(36))
    if not magic.startswith(b'KB2') or not min(frames, rate, scale):
        raise ValueError('Invalid Bink timing: ' + path.name)
    return frames, rate, scale


def reference(row, matches, root):
    """A second cut is usable only for the specific pair of previously compared audio timelines."""
    match = matches.get(row['uid'])
    if not match or row['bink_sha256'] != match['bink_sha256']:
        return None
    movie = (root / match['movie']).resolve()
    if not movie.is_relative_to(root.resolve()) or not movie.is_file() or digest(movie) != match['sha256']:
        return None
    original = SESSIONS['videos'] / 'export/raw_files' / row['bink']
    frames, rate, scale = timing(original)
    if frames != match['frames'] or timing(movie) != (frames, rate, scale):
        return None
    return match


def subtitles(rows, export):
    """Native lines, times and speakers. Later videos write the speaker in the first line of the text."""
    tables = {key: {r[0].upper(): r[2] for r in csv.reader(StringIO(export.read(f'hunter/localization/packages/{name}/subtitles.locpack'))) if len(r) > 2}
              for key, name in (('zh', 'simplifiedchinese'), ('en', 'english'))}
    matches = json.loads((OUT / 'subtitle-matches.json').read_bytes())
    packages = {}
    for path in sorted(RAW.glob('*/game system data/juice/binksubtitles/*.mbinksub')):
        for part in re.split(r'(?=^SubtitlePackage)', path.read_text('utf-8-sig'), flags=re.M)[1:]:
            movie = re.search(r'myMovie\s+"?([^"\n]+)', part)
            if movie:
                packages.setdefault(movie[1].strip().lower(), {})[path.relative_to(RAW).as_posix()] = part
    for row in rows:
        direct = packages.get(row['bink'], {})
        source = None
        if len(direct) == 1:
            package, lines = next(iter(direct.items()))
            source = dict(package=package)
        else:
            match = reference(row, matches, SESSIONS['subtitle_reference'] / 'export/raw_files')
            lines = packages.get(match['movie'], {}).get(match['package']) if match else None
            if lines:
                source = dict(package=match['package'], reference=match['movie'], sha256=match['sha256'])
        row['subtitle_source'] = source
        turns = []
        for first, last, line in re.findall(r'myFirstFrame (\d+)\s+myLastFrame (\d+)\s+myLine "(.*)"\s*$', lines or '', re.M):
            if int(last) <= int(first):
                continue
            guid, turn = re.search(r'guid = #([0-9A-Fa-f]{32})', line)[1].upper(), dict(at=str(round(int(first) / 30, 3)), stop=str(round(int(last) / 30, 3)))
            for key, table in tables.items():
                who, _, text = table[guid].strip().partition('\n') if re.match(r'[^\n\[［]{1,40}\n', table[guid].strip()) else ('', '', table[guid])
                if key == 'zh' and who:
                    turn['who'] = phrase(who)
                turn[key] = phrase(text)
            turns.append(turn)
        row['turns'] = sorted(turns, key=lambda turn: float(turn['at']))


if __name__ == '__main__':
    movies = []
    export = Export(str(RAW))
    for path in sorted((RAW / JUICE / 'collectibles').glob('*.mcollectible')):
        if 'myBinkFile' not in path.read_text('utf-8-sig'):
            continue
        for node in export.doc('collectibles/' + path.name)['children']:
            if 'uid=' in node['header'] and prop(node, 'myBinkFile'):
                key = uid(node).upper()
                name = prop(node, 'myBinkFile').strip('"').lower().replace('\\', '/')
                if not name:
                    continue
                original = SESSIONS['videos'] / 'export/raw_files' / name
                if not original.is_file():
                    raise ValueError(f'Missing native video for {key}: {name}')
                movies.append(dict(uid=key, bink=name, bink_sha256=digest(original)))
    if len({row['uid'] for row in movies}) != len(movies):
        raise ValueError('Duplicate native video UID')
    subtitles(movies, export)
    (OUT / 'video-subtitles.json').write_bytes((json.dumps(
        {row['uid']: row for row in movies}, ensure_ascii=False, indent=1) + '\n').encode())
    print(len(movies), 'movies', sum(len(r['turns']) for r in movies), 'lines')
