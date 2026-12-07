"""Build and serve only the offline Functional Lab on loopback."""
import argparse
import errno
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import shutil
from tempfile import NamedTemporaryFile
from urllib.parse import unquote, urlsplit
import webbrowser

from .__main__ import ROOT, OUTPUT
from .combat_catalog import COMBAT
from .prototype_view import VIEW

DEST=ROOT/'dist/damage-simulator-functional-lab'
UI=('index.html','lab.css','app.mjs','dom.mjs','results.mjs','build-form.mjs','scene-form.mjs')


def assets():
    files={p.name:p for p in (ROOT/'simulator').glob('*.mjs')}
    files.update({'lab/'+name:ROOT/'simulator/lab'/name for name in UI})
    files.update({'data/projection.json':OUTPUT,'data/combat.json':COMBAT,'data/scope.json':ROOT/'docs/damage-simulator/scope.json'})
    files['data/prototypes.json'] = VIEW
    return files


def build():
    files=assets()
    if any(not p.is_file() or p.is_symlink() or p.is_junction() for p in files.values()):
        raise ValueError('Required local lab input missing or linked')
    if DEST.resolve()!=ROOT.resolve()/'dist'/DEST.name:
        raise ValueError('Lab destination leaves the expected project directory')
    for path in [DEST,*DEST.rglob('*')]:
        if path.is_symlink() or path.is_junction():
            raise ValueError('Unexpected linked entry in lab output')
    for name,src in files.items():
        target=DEST/name
        target.parent.mkdir(parents=True,exist_ok=True)
        if target.exists() and target.read_bytes()==src.read_bytes():
            continue
        with NamedTemporaryFile(dir=target.parent,delete=False) as handle:
            tmp=Path(handle.name)
        try:
            shutil.copyfile(src,tmp)
            os.replace(tmp,target)
        finally:
            tmp.unlink(missing_ok=True)
    return frozenset(files)


class StaticLab(SimpleHTTPRequestHandler):
    def __init__(self,*args,allowed,**kwargs):
        self.allowed=allowed
        super().__init__(*args,directory=str(DEST),**kwargs)

    def send_head(self):
        name=unquote(urlsplit(self.path).path)
        if name in ('/','/lab','/lab/'):
            if name!='/lab/':
                self.send_response(302)
                self.send_header('Location','/lab/')
                self.end_headers()
                return None
            name='/lab/index.html'
        if name.removeprefix('/') not in self.allowed:
            self.send_error(404)
            return None
        self.path=name
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control','no-cache')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; worker-src 'self'; "
                         "connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'")
        super().end_headers()

    def guess_type(self,path):
        if path.endswith('.mjs'):
            return 'text/javascript'
        return super().guess_type(path)

    def log_message(self,format,*args):
        pass


def server(port=8767):
    allowed=build()
    handler=functools.partial(StaticLab,allowed=allowed)
    for candidate in ([0] if port==0 else range(port,min(65536,port+32))):
        try:
            return ThreadingHTTPServer(('127.0.0.1',candidate),handler)
        except OSError as exc:
            # An exclusive listener on Windows can report WSAEACCES on a reused port.
            if not port or (exc.errno != errno.EADDRINUSE and
                            getattr(exc, 'winerror', None) not in (10013, 10048)):
                raise
    raise OSError('No available loopback port in the requested range')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=('build','serve'),default='serve',nargs='?')
    parser.add_argument('--port',type=int,default=8767)
    parser.add_argument('--open',action='store_true',help='Open in the default browser')
    args=parser.parse_args()
    if args.action=='build':
        print(f'{len(build())} files → {DEST}')
        return
    with server(args.port) as http:
        url=f'http://127.0.0.1:{http.server_port}/lab/'
        print(f'Functional Lab  {url}  (Ctrl+C to stop)',flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__=='__main__':
    main()
