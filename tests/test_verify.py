"""Check the boundary between the default suite and the optional atlas workspace."""
from collections import Counter
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from tools import verify, verify_tests


class EnemyAtlasVerification(unittest.TestCase):
    def run_plan(self, *args, fail=None):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root/'tests').mkdir()
            (root/'tests/test_one.cjs').touch()
            calls = {}

            def run(_root, _output, env, name, command):
                calls[name] = (env.get('TD2_ATLAS_WORK'), command, env.get('D2BT_WIKI_MANIFEST'))
                return dict(name=name, skipped=0, tests=1, exit_code=int(name == fail))

            with patch.object(verify, 'ROOT', root), patch.object(verify, 'run_step', side_effect=run), \
                    patch.object(os, 'environ', dict(os.environ, TD2_ATLAS_WORK='stale', TD2_ATLAS_PRODUCT='fresh',
                                                     D2BT_WIKI_MANIFEST='stale')), redirect_stdout(StringIO()):
                code = verify.main(['--output', 'dist/check', *args])
                self.assertEqual(os.environ['TD2_ATLAS_WORK'], 'stale')
            return root, code, calls, json.loads((root/'dist/check/result.json').read_text('utf8'))

    def test_default_keeps_projection_and_full_suite_without_product(self):
        root, code, calls, report = self.run_plan()
        self.assertEqual(code, 0)
        self.assertTrue(report['passed'])
        self.assertNotIn('enemy-atlas-product', calls)
        self.assertIn('tools.enemy_reader.production', calls['enemy-atlas'][1])
        self.assertTrue({'publish-build', 'publish-prepare', 'node-tests', 'python-tests'} <= calls.keys())
        manifest = str(root/'dist/check/assets-manifest.json')
        self.assertEqual(calls['loadout-manifest'][1][-1], manifest)
        self.assertEqual(calls['loadout-compatibility'][2], manifest)
        self.assertEqual(calls['loadout-compatibility'][1][-2:],
                         ['tests/test_wiki_loadouts.mjs', 'simulator/compat/d2bt/test/compat.test.mjs'])
        self.assertLess(list(calls).index('loadout-manifest'), list(calls).index('loadout-compatibility'))
        self.assertEqual(calls['node-tests'][2], 'stale')

    def test_private_compatibility_uses_fresh_inputs_and_failed_manifest_stops_the_suite(self):
        _, code, calls, report = self.run_plan(fail='loadout-manifest')
        self.assertEqual(code, 1)
        self.assertNotIn('loadout-compatibility', calls)
        self.assertIn('loadout-compatibility', report['not_run'])
        for mode in ('--preflight', '--public'):
            _, code, calls, _ = self.run_plan(mode)
            self.assertEqual(code, 0)
            self.assertFalse({'loadout-compatibility', 'loadout-manifest'} & calls.keys())

    def test_explicit_workspace_is_scoped_and_failure_stops_preflight(self):
        work = 'dist/enemy-reader-example'
        root, code, calls, report = self.run_plan('--preflight', '--enemy-atlas-work', work, fail='enemy-atlas-product')
        self.assertEqual(code, 1)
        self.assertFalse(report['passed'])
        selected, command, _ = calls['enemy-atlas-product']
        self.assertEqual(selected, str(root/work))
        self.assertEqual(command[-2:], ['tools.verify_tests', 'enemy-atlas-product'])
        self.assertEqual(calls['dependencies'][0], 'stale')
        self.assertEqual(report['checks'][-1]['work'], selected)
        self.assertEqual(report['checks'][-1]['product'], 'fresh')
        self.assertIn('publish-build', report['not_run'])

    def test_product_checks_are_additive(self):
        _, code, calls, report = self.run_plan('--enemy-atlas-work', 'dist/enemy-reader-example')
        self.assertEqual(code, 0)
        self.assertEqual(report['not_run'], [])
        self.assertTrue({'enemy-atlas', 'enemy-atlas-product', 'node-tests', 'python-tests'} <= calls.keys())
        self.assertEqual(calls['python-tests'][0], 'stale')

    def test_public_cannot_select_private_product(self):
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as error:
            verify.main(['--public', '--enemy-atlas-work', 'dist/enemy-reader-test'])
        self.assertEqual(error.exception.code, 2)

    def test_all_product_cases_are_opt_in_and_missing_files_fail(self):
        import enemy_reader_product_checks as product
        suite = unittest.defaultTestLoader.loadTestsFromModule(product)
        self.assertEqual(Counter(type(t).__name__ for t in verify_tests.cases(suite)), {'Projection': 35, 'Built': 6})
        with tempfile.TemporaryDirectory() as temp, patch.object(product.browser, 'ROOT', Path(temp).resolve()), \
                patch.object(os, 'environ', dict(os.environ, TD2_ATLAS_WORK='dist/enemy-reader-example',
                                                 TD2_ATLAS_PRODUCT='fresh')):
            result = unittest.TestResult()
            suite.run(result)
        self.assertEqual(result.testsRun, 0)
        self.assertFalse(result.skipped)
        self.assertEqual(len(result.errors), 1)
        error = result.errors[0][1].replace('\\', '/')
        self.assertIn('enemy-reader-example/native.json', error)
        self.assertIn('enemy-reader-example/fresh/bundle/manifest.json', error)


