"""Make capped WebM review copies and compare matching frames against local English masters."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from threading import Lock

from tools.identity import ROOT
from .bink import decoder, digest, sound
from .projection import vp9_limit

DECODE = Lock()

LIMIT = 9_961_472  # 9.5 MiB


def inspect(path):
    fields = 'stream=codec_name,duration,nb_frames,width,height,r_frame_rate,sample_rate,channels,pix_fmt:format=duration'
    return json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', fields, '-of', 'json', path]))


def ffmpeg(*args, cwd=None, pcm=None):
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', *args], cwd=cwd, check=True, input=pcm)


def transcode(source, folder, row, native, library, qmax):
    name = row['file']
    src, dst = source / name, folder / Path(name).with_suffix('.webm')
    # Decode each track before copying its bytes. Reusing a previously encoded stereo mix can carry a channel error.
    with DECODE:
        pcm = sound(native, library)
    pcm_digest = sha256(pcm).hexdigest()
    info = inspect(src)
    video, audio = info['streams']
    # Some masters express 30 fps as the ratio between a frame count and a millisecond duration.
    if (abs(Fraction(video['r_frame_rate']) - 30) > .001 or int(video['nb_frames']) != row['frames']
            or abs(float(video['duration']) - row['frames'] / 30) > .001 or audio['channels'] != 2):
        raise ValueError(f'Unexpected tracks: {name}')
    seconds = row['frames'] / 30
    audit = folder / 'audit'
    # Reserve space for cues and packets. Keep a keyframe within two seconds for seeking.
    rate = int((LIMIT * .986 * 8 / seconds - 112000 - 6400) / 1000)
    for _ in range(4):
        args = ['-i', src, '-map', '0:v:0', '-c:v', 'libvpx-vp9', '-row-mt', '1', '-threads', '6',
                '-tile-columns', '1', '-g', '60', '-r', '30', '-pix_fmt', 'yuv420p', '-b:v', f'{rate}k',
                '-passlogfile', audit / src.stem, '-deadline', 'good', '-lag-in-frames', '25']
        if qmax is not None:
            # Preserve brief static/glitch effects that temporal filtering can erase between clean shots.
            args.extend(['-auto-alt-ref', '0', '-qcomp', '1.0', '-qmax', str(qmax)])
        ffmpeg(*args, '-cpu-used', '4', '-pass', '1', '-an', '-f', 'null', '-')
        audio_input = ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0']
        ffmpeg(*args[:2], *audio_input, *args[2:], '-cpu-used', '1', '-pass', '2', '-map', '1:a:0',
               '-map_metadata', '-1', '-fflags', '+bitexact',
               '-c:a', 'libopus', '-b:a', '112k', '-vbr', 'constrained', '-ar', '48000',
               '-metadata:s:a:0', 'language=eng', '-cues_to_front', '1', dst, pcm=pcm)
        size = dst.stat().st_size
        if size <= LIMIT:
            break
        rate = int(rate * (LIMIT * .975 / size))
    else:
        raise ValueError(f'{name} still exceeds the upload budget')
    result = inspect(dst)
    picture, stream = result['streams']
    if (picture['codec_name'] != 'vp9' or stream['codec_name'] != 'opus' or stream['channels'] != 2
            or any(picture[k] != video[k] for k in ('width', 'height', 'pix_fmt')) or picture['r_frame_rate'] != '30/1'
            or abs(float(result['format']['duration']) - seconds) > .05):
        raise ValueError(f'Invalid encode: {dst}')
    report = src.stem + '.vmaf.json'
    # WebM uses millisecond timecodes. Align the two streams by decoded frame number.
    ffmpeg('-i', dst, '-i', src, '-filter_complex',
           '[0:v]settb=AVTB,setpts=N/30/TB[test];[1:v]settb=AVTB,setpts=N/30/TB[original];'
           f'[test][original]libvmaf=n_threads=4:log_fmt=json:log_path={report}',
           '-an', '-f', 'null', '-', cwd=audit)
    quality = json.loads((audit / report).read_bytes())
    if len(quality['frames']) != row['frames']:
        raise ValueError(f'Missing frames: {name}')
    middle = [r for r in quality['frames'] if .15 < r['frameNum'] / row['frames'] < .85]
    frame = min(middle, key=lambda r: r['metrics']['vmaf'])['frameNum']
    for tag, path in [('original', src), ('webm', dst)]:
        ffmpeg('-i', path, '-vf', f'select=eq(n\\,{frame})', '-frames:v', '1', audit / f'{src.stem}-{tag}.png')
    data = dict(uid=row['uid'], name=row['name'], file=dst.name, original=name,
                original_sha256=row['content_sha256'], original_bytes=src.stat().st_size,
                content_sha256=sha256(dst.read_bytes()).hexdigest(), bytes=size, duration=result['format']['duration'],
                english_pcm_sha256=pcm_digest, frames=row['frames'], sample_frame=frame, vmaf=quality['pooled_metrics']['vmaf'])
    if qmax is not None:
        data['vp9_qmax'] = qmax
    print(name, size, data['vmaf']['mean'], flush=True)
    (audit / (src.stem + '.json')).write_bytes(json.dumps(data, ensure_ascii=False, indent=2).encode())
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('masters', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--raw', type=Path, required=True, help='Verified Bink raw_files directory')
    parser.add_argument('--library', type=Path, required=True, help='Verified native Bink decoder')
    parser.add_argument('--clips', type=Path, default=ROOT / 'data/progress/videos.json')
    parser.add_argument('--uid', action='append')
    args = parser.parse_args()
    records = json.loads(args.manifest.read_text('utf8'))
    if args.uid:
        records = {uid: records[uid] for uid in args.uid}
    clips = json.loads(args.clips.read_bytes())
    library = decoder(args.library)
    folder, source, raw = args.output.resolve(), args.masters.resolve(strict=True), args.raw.resolve(strict=True)
    if (folder.is_relative_to(source) or folder.is_relative_to(raw)
            or folder.is_relative_to(ROOT) and not folder.is_relative_to(ROOT / 'dist')):
        raise ValueError('Select a new review directory away from source files')
    jobs = []
    for uid, row in records.items():
        clip = clips[uid]
        native = (raw / clip['bink']).resolve(strict=True)
        if not native.is_relative_to(raw) or native.suffix != '.bk2' or digest(native) != clip['bink_sha256']:
            raise ValueError('Unverified Bink source: ' + uid)
        name = row['file']
        if (uid != row['uid'] or uid != clip['uid'] or row['bink'] != clip['bink']
                or not re.fullmatch(r'TD2-FoundFootage-[a-zA-Z0-9-]+\.mp4', name)
                or Path(name).with_suffix('.webm').name != clip['file']
                or not (source / name).resolve().is_relative_to(source) or digest(source / name) != row['content_sha256']):
            raise ValueError('Unverified master: ' + name)
        jobs.append((source, folder, row, native, library, vp9_limit(clip)))
    if len({r['file'].casefold() for r in records.values()}) != len(records):
        raise ValueError('Duplicate master file')
    folder.mkdir(parents=True, exist_ok=False)
    (folder / 'audit').mkdir()
    with ThreadPoolExecutor(2) as pool:
        rows = list(pool.map(lambda job: transcode(*job), jobs))
    (folder / 'results.json').write_bytes(json.dumps(rows, ensure_ascii=False, indent=2).encode())


if __name__ == '__main__':
    main()
