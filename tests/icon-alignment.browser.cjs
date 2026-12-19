'use strict';
// node tests/icon-alignment.browser.cjs dist/<preview>/pages dist/<simulator> dist/<report>.json [--report-only]
// Measure real glyph runs, including content below the fold, with local fixtures only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {launchChrome} = require('../tools/chrome.cjs');
const {preview} = require('../tools/damage_simulator/huiji/preview.cjs');

function measure(scope) {
  const root = document.querySelector(scope) || document;
  const visible = e => e.checkVisibility({opacityProperty:true, visibilityProperty:true}) &&
    e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
  const center = r => (r.top + r.bottom) / 2;
  const round = n => Math.round(n * 100) / 100;
  const count = (map,key) => { map[key] = (map[key] || 0) + 1; };
  const result = {images:0, paired:0, unpaired:{}, components:{}, failures:[], broken:[], boxes:[], maxDelta:0, minGap:null};
  const rects = text => {
    const range = document.createRange();
    range.setStart(text, text.data.search(/\S/));
    range.setEnd(text, text.data.trimEnd().length);
    return [...range.getClientRects()].filter(r => r.height && r.width);
  };
  function adjacent(img, box) {
    // A bilingual label, an avatar's activity summary and a callout each form one block.
    // Compare the image to that complete block rather than the first or second line at random.
    const blocks = [
      ['.td2-proto-name,.td2-proto-level-name',':scope > span:last-child'],
      ['.td2-resource-card','.td2-resource-names','.td2-resource-icon'],
      ['.td2-equipment-heading-layout','.td2-equipment-heading-text'],
      ['.td2-weapon-mod',':scope > div',':is(.td2-weapon-mod > .td2-icon)'],
      ['.td2-brand-infobox-frame','.td2-brand-original-name','.td2-brand-logo'],
      ['.td2-skill-skin','.td2-skill-skin-name','.td2-skill-ring'],
      ['.td2-skill-inspector-head',':scope > div'],
      ['.td2-callout','.td2-callout-body','.td2-callout-icon'],
      ['.td2-home-news-caption',':scope > div','.td2-home-event-icon'],
      ['.mk-head','.mk-title','.mk-head-ico'],
      ['.mk-row.mk-roll',':scope > .mk-select','.mk-ico'],
      ['.media','.media-body','.media-left'],
      ['.td2-navbox-card','.td2-navbox-name','.td2-navbox-icon']
    ];
    for (const [container,target,icon] of blocks) {
      const group = img.closest(container);
      if (!group || (icon && !img.closest(icon))) continue;
      const label = group.querySelector(target);
      if (!label || !visible(label) || !label.textContent.trim()) break;
      const r = label.getBoundingClientRect();
      const gap = Math.max(r.left-box.right,box.left-r.right);
      if (gap < -3 || r.top>=box.bottom || r.bottom<=box.top) break;
      return {text:label.textContent.trim().slice(0,32),gap:round(gap),dy:round(center(box)-center(r)),row:group.classList[0]};
    }
    // The closest labelled unit wins. Do not pair an icon across cells or unrelated cards.
    for(let el=img.parentElement; el && el!==document.body && el!==root; el=el.parentElement) {
      if (el.matches('.mw-parser-output,.td2-navbox-grid,.td2-inspector-choices,.td2-brand,.td2-weapon-section')) break;
      if (!el.textContent.trim()) continue;
      const candidates = [];
      const nodes = document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      for(let node=nodes.nextNode(); node; node=nodes.nextNode()) {
        if (!node.data.trim() || node.parentElement.closest('script,style,svg,[hidden]') ||
            getComputedStyle(node.parentElement).visibility!=='visible') continue;
        const lines = rects(node);
        if (!lines.length) continue;
        for(const r of lines) {
          const gap = Math.max(r.left-box.right,box.left-r.right);
          const wide = el.matches('.td2-skill-card-head,.td2-brand-quality,.td2-bonus-line');
          if (gap < -3 || (!wide && gap > 48) || r.top >= box.bottom || r.bottom <= box.top) continue;
          candidates.push({text:node.data.trim().slice(0,32),gap:round(gap),dy:round(center(box)-center(r)),
            row:el.classList[0]||el.localName});
        }
      }
      if (candidates.length) return candidates.sort((a,b)=>a.gap-b.gap || Math.abs(a.dy)-Math.abs(b.dy))[0];
      if (el.matches('td,th,tr,li,button,.td2-navbox-card,.td2-material-row,.td2-equipment-row,.td2-item') ||
          el.querySelectorAll('img').length>4) break;
    }
  }
  for (const img of root.querySelectorAll('img')) {
    if (!visible(img)) continue;
    const box = img.getBoundingClientRect();
    const name = img.closest('[class]:not(.mw-file-element)')?.classList[0] || img.parentElement.localName;
    result.images++;
    if (!img.naturalWidth) result.broken.push(img.getAttribute('src')?.slice(-96));
    // These are illustrations, backdrops or top-aligned artwork beside entire paragraphs.
    // The simulator's slot number is pinned to the top left of the whole card.
    if (img.matches('.weapon-slot-number')) {
      if (img.offsetTop!==0 || img.offsetLeft!==0) result.boxes.push(['corner',img.offsetTop,img.offsetLeft]);
      count(result.unpaired,'weapon-slot-number');
      continue;
    }
    const art = img.closest('.td2-navbox-slot-watermark,.g-pic,.td2-weapon-art-image,.td2-weapon-skin-art,.td2-home-scene,.td2-home-season-art,.td2-home-news-art,.td2-skill-banner,.td2-talent-icon,.inventory-emblem');
    if (art) { count(result.unpaired,art.matches('.g-pic')?'g-pic':art.classList[0]); continue; }
    const pair = adjacent(img,box);
    if (!pair) { count(result.unpaired,name+'/'+(img.closest('.'+name)?.parentElement?.classList[0] || '-')); continue; }
    result.paired++;
    const component = name + '/' + pair.row;
    count(result.components,component);
    result.maxDelta = Math.max(result.maxDelta,Math.abs(pair.dy));
    result.minGap = Math.min(result.minGap ?? Infinity,pair.gap);
    if (Math.abs(pair.dy)>2 || pair.gap<3) result.failures.push({component,...pair, size:[round(box.width),round(box.height)]});
  }
  for (const h of root.querySelectorAll('.td2-inspector h2.td2-section-heading:not(.td2-inspector-anchor)')) {
    if (!visible(h)) continue;
    const style = getComputedStyle(h.parentElement);
    const width = h.parentElement.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (parseFloat(getComputedStyle(h).paddingTop)>6 || Math.abs(h.offsetWidth-width)>1)
      result.boxes.push(['heading',h.textContent.slice(0,16),h.offsetWidth,width,getComputedStyle(h).paddingTop]);
  }
  for (const e of root.querySelectorAll('.td2-weapon-section > :is(.td2-weapon-skins,.td2-weapon-facts,.td2-weapon-range,.td2-weapon-control,.td2-weapon-mods)')) {
    if (visible(e) && parseFloat(getComputedStyle(e).paddingInlineStart)>0)
      result.boxes.push(['weapon inset',e.className,getComputedStyle(e).paddingInlineStart]);
  }
  for (const e of root.querySelectorAll('.td2-brand .td2-expertise-card .td2-talent-detail')) {
    if (!visible(e)) continue;
    const card = e.closest('.td2-expertise-card');
    const heading = (card.closest('.td2-weapon-section') || card).previousElementSibling;
    const title = heading?.matches('.mw-heading2') ? heading.querySelector('h2') : heading;
    const bar = title?.getBoundingClientRect(), panel = e.getBoundingClientRect();
    const label = e.querySelector('.td2-row-label')?.getBoundingClientRect();
    if (!bar || !label || Math.abs(bar.left-panel.left)>1 || Math.abs(bar.right-panel.right)>1 ||
        Math.abs(label.left-bar.left-10)>1 || parseFloat(getComputedStyle(title).paddingTop)>6 ||
        getComputedStyle(e).backgroundImage!=='none' || getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)')
      result.boxes.push(['expertise',bar?.left,panel.left,label?.left,bar?.height]);
  }
  for (const e of root.querySelectorAll('.td2-inspector .td2-row-label,.a-bonus-row .cnt')) {
    if (!visible(e)) continue;
    const value = e.nextElementSibling;
    const walker = document.createTreeWalker(value,NodeFilter.SHOW_TEXT);
    const first = node => node?.nodeType===3 && node.data.trim() && rects(node)[0];
    let line;
    for(let node=walker.nextNode(); node && !line; node=walker.nextNode()) line=first(node);
    const label = first(e.firstChild);
    const delta = label && line ? round(center(label)-center(line)) : 0;
    if (getComputedStyle(e).fontSize!=='14px' || Math.abs(delta)>2) result.boxes.push(['label',e.textContent,delta,getComputedStyle(e).fontSize]);
  }
  return result;
}

