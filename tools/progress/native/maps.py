"""Render base maps from the client’s map and building models."""
import argparse
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from .paths import BAKED, OUT as REVIEW, SESSIONS
from .sources import MAPS, blocks, numbers

OUT, DATA = REVIEW / 'assets/map', REVIEW / 'data/map'
MODELS = [SESSIONS[n] / 'export/models/hunter' for n in ('models', 'buildings', 'places', 'raids', 'dam')]
PIXELS = 12_000_000  # MediaWiki makes no smaller copies of a picture above 12.5 million pixels.
MEGAMAP, VIRGINIA = 'baked/ui/megamap/', 'baked/art/props/virginia megamaps/'
DC, NYC, WEST, VIR, OSA = ('672729d158ff58240000831f17e6ca15', '4af94da95cc6e4e6000364bc764fca95', '6eb4a61968c1283200038760f2dd818e',
                           '652ef1c85a8ab28500006f35799c8627', '1f8429c85c6d41550005961686308fe5')
DAM = 'baked/art/worldmodule/wm_rfl_0824/wm_rfl_0824_a#'
RAID, HUNT = '88302af65b0290db0010aa5aa6a35c87', '6eb4a6196788fa4100203f892660fa35'
CABINS = {'d': (743.52, -1162.54), 'g': (648.383, -835.719), 'h': (670.486, -867.487), 'i': (761.248, -768.912), 'j': (808.429, -915.04), 'k': (849.083, -1006.47),
          'l': (835.847, -1222.56), 'm': (982.655, -1323.87), 'e': (1076.01, -1232.55), 'u': (770.768, -1068.84)}

