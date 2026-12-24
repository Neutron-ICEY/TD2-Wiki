"""Sealed Y8S4 identities, Wiki links and gameplay facts. No game installation required."""
from collections import Counter
from copy import deepcopy
from hashlib import sha256
from math import ceil
import unittest

from reader_test_html import nodes
from test_season_topic import SECTIONS, render
from tools import recordings
from tools.equipment.lua import LuaBoundary
from tools.equipment.wikitext import WikiSubset
from tools.identity import ROOT, registry
from tools.season_topic import artwork, details
from tools.season_topic.projection import projections
from tools.season_topic.sections import label, rich
from tools.season_topic.snapshots import load


class SeasonDetailTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.facts = load(ROOT)
        cls.season = cls.facts['seasons']['y8s4']
        cls.source = cls.facts['sections']['y8s4']
        cls.audio = cls.facts['audio']['y8s4']
        cls.catalog, cls.refs = projections(ROOT, registry(ROOT))
        cls.views = {key.removeprefix('season-y8s4-').removesuffix('-data'): value
                     for key, value in cls.catalog.items() if key.startswith('season-y8s4-')}
        cls.runtime = LuaBoundary(WikiSubset(ROOT))

    def section(self, name, at=None, runtime=None):
        return (runtime or self.runtime).invoke('TD2赛季活动', 'page',
            {'赛季': 'Y8S4', '栏目': SECTIONS[name], '时刻': str(at or self.season['start'])})

    def test_overview_summary_and_chronological_calendar_are_separate(self):
        raw = self.season['summary']['zh']
        self.assertIn('赛季通行证收录了', raw)
        for key in ('overview', 'current'):
            text = render(self.runtime, key, self.season['start'])
            self.assertNotIn('赛季通行证收录了', text)
            self.assertFalse(nodes(text, 'td2-st-row'))
        self.assertNotIn('赛季通行证收录了', self.section('pass'))
        base = self.catalog['season-y8s4-data']
        self.assertEqual(base['stats'], dict(modifiers=19, stages=7, objectives=54, free=40, premium=60, weeks=13, tasks=39))
        rows = base['calendar']
        self.assertEqual(len(rows), 18)
        self.assertEqual(rows, sorted(rows, key=lambda r: (r['start'], r['finish'], r['id'])))
        self.assertEqual(len({r['id'] for r in rows}), 18)
        self.assertEqual([r['name'] for r in rows if not r['target']], ['51 号政令联动活动', '敬请关注！'])
        self.assertEqual([(r['name'], r.get('anchor')) for r in rows if r['target'] == 'event-y8s4-polar-light'],
                         [('极光', None), ('圣诞计划', 'project')])
        self.assertTrue(any(r['category'] == 'notice' and not r['target'] for r in rows))
        markup = self.section('calendar')
        entries = [n for css in ('td2-st-card', 'td2-st-entry') for n in nodes(markup, css) if 'id' in n.attrs]
        self.assertEqual([n.attrs['data-window'] for n in entries], [r['id'] for r in rows])
        self.assertEqual(len(entries), len(rows))
        self.assertTrue(all(n.attrs['data-state'] == n.attrs['data-show'] for n in entries))
        for key in ('journey', 'modifiers', 'pass', 'manhunt', 'calendar'):
            self.assertEqual(len(nodes(self.section(key), 'td2-st-tabs')), 1)

    def test_isac_levels_formulas_and_both_directions_of_unlocks(self):
        raw = self.source['modifiers']['entries']
        self.assertEqual(Counter(r['type'] for r in raw), dict(IsacCore=1, IsacMajor=3, IsacMinor=11, IsacEnemy=4))
        params = [p for m in raw for p in m['parameters']]
        self.assertEqual(len(params), 66)
        self.assertEqual(Counter(len(p['values']) for p in params), {1: 57, 5: 9})
        self.assertEqual(raw[2]['parameters'][13]['values'], ['6', '10', '15', '20', '25'])
        mods = self.views['modifiers']
        self.assertEqual([len(g['items']) for g in mods['groups']], [1, 3, 5, 6, 4])
        self.assertEqual(len([v for pair in mods['ranges'] for v in pair]), 10)
        flattened = {m['uid']: m for g in mods['groups'] for m in g['items']}
        self.assertEqual(len({m['image'] for m in flattened.values()}), 19)
        for identity, m in flattened.items():
            self.assertNotRegex(m['description'], r'[{}]|<color')
            asset = self.refs.by_id[self.refs.routes['modifiers'][identity]]
            self.assertEqual(asset['native_modifier'], identity)
        markup = self.section('modifiers')
        self.assertEqual(markup.count('data-levels='), 9)
        for quantity in ('14 ≈ 35.71', '17 ≈ 29.41', '15 ≈ 33.33', '13 ≈ 38.46'):
            self.assertIn('500 ÷ ' + quantity, markup)
        stages = self.views['journey']['stages']
        self.assertEqual([len(s['unlocks']) for s in stages], [2, 2, 3, 3, 2, 1, 0])
        unlocked = {item['uid']: n for n, s in enumerate(stages, 1) for item in s['unlocks']}
        self.assertEqual(unlocked, {k: m['stage'] for k, m in flattened.items() if m['stage']})
        journey = self.section('journey')
        for k, n in unlocked.items():
            self.assertIn('#modifier-' + k + '|', journey)
            self.assertIn(f'#journey-{n:02d}|', markup)
            self.assertIn('id="modifier-' + k + '"', markup)

    def test_journey_tracks_objective_requirements_and_base_grants(self):
        stages = self.views['journey']['stages']
        self.assertEqual([s['required'] for s in stages], [6] * 7)
        self.assertEqual([len(s['tasks']) for s in stages], [8] * 6 + [6])
        self.assertEqual({t['kind'] for s in stages for t in s['tasks']}, {'战斗', '活动', '装备', '进度', '开放世界'})
        self.assertEqual([t['amount'] for t in stages[1]['tasks']], [1, 15, 10, 10, 10, 10, 1, 6])
        self.assertEqual(sum(t['default'] for s in self.source['journey']['stages'] for t in s['tasks']), 8)
        self.assertEqual([r.get('amount') for r in stages[1]['rewards']], [120, 120, 60, 60, 60, None, None, 2200])
        self.assertEqual([r['name'] for r in stages[1]['rewards']].count('实战精通贮藏箱'), 2)
        for i, stage in enumerate(stages):
            self.assertEqual({r['xp']: r['amount'] for r in stage['rewards'] if 'xp' in r},
                             dict(SeasonXP=2200, XP=700000) if i >= 2 else dict(SeasonXP=2200))
            for t in stage['tasks']:
                self.assertEqual({r['xp']: r['amount'] for r in t['rewards'] if 'xp' in r},
                                 dict(SeasonXP=250, XP=150000) if i >= 2 else dict(SeasonXP=250))
        self.assertEqual([t['requires'] for t in stages[-1]['tasks']], [[n] for n in range(1, 7)])
        gear = [r for t in stages[-1]['tasks'] for r in t['rewards'] if r.get('target') == 'gear-set-d1']
        self.assertEqual(len({r['uid'] for r in gear}), 6)
        body = self.section('journey')
        goals = nodes(body, 'sd-goal')
        self.assertEqual(len(goals), 54)
        tasks = [task for stage in stages for task in stage['tasks']]
        for goal, task in zip(goals, tasks, strict=True):
            row, = goal.find_all('sd-objective')
            self.assertFalse(row.find_all('sd-objective-detail'))
            self.assertEqual(row.find_all('sd-amount')[0].text, f"{task['amount']:,}")
            self.assertEqual(row.attrs['id'], 'objective-' + task['uid'])
            condition, = row.find_all('sd-condition')
            self.assertIn(task['task'], condition.text)
            self.assertFalse(condition.find_all('sd-grant'))
            detail, = goal.find_all('sd-objective-detail')
            grants = detail.find_all('sd-grant')
            self.assertEqual([(g.attrs.get('data-grant'), g.attrs.get('data-xp')) for g in grants],
                             [(r.get('uid'), r.get('xp')) for r in task['rewards']])
            for grant, reward in zip(grants, task['rewards'], strict=True):
                self.assertIn(reward['name'], grant.text)
                if 'amount' in reward:
                    self.assertEqual(grant.find_all('sd-quantity')[0].text, f"{reward['amount']:,}")
        self.assertEqual([len(n.find_all('sd-rewards')) for n in nodes(body, 'sd-side')],
                         [1 + bool(s['unlocks']) for s in stages])
        self.assertNotIn('+15%', body)
        self.assertNotIn('2,530', body)

    def test_tier_links_are_derived_from_the_grants_and_not_from_the_caption(self):
        tiers = self.source['tiers']
        levels = self.views['pass']['levels']
        rewards = self.source['rewards']
        other, = [r['event_pass'] for r in self.facts['rules'].values() if r['definition'] == 'directive-51']
        self.assertEqual([len(other['tracks'][key]) for key in ('Normal', 'VIP')], [8, 12])
        self.assertEqual(self.source['pass_uid'], self.season['pass']['uid'])
        self.assertNotEqual(self.source['pass_uid'], other['uid'])
        self.assertEqual([(t['level'], t['track'], t['uid']) for t in tiers],
                         sorted((int(n), track, uid) for track, group in self.season['pass']['tracks'].items()
                                for n, uid in group.items()))
        # The two passes deliberately share a cache, not a level, a track or an entitlement.
        shared = other['tracks']['VIP']['10']
        self.assertEqual({t['uid'] for t in tiers} & {k for tr in other['tracks'].values() for k in tr.values()},
                         {shared})
        self.assertEqual([t['level'] for t in tiers if t['uid'] == shared], [6,42,45,65,92])
        self.assertNotEqual(tiers[9]['uid'], shared)
        self.assertEqual([r['level'] for r in levels], list(range(1, 101)))
        self.assertEqual(Counter(r['track'] for r in levels), {'free': 40, 'premium': 60})
        self.assertEqual(sum(len(rewards['groups'][t['group']]['entries']) for t in tiers), 114)
        self.assertEqual(sum(len(t['rewards']) for t in levels), 114)
        tokens = [item for t in levels for item in t['rewards'] if item.get('amount')]
        self.assertEqual({r['uid'] for r in tokens}, {'075801E25825C675000012B8A2F99746'})
        self.assertEqual(sum(r['amount'] for r in tokens), 400)
        self.assertEqual([(levels[n-1]['rewards'][0]['name'], levels[n-1]['rewards'][0]['kind']) for n in (33,38)],
                         [('树叶', '装备染色'), ('树叶', '武器皮肤')])
        self.assertNotEqual(levels[32]['rewards'][0]['uid'], levels[37]['rewards'][0]['uid'])
        linked = {t['level']: r for t in levels for r in t['rewards'] if r.get('target')}
        self.assertEqual({k: v['name'] for k,v in linked.items()},
                         {1: '奥古斯特', 12: '黑幕', 19: '强力磁铁', 29: '前线观察员', 32: '虹吸',
                          52: '电流尖峰', 59: '健壮', 69: '奥古斯特', 72: '热情'})
        self.assertEqual(len({r['uid'] for r in linked.values()}), 8)
        body = self.section('pass')
        book, = nodes(body, 'sd-book')
        self.assertEqual([p.attrs['id'] for p in book.find_all('sd-page')],
                         [f'levels-{i:03d}' for i in range(1, 101, 10)])
        self.assertEqual([len(p.find_all('sd-level')) for p in book.find_all('sd-page')], [10] * 10)
        self.assertNotIn('data-sd-skip', body)
        self.assertEqual([n.attrs['id'] for n in nodes(body, 'sd-level')], [f'level-{i:03d}' for i in range(1,101)])
        self.assertNotIn('51 号政令', body)
        self.assertNotIn('<color', body)
        for level, r in linked.items():
            grant = rewards['groups'][tiers[level-1]['group']]['entries']
            table, = [g['table'] for g in grant if 'table' in g]
            self.assertEqual(rewards['loot'][table]['item'], r['uid'])
            self.assertEqual([x['blueprint'] for x in levels[level-1]['rewards'] if 'blueprint' in x], [r['uid']])
            if r['kind'] == '具名装备':
                self.assertEqual(r['anchor'], 'named-gear_' + r['uid'].lower())
            if r['kind'] == '具名武器':
                self.assertEqual(r['anchor'], r['name'])
            title = self.refs.by_id[r['target']]['title']
            self.assertIn('[[' + title + ('#' + r['anchor'] if r.get('anchor') else '') + '|' + r['name'] + ']]', body)
        with self.assertRaisesRegex(ValueError, 'malformed'):
            label(tiers[11]['title']['zh'], tiers[11]['uid'])

    def test_pass_art_checks_each_substitution_and_all_slots_without_raw_files(self):
        art = self.refs.routes['pass_art']['y8s4']
        inventory = art['inventory_icons']
        paths, cells = artwork.pass_cells(self.source, inventory)
        self.assertEqual(len(paths), 55)
        self.assertEqual(cells, [r['cell'] for r in self.views['pass']['levels']])
        self.assertEqual(len(set(cells)), len(paths))
        self.assertIn('gloves', paths[cells[74]])
        self.assertIn('jacket', paths[cells[84]])
        self.assertEqual(self.source['tiers'][74]['texture'], self.source['tiers'][84]['texture'])
        with self.assertRaisesRegex(ValueError, 'not granted'):
            artwork.pass_cells(self.source, {next(iter(inventory)): '0'*32})
        with self.assertRaisesRegex(ValueError, 'Unknown pass tier'):
            artwork.pass_cells(self.source, {'0'*32: next(iter(inventory.values()))})

    def test_scout_clues_actions_releases_and_no_early_expiry(self):
        source = self.source['manhunt']['weeks']
        self.assertEqual([w['offset'] for w in source], [0] + list(range(5,83,7)))
        self.assertEqual([w['week'] for w in source if w['hvt']], [4, 8, 13])
        weeks = self.views['manhunt']['weeks']
        self.assertEqual(len(weeks), 13)
        self.assertEqual(self.views['manhunt']['target'], '白色獠牙')
        self.assertTrue(all(w['ordered'] and w['intel'] and len(w['tasks']) == 3 for w in weeks))
        self.assertEqual(len({t['uid'] for w in weeks for t in w['tasks']}), 39)
        self.assertEqual(sum(t['default'] for w in source for t in w['tasks']), 11)
        first = weeks[0]['tasks'][0]
        self.assertEqual((first['clue'], first['task'], first['amount']),
            ('鬣狗正在西下城区用这项技术欺压平民。', '歼灭西下城区的鬣狗', 10))
        body = self.section('manhunt', self.season['finish'] - 1)
        self.assertNotIn('尚未开放', body)
        self.assertEqual([n.text for n in nodes(body, 'td2-st-status')], ['进行中'])
        self.assertEqual({n.text for n in nodes(body, 'sd-release')}, {'开放时间'})
        self.assertEqual(len(nodes(body, 'sd-clue')), 39)
        self.assertEqual(len(nodes(body, 'sd-task')), 39)
        self.assertEqual(body.count('data-instant="' + str(self.season['finish']) + '"'), 14)
        for i, w in enumerate(weeks, 1):
            self.assertEqual(w['start'], self.season['start'] + source[i-1]['offset'] * 86400)
            self.assertEqual([(r['xp'],r['amount']) for r in w['rewards'] if r.get('xp')],
                             [('XP',366750), ('SeasonXP',2000)])
            self.assertIn(f'id="scout-{i:02d}"', body)
            for task in w['tasks']:
                self.assertIn(task['task'], body)
                self.assertIn(task['clue'], body)
                self.assertIn('id="objective-' + task['uid'] + '"', body)
                self.assertTrue(task['rewards'])
        self.assertEqual(self.section('manhunt',weeks[3]['start'] - 1).count('尚未开放'), 10)
        self.assertEqual(self.section('manhunt',weeks[3]['start']).count('尚未开放'), 9)

    def test_supplements_emit_only_the_correct_uid_and_leave_unmatched_notes_alone(self):
        for topic, group in [('manhunt','weeks'),('journey','stages')]:
            first = self.views[topic][group][0]
            uid = first['tasks'][0]['uid']
            path = self.refs.by_id['season-y8s4-' + topic + '-guide']['source']
            self.assertFalse(nodes(self.section(topic), 'sd-guide'))
            text = '<includeonly>{{#switch:{{{1|}}}|' + uid + '=目标实测|' + first['uid'] + '=整段补充|lost=不匹配|#default=}}</includeonly>'
            runtime = LuaBoundary(WikiSubset(ROOT, sources={path: text}))
            view = self.section(topic, runtime=runtime)
            self.assertEqual([n.text for n in nodes(view, 'sd-guide')], ['目标实测', '整段补充'])
            if topic == 'journey':
                detail = nodes(view, 'sd-objective-detail')[0]
                self.assertEqual([n.text for n in detail.find_all('sd-guide')], ['目标实测'])
            self.assertNotIn('不匹配', view)
            self.assertEqual(view.count('目标实测'), 1)

    def test_audio_only_referenced_and_available_dialogue(self):
        clips = [week['comms'] for week in self.source['manhunt']['weeks']]
        lines = [e for clip in clips for e in clip['events']]
        self.assertEqual(len({e['guid'] for e in lines}), 116)
        self.assertEqual(len({e['oasis'] for e in lines}), 116)
        self.assertEqual([len(c['events']) for c in clips[-3:]], [7,10,9])
        self.assertEqual([len(recordings.captions(c)) for c in clips], [9,12,9,10,9,7,7,10,7,10,0,0,0])
        self.assertTrue(all(set(e['subtitles']) == {'zh','en'} for e in lines[:90]))
        self.assertFalse(any(e['subtitles'] for e in lines[90:]))
        self.assertEqual(recordings.captions(clips[0])[0], (0, .75, '谢尔弗。'))
        self.assertEqual(clips[0]['name']['zh'], '暴风雨前的宁静')
        projected = [w['recording'] for w in self.views['manhunt']['weeks']]
        self.assertEqual(set(self.audio['tracks']), {c['uid'] for c in clips[:10]})
        self.assertTrue(any('<br>' in cue['text'] for c in projected for turn in c['turns'] for cue in turn['zh']))
        self.assertTrue(all(c['title'] and c['description'] for c in projected))
        self.assertFalse(any(c.get('file') or c['turns'] for c in projected[-3:]))
        for c in projected[:10]:
            track = self.audio['tracks'][c['uid']]
            self.assertEqual(len(track['peaks']), 96)
            self.assertEqual(len(c['voice']), ceil(float(c['duration']) * 15))
            self.assertTrue(all(0 <= float(t['at']) < float(t['stop']) <= float(c['duration']) for turn in c['turns']
                                for lang in ('zh', 'en') for t in turn[lang]))
        self.assertEqual(len(nodes(self.section('manhunt'), 'td2-radio')), 13)

    def test_registered_recording_bytes(self):
        for uid, track in self.audio['tracks'].items():
            asset = self.refs.by_id[self.refs.routes['recordings'][uid]]
            blob = (ROOT / asset['source']).read_bytes()
            self.assertTrue(blob.startswith(b'OggS') and b'vorbis' in blob[:64])
            self.assertEqual((len(blob), sha256(blob).hexdigest()), (track['bytes'], track['content_sha256']))

    def test_unreviewed_signals_do_not_become_grants_or_wiki_markup(self):
        for transform in [
                lambda d: d['tiers'][0].update(uid='1'*32),
                lambda d: d['manhunt']['weeks'][2].update(offset=1),
                lambda d: d['manhunt']['weeks'][0]['tasks'][0].update(amount=0),
                lambda d: d['journey']['stages'][-1]['tasks'].pop(),
                lambda d: d['modifiers']['entries'][2].update(stage=None),
                lambda d: d['observations']['equipment'].pop('B00501356AF0C6970003867243D48CB2'),
                lambda d: d['observations']['equipment']['B00501356AF0C6970003867243D48CB2'].update(anchor='wrong')]:
            bad = deepcopy(self.source)
            transform(bad)
            with self.assertRaises(ValueError):
                details.check_sections(self.season, bad, self.audio)
        broken = deepcopy(self.audio)
        next(iter(broken['tracks'].values()))['sources'][0]['sample'] += 1
        with self.assertRaisesRegex(ValueError, 'Wrong audio segment'):
            details.check_sections(self.season, self.source, broken)
        for markup in ['{{#expr:5}}', '[[File:bad.png]]', '<span>', '<color name="orange">unclosed',
                       '</color>reversed<color name="orange">', '{1}', 'untrusted|pipe']:
            with self.assertRaises(ValueError):
                rich(markup)
        self.assertEqual(rich('<color name="orange">首句</color>\n下一句'), '<span class="sd-emphasis">首句</span><br>下一句')
