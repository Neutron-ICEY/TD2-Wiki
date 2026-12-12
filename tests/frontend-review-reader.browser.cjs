'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const [previewArg, outputArg] = process.argv.slice(2);
assert(outputArg, 'Provide a directory inside dist for the report');
const preview = new URL(previewArg || 'http://127.0.0.1:8798/');
assert(preview.protocol === 'http:' && preview.hostname === '127.0.0.1');
const output = path.resolve(root,outputArg);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
assert(path.relative(path.join(root,'dist'),output).split(path.sep)[0] !== '..');

const samples = {
  'brand-providence': {kind:'family', tabs:8, panels:8},
  'gearset-hardwired': {kind:'family', tabs:6, panels:6},
  'gearset-striker': {kind:'family', tabs:6, panels:6},
  'exotic-coyote': {kind:'exotic', tabs:0},
  'exotic-investor': {kind:'exotic', tabs:0},
  'exotic-ninjabike': {kind:'exotic', tabs:0},
  'weapon-acs12': {kind:'weapon', tabs:4, panels:4, salvage:'split'},
  'weapon-oxpecker': {kind:'weapon', tabs:0, panels:1, salvage:'single'},
  'weapon-tac50': {kind:'weapon', tabs:0, panels:1, salvage:'none'},
  'skill-decoy': {kind:'skill', tabs:0, panels:1},
  'skill-drone': {kind:'skill', tabs:7, panels:7},
  'skill-shield': {kind:'skill', tabs:4, panels:4}
};
const articles = ['home','equipment-index','weapon-index','skill-index','threat','crafting-acquisition','guide',
  'prototype','paradox','resources','mechanic-templates','copyright'];
const viewports = {desktop:{width:1280,height:900},wiki:{width:970,height:900},mobile:{width:390,height:844}};
const panels = '[data-td2-inspector-detail],[data-td2-inspector] [data-panel]';
const articleUrl = (slug, fragment = '') => new URL('pages/a/' + slug + '.html' + fragment,preview).href;
const visibleCount = (page,sel) => page.locator(sel + ' >> visible=true').count();

async function previewRoute(route) {
  const request = route.request();
  if (new URL(request.url()).origin !== preview.origin) return route.abort();
  if (!['document','stylesheet','script'].includes(request.resourceType())) return route.continue();
  // Keep local fixture bytes stable when host software adds per-navigation scripts.
  const response = await route.fetch({maxRedirects:0});
  try {
    await route.fulfill({response,body:await response.body()});
  } finally {
    await response.dispose();
  }
}

async function layout(page, slug, facts, viewport) {
  const measurements = await page.evaluate(() => {
    const article = document.querySelector('.mw-parser-output');
    const root = article.querySelector('[data-td2-inspector]');
    const visible = node => node.getBoundingClientRect().width && !node.closest('[hidden]');
    const split = root?.querySelector('.a-salv-split');
    const single = root?.querySelector('.a-salv-single');
    const logo = root?.querySelector('.a-hero .td2-brand-logo');
    const graphic = logo?.querySelector('.td2-weapon-art-window') || logo?.querySelector('img');
    return {
      bodyWidth: Number(article.getBoundingClientRect().width.toFixed(2)),
      pageWidth: document.documentElement.scrollWidth,
      viewport: innerWidth,
      broken: [...article.querySelectorAll('img')].filter(img => img.complete && !img.naturalWidth && visible(img)).map(img => img.src),
      kind: root?.dataset.td2Inspector,
      heroImage: graphic && [graphic.getBoundingClientRect().width,graphic.getBoundingClientRect().height,logo.getBoundingClientRect().height],
      splitColumns: split && getComputedStyle(split).gridTemplateColumns.split(' ').length,
      singleWidth: single && single.getBoundingClientRect().width,
      unsettledMarkup: article.textContent.includes('__FORCETOC__')
    };
  });
  assert(measurements.pageWidth <= measurements.viewport, slug + ' page overflow');
  assert.deepEqual(measurements.broken, [], slug + ' image errors');
  assert(!measurements.unsettledMarkup, slug + ' MediaWiki magic word');
  if (slug === 'crafting-acquisition') {
    const article = page.locator('.mw-parser-output');
    assert.match(await article.innerText(), /装备获取[\s\S]*制作与图纸/);
    assert(await article.locator('table tr').count() > 1, 'material conversion table');
  }
  if (viewport === 'wiki') assert(Math.abs(measurements.bodyWidth - 912) < 1, slug + ' Wiki width');
  if (slug === 'weapon-acs12') {
    measurements.weaponLayout = await checkWeaponLayout(page);
  }
  if (['threat','prototype','resources'].includes(slug)) {
    const selector = slug === 'threat' ? '.td2-threat-vision' : '.td2-query';
    measurements.filterButtons = await checkFilterButtons(page,selector);
  }
  if (slug === 'guide') measurements.callouts = await checkCallouts(page);
  if (!facts) return measurements;
  assert.equal(measurements.kind,facts.kind,slug + ' formal output');
  if (measurements.heroImage) {
    const [w,h,boxHeight] = measurements.heroImage;
    assert(w > 0 && h > 0 && h <= boxHeight + 1,slug + ' fitted identity artwork');
  }
  const tabs = page.locator('[data-td2-inspector] [role=tab]:visible');
  assert.equal(await tabs.count(),facts.tabs,slug + ' visible model controls');
  assert.equal(await page.locator('#td2-page-actions').count(),1,slug + ' actions');
  assert.equal(await page.locator('#td2-page-actions .td2-inspector-mode').count(),1,slug + ' mode placement');
  if (facts.panels) {
    assert.equal(await page.locator(panels).count(),facts.panels,slug + ' retained panels');
    assert.equal(await page.locator(panels).evaluateAll(nodes=>nodes.filter(n=>!n.hidden).length),1,slug + ' selected panel');
  }
  if (facts.salvage === 'split') assert.equal(measurements.splitColumns,viewport === 'mobile'?1:3,slug + ' salvage grid');
  if (facts.salvage === 'single') {
    const target = viewport === 'mobile' ? measurements.bodyWidth : (measurements.bodyWidth - 20) / 2;
    assert(Math.abs(target - measurements.singleWidth) < 1,slug + ' salvage half width');
  }
  if (facts.salvage === 'none') assert.equal(await page.locator('.a-salv-single,.a-salv-split').count(),0);
  return measurements;
}

