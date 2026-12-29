'use strict';

// Exercise a complete, asset-backed homepage_preview directory. Never fetch a Wiki URL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fileURLToPath, pathToFileURL} = require('node:url');
const {launchChrome} = require('../tools/chrome.cjs');
const distortedImages = require('./season-images.cjs');

const dist = fs.realpathSync(path.resolve(__dirname, '../dist')) + path.sep;
const root = fs.realpathSync(process.argv[2]) + path.sep;
const report = path.resolve(process.argv[3]);
assert(root.startsWith(dist) && root !== dist);
assert(report.endsWith('.json') && fs.realpathSync(path.dirname(report)).startsWith(dist) && !fs.existsSync(report));
const pages = fs.readdirSync(root).filter(file => /^(?:season|event)-.+\.html$/.test(file)).sort();
const hunts = pages.filter(file=>file.endsWith('-manhunt.html'));
const inventory = {pages:[], recordings:[], unavailable:[]};
const errors = [];
const notices = new Set(Object.values(require('../data/seasons/updates.json')).flatMap(row=>row.notices.map(n=>n.url)));
function local(href) {
  const u = new URL(href);
  assert.equal(u.protocol,'file:',href);
  const file = fs.realpathSync(fileURLToPath(u));
  assert(file.startsWith(root) && fs.statSync(file).isFile(), href);
  return file;
}

