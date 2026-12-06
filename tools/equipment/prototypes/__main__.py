"""Generate or compare the maintained Prototype equipment relations."""
import argparse
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from .catalog import RECORDS, ROOT, collect, encode, review
from .values import verify_client


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['generate','check','review'])
    parser.add_argument('--directory',type=Path)
    parser.add_argument('--client',type=Path,help='Verify the installed executable and the reviewed code windows')
    args = parser.parse_args()
    if args.client:
        verify_client(ROOT,args.client)
    if args.action=='review':
        if not args.directory or not (ROOT/args.directory).resolve().is_relative_to(ROOT/'dist'):
            parser.error('Specify a new directory below dist/ for review')
        result = review(ROOT,ROOT/args.directory)
        print(len(result['fields']),'changed fields')
        return
    if args.directory:
        parser.error('--directory belongs to review')
    data = collect(ROOT)
    blob = encode(data)
    path = ROOT/RECORDS
    if args.action=='check':
        if path.read_bytes()!=blob:
            raise SystemExit('Prototype catalog differs from current resources')
    elif not path.exists() or path.read_bytes()!=blob:
        with NamedTemporaryFile(dir=path.parent,delete=False) as out:
            temp = Path(out.name)
            out.write(blob)
        try:
            os.replace(temp,path)
        finally:
            temp.unlink(missing_ok=True)
    print(f"{data['build']} {data['generation']}: {len(data['items'])} models, {len(data['augments'])} augments, {len(data['layouts'])} schematics")


if __name__=='__main__':
    main()
