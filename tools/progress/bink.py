"""Optional Windows import of verified local English Bink masters, separate from Wiki generation."""
import argparse
import ctypes
from hashlib import file_digest
import json
from pathlib import Path
import re
import struct
import subprocess
import tempfile

import numpy
from PIL import Image

from tools.identity import ROOT

# This adapter uses the frame layout of one 64-bit game decoder. Never load another build with this layout.
LIBRARY_SHA256 = '20a7d824275612c99e72a225a03fcc5cb5369efd3057ecdf6c0a2ccde3763cd9'


def digest(path):
    with path.open('rb') as stream:
        return file_digest(stream, 'sha256').hexdigest()


def decoder(path):
    path = path.resolve(strict=True)
    if ctypes.sizeof(ctypes.c_void_p) != 8 or path.name.lower() != 'bink2w64.dll' or digest(path) != LIBRARY_SHA256:
        raise ValueError('Unverified Bink decoder or architecture')
    return path


RATE = 48000
CENTRE, LEFT, RIGHT, BACK_LEFT, BACK_RIGHT = 0, 1, 2, 3, 4  # Native track ids. 5 is the bass, 48 and up other languages.
NO_SKIP, BGRX = 0x00080000, 3 | 0x80000000
WHITE = 80  # Nits shown as full white. With it the frames equal the stills the game ships for the same videos.


class Bink:
    """The part of the Bink 2 interface a converter needs."""

    def __init__(self, path, library):
        lib = ctypes.WinDLL(str(library))
        p, u, i = ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int32
        for name, result, arguments in (
                ('BinkOpen', p, [ctypes.c_char_p, u]), ('BinkClose', None, [p]), ('BinkDoFrame', i, [p]), ('BinkNextFrame', None, [p]),
                ('BinkSetSoundTrack', None, [u, p]), ('BinkSetVideoOnOff', i, [p, i]), ('BinkCopyToBuffer', i, [p, p, i, u, u, u, u]),
                ('BinkGetFrameBuffersInfo', None, [p, p]), ('BinkOpenTrack', p, [p, u]), ('BinkGetTrackID', u, [p, u]),
                ('BinkGetTrackData', u, [p, p]), ('BinkGetTrackMaxSize', u, [p, u])):
            function = getattr(lib, name)
            function.restype, function.argtypes = result, arguments
        lib.BinkSetSoundTrack(0, None)
        self.lib, self.handle = lib, lib.BinkOpen(str(path).encode(), NO_SKIP)
        if not self.handle:
            raise ValueError('Bink cannot open ' + str(path))
        head = struct.unpack('<16I', ctypes.string_at(self.handle, 64))
        self.width, self.height, self.frames, self.rate, self.tracks = *head[:3], (head[5], head[6]), head[14]
        self.hdr = bool(head[9] & 4)
        self.colour = struct.unpack('<5f', ctypes.string_at(self.handle + 96, 20))  # HDR: scale I, Ct, Cp, offset Ct, Cp

    def __enter__(self):
        return self

    def __exit__(self, *error):
        self.lib.BinkClose(self.handle)

    def play(self):
        for i in range(self.frames):
            self.lib.BinkDoFrame(self.handle)
            yield i
            if i < self.frames - 1:
                self.lib.BinkNextFrame(self.handle)

    def plane(self, index):
        """0 brightness, 1 and 2 colour at half size, 4 the brightness above the range of plane 0."""
        info = ctypes.create_string_buffer(1024)
        self.lib.BinkGetFrameBuffersInfo(self.handle, info)
        current = struct.unpack_from('<I', info, 20)[0]
        pointer, _, pitch = struct.unpack_from('<QII', info, 24 + current * 80 + index * 16)
        half = index in (1, 2)
        shape = (self.height >> half, pitch)
        return numpy.ctypeslib.as_array(ctypes.cast(pointer, ctypes.POINTER(ctypes.c_uint8)), shape)[:, :self.width >> half]


