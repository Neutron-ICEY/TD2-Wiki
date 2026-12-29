'use strict';
// node tests/season-topic.browser.cjs dist/<scenarios> dist/<new-screenshots>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fileURLToPath, pathToFileURL} = require('node:url');
const {launchChrome} = require('../tools/chrome.cjs');
const distortedImages = require('./season-images.cjs');

const dist = fs.realpathSync(path.resolve(__dirname, '../dist')) + path.sep;
const root = fs.realpathSync(process.argv[2]);
const output = path.resolve(process.argv[3]);
assert(root.startsWith(dist) && output.startsWith(dist) && !output.startsWith(root + path.sep));
assert(!fs.existsSync(output) && fs.realpathSync(path.dirname(output)).startsWith(dist.slice(0, -1)));
fs.mkdirSync(output);
const base = pathToFileURL(root).href;
const pages = {'season-current':'当前赛季','season-y8s3':'Y8S3 红色地平线','event-rotation':'活动图鉴 · 涌动','event-global':'活动图鉴 · 全域事件','event-index':'活动',
  'season-y8s4':'Y8S4 锋矛覆灭','event-y8s4-polar-light':'Y8S4 · 极光'};
const details = {modifiers:'赛季改装',journey:'旅程任务',pass:'季票',manhunt:'猎捕行动',calendar:'活动日程'};
for (const [key,title] of Object.entries(details)) pages['season-y8s4-'+key]='Y8S4 锋矛覆灭 · '+title;
const errors = [];
const checks = [];
const notices = new Set(Object.values(require('../data/seasons/updates.json')).flatMap(row=>row.notices.map(n=>n.url)));
const activeSeason = '.td2-home-season-card:not(.td2-home-season-off)';
const activeEvent = '.td2-home-story:not(.td2-home-event-off):not([aria-hidden=true])';
const cardLink = ' .td2-home-card-link > a';
const season = 'season-y8s4', polar = 'event-y8s4-polar-light';
const url = (key, scene='active') => base + '/' + scene + '/' + key + '.html';
const epoch = day => Date.parse(day + 'T08:00:00Z');
const viewport = {width:1440,height:960};

async function open(browser, opts={}) {
  const context = await browser.newContext({viewport, timezoneId:'Asia/Shanghai', serviceWorkers:'block', ...opts});
  // Exercise the delivered file links directly. Block all network requests.
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.protocol === 'file:') {
      const file = fileURLToPath(u);
      if (file.startsWith(root + path.sep) && fs.existsSync(file) &&
          fs.realpathSync(file).startsWith(root + path.sep) && fs.statSync(file).isFile()) {
        return route.continue();
      }
    }
    errors.push('Unresolved request ' + u.href);
    return route.abort();
  });
  context.on('page', page => {
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0,250)); });
  });
  context.setDefaultTimeout(5500);
  return context;
}

async function navigate(page, name, scene='active') {
  await page.goto(url(name,scene));
  await page.evaluate(() => document.fonts.ready);
}
async function shot(page, name, fullPage=false) {
  await page.screenshot({path:path.join(output,name+'.png'), fullPage, animations:'disabled'});
}
async function shown(page) {
  return page.locator(activeEvent).getAttribute('aria-label');
}
async function linked(page, card, expected, fragment='') {
  const node = page.locator(card);
  assert.equal(await node.locator('a').count(),1);
  assert.equal(await node.getAttribute('tabindex'),null);
  assert.equal(await node.locator('a').getAttribute('href'), expected + '.html' + fragment);
  await node.scrollIntoViewIfNeeded();
  const hit = await node.evaluate(el => {
    const bounds = el.getBoundingClientRect(), a = el.querySelector('a');
    return [[.05,.03],[.93,.53],[.5,.5],[.5,.94]].map(([x,y]) =>
      a.contains(document.elementFromPoint(bounds.x + x*bounds.width, bounds.y + y*bounds.height)));
  });
  assert.deepEqual(hit,[true,true,true,true],card);
}

async function calendarLayout(browser) {
  const context = await open(browser);
  try {
    const p = await context.newPage();
    const columns = locator => locator.evaluate(node => {
      const style = getComputedStyle(node);
      return style.display === 'grid' ? style.gridTemplateColumns.split(' ').length : 0;
    });
    for (const [width,height] of [[1440,900],[390,844]]) {
      await p.setViewportSize({width,height});
      for (const name of ['event-index','season-y8s4-calendar','season-y8s3-calendar']) {
        await p.mouse.move(0,0);
        await navigate(p,name,'holiday');
        assert.equal(await p.locator('.td2-season-topic.td2-control-palette.td2-event-topic').count(),1,name);
        if (name==='season-y8s3-calendar') {
          await p.locator('.sd-fold').click();
          assert.equal(await p.locator('.td2-st-list .td2-st-entry:visible').count(),22);
        } else {
          assert.deepEqual(await currentCards(p),['极光','圣诞计划','x3 经验值活动']);
          assert(await columns(p.locator('.td2-st-cards')) >= (width===1440 ? 3 : 2));
          assert.equal(await columns(p.locator('.td2-st-month:visible').first()),width===1440 ? 2 : 1);
          assert.equal(await columns(p.locator('.td2-st-day:visible').first()),2);
          const polarCard = '.td2-st-card:visible:has(a[href="'+polar+'.html"])';
          await linked(p,'.td2-st-card:visible:has(a[href$="#project"])',polar,'#project');
          await linked(p,'.td2-st-card:visible:has(a[href$="#rotation-xp-x3"])','event-rotation','#rotation-xp-x3');
          await linked(p,polarCard,polar);
          const ratios=await p.locator('.td2-st-card:visible .td2-st-poster img').evaluateAll(images=>images.map(img=>{
            const {width,height}=img.getBoundingClientRect();
            return img.naturalWidth>0 && height>0 && Math.abs(width-.75*height)<1;
          }));
          assert.deepEqual(ratios,[true,true,true]);
          const caption = p.locator(polarCard+' .td2-st-caption');
          const before = await caption.boundingBox();
          await p.locator(polarCard+' .td2-st-poster').evaluate(img => img.scrollIntoView({block:'center'}));
          const poster = await p.locator(polarCard+' .td2-st-poster img').boundingBox();
          await p.mouse.move(poster.x+poster.width/2, poster.y+poster.height/2);
          await p.waitForFunction(el=>getComputedStyle(el).getPropertyValue('--rise').trim()==='1',
            await p.locator(polarCard).elementHandle());
          assert.equal(await caption.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 106, 19)');
          if (width===1440) assert((await caption.boundingBox()).height>before.height);
          if (name==='event-index') await shot(p,'event-hover-'+width);
        }
        const entry=p.locator('.td2-st-entry:visible').first();
        assert.equal(await columns(entry),width===1440 ? 4 : 2);
        if (name!=='event-index') {
          await entry.evaluate(el=>el.scrollIntoView({block:'center'}));
          await shot(p,'schedule-'+name+'-'+width);
        }
      }
    }
    checks.push('Calendar classes, live card grid, 3:4 posters, full-card links, hover and both seasons’ schedules at 1440 and 390 pixels');
  } finally { await context.close(); }
}

