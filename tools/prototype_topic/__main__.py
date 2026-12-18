"""Project the prototype catalogue into the Wiki data module used by the 原型 article.

Only ``wiki/modules/TD2原型数据.lua`` is written. All inputs are validated and the
whole module is rendered before the file is touched; ``check`` compares without writing.
"""
import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from tools.equipment.prototypes.localization import display_text  # noqa: E402
from tools.equipment.prototypes.values import display  # noqa: E402
from tools.identity import registry  # noqa: E402
from tools.search_index import search_index  # noqa: E402

CATALOG = ROOT / 'data/equipment/prototypes.json'
UPDATES = ROOT / 'data/game-updates.json'
TARGET = ROOT / 'wiki/modules/TD2原型数据.lua'

# Layout type/subType are native enums; the Wiki labels follow the official menu terms
# already used by the equipment and weapon indices.
TYPE_LABELS = {'Weapon': '武器', 'BrandSet': '品牌装备', 'GearSet': '装备组', 'Any': '通用'}
SUBTYPE_LABELS = {
    'AssaultRifle': '突击步枪', 'SubMachinegun': '冲锋枪', 'LightMachinegun': '轻机枪', 'Rifle': '步枪',
    'MarksmanRifle': '射手步枪', 'Shotgun': '霰弹枪', 'Pistol': '手枪',
    'BodyArmor': '护甲', 'Backpack': '背包', 'Mask': '面具', 'Gloves': '手套', 'Holster': '枪套', 'Kneepad': '护膝',
}
# Filter groups only bundle the official source hints; every row still shows the hint itself.
SOURCE_GROUPS = [
    ('Schematic_Source_Starter_Pack', 'starter', '方案入门包'),
    ('Schematic_Source_Talents_', 'talent', '天赋方案贮藏箱'),
    ('Schematic_Source_Pool_Advanced_', 'advanced', '高级方案贮藏箱'),
    ('Schematic_Source_Pool_Experimental_', 'experimental', '实验性方案贮藏箱'),
    ('Schematic_Source_Completion_Guaranteed_', 'mission', '任务奖励'),
]
COLOR = re.compile(r'<color name="?([a-z_]+)"?>(.*?)</color>', re.S)


def lua(value, indent='', depth=0):
    """Nested containers below the row level are written on one line to keep the module compact."""
    if value is None:
        return 'nil'
    if isinstance(value, bool):
        return 'true' if value else 'false'
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        parts = [lua(v, indent + '  ', depth + 1) for v in value]
    else:
        parts = [(k if re.fullmatch(r'[A-Za-z_]\w*', k) else '[' + json.dumps(k, ensure_ascii=False) + ']')
                 + ' = ' + lua(v, indent + '  ', depth + 1) for k, v in value.items() if v is not None]
    if not parts:
        return '{}'
    if depth >= 2:
        return '{' + ', '.join(parts) + '}'
    inner = indent + '  '
    return '{\n' + ''.join(inner + part + ',\n' for part in parts) + indent + '}'


def rich(text):
    """Official rich text → Reader spans. Unknown colour names keep the emphasis colour."""
    text = text.replace('\r\n', '\n')
    return COLOR.sub(lambda m: '<span class="td2-text-orange">' + m[2] + '</span>', text)


def file_titles(entries):
    return {e['id']: e['title'].split(':', 1)[1] for e in entries if e.get('namespace') == 6}


def sprite_file(db, sprite, files):
    refs = (db['sprites'].get(sprite) or {}).get('asset_refs') or []
    titles = [files[r] for r in refs if r in files]
    return titles[0] if titles else None


def number(raw, uid, db):
    definition = db['attributes'][uid]
    text = display(raw, definition)
    return text + ('%' if definition['bonus'] == 'Percentage' else '')


def label(db, uid):
    result = display_text(db, uid)
    if not result['text']:
        raise ValueError('Attribute without display name: ' + uid)
    return result['text']


def augments(db, files):
    rows = []
    for uid, augment in db['augments'].items():
        params = augment['branches']['default']['parameters']
        values = []
        for p in params:
            shown = p['displayValues']
            values.append(shown[0] if len(set(shown)) == 1 else shown[0] + '–' + shown[-1])
        text = rich(augment['description']['zh'])
        if '<img' in text:
            text = text.replace('<img src=hunter/baked/ui/loose_images/ui_player_defense.dds>',
                                '[[File:' + files['td2-state-blue'] + '|24x24px|link=|alt=防御核心]]')
            if '<img' in text:
                raise ValueError('Unmapped native augment icon: ' + uid)
        text = re.sub(r'\{(\d+)\}', lambda m: values[int(m[1])], text)
        if re.search(r'\{\d+\}', text):
            raise ValueError('Unfilled placeholder in ' + uid)
        main = params[0]
        icon = sprite_file(db, augment['sprite'], files)
        if not icon:
            raise ValueError('Augment icon is not registered: ' + uid)
        rows.append(dict(uid=uid, name=augment['name']['zh'], nameEn=augment['name']['en'], icon=icon,
                         description=text, levelLabel=label(db, main['attribute']), levels=list(main['displayValues']),
                         levelUnit='%' if db['attributes'][main['attribute']]['bonus'] == 'Percentage' else ''))
    return rows


