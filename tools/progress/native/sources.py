"""Resolve native reward, loot, script and map references by collectible UID."""
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import re

from .paths import BAKED, FORMAL, OUT, RAW
from ..inheritance import inherited, lineage, pointer

SCRIPTS = RAW / 'hunter/scripts'
JUICE = ('hunter/game system data/juice/', 'rogue/game system data/juice/')
FOLDERS = ('collectibles', 'rewards', 'item', 'loot', 'ai/npc', 'mission', 'projects', 'primetargetcampaign', 'bounty', 'retaliation', 'pearl', 'namedzones', 'interaction')

# ---------------------------------------------------------------- baked maps


def blocks(text):
    """Entities of a bucket with the line they start on."""
    rows, start = text.split('\n'), None
    for i, row in enumerate(rows):
        if row == '\t{':
            start = i
        elif row in ('\t},', '\t}') and start is not None:
            yield start + 1, '\n'.join(rows[start:i + 1])
            start = None


def numbers(row):
    return [float(v) for v in row.strip().rstrip(',').split()]


def read_bucket(path):
    """Collectibles, named zones and scripts placed in one bucket."""
    data = Path(path).read_bytes()
    if not (b'collectibleSetup = "h' in data or b'NamedZone = "' in data or b'.mscript"' in data):
        return []
    found, file = [], Path(path).relative_to(BAKED).as_posix()
    for line, entity in blocks(data.decode('utf-8-sig', 'replace').replace('\r', '')):
        matrix = re.search(r'\n\t\tmatrix = \{\n(.*?)\n\t\t\}', entity, re.S)
        if not matrix:
            continue
        matrix = [numbers(row) for row in matrix[1].split('\n')]
        base = {'file': file, 'line': line, 'at': [round(row[3], 2) for row in matrix[:3]]}
        for name in re.findall(r'collectibleSetup = "[^"]*/([^"/]+\.mcollectible)"', entity):
            found.append({'collectible': name.lower(), **base})
        for name in set(re.findall(r'"hunter/scripts/([^"/]+\.mscript)"', entity)):
            found.append({'script': name.lower(), **base})
        zones = re.findall(r'NamedZone = "[^"]*/([^"/]+)"', entity)
        if zones and 'coreVolume' in entity:
            corners = re.search(r'vertices = \{\n(.*?)\n\t*\}', entity, re.S)
            found.append({'zones': sorted({z.lower() for z in zones}), 'matrix': matrix,
                          'corners': [numbers(row) for row in corners[1].split('\n')] if corners else None, **base})
    return found


def scan():
    files = [str(p) for p in sorted(BAKED.rglob('*.mbucket.decompiled'))]
    with ProcessPoolExecutor(8) as pool:
        rows = [row for part in pool.map(read_bucket, files, chunksize=200) for row in part]
    print('buckets', len(files), 'objects', len(rows))
    return rows


def local(volume, at):
    m = volume['matrix']
    x, z, a, b, c, d = at[0] - m[0][3], at[2] - m[2][3], m[0][0], m[0][2], m[2][0], m[2][2]
    area = a * d - b * c
    return area and ((d * x - b * z) / area, (a * z - c * x) / area)


