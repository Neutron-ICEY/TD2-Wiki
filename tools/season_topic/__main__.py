"""Check or generate registered Wiki sources, or review current game data without writing."""
import argparse
from difflib import unified_diff
import json
import time

from tools.identity import ROOT
from .calendar import extract
from .native import Export
from .projection import generate
from .snapshots import admission, check_catalog, load


def review(root, now):
    saved = load(root)
    approvals = admission(root)
    export = Export(root / 'resources/game/current/raw_files')
    candidate, pending = extract(export, approvals, saved, now)
    check_catalog(candidate, approvals)
    def lines(data):
        return json.dumps(data, indent=2, ensure_ascii=False, sort_keys=True).splitlines()
    changes = []
    for key in saved:
        changes.extend(unified_diff(lines(saved[key]), lines(candidate[key]), fromfile=key, tofile=key + '.candidate',
                                    lineterm=''))
    return changes, pending, sorted(export.paths)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=['check', 'generate', 'review'])
    args = parser.parse_args()
    if args.operation == 'review':
        changes, pending, paths = review(ROOT, int(time.time()))
        print(f'原生复核读取 {len(paths)} 项来源。已结束记录沿用已校验快照。')
        for item in pending:
            print(item['status'], item['role'], item['uid'])
        print('\n'.join(changes) if changes else '没有已收录事实差异。')
        return int(bool(changes or pending))
    changed = generate(check=args.operation == 'check')
    print('生成差异', len(changed), *changed)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
