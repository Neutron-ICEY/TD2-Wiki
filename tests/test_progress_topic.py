"""Reader topic contract. The generation check separately hashes all live dependencies."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from tools.brand_sets.production import reader_styles
from tools.generation import plan
from tools.identity import ROOT, registry
from tools.progress import inheritance, projection, review
from tools.progress.map import places_with_tasks
from tools.publish import PublishError
from tools.publish.asset_dependencies import AssetDependencies


class ProgressInputTests(unittest.TestCase):
    def test_collectible_inheritance_distinguishes_absent_and_null(self):
        parent = dict(uid='base', subset='ref', name='base')
        child = dict(uid='row', parent='BASE', name='', source='NULLREFERENCE')
        chain = inheritance.lineage(child, {'base': parent}, lambda r: r.get('parent'), lambda r: r['uid'])
        self.assertEqual(inheritance.inherited(chain, 'subset', dict.get), (parent, 'ref'))
        self.assertEqual(inheritance.inherited(chain, 'source', dict.get), (child, 'NULLREFERENCE'))
        self.assertEqual(inheritance.inherited(chain, 'name', dict.get), (child, ''))
        self.assertEqual(inheritance.inherited(chain, 'missing', dict.get), (None, None))
        self.assertIsNone(inheritance.pointer('<uid=' + 'A' * 32 + '> = NULLREFERENCE'))
        self.assertEqual(inheritance.pointer('<uid=' + 'A' * 32 + '> = base ' + 'b' * 32), 'B' * 32)

    def test_cyclic_and_unresolved_parents_are_not_sources(self):
        row = {'uid': 'child', 'parent': 'alias'}
        for lookup in ({}, {'alias': row}):
            with self.assertRaises(ValueError):
                inheritance.lineage(row, lookup, lambda r: r['parent'], lambda r: r['uid'])

    def test_new_identity_is_pending_and_removal_is_never_inferred(self):
        before = {('collectible', 'A'): 1, ('locations', 'B'): 2, ('commendation', 'C'): 0}
        after = {('collectible', 'D'): 1, ('locations', 'B'): 5, ('commendation', 'C'): 0}
        self.assertEqual({r['key']: r['decision'] for r in review.differences(before, after)},
                         {'A': 'retain-history', 'B': 'review', 'D': 'pending'})
        self.assertEqual(before['collectible', 'A'], 1)

    def test_reviewed_bytes_required(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / 'data/progress'
            folder.mkdir(parents=True)
            index = dict(schema_version=1, source_id='test', files=dict.fromkeys(projection.FILES, sha256(b'{}').hexdigest()))
            (folder / 'index.json').write_text(json.dumps(index), 'utf8')
            (folder / 'common.json').write_bytes(b'{"modified":1}')
            with self.assertRaisesRegex(ValueError, 'Unreviewed'):
                projection.load(root)

    def test_manual_target_stops_entire_batch(self):
        rows = [dict(source='wiki/'+key+'.wiki', title=key, namespace=0, ownership=owner, generator='tools.progress')
                for key, owner in [('A', 'generated'), ('B', 'manual')]]
        texts = {r['source']: '{{TD2进度页}}' for r in rows}
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            p = root / rows[0]['source']
            p.parent.mkdir()
            p.write_bytes(b'keep')
            with self.assertRaisesRegex(PublishError, 'ownership'):
                plan(root, texts, dict(entries=rows), dict.fromkeys(texts, projection.OWNER))
            self.assertEqual(p.read_bytes(), b'keep')
            self.assertFalse((root / rows[1]['source']).exists())

    def test_media_links_have_real_dependencies(self):
        video = dict(id='clip', kind='assets', title='File:TD2-Test.webm')
        page = dict(id='topic', source='page.wiki', kind='pages')
        for text in ('[[Media:TD2-Test.webm|播放]]', '[[媒体:TD2-Test.webm]]', '|clip=TD2-Test.webm}}'):
            self.assertEqual(AssetDependencies([page, video], lambda row: text).literal_assets(page), {'clip'})
            with self.assertRaises(PublishError):
                AssetDependencies([page], lambda row: text).literal_assets(page)


class ReviewedTopicTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = projection.load(ROOT)
        cls.rows = projection.inventory(cls.data)
        cls.entries = registry()
        cls.by_id = projection.unique(cls.entries, 'id')

    def test_review_never_collapses_duplicate_records(self):
        bad = dict(self.data, tracks=[self.data['tracks'][0]] * 2)
        with self.assertRaisesRegex(ValueError, 'duplicate uid'):
            review.records(bad)

    def test_cards_and_echoes_have_independent_evidence(self):
        proofs = self.data['provenance']
        inherited = {k for k, r in proofs.items() if r.get('inherited')}
        cards = {k: r['cards'] for k, r in proofs.items() if r.get('cards')}
        self.assertEqual(len(inherited & cards.keys()), 69)
        self.assertEqual(len(cards), 74)
        self.assertEqual(len({q['tag'] for paths in cards.values() for q in paths}), 74)
        for key, paths in cards.items():
            self.assertEqual(self.data['sources'][key]['kind'], 'boss')
            self.assertTrue(any(q['sequences'] and q['table'] and q['item'] and q['npc'] for q in paths))
        echoes = inherited - cards.keys()
        self.assertEqual({self.rows[k]['name'] for k in echoes}, {'课程', '升迁机会'})
        for key in echoes:
            evidence = proofs[key]
            self.assertTrue(evidence['points'] and evidence['echoes'][0]['reward'] and evidence['echoes'][0]['script'])
        self.assertFalse(inherited - self.rows.keys())

    def test_unresolved_sources_are_retained_and_placeholders_stay_out(self):
        self.assertEqual({self.rows[u]['name'] for u in self.rows.keys() - self.data['sources'].keys()},
                         {'神圣誓言', '“飞龙”蜜拉·拉戴克'})
        held = self.data['admission']['withheld']
        self.assertEqual(sum(reason == 'placeholder' for reason in held.values()), 10)
        for uid, proof in self.data['provenance'].items():
            if '/comms_ca07_' in proof['file'] or '/comms_caboss_' in proof['file']:
                self.assertEqual(held[uid], 'placeholder')
                self.assertNotIn(uid, self.rows)

    def test_measured_reward_and_source_changes(self):
        evidence = self.data['completion']
        self.assertEqual(evidence['difficulties'], ['一般', '困难', '挑战', '英雄', '传奇'])
        self.assertEqual((evidence['level'], evidence['directives']), (40, 0))
        self.assertEqual(evidence['measured'], {'credits': 8300, 'xp': 37400})
        self.assertEqual(self.data['common']['completion'], evidence['measured'])
        self.assertEqual(len(evidence['native']), 2)
        parts = [part for group in self.data['collections'] for section in group['groups']
                 for part in section['subsets']]
        self.assertEqual((len(parts), sum(bool(part.get('reward')) for part in parts)), (120, 110))
        for xp in (21800, 46750, None, True):
            reward = dict(credits=8300, xp=xp)
            with self.assertRaisesRegex(ValueError, 'Completion reward'):
                projection.validate(dict(self.data, common=dict(self.data['common'], completion=reward)), self.by_id)
        with TemporaryDirectory() as folder:
            raw = Path(folder)
            evidence = dict(evidence, native={'xp.mreward': sha256(b'original').hexdigest()})
            self.assertEqual(projection.completion_reward(evidence, raw, 8300), {'credits': 8300})
            (raw / 'xp.mreward').write_bytes(b'original')
            self.assertEqual(projection.completion_reward(evidence, raw, 8300), evidence['measured'])
            self.assertEqual(projection.completion_reward(evidence, raw, 8500), {'credits': 8500})
            (raw / 'xp.mreward').write_bytes(b'updated')
            self.assertEqual(projection.completion_reward(evidence, raw, 8300), {'credits': 8300})

    def test_hunt_uses_the_reviewed_season_title_by_uid(self):
        _, full, short = projection.hunt_titles(ROOT)
        self.assertEqual((full, short), ('猎捕行动：沉重真相', '沉重真相'))
        part, = [p for group in self.data['collections'] for section in group['groups']
                 for p in section['subsets'] if p['uid'] == projection.Y6S3_HUNT]
        self.assertEqual((part['name'], part['short']), (full, short))
        self.assertEqual(self.by_id['progress-collectibles-' + part['id']]['title'], '进度/收藏品/通信/' + full)
        self.assertEqual(self.by_id['progress-recordings-' + part['id'] + '-data']['title'],
                         'Module:TD2进度数据/录音/通信/' + full)

    def test_physical_entrances_are_bidirectional_by_uid(self):
        points = projection.unique(places_with_tasks(self.data))
        self.assertEqual(len(points) + sum('region' in s for s in self.data['sources'].values()), 696)
        count = 0
        for group in self.data['tracks']:
            for index, task in enumerate(group['rows'], 1):
                if not task['place']:
                    continue
                count += 1
                p = points[task['place']['uid']]
                self.assertIn(f"{group['id']}-{index}", [p['task'], *(q['anchor'] for q in p.get('other_tasks', []))])
        self.assertEqual(count, 67)
        self.assertEqual(sum(len(p.get('other_tasks', [])) for p in points.values()), 9)

    def test_season_links_only_use_registered_hunts_and_real_anchors(self):
        sources = deepcopy(self.data['sources'])
        projection.link_seasons(ROOT, self.by_id, sources)
        links = [r for r in sources.values() if r.get('page')]
        self.assertEqual(len(links), 127)
        self.assertEqual(sum('anchor' in r for r in links), 103)
        for uid, source in sources.items():
            if source.get('anchor'):
                self.assertEqual(source['anchor'], 'recording-' + uid)
                path = ROOT / self.by_id[source['page'] + '-data']['source']
                self.assertIn(uid, path.read_text('utf8'))

    def test_limited_layers_lookup_the_shared_event_schedule(self):
        layers = [layer for group in self.data['layers'] for layer in group['layers'] if layer.get('page')]
        self.assertEqual({r['id'] for r in layers}, {'polar-light', 'polar-light-bounties'})
        self.assertEqual({r['page'] for r in layers}, {'event-y8s4-polar-light'})
        self.assertFalse(any({'start', 'finish'} & r.keys() for r in layers))
        self.assertIn("mw.loadData('Module:TD2活动日程')", (ROOT / 'wiki/modules/TD2地图.lua').read_text('utf8'))

    def test_only_collectibles_cluster_and_event_markers_are_objectives(self):
        groups = self.data['layers']
        self.assertEqual([g['id'] for g in groups if g.get('cluster') is True], ['collectibles'])
        self.assertFalse(any('fixed' in g for g in groups))
        places = self.data['locations']
        points = [p for p in places if p['layer'] == 'polar-light']
        self.assertEqual(len(points), 20)
        self.assertEqual({p['name'] for p in points}, {'极寒发生器'})
        bounties = [p for p in places if p['layer'] == 'polar-light-bounties']
        self.assertCountEqual([p['name'] for p in bounties], ['诡异火光', '冷链货物', '冰冷现金'])
        self.assertEqual({p['region'] for p in points + bounties}, {'manhattan'})
        self.assertEqual({p['uid'] for p in places}, self.data['evidence'].keys())
        self.assertTrue(all(self.data['evidence'][p['uid']][0].endswith('winterevent_device.mscript') for p in points))
        for uid in ('E90DD4F36B054A7A000F02297612081C', 'E90DD4F36B054A7A000F022A73DCC8B5',
                    'E90DD4F36B054A7A000F022BCFA2A84D'):
            self.assertNotIn(uid, self.data['evidence'])

    def test_approved_video_quantizer_is_optional_and_bounded(self):
        self.assertIsNone(projection.vp9_limit({}))
        self.assertEqual(projection.vp9_limit({'vp9_qmax': 42}), 42)
        for bad in (0, 64, -1, '42', None, True, 12.5):
            with self.assertRaisesRegex(ValueError, 'Invalid VP9'):
                projection.vp9_limit({'vp9_qmax': bad})

    def test_bilingual_media_and_native_audio(self):
        self.assertEqual(len(self.data['recordings']), 988)
        clips = self.data['videos']
        self.assertEqual(len(clips), 17)
        self.assertEqual(sum(len(r['turns']) for r in clips.values()), 273)
        matches = json.loads((ROOT / 'data/progress/exports.json').read_bytes())['subtitle_matches']
        for uid, match in matches.items():
            entry = clips[uid]
            self.assertEqual(entry['frames'], match['frames'])
            self.assertEqual(entry['bink_sha256'], match['bink_sha256'])
            self.assertEqual(entry['subtitle_source']['sha256'], match['sha256'])
            self.assertEqual(entry['subtitle_source']['reference'], match['movie'])
        uid = next(iter(clips))
        for key, value in [('bytes', 9961473), ('english_pcm_sha256', ''), ('frames', 1), ('subtitle_source', None)]:
            bad = dict(self.data, videos={**clips, uid: {**clips[uid], key: value}})
            with self.assertRaisesRegex(ValueError, 'Wrong video'):
                projection.validate(bad, self.by_id)

    def test_specialist_scout_exports_agree_with_season_recordings(self):
        scouts = json.loads((ROOT / 'data/seasons/y8s4-audio.json').read_bytes())['tracks']
        self.assertEqual(len(scouts), 10)
        for uid, original in scouts.items():
            track = self.data['recordings'][uid]
            self.assertEqual(track['content_sha256'], original['content_sha256'])
            self.assertEqual([name for number, name in track['lines']],
                             [Path(row['file']).with_suffix('.wem').name for row in original['sources']])
        clips = dict(self.data['recordings'])
        clips[uid] = dict(clips[uid], lines=[])
        with self.assertRaisesRegex(ValueError, 'Unresolved voice event'):
            projection.validate(dict(self.data, recordings=clips), self.by_id)

    def test_missing_or_inverted_subtitles_are_rejected(self):
        for cue in (dict(at=2, stop=1, zh='试', en='Test'), dict(at=1, stop=2, zh='', en='Test')):
            with self.assertRaisesRegex(ValueError, 'timeline'):
                projection.check_cues('test', dict(turns=[cue], duration=2), False)

    def test_reader_topics_have_separate_roots_and_resources(self):
        manifest = json.loads((ROOT / 'publishing/reader-editor-production.json').read_bytes())
        assets = json.dumps(manifest)
        for topic, module, attr in [('进度', 'Progress', 'progress'), ('地图', 'Map', 'map')]:
            shell = (ROOT / ('wiki/templates/TD2' + topic + '页.wiki')).read_text('utf8')
            code = (ROOT / ('wiki/modules/TD2' + topic + '.lua')).read_text('utf8')
            self.assertNotIn('#html:', shell)
            self.assertNotIn('<style', shell)
            sheets = reader_styles(manifest['resource_naming'])
            self.assertEqual([r['file'] for r in sheets],
                             ['TD2Reader.css', 'TD2Topic.css', 'TD2Comms.css', 'TD2Picker.css',
                              'TD2Progress.css', 'TD2Map.css'])
            self.assertIn('ui/' + attr + '/' + attr + '.css', {r['source'] for r in sheets})
            self.assertNotIn('TD2赛季', shell)
            self.assertNotIn('td2-season-topic', shell)
            self.assertIn("'data-" + attr + "'", code)
            self.assertNotIn('data-season-section', code)
            self.assertIn('Gadget:TD2' + module + '.js', assets)
            self.assertIn('ui/' + attr + '/' + attr + '.js', assets)
        progress_css = (ROOT / 'ui/progress/progress.css').read_text('utf8')
        self.assertNotIn('.pg-cards', progress_css, 'This root is shared with Map')
        self.assertIn('[data-progress] .pg-total', progress_css)
        season = (ROOT / 'ui/seasons/sections.js').read_text('utf8')
        self.assertNotIn('initProgress', season)
        self.assertNotIn('initMap', season)

    def test_generation_is_reproducible_with_declared_owners(self):
        outputs = projection.project(ROOT, self.entries, deepcopy(self.data))
        self.assertEqual(outputs, projection.project(ROOT, self.entries, deepcopy(self.data)))
        self.assertEqual(len(outputs), 195)
        for key, (path, title, text) in outputs.items():
            row = self.by_id[key]
            self.assertEqual((row['source'], row['title'], row['ownership']), (path, title, 'generated'))
            self.assertEqual(row['generator'], 'tools.progress.map' if key.startswith('map') else 'tools.progress')
            self.assertTrue(row['change_reason'])
            self.assertEqual((ROOT / path).read_bytes(), text.encode('utf8'), key)
