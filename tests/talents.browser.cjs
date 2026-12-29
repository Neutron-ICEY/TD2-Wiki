'use strict';
// node tests/talents.browser.cjs dist/<preview-with-catalog-links> dist/<new-screenshots>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fileURLToPath, pathToFileURL} = require('node:url');
const {launchChrome} = require('../tools/chrome.cjs');
const {watchSummary, checkSummary} = require('./page-summary.cjs');

const dist = fs.realpathSync(path.resolve(__dirname, '../dist')) + path.sep;
const root = fs.realpathSync(process.argv[2]);
const output = path.resolve(process.argv[3]);
assert(root.startsWith(dist) && output.startsWith(dist) && !output.startsWith(root + path.sep));
assert(!fs.existsSync(output) && fs.realpathSync(path.dirname(output)).startsWith(dist.slice(0, -1)));
fs.mkdirSync(output);
const url = (name, hash = '') => pathToFileURL(path.join(root, name + '.html')).href + hash;
const errors = [], checks = [];
const shots = (p, name) => p.screenshot({path: path.join(output, name + '.png')});
const hash = p => p.evaluate(() => location.hash);

async function open(p, name, fragment = '') {
  await p.goto(url(name, fragment));
  if (/^(talents|specializations|expertise)$/.test(name)) {
    await p.waitForSelector('.td2-growth :is(.term,.deck)');
    const requested = await p.evaluate(() => [...document.scripts].map(el => el.src.split('/').pop())
      .filter(x => /^TD2(Talents|Specializations|Expertise)\.js$/.test(x)));
    assert.deepEqual(requested, ['TD2' + name[0].toUpperCase() + name.slice(1) + '.js']);
    assert.equal(await p.locator('.td2-growth :is(nav, [role="navigation"], [aria-current="page"])').count(), 0);
    assert.equal(await p.locator('.td2-growth > :only-child').getAttribute('id'), 'td2-' + name);
    assert.equal(await p.locator('.td2-growth .td2-calculator-status').count(), 0);
    assert.equal(await p.locator('#td2-page-actions .td2-inspector-mode').count(), name === 'expertise' ? 0 : 1);
    assert.equal(await p.locator('#td2-page-actions > .td2-talent-search').count(), name === 'talents' ? 1 : 0);
    assert.equal(await p.locator('.td2-growth input[type=search]').count(), 0);
    assert.equal(await p.evaluate(() => typeof window.TD2), 'undefined');
  }
}

async function follow(p, anchor, expected) {
  const popup = p.waitForEvent('popup');
  await anchor.click();
  const target = await popup;
  try {
    await target.waitForLoadState();
    assert.equal(decodeURIComponent(await hash(target)).slice(1), expected);
    await target.waitForFunction(id => {
      const node = document.getElementById(id);
      return node && !node.closest('[hidden]') && node.getClientRects().length;
    }, expected);
  } finally { await target.close(); }
}

async function navigation(p) {
  for (const page of ['index', 'hub-reference']) {
    await open(p, page);
    for (const slug of ['talents', 'specializations', 'expertise']) {
      assert.equal(await p.locator(`a[href="${slug}.html"]`).count(), 1);
    }
    assert.equal(await p.locator('script[src^=TD2Talents], script[src^=TD2Specializations], script[src^=TD2Expertise]').count(), 0);
  }
  await open(p, 'index');
  const tile = p.locator('.td2-home-tile').filter({has: p.locator('a[href="specializations.html"]')});
  const icon = tile.locator('img');
  await icon.scrollIntoViewIfNeeded();
  await icon.evaluate(image => image.decode());
  assert.match(await icon.evaluate(image => image.currentSrc), /TD2-UI-Specializations-Icon\.png/);
  await tile.locator('a').click();
  await p.waitForSelector('.tree');
  checks.push('Homepage category icon, reference hub, three independent pages and isolated raw scripts');
}

