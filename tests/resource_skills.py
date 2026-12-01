import json
from pathlib import Path
import unittest

from tools.skills.catalog import collect, digest, encode
from tools.skills.maintenance import enroll

ROOT = Path(__file__).resolve().parents[1]


class InstalledSkillResources(unittest.TestCase):
    def test_installed_sources_regenerate_reviewed_record_media_and_preserve_manual_pages(self):
        records,media = collect(ROOT)
        self.assertEqual(encode(records),(ROOT/'data/skills/records.json').read_bytes())
        registry_file=ROOT/'publishing/registry.json'
        registry=json.loads(registry_file.read_bytes())
        writes=enroll(records,media,registry,ROOT)
        self.assertEqual(encode(registry),registry_file.read_bytes())
        self.assertFalse(any(p.startswith('wiki/pages/') for p in writes))
        for name,data in writes.items():
            self.assertEqual(digest((ROOT/name).read_bytes()),digest(data),name)
