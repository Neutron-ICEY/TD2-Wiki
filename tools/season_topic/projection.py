"""Build lightweight calendar summaries and isolated detail modules, without raw files or baseline."""
from functools import cached_property
from hashlib import sha256
import json
import re

from tools.equipment.admission import Admission
from tools.generation import apply, plan
from tools.identity import ROOT, raw_json, registry
from tools.publish.bundle import safe_path, validate_asset_digest, wiki_text
from . import library
from .details import weapon_binding
from .sections import ITEMS, plain, section_data
from .snapshots import PRIORITY, admission, approved, load, priority, unique

SEASONS = 'td2-home-season-data'
EVENTS = 'td2-home-event-data'
TABS = ('overview', 'modifiers', 'journey', 'pass', 'manhunt', 'calendar')
LUA_KEYWORDS = set('and break do else elseif end false for function if in local nil not or repeat return then true until while'.split())
HOME_OWNERS = {SEASONS: 'tools.homepage_season', EVENTS: 'tools.homepage_events'}


def lua(value, depth=0):
    """Only plain tables, scalars and ordered lists are safe mw.loadData inputs."""
    if isinstance(value, (bool, str, int)):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        fields = [lua(v, depth + 1) for v in value]
    elif isinstance(value, dict):
        fields = []
        for k, v in value.items():
            if re.fullmatch('[0-9A-F]{32}', k):
                k = '["' + k + '"]'
            elif k in LUA_KEYWORDS or not re.fullmatch('[A-Za-z][A-Za-z0-9_]*', k):
                raise ValueError('Unsafe Lua field: ' + k)
            if v is not None:
                fields.append(k + ' = ' + lua(v, depth + 1))
    else:
        raise ValueError('Unsupported Lua value')
    if depth > 0 and not any(isinstance(v, (list, dict)) for v in (value.values() if isinstance(value, dict) else value)):
        return '{ ' + ', '.join(fields) + ' }'
    indent = '    ' * depth
    return '{\n' + ''.join(indent + '    ' + f + ',\n' for f in fields) + indent + '}'


