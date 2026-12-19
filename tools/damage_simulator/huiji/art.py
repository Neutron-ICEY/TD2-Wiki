"""Resolve calculator artwork against the same File entries as the Reader."""
from pathlib import PurePosixPath


def registered_files(manifest, entries):
    indexed = {entry['source']: entry for entry in entries if entry['kind'] == 'assets'}
    paths = {path for key, group in manifest.items() if key not in ('artFit', 'armorPicker', 'pages')
             for path in group.values() if path}
    paths.update(row['icon'] for group in manifest['armorPicker'] for row in group['rows'] if row['icon'])
    files = {}
    for path in sorted(paths):
        name = PurePosixPath(path).name
        entry = indexed.get(path)
        # The runtime uses the basename directly, even before publication of a new file.
        if not entry or not path.startswith('assets/') or entry['title'] != 'File:' + name or name in files:
            raise ValueError('Unregistered or ambiguous calculator artwork: ' + path)
        files[name] = entry
    return files
