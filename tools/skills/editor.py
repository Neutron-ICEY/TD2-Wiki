"""Build editable note identities from the same projected rows the Reader can display."""
import json
import os
from pathlib import Path

from tools.equipment.lua import LuaBoundary
from tools.equipment.wikitext import WikiSubset


def note_catalog(root):
    boundary = LuaBoundary(WikiSubset(root))
    families = boundary.lua.globals().require('Module:TD2技能映射')
    catalog = {}
    for key,family in sorted(families.items()):
        fields = [dict(id=family['tier_note_id'],mode='通用',name='技能分阶')]
        for _,slot in sorted(family['mods'].items()):
            for _,attr in sorted(slot['attributes'].items()):
                if attr['note_id']:
                    fields.append(dict(id=attr['note_id'],mode='通用',name=attr['name']))
        for i in range(1, len(family['variants']) + 1):
            variant = family['variants'][i]
            uid, name = variant['id'], variant['name']
            fields.append(dict(id=uid,mode='通用',name=name))
            for mode in ('PvE', 'PvP'):
                fields.append(dict(id=uid, mode=mode, name=name))
                seen = set()
                rows = variant['modes'][mode.lower()]['talents']
                for tier in range(1, len(rows) + 1):
                    for j in range(1, len(rows[tier]) + 1):
                        talent = rows[tier][j]
                        if talent['id'] not in seen:
                            seen.add(talent['id'])
                            fields.append(dict(id=uid+'-'+talent['id'], mode=mode, name=name+' · '+talent['name']))
        catalog[key] = dict(template='技能信息', title=family['name'], talents=fields)
    return catalog


if __name__ == '__main__':
    root = Path.cwd()
    if (root/'.cache/python').is_dir():
        os.environ.setdefault('TD2_LUA_TEST_PATH', str(root/'.cache/python'))
    print(json.dumps(note_catalog(root), ensure_ascii=False))
