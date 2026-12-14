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

    def test_retained_material_requires_its_existing_name_and_identity(self):
        entries=json.loads((ROOT/'publishing/registry.json').read_bytes())['entries']
        row=next(e for e in entries if e.get('lifecycle')=='pending_consolidation')
        title=row['title']
        row['title']='材料-其他名字'
        with self.assertRaisesRegex(ValueError,'Retained material title'):
            check_registry(ROOT,entries)
        row['title']=title
        row.pop('lifecycle')
        with self.assertRaisesRegex(ValueError,'canonical type prefix'):
            check_registry(ROOT,entries)
