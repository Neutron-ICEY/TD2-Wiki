"""Build the formal Reader and article samples for local front-end review."""
import argparse
from datetime import datetime, time, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import html
import json
from pathlib import Path
import re
import shutil
from urllib.parse import quote, unquote

from tools import equipment_query
from tools.brand_sets.production import reader_styles
from tools.equipment.preview import render, relative_images, write_reader_css
from tools.identity import registry
from tools.skills.preview import render_citations
from tools.talents import preview as growth

ROOT = Path(__file__).resolve().parents[1]
PREVIEW_DATE = datetime(2026, 12, 9, 4, tzinfo=timezone.utc)
TOPICS = {row['id']: row['id'] for row in registry(ROOT)
          if row['kind'] == 'pages' and (row['source'].startswith(('wiki/pages/seasons/', 'wiki/pages/events/',
                                                                     'wiki/pages/progress/')) or row['id'] == 'map')}
REWARD_SAMPLES = {
    'weapon-page-5d4179f1569771580000db08f5a8cf47': 'weapon-acs12',
    'weapon-page-66db060453393e1e000002ebb2809413': 'weapon-super90',
    'weapon-page-b0050135685387a20005b6d2f20cfff0': 'weapon-shroud',
    'weapon-page-b00501356ae87c95001d2fb67e23b83d': 'weapon-august',
    'weapon-page-5d4179f15698e1580007d236e36faac2': 'weapon-x45',
    'weapon-page-5d4179f15b72db350001bd552521e246': 'weapon-1886',
    'exotic-page-b00501356ae8925f00038e3fa871dcd7': 'exotic-forward-observer',
    'brand-511-tactical': 'brand-511-tactical',
    'brand-page-346395bc5f16893600033057664d551b': 'brand-belstone',
    'brand-page-4cdce5b25aab9f7900068a9e05c08900': 'brand-gila',
    'brand-page-b0050135655387960007d89a8aeda2a1': 'brand-palisade',
    'gear-set-d1': 'gear-set-d1',
}
ARTICLES = {
    **TOPICS,
    **growth.SLUGS,
    'td2-home': 'home', 'weapon-index': 'weapon-index', 'equipment-index': 'equipment-index',
    'hub-reference': 'hub-reference', 'hub-mechanics': 'hub-mechanics',
    'hub-calculators': 'hub-calculators', 'hub-versions': 'hub-versions',
    'skill-index': 'skill-index', 'mechanic-threat': 'threat', 'mechanic-suppression': 'suppression',
    'site-damage-simulator-guide': 'guide', 'site-threat-calculator-guide': 'threat-guide',
    'crafting-acquisition-guide': 'crafting-acquisition',
    equipment_query.PAGE: 'equipment-query',
    'prototype-index': 'prototype', 'mechanic-paradox-detail': 'paradox', 'resource-index': 'resources',
    'site-copyright': 'copyright',
}
STYLE_PAGES = {
    'td2-home': 'TD2首页样式', 'prototype-index': 'TD2原型样式',
    'mechanic-paradox-detail': 'TD2原型样式', 'resource-index': 'TD2资源样式',
}
INSPECTOR_SAMPLES = {'brand-page-4cdce5b25aabebbd00006a514df570bd': 'brand-wyvern',
                     'exotic-page-b005013568ff53c70003883405545ff8': 'exotic-beacon',
                     'weapon-page-346395bc5e68b0350003a5187759c9d8': 'weapon-scorpio',
                     'weapon-page-66db06045347bd7e00001eb56094f70b': 'weapon-double-barrel',
                     'brand-page-4cdce5b25aabbc1600068ab00551e451': 'brand-china',
                     'brand-page-4cdce5b25aabec8a00006a6a9626da64': 'brand-hana',
                     'brand-page-4cdce5b25aabeb2300006a49ceb05462': 'brand-grupo', 'brand-511-tactical': 'brand-511-tactical', 'brand-page-4cdce5b25aaa433f0004b8cee95d08ec': 'brand-providence', 'exotic-page-coyote': 'exotic-coyote', 'exotic-page-investor': 'exotic-investor', 'exotic-page-f58bdd56639c3065000c8c94b6c52400': 'exotic-ninjabike', 'gear-set-a1': 'gearset-ortiz', 'gear-set-z': 'gearset-hardwired', 'gear-set-j': 'gearset-striker', 'skill-family-fe84e8db5db2bf060003daf36b70060b': 'skill-decoy', 'skill-family-d165bd135b75584e0001cecf0bbf2002': 'skill-drone', 'skill-family-d165bd135b7558b60001ced9956cb876': 'skill-shield', 'weapon-page-5d4179f1569771580000db08f5a8cf47': 'weapon-acs12', 'weapon-page-b00501356785344d000383ab4f58da24': 'weapon-oxpecker', 'weapon-page-5d4179f15ad5f40900006e66c5e6ec16': 'weapon-tac50'}