async function navigation(browser) {
  const context = await open(browser);
  try {
    const p = await context.newPage();
    const q = s => p.locator(s);
    await navigate(p,'index');
    assert.equal(await shown(p),'极光');
    await linked(p,activeSeason,season);
    await linked(p,activeEvent,polar);
    assert.equal(await q('.td2-home-story[aria-label="优化涌动"] a').getAttribute('href'),
      'event-rotation.html#rotation-optimization-surge');
    assert.equal(await q('.td2-home-story[aria-hidden=true]').evaluateAll(cards => cards.every(c => c.inert)),true);
    const time = q(activeEvent+' time');
    assert.match(await time.getAttribute('title'),/12月17日 16:00 至 1月7日 16:00（北京时间）/);
    await time.hover();
    assert(await time.evaluate(el=>el.matches(':hover')));
    await p.mouse.move(0,0);
    const headings = q('.td2-home-news h2 a');
    assert.deepEqual(await headings.evaluateAll(nodes => nodes.map(a => a.getAttribute('href'))),
      ['season-current.html','event-index.html']);
    await p.keyboard.press('Tab');
    assert(await headings.first().evaluate(el => el.matches(':focus-visible')));
    await p.keyboard.press('Tab');
    assert(await q(activeSeason + cardLink).evaluate(el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle!=='none'));
    await p.keyboard.press('Tab');
    assert(await headings.last().evaluate(el => el.matches(':focus-visible')));
    await p.keyboard.press('Tab');
    assert(await q(activeEvent + cardLink).evaluate(el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle!=='none'));
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.textContent),'Q');
    await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('Enter');
    await p.waitForURL(url(polar));
    await navigate(p,'index');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await p.waitForURL(url('season-current'));
    await navigate(p,'index');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await p.waitForURL(url(season));
    await navigate(p,'index');
    for (const [card,name] of [[activeSeason,season],[activeEvent,polar]]) {
      const target = q(card + cardLink);
      const [tab] = await Promise.all([context.waitForEvent('page'), target.click({button:'middle'})]);
      await tab.waitForURL(url(name));
      await tab.close();
      await target.click();
      await p.waitForURL(url(name));
      await navigate(p,'index');
    }
    for (const dest of ['progress-index', 'map']) {
      await q('.td2-home-tile a[href="' + dest + '.html"]').click();
      await p.waitForURL(url(dest));
      await navigate(p, 'index');
    }
    await headings.last().click();
    await p.waitForURL(url('event-index'));
    await q('.td2-st-cards a[href="event-y8s4-polar-light.html"]:visible').click();
    await p.waitForURL(url(polar));
    for (const [title,dest] of [['印花代理人','weapon-acs12'],['打手','weapon-super90'],['裹尸布','weapon-shroud']]) {
      await p.getByRole('link',{name:title,exact:true}).click();
      await p.waitForURL(u => u.pathname.endsWith('/'+dest+'.html'));
      assert.equal((await q('.td2-brand-name-zh:visible').first().innerText()).trim(),title);
      if (dest!=='weapon-shroud') assert.equal(decodeURIComponent(new URL(p.url()).hash),'#'+title);
      await navigate(p,polar);
    }
    await p.goto(url(polar)+'#milestones');
    assert.equal(new URL(p.url()).hash,'#milestones');
    assert((await q('#milestones').boundingBox()).y >= 0);
    await q('.td2-st-tabs a[href="season-y8s4.html"]').click();
    await p.waitForURL(url(season));
    await q('.td2-st-promo a').click();
    await p.waitForURL(url(polar));
    await navigate(p,'hub-reference');
    await q('.td2-hub-list a[href="event-index.html"]').click();
    await p.waitForURL(url('event-index'));
    await navigate(p,'season-current');
    await q('.td2-st-era#y8s3 a').click();
    await p.waitForURL(url('season-y8s3'));
    assert.deepEqual(await q('.td2-st-overview h2').allTextContents(), ['当前赛季','往期赛季']);
    assert.equal(await q('.td2-st-overview h2 a').count(),0);
    const current = q('.td2-st-now:visible .td2-st-era');
    assert.equal(await current.locator('a').getAttribute('href'), season+'.html');
    await current.click({position:{x:45,y:25}});
    await p.waitForURL(url(season));
    await q('#y6s3 a').click();
    await p.waitForURL(url('season-y6s3'));
    assert.equal(await q('.td2-st-hero .td2-st-season strong').innerText(),'沉重真相');
    const anniversary = 'season-10yearanniversary';
    const era = q('.td2-st-year .td2-st-era[id="10yearanniversary"]');
    assert.equal(await q('.td2-st-year .td2-st-brief').count(),16);
    assert.equal(await q('.td2-st-year .td2-st-brief :is(a,img)').count(),0);
    assert.equal(await era.evaluate(e=>e.closest('.td2-st-year').querySelector('h3 b').innerText),'7');
    assert.equal(await era.locator('a').innerText(),'周年纪念活动');
    assert.match(await era.locator('.td2-st-banner img').getAttribute('src'),/TenYearAnniversary-Season-Background/);
    assert.match(await era.locator('.td2-st-emblem img').getAttribute('src'),/TenYearAnniversary-Season-Icon/);
    await era.click({position:{x:25,y:20}});
    await p.waitForURL(url(anniversary));
    const tabs = q('.td2-st-tabs > span');
    assert.deepEqual(await tabs.allTextContents(),['总览','季票','往期赛季']);
    assert.equal(await q('.td2-st-cell a').innerText(),'50 级');
    await tabs.nth(1).locator('a').click();
    await p.waitForURL(url(anniversary+'-pass'));
    assert.deepEqual(await tabs.allTextContents(),['总览','季票','往期赛季']);
    assert.equal(await q('.sd-level[data-track="free"]').count(),23);
    assert.equal(await q('.sd-level[data-track="premium"]').count(),27);
    await tabs.last().locator('a').click();
    await p.waitForURL(url('season-current')+'#timeline');
    await navigate(p,'season-current');
    await q('.td2-st-hero .td2-st-season a').click();
    await p.waitForURL(url(season));
    assert.equal(await q('.td2-navbox, #timeline a, a[href*="season-archive"]').count(),0);
    await q('.td2-st-tabs a[href="season-y8s4-calendar.html"]').click();
    await p.waitForURL(url(season+'-calendar'));
    checks.push('Real links, hit areas, keyboard, new tabs, named models, timeline, current switcher and season tabs');
  } finally { await context.close(); }
}

