'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');
const path = require('node:path');
const {launchChrome} = require('../tools/chrome.cjs');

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
const articles = ['home','equipment-index','weapon-index','skill-index','threat','crafting-acquisition','guide','threat-guide',
  'prototype','paradox','suppression','resources','mechanic-templates','copyright'];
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

async function checkEventDots(page) {
  await page.goto(articleUrl('home'));
  const periods = await page.locator('.td2-home-events .td2-home-story').evaluateAll(cards =>
    cards.map(c=>[Number(c.dataset.start),Number(c.dataset.end)]));
  const picks = page.locator('.td2-home-event-pick');
  const checks = [];
  for (const count of [2,3,4]) {
    const when = periods.map(([start])=>start).find(t=>periods.filter(([a,b])=>a<=t && t<b).length===count);
    assert(when, 'calendar overlap for '+count+' events');
    await page.clock.setFixedTime(new Date((when+1)*1000));
    await page.reload();
    assert.equal(await picks.count(),count);
    for (const [width,zoom] of [[1440,1],[768,1.25],[390,1.5],[320,1],[320,2]]) {
      await page.setViewportSize({width,height:850});
      await page.evaluate(z=>{document.documentElement.style.zoom=String(z);},zoom);
      let positions;
      const check = async index => {
        const metrics = await picks.evaluateAll(buttons=>{
          const dots = buttons[0].parentElement, bar = dots.parentElement;
          const rects = buttons.map(b=>b.getBoundingClientRect());
          return {
            active:buttons.findIndex(b=>b.matches('[aria-pressed="true"]')),
            positions:rects.map(r=>[r.x,r.y]),
            size:buttons.map(b=>[getComputedStyle(b).width,getComputedStyle(b,'::after').width,getComputedStyle(b,'::after').height]),
            wrap:getComputedStyle(dots).flexWrap, gap:getComputedStyle(dots).columnGap,
            fits:[dots,bar].every(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight),
            shown:[...document.querySelectorAll('.td2-home-story:not(.td2-home-event-off)')]
              .flatMap((el,i)=>el.getAttribute('aria-hidden')==='false'?[i]:[])
          };
        });
        assert.equal(metrics.active,index);
        assert.deepEqual(metrics.shown,[index]);
        assert.equal(metrics.wrap,'nowrap');
        assert.equal(metrics.gap,'3px');
        assert(metrics.fits);
        assert.deepEqual(metrics.size,Array.from({length:count},(_,i)=>i===index?['8px','8px','8px']:['8px','6px','6px']));
        assert(metrics.positions.every(([,y])=>y===metrics.positions[0][1]));
        positions ??= metrics.positions;
        assert.deepEqual(metrics.positions,positions);
      };
      for (let i=0;i<count;i++) {
        await picks.nth(i).click();
        await check(i);
      }
      await page.keyboard.press('e');
      await check(0);
      await page.keyboard.press('q');
      await check(count-1);
      checks.push({count,width,zoom});
    }
  }
  return checks;
}

async function checkArticleHeadings(page, slug) {
  const metrics = await page.evaluate(() => {
    const roots = ':is(.mw-parser-output,.td2-article,#td2-threat-content)';
    const headings = [...document.querySelectorAll(roots+' > h2')].filter(h => h.offsetWidth);
    const line = element => {
      const css = getComputedStyle(element,'::after');
      return [css.content,css.width,css.height,css.left,css.right,css.backgroundSize,css.pointerEvents];
    };
    return headings.map(h => {
      const title = h.textContent, legacy = line(h), before = h.getBoundingClientRect();
      const wrapper = document.createElement('div'), edit = document.createElement('span');
      wrapper.className = 'mw-heading mw-heading2';
      wrapper.style.cssText = 'display:flex;align-items:baseline';
      edit.className = 'mw-editsection';
      edit.style.cssText = 'margin-left:13px;font-size:13px;line-height:1';
      edit.innerHTML = '<a href="#test-edit">编辑</a>';
      h.before(wrapper);
      wrapper.append(h,edit);
      const box = wrapper.getBoundingClientRect(), button = edit.getBoundingClientRect(), heading = h.getBoundingClientRect();
      const bottom = parseFloat(getComputedStyle(wrapper,'::after').bottom);
      // Reserving space for the edit link may wrap the heading on a narrow screen.
      const result = {title, legacy, current:line(wrapper), width:box.width,
        sameWidth:Math.abs(box.width-before.width)<.1,
        sameY:Math.abs(heading.top-before.top)<.1 && Math.abs(box.bottom-bottom-heading.bottom)<.1 &&
          Math.abs(bottom-parseFloat(getComputedStyle(h).marginBottom))<.1,
        inner:getComputedStyle(h,'::after').content,
        edit:button.width>0 && button.right<=box.right+.1 && button.left>=heading.right && button.bottom<=heading.bottom};
      wrapper.replaceWith(h);
      return result;
    });
  });
  assert(metrics.length,slug+' headings');
  for (const row of metrics) {
    const name = slug+' '+row.title;
    assert.deepEqual(row.current,row.legacy,name+' wrapper and legacy divider');
    assert(row.sameWidth && row.sameY && row.edit,name+' width, spacing or edit link');
    assert.equal(row.inner,'none',name+' duplicate divider');
    const [content,width,height,left,right,background,pointer] = row.current;
    assert.deepEqual([content,height,left,right,pointer],['""','4px','-1.5px','-1.5px','none'],name);
    assert(Math.abs(parseFloat(width)-row.width-3)<.1 && background.startsWith('4px 4px, 4px 4px'),name+' endpoints');
  }
  return metrics.length;
}

