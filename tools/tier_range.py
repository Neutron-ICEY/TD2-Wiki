"""Assemble the tier practice range from the shared, UID-bound enemy atlas."""
import argparse
import json
from pathlib import Path
import re
import tempfile
import time

from tools.brand_sets.page_tools import tool_style_page
from tools.enemy_reader import artwork
from tools.equipment.wikitext import WikiSubset
from tools.identity import ROOT, raw_json, registry
from tools.publish import require
from tools.publish.bundle import safe_path

# Only appearance keys are curated. Tier, label, sprite and filenames follow the atlas.
PICKS = (
    'bla_assault', 'bla_rusher', 'bla_engineer', 'bla_controller', 'bla_shield',
    'cle_rusher', 'cle_thrower', 'cle_engineer', 'cle_tank',
    'cul_flamer', 'cul_support', 'cul_heavyweapons',
    'end_assault', 'end_droneoperator', 'end_support', 'end_bigdog', 'end_medic',
    'mil_sniper', 'mil_engineer', 'mil_immobilizer', 'mil_tank',
    'rik_sniper', 'rik_leader_male', 'leg_support',
)
STYLE = 'wiki/pages/site/TD2品阶靶场样式.wiki'
TALENTS = {
    'overdogs': ('exotic-gear', 'exotic_talent_a2264a166852b2020003c1328e549c87'),
    'shroud': ('brand-sets', 'weapon_talent_a2264a16685d5dd0000af692ed0cdcb5'),
}


def catalog(root, entries):
    plan = raw_json(root/artwork.SOURCE)
    nav = raw_json(root/'data/enemies/navigation.json')
    reader = raw_json(root/'data/enemies/reader.json')
    index = reader['data']['index']
    require(reader['schema'] == 1 and nav['build'] == plan['build'] and 'tier' in index['enabled'],
            'Check enemy projections')
    classes = {row['uid']: row for row in nav['classes']}
    refs = artwork.references(plan)
    assets = {row['id']: row for row in entries if row['kind'] == 'assets'}
    excluded = 0b1100 | sum(16 << index['tags'].index(tag) for tag in ('named', 'summon', 'device'))
    # project.build_index stores weakest.evidence() tiers in bits 10–11. Both unlabelled
    # weights have a zero tier. A shared appearance must agree for every one of its UIDs.
    units = {uid: (index['classes'][role][0], flags >> 10, flags & excluded)
             for uid, _, _, role, flags in index['units']}
    groups = {}
    files = set()
    for key in PICKS:
        identities = {units[uid] for uid in plan['models'][key]['uids']}
        require(len(identities) == 1, 'Ambiguous range appearance: ' + key)
        arc, tier, blocked = identities.pop()
        require(not blocked and tier in (3, 2, 1), 'Ineligible range unit: ' + key)
        view = assets[refs[f'art/{key}/0.webp']]
        name = view['title'].split(':', 1)[1]
        require(name.endswith('-Angle000-View.webp') and view['source'] == 'assets/enemies/' + name
                and name not in files, 'Invalid range portrait: ' + key)
        if arc not in groups:
            icon = classes['class/' + arc]
            x, y, w, h, iw, ih = icon['rect']
            require(0 <= x < x+w <= iw and 0 <= y < y+h <= ih, 'Invalid range icon: ' + arc)
            sheet = assets[icon['asset_ref']]['title'].split(':', 1)[1]
            files.add(sheet)
            groups[arc] = dict(name=icon['name'], tier=tier, icon=sheet, rect=icon['rect'], views=[])
        require(groups[arc]['tier'] == tier, 'Ambiguous range tier: ' + arc)
        groups[arc]['views'].append(name)
        files.add(name)
    require({group['tier'] for group in groups.values()} == {1, 2, 3}, 'Missing range tier')
    icons = {}
    for mode, (source, talent_id) in TALENTS.items():
        talents = raw_json(root/'data'/source/'talents.json')['talents']
        talent, = [row for row in talents if row['id'] == talent_id]
        icons[mode] = assets[talent['icon']['asset_ref']]['title'].split(':', 1)[1]
    return groups, sorted(files | set(icons.values())), icons


def check_native(groups):
    # The public Reader assembly only needs the atlas projection. Full offline builds
    # also check it against the installed talent graph without distributing raw files.
    from tools.enemy_reader import weakest
    proof = weakest.evidence()
    for arc, group in groups.items():
        low = proof['archetypes'][arc]
        high = proof['shroud']['archetypes'][arc]
        require(low['value'] == high['value'] in (1, 2, 3)
                and low['tier'] == high['tier'] == group['tier'], 'Review talent tiers: ' + arc)


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def script(app, groups, icons):
    layout = (app.parent/'layout.html').read_text('utf8')
    source = '\n'.join((app.parent/name).read_text('utf8') for name in ('scene.js', app.name))
    return ("(() => {\n'use strict';\nconst catalog = " + compact(groups) +
            ';\nconst talentIcons = ' + compact(icons) +
            ';\nconst layout = ' + compact(layout) + ';\n' + source + '\n})();\n').encode()


