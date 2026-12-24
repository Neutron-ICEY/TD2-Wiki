'use strict';
// node tests/reader-interactions.browser.cjs <tools.frontend_review 输出目录> > <报告.json>
// 所有页面和脚本都在内存中提供。图片与视觉布局另由 frontend-review-reader.browser.cjs 检查。
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {launchChrome} = require('../tools/chrome.cjs');
const preview = path.resolve(process.argv[2], 'pages/a');
const base = 'http://127.0.0.1/';
const report = {preview: path.relative(process.cwd(), preview), inputs: {}, roles: [], errors: []};

function read(name, folder = preview) {
  const bytes = fs.readFileSync(path.join(folder, name));
  report.inputs[name] = createHash('sha256').update(bytes).digest('hex');
  return bytes.toString('utf8');
}

// 复用本地身份及权限响应，保留实际技能页、皮肤标题、Reader 和导航。
function roleFixture() {
  const source = read('skill-drone.html');
  const context = '<aside hidden><select id="preview-role"></select><label><textarea id="clipboard-proof"></textarea></label></aside>' +
    '<script type="application/json" id="preview-page">{"title":"技能/无人机","pageid":903,"form":true}</script><script src="context.js"></script>';
  return source.replace('<h1>技能/无人机</h1>', '<h1><span class="mw-page-title-main">技能/无人机</span></h1>' +
      '<div id="huiji-h1-edit-button"><a href="#" id="ca-edit">源码</a></div>')
    .replace('<script src="reader.js">', context + '<script src="reader.js">');
}

async function checkRole(page, role) {
  const url = base + 'skill-drone.html?role=' + role;
  await page.goto(url);
  const heading = await page.locator('#firstHeading h1').textContent();
  assert.equal(heading, ['admin', 'blocked'].includes(role) ? '技能/无人机' : '无人机');
  assert.equal(await page.title(), '技能/无人机');
  assert.equal(await page.evaluate(() => mw.config.get('wgPageName')), '技能/无人机');
  const editable = role === 'admin';
  assert.equal(await page.locator('#ca-edit:visible, #td2-js-edit-entry:visible').count(), editable ? 2 : 0);
  if (editable) {
    const gaps = await page.locator('#td2-page-actions').evaluate(row => {
      const buttons = [...row.querySelectorAll('button, a')].filter(el => !el.closest('.td2-inspector-mode') && el.checkVisibility());
      const edges = buttons.map(el => {
        const rect = el.getBoundingClientRect(), box = getComputedStyle(el), dots = getComputedStyle(el,'::after');
        return [rect.left+parseFloat(box.borderLeftWidth)+parseFloat(dots.left), rect.right-parseFloat(box.borderRightWidth)-parseFloat(dots.right)];
      });
      return edges.slice(1).map(([left],i) => left-edges[i][1]);
    });
    assert.equal(gaps.length,2);
    assert.ok(gaps.every(gap => gap >= 2), JSON.stringify(gaps));
  }
  const expected = ['复制链接', ...(editable ? ['编辑表单', '编辑源码'] : []), 'PvE', '切换 PvE / PvP', 'PvP'];
  const focus = [];
  for (const label of expected) {
    await page.keyboard.press('Tab');
    const active = await page.evaluate(() => document.activeElement.textContent || document.activeElement.getAttribute('aria-label'));
    assert.equal(active, label, role);
    focus.push(active);
  }
  await page.locator('#td2-page-actions > button').click();
  const copied = await page.evaluate(() => window.copied);
  assert.equal(copied, 'https://td2.huijiwiki.com/p/903');
  assert.equal(page.url(), url);
  const current = page.locator('.td2-skill-nav .td2-navbox-current');
  assert.equal(await current.getAttribute('data-target'), '技能/无人机#前锋');
  await page.locator('.td2-skill-tab a').first().press('ArrowRight');
  const skill = await current.getAttribute('data-target');
  assert.equal(skill, '技能/无人机#守卫');
  assert.equal(decodeURIComponent(new URL(page.url()).hash), '#守卫');
  report.roles.push({role, heading, focus, copied, skill});
}

