"""Exclude identified third-party material from maintained release payloads."""
import hashlib
import re
from collections import defaultdict, deque
from pathlib import PurePosixPath

from tools.brand_sets.dependencies import dependencies
from . import require

PATH = 'publishing/distribution-holds.json'


def load(root):
    from .bundle import read_json
    path = root / PATH
    if not path.is_file():
        return None, {}, ()
    data = path.read_bytes()
    policy = read_json(path, data)
    require(policy.get('schema_version') == 1, 'Invalid distribution hold version')
    held = {}
    for group in policy['asset_holds']:
        require(isinstance(group['reason'], str) and group['reason'], 'Distribution hold requires a reason')
        for identity, digest in group['assets'].items():
            require(identity and re.fullmatch('[0-9a-f]{64}', digest), 'Invalid held asset')
            held[digest] = group['reason']
    paths = tuple(PurePosixPath(name) for name in policy['local_only_paths'])
    require(all(p.parts and not p.is_absolute() and '..' not in p.parts for p in paths),
            'Unsafe local research path')
    return hashlib.sha256(data).hexdigest(), held, paths


def asset_reasons(entries, held):
    # A stable Wiki address may now point to an independently sourced replacement.
    return {row['id']: held[row['content_sha256']] for row in entries if row['kind'] == 'assets'
            and row.get('content_sha256') in held}


def blocked_entries(entries, resolver, reasons):
    """Visit actual consumers only when the active Registry still contains a held file."""
    from .bundle import title_key
    if not reasons:
        return {}
    titles = {title_key(row['title'], row['namespace']): row['id'] for row in entries}
    consumers = defaultdict(set)
    for row in entries:
        identity = row['id']
        parents = set(resolver.resolve(row))
        if row['kind'] != 'assets':
            for kind, name in dependencies(resolver.read_text(row), source_id=identity):
                namespace, prefix = (828, 'Module:') if kind == 'module' else (10, 'Template:')
                if parent := titles.get(title_key(prefix + name, namespace)):
                    parents.add(parent)
        for parent in parents:
            consumers[parent].add(identity)
    blocked = defaultdict(set)
    pending = deque((key, key) for key in reasons)
    while pending:
        item, asset = pending.popleft()
        if asset not in blocked[item]:
            blocked[item].add(asset)
            pending.extend((consumer, asset) for consumer in consumers[item])
    return blocked
