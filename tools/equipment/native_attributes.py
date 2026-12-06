"""Game locale, UI category and level-40 equipment roll projection."""
import json
import re
from decimal import Decimal
from . import native_tree as tree
from . import weapon_damage
from .rules import EquipmentRules
from tools.brand_sets.native_structure import contexts

CATALOG = 'data/equipment/attributes.json'
BASE = 'data/brand-sets/equipment-base-rules.json'
PRESETS = 'data/brand-sets/fixed-minor-presets.json'
BONUSES = 'data/brand-sets/bonuses.json'
CATEGORY_SOURCE = weapon_damage.SETTINGS
CATEGORIES = {'Offensive': 'offense', 'Defensive': 'defense', 'Support': 'utility'}


def native_categories(document):
    mappings, = (node for node in tree.walk(document) if node['header'] == 'myAttributeCategories')
    result = {}
    for mapping in mappings['children']:
        native = tree.prop(mapping, 'myCategory', 'Offensive')
        attributes = tree.child(mapping, 'myAttributes')
        if attributes is None:
            raise ValueError('Native attribute category members unavailable')
        for line, _ in attributes['properties']:
            match = re.fullmatch(r'uid .+ ([A-F0-9]{32})', line)
            if not match:
                raise ValueError('Unsupported native attribute category member: ' + line)
            uid = match[1]
            result.setdefault(uid, set()).add(native)
    return result


class AttributeRolls:
    """Resolve a level-40 attribute from the item's selected generation pool."""

    def __init__(self, rules):
        self.rules = rules
        self.documents = {}
        self.power = None

    def document(self, path):
        if path not in self.documents:
            self.documents[path] = tree.parse(path.read_text('utf-8-sig'))
        return self.documents[path]

    def level_power_range(self):
        if self.power is None:
            data = self.document(self.rules.native.file(weapon_damage.SETTINGS))
            power, = (n for n in tree.walk(data) if n['header'] == 'myPowerDefinitions')
            self.power = weapon_damage.level_power_bounds(power, 40)
        return self.power

    def pool(self, pool, seen=()):
        if pool in seen:
            raise ValueError('Cyclic native attribute pool ' + pool)
        path, name = self.rules.pools[pool]
        doc = self.document(path)
        header = re.compile(r'AttributeListContainer .+ <\s*uid=' + pool + r'\s*>')
        nodes = [node for node in doc['children'] if header.fullmatch(node['header'])]
        if not nodes:
            aliases = [match for line, _ in doc['properties']
                       if (match := re.fullmatch(header.pattern + r' = .+ ([A-F0-9]{32})', line))]
            if len(aliases) == 1:
                return self.pool(aliases[0][1], (*seen, pool))
        if len(nodes) != 1:
            raise ValueError('Native attribute pool missing or ambiguous: ' + name)
        node = nodes[0]
        if tree.child(node, 'myRemovedAttributesUNSAFE'):
            raise ValueError('Native attribute pool removals require review: ' + name)
        return path, doc, [row for row in tree.walk(node) if row['header'].startswith('AttributeData ')]

    def attribute_in_pool(self, uid, pool):
        _, doc, attributes = self.pool(pool)
        rows = [row for row in attributes if tree.prop(row, 'myAttribute') == uid]
        if len(rows) > 1:
            raise ValueError('Native attribute occurs more than once in ' + pool)
        return (doc, rows[0]) if rows else None

    @staticmethod
    def block(doc, row, field, resource_type):
        inline = tree.child(row, field)
        if inline is not None:
            return inline
        reference = tree.prop(row, field)
        if reference is None:
            return None
        match = re.fullmatch(r'= (.+) 0{32}', reference)
        if not match:
            raise ValueError('Unsupported native roll reference: ' + reference)
        name = match[1].strip('"')
        matches = [node for node in doc['children'] if node['header'].startswith(resource_type + ' ')
                   and node['header'].split(' ', 1)[1].strip('"') == name]
        if len(matches) != 1:
            raise ValueError('Native roll reference missing or ambiguous: ' + reference)
        return matches[0]

    def range(self, uid, pools, quality):
        low_power, high_power = self.level_power_range()
        ranges = set()
        for pool in pools:
            match = self.attribute_in_pool(uid, pool)
            if match is None:
                continue
            doc, row = match
            if int(tree.prop(row, 'myRequiredLevel', '1')) > 40:
                continue
            low = self.endpoint(doc, row, 'myRangeMin', low_power)
            high = self.endpoint(doc, row, 'myRangeMax', high_power)
            modifiers = self.block(doc, row, 'myQualityModifiers', 'QualityCurveModifierList')
            factors = [tree.prop(node, 'myModifier', '1') for node in (modifiers or {'children': []})['children']
                       if tree.prop(node, 'myQuality', 'Grey') == quality]
            if len(factors) > 1:
                raise ValueError('Ambiguous native roll quality multiplier')
            ranges.add((low, high, weapon_damage.f32(factors[0] if factors else 1)))
        if len(ranges) != 1:
            raise ValueError('Native roll range missing or ambiguous: ' + uid)
        return ranges.pop()

    @staticmethod
    def endpoint(doc, row, field, power):
        curve = AttributeRolls.block(doc, row, field, 'ItemGenerationBracketedCurve')
        if curve is None:
            raise ValueError('Native roll curve missing: ' + field)
        for bracket in curve['children']:
            boundary = int(tree.prop(bracket, 'myMaxPower', '-1'))
            if boundary == -1 or power <= boundary:
                return weapon_damage.generation_curve_value(power, *(tree.prop(bracket, 'my'+k, '0') for k in 'ABC'))
        raise ValueError('Native curve has no bracket for Power ' + str(power))


