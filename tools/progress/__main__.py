"""Generate registered progress and map pages or review new game data in isolation."""
import argparse
from pathlib import Path
from tools.identity import ROOT
from . import review
from .projection import generate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('generate')
    commands.add_parser('check')
    inspect = commands.add_parser('review')
    inspect.add_argument('--exports', type=Path, required=True, help='Parent directory of verified native sessions')
    inspect.add_argument('--config', type=Path, default=ROOT / 'data/progress/exports.json')
    inspect.add_argument('--output', type=Path, required=True, help='New, isolated review directory')
    args = parser.parse_args()
    if args.command == 'review':
        config = review.read(args.config)
        output = review.prepare(args.output, args.exports, config)
        review.run(output, 'sources', 'maps', 'places', 'audio', 'catalog', 'videos')
        changes = review.compare(output, config)
        print(output / 'differences.json', '待复核差异', len(changes))
        return int(bool(changes))
    changed = generate(check=args.command == 'check')
    print('生成差异', len(changed), *changed)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
