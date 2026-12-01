"""Build portable HTML using the production Lua, templates, artwork and Reader Gadget."""
import html
import json
import os
import shutil
import re
from pathlib import Path
from tools.equipment.preview import render
from tools.identity import raw_json
from .catalog import RECORDS


def build(root, directory, records=None, registry=None, staged=None):
    if directory.exists():
        raise ValueError('Use a fresh preview directory')
    directory.mkdir(parents=True)
    images = directory/'images'
    images.mkdir()
    if not os.environ.get('TD2_LUA_TEST_PATH') and (root/'.cache/python').is_dir():
        os.environ['TD2_LUA_TEST_PATH'] = str(root/'.cache/python')
    registry = registry or raw_json(root/'publishing/registry.json')
    records = records or raw_json(root/RECORDS)
    entries = [r for r in registry['entries'] if r['kind']=='pages' and
               (r.get('related_entity') in records['families'] or r['id']=='skill-index')]
    urls = {r['title']:('index.html' if r['id']=='skill-index' else r['title']+'.html') for r in entries}
    staged = staged or {}
    sources = {name:body.decode() for name,body in staged.items() if name.startswith('wiki/')}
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
main{max-width:1160px;margin:auto;padding:22px 24px 48px}#content h1{display:block;font-size:2.3em;margin:.2em 0}
.preview-home{font-size:.88rem}img{max-width:100%}
@media(max-width:640px){main{padding:12px}#content h1{font-size:1.9em}}
html:has(body.ns-0.action-view) body::before{background-image:none}'''
    for r in entries:
        title = r['title']
        raw = sources[r['source']] if r['source'] in sources else (root/r['source']).read_text('utf8')
        body = render(raw,directory,urls,sources=sources).replace('src="/images/','src="images/').replace('href="/images/','href="images/')
        # The offline page has no MediaWiki collapsible module. Use its native
        # HTML equivalent here, as the isolated Editor preview does.
        body = re.sub(r'<div class="td2-models mw-collapsible mw-collapsed" data-expandtext="([^"]+)" data-collapsetext="[^"]+"><div class="mw-collapsible-content">(<ul>.*?</ul>)</div></div>',
                      r'<details class="td2-models"><summary>\1</summary>\2</details>',body,flags=re.S)
        config = dict(wgNamespaceNumber=0,wgPageName=title,wgAction='view',wgIsArticle=True,wgUserGroups=[],wgUserId=0,wgArticleId=0)
        stub = 'window.mw={config:{get:function(k){return '+json.dumps(config,ensure_ascii=False)+'[k];}},util:{getUrl:function(){return location.href.split("#")[0];}}};'
        back = '<a class="preview-home" href="index.html">技能索引</a>' if r['id']!='skill-index' else ''
        document = ('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                    '<title>'+html.escape(title)+' · TD2 Wiki</title><link rel="stylesheet" href="skin.css"><link rel="stylesheet" href="common.css">'
                    '<link rel="stylesheet" href="reader.css"><style>'+css+'</style></head><body class="ns-0 ns-subject action-view sitedir-ltr">'
                    '<main id="wiki-body"><div id="content">'+back+'<header id="firstHeading" class="page-header"><h1>'+html.escape(title)+'</h1></header>'
                    '<div id="mw-content-text" class="mw-content-ltr"><div class="mw-parser-output">'+body+'</div></div></div></main>'
                    '<script>'+stub+'</script><script src="reader.js"></script></body></html>')
        (directory/urls[title]).write_text(document,'utf8',newline='\n')
    return len(entries)
