"""Run a real-browser acceptance suite against its isolated loopback preview."""
import argparse
import os
from pathlib import Path
import subprocess
from threading import Thread
from .lab import ROOT, server


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--wiki-ui',action='store_true')
    group.add_argument('--threat',action='store_true')
    parser.add_argument('--output')
    args=parser.parse_args()
    if args.threat:
        entry,script,folder='threat','threat.browser.test.cjs','dist/threat-calculator-checks'
    elif args.wiki_ui:
        entry,script,folder='sim','wiki_ui.browser.test.cjs','dist/damage-simulator-wiki-ui-checks'
    else:
        entry,script,folder='lab','browser.test.cjs','dist/damage-simulator-functional-checks'
    out=(ROOT/(args.output or folder)).resolve()
    if not out.is_relative_to((ROOT/'dist').resolve()) or out==(ROOT/'dist').resolve():
        raise ValueError('Use a validation directory inside dist')
    out.mkdir(parents=True,exist_ok=True)
    if args.wiki_ui or args.threat:
        from .wiki_ui import server as wiki_server
        preview=wiki_server(0)
    else:
        preview=server(0)
    with preview as http:
        thread=Thread(target=http.serve_forever,daemon=True)
        thread.start()
        try:
            env=dict(os.environ)
            bundled=Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'
            if not env.get('NODE_PATH') and (bundled/'playwright').is_dir():
                env['NODE_PATH']=str(bundled)
            url=f'http://127.0.0.1:{http.server_port}/{entry}/'
            subprocess.run(['node',str(Path(__file__).with_name(script)),url,str(out)],check=True,env=env)
        finally:
            http.shutdown()
            thread.join()


if __name__=='__main__':
    main()