def roll_value(bounds, fraction):
    f32 = weapon_damage.f32
    low, high, quality = bounds
    return f32(f32(low + f32(f32(high - low) * f32(fraction))) * quality)


def display_roll(value, definition, keep_precision=False):
    from .native import parameter
    bonus = definition.get('myBonusType', 'None')
    unit = definition.get('myUnit', 'Value')
    if unit not in ('Value', 'Seconds', 'Meters', 'HP', 'HPPerSecond'):
        raise ValueError('Unsupported attribute unit: ' + unit)
    display = parameter({'raw': str(value), 'type': bonus, 'round': definition.get('myRoundMode', 'None')})
    digits = int(definition.get('myUINumDecimals', '0'))
    if not 0 <= digits <= 6:
        raise ValueError('Unsupported native UI decimal precision')
    display = format(Decimal(display).quantize(Decimal(1).scaleb(-digits)), 'f')
    if '.' in display and not keep_precision:
        display = display.rstrip('0').rstrip('.')
    return display, ('%' if bonus == 'Percentage' else {'Seconds': ' 秒', 'Meters': ' 米'}.get(unit, ''))


def project_bonuses(crafting, categories, mappings):
    """Refresh the separate brand-bonus identities through the same dictionary."""
    catalog = json.loads((crafting.root / BONUSES).read_text('utf8'))['attributes']
    by_id = {labels['属性ID']: uid for uid, labels in mappings.items() if labels.get('属性ID', '').startswith('bonus_')}
    native = crafting.native
    for row in catalog:
        identity = row['id']
        path = ['attributes', {'key': 'id', 'value': identity}]
        try:
            uid = by_id[identity]
            definition = native.attribute(uid)
            record = native.attribute_record(uid)
            locale = native.attribute_locale(uid)
            kind = definition.get('myBonusType')
            unit = {'Percentage': 'percent', 'FlatValue': 'number'}[kind]
            groups = categories.get(uid, ())
            if len(groups) > 1 or any(group not in CATEGORIES for group in groups):
                raise ValueError('Native bonus classification changed: ' + uid)
            group = next(iter(groups), None)
            values = {'zh_name': native.localization()[locale].strip(), 'en_name': native.localization('en')[locale].strip(),
                      'unit_type': unit, 'category': CATEGORIES[group] if group else row['category'],
                      'native': {'uid': uid, 'source': record['_source'], 'locale_guid': locale, 'bonus_type': kind,
                                 'category': group, 'category_basis': 'native_ui' if group else 'wiki_display'}}
            for field, value in values.items():
                crafting.unit([*path, field], value, file=BONUSES)
        except (ValueError, KeyError, OSError) as error:
            crafting.missing('brand-bonus:' + identity, error)
            crafting.unit([*path, 'native'], None, file=BONUSES)


