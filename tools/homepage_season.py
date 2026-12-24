"""Project the reviewed season calendar. Use tools.season_topic review for native changes."""
import argparse

from tools.identity import ROOT, registry
from tools.season_topic.projection import SEASONS, generate, lua, projections


def calendar_source(root, entries=None):
    if not entries or not any(row["id"] == SEASONS for row in entries):
        entries = registry(root)
    results, _ = projections(root, entries)
    return "return " + lua(results[SEASONS]) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Write the registered module; default checks it")
    args = parser.parse_args()
    generate(check=not args.write, only=SEASONS)


if __name__ == "__main__":
    main()