class VerificationStatistics(unittest.TestCase):
    def test_only_an_unambiguous_passing_summary_can_succeed(self):
        tap = '# tests 2\n# suites 0\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n'
        ok = 'Ran 2 tests in 0.015s\n\nOK\n'
        for name in verify.PYTHON_SUITES | verify.NODE_SUITES:
            full = tap if name in verify.NODE_SUITES else ok
            for output in ('', 'bad\n', full+full, full.replace('2', '0'), full.replace('2', '?')):
                self.assertIn('statistics_error', verify.test_statistics(name, output), name)
            self.assertNotIn('statistics_error', verify.test_statistics(name, full))
        for key in ('fail', 'cancelled', 'skipped', 'todo'):
            for replacement in ('', '# '+key+' 1', '# '+key+' ?'):
                malformed = tap.replace('# '+key+' 0', replacement)
                self.assertIn('statistics_error', verify.test_statistics('node-tests', malformed))
        for text in (tap.replace('pass 2', 'pass 1'), tap.replace('pass 2', 'pass 0').replace('todo 0', 'todo 2')):
            self.assertIn('statistics_error', verify.test_statistics('node-tests', text))
        for ending in ('', 'OK (expected failures=2)', 'OK (skipped=1)', 'FAILED (failures=1)'):
            self.assertIn('statistics_error', verify.test_statistics('python-tests', ok.replace('OK', ending)))

    def test_real_todo_and_zero_suites_fail_despite_zero_process_exit(self):
        with tempfile.TemporaryDirectory() as temp, redirect_stdout(StringIO()), redirect_stderr(StringIO()):
            root = Path(temp)
            with self.assertRaisesRegex(ValueError, 'No Node'):
                verify_tests.node_test_files(root)
            self.assertEqual(verify_tests.run_suite(unittest.TestSuite()), 1)
            self.assertEqual(verify.record_result(root, 'node', []), 1)
            (root/'todo.cjs').write_text("require('node:test').todo('pending')", 'utf8')
            for name, cmd in [('node-tests', ['node', '--test', '--test-reporter=tap', 'todo.cjs']),
                              ('python-tests', [sys.executable, '-c', 'import unittest; unittest.TextTestRunner().run(unittest.TestSuite())'])]:
                row = verify.run_step(root, root, dict(os.environ), name, cmd)
                self.assertEqual(row['exit_code'], 0)
                self.assertIn('statistics_error', row)
                self.assertEqual(verify.record_result(root, 'node', [row]), 1)
                if name == 'node-tests':
                    self.assertEqual(row['todo'], 1)
                else:
                    self.assertEqual(row['tests'], 0)
