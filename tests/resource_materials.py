"""Check the distributed catalogue and every displayed image against current native currencies."""
import hashlib
import json
import unittest

from tools.identity import ROOT, registry
from tools.resource_topic.__main__ import CATALOG, extract, project


class MaterialResourceTests(unittest.TestCase):
    def test_current_currencies_and_displayed_sprite_pixels(self):
        from PIL import Image

        current, icons = extract()
        stored = json.loads(CATALOG.read_bytes())
        for key in current.keys() | stored.keys():
            with self.subTest(field=key):
                self.assertEqual(current[key], stored[key])
        data, assets = project(current)
        entries = registry(ROOT)
        expected = next(row['asset_relationships'] for row in entries if row['id'] == 'resource-data')
        self.assertEqual(assets, expected)
        files = {row['title']: row for row in entries if row['namespace'] == 6}
        items = [item for group in data['groups'] for item in group['items']]
        self.assertCountEqual((item['uid'] for item in items), (row['uid'] for row in current['materials']))
        for item in items:
            with self.subTest(uid=item['uid'], name=item['name']):
                sprite = icons[item['uid']]
                self.assertEqual(sprite['status'], 'cut')
                asset = files['File:' + item['icon']]
                path = ROOT / asset['source']
                self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), asset['content_sha256'])
                # Existing PNGs can use different compression for identical pixels.
                with Image.open(path) as image:
                    self.assertEqual(image.size, sprite['image'].size)
                    self.assertEqual(image.convert('RGBA').tobytes(), sprite['image'].tobytes())
