"""Resolve search entries against canonical page registrations, including fragments."""
import argparse

from tools import generation
from tools.equipment.admission import Admission
from tools.identity import ROOT
from tools.publish.bundle import read_json, require
from tools.resource_topic import check_material_links

OWNER = 'tools/search_pages.py@v1'


def generate(root=ROOT, *, check=False):
    registry = read_json(root / 'publishing/registry.json')
    pages = {r['id']: r for r in registry['entries'] if r['kind'] == 'pages' and r['namespace'] == 0}
    if 'resource-index' in pages:
        check_material_links(root, registry['entries'], Admission.load(root))
    outputs = {}
    for entry in registry['entries']:
        if entry.get('generator') != OWNER:
            continue
        links = []
        for target in entry['search_targets']:
            page = pages.get(target['page'])
            require(page and page.get('generator') != OWNER, 'Search target must be a primary page: ' + entry['id'])
            fragment = target.get('fragment', '')
            require(not any(c in fragment for c in '#[]|{}\r\n'), 'Invalid fragment: ' + entry['id'])
            links.append(page['title'] + ('#' + fragment if fragment else ''))
        require(links and len(set(links)) == len(links), 'Missing or duplicated search target: ' + entry['id'])
        if entry['kind'] == 'redirects' and len(links) == 1:
            text = '#REDIRECT [[' + links[0] + ']]\n'
        else:
            require(entry['kind'] == 'pages' and len(links) > 1, 'Invalid disambiguation: ' + entry['id'])
            lines = []
            for link in links:
                host, separator, _ = link.partition('#')
                label = '|' + host + ' · ' + entry['title'] if separator else ''
                lines.append('* [[' + link + label + ']]')
            text = entry['title'] + '可以指以下条目。\n\n' + '\n'.join(lines) + '\n'
        outputs[entry['source']] = text
    return generation.apply(generation.plan(root, outputs, registry, dict.fromkeys(outputs, OWNER)), check)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['generate', 'check'])
    print(len(generate(check=parser.parse_args().mode == 'check')))
