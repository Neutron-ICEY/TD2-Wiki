"""Rebuild registered Wiki icons from current native sprites."""
import argparse
import json
import re
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageOps

from tools.equipment.weapons_native import WeaponNative
from tools.equipment import native_tree
from tools.equipment.crafting import CURRENCIES
from tools.publish.bundle import digest, json_bytes, safe_path
from tools.skills.maintenance import replace
from tools.skills.media import Media, mask, png, sprite_id


CATALOG = 'data/asset-import/native-icons.json'
PROVENANCE = 'evidence/asset-import/native/wiki-icons/current.json'
REGISTRY = 'publishing/registry.json'
CURRENT = 'resources/game/current'


def read(path):
    return json.loads(path.read_bytes())


def native_binding(game, definition):
    source = definition['source']
    safe_path(game.root, source)
    if source == CURRENCIES:
        # The currency archive may contain isolated invalid text outside a binding.
        raw = game.file(source).read_bytes().decode('utf-8-sig', errors='replace')
        uid = definition['uid'].upper()
        identity = re.compile(r'^CurrencyDefinition .*\buid=' + uid + r'\b')
        node, = (n for n in native_tree.walk(native_tree.parse(raw)) if identity.search(n['header']))
        sprite = native_tree.prop(node, 'myIconSprite', '')
        match = re.search(r'mySpriteId\s*=\s*(-?\d+).*?mySpritesheet\s*=\s*F\\?"([^"\\]+)', sprite)
        if not match:
            raise ValueError('No native currency icon binding: ' + uid)
        return (match[2].lower(), int(match[1])), ['raw_files/' + source]
    record = game.record(source, definition['uid'])
    inputs = []
    for owner in game.lineage(record):
        inputs.append('raw_files/' + owner['_source'])
        sprite = game.direct(owner).get('myIconSprite')
        if sprite is not None:
            match = re.search(r'mySpriteId\s*=\s*(-?\d+).*?mySpritesheet\s*=\s*F\\?"([^"\\]+)', sprite)
            if match:
                return (match[2].lower(), int(match[1])), inputs
            break
    raise ValueError('No native icon binding for ' + source + '#' + definition['uid'])


def locator(game, recipe):
    if 'definitions' in recipe:
        keys, inputs = set(), set()
        for definition in recipe['definitions']:
            key, paths = native_binding(game, definition)
            keys.add(key)
            inputs.update(paths)
        if len(keys) != 1:
            raise ValueError('Native definitions no longer share one icon')
        return keys.pop(), inputs
    return (recipe['sheet'], sprite_id(recipe['name'])), set()


def sprite_art(region):
    art = mask(region)
    if art is None:
        art = region.convert('RGBA')
        if art.getchannel('A').getextrema() == (255, 255):
            raise ValueError('Native cell has neither a supported mask nor transparency')
    if not art.getchannel('A').getbbox():
        raise ValueError('Native cell is empty')
    return art


