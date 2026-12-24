"""Rebuild English clips or reuse registered audio and independently parse native cue times."""
from concurrent.futures import ProcessPoolExecutor
import csv
from hashlib import sha256
from io import StringIO
import json
import os
import re
import subprocess
import wave

from .paths import FORMAL, OUT, RAW, SESSIONS

import numpy
from tools import recordings
from tools.season_topic.native import JUICE, Export, prop, uid


FOLDER = 'assets/recordings'
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
RATE, VOICE, PACKS = recordings.RATE, 'hunter/voice/pc/english(us)', 'hunter/localization/packages/'
TRACK = re.compile(r'elementType = 1,\s+(?:\w+ = [^\n]*,\s+)*?name = "([^"]*)"')
FADE = RATE // 100   # A voice stopped by its slot fades over the last 10 ms.
TAIL = 1.5           # Silence kept after the last word. Some native timelines run on for up to a minute.


def timeline(text):
    """Every voice block of every track. recordings.timeline reads the layout of the current season only."""
    events = []
    for block in text.split('blockType = ')[1:]:
        if 'audioEvent = ' not in block:
            continue
        speaker = TRACK.search(block)[1]
        for part in block.split('audioEvent = ')[1:]:
            end, start = (float(re.search(rf'\b{key} = ([\w.+-]+),', part)[1]) for key in ('timeEnd', 'timeStart'))
            events.append(dict(guid=re.match(r'#&([A-F0-9]{32}),', part)[1], speaker=speaker, start=max(start, 0), end=end,
                               stops='stoponexit = true' in part))
    return dict(duration=float(re.search(r'^\s*length = ([\d.]+),', text, re.M)[1]),
                events=sorted(events, key=lambda e: (e['start'], e['guid'])))


def voice_path(event):
    key = event.get('voice_session', 'audio')
    return (SESSIONS[key] / 'export/sounds' / event['wem']).with_suffix('.wav')


def supplements(voices):
    """The installed Wwise index does not always list later scouts. Require an exact English OASIS match."""
    found = {}
    for key, directory in sorted(SESSIONS.items()):
        if not key.startswith('audio_'):
            continue
        base = directory / 'export/sounds'
        for path in sorted((base / VOICE).rglob('*.wav')):
            match = re.search(r'_(\d+)$', path.stem)
            if not match or not path.resolve().is_relative_to(base.resolve()):
                raise ValueError('Invalid supplemental voice: ' + path.name)
            number = int(match[1])
            name = path.relative_to(base).with_suffix('.wem').as_posix()
            if number in voices:
                if voices[number] != name:
                    raise ValueError(f'Ambiguous English OASIS ID: {number}')
                previous = voice_path(dict(voice_session=found.get(number, 'audio'), wem=name))
                if previous.is_file():
                    if previous.read_bytes() != path.read_bytes():
                        raise ValueError(f'Conflicting English voice: {number}')
                    continue
            voices[number] = name
            found[number] = key
    return found


def sources(export):
    """Every collectible with a timeline, joined to its lines, subtitles and voice files."""
    clips = []
    for path in sorted((RAW / JUICE / 'collectibles').glob('*.mcollectible')):
        for node in export.doc('collectibles/' + path.name)['children']:
            sequence = (prop(node, 'myAudioLogSequence') or '').strip('"').lower() if 'uid=' in node['header'] else ''
            if sequence and (RAW / (sequence + '.decompiled')).is_file():
                clips.append(dict(uid=uid(node).upper(), stem=path.stem, sequence=sequence + '.decompiled', node=node,
                                  **timeline(export.read(sequence + '.decompiled'))))
    wanted = {e['guid'] for c in clips for e in c['events']}

    def table(path, column):
        return {r[0]: r[column] for r in csv.reader(StringIO(export.read(PACKS + path))) if r and r[0] in wanted}

    numbers, lengths = table('oasisids.txt', 1), table('durations.txt', 1)
    strings = {key: table(name + '/subtitles.locpack', 2) for key, name in (('zh', 'simplifiedchinese'), ('en', 'english'))}
    voices = {}
    for path in (RAW / VOICE).rglob('wwise.dat'):
        folder = path.parent.relative_to(RAW / VOICE).as_posix()
        for file, number in re.findall(r'([\w-]+_(\d+)\.wem)', path.read_bytes().decode('utf-16le', 'ignore'), re.I | re.A):
            voices[int(number)] = '/'.join(p for p in (VOICE, folder, file.lower()) if p != '.')
    extra = supplements(voices)
    for clip in clips:
        for event in clip['events']:
            guid = event['guid']
            if guid in numbers:
                number = int(numbers[guid])
                event.update(oasis=number, wem=voices.get(number), duration=float(lengths[guid]))
                if number in extra:
                    event['voice_session'] = extra[number]
            event['subtitles'] = {k: v[guid] for k, v in strings.items() if v.get(guid)}
    return clips


