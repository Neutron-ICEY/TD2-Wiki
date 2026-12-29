import json
import tempfile
import unittest
from pathlib import Path

from tools import public_data
from tools.public_docs import inspect


class PublicDocumentTests(unittest.TestCase):
    def check(self, entries, *, from_full=()):
        with tempfile.TemporaryDirectory() as folder:
            tree = {}
            for name, text in entries.items():
                path = Path(folder) / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text, encoding='utf8')
                tree[name] = path
            return inspect(tree, from_full=from_full)

    def test_gfm_references_images_html_and_duplicate_heading_anchors(self):
        count, links, hits = self.check({
            'docs/guide.md': '![sample][one]\n\n[one]: <../art (2).png>\n\n'
                             '[here](#heading-1) [there](a%20b.md#explicit)\n'
                             '## Heading\n\n## Heading\n',
            'docs/a b.md': '<a id="explicit"></a>\n',
            'art (2).png': 'sample',
        })
        self.assertEqual((count, links, hits), (2, [], []))

    def test_missing_anchor_html_assets_wiki_comments_and_encoded_private_paths(self):
        _, links, hits = self.check({
            'docs/guide.md': '[target](#absent)\n\n<img src="absent.png">\n',
            'wiki/templates/T.wiki': '<!-- [missing](lost.md) -->\n<noinclude>私有基线 7badace</noinclude>',
            'wiki/pages/site/指南.wiki': 'docs%2Fresearch%2Fsecret.md\n禁止在回执中标注\n',
        })
        for target in ('#absent', 'absent.png', 'lost.md'):
            self.assertTrue(any(target in error for error in links))
        self.assertEqual(len(hits), 3)

    def test_numbers_require_candidate_context(self):
        _, _, hits = self.check({
            'guide.md': '候选1234\n1234 候选\n面板伤害 1234 点\n候选池 12345\n候选 12345\n',
        })
        self.assertEqual(hits, [
            'guide.md:1: agent or private baseline: 候选1234',
            'guide.md:2: agent or private baseline: 1234 候选',
            'guide.md:5: agent or private baseline: 候选 12345',
        ])

    def test_projection_controls_line_anchors_and_still_checks_retained_fields(self):
        source = {'unused': list(range(50)), 'entries': [{'change_reason': 'internal', 'naming': {}}]}
        name = public_data.REGISTRY
        tree = {'readme.md': '[row](publishing/registry.json#L30)', name: json.dumps(source, indent=2)}
        _, links, hits = self.check(tree, from_full={name})
        self.assertEqual(links, ['readme.md: missing lines: publishing/registry.json#L30'])
        self.assertEqual(hits, [])
        source['entries'][0]['naming']['reviewer'] = 'someone'
        _, _, hits = self.check({name: json.dumps(source)}, from_full={name})
        self.assertEqual(hits, ['Private field or value in public JSON: ' + name])

    def test_json_gate_checks_keys_and_decoded_values_without_echoing_them(self):
        for value in [
            {'reviewedBy': 'someone'}, {'approval': {'answer': 'yes'}}, {'candidate_id': 1234},
            {'internal_candidate_id': 1234}, {'userAuthorization': True}, {'reviewNotes': []},
            'ChatGPT', 'candidate 1234', '内部候选号 #123', '用户明确批准', 'user approved',
            'user authorization', 'clipboard-abcdef.png', 'publishing%2Fhistory%2Ftest',
            '私有基线 7badace', 'D:\\local\\file.txt', 'git:abc1234:sample.txt',
        ]:
            with self.subTest(value=value):
                _, _, hits = self.check({'data/test.json': json.dumps({'items': [value]})})
                self.assertEqual(hits, ['Private field or value in public JSON: data/test.json'])
        _, _, hits = self.check({'data/test.json': '{"x": 1, "x": 2}', 'bad.JSON': '['})
        self.assertEqual(len(hits), 2)

    def test_json_preserves_game_text_and_operational_flags(self):
        _, _, hits = self.check({'data/test.json': json.dumps({
            'name': '内部核心', 'text': '申请与授权', 'description': '候选池 1234',
            'publication_authorized': False, 'candidate_sha256': 'f' * 64,
        })})
        self.assertEqual(hits, [])

    def test_public_copy_must_already_be_projected_and_keep_real_source_evidence(self):
        for path, key in [(public_data.BASELINE, 'reviewed_by'), (public_data.REGISTRY, 'change_reason')]:
            with self.subTest(path=path):
                data = {'entries': [{key: 'an internal record', 'title': 'Example'}]}
                _, _, hits = self.check({path: json.dumps(data)})
                self.assertEqual(hits, ['Unfiltered publishing data: ' + path])
                for invalid in (None, '', '  ', 1):
                    data['entries'][0][key] = invalid
                    with self.assertRaisesRegex(ValueError, 'Missing'):
                        public_data.project(path, data)
        with self.assertRaisesRegex(ValueError, 'private receipt'):
            public_data.project(public_data.BASELINE, {'entries': [{'reviewed_by': 'test', 'published_at': None}]})
