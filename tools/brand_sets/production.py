"""Prepare formal Reader / JS Editor resources for MANUAL review."""
import argparse
import hashlib
import re
import subprocess
from pathlib import Path

from tools.publish.bundle import baseline_operation, json_bytes, read_json, require, safe_path, load_state, wiki_text
from tools.publish.batch import namespace_aliases, target_key
from tools.publish.asset_dependencies import AssetDependencies
from tools.publish import distribution
from tools import equipment_query, talents, tier_range, tier_list
from .dependencies import dependencies


def reader_css(root, config=None):
    """Read the shared stylesheet without page-specific projections."""
    return (root / 'ui/brand-sets/brand-sets.css').read_text(encoding='utf8')


def reader_styles(naming):
    """Select the default, script-free style module shared by the site and static previews."""
    styles = [row for row in naming['reader'] if row['file'].endswith('.css')] + naming['topic_styles']
    modules = [g['definition'] for g in naming['gadgets'] if g['definition']['module']['type'] == 'styles']
    require(len(modules) == 1, 'Expected one Reader stylesheet module')
    settings, module = modules[0]['settings'], modules[0]['module']
    require(settings['default'] and settings['hidden'] and not module['scripts']
            and not any(settings[k] for k in ('rights', 'actions', 'skins')),
            'Reader styles must be available without scripts or special permissions')
    require(styles and styles[0]['file'] == 'TD2Reader.css'
            and module['styles'] == [row['file'] for row in styles]
            and all(row['file'].endswith('.css') and row['title'] == 'Gadget:' + row['file'] for row in styles),
            'Reader styles do not match their registered titles and load order')
    return styles


