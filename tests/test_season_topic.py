"""Offline regression tests for sealed catalog inputs, Wiki projections and automatic retirement."""
from collections import Counter
from copy import deepcopy
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
import re
from shutil import copyfile
from tempfile import TemporaryDirectory
import unittest

from reader_test_html import nodes
from tools import homepage_events, homepage_season
from tools.equipment.lua import LuaBoundary
from tools.equipment.wikitext import WikiSubset
from tools.identity import ROOT, raw_json, registry
from tools.season_topic import calendar, details, snapshots
from tools.season_topic.native import ACTIVE, WRAPPERS, JUICE, Export
from tools.season_topic.projection import (EVENTS, SEASONS, Resolver, batch, generate, lua, projections)
from tools.season_topic.snapshots import admission, approved, check_catalog, load, priority, rule_id, status


def instant(date):
    return int(datetime.fromisoformat(date + 'T08:00:00Z').timestamp())


CHANGE, POLAR, DEC21, XP, CHRISTMAS, JAN7, MARCH16 = map(instant, [
    '2026-11-26', '2026-12-17', '2026-12-21', '2026-12-22', '2026-12-24', '2027-01-07', '2027-03-16'])
OCCURRENCE = 'entry-e03ce5ea6afef2d3000382b9a5f6e19f'
DETAIL = 'y8s4-polar-light'
PAGES = {'event-index': '游戏资料/活动', 'season-current': '赛季/当前赛季',
         'season-y8s4': '赛季/Y8S4 锋矛覆灭', 'event-y8s4-polar-light': '限时活动/Y8S4/极光'}
MANUAL = 'event-y8s4-polar-light-supplement'
SECTIONS = {'modifiers': '赛季改装', 'journey': '旅程任务', 'pass': '季票', 'manhunt': '猎捕行动', 'calendar': '活动日程'}
PAGES.update({'season-y8s4-' + key: PAGES['season-y8s4'] + '/' + title for key, title in SECTIONS.items()})
GUIDES = ('season-y8s4-journey-guide', 'season-y8s4-manhunt-guide')


def visible(markup, css, hidden='td2-st-hidden'):
    return [n for n in nodes(markup, css) if hidden not in n.attrs['class'].split()]


def render(runtime, method, now):
    if method == 'limited':
        return runtime.invoke('TD2赛季活动', 'limited', {'时刻': str(now), '活动': 'Y8S4/极光'})
    label = {'overview': '总览', 'current': '总览', 'events': '活动日程'}[method]
    return runtime.invoke('TD2赛季活动', 'page', {'时刻': str(now), '赛季': 'Y8S4' if method == 'overview' else '', '栏目': label})


def home(runtime, panel, now):
    return runtime.invoke('TD2首页' + panel, 'render', {'时刻': str(now)})


def home_events(runtime, now):
    return visible(home(runtime, '活动', now), 'td2-home-story', 'td2-home-event-off')


def save(file, data):
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(data, ensure_ascii=False) + '\n', encoding='utf8', newline='\n')


class CatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entries = registry(ROOT)
        cls.by_id = {r['id']: r for r in cls.entries}
        cls.facts = load(ROOT)
        cls.admissions = admission(ROOT)
        cls.data, cls.resolver = projections(ROOT, cls.entries)
        cls.routes = raw_json(ROOT / 'data/events/presentation.json')
        cls.wiki = WikiSubset(ROOT)
        cls.runtime = LuaBoundary(cls.wiki)

    def test_page_ids_ownership_titles_and_generated_resolver(self):
        entities = [row['related_entity'] for row in self.entries if row['kind'] == 'pages' and row.get('related_entity')]
        self.assertEqual(len(entities), len(set(entities)))
        for retired in ('season-archive', 'season-navigation'):
            self.assertNotIn(retired, self.by_id)
        for identity, title in PAGES.items():
            row = self.by_id[identity]
            self.assertEqual((row['title'], row['namespace'], row['ownership']), (title, 0, 'manual'))
            self.assertEqual(self.wiki.template('TD2页面地址', {'1': identity}), title)
            self.assertNotIn(':', title)
            self.assertTrue((ROOT / row['source']).is_file())
            self.assertNotIn('#ifexist', (ROOT / row['source']).read_text('utf8').lower())
        self.assertEqual(self.by_id['season-y8s4']['related_entity'], 'season:y8s4')
        self.assertEqual(self.by_id['event-y8s4-polar-light']['related_entity'], 'event:' + OCCURRENCE)
        self.assertEqual(self.by_id[MANUAL]['ownership'], 'manual')
        self.assertEqual(self.wiki.template('TD2活动补充/Y8S4/极光', {}).strip(), '')
        self.assertEqual(self.data['season-y8s4-data']['tabs'],
                         {'overview': 'season-y8s4', **{k: 'season-y8s4-' + k for k in SECTIONS}})
        for key in SECTIONS:
            self.assertEqual(self.by_id['season-y8s4-' + key]['related_entity'], 'season:y8s4:' + key)
        for suffix, title in [('', '赛季/周年纪念活动'), ('-pass', '赛季/周年纪念活动/季票')]:
            key = 'season-10yearanniversary' + suffix
            self.assertEqual(self.wiki.template('TD2页面地址', {'1': key}), title)
            self.assertEqual(self.by_id[key]['ownership'], 'manual')
        self.assertEqual(len(self.data), 50)
        for key, data in self.data.items():
            self.assertEqual((ROOT / self.by_id[key]['source']).read_bytes(), ('return ' + lua(data) + '\n').encode(), key)
        for key, mod in [(SEASONS, homepage_season), (EVENTS, homepage_events)]:
            self.assertEqual(mod.calendar_source(ROOT, self.entries), (ROOT / self.by_id[key]['source']).read_text('utf8'))

    def test_generation_with_registered_media(self):
        self.assertEqual(len(batch()), 50)
        self.assertEqual(generate(), [])

    def test_calendar_shell_keeps_the_event_class_separate_from_the_palette(self):
        view = WikiSubset(ROOT, today=datetime.fromisoformat('2026-12-24T08:00:00Z'))
        calendars = ('event-index', 'season-y8s3-calendar', 'season-y8s4-calendar')
        for page in (*calendars, 'season-current', 'season-y8s4', 'season-y8s4-pass'):
            with self.subTest(page=page):
                expanded = view.expand((ROOT / self.by_id[page]['source']).read_text('utf8'), {})
                topic, = nodes(expanded, 'td2-season-topic')
                classes = topic.attrs['class'].split()
                self.assertIn('td2-control-palette', classes)
                self.assertEqual('td2-event-topic' in classes, page in calendars)
                self.assertEqual('{{#html:TD2活动样式|' in expanded, page in calendars)

    def test_overviews_share_the_timeline_and_hide_an_empty_current_switcher(self):
        for season in ('Y6S3', 'Y8S3', 'Y8S4'):
            for now, active in ((CHANGE - 1, 'y8s3'), (CHANGE, 'y8s4'), (MARCH16, None)):
                view = self.runtime.invoke('TD2赛季活动', 'page', {'赛季': season, '时刻': str(now), '栏目': '总览'})
                self.assertIn('<h2 id="timeline">往期赛季</h2>', view)
                self.assertNotIn('历届赛季', view)
                self.assertNotIn('Burden of Truth', view)
                self.assertIn('沉重真相', view)
                cards = visible(view, 'td2-st-now')
                expected = active if active != season.lower() else None
                self.assertEqual([n.attrs['data-window'] for n in cards], [expected] if expected else [])
                if expected:
                    self.assertIn('<h2>当前赛季</h2>', view)
                    card, = cards[0].find_all('td2-st-era')
                    self.assertIn('[[' + self.by_id['season-' + expected]['title'] + '|', card.text)
                self.assertEqual(len(nodes(view, 'td2-st-header')), 1)
                years = [r for year in nodes(view, 'td2-st-year') for r in year.find_all('td2-st-era')]
                self.assertEqual([r.attrs['id'] for r in years], [s['id'] for s in reversed(self.data['season-catalog'])])
        details = render(self.runtime, 'limited', DEC21)
        self.assertLess(details.index('id="community"'), details.index('td2-st-aside'))
        self.assertLess(details.index('td2-st-aside'), details.index('sd-community'))
        self.assertEqual(len(nodes(details, 'sd-community')[0].find_all('sd-level')), 3)
        self.assertEqual(nodes(render(self.runtime, 'events', DEC21), 'td2-st-card-kind')[0].text, '限时活动')

    def test_calendar_three_levels_and_returning_events(self):
        seasons, rules, openings = approved(self.facts, self.admissions)
        self.assertEqual([s['id'] for s in seasons], ['y8s3', 'y8s4'])
        self.assertEqual((len({r['definition'] for r in rules.values()}), len(rules), len(openings)), (31, 31, 40))
        self.assertEqual(Counter(r['status'] for r in self.admissions.values()), {'approved': 33, 'pending': 2, 'excluded': 5})
        appearances = [o for o in openings if o['definition'] == 'golden-bullet']
        self.assertEqual([o['seasons'] for o in appearances], [['y8s3'], ['y8s4']])
        self.assertEqual([o['entry_uid'] for o in appearances],
                         ['E03CE5EA6AC4A7EF0003812611992FA1', 'E03CE5EA6AFADF5C000386E27D32D09C'])
        self.assertEqual(len({o['rule'] for o in appearances}), 1)
        self.assertEqual(len({o['id'] for o in appearances}), len(appearances))
        for event in openings:
            rule = rules[event['rule']]
            self.assertEqual((rule_id(rule), rule['uid']), (event['rule'], event['uid']))
            self.assertEqual(rule_id(dict(reversed(list(rule.items())))), event['rule'])
        old = next(r for r in rules.values() if r['definition'] == 'ambush')
        changed = deepcopy(old)
        changed['rewards'][4] = '843210E169738F2200037398563CA167'
        self.assertNotEqual(rule_id(old), rule_id(changed))
        same_label = dict(old, definition='different', uid='3' * 32)
        self.assertNotEqual(rule_id(old), rule_id(same_label))
        self.assertEqual([x['priority'] for x in self.data[EVENTS]], sorted(x['priority'] for x in self.data[EVENTS]))
        self.assertEqual({x['priority'] for x in self.data[EVENTS]}, {1, 2, 3, 4, 5})
        self.assertEqual({r['name'] for r in self.data[EVENTS] if not r['target']},
                         {'红月升起', '红月肆虐', '中央公园活动', '51 号政令联动活动', '敬请关注！'})
        self.assertEqual(sum(bool(r['target']) for r in self.data[EVENTS]), 35)
        self.assertEqual([r['id'] for r in self.data[EVENTS] if r['target'] == 'event-y8s4-polar-light' and not r['anchor']],
                         [OCCURRENCE])

    def test_rejected_records_and_inconsistent_snapshots(self):
        original = self.facts['occurrences'][OCCURRENCE]
        for state in ['pending', 'excluded']:
            for part in ['policy', 'rules', 'occurrences', 'seasons']:
                facts, policy = deepcopy(self.facts), deepcopy(self.admissions)
                row = {'policy': policy[original['uid']], 'rules': facts['rules'][original['rule']],
                       'occurrences': facts['occurrences'][OCCURRENCE], 'seasons': facts['seasons']['y8s4']}[part]
                row['status'] = state
                self.assertNotIn(OCCURRENCE, [o['id'] for o in approved(facts, policy)[2]])
        for bad_field, value in [('rule', 'unbound'), ('seasons', []), ('finish', POLAR), ('entry_uid', '0' * 32),
                                 ('start', 'yesterday'), ('uid', 'F' * 32), ('status', 'live')]:
            facts = deepcopy(self.facts)
            facts['occurrences'][OCCURRENCE][bad_field] = value
            with self.assertRaises(ValueError, msg=bad_field):
                check_catalog(facts, self.admissions)
        facts = deepcopy(self.facts)
        facts['occurrences']['alias'] = dict(original, id='alias')
        with self.assertRaisesRegex(ValueError, 'Reused occurrence'):
            check_catalog(facts, self.admissions)
        facts = deepcopy(self.facts)
        facts['seasons']['y8s4']['start'] -= 1
        with self.assertRaisesRegex(ValueError, 'overlapping'):
            check_catalog(facts, self.admissions)
        facts = deepcopy(self.facts)
        facts['details'][DETAIL]['core'][0]['name']['zh'] = '变更'
        with self.assertRaisesRegex(ValueError, 'detail snapshot'):
            check_catalog(facts, self.admissions)

    def test_link_types_and_identity_conflicts(self):
        record = self.facts['occurrences'][OCCURRENCE]
        rule = self.facts['rules'][record['rule']]
        for destination in [{'page': 'season-current'}, {'page': 'missing'}, {'anchor': 'invalid'},
                            {'page': 'event-y8s4-polar-light', 'source': 'https://example.invalid'},
                            {'page': 'event-y8s4-polar-light', 'anchor': 'bad|text'}]:
            routes = deepcopy(self.routes)
            routes['occurrence_pages'][OCCURRENCE] = destination
            with self.assertRaises(ValueError):
                Resolver(ROOT, self.entries, routes).event(record, rule)
        with self.assertRaisesRegex(ValueError, 'Duplicate identity'):
            Resolver(ROOT, self.entries + [self.by_id['season-y8s4']], self.routes)
        routes = deepcopy(self.routes)
        routes['definition_pages']['coming-soon'] = {'page': 'event-index'}
        teaser = next(r for r in self.facts['occurrences'].values() if r['definition'] == 'coming-soon')
        with self.assertRaisesRegex(ValueError, 'destination'):
            Resolver(ROOT, self.entries, routes).event(teaser, self.facts['rules'][teaser['rule']])
        named = self.facts['details'][DETAIL]['milestones'][1]['item']
        routes['items'][named['uid']]['page'] = 'weapon-named-346395bc5e3bd18100039ae80b15444e'
        with self.assertRaisesRegex(ValueError, 'UID'):
            Resolver(ROOT, self.entries, routes).item(named)
        with self.assertRaisesRegex(ValueError, 'pending'):
            self.resolver.item(dict(named, uid='D' * 32))

    def test_named_sidearm_rewards_keep_their_page_or_model_section(self):
        mapping = raw_json(ROOT / 'data/equipment/native-map.json')
        standalone = {'Maxim 9', '犀牛左轮手枪特殊版', 'P320 XCompact'}
        hosted = {'火种', '生存专家 D50', '精准射手 93R'}
        models = {m['name']: m for page in mapping['weapons'] for m in page['items']
                  if m['name'] in standalone | hosted}
        self.assertEqual(models.keys(), standalone | hosted)
        routes = deepcopy(self.routes)
        refs = Resolver(ROOT, self.entries, routes)
        for name, model in models.items():
            with self.subTest(weapon=name):
                uid = model['uid'].upper()
                item = dict(type='WeaponItem', uid=uid, path=model['source'].removeprefix(JUICE),
                            name={'zh': '历史名称'})
                items = {uid: item}
                bindings = details.equipment_links(items, mapping)
                section = dict(rewards=dict(items=items, loot={'roll': dict(item=uid)}),
                               observations=dict(equipment=bindings))
                details.check_bindings(section)
                direct = 'weapon-page-' + uid.lower()
                redirect = 'weapon-named-' + uid.lower()
                page = direct if name in standalone else redirect
                routes['items'][uid] = {'page': page}
                reward = refs.item(item)
                self.assertEqual((reward['target'], reward['kind'], reward['name']), (page, '具名武器', '历史名称'))
                self.assertEqual(bindings[uid]['entity'], self.by_id[page]['related_entity'])
                if name in standalone:
                    self.assertNotIn('redirect', bindings[uid])
                    bindings[uid]['redirect'] = redirect
                else:
                    self.assertEqual(bindings[uid].pop('redirect'), redirect)
                with self.assertRaisesRegex(ValueError, 'Wrong season equipment identity'):
                    details.check_bindings(section)
                routes['items'][uid]['page'] = redirect if name in standalone else direct
                with self.assertRaisesRegex(ValueError, 'UID mismatch'):
                    refs.item(item)

    def test_polar_items_currency_links_and_known_goals(self):
        polar = self.data['event-y8s4-polar-light-data']
        records = self.facts['details'][DETAIL]
        self.assertEqual([r['name'] for r in polar['core']], ['失温面具', '肆虐约库尔头饰', '肆虐德丽法头饰', '德丽法'])
        self.assertEqual([r['uid'] for r in polar['core']], [r['uid'] for r in records['core']])
        self.assertIn('冷血杀手', polar['core'][0]['origin'])
        self.assertNotIn('肆虐冷血杀手', polar['core'][0]['origin'])
        self.assertIn('42', polar['core'][-1]['origin'])
        self.assertEqual([v['name'] for v in polar['keys']], ['极光钥匙', '极光服装钥匙', '金库贮藏箱钥匙'])
        self.assertEqual([v['goal'] for v in polar['goals']], [5000000, 10000000, 20000000])
        self.assertEqual([(v['name'], v['goal']) for v in polar['challenges']],
                         [('乐善好施', 5000000), ('欢乐分享季', 10000000), ('人人有礼', 20000000)])
        self.assertEqual([v['key'] for v in records['challenges']], [f'PolarWinterCommunityChallenge0{i}' for i in range(1, 4)])
        self.assertEqual(len({v['uid'] for v in polar['challenges']}), 3)
        self.assertEqual([v['threshold'] for v in polar['milestones']], [10, 20, 40, 60, 80, 100, 125, 150, 175, 200])
        self.assertEqual([v['item']['name'] for v in polar['milestones']],
                         ['约库尔靴子', '印花代理人', '约库尔手套', '裹尸布', '约库尔头饰', '北极星',
                          '约库尔裤子', '冰冻', '约库尔背心', '约库尔上衣'])
        self.assertTrue(all(v['quantity'] == 1 for v in polar['milestones']))
        self.assertEqual(Counter(i['kind'] for r in polar['collection'] for i in r['items']),
                         {'服装': 32, '装备染色': 5, '武器皮肤': 5})
        self.assertEqual([len(g['items']) for g in polar['collection']], [8, 8, 8, 8, 7, 3])
        self.assertEqual(len({i['uid'] for r in polar['collection'] for i in r['items']}), 42)
        items = [r['item'] for r in polar['milestones'] + polar['goals']]
        self.assertEqual(sum(bool(i['image']) for i in items), 5)
        links = {i['name']: self.by_id[i['target']] for i in items if i['target']}
        self.assertEqual(links['裹尸布']['title'], '奇特武器/裹尸布')
        for label, model in [('印花代理人', 'ACS-12'), ('打手', 'Super 90')]:
            self.assertEqual(links[label]['kind'], 'redirects')
            self.assertIn(f'[[常规武器/{model}#{label}]]', (ROOT / links[label]['source']).read_text('utf8'))
        rendered = render(self.runtime, 'limited', DEC21)
        self.assertNotRegex(rendered, '4787832|4,787,832|42/42|0/200|肆虐冷血杀手|5 倍')
        self.assertEqual(len(nodes(rendered, 'sd-level')), 4 + 3 + 10 + 42)
        for change in ('collection', 'quantity', 'currency', 'goal', 'participation'):
            data = deepcopy(records)
            if change == 'collection':
                data['collection'][1] = data['collection'][0]
            if change == 'quantity':
                data['milestones'][0]['quantity'] = None
            if change == 'currency':
                data['milestones'][2]['currency_uid'] = data['keys']['vault']['uid']
            if change == 'goal':
                data['observations']['in_game']['goal'] += 1
            if change == 'participation':
                data['observations']['participation']['active_challenges_only'] = False
            with self.assertRaises(ValueError, msg=change):
                self.resolver.polar(data)

    def test_event_books_project_current_season_and_keep_all_rule_anchors(self):
        for kind, total in [('global', 10), ('rotation', 25)]:
            rows = [e for e in self.data[EVENTS] if e['category'] == kind]
            boundaries = {r[k] for r in rows + self.data[SEASONS] for k in ('start', 'finish')}
            for now in sorted({n + delta for n in boundaries for delta in (-1, 0, 1)}):
                with self.subTest(kind=kind, now=now):
                    markup = self.runtime.invoke('TD2赛季活动', kind, {'时刻': str(now)})
                    panels = nodes(markup, 'sd-section')
                    self.assertEqual(len({n.attrs['id'] for n in panels}), total)
                    self.assertEqual(len(nodes(markup, 'sd-event-label')), total)
                    self.assertEqual(len(nodes(markup, 'td2-st-run')), len(rows))
                    self.assertFalse(nodes(markup, 'td2-st-briefing') or nodes(markup, 'td2-st-trail'))
                    families, = nodes(markup, 'sd-families')
                    self.assertEqual(re.findall(r'\|([^\]]+)\]\]', families.text),
                                     ['全域事件10', '经验值活动10', '涌动10', '过载4', '远征1'])
                    if kind == 'global':
                        self.assertFalse(nodes(markup, 'td2-st-fold'))
                        self.assertIn('<h2 id="participation">参与规则</h2>', markup)
                        rules, = nodes(markup, 'td2-st-common')
                        self.assertEqual([part.children[0].text for part in rules.children],
                                         ['团队', '匹配', '奖励', '地点'])
                        for run in nodes(markup, 'td2-st-run'):
                            event = next(e for e in rows if e['id'] == run.attrs['data-window'])
                            actions = run.find_all('td2-st-more')
                            eligible = event['target'].startswith('event-global-')
                            self.assertEqual(len(actions), int(eligible))
                            if eligible:
                                self.assertIn(self.by_id[event['target']]['title'], actions[0].text)
                                label = '查看往期奖励与挑战' if now >= event['finish'] else '奖励与每日挑战'
                                self.assertIn(label, actions[0].text)
                    else:
                        self.assertEqual(len(nodes(markup, 'td2-st-poster')), total)
                    active = {s['id'] for s in self.data[SEASONS] if s['start'] <= now < s['finish']}
                    scheduled = sorted((e for e in rows if active.intersection(e['seasons'])),
                                       key=lambda e: (e['start'], e['id']))
                    for panel, label in zip(panels, nodes(markup, 'sd-event-label'), strict=True):
                        definition = panel.attrs['id'].split('-', 1)[1]
                        phases = {status(e, now) for e in scheduled if e['definition'] == definition}
                        phase = next((p for p in ('active', 'upcoming', 'archived') if p in phases), 'none')
                        stamp = label.children[-1]
                        self.assertEqual(stamp.attrs['data-phase'], phase, definition)
                        if phase == 'upcoming':
                            self.assertRegex(stamp.text, r'^即将推出 · \d\d\.\d\d$')
                        else:
                            self.assertEqual(stamp.text, {'active': '进行中', 'archived': '已结束', 'none': ''}[phase])
                        future = next((e for e in scheduled if e['definition'] == definition and e['finish'] > now), None)
                        last = max((e for e in rows if e['definition'] == definition and e['finish'] <= now),
                                   key=lambda e: e['finish'], default=None)
                        selected = future or last
                        visible_runs = [run for group in panel.find_all('td2-st-openings') for scope in group.children
                                        if 'td2-st-hidden' not in scope.attrs.get('class', '').split()
                                        for run in scope.find_all('td2-st-run')]
                        self.assertEqual([r.attrs['data-window'] for r in visible_runs],
                                         [selected['id']] if selected else [])
                        if selected:
                            current = visible_runs[0]
                            state = status(selected, now)
                            self.assertEqual(current.attrs['data-state'], state)
                            self.assertEqual(current.find_all('td2-st-status')[0].text, {
                                'active': '进行中', 'upcoming': '即将推出', 'archived': '已结束'
                            }[state])
                            dates = current.find_all('td2-st-last')[0]
                            self.assertTrue(dates.text.startswith('上次开放'))
                            self.assertEqual(int(dates.find_all('td2-st-dates')[0].attrs['data-start']), selected['start'])

    def test_event_book_repeat_openings_in_one_season(self):
        base = next(e for e in self.data[EVENTS] if e['definition'] == 'ambush' and 'y8s4' in e['seasons'])
        rows = [dict(base, id=key, start=start, finish=end) for key, start, end in (
            ('later', CHRISTMAS, JAN7), ('early', CHANGE, POLAR), ('middle', DEC21, XP))]
        runtime = LuaBoundary(WikiSubset(ROOT, sources={self.by_id[EVENTS]['source']: 'return ' + lua(rows)}))
        for now, phase, key in [(POLAR, 'upcoming', 'middle'), (DEC21, 'active', 'middle'),
                                (XP, 'upcoming', 'later'), (JAN7, 'archived', 'later'), (MARCH16, 'none', 'later')]:
            with self.subTest(now=now):
                markup = runtime.invoke('TD2赛季活动', 'global', {'时刻': str(now)})
                label, = (n for n in nodes(markup, 'sd-event-label') if n.text.startswith('伏击'))
                self.assertEqual(label.children[-1].attrs['data-phase'], phase)
                openings, = nodes(markup, 'td2-st-openings')
                shown, = (s for s in openings.children if 'td2-st-hidden' not in s.attrs.get('class', ''))
                self.assertEqual(shown.find_all('td2-st-run')[0].attrs['data-window'], key)

    def test_all_time_boundaries_have_matching_server_views(self):
        # Use the real Lua modules for every distinct beginning and end. No browser clock here.
        dates = {e[part] for e in self.data[EVENTS] + self.data[SEASONS] for part in ('start', 'finish')} | {DEC21}
        for boundary in sorted(dates):
            for now in (boundary - 1, boundary, boundary + 1):
                with self.subTest(when=now):
                    expected = [e['id'] for e in self.data[EVENTS] if status(e, now) == 'active']
                    cards = home_events(self.runtime, now)
                    self.assertEqual([n.attrs['data-occurrence'] for n in cards], expected)
                    center = render(self.runtime, 'events', now)
                    self.assertEqual([n.attrs['data-window'] for n in visible(center, 'td2-st-card')], expected)
                    history = [n for n in visible(center, 'td2-st-row') if n.attrs.get('data-show') == 'archived']
                    past = sorted((r for r in self.data[EVENTS] if now >= r['finish']),
                                  key=lambda r: (-r['finish'], -r['start'], r['id']))
                    self.assertEqual([n.attrs['data-window'] for n in history], [r['id'] for r in past])
                    current = [s['id'] for s in self.data[SEASONS] if s['start'] <= now < s['finish']]
                    current_page = render(self.runtime, 'current', now)
                    self.assertEqual([n.attrs['data-window'] for n in visible(current_page, 'td2-st-current')], current)
                    home_season = visible(home(self.runtime, '赛季', now), 'td2-home-season-card', 'td2-home-season-off')
                    self.assertEqual([n.find_all('td2-home-season-name')[0].text[:4].lower() for n in home_season], current)

    def test_specific_dates_sorting_and_no_false_destinations(self):
        expected = {CHANGE: ['精通等阶经验值活动'], POLAR: ['极光', '优化涌动'], DEC21: ['极光', '优化涌动'],
                    XP: ['极光', 'x3 经验值活动'], CHRISTMAS: ['极光', '圣诞计划', 'x3 经验值活动'],
                    JAN7: ['原型涌动'], MARCH16: []}
        for now, names in expected.items():
            self.assertEqual([n.attrs['aria-label'] for n in home_events(self.runtime, now)], names)
        cards = home_events(self.runtime, CHRISTMAS)
        self.assertEqual([len(n.find_all('td2-home-card-link')) for n in cards], [1, 1, 1])
        self.assertNotIn('tabindex', cards[0].attrs)
        self.assertIn('[[限时活动/Y8S4/极光|极光]]', cards[0].text)
        self.assertIn('[[限时活动/Y8S4/极光#project|圣诞计划]]', cards[1].text)
        self.assertIn('[[活动/轮换活动#rotation-xp-x3|', cards[2].text)
        self.assertIn('[[赛季/Y8S3 红色地平线|', home(self.runtime, '赛季', CHANGE - 1))
        for event in self.data[EVENTS]:
            if not event['target']:
                card, = [node for node in home_events(self.runtime, event['start']) if node.attrs['data-occurrence'] == event['id']]
                self.assertFalse(card.find_all('td2-home-card-link'))
        self.assertIn('[[赛季/Y8S4 锋矛覆灭|', home(self.runtime, '赛季', CHANGE))
        for now, archived in [(JAN7-1, False), (JAN7, True), (JAN7+1, True)]:
            details = render(self.runtime, 'limited', now)
            self.assertEqual('已归档' in details, archived)
            self.assertIn('约库尔上衣', details)
            overview = render(self.runtime, 'overview', now)
            self.assertIn('[[限时活动/Y8S4/极光|极光]]', overview)
            self.assertEqual(nodes(overview, 'td2-st-hero')[0].attrs['data-state'], 'active')
            self.assertEqual(nodes(overview, 'td2-st-promo')[0].attrs['data-state'], 'archived' if archived else 'active')
        self.assertIn('已归档', render(self.runtime, 'overview', MARCH16))
        self.assertIn('当前没有进行中的赛季', visible(render(self.runtime, 'current', MARCH16), 'td2-st-empty')[0].text)
        self.assertIn('当前没有进行中的活动', visible(render(self.runtime, 'events', MARCH16), 'td2-st-empty')[0].text)
        archive = render(self.runtime, 'current', MARCH16)
        entries = nodes(archive, 'td2-st-era')
        self.assertEqual([n.attrs['data-window'] for n in entries], [s['id'] for s in reversed(self.data['season-catalog'])])
        self.assertEqual([n.attrs['data-state'] for n in entries], ['archived'] * 26)
        for now in (CHANGE-1, CHANGE, DEC21, XP, CHRISTMAS, JAN7, MARCH16):
            season = 'y8s3' if now < CHANGE else 'y8s4'
            view = self.runtime.invoke('TD2赛季活动', 'page', {'时刻': str(now), '栏目': '活动日程', '赛季': season.upper()})
            self.assertEqual(nodes(view, 'td2-st-header')[0].attrs['data-window'], season)
            cards = visible(view, 'td2-st-card')
            timeline = cards + visible(view, 'td2-st-entry')
            rows = self.data['season-' + season + '-data']['calendar']
            self.assertEqual(len(timeline), 22 if season == 'y8s3' else 18)
            grouped = sorted((e for e in rows if status(e, now) == 'active'), key=priority)
            self.assertEqual([n.attrs['data-window'] for n in cards], [e['id'] for e in grouped])
            self.assertEqual([n.text for n in cards], [n.text for n in visible(render(self.runtime, 'events', now), 'td2-st-card')])
            self.assertTrue(all(n.find_all('td2-st-poster') and n.find_all('td2-st-period') for n in cards))
            grouped += [e for e in rows if status(e, now) == 'upcoming']
            grouped += sorted((e for e in rows if now >= e['finish']), key=lambda e: (-e['finish'], -e['start'], e['id']))
            self.assertEqual([n.attrs['id'] for n in timeline], ['event-' + e['id'] for e in grouped])
            self.assertEqual([n.attrs['data-show'] for n in timeline], [status(e, now) for e in grouped])
            self.assertLess(view.index('>进行中</h2>'), view.index('>接下来</h2>'))
            self.assertLess(view.index('>接下来</h2>'), view.index('>已结束</h2>'))
            self.assertFalse(nodes(view, 'td2-st-entrance') or nodes(view, 'td2-st-globals'))
            tabs, = nodes(view, 'td2-st-tabs')
            self.assertIn('[[' + self.by_id['event-global']['title'] + '|活动图鉴]]', tabs.text)
            self.assertLess(tabs.text.index('活动日程'), tabs.text.index('活动图鉴'))
            links = nodes(view, 'td2-st-shortlink')
            self.assertEqual([n.attrs['id'] for n in links], ['global', 'rotation'])
            for link in links:
                self.assertIn('[[' + self.by_id['event-' + link.attrs['id']]['title'] + '|', link.text)
        ties = [dict(id=n, priority=p, start=s, finish=f) for n, p, s, f in
                [('d', 3, 4, 8), ('b', 3, 2, 8), ('a', 3, 2, 8), ('c', 3, 3, 7), ('e', 2, 1, 10)]]
        self.assertEqual([x['id'] for x in sorted(ties, key=priority)], list('ecabd'))

    def test_manual_card_keeps_external_compatibility(self):
        common = {'名称': '活动甲', '来源': 'https://example.invalid/info'}
        linked = self.wiki.template('TD2首页消息卡', common)
        self.assertIn('[https://example.invalid/info 活动甲]', linked)
        self.assertNotIn('tabindex', linked)
        combined = self.wiki.template('TD2首页消息卡', {**common, '目标': '游戏资料/活动'})
        self.assertNotIn('https://', combined)
        self.assertEqual(combined.count('[[游戏资料/活动|活动甲]]'), 1)
        self.assertNotIn('tabindex', combined)
        self.assertIn('tabindex="0"', self.wiki.template('TD2首页消息卡', {'名称': '无链接'}))
        self.assertNotIn('#ifexist', combined.lower())
        manual = self.runtime.invoke('TD2首页活动', 'manual', {**common, '目标': '游戏资料/活动',
                    '开始时刻': str(DEC21), '结束日': str(DEC21), '时刻': str(DEC21)})
        self.assertIn('[[游戏资料/活动|活动甲]]', manual)
        self.assertNotIn('https://', manual)

    def test_unbound_optional_picture_and_compact_announcement(self):
        routes = deepcopy(self.routes)
        routes['media'].clear()
        resolver = Resolver(ROOT, self.entries, routes)
        season = resolver.season(self.facts['seasons']['y8s4'])
        record = self.facts['occurrences'][OCCURRENCE]
        event = resolver.event(record, self.facts['rules'][record['rule']])
        self.assertTrue(all(row['image'] is row['icon'] is None for row in (season, event)))
        sources = {self.by_id[key]['source']: 'return ' + lua([row]) for key, row in [(SEASONS, season), (EVENTS, event)]}
        catalog = [dict(season, scheduled=True, tabs={'overview': season['target']}, year=8)]
        sources[self.by_id['season-catalog']['source']] = 'return ' + lua(catalog)
        runtime = LuaBoundary(WikiSubset(ROOT, sources=sources))
        self.assertIn('td2-st-text', render(runtime, 'current', DEC21))
        self.assertIn('td2-st-text', render(runtime, 'events', DEC21))
        for panel, link in [('赛季', '赛季/Y8S4 锋矛覆灭'), ('活动', '限时活动/Y8S4/极光')]:
            markup = home(runtime, panel, DEC21)
            self.assertNotIn('[[File:', markup)
            self.assertIn('[[' + link + '|', markup)
        empty = LuaBoundary(WikiSubset(ROOT, sources={k: 'return {}' for k in sources}))
        self.assertIn('暂无赛季记录', render(empty, 'current', DEC21))
        self.assertIn('暂无赛季日程', render(empty, 'events', DEC21))


