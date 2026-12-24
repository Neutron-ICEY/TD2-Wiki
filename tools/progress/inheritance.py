"""Resolve collectible templates without changing any parent records."""
import re


def lineage(row, by_name, parent, identity):
    """Child first. Missing or circular parents cannot be used as evidence."""
    chain = []
    seen = set()
    while row is not None:
        uid = identity(row)
        if not uid or uid in seen:
            raise ValueError(f'Missing or cyclic collectible UID: {uid}')
        chain.append(row)
        seen.add(uid)
        name = parent(row)
        if not name:
            break
        row = by_name.get(name.lower())
        if row is None:
            raise ValueError(f'Unknown collectible template: {name}')
    return chain


def inherited(chain, field, get):
    """Only absent fields inherit. NULLREFERENCE and empty strings are explicit overrides."""
    for row in chain:
        value = get(row, field)
        if value is not None:
            return row, value
    return None, None


def pointer(value):
    """A field's own UID (inside angle brackets) is never the target UID."""
    match = re.search(r'(?:^|\s)([a-f0-9]{32})\s*$', value or '', re.I)
    return match[1].upper() if match else None