def fixed_slot(record, references, quality, uid):
    groups = [parts for parts in contexts(record, references, 'QualityAttributeSlots')
              if any(p['field'] == 'myQuality' and p['raw_value'] == quality and p['context'] == parts
                     for p in record['properties'])]
    if not groups:
        return None
    if len(groups) != 1:
        raise ValueError('Ambiguous fixed attribute quality: ' + quality)
    group = groups[0]
    matches = []
    for slot in contexts(record, references, 'ItemAttributeSlot'):
        if slot[:len(group)] != group:
            continue
        fields = {p['field']: p['raw_value'] for p in record['properties'] if p['context'] == slot}
        if fields.get('myPresetAttribute') != uid or fields.get('myIsNamedAttribute') != 'TRUE':
            continue
        pools = sorted({ref['target_uid'] for ref in references if ref['field'] == 'AttributeListContainer'
                        and ref['context'][:len(slot)] == slot})
        matches.append((fields.get('myPresetPercentage', '-1'), pools))
    if len(matches) != 1 or not matches[0][1] or Decimal(matches[0][0]) < 0:
        raise ValueError('Native named preset missing or ambiguous: ' + uid)
    return matches[0]


def project_presets(crafting, rolls, catalog, entities, mapping, version):
    from .crafting import links, scalar
    fixed = json.loads((crafting.root / PRESETS).read_text('utf8'))['presets']
    items = {}
    for entity in mapping:
        data = entities[entity['id']]
        selectors = {r['id'].removeprefix('named:'): r['minor']['fixed'] for r in data.get('rules', [])
                     if r['id'].startswith('named:') and r.get('minor', {}).get('fixed')}
        for binding in entity['bindings']:
            for step in binding['records']:
                if step['field'] != '具名装备资料' or not binding['source'].endswith('.mitem'):
                    continue
                for preset in selectors.get(step['id'].get('stable_id'), ()):
                    items.setdefault(preset, set()).add((binding['uid'].upper(), binding['source']))
    for row in fixed:
        key = row['id']
        path = ['presets', {'key': 'id', 'value': key}]
        uid = catalog['identities'][row['minor_attribute_id']]['native_uid']
        try:
            values = set()
            evidence = []
            for item_uid, source in sorted(items.get(key, ())):
                native = crafting.native
                record = native.record(source, item_uid)
                quality = scalar(native, record, 'myQuality')
                if quality != 'Orange':
                    raise ValueError('Expected a high-end named item: ' + item_uid)
                target, = links(native, record, 'myItemGenerationConfig')
                (config, name), = rolls.rules.configs[target['target_uid']]
                (percentile, pools), _ = rolls.rules.reader.resolve(
                    config, name, lambda row, refs: fixed_slot(row, refs, quality, uid))
                bounds = rolls.range(uid, pools, quality)
                fraction = weapon_damage.f32(weapon_damage.f32(percentile) * weapon_damage.f32(.01))
                values.add(display_roll(roll_value(bounds, fraction), native.attribute(uid))[0])
                evidence.append({'uid': item_uid, 'source': source, 'config_uid': target['target_uid'],
                                 'config_source': config.relative_to(native.root).as_posix(),
                                 'percentile': percentile, 'pools': pools})
            value, = values
            proof = {'generation': version, 'attribute_uid': uid, 'power': list(rolls.level_power_range()),
                     'quality': 'Orange', 'items': evidence}
        except (OSError, ValueError, KeyError, IndexError, ArithmeticError) as error:
            crafting.missing('attribute-preset:' + key, error)
            value, proof = '', None
        crafting.unit(path + ['value'], value, {'value': value, 'native_roll': proof}, file=PRESETS)
        crafting.unit(path + ['native_roll'], proof, file=PRESETS)


def project_pools(crafting, rolls, catalog, version):
    for pool in catalog['pools']:
        target = ['pools', {'key': 'id', 'value': pool['id']}]
        try:
            sources = set()
            candidates = set()
            for uid in pool['native_pool_uids']:
                source, _, rows = rolls.pool(uid)
                sources.add(source.relative_to(crafting.native.root).as_posix())
                candidates.update(tree.prop(row, 'myAttribute') for row in rows
                                  if int(tree.prop(row, 'myRequiredLevel', '1')) <= 40)
            rules = {r['native_uid']: r['id'] for r in catalog['rules'] if r['kind'] == pool['kind']}
            members = {rules[uid] for uid in candidates}
            if not members:
                raise ValueError('No supported pool members')
        except (OSError, ValueError, KeyError) as error:
            crafting.missing('attribute-pool:' + pool['id'], error)
            crafting.unit([*target, 'native_generation'], None, file=CATALOG)
            continue
        ordered = [identity for identity in pool['rules'] if identity in members]
        ordered.extend(sorted(members - set(ordered)))
        crafting.unit([*target, 'rules'], ordered, file=CATALOG)
        crafting.unit([*target, 'evidence'], sorted(sources), file=CATALOG)
        crafting.unit([*target, 'native_generation'], version, file=CATALOG)