async function weaponIcons(p) {
  await open(p, 'weapons');
  const nav = p.locator('.td2-weapon-navbox');
  const marks = nav.locator('.td2-navbox-slot-watermark img[src*="WeaponClass"]');
  assert.equal(await nav.locator('img[src*="Ammo-Icon"]').count(), 0);
  assert.equal(await marks.count(), 16);
  const sources = await marks.evaluateAll(images => Promise.all(images.map(async img => {
    img.loading = 'eager';
    await img.decode();
    return img.src;
  })));
  assert.equal(new Set(sources).size, 7);
  const href = await nav.locator('[data-target="常规武器/ACS-12#印花代理人"] a').getAttribute('href');
  await p.goto(new URL(href, p.url()).href);
  const ammo = p.locator('.td2-brand-quality .td2-icon[data-icon-key="weapon/ammo_shotgun"] img');
  assert(await ammo.count() > 1);
  for (const icon of await ammo.all()) {
    await icon.evaluate(img => { img.loading = 'eager'; return img.decode(); });
    assert.match(await icon.getAttribute('src'), /TD2-UI-ShotgunAmmo-Icon\.png/);
  }
  assert.equal(await p.locator('#印花代理人').count(), 1);
  checks.push('Seven weapon classes in navigation, shotgun ammunition on ACS-12 and named variants');
}

async function checkSelectedHover(button) {
  await button.hover();
  const state = await button.evaluate(el => {
    const css = getComputedStyle(el);
    const img = el.querySelector('img');
    return {
      selected: el.matches(':hover:is([aria-current=true], [aria-pressed=true])'),
      background: el.matches('.fork') ? getComputedStyle(el, '::before').backgroundColor : css.backgroundColor,
      color: css.color,
      filter: img && !el.matches('.core') ? getComputedStyle(img).filter : null,
    };
  });
  assert.equal(state.selected, true);
  assert.equal(state.background, 'rgb(255, 106, 19)');
  assert.equal(state.color, 'rgb(0, 0, 0)');
  if (state.filter !== null) assert.equal(state.filter, 'brightness(0)');
}

