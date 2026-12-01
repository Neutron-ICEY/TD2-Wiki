import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from reader_test_html import nodes
from tools.equipment.wikitext import WikiSubset
from tools.skills.catalog import changes
from tools.skills.projection import check_catalog, generated, mod_bonuses, mode_table, projection

ROOT = Path(__file__).resolve().parents[1]


class SkillPagesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((ROOT/'data/skills/records.json').read_bytes())
        cls.registry = json.loads((ROOT/'publishing/registry.json').read_bytes())
        cls.families = {f['name']['zh']: f for f in cls.data['families'].values()}

    def variant(self, family, name):
        return next(v for v in self.families[family]['variants'] if v['name']['zh']==name)

    def reading(self, v, field, mode, tier):
        names = [self.data['attributes'][u]['label']['zh'] for u in v['stats']['attributes']]
        return v['stats']['values'][mode][tier][names.index(field)]

    def test_native_family_graph_and_all_reachable_panel_dimensions(self):
        check_catalog(self.data,self.registry,ROOT)
        self.assertEqual(len(self.families),12)
        variants = [v for f in self.families.values() for v in f['variants']]
        self.assertEqual(len(variants),49)
        self.assertEqual(len({v['boo_uid'] for v in variants}),49)
        for v in variants:
            self.assertEqual([len(v['stats']['values'][m]) for m in ('pve','pvp')],[8,7])
        self.assertEqual(len([v for v in variants if v['tiers']['pvp_override'] is not None]),37)
        self.assertEqual(sum(len(v['stats']['attributes']) for v in variants),266)

    def test_baseline_override_additive_bonus_and_variant_specific_inputs(self):
        shield = self.variant('护盾','堡垒')
        self.assertEqual([round(self.reading(shield,'生命值','pve',i)) for i in (0,6)], [1206586,6032932])
        self.assertEqual(round(self.reading(shield,'生命值','pvp',6)),4826346)
        self.assertEqual([self.reading(self.variant('护盾','突袭者'),'伤害加成（每个敌人）：','pve',i) for i in (0,6)],
                         [.05,.07])
        turret = self.variant('机枪塔','突击')
        self.assertEqual([round(self.reading(turret,'伤害',m,6)) for m in ('pve','pvp')],[26545,7963])
        self.assertEqual(self.reading(self.variant('蜂窝','复苏'),'使用次数','pve',6),7)
        self.assertEqual(self.reading(self.variant('萤火虫','致盲'),'最大目标数','pve',6),9)
        def skill_expertise(v):
            return self.data['attributes'][v['expertise'][0]['attribute']]['label']['zh']
        self.assertEqual(skill_expertise(self.variant('护盾','偏移')),'主动回复')
        self.assertEqual(skill_expertise(self.variant('护盾','突袭者')),'回复')

    def test_ambiguous_native_bonus_keeps_both_effects_and_unknown_cells(self):
        v=self.variant('脉冲','嚎叫')
        self.assertEqual(self.reading(v,'范围','pve',0),20)
        for mode in ('pve','pvp'):
            rows=v['stats']['values'][mode]
            self.assertTrue(all(self.reading(v,'范围',mode,i) is None for i in range(1,len(rows))))
            table=mode_table(v,mode,self.data['attributes'])
            self.assertTrue(any(' / ' in cell for cell in table['rows'][1]))
        self.assertEqual(sum(cell is None for f in self.families.values() for v in f['variants']
                             for rows in v['stats']['values'].values() for row in rows for cell in row),13)

    def test_media_and_item_identity_do_not_merge_reused_graphics(self):
        f=self.families
        self.assertEqual(f['智能掩护']['symbol_ref'],f['黏弹']['symbol_ref'])
        self.assertEqual(len(self.data['media']),171)
        skins=[s for family in f.values() for s in family['skins']]
        self.assertEqual((len(skins),len({s['asset_ref'] for s in skins})),(62,51))
        slots=[slot for family in f.values() for slot in family['sockets'] if slot['slot']!='SkillSkin']
        self.assertEqual(len(slots),30)
        items=[m for s in slots for m in s['mods']]
        self.assertEqual((len(items),sum(m['qualities'] is not None for m in items)),(115,113))
        self.assertEqual(len({v['art_ref'] for family in f.values() for v in family['variants']}),41)

    def test_tier_meter_uses_inventory_space_and_utility_sprite(self):
        meter=self.data['tier_meter']
        self.assertEqual((meter['width'],meter['height'],meter['excluded_unlocks']),(220,10,1))
        self.assertEqual((meter['icon']['width'],meter['icon']['gap'],meter['icon']['sprite_name']),(24,5,'utility'))
        self.assertEqual((meter['equipped'],meter['empty']),([1,1,1,1],[1,1,1,.5]))
        self.assertIn(meter['source'],self.data['contracts'])
        self.assertIn(meter['detail_source'],self.data['contracts'])

    def test_optional_expertise_uses_the_shared_limit_and_keeps_controls(self):
        data=copy.deepcopy(self.data)
        family_id='skill_family:'+self.families['护盾']['uid'].lower()
        variants=data['families'][family_id]['variants']
        variants[0]['expertise']=[]
        with patch('tools.skills.projection.load_base_rules',return_value={'expertise':{'max_level':31}}):
            sources=generated(ROOT,data,self.registry)
        markup=WikiSubset(ROOT,sources=sources).expand('{{技能信息|资料ID='+family_id+'}}',{})
        rails=nodes(markup,'td2-skill-rail-variant')
        self.assertFalse(rails[0].find_all('td2-expertise-card'))
        self.assertTrue(rails[0].find_all('td2-skill-action'))
        for rail in rails[1:]:
            card,=rail.find_all('td2-expertise-card')
            self.assertIn('等级上限：31级',card.text)

    def test_mod_variant_icons_preserve_parentheses_in_the_attribute_name(self):
        family_id='skill_family:'+self.families['护盾']['uid'].lower()
        markup=WikiSubset(ROOT).expand('{{技能信息|资料ID='+family_id+'}}',{})
        mods={row.text.strip():row for row in nodes(markup,'td2-bonus-line')}
        for name,variant in [('伤害加成（每个敌人）','突袭者'),('偏离器伤害','偏移')]:
            icon,=mods[name].find_all('td2-icon')
            self.assertEqual(icon.attrs['title'],variant)
            self.assertIn('|alt='+variant+']]',icon.children[0])
        self.assertFalse(mods['护盾生命值'].find_all('td2-icon'))

    def test_mod_models_resolve_their_own_pool_fixed_effect_and_tree_reward(self):
        items={item['uid']:item for family in self.families.values() for slot in family['sockets'] for item in slot['mods']}
        def bonuses(item):
            return mod_bonuses(item,self.data['attributes'],self.data['attachments'])
        self.assertEqual(sum(bool(bonuses(m)) for m in items.values()),114)
        self.assertFalse(any('随机一项' in line for m in items.values() for line in bonuses(m)))
        literal=items['5D4179F15D14BB4B000339A596734EEC']
        reward=items['346395BC5CE2BEF7000470605C5A0197']
        self.assertEqual(literal['name']['zh'],reward['name']['zh'])
        self.assertEqual(bonuses(literal),['+35% 锥形区尺寸'])
        self.assertIsNone(literal['specialization'])
        self.assertEqual(bonuses(reward),['范围'])
        spec=reward['specialization']
        self.assertEqual(spec['asset_ref'],self.variant('脉冲','女妖')['specialization']['asset_ref'])
        self.assertEqual(sum(bool(m['specialization']) for m in items.values()),12)
        self.assertEqual(bonuses(items['346395BC5DB6DED90006F18E249CBC75']),['护盾生命值'])
        random_mod=items['5B17B22F5BD6E5470002FEFDCC92C0D1']
        random_effect='收起武器回复、护盾生命值、伤害加成（每个敌人）、偏离器伤害'
        self.assertEqual(bonuses(random_mod),[random_effect])
        different={**random_mod,'qualities':{'Green':random_mod['qualities']['Green'],'Orange':reward['qualities']['Orange']}}
        self.assertEqual(bonuses(different),['绿色品质 · '+random_effect,'橙色品质 · 范围'])
        hive=bonuses(items['5B17B22F5BD2B22C0002FBBFDABE7B88'])
        self.assertEqual(len(hive),4)
        self.assertTrue(hive[0].startswith('绿色品质 · +1 刺针蜂窝使用次数'))
        self.assertTrue(hive[-1].startswith('橙色品质 · +4 刺针蜂窝使用次数'))
        self.assertEqual(bonuses(items['5B17B22F5BD80DFE0002FF75F46C65A6']),['+1 最大目标数'])
        self.assertEqual(bonuses(items['346395BC5C4598D8000538394057674E']),['额外迫击弹药'])

    def test_meter_belongs_only_to_the_tier_heading(self):
        family_id='skill_family:'+self.families['蜂窝']['uid'].lower()
        markup=WikiSubset(ROOT).expand('{{技能信息|资料ID='+family_id+'}}',{})
        for tag in ('<details','<summary','<thead','<tbody'):
            self.assertNotIn(tag,markup,'Huiji escapes this element in wikitext')
        self.assertIn('class="td2-models mw-collapsible mw-collapsed"',markup)
        blocks=nodes(markup,'td2-skill-mode')
        self.assertEqual(len(blocks),12)
        for block in blocks:
            stats,=block.find_all('td2-skill-stats-head')
            self.assertEqual(stats.text,'数值')
            heading,=block.find_all('td2-skill-tiers-head')
            self.assertEqual(heading.children[0],'技能分阶')
            meter,=block.find_all('td2-skill-meter')
            self.assertIs(heading.children[1],meter)
            self.assertEqual(len(meter.children),6)
            self.assertFalse(heading.find_all('td2-icon'))

    def test_currency_uses_the_item_definition_sprite_and_tint(self):
        costs=[v['cost'] for f in self.families.values() for v in f['variants'] if v['cost'] and v['cost']['amount']]
        self.assertEqual(len(costs),27)
        self.assertEqual({c['asset_ref'] for c in costs},{'ui-currency-skill-currency'})
        art=self.data['media'][costs[0]['asset_ref']]
        self.assertEqual((art['sprite_id'],art['bounds'],art['conversion'],art['color']),
                         (-905598493,[768,128,896,256],'tinted-mask','0xffff7e00'))

    def test_acquisition_preserves_mission_rewards_guardian_identities_and_unlock_conditions(self):
        catalog,_,_=projection(self.data,self.registry['entries'],30)
        projected={v['id'].upper():v['source'] for f in catalog.values() for v in f['variants']}
        variants=[v for f in self.families.values() for v in f['variants']]
        missions={v['name']['zh']:v for v in variants if v.get('mission')}
        expected={'精准':'大桥封锁线','防固':'大桥封锁线','全息干扰设备':'坟墓','电击陷阱':'地下联通道公园',
                  '炸药':'华尔街','燃烧':'搁浅油轮'}
        self.assertEqual({n:v['mission']['name']['zh'] for n,v in missions.items()},expected)
        for name,v in missions.items():
            self.assertIn(expected[name],projected[v['uid']]['text'])
            if v.get('campaign'):
                self.assertIn(v['campaign']['name']['zh'],projected[v['uid']]['text'])
        self.assertEqual({missions[n]['mission']['reward_uid'] for n in ('精准','防固')},
                         {'6CFEC5E6669137400003CB234D2DC4A9','6CFEC5E6669137790003CB249D290D0E'})
        guardians={v['name']['zh']:v for v in variants if v.get('guardian')}
        bosses={'水蛭蜂窝':'空洞','毒气轰炸机':'秃鹰','战利品系统':'荆棘','黑幕追踪雷':'幽灵','腐蚀陷阱':'泥沼'}
        self.assertEqual({n:v['guardian']['name']['zh'] for n,v in guardians.items()},bosses)
        for name,v in guardians.items():
            self.assertEqual(projected[v['uid']]['text'],'中央公园 · 击败守护者「'+bosses[name]+'」')
        tutorial=self.data['quartermaster']
        self.assertEqual(tutorial['platform']['guid'],'9D0B1D995BD8EEB00003180770026BAA')
        self.assertEqual(tutorial['variant']['guid'],'9D0B1D995BD8EEB200031808F2D38DE1')
        costs=[s for s in projected.values() if 'prefix' in s]
        self.assertEqual(len(costs),27)
        for s in costs:
            self.assertIn('完成技能解锁任务',s['prefix'])
            self.assertIn('任选一个分支',s['prefix'])
            self.assertIn('追加分支',s['prefix'])
            self.assertEqual(s['text'],'国土战略局装备 × 5')
        self.assertEqual([v['name']['zh'] for v in variants if projected[v['uid']]['text']=='获取方式待确认'],['嚎叫'])

    def test_manual_notes_mode_and_multiple_entrances_use_the_real_template(self):
        family=self.families['护盾']
        page='skill_family:'+family['uid'].lower()
        v=self.variant('护盾','堡垒')['uid'].lower()
        markup='{{技能信息|资料ID='+page+'|其他机制=人工补充|天赋脚注:'+v+':PvP=人工注释}}'
        result=WikiSubset(ROOT).expand(markup,{})
        self.assertEqual(result.count('人工注释'),1)
        self.assertIn('group="PvP">人工注释',result)
        self.assertIn('group="PvP"></references>',result)
        self.assertIn('人工补充',result)
        self.assertIn('id="反弹护盾"',result)
        self.assertNotIn('#ifexist',result)
        for title in ('技能-护盾-偏移','反弹护盾'):
            self.assertEqual((ROOT/'wiki/redirects/skills'/(title+'.wiki')).read_text('utf8').strip(),
                             '#REDIRECT [[技能-护盾#偏移]]')

    def test_version_review_tracks_a_single_mode_cell_and_rejects_a_truncated_panel(self):
        v=self.variant('机枪塔','突击')
        changed=copy.deepcopy(v['stats'])
        changed['values']['pvp'][4][1]+=1
        self.assertEqual(changes(v['stats'],changed),['values/pvp/4/1'])
        broken=copy.deepcopy(self.data)
        first=next(iter(broken['families'].values()))['variants'][0]
        first['stats']['values']['pve'][0].pop()
        with self.assertRaisesRegex(ValueError,'Incomplete skill mode matrix'):
            check_catalog(broken,self.registry,ROOT)

    def test_compact_manual_skill_call_with_notes_and_body_keeps_its_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for page in self.registry['entries']:
                uid=page.get('related_entity')
                if page['kind']!='pages' or uid not in self.data['families']:
                    continue
                target=root/page['source']
                target.parent.mkdir(parents=True,exist_ok=True)
                target.write_text('{{技能信息 | 其他机制 = {{TD2文字|文=研究}} | 资料ID = '+uid+' }}\n人工正文','utf8')
            check_catalog(self.data,self.registry,root)