class SnapshotFixtureTests(unittest.TestCase):
    """The production checkout supplies read-only sources. Every mutation is in the fixture."""

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.raw = self.root / 'resources/game/current/raw_files'
        self.index = self.root / 'data/seasons/index.json'
        self.registry = self.root / 'publishing/registry.json'
        self.policy = self.root / 'data/seasons/admission.json'
        self.config = self.root / 'data/events/presentation.json'
        self.entries = registry(ROOT)
        self.by_id = {r['id']: r for r in self.entries}
        _, refs = projections(ROOT, self.entries)
        self.manual = self.root / self.by_id[MANUAL]['source']
        self.manual.parent.mkdir(parents=True)
        self.manual.write_bytes('<includeonly>保留人工  记录。\r\n</includeonly>\n'.encode('utf8'))
        self.shells = {}
        for key in (*GUIDES, *[k for k in PAGES if k.startswith('season-y8s4')]):
            ref = self.by_id[key]
            self.assertEqual(ref['ownership'], 'manual')
            path = self.root / ref['source']
            path.parent.mkdir(parents=True, exist_ok=True)
            body = (ROOT / ref['source']).read_bytes()
            if key in GUIDES:
                body = body.replace(b'|#default', '|orphan=保留未匹配原文  \r\n|#default'.encode())
            self.shells[path] = body
            path.write_bytes(body)
        self.addCleanup(self.assert_shells_unchanged)
        sources = ['data/equipment/admission.json', 'data/equipment/records.json',
                   'data/seasons/admission.json', 'data/events/presentation.json',
                   'data/seasons/index.json', *('data/' + path for path in raw_json(ROOT / 'data/seasons/index.json')['files'])]
        for relative in sources + [self.by_id[k]['source'] for k in refs.used]:
            file = self.root / relative
            file.parent.mkdir(parents=True, exist_ok=True)
            copyfile(ROOT / relative, file)
        save(self.registry, {'entries': self.entries})
        self.original = self.snapshots()
        self.protected = self.manual.read_bytes()

    def assert_shells_unchanged(self):
        for path, original in self.shells.items():
            self.assertEqual(path.read_bytes(), original, path)

    def assert_y8s4_archived(self, runtime):
        for key in SECTIONS:
            body = runtime.invoke('TD2赛季活动', 'page', {'赛季': 'Y8S4', '栏目': SECTIONS[key], '时刻': str(MARCH16)})
            self.assertIn('已归档', body, key)
            self.assertNotIn('测试新季', body, key)
            self.assertNotIn('changed', body, key)
            self.assertNotIn('保留未匹配原文', body, key)

    def snapshots(self):
        return {k: (v, (self.root / 'data' / k).read_bytes()) for k, v in raw_json(self.index)['files'].items()}

    def generated(self):
        return {path: file.read_bytes() for path, file, _, _ in batch(self.root)}

    def append_batch(self, **tables):
        index = raw_json(self.index)
        extra = {'source_id': 'synthetic-test-only'}
        for key, data in tables.items():
            path = ('seasons/' if key == 'seasons' else 'events/') + 'fixture-' + key + '.json'
            file = self.root / 'data' / path
            save(file, data)
            index['files'][path] = sha256(file.read_bytes()).hexdigest()
            extra[key] = path
        index['batches'].append(extra)
        save(self.index, index)

    def test_no_baseline_needed_idempotent_preflight_protects_manual_sources(self):
        self.assertFalse((self.root / 'publishing/baseline.json').exists())
        self.assertFalse(self.raw.exists())
        self.assertEqual(len(generate(self.root, check=False)), 50)
        before = self.generated()
        self.assertEqual(generate(self.root, check=False), [])
        self.assertEqual(self.generated(), before)
        self.assertIn(b'TD2-UI-PolarLight-Background.jpg', before[self.by_id[EVENTS]['source']])
        self.assertEqual(self.manual.read_bytes(), self.protected)
        first = self.root / self.by_id[SEASONS]['source']
        first.write_bytes(b'valid prior user draft\n')
        self.by_id['event-y8s4-polar-light-data']['ownership'] = 'manual'
        save(self.registry, {'entries': self.entries})
        with self.assertRaisesRegex(ValueError, 'ownership'):
            generate(self.root, check=False)
        self.assertEqual(first.read_bytes(), b'valid prior user draft\n')
        self.assertEqual(self.manual.read_bytes(), self.protected)
        self.assertEqual(self.snapshots(), self.original)

    def test_invalid_source_or_artwork_never_partially_updates_a_batch(self):
        generate(self.root, check=False)
        after = self.generated()
        card = self.root / self.by_id['ui-home-event-polar-light']['source']
        source = card.read_bytes()
        card.write_bytes(source + b'corrupt')
        with self.assertRaisesRegex(ValueError, 'ASSET_BYTES_CHANGED'):
            generate(self.root, check=False)
        card.unlink()
        _, refs = projections(self.root, self.entries)
        self.assertEqual(refs.used['ui-home-event-polar-light'], card.name)
        with self.assertRaisesRegex(ValueError, 'Missing'):
            generate(self.root, check=False)
        card.write_bytes(source)
        routes = raw_json(self.config)
        identity = load(self.root)['occurrences'][OCCURRENCE]['uid']
        routes['media'][identity]['image'] = 'ui-home-event-x-mas-project'
        save(self.config, routes)
        with self.assertRaisesRegex(ValueError, 'texture mismatch'):
            generate(self.root, check=False)
        del routes['media'][identity]
        save(self.config, routes)
        self.assertIn(self.by_id[EVENTS]['source'], generate(self.root, check=False))
        self.assertNotIn('TD2-UI-PolarLight-Background.jpg', (self.root / self.by_id[EVENTS]['source']).read_text('utf8'))
        for path, content in after.items():
            if path == self.by_id[SEASONS]['source']:
                self.assertEqual((self.root / path).read_bytes(), content)
        self.assertEqual(self.manual.read_bytes(), self.protected)
        self.assertEqual(self.snapshots(), self.original)

    def test_archived_digest_violations_and_duplicate_batch_rejected(self):
        generate(self.root, check=False)
        frozen = self.generated()
        index = self.index.read_bytes()
        for name in ('events/y8s4-polar-light.json', 'seasons/y8s4-sections.json', 'seasons/y8s4-audio.json', 'seasons/updates.json',
                     'seasons/y6s2-archive.json', 'seasons/voices.json', 'events/handbook.json',
                     'events/y8s4-winter.json'):
            file = self.root / 'data' / name
            body = file.read_bytes()
            file.write_bytes(body + b' ')
            for check in (True, False):
                with self.assertRaisesRegex(ValueError, 'SHA-256'):
                    generate(self.root, check=check)
                self.assertEqual(self.index.read_bytes(), index)
                self.assertEqual(file.read_bytes(), body + b' ')
            file.write_bytes(body)
        self.assertEqual(self.generated(), frozen)
        original = load(self.root)['occurrences'][OCCURRENCE]
        self.append_batch(occurrences={OCCURRENCE: dict(original, finish=JAN7 + 1)})
        with self.assertRaisesRegex(ValueError, 'Duplicate identity'):
            generate(self.root, check=False)
        self.assertEqual(self.manual.read_bytes(), self.protected)
        self.assertEqual({k: self.snapshots()[k] for k in self.original}, self.original)

    def test_admission_conflict_unknown_category_and_date(self):
        valid = raw_json(self.policy)
        for mode in ('category', 'conflict', 'uid', 'status', 'evidence'):
            changes = deepcopy(valid)
            row = changes['definitions']['polar-light']
            if mode == 'category':
                row['category'] = 'announcement'
            elif mode == 'conflict':
                row['uid'] = changes['seasons']['y8s4']['uid']
            elif mode == 'uid':
                row['uid'] = ''
            elif mode == 'status':
                row['status'] = 'live'
            else:
                row['evidence'] = ''
            save(self.policy, changes)
            with self.assertRaises(ValueError, msg=mode):
                generate(self.root, check=False)
        self.assertFalse((self.root / self.by_id[EVENTS]['source']).exists())
        self.assertEqual(self.original, self.snapshots())

    def test_historical_views_ignore_replaced_and_removed_raw_inputs(self):
        saved = load(self.root)
        generate(self.root, check=False)
        outputs = self.generated()
        history = outputs[self.by_id['season-y8s4-data']['source']]
        self.assertIn('锋矛覆灭', history.decode())
        self.assertIn('印花代理人', outputs[self.by_id['event-y8s4-polar-light-data']['source']].decode())
        fixture = self.raw / JUICE
        paths = [saved['seasons']['y8s4']['wrapper'], 'community/communitychallenges.juice',
                 'projects/projectsscouts.juice', 'projects/projectsseasonaljourney.juice',
                 'isacseasonalmodifiersdata/isacseasonalmodifiers.juice',
                 saved['seasons']['y8s4']['pass']['path']]
        for source in paths:
            target = fixture / source
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text('myThreshold 999\nmyScore 999\nmyDescription "changed"\n', 'utf8')
        for mode in ('changed', 'removed'):
            if mode == 'removed':
                for source in paths:
                    (fixture / source).unlink()
            export = Export(self.raw)
            actual, pending = calendar.extract(export, admission(self.root), saved, MARCH16)
            self.assertEqual((actual, pending, export.paths), (saved, [], set()))
            self.assertEqual(generate(self.root, check=False), [])
            self.assertEqual(self.generated(), outputs)
            sources = {k: v.decode() for k, v in self.generated().items()}
            sources.update({p.relative_to(self.root).as_posix(): p.read_text('utf8') for p in self.shells})
            runtime = LuaBoundary(WikiSubset(ROOT, sources=sources))
            self.assert_y8s4_archived(runtime)
            for method in ('overview', 'limited'):
                markup = render(runtime, method, MARCH16 + 100)
                self.assertIn('已归档', markup)
                self.assertNotIn('999 把', markup)
            self.assertIn('200 把', markup)
            self.assertIn('印花代理人', markup)
            self.assertEqual(self.snapshots(), self.original)
            self.assertEqual(self.manual.read_bytes(), self.protected)

    def add_future_schedule(self):
        identity, schedule, period, text = '1' * 32, '2' * 32, '3' * 32, '4' * 32
        definitions = {
            ACTIVE: f"""ActiveGameSchedules sample
{{
    mySeasonWrapperSchedule
    {{
        mySchedule < uid={schedule} > = season_wrapper_schedule {schedule}
    }}
    myDisabledSchedule
    {{
        myIsEnabled FALSE
        mySchedule < uid={identity} > = disabled {identity}
    }}
}}""",
            WRAPPERS: f"""GameSchedule season_wrapper_schedule < uid={schedule} >
{{
    myManualEntries
    {{
        GameScheduleManualEntry Test < uid={period} >
        {{
            myActiveTime "2027-03-16 08:00:00 to 2027-04-01 07:59:59"
            myEntries
            {{
                GameScheduleEntrySeasonWrapper Test < uid={period} >
                {{
                    mySeasonWrapper < uid={identity} > = seasonwrapper_y9s1 {identity}
                }}
            }}
        }}
    }}
}}""",
            'seasonwrapper/seasonwrapper_y9s1.mseasonwrapper': f"""SeasonWrapper seasonwrapper_y9s1 < uid={identity} >
{{
    myTitle "guid = #{text}"
    myShortDescription "guid = #{text}"
    myDescription "guid = #{text}"
}}"""}
        for name, source in definitions.items():
            file = self.raw / JUICE / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(source, encoding='utf8')
        loc = self.raw / 'hunter/localization/packages/simplifiedchinese/menus.locpack'
        loc.parent.mkdir(parents=True)
        loc.write_text(text + ',1,测试新季\n', encoding='utf8')
        policy = raw_json(self.policy)
        policy['seasons']['y9s1'] = dict(uid=identity, status='approved', evidence='calendar')
        save(self.policy, policy)
        return identity, schedule

    def test_new_wrapper_missing_and_disabled_slots(self):
        old = load(self.root)
        identity, schedule = self.add_future_schedule()
        export = Export(self.raw)
        self.assertEqual(export.enabled, {schedule})
        source = self.raw / JUICE / ACTIVE
        valid = source.read_text('utf8')
        source.write_text(valid.replace('mySchedule <', 'myIsEnabled FALSE\n        mySchedule <', 1), 'utf8')
        with self.assertRaisesRegex(ValueError, 'active season calendar'):
            list(Export(self.raw).periods())
        source.write_text(valid.replace('schedule ' + schedule, 'schedule ' + identity), 'utf8')
        with self.assertRaisesRegex(ValueError, 'Expected one'):
            calendar.extract(Export(self.raw), admission(self.root), old, MARCH16)
        source.write_text(valid.replace('myDisabledSchedule', 'mySeasonWrapperSchedule').replace('FALSE', 'TRUE'), 'utf8')
        with self.assertRaisesRegex(ValueError, 'Duplicate active schedule slot'):
            list(Export(self.raw).periods())

    def test_new_season_switch_and_same_activity_returns_without_old_raw(self):
        old = load(self.root)
        generate(self.root, check=False)
        original = self.generated()
        identity, schedule = self.add_future_schedule()
        export = Export(self.raw)
        candidate, pending = calendar.extract(export, admission(self.root), old, MARCH16)
        self.assertEqual(pending, [{'role': 'season', 'uid': identity, 'status': 'pending'}])
        self.assertEqual(candidate['seasons']['y9s1']['finish'], instant('2027-04-01'))
        self.assertEqual(candidate['seasons']['y9s1']['start'], old['seasons']['y8s4']['finish'])
        self.assertNotIn(JUICE + old['seasons']['y8s4']['wrapper'], export.paths)
        seasons, _, _ = approved(candidate, admission(self.root))
        self.assertEqual([s['id'] for s in seasons], ['y8s3', 'y8s4'])
        # The new season has no art. A returning event reuses a rule, not its previously opened window.
        new = dict(candidate['seasons']['y9s1'], status='approved')
        occurrence = next(r for r in old['occurrences'].values() if r['definition'] == 'golden-bullet')
        returned = dict(occurrence, id='entry-' + '5'*32, entry_uid='5'*32, group_uid='6'*32, schedule_uid=schedule,
                        seasons=['y9s1'], start=MARCH16, finish=MARCH16 + 86400)
        self.append_batch(seasons={'y9s1': new}, occurrences={returned['id']: returned})
        routes = raw_json(self.config)
        routes['season_pages']['y9s1'] = 'season-y9s1'
        save(self.config, routes)
        page = dict(self.by_id['season-y8s4'], id='season-y9s1', title='赛季/Y9S1 测试新季',
                    related_entity='season:y9s1', source='wiki/pages/seasons/y9s1.wiki')
        module = dict(self.by_id['season-y8s4-data'], id='season-y9s1-data', source='wiki/modules/seasons/y9s1.lua',
                      title='Module:TD2赛季数据/Y9S1', related_entity=None)
        save(self.registry, {'entries': self.entries + [page, module]})
        data, _ = projections(self.root, registry(self.root))
        self.assertEqual(len([r for r in data[EVENTS] if r['definition'] == 'golden-bullet']), 3)
        self.assertEqual(data['season-y9s1-data']['calendar'][0]['rule'], occurrence['rule'])
        self.assertIsNone(data[SEASONS][-1]['image'])
        self.assertEqual(len(generate(self.root, check=False)), 4)
        self.assertEqual(generate(self.root, check=False), [])
        generated = self.generated()
        for key in ['season-y8s4-data', 'event-y8s4-polar-light-data',
                    *('season-y8s4-' + k + '-data' for k in SECTIONS if k != 'calendar')]:
            path = self.by_id[key]['source']
            self.assertEqual(generated[path], original[path])
        self.assertEqual({k: self.snapshots()[k] for k in self.original}, self.original)
        self.assertEqual(self.protected, self.manual.read_bytes())
        sources = {k: v.decode() for k, v in generated.items()}
        sources.update({p.relative_to(self.root).as_posix(): p.read_text('utf8') for p in self.shells})
        address = self.by_id['page-address']['source']
        template = (ROOT / address).read_text('utf8')
        self.assertIn('|season-y8s4=', template)
        sources[address] = template.replace('|season-y8s4=', '|season-y9s1=赛季/Y9S1 测试新季\n|season-y8s4=')
        runtime = LuaBoundary(WikiSubset(ROOT, sources=sources))
        for now, title in [(MARCH16 - 1, PAGES['season-y8s4']), (MARCH16, page['title']), (MARCH16 + 1, page['title'])]:
            card, = visible(home(runtime, '赛季', now), 'td2-home-season-card', 'td2-home-season-off')
            panel, = visible(render(runtime, 'current', now), 'td2-st-current')
            self.assertIn('[[' + title + '|', card.text)
            self.assertIn('[[' + title + '|', panel.text)
        self.assertEqual(home_events(runtime, MARCH16)[0].attrs['aria-label'], '黄金子弹')
        self.assertIn('已归档', render(runtime, 'overview', MARCH16))
        old = render(runtime, 'overview', MARCH16)
        self.assertNotIn('测试新季', nodes(old, 'td2-st-hero')[0].text)
        self.assertIn('测试新季', visible(old, 'td2-st-now')[0].text)
        self.assertNotIn('测试新季', ''.join(n.text for n in visible(old, 'td2-st-era') if n.attrs.get('id')))
        self.assert_y8s4_archived(runtime)
        self.assertEqual([p.attrs['data-state'] for p in nodes(render(runtime, 'current', MARCH16), 'td2-st-era')],
                         ['active'] + ['archived'] * 26)