MAGIC_WORDS = re.compile(r'__(?:NOTITLE|NOTOC|NOEDITSECTION|NOCOMMENT|NOREC|FORCETOC)__')

# MediaWiki BlockLevelPass: a line containing one of these tags neither opens nor joins a paragraph.
OPEN_BLOCK = re.compile(r'<(?:table|h[1-6]|pre|tr|p|ul|ol|dl|li|/tr|/td|/th)\b', re.I)
CLOSE_BLOCK = re.compile(r'<(?:/table|/h[1-6]|td|th|/?blockquote|/?div|hr|/pre|/p|/li|/ul|/ol|/dl|/?center)\b', re.I)


def convert_tables(text):
    out, rows, table, cell = [], None, None, None

    def split_cell(chunk):
        # "attrs | content" -> (attrs, content); links are already HTML, so a bare | separates attributes
        if '|' in chunk:
            left, right = chunk.split('|', 1)
            if '=' in left and '<' not in left:
                return ' ' + left.strip(), right.strip()
        return '', chunk.strip()

    for line in text.split('\n'):
        stripped = line.strip()
        if table is None:
            if stripped.startswith('{|'):
                table = {'attrs': stripped[2:].strip(), 'caption': '', 'rows': []}
                rows = table['rows']
                cell = None
            else:
                out.append(line)
            continue
        if stripped.startswith('|}'):
            body = ''.join('<tr' + (' ' + a if a else '') + '>' + ''.join('<%s%s>%s</%s>' % (t, at, c, t) for t, at, c in cells) + '</tr>'
                           for a, cells in rows if cells)
            cap = '<caption>' + table['caption'] + '</caption>' if table['caption'] else ''
            out.append('<table' + (' ' + table['attrs'] if table['attrs'] else '') + '>' + cap + '<tbody>' + body + '</tbody></table>')
            table = None
            continue
        if stripped.startswith('|+'):
            table['caption'] = stripped[2:].strip()
        elif stripped.startswith('|-'):
            rows.append((stripped[2:].strip(), []))
            cell = None
        elif stripped.startswith('!') or stripped.startswith('|'):
            if not rows:
                rows.append(('', []))
            tag, sep = ('th', '!!') if stripped[0] == '!' else ('td', '||')
            for chunk in stripped[1:].split(sep):
                attrs, content = split_cell(chunk)
                cell = [tag, attrs, content]
                rows[-1][1].append(cell)
        elif cell is not None:
            cell[2] += '\n' + line
    return '\n'.join(out)


