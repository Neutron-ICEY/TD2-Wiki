"""Reproducible candidates for a season's UI artwork. Publication uses registered bytes."""
from hashlib import sha256
from io import BytesIO
from pathlib import PurePosixPath

from .native import one


def pass_cells(sections, substitutions):
    """Keep the game's presentation art separate from the actual loot identity."""
    rewards = sections['rewards']
    order, cells = {}, []
    available = set()
    for tier in sections['tiers']:
        source = tier['texture']
        if tier['uid'] in substitutions:
            item = substitutions[tier['uid']]
            available.add(tier['uid'])
            entries = rewards['groups'][tier['group']]['entries']
            grant = one(entries, 'inventory icon substitution')
            if grant.get('item') != item or not rewards['items'][item]['icon']:
                raise ValueError('Pass icon not granted by this tier')
            source = rewards['items'][item]['icon']
        path = PurePosixPath(source.lower())
        if (path.suffix != '.dds' or not path.is_relative_to('hunter/baked/ui/loose_images')
                or '..' in path.parts or '\\' in source):
            raise ValueError('Unexpected pass texture: ' + source)
        cells.append(order.setdefault(path.with_suffix('.png').as_posix(), len(order)))
    if available != substitutions.keys():
        raise ValueError('Unknown pass tier substitution')
    return list(order), cells


def pass_sheet(root, sections, substitutions, columns):
    from PIL import Image
    from tools.skills.media import png
    paths, _ = pass_cells(sections, substitutions)
    sheet = Image.new('RGBA', (columns * 512, ((len(paths) + columns - 1) // columns) * 256))
    sources = []
    for i, path in enumerate(paths):
        raw = (root / 'resources/game/current/images' / path).read_bytes()
        with Image.open(BytesIO(raw)) as source:
            if source.size not in ((256, 128), (512, 256)) or source.mode != 'RGBA' or not source.getbbox():
                raise ValueError('Invalid pass art: ' + path)
            cell = source if source.size == (512, 256) else source.resize((512, 256), Image.Resampling.LANCZOS)
            sheet.paste(cell, (i % columns * 512, i // columns * 256))
        sources.append(dict(path=path, sha256=sha256(raw).hexdigest()))
    return png(sheet), dict(columns=columns, source_set=sections['pass_uid'], cells=sources)


def apparel_sheet(root, items, columns):
    """Individual inventory views for multi-item outfit rewards, in grant order."""
    from PIL import Image, ImageOps
    from tools.skills.media import png
    sheet = Image.new('RGBA', (columns * 256, ((len(items) + columns - 1) // columns) * 192))
    for i, item in enumerate(items):
        path = PurePosixPath(item['icon'].lower())
        if (path.suffix != '.dds' or not path.is_relative_to('hunter/baked/ui/loose_images/generated icons')
                or '..' in path.parts or '\\' in item['icon'] or item['type'] != 'ArmorItem'):
            raise ValueError('Unexpected apparel icon: ' + item['uid'])
        with Image.open(root / 'resources/game/current/images' / path.with_suffix('.png')) as source:
            if source.mode != 'RGBA' or not source.getbbox():
                raise ValueError('Invalid apparel art: ' + item['uid'])
            icon = ImageOps.contain(source.crop(source.getbbox()), (216, 160), Image.Resampling.LANCZOS)
            sheet.paste(icon, (i % columns * 256 + (256 - icon.width) // 2,
                               i // columns * 192 + (192 - icon.height) // 2))
    return png(sheet)


def modifier_icon(media, icon):
    from tools.asset_import.native_icons import sprite_art
    from tools.skills.media import png
    sheet = 'hunter/ui/spritesheets/' + icon['sheet'] + '.spritesheet'
    atlas, _, glyphs = media.atlas(sheet, {icon['id']})
    cell, rect = glyphs[icon['id']]
    return png(sprite_art(atlas.crop(rect))), dict(icon, name=cell, rect=list(rect))