async function run() {
  const [pages, simulator, report, flag] = process.argv.slice(2);
  const dist = fs.realpathSync(path.join(__dirname,'../dist')) + path.sep;
  const dir = fs.realpathSync(path.join(pages,'a'));
  assert(dir.startsWith(dist) && (fs.realpathSync(path.dirname(report))+path.sep).startsWith(dist));
  const slugs = fs.readdirSync(dir).filter(x=>x.endsWith('.html') && !['crafting.html','loot.html'].includes(x));
  for (const slug of ['brand-providence','weapon-acs12','gearset-striker','skill-drone','home','resources','prototype','paradox','guide','threat'])
    assert(slugs.includes(slug+'.html'),slug);
  const rows = [];
  const errors = [];
  const browser = await launchChrome();
  let server;
  try {
    const control = await browser.newPage();
    await control.setContent('<style>.td2-item{display:flex;align-items:center;gap:6px}img{width:20px;height:20px}</style>' +
      '<div class="td2-item"><img alt="">正常</div><div class="td2-item"><img style="transform:translateY(6px)" alt="">偏移</div>' +
      '<div class="td2-item" style="gap:0"><img alt="">贴字</div>');
    const check = await control.evaluate(measure,'body');
    assert.deepEqual(check.failures.map(x=>x.text),['偏移','贴字']);
    await control.close();
    const sim = await preview(path.resolve(simulator));
    server = sim.server;
    for (const width of [1280,970,375]) {
      const page = await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1,hasTouch:width===375,reducedMotion:'reduce'});
      page.on('pageerror',e=>errors.push(e.message));
      await page.route(/^https?:/,route=>new URL(route.request().url()).origin===sim.origin ? route.continue() : route.abort());
      async function record(slug,state='initial') {
        const scope = state==='initial' || slug==='simulator' || slug==='threat-calculator' ? 'body' : '[data-td2-inspector]';
        await page.evaluate(async selector=>{
          await document.fonts.ready;
          await Promise.all([...document.querySelectorAll(selector+' img')].filter(i=>i.offsetWidth && !i.complete).map(i=>{
            i.loading='eager';return i.decode().catch(()=>{});
          }));
        },scope);
        rows.push({width,slug,state,...await page.evaluate(measure,scope)});
      }
      for (const file of slugs) {
        const slug = path.basename(file,'.html');
        await page.goto(pathToFileURL(path.join(dir,file)).href);
        await record(slug);
        const tabs = page.locator('[data-td2-inspector] [role=tab]:visible');
        const n = await tabs.count();
        for(let i=1; i<n; i++) {
          await tabs.nth(i).evaluate(e=>e.click());
          await record(slug,'tab-'+i);
        }
        const mode = page.locator('#td2-page-actions .td2-inspector-mode:not([aria-disabled=true]) button[aria-pressed=false]');
        if (await mode.count()) {
          await mode.first().evaluate(e=>e.click());
          await record(slug,'mode');
        }
      }
      await page.goto(sim.origin+'/tool');
      await page.waitForFunction(()=>document.querySelector('[data-sim=runStatusText]')?.textContent==='模拟已完成');
      const ready = () => page.waitForFunction(()=>[...document.querySelectorAll('.slot-card img')].some(
        e=>e.offsetWidth && e.checkVisibility({opacityProperty:true,visibilityProperty:true}) && e.naturalWidth));
      await ready();
      await record('simulator');
      await page.locator('[data-sim=buildTabs] [role=tab]').nth(1).click();
      await ready();
      await record('simulator','prototype');
      await page.locator('.slot-card:visible').first().click();
      await page.locator('.editor-choice:visible').first().waitFor();
      await record('simulator','drawer');
      if (sim.release.calculators?.threat) {
        await page.goto(sim.origin+'/threat');
        await page.locator('[data-calculator=threat][aria-busy=false] .tc-kpis').waitFor();
        await ready();
        await record('threat-calculator');
        await page.locator('[data-sim=buildTabs] [role=tab]').nth(1).click();
        for (const id of ['inputs', 'enemy', 'events']) {
          await page.locator('[data-native=' + id + '] > summary').click();
        }
        assert.equal(await page.locator('.tc-native [data-native][open]').count(), 3);
        assert.ok(await page.locator('.tc-chart').isVisible());
        await ready();
        await record('threat-calculator','inputs');
      }
      await page.close();
      console.log(width,rows.length);
    }
  } finally {
    if (server) server.close();
    await browser.close();
  }
  const summary = {pages:new Set(rows.map(r=>r.slug)).size,states:rows.length,errors};
  for (const key of ['images','paired','failures','broken','boxes']) summary[key]=rows.reduce((n,r)=>n+(r[key].length??r[key]),0);
  console.log(summary);
  fs.writeFileSync(report,JSON.stringify({summary,rows},null,2)+'\n');
  if (flag!=='--report-only') {
    assert.deepEqual(errors,[]);
    for(const key of ['failures','broken','boxes']) assert.equal(summary[key],0,key);
    for(const row of rows.filter(r=>r.state==='initial')) {
      if (['weapon-acs12','brand-providence','resources','simulator','home','guide','skill-drone','prototype','threat','threat-calculator'].includes(row.slug))
        assert(row.paired>0,row.slug);
      if (row.slug==='weapon-acs12') assert(row.components['td2-item/td2-item']>0,'salvage material links');
      if (row.slug==='resources') assert.equal(row.paired,row.images,'all resource names');
      if (row.slug==='simulator') assert(row.paired>30,'wait for the result cards to become visible');
    }
  }
}
run().catch(error=>{console.error(error); process.exitCode=1;});