class Resolver:
    def __init__(self, root, entries, routes):
        self.root, self.routes = root, routes
        self.by_id = {}
        for row in entries:
            unique(self.by_id, row['id'], row)
        self.used = {}
        self.pages = set()
        self.policy = Admission.load(root)
        if routes['schema_version'] != 1:
            raise ValueError('Unsupported event presentation schema')

    def page(self, identity, *, entity=None, redirect=False):
        row = self.by_id.get(identity)
        if (not row or row['kind'] != ('redirects' if redirect else 'pages') or row['namespace'] != 0
                or entity and row.get('related_entity') != entity):
            raise ValueError('Wrong internal page identity: ' + str(identity))
        if not redirect:
            self.pages.add(identity)
        return identity

    @cached_property
    def weapons(self):
        rewards = {}
        for entity, page in raw_json(self.root / 'data/equipment/records.json')['entities'].items():
            if page['template'] != '武器信息':
                continue
            for row in page['collections']['武器型号资料']['rows']:
                model = row['data']
                if model['kind'] in ('named', 'exotic'):
                    uid = model['装备UID']
                    unique(rewards, uid, weapon_binding(entity, uid, model))
        return rewards

    def asset(self, key, *, media=None, slot=None, item=None):
        if not key:
            return None
        row = self.by_id.get(key)
        if not row or row['kind'] != 'assets' or row['namespace'] != 6:
            raise ValueError('Invalid registered asset: ' + key)
        if media:
            if slot == 'image':
                native = row.get('native_season') or row.get('native_event', {})
                if not media['texture'] or native.get('texture') != media['texture']:
                    raise ValueError('Calendar texture mismatch: ' + key)
            else:
                sprite = row.get('native_sprite', {})
                if not media['sprite'] or any(sprite.get(k) != v for k, v in media['sprite'].items()):
                    raise ValueError('Calendar sprite mismatch: ' + key)
        if item:
            evidence = row.get('naming', {}).get('evidence', [])
            matching_icon = (item['icon'] or '').lower().removesuffix('.dds') + '.png'
            # Some models intentionally share the exact native texture under the first registered ID.
            if (not key.endswith('-' + item['uid'].lower())
                    and not any(p.lower().endswith('/' + matching_icon) for p in evidence)):
                raise ValueError('Item artwork does not match its native UID or icon')
        if key not in self.used:
            path = safe_path(self.root, row['source'])
            if (self.root / row['source']).is_symlink() or path.name != row['title'].split(':', 1)[1]:
                raise ValueError('Missing or inconsistent registered image: ' + key)
            validate_asset_digest(row)
            self.used[key] = path.name
        return self.used[key]

    def check_files(self):
        """Generation and media previews require the actual files. Source previews only resolve links."""
        for key in self.used:
            row = self.by_id[key]
            path = safe_path(self.root, row['source'])
            if not path.is_file():
                raise ValueError('Missing registered asset: ' + key)
            validate_asset_digest(row, sha256(path.read_bytes()).hexdigest())

    def media(self, row):
        ids = self.routes['media'].get(row['uid'], {})
        if 'wrapper' in row and ids.get('image'):
            cover = self.by_id[ids['image']].get('native_season', {})
            if cover.get('wrapper_uid') != row['uid']:
                raise ValueError('Cover belongs to another season')
        return {k: self.asset(ids.get(k), media=row['media'], slot=k) for k in ('image', 'icon')}

    def season(self, record):
        key = record['id']
        page = self.routes['season_pages'].get(key)
        return dict(id=key, start=record['start'], finish=record['finish'], title=key.upper(),
                    name=plain(record['name']['zh']),
                    target=self.page(page, entity='season:' + key) if page else None, **self.media(record))

    def event(self, record, rule):
        destination = self.routes['occurrence_pages'].get(record['id'])
        if destination is None:
            destination = self.routes['definition_pages'].get(rule['definition'], {})
        if (destination.keys() - {'page', 'anchor', 'featured', 'parent'} or destination and not destination.get('page')
                or destination and rule['category'] == 'notice'
                or destination.get('anchor') and not re.fullmatch('[a-z][a-z0-9-]*', destination['anchor'])):
            raise ValueError('Invalid automatic event destination')
        page = destination.get('page')
        if page:
            parent = destination.get('parent')
            if parent and (record['id'] not in self.routes['occurrence_pages'] or not destination.get('anchor')
                           or self.routes['occurrence_pages'].get(parent, {}).get('page') != page):
                raise ValueError('Invalid parent event destination')
            expected = 'event:' + (parent or record['id']) if record['id'] in self.routes['occurrence_pages'] else None
            self.page(page, entity=expected)
        return dict(id=record['id'], definition=rule['definition'], rule=record['rule'], seasons=record['seasons'],
                    category=rule['category'], priority=PRIORITY[rule['category']], start=record['start'],
                    finish=record['finish'], name=plain(rule['name']['zh']), kind=plain(rule['kind']['zh']),
                    target=page, anchor=destination.get('anchor'), **self.media(rule))

    def item(self, record):
        identity = record['uid']
        # The historical name is sealed. A changed catalog may move a link, never rename this reward.
        self.policy.check(identity)
        links = self.routes['items'].get(identity, {})
        page = links.get('page')
        if page and (record['type'] != 'WeaponItem' or not page.endswith('-' + identity.lower())):
            raise ValueError('Reward target UID mismatch')
        if record['type'] == 'WeaponItem':
            binding = self.weapons.get(identity)
            if not page or not binding:
                raise ValueError('Unreviewed weapon identity')
            if page != binding.get('redirect', 'weapon-page-' + identity.lower()):
                raise ValueError('Reward target UID mismatch')
            self.page(page, redirect='redirect' in binding, entity=binding['entity'])
            label = binding['kind']
        elif record['slot'] == 'BackpackTrophy':
            label = '背包挂饰'
        else:
            label = ITEMS[record['type']]
        return dict(uid=identity, name=plain(record['name']['zh']), kind=label,
                    target=page, image=self.asset(links.get('asset'), item=record))

    def polar(self, data):
        observations = data['observations']
        screen = observations['in_game']
        bosses = {k: data['bosses'][k] for k in observations['bosses']}
        for group in (data['core'], data['collection'], data['challenges'], data['additional_items']):
            if not group or len({r['uid'] for r in group}) != len(group):
                raise ValueError('Missing or duplicate Polar Light item')
        if len({r['uid'] for r in data['keys'].values()}) != len(data['keys']):
            raise ValueError('Ambiguous event currency')
        thresholds = [m['threshold'] for m in data['milestones']]
        earned_uid = data['keys']['earned']['uid']
        if (not thresholds or thresholds != sorted(set(thresholds)) or thresholds[0] < 1
                or any(m['currency_uid'] != earned_uid or type(m['quantity']) is not int or m['quantity'] < 1
                       for m in data['milestones'])
                or any(data['caches'][k]['currency_uid'] != earned_uid or data['caches'][k]['price'] < 1
                       for k in observations['available_caches'])):
            raise ValueError('Inconsistent Polar Light amount or currency')
        for r in [*bosses.values(), *data['keys'].values(),
                  *(data['caches'][k] for k in observations['available_caches'])]:
            self.policy.check(r['uid'])
        if (screen['collection_size'] != len(data['collection'])
                or screen['personal_target'] != max(m['threshold'] for m in data['milestones'])
                or observations['participation'] != {'contribution_min': 1, 'active_challenges_only': True,
                                                      'simultaneous_credit': True}):
            raise ValueError('Polar collection or milestone conflicts with in-game evidence')
        items = {i['uid']: self.item(i) for i in data['core'] + data['additional_items']}
        challenges, community, rewards = [], [], []
        confirmed = screen['challenge_uid']
        for c in data['challenges']:
            challenges.append(dict(uid=c['uid'], name=plain(c['name']['zh']),
                                   description=plain(c['description']['zh']),
                                   goal=screen['goal'] if c['uid'] == confirmed else None))
        if sum(c['uid'] == confirmed for c in challenges) != 1:
            raise ValueError('Unresolved community challenge')
        for reward in observations['community_rewards']:
            community.append(dict(goal=reward['goal'], item=items[reward['item_uid']]))
        goals = [r['goal'] for r in community]
        if screen['goal'] not in goals or goals != sorted(set(goals)) or goals[0] < 1:
            raise ValueError('Inconsistent community targets')
        for entry in data['core']:
            record = dict(items[entry['uid']])
            record['quality'] = plain(entry['quality'])
            sources = [plain(bosses[k]['name']['zh']) for k in entry['sources'] if k in bosses]
            if sources:
                record['origin'] = '、'.join(sources) + '的掉落池'
            elif entry['uid'] == observations['collection_reward']:
                record['origin'] = f'集齐服装贮藏箱的 {len(data["collection"])} 件物品'
            else:
                goal, = [r['goal'] for r in community if r['item']['uid'] == entry['uid']]
                record['origin'] = f'社区累计捐赠 {goal:,} 把极光钥匙'
            rewards.append(record)
        milestones = [dict(item=self.item(m['item']), threshold=m['threshold'], quantity=m['quantity'])
                      for m in data['milestones']]
        grouped = []
        for kind in ('ArmorItem', 'GearSkinItem', 'WeaponSkinItem'):
            group = [self.item(v) for v in data['collection'] if v['type'] == kind]
            grouped.append({'title': ITEMS[kind], 'count': len(group), 'items': group})
        if sum(g['count'] for g in grouped) != screen['collection_size']:
            raise ValueError('Unexpected collection item type')
        return dict(core=rewards, keys=self.keys(data), milestones=milestones, challenges=challenges,
                    goals=community, collection=grouped, total=screen['collection_size'])

    def keys(self, data):
        earned, apparel, vault = (data['keys'][k] for k in ('earned', 'apparel', 'vault'))
        if (data['observations']['key_outcomes'] != {'earned': 'expires', 'apparel': 'refund_premium', 'vault': 'expires'}
                or set(data['observations']['available_caches']) != {'gear', 'apparel'}
                or not set(data['observations']['key_bosses']) <= set(earned['sources']) & set(data['observations']['bosses'])):
            raise ValueError('Unreviewed Polar Light key rules')
        costs = '、'.join(f'{plain(c["name"]["zh"])}（{c["price"]} 把）'
                         for c in (data['caches'][k] for k in ('apparel', 'gear')))
        bosses = '、'.join(plain(data['bosses'][uid]['name']['zh']) for uid in data['observations']['key_bosses'])
        source = f'在悬赏以外击败{plain(earned["follower"]["zh"])}或活动首领（{bosses}）。拾取时每件自动计入 {earned["conversion"]} 把。'
        return [
            dict(name=plain(earned['name']['zh']), source=source,
                 use=costs + '。也可捐赠给社区，计入个人里程碑。', expiry='活动结束后失效'),
            dict(name=plain(apparel['name']['zh']), source='使用至尊点数购买',
                 use=plain(apparel['cache']['zh']), expiry='活动结束后退回至尊点数'),
            dict(name=plain(vault['name']['zh']), source=f'完成“{plain(vault["bounty"]["zh"])}”悬赏可获得 {vault["quantity"]} 把',
                 use=plain(vault['description']['zh']), expiry='活动结束后失效')
        ]