def convert_lists(text):
    def block(match):
        lines = match[0].rstrip('\n').split('\n')
        html_out, stack = [], []
        for line in lines:
            marks = re.match(r'[*#]+', line)[0]
            content = line[len(marks):].strip()
            depth = len(marks)
            while len(stack) > depth:
                html_out.append('</li></' + stack.pop() + '>')
            if len(stack) == depth and stack:
                html_out.append('</li>')
            while len(stack) < depth:
                kind = 'ol' if marks[len(stack)] == '#' else 'ul'
                stack.append(kind)
                html_out.append('<' + kind + '>')
            html_out.append('<li>' + content)
        while stack:
            html_out.append('</li></' + stack.pop() + '>')
        return ''.join(html_out) + '\n'
    return re.sub(r'^(?:[*#][^\n]*(?:\n|$))+', block, text, flags=re.M)


def convert_paragraphs(text):
    """Wrap inline lines like MediaWiki, so the preview shows the <p> that grid and flex containers receive online."""
    out, in_block, open_p, pending = [], False, False, ''
    for line in text.split('\n'):
        closing = CLOSE_BLOCK.search(line)
        if closing or OPEN_BLOCK.search(line):
            pending = ''
            if open_p:
                out.append('</p>')
                open_p = False
            in_block = not closing
        elif not in_block:
            if not line.strip():
                if pending:
                    out.append(pending + '<br />')
                    pending, open_p = '', True
                else:
                    pending = '</p><p>' if open_p else '<p>'
                continue
            if pending:
                out.append(pending)
                pending, open_p = '', True
            elif not open_p:
                out.append('<p>')
                open_p = True
        out.append(line)
    if open_p:
        out.append('</p>')
    return '\n'.join(out)


def article_markup(body):
    body = convert_tables(body)
    body = re.sub(r"\x27{3}(.+?)\x27{3}", r'<b>\1</b>', body)
    body = re.sub(r"''(.+?)''", r'<i>\1</i>', body)
    body = convert_paragraphs(convert_lists(body))
    return body


def thumbs(raw):
    # [[File:X|thumb|center|780px|caption]] -> MediaWiki's thumbnail markup (rendered link inside)
    def repl(m):
        parts = m[1].split('|')
        name, opts = parts[0], parts[1:]
        if 'thumb' not in opts:
            return m[0]
        size = next((o for o in opts if re.fullmatch(r'\d+px', o)), '220px')
        caption = next((o for o in reversed(opts) if o not in ('thumb', 'center', 'left', 'right', 'none') and not re.fullmatch(r'\d+px', o) and not o.startswith(('link=', 'alt='))), '')
        align = 'center' if 'center' in opts else ('tleft' if 'left' in opts else 'tright')
        inner = '<div class="thumb tnone"><div class="thumbinner" style="width:' + str(int(size[:-2]) + 2) + 'px;">[[File:' + name + '|' + size + '|link=]]<div class="thumbcaption">' + caption + '</div></div></div>'
        return '<div class="center">' + inner + '</div>' if align == 'center' else inner.replace('tnone', align)
    return re.sub(r'\[\[(?:File|文件):([^\[\]]+(?:\[\[[^\]]*\]\][^\[\]]*)*)\]\]', lambda m: repl(type('M', (), {'__getitem__': lambda s, i: m[0] if i == 0 else m[1]})()), raw)


def footnotes(body):
    body = render_citations(body)
    notes = []

    def ref(m):
        notes.append(m[1])
        n = len(notes)
        return '<sup class="reference" id="cite_ref-%d"><a href="#cite_note-%d">[%d]</a></sup>' % (n, n, n)
    body = re.sub(r'<ref>(.*?)</ref>', ref, body, flags=re.S)
    items = ''.join('<li id="cite_note-%d"><span class="mw-cite-backlink"><a href="#cite_ref-%d">↑</a></span> <span class="reference-text">%s</span></li>' % (i, i, t)
                    for i, t in enumerate(notes, 1))
    return re.sub(r'<references\s*/>', '<div class="mw-references-wrap"><ol class="references">' + items + '</ol></div>', body)


def review_images(body):
    return re.sub(r'(?<=[\s"\x27])images/', '../images/', relative_images(body))


def preview_instant(as_of):
    instant = as_of if isinstance(as_of, datetime) else datetime.combine(as_of, time())
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=timezone(timedelta(hours=8)))
    return instant.astimezone(timezone.utc)


