const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {launchChrome} = require('../chrome.cjs');
const {auditStorage, assertNoStorage} = require('./wiki_session.browser.cjs');

const second = 1_000_000;

async function exportBuild(page) {
  await page.locator('[data-sim=btnExportBuild]').click();
  const doc = JSON.parse(await page.locator('[data-sim=modalBody] textarea').inputValue());
  await page.locator('[data-sim=btnCloseModal]').click();
  assert.equal(doc.schema, 1);
  assert.equal(doc.kind, 'loadout');
  for (const key of ['scenario','players','pandora','_color','hostTalents','fire','cover','transfer']) assert.ok(!Object.hasOwn(doc, key));
  return doc;
}

async function importBuild(page, doc) {
  await page.locator('[data-sim=btnImportBuild]').click();
  await page.getByRole('textbox', {name:'配装 JSON'}).fill(JSON.stringify(doc));
  await page.getByRole('button', {name:'读取 JSON'}).click();
  await page.locator('.transfer-preview').getByRole('button', {name:'替换当前配装'}).click();
}

// Fail before and after the shared shell starts. A removed error panel must not
// leave its document-level Space shortcut holding the calculator in memory.
async function retryCleanup(browser, preview) {
  for (const title of [preview.release.shell, preview.release.threat.data['threat.json'].title]) {
    const page = await browser.newPage();
    try {
      await page.addInitScript(() => {
        const listen = document.addEventListener;
        window.shortcuts = [];
        document.addEventListener = function(type, handler, options) {
          if (type === 'keydown' && options?.signal) window.shortcuts.push(options.signal);
          return listen.call(this, type, handler, options);
        };
      });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === preview.origin && url.searchParams.get('title') !== title ? route.continue() : route.abort();
      });
      await page.goto(preview.origin + '/threat');
      await page.getByRole('button', {name:'重试'}).waitFor();
      assert.ok(await page.evaluate(() => window.shortcuts.some(signal => !signal.aborted)));
      await page.locator('[data-calculator=threat]').evaluate(root => root.remove());
      await page.waitForFunction(() => window.shortcuts.every(signal => signal.aborted), null, {timeout: 3000});
    } finally {
      await page.close();
    }
  }
}

async function prototypeMotion(page, out, tool) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const cards = page.locator('.slot-card.q-prototype');
  for (const kind of ['weapon', 'gear']) {
    assert.ok(await page.locator('.is-' + kind + '-card.q-prototype').filter({hasText:'Lv.10'}).count());
  }
  assert.equal(await page.locator('.slot-card:not(.q-prototype) .proto-tile-layers').count(), 0);
  const sweeps = cards.locator('.proto-tile-sweep');
  const count = await cards.count();
  assert.equal(await sweeps.count(), count * 2);
  const gear = page.locator('.slot-card.is-gear-card.q-prototype').first();
  const frames = [];
  for (const ms of [300,700]) {
    const phases = await sweeps.evaluateAll(async (nodes, ms) => Promise.all(nodes.map(async n => {
      const [effect] = n.getAnimations();
      await effect.ready;
      const {duration, delay} = effect.effect.getTiming();
      effect.pause();
      effect.currentTime = duration + delay + ms;
      return [duration, parseFloat(getComputedStyle(n).getPropertyValue('--proto-r1'))];
    })), ms);
    assert.ok(phases.every(([d, p],i) => d === (i % 2 ? 2500 : 4000) && Math.abs(p - ms / 10) < .01));
    frames.push(await gear.screenshot({path:path.join(out,tool+'-prototype-'+ms+'.png'), animations:'allow'}));
  }
  assert.ok(!frames[0].equals(frames[1]), 'the circuit texture must actually move');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.ok(await sweeps.evaluateAll(nodes => nodes.every(n => !n.getAnimations().length && getComputedStyle(n).display === 'none')));
  assert.ok(await gear.locator('.proto-tile-pattern').isVisible());
  await page.emulateMedia({reducedMotion:'no-preference'});
}

