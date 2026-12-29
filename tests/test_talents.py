import copy
from collections import Counter
from pathlib import Path
import unittest
from unittest.mock import patch

from tools import talents
from tools.equipment.wikitext import WikiSubset
from tools.publish import PublishError
from tools.publish.bundle import read_json
from tools.talents import expertise, preview, text, trees

ROOT = Path(__file__).resolve().parents[1]


class TalentPages(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entries = read_json(ROOT / 'publishing/registry.json')['entries']
        cls.by_id = {r['id']: r for r in cls.entries}
        cls.config = read_json(ROOT / 'publishing/reader-editor-production.json')['resource_naming']['talent_pages']
        cls.catalog = talents.project(ROOT, cls.entries)
        cls.data = cls.catalog.data['talent-index']
        cls.t = {v['zh']: v for v in cls.data['T'].values()}
        cls.specs = cls.catalog.data['specialization-index']['SPEC']
        cls.x = cls.catalog.data['expertise-index']['X']
        cls.raw = read_json(ROOT / 'data/talents/trees.json')['trees']

    def test_reader_and_registered_unpublished_assets(self):
        # Project only needs the Registry, even with no live revision or File receipt.
        load = read_json

        def without_baseline(path):
            self.assertNotIn(path.name, ('baseline.json', 'image-publications.json'))
            return load(path)

        with patch.object(talents, 'read_json', without_baseline):
            scripts = talents.bundles(ROOT, self.entries, self.config)
        registered = {r['title'].split(':')[1] for r in self.entries if r['source'].startswith('assets/talents/')}
        self.assertEqual(len(registered), 86)
        self.assertTrue(registered <= scripts['specialization-index'][1])
        self.assertFalse(registered & scripts['talent-index'][1])
        for key, (script, files, blocked) in scripts.items():
            row = self.by_id[key]
            wiki = WikiSubset(ROOT, page_title=row['title'])
            body = wiki.expand((ROOT / row['source']).read_text('utf8'), {})
            self.assertIn('id="td2-' + talents.PAGES[key].lower() + '"', body)
            self.assertNotIn('role="navigation"', body)
            self.assertNotIn('aria-current="page"', body)
            self.assertEqual(body.count('{{#html:TD2成长资料样式'), 1)
            for other in talents.PAGES.keys() - {key}:
                self.assertNotIn('[[' + self.by_id[other]['title'], body)
            self.assertNotIn('#ifexist', body)
            self.assertLess(len(script), 2097152)
            if talents.skill_display.source_only(ROOT):
                self.assertTrue(all(self.catalog.files[name].name == name for name in files))
            else:
                self.assertTrue(all(self.catalog.files[name].is_file() for name in files))
            self.assertEqual(bool(blocked), key == 'specialization-index' and bool(self.catalog.pending))
            for forbidden in ('window.TD2', 'prototypes/', 'class-Pistol.png', 'myBlackoutBonus', '不跨件共享'):
                self.assertNotIn(forbidden, script.decode())
        self.assertEqual((ROOT / talents.STYLE).read_text('utf8'), talents.style_page(ROOT))

    def test_source_only_scripts_match_and_do_not_open_originals(self):
        def shared_read(path):
            self.assertNotEqual(path, ROOT / 'data/skills/records.json')
            return read_json(path)

        with patch.object(talents.skill_display, 'source_only', return_value=True), \
                patch.object(talents, 'read_json', side_effect=shared_read):
            shared = talents.bundles(ROOT, self.entries, self.config)
        self.assertEqual(shared, talents.bundles(ROOT, self.entries, self.config, self.catalog))

    def test_skill_display_contains_only_reader_fields(self):
        data = read_json(ROOT / 'data/talents/skill-display.json')
        self.assertEqual(set(data), {'build', 'families'})
        for family in data['families'].values():
            self.assertEqual(set(family), {'zh', 'variants', 'mods'})
            for item in family['variants'].values():
                expected = {'zh', 'attribute', 'icon'}
                if 'spec' in item:
                    expected.update(('en', 'spec', 'description'))
                self.assertEqual(set(item), expected)
            for mod in family['mods'].values():
                self.assertEqual(set(mod), {'zh', 'en', 'spec'})

    def test_reject_unowned_target_before_write(self):
        rows = copy.deepcopy(self.entries)
        next(v for v in rows if v['id'] == 'talents-style')['ownership'] = 'manual'
        with patch.object(talents, 'read_json', side_effect=[{'entries': rows}, {'resource_naming': {}}]), \
             patch.object(Path, 'write_bytes') as write, self.assertRaisesRegex(PublishError, 'style target'):
            talents.check(ROOT, write=True)
        write.assert_not_called()

    def test_reject_bad_binding_and_missing_image_before_write(self):
        config = copy.deepcopy(self.config)
        config[-1]['file'] = config[0]['file']
        registry = {'entries': self.entries}
        with patch.object(talents, 'project', return_value=self.catalog), \
             patch.object(talents, 'read_json', side_effect=[registry, {'resource_naming': {'talent_pages': config}}]), \
             patch.object(Path, 'write_bytes') as write, self.assertRaisesRegex(PublishError, 'Invalid talent script'):
            talents.check(ROOT, write=True)
        write.assert_not_called()
        rows = copy.deepcopy(self.entries)
        next(r for r in rows if r['source'].startswith('assets/talents/'))['source'] = 'assets/talents/missing.png'
        with self.assertRaisesRegex(PublishError, 'Missing Reader image'):
            talents.project(ROOT, rows)

    def test_native_parameters_use_uid_and_mode_overrides(self):
        source = {'tooltip': '效果 {0}%，持续 {1} 秒',
                  'params': [{'uid': 'bb', 'value': 5}, {'uid': 'aa', 'value': 0.1}]}
        row = {'parameters': {'0': {'uid': 'AA', 'type': 'Percentage'}, '1': {'uid': 'BB', 'type': 'FlatValue'}},
               'pvp': {'text': '效果 {0}%', 'overrides': {'0': '0.2'}}}
        self.assertEqual(text.native(row, source), ['效果 10%，持续 5 秒', '效果 20%'])
        source['params'][1]['value'] = 0.15
        self.assertEqual(text.native(row, source), ['效果 15%，持续 5 秒', '效果 20%'])
        row['pvp']['overrides']['1'] = '10'
        with self.assertRaisesRegex(PublishError, 'PvP talent parameters'):
            text.native(row, source)

    def test_modes_and_perfect_deltas(self):
        self.assertEqual(len(self.data['T']), 392)
        self.assertEqual(len(self.data['more']), 126)
        self.assertEqual(len(self.data['E']), 117)
        self.assertEqual(sum('f' in e for e in self.data['E']), 98)
        self.assertEqual(len(self.data['S']), 30)
        self.assertEqual(sum('x' in i for i in self.catalog.items.values()), 86)
        self.assertEqual([t['zh'] for t in self.data['T'].values() if not t['i']], ['……但不能碰'])
        self.assertEqual(self.t['Subjugate']['en'], 'Subjugate')
        self.assertIn('sha shou', self.data['R']['杀手'])
        perfect = self.t['完美杀手']
        self.assertEqual([s for s, c in perfect['b'] if c == 'g'], ['+90%'])
        self.assertEqual([s for s, c in perfect['p'] if c == 'g'], ['+60%'])
        for pair in self.data['E']:
            if 'f' in pair:
                base = self.data['T'][pair['id']]
                self.assertFalse(any(c == 'g' for _, c in base['b'] + base.get('p', [])))
        for t in self.t.values():
            if t['c'].endswith('_perfect'):
                for value, color in t['b'] + t.get('p', []):
                    if color == 'g':
                        self.assertRegex(value, r'^[-+]?\d[\d,.]*%?$')
        for label, mode, values in (('迷惑', 'p', ('50%',)), ('完美防窜改', 'p', ('3 米', '电击', '8 秒')),
                                    ('内部核心', 'b', ('50% 提高至 80%',)),
                                    ('内部核心', 'p', ('15% 提高至 25%',))):
            record = self.t[label]
            body = ''.join(part for part, _ in record.get(mode, record['b']))
            for text in values:
                self.assertIn(text, body)

    def test_set_logos_and_talent_icons(self):
        records = read_json(ROOT / 'data/equipment/records.json')['entities']
        definitions = read_json(ROOT / 'data/talents/definitions.json')['talents']
        logos = {r['fields']['装备组名称']: r['visuals']['logo'] for r in records.values() if r['template'] == '装备组信息'}
        self.assertCountEqual((s['zh'] for s in self.data['S']), logos.keys())
        files = talents.bundles(ROOT, self.entries, self.config, self.catalog)['talent-index'][1]
        for group in self.data['S']:
            with self.subTest(name=group['zh']):
                logo = self.by_id[logos[group['zh']]]['title'].split(':', 1)[1]
                self.assertEqual(group['i'], logo)
                self.assertIn(logo, files)
                for part, category in (('u', 'set_unlock'), ('c', 'set_chest'), ('b', 'set_backpack')):
                    uid = group[part]
                    self.assertEqual(definitions[uid]['category'], category)
                    icon = self.by_id[definitions[uid]['asset_ref']]['title'].split(':', 1)[1]
                    self.assertEqual(self.data['T'][uid]['i'], icon)
                    self.assertIn(icon, files)

    def test_targets_and_anchors(self):
        links = preview.destinations(self.catalog)
        targets = preview.targets(self.by_id, links)
        self.assertEqual(len(targets), 297)
        self.assertEqual(len(links), 491)
        self.assertEqual(sum('#named-' in link for link in links), 74)
        self.assertNotIn('40EFA9D56A9ECB1E000395BAEE0D0B53', self.catalog.items)
        other = self.catalog.items['BFAAA1FC5E2073C30006D283723D0A21']
        self.assertEqual(other['n'], '破门提醒')
        self.assertIn(other['l'], links)
        self.assertIn('完美火花', self.t)
        self.assertEqual(sum('#' in link and link.startswith('技能/') for link in links), 6)
        self.assertEqual(sum('#' in link and link.startswith('常规武器/') for link in links), 114)
        self.assertTrue(all((ROOT / r['source']).is_file() for r in targets.values()))
        with self.assertRaisesRegex(PublishError, 'Missing local'):
            preview.targets(self.by_id, links + ['游戏资料/无此条目'])

    def test_specialization_points_prerequisites_and_admission(self):
        self.assertEqual([s['en'] for s in self.specs], list(trees.ORDER))
        self.assertEqual([len(s['n']) for s in self.specs], [25, 25, 27, 26, 26, 26])
        self.assertEqual(sum(len(n['lv']) for s in self.specs for n in s['n']), 312)
        self.assertEqual(self.catalog.pending, [])
        reviews = read_json(ROOT / 'data/equipment/admission.json')['reviews']
        rewards = {e['uid'] for tree in self.raw for e in tree['elements'].values()
                   if e['role'] != 'talent' and 'uid' in e}
        self.assertEqual(Counter(reviews[uid]['status'] for uid in rewards if uid in reviews), {'live': 51})
        for s in self.specs:
            nodes = {n['s']: n for n in s['n']}
            self.assertEqual(nodes[0]['k'], 'signature')
            self.assertTrue(all(a in nodes and a != 0 and 1 <= b <= len(nodes[a]['lv'])
                                for n in nodes.values() for lv in n['lv'] for a, b in lv['q']))
            self.assertEqual(s['cap'], 165)
            guns, = (n for n in nodes.values() if n.get('cap') == 45)
            self.assertEqual(len(guns['to']), 7)
            for slot in guns['to']:
                self.assertEqual([lv['p'] for lv in nodes[slot]['lv']], [5, 5, 5])
            if s['en'] == 'Technician':
                self.assertEqual((nodes[16]['cap'], nodes[16]['to']), (5, [17, 18]))
                self.assertEqual(nodes[16]['lv'][0]['q'], [[19, 1]])
            if s['en'] == 'Survivalist':
                self.assertNotIn(7, nodes)
                self.assertIn(24, nodes[19]['to'])
                self.assertEqual(nodes[24]['lv'][0]['q'], [[19, 1]])

    def test_pending_reward_blocks_only_specialization_script(self):
        admission = talents.Admission.load(ROOT)
        uid = next(e['uid'] for t in self.raw for e in t['elements'].values() if e['role'] == 'skill_mod')
        admission.reviews[uid]['status'] = 'pending'
        with patch.object(talents.Admission, 'load', return_value=admission):
            scripts = talents.bundles(ROOT, self.entries, self.config)
        self.assertEqual({key: blocked for key, (_, _, blocked) in scripts.items() if blocked},
                         {'specialization-index': [uid]})

    def test_no_overlap_or_silent_element_loss(self):
        for tree in self.raw:
            _, locations = trees.layout(tree)
            self.assertEqual(locations.keys(), tree['elements'].keys())
        for row, column in [(2, 3), (2, 6)]:
            altered = copy.deepcopy(self.raw[0])
            altered['slots'][1].update(row=row, column=column)
            with self.assertRaisesRegex(PublishError, 'Overlapping'):
                trees.layout(altered)
        altered = copy.deepcopy(self.raw[0])
        altered['slots'].pop()
        with self.assertRaisesRegex(PublishError, 'Missing'):
            trees.layout(altered)

    def test_integer_upgrade_costs(self):
        x = self.x
        self.assertNotIn('layouts', x)
        self.assertNotIn('cost', x)
        for key, first, last in (
            ('Gear', {'聚碳酸酯': 305, '碳纤维': 535, '防御性布料': 875}, (166, 76, 45)),
            ('Weapons', {'钢铁': 610, '钛合金': 1030, '机匣零件': 1754}, (166, 76, 45)),
            ('Skills', {'陶瓷碎片': 770, '电子元件': 1300, '打印耗材': 2200}, (204, 90, 45))
        ):
            totals = Counter()
            self.assertEqual(len(x['bill'][key]), 30)
            for row in x['bill'][key]:
                self.assertTrue(all(isinstance(v, int) and v > 0 for v in row.values()))
                totals.update({x['mat'][k]['zh']: v for k, v in row.items()})
            self.assertEqual(totals, first | dict(zip(('实战侦查数据', '国土战略局校准数据', '奇特零件'), last)))
        ids = {m['zh']: u for u, m in x['mat'].items()}
        self.assertNotIn(ids['实战侦查数据'], x['bill']['Gear'][5])
        self.assertNotIn(ids['奇特零件'], x['bill']['Gear'][12])
        config = read_json(ROOT / 'data/talents/expertise.json')
        config['rounding'] = 'nearest'
        self.assertEqual(expertise.costs(config)['Gear'][12][ids['奇特零件']], 1)
        self.assertEqual(len(x['armor']), 6)
        self.assertEqual(x['armor']['mask'] * 130 // 100, 104386)
        self.assertEqual(len(x['skill']), 49)

    def test_rank_donations_and_kills(self):
        x = self.x
        self.assertEqual(x['global'], [100]*3 + [200]*12 + [140]*5 + [90]*10)
        for a, b, values in ((0, 30, (4300, 430, 378400000)), (28, 29, (90, 9, 7920000))):
            ranks = sum(x['global'][a:b]) // x['pointsPerRank']
            self.assertEqual((ranks, ranks // x['ranks'], ranks * x['rank']), values)
        self.assertEqual(x['itemDonate'], [dict(xp=8800, per=10), dict(xp=44000, per=2)])
        self.assertEqual({m['zh']: m['d'][1] for m in x['mat'].values() if 'd' in m},
                         {'防御性布料': 4000, '机匣零件': 4000, '陶瓷碎片': 2000, '聚碳酸酯': 2000, '钢铁': 2000,
                          '碳纤维': 1500, '电子元件': 1500, '钛合金': 1500, '打印耗材': 300, '原型核心': 100})
        self.assertEqual(x['kill'], [1600, 1920, 2400])
        self.assertEqual(x['shares'], {'Gear': [13.75, 0], 'Skill': [13.75, 0],
                                      'Weapon': [11, 11], 'SignatureWeapon': [2.75, 11]})
        self.assertEqual(x['bonus'], [0, 0, 2.5, 5, 7.5, 10, 12.5])
