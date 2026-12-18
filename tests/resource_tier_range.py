"""Checks requiring the installed native graph and registered game artwork."""
from collections import Counter
import json
import unittest

from tools import tier_range as game
from tools.enemy_reader import weakest
from tools.identity import ROOT, registry


class RangeResourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entries = registry()
        cls.groups, cls.files, cls.icons = game.catalog(ROOT, cls.entries)

    def test_graph_weights_and_all_equal_priority_targets(self):
        proof = weakest.evidence()
        game.check_native(self.groups)
        live = []
        for arc, group in self.groups.items():
            rank = proof['archetypes'][arc]
            high = proof['shroud']['archetypes'][arc]
            self.assertIn(rank['value'], (1, 2, 3))
            self.assertEqual((rank['value'], rank['tier']), (high['value'], high['tier']))
            self.assertEqual(group['tier'], rank['tier'])
            live.extend((view, arc) for view in group['views'])
        self.assertEqual(Counter(self.groups[arc]['tier'] for _, arc in live), {1: 8, 2: 8, 3: 8})
        for highest, order in ((False, (3, 2, 1)), (True, (1, 2, 3))):
            remaining = live.copy()
            for tier in order:
                first = weakest.targets(remaining, proof, highest=highest)
                self.assertEqual(first, [view for view, arc in remaining if self.groups[arc]['tier'] == tier])
                remaining = [(view, arc) for view, arc in remaining if view not in first]
            self.assertFalse(remaining)

    def test_unlabelled_weights_are_rejected(self):
        proof = weakest.evidence()
        self.assertEqual(len(proof['archetypes']),81)
        for key in ('Guardian','BigDogSmall'):
            for graph in (proof,proof['shroud']):
                self.assertEqual((graph['archetypes'][key]['value'],graph['archetypes'][key]['tier']),(3,1))
        arc = next(k for k, row in proof['archetypes'].items() if row['value'] == 99)
        with self.assertRaises(ValueError):
            game.check_native({arc: dict(tier=None)})

    def test_preview_contains_only_the_selected_assets_and_entry_files(self):
        site = game.preview_files(ROOT, self.entries, self.groups, self.files, self.icons)
        self.assertEqual(json.loads(site['catalog.json']), self.groups)
        self.assertTrue(all(set(group) == {'name', 'tier', 'icon', 'rect', 'views'}
                            for group in self.groups.values()))
        self.assertEqual(set(site), {'index.html', 'catalog.json', 'TD2Reader.css', 'TD2Reader.js',
                                     'TD2TierRange.js', 'preview.js', *self.files})
        self.assertEqual(site['TD2Reader.css'], (ROOT/'ui/brand-sets/brand-sets.css').read_bytes())
        self.assertEqual(site['TD2Reader.js'], (ROOT/'ui/brand-sets/brand-sets.js').read_bytes())
        self.assertIn('id="firstHeading"', site['index.html'].decode())
        self.assertIn('href="TD2Reader.css"', site['index.html'].decode())
        self.assertEqual(site['TD2TierRange.js'],
                         game.bundle(ROOT, self.entries, ROOT/'ui/tier-range/app.js')[0])
        self.assertIn('id="td2-tier-range"', site['index.html'].decode())
        for entry in self.entries:
            if entry['kind'] == 'assets' and entry['title'][5:] in self.files:
                self.assertEqual(site[entry['title'][5:]], (ROOT/entry['source']).read_bytes())
