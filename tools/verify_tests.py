"""Select regression sentinels, the remaining unit tests or explicit product checks."""
import argparse
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
SMOKE = {
    'test_equipment_native.NativeImportTests.test_stable_attribute_slots_survive_reorder_and_preserve_other_fields',
    'test_equipment_native.NativeImportTests.test_memento_talent_relation_is_followed_and_missing_target_is_unavailable',
    'test_native_crafting.NativeCraftingTests.test_first_import_resolves_new_projected_weapon_before_catalog_is_saved',
    'test_native_crafting.NativeCraftingTests.test_reward_highlight_and_mail_delivery_preserve_direct_recipe_grants',
}


def cases(suite):
    for test in suite:
        if isinstance(test, unittest.TestSuite):
            yield from cases(test)
        else:
            yield test


def node_test_files(root):
    files = [str(p.relative_to(root)) for p in sorted((root/'tests').glob('test_*.cjs')) if p.is_file()]
    if not files:
        raise ValueError('No Node.js test files found')
    return files


def run_suite(suite):
    if not suite.countTestCases():
        print('No applicable tests found', file=sys.stderr)
        return 1
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if (result.wasSuccessful() and result.testsRun and not result.skipped
                 and not result.expectedFailures) else 1


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('selection', choices=('smoke', 'remaining', 'enemy-atlas-product'))
    args = parser.parse_args(argv)
    sys.path.insert(0, str(ROOT/'tests'))
    if args.selection == 'smoke':
        suite = unittest.defaultTestLoader.loadTestsFromNames(sorted(SMOKE))
    elif args.selection == 'enemy-atlas-product':
        suite = unittest.defaultTestLoader.loadTestsFromName('enemy_reader_product_checks')
    else:
        discovered = unittest.defaultTestLoader.discover(str(ROOT/'tests'))
        suite = unittest.TestSuite(test for test in cases(discovered) if test.id() not in SMOKE)
    return run_suite(suite)


if __name__ == '__main__':
    raise SystemExit(main())

