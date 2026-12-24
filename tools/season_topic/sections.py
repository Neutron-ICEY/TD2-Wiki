"""Join sealed season facts to current Registry destinations, keeping only reader fields."""
from collections import Counter
from decimal import Decimal
import re

from tools.recordings import captions
from .artwork import pass_cells

ITEMS = {'BundleItem': '贮藏箱', 'PatchItem': '臂章', 'ArmorItem': '服装', 'SkillVFXModItem': '技能外观',
         'WeaponSkinItem': '武器皮肤', 'WeaponTransmogItem': '武器外观', 'GearSkinItem': '装备染色',
         'CraftingBlueprintItem': '图纸'}
POOLS = {'ItemList_Equipment': '装备池', 'ItemList_Main': '装备与配件池', 'ItemList_Crafting': '制作材料池'}
XP = {'XP': '经验值', 'SeasonXP': '赛季经验'}
TRACKS = {'Normal': 'free', 'VIP': 'premium'}
MALFORMED = {'B00501356AEDDB7200498280C69D6DA7', 'B00501356AEDDD00004CD4D940D2BE0A'}


def plain(value):
    # Plain labels may contain inline colour or fixed-font emphasis.
    label = re.sub(r'</?(?:font|color)\b[^>]*>', '', value).strip()
    if not label or re.search(r'[<>{}|\[\]\x00-\x09\x0b-\x1f]', label):
        raise ValueError('Unreviewed Wiki markup or empty label: ' + repr(label))
    return label


def season_label(refs, season, text):
    """Apply a reviewed locale for the season name only, including in pass labels."""
    alternate = refs.routes.get('season_names', {}).get(season['id'])
    if not alternate:
        return text
    if (alternate['uid'] != season['uid'] or alternate['original'] != season['name']
            or not alternate['guid'] or not alternate['source']):
        raise ValueError('Season name does not match its source: ' + season['id'])
    return text.replace(alternate['original'], plain(alternate['name']))


def label(text, identity):
    if '<color name="legendary_orange>' in text:
        if identity not in MALFORMED:
            raise ValueError('Unreviewed malformed item label')
        text = text.replace('<color name="legendary_orange>', '<color name="legendary_orange">')
    return plain(text)


def rich(text, parameters=()):
    """Translate only native inline colour, line breaks and positional display values."""
    def value(match):
        index = int(match[1])
        if index >= len(parameters):
            raise ValueError('Unresolved positional display value: ' + match[0])
        attr = parameters[index]
        rows = attr['values']
        if ' / ' in attr['formula']:
            a, b = (attr['operands'][k]['value'] for k in attr['formula'].split(' / '))
            content = f'{a} ÷ {b} ≈ {Decimal(rows[0]):.2f}'
        else:
            content = ' / '.join(rows)
        if len(rows) > 1:
            if not all(re.fullmatch(r'-?\d+(?:\.\d+)?', v) for v in rows):
                raise ValueError('Invalid ISAC level')
            return '<b data-levels="' + ' '.join(rows) + '">' + content + '</b>'
        return '<b>' + content + '</b>'
    depth = 0
    for tag in re.findall(r'<color name="orange">|</color>', text):
        depth += -1 if tag == '</color>' else 1
        if depth < 0:
            raise ValueError('Unmatched colour: ' + text)
    if depth or re.search(r'[<>{}\[\]|\x00-\x09\x0b-\x1f]', re.sub(r'<color name="orange">|</color>|<br>|\{\d+\}', '', text)):
        raise ValueError('Unreviewed rich text: ' + text)
    text = text.replace('<color name="orange">', '<span class="sd-emphasis">').replace('</color>', '</span>')
    return re.sub(r'\{(\d+)\}', value, text.replace('\n', '<br>'))


