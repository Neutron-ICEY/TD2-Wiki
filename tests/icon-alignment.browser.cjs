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
  const midX = r => (r.left + r.right) / 2;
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
      ['.td2-growth .vh',':scope > div','.vh > img'],
      ['.td2-growth .items > a',':scope > span','.items > a > img'],
      ['.td2-growth .view h3',':scope > span','h3 > img'],
      ['.td2-growth .lane .nm',':scope > :is(span,b)','.nm > img'],
      ['.pg-main',':scope > .pg-text','.pg-patch'],
      ['[data-kind="text"] .pg-main',':scope > :is(h4,p)','.pg-cue'],
      ['.td2-st-band',':scope > .td2-st-season','.td2-st-emblem'],
      ['.td2-st-promo,.td2-st-lead,.td2-st-caption',':scope > div','.td2-st-emblem,.td2-st-card-icon'],
      ['.td2-st-era',':scope > :is(.td2-st-name,.td2-st-remaining,.td2-st-prime,.td2-st-dates)','.td2-st-emblem'],
      ['.sd-group > div',':scope > a','.sd-icon'],
      ['.sd-mod-head',':scope > div','.sd-icon'],
      ['.sd-kind',':scope > span:not(.sd-icon)','.sd-icon'],
      ['#td2-equipment-query .td2-navbox-card',':scope > .rowtitle','#td2-equipment-query .td2-navbox-card > img'],
      ['.td2-navbox-card','.td2-navbox-name','.td2-navbox-icon']
    ];
    for (const [container,target,icon] of blocks) {
      const group = img.closest(container);
      if (!group || (icon && !img.closest(icon))) continue;
      const labels = [...group.querySelectorAll(target)].filter(el=>visible(el) && el.textContent.trim());
      if (!labels.length) break;
      const rects = labels.map(e=>e.getBoundingClientRect());
      const r = {top:Math.min(...rects.map(x=>x.top)),bottom:Math.max(...rects.map(x=>x.bottom)),
        left:Math.min(...rects.map(x=>x.left)),right:Math.max(...rects.map(x=>x.right))};
      const text = labels.map(e=>e.textContent.trim()).join('').slice(0,32);
      if (group.matches('.sd-group > div')) r.left += parseFloat(getComputedStyle(labels[0]).paddingLeft);
      // Skill tabs and stacked modifiers put the label below the icon.
      const tab = group.matches('.td2-inspector .td2-skill-tabs > .td2-skill-tab');
      if (tab || (group.matches('.sd-kind,.sd-mod-head') && getComputedStyle(group).flexDirection==='column')) {
        const gap = r.top-box.bottom;
        const expected = tab ? 6 : parseFloat(getComputedStyle(group).rowGap);
        if (gap+.1<expected) result.boxes.push(['stack',text,gap,expected]);
        return {text,gap:round(gap),dy:round(midX(box)-midX(r)),row:group.classList[0]+'/stack'};
      }
      const gap = Math.max(r.left-box.right,box.left-r.right);
      const delta = center(box)-center(r);
      return {text,gap:round(gap),dy:round(delta),row:group.classList[0]||group.localName};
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
    // The underlying sprite sheet extends beyond this icon's clipped viewport.
    const box = (img.closest('.sd-art')||img).getBoundingClientRect();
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
    // Controls and centered overlays have no adjacent name, even if the card has a caption.
    const button = img.closest('.td2-growth .tree .node,.sd-play:has(.sd-badge)') ||
      img.closest('[data-kind="photo"] .pg-main > .pg-cue')?.parentElement;
    const cell = img.closest('.td2-st-core-icon')?.parentElement;
    if (button || cell) {
      const group = (button || cell).getBoundingClientRect();
      const caption = button?.querySelector(':scope.core > span')?.getBoundingClientRect();
      const dy = center(group)-(box.top+(caption||box).bottom)/2;
      if (cell) {
        const glyphs = [...cell.querySelectorAll(':scope > :is(.td2-st-label,strong)')].flatMap(e=>{
          const range=document.createRange();
          range.selectNodeContents(e);
          return [...range.getClientRects()].filter(r=>r.width && r.height);
        });
        const gap = box.left-Math.max(...glyphs.map(r=>r.right));
        if (!glyphs.length || gap<3) result.boxes.push(['cell',name,gap]);
      }
      if (Math.abs(dy)>2 || button && Math.abs(midX(group)-midX(box))>2 ||
          caption && (Math.abs(midX(caption)-midX(box))>2 || caption.top-box.bottom<3))
        result.boxes.push(['center',name,dy,midX(group)-midX(box)]);
      count(result.components, name+'/center');
      continue;
    }
    const art = img.closest('.td2-navbox-slot-watermark,.g-pic,.td2-weapon-art-image,.td2-weapon-skin-art,.td2-home-scene,.td2-home-season-art,.td2-home-news-art,.td2-skill-banner,.td2-talent-icon,.inventory-emblem,' +
      '.td2-st-keyart,.td2-st-poster,.td2-st-banner,.sd-dossier,.pg-photo,.sd-face :is(.sd-single,.sd-picture)');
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
    if (e.matches('.a-bonus-row .cnt') && value.querySelector('.td2-talent-detail') && matchMedia('(max-width:520px)').matches) {
      const a = e.getBoundingClientRect(), b = value.getBoundingClientRect();
      if (getComputedStyle(e).fontSize!=='14px' || Math.abs(a.left-b.left)>1 ||
          Math.abs(a.width-b.width)>1 || Math.abs(b.top-a.bottom-10)>1)
        result.boxes.push(['stacked label',e.textContent,b.left-a.left,b.top-a.bottom]);
      continue;
    }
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
    await control.setContent('<style>.td2-navbox-card{display:flex;align-items:center;gap:7px}img{width:58px;height:46px}' +
      'strong,small{display:block;line-height:20px}</style><div id="td2-equipment-query">' +
      [0,6].map(y=>'<div class="td2-navbox-card"><img style="transform:translateY('+y+'px)">' +
        '<span class="rowtitle"><strong>火种</strong><small>霰弹枪</small></span></div>').join('')+'</div>');
    const stacked = await control.evaluate(measure,'body');
    assert.equal(stacked.paired,2);
    assert.deepEqual(stacked.failures.map(x=>[x.text,x.dy]),[['火种霰弹枪',6]]);
    await control.setContent('<style>.td2-skill-tab{display:grid;justify-items:center;gap:6px}img{display:block;width:40px;height:40px}</style>' +
      '<div class="td2-inspector"><div class="td2-skill-tabs">' +
      ['none','translateX(5px)','translateY(2px)'].map(transform=>
        '<div class="td2-navbox-card td2-skill-tab"><span class="td2-navbox-icon"><img style="transform:'+transform+'"></span>' +
        '<span class="td2-navbox-name">前锋</span></div>').join('')+'</div></div>');
    const tabs = await control.evaluate(measure,'body');
    assert.equal(tabs.paired,3);
    assert.deepEqual(tabs.failures.map(x=>[x.text,x.dy]),[['前锋',5]]);
    assert.deepEqual(tabs.boxes,[['stack','前锋',4,6]]);
    await control.setContent('<style>.node{width:80px;height:80px;display:grid;place-items:center;position:relative}' +
      'img{width:54px;height:54px}small{position:absolute;bottom:-4px}</style><div class="td2-growth"><div class="tree">' +
      [0,7].map(x=>'<button class="node"><img style="transform:translateX('+x+'px)"><small>3 阶</small></button>').join('')+'</div></div>');
    const nodes = await control.evaluate(measure,'body');
    assert.equal(nodes.boxes.length,1);
    assert.equal(nodes.boxes[0][3],-7);
    await control.setViewportSize({width:375,height:750});
    await control.setContent('<style>.a-bonus-row{display:grid;gap:10px}.cnt{font-size:14px}</style>' +
      [0,6].map(x=>'<div class="a-bonus-row"><div class="cnt">4+ 件</div><div style="transform:translateX('+x+'px)">' +
        '<div class="td2-talent-detail">间接传播</div></div></div>').join(''));
    const narrow = await control.evaluate(measure,'body');
    assert.deepEqual(narrow.boxes,[['stacked label','4+ 件',6,10]]);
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