# key: name of the zone, map, frame (west, south, east, north in metres), layers from the bottom to the top: kind, model, place of the model.
# A place that was built a second time on another map only moved, by the distance between the same named zone on both: other = map, metres east, metres north.
REGIONS = {
    'dc': {'map': DC, 'frame': (-2950, -2050, 3000, 1300), 'layers': [
        ('water', MEGAMAP + 'megamap_water'), ('park', MEGAMAP + 'megamap_parks'), ('block', MEGAMAP + 'megamap_footprints', 'turned'),
        ('building', f'maps/{DC}/settings/c313753a5954c2b6000049b68c7d6074/mergedmesh'), ('building', f'maps/{DC}/settings/c313753a5954c2b6000049b68c7d6074/tidalbasin'),
        ('building', 'baked/art/worldmodule/wm_msv_0251/wm_msv_0251_i', (-1184.67, -936.872)), ('building', 'baked/art/worldmodule/wm_msv_0294/wm_msv_0294_a', (-1.528, 0.585)),
        ('building', 'baked/art/worldmodule/wm_msv_0251/wm_msv_0251_d', (113.499, -910.877)), ('building', 'baked/art/worldmodule/wm_msv_0251/wm_msv_0251_f', (2380.44, -875.863)),
        ('building', 'baked/art/props/pr_msv_1695/pr_msv_1695_a_lastlod', (-0.289, -1828.23))]},
    'manhattan': {'map': NYC, 'frame': (-3400, -2450, 1750, 1350), 'layers': [
        ('water', MEGAMAP + 'warlockville_water'), ('park', MEGAMAP + 'warlockville_parks'), ('block', 'baked/' + MEGAMAP + 'footprint_warlock'),
        ('building', f'maps/{NYC}/settings/b581cac85d91cc5c00062b7b027b29ca/mergedmesh')]},
    'westside': {'map': WEST, 'frame': (-4150, -450, -1650, 1850), 'layers': [
        ('water', MEGAMAP + 'druidsville_water'), ('park', MEGAMAP + 'druidsville_parks'), ('block', 'baked/' + MEGAMAP + 'footprint_druidsville'),
        ('building', f'maps/{WEST}/mergedmesh/mergedmesh_druidsville')]},
    'brooklyn': {'map': VIR, 'frame': (-1100, 800, 1150, 2300), 'layers': [
        ('water', MEGAMAP + 'virginia_water'), ('park', MEGAMAP + 'virginia_parks'), ('block', MEGAMAP + 'footprint_virginia'),
        ('building', 'baked/art/vir_openworld_mergedmesh'), ('building', VIRGINIA + 'megamap_openworld_buildings_bridges')]},
    'pentagon': {'map': OSA, 'frame': (-2000, 560, -720, 1760), 'other': (HUNT, 1034.075, -3588.282), 'layers': [
        ('water', MEGAMAP + 'pentagon_water'), ('park', MEGAMAP + 'pentagon_parks'), ('street', MEGAMAP + 'pentagon_parkings'),
        ('street', MEGAMAP + 'pentagon_secondary_streets'), ('street', MEGAMAP + 'pentagon_streets'),
        ('building', f'maps/{OSA}/settings/d165bd135ce2a91c00037afd2c22bdea/pentagoncustom')]},
    'coneyisland': {'map': OSA, 'frame': (-2350, -2150, -750, -1200), 'layers': [
        ('water', MEGAMAP + 'coneyisland_water'), ('park', MEGAMAP + 'coneyisland_park'), ('park', MEGAMAP + 'coneyisland_park2'),
        ('building', f'maps/{OSA}/settings/d165bd135ce2a91c00037afd2c22bdea/mergedmesh_coney_island')]},
    'kenly': {'map': VIR, 'frame': (-430, -420, 430, 360), 'layers': [
        ('water', MEGAMAP + 'odd_1_water'), ('park', MEGAMAP + 'odd_1_parks'), ('building', f'maps/{VIR}/settings/050e04265c5bffb200033fb6eba24b3c/mergedmesh'),
        *(('building', f'maps/{VIR}/odd_buildings_mesh/mergedmesh_{n}') for n in ('church', 'library', 'temple'))]},
    'zoo': {'map': OSA, 'frame': (560, 640, 1560, 1300), 'layers': [
        *((kind, f'baked/art/worldmodule/wm_rfl_0339/wm_rfl_0339_o#{part}', (984.935, 972.453)) for kind, part in (
            ('park', 'TerrainGreen'), ('water', 'Water'), ('street', 'Paths'), ('block', 'Enclosure'), ('building', 'EnclosureWalls'), ('building', 'Rocks'), ('building', 'Buildings')))]},
    'whiteoak': {'map': OSA, 'frame': (420, -1480, 1420, -680), 'layers': [
        ('water', MEGAMAP + 'mm19_water'), ('park', MEGAMAP + 'mm19_satellite'), ('building', f'maps/{OSA}/settings/d165bd135ce2a91c00037afd2c22bdea/mm19_campdavid'),
        *(('building', f'baked/art/worldmodule/wm_rfl_0339/wm_rfl_0339_{n}', at) for n, at in CABINS.items())]},
    'meret': {'map': OSA, 'frame': (-3900, 3200, -3150, 3800), 'layers': [('park', MEGAMAP + 'ninc_satellite'), ('building', 'baked/art/props/mergedmesh_ninc01')]},
    'airport': {'map': RAID, 'frame': (-600, -700, 1100, 1500), 'other': (HUNT, 2314.079, -3585.63), 'layers': [
        ('park', MEGAMAP + 'raidsville_satellite'), ('water', MEGAMAP + 'raidsville_water'), ('building', f'maps/{RAID}/settings/c520fec05bf2fc61013b9247eacc7846/inc01_mergedmesh')]},
    'foundry': {'map': RAID, 'frame': (-1500, 150, -200, 1450), 'other': (HUNT, -2430.95, -3587.506), 'layers': [
        ('park', MEGAMAP + 'raidsville_satellite_inc02'), ('water', MEGAMAP + 'raidsville_water_inc02'), ('building', f'maps/{RAID}/settings/c520fec05bf2fc61013b9247eacc7846/inc02_mergedmesh')]},
    'armyterminal': {'map': VIR, 'frame': (-2450, -1560, -1450, -760), 'layers': [
        ('water', MEGAMAP + 'virginia_mm40_water'), ('water', MEGAMAP + 'virginia_mm42_water'), ('building', VIRGINIA + 'megamap_mm42_buildings')]},
    'museum': {'map': VIR, 'frame': (-450, -2100, 60, -1600), 'layers': [('park', MEGAMAP + 'virginia_mm41_parks'), ('building', VIRGINIA + 'megamap_mm41_buildings')]},
    'refinery': {'map': VIR, 'frame': (1500, -1800, 2300, -1200), 'layers': [
        ('water', MEGAMAP + 'virginia_mm40_water'), ('water', MEGAMAP + 'virginia_mm42_water'), ('building', VIRGINIA + 'megamap_mm40_buildings')]},
    'dam': {'map': HUNT, 'frame': (2650, 2600, 3650, 3500), 'layers': [(kind, DAM + part, (3157.28, 3073.36)) for kind, part in (('park', 'terrain'), ('water', 'water'), ('building', 'arch'))]},
}
# Judged by eye on the page: dark enough for white, cyan and orange marks, with roofs and streets still apart when the whole city is in view.
GROUND = (20, 23, 26)
COLOURS = {'water': (13, 23, 32), 'park': (20, 28, 24), 'street': (29, 33, 36), 'block': (28, 32, 36)}
LOW, HIGH, LIGHT = np.array((40, 46, 52)), np.array((60, 67, 74)), np.array((-.42, .80, .42))


