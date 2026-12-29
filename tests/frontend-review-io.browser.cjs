'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {launchChrome} = require('../tools/chrome.cjs');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const articlesOnly = args[0] === '--articles-only';
const [previewArg, outputArg, acceptedArg, acceptedSimArg] = args.slice(articlesOnly ? 1 : 0);
const preview = new URL(previewArg || 'http://127.0.0.1:8798/');
const accepted = acceptedArg && new URL(acceptedArg);
const acceptedSimulator = acceptedSimArg && new URL(acceptedSimArg);
assert([preview, accepted, acceptedSimulator].filter(Boolean).every(url => url.protocol === 'http:' && url.hostname === '127.0.0.1'),
  'Use loopback preview servers');
assert(outputArg, 'Provide the candidate report path inside dist');
const reportPath = path.resolve(root, outputArg);
assert(path.relative(path.join(root,'dist'), reportPath).split(path.sep)[0] !== '..', 'Use a report path in dist');
const expected = require('../evidence/frontend/accepted-20261210/site/verify/io-report.json');
const SIZES = {desktop: {width: 1280, height: 900}, mobile: {width: 390, height: 844}};
// Preserve all archived inputs and numeric results across the two preset renames.
function currentKpi(text) {
  return text.replaceAll('常规AR突袭', '常规突袭 · 雷神').replaceAll('原型压力突袭', '原型突袭 · 压力莱克星顿');
}

// The static preview serves current source files verbatim. Generated inputs have separate checks below.
function previewSource(resource) {
  if (resource === '/sim/reader.js') return 'ui/brand-sets/brand-sets.js';
  if (resource === '/wiki-ui/compatibility.mjs') return 'tools/damage_simulator/huiji/native-only.mjs';
  if (resource.startsWith('/ui/') || resource === '/data/game-updates.json') return resource.slice(1);
  if (resource === '/data/assets-manifest.json' || resource === '/data/talent-display.json') return null;
  if (resource.startsWith('/data/')) return 'data/damage-simulator/' + path.basename(resource);
  if (resource.startsWith('/wiki-ui/') || /^\/[^/]+\.mjs$/.test(resource)) return 'simulator' + resource;
  return null;
}

async function checkArtwork(manifest) {
  const registry = require('../publishing/registry.json');
  const files = new Set(registry.entries.filter(e => e.namespace === 6).map(e => e.source));
  const images = new Set(Object.keys(manifest.artFit));
  for (const group of manifest.armorPicker) for (const row of group.rows) images.add(row.icon);
  for (const [group, entries] of Object.entries(manifest)) {
    if (['armorPicker', 'pages', 'artFit'].includes(group)) continue;
    for (const src of Object.values(entries)) if (src != null) images.add(src);
  }
  for (const src of images) {
    assert(files.has(src) && src.startsWith('assets/'), 'Unregistered image: ' + src);
    const response = await fetch(new URL(src, preview));
    assert(response.ok, src);
    assert(Buffer.from(await response.arrayBuffer()).equals(fs.readFileSync(path.join(root,src))), src);
  }
  return images.size;
}

const sha = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);

async function open(browser, url, kind = 'desktop') {
  const context = await browser.newContext({viewport: SIZES[kind], deviceScaleFactor: 1, isMobile: kind === 'mobile', hasTouch: kind === 'mobile'});
  const page = await context.newPage();
  const loaded = new Set();
  page.on('response', r => { if (r.ok() && new URL(r.url()).origin === preview.origin) loaded.add(r.url()); });
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.goto(String(url), {waitUntil: 'domcontentloaded'});
  return {context, page, loaded};
}

