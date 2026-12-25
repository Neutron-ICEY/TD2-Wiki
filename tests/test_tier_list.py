import json
import re
import unittest

from formal_candidate import ROOT, candidate
from tools.identity import registry
from tools.tier_list import Navbox, style_page


class TierListTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base = candidate()
        cls.plan = {row['title']: row for row in json.loads((base/'resource-plan.json').read_bytes())}
        cls.script = (base/cls.plan['Gadget:TD2TierList.js']['file']).read_text('utf8')
        cls.data = json.loads(re.search(r'^const catalog = (.+);$', cls.script, re.M)[1])

    def test_dependencies_are_registered_and_on_demand(self):
        self.assertNotIn('从夯到拉', self.plan)
        article = ROOT/self.plan['娱乐/从夯到拉']['source']
        self.assertNotIn('__NOTITLE__', article.read_text('utf8'))
        self.assertNotIn('<h1', self.script)
        self.assertEqual((ROOT/'wiki/pages/site/TD2排名样式.wiki').read_text('utf8'), style_page(ROOT))
        deps = self.plan['娱乐/从夯到拉']['dependencies']
        self.assertTrue({'Gadget:TD2TierList.js', 'Gadget:TD2Reader.js', 'Gadget:TD2Reader.css',
                         'Html:TD2排名样式', '模板:TD2边框角节点', '模板:TD2页面简介'} <= set(deps))
        images = {self.data['logo']} | {c['icon'] for t in self.data['tabs'] for c in t['cards']}
        files = {'File:' + name for name in images}
        self.assertEqual(files, set(self.plan['Gadget:TD2TierList.js']['dependencies']))
        self.assertTrue(files <= {r['title'] for r in registry() if r['kind'] == 'assets'})
        self.assertNotIn('data:image/', self.script)
        self.assertNotIn('dist/', self.script)

    def test_catalog_follows_navigation_and_search_terms(self):
        tabs = self.data['tabs']
        self.assertEqual([t['name'] for t in tabs], ['品牌', '装备组', '具名装备', '奇特装备',
                                                  '常规武器', '具名武器', '奇特武器', '势力', '兵种'])
        sources = {r['id']: ROOT/r['source'] for r in registry()}
        for key, group in [('equipment-navbox', tabs[:4]), ('weapon-navigation', tabs[4:7])]:
            nav = Navbox(sources[key].read_text('utf8'))
            for tab in group:
                cards = nav.sections[tab['key'].split('-', 1)[1]]
                self.assertEqual(cards, [{k: v for k, v in c.items() if k not in ('uid', 'short')}
                                         for c in tab['cards']])
        for tab in tabs[7:]:
            for card in tab['cards']:
                self.assertNotIn('/', card['uid'].split('/', 1)[1])
                self.assertEqual(len(card['rect']), 6)
        aliases = self.data['index']['aliases']
        self.assertEqual(len(aliases), sum(len(t['cards']) for t in tabs))
        for tab in tabs:
            for card in tab['cards']:
                names = aliases[card['uid']]
                self.assertIn(card['name'], names)
                self.assertIn(card.get('short', card['name']), names)