def canvas(region, recipe):
    size = tuple(recipe['size'])
    art = sprite_art(region)
    alpha = art.getchannel('A')
    if tint := recipe.get('tint'):
        art = Image.new('RGBA', art.size, tuple(bytes.fromhex(tint)))
        art.putalpha(alpha)
    if recipe['format'] == 'fit':
        art = art.crop(alpha.getbbox())
    padding = recipe.get('padding', 0)
    frame = tuple(side - 2 * padding for side in size)
    if art.size == size and not padding:
        return art
    scaled = ImageOps.contain(art, frame, Image.Resampling.LANCZOS)
    out = Image.new('RGBA', size)
    out.paste(scaled, ((size[0] - scaled.width) // 2, (size[1] - scaled.height) // 2))
    return out


def compose_native_icon(region, foreground, recipe):
    composition = recipe['composition']
    ring = sprite_art(region)
    alpha = ring.getchannel('A')
    # The cut is measured on the donor cell. Fit the ring before adding the glyph.
    box = tuple(round(value * side / 128) for value, side in zip(composition['clear_box'], ring.size * 2))
    alpha.paste(0, box)
    ring.putalpha(alpha)
    plate = canvas(ring, recipe)

    glyph = sprite_art(foreground).getchannel('A')
    left, top, right, bottom = glyph.getbbox()
    inverse_scale = (bottom - top) / composition['foreground']['height']
    offset_x = (left + right - plate.width * inverse_scale) / 2
    offset_y = (top + bottom - plate.height * inverse_scale) / 2
    centered = glyph.transform(plate.size, Image.Transform.AFFINE,
                               (inverse_scale, 0, offset_x, 0, inverse_scale, offset_y),
                               Image.Resampling.BICUBIC)
    occupied = plate.getchannel('A').point(lambda value: 255 if value else 0)
    if ImageChops.multiply(centered, occupied).getbbox():
        raise ValueError('Native foreground overlaps the retained ring')
    layer = Image.new('RGBA', plate.size, 'white')
    layer.putalpha(centered)
    return Image.alpha_composite(plate, layer)


def collect(root, catalog, entries, reuse=None):
    """Return payloads and input proofs after resolving the entire requested set."""
    game = WeaponNative(root / CURRENT / 'raw_files')
    media = Media(root)
    bindings = {}
    foregrounds = {}
    wanted = defaultdict(set)
    preferred = defaultdict(dict)
    reuse = reuse or {}
    for identity, recipe in catalog.items():
        if identity not in entries or entries[identity]['kind'] != 'assets':
            raise ValueError('Native icon is missing its Registry asset: ' + identity)
        if recipe['format'] not in {'empty', 'mask', 'fit'}:
            raise ValueError('Unknown icon canvas format: ' + identity)
        if recipe['format'] != 'empty':
            binding, sources = locator(game, recipe)
            sheet, uid = binding
            safe_path(game.root, sheet + '.decompiled')
            bindings[identity] = binding, sources
            if identity not in reuse or 'composition' in recipe:
                wanted[sheet].add(uid)
                if 'cell' in recipe:
                    bounds = tuple(recipe['cell'])
                    if preferred[sheet].setdefault(uid, bounds) != bounds:
                        raise ValueError('Conflicting native cells: ' + identity)
        if 'composition' in recipe:
            binding, _ = locator(game, recipe['composition']['foreground'])
            sheet, uid = binding
            safe_path(game.root, sheet + '.decompiled')
            foregrounds[identity] = binding
            wanted[sheet].add(uid)
    atlases = {sheet: media.atlas(sheet, ids, preferred[sheet]) for sheet, ids in wanted.items()}

    @lru_cache(None)
    def checksum(path):
        return digest(safe_path(media.current, path).read_bytes())

    payloads, records = {}, {}
    for identity, recipe in catalog.items():
        info = {'size': recipe['size'], 'inputs': {}}
        if 'image_source_kind' in recipe:
            info['image_source_kind'] = recipe['image_source_kind']
        if recipe['format'] == 'empty':
            content = png(Image.new('RGBA', tuple(recipe['size'])))
        else:
            (sheet, uid), sources = bindings[identity]
            if identity in reuse and identity not in foregrounds:
                prior, content = reuse[identity]
                if prior['native']['sprite'] != {'id': uid, 'sheet': sheet} or digest(content) != prior['sha256']:
                    raise ValueError('Reviewed logo does not match current binding: ' + identity)
                if any(checksum(path) != sha for path, sha in prior['sources'].items()):
                    raise ValueError('Reviewed logo inputs changed: ' + identity)
                texture = next(path for path in prior['sources'] if path.startswith('images/'))
                name, coords = prior['sprite_name'], prior['bounds']
            else:
                image, texture, cells = atlases[sheet]
                if uid not in cells:
                    raise ValueError('Native icon sprite missing: ' + identity)
                name, coords = cells[uid]
                region = image.crop(coords)
                if 'mask_channel' in recipe:
                    # Some opaque RGBA menu sheets store independent masks in their colour channels.
                    channel = recipe['mask_channel']
                    if channel not in ('R', 'G', 'B') or channel not in region.getbands():
                        raise ValueError('Invalid native mask channel: ' + identity)
                    region = region.getchannel(channel)
                if identity in foregrounds:
                    foreground_sheet, foreground_id = foregrounds[identity]
                    atlas, foreground_texture, sprites = atlases[foreground_sheet]
                    if foreground_id not in sprites:
                        raise ValueError('Native foreground sprite missing: ' + identity)
                    _, foreground_bounds = sprites[foreground_id]
                    content = png(compose_native_icon(region, atlas.crop(foreground_bounds), recipe))
                    sources.update(('raw_files/' + foreground_sheet + '.decompiled', foreground_texture))
                    composition = recipe['composition']
                    foreground = dict(composition['foreground'], sprite_id=foreground_id,
                                      bounds=list(foreground_bounds), texture=foreground_texture)
                    info.update(texture=texture, composition=dict(composition, foreground=foreground))
                else:
                    content = png(canvas(region, recipe))
            sources.update(('raw_files/' + sheet + '.decompiled', texture))
            if 'mask_channel' in recipe:
                info['mask_channel'] = recipe['mask_channel']
            info.update(sheet=sheet, sprite_id=uid, sprite=name, bounds=list(coords),
                        inputs={path: checksum(path) for path in sorted(sources)})
        payloads[identity] = content
        records[identity] = dict(info, sha256=digest(content), source=entries[identity]['source'])
    return payloads, records


def state(root):
    registry = read(root / REGISTRY)
    catalog = read(root / CATALOG)
    if catalog['schema_version'] != 1:
        raise ValueError('Unknown native icon catalog version')
    return registry, {row['id']: row for row in registry['entries']}, catalog['assets']


def stage(root, output, reuse=None):
    _, entries, catalog = state(root)
    payloads, records = collect(root, catalog, entries, reuse)
    for identity, record in records.items():
        before = safe_path(root, record['source']).read_bytes()
        record['previous_sha256'] = digest(before)
        if record['previous_sha256'] != entries[identity]['content_sha256']:
            raise ValueError('Unregistered icon change: ' + identity)
    output.mkdir(parents=True)
    for identity, content in payloads.items():
        (output / Path(records[identity]['source']).name).write_bytes(content)
    report = {'schema_version': 1, 'registry_sha256': digest((root / REGISTRY).read_bytes()),
              'catalog_sha256': digest((root / CATALOG).read_bytes()), 'assets': records}
    (output / 'review.json').write_bytes(json_bytes(report))
    return report


def install(root, review):
    registry_file = root / REGISTRY
    start = registry_file.read_bytes()
    registry, entries, catalog = state(root)
    report = read(review / 'review.json')
    if (report['registry_sha256'] != digest(start) or report['catalog_sha256'] != digest((root / CATALOG).read_bytes())
            or report['assets'].keys() != catalog.keys()):
        raise ValueError('Native icon review is stale. Generate a fresh candidate.')
    _, regenerated = collect(root, catalog, entries)
    writes = {}
    provenance = []
    for identity, record in report['assets'].items():
        entry = entries[identity]
        target = safe_path(root, entry['source'])
        before = target.read_bytes()
        content = safe_path(review, target.name).read_bytes()
        if (record['source'] != entry['source'] or record['previous_sha256'] != digest(before)
                or record['sha256'] != digest(content)
                or regenerated[identity] != {k: v for k,v in record.items() if k != 'previous_sha256'}):
            raise ValueError('Native icon bytes changed during review: ' + identity)
        writes[target] = before, content
        entry['content_sha256'] = record['sha256']
        entry['native_image_source'] = CATALOG + '#' + identity
        if 'image_source_kind' in record:
            entry['image_source_kind'] = record['image_source_kind']
        evidence = entry['naming']['evidence']
        if any('typed application' in e for e in evidence):
            entry['naming']['evidence'] = [f"{d['source']}#{d['uid']}" for d in catalog[identity]['definitions']]
        source = record.get('texture') or next((p for p in record['inputs'] if p.startswith('images/')), None)
        proof = dict(asset_id=identity, asset_ref=identity, derived_file=entry['source'],
                     derived_sha256=record['sha256'], size=record['size'],
                     en=entry['naming']['english_label'], conversion=catalog[identity]['format'],
                     provenance={'crop_box':record.get('bounds')},
                     inputs=[{'path':p,'sha256':sha} for p,sha in record['inputs'].items()])
        for key in ('image_source_kind', 'composition', 'mask_channel'):
            if key in record:
                proof['provenance'][key] = record[key]
        if source:
            proof.update(sprite=record['sprite'], sprite_definition={'path':'raw_files/'+record['sheet']+'.decompiled'},
                         original_atlas={'path':source,'sha256':record['inputs'][source]})
        provenance.append(proof)
    ledger = safe_path(root, PROVENANCE)
    writes[ledger] = (ledger.read_bytes() if ledger.exists() else None,
                      json_bytes({'schema_version':1,'assets':provenance}))
    writes[registry_file] = start, json_bytes(registry)
    accepted = []
    try:
        for path, (before, content) in writes.items():
            if (path.read_bytes() if path.exists() else None) != before:
                raise ValueError('Concurrent asset edit: ' + str(path))
            if content != before:
                replace(path, content)
                accepted.append((path, before, content))
    except BaseException:
        for path, before, content in reversed(accepted):
            if path.read_bytes() == content:
                if before is None:
                    path.unlink()
                else:
                    replace(path, before)
        raise
    return len(accepted)


def check(root):
    _, entries, catalog = state(root)
    contents, _ = collect(root, catalog, entries)
    stale = [identity for identity, content in contents.items()
             if digest(content) != entries[identity]['content_sha256']
             or content != safe_path(root, entries[identity]['source']).read_bytes()]
    if stale:
        raise ValueError('Native icon candidates differ: ' + ', '.join(stale))
    return len(contents)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('review', 'install', 'check'))
    parser.add_argument('directory', nargs='?', type=Path)
    args = parser.parse_args()
    root = Path.cwd()
    if args.action == 'check':
        print(f'{check(root)} native icon outputs reproduce exactly')
        return
    if args.directory is None:
        parser.error('Use a review directory under dist')
    directory = safe_path(root, args.directory.as_posix())
    if directory == root / 'dist' or not directory.is_relative_to(root / 'dist'):
        parser.error('Use a review directory under dist')
    if args.action == 'review':
        print(f"{len(stage(root, directory)['assets'])} native icon candidates")
    else:
        print(f'{install(root, directory)} local files updated')


if __name__ == '__main__':
    main()
