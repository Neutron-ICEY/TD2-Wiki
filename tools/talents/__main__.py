"""Check or regenerate the registered talent pages' style."""
import argparse
import json
from pathlib import Path

from tools.publish.bundle import read_json
from . import check, skill_display


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('action', choices=['check', 'skill-display'], nargs='?', default='check')
    cli.add_argument('--write', action='store_true', help='Regenerate the registered Wiki style')
    args = cli.parse_args()
    if args.action == 'skill-display':
        if args.write:
            cli.error('skill-display prints the public skill fields to stdout')
        build = read_json(Path('data/talents/trees.json'))['build']
        data = skill_display.project(read_json(Path('data/skills/records.json')), build)
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return
    for page, (body, images, pending) in check(Path.cwd(), args.write).items():
        print(f'{page}: {len(body)} bytes, {len(images)} images, {len(pending)} pending rewards')


if __name__ == '__main__':
    main()
