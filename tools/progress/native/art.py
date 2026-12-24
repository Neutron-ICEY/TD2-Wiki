"""Native pictures shared by the extraction scripts: sprite cells, sheets and their Registry rows."""
import hashlib
import re

from PIL import Image
from tools.asset_import.native_icons import sprite_art, sprite_id
from .paths import CURRENT, OUT as SRC

assets, sheets = [], {}


def register(id_, name_, label, evidence, reason, folder, **extra):
    path = SRC / folder / name_
    assets.append({'id': id_, 'kind': 'assets', 'source': folder + name_, 'title': 'File:' + name_, 'namespace': 6,
                   'related_entity': None, 'ownership': 'manual', 'asset_relationships': [],
                   'naming': {'scheme': 'td2-en-v1', 'category': 'UI', 'subtype': None, 'english_label': label,
                              'evidence': evidence, 'status': 'ready'},
                   'content_sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'change_reason': reason, **extra})


def sprite(ref):
    """Crop by UV, so a sheet that was exported at another size still yields the right cell."""
    sheet = ref['sheet'].lower()
    if sheet not in sheets:
        text = (CURRENT / f'raw_files/hunter/ui/spritesheets/{sheet}.spritesheet.decompiled').read_text('utf8', 'replace')
        image, cells, names = Image.open(CURRENT / f'images/hunter/baked/ui/spritesheets/{sheet}.png'), {}, {}
        for match in re.finditer(r'\{([^{}]*myName[^{}]*)\}', text):
            get = lambda key: float(re.search(key + r' = ([-\d.e]+)', match[1])[1])  # noqa: E731
            label = re.search(r'myName = "([^"]*)"', match[1])[1]
            x, y = get('myX') * image.width, get('myY') * image.height
            box = tuple(map(round, (x, y, x + get('myW') * image.width, y + get('myH') * image.height)))
            # Some older sheets keep mixed case in the export while records use the lower-case ID.
            cells[sprite_id(label)] = cells[sprite_id(label.lower())] = box
            names[sprite_id(label)] = names[sprite_id(label.lower())] = label
        sheets[sheet] = image, cells, names
    image, cells, _ = sheets[sheet]
    return sprite_art(image.crop(cells[ref['id']]))


def sprite_name(ref):
    """Name the client gives the cell."""
    sprite(ref)
    return sheets[ref['sheet'].lower()][2][ref['id']]
