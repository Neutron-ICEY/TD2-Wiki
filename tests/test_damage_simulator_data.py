"""Portable checks of the committed-input contract, without a Hunter installation."""
import hashlib
import json
from pathlib import Path
import unittest
from unittest.mock import patch, sentinel

ROOT = Path(__file__).resolve().parents[1]


def read(relative):
    return json.loads((ROOT / relative).read_bytes())


class LabPortTests(unittest.TestCase):
    def test_windows_exclusive_listener_uses_next_loopback_port(self):
        from tools.damage_simulator import lab
        denied = PermissionError()
        denied.winerror = 10013
        with patch.object(lab, 'build', return_value=set()), patch.object(
                lab, 'ThreadingHTTPServer', side_effect=[denied, sentinel.server]) as bind:
            self.assertIs(lab.server(8767), sentinel.server)
        self.assertEqual([call.args[0] for call in bind.call_args_list],
                         [('127.0.0.1', 8767), ('127.0.0.1', 8768)])


    def test_wiki_calculator_retries_only_an_occupied_port(self):
        from tools.damage_simulator import wiki_ui
        denied = PermissionError()
        denied.winerror = 10013
        with patch.object(wiki_ui, 'build', return_value=set()), patch.object(
                wiki_ui, 'ThreadingHTTPServer', side_effect=[denied, sentinel.server]) as bind:
            self.assertIs(wiki_ui.server(8767), sentinel.server)
        self.assertEqual([call.args[0] for call in bind.call_args_list],
                         [('127.0.0.1', 8767), ('127.0.0.1', 8768)])

    def test_wiki_preview_distinguishes_idle_disconnect_from_response_error(self):
        from tools.damage_simulator import wiki_ui
        handler = object.__new__(wiki_ui.StaticWikiSim)
        handler.close_connection = False
        with patch.object(wiki_ui.SimpleHTTPRequestHandler, 'handle_one_request', side_effect=ConnectionResetError):
            handler.handle_one_request()
        self.assertTrue(handler.close_connection)

        def interrupted():
            handler.raw_requestline = b'GET /threat/ HTTP/1.1'
            raise ConnectionResetError

        with patch.object(wiki_ui.SimpleHTTPRequestHandler, 'handle_one_request', side_effect=interrupted):
            with self.assertRaises(ConnectionResetError):
                handler.handle_one_request()


