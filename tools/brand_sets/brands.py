from tools.identity import read_json
"""Brand identity and registered logo references."""
import re

from tools.publish.bundle import require, normalized_title_name
from .equipment import validate_image_filename
from .knowledge import raster
from .model import plain

EMPTY = {"schema_version": 1, "brands": []}
CATALOG = 'data/brand-sets/brands.json'


def validate_native_catalog(data):
    require(isinstance(data['brands'], list), 'BRAND_CATALOG_SCHEMA')
    seen = set()
    entities = set()
    for row in data['brands']:
        native = row['native']
        key = row['entity_key']
        require(isinstance(native, dict) and row.get('native_available') is not False, '品牌原生索引待核实 ' + key)
        require(key not in seen and row['entity_ref'] not in entities, 'BRAND_DUPLICATE_IDENTITY')
        seen.add(key)
        entities.add(row['entity_ref'])
        require(re.fullmatch(r'[A-F0-9]{32}', native['uid']) and row['entity_ref'] == 'set:' + native['uid'].lower()
                and re.fullmatch(r'[A-F0-9]{32}', native['locale_guid']) and native['source'].endswith('.mgearset'),
                'BRAND_NATIVE_IDENTITY')
        require(native['sprite']['sheet'].endswith('.spritesheet') and type(native['sprite']['id']) is int,
                'BRAND_NATIVE_SPRITE')
        for field in ('zh_name', 'en_name'):
            require(plain(row[field], field).strip() == row[field] and row[field], 'BRAND_CANONICAL_NAME')
        validate_image_filename(row['wiki_filename'])
    return data


def validate_catalog(data, ui):
    if data.get('schema_version') == 2:
        return validate_native_catalog(data)
    require(data.get('schema_version') == 1 and isinstance(data.get('brands'), list), 'BRAND_CATALOG_SCHEMA')
    keys = set(); filenames = {}
    for item in data['brands']:
        key = item.get('entity_key')
        require(isinstance(key, str) and re.fullmatch(r'brand_source:[0-9a-f]{20}', key) and key not in keys, 'BRAND_ENTITY_KEY')
        keys.add(key)
        require(item.get('entity_type') == 'brand_set' and item.get('entity_verified') is True, 'BRAND_IDENTITY_NOT_VERIFIED')
        require(item.get('game_internal_id') is None, 'APPLICATION_KEY_IS_NOT_GAME_INTERNAL_ID')
        for field in ('zh_name', 'en_name'):
            require(plain(item.get(field), field).strip() == item[field] and item[field], 'BRAND_CANONICAL_NAME')
        require(item.get('name_policy', {}).get('business_name_approved') is True, 'BRAND_BUSINESS_NAME_NOT_APPROVED')
        require(item['name_policy'].get('official_game_zh_verified') is False, 'BRAND_OFFICIAL_ZH_EVIDENCE_MISSING')
        require(item.get('source_names', {}).get('source_full_chinese_name') == item['zh_name']
                and item['source_names'].get('source_full_english_name') == item['en_name'], 'BRAND_SOURCE_NAME_CONFLICT')
        require(isinstance(item.get('search_aliases'), list), 'BRAND_ALIASES')
        for alias in item['search_aliases']:
            require(plain(alias, '品牌别名').strip(), 'BRAND_ALIAS_EMPTY')
        filename = item.get('wiki_filename')
        validate_image_filename(filename)
        require(item.get('entity_ref') and item.get('asset_ref'), 'BRAND_STABLE_REFERENCES')
        mapping = item.get('asset_mapping', {})
        require(mapping.get('mapping_verified') is True and mapping.get('asset_role') == 'brand_logo', 'BRAND_ASSET_MAPPING')
        require(mapping.get('source_asset_ids') and mapping.get('relation_ids') and item.get('source_evidence'), 'BRAND_EVIDENCE_MISSING')
        hashes = mapping.get('source_sha256', [])
        require(hashes and all(isinstance(h, str) and re.fullmatch('[0-9a-f]{64}', h) for h in hashes), 'BRAND_SOURCE_HASH')
        require(mapping.get('selected_asset_id') in mapping['source_asset_ids']
                and mapping.get('selected_source_sha256') in hashes, 'BRAND_SELECTED_PAYLOAD')
        prior = filenames.get(normalized_title_name(filename))
        require(prior is None or prior == (filename, mapping['selected_source_sha256']), 'BRAND_FILENAME_COLLISION')
        filenames[normalized_title_name(filename)] = (filename, mapping['selected_source_sha256'])
        raster(item['published_icon'])
        require(item.get('catalog_ready') is True, 'BRAND_CATALOG_NOT_READY')
    return data


def load_catalog(root):
    path = root / CATALOG
    data = read_json(path) if path.is_file() else EMPTY
    if (root / 'publishing/distribution-holds.json').is_file():
        require(data.get('schema_version') == 2, 'Formal brand catalog requires native bindings')
    return validate_catalog(data, read_json(root / 'data/brand-sets/equipment-ui.json'))


def by_key(catalog):
    return {item['entity_key']: item for item in catalog['brands']}


def image_reference(root, entity_key):
    item = by_key(load_catalog(root))[entity_key]
    return dict(entity_key=entity_key, filename=item['wiki_filename'], template='TD2品牌图片',
                parameters={'品牌': item['entity_ref']}, confirmed_on_wiki=item['published_icon']['confirmed_on_wiki'])


def native_binding(crafting, source, uid):
    from tools.equipment import native_tree as tree
    nodes = [n for n in crafting.document(source)['children'] if n['header'].startswith('GearSet ')
             and re.search(r'uid=' + uid + r'\s*>', n['header'])]
    node, = nodes
    label = tree.prop(node, 'myUIName', '')
    locale = re.search(r'\bguid\s*=\s*#([A-Fa-f0-9]{32})', label)
    sprite = tree.prop(node, 'myIconSprite', '')
    sprite_id = re.search(r'\bmySpriteId = (-?\d+)', sprite)
    sheet = re.search(r'hunter/ui/spritesheets/[^\\"]+\.spritesheet', sprite, re.I)
    if not (locale and sprite_id and sheet):
        raise ValueError('Brand locale or sprite reference unavailable: ' + uid)
    return {'uid': uid, 'source': source, 'locale_guid': locale[1].upper(),
            'sprite': {'id': int(sprite_id[1]), 'sheet': sheet[0].lower()}}


def project_native(crafting):
    from tools.identity import raw_json
    catalog = raw_json(crafting.root / CATALOG)
    if catalog.get('schema_version') != 2:
        return
    for row in catalog['brands']:
        path = ['brands', {'key': 'entity_ref', 'value': row['entity_ref']}]
        try:
            source = row['native']['source']
            value = native_binding(crafting, source, row['native']['uid'])
            locale = value['locale_guid']
            zh_name = crafting.native.localization()[locale].strip()
            en_name = crafting.native.localization('en')[locale].strip()
            if not zh_name or not en_name:
                raise ValueError('Brand locale is empty: ' + locale)
            crafting.unit([*path, 'native'], value, file=CATALOG)
            crafting.unit([*path, 'native_available'], True, file=CATALOG)
        except (OSError, ValueError, KeyError) as error:
            crafting.missing('brand-asset:' + row['entity_ref'], error)
            crafting.unit([*path, 'native_available'], False, file=CATALOG)