def sound(path, library):
    """English sound: the surround channels mixed down to stereo with the usual weights, peaks kept below clipping."""
    with Bink(path, library) as video:
        lib = video.lib
        lib.BinkSetVideoOnOff(video.handle, 0)
        ids = [lib.BinkGetTrackID(video.handle, k) for k in range(video.tracks)]
        wanted = {ids[k]: lib.BinkOpenTrack(video.handle, k) for k in range(video.tracks) if ids[k] <= BACK_RIGHT}
        buffer = ctypes.create_string_buffer(max(lib.BinkGetTrackMaxSize(video.handle, k) for k in range(video.tracks)) * 4)
        parts = {key: [] for key in wanted}
        for _ in video.play():
            for key, track in wanted.items():
                size = lib.BinkGetTrackData(track, buffer)
                parts[key].append(buffer.raw[:size])
        seconds = video.frames * video.rate[1] / video.rate[0]
    data = {key: numpy.frombuffer(b''.join(value), '<i2').astype(float) for key, value in parts.items()}
    length = {len(value) for value in data.values()}
    if len(length) != 1 or abs(length.pop() / RATE - seconds) > .05:
        raise ValueError(f'{path.name}: sound and picture differ in length')
    side = [data[front] + .7071 * (data.get(CENTRE, 0) + data.get(back, 0)) for front, back in ((LEFT, BACK_LEFT), (RIGHT, BACK_RIGHT))]
    mix = numpy.stack(side, 1)
    peak = abs(mix).max()
    return (mix * min(1, 32000 / peak)).round().astype('<i2').tobytes()


def cube(colour, path):
    """Colour table from the HDR planes (ICtCp, PQ) to display values. Red, green and blue of the table carry Cp, I and Ct."""
    size = 64
    axis = numpy.linspace(0, 1, size)
    ct, intensity, cp = (part.ravel() for part in numpy.meshgrid(axis, axis, axis, indexing='ij'))
    scale_i, scale_ct, scale_cp, offset_ct, offset_cp = colour
    signal = numpy.stack([intensity * 2 * scale_i, ct * scale_ct + offset_ct, cp * scale_cp + offset_cp], -1) @ numpy.array(
        [[1, .008609, .111029625], [1, -.008609, -.111029625], [1, .56003134, -.32062717]]).T
    m1, m2, c1, c2, c3 = 2610 / 16384, 2523 / 32, 3424 / 4096, 2413 / 128, 2392 / 128
    power = numpy.clip(signal, 0, 1) ** (1 / m2)
    cones = 10000 * (numpy.maximum(power - c1, 0) / (c2 - c3 * power)) ** (1 / m1)
    light = numpy.maximum(cones @ numpy.array(
        [[3.4366066943, -2.5064521187, .0698454243], [-.7913295556, 1.9836004518, -.1922708962], [-.0259498997, -.0989137147, 1.1248636144]]).T, 0) / WHITE
    light = numpy.where(light < .5, light, .5 + .5 * (1 - numpy.exp(-(light - .5) / .5)))  # Highlights roll off instead of clipping.
    shown = numpy.where(light <= .0031308, 12.92 * light, 1.055 * light ** (1 / 2.4) - .055)
    path.write_text(f'LUT_3D_SIZE {size}\n' + '\n'.join('%.6f %.6f %.6f' % tuple(row) for row in shown) + '\n', 'ascii')


