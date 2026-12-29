import html
import re
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote

from tools import talents
from tools.equipment import crafting
from tools.equipment_query import recipes
from tools.equipment_query.catalog import catalog
from tools.identity import registry
from tools.publish.bundle import read_json


ROOT = Path(__file__).resolve().parents[1]


class EquipmentQueryData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entries = registry(ROOT)
        cls.book, cls.info, cls.files = catalog(ROOT, cls.entries)
        cls.items = cls.book['items']
        cls.meta = cls.info['meta']
        cls.ids = {o['z']: sid for sid, o in cls.items.items()}

    def test_all_query_targets_match_reader_navigation(self):
        self.assertEqual(self.meta.keys(), self.items.keys())
        for kind, name in [('weapon', '武器'), ('gear', '装备')]:
            nav = (ROOT / f'wiki/templates/TD2{name}导航.wiki').read_text('utf8')
            targets = {html.unescape(s).replace(' ', '_') for s in re.findall(r'data-target="([^"]+)"', nav)
                       if not s.startswith('特有武器/')}
            self.assertCountEqual(targets, [unquote(o['url'].removeprefix('/wiki/'))
                                            for o in self.items.values() if o['t'] == kind])
        self.assertNotIn('gear_40efa9d56a9ecb1e000395baee0d0b53', self.items)
        self.assertNotIn('weapon:40efa9d56ad5d682000385e68e6263a0', self.items)
        self.assertEqual(self.meta[self.ids['破门提醒']]['talent'], '完美火花')

    def test_all_named_sidearms_keep_their_sources(self):
        named = {o['z']: sid for sid, o in self.items.items() if any(k == 'spec' for k, _ in o['eq'])}
        pairs = {'火种': '双短管霰弹枪', '生存专家 D50': 'D50', '精准射手 93R': '93R'}
        self.assertEqual(set(named), set(pairs) | {'P320 XCompact', 'Maxim 9', '犀牛左轮手枪特殊版'})
        for name, sid in named.items():
            self.assertEqual(self.items[sid]['k'], 'named')
            self.assertEqual(self.meta[sid].get('parent'), self.ids.get(pairs.get(name)))
            self.assertEqual(sid.startswith('weapon_'), name in pairs)
            self.assertEqual('#' in self.items[sid]['url'], name in pairs)
            if name in pairs:
                self.assertIn(pairs[name], self.info['index']['aliases']['i:' + sid])

    def test_reward_group_and_mission_identity(self):
        sawyer, merciless = (self.items[self.ids[n]] for n in ('索耶的护膝', '无情'))
        self.assertEqual(sawyer['rate']['mission'], merciless['rate']['mission'])
        pair, _, rates = self.book['rates']['mission']['rows'][sawyer['rate']['mission']]
        self.assertEqual(pair, '索耶的护膝或无情')
        self.assertEqual(rates, [1, 3, 5, 7, None])
        self.assertEqual(len(self.book['links']['hunt']), 5)
        self.assertEqual(self.book['links']['points'][self.ids['扭曲绑带']]['name'], '乔治城死区')
        self.assertIn(['season', '锋矛覆灭赛季：VIP 1 级、普通 69 级'], self.items[self.ids['奥古斯特']]['eq'])
        self.assertEqual(sum(k == 'event' and t.startswith('限时活动') for o in self.items.values() for k, t in o['eq']), 83)

    def test_costs_and_sources_match_each_individual_recipe(self):
        source = read_json(ROOT / 'data/equipment/crafting.json')
        plans = self.book['blueprints']
        self.assertCountEqual(plans.keys(), [u for item in self.items.values() for u in item['r']])
        self.assertEqual(Counter(v['op'] for v in plans.values()), dict(craft=593, reconfigure=74, conversion=2))
        used = recipes.materials_used(ROOT)
        self.assertEqual(used, {m for r in plans.values() for m, _ in r['m']})
        self.assertEqual(len(used), 126)
        self.assertLessEqual(used, self.book['mats'].keys())
        for uid, plan in plans.items():
            target = self.info['targets'][uid]['uid']
            bp = source['blueprints'][uid]
            self.assertFalse(bp['random'])
            self.assertEqual(bp['targets'], [target])
            self.assertEqual(bp['purpose'], plan['op'])
            self.assertEqual(dict(plan['m']) | {recipes.MONEY: plan['price']},
                             crafting.requirements(source, uid, 'Orange', 40)['currencies'])
            if plan['op'] == 'conversion':
                self.assertEqual(plan['use'][0][0], source['items'][bp['input_uid']]['entity_id'])
        random = {x['target'] for group in self.info['random'].values() for x in group}
        self.assertEqual(len(random), 32)
        self.assertEqual(len(random & {t['uid'] for t in self.info['targets'].values()}), 30)

    def test_source_only_uses_the_same_registry_and_catalogs(self):
        def shared(path):
            self.assertNotEqual(path, ROOT / 'data/skills/records.json')
            return read_json(path)

        with patch.object(talents.skill_display, 'source_only', return_value=True), \
                patch.object(talents, 'read_json', side_effect=shared):
            book, meta, files = catalog(ROOT, self.entries)
        self.assertEqual(book, self.book)
        self.assertEqual(meta, self.info)
        self.assertEqual(files, self.files)
        self.assertTrue(set(files) <= {r['title'].split(':', 1)[1] for r in self.entries if r['kind'] == 'assets'})