async function simReady(page) {
  await page.waitForSelector('[data-calculator][aria-busy="false"]', {timeout: 60000});
  await page.waitForFunction(() => document.querySelector('[data-sim=runStatusText]')?.textContent === '模拟已完成', null, {timeout:60000});
  const guide = page.locator('.hud-actions [data-sim=lnkGuide]');
  assert(await guide.isVisible());
  assert.equal(await guide.innerText(), '使用指南');
  assert.equal(await guide.getAttribute('href'), new URL('pages/a/guide.html', preview).href);
  assert.equal(await page.locator('link[rel=help]').getAttribute('href'), '../pages/a/guide.html');
  const version = page.locator('.hud-title-group button.hud-version');
  assert(await version.isVisible());
  assert.equal(await version.textContent(), '');
  assert.match(await version.evaluate(e=>getComputedStyle(e,'::before').maskImage),/assets\/ui\/information\.png/);
  assert.equal(await version.getAttribute('aria-label'), '模拟器版本 本地开发版');
  const actum = page.locator('.talent-row').filter({hasText:'谢幕'});
  assert.deepEqual(await actum.locator('.td2-calculator-tag').allInnerTexts(), ['不计入伤害计算']);
  assert.equal(await actum.locator('button').count(), 0);
  assert.equal(await page.locator('[data-sim=btnRunSim]').count(), 0);
  assert.equal(await page.locator('[data-sim=btnRetrySim]').count(), 1);
  assert(await page.locator('[data-sim=btnRetrySim]').isHidden());
}

// Snapshot of what the calculator shows and holds: text, control state, DOM shape without inline styles.
async function snapshot(page) {
  return page.evaluate(() => {
    const root = document.querySelector('#td2-damage-simulator');
    const controls = [...root.querySelectorAll('input, select, textarea, button, [role="tab"], [aria-pressed], [aria-selected]')].map(el => [
      el.tagName, el.type || '', el.name || el.id || '', el.value ?? '', el.checked ?? '', el.disabled ?? '',
      el.getAttribute('aria-pressed') ?? '', el.getAttribute('aria-selected') ?? '', (el.textContent || '').trim().slice(0, 60)]);
    const shape = [];
    const walk = (node, depth) => {
      for (const child of node.children) {
        if (child.tagName === 'svg' || child.closest('svg')) { shape.push(`${depth}:svg`); continue; }
        // asset URLs are resolved against the serving origin (port differs per variant)
        const attrs = [...child.attributes].filter(a => a.name !== 'style').map(a => `${a.name}=${a.value.split(location.origin).join('')}`).sort().join(' ');
        shape.push(`${depth}:${child.tagName}[${attrs}]`);
        walk(child, depth + 1);
      }
    };
    walk(root, 0);
    const kpi = [...root.querySelectorAll('.kpi-card, .kpi, [class*="kpi"]')].map(el => el.textContent.replace(/\s+/g, ' ').trim());
    return {text: root.textContent.replace(/\s+/g, ' ').trim(), controls, shape, kpi};
  });
}

// Controls the user can see and reach: non-zero box, not hidden, centre hit-test lands on the control.
async function reachable(page, scope) {
  return page.evaluate(scope => {
    const out = [];
    const root = document.querySelector(scope);
    if (!root) return out;
    const els = [...root.querySelectorAll('button, input, select, textarea, a[href], summary, [role="tab"], [tabindex="0"]')];
    for (const el of els) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const key = `${el.tagName}|${el.className}|${(el.getAttribute('aria-label') || el.textContent || el.value || '').trim().slice(0, 30)}`;
      const shown = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0 && !el.closest('[hidden]');
      if (!shown) { out.push([key, 'hidden']); continue; }
      el.scrollIntoView({block: 'center', inline: 'center'});
      const b = el.getBoundingClientRect();
      const x = Math.min(Math.max(b.left + b.width / 2, 0), innerWidth - 1), y = Math.min(Math.max(b.top + b.height / 2, 0), innerHeight - 1);
      const hit = document.elementFromPoint(x, y);
      const ok = !!hit && (hit === el || el.contains(hit) || (el.tagName === 'INPUT' && el.type === 'range' && hit.closest('label, .slider, [class*="slider"], [class*="range"]')) || (el.labels && [...el.labels].some(l => l.contains(hit))));
      out.push([key, ok ? 'ok' : `blocked-by:${hit ? hit.tagName + '.' + String(hit.className).slice(0, 40) : 'none'}`]);
    }
    return out;
  }, scope);
}