// Mock UI blocks: each tag's title row stays on its anchor's line in the label column without overlapping
// or spilling below the block,
// and containers narrower than 640px fall back to number badges with a visible legend.
async function checkCallouts(page) {
  const blocks = await page.evaluate(() => {
    const mid = r => r.top + r.height / 2;
    const shown = node => getComputedStyle(node).display !== 'none' && node.getBoundingClientRect().width > 1;
    const px = (node, name) => parseFloat(getComputedStyle(node).getPropertyValue(name)) || 0;
    const article = document.querySelector('.mw-parser-output').getBoundingClientRect();
    return [...document.querySelectorAll('.co')].map(co => {
      const body = co.querySelector('.co-body').getBoundingClientRect();
      const stage = co.querySelector('.co-stage').getBoundingClientRect(), shell = co.querySelector('.co-shell').getBoundingClientRect();
      const anchors = [...co.querySelectorAll('.co-a')], problems = [], tags = [];
      if (co.querySelectorAll('.co-legend > li').length !== anchors.length) problems.push('legend count');
      for (const anchor of anchors) {
        const n = anchor.dataset.n, pin = anchor.querySelector('.co-pin').getBoundingClientRect(), tag = anchor.querySelector('.co-tag');
        if (pin.right > shell.right + .5) problems.push(n + ' pin clipped');
        if (!shown(tag)) continue;
        const box = tag.getBoundingClientRect();
        if (Math.abs(mid(tag.querySelector('.co-tt').getBoundingClientRect()) - px(tag, '--co-dy') - mid(pin)) > 1) problems.push(n + ' off its line');
        if (box.bottom > body.bottom + .5) problems.push(n + ' below the block');
        if (Math.abs(box.left - (stage.left + shell.width + px(co, '--co-gap'))) > 1) problems.push(n + ' label column');
        if (box.right > article.right + .5) problems.push(n + ' outside the article');
        tags.push(box);
      }
      tags.sort((a, b) => a.top - b.top).forEach((box, i) => { if (i && tags[i - 1].bottom - box.top > .5) problems.push('labels overlap'); });
      const legend = co.querySelector('.co-legend').getBoundingClientRect().height > 2;
      return {label: co.getAttribute('aria-label'), style: co.dataset.style, width: co.getBoundingClientRect().width,
        mode: tags.length ? 'line' : legend ? 'legend' : 'none', problems, overflow: co.getBoundingClientRect().right - article.right};
    });
  });
  assert.equal(blocks.length, 5, 'guide mock UI blocks');
  for (const block of blocks) {
    assert.deepEqual(block.problems, [], block.label);
    assert(block.overflow <= .5, block.label + ' overflow');
    assert.equal(block.mode, block.width < 640 || block.style === 'key' ? 'legend' : 'line', block.label + ' mode');
  }
  return blocks;
}

