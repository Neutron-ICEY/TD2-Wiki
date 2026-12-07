// Profile the packaged candidate in an isolated browser context per slot and sample.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');
const {preview} = require('./preview.cjs');

async function measure(browser, origin, slot) {
  const page = await browser.newPage({viewport:{width:1440,height:960}});
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Performance.enable');
    const requests = [], pending = new Map();
    cdp.on('Network.requestWillBeSent', e => {
      if (e.type !== 'Image') return;
      if (e.redirectResponse && pending.has(e.requestId)) { pending.get(e.requestId).redirects++; return; }
      const row = {url:e.request.url,start:e.timestamp,redirects:0};
      pending.set(e.requestId,row); requests.push(row);
    });
    cdp.on('Network.requestServedFromCache', e => { if (pending.has(e.requestId)) pending.get(e.requestId).cached = true; });
    cdp.on('Network.responseReceived', e => {
      const row = pending.get(e.requestId);
      if (row) Object.assign(row,{status:e.response.status,ttfbMs:(e.timestamp-row.start)*1000,
        cached:Boolean(row.cached || e.response.fromDiskCache)});
    });
    cdp.on('Network.loadingFinished', e => {
      const row = pending.get(e.requestId);
      if (row) Object.assign(row,{bytes:e.encodedDataLength,durationMs:(e.timestamp-row.start)*1000});
    });
    await page.goto(origin+'/tool');
    await page.locator('.kpi-dps b').first().waitFor();
    await page.waitForLoadState('networkidle');
    const button = page.locator(slot === 'mask' ? '.is-gear-card:has(img[alt="面具"])' : '[data-slot="primary"]').first();
    const samples = [];
    const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
    for (const cache of ['cold','warm']) {
      await button.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.addEventListener('click',()=>{ window.pickerClick = performance.now(); },{capture:true,once:true}));
      const start = requests.length, before = await metrics();
      const events = [];
      const collect = e => events.push(...e.value);
      cdp.on('Tracing.dataCollected', collect);
      await cdp.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline',transferMode:'ReportEvents'});
      await button.click();
      const grid = page.locator('.picker-list');
      await grid.waitFor();
      const openMs = await grid.evaluate(()=>performance.now()-window.pickerClick);
      await grid.locator('.picker-item').first().scrollIntoViewIfNeeded();
      const visible = await grid.evaluate(async box => {
        const vp = box.closest('.drawer-body').getBoundingClientRect(), r = box.getBoundingClientRect();
        const rows = [...box.querySelectorAll('.picker-item')].filter(row=>{
          const rect = row.getBoundingClientRect();
          return rect.bottom > Math.max(0,vp.top,r.top) && rect.top < Math.min(innerHeight,vp.bottom,r.bottom);
        });
        const ready = () => rows.every(row=>row.querySelector('img,image'));
        if (!ready()) await new Promise((ok,fail)=>{
          const observer = new MutationObserver(()=>{ if (ready()) { clearTimeout(timer); observer.disconnect(); ok(); } });
          const timer = setTimeout(()=>{observer.disconnect();fail(Error('Missing visible thumbnail'));},5000);
          observer.observe(box,{subtree:true,childList:true});
        });
        await Promise.all(rows.map(row=>{
          const img = row.querySelector('img,image');
          if (img instanceof HTMLImageElement) return img.decode();
          const source = new Image(); source.src = img.href.baseVal; return source.decode();
        }));
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        return {visibleMs:performance.now()-window.pickerClick,visibleIcons:rows.length,nodes:box.querySelectorAll('*').length};
      });
      assert.ok(visible.visibleIcons > 0);
      const after = await metrics();
      const completed = new Promise(ok=>cdp.once('Tracing.tracingComplete',ok));
      await cdp.send('Tracing.end'); await completed; cdp.off('Tracing.dataCollected',collect);
      await page.waitForLoadState('networkidle');
      const images = requests.slice(start);
      const decode = events.filter(e=>e.name==='Decode Image' && e.ph==='X');
      samples.push({slot,cache,openMs,...visible,mainMs:1000*(after.TaskDuration-before.TaskDuration),
        decodeEvents:decode.length,decodeMs:decode.reduce((a,e)=>a+e.dur,0)/1000,
        requests:images.length,bytes:images.reduce((a,r)=>a+(r.bytes??0),0),images});
      await page.locator('[data-sim=btnCloseDrawer]').click();
    }
    return samples;
  } finally { await page.close(); }
}

(async()=>{
  const [candidate,out,runs='3'] = process.argv.slice(2);
  const host=await preview(path.resolve(candidate));
  let browser;
  try {
    browser=await chromium.launch({channel:'msedge',chromiumSandbox:true,headless:true});
    const samples=[];
    for (let i=0;i<Number(runs);i++) for (const slot of ['primary','mask']) samples.push(...await measure(browser,host.origin,slot));
    await fs.writeFile(out,JSON.stringify(samples,null,2));
    console.log(samples.map(({images,...row})=>row));
  } finally { await browser?.close(); await new Promise(ok=>host.server.close(ok)); }
})().catch(error=>{console.error(error);process.exitCode=1});
