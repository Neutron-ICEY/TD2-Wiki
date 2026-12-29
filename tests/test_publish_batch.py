"""Offline checks for final text bytes and explicitly selected MANUAL packages."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import warnings

from formal_candidate import ROOT, candidate
from tools.brand_sets.production import assemble
from tools.publish.batch import check_batch, namespace_aliases, target_key
from tools.publish.bundle import WIKI_TEXT_LIMIT, digest, json_bytes, read_json, wiki_text


class TextLimitTests(unittest.TestCase):
    def test_exact_utf8_and_warning_boundaries(self):
        self.assertEqual(WIKI_TEXT_LIMIT, 2097152)
        for percent, previous in [(85, None), (90, 85), (95, 90)]:
            boundary = (WIKI_TEXT_LIMIT * percent + 99) // 100
            for size, level in [(boundary - 1, previous), (boundary, percent)]:
                with self.subTest(size=size), warnings.catch_warnings(record=True) as seen:
                    warnings.simplefilter('always')
                    data = b'x' * (size - 4) + '中\n'.encode()
                    self.assertEqual(wiki_text(data, 'article').encode(), data)
                    self.assertEqual(len(seen), int(level is not None))
                    if level:
                        self.assertIn(f'{level}%: article ({size}/', str(seen[0].message))
        for suffix in (b'', b'\n', b'\n\n'):
            body = '中'.encode() * 699050 + b'x' + suffix
            if not suffix:
                with self.assertWarnsRegex(UserWarning, '95%'):
                    self.assertEqual(wiki_text(body, 'limit').encode(), body)
            else:
                with self.assertRaisesRegex(ValueError, str(len(body)) + ' B'):
                    wiki_text(body, 'limit')
        for data in (b'', b'\xef\xbb\xbftext', b'\xff', b'abc\x00', b'x\r', b'x\r\n'):
            with self.subTest(data=data), self.assertRaises(ValueError):
                wiki_text(data, 'format')

    def test_formal_plan_rejects_oversize_formatted_definition_before_writes(self):
        def oversized(path):
            value = read_json(path)
            if path.name == 'reader-editor-production.json':
                value['resource_naming']['gadgets'][-1]['definition']['settings']['text'] = '中' * 700000
            return value

        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            shutil.copytree(candidate() / 'editor', output / 'editor')
            with patch('tools.brand_sets.production.read_json', side_effect=oversized):
                with self.assertRaisesRegex(ValueError, '正文超限: Gadget definition'):
                    assemble(ROOT, output, True)
            self.assertEqual([p.name for p in output.iterdir()], ['editor'])

    def test_unknown_projected_calls_block_assembly_before_writes(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            shutil.copytree(candidate() / 'editor', output / 'editor')
            with patch('tools.brand_sets.production.dependencies', return_value={('template', 'UnknownFixture')}):
                with self.assertRaisesRegex(ValueError, 'Unregistered dependency.*UnknownFixture'):
                    assemble(ROOT, output)
            self.assertEqual([p.name for p in output.iterdir()], ['editor'])

    def test_simulator_checks_utf8_after_assembly_before_staging(self):
        from tools.damage_simulator.huiji.__main__ import page_payloads
        registry = read_json(ROOT / 'publishing/registry.json')
        pages = {'Gadget:First.js': b'0', 'Last': '中'.encode() * 699050 + b'x'}
        with self.assertWarnsRegex(UserWarning, '95%'):
            rows, payloads = page_payloads(pages, registry, {})
        self.assertEqual(rows[-1]['bytes'], 2097151)
        self.assertEqual(payloads['pages/Last.wiki'], pages['Last'])
        title = '实用工具/配装伤害模拟器'
        rows, payloads = page_payloads({title: b'content'}, registry, {})
        self.assertEqual(rows[0]['title'], title)
        self.assertEqual(payloads, {'pages/实用工具%2F配装伤害模拟器.wiki': b'content'})
        for suffix in (b'\n', b'xx'):
            with self.assertRaisesRegex(ValueError, '正文超限: Last'):
                page_payloads(dict(pages, Last=pages['Last'] + suffix), registry, {})
        with self.assertRaisesRegex(ValueError, 'Duplicate simulator'):
            page_payloads({'Gadget:One_A.js': b'a', '零件:one a.js': b'b'}, registry, {})

    def test_binding_rejects_a_different_capacity_policy(self):
        resources = candidate() / 'resources'
        policy = Path('tools/publish/wiki-text-limits.json')
        manifest = read_json(resources / 'manifest.json')
        self.assertEqual(manifest['wikiTextLimitsSha256'], digest((ROOT / policy).read_bytes()))
        with tempfile.TemporaryDirectory() as tmp:
            other = Path(tmp)
            (other / policy).parent.mkdir(parents=True)
            (other / policy).write_bytes(json_bytes(dict(exclusiveBytes=4194304, warningPercent=[95])))
            receipt = other / 'receipt.json'
            receipt.write_bytes(json_bytes(dict(pageid=1, revid=123, title='Gadget:TD2EditorRuntime.js',
                                                raw=(resources / 'TD2EditorRuntime.js').read_bytes().decode())))
            result = subprocess.run(['node', 'ui/editor/production/build.cjs', '--bind-entry', resources, receipt,
                                     other / 'out', '--root', other], cwd=ROOT, capture_output=True, encoding='utf8')
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('Wiki text limits changed', result.stderr)
            self.assertFalse((other / 'out').exists())

    def test_bound_entry_counts_final_bytes_only(self):
        resources = candidate() / 'resources'
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            manifest = read_json(resources / 'manifest.json')
            runtime = 'TD2EditorRuntime.js'
            entry = 'TD2EditorEntry.js'
            shutil.copyfile(resources / runtime, folder / runtime)
            receipt = folder / 'receipt.json'
            receipt.write_bytes(json_bytes(dict(pageid=1, revid=123, title='零件:' + runtime,
                                                raw=(folder / runtime).read_bytes().decode())))
            prefix = 'Gadget:TD2EditorRuntime.js REEDIT_RUNTIME_REVISION 中'.encode()
            for delta in (-1, 0, 1):
                out = folder / str(delta)
                final = WIKI_TEXT_LIMIT + delta
                body = prefix + b'x' * (final - len(prefix.replace(b'REEDIT_RUNTIME_REVISION', b'123')))
                (folder / entry).write_bytes(body)
                next(f for f in manifest['files'] if f['name'] == entry)['sha256'] = digest(body)
                (folder / 'manifest.json').write_bytes(json_bytes(manifest))
                result = subprocess.run(['node', 'ui/editor/production/build.cjs', '--bind-entry',
                                         folder, receipt, out], cwd=ROOT, capture_output=True, encoding='utf8')
                self.assertEqual(result.returncode == 0, delta < 0, result.stderr)
                self.assertIn(str(final), result.stderr)
                if delta < 0:
                    self.assertIn('95%', result.stderr)
                    self.assertEqual((out / entry).stat().st_size, final)
                else:
                    self.assertFalse(out.exists())


class BatchTests(unittest.TestCase):
    def setUp(self):
        self.registry = read_json(ROOT / 'publishing/registry.json')
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.front = self.base / 'front'
        self.sim = self.base / 'sim'
        (self.front / 'resources').mkdir(parents=True)
        (self.sim / 'pages').mkdir(parents=True)
        self.empty = {'entries': []}

    def packages(self, title, a, alias, b):
        (self.front / 'resources/sheet.css').write_bytes(a)
        (self.front / 'resources/manifest.json').write_bytes(json_bytes(
            {'files': [dict(name='sheet.css', sha256=digest(a))]}))
        (self.front / 'resource-plan.json').write_bytes(json_bytes(
            [dict(title=title, file='resources/sheet.css', sha256=digest(a))]))
        (self.sim / 'pages/style.css').write_bytes(b)
        (self.sim / 'manifest.json').write_bytes(json_bytes(dict(mode='MANUAL', targets=[
            dict(title=alias, path='pages/style.css', sha256=digest(b), bytes=len(b))])))

    def test_frontend_and_simulator_accept_only_one_final_lf_for_text(self):
        from tools.damage_simulator.huiji.__main__ import page_payloads
        gadget = read_json(ROOT / 'publishing/reader-editor-production.json')['resource_naming']['gadgets'][0]
        title = 'MediaWiki:Gadget-' + gadget['name']
        stored = gadget['label'].encode()
        baseline = {target_key(title, namespace_aliases(self.registry)): dict(content_hash=digest(stored), revision_id=1)}
        shutil.copytree(candidate() / 'editor', self.base / 'editor')
        with patch('tools.brand_sets.production.load_state', return_value=baseline):
            plan = assemble(ROOT, self.base, resources_only=True)
        row = next(r for r in plan if r['title'] == title)
        self.assertEqual(row['operation'], 'unchanged')
        self.assertEqual(row['sha256'], digest(stored + b'\n'))
        for suffix, matches in [(b'\n', True), (b'!\n', False), (b'\n\n', False)]:
            body = stored + suffix
            rows, _ = page_payloads({title: body}, self.registry, baseline)
            self.assertEqual(rows[0]['baseline_matches'], matches)
            self.assertEqual(rows[0]['sha256'], digest(body))

    def test_reader_conflict_only_blocks_selected_packages(self):
        self.packages('Gadget:TD2Reader.css', b'a' * 154897, '零件:TD2Reader.css', b'b' * 155921)
        self.assertEqual(check_batch(self.registry, self.empty, frontend=self.front), (1, 0))
        self.assertEqual(check_batch(self.registry, self.empty, simulator=self.sim), (1, 0))
        with self.assertRaisesRegex(ValueError, r'conflict.*TD2Reader.css.*零件:TD2Reader.css'):
            check_batch(self.registry, self.empty, frontend=self.front, simulator=self.sim)

    def test_equal_aliases_reuse_one_body_but_not_different_json_or_lf(self):
        a = b'{"a":1}'
        for b in (a, b'{"a": 1}', a + b'\n'):
            self.packages('Gadget definition:Café_X', a, '零件定义:CAFE\u0301  x', b)
            if a == b:
                self.assertEqual(check_batch(self.registry, self.empty, frontend=self.front, simulator=self.sim), (1, 1))
            else:
                with self.assertRaisesRegex(ValueError, 'conflict'):
                    check_batch(self.registry, self.empty, frontend=self.front, simulator=self.sim)
        aliases = namespace_aliases(self.registry)
        self.assertEqual(target_key('Gadget_definition:T', aliases), target_key('零件定义:T', aliases))
        self.assertNotEqual(target_key('Template:T', aliases), target_key('Module:T', aliases))
        with self.assertRaisesRegex(ValueError, 'namespace'):
            target_key('Unknown:T', aliases)

    def test_content_and_supplement_are_compared_and_payloads_rehashed(self):
        self.packages('Template:Same', b'a', '模板:Same', b'a')
        content = {'entries': [dict(title='模板:Same', namespace=10, content_hash=digest(b'b'))]}
        with self.assertRaisesRegex(ValueError, 'conflict'):
            check_batch(self.registry, content, frontend=self.front)
        (self.sim / 'pages/style.css').write_bytes(b'b')
        with self.assertRaisesRegex(ValueError, 'identity mismatch'):
            check_batch(self.registry, self.empty, frontend=self.front, simulator=self.sim)

    def test_confirmed_image_dependency_checks_identity_without_becoming_an_upload(self):
        content = {'entries': [dict(title='文件:Icon.png', namespace=6, content_hash=digest(b'a'))]}
        dep = dict(title='File:Icon.png', path=None, baseline_matches=True, sha256=digest(b'a'))
        manifest = self.sim / 'manifest.json'
        manifest.write_bytes(json_bytes(dict(mode='MANUAL', targets=[dep])))
        self.assertEqual(check_batch(self.registry, content, simulator=self.sim), (1, 0))
        dep['sha256'] = digest(b'b')
        manifest.write_bytes(json_bytes(dict(mode='MANUAL', targets=[dep])))
        with self.assertRaisesRegex(ValueError, 'File dependency conflict'):
            check_batch(self.registry, content, simulator=self.sim)
