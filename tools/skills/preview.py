"""Build portable HTML using the production Lua, templates, artwork and Reader Gadget."""
import html
import json
import os
import shutil
import re
from pathlib import Path
from urllib.parse import quote
from tools.equipment.preview import relative_images, render
from tools.identity import raw_json
from tools.publish.bundle import stable_filename
from .catalog import OWNER, RECORDS
from .projection import family_page_id


def render_citations(body):
    """Expand the named Cite tags emitted by the Reader for the offline HTML page."""
    groups = {}
    def reference(match):
        name, group, text = match.groups()
        entries = groups.setdefault(group or '', {})
        number, anchors, first_text = entries.setdefault(name, (len(entries)+1, [], text))
        if text and text!=first_text:
            raise ValueError('Conflicting named skill footnote '+name)
        anchor = 'cite_ref-'+name+'-'+str(len(anchors)+1)
        anchors.append(anchor)
        label = (group+' ' if group else '')+str(number)
        return '<sup class="reference" id="'+anchor+'"><a href="#cite_note-'+name+'">['+label+']</a></sup>'
    def references(match):
        entries = groups.get(match[1] or '', {})
        if not entries:
            return ''
        rows = []
        for name,(_,anchors,text) in entries.items():
            links = ' '.join('<a href="#'+anchor+'">'+('↑' if len(anchors)==1 else str(i))+'</a>'
                             for i,anchor in enumerate(anchors,1))
            rows.append('<li id="cite_note-'+name+'"><span class="mw-cite-backlink">'+links+
                        '</span> <span class="reference-text">'+text+'</span></li>')
        return '<div class="mw-references-wrap"><ol class="references">'+''.join(rows)+'</ol></div>'
    body = re.sub(r'<ref name="([\w-]+)"(?: group="([^"]+)")?>(.*?)</ref>',reference,body,flags=re.S)
    return re.sub(r'<references(?: group="([^"]+)")?></references>',references,body)


