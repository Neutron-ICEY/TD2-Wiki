'use strict';
// node tests/site-navigation.browser.cjs <tools.frontend_review --sim-build output> <screenshots>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {launchChrome} = require('../tools/chrome.cjs');

const dist = path.resolve(__dirname, '../dist') + path.sep;
const root = fs.realpathSync(process.argv[2]);
const shots = path.resolve(process.argv[3]);
assert(root.startsWith(dist) && shots.startsWith(dist));
const base = 'http://127.0.0.1';
const articles = base + '/pages/a/';

async function check() {
  const browser = await launchChrome({chromiumSandbox: true});
  try {
    const context = await browser.newContext({viewport:{width:1440,height:960}});
    const errors = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname) +
        (url.pathname.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.realpathSync(file) !== file) {
        if (url.pathname !== '/favicon.ico') errors.push(url.pathname);
        return route.abort();
      }
      return route.fulfill({path:file, ...(file.endsWith('.mjs') ? {contentType:'text/javascript'} : {})});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(articles + 'site.html');
    const footer = page.locator('.td2-site-footer');
    assert.equal(await footer.locator(':scope > div').count(), 2);
    assert.equal(await footer.locator('a[href^="https://"]').count(), 7);
    const hrefs = selector => page.locator(selector).evaluateAll(links => links.map(a => a.getAttribute('href')));
    const nav = page.locator('.preview-subnav');
    assert.deepEqual(await nav.locator('button').allTextContents(), ['游戏资料', '游戏机制', '实用工具', '娱乐']);
    const wiki = 'https://td2.huijiwiki.com/wiki/';
    const groups = [
      ['equipment-index.html','weapon-index.html','skill-index.html','progress-index.html','map.html',wiki+'敌人图鉴',
        'hub-reference.html'],
      ['threat.html','paradox.html','suppression.html','hub-mechanics.html'],
      ['../../sim/','../../threat/','equipment-query.html'],
      [wiki+'娱乐/从夯到拉',wiki+'娱乐/品阶靶场'],
    ];
    const registry = require('../publishing/registry.json').entries;
    for (const [i, links] of groups.entries()) {
      const group = nav.locator('div').nth(i);
      await group.locator('button').hover();
      assert(await group.locator('ul').isVisible());
      const targets = await group.locator('a').evaluateAll(nodes => nodes.map(a => decodeURI(a.getAttribute('href'))));
      assert.deepEqual(targets, links);
      for (const href of targets) {
        const url = new URL(href, articles);
        if (url.origin === base) {
          const file = path.join(root, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
          assert(fs.statSync(file).size > 0, href);
        } else {
          const row = registry.find(r => r.title === href.slice(wiki.length) && r.namespace === 0);
          assert(row && fs.statSync(path.join(__dirname, '..', row.source)).size > 0, href);
        }
      }
      await page.screenshot({path:path.join(shots, 'menu-' + i + '.png'),clip:{x:0,y:0,width:1000,height:430}});
    }
    const reference = nav.locator('div').first();
    assert.deepEqual(await reference.locator('a').allTextContents(),
      ['装备', '武器', '技能', '进度', '地图', '敌人图鉴', '全部资料 →']);
    assert.deepEqual(await nav.locator('div').nth(2).locator('a').allTextContents(),
      ['配装伤害模拟器', '配装仇恨模拟器', '装备与武器查询']);
    for (const [width, height] of [[1280,480], [1280,400], [1024,360]]) {
      await page.setViewportSize({width, height});
      await reference.locator('button').hover();
      const box = await reference.locator('ul').boundingBox();
      // 灰机双层顶栏下的菜单起点为 95 px，本地预览只有一层顶栏。
      assert(Math.max(95, box.y) + box.height <= height, 'Dropdown clipped at ' + width + 'x' + height);
      assert(await reference.locator('a').last().evaluate(a => a.getBoundingClientRect().bottom <= innerHeight));
    }
    await page.screenshot({path:path.join(shots, 'menu-short.png')});
    await page.setViewportSize({width:1440,height:960});
    await reference.locator('button').hover();
    await reference.getByRole('link', {name:'进度',exact:true}).click();
    await page.waitForSelector('[data-progress="progress"] .pg-stage .pg-panel');
    assert.equal(page.url().split('#')[0], articles+'progress-index.html');
    await page.goto(articles + 'site.html');
    const topics = ['威胁度与索敌机制','悖论机制与特例','火力压制机制'];
    const menu = nav.locator('div').nth(1);
    assert.deepEqual(await menu.locator('a').allTextContents(), [...topics, '全部机制 →']);
    await menu.locator('button').focus();
    await menu.getByRole('link',{name:'火力压制机制'}).click();
    assert.equal(page.url(),articles+'suppression.html');
    await page.goto(articles + 'site.html');
    await page.mouse.move(10,550);
    assert.deepEqual(await hrefs('#游戏机制 + ul a'),groups[1].slice(0,-1));
    assert.deepEqual(await page.locator('#游戏机制 + ul a').allTextContents(),topics);
    const card = page.locator('#游戏机制 + ul li').last();
    assert.match(await card.locator('img').getAttribute('src'),/TD2-UI-LMGAmmo-Icon\.png/);
    assert(await card.locator('img').evaluate(img=>img.complete && img.naturalWidth>0));
    for (const width of [1440, 1024, 928, 820, 660, 480, 390]) {
      await page.setViewportSize({width,height:960});
      assert.equal(await footer.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length),
        width > 767 ? 2 : 1);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({path:path.join(shots, 'site-' + width + '.png'), fullPage:true});
      // Frame corner nodes extend past the border. Check the actual label for clipping.
      const clipped = await page.locator('.td2-home-guide-title').evaluateAll(labels => labels
        .filter(el => !el.clientWidth || el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)
        .map(el => el.textContent));
      assert.deepEqual(clipped, [], 'Clipped titles at ' + width);
    }
    await page.setViewportSize({width:1440,height:960});
    assert.deepEqual(await hrefs('#实用工具 + ul a'), ['../../sim/', '../../threat/']);
    assert.deepEqual(await page.locator('.td2-home-guides-head').allTextContents(), ['游戏机制', '实用工具']);
    await card.locator('a').click();
    assert.equal(page.url(),articles+'suppression.html');
    await page.goto(articles + 'hub-reference.html');
    assert.deepEqual((await hrefs('.td2-hub-list a')).map(decodeURI), [
      'equipment-index.html', 'weapon-index.html', 'talents.html', 'skill-index.html', 'specializations.html',
      'expertise.html', 'prototype.html', wiki+'敌人图鉴', 'progress-index.html', 'map.html',
      'equipment-query.html', 'crafting-acquisition.html', 'resources.html', 'event-index.html',
    ]);
    await page.locator('.td2-hub-list').getByRole('link', {name:'天赋',exact:true}).click();
    await page.waitForSelector('.td2-growth .wall .tile[aria-current]');
    assert.equal(page.url().split('#')[0], articles+'talents.html');
    await page.goto(articles + 'hub-reference.html');
    await page.locator('.td2-hub-list a').last().click();
    assert.equal(page.url(), articles + 'event-index.html');
    // The server supplies the full title. Reader shortens it on DOMContentLoaded.
    await page.waitForLoadState('domcontentloaded');
    assert.equal(await page.locator('#firstHeading h1').innerText(), '活动');
    await page.goto(articles + 'hub-mechanics.html');
    assert.deepEqual(await hrefs('.td2-hub-list a'), groups[1].slice(0,-1));
    assert.deepEqual(await page.locator('.td2-hub-list a').allTextContents(),topics);
    await page.screenshot({path:path.join(shots,'hub-mechanics.png'),fullPage:true});
    await page.locator('.td2-hub-list a').last().click();
    assert.equal(page.url(),articles+'suppression.html');
    await page.goto(articles + 'hub-calculators.html');
    assert.equal(await page.title(), '实用工具');
    assert.deepEqual(await hrefs('.td2-hub-list a'), ['../../sim/', 'guide.html', '../../threat/', 'threat-guide.html','equipment-query.html']);
    await page.locator('.td2-hub-list a').last().click();
    await page.waitForSelector('#td2-equipment-query #list button.row');
    assert.equal(page.url().split('#')[0], articles+'equipment-query.html');
    for (const [index, title, guide] of [[0, '实用工具/配装伤害模拟器', 'guide.html'], [1, '实用工具/配装仇恨模拟器', 'threat-guide.html']]) {
      await page.goto(articles + 'site.html');
      await page.locator('#实用工具 + ul a').nth(index).click();
      await page.waitForURL(base + (index ? '/threat/' : '/sim/'));
      assert.equal(await page.title(), title);
      const tool = page.url();
      const help = page.locator('[data-sim="lnkGuide"][href]');
      await help.waitFor();
      assert.equal(await help.evaluate(a => a.href), articles + guide);
      await page.goto(articles + guide);
      assert.equal(await page.title(), title + '/使用指南');
      assert.equal(await page.locator('#firstHeading h1').innerText(), title.split('/')[1] + ' · 使用指南');
      const back = page.locator('.mw-parser-output').getByRole('link', {name:title.split('/')[1],exact:true}).first();
      assert.equal(await back.evaluate(a => a.href), tool);
    }
    assert.deepEqual(errors, []);
    console.log(groups.length + ' menus, ' + groups.flat().length + ' links, home and footer at 7 widths, 3 hubs, both simulators, guides and return links passed.');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
