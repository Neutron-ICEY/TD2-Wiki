"""Module:TD2仿真UI renders fixed mock shells with callouts that survive the MediaWiki parser."""
from pathlib import Path
import json
import re
import unittest

from tools.equipment.lua import LuaBoundary
from tools.equipment.wikitext import WikiSubset


ROOT = Path(__file__).resolve().parents[1]
GUIDE = ROOT / 'wiki/pages/site/配装伤害模拟器使用指南.wiki'
INVOKE = re.compile(r'\{\{#invoke:TD2仿真UI\|render\|([^|{}]+)\|([^|{}]+)\}\}')
TAG = re.compile(r'<(/?)([a-z0-9]+)([^>]*)>')
ATTRIBUTE = re.compile(r'\s([a-z-]+)="([^"]*)"')
ALLOWED_ATTRIBUTES = {'class', 'data-n', 'data-style', 'role', 'aria-label', 'aria-hidden', 'style'}


class MockUiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.wiki = WikiSubset(ROOT)
        cls.wiki.lua_boundary = LuaBoundary(cls.wiki)
        cls.lua = cls.wiki.lua_boundary.lua
        cls.module = cls.lua.eval("require('Module:TD2仿真UI')")
        cls.data = cls.lua.eval("require('Module:TD2仿真UI/配装伤害模拟器')")
        entries = json.loads((ROOT / 'publishing/registry.json').read_text('utf8'))['entries']
        cls.entries = {row['id']: row for row in entries}
        cls.files = {row['title'].split(':', 1)[1] for row in entries if row['kind'] == 'assets'}

    def test_guide_matches_both_default_loadout_names(self):
        presets = ROOT / 'simulator/wiki-ui/presets'
        guide = GUIDE.read_text('utf8')
        for index, filename in enumerate(('striker-ar.json', 'striker-prototype.json'), 1):
            name = json.loads((presets / filename).read_text('utf8'))['id']
            self.assertIn(name, guide)
            self.assertEqual(self.data.loadout.item.builds[index].name, name)
            self.assertEqual(self.data.result.item.series[index].name, name)

    def test_shared_presets_and_guide_links(self):
        damage = GUIDE.read_text('utf8')
        threat = self.entries['site-threat-calculator-guide']
        self.assertEqual((threat['title'], threat['namespace'], threat['ownership']),
                         ('实用工具/配装仇恨模拟器/使用指南', 0, 'manual'))
        source = (ROOT / threat['source']).read_text('utf8')
        presets = ROOT / 'simulator/wiki-ui/presets'
        for filename in ('striker-ar', 'striker-prototype', 'striker-cloak', 'striker-cloak-prototype',
                         'negotiator-ar', 'negotiator-prototype'):
            name = json.loads((presets / (filename + '.json')).read_text('utf8'))['id']
            self.assertIn(name, damage)
            if filename in ('striker-ar', 'striker-cloak'):
                self.assertIn(name, source)
        for text, own, other in [(source, 'threat-calculator', 'damage-simulator'),
                                 (damage, 'damage-simulator', 'threat-calculator')]:
            self.assertIn('{{TD2页面地址|site-' + own + '}}', text)
            self.assertIn('{{TD2页面地址|site-' + other + '-guide}}', text)
            self.assertIn('schema: 1', text)

    def block(self, **fields):
        return self.module.block(self.lua.table_from(fields, recursive=True))

    def gear(self, **overrides):
        fields = {
            'preset': 'gear-slot', 'width': 360, 'caption': '装备槽卡',
            'item': {'slot': 'mask', 'quality': 'exotic', 'name': '面具', 'sub': '奇特 · 面具',
                     'core': {'color': 'red', 'label': '武器伤害', 'value': '15%'},
                     'attrs': [{'color': 'red', 'label': '暴击机率', 'value': '6%'}]},
            'callouts': [{'at': 'core', 'title': '主属性', 'text': '说明'}],
        }
        fields.update(overrides)
        return self.block(**fields)

    def test_guide_blocks_render_as_one_parser_safe_line(self):
        self.check_blocks(GUIDE, '配装伤害模拟器', self.data)
        self.check_blocks(ROOT / self.entries['site-threat-calculator-guide']['source'], '配装仇恨模拟器',
                          self.lua.eval("require('Module:TD2仿真UI/配装仇恨模拟器')"))

    def check_blocks(self, path, name, data):
        source = path.read_text('utf8')
        calls = INVOKE.findall(source)
        self.assertEqual({page for page, _ in calls}, {name})
        self.assertEqual(sorted(key for _, key in calls), sorted(dict(data.items())))
        for page, key in calls:
            call = '{{#invoke:TD2仿真UI|render|' + page + '|' + key + '}}'
            with self.subTest(block=key):
                self.assertIn(call, source.split('\n'), 'each block stands on its own line')
                html = self.wiki.expand(call, {})
                self.assertNotIn('\n', html)
                self.assertTrue(html.startswith('<div class="co co-w-'), html[:80])
                self.assertNotIn('style="--', html)
                self.assertNotIn('data:', html)
                stack = []
                for closing, name, attrs in TAG.findall(html):
                    self.assertIn(name, {'div', 'span', 'ol', 'li'})
                    if closing:
                        self.assertEqual(stack.pop(), name)
                        continue
                    stack.append(name)
                    for attribute, value in ATTRIBUTE.findall(attrs):
                        self.assertIn(attribute, ALLOWED_ATTRIBUTES)
                        if attribute == 'style':
                            self.assertRegex(value, r'^width:\d+(?:\.\d)?%$')
                self.assertEqual(stack, [])
                self.assertEqual(html.count('<div class="co-shell" aria-hidden="true">'), 1)
                anchors = re.findall(r'<span class="co-a(?: co-dy-n?\d+)?" data-n="(\d+)">', html)
                legend = re.findall(r'<li><span class="co-ln">(\d+)</span>', html)
                self.assertEqual(anchors, [str(n) for n in range(1, len(anchors) + 1)])
                self.assertEqual(legend, anchors)
                for name in re.findall(r'\[\[File:([^|\]]+)\|', html):
                    self.assertIn(name, self.files)

    def test_icons_are_static_registered_files(self):
        source = (ROOT / 'wiki/modules/TD2仿真UI.lua').read_text('utf8')
        names = re.findall(r'\[\[File:([^|\]]+)\|\d+px\|link=\|alt=\]\]', source)
        self.assertTrue(names)
        self.assertLessEqual(set(names), self.files)
        self.assertEqual(len(names), len(re.findall(r'\[\[File:[^\]|]+\|', source)))

    def test_parameters_are_checked(self):
        cases = {
            '未知槽位': {'callouts': [{'at': 'chest', 'title': 'x', 'text': 'y'}]},
            '槽位重复': {'callouts': [{'at': 'core', 'title': 'x', 'text': 'y'}, {'at': 'core', 'title': 'x', 'text': 'y'}]},
            'width 须为': {'width': 380},
            'dy 须为': {'callouts': [{'at': 'core', 'title': 'x', 'text': 'y', 'dy': 6}]},
            '未知 style': {'style': 'card'},
            '未知 preset': {'preset': 'proto-card'},
            'caption 不能换行': {'caption': '第一行\n第二行'},
            'quality 不支持': {'item': {'quality': 'legendary'}},
            '有标注没有对应的壳体目标': {'callouts': [{'at': 'mod', 'title': 'x', 'text': 'y'}]},
        }
        for message, override in cases.items():
            with self.subTest(message):
                with self.assertRaisesRegex(Exception, 'TD2仿真UI：' + message):
                    self.gear(**override)

    def test_text_cannot_inject_markup(self):
        html = self.gear(callouts=[{'at': 'core', 'title': '<b>x</b>', 'text': "[[Link]] {{T}} ''y''"}])
        self.assertNotIn('<b>', html)
        self.assertNotIn('[[Link]]', html)
        self.assertNotIn("''", html)

    def test_unannotated_slots_keep_the_anchor_column(self):
        html = self.gear()
        self.assertEqual(html.count('<span class="co-sp"><span class="co-pin"></span></span>'), 2)

    def test_registered_as_manual_modules(self):
        for key, title in (('mock-ui-module', 'Module:TD2仿真UI'),
                           ('mock-ui-threat-calculator-guide', 'Module:TD2仿真UI/配装仇恨模拟器'),
                           ('mock-ui-damage-simulator-guide', 'Module:TD2仿真UI/配装伤害模拟器')):
            row = self.entries[key]
            self.assertEqual((row['title'], row['namespace'], row['kind'], row['ownership']), (title, 828, 'modules', 'manual'))
        guide = self.entries['site-damage-simulator-guide']
        self.assertEqual(guide['title'], '实用工具/配装伤害模拟器/使用指南')
        self.assertNotIn('File:', GUIDE.read_text('utf8'))


if __name__ == '__main__':
    unittest.main()
