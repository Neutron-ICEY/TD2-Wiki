"""Extract mission entrances, landmarks and limited event places."""
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import re

from . import sources as records
from .paths import BAKED, OUT, RAW
from .sources import RECORD, blocks, numbers

DATA = OUT / 'data/map'
STONE = re.compile(r'myMission = "([^"]+\.mmission)",(?:\n\t\t\t\t\w+ = [^\n]*)*\n\t\t\t\ttype = "(RMeetingStone_Mission|HSDMeetingStone)"')

# The three bounties of the event, each with a content zone of its own. Zones carry no other mark, so the scan looks for their identities.
BOUNTIES = [f'hunter/game system data/juice/bounty/bnt_h_y8_s4_boss_0{n}.mbounty' for n in (1, 2, 3)]
# Only gameplay objectives qualify. Exclude settlement shops and donation boxes for every event.
EVENT_SCRIPTS = {
    'hunter/scripts/scr_lt_y8s4_winterevent_device.mscript': ('F5FE958D6B00058F00094EF947316B4C', 'F5FE958D6B00058F00094EFAF0AA50CA'),
}
EVENT = {'layer': 'polar-light', 'page': 'event-y8s4-polar-light'}

# Landmarks. The volume around each of them names it on the screen when a player walks in: layer, and the line that says what it is.
DISCOVERY = re.compile(r'discoverySetup = "[^"]*/discovery_(baseofoperation|settlement|forwardoperatingbase|lws_control_point|dz_mainentrance|darkzone_checkpoint|pearl_entrance)(?:_warlock)?\.propdiscovery"')
LANDMARKS = {'forwardoperatingbase': ('safehouse', None), 'lws_control_point': ('control', None),
             'settlement': ('settlement', 'B581CAC85DEE59980004E67370E1A1F5'), 'baseofoperation': ('settlement', 'B581CAC85D9B0C9F000397AD3BDB8DF6'),
             'dz_mainentrance': ('darkzone', '15AAF5F65EA82E470003611482783B60'), 'darkzone_checkpoint': ('darkzone', '6987B4C259A818C80002C5887E57824D'),
             'pearl_entrance': ('centralpark', None)}
# Doors of the classified assignments. A door names the configuration of its assignment, by file or by identity.
DOOR = re.compile(r'openDoorDungeon = "([^"]+)"|exoticSideMission = #(\w{32})')
ASSIGNMENTS = 'hunter/game system data/juice/exoticsidemissions/classified_assignments_config.juice'
UNRELEASED = 'its configuration is dated Y8S4.3 and the name has no Chinese line'
# The client's list of markers for a map that is not loaded, with the exact spot of the marker of a safe house or settlement.
# It draws the Pentagon and Coney Island in a corner of the capital, so these two only take the name.
MARKERS = 'hunter/game system data/juice/ui/offline_mapreferences.juice'
MARKER = re.compile(r'\n\t*OfflineMapReference (?:"([^"]*)"|(\S+))[^\n]*\n\t*\{\n(.*?)\n\t*\}', re.S)
ELSEWHERE = {'vol_DLCEP02_SM01_Beat03_SafeHouse': 'Pentagon Library', 'vol_DLCEP03_SafeHouse': 'Coney Island Safehouse'}

EXPEDITION, INCURSION, SIDE = 'opendoordungeonmissiontemplate', 'ninc_mission_template', re.compile(r'/sm_[^/]+$')
# The screen “进度” shows the zoo as a main mission, although its record calls it a stronghold.
SHOWN_AS = {'mm18_smithsonianzoo.mmission': 'main'}
# The map of Brooklyn still holds a copy of Roosevelt Island. The place is the one in the city.
STRAY = {('mm14_roosevelt.mmission', '652ef1c85a8ab28500006f35799c8627')}
LEFT_OUT = {'boo_shootingrange.mmission': 'the shooting range of the White House, not a mission a player starts from the map'}


def fields():
    zones = [re.search(r'myContentZone (\w{32})', (RAW / path).read_text('utf-8-sig'))[1] for path in BOUNTIES]
    return re.compile(rb'RMeetingStone_Mission|HSDMeetingStone|\.propdiscovery|discovery_exoticsidemission_door|' + b'|'.join(re.escape(key.encode()) for key in (*EVENT_SCRIPTS, *zones))), zones