def load(name, move=None):
    """Corners of the triangles in the world: triangle, corner, (x, y, z)."""
    name, _, part = name.partition('#')
    path = next(p for p in (root / (name + '.obj') for root in MODELS) if p.is_file())
    points, faces, group = [], [], ''
    for line in open(path, encoding='utf8'):
        if line.startswith('v '):
            points.append(line.split()[1:4])
        elif line.startswith('g '):
            group = line.rstrip().rsplit('_', 1)[-1]
        elif line.startswith('f ') and part in ('', group):
            faces.append([int(v.split('/')[0]) - 1 for v in line.split()[1:4]])
    points = np.array(points, float)
    world = np.stack([-points[:, 1], points[:, 2], points[:, 0]], 1)
    if move == 'turned':
        world *= (-1, 1, -1)
    elif move:
        world += (move[0], 0, move[1])
    return world[np.array(faces)]


MARK = rb'resource = "[^"]*/(?:de_dirt_leaking|de_dirt_rustydrips|generic_posters|de_warlock_generic_graffiti|de_dirt_concrete_leaking|de_nrmwallwarp|de_primers_paintbase_wallmural)'


def read_marks(path):
    """Leaks, posters and graffiti of one bucket. They stick to walls, so outside a building they lie on its outline."""
    data = Path(path).read_bytes()
    if not re.search(MARK, data, re.I):
        return []
    found, map_ = [], Path(path).relative_to(BAKED).parts[0]
    for _, entity in blocks(data.decode('utf-8-sig', 'replace').replace('\r', '')):
        matrix = re.search(MARK.decode(), entity, re.I) and re.search(r'\n\t\tmatrix = \{\n(.*?)\n\t\t\}', entity, re.S)
        if matrix:
            at = [numbers(row)[3] for row in matrix[1].split('\n')[:3]]
            found.append([map_, round(at[0], 1), round(at[2], 1)])
    return found


CACHE = REVIEW / 'wall-marks.json'


def marks():
    if not CACHE.is_file():
        with ProcessPoolExecutor(8) as pool:
            rows = [row for part in pool.map(read_marks, [str(p) for p in BAKED.rglob('*.mbucket.decompiled')], chunksize=200) for row in part]
        CACHE.write_text(json.dumps(rows), 'utf8')
    return json.loads(CACHE.read_text('utf8'))


