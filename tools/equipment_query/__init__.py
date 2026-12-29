"""On-demand equipment search, article recipes and the paired Reader plots."""
import json
from urllib.parse import quote

from tools.brand_sets.page_tools import tool_style_page
from tools.publish import require
from tools.publish.bundle import read_json, safe_path

PAGE = 'site-equipment-query'
STYLE = 'wiki/pages/site/TD2装备查询样式.wiki'
UI = {
    'ARAmmo': 'weapon-ui-ammo-ar', 'SMGAmmo': 'weapon-ui-ammo-smg', 'LMGAmmo': 'weapon-ui-ammo-lmg',
    'RifleAmmo': 'weapon-ui-ammo-rifle', 'MarksmanAmmo': 'weapon-ui-ammo-marksman',
    'ShotgunAmmo': 'weapon-ui-ammo-shotgun', 'PistolAmmo': 'weapon-ui-ammo-pistol',
    'Drop': 'project-ui-status-drop', 'DarkZone': 'ui-dark-zone', 'ProgressConflictProjects': 'ui-progress-icon-conflict-projects',
    'MissionMain': 'ui-match-mission-main', 'Bounty': 'ui-season-bounty', 'ProgressBlackSite': 'ui-progress-icon-black-site',
    'Manhunt': 'ui-season-manhunt', 'ProgressCentralPark': 'ui-progress-icon-centralpark',
    'Specializations': 'ui-home-specializations', 'Battlepass': 'ui-season-pass', 'EventsTimeline': 'ui-season-calendar',
    'Craft': 'project-ui-status-craft', 'ProgressDescentLogoBig': 'ui-progress-icon-descent-logo-big',
    'DirectionArrow': 'ui-navbox-direction-arrow', 'GearMask': 'reader-image-1bb59cc9dd7f707f',
    'GearBackpack': 'reader-image-0b62e86e27fc3fc1', 'GearChest': 'reader-image-f9ed4cb10546d970',
    'GearGloves': 'reader-image-f695f74286766d3c', 'GearHolster': 'reader-image-bf3822f106c2fb4b',
    'GearKneepads': 'reader-image-136d9ef6f272a7c4'
}


def style_page(root):
    return tool_style_page(root, 'equipment-query')


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def charts(data, meta):
    require(data['distanceM'] == 10, 'Reader charts project to ten metres')
    models, traces = {}, {}
    for m in meta.values():
        if 'stats' not in m:
            continue
        uid = m['uid'].lower()
        row = data['models'].get(uid, {})
        models[uid] = {k: row[k] for k in ('angles', 'trace') if row.get(k)}
        if row.get('trace'):
            traces[row['trace']] = data['traces'][row['trace']]
        if row.get('angles'):
            require(row['angles'].get('stand'), 'Missing standing angles: ' + uid)
    return dict(models=models, traces=traces, target=data['target'])


def bundles(root, entries, naming, talent_catalog=None):
    from .catalog import catalog
    book, info, images = catalog(root, entries, talent_catalog)
    titles = {r['id']: r['title'] for r in entries}
    files = {r['id']: r['title'].split(':', 1)[1] for r in entries if r['kind'] == 'assets'}
    folder = root / 'ui/equipment-query'
    pages = {k: '/wiki/' + quote(titles[v]) for k, v in [('resource', 'resource-index'), ('query', PAGE)]}
    ui = {k: files[v] for k, v in UI.items()}
    icons = {k: files['ui-query-' + k] for k in
             ('boss', 'cache', 'control', 'credits', 'gift', 'incursion', 'projects', 'retaliation', 'summit', 'vendor')}
    icons['raid'] = icons['retaliation']
    plot = charts(read_json(safe_path(root, naming['weapon_plots']['source'])), info['meta'])
    target = files[plot['target']['asset_ref']]
    search = (root / 'ui/search/index.mjs').read_text('utf8')
    require(search.count('export function searchRows(') == 1, 'Check the shared search entry')
    search = search.replace('export function searchRows(', 'function searchRows(')

    def script(key, constants, parts):
        main = safe_path(root, naming[key]['source'])
        lines = ["(() => {\n'use strict';",
                 "const imageUrl = name => mw.util.getUrl('Special:FilePath/' + name);"]
        lines += ['const ' + k + ' = ' + compact(v) + ';' for k, v in constants.items()]
        lines.extend(parts)
        lines.extend([main.read_text('utf8'), '})();', ''])
        return '\n'.join(lines).encode('utf8')

    recipe = (folder / 'recipe.js').read_text('utf8')
    query = script('equipment_query', dict(HANDBOOK=book, I_META=info, pages=pages, uiIcons=ui, icons=icons,
                   layout=(folder / 'layout.html').read_text('utf8'), targetImage=target),
                   [search, recipe] + [(folder / name).read_text('utf8') for name in ('engine.js', 'detail.js', 'compare.js')])
    # Article pages need the cost of a single recipe, never the search index or the weapon traces.
    plans = {k: {**v, 'hasSources': bool(v['sources'])} for k, v in book['blueprints'].items()}
    for plan in plans.values():
        del plan['sources']
    used = {uid for v in plans.values() for uid, *_ in v['use'] if uid != v['id']}
    items = {k: dict(z=v['z'], r=v['r']) for k, v in book['items'].items() if v['r'] or k in used}
    for k in used:
        items[k]['i'] = book['items'][k]['i']
    mats = {m: book['mats'][m] for v in plans.values() for m, _ in v['m']}
    costs = dict(items=items, mats=mats, blueprints=plans)
    article = script('equipment_recipes', dict(HANDBOOK=costs, I_META=dict(targets=info['targets']),
                     icons=dict(credits=icons['credits']), pages=pages), [recipe])
    art = {icons['credits']} | {v['i'] for v in mats.values()} | {items[k]['i'] for k in used}
    plots = 'document._td2BrandSetsRuntime.weaponPlots=' + compact(plot) + ';\n'
    return {'weapon_plots': (plots.encode('utf8'), []), 'equipment_recipes': (article, art),
            'equipment_query': (query, set(images) | set(ui.values()) | set(icons.values()) | {target})}