def preview_runtime(title, instant=None):
    config = {'wgNamespaceNumber': 0, 'wgPageName': title, 'wgAction': 'view', 'wgIsArticle': True,
              'wgUserGroups': ['*'], 'wgUserId': 0, 'wgArticleId': 0}
    preset = json.dumps(config, ensure_ascii=False)
    stub = ('window.mw={config:{get:function(k){return ' + preset + '[k];}},'
            'util:{getUrl:function(){return location.href.split("#")[0];}},hook:function(){return {add:function(){}}}};')
    if instant is not None:
        stub += f'Date.now = () => {int(instant.timestamp() * 1000)} + Math.floor(performance.now());'
    return '<script>' + stub + '</script>'


def copy_reader_resources(directory):
    naming = json.loads((ROOT/'publishing/reader-editor-production.json').read_bytes())['resource_naming']
    # write_reader_css already localizes TD2Reader.css and its image URLs.
    sheets = reader_styles(naming)[1:]
    for row in sheets + naming['enhancements']:
        shutil.copyfile(ROOT / row['source'], directory / row['file'])
    return ''.join(f'<link rel="stylesheet" href="{row["file"]}">' for row in sheets)


def enhancements(body):
    # Register the same page-only scripts before Reader handles DOMContentLoaded.
    scripts = []
    if 'data-season-section=' in body and any(k in body for k in ('sd-rail', 'sd-tiers', 'sd-all', 'data-levels=')):
        scripts.append('TD2Season.js')
    if 'data-progress=' in body:
        scripts.append('TD2Progress.js')
    if 'data-map=' in body:
        scripts.append('TD2Map.js')
    if 'td2-radio' in body or 'data-spoken=' in body:
        scripts.append('TD2Comms.js')
    return ''.join(f'<script src="{file}"></script>' for file in scripts)


def reward_samples(entries, *, without_assets=False):
    """Include linked historical rewards while keeping existing preview URLs stable."""
    from tools.season_topic.projection import projections

    _, refs = projections(ROOT, entries.values())
    if not without_assets:
        refs.check_files()
    return REWARD_SAMPLES | {key: key for key in sorted(refs.pages - TOPICS.keys() - REWARD_SAMPLES.keys())}


def reward_redirects(entries, urls):
    """Keep named weapon selections when leaving a reward list in either local preview."""
    for key, row in entries.items():
        if not key.startswith('weapon-named-'):
            continue
        redirect = (ROOT / row['source']).read_text('utf8')
        match = re.search(r'\[\[([^#\]]+)#([^\]]+)\]\]', redirect)
        if match and match[1] in urls:
            urls[row['title']] = urls[match[1]] + '#' + quote(match[2])


def topic_styles(source, entries):
    styles = {row['title']: row for row in entries.values() if row['title'].startswith('Html:')}
    css = []

    def include(match):
        row = styles['Html:' + match[1]]
        css.append((ROOT / row['source']).read_text('utf8'))
        return ''

    raw = re.sub(r'\{\{#html:([^|{}]+)\|\{\}\s*\}\}', include, MAGIC_WORDS.sub('', source))
    return raw, ''.join(css)


def offline_skin(pages, without_assets, images='images'):
    """Use local equivalents in the preview only. Explicit skin captures take precedence."""
    css = pages / 'reader.css'
    background = 'none' if without_assets else f'url("{images}/TD2-UI-DamageSimulator-Background.png")'
    sheet = re.sub(r'url\("https://ubi-static-website-hosting-prod\.ubisoft\.com/division2/prod/[^"]+\.png"\)',
                   background, css.read_text('utf8'))
    sheet = sheet.replace('url("/wiki/Special:FilePath/TD2-UI-DamageSimulator-Background.png")', background)
    css.write_text(sheet, encoding='utf8')
    css = pages / 'common.css'
    sheet = css.read_text('utf8').replace('url("https://fs.huijiwiki.com/www/resources/font/Sansation_Regular.ttf") format("truetype")',
                                          'local("Sansation")')
    css.write_text(sheet, encoding='utf8')


