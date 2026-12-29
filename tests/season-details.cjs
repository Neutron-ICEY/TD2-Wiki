'use strict';
// Additional cases run through season-topic.browser.cjs using its local-only browser context.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fileURLToPath} = require('node:url');
const distortedImages = require('./season-images.cjs');
const slug = 'season-y8s4-';
const hunt = slug + 'manhunt', pass = slug + 'pass', journey = slug + 'journey', mods = slug + 'modifiers';

async function openPage(browser, open, options, test) {
  const context = await open(browser, options);
  try {
    const p = await context.newPage();
    await test(p, s => p.locator(s), context);
  } finally {
    await context.close();
  }
}

async function details(browser, {open,navigate,shot,url,checks,output,resume,installClock,epoch}) {
  // Production fetches optional gadgets after Reader starts. Hold both fetches so several
  // mount calls exercise the in-flight cache, then deliver the actual local scripts in reverse order.
  await openPage(browser, open, {}, async (p,q) => {
    const pageURL = url(hunt);
    const src = fs.readFileSync(fileURLToPath(pageURL),'utf8');
    const body = src.replace(/<script src="TD2(?:Season|Comms)\.js"><\/script>/g, '')
      .replace('<script src="reader.js">', '<script>(' + function () {
        window.loads = [];
        window.releases = [];
        const files = {'Gadget:TD2Season.js':'TD2Season.js', 'Gadget:TD2Comms.js':'TD2Comms.js'};
        const original = mw.util.getUrl;
        mw.util.getUrl = (title, args) => files[title] && args.action==='raw' && args.ctype==='text/javascript'
          ? files[title] : original(title, args);
        mw.loader = {
          using: () => Promise.resolve(),
          getScript: name => new Promise((resolve,reject) => {
            loads.push(name);
            releases.push(ok => {
              if (!ok) return reject(new Error('offline'));
              const script = document.createElement('script');
              script.onload = resolve;
              script.onerror = reject;
              script.src = name;
              document.head.append(script);
            });
          })
        };
      }.toString() + ')()</script><script src="reader.js">');
    assert(!body.includes('<script src="TD2'));
    await p.route(pageURL, r => r.fulfill({contentType:'text/html; charset=utf-8',body}));
    await p.goto(pageURL+'#scout-03');
    await p.waitForFunction(()=>window.loads?.length===2);
    const mount = () => p.evaluate(() => {
      for (let i=0;i<3;i++) document._td2BrandSetsRuntime.init(document);
      return window.loads;
    });
    const expected = ['TD2Season.js','TD2Comms.js'];
    assert.deepEqual(await mount(),expected);
    await p.evaluate(() => releases.splice(0).forEach(fn=>fn(false)));
    assert.equal(await q('.sd-clue:visible').count(),39);
    assert.equal(await q('audio[controls]:visible').count(),10);
    assert.equal(await q('.sd-turn:visible').count(),90);
    await mount();
    await p.waitForFunction(()=>window.loads.length===4);
    await p.evaluate(() => releases.pop()(true));
    await q('.td2-radio.is-ready').first().waitFor();
    await p.evaluate(() => releases.pop()(true));
    await p.waitForFunction(()=>document.querySelector('[data-sd-skip]'));
    assert.deepEqual(await mount(),[...expected,...expected]);
    assert.equal(await q('.sd-section:visible').getAttribute('id'),'scout-03');
    assert.equal(await q('.sd-play').count(),10);
    assert.equal(await q('.sd-jump').count(),90);
    checks.push('Delayed optional gadgets, failed first load, native fallback, reverse-order retry and deduplication');
  });

  await openPage(browser, open, {}, async (p,q) => {
    const rotations=url('event-rotation','holiday');
    const chosen=hash=>p.waitForFunction(id=>document.querySelector('.sd-rail a[aria-current]')?.hash===id,hash);
    const tab=async (i,hash)=>{
      await q('.sd-families a').nth(i).click();
      await chosen(hash);
      assert.equal(await q('#firstHeading h1').innerText(),'活动图鉴 · '+['全域事件','经验值活动','涌动','过载','远征'][i]);
      assert.equal(await p.title(),(i?'活动/轮换活动':'游戏资料/全域事件')+' · 全境封锁2');
    };
    const pick=async hash=>{
      await q('.sd-rail a[href="'+hash+'"]').click();
      await chosen(hash);
    };
    await p.goto(rotations+'#xp');
    await chosen('#rotation-xp-x3');
    await tab(2,'#rotation-prototype-surge');
    await pick('#rotation-gear-set-surge');
    await tab(1,'#rotation-xp-x3');
    await pick('#rotation-season-xp-x3');
    await tab(2,'#rotation-gear-set-surge');
    await tab(0,'#global-ambush');
    await pick('#global-corrosive-shell');
    const past=q('.td2-st-more a:visible');
    assert.equal(await past.textContent(),'查看往期奖励与挑战');
    assert.equal(await past.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    await tab(1,'#rotation-season-xp-x3');
    await tab(0,'#global-corrosive-shell');
    await past.click();
    await p.waitForURL(url('event-global-corrosive-shell','holiday'));
    await p.goto(rotations+'#rotation-optimization-surge');
    await chosen('#rotation-optimization-surge');
    await tab(3,'#rotation-tech-overdrive');
    await tab(2,'#rotation-optimization-surge');
    // A saved choice belongs to its own season. Previous seasons still use their own defaults.
    await p.goto(url('event-rotation','before')+'#xp');
    assert.notEqual(await q('.sd-rail a[aria-current]').getAttribute('href'),'#rotation-season-xp-x3');
    checks.push('Catalog opening priority, recent manual choices across categories and pages, archive routing and season isolation');
  });

  await openPage(browser, open, {reducedMotion:'reduce'}, async (p,q) => {
    // The two calendars paint the same live cards, including hover and native links.
    let reference;
    for (const key of ['event-index', slug+'calendar']) {
      await navigate(p,key);
      const cards=q('.td2-st-card:visible');
      const sample=await cards.evaluateAll(nodes=>nodes.map(n=>{
        const img=n.querySelector('.td2-st-poster img'), box=img.getBoundingClientRect();
        return [n.id, n.querySelector('a').href, img.src, box.width, box.height,
          n.querySelector('.td2-st-card-kind').textContent, n.querySelector('.td2-st-remaining').textContent];
      }));
      if (reference) assert.deepEqual(sample,reference);
      else reference=sample;
      const caption=cards.last().locator('.td2-st-caption');
      const idle=await caption.boundingBox();
      await cards.last().hover();
      await p.waitForFunction(h=>document.querySelector('.td2-st-card:hover .td2-st-caption')?.offsetHeight>h+5,idle.height);
      await p.mouse.move(0,0);
    }
    await q('.td2-st-card:visible').last().locator('a').press('Enter');
    await p.waitForURL(url('event-rotation')+'#rotation-optimization-surge');
    const selected=hash=>p.waitForFunction(id=>document.querySelector('.sd-families a[aria-current]')?.hash===id,hash);
    await selected('#surge');
    assert.equal(await q('#firstHeading h1').innerText(),'活动图鉴 · 涌动');
    assert.equal(await q('.sd-section:visible').getAttribute('id'),'rotation-optimization-surge');
    assert.equal(await q('.td2-st-yield li:visible').count(),21);
    assert.equal(await q('.sd-rail a[aria-current] .sd-event-hint').innerText(),'21 种');
    // A direct item fragment can scroll the document before the first category switch.
    const frame=selector=>q(selector).evaluate(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y:y+scrollY,width,height};
    });
    const posterBox=()=>frame('.td2-st-rotation:visible .td2-st-poster');
    const referencePoster=await posterBox();
    for (const id of ['#overdrive','#kenly','#xp','#surge']) {
      const link=q('.sd-families a[href="'+id+'"]');
      if (id==='#overdrive') await link.press('Enter');
      else await link.click();
      await selected(id);
      assert.equal(new URL(p.url()).hash,id);
      assert.equal(await q('#firstHeading h1').innerText(),'活动图鉴 · '+await q(id+' > h2').textContent());
      assert.equal(await q('.td2-st-rotation:visible').count(),1);
      assert.equal(await q('.sd-rail a:visible').count(),id==='#kenly'?1:id==='#overdrive'?4:10);
      assert.deepEqual(await posterBox(),referencePoster,id+' poster position and size');
      assert.deepEqual(await q('.td2-st-poster img:visible').evaluateAll(distortedImages),[]);
    }
    await q('.sd-families a[aria-current]').press('ArrowRight');
    await selected('#overdrive');
    await q('.sd-rail a:visible').first().press('ArrowDown');
    assert.equal(new URL(p.url()).hash,'#rotation-redline-overdrive');
    await p.goto(url('event-rotation')+'#rotation-vanguard-overdrive');
    await selected('#overdrive');
    await q('.sd-families a[href="#kenly"]').click();
    await selected('#kenly');
    await p.goBack();
    await selected('#overdrive');
    assert.equal(await q('.td2-st-rotation:visible').getAttribute('id'),'rotation-vanguard-overdrive');
    await p.emulateMedia({media:'print'});
    assert.equal(await q('.sd-families:visible,.sd-picker:visible').count(),0);
    assert.equal(await q('.td2-st-rotation:visible').count(),25);
    assert.equal(await q('.td2-st-yield li:visible').count(),58);
    assert.equal(await q('.sd-split').evaluate(node=>getComputedStyle(node).display),'block');
    assert.equal(await q('.td2-st-rotation').first().evaluate(node=>getComputedStyle(node).breakInside),'avoid');
    await p.emulateMedia({media:'screen'});
    await q('.sd-families a[href="#surge"]').click();
    await q('.sd-rail a[href="#rotation-optimization-surge"]').click();
    assert.equal(await q('.td2-st-rotation:visible').getAttribute('id'),'rotation-optimization-surge');
    const styles=()=>q('.sd-rail a[aria-current]').evaluate(el=>{
      const style=getComputedStyle(el);
      return [style.backgroundColor,style.color,style.height,style.padding,style.borderBottomWidth,
        getComputedStyle(el.parentElement.querySelector('img')).filter];
    });
    const rotation=await styles();
    assert.deepEqual(rotation.slice(0,2),['rgb(255, 106, 19)','rgb(0, 0, 0)']);
    assert.deepEqual(rotation.slice(-2),['0px','brightness(0)']);
    await q('.sd-families a').first().click();
    await p.waitForURL(url('event-global')+'#event-list');
    await selected('#event-list');
    assert.deepEqual(await styles(),rotation);
    const hero=await frame('.sd-section:visible .td2-st-event');
    assert.deepEqual([hero.x,hero.y],[referencePoster.x,referencePoster.y]);
    assert.equal(await q('.td2-st-more a').count(),4);
    assert.equal(await q('.td2-st-run[data-state=archived] .td2-st-more a').textContent(),'查看往期奖励与挑战');
    assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).scrollbarGutter),'stable');
    assert.equal(await q('#participation button').count(),0);
    const rules=q('.td2-st-common > div:visible');
    assert.equal(await rules.count(),4);
    assert(await rules.evaluateAll(items=>items.every(item=>{
      const style=getComputedStyle(item);
      return item.offsetTop===items[0].offsetTop && style.backgroundColor==='rgba(0, 0, 0, 0)' &&
        ['Top','Bottom','Left','Right'].every(side=>style['border'+side+'Width']==='0px');
    })));
    await p.goto(url('event-global')+'#participation');
    await q('#participation').waitFor({state:'visible'});
    assert.equal(await rules.count(),4);
    await q('.sd-families a').nth(1).click();
    await p.waitForURL(url('event-rotation')+'#xp');
    await selected('#xp');
    await q('.sd-families a').first().click();
    await selected('#event-list');
    const cta=q('.sd-section:visible .td2-st-more a');
    assert((await cta.boundingBox()).height>=38);
    assert.equal(await cta.textContent(),'奖励与每日挑战');
    await p.mouse.move(0,0);
    const color=()=>cta.evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(await color(),'rgb(255, 255, 255)');
    await cta.hover();
    assert.equal(await color(),'rgb(255, 106, 19)');
    await cta.click();
    await p.waitForURL(url('event-global-ambush'));
    await q('.td2-st-more a').click();
    await p.waitForURL(url('event-global')+'#global-ambush');
    await p.emulateMedia({media:'print'});
    assert.equal(await q('.sd-section:visible').count(),10);
    assert.equal(await q('.td2-st-common > div:visible').count(),4);
    await p.emulateMedia({media:'screen'});
    await navigate(p,'season-y8s3-calendar');
    assert.equal(await q('#active:visible,#calendar:visible,.td2-st-card:visible').count(),0);
    assert.equal(await q('.td2-st-entrance,.td2-st-globals,.td2-st-card:visible').count(),0);
    assert.equal(await q('.td2-st-tag:visible').evaluate(n=>getComputedStyle(n).textShadow),'none');
    await q('#history button').click();
    assert.equal(await q('.td2-st-history .td2-st-row:visible').count(),22);
    await p.setViewportSize({width:390,height:844});
    await navigate(p,'event-global');
    const tabBox=await frame('.sd-families');
    const listBox=await frame('.sd-rail a:visible >> nth=0');
    let mobilePoster;
    for (const [i,id] of ['#xp','#surge','#overdrive','#kenly'].entries()) {
      await q('.sd-families a').nth(i+1).click();
      await selected(id);
      assert.deepEqual(await frame('.sd-families'),tabBox);
      if (id==='#kenly') {
        assert.equal(await q('.sd-rail:visible,.sd-book-controls:visible').count(),0);
        assert.equal(await q('#rotation-kenly:visible').count(),1);
        assert.match(await q('.td2-st-last:visible').innerText(),/上次开放.*2026\.11\.17.*11\.26/);
        assert.doesNotMatch(await q('#rotation-kenly').textContent(),/现已登场/);
        const {x,width,height}=await posterBox();
        assert.deepEqual([x,width,height],[mobilePoster.x,mobilePoster.width,mobilePoster.height]);
        continue;
      }
      assert.deepEqual(await frame('.sd-rail a:visible >> nth=0'),listBox);
      const names=await q('.sd-rail a:visible .sd-event-label > span').allTextContents();
      const item=q('.sd-rail a:visible').nth(1);
      const href=await item.getAttribute('href');
      await item.click();
      const box=await posterBox();
      if (mobilePoster) assert.deepEqual(box,mobilePoster);
      mobilePoster=box;
      assert.deepEqual(await q('.sd-book-controls:last-child button:visible span').allTextContents(),[names[0],names[2]]);
      await q('.sd-book-controls').first().locator('button').click();
      assert.equal(await q('.sd-rail a[aria-current]').getAttribute('href'),href);
      assert(await item.evaluate(link=>document.activeElement===link));
    }
    await p.goto(url('event-rotation')+'#rotation-optimization-surge');
    const materials=q('.td2-st-yield li:visible');
    assert.equal(await materials.count(),21);
    assert.equal(await materials.evaluateAll(rows=>new Set(rows.map(el=>el.offsetLeft)).size),2);
    assert.equal(await q('.sd-book-controls:last-child button:visible span').textContent(),
      await q('.sd-rail a[href="#rotation-expertise-surge"] .sd-event-label > span').textContent());
    checks.push('Five category frames, fixed 3:4 posters, direct mobile expedition, named neighbors and two-column materials');
    checks.push('Shared calendar posters, hover, event deep links, shared rotation and global selector, mobile-ready fragments and reward CTA, print and archived calendar');
  });

  await openPage(browser, open, {reducedMotion:'reduce'}, async (p,q) => {
    await navigate(p, 'event-index');
    const fold = q('#history button'), rows = q('.td2-st-history .td2-st-row:visible');
    assert.equal(await fold.getAttribute('aria-expanded'), 'false');
    assert.equal(await rows.count(), 0);
    const bounds = await fold.boundingBox();
    assert(bounds.width > 1000);
    await fold.click({position:{x:bounds.width-65,y:bounds.height/2}});
    assert.equal(await rows.count(),26);
    await fold.press('Enter');
    assert.equal(await rows.count(),0);
    await p.emulateMedia({media:'print'});
    assert.equal(await rows.count(),26);
    await p.emulateMedia({media:'screen'});
    assert.equal(await rows.count(),0);
    await p.goto(url('event-index')+'#history');
    await rows.first().waitFor();
    await shot(p, 'events-open');
    await navigate(p,slug+'calendar');
    assert.deepEqual(await q('.td2-st-full h2').allTextContents(),['进行中','接下来','已结束']);
    assert.equal(await q('.td2-st-shortlink:visible').count(),0);
    await q('.td2-st-tabs a[href="event-global.html"]').click();
    await p.waitForURL(url('event-global'));
    await p.goBack();
    for (const target of ['global','rotation']) {
      await p.goto(url(slug+'calendar')+'#'+target);
      await q('#'+target+' a').click();
      await p.waitForURL(url('event-'+target));
      await p.goBack();
    }
    assert.equal(await fold.getAttribute('aria-expanded'),'false');
    assert.equal(await rows.count(),0);
    assert.equal(await q(':is(.td2-st-entry,.td2-st-card)[id]').count(),18);
    const past=q('.td2-st-history .td2-st-row[id]').first();
    const deepLink='#'+await past.getAttribute('id');
    await p.emulateMedia({media:'print'});
    assert.equal(await q('.td2-st-full').evaluate(el=>getComputedStyle(el).printColorAdjust),'exact');
    assert.equal(await q(':is(.td2-st-entry,.td2-st-card):visible').count(),18);
    await p.emulateMedia({media:'screen'});
    await p.goto(url(slug+'calendar')+deepLink);
    await past.waitFor();
    assert.equal(await fold.getAttribute('aria-expanded'),'true');
    await fold.click();
    assert.equal(await rows.count(),0);
    await navigate(p, 'season-y8s4');
    assert.equal(await q('.td2-st-cells a:visible, .td2-st-promo a:visible').count(),4);
    assert.equal(await q('.td2-st-hero p:not(.td2-st-updates p)').count(),0);
    assert.equal(await q('.td2-st-hero p').count(),3);
    assert.equal(await q('.td2-st-hero .td2-st-latest p').innerText(),'极光活动；中央公园更新');
    assert.equal(await q('.td2-st-hero .td2-st-new p').count(),2);
    await q('.td2-st-tabs a[href$="-modifiers.html"]').click();
    await p.waitForURL(url(mods));
    assert.equal(await q('.sd-mod[id]').count(),19);
    assert.equal(await q('b[data-levels]').count(),9);
    const panels=q('.sd-mod:has([data-levels])');
    assert.equal(await panels.count(),3);
    for(const panel of await panels.all()) {
      const parameters=panel.locator('[data-levels]');
      const buttons=panel.locator('.sd-tools button');
      const allValues=await parameters.allInnerTexts();
      for (let i=1;i<=5;i++) {
        const item=buttons.nth(i);
        await item.click();
        assert.equal(await item.getAttribute('aria-pressed'),'true');
        assert.deepEqual(await parameters.allInnerTexts(),allValues.map(v=>v.split(' / ')[i-1]));
      }
      await p.emulateMedia({media:'print'});
      await p.waitForFunction(()=>![...document.querySelectorAll('[data-levels]')].some(
        e=>e.textContent!==e.dataset.levels.split(' ').join(' / ')));
      assert.deepEqual(await parameters.allInnerTexts(), allValues);
      await p.emulateMedia({media:'screen'});
      await p.waitForFunction(el=>el.getAttribute('aria-pressed')==='true',await buttons.nth(5).elementHandle());
      await buttons.first().click();
    }
    const unlock=q('.sd-mod a');
    assert.equal(await unlock.count(),13);
    await unlock.first().click();
    await p.waitForURL(url(journey)+'#journey-03');
    assert.equal(await q('.sd-rail [aria-current]').innerText(),'III');
    assert.equal(await q('.sd-objective:visible').count(),8);
    assert.equal(await q('.sd-unlock a').count(),13);
    const link=q('#journey-03 .sd-unlock a').first();
    const hash=await link.evaluate(a=>a.hash);
    await link.click();
    await p.waitForURL(url(mods)+hash);
    assert(await q(hash).isVisible());
    await p.goBack();
    assert.equal(await q('.sd-rail [aria-current]').innerText(),'III');
    await q('.sd-rail a').last().press('Enter');
    assert.equal(await q('.sd-objective:visible').count(),6);
    assert.equal(await q('.sd-objective-detail:visible').count(),6);
    assert.equal(await q('.sd-objective-toggle:visible').count(),0);
    assert.equal(await q('.sd-grant a[href="gear-set-d1.html"]:visible').count(),6);
    await q('.sd-grant a:visible').first().click();
    await p.waitForURL(url('gear-set-d1'));
    assert.equal(await q('.td2-brand-name-zh:visible').first().innerText(),'战地将军');
    await p.goBack();
    await q('#journey-07 .sd-objective a').first().click();
    await p.waitForURL(url(journey)+'#journey-01');
    assert(await q('#journey-01').isVisible());
    await p.goBack();
    assert(await q('#journey-07').isVisible());
    checks.push('Full-row history control and print, five levels, modifier ⇄ journey links, VII gear set and back');
  });

  await openPage(browser, open, {}, async (p,q) => {
    await navigate(p,journey);
    const top=await Promise.all(['.sd-rail','.sd-stage:visible .sd-head','.sd-stage:visible .sd-side']
      .map(async s=>(await q(s).boundingBox()).y));
    assert(Math.max(...top)-Math.min(...top)<1);
    assert(await q('.sd-objective:visible').evaluateAll(rows=>rows.every(row=>{
      const n=row.querySelector('.sd-amount'), c=row.querySelector('.sd-objective-text');
      return n.getBoundingClientRect().x-row.getBoundingClientRect().x<=18 &&
        c.getBoundingClientRect().x-n.getBoundingClientRect().x<60;
    })));
    const taskRow=q('.sd-objective[data-selected]'), sidebar=q('.sd-stage:visible .sd-side');
    assert.equal(await q('.sd-objective :is(.sd-objective-detail,.sd-grant,.sd-objective-toggle,.sd-amount i)').count(),0);
    assert.equal(await q('.sd-objective-detail:visible').count(),1);
    assert.equal(await taskRow.locator('.sd-amount').innerText(),'2');
    assert(await q('.sd-objective:visible .sd-amount').evaluateAll(rows=>{
      const edges=rows.map(a=>a.getBoundingClientRect().right);
      return Math.max(...edges)-Math.min(...edges)<1 && rows.every(a=>getComputedStyle(a).fontVariantNumeric==='tabular-nums' &&
        getComputedStyle(a).textAlign==='right' && !a.textContent.startsWith('0'));
    }));
    await q('.sd-rail a').last().click();
    const rows=q('#journey-07 .sd-objective'), task=rows.first();
    assert.deepEqual(await sidebar.locator('h4').allTextContents(),['阶段奖励','目标奖励']);
    const grants=sidebar.locator('.sd-objective-detail .sd-grant:visible');
    assert.deepEqual(await grants.allTextContents(),['孤注一掷面罩','250赛季经验','150,000经验值']);
    assert.equal(await grants.locator('.sd-brand img').count(),1);
    const gear=new Set();
    for(const row of await rows.all()) {
      await row.locator('.sd-kind').click();
      assert.equal(await taskRow.getAttribute('id'),await row.getAttribute('id'));
      assert.equal(await sidebar.locator('.sd-objective-detail').getAttribute('id'),'detail-'+await row.getAttribute('id'));
      assert.deepEqual((await grants.allTextContents()).slice(1),['250赛季经验','150,000经验值']);
      gear.add(await grants.first().innerText());
      assert(await row.evaluate(el=>getComputedStyle(el).backgroundColor==='rgb(255, 106, 19)' &&
        [...el.querySelectorAll('.sd-amount,.sd-kind,.sd-condition,a')].every(x=>getComputedStyle(x).color==='rgb(0, 0, 0)') &&
        getComputedStyle(el.querySelector('.sd-kind .sd-icon')).filter==='brightness(0)'));
    }
    assert.equal(gear.size,6);
    await rows.last().locator('button').press('ArrowUp');
    assert.equal(await taskRow.getAttribute('id'),await rows.nth(4).getAttribute('id'));
    await rows.nth(4).locator('button').press('Space');
    assert.equal(await taskRow.count(),1);
    await q('.sd-rail a').first().click();
    await q('.sd-rail a').last().click();
    assert.equal(await taskRow.getAttribute('id'),await task.getAttribute('id'));
    const goalId=await rows.nth(2).getAttribute('id');
    await p.goto(url(journey)+'#'+goalId);
    await p.reload();
    assert.equal(await taskRow.getAttribute('id'),goalId);
    assert.equal(await sidebar.locator('.sd-objective-detail').getAttribute('id'),'detail-'+goalId);
    await task.locator('.sd-kind').click();
    assert.equal(await taskRow.getAttribute('id'),await task.getAttribute('id'));
    // Chromium can retain the original :target after pushState. A width alone does not mean an outline is drawn.
    assert.equal(await q('#'+goalId).evaluate(el=>getComputedStyle(el).outlineStyle),'none');
    await rows.nth(2).locator('.sd-kind').click();
    await grants.first().locator('a').click();
    await p.waitForURL(url('gear-set-d1'));
    await p.goBack();
    await grants.first().waitFor();
    assert.equal(await taskRow.getAttribute('id'),goalId);
    await p.setViewportSize({width:390,height:844});
    await q('.sd-rail a[href="#journey-04"]').click();
    const long=q('#journey-04 .sd-objective').filter({hasText:'扩散伤害'}), text=long.locator('.sd-condition');
    await p.mouse.move(0,0);
    await text.scrollIntoViewIfNeeded();
    await p.waitForFunction(()=>!!Array.from(document.querySelectorAll('#journey-04 .sd-condition'))
      .find(el=>el.textContent.includes('扩散伤害')&&el.getAnimations()[0]?.playState==='running'));
    assert.equal(new Set(await q('.sd-objective:not([data-selected]):visible').evaluateAll(rows=>rows.map(e=>e.offsetHeight))).size,1);
    assert(await text.evaluate(el=>{
      const animation=el.getAnimations()[0], frames=animation.effect.getKeyframes();
      return frames.length===5 && frames[2].transform.includes('translateY(-') &&
        frames[2].transform===frames[3].transform && frames[0].transform===frames[4].transform;
    }));
    await long.hover();
    assert.equal(await text.evaluate(t=>t.getAnimations()[0].playState),'paused');
    await p.mouse.move(0,0);
    assert.equal(await text.evaluate(t=>t.getAnimations()[0].playState),'running');
    await long.locator('.sd-select-goal').press('Enter');
    await long.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    assert.equal(await text.evaluate(t=>t.getAnimations().length),0);
    assert(await text.evaluate(t=>t.parentNode.clientHeight>=t.scrollHeight && getComputedStyle(t).userSelect!=='none'));
    assert.equal(await grants.count(),2);
    await long.locator('.sd-select-goal').press('Enter');
    assert.equal(await text.evaluate(t=>t.getAnimations().length),0);
    await q('#journey-04 .sd-objective:not([data-selected])').first().click();
    assert.equal(await text.evaluate(t=>t.getAnimations().length),1);
    await long.locator('.sd-select-goal').press('Enter');
    await p.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await q('.sd-objective-detail:visible').count(),8);
    assert.equal(await q('.sd-objective-toggle:visible').count(),0);
    await p.emulateMedia({reducedMotion:'no-preference',media:'print'});
    assert.equal(await q('.sd-condition').first().evaluate(el=>getComputedStyle(el).printColorAdjust),'exact');
    assert.equal(await q('.sd-objective-detail:visible').count(),54);
    await p.waitForFunction(()=>!document.querySelector('.sd-side .sd-objective-detail'));
    assert.equal(await q('.sd-goal > .sd-objective-detail:visible').count(),54);
    assert.equal(await q('.sd-objective-detail .sd-brand:visible').count(),6);
    assert(await q('.sd-condition').evaluateAll(nodes=>nodes.every(n=>n.parentNode.clientHeight>=n.scrollHeight &&
      getComputedStyle(n).transform==='none')));
    await p.emulateMedia({media:'screen'});
    // The print media change event can follow the first screen layout.
    await q('#journey-04 .sd-side .sd-objective-detail').waitFor({state:'visible'});
    assert.equal(await q('.sd-objective-detail:visible').count(),1);
    assert.equal(await q('.sd-side .sd-objective-detail').getAttribute('id'),'detail-'+await long.getAttribute('id'));
    checks.push('Journey alignment, selected target, linked rewards and raw counts, fragment return, vertical motion, hover, reduced motion and print');
  });

  await openPage(browser, open, {reducedMotion:'no-preference'}, async (p,q) => {
    await p.goto(url(pass)+'#level-032');
    await q('#level-032[data-highlight]').waitFor();
    const pages=q('.sd-pages');
    const turning=el=>el.getAnimations({subtree:true}).length;
    assert.equal(await pages.evaluate(turning),0);
    // 同一帧内多次换向，检查旧动画是否立即取消，不依赖浏览器帧率。
    const turns=await pages.evaluate(el=>{
      let last=[];
      return [4,2,8,1].map(index=>{
        document.querySelectorAll('.sd-tiers a')[index].click();
        const idle=last.every(a=>a.playState==='idle');
        last=el.getAnimations({subtree:true}).sort((a,b)=>a.effect.getTiming().delay-b.effect.getTiming().delay);
        const first=last[0].effect;
        return {idle,hash:location.hash,first:first.target.id,from:first.getKeyframes()[0].transform,
          timing:last.map(a=>{
            const {duration,delay,easing}=a.effect.getTiming();
            return [duration,delay,easing];
          })};
      });
    });
    for(const [i,level] of [41,21,81,11].entries()){
      const turn=turns[i], forward=i%2===0;
      assert(turn.idle);
      assert.equal(turn.hash,'#levels-0'+level);
      assert.equal(turn.first,'level-0'+(forward?level:level+9));
      assert.equal(turn.from,forward?'translateY(10px)':'translateY(-10px)');
      assert.deepEqual(turn.timing,Array.from({length:10},(_,j)=>[120,6*j,'ease-out']));
    }
    await pages.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
    assert.equal(await pages.evaluate(turning),0);
    const holdTurn=()=>pages.evaluate(el=>{
      document.querySelector('.sd-pager button:last-child').click();
      const effects=el.getAnimations({subtree:true});
      effects.forEach(a=>a.pause());
      return effects.length;
    });
    const settled=()=>p.waitForFunction(()=>!document.querySelector('.sd-pages').getAnimations({subtree:true}).length);
    assert.equal(await holdTurn(),10);
    await p.emulateMedia({reducedMotion:'reduce'});
    await settled();
    assert.equal(await holdTurn(),0);
    assert.equal(await q('.sd-pager span').innerText(),'页 04/10');
    await p.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await holdTurn(),10);
    await p.emulateMedia({media:'print'});
    await settled();
    assert.equal(await q('.sd-level:visible').count(),100);
    await p.emulateMedia({media:'screen'});
    assert.equal(await holdTurn(),10);
    await p.goto(url(pass)+'#level-032');
    await q('#level-032[data-highlight]').waitFor();
    assert.equal(await pages.evaluate(turning),0);
    checks.push('Directional pass turns, immediate reversals, reduced motion and print mid-turn, unanimated level fragments');
  });

  await openPage(browser, open, {}, async (p,q) => {
    await navigate(p,pass);
    assert.equal(await q('.sd-tools,.sd-directory').count(),0);
    const rail=q('.sd-tiers'), visible=q('.sd-level:visible'), deck=rail.locator('a');
    const counter=q('.sd-pager span'), buttons=q('.sd-pager button');
    assert.equal(await deck.count(),10);
    assert.equal(await counter.innerText(),'页 01/10');
    assert(await buttons.first().isDisabled());
    const wheel=(deltaY,extra={})=>q('.sd-pages').evaluate((el,opts)=>
      !el.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,...opts})), {deltaY,...extra});
    assert(!(await wheel(-100)));
    assert(!(await wheel(100,{ctrlKey:true})));
    assert(!(await wheel(100,{deltaX:120})));
    await p.keyboard.press('ArrowDown');
    assert.equal(await counter.innerText(),'页 02/10');
    await buttons.first().click();
    assert.equal(await counter.innerText(),'页 01/10');
    const more=q('#level-001 button.sd-plus');
    await more.press('Enter');
    assert.equal(await q('#level-001 .sd-all .sd-cell:visible').count(),3);
    await p.keyboard.press('Escape');
    assert.equal(await more.getAttribute('aria-expanded'),'false');
    assert(await more.evaluate(n=>n===document.activeElement));
    await more.click();
    await q('.sd-pages').hover();
    await p.mouse.wheel(0,100);
    await p.waitForFunction(()=>document.querySelector('.sd-pager span').textContent==='页 02/10');
    assert.equal(await q('[data-spread],[data-open]').count(),0);
    await deck.nth(1).press('ArrowUp');
    assert.equal(await counter.innerText(),'页 01/10');
    for (let i=0;i<10;i++) {
      await deck.nth(i).click();
      const first=String(i*10+1).padStart(3,'0');
      const grid=q('#levels-'+first+' .sd-level:visible');
      assert.equal(new URL(p.url()).hash, '#levels-'+first);
      assert.equal(await counter.innerText(),'页 '+String(i+1).padStart(2,'0')+'/10');
      assert.equal(await visible.count(),10);
      assert.equal(await grid.count(),10);
      assert.equal(await grid.first().getAttribute('id'),'level-'+first);
      assert.equal(await deck.nth(i).getAttribute('aria-current'),'page');
      assert.equal(await deck.nth(i).getAttribute('title'),(i*10+1)+'–'+(i*10+10)+' 级');
      const layout=await grid.evaluateAll(cards=>cards.map(c=>[c.offsetLeft,c.offsetTop]));
      assert.equal(new Set(layout.map(r=>r[0])).size,5);
      assert.equal(new Set(layout.map(r=>r[1])).size,2);
    }
    assert(await buttons.last().isDisabled());
    assert(!(await wheel(100)));
    await p.goBack();
    assert.equal(await counter.innerText(),'页 09/10');
    await deck.nth(8).press('ArrowDown');
    assert.equal(await counter.innerText(),'页 10/10');
    await p.emulateMedia({reducedMotion:'reduce'});
    await deck.nth(3).press('Enter');
    assert.equal(await counter.innerText(),'页 04/10');
    await deck.last().click();
    await p.emulateMedia({media:'print'});
    assert.equal(await visible.count(),100);
    assert.equal(await q('.sd-mark').first().evaluate(el=>getComputedStyle(el).printColorAdjust),'exact');
    assert.equal(await q('.sd-level[data-track="free"] .sd-band[data-band="free"]:visible').count(),40);
    assert.equal(await q('.sd-level[data-track="premium"]:visible').count(),60);
    assert.equal(await rail.isVisible(),false);
    assert.equal(await counter.isVisible(),false);
    await p.emulateMedia({media:'screen'});
    assert.equal(await visible.count(),10);
    await p.goto(url(pass)+'#level-032');
    await q('#level-032').waitFor();
    assert.equal(await counter.innerText(),'页 04/10');
    assert.equal(await q('#level-032').evaluate(n=>getComputedStyle(n).outlineStyle),'solid');
    await p.goBack();
    assert.equal(new URL(p.url()).hash,'#levels-091');
    await p.goForward();
    assert.equal(await q('#level-032:visible[data-highlight]').count(),1);
    await deck.nth(5).click();
    await deck.nth(3).click();
    assert.equal(await q('#level-032').evaluate(n=>getComputedStyle(n).outlineStyle),'none');
    const cases = {1:'奥古斯特',12:'黑幕',19:'强力磁铁',29:'前线观察员',32:'虹吸',52:'电流尖峰',59:'健壮',69:'奥古斯特',72:'热情'};
    for(const [level,name] of Object.entries(cases)) {
      const selector='#level-'+level.padStart(3,'0');
      await p.goto(url(pass)+selector);
      const item=q(selector+' a:visible');
      assert.equal(await item.innerText(),name);
      const link=await item.getAttribute('href');
      await item.click();
      await p.waitForURL(u=>u.href.endsWith(link));
      if(link.includes('#named-gear_')) {
        const target=q(':target');
        assert((await target.innerText()).includes(name), name);
        await target.waitFor();
      } else {
        assert.equal(await q('.td2-brand-name-zh:visible').first().innerText(),name);
      }
      if(link.includes('#')) {
        assert.equal(await q(':target:visible').count(),1);
        await p.waitForFunction(()=> {
          const r=document.querySelector(':target').getBoundingClientRect();
          return r.top>=0 && r.top<innerHeight;
        });
      }
    }
    checks.push('All ten 5×2 groups, 40 / 60 track labels, page ticks, wheel boundaries, keyboard, print, direct per-level anchors, nine placements of eight items');
  });

  await openPage(browser, open, {}, async (p,q) => {
    await navigate(p,hunt);
    const active=q('.sd-rail [aria-current] .sd-week');
    assert.equal(await active.innerText(),'高价值目标 1');
    assert.equal(await q('.sd-rail [data-future]').count(),9);
    assert.equal(await q('.sd-rail [data-hvt]').count(),3);
    const anchors = await q('.sd-task').evaluateAll(tasks=>tasks.map(node=>node.id));
    assert.equal(new Set(anchors).size,39);
    await p.goto(url(hunt)+'#'+anchors[35]);
    const future=q('#scout-12');
    await future.waitFor();
    assert.equal(await active.innerText(),'侦察 12');
    assert.equal(await q('#scout-12 .sd-release').innerText(),'尚未开放');
    assert.equal(await q('#scout-12 time').first().innerText(),'2027.02.09 16:00');
    assert.equal(await q('.sd-clue:visible').count(),3);
    assert.equal(await q('.sd-task .sd-answer strong:visible').count(),3);
    assert.equal(await q('.sd-deck:visible,audio:visible,.sd-line:visible').count(),0);
    await q('.sd-rail > button').click();
    assert.equal(await q('.sd-section:visible').count(),13);
    assert.equal(await q('.sd-clue:visible').count(),39);
    assert.equal(await q('.sd-task .sd-amount:visible').count(),39);
    await q('.sd-rail a').first().click();
    assert.equal(await q('.sd-section:visible').count(),1);
    await q('#scout-01 .sd-rewards a').click();
    assert.equal(await q(':target').getAttribute('class'),'td2-radio is-ready');
    await q('.sd-toggle:visible').click();
    assert.equal(await q('.sd-turn:visible').count(),9);
    assert.equal(await q('.sd-turn:visible .sd-said[lang="en"]').count(),9);
    await p.emulateMedia({media:'print'});
    assert.equal(await q('.sd-turn:visible').count(),90);
    assert.equal(await q('.sd-task:visible').count(),39);
    assert.equal(await q('.sd-tools:visible,.sd-deck:visible').count(),0);
    await p.emulateMedia({media:'screen'});
    await navigate(p,hunt,'season-archive');
    assert.equal(await active.innerText(),'侦察 1');
    assert.equal(await q('.td2-st-status').innerText(),'已归档');
    assert.equal(await q('#scout-01 .sd-release').textContent(),'开放时间');
    checks.push('Latest available scout, future clue and task deep links, open all, print, missing tracks and archive');
  });

  await openPage(browser, open, {javaScriptEnabled:false}, async (p,q) => {
    await navigate(p,'event-index');
    assert.equal(await q('.td2-st-history .td2-st-row:visible').count(),26);
    await navigate(p,slug+'calendar');
    assert.equal(await q('.td2-st-entrance,.td2-st-globals,.td2-st-shortlink:visible').count(),0);
    for(const id of ['rotation','global']) {
      await p.goto(url(slug+'calendar')+'#'+id);
      assert.equal(await q('.td2-st-shortlink a:visible').getAttribute('href'),'event-'+id+'.html');
    }
    await q('.td2-st-tabs a[href="event-global.html"]').click();
    await p.waitForURL(url('event-global'));
    assert.equal(await q('.td2-st-common > div:visible').count(),4);
    assert.equal(await q('#participation button').count(),0);
    await q('.sd-families a').nth(1).click();
    await p.waitForURL(url('event-rotation')+'#xp');
    assert.equal(await q('[id^="rotation-"]:visible').count(),25);
    assert.equal(await q('[data-group=xp] .td2-st-rotation:visible').count(),10);
    assert.deepEqual(await q('[data-group=xp] .td2-st-metrics b').allTextContents(),
      ['×3','×5','×6','×2','×3','×5','×3','×3','×3','×3']);
    assert.match(await q('#rotation-xp-x3').innerText(),/1,000 级[\s\S]*700,000[\s\S]*满额奖励/);
    assert.match(await q('#rotation-season-xp-x3').innerText(),/100 级[\s\S]*1,000/);
    assert.equal(await q('#rotation-proficiency-xp .td2-st-bonus').innerText(),'奇特贮藏箱');
    assert.equal(await q('.td2-st-bonus :is(b,small):empty').count(),0);
    const caches=q('.td2-st-bonus [data-grant="83ED36DA5E172BF1000353E05A97DA11"]');
    assert.equal(await caches.count(),11);
    assert(await caches.evaluateAll(items=>items.every(el=>{
      const img=el.querySelector('img'), box=el.querySelector('.sd-icon').getBoundingClientRect();
      const rect=img.getBoundingClientRect(), style=getComputedStyle(el);
      // The native 512×256 texture has opaque content at [124,380) × [36,220).
      const w=Math.min(rect.width,2*rect.height), h=w/2;
      const x=rect.left+(rect.width-w)/2, y=rect.top+(rect.height-h)/2;
      return img.src.includes('TD2-UI-ExoticCache-Icon.png') && el.dataset.quality==='Exotic' &&
        style.borderLeftWidth==='4px' && style.borderLeftColor==='rgb(255, 99, 55)' &&
        w/2>=56 && x+w*124/512>=box.left-1 && x+w*380/512<=box.right+1 &&
        y+h*36/256>=box.top-1 && y+h*220/256<=box.bottom+1;
    })));
    assert.equal(await q('[data-group=surge] .td2-st-yield li:visible').count(),58);
    assert.equal(await q('[data-group=overdrive] .td2-st-effect:visible').count(),20);
    assert.equal(await q('[data-group=overdrive] p:text("暗区与冲突战中不生效")').count(),4);
    assert.equal(await q('#rotation-kenly:visible').count(),1);
    assert.doesNotMatch(await q('.td2-st-rotations').innerText(),/—/);
    await q('.sd-families a[href="#overdrive"]').click();
    assert.equal(new URL(p.url()).hash,'#overdrive');
    await navigate(p,'event-global');
    assert.equal(await q('.sd-section:visible').count(),10);
    assert.equal(await q('.sd-event-label small[data-phase=archived]:visible').innerText(),'已结束');
    assert.equal(await q('.td2-st-more a:visible').count(),4);
    assert.equal(await q('.td2-st-last:visible + .td2-st-more a').count(),1);
    await navigate(p,'event-global','season-archive');
    assert.equal(await q('.sd-event-label small:not(:empty),.td2-st-run .td2-st-status:visible').count(),0);
    assert.deepEqual(await q('.td2-st-more a:visible').allTextContents(),Array(4).fill('查看往期奖励与挑战'));
    assert.equal(await q('.sd-section:visible').count(),10);
    await navigate(p,journey);
    const oldTask=await q('.sd-objective').nth(1).getAttribute('id');
    await p.goto(url(journey)+'#'+oldTask);
    assert.equal(await q('.sd-objective:target').evaluate(el=>getComputedStyle(el).outlineWidth),'2px');
    await navigate(p,pass);
    await q('.sd-tiers a').nth(7).click();
    assert.equal(new URL(p.url()).hash,'#levels-071');
    assert.equal(await q('#levels-071 .sd-level:visible').count(),10);
    for(const [page,selector,n] of [[pass,'.sd-level',100],[mods,'.sd-mod[id]',19],[journey,'.sd-objective',54],
                                    [journey,'.sd-objective-detail [data-xp="SeasonXP"]',54],[journey,'.sd-objective-detail .sd-brand',6],
                                    [hunt,'.sd-clue',39],[hunt,'audio[controls]',10],[hunt,'.sd-turn',90],[hunt,'.sd-line',184]]) {
      await navigate(p,page);
      assert.equal(await q(selector+':visible').count(),n);
      assert.equal(await q('.sd-tools,.sd-deck,.sd-toggle,.sd-pager,.sd-objective-toggle').count(),0);
      assert.equal(await q('.td2-st-tabs a:visible').count(),7);
    }
    await q('.sd-rail a').last().click();
    assert.equal(new URL(p.url()).hash,'#scout-13');
    assert.equal(await q('#scout-13 .sd-task:visible').count(),3);
    checks.push('No-script native controls, all grants and transcripts, links to every group and expanded history');
  });

  const timed = await open(browser,{reducedMotion:'reduce'});
  try {
    await installClock(timed);
    const p = await timed.newPage();
    await navigate(p,hunt,'before');
    const releases=await p.locator('.sd-section').evaluateAll(panels=>panels.map(x=>Number(x.dataset.release)*1000));
    const current=()=>p.locator('.sd-section:visible').getAttribute('id');
    const id=n=>'scout-'+String(n).padStart(2,'0');
    for(const [index,t] of releases.entries()) {
      await resume(p,t-1000);
      assert.equal(await current(),id(Math.max(1,index)));
      assert.equal(await p.locator('.sd-rail [data-future]').count(),13-index);
      await timed.clock.runFor(1000);
      assert.equal(await current(),id(index+1));
      assert.equal(await p.locator('.sd-rail [data-future]').count(),12-index);
      await timed.clock.runFor(1000);
      assert.equal(await current(),id(index+1));
    }
    await resume(p,releases[0],'pageshow');
    await p.locator('.sd-rail a').nth(1).click();
    await resume(p,epoch('2027-03-16')-1000);
    assert.equal(await current(),'scout-02');
    assert.equal(await p.locator('.td2-st-status').innerText(),'进行中');
    await timed.clock.runFor(1000);
    assert.equal(await current(),'scout-02');
    assert.equal(await p.locator('.td2-st-status').innerText(),'已归档');
    await navigate(p,slug+'calendar','before');
    const windows=await p.locator('.td2-st-full .td2-st-history .td2-st-row').evaluateAll(rows=>rows.map(r=>[+r.dataset.start,+r.dataset.end]));
    assert.equal(windows.length,18);
    for(const t of [...new Set(windows.flat())].sort((a,b)=>a-b)) {
      await resume(p,t*1000-1000);
      for(const now of [t-1,t,t+1]) {
        if(now>=t) await timed.clock.runFor(1000);
        assert.deepEqual(await p.locator('.td2-st-full .td2-st-history .td2-st-row').evaluateAll(rows=>rows.map(r=>r.dataset.state)),
          windows.map(([a,b])=>now<a?'upcoming':now<b?'active':'archived'));
        const entries=await p.locator('.td2-st-full :is(.td2-st-entry,.td2-st-card):not(.td2-st-hidden)').evaluateAll(rows=>
          rows.map(r=>[r.id,r.dataset.show,r.dataset.state,r.dataset.window]));
        assert.equal(new Set(entries.map(r=>r[0])).size,18);
        assert.equal(entries.length,18);
        const active=windows.filter(([start,end])=>start<=now && now<end);
        assert.equal(await p.locator('.td2-st-card:visible').count(),active.length);
        assert.equal(await p.locator('.td2-st-card:visible .td2-st-poster img:visible').count(),active.length);
        assert.deepEqual(await p.locator('.td2-st-card:visible img').evaluateAll(distortedImages),[]);
        assert(entries.every(([id,show,state,key])=>id==='event-'+key && show===state));
        const order=entries.map(r=>['active','upcoming','archived'].indexOf(r[1]));
        assert.deepEqual(order,order.slice().sort());
      }
    }
    checks.push('13 scout releases and 18 calendar intervals at T−1, T, T+1, late catch-up and explicit selection');
    for (const key of ['event-rotation','event-global']) {
      await navigate(p,key,'before');
      const windows=await p.locator('.td2-st-run').evaluateAll(runs=>runs.map(r=>({
        hash:'#'+r.closest('.sd-section').id,id:r.dataset.window,start:+r.dataset.start,end:+r.dataset.end,
        from:+r.parentNode.dataset.start,until:+r.parentNode.dataset.end
      })));
      assert.equal(windows.length,key==='event-rotation'?24:9);
      const times=[...new Set(windows.flatMap(r=>[r.start,r.end,r.from,r.until]))].sort((a,b)=>a-b);
      for (const t of times) {
        await resume(p,t*1000-1000);
        for (const now of [t-1,t,t+1]) {
          if(now>=t) await timed.clock.runFor(1000);
          const season=windows.filter(r=>r.from<=now && now<r.until).sort((a,b)=>a.start-b.start);
          const active=season.find(r=>r.start<=now && now<r.end), upcoming=season.find(r=>now<r.start);
          const expected=new Map();
          for(const run of season) if(run.end>now && !expected.has(run.hash)) {
            expected.set(run.hash,run.start<=now?'active':'upcoming');
          }
          for(const run of season) if(!expected.has(run.hash)) expected.set(run.hash,'archived');
          const marks=await p.locator('.sd-rail a').evaluateAll(links=>links.map(a=>{
            const stamp=a.querySelector('small[data-phase]');
            return [a.hash,stamp.dataset.phase,stamp.textContent];
          }));
          for (const [hash,phase,text] of marks) {
            assert.equal(phase,expected.get(hash)||'none',key+' '+hash+' at '+now);
            if(phase==='none') assert.equal(text,'');
            else if(phase==='active') assert.equal(text,'进行中');
            else if(phase==='archived') assert.equal(text,'已结束');
            else assert.match(text,/^即将推出 · \d\d\.\d\d$/);
          }
          const shown=await p.locator('.td2-st-openings > :not(.td2-st-hidden) > .td2-st-run').evaluateAll(nodes=>
            nodes.map(n=>[n.dataset.window,n.querySelector('.td2-st-status').textContent,
              n.querySelector('.td2-st-more a')?.textContent||'']).sort());
          const latest=new Map();
          for(const r of windows.filter(r=>r.end<=now).sort((a,b)=>a.end-b.end)) latest.set(r.hash,r);
          for(const r of season.filter(r=>r.end>now).reverse()) latest.set(r.hash,r);
          const projected=Array.from(latest.values(),r=>{
            const label=now<r.start?'即将推出':now<r.end?'进行中':'已结束';
            const linked=key==='event-global' && r.from>=epoch('2026-11-26')/1000;
            return [r.id,label,linked?(now<r.end?'奖励与每日挑战':'查看往期奖励与挑战'):''];
          });
          assert.deepEqual(shown,projected.sort(),key+' at '+now);
          const picked=active||upcoming;
          if(picked) assert.equal(await p.locator('.sd-rail a[aria-current]').getAttribute('href'),picked.hash);
        }
      }
      await resume(p,epoch('2026-12-22'));
      const pick=p.locator('.sd-rail a:visible').nth(1);
      const hash=await pick.getAttribute('href');
      await pick.evaluate(a=>a.click());
      await resume(p,epoch('2026-12-29'),'pageshow');
      assert.equal(await p.locator('.sd-rail a[aria-current]').getAttribute('href'),hash);
      assert.equal(await p.locator('.sd-event-label:has(small[data-phase=active]) > span').textContent(),
        key==='event-global'?'伏击':'科技过载');
    }
    checks.push('Both event books at all 33 opening windows and season edges, automatic and explicit selection');
    // Reuse the first global event with two additional, earlier windows in the same season.
    const openings=p.locator('#global-ambush .td2-st-openings');
    const mark=p.locator('.sd-rail a[href="#global-ambush"] small[data-phase]');
    await openings.evaluate((list,dates)=>{
      const template=list.firstElementChild;
      dates.forEach(([start,end],i)=>{
        const scope=template.cloneNode(true);
        Object.assign(scope.querySelector('.td2-st-run').dataset,{window:'repeat-'+i,start,end});
        list.insertBefore(scope,template);
      });
    },[['2026-12-01','2026-12-17'],['2026-12-21','2026-12-22']].map(pair=>pair.map(day=>epoch(day)/1000)));
    for (const [date,phase] of [['2026-12-21','active'],['2026-12-22','upcoming'],['2026-12-29','active'],
                                ['2027-01-05','archived'],['2027-03-16','none']]) {
      await resume(p,epoch(date));
      assert.equal(await mark.getAttribute('data-phase'),phase,date);
    }
  } finally { await timed.close(); }

  await openPage(browser, open, {}, async (p,q) => {
    const requests=[];
    p.on('request',r=>{if(r.url().endsWith('.ogg')) requests.push(r.url());});
    await p.goto(url(hunt)+'#scout-01');
    const radio = q('#scout-01 .td2-radio');
    assert.equal(await q('.sd-deck').count(),10);
    assert.equal(await q('.sd-turn').count(),90);
    assert.equal(await q('.sd-line').count(),184);
    assert.equal(await radio.locator('.sd-turn:visible').count(),0);
    await radio.locator('.sd-toggle').click();
    assert.equal(await q('.td2-radio audio:visible').count(),0);
    assert.equal(await q('.sd-console .td2-frame-corners').count(),10);
    await radio.locator('.sd-jump').nth(2).press('Enter');
    assert.equal(await radio.locator('.is-current .sd-jump').innerText(),'00:05');
    assert.equal(requests.length,0);
    await radio.locator('.sd-play').click();
    await p.waitForFunction(()=>document.querySelector('audio').currentTime > 5.5);
    assert.equal(await radio.getAttribute('data-state'),'playing');
    assert.equal(await radio.locator('.is-current .sd-jump').innerText(),'00:05');
    await radio.locator('.sd-play').click();
    await radio.locator('.sd-toggle').click();
    assert.equal(await radio.locator('.sd-turn:visible').count(),0);
    const spoken=await radio.locator('.sd-line.is-current').allTextContents();
    assert.equal(spoken.length,2);
    assert.deepEqual(await radio.locator('.sd-caption > div:last-child p[lang]:not(.sd-next)').allTextContents(),spoken);
    await radio.locator('.sd-toggle').click();
    const media=radio.locator('audio');
    assert.equal(await radio.locator('.sd-turn:visible').count(),9);
    await radio.locator('.sd-turn').nth(1).locator('.sd-line').first().click();
    const read=()=>media.evaluate(el=>el.currentTime);
    const start=Number(await radio.locator('.sd-turn').nth(1).locator('.sd-line').first().getAttribute('data-at'));
    assert(Math.abs((await read())-start)<.001);
    await radio.locator('.sd-seek').press('ArrowRight');
    assert(Math.abs((await read())-start-2)<.001);
    await radio.locator('.sd-seek').press('Home');
    assert.equal(await read(),0);
    await media.evaluate(el=>{el.currentTime=1.2;});
    await p.waitForFunction(()=>!document.querySelector('.sd-line.is-current'));
    await radio.locator('.sd-mute').click();
    assert(await media.evaluate(el=>el.muted));
    await radio.locator('.sd-volume').press('End');
    assert(await media.evaluate(el=>!el.muted&&el.volume===1));
    await radio.locator('.sd-jump').nth(2).click();
    await shot(p,'radio-selected');
    await radio.locator('.sd-play').click();
    await q('.sd-rail a').nth(1).click();
    assert(await media.evaluate(el=>el.paused));
    await q('#scout-02 .sd-play').click();
    await p.waitForFunction(()=>document.querySelector('#scout-02 audio').currentTime>.06);
    await media.evaluate(el=>el.play());
    assert(await q('#scout-02 audio').evaluate(el=>el.paused));
    await p.evaluate(()=>{for(let i=0;i<3;i++)document._td2BrandSetsRuntime.init(document);});
    assert.equal(await q('.sd-deck').count(),10);
    const mounted=await radio.evaluate(async el=>{
      const audio=el.querySelector('audio'), marker=document.createComment('temporary');
      el.replaceWith(marker);
      await new Promise(r=>setTimeout(r,25));
      const removed=[audio.paused,!!el.querySelector('.sd-deck')];
      marker.replaceWith(el);
      await new Promise(r=>setTimeout(r,25));
      return [...removed,el.querySelectorAll('.sd-deck').length];
    });
    assert.deepEqual(mounted,[true,false,1]);
    // Confirm every actual delivery responds to native seek and playback in Chromium.
    const decoded=[];
    const weeks=q('.sd-rail a');
    for(let i=0;i<10;i++) {
      await weeks.nth(i).click();
      const node=q('.td2-radio').nth(i);
      const toggle=node.locator('.sd-toggle');
      if(await toggle.getAttribute('aria-expanded')!=='true') await toggle.click();
      const first=node.locator('.sd-jump').first();
      await first.click();
      await node.locator('.sd-play').click();
      await p.waitForFunction(n=>{
        const a=document.querySelectorAll('audio')[n];
        return a.readyState>=2 && a.currentTime>.06 && !a.paused;
      },i);
      await node.locator('.sd-play').click();
      const report=await node.evaluate(el=>{
        const a=el.querySelector('audio');
        return {id:el.id,duration:a.duration,native:+el.dataset.duration,paused:a.paused,failed:!!a.error};
      });
      assert(report.paused && !report.failed && Math.abs(report.native-report.duration)<.002);
      decoded.push(report);
      await node.locator('.sd-jump').last().click();
      const last=Number(await node.locator('.sd-turn').last().locator('.sd-line').first().getAttribute('data-at'));
      assert(Math.abs(await node.locator('audio').evaluate(el=>el.currentTime)-last)<.001);
    }
    assert.equal(new Set(requests).size,10);
    fs.writeFileSync(path.join(output,'decoded.json'),JSON.stringify(decoded,null,2)+'\n');
    await weeks.first().click();
    await media.evaluate(el=>{el.currentTime=el.duration-.2;});
    await radio.locator('.sd-play').click();
    await p.waitForFunction(()=>document.querySelector('audio').ended);
    assert.equal(await radio.getAttribute('data-state'),'ended');
    assert.equal(await radio.locator('.is-current').count(),0);
    await radio.locator('.sd-toggle').click();
    // Raise a local media error without issuing an invalid URL or modifying a real file.
    await media.evaluate(el=>{
      const source=document.createElement('source');
      el.append(source);
      source.dispatchEvent(new Event('error'));
      source.remove();
    });
    assert.equal(await radio.getAttribute('data-state'),'error');
    assert(await media.isVisible());
    assert.equal(await radio.locator('.sd-turn:visible').count(),9);
    await radio.locator('.sd-jump').first().click();
    await radio.locator('.sd-play').click();
    await p.waitForFunction(()=>document.querySelector('.td2-radio').dataset.state==='playing');
    await media.evaluate(el=>el.pause());
    checks.push('10 English media decodes, unloaded seek, silence, keyboard, volume, compact captions, single playback, remount, end, fallback and retry');
  });
}
module.exports = details;