def radio(clip, manifest, refs):
    """Each voice track keeps absolute cues and its language-specific split points."""
    identity = clip['uid']
    info = manifest['tracks'].get(identity)
    row = dict(uid=identity, title=plain(clip['name']['zh']), description=rich(clip['description']['zh']),
               duration=str(clip['duration']), turns=[])
    for event in clip['events']:
        if not event['subtitles']:
            if info:
                raise ValueError('Missing subtitle for playable dialogue: ' + identity)
            continue
        turn = dict(who=plain(manifest['speakers'][event['speaker']]['zh']))
        for lang in ('zh', 'en'):
            turn[lang] = [dict(at=str(round(a, 9)), stop=str(round(b, 9)),
                               text=rich(t.replace('[', '&#91;').replace(']', '&#93;')))
                          for a, b, t in captions(dict(events=[event]), lang)]
        row['turns'].append(turn)
    if info:
        asset = refs.routes['recordings'][identity]
        entry = refs.by_id[asset]
        if (entry.get('native_recording') != dict(uid=clip['uid'], sequence=clip['sequence'], language='en')
                or entry['content_sha256'] != info['content_sha256'] or not entry['title'].endswith('.ogg')
                or not re.fullmatch('[0-9a-f]+', info['voice'])):
            raise ValueError('Recording identity or digest changed: ' + asset)
        # The sequence can contain a silent tail beyond the last sample of the delivered Ogg.
        frames, rate = info['samples'], info['sample_rate']
        if rate <= 0 or frames <= 0 or len(info['voice']) != (frames * 15 + rate - 1) // rate:
            raise ValueError('Recording waveform and sample count disagree: ' + asset)
        length = frames / rate
        for turn in row['turns']:
            for lang in ('zh', 'en'):
                if not turn[lang] or any(not 0 <= float(c['at']) < float(c['stop']) <= length + .0001
                                         for c in turn[lang]):
                    raise ValueError('Invalid recording caption range: ' + asset)
        row.update(file=refs.asset(asset), duration=str(round(length, 6)), voice=info['voice'])
    return row


def archived_modifiers(data, refs):
    """Historical UI values were evaluated against the attribute dictionary of their build."""
    def copy(entry):
        item = {k: v for k, v in entry.items() if k not in ('native', 'details')}
        details = entry.get('details', {})
        if 'stats' in details:
            item['stats'] = []
            for stat in details['stats']:
                if len(stat['values']) != item['maximum']:
                    raise ValueError('Incomplete modifier level table: ' + item['uid'])
                item['stats'].append(dict(name=plain(stat['name']), values=stat['values'], unit=stat['unit']))
        def describe(effect):
            return rich(effect['zh'], [dict(formula='', values=p['values']) for p in effect.get('parameters', [])])
        if 'upgrades' in details:
            item['effects'] = [dict(level=t['level'], text=describe(t)) for t in details['upgrades']]
        if details.get('surge'):
            item['surge'] = describe(details['surge'])
        return item
    sheet = data['sheet']
    return dict(sheet=dict(file=refs.asset(sheet['file']), columns=sheet['columns']), ranges=data['ranges'],
                groups=[dict(group, items=[copy(t) for t in group['items']]) for group in data['groups']])


def reward_icon(refs, key):
    image = refs.routes.get('reward_icons', {}).get(key)
    if image and key not in XP:
        names = refs.by_id[image].get('naming', {})
        if not image.endswith('-' + key.lower()) and key not in ' '.join(names.get('evidence', [])):
            raise ValueError('Reward image UID mismatch: ' + key)
    return refs.asset(image)