def fit(key):
    """Share of the marks on an outline, with the base map moved by up to 16 metres each way. The most has to be at no move.
    Places that are played indoors have too few marks outside to say anything."""
    region, reach = REGIONS[key], 16
    west, south, east, north = region['frame']
    ground = np.asarray(draw(key, ('building',), 1).convert('L')) > 127
    outline = np.zeros_like(ground)
    for a, b in ((outline[1:], ground[1:] != ground[:-1]), (outline[:-1], ground[1:] != ground[:-1]),
                 (outline[:, 1:], ground[:, 1:] != ground[:, :-1]), (outline[:, :-1], ground[:, 1:] != ground[:, :-1])):
        a |= b
    spots = [row[1:] for row in marks() if row[0] == region['map']]
    if 'other' in region:
        spots += [(row[1] - region['other'][1], row[2] - region['other'][2]) for row in marks() if row[0] == region['other'][0]]
    spots = [(x - west, north - z) for x, z in spots if west + reach + 1 < x < east - reach - 1 and south + reach + 1 < z < north - reach - 1]
    if len(spots) < 40:
        return key, len(spots), None
    x, y = np.floor(np.array(spots)).T.astype(int)
    near = np.zeros(len(x), bool)  # Only where a wall is close enough to say something.
    for dx in range(-reach, reach + 1, 2):
        for dy in range(-reach, reach + 1, 2):
            near |= outline[y + dy, x + dx]
    x, y = x[near], y[near]
    share = {(dx, dy): outline[y + dy, x + dx].mean() for dx in range(-reach, reach + 1) for dy in range(-reach, reach + 1)}
    best, values = max(share, key=share.get), np.array(list(share.values()))
    return key, len(x), {'here': round(float(share[0, 0]), 3), 'most': round(float(share[best]), 3), 'at': [int(best[0]), int(-best[1])],
                         'mean': round(float(values.mean()), 3), 'spread': round(float(values.std()), 3)}


def scale(frame):
    """Pixels to a metre. Small places need no more than three."""
    west, south, east, north = frame
    return min(3, (PIXELS / ((east - west) * (north - south))) ** .5)


def draw(key, only=None, size=None):
    region = REGIONS[key]
    west, south, east, north = region['frame']
    unit = size or scale(region['frame'])
    width, height = round((east - west) * unit), round((north - south) * unit)
    fine = 1 if only else 2
    image = Image.new('RGB', (width * fine, height * fine), (0, 0, 0) if only else GROUND)
    pen, view = ImageDraw.Draw(image), np.array((unit * fine, unit * fine))
    for kind, name, *move in region['layers']:
        if only and kind not in only:
            continue
        shape = load(name, *move)
        flat = (shape[:, :, (0, 2)] - (west, north)) * (1, -1) * view
        inside = (flat.max(1) > 0).all(1) & (flat[:, :, 0].min(1) < width * fine) & (flat[:, :, 1].min(1) < height * fine)
        shape, flat = shape[inside], flat[inside]
        if kind == 'building':
            order = np.argsort(shape[:, :, 1].max(1), kind='stable')  # From low to high, so a roof covers what stands under it.
            shape, flat = shape[order], flat[order]
            normal = np.cross(shape[:, 1] - shape[:, 0], shape[:, 2] - shape[:, 0])
            normal /= np.maximum(np.linalg.norm(normal, axis=1), 1e-9)[:, None]
            normal *= np.where(normal[:, 1] < 0, -1, 1)[:, None]
            tone = np.clip(shape[:, :, 1].mean(1) / 70, 0, 1)[:, None] ** .6
            colours = ((LOW + (HIGH - LOW) * tone) * (.55 + .5 * np.clip(normal @ LIGHT, 0, 1))[:, None]).round().astype(int)
        else:
            colours = np.tile(COLOURS[kind], (len(flat), 1))
        for corners, colour in zip(flat.reshape(-1, 6).tolist(), colours.tolist()):
            pen.polygon(corners, fill=(255, 255, 255) if only else tuple(colour))
    return image if only else image.resize((width, height), Image.LANCZOS)