async function seasonUpdates(browser) {
  const context = await open(browser);
  try {
    const p = await context.newPage();
    const q = s => p.locator(s);
    const expanded = '.td2-st-toggle[aria-expanded=true]';
    for (const width of [1440, 973, 390, 320]) {
      await p.setViewportSize({width,height:850});
      await p.goto(url('season-current')+'#y3s9');
      await q('#y3s9 + .td2-st-sheet').waitFor();
      assert.equal(await q('#y3s9 button').getAttribute('aria-expanded'),'true');
      assert.equal(await q('#y3s9 + .td2-st-sheet .td2-st-new a').count(),5);
      assert.equal(await q('#y3s8 + .td2-st-sheet .td2-st-log').count(),0);
      assert.equal(await q('#y7s2 button').count(),0);
      assert.equal(await q('#launch .td2-st-dates').innerText(),'2019.03.15 至 2020.03.03');
      assert.equal(await q('#y2s1 .td2-st-dates').innerText(),'2020.03.10 至 06.23');
      assert.equal(await q('#y2s2 .td2-st-dates').innerText(),'2020.06.23 至 09.22');
      await p.evaluate(async()=>{
        const topic=document.querySelector('.td2-season-topic'), marker=document.createComment('mount');
        topic.replaceWith(marker);
        await Promise.resolve();
        marker.replaceWith(topic);
        await Promise.resolve();
        for(let i=0;i<3;i++) document._td2BrandSetsRuntime.init(document);
      });
      assert.equal(await q('.td2-st-toggle').count(),17);
      await q('#y3s8').click({position:{x:10,y:13}});
      assert.equal(await q(expanded).count(),1);
      assert.match(p.url(),/#y3s8$/);
      await p.keyboard.press('Escape');
      assert.equal(await q(expanded).count(),0);
      assert.equal(await q('#y3s8 button:focus').count(),1);
      assert.equal(new URL(p.url()).hash,'');
      await q('#y3s8 button').press('Enter');
      assert.equal(await q('#y3s8 button').getAttribute('aria-expanded'),'true');
      await q('#updates-y8s4 button').press('Space');
      assert.match(p.url(),/#updates-y8s4$/);
      assert.equal(await q(expanded).count(),1);
      assert.equal(await q('#updates-y8s4 strong').innerText(),'Y8S4.1');
      assert.equal(await q('#updates-y8s4 time').innerText(),'2026.12.16');
      assert.equal(await q('#updates-y8s4 + .td2-st-sheet .td2-st-log a[target="_blank"][rel~="noopener"]').count(),2);
      await p.reload();
      await q('#updates-y8s4 + .td2-st-sheet').waitFor();
      assert.equal(await q('#updates-y8s4 .td2-st-label').innerText(),'最近更新');
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
      await shot(p,'updates-'+width);
      await p.goto(url('season-y7s2')+'#updates-y7s2');
      assert.equal(await q('#updates-y7s2 .td2-st-label').innerText(),'最终版本');
      assert.equal(await q('#updates-y7s2 + .td2-st-sheet .td2-st-log a:visible').count(),4);
      await p.goto(url('season-10yearanniversary')+'#updates-10yearanniversary');
      assert.equal(await q('.td2-st-latest .td2-st-label').innerText(),'活动内容');
      assert.equal(await q('.td2-st-latest strong').innerText(),'写实模式、周年纪念通行证');
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
    }
    checks.push('Announcement links, launch and first two seasons, deep links, exclusive folds, repeated hooks, Escape/Enter/Space and anniversary at 1440, 973, 390, 320');
  } finally { await context.close(); }
}

async function layout(browser) {
  const context = await open(browser, {reducedMotion:'reduce'});
  try {
    const p = await context.newPage();
    for (const width of [1440,1920,960,684,640,390,360,320]) {
      let banner;
      await p.setViewportSize({width,height:width>1440?1080:960});
      for (const name of ['index',...Object.keys(pages)]) {
        await navigate(p,name);
        const report = await p.evaluate(() => {
          const out = [];
          if (document.documentElement.scrollWidth>Math.round(document.documentElement.getBoundingClientRect().width)) out.push('horizontal overflow');
          for (const img of document.images) if (!img.complete || !img.naturalWidth) out.push(img.src);
          for (const panel of document.querySelectorAll('.td2-season-topic .td2-frame')) {
            if (!panel.offsetWidth) continue;
            const corners = panel.querySelectorAll('.td2-corner-node');
            const box = panel.getBoundingClientRect();
            if (corners.length!==4) out.push('missing corners');
            for (const corner of corners) {
              const r=corner.getBoundingClientRect();
              if (![box.left,box.right].some(x=>Math.abs(r.left+r.width/2-x)<2) ||
                  ![box.top,box.bottom].some(y=>Math.abs(r.top+r.height/2-y)<2)) out.push('offset corner');
            }
          }
          for (const el of document.querySelectorAll('.td2-st-row,.td2-st-tabs,.td2-st-set,.td2-st-card-title,'+
            '.td2-home-event-controls,.td2-home-season-details,.sd-page,.sd-task,.sd-stage,.sd-pass,.sd-level,'+
            '.sd-rail,.sd-rail a:has(.sd-week),.sd-objective,.sd-deck,.sd-line,.sd-step-head,.sd-items,.td2-st-band,'+
            '.sd-answer,.td2-st-grid,.td2-st-rotation,.td2-st-metrics,.td2-st-run,.sd-tiers,.sd-pager,.sd-objective-detail')) {
            if (el.clientWidth && el.scrollWidth>el.clientWidth+1) out.push('overflow '+el.className);
          }
          return out;
        });
        assert.deepEqual(report,[],name+' at '+width+'px '+report);
        assert.deepEqual(await p.locator('.td2-season-topic img,.td2-home-calendar-card img').evaluateAll(distortedImages),
          [],name+' image geometry at '+width+'px');
        if (name==='index') {
          const poster = p.locator(activeEvent+' .td2-home-news-art');
          const box=await poster.boundingBox();
          assert(Math.abs(box.width/box.height-.75)<.005);
          assert.equal(await poster.locator('img').evaluate(i=>getComputedStyle(i).objectFit),'fill');
          assert.equal(await p.locator(activeSeason+' .td2-home-ring').count(),1);
          assert.equal(await p.locator(activeSeason+' button').count(),0);
          assert.equal(await p.locator(activeSeason+' img').count(),2);
          assert.equal(await p.locator(activeSeason+' .td2-home-season-name').innerText(),'Y8S4 · 锋矛覆灭');
        } else {
          assert.equal(await p.locator('#firstHeading h1').innerText(),pages[name]);
          assert.equal(await p.locator('.td2-navbox, a[href*="season-archive"], .td2-st-zone').count(),0);
          assert.equal(await p.locator('.td2-st-tabs:visible').count(),1);
          assert(await p.locator('.td2-st-remaining:visible').evaluateAll(l=>l.every(x=>{
            const css=getComputedStyle(x);
            return css.color==='rgb(255, 255, 255)' && css.backgroundColor==='rgba(0, 0, 0, 0)';
          })));
          assert.equal(await p.locator('.td2-icon-placeholder').count(),0);
          const hrefs = await p.locator('.mw-parser-output a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
          for (const href of hrefs) {
            if (href.startsWith('https://')) assert(notices.has(href), href);
            else if (href.startsWith('#')) assert.equal(await p.locator(href).count(),1,href);
            else assert(fs.existsSync(path.join(root,'active',href.split('#')[0])),href);
          }
        }
        if (name.startsWith(season)) {
          const tabs=p.locator('.td2-st-tabs');
          assert.deepEqual(await tabs.locator(':scope > span').allTextContents(), ['总览',...Object.values(details),'活动图鉴','极光']);
          assert.equal(await tabs.locator('[aria-current=page]').innerText(),details[name.slice(season.length+1)]||'总览');
          assert.equal(await tabs.locator('[aria-disabled=true],button,[tabindex]').count(),0);
          assert.equal(await tabs.locator('a').count(),7);
          if(name!==season) {
            const layout=await p.locator('.td2-st-band').evaluate(node=>{
              const title=node.querySelector('.td2-st-season'), when=node.querySelector('.td2-st-when');
              return [node.offsetHeight,getComputedStyle(title).lineHeight,getComputedStyle(when).lineHeight,
                when.getBoundingClientRect().top-title.getBoundingClientRect().top];
            });
            if(banner) assert.deepEqual(layout,banner,name+' banner at '+width);
            else banner=layout;
            if(width>=960) assert(layout[0]<=72);
          }
          assert.equal(await tabs.locator('a[href="event-global.html"]').innerText(),'活动图鉴');
          if (width<=390) {
            const boxes = await tabs.locator(':scope > span:visible').evaluateAll(nodes =>
              nodes.map(n=>[n.offsetLeft,n.offsetTop,n.offsetWidth]));
            assert.equal(boxes.length,8);
            assert.equal(new Set(boxes.map(b=>b[1])).size,2);
            assert.deepEqual(boxes.slice(0,4).map(b=>b[0]),boxes.slice(4).map(b=>b[0]));
            assert(boxes.every(b=>Math.abs(b[2]-boxes[0][2])<=1));
          }
          assert.equal(await p.locator(':is(.td2-st-entry,.td2-st-card)[id^="event-"]').count(),name===season+'-calendar'?18:0);
        }
        if (name==='event-index' || name===season+'-calendar') {
          assert.deepEqual(await currentCards(p),['极光','优化涌动']);
          assert.equal(await p.locator('.td2-st-entrance,.td2-st-globals,.td2-st-shortlink:visible').count(),0);
          assert.equal(await p.locator('.td2-st-card:visible .td2-st-poster img').count(),2);
          assert.equal(await p.locator('.td2-st-card:visible .td2-st-card-kind').first().innerText(), '限时活动');
          assert(await p.locator('.td2-st-card:visible').evaluateAll(cards=>cards.every(c=>{
            const box=c.getBoundingClientRect();
            return Math.abs(box.width-box.height*.75)<1 && c.querySelector('.td2-st-remaining').textContent &&
              c.querySelector('a').title===c.querySelector('.td2-st-period').textContent;
          })));
        }
        if (name===season+'-pass') {
          assert.equal(await p.locator('.sd-tools,.sd-directory').count(),0);
          assert.equal(await p.locator('.sd-level:visible').count(),10);
          assert.equal(await p.locator('.sd-tiers a:visible').count(),10);
          const grid = await p.locator('.sd-pages').boundingBox(), ticks = await p.locator('.sd-tiers').boundingBox();
          const wide=await p.locator('.td2-season-topic').evaluate(n=>n.clientWidth>640);
          assert(wide ? ticks.width<=25 && ticks.x+ticks.width<=grid.x : ticks.y+ticks.height<=grid.y,
            name+' rail at '+width+'px');
        }
        if (name==='event-rotation' || name==='event-global') {
          const rotation=name==='event-rotation';
          assert.equal(await p.locator('.sd-tools,.sd-tiers,.sd-directory,.td2-st-rotations table').count(),0);
          const list=p.locator('.sd-rail'), active=list.locator('a[aria-current]');
          assert.equal(await list.locator('a:visible').count(),10);
          assert.equal(await active.getAttribute('href'),rotation?'#rotation-optimization-surge':'#global-ambush');
          assert.equal(await p.locator('.sd-rail .sd-icon img:visible').count(),10);
          const categories=p.locator('.sd-families a:visible');
          assert.deepEqual(await categories.allTextContents(),['全域事件10','经验值活动10','涌动10','过载4','远征1']);
          assert.deepEqual(await categories.evaluateAll(items=>items.map(a=>a.hash)),['#event-list','#xp','#surge','#overdrive','#kenly']);
          assert.equal(await p.locator('.td2-st-tabs:visible [aria-current]').innerText(),'活动图鉴');
          assert.equal(await p.locator('.td2-st-trail,.td2-st-briefing').count(),0);
          assert.equal(await p.locator('.sd-families a[aria-current]').getAttribute('href'),rotation?'#surge':'#event-list');
          const ended = p.locator('.sd-event-label small[data-phase="archived"]');
          assert.deepEqual(await ended.evaluateAll(nodes=>nodes.map(n=>n.closest('a').hash).sort()),
            rotation?['#rotation-countdown-surge','#rotation-proficiency-xp','#rotation-redline-overdrive']:['#global-corrosive-shell']);
          assert(await ended.evaluateAll(nodes=>nodes.every(n=>n.textContent==='已结束' &&
            getComputedStyle(n).color==='rgb(169, 171, 174)')));
          assert(await categories.evaluateAll(items=>items.every(a=>a.offsetTop===items[0].offsetTop && a.scrollWidth<=a.offsetWidth+1)));
          const mobile=await list.evaluate(el=>el.closest('.td2-season-topic').clientWidth<=800);
          if (mobile) {
            assert.equal(await p.locator('.sd-view:visible').count(),0);
            await active.click();
            assert.equal(await p.locator('.sd-rail:visible').count(),0);
          }
          assert.equal(await p.locator('.sd-section:visible').count(),1);
          if (rotation) {
            assert.equal(await p.locator('.td2-st-rotation:visible .td2-st-poster img:visible').count(),1);
            assert.deepEqual(await p.locator('[data-group=xp] .td2-st-rotation').evaluateAll(items=>
              items.slice(0,6).map(card=>card.id)),
              ['rotation-xp-x3','rotation-xp-x5','rotation-xp-x6','rotation-season-xp-x2','rotation-season-xp-x3','rotation-season-xp-x5']);
            assert.equal(await p.locator('[data-group=surge] .td2-st-rotation').count(),10);
            assert.deepEqual(await p.locator('.td2-st-rotation img:visible').evaluateAll(distortedImages),[]);
          }
          if (mobile) {
            await p.locator('.sd-book-controls').last().locator('button').last().click();
            assert.equal(await p.locator('.sd-section:visible').getAttribute('id'),rotation?'rotation-expertise-surge':'global-guardians');
            await p.locator('.sd-book-controls').first().locator('button').click();
            assert.equal(await p.locator('.sd-rail:visible').count(),1);
          }
        }
        if (name===polar) {
          assert(await p.locator('.td2-st-event .td2-st-when').evaluate(when=>{
            const timer=getComputedStyle(when.querySelector('.td2-st-remaining'));
            const date=getComputedStyle(when.querySelector('.td2-st-period'));
            return +timer.fontWeight>+date.fontWeight && timer.color!==date.color && parseFloat(getComputedStyle(when).columnGap)>=16;
          }));
          assert.equal(await p.locator('.td2-st-set .sd-level').count(),42);
          const heads=await p.locator('.sd-core .sd-step-head b').evaluateAll(labels=>labels.map(n=>n.getBoundingClientRect().top));
          const columns=await p.locator('.sd-core').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
          assert.equal(new Set(heads).size,4/columns);
          if (width>=1440) assert.equal(columns,4);
          const grid=await p.locator('.sd-community').boundingBox();
          const rewards=await p.locator('.sd-community .sd-level').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()));
          assert(Math.abs(rewards[2].right-grid.x-grid.width)<1 && rewards[2].y===rewards[0].y);

          assert.equal(await p.locator('#community + .td2-st-aside + .sd-pass .sd-level').count(),3);
          assert.deepEqual(await p.locator('.sd-core .sd-items').evaluateAll(items=>items.map(el=>getComputedStyle(el).borderLeftColor)),
            ['rgb(255, 99, 55)','rgb(255, 175, 16)','rgb(255, 99, 55)','rgb(60, 210, 210)']);
        }
        if ([1440,1920,390].includes(width)) await shot(p,name+'-'+width,width===1440);
      }
    }
    await p.setViewportSize({width:390,height:844});
    await navigate(p,season+'-calendar','polar-archive');
    const seven=await p.locator('.td2-st-tabs > span:visible').evaluateAll(nodes=>nodes.map(n=>[n.offsetLeft,n.offsetTop,n.offsetWidth]));
    assert.equal(seven.length,7);
    assert.equal(new Set(seven.map(b=>b[1])).size,2);
    assert.equal(new Set(seven.map(b=>b[0])).size,4);
    assert.deepEqual(seven.slice(0,3).map(b=>b[0]),seven.slice(4).map(b=>b[0]));
    assert(seven.every(b=>Math.abs(b[2]-seven[0][2])<=1));
    checks.push('Thirteen pages at 1440, 1920, 960, 684, 640, 390, 360 and 320 pixels, aligned 4+4 and 4+3 tabs, images and internal links');
  } finally { await context.close(); }
}


async function installClock(context) {
  const t = epoch('2026-11-25');
  await context.clock.install({time:new Date(t)});
  await context.clock.pauseAt(new Date(t + 1000));
}

async function carousel(browser) {
  const context = await open(browser);
  try {
    await installClock(context);
    const p = await context.newPage();
    const dots = p.locator('.td2-home-event-pick');
    const caption = p.locator(activeEvent+' .td2-home-news-caption');
    await navigate(p,'index');
    // The skin can keep a hidden card's link and its countdown visible after aria-hidden changes.
    await p.addStyleTag({content:'a { transition: all .75s; }'});
    const transitions = links => links.evaluateAll(nodes => nodes.map(a => getComputedStyle(a).transitionProperty));
    const headings = p.locator('.td2-home-news h2 a');
    assert.deepEqual(await transitions(headings),['none','none']);
    const community = await transitions(p.locator('.td2-home-recent a'));
    assert(community.length && community.every(property => property==='all'));
    const visibleCountdowns = () => p.locator('.td2-home-event-status .td2-home-event-time:visible')
      .evaluateAll(times => times.map(time => time.closest('.td2-home-story').ariaLabel));
    assert.equal(await dots.count(),2);
    assert.equal(await shown(p),'极光');
    await p.clock.runFor(11999);
    assert.equal(await shown(p),'极光');
    await p.clock.runFor(2);
    assert.equal(await shown(p),'优化涌动');
    await p.keyboard.press('q');
    assert.equal(await shown(p),'极光');
    const height = (await caption.boundingBox()).height;
    await p.locator(activeEvent+cardLink).hover();
    await p.locator(activeEvent).evaluate(el => Promise.all(
      el.getAnimations({subtree:true}).map(animation => animation.finished)));
    const expanded = await caption.boundingBox();
    assert(expanded.height>height && Math.abs(expanded.height-expanded.width/3)<1);
    assert.equal(await caption.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 106, 19)');
    await p.clock.runFor(13000);
    assert.equal(await shown(p),'极光');
    await p.mouse.move(0,0);
    for (const link of ['season-current', season, 'event-index', polar]) {
      await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(() => document.activeElement.getAttribute('href')), link + '.html');
      if (link==='season-current' || link==='event-index') {
        const focused = p.locator('.td2-home-news h2 a:focus-visible');
        assert.equal(await focused.evaluate(a=>getComputedStyle(a).textDecorationLine),'underline');
      }
    }
    assert(await p.locator(activeEvent+cardLink).evaluate(el=>el.matches(':focus-visible')));
    await p.clock.runFor(13000);
    assert.equal(await shown(p),'极光');
    await p.keyboard.press('e');
    assert.equal(await shown(p),'优化涌动');
    assert(await dots.nth(1).evaluate(el=>el.matches(':focus')));
    assert(await p.locator('.td2-home-story[aria-label="极光"]').evaluate(el=>el.inert));
    await p.keyboard.press('ArrowLeft');
    assert.equal(await shown(p),'极光');
    await dots.nth(1).click();
    assert.equal(await shown(p),'优化涌动');
    await p.locator('[aria-keyshortcuts="Q"]').click();
    assert.deepEqual(await visibleCountdowns(),['极光']);
    assert.equal(await shown(p),'极光');
    await p.locator('[aria-keyshortcuts="E"]').click();
    assert.deepEqual(await visibleCountdowns(),['优化涌动']);
    assert.equal(await shown(p),'优化涌动');
    checks.push('Q/E immediately show only the current countdown under the skin link transition');
    assert.equal(await p.evaluate(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'q'}));
      return document.querySelector('.td2-home-dissolve canvas').getAnimations()[0].effect.getTiming().duration;
    }),200);
    for (const heading of await headings.all()) {
      await heading.hover();
      assert.equal(await heading.evaluate(a=>getComputedStyle(a).textDecorationLine),'underline');
    }
    // Manual cards with only 来源 put the external link in the title instead of covering the card.
    await p.locator('.td2-home-story:not(.td2-home-event-off)').evaluateAll(cards => {
      for (const card of cards) {
        const title = card.querySelector('.td2-home-news-title');
        const link = card.querySelector('.td2-home-card-link > a');
        link.parentElement.replaceWith(card.querySelector('.td2-home-event-status'));
        link.className = 'external text';
        link.href = 'https://example.invalid/news';
        link.textContent = title.textContent;
        title.replaceChildren(link);
      }
    });
    const titles = p.locator('.td2-home-news-title a.external');
    assert.deepEqual(await transitions(titles),['none','none']);
    for (const [key,name] of [['E','优化涌动'],['Q','极光']]) {
      await p.locator('[aria-keyshortcuts="'+key+'"]').click();
      assert.deepEqual(await p.locator('.td2-home-news-title a:visible').allTextContents(),[name]);
    }
    checks.push('Instant news headings and manual external titles on Q/E, unchanged community links');
    await p.emulateMedia({reducedMotion:'reduce'});
    await navigate(p,'index');
    await p.mouse.move(0,0);
    await p.clock.runFor(14000);
    assert.equal(await shown(p),'极光');
    await p.keyboard.press('e');
    assert.equal(await shown(p),'优化涌动');
    assert.equal(await p.locator('.td2-home-dissolve').count(),0);
    assert.equal(await caption.evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    checks.push('12s auto-advance, hover expansion and pause, keyboard pause, dots, Q/E, 200ms dissolve, reduced motion');
  } finally { await context.close(); }
}