def document(title, body, styles='', home=False, instant=None, without_assets=False):
    heading = '' if home else '<header id="firstHeading" class="page-header"><h1>' + html.escape(title) + '</h1></header>'
    background = 'none' if without_assets else 'url("../images/TD2-UI-DamageSimulator-Background.png")'
    return f"""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<script>document.documentElement.classList.add('client-js')</script>
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{html.escape(title)}</title>
<link rel="stylesheet" href="skin.css"><link rel="stylesheet" href="common.css"><link rel="stylesheet" href="reader.css">
<style>
body {{margin:0; min-height:100vh; color:#f5f5f5; line-height:1.5; background:#191919}}
main {{max-width:74rem; margin:auto; padding:clamp(.8rem, 3vw, 2.5rem)}}
html:has(body.ns-0.action-view) body.ns-0:not(:has(#td2-threat-content,.td2-calculator,#td2-damage-simulator))::before {{background-image:{background}}}
</style>{styles}</head><body class="ns-0 ns-subject action-view sitedir-ltr{' td2-home-page' if home else ''}">
<main id="wiki-body"><div id="content">{heading}<div id="bodyContent"><div id="mw-content-text" class="mw-content-ltr">
<div class="mw-parser-output">{body}</div></div></div></div></main>{preview_runtime(title, instant)}
<script src="reader.js"></script>{enhancements(body)}<script src="preview-collapsible.js"></script></body></html>"""


def site_preview(home, entries, output, urls):
    """Render the two editable Huiji slots outside the article, without changing Reader samples."""
    def slot(key):
        row = entries[key]
        return render((ROOT / row['source']).read_text('utf8'), output, urls,
                      namespace=row['namespace'], page_title=row['title'])

    nav = ('<nav class="preview-subnav"><a href="site.html">'
           '<img src="../images/TD2-UI-TheDivision2-Logo.png" alt="">全境封锁2国际服</a>'
           + slot('site-subnav') + '</nav>')
    css = """<style>
.preview-subnav {display:flex;align-items:center;flex-wrap:wrap;background:#242424;padding:0 4%;position:relative;z-index:10}
.preview-subnav a,.preview-subnav button {display:flex;align-items:center;gap:.6rem;padding:.7rem .9rem;color:#eee;white-space:nowrap}
.preview-subnav img {width:54px}
.preview-subnav button {background:none;border:none;cursor:pointer}
.preview-subnav button::after {content:"▾"}
.preview-subnav div {position:relative}
.preview-subnav ul {display:none;position:absolute;list-style:none;min-width:100%;background:#282828;margin:0;padding:4px 0}
.preview-subnav li a {box-sizing:border-box;height:34px;padding-block:0}
.preview-subnav div:is(:hover,:focus-within) ul {display:block}
.preview-subnav :is(button,a):is(:hover,:focus-visible) {background:#393939;color:#ffaf10}
</style>"""
    return (home.replace('</head>', css + '</head>').replace('<main id="wiki-body">', nav + '<main id="wiki-body">')
            .replace('</main>', slot('site-footer') + '</main>'))


def query_preview(entries, pages, urls, catalog):
    """Route the same query payload to this preview's local Reader samples."""
    naming = json.loads((ROOT/'publishing/reader-editor-production.json').read_bytes())['resource_naming']
    routes = dict(urls)
    local = {name.replace(' ', '_'): path for name, path in urls.items()}

    def link(match):
        name = unquote(match[1])
        return '"' + local.get(name, 'https://td2.huijiwiki.com/wiki/' + match[1])

    for key, (body, _) in equipment_query.bundles(ROOT, entries, naming, catalog).items():
        row = naming[key]
        routes[row['title']] = row['file']
        text = re.sub(r'"/wiki/([^"#?]+)', link, body.decode('utf8'))
        (pages / row['file']).write_text(text, encoding='utf8', newline='\n')
    return routes


