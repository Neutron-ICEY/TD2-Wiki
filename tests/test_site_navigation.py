"""Check Wiki navigation against registered targets and staged page moves."""
import re
import unittest

from reader_test_html import nodes
from tools.equipment.wikitext import WikiSubset
from tools.identity import ROOT, registry
from tools.publish.bundle import move_options, pending_moves


class SiteNavigationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = {row['id']: row for row in registry(ROOT)}

    def source(self, key):
        return (ROOT / self.rows[key]['source']).read_text('utf8')

    def test_subnav_targets_and_hub_titles(self):
        groups = {
            '游戏资料': ['equipment-index', 'weapon-index', 'skill-index', 'progress-index', 'map', 'enemy-atlas',
                     'hub-reference'],
            '游戏机制': ['mechanic-threat', 'mechanic-paradox-detail', 'mechanic-suppression', 'hub-mechanics'],
            '实用工具': ['site-damage-simulator', 'site-threat-calculator', 'site-equipment-query'],
            '娱乐': ['site-tier-list', 'site-tier-range'],
        }
        row = self.rows['site-subnav']
        self.assertEqual((row['title'], row['namespace'], row['ownership']), ('MediaWiki:Subnav', 8, 'manual'))
        raw = self.source('site-subnav')
        self.assertTrue(raw.rstrip().endswith('{{#default_form:站点导航}}'))
        wiki = WikiSubset(ROOT, page_title=row['title'], namespace=row['namespace'])
        markup = wiki.expand(raw, {})
        self.assertEqual(re.findall(r'<button>([^<]+)</button>', markup), list(groups))
        self.assertEqual(markup.count('[['), sum(map(len, groups.values())))
        for name, items in groups.items():
            links = []
            for key in items:
                title = self.rows[key]['title']
                caption = {'hub-reference': '全部资料 →', 'hub-mechanics': '全部机制 →'}.get(key, title.split('/')[-1])
                links.append(f'<li>[[{title}|{caption}]]</li>')
            self.assertIn(f'<button>{name}</button><ul>' + ''.join(links) + '</ul>', markup)
        self.assertIn('[[{{TD2页面地址|event-index}}|活动]]', self.source('hub-reference'))
        self.assertIn('[[{{TD2页面地址|progress-index}}|进度]]', self.source('hub-reference'))
        self.assertIn('[[{{TD2页面地址|map}}|地图]]', self.source('hub-reference'))
        for key in ('talent-index', 'specialization-index', 'expertise-index', 'prototype-index', 'site-equipment-query', 'crafting-acquisition-guide'):
            self.assertIn('{{TD2页面地址|' + key + '}}', self.source('hub-reference'))
        self.assertNotIn('TD2页面地址|event-index', self.source('site-subnav'))
        for key in ('hub-reference', 'hub-mechanics', 'hub-calculators'):
            title = self.rows[key]['title']
            self.assertIn(f'id="{title}"', self.source('td2-home'))
            for item in groups[title]:
                if item != key:
                    self.assertIn('{{TD2页面地址|' + item + '}}', self.source(key))

    def test_mechanic_titles_and_lua_address_resolution(self):
        from tools.equipment.lua import LuaBoundary

        wiki = WikiSubset(ROOT)
        lua = LuaBoundary(wiki).lua
        resolve = lua.eval("function(id) return expand_template('TD2页面地址', {id}) end")
        keys = ['mechanic-threat', 'mechanic-paradox-detail', 'mechanic-suppression']
        titles = ['威胁度与索敌机制', '悖论机制与特例', '火力压制机制']
        for key, topic in zip(keys, titles, strict=True):
            entry = self.rows[key]
            self.assertEqual(entry['source'], f'wiki/pages/mechanics/{topic}.wiki')
            self.assertEqual(entry['title'], '游戏机制/' + topic)
            self.assertEqual(resolve(key), entry['title'])
        for host in ('td2-home', 'hub-mechanics'):
            self.assertEqual(re.findall(r'\{\{TD2页面地址\|(mechanic-[^}]+)\}\}', self.source(host)), keys)
        self.assertIn('[[游戏机制/火力压制机制|火力压制机制]] · 武器与敌人的压制数值，以及相关天赋',
                      wiki.expand(self.source('hub-mechanics'), {}))

    def test_footer_columns(self):
        footer, = nodes(self.source('site-footer'), 'td2-site-footer')
        columns = [node for node in footer.children if not isinstance(node, str)]
        self.assertEqual([c.find_all('td2-site-footer-heading')[0].text for c in columns],
                         ['Tom Clancy’s The Division 2', '协作与反馈'])
        self.assertEqual(len(columns[1].find_all('fa-github')), 3)

    def test_tool_links_and_guide_return_links(self):
        hub = self.source('hub-calculators')
        self.assertEqual(self.rows['hub-calculators']['title'], '实用工具')
        for key, label in [('site-damage-simulator', '配装伤害模拟器'), ('site-threat-calculator', '配装仇恨模拟器')]:
            title = '实用工具/' + label
            self.assertEqual(self.rows[key]['title'], title)
            self.assertEqual(self.rows[key + '-guide']['title'], title + '/使用指南')
            address = '{{TD2页面地址|' + key + '}}'
            self.assertIn(address, hub)
            self.assertIn(address, self.source(key + '-guide'))
            self.assertIn('{{TD2页面地址|' + key + '-guide}}', hub)

    def test_cached_addresses_during_native_moves(self):
        keys = ['hub-calculators', 'site-damage-simulator', 'site-threat-calculator',
                'site-damage-simulator-guide', 'site-threat-calculator-guide']
        current = {key: self.rows[key]['title'] for key in keys}
        template = self.rows['page-address']['source']
        cached = self.source('page-address')
        # Keep exercising cached consumers after the completed moves leave pending-moves.json.
        previous = {key: '旧址/' + key for key in keys}
        for move in pending_moves(ROOT):
            key = move['id']
            if key in current:
                self.assertEqual(move['namespace'], 0)
                self.assertFalse(move_options(move)['noredirect'])
                self.assertEqual(move['from_source'], self.rows[key]['source'])
                previous[key] = move['from_title']
        for key in keys:
            cached = cached.replace(f'|{key}={current[key]}|', f'|{key}={previous[key]}|')

        def addresses(wiki):
            return {key: wiki.template('TD2页面地址', {'1': key}) for key in keys}

        old = addresses(WikiSubset(ROOT, sources={template: cached}))
        self.assertEqual(old, previous)
        self.assertEqual(addresses(WikiSubset(ROOT)), current)
        for mask in range(1 << len(keys)):
            moved = {key for i, key in enumerate(keys) if mask & (1 << i)}
            live = {current[key] if key in moved else previous[key]: key for key in keys}
            redirects = {previous[key]: current[key] for key in moved}
            for key, address in old.items():
                self.assertEqual(live[redirects.get(address, address)], key)
