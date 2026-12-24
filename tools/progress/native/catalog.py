"""Project native tracker, collectible, medal and map facts for a fresh review only."""
from functools import lru_cache
import json
import re

from .art import CURRENT, SRC, Image, assets, register, sprite, sprite_id, sprite_name
from .places import locate
from .paths import FORMAL
from ..projection import Y6S3_HUNT, completion_reward, hunt_titles
from tools.search_index import search_index
from tools.equipment.native_tree import child, parse, prop, walk
from tools.season_topic.native import JUICE, Export, children, kind, name, one, sprite_ref
from ..inheritance import inherited as resolve_field, lineage, pointer

RAW, IMAGES, FOLDER = CURRENT / 'raw_files', CURRENT / 'images', 'assets/progress/'
export = Export(str(RAW))
chinese = {key.upper(): text for key, text in export.native.localization('zh').items()}
notes = []


def note(where, text):
    if (where, text) not in notes:
        notes.append((where, text))


def text(value, where=''):
    """Chinese line of a localized value. A switched-off line is no line, an untranslated one is reported."""
    match = re.search(r'guid = #([0-9A-Fa-f]{32})', value or '')
    if not match or 'enabled = false' in value or 'text = \\"\\"' in value:
        return None
    line = chinese.get(match[1].upper())
    if not line or not line.strip():
        note(where, 'no Chinese line: ' + (re.search(r'text = (.{0,90})', value) or [0, '?'])[1])
        return None
    return re.sub(r'\s*(?:<br>|\n)\s*', '<br>', line.strip().replace('\r', ''))


def line(node, field, where=''):
    return text(prop(node, field), where or name(node))


def documents(folder, pattern, base=JUICE):
    for path in sorted((RAW / base / folder).glob(pattern)):
        yield path, parse(path.read_text('utf-8-sig'))['children']


def identity(node):
    match = re.search(r'uid=([0-9A-Fa-f]{32})', node['header'])
    return match and match[1].upper()


def index(folder, pattern, type_, *bases):
    """Every record of one type below a folder, by identity."""
    return {identity(n): n for base in bases or (JUICE,) for _, rows in documents(folder, pattern, base)
            for n in rows if kind(n) == type_ and identity(n)}


def picture(texture):
    path = texture.strip('"').lower().replace('.dds', '.png')
    return IMAGES / path, 'resources/game/current/images/' + path


def write(path, content):
    target = SRC / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content.encode('utf8'))


def photo(file, path, size, backdrop=(11, 13, 16, 255)):
    """A smaller JPEG on the dark ground of the picture area. Some exports are cut out."""
    image = Image.open(path).convert('RGBA')
    if path.name == 'qm_panel_11.png' and image.size == (256, 1024):  # The one banner the game stores at half its width.
        image = image.resize((512, 1024), Image.Resampling.LANCZOS)
    image.thumbnail(size, Image.Resampling.LANCZOS)
    Image.alpha_composite(Image.new('RGBA', image.size, backdrop), image).convert('RGB').save(
        SRC / FOLDER / file, quality=84, optimize=True, progressive=True)


def camel(value):
    return ''.join(w[:1].upper() + w[1:] for w in re.split(r'[^A-Za-z0-9]+', value))


def searchable(rows):
    """Pinyin of the names, for the site's own search."""
    names = {r['name'] for r in rows}
    readings = search_index({'': sorted(names)})['readings']
    for row in rows:
        row['reading'] = readings.get(row['name'])


(SRC / FOLDER).mkdir(parents=True, exist_ok=True)
ROGUE = 'rogue/game system data/juice/'

# ---------------------------------------------------------------- icons: tabs, categories, activity types

icons, pictures = {}, {}
COLOURS = {'ffffff': '', '74ffef': 'Teal', 'b5f855': 'Lime', 'ff7e00': 'Orange', 'e87f15': 'Amber', '5f66ff': 'Violet', 'dc3131': 'Red', 'd217cc': 'Magenta', 'b3d770': 'Green', 'ff6a13': 'Division', 'ff8000': 'Seasons',
           'ebf4f5': 'Pale', 'ebc972': 'Gold', 'f04040': 'Hostile', 'b179f1': 'DarkZone'}


def tinted(ref, color):
    art = sprite(ref)
    if color.lower() == 'ffffff':
        return art
    flat = Image.new('RGBA', art.size, tuple(bytes.fromhex(color)) + (255,))
    flat.putalpha(art.getchannel('A'))
    return flat


