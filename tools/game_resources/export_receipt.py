"""Validate daily coverage from a completed export without running the exporter."""
from . import ROOT, read_json


KINDS = ('images', 'materials', 'raw_files')


def known_image_collisions(index_sha256):
    """Counts of distinct indexed images observed writing the same output path."""
    return read_json(ROOT / 'data/asset-import/hunter-image-collisions.json').get(index_sha256, {})


def recorded_passes(receipt):
    # Early single-filter receipts recorded the filter only in options.
    options = receipt['options']
    queries = options.get('queries', [options.get('query', '')])
    passes = []
    for row in receipt['passes']:
        if 'query' not in row:
            if len(queries) != 1:
                raise ValueError('MISSING_EXPORT_PASS_QUERY')
            row = dict(row, query=queries[0])
        passes.append(row)
    return passes


def _daily_names(selection, required):
    for path in set(required) | {p + '/' for p in selection['discovery_directories']}:
        kind, name = path.casefold().split('/', 1)
        if kind == 'images':
            name = name.removesuffix('.png')
        if kind == 'raw_files':
            name = name.removesuffix('.decompiled')
        yield kind, name


def covers_daily(selection, required, kinds, passes):
    """Check each directory prefix and registered input against the actual type/filter pair."""
    needs = list(_daily_names(selection, required))
    for kind in kinds:
        filters = []
        for row in passes:
            if kind in row['types']:
                query = row['query']
                if row.get('status') == 'committed' and row.get('attempts'):
                    query = row['attempts'][-1].get('applied_query', query)
                filters.append(query.casefold())
        if '' in filters:
            continue
        for resource_type, name in needs:
            if resource_type == kind and not any(q in name for q in filters):
                return False
    return True
