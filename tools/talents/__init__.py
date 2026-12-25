"""Build the three Reader payloads from the same checked-in, versioned source records."""
import hashlib
import json
import re
from dataclasses import dataclass

from tools.brand_sets.equipment import asset_image_name
from tools.brand_sets.page_tools import tool_style_page
from tools.equipment.admission import Admission
from tools.publish import require
from tools.publish.bundle import read_json, safe_path, wiki_text
from tools.search_index import search_index
from . import equipment, expertise, skill_display, trees

STYLE = 'wiki/pages/site/TD2成长资料样式.wiki'
PAGES = {'talent-index': 'Talents', 'specialization-index': 'Specializations', 'expertise-index': 'Expertise'}


def style_page(root):
    return tool_style_page(root, 'talents')


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def pick(row, keys):
    return {key: row[key] for key in keys if key in row}


@dataclass
class Catalog:
    data: dict
    items: dict
    pending: list
    files: dict


def project(root, entries):
    registry = {v['id']: v for v in entries}
    require(len(registry) == len(entries), 'Duplicate Reader registration')
    for page in PAGES:
        row = registry[page]
        require(row['kind'] == 'pages' and row['namespace'] == 0 and safe_path(root, row['source']).is_file(),
                'Missing growth page: ' + page)
    pages = {v['related_entity']: v['title'] for v in entries if v['kind'] == 'pages'}
    combat = read_json(root / 'data/damage-simulator/combat.json')['data']
    source_only = skill_display.source_only(root)
    admission = Admission.load(root)

    def source(name):
        obj = read_json(root / f'data/talents/{name}.json')
        require(str(obj['build']) == combat['build'], 'Stale talent input: ' + name)
        return obj

    skills = source('skill-display')
    if not source_only:
        native = skill_display.project(read_json(root / 'data/skills/records.json'), skills['build'])
        # Family and variant order determine the order of the skill table.
        require(compact(skills) == compact(native), 'Refresh skill-display.json with python -m tools.talents skill-display')
    media = source('media')['sprites']
    files = {}

    def image(ref):
        row = registry[ref]
        require(row['kind'] == 'assets' and row['namespace'] == 6, 'Expected a registered asset: ' + ref)
        name = row['title'].split(':', 1)[1]
        if name not in files:
            path = safe_path(root, row['source'])
            require(path.name == name and (source_only or path.is_file()), 'Missing Reader image: ' + ref)
            if ref in media:
                sprite, naming = media[ref], row['naming']
                require(sprite['sprite'] in naming['evidence'] and sprite['texture'] in naming['evidence']
                        and name == asset_image_name(naming['category'], naming['english_label'], 'Icon',
                                                     subtype=naming['subtype'])
                        and re.fullmatch('[a-f0-9]{64}', row['content_sha256'])
                        and (source_only or hashlib.sha256(path.read_bytes()).hexdigest() == row['content_sha256']),
                        'Specialization art differs from registration: ' + ref)
            files[name] = path
        return name

    talents, pairs, items, sets, weapons = equipment.catalog(
        root, pages, combat, source('definitions')['talents'], admission, image)
    specs, pending = trees.project(root, registry, source('trees')['trees'], skills, combat,
                                   talents, items, weapons, admission, image)
    x = expertise.project(root, source('expertise'), skills, image)
    guns = {k: image(ref) for k, ref in equipment.WEAPON_CLASS_ICONS.items()}
    gear = {k: image(ref) for k, ref in {
        'mask': 'reader-image-1bb59cc9dd7f707f', 'backpack': 'reader-image-0b62e86e27fc3fc1',
        'chest': 'reader-image-f9ed4cb10546d970', 'gloves': 'reader-image-f695f74286766d3c',
        'holster': 'reader-image-bf3822f106c2fb4b', 'kneepads': 'reader-image-136d9ef6f272a7c4'
    }.items()}
    cores = [image('td2-state-' + color) for color in ('red', 'blue', 'yellow')]

    def hosts(ids):
        return {uid: pick(item, ('n', 'q', 's', 'l', 'i', 'x', 'e')) for uid, item in items.items() if uid in ids}

    index, more = {}, {}
    for uid, row in talents.items():
        if row['c'] in ('specialization', 'weapon_signature'):
            # Only searchable text is needed to route a miss to the specialization page.
            plain = ''.join(part[0] for key in ('b', 'p') for part in row.get(key, ()))
            more[uid] = [row['zh'], row['en'], plain]
        else:
            index[uid] = row
    owners = hosts({u for row in index.values() for u in row['o']})
    labels = [t['zh'] for t in talents.values()] + [i['n'] for i in owners.values()] + [s['zh'] for s in sets]
    readings = search_index({'names': labels})['readings']
    selected = {lv['t'] for s in specs for n in s['n'] for lv in n['lv'] if 't' in lv}
    selected.update(t for s in specs for n in s['n'] for t in n.get('t', []))
    require(more.keys() <= selected <= talents.keys(), 'Unreachable specialization talent')
    weapons = hosts({n['w'] for s in specs for n in s['n'] if 'w' in n})
    data = {
        'talent-index': dict(T=index, E=pairs, S=sets, I=owners, R=readings, more=more, core=cores,
                             icons={**guns, **gear}, specialization=registry['specialization-index']['title']),
        'specialization-index': dict(SPEC=specs, core=cores, I=weapons,
                                     T={u: pick(t, ('zh', 'en', 'i', 'b', 'p', 'q'))
                                        for u, t in talents.items() if u in selected}),
        'expertise-index': dict(X=x, icons={**gear, 'pistol': image('weapon-ui-ammo-pistol'),
                                            'signature': image('weapon-ui-ammo-lmg'),
                                            'weapon': image('ui-crafting-main-weapon'), 'skills': image('ui-home-skills'),
                                            'cost': image('ui-ge-type-surge'), 'rank': image('project-ui-proficient'),
                                            'kill': image('ui-crafting-research')})
    }
    registered = {registry[k]['title'].partition(':')[2] for k in media}
    require(registered == {r['title'].partition(':')[2] for r in entries if r['source'].startswith('assets/talents/')}
            and registered <= files.keys(), 'Unbound specialization sprite')
    return Catalog(data, items, pending, files)


