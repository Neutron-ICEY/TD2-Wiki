'use strict';
// Exercise the real article and raw Gadgets from the same offline build in both browsers.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {expandPageSummary} = require('../tools/page-summary.cjs');

async function serve(directory, articles = {}) {
  const dir = fs.realpathSync(directory);
  function read(file, encoding='utf8') {
    const resolved = fs.realpathSync(path.join(dir, file));
    if (!resolved.startsWith(dir + path.sep)) throw Error('Outside review package');
    return fs.readFileSync(resolved, encoding);
  }
  const plan = JSON.parse(read('frontend/resource-plan.json'));
  const entries = JSON.parse(read('publish/manifest.json')).entries;
  const title = entries.find(e => e.id === 'site-equipment-query').title;
  const source = key => read('publish/' + entries.find(e => e.title === key).file);
  const body = expandPageSummary(source(title), source).replace(/__[A-Z_]+__/g,'')
    .replace('{{#html:TD2装备查询样式|{} }}',source('Html:TD2装备查询样式'));
  const styles = plan.filter(e => ['TD2Reader.css','TD2Topic.css','TD2Picker.css','TD2Map.css','TD2Progress.css','TD2Comms.css'].includes(e.file.split('/').pop()));
  const css = [fs.readFileSync(path.join(__dirname,'../tools/equipment/preview-skin.css'),'utf8'),
    source('MediaWiki:Common.css'), ...styles.map(x=>read('frontend/'+x.file))].join('\n')
    .replace(/url\(["']?https?:[^)]+\)/g, 'none');
  const pages = new Map([[title, body], ...Object.entries(articles)]);
  const scripts = new Map(plan.filter(e => /^Gadget:TD2(Reader|WeaponPlots|EquipmentQuery|EquipmentRecipes)\.js$/.test(e.title))
    .map(e => [e.title, read('frontend/'+e.file)]));
  const images = new Map(entries.filter(e => e.kind === 'assets').map(e => ['Special:FilePath/'+e.title.slice(5),e.file]));
  const html = (page, bars) => `<!doctype html><html lang="zh-CN" class="client-js"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${css}
body{margin:0;color:#eee;background:#191919;padding-top:${bars}px}
#skin-root,.skin-subnav{position:fixed;left:0;right:0;background:#222;z-index:200}
#skin-root{top:0;height:${bars/2}px}.skin-subnav{top:${bars/2}px;height:${bars/2}px}
main{max-width:74rem;margin:auto;padding:clamp(.8rem,3vw,2.5rem)}
</style></head><body class="ns-0 ns-subject action-view sitedir-ltr">
<header id="skin-root"></header><div class="skin-subnav"></div>
<main id="wiki-body"><div id="content"><header id="firstHeading" class="page-header"><h1>${page}</h1></header>
<div id="bodyContent"><div id="mw-content-text" class="mw-content-ltr"><div class="mw-parser-output">${pages.get(page)}</div></div></div>
</div></main><script>
window.mw={config:{get:k=>({wgPageName:${JSON.stringify(page)},wgArticleId:37,wgAction:'view',wgIsArticle:true,wgNamespaceNumber:0,wgUserGroups:[]})[k]},
util:{getUrl:(name,args)=>'/wiki/'+name+(args?'?'+new URLSearchParams(args):'')},
loader:{using:()=>Promise.resolve(),getScript:url=>new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src=url;s.onload=resolve;s.onerror=reject;document.head.append(s);
})}};
Object.defineProperty(navigator,'clipboard',{value:{writeText: async text=>window.copiedLink=text}});
</script><script src="/wiki/Gadget:TD2Reader.js"></script></body></html>`;
  const server=http.createServer((req,res)=>{
    function reply(type,body,code=200){
      res.writeHead(code, {'Content-Type':type, 'Content-Security-Policy':"default-src 'self' 'unsafe-inline' data:"});
      res.end(body);
    }
    try {
      const url=new URL(req.url,'http://127.0.0.1');
      if(url.pathname==='/favicon.ico')return reply('text/plain','',204);
      const name=decodeURIComponent(url.pathname).replace(/^\/wiki\//,'');
      if(pages.has(name))return reply('text/html;charset=utf-8',html(name,url.searchParams.get('bars')==='0'?0:100));
      if(scripts.has(name))return reply('text/javascript;charset=utf-8',scripts.get(name));
      if(images.has(name))return reply('image/'+(name.endsWith('.png')?'png':'jpeg'),read('publish/'+images.get(name), null));
      reply('text/plain','missing',404);
    } catch { reply('text/plain','bad request',400); }
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  return {url:'http://127.0.0.1:'+server.address().port+'/wiki/'+encodeURI(title),
    close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})};
}

module.exports={serve};
