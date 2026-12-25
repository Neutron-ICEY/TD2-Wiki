"""Check the boundary between the default suite and the optional atlas workspace."""
from collections import Counter
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools import verify, verify_tests


class EnemyAtlasVerification(unittest.TestCase):
    def run_plan(self, *args, fail=None):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            calls = {}

            def run(_root, _output, env, name, command):
                calls[name] = (env.get('TD2_ATLAS_WORK'), command)
                return dict(name=name, skipped=0, exit_code=int(name == fail))

            with patch.object(verify, 'ROOT', root), patch.object(verify, 'run_step', side_effect=run), \
                    patch.dict(os.environ, TD2_ATLAS_WORK='stale', TD2_ATLAS_PRODUCT='fresh'), redirect_stdout(StringIO()):
                code = verify.main(['--output', 'dist/check', *args])
                self.assertEqual(os.environ['TD2_ATLAS_WORK'], 'stale')
            return root, code, calls, json.loads((root/'dist/check/result.json').read_text('utf8'))

    def test_default_keeps_projection_and_full_suite_without_product(self):
        _, code, calls, report = self.run_plan()
        self.assertEqual(code, 0)
        self.assertTrue(report['passed'])
        self.assertNotIn('enemy-atlas-product', calls)
        self.assertIn('tools.enemy_reader.production', calls['enemy-atlas'][1])
        self.assertTrue({'publish-build', 'publish-prepare', 'node-tests', 'python-tests'} <= calls.keys())

    def test_explicit_workspace_is_scoped_and_failure_stops_preflight(self):
        work = 'dist/enemy-reader-example'
        root, code, calls, report = self.run_plan('--preflight', '--enemy-atlas-work', work, fail='enemy-atlas-product')
        self.assertEqual(code, 1)
        self.assertFalse(report['passed'])
        selected, command = calls['enemy-atlas-product']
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
                patch.dict(os.environ, TD2_ATLAS_WORK='dist/enemy-reader-example', TD2_ATLAS_PRODUCT='fresh'):
            result = unittest.TestResult()
            suite.run(result)
        self.assertEqual(result.testsRun, 0)
        self.assertFalse(result.skipped)
        self.assertEqual(len(result.errors), 1)
        error = result.errors[0][1].replace('\\', '/')
        self.assertIn('enemy-reader-example/native.json', error)
        self.assertIn('enemy-reader-example/fresh/bundle/manifest.json', error)