def read_bucket(job):
    path, pattern, zones = job
    data = Path(path).read_bytes()
    if not pattern.search(data):
        return []
    found, file = [], Path(path).relative_to(BAKED).as_posix()
    for line, entity in blocks(data.decode('utf-8-sig', 'replace').replace('\r', '')):
        matrix, uid = re.search(r'\n\t\tmatrix = \{\n(.*?)\n\t\t\}', entity, re.S), re.search(r'\n\t\tuid = #(\w{32})', entity)
        if not matrix or not uid:
            continue
        base = {'file': file, 'line': line, 'uid': uid[1], 'at': [round(numbers(row)[3], 2) for row in matrix[1].split('\n')[:3]]}
        stone = STONE.search(entity)
        script = next((v for v in re.findall(r'\n\t\tscriptFilePath = "([^"]+)"', entity) if v in EVENT_SCRIPTS), None)
        landmark, door = DISCOVERY.search(entity), 'discovery_exoticsidemission_door' in entity and DOOR.search(entity)
        if door:
            found.append({'door': door[1] or door[2], **base})
        elif landmark:
            found.append({'landmark': landmark[1], 'title': re.search(r'uniqueName = \{[^}]*?guid = #(\w{32})', entity)[1],
                          'volume': re.search(r'\n\t\tname = "([^"]*)"', entity)[1], 'travel': re.findall(r'fastTravelSpawnPoint = #(\w{32})', entity), **base})
        elif stone:
            found.append({'mission': stone[1].lower(), 'type': stone[2], **base})
        elif script:
            found.append({'object': script, **base})
        elif uid[1] in zones:
            found.append({'zone': uid[1], **base})
    return found


def scan():
    pattern, zones = fields()
    jobs = [(str(p), pattern, zones) for p in sorted(BAKED.rglob('*.mbucket.decompiled'))]
    with ProcessPoolExecutor(8) as pool:
        rows = [row for part in pool.map(read_bucket, jobs, chunksize=200) for row in part]
    print('buckets', len(jobs), 'objects', len(rows))
    return rows


REGIONS = DATA / 'regions.json'


def locate(regions, map_, x, y, z):
    """Region of a position with the position in whole metres. A second copy of a place counts as the place."""
    for key, region in regions.items():
        other = region.get('other', {})
        move = (0, 0) if map_ == region['map'] else (other['x'], other['z']) if map_ == other.get('map') else None
        if move and 0 < x - move[0] - region['west'] < region['width'] and 0 < region['north'] - z + move[1] < region['height']:
            return {'region': key, 'x': round(x - move[0]), 'y': round(y), 'z': round(z - move[1])}
    return None


def area(regions, zones, spot):
    """Name of the smallest district around a position in one of the cities."""
    region = regions[spot['region']]
    inside = [z for z in zones if region['districts'] and z['map'] == region['map'] and holds(z['outline'], spot['x'], spot['z'])]
    return min(inside, key=lambda z: extent(z['outline']))['name'] if inside else None


def holds(outline, x, z):
    inside = False
    for (ax, az), (bx, bz) in zip(outline, outline[-1:] + outline[:-1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            inside = not inside
    return inside


def extent(outline):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, outline[1:] + outline[:1]))) / 2


def read(file):
    text = next(p for p in (RAW / file,) if p.is_file()).read_text('utf-8-sig').replace('\r', '')
    return records.Record(file, next(RECORD.finditer(text)))


def layer(row, type_):
    name = row.file.rsplit('/', 1)[-1]
    said = re.search(r'^\tmyMissionType (\w+)', row.body, re.M)
    if type_ == 'HSDMeetingStone':
        return 'descent'
    if name in SHOWN_AS:
        return SHOWN_AS[name]
    if row.base.lower() == EXPEDITION:
        return 'expedition'
    if row.base.lower() == INCURSION or said and said[1] == 'Incursion':
        return 'incursion'
    if SIDE.search(row.file):
        return 'side'
    return 'stronghold' if said and said[1] == 'Stronghold' else 'main'


def markers():
    text = (RAW / MARKERS).read_text('utf-8-sig').replace('\r', '')
    for match in MARKER.finditer(text):
        name, travel, at = (re.search(key, match[3]) for key in (r'myName [^\n]*?guid = #(\w{32})', r'myFastTravelUID (\w{32})', r'myPosition "?([-\d.;]+)'))
        yield {'label': match[1] or match[2], 'name': name and name[1], 'travel': travel and travel[1], 'at': [float(v) for v in at[1].split(';')] if at else None}


def middle(rows):
    """The entrance nearest to the middle of all entrances of a mission. It stays a real entrance."""
    x, z = (sum(r['at'][i] for r in rows) / len(rows) for i in (0, 2))
    return min(rows, key=lambda r: (r['at'][0] - x) ** 2 + (r['at'][2] - z) ** 2)