async function links(p) {
  const targets = new Map();
  const published = new Set();
  for (const file of pages) {
    await p.goto(pathToFileURL(root+file).href);
    const row = await p.evaluate(()=>{
      const topic = document.querySelector('.td2-season-topic');
      const ids = Array.from(document.querySelectorAll('[id]'), e=>e.id).filter(Boolean);
      const links = Array.from(topic.querySelectorAll('a'), a=>a.href);
      const redundant = document.querySelectorAll('.td2-navbox, a[href*="season-archive"], .td2-st-zone, .td2-st-trail, .td2-st-briefing, .td2-st-globals').length;
      const unresolved = Array.from(document.images).filter(img=>!img.complete || !img.naturalWidth).map(img=>img.src);
      const bytes = new TextEncoder().encode(topic.outerHTML).length;
      const selected = topic.querySelector('.td2-st-tabs [aria-current]');
      return {ids,links,bytes,unresolved,redundant,over:document.documentElement.scrollWidth-Math.round(document.documentElement.getBoundingClientRect().width),
        panels:topic.querySelectorAll('.sd-section').length,
        selected:selected ? [getComputedStyle(selected).color,getComputedStyle(selected).backgroundColor] : null};
    });
    assert.equal(row.over,0,file);
    assert.equal(row.redundant,0,file);
    assert.deepEqual(row.unresolved,[],file);
    assert.deepEqual(await p.locator('.td2-season-topic img').evaluateAll(distortedImages),[],file);
    assert.equal(row.ids.length,new Set(row.ids).size,'Duplicate anchors on '+file);
    assert(row.links.length>0);
    for (const href of row.links) {
      if (href.startsWith('https://')) {
        assert(notices.has(href), href);
        published.add(href);
        continue;
      }
      const target=local(href);
      const hash=decodeURIComponent(new URL(href).hash.slice(1));
      if (hash) {
        if (!targets.has(target)) targets.set(target, new Set());
        targets.get(target).add(hash);
      }
    }
    inventory.pages.push({file,bytes:row.bytes,links:row.links.length,anchors:row.ids.length,panels:row.panels});
    if (row.selected) assert.deepEqual(row.selected,['rgb(0, 0, 0)','rgb(255, 106, 19)'],file);
    if (file.endsWith('-pass.html')) {
      const anniversary=file==='season-10yearanniversary-pass.html';
      const count=anniversary ? 5 : 10;
      assert.equal(await p.locator('.sd-page').count(),count);
      const ticks=p.locator('.sd-book .sd-tiers a');
      assert.equal(await ticks.count(),count);
      if (anniversary) {
        assert.deepEqual(await ticks.allTextContents(),['1–10','11–20','21–30','31–40','41–50']);
        assert.equal(await p.locator('.sd-level .sd-face:not(:has(img))').count(),0);
        assert.equal(await p.locator('.sd-level .sd-all .sd-cell').count(),13);
      }
      let opened=0;
      for (const [i,tick] of (await ticks.all()).entries()) {
        await tick.click();
        assert.equal(await tick.getAttribute('aria-current'),'page');
        const page=p.locator(await tick.getAttribute('href'));
        assert.equal(await page.locator('.sd-level:visible').count(),10);
        assert.equal(await p.locator('.sd-level:visible').count(),10);
        if (anniversary) {
          const shape=await page.locator('.sd-level').evaluateAll(nodes=>({
            levels:nodes.map(e=>Number(e.querySelector('.sd-mark').textContent)),
            rows:new Set(nodes.map(e=>e.offsetTop)).size,columns:new Set(nodes.map(e=>e.offsetLeft)).size
          }));
          assert.deepEqual(shape,{levels:Array.from({length:10},(_,j)=>i*10+j+1),rows:2,columns:5});
        }
        for (const button of await page.locator('.sd-plus').all()) {
          await button.click();
          const rewards = p.locator('[data-open] .sd-cell:visible');
          assert.equal(await rewards.count(), Number((await button.innerText()).slice(1))+1);
          await p.keyboard.press('Escape');
          assert.equal(await rewards.count(),0);
          opened++;
        }
      }
      assert.equal(opened,await p.locator('.sd-plus').count());
    }
    if (file.endsWith('-modifiers.html') && await p.locator('.sd-stats').count()) {
      const desktop = p.viewportSize();
      for (const width of [390, 320]) {
        await p.setViewportSize({width, height:844});
        const clipped = await p.locator('.sd-stats').evaluateAll(tables => tables
          .filter(t => t.scrollWidth > t.clientWidth || t.querySelector('th').offsetWidth < 40)
          .map(t => t.querySelector('table').getAttribute('aria-label')));
        assert.deepEqual(clipped, [], file + ' at ' + width);
      }
      await p.setViewportSize(desktop);
    }
    if (file==='event-rotation.html') {
      assert.equal(row.panels,25);
      assert.equal(await p.locator('.sd-directory,.td2-st-rotation b:empty,.td2-st-rotations table').count(),0);
      assert.deepEqual(await p.locator('.sd-families a').evaluateAll(nodes=>nodes.map(a=>a.hash)),
        ['#event-list','#xp','#surge','#overdrive','#kenly']);
      const anchors = p.locator('[id^="rotation-"]');
      assert.equal(await anchors.count(),25);
      for (const item of await anchors.all()) {
        const fragment = '#' + await item.getAttribute('id');
        await p.goto(pathToFileURL(root+file).href+fragment);
        await p.waitForFunction(hash=>{
          const node=document.getElementById(hash.slice(1)),r=node.getBoundingClientRect();
          const tab=document.querySelector('.sd-families [aria-current]');
          const active=document.querySelector('.sd-rail [aria-current]');
          return r.height>0 && r.bottom>0 && r.top<innerHeight && active?.hash===hash && tab?.hash==='#'+node.closest('[data-group]').id;
        },fragment);
        assert.equal(await p.locator('[id^="rotation-"]:visible').count(),1);
        assert.deepEqual(await p.locator('.sd-section:visible img').evaluateAll(distortedImages),[]);
      }
    }
    if (file.endsWith('-journey.html') || file==='event-global.html') {
      const choices=p.locator('.sd-rail a');
      assert.equal(await choices.count(),row.panels);
      await choices.first().focus();
      for (let i=1;i<row.panels;i++) {
        await p.keyboard.press('ArrowDown');
        const choice=choices.nth(i);
        assert.equal(await choice.getAttribute('aria-current'),'true',file);
        assert.equal(new URL(p.url()).hash,await choice.getAttribute('href'));
        assert.equal(await p.locator('.sd-section:not([data-sd-skip])').count(),1);
      }
      await p.keyboard.press('ArrowUp');
      assert.equal(await choices.nth(row.panels-2).getAttribute('aria-current'),'true');
      if (file.endsWith('-journey.html')) {
        await p.evaluate(async()=>{
          const block=document.querySelector('[data-season-section]');
          const marker=document.createComment('temporary');
          block.replaceWith(marker);
          await new Promise(resolve=>setTimeout(resolve,40));
          marker.replaceWith(block);
          await new Promise(resolve=>setTimeout(resolve,40));
          for (let n=0;n<3;n++) document._td2BrandSetsRuntime.init(document);
        });
        await choices.first().press('ArrowDown');
        assert.equal(await choices.nth(1).getAttribute('aria-current'),'true');
        assert.equal(await p.locator('.sd-select-goal').count(),await p.locator('.sd-objective').count());
        assert.equal(await p.locator('.sd-objective[data-selected]').count(),1);
        const issues = await p.evaluate(()=>{
          const out=[];
          for (const stage of document.querySelectorAll('.sd-stage')) {
            document.querySelector('.sd-rail a[href="#'+stage.id+'"]').click();
            if (!stage.querySelector('.sd-objective').hasAttribute('data-selected')) out.push(stage.id);
            for (const row of stage.querySelectorAll('.sd-objective')) {
              row.querySelector('button').click();
              const expected=document.getElementById('detail-'+row.id);
              const active=stage.querySelector('.sd-side .sd-objective-detail');
              if (!row.hasAttribute('data-selected') || active!==expected ||
                  row.querySelector('.sd-amount').textContent.match(/^0\\d/)) out.push(row.id);
            }
          }
          return out;
        });
        assert.deepEqual(issues,[],file);
      }
    }
  }
  assert.deepEqual(published, notices);
  inventory.announcements = published.size;
  for (const [file,hashes] of targets) {
    const destinations = new Set(hashes);
    if (path.basename(file) === 'map.html') {
      assert(destinations.delete('layer=events,bounties'));
      await p.goto(pathToFileURL(file).href + '#layer=events,bounties');
      const enabled = p.locator('button.pg-layer[aria-pressed="true"]');
      await enabled.first().waitFor({state:'attached'});
      assert.deepEqual(await enabled.evaluateAll(buttons => buttons.map(button =>
        button.closest('[data-group]').dataset.group)), ['events', 'bounties']);
      assert.match(p.url(), /#.*layer=polar-light,polar-light-bounties/);
    }
    await p.goto(pathToFileURL(file).href);
    const missing=await p.evaluate(ids=>ids.filter(id=>!document.getElementById(id)),[...destinations]);
    assert.deepEqual(missing,[],path.basename(file));
  }
  inventory.fragments=Array.from(targets.values()).reduce((n,s)=>n+s.size,0);
}

// Passing compressed bytes to Web Audio also checks for silent or truncated Oggs.
async function decode(p, audio, duration) {
  const file=local(await audio.evaluate(a=>a.src));
  assert(file.endsWith('.ogg'));
  const data = await p.evaluate(async base64=>{
    const channel=new OfflineAudioContext(1,1,48000);
    const buffer=await channel.decodeAudioData(Uint8Array.from(atob(base64), c=>c.charCodeAt(0)).buffer);
    const pcm=buffer.getChannelData(0);
    let sum=0, peak=0;
    for (const a of pcm) {
      sum+=a*a;
      peak=Math.max(peak,Math.abs(a));
    }
    return {seconds:buffer.duration,peak,rms:Math.sqrt(sum/pcm.length)};
  },fs.readFileSync(file).toString('base64'));
  assert(Math.abs(duration-data.seconds)<.05 && data.rms>.0001 && data.peak>.001,path.basename(file));
  return data;
}

async function recordings(p) {
  for (const file of hunts) {
    const url = pathToFileURL(root+file).href;
    await p.goto(url);
    const extras = p.locator('#manhunt-comms .td2-radio');
    const clips = await p.locator('.td2-radio').all();
    for (const clip of clips) {
      const id=await clip.getAttribute('id');
      const extra=await clip.evaluate(n=>Boolean(n.closest('#manhunt-comms')));
      await p.goto(url+'#'+id);
      await clip.waitFor({state:'visible'});
      assert.equal(await p.locator('.sd-section:not([data-sd-skip])').count(),1);
      const audio=clip.locator('audio');
      if (!await audio.count()) {
        assert.equal(await clip.locator('.sd-deck, .sd-play').count(),0);
        inventory.unavailable.push({file,id,extra,title:await clip.locator('h4').innerText()});
        continue;
      }
      const duration=Number(await clip.getAttribute('data-duration'));
      const decoded=await decode(p,audio,duration);
      const toggle=clip.locator('.sd-toggle');
      if(await toggle.getAttribute('aria-expanded')!=='true') await toggle.click();
      const jumps=clip.locator('.sd-jump');
      const turns=await jumps.count();
      assert(turns>0);
      assert.equal(await clip.locator('.sd-turn [lang="en"]').count(),turns);
      assert.equal(await clip.locator('.sd-turn [lang="zh-CN"]').count(),turns);
      await jumps.first().click();
      await clip.locator('.sd-play').click();
      await p.waitForFunction(key=>{
        const el=document.getElementById(key), a=el.querySelector('audio');
        return el.dataset.state==='playing' && a.readyState>=2 && !a.paused && a.currentTime>.07;
      },id);
      await clip.locator('.sd-play').click();
      assert(await audio.evaluate(a=>a.paused && !a.error));
      await jumps.last().click();
      const end=await clip.locator('.sd-turn').last().evaluate(el=>+el.querySelector('.sd-line').dataset.at);
      assert(Math.abs(await audio.evaluate(el=>el.currentTime)-end)<.003,id);
      await p.waitForFunction(key=>document.getElementById(key).querySelector('.sd-turn:last-child.is-current'),id);
      const text=await clip.locator('.sd-line.is-current').allTextContents();
      assert.deepEqual(await clip.locator('.sd-caption > div:last-child [lang]:not(.sd-next)').allTextContents(),text,id);
      inventory.recordings.push({id,file,extra,duration,turns,...decoded});
    }
    console.log(file,clips.length,'including',await extras.count(),'other recordings');
  }
  assert.equal(hunts.length,9);
  assert.equal(new Set(inventory.recordings.map(m=>m.id)).size,131);
  assert.equal(inventory.recordings.filter(m=>m.extra).length,31);
  assert.deepEqual(inventory.unavailable.map(r=>r.title.replace('通讯 · ','')),['快走吧','骄傲与愧疚','打开大门','蛛丝马迹']);
}

(async()=>{
  const browser=await launchChrome({chromiumSandbox:true,audioOutput:false});
  try {
    const context=await browser.newContext({viewport:{width:1440,height:960},timezoneId:'Asia/Shanghai',reducedMotion:'reduce',serviceWorkers:'block'});
    try {
      await context.route('**/*',r=>{
        try { local(r.request().url()); } catch (err) { errors.push(err.message);return r.abort(); }
        return r.continue();
      });
      const p=await context.newPage();
      p.setDefaultTimeout(6000);
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,180));});
      await links(p);
      await recordings(p);
      assert.deepEqual(errors,[]);
      fs.writeFileSync(report,JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
      console.log(pages.length,'pages,',inventory.fragments,'fragment destinations,',inventory.recordings.length,'decoded and played');
    } finally {await context.close();}
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
