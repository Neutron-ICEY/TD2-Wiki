// Exercise the actual raw resources and a Lua-rendered poster without any live Wiki traffic.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {gunzipSync}=require('node:zlib'),{execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {launchChrome}=require('../chrome.cjs');
const [frontend,out]=process.argv.slice(2);
const root=path.resolve(__dirname,'../..');
assert(fs.realpathSync(path.dirname(out)).startsWith(path.join(root,'dist')));
fs.mkdirSync(out);
const sha=x=>createHash('sha256').update(x).digest('hex');
const load=file=>JSON.parse(fs.readFileSync(file));
const plan=load(path.join(frontend,'resource-plan.json'));
const registry=load('publishing/registry.json').entries;
const files=new Map(), raw=new Map(), counts={}, original=load('data/enemies/reader.json').data;
const images=new Map(), expanded={};
for(const ref of registry.filter(x=>x.kind==='assets'))files.set(ref.title.slice(5),ref);
for(const row of plan.filter(r=>r.title.startsWith('Gadget:TD2EnemyAtlas')||/^Gadget:TD2Reader\./.test(r.title))){
  const body=fs.readFileSync(path.join(frontend,row.file));
  assert.equal(sha(body),row.sha256);
  raw.set(row.title,body);
  if(!row.title.startsWith('Gadget:TD2EnemyAtlas'))continue;
  assert(row.title.includes('-'+row.sha256.slice(0,20)+'.'));
  if(!row.title.includes('AtlasData-'))continue;
  const json=gunzipSync(Buffer.from(JSON.parse(body),'base64'));
  const blob=JSON.parse(json);
  assert.equal(blob.schema,1);
  for(const [key,v] of Object.entries(blob.rows)){
    assert(!(key in expanded));
    expanded[key]=v;
  }
  for(const [key,name] of Object.entries(blob.images)){
    if(images.has(key))assert.equal(name,images.get(key));
    images.set(key,name);
    assert(files.has(name) && row.dependencies.includes('File:'+name));
  }
}
assert.equal(raw.size,80);
{
  const reader = raw.get('Gadget:TD2Reader.js').toString();
  assert.match(reader,/var atlasRelease = \{"first":"Gadget:TD2EnemyAtlasData-[a-f0-9]{20}\.js","script":"Gadget:TD2EnemyAtlasRuntime-[a-f0-9]{20}\.js","style":"Gadget:TD2EnemyAtlasStyle-[a-f0-9]{20}\.css"\};/);
  assert.equal(reader.replace(/var atlasRelease = \{[^}]+\};/, 'var atlasRelease = null;'),
    fs.readFileSync(path.join(root,'ui/brand-sets/brand-sets.js'),'utf8'), 'Use the assembled candidate Reader');
  for(const target of Object.values(JSON.parse(reader.match(/var atlasRelease = (\{[^}]+\});/)[1])))assert(raw.has(target));
}
assert.equal(images.size,1001);
assert.equal(new Set(images.values()).size,994);
const expected={};
for(const [key,value] of Object.entries(original)){
  if(key.startsWith('pins-'))value.forEach((frame,i)=>{
    if(frame && Object.keys(frame).length)expected['art/'+key.slice(5)+'/'+i]=frame;
  });
  else expected[key]=value;
}
assert.equal(expanded.index.poster,images.get('art/cle_tank/0.webp'));
delete expanded.index.poster;
assert.deepEqual(expanded,expected);
assert.equal(Object.keys(expanded).filter(k=>k.startsWith('art/')).length,486);
const html=execFileSync(process.env.TD2_PYTHON,['-B','-c',
  'from tools.enemy_reader.package import runtime,escape;from pathlib import Path; l=runtime();l.globals().mw=l.table(text=l.table(nowiki=escape));print(l.execute(Path("wiki/modules/TD2敌人图鉴.lua").read_bytes()).render())'
],{encoding:'utf8'}).replace(/\[\[File:([^|]+)\|[^\]]+\]\]/,'<img src="/td2/uploads/f/ff/$1?revision=1" width="1080" height="768" style="max-width:100%">');
assert(html.includes('净化者 · 肉盾') && html.includes('ea-static') && !html.includes('[[File:'));
const origin='http://127.0.0.1:8767';
function mediawiki(){
  const hooks=[];
  const getUrl=(title,params)=>params?'/index.php?'+new URLSearchParams({title,...params}):'/wiki/'+title;
  function getScript(url){return new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=url;s.onload=resolve;s.onerror=reject;document.head.appendChild(s);
  });}
  window.mw={util:{getUrl},loader:{using:async()=>{},getScript},config:{get:key=>({
    wgAction:'view',wgNamespaceNumber:0,wgIsArticle:true,wgPageName:document.title})[key]},
    hook:()=>({add:fn=>hooks.push(fn),fire:node=>hooks.forEach(fn=>fn({0:node}))})};
}
function documentPage(article){
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>敌人图鉴</title><link rel="stylesheet" href="/index.php?title=Gadget:TD2Reader.css&action=raw&ctype=text/css">'+
    '<style>body{background:#17191c;color:#fff;font:16px/1.5 "Microsoft Yahei",sans-serif;margin:0}'+
    '#wiki-body{max-width:1280px;margin:auto;padding:16px clamp(12px,4vw,50px)}h1{margin:0;font-size:32px}</style></head>'+
    '<body class="ns-0 ns-subject action-view"><main id="wiki-body"><div id="content"><header id="firstHeading" class="page-header"><h1>敌人图鉴</h1></header>'+
    '<div id="bodyContent"><div id="mw-content-text" class="mw-body-content"><div class="mw-parser-output">'+article+
    '</div></div></div></div></main><script>('+mediawiki.toString()+')()</script>'+
    '<script src="/index.php?title=Gadget:TD2Reader.js&action=raw&ctype=text/javascript"></script></body></html>';
}
const requests=[],errors=[];
let fault='',barrier;
function concurrent(n,accept){
  const seen=new Set();
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  const timer=setTimeout(()=>{errors.push('serial requests: '+[...seen]);release();},4000);
  barrier=name=>{
    if(!accept(name))return;
    seen.add(name);
    if(seen.size===n){
      clearTimeout(timer);
      barrier=null;
      release();
    }
    return pending;
  };
  return seen;
}
async function serve(r){
  const u=new URL(r.request().url());
  if(u.origin!==origin)return r.abort();
  const title=u.searchParams.get('title');
  if(u.pathname==='/index.php'&&raw.has(title)){
    assert.equal(u.searchParams.get('action'),'raw');
    const type=title.endsWith('.css')?'text/css':'text/javascript';
    assert.equal(u.searchParams.get('ctype'),type);
    const body=raw.get(title);
    if(title.includes('EnemyAtlas'))requests.push([title,body.length]);
    await barrier?.(title);
    if(fault==='corrupt'&&title.includes('AtlasData-')){
      fault='';
      return r.fulfill({body:JSON.stringify(require('node:zlib').gzipSync('{}').toString('base64')),contentType:type});
    }
    return r.fulfill({body,contentType:type});
  }
  if(u.pathname.startsWith('/wiki/Special:FilePath/')||u.pathname.startsWith('/td2/uploads/')){
    const name=decodeURIComponent(u.pathname.split('/').at(-1)), row=files.get(name);
    assert(row,name);
    await barrier?.(name);
    if(fault==='poster'&&u.pathname.startsWith('/td2/uploads/')){
      return r.fulfill({status:404,body:''});
    }
    const body=fs.readFileSync(row.source);
    assert.equal(sha(body),row.content_sha256);
    if(row.id.startsWith('enemy-')||row.id.startsWith('ui-enemy-'))requests.push([name,body.length]);
    return r.fulfill({body,contentType:name.endsWith('.webp')?'image/webp':'image/png'});
  }
  if(['/atlas','/plain'].includes(u.pathname))return r.fulfill({
    body:documentPage(u.pathname==='/atlas'?html:'<p>正文</p>'),contentType:'text/html; charset=utf-8'});
  errors.push('unknown resource '+u.pathname);
  return r.abort();
}
async function main(){
  const browser=await launchChrome();
  try{
    const page=await browser.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',r=>serve(r).catch(e=>{errors.push(e.message);return r.abort();}));
    const go=async key=>{requests.length=0;await page.goto(origin+key);};
    const ready=()=>page.waitForSelector('#ea-stage[data-state=ready] .ea-portrait');
    await go('/plain');
    await page.locator('.td2-page-heading-rule').waitFor({state:'attached'});
    assert.equal(requests.length,0);
    const plain=requests.length, widths=[],remounts=[];
    for(const width of [1920,1440,1280,390,320]){
      await page.setViewportSize({width,height:width<500?844:1080});
      await page.emulateMedia({reducedMotion:width===320?'reduce':'no-preference'});
      const boot=concurrent(3,t=>t.includes('TD2EnemyAtlas'));
      await go('/atlas');
      await ready();
      assert.equal(boot.size,3);
      assert.equal(requests.filter(([p])=>p.endsWith('.webp')).length,1);
      assert.equal(await page.getAttribute('.ea-portrait','src'),origin+'/td2/uploads/f/ff/'+images.get('art/cle_tank/0.webp')+'?revision=1');
      await page.locator('.ea-numbers[data-case="40/4/4"][data-rank="精英"]').waitFor();
      assert.equal(await page.innerText('#ea-name .ea-min'),'最低阶级 · 精英');
      assert.equal(await page.innerText('.ea-stat-0 b'),'5,011,557');
      assert.equal(await page.innerText('.ea-plates b'),'10,023,113');
      await page.evaluate(()=>document.fonts.ready);
      const measure=await page.evaluate(()=>{
        const $=s=>document.querySelector(s),rect=s=>$(s).getBoundingClientRect();
        const rule=rect('.td2-page-heading-rule'),head=rect('.ea-mast'),fig=rect('.ea-figure');
        const nw=rect('.ea-figure .td2-corner-nw'),se=rect('.ea-figure .td2-corner-se');
        return {gap:head.top-rule.bottom,overflow:document.documentElement.scrollWidth-innerWidth,
          left:nw.left+nw.width/2-fig.left,right:fig.right-se.right+se.width/2,
          container:getComputedStyle($('.td2-atlas')).containerName,src:$('.ea-portrait').naturalWidth,
          stage:$('#ea-stage').dataset.frame,filter:getComputedStyle($('.ea-portrait')).filter,
          frameCorner:[nw.width,nw.height]};
      });
      const bytes=requests.reduce((s,r)=>s+r[1],0);
      const record={width,measure,bytes,requests:requests.map(r=>r[0])};
      console.log(JSON.stringify(record));
      await page.screenshot({path:path.join(out,'atlas-'+width+'.png'),fullPage:true});
      assert.equal(measure.overflow,0);
      assert.equal(measure.gap,18);
      assert.equal(measure.left,.5);
      assert.equal(measure.right,.5);
      assert.deepEqual(measure.frameCorner,[4,4]);
      assert.equal(measure.container,'ea');
      assert.equal(measure.src,1080);
      assert.equal(requests.filter(([p])=>p.includes('AtlasData-')).length,1);
      assert(!requests.some(([p])=>p.includes('PartsAtlas')));
      assert(bytes<=262144 && requests.length<=6);
      widths.push(record);
      await page.evaluate(()=>{for(let i=0;i<3;i++)mw.hook('wikipage.content').fire(document.querySelector('.td2-atlas'));});
      assert.equal(await page.locator('#ea-stage').count(),1);
      const n=requests.length;
      await page.selectOption('#ea-party','1');
      await page.locator('.ea-numbers[data-case="40/4/1"]').waitFor();
      await page.selectOption('#ea-diff','2');await page.selectOption('#ea-party','4');
      await page.locator('.ea-numbers[data-case="40/2/4"]').waitFor();
      assert.equal(requests.length,n);
      for(let i=1;i<=8;i++){
        await page.locator('.ea-track input').press('ArrowRight');
        await page.locator('#ea-stage[data-state=ready][data-frame="cle_tank/'+(i%8)+'"]').waitFor();
      }
      await page.locator('[data-damage=all]').click();
      await page.waitForFunction(()=>+document.querySelector('.ea-patches').dataset.mask>0);
      assert.equal(requests.filter(([p])=>p.includes('PartsAtlas')).length,1);
      await page.screenshot({path:path.join(out,'parts-'+width+'.png')});
      await page.locator('[data-damage=reset]').click();
      await page.locator('[data-marks]').uncheck();await page.locator('[data-marks]').check();
      await page.locator('#ea-query').fill('roudu');
      await page.waitForFunction(()=>document.querySelector('.ea-cards button b')?.textContent==='肉盾' &&
        document.querySelector('#ea-name h2')?.textContent==='肉盾' &&
        document.querySelector('#ea-name .ea-faction')?.textContent==='净化者');
      await page.locator('[data-reset]').click();
      await page.locator('.ea-numbers[data-case="40/4/4"][data-rank="精英"]').waitFor();
      await page.evaluate(()=>{
        const root=document.querySelector('.td2-atlas');
        window.detached=root;
        root.replaceWith(root.cloneNode(false));
        document.querySelector('.td2-atlas').innerHTML='<div class="ea-static">载入中</div>';
        mw.hook('wikipage.content').fire(document.querySelector('.td2-atlas'));
      });
      await ready();
      const restored=await page.evaluate(()=>!!window.detached.querySelector('.ea-static')&&!window.detached.dataset.ready);
      assert(restored);
      remounts.push({width,restored});
      assert.equal(requests.filter(([p])=>p.includes('AtlasRuntime-')).length,1);
    }
    await go('/atlas');
    await ready();
    const turn=concurrent(4,t=>t.includes('AtlasData-')||t.endsWith('.webp'));
    requests.length=0;
    await page.getByRole('button',{name:/^控制员 · 净化者/}).click();
    await page.locator('#ea-stage[data-state=ready][data-frame="cle_controller/0"]').waitFor();
    await page.locator('.ea-numbers[data-case]').waitFor();
    assert.equal(turn.size,4);
    assert.equal(requests.filter(([p])=>p.includes('AtlasData-')).length,3);
    assert.deepEqual(requests.map(([p])=>p).filter(p=>p.endsWith('.webp')),[images.get('art/cle_controller/0.webp')]);
    const uid='6B33C8FE5A2E54AD000381EC61DDEE03';
    await go('/atlas#'+uid);
    await ready();
    const deepLink=await page.getAttribute('.td2-atlas','data-current');
    assert.equal(deepLink,uid);
    await page.locator('.ea-numbers[data-case="40/4/4"][data-rank="精英"]').waitFor();
    assert.equal(await page.innerText('#ea-name .ea-min'),'最低阶级 · 普通');
    assert.deepEqual(await page.locator('#ea-equipment dd').allTextContents(),['冲锋枪','冲锋枪']);
    await page.selectOption('#ea-role','老兵');
    await page.selectOption('#ea-diff','3');
    await page.selectOption('#ea-party','2');
    await page.locator('.ea-numbers[data-case="40/3/2"][data-rank="老兵"]').waitFor();
    assert.deepEqual(await page.locator('#ea-equipment dd').allTextContents(),['冲锋枪','手枪']);
    for(const id of ['96C6A7A35D134AAA0004A48F86DA8D2A','6B33C8FE596784AD0002DCDDEAFC9575','B1046E3B5D9C94F8000389043679B19F']){
      await page.evaluate(id=>{location.hash=id;},id);
      await page.locator('[data-ready="'+id+'"] .ea-numbers[data-case="40/3/2"][data-rank="老兵"]').waitFor();
    }
    await page.locator('[data-reset]').click();
    await page.locator('.ea-numbers[data-case="40/4/4"][data-rank="精英"]').waitFor();
    const checked=[];
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:width===390?844:1080});
      await go('/atlas');
      await ready();
      await page.selectOption('#ea-side','96C6A7A35BE7139B0003CBC0904583C5');
      assert.equal(await page.locator('#ea-total b').innerText(),'4');
      if(await page.locator('[data-expand]').isVisible())await page.locator('[data-expand]').click();
      await page.waitForFunction(()=>document.querySelectorAll('.ea-cards button').length===4);
      const cards=await page.locator('.ea-cards button').allTextContents();
      assert.deepEqual(cards.sort(),['突击兵','猛击兵','狙击手','掷弹兵'].map(n=>n+'掠夺者').sort());
      assert.equal(await page.locator('.ea-cards small .ea-icon').count(),0);
      await page.selectOption('#ea-side','');
      for(const [model,name] of Object.entries({rai_assault:'突击兵',rai_rusher:'猛击兵',rai_sniper:'狙击手',rai_thrower:'掷弹兵',amb_lootgoblin:'拾荒者'})){
        const goblin=model==='amb_lootgoblin';
        const id=Object.entries(original).filter(([k])=>k.startsWith('d-')).flatMap(([,r])=>Object.entries(r)).find(([,card])=>card?.model===model)[0];
        await page.evaluate(id=>{location.hash=id;},id);
        await page.locator('#ea-stage[data-state=ready][data-frame="'+model+'/0"]').waitFor();
        assert.equal(await page.locator('#ea-name h2').innerText(),name);
        assert.equal(await page.locator('#ea-name .ea-faction').innerText(),goblin?'伏击者':'掠夺者');
        assert.equal(await page.locator('#ea-name .ea-emblem').count(),goblin?1:0);
        await page.locator('.ea-numbers[data-case]').waitFor();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
        await page.screenshot({path:path.join(out,model+'-'+width+'.png'),fullPage:true});
        for(let n=1;n<=8;n++){
          await page.locator('.ea-track input').press('ArrowRight');
          await page.locator('#ea-stage[data-state=ready][data-frame="'+model+'/'+(n%8)+'"]').waitFor();
          if(n===4 && (goblin||model==='rai_thrower')){
            await page.locator('[data-damage=all]').click();
            await page.waitForFunction(()=>+document.querySelector('.ea-patches')?.dataset.mask>0);
            await page.screenshot({path:path.join(out,model+'-parts-'+width+'.png'),fullPage:true});
            await page.locator('[data-damage=reset]').click();
          }
        }
        checked.push({id,model,name,width});
      }
      for(const [query,count] of [['Raiders',4],['掠夺者',5],['Loot Goblin',1],['拾荒者',1]]){
        await page.locator('#ea-query').fill(query);
        await page.waitForFunction(n=>document.querySelectorAll('.ea-cards button').length===n,count);
        const found=await page.locator('.ea-cards button').allTextContents();
        if(count===1)assert.deepEqual(found,['拾荒者']);
        else assert.deepEqual(found.filter(x=>cards.includes(x)).sort(),cards);
      }
    }
    await go('/atlas#FD03612365E84A940003CD60A4D3643B');
    await page.locator('#ea-stage[data-state=ready][data-frame="amb_lootgoblin/0"]').waitFor();
    assert.equal(await page.getAttribute('.td2-atlas','data-current'),'BF7470CE5B73D66800030A1DC3720BF1');
    fault='poster';
    await go('/atlas');
    await ready();
    assert.equal(await page.getAttribute('.ea-portrait','src'),'/wiki/Special:FilePath/'+images.get('art/cle_tank/0.webp'));
    fault='corrupt';
    await go('/atlas');
    await page.getByText('重新加载图鉴').waitFor();
    assert(await page.locator('.ea-static').isVisible());
    await page.getByText('重新加载图鉴').click();
    await ready();
    const corruptionRetry=await page.locator('#ea-stage[data-state=ready]').isVisible();
    assert(corruptionRetry);
    const fallback=[];
    for(const feature of ['CSSScopeRule','DecompressionStream','subtle']){
      const legacy=await browser.newPage();
      legacy.on('pageerror',error=>errors.push(error.message));
      await legacy.addInitScript(key=>{
        Object.defineProperty(key==='subtle'?window.crypto:window,key,{value:undefined});
      },feature);
      await legacy.route('**/*',serve);
      requests.length=0;
      await legacy.goto(origin+'/atlas');
      await legacy.locator('.td2-page-heading-rule').waitFor({state:'attached'});
      const width=await legacy.locator('.ea-static img').evaluate(i=>i.naturalWidth);
      const extra=requests.filter(([p])=>p.includes('AtlasRuntime-')||p.includes('AtlasData-')||p.includes('AtlasStyle-'));
      assert.equal(width,1080);
      assert.equal(extra.length,0);
      fallback.push({feature,width,extra});
      await legacy.close();
    }
    const simple=await browser.newPage({javaScriptEnabled:false});
    await simple.route('**/*',serve);
    await simple.goto(origin+'/atlas');
    const staticCover=await simple.locator('.ea-static img').evaluate(i=>i.naturalWidth===1080);
    assert(staticCover);
    await simple.close();
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({widths,errors,plain,images:images.size,
      pins:Object.keys(expanded).filter(k=>k.startsWith('art/')).length,
      checked,concurrent:[...turn],data:[...raw.keys()].filter(k=>k.includes('AtlasData-')).length,corruptionRetry,remounts,deepLink,staticCover,fallback},null,2));
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