const SCENARIOS = {
  default: async () => 'loaded with defaults',
  scenario_inputs: async page => {
    const distance = page.getByRole('spinbutton',{name:'交战距离（米）',exact:true});
    assert.deepEqual(await distance.evaluate(el=>[el.min,el.max]), ['0','100']);
    const changed = await page.evaluate(() => {
      const box = [...document.querySelectorAll('#td2-damage-simulator .hud-section')].find(s => /战斗场景|交战/.test(s.textContent));
      if (!box) return [];
      const rows = [];
      for (const input of box.querySelectorAll('input[type="number"]')) {
        if (input.disabled || input.closest('[hidden]')) continue;
        const min = input.min === '' ? 0 : Number(input.min), max = input.max === '' ? 100 : Number(input.max);
        // Replay the archived 74 m input even after the common distance limit changed.
        const next = input.getAttribute('aria-label') === '交战距离（米）' ? 74 :
          Math.round((min + (max - min) * 0.37) * 100) / 100;
        rows.push([input.closest('label, .hud-field, div')?.textContent.trim().slice(0, 20) || input.name, input.value, String(next)]);
        input.value = String(next);
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.dispatchEvent(new Event('change', {bubbles: true}));
      }
      for (const select of box.querySelectorAll('select')) {
        if (select.disabled || select.options.length < 2) continue;
        rows.push(['select', select.value, select.options[select.options.length - 1].value]);
        select.value = select.options[select.options.length - 1].value;
        select.dispatchEvent(new Event('change', {bubbles: true}));
      }
      return rows;
    });
    return changed;
  },
  gear_roll: async page => {
    await page.click('.slot-card.is-gear-card >> nth=1');
    await page.waitForSelector('.drawer-backdrop:not([hidden])');
    const changed = await page.evaluate(() => {
      const drawer = document.querySelector('.drawer-backdrop:not([hidden])');
      const rows = [];
      const inputs = [...drawer.querySelectorAll('input[type="number"]')].filter(i => !i.disabled).slice(0, 3);
      for (const input of inputs) {
        const min = input.min === '' ? 0 : Number(input.min), max = input.max === '' ? 100 : Number(input.max);
        const next = Math.round((min + (max - min) * 0.5) * 10) / 10;
        rows.push([input.value, String(next)]);
        input.value = String(next);
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.dispatchEvent(new Event('change', {bubbles: true}));
      }
      return rows;
    });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    return changed;
  },
  weapon_roll: async page => {
    await page.click('.slot-card.is-weapon-card >> nth=0');
    await page.waitForSelector('.drawer-backdrop:not([hidden])');
    const changed = await page.evaluate(() => {
      const drawer = document.querySelector('.drawer-backdrop:not([hidden])');
      const rows = [];
      for (const input of [...drawer.querySelectorAll('input[type="number"]')].filter(i => !i.disabled).slice(0, 2)) {
        const min = input.min === '' ? 0 : Number(input.min), max = input.max === '' ? 100 : Number(input.max);
        const next = Math.round((min + (max - min) * 0.4) * 10) / 10;
        rows.push([input.value, String(next)]);
        input.value = String(next);
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.dispatchEvent(new Event('change', {bubbles: true}));
      }
      return rows;
    });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    return changed;
  },
  second_build: async page => {
    const tabs = page.locator('.build-tab');
    if (await tabs.count() > 1) await tabs.nth(1).click();
    return `build tabs: ${await tabs.count()}`;
  },
};
// Scenarios whose edits rerun the simulation automatically; wait for that run before capturing results.
const RUN_AFTER = new Set(['scenario_inputs', 'gear_roll', 'weapon_roll']);
async function threatVision(page) {
  return page.evaluate(async () => {
    const box = document.querySelector('.td2-threat-vision');
    if (!box) return null;
    const rows = [...box.querySelectorAll('.control-row')];
    const groups = rows.map(r => [...r.querySelectorAll('button')]);
    const out = [];
    const combos = groups.reduce((acc, g) => acc.flatMap(c => g.map((_, i) => [...c, i])), [[]]);
    for (const combo of combos) {
      combo.forEach((i, g) => groups[g][i].click());
      // the widget tweens angles and radii between states: read once two consecutive samples agree
      const read = () => [box.querySelector('.selection-summary')?.textContent.trim() + ' | ' +
        [...box.querySelectorAll('.enemy')].map(e => e.textContent.replace(/\s+/g, ' ').trim()).join(' / '),
        [...box.querySelectorAll('svg path, svg circle')].map(p => p.getAttribute('d') || `${p.getAttribute('r')}`).join(';')].join('#');
      let last = '', now = read(), waited = 0;
      while ((now !== last || waited < 400) && waited < 5000) { await new Promise(r => setTimeout(r, 200)); waited += 200; last = now; now = read(); }
      const state = groups.map(g => g.map(b => b.getAttribute('aria-pressed')).join(''));
      const [readouts, geometry] = now.split('#');
      out.push({combo: combo.join(''), state: state.join('/'), readouts, geometry_hash: geometry.length + ':' + [...geometry].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7)});
    }
    return out;
  });
}

