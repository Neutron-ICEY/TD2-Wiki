import re
import unittest

from formal_candidate import ROOT, candidate
from tools.equipment.wikitext import WikiSubset
from tools.identity import raw_json, registry


class PageSummaryTests(unittest.TestCase):
    pages = {
        'talent-index': ('td2-talents', '完美天赋'),
        'specialization-index': ('td2-specializations', '天赋树'),
        'expertise-index': ('td2-expertise', '改良消耗'),
        'site-damage-simulator': ('td2-damage-simulator', '伤害'),
        'site-threat-calculator': ('td2-threat-calculator', '转火'),
        'site-equipment-query': ('td2-equipment-query', '精准度'),
        'site-tier-list': ('td2-tier', '排名'),
        'site-tier-range': ('td2-tier-range', '品阶'),
    }

    def test_registered_articles_have_one_static_paragraph_outside_the_mount(self):
        entries = {row['id']: row for row in registry()}
        template = entries['template-td2-page-summary']
        self.assertEqual((template['title'], template['namespace'], template['ownership']),
                         ('模板:TD2页面简介', 10, 'manual'))
        source = (ROOT / template['source']).read_text('utf8')
        self.assertCountEqual(re.findall(r'^\|([\w-]+)=', source, re.M), self.pages)
        summaries = set()
        for key, (mount, topic) in self.pages.items():
            with self.subTest(page=key):
                row = entries[key]
                raw = (ROOT / row['source']).read_text('utf8')
                self.assertEqual(raw.count('{{TD2页面简介|' + key + '}}'), 1)
                body = WikiSubset(ROOT, page_title=row['title']).expand(re.sub(r'__[A-Z_]+__', '', raw), {})
                self.assertNotIn('<noscript', body.lower())
                self.assertEqual(body.count('td2-static-summary'), 1)
                lead = re.match(r'^\s*<p class="td2-static-summary">([^<>。]+。)</p>\s*(?=<div )', body)
                self.assertIsNotNone(lead)
                text = lead[1]
                self.assertTrue(25 <= len(text) <= 45, text)
                self.assertIn(topic, text)
                self.assertNotRegex(text, r'(?i)js|javascript|加载|启用|[{}]')
                self.assertEqual(body[lead.end():].count('id="' + mount + '"'), 1)
                summaries.add(text)
        self.assertEqual(len(summaries), len(self.pages))

    def test_reader_includes_the_registered_template_and_only_hides_in_js_clients(self):
        out = candidate()
        plan = {row['title']: row for row in raw_json(out / 'resource-plan.json')}
        template = plan['模板:TD2页面简介']
        self.assertEqual((out / template['file']).read_bytes(), (ROOT / template['source']).read_bytes())
        self.assertCountEqual([row['title'] for row in plan.values() if template['title'] in row['dependencies']],
                              ['游戏资料/天赋', '游戏资料/专长', '游戏资料/专精', '游戏资料/装备与武器查询',
                               '娱乐/从夯到拉', '娱乐/品阶靶场'])
        css = (out / plan['Gadget:TD2Reader.css']['file']).read_text('utf8')
        self.assertRegex(css, r'\.client-js\s+\.td2-static-summary\s*\{\s*display:\s*none;?\s*\}')