const boundaries = [
  ['2026-11-26',['突击','肯利学院远征'],['精通等阶经验值活动']],
  ['2026-12-17',['优化涌动'],['极光','优化涌动']],
  ['2026-12-21',['极光','优化涌动'],['极光','优化涌动']],
  ['2026-12-22',['极光','优化涌动'],['极光','x3 经验值活动']],
  ['2026-12-24',['极光','x3 经验值活动'],['极光','圣诞计划','x3 经验值活动']],
  ['2027-01-07',['极光','圣诞计划','原型涌动'],['原型涌动']],
  ['2027-03-16',['敬请关注！'],[]]
];

async function activeNames(p) {
  return p.locator('.td2-home-story:not(.td2-home-event-off)').evaluateAll(rows=>rows.map(el=>el.ariaLabel));
}
async function currentCards(p) {
  return p.locator('.td2-st-cards .td2-st-card:visible .td2-st-card-title').allTextContents();
}
async function resume(p, target, event='visibilitychange') {
  await p.evaluate(([instant,type])=>{
    const elapsed = performance.now();
    Date.now = () => instant + Math.floor(performance.now()-elapsed);
    (type==='pageshow' ? window : document).dispatchEvent(new Event(type));
  },[target,event]);
}

async function timeline(browser) {
  const context = await open(browser,{reducedMotion:'reduce'});
  try {
    await installClock(context);
    const [home,center,fixed,event,current,priorSeason,rotation,schedule] = await Promise.all(
      ['index','event-index',season,polar,'season-current','season-y8s3','event-rotation',season+'-calendar'].map(async key => {
        const page = await context.newPage();
        await navigate(page,key,'before');
        return page;
      }));
    const all = [home,center,fixed,event,current,priorSeason,rotation,schedule];
    const fold = center.locator('.sd-fold');
    assert.equal(await fold.getAttribute('aria-expanded'),'false');
    await fold.click();
    assert.equal(await fold.getAttribute('aria-expanded'),'true');
    for (const [day,prior,after] of boundaries) {
      const start = epoch(day);
      const isNewSeason = day==='2026-11-26';
      await Promise.all(all.map(p=>resume(p,start-1000,day==='2026-12-22'?'pageshow':'visibilitychange')));
      for (const offset of [-1,0,1]) {
        const label = day+' '+offset;
        if (offset!==-1) await context.clock.runFor(1000);
        const names = offset < 0 ? prior : after;
        const t = start+offset*1000;
        for (const p of all) assert.equal(await p.evaluate(()=>Date.now()),t,label);
        const ended = t >= epoch('2027-03-16');
        const active = isNewSeason && offset < 0 ? 'y8s3' : ended ? '' : 'y8s4';
        const fixedLabel = active==='y8s3' ? '即将开放' : ended ? '已归档' : '进行中';
        const eventLabel = t < epoch('2026-12-17') ? '即将开放' : t >= epoch('2027-01-07') ? '已归档' : '进行中';
        assert.deepEqual(await activeNames(home),names,label);
        assert.deepEqual(await currentCards(center),names,label);
        assert.deepEqual(await home.locator(activeSeason+' .td2-home-season-name').allTextContents(),
          ended ? [] : [active==='y8s3'?'Y8S3 · 红色地平线':'Y8S4 · 锋矛覆灭'],label);
        assert.equal(await home.locator(activeSeason+cardLink).count(), Number(!ended));
        for (const p of [current,center]) {
          assert.deepEqual(await p.locator('.td2-st-current:visible').evaluateAll(
            list=>list.map(el=>el.dataset.window)),ended?[]:[active],label);
        }
        const pastSeasons=current.locator('.td2-st-year .td2-st-era:visible');
        assert.equal(await priorSeason.locator('.td2-st-now:visible .td2-st-era a').count(), Number(active==='y8s4'),label);
        assert.equal(await priorSeason.locator('.td2-st-now h2:visible').count(), Number(active==='y8s4'),label);
        const inSeason=rotation.locator('.td2-st-rotation .td2-st-openings > [data-state="active"]:not(.td2-st-hidden) > .td2-st-run');
        const slots=await inSeason.evaluateAll(ns=>ns.map(n=>n.parentNode.dataset.window));
        assert.equal(await rotation.locator('.td2-st-rotation:visible').count(),1,label);
        assert.equal(slots.length,active==='y8s3'?14:active==='y8s4'?10:0,label);
        assert(slots.every(id=>id===active),label);
        assert.deepEqual((await inSeason.evaluateAll(
          rs=>rs.filter(r=>r.dataset.state==='active').map(r=>r.closest('.td2-st-rotation').id))).sort(),
          (await center.locator('.td2-st-card[data-category="rotation"]:visible a').evaluateAll(
            links=>links.map(a=>a.hash.slice(1)))).sort(),label);
        assert.equal(await pastSeasons.count(),ended?26:active==='y8s3'?24:25);
        assert.equal(await fixed.locator('.td2-st-latest [data-show]:visible').count(),Number(active!=='y8s3'),label);
        if(active!=='y8s3') assert.equal(await fixed.locator('.td2-st-latest [data-show]:visible').innerText(),
          ended?'最终版本':'最近更新',label);
        assert(await pastSeasons.evaluateAll(rows=>rows.every(el=>el.dataset.state==='archived')));
        assert.equal(await fixed.locator('.td2-st-hero .td2-st-status').textContent(),fixedLabel,label);
        assert.equal(await event.locator('.td2-st-event .td2-st-status').textContent(),eventLabel,label);
        assert.equal(await fixed.locator('.td2-st-promo:visible').count(),Number(eventLabel==='进行中'),label);
        assert.deepEqual(await currentCards(schedule),active==='y8s4'?names:[],label);
        assert.equal(await schedule.locator('#active:visible').count(),Number(active==='y8s4'),label);
        assert.equal(await schedule.locator('#calendar:visible').count(),Number(!ended),label);
        const calendar=center.locator('.td2-st-tabs:visible a[href$="-calendar.html"]');
        assert.equal(await calendar.count(), Number(!ended));
        if(!ended) assert.equal(await calendar.getAttribute('href'),'season-'+active+'-calendar.html');
        const history = await center.locator('.td2-st-list.td2-st-filter .td2-st-row:visible')
          .evaluateAll(rows=>rows.map(el=>[+el.dataset.end,el.dataset.window]));
        assert(history.every(([end],i)=>end*1000<=t && (!i || end<=history[i-1][0])));
        assert.equal(new Set(history.map(r=>r[1])).size,history.length);
        assert.equal(await center.locator('.td2-st-list.td2-st-filter a:visible[href="'+polar+'.html"]').count(),
          Number(t>=epoch('2027-01-07')),label);
        if (ended) {
          assert.equal(history.length,40);
          assert.equal(await home.locator('.td2-home-empty:visible').count(),2);
          assert.equal(await current.locator('.td2-st-empty:visible').count(),1);
        }
      }
    }
    // A selection made just before another event starts remains active through a rebuild.
    await navigate(home,'index');
    await resume(home,epoch('2026-12-24')-1000);
    const pick = home.locator('.td2-home-event-pick[aria-label="显示x3 经验值活动"]');
    await pick.click();
    await pick.focus();
    await home.clock.runFor(1000);
    assert.equal(await shown(home),'x3 经验值活动');
    assert(await pick.evaluate(el=>el.matches(':focus')));
    await resume(home,epoch('2027-01-07')-1000);
    await home.locator('.td2-home-event-pick').first().click();
    await home.locator(activeEvent+cardLink).focus();
    await home.clock.runFor(1000);
    assert.equal(await shown(home),'原型涌动');
    assert(await home.locator('.td2-home-events h2').evaluate(e=>e===document.activeElement));
    assert.equal(await home.locator('.td2-home-event-controls').count(),0);
    checks.push('Eight open pages across seven dates at T-1s, T, T+1s, pageshow, visibilitychange and focus retention');
  } finally { await context.close(); }
}

