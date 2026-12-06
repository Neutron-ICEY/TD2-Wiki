from collections import defaultdict
import json
import re

from tools.equipment import native_tree as tree
from tools.equipment.weapons_native import EMBEDDED_NAMES
from tools.skills.native import Skills, identity
from .localization import embedded_english


GSD = 'hunter/game system data/'
JUICE = GSD + 'juice/'
GEN = JUICE + 'itemgeneration/'
ITEM_SCHEMA = GSD + 'fruit/item/items.fruit'
GEN_SCHEMA = GSD + 'fruit/item/itemgeneration.fruit'


def read_json(path):
    return json.loads(path.read_bytes())


def target(value):
    if value is None or value.endswith('= NULLREFERENCE'):
        return None
    return tree.reference(value[value.index('<'):])['uid']


def numbers(node):
    return [float(line.rsplit(' ', 1)[1]) for line, _ in node['properties']]


def fields(node):
    return dict(line.split(' ', 1) for line, _ in node['properties'])


class Source(Skills):
    def __init__(self, root, identities):
        super().__init__(root)
        self.root = root
        self.ids = identities
        self.icons = {}
        self._icon_owners = set()
        self.attributes = set()
        self.bound_texts = {}
        self.inactive_names = {}
        self.paths = set()
        self._schemas = {}

    def read(self, source):
        self.paths.add('raw_files/' + source)
        return super().read(source)

    def localized(self, node, field, optional=False):
        binding = super().localized(node,field,optional=True)
        if binding is None:
            if field=='myUIName' and node['header'].startswith('AttributeDefinition '):
                raw = tree.prop(node,field,'')
                if 'enabled = false' in raw:
                    self.inactive_names[identity(node)] = raw
            if not optional:
                raise ValueError('Missing native text binding for '+field+' in '+node['header'])
            return None
        guid = binding['guid']
        native = self.bound_texts.setdefault(guid,dict(binding))
        if not binding['en'] and (not binding['zh'] or guid in EMBEDDED_NAMES):
            literal = embedded_english(tree.prop(node,field))
            if literal and literal != '|empty|':
                if native.get('embeddedEn',literal) != literal:
                    raise ValueError('Conflicting embedded English for '+guid)
                native.update(embeddedEn=literal,enSource='embedded-item-name')
        return binding

    def text(self, source):
        self.paths.add('raw_files/' + source)
        return self.native.file(source).read_text('utf-8-sig')

    def locate(self, uid, kinds):
        row, = [r for r in self.ids[uid] if r[0] in kinds]
        return row[2], self.item(row[2], row[0], uid)

    def default(self, source, kind, key):
        if source not in self._schemas:
            self._schemas[source] = self.text(source)
        body, = re.findall(r'^class ' + kind + r'\b[^\n]*\n\{([^}]*)\n\}', self._schemas[source], re.M)
        val, = re.findall(r'^\s*\w+\s+' + key + r'\s+([-\w.]+)', body, re.M)
        return val.removesuffix('f')

    def owner(self, row, field):
        for ancestor in self.native.lineage(row):
            node = self.item(ancestor['_source'], ancestor['resource_type'], ancestor['resource_uid'])
            if tree.prop(node,field) is not None or tree.child(node,field) is not None:
                return node
        return None

    def register_icon(self, node):
        from tools.skills.native import sprite
        binding = sprite(node)
        if binding is None:
            return None
        key = binding['sheet'] + '#' + str(binding['id'])
        self.icons[key] = binding
        return key

    def resolve_icons(self):
        from tools.skills.media import Media
        from tools.asset_import.native_icons import locator
        from tools.equipment.weapons_native import WeaponNative
        from tools.skills.media import sprite_id
        game = WeaponNative(self.raw)
        recipes = read_json(self.root/'data/asset-import/native-icons.json')['assets']
        index = defaultdict(list)
        preferred = defaultdict(dict)
        used_sheets = {v['sheet'] for v in self.icons.values()}
        selected = {uid for uid, rows in self.ids.items() if any(r[0] == 'PrototypeLayout' for r in rows)}
        selected.update(self._icon_owners)
        for asset, recipe in recipes.items():
            definitions = recipe.get('definitions', [])
            if definitions and ('cell' in recipe or any(d['uid'].upper() in selected for d in definitions)):
                (sheet, sid), paths = locator(game, recipe)
                self.paths.update(paths)
            elif recipe.get('sheet') in used_sheets and recipe.get('name'):
                sheet, sid = recipe['sheet'], sprite_id(recipe['name'])
            else:
                continue
            index[(sheet, sid)].append(asset)
            if 'cell' in recipe:
                bounds = tuple(recipe['cell'])
                if preferred[sheet].setdefault(sid,bounds)!=bounds:
                    raise ValueError('Conflicting registered native cells: '+asset)
        media = Media(self.root)
        for sheet in sorted(used_sheets):
            wanted = {v['id'] for v in self.icons.values() if v['sheet'] == sheet}
            _, texture, cells = media.atlas(sheet, wanted, preferred[sheet])
            self.paths.update(['raw_files/'+sheet+'.decompiled', texture])
            for sid in wanted:
                name, rect = cells[sid]
                row = self.icons[sheet+'#'+str(sid)]
                assets = index[(sheet, sid)]
                row.update(sprite=name, bounds=list(rect), texture=texture,
                           asset_refs=sorted(assets))


def unique_row(result, uid, value):
    if uid in result:
        raise ValueError('Duplicate native identity ' + str(uid))
    result[uid] = value