def save(key):
    picture = draw(key)
    path = OUT / file(key)
    picture.quantize(64, Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)
    return key, picture.size, path.stat().st_size


def file(key):
    return f'TD2-UI-Map{key.title()}-Background.png'


def heart(outline, name):
    """Where the name of a district stands: near its middle, with room for the whole line of text inside the outline."""
    a = np.array(outline, float)
    b, spots = np.roll(a, -1, 0), np.stack(np.meshgrid(*(np.linspace(*edge, 41) for edge in zip(a.min(0), a.max(0)))), -1).reshape(-1, 1, 2)
    side, text = b - a, np.array([len(name) * 1.2, 1.3])  # A line of text in units of its size.
    edge = (a + np.linspace(0, 1, 40)[:, None, None] * side).reshape(-1, 2)
    room = (np.abs(spots - edge) / text).max(-1).min(1)
    x, z = spots[..., 0], spots[..., 1]
    with np.errstate(divide='ignore', invalid='ignore'):
        crossed = ((a[:, 1] > z) != (b[:, 1] > z)) & (x < side[:, 0] * (z - a[:, 1]) / side[:, 1] + a[:, 0])
    room = np.where(crossed.sum(1) % 2, room, -1)
    cross = a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]
    middle = ((a + b) * cross[:, None]).sum(0) / cross.sum() / 3
    return spots[np.where(room > room.max() * .8, np.linalg.norm((spots[:, 0] - middle) / text, axis=-1), np.inf).argmin(), 0].tolist()


def describe():
    """Regions with their frame, their official name and, for a whole city, the districts. Districts are in metres from the left and upper edge of the picture."""
    zones, regions = json.loads((DATA / 'zones.json').read_text('utf8'))['zones'], {}
    for key, region in REGIONS.items():
        west, south, east, north = region['frame']
        found = {}
        for row in zones:
            x, z = heart(row['outline'], row['name'])
            if row['map'] == region['map'] and west < x < east and south < z < north:
                found.setdefault(row['name'], {'name': row['name'], 'x': round(x - west), 'y': round(north - z), **({'dark': True} if '_dz' in row['zone'] else {}),
                                               'outline': ' '.join(f'{round(a - west)},{round(north - b)}' for a, b in row['outline'])})
        if key not in MAPS and len(found) != 1:
            raise ValueError(f'{key}: {list(found)}')
        regions[key] = {'name': MAPS.get(key) or next(iter(found)), 'file': file(key), 'map': region['map'], 'west': west, 'north': north,
                        'width': east - west, 'height': north - south, **({'other': dict(zip(('map', 'x', 'z'), region['other']))} if 'other' in region else {}),
                        'districts': list(found.values()) if key in MAPS else [], 'evidence': [name for _, name, *_ in region['layers']]}
    (DATA / 'regions.json').write_bytes((json.dumps({
        'note': '地图页的底图。west、north 是图片左缘与上缘的世界坐标，width、height 是图片覆盖的范围，都以米计；other 是同一地点的另一份地图，坐标减去 x、z 后与底图重合；'
                'evidence 是组成底图的原生模型。', 'regions': regions}, ensure_ascii=False, indent=1) + '\n').encode('utf8'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('regions', nargs='*')
    parser.add_argument('--check', action='store_true', help='measure the fit')
    options = parser.parse_args()
    keys = options.regions or list(REGIONS)
    if options.check:
        marks()
        with ProcessPoolExecutor(5) as pool:
            for row in pool.map(fit, keys):
                print(*row)
        sys.exit()
    with ProcessPoolExecutor(5) as pool:
        for row in pool.map(save, keys):
            print(*row)
    describe()