async function fallbacks(browser) {
  const context = await open(browser,{javaScriptEnabled:false,timezoneId:'America/New_York'});
  try {
    const p = await context.newPage();
    async function openCalendar(tab, scene) {
      await tab.click();
      // A click can commit navigation before the external, script-free style module has loaded.
      await p.waitForURL(url('season-y8s4-calendar', scene), {waitUntil:'load'});
      assert(await p.locator('link[href="TD2Topic.css"]').evaluate(link=>Boolean(link.sheet)));
    }
    for (const [scene,names,active,archived] of [
      ['active',['极光','优化涌动'],true,false],
      ['holiday',['极光','圣诞计划','x3 经验值活动'],true,false],
      ['polar-archive',['原型涌动'],true,true],
      ['season-archive',[],false,true]
    ]) {
      await navigate(p,'index',scene);
      assert.equal(await p.locator('.td2-home-event-controls').count(),0);
      assert.deepEqual(await p.locator('.td2-home-story:visible .td2-home-news-title').allTextContents(),names);
      assert.equal(await p.locator(activeSeason+cardLink+':visible').count(),Number(active));
      assert.equal(await p.locator(activeEvent+cardLink+':visible').count(),names.length);
      if (!archived) {
        await p.locator(activeEvent+cardLink).first().click();
        await p.waitForURL(url(polar,scene));
      }
      await navigate(p,'event-index',scene);
      assert.deepEqual(await currentCards(p),names);
      assert(await p.locator('.td2-st-card:visible > .td2-st-period').evaluateAll(ranges=>
        ranges.every(el=>getComputedStyle(el).clipPath==='none' && el.querySelectorAll('time').length===2)));
      if (active) {
        await openCalendar(p.locator('.td2-st-tabs:visible a[href$="-calendar.html"]'), scene);
        assert.deepEqual(await currentCards(p),names);
        assert.equal(await p.locator('.td2-st-full :is(.td2-st-entry,.td2-st-card):visible').count(),18);
      }
      await navigate(p,'season-current',scene);
      assert.equal(await p.locator('.td2-st-hero:visible').count(),Number(active));
      assert.equal(await p.locator('.td2-st-era:visible').count(),active?25:26);
      assert.equal(await p.locator('.td2-st-sheet:visible').count(),active?17:16);
      assert.equal(await p.locator('.td2-st-sheet button').count(),0);
      assert.equal(await p.locator('#launch + .td2-st-sheet .td2-st-log a:visible').count(),6);
      assert.equal(await p.locator('#y8s3 a').getAttribute('href'),'season-y8s3.html');
      if(active) {
        await navigate(p,'season-current',scene);
        await p.locator('.td2-st-hero .td2-st-season a').click();
      } else await p.locator('#y8s4 a').click();
      await p.waitForURL(url(season,scene));
      assert.equal(await p.locator('.td2-st-hero .td2-st-status').textContent(),active?'进行中':'已归档');
      assert.equal(await p.locator('.td2-st-row:visible').count(),0);
      assert.equal(await p.locator('.td2-st-promo:visible').count(), Number(!archived));
      await openCalendar(p.locator('.td2-st-tabs a[href$="-calendar.html"]'), scene);
      assert.equal(await p.locator(':is(.td2-st-entry,.td2-st-card):visible').count(),18);
      assert.deepEqual(await currentCards(p),names);
      assert.equal(await p.locator('#active:visible').count(),Number(active));
      await p.locator(':is(.td2-st-entry,.td2-st-card)[id] a[href="'+polar+'.html"]').click();
      await p.waitForURL(url(polar,scene));
      assert.equal(await p.locator('.td2-st-event .td2-st-status').textContent(),archived?'已归档':'进行中');
      assert.equal(await p.locator('.td2-st-period').innerText(),'2026.12.17 16:00 至 2027.01.07 16:00');
      assert.equal(await p.locator('.sd-core > .sd-level:visible').count(),4);
      assert.equal(await p.locator('.td2-st-keys > div:visible').count(),3);
      assert.equal(await p.locator('#community + .td2-st-aside + .sd-pass .sd-level:visible').count(),3);
      assert.equal(await p.locator('.td2-st-set .sd-level:visible').count(),42);
      assert.deepEqual(await p.locator('#milestones + div .sd-step-head b:visible').allTextContents(),
        [10,20,40,60,80,100,125,150,175,200].map(n=>n+' 把'));
      assert.equal(await p.locator('.td2-navbox').count(),0);
      assert.equal(await p.locator('.td2-st-tabs a[href="season-y8s4.html"]:visible').count(),1);
      if (scene==='active') await shot(p,'polar-without-js');
    }
  } finally { await context.close(); }

  const bare = await open(browser,{reducedMotion:'reduce'});
  try {
    const p = await bare.newPage();
    for (const key of ['index',...Object.keys(pages)]) {
      await navigate(p,key,'no-art');
      assert.equal(await p.locator('img').count(),0);
      assert.equal(await p.locator('.td2-st-cover:visible,.td2-st-poster:visible,.td2-st-item-art:visible,'+
        '.td2-home-news-art:visible,.td2-home-season-art:visible').count(),0);
      if (key==='event-index') {
        assert.equal(await p.locator('.td2-st-tabs:visible a[href="event-global.html"]').innerText(),'活动图鉴');
        assert.equal(await p.locator('.td2-st-globals,.td2-st-entrance').count(),0);
      }
      if (key==='index') {
        assert.equal(await shown(p),'极光');
        await linked(p,activeEvent,polar);
      }
      if (key===polar) {
        assert.equal(await p.locator('.td2-st-set .sd-level:visible').count(),42);
        await shot(p,'polar-without-assets');
      }
    }
    for (const [key,scene] of [['index','holiday'],['event-index','holiday'],[polar,'polar-archive'],
                               [season,'polar-archive'],[season,'season-archive'],['season-current','season-archive']]) {
      await navigate(p,key,scene);
      if (key==='index') assert.equal(await shown(p),'极光');
      await shot(p,scene+'-'+key,key==='index');
    }
    checks.push('Four Lua-only scenarios, timeline links and fallback time, thirteen text-only pages with no missing items');
  } finally { await bare.close(); }
}

