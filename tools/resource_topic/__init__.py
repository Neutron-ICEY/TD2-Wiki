"""Currency identities shared by the resource page and links into it."""
from tools.identity import raw_json


def material_names(catalog, policy):
    names = {}
    for row in catalog['materials']:
        uid, label = row['uid'], row['name'] or {}
        name = label.get('zh') or label.get('en')
        if uid != uid.upper() or uid in names:
            raise ValueError('Invalid or duplicate material UID: ' + uid)
        policy.check_material(uid, name)
        names[uid] = name
    return names


def check_material_links(root, entries, policy):
    """A material title or alias must land on its own named currency, never another redirect."""
    if not any(row['id'] == 'resource-index' for row in entries):
        return
    catalog = raw_json(root / 'data/materials/catalog.json')
    names = material_names(catalog, policy)
    display = raw_json(root / 'data/brand-sets/equipment-ui.json')['material_display']
    labels = {'material-' + uid.lower(): {name} for uid, name in names.items() if name}
    guids = {row['uid']: row['name']['guid'] for row in catalog['materials'] if names[row['uid']]}
    for info in display.values():
        uid = info['native']['currency_uid']
        if names.get(uid) != info['name'] or guids.get(uid) != info['native']['name_guid']:
            raise ValueError('Material display differs from its currency: ' + uid)
        labels['material-' + uid.lower()].update(info.get('aliases', ()))
    aliases = set().union(*labels.values())
    for row in entries:
        targets = row.get('search_targets', [])
        entity = row.get('related_entity') or ''
        if entity.startswith('material:'):
            info = display.get(entity.removeprefix('material:'))
            if (not info or row['kind'] != 'redirects' or row['namespace'] != 0
                    or row['title'] not in ('材料/' + info['name'], '材料-' + info['name'])
                    or targets != [dict(page='resource-index', fragment='material-' + info['native']['currency_uid'].lower())]):
                raise ValueError('Material redirect identity differs: ' + row['id'])
        elif row['title'] in aliases or any(target['page'] == 'resource-index' and
                                            target.get('fragment', '').startswith('material-') for target in targets):
            for target in targets:
                anchor = target.get('fragment', '')
                if target['page'] != 'resource-index' or row['title'] not in labels.get(anchor, ()):
                    raise ValueError('Material search target differs: ' + row['id'])