async function checkPartialPrototypeTable(page) {
  const url = articleUrl('prototype','?early-reader');
  const response = await page.request.get(articleUrl('prototype'),{maxRedirects:0});
  assert(response.ok());
  const html = await response.text();
  const rows = [...html.matchAll(/<tr\b[^>]*\bdata-query-row\b/g)];
  const cut = rows[150].index;
  assert(html.indexOf('精密机关',cut)>cut);
  // Run Reader and its duplicate-load hook while the parser is still inside tbody.
  const script = '<script src="reader.js"></script>';
  await page.route(url,route=>route.fulfill({contentType:'text/html; charset=utf-8',
    body:html.slice(0,cut)+script+script+html.slice(cut)}),{times:1});
  await page.goto(url);
  const query = page.locator('.td2-query');
  const status = query.locator('.td2-query-status');
  assert.equal(await status.count(),1);
  assert.equal(await status.innerText(),'共 '+rows.length+' 个方案');
  const visible = query.locator('[data-query-row]:visible');
  await query.locator('input[type=search]').fill('精密机关');
  await query.getByText('显示 1 / '+rows.length+' 个方案',{exact:true}).waitFor();
  assert.equal(await visible.count(),1);
  assert.match(await visible.innerText(),/精密机关/);
  assert.equal(await query.locator('.td2-query-empty').isVisible(),false);
  await query.getByRole('button',{name:'清除条件'}).click();
  assert.equal(await visible.count(),rows.length);
  return {earlyRows:150,rows:rows.length,matched:1};
}

async function checkTalentCards(page, viewport) {
  const results = [];
  for (const [slug, hash, label] of [
    ['brand-511-tactical','#named-gear_511_keeper','完美守护者'],
    ['weapon-acs12','#摇滚','完美加大'], ['weapon-acs12','#左边'],
    ['exotic-beacon','','羁绊'], ['weapon-scorpio','','败血休克'], ['gearset-striker','','突袭者赌注']
  ]) {
    await page.goto(articleUrl(slug,hash));
    const cards = page.locator('.td2-brand-panel .td2-talent-detail:visible');
    await cards.first().waitFor();
    const rows = await cards.evaluateAll(async elements => Promise.all(elements.map(async card => {
      const title = card.querySelector('.td2-talent-title'), desc = card.querySelector('.td2-talent-description p');
      const image = card.querySelector('.td2-talent-icon img');
      image.loading = 'eager';
      await image.decode();
      const rect = card.getBoundingClientRect(), icon = image.getBoundingClientRect();
      const style = getComputedStyle(card);
      return {name:title.innerText, text:[getComputedStyle(title).fontSize,getComputedStyle(title).fontWeight,
        getComputedStyle(desc).fontSize,getComputedStyle(desc).whiteSpace],
        panel:[style.padding,style.backgroundColor,style.backgroundImage,style.alignItems,style.columnGap],
        size:[icon.width,icon.height], pixels:[image.naturalWidth,image.naturalHeight],
        centered:Math.abs(rect.top+rect.height/2-icon.top-icon.height/2)<1,
        fits:icon.right<=rect.right && card.scrollWidth<=card.clientWidth+1};
    })));
    if (label) assert(rows.some(row=>row.name.includes(label)), slug+' '+hash);
    const size = page.viewportSize().width<=700 ? 64 : 96;
    for (const row of rows) {
      assert.deepEqual(row.text,['18px','600','16px','pre-wrap'],row.name);
      assert.deepEqual(row.panel,['12px 14px','rgba(0, 0, 0, 0.196)','none','center','16px'],row.name);
      assert.deepEqual(row.size,[size,size],row.name);
      assert(Math.min(...row.pixels)>=96 && row.centered && row.fits,row.name+' '+JSON.stringify(row));
    }
    const headings = await page.locator('.td2-inspector-source .td2-source-heading:visible')
      .evaluateAll(nodes => nodes.map(node=>getComputedStyle(node).fontSize));
    assert.deepEqual(headings,['20px','20px','20px'],slug+' '+hash+' sources');
    if (slug==='gearset-striker') {
      assert.equal(rows.length,3);
      assert.equal(await page.locator('.td2-gear-effect-group:visible .cnt').count(),3);
      assert.equal(await page.locator('.td2-gear-slot-talent:visible').count(),2);
    }
    if (slug==='exotic-beacon') assert.equal(await cards.first().locator('.td2-talent-description p').count(),3);
    await cards.first().screenshot({path:path.join(output,slug+hash.slice(1)+'-talent-'+viewport+'.png')});
    results.push({slug, hash, rows, headings});
  }
  return {viewport,talentCards:results};
}