def projections(root, entries):
    facts = load(root)
    seasons, rules, openings = approved(facts, admission(root))
    routes = raw_json(root / 'data/events/presentation.json')
    refs = Resolver(root, entries, routes)
    # Historical labels stay sealed. Only the weapon's UID, type and page binding must agree.
    archives = (row['source'] for row in facts['supplements'].values() if 'identity' in row)
    for section in (*facts['sections'].values(), *archives):
        for uid, link in section['observations']['equipment'].items():
            if link['kind'].endswith('武器') and refs.weapons.get(uid) != link:
                raise ValueError('Wrong season equipment identity: ' + uid)
    summaries = [refs.season(r) for r in seasons]
    events = [refs.event(o, rules[o['rule']]) for o in openings]
    results = {SEASONS: summaries, EVENTS: sorted(events, key=priority)}
    for season in summaries:
        page = season['target']
        if not page:
            continue
        tabs = library.tabs(refs, season['id'], page)
        calendar, featured = [], []
        for event in events:
            if season['id'] not in event['seasons']:
                continue
            calendar.append(event)
            rule = rules[event['rule']]
            if routes['occurrence_pages'].get(event['id'], {}).get('featured'):
                featured.append(dict(event, description=plain(rule['description']['zh'])))
        source = facts['seasons'][season['id']]
        stats = {}
        if 'pass' in source:
            tracks = source['pass']['tracks']
            stats.update(free=len(tracks['Normal']), premium=len(tracks['VIP']))
        if 'journey' in source:
            stages = source['journey']['projects']
            stats.update(stages=len(stages), objectives=sum(len(s['objectives']) for s in stages))
        results[page + '-data'] = dict(season=season, tabs=tabs, calendar=calendar, featured=featured, stats=stats)
        if season['id'] in facts['sections']:
            sections = facts['sections'][season['id']]
            weeks = sections['manhunt']['weeks']
            stats.update(modifiers=len(sections['modifiers']['entries']), weeks=len(weeks),
                         tasks=sum(len(w['tasks']) for w in weeks))
            results.update(section_data(refs, sections, source, tabs, facts['supplements']['voices']))
    for event in events:
        rule = rules[event['rule']]
        if rule.get('detail') and event['target']:
            data = facts['details'][rule['detail']]
            if event['definition'] != 'polar-light':
                raise ValueError('Unknown detail type')
            season, = [s for s in summaries if s['id'] == event['seasons'][0]]
            results[event['target'] + '-data'] = dict(event=event, season=season,
                description=plain(rule['description']['zh']), **refs.polar(data))
    library.catalog(refs, facts, results, summaries, events)
    library.event_handbook(refs, results, rules, events, facts['supplements'])
    return results, refs