if __name__ == '__main__':
    objects = scan()
    from tools.season_topic.native import Export

    chinese = records.chinese = {key.upper(): text for key, text in Export(str(RAW)).native.localization('zh').items()}
    line = lambda uid: re.sub(r'<[^>]+>', '', chinese.get(uid, uid)).replace('\n', ' ').strip()  # noqa: E731
    regions = json.loads(REGIONS.read_text('utf8'))['regions']
    zones = json.loads((DATA / 'zones.json').read_text('utf8'))['zones']
    places, left = [], []

    def add(uid, row, evidence, name, text, district=None, **data):
        spot = locate(regions, row['file'].split('/')[0], *row['at'])
        if not spot:
            left.append(f'{name}: outside of every region, {row["file"].split("/")[0]} {row["at"]}')
            return
        places.append({'uid': uid, 'name': name, 'text': None if text == name else text, **data, **spot, 'area': district or area(regions, zones, spot), 'evidence': [*evidence, f'{row["file"]}:{row["line"]}']})

    missions = {}
    for row in objects:
        if 'mission' in row:
            missions.setdefault((row['mission'], row['type']), []).append(row)
    for (file, type_), rows in sorted(missions.items()):
        record, name = read(file), file.rsplit('/', 1)[-1]
        title = re.sub('（.*）$', '', record.title() or name)
        why = LEFT_OUT.get(name) or re.search(r'^\tmyIsOnlyClimax TRUE', record.body, re.M) and 'only runs as the final mission of a manhunt'
        if why:
            left.append(f'{title}: {why}')
            continue
        shared = {'layer': layer(record, type_), 'name': title, 'text': record.text('myBriefText'), 'mission': record.uid}
        if type_ == 'HSDMeetingStone':  # Two entrances to the same mode at the two ends of the city. Each is a place of its own.
            for row in rows:
                add(row['uid'], row, [file], **shared)
            continue
        inside = [r for r in rows if (name, r['file'].split('/')[0]) not in STRAY]
        add(record.uid, middle(inside), [file], **shared, **({'entrances': [r['at'] for r in inside]} if len(inside) > 1 else {}))

    for row in objects:
        if 'object' in row:
            name, text = EVENT_SCRIPTS[row['object']]
            add(row['uid'], row, [row['object'].lower()], **EVENT, name=line(name), text=text and line(text))
    for path in BOUNTIES:
        record = read(path)
        zone = next(r for r in objects if r.get('zone') == re.search(r'myContentZone (\w{32})', record.body)[1])
        district = re.search(r'myNamedZone .* = (\w+) \w{32}', record.body)[1].lower()
        add(record.uid, zone, [path], **{**EVENT, 'layer': 'polar-light-bounties'}, name=record.text('myName'), text=record.text('myDescription'),
            district=next(z['name'] for z in zones if z['zone'] == district + '.mnamedzone'))

    config = (RAW / ASSIGNMENTS).read_text('utf-8-sig').replace('\r', '')
    for row in objects:
        if 'door' in row:
            file = row['door']
            if '/' in file:
                body = (RAW / file).read_text('utf-8-sig')
            else:
                entry = re.search(rf'^ExoticSideMissionConfigData (\S+) < uid={file} >\n(.*?)^}}', config, re.M | re.S)
                if 'Y8S4.3' in entry[1]:
                    left.append(f'{entry[1]}: {UNRELEASED}')
                    continue
                file, body = ASSIGNMENTS, entry[2]
            mission = re.search(r'^\s*myMission <[^>]*> = (\w+) \w{32}', body, re.M)[1]
            record = read(next(p for p in (f'{game}/game system data/juice/mission/{mission}.mmission' for game in ('hunter', 'rogue')) if (RAW / p).is_file()))
            add(record.uid, row, [file, record.file], layer='classified', name=record.title(), text=record.text('myBriefText'), mission=record.uid)

    known, named = list(markers()), set()
    for row in sorted(objects, key=lambda r: r.get('landmark') == 'dz_mainentrance'):  # The main entrance lies over the checkpoint beside it.
        if 'landmark' in row:
            layer_, kind = LANDMARKS[row['landmark']]
            marker = next((m for m in known if m['label'] == ELSEWHERE.get(row['volume']) or m['name'] == row['title'] or m['travel'] in row['travel']), None)
            name = line(marker['name'] if marker and marker['name'] else row['title'])
            if (name, layer_, row['file'].split('/')[0]) in named:  # Haven has a second volume.
                continue
            named.add((name, layer_, row['file'].split('/')[0]))
            near = marker and marker['at'] and any(marker['at']) and max(abs(marker['at'][i] - row['at'][i]) for i in (0, 2)) < 100
            add(row['uid'], {**row, 'at': marker['at']} if near else row, [MARKERS + ' — ' + marker['label']] if marker else [], layer=layer_, name=name, text=None, kind=kind and line(kind))

    (DATA / 'places.json').write_bytes((json.dumps({
        'note': '地图上收藏品以外的地点。uid 是任务、悬赏或物件的原生 UID；x、z 是所在区域底图的世界坐标（米），y 是高度；一个任务有几处入口时取最居中的一处，全部入口写在 entrances；'
                'page 是所属限时活动的页面，起止时间取自活动日程；地标的位置取自客户端的标记清单，清单里没有的取发现区域的中心；机密任务取入口那扇门；evidence 是原生记录与烘焙地图里的物件。', 'places': places, 'left_out': left}, ensure_ascii=False, indent=1) + '\n').encode('utf8'))
    print(len(places), Counter((p['layer'], p['region']) for p in places))
    for p in places:
        print(p['layer'], p['region'], p['area'], p['name'], '|', (p['text'] or '')[:40], '|', len(p.get('entrances', [])))
    print(*left, sep='\n')
