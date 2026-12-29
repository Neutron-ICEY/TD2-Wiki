import re
import unittest
from tools.equipment.weapons_native import ROOT, WEAPON_CLASS_ICONS
from tools.equipment.weapons import check_title, hosted, named_entry_id, named_redirects, navigation
from tools.equipment.lua import LuaBoundary
from tools.equipment.wikitext import WikiSubset
from tools.identity import read_json, asset
from tools import identity
from tools.brand_sets.icons import weapon_talent_icons
from reader_test_html import weapon_unit
from tools.equipment.preview import weapon_headlines
from reader_test_html import ProjectedHTML


class WeaponsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mapping=read_json(ROOT/'data/equipment/native-map.json')['weapons']
        cls.bindings={b['name']:b for e in cls.mapping for b in e['items']}
        cls.database=read_json(ROOT/'data/equipment/records.json')['entities']
        cls.wiki=WikiSubset(ROOT)

    def test_public_weapon_maxima_require_native_pool_evidence(self):
        for entity in self.database.values():
            for record in entity.get('collections', {}).get('武器型号资料', {}).get('rows', []):
                model = record['data']
                for roll in model['attributes']:
                    with self.subTest(uid=model['装备UID'], attribute=roll.get('id')):
                        self.assertNotIn('reference_field', roll)
                        if 'maximum' in roll:
                            self.assertTrue(roll['native_roll']['pools'])
                            self.assertRegex(roll['native_roll']['generation'], r'^code1_data[0-9]+$')

    def test_removed_native_talent_does_not_reappear_in_either_mode(self):
        owner = 'weapon_4cdce5b25d822df500034910eb268d71'
        entity = next(row for row in self.database.values() if any(
            effect.get('所属装备') == owner for effect in row['effects']))
        talents = [effect['效果ID'].removeprefix(owner + '_') for effect in entity['effects'] if effect.get('所属装备') == owner]
        self.assertEqual(talents, ['0b88a6bc5e259cd600064dd608feb35d'] * 2)

    def test_fixed_talent_images_match_the_shared_uid_catalog_in_both_modes(self):
        icons=weapon_talent_icons(ROOT)
        checked=set()
        for entity in self.database.values():
            if entity['template']!='武器信息':
                continue
            for effect in entity['effects']:
                uid=effect['效果ID'].removeprefix(effect['所属装备']+'_')
                key='weapon_talent_'+uid
                self.assertEqual(effect['图标'],key if key in icons else '',(entity['page_title'],effect['模式'],uid))
                if key in icons and key not in checked:
                    image=self.wiki.template('TD2图标',{'类别':'talent','键':key,'用途':'optional'})
                    self.assertIn('File:'+icons[key]['wiki_file']+'|link=',image)
                    checked.add(key)
        self.assertIn('weapon_talent_9e75f5ef67ecfa05000d5f4eef038497',checked)

    def test_all_navigation_targets_and_registered_images(self):
        text=navigation();targets=re.findall(r'data-target="([^"]+)"',text)
        self.assertEqual(re.findall(r'<h2[^>]*>(.*?)</h2>', text), ['[[游戏资料/武器|武器导航]]'])
        self.assertIn('class="td2-navbox-heading">特有武器</div>', text)
        self.assertEqual(len(targets),len(set(targets)))
        entities={e['page_title']:e for e in self.database.values() if e['template']=='武器信息'}
        count=0
        for target in targets:
            title,_,anchor=target.partition('#');e=entities[title]
            rows=[r['data'] for r in e['collections']['武器型号资料']['rows']]
            if anchor:self.assertIn(anchor,[r['装备名称'] for r in rows[1:]])
            count+=1
        self.assertEqual(count,sum(len(e['items']) for e in self.mapping))
        for e in self.mapping:
            for b in e['items']:
                if b.get('asset_ref'):self.assertTrue((ROOT/asset(b['asset_ref'])['source']).is_file())
        self.assertNotIn('#ifexist',text)

    def test_canonical_weapon_titles_and_named_entrances(self):
        prefixes={'normal':'常规武器/','named':'常规武器/','exotic':'奇特武器/','signature':'特有武器/'}
        entrances={r['id']:r for r in identity.registry(ROOT) if r['kind']=='redirects' and r.get('generator')=='tools/equipment/weapons.py@v1'}
        expected=set()
        for entity_id, entity in self.database.items():
            if entity['template']!='武器信息':continue
            models=[record['data'] for record in entity['collections']['武器型号资料']['rows']]
            main,=(m for m in models if not hosted(m))
            self.assertEqual(entity['page_title'],prefixes[main['kind']]+main['装备名称'])
            for m in models:
                if not hosted(m):continue
                key=named_entry_id(m)
                self.assertNotIn(key,expected)
                expected.add(key)
                entry=entrances[key]
                self.assertEqual(entry['related_entity'],entity_id)
                name=m['装备名称']
                self.assertEqual(entry['title'],('常规武器/' if name in ('煽动者','阿基里斯','火种') else '')+name)
                self.assertEqual((ROOT/entry['source']).read_text('utf8'),'#REDIRECT [['+entity['page_title']+'#'+m['装备名称']+']]\n')
        self.assertEqual(entrances.keys(),expected)
        self.assertEqual(len(expected),114)

    def test_specialization_sidearms_are_named_with_or_without_a_base_version(self):
        nav=navigation()
        rows={r['data']['装备名称']:(e['page_title'],r['data']) for e in self.database.values()
              for r in e.get('collections',{}).get('武器型号资料',{}).get('rows',[])}
        for name,page in [('火种','双短管霰弹枪'),('精准射手 93R','93R'),('生存专家 D50','D50'),
                          ('Maxim 9','Maxim 9'),('犀牛左轮手枪特殊版','犀牛左轮手枪特殊版'),('P320 XCompact','P320 XCompact')]:
            with self.subTest(name=name):
                title,model=rows[name]
                self.assertEqual((title,model['kind']),('常规武器/'+page,'named'))
                self.assertEqual(hosted(model),name!=page)
                target=title+('#'+name if name!=page else '')
                self.assertIn('data-target="'+target+'"',nav)

    def test_named_weapon_sections_have_one_heading_fragment_on_each_registered_host(self):
        from collections import Counter
        from html.parser import HTMLParser
        class Ids(HTMLParser):
            def handle_starttag(self, tag, attrs):
                value=dict(attrs).get('id')
                if value: self.counts[value]+=1
        wiki=WikiSubset(ROOT,sources={'wiki/templates/TD2武器导航.wiki':''})
        count=hosts=0
        for entity in self.database.values():
            rows=entity.get('collections',{}).get('武器型号资料',{}).get('rows',[])
            names=[r['data']['装备名称'] for r in rows if hosted(r['data'])]
            if not names:continue
            hosts+=1
            rendered=weapon_headlines(wiki.expand((ROOT/entity['source']).read_text('utf8'),{}))
            host=Ids();host.counts=Counter();host.feed(rendered)
            dom=ProjectedHTML(rendered).root
            by_name={node.text:node for node in dom.find_all('td2-brand-name-zh') if node.tag=='h3'}
            self.assertEqual(set(names),set(by_name),entity['page_title'])
            for name in names:
                fragment='_'.join(name.split())
                self.assertEqual(host.counts[fragment],1,(entity['page_title'],name))
                self.assertEqual([n.attrs.get('id') for n in by_name[name].find_all('mw-headline')],[fragment])
            count+=len(names)
        self.assertEqual((hosts,count),(93,114))

    def test_title_qualifiers_do_not_hide_duplicate_named_sections(self):
        base = {'kind':'normal','装备名称':'基准','装备UID':'AA'}
        named = {'kind':'named','装备名称':'同名','英文原名':'First','装备UID':'BB','base_uid':'AA'}
        check_title('常规武器/同名（First）', named)
        check_title('同名',named)
        for title in ('具名武器-同名','奇特武器/同名','同名（）','同名（ ）','同名（步枪）'):
            with self.subTest(title=title), self.assertRaises(ValueError):
                check_title(title,named)
        models = [base,named,{**named,'装备UID':'CC','英文原名':'Second'}]
        entities = {'weapon:aa':{'template':'武器信息','page_title':'常规武器/基准',
                    'collections':{'武器型号资料':{'rows':[{'data':m} for m in models]}}}}
        registry = {'entries':[{'kind':'redirects','id':named_entry_id(m),'source':'wiki/redirects/weapons/'+m['装备UID']+'.wiki',
                     'generator':'tools/equipment/weapons.py@v1','related_entity':'weapon:aa','title':'同名（'+m['英文原名']+'）'}
                     for m in models[1:]]}
        with self.assertRaisesRegex(ValueError,'Duplicate named weapon anchor'):
            named_redirects(entities,registry)

    def test_weapon_records_share_the_identity_validator(self):
        report=identity.validate(check_bytes=False)
        self.assertEqual(report['entities'],len(self.database))

    def test_navigation_uses_talents_and_weapon_classes(self):
        text=navigation()
        self.assertEqual(len(WEAPON_CLASS_ICONS), 7)
        self.assertNotIn('Ammo-Icon.png', text)
        for ref in WEAPON_CLASS_ICONS.values():
            self.assertIn(asset(ref)['title'], text)
        def card(target):
            return text.split('data-target="'+target+'"',1)[1].split('</div>',1)[0]
        self.assertNotIn('td2-navbox-parent',text)
        left=card('常规武器/ACS-12#左边')
        self.assertIn('PerfectSledgehammer-Icon',left)
        self.assertIn('td2-navbox-talent',left)
        rock=card('常规武器/ACS-12#摇滚')
        image=asset(self.bindings['ACS-12']['asset_ref'])['title']
        self.assertIn('td2-navbox-icon">[['+image+'|',rock)
        self.assertIn('PerfectlyExtra-Icon',rock)
        for target,icon in [('常规武器/经典 M44 卡宾枪#圣诞颂歌','TwinklingLights'),
                            ('常规武器/PDR#初次绽放','BlossomHarvest')]:
            item=card(target)
            self.assertIn('td2-navbox-talent',item)
            self.assertIn('TD2-Talent-Weapon-'+icon+'-Icon.png',item)
        item=card('常规武器/ACS-12#印花代理人')
        self.assertIn('TD2-UI-WeaponClassShotgun-Icon.png', item)
        self.assertNotIn('td2-navbox-talent',item)
        self.assertIn('td2-navbox-slot-watermark',item)
        for name,talent in [('圣艾尔莫引擎','ActumEst'),('天蝎座','SepticShock')]:
            exotic=card('奇特武器/'+name)
            image=asset(self.bindings[name]['asset_ref'])['title']
            self.assertIn('td2-navbox-icon">[['+image+'|',exotic)
            self.assertIn('td2-navbox-talent" aria-hidden="true">[[File:TD2-Talent-ExoticWeapon-'+talent+'-Icon.png|',exotic)

    def test_shared_reader_named_anchors_dps_and_notes(self):
        e=next(e for e in self.database.values() if e['fields'].get('装备名称')=='ACS-12')
        raw=(ROOT/e['source']).read_text('utf8');text=self.wiki.expand(raw,{})
        self.assertEqual(weapon_headlines(text).count('id="左边"'),1)
        self.assertEqual(weapon_headlines(text).count('id="印花代理人"'),1)
        self.assertIn('weapon/ammo_shotgun', weapon_unit(text, '印花代理人'))
        self.assertEqual(text.count('>武器属性<'),1)
        self.assertNotRegex(text, r'</?(?:article|section)\b')
        self.assertIn('aria-level="4">核心数值<',weapon_unit(text,'左边'))
        self.assertNotIn('复制链接',text)
        self.assertNotIn('td2-weapon-index',text)
        self.assertIn('903,758',text)
        self.assertNotIn('仅供参考',text);self.assertNotIn('不计换弹',text)
        self.assertEqual(text.count('class="td2-navbox td2-weapon-navbox"'),1)
        self.assertIn('td2-brand-infobox-frame',text)
        self.assertIn('td2-weapon-named-list',text)
        self.assertNotIn('提升精通等阶',text)
        e=next(e for e in self.database.values() if e['fields'].get('装备名称')=='圣艾尔莫引擎')
        text=self.wiki.expand((ROOT/e['source']).read_text('utf8'),{})
        self.assertIn('<dt>DPS</dt><dd>664,671</dd>',text)
        self.assertIn('<dt>伤害</dt><dd>46,918</dd>',text)
        self.assertIn('绝缘弹匣',text);self.assertIn('class="td2-weapon-charts"',text);self.assertNotIn('<summary>后坐力</summary>',text)
        self.assertLess(text.index('>属性<'),text.index('>天赋<'))
        self.assertLess(text.index('>天赋<'),text.index('>武器控制力<'))
        self.assertIn('<dt>每分钟射速</dt>',text);self.assertIn('<dt>DPS</dt>',text)
        self.assertNotIn('发/分钟',text);self.assertNotIn('基础 DPS',text)
        self.assertIn('weapon/core_attribute',text);self.assertIn('weapon/optics',text)
        self.assertIn('state/proficient',text);self.assertIn('td2-weapon-range-plot',text)
        self.assertNotIn('<meter',text)
        self.assertNotIn('<div class="td2-acquisition-result"><div class="td2-acquisition-result">',text)

    def test_acs_named_sections_and_shared_expertise(self):
        entity_id='weapon:'+self.bindings['ACS-12']['uid'].lower()
        raw=(ROOT/self.database[entity_id]['source']).read_text('utf8')
        wiki=WikiSubset(ROOT)
        wiki.lua_boundary=LuaBoundary(wiki)
        models=wiki.lua_boundary.lua.globals().require('Module:TD2装备映射').entities[entity_id].weapons
        text=wiki.expand(raw,{})
        self.assertEqual(text.count('td2-expertise-card'),1)
        last = weapon_unit(text, '印花代理人')
        self.assertGreater(text.index('td2-expertise-card'),text.index(last) + len(last))
        self.assertEqual(text.count('class="td2-weapon-named-divider"'),2)
        self.assertEqual([part.split('<h3 class="td2-brand-name-zh">',1)[1].split('</h3>',1)[0]
                          for part in text.split('class="td2-weapon-named-divider"')[1:]],['摇滚','印花代理人'])
        left=weapon_unit(text,'左边')
        self.assertIn('data-angles="{',left)
        self.assertIn('data-recoil="{',left)
        models[2].expertise_max_level=25
        different_cap=wiki.expand(raw,{})
        self.assertEqual(different_cap.count('td2-expertise-card'),4)
        self.assertIn('25级',weapon_unit(different_cap,'左边'))
        models[2].expertise_max_level=None
        models[2].expertise[1].formula.B=.02
        different_bonus=wiki.expand(raw,{})
        self.assertEqual(different_bonus.count('td2-expertise-card'),4)
        self.assertIn('+2%',weapon_unit(different_bonus,'左边'))

    def test_inline_talents_and_named_stat_colors(self):
        def page(name):
            entity=next(e for e in self.database.values() if e['fields'].get('装备名称')==name)
            return self.wiki.expand((ROOT/entity['source']).read_text('utf8'),{})
        text=page('ACS-12')
        def unit(anchor):return weapon_unit(text,anchor)
        for anchor in ['武器概览','印花代理人']:
            part=unit(anchor)
            self.assertNotIn('天赋位',part)
            self.assertIn('<div class="td2-random-talent">随机武器天赋</div>',part)
            self.assertEqual(part.count('>天赋<'),1)
            self.assertLess(part.index('>属性<'),part.index('>天赋<'))
            self.assertLess(part.index('>天赋<'),part.index('>武器控制力<'))
            talent=part.split('>天赋<',1)[1].split('>武器控制力<',1)[0]
            self.assertNotIn('td2-talent-icon',talent)
            self.assertNotIn('data-icon-key',talent)
            self.assertNotIn('td2-text-gold',talent)
        for anchor in ['左边','摇滚']:
            part=unit(anchor)
            self.assertEqual(part.count('>天赋<'),1)
            self.assertNotIn('天赋位',part)
            self.assertNotIn('随机武器天赋',part)
            self.assertLess(part.index('>属性<'),part.index('>天赋<'))
            self.assertLess(part.index('>天赋<'),part.index('>武器控制力<'))
            self.assertEqual(part.count('class="td2-talent-icon"'),2)  # PvE/PvP talent.
            self.assertNotIn('<dd class="td2-text-gold">',part)
        self.assertIn('talent/weapon_talent_6cfec5e662c29a9b000364548a4a662d',unit('左边'))
        stack=unit('印花代理人')
        self.assertIn('<dt>伤害</dt><dd class="td2-text-gold">150,626</dd>',stack)
        self.assertIn('<dt>每分钟射速</dt><dd class="td2-text-gold">360</dd>',stack)
        self.assertEqual(stack.count('<dd class="td2-text-gold">'),2)
        self.assertNotIn('<dd class="td2-text-gold">',unit('武器概览'))
        self.assertIn('随机武器天赋',page('ACR'))
        exotic=page('圣艾尔莫引擎')
        self.assertEqual(exotic.count('>天赋<'),1);self.assertNotIn('天赋位',exotic)
        self.assertNotIn('随机武器天赋',exotic)
        self.assertIn('id="td2-effect-',exotic)


if __name__=='__main__':unittest.main()