async function navboxToggle(page) {
  return page.evaluate(async () => {
    const out = [];
    async function awaitVisibility(button, body) {
      const expanded = button.getAttribute('aria-expanded') === 'true';
      const deadline = performance.now() + 3500;
      const shown = () => getComputedStyle(body).display !== 'none';
      while (shown() !== expanded && performance.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      return shown() ? 'shown' : 'none';
    }
    for (const button of document.querySelectorAll('.td2-navbox-heading button')) {
      const panel = button.closest('.td2-navbox-panel');
      const body = panel.querySelector(':scope > .td2-navbox-body');
      const before = [button.getAttribute('aria-expanded'), await awaitVisibility(button, body)];
      button.click();
      const after = [button.getAttribute('aria-expanded'), await awaitVisibility(button, body)];
      button.click();
      const restored = await awaitVisibility(button, body);
      if (restored !== before[1]) throw new Error('Navbox did not restore ' + panel.dataset.section);
      out.push([panel.dataset.section, before[0], after[0], after[1]]);
    }
    return out;
  });
}

// 查询组件（方案列表 / 材料列表）：逐个点筛选按钮、重置、搜索、点可排序表头，记录状态文字、可见行与按钮状态
async function queryCheck(page) {
  return page.evaluate(async () => {
    const wait = () => new Promise(r => setTimeout(r, 30));
    const out = [];
    for (const q of document.querySelectorAll('.td2-query')) {
      const snap = label => out.push([label, q.querySelector('.td2-query-status')?.textContent.trim(),
        [...q.querySelectorAll('[data-query-row]')].filter(r => !r.hidden && !r.closest('[hidden]')).map(r => r.id || r.textContent.trim().slice(0, 12)).join('|'),
        [...q.querySelectorAll('.buttons button')].map(b => (b.hidden ? 'h' : '') + b.getAttribute('aria-pressed')).join('')]);
      snap('initial');
      for (const b of q.querySelectorAll('.buttons button')) { if (b.hidden) continue; b.click(); await wait(); snap('click ' + b.textContent.trim()); }
      q.querySelector('.td2-query-reset:not([hidden])')?.click(); await wait(); snap('reset');
      const input = q.querySelector('input.td2-query-search');
      if (input) {
        input.value = '暴击'; input.dispatchEvent(new Event('input', {bubbles: true})); await wait(); snap('search');
        input.value = ''; input.dispatchEvent(new Event('input', {bubbles: true})); await wait();
      }
      for (const s of q.querySelectorAll('.td2-query-sort')) { s.click(); await wait(); snap('sort ' + s.textContent.trim()); }
    }
    return out;
  });
}


async function runScenario(page, name) {
  if (!RUN_AFTER.has(name)) return {action: await SCENARIOS[name](page), statuses: []};
  // Start watching before input. A late read of the old completed result cannot prove a rerun.
  const trace = await page.evaluateHandle(() => {
    const statuses = [];
    const observer = new MutationObserver(() => {
      const status = document.querySelector('[data-sim=runStatusText]')?.textContent;
      if (!status || (!statuses.length && status === '模拟已完成') || status === statuses.at(-1)) return;
      statuses.push(status);
    });
    observer.observe(document.querySelector('#td2-damage-simulator'), {subtree:true, childList:true, characterData:true});
    return {statuses, observer};
  });
  try {
    const action = await SCENARIOS[name](page);
    await page.waitForFunction(({statuses}) => statuses.includes('模拟失败') || statuses.includes('模拟已完成'),
      trace, {timeout: 120000});
    // Keep watching past a second debounce interval to catch duplicate runs.
    await page.waitForTimeout(600);
    const statuses = await trace.evaluate(({statuses}) => statuses);
    assert.deepEqual(statuses, ['计算中…', '模拟已完成'], name + ' automatic run');
    return {action, statuses};
  } finally {
    await trace.evaluate(({observer}) => observer.disconnect());
    await trace.dispose();
  }
}


const drawer = '.drawer-backdrop:not([hidden])';
const modal = '.modal-backdrop:not([hidden])';
const states = {
  main: async () => '#td2-damage-simulator',
  gear_drawer: async page => { await page.locator('.slot-card.is-gear-card').first().click(); await page.waitForSelector(drawer); return drawer; },
  weapon_drawer: async page => { await page.locator('.slot-card.is-weapon-card').first().click(); await page.waitForSelector(drawer); return drawer; },
  modal: async page => { await page.locator('.hud-actions .hud-btn').first().click(); await page.waitForSelector(modal); return modal; }
};

async function compareSimulator(browser, report) {
  const {context, page, loaded} = await open(browser, new URL('sim/?view=wiki', preview));
  const canonical = value => value && typeof value === 'object' ?
    Array.isArray(value) ? value.map(canonical) : Object.fromEntries(Object.keys(value).sort().map(key => [key,canonical(value[key])])) : value;
  const ref = acceptedSimulator && await open(browser, new URL('?view=wiki',acceptedSimulator));
  report.scenarios = [];
  try {
    await simReady(page);
    if (ref) await simReady(ref.page);
    for (const expect of expected.sim_scenarios) {
      const {name} = expect;
      const {action, statuses} = await runScenario(page, name);
      if (!RUN_AFTER.has(name)) await page.waitForTimeout(600);
      const actual = await snapshot(page);
      assert.deepEqual(action, expect.action, name + ' input');
      assert.equal(statuses.length > 0, expect.re_run, name + ' rerun');
      assert.deepEqual(actual.kpi.slice(0,2), expect.kpi.map(currentKpi), name + ' KPI baseline');
      if (ref) {
        assert.deepEqual(await runScenario(ref.page, name), {action, statuses}, name + ' approved input');
        if (!RUN_AFTER.has(name)) await ref.page.waitForTimeout(600);
        assert.deepEqual(actual, await snapshot(ref.page), name + ' approved text, controls and DOM');
      }
      report.scenarios.push({name, action, statuses, kpi: actual.kpi, controls: actual.controls.length, nodes: actual.shape.length});
    }
    report.resources = [];
    const resources = new Map(expected.sim_resources.filter(r => !r.css && r.path !== '/sim/' &&
      !r.path.startsWith('/resources/') && !r.path.startsWith('/assets/')).map(r => [r.path, r.a]));
    assert(loaded.has(new URL('/assets/ui/information.png', preview).href));
    resources.set('/assets/ui/information.png', expected.sim_resources.find(r => r.path === '/assets/ui/information.png').a);
    for (const resource of ['/ui/calculators/artwork-ready.mjs', '/team-effects.mjs', '/wiki-ui/team-panel.mjs',
      '/numeric.mjs', '/presets.mjs', '/wiki-ui/loadout-jobs.mjs', '/wiki-ui/workbench.mjs', '/wiki-ui/npc-controls.mjs']) {
      resources.set(resource, null);
    }
    for (const [resource, acceptedDigest] of resources) {
      const request = await fetch(new URL(resource, preview));
      assert(request.ok, 'Missing ' + resource);
      const body = Buffer.from(await request.arrayBuffer());
      const fingerprint = sha(body);
      const source = previewSource(resource);
      if (source) {
        assert(body.equals(fs.readFileSync(path.join(root,source))), resource);
        if (resource === '/sim/reader.js') assert.match(body.toString(),/var atlasRelease = null;/);
      } else if (resource === '/data/assets-manifest.json') {
        const manifest = JSON.parse(body);
        const normalized = JSON.stringify(canonical(manifest));
        const digest = crypto.createHash('sha256').update(normalized).digest('hex');
        assert.equal(manifest.ui.note,'assets/progress/TD2-UI-ProgressColReports-Icon.png');
        assert(!Object.hasOwn(manifest.gear,'40EFA9D56A9ECB1E000395BAEE0D0B53'));
        assert.equal(digest,'e3920fac71ffca5d27a97cded4ba5be960d47f92abf62f9b816bb52bab2a41c0', 'Equivalent asset manifest');
        report.registeredImages = await checkArtwork(manifest);
      } else if (resource === '/data/talent-display.json') {
        assert.equal(fingerprint, 'edff147ef55503c9', resource);
      } else if (resource === '/sim/app.mjs') {
        // The preview now enables the same client-js styles as MediaWiki before mounting.
        const lines = body.toString().split('\n');
        assert.deepEqual(lines.splice(1,1), ["document.documentElement.classList.add('client-js');"]);
        assert.equal(sha(lines.join('\n')), acceptedDigest, resource);
      } else assert.equal(fingerprint, acceptedDigest, resource);
      report.resources.push({resource, sha256Prefix: fingerprint});
    }
    report.requested = loaded.size;
  } finally {
    await context.close();
    if (ref) await ref.context.close();
  }
  report.reachability = [];
  for (const expect of expected.sim_reachability) {
    const {kind,state} = expect;
    const {page, context} = await open(browser, new URL('sim/?view=wiki', preview), kind);
    try {
      await simReady(page);
      const scope = await states[state](page);
      await page.waitForTimeout(500);
      const initial = await reachable(page,scope);
      const initialOk = initial.filter(r => r[1] === 'ok').length;
      // A closed details subtree can report non-zero child boxes in Chromium. Exercise those controls too.
      if (state === 'main') {
        await page.locator(scope).evaluate(root => {
          for (const details of root.querySelectorAll('details:not([open])')) {
            details.querySelector(':scope > summary')?.click();
          }
        });
        const noteInput = page.locator(scope + ' .build-note-input');
        assert(await noteInput.isHidden(), kind + ' collapsed note');
        await page.locator(scope + ' .build-note-trigger').click();
        assert(await noteInput.isVisible(), kind + ' expanded note');
      }
      const rows = state === 'main' ? await reachable(page,scope) : initial;
      const ok = rows.filter(r => r[1] === 'ok').length;
      report.reachability.push({kind,state,initialOk,ok,total:rows.length});
      // The 11 new team groups have 24 buttons inside the collapsed section.
      // Four further presets each expose one add and one replace button in the modal.
      // One note button and one initially hidden field belong to the selected build.
      const initialDelta = state === 'main' ? 1 - 3 + 1 : state === 'modal' ? 4 * 2 : 0;
      const controlDelta = initialDelta + (state === 'main' ? 2 * 3 + 9 * 2 + 1 : 0);
      // The former run button is now a retry button, hidden until failure.
      const retry = state === 'main' ? 1 : 0;
      const label = kind + '/' + state;
      assert.equal(initial.length, expect.controls + controlDelta, label + ' controls');
      assert(initialOk >= expect.ok_a + initialDelta - retry, label + ' initial reachability ' + initialOk);
      assert.equal(rows.length, initial.length, label + ' controls after expansion');
      assert.deepEqual(rows.filter(([, status]) => status.startsWith('blocked-by:')), [], label + ' blocked controls');
      assert.equal(ok, rows.length - (expect.status_a.hidden || 0) - retry, label + ' expanded reachability');
    } finally {
      await context.close();
    }
  }
}

// The frozen report records only link counts, so pin the expected preview hrefs to the current hub pages.
const hubLinks = {
  'hub-reference': ['equipment-index.html', 'weapon-index.html', 'talents.html', 'skill-index.html',
    'specializations.html', 'expertise.html', 'prototype.html', 'https://td2.huijiwiki.com/wiki/' + encodeURIComponent('敌人图鉴'),
    'progress-index.html', 'map.html', 'equipment-query.html', 'crafting-acquisition.html', 'resources.html', 'event-index.html'],
  'hub-mechanics': ['threat.html', 'paradox.html', 'suppression.html'],
  'hub-calculators': ['../../sim/', 'guide.html', '../../threat/', 'threat-guide.html', 'equipment-query.html'],
  'hub-versions': ['season-current.html',
    'https://www.ubisoft.com/en-us/game/the-division/the-division-2/news-updates/3PTrbamgqs4rzoxSJ3bKQd/the-division-2-spearfall']
};

async function checkHub(page, target, kind) {
  const label = target + '/' + kind;
  const versions = target === 'hub-versions';
  const article = page.locator('.mw-parser-output');
  const rows = article.locator(versions ? ':scope > ul > li' : ':scope > .td2-hub-list > ul > li');
  const links = article.locator('a');
  const hrefs = hubLinks[target];
  assert.equal(await article.locator('.td2-hub-list').count(), versions ? 0 : 1, label);
  assert.equal(await rows.count(), hrefs.length, label);
  assert.deepEqual(await links.evaluateAll(list => list.map(a => a.getAttribute('href'))), hrefs, label);
  if (versions || hrefs.includes('equipment-query.html')) {
    const [name, href, body] = versions ? ['赛季总览', 'season-current.html', 'td2-st-overview'] :
      ['装备与武器查询', 'equipment-query.html', 'id="td2-equipment-query"'];
    assert.equal(await article.getByRole('link',{name,exact:true}).getAttribute('href'),href,label);
    const response = await page.request.get(new URL(href,page.url()).href,{maxRedirects:0});
    assert(response.ok() && (await response.text()).includes(body), label + ' destination');
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ' page overflow');
  const boxes = await rows.evaluateAll(items => items.map(li => {
    // The full reference list spans several screens. Test each row in the viewport.
    li.scrollIntoView({block:'center',behavior:'instant'});
    const rect = li.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(li);
    const bounds = text.getBoundingClientRect();
    const anchor = li.querySelector('a');
    const title = anchor.getClientRects()[0];
    const hit = (x, y) => document.elementFromPoint(x, y)?.closest('a') === anchor;
    const y = rect.top + rect.height / 2;
    return {
      fits: li.scrollWidth <= li.clientWidth && bounds.left >= rect.left && bounds.right <= rect.right &&
        bounds.top >= rect.top && bounds.bottom <= rect.bottom,
      wrapped: bounds.height > parseFloat(getComputedStyle(li).lineHeight) * 1.5,
      titleHit: hit(title.left + title.width / 2, title.top + title.height / 2),
      rowHit: [rect.left + 6, rect.left + rect.width / 2, rect.right - 12].every(x => hit(x, y))
    };
  }));
  assert(boxes.every(b => b.fits), label + ' clipped row');
  assert(boxes.every(b => b.titleHit), label + ' title hit area');
  if (kind === 'mobile' && ['hub-mechanics', 'hub-calculators'].includes(target)) {
    assert(boxes.some(b => b.wrapped), label + ' long description should wrap');
  }
  // Capture native activation without navigating away or contacting the external site.
  const clicks = await page.evaluateHandle(() => {
    const log = [];
    document.addEventListener('click', event => {
      event.preventDefault();
      log.push(event.target.closest('a')?.getAttribute('href') ?? null);
    });
    return log;
  });
  await page.locator('#td2-page-actions button').focus();
  for (let i = 0; i < hrefs.length; i++) {
    await page.keyboard.press('Tab');
    assert(await links.nth(i).evaluate(a => a.matches(':focus-visible')), label + ' Tab ' + i);
    const focusRing = versions ? links.nth(i) : rows.nth(i);
    assert(await focusRing.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) > 0), label + ' focus ring');
    await page.keyboard.press('Enter');
  }
  assert.deepEqual(await clicks.jsonValue(), hrefs, label + ' keyboard');
  if (versions) {
    await rows.first().locator('a').click();
    await rows.locator('b').click();
    await rows.locator('a.external').click();
    assert.deepEqual(await clicks.jsonValue(), [...hrefs, hrefs[0], null, hrefs[1]], label + ' independent external link');
  } else {
    for (const [i,box] of boxes.entries()) {
      assert(box.rowHit, label + ' row hit area');
      const row = rows.nth(i);
      await row.scrollIntoViewIfNeeded();
      const {x,y,width,height} = await row.boundingBox();
      if (kind === 'mobile') await page.touchscreen.tap(x+width-12, y+height/2);
      else await page.mouse.click(x+width-12, y+height/2);
    }
    assert.deepEqual(await clicks.jsonValue(), [...hrefs, ...hrefs], label + ' right edge');
  }
  return {hrefs, wrapped: boxes.map(b => b.wrapped), keyboard: true,
    titleHits: boxes.filter(b => b.titleHit).length, rowHits: boxes.filter(b => b.rowHit).length};
}

