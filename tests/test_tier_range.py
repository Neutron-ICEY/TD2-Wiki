import json
import re
import unittest

from formal_candidate import ROOT, candidate
from tools import tier_range as game
from tools.identity import raw_json, registry
from tools.publish.bundle import formal_resource_titles, title_key


class TierRangeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        out = candidate()
        cls.plan = {row['title']: row for row in raw_json(out/'resource-plan.json')}
        cls.gadget = cls.plan['Gadget:TD2TierRange.js']
        cls.script = (out/cls.gadget['file']).read_text('utf8')
        cls.data = json.loads(re.search(r'^const catalog = (.+);$', cls.script, re.M)[1])

    def test_on_demand_page_has_only_its_own_gadget_and_style(self):
        page = self.plan['娱乐/品阶靶场']
        self.assertEqual(set(page['dependencies']), {'模板:TD2页面简介', 'Html:TD2品阶靶场样式', 'Gadget:TD2TierRange.js',
                                                    'Gadget:TD2Reader.css', 'Gadget:TD2Reader.js'})
        self.assertIn(title_key(self.gadget['title'], 2300), formal_resource_titles(ROOT))
        self.assertEqual((ROOT/game.STYLE).read_text('utf8'), game.style_page(ROOT))
        article = (ROOT/page['source']).read_text('utf8')
        self.assertIn('{{#html:TD2品阶靶场样式|{} }}', article)
        self.assertNotIn('__NOTITLE__', article)
        self.assertNotIn('<h1', self.script)
        style = game.style_page(ROOT)
        self.assertIn('td2-loader td2-loader--native', style)
        self.assertIn('class="td2-calculator-status-label">正在加载</span>', style)
        self.assertNotIn('Gadget:TD2TierRange.js', self.plan['Gadget:TD2Reader.js']['dependencies'])
        self.assertNotRegex(self.script, r'(?i)\.glb|three\.js|babylon|data:image/|dist/')

    def test_catalog_is_limited_to_registered_front_views_and_exact_sprites(self):
        assets = {r['id']: r['title'] for r in registry() if r['kind'] == 'assets'}
        nav = {r['uid']: r for r in raw_json(ROOT/'data/enemies/navigation.json')['classes']}
        views, files = [], set()
        for arc, group in self.data.items():
            icon = nav['class/'+arc]
            self.assertEqual((group['name'], group['rect'], 'File:'+group['icon']),
                             (icon['name'], icon['rect'], assets[icon['asset_ref']]))
            views.extend(group['views'])
            files.add('File:'+group['icon'])
        self.assertTrue(20 <= len(views) <= 30)
        self.assertEqual(len(views), len(set(views)))
        self.assertTrue(all(name.endswith('-Angle000-View.webp') for name in views))
        files.update('File:'+name for name in views)
        icons = json.loads(re.search(r'^const talentIcons = (.+);$', self.script, re.M)[1])
        self.assertEqual(icons, {'overdogs': 'TD2-Talent-ExoticGear-WeakestLink-Icon.png',
                                 'shroud': 'TD2-Talent-ExoticWeapon-HighPriorityTarget-Icon.png'})
        files.update('File:'+name for name in icons.values())
        self.assertEqual(files, set(self.gadget['dependencies']))
        self.assertTrue(files <= set(assets.values()))
        self.assertEqual(self.data, game.catalog(ROOT, registry())[0])

    def test_missing_registration_fails_before_assembly(self):
        entries = [r for r in registry() if r['title'] != self.gadget['dependencies'][0]]
        with self.assertRaises((KeyError, ValueError)):
            game.catalog(ROOT, entries)
