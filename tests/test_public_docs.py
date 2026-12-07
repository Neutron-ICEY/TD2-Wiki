import tempfile
import unittest
from pathlib import Path

from tools.public_docs import inspect


class PublicDocumentTests(unittest.TestCase):
    def check(self, entries):
        with tempfile.TemporaryDirectory() as folder:
            tree = {}
            for name, text in entries.items():
                path = Path(folder) / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text, encoding='utf8')
                tree[name] = path
            return inspect(tree)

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

    def test_8776_requires_candidate_context(self):
        _, _, hits = self.check({
            'guide.md': '候选8776\n8776 候选\n面板伤害 8776 点\n候选 87760\n18776候选\n',
        })
        self.assertEqual(hits, [
            'guide.md:1: agent or private baseline: 候选8776',
            'guide.md:2: agent or private baseline: 8776 候选',
        ])