def build(root, directory, records=None, registry=None, staged=None):
    if directory.exists():
        raise ValueError('Use a fresh preview directory')
    if not os.environ.get('TD2_LUA_TEST_PATH') and (root/'.cache/python').is_dir():
        os.environ['TD2_LUA_TEST_PATH'] = str(root/'.cache/python')
    registry = registry or raw_json(root/'publishing/registry.json')
    records = records or raw_json(root/RECORDS)
    by_id = {r['id']:r for r in registry['entries']}
    entries = [by_id['skill-index'], *(by_id[family_page_id(f)] for f in records['families'].values())]
    urls = {r['title']:('index.html' if r['id']=='skill-index' else stable_filename(r['id'],'.html')) for r in entries}
    if len(urls)!=len(entries):
        raise ValueError('Duplicate registered skill preview title')
    staged = staged or {}
    sources = {name:body.decode() for name,body in staged.items() if name.startswith('wiki/')}
    for r in registry['entries']:
        if r['kind']!='redirects' or r.get('generator')!=OWNER:
            continue
        raw = sources[r['source']] if r['source'] in sources else (root/r['source']).read_text('utf8')
        match = re.fullmatch(r'\s*#(?:REDIRECT|重定向|重新導向)\s*\[\[([^#\]\r\n]+)#([^\]\r\n]+)\]\]\s*',raw,re.I)
        if not match or match[1]!=by_id[family_page_id(records['families'][r['related_entity']])]['title']:
            raise ValueError('Skill preview redirect has no matching family target: '+r['id'])
        urls[r['title']] = urls[match[1]]+'#'+quote(match[2])
    directory.mkdir(parents=True)
    images = directory/'images'
    images.mkdir()
    shared = set(next(r['asset_relationships'] for r in registry['entries'] if r['id']=='skill-reader'))
    for row in registry['entries']:
        if row['kind']!='assets':
            continue
        if row['id'] not in records['media'] and row['id'] not in shared:
            continue
        dest = images/Path(row['source']).name
        if row['source'] in staged:
            dest.write_bytes(staged[row['source']])
        else:
            shutil.copyfile(root/row['source'],dest)
    for src,dst in [('wiki/pages/site/Common.css','common.css'),('ui/brand-sets/brand-sets.css','reader.css'),
                    ('ui/brand-sets/brand-sets.js','reader.js'),('tools/equipment/preview-skin.css','skin.css')]:
        shutil.copyfile(root/src,directory/dst)
    # Offline proof uses the site's font stack with the installed font or its system fallback.
    common = directory/'common.css'
    common.write_text(re.sub(r'url\("https://fs\.huijiwiki\.com/[^"]+/Sansation_Regular\.ttf"\) format\("truetype"\)',
                            'local("Sansation")',common.read_text('utf8')),'utf8',newline='\n')
    css = '''body{margin:0;background:#191919;color:#eee;font:16px/1.45 Arial,"Microsoft YaHei",sans-serif}
main{max-width:1480px;margin:auto;padding:22px 24px 48px}#content{min-width:0}#content h1{display:block;font-size:2.3em;margin:.2em 0}
.preview-toc{display:none}
@media(min-width:980px){main:has(.preview-toc){display:grid;grid-template-columns:clamp(152px,13vw,204px) minmax(0,1fr);gap:24px}
main .preview-toc{display:block;align-self:start;position:sticky;top:1.5rem;padding-block-start:1.5rem}
.preview-toc ul{list-style:none;padding:0;margin:0}.preview-toc li{margin:.6rem 0}.preview-toc a{color:#aaa}.preview-toc a:hover{color:white}}
.preview-home{font-size:.88rem}img{max-width:100%}
@media(max-width:640px){main{padding:12px}#content h1{font-size:1.9em}}
html:has(body.ns-0.action-view) body::before{background-image:none}'''
    for r in entries:
        title = r['title']
        raw = sources[r['source']] if r['source'] in sources else (root/r['source']).read_text('utf8')
        body = relative_images(render(raw,directory,urls,sources=sources))
        body = render_citations(body)
        toc = []
        def section(match):
            # Like MediaWiki, a linked heading keeps its link and contributes plain text to the TOC and anchor.
            text = re.sub(r'<[^<>]+>','',match[2])
            anchor = html.escape(html.unescape(text).replace(' ','_'),quote=True)
            toc.append('<li class="toclevel-1"><a href="#'+anchor+'"><span class="tocnumber">'+str(len(toc)+1)+'</span> '+text+'</a></li>')
            return '<h2'+match[1]+'><span class="mw-headline" id="'+anchor+'">'+match[2]+'</span></h2>'
        # HuiJi's parser allocates the headline IDs before the Reader moves the
        # navigation or mounts the collapsible sections. Reflect the same order.
        show_toc = '__NOTOC__' not in body
        body = re.sub(r'<h2([^>]*)>((?:[^<>\n]|<a [^<>]*>[^<>]*</a>)+)</h2>',section,body).replace('__NOTOC__','').replace('__FORCETOC__','')
        sidebar = ('<nav id="toc" class="toc-sidebar preview-toc" aria-label="目录"><div class="toc-ul-wrap"><ul>'
                   +''.join(toc)+'</ul></div></nav>') if show_toc and toc else ''
        # The offline page has no MediaWiki collapsible module. Use its native
        # HTML equivalent here, as the isolated Editor preview does.
        body = re.sub(r'<div class="td2-models mw-collapsible mw-collapsed" data-expandtext="([^"]+)" data-collapsetext="[^"]+"><div class="mw-collapsible-content">((?:<p class="td2-skill-mod-context">[^<]*</p>)?<ul>.*?</ul>)</div></div>',
                      r'<details class="td2-models"><summary>\1</summary>\2</details>',body,flags=re.S)
        config = dict(wgNamespaceNumber=0,wgPageName=title,wgAction='view',wgIsArticle=True,wgUserGroups=[],wgUserId=0,wgArticleId=0)
        stub = 'window.mw={config:{get:function(k){return '+json.dumps(config,ensure_ascii=False)+'[k];}},util:{getUrl:function(){return location.href.split("#")[0];}}};'
        back = '<a class="preview-home" href="index.html">技能索引</a>' if r['id']!='skill-index' else ''
        document = ('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                    '<title>'+html.escape(title)+' · TD2 Wiki</title><link rel="stylesheet" href="skin.css"><link rel="stylesheet" href="common.css">'
                    '<link rel="stylesheet" href="reader.css"><style>'+css+'</style></head><body class="ns-0 ns-subject action-view sitedir-ltr">'
                    '<main id="wiki-body">'+sidebar+'<div id="content">'+back+'<header id="firstHeading" class="page-header"><h1>'+html.escape(title)+'</h1></header>'
                    '<div id="mw-content-text" class="mw-content-ltr"><div class="mw-parser-output">'+body+'</div></div></div></main>'
                    '<script>'+stub+'</script><script src="reader.js"></script></body></html>')
        (directory/urls[title]).write_text(document,'utf8',newline='\n')
    return len(entries)