async function checkSkillFamilies(page) {
  const response = await page.request.get(new URL('pages/a/skills.json',preview).href);
  const families = await response.json();
  assert.equal(new Set(families).size,12);
  let slots=0, models=0, variants=0;
  for (const slug of families) {
    await page.goto(articleUrl(slug));
    const tabs = page.locator('.td2-skill-tab [role=tab]');
    const count = await tabs.count();
    assert(count > 0,slug);
    for (let i=0;i<count;i++) {
      if (count>1) await tabs.nth(i).click();
      const active = page.locator('.td2-skill-variant:not([hidden])');
      const name = (await active.locator('.td2-skill-inspector-name').textContent()).trim();
      assert.equal(name,(await tabs.nth(i).textContent()).trim());
      assert.equal((await active.locator('.td2-skill-source .td2-source-heading').textContent()).trim(),name);
      assert.equal(await page.locator('.td2-skill-variant[hidden] .td2-skill-source').count(),count-1);
      assert(await active.locator('.td2-acquisition-result').isVisible());
      assert((await active.locator('.td2-acquisition-result').innerText()).trim());
      variants++;
    }
    const boxes=page.locator('.td2-skill-mod .td2-skill-models');
    assert.equal(await boxes.count(),await page.locator('.td2-skill-mod').count());
    for (const box of await boxes.all()) {
      const toggle=box.locator(':scope > .mw-collapsible-toggle');
      const rows=box.locator('.mw-collapsible-content li');
      assert(await toggle.isVisible(),slug);
      assert.equal(await rows.first().isVisible(),false);
      await toggle.click();
      const n=await rows.count();
      assert(n>0 && (await toggle.innerText()).includes(' · '+n+' · '),slug);
      assert.equal(await box.locator('li:visible .td2-skill-mod-name:visible').count(),n);
      assert.equal(await box.locator('li:visible .td2-skill-mod-effects:visible').count(),n);
      assert.equal(await page.locator('.td2-skill-models:not(.mw-collapsed)').count(),1);
      await toggle.click();
      assert.equal(await rows.first().isVisible(),false);
      slots++;
      models+=n;
    }
  }
  assert.deepEqual([variants,slots,models],[49,30,113]);
  return {families:families.length,variants,slots,models};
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
  if (['brand-providence','gearset-striker'].includes(slug)) {
    assert.equal(await page.locator('.td2-looks-toggle:visible').count(),1);
    assert.equal(await page.locator('.td2-looks:visible').count(),0);
    assert.equal(await page.locator('.td2-looks a[href^="#named-"]').count(),0);
  }
  if (slug === 'skill-drone') {
    const columns = selector => page.locator(selector).evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
    assert.equal(await columns('.td2-skill-mods'),viewport==='mobile'?1:3);
    assert.equal(await columns('.td2-skill-skins'),viewport==='mobile'?1:3);
    const hint = page.locator('h2 .td2-skill-mod-hint');
    assert(await hint.evaluate(el=>{
      const box=el.getBoundingClientRect(), heading=el.closest('h2').getBoundingClientRect();
      return box.top>=heading.top && box.bottom<=heading.bottom && box.height<25 && heading.right-box.right<16;
    }),'variant hint on the right inside heading');
    const skins = page.locator('.td2-skill-skin');
    assert.equal(await skins.count(),15);
    assert(await skins.evaluateAll(items=>items.every(item=>{
      const ring=item.querySelector('.td2-skill-ring'), img=ring.querySelector('img').getBoundingClientRect();
      const name=item.querySelector('.td2-skill-skin-name').getBoundingClientRect();
      return getComputedStyle(ring,'::before').width==='80px' && img.width===72 && img.height===72 &&
        img.right<name.left && Math.abs(img.top+img.height/2-name.top-name.height/2)<1;
    })), 'skill skin ring and label');
    assert.equal(await page.locator('.td2-skill-mods ref').count(),0);
    assert.equal(await page.locator('.td2-skills ol.references li').count(),2);
    assert.equal(await page.locator('.td2-skills [data-td2-notes-heading]').count(),1);
    const mode = page.locator('.td2-skill-variant:not([hidden]) .td2-skill-mode:not([hidden])');
    assert.equal(await mode.locator('.td2-skill-tierbar .td2-skill-meter i').count(),6);
    assert.deepEqual(await mode.locator('[aria-checked=true] td').first().evaluate(e=>
      [getComputedStyle(e).backgroundColor,getComputedStyle(e).color]),['rgb(255, 106, 19)','rgb(0, 0, 0)']);
  }
  if (slug === 'weapon-oxpecker') {
    const original = page.locator('.td2-weapon-skin-art a img[alt="MP7"]').first();
    assert(await original.isVisible() && await original.evaluate(img=>!!img.closest('a').href),'original weapon link');
  }
  if (slug === 'weapon-acs12') {
    const mods = page.locator('.td2-weapon-mod:visible');
    assert.equal(await mods.count(),2);
    assert(await mods.evaluateAll(nodes=>nodes.every(el=>{
      const icon=el.querySelector('.td2-icon').getBoundingClientRect(), text=el.querySelector('div').getBoundingClientRect();
      return icon.right<text.left && Math.abs(icon.top+icon.height/2-text.top-text.height/2)<1;
    })), 'attachment cards');
    assert.equal(await page.locator('.td2-skin-gallery:visible').count(),0);
    assert.equal(await page.getByRole('button',{name:'武器皮肤'}).getAttribute('aria-expanded'),'false');
    measurements.weaponLayout = await checkWeaponLayout(page);
  }
  if (['threat','paradox','suppression'].includes(slug)) {
    const nav = page.locator('.td2-mech-navbox');
    assert.equal(await nav.locator('.td2-navbox-current').count(),1);
    assert.deepEqual(await nav.locator('.td2-navbox-card').evaluateAll(cards=>cards.map(c=>c.dataset.target)),
      ['游戏机制/威胁度与索敌机制','游戏机制/悖论机制与特例','游戏机制/火力压制机制']);
    const card = nav.locator('[data-target="游戏机制/火力压制机制"]');
    assert.match(await card.locator('img').getAttribute('src'),/TD2-UI-LMGAmmo-Icon\.png/);
    const link = card.locator('a');
    assert.equal(await link.getAttribute('href'),'suppression.html');
    assert.equal(await link.innerText(),'火力压制机制');
    assert.equal(await link.evaluate(a=>!!a.closest('.td2-navbox-current')),slug==='suppression');
  }
  if (slug === 'suppression') {
    assert.equal(await page.title(),'游戏机制/火力压制机制');
    assert.equal(await page.locator('#firstHeading h1').innerText(),'火力压制机制');
    const article = page.locator('.td2-article');
    assert.equal(await article.locator('h2').count(),5);
    assert.equal(await article.locator('ol li').count(),3);
    assert.deepEqual(await article.locator('a').evaluateAll(links=>links.map(a=>decodeURIComponent(a.getAttribute('href')).replace('https://td2.huijiwiki.com/wiki/',''))),
      ['奇特武器/变色龙','凉爽者','threat.html','无声怒吼','奇特武器/目眩','gear-set-x.html']);
    const gear = await page.request.get(articleUrl('gear-set-x'),{maxRedirects:0});
    assert(gear.ok());
    assert((await gear.text()).includes('<title>装备组/倾斜天平</title>'));
    const tables = article.locator('.td2-article-table-wrap[tabindex="0"] table');
    assert.deepEqual(await tables.evaluateAll(nodes=>nodes.map(t=>[t.rows.length,t.rows[0].cells.length])),[[9,3],[4,5],[7,5]]);
    const enemies = article.getByRole('region',{name:'压制门槛、衰减与持续时间'});
    assert.equal(await enemies.locator('td[colspan="4"]').innerText(),'免疫');
    const talents = article.getByRole('region',{name:'关联天赋与装备'});
    assert.deepEqual(await talents.locator('th[scope=col]').allTextContents(),['来源','类别','触发条件','效果','持续／上限']);
    assert.deepEqual(await talents.locator('th[scope=row]').allTextContents(),['排山倒海','完美排山倒海','惊愕','受控压制','集中火力','压制火力']);
    assert.equal(await article.locator('h2').last().innerText(),'关联天赋与装备');
    assert.equal(await article.locator('ul').last().locator('li').count(),2);
  }
  if (['threat','prototype','resources'].includes(slug)) {
    const selector = slug === 'threat' ? '.td2-threat-vision' : '.td2-query';
    measurements.filterButtons = await checkFilterButtons(page,selector);
  }
  if (slug === 'guide' || slug === 'threat-guide') {
    const links = await page.locator('.mw-parser-output a').evaluateAll(as => as.map(a => a.getAttribute('href')));
    for (const target of slug === 'guide' ? ['../../sim/', 'threat-guide.html'] : ['../../threat/', 'guide.html']) {
      assert(links.includes(target), slug + ' link to ' + target);
    }
    assert(!links.some(href => !href || href === '#' || href.includes('{{')), slug + ' unresolved link');
    measurements.callouts = await checkCallouts(page, slug);
  }
  if (['guide','resources'].includes(slug)) {
    const tags = await page.locator('.td2-resource-tag, .mk-mod .mk-chip').evaluateAll(nodes=>nodes.map(el=>{
      const css = getComputedStyle(el);
      return {named:el.classList.contains('named'), color:css.color, border:css.borderTopColor,
        size:[css.fontSize,css.lineHeight,css.padding,css.borderRadius], height:el.getBoundingClientRect().height};
    }));
    assert(tags.length,slug + ' capsule samples');
    for (const tag of tags) {
      assert.deepEqual(tag.size,['11px','14.85px','1px 6px','999px'],slug);
      if (tag.height) assert(Math.abs(tag.height-18.85)<0.1,slug + ' capsule height');
      assert.equal(tag.color,tag.named?'rgb(254, 169, 0)':'rgb(195, 195, 195)',slug);
      assert.equal(tag.border,tag.named?tag.color:'rgb(85, 85, 85)',slug);
    }
  }
  if (['brand-providence','weapon-acs12','skill-drone'].includes(slug)) {
    const edges = await page.locator('.td2-navbox-grid:visible').first().evaluate(grid=>{
      const heading = grid.closest('.td2-navbox-panel').querySelector('.td2-navbox-heading');
      const right = el => el.getBoundingClientRect().right;
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const last = grid.children[columns-1];
      const point = last.querySelector('.td2-corner-ne');
      const headingPoint = right(heading) - parseFloat(getComputedStyle(heading).borderRightWidth)
        - parseFloat(getComputedStyle(heading,'::after').right);
      return {gap:right(heading)-right(last), corner:headingPoint-right(point)};
    });
    assert(Math.abs(edges.gap)<0.1 && Math.abs(edges.corner)<0.1,slug + ' Navbox ' + JSON.stringify(edges));
  }
  if (!facts) return measurements;
  assert.equal(await page.locator('.td2-brand :is(.td2-section-toggle, .td2-section-hidden, h2[data-toggle="collapse"], h2 button[aria-expanded])').count(),0,slug + ' static sections');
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
async function checkCallouts(page, slug) {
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
  assert.equal(blocks.length, slug === 'guide' ? 5 : 1, slug + ' mock UI blocks');
  const clipped = await page.locator('.mk-select, .mk-field, .mk-search, .mk-track > span').evaluateAll(items =>
    items.filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.textContent));
  assert.deepEqual(clipped, [], slug + ' clipped control labels');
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

async function checkAppearances(page, viewport) {
  const festive='#named-gear_fb6e28d26531427a000368b66a692a4b';
  await page.goto(articleUrl('brand-grupo',festive));
  const toggle=page.getByRole('button',{name:'外观收藏品',exact:true});
  const gallery=page.locator('.td2-looks:visible');
  const cards=gallery.locator('.td2-look');
  const sources=page.locator('.td2-inspector-sources:visible');
  const sourceCount=viewport==='mobile'?1:3;
  const select=name=>page.getByRole('tab',{name,exact:true}).click();
  const names=()=>cards.locator('.td2-look-name').allTextContents();
  const photo=i=>cards.nth(i).locator('.td2-look-visual img:not(.td2-look-mark)').getAttribute('src');
  const quality=()=>cards.evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).getPropertyValue('--look-color').trim()));
  async function columns() {
    assert.equal(await sources.count(),1);
    assert.equal(await sources.evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),sourceCount);
    assert.equal(await page.locator('.a-detail .td2-inspector-sources').count(),0);
    assert.deepEqual(await sources.locator('.td2-source-heading').allTextContents(),['装备图纸','图纸获取','装备获取']);
    const base = sources.locator('.td2-inspector-source > :is(.td2-ordinary-blueprints,.td2-acquisition-result:not(.iq-article))');
    assert.equal(await base.count(),3);
    return base.allInnerTexts();
  }
  async function screenshot(slug) {
    await gallery.locator('img').evaluateAll(ims=>Promise.all(ims.map(i=>i.decode())));
    await toggle.evaluate(n=>window.scrollBy({top:n.getBoundingClientRect().y-70,behavior:'instant'}));
    await page.mouse.move(0,0);
    await page.screenshot({path:path.join(output,slug+'-'+viewport+'.png'),animations:'disabled'});
  }
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert.equal(await gallery.count(),0);
  await toggle.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  assert.deepEqual(await names(),['节日快递']);
  assert.deepEqual(await quality(),['#fea900']);
  assert.equal(await cards.locator('.td2-look-en').innerText(),'Festive Delivery');
  const none=await columns();
  assert.match(none[0],/背包图纸\s*无制作图纸/);
  assert.equal(none[1].trim(),'—');
  assert.equal(none[2].trim(),'暂无获取资料');
  assert.equal(await sources.locator('[data-icon-key="state/none"]').count(),1);
  assert.equal(await sources.locator('.iq-article').count(),0);
  await screenshot('festive');

  await select('破门提醒');
  assert.deepEqual(await names(),['“本影”战术背心']);
  assert.deepEqual(await quality(),['#78c832']);
  const standard=await photo(0);
  assert.match(await cards.innerText(),/Umbra Plate Carrier/);
  assert.doesNotMatch(await cards.innerText(),/具名|标准|破门提醒/);
  const door=await columns();
  assert.match(door[0],/胸甲图纸\s*破门提醒/);
  assert.match(door[1],/重建贮藏箱/);
  const queryLink = 'equipment-query.html#item=gear_bfaaa1fc5e2073c30006d283723d0a21';
  assert.deepEqual(await sources.locator('.td2-source-heading a').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),
    [queryLink,queryLink,queryLink]);
  const cost = sources.locator('.iq-article details[data-plan="B00501356464CC3C00036751D9AE6E59"]');
  const summary = cost.locator('summary');
  assert.equal(await summary.innerText(),'胸甲 · 定向制作 · 单件用量');
  await summary.click();
  const bill = cost.locator('.iq-bill');
  await bill.waitFor({state:'visible'});
  assert(await bill.locator('[data-m]').evaluateAll(rows=>rows.length>0 && rows.every(row=>{
    const id = row.dataset.m;
    return row.querySelector('a:not(.iq-more)').getAttribute('href') === 'resources.html#material-'+id.toLowerCase() &&
      row.querySelector('a.iq-more').getAttribute('href') === 'equipment-query.html#material='+id;
  })), 'ingredient and usage links');
  await summary.click();
  assert(await bill.isHidden());
  assert.equal(await sources.locator('[data-icon-key="state/craft"]').count(),1);
  const bounds=await page.locator('.td2-equipment .td2-talent-detail:visible').evaluate(t=>
    [t.offsetWidth,t.closest('.td2-equipment').querySelector('.td2-talent-section-title').offsetWidth,t.querySelector('img').width]);
  assert.equal(bounds[0],bounds[1]);
  if(viewport!=='mobile')assert.equal(bounds[2],96);
  const single=await cards.boundingBox();
  await screenshot('door');
  await select('胸甲');
  assert.deepEqual(await names(),['“本影”战术背心','“本影”战术背心']);
  assert.deepEqual(await quality(),['#78c832','#ffaf10']);
  assert.equal(await photo(0),standard);
  assert.notEqual(await photo(1),standard);
  const left=await cards.first().boundingBox(),right=await cards.last().boundingBox();
  assert.equal(single.width,left.width);
  assert.equal(single.x,left.x);
  if(viewport==='mobile')assert(right.y>left.y && left.x===right.x);
  else assert(right.y===left.y && left.x<right.x);
  assert.equal(await sources.locator('dt').count(),6);
  await page.goBack();
  await page.locator('[id^="named-"]:visible[role=tabpanel]').waitFor();
  assert.deepEqual(await columns(),door);
  await page.goForward();
  await page.locator('#gear-chest:visible').waitFor();
  assert.equal(await cards.count(),2);
  await toggle.click();
  await select('节日快递');
  assert.equal(await gallery.count(),0);
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');

  await page.goto(articleUrl('brand-511-tactical','#gear-backpack'));
  await toggle.click();
  assert.deepEqual(await quality(),['#78c832','#5080ff','#5080ff','#af4296','#af4296','#ffaf10','#ffaf10','#ffaf10']);
  assert.deepEqual(await names(),['RUSH24 背包','All Hazards Nitro 背包','All Hazards Prime 背包','RUSH12 背包','RUSH72 背包','All Hazards Nitro 背包','RUSH72 背包','AMP24']);
  assert.equal(await cards.last().locator('.td2-look-en').count(),0);
  assert.equal(await page.locator('.a-hero .td2-brand-name-en').count(),0);
  assert.doesNotMatch(await gallery.innerText(),/复制品|看守人/);
  assert.match((await columns())[0],/RUSH24 背包复制品/);
  const rush=await photo(0);
  await screenshot('backpacks');
  await select('看守人');
  assert.deepEqual(await names(),['RUSH24 背包']);
  assert.equal(await photo(0),rush);
  await select('死亡之握');
  assert.deepEqual(await names(),['Station Grip 手套']);
  assert.match((await columns())[0],/手套图纸\s*死亡之握/);
  await page.goto(articleUrl('brand-wyvern','#named-gear_b00501356982e761000373aee32f2668'));
  await toggle.click();
  assert.deepEqual(await names(),['动量']);
  assert.deepEqual(await quality(),['#fea900']);
  assert.equal(await cards.locator('.td2-look-en').innerText(),'Impetus');
  const impetus=await photo(0);
  await screenshot('impetus');
  await select('胸甲');
  assert.notEqual(await photo(0),impetus);
  for(const slug of ['brand-china','brand-hana']){
    await page.goto(articleUrl(slug));
    assert(await page.locator('.td2-look-copy,.td2-equipment-heading-text').evaluateAll(rows=>
      rows.length>0 && rows.every(r=>!r.querySelector('[lang=en]') || r.firstElementChild.textContent!==r.querySelector('[lang=en]').textContent)));
  }
  await page.goto(articleUrl('gearset-striker'));
  await toggle.click();
  assert.deepEqual(await names(),['突袭者的面具']);
  assert.deepEqual(await quality(),['#01ff90']);
  assert.equal(await gallery.locator('img.td2-look-mark').count(),1);
  assert.equal(await gallery.locator('button, a').count(),0);
  await screenshot('gearset');
  return {viewport,appearanceCards:true,sourceHistory:true,collapsedByDefault:true};
}

