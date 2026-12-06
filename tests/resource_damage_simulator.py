"""Targeted regeneration and native readback on an installed maintenance checkout."""
from copy import deepcopy
import json
from pathlib import Path
import unittest

from tools.damage_simulator.__main__ import BASIS, OUTPUT, RAW, collect, formula_index, serialize


class InstalledCombatDataTests(unittest.TestCase):
    def test_regeneration_is_identical_twice_and_matches_saved_bytes(self):
        first = serialize(collect())
        self.assertEqual(first,OUTPUT.read_bytes())
        self.assertEqual(serialize(collect()),first)

    def test_formula_evidence_exact_uid_and_branch_drift(self):
        basis = json.loads(BASIS.read_bytes())
        formulas = json.loads(OUTPUT.read_bytes())['data']['formulas']
        dictionary = {k.lower():[deepcopy(v)] for k,v in formulas.items()}
        for formula in formulas.values():
            lines = (RAW/formula['source']).read_text('utf-8-sig').splitlines()
            self.assertIn(formula['uid'].lower(),lines[formula['line']-1].lower())
        formula_index(dictionary,basis)
        dictionary['clipsizefinal'][0]['branches'].reverse()
        with self.assertRaisesRegex(ValueError,'ClipSizeFinal'):
            formula_index(dictionary,basis)