async function checkFixture(page, name, test, id) {
  await page.goto(base + name + '.html');
  await page.addScriptTag({content: read(test, __dirname)});
  await page.waitForFunction(id => document.getElementById(id).textContent !== '', id, {timeout: 8000});
  const results = JSON.parse(await page.locator('#' + id).textContent());
  report[name] = results;
  assert(results.length > 0);
  assert.deepEqual(results.filter(row => !row.pass), [], name);
}

async function checkListMotion(page) {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  const panel = page.locator('#test-names');
  await page.evaluate(() => {
    const root = document.createElement('div');
    root.id = 'test-names';
    document.querySelector('.mw-parser-output').prepend(root);
    document._td2NavboxMotion();
    root.innerHTML = '<span class="td2-name-window" style="display:block;overflow:hidden;width:40px">' +
      '<span class="td2-name-motion" style="display:inline-block;white-space:nowrap">一段放不下的名称</span></span>';
  });
  const animationCount = count => page.waitForFunction(expected =>
    document.querySelector('#test-names .td2-name-motion').getAnimations().length === expected, count);
  await animationCount(1);
  await panel.evaluate(root => root.replaceChildren(root.firstElementChild.cloneNode(true)));
  await animationCount(1);
  await page.emulateMedia({reducedMotion: 'reduce'});
  await animationCount(0);
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await animationCount(1);
  await panel.evaluate(root => { root.remove(); document._td2NavboxMotion(); });
}

async function checkPanelMotion(page) {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    window.fades = [];
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.parentElement?.matches('[data-panel],[data-td2-inspector-detail]')) window.fades.push(animation);
      return animation;
    };
  });
  report.panelMotion = {};
  const tabs = page.locator('.td2-skill-tab [role=tab],.td2-inspector-choices [role=tab]');
  for (const slug of ['brand-providence', 'weapon-acs12', 'skill-drone', 'skill-shield']) {
    const checks = report.panelMotion[slug] = {};
    const verify = async (name, index, animate = false) => {
      const tab = tabs.nth(index);
      await page.waitForFunction(el => el.getAttribute('aria-selected') === 'true', await tab.elementHandle());
      const {actual, expected} = await tab.evaluate(tab => {
        const panel = document.getElementById(tab.getAttribute('aria-controls'));
        const children = Array.from(panel.children);
        const expected = children.filter(node => {
          const r = node.getBoundingClientRect();
          return !node.hidden && r.width && r.height && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
        }).slice(0, 8).map(node => children.indexOf(node));
        const actual = window.fades.splice(0).map(({effect}) => {
          const {duration, delay, easing} = effect.getTiming();
          return [children.indexOf(effect.target), effect.getKeyframes().map(f => Number(f.opacity)), duration, delay, easing];
        });
        return {actual, expected};
      });
      if (animate) assert(expected.length > 0, slug + ' ' + name);
      assert.deepEqual(actual, animate ? expected.map((child, i) => [child, [.4, 1], 115, i * 6, 'ease-out']) : [], slug + ' ' + name);
      checks[name] = actual;
    };
    const url = base + slug + '.html';
    await page.goto(url);
    await verify('initial', 0);
    await tabs.nth(1).evaluate(tab => tab.scrollIntoView({block:'center'}));
    await tabs.nth(1).click();
    await verify('click', 1, true);
    await tabs.nth(1).click();
    await verify('repeat', 1);
    await tabs.nth(1).press('ArrowRight');
    await verify('keyboard', 2, true);
    await page.goBack();
    await verify('back', 1);
    await page.goForward();
    await verify('forward', 2);
    if (!slug.startsWith('skill-')) continue;
    const fragment = await tabs.nth(1).getAttribute('aria-controls');
    await page.goto(url + '?entry=1#' + encodeURIComponent(fragment));
    await verify('deepLink', 1);
    await page.locator('[data-panel]').nth(2).dispatchEvent('beforematch');
    await verify('beforematch', 2);
    await tabs.first().evaluate(tab => tab.click());
    await verify('scriptClick', 0);
    await tabs.first().press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    const rapid = await page.evaluate(() => window.fades.splice(0).map(a =>
      [a.effect.target.parentElement.id, a.playState]));
    const ids = await tabs.evaluateAll(nodes => nodes.map(tab => tab.getAttribute('aria-controls')));
    assert.deepEqual(rapid.map(([id]) => id).filter((id, i) => !i || rapid[i-1][0] !== id), [ids[1], ids[2], ids[1]]);
    assert(rapid.slice(0, rapid.findLastIndex(([id]) => id === ids[2]) + 1).every(([,state]) => state === 'idle'));
    assert.equal(await page.locator('[data-panel]:not([hidden])').getAttribute('id'), ids[1]);
    checks.rapid = rapid;
    await page.emulateMedia({reducedMotion:'reduce'});
    await tabs.first().click();
    await verify('reduced', 0);
    await page.emulateMedia({reducedMotion:'no-preference'});
  }
}