class ThreatProjectionTests(unittest.TestCase):
    def test_preview_includes_deployment_files(self):
        from tools.damage_simulator import wiki_ui
        manifest, files, _ = wiki_ui.build_asset_manifest()
        for group, ref in wiki_ui.WEAPON_CLASS_ICONS.items():
            source = manifest['ui']['weaponClass:' + group]
            self.assertIn(source, files)
            self.assertIn('TD2-UI-WeaponClass', source)
            self.assertNotIn('ammo:' + group, manifest['ui'])
        expected = self.deployment_icons()
        self.assertEqual(manifest['deployments'], expected)
        self.assertTrue(set(expected.values()) <= files)

    @staticmethod
    def deployment_icons():
        symbols = {'decoy': 'Decoy-HolographicDistraction', 'turret': 'Turret-Assault', 'drone': 'Drone-Striker'}
        return {key: f'assets/skills/TD2-Skill-Symbol-{symbol}-Icon.png' for key, symbol in symbols.items()}

    def test_deployment_icons_use_registered_skill_files_in_huiji(self):
        from tools.damage_simulator.huiji.art import registered_files
        expected = self.deployment_icons()
        files = registered_files({'deployments': expected, 'armorPicker': []}, read('publishing/registry.json')['entries'])
        self.assertEqual({name: entry['source'] for name, entry in files.items()}, {Path(p).name: p for p in expected.values()})

    def test_calculators_only_use_registered_artwork(self):
        from tools.damage_simulator.huiji.art import registered_files
        entries = read('publishing/registry.json')['entries']
        sources = {e['id']: e['source'] for e in entries if e['kind'] == 'assets'}
        catalog = read('data/damage-simulator/prototypes.json')
        gear = read('data/equipment/gear-art.json')
        self.assertEqual(len(gear), 571)
        self.assertNotIn('40EFA9D56A9ECB1E000395BAEE0D0B53', gear)
        self.assertIn('BFAAA1FC5E2073C30006D283723D0A21', gear)
        self.assertEqual({uid: art['asset_ref'] for uid, art in gear.items()},
                         {uid: item['asset_ref'] for uid, item in catalog['items'].items()
                          if item['layoutType'] != 'Weapon'})
        self.assertEqual(len({sources[art['asset_ref']] for art in gear.values()}), 530)
        refs = {item['asset_ref'] for item in catalog['items'].values()}
        for sprite in catalog['sprites'].values():
            ref, = sprite['asset_refs']
            refs.add(ref)
        manifest = {'prototypeAssets': {ref: sources[ref] for ref in refs}, 'armorPicker': []}
        files = registered_files(manifest, entries)
        self.assertEqual({file['id'] for file in files.values()}, refs)
        self.assertFalse(any('Atlas' in name for name in files))
        manifest['ui'] = {'star': 'assets/unknown.png'}
        with self.assertRaisesRegex(ValueError, 'Unregistered'):
            registered_files(manifest, entries)

    def test_bound_catalogs_require_no_native_files(self):
        from tools.damage_simulator import threat_catalog as threat
        with patch.object(threat, 'SKILL_RECORDS') as records:
            threat.validate_shared_projection()
            records.read_bytes.assert_not_called()

    def test_threat_device_cadence_and_audited_weapon_bindings(self):
        catalog = read('data/damage-simulator/threat.json')['data']
        self.assertEqual(set(catalog['devices']), {'turret', 'drone'})
        for kind, burst, aim, nodes in [('turret', [2.5, 2.5], [.2, .2], [25901, 25934]),
                                        ('drone', [1, 4], [.1, .5], [25694])]:
            cadence = catalog['devices'][kind]['cadence']
            self.assertEqual((cadence['burst'], cadence['aim'], cadence['nodes']), (burst, aim, nodes))
            self.assertNotIn('pause', cadence)
        for key, uid, base, binding in [
            ('turret', '96C6A7A35B9F5B1D001F5AC93B9552B4', -1000, ('6B33C8FE59FB37BF0000D398B3315E02', 80, 750)),
            ('drone', '96C6A7A35B9D2003001D121A2117B4B2', -800, ('6B33C8FE59FB37C80000D3CA199D42A1', 100, 950))]:
            d = catalog['devices'][key]
            self.assertEqual((d['uid'], d['myAddedBaseThreat']), (uid, base))
            w = d['weapon']
            self.assertEqual((w['uid'], w['W'], w['rpm']), binding)
            self.assertTrue(w['myCausesDetectionHit'])
            self.assertEqual((w['event'], w['myDetectionSoundType']), ('FullAutoFireEvent', 'WeaponAssaultRifle'))

    def test_threat_device_tiers_match_skill_records(self):
        from tools.damage_simulator import threat_catalog as threat
        threat.validate_projection()
        skills = read('data/skills/records.json')
        catalog = read('data/damage-simulator/threat.json')['data']
        self.assertEqual(catalog['skillsRevision'], hashlib.sha256(threat.SKILL_RECORDS.read_bytes()).hexdigest())
        for d in catalog['devices'].values():
            panel, = [v['stats'] for f in skills['families'].values() for v in f['variants'] if v['uid'] == d['skillUid']]
            for i, attr in enumerate(panel['attributes']):
                field = skills['attributes'][attr]['key'].split('_')[-2]
                if field in ('duration', 'damage'):
                    self.assertEqual([t[field] for t in d['tiers']], [row[i] for row in panel['values']['pve']])

    def test_threat_profiles_cover_representative_ranks_and_thrower_growth(self):
        from tools.damage_simulator import threat_catalog as threat
        db = read('data/damage-simulator/combat.json')['data']
        data = read('data/damage-simulator/threat.json')['data']
        preset = threat.thrower_preset(db)
        self.assertEqual(data['thrower'], preset)
        uids, combinations = threat.npc_bindings(db, preset)
        self.assertEqual((len(uids), combinations), (21, 167))
        self.assertEqual([profile['uid'] for profile in data['profiles']], uids)
        self.assertEqual([db['npcs'][uid]['native'] for uid in
                          (preset['uid'], preset['legendaryUid'], preset['legendaryNamed']['uid'])],
                         ['bla_thrower', 'leg_thrower', 'leg_thrower_named'])
        for profile in data['profiles']:
            self.assertTrue(profile['base'] and profile['action'])
            for field in ('myInVisionConeBaseThreat', 'myExposedInCoverBaseThreat', 'myFlankingBaseThreat',
                          'myFlankedBaseThreat', 'myAllyKilledActionThreat', 'mySkillBaseThreat', 'myActionThreatDecayRate'):
                self.assertIn(field, profile['fields'])
        growth = preset['legendaryNamed']['profile']
        del db['profiles'][growth]['cases']['40/5/4']
        with self.assertRaisesRegex(ValueError, '40/5/4 growth: thrower/Named'):
            # Several archetypes share this progression. Exercise the thrower in isolation.
            threat.npc_bindings({**db, 'representatives': {}}, preset)

    def test_reject_bad_digest_stale_binding_and_missing_profile(self):
        from tools.damage_simulator import threat_catalog as threat
        raw = threat.DEST.read_bytes()
        data = json.loads(raw)['data']
        stale = {**data, 'combatRevision': '0' * 64}
        missing = {**data, 'profiles': data['profiles'][:-1]}
        stale_thrower = {**data, 'thrower': {**data['thrower'], 'legendaryUid': data['thrower']['uid']}}
        for body, error in [(raw.replace(b'ThreatPerBullet', b'tampered'), 'checksum'),
                            (threat.serialize(stale), 'revision mismatch'),
                            (threat.serialize({**data, 'skillsRevision': ''}), 'revision mismatch'),
                            (threat.serialize({**data, 'skillsRevision': '0' * 64}), 'revision mismatch'),
                            (threat.serialize({**data, 'devices': {}}), 'Incomplete'),
                            (threat.serialize(missing), 'Incomplete'),
                            (threat.serialize(stale_thrower), 'Incomplete')]:
            with self.subTest(error=error), patch.object(threat, 'DEST') as source:
                source.read_bytes.return_value = body
                with self.assertRaisesRegex(ValueError, error):
                    threat.validate_shared_projection()


class DamageDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = read('data/damage-simulator/projection.json')['data']
        cls.basis = read(cls.data['evidence']['selection'])
        cls.scope = read('docs/damage-simulator/scope.json')

    def test_all_scope_decisions_and_additions(self):
        features = self.scope['features']
        groups = dict(I=5,B=8,W=11,H=15,E=23,C=8,T=6,N=3,O=11,V=3)
        ids = {f'{k}{i:02}' for k,v in groups.items() for i in range(1,v+1)}
        self.assertEqual(len(features),93)
        self.assertEqual(ids,{r['id'] for r in features})
        self.assertEqual(len(self.scope['productCapabilities']),6)
        self.assertEqual({r['id'] for r in features if r['roadmap']=='deferred'},
                         {'H15','E20','E21','E23','N01','N02','N03'})
        for r in features:
            self.assertTrue(all(r[k] for k in ('name','researchPriority','researchBasis','study','delivery',
                                                'current','extension','evidenceLimits','acceptance')))
            self.assertTrue(all(d['id'] in ids for d in r['dependencies']))
        self.assertEqual(self.scope['build'],self.data['build'])

    def test_projection_fingerprints_and_input_versions(self):
        d, basis = self.data, self.basis
        from tools.damage_simulator.__main__ import BUILD_MODULE, build_module
        self.assertEqual(BUILD_MODULE.read_bytes(), build_module(d['build']))
        self.assertEqual((d['build'],d['generation']),(basis['build'],basis['generation']))
        self.assertEqual(d['units']['time'],'us')
        self.assertEqual(d['units']['reload'],'ms')
        self.assertEqual(set(d['evidence']['native']['batches']),{basis['sourceId']})
        for path, digest in {**d['evidence']['files'],d['evidence']['selection']:d['evidence']['selectionSha256']}.items():
            self.assertEqual(hashlib.sha256((ROOT/path).read_bytes()).hexdigest(),digest,path)
        for name,expected in basis['formulas'].items():
            actual = d['formulas'][name]
            self.assertEqual(actual['uid'],expected['uid'])
            self.assertEqual(hashlib.sha256(actual['base'].encode()).hexdigest(),expected['sha256'])

    def test_talent_parameters_have_scope_and_ordinary_models_have_sources(self):
        d=self.data
        for w in d['weapons']:
            if not w['unsupported']:
                self.assertTrue(w['generationSources'] and w['lineage'] and w['range'])
                self.assertEqual(w['quality'],'Orange')
                self.assertIsNotNone(w['preAffixVolley'])
        self.assertEqual(len(d['talents']),sum(len(uids) for uids in self.basis['talentSources'].values()))
        for t in d['talents']:
            self.assertEqual(t['layers'][0]['uid'],t['uid'])
            self.assertEqual(t['execution'],'unimplemented')
        self.assertEqual(set(d['evidence']['research']),set(self.basis['research']))