async function checkFilterButtons(page, selector) {
  const rows = page.locator(selector + ' .buttons:visible');
  const styles = await rows.evaluateAll(groups=>groups.map(group=>({
    gap:getComputedStyle(group).gap,
    buttons:[...group.querySelectorAll('button:not([hidden])')].map(button=>{
      const style = getComputedStyle(button);
      const corners = getComputedStyle(button,'::after');
      return {selected:button.getAttribute('aria-pressed')==='true', color:style.color,
        background:style.backgroundColor, gradient:style.backgroundImage, cornerSize:corners.backgroundSize,
        cornerPaint:corners.backgroundImage, positioned:style.position, height:button.getBoundingClientRect().height};
    })
  })));
  assert(styles.length,selector + ' filter groups');
  for (const row of styles) {
    assert.equal(row.gap,'8px');
    for (const button of row.buttons) {
      assert.equal(button.positioned,'relative');
      assert.equal(button.cornerSize,Array(4).fill('4px 4px').join(', '));
      assert.equal(button.height >= 34,true);
      assert.equal(button.color,button.selected?'rgb(0, 0, 0)':'rgb(255, 255, 255)');
      if (button.selected) {
        assert.equal(button.background,'rgb(255, 106, 19)');
        assert.match(button.cornerPaint,/rgba\(0, 0, 0, 0\.5\)/);
      } else {
        assert.match(button.gradient,/^linear-gradient\(/);
        assert.match(button.cornerPaint,/rgba\(255, 255, 255, /);
      }
    }
  }
  assert(styles.some(row=>row.buttons.some(button=>button.selected)));
  assert(styles.some(row=>row.buttons.some(button=>!button.selected)));
  return styles;
}

async function checkWeaponLayout(page) {
  const unit = page.locator('.td2-weapon-unit:not([hidden])');
  const charts = unit.locator('.td2-weapon-charts');
  await charts.locator('.recoil-labels text[text-anchor="end"]').first().waitFor({state:'attached'});
  const body = await unit.boundingBox();
  const widths = {};
  for (const name of ['charts','control','range']) {
    const sections = await unit.locator('.td2-weapon-' + name + ':visible').evaluateAll(nodes=>nodes.map(node=>({
      width:node.getBoundingClientRect().width, maxWidth:getComputedStyle(node).maxWidth
    })));
    assert(sections.length, name + ' is visible');
    for (const section of sections) {
      assert.equal(section.maxWidth,'none');
      assert(Math.abs(section.width-body.width)<1, name + ' fills the inspector');
    }
    widths[name] = sections.map(section=>section.width);
  }
  const fit = await charts.locator('.modes button').evaluateAll(buttons=>buttons.map(button=>button.scrollWidth<=button.clientWidth+1));
  assert.deepEqual(fit,Array(5).fill(true));
  const ticks = await charts.locator('.recoil-stage > svg').evaluateAll(plots=>plots.map(plot=>{
    const field = plot.querySelector('svg');
    const x = Number(field.getAttribute('x')) - 8;
    const y = Number(field.getAttribute('y')) + Number(field.getAttribute('width')) + 20;
    const vertical = [...plot.querySelectorAll('text[text-anchor="end"]')];
    const horizontal = [...plot.querySelectorAll('text[text-anchor="middle"]')];
    return vertical.length > 0 && horizontal.length > 0 &&
      vertical.every(tick=>Math.abs(Number(tick.getAttribute('x'))-x)<0.1) &&
      horizontal.every(tick=>Math.abs(Number(tick.getAttribute('y'))-y)<0.1);
  }));
  assert.deepEqual(ticks,[true,true]);
  return {bodyWidth:body.width,widths,stanceButtons:fit.length,axisOffsets:true};
}

async function checkInteraction(page, report) {
  await page.goto(articleUrl('weapon-acs12','#' + encodeURIComponent('印花代理人')));
  const selected = page.locator('.g-tile[aria-selected=true]');
  assert.equal((await selected.innerText()).trim(),'印花代理人');
  assert.match(await page.locator('.td2-weapon-unit:not([hidden]) .td2-weapon-named-change').innerText(),/−16.67%.*40.05 \/ 48.06.*\+20%/);
  await selected.focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal((await selected.innerText()).trim(),'摇滚');
  assert(await selected.evaluate(node=>document.activeElement === node));
  assert.equal(await page.locator('.td2-weapon-unit:not([hidden]) .td2-weapon-named-change').count(),0,'talent-only bonus');
  await page.goBack();
  assert.equal((await selected.innerText()).trim(),'印花代理人');
  await page.goto(articleUrl('weapon-acs12'));
  const charts = page.locator('.td2-weapon-unit:not([hidden]) .td2-weapon-charts');
  if (await charts.count()) {
    assert.equal(await charts.locator('.td2-recoil-key i').count(),5);
    assert.match(await charts.locator('.recoil-component .td2-chart-readouts').innerText(),/垂直后座[\s\S]*水平后座/);
    await charts.locator('.modes button').last().click();
    assert.equal(await charts.locator('.modes button').last().getAttribute('aria-pressed'),'true');
  }
  const switcher = page.locator('#td2-page-actions .td2-inspector-mode');
  const track = switcher.locator('.td2-inspector-mode-track');
  const note = page.locator('#td2-mode-note');
  assert.equal(await switcher.getAttribute('aria-disabled'),'true');
  assert.equal(await note.textContent(),'PvE/PvP 数值相同');
  assert(await track.evaluate(node=>!node.disabled && node.getAttribute('aria-describedby')==='td2-mode-note'));
  assert.equal(await note.isVisible(),false);
  await track.hover();
  assert(await note.isVisible());
  await page.mouse.move(0,0);
  assert.equal(await note.isVisible(),false);
  await page.keyboard.press('Tab');
  await track.focus();
  assert(await note.isVisible());
  await page.keyboard.press('Enter');
  assert.equal(await switcher.getAttribute('data-mode'),'PvE');
  await page.keyboard.press('Escape');
  assert.equal(await note.isVisible(),false);
  await page.locator('.g-tile[role=tab]').filter({hasText:'摇滚'}).click();
  assert.equal(await switcher.getAttribute('aria-disabled'),'true','identical paired panels');
  // Introduce one differing value so both transitions are checked on the same weapon.
  const different = page.locator('.g-tile[role=tab]').filter({hasText:'左边'});
  const model = await different.getAttribute('aria-controls');
  await page.locator('#'+model+' .td2-brand-pvp').first().evaluate(panel=>panel.append('不同数值'));
  await different.click();
  assert.equal(await switcher.getAttribute('aria-disabled'),'false');
  await track.click();
  assert.equal(await switcher.getAttribute('data-mode'),'PvP');
  await page.locator('.g-tile[role=tab]').filter({hasText:'摇滚'}).click();
  assert.equal(await switcher.getAttribute('aria-disabled'),'true');
  await page.goto(articleUrl('weapon-acs12'));
  const material = page.locator('.td2-weapon-unit:not([hidden]) .a-salv-split .td2-material-name a').first();
  const materialUrl = new URL(await material.getAttribute('href'),page.url());
  assert.equal(materialUrl.pathname,'/pages/a/resources.html');
  await page.goto(materialUrl.href);
  assert.equal(await page.evaluate(() => !!document.getElementById(decodeURIComponent(location.hash.slice(1)))),true);

  await page.goto(articleUrl('brand-providence','#gear-backpack'));
  assert.equal((await page.locator('.g-tile[aria-selected=true]').innerText()).trim(),'背包');
  await selected.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal((await selected.innerText()).trim(),'胸甲');
  assert(await selected.evaluate(node=>document.activeElement === node));
  await page.keyboard.press('ArrowLeft');
  assert.equal((await selected.innerText()).trim(),'背包');
  const toggle = page.locator('#td2-page-actions .td2-inspector-mode-track');
  await toggle.click();
  assert.equal(await toggle.locator('..').getAttribute('data-mode'),'PvP');
  assert.equal(await page.locator('.td2-brand-pve:visible').count(),0);
  await toggle.click();
  assert.equal(await toggle.locator('..').getAttribute('data-mode'),'PvE');
  const collapsible = page.locator('.td2-brand h2 button[aria-expanded]').first();
  if (await collapsible.count()) {
    const initial = await collapsible.getAttribute('aria-expanded');
    await collapsible.click();
    assert.notEqual(await collapsible.getAttribute('aria-expanded'),initial);
    await collapsible.click();
  }
  await page.goto(articleUrl('skill-drone','#'+encodeURIComponent('守卫')));
  assert.equal(await page.locator('.td2-skill-variant:not([hidden])').getAttribute('id'),'守卫');
  await page.locator('.td2-skill-tab [role=tab][aria-selected=true]').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('.td2-skill-variant:not([hidden])').getAttribute('id'),'轰击');
  await page.emulateMedia({media:'print'});
  for (const slug of ['weapon-acs12','brand-providence','skill-drone']) {
    await page.goto(articleUrl(slug));
    assert.equal(await page.locator(panels).evaluateAll(nodes=>nodes.filter(node=>
      node.getBoundingClientRect().height > 0 && getComputedStyle(node).contentVisibility !== 'hidden').length),
    samples[slug].panels,slug + ' print expands variants');
  }
  await page.emulateMedia({media:'screen'});
  report.interactions = {directLinks:true,backNavigation:true,keyboard:true,mode:true,collapse:true,print:true,chartReadouts:true,modeNoteMouseAndKeyboard:true,modeNoteModelChanges:true};
}

(async () => {
  await fs.mkdir(output,{recursive:true});
  const browser = await chromium.launch({channel:'msedge'});
  const report = {startedAt:new Date().toISOString(),browser:browser.version(),
    testSha256:sha256(await fs.readFile(__filename)),inputs:{},screens:{},checks:[]};
  try {
    for (const [name,viewport] of Object.entries(viewports)) {
      const page = await browser.newPage({viewport,isMobile:name==='mobile',hasTouch:name==='mobile',reducedMotion:'reduce'});
      for (const file of ['reader.js','reader.css','common.css','skin.css','preview-collapsible.js']) {
        const response = await page.request.get(new URL('pages/a/'+file,preview).href,{maxRedirects:0});
        assert(response.ok(),file);
        const digest = sha256(await response.body());
        if (report.inputs[file]) assert.equal(digest,report.inputs[file],file+' input changed');
        report.inputs[file] = digest;
      }
      await page.route('**/*',previewRoute);
      const errors = [];
      page.on('pageerror',error=>errors.push(error.message));
      report.screens[name] = {};
      for (const slug of [...Object.keys(samples),...articles]) {
        const response = await page.goto(articleUrl(slug),{waitUntil:'load'});
        assert(response.ok(),slug);
        const digest = sha256(await response.body());
        if (report.inputs[slug+'.html']) assert.equal(digest,report.inputs[slug+'.html'],slug+' input changed');
        report.inputs[slug+'.html'] = digest;
        report.screens[name][slug] = await layout(page,slug,samples[slug],name);
        assert.deepEqual(errors,[],slug + ' page errors');
        const png = await page.screenshot({path:path.join(output,slug+'-'+name+'.png'),animations:'disabled'});
        report.screens[name][slug].screenshotSha256 = sha256(png);
      }
      if (name === 'wiki') {
        await checkInteraction(page,report);
        assert.deepEqual(errors,[]);
      }
      if (name === 'mobile') {
        await page.goto(articleUrl('weapon-acs12'));
        const track = page.locator('#td2-page-actions .td2-inspector-mode-track');
        const note = page.locator('#td2-mode-note');
        await track.scrollIntoViewIfNeeded();
        const box = await track.boundingBox();
        await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
        assert(await note.isVisible(),'touch reveals the equal-mode note');
        assert.equal(await track.locator('..').getAttribute('data-mode'),'PvE');
        await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
        assert.equal(await note.isVisible(),false);
        report.interactions.modeNoteTouch = true;
        await page.setViewportSize({width:375,height:812});
        await page.goto(articleUrl('guide'),{waitUntil:'load'});
        report.screens.narrow = {guide:await layout(page,'guide',undefined,'narrow')};
        assert(report.screens.narrow.guide.callouts.every(block => block.mode === 'legend'));
        await page.screenshot({path:path.join(output,'guide-narrow.png'),fullPage:true,animations:'disabled'});
      }
      await page.close();
    }
    const passive = await browser.newPage({javaScriptEnabled:false,viewport:viewports.wiki});
    await passive.route('**/*',previewRoute);
    for (const slug of ['weapon-acs12','brand-providence','gearset-striker','skill-drone']) {
      await passive.goto(articleUrl(slug));
      const targets = slug==='skill-drone'?'.td2-skill-variant':slug==='weapon-acs12'?'.td2-weapon-unit':
        '.td2-equipment-grid:first-of-type .td2-equipment-card, .td2-named-grid .td2-equipment-card';
      if (slug==='brand-providence') {
        assert.equal(await visibleCount(passive,'div.td2-equipment-card'),12);
        assert.equal(await visibleCount(passive,'.td2-equipment-card[id^=gear-], .td2-named-grid > *'),8);
      } else if (slug==='gearset-striker') {
        assert.equal(await passive.locator('.td2-equipment-grid').first().locator('.td2-equipment-card:visible').count(),6);
      } else assert.equal(await visibleCount(passive,targets),samples[slug].panels);
      report.checks.push({slug,noscript:true});
    }
  } catch (error) {
    report.failure = String(error.stack || error);
    throw error;
  } finally {
    await browser.close();
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  }
  console.log(`${Object.keys(samples).length} Reader samples and ${articles.length} article samples tested at three widths.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