def holds(volume, at):
    spot, corners = local(volume, at), volume['corners']
    if not spot:
        return False
    if not corners:  # The half size of a box is part of its matrix.
        return max(map(abs, spot)) <= 1.0001
    inside, (x, z) = False, spot
    for (ax, az), (bx, bz) in zip(corners, corners[-1:] + corners[:-1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            inside = not inside
    return inside


def size(volume):
    m, c = volume['matrix'], volume['corners'] or [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    return abs(m[0][0] * m[2][2] - m[0][2] * m[2][0]) * abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(c, c[1:] + c[:1]))) / 2


# ---------------------------------------------------------------- records and what refers to them

RECORD = re.compile(r'^(\w+)[ \t]*("[^"]*"|[^<\n{]*?)[ \t]*(?:<\s*uid=([0-9A-Fa-f]{32})\s*>)?([^\n<]*)\n\{\n?(.*?)^\}', re.S | re.M)


class Record:
    def __init__(self, file, match):
        self.file, self.type, self.name = file, match[1], match[2].strip('" ')
        self.uid, self.base, self.body = match[3] and match[3].upper(), match[4].strip(' :'), match[5]

    def text(self, *fields):
        """First enabled Chinese line of one of the fields."""
        for field in fields:
            for value in re.findall(r'^\t{1,2}' + field + r' "(.*)$', self.body, re.M):
                guid = re.search(r'enabled = true, guid = #(\w+)', value)
                if guid and (chinese.get(guid[1].upper()) or '').strip():
                    return re.sub(r'\s*(<br>|\n)\s*', ' ', chinese[guid[1].upper()].strip())
        return None

    def title(self):
        return self.text('myUIName', 'myMissionName', 'myName', 'myHeadingText', 'myTitle', 'myDisplayName')


def load():
    records, users = [], defaultdict(list)
    for base in JUICE:
        for folder in FOLDERS:
            for path in sorted((RAW / base / folder).rglob('*')):
                if not path.is_file():
                    continue
                data = path.read_bytes()
                if b'\0' in data[:400]:
                    continue
                file, text = path.relative_to(RAW).as_posix().lower(), data.decode('utf-8-sig', 'replace').replace('\r', '')
                for match in RECORD.finditer(text):
                    row = Record(file, match)
                    records.append(row)
                    body = re.sub(r'<\s*uid=\w+\s*>|guid = #\w+', '', row.body)
                    refs = {u.upper() for u in re.findall(r'\b[0-9A-Fa-f]{32}\b', body)}
                    refs |= {p.lower() for p in re.findall(r'(?:hunter|rogue)/[^"\n<>|*?=]+?\.m[a-z]+', body)}
                    refs |= {file.rsplit('/', 1)[0] + '/' + p.lower() for p in re.findall(r'(?<![\w.])\./([\w .-]+?\.m[a-z]+)', body)}
                    for ref in refs:
                        users[ref].append(row)
    return records, users


def referrers(row):
    """Records that name this one, by identity or by file. A .juice file holds many records, so its path says nothing."""
    return [r for r in users.get(row.uid, []) + (users.get(row.file, []) if not row.file.endswith('.juice') else []) if r is not row]


def tags(row):
    return set(re.findall(r'ItemTag (?:"[^"]*"|\S+) (\w+)', row.body)) - {'Loot', 'Collectible'}


CARRIERS = ('RewardGroup', 'CollectibleItem', 'LootTable')
IGNORED = ('EndgameBoost', 'CollectibleSubSet', 'CollectibleSettings', 'Collectible')


def carriers(row):
    """Everything that hands the collectible on: rewards, items and loot tables, each with the way that led there."""
    found, queue = {id(row): [row]}, [row]
    while queue:
        at = queue.pop(0)
        rows = [r for r in referrers(at) if r.type in CARRIERS]
        if at.type == 'CollectibleItem':
            rows += [table for tag in sorted(tags(at)) for table in tables[tag]]
        for other in rows:
            if id(other) not in found:
                found[id(other)] = found[id(at)] + [other]
                queue.append(other)
    return list(found.values())


def givers(row):
    """Records that use a carrier, with the way from the collectible."""
    return [way + [user] for way in carriers(row) for user in referrers(way[-1]) if user.type not in CARRIERS + IGNORED]


# ---------------------------------------------------------------- rules

# The map a place belongs to. Regions with a name of their own come from the client; the capital only has them for its parts.
MAPS = {'dc': '华盛顿特区', 'manhattan': '曼哈顿下城', 'westside': '上西城', 'brooklyn': '布鲁克林'}
WORLD = '672729d158ff58240000831f17e6ca15'
REGIONS = {'textchatregionzone_nyc.mnamedzone': 'manhattan', 'textchatregionzone_dru_dlc3.mnamedzone': 'westside', 'textchatregionzone_vir.mnamedzone': 'brooklyn'}
# Scripts carry no name. This is the mission each of them runs in.
SCRIPT_MISSIONS = {'scr_mm19_campdavid': ('mission', 'mm19_campdavid.mmission'), 'scr_mm16_': ('mission', 'mm16_tidalbasin.mmission'),
                   'scr_dru_mm53_thepearl': ('boss', 'mm53_thepearl.mmission')}
DISPLAYS = ('scr_boo_artifacts.mscript', 'scr_vir_danvers_network_echo_trigger.mscript')  # They show what was found and give nothing.
SNITCH = 'ltref_interact_snitch'  # Named only by the interaction with him.


def place(spot):
    """Map and named zone of a position. Zones may overlap; the smallest one is the most exact."""
    map_ = spot['file'].split('/')[0]
    inside = sorted((v for v in volumes[map_] if holds(v, spot['at'])), key=size)
    names = [z for v in inside for z in v['zones']]
    exact = next((z for z in names if not z.startswith('textchat')), None)
    key = next((REGIONS[z] for z in names if z in REGIONS), None) or map_ == WORLD and 'dc' or (exact or '').startswith('namedzone_y5_') and 'brooklyn' or None
    return {k: v for k, v in (('map', key), ('area', zones.get(exact))) if v}


def point(row):
    return {'map': row['file'].split('/')[0], 'x': row['at'][0], 'y': row['at'][1], 'z': row['at'][2], 'file': row['file'], 'line': row['line']}


def hint(row):
    """Place in the official line for an entry not found yet: 在…中寻找, 发现于…, 位于…中."""
    line = row.text('myUnacquiredHintText')
    match = line and re.fullmatch(r'(?:在|发现于|位于)(.+?)中?(?:寻找)?', line)
    if line and not match:
        raise ValueError('Unknown hint: ' + line)
    return match and re.sub(r'^“([^”]*)”$', r'\1', match[1])


def ordered(ways, *kinds):
    """Real missions before test levels, short ways before long ones."""
    rows = [w for w in ways if w[-1].type in kinds and not re.search(r'(^|_)(gym|test)_', w[-1].name, re.I)]
    return sorted(rows, key=lambda w: (len(w), w[-1].file))


def missions(boss):
    return list(dict.fromkeys(m[-1].title() for m in ordered([[m] for m in referrers(boss)], 'Mission') if m[-1].title()))


def manhunt(ways):
    """Season with the week or the target. The stage that first gave the entry counts, not the final mission that hands out what was missed."""
    for way in ordered(ways, 'Project'):
        code = re.match(r'(Y\dS\d)_Manhunt_Scout_(\d+)', way[-1].name, re.I)
        if code:
            return {'kind': 'hunt', 'season': code[1].upper(), 'week': int(code[2])}, way
    for way in ordered(ways, 'PrimeTargetCampaignPlaylist', 'Bounty') + ordered(ways, 'MissionPrimeTargetClimaxData'):
        code = re.match(r'ptclimax_?y(\d)_?s(\d+)', way[-1].name.lower())
        found = targets.get(code[0].replace('_', '')[8:] if code else way[-1].file.rsplit('/', 1)[-1])
        if found:
            return {'kind': 'hunt', 'season': found[0], 'target': found[1]}, way
    return None, None


def source(row, scripts):
    """One source for the page. The order decides between several."""
    uid, ways, section, spots = row.uid, givers(row), subset(row), placed.get(row.file.rsplit('/', 1)[-1], [])
    kinds = {w[-1].type for w in ways}
    if uid in first_kills:
        return {'kind': 'kill'}, [settings]
    if uid in owned:
        return {'kind': 'start'}, [settings]
    for way in carriers(row):
        if way[-1].name.lower() == SNITCH:
            return {'kind': 'snitch'}, way
        for user in referrers(way[-1]):
            if user.type == 'CollectibleSubSet' and user.uid != section:
                return {'kind': 'set', 'name': user.text('myHeaderText')}, way + [user]
    echo = [s for s in scripts if re.match(r'scr_ ?ec|scr_echo|ec_|scr_npcs_c3599', s)]
    spots = spots or [s for name in echo for s in placed_scripts.get(name, [])][:1]
    if hint(row) or hints.get(section) and spots:
        return {'kind': 'place', 'area': hint(row) or hints[section], 'points': spots}, [row]
    if echo:
        return {'kind': 'echo', **(place(spots[0]) if spots else {}), 'points': spots}, echo
    if section_name(row) == 'Comms_Descent' and 'Project' in kinds:
        return {'kind': 'descent'}, ordered(ways, 'Project')[0]
    if 'manhunt' in section_name(row).lower() or kinds == {'MissionPrimeTargetClimaxData'}:
        found, way = manhunt(ways)
        if found:
            return {**found, 'points': spots}, way
    if 'RetaliationData' in kinds:
        return {'kind': 'squad'}, ordered(ways, 'RetaliationData')[0]
    for way in ordered(ways, 'Mission'):
        if way[-1].title():
            return {'kind': 'mission', 'mission_uid': way[-1].uid, 'name': re.sub('（.*）$', '', way[-1].title())}, way
    for way in ordered(ways, 'PearlArea'):
        # The Pearl record names a coexisting mission, not the mission's collectible reward.
        linked = [r for r in records if r.type == 'Mission' and r.file in way[-1].body.lower()
                  and r.title() == way[-1].title()]
        return {'kind': 'boss', 'missions': [way[-1].title()],
                **({'mission_uid': linked[0].uid} if len(linked) == 1 else {})}, way
    bosses = ordered(ways, 'NPC')
    if bosses:
        where = sorted({m: None for way in bosses for m in missions(way[-1])})
        names = {way[-1].title() for way in bosses}
        mission_ids = sorted({m.uid for way in bosses for m in referrers(way[-1]) if m.type == 'Mission' and m.title() in where and m.uid})
        return {'kind': 'boss', **({'name': names.pop()} if len(names) == 1 else {}), **({'mission_uid': mission_ids[0]} if len(mission_ids) == 1 else {}), **({'missions': where} if where else {})}, bosses[0]
    if spots:
        return {'kind': 'world', **place(spots[0]), 'points': spots}, None
    for name in scripts:
        for prefix, (kind_, mission) in SCRIPT_MISSIONS.items():
            if name.startswith(prefix):
                title = next(r for r in records if r.type == 'Mission' and r.file.endswith('/' + mission)).title()
                record = next(r for r in records if r.type == 'Mission' and r.file.endswith('/' + mission))
                return {'kind': kind_, 'mission_uid': record.uid, **({'missions': [title]} if kind_ == 'boss' else {'name': title})}, [name, record]
        for spot in placed_scripts.get(name, []):
            if place(spot).get('area'):
                return {'kind': 'boss', 'missions': [place(spot)['area']]}, [name]
    return None, None


def field(row, name):
    matches = re.findall(r'^\t' + re.escape(name) + r'[ \t]+(.*)$', row.body, re.M)
    if len(matches) > 1:
        raise ValueError(f'Duplicate {name} on {row.uid}')
    return matches[0] if matches else None


def subset(row):
    chain = lineage(row, by_name, lambda r: r.base, lambda r: r.uid)
    return pointer(inherited(chain, 'mySubSet', field)[1])


def section_name(row):
    group = by_uid.get(subset(row))
    return group.name if group else ''


if __name__ == '__main__':
    objects = scan()
    from tools.season_topic.native import Export

    chinese = {key.upper(): text for key, text in Export(str(RAW)).native.localization('zh').items()}
    records, users = load()
    collectibles = {}
    for row in records:
        if row.type == 'Collectible':
            if not row.uid or row.uid in collectibles:
                raise ValueError(f'Missing or duplicate collectible UID: {row.uid}')
            collectibles[row.uid] = row
    by_name = {r.name.lower(): r for r in collectibles.values()}
    if len(by_name) != len(collectibles):
        raise ValueError('Duplicate collectible template name')
    by_uid = {r.uid: r for r in records if r.type == 'CollectibleSubSet'}
    zones = {r.file.rsplit('/', 1)[-1]: r.text('myUIName') for r in records if r.type == 'NamedZone'}
    tables = defaultdict(list)
    for r in records:
        for tag in tags(r) if r.type == 'LootTable' else ():
            tables[tag].append(r)
    settings = next(r for r in records if r.type == 'CollectibleSettings')
    first_kills, owned = (set(re.findall(r'\b[0-9A-F]{32}\b', re.search(r'^\t' + key + r'\n\t\{\n(.*?)^\t\}', settings.body, re.S | re.M)[1])) & collectibles.keys()
                          for key in ('myFirstKillCollectiblesFromFactions', 'myAcquiredCollectiblesSinceBeginning'))
    hints = {}  # Of groups whose entries all name the same place.
    for row in collectibles.values():
        if hint(row):
            hints.setdefault(subset(row), set()).add(hint(row))
    hints = {group: next(iter(rows)) for group, rows in hints.items() if len(rows) == 1}

    placed, placed_scripts, volumes = defaultdict(list), defaultdict(list), defaultdict(list)
    for o in objects:
        if 'collectible' in o:
            placed[o['collectible']].append(o)
        elif 'script' in o:
            placed_scripts[o['script']].append(o)
        else:
            volumes[o['file'].split('/')[0]].append(o)

    # Seasons by the name the client gives a manhunt. The same hunt ran again in later seasons; the first run counts.
    seasons, primes = {}, {}
    for season in json.loads((FORMAL / 'data/seasons/catalog.json').read_text('utf8')):
        seasons.setdefault(season['name'], season['title'])
        primes.setdefault(season['name'], season['prime'])
    # Every playlist and bounty below a target belongs to it. The final mission belongs to the prime target.
    targets, playlists = {}, {r.file.rsplit('/', 1)[-1]: r for r in records if r.type == 'PrimeTargetCampaignPlaylist'}
    for campaign in (r for r in records if r.type == 'PrimeTargetCampaign'):
        name = re.sub('^猎捕行动：', '', campaign.title() or '')
        if name not in seasons:
            continue
        targets[re.sub('_', '', campaign.name.lower()).split('seasonal')[0]] = seasons[name], primes[name]
        prime = re.search(r'myPrimeTargetPlaylist .* ([0-9A-F]{32})', campaign.body)[1]
        for uid in re.findall(r' = \S+ ([0-9A-F]{32})', campaign.body):
            top = next((r for r in playlists.values() if r.uid == uid), None)
            if not top:
                continue
            title, queue, seen = primes[name] if uid == prime else top.text('myName'), [top.file.rsplit('/', 1)[-1]], set()
            while title and queue:
                at = queue.pop()
                if at in seen or at not in playlists:
                    continue
                seen.add(at)
                targets[at] = seasons[name], title
                queue += [p.lower() for p in re.findall(r'\./([\w.-]+\.mprimetargetcampaignplaylist)', playlists[at].body)]
                for bounty in re.findall(r'myBountyTemplate .* = (\S+) [0-9A-F]{32}', playlists[at].body):
                    targets[bounty.lower() + '.mbounty'] = seasons[name], title

    # Scripts that hand something out.
    wanted = defaultdict(set)
    for uid, row in collectibles.items():
        for way in carriers(row):
            if way[-1].uid:
                wanted[way[-1].uid].add(uid)
    script_users = defaultdict(set)
    for path in SCRIPTS.rglob('*.mscript.decompiled'):
        if path.name[:-11].lower() in DISPLAYS:
            continue
        for ref in set(re.findall(r'#&?([0-9A-F]{32})', path.read_text('utf-8-sig', 'replace'))) & wanted.keys():
            for uid in wanted[ref]:
                script_users[uid].add(path.name[:-11].lower())

    result = {}
    audit = {}
    for uid, row in sorted(collectibles.items()):
        audit[uid] = dict(file=row.file, parent=row.base, subset=subset(row), group=section_name(row),
                          name=row.text('myHeaderText'), scripts=sorted(script_users[uid]),
                          paths=[[r.file for r in way] for way in givers(row)])
        found, way = source(row, sorted(script_users[uid]))
        if found:
            points = [point(s) for s in found.pop('points', [])]
            entry = {**found, **({'points': points} if points else {})}
            if way:
                entry['evidence'] = list(dict.fromkeys('hunter/scripts/' + w if isinstance(w, str) else w.file for w in way))
            result[uid] = entry
    (OUT / 'evidence.json').write_bytes(json.dumps(audit, ensure_ascii=False, indent=1).encode('utf8'))
    target = OUT / 'data/progress/collectible-sources.json'
    target.write_bytes((json.dumps({'note': '收藏品的获取方式，按 UID。kind 为来源类型，points 为烘焙地图里的世界坐标，evidence 为引用链上的原生文件。',
                                    'maps': MAPS, 'sources': result}, ensure_ascii=False, indent=1) + '\n').encode('utf8'))
    print(len(result), Counter(r.get('kind') for r in result.values()))

    outlines = []
    for map_, rows in sorted(volumes.items()):
        for row in rows:
            m, corners = row['matrix'], row['corners'] or [[-1, -1], [1, -1], [1, 1], [-1, 1]]
            outline = [[round(m[k][0] * x + m[k][2] * z + m[k][3], 1) for k in (0, 2)] for x, z in corners]
            outlines += [{'zone': z, 'name': zones[z], 'map': map_, 'outline': outline} for z in row['zones'] if zones.get(z) and not z.startswith('textchat')]
    body = ',\n'.join('  ' + json.dumps(row, ensure_ascii=False) for row in outlines)
    (OUT / 'data/map/zones.json').write_bytes(('{\n "note": "客户端命名区域的轮廓，x 与 z 为所在烘焙地图的世界坐标（米），名称为官方简体中文。",\n "zones": [\n' + body + '\n ]\n}\n').encode('utf8'))
    print('named zones', len(outlines))