async function checkWeaponGallery(page, viewport) {
  await page.goto(articleUrl('weapon-acs12'));
  const hero=page.locator('.a-hero:visible');
  const toggle=page.getByRole('button',{name:'武器皮肤',exact:true});
  const gallery=page.locator('.td2-skin-gallery:visible');
  const selected=page.locator('.g-tile[aria-selected=true]');
  const sources=page.locator('.td2-inspector-sources:visible');
  const base=['霜降','卷须','梅瑞特','十二宫','冰冻'];
  const cards=[
    ['ACS-12','',base],
    ['左边','Lefty',['左撇子',...base.slice(0,3)]],
    ['摇滚',"Rock n' Roll",['“摇滚”专用河岸皮肤',...base]],
    ['印花代理人','Stack Broker',['印花代理人 - 青铜','印花代理人 - 白银','印花代理人 - 黄金',...base]]
  ];
  const columns=locator=>locator.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
  const small=viewport==='mobile';
  const original=await hero.locator('.td2-brand-logo img').getAttribute('src');
  if(small)assert.equal(await columns(page.locator('.g-tiles.wpn')),2);
  await toggle.press('Enter');
  for(const [i,[name,en,skins]] of cards.entries()){
    if(i)await selected.press('ArrowRight');
    assert.equal((await selected.innerText()).trim(),name);
    assert.equal(await hero.count(),1);
    assert.equal((await hero.locator('.td2-brand-name-zh').innerText()).trim(),name);
    assert.deepEqual(await hero.locator('.td2-brand-name-en').allTextContents(),en?[en]:[]);
    assert.equal((await hero.locator('.td2-brand-quality').innerText()).trim(),i?'具名':'顶级');
    if(i)assert.equal(await hero.locator('.td2-brand-name-zh').evaluate(n=>getComputedStyle(n).color),'rgb(254, 169, 0)');
    const art=hero.locator('.td2-brand-logo img');
    assert.equal(await art.getAttribute('src'),await selected.locator('img').getAttribute('src'));
    assert.equal((await art.getAttribute('src'))!==original,i===1);
    assert(await hero.locator('.td2-weapon-art-window').evaluate(n=>n.clientWidth>0&&n.clientHeight>0));
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    assert.equal(await columns(gallery),small?1:2);
    assert.deepEqual(await gallery.locator('.td2-weapon-skin-name').allTextContents(),skins);
    assert(await gallery.locator('img').evaluateAll(async images=>{
      await Promise.all(images.map(img=>img.decode()));
      return images.every(img=>!img.closest('a') && img.alt==='' && img.naturalWidth>0 &&
        getComputedStyle(img).objectFit===(img.closest('.td2-skin-swatch')?'cover':'contain'));
    }));
    assert.equal(await gallery.locator('.td2-skin-swatch').count(),i===2?1:0);
    assert.equal(await columns(sources),small?1:3);
    assert.deepEqual(await sources.locator('.td2-source-heading').allTextContents(),['武器图纸','图纸获取','武器获取']);
    const none=!i||i===3;
    assert.equal(await sources.locator('[data-icon-key="state/none"]').count(),none?1:0);
    const text=await sources.locator('.td2-inspector-source').allInnerTexts();
    assert(text[0].endsWith(none?'无制作图纸':name));
    assert(text[1].endsWith(none?'—':'重建贮藏箱'));
    if(i>=2){
      await toggle.evaluate(n=>window.scrollBy({top:n.getBoundingClientRect().y-54,behavior:'instant'}));
      await page.screenshot({path:path.join(output,'skins-'+i+'-'+viewport+'.png'),animations:'disabled'});
    }
  }
  await toggle.press('Space');
  await page.goBack();
  assert.equal((await hero.locator('.td2-brand-name-zh').innerText()).trim(),'摇滚');
  assert.equal(await gallery.count(),0);
  await page.goForward();
  assert.equal((await hero.locator('.td2-brand-name-zh').innerText()).trim(),'印花代理人');
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  return {viewport,weaponSkins:cards.map(c=>c[2].length),weaponSources:true,heroHistory:true};
}