def build(output, *, as_of=None, without_assets=False):
    from tools.homepage_preview import huiji_snapshot

    if output.exists():
        raise ValueError('Use a fresh output directory')
    output.mkdir(parents=True)
    images = output / 'images'
    images.mkdir()
    pages = output / 'a'
    pages.mkdir()
    entries = {item['id']: item for item in registry(ROOT)}
    styles = {item['title'].split(':',1)[-1]: item for item in entries.values() if item['title'].startswith('Html:')}
    date = preview_instant(as_of) if as_of else PREVIEW_DATE
    if not without_assets:
        for row in entries.values():
            if row['kind'] == 'assets' and (ROOT / row['source']).is_file():
                shutil.copyfile(ROOT/row['source'], images / Path(row['source']).name)
        shutil.copyfile(ROOT/'tools/homepage-preview-avatar.png', images/'homepage-preview-avatar.png')
    write_reader_css(ROOT, pages, images='../images', without_assets=without_assets)
    site_css = copy_reader_resources(pages)
    for src,dest in [('wiki/pages/site/Common.css','common.css'),
                     ('ui/brand-sets/brand-sets.js','reader.js'),('tools/equipment/preview-skin.css','skin.css'),
                     ('tests/fixtures/frontend-review/preview-collapsible.js','preview-collapsible.js')]:
        shutil.copyfile(ROOT/src,pages/dest)
    offline_skin(pages, without_assets, '../images')
    snapshot = None if without_assets else json.loads((ROOT/'tools/homepage-preview-snapshot.json').read_bytes())
    skills = {key: INSPECTOR_SAMPLES.get(key, key) for key in entries if key.startswith('skill-family-')}
    # A historical reward can also be a named layout sample. Keep the sample's stable URL.
    ids = reward_samples(entries, without_assets=without_assets) | ARTICLES | INSPECTOR_SAMPLES | skills
    (pages/'skills.json').write_text(json.dumps(list(skills.values())), encoding='utf-8')
    urls = {entries[key]['title']: f'{name}.html' for key,name in ids.items()}
    reward_redirects(entries, urls)
    urls[entries['site-damage-simulator']['title']] = '../../sim/'
    urls[entries['site-threat-calculator']['title']] = '../../threat/'
    rows = list(entries.values())
    catalog = growth.project(ROOT, rows)
    routes = query_preview(rows, pages, urls, catalog)
    growth.install(ROOT, rows, pages, routes, images='../images', without_assets=without_assets, catalog=catalog)
    for key, slug in ids.items():
        row = entries[key]
        home = key == 'td2-home'
        source = (ROOT / row['source']).read_text(encoding='utf-8')
        source = MAGIC_WORDS.sub('', source)
        css = (ROOT / styles[STYLE_PAGES[key]]['source']).read_text(encoding='utf-8') if key in STYLE_PAGES else ''
        if key not in TOPICS and key != equipment_query.PAGE:
            source = re.sub(r'\{\{#html:[^|{}]+\|\{\}\s*\}\}', '', source)
        if home:
            source = huiji_snapshot(source, snapshot)
        # References expand to a block before MediaWiki's paragraph pass.
        body = footnotes(MAGIC_WORDS.sub('', render(thumbs(source), output, urls, today=date, page_title=row['title'])))
        if key in TOPICS:
            body, css = topic_styles(body, entries)
        elif key == equipment_query.PAGE:
            # This Html page also contains the loader, which must stay inside the tool.
            style = entries[key + '-style']
            tag = '{{#html:' + style['title'].split(':', 1)[1] + '|{} }}'
            if body.count(tag) != 1:
                raise ValueError('Missing equipment query loader')
            body = body.replace(tag, (ROOT / style['source']).read_text('utf8'))
        elif key in growth.SLUGS:
            body = growth.mount(body, (ROOT / entries['talents-style']['source']).read_text('utf8'))
        elif key in ARTICLES and slug not in {'home','weapon-index','skill-index','equipment-index'}:
            body = article_markup(body)
        body = review_images(body)
        rendered = document(row['title'], body, styles=site_css + css, home=home,
                            instant=date if as_of else None, without_assets=without_assets)
        if key in growth.SLUGS or key == equipment_query.PAGE or 'td2-source-heading' in body:
            rendered = rendered.replace('</body>', '<script src="growth-preview.js"></script></body>')
        (pages / (slug + '.html')).write_text(rendered, encoding='utf-8')
        if home:
            (pages / 'site.html').write_text(site_preview(rendered, entries, output, urls), encoding='utf8')
        print(slug,flush=True)
    source = "{{机制页头|赛季=Y8S4 锋矛覆灭|范围=PvE}}\n\n{{TD2提示框|类型=失效|标题=示例：旧规则已改版|说明=下文保留旧版说明。}}\n\n{{机制导航}}"
    body = review_images(render(source,output,urls,page_title='机制组件'))
    (pages/'mechanic-templates.html').write_text(document('机制组件',body, styles=site_css, without_assets=without_assets),encoding='utf-8')


