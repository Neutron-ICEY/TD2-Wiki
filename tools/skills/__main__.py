"""Native review, acceptance, registered generation and local skill page preview."""
import argparse
import json
from pathlib import Path
from .catalog import ROOT, review
from .maintenance import accept
from .preview import build
from .projection import generate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=('review','accept','generate','check','preview'))
    parser.add_argument('--directory',type=Path,help='Review or preview directory under dist/')
    parser.add_argument('--family',action='append',help='Limit a research review to named families')
    args = parser.parse_args()
    if args.action in ('generate','check'):
        if args.family or args.directory:
            parser.error('Generation uses the complete fixed catalog')
        return generate(ROOT,check=args.action=='check')
    if not args.directory:
        parser.error('--directory is required')
    path = (ROOT/args.directory).resolve()
    if not path.is_relative_to(ROOT/'dist') or path==ROOT/'dist':
        parser.error('Specify a directory below dist/')
    if args.family and args.action!='review':
        parser.error('--family applies only to review')
    if args.action=='review':
        result = review(ROOT,path,args.family or ())
        print(json.dumps(result,ensure_ascii=False))
    elif args.action=='accept':
        print('Accepted files:',accept(ROOT,path))
    else:
        print('Rendered pages:',build(ROOT,path),path/'index.html')


if __name__=='__main__':
    main()