async function readers(browser) {
  const west = await open(browser,{timezoneId:'Pacific/Honolulu'});
  try {
    const p = await west.newPage();
    await navigate(p,season+'-calendar','before');
    // Both December 1 openings fall on the last Monday of November in Honolulu.
    const day = p.locator('.td2-st-month').filter({has:p.locator('h3 b',{hasText:/^11$/})})
      .locator('.td2-st-day').filter({has:p.locator('.td2-st-date b',{hasText:/^30$/})});
    assert.equal(await day.locator('.td2-st-date span').innerText(),'周一');
    assert.equal(await day.locator('.td2-st-entry[data-date="2026.11.30"]:visible').count(),2);
    assert.deepEqual(await day.locator('.td2-st-until time:first-child:visible').allTextContents(),['22:00','22:00']);
    assert.equal(await p.locator('.td2-st-entry:visible').count(),18);
    await navigate(p,'season-y8s3');
    assert.equal(await p.locator('#y8s3 .td2-st-dates').innerText(),'2026.08.26 至 11.25');
    checks.push('Local start times, month and weekday grouping, and timeline dates west of UTC−08');
  } finally { await west.close(); }
  const context = await open(browser,{timezoneId:'America/New_York'});
  try {
    const p=await context.newPage();
    await navigate(p,polar);
    assert.equal(await p.locator('.td2-st-period').innerText(),'2026.12.17 03:00 至 2027.01.07 03:00');
    await navigate(p,season);
    assert.equal(await p.locator('.td2-st-hero .td2-st-when .td2-st-period').textContent(),
      '2026.11.26 03:00 至 2027.03.16 04:00');
    await navigate(p,'index');
    assert.equal(await p.locator(activeEvent+' time').getAttribute('title'),'12月17日 03:00 至 1月7日 03:00（UTC-5）');
    await p.addInitScript(()=>{
      window.Intl=undefined;
      document.addEventListener('DOMContentLoaded',()=>{
        const get=window.mw.config.get;
        const cfg={wgUserGroups:['*','sysop'],wgUserId:42};
        window.mw.config.get=k=>Object.hasOwn(cfg,k)?cfg[k]:get(k);
      },{once:true,capture:true});
    });
    for (const [key,title] of Object.entries({'season-current':'赛季/当前赛季','season-y8s3':'赛季/Y8S3 红色地平线',
      'event-global':'游戏资料/全域事件','event-rotation':'活动/轮换活动',
      'event-index':'游戏资料/活动','season-y8s4':'赛季/Y8S4 锋矛覆灭','event-y8s4-polar-light':'限时活动/Y8S4/极光',
      ...Object.fromEntries(Object.entries(details).map(([k,v])=>[season+'-'+k,'赛季/Y8S4 锋矛覆灭/'+v]))})) {
      await navigate(p,key);
      assert.equal(await p.locator('#firstHeading h1').innerText(),title);
      assert.equal(await p.title(),title+' · 全境封锁2');
      assert.equal(p.url(),url(key));
      assert.equal(await p.locator('.td2-st-zone').count(),0);
      assert.match(await p.locator('.td2-st-period').first().textContent(),/16:00 至 .*16:00$/);
      if(key==='season-current') assert.match(await p.locator('.td2-st-era:visible .td2-st-dates').first().innerText(),/2026\..+ 至 11\.26/);
      assert.equal(await p.locator('#td2-page-actions').count(),1);
    }
    checks.push('Sysop titles, New York summer/winter display and Beijing fallback when Intl is unavailable');
  } finally { await context.close(); }
}