def bundles(root, entries, bindings, catalog=None):
    require([v['page'] for v in bindings] == list(PAGES), 'Check the three talent page bindings')
    catalog = catalog or project(root, entries)
    result = {}
    for item in bindings:
        page = item['page']
        name = PAGES[page]
        file = 'TD2' + name + '.js'
        require(item['title'] == 'Gadget:' + file and item['file'] == file and
                item['source'] == 'ui/talents/' + name.lower() + '.js', 'Invalid talent script: ' + page)
        parts = ['shell.js']
        if page != 'expertise-index':
            parts.append('view.js')
        parts.append(name.lower() + '.js')
        script = f"document._td2BrandSetsRuntime.mount{name} = function (root) {{\n'use strict';\n"
        script += 'const D = ' + compact(catalog.data[page]) + ';\n'
        script += '\n'.join(safe_path(root, 'ui/talents/' + p).read_text('utf8') for p in parts) + '\n};\n'
        images = set(re.findall(r'["\x27](TD2-[A-Za-z0-9.-]+\.(?:png|svg|webp))["\x27]', script))
        require(images <= catalog.files.keys(), 'Unknown talent image: ' + str(images - catalog.files.keys()))
        body = script.encode('utf8')
        wiki_text(body, item['title'])
        held = catalog.pending if page == 'specialization-index' else []
        result[page] = (body, images, held)
    return result


def check(root, write=False):
    root = root.resolve()
    entries = read_json(root / 'publishing/registry.json')['entries']
    config = read_json(root / 'publishing/reader-editor-production.json')['resource_naming']
    row, = (r for r in entries if r['id'] == 'talents-style')
    target = root / STYLE
    require(row['source'] == STYLE and row['ownership'] == 'generated' and
            row.get('generator') == 'tools.talents' and target.resolve() == target and
            sum(r['source'] == STYLE for r in entries) == 1, 'Invalid talent style target')
    data = project(root, entries)
    scripts = bundles(root, entries, config['talent_pages'], data)
    style = style_page(root)
    wiki_text(style.encode(), row['title'])
    if write:
        target.write_bytes(style.encode())
    else:
        require(target.read_text('utf8') == style, 'Run tools.talents --write')
    return scripts
