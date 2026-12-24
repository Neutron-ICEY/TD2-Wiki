"""Serve a reviewed, static homepage build on loopback with media seeking support."""
import argparse
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from threading import Thread
import subprocess

from tools.identity import ROOT


def checked_directory(directory):
    folder = directory.resolve(strict=True)
    if not folder.is_relative_to((ROOT / 'dist').resolve()) or folder == (ROOT / 'dist').resolve():
        raise ValueError('Select one static preview under dist')
    for name in ('index.html', 'map.html', 'progress-index.html', 'season-current.html'):
        if not (folder / name).is_file():
            raise ValueError('Missing homepage preview file: ' + name)
    for path in folder.rglob('*'):
        if path.is_symlink() or path.is_junction() or path.name.startswith('.') or not path.resolve().is_relative_to(folder):
            raise ValueError('Unexpected file or link: ' + str(path))
        if path.is_file() and path.suffix.lower() not in (
                '.html', '.js', '.css', '.png', '.jpg', '.jpeg', '.webp', '.ogg', '.webm', '.otf', '.ttf', '.woff2'):
            raise ValueError('Unexpected preview file: ' + str(path))
    return folder


class Part:
    """The requested bytes of an open file, read piece by piece."""

    def __init__(self, file, start, length):
        self.file, self.left = file, length
        file.seek(start)

    def read(self, size):
        data = self.file.read(min(size, self.left))
        self.left -= len(data)
        return data

    def close(self):
        self.file.close()


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'  # Reuses connections. Many pages at once would otherwise use up the local ports.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.webm': 'video/webm', '.ogg': 'audio/ogg'}

    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            # A client can close an idle keep-alive socket while the next request is being read.
            self.close_connection = True

    def list_directory(self, path):
        return self.send_error(404)

    def send_head(self):
        path = self.translate_path(self.path)
        if not Path(path).resolve().is_relative_to(Path(self.directory)):
            return self.send_error(404)
        match = re.fullmatch(r'bytes=([0-9]{0,18})-([0-9]{0,18})', self.headers.get('Range', '').strip())
        if not match or not (match[1] or match[2]) or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        start = int(match[1]) if match[1] else max(size - int(match[2]), 0)  # bytes=-500 asks for the last 500 bytes.
        end = min(int(match[2]), size - 1) if match[1] and match[2] else size - 1
        if start > end:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(end - start + 1))
        self.end_headers()
        return Part(open(path, 'rb'), start, end - start + 1)

    def copyfile(self, source, output):
        try:
            super().copyfile(source, output)
        except ConnectionError:  # Browsers drop a request when the reader seeks or closes a video.
            self.close_connection = True

    def end_headers(self):
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128


def serve(directory, port=8767, checks=()):
    directory = checked_directory(directory)
    handler = partial(Handler, directory=str(directory))
    with Server(('127.0.0.1', port), handler) as server:
        url = f'http://127.0.0.1:{server.server_port}'
        print(url + '/index.html', flush=True)
        if not checks:
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
            return 0
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            failed = False
            for check in checks:
                result = subprocess.run(['node', f'tests/{check}.browser.cjs', url], cwd=ROOT)
                failed |= result.returncode != 0
            return int(failed)
        finally:
            server.shutdown()
            thread.join()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--port', type=int, default=8767)
    parser.add_argument('--check', nargs='+', choices=('map', 'progress', 'topic-skin', 'topic-integration'))
    args = parser.parse_args()
    raise SystemExit(serve(args.directory, args.port, args.check))
