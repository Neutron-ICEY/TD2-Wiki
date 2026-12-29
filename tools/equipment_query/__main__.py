"""Refresh or verify the registered style page."""
import argparse
from tools import generation
from tools.identity import ROOT, raw_json
from . import STYLE, style_page


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['generate', 'check'])
    args = parser.parse_args()
    registry = raw_json(ROOT / 'publishing/registry.json')
    batch = generation.plan(ROOT, {STYLE: style_page(ROOT)}, registry, {STYLE: 'tools.equipment_query'})
    generation.apply(batch, check=args.action == 'check')


if __name__ == '__main__':
    main()
