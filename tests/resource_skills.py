import json
import re
from pathlib import Path
import unittest

from tools.skills.attachments import roll_values
from tools.skills.projection import display, unit
from tools.skills.catalog import collect, digest, encode
from tools.skills.maintenance import enroll

ROOT = Path(__file__).resolve().parents[1]


class InstalledSkillResources(unittest.TestCase):
    def test_native_qa_level_40_orange_skill_mod_samples(self):
        records=json.loads((ROOT/'data/skills/records.json').read_bytes())
        attrs,settings=records['attributes'],records['attachments']
        models={Path(m['source']).stem:m for f in records['families'].values() for s in f['sockets'] for m in s['mods']}
        script=ROOT/'resources/game/current/raw_files/hunter/console scripts/ninc/ninc01_all_skillsandsmods.txt'
        # QA labels predate the English dictionary spelling of Health on Smart Cover.
        def label(text):
            return re.sub('[^a-z]','',text.lower())
        pattern=re.compile(r'^Rogue\.Item\.SpawnInInventory\.RandomSeed (\S+) -?\d+ Orange 40\.999 \d+ \d+ \d+\s*//(.+?) \+([\d.]+)(%?)(?:\s.*)?$')
        samples=0
        for line in script.read_text('utf8').splitlines():
            match=pattern.fullmatch(line)
            if not match:
                continue
            model,attribute,amount,suffix=match.groups()
            wanted={'zonehealth':'health'}.get(label(attribute),label(attribute))
            ranges=roll_values(models[model.lower()]['qualities']['Orange'],'Orange',settings)
            uid,=[u for u in ranges if label(attrs[u]['label']['en'])==wanted]
            with self.subTest(model=model,attribute=attribute):
                self.assertEqual(float(display(ranges[uid][1],attrs[uid])),float(amount))
                self.assertEqual(unit(attrs[uid]),suffix)
            samples+=1
        self.assertEqual(samples,72)

    def test_red_phoenix_skins_use_original_bytes_and_rgb(self):
        from PIL import Image
        data=json.loads((ROOT/'data/skills/records.json').read_bytes())
        assets={r['id']:ROOT/r['source'] for r in json.loads((ROOT/'publishing/registry.json').read_bytes())['entries'] if r['kind']=='assets'}
        phoenix={'skill-skin-skill-skin-shield-shd','skill-skin-skill-skin-drone-shd'}
        names=[s['name']['zh'] or s['name']['embedded'] for f in data['families'].values() for s in f['skins'] if s['asset_ref'] in phoenix]
        self.assertCountEqual(names,['精英特工外观','国土战略局外观','赛博朋克 - 无人机','Retro - Drone'])
        for uid in phoenix:
            media=data['media'][uid]
            source=ROOT/'resources/game/current'/media['source']
            self.assertEqual(assets[uid].read_bytes(),source.read_bytes())
            with Image.open(assets[uid]) as image:
                red,green,blue,alpha=image.convert('RGBA').getextrema()
                self.assertGreater(red[1],200)
                self.assertEqual((green,blue,alpha),((0,0),(0,0),(255,255)))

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