async function checkArticles(browser, report) {
  report.articles = {};
  for (const check of expected.pages) {
    // The frozen report lists two retired guides. The Reader suite covers the current crafting-acquisition page.
    if (check.page === 'crafting' || check.page === 'loot') continue;
    const target = check.page.replace(/^topic-/,'');
    const url = new URL('pages/a/' + target + '.html',preview);
    const {page,context} = await open(browser,url);
    try {
      const actual = {};
      if (check.vision) {
        actual.vision = await threatVision(page);
        assert.equal(actual.vision?.length,check.vision.combos,target + ' vision states');
        assert.equal(new Set(actual.vision.map(x => x.state)).size,check.vision.combos);
      }
      if (check.navbox) {
        actual.navbox = await navboxToggle(page);
        assert.equal(actual.navbox.length,check.navbox.panels,target + ' navbox sections');
        for (const row of actual.navbox) {
          assert.notEqual(row[1],row[2],row[0] + ' collapse');
          assert.equal(row[3],row[2]==='true'?'shown':'none',row[0] + ' body visibility');
        }
      }
      if (check.query) {
        actual.query = await queryCheck(page);
        assert.equal(actual.query.length,check.query.steps,target + ' query actions');
      }
      if (accepted && Object.keys(actual).length) {
        const section = check.page.startsWith('topic-') ? 'topic/a/' : 'a/';
        const ref = await open(browser,new URL(section + target + '.html',accepted));
        try {
          if (check.vision) assert.deepEqual(actual.vision,await threatVision(ref.page),target + ' geometry');
          if (check.navbox) assert.deepEqual(actual.navbox,await navboxToggle(ref.page),target + ' collapse');
          if (check.query) assert.deepEqual(actual.query,await queryCheck(ref.page),target + ' query results');
        } finally {
          await ref.context.close();
        }
      }
      if (hubLinks[target]) {
        actual.desktop = await checkHub(page, target, 'desktop');
        const mobile = await open(browser, url, 'mobile');
        try {
          actual.mobile = await checkHub(mobile.page, target, 'mobile');
        } finally {
          await mobile.context.close();
        }
      }
      report.articles[target] = actual;
    } finally {
      await context.close();
    }
  }
  for (const key of Object.keys(hubLinks)) assert(report.articles[key]?.mobile, key + ' missing');
}

(async () => {
  const browser = await launchChrome();
  const report = {preview: preview.href, accepted: accepted?.href, acceptedSimulator: acceptedSimulator?.href};
  try {
    if (!articlesOnly) await compareSimulator(browser,report);
    await checkArticles(browser,report);
  } catch (error) {
    report.failure = String(error.stack || error);
    throw error;
  } finally {
    await browser.close();
    fs.mkdirSync(path.dirname(reportPath),{recursive:true});
    fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
  }
  console.log((articlesOnly ? '' : '5 simulator scenarios, 8 control states, ') +
    'threat vision, Navbox sections, both queries and 4 hubs passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
