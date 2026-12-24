"""Focused read-only probes of the installed game export, separate from offline discovery."""
from collections import Counter
import csv
from copy import deepcopy
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
import re
import unittest

from tools import recordings
from tools.equipment.native_tree import prop, tags, walk
from tools.identity import ROOT, raw_json, registry
from tools.season_topic import artwork, calendar, details, polar_light, projects, rewards
from tools.skills.media import Media
from tools.season_topic.native import Export, GLOBAL, JUICE, children, interval, kind, link, name, one, uid
from tools.season_topic.snapshots import admission, check_catalog, load, rule_id


def instant(date):
    return int(datetime.fromisoformat(date + 'T08:00:00Z').timestamp())


class NativeSeasonTests(unittest.TestCase):
    def test_verified_alternate_season_title(self):
        row = raw_json(ROOT / 'data/events/presentation.json')['season_names']['y6s3']
        wrapper = (self.raw / JUICE / 'seasonwrapper/seasonwrapper_y6s3.mseasonwrapper').read_text('utf-8')
        self.assertIn(row['uid'], wrapper)
        self.assertRegex(wrapper, r'myShortDescription[^\n]*' + row['guid'])
        for source, label in ((row['source'], row['name']), ('simplifiedchinese/menus.locpack', row['original'])):
            file = self.raw / 'hunter/localization/packages' / source
            with file.open(encoding='utf-8-sig', newline='') as handle:
                self.assertEqual(next(line[2] for line in csv.reader(handle) if line and line[0] == row['guid']), label)

    @classmethod
    def setUpClass(cls):
        cls.raw = ROOT / 'resources/game/current/raw_files'
        cls.saved = load(ROOT)
        cls.policy = admission(ROOT)
        cls.export = Export(cls.raw)
        # At launch none of the two reviewed wrappers have retired. Re-derive both.
        cls.facts, cls.unmatched = calendar.extract(cls.export, cls.policy, cls.saved, instant('2026-08-27'))
        cls.data = cls.facts['details']['y8s4-polar-light']

    def test_native_calendar_matches_reviewed_launch_and_live_selection(self):
        check_catalog(self.facts, self.policy)
        self.assertEqual(self.unmatched, [])
        self.assertEqual(self.facts, self.saved)
        self.assertEqual(Counter(s for r in self.facts['occurrences'].values() for s in r['seasons']),
                         {'y8s3': 22, 'y8s4': 18})
        for key, season in self.facts['seasons'].items():
            self.assertIn(season['schedule_uid'], self.export.enabled)
            self.assertEqual(season['wrapper'], 'seasonwrapper/seasonwrapper_' + key + '.mseasonwrapper')
        self.assertNotIn('journey', self.facts['seasons']['y8s3'])
        for entry in self.facts['occurrences'].values():
            self.assertIn(entry.get('schedule_uid', entry['entry_uid']), self.export.enabled)
        changed = deepcopy(self.saved)
        opening = next(r for r in changed['occurrences'].values() if r['definition'] == 'polar-light')
        opening['finish'] += 1
        # New evidence is a candidate only, including a changed period for a known UID.
        live, issues = calendar.extract(self.export, self.policy, changed, instant('2026-12-21'))
        self.assertEqual(issues, [{'uid': opening['entry_uid'], 'status': 'pending', 'role': 'occurrence'}])
        self.assertEqual(live['occurrences'][opening['id']]['status'], 'pending')
        self.assertEqual(opening['finish'], instant('2027-01-07') + 1)
        self.assertEqual(load(ROOT), self.saved)

    def test_stages_journey_and_two_tier_sets_do_not_leak(self):
        season = self.facts['seasons']['y8s4']
        self.assertEqual(season['uid'], '6F51AEE26AB4D887000398D8E209231F')
        primary = season['pass']
        linked, = [r['event_pass'] for r in self.facts['rules'].values() if r['definition'] == 'directive-51']
        self.assertEqual(primary['path'], linked['path'])
        for table, identity, free, vip in ((primary, 'E03CE5EA6AD88FF40003EFFE8CE22DB0', 40, 60),
                                            (linked, 'E03CE5EA6B00696A000382DE2B12DEEA', 8, 12)):
            self.assertEqual(table['uid'], identity)
            normal, premium = (table['tracks'][k] for k in ('Normal', 'VIP'))
            self.assertEqual((len(normal), len(premium)), (free, vip))
            self.assertFalse(normal.keys() & premium.keys())
            self.assertEqual(set(map(int, normal.keys() | premium.keys())), set(range(1, free + vip + 1)))
        journey = season['journey']
        self.assertEqual(journey['scout_uid'], '9327A0E16ABD0452002F9A59B4C010E5')
        self.assertEqual([p['required'] for p in journey['projects']], [6] * 7)
        self.assertEqual(sum(len(p['objectives']) for p in journey['projects']), 54)
        self.assertEqual(len({p['uid'] for p in journey['projects']}), 7)
        self.assertTrue(all(p['uid'].startswith('9327A0E16ABE1224') for p in journey['projects']))
        stages = season['modifier_stages']
        self.assertEqual(sorted(s['value'] for s in stages.values()), [1, 2, 3, 4, 5])
        for identity, stage in stages.items():
            self.assertEqual(stage['attribute'], '04B83DF56ABFA60300038A8AF257CE64')
            self.assertEqual(self.policy[identity]['status'], 'excluded')
            self.assertNotIn(identity, {r['uid'] for r in self.facts['occurrences'].values()})
            self.assertNotIn(stage['uid'], {r['group_uid'] for r in self.data['milestones']})

    def test_native_sections_and_original_art_are_reproducible(self):
        source = self.facts['sections']['y8s4']
        self.assertEqual(self.saved['sections']['y8s4'], source)
        for path in [JUICE + source['modifiers']['path'], source['modifiers']['dictionary'],
                     source['modifiers']['core']['script'], source['journey']['ui'],
                     JUICE + source['manhunt']['path'], JUICE + source['manhunt']['projects'],
                     'hunter/localization/packages/simplifiedchinese/subtitles.locpack',
                     'hunter/localization/packages/english/subtitles.locpack',
                     *(w['comms']['sequence'] for w in source['manhunt']['weeks'])]:
            self.assertIn(path, self.export.paths, path)
        mapping = raw_json(ROOT / 'data/equipment/native-map.json')
        self.assertEqual(details.equipment_links(source['rewards']['items'], mapping),
                         source['observations']['equipment'])
        routes = raw_json(ROOT / 'data/events/presentation.json')
        entries = {r['id']: r for r in registry(ROOT)}
        media = Media(ROOT)
        for mod in source['modifiers']['entries']:
            asset = entries[routes['modifiers'][mod['uid']]]
            image, identity = artwork.modifier_icon(media, mod['icon'])
            self.assertEqual(identity, asset['native_sprite'])
            self.assertEqual(image, (ROOT / asset['source']).read_bytes(), asset['title'])
        config = routes['pass_art']['y8s4']
        asset = entries[config['asset']]
        image, identity = artwork.pass_sheet(ROOT, source, config['inventory_icons'], asset['native_pass']['columns'])
        self.assertEqual(identity, asset['native_pass'])
        self.assertEqual(image, (ROOT / asset['source']).read_bytes(), asset['title'])

    def test_anniversary_event_pass_and_shared_grants(self):
        archive = self.saved['supplements']['10yearanniversary']
        season, source = archive['identity'], archive['source']
        schedule = one(self.export.doc(season['schedule'])['children'], 'season schedule')
        self.assertIn(uid(schedule), self.export.enabled)
        period = one((n for n in walk(schedule) if season['period_uid'] in n['header']), 'anniversary')
        self.assertEqual(interval(period), (season['start'], season['finish']))
        self.assertEqual(link(one(children(period, 'myEntries'), 'wrapper'), 'mySeasonWrapper')['uid'], season['uid'])
        wrapper = self.export.record(season['wrapper'], season['uid'], 'SeasonWrapper')
        self.assertEqual('TenYear_Anniversary_EventPass', prop(wrapper, 'myEntitlementRequirement'))
        self.assertTrue(prop(wrapper, 'myTieredRewardSet').endswith('NULLREFERENCE'))
        bound = season['pass']
        self.assertIn('include "' + JUICE + bound['path'] + '"', self.export.read(JUICE + season['wrapper']))
        tier_set = self.export.record(bound['path'], bound['uid'], 'TieredRewardSet')
        self.assertEqual('tieredrewardset_10YA_eventpass', name(tier_set))
        self.assertEqual(calendar.reward_set(tier_set)['tracks'], bound['tracks'])
        grants = rewards.Rewards(self.export)
        self.assertEqual(rewards.season_pass(self.export, bound, grants), source['tiers'])
        self.assertEqual({bound['path'], bound['shared']}, {t['path'] for t in source['tiers']})
        self.assertEqual(grants.resolve(), source['rewards'])
        items = source['rewards']['items']
        self.assertEqual(details.equipment_links(items, raw_json(ROOT / 'data/equipment/native-map.json')),
                         source['observations']['equipment'])
        entries = {r['id']: r for r in registry(ROOT)}
        sheet = entries['ui-pass-10yearanniversary-rewards']
        image, metadata = artwork.pass_sheet(ROOT, source, {}, sheet['native_pass']['columns'])
        self.assertEqual(sheet['native_pass'], metadata)
        self.assertEqual((ROOT / sheet['source']).read_bytes(), image)
        art = self.saved['supplements']['art']['sheets']['anniversary']
        apparel = entries[art['file']]
        self.assertEqual((ROOT / apparel['source']).read_bytes(),
                         artwork.apparel_sheet(ROOT, [items[k] for k in apparel['items']], art['columns']))

    def test_historical_playlists_and_bilingual_timeline_sources(self):
        missing = {'4BA0741CE0020E332CD559A499068D85', '43B563B6C5FC8A4C0D3E8A9286D8499E'}
        pairs = []
        for record in self.saved['supplements'].values():
            if 'identity' not in record:
                continue
            if record['identity']['id'] == '10yearanniversary':
                self.assertNotIn('manhunt', record['source'])
                continue
            hunt = record['source']['manhunt']
            audit = projects.other_comms(self.export, record['identity'], hunt['weeks'],
                                         [item['path'] for item in hunt['extra']])
            pairs.extend(zip(audit.pop('extra'), hunt['extra'], strict=True))
            self.assertEqual(audit, {k: hunt[k] for k in audit})
            for week in hunt['weeks']:
                clip = week['comms']
                native = self.export.record(clip['path'], clip['uid'], 'Collectible')
                pairs.append((projects.dialogue(self.export, clip['path'], native, hunt['subset']), clip))
        self.assertEqual(len(pairs), 90 + 32)
        clips = [c for c, _ in pairs]
        recordings.resolve(self.export.read, clips, missing=missing)
        self.assertEqual({v['guid'] for c in clips for v in c['events'] if not v['subtitles']}, missing)
        for actual, expected in pairs:
            self.assertEqual(actual, expected, expected['sequence'])

    def test_global_reward_achievements_match_reviewed_groups(self):
        folder = 'achievement/globalevents_achievements'
        rows, names = {}, {}
        for path in sorted((self.raw / JUICE / folder).glob('*.juice')):
            for node in walk(self.export.doc(folder + '/' + path.name)):
                if kind(node) == 'Achievement' and '= ' not in node['header'] and 'uid=' in node['header']:
                    rows[uid(node)] = node
                    names.setdefault(name(node), []).append(node)
        grants = self.saved['supplements']['handbook']['grants']
        self.assertEqual(set(grants['achievements'].values()), set(grants['groups']))
        for achievement, expected in grants['achievements'].items():
            row = rows[achievement]
            if not any('myReward' in prop[0] for prop in row['properties']):
                parent = re.search(r'> : "([^"]*)"$', row['header'].strip())[1]
                row = one(names[parent], parent)
            path, group = self.export.follow('rewards', link(row, 'myReward'), '.mreward')
            self.assertEqual((path, uid(group)), (grants['groups'][expected]['path'], expected))

    def test_global_rules_preserve_fifth_reward_differences(self):
        records = {name(n): n for n in self.export.doc(GLOBAL)['children']}
        for title, fifth in [('Ambush', ['843210E16A4BABD400037927455AB15E', '843210E169738F2200037398563CA167']),
                             ('Assault', ['843210E16A4BACBF00037931EB38A84E', '843210E1697A6A95000373F71DEC814A'])]:
            variants = [records[f'Global Event {title} {i}'] for i in (1, 2)]
            self.assertEqual([self.policy[uid(n)]['id'] for n in variants], [title.lower()] * 2)
            self.assertEqual([self.policy[uid(n)]['status'] for n in variants], ['approved', 'pending'])
            a, b = [self.export.global_rules(n) for n in variants]
            self.assertEqual(a['challenges'], b['challenges'])
            self.assertEqual(len(a['challenges']), 24)
            self.assertEqual([a['rewards'][4], b['rewards'][4]], fifth)
            self.assertNotEqual(rule_id(dict(a, definition=title)), rule_id(dict(b, definition=title)))

    def test_ordered_pool_and_event_identity(self):
        rule, = [r for r in self.facts['rules'].values() if r['category'] == 'project']
        self.assertEqual(rule['uid'], '373FA64D6B070C06000386EC2BC2A9A8')
        self.assertEqual(len({r['uid'] for r in rule['steps']}), 5)
        self.assertEqual(rule['name']['zh'], '圣诞计划')
        period, = [r for r in self.facts['occurrences'].values() if r['uid'] == rule['uid']]
        self.assertEqual(period['period_key'], 'WinterPool')
        self.assertEqual((period['start'], period['finish']), (instant('2026-12-24'), instant('2027-01-07')))

    def test_polar_item_membership_and_prior_year_items(self):
        box = self.data['caches']['apparel']
        tag = 'Winter_Event_y8s4_apparel_gear_cache_01'
        self.assertEqual(box['tag'], tag)
        self.assertEqual(box['loot_path'], 'loot/loottables/ltdrp_sealed_cache_winter_event_y8s4_apparel_version.mloottable')
        pool = self.data['collection']
        self.assertEqual(len({r['uid'] for r in pool}), 42)
        self.assertEqual(Counter(r['type'] for r in pool), {'ArmorItem': 32, 'GearSkinItem': 5, 'WeaponSkinItem': 5})
        self.assertEqual([sum(key in r['path'] for r in pool) for key in ('y8s3', 'y8s4')], [8, 34])
        for record in pool:
            actual = self.export.record(record['path'], record['uid'], record['type'])
            self.assertIn(tag, tags(actual, 'myTags'))
            self.assertEqual(record['name'], self.export.localized(actual, 'myUIName', english=True))

    def test_ui_currency_loot_and_milestone_grant_bindings(self):
        earned, store, vault = [self.data['keys'][k] for k in ('earned', 'apparel', 'vault')]
        self.assertEqual([r['currency_type'] for r in (earned, store, vault)],
                         ['Resource', 'Monetization', 'Consumable'])
        self.assertEqual(len({r['uid'] for r in (earned, store, vault)}), 3)
        self.assertEqual(earned['uid'], 'E03CE5EA6AFB06DF000382B9620FB48F')
        self.assertEqual(earned['conversion'], 1)
        self.assertEqual(earned['condition'], 'Event.IsChristmas')
        self.assertTrue(set(self.data['observations']['key_bosses']).issubset(earned['sources']))
        self.assertEqual((vault['bounty']['zh'], vault['quantity']), ('冰冷现金', 4))
        self.assertIn('online_apparel', store['cache_path'])
        self.assertEqual({c['currency_uid'] for c in self.data['caches'].values()}, {earned['uid']})
        personal = self.data['milestones']
        self.assertEqual(Counter(m['grant'] for m in personal), {'RewardItem': 8, 'RewardLoot': 2})
        self.assertEqual(len({m['group_uid'] for m in personal}), 10)
        for m in personal:
            self.assertEqual((m['quantity'], m['currency_uid']), (1, earned['uid']))
            record = self.export.record(m['group_path'], m['grant_uid'], m['grant'])
            if m['grant'] == 'RewardItem':
                self.assertEqual(prop(record, 'myItemTypeFile').strip('"').lower(), JUICE + m['item']['path'])
            else:
                target = self.export.record(m['item']['path'], m['item']['uid'])
                self.assertIn(m['tag'], tags(target, 'myTags'))
        self.assertEqual([r['uid'] for r in self.data['core']], [
            'A7101D1D6B083C61000387056F7F1873', 'E03CE5EA6B09840C0003DABA1D4ED4FB',
            'A7101D1D6B09808200058757CA038C27', 'A7101D1D6B0988200005875A65A75375'])
        for row in self.data['core']:
            for identity in row['sources']:
                boss = self.data['bosses'][identity]
                self.assertIn(row['tag'], self.export.read(JUICE + boss['loot_path']))
        self.assertEqual([c['name']['en'] for c in self.data['challenges']],
                         ['Spirit of Giving', 'Season of Sharing', 'A Gift for All'])

    def test_frozen_polar_does_not_touch_changed_or_missing_inputs_mid_season(self):
        # All accesses except the copied community document are read-only. Do not replace real inputs.
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / polar_light.COMMUNITY
            path.parent.mkdir(parents=True)
            path.write_text(self.export.read(JUICE + polar_light.COMMUNITY).replace('myThreshold 200', 'myThreshold 250'), 'utf8')
            self.assertIn('myThreshold 250', path.read_text('utf8'))

            class Fixture(Export):
                def read(self, source):
                    if source == JUICE + polar_light.COMMUNITY:
                        self.paths.add(source)
                        return path.read_text('utf8')
                    return super().read(source)

            # Prove the override is real while the event is still open. Only the candidate changes.
            before = Fixture(self.raw)
            revised, issues = calendar.extract(before, self.policy, self.saved, instant('2027-01-07') - 1)
            key = 'y8s4-polar-light'
            self.assertIn(JUICE + polar_light.COMMUNITY, before.paths)
            self.assertEqual(revised['details'][key]['milestones'][-1]['threshold'], 250)
            self.assertEqual(self.saved['details'][key]['milestones'][-1]['threshold'], 200)
            self.assertEqual([item['role'] for item in issues], ['occurrence'])
            for when in (instant('2027-01-07'), instant('2027-01-07') + 1):
                export = Fixture(self.raw)
                result, pending = calendar.extract(export, self.policy, self.saved, when)
                self.assertEqual((result, pending), (self.saved, []))
                self.assertNotIn(JUICE + polar_light.COMMUNITY, export.paths)
                self.assertNotIn(polar_light.PRIMER, export.paths)
                if path.exists():
                    path.unlink()
