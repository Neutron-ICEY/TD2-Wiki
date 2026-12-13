"""Assemble the on-demand ranking tool from the same sources as the Reader."""
import argparse
from html.parser import HTMLParser
import json
import re

from tools.brand_sets import navbox
from tools.equipment import weapons
from tools.identity import ROOT, raw_json, read_json, registry
from tools.publish import require
from tools.search_index import search_index

TABS = [
    ('装备', 'brands', '品牌'), ('装备', 'gear_sets', '装备组'),
    ('装备', 'named', '具名装备'), ('装备', 'exotics', '奇特装备'),
    ('武器', 'normal', '常规武器'), ('武器', 'named', '具名武器'), ('武器', 'exotics', '奇特武器'),
]


class Navbox(HTMLParser):
    """Read labels, groups, targets and images in the same order as the navigation cards."""
    def __init__(self, text):
        super().__init__()
        self.sections = {}
        self.section = self.slot = self.field = ''
        self.card = None
        self.n = 0
        self.feed(text)
        self.close()
        if self.n != text.count('class="td2-navbox-card"'):
            raise ValueError(f'Incomplete navigation: {self.n}')

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.field = a.get('class', '').split(' ')[0]
        if self.field == 'td2-navbox-panel':
            self.section = a['data-section']
            self.slot = ''
            self.sections[self.section] = []
        if self.field == 'td2-navbox-card':
            self.card = dict(id=a['data-target'], slot=self.slot, hint=a.get('title', ''))

    def handle_data(self, data):
        if self.field == 'td2-navbox-slot-label':
            self.slot = data.strip()
        if self.card is None:
            return
        if self.field == 'td2-navbox-icon':
            if not data.startswith('[[File:'):
                raise ValueError(f'Invalid artwork: {data}')
            self.card['icon'] = data[7:].split('|', 1)[0]
        if self.field == 'td2-navbox-name':
            target, label = data.removeprefix('[[').removesuffix(']]').rsplit('|', 1)
            if target != self.card['id'] or not label:
                raise ValueError(f'Invalid link: {data}')
            self.card['name'] = label

    def handle_endtag(self, tag):
        self.field = ''
        if tag == 'div' and self.card is not None:
            if not self.card.get('icon') or not self.card.get('name'):
                raise ValueError(f'Incomplete card: {self.card}')
            self.sections[self.section].append(self.card)
            self.card = None
            self.n += 1


def catalog(root, entries):
    pages = {row['title']: row['id'] for row in entries if row['namespace'] == 0}
    files = {row['id']: row['title'].split(':', 1)[1] for row in entries if row['kind'] == 'assets'}
    known = set(files.values())
    named_weapons, fit = {}, {}
    for entity in read_json(root/'data/equipment/records.json')['entities'].values():
        if entity['template'] != '武器信息':
            continue
        for row in entity['collections']['武器型号资料']['rows']:
            model = row['data']
            if model['kind'] == 'named':
                named_weapons[entity['page_title'], model['装备名称']] = weapons.named_entry_id(model)
            box = model['art_fit']
            fit[files[model['asset_ref']]] = [box[k] for k in ('x', 'y', 'w', 'h', 'width', 'height')]

    nav = {'装备': Navbox(navbox.source(root)).sections, '武器': Navbox(weapons.navigation()).sections}
    tabs = []
    for family, key, name in TABS:
        cards = nav[family][key]
        for card in cards:
            page, _, anchor = card['id'].partition('#')
            if key == 'named':
                card['uid'] = named_weapons[page, anchor] if family == '武器' else anchor
            else:
                card['uid'] = pages[page]
            if family == '武器':
                require(card['icon'] in fit, 'Missing weapon image bounds: ' + card['name'])
        tabs.append(dict(key=family + '-' + key, name=name, family=family, weapon=family == '武器',
                         named=key == 'named', cards=cards))

    enemies = raw_json(root/'data/enemies/navigation.json')
    for key, name in (('factions', '势力'), ('classes', '兵种')):
        cards = []
        for row in enemies[key]:
            x, y, w, h, iw, ih = row['rect']
            require(0 <= x < x+w <= iw and 0 <= y < y+h <= ih, 'Invalid sprite: ' + row['uid'])
            cards.append(dict(uid=row['uid'], name=row['name'], icon=files[row['asset_ref']], rect=row['rect']))
        tabs.append(dict(key='敌人-' + key, name=name, family='敌人', cards=cards))

    short_names = raw_json(root/'ui/tier-list/short-names.json')
    aliases = {}
    logo = files['site-logo-division2-en']
    images = {logo}
    for tab in tabs:
        labels = short_names.get(tab['name'], {})
        require(tab['cards'], 'Empty ranking category: ' + tab['name'])
        for card in tab['cards']:
            uid = card['uid']
            require(uid and uid not in aliases and card['icon'] in known, 'Invalid ranking card: ' + uid)
            images.add(card['icon'])
            if short := labels.get(card['name']):
                card['short'] = short
            terms = [card.get(field) for field in ('name', 'short', 'hint', 'slot')]
            aliases[uid] = list(dict.fromkeys(filter(None, terms)))
    return dict(tabs=tabs, fit={k: v for k, v in fit.items() if k in images},
                logo=logo, index=search_index(aliases)), sorted(images)


def bundle(root, entries, app):
    data, files = catalog(root, entries)
    search = (root/'ui/search/index.mjs').read_text('utf8')
    require(search.count('export function searchRows(') == 1, 'Check the shared search entry')
    search = search.replace('export function searchRows(', 'function searchRows(')
    layout = json.dumps((app.parent/'layout.html').read_text('utf8'), ensure_ascii=False)
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    script = app.read_text('utf8')
    js = ("(() => {\n'use strict';\n" + search + '\nconst catalog = ' + payload +
          ';\nconst layout = ' + layout + ';\n' + script + '\n})();\n')
    return js.encode('utf8'), files


def style_page(root):
    # The loader precedes the on-demand script, so render the calculator's native glyph at build time.
    shared = root / 'ui/calculators'
    glyphs = re.findall(r'native:\s*`([^`]+)`', (shared / 'loader.js').read_text('utf8'))
    require(len(glyphs) == 1 and '${' not in glyphs[0], 'Check the calculator native loading glyph')
    css = (shared / 'loader.css').read_text('utf8')
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S).strip()
    local = (root / 'ui/tier-list/style.css').read_text('utf8')
    return (f'<style>\n{css}\n{local}</style>\n'
            '<div class="td2-tier-loading td2-calculator-status" role="status">\n'
            f'<span class="td2-loader td2-loader--native" aria-hidden="true">{glyphs[0]}</span>\n'
            '<span class="td2-calculator-status-label">正在加载</span>\n</div>\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Assemble the ranking page style and shared loading indicator')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    entry = next(r for r in registry() if r['id'] == 'site-tier-list-style')
    require(entry['ownership'] == 'generated' and entry['generator'] == 'tools.tier_list'
            and entry['source'] == 'wiki/pages/site/TD2排名样式.wiki', 'Unexpected ranking style target')
    target = ROOT / entry['source']
    data = style_page(ROOT).encode('utf8')
    if args.write:
        target.write_bytes(data)
    else:
        require(target.read_text('utf8') == data.decode('utf8'), 'Run tools.tier_list --write')
