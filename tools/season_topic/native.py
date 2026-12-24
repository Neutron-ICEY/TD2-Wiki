"""Scoped readers for season and event candidate review. Never used by publication."""
import re
from datetime import datetime, timezone
from functools import cached_property

from tools.equipment.native import Native
from tools.equipment.native_tree import child, parse, prop, reference, walk

JUICE = 'hunter/game system data/juice/'
ACTIVE = 'scheduling/activegameschedules.juice'
WRAPPERS = 'scheduling/season_wrapper_schedule.mgameschedule'
ANNOUNCEMENTS = 'seasonwrapper/seasonwrapperannouncements.juice'
GENERIC = 'seasonwrapper/seasonwrappergenericevents.juice'
GLOBAL = 'globalevents/globalevents.juice'
PROJECTS = 'projects/projects.juice'
UID = re.compile(r'[A-F0-9]{32}')


def one(rows, subject):
    values = list(rows)
    if len(values) != 1:
        raise ValueError(f'Expected one {subject}, found {len(values)}')
    return values[0]


def valid_uid(value):
    if not UID.fullmatch(value or '') or value == '0' * 32:
        raise ValueError('Missing native identity: ' + str(value))
    return value


def uid(node):
    match = re.search(r'<\s*uid=([a-fA-F0-9]{32})\s*>', node['header'])
    return valid_uid(match[1].upper() if match else None)


def name(node):
    return node['header'].split(' <')[0].split(' ', 1)[-1].strip('"')


def kind(node):
    return node['header'].split()[0]


def children(node, key):
    return (child(node, key) or {}).get('children', [])


def link(node, key):
    ref = reference(prop(node, key))
    valid_uid(ref['uid'])
    return ref


def references(node, key, *, nullable=False):
    values = [text.split()[-1] for text, _ in (child(node, key) or {}).get('properties', [])]
    return [None if nullable and v == 'NULLREFERENCE' else valid_uid(v) for v in values]


def interval(period):
    # The game interval includes its final second. All saved times are exclusive at finish.
    first, last = prop(period, 'myActiveTime').strip('"').split(' to ')
    def seconds(value):
        return int(datetime.strptime(value, '%Y-%m-%d %H:%M:%S').replace(tzinfo=timezone.utc).timestamp())
    return seconds(first), seconds(last) + 1


def sprite_ref(value):
    sheet = re.search(r'([^/"]+)\.spritesheet', value or '')
    sprite = re.search(r'mySpriteId = (-?\d+)', value or '')
    if not sheet or not sprite:
        raise ValueError('Invalid calendar sprite reference: ' + str(value))
    return {'sheet': sheet[1], 'id': int(sprite[1])}


def media(node, texture, icon):
    art, badge = prop(node, texture, '').strip('"'), prop(node, icon, '').strip('"')
    return {'texture': art or None, 'sprite': sprite_ref(badge) if badge else None}


class Export:
    def __init__(self, raw):
        self.native = Native(raw)
        self.documents = {}
        self.paths = set()

    def read(self, path):
        self.paths.add(path)
        return self.native.file(path).read_text('utf-8-sig')

    def doc(self, path):
        if path not in self.documents:
            self.documents[path] = parse(self.read(JUICE + path))
        return self.documents[path]

    def record(self, path, identity, entity=None):
        valid_uid(identity)
        rows = (n for n in walk(self.doc(path)) if 'uid=' + identity in n['header']
                and (entity is None or kind(n) == entity))
        return one(rows, path + ' / ' + identity)

    def follow(self, folder, ref, extension):
        path = folder + '/' + ref['name'].strip('"').lower() + extension
        row = self.record(path, ref['uid'])
        if name(row).casefold() != ref['name'].strip('"').casefold():
            raise ValueError('Reference label and UID disagree: ' + path)
        return path, row

    def bonus(self, ref):
        # The wrapper includes both hunter and rogue files, sometimes a v2 with a similar name.
        suffix = '/' + ref['name'].casefold() + '.mbonusrewardevent'
        paths = [s.split('"')[1] for s, _ in self.doc(GENERIC)['properties']
                 if s.startswith('include "') and s.split('"')[1].casefold().endswith(suffix)]
        path = one(set(paths), 'bonus include ' + suffix)
        row = one((n for n in parse(self.read(path))['children'] if uid(n) == ref['uid']), ref['uid'])
        if name(row).casefold() != ref['name'].casefold():
            raise ValueError('Bonus UID mismatch')
        return path, row

    def text(self, guid, language='zh'):
        package = {'en': 'english', 'zh': 'simplifiedchinese'}[language]
        self.paths.add(f'hunter/localization/packages/{package}/menus.locpack')
        value = self.native.localization(language).get(valid_uid(guid))
        if not value or not value.strip():
            raise ValueError('Unresolved localization: ' + guid)
        return value.strip()

    def localized(self, node, field, *, english=False):
        value = prop(node, field, '')
        match = re.search(r'guid = #([A-F0-9]{32})', value)
        if not match or 'enabled = false' in value:
            raise ValueError('Unavailable binding: ' + node['header'] + ' / ' + field)
        result = {'guid': match[1], 'zh': self.text(match[1])}
        if english:
            result['en'] = self.text(match[1], 'en')
        return result

    @cached_property
    def slots(self):
        active = one(self.doc(ACTIVE)['children'], ACTIVE)
        rows = {}
        for slot in active['children']:
            if prop(slot, 'myIsEnabled', 'TRUE') != 'TRUE' or not prop(slot, 'mySchedule'):
                continue
            if slot['header'] in rows:
                raise ValueError('Duplicate active schedule slot: ' + slot['header'])
            rows[slot['header']] = link(slot, 'mySchedule')
        return rows

    @cached_property
    def enabled(self):
        return {entry['uid'] for entry in self.slots.values()}

    def periods(self):
        ref = self.slots.get('mySeasonWrapperSchedule')
        if not ref or 'scheduling/' + ref['name'] + '.mgameschedule' != WRAPPERS:
            raise ValueError('Missing or changed active season calendar')
        schedule = self.record(WRAPPERS, ref['uid'], 'GameSchedule')
        for period in children(schedule, 'myManualEntries'):
            for entry in children(period, 'myEntries'):
                if kind(entry) == 'GameScheduleEntrySeasonWrapper':
                    yield period, link(entry, 'mySeasonWrapper')

    @cached_property
    def challenge_groups(self):
        result = {}
        for path in sorted(self.native.file(JUICE + 'globalevents/challenges').glob('*.juice')):
            for node in self.doc('globalevents/challenges/' + path.name)['children']:
                if kind(node) == 'GlobalEventChallenges':
                    if name(node) in result:
                        raise ValueError('Duplicate challenge group: ' + name(node))
                    result[name(node)] = [valid_uid(t.split()[-1]) for t, _ in node['properties']]
        return result

    def global_rules(self, event):
        key = 'myBattlePassChallengeUIDList'
        binding = prop(event, key)
        if binding:
            label, = re.findall(r'"([^"]+)"', binding)
            challenges = self.challenge_groups[label]
        else:
            challenges = references(event, key)
        rewards = references(event, 'myBattlePassRewardUIDList')
        if not challenges or len(challenges) != len(set(challenges)) or not rewards:
            raise ValueError('Missing or ambiguous global event rules: ' + name(event))
        return {'challenges': challenges, 'rewards': rewards,
                'alternate_rewards': references(event, 'myAlternateBattlePassRewardUIDList', nullable=True)}