def source_rows(db):
    infos = db['system']['sourceInfo']
    out = {}
    for uid, info in infos.items():
        text = display_text(db, info['text'])
        if not text['text']:
            raise ValueError('Source hint without text: ' + uid)
        groups = [key for prefix, key, _ in SOURCE_GROUPS for tag in info['tags'] if tag.startswith(prefix)]
        if len(set(groups)) != 1:
            raise ValueError('Source hint outside the known groups: ' + uid)
        group = [groups[0]]
        # 任务奖励的官方提示同时说明可从高级方案贮藏箱随机掉落，筛选时两组都应命中。
        if groups[0] == 'mission':
            if '高级' not in text['text']:
                raise ValueError('Mission hint without the advanced cache fallback: ' + uid)
            group.append('advanced')
        out[uid] = dict(text=text['text'], machine=text['status'] != 'official', groups=group)
    return out


def layouts(db, files):
    sources = source_rows(db)
    talents = db['replacementTalents']
    rows = []
    for uid, layout in db['layouts'].items():
        name = display_text(db, layout['name'])
        if name['status'] != 'official':
            raise ValueError('Schematic without official zh name: ' + uid)
        scope = TYPE_LABELS[layout['type']]
        if layout['subType'] != 'Any':
            scope += '·' + SUBTYPE_LABELS[layout['subType']]
        effects = []
        for r in layout['add']:
            effects.append(dict(op='add', attribute=label(db, r['attribute']), value='+' + number(r['pve'], r['attribute'], db)))
        for r in layout['replace']:
            # A replacement writes into the item's own slot. For flat-valued attributes the
            # in-game scaling of that native value is not established, so no number is shown.
            flat = db['attributes'][r['attribute']]['bonus'] == 'FlatValue'
            effects.append(dict(op='replace', attribute=label(db, r['attribute']),
                                value=None if flat else number(r['pve'], r['attribute'], db)))
        for r in layout['replaceValues']:
            effects.append(dict(op='ratio', value=display(r['pve'], dict(bonus='Percentage', unit='Value', rounding='None', decimals=0)) + '%'))
        talent = None
        if layout['replaceTalent']:
            t = talents[layout['replaceTalent']]
            talent = dict(uid=layout['replaceTalent'], name=display_text(db, t['name'])['text'],
                          icon=sprite_file(db, t.get('sprite'), files))
        icon = sprite_file(db, layout['sprite'], files)
        if not icon:
            raise ValueError('Schematic icon is not registered: ' + uid)
        hints = list(layout['sourceInfo'])
        missing = [s for s in hints if s not in sources]
        if missing:
            raise ValueError('Unknown source hint ' + missing[0] + ' in ' + uid)
        rows.append(dict(uid=uid, name=name['text'], nameEn=layout['name']['en'], icon=icon,
                         type=layout['type'], subType=layout['subType'], scope=scope,
                         kind='talent' if talent else 'attribute', expertise=layout['minExpertise'],
                         effects=effects, talent=talent, sources=hints))
    order = {'Weapon': 0, 'BrandSet': 1, 'GearSet': 2, 'Any': 3}
    rows.sort(key=lambda r: (order[r['type']], r['subType'] != 'Any', r['subType'], r['kind'] != 'attribute',
                             r['expertise'], r['name']))
    return rows


def build():
    db = json.loads(CATALOG.read_text(encoding='utf-8'))
    updates = json.loads(UPDATES.read_text(encoding='utf-8'))
    build_id = db['build']
    files = file_titles(registry(ROOT))
    system = db['system']
    data = dict(
        build=build_id, version=updates[build_id]['version'],
        system=dict(upgradeCost=system['upgradeCost'], augmentChangeCost=system['changeAugmentCosts'][0],
                    layoutChangeCost=system['changeLayoutCost'], levelCosts=system['levelCosts'],
                    levelXp=system['xp']['requiredForNextLevel'], maxLevel=int(system['xp']['myPrototypeMaxLevel']),
                    minItemLevel=system['minItemLevel'], terminalChances=system['terminalChanceSettings']),
        sourceGroups=[dict(key=k, label=v) for _, k, v in SOURCE_GROUPS],
        sources=source_rows(db),
        augments=augments(db, files), layouts=layouts(db, files))
    # Pinyin readings for the searchable schematic labels, from the shared Wiki search index.
    labels = {r['uid']: [r['name']] + [e['attribute'] for e in r['effects'] if e.get('attribute')]
              + ([r['talent']['name']] if r['talent'] else []) for r in data['layouts']}
    data['readings'] = search_index(labels)['readings']
    head = ('-- 由 python -m tools.prototype_topic 从 data/equipment/prototypes.json 与 Registry 生成，勿手改。\n'
            '-- build ' + build_id + '；方案效果为 PvE 数值，强化数值为默认分支。\n')
    return head + 'return ' + lua(data) + '\n'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['generate', 'check'])
    mode = parser.parse_args().mode
    text = build()
    current = TARGET.read_text(encoding='utf-8') if TARGET.exists() else None
    if mode == 'check':
        if current != text:
            raise SystemExit('TD2原型数据.lua is out of date')
        print('up to date')
        return
    if current != text:
        TARGET.write_text(text, encoding='utf-8', newline='\n')
    print(TARGET.relative_to(ROOT).as_posix())


if __name__ == '__main__':
    main()