def convert(source, target, row, library):
    height = 720
    pcm = sound(source, library)
    with Bink(source, library) as video, tempfile.TemporaryDirectory(dir=target.parent) as folder:
        if video.hdr and (video.height != 2160 or video.width != 3840):
            raise ValueError('Unexpected HDR dimensions')
        width, step = height * 16 // 9, video.height // height
        Path(folder, 'sound.raw').write_bytes(pcm)
        if video.hdr:
            cube(video.colour, Path(folder, 'colour.cube'))
            shape, pixels, filters = (width, height), 'gbrp16le', 'lut3d=colour.cube,'
        else:
            shape, pixels, filters = (video.width, video.height), 'bgr0', f'scale={width}:{height}:flags=lanczos,' if video.height != height else ''
        with subprocess.Popen(
            ['ffmpeg', '-nostdin', '-v', 'error', '-n', '-f', 'rawvideo', '-pix_fmt', pixels, '-s', '%dx%d' % shape, '-r', '%d/%d' % video.rate, '-i', 'pipe:0',
             '-f', 's16le', '-ar', str(RATE), '-ac', '2', '-i', 'sound.raw',
             '-vf', filters + 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd,format=yuv420p',
             '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-maxrate', '3M', '-bufsize', '6M', '-g', '60', '-threads', '4', '-profile:v', 'high',
             '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
             '-c:a', 'aac', '-b:a', '128k', '-map_metadata', '-1', '-fflags', '+bitexact', '-movflags', '+faststart', str(target.resolve())],
            stdin=subprocess.PIPE, cwd=folder) as process:
            buffer = ctypes.create_string_buffer(video.width * video.height * 4)
            for _ in video.play():
                if video.hdr:
                    bright = [video.plane(0), video.plane(4)]
                    rows = sum(plane[k::step].astype('u2') for plane in bright for k in range(step))
                    total = sum(rows[:, k::step] for k in range(step))
                    process.stdin.write((total * (65535 / (510 * step * step))).astype('<u2').tobytes())
                    for index in (1, 2):  # Colour planes follow in the order green, blue, red: I, Ct, Cp.
                        plane = Image.fromarray(video.plane(index)).convert('F').resize(shape, Image.BICUBIC)
                        process.stdin.write(numpy.clip(numpy.asarray(plane) * 257, 0, 65535).astype('<u2').tobytes())
                else:
                    video.lib.BinkCopyToBuffer(video.handle, buffer, video.width * 4, video.height, 0, 0, BGRX)
                    process.stdin.write(memoryview(buffer))
            process.stdin.close()
            if process.wait():
                raise ValueError('FFmpeg failed on ' + row['name'])
        row.update(width=width, height=height, frames=video.frames, duration=str(round(video.frames * video.rate[1] / video.rate[0], 3)),
                   native=f'{video.width}×{video.height}' + (' HDR' if video.hdr else ''))
    return dict(row, bytes=target.stat().st_size, content_sha256=digest(target))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('library', type=Path)
    parser.add_argument('raw', type=Path, help='Verified raw_files directory from the video export')
    parser.add_argument('output', type=Path)
    parser.add_argument('--manifest', type=Path, default=ROOT / 'data/progress/videos.json')
    parser.add_argument('--uid', action='append', help='Limit conversion to the given native identities')
    args = parser.parse_args()
    library = decoder(args.library)
    source = args.raw.resolve(strict=True)
    output = args.output.resolve()
    if output.is_relative_to(source) or (output.is_relative_to(ROOT) and not output.is_relative_to(ROOT / 'dist')):
        raise ValueError('Select a new review directory away from source files')
    clips = json.loads(args.manifest.read_bytes())
    if args.uid:
        clips = {uid: clips[uid] for uid in args.uid}
    names = {row['uid']: row['name'] for group in json.loads((ROOT / 'data/progress/collections.json').read_bytes())
             for section in group['groups'] for subset in section['subsets'] for row in subset['rows']}
    jobs = {}
    for uid, clip in clips.items():
        path = (source / clip['bink']).resolve(strict=True)
        if not path.is_relative_to(source) or path.suffix != '.bk2' or digest(path) != clip['bink_sha256']:
            raise ValueError('Unverified Bink source: ' + uid)
        if (clip['uid'] != uid or not re.fullmatch(r'TD2-FoundFootage-[a-zA-Z0-9-]+\.webm', clip['file'])
                or clip['file'].lower() in jobs):
            raise ValueError('Invalid video identity: ' + uid)
        row = dict(uid=uid, name=names[uid], bink=clip['bink'], file=Path(clip['file']).with_suffix('.mp4').name)
        jobs[clip['file'].lower()] = path, row
    output.mkdir(exist_ok=False, parents=True)
    results = {}
    for path, row in jobs.values():
        print(row['name'], flush=True)
        results[row['uid']] = convert(path, output / row['file'], row, library)
    (output / 'manifest.json').write_bytes((json.dumps(results, ensure_ascii=False, indent=2) + '\n').encode())


if __name__ == '__main__':
    main()