class SectionData:
    def __init__(self, refs, season, sections):
        self.refs, self.season, self.source = refs, season, sections
        self.rewards = sections['rewards']
        self.pages = {}
        for row in refs.by_id.values():
            entity = row.get('related_entity')
            if entity and row['kind'] == 'pages':
                if entity in self.pages:
                    raise ValueError('Duplicate page entity: ' + entity)
                self.pages[entity] = row['id']
        if 'journey' not in season:
            return
        self.stages = {stage['uid']: i for i, stage in enumerate(season['journey']['projects'], 1)}
        self.mods = {}
        self.archive = None
        if 'groups' in sections['modifiers']:
            self.archive = archived_modifiers(sections['modifiers'], refs)
            for group in self.archive['groups']:
                for m in group['items']:
                    self.mods[m['uid']] = dict(uid=m['uid'], name=m['name'], cell=m['cell'])
            return
        for m in sections['modifiers']['entries']:
            key = refs.routes.get('modifiers', {}).get(m['uid'])
            if key and refs.by_id[key].get('native_modifier') != m['uid']:
                raise ValueError('Mismatched ISAC sprite')
            icon = refs.asset(key, media={'sprite': m['icon']})
            self.mods[m['uid']] = dict(uid=m['uid'], name=plain(m['name']['zh']), image=icon)

    def modifiers(self):
        if self.archive:
            return self.archive
        groups = {}
        for m in self.source['modifiers']['entries']:
            title = {'IsacCore': '全域改装', 'IsacEnemy': '敌方改装', 'IsacMajor': '主动改装',
                     'IsacMinor': '被动改装'}[m['type']]
            if m['category']:
                title += ' · ' + plain(m['category']['zh'])
            groups.setdefault(title, []).append(dict(self.mods[m['uid']], stage=self.stages.get(m['stage']),
                description=rich(m['description']['zh'], m['parameters']), maximum=m['maximum']))
        ranges = {}
        for r in self.source['modifiers']['core']['ranges']:
            ranges.setdefault(r['stage'], []).append(dict(name=plain(r['zh']), low=r['start']['percent'],
                                                          high=r['end']['percent']))
        return dict(groups=[dict(title=k, items=v) for k, v in groups.items()], ranges=list(ranges.values()))

    def item(self, key):
        self.refs.policy.check(key)
        item = self.rewards['items'][key]
        art = self.refs.routes['items'].get(key, {}).get('asset')
        row = dict(uid=key, image=self.refs.asset(art, item=item))
        binding = self.source['observations']['equipment'].get(key)
        if binding:
            entity = binding['entity']
            row.update(kind=binding['kind'], target=self.refs.page(self.pages[entity], entity=entity),
                       anchor=binding.get('anchor'))
            if 'redirect' in binding:
                redirect = self.refs.page(binding['redirect'], redirect=True, entity=entity)
                # A disambiguated redirect has a parent prefix. The model on the weapon page never does.
                row['anchor'] = plain(self.refs.by_id[redirect]['title'].removeprefix('常规武器/'))
        else:
            row['kind'] = ITEMS[item['type']]
        if 'crafted_uid' in item:
            row['blueprint'] = item['crafted_uid']
        if item.get('name'):
            row['name'] = label(item['name']['zh'], key)
        else:
            target = self.rewards['items'][item['crafted_uid']]
            row['name'] = label(target['name']['zh'], item['crafted_uid']) + '图纸'
        return row

    def grants(self, source):
        rows = []
        for entry in self.rewards['groups'][source['group']]['entries']:
            if 'collectible' in entry or 'modifier' in entry:
                continue  # Displayed in the comms and unlock sections.
            if 'xp' in entry:
                rows.append(dict(name=XP[entry['xp']], amount=entry['amount'], xp=entry['xp'],
                                 image=reward_icon(self.refs, entry['xp'])))
            elif 'currency' in entry:
                self.refs.policy.check(entry['currency_uid'])
                rows.append(dict(name=plain(entry['name']['zh']), amount=entry['amount'], uid=entry['currency_uid'],
                                 image=reward_icon(self.refs, entry['currency_uid'])))
            elif 'item' in entry:
                rows.append(self.item(entry['item']))
            else:
                table = self.rewards['loot'][entry['table']]
                if 'pools' in table:
                    for pool, count in Counter(table['pools']).items():
                        rows.append(dict(name=POOLS[pool], amount=count, pool=True))
                else:
                    rows.append(self.item(table['item']))
        return rows

    def journey(self):
        data = self.source['journey']
        stages = []
        for stage in data['stages']:
            i = self.stages[stage['uid']]
            required = self.season['journey']['projects'][i - 1]['required']
            unlocks = [self.mods[r['modifier']] for r in self.rewards['groups'][stage['group']]['entries']
                       if 'modifier' in r]
            tasks = [dict(uid=t['task']['guid'], task=rich(t['task']['zh']), amount=t['amount'],
                          kind=plain(data['types'][t['type']]['zh']).strip('-') or None, rewards=self.grants(t),
                          requires=[self.stages[v] for v in t.get('requires', [])]) for t in stage['tasks']]
            stages.append(dict(uid=stage['uid'], title=plain(stage['name']['zh']), required=required,
                               tasks=tasks, rewards=self.grants(stage), unlocks=unlocks))
        return dict(level=self.rewards['level'], stages=stages, sheet=self.archive and self.archive['sheet'])

    def season_pass(self):
        levels = []
        art = self.refs.routes.get('pass_art', {}).get(self.season['id'])
        sheet = None
        if art:
            file = self.refs.asset(art['asset'])
            meta = self.refs.by_id[art['asset']]['native_pass']
            paths, cells = pass_cells(self.source, art.get('inventory_icons', {}))
            if (meta['source_set'] != self.source['pass_uid'] or paths != [c['path'] for c in meta['cells']]
                    or type(meta['columns']) is not int or meta['columns'] < 1):
                raise ValueError('Wrong pass atlas or cell order')
            sheet = dict(file=file, columns=meta['columns'])
        for t in self.source['tiers']:
            rewards = self.grants(t)
            for grant in rewards:
                if 'blueprint' in grant and not any(r.get('uid') == grant['blueprint'] for r in rewards):
                    raise ValueError('Blueprint and season pass loot mismatch')
            main = next((r for r in rewards if r.get('target')), rewards[0])
            title = label(t['title']['zh'], main.get('uid'))
            title = season_label(self.refs, self.season, title)
            for grant in rewards:
                if grant.get('name'):
                    grant['name'] = season_label(self.refs, self.season, grant['name'])
            levels.append(dict(level=t['level'], track=TRACKS[t['track']], quality=t['quality'],
                               cell=cells[len(levels)] if sheet else None, title=title, rewards=rewards))
        return dict(level=self.rewards['level'], levels=levels, sheet=sheet)

    def manhunt(self, manifest):
        data = self.source['manhunt']
        weeks = []
        for w in data['weeks']:
            at = self.season['start'] + w['offset'] * 86400 if w['offset'] is not None else None
            tasks = [dict(uid=t['task']['guid'], task=rich(t['task']['zh']), amount=t['amount'],
                          clue=rich(t['clue']['zh']), rewards=self.grants(t)) for t in w['tasks']]
            weeks.append(dict(week=w['week'], uid=w['uid'], start=at, hvt=w['hvt'], title=plain(w['name']['zh']),
                              ordered=w['ordered'], intel=rich(w['intel']['zh']), tasks=tasks, rewards=self.grants(w),
                              recording=radio(w['comms'], manifest, self.refs)))
        return dict(target=plain(data['target']['zh']), level=self.rewards['level'], weeks=weeks,
                    extra=[radio(c, manifest, self.refs) for c in data.get('extra', [])])


def section_data(refs, source, season, tabs, voices):
    data = SectionData(refs, season, source)
    if 'journey' not in season:
        return {tabs['pass'] + '-data': data.season_pass()}
    sections = {'modifiers': data.modifiers(), 'journey': data.journey(), 'pass': data.season_pass(),
                'manhunt': data.manhunt(voices)}
    return {tabs[k] + '-data': v for k, v in sections.items()}
