"""Only the map owns its base page, regions, layer definitions and physical places."""
from tools.season_topic.projection import lua


def places_with_tasks(data):
    """The main and invaded versions of a mission can have a single physical entrance."""
    places = {row['uid']: dict(row) for row in data['locations']}
    for group in data['tracks']:
        for i, row in enumerate(group['rows'], 1):
            ref = row.get('place')
            if not ref:
                continue
            point = places[ref['uid']]
            if not point.get('task') or any(point[k] != ref[k] for k in ('layer', 'region')):
                raise ValueError('Mismatched mission entrance: ' + row['uid'])
            anchor = f"{group['id']}-{i}"
            if anchor != point['task']:
                point.setdefault('other_tasks', []).append(dict(anchor=anchor, name=group['name']))
    return list(places.values())


def project_map(emit, data):
    for key, label, source in [('regions', '区域', 'atlas'), ('layers', '图层', 'layers'), ('places', '地点', 'locations')]:
        rows = places_with_tasks(data) if source == 'locations' else data[source]
        emit('map-' + key + '-data', 'wiki/modules/map/' + key + '.lua',
             'Module:TD2地图数据/' + label, 'return ' + lua(rows) + '\n')
    emit('map', 'wiki/pages/map.wiki', '地图', '{{TD2地图页}}\n')