def assemble(root, output, resources_only=False):
    """Assemble registered formal sources and an exact maintained Editor build."""
    config = read_json(root / 'publishing/reader-editor-production.json')
    registry = read_json(root / 'publishing/registry.json')
    baseline = load_state(root / 'publishing/baseline.json', registry['target'], root=root)
    _, holds, _ = distribution.load(root)
    prefixes = namespace_aliases(registry)
    migration = config['resource_naming']
    reader_styles(migration)
    editor = output / 'editor'
    manifest = read_json(editor / 'manifest.json')
    bindings = manifest['resourceBindings']
    require(bindings == {
        'runtime': {'file': 'TD2EditorRuntime.js', 'title': migration['runtime_title']},
        'entry': {'file': 'TD2EditorEntry.js', 'title': migration['entry_title']},
    }, 'Editor build must use formal resource bindings')
    destination = output / 'resources'
    require(not destination.exists(), 'Use a fresh resources directory')
    require(not (output / 'resource-plan.json').exists(), 'Use a fresh resource plan')
    builder = root / 'ui/editor/production/build.cjs'
    require(builder.is_file(), 'Maintained Editor builder is required for new candidate assembly')
    verified = subprocess.run(['node', str(builder), '--verify-inputs', str(editor.resolve()), '--root', str(root.resolve())],
                              capture_output=True, text=True, encoding='utf8')
    require(verified.returncode == 0, 'Editor input identity/version verification failed; rebuild a fresh candidate')
    rows, payloads, titles = [], {}, set()

    def add(title, filename, content, source, deps=(), status='LOCAL_CANDIDATE'):
        wiki_text(content, title)
        key = target_key(title, prefixes)
        require(key not in titles, 'Duplicate formal target')
        titles.add(key)
        require(isinstance(filename, str) and filename and Path(filename).name == filename
                and not any(c in filename for c in '\\/:') and not filename.startswith('.'), 'Invalid formal artifact path')
        require(filename.casefold() not in {'manifest.json', *(name.casefold() for name in payloads)}, 'Duplicate formal artifact path')
        previous = baseline.get(key)
        digest = hashlib.sha256(content).hexdigest()
        operation = baseline_operation(previous, 'frontend', content, digest)
        payloads[filename] = content
        rows.append(dict(title=title, file='resources/' + filename, source=source, bytes=len(content),
                         operation=operation, dependencies=list(deps), status=status,
                         baseline_revision=previous['revision_id'] if previous else None,
                         requires_fresh_preflight=True, sha256=digest))

    held = distribution.asset_reasons(registry['entries'], holds)
    files = {r['title'].split(':', 1)[1]: r for r in registry['entries'] if r['kind'] == 'assets'}

    def image_titles(names):
        titles = []
        for name in sorted(set(names)):
            require(name in files, 'Unregistered Reader image: ' + name)
            require(files[name]['id'] not in held, 'Reader image is on distribution hold: ' + name)
            titles.append(files[name]['title'])
        return titles

    # Raw Gadgets loaded only on the matching page, outside the default Reader scripts.
    games = {'site-tier-list': (tier_list, migration['tier_list']),
             'site-tier-range': (tier_range, migration['tier_range'])}
    styles = {}
    for page, (module, item) in games.items():
        script, images = module.bundle(root, registry['entries'], safe_path(root, item['source']))
        add(item['title'], item['file'], script, item['source'], image_titles(images))
        styles[page+'-style'] = module
    growth = {item['page']: item for item in migration['talent_pages']}
    shared = talents.project(root, registry['entries'])
    for key, (script, images) in equipment_query.bundles(root, registry['entries'], migration, shared).items():
        item = migration[key]
        deps = image_titles(images)
        if key == 'equipment_query':
            deps.append(migration['weapon_plots']['title'])
        add(item['title'], item['file'], script, item['source'], deps)
    styles[equipment_query.PAGE + '-style'] = equipment_query
    scripts = talents.bundles(root, registry['entries'], migration['talent_pages'], shared)
    for page, (script, images, pending) in scripts.items():
        item = growth[page]
        add(item['title'], item['file'], script, item['source'], image_titles(images),
            'BLOCKED_PENDING_ADMISSION' if pending else 'LOCAL_CANDIDATE')
        if pending:
            rows[-1]['pending_uids'] = pending
    styles['talents-style'] = talents
    atlas_entry = None
    if 'enemy_atlas' in migration:
        from tools.enemy_reader import production as atlas
        resources, atlas_entry = atlas.assemble(root, registry['entries'], migration['enemy_atlas'])
        for title, file, body, source, images, dependencies_ in resources:
            add(title, file, body, source, image_titles(images)+list(dependencies_))
            previous = baseline.get(target_key(title, prefixes))
            if previous:
                require(rows[-1]['sha256'] in (previous.get('candidate_sha256'), previous['content_hash']),
                        'Immutable atlas collision: '+title)
                rows[-1]['operation'] = 'unchanged'
    for row in migration['reader'] + migration['topic_styles'] + migration.get('enhancements', []):
        content = safe_path(root, row['source']).read_bytes()
        deps = []
        if row['file'].endswith('.css'):
            deps = image_titles(re.findall(r'''url\(\s*["']?/wiki/Special:FilePath/([^"'?#)]+)''', content.decode('utf8')))
        if row['file'] == 'TD2Reader.js':
            deps.append(migration['equipment_recipes']['title'])
        if atlas_entry and row['file']=='TD2Reader.js':
            content=atlas.bind(content,atlas_entry)
            deps.extend(atlas_entry.values())
        add(row['title'], row['file'], content, row['source'], deps)
    for role in ('runtime', 'entry'):
        binding = bindings[role]
        content = (editor / binding['file']).read_bytes()
        require(hashlib.sha256(content).hexdigest() == next(f['sha256'] for f in manifest['files'] if f['name'] == binding['file']),
                'Editor build hash mismatch')
        if role == 'entry':
            require(b'REEDIT_RUNTIME_REVISION' in content, 'Entry must remain UNBOUND before live readback')
        add(binding['title'], binding['file'], content, config['editor_build'],
            [bindings['runtime']['title']] if role == 'entry' else (), 'UNBOUND' if role == 'entry' else 'LOCAL_CANDIDATE')
    for gadget in migration['gadgets']:
        definition = gadget['definition']
        require(set(definition) == {'settings', 'module'}, 'Gadget definition requires settings/module')
        deps = ['Gadget:' + name for field in ('scripts', 'styles') for name in definition['module'][field]]
        add('Gadget definition:' + gadget['name'], gadget['name'] + '.json', json_bytes(definition),
            'publishing/reader-editor-production.json', deps)
        add('MediaWiki:Gadget-' + gadget['name'], 'Gadget-' + gadget['name'] + '.wiki',
            (gadget['label'] + '\n').encode('utf8'), 'publishing/reader-editor-production.json')
    if not resources_only:
        registered = {r['id']: r for r in registry['entries']}
        known = {target_key(r['title'], prefixes) for r in registered.values() if r['kind'] in ('templates', 'modules')}
        known.add(target_key('Template:Infobox', prefixes))  # site-provided template
        texts = {}

        def source_text(row):
            if row['id'] not in texts:
                source = row['source']
                texts[row['id']] = wiki_text(safe_path(root, source).read_bytes(), source)
            return texts[row['id']]

        assets = AssetDependencies(registry['entries'], source_text)
        blocked = distribution.blocked_entries(registry['entries'], assets, held)
        for entry_id in config['content_ids']:
            if entry_id in blocked:
                continue
            row = registered[entry_id]
            text = source_text(row)
            if entry_id in styles:
                module = styles[entry_id]
                require(text == module.style_page(root), f'Run {module.__name__} --write')
            calls = dependencies(text, source_id=entry_id)
            deps = [('Module:' if k == 'module' else '模板:') + n for k, n in sorted(calls)]
            for dep in deps:
                require(target_key(dep, prefixes) in known, f'Unregistered dependency: {entry_id} -> {dep}')
            deps.extend(registered[asset_id]['title'] for asset_id in assets.resolve(row))
            if entry_id in games:
                deps.extend([registered[entry_id+'-style']['title'], games[entry_id][1]['title']])
                deps.extend(item['title'] for item in migration['reader'])
            if entry_id == equipment_query.PAGE:
                deps.extend([registered[entry_id+'-style']['title'], migration['equipment_query']['title']])
                deps.extend(item['title'] for item in migration['reader'] + migration['topic_styles'])
            if entry_id in growth:
                deps.extend([registered['talents-style']['title'], growth[entry_id]['title']])
                deps.extend(item['title'] for item in migration['reader'])
            if entry_id == 'template-td2-talents':
                deps.append(registered['talents-style']['title'])
            add(row['title'], entry_id + '.wiki', text.encode('utf8'), row['source'], deps)
            if entry_id in growth and scripts[entry_id][2]:
                rows[-1]['status'] = 'BLOCKED_PENDING_ADMISSION'
    limits_hash = next(i['sha256'] for i in manifest['inputs'] if i['source'] == 'tools/publish/wiki-text-limits.json')
    destination.mkdir()
    for filename, content in payloads.items():
        (destination / filename).write_bytes(content)
    (destination / 'manifest.json').write_bytes(json_bytes(dict(
        version=manifest['version'], releaseMode=manifest['releaseMode'], production_approved=False,
        resourceBindings=bindings, wikiTextLimitsSha256=limits_hash,
        files=[dict(name=r['file'].split('/')[-1], sha256=r['sha256']) for r in rows]
    )))
    (output / 'resource-plan.json').write_bytes(json_bytes(rows))
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--resources-only', action='store_true')
    args = parser.parse_args()
    plan = assemble(Path.cwd(), args.output, args.resources_only)
    print(f'{len(plan)} formal candidates; entry UNBOUND; MANUAL; no publication')