def icon(value, tint=None, badge=None):
    """File with an interface sprite of its own, in the colour the game gives it. A badge lies on top.
    The art fills seven eighths of a square, so all icons look the same size. It keeps its native size up to a square of 128 pixels."""
    ref = sprite_ref(value)
    if ref['sheet'] == 'ui_notification_icons':  # This sheet is not exported. The map uses the same bounty mark.
        ref = {'sheet': 'ui_map_spritesheet', 'id': 28800778}
    if not (IMAGES / f'hunter/baked/ui/spritesheets/{ref["sheet"].lower()}.png').is_file():
        note('icon', 'sheet not exported: ' + ref['sheet'])
        return None
    color = (tint or '0xffffffff')[4:]
    key = ref['sheet'], ref['id'], color, badge
    if key not in icons:
        art = tinted(ref, color)
        if badge:
            art = Image.alpha_composite(art, tinted(sprite_ref(badge[0]), (badge[1] or '0xffffffff')[4:]).resize(art.size))
        art = art.crop(art.getchannel('A').getbbox())
        art.thumbnail((112, 112), Image.Resampling.LANCZOS)
        side = round(max(art.size) * 8 / 7)
        square = Image.new('RGBA', (side, side))
        square.paste(art, ((side - art.width) // 2, (side - art.height) // 2))
        words = [w for w in re.split('[^A-Za-z0-9]+', re.sub(r'^ui_|_?spritesheet|(?<=_)seasonicon$', '', sprite_name(ref))) if w]
        words += [w for w in [COLOURS[color.lower()]] if w]
        file = f'TD2-UI-Progress{camel(" ".join(words))}-Icon.png'
        same = pictures.setdefault((side, square.tobytes()), file)
        if same == file:
            if (SRC / FOLDER / file).is_file() and file in icons.values():
                raise ValueError('Two icons share a file name: ' + file)
            square.save(SRC / FOLDER / file, optimize=True)
            register('ui-progress-icon-' + '-'.join(words).lower(), file, 'Progress ' + ' '.join(words),
                     [f'resources/game/current/images/hunter/baked/ui/spritesheets/{ref["sheet"].lower()}.png — {sprite_name(ref)}'], '进度页面的原生图标。', FOLDER)
        icons[key] = same
    return icons[key]


GENERIC = 'mySpriteId = {}, mySpritesheet = "hunter/ui/spritesheets/ui_generic_menu_spritesheet.spritesheet"'
TABS = {'progress': ('进度', icon(GENERIC.format(191064458))), 'collectibles': ('收藏品', None),  # Its categories stand in the navigation themselves.

        'commendations': ('功勋', icon(GENERIC.format(-1884449736)))}
SCORE = icon('mySpriteId = 597522338, mySpritesheet = "ui_commendations_spritesheet.spritesheet"')

ATLAS = json.loads((SRC / 'data/map/regions.json').read_text('utf8'))['regions']
PLACES = {p['uid']: p for p in json.loads((SRC / 'data/map/places.json').read_text('utf8'))['places']}

# ---------------------------------------------------------------- 进度

missions = index('mission', '*.mmission', 'Mission', JUICE, ROGUE)
bounties = index('bounty', '*.mbounty', 'Bounty')
projects = index('projects', '*.juice', 'Project')
staff = index('base of operations', '*.mboostaff', 'BOOStaffMember')

tracker = one(export.doc('progressiontracker/progressiontracker.juice')['children'], 'progression tracker')
DEFAULTS = {'Mission': 'ForMission', 'SideMission': 'ForSideMission', 'GuidingMission': 'ForGuidingMission',
            'RecruitBOOStaffMember': 'ForStaffRecruit', 'OpenDoorDungeonMastery': 'ForODDMastery', 'Bounty': 'ForBounty',
            'Project': 'ForProject'}
activities = {}
for file in ('progressiontrackeractivities', 'progressiontrackerscheduledactivities'):
    for node in export.doc(f'progressiontracker/{file}.mprogressiontrack')['children']:
        activities[identity(node)] = node


def activity_icon(node, type_):
    own = prop(node, 'myUseOverridenIconSettings') == 'TRUE' and child(node, 'myOverridenIconSettings')
    for settings in (own, child(tracker, 'myActivityIconSettings' + DEFAULTS[type_])):
        main = settings and child(settings, 'myUnlockedMainIcon')
        if main and prop(main, 'myIconSprite'):
            sub = child(settings, 'myUnlockedSubIcon')
            badge = sub and prop(sub, 'myIconSprite') and (prop(sub, 'myIconSprite'), prop(sub, 'myIconColor'))
            return icon(prop(main, 'myIconSprite'), prop(main, 'myIconColor'), badge or None)


def mission_of(node):
    ref = prop(node, 'myMission')
    if not ref:
        ref = prop(child(node, 'myMission'), 'myMission')
    return ref, missions.get(pointer(ref))


def objectives(project):
    """Tasks of a project with the amount each one asks for."""
    rows = []
    for goal in children(project, 'myObjectives'):
        label = line(goal, 'myDescription', name(project))
        amounts = [int(v) for k, v in ((p[0].split()[0], p[0].split()[-1]) for p in goal['properties'])
                   if re.fullmatch(r'myRequired(?:Amount|Count|Completions|NumberOf\w+)', k) and v.isdigit()]
        if label:
            rows.append({'text': label, 'amount': amounts[0] if amounts and amounts[0] > 1 else None})
    return rows or None


def spot_of(place):
    """What a page needs to link to a place on the map."""
    return place and {**{k: place[k] for k in ('uid', 'layer', 'region')}, 'name': ' · '.join(filter(None, (ATLAS[place['region']]['name'], place['area'])))}


def activity(ref):
    node = activities[pointer(ref)]
    type_ = kind(node).removeprefix('ProgressionTrackerActivity')
    if type_ not in DEFAULTS:  # A daily or weekly slot. The server fills it.
        return None
    title = line(node, 'myName')
    if not title:
        return None
    row = {'uid': identity(node), 'name': title, 'icon': activity_icon(node, type_), 'text': line(node, 'myDescription'), 'place': None}
    if type_ in ('Mission', 'SideMission', 'GuidingMission'):
        label, mission = mission_of(node)
        if 'discovery' in label.lower():  # Clue that leads to the next row.
            return None
        if mission:
            replay = child(mission, 'myReplayExtraData')
            row['text'] = row['text'] or line(mission, 'myBriefText') or replay and line(replay, 'myBriefText')
            row['place'] = spot_of(PLACES.get(identity(mission)))
        else:
            note('mission', 'no record: ' + label)
    elif type_ == 'Project':
        project = projects.get(pointer(prop(node, 'myProject')))
        if project:
            row['text'], row['tasks'] = row['text'] or line(project, 'myDescription'), objectives(project)
    elif type_ == 'Bounty':
        bounty = bounties.get(pointer(prop(node, 'myBountyTemplate')))
        if bounty:
            row['text'] = row['text'] or line(bounty, 'myDescription')
            boss = [line(b, 'myName') for b in children(bounty, 'myTargetBossInstances')]
            row['boss'] = next((b for b in boss if b), None)
    if row['text'] and row['text'].strip('。') == title:
        row['text'] = None
    return row


banners = {}


def banner(node):
    """Picture behind the tile of a track in the game."""
    texture = prop(node, 'myBannerImage')
    if not texture or texture == '""':
        return None
    path, evidence = picture(texture)
    if not path.is_file():  # One reference names a folder that the game keeps elsewhere.
        path, evidence = picture(texture.replace('baked/art/ui/', 'baked/ui/'))
    if not path.is_file():
        return note(name(node), 'banner not exported: ' + texture)
    if evidence not in banners:
        label = camel(path.stem)
        file = banners[evidence] = f'TD2-UI-Progress{label}-Background.jpg'
        photo(file, path, (640, 1280))
        register('ui-progress-' + path.stem.replace('_', '-').lower() + '-background', file, 'Progress ' + label, [evidence], '进度分类的原生背景图。', FOLDER)
    return banners[evidence]


tracks = []
for node in export.doc('progressiontracker/progressiontracks.mprogressiontrack')['children']:
    if kind(node) != 'ProgressionTrack':
        continue
    rows = [r for r in (activity(p[0]) for p in (child(node, 'myActivities') or {}).get('properties', [])) if r]
    title = line(node, 'myName')
    if not rows or not title:
        note('track', f'left out: {title or name(node)}, no fixed content')
        continue
    tracks.append({'uid': identity(node), 'id': re.sub(r'[^a-z0-9]+', '-', name(node).lower()).strip('-'), 'name': title,
                   'icon': icon(prop(node, 'myIconSprite')), 'banner': banner(node), 'rows': rows})

# ---------------------------------------------------------------- 收藏品

# Sets with the icons of the game's overview (hunter/ui/graphs/mainmenu_collectibles.muigraph). The two sets of recordings come first.
SETS = {'Comms': ('通信', -1824787666), 'BlackSites': ('战场数据', 1091067993), 'FoundFootage': ('寻获的视频', -701796141),
        'Artifacts': ('工艺品', -463459524), 'ECHOs': ('ECHO', 214662233), 'Database': ('数据库', 767953345)}
# Text names that hold the group and the name. The list shows the group once.
PREFIX = re.compile(r'^(猎捕行动|猎捕|个人文件|个人数据|布鲁克林|入侵|文件|势力|告密牌)：')
SHARED = {'猎捕': '猎捕行动'}


INHERITED = {}


def template(node):
    return node['header'].rsplit('> :', 1)[-1].strip().lower() if '> :' in node['header'] else None


@lru_cache(None)
def collectibles():
    """Entries by group. An entry built on another one takes over whatever it does not state itself, the group included."""
    nodes = {}
    for path, records in documents('collectibles', '*.mcollectible'):
        for node in records:
            if kind(node) != 'Collectible':
                continue
            key = name(node).lower()
            if key in nodes:
                raise ValueError('Duplicate collectible template: ' + key)
            nodes[key] = path.stem, node
    by_name = {key: node for key, (_, node) in nodes.items()}
    rows = {}
    for stem, node in nodes.values():
        chain = lineage(node, by_name, template, identity)
        merged = {**node, 'properties': list(node['properties'])}
        for field in ('mySubSet', 'mySubSetOrder', 'myImageLog', 'myIconSprite'):
            parent, value = resolve_field(chain, field, prop)
            if parent is not None and parent is not node:
                merged['properties'].append(next(p for p in parent['properties'] if p[0].startswith(field + ' ')))
                if field == 'mySubSet' and pointer(value):
                    INHERITED[identity(node)] = [identity(p) for p in chain[1:]]
        rows.setdefault(pointer(prop(merged, 'mySubSet')), []).append((stem, merged))
    return rows


def curve(path, constant):
    """Credits at level 40: a·L² + b·L + c."""
    values = [float(v) for v in re.findall(r'myConstant\d ([\d.]+)', (RAW / JUICE / path).read_text('utf-8-sig'))[:3]]
    result = values[0] * constant ** 2 + values[1] * constant + values[2]
    return int(result)


SUBSET_REWARD = 'rewards/rwg_collectible_subsetcompletion.mreward'
MEASUREMENT = json.loads((FORMAL / 'data/progress/completion.json').read_bytes())
REWARD = completion_reward(MEASUREMENT, RAW, curve(SUBSET_REWARD, MEASUREMENT['level']))
if 'xp' not in REWARD:
    note(SUBSET_REWARD, 'completion inputs changed: verify the final reward in game')
COMPLETION_UID = identity(one(export.doc(SUBSET_REWARD)['children'], SUBSET_REWARD))
artifact_files = {}


def completion(subset):
    path = (prop(subset, 'myRewardWhenCompleted') or '').strip('"').lower()
    if not path:
        return False, []
    if not re.fullmatch(JUICE + r'rewards/[\w.-]+\.mreward', path):
        raise ValueError('Unexpected completion reward: ' + path)
    group = one(export.doc(path.removeprefix(JUICE))['children'], path)
    if identity(group) == COMPLETION_UID:
        return True, []
    refs = child(group, 'myRewardReferences') or {}
    usual = any(pointer(value) == COMPLETION_UID for value, _ in refs.get('properties', []))
    if not usual:
        note(name(subset), 'other completion reward: ' + path)
        return False, []
    additional = []
    for reward in children(group, 'myRewards'):
        if kind(reward) == 'RewardCollectible':
            uid = pointer(prop(reward, 'myCollectible'))
            target = one((n for group in collectibles().values() for _, n in group if identity(n) == uid), uid)
            subset_id = pointer(prop(target, 'mySubSet'))
            section = one((n for n in subsets if identity(n) == subset_id), subset_id)
            set_id = pointer(prop(section, 'mySet'))
            category = one((n for n in sets.values() if identity(n) == set_id), set_id)
            additional.append(line(category, 'myHeaderText') + ' · ' + line(target, 'myHeaderText'))
        elif kind(reward) == 'RewardItem':
            file = prop(reward, 'myItemTypeFile').strip('"').lower()
            target = one(export.doc(file.removeprefix(JUICE))['children'], file)
            if prop(target, 'myInventoryCategory') == 'BackpackTrophy':
                additional.append('背包挂饰 · ' + line(target, 'myUIName'))
                continue
            note(name(subset), 'other completion item: ' + file)
        else:
            note(name(subset), 'other completion reward: ' + name(reward))
    return True, additional


RECORDINGS = json.loads((SRC / 'recordings.json').read_text('utf8'))
ORIGINS = json.loads((SRC / 'data/progress/collectible-sources.json').read_text('utf8'))


sources, gains = {}, {}  # Gains: entries by the mission that gives them.
ENTRANCES = {p['uid']: p for p in PLACES.values() if p.get('mission') == p['uid']}
def source(uid, *said):
    """How the entry is obtained. A boss that the card already names is left out; a position is kept in whole metres, and only where there is a base map."""
    row = ORIGINS['sources'].get(uid)
    if not row:
        return
    plain = lambda a: re.sub(r'[\W_]', '', a or '')  # noqa: E731
    named = row['kind'] == 'boss' and any(plain(row.get('name')) in plain(a) for a in said)
    sources[uid] = {k: row[k] for k in ('kind', 'season', 'week', 'target', 'map', 'area', 'name') if k in row and not (k == 'name' and named)}
    if row.get('missions'):
        sources[uid]['mission'] = '、'.join(row['missions'])
    # The entry also names what it belongs to: the mission as a place on the map, the hunt as the page of its season.
    mission = row.get('mission_uid')
    if mission in ENTRANCES:
        sources[uid]['place'] = spot_of(ENTRANCES[mission])
        gains.setdefault(mission, []).append(uid)
    for at in row.get('points', []):
        spot = locate(ATLAS, at['map'], at['x'], at['y'], at['z'])
        if spot:
            sources[uid].update(spot)
            return  # One entry lies in two rooms of the same building. The first one will do.


def entry(stem, node):
    """One entry with its picture. Several entries may share a picture."""
    texture = prop(node, 'myImageLog')
    file = None
    if texture and texture != '""':
        path, evidence = picture(texture)
        if not path.is_file():
            note(stem, 'picture not exported: ' + evidence)
        elif evidence in artifact_files:
            file = artifact_files[evidence]
        else:
            short = re.sub('^artifacts?_', '', stem)
            label = 'Artifact' + ''.join(w.capitalize() for w in re.split(r'[^A-Za-z0-9]+', short)) if short != stem else 'Collectible' + camel(path.stem)
            file = artifact_files[evidence] = f'TD2-UI-{label}-Photo.jpg'
            photo(file, path, (800, 800))
            register('ui-' + ('artifact-' + stem if short != stem else 'collectible-' + path.stem).replace('_', '-').replace(' ', '-').lower(), file, label, [evidence],
                     '收藏品的原生图片。', FOLDER)
    title, about = line(node, 'myHeaderText', stem), line(node, 'myDescriptionText', stem)
    if not title:
        return None
    source(identity(node), title, about)
    made = RECORDINGS.get(identity(node))
    same = lambda a: re.sub(r'[\W_]|的档案|的文件', '', a or '')  # noqa: E731
    return {'uid': identity(node), 'name': title.replace('<br>', ' '), 'about': about if about and same(about) != same(title) else None,
            'text': line(node, 'myTextLog', stem), 'image': file,
            'time': made and made['duration'], 'icon': made and 'mySpriteId' in (prop(node, 'myIconSprite') or '') and icon(prop(node, 'myIconSprite')) or None}


sets = {name(n): n for n in export.doc('collectibles/sets.mcollectiblessettings')['children'] if kind(n) == 'CollectibleSet'}
subsets = [n for n in export.doc('collectibles/subsets.mcollectiblessettings')['children'] if kind(n) == 'CollectibleSubSet']
natural = lambda stem: [int(p) if p.isdigit() else p for p in re.split(r'(\d+)', stem)]  # noqa: E731
collections = []
original_hunt, localized_hunt, _ = hunt_titles(FORMAL)
for wanted, (expected, sprite_) in SETS.items():
    node, groups = sets[wanted], {}
    title = line(node, 'myHeaderText')
    if title != expected:
        raise ValueError(f'{wanted}: {title}')
    sheet = 'ui_boo_spritesheet' if wanted == 'BlackSites' else 'ui_generic_menu_spritesheet'
    group = {'id': wanted.lower(), 'name': title, 'icon': icon(f'mySpriteId = {sprite_}, mySpritesheet = "{sheet}.spritesheet"')}
    for subset in subsets:
        if pointer(prop(subset, 'mySet')) != identity(node):
            continue
        rows = sorted(collectibles().get(identity(subset), []), key=lambda r: (int(prop(r[1], 'mySubSetOrder') or 0), natural(r[0])))
        rows = [r for r in (entry(*r) for r in rows) if r]
        label = (line(subset, 'myHeaderText') or '').replace('<br>', '')
        if identity(subset) == Y6S3_HUNT and label == original_hunt:
            label = localized_hunt
        if not label or not rows:
            note(name(subset), f'left out: name {label or "missing"}, {len(rows)} entries with a name')
            continue
        usual, additional = completion(subset)
        head = PREFIX.match(label)
        own = head and SHARED.get(head[1], head[1]) or ''
        groups.setdefault(own, []).append({
            'uid': identity(subset), 'id': re.sub('[^a-z0-9]+', '-', name(subset).lower()), 'name': label, 'short': label[head.end():].strip() if head else None,
            'icon': icon(prop(subset, 'myIconSprite')), 'reward': usual or None,
            **({'additional': additional} if additional else {}), 'rows': rows})
    # Entries without a prefix first. A prefix that only one entry has is part of its name.
    single = [s for g, s in groups.items() if g and len(s) == 1]
    for rows in single:
        rows[0]['short'] = None
    lists = [{'subsets': groups.get('', []) + [r for s in single for r in s]}]
    lists += [{'name': g, 'subsets': s} for g, s in groups.items() if g and len(s) > 1]
    group['groups'] = [g for g in lists if g['subsets']]
    group['total'] = sum(len(s['rows']) for g in group['groups'] for s in g['subsets'])
    searchable([r for g in group['groups'] for s in g['subsets'] for r in s['rows']])
    collections.append(group)

# ---------------------------------------------------------------- 功勋

items = {}


def item(texture_file):
    """An item with the values it takes from its template."""
    path = JUICE + 'item/' + texture_file.strip('"').lower().split('/')[-1]
    if path not in items:
        rows = [n for n in parse((RAW / path).read_text('utf-8-sig'))['children'] if identity(n)]
        items[path] = rows[-1]
    return items[path]


def inherited(node, field):
    while node and not prop(node, field):
        label = node['header'].rsplit(':', 1)[-1].strip().lower() if '> :' in node['header'] else ''
        path = RAW / JUICE / 'item' / (label + '.mitem')
        node = item(label + '.mitem') if label and path.is_file() else None
    return node and prop(node, field)


def rewarded(node):
    """Items a reward file hands out."""
    ref = prop(node, 'myReward')
    if not pointer(ref):
        return []
    path = RAW / JUICE / 'rewards' / (re.search(r'= "?([^" ]+)"? [0-9A-Fa-f]{32}$', ref)[1].lower() + '.mreward')
    rows = parse(path.read_text('utf-8-sig'))['children']
    group = one([n for n in rows if identity(n) == pointer(ref)], str(path))
    return [item(prop(n, 'myItemTypeFile')) for n in (group, *walk(group)) if prop(n, 'myItemTypeFile')]


# "Order of Merit" of the game (ui/achievement_sorts.juice): score, then these tags in this order.
MERIT = ('Major', 'Accumulative', 'OneOff')


def tags(node):
    found = child(node, 'myAchievementTags') or {'children': []}
    return {p[0].split()[-1] for n in (found, *walk(found)) for p in n.get('properties', [])}


groups = [n for n in parse((RAW / JUICE / 'ui/achievementgroups.juice').read_text('utf-8-sig'))['children'] if kind(n) == 'AchievementGroup']
medals = {identity(g): [] for g in groups}
for path, nodes in documents('achievement/commendations', '*.juice'):
    if path.stem == 'tier_commendations':
        continue
    for node in nodes:
        if kind(node) != 'Achievement':
            continue
        where = name(node)
        group = pointer(prop(node, 'myAchievementGroup'))
        title = line(node, 'myTitle', where)
        if group not in medals or not title:
            note(where, 'left out: no ' + ('name' if not title else 'category'))
            continue
        patch = next(iter(rewarded(node)), None)
        quality = patch and inherited(patch, 'myQuality') or 'Grey'
        wanted = [text(p[0], where) for p in (child(node, 'myConditions') or {}).get('properties', [])]
        rules = [{'text': line(r, 'myUIName', where), 'amount': int(prop(r, 'myTarget') or 1)} for r in children(node, 'myRules')]
        condition = '<br>'.join(w for w in wanted if w)
        # The sentence usually names every number. The list is only needed for amounts it leaves out.
        # The game counts time in seconds and distance in metres; the sentence says hours and kilometres.
        written = set(re.findall(r'\d+(?:\.\d+)?', condition.replace(',', '')))
        said = lambda n: n <= 1 or f'{n}' in written or '小时' in condition and f'{n / 3600:g}' in written or '公里' in condition and f'{n / 1000:g}' in written
        listed = [r for r in rules if r['text']] if not all(said(r['amount']) for r in rules) else []
        need = int(prop(node, 'myNumberRulesToComplete') or len(rules) or 1)
        marks = tags(node)
        medals[group].append({
            'uid': identity(node), 'name': title, 'score': int(prop(node, 'myScore') or 0), 'quality': quality, 'condition': condition or None,
            'about': line(node, 'myDescription', where), 'quote': line(node, 'myQuote', where),
            'rules': listed or None, 'need': need if listed and 1 < len(rules) and need < len(rules) else None,
            'retired': prop(node, 'myIsRetired') == 'TRUE' or None, 'patch': patch,
            'mission': 'Mission' in marks or None, 'world': 'OpenWorld' in marks or None,
            'rank': next((i for i, tag in enumerate(MERIT) if tag in marks), len(MERIT))})

# A score opens the next tier. Tiers without an item of their own hand out the sealed cache of the tier table.
KINDS = {'emote': '表情动作', 'backpacktrophy': '背包挂饰', 'mask': '服装'}  # By template name.


def gift_kind(node):
    base = node['header'].rsplit(':', 1)[-1].lower()
    return next((label for key, label in KINDS.items() if key in base), None)


CACHE = item('sealed_cache_commendation_tier.mitem')
tiers = []
for node in export.doc('achievement/commendations/tier_commendations.juice')['children']:
    if kind(node) != 'Achievement':
        continue
    need = max([int(prop(r, 'myTarget') or 0) for r in children(node, 'myRules')] or [0])
    if need:
        gifts = [] if 'RWREF_CommendationTier_Cache' in prop(node, 'myReward') else rewarded(node)
        tiers.append({'name': line(node, 'myTitle'), 'score': need, 'rewards': [
            {'name': line(gift, 'myUIName', name(node)), 'kind': gift_kind(gift), 'quality': inherited(gift, 'myQuality') or 'Grey'} for gift in gifts or [CACHE]]})

merits, patches = [], {}
for group in groups:
    rows = sorted(medals[identity(group)], key=lambda r: (bool(r['retired']), -r['score'], r['rank']))
    searchable(rows)
    slug = name(group).lower().replace('_group', '')
    for row in rows:
        patch = row.pop('patch')
        texture = patch and inherited(patch, 'myIcon')
        path = texture and picture(texture)[0]
        if path and path.is_file():
            if path not in patches:
                file = patches[path] = f'TD2-UI-Patch{camel(path.stem)}-Icon.png'
                if list(patches.values()).count(file) > 1:
                    raise ValueError('Two patches share a file name: ' + file)
                Image.open(path).convert('RGBA').quantize(256, Image.Quantize.FASTOCTREE).save(SRC / FOLDER / file, optimize=True)
                words = [w for w in re.split('[^A-Za-z0-9]+', path.stem) if w]
                register('ui-patch-' + '-'.join(words).lower(), file, 'Patch ' + ' '.join(words),
                         [path.relative_to(CURRENT.parents[2]).as_posix()], '功勋臂章的原生图片，原尺寸。', FOLDER)
            row['patch'] = patches[path]
        elif patch:
            note(row['name'], 'picture not exported: ' + str(texture))
    merits.append({'uid': identity(group), 'id': slug, 'name': line(group, 'myUIName'), 'icon': icon(prop(group, 'myIconSprite')), 'rows': rows})

# ---------------------------------------------------------------- output

# The home page entry uses the picture on its own.
sprite({'sheet': 'ui_generic_menu_spritesheet', 'id': 191064458}).save(SRC / 'assets/site/TD2-UI-Progress-Icon.png', optimize=True)
register('ui-progress', 'TD2-UI-Progress-Icon.png', 'Progress',
         ['resources/game/current/images/hunter/baked/ui/spritesheets/ui_generic_menu_spritesheet.png — sprite 191064458'],
         '首页“进度”入口的原生图标。', 'assets/site/')
# The map. The cities come first, then the places with the most entries.
found = {key: sum(s.get('region') == key for s in sources.values()) for key in ATLAS}
regions = [{'id': key, **{k: ATLAS[key][k] for k in ('name', 'file', 'west', 'north', 'width', 'height', 'districts')}}
         for key in sorted(ATLAS, key=lambda key: (key not in ORIGINS['maps'], 0 if key in ORIGINS['maps'] else -found[key]))]
# The home page entry, the mark the game puts on its own map button.
sprite({'sheet': 'ui_map_spritesheet', 'id': sprite_id('map_all')}).save(SRC / 'assets/site/TD2-UI-Map-Icon.png', optimize=True)
register('ui-map', 'TD2-UI-Map-Icon.png', 'Map', ['resources/game/current/images/hunter/baked/ui/spritesheets/ui_map_spritesheet.png — map_all'],
         '首页“地图”入口的原生图标。', 'assets/site/')
for key, region in ATLAS.items():
    register('ui-map-' + key, region['file'], 'Map ' + key.title(),
             ['hunter/' + model.replace('#', '.mmb — ') + ('' if '#' in model else '.mmb') for model in region['evidence']], '地图页的底图，由游戏内地图的原生模型绘制。', 'assets/map/')
# Layers in two levels. The entries of a collectible layer come from the modules of the collectibles, all others from the list of places.
# A layer with the page of a limited event takes its time from the event schedule and leaves the map when the event ends.
def marker(name):
    """A colour variable of the client's map markers (juice/mapreferences, myColourVar). The values are linear."""
    text = (CURRENT / 'raw_files' / (name + '.mvar')).read_text('utf8', 'replace')
    values = [float(v) for v in re.search(r'data = \{\s*([^,}]*)', text)[1].split()[:3]]
    return '0xff' + ''.join('%02x' % round(255 * (12.92 * v if v <= .0031308 else 1.055 * v ** (1 / 2.4) - .055)) for v in values)


# Every layer has the colour of its marker on the game's own map. A marker without myColourVar is white: expeditions and all collectibles.
# Mission_Color of the map is the same colour as myIconColor of the progression tracker. Incursions and strongholds carry an empty variable, like the
# main missions, and the fast travel point of a stronghold names Mission_Color. Red marks a stronghold only while it is not cleared, with another sprite.
MISSION, WHITE = '0xff74ffef', '0xffffffff'
DESCENT = marker('snowdrop/global variables/F47649E9642AA4EC000040D0585D08DF')  # Descent Green, of the entrance
BOUNTY = marker('snowdrop/global variables/9c329cbb517937f40000049b87a68591')  # Division Orange, of HVTBounty
SEASONS = marker('hunter/global variables/46C3E43E5D4D88730000882C52740925')  # Seasons Color. The objects of the event have no marker on the game's map.
# mapreference_fasttravel (safe house), mapreference_boo and mapreference_settlement. A control point has the red that openworld gives every
# hostile faction. The flag itself is the one without a faction, as the holders change.
FRIENDLY = marker('hunter/global variables/fe84e8db58bd4f5d0000f308c97335a1')
HOSTILE = marker('hunter/global variables/fe84e8db58bd4fbe0000f409691ebacd')  # Negative In World
DARK = marker('hunter/global variables/277664fe541bdcfc00001e5e6e6bdadf')  # Dark Zone Color, of the gates
CLASSIFIED = marker('hunter/global variables/2641CC575C49C1160000EF7BFDD526F3')  # BlackSite Color, of esmdoor
SETTLED = marker('hunter/global variables/c3512a2c59a9075e00001c8521630b07')
marks = {key: icon('mySpriteId = %d, mySpritesheet = "%s.spritesheet"' % (sprite_id(cell), sheet), tint) for key, sheet, cell, tint in (
    ('main', 'ui_map_spritesheet', 'mission_main', MISSION), ('side', 'ui_map_spritesheet', 'mission_side', MISSION),
    ('stronghold', 'ui_map_spritesheet', 'stronghold', MISSION), ('expedition', 'ui_map_spritesheet', 'odd_offsite', WHITE),
    ('incursion', 'ui_map_spritesheet', 'mission_incursion', MISSION), ('descent', 'ui_map_spritesheet_2', 'descent_large', DESCENT),
    ('polar-light', 'ui_seasons_spritesheet_2', 'winter_event', SEASONS), ('polar-light-bounties', 'ui_map_spritesheet', 'contract_hvt_map', BOUNTY),
    ('safehouse', 'ui_map_spritesheet', 'forwardoperatingbase', FRIENDLY), ('settlement', 'ui_map_spritesheet', 'settlement', SETTLED),
    ('base', 'ui_map_spritesheet', 'boo', FRIENDLY), ('control', 'ui_map_spritesheet', 'control_point', HOSTILE),
    ('darkzone', 'ui_map_spritesheet', 'dz_gate_main_open', DARK), ('checkpoint', 'ui_map_spritesheet', 'checkpoint_open', DARK),
    ('centralpark', 'ui_map_spritesheet', 'dz_gate_main_open', FRIENDLY), ('classified', 'ui_boo_spritesheet', 'black_site', CLASSIFIED))}
# On the map every settlement has the sprite of its own definition, matched by its official name. The base of operations has its own mark.
homes = {}
for path in sorted((RAW / 'hunter/game system data/juice/settlement').glob('*.msettlement')):
    body = path.read_text('utf-8-sig')
    called, drawn = re.search(r'^\tmyName ".*?guid = #([0-9A-Fa-f]{32})', body, re.M), re.search(r'^\tmyIconSprite "(.*)"$', body, re.M)
    if called and drawn and chinese.get(called[1].upper()):  # Trial definitions have no Chinese name
        homes.setdefault(chinese[called[1].upper()], set()).add(drawn[1])
drawn = {'行动基地': lambda name: marks['base'], '聚落': lambda name: icon(*homes[name], SETTLED), '检查站': lambda name: marks['checkpoint'], '暗区主要入口': lambda name: None}
filled = {s['id'] for s in collections if any(sources.get(r['uid'], {}).get('region') for g in s['groups'] for b in g['subsets'] for r in b['rows'])}
layers = [{'id': 'collectibles', 'name': '收藏品', 'off': True, 'cluster': True, 'layers': [{'id': s['id'], 'name': s['name'], 'icon': s['icon'], 'collectibles': True} for s in collections if s['id'] in filled]},
          {'id': 'missions', 'name': '副本', 'layers': [{'id': key, 'name': label, 'icon': marks[key]} for key, label in (
              ('main', '主线任务'), ('side', '支线任务'), ('classified', '机密任务'), ('stronghold', '据点'), ('expedition', '远征'), ('incursion', '入侵'), ('descent', '逃出生天'))]},
          {'id': 'landmarks', 'name': '地标', 'small': True, 'layers': [{'id': key, 'name': label, 'icon': marks[key], **({'detailed': True} if key == 'settlement' else {})} for key, label in (
              ('safehouse', '安全藏身处'), ('settlement', '聚落与行动基地'), ('control', '控制点'), ('darkzone', '暗区入口'), ('centralpark', '中央公园入口'))]},
          {'id': 'events', 'name': '限时活动', 'layers': [{'id': 'polar-light', 'name': '极光', 'icon': marks['polar-light'], 'page': 'event-y8s4-polar-light'}]},
          {'id': 'bounties', 'name': '悬赏', 'layers': [{'id': 'polar-light-bounties', 'name': '极光', 'icon': marks['polar-light-bounties'], 'page': 'event-y8s4-polar-light'}]}]
used = {p['layer'] for p in PLACES.values()}
if used != {row['id'] for group in layers for row in group['layers'] if not row.get('collectibles')}:
    raise ValueError(f'Layers without places or places without a layer: {used}')
titles = {r['uid']: (s['id'], r['name']) for s in collections for g in s['groups'] for b in g['subsets'] for r in b['rows']}
steps = {row['place']['uid']: f'{track["id"]}-{i}' for track in reversed(tracks) for i, row in reversed(list(enumerate(track['rows'], 1))) if row.get('place')}
places = [{**{k: p.get(k) for k in ('uid', 'layer', 'name', 'text', 'region', 'x', 'y', 'z', 'area', 'page', 'kind')}, 'icon': drawn[p['kind']](p['name']) if p.get('kind') else None, 'task': steps.get(p['uid']),
           'gains': [{'uid': uid, 'set': titles[uid][0], 'name': titles[uid][1]} for uid in gains.get(p['uid'], [])] or None} for p in PLACES.values()]
common = {'tabs': [{'id': key, 'name': label, 'icon': cell} for key, (label, cell) in TABS.items()],
          'score': SCORE, 'completion': REWARD,
          'maps': ORIGINS['maps'],
          'sets': [{k: s[k] for k in ('id', 'name', 'icon', 'total')} for s in collections]}

searchable([r for track in tracks for r in track['rows']])
searchable([*places, *regions, *(d for r in regions for d in r['districts'])])
used_clips = {r['uid']: RECORDINGS[r['uid']] for s in collections for g in s['groups'] for part in g['subsets']
              for r in part['rows'] if r['time']}
for path, data in [
    ('data/progress/tracks.json', tracks),
    ('data/progress/collections.json', collections),
    ('data/progress/commendations.json', {'groups': merits, 'tiers': tiers}),
    ('data/progress/recordings.json', used_clips),
    ('data/progress/common.json', common),
    ('data/progress/sources.json', sources),
    ('data/map/layers.json', layers),
    ('data/map/locations.json', places),
    ('data/map/atlas.json', regions),
    ('asset-proposals.json', assets),
    ('review.json', {'inherited': INHERITED, 'notes': notes, 'unlinked_audio': sorted(RECORDINGS.keys() - used_clips.keys())})
]:
    write(path, json.dumps(data, ensure_ascii=False, indent=1) + '\n')
print('tracks', len(tracks), sum(len(t['rows']) for t in tracks))
print('collectibles', {s['name']: s['total'] for s in collections}, 'recordings', len(used_clips))
print('commendations', {m['name']: len(m['rows']) for m in merits})
print('regions', len(regions), 'locations', len(places), 'assets', len(assets))