def project(crafting, entities, mapping):
    catalog = json.loads((crafting.root / CATALOG).read_text('utf8'))
    native = crafting.native
    categories = native_categories(crafting.document(CATEGORY_SOURCE))
    for identity, row in catalog.get('identities', {}).items():
        try:
            nodes = [n for n in tree.walk(crafting.document(row['native_source'])) if re.search(r'uid='+row['native_uid']+r'\s*>', n['header'])]
            if len(nodes)!=1: raise ValueError('Attribute identity missing or ambiguous')
            name = tree.prop(nodes[0], 'myUIName')
            definition = native.attribute(row['native_uid'])
            kind = definition.get('myBonusType', 'None')
            if kind not in ('Percentage', 'FlatValue'): raise ValueError('Unknown attribute bonus type')
            category, = categories.get(row['native_uid'], ())
            if category not in CATEGORIES:
                raise ValueError('Unknown native UI attribute category: ' + category)
            locale = re.search(r'\bguid\s*=\s*#([A-Fa-f0-9]{32})', name or '')
            if not locale:
                raise ValueError('Missing attribute locale reference')
            values = {'zh_name':crafting.text(name), 'en_name':crafting.text(name, 'en'),
                      'native_locale_guid':locale[1].upper(),
                      'category':CATEGORIES[category], 'native_category':category,
                      'unit_type':'percent' if kind == 'Percentage' else 'number',
                      'native_format':{k:definition.get(k, default) for k,default in
                          [('myBonusType','None'),('myUnit','Value'),('myUINumDecimals','0'),('myRoundMode','None')]}}
            for key, value in values.items(): crafting.unit(['identities', identity, key], value, file=CATALOG)
            crafting.unit(['identities', identity, 'native_available'], True, file=CATALOG)
        except (OSError, ValueError, KeyError) as error:
            crafting.missing('attribute:'+identity, error)
            crafting.unit(['identities', identity, 'native_available'], False, file=CATALOG)
    profile = catalog['native_profile']
    rules = EquipmentRules(native)
    rules.index()
    rolls = AttributeRolls(rules)
    version = tree.item_generation_version(native)
    project_pools(crafting, rolls, catalog, version)
    for row in catalog['rules']:
        key, uid, kind = row['id'], row['native_uid'], row['kind']
        binding = profile['pools'][kind]
        target = ('rules', {'key': 'id', 'value': key})
        try:
            if uid != catalog['identities'][row['attribute_id']]['native_uid']:
                raise ValueError('Attribute rule UID differs from its identity')
            definition = native.attribute(uid)
            endpoints = {}
            for quality in binding['qualities']:
                bounds = rolls.range(uid, binding['uids'], quality)
                endpoints[quality] = [display_roll(roll_value(bounds, p), definition, keep_precision=kind == 'exotic_special')[0]
                                      for p in (0, 1)]
            maximum, = {value[1] for value in endpoints.values()}
            proof = {'generation': version, 'power': list(rolls.level_power_range()), 'pool_uids': binding['uids'],
                     'sources': sorted({rules.pools[u][0].relative_to(native.root).as_posix() for u in binding['uids']}),
                     'curve_endpoints': endpoints}
        except (OSError, ValueError, KeyError, IndexError, ArithmeticError) as error:
            crafting.missing('attribute-rule:' + key, error)
        else:
            crafting.unit([*target, 'native_roll'], proof, file=CATALOG)
            crafting.unit([*target, 'evidence'], proof['sources'], file=CATALOG)
            if kind == 'core':
                color = row['core_type']
                value = (f'{int(maximum):,}' if color == 'blue' else maximum + '%'
                         if color == 'red' else f'{Decimal(maximum):.1f}')
                crafting.unit(['major_display_values', color], value, proof, file=BASE)
            else:
                crafting.unit([*target, 'display_max'], maximum, proof, file=CATALOG)
            continue
        crafting.unit([*target, 'native_roll'], None, file=CATALOG)
        if kind == 'core':
            crafting.unit(['major_display_values', row['core_type']], None, file=BASE)
        else:
            crafting.unit([*target, 'display_max'], None, file=CATALOG)
    project_presets(crafting, rolls, catalog, entities, mapping['entities'], version)
    project_bonuses(crafting, categories, mapping['bonus_attributes'])