async function checkInteraction(page, report) {
  await page.goto(articleUrl('weapon-acs12','#' + encodeURIComponent('印花代理人')));
  // MediaWiki emits a legacy fragment before the visible heading in parsed pages.
  const heading = page.locator('h2.td2-section-heading').filter({hasText:'专精'});
  const inset = await heading.evaluate(node=>{
    const anchor = document.createElement('span');
    anchor.id = '.E4.B8.93.E7.B2.BE';
    node.prepend(anchor);
    const box = node.getBoundingClientRect();
    return [node.querySelector('.mw-headline').getBoundingClientRect().left - box.left,
      anchor.getBoundingClientRect().top - box.top];
  });
  assert(Math.abs(inset[0]-10)<1 && Math.abs(inset[1])<1,'legacy fragment keeps the header inset and target');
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
  await page.goto(articleUrl('gearset-striker'));
  await page.locator('.td2-brand-bonus-header h2').click();
  assert.equal(await visibleCount(page,'.td2-gear-effect-group.td2-brand-pve'),3);
  await page.locator('.g-tile[role=tab]').filter({hasText:'胸甲'}).click();
  await toggle.click();
  const tinted = page.locator('.td2-brand-pvp:is(.td2-gear-effect-group, .td2-gear-talent-links):visible');
  assert.deepEqual(await tinted.evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).backgroundColor)),
    Array(4).fill('rgba(98, 72, 133, 0.16)'), 'PvP tint on three bonus rows and selected talent');
  await toggle.click();
  assert.equal(await page.locator('.td2-mode-pvp').count(),0);
  assert.equal(await tinted.count(),0);
  await page.goto(articleUrl('skill-drone'));
  const skill = page.locator('.td2-skill-variant:not([hidden])');
  const current = skill.locator('.td2-skill-mode:not([hidden])');
  await current.locator('[data-tier="1"]').click();
  assert.deepEqual(await current.locator('.td2-skill-level').allTextContents(),['分阶 1','分阶 1']);
  assert(await current.locator('.td2-skill-base:visible').count()>0);
  await current.locator('[aria-checked=true]').press('Home');
  assert.equal(await current.locator('.td2-skill-base:visible').count(),0);
  for (const [index,count] of [5,7,4].entries()) {
    const box = page.locator('.td2-skill-models').nth(index);
    const toggle = box.locator(':scope > .mw-collapsible-toggle');
    assert.equal(await toggle.innerText(),'插件型号 · '+count+' · 40 级 · 橙色品质');
    assert.equal(await box.locator('li:visible').count(),0);
    await toggle.press('Enter');
    assert.equal(await box.locator('li:visible').count(),count);
    await toggle.press('Enter');
    assert.equal(await box.locator('li:visible').count(),0);
  }
  // The live toggle wraps its label and supplies a closing bracket through the skin.
  await page.addStyleTag({content:'.mw-collapsible-toggle-default .mw-collapsible-text{color:#0645ad} .mw-collapsible-toggle-default::after{content:"]"}'});
  const hostToggle = page.locator('.td2-skill-models > .mw-collapsible-toggle').first();
  await hostToggle.evaluate(link=>{
    const button = document.createElement('button');
    button.className = 'mw-collapsible-toggle mw-collapsible-toggle-default';
    const label = document.createElement('span');
    label.className = 'mw-collapsible-text';
    label.textContent = link.textContent;
    button.append(label);
    link.replaceWith(button);
  });
  await page.mouse.move(0,0);
  const labelStyle = () => hostToggle.evaluate(node=>[getComputedStyle(node.firstElementChild).color,
    getComputedStyle(node,'::after').content]);
  assert.deepEqual(await labelStyle(),['rgb(169, 169, 169)','none']);
  await hostToggle.hover();
  assert.deepEqual(await labelStyle(),['rgb(255, 255, 255)','none']);
  await page.goto(articleUrl('skill-drone','#'+encodeURIComponent('守卫')));
  assert.equal((await skill.locator('.td2-skill-source .td2-source-heading').innerText()).trim(),'守卫');
  assert.equal(await page.locator('.td2-skill-variant:not([hidden])').getAttribute('id'),'守卫');
  await page.locator('.td2-skill-tab [role=tab][aria-selected=true]').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('.td2-skill-variant:not([hidden])').getAttribute('id'),'轰击');
  assert.equal((await skill.locator('.td2-skill-source .td2-source-heading').innerText()).trim(),'轰击');
  await page.emulateMedia({media:'print'});
  for (const slug of ['weapon-acs12','brand-providence','skill-drone']) {
    await page.goto(articleUrl(slug));
    assert.equal(await page.locator(panels).evaluateAll(nodes=>nodes.filter(node=>
      node.getBoundingClientRect().height > 0 && getComputedStyle(node).contentVisibility !== 'hidden').length),
    samples[slug].panels,slug + ' print expands variants');
    if (slug==='skill-drone') {
      assert.equal(await page.locator('.td2-skill-source:visible').count(),7);
      assert.equal(await page.locator('.td2-skill-models li:visible').count(),16);
    }
  }
  await page.emulateMedia({media:'screen'});
  report.interactions = {directLinks:true,backNavigation:true,keyboard:true,mode:true,staticHeadings:true,pvpTint:true,print:true,chartReadouts:true,modeNoteMouseAndKeyboard:true,modeNoteModelChanges:true};
}

