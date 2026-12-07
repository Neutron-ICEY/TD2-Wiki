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
