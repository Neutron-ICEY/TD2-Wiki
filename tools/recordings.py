"""Read native dialogue and reconstruct a reviewed sequence from matching English WAVs.

No player-specific progress, speech generation or processing of unrelated voice packs.
The encoder returns a candidate in memory and never writes to the asset library.
"""
from array import array
import csv
from hashlib import sha256
from io import StringIO
import re
import subprocess
import sys
import wave

PACKS = 'hunter/localization/packages/'
RATE = 48000
SPLIT = re.compile(r'<split time=\s*"(\d+(?:\.\d+)?)">')
COLOUR = re.compile(r'<color name="[\w-]+">|</color>')


def timeline(text):
    """One track per speaker. Preserve absolute times, even where two tracks overlap."""
    length = float(re.search(r'^\s*length = ([\d.]+),', text, re.M)[1])
    events = []
    for block in text.split('blockType = ')[1:]:
        if 'audioEvent = ' not in block:
            continue
        speaker = re.search(r'elementType = 1,\s+enabled2 = true,\s+loadedingame = true,\s+name = "([^"]+)"', block)
        if not speaker:
            raise ValueError('Unsupported audio track')
        for part in block.split('audioEvent = ')[1:]:
            event = re.match(r'#&([A-F0-9]{32}),', part)
            times = re.search(r'timeEnd = ([\d.]+),\s+timeStart = ([\d.]+),', part)
            if not event or not times or not 0 <= float(times[2]) < float(times[1]) <= length + .0001:
                raise ValueError('Invalid audio event or time range')
            events.append(dict(guid=event[1], speaker=speaker[1], start=float(times[2]), end=float(times[1])))
    if not events or len(events) != text.count('audioEvent = '):
        raise ValueError('Missing voice track')
    return dict(duration=length, events=sorted(events, key=lambda r: (r['start'], r['guid'])))


def resolve(read, sequences, *, missing=frozenset()):
    """Join GUID → OASIS line number → voice identifier. Missing translations stay absent."""
    events = [event for track in sequences for event in track['events']]
    wanted = {event['guid'] for event in events}

    def table(path, index):
        result = {}
        for row in csv.reader(StringIO(read(PACKS + path))):
            if not row or row[0] not in wanted:
                continue
            if row[0] in result:
                raise ValueError('Ambiguous dialogue line: ' + row[0])
            result[row[0]] = row[index]
        return result

    numbers = table('oasisids.txt', 1)
    lengths = table('durations.txt', 1)
    strings = {language: table(package + '/subtitles.locpack', 2)
               for language, package in [('zh', 'simplifiedchinese'), ('en', 'english')]}
    for event in events:
        guid = event['guid']
        if guid in missing and guid not in numbers and guid not in lengths and not any(
                guid in rows for rows in strings.values()):
            event.update(subtitles={})
            continue
        if guid not in numbers or guid not in lengths:
            raise ValueError('Unresolved dialogue event: ' + guid)
        event.update(oasis=int(numbers[guid]), duration=float(lengths[guid]),
                     subtitles={k: v[guid] for k, v in strings.items() if v.get(guid)})


def captions(sequence, language='zh'):
    """A split is the end of the preceding phrase relative to the start of its event."""
    lines = []
    for event in sequence['events']:
        text = event['subtitles'].get(language, '')
        # Some older lines end in an empty phrase with two terminal marks. The
        # second one is the real end only when it agrees with the audio duration.
        end_marks = re.search(SPLIT.pattern + r'\s*(' + SPLIT.pattern + r')\s*$', text)
        if end_marks and float(end_marks[1]) >= float(end_marks[3]) and abs(
                float(end_marks[3]) - event['duration']) <= .02:
            text = text[:end_marks.start()] + end_marks[2]
        if '<split' in SPLIT.sub('', text):
            raise ValueError('Invalid subtitle timing')
        pos, start = 0, 0
        colours = []
        for mark in (*SPLIT.finditer(text), None):
            end = float(mark[1]) if mark else event['duration']
            if mark and not start < end <= event['duration'] + .02:
                raise ValueError('Unexpected subtitle boundary')
            fragment = text[pos:mark.start() if mark else None]
            # Each seekable phrase becomes its own DOM node. Carry open formatting across it.
            phrase = ''.join(colours) + fragment
            for tag in COLOUR.findall(fragment):
                if tag != '</color>':
                    colours.append(tag)
                elif colours:
                    colours.pop()
                else:
                    raise ValueError('Unmatched subtitle colour')
            if COLOUR.sub('', fragment).replace('<br>', '').strip():
                phrase += '</color>' * len(colours)
                lines.append((event['start'] + start, min(event['end'], event['start'] + end), phrase))
            if mark:
                pos, start = mark.end(), end
        if colours:
            raise ValueError('Unmatched subtitle colour')
    if any(start >= end for start, end, _ in lines):
        raise ValueError('Invalid subtitle timing')
    return sorted(lines)


def mix(sequence, files):
    if sys.byteorder != 'little':
        raise ValueError('Little-endian PCM required')
    samples = array('i', [0]) * round(sequence['duration'] * RATE)
    sources = []
    for event in sequence['events']:
        suffix = '_' + str(event['oasis'])
        matches = [f for f in files if f.stem.endswith(suffix)]
        if len(matches) != 1:
            raise ValueError('Missing or ambiguous WAV: ' + suffix)
        path, = matches
        with wave.open(str(path), 'rb') as wav:
            if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (RATE, 1, 2):
                raise ValueError('Expected mono PCM16 at 48 kHz')
            frames = array('h', wav.readframes(wav.getnframes()))
        at = round(event['start'] * RATE)
        if (not frames or abs(len(frames) - event['duration'] * RATE) > 1
                or at + len(frames) > min(len(samples), round(event['end'] * RATE) + 1)
                or not any(frames)):
            raise ValueError('Voice does not match native timing: ' + path.name)
        for i, value in enumerate(frames, at):
            samples[i] += value
        sources.append(dict(guid=event['guid'], file=path.name, sample=at, count=len(frames),
                            pcm_sha256=sha256(frames.tobytes()).hexdigest()))
    peak = max(map(abs, samples))
    if not peak:
        raise ValueError('Silent recording')
    # Leave headroom for Vorbis overshoot without changing relative levels.
    gain = min(1, 26000 / peak)
    pcm = array('h', (round(s * gain) for s in samples)) if gain < 1 else array('h', samples)
    n = len(samples)
    peaks = ''.join(format(round(15 * max(map(abs, samples[i*n//96:(i+1)*n//96]), default=0) / peak), 'x')
                    for i in range(96))
    return pcm.tobytes(), dict(sample_rate=RATE, samples=n, gain=gain, peaks=peaks, sources=sources)


def encode(sequence, files, ffmpeg):
    pcm, info = mix(sequence, files)
    args = [str(ffmpeg), '-v', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0',
            '-map_metadata', '-1', '-bitexact', '-c:a', 'libvorbis', '-b:a', '80k', '-f', 'ogg', 'pipe:1']
    data = subprocess.run(args, input=pcm, stdout=subprocess.PIPE, check=True).stdout
    if not data.startswith(b'OggS') or len(data) > 10 * 1024**2:
        raise ValueError('Invalid or oversized Ogg')
    return data, dict(info, content_sha256=sha256(data).hexdigest(), bytes=len(data))