def voice(path):
    """Mono samples at 48 kHz. Crowd lines are stereo, a few lines have a lower rate."""
    with wave.open(str(path), 'rb') as wav:
        rate, channels = wav.getframerate(), wav.getnchannels()
        data = wav.readframes(wav.getnframes())
    if rate != RATE:
        data = subprocess.run([str(FFMPEG), '-v', 'error', '-i', str(path), '-ar', str(RATE), '-f', 's16le', 'pipe:1'],
                              stdout=subprocess.PIPE, check=True).stdout
    return numpy.frombuffer(data, '<i2').astype(float).reshape(-1, channels).mean(1), rate


def native_digest(clip):
    """Track changes to voice content even when the path, Oasis ID and subtitles stay the same."""
    digest = sha256((RAW / clip['sequence']).read_bytes())
    for event in clip['events']:
        if event.get('wem'):
            path = voice_path(event)
            digest.update(sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def build(clip):
    """One file at the native positions, encoded with the settings of tools.recordings."""
    events = [e for e in clip['events'] if e.get('wem')]
    lines, last = [], 0
    for event in events:
        frames, rate = voice(voice_path(event))
        if abs(len(frames) - event['duration'] * RATE) > (1 if rate == RATE else RATE / rate + 1):
            raise ValueError(f'{clip["stem"]}: voice {event["oasis"]} does not match its native length')
        slot = round((event['end'] - event['start']) * RATE)
        if event['stops'] and len(frames) > slot + 24:
            frames = frames[:slot].copy()
            frames[-FADE:] *= numpy.linspace(1, 0, FADE)
        at = round(event['start'] * RATE)
        lines.append((at, frames))
        last = max(last, at + len(frames))
    total = max(last, min(round(clip['duration'] * RATE), last + round(TAIL * RATE)))
    samples = numpy.zeros(total)
    for at, frames in lines:
        samples[at:at + len(frames)] += frames
    peak = abs(samples).max()
    pcm = (samples * min(1, 26000 / peak)).round().astype('<i2').tobytes()
    data = subprocess.run(
        [str(FFMPEG), '-v', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0', '-map_metadata', '-1',
         '-bitexact', '-c:a', 'libvorbis', '-b:a', '80k', '-f', 'ogg', 'pipe:1'], input=pcm, stdout=subprocess.PIPE, check=True).stdout
    path = OUT / FOLDER / clip['file']
    path.write_bytes(data)
    return dict(duration=str(round(total / RATE, 3)), voice=loudness(path), content_sha256=sha256(data).hexdigest(), bytes=len(data))


def filename(stem):
    """comms_aaron_keener_1 → TD2-Comms-AaronKeener01-enUS.ogg"""
    words = [w for w in re.split(r'[^a-z0-9]+', stem.lower()) if w]
    words = words[1:] if words[0] == 'comms' else words
    words = [w.zfill(2) if w.isdigit() and i else w[:1].upper() + w[1:] for i, w in enumerate(words)]
    return 'TD2-Comms-' + ''.join(words) + '-enUS.ogg'


METER_RATE, STEPS = 12000, 15  # Loudness values per second, enough for a meter that follows single syllables.
SPEAKERS = 'ui/speakerdata.juice'


def localized(export, prop, node, field):
    """Both languages of a label. Some records write the identity of the text in lower case."""
    match = re.search(r'enabled = true.*?guid = #([0-9A-Fa-f]{32})', prop(node, field) or '')
    return match and {key: export.text(match[1].upper(), key) for key in ('zh', 'en')}


def loudness(path):
    """One hex digit per step: RMS from -40 dBFS (0) to -10 dBFS (f), the range the game's own meter reads."""
    import numpy
    raw = subprocess.run([str(FFMPEG), '-v', 'error', '-i', str(path), '-f', 's16le', '-ac', '1', '-ar', str(METER_RATE), 'pipe:1'],
                         stdout=subprocess.PIPE, check=True).stdout
    samples = numpy.frombuffer(raw, '<i2').astype(float) / 32768
    size = METER_RATE // STEPS
    samples = numpy.pad(samples, (0, -len(samples) % size)).reshape(-1, size)
    level = 20 * numpy.log10(numpy.sqrt((samples ** 2).mean(1)) + 1e-9)
    return ''.join(format(int(v), 'x') for v in numpy.clip((level + 40) / 2, 0, 15).round())


def phrase(text):
    text = text.strip().replace('\r\n', '\n').replace('\r', '\n').replace('\n', '<br>')
    text = re.sub(r'<color name="[^"]*">', '<span class="sd-emphasis">', text).replace('</color>', '</span>')
    if re.search(r'[<>{}|]', re.sub(r'<span class="sd-emphasis">|</span>|<br>', '', text)):
        raise ValueError(f'Unsupported subtitle markup: {text}')
    text = text.replace('[', '&#91;').replace(']', '&#93;')
    return re.sub(r'&#91;.*?&#93;|［.*?］', r'<span class="sd-aside">\g<0></span>', text)


def captions(clip, language):
    """Native phrase times. Marks that no reader accepts leave the line as one phrase."""
    for event in clip['events']:
        for key, text in event['subtitles'].items():
            text = re.sub(r'<split time=\s+"', '<split time="', text)
            end = re.search(r'<split time="([\d.]+)">\s*(<split time="([\d.]+)">\s*)$', text)
            if end and float(end[1]) >= float(end[3]) and abs(float(end[3]) - event['duration']) <= .02:
                text = text[:end.start()] + end[2]
            event['subtitles'][key] = text
    try:
        rows = recordings.captions(clip, language)
    except ValueError:
        if clip['stem'] != 'descent_collectible_26':
            raise
        WHOLE.append(clip['stem'])
        texts = [(e, re.sub('<split[^>]*>', '', e['subtitles'].get(language, ''))) for e in clip['events']]
        rows = [(e['start'], e['end'], text) for e, text in texts if text.strip()]
    return [(a, b, text.replace('[', '&#91;').replace(']', '&#93;')) for a, b, text in rows]


WHOLE = []


def turns(clip, speakers):
    rows = []
    for event in clip['events']:
        event.setdefault('duration', event['end'] - event['start'])
        row = dict(who=speakers.get(event['speaker'].lower()))
        for language in ('zh', 'en'):
            pieces = [dict(at=str(round(at, 9)), stop=str(round(stop, 9)), text=phrase(text))
                      for at, stop, text in captions(dict(clip, events=[event]), language)]
            if pieces:
                row[language] = pieces
        if len(row) > 1:
            rows.append(row)
    return rows


def main():
    export = Export(str(RAW))
    speakers = {}
    for node in export.doc(SPEAKERS)['children'][0]['children']:
        role = prop(node, 'myOasisName')
        if role:
            label = localized(export, prop, node, 'myUIName')
            speakers[role.strip('"').lower()] = label and label['zh']
    registry = json.loads((FORMAL / 'publishing/registry.json').read_text('utf8'))['entries']
    formal = {r['native_recording']['uid']: r for r in registry if r.get('native_recording', {}).get('language') == 'en'}
    clips, missing, fresh = [], {}, []
    (OUT / FOLDER).mkdir(exist_ok=True, parents=True)
    for clip in sources(export):
        key = clip['uid']
        title = localized(export, prop, clip.pop('node'), 'myHeaderText')
        absent = [e for e in clip['events'] if not e.get('wem')]
        if absent or not clip['events']:
            missing[key] = dict(stem=clip['stem'], sequence=clip['sequence'], missing=absent)
        if key not in formal and not any(e.get('wem') for e in clip['events']):
            continue
        clip['title_en'] = title and title['en']
        clip['file'] = filename(clip['stem'])
        if key not in formal:
            fresh.append(clip)
        clips.append(clip)
    if len({c['file'].lower() for c in fresh}) != len(fresh):
        raise ValueError('Two recordings share a file name')
    with ProcessPoolExecutor(6) as pool:
        made = dict(zip((c['uid'] for c in fresh), pool.map(build, fresh, chunksize=4)))
    rows = {}
    for clip in clips:
        key = clip['uid']
        if key in made:
            filename_ = clip['file']
            info = made[key]
        else:
            source = formal[key]
            path = FORMAL / source['source']
            digest = sha256(path.read_bytes()).hexdigest()
            if digest != source['content_sha256'] or source['native_recording']['sequence'].lower() != clip['sequence'].lower():
                raise ValueError(f'Audio identity mismatch: {key}')
            filename_ = path.name
            probe = subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'stream=duration',
                                             '-of', 'default=nw=1:nk=1', path])
            info = dict(duration=str(round(float(probe), 3)), voice=loudness(path), content_sha256=digest, bytes=path.stat().st_size)
        rows[key] = dict(stem=clip['stem'], sequence=clip['sequence'], file=filename_, title_en=clip['title_en'],
                         native_sha256=native_digest(clip), **info,
                         lines=[[e['oasis'], e['wem'].rsplit('/', 1)[1]] for e in clip['events'] if e.get('wem')],
                         turns=turns(clip, speakers))
    for name, data in [('recordings', rows), ('missing-audio', missing)]:
        (OUT / (name + '.json')).write_bytes((json.dumps(data, ensure_ascii=False, indent=1) + '\n').encode())
    print(len(rows), 'recordings, rebuilt', len(made), 'incomplete timelines', len(missing), 'whole lines', sorted(set(WHOLE)))


if __name__ == '__main__':
    main()
