"""Focused material presentation tests; synthetic quantities are not game facts."""
import re
import unittest
from pathlib import Path
from tools import identity as identity_catalog
from tools.brand_sets.equipment import load_equipment, validate_ui
from tools.brand_sets.icons import mappings, material_row_source, material_row_html
from tools.equipment.admission import Admission
from tools.equipment.lua import LuaBoundary
from tools.resource_topic import material_names
from reader_test_html import nodes
from wiki_subset import WikiSubset

ROOT=Path(__file__).resolve().parents[1]

class ReaderMaterialTests(unittest.TestCase):
    def setUp(self): self.base,self.ui=load_equipment(ROOT)
    def test_material_redirects_aliases_and_rows_resolve_to_their_own_card(self):
        titles = ['材料/防御性布料', '材料-聚碳酸酯', '材料-电子元件', '材料-碳纤维', '材料-陶瓷碎片',
                  '材料-面具织物', '材料-背包织物', '材料-胸甲织物', '材料-手套织物', '材料-枪套织物',
                  '材料-护膝织物', '材料-5.11 Tactical 材料']
        registry={r['id']:r for r in identity_catalog.registry(ROOT)}
        by_title = {r['title']: r for r in registry.values() if r['namespace'] == 0}
        catalog = identity_catalog.raw_json(ROOT/'data/materials/catalog.json')
        native = {row['uid']: row['name'] for row in catalog['materials']}
        markup = LuaBoundary(WikiSubset(ROOT)).invoke('TD2资源', 'catalog', {})
        cards = nodes(markup, 'td2-resource-card')
        by_anchor = {card.attrs['id']: card for card in cards}
        self.assertEqual(len(by_anchor), len(cards))
        self.assertEqual(set(by_anchor), {'material-' + uid.lower() for uid in native})
        for uid, label in native.items():
            card = by_anchor['material-' + uid.lower()]
            name, = card.find_all('td2-resource-name')
            self.assertEqual(name.text, label.get('zh') or label['en'])
        records=identity_catalog.read_json(ROOT/'data/equipment/records.json')['entities']
        for i, title in enumerate(titles, 1):
            page = registry[f'reader-material-page-{i:02}']
            with self.subTest(page=page['id']):
                self.assertEqual(page['title'], title)
                key = page['related_entity'].removeprefix('material:')
                info = self.ui['material_display'][key]
                uid = info['native']['currency_uid']
                self.assertNotIn('page_ref', info)
                self.assertEqual(info['name'], title[3:])
                self.assertEqual(native[uid]['guid'], info['native']['name_guid'])
                self.assertEqual(native[uid]['zh'], info['name'])
                anchor = 'material-' + uid.lower()
                card = by_anchor[anchor]
                self.assertIn('td2-material-' + info['quality'], card.attrs['class'].split())
                target = registry['resource-index']['title'] + '#' + anchor
                aliases = [info['name']] + (['防具布料'] if i == 1 else [])
                for label in [title, *aliases]:
                    row = by_title[label]
                    self.assertEqual(row['kind'], 'redirects')
                    self.assertEqual(row['search_targets'], [dict(page='resource-index', fragment=anchor)])
                    self.assertEqual((ROOT / row['source']).read_text('utf8'), '#REDIRECT [[' + target + ']]\n')
                if i == 1:
                    self.assertIn('别名防具布料', card.text)
                    self.assertIn('防具布料:fang ju bu liao', card.attrs['data-query-readings'])
                filename=(registry[records[info['brand_ref']]['visuals']['logo']]['title'].split(':',1)[1]
                          if info.get('brand_ref') else self.ui['material_icons'][info['icon_key']]['wiki_file'])
                rendered=WikiSubset(ROOT,existing_files=['File:'+filename]).template('TD2材料行', {
                    '名称': info['name'], '材料ID': key, '显示数量': '否'})
                self.assertIn('td2-material-row td2-material-'+info['quality']+'"',rendered)
                self.assertNotIn('td2-material-unknown',rendered)
                self.assertIn('[[File:'+filename+'|24x24px|link='+target+'|alt=]]',rendered)
                self.assertIn('[['+target+'|'+info['name']+']]',rendered)

    def test_field_general_and_apex_protocol_materials_use_their_own_sprites(self):
        registry = {r['id']: r for r in identity_catalog.registry(ROOT)}
        catalog = identity_catalog.raw_json(ROOT/'data/materials/catalog.json')
        native = {row['name']['zh']: row for row in catalog['materials']}
        markup = LuaBoundary(WikiSubset(ROOT)).invoke('TD2资源', 'catalog', {})
        for name, logo in [('战地将军材料', 'gear-set-d1-logo'), ('巅峰协议材料', 'gear-set-c1-logo')]:
            row, asset = native[name], registry[logo]
            self.assertIn(logo, registry['resource-data']['asset_relationships'])
            self.assertEqual(row['icon']['sha256'], asset['content_sha256'])
            card = markup.split('id="material-' + row['uid'].lower() + '"', 1)[1].split('td2-resource-card', 1)[0]
            self.assertIn('[[' + asset['title'] + '|', card)
            self.assertIn(name, card)
        self.assertNotEqual(native['战地将军材料']['sprite'], native['巅峰协议材料']['sprite'])

    def test_material_admission_is_scoped_and_a_blocked_currency_stays_out(self):
        uid = 'A' * 32
        catalog = {'materials': [{'uid': uid, 'name': {'zh': '测试材料'}}]}
        scopes = {'materials': [uid]}
        self.assertEqual(material_names(catalog, Admission([], {}, scopes)), {uid: '测试材料'})
        with self.assertRaisesRegex(ValueError, 'pending'):
            material_names(catalog, Admission([uid], {}))
        blocked = {uid: {'status': 'excluded', 'version': 'fixture', 'release_evidence': 'test currency'}}
        with self.assertRaisesRegex(ValueError, 'excluded'):
            material_names(catalog, Admission([], blocked, scopes))
    def resource_target(self, info):
        page, = (row for row in identity_catalog.registry(ROOT) if row['id'] == 'resource-index')
        return page['title'] + '#material-' + info['native']['currency_uid'].lower()

    def view(self, ui=None, present=True):
        ui=ui or self.ui
        files={'File:'+v['wiki_file'] for v in mappings(ui).values() if v['wiki_file']} if present else set()
        from tools.brand_sets.icons import resolver_source
        return WikiSubset(ROOT,files,sources={'wiki/templates/TD2材料行.wiki':material_row_source(ui),'wiki/templates/TD2图标.wiki':resolver_source(mappings(ui))})
    def test_five_explicit_names_and_quality(self):
        published = {r['title'].split(':', 1)[-1] for r in identity_catalog.raw_json(ROOT/'publishing/baseline.json')['entries'] if r['namespace'] == 6}
        for key,quality in [('protective_fabric','gray'),('polycarbonate','green'),('electronics','blue'),('carbon_fiber','blue'),('ceramics','green')]:
            info=self.ui['material_display'][key]
            self.assertEqual(info['quality'],quality)
            self.assertTrue(self.ui['material_icons'][key]['local_available'])
            icon = self.ui['material_icons'][key]
            self.assertEqual(icon['confirmed_on_wiki'], icon['wiki_file'] in published)
        validate_ui(self.ui)
    def test_unknown_quantity_and_no_fake_identity(self):
        row=self.view().template('TD2材料行',{'名称':'未知材料'})
        self.assertIn('td2-material-unknown',row);self.assertIn('数量待核实',row)
        self.assertNotIn('File:',row)
        # A familiar name without stable identity cannot select an image.
        self.assertNotIn('File:',self.view().template('TD2材料行',{'名称':'防具布料'}))
        zero=self.view().template('TD2材料行',{'名称':'防具布料','材料ID':'protective_fabric','数量':'0'})
        self.assertIn('td2-material-quantity">0',zero)
    def test_local_files_and_publication_are_separate(self):
        args={'名称':'防御性布料','材料ID':'protective_fabric','数量':'23 / 46'}
        present=self.view().template('TD2材料行',args);missing=self.view(present=False).template('TD2材料行',args)
        target = self.resource_target(self.ui['material_display']['protective_fabric'])
        self.assertIn('[['+target+'|防御性布料]]',present)
        self.assertIn('|link='+target+'|',present)
        self.assertIn('[[File:'+self.ui['material_icons']['protective_fabric']['wiki_file']+'|',missing)
        self.assertNotIn('td2-icon-placeholder',missing)
        self.assertIn('[['+target+'|防御性布料]]',missing)
    def test_probability_is_optional_and_follows_quantity(self):
        args={'名称':'陶瓷碎片','材料ID':'ceramics','数量':'0 / 8','概率说明':'20%'}
        expected='<span class="td2-material-quantity">0 / 8</span><span class="td2-material-probability">[20%]</span>'
        self.assertIn(expected,self.view().template('TD2材料行',args))
        self.assertIn(expected,material_row_html(self.ui,'陶瓷碎片','0 / 8',probability='20%',material_id='ceramics'))
        hidden=self.view().template('TD2材料行',dict(args,显示数量='否'))
        self.assertNotIn('td2-material-probability',hidden);self.assertNotIn('td2-material-quantity',hidden)
    def test_six_weaves_resolve_to_matching_files_and_links(self):
        for slot in ['mask','chest','holster','backpack','gloves','kneepads']:
            key='weave_'+slot;info=self.ui['material_display'][key];name=info['name'];file=self.ui['material_icons'][key]['wiki_file']
            row=self.view().template('TD2材料行',{'名称':name,'材料ID':key,'数量':'0–1'})
            target = self.resource_target(info)
            self.assertIn('[[File:'+file+'|24x24px|link='+target+'|alt=]]',row)
            self.assertIn('[['+target+'|'+name+']]',row)
            self.assertIn('0–1',row);self.assertNotIn('td2-icon-placeholder',row)
    def test_material_gradient_keeps_original_accent(self):
        css=(ROOT/'ui/brand-sets/brand-sets.css').read_text(encoding='utf-8')
        self.assertIn('--td2-heading-start: color-mix(in srgb, color-mix(in srgb, var(--td2-heading-accent) 55%, #000) 50%, transparent)',css)
        self.assertIn('--td2-heading-accent: var(--td2-material-accent, var(--td2-quality-neutral-accent))',css)
        for quality,color in [('gray','#a6a6a6'),('green','#78c832'),('blue','#5080ff'),('high_end','#ffaf10')]:
            self.assertIn('.td2-material-'+quality+' { --td2-material-accent: '+color+'; }',css)

    def test_local_css_scope(self):
        css=(ROOT/'ui/brand-sets/brand-sets.css').read_text(encoding='utf-8')
        self.assertIn('filter: none; box-shadow: none; text-shadow: none;',css)
        rules = re.findall(r'[^{}]*\.td2-material-row[^{}]*\{[^{}]*\}', css)
        self.assertTrue(rules)
        for rule in rules:
            self.assertNotIn('drop-shadow(',rule)
            self.assertNotIn('#30343a',rule)
        self.assertIn('.td2-brand .td2-material-row',css)
        full=(ROOT/'ui/brand-sets/brand-sets.css').read_text(encoding='utf-8')
        self.assertIn('.td2-equipment-heading-card, .td2-brand .td2-material-row, .td2-brand .td2-brand-infobox-frame { background: linear-gradient',full)
        self.assertIn('.td2-quality-high_end { --td2-heading-accent: var(--td2-quality-high-end-accent);',full)


if __name__=='__main__':unittest.main()