(async () => {
  await fs.mkdir(output,{recursive:true});
  const testSha256 = sha256(await fs.readFile(__filename));
  const browser = await launchChrome();
  const report = {startedAt:new Date().toISOString(),browser:browser.version(),
    testSha256,inputs:{},screens:{},checks:[]};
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
        if (['threat','suppression','paradox','guide','crafting-acquisition'].includes(slug)) {
          report.screens[name][slug].headingPairs = await checkArticleHeadings(page,slug);
        }
        assert.deepEqual(errors,[],slug + ' page errors');
        await page.evaluate(async()=>{
          await document.fonts.ready;
          await Promise.all([...document.images].filter(img=>img.getClientRects().length && !img.complete)
            .map(img=>{img.loading='eager';return img.decode();}));
        });
        const png = await page.screenshot({fullPage:true,path:path.join(output,slug+'-'+name+'.png'),animations:'disabled'});
        report.screens[name][slug].screenshotSha256 = sha256(png);
      }
      report.checks.push(await checkAppearances(page,name));
      report.checks.push(await checkWeaponGallery(page,name));
      report.checks.push(await checkTalentCards(page,name));
      assert.deepEqual(errors,[]);
      if (name === 'wiki') {
        const calendar = await browser.newPage({reducedMotion:'reduce'});
        await calendar.route('**/*',previewRoute);
        report.eventDots = await checkEventDots(calendar);
        await calendar.close();
        report.prototypeQuery = await checkPartialPrototypeTable(page);
        report.skills = await checkSkillFamilies(page);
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
        await page.setViewportSize({width:320,height:800});
        await page.goto(articleUrl('suppression'));
        report.screens.narrow.suppression = {headingPairs:await checkArticleHeadings(page,'suppression')};
        const scroll = await page.getByRole('region',{name:'关联天赋与装备'}).evaluate(el=>{
          el.scrollLeft = el.scrollWidth;
          const category = el.querySelector('tr > td');
          const css = getComputedStyle(category);
          const chars = (category.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight))/parseFloat(css.fontSize);
          return [el.scrollLeft,document.documentElement.scrollWidth,chars];
        });
        assert(scroll[0]>0 && scroll[1]<=320,'talent table scrolls inside the narrow article');
        assert(scroll[2]>=4,'category column has room for Chinese equipment names');
        report.checks.push(await checkTalentCards(page,'narrow'));
        assert.deepEqual(errors,[]);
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
      if (['brand-providence','gearset-striker'].includes(slug)) {
        const lists=slug==='brand-providence'?8:6;
        assert.equal(await passive.locator('.td2-looks-heading + .td2-looks:visible').count(),lists);
        assert.equal(await passive.locator('.td2-looks-toggle').count(),0);
        assert(await passive.locator('.td2-look-visual img:visible').count()>=lists);
      }
      if (slug==='skill-drone') {
        assert.equal(await passive.locator('.td2-skill-source:visible').count(),7);
        assert.equal(await passive.locator('.td2-skill-models li:visible').count(),16);
      }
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
