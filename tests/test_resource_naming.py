import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from formal_candidate import ROOT, EDITOR, NODE, candidate
from tools.publish.bundle import formal_resource_titles, title_key


class ResourceNamingTests(unittest.TestCase):
    def test_compiled_runtime_fetches_catalog_then_loads_current_page(self):
        runtime=candidate()/'resources/TD2EditorRuntime.js'
        run=subprocess.run([NODE,str(ROOT/'tests/runtime_bootstrap.cjs'),str(runtime)],cwd=ROOT,capture_output=True,text=True,encoding='utf8')
        self.assertEqual(run.returncode,0,run.stderr)

    def test_compiled_runtime_and_entry_share_the_formal_export_and_version(self):
        resources = candidate() / 'resources'
        license_text = (EDITOR / 'tooling/node_modules/@babel/helpers/LICENSE').read_text(encoding='utf8').strip()
        for name in ('TD2EditorRuntime.js', 'TD2EditorEntry.js'):
            self.assertTrue((resources / name).read_text(encoding='utf8').startswith('/*! @babel/helpers\n' + license_text))
        source = """
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const dir=process.argv[1],manifest=JSON.parse(fs.readFileSync(dir+'/manifest.json','utf8'));
function context(id){const values={wgNamespaceNumber:0,wgAction:'view',wgUserId:id,wgUserGroups:id?['sysop']:[],wgUserName:id?'Admin':null,wgPageName:'5.11_Tactical',wgArticleId:999};return {mw:{config:{get:k=>values[k]}},location:{origin:'https://td2.huijiwiki.com',href:'https://td2.huijiwiki.com/wiki/5.11_Tactical'},URL,console};}
const runtime=context(1);vm.runInNewContext(fs.readFileSync(dir+'/TD2EditorRuntime.js','utf8'),runtime);
assert.equal(runtime.mw.td2EditorRuntime.version,manifest.version);assert.equal(typeof runtime.mw.td2EditorRuntime.open,'function');
const reader=context(0);vm.runInNewContext(fs.readFileSync(dir+'/TD2EditorEntry.js','utf8'),reader);
assert.equal(reader.mw.td2EditorEntryStart,undefined);assert.equal(reader.mw.td2EditorEntryPolicy.forms[0].runtime.title,'Gadget:TD2EditorRuntime.js');
assert.equal(reader.mw.td2EditorEntryPolicy.forms[0].runtime.exportName,'td2EditorRuntime');assert.equal(reader.mw.td2EditorEntryPolicy.forms[0].runtime.expected,manifest.version);
"""
        run = subprocess.run([NODE, '-e', source, str(resources)], capture_output=True, text=True, encoding='utf8')
        self.assertEqual(run.returncode, 0, run.stderr)

    def test_one_gadget_per_role_and_no_runtime_autoload(self):
        output = candidate()
        plan = json.loads((output / 'resource-plan.json').read_text(encoding='utf8'))
        config = json.loads((ROOT / 'publishing/reader-editor-production.json').read_text(encoding='utf8'))
        resources = [r for r in plan if not r['source'].startswith('wiki/')]
        atlas = [r for r in resources if r['title'].startswith('Gadget:TD2EnemyAtlas')]
        self.assertEqual(len(atlas),78)
        self.assertEqual(sum('AtlasData-' in r['title'] for r in atlas),76)
        for r in atlas:
            self.assertIn('-'+r['sha256'][:20]+'.', r['title'])
        enhancements = config['resource_naming']['enhancements']
        self.assertEqual({r['title'] for r in enhancements}, {'Gadget:TD2Season.js', 'Gadget:TD2Comms.js',
                                                                  'Gadget:TD2Progress.js', 'Gadget:TD2Map.js'})
        expected = ['TD2Reader.css', 'TD2Topic.css', 'TD2Comms.css', 'TD2Picker.css', 'TD2Progress.css', 'TD2Map.css']
        sheets = [row for row in config['resource_naming']['reader'] if row['file'].endswith('.css')]
        sheets += config['resource_naming']['topic_styles']
        titles = formal_resource_titles(ROOT)
        for row in sheets:
            self.assertIn(title_key(row['title'], 2300), titles)
        self.assertEqual([row['file'] for row in sheets], expected)
        growth = config['resource_naming']['talent_pages']
        self.assertEqual({r['page'] for r in growth}, {'talent-index', 'specialization-index', 'expertise-index'})
        for item in growth:
            self.assertIn(title_key(item['title'], 2300), titles)
            self.assertIn(item['title'], [r['title'] for r in resources])
            self.assertNotIn(item['file'], json.dumps(config['resource_naming']['gadgets']))
        by_title = {row['title']: row for row in plan}
        script = by_title['Gadget:TD2Specializations.js']
        self.assertNotIn('pending_uids', script)
        self.assertEqual(script['status'], 'LOCAL_CANDIDATE')
        self.assertEqual(by_title['游戏资料/专长']['status'], script['status'])
        self.assertIn(script['title'], by_title['游戏资料/专长']['dependencies'])
        self.assertIn('File:TD2-UI-DamageSimulator-Background.png', by_title['Gadget:TD2Reader.css']['dependencies'])
        self.assertNotIn('模板:TD2页面地址', by_title['Module:TD2成长资料']['dependencies'])
        self.assertIn('Html:TD2成长资料样式', by_title['模板:TD2成长资料']['dependencies'])
        query = [config['resource_naming'][key] for key in ('equipment_query','weapon_plots','equipment_recipes')]
        for item in query:
            self.assertIn(title_key(item['title'], 2300), titles)
            self.assertIn(item['title'], by_title)
            self.assertNotIn(item['file'], json.dumps(config['resource_naming']['gadgets']))
        self.assertEqual(len(resources)-len(atlas), 11 + len(query) + len(growth) + len(enhancements) + len(config['resource_naming']['gadgets']) * 2)
        for row in enhancements + sheets:
            self.assertIn(row['title'], [r['title'] for r in resources])
            self.assertEqual((output / 'resources' / row['file']).read_bytes(), (ROOT / row['source']).read_bytes())
        self.assertEqual(len(plan)-len(resources), len(config['content_ids']))
        sources={row['source'] for row in plan}
        for name in ('TD2效果映射','TD2装备属性数据','TD2奇特装备'):
            self.assertIn('wiki/modules/'+name+'.lua',sources)
        self.assertIn('wiki/modules/TD2编辑数据值.lua', sources)
        scripts, styles = [], []
        for row in plan:
            data = (output / row['file']).read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest(), row['sha256'])
            if row['title'].startswith('Gadget definition:'):
                definition = json.loads(data)
                if row['title'] == 'Gadget definition:TD2P16SandboxStyle':
                    self.assertEqual(definition['module']['type'], 'styles')
                    self.assertTrue(definition['settings']['default'])
                    self.assertTrue(definition['settings']['hidden'])
                    self.assertEqual(definition['module']['scripts'], [])
                    self.assertEqual(row['dependencies'], ['Gadget:' + name for name in expected])
                scripts += definition['module']['scripts']
                styles += definition['module']['styles']
        self.assertEqual(scripts, ['TD2Reader.js', 'TD2EditorEntry.js'])
        self.assertEqual(styles, expected)
        self.assertNotIn('TD2EditorRuntime.js', scripts)
        self.assertNotIn('TD2TierList.js', scripts)
        self.assertNotIn('TD2TierRange.js', scripts)

    def test_binding_requires_exact_title_bytes_and_positive_revision(self):
        resources = candidate() / 'resources'
        receipt = dict(pageid=900001, title='零件:TD2EditorRuntime.js', revid=900002,
                       raw=(resources / 'TD2EditorRuntime.js').read_text(encoding='utf8'))
        cases = [({}, True), ({'title': '零件:OtherRuntime.js'}, False),
                 ({'revid': 0}, False), ({'pageid': 0}, False), ({'raw': 'wrong'}, False)]
        with tempfile.TemporaryDirectory(dir=ROOT / 'dist') as tmp:
            for i, (change, valid) in enumerate(cases):
                record, output = Path(tmp) / 'synthetic.json', Path(tmp) / str(i)
                record.write_text(json.dumps(dict(receipt, **change)), encoding='utf8')
                run = subprocess.run([NODE, str(EDITOR / 'production/build.cjs'), '--bind-entry',
                                      str(resources), str(record), str(output)], capture_output=True, text=True, encoding='utf8')
                self.assertEqual(run.returncode == 0, valid, run.stderr)
                if valid:
                    bound = (output / 'TD2EditorEntry.js').read_text(encoding='utf8')
                    self.assertNotIn('REEDIT_RUNTIME_REVISION', bound)
                    self.assertIn("revision: '900002'", bound)
                    self.assertIn('Gadget:TD2EditorRuntime.js', bound)
                else:
                    self.assertFalse(output.exists())
