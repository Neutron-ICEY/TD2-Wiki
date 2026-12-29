"""Cross-season contracts for the sealed library and the event rule handbooks."""
from copy import deepcopy
import unittest

from tools.identity import ROOT, registry
from tools.season_topic.library import event_handbook, updates, validate_archive
from tools.season_topic.projection import EVENTS, projections
from tools.season_topic.snapshots import load


class SeasonLibraryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data, cls.refs = projections(ROOT, registry(ROOT))
        cls.facts = load(ROOT)
        cls.saved = cls.facts['supplements']

    def test_season_display_name_does_not_mutate_the_archived_simplified_chinese(self):
        original = self.saved['y6s3']['identity']
        self.assertEqual(original['name'], 'Burden of Truth')
        season = next(s for s in self.data['season-catalog'] if s['id'] == 'y6s3')
        self.assertEqual(season['name'], '沉重真相')
        for page in season['tabs'].values():
            self.assertTrue(self.refs.by_id[page]['title'].startswith('赛季/Y6S3 沉重真相'))
        self.assertNotIn(original['name'], str(self.data['season-y6s3-pass-data']))
        self.assertIn(original['name'], str(self.saved['y6s3']['source']['tiers']))

    def test_rotation_index_links_and_sealed_promotion(self):
        def rows(data):
            return {r['definition']: r for g in data['groups'] for r in g['events']}

        sealed = rows(self.saved['handbook']['rotation'])
        book = rows(self.data['rotation-event-index'])
        self.assertIn('现已登场', sealed['kenly']['description'][0])
        self.assertEqual(book['kenly']['description'], sealed['kenly']['description'][1:])
        self.assertTrue(sealed['gear-set-surge']['yields'][0]['missing'])
        for key, anchor in [('gear-set-surge', 'td2-index-gear_sets'), ('brand-surge', 'td2-index-brands')]:
            self.assertEqual(book[key]['index']['target'], 'equipment-index')
            self.assertEqual(book[key]['index']['anchor'], anchor)
            self.assertNotIn('missing', book[key]['yields'][0])
            for field in ('rate', 'whole'):
                self.assertEqual(book[key]['yields'][0][field], sealed[key]['yields'][0][field])

    def test_rotation_materials_link_to_resource_cards_while_the_archive_stays_sealed(self):
        from tools.equipment.lua import LuaBoundary
        from tools.equipment.wikitext import WikiSubset
        markup = LuaBoundary(WikiSubset(ROOT)).invoke('TD2赛季活动', 'rotation', {'时刻': '1797811200'})
        linked = [mat for group in self.saved['handbook']['rotation']['groups']
                  for event in group['events'] for increase in event.get('yields') or []
                  for mat in increase['items'] or [] if mat['target']]
        self.assertEqual(len(linked), 11)
        for mat in linked:
            self.assertTrue(mat['target'].startswith('reader-material-page-'))
            self.assertIn('[[游戏资料/资源#material-' + mat['uid'].lower() + '|' + mat['name'] + ']]', markup)
        self.assertNotIn('[[材料-', markup)
        self.assertNotIn('[[材料/', markup)

    def test_announcements_use_registered_gear_and_leave_native_dates_unchanged(self):
        data = {s['id']: s for s in self.data['season-catalog']}
        historical = {s['id']: s for s in self.saved['catalog']}
        self.assertEqual(set(data), set(self.saved['updates']))
        self.assertEqual((1, '发售与章节更新'), (data['launch']['year'], data['launch']['name']))
        self.assertNotIn('scheduled', data['launch'])
        self.assertEqual(historical['y2s1']['start'], 1574755200)
        self.assertEqual(historical['y2s2']['start'], 1592294400)
        self.assertEqual(data['y2s1']['start'], 1583827200)
        self.assertEqual(data['y2s1']['finish'], data['y2s2']['start'])
        self.assertEqual(data['y2s2']['start'], 1592899200)
        self.assertEqual(data['y2s2']['finish'], historical['y2s2']['finish'])
        self.assertEqual(data['y3s8']['updates']['notices'], [])
        notices = [item for row in data.values() for item in row['updates']['notices']]
        self.assertEqual(len(notices), 76)
        self.assertEqual(len({n['url'] for n in notices}), 76)
        self.assertEqual(sum(bool(n.get('patch')) for n in notices), 42)
        items = [item for row in data.values() for group in row['updates']['gear'] for item in group['items']]
        self.assertEqual(len(items), 88)
        for item in items:
            self.assertIn(item['page'], self.refs.pages)
            self.assertEqual(self.refs.by_id[item['page']]['kind'], 'pages')
        for bad in ('https://www.ubisoft.com.evil.test/news', 'https://steamcommunity.com/games/2221490/announcements/detail/12]'):
            source = deepcopy(self.saved['updates']['launch'])
            source['notices'][0]['url'] = bad
            with self.assertRaisesRegex(ValueError, 'Invalid or duplicate announcement'):
                updates(self.refs, {}, {'launch': source})
        source = deepcopy(self.saved['updates']['launch'])
        source['gear']['exotic'][0]['page'] = 'season-current'
        with self.assertRaisesRegex(ValueError, 'Wrong internal page identity'):
            updates(self.refs, {}, {'launch': source})

    def test_only_documented_seasons_have_tabs(self):
        # Stages, objectives, modifiers, scouts, other recordings and playable recordings.
        expected = {
            'y6s2': (7, 56, 20, 16, 4, 20),
            'y6s3': (7, 56, 17, 11, 3, 14),
            'y7s1': (7, 56, 20, 12, 2, 14),
            'y7s2': (8, 62, 19, 10, 9, 19),
            'y7s3': (8, 63, 25, 12, 2, 14),
            'y8s1': (8, 64, 41, 9, 2, 11),
            'y8s2': (7, 54, 16, 9, 5, 14),
            'y8s3': (8, 63, 27, 11, 5, 15),
            'y8s4': (7, 54, 19, 13, 0, 10),
        }
        catalog = self.data['season-catalog']
        self.assertEqual(26, len(catalog))
        self.assertEqual(set(expected) | {'10yearanniversary'}, {s['id'] for s in catalog if s.get('target')})
        for s in catalog:
            if not s.get('target'):
                self.assertNotIn('tabs', s)
                continue
            with self.subTest(season=s['id']):
                page = 'season-' + s['id']
                self.assertEqual(page, s['target'])
                self.assertEqual(page, s['tabs']['overview'])
                self.assertEqual(s['id'] in ('y8s3', 'y8s4'), 'calendar' in s['tabs'])
                for slot, target in s['tabs'].items():
                    if slot != 'overview':
                        self.assertEqual(page + '-' + slot, target)
                if s['id'] == '10yearanniversary':
                    self.assertEqual({'overview': page, 'pass': page + '-pass'}, s['tabs'])
                    self.assertEqual([page + '-pass-data'], [k for k in self.data if k.startswith(page + '-')])
                    continue
                journey = self.data[page + '-journey-data']['stages']
                mods = self.data[page + '-modifiers-data']['groups']
                hunt = self.data[page + '-manhunt-data']
                clips = [w['recording'] for w in hunt['weeks']] + hunt['extra']
                self.assertEqual(expected[s['id']], (
                    len(journey), sum(len(stage['tasks']) for stage in journey),
                    sum(len(group['items']) for group in mods), len(hunt['weeks']),
                    len(hunt['extra']), sum('file' in c for c in clips)))
                levels = self.data[page + '-pass-data']['levels']
                self.assertEqual(list(range(1, 101)), [level['level'] for level in levels])
                self.assertEqual(40 if s['year'] == 8 else 27, sum(t['track'] == 'free' for t in levels))

    def test_anniversary_pass_matches_the_archived_tracks_and_each_outfit(self):
        key = '10yearanniversary'
        catalog = self.data['season-catalog']
        at = next(i for i, row in enumerate(catalog) if row['id'] == key)
        self.assertEqual(['y7s3', key, 'y8s1'], [s['id'] for s in catalog[at-1:at+2]])
        row = catalog[at]
        self.assertEqual((7, 1772524800, 1775116800, 50), (row['year'], row['start'], row['finish'], row['passLevels']))
        self.assertEqual('TD2-UI-TenYearAnniversary-Season-Icon.png', row['icon'])
        self.assertEqual('TD2-UI-TenYearAnniversary-Season-Background.jpg', row['banner'])
        levels = self.data[row['tabs']['pass'] + '-data']['levels']
        self.assertEqual(list(range(1, 51)), [t['level'] for t in levels])
        archive = self.saved[key]
        tracks = archive['identity']['pass']['tracks']
        for src, name, count in [('Normal', 'free', 23), ('VIP', 'premium', 27)]:
            self.assertEqual(count, len(tracks[src]))
            self.assertEqual(sorted(map(int, tracks[src])), [t['level'] for t in levels if t['track'] == name])
        self.assertEqual(set(range(24)), {t['cell'] for t in levels})
        outfits = {t['level']: [r['uid'] for r in t['rewards']] for t in levels
                   if len(t['rewards']) > 1 and all(r['kind'] == '服装' for r in t['rewards'])}
        self.assertEqual({21: 3, 31: 3, 45: 4, 50: 3}, {n: len(r) for n, r in outfits.items()})
        art = self.saved['art']
        ids = self.refs.by_id[art['sheets']['anniversary']['file']]['items']
        self.assertEqual(ids, [k for group in outfits.values() for k in group])
        for i, uid in enumerate(ids):
            self.assertEqual({'cell': i, 'sheet': 'anniversary'}, art['items'][uid])
        for n in (41, 46):
            product, blueprint = levels[n-1]['rewards']
            self.assertEqual(product['uid'], blueprint['blueprint'])
        with self.assertRaisesRegex(ValueError, 'Unexpected event pass content'):
            validate_archive(archive['identity'], dict(archive['source'], journey={}))
        with self.assertRaisesRegex(ValueError, 'Wrong season pass track'):
            validate_archive(archive['identity'], dict(archive['source'], tiers=archive['source']['tiers'][:-1]))

    def test_unverified_announcement_never_leads_to_a_partial_page(self):
        entries = self.data[EVENTS]
        self.assertEqual(35, sum(bool(e.get('target')) for e in entries))
        directive, = [e for e in entries if e['definition'] == 'directive-51']
        self.assertIsNone(directive['target'])
        self.assertIsNone(directive['anchor'])
        for season, count in [('y8s3', 22), ('y8s4', 18)]:
            calendar = self.data['season-' + season + '-data']['calendar']
            self.assertEqual(count, len(calendar))
            self.assertEqual(sorted(e['start'] for e in calendar), [e['start'] for e in calendar])
            self.assertTrue(all(season in entry['seasons'] for entry in calendar))

    def test_named_weapons_link_to_the_exact_registered_model(self):
        redirects = []
        for key, payload in self.data.items():
            if not key.endswith('-pass-data'):
                continue
            for level in payload['levels']:
                for item in level['rewards']:
                    if item.get('kind') == '具名武器':
                        entry = self.refs.by_id['weapon-named-' + item['uid'].lower()]
                        destination = self.refs.by_id[item['target']]['title']
                        redirects.append(entry['source'])
                        self.assertEqual(f"#REDIRECT [[{destination}#{item['anchor']}]]",
                                         (ROOT / entry['source']).read_text('utf-8').strip())
        self.assertEqual(19, len(set(redirects)))

    def test_scout_gaps_and_missing_tracks_are_never_filled_from_another_season(self):
        self.assertIsNone(self.data['season-y6s3-manhunt-data']['weeks'][0]['start'])
        weeks = self.data['season-y8s3-manhunt-data']['weeks']
        self.assertEqual([10, 12], [w['week'] for w in weeks[-2:]])
        clips = [clip for k, hunt in self.data.items() if k.endswith('-manhunt-data')
                 for clip in [week['recording'] for week in hunt['weeks']] + hunt['extra']]
        self.assertEqual(135, len({c['uid'] for c in clips}))
        self.assertEqual({'快走吧', '骄傲与愧疚', '打开大门', '蛛丝马迹'},
                         {c['title'] for c in clips if 'file' not in c})
        self.assertEqual(set(self.saved['voices']['tracks']), {c['uid'] for c in clips if 'file' in c})
        self.assertEqual(131, len({c['file'] for c in clips if 'file' in c}))
        turns = [t for c in clips if c.get('file') for t in c['turns']]
        self.assertEqual(1338, len(turns))
        self.assertTrue(all(t['zh'] and t['en'] for t in turns))

    def test_historical_modifier_effects_and_level_tables(self):
        for season, stats, effects in (('y7s2', 30, 0), ('y8s3', 17, 0), ('y7s3', 0, 6),
                                       ('y8s1', 0, 12), ('y8s2', 0, 6)):
            groups = self.data[f'season-{season}-modifiers-data']['groups']
            mods = [item for group in groups for item in group['items']]
            rows = [row for item in mods for row in item.get('stats') or []]
            self.assertEqual(stats, len(rows))
            self.assertTrue(all(len(row['values']) == 5 for row in rows))
            self.assertEqual(effects, sum(len(item.get('effects') or []) for item in mods))
            if season == 'y7s2':
                self.assertEqual(['1500', '1600', '1700', '1800', '1900'], rows[0]['values'])

    def test_wrong_season_and_impossible_project_requirements(self):
        older = self.saved['y7s2']
        with self.assertRaisesRegex(ValueError, 'Wrong season references'):
            validate_archive(older['identity'], self.saved['y7s3']['source'])
        wrong = deepcopy(older['identity'])
        wrong['journey']['projects'][0]['required'] = 100
        with self.assertRaisesRegex(ValueError, 'Wrong season journey'):
            validate_archive(wrong, older['source'])

    def test_rotation_cache_uses_uid_bound_art_and_shared_exotic_quality(self):
        cache = '83ED36DA5E172BF1000353E05A97DA11'
        icon = self.refs.by_id['ui-exotic-cache']
        self.assertIn(cache, ' '.join(icon['naming']['evidence']))
        self.assertIn(icon['id'], self.refs.by_id['rotation-event-index']['asset_relationships'])
        grants = [row['reward'] for group in self.data['rotation-event-index']['groups']
                  for row in group['events'] if row.get('reward') and row['reward']['uid'] == cache]
        self.assertEqual(len(grants), 11)
        self.assertEqual({row['image'] for row in grants}, {icon['title'].split(':', 1)[1]})
        self.assertEqual(self.data['season-reward-look']['items'][cache]['quality'], 'Exotic')

    def test_event_challenges_and_rewards_follow_the_exact_run(self):
        self.assertEqual(10, len(self.data['global-event-index']['events']))
        self.assertEqual(25, sum(len(g['events']) for g in self.data['rotation-event-index']['groups']))
        goals = {'ambush': 72, 'golden-bullet': 56, 'guardians': 54, 'corrosive-shell': 70}
        for key, stars in goals.items():
            event = self.data[f'event-global-{key}-data']
            self.assertEqual([6] * 4, [len(day['tasks']) for day in event['days']])
            self.assertEqual(stars, sum(t['stars'] for day in event['days'] for t in day['tasks']))
            self.assertEqual(10, len(event['track']))
        winter = self.data['event-y8s4-polar-light-data']
        self.assertEqual([1, 3], [day['day'] for day in winter['project']['days'] if day['any']])
        self.assertEqual(4, len({item['uid'] for item in winter['core']}))
        book = deepcopy(self.saved['handbook'])
        self.assertEqual((47, 28), (len(book['grants']['achievements']), len(book['grants']['groups'])))
        run = book['occurrences']['event-global-ambush']
        run['days'].reverse()
        with self.assertRaisesRegex(ValueError, 'Global event occurrence'):
            event_handbook(self.refs, {}, self.facts['rules'], self.data[EVENTS], {'handbook': book})
        run['days'].reverse()
        run['track'][0]['item'] = next(t['item'] for t in run['track'] if t['item'] != run['track'][0]['item'])
        with self.assertRaisesRegex(ValueError, 'Global reward outside'):
            event_handbook(self.refs, {}, self.facts['rules'], self.data[EVENTS], {'handbook': book})
