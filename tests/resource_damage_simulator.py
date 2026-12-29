"""Targeted regeneration and native readback on an installed maintenance checkout."""
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

from tools.damage_simulator.__main__ import BASIS, OUTPUT, RAW, collect, formula_index, serialize


class InstalledCombatDataTests(unittest.TestCase):
    def test_asset_manifest_is_stable_across_python_hash_seeds(self):
        probe = ('from tools.damage_simulator.wiki_ui import build_asset_manifest; '
                 'import hashlib, json; '
                 'print(hashlib.sha256(json.dumps(build_asset_manifest()[0], ensure_ascii=False, '
                 'separators=(",", ":")).encode()).hexdigest())')
        hashes = [subprocess.check_output([sys.executable, '-B', '-X', 'utf8', '-c', probe],
                                          cwd=Path(__file__).resolve().parents[1],
                                          env=dict(os.environ, PYTHONHASHSEED=seed))
                  for seed in ('1', '2')]
        self.assertEqual(*hashes)

    def test_preview_uses_registered_calculator_artwork(self):
        from tools.damage_simulator import wiki_ui
        from tools.damage_simulator.huiji.art import registered_files
        manifest, referenced, _ = wiki_ui.build_asset_manifest()
        entries = json.loads(wiki_ui.REGISTRY.read_bytes())['entries']
        files = registered_files(manifest, entries)
        self.assertTrue(all(path.startswith('assets/') for path in referenced))
        self.assertEqual({entry['source'] for entry in files.values()}, referenced)
        self.assertFalse(any('Atlas' in name for name in files))
        gear = json.loads((wiki_ui.ROOT / 'data/equipment/gear-art.json').read_bytes())
        self.assertEqual(len(gear), 571)
        self.assertEqual(len({manifest['gear'][uid] for uid in gear}), 530)
        self.assertNotIn('40EFA9D56A9ECB1E000395BAEE0D0B53', manifest['gear'])
        self.assertNotIn('TD2-Gear-Chest-WizardsVest-Icon.png', files)
        for uid, art in gear.items():
            path = manifest['gear'][uid]
            self.assertEqual(files[Path(path).name]['id'], art['asset_ref'])
            self.assertEqual(manifest['prototypeAssets'][art['asset_ref']], path)
        self.assertEqual([uid for uid, p in manifest['talents'].items() if not p], ['B00501356A46875E00037922C2B385C7'])

    def test_appearance_quality_art_and_palettes(self):
        from tools.equipment.gear_appearances import collect
        root = Path(__file__).resolve().parents[1]
        catalog, sources = collect(root)
        self.assertEqual(catalog, json.loads((root/'data/equipment/gear-appearances.json').read_bytes()))
        self.assertEqual(catalog['reused']['BFAAA1FC5E2073C30006D283723D0A21'],
                         {'uid':'4CDCE5B25A9FB6F500086870AAB97A3B','quality':'Green'})
        self.assertIn('FB6E28D26531427A000368B66A692A4B',catalog['independent'])
        self.assertNotIn('4CDCE5B25A9FB6F500086870AAB97A3B',catalog['merged'])
        impetus = 'B00501356982E761000373AEE32F2668'
        self.assertEqual(catalog['distinct_visuals'], [impetus])
        self.assertIn(impetus, catalog['unresolved'])
        self.assertNotIn(impetus, catalog['independent'])
        self.assertEqual(catalog['variants'][impetus], [{'quality':'Unknown'}])
        css = (root/'ui/brand-sets/brand-sets.css').read_text('utf8')
        loot = (RAW/'hunter/game system data/juice/loot/lootsystem.juice').read_text('utf-8-sig')
        import re
        for quality in ('Green','Blue','Purple','Orange','GearSet','Prototype'):
            color = re.search(r'myQuality '+quality+r'\s+myColor 0xff([a-f0-9]{6})',loot)[1]
            self.assertIn('.td2-look[data-quality="'+quality+'"] { --look-color: #'+color+';',css)
        entries = {e['id']: e for e in json.loads((root/'publishing/registry.json').read_bytes())['entries']}
        for asset, (origin, _) in sources.items():
            self.assertEqual(entries[asset]['native_image_source'], origin)
            self.assertEqual((root/entries[asset]['source']).read_bytes(), (root/origin).read_bytes())

    def test_equipment_icon_bindings_follow_native_sources(self):
        from tools.asset_import.native_icons import WeaponNative, native_binding
        from tools.damage_simulator import wiki_ui
        from tools.skills.media import Media
        root = wiki_ui.ROOT
        entries = {e['id']: e for e in json.loads(wiki_ui.REGISTRY.read_bytes())['entries']}
        catalog = json.loads((root/'data/equipment/prototypes.json').read_bytes())
        art = json.loads((root/'data/equipment/gear-art.json').read_bytes())
        for uid, binding in art.items():
            row = catalog['items'][uid]
            entry = entries[binding['asset_ref']]
            self.assertEqual(row['asset_ref'], entry['id'])
            self.assertEqual(entry['native_image_source'], 'resources/game/current/' + row['image'])
            self.assertEqual((root / entry['source']).read_bytes(), (root / entry['native_image_source']).read_bytes())
        manifest, _, _ = wiki_ui.build_asset_manifest()
        talents = json.loads(wiki_ui.COMBAT.read_bytes())['data']['talents']
        uid = 'B00501356A46875E00037922C2B385C7'
        (sheet, sid), _ = native_binding(WeaponNative(RAW), {'source':talents[uid]['source'], 'uid':uid})
        self.assertEqual(sid, -936392079)
        self.assertNotIn(sid, Media(root).atlas(sheet, {sid})[2])
        self.assertIsNone(manifest['talents'][uid])
        self.assertEqual(manifest['talents']['346395BC5DF0F6AC0003B6A0421E2DD2'],
                         manifest['sets']['set:346395bc5de1276c000e4372d5e0c1b7'])

    def test_tactical_link_conditions_and_rule_units(self):
        rules = RAW / 'hunter/game system data/juice/talentrules'
        def link(name):
            return (rules / f'talentrule_specialization_{name}.mtalentrules').read_text('utf-8-sig')
        self.assertRegex(link('survivalist_taclink(2)'), r'myModifier 1\.1\s+myTargetAffectedByAnyStatusEffect TRUE')
        self.assertRegex(link('demolitionist_tac_link_deployed_bonus'),
                         r'myAttributeUID 4F5DDEA253E20FD100000E6001905A5C\s+myValue "0\.01 \* talent_specialization_demolitionist_tac_link_damage_boost"')
        sharpshooter = link('tac_link_1(2)')
        self.assertIn('CloserToEnemiesThanSourceIsCondition', sharpshooter)
        self.assertRegex(sharpshooter, r'myAttributeUID 10E5BD55558185C100000891ED2BA4F1\s+myValue talent_specialization_sharpshooter_tac_link_damage_boost')

    def test_regeneration_is_identical_twice_and_matches_saved_bytes(self):
        first = serialize(collect())
        self.assertEqual(first,OUTPUT.read_bytes())
        self.assertEqual(serialize(collect()),first)

    def test_formula_evidence_exact_uid_and_branch_drift(self):
        basis = json.loads(BASIS.read_bytes())
        formulas = json.loads(OUTPUT.read_bytes())['data']['formulas']
        dictionary = {k.lower():[deepcopy(v)] for k,v in formulas.items()}
        for formula in formulas.values():
            lines = (RAW/formula['source']).read_text('utf-8-sig').splitlines()
            self.assertIn(formula['uid'].lower(),lines[formula['line']-1].lower())
        formula_index(dictionary,basis)
        dictionary['clipsizefinal'][0]['branches'].reverse()
        with self.assertRaisesRegex(ValueError,'ClipSizeFinal'):
            formula_index(dictionary,basis)
