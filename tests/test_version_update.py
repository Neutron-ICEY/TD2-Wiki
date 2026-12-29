import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools import version_review, version_update, verify
from tools.game_resources import files_in
from tools.game_resources.selection import DiscoveryPaths
from tools.game_resources.export_receipt import KINDS, covers_daily, recorded_passes


class VersionUpdateTests(unittest.TestCase):
    def test_complete_receipt_rejects_an_ambiguous_daily_dependency(self):
        with tempfile.TemporaryDirectory() as folder:
            session = Path(folder).resolve()
            options = dict(types=list(KINDS), profile='full', queries=[''])
            receipt = dict(status='completed', source_directory=str(session/'export'),
                           source_metadata=str(session/'source.json'), source={'index': {'sha256': 'a'*64}, 'game_build': '1'},
                           options=options, passes=[dict(status='committed', types=list(KINDS), query='')])
            (session/'export.json').write_text(json.dumps(receipt))
            (session/'source.json').write_text(json.dumps(dict(coverage=options, source_container_sha256='a'*64, game_build='1')))
            conflict = 'images/hunter/art/same.png'

            def plan(*args, coverage_check, **kwargs):
                coverage_check({'discovery_directories': ['images/hunter/baked/ui']}, set())
                for roots, paths in (([], {conflict.upper()}), (['images/hunter/art'], set())):
                    with self.assertRaisesRegex(ValueError, 'DAILY_IMAGE_NAME_AMBIGUOUS'):
                        coverage_check({'discovery_directories': roots}, paths)
                raise StopIteration

            with patch('tools.game_resources.make_plan', side_effect=plan), \
                 patch.object(version_update, 'known_image_collisions', return_value={conflict: 2}), \
                 self.assertRaises(StopIteration):
                version_update.resources(session, session, session/'plan')

    def test_incomplete_receipts_stop_before_planning(self):
        with tempfile.TemporaryDirectory() as folder, patch('tools.game_resources.make_plan') as plan:
            session = Path(folder).resolve()
            for fields in [dict(status='running'), dict(failed=1), dict(missing_registrations=1)]:
                with self.subTest(fields=fields):
                    version_update.write_json(session/'export.json', {'status': 'completed', **fields})
                    with self.assertRaisesRegex(ValueError, 'complete export'):
                        version_update.resources(session, session, session/'plan')
            plan.assert_not_called()

    def test_report_replacement_preserves_previous_state_on_failure(self):
        with tempfile.TemporaryDirectory() as folder:
            report = Path(folder)/'run.json'
            version_update.write_json(report, {'status': 'running'})
            with patch.object(Path, 'replace', side_effect=OSError), self.assertRaises(OSError):
                version_update.write_json(report, {'status': 'passed'})
            self.assertEqual(json.loads(report.read_bytes()), {'status': 'running'})
            self.assertEqual(list(report.parent.iterdir()), [report])
            version_update.write_json(report, {'status': 'passed'})
            self.assertEqual(json.loads(report.read_bytes()), {'status': 'passed'})

    def test_unregistered_discovery_and_registered_outlier_survive_pruning(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            paths = ['raw_files/hunter/game system data/new.mitem', 'images/world/used.png',
                     'images/world/unregistered.png', 'raw_files/hunter/baked_maps/scene.mbucket']
            for name in paths:
                path = folder/name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b'x')
            dirs = ['raw_files/hunter/game system data']
            wanted = ['images/world/used.png']
            src = DiscoveryPaths(dirs, wanted)
            self.assertEqual({n for n, _, _ in files_in(folder, discovery=src)}, set(paths[:2]))

    def test_daily_batches_cover_new_files_and_sparse_inputs_with_old_or_wide_receipts(self):
        spec = {'discovery_directories': ['raw_files/rogue/game system data']}
        required = ['raw_files/hunter/skillscript/a', 'raw_files/snowdrop/faceman/skillscript_icon',
                    'raw_files/hunter/baked_maps/map/ts[-40,0,600]_b[0].mbucket.decompiled']
        kinds = ['raw_files', 'images', 'materials']
        passes = [dict(types=kinds, query=t) for t in ('game system data', 'skillscript', 'mbucket')]
        self.assertTrue(covers_daily(spec,required,kinds,passes))
        old = passes[:-1] + [dict(types=['raw_files'],query='ts[-40',status='committed',
                                  attempts=[dict(applied_query='-40')])]
        self.assertTrue(covers_daily(spec,required,kinds,old))
        old[-1]['types'] = ['images']
        self.assertFalse(covers_daily(spec,required,kinds,old))
        self.assertFalse(covers_daily(spec,required,kinds,passes[1:]))
        unknown = [*required, 'materials/elsewhere/new']
        self.assertFalse(covers_daily(spec,unknown,kinds,passes))
        self.assertTrue(covers_daily(spec,unknown,kinds,[dict(types=kinds,query='')]))

    def test_daily_coverage_uses_native_names_and_the_applied_filter(self):
        spec = dict(discovery_directories=['raw_files/rogue/game system data'])
        required = ['images/hunter/UI/a.png', 'raw_files/hunter/item.mitem.decompiled']
        passes = [dict(types=['images'], query='hunter/ui/a'),
                  dict(types=['raw_files'], query='rogue/game system data/'),
                  dict(types=['raw_files'], query='item', status='committed',
                       attempts=[dict(applied_query='hunter/item.mitem')])]
        self.assertTrue(covers_daily(spec, required, KINDS, passes))
        passes[-1]['attempts'].append(dict(applied_query='decompiled'))
        self.assertFalse(covers_daily(spec, required, KINDS, passes))
        passes[-1]['attempts'].append(dict(applied_query='hunter/item.mitem'))
        passes[0]['query'] = 'png'
        self.assertFalse(covers_daily(spec, required, KINDS, passes))

    def test_legacy_single_filter_is_inherited_from_receipt_options(self):
        row = dict(types=['raw_files'], status='committed')
        state = dict(options={'query':'skillscript'},passes=[row])
        passes = recorded_passes(state)
        self.assertEqual(passes[0]['query'], 'skillscript')
        self.assertNotIn('query', row)
        spec = dict(discovery_directories=['raw_files/hunter/game system data'])
        self.assertFalse(covers_daily(spec, [], ['raw_files'], passes))
        with self.assertRaisesRegex(ValueError,'MISSING_EXPORT_PASS_QUERY'):
            recorded_passes(dict(options={'queries':['aa','bb']},passes=[{'types':['raw_files']}]))

    def test_duplicate_talent_observations(self):
        row = dict(entity='a',source='container',slot=['name',0],old_target='a',new_target='b')
        result = version_review.talent_references([row, row.copy()])
        self.assertEqual((result['observations'], result['distinct_slots'], result['changed_talent_targets']),(2,1,1))
        with self.assertRaisesRegex(ValueError,'Conflicting'):
            version_review.talent_references([row,dict(row,new_target='another')])
        unknown = version_review.unknowns([{'x':1},{'x':2}],[{'x':2},{'x':3}])
        self.assertEqual(unknown,dict(introduced=[{'x':3}],resolved=[{'x':1}],carried=[{'x':2}]))

    def test_preflight_failure_stops_before_regression_or_build(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root/'dist').mkdir()
            (root/'tests').mkdir()
            (root/'tests/test_one.cjs').touch()
            def fail(_root,_out,_env,name,cmd):
                return {'name':name,'skipped':0,'exit_code':int(name=='version-smoke')}
            with patch.object(verify,'ROOT',root), patch.object(verify,'run_step',side_effect=fail):
                self.assertEqual(verify.main(['--output','dist/check']),1)
            receipt = json.loads((root/'dist/check/result.json').read_bytes())
            self.assertFalse(receipt['passed'])
            self.assertEqual([r['name'] for r in receipt['checks']], ['dependencies','identity','version-smoke'])
            self.assertIn('python-tests',receipt['not_run'])
            self.assertIn('publish-build',receipt['not_run'])