def bundle(output, simulator, **options):
    if output.exists():
        raise ValueError('Use a fresh output directory')
    if not simulator.is_relative_to(ROOT/'dist') or not (simulator/'sim/index.html').is_file():
        raise ValueError('Use an assembled Wiki simulator in dist')
    build(output/'pages', **options)
    shutil.copytree(simulator,output,dirs_exist_ok=True)
    for folder, key in [('sim', 'site-damage-simulator-guide'), ('threat', 'site-threat-calculator-guide')]:
        path = output / folder / 'index.html'
        help_link = f'<link rel="help" href="../pages/a/{ARTICLES[key]}.html">'
        path.write_text(path.read_text('utf8').replace('</head>', help_link + '</head>'), encoding='utf8')
    evidence = ROOT/'evidence/frontend/accepted-20261210'
    screenshots = output/'accepted'
    screenshots.mkdir()
    for part in ('reader','site'):
        for image in (evidence/part/'screenshots').glob('*.png'):
            shutil.copyfile(image,screenshots/image.name)
    shutil.copyfile(ROOT/'tests/fixtures/frontend-review/compare.html',output/'compare.html')


class ReviewServer(ThreadingHTTPServer):
    request_queue_size = 128


class ReviewHandler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--as-of', type=datetime.fromisoformat, help='Replay at an ISO time (default zone Beijing)')
    parser.add_argument('--without-assets', action='store_true', help='Render Reader pages without local images')
    parser.add_argument('--sim-build', type=Path, help='Include the existing Wiki simulator and assemble a comparison bundle')
    parser.add_argument('--serve', type=int, metavar='PORT', help='Serve an existing comparison bundle on loopback')
    args = parser.parse_args()
    output = args.output.resolve()
    if not output.is_relative_to(ROOT / 'dist') or output == ROOT / 'dist':
        raise ValueError('Put generated preview pages in a separate directory inside dist')
    if args.serve is not None and args.sim_build:
        parser.error('--serve uses an existing bundle')
    if args.sim_build:
        bundle(output, args.sim_build.resolve(), as_of=args.as_of, without_assets=args.without_assets)
    elif args.serve is None:
        build(output, as_of=args.as_of, without_assets=args.without_assets)
    else:
        if not (output/'compare.html').is_file() or not (output/'pages/a').is_dir():
            raise ValueError('Select the assembled comparison bundle')
        with ReviewServer(('127.0.0.1',args.serve),partial(ReviewHandler,directory=str(output))) as server:
            print(f'http://127.0.0.1:{server.server_port}/compare.html',flush=True)
            server.serve_forever()


if __name__ == '__main__':
    main()