async function talents(p) {
  await open(p, 'talents');
  await checkSummary(p, '.td2-growth');
  const q = selector => p.locator(selector);
  const box = q('#td2-page-actions > .td2-talent-search'), tile = q('.tile[data-id="3797E3755BA16EFE0004B3FE2B22938E"]');
  const search = await box.boundingBox();
  const mode = await q('#td2-page-actions .td2-inspector-mode').boundingBox();
  const copy = await q('#td2-page-actions > button').first().boundingBox();
  const actions = await q('#td2-page-actions').boundingBox();
  assert(copy.x < mode.x && mode.x + mode.width <= search.x);
  assert(Math.abs(search.x + search.width - actions.x - actions.width) < 1);
  assert(Math.abs(search.y - mode.y) < 1 && Math.abs(copy.y - mode.y) < 1);
  assert(search.y + search.height <= (await q('.td2-page-heading-rule').boundingBox()).y);
  assert.equal((await q('.cats').boundingBox()).y, (await q('.view').boundingBox()).y);
  await checkSelectedHover(q('.cats [aria-pressed=true]'));
  await checkSelectedHover(q('.wall .tile[aria-current]'));
  for (const selector of ['.applies img', '.view .fit img']) {
    const icons = await q(selector).evaluateAll(nodes => nodes.map(el => el.getAttribute('src')));
    assert.equal(new Set(icons).size, 7);
    for (const src of icons) assert.match(src, /TD2-UI-WeaponClass\w+-Icon\.png/);
  }
  const titles = () => q('.view .vh h2').allTextContents();
  assert.equal(await q('.tile').count(), 233);
  assert.equal(await q('.cats button').count(), 5);
  const before = await tile.boundingBox();
  for (const term of ['杀手', 'shashou', '护理员', '击杀敌人时获得']) {
    await box.fill(term);
    assert.deepEqual(await titles(), ['杀手', '完美杀手'], term);
  }
  await box.fill('ss');
  assert(await tile.isEnabled());
  await box.fill('杀手');
  assert.equal(await hash(p), '#t=3797E3755BA16EFE0004B3FE2B22938E');
  assert.equal((await tile.boundingBox()).x, before.x);
  assert.equal((await tile.boundingBox()).y, before.y);
  assert(await q('.band:visible .tile.no:disabled').count() > 20);
  assert.equal(await q('.band:visible').count(), 1);
  assert.deepEqual(await q('.tx .g').allTextContents(), ['+90%']);
  await tile.click();
  const killer = await hash(p);
  assert.equal(killer, '#t=3797E3755BA16EFE0004B3FE2B22938E');
  const modeStyle = () => p.evaluate(() => {
    const css = s => getComputedStyle(document.querySelector(s));
    return [css('.view').backgroundImage, css('.view .g').color, css('.vh img').filter, css('.wall').background];
  });
  const pve = await modeStyle();
  await q('.td2-inspector-mode button').last().click();
  const pvp = await modeStyle();
  assert.notEqual(pve[0], pvp[0]);
  assert.deepEqual(pve.slice(1), pvp.slice(1));
  assert.match(await q('.view').innerText(), /\+45%/);
  assert.deepEqual(await q('.tx .g').allTextContents(), ['+60%']);
  await shots(p, 'talents-pvp');
  await follow(p, q('.view a').filter({hasText: '护理员'}), '护理员');
  await box.fill('看守人');
  await follow(p, q('.view a').filter({hasText: '看守人'}), 'named-gear_511_keeper');
  await box.press('Escape');
  assert.equal(await box.inputValue(), '');
  await q('[data-kind="weapon"]').first().click();
  await q('[data-slot="AssaultRifle"]').click();
  assert.equal(await q('.applies [aria-pressed=true]').getAttribute('data-slot'), 'AssaultRifle');
  await checkSelectedHover(q('.applies [aria-pressed=true]'));
  assert(await q('.tile.no:visible').count());
  await q('[data-slot="AssaultRifle"]').click();
  await tile.click();
  await tile.press('ArrowRight');
  const next = await hash(p);
  assert.notEqual(next, killer);
  await p.goBack();
  assert.equal(await hash(p), killer);
  assert.deepEqual(await titles(), ['杀手', '完美杀手']);
  await p.goForward();
  assert.equal(await hash(p), next);
  await p.waitForFunction(id => document.querySelector('.tile[aria-current]').dataset.id === id, next.slice(3));
  await q('button[data-kind="gear"]').click();
  assert.equal(await hash(p), '#t=' + await q('.tile[aria-current]').getAttribute('data-id'));
  await q('[data-slot="kneepads"]').click();
  assert.deepEqual(await q('.tile:visible:enabled').allTextContents().then(a => a.sort()), ['迷惑', '阵雪'].sort());
  await box.fill('迷惑');
  assert.match(await q('.view').innerText(), /50%/);
  await box.fill('完美防窜改');
  assert.match(await q('.view').innerText(), /3 米[^]*电击[^]*8 秒/);
  await q('.td2-inspector-mode button').last().press('ArrowLeft');
  await box.fill('内部核心');
  assert.match(await q('.view').innerText(), /内部核心[^]*50% 提高至 80%/);
  await q('.td2-inspector-mode button').last().click();
  assert.match(await q('.view').innerText(), /内部核心[^]*15% 提高至 25%/);
  await q('.td2-inspector-mode button').first().click();
  assert.match(await q('.view').innerText(), /内部核心[^]*50% 提高至 80%/);
  assert.equal(await q('.view section h3').count(), 3);
  assert(await q('.applies').isHidden());
  await box.fill('头牌明星');
  assert.equal(await q('.view section h3').count(), 2);
  assert.equal(await q('.view section h3').nth(1).locator('img').count(), 0);
  assert.match(await q('.view').innerText(), /……但不能碰/);
  await box.fill('Subjugate');
  assert.match(await q('.view').innerText(), /Sentinel[^]*Subjugate/);
  await box.fill('美梦');
  await q('.tile[aria-current]').click();
  assert.match(await hash(p), /^#t=[0-9A-F]{32}&i=[0-9A-F]{32}$/);
  await p.reload();
  await p.waitForSelector('.view .vh');
  assert.deepEqual(await titles(), ['美梦']);
  await q('button[data-kind=xgear]').click();
  assert.equal(await q('.applies button').count(), 6);
  await q('[data-slot="mask"]').click();
  assert(await q('.tile:visible:enabled').count() > 0);
  await box.fill('不存在的天赋测试');
  assert.equal(await hash(p), '');
  assert(await q('.view').isHidden());
  assert.equal(await q('.none a').getAttribute('href'), 'specializations.html');
  await box.fill('烈焰之墙弹药获取');
  await q('.none a').click();
  await p.waitForSelector('.tree');
  assert.equal(await hash(p), '#t=346395BC5D94AAA00003886D620512C6');
  assert.equal(await q('.tree [aria-current]').getAttribute('data-n'), '5');
  checks.push('Five categories, stable dimmed tiles, pinyin/initials, items and effects, ordinary/perfect PvP, exotics, sets, #t and history');
}

async function specializations(p) {
  await open(p, 'specializations');
  await checkSummary(p, '.td2-growth');
  const q = selector => p.locator(selector);
  assert.deepEqual(await q('.specs button').allTextContents(), ['烈焰之墙','重机枪手','技师','爆破专家','精准射手','生存专家']);
  const gap = await p.evaluate(() => {
    const tab = document.querySelector('.specs'), h = document.querySelector('.band h2');
    return [h.getBoundingClientRect().top - tab.getBoundingClientRect().bottom, getComputedStyle(h).paddingTop,
      document.querySelector('.trunk').getBoundingClientRect().top - h.getBoundingClientRect().bottom,
      getComputedStyle(document.querySelector('.vh h2')).paddingTop];
  });
  assert.deepEqual(gap, [22, '0px', 8, '0px']);
  await shots(p, 'specializations-spacing');
  await checkSelectedHover(q('.specs .tile[aria-current]'));
  await checkSelectedHover(q('.tree .node.core[aria-current]'));
  await q('.node[data-n="1"]').click();
  await follow(p, q('.view a.more'), '突袭者');
  await q('.node[data-n="5"]').click();
  await checkSelectedHover(q('.tree .node[aria-current]'));
  const original = await q('.view .tx').first().textContent();
  await q('.td2-inspector-mode-track').click();
  assert.notEqual(await q('.view .tx').first().textContent(), original);
  await q('.node[data-n="5"]').press('ArrowDown');
  assert.notEqual(await hash(p), '#n=firewall,5');
  for (const [i, count] of [25,25,27,26,26,26].entries()) {
    await q('.specs button').nth(i).click();
    assert.equal(await q('.tree .node').count(), count);
    assert.equal(await q('.tree .node.core').count(), 1);
    assert.equal(await q('.tree .fork').first().innerText().then(t => t.replace(/\s/g,'')), '457选3');
    assert.equal(await q('.tree line.pre,.tree line.post').count(), 0);
    assert.match(await q('.view').innerText(), /前置节点：无/);
    assert.match(await q('.band h2').innerText(), /165/);
    const overlap = await q('.tree .node').evaluateAll(nodes => nodes.some((node, i) => {
      const a = node.getBoundingClientRect();
      return nodes.slice(0, i).some(other => {
        const b = other.getBoundingClientRect();
        return a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top;
      });
    }));
    assert.equal(overlap, false);
  }
  assert.equal(await q('.tree [data-n="7"]').count(), 0);
  await q('.tree [data-n="24"]').click();
  assert.equal(await q('line.pre[data-a="19"][data-b="24"]').count(), 1);
  await open(p, 'specializations', '#n=technician,16');
  await checkSelectedHover(q('.tree .node.fork[aria-current]'));
  assert.match(await q('.view').innerText(), /只能选 1 个[^]*法拉第力场[^]*强化诊断[^]*超频 CPU/);
  assert.equal(await q('line.pre').count(), 1);
  assert.equal(await q('line.post').count(), 2);
  await q('.node[data-n="17"]').hover();
  assert.equal(await q('line.near').count(), 1);
  assert.equal(await q('line.near').getAttribute('data-a'), '16');
  assert.equal(await q('.tree [aria-current]').getAttribute('data-n'), '16');
  await q('.view [data-go="17"]').click();
  assert.equal(await q('line.pre').count(), 2);
  assert.equal(await q('line.root.pre').count(), 0);
  await p.goBack();
  await p.waitForSelector('.node[data-n="16"][aria-current]');
  await p.goForward();
  await p.waitForSelector('.node[data-n="17"][aria-current]');
  await shots(p, 'specializations-technician');
  checks.push('Six trees, spacing, no overlaps, skill fragment, structural lines, direct hover, prerequisite chains, 7/3 and 2/1, #n and history');
}

async function drag(p, id, handle, level) {
  const chart = p.locator(`[data-chart=${id}]`), grip = chart.locator('.grip.' + handle);
  await grip.scrollIntoViewIfNeeded();
  const r = await grip.boundingBox(), axis = await chart.locator('.axis').boundingBox();
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await p.mouse.down();
  await p.mouse.move(axis.x + axis.width * level / 30, r.y + 4, {steps: 12});
  await p.mouse.up();
  assert.equal(await grip.getAttribute('aria-valuenow'), String(level));
}

async function expertise(p) {
  await open(p, 'expertise');
  await checkSummary(p, '.td2-growth');
  const q = selector => p.locator(selector);
  await checkSelectedHover(q('.cats [aria-pressed=true]'));
  const jump = async (name, value) => {
    await p.goto(url('expertise', value));
    await p.waitForSelector(`[data-panel=${name}]:visible`);
  };
  const costs = () => q('[data-chart=level] .nm b').allTextContents().then(ns =>
    ns.map(n => +n.replace(/,/g, '')).sort((a,b) => a-b));
  assert.deepEqual(await q('[data-chart=level] .grip').allTextContents(), ['0','30']);
  assert.deepEqual(await costs(), [45,76,166,305,535,875]);
  assert.equal(await q('.parts tbody tr').count(), 6);
  assert.match(await q('.parts').innerText(), /80,297[^]*104,386/);
  await q('[data-cat=Weapons]').click();
  assert.deepEqual(await costs(), [45,76,166,610,1030,1754]);
  await q('[data-cat=Skills]').click();
  assert.equal(await q('.fams section > div').count(), 49);
  assert.deepEqual(await costs(), [45,90,204,770,1300,2200]);
  await q('[data-cat=Gear]').click();
  await drag(p, 'level', 'l', 5);
  await q('[data-chart=level] .grip.l').press('ArrowRight');
  assert.equal(await hash(p), '#e=chest,6,30');
  await p.goBack();
  assert.equal(await hash(p), '#e=chest,5,30');
  await p.goBack();
  assert.equal(await hash(p), '#e=chest,0,30');
  await p.goForward();
  await p.waitForFunction(() => document.querySelector('.grip.l').textContent === '5');
  await drag(p, 'level', 'r', 6);
  assert.deepEqual(await costs(), [0,0,0,0,58,92]);
  assert(!(await q('.nm b').allTextContents()).includes('0'));
  await q('.chart .axis span').nth(5).hover();
  assert.deepEqual((await q('.bars em').allTextContents()).sort(), ['58','92']);
  await jump('cost', '#e=mask,12,13');
  await q('.chart .axis span').nth(12).hover();
  assert.deepEqual(await costs(), [0,0,0,0,1,4]);
  assert(!(await q('.bars em').allTextContents()).includes('0'));
  await shots(p,'expertise-13');
  await q('[data-sec=rank]').click();
  assert.deepEqual(await q('[data-chart=all] .grip').allTextContents(), ['0','30']);
  assert.match(await q('[data-sum=rank]').innerText(), /4,300[^]*378,400,000/);
  assert.match(await q('[data-full]').innerText(), /430 件/);
  assert.equal(await q('.cards.two .card').count(), 2);
  assert.equal(await q('.cards.five .card').count(), 10);
  await drag(p, 'all', 'l', 28);
  await q('[data-chart=all] .grip.r').press('ArrowLeft');
  assert.equal(await hash(p), '#e=mask,12,13&s=rank&m=28,29');
  assert.match(await q('[data-sum=rank]').innerText(), /90[^]*7,920,000/);
  assert.match(await q('[data-full]').innerText(), /9 件/);
  assert.deepEqual(await q('.cards.two [data-per]').allTextContents(), ['900','180']);
  await q('[data-chart=all] .axis span').nth(28).hover();
  assert.match(await q('.solo .bars em').innerText(), /90 点 · 9 件/);
  await p.reload();
  await p.waitForSelector('[data-panel=rank]:visible');
  assert.deepEqual(await q('[data-chart=all] .grip').allTextContents(), ['28','29']);
  await shots(p,'expertise-rank');
  await q('[data-sec=kill]').click();
  for (const [i, values] of [['220','176','44'],['264','211.2','52.8'],['330','264','66']].entries()) {
    await q(`[data-foe="${i}"]`).click();
    assert.equal(await hash(p), '#e=mask,12,13&s=kill&n=' + i);
    const xp = await q('[data-pct]').allTextContents();
    assert.deepEqual([xp[0],xp[2],xp[6]], values);
  }
  assert.match(await q('[data-panel=kill]').innerText(), /击杀敌人获得的精通经验仅取决于敌人品阶，与世界难度无关，按下列栏位比例同时折算给身上每件装备和技能。/);
  await p.goBack();
  await p.waitForSelector('[data-foe="1"][aria-pressed=true]');
  await p.goForward();
  await p.waitForSelector('[data-foe="2"][aria-pressed=true]');
  await jump('kill', '#e=weapon,4,5&s=kill&n=0');
  await q('[data-sec=cost]').click();
  assert.equal(await hash(p), '#e=weapon,4,5');
  await jump('cost', '#e=invalid,-3,9');
  await p.waitForFunction(() => document.querySelector('.grip.l').textContent === '0');
  assert.deepEqual(await q('[data-chart=level] .grip').allTextContents(), ['0','30']);
  checks.push('Three bills, zero omission, armor, 49 skills, drag + keyboard + hover, 4,300 and 90 points, 12 donations, kill shares and #e history');
}

async function inspectAll(p) {
  // Exercise every owner, including anchors reached only through set enhancements or the last sidearm rank.
  const links = new Set();
  for (const page of ['talents','specializations']) {
    await open(p, page);
    const result = await p.evaluate(tree => {
      const list = new Set(), missing = [], sets = [];
      let count = 0;
      for (const tab of document.querySelectorAll(tree ? '.specs button' : '.cats button')) {
        tab.click();
        for (const tile of document.querySelectorAll(tree ? '.tree button.node' : '.band:not([hidden]) .tile')) {
          tile.click();
          count++;
          const view = document.querySelector('.view');
          if (!view.innerText.trim() || view.textContent.includes('undefined')) missing.push(tile.innerText);
          if (tab.dataset.kind === 'set') {
            sets.push({
              tile: tile.querySelector('img').src,
              head: view.querySelector('.vh.q-set > img').src,
              parts: [...view.querySelectorAll('section h3:has(> img) small')].map(el => el.textContent),
            });
          }
          view.querySelectorAll('a').forEach(a => list.add(a.href));
        }
      }
      return {links: [...list], count, missing, sets};
    }, page === 'specializations');
    assert.deepEqual(result.missing, []);
    assert.equal(result.count, page === 'talents' ? 233 : 155);
    if (page === 'talents') {
      assert.equal(new Set(result.sets.map(s => s.tile)).size, 30);
      for (const {tile, head, parts} of result.sets) {
        assert.match(tile, /\/TD2-GearSet-[\w-]+-Logo\.png$/);
        assert.equal(head, tile);
        assert.deepEqual(parts, ['4 件套', '胸甲增强', '背包增强']);
      }
      await checkSelectedHover(p.locator('.band[data-kind=set] .tile[aria-current]'));
      await p.locator('.band[data-kind=set] .tile img, .view img')
        .evaluateAll(images => Promise.all(images.map(img => img.decode())));
      await shots(p, 'talents-sets');
    }
    result.links.forEach(link => links.add(link));
  }
  assert.equal(links.size, 286);
  const anchors = new Set([...links].map(address => new URL(address).hash));
  assert.ok(anchors.has('#named-gear_bfaaa1fc5e2073c30006d283723d0a21'), '完美火花 · 破门提醒');
  assert.ok(!anchors.has('#named-gear_40efa9d56a9ecb1e000395baee0d0b53'));
  for (const address of links) {
    const url = new URL(address);
    assert.equal(url.protocol, 'file:');
    const file = fileURLToPath(url);
    assert(fs.realpathSync(file).startsWith(root + path.sep));
    if (url.hash) assert(fs.readFileSync(file, 'utf8').includes('id="' + decodeURIComponent(url.hash.slice(1)) + '"'), address);
  }
  checks.push('233 tiles, 30 set logos and headers, 90 talent sections, 155 tree nodes, ' + links.size + ' distinct visible destinations and fragments');
}

async function narrow(p) {
  async function checkSelection(selector) {
    const rect = await p.locator(selector + '[aria-current]').boundingBox();
    const view = await p.locator('.view').boundingBox();
    assert(rect.y >= 0 && rect.y + rect.height <= view.y, JSON.stringify({rect, view}));
  }
  for (const width of [960, 390, 320]) {
    await p.setViewportSize({width, height:844});
    for (const name of ['talents', 'specializations', 'expertise']) {
      await open(p, name);
      for (const panel of name === 'expertise' ? ['cost','rank','kill'] : [null]) {
        if (panel) await p.locator(`[data-sec=${panel}]`).click();
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), [name, width, panel].join(' '));
        if (width === 390) await shots(p,name + (panel ? '-' + panel : '') + '-390');
      }
      if (name === 'talents') {
        const field = await p.locator('.td2-talent-search').boundingBox();
        const row = await p.locator('#td2-page-actions').boundingBox();
        assert(field.x >= row.x && field.x + field.width <= row.x + row.width + 1);
        assert(field.y + field.height <= (await p.locator('.td2-page-heading-rule').boundingBox()).y);
        await checkSelection('.wall .tile');
        await p.locator('.wall .tile[aria-current]').press('ArrowDown');
        await checkSelection('.wall .tile');
        await p.goto('about:blank');
        await open(p, name, '#t=3797E3755BA16EFE0004B3FE2B22938E');
        await checkSelection('.wall .tile');
      }
      if (name === 'specializations' && width < 500) {
        const tree = p.locator('.trunk');
        assert(await tree.evaluate(t => t.scrollWidth > t.clientWidth));
        await p.locator('.tree .node.core').press('ArrowRight');
        await checkSelection('.tree .node');
        assert(await tree.evaluate(t => {
          const r = t.getBoundingClientRect(), n = t.querySelector('[aria-current]').getBoundingClientRect();
          return n.left >= r.left && n.right <= r.right;
        }));
      }
    }
  }
  checks.push('960 / 390 / 320 px, all expertise sections, keyboard selection clear of the narrow inspector');
}

(async () => {
  const browser = await launchChrome();
  try {
    const context = await browser.newContext({viewport:{width:1472,height:950}, serviceWorkers:'block'});
    try {
      await context.route('**/*', route => {
        const uri = new URL(route.request().url());
        if (uri.protocol === 'file:') {
          const file = fileURLToPath(uri);
          if (fs.existsSync(file) && fs.realpathSync(file).startsWith(root + path.sep)) return route.continue();
        }
        errors.push('Not local: ' + uri.href);
        return route.abort();
      });
      context.on('page', p => p.on('pageerror', ex => errors.push(ex.message)));
      const p = await context.newPage();
      await watchSummary(p);
      p.setDefaultTimeout(6000);
      for (const test of [navigation, weaponIcons, talents, specializations, expertise, inspectAll, narrow]) {
        await test(p);
        console.log(checks.at(-1));
      }
      assert.deepEqual(errors, []);
      fs.writeFileSync(path.join(output, 'checks.json'), JSON.stringify({checks, errors}, null, 2));
    } finally { await context.close(); }
  } finally { await browser.close(); }
})().catch(error => { console.error(error, errors.slice(0,5)); process.exitCode = 1; });
