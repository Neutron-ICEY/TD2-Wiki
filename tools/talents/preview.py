"""Preview the same raw Gadgets and page titles as the production Reader."""
import json
import re
import shutil
from html import unescape
from urllib.parse import quote

from tools.publish import require
from tools.publish.bundle import read_json
from . import PAGES, bundles, project

SLUGS = {uid: slug.lower() for uid, slug in PAGES.items()}


def destinations(catalog):
    links = {item['l'] for item in catalog.items.values()}
    links.update(n['l'] for s in catalog.data['specialization-index']['SPEC'] for n in s['n'] if 'l' in n)
    return sorted(links)


def targets(entries, links):
    titles = {v.partition('#')[0] for v in links}
    rows = {k: r for k, r in entries.items() if r['title'] in titles and r['namespace'] == 0}
    require(len(rows) == len(titles), 'Missing local link target')
    return rows


def check_targets(links, folder, urls):
    anchors = {}
    for link in links:
        title, _, fragment = link.partition('#')
        if title not in anchors:
            body = (folder / urls[title]).read_text('utf8')
            anchors[title] = [unescape(v) for v in re.findall(r'\sid="([^"]+)"', body)]
        if fragment:
            require(anchors[title].count(fragment) == 1, 'Missing or ambiguous link: ' + link)
    print(f'Checked {len(links)} links to {len(anchors)} pages, {sum("#" in v for v in links)} fragments')


def install(root, entries, folder, urls, *, images='images', without_assets=False, catalog=None, frontend=None):
    """Mock only the Wiki URL/loader boundary. Reader must initiate each script request."""
    bindings = read_json(root / 'publishing/reader-editor-production.json')['resource_naming']['talent_pages']
    catalog = catalog or project(root, entries)
    scripts = bundles(root, entries, bindings, catalog)
    routes = dict(urls)
    for row in bindings:
        body, names, _ = scripts[row['page']]
        if frontend:
            require((frontend / 'resources' / row['file']).read_bytes() == body, 'Stale frontend ' + row['file'])
        (folder / row['file']).write_bytes(body)
        routes[row['title']] = row['file']
        if not without_assets:
            for name in names:
                target = folder / images / name
                if not target.exists():
                    shutil.copyfile(catalog.files[name], target)
    for link in destinations(catalog):
        title = link.partition('#')[0]
        routes.setdefault(title, 'https://td2.huijiwiki.com/wiki/' + quote(title))
    mapping = json.dumps(routes, ensure_ascii=False)
    prefix = json.dumps(images + '/')
    loader = """(() => {
  const pages = """ + mapping + """;
  mw.util.getUrl = title => title.startsWith('Special:FilePath/')
    ? """ + prefix + """ + encodeURIComponent(title.slice('Special:FilePath/'.length))
    : pages[title] || location.href.split('#')[0];
  mw.loader = {
    using: () => Promise.resolve(),
    getScript: url => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = reject;
      script.src = url;
      document.head.append(script);
    })
  };
})();
"""
    (folder / 'growth-preview.js').write_text(loader, 'utf8', newline='\n')


def mount(body, style):
    result, count = re.subn(r'\{\{#html:TD2成长资料样式\|\{\}\s*\}\}', lambda _: style, body)
    require(count == 1, 'Missing growth page style')
    return result