async function check() {
  const assets = new Map(['reader.js', 'reader.css', 'skin.css', 'common.css', 'preview-collapsible.js'].map(name => [name, read(name)]));
  assert.equal(assets.get('reader.js'), fs.readFileSync(path.join(__dirname, '../ui/brand-sets/brand-sets.js'), 'utf8'), '请重建 Reader 预览');
  assets.set('context.js', read('page_actions_preview.js', __dirname));
  assets.set('skill-drone.html', roleFixture());
  for (const slug of ['skill-shield', 'brand-providence', 'weapon-acs12']) {
    assets.set(slug + '.html', read(slug + '.html'));
  }
  assets.set('guide.html', read('guide.html'));
  assets.set('sections.html', '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="common.css"><link rel="stylesheet" href="reader.css">' +
    '<main id="wiki-body"><aside id="toc"><ul><li><a href="#child">Child</a></li></ul></aside><div id="mw-content-text"></div></main><pre id="results"></pre>');
  for (const name of ['equipment-index.html', 'weapon-index.html']) {
    assets.set(name, read(name).replace('</body>', '<pre id="highlight-results"></pre></body>'));
  }
  const browser = await launchChrome({chromiumSandbox: true});
  try {
    report.chrome = browser.version();
    const page = await browser.newPage({serviceWorkers: 'block'});
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => report.errors.push(error.message));
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {value: {writeText: async value => { window.copied = value; }}}));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const name = url.pathname.slice(1);
      if (url.origin + '/' !== base || !assets.has(name)) return route.abort();
      const type = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript'}[path.extname(name)];
      return route.fulfill({body: assets.get(name), contentType: type + ';charset=utf-8'});
    });
    for (const role of ['guest', 'user', 'blocked', 'admin']) await checkRole(page, role);
    await page.goto(base + 'guide.html');
    report.guide = {heading: await page.locator('#firstHeading h1').textContent(), title: await page.title()};
    assert.deepEqual(report.guide, {heading: '配装伤害模拟器 · 使用指南', title: '实用工具/配装伤害模拟器/使用指南'});
    await checkListMotion(page);
    await checkFixture(page, 'sections', 'reader_sections.browser.js', 'results');
    for (const name of ['equipment-index', 'weapon-index']) await checkFixture(page, name, 'navbox-highlight.browser.js', 'highlight-results');
    await checkPanelMotion(page);
    assert.deepEqual(report.errors, []);
    report.passed = true;
  } finally {
    await browser.close();
  }
}

check().catch(error => {
  report.failure = error.stack;
  process.exitCode = 1;
}).finally(() => console.log(JSON.stringify(report, null, 2)));