def batch(root=ROOT, entries=None, only=None):
    if entries is None:
        entries = registry(root)
    results, refs = projections(root, entries)
    refs.check_files()
    registered = {r['id'] for r in entries if r.get('generator') == 'tools.season_topic'}
    if registered != set(results) - HOME_OWNERS.keys():
        raise ValueError('Unresolved season data modules: ' + str(registered ^ (set(results) - HOME_OWNERS.keys())))
    sources, owners = {}, {}
    for key, data in results.items():
        row = refs.by_id[key]
        source = row['source']
        text = wiki_text(('return ' + lua(data) + '\n').encode('utf8'), source)
        if row['kind'] != 'modules' or row['namespace'] != 828:
            raise ValueError('Invalid module identity: ' + key)
        for asset_id, filename in refs.used.items():
            if '"' + filename + '"' in text and asset_id not in row['asset_relationships']:
                raise ValueError(f'Undeclared image: {key} / {asset_id}')
        unique(sources, source, text)
        owners[source] = HOME_OWNERS.get(key, 'tools.season_topic')
    planned = plan(root, sources, {'entries': entries}, owners)
    return [r for r in planned if only is None or r[0] == refs.by_id[only]['source']]


def generate(root=ROOT, *, check=True, only=None):
    return apply(batch(root, only=only), check=check)
