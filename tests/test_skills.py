import copy
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from reader_test_html import nodes
from tools.equipment.wikitext import WikiSubset
from tools.equipment.admission import Admission
from tools.skills.catalog import changes, expertise_input
from tools.skills.maintenance import enroll
from tools.skills.preview import build as build_preview
from tools.skills.projection import check_catalog, family_page_id, generated, mod_bonuses, mode_table, projection

ROOT = Path(__file__).resolve().parents[1]


class SkillPagesTests(unittest.TestCase):
    def test_expertise_input_tracks_the_single_native_path(self):
        for prefix in ('Runtime', 'Update'):
            path = prefix + '/Max Upgrade Level'
            self.assertEqual(expertise_input(f'  path = "{path}",'), path)
        for text in ('path = "Update/Current Upgrade Level",',
                     'path = "Runtime/Max Upgrade Level",\npath = "Update/Max Upgrade Level",'):
            with self.assertRaises(ValueError):
                expertise_input(text)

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

    def test_all_3990_reviewed_panel_values(self):
        fixture = ROOT/'evidence/skills/build-26862566/panels.tsv'
        expected = {}
        for line in fixture.read_text('utf8').splitlines()[1:]:
            variant, attribute, pve, pvp = line.split('\t')
            expected[variant,attribute] = [float(n) for n in (pve+' '+pvp).split()]
        actual = {}
        for family in self.families.values():
            for variant in family['variants']:
                stats = variant['stats']
                for col,uid in enumerate(stats['attributes']):
                    actual[variant['uid'],uid] = [row[col] for mode in ('pve','pvp') for row in stats['values'][mode]]
        self.assertEqual(len(expected),266)
        self.assertEqual(sum(map(len,expected.values())),3990)
        self.assertEqual(actual,expected)

    def test_howl_combines_only_same_tier_numeric_writes_and_displays_native_radius_precision(self):
        v = self.variant('脉冲','嚎叫')
        modifiers = [24,47,71,96,119,143,229]
        for row,total in zip(v['tiers']['pve'],modifiers,strict=True):
            effect = row['effects']['9E75F5EF69B2AECD000375D912969E80']
            self.assertEqual([c['name'] for c in effect['components']],['Radius','Mark Radius'])
            self.assertEqual(effect['value'],sum(c['value'] for c in effect['components']))
            self.assertAlmostEqual(effect['value']*100,total)
        for mode,geometry,panel in [
            ('pve',[20,24.8,29.4,34.2,39.2,43.8,48.6,65.8],[20,25,29,34,39,44,49,66]),
            ('pvp',[10,12.4,14.7,17.1,19.6,21.9,24.3],[10,12,15,17,20,22,24])]:
            table = mode_table(v,mode,self.data['attributes'])
            self.assertEqual(table['columns'],['标记范围','电击效果持续时间','装甲伤害','神经过载'])
            self.assertEqual([row[0] for row in table['rows']],['—']+['+'+str(n)+'%' for n in modifiers[:len(panel)-1]])
            self.assertEqual([self.reading(v,'范围',mode,i) for i in range(len(panel))],geometry)
            self.assertEqual(table['stats'][1]['values'],list(map(str,panel)))
            self.assertEqual([r['unit'] for r in table['stats']],['秒','米','秒','秒','','%'])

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
        mods={row.text.strip():row for row in nodes(markup,'td2-skill-mod-line')}
        for name,variant in [('伤害加成（每个敌人）','突袭者'),('偏离器伤害','偏移')]:
            icon,=mods[name].find_all('td2-icon')
            self.assertEqual(icon.attrs['title'],variant)
            self.assertEqual((icon.attrs['role'],icon.attrs['aria-label']),('img',variant))
            self.assertIn('|alt=]]',icon.children[0])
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
        self.assertEqual(bonuses(reward),['+15.0% 范围'])
        spec=reward['specialization']
        self.assertEqual(spec['asset_ref'],self.variant('脉冲','女妖')['specialization']['asset_ref'])
        self.assertEqual(sum(bool(m['specialization']) for m in items.values()),12)
        self.assertEqual(bonuses(items['346395BC5DB6DED90006F18E249CBC75']),['+8.0% 护盾生命值'])
        hive=bonuses(items['5B17B22F5BD2B22C0002FBBFDABE7B88'])
        self.assertEqual(hive[0],'+4 刺针蜂窝使用次数')
        for count,color in enumerate(['绿色','蓝色','紫色'],1):
            self.assertIn(f'{color}品质 · +{count} 刺针蜂窝使用次数、+{count} 修复蜂窝使用次数、+{count} 兴奋蜂窝使用次数、+{count} 水蛭蜂窝使用次数',hive)
        self.assertEqual(bonuses(items['5B17B22F5BD80DFE0002FF75F46C65A6']),['+1 最大目标数'])
        self.assertEqual(bonuses(items['346395BC5C4598D8000538394057674E']),['+1 额外迫击弹药'])

    def test_level_40_mods_match_reviewed_specializations_and_orange_ranges(self):
        fixture=json.loads((ROOT/'evidence/skills/build-26862566/mods.json').read_bytes())
        source={m['uid']:m for f in self.families.values() for slot in f['sockets'] for m in slot['mods']}
        def bonuses(uid):
            return mod_bonuses(source[uid],self.data['attributes'],self.data['attachments'])
        self.assertEqual(self.data['attachments']['power_range'],[3358,3777])
        self.assertEqual(set(fixture['specializations']),{k for k,m in source.items() if m['specialization']})
        for uid,line in fixture['specializations'].items():
            self.assertEqual(bonuses(uid),[line],uid)
        groups=fixture['ordinary']
        self.assertEqual(sum(len(g['bonuses']) for g in groups),82)
        checked=set()
        for group in groups:
            for uid in group['models']:
                self.assertNotIn(uid,checked)
                checked.add(uid)
                self.assertEqual(bonuses(uid)[:len(group['bonuses'])],group['bonuses'],uid)
        self.assertEqual(len(checked),101)
        self.assertEqual(checked,{k for k,m in source.items() if m['qualities'] and not m['specialization']})
        catalog,*_=projection(self.data,self.registry['entries'],30)
        visible=[m for f in catalog.values() for slot in f['mods'] for m in slot['models']]
        self.assertEqual(len(visible),113)
        self.assertEqual([m['bonuses'] for m in visible if m['name']=='指向型发射器'],[['+15.0% 范围']])
        self.assertNotIn('Drone Dev Mod',[m['name'] for m in visible])
        self.assertEqual({m['name'] for m in visible if m['availability']=='unconfirmed'},{'碳黑填料','聚苯乙烯浸剂'})
        skins={s['name'] for f in catalog.values() for s in f['skins']}
        self.assertTrue({'Retro - Drone','Retro - Seeker Mine'} <= skins)

    def test_reader_can_precede_an_upgrade_of_the_published_data_module(self):
        source='wiki/modules/TD2技能映射.lua'
        data=(ROOT/source).read_text('utf8').removeprefix('return ')
        previous='local families='+data+'\nfor _,f in pairs(families) do f.tier_note_id=nil; f.mod_level=nil end\nreturn families'
        reader=WikiSubset(ROOT,sources={source:previous})
        family='skill_family:'+self.families['萤火虫']['uid'].lower()
        markup=reader.expand('{{技能信息|资料ID='+family+'}}',{})
        self.assertEqual(len(nodes(markup,'td2-skill-variant')),3)
        self.assertNotIn('级 · 橙色品质',markup)

    def test_variant_sources_and_separate_tier_meter(self):
        family_id='skill_family:'+self.families['蜂窝']['uid'].lower()
        markup=WikiSubset(ROOT).expand('{{技能信息|资料ID='+family_id+'}}',{})
        for tag in ('<details','<summary','<thead','<tbody'):
            self.assertNotIn(tag,markup,'Huiji escapes this element in wikitext')
        self.assertIn('class="td2-skill-models mw-collapsible mw-collapsed"',markup)
        self.assertIn('40 级 · 橙色品质',markup)
        variants=nodes(markup,'td2-skill-variant')
        self.assertEqual(len(variants),6)
        for variant in variants:
            self.assertEqual(len(variant.find_all('td2-skill-source')),1)
        blocks=nodes(markup,'td2-skill-mode')
        self.assertEqual(len(blocks),12)
        for block in blocks:
            stats,=block.find_all('td2-skill-stats-head')
            self.assertEqual(stats.text,'数值分阶 0')
            heading,=block.find_all('td2-skill-tiers-head')
            self.assertEqual(heading.children[0],'技能分阶')
            meter,=block.find_all('td2-skill-meter')
            bar,=block.find_all('td2-skill-tierbar')
            self.assertIs(bar.children[0],meter)
            self.assertFalse(heading.find_all('td2-skill-meter'))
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
        howl=self.variant('脉冲','嚎叫')
        self.assertEqual(howl['pickup']['reward_uid'],'9E75F5EF698D9B940003741DEE8D3FD1')
        self.assertEqual(projected[howl['uid']]['text'],'任务 · 中央公园，拾取嚎叫')
        self.assertTrue(all(s['text']!='—' for s in projected.values()))

    def test_controls_follow_only_the_verified_deployment_actions(self):
        catalog,_,_=projection(self.data,self.registry['entries'],30)
        shown={v['name']:[(r['name'],r['prompt']) for r in f['controls']+v['controls']] for f in catalog.values() for v in f['variants']}
        self.assertTrue(all(shown.values()))
        self.assertEqual(shown['嚎叫'],[('脉冲','')])
        self.assertEqual(shown['黑幕追踪雷'],[('近距部署','[双击]'),('远距部署','瞄准＋'),('设置目标','瞄准＋'),('撤回','[双击]'),('拆解','[按住]')])
        self.assertEqual(shown['守卫'],[('部署',''),('拆解','[按住]'),('瞄准友方','瞄准＋'),('撤回','[双击]')])
        self.assertEqual(shown['毒气轰炸机'],[('部署',''),('拆解','[按住]'),('标记终点','瞄准＋')])
        for family,name in [('脉冲','嚎叫'),('追踪地雷','黑幕追踪雷'),('无人机','守卫'),('无人机','毒气轰炸机')]:
            v=self.variant(family,name)
            self.assertEqual(v['controls'],[])
            self.assertIn('raw_files/'+v['deployment_controls']['graph'],self.data['inputs'])
            self.assertIn('raw_files/'+v['deployment_controls']['source'],self.data['inputs'])

    def test_firefly_ui_gate_and_inactive_drone_battery_roll_are_separate(self):
        firefly=self.families['萤火虫']
        self.assertEqual({v['tiers']['required_attribute'] for v in firefly['variants']},{'5D4179F15BF8159B00032BAF3B315493'})
        ui,=firefly['ui_tier_attributes']
        self.assertEqual(self.data['attributes'][ui]['formula'],'SkillPowerFireflyFinal')
        inactive='F34855CA5CB88E4B00072FD56CD900BD'
        slot,=[slot for f in self.families.values() for slot in f['sockets'] if slot.get('inactive_attributes')]
        self.assertEqual(slot['inactive_attributes'],[inactive])
        self.assertEqual(slot['panel_links'][inactive],[])

    def test_distinct_native_modifiers_and_units_have_reader_meanings(self):
        attrs=self.data['attributes']
        def table(f,v):
            return mode_table(self.variant(f,v),'pve',attrs)
        firefly=table('萤火虫','瞬发')
        self.assertIn('最大目标数（瞬发）',firefly['columns'])
        self.assertIn('最大目标数（平台）',firefly['columns'])
        self.assertEqual(next(a for a in firefly['stats'] if a['name']=='速度')['unit'],'倍')
        drone=table('无人机','轰击')
        self.assertEqual(drone['rows'][-1][drone['columns'].index('爆炸范围')],'+5米')
        shield={a['name']:a for a in table('护盾','突袭者')['stats']}
        self.assertEqual(shield['PvP 承受伤害修改器']['unit'],'倍')
        self.assertEqual(shield['增益效果角度']['unit'],'°')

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
        by_title={r['title']:r for r in self.registry['entries']}
        for title in ('技能/护盾/偏移','反弹护盾'):
            entry=by_title[title]
            self.assertEqual((ROOT/entry['source']).read_text('utf8').strip(),'#REDIRECT [[技能/护盾#偏移]]')

    def test_enrollment_reuses_original_source_and_gives_new_entries_id_filenames(self):
        family=copy.deepcopy(self.families['护盾'])
        data={'families':{'skill_family:'+family['uid'].lower():family}}
        uid=family_page_id(family)
        page=next(copy.deepcopy(r) for r in self.registry['entries'] if r['id']==uid)
        page['source']='wiki/pages/skills/kept-manual.wiki'
        registry={'entries':[page]}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            manual=root/page['source'];manual.parent.mkdir(parents=True)
            manual.write_bytes('人工正文\n'.encode())
            with patch('tools.skills.maintenance.Admission.load',return_value=Admission.load(ROOT)),patch('tools.skills.maintenance.generated',return_value={}):
                writes=enroll(data,SimpleNamespace(entries={},payloads={}),registry,root)
            self.assertEqual(manual.read_text('utf8'),'人工正文\n')
            self.assertNotIn(page['source'],writes)
            self.assertIn('wiki/pages/skills/skill-index.wiki',writes)
            entrances=[e for e in registry['entries'] if e['kind']=='redirects']
            self.assertTrue(entrances)
            for e in entrances:
                self.assertEqual(e['source'],'wiki/redirects/skills/'+e['id']+'.wiki')
                if e['id'].startswith('skill-variant-'):
                    self.assertTrue(e['title'].startswith('技能/护盾/'))
            self.assertIn('反弹护盾',{e['title'] for e in entrances})

    def test_skill_models_and_effects_require_their_own_admission(self):
        for kind in ('mod','skin'):
            data=copy.deepcopy(self.data)
            families=data['families'].values()
            row=(next(s for f in families for s in f['skins']) if kind=='skin' else
                 next(m for f in families for slot in f['sockets'] for m in slot['mods'] if not m.get('availability')))
            uid=row['uid']
            policy=Admission.load(ROOT)
            policy.reviews[uid]={'status':'excluded'}
            with self.subTest(kind=kind),self.assertRaisesRegex(ValueError,'excluded: '+uid):
                projection(data,self.registry['entries'],30,admission=policy)
            row['uid']='A'*32
            policy.legacy.add(row['uid'])
            with self.subTest(kind=kind),self.assertRaisesRegex(ValueError,'pending: '+row['uid']):
                projection(data,self.registry['entries'],30,admission=policy)

    def test_untranslated_skill_marker_and_historical_variant_anchor_follow_the_same_uid(self):
        data=copy.deepcopy(self.data)
        fkey='skill_family:'+self.families['护盾']['uid'].lower()
        family=data['families'][fkey]
        v=family['variants'][0]
        old_english=v['name']['en']+' Test';zh=v['name']['zh']
        v['name']['en']=old_english
        old_fragment=old_english.replace(' ','_')
        review={'status':'live','version':'Y8S2','release_evidence':'正式服库存样本','name_status':'untranslated',
                'name_guid':'A'*32,'english':old_english,'name_evidence':'原件对照'}
        policy=Admission.load(ROOT)
        policy.reviews[v['uid']]=review
        v['name']['zh']=''
        registry=copy.deepcopy(self.registry)
        data_source=next(r['source'] for r in registry['entries'] if r['id']=='skill-data')
        with patch('tools.skills.projection.Admission.load',return_value=policy):
            projected=generated(ROOT,data,registry)
        html=WikiSubset(ROOT,sources=projected).expand('{{技能信息|资料ID='+fkey+'}}',{})
        self.assertIn('id="'+old_fragment+'"',html)
        self.assertIn('[[#'+old_fragment+'|'+old_english+']]',html)
        variant=next(r for r in registry['entries'] if r['id']=='skill-variant-'+v['uid'].lower())
        self.assertEqual(projected[variant['source']],'#REDIRECT [[技能/护盾#'+old_fragment+']]\n')
        self.assertIn('暂用英文名的页面',html)
        v['name']['zh']=zh
        review.update(name_status='official',chinese=zh,legacy_anchors=[old_english])
        with patch('tools.skills.projection.Admission.load',return_value=policy):
            corrected=generated(ROOT,data,registry)
        self.assertNotEqual(corrected[data_source],projected[data_source])
        html=WikiSubset(ROOT,sources=corrected).expand('{{技能信息|资料ID='+fkey+'}}',{})
        self.assertIn('id="'+zh+'"',html)
        self.assertIn('id="'+old_fragment+'"',html)
        self.assertEqual(corrected[variant['source']],'#REDIRECT [[技能/护盾#'+zh+']]\n')
        self.assertNotIn('暂用英文名的页面',html)
        review.update(status='pending')
        with self.assertRaisesRegex(ValueError,'Player catalog pending'):
            projection(data,registry['entries'],30,admission=policy)

    def test_specialization_icon_sits_on_the_variant_head_card_and_navbox_links_the_index(self):
        fkey='skill_family:'+self.families['脉冲']['uid'].lower()
        projected=generated(ROOT,self.data,self.registry)
        html=WikiSubset(ROOT,sources=projected).expand('{{技能信息|资料ID='+fkey+'}}',{})
        tabs=html.split('<div class="td2-skill-tabs',1)[1].split('<div class="td2-skill-variant"',1)[0]
        self.assertNotIn('td2-navbox-slot-watermark',tabs)
        banshee=self.variant('脉冲','女妖')
        head=html.split('id="女妖"',1)[1].split('td2-skill-overview',1)[0]
        spec=head.split('<span class="td2-skill-inspector-spec"',1)[1]
        self.assertTrue(spec.startswith(' role="img" aria-label="'+banshee['specialization']['name']['zh']+'"'))
        self.assertEqual(head.count('td2-skill-inspector-spec'),1)
        scanner=html.split('id="扫描"',1)[1].split('td2-skill-overview',1)[0]
        self.assertNotIn('td2-skill-inspector-spec',scanner)
        nav=next(text for path,text in projected.items() if path.endswith('TD2技能导航.wiki'))
        self.assertIn('<h2 class="td2-navbox-heading">[[游戏资料/技能|技能导航]]</h2>',nav)

    def test_preview_reuses_ids_for_same_leaf_and_resolves_qualified_and_short_links(self):
        families={'skill_family:'+self.families[n]['uid'].lower():self.families[n] for n in ('脉冲','护盾')}
        registry=copy.deepcopy(self.registry)
        ids={family_page_id(f) for f in families.values()}
        selected=[]
        for r in registry['entries']:
            if r['id'] in ids:
                r['title']='技能/'+r['related_entity'][-5:]+'/同尾'
            if r['id'] in ids|{'skill-index','skill-reader'} or r['kind']=='redirects' and r['related_entity'] in families:
                selected.append(r)
        pairs={r['related_entity']:r for r in selected if r['id'] in ids}
        sources={}
        for r in selected:
            if r['kind']=='redirects':
                frag=(ROOT/r['source']).read_text('utf8').partition('#REDIRECT [[')[2].partition('#')[2].split(']]')[0]
                sources[r['source']]=('#REDIRECT [['+pairs[r['related_entity']]['title']+'#'+frag+']]\n').encode()
        links={}
        def render(raw,directory,urls,**kwargs):
            links.update(urls)
            return '<h2>章节</h2>'
        with tempfile.TemporaryDirectory() as tmp,patch('tools.skills.preview.render',side_effect=render):
            output=Path(tmp)/'preview'
            self.assertEqual(build_preview(ROOT,output,{'families':families,'media':{}},{'entries':selected},sources),3)
            self.assertEqual({f.name for f in output.glob('*.html')},{'index.html'}|{i+'.html' for i in ids})
            self.assertEqual(len({links[p['title']] for p in pairs.values()}),2)
            self.assertEqual(links['技能/护盾/偏移'],links['反弹护盾'])
            self.assertIn('#',links['反弹护盾'])
            self.assertTrue((output/links['反弹护盾'].split('#')[0]).is_file())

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
