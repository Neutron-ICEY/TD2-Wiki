"""Compare only the payloads selected for a single MANUAL review."""
from . import normalized_title_name, require
from .bundle import HASH, digest, read_json, safe_path, title_key, wiki_text


def namespace_aliases(registry):
    aliases = {}
    extra = [(2300, ('Gadget', '零件')), (2302, ('Gadget definition', '零件定义'))]
    for ns, names in [*registry['namespace_prefixes'].items(), *extra]:
        for name in names:
            key = normalized_title_name(name)
            require(aliases.setdefault(key, int(ns)) == int(ns), 'Conflicting namespace alias: ' + name)
    return aliases


def target_key(title, aliases):
    prefix, colon, _ = title.partition(':')
    ns = aliases.get(normalized_title_name(prefix) if colon else '')
    require(ns is not None and bool(ns) == bool(colon), 'Unknown Wiki namespace: ' + title)
    key = title_key(title, ns)
    require(key[1], 'Empty normalized Wiki title')
    return key


def supplement(directory, group, aliases):
    """Check actual bytes against the plan, including JSON formatting and final LF."""
    frontend = group == 'frontend'
    manifest = read_json(safe_path(directory, 'resources/manifest.json' if frontend else 'manifest.json'))
    if frontend:
        rows = read_json(safe_path(directory, 'resource-plan.json'))
        files = {'resources/' + f['name']: f['sha256'] for f in manifest['files']}
        require(len(files) == len(manifest['files']) == len(rows)
                and files == {r['file']: r['sha256'] for r in rows}, 'Resource plan differs from manifest')
    else:
        require(manifest['mode'] == 'MANUAL', 'Unknown simulator package')
        rows = manifest['targets']
    require(isinstance(rows, list) and rows, 'Empty package: ' + group)
    paths = set()
    for row in rows:
        title = row['title']
        key = target_key(title, aliases)
        relative = row['file' if frontend else 'path']
        if relative is None:
            # A confirmed File dependency without an upload is not a second payload.
            require(not frontend and key[0] == 6 and row.get('baseline_matches') is True
                    and HASH.fullmatch(row['sha256']), 'Missing payload: ' + title)
            yield title, key, row['sha256'], False
            continue
        folder = 'resources/' if frontend else 'files/' if key[0] == 6 else 'pages/'
        require(relative.startswith(folder) and relative.casefold() not in paths,
                'Duplicate or invalid package path: ' + title)
        paths.add(relative.casefold())
        data = safe_path(directory, relative).read_bytes()
        require(digest(data) == row['sha256'] and row.get('bytes', len(data)) == len(data),
                'Payload identity mismatch: ' + title)
        if key[0] != 6:
            wiki_text(data, title)
        yield title, key, row['sha256'], True


def check_batch(registry, content, *, frontend=None, simulator=None):
    """Content has already been verified by verify_bundle. No last-writer wins."""
    aliases = namespace_aliases(registry)
    seen, repeated = {}, set()

    def add(group, title, key, sha):
        other, original, previous = seen.setdefault(key, (group, title, sha))
        if other != group:
            require(previous == sha, f'Wiki title conflict: {other} {original} [{previous}] / {group} {title} [{sha}]')
            repeated.add(key)

    for row in content['entries']:
        key = target_key(row['title'], aliases)
        require(key[0] == row['namespace'] and key not in seen, 'Invalid or duplicate content target: ' + row['title'])
        add('content', row['title'], key, row['content_hash'])
    for group, directory in (('frontend', frontend), ('simulator', simulator)):
        if directory is not None:
            local = set()
            for title, key, sha, has_payload in supplement(directory, group, aliases):
                require(key not in local, 'Duplicate normalized package target: ' + title)
                local.add(key)
                if has_payload:
                    add(group, title, key, sha)
                elif key in seen:
                    require(seen[key][2] == sha, f'File dependency conflict: {title} [{seen[key][2]}] / [{sha}]')
    return len(seen), len(repeated)
