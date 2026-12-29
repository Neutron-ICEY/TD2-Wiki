from collections import Counter
import json
from pathlib import Path
import unittest
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import struct

from tools.equipment.prototypes.catalog import RECORDS
from tools.equipment.prototypes.localization import bindings, display_text, embedded_english, localized_texts, SUPPLEMENTS
from tools.equipment.prototypes.generation import config_index, resolved_pool
from tools.equipment.prototypes.source import GEN, Source, target
from tools.equipment import native_tree as tree
from tools.game_resources import consumed_build
from tools.skills.catalog import provenance
from tools.skills.native import block,identity


ROOT = Path(__file__).resolve().parents[1]


class PrototypeRelations(unittest.TestCase):
    def test_embedded_name_ends_before_metadata_closing_brace(self):
        self.assertEqual(embedded_english(r'"text = \"Tactical AUG A3P\"}"'), 'Tactical AUG A3P')
        self.assertEqual(embedded_english(r'"text = \"{0}\""'), '{0}')
        self.assertEqual(embedded_english(r'"text = \"Name\", type = 0"'), 'Name')

    @classmethod
    def setUpClass(cls):
        cls.db = json.loads((ROOT/RECORDS).read_bytes())

    def test_player_and_discovery_identities(self):
        db = self.db
        crafting = json.loads((ROOT/'data/equipment/crafting.json').read_bytes())
        self.assertEqual(set(crafting['items']),db['items'].keys()|db['excluded'].keys())
        self.assertFalse(db['items'].keys() & db['discovery']['qualityListed'].keys())
        for uid,item in db['items'].items():
            self.assertEqual(crafting['items'][uid]['record_id'],item['recordId'])
            config = db['configs'][item['config']]
            if config['primaryRange']:
                self.assertIn(config['primaryRange'],db['primaryRanges'])
            self.assertIn(config['attributeSlots'],db['slotGroups'])
            talents = db['slotGroups'][config['talentSlots']]['slots']
            self.assertEqual(sum(bool(s.get('isAugment') and not s.get('isRemoved')) for s in talents),1)
            self.assertTrue(item['asset_ref'], uid)

    def test_schematics_effects_and_acquisition_references(self):
        db = self.db
        self.assertEqual(set(db['replacementTalents']),{r['replaceTalent'] for r in db['layouts'].values() if r['replaceTalent']})
        for layout in db['layouts'].values():
            self.assertTrue(layout['sourceInfo'])
            self.assertLessEqual(set(layout['sourceInfo']),db['system']['sourceInfo'].keys())
            self.assertTrue(db['sprites'][layout['sprite']]['asset_refs'])
            for op in layout['add']+layout['replace']:
                self.assertIn(op['attribute'],db['attributes'])
        loot = db['acquisition']
        for row in loot['caches'].values():
            self.assertLessEqual(set(row['lootTables']),loot['lootTables'].keys())
        self.assertIn(loot['npcLoot']['table'],loot['lootTables'])
        for talent in db['augments'].values():
            self.assertIn(talent['script']['graph'],db['graphs'])
            self.assertTrue(db['sprites'][talent['sprite']]['asset_refs'])
            for branch in talent['branches'].values():
                for p in branch['parameters']:
                    self.assertIn(p['attribute'],db['attributes'])
                    self.assertEqual(len(p['levelValues']),db['system']['xp']['myPrototypeMaxLevel'])

    def test_reviewed_roll_and_acquisition_scopes(self):
        db = self.db
        self.assertEqual(db['build'],'27507516')
        self.assertEqual(Counter(v['layoutType'] for v in db['items'].values()),{'BrandSet':391,'GearSet':180,'Weapon':288})
        self.assertNotIn('40EFA9D56A9ECB1E000395BAEE0D0B53', db['items'])
        self.assertIn('BFAAA1FC5E2073C30006D283723D0A21', db['items'])
        self.assertTrue(any(path.endswith('/player_gear_mtx_y8s4_jokull_headgear.mitem') for path in db['inputs']))
        self.assertEqual(len(db['augments']),9)
        self.assertEqual(len(db['layouts']),177)
        jackpot, = [v for v in db['layouts'].values() if v['name']['en']=='Jackpot']
        self.assertEqual([(v['pve'],v['pvp']) for v in jackpot['replace']],[(0.135,0.12),(0.068,0.06)])
        critical = [p['rolls']['4F5DDEA253EB6DD100001F292673DC62'] for p in db['attributePools'].values()
                    if '4F5DDEA253EB6DD100001F292673DC62' in p.get('rolls',{})]
        self.assertTrue(any(r['displayEndpoints']==['12','18'] for r in critical))
        self.assertEqual(len(db['inputs']),sum(b['files'] for b in db['provenance']['batches'].values()))

    def test_laboratory_uses_the_high_power_curve_for_both_prototype_endpoints(self):
        from tools.equipment.weapon_damage import f32
        from tools.equipment.prototypes.values import display
        displays = set()
        for pool in self.db['attributePools'].values():
            for uid, roll in pool.get('rolls', {}).items():
                low, high = roll['powerEndpoints']
                q, terminal = map(f32, (roll['qualityModifier'], roll['prototypeMax']))
                bounds = [f32((high if terminal > 0 else low) * q), f32(high * max(q, terminal))]
                self.assertEqual(roll['rollEndpoints'], bounds)
                self.assertEqual(roll['rangeQueryEndpoints'], bounds)
                definition = self.db['attributes'][uid]
                self.assertEqual(roll['displayEndpoints'], [display(x, definition) for x in bounds])
                displays.add((definition['key'], *roll['displayEndpoints']))
        self.assertTrue({('ArmorGearFlatBonus','170000','255001'), ('WeaponDamageModBonus','15','22.5'),
                         ('WeaponCriticalHitDamageFlatBonus','12','18'), ('SkillPowerFlatBonus','1.5','1.5')} <= displays)

    def test_all_schematic_operations_and_rendered_percentiles(self):
        from tools.equipment.lua import LuaBoundary
        from wiki_subset import WikiSubset
        layouts = list(self.db['layouts'].values())
        self.assertEqual([sum(len(l[k]) for l in layouts) for k in ('add','replace','replaceValues')], [51,42,17])
        self.assertEqual(sum(bool(l['replaceTalent']) for l in layouts),114)
        self.assertEqual(sum(v['coreOnly'] for l in layouts for v in l['replace']),6)
        calibrated = [l for l in layouts if l['replaceValues']]
        self.assertEqual((len(calibrated),sum(bool(l['replace']) for l in calibrated)),(13,8))
        self.assertEqual(Counter((v['pvp'],v['pvpAuthored']) for l in calibrated for v in l['replaceValues']),
                         {(0,True):15,(0,False):2})
        html = LuaBoundary(WikiSubset(ROOT)).invoke('TD2原型方案','schematics',{})
        self.assertEqual(html.count('id="schematic-'),177)
        self.assertEqual(html.count('主属性替换为'),6)
        self.assertEqual(html.count('条属性至原型范围的'),13)
        for text in ('3 条属性至原型范围的','255,001','1.5','100%','80%','70%'):
            self.assertIn(text,html)
        self.assertNotIn('数值比例',html)

    def test_simplified_chinese_bindings_and_review(self):
        db = self.db
        missing = {b['guid'] for b in bindings({k:v for k,v in db.items() if k!='localization'}) if not b['zh']}
        self.assertEqual(len(db['layouts']),sum(bool(r['name']['zh']) for r in db['layouts'].values()))
        supplements = json.loads((ROOT/SUPPLEMENTS).read_bytes())['strings']
        self.assertLessEqual(missing,db['localization'].keys())
        for guid in missing:
            row = db['localization'][guid]
            if row['status']=='machine':
                self.assertEqual((row['officialZh'],row['en']),(None,supplements[guid][0]))
                self.assertEqual(display_text(db,{'guid':guid})['text'],'[机器翻译]'+supplements[guid][1])
            elif row['status']=='official':
                self.assertEqual(display_text(db,{'guid':guid})['text'],row['officialZh'])
            else:
                self.assertIsNone(row['text'])
        self.assertEqual(sum('/simplifiedchinese/' in p and '.locpack' in p for p in db['inputs']),6)
        for uid,label in db['attributeLabels'].items():
            if label['status']=='machine-label':
                self.assertEqual(display_text(db,uid)['status'],'machine-label')
                self.assertIsNone(db['attributes'][uid]['label'])
                self.assertEqual(display_text(db,uid,'en')['status'],'native-key')

    def test_changed_english_disables_translation_and_native_pack_wins(self):
        guid = '1EAD79866AFAE27E000C9B842B3732D0'
        with TemporaryDirectory() as temp:
            root = Path(temp)
            packs = root/'hunter/localization/packages/simplifiedchinese'
            packs.mkdir(parents=True)
            binding = dict(guid=guid,en='New text',zh=None)
            game = SimpleNamespace(raw=root,paths=set(),bound_texts={guid:binding})
            def snapshot():
                return {'localization':localized_texts(game,{guid:['Old text','旧译']},[binding])}
            self.assertEqual(snapshot()['localization'][guid]['status'],'source-changed')
            self.assertEqual(display_text(snapshot(),binding),dict(text='New text',language='en',status='english-fallback'))
            for official in ('官方文本','修订文本'):
                raw = official.encode()
                (packs/'menus.locpackbin').write_bytes(struct.pack('<IIQQiH',2,1,int(guid[:16],16),int(guid[16:],16),1,len(raw))+raw+b'\0\0')
                self.assertEqual(display_text(snapshot(),binding),dict(text=official,language='zh',status='official'))
            (packs/'barks.locpack').write_text(guid+',1,不一致,\n',encoding='utf8')
            with self.assertRaisesRegex(ValueError,'Conflicting native'):
                snapshot()

    def test_outside_pool_identity_and_quality_inheritance(self):
        db = self.db
        self.assertEqual(db['build'],'27507516')
        uid = '3797E3755B885C61000239B175F90E8D'
        attr = db['attributes'][uid]
        self.assertEqual((attr['bonus'],attr['formula']),('Percentage','0'))
        self.assertIn('3797E3755B74371C000290C55B63DBC0',attr['consumers'])
        self.assertFalse(any(uid in p.get('rolls',{}) for p in db['attributePools'].values()))
        self.assertFalse(db['unresolvedSlots'])
        groups = [g for g in db['slotGroups'].values() if any(s.get('preset')==uid for s in g['slots'])]
        self.assertEqual({g['quality'] for g in groups},{'Orange','Prototype'})
        for g in groups:
            self.assertEqual(g['definition'],'player_gear_chest_w_01_config')
            self.assertEqual(len(g['slots']),4)
            self.assertEqual(g['slots'][2]['generationStatus'],'skipped-unmatched-preset')
            self.assertEqual(g['slots'][1]['pools'],g['slots'][2]['pools'])
            self.assertEqual(g['slots'][1]['pools'],g['slots'][3]['pools'])
        lineages=[r['presetLineage'] for r in db['configs'].values() if 'presetLineage' in r]
        self.assertEqual(len(lineages),5)
        for chain in lineages:
            self.assertEqual([n['definition'] for n in chain[-2:]],['player_gear_chest_w_01_config','ChestBase'])
            self.assertEqual(chain[-2]['declares'],['myAttributeSlots'])
            if len(chain)==3:
                self.assertEqual(chain[0]['declares'],['myTalentSlots'])
        sources = db['presetParameterSources'][uid]
        def values(talent):
            return {mode:next(p['value'] for p in params if p['attribute']==uid)
                    for mode,params in talent['parameters'].items()}
        self.assertEqual(values(sources['3797E3755B7466BC0001F41AEF3A02EB']),{'default':.08,'PvP':.05})
        self.assertEqual(values(sources['5D4179F15D7A31EC00074137A9D7AC19']),{'default':.10,'PvP':.06})

    def test_compare_native_nonzero_presets_across_current_qualities(self):
        game = Source(ROOT,{})
        if not (game.raw/GEN/'configs').is_dir():
            self.skipTest('Local game definitions required for a native quality comparison')
        version = tree.item_generation_version(game.native)
        _,configs = config_index(game,version)
        pools = {}
        for path in game.raw.glob(GEN+'attributelists/*'+version+'.mitemgenerationattributelists'):
            doc = game.read(path.relative_to(game.raw).as_posix())
            for n in doc['children']:
                if n['header'].startswith('AttributeListContainer '):
                    pools[identity(n)] = {'uids':{tree.prop(r,'myAttribute') for r in block(n,'myAttributes')['children']}}
            for line,_ in doc['properties']:
                if line.startswith('AttributeListContainer '):
                    pools[identity({'header':line})] = {'alias':target(line)}
        misses,checked = [],0
        for path in {src for src,_ in configs}:
            for q in tree.walk(game.read(path)):
                if not q['header'].startswith('QualityAttributeSlots '):
                    continue
                for slot in block(q,'mySlots')['children']:
                    preset = tree.prop(slot,'myPresetAttribute')
                    if not preset or preset=='0'*32:
                        continue
                    checked += 1
                    declared = [target(line) for line,_ in block(slot,'myPossibleAttributeLists')['properties']]
                    if not any(preset in resolved_pool(pools,uid)['uids'] for uid in declared):
                        misses.append((tree.prop(q,'myQuality'),slot['line'],preset))
        # The installed library may be ahead of the approved catalog.
        proof = provenance(ROOT, game.paths | {'raw_files/' + tree.GENERATION_VERSIONS})
        build = consumed_build(proof['batches'])
        counts = {'26862566': 2322, '27309401': 2324, '27507516': 2324}
        self.assertIn(build, counts, 'Review native preset coverage for this build')
        self.assertEqual(checked, counts[build])
        self.assertEqual(sorted(misses),[(q,line,'3797E3755B885C61000239B175F90E8D')
                                         for q,line in [('Orange',5177),('Prototype',5222)]])