async function lifecycle(browser) {
  const context = await open(browser);
  try {
    await installClock(context);
    const p=await context.newPage();
    await p.addInitScript(()=>{
      function count(target, event) {
        const add=target.addEventListener, remove=target.removeEventListener;
        const callbacks = new Set();
        target.addEventListener = function(type,fn,...rest) {
          if (type===event) {
            callbacks.add(fn);
            rest[0]?.signal?.addEventListener('abort',()=>callbacks.delete(fn),{once:true});
          }
          return add.call(this,type,fn,...rest);
        };
        target.removeEventListener = function(type,fn,...rest) {
          if (type===event) callbacks.delete(fn);
          return remove.call(this,type,fn,...rest);
        };
        return ()=>callbacks.size;
      }
      window.pageShowCount=count(window,'pageshow');
      window.hashCount=count(window,'hashchange');
      window.visibilityCount=count(document,'visibilitychange');
    });
    for (const [key,root] of [['index','.td2-home'],[polar,'.td2-season-topic']]) {
      await navigate(p,key);
      const counts=await p.evaluate(async selector=>{
        const article=document.querySelector(selector);
        const marker=document.createComment('mount');
        const values=[window.pageShowCount()];
        article.replaceWith(marker);
        await Promise.resolve();
        values.push(window.pageShowCount());
        marker.replaceWith(article);
        await Promise.resolve();
        for (let i=0;i<3;i++) document._td2BrandSetsRuntime.init(article);
        values.push(window.pageShowCount());
        return values;
      },root);
      assert.deepEqual(counts,[1,0,1]);
      if (key==='index') {
        const status=await p.evaluate(async ()=>{
          const baseline=window.visibilityCount();
          let tile=document.querySelector('[data-td2-server-status]');
          window.previousTiles=[];
          for (let i=0;i<8;i++) {
            const copy=tile.cloneNode(true);
            window.previousTiles.push(tile);
            tile.replaceWith(copy);
            tile=copy;
            await Promise.resolve();
            document._td2BrandSetsRuntime.init(document);
          }
          document.dispatchEvent(new Event('visibilitychange'));
          return [baseline,window.visibilityCount()];
        });
        assert(status[0]>0 && status[0]===status[1]);
        assert.equal(await p.locator('.td2-home-event-controls').count(),1);
        await p.keyboard.press('e');
        assert.equal(await shown(p),'优化涌动');
        await p.clock.runFor(12001);
        assert.equal(await shown(p),'极光');
        await p.clock.runFor(48000);
        assert.equal(await p.locator('[data-td2-server-status].td2-home-tile-potato').count(),1);
        assert(await p.evaluate(()=>window.previousTiles.every(tile=>!tile.classList.contains('td2-home-tile-potato'))));
      } else {
        await resume(p,epoch('2027-01-07')-1000);
        await p.clock.runFor(1000);
        assert.equal(await p.locator('.td2-st-event .td2-st-status').textContent(),'已归档');
      }
    }
    await navigate(p,'resources');
    const queries=await p.evaluate(async ()=>{
      const baseline=window.hashCount();
      let query=document.querySelector('.td2-query');
      for (let i=0;i<8;i++) {
        const next=document.createElement('div');
        next.className='td2-query';
        next.innerHTML='<div data-query-row id="one">one</div><div data-query-row id="two">two</div>';
        query.replaceWith(next);
        query=next;
        await Promise.resolve();
        document._td2BrandSetsRuntime.init(document);
      }
      return [baseline,window.hashCount(),query.querySelectorAll('.td2-query-controls').length];
    });
    assert.deepEqual(queries,[1,1,1]);
    const search=p.locator('.td2-query-search');
    await search.fill('one');
    await p.clock.runFor(32);
    assert(await p.locator('#two').isHidden());
    for (const hash of ['#%', '#%E0%A4%A', '#t%77o']) {
      await p.evaluate(hash=>new Promise(resolve=>{
        window.addEventListener('hashchange',()=>resolve(),{once:true});
        location.hash=hash;
      }),hash);
      assert.equal(await p.locator('#two').isVisible(),hash==='#t%77o');
    }
    assert.equal(await search.inputValue(),'');
    checks.push('Removal, remount and repeated Reader initialization leave one active schedule listener and one carousel');
    checks.push('Status timer and query cleanup across eight replacements, malformed fragments and filtered row deep links');
  } finally { await context.close(); }
}

(async () => {
  const browser = await launchChrome({chromiumSandbox:true, audioOutput:false});
  try {
    await seasonUpdates(browser);
    await calendarLayout(browser);
    await require('./season-details.cjs')(browser, {open,navigate,shot,url,checks,output,resume,installClock,epoch});
    await navigation(browser);
    await carousel(browser);
    await timeline(browser);
    await fallbacks(browser);
    await readers(browser);
    await lifecycle(browser);
    await layout(browser);
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify(checks,null,2)+'\n');
    console.log(checks.join('\n'));
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
