"""Release, language and address checks at player-facing catalog boundaries."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from tools.equipment.admission import Admission, ROOT, check_default_inputs, check_equipment, check_registry
from tools.equipment.lua import LuaBoundary
from tools.equipment.preview import weapon_headlines
from tools.equipment.wikitext import WikiSubset
from tools.identity import page


UID='A'*32
OTHER='B'*32


def reviewed(**changes):
    return {'status':'live','version':'fixture','release_evidence':'fixture live inventory and item UID',
            'name_guid':'C'*32,'english':'Old Name','name_status':'untranslated',
            'name_evidence':'fixture official English name and description, absent Chinese name',**changes}


class PlayerAdmissionTests(unittest.TestCase):
    def test_a_scheduled_reward_never_opens_by_date_or_by_old_membership(self):
        for state in ('pending','excluded'):
            row = reviewed(status=state,planned_opening='2000-02-16')
            with self.assertRaisesRegex(ValueError,state):
                Admission([UID],{UID:row}).check(UID)
        for value in (None,'9999-01-01','not-a-date'):
            with self.assertRaisesRegex(ValueError,UID):
                Admission([],{UID:reviewed(planned_opening='2000-02-16',release_confirmed_on=value)})
        with self.assertRaisesRegex(ValueError,'Missing observed'):
            Admission([],{UID:reviewed(planned_opening='2000-02-16')})
        Admission([],{UID:reviewed(planned_opening='2000-02-16',release_confirmed_on='2000-02-18')}).check(UID)

    def test_historical_scopes_cannot_admit_unrelated_new_catalog_entries(self):
        policy=Admission([OTHER],{},dict(blueprints=[UID]))
        check_equipment(policy,{'entities':{}},{'blueprints':{UID:{}}})
        for scope in (None,'combat_npcs','reader_npcs','prototype_layouts','materials'):
            with self.subTest(scope=scope), self.assertRaisesRegex(ValueError,'pending'):
                policy.check(UID,scope=scope)
        with self.assertRaisesRegex(ValueError,'pending'):
            check_equipment(policy,{'entities':{}},{'blueprints':{OTHER:{}}})
        policy.unavailable_blueprints[OTHER]=dict(target=UID,evidence='Unavailable in game')
        check_equipment(policy,{'entities':{}},{'blueprints':{OTHER:dict(targets=[UID])}})
        with self.assertRaisesRegex(ValueError,'pending'):
            check_equipment(policy,{'entities':{}},{'blueprints':{OTHER:dict(targets=[OTHER])}})
        policy.reviews[UID]={'status':'excluded'}
        with self.assertRaisesRegex(ValueError,'excluded'):
            check_equipment(policy,{'entities':{}},{'blueprints':{UID:{}}})

    def test_classified_items_and_internal_targets_stay_out_of_player_sources(self):
        policy=Admission.load(ROOT)
        for uid in ('40EFA9D56A9ECB1E000395BAEE0D0B53','40EFA9D56AD5D682000385E68E6263A0',
                    '40EFA9D56AD88E96000385EE26D3D998'):
            self.assertNotIn(uid,policy.legacy)
            self.assertEqual(policy.reviews[uid]['planned_opening'],'2027-02-16')
            self.assertEqual(policy.reviews[uid]['status'],'pending')
            self.assertIn(uid,policy.blocked())
            for file in ('records','native-map','gear-appearances','gear-art','crafting','prototypes'):
                self.assertNotIn(uid,(ROOT/('data/equipment/'+file+'.json')).read_text('utf8').upper())
        with self.assertRaisesRegex(ValueError,'pending: 40EFA9D56AD88E96000385EE26D3D998'):
            check_equipment(Admission([UID],{}),{'entities':{'weapon:'+UID:{
                'fields':{},'effects':[{'效果ID':'weapon_'+UID+'_40efa9d56ad88e96000385ee26d3d998'}]}}},{})
        for uid in ('40EFA9D56A9EDCF8000395CF3D884755','40EFA9D56ABFB28D00039A0AB26B9D51',
                    '40EFA9D56AF3289A0003869A3A6E1DF1','40EFA9D56AFD8B900005D6215AD2E9AE',
                    'D2B682776A422ACF0003CCDD120132F8','D2B682776AC51B4B002515305ED62C56',
                    'D2B682776AE368010003FA4D924711A6','D2B682776AF5CD8D001E9D00FE6013F8'):
            self.assertNotIn(uid,policy.legacy_scopes['combat_npcs'])
            self.assertEqual(policy.reviews[uid]['planned_opening'],'2027-02-16')
            with self.assertRaisesRegex(ValueError,'pending'):
                policy.check(uid,scope='combat_npcs')
        for uid in ('93D8B0CA5CC317F200065CCCEA66293E','BF7470CE588F306300007CF5766E61D9',
                    'BF7470CE58AC0B0500007CFC903ACE09','BF7AF8C8551036730000F6F51FE20306'):
            self.assertNotIn(uid,policy.legacy_scopes['combat_npcs'])
            with self.assertRaisesRegex(ValueError,'excluded'):
                policy.check(uid,scope='combat_npcs')
        self.assertEqual(policy.check('C54B7AE26B05BC8D00040A8EBD5181BC',scope='combat_npcs')['english'],'Jökull')
        entries=json.loads((ROOT/'publishing/registry.json').read_bytes())['entries']
        alias, = [r for r in entries if r['namespace']==0 and r['title']=="Wizard's Vest"]
        self.assertEqual(alias['kind'],'redirects')
        self.assertEqual(alias['search_targets'],[{'page':'brand-page-4cdce5b25aabec8a00006a6a9626da64'}])
        self.assertEqual((ROOT/alias['source']).read_text('utf8'),'#REDIRECT [[常规装备/哈瑙公司]]\n')
        for target in (t for r in entries for t in r.get('search_targets',[])):
            self.assertNotIn('40efa9d56a9ecb1e000395baee0d0b53',str(target).lower())
            self.assertNotEqual(target.get('fragment'),"Wizard's Vest")

    def test_new_identity_and_a_previously_admitted_blocked_variant_stay_out(self):
        held={'status':'pending','version':'fixture','release_evidence':'unresolved live and PTS evidence'}
        for state in ('pending','excluded'):
            policy=Admission([UID,OTHER],{OTHER:{**held,'status':state}})
            with self.subTest(state=state), self.assertRaisesRegex(ValueError,OTHER):
                check_equipment(policy,{'entities':{'weapon:'+UID:{
                    'fields':{'装备名称':'原宿主'},'collections':{'武器型号资料':{'rows':[{'data':{
                        '装备UID':UID,'variants':[{'uid':OTHER}]}}]}}}}},{})
        check_equipment(Admission([UID],{}),{'entities':{}},{'items':{UID:{}}})
        with self.assertRaisesRegex(ValueError,'pending'):
            check_equipment(Admission([UID],{}),{'entities':{}},{'items':{OTHER:{}}})
        with self.assertRaisesRegex(ValueError,'localization review'):
            Admission([],{UID:reviewed(name_evidence='')})

    def test_approved_english_and_later_chinese_keep_the_same_uid(self):
        english=Admission([],{UID:reviewed()})
        self.assertEqual(english.name(UID,None,'Old Name'),'Old Name')
        self.assertTrue(english.marker(UID))
        with self.assertRaisesRegex(ValueError,'differs'):
            english.check(UID,'民间译名')
        chinese=Admission([],{UID:reviewed(name_status='official',chinese='正式名称',legacy_anchors=['Old Name'])})
        self.assertEqual(chinese.name(UID,'正式名称','Old Name'),'正式名称')
        self.assertFalse(chinese.marker(UID))
        self.assertEqual(chinese.legacy_anchors(UID),('Old Name',))
        policy=Admission.load(ROOT)
        brand='4CDCE5B25C405137000321F5482F6F7B'
        self.assertEqual(policy.name(brand,'5.11 Tactical','5.11 Tactical'),'5.11 Tactical')
        self.assertFalse(policy.marker(brand))
        with self.assertRaisesRegex(ValueError,'excluded'):
            policy.check('E03CE5EA6A55668100037AC49F347BAD')

    def test_manual_page_and_section_require_identity_and_markers_in_the_correct_place(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            def write(path,value):
                dest=root/path
                dest.parent.mkdir(parents=True,exist_ok=True)
                dest.write_text(value if isinstance(value,str) else json.dumps(value),encoding='utf8')
            write('data/equipment/records.json',{'entities':{}})
            write('data/brand-sets/equipment-ui.json',{'material_display':{}})
            policy={'schema_version':1,'legacy_uids':[],'reviews':{}}
            row={'kind':'pages','namespace':0,'related_entity':'enemy:fixture','title':'敌人/Old Name',
                 'id':'enemy-fixture','source':'wiki/pages/enemies/fixture.wiki'}
            write('data/equipment/admission.json',policy)
            with self.assertRaisesRegex(ValueError,'reviewed native binding'):
                check_registry(root,[row])
            policy['reviews'][UID]=reviewed(page_entity='enemy:fixture',page_type='敌人')
            policy['reviews'][OTHER]=reviewed(english='Variant',host_page='enemy-fixture',section='Variant')
            write('data/equipment/admission.json',policy)
            write(row['source'],'{{未汉化}}\n== Variant ==\n{{未汉化}}\n')
            check_registry(root,[row])
            write(row['source'],'<!-- {{未汉化}} -->\n== Variant ==\n{{未汉化}}\n')
            with self.assertRaisesRegex(ValueError,'localization marker'):
                check_registry(root,[row])
            policy['reviews'][OTHER]=reviewed(name_status='official',chinese='变体',english='Variant',
                                              legacy_anchors=['Variant'],host_page='enemy-fixture',section='变体')
            write('data/equipment/admission.json',policy)
            write(row['source'],'{{未汉化}}\n== 变体 ==\n<span id="Variant"></span>\n')
            check_registry(root,[row])
            write(row['source'],'{{未汉化}}\n== 变体 ==\n')
            with self.assertRaisesRegex(ValueError,'old section fragment'):
                check_registry(root,[row])

    def test_real_weapon_reader_marks_only_the_reviewed_model_and_keeps_a_translated_alias(self):
        base='5d4179f1569771580000db08f5a8cf47'
        left='F58BDD5662DE9D6C0008594BC73A8023'
        reader=WikiSubset(ROOT,sources={'wiki/templates/TD2武器导航.wiki':''},page_title='常规武器/ACS-12')
        reader.lua_boundary=LuaBoundary(reader)
        lua=reader.lua_boundary.lua
        mapping=lua.eval("require('Module:TD2装备映射')")
        models=mapping.entities['weapon:'+base].weapons
        models[2]['装备名称']='Old Name'
        mapping.nameNotices=lua.table_from({left:{'untranslated':True,'anchors':[]}},recursive=True)
        body=(ROOT/page('weapon:'+base)['source']).read_text('utf8')
        rendered=weapon_headlines(reader.expand(body,{}))
        self.assertEqual(rendered.count('id="Old_Name"'),1)
        self.assertEqual(rendered.count('暂用游戏内英文名'),1)
        self.assertEqual(rendered.count('[[分类:暂用英文名的页面]]'),1)
        self.assertLess(rendered.index('id="Old_Name"'),rendered.index('暂用游戏内英文名'))
        models[2]['装备名称']='新名称'
        mapping.nameNotices[left]=lua.table_from({'untranslated':False,'anchors':['Old Name']},recursive=True)
        rendered=weapon_headlines(reader.expand(body,{}))
        self.assertEqual(rendered.count('id="新名称"'),1)
        self.assertEqual(rendered.count('id="Old_Name"'),1)
        self.assertNotIn('暂用游戏内英文名',rendered)
        self.assertNotIn('[[分类:暂用英文名的页面]]',rendered)

    def test_current_project_and_shipped_default_options(self):
        check_registry(ROOT)
        if not (ROOT/'data/damage-simulator/combat.json').is_file():
            return  # The collaboration checkout validates its distributed player sources.
        counts=check_default_inputs(ROOT)
        self.assertEqual(counts['presets'],6)
        # Six armor pieces and a primary per build, plus two holstered Agitators.
        self.assertEqual(counts['preset_slots'],6 * 7 + 2)
        uid='B005013566FBEFE6000531DB88C1AEAD'
        policy=Admission.load(ROOT)
        policy.reviews[uid]={'status':'excluded'}
        with self.assertRaisesRegex(ValueError,uid):
            check_default_inputs(ROOT,policy)

    def test_material_redirect_and_alias_must_match_their_currency(self):
        entries=json.loads((ROOT/'publishing/registry.json').read_bytes())['entries']
        by_id = {row['id']: row for row in entries}
        row = by_id['reader-material-page-01']
        other = by_id['reader-material-page-02']
        for key, value in [('title', '材料-其他名字'), ('kind', 'pages'), ('search_targets', []),
                           ('search_targets', other['search_targets']), ('related_entity', other['related_entity'])]:
            original = row[key]
            row[key] = value
            with self.subTest(field=key, value=value), self.assertRaisesRegex(ValueError, 'Material redirect identity'):
                check_registry(ROOT, entries)
            row[key] = original
        by_id['search-pid-765']['search_targets'] = other['search_targets']
        with self.assertRaisesRegex(ValueError, 'Material search target'):
            check_registry(ROOT,entries)
