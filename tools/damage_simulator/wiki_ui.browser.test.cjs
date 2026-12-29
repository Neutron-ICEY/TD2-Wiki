const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {launchChrome} = require('../chrome.cjs');
const {auditStorage, assertNoStorage} = require('./wiki_session.browser.cjs');

function prototypeEntry(db, uid, options, layout, targets) {
  const attributes = {}, used = new Set();
  for (const slot of options(db, uid).attributes.filter(s => s.instanceIndex !== null)) {
    const pick = slot.choices.find(c => !used.has(c.attribute));
    used.add(pick.attribute);
    attributes[slot.index] = {...pick, ...(slot.fixedPercentage === null && {percentile: 1})};
  }
  return {uid, prototype: {attributes, layout: {uid: layout, mode: 'PvE', targets}}};
}

async function main() {
  const url = new URL(process.argv[2]), output = process.argv[3];
  assert.equal(url.hostname, '127.0.0.1');
  const offline = target => target.route(u => u.origin !== url.origin && !['blob:', 'data:'].includes(u.protocol), route => {
    const request = route.request();
    if (request.resourceType() === 'script' && new URL(request.url()).hostname.endsWith('.scr.kaspersky-labs.com'))
      return route.fulfill({contentType:'text/javascript', body:''});
    return route.abort();
  });
  const browser = await launchChrome({chromiumSandbox: true});
  try {
    const context = await browser.newContext({viewport: {width: 1440, height: 960}, acceptDownloads: true});
    await offline(context);
    await auditStorage(context, url.origin);
    const registry = JSON.parse(await fs.readFile(path.resolve(__dirname, '../../publishing/registry.json'), 'utf8'));
    const guideEntry = registry.entries.find(e => e.id === 'site-damage-simulator-guide'), guideTitle = guideEntry.title;
    const guide = await fs.readFile(path.resolve(__dirname, '../..', guideEntry.source), 'utf8');
    await context.route('https://td2.huijiwiki.com/wiki/**', route => {
      assert.equal(decodeURI(new URL(route.request().url()).pathname), '/wiki/' + guideTitle);
      return route.fulfill({contentType:'text/plain; charset=utf-8', body:guide});
    });
    const errors = [], failures = [], requests = new Set();
    context.on('console', m => { if (m.type() === 'error') errors.push([m.location().url, m.text()]); });
    context.on('weberror', e => errors.push(e.error().message));
    context.on('request', req => requests.add(req.url()));
    context.on('requestfailed', req => failures.push([req.url(), req.failure()?.errorText]));
    context.on('response', res => { if (res.status() >= 400) failures.push([res.url(), res.status()]); });
    const comparison = await require('./wiki_comparison.browser.cjs')(context, url, output);
    const page = await context.newPage();
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      window.simulationInputs = [];
      Worker.prototype.postMessage = function(message, ...rest) {
        if (message.action === 'simulate' && window.simulationInputs.length < 4) {
          window.simulationInputs.push(structuredClone(message));
        }
        return send.call(this,message,...rest);
      };
    });
    page.setDefaultTimeout(8500);
    const workers = [];
    page.on('worker', worker => workers.push(worker.url()));
    const idle = async () => {
      await page.waitForFunction(() => {
        const el = document.querySelector('[data-sim=runStatusText]');
        return el?.textContent === '模拟已完成' ||
          document.querySelector('[data-sim=globalAlert]:not([hidden])[data-level=error]');
      }, null, {timeout: 30000});
      assert.equal(await page.locator('[data-sim=runStatusText]').innerText(), '模拟已完成', await page.locator('[data-sim=globalAlert]').textContent());
    };
    const field = label => page.locator('.field').filter({has: page.getByText(label, {exact: true})}).locator('select');
    const cards = page.locator('.equipment-grid .slot-card'), drawer = page.locator('[data-sim=slotDrawerBody]');
    async function exportBuild() {
      await page.locator('[data-sim=btnExportBuild]').click();
      const doc = JSON.parse(await page.locator('[data-sim=modalBody] textarea').inputValue());
      await page.locator('[data-sim=btnCloseModal]').click();
      return doc;
    }
    async function importBuild(doc) {
      await page.locator('[data-sim=btnImportBuild]').click();
      await page.getByRole('textbox', {name:'配装 JSON'}).fill(JSON.stringify(doc));
      await page.getByRole('button', {name:'读取 JSON'}).click();
      await page.locator('.transfer-preview').getByRole('button', {name:'替换当前配装'}).click();
      await idle();
    }
    async function checkDrawerAlignment() {
      const positions = await drawer.locator('.editor-choice > select').evaluateAll(controls =>
        controls.map(e=>e.getBoundingClientRect().left + e.clientLeft + parseFloat(getComputedStyle(e).paddingLeft)));
      assert.ok(positions.length > 2);
      assert.ok(Math.max(...positions) - Math.min(...positions) < 1, 'Drawer attribute and talent text origins: '+positions);
    }
    async function artGeometry(card) {
      return card.evaluate(el=>{
        const relative = selector => {
          const element=el.querySelector(selector);
          if (!element) return null;
          const box=element.getBoundingClientRect(), cardBox=el.getBoundingClientRect();
          return [box.x-cardBox.x,box.y-cardBox.y,box.width,box.height].map(Math.round);
        };
        return [relative('.gear-art'),relative('.inventory-emblem'),relative('.gear-art > .td2-weapon-art-window, .gear-art > .inventory-item-image')];
      });
    }
    async function checkGrid(width) {
      await page.setViewportSize({width, height: width === 917 ? 967 : 960});
      const rects = await cards.evaluateAll(nodes => nodes.map(node => {
        const r = node.getBoundingClientRect();
        return [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round);
      }));
      const guns = rects.slice(0,-6), armor = rects.slice(-6), main = guns[0];
      assert.ok(guns.length >= 1 && guns.length <= 3);
      const twoGearColumns = main[2] > 510;
      for (const [i, weapon] of guns.entries()) {
        assert.equal(weapon[0], main[0]);
        assert.equal(weapon[2], main[2]);
        assert.ok(weapon[3] >= 168);
        if (i) assert.equal(weapon[1], guns[i-1][1] + guns[i-1][3] + 8);
      }
      assert.ok(Math.abs((twoGearColumns ? armor[0][2] * 2 + 8 : armor[0][2]) - main[2]) <= 1);
      for (const [i, [x, y, w, h]] of armor.entries()) {
        assert.ok(h >= 168);
        assert.ok(Math.abs(w - armor[0][2]) <= 1);
        assert.ok(Math.abs(x - (main[0] + (twoGearColumns ? i % 2 : 0) * (w + 8))) <= 1);
        const prior = armor[i - (twoGearColumns ? 2 : 1)] ?? guns.at(-1);
        assert.equal(y, prior[1] + prior[3] + 8);
      }
      const issues = await page.locator('.equipment-grid').evaluate(grid => {
        const problems = [];
        const rect = (node, selector) => node.querySelector(selector)?.getBoundingClientRect();
        const same = (a,b) => Math.abs(a-b) < 1;
        for (const slot of grid.querySelectorAll('.slot-card')) {
          if (slot.querySelectorAll('.td2-corner-node').length !== 4) problems.push('frame');
          const card = slot.querySelector('.inventory-card');
          if (!card) continue;
          const name = rect(card,'.wiki-card-head'), art = rect(card,'.inventory-art');
          const icon = rect(card,'.card-item-details .card-attr-icon');
          const last = rect(card,'.card-item-details .card-attr-list > :last-child');
          const talent = rect(card,'.card-footer-stack'), aug = rect(card,'.is-proto');
          const bounds = card.getBoundingClientRect(), innerBottom = bounds.bottom - parseFloat(getComputedStyle(card).paddingBottom);
          const mods = rect(card,'.weapon-mods');
          const rows = [...card.querySelectorAll('.card-attr-row')];
          const fail = [];
          if (art.top < name.bottom - 1 || !same(art.left,name.left)) fail.push('art');
          if (icon && (icon.left < name.right || icon.top < name.top - 1 || icon.top > name.top + 5)) fail.push('attribute origin');
          if (last && last.bottom > (talent?.top ?? innerBottom) + 1) fail.push('attribute height');
          if (talent && !same(talent.bottom,rect(card,'.card-item-details').bottom)) fail.push('talent footer');
          const valueLabel = rect(card,'.card-item-details .card-attr-name');
          for (const footer of card.querySelectorAll('.card-footer-stack .card-footer-tag')) {
            const talentIcon = rect(footer,'.card-footer-icon');
            if (icon && talentIcon && !same(talentIcon.left,icon.left)) fail.push('talent icon left');
            if (valueLabel && !same(rect(footer,'span').left,valueLabel.left)) fail.push('talent text left');
          }
          if (card.classList.contains('gear-card-2col')) {
            const photo = rect(card,'.gear-art > .td2-weapon-art-window, .gear-art > .inventory-item-image');
            if (!photo || !same(photo.left + photo.width / 2, art.left + art.width * .6) ||
                !same(photo.top + photo.height / 2, art.top + art.height / 2)) fail.push('photo center');
          }
          if (aug && (!same(aug.left,name.left) || !same(aug.bottom,innerBottom) || aug.top < art.bottom - 1)) fail.push('augment footer');
          for (const row of rows) {
            const limit = row.getBoundingClientRect();
            const overflow = [...row.querySelectorAll('.card-attr-name, .card-attr-val, .card-attr-icon')].some(el => {
              const box = el.getBoundingClientRect();
              const scrolls = el.matches('.td2-name-window') && ['hidden','auto'].includes(getComputedStyle(el).overflowX);
              return (!scrolls && el.scrollWidth > el.clientWidth + 1) || box.left < limit.left - 1 || box.right > limit.right + 1;
            });
            if (overflow) fail.push('overflow: ' + row.innerText);
          }
          if (mods && grid.clientWidth > 510) {
            // Scheme A uses separate 0.9 : 1 : 1 tracks for identity, attributes and sockets.
            const [identityTrack,attributeTrack,socketTrack] = getComputedStyle(card).gridTemplateColumns.split(' ').map(parseFloat);
            const identity = rect(card,'.card-identity'), attributes = rect(card,'.card-item-details');
            if (!same(identityTrack,attributeTrack * .9) || !same(attributeTrack,socketTrack) ||
                !same(attributes.width,attributeTrack) || !same(mods.width,socketTrack) ||
                attributes.left - identity.right < 17 || !same(mods.left - attributes.right,18) ||
                mods.right > bounds.right || (icon && !same(icon.left,attributes.left))) fail.push('weapon tracks');
            if (rect(card,'.weapon-mods > :last-child')?.bottom > innerBottom + 1) fail.push('socket layout');
            const values = [...card.querySelectorAll('.weapon-mods .card-attr-val')].map(v => v.getBoundingClientRect().right);
            if (values.some(right => !same(right,values[0]) || right > mods.right)) fail.push('socket values');
          }
          if (fail.length) problems.push({item: card.querySelector('.wiki-card-title').innerText,fail,
            coords: [name.left,name.right,art.top,name.bottom,icon?.left,mods?.left,mods?.right,last?.bottom,talent?.top,innerBottom]});
        }
        return problems;
      });
      assert.deepEqual(issues, [], 'Inventory card bounds at ' + width);
      return rects;
    }

    await page.goto(url.href);
    assert.ok(await page.locator('html').evaluate(n => n.classList.contains('client-js')));
    await idle();
    const api = await import('../../simulator/index.mjs');
    const bytes = async file => (await page.request.get(new URL('/data/' + file + '.json', url).href)).body();
    const catalog = await api.readCombatCatalog(await bytes('projection'), await bytes('combat'));
    const view = await api.readPrototypeCatalog(catalog, await bytes('prototypes'));
    const {formatTalentTooltip,fmt,fmtCompact} = await import('../../simulator/wiki-ui/ui-helpers.mjs');
    const {theoreticalBurstDps} = await import('../../simulator/analysis.mjs');
    const bound = api.withPrototypeCatalog(catalog,view);
    const [liveInput, burstInput, secondLive, secondBurst] = await page.evaluate(()=>window.simulationInputs);
    const compare = input => api.compareCombat(bound,input.builds,input.scenario,input.metric).runs;
    const live = [liveInput, secondLive].flatMap(compare), burst = [burstInput, secondBurst].flatMap(compare);
    const baselineDps = live.map(r=>fmtCompact(r.average.effective));
    assert.deepEqual(await page.locator('.kpi-dps b').allTextContents(),baselineDps);
    assert.deepEqual(await page.locator('.kpi-burst b').allTextContents(),burst.map(r=>fmtCompact(theoreticalBurstDps(r))));
    const fighter = api.resolveFighter(bound,liveInput.builds[0]);
    const panel = await page.locator('[data-sim=statsPanel] .stat-val').allTextContents();
    assert.deepEqual(panel.slice(0,3),[fmt(fighter.panel.volley),fmt(fighter.panel.rpm),String(fighter.panel.magazine)]);
    const firstWeapon = catalog.weapons.find(w=>w.uid===liveInput.builds[0].weapons.primary.uid);
    assert.equal(await cards.first().locator('.wiki-card-title').innerText(),firstWeapon.name);
    assert.doesNotMatch(await page.locator('.hud-header').innerText(), /Steam|Y\d+S\d+|Spearfall/);
    const localVersion = '模拟器版本 本地开发版', originalUrl = page.url();
    const version=page.locator('.hud-title-group h2 + button.hud-version[type=button]');
    const hint=page.locator('.hud-version-hint[role=tooltip]');
    assert.equal(await version.textContent(), '');
    assert.match(await version.evaluate(e=>getComputedStyle(e,'::before').maskImage),/assets\/ui\/information\.png/);
    assert.equal(await version.evaluate(e=>getComputedStyle(e,'::before').width),'25px');
    assert.equal(await version.getAttribute('aria-label'), localVersion);
    assert.equal(await version.evaluate(e=>e.closest('a')), null);
    assert.ok(await hint.isHidden());
    await version.hover();
    assert.equal(await hint.innerText(), localVersion);
    assert.ok(await hint.isVisible());
    await page.locator('.hud-title-group h2').hover();
    assert.ok(await hint.isHidden());
    await version.click();
    assert.ok(await hint.isVisible());
    await version.click();
    assert.ok(await hint.isHidden());
    await version.press('Tab');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await hint.isVisible());
    await version.press('Escape');
    assert.ok(await hint.isHidden());
    await version.press('Enter');
    assert.ok(await hint.isVisible());
    await version.press('Tab');
    assert.ok(await hint.isHidden());
    assert.equal(page.url(), originalUrl);
    const centers=await page.locator('.hud-title-group h2,.hud-version').evaluateAll(nodes=>nodes.map(e=>{
      const box=e.getBoundingClientRect(); return box.y+box.height/2;
    }));
    assert.ok(Math.max(...centers)-Math.min(...centers)<=1,JSON.stringify(centers));
    const guideLink=page.locator('.hud-actions > :last-child');
    assert.equal(await guideLink.innerText(),'使用指南');
    assert.equal(decodeURI(await guideLink.getAttribute('href')), 'https://td2.huijiwiki.com/wiki/'+guideTitle);
    assert.deepEqual(await guideLink.evaluate(a=>[a.target,a.rel,getComputedStyle(a).textDecorationLine]),['_blank','noopener','none']);
    await page.locator('.hud-header').screenshot({path:path.join(output,'version-header.png')});
    // On Huiji the same note goes through the skin's Bootstrap popover (the footnote preview box).
    const popoverPage = await context.newPage();
    await popoverPage.addInitScript(() => {
      window.popoverCalls = [];
      const $ = node => ({popover: options => window.popoverCalls.push([node.className, options]), data: () => undefined});
      $.fn = {popover() {}};
      window.jQuery = $;
    });
    await popoverPage.goto(new URL('?view=wiki', url).href);
    await popoverPage.locator('.hud-version').waitFor();
    await popoverPage.locator('.hud-version').click();
    await popoverPage.keyboard.press('Escape');
    assert.deepEqual(await popoverPage.evaluate(() => window.popoverCalls), [['hud-version', {
      content: localVersion, placement: 'auto bottom', trigger: 'manual', container: 'body'}],
      ['hud-version', 'show'], ['hud-version', 'hide']]);
    assert.equal(await popoverPage.locator('.hud-version').getAttribute('title'), null);
    assert.equal(await popoverPage.locator('.hud-version-hint').count(), 0);
    await popoverPage.close();
    const touchPage = await browser.newPage({hasTouch:true, viewport:{width:375,height:800}});
    await offline(touchPage);
    await touchPage.goto(new URL('?view=wiki', url).href);
    const touchUrl = touchPage.url();
    await touchPage.locator('.hud-version').tap();
    const touchHint = touchPage.locator('.hud-version-hint');
    assert.ok(await touchHint.isVisible());
    assert.equal(await touchHint.innerText(), localVersion);
    assert.ok(await touchHint.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
    await touchPage.locator('.hud-title-group h2').tap();
    assert.ok(await touchHint.isHidden());
    assert.equal(touchPage.url(), touchUrl);
    await touchPage.close();
    assert.equal(await page.locator('.pane-loadout [data-sim=statsPanel] h2').innerText(), '属性汇总');
    assert.equal(await page.locator('.pane-loadout .team-buff-row').count(), 16);
    assert.equal(await page.locator('.kpi-card').count(), 2);
    assert.equal(await page.locator('.chart-box svg').count(), 2);
    assert.equal(await page.locator('.kpi-ttk b').getByText('N/A', {exact: true}).count(), 2);
    const kpiCards = page.locator('.kpi-card');
    assert.deepEqual(await kpiCards.first().locator('.metric-label').allTextContents(),
      ['实战平均 DPS','理论爆发DPS','总伤害','射击占比','平均 TTK','击杀']);
    assert.deepEqual(await page.locator('.kpi-kills b').allTextContents(), ['N/A','N/A']);
    assert.match(await kpiCards.nth(1).locator('.kpi-share .kpi-delta').innerText(), /^[+−].*%$/);
    const fontSizes = await kpiCards.locator('.comparison-value > *').evaluateAll(nodes => nodes.map(n=>getComputedStyle(n).fontSize));
    assert.equal(new Set(fontSizes).size,1);
    const measureLabels = card => card.locator('.metric-label').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().top));
    assert.deepEqual(await measureLabels(kpiCards.first()),await measureLabels(kpiCards.nth(1)));
    assert.equal(await page.locator('.team-buff-row').count(), 16);
    assert.deepEqual(await page.locator('.chart-title').allTextContents(), ['累计伤害', '瞬时DPS']);
    for (const selector of ['.chart-box','.chart-stage svg']) {
      const sizes = await page.locator(selector).evaluateAll(nodes => nodes.map(node => {
        const {width,height} = node.getBoundingClientRect(); return [width,height];
      }));
      assert.deepEqual(sizes[0],sizes[1]);
    }
    const metrics = page.locator('details.comparison-metrics');
    assert.equal(await metrics.locator('summary').innerText(), '各项指标');
    assert.equal(await metrics.evaluate(e => !e.open && !e.nextElementSibling), true);
    assert.deepEqual(await metrics.locator('tbody td:first-child').allTextContents(),
      ['实战平均 DPS','理论爆发DPS','总伤害','射击占比','平均 TTK','击杀','发射数','弹匣理论总伤']);
    const gridRows = page.locator('.analysis-pane > div').filter({has: page.getByText('单发伤害',{exact:true})}).locator('tbody tr');
    assert.equal(await gridRows.count(),2);
    assert.equal(await page.getByRole('group',{name:'掩体状态'}).count(),0);
    const headRate = page.locator('.field').filter({has: page.getByText('命中后爆头率（%）',{exact:true})}).locator('input');
    assert.equal(await headRate.inputValue(),'10');
    assert.equal(await page.getByRole('combobox',{name:'计算武器'}).inputValue(),'primary');
    assert.equal(await page.locator('.is-weapon-card').count(),1);
    assert.deepEqual(await cards.locator('.weapon-slot-number').evaluateAll(imgs => imgs.map(img => img.closest('[data-slot]').dataset.slot)),['primary']);
    assert.equal(await page.locator('.td2-simulator img:not([alt=""])').count(),0);
    assert.deepEqual(await cards.locator('.weapon-mods .card-attr-val').allTextContents(),['15%','15%','10%','40']);
    const geometry = {};
    geometry.annotated = await checkGrid(917);
    await page.screenshot({path: path.join(output, 'inventory-917.png')});
    assert.equal(await page.locator('.build-identity-bar .core-pill-item').count(), 0);
    assert.equal(await page.locator('.build-tab.active .core-pill-item').count(), 6);
    assert.equal(await page.locator('.is-gear-card img.inventory-item-image').count(), 6);
    assert.equal(await page.locator('.is-gear-card.q-exotic .inventory-emblem').count(), 0);
    assert.equal(await page.locator('.is-gear-card.q-gear_set .inventory-emblem').count(), 4);
    assert.equal(await page.locator('.linked-talents').count(), 0);
    assert.equal(await page.locator('.kpi-card').first().locator('.kpi-delta').count(), 0);
    assert.ok(await page.locator('.kpi-card').nth(1).locator('.kpi-delta').count() >= 3);
    geometry.desktop = await checkGrid(1440);
    await page.screenshot({path: path.join(output, 'desktop-1440.png')});
    geometry.wide = await checkGrid(1920);
    await page.screenshot({path: path.join(output, 'desktop-1920.png')});
    await page.setViewportSize({width: 1440, height: 960});
    const dynamicTalent = page.getByRole('group', {name: '突袭者赌注状态'});
    assert.deepEqual(await dynamicTalent.locator('button').allTextContents(), ['禁用', '实战', '满层']);
    const dps = () => page.locator('.kpi-card').first().locator('.kpi-burst b').first().innerText();
    const magazineTotal=()=>metrics.locator('tr').filter({has:page.getByText('弹匣理论总伤',{exact:true})}).locator('b').first().textContent();
    const baselineMagazine=await magazineTotal();
    const baselineBurst = await dps();
    await dynamicTalent.getByText('禁用').click(); await idle();
    assert.notEqual(await dps(), baselineBurst);
    assert.notEqual(await magazineTotal(),baselineMagazine);
    await dynamicTalent.getByText('满层').click(); await idle();
    assert.equal(await dps(), baselineBurst);
    assert.equal(await magazineTotal(),baselineMagazine);
    await dynamicTalent.getByText('实战').click();
    const actum = page.locator('.talent-row').filter({hasText: '谢幕'});
    assert.equal(await actum.locator('.talent-mode-seg, button').count(), 0);
    assert.deepEqual(await actum.locator('.td2-calculator-tag').allInnerTexts(), ['不计入伤害计算']);
    // Cards in the A layout close every side, so the active build's corner dots sit on a drawn frame.
    for (const selector of ['.build-tab.active', '.talent-row', '.kpi-card', '.chart-box']) {
      const widths = await page.locator(selector).first().evaluate(n => ['Top', 'Right', 'Bottom', 'Left'].map(side => parseFloat(getComputedStyle(n)['border' + side + 'Width'])));
      assert.ok(widths.slice(0, 3).every(w => w >= 1), selector + ' borders ' + widths);
    }
    const activeOff = page.locator('.talent-row').filter({has: dynamicTalent});
    await dynamicTalent.getByText('禁用').click();
    assert.equal(await activeOff.locator('.talent-row-name').evaluate(n => getComputedStyle(n).textDecorationLine), 'none');
    await dynamicTalent.getByText('实战').click();
    const armor = page.getByRole('spinbutton', {name: '装甲比例（0 到 100）'});
    const originalGrid = await gridRows.first().allTextContents();
    await armor.fill('35'); await armor.press('Tab');
    assert.equal(await page.locator('[data-sim=runStatusText]').innerText(),'计算中…');
    assert.equal(await page.locator('[data-sim=btnRetrySim]').isHidden(), true);
    await idle();
    assert.notDeepEqual(await gridRows.first().allTextContents(), originalGrid);
    assert.equal(await page.locator('.single-shot-over-health').count(),0);
    assert.equal(await page.locator('.npc-inline-bar input[type=range]').inputValue(), '35');
    const armorRatioSlider = page.getByRole('slider', {name:'装甲占比'});
    await armorRatioSlider.focus();
    for (let i=0; i<3; i++) await page.keyboard.press('ArrowRight');
    assert.equal(await armor.inputValue(), '38');
    assert.ok(await armorRatioSlider.evaluate(el => document.activeElement === el));
    await field('靶子类型').selectOption('npc');
    const difficulty = field('难度'), escalation = field('恶化变量'), archetypes = field('代表兵种');
    assert.deepEqual(await difficulty.locator('option').allTextContents(), ['一般', '困难', '挑战', '英雄', '大师', '传奇']);
    assert.equal(await field('人数').inputValue(), '4');
    assert.match(await page.locator('.npc-meta-line').innerText(), /生命值 .+ · 装甲 .+ · 71%装甲：29%生命值/);
    assert.deepEqual(await page.getByRole('group',{name:'老练度'}).locator('button').allTextContents(),['一般','老练','精英','具名']);
    const namedRole=page.getByRole('group',{name:'老练度'}).getByRole('button',{name:'具名',exact:true});
    await difficulty.selectOption('5');
    await namedRole.click();
    assert.match(await page.locator('.npc-meta-line').innerText(), /白牙标准具名 · 生命值 4\.69M · 装甲 61\.03M · 93%装甲：7%生命值/);
    await archetypes.selectOption('tank');
    assert.match(await page.locator('.npc-meta-line').innerText(), /白牙标准具名 · 生命值 10\.36M · 装甲 0 · 可破坏装甲板 41\.44M \[头盔 · 按生命值伤害估算\]/);
    await page.locator('.npc-inline-bar').screenshot({path:path.join(output,'legendary-named.png')});
    await archetypes.selectOption('heavy');
    assert.ok(await namedRole.isDisabled());
    assert.match(await namedRole.getAttribute('title'),/缺少可核实的白牙标准具名/);
    assert.equal(await page.getByRole('group',{name:'老练度'}).getByRole('button',{name:'精英'}).getAttribute('aria-pressed'),'true');
    await difficulty.selectOption('4');
    assert.ok(await namedRole.isEnabled());
    await archetypes.selectOption('assault');
    await escalation.selectOption('4');
    const before = await escalation.boundingBox();
    await difficulty.selectOption('3');
    assert.ok(await escalation.isDisabled());
    assert.equal(Math.round((await escalation.boundingBox()).x), Math.round(before.x));
    await difficulty.selectOption('4');
    const validRoles = {};
    for (const id of await archetypes.locator('option').evaluateAll(opts => opts.map(o => o.value))) {
      await archetypes.selectOption(id);
      validRoles[id] = await page.locator('.npc-role-seg button:enabled').count();
    }
    assert.equal(Object.keys(validRoles).length, 7);
    assert.equal(Object.values(validRoles).reduce((n, v) => n + v, 0), 23);
    await archetypes.selectOption({label:'战争猎犬'});
    assert.match(await page.locator('.npc-meta-line').innerText(), / · 无原生爆头判定$/);
    assert.equal(await page.locator('.npc-meta-line .badge').count(),0);
    await archetypes.selectOption('tank'); await idle();
    assert.match(await page.locator('.npc-meta-line').innerText(), /可破坏装甲板 .+ \[头盔 · 按生命值伤害估算\]/);
    const npcKills = await page.locator('.kpi-kills b').allTextContents();
    const killTable = metrics.locator('tr').filter({has: page.getByText('击杀',{exact:true})});
    assert.deepEqual(npcKills, await killTable.locator('b').allTextContents());
    assert.ok(npcKills.every(n=>/^\d+$/.test(n)));
    await archetypes.selectOption('assault'); await difficulty.selectOption('1'); await field('人数').selectOption('1');
    await page.getByRole('group',{name:'老练度'}).getByRole('button',{name:'一般',exact:true}).click();
    await idle();
    const orange = page.locator('.single-shot-over-health');
    assert.ok(await orange.count()>0,'A theoretical volley above the unarmored NPC health bar should turn orange');
    assert.ok(await orange.first().evaluate(el=>{
      const sample=document.createElement('span');
      sample.style.color='var(--td2-orange)';
      el.parentElement.append(sample);
      const same=getComputedStyle(el).color===getComputedStyle(sample).color;
      sample.remove();
      return same;
    }));
    await field('靶子类型').selectOption('invincible');
    await page.locator('.build-tab-main').nth(1).click();
    // The following schematic and holstering cases require a regular FAMAS and a brand chest.
    await importBuild(require('../../tests/fixtures/damage-simulator/wiki-loadouts/high-end.json'));
    const weapon = page.locator('[data-slot="primary"]');
    const auxiliary = page.locator('[data-slot="secondary"]');
    const sidearmCard = page.locator('[data-slot="sidearm"]');
    const calculation = page.getByRole('combobox',{name:'计算武器'});
    await weapon.click();
    const weaponList=drawer.locator('.picker-list');
    const search=drawer.getByRole('searchbox');
    for (const q of ['圣艾尔莫引擎','sheng ai er mo yin qing','SAEMYQ','圣ai尔mo引擎',"St. Elmo's Engine"]) {
      await search.fill(q); assert.equal(await weaponList.locator('.picker-item-name').first().innerText(),'圣艾尔莫引擎');
    }
    await search.fill('fA mas 2010'); assert.equal(await weaponList.locator('.picker-item-name').first().innerText(),'FAMAS 2010');
    await search.fill('');
    const weaponColumns=()=>weaponList.locator('.navbox-grid').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
    const originalViewport=page.viewportSize();
    await page.setViewportSize({width:1439,height:1253});
    assert.equal(await weaponColumns(),4);
    assert.ok(await weaponList.locator('.picker-item').evaluateAll(items=>items.length>4 && items.every(item=>item.textContent===item.getAttribute('aria-label'))));
    await weaponList.screenshot({path:path.join(output,'weapon-picker-four.png')});
    await page.setViewportSize({width:390,height:844});
    assert.equal(await weaponColumns(),2);
    await page.setViewportSize(originalViewport);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    const selectWeapon = async (card, name) => {
      if (await card.count()) await card.click();
      else await page.getByRole('button',{name:card === auxiliary ? '启用2号位' : '启用3号位'}).click();
      await drawer.getByRole('searchbox').fill(name);
      const match = drawer.locator('.picker-item').filter({has: page.getByText(name, {exact: true})}).first();
      await match.scrollIntoViewIfNeeded();
      assert.ok(await match.locator('.inventory-item-image').evaluate(async image => {
        await image.decode();
        const frame=image.closest('.td2-weapon-art-window') ?? image;
        return frame.clientWidth > 0 && frame.clientHeight > 0 && image.clientWidth > 0;
      }), name+' 缩略图应有可见尺寸');
      await match.click();
      await page.locator('[data-sim=btnCloseDrawer]').click();
    };
    const results = async () => {
      await idle();
      return page.locator('.kpi-card').nth(1).locator('.kpi-dps b').innerText();
    };
    const original = await results();
    await selectWeapon(auxiliary, 'GR9');
    assert.equal(await results(), original);
    assert.equal(await page.locator('.linked-talents').count(), 0);
    await selectWeapon(sidearmCard, '鞭挞');
    assert.match(await page.locator('.linked-talents').innerText(), /比装弹快/);
    assert.equal(await page.locator('.linked-talents').getByText('鞭挞',{exact:true}).count(),0);
    await results();
    const linked = page.locator('.linked-talents .talent-mode-seg');
    const cardStyle = card => card.evaluate(row => ['.talent-row-top','.talent-row-icon','.talent-row-name','.talent-row-note','.talent-mode-seg button'].map(selector => {
      const style = getComputedStyle(row.querySelector(selector));
      return [style.fontSize,style.fontWeight,style.lineHeight,style.padding,style.alignItems];
    }));
    assert.deepEqual(await cardStyle(page.locator('.linked-talents .talent-row').first()),
      await cardStyle(page.locator('.talent-control-list .talent-row').filter({has:page.locator('.talent-mode-seg')}).first()));
    await linked.getByRole('button', {name:'禁用',exact:true}).click(); await idle();
    assert.equal(await page.locator('.kpi-card').nth(1).locator('.kpi-dps b').innerText(), original);
    await linked.getByRole('button', {name:'启用',exact:true}).click(); await idle();
    assert.equal(await linked.getByRole('button', {name:'启用'}).getAttribute('aria-pressed'),'true');
    await linked.getByRole('button', {name:'禁用'}).click(); await idle();
    await weapon.click(); await drawer.getByRole('searchbox').fill('圣艾尔莫引擎');
    assert.equal(await drawer.locator('.picker-item').count(), 0);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    await sidearmCard.click(); await page.locator('[data-sim=slotDrawerActions]').getByRole('button', {name: '卸下随身武器'}).click();
    await page.locator('[data-sim=btnCloseDrawer]').click(); assert.equal(await results(), original);
    const primaryOnly = await exportBuild();
    await weapon.click();
    assert.equal(await drawer.locator('.picker-toolbar option[value="Pistol"]').count(),0);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    await page.getByRole('button',{name:'启用3号位'}).click();
    assert.deepEqual(await drawer.locator('.picker-toolbar select').first().locator('option').evaluateAll(opts=>opts.map(o=>o.value)),['ALL','Pistol']);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    await selectWeapon(sidearmCard, 'X-45');
    await selectWeapon(auxiliary, '测试对象');
    const namedTalent = auxiliary.locator('.card-footer-stack .is-perfect-name');
    assert.equal(await namedTalent.innerText(),'完美同步伤害');
    assert.equal(await namedTalent.evaluate(e=>getComputedStyle(e).color),'rgb(254, 169, 0)');
    assert.equal(await results(),original);
    await calculation.selectOption('secondary'); assert.notEqual(await results(),original);
    assert.deepEqual(await cards.locator('.weapon-slot-number').evaluateAll(imgs => imgs.map(img => img.closest('[data-slot]').dataset.slot)), ['primary','secondary','sidearm']);
    await page.getByRole('button',{name:'停用2号位'}).click();
    assert.equal(await calculation.inputValue(),'primary');
    assert.equal(await auxiliary.count(),0);
    await page.getByRole('button',{name:'启用2号位'}).click();
    assert.match(await auxiliary.innerText(), /测试对象/);
    await calculation.selectOption('secondary');
    assert.equal(await auxiliary.evaluate(e=>e.classList.contains('is-active-weapon')),true);
    await calculation.selectOption('sidearm'); assert.notEqual(await results(),original);
    assert.match(await sidearmCard.innerText(),/X-45/);
    await calculation.selectOption('primary'); assert.equal(await results(),original);
    await importBuild(primaryOnly);
    await weapon.click();
    assert.equal(await drawer.locator('.quick-chips button').count(), 0);
    assert.equal(await drawer.getByLabel('武器专精等级数值').inputValue(), '30');
    const protoButton = drawer.getByRole('button', {name: '原型', exact: true});
    await protoButton.click();
    const db = await (await page.request.get(new URL('/data/prototypes.json', url).href)).json();
    const layout = name => Object.keys(db.layouts).find(uid => db.layouts[uid].name.en === name);
    const chooseLayout = name => drawer.locator('.hud-section').filter({has: page.getByRole('heading', {name: '示意图', exact: true})})
      .locator('select').first().selectOption(layout(name));
    await chooseLayout('Knightfall');
    const numericTargets = drawer.locator('.proto-step-card').first().locator('.proto-slot-choice:not(.is-skip-btn)');
    assert.equal(await numericTargets.count(),3);
    assert.match(await numericTargets.first().innerText(),/主属性 1/);
    assert.match(await numericTargets.last().innerText(),/次属性 3/);
    assert.match(await drawer.locator('.proto-step-head').first().innerText(),/原型范围的 80%/);
    await drawer.locator('.is-skip-btn').click();
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.ok(await weapon.locator('.card-schematic-mark').count() > 0);
    const chest = page.locator('.is-gear-card[data-slot="chest"]');
    const ordinaryArt=await artGeometry(chest);
    await chest.click(); await checkDrawerAlignment(); await protoButton.click(); await checkDrawerAlignment();
    await chooseLayout('Optimizer');
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.deepEqual(await artGeometry(chest),ordinaryArt,'Brand and item artwork must stay fixed when an augment appears');
    const chestRows = chest.locator('.card-item-details .card-attr-row');
    assert.equal(await chestRows.count(), 6);
    assert.deepEqual(await chestRows.evaluateAll(rows => rows.map(r => r.classList.contains('is-schematic-row'))),
      [false, false, false, false, true, true]);
    assert.match(await chestRows.nth(3).locator('.card-attr-icon').getAttribute('src'), /mod/i);
    assert.equal(await chest.locator('.card-identity > .is-proto').count(), 1);
    assert.equal(await chest.locator('.card-item-details .is-talent').count(), 1);
    geometry.sixAttributes = await checkGrid(1440);
    await chest.screenshot({path: path.join(output,'armor-schematic.png')});
    for (const width of [390, 917, 1100, 1121, 1280]) await checkGrid(width);
    await page.setViewportSize({width:1440,height:960});
    await chest.click(); await chooseLayout('Jackpot');
    const skips = drawer.locator('.is-skip-btn');
    await skips.nth(1).click(); await skips.first().click();
    assert.equal(await drawer.locator('.proto-step-card.is-skipped').count(), 2);
    await chooseLayout('Talent: Glass Cannon');
    await page.locator('[data-sim=btnCloseDrawer]').click();
    const applied = await results();
    await chest.click(); await drawer.locator('.is-skip-btn').click();
    await page.screenshot({path: path.join(output, 'prototype-drawer.png')});
    await page.locator('[data-sim=btnCloseDrawer]').click();
    await idle();
    geometry.prototype = await checkGrid(1440);
    const skipped = await page.locator('.kpi-card').nth(1).locator('.kpi-dps b').innerText();
    assert.notEqual(applied, skipped, 'Applying or skipping the Glass Cannon replacement must change actual DPS');
    const marked = weapon.locator('.is-schematic-row').first();
    await marked.scrollIntoViewIfNeeded();
    await weapon.screenshot({path: path.join(output, 'weapon-schematic.png')});
    const markAlignment = await marked.evaluate(row => {
      const icon = row.querySelector('.card-attr-icon'), ordinary = row.parentElement.querySelector('.card-attr-row:not(.is-schematic-row) .card-attr-icon');
      return icon && ordinary && Math.abs(icon.getBoundingClientRect().left - ordinary.getBoundingClientRect().left) < 1 &&
        row.querySelector('.card-schematic-mark').getBoundingClientRect().right <= icon.getBoundingClientRect().left;
    });
    assert.equal(markAlignment, true);
    const kpis = await page.locator('.kpi-card').allTextContents();
    const initialCard = await chest.innerText();
    const exportedBuild = await exportBuild();
    assert.equal(exportedBuild.weapons.primary.prototype.layout.targets['replaceValues:0'], 'skip');
    assert.equal(exportedBuild.gear.chest.prototype.layout.skipTalent, true);
    await importBuild(exportedBuild);
    assert.deepEqual(await page.locator('.kpi-card').allTextContents(), kpis);
    assert.equal(await chest.innerText(), initialCard);
    await chest.click(); assert.equal(await drawer.locator('.proto-step-card.is-skipped').count(), 1);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    const activeTalentImages = page.locator('.talent-row img.talent-row-icon');
    assert.ok(await activeTalentImages.count() > 0);
    assert.equal(await activeTalentImages.evaluateAll(imgs => imgs.some(i => i.src.endsWith('TD2-UI-TalentSlot-Icon.png'))), false);
    // Import actual crafted item UIDs and exercise both schematic skip forms.
    const talentDisplay = JSON.parse(await bytes('talent-display'));
    for (const [uid, def] of Object.entries(catalog.combat.talents)) {
      if (!def.tooltip) continue;
      const text = formatTalentTooltip({talentDisplay}, {uid, tooltip: def.tooltip});
      assert.doesNotMatch(text, /\{\d+\}/, def.name);
      if (def.name === '满溢' || def.name === '完美满溢') {
        assert.match(text, def.name === '满溢' ? /3 次/ : /2 次/);
        assert.match(text, /100%/);
      }
    }
    const assets = JSON.parse(await bytes('assets-manifest'));
    const armorOptions = assets.armorPicker.flatMap(group => group.rows);
    const members = armorOptions.flatMap(option => option.members);
    const {grantOptions} = await import('../../simulator/catalog.mjs');
    const selectable = Object.entries(catalog.combat.items).filter(([uid,item]) => {
      if (item.name.includes('复制品')) return false;
      if (item.quality !== 'Orange' || !['chest','backpack'].includes(item.slot) || item.rule.id.startsWith('named:')) return true;
      const {choice,fixed} = grantOptions(catalog,uid,item.quality);
      return choice.length || fixed.length;
    });
    assert.deepEqual(members.sort(), selectable.map(([uid])=>uid).sort());
    const {defaultGear} = await import('../../simulator/loadout.mjs');
    for (const option of armorOptions.filter(option => option.members.length > 1)) {
      const build = structuredClone(liveInput.builds[0]);
      const config = defaultGear(bound,option.uid);
      const item = bound.combat.items[option.uid];
      const choices = bound.combat.grants[option.uid]?.[item.quality+'Choice'];
      if (choices?.length) config.talent = choices[0];
      const damage = uid => {
        build.gear[option.slot] = {...config,uid};
        return api.simulate(bound,build,liveInput.scenario).curves;
      };
      const expected = damage(option.uid);
      for (const uid of option.members) assert.deepEqual(damage(uid), expected, item.name + ' ' + uid);
    }
    const grants = new Set(Object.values(catalog.combat.grants).flatMap(group =>
      Object.entries(group).filter(([key]) => key !== 'specialization').flatMap(([, values]) => values)));
    for (const set of Object.values(catalog.combat.sets)) for (const effect of set.effects)
      if (effect.value === null) grants.add(effect.id.split('_').at(-1).toUpperCase());
    const gearTalents = [...grants].filter(uid => catalog.combat.talents[uid]);
    const missingIcons = gearTalents.filter(uid => !assets.talents[uid]);
    assert.deepEqual(missingIcons, ['B00501356A46875E00037922C2B385C7']);
    assert.equal(assets.talents[missingIcons[0]], null);
    assert.ok(!assets.talentsByName[catalog.combat.talents[missingIcons[0]].name]);
    assert.ok(catalog.weapons.every(weapon => assets.weapons[weapon.uid]));
    assert.ok(Object.keys(catalog.combat.sets).every(id => assets.sets[id]));
    assert.ok(Object.keys(catalog.combat.items).every(uid => assets.gear[uid]));
    const build = structuredClone(exportedBuild);
    const gunUid = '075801E25E2064B600034FD198645AE1', maskUid = '4CDCE5B25B3628A30000D121D846C1F9';
    build.weapons.primary = prototypeEntry(view, gunUid, api.prototypeOptions, layout('Knightfall'), {'replaceValues:0': 'skip'});
    build.gear.mask = prototypeEntry(view, maskUid, api.prototypeOptions, layout('Jackpot'), {'replace:0': 'skip'});
    build.talents = [];
    await importBuild(build);
    const nativePrototype = await exportBuild();
    assert.deepEqual(nativePrototype.weapons.primary.prototype.layout.targets, {'replaceValues:0':'skip'});
    assert.deepEqual(nativePrototype.gear.mask.prototype.layout.targets, {'replace:0':'skip'});
    await importBuild(nativePrototype);
    assert.match(await weapon.innerText(), /黑暗/);
    assert.match(await weapon.innerText(), /原型/);
    const mask = page.locator('.is-gear-card[data-slot="mask"]');
    assert.equal(await mask.locator('.wiki-card-title').innerText(), '临时制作');
    await mask.click(); assert.equal(await drawer.locator('.proto-step-card.is-skipped').count(), 1);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    await chest.click();
    await drawer.getByRole('group', {name: '品质切换'}).getByRole('button', {name: '顶级', exact: true}).click();
    assert.deepEqual(await drawer.locator('.picker-toolbar select option').allTextContents(),
      ['全部分类','品牌套装','装备组','具名装备','奇特装备']);
    await drawer.getByRole('combobox',{name:'防具分类'}).selectOption('brands');
    for (const q of ['Fenris Group AB','fen li si','芬li斯','fls']) {
      await drawer.getByRole('searchbox').fill(q);
      assert.equal(await drawer.locator('.picker-item-name').first().innerText(),'芬里斯集团公司');
    }
    await drawer.getByRole('searchbox').fill('芬里斯');
    assert.deepEqual(await drawer.locator('.picker-item-name').allTextContents(), ['芬里斯集团公司']);
    await drawer.locator('.picker-item').click();
    assert.equal(await drawer.locator('.talent-slot select option').count(),25);
    await drawer.getByRole('searchbox').fill('近距离');
    assert.deepEqual(await drawer.locator('.picker-item-name').allTextContents(), ['霸主军备公司']);
    await drawer.getByRole('searchbox').fill('女皇国际');
    await drawer.locator('.picker-item').filter({has: page.getByText('女皇国际', {exact:true})}).first().click();
    const coreEditor = drawer.locator('.roll-editor-row').filter({has: page.locator('option[value="core_skill_tier"]')}).first();
    assert.equal(await coreEditor.locator('select').inputValue(),'core_skill_tier');
    assert.equal(await coreEditor.locator('input[type=number]').inputValue(),'1.0');
    const baseSection = drawer.locator('.hud-section.quality-frame').first();
    const coreSelect = baseSection.locator('.editor-choice select').first();
    const coreNumber = baseSection.locator('input[type=number]').first();
    const baseTypes = () => baseSection.locator('.editor-choice select').evaluateAll(selects =>
      selects.map(s => s.selectedOptions[0]?.textContent));
    const plugin = baseSection.locator('select').filter({has: page.getByRole('option',{name:/防具插件槽 1/})});
    const pluginValue = baseSection.locator('.roll-editor-row').filter({has:page.getByRole('option',{name:/防具插件槽 1/})}).locator('input[type=number]');
    await coreSelect.selectOption({label:'装甲'});
    await coreNumber.fill('55000'); await coreNumber.dispatchEvent('change');
    const nativeMod = await plugin.locator('option').filter({hasText:'暴击伤害'}).getAttribute('value');
    await plugin.selectOption(nativeMod);
    await pluginValue.fill('7'); await pluginValue.dispatchEvent('change');
    const beforeUpgrade = await baseTypes();
    await protoButton.click();
    assert.deepEqual(await baseTypes(),beforeUpgrade);
    assert.equal(await coreNumber.inputValue(),'255001');
    assert.equal(await plugin.inputValue(),nativeMod);
    assert.equal(await pluginValue.inputValue(),'7');
    await coreSelect.selectOption({label:'技能分阶'});
    const activeTalentSelect = baseSection.locator('.talent-slot select');
    await activeTalentSelect.selectOption({label:'抹灭性破坏'});
    await drawer.getByRole('button',{name:'顶级',exact:true}).click();
    assert.equal(await coreNumber.inputValue(),'1.0');
    assert.equal(await plugin.inputValue(),nativeMod);
    assert.equal(await pluginValue.inputValue(),'7');
    assert.equal(await activeTalentSelect.locator('option:checked').textContent(),'抹灭性破坏');
    assert.equal(await drawer.getByText('恢复默认满值词条',{exact:true}).count(),0);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.equal(await chest.locator('.card-attr-row').filter({hasText:'技能分阶'}).locator('.card-attr-val').innerText(),'1.0');
    assert.ok((await chest.locator('.card-attr-val').allTextContents()).includes('7%'));
    await idle();
    await chest.click();
    await drawer.getByRole('searchbox').fill('平等之人');
    await drawer.locator('.picker-item').filter({has:page.getByText('平等之人',{exact:true})}).click();
    const fixedName = drawer.locator('.talent-slot .is-perfect-name');
    assert.match(await fixedName.innerText(),/完美抹除/);
    await checkDrawerAlignment();
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.equal(await chest.locator('.card-footer-stack .is-perfect-name').innerText(),'完美抹除');
    const knees = page.locator('.is-gear-card[data-slot="kneepads"]');
    await knees.click();
    await drawer.getByRole('combobox',{name:'防具分类'}).selectOption('brands');
    await drawer.getByRole('searchbox').fill('电力');
    await drawer.locator('.picker-item').click();
    assert.equal(await page.locator('[data-sim=slotDrawerTitle]').innerText(),'电力');
    await drawer.getByRole('combobox',{name:'防具分类'}).selectOption('named');
    await drawer.getByRole('searchbox').fill('雪花机');
    assert.deepEqual(await drawer.locator('.picker-item-name').allTextContents(), ['雪花机']);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    await chest.click(); await protoButton.click(); await checkDrawerAlignment();
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.equal(await chest.locator('.card-footer-stack .is-perfect-name').innerText(),'完美抹除');
    for (const gear of await page.locator('.is-gear-card').all()) {
      await gear.click();
      await drawer.getByRole('combobox',{name:'防具分类'}).selectOption('brands');
      await drawer.getByRole('searchbox').fill('临时制作');
      const item=drawer.locator('.picker-item');
      assert.equal(await item.count(),1);
      await item.scrollIntoViewIfNeeded();
      assert.match(await item.locator('.picker-navigation-icon').getAttribute('src'),/TD2-Gear-Improvised-Icon/);
      await item.click();
      await page.locator('[data-sim=btnCloseDrawer]').click();
      assert.equal(await gear.locator('.inventory-emblem,.picker-navigation-icon').count(),0);
      await gear.locator('.inventory-item-image').evaluate(img=>img.decode());
    }
    await checkGrid(917);
    await idle();
    await page.setViewportSize({width:1440,height:960});
    await page.locator('[data-sim=btnPresets]').click();
    const presetNames = await page.locator('.preset-card-title').allTextContents();
    for (const [i, name] of presetNames.entries()) {
      if (i) await page.locator('[data-sim=btnPresets]').click();
      await page.locator('.preset-card').filter({has: page.locator('.preset-card-title', {hasText:name})})
        .getByRole('button', {name:'替换当前配装', exact:true}).click(); await idle();
      for (const tab of await page.locator('.build-tab-main').all()) {
        await tab.click();
        await checkGrid(1440);
        assert.equal(await page.locator('.slot-card img[src$="TD2-UI-TalentSlot-Icon.png"], .talent-row img[src$="TD2-UI-TalentSlot-Icon.png"]').count(), 0, name);
        await page.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
      }
    }
    await assertNoStorage(page);
    await page.locator('[data-sim=btnResetDefault]').click(); await idle();
    await page.goto(new URL('?view=wiki',url).href); await idle();
    geometry.wikiPreview = [];
    for (const width of [390,768,1024,1280,1440,1920,2560]) {
      await checkGrid(width);
      await page.waitForFunction(() => [...document.querySelectorAll('.chart-stage')].every(e =>
        e.firstElementChild?.viewBox.baseVal.width === e.clientWidth));
      const sample = await page.locator('.workbench').evaluate(el => {
        const root = el.closest('.td2-simulator'), article = root.parentElement;
        const left = el.querySelector('.pane-loadout'), right = el.querySelector('.pane-analysis');
        const chart = right.querySelector('.chart-stage svg');
        const svgBounds = chart.getBoundingClientRect();
        const bounds = [...chart.querySelectorAll('text')].map(e=>e.getBoundingClientRect());
        const collisions = bounds.some((a,i)=>bounds.slice(i+1).some(b =>
          a.left<b.right-1 && a.right>b.left+1 && a.top<b.bottom-1 && a.bottom>b.top+1));
        return {viewport:innerWidth,article:article.clientWidth,root:root.clientWidth,left:left.clientWidth,right:right.clientWidth,
          columns:right.getBoundingClientRect().top >= left.getBoundingClientRect().bottom-1 ? 1 : 2,
          chart:svgBounds.width, tick:parseFloat(getComputedStyle(chart.querySelector('text')).fontSize)*chart.getScreenCTM().a,
          clipped:bounds.some(b=>b.left<svgBounds.left-1 || b.right>svgBounds.right+1),collisions,
          overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
      });
      assert.equal(sample.columns,sample.root >= 1100 ? 2 : 1);
      assert.ok(!sample.clipped && !sample.collisions && sample.tick >= 11 && sample.overflow <= 1, JSON.stringify(sample));
      geometry.wikiPreview.push(sample);
      if ([390,1280,1920].includes(width)) {
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.screenshot({path:path.join(output,'wiki-'+width+'.png')});
      }
      if (width===1280) await page.locator('.chart-box').first().screenshot({path:path.join(output,'chart-1100.png')});
    }
    await page.setViewportSize({width:1440,height:960});
    assert.equal(Math.round((await page.locator('#td2-damage-simulator').boundingBox()).width),1130);
    await page.screenshot({path:path.join(output,'wiki-article-1130.png')});
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body,'::before').backgroundImage),
      'radial-gradient(120% 70% at 100% 0%, rgb(58, 61, 66) 0%, rgb(34, 36, 40) 45%, rgb(22, 22, 22) 100%)');
    assert.equal(await page.locator('.td2-calculator > .td2-simulator').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
    const longName = page.locator('.card-attr-name.td2-name-window').filter({hasText:'对离开掩体目标的伤害'}).first();
    const moving = () => longName.evaluate(el=>el.firstElementChild.getAnimations().length);
    await page.waitForFunction(()=>[...document.querySelectorAll('.card-attr-name .td2-name-motion')]
      .some(el=>el.textContent==='对离开掩体目标的伤害' && el.getAnimations().length));
    assert.equal(await moving(),1);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>![...document.querySelectorAll('.card-attr-name .td2-name-motion')].some(el=>el.getAnimations().length));
    assert.equal(await longName.evaluate(el=>getComputedStyle(el).overflowX),'auto');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.getByRole('button',{name:/国土战略局手表/}).click();
    assert.equal(await drawer.getByRole('button',{name:'50',exact:true}).count(),0);
    await drawer.getByRole('button',{name:'全部清零',exact:true}).click();
    const watchRow = drawer.locator('.roll-editor-row').filter({hasText:'稳定度'});
    const watchPoints = watchRow.getByRole('spinbutton');
    await watchPoints.fill('25'); await watchPoints.dispatchEvent('change');
    assert.match(await watchRow.innerText(),/5\.0%/);
    assert.equal(await watchRow.getByRole('slider').evaluate(el=>el.style.getPropertyValue('--range-fill')),'50%');
    await drawer.getByRole('button',{name:'一键满级',exact:true}).click();
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.equal(await page.locator('.mini-card-val').getByText('SHD 1000+',{exact:true}).count(),1);
    await page.locator('.is-gear-card[data-slot="gloves"]').click();
    assert.equal(await drawer.locator('.q-gear_set .segmented button.active').textContent(),'装备组');
    await protoButton.click();
    const augment = drawer.locator('.is-proto-section').filter({has:page.getByRole('heading',{name:'原型独立强化槽'})}).locator('select');
    await augment.selectOption({label:'混合体'});
    const augmentLevel = drawer.getByRole('slider',{name:'强化等级'});
    await augmentLevel.focus();
    await page.keyboard.press('End');
    for (let i=0; i<3; i++) await page.keyboard.press('ArrowLeft');
    assert.equal(await augmentLevel.inputValue(),'7');
    assert.ok(await augmentLevel.evaluate(el=>document.activeElement===el));
    assert.equal(await drawer.locator('.proto-talent-preview b').count(), 0);
    await page.keyboard.press('End');
    assert.equal(await drawer.getByText('效率后最终面板值',{exact:true}).count(),0);
    assert.equal(await drawer.getByPlaceholder('使用配装值').count(),0);
    assert.equal(await drawer.locator('.augment-level-details table').count(), 0);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    const hybrid = page.locator('.talent-row.is-q-proto').filter({has:page.getByRole('group',{name:'混合体开关'})});
    assert.equal(await hybrid.locator('b.num, .talent-row-heading .muted').count(),0);
    const primaryValue = hybrid.locator('.talent-row-note .proto-hl-orange').first();
    const enabledAmount = await primaryValue.innerText();
    assert.ok(parseFloat(enabledAmount)>0);
    await hybrid.getByRole('button',{name:'禁用'}).click();
    assert.equal(parseFloat(await primaryValue.innerText()),0);
    await hybrid.getByRole('button',{name:'启用'}).click();
    assert.equal(await primaryValue.innerText(),enabledAmount);
    await page.locator('.is-gear-card[data-slot="gloves"]').click();
    await page.locator('[data-sim=slotDrawerActions]').getByRole('button',{name:'卸下此部位'}).click();
    assert.equal(await page.locator('[data-sim=slotDrawerActions] button').count(),0);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    const vacant = page.getByRole('button',{name:'选择手套',exact:true});
    assert.equal(await vacant.innerText(),'');
    assert.equal(await vacant.locator('.vacant-slot-lines path').count(),1);
    assert.equal(await vacant.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0.196)');
    await page.locator('[data-sim=btnResetDefault]').click(); await idle();
    await page.setViewportSize({width:1010,height:967});
    const teamPanel=page.locator('[data-sim=teamPanel] details');
    assert.equal(await teamPanel.locator('summary').innerText(), '队友增益与敌方减益');
    assert.equal(await teamPanel.evaluate(n => n.open), false);
    await teamPanel.locator('summary').click();
    assert.equal(await teamPanel.getByRole('group', {name:/投机取巧/}).count(), 1);
    const teamModes=teamPanel.getByRole('group',{name:/地面控制/});
    await teamModes.getByRole('button').nth(1).click();
    await teamModes.getByRole('button',{name:'关闭'}).click();
    assert.ok(await teamPanel.evaluate(el=>el.open));
    assert.ok(await teamModes.getByRole('button',{name:'关闭'}).evaluate(el=>el===document.activeElement));
    assert.equal(await teamModes.getByRole('button',{name:'关闭'}).getAttribute('aria-pressed'),'true');
    const nearBand=teamPanel.getByRole('checkbox').first();
    await nearBand.check(); await nearBand.uncheck();
    const teamControl=key=>teamPanel.locator('[data-team-control="'+key+'"]');
    const outOfCover=async()=>parseFloat(await page.locator('.stat-cell').filter({hasText:'对离开掩体目标的伤害'}).locator('.stat-val').innerText());
    const baseOoc=await outOfCover();
    for (const [key,delta] of [['fieldGeneral-base',30],['fieldGeneral-chest',45],['startling-on',75],['demolitionist-on',80]]){
      await teamControl(key).click();
      assert.equal(await teamControl(key).getAttribute('aria-pressed'),'true');
      assert.ok(Math.abs(await outOfCover()-baseOoc-delta)<.01,key);
    }
    for (const key of ['fieldGeneral','startling','demolitionist']) await teamControl(key+'-off').click();
    assert.equal(await outOfCover(),baseOoc);
    await teamControl('patriot-backpack').click();
    assert.equal(await teamControl('patriot-base').getAttribute('aria-pressed'),'false');
    await teamControl('patriot-off').click();
    await idle();
    assert.ok(await teamPanel.evaluate(el=>el.open));
    await teamPanel.locator('summary').click();
    const ratio=page.getByRole('slider',{name:'装甲占比'});
    await ratio.focus(); await ratio.press('End');
    assert.equal(await ratio.evaluate(el=>el.style.getPropertyValue('--range-fill')),'100%');
    const corrections=page.locator('[data-sim=statsPanel] details').filter({has:page.getByText(/^额外属性补正/)});
    await corrections.locator('summary').click();
    assert.doesNotMatch(await corrections.innerText(), /null/);
    assert.equal(await corrections.getByRole('spinbutton',{name:'装弹速度 (%)'}).count(),0);
    const efficiencyInput=corrections.getByRole('spinbutton',{name:'强化效率 (%)'});
    await efficiencyInput.fill('20'); await efficiencyInput.dispatchEvent('change');
    const breakdown=page.locator('[data-sim=statsPanel] > section > details').filter({has:page.locator(':scope > summary', {hasText:'属性分类明细'})});
    assert.equal(await breakdown.locator(':scope > summary').innerText(),'属性分类明细');
    await breakdown.locator(':scope > summary').click();
    const summaryGeometry = [];
    for (const width of [1440,1920,390,320,1010]) {
      await page.setViewportSize({width,height:967});
      const groups = await breakdown.locator('summary.attr-summary').evaluateAll(rows => rows.map(row => {
        const bounds = node => node.getBoundingClientRect();
        const box = bounds(row), title = bounds(row.firstElementChild);
        const chips = row.querySelector('.row-inline');
        const values = Array.from(chips.children, bounds);
        const right = Math.max(...values.map(v=>v.right));
        return {name: row.firstChild.textContent, inset: box.right-right, margin: getComputedStyle(chips).marginInlineEnd,
          fits: title.right <= Math.min(...values.map(v=>v.left)) && right <= box.right && chips.scrollWidth <= chips.clientWidth + 1};
      }));
      const edges = groups.map(g => g.inset);
      assert.ok(groups.length >= 5 && groups.every(g => g.fits && g.margin === '10px') &&
        Math.max(...edges)-Math.min(...edges) < 1, JSON.stringify({width,groups}));
      summaryGeometry.push({width,groups});
      if (width === 1440 || width === 390) await breakdown.screenshot({path:path.join(output,'attribute-summary-'+width+'.png')});
    }
    await fs.writeFile(path.join(output,'attribute-summary.json'), JSON.stringify(summaryGeometry,null,2));
    for (const title of ['装弹速度','准确度','稳定度','切换速度','强化效率']) {
      const stat=breakdown.locator('details').filter({has:page.locator('summary > span:first-child').filter({hasText:new RegExp('^'+title+'$')})});
      assert.equal(await stat.count(),1,title);
      if(title==='强化效率') assert.deepEqual(await stat.locator('tbody td').allTextContents(),['强化效率','补正 · 强化效率 (%)','+20.0%']);
    }
    assert.equal(await page.locator('.mini-card .badge, .talent-row .badge-q').count(),0);
    const normalRoll=page.locator('.card-attr-row:not(.is-named) .card-attr-val').first();
    assert.ok(await normalRoll.evaluate(el=>{
      const ref=document.createElement('i'); ref.style.color='var(--td2-text-emphasis)'; el.append(ref);
      const matches=getComputedStyle(ref).color===getComputedStyle(el).color; ref.remove(); return matches;
    }));
    await page.locator('.is-gear-card[data-slot="backpack"]').click();
    const picker=drawer.locator('.armor-picker');
    const pickerColumns=()=>picker.locator('.navbox-grid').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
    assert.equal(await pickerColumns(),4);
    assert.equal(await picker.locator('.picker-item-sub').count(),0);
    const stripes=await picker.locator('.navbox-group .picker-item:first-child').evaluateAll(tiles=>tiles.map(tile=>{
      const stripe=getComputedStyle(tile,'::before');
      return {width:parseFloat(stripe.width),fullHeight:parseFloat(stripe.height)===tile.clientHeight,left:stripe.left,color:stripe.backgroundColor};
    }));
    assert.ok(stripes.length>=4 && stripes.every(s=>s.width===10 && s.fullHeight && s.left==='0px'));
    assert.ok(new Set(stripes.map(s=>s.color)).size>=3);
    await picker.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>[...document.querySelectorAll('.armor-picker .td2-name-motion')].some(el=>el.getAnimations().length));
    await picker.screenshot({path:path.join(output,'armor-picker-four.png')});
    await page.setViewportSize({width:390,height:844});
    assert.equal(await pickerColumns(),2);
    await page.setViewportSize({width:1010,height:967});
    await drawer.locator('.picker-search').fill('节日快递');
    await picker.getByRole('button',{name:'节日快递',exact:true}).click();
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.ok(await page.locator('.slot-card').filter({hasText:'节日快递'}).getByText('焰火秀',{exact:true}).count());
    assert.equal(await page.locator('.talent-row').filter({hasText:'焰火秀'}).locator('.td2-calculator-tag').innerText(),'不计入伤害计算');
    await idle();
    assert.equal(await page.locator('.kpi-card').count(),2);
    // Two-mod-slot gear (Chill Out): emptying slot 1 and picking slot 2 must compact mods cleanly without crashing.
    const maskSlot = page.locator('.is-gear-card[data-slot="mask"]');
    await maskSlot.click();
    await drawer.locator('.picker-search').fill('放轻松');
    await drawer.locator('.armor-picker').getByRole('button',{name:'放轻松',exact:true}).click();
    const mod1 = drawer.locator('.gear-editor select').filter({has: page.getByRole('option',{name:/防具插件槽 1/})});
    const mod2 = drawer.locator('.gear-editor select').filter({has: page.getByRole('option',{name:/防具插件槽 2/})});
    await mod1.selectOption('');
    const chdOpt = await mod2.locator('option').filter({hasText:'暴击伤害'}).getAttribute('value');
    await mod2.selectOption(chdOpt);
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.equal(await page.locator('.is-gear-card').count(), 6);
    await idle();
    await page.locator('[data-sim=btnResetDefault]').click(); await idle();
    await page.locator('[data-sim=btnCloneBuild]').click();
    const tab = page.locator('.build-tab'), editingName = page.locator('.build-identity-bar input');
    const middle = await tab.nth(1).locator('.build-tab-name').textContent();
    const last = await tab.last().locator('.build-tab-name').textContent();
    await tab.nth(1).locator('.build-tab-main').click();
    await tab.first().locator('.build-tab-del').press('Enter');
    assert.equal(await tab.count(),2);
    assert.equal(await editingName.inputValue(),middle);
    await tab.first().locator('.build-tab-del').click();
    assert.equal(await editingName.inputValue(),last);
    await page.locator('[data-sim=btnResetDefault]').click(); await idle();
    // Mount the same component inside the equipment Reader's real selector hierarchy.
    const skin = await fs.readFile(path.join(__dirname,'../equipment/preview-skin.css'),'utf8');
    const common = await fs.readFile(path.join(__dirname,'../../wiki/pages/site/Common.css'),'utf8');
    await page.evaluate(({skin,common})=>{
      const root=document.querySelector('#td2-damage-simulator');
      const style=document.createElement('style');
      style.textContent=skin+'\n'+common.replace(/url\("[^"]*Sansation_Regular\.ttf"\) format\("truetype"\)/,'local("Sansation")')+
        '\nhtml:has(body.ns-0.action-view) body.ns-0::before{background-image:none}';
      document.head.insertBefore(style,document.querySelector('link[rel=stylesheet]'));
      document.body.className='ns-0 ns-subject action-view sitedir-ltr';
      const shell=document.createElement('div'); shell.id='wiki-body';
      shell.innerHTML='<div id="content"><div class="mw-content-ltr" id="mw-content-text"><div class="mw-parser-output"></div></div></div>';
      document.body.prepend(shell);
      const article=shell.querySelector('.mw-parser-output'); article.style.marginInline='auto';
      article.append(root);
    },{skin,common});
    const article=page.locator('.mw-parser-output');
    geometry.wikiArticle=[];
    for (const [viewport,content] of [[390,345],[917,850],[1100,876],[1440,1099],[1440,1100],[1440,1160],[1920,912],[1920,1330]]) {
      await article.evaluate((el,w)=>{el.style.width=w+'px'},content);
      const measured=await checkGrid(viewport), gun=measured[0], maskRect=measured.at(-6);
      const layout=await page.locator('.workbench').evaluate(el=>{
        const panel=el.querySelector('.pane-loadout').getBoundingClientRect(), side=el.querySelector('.pane-analysis').getBoundingClientRect();
        const root=el.closest('.td2-simulator').getBoundingClientRect();
        return {width:Math.round(root.width), stacked:side.top>=panel.bottom-1,
          // The two end points of the approved frame extend the measured workbench by 2px.
          fits:panel.left>=root.left && side.right<=root.right+1 && el.scrollWidth<=el.clientWidth+2};
      });
      assert.deepEqual(layout,{width:content,stacked:content<1100,fits:true});
      assert.equal(await page.locator('[data-sim=loadoutPanel] h2').first().evaluate(e=>getComputedStyle(e).paddingTop),'0px');
      geometry.wikiArticle.push({viewport,...layout,weaponSize:gun.slice(2),armorSize:maskRect.slice(2)});
      if(content===1160) await page.screenshot({path:path.join(output,'wiki-article-1160.png')});
    }
    await article.evaluate(el=>{el.style.width='912px'}); await checkGrid(1440);
    await page.locator('[data-slot="primary"]').click(); await checkDrawerAlignment();
    const close=page.locator('[data-sim=btnCloseDrawer]');
    await close.click(); await field('靶子类型').selectOption('npc');
    await page.getByRole('button',{name:'老练',exact:true}).click();
    await idle();
    // Start from the Wiki article marker at a different URL, with the real bundle in its own directory.
    const entry = await page.locator('#td2-damage-simulator').evaluate(root => {
      const marker = root.querySelector('[data-calculator]').cloneNode(false);
      const wrapper = root.cloneNode(false);
      wrapper.append(marker);
      return wrapper.outerHTML;
    });
    await page.route('**/wiki/embedded-check', route=>route.fulfill({contentType:'text/html',body:
      '<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<link rel="icon" href="data:,"><link rel="stylesheet" href="/sim/reader.css"><link rel="stylesheet" href="/sim/workbench.css"><link rel="stylesheet" href="/sim/sim.css"><link rel="stylesheet" href="/ui/calculators/shell.css"><link rel="stylesheet" href="/ui/calculators/loader.css"><script defer src="/sim/reader.js"></script>'+
      '<body style="margin:0"><nav id="skin-root" style="position:fixed;inset:0 0 auto;height:50px;z-index:99;background:#222">Wiki</nav>'+
      '<article style="width:min(100%,1100px);margin:78px auto 150px">'+entry+'</article><script type="module" src="/sim/app.mjs"></script>'}));
    await assertNoStorage(page);
    await page.locator('[data-sim=btnResetDefault]').click(); await idle();
    await page.goto(new URL('/wiki/embedded-check',url).href); await idle();
    for (const width of [1440,390]) {
      await checkGrid(width);
      await page.locator('[data-slot="primary"]').click();
      const drawerBounds = await page.locator('[data-sim=slotDrawerBackdrop]').boundingBox();
      const rootBounds = await page.locator('#td2-damage-simulator').boundingBox();
      assert.ok(drawerBounds.y >= 50 && Math.abs(drawerBounds.x-rootBounds.x) <= 1 && Math.abs(drawerBounds.width-rootBounds.width) <= 1,
        'drawer at '+width+': '+JSON.stringify({drawerBounds,rootBounds,sim:await page.locator('#td2-damage-simulator .td2-simulator').boundingBox(),scroll:await page.evaluate(()=>[scrollX,scrollY,innerWidth])}));
      await page.locator('[data-sim=btnCloseDrawer]').click();
      const headerFits=await page.locator('.hud-header').evaluate(header=>{
        const box=header.getBoundingClientRect();
        return [...header.querySelectorAll('.hud-version,.hud-actions > *')].every(node=>{
          const r=node.getBoundingClientRect();
          return r.width>0 && r.left>=box.left-1 && r.right<=box.right+1;
        });
      });
      assert.ok(headerFits,'version and buttons fit the header at '+width);
      await field('靶子类型').selectOption('npc');
      const controlsFit = await page.locator('.npc-fields').evaluate(panel =>
        [...panel.querySelectorAll('button,select')].every(el=>el.getBoundingClientRect().right <= panel.getBoundingClientRect().right+1));
      assert.ok(controlsFit,'NPC controls fit at '+width);
      await idle();
    }
    for (const [selector,name] of [['[data-slot="primary"]','Vector SBR .45 ACP'],['.is-gear-card[data-slot="backpack"]','李希特与凯萨有限公司']]) {
      await page.locator(selector).click();
      await drawer.locator('.picker-search').fill(name);
      await drawer.locator('.picker-item').filter({has:page.getByText(name,{exact:true})}).first().click();
      await page.locator('[data-sim=btnCloseDrawer]').click();
      assert.equal(await page.locator(selector+' .wiki-card-title').innerText(),name);
    }
    for (const width of [390,1100,1440]) await checkGrid(width);
    await page.route('**/data/game-updates.json',route=>route.fulfill({json:{}}));
    await assertNoStorage(page);
    await page.locator('[data-sim=btnResetDefault]').click(); await idle();
    await page.reload(); await idle();
    assert.equal(await version.getAttribute('aria-label'),localVersion);
    assert.deepEqual(await page.locator('.kpi-dps b').allTextContents(),baselineDps);
    const brokenImages = await page.locator('img').evaluateAll(async imgs => {
      await Promise.allSettled(imgs.map(img => img.decode()));
      return imgs.filter(img => !img.naturalWidth).map(img => img.src);
    });
    assert.deepEqual(brokenImages, []);
    await assertNoStorage(page);
    assert.ok(workers.some(u => new URL(u).pathname === '/worker.mjs'));
    const summary = {comparison, geometry, baselineDps, panelSample:panel.slice(0,3), schematicDps: {applied, skipped}, armorOptions:assets.armorPicker.map(g=>({group:g.label,models:g.rows.reduce((sum,r)=>sum+r.members.length,0),options:g.rows.length})), validRoles, workers, uniqueRequests: requests.size, errors, failures, brokenImages,
      equipmentTalents: gearTalents.length, missingIcons, formattedTalents: Object.keys(talentDisplay).length, presetNames};
    await fs.writeFile(path.join(output, 'acceptance.json'), JSON.stringify(summary, null, 2));
    assert.deepEqual(errors, []); assert.deepEqual(failures, []);
    console.log(JSON.stringify(summary));
  } finally {
    await browser.close();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
