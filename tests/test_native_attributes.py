from tools import identity as identity_catalog
import json
import unittest
from pathlib import Path
from tools.equipment.native_attributes import AttributeRolls, display_roll, native_categories, roll_value
from tools.equipment import native_tree

ROOT=Path(__file__).resolve().parents[1]

class PublicAttributeRulesTests(unittest.TestCase):
    def test_native_bracket_boundaries_and_named_extrapolation(self):
        document = native_tree.parse('''AttributeData Example
{
myRangeMax
{
ItemGenerationBracketedCurveFormula 31-40
{
myMaxPower 3777
myC 0.10
}
ItemGenerationBracketedCurveFormula 41-50
{
myC 0.90
}
}
}''')
        calculator = AttributeRolls(None)
        row = document['children'][0]
        ui = {'myBonusType': 'Percentage', 'myRoundMode': 'NearestTenth', 'myUINumDecimals': '1'}
        self.assertEqual(display_roll(calculator.endpoint(document, row, 'myRangeMax', 3777), ui), ('10', '%'))
        self.assertEqual(display_roll(calculator.endpoint(document, row, 'myRangeMax', 3778), ui), ('90', '%'))
        self.assertEqual(display_roll(roll_value((.05, .10, 1), 9), ui), ('50', '%'))
        with self.assertRaisesRegex(ValueError, 'curve missing'):
            calculator.endpoint(document, row, 'myRangeMin', 3358)

    def test_native_category_uses_membership_and_schema_default(self):
        raw = '''myAttributeCategories
{
AttributeCategoryMapping First
{
myAttributes
{
uid Example 11111111111111111111111111111111
}
}
AttributeCategoryMapping Another
{
myCategory Support
myAttributes
{
uid Other 22222222222222222222222222222222
}
}
}'''
        self.assertEqual(native_categories(native_tree.parse(raw)),
                         {'1' * 32: {'Offensive'}, '2' * 32: {'Support'}})

    def test_public_identities_keep_authoritative_category_and_value_evidence(self):
        data=identity_catalog.read_json(ROOT/'data/equipment/attributes.json')
        identities=data['identities'];self.assertEqual(len(identities),33);self.assertEqual(len({v['native_uid'] for v in identities.values()}),32)
        self.assertEqual(identities['minor_attribute_optimal_range']['native_category'], 'Support')
        self.assertEqual(identities['minor_attribute_ammo_capacity']['native_category'], 'Offensive')
        self.assertTrue(all(row['native_roll']['pool_uids'] for row in data['rules']))
        minor=identity_catalog.read_json(ROOT/'data/brand-sets/minor-attributes.json')
        for row in minor['attributes']+data['core_attributes']:
            self.assertEqual(row['zh_name'],identities[row['id']].get('display_alias',identities[row['id']]['zh_name']))
            self.assertEqual(row['unit_type'],identities[row['id']]['unit_type'])
            self.assertEqual(row['category'],identities[row['id']]['category'])