async function main() {
  const packed = process.argv[2] === '--huiji';
  const out = path.resolve(process.argv[packed ? 4 : 3]);
  const dist = path.resolve(__dirname, '../../dist');
  assert.ok(out.startsWith(dist + path.sep));
  await fs.mkdir(out, {recursive: true});
  const preview = packed && await require('./huiji/preview.cjs').preview(path.resolve(process.argv[3]));
  const url = packed ? new URL('/threat', preview.origin) : new URL(process.argv[2]);
  assert.equal(url.hostname, '127.0.0.1');
  let browser;
  try {
    browser = await launchChrome({chromiumSandbox: true});
    const context = await browser.newContext({viewport: {width: 1440, height: 1000}, acceptDownloads: true});
    await auditStorage(context, url.origin);
    const environment = new Set();
    const errors = [], workers = [], requests = new Set(), checks = [];
    const ok = name => { checks.push(name); console.log('PASS', name); };
    context.on('console', m => { if (m.type() === 'error') {
      const address = new URL(m.location().url || url.href, url);
      errors.push([address.pathname, m.text()]);
    } });
    context.on('weberror', e => { console.error('pageerror', e.error().stack); errors.push(e.error().message); });
    context.on('response', r => { if (r.status() >= 400) errors.push([r.url(), r.status()]); });
    await context.route('**/*', route => {
      const r = new URL(route.request().url());
      if (r.origin !== url.origin && !['blob:', 'data:'].includes(r.protocol)) {
        // Keep injected system scripts offline. Record only the origin, never their query parameters.
        if (r.hostname.endsWith('.scr.kaspersky-labs.com')) {
          environment.add(r.origin);
          return route.fulfill({status: 200, contentType: 'text/javascript', body: ''});
        }
        errors.push(['offsite', r.origin]);
        return route.abort();
      }
      requests.add(r.searchParams.get('title') ?? r.pathname);
      return route.continue();
    });
    const page = await context.newPage();
    page.on('worker', worker => workers.push(new URL(worker.url()).searchParams.get('title') ?? new URL(worker.url()).pathname));
    page.setDefaultTimeout(9000);
    const at = sel => page.locator(sel);
    const chip = id => at('[data-pick="' + id + '"]');
    const pick = async id => {
      const key = chip(id);
      if (await key.evaluate(n => n.getAttribute('aria-pressed') !== 'true' || n.classList.contains('outside'))) await key.click();
    };
    const ledgers = async open => {
      for (const id of ['inputs','enemy','events']) {
        const block = at('[data-native=' + id + ']');
        if (await block.evaluate(n => n.open) !== open) await block.locator(':scope > summary').click();
        assert.equal(await block.evaluate(n => n.open),open);
      }
    };
    const field = name => page.getByLabel(name, {exact:true});
    const tc = key => at('[data-tc="' + key + '"]');
    const capture = name => page.screenshot({path: path.join(out, name + '.png'), fullPage: true});
    const idle = async () => {
      await page.waitForFunction(() => !!document.querySelector('[data-calculator=threat][aria-busy=false] [data-sim=resultsPanel][aria-busy=false], .td2-calculator-alert, [data-level=error]:not([hidden])'));
      assert.equal(await at('.td2-calculator-alert, [data-level=error]:not([hidden])').count(), 0, await at('body').innerText().then(v => v.slice(0, 280)));
    };
    const set = async (name, value) => {
      await field(name).fill(String(value));
      await field(name).dispatchEvent('change');
      await idle();
    };
    const time = async t => {
      await tc('time').evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); }, t);
      assert.equal(Number(await tc('clock').getAttribute('data-time')), Math.round(t * second));
    };
    const selectedChoice = name => field(name).locator('[aria-pressed=true]').getAttribute('data-choice');
    const checkTargets = async () => {
      const targets = field('攻击目标');
      const enemies = await at('.tc-chip.enemy .tc-pick').evaluateAll(ns => ns.map(n => [n.dataset.pick, n.title]));
      assert.ok(enemies.length && enemies.every(([, name]) => /^E\d+ · .+/.test(name)));
      assert.deepEqual(await targets.locator('option').evaluateAll(ns => ns.map(n => [n.value, n.textContent])), enemies);
      return targets.inputValue();
    };
    const choose = async (name, option) => {
      const input = field(name);
      const rules = await input.evaluate(n => !!n.closest('dialog:not([open])'));
      if (rules) await tc('rules').click();
      if (await input.evaluate(n => n.matches('[role=group]'))) await input.locator('[data-choice="' + option + '"]').click();
      else await input.selectOption(option);
      await idle();
      if (rules) await page.keyboard.press('Escape');
    };
    const dimensions = async (width, type) => {
      await page.setViewportSize({width, height: width > 800 ? 1000 : 850});
      await page.evaluate(() => document.fonts.ready);
      const geometry = await page.evaluate(() => {
        const root = document.querySelector('.td2-calc-threat');
        const panes = [...root.querySelectorAll('.pane-loadout,.pane-analysis')].map(p => p.getBoundingClientRect());
        // Measure content within each panel. Page overflow also includes the decorative corners.
        const exceeds = n => {
          const r = n.getBoundingClientRect();
          return [...n.children].some(c => {
            const b = c.getBoundingClientRect();
            return b.width && (b.left < r.left - 1 || b.right > r.right + 1);
          });
        };
        const overflow = [...root.querySelectorAll('.workbench,.hud-section,.pane-analysis,.build-tab,.build-tab-attrs,.tc-inspector,.tc-device-info,.tc-deployments,.tc-faction,.tc-picks,.tc-fields,.tc-setup,.tc-timing,.tc-group,.tc-identity,.tc-pair,.tc-transport,.tc-speed,.tc-life,.tc-event-row,.tc-kpis,.tc-bar,.tc-timeline,.tc-values,.tc-board,.tc-source,.tc-break,.tc-raw,.tc-lock,.tc-ledger,.tc-components,.tc-explanation,.tc-jumps,.team-buff-row,.team-buff-grid,.attr-summary')]
          .filter(n => n.clientWidth > 0 && exceeds(n)).map(n => [n.className, n.clientWidth, n.scrollWidth]);
        return {excess: document.documentElement.scrollWidth - innerWidth, overflow, two: panes[0].right <= panes[1].left,
          width: root.querySelector('.simulator-layout').clientWidth};
      });
      assert.ok(geometry.excess <= 0, JSON.stringify({width, type, geometry}));
      assert.deepEqual(geometry.overflow, [], JSON.stringify({width, type, geometry}));
      assert.equal(geometry.two, geometry.width >= 1100);
    };
    const layouts = [];
    async function layout(width, height, kind) {
      await page.setViewportSize({width,height});
      await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
      await page.waitForFunction(() => {
        const chart = document.querySelector('.tc-chart');
        const {width, height} = chart.getBoundingClientRect();
        return Math.abs(chart.viewBox.baseVal.width - width) < .1 && Math.abs(chart.viewBox.baseVal.height - height) < .1;
      });
      const sample = await page.evaluate(() => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const left = bounds('.pane-loadout'), right = bounds('.pane-analysis');
        const plot = bounds('.tc-chart'), map = bounds('.tc-mapbox'), inspector = bounds('.tc-inspector');
        const board = bounds('.tc-board');
        const scales = ['.tc-slider','.tc-bar','.tc-chart'].map(selector => {
          const {left,right,width} = bounds(selector);
          return [left, left + width / 2, right];
        });
        const time = bounds('.tc-timeline'), article = bounds('.simulator-layout');
        const dots = [...document.querySelectorAll('.tc-event')].map(dot => {
          const r = dot.getBoundingClientRect();
          return [dot.dataset.event, r.width, r.height];
        });
        const components = [...document.querySelectorAll('[data-parts=p1] .tc-components span')];
        return {article: article.width, centered: Math.abs(article.left - (innerWidth - article.right)) <= 1,
          panes: [left.width,right.width], map: [map.width,map.height], inspector: inspector.height,
          board: board.width, centeredMap: Math.abs((map.left + map.right) - (board.left + board.right)) < 2,
          scales, stacked: inspector.height ? map.bottom <= inspector.top && inspector.bottom <= time.top : map.bottom <= time.top, bottom: time.bottom,
          plot: [plot.width,plot.height], dots, excess: document.documentElement.scrollWidth-innerWidth,
          components: components.map(n => [n.textContent, n.title])};
      });
      const info = JSON.stringify({kind,width,height,sample});
      layouts.push({kind,width,height,...sample});
      assert.equal(sample.plot[1],240,info);
      assert.ok(sample.scales.every(row => row.every((x,i) => Math.abs(x - sample.scales[0][i]) < .1)),info);
      assert.equal(sample.excess,0,info);
      assert.ok(sample.dots.length && sample.dots.every(([type,w,h]) =>
        !/^(reload|decay)/.test(type) && Math.abs(w-h) < .02 && Math.abs(w-8) < .02), info);
      assert.ok(sample.components.every(([value,title],i) => value.startsWith(['位置 ', '行动 ', '脚本 '][i]) &&
        !/\.\d{2}/.test(value) && title.startsWith(value.slice(0,2))), info);
      assert.ok(sample.components.some(([,title]) => /\.\d{2}/.test(title)),info);
      assert.ok(sample.centeredMap && sample.stacked && Math.abs(sample.map[0]-sample.board) < 1 &&
        Math.abs(sample.map[0]-sample.map[1]) < 1,info);
      if (width >= 1100) {
        assert.ok(sample.centered && sample.article <= 1480 && Math.abs(sample.panes[0]-sample.panes[1]) < 1, info);
      }
    }
    async function previewLayout() {
      await page.goto(url.href);
      await idle();
      for (const [width,height] of [[1440,900],[1920,1080],[2560,1440],[1366,768],[1280,720],[1100,900]]) {
        await layout(width,height,'standalone');
        if (width >= 1440) await page.screenshot({path: path.join(out,'standalone-'+width+'.png')});
        await pick('p1');
        await layout(width,height,'player');
        await pick('e1');
      }
      await layout(390,844,'narrow');
      await layout(320,740,'narrow');
      await page.setViewportSize({width:1440,height:900});
      await choose('目标血量','health');
      for (const [width,height] of [[1440,900],[1920,1080],[1280,720]]) await layout(width,height,'health');
      await page.setViewportSize({width:1440,height:900});
      await tc('add-device').selectOption('decoy'); await idle();
      for (let i=0;i<2;i++) {
        await at('[data-sim=btnNewBuild]').click(); await idle();
        await tc('add-device').selectOption('decoy'); await idle();
      }
      await pick('p1');
      await layout(1440,900,'full-health');
      await page.screenshot({path:path.join(out,'full-1440.png')});
      await layout(1920,1080,'full-health');
      await at('[data-sim=btnResetDefault]').click(); await idle();
      await page.setViewportSize({width:1440,height:1000});
      await assertNoStorage(page);
    }
    async function drag(selector, x, y, {fine,reference,expected,snapshot} = {}) {
      const map = at('.tc-map');
      await map.scrollIntoViewIfNeeded();
      const p = await at(selector).evaluate((n,[x,y]) => {
        const from = new DOMPoint(Number(n.getAttribute('cx') || 0),0).matrixTransform(n.getScreenCTM());
        const to = new DOMPoint(x,y).matrixTransform(n.closest('.tc-world').getScreenCTM());
        return [from.x, from.y, to.x, to.y];
      }, [x, y]);
      await page.mouse.move(p[0], p[1]);
      await page.mouse.down();
      if (fine) await page.keyboard.down('Shift');
      await page.mouse.move(p[2], p[3], {steps: 9});
      if (reference) {
        const ruler = at('.tc-ruler text');
        assert.ok(await ruler.isVisible());
        assert.equal(await ruler.getAttribute('data-reference'),reference);
        assert.match(await ruler.textContent(), /^\d+ m$/);
        assert.ok(await at('.tc-links').evaluate(n => Number(getComputedStyle(n).opacity) < .4));
        if (/node=[ptu]/.test(selector)) assert.ok(await at('.tc-aim-arrow').isVisible());
        if (expected) assert.equal(await ruler.textContent(),expected);
        if (snapshot) {
          const clear = await at('.tc-ruler rect').evaluate(n => {
            const box = n.getBoundingClientRect();
            return [...document.querySelectorAll('.tc-symbol')].every(symbol => {
              const b = symbol.getBoundingClientRect();
              return b.right <= box.left || b.left >= box.right || b.bottom <= box.top || b.top >= box.bottom;
            });
          });
          assert.ok(clear,'ruler label covers a node');
          await at('.tc-sandbox').screenshot({path:path.join(out,snapshot+'.png')});
        }
      }
      await page.mouse.up();
      if (fine) await page.keyboard.up('Shift');
      await idle();
      assert.equal(await at('.tc-ruler').isVisible(), /node=[ptu]/.test(selector));
      assert.equal(await at('.tc-aim').isVisible(), /node=[ptu]/.test(selector));
    }
    async function captureBoard(width, name) {
      // Keep the sticky build bar above the board when capturing the whole panel.
      await page.setViewportSize({width,height:1800});
      await page.evaluate(() => window.scrollTo(0,0));
      await at('.tc-sandbox').screenshot({path:path.join(out,name)});
    }
    async function quotas(decoysFull, armedFull) {
      const menu = tc('add-device');
      assert.equal(await menu.isDisabled(), decoysFull && armedFull);
      for (const kind of ['decoy','turret','drone']) {
        const choice = menu.locator('option[value='+kind+']');
        const full = kind === 'decoy' ? decoysFull : armedFull;
        assert.equal(await choice.evaluate(o => o.disabled), full);
        assert.equal((await choice.innerText()).includes('已满'), full);
      }
    }
    async function checkSymbol(id, stem) {
      const file = 'TD2-Skill-Symbol-' + stem + '-Icon.png';
      const expected = packed ? 'Special:FilePath/' + file : '/assets/skills/' + file;
      const icon = await at('[data-node='+id+'][aria-pressed=true]').evaluate(async n => {
        const symbol = n.querySelector('.tc-symbol image');
        const src = new URL(symbol.href.baseVal, document.baseURI);
        const images = [document.querySelector('[data-pick='+n.dataset.node+'] img'),
          document.querySelector('.tc-identity img')];
        await Promise.all(images.map(img => img.decode()));
        const ring = n.querySelector('rect.tc-ring'), box = n.querySelector('.tc-symbol rect');
        const center = el => {
          const {x,y,width,height} = el.getBoundingClientRect();
          return [x+width/2,y+height/2,width,height];
        };
        return {file: src.searchParams.get('title') ?? src.pathname,
          loaded: images.every(img => img.src === src.href && img.naturalWidth > 0 && img.clientWidth > 0),
          number:n.querySelector('.tc-device-code').textContent, rects:[ring,box,symbol].map(center),
          outline:getComputedStyle(ring).stroke, fill:getComputedStyle(box).fill, stroke:getComputedStyle(box).stroke,
          dashed:getComputedStyle(box).strokeDasharray !== 'none'};
      });
      assert.equal(icon.file, expected);
      assert.ok(requests.has(expected) && icon.loaded);
      assert.equal(icon.number, id.toUpperCase());
      assert.equal(icon.outline, 'rgb(255, 255, 255)');
      assert.equal(icon.dashed, id[0] === 'd');
      assert.notEqual(icon.fill,icon.stroke);
      const [[x,y,outer],[,,inner],[,,size]] = icon.rects;
      assert.ok(outer > inner && inner > size && size > 0);
      assert.ok(icon.rects.every(([a,b,w,h]) => Math.abs(x-a)<.1 && Math.abs(y-b)<.1 && Math.abs(w-h)<.1));
    }
    const {loadoutPresets, threatDefaults, damageDefaults} = await import('../../simulator/wiki-ui/presets-loadout.mjs');
    async function presetCards(tab, name) {
      await tab.locator('[data-calculator][aria-busy="false"]').waitFor();
      await tab.locator('[data-sim=btnPresets]').click();
      const cards = tab.locator('.preset-card');
      const titles = await cards.locator('.preset-card-title').allTextContents();
      assert.deepEqual(titles, loadoutPresets.map(p => p.id));
      const descriptions = await cards.locator('.preset-card-desc').allTextContents();
      await tab.locator('[data-sim=modalDialog]').screenshot({path:path.join(out,name+'-presets.png')});
      await tab.locator('[data-sim=btnCloseModal]').click();
      return {titles,descriptions};
    }
    async function deviceChecks() {
      await page.goto(packed ? url.href + '?view=wiki' : url.href);
      await idle();
      if (!packed) assert.ok(await page.locator('html').evaluate(n => n.classList.contains('client-js')));
      await dimensions(1440,'deployment defaults');
      for (const [i,doc] of threatDefaults.entries()) {
        await at('.build-tab-main').nth(i).click();
        assert.deepEqual(await exportBuild(page),doc);
      }
      assert.equal(await field('拔出时刻 / s').inputValue(),'10');
      await at('[data-sim=btnNewBuild]').click(); await idle();
      assert.deepEqual({...await exportBuild(page),id:loadoutPresets[0].id}, loadoutPresets[0]);
      await at('[data-sim=btnResetDefault]').click(); await idle();
      assert.deepEqual(await tc('add-device').locator('option').allTextContents(),
        ['+ 部署物','诱饵','突击机枪塔','前锋无人机']);
      await pick('d1');
      await checkSymbol('d1','Decoy-HolographicDistraction');
      for (const [kind,id,name,stats] of [
        ['turret','t1','突击机枪塔',/26,545.*80.*750/s],
        ['drone','u1','前锋无人机',/16,591.*100.*950/s],
      ]) {
        await choose('添加部署物',kind);
        assert.equal(await field('技能分阶').inputValue(),'6');
        assert.equal(await field('技能分阶').locator('option').count(),8);
        assert.equal(await checkTargets(),'e1');
        for (const removed of ['部署者','开火模式','每轮开火 / s','每轮停火 / s']) assert.equal(await field(removed).count(),0);
        assert.doesNotMatch(await chip(id).getAttribute('title'),/P\d.*部署/);
        assert.match(await tc('device-stats').innerText(),kind === 'turret' ? /瞄准 0\.2 s · 射击 2\.5 s/ : /瞄准 0\.3 s · 射击 2\.5 s/);
        assert.equal(await chip(id).innerText(),id.toUpperCase()+' '+name);
        assert.match(await tc('device-stats').innerText(),stats);
        await checkSymbol(id,kind === 'turret' ? 'Turret-Assault' : 'Drone-Striker');
        assert.equal(await at('[data-kpi='+id+'],[data-parts='+id+']').count(),2);
      }
      await quotas(false, false);
      await choose('攻击目标','e4');
      await set('Y / m',11);
      await time(10);
      await page.setViewportSize({width:1440,height:1310});
      await field('Y / m').blur();
      await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
      await page.screenshot({path:path.join(out,'devices-1440.png'), scale:'css'});
      await dimensions(1440,'three native skill symbols');
      assert.ok(await tc('add-device').isEnabled());
      await choose('技能分阶','0');
      assert.match(await tc('device-stats').innerText(),/7,541/);
      await choose('技能分阶','7');
      assert.match(await tc('device-stats').innerText(),/20,738/);
      await choose('攻击目标','e4');
      await set('部署 / s',0.2);
      await set('结束 / s',0.1);
      await set('部署 / s',0.4);
      assert.deepEqual(await field('部署 / s').evaluate(n => [n.value,n.max,n.validity.valid]), ['0.2','0.2',true]);
      assert.deepEqual(await field('结束 / s').evaluate(n => [n.value,n.min,n.validity.valid]), ['0.3','0.3',true]);
      await set('结束 / s',18);
      await set('部署 / s',2.5);
      await time(1);
      assert.ok(await at('[data-node=u1].inactive').count());
      await time(3);
      assert.equal(await at('[data-node=u1].inactive').count(),0);
      assert.equal(await at('.tc-ruler text').getAttribute('data-reference'),'e4');
      await drag('[data-node=u1]', 18, 15, {reference:'e4'});
      assert.equal(await field('X / m').inputValue(),'18');
      await at('[data-parts=u1]').click();
      await ledgers(true);
      assert.match(await at('[data-device=u1]').innerText(),/E4 · 192 发/);
      assert.match(await at('[data-device=t1]').innerText(),/E1 · 604 发/);
      assert.doesNotMatch(await at('[data-device=u1]').innerText(),/P\d.*部署/);
      assert.match(await at('[data-parts=u1] + .tc-explanation').innerText(),/部署物修正/);
      for (const key of ['turret','drone']) {
        const block=at('[data-definition='+key+']');
        await block.locator('summary').click();
        assert.match(await block.innerText(),/myAddedBaseThreat.*myCausesDetectionHit.*TRUE.*超载/s);
        assert.match(await block.innerText(), key === 'turret' ? /射击前瞄准.*0\.2 s.*单轮射击.*2\.5 s/s :
          /射击前瞄准.*随机 0\.1–0\.5 s.*单轮射击.*随机 1–4 s/s);
      }
      await tc('derived-inputs').locator('summary').click();
      assert.match(await tc('derived-inputs').innerText(),/SkillScript:ChangeHealth.*Tank.*BigDog.*DestructibleProp/s);
      for (const width of [1920,1440,390,320]) {
        await dimensions(width,'mixed deployments + expanded profiles');
        if (width === 320) await captureBoard(width,'devices-320.png');
      }
      await dimensions(1440,'device retargeting');
      await ledgers(false);
      await at('[data-remove=e4]').click(); await idle();
      assert.equal(await checkTargets(),'e1');
      await ledgers(true);
      assert.match(await at('[data-device=u1]').innerText(),/E1 · 192 发/);
      await pick('e1');
      await choose('兵种','melee');
      assert.match(await at('[data-native=enemy]').innerText(),/近战肉盾.*\+6,000.*MeleeThreatProfile/s);
      await ledgers(false);
      await pick('d1');
      assert.equal(await selectedChoice('部署者'),'p1');
      await choose('部署者','p2');
      await at('.build-tab-del').last().click(); await idle();
      assert.equal(await at('[data-node=p2],[data-node=d1]').count(),0);
      assert.equal(await at('[data-node=t1],[data-node=u1]').count(),2);
      await pick('u1');
      assert.equal(await field('部署 / s').inputValue(),'2.5');
      assert.equal(await checkTargets(),'e1');
      for (let i=0; i<3; i++) {
        await choose('添加部署物','turret');
        await choose('添加部署物','drone');
      }
      assert.equal(await at('.tc-node.turret').count(),4);
      assert.equal(await at('.tc-node.drone').count(),4);
      await quotas(false,true);
      await choose('添加部署物','decoy');
      await quotas(true,true);
      assert.equal(await selectedChoice('部署者'),'p1');
      for (let i=1;i<4;i++) {
        await at('[data-sim=btnNewBuild]').click(); await idle();
        await quotas(false,true);
        await choose('添加部署物','decoy');
      }
      await quotas(true,true);
      await tc('add-enemy').click(); await idle();
      assert.equal(await at('[data-node]').count(),20);
      assert.equal(await at('[data-series]').count(),16);
      assert.equal(await at('.tc-symbol image').count(),12);
      await at('[data-zoom="80"]').click();
      const palette = () => at('.tc-node:is(.turret,.drone,.decoy) .tc-symbol rect').evaluateAll(items =>
        Object.fromEntries(items.map(n => [n.closest('[data-node]').dataset.node, getComputedStyle(n).stroke])));
      const colors = await palette();
      assert.equal(new Set(Object.values(colors)).size,12);
      assert.ok(!Object.values(colors).includes(await at('.observing .tc-symbol polygon').evaluate(n => getComputedStyle(n).stroke)));
      for (const width of [1440,390,320]) await dimensions(width,'4 players, 4 decoys and 8 devices');
      await dimensions(1440,'full deployment quotas');
      await captureBoard(1440,'full-deployments.png');
      const overlaps = await at('.tc-map').evaluate(map => {
        const outer = map.getBoundingClientRect();
        const labels = [...map.querySelectorAll('.tc-device-label')];
        const items = [...labels,...map.querySelectorAll('.tc-symbol')];
        return labels.filter(label => {
          const a = label.getBoundingClientRect();
          return a.left < outer.left || a.right > outer.right || a.bottom > outer.bottom ||
            items.some(item => {
              if (item === label) return false;
              const b = item.getBoundingClientRect();
              return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            });
        }).map(n => n.textContent);
      });
      assert.deepEqual(overlaps, []);
      await dimensions(1440,'replacing one turret');
      await at('[data-remove=t1]').click(); await idle();
      await quotas(true,false);
      await choose('添加部署物','drone');
      await quotas(true,true);
      const {t1, ...remaining} = colors;
      assert.deepEqual(await palette(), {...remaining, u5:t1});
      for (let i=0;i<3;i++) { await at('.build-tab-del').last().click(); await idle(); }
      await quotas(true,true);
      assert.equal(await at('.tc-node.decoy').count(),1);
      assert.equal(await at('.tc-node.turret,.tc-node.drone').count(),8);
      for (const id of ['t2','u3','t3','u4','t4','u1','u2','u5','d1']) {
        await at('[data-remove='+id+']').click(); await idle();
        assert.equal(await at('[data-node='+id+'],[data-kpi='+id+'],[data-parts='+id+']').count(),0);
      }
      await quotas(false,false);
      ok('native deployment symbols, independent decoy quota, 8 devices, stable colours, targeting and mobile layout');
    }
    try {
      if (!packed) await previewLayout();
      await deviceChecks();
      await page.goto(url.href + '?view=wiki');
      await idle();
      if (packed) {
        const {release} = preview;
        assert.ok(workers.includes(release.threat.worker));
        assert.match(await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage),
          /^radial-gradient/);
        assert.ok(!requests.has(release.worker) && !requests.has(release.runtime) && !requests.has(release.style));
        for (const [k, v] of Object.entries(release.data)) assert.deepEqual(release.threat.data[k], v);
        assert.ok(requests.has(release.threat.data['threat.json'].title));
        assert.ok(!release.bundle_inputs[release.calculators.threat.runtime].some(p => p.includes('compat/d2bt')));
      } else {
        assert.ok(workers.includes('/threat/worker.mjs'));
        assert.ok(!requests.has('/worker.mjs'));
      }
      assert.equal(await page.title(),'实用工具/配装仇恨模拟器');
      const guide = at('.hud-actions a[data-sim=lnkGuide]');
      assert.deepEqual(await at('.hud-actions > *').allInnerTexts(),
        ['预设方案', '导入配装', '导出配装', '重置战场', '使用指南']);
      assert.ok(await guide.isVisible());
      assert.equal(await guide.getAttribute('target'), '_blank');
      assert.equal(await guide.getAttribute('rel'), 'noopener');
      const guideURL = new URL(await guide.getAttribute('href'), url);
      const title = '实用工具/配装仇恨模拟器/使用指南';
      if (packed) {
        assert.equal(guideURL.origin + guideURL.pathname, url.origin + '/index.php');
        assert.equal(guideURL.searchParams.get('title'), title);
      } else {
        assert.equal(decodeURI(guideURL.href), 'https://td2.huijiwiki.com/wiki/' + title);
      }
      ok('threat guide link and toolbar order');
      const tracks = await at('[data-gantt]').evaluateAll(bars => bars.map(bar =>
        [...bar.querySelectorAll('.tc-period')].map(({dataset: d}) => [d.target, +d.end / 1e6])));
      assert.deepEqual(tracks.map(row => row.map(([target, end]) => [target, +end.toFixed(2)])), [
        [['p1', 11.97], ['p2', 60]], [['p2', 60]],
        [['p1', 8], ['d1', 24], ['p1', 60]], [['p2', 60]],
      ]);
      ok('default target timeline shown in the guide');
      assert.equal(await at('.hud-title-group h2').innerText(),'配装仇恨模拟器');
      assert.equal(await at('[data-sim=runStatusText]').count(), 0);
      assert.equal(await at('[data-node]').count(), 7);
      assert.equal(await at('.tc-inspector [data-tc^=remove],.tc-distances,.tc-directions,.tc-distance').count(), 0);
      assert.equal(await at('[data-mode]').count(), 0);
      assert.ok(await at('.tc-inspector').isHidden());
      assert.equal(await at('.tc-bracket').count(), 2);
      assert.equal(await at('.tc-links .tc-lock-tip:visible').count(),4);
      assert.ok(await at('.tc-map linearGradient').evaluateAll(gs => gs.length === 4 && gs.every(g =>
        Number(getComputedStyle(g.firstChild).stopOpacity) > Number(getComputedStyle(g.lastChild).stopOpacity))));
      assert.equal(await at('.tc-rings circle').count(), 0);
      await page.getByRole('button', {name:'图例', exact:true}).click();
      assert.equal(await at('.tc-legend footer').innerText(),'Esc 或点空白返回全局 · 空格 播放 / 暂停');
      await page.keyboard.press('Escape');
      assert.ok(await at('.tc-legend').isHidden());
      assert.equal(await at('.tc-native details[data-native][open]').count(), 0);
      assert.deepEqual(await at('.tc-native [data-native] > summary > span:first-child').allTextContents(),
        ['配装、部署物与脚本输入','敌人原生档案参数表','每秒底层事件流水']);
      assert.ok(await at('.tc-observer + .tc-native').count());
      assert.match(await at('[data-sim=resultsPanel]').innerText(), /全场仇恨统计[\s\S]*敌人仇恨曲线/);
      assert.doesNotMatch(await at('.pane-analysis').innerText(), /盯防|单怪透视|动态仇恨推演/);
      const team = at('[data-sim=teamPanel] details'), teamHeading = team.locator('summary');
      const detailsHeading = at('[data-sim=statsPanel] summary').filter({hasText:'属性分类明细'});
      assert.equal(await teamHeading.innerText(), '队友增益与敌方减益');
      assert.equal(await team.evaluate(n => n.open),false);
      assert.equal(await detailsHeading.evaluate(n => n.parentElement.open),false);
      await teamHeading.click();
      assert.equal(await team.locator('.team-buff-row').count(),16);
      const dps = () => at('[data-sim=threatStats] > .tc-values b').last().innerText().then(v => Number(v.replaceAll(',','')));
      const prior = await dps();
      await team.getByRole('group',{name:/投机取巧/}).getByRole('button').nth(1).click(); await idle();
      assert.ok(await dps() > prior);
      assert.match(await teamHeading.innerText(), /已启用 1 项/);
      const buffed = await exportBuild(page);
      assert.ok(!('team' in buffed) && !('_team' in buffed));
      assert.match(await teamHeading.innerText(), /已启用 1 项/);
      await detailsHeading.click();
      const groups = at('[data-sim=statsPanel] .attr-summary');
      assert.ok(await groups.count() >= 5);
      assert.ok(await groups.locator('.is-team-val').count() > 0);
      for (const width of [1440,390,320]) {
        await dimensions(width,'team and attribute detail');
        const insets = await groups.evaluateAll(rows => rows.map(row =>
          row.getBoundingClientRect().right - row.querySelector('.row-inline').getBoundingClientRect().right));
        assert.ok(Math.max(...insets)-Math.min(...insets)<1, JSON.stringify(insets));
        if (width !== 390) await at('[data-sim=statsPanel]').screenshot({path:path.join(out,'team-'+width+'.png')});
      }
      await dimensions(1440, 'shared controls');
      await detailsHeading.click();
      await pick('p2');
      assert.equal(await teamHeading.innerText(), '队友增益与敌方减益');
      await pick('p1');
      assert.match(await teamHeading.innerText(), /已启用 1 项/);
      await team.getByRole('group',{name:/投机取巧/}).getByRole('button').first().click(); await idle();
      assert.equal(await dps(),prior);
      await teamHeading.click();
      await pick('e1');
      ok('collapsed shared team and attribute details, per-build effects and aligned summaries on phone and desktop');
      const friends = page.getByRole('group', {name:'友方（玩家与部署物）'});
      const enemies = page.getByRole('group', {name:'敌方', exact:true});
      assert.deepEqual(await friends.locator('.tc-pick').allTextContents(), ['P1','P2','D1']);
      assert.deepEqual(await enemies.locator('.tc-pick').allTextContents(), ['E1 突击兵','E2 猛击兵','E3 狙击手','E4 投掷兵']);
      assert.ok(await friends.locator('.tc-add:last-child').isEnabled());
      assert.ok(await enemies.locator('.tc-add:last-child').isDisabled());
      assert.equal(await at('.tc-nodes .hud-btn').count(), 0);
      assert.equal(await at('.tc-nodes .tc-remove').count(), 5);
      assert.equal(await at('.tc-sandbox input.td2-range').count(), 1);
      assert.equal(await at('.tc-heading,.tc-cone,[data-heading],[data-cone],.tc-inspector input[type=range]').count(),0);
      assert.doesNotMatch(await at('.tc-inspector').innerText(), /朝向|视锥/);
      assert.equal(await at('.tc-node.enemy .tc-symbol polygon').count(), 4);
      const triangles = await at('.tc-node.enemy .tc-symbol polygon').evaluateAll(nodes => nodes.map(n => {
        const [a,b,c] = n.points, style = getComputedStyle(n);
        return {down: a.y === b.y && a.y < c.y && a.x < c.x && c.x < b.x, color: style.stroke, fill: style.fill};
      }));
      assert.ok(triangles.every(v => v.down && v.fill !== 'none'));
      assert.notEqual(triangles[0].color,triangles[1].color);
      assert.ok(triangles.slice(1).every(v => v.color === triangles[1].color));
      const enemyOpacity = () => at('.tc-links').evaluate(n => Number(getComputedStyle(n).opacity));
      const normalOpacity = await enemyOpacity();
      assert.ok(normalOpacity > .6);
      assert.equal(await at('.tc-aim:visible,.tc-aim-arrow:visible').count(), 0);
      assert.ok(await at('.tc-sandbox input.td2-range').evaluateAll(nodes => nodes.every(n =>
        getComputedStyle(n).appearance === 'none' && n.style.getPropertyValue('--range-fill').endsWith('%'))));
      const [background, ...notes] = await at('.tc-notes li').allTextContents();
      assert.equal(background, '本工具直接采用游戏原生武器、装备、脚本与 NPC 参数档案；但最终的仇恨合成、白甲伤害折算与转火判定未在本地客户端公开（主要由服务端结算），因此以下动态曲线与锁定结果仅作实验性对比推演。');
      assert.ok(notes.length >= 4 && notes.length <= 5);
      assert.match(notes.join(''), /保护门槛.*固定.*寻路.*AI 行为树.*盲射.*尚无实测/);
      assert.match(notes.join(''), /派生伤害.*不重复计命中.*动荡.*均摊.*机枪塔与无人机独立计分.*轮间另停 0\.5 s.*模型假设.*合成顺序.*待验证/);
      assert.doesNotMatch(await at('.pane-analysis').innerText(),
        /拖动节点|点击空白处|点击横条|点选曲线|点击色段|各敌人的锁定时长相加|点击沙盘节点/);
      assert.equal(await at('.tc-kpis + .tc-note').count(), 0);
      assert.match(await at('.tc-gantt').evaluate(n => n.previousElementSibling.textContent),/斜纹.*阵亡/);
      assert.match(await at('.tc-limit').innerText(),/保护门槛/);
      ok('separate factions, native slider styling, four default profiles and compact stats');
      assert.equal(await at('[data-series]').count(), 3);
      assert.equal(await at('.tc-period.dead').count(), 0);
      assert.equal(await at('[data-sim=buildTabs] .build-tab').count(), 2);
      assert.equal(await tc('rules').innerText(), '模拟规则与说明');
      assert.equal(await at('.tc-kpis').evaluate(n => n.closest('section').querySelector('.hud-sub').textContent), '实验性模拟 · 60 s');
      assert.equal(await at('.tc-columns span:last-child').innerText(),'净锁定');
      assert.match(await at('[data-kpi=p1] .hud-sub span:last-child').innerText(), /^\d+\.\d s$/);
      assert.equal(await field('派生传伤').inputValue(), 'damage-only');
      for (const [label, options] of Object.entries({
        '距离计算':['线性过渡','按档位取值'], '子弹计数':['每次开火','按弹丸数','不计子弹'],
        '受伤折算':['生命百分比','生命比例','不计伤害'], '仇恨衰减':['随视线自动衰减','关闭衰减'],
        '派生传伤':['仅计主目标','多目标受伤'], '目标血量':['无限血量木桩','真实血量 · 阵亡复活'],
      })) assert.deepEqual(await field(label).locator('option').allTextContents(), options, label);
      const decoySeconds = await at('[data-target=d1].tc-period').evaluateAll(bars =>
        bars.reduce((total,b) => total + (b.dataset.end-b.dataset.start) / 1e6,0));
      assert.ok(decoySeconds >= 16);
      assert.equal(await at('[data-kpi=d1] .tc-measure b').innerText(), decoySeconds.toFixed(1) + ' s');
      for (const card of await at('[data-kpi]').all()) {
        assert.match(await card.locator('.tc-measure b').innerText(), /^\d+\.\d s$/);
        assert.match(await card.locator('.tc-measure b').getAttribute('title'),/分别计时/);
        assert.match(await card.locator('.tc-measure span').getAttribute('title'),/存活总时长.*240\.0 s/);
        assert.match(await card.locator('.hud-sub span').first().getAttribute('title'),/复活后首次锁定/);
        assert.match(await card.locator('.hud-sub span').last().getAttribute('title'),/只计一次/);
      }
      await dimensions(1440, 'default');
      await capture('desktop');
      await at('.tc-native').screenshot({path:path.join(out,'native-folds.png')});
      await at('[data-sim=resultsPanel]').screenshot({path:path.join(out,'overview.png')});
      await tc('rules').click();
      await at('.tc-assumptions').screenshot({path:path.join(out,'assumptions.png')});
      await page.keyboard.press('Escape');
      await at('.tc-chart').hover();
      assert.equal(await at('.tc-hover circle:visible').count(), 3);
      assert.ok(await at('.tc-chart-tip').isVisible());
      await at('.tc-map').focus();
      await page.keyboard.press('Space');
      assert.equal(await tc('play').innerText(),'暂停');
      await page.keyboard.press('Space');
      await tc('zero').click();
      ok('dedicated worker and tool assets');
      await layout(1440,900,'wiki');
      await layout(1920,1080,'wiki');
      await at('.tc-observer').screenshot({path:path.join(out,'chart-1920.png')});
      ok('balanced columns, centered full-width board and stacked controls, labelled values and round key events after resize');
      const map = at('.tc-map');
      const zoom = n => at('[data-zoom="' + n + '"]').click();
      const coords = async id => at('[data-node=' + id + ']').evaluate(n => {
        const {e,f} = n.transform.baseVal.getItem(0).matrix;
        return [e,f];
      });
      const sameBoard = await page.evaluateHandle(() => ['.tc-map','.tc-timeline','[data-tc=time]','[data-node=p1]'].map(s => document.querySelector(s)));
      const stable = async () => assert.ok(await sameBoard.evaluate(nodes => nodes.every(n => n.isConnected)), 'lost map, player or scrubber');
      assert.equal(await map.getAttribute('data-size'),'40');
      const checkAxes = async size => {
        const axes = await map.evaluate(n => {
          const grid = n.querySelector('.tc-floor').getBoundingClientRect();
          const ticks = axis => [...n.querySelectorAll('[data-axis~=' + axis + ']')].map(t => {
            const r = t.getBoundingClientRect();
            return [parseFloat(t.textContent), axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2,
              r.left >= grid.left && r.top >= grid.top && r.right <= grid.right && r.bottom <= grid.bottom];
          });
          const origin = new DOMPoint(0,0).matrixTransform(n.querySelector('.tc-world').getScreenCTM());
          return {ratio:grid.width/n.getBoundingClientRect().width,x:ticks('x'),y:ticks('y'),dx:origin.x-grid.left,dy:origin.y-grid.bottom};
        });
        assert.ok(Math.abs(axes.ratio - 1) < .001, JSON.stringify(axes));
        assert.ok([...axes.x, ...axes.y].every(([, , inside]) => inside), JSON.stringify(axes));
        assert.ok(Math.abs(axes.dx)<1 && Math.abs(axes.dy)<1);
        for (const [axis,sign] of [['x',1],['y',-1]]) {
          assert.deepEqual(axes[axis].map(([v])=>v),Array.from({length:9}, (_,i) => i * size/8));
          assert.ok(axes[axis].every(([,v],i) => !i || (v-axes[axis][i-1][1])*sign > 0));
        }
      };
      await checkAxes(40);
      assert.equal(await at('.tc-node:visible').count(),7);
      const before = await coords('p1');
      const scale = await map.evaluate(n => n.getScreenCTM().a);
      await zoom(80);
      await checkAxes(80);
      assert.match(await map.getAttribute('aria-label'), /80 米沙盘.*方向键移动 1 米.*Shift 移动 5 米/);
      assert.deepEqual(await coords('p1'),before);
      assert.ok(Math.abs(scale / await map.evaluate(n => n.getScreenCTM().a) - 2) < .001);
      await zoom(40);
      const checkGlobal = async () => {
        assert.ok(await at('.tc-inspector').isHidden());
        assert.equal(await at('.tc-pick[aria-pressed=true],.tc-node[aria-pressed=true]').count(),0);
        assert.equal(await at('.tc-aim:visible,.tc-aim-arrow:visible').count(),0);
        assert.equal(await enemyOpacity(),normalOpacity);
        assert.ok(await at('.tc-links [data-ray][data-target]:visible').count());
        assert.equal(await at('.tc-observer').getAttribute('data-observing'),'e2');
        assert.ok(await at('.tc-chart').isVisible());
        assert.equal(await tc('clock').getAttribute('data-time'),'4050000');
        await stable();
      };
      await time(4.05);
      for (const [id,tag,attr] of [['e2','polygon','points'],['d1','rect','width'],['p1','circle','r']]) {
        await pick(id);
        const node = at('[data-node=' + id + '][aria-pressed=true]');
        const ring = node.locator('.tc-ring');
        assert.equal(await ring.evaluate(n=>n.localName),tag);
        if (tag === 'polygon') {
          assert.equal(await ring.getAttribute('transform'),null);
          assert.equal(await ring.getAttribute('points'),'-5.46,-3.15 5.46,-3.15 0,6.3');
          assert.equal(await node.locator('.tc-symbol polygon').getAttribute('points'),'-4.16,-2.4 4.16,-2.4 0,4.8');
          const triangles = await node.evaluate(n => {
            // Measure perpendicular distances in the same local coordinates for every edge.
            const distances = selector => {
              const points = [...n.querySelector(selector).points];
              return points.map((a,i) => {
                const b = points[(i+1)%3];
                return Math.abs(a.x*b.y - b.x*a.y) / Math.hypot(b.x-a.x, b.y-a.y);
              });
            };
            const b = n.querySelector('text').getBBox();
            return {inner: distances('.tc-symbol polygon'), outer: distances('.tc-ring'), center:[b.x+b.width/2,b.y+b.height/2]};
          });
          for (const [i,r] of triangles.inner.entries()) {
            assert.ok(Math.abs(r - 2.4) < .002 && Math.abs(triangles.outer[i] - r - .75) < .002,JSON.stringify(triangles));
          }
          assert.ok(triangles.center.every(c=>Math.abs(c)<.5),JSON.stringify(triangles));
          await at('.tc-sandbox').screenshot({path:path.join(out,'enemy.png')});
        } else assert.equal(await ring.getAttribute(attr),await node.locator('.tc-symbol ' + tag).getAttribute(attr));
        assert.equal(await ring.evaluate(n=>getComputedStyle(n).stroke),'rgb(255, 255, 255)');
        await map.screenshot({path:path.join(out,'selection-'+id+'.png')});
      }
      assert.ok(await at('.tc-aim-arrow').isVisible());
      assert.ok(await at('.tc-links .dim').count());
      await map.click({position:{x:12,y:12}});
      await checkGlobal();
      await at('.tc-sandbox').screenshot({path:path.join(out,'global.png')});
      const selectedPlayer = at('[data-node=p1] .tc-symbol');
      await selectedPlayer.click();
      assert.ok(await at('.tc-aim-arrow').isVisible());
      await selectedPlayer.click();
      await checkGlobal();
      await pick('p1');
      await at('[data-sim=btnExportBuild]').click();
      await page.keyboard.press('Escape');
      assert.ok(await at('[data-sim=modalBackdrop]').isHidden());
      assert.ok(await at('.tc-aim-arrow').isVisible());
      await field('X / m').press('Escape');
      await checkGlobal();
      await map.scrollIntoViewIfNeeded();
      const pt = await selectedPlayer.boundingBox();
      await page.mouse.move(pt.x + pt.width / 2, pt.y + pt.height / 2);
      await page.mouse.down();
      await page.mouse.move(pt.x + 70, pt.y - 30, {steps:4});
      assert.notDeepEqual(await coords('p1'),before);
      await page.keyboard.press('Escape');
      await page.mouse.up();
      assert.deepEqual(await coords('p1'),before);
      await checkGlobal();
      // Hold the first reply open. Entering the pre-drag X must supersede that job.
      await pick('p1');
      await page.evaluate(() => {
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function(message, ...args) {
          if (message.action !== 'threat') return send.call(this, message, ...args);
          Worker.prototype.postMessage = send;
        };
      });
      await map.scrollIntoViewIfNeeded();
      const pos = await selectedPlayer.boundingBox();
      await page.mouse.move(pos.x + pos.width / 2, pos.y + pos.height / 2);
      await page.mouse.down();
      await page.mouse.move(pos.x + pos.width / 2 + 5 * scale, pos.y + pos.height / 2, {steps:3});
      await page.mouse.up();
      assert.equal(+await field('X / m').inputValue(), before[0] + 5);
      await set('X / m', before[0]);
      assert.deepEqual(await coords('p1'),before);
      ok('restoring a pre-drag coordinate while the previous worker request is pending');
      await pick('p1'); await chip('p1').click();
      await checkGlobal();
      await pick('e1'); await time(0);
      ok('inset grid, matching node outlines and global view on blank, second click or Esc with observer and time preserved');
      assert.equal(await field('距离圈').count(),0);
      assert.equal(await at('.tc-band').count(),1);
      const radii = () => at('.tc-rings circle').evaluateAll(nodes => nodes.map(n => +n.getAttribute('r')));
      assert.deepEqual(await radii(),[3,8,25,50,80]);
      await at('[data-node=e2] .tc-symbol').click();
      assert.deepEqual(await radii(),[3,15,30,50,80]);
      await at('[data-node=p1] .tc-symbol').click();
      assert.equal(await at('.tc-rings').getAttribute('data-center'),'e1');
      assert.equal(await field('距目标距离 / m').count(), 0);
      assert.equal(await field('侧翼').count(), 0);
      const aim = at('.tc-aim');
      assert.ok(await aim.isVisible());
      assert.ok(await at('.tc-links .dim').first().evaluate(n => Number(getComputedStyle(n).opacity) <= 1/3));
      assert.equal(await at('.tc-aim-arrow:visible').count(),1);
      assert.match(await at('.tc-aim-line').getAttribute('d'), /^M[-.\d]+ [-.\d]+L[-.\d]+ [-.\d]+$/);
      assert.equal(await aim.getAttribute('data-actor'),'p1');
      await pick('d1');
      assert.equal(await at('.tc-aim:visible,.tc-aim-arrow:visible').count(),0);
      assert.equal(await enemyOpacity(),normalOpacity);
      await pick('p1');
      assert.equal(await aim.getAttribute('data-target'),'e1');
      assert.match(await at('.tc-ruler text').textContent(), /^\d+ m$/);
      assert.ok(await aim.evaluate(n => {
        const style = key => getComputedStyle(n.closest('svg').querySelector('.tc-aim-' + key));
        const player = getComputedStyle(document.querySelector('[data-node=p1] .tc-symbol circle'));
        const center = el => new DOMPoint().matrixTransform(el.getScreenCTM());
        const t = center(document.querySelector('[data-node=e1]'));
        const ray = document.querySelector('[data-ray=e1][data-target=p1]');
        const from = path => path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
        const arrow = center(n.closest('svg').querySelector('.tc-aim-arrow')), a = center(document.querySelector('[data-node=p1]'));
        const dist = (p,q) => Math.hypot(p.x-q.x,p.y-q.y);
        const offset = p => ((p.x-a.x)*(t.y-a.y) - (p.y-a.y)*(t.x-a.x)) / dist(t,a);
        const aimOffset = offset(from(n.querySelector('.tc-aim-line'))), lockOffset = offset(from(ray));
        return dist(t,arrow) < dist(a,arrow) && Math.abs(offset(arrow)-aimOffset) < .02 &&
          Math.abs(Math.abs(aimOffset)-5) < .02 && Math.abs(aimOffset+lockOffset) < .02 &&
          getComputedStyle(ray).strokeDasharray !== 'none' && style('line').strokeDasharray === 'none' &&
          style('line').stroke === player.fill && style('arrow').fill === player.fill &&
          style('edge').stroke !== player.fill && parseFloat(style('edge').strokeWidth) > parseFloat(style('line').strokeWidth);
      }));
      await at('.tc-sandbox').screenshot({path:path.join(out,'attack-order.png')});
      for (const name of ['X / m','Y / m']) assert.equal(await field(name).getAttribute('step'), '1');
      await set('X / m', 23.7);
      assert.deepEqual(await coords('p1'),[24,before[1]]);
      await time(4.05);
      await at('[data-sim=resultsPanel]').screenshot({path:path.join(out,'results-4s.png')});
      await at('.tc-observer').screenshot({path:path.join(out,'chart-4s.png')});
      assert.equal(await at('[data-native=events] .tc-event-row').count(),0);
      await drag('[data-node=p1]', 5.18, 20.26, {reference:'e1', expected:'14 m', snapshot:'ruler'});
      assert.deepEqual(await coords('p1'),[5,20]);
      await drag('[data-node=p1]', 5, 31, {reference:'e1',expected:'3 m'});
      assert.ok(await at('.tc-aim-arrow').isVisible());
      await map.screenshot({path:path.join(out,'near.png')});
      await drag('[data-node=p1]', 7.28, 20.24, {fine:true,reference:'e1',expected:'14 m'});
      assert.deepEqual(await coords('p1'),[7,20]);
      await drag('[data-node=e1]', 6, 37, {reference:'p1'});
      assert.equal(await enemyOpacity(),normalOpacity);
      assert.equal(await at('.tc-aim:visible,.tc-aim-arrow:visible').count(),0);
      assert.equal(await tc('clock').getAttribute('data-time'),'4050000');
      await stable();
      await zoom(80);
      await set('X / m',80); await set('Y / m',0);
      assert.deepEqual(await coords('e1'),[80,0]);
      await zoom(40);
      await checkAxes(40);
      assert.ok(await at('[data-node=e1]').isHidden());
      await pick('e1');
      assert.equal(await map.getAttribute('data-size'),'80');
      await zoom(40);
      await drag('[data-node=p1]', 17, 9, {reference:'e1'});
      assert.deepEqual(await coords('p1'),[17,9]);
      assert.equal(await map.getAttribute('data-size'),'80');
      await pick('e1');
      await set('X / m',0);
      const corner = await at('[data-node=e1]').evaluate(n => {
        const origin = new DOMPoint().matrixTransform(n.getScreenCTM());
        const grid = n.closest('svg').querySelector('.tc-floor').getBoundingClientRect();
        return Math.hypot(origin.x-grid.left,origin.y-grid.bottom);
      });
      assert.ok(corner < 1);
      await pick('p1');
      await at('.tc-sandbox').screenshot({path:path.join(out,'corner.png')});
      assert.equal(await at('[data-axis="x y"]').evaluate(t => getComputedStyle(t).visibility), 'hidden');
      const tickGaps = await map.evaluate(n => {
        const ring = n.querySelector('.tc-bracket[data-shooter=p1]').getBoundingClientRect(), view = n.getBoundingClientRect();
        return [...n.querySelectorAll('[data-axis]')].filter(t => getComputedStyle(t).visibility !== 'hidden').map(t => {
          const box = t.getBoundingClientRect();
          const onAxis = t.dataset.axis === 'x' ? +t.getAttribute('y') === 78.4 : +t.getAttribute('x') === 2.3;
          return [t.dataset.axis, t.textContent, onAxis ? 0 : -1, box.left-view.left, view.bottom-box.bottom,
            Math.max(ring.left-box.right, box.top-ring.bottom, box.left-ring.right, ring.top-box.bottom)];
        });
      });
      assert.deepEqual(tickGaps.filter(([, , ...gaps]) => Math.min(...gaps) < 0),[],
        'origin reticle overlaps a tick or a label leaves the map');
      await stable();
      await pick('p2');
      const oldY = await at('[data-node=p2]').evaluate(n => n.getScreenCTM().f);
      await at('[data-node=p2]').press('ArrowUp'); await idle();
      assert.ok(await at('[data-node=p2]').evaluate(n => n.getScreenCTM().f) < oldY);
      await at('[data-node=p2]').press('Shift+ArrowLeft'); await idle();
      assert.deepEqual(await coords('p2'),[29,7]);
      assert.match(await at('[data-node=p2]').getAttribute('aria-label'), /\(29, 7\) m/);
      await stable();
      await sameBoard.dispose();
      await at('[data-sim=btnResetDefault]').click(); await idle();
      await dimensions(1440,'reset');
      ok('origin and increasing axes at both scales, target ring, colored arrow, integer ruler, drag and keyboard');
      const observe = at('[data-observer=e2]');
      await observe.press('Enter');
      assert.ok(await observe.evaluate(n => document.activeElement === n));
      assert.equal(await at('.tc-observer').getAttribute('data-observing'),'e2');
      const periods = at('[data-gantt=e3] .tc-period');
      assert.equal(await at('[data-gantt=e3] .tc-period[tabindex="0"]').count(), 1);
      await periods.first().press('ArrowRight');
      assert.ok(await periods.nth(1).evaluate(n => document.activeElement === n));
      await page.keyboard.press('Enter');
      assert.ok(await periods.nth(1).evaluate(n => document.activeElement === n));
      assert.equal(await at('.tc-observer').getAttribute('data-observing'),'e3');
      assert.ok(await at('.tc-stack .negative').count());
      assert.ok(await at('.tc-break > b').evaluateAll(ns => ns.every(n => /\.\d$/.test(n.innerText))));
      ok('Gantt row and segment keyboard focus, arrow navigation and negative script shading');
      await at('[data-gantt=e3] [data-target=d1]').click();
      assert.equal(await tc('clock').getAttribute('data-time'), String(8*second));
      assert.equal(await tc('watching').locator('b').innerText(), 'D1');
      assert.match(await tc('watching').innerText(),/^当前锁定/);
      assert.equal(await at('[data-ray=e3]').getAttribute('data-target'), 'd1');
      const watching = await at('[data-ray][data-target=d1]').count();
      assert.ok(watching > 0);
      assert.equal(Number(await at('[data-node=d1] .tc-counter').textContent()), watching);
      assert.match(await at('[data-parts=d1]').innerText(), /2,280/);
      await at('.tc-chart').click({position:{x: 100, y: 78}});
      const t = Number(await tc('clock').getAttribute('data-time'));
      assert.ok(t > 8 * second && t < 23 * second, t);
      await tc('play').click();
      await page.waitForFunction(t => Number(document.querySelector('[data-tc=clock]').dataset.time) > t + 150000, t);
      await tc('play').click();
      assert.equal(await tc('play').innerText(), '播放');
      assert.equal(await tc('time').getAttribute('max'), '60');
      assert.ok(await at('.tc-chart [data-event="effect.state"]').count() > 0);
      for (const speed of [1,2,4]) {
        await at('[data-speed="'+speed+'"]').click();
        assert.equal(await at('.tc-speed [aria-pressed=true]').innerText(),speed+'×');
        const ratio = await page.evaluate(async () => {
          const play = document.querySelector('[data-tc=play]');
          const clock = document.querySelector('[data-tc=clock]');
          const t0 = +clock.dataset.time;
          const start = performance.now();
          play.click();
          return new Promise(resolve => {
            let last = t0;
            function sample(t) {
              const now = +clock.dataset.time;
              if (now > last && t - start > 130) {
                document.querySelector('[data-tc=zero]').click();
                return resolve((now - t0) / (1000 * (t-start)));
              }
              last = now;
              if (t-start > 2200) return resolve(0);
              requestAnimationFrame(sample);
            }
            requestAnimationFrame(sample);
          });
        });
        assert.ok(Math.abs(ratio-speed) < .12, 'playback speed ' + ratio + ' vs ' + speed);
        assert.equal(await tc('clock').getAttribute('data-time'),'0');
        assert.equal(await tc('play').innerText(),'播放');
        assert.equal(await tc('time').evaluate(n=>n.style.getPropertyValue('--range-fill')),'0%');
      }
      await time(30);
      assert.equal(await tc('time').evaluate(n=>n.style.getPropertyValue('--range-fill')),'50%');
      ok('1x, 2x and 4x real playback, pause and reset to zero, scrub fill');
      await time(60);
      await tc('time').press('ArrowLeft');
      assert.equal(await tc('clock').getAttribute('data-time'), String(59.9*second));
      await time(9);
      await at('[data-parts=p1]').click();
      const breakdown = at('[data-parts=p1] + .tc-explanation');
      assert.match(await breakdown.innerText(), /衰减/);
      assert.match(await breakdown.innerText(), /-570/);
      await at('.tc-observer').screenshot({path:path.join(out, 'breakdown.png')});
      await time(24);
      assert.doesNotMatch(await breakdown.innerText(), /-570/);
      await time(9);
      await at('[data-parts=p1]').click();
      await capture('decoy');
      ok('Gantt seek, curve seek, linked markers, focus counters and playback');
      await at('.build-tab-main').nth(1).click();
      assert.equal(await tc('sheet').getAttribute('data-b'), '0');
      await time(10);
      assert.equal(await tc('sheet').getAttribute('data-b'), '1.5');
      await time(30);
      assert.equal(await tc('sheet').getAttribute('data-b'), '0.5');
      await time(14);
      await set('拔出时刻 / s', 9);
      assert.equal(await tc('sheet').getAttribute('data-b'), '0.5');
      await set('此前收起 / s', 1);
      assert.equal(await tc('sheet').getAttribute('data-b'), '1.5');
      await capture('pandora');
      const nativeBuild = await exportBuild(page);
      const group = page.getByRole('group', {name: /扰乱/});
      await group.getByRole('button', {name:'持续生效'}).click(); await idle();
      assert.equal(await tc('sheet').getAttribute('data-b'), '0');
      assert.equal(await field('拔出时刻 / s').count(), 0);
      await group.getByRole('button', {name:'禁用'}).click(); await idle();
      assert.equal(await tc('sheet').getAttribute('data-b'), '0.5');
      await group.getByRole('button', {name:'按触发'}).click(); await idle();
      assert.equal(await tc('sheet').getAttribute('data-b'), '1.5');
      ok('carried talent controls and exact phase boundaries');
      await at('[data-zoom="80"]').click();
      await drag('[data-node=p1]', 14, 64);
      assert.ok(Math.abs(Number(await field('X / m').inputValue()) - 14) < .5);
      assert.ok(Math.abs(Number(await field('Y / m').inputValue()) - 64) < .5);
      assert.equal(await at('.build-tab.active .build-code').innerText(), 'P1');

      await drag('[data-node=d1]', 46, 43);
      assert.ok(Math.abs(Number(await field('X / m').inputValue()) - 46) < .5);
      await choose('技能分阶', '7');
      assert.equal(await field('技能分阶').inputValue(), '7');
      await drag('[data-node=e2]', 63, 18);
      assert.match(await at('.tc-limit').innerText(), /×2 /);
      assert.deepEqual(await coords('e2'), [63,18]);
      assert.ok(await aim.isHidden());
      await at('[data-node=e1]').press('ArrowRight'); await idle();
      assert.equal(await at('.tc-observer').getAttribute('data-observing'), 'e1');
      assert.equal(await field('X / m').inputValue(), '6');
      await at('[data-node=e1]').press('ArrowLeft'); await idle();
      await pick('e2');
      const file = key => fs.readFile(path.resolve(__dirname,'../../data/damage-simulator/'+key+'.json'));
      const {readCombatCatalog} = await import('../../simulator/catalog.mjs');
      const {defaultGear,defaultWeapon} = await import('../../simulator/loadout.mjs');
      const db = await readCombatCatalog(await file('projection'),await file('combat'));
      const archetypes = await field('兵种').locator('option').evaluateAll(os => os.map(o => [o.value,o.label]));
      assert.deepEqual(archetypes.map(([key])=>key).sort(),[...Object.keys(db.combat.representatives),'thrower','melee'].sort());
      assert.deepEqual(await field('难度').locator('option').allTextContents(),['普通','困难','挑战','英雄','大师','传奇']);
      const rank = value => at('.tc-inspector [data-npc-role=' + value + ']');
      for (const [key, name] of archetypes) {
        await choose('兵种', key);
        assert.equal(await chip('e2').innerText(),'E2 ' + name);
        assert.equal(await at('.tc-pick-curve [aria-pressed=true]').innerText(),'E2 ' + name);
        assert.equal(await at('[data-node=e2] .tc-symbol text').textContent(),'E2');
      }
      await choose('难度','5');
      await choose('兵种','heavy');
      assert.ok(await rank('Named').isDisabled());
      await choose('兵种','tank');
      assert.ok(await rank('None').isDisabled() && await rank('Veteran').isDisabled());
      await choose('兵种','bigdog');
      assert.ok(await rank('None').isDisabled());
      await choose('兵种','thrower');
      await rank('Named').click(); await idle();
      assert.equal(await rank('Named').getAttribute('aria-pressed'),'true');
      const thrower = Object.values(db.combat.npcs).find(n => n.native === 'leg_thrower_named');
      const key = thrower.profile.split('/')[0] + '/Named/0';
      assert.equal(Number(await tc('enemy-hp').getAttribute('title')),db.combat.profiles[key].cases['40/5/2'][0]);
      assert.equal(await chip('e2').innerText(),'E2 投掷兵');
      for (const width of [320,390,1440]) {
        await dimensions(width,'enemy selector');
        await at('.tc-inspector').screenshot({path:path.join(out,'selector-'+width+'.png')});
      }
      ok('all representative types and difficulties, rank limits, level 40 party health and synchronized labels');
      await at('[data-curve=e1]').click();
      assert.equal(await at('.tc-observer').getAttribute('data-observing'), 'e1');
      await at('[data-curve=e2]').click();
      await at('[data-node=e1] .tc-symbol').click();
      assert.equal(await at('.tc-observer').getAttribute('data-observing'), 'e1');
      assert.match(await at('.tc-limit').innerText(), /×1\.15/);
      await pick('p1');
      const shield = at('[data-node=p1] .tc-cover');
      const shieldFill = () => shield.locator('.tc-shield').evaluate(n => getComputedStyle(n).fill);
      const mutedShield = await shieldFill();
      assert.ok(await shield.locator('.tc-slash').isVisible());
      assert.ok(await shield.locator('.tc-blocked').isHidden());
      assert.deepEqual(await field('掩体状态').locator('button').allTextContents(),['平地暴露','半身掩体','掩体暴露','全身掩体']);
      await choose('掩体状态', 'exposed');
      assert.match(await at('.tc-inspector .hud-sub').innerText(),/持续露身/);
      assert.ok(await shield.locator('.tc-slash').isHidden());
      assert.notEqual(await shieldFill(),mutedShield);
      await choose('攻击目标', 'e2');
      const boxes = await at('.tc-bracket[data-enemy=e2]').evaluateAll(paths => paths.map(p => {
        const {x, y, width, height} = p.getBoundingClientRect();
        return [x + width/2, y + height/2, width, height];
      }));
      assert.equal(boxes.length,2);
      assert.ok(boxes[1][2] > boxes[0][2] && boxes[1][3] > boxes[0][3]);
      assert.ok(Math.abs(boxes[0][0] - boxes[1][0]) < .1 && Math.abs(boxes[0][1] - boxes[1][1]) < .1);
      await choose('开火模式', 'none');
      assert.equal(await checkTargets(), 'e2');
      assert.equal(await at('.tc-bracket[data-shooter=p1],.tc-aim:visible').count(),0);
      assert.equal(await at('[data-node=p1] .tc-state').count(),0);
      assert.equal(await at('[data-node=p1] .tc-fire title').textContent(),'禁止开火');
      assert.ok(await at('[data-node=p1] .tc-fire .tc-slash').isVisible());
      await choose('掩体状态', 'full_cover');
      assert.match(await at('[data-node=p1] .tc-cover title').textContent(),/无视线/);
      assert.ok(await shield.locator('.tc-slash').isHidden());
      assert.ok(await shield.locator('.tc-blocked').isVisible());
      await field('倒地').check(); await idle();
      assert.equal(await field('掩体状态').count(),0);
      assert.equal(await selectedChoice('倒地视线'),'hidden');
      assert.deepEqual(await field('倒地视线').locator('button').allTextContents(), ['可见','被遮挡']);
      assert.deepEqual(await field('倒地视线').locator('button').evaluateAll(os => os.map(o=>o.dataset.choice)),['visible','hidden']);
      assert.ok(await field('开火模式').locator('button').evaluateAll(bs => bs.length && bs.every(b => b.disabled)));
      assert.ok(await field('攻击目标').isDisabled());
      assert.equal(await selectedChoice('开火模式'),'none');
      assert.equal(await at('.tc-bracket[data-shooter=p1]').count(),0);
      assert.equal(await field('开始 / s').count(),0);
      assert.ok(await shield.isHidden() && await aim.isHidden());
      assert.equal(await at('[data-node=p1]').getAttribute('data-cover'), null);
      await at('.tc-inspector').screenshot({path:path.join(out,'down-inspector.png')});
      assert.match(await at('[data-node=p1] .tc-down title').textContent(),/倒地.*被遮挡/);
      await choose('倒地视线','visible');
      assert.ok(await at('[data-node=p1] .tc-down').isVisible());
      assert.ok(await at('[data-node=p1] .tc-fire').isHidden());
      assert.match(await at('[data-node=p1] .tc-down title').textContent(), /倒地.*可见/);
      assert.doesNotMatch(await at('[data-node=p1]').getAttribute('class'),/no-los|exposed/);
      await at('.tc-map').screenshot({path:path.join(out,'down.png')});
      await tc('rules').click();
      await choose('距离计算', 'step');
      await choose('子弹计数', 'pellet');
      await choose('受伤折算', 'fraction');
      await choose('仇恨衰减', 'none');
      await field('应用当前目标保护倍率').uncheck(); await idle();
      await page.keyboard.press('Escape');
      assert.match(await at('.tc-limit').innerText(), /×1 /);
      await capture('policies');
      ok('drag players, decoys and enemies, retargeting, downed badges, profiles and model switches');

      await ledgers(true);
      for (const selector of ['.tc-kpis','.tc-chart','.tc-period','.tc-links [data-target]','.tc-watch']) {
        assert.ok(await at(selector + ':visible').count(),selector);
      }
      assert.equal(await tc('clock').getAttribute('data-time'), String(14*second));
      const raw = await at('[data-native=enemy] .tc-raw').innerText();
      assert.ok(await at('[data-native=enemy] dt').evaluateAll(nodes => nodes.every(n =>
        n.getBoundingClientRect().height < 2 * parseFloat(getComputedStyle(n).lineHeight))));
      for (const key of ['mySkillBaseThreat','myAllyKilledActionThreat','myFlankingBaseThreat','myFlankedBaseThreat','myInVisionConeBaseThreat']) {
        assert.ok(raw.includes(key), key);
      }
      const rawDistances = await at('[data-sim=resultsPanel] .tc-source').allInnerTexts();
      assert.ok(rawDistances.length && rawDistances.every(line=>/\d+ m/.test(line) && !/\d+\.\d+ m|锥内|锥外/.test(line)));
      await dimensions(1440, 'native');
      await capture('native');
      await at('[data-native=enemy]').screenshot({path:path.join(out,'profile.png')});
      await pick('e2');
      assert.equal(await at('[data-native][open]').count(),3);
      assert.match(await at('[data-native=enemy]').innerText(), /leg_thrower_named/);
      await time(10);
      await choose('事件类型', 'damage');
      assert.ok(await at('.tc-event-row').count());
      const first = at('.tc-event-row').first();
      const eventTime = await first.getAttribute('data-at');
      await at('[data-native=events]').screenshot({path:path.join(out,'ledger.png')});
      await first.click();
      assert.equal(await tc('clock').getAttribute('data-time'), eventTime);
      await ledgers(false);
      assert.equal(await at('.tc-observer').getAttribute('data-observing'), 'e2');
      assert.equal(await tc('clock').getAttribute('data-time'), eventTime);
      ok('collapsed native ledgers and precise event seeking alongside the dynamic map and chart');

      await at('[data-sim=btnResetDefault]').click(); await idle();
      await pick('p1');
      const player = at('[data-node=p1]');
      assert.equal(await selectedChoice('开火模式'), 'continuous');
      assert.equal(await selectedChoice('掩体状态'), 'out');
      assert.equal(await field('开始 / s').inputValue(), '0');
      assert.equal(await field('结束 / s').inputValue(), '60');
      await choose('开火模式','burst');
      await choose('掩体状态','peek');
      for (const label of ['开始 / s','结束 / s','每轮开火 / s','每轮停火 / s']) {
        assert.equal(await field(label).getAttribute('step'),'1');
        if (label.startsWith('每轮')) assert.equal(await field(label).inputValue(),'3');
      }
      await set('开始 / s', 1);
      await set('结束 / s', 16);
      await set('每轮开火 / s', 2);
      await time(1.4);
      assert.ok(await player.locator('.tc-cover .tc-shield').isVisible());
      assert.ok(await shield.locator('.tc-slash').isHidden());
      await field('倒地').check(); await idle();
      assert.equal(await selectedChoice('倒地视线'),'visible');
      assert.equal(await selectedChoice('开火模式'),'none');
      assert.equal(await field('每轮开火 / s').count(),0);
      assert.ok(await shield.isHidden());
      await field('倒地').uncheck(); await idle();
      assert.equal(await selectedChoice('掩体状态'),'peek');
      assert.equal(await selectedChoice('开火模式'),'burst');
      const fireBadge = player.locator('.tc-fire');
      const flash = fireBadge.locator('path.tc-flash');
      assert.equal(await flash.count(),1);
      const outline = await flash.getAttribute('d');
      assert.ok(await flash.isVisible());
      assert.equal(await fireBadge.locator('title').textContent(), '开火中');
      assert.ok(await fireBadge.locator('.tc-slash').isHidden());
      const flashColor = () => flash.evaluate(el => getComputedStyle(el).fill);
      const liveColor = await flashColor();
      assert.match(await player.locator('.tc-cover title').textContent(), /暴露/);
      assert.match(await player.getAttribute('class'),/\bexposed\b/);
      await at('.tc-sandbox').screenshot({path: path.join(out,'burst-player.png')});
      await time(3);
      assert.doesNotMatch(await player.getAttribute('class'),/\bexposed\b/);
      assert.equal(await fireBadge.locator('title').textContent(),'停火中');
      assert.notEqual(await flashColor(),liveColor);
      assert.equal(await flash.getAttribute('d'), outline);
      assert.ok(await fireBadge.locator('.tc-slash').isVisible());
      assert.match(await player.locator('.tc-cover title').textContent(),/缩回.*有视线/);
      await at('.tc-map').screenshot({path:path.join(out,'fire-pause.png')});
      await choose('掩体状态','full_cover');
      assert.match(await player.locator('.tc-cover title').textContent(),/无视线/);
      assert.equal(await at('[data-ray][data-target=p1]').count(),0);
      await time(6.05);
      assert.match(await player.getAttribute('class'),/\bexposed\b/);
      assert.doesNotMatch(await player.getAttribute('class'),/\bno-los\b/);
      await ledgers(true);
      await choose('事件类型','fire');
      assert.ok(await at('.tc-event-row').count());
      await time(4);
      assert.equal(await at('.tc-event-row').count(),0);
      assert.match(await at('[data-sim=resultsPanel] .tc-source').first().innerText(), /无视线/);
      await time(1);
      assert.match(await at('[data-sim=resultsPanel] .tc-source').first().innerText(), /暴露/);
      for (const width of [1920,1440,1280,1100,768,390,360,320]) {
        await dimensions(width,'burst');
        const controls = await at('.tc-fields select,.tc-fields .tc-switches button').evaluateAll(ns =>
          ns.map(n => {
            const {top, height} = n.getBoundingClientRect();
            return {top, height, clipped: n.scrollWidth > n.clientWidth};
          }));
        assert.equal(controls.length, 8);
        assert.ok(controls.every(n => !n.clipped && n.height === controls[0].height), JSON.stringify({width, controls}));
        if (width >= 768) assert.ok(controls.every(n => n.top === controls[0].top), JSON.stringify({width, controls}));
      }
      await at('.tc-sandbox').screenshot({path:path.join(out,'burst-320.png')});
      await dimensions(1440,'burst desktop');
      await choose('开火模式','none');
      assert.equal(await field('开始 / s').count(),0);
      assert.equal(await field('每轮开火 / s').count(),0);
      assert.equal(await at('.tc-event-row').count(),0);
      await choose('掩体状态','exposed');
      assert.match(await player.getAttribute('class'),/\bexposed\b/);
      assert.equal(await fireBadge.locator('title').textContent(),'禁止开火');
      assert.equal(await flash.getAttribute('d'),outline);
      assert.notEqual(await flashColor(),liveColor);
      assert.ok(await fireBadge.locator('.tc-slash').isVisible());
      await map.screenshot({path:path.join(out,'fire-disabled.png')});
      await ledgers(false);
      await time(14);
      assert.match(await at('[data-parts=p1]').innerText(),/行动 0/);
      ok('silent support and burst windows, peek and full cover synchronized with the events ledger');

      await at('[data-sim=btnResetDefault]').click(); await idle();
      const doc = await exportBuild(page);
      const ordinary = structuredClone(loadoutPresets[4]);
      doc.gear.kneepads = defaultGear(db,'B005013567B5935200036DD2A7E091D1');
      await importBuild(page, doc); await idle();
      assert.equal((await exportBuild(page)).gear.kneepads.uid, doc.gear.kneepads.uid);
      const transfer = '派生传伤';
      await pick('e3');
      assert.equal(await field(transfer).inputValue(),'damage-only');
      await choose(transfer, 'off');
      assert.equal(await field(transfer).inputValue(),'off');
      const inspectDamage = async pattern => {
        await ledgers(true);
        await time(0);
        await choose('事件类型','damage');
        if (pattern) {
          assert.match(await at('.tc-events').innerText(),pattern);
          assert.match(await at('[data-native=events]').innerText(),/派生传伤按实验性策略结算/);
          await choose('事件类型','fire');
          assert.equal(await at('.tc-event-row').count(),0);
        } else assert.equal(await at('.tc-event-row').count(),0);
        await ledgers(false);
      };
      await ledgers(true);
      assert.match(await at('.tc-input-card').first().innerText(),/传伤已关闭/);
      await inspectDamage(null);
      await choose(transfer,'damage-only');
      await inspectDamage(/实验 · 动荡均摊/);
      const turmoil = page.getByRole('group',{name:/迷惑/});
      await turmoil.getByRole('button',{name:'禁用'}).click(); await idle();
      await inspectDamage(null);
      await turmoil.getByRole('button',{name:'启用'}).click(); await idle();
      await inspectDamage(/动荡均摊/);
      await ledgers(true);
      assert.match(await at('.tc-input-card').first().innerText(),/武器伤害转移 50% · 半径 30 m/);
      await choose('事件类型','damage');
      await at('[data-sim=resultsPanel]').screenshot({path:path.join(out,'turmoil.png')});
      await ledgers(false);
      await importBuild(page, ordinary); await idle();
      await pick('e3');
      assert.equal(await field('总标记数').inputValue(),'0');
      assert.equal(await field('总标记数').locator('option').last().getAttribute('value'),'5');
      await inspectDamage(/谈判传伤/);
      await choose('总标记数','1');
      await inspectDamage(null);
      await choose('总标记数','2');
      await inspectDamage(/谈判传伤/);
      await choose(transfer,'off');
      await inspectDamage(null);
      ok('native gear JSON, talent toggles, mark cap and secondary damage with no duplicate shots');

      await at('[data-sim=btnResetDefault]').click(); await idle();
      await tc('rules').click();
      await choose('目标血量', 'health');
      assert.equal(await at('.tc-life + .hud-sub').innerText(), '仅按投影生命值结算');
      await page.keyboard.press('Escape');
      await pick('e1');
      await choose('难度','5');
      await choose('兵种','thrower');
      await rank('Named').click(); await idle();
      assert.equal(Number(await tc('enemy-hp').getAttribute('title')),db.combat.profiles[key].cases['40/5/2'][0]);
      const namedDeath = +await at('[data-gantt=e1] .dead').first().getAttribute('data-start');
      await rank('None').click(); await idle();
      // These ranks share health, but their native armor differs. Armor is excluded from this model.
      const basicKey = thrower.profile.split('/')[0] + '/None/0';
      const [basicHp, basicArmor] = db.combat.profiles[basicKey].cases['40/5/2'];
      assert.equal(basicHp,db.combat.profiles[key].cases['40/5/2'][0]);
      assert.notEqual(basicArmor,db.combat.profiles[key].cases['40/5/2'][1]);
      assert.equal(+await at('[data-gantt=e1] .dead').first().getAttribute('data-start'), namedDeath);
      await choose('难度','1');
      assert.ok(+await tc('enemy-hp').getAttribute('title') < basicHp);
      assert.ok(+await at('[data-gantt=e1] .dead').first().getAttribute('data-start') < namedDeath);
      await choose('兵种','assault');
      await choose('难度','4');
      await tc('rules').click();
      await set('复活延迟 / s', 3.5);
      await page.keyboard.press('Escape');
      for (const type of ['target.death','target.spawn']) assert.ok(await at('.tc-chart [data-event="' + type + '"]').count());
      const dead = at('[data-gantt=e1] .dead').first();
      const start = Number(await dead.getAttribute('data-start'));
      assert.equal(Number(await dead.getAttribute('data-end')) - start, 3.5 * second);
      await dead.click();
      assert.equal(await tc('watching').innerText(), '已阵亡 · 3.5 s 后复活');
      assert.ok(await at('.tc-parts').isHidden());
      assert.ok(await at('.tc-limit').isHidden());
      assert.equal(await at('[data-node=e1] .tc-state').textContent(), '3.5s');
      assert.equal(await at('[data-ray=e1]').getAttribute('data-target'), null);
      await time((start + 1.5 * second)/second);
      assert.equal(await at('[data-node=e1] .tc-state').textContent(), '2s');
      await capture('respawn');
      await at('.tc-sandbox').screenshot({path:path.join(out,'respawn-board.png')});
      await at('[data-sim=resultsPanel]').screenshot({path:path.join(out,'respawn-results.png')});
      await time((start + 3.5 * second)/second);
      assert.ok(!(await at('[data-node=e1]').getAttribute('class')).includes('dead'));
      assert.ok(await at('.tc-parts').isVisible());
      await choose('目标血量', 'infinite');
      assert.ok(await at('.tc-life + .hud-sub').isHidden());
      assert.equal(await at('.tc-period.dead').count(), 0);
      ok('shared health, death, exact delayed respawn, return to infinite HP');

      await pick('p1');
      await choose('攻击目标','e4');
      await at('[data-remove=e4]').click(); await idle();
      assert.equal(await checkTargets(), 'e1');
      assert.ok(await tc('add-enemy').isEnabled());
      await tc('add-enemy').click(); await idle();
      assert.equal(await at('.tc-inspector').getAttribute('data-selected'), 'e4');
      assert.equal(await at('.tc-bar').count(), 4);
      assert.ok(await tc('add-enemy').isDisabled());
      await tc('add-device').selectOption('decoy'); await idle();
      await at('[data-sim=btnNewBuild]').click(); await idle();
      assert.equal(await at('.tc-inspector').getAttribute('data-selected'), 'p3');
      await tc('add-device').selectOption('decoy'); await idle();
      await at('[data-sim=btnCloneBuild]').click(); await idle();
      assert.equal(await at('.tc-inspector').getAttribute('data-selected'), 'p4');
      await tc('add-device').selectOption('decoy'); await idle();
      assert.equal(await at('[data-node]').count(), 12);
      assert.equal(await at('[data-series]').count(), 8);
      assert.ok(await tc('add-device').isEnabled());
      await quotas(true, false);
      assert.ok(await at('[data-sim=btnNewBuild]').isDisabled());
      assert.equal(await at('.build-tab').count(), 4);
      for (const width of [1920,1440,1200,1024,768,414,390,360,320]) await dimensions(width, '4 + 4 + 4');
      await dimensions(390, 'mobile model');
      await at('.tc-jumps').getByRole('button', {name: '战场沙盘'}).click();
      assert.ok(await at('[data-sim=scenarioPanel]').evaluate(n => n === document.activeElement && n.getBoundingClientRect().top < 100));
      await at('.tc-sandbox').screenshot({path: path.join(out, 'mobile-board.png')});
      await capture('mobile');
      await at('[data-sim=resultsPanel]').screenshot({path:path.join(out,'mobile-results.png')});
      await drag('[data-node=p3]', 12, 13);
      assert.ok(Math.abs(Number(await field('X / m').inputValue()) - 12) < .5);
      await ledgers(true);
      await at('summary').filter({hasText:'原生属性公式'}).click();
      await dimensions(390, 'mobile native');
      await capture('mobile-native');
      await ledgers(false);
      await dimensions(1440, 'return desktop');
      assert.equal(await at('.tc-jumps:visible').count(), 0);
      await capture('full-roster');
      ok('four players, four decoys and four observers, 320–1920px layouts');
      await pick('p3');
      const x = await field('X / m').inputValue();
      await at('.build-tab.active .build-tab-main').press('Alt+ArrowLeft'); await idle();
      assert.equal(await at('.build-tab .build-code').nth(1).innerText(), 'P3');
      assert.equal(await field('X / m').inputValue(), x);
      await at('.build-tab.active .build-tab-del').click(); await idle();
      assert.equal(await at('[data-node=p3]').count(), 0);
      assert.equal(await at('.tc-kpis article').count(), 6);
      await at('[data-remove=d1]').click(); await idle();
      assert.equal(await at('[data-node=d1]').count(), 0);
      await at('[data-remove=e3]').click(); await idle();
      assert.equal(await at('.tc-bar').count(), 3);
      await at('.build-tab-del').last().click(); await idle();
      assert.equal(await at('[data-node=d4]').count(), 0);
      await at('.build-tab-del').first().click(); await idle();
      assert.equal(await at('.build-tab').count(), 1);
      assert.equal(await at('.build-tab-del').count(), 0);
      assert.deepEqual(await at('.build-code').allTextContents(), ['P2']);
      for (const id of ['e4','e2']) {
        await pick(id);
        await at('[data-remove=' + id + ']').click(); await idle();
      }
      assert.equal(await at('.tc-bar').count(), 1);
      assert.equal(await tc('remove-enemy').count(),0);
      await pick('p2');
      assert.equal(await checkTargets(), 'e1');
      await pick('d2');
      assert.equal(await selectedChoice('部署者'), 'p2');
      await tc('remove-decoy').click(); await idle();
      assert.equal(await at('.tc-kpis article').count(), 1);
      assert.equal(await at('[data-node]').count(), 2);
      assert.equal(await at('.tc-gantt .tc-period').count(), 1);
      assert.ok(await at('.tc-inspector').isHidden());
      await pick('p2');
      await choose('开火模式', 'none');
      await choose('掩体状态', 'full_cover');
      assert.equal(await tc('watching').innerText(), '无目标');
      assert.equal(await at('.tc-links g:visible').count(), 0);
      ok('reduce 4 + 4 + 4 to 1 + 0 + 1, retarget surviving players and clear orphan decoys');
      await at('[data-sim=btnResetDefault]').click(); await idle();
      const tabs = at('.build-tab');
      await tabs.first().scrollIntoViewIfNeeded();
      const a = await tabs.first().boundingBox(), b = await tabs.nth(1).boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + 45);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width - 5, b.y + 45, {steps: 20});
      await page.mouse.up();
      await idle();
      assert.deepEqual(await at('.build-code').allTextContents(), ['P2','P1']);
      await pick('p2');
      await time(12);
      assert.equal(await tc('sheet').getAttribute('data-b'), '1.5');
      await at('.build-color-trigger').click();
      await at('.build-color-swatch').nth(2).click();
      const colors = await page.evaluate(() => {
        const color = (selector, property) => getComputedStyle(document.querySelector(selector))[property];
        return [color('[data-series=p2]', 'stroke'), color('[data-gantt=e2] [data-target=p2]', 'backgroundColor'),
          color('[data-node=p2] .tc-symbol > :first-child', 'fill')];
      });
      assert.equal(new Set(colors).size, 1, JSON.stringify(colors));
      assert.equal(colors[0], 'rgb(255, 211, 115)');
      ok('reorder by keyboard and drag, remove entities, persist colors and actor identity');
      await at('[data-sim=btnResetDefault]').click(); await idle();
      await at('.is-weapon-card[data-slot=primary]').click();
      const drawer = at('[data-sim=slotDrawerBody]');
      await drawer.getByRole('searchbox').fill('sheng ai er mo yin qing');
      assert.equal(await drawer.locator('.picker-item-name').first().innerText(), '圣艾尔莫引擎');
      await at('[data-sim=btnCloseDrawer]').click();
      await at('.is-gear-card[data-slot=kneepads]').click();
      await drawer.getByRole('searchbox').fill('dou peng');
      assert.ok(await drawer.locator('.picker-item').filter({hasText:'斗篷'}).count());
      await at('[data-sim=btnCloseDrawer]').click();
      const threatCards = await presetCards(page,'threat');
      for (const [i,doc] of loadoutPresets.entries()) {
        await at('[data-sim=btnPresets]').click();
        await at('.preset-card').nth(i).getByRole('button',{name:'替换当前配装'}).click();
        await idle();
        const expected = doc === threatDefaults[1] ? {...doc,id:doc.id+' (2)'} : doc;
        assert.deepEqual(await exportBuild(page),expected);
        assert.equal(await at('.tc-chart').count(),1);
      }
      const mosquito = structuredClone(loadoutPresets[4]);
      mosquito.id = '手枪测试';
      mosquito.weapons.sidearm = defaultWeapon(db,db.weapons.find(w => w.uid === 'B0050135656FF5BC0006A28C59A15616'));
      mosquito.active = 'sidearm';
      await importBuild(page, mosquito); await idle();
      assert.equal(await at('.tc-inspector').getAttribute('data-selected'), 'p1');
      assert.equal(await tc('sheet').getAttribute('data-b'), '10');
      await time(1);
      assert.match(await at('[data-parts=p1]').innerText(), /9,999/);
      assert.ok(await at('.tc-chart [data-event="threat.action"]').count());
      await ledgers(true);
      await time(0);
      await choose('事件类型', 'talent');
      assert.match(await at('.tc-events').innerText(), /蚊子之歌/);
      await capture('mosquito');
      ok('pinyin search in both drawers, preset replacement and Mosquito native script inputs');

      const other = await context.newPage();
      other.setDefaultTimeout(10000);
      await other.goto(new URL(packed ? '/tool' : '/sim/', url).href);
      const damageReady = async () => {
        await other.waitForFunction(() => document.querySelector('[data-sim=runStatusText]')?.textContent === '模拟已完成' ||
          document.querySelector('[data-level=error]:not([hidden])'));
        assert.equal(await other.locator('[data-sim=runStatusText]').innerText(), '模拟已完成');
      };
      await damageReady();
      assert.deepEqual(await other.locator('.kpi-title').allTextContents(),damageDefaults.map(doc=>doc.id));
      assert.deepEqual(await presetCards(other,'damage'),threatCards);
      ok('both preset dialogs share six titles, order and descriptions, with independent default pairs');
      await other.locator('.build-tab-main').nth(1).click();
      const proto = await exportBuild(other);
      await importBuild(page, proto); await idle();
      assert.deepEqual(await exportBuild(page), proto);
      assert.ok(await at('.slot-card.q-prototype').count());
      await prototypeMotion(other, out, 'damage');
      await prototypeMotion(page, out, 'threat');
      ok('shared prototype weapon and gear sweeps animate at level 10, static with reduced motion');
      assert.equal(await at('[data-sim=teamPanel]').count(), 1);
      await other.locator('.build-tab-main').first().click();
      await importBuild(other, buffed); await damageReady();
      assert.deepEqual(await exportBuild(other),buffed);
      assert.equal(await other.locator('[data-sim=teamPanel] summary').innerText(),'队友增益与敌方减益');
      await importBuild(other, nativeBuild); await damageReady();
      assert.deepEqual(await exportBuild(other), nativeBuild);
      assert.equal(await other.locator('[data-sim=teamPanel]').count(), 1);
      await assertNoStorage(other);
      await other.close();
      ok('two-way schema 1 JSON through the actual damage and threat import/export dialogs');

      await at('[data-sim=btnResetDefault]').click(); await idle();
      const {readPrototypeCatalog} = await import('../../simulator/prototypes.mjs');
      const augments = (await readPrototypeCatalog(db,await file('prototypes'))).augments;
      const echo = Object.keys(augments).find(uid => augments[uid].name.en === 'Echo');
      const knees = structuredClone(proto.gear.kneepads);
      knees.prototype.augment = {uid:echo,level:10,enabled:true};
      const sample = name => ({schema:1,kind:'loadout',id:name,build:db.build,active:'primary',
        weapons:{primary:defaultWeapon(db,db.weapons.find(w => w.name === name))},gear:{kneepads:knees}});
      await importBuild(page, sample('初次绽放')); await idle();
      await ledgers(true); await time(0); await choose('事件类型','damage');
      const firstHits = at('.tc-event-row[data-at="0"]');
      assert.deepEqual(await firstHits.evaluateAll(rows => rows.map(n => n.dataset.source)), ['weapon','blossom','echo']);
      assert.match(await firstHits.nth(1).innerText(),/繁花收割/);
      assert.match(await firstHits.nth(2).innerText(),/回声（期望）/);
      assert.doesNotMatch(await firstHits.first().innerText(),/请求/);
      assert.match(await firstHits.first().getAttribute('title'),/μs.*有效.*请求/);
      await at('[data-native=events]').screenshot({path:path.join(out,'extra-events.png')});
      for (const [name, pellets] of [['饥饿之人',2],['KSG Shotgun',8]]) {
        await importBuild(page, sample(name)); await idle();
        await choose('事件类型','fire');
        assert.match(await firstHits.first().innerText(), new RegExp('每发 ' + pellets + ' 枚弹丸'));
        await choose('事件类型','damage');
        assert.deepEqual(await firstHits.evaluateAll(rows => rows.slice(0,4).map(n => n.dataset.source)),
          ['weapon','echo','weapon','echo']);
      }
      ok('native ledger distinguishes expected Echo, Blossom Harvest, primary hits and projectiles per round');


      // A synchronous structured-clone failure occurs before the new roster has a map.
      await at('[data-sim=btnResetDefault]').click(); await idle();
      await at('[data-remove=e4]').click(); await idle();
      await page.evaluate(() => {
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function(job, ...args) {
          if (job.action !== 'threat') return post.call(this, job, ...args);
          Worker.prototype.postMessage = post;
          throw new DOMException('test clone failure', 'DataCloneError');
        };
      });
      await tc('add-enemy').click();
      await tc('retry').waitFor();
      assert.match(await at('[data-sim=globalAlert]').innerText(), /test clone failure/);
      assert.equal(await at('[data-node=e4]').count(), 1);
      assert.equal(await at('.tc-chart,.tc-kpis,[data-tc=enemy-hp],.tc-links [data-target]').count(), 0);
      assert.ok(await tc('play').isDisabled());
      assert.equal(page.workers().length, 0);
      await pick('p1');
      assert.equal(await at('.tc-inspector').getAttribute('data-selected'), 'p1');
      await pick('e4');
      await tc('retry').click(); await idle();
      assert.equal(await tc('retry').count(), 0);
      assert.equal(await at('[data-observing=e4] .tc-chart').count(), 1);
      assert.equal(await tc('enemy-hp').count(), 1);
      assert.equal(page.workers().length, 1);
      await page.evaluate(() => {
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function(job, ...args) {
          if (job.action !== 'threat') return send.call(this, job, ...args);
          Worker.prototype.postMessage = send;
          this.dispatchEvent(new MessageEvent('messageerror'));
        };
      });
      await tc('add-device').selectOption('decoy');
      await tc('retry').waitFor();
      await at('[data-remove=d2]').click(); await idle();
      assert.equal(await at('[data-node=d2]').count(), 0);
      assert.equal(await at('.tc-chart').count(), 1);
      ok('worker failures retain new nodes, clear stale results and recover on retry or removal');

      if (packed) {
        const mixed = await context.newPage();
        await mixed.goto(preview.origin + '/both');
        await mixed.locator('.td2-calc-damage [data-sim=runStatusText]').waitFor();
        await mixed.locator('[data-calculator=threat]').scrollIntoViewIfNeeded();
        await mixed.locator('.td2-calc-threat .tc-chart').waitFor();
        await mixed.locator('.td2-calc-threat [data-native=events] > summary').click();
        assert.equal(await mixed.locator('.td2-calc-damage [data-sim=runStatusText]').innerText(), '模拟已完成');
        assert.equal(await mixed.locator('.td2-calc-damage .tc-events').count(), 0);
        assert.equal(await mixed.locator('.td2-calc-threat [data-sim=runStatusText]').count(), 0);
        const ids = await mixed.locator('.td2-calculator [id]').evaluateAll(nodes => nodes.map(n => n.id));
        assert.equal(new Set(ids).size, ids.length);
        const originalWorkers = mixed.workers();
        assert.equal(originalWorkers.length, 2);
        assert.ok(await mixed.evaluate(async () => {
          const panels = [...document.querySelectorAll('.td2-calculator .hud-header')];
          mw.hook('wikipage.content').fire(document.body);
          mw.hook('wikipage.content').fire(document.querySelector('[data-calculator=threat]'));
          await new Promise(requestAnimationFrame);
          return panels.length === 2 && panels.every(panel => panel.isConnected);
        }));
        assert.equal(mixed.workers().length, 2);
        for (const worker of originalWorkers) assert.ok(mixed.workers().includes(worker));
        ok('both public runtimes keep their panels and workers across repeated content hooks');

        const victim = mixed.locator('[data-calculator=threat]');
        const stop = mixed.workers().find(w => new URL(w.url()).searchParams.get('title') === preview.release.threat.worker);
        const closed = new Promise(resolve => stop.once('close', resolve));
        await victim.evaluate(node => { window.detachedTool = node; node.remove(); });
        await closed;
        assert.equal(mixed.workers().length, 1);
        await mixed.evaluate(() => {
          document.querySelector('#td2-threat-calculator').append(window.detachedTool);
          mw.hook('wikipage.content').fire(window.detachedTool);
        });
        await victim.scrollIntoViewIfNeeded();
        await victim.locator('.tc-chart').waitFor();
        assert.equal(mixed.workers().length, 2);
        assert.equal(await mixed.locator('.td2-calc-damage [data-sim=runStatusText]').innerText(), '模拟已完成');
        await assertNoStorage(mixed);
        await mixed.close();
        ok('unmount and remount only the threat instance and its worker');

        // Valid gzip from a different content address. Retry must refetch only the failed dependency.
        const retry = await context.newPage();
        const label = preview.release.threat.data['threat.json'].title;
        const requestsByTitle = new Map();
        retry.on('request', request => {
          const key = new URL(request.url()).searchParams.get('title');
          requestsByTitle.set(key, (requestsByTitle.get(key) ?? 0) + 1);
        });
        await retry.route(u => u.searchParams.get('title') === label, async route => {
          const other = new URL(route.request().url());
          other.searchParams.set('title', preview.release.data['projection.json'].title);
          await route.fulfill({response: await route.fetch({url: other.href})});
        }, {times: 1});
        await retry.goto(url.href);
        const status = retry.locator('.td2-calculator-status');
        await status.getByRole('button', {name:'重试'}).waitFor();
        assert.match(await status.innerText(), /资料校验失败.*threat/);
        assert.equal(retry.workers().length, 0);
        await status.getByRole('button', {name:'重试'}).click();
        await retry.locator('.tc-chart').waitFor();
        assert.equal(retry.workers().length, 1);
        assert.equal(requestsByTitle.get(label), 2);
        assert.equal(requestsByTitle.get(preview.release.data['combat.json'].title), 1);
        await retry.close();
        ok('invalid threat data rejected, retry reloads only the failed data page');
        await retryCleanup(browser, preview);
        ok('removing shell and data error panels releases their retry shortcuts');
      }
      await assertNoStorage(page);
      assert.deepEqual(errors, []);
      await fs.writeFile(path.join(out, 'result.json'), JSON.stringify({checks, layouts, workers, errors, packed, offlineStubs: [...environment]}, null, 2));
    } catch (error) {
      await capture('failure');
      console.error((await at('body').innerText()).slice(0,350), errors.slice(0,4));
      throw error;
    }
  } finally {
    await browser?.close();
    if (preview) await new Promise(resolve => preview.server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