def bundle(root, entries, app):
    groups, files, icons = catalog(root, entries)
    return script(app, groups, icons), files


def style_page(root):
    return tool_style_page(root, 'tier-range')


def preview_files(root, entries, groups, files, icons):
    """Assemble only the public page and its exact image dependencies."""
    page = (root/'wiki/pages/site/品阶靶场.wiki').read_text('utf8')
    body = WikiSubset(root).expand(re.sub(r'__[A-Z_]+__', '', page), {})
    body = body.replace('{{#html:TD2品阶靶场样式|{} }}', style_page(root))
    config = raw_json(root/'publishing/reader-editor-production.json')['resource_naming']['tier_range']
    html = f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<script>document.documentElement.classList.add('client-js')</script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>品阶靶场</title><link rel="icon" href="data:,"><link rel="stylesheet" href="TD2Reader.css">
<style>body{{background:#161616;margin:0;color:#fff}}
main{{max-width:1440px;margin:auto;padding:18px 2vw 0}}h1{{margin:0}}</style>
<body class="ns-0 ns-subject action-view"><main id="wiki-body">
<header id="firstHeading" class="page-header"><h1>娱乐/品阶靶场</h1></header>
<div id="mw-content-text">{body}</div></main>
<script src="preview.js"></script><script src="TD2Reader.js"></script></body></html>
"""
    assets = {row['title'].split(':', 1)[1]: row for row in entries if row['kind'] == 'assets'}
    payload = {name: safe_path(root, assets[name]['source']).read_bytes() for name in files}
    require(all(Path(name).name == name and name.endswith(('.webp', '.png')) for name in files),
            'Invalid preview image path')
    payload['index.html'] = html.encode()
    payload['TD2Reader.css'] = (root/'ui/brand-sets/brand-sets.css').read_bytes()
    payload['TD2Reader.js'] = (root/'ui/brand-sets/brand-sets.js').read_bytes()
    payload['catalog.json'] = compact(groups).encode()
    payload[config['file']] = script(safe_path(root, config['source']), groups, icons)
    payload['preview.js'] = ("""window.mw = {
  config: {get:key => ({wgPageName:'娱乐/品阶靶场',wgAction:'view',wgNamespaceNumber:0})[key]},
  util: {getUrl:name => name.startsWith('Special:FilePath/') ? name.replace('Special:FilePath/', './') :
      name === 'Gadget:TD2TierRange.js' ? """ + compact(config['file']) + """ : location.href},
  loader: {using:() => Promise.resolve(), getScript:url => new Promise((resolve, reject) => {
    const gadget = document.createElement('script');
    gadget.src = url;
    gadget.onload = resolve;
    gadget.onerror = reject;
    document.head.append(gadget);
  })}
};
""").encode()
    require(all(Path(name).name == name for name in payload), 'Invalid preview filename')
    return payload


def build_preview(payload):
    dist = ROOT/'dist'
    require(dist.resolve() == dist, 'Unsafe preview path')
    dist.mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix='tier-range-', dir=dist))/'site'
    folder.mkdir()
    for name, blob in payload.items():
        (folder/name).write_bytes(blob)
    return folder


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('action', choices=['check', 'build', 'serve'], nargs='?', default='check')
    cli.add_argument('--write', action='store_true', help='Regenerate the registered Wiki style page')
    cli.add_argument('--port', type=int, default=8767)
    args = cli.parse_args()
    if not 0 <= args.port <= 65535:
        cli.error('Invalid loopback port')
    entries = registry()
    groups, files, icons = catalog(ROOT, entries)
    check_native(groups)
    entry, = [r for r in entries if r['id'] == 'site-tier-range-style']
    target = ROOT/STYLE
    require(entry['source'] == STYLE and entry['generator'] == 'tools.tier_range'
            and entry['ownership'] == 'generated' and target.resolve() == target, 'Incorrect range style target')
    style = style_page(ROOT)
    if args.write:
        target.write_bytes(style.encode())
    else:
        require(target.read_text('utf8') == style, 'Run tools.tier_range --write')
    print(f'{len(PICKS)} targets, {len(groups)} classes, {len(files)} images')
    if args.action == 'check':
        return
    folder = build_preview(preview_files(ROOT, entries, groups, files, icons))
    print(folder, flush=True)
    if args.action == 'serve':
        from tools.enemy_reader.browser import server
        with server(folder, args.port) as url:
            print(url, flush=True)
            try:
                # An unbounded Event.wait blocks Ctrl+C on Windows Python 3.12.
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                pass


if __name__ == '__main__':
    main()
