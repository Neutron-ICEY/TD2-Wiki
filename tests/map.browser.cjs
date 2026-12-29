'use strict';
const {launchChrome} = require('../tools/chrome.cjs');
const [base] = process.argv.slice(2);
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error('Expected a loopback preview');
// 全站地图：区域、点位位置、图层、深链、合并点位的一步展开与选择浮层、限时图层的时间边界、缩放、平移、卡片、与各页的往返链接、窄屏和无脚本；另查进度各页的单图图标。
const OWN = /Forwardoperatingbase|Settlement|BooDivision|BrooklynLogo|ControlPoint|DzGate|CheckpointOpen/;  // 地标的图标
const fs = require('node:fs'), path = require('node:path');
const atlas = Object.fromEntries(require('../data/map/atlas.json').map(r => [r.id, r]));
const evidence = require('../data/map/evidence.json');
const places = require('../data/map/locations.json').map(row => ({...row, evidence: evidence[row.uid]})), COLLECTIBLES = 514, ALL = COLLECTIBLES + places.length;
const SETS = ['comms', 'blacksites', 'foundfootage', 'artifacts', 'echos', 'database'], url = page => `${base}/${page}.html`;
const START = 1797494400, FINISH = 1799308800, LIMITED = ['polar-light', 'polar-light-bounties'], place = (layer, name) => places.find(p => p.layer === layer && (!name || p.name === name));  // 极光的起止时间，来自赛季日程
let passed = 0; const failed = [];
const t = (name, value, note) => value ? passed++ : failed.push(name + ' → ' + JSON.stringify(note));

(async () => {
  const launch = () => launchChrome({audioOutput: false});
  const browser = await launch();
  try {
  // at 是页面里的当前时间（秒），代替预览写入的时间
  const jobs = [], typed = [], open = async (page, width = 1440, {from = browser, at, ...options} = {}) => {
    const context = await from.newContext({viewport: {width, height: width === 390 ? 844 : 900}, timezoneId: 'Asia/Shanghai', locale: 'zh-CN', reducedMotion: 'reduce', ...options});
    const p = await context.newPage(); p.setDefaultTimeout(8000); p.errors = []; p.maps = [];
    await require('./topic-offline.cjs')(context, base, p.errors);
    p.on('pageerror', e => p.errors.push(e.message)); p.on('response', r => r.status() >= 400 && !/favicon/.test(r.url()) && p.errors.push(r.status() + ' ' + r.url()));
    p.on('request', r => /TD2-UI-Map\w+-Background/.test(r.url()) && p.maps.push(r.url().match(/UI-Map(\w+)-/)[1]));
    if (at) await p.addInitScript(at => { const from = performance.now(), now = () => at * 1000 + performance.now() - from; Object.defineProperty(Date, 'now', {get: () => now, set() {}}); }, at);
    await p.goto(url(page.split('#')[0]) + (page.includes('#') ? '#' + page.split('#')[1] : '')); await p.waitForTimeout(700);
    return p;
  };
  const close = async (p, name) => { t(`${name} 无脚本错误`, !p.errors.length, p.errors.slice(0, 3)); await p.context().close(); };
  // 画面的状态：底图的位置与大小、点位、图层、卡片
  const state = p => p.evaluate(() => {
    const box = document.querySelector('.pg-map').getBoundingClientRect(), at = e => { const r = e.getBoundingClientRect(); return {x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top, w: r.width, h: r.height, left: r.left - box.left, top: r.top - box.top}; };
    const id = document.querySelector('.sd-rail a[aria-current]').getAttribute('href').slice(1), image = document.querySelector('.pg-plane > img'), section = document.getElementById(id), card = document.querySelector('.pg-spot-card');
    return {box: {w: box.width, h: box.height, top: box.top, bottom: box.bottom}, region: id, wide: Number(section.dataset.width), image: image && {...at(image), ready: image.complete && image.naturalWidth},
      layers: Object.fromEntries([...document.querySelectorAll('.pg-layer-group')].flatMap(g => [...g.querySelectorAll('.pg-layer')]).map(e => [e.querySelector('img').src.split('/').pop(), e]).map(([, e], i) => [i, {name: e.innerText, on: e.getAttribute('aria-pressed') === 'true', hidden: !e.offsetHeight && !e.closest('.pg-layers').offsetHeight ? e.hidden : !e.offsetHeight}])),
      total: Number(document.querySelector('.pg-total').textContent.split(' ')[0]),
      marks: [...document.querySelectorAll('.pg-marks button')].map(e => ({...at(e), n: e.matches('.pg-many') ? Number(e.firstChild.data) : 1, name: e.querySelector('.pg-mark-name')?.textContent, icon: e.querySelector('img')?.src.split('/').pop(), on: e.hasAttribute('data-on'), ended: e.hasAttribute('data-ended')})),
      card: card.hidden ? null : {...at(card), pile: card.matches('.pg-pile'), name: card.querySelector('h4')?.innerText.trim(), href: card.querySelector('h4 a')?.getAttribute('href'), text: card.innerText}};
  });
  const sum = marks => marks.reduce((n, m) => n + m.n, 0), hash = p => new URL(p.url()).hash;
  const middle = async p => { const b = await p.locator('.pg-map').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const layer = (p, name) => p.locator('.pg-layer-group .pg-layer', {hasText: name}), press = async (p, x) => { const box = await p.locator('.pg-map').boundingBox(); await p.mouse.click(box.x + x.x, box.y + x.y); await p.waitForTimeout(150); };

  // 每个区域：底图载入且比例正确，点位一件不少，单独的点位与条目的坐标一致
  for (const width of [1440, 390]) jobs.push(async () => {
    const p = await open('map#layer=all', width), bad = [], far = [], count = places.reduce((n, x) => ({...n, [x.region]: (n[x.region] || 0) + 1}), {});
    t(`${width} 只载入当前区域的底图`, new Set(p.maps).size === 1 && p.maps[0] === 'Dc', p.maps);
    let total = 0;
    for (const [key, region] of Object.entries(atlas)) {
      await p.evaluate(id => document.querySelector(`.sd-rail a[href="#${id}"]`).click(), key);
      await p.waitForFunction(() => document.querySelector('.pg-plane > img')?.hasAttribute('data-ready')); await p.waitForTimeout(80);
      const s = await state(p), spots = await p.evaluate(id => [...document.querySelectorAll(`#${id} .pg-spot`)].map(e => ({name: e.querySelector('h4').textContent, layer: e.dataset.layer, x: Number(e.dataset.x), y: Number(e.dataset.y)})), key);
      total += spots.length;
      if (s.region !== key || s.wide !== region.width || !s.image.ready || Math.abs(s.image.w / s.image.h - region.width / region.height) > .003 || sum(s.marks) !== spots.length || s.total !== spots.length || hash(p) !== '#region=' + key + '&layer=all') bad.push([key, s.region, s.image, sum(s.marks), spots.length, s.total, p.url()]);
      if (spots.filter(x => !SETS.includes(x.layer)).length !== (count[key] || 0)) bad.push([key, '地点的数量不对']);
      if (spots.some(x => x.x <= 0 || x.y <= 0 || x.x >= region.width || x.y >= region.height)) bad.push([key, '点位在底图外']);
      for (const m of s.marks.filter(m => m.n === 1)) {
        if (!spots.some(x => x.name === m.name && Math.hypot(s.image.left + x.x / region.width * s.image.w - m.x, s.image.top + x.y / region.height * s.image.h - m.y) < 1)) far.push([key, m.name, m.x, m.y]);
      }
      if (width === 390 && sum(s.marks.filter(m => m.x > 0 && m.y > 0 && m.x < s.box.w && m.y < s.box.h)) < sum(s.marks) * .3) bad.push([key, '画面里的点位太少']);
      if (width === 1440 && s.marks.some(m => m.x < 10 || m.y < 10 || m.x > s.box.w - 10 || m.y > s.box.h - 10)) bad.push([key, '点位在画面外']);
    }
    t(`${width} 每个区域的底图与件数`, !bad.length && total === ALL, [total, bad.slice(0, 3)]);
    t(`${width} 点位与坐标一致`, !far.length, far.slice(0, 3));
    t(`${width} 没有横向溢出`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    t(`${width} 地图页没有主导航`, await p.locator('.pg-tabs').count() === 0);
    await p.goBack(); await p.waitForTimeout(150); t(`${width} 后退回到上一个区域`, hash(p) === '#region=' + Object.keys(atlas).at(-2) + '&layer=all' && (await state(p)).region === Object.keys(atlas).at(-2), p.url());
    await close(p, `${width} 区域`);
  });

  for (const width of [1440, 390]) jobs.push(async () => {  // 地区名称固定在自己的行政区里，始终写出，点位压在上面；边界线平时很淡
    const p = await open('map', width), bad = [];
    for (const key of ['dc', 'manhattan', 'westside', 'brooklyn']) {
      await p.evaluate(id => document.querySelector(`.sd-rail a[href="#${id}"]`).click(), key); await p.waitForTimeout(150);
      for (const step of ['.pg-fit', '.pg-in', '.pg-in']) {
        if (await p.locator(step).isEnabled()) await p.click(step); await p.waitForTimeout(450);
        const r = await p.evaluate(id => {
          const plane = document.querySelector('.pg-plane').getBoundingClientRect(), scale = plane.width / Number(document.getElementById(id).dataset.width), names = [...document.querySelectorAll('.pg-names > span')], rows = [...document.querySelectorAll(`#${id} .pg-district`)], boxes = names.map(e => e.getBoundingClientRect());
          const inside = (x, y, line) => { let is = false; line.forEach(([ax, ay], i) => { const [bx, by] = line.at(i - 1); if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) is = !is; }); return is; };
          return {n: rows.length, wrong: names.map((e, i) => { const b = boxes[i], x = (b.left + b.width / 2 - plane.left) / scale, y = (b.top + b.height / 2 - plane.top) / scale, line = rows[i].dataset.outline.split(' ').map(s => s.split(',').map(Number)), s = getComputedStyle(e), half = b.width / 2 / scale - 4 / scale;
            return {name: e.textContent, off: Math.hypot(x - rows[i].dataset.x, y - rows[i].dataset.y) * scale, in: inside(x, y, line), whole: innerWidth < 600 || Math.max(...line.map(a => a[0])) - Math.min(...line.map(a => a[0])) < half * 3 || inside(x - half, y, line) && inside(x + half, y, line), seen: s.visibility === 'visible' && s.color === 'rgba(255, 255, 255, 0.34)'}; }).filter(x => x.off > 1.5 || !x.in || !x.whole || !x.seen),
            hit: boxes.some((a, i) => boxes.some((c, j) => j > i && a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top)),
            under: !!(document.querySelector('.pg-names').compareDocumentPosition(document.querySelector('.pg-marks')) & 4), line: [...document.querySelectorAll('.pg-plane polygon')].every(e => getComputedStyle(e).stroke === 'rgba(255, 255, 255, 0.11)')}; }, key);
        if (!r.n || r.wrong.length || r.hit || !r.under || !r.line) bad.push([key, step, r]);
      }
    }
    t(`${width} 地区名称固定在行政区里，边界线很淡`, !bad.length, bad.slice(0, 3));
    await close(p, `${width} 名称`);
  });

  typed.push(async () => {  // 暗区、中央公园与机密任务的入口：数量、图标、搜索，与“进度”互相链接
    const count = (layer, name) => places.filter(x => x.layer === layer && (!name || name.test(x.name))).length;
    t('入口的数量', count('darkzone', /^[东南西]暗区主要入口$/) === 3 && count('darkzone', /^[东南西]暗区－[A-G] 检查站$/) === 20 && count('centralpark') === 3 && count('classified') === 14 && !places.some(x => /CA07|Boss/i.test(x.name)), places.filter(x => x.layer === 'darkzone').map(x => x.name));
    const p = await open('map#region=dc&layer=darkzone', 1440), got = await p.evaluate(() => [...document.querySelectorAll('.pg-marks button')].map(b => b.querySelector('.pg-mark-name').textContent + '|' + b.querySelector('img').src.split('/').pop()));
    t('主要入口与检查站的图标', got.length === 23 && got.every(x => x.endsWith(/主要入口/.test(x) ? '|TD2-UI-ProgressDzGateMainOpenDarkZone-Icon.png' : '|TD2-UI-ProgressCheckpointOpenDarkZone-Icon.png')), got);
    const box = p.locator('.td2-query-search'), go = async text => { await box.click(); await box.fill(text); await p.waitForTimeout(300); const first = await p.locator('.pg-found .pg-choice').first().textContent(); await box.press('Enter'); await p.waitForTimeout(500); return [first, await state(p)]; };
    let [first, s] = await go('nananquzhuyaorukou'); t('按拼音找到暗区主要入口', first.startsWith('南暗区主要入口') && s.card?.name === '南暗区主要入口' && s.region === 'dc', [first, s.card]);
    [first, s] = await go('中央公园 - 东'); t('找到中央公园入口', s.region === 'westside' && s.card?.name === '中央公园 - 东入口', [first, s.card]);
    [first, s] = await go('大使馆失事'); t('找到机密任务入口', s.region === 'dc' && s.card?.name.startsWith('大使馆失事地点') && /机密任务/.test(s.card.text), [first, s.card]);
    const link = await p.locator('.pg-spot-card h4 a').getAttribute('href'); t('机密任务链接到“进度”', /classified-assignments-6$/.test(link), link);
    await close(p, '入口');
  });
  jobs.push(async () => {  // 每个聚落用自己的原生图标，左栏的统称仍是双房子
    const homes = {dc: {校区: 'SettlementCampusLime', 戏院: 'SettlementTheaterLime', 城堡: 'SettlementCastleLime', 白宫: 'BooDivision'}, manhattan: {避风港: 'SettlementHavenLime'}, brooklyn: {大桥: 'BrooklynLogoLime'}, westside: {高塔: 'SettlementTowerMapLime'}};
    for (const [region, want] of Object.entries(homes)) {
      const p = await open(`map#region=${region}&layer=settlement`, 1440), got = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.pg-marks button')].map(b => [b.querySelector('.pg-mark-name').textContent, [b.querySelector('img').src.split('/').pop(), b.querySelector('img').naturalWidth]])));
      t(`${region} 聚落的专属图标`, Object.keys(got).length === Object.keys(want).length && Object.entries(want).every(([n, f]) => got[n]?.[0] === `TD2-UI-Progress${f}-Icon.png` && got[n][1] > 0), got);
      t(`${region} 左栏的统称图标`, (await p.locator('.pg-layers button', {hasText: '聚落与行动基地'}).locator('img').getAttribute('src')).endsWith('TD2-UI-ProgressSettlementLime-Icon.png'));
      await close(p, `${region} 聚落`);
    }
  });
  for (const width of [1440, 390]) typed.push(async () => {  // 地标：不并进数字，数字让开它们与副本；可以搜索；白宫用行动基地自己的图标
    const p = await open('map#layer=all', width), marks = places.filter(x => ['safehouse', 'settlement', 'control', 'darkzone', 'centralpark'].includes(x.layer)), dc = marks.filter(x => x.region === 'dc');
    t(`${width} 地标的数量`, marks.length === 97 && dc.length === 65 && marks.every(x => /[\u4e00-\u9fff]|1040/.test(x.name) && x.evidence.length), [marks.length, dc.length]);
    const bad = [];
    for (const step of ['', '.pg-in', '.pg-in', '.pg-in']) {
      if (step) await p.click(step); await p.waitForTimeout(450);
      const s = await state(p), all = s.marks.filter(m => m.icon && OWN.test(m.icon)), near = s.marks.filter(m => m.n > 1).map(m => Math.min(...s.marks.filter(x => x.n === 1 && !/Progress(Comms|Artifacts|Echo|FoundFootage|BlackSite)-Icon/.test(x.icon)).map(x => Math.hypot(x.x - m.x, x.y - m.y))));
      if (all.length !== dc.length || near.some(d => d < 17) || near.filter(d => d < 24).length > near.length * .1) bad.push([step, all.length, near.filter(d => d < 24)]);
    }
    t(`${width} 地标始终单独显示，数字让开`, !bad.length, bad);
    const box = p.locator('.td2-query-search'), hits = async text => { await box.click(); await box.fill(text); await p.waitForTimeout(300); return p.locator('.pg-found .pg-choice').evaluateAll(l => l.map(e => [...e.querySelectorAll('span')].map(s => s.textContent).join('|') + '|' + e.querySelector('img')?.src.split('/').pop())); };
    const found = [await hits('海军山'), await hits('guniang'), await hits('sanyijiaotang'), await hits('白宫'), await hits('1040')];
    t(`${width} 地标可以按名称与拼音搜索`, found[0].some(x => x.startsWith('海军山|控制点 · 华盛顿特区')) && found[2].some(x => x.startsWith('三一教堂|安全藏身处 · 曼哈顿下城')) && found[3].some(x => x.startsWith('白宫|行动基地 · 华盛顿特区') && x.endsWith('BooDivision-Icon.png')) && found[4].some(x => x.startsWith('1040|安全藏身处')), found);
    await hits('sanyijiaotang'); await box.press('Enter'); await p.waitForTimeout(500); const s = await state(p), on = s.marks.filter(m => m.on);
    t(`${width} 选定地标后定位并打开卡片`, s.region === 'manhattan' && s.card?.name === '三一教堂' && /安全藏身处/.test(s.card.text) && /曼哈顿下城 · 巴特里公园/.test(s.card.text) && on.length === 1 && on[0].x > 0 && on[0].y > 0 && on[0].x < s.box.w && on[0].y < s.box.h, [s.region, s.card, on]);
    await close(p, `${width} 地标`);
  });

  jobs.push(async () => {  // 图层：细类单独开关，大类开关整组，可以叠加
    const p = await open('map#layer=all'), counts = await p.evaluate(() => [...document.querySelectorAll('#dc .pg-spot')].reduce((n, e) => ({...n, [e.dataset.layer]: (n[e.dataset.layer] || 0) + 1}), {})), bad = [], all = Object.values(counts).reduce((a, b) => a + b);
    const master = p.locator('.pg-layer-all'), head = name => p.locator('button.pg-layer-name', {hasText: name}), lit = name => head(name).getAttribute('aria-pressed');
    const tick = l => l.evaluate(e => { const s = getComputedStyle(e, '::before'); return [s.backgroundColor, s.borderTopColor, /gradient/.test(s.backgroundImage) ? '半格' : '', s.width, s.left].join('|'); }), ORANGE = 'rgb(255, 106, 19)', CLEAR = 'rgba(0, 0, 0, 0)', full = `${ORANGE}|${ORANGE}||12px|auto`, half = `${CLEAR}|${ORANGE}|半格|12px|auto`, dark = `${CLEAR}|rgb(104, 109, 114)||12px|auto`;
    t('打开时全部图层都在', sum((await state(p)).marks) === all && await master.getAttribute('aria-pressed') === 'true', counts);
    t('没有点位的图层不列出', !await layer(p, '支线任务').isVisible() && await layer(p, '通信').isVisible() && !await p.locator('.pg-layer-group[data-group=events]').isVisible());
    t('全开时“全部”、大类与细类都是实心方块', [await tick(master), await tick(head('收藏品')), await tick(head('副本')), await tick(layer(p, '通信')), await tick(layer(p, '控制点'))].every(x => x === full) && await lit('收藏品') === 'true' && !/全开|全关/.test(await p.locator('.pg-layers').innerText()), await tick(master));
    t('“全部”、大类与细类的方块在同一列', await p.evaluate(() => new Set([...document.querySelectorAll('.pg-layers button')].filter(e => e.offsetHeight).map(e => e.getBoundingClientRect().left + getComputedStyle(e).paddingLeft)).size === 1 && !document.querySelector('.pg-tick')));
    await head('副本').hover(); t('指向时整行提亮', await head('副本').evaluate(e => getComputedStyle(e).backgroundColor === 'rgba(255, 255, 255, 0.08)' && e.offsetWidth >= 190));
    await master.click(); await p.mouse.move(5, 5); const none = await tick(master); t('全关时都是空框', none === dark && await tick(head('副本')) === dark && await tick(layer(p, '通信')) === dark && await lit('副本') === 'false', none); await master.click(); await master.click(); t('全部关闭', sum((await state(p)).marks) === 0 && hash(p) === '#region=dc&layer=none', p.url());
    let on = 0, want = [];
    for (const [id, name] of [['comms', '通信'], ['artifacts', '工艺品'], ['main', '主线任务'], ['stronghold', '据点']]) {
      await layer(p, name).click(); on += counts[id]; want.push(id); const s = await state(p);
      if (sum(s.marks) !== on || s.total !== on || !hash(p).endsWith('&layer=' + want.join(',')) || await layer(p, name).getAttribute('aria-pressed') !== 'true') bad.push([id, sum(s.marks), on, p.url()]);
    }
    t('图层逐个叠加并写进地址', !bad.length, bad);
    t('大类只开了一部分', await lit('收藏品') === 'mixed' && await lit('副本') === 'mixed' && await master.getAttribute('aria-pressed') === 'mixed' && await tick(master) === half && await tick(head('收藏品')) === half && await tick(layer(p, '通信')) === full && await tick(layer(p, 'ECHO')) === dark, await tick(master));
    await head('副本').click(); on += counts.descent + counts.classified; t('点大类打开整组', sum((await state(p)).marks) === on && await lit('副本') === 'true' && /layer=comms,artifacts,main,side,classified,stronghold,expedition,incursion,descent$/.test(hash(p)), p.url());
    await head('副本').click(); t('再点关闭整组', sum((await state(p)).marks) === counts.comms + counts.artifacts && await lit('副本') === 'false');
    await layer(p, '通信').click(); await p.click('.sd-rail a[href="#manhattan"]'); await p.waitForTimeout(150);
    let s = await state(p); t('换到没有这一类的区域时全部显示', s.total === sum(s.marks) && s.total > 100 && hash(p) === '#region=manhattan&layer=artifacts', [s.total, p.url()]);
    await p.click('.sd-rail a[href="#dc"]'); await p.waitForTimeout(150); s = await state(p); t('离开后恢复原来的选择', s.total === counts.artifacts && hash(p) === '#region=dc&layer=artifacts', [s.total, p.url()]); await p.click('.sd-rail a[href="#manhattan"]'); await p.waitForTimeout(150);
    await master.click(); await layer(p, 'ECHO').click(); await p.click('.sd-rail a[href="#westside"]'); await p.waitForTimeout(150);
    s = await state(p); t('换到有这一类的区域时保留图层', s.total === 6 && hash(p) === '#region=westside&layer=echos', [s.total, p.url()]);
    await p.reload(); await p.waitForTimeout(700); s = await state(p); t('重新载入后保持原样', s.region === 'westside' && s.total === 6, [s.region, s.total]);
    await close(p, '图层');
  });

  for (const width of [1440, 390]) jobs.push(async () => {  // 直接打开：收藏品关闭，副本、地标与进行中的活动打开；只有收藏品的区域照样有内容
    const p = await open('map', width, {at: START + 60}), group = name => p.locator('button.pg-layer-name', {hasText: name}).getAttribute('aria-pressed'), sets = s => Object.values(s.layers).filter(x => x.on && /^(通信|战场数据|寻获的视频|工艺品|ECHO)/.test(x.name)).length, go = async id => { await p.evaluate(id => document.querySelector(`.sd-rail a[href="#${id}"]`).click(), id); await p.waitForTimeout(200); return state(p); };
    let s = await state(p); t(`${width} 直接打开时没有收藏品`, s.total === 97 && s.marks.length === 97 && s.marks.every(m => m.n === 1) && !sets(s) && await group('收藏品') === 'false' && await group('副本') === 'true' && await group('地标') === 'true' && !hash(p), [s.total, s.marks.length, sets(s), p.url()]);
    s = await go('manhattan'); t(`${width} 进行中的活动与悬赏打开`, s.total === 41 && hash(p) === '#region=manhattan', [s.total, p.url()]);
    for (const id of ['airport', 'foundry']) { s = await go(id); t(`${width} ${id} 只有收藏品，照样显示`, s.total > 0 && s.total === sum(s.marks) && sets(s) > 0 && hash(p) === '#region=' + id, [s.total, p.url()]); }
    await p.reload(); await p.waitForTimeout(700); s = await state(p); t(`${width} 重新载入后仍有内容`, s.region === 'foundry' && s.total > 0, s.total);
    s = await go('dc'); t(`${width} 回到别的区域时收藏品仍关闭`, s.total === 97 && !sets(s), s.total);
    if (width === 1440) { await p.locator('button.pg-layer-name', {hasText: '收藏品'}).click(); s = await state(p); t('点“收藏品”全部打开', s.total === 363 && hash(p) === '#region=dc&layer=all', [s.total, p.url()]); await p.locator('button.pg-layer-name', {hasText: '收藏品'}).click(); t('再点回到默认', (await state(p)).total === 97 && hash(p) === '#region=dc', p.url()); }
    else {  // 窄屏的卡片可以把底图推上去，不露出卡片上方的空白，关闭后贴回边缘
      const bad = [];
      for (const area of ['dc', 'brooklyn', 'manhattan']) {
        const low = await p.evaluate(id => [...document.querySelectorAll(`#${id} .pg-spot`)].sort((a, b) => b.dataset.y - a.dataset.y)[0].id.slice(6), area);
        await p.goto('about:blank'); await p.goto(url('map') + '#id=' + low); await p.waitForTimeout(600); const a = await state(p), on = a.marks.find(m => m.on); await p.click('.pg-spot-card .pg-close'); await p.waitForTimeout(300); const b = await state(p);
        if (!a.card || on.y > a.card.top || a.image.h > a.card.top && a.image.top + a.image.h < a.card.top - 1 || (b.image.h > b.box.h ? b.image.top > .6 || b.image.top + b.image.h < b.box.h - .6 : Math.abs(b.image.top - (b.box.h - b.image.h) / 2) > 1)) bad.push([area, on, a.card, a.image, b.image]);
      }
      t('390 卡片关闭后底图贴住边缘', !bad.length, bad);
    }
    await close(p, `${width} 直接打开`);
  });

  jobs.push(async () => {  // 每个区域只列有点位的图层
    const p = await open('map'), bad = [];
    for (const area of Object.keys(atlas)) {
      await p.goto('about:blank'); await p.goto(url('map') + '#region=' + area + '&layer=all'); await p.waitForTimeout(250);
      const r = await p.evaluate(id => { const n = {}, live = e => e.offsetHeight > 0; document.querySelectorAll(`[id="${id}"] .pg-spot`).forEach(e => n[e.dataset.layer] = (n[e.dataset.layer] || 0) + 1);
        const rows = [...document.querySelectorAll('.pg-layer-group .pg-layer')].filter(live).map(e => Number(e.querySelector('.pg-count').textContent)), heads = [...document.querySelectorAll('.pg-layer-group')].filter(live).map(g => [...g.querySelectorAll('.pg-layer')].filter(live).length),
          twice = [...document.querySelectorAll('.pg-layer-group')].filter(live).some(g => { const many = [...g.querySelectorAll('.pg-layer')].filter(live).length > 1, names = [...g.querySelectorAll('.pg-layer-name')].filter(live); return names.length !== 1 || names[0].matches('button') !== many; }) || live(document.querySelector('.pg-layer-all')) !== rows.length > 1;
        return {want: Object.values(n).sort().join(), rows: rows.slice().sort().join(), heads, twice, none: rows.some(x => !x), off: document.querySelectorAll('.pg-layers button:disabled').length}; }, area);
      if (r.want !== r.rows || r.twice || r.none || r.off || !r.heads.length || r.heads.some(x => !x)) bad.push([area, r]);
    }
    t('每个区域只列有点位的图层，只有一个细类时不重复开关', !bad.length && Object.keys(atlas).length === 16, bad);
    await close(p, '各区域的图层');
  });

  jobs.push(async () => {  // 单个点位是裸图标，配色取自游戏的地图标记；只有数字是圆形
    const p = await open('map#region=manhattan&layer=all'), look = () => p.evaluate(() => [...document.querySelectorAll('.pg-marks button')].map(e => { const s = getComputedStyle(e), i = e.querySelector('img'); return {many: e.matches('.pg-many'), fixed: e.hasAttribute('data-small'), on: e.hasAttribute('data-on'), round: s.borderRadius, border: s.borderTopWidth, back: s.backgroundColor, hit: e.offsetWidth, icon: i && i.src.split('/').pop(), size: i && i.offsetWidth, shade: i && getComputedStyle(i).filter}; }));
    for (let i = 0; i < 3; i++) { await p.click('.pg-in'); await p.waitForTimeout(60); }
    const all = await look(), one = all.filter(x => !x.many && !x.fixed), still = all.filter(x => x.fixed), many = all.filter(x => x.many);
    t('单个点位没有底框', one.length > 10 && one.every(x => x.border === '0px' && x.back === 'rgba(0, 0, 0, 0)' && x.round === '0px' && x.size === 30 && x.hit === 34 && /^drop-shadow\(rgb\(0, 0, 0\)/.test(x.shade)), one.slice(0, 2));
    t('地标的图标小一号，同样没有底框', still.length === 13 && still.every(x => x.border === '0px' && x.back === 'rgba(0, 0, 0, 0)' && x.size === (/Settlement|BooDivision|BrooklynLogo/.test(x.icon) ? 28 : 22) && x.hit === 34), still.slice(0, 2));
    t('数字是圆形', many.length > 3 && many.every(x => x.border === '1px' && x.round === '50%' && x.back !== 'rgba(0, 0, 0, 0)'), many.slice(0, 2));
    const paint = await p.evaluate(async () => { const out = {}; for (const e of document.querySelectorAll('.pg-layer-group .pg-layer')) { const i = new Image(); i.src = e.querySelector('img').src; await i.decode(); const c = Object.assign(document.createElement('canvas'), {width: i.naturalWidth, height: i.naturalHeight}), x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; const seen = {}; for (let n = 0; n < d.length; n += 4) if (d[n + 3] > 200) { const k = d.slice(n, n + 3).join(); seen[k] = (seen[k] || 0) + 1; } const top = Object.entries(seen).sort((a, b) => b[1] - a[1])[0][0]; (out[e.closest('.pg-layer-group').dataset.group === 'collectibles' ? '收藏品' : e.closest('.pg-layer-group').dataset.group === 'bounties' ? '悬赏' : e.textContent.replace(/\d+$/, '').trim()] ??= []).push(top); } return out; });
    const near = (list, r, g, b) => list.every(x => { const c = x.split(','); return Math.abs(c[0] - r) + Math.abs(c[1] - g) + Math.abs(c[2] - b) < 6; });
    for (const [name, ...rgb] of [['收藏品', 255, 255, 255], ['主线任务', 116, 255, 239], ['支线任务', 116, 255, 239], ['据点', 116, 255, 239], ['入侵', 116, 255, 239], ['远征', 255, 255, 255], ['逃出生天', 179, 215, 112], ['悬赏', 255, 106, 19], ['极光', 255, 128, 0], ['安全藏身处', 255, 106, 19], ['聚落与行动基地', 181, 248, 85], ['控制点', 240, 64, 64], ['机密任务', 95, 102, 255], ['暗区入口', 177, 121, 241], ['中央公园入口', 255, 106, 19]]) t(`${name}用游戏地图标记的颜色`, paint[name]?.length && near(paint[name], ...rgb), [paint[name], rgb]);
    t('悬赏用准星图标', await p.locator('.pg-layer-group[data-group=bounties] img').getAttribute('src').then(x => /ContractHvtMapDivision/.test(x)));
    // 底图：建筑与道路分得开，白、青蓝、橙色图标对建筑都有足够的反差
    const tone = await p.evaluate(async () => { const i = document.querySelector('.pg-plane img'); await i.decode(); const c = Object.assign(document.createElement('canvas'), {width: i.naturalWidth, height: i.naturalHeight}), x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, l = [];
      const f = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, lum = (r, g, b) => .2126 * f(r) + .7152 * f(g) + .0722 * f(b); for (let n = 0; n < d.length; n += 84) l.push(lum(d[n], d[n + 1], d[n + 2])); l.sort((a, b) => a - b); const roof = l[Math.floor(l.length * .995)], street = lum(20, 23, 26), r = (a, b) => (a + .05) / (b + .05);
      return {white: r(1, roof), cyan: r(lum(116, 255, 239), roof), orange: r(lum(255, 106, 19), roof), roof: r(roof, street)}; });
    t('图标对最亮的屋顶仍有足够反差', tone.white > 9 && tone.cyan > 8 && tone.orange > 3 && tone.roof > 1.4, tone);
    const s = await state(p), m = s.marks.find(x => x.n === 1 && !OWN.test(x.icon) && x.x > 60 && x.x < s.box.w - 120 && x.y > 60 && x.y < s.box.h - 60); await press(p, m); const on = (await look()).filter(x => x.on);
    t('选中的点位放大并有橙色光晕', on.length === 1 && on[0].size === 36 && /rgb\(255, 106, 19\)/.test(on[0].shade) && on[0].back === 'rgba(0, 0, 0, 0)', on);
    await p.click('.sd-rail a[href="#dc"]'); await p.waitForTimeout(150);
    const zones = await p.evaluate(() => [...document.querySelectorAll('.pg-plane polygon')].map((e, i) => [document.querySelectorAll('.pg-names > span')[i].textContent, getComputedStyle(e).fill])); t('只有暗区带底色', zones.length > 10 && zones.every(([n, f]) => /暗区/.test(n) === (f !== 'none')) && zones.filter(([, f]) => f !== 'none').length === 3, zones);
    await close(p, '点位的样子');
  });

  for (const width of [1440, 390]) typed.push(async () => {  // 搜索：名称、拼音、行政区与区域
    const p = await open('map', width), box = p.locator('#td2-page-actions > .td2-query-search'), menu = p.locator('.pg-found');
    const type = async text => { await box.click(); await box.fill(text); await p.waitForTimeout(300); return menu.locator('.pg-choice').evaluateAll(l => l.map(e => e.querySelector('.pg-choice-name').textContent + '|' + e.querySelector('.pg-choice-kind').textContent)); };
    if (width === 390) await p.locator('#td2-page-actions').evaluate(bar => bar.insertAdjacentHTML('beforeend', '<a href="#">编辑源码</a>'));
    const where = await p.evaluate(() => {
      const bar = document.querySelector('#td2-page-actions'), bounds = bar.getBoundingClientRect();
      const a = bar.querySelector('.td2-query-search').getBoundingClientRect();
      const b = [...bar.querySelectorAll('button')].find(x => x.textContent === '复制链接').getBoundingClientRect();
      return {left: b.left - bounds.left, right: bounds.right - a.right, gap: a.left - b.right,
        row: a.top - b.top, next: a.top - b.bottom, width: a.width, over: document.documentElement.scrollWidth - innerWidth,
        extra: document.querySelectorAll('.pg-atlas .td2-query-search').length};
    });
    t(`${width} 复制链接在左，搜索框在右`, Math.abs(where.left) < 1 && Math.abs(where.right) < 1 &&
      (width === 390 ? where.next >= 8 : where.row === 0 && where.gap >= 8 && where.width === 288) &&
      where.over <= 0 && !where.extra && !await menu.isVisible(), where);
    t(`${width} 地点提示支持拼音和首字母`, await box.getAttribute('placeholder') === '地点名称 · 拼音或首字母');
    const initials = await type('cxzt');
    t(`${width} 按首字母搜索地点`, initials.includes('潮汐之潭|据点 · 华盛顿特区'), initials.slice(0, 5));
    let hits = await type('潮汐'); t(`${width} 按名称搜索`, hits.includes('潮汐之潭|据点 · 华盛顿特区'), hits.slice(0, 5));
    const shape = await p.evaluate(() => { const menu = document.querySelector('.pg-found'), m = menu.getBoundingClientRect(), a = document.querySelector('.td2-query-search').getBoundingClientRect(), i = m.left + m.width / 2, e = document.elementFromPoint(i, m.top + 20); return [m.top - a.bottom, m.left - a.left, Math.abs(m.right - a.right) < 1 && m.right <= innerWidth && m.left >= 0 && menu.scrollWidth <= menu.clientWidth, !!e.closest('.pg-found')]; }); t(`${width} 结果盖在页面上`, shape[0] >= 0 && shape[0] < 8 && Math.abs(shape[1]) < 1 && shape[2] && shape[3], shape);
    await menu.locator('.pg-choice', {hasText: '据点'}).first().click(); await p.waitForTimeout(300); let s = await state(p), on = s.marks.filter(m => m.on);
    t(`${width} 选定后定位并打开卡片`, s.card?.name.startsWith('潮汐之潭') && on.length === 1 && on[0].x > 0 && on[0].x < s.box.w && on[0].y > 0 && on[0].y < s.box.h && !await menu.isVisible() && hash(p).includes(place('stronghold', '潮汐之潭').uid), [s.card, on, p.url()]);
    t(`${width} 卡片的名称照常显示`, await p.locator('.pg-spot-card h4').isVisible());
    hits = await type('huaerjie'); t(`${width} 按拼音搜索别的区域`, hits.some(h => h.startsWith('华尔街|主线任务')), hits.slice(0, 5)); await box.press('Enter'); await p.waitForTimeout(300); s = await state(p);
    t(`${width} 回车打开第一项，并换到它的区域`, s.region === 'manhattan' && (s.card?.name.startsWith(hits[0].split('|')[0]) || /^(行政区|区域)/.test(hits[0].split('|')[1])), [s.region, s.card?.name, hits[0]]);
    hits = await type('白宫'); t(`${width} 行政区排在前面`, hits[0] === '白宫|行政区 · 华盛顿特区', hits.slice(0, 3)); await box.press('ArrowDown'); await box.press('ArrowUp'); await box.press('Enter'); await p.waitForTimeout(300); s = await state(p);
    const aim = await p.evaluate(() => { const m = document.querySelector('.pg-map').getBoundingClientRect(), list = document.querySelectorAll('.pg-plane polygon[data-aim]'), r = list[0]?.getBoundingClientRect(), n = document.querySelector('.pg-names > [data-aim]'); return {n: list.length, in: r && r.left >= m.left && r.right <= m.right && r.top >= m.top - 1 && r.bottom <= m.bottom + 1, big: r && Math.max(r.width / m.width, r.height / m.height), name: n?.textContent, seen: n && n.style.visibility !== 'hidden', line: list[0] && getComputedStyle(list[0]).stroke}; });
    t(`${width} 行政区占满画面并描出轮廓`, s.region === 'dc' && !s.card && aim.n === 1 && aim.in && aim.big > .6 && aim.name === '白宫' && aim.seen && aim.line === 'rgb(255, 106, 19)', [s.region, aim]);
    hits = await type('布鲁克林'); await box.press('Enter'); await p.waitForTimeout(300); s = await state(p); t(`${width} 搜索区域`, hits[0].startsWith('布鲁克林|区域') && s.region === 'brooklyn' && !await p.locator('[data-aim]').count(), [hits[0], s.region]);
    await p.goBack(); await p.waitForTimeout(300); t(`${width} 返回上一个区域`, (await state(p)).region === 'dc', p.url());
    await type('没有这个地方'); t(`${width} 没有结果时说明`, await menu.innerText() === '没有符合条件的地点。', await menu.innerText()); await box.press('Escape'); t(`${width} Esc 收起结果`, !await menu.isVisible());
    await p.goto('about:blank'); await p.goto(url('map') + '#region=dc&layer=main'); await p.waitForTimeout(500); await type('潮汐之潭'); await menu.locator('.pg-choice', {hasText: '据点'}).first().click(); await p.waitForTimeout(300); s = await state(p); t(`${width} 图层关着时一并打开`, s.card?.name.startsWith('潮汐之潭') && /layer=main,stronghold&/.test(hash(p)), p.url());
    const role = await box.evaluate(e => [e.getAttribute('role'), e.getAttribute('aria-expanded'), e.getAttribute('aria-controls'), e.getAttribute('aria-label')].join()); t(`${width} 搜索框的读屏信息`, role === 'combobox,false,pg-found,搜索地点', role);
    await close(p, `${width} 搜索`);
  });
  jobs.push(async () => {  // 限时活动结束后不出现在搜索结果里
    const p = await open('map', 1440, {at: FINISH + 60}), find = async () => { await p.locator('.td2-query-search').fill(''); await p.locator('.td2-query-search').fill('冷链货物'); await p.waitForTimeout(200); return p.locator('.pg-found .pg-choice').count(); };
    const before = await find(); await p.goto('about:blank'); await p.goto(url('map') + '#region=manhattan&past=1'); await p.waitForTimeout(500); const after = await find();
    t('已经结束的活动不在搜索结果里', before === 0 && after === 1, [before, after]);
    await close(p, '搜索已结束的');
  });

  jobs.push(async () => {  // 地图的入口：首页、顶部导航、资料总表与极光页；收藏品的类别里没有
    const p = await open('index'), home = await p.evaluate(() => { const a = [...document.querySelectorAll('.td2-home a')].find(a => a.textContent === '地图'), i = a?.closest('.td2-home-tile, .td2-home-label')?.parentNode.querySelector('img') || [...document.querySelectorAll('.td2-home img')].find(i => /UI-Map-Icon/.test(i.src)); return {to: a?.getAttribute('href'), icon: i?.src.split('/').pop(), ready: !!i?.naturalWidth, globe: [...document.images].some(i => /WorldBracket/.test(i.src))}; });
    t('首页的地图入口', home.to === 'map.html' && home.icon === 'TD2-UI-Map-Icon.png' && home.ready && !home.globe, home);
    const text = name => fs.readFileSync(path.join(__dirname, '../wiki/pages', name), 'utf8'), menu = text('system/Subnav.wiki').split('{{下拉菜单')[1];
    t('顶部导航的地图入口', /\|按钮文字5=地图\r?\n\|页面名称5=地图\r?\n/.test(menu) &&
      (menu.match(/页面名称\d+=/g) || []).length === 7 && (menu.match(/按钮文字\d+=/g) || []).length === 7 &&
      !/按钮文字8=/.test(menu) && text('site/hub-reference.wiki').includes('{{TD2页面地址|map}}|地图]]'), menu);
    await p.goto(url('event-y8s4-polar-light')); await p.waitForTimeout(400); const link = p.locator('.td2-st-where a'), to = decodeURIComponent(await link.getAttribute('href'));
    await link.click(); await p.waitForURL(/map\.html#/); await p.waitForTimeout(600); const s = await state(p), on = Object.values(s.layers).filter(x => x.on && !x.hidden).map(x => x.name.split('\n')[0]);
    t('极光页的地图入口', to === 'map.html#layer=events,bounties' && s.region === 'manhattan' && s.total === 23 && on.join() === '极光,极光', [to, s.region, s.total, on]);
    const shown = s.marks.map(m => m.name);
    t('独立显示 20 台极寒发生器和 3 个悬赏', s.marks.length === 23 && s.marks.every(m => m.n === 1) &&
      shown.filter(n => n === '极寒发生器').length === 20 &&
      ['诡异火光', '冷链货物', '冰冷现金'].every(name => shown.includes(name)), shown);
    await close(p, '入口');
  });

  jobs.push(async () => {  // 深链
    const p = await open('map'), go = async text => { await p.goto('about:blank'); await p.goto(url('map') + text); await p.waitForTimeout(500); return state(p); }, on = s => Object.values(s.layers).filter(x => x.on && !x.hidden).map(x => x.name.split('\n')[0]);
    const tidal = place('stronghold', '潮汐之潭'), wall = place('main', '华尔街');
    let s = await go('#region=manhattan&layer=echos'); t('深链：区域与图层', s.region === 'manhattan' && on(s).join() === 'ECHO' && s.total === 9 && !s.card, [s.region, on(s), s.total]);
    await layer(p, '主线任务').click(); s = await state(p); t('深链打开后可以再叠加', on(s).join() === 'ECHO,主线任务' && s.total === 14 && hash(p) === '#region=manhattan&layer=echos,main', [on(s), s.total, p.url()]);
    s = await go('#layer=expedition'); t('深链：只写图层时到所在的区域', s.region === 'kenly' && on(s).join() === '远征' && s.total === 3, [s.region, on(s), s.total]);
    s = await go('#region=dc&layer=stronghold&id=' + tidal.uid); t('深链：打开指定的点位', s.card?.name.startsWith('潮汐之潭') && s.marks.filter(m => m.on).length === 1 && on(s).join() === '据点', [s.card, on(s)]);
    s = await go('#id=' + wall.uid); t('深链：只写点位', s.region === 'manhattan' && s.card?.name.startsWith('华尔街'), [s.region, s.card]);
    const comm = await p.evaluate(() => document.querySelector('#dc .pg-spot[data-layer=comms]').id.slice(6)); s = await go('#id=' + comm); t('深链：只写收藏品时打开它的图层', s.region === 'dc' && !!s.card && on(s).includes('通信') && !on(s).includes('工艺品') && on(s).includes('主线任务'), [s.region, on(s)]);
    s = await go('#layer=all'); t('深链：全部图层', s.region === 'dc' && s.total === 363 && hash(p) === '#region=dc&layer=all', [s.total, p.url()]);
    s = await go('#region=dc&layer=comms&id=' + wall.uid); t('深链：点位所在的区域与图层优先', s.region === 'manhattan' && s.card?.name.startsWith('华尔街') && on(s).join().includes('主线任务'), [s.region, on(s)]);
    s = await go('#brooklyn'); t('旧写法：区域', s.region === 'brooklyn' && !s.card);
    s = await go('#point-' + tidal.uid); t('旧写法：点位', s.region === 'dc' && s.card?.name.startsWith('潮汐之潭'));
    s = await go('#region.3Dmanhattan.26layer.3Dechos.2Cmain'); t('旧式锚点编码', s.region === 'manhattan' && s.total === 14, [s.region, s.total]);
    s = await go('#region%3Dmanhattan%26layer%3Dechos%2Cmain'); t('百分号编码，改写成同一种格式', s.region === 'manhattan' && s.total === 14 && hash(p) === '#region=manhattan&layer=echos,main', [s.region, s.total, p.url()]);
    s = await go('#region=dc&layer=missions'); t('深链：大类', on(s).join() === '主线任务,机密任务,据点,逃出生天' && s.total === 32, [on(s), s.total]);
    s = await go('#region=nowhere&layer=nothing&id=0'); t('写错时显示默认画面', s.region === 'dc' && s.total === sum(s.marks) && s.total === 97 && hash(p) === '#region=dc', [s.region, s.total]);
    await p.evaluate(() => { location.hash = '#region=westside&layer=main'; }); await p.waitForTimeout(200); s = await state(p); t('在页面里改地址', s.region === 'westside' && on(s).join() === '主线任务' && s.total === 4, [s.region, on(s), s.total]);
    t('地址不带查询参数', !new URL(p.url()).search && !(await p.evaluate(() => [...document.querySelectorAll('.pg-atlas a[href]')].filter(a => a.search).length)));
    await p.evaluate(() => { window.copied = ''; Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => { window.copied = text; }}, configurable: true}); });
    await p.getByRole('button', {name: '复制链接'}).click(); await p.waitForTimeout(150); t('复制链接带上当前的画面', (await p.evaluate(() => window.copied)).endsWith('#region=westside&layer=main'), await p.evaluate(() => window.copied));
    await close(p, '深链');
  });

  // 限时图层：开始之前与结束之后都不出现，边界精确到秒
  for (const [name, at, seen, past] of [['开始前一小时', START - 3600, false, false], ['进行中', START + 60, true, false], ['结束之后', FINISH + 60, false, true]]) jobs.push(async () => {
    const p = await open('map#region=manhattan&layer=all', 1440, {at}), limited = places.filter(x => LIMITED.includes(x.layer)).length, s = await state(p), all = await p.locator('#manhattan .pg-spot').count(), rows = p.locator('.pg-layer', {hasText: '极光'});
    t(`${name}：极光的图层与点位`, await rows.filter({visible: true}).count() === (seen ? 2 : 0) && s.total === all - (seen ? 0 : limited) && sum(s.marks) === s.total, [s.total, all, limited]);
    t(`${name}：大类一起隐去`, await p.locator('.pg-layer-group[data-group=events]').isVisible() === seen);
    t(`${name}：“显示已结束的活动”`, await p.locator('.pg-bygone').isVisible() === past);
    if (past) {
      await p.click('.pg-bygone'); let s = await state(p); t('打开后显示已结束的', s.total === all && await p.locator('.pg-layer[data-ended]').count() === 2 && /&past=1$/.test(hash(p)) && await rows.filter({visible: true}).count() === 2, [s.total, all, p.url()]);
      await p.click('.pg-bygone'); s = await state(p); t('再点隐去', s.total === all - limited && !/past/.test(hash(p)), [s.total, p.url()]);
    }
    const bounty = place('polar-light-bounties', '冷链货物'); await p.goto('about:blank'); await p.goto(url('map') + '#layer=polar-light-bounties&id=' + bounty.uid); await p.waitForTimeout(500); const c = await state(p);
    if (at < START) t('没有开始的活动不透露', !c.card && c.region === 'dc' && !c.marks.some(m => /ContractHvtMap/.test(m.icon)), [c.card, c.region]);
    else t(`${name}：链接到悬赏仍能打开`, c.card?.name.startsWith('冷链货物') && /12月17日 – 1月7日/.test(c.card.text) && /已结束/.test(c.card.text) === past && /event-y8s4-polar-light/.test(c.card.href), c.card);
    await close(p, name);
  });
  jobs.push(async () => {  // 页面开着时到了时间
    const p = await open('map#region=manhattan&layer=polar-light', 1440, {at: FINISH - 3}), first = await state(p); await p.waitForTimeout(4200); const s = await state(p);
    t('到结束时间自动隐去', first.total === 20 && s.total === 0 && !await p.locator('.pg-layer', {hasText: '极光'}).filter({visible: true}).count(), [first.total, s.total]);
    await close(p, '到期');
    const q = await open('map#region=manhattan', 1440, {at: START - 3}), before = await state(q); await q.waitForTimeout(4200); const after = await state(q);
    t('到开始时间自动出现', after.total - before.total === 23 && sum(after.marks) === after.total, [before.total, after.total]);
    await close(q, '开始');
  });

  // 键盘焦点只属于前台的一页，这几项各用一个浏览器
  const alone = job => jobs.push(async () => { const own = await launch(); try { await job(own); } finally { await own.close(); } });
  alone(async from => {  // 缩放与平移
    const p = await open('map', 1440, {from}), size = async () => (await state(p)).image.w; await p.click('.pg-fit').catch(() => {}); await p.keyboard.press('Tab');
    await p.evaluate(() => { const b = document.querySelector('.pg-fit'); if (!b.disabled) b.click(); }); const first = await size();
    await p.click('.pg-in'); t('放大按钮', Math.abs(await size() / first - 2) < .02, [first, await size()]);
    await p.click('.pg-out'); t('缩小按钮', Math.abs(await size() / first - 1) < .02);
    for (let i = 0; i < 6; i++) if (await p.locator('.pg-in').isEnabled()) await p.click('.pg-in');
    const top = await state(p); t('放到最大后按钮停用', await p.locator('.pg-in').isDisabled() && top.image.w / top.wide >= 1.79, top.image);
    await p.click('.pg-fit'); const all = await state(p);
    t('显示全图', all.image.w <= all.box.w + 1 && all.image.h <= all.box.h + 1 && (Math.abs(all.image.w - all.box.w) < 2 || Math.abs(all.image.h - all.box.h) < 2) && await p.locator('.pg-fit').isDisabled() && await p.locator('.pg-out').isDisabled(), all.image);
    await p.evaluate(() => scrollTo(0, 60)); await p.waitForTimeout(400); const start = await p.evaluate(() => scrollY);
    const [x, y] = await middle(p); await p.mouse.move(x - 200, y - 100);
    const point = async () => { const s = await state(p); return [(s.box.w / 2 - 200 - s.image.left) / s.image.w, (s.box.h / 2 - 100 - s.image.top) / s.image.h]; }, before = await point();
    await p.mouse.wheel(0, -320); await p.waitForTimeout(100); await p.mouse.wheel(0, -320); await p.waitForTimeout(150); const after = await point();
    t('滚轮放大，指针下的地点不动', await size() > all.image.w * 3 && Math.hypot(before[0] - after[0], before[1] - after[1]) < .004, [before, after]);
    t('滚轮放大时页面不滚动', await p.evaluate(() => scrollY) === start);
    const a = await state(p); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y + 40, {steps: 4}); await p.mouse.up(); const b = await state(p);
    t('拖动平移', Math.abs(b.image.left - a.image.left - 60) < 2 && Math.abs(b.image.top - a.image.top - 40) < 2 && !b.card, [a.image, b.image]);
    const one = b.marks.find(m => m.n === 1 && m.x > 150 && m.y > 150 && m.x < b.box.w - 150 && m.y < b.box.h - 150), box = await p.locator('.pg-map').boundingBox();
    await p.mouse.move(box.x + one.x, box.y + one.y); await p.mouse.down(); await p.mouse.move(box.x + one.x - 50, box.y + one.y - 30, {steps: 4}); await p.mouse.up();
    t('从点位上开始拖动不打开卡片', !(await state(p)).card);
    await p.locator('.pg-map').focus(); const c = await state(p); await p.keyboard.press('ArrowRight'); const d = await state(p); t('方向键平移', c.image.left - d.image.left > 60, [c.image.left, d.image.left]);
    await p.keyboard.press('0'); t('按 0 显示全图', Math.abs(await size() - all.image.w) < 1); await p.keyboard.press('+'); t('按加号放大', Math.abs(await size() / all.image.w - 2) < .02);
    await p.keyboard.press('0'); await p.mouse.move(x, y); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); await p.mouse.wheel(0, 300); await p.waitForTimeout(400);
    t('缩到最小后继续滚轮，页面与底图都不移动', await p.evaluate(() => scrollY) === 0 && Math.abs(await size() - all.image.w) < 1);
    const inertia = await p.evaluate(() => {
      const map = document.querySelector('.pg-map');
      const wheel = ctrlKey => map.dispatchEvent(new WheelEvent('wheel', {deltaY: 100, cancelable: true, ctrlKey}));
      const captured = !wheel(false);
      dispatchEvent(new Event('scroll'));
      return [captured, wheel(false), !wheel(true)];
    });
    t('仅页面滚动的惯性期间放行普通滚轮，Ctrl 缩放仍被接管', inertia.every(Boolean), inertia);
    await close(p, '缩放');
  });

  jobs.push(async () => {  // 拖动：从空地、数字、图标开始，拖到画面外松手，都不选中文字；全图时锁定居中，放大后平移，任何时候都不露出底图以外
    const p = await open('map#layer=all', 1440), box = await p.locator('.pg-map').boundingBox(), bad = [];
    const spot = many => p.evaluate(many => { const m = document.querySelector('.pg-map').getBoundingClientRect(), e = [...document.querySelectorAll(many ? '.pg-marks .pg-many' : '.pg-marks button:not(.pg-many)')].map(e => e.getBoundingClientRect()).find(r => r.left > m.left + 200 && r.top > m.top + 150 && r.right < m.right - 200 && r.bottom < m.bottom - 150); return [e.left + e.width / 2, e.top + e.height / 2]; }, many);
    for (const zoomed of [false, true]) {
      if (zoomed) { await p.click('.pg-in'); await p.waitForTimeout(500); }
      const blank = await p.evaluate(() => {
        const map = document.querySelector('.pg-map'), b = map.getBoundingClientRect();
        for (let y = Math.min(b.bottom, innerHeight) - 50; y > b.top + 100; y -= 20) {
          const x = b.left + b.width * .3;
          if (document.elementFromPoint(x, y) === map) return [x, y];
        }
        throw Error('当前视口找不到可拖动的地图空地');
      });
      for (const [name, from, dx, dy, steps] of [['空地', blank, 70, -40, 6], ['数字', null, -60, 30, 6], ['图标', null, 60, -30, 6], ['拖到左栏', [box.x + 150, box.y + 500], -350, -40, 6], ['一步拖到顶栏', [box.x + 300, box.y + 200], 0, -350, 1]]) {
        await p.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.pg-layers')); getSelection().removeAllRanges(); getSelection().addRange(r); });
        const [x, y] = from || await spot(name === '数字'), a = await state(p); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, {steps}); await p.mouse.up();
        const b = await state(p); await p.mouse.move(x, y, {steps: 3}); const c = await state(p);
        const got = await p.evaluate(() => [getSelection().toString().length, document.querySelector('.pg-map').hasAttribute('data-drag'), document.activeElement.className]), move = Math.hypot(b.image.left - a.image.left, b.image.top - a.image.top);
        if ((zoomed ? move < 40 : move > .5) || got[0] || got[1] || got[2] !== 'pg-map' || b.card || Math.hypot(c.image.left - b.image.left, c.image.top - b.image.top) > .5 || Math.abs(b.image.w - a.image.w) > .5) bad.push([zoomed, name, move, got, !!b.card]);
        await p.keyboard.press('0'); await p.waitForTimeout(450); if (zoomed) { await p.click('.pg-in'); await p.waitForTimeout(450); }
      }
    }
    t('拖动不选中文字，画面外松手即结束；全图时锁定，放大后平移', !bad.length, bad);
    await p.keyboard.press('0'); await p.waitForTimeout(450); const cursor = () => p.evaluate(() => getComputedStyle(document.querySelector('.pg-map')).cursor), still = await cursor(), loose = [];
    // 每个方向：底图不小于画面时两边都贴住或超出，小于画面时居中
    const tight = async name => { const {image: i, box: b} = await state(p); for (const [at, size, room] of [[i.left, i.w, b.w], [i.top, i.h, b.h]]) if (size > room + 1 ? at > .6 || at + size < room - .6 : Math.abs(at - (room - size) / 2) > 1) loose.push([name, at, size, room]); };
    const pull = async (dx, dy) => { const x = box.x + box.width / 2, y = box.y + box.height / 2; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, {steps: 4}); await tight('拖着'); await p.mouse.up(); };
    for (const area of ['dc', 'manhattan', 'kenly']) {
      await p.evaluate(id => document.querySelector(`.sd-rail a[href="#${id}"]`).click(), area); await p.waitForTimeout(200); await p.keyboard.press('0'); await p.waitForTimeout(450); await tight(area + ' 全图');
      for (const notches of [1, 2, 3]) {  // 稍微放大时一个方向仍小于画面
        await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); for (let i = 0; i < notches; i++) { await p.mouse.wheel(0, -120); await p.waitForTimeout(60); }
        for (const [dx, dy] of [[420, 330], [420, 330], [-420, -330], [-420, -330], [-420, -330]]) await pull(dx, dy); await tight(area + ' 放大' + notches);
      }
      for (let i = 0; i < 9; i++) { await p.mouse.wheel(0, 120); await p.waitForTimeout(40); await tight(area + ' 从角落缩小'); }
    }
    t('拖动与缩放都不露出底图以外', !loose.length && still === 'default', [still, loose.length, loose.slice(0, 4)]);
    await p.evaluate(() => scrollTo(0, 0)); await p.click('.pg-in'); await p.waitForTimeout(450); t('放大后是可以拖的指针', await cursor() === 'grab');
    await p.evaluate(() => document.querySelector('.sd-rail a[href="#dc"]').click()); await p.waitForTimeout(200);
    const css = await p.evaluate(() => ['.pg-map', '.pg-plane', '.pg-names > span'].map(q => { const s = getComputedStyle(document.querySelector(q)); return [s.userSelect, s.touchAction, s.pointerEvents].join(); })); t('画面不可选中，底图与地区名不接收指针', /^none,none/.test(css[0]) && /none$/.test(css[1]) && /none$/.test(css[2]), css);
    await close(p, '拖动');
  });
  for (const key of ['dc', 'manhattan', 'brooklyn', 'westside']) jobs.push(async () => {  // 只有收藏品参与聚合，逐个核对其他大类的同名点位
    const p = await open(`map#region=${key}&layer=all`, 1440), bad = [];
    const allowed = await p.locator('.pg-layer-group[data-cluster]').evaluateAll(groups => groups.map(g => g.dataset.group));
    t(`${key} 仅收藏品启用聚合`, allowed.join() === 'collectibles' && !await p.locator('[data-fixed]').count(), allowed);
    const names = await p.locator('[data-group="collectibles"] .pg-layer').evaluateAll(rows => rows.map(e => e.querySelector(':scope > span:not(.pg-count, .sd-icon)').textContent));
    for (const zoomed of [false, true]) {
      if (zoomed) { await p.click('.pg-in'); await p.waitForTimeout(500); }
      const s = await state(p), at = await p.locator('.pg-map').boundingBox();
      const singles = s.marks.filter(m => m.n === 1).map(m => m.name);
      const expected = places.filter(row => row.region === key), missing = [];
      for (const row of expected) {
        const i = singles.indexOf(row.name);
        if (i < 0) missing.push(row.name);
        else singles.splice(i, 1);
      }
      t(`${key} 副本、地标、活动与悬赏都单独显示 ${zoomed ? '放大' : '全图'}`, expected.length > 5 && !missing.length, missing);
      t(`${key} 数字只含收藏品`, s.marks.filter(m => m.n > 1).every(m => m.name.split(' · ').every(part => names.includes(part.split(' ×')[0]))));
      for (const m of s.marks.filter(m => m.n > 1 && m.x > 20 && m.y > 20 && m.x < s.box.w - 70 && m.y < s.box.h - 20)) {
        await p.mouse.move(at.x + m.x, at.y + m.y);
        const tip = await p.evaluate(() => { const e = document.querySelector('.pg-marks .pg-many:hover > .pg-mark-name'); if (!e) return null; const r = e.getBoundingClientRect(), b = document.querySelector('.pg-map').getBoundingClientRect(); return {text: e.textContent, seen: getComputedStyle(e).display === 'block', in: r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom, label: e.parentNode.getAttribute('aria-label'), n: Number(e.parentNode.firstChild.data)}; });
        if (!tip) continue;  // 被旁边的图标盖住中心
        const parts = tip.text.split(' · ').map(x => x.match(/^(.+) ×(\d+)$/));
        if (!tip.seen || !tip.in || !parts.every(x => x && names.includes(x[1])) || parts.reduce((n, x) => n + Number(x[2]), 0) !== tip.n || tip.label !== `${tip.n} 处：${tip.text}`) bad.push(tip);
        else bad.seen = (bad.seen || 0) + 1;
      }
    }
    t(`${key} 数字的悬停提示写明类别`, !bad.length && bad.seen > 3, [bad.seen, ...bad.slice(0, 4)]);
    await close(p, '悬停提示');
  });

  alone(async from => {  // 单独的点位：卡片与键盘
    const p = await open('map#region=manhattan&layer=comms,main', 1440, {from}); await press(p, (await state(p)).marks.filter(m => m.n > 1).sort((a, b) => b.n - a.n)[0]); const after = await state(p);
    const one = after.marks.filter(m => m.n === 1 && m.x > 40 && m.y > 60 && m.x < after.box.w - 90 && m.y < after.box.h - 40)[0]; await press(p, one);
    const picked = await state(p), on = picked.marks.filter(m => m.on);
    t('点一处打开卡片并高亮', picked.card && picked.card.name.startsWith(one.name) && on.length === 1 && /&id=[0-9A-F]{32}$/.test(p.url()) && /曼哈顿下城/.test(picked.card.text), [one, picked.card, on.length, p.url()]);
    t('卡片在画面内且不盖住点位', picked.card.left >= 0 && picked.card.top >= 0 && picked.card.left + picked.card.w <= picked.box.w && picked.card.top + picked.card.h <= picked.box.h && (on[0].y - 14 > picked.card.top + picked.card.h || on[0].y + 14 < picked.card.top || on[0].x + 14 < picked.card.left || on[0].x - 14 > picked.card.left + picked.card.w), [picked.card, on]);
    await p.locator('.pg-map').focus(); await p.keyboard.press('Escape'); t('Esc 关闭卡片', !(await state(p)).card && !/id=/.test(p.url()), p.url());
    await p.locator('.pg-marks button:not(.pg-many)').filter({visible: true}).first().focus(); await p.keyboard.press('Enter'); t('键盘打开卡片', !!(await state(p)).card);
    await p.click('.pg-spot-card .pg-close'); t('关闭按钮', !(await state(p)).card);
    const reach = await p.evaluate(() => { const b = document.querySelector('.pg-map'), r = b.getBoundingClientRect(); return {out: [...b.querySelectorAll('.pg-marks button')].filter(e => { const m = e.getBoundingClientRect(); return m.right < r.left - 10 || m.left > r.right + 10 || m.bottom < r.top - 10 || m.top > r.bottom + 10; }).filter(e => getComputedStyle(e).visibility === 'visible').length, moved: b.scrollLeft + b.scrollTop}; });
    t('画面外的点位不接收焦点', !reach.out && !reach.moved, reach);
    await close(p, '卡片');
  });

  // 合并的点位：一步放到能看清整组的取景；放到最大也分不开的列成清单
  for (const width of [1440, 390]) jobs.push(async () => {
    const p = await open('map', width), bad = [], piles = []; let opened = 0;
    for (const key of ['dc', 'manhattan', 'westside', 'kenly']) for (let i = 0; i < 3; i++) {
      await p.goto('about:blank'); await p.goto(url('map') + '#region=' + key + '&layer=all'); await p.waitForTimeout(350);
      const s = await state(p), many = s.marks.filter(m => m.n > 1 && m.x > 20 && m.y > 20 && m.x < s.box.w - 70 && m.y < s.box.h - 20).sort((a, b) => b.n - a.n)[i]; if (!many) continue;
      await press(p, many); const now = await state(p);
      if (now.card?.pile) { piles.push([key, many.n]); if (await p.locator('.pg-choice').count() !== many.n) bad.push([key, '清单少了条目']); continue; }
      // 组内各点仍在画面里（中心附近的点数不少于这一组），画面确实放大
      const inside = sum(now.marks.filter(m => m.x > -1 && m.y > -1 && m.x < now.box.w + 1 && m.y < now.box.h + 1)), most = now.image.w / now.wide >= Math.max(1.79, 0);
      opened++; if (now.image.w < s.image.w * 1.05 || inside < many.n || now.marks.some(m => m.n >= many.n) && !most) bad.push([key, many.n, s.image.w, now.image.w, inside]);
    }
    t(`${width} 点数字一步展开整组`, !bad.length && opened >= 6, [opened, piles, bad.slice(0, 3)]);
    await close(p, `${width} 展开`);
  });
  for (const width of [1440, 390]) alone(async from => {
    // 大桥的三条通信在最高倍率下仍相距不到聚合距离。
    const p = await open('map#region=brooklyn&layer=comms&id=4F6070EA668E987600036C917E237BE2', width, {from});
    const three = ['资源', '疑虑', '莎拉'], first = await state(p);
    const group = first.marks.find(m => m.on);
    t(`${width} 深链定位到 3 条重叠的通信`, group?.n === 3 && first.card?.name === '资源', [group, first.card]);
    await press(p, group);
    let s = await state(p); const rows = await p.locator('.pg-choice').evaluateAll(l => l.map(e => [e.querySelector('.pg-choice-name').textContent, e.querySelector('.pg-choice-kind').textContent, e.querySelector('img')?.naturalWidth]));
    t(`${width} 重叠的点位列成清单`, s.card?.pile && three.every(n => rows.some(r => r[0] === n)) && rows.every(r => r[1] === '通信 · 布鲁克林：大桥' && r[2] > 0) && rows.length === 3 && s.marks.filter(m => m.on).length === 1, [s.card, rows]);
    t(`${width} 分不开时不再放大`, Math.abs(s.image.w - first.image.w) < 1, [first.image.w, s.image.w]);
    t(`${width} 清单在画面内`, s.card.left >= 0 && s.card.top >= 0 && s.card.left + s.card.w <= s.box.w + 1 && s.card.top + s.card.h <= s.box.h + 1, s.card);
    t(`${width} 焦点在第一项`, await p.evaluate(() => document.activeElement === document.querySelector('.pg-choice')));
    await p.keyboard.press('ArrowDown'); t(`${width} 方向键选择`, await p.evaluate(() => document.activeElement === document.querySelectorAll('.pg-choice')[1]));
    await p.keyboard.press('Enter'); await p.waitForTimeout(150); s = await state(p); t(`${width} 选一项打开卡片`, s.card && !s.card.pile && s.card.name.startsWith(rows[1][0]) && !/\d \/ \d/.test(s.card.text) && await p.locator('.pg-spot-card button').count() === 1 && /&id=/.test(p.url()), [s.card, p.url()]);
    await press(p, (await state(p)).marks.find(m => m.on)); t(`${width} 再点数字回到清单`, (await state(p)).card?.pile === true); await p.keyboard.press('Escape'); t(`${width} Esc 关闭清单`, !(await state(p)).card);
    await close(p, `${width} 清单`);
  });

  jobs.push(async () => {  // 窄屏的图层清单
    const p = await open('map#layer=all', 390), panel = p.locator('.pg-layers'), key = p.locator('.pg-layers-key');
    t('390 图层平时收起', !await panel.isVisible() && await key.getAttribute('aria-expanded') === 'false'); await key.click();
    const r = await p.evaluate(() => { const b = document.querySelector('.pg-layers').getBoundingClientRect(), m = document.querySelector('.pg-map').getBoundingClientRect(); return [b.left, b.right, b.top - m.top, b.bottom - m.bottom, ...[...document.querySelectorAll('.pg-layer-group .pg-layer')].filter(e => !e.hidden).map(e => e.offsetHeight)]; });
    t('390 图层清单盖在画面上', await panel.isVisible() && r[0] === 0 && r[1] === 390 && Math.abs(r[2]) < 1 && r[3] < 1 && r.slice(4).every(h => h >= 44), r);
    await layer(p, '通信').click(); const s = await state(p); t('390 勾选后清单不收起，数量更新', await panel.isVisible() && s.total === sum(s.marks) && s.total === 363 - 198, s.total);
    await p.keyboard.press('Escape'); t('390 Esc 收起', !await panel.isVisible());
    await close(p, '390 图层');
  });

  // 从点位的卡片回到录音：播放条打开，不播放，字幕收起；与点卡片播放相同，点“字幕”才展开
  for (const width of [1440, 390]) jobs.push(async () => {
    const p = await open('map', width), uid = await p.evaluate(() => document.querySelector('#dc .pg-spot[data-layer=comms]').id.slice(6)); await p.goto('about:blank'); await p.goto(url('map') + '#layer=comms&id=' + uid); await p.waitForTimeout(500);
    await p.click('.pg-spot-card h4 a'); await p.waitForURL(/progress-collectibles-comms/); const look = async () => { await p.waitForSelector('.pg-dock .td2-radio .sd-play'); await p.waitForTimeout(400); return p.evaluate(() => ({open: document.querySelector('.pg-item[data-open] > .pg-main').id, whole: document.querySelector('.pg-dock .td2-radio').hasAttribute('data-script'), script: document.querySelector('.pg-dock .sd-script').offsetHeight, still: document.querySelector('.pg-dock audio').paused, high: document.querySelector('.pg-dock').offsetHeight, brief: document.querySelectorAll('.pg-dock .pg-brief').length, title: document.querySelector('.pg-dock .sd-title').innerText.trim()})); };
    const a = await look(); t(`${width} 从地图回到录音时字幕收起`, a.open === 'entry-' + uid && !a.whole && !a.script && a.still && a.high < 170 && !a.brief && !/\n/.test(a.title), a);
    await p.click('.pg-dock .sd-toggle'); await p.waitForTimeout(300); const b = await look(); t(`${width} 点“字幕”展开全文`, b.whole && b.script > 40, b);
    await p.goto('about:blank'); await p.goto(url('progress-collectibles-blacksites')); const id = await p.evaluate(() => document.querySelector('.pg-item[data-spoken] > .pg-main').id); await p.goto('about:blank'); await p.goto(url('progress-collectibles-blacksites') + '#' + id); const c = await look(); t(`${width} 战场数据的链接也收起`, c.open === id && !c.whole && !c.script && c.still, c);
    await close(p, `${width} 回到录音`);
  });

  // 往返链接：条目的地点指向地图上的点位，点位指向条目、任务或活动。逐一核对全部链接
  jobs.push(async () => {
    const p = await open('map'), spots = await p.evaluate(() => [...document.querySelectorAll('.pg-spot')].map(e => ({id: e.id.slice(6), layer: e.dataset.layer, region: e.closest('.sd-section').id, hrefs: [...e.querySelectorAll('a')].map(a => a.getAttribute('href'))})));
    const there = new Map(spots.map(s => [s.id, s])), targets = new Set(), bad = [], count = {map: 0, mission: 0, hunt: 0, task: 0};
    const fits = href => { const m = decodeURIComponent(href).match(/^map\.html#region=(\w+)&layer=([\w-]+)&id=([0-9A-F]{32})$/), s = m && there.get(m[3]); return !!s && s.region === m[1] && s.layer === m[2] && m[3]; };
    const read = async page => { await p.goto(url(page)); await p.waitForTimeout(250); return p.evaluate(() => ({ids: [...document.querySelectorAll('[id]')].map(e => e.id), links: [...document.querySelectorAll('.pg-item')].filter(e => e.querySelector('.pg-from a')).map(e => [e.querySelector('.pg-main').id, ...[...e.querySelectorAll('.pg-from a')].map(a => a.getAttribute('href'))]), map: document.querySelectorAll('.pg-tabs a[href^="map"]').length, tabs: document.querySelectorAll('.pg-tabs > span').length})); };
    const hunts = new Set();
    for (const set of SETS) {
      const page = 'progress-collectibles-' + set, r = await read(page); r.ids.forEach(id => targets.add(`${page}.html#${id}`));
      if (r.map || r.tabs !== 8) bad.push([set, '主导航八格，没有地图', r.map, r.tabs]);
      for (const [id, ...links] of r.links) for (const href of new Set(links)) {
        const uid = fits(href);
        if (uid === id.slice(6)) count.map++; else if (uid && there.get(uid).layer !== set) count.mission++; else if (/^season-\w+-manhunt\.html(#(recording-[0-9A-F]{32}|scout-\d\d))?$/.test(href)) { count.hunt++; hunts.add(href); } else bad.push([id, href]);
      }
    }
    const index = await read('progress-index'); index.ids.forEach(id => targets.add('progress-index.html#' + id));
    const tasks = await p.evaluate(() => [...document.querySelectorAll('.pg-task .pg-from a, .pg-from a')].map(a => a.getAttribute('href'))); tasks.forEach(href => fits(href) ? count.task++ : bad.push(['任务', href]));
    await p.goto(url('event-y8s4-polar-light')); targets.add('event-y8s4-polar-light.html');
    for (const s of spots) for (const href of s.hrefs) if (!targets.has(href)) bad.push([s.id, s.layer, href]);
    for (const page of new Set([...hunts].map(h => h.split('.html')[0]))) { await p.goto(url(page)); const ids = new Set(await p.evaluate(() => [...document.querySelectorAll('[id]')].map(e => e.id))); for (const h of hunts) if (h.startsWith(page + '.html#') && !ids.has(h.split('#')[1])) bad.push([h, '没有这个锚点']); }
    t('条目、任务、赛季与地图的链接都有着落', !bad.length, [bad.length, bad.slice(0, 4)]);
    t('链接的数量', count.map === COLLECTIBLES && count.mission === 92 && count.hunt === 127 && count.task === 67 && spots.length === ALL, [count, spots.length]);
    t('每个副本给出的收藏品都能回到副本', spots.filter(s => !SETS.includes(s.layer)).flatMap(s => s.hrefs.filter(h => /#entry-/.test(h))).length === 92);
    await close(p, '链接');
  });
  for (const width of [1440, 390]) jobs.push(async () => {
    const p = await open('progress-collectibles-comms', width);  // 录音卡片：地点打开地图，不会播放录音
    const link = p.locator('.pg-main .pg-from a').filter({visible: true}).nth(2), name = await p.locator('.pg-item:has(.pg-from a) h4').filter({visible: true}).nth(2).innerText(), id = decodeURIComponent(await link.getAttribute('href')).split('id=')[1];
    await link.click(); await p.waitForURL(/map\.html#region/); await p.waitForTimeout(800);
    let s = await state(p), on = s.marks.filter(m => m.on);
    t(`${width} 从卡片到地图并高亮`, s.card && s.card.name.startsWith(name) && on.length === 1 && on[0].x > 0 && on[0].x < s.box.w && on[0].y > 0 && on[0].y < s.box.h && Object.values(s.layers).filter(x => x.on).length === 1, [name, s.card, on]);
    if (width === 390) t('390 卡片在底部，点位没有被盖住', Math.abs(s.card.top + s.card.h - s.box.h) < 1 && s.card.w === s.box.w && on[0].y + 14 < s.card.top, [s.card, on, s.box]);
    t(`${width} 地图在视野里`, s.box.top >= 0 && s.box.top < 420 && (width === 390 || s.box.bottom <= 901), s.box);
    await p.click('.pg-spot-card h4 a'); await p.waitForURL(/collectibles-comms\.html#entry-/); await p.waitForTimeout(700);
    t(`${width} 回到条目并打开录音`, p.url().endsWith(id) && await p.locator('.pg-dock').isVisible(), p.url());
    await p.goto(url('progress-collectibles-artifacts')); await p.waitForTimeout(500);  // 浮层里的地点
    await p.locator('.pg-main:has(.pg-from a)').first().click({position: {x: 60, y: 40}}); await p.waitForTimeout(300); await p.click('.pg-dialog .pg-from a'); await p.waitForURL(/map\.html#region/); await p.waitForTimeout(700);
    s = await state(p); t(`${width} 从浮层到地图`, !!s.card, s.card);
    await p.goto(url('map') + '#layer=stronghold&id=' + place('stronghold', '潮汐之潭').uid); await p.waitForTimeout(700); await p.locator('.pg-spot-card .pg-gains a').first().click(); await p.waitForURL(/artifacts\.html#entry-/); await p.waitForTimeout(500);
    t(`${width} 从副本到它给出的收藏品`, await p.locator('.pg-dialog[open]').isVisible()); await p.click('.pg-dialog .pg-from a'); await p.waitForURL(/map\.html#region.*stronghold/); await p.waitForTimeout(600); t(`${width} 从收藏品回到副本`, (await state(p)).card?.name.startsWith('潮汐之潭'));
    await p.click('.pg-spot-card h4 a'); await p.waitForURL(/progress-index\.html#/); await p.waitForTimeout(500); const here = p.url().split('#')[1]; t(`${width} 从副本到进度里的任务`, await p.locator('[id="' + here + '"]').isVisible() && /潮汐之潭/.test(await p.locator('[id="' + here + '"]').innerText()), here);
    await p.locator('[id="' + here + '"] .pg-from a').click(); await p.waitForURL(/map\.html#region/); await p.waitForTimeout(500); t(`${width} 从任务回到地图`, (await state(p)).card?.name.startsWith('潮汐之潭'));
    await close(p, `${width} 往返`);
  });

  jobs.push(async () => {  // 触摸：单指平移，两指缩放
    const p = await open('map', 390, {hasTouch: true}), box = await p.locator('.pg-map').boundingBox(), cdp = await p.context().newCDPSession(p), x = box.x + 195, y = box.y + 250;
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: points.map(([x, y], id) => ({x, y, id}))}), a = await state(p);
    await touch('touchStart', [x, y]); for (const d of [10, 30, 60]) await touch('touchMove', [x - d, y]); await touch('touchEnd'); const b = await state(p);
    t('单指平移', a.image.left - b.image.left > 40, [a.image.left, b.image.left]);
    await touch('touchStart', [x - 40, y], [x + 40, y]); for (const d of [50, 65, 80]) await touch('touchMove', [x - d, y], [x + d, y]); await touch('touchEnd'); const c = await state(p);
    t('两指缩放', c.image.w / b.image.w > 1.6 && c.image.w / b.image.w < 2.2, c.image.w / b.image.w);
    await close(p, '触摸');
  });

  jobs.push(async () => {  // 没有脚本时是清单
    const p = await open('map', 1440, {javaScriptEnabled: false});
    t('无脚本写出全部条目', await p.locator('.pg-spot').filter({visible: true}).count() === ALL && await p.locator('.pg-atlas h3').filter({visible: true}).count() === 16 && await p.locator('.pg-base a[href$=".png"]').count() === 16);
    t('无脚本写出限时活动的日期', await p.locator('.pg-spot .pg-when').filter({visible: true}).count() === 23 && !await p.locator('.pg-layers').isVisible());
    await p.context().close();
  });

  jobs.push(async () => {  // 单图图标：不再用雪碧图，显示不模糊
    const p = await open('progress-index'), bad = [], used = new Set();
    for (const page of ['progress-index', 'progress-commendations', ...SETS.map(s => 'progress-collectibles-' + s), 'map', 'progress-collectibles-comms-jtf']) {
      await p.goto(url(page)); await p.waitForTimeout(300);
      const r = await p.evaluate(() => ({sheets: document.querySelectorAll('.pg-cards .td2-sprite, .pg-cards [style*="background"]').length, icons: [...document.querySelectorAll('.pg-tabs img, .pg-cards :is(.sd-icon, .pg-cue, .pg-patch, .pg-marks) img')].filter(i => !i.closest('.pg-more')).map(i => ({src: i.src.split('/').pop(), natural: i.naturalWidth, high: i.naturalHeight, shown: i.getBoundingClientRect().width, tall: i.getBoundingClientRect().height, lazy: !i.complete}))}));
      r.icons.forEach(i => used.add(i.src));
      const wrong = r.icons.filter(i => !i.lazy && (!i.natural || i.natural > 256 || /Progress\w+-Icon/.test(i.src) && (i.natural > 128 || i.natural !== i.high) || i.shown && i.shown > i.natural * 1.3 || Math.abs(i.shown - i.tall) > 1 && i.natural === i.high));
      if (r.sheets || !r.icons.length || wrong.length) bad.push([page, r.sheets, r.icons.length, wrong.slice(0, 2)]);
    }
    t('图标都是单图且不模糊', !bad.length && ![...used].some(x => /MapAll|Glyphs|Commendations(Combat|Tactical|Discovery|Teamwork|Service)-Icon/.test(x) && !/^TD2-UI-Progress/.test(x)), bad.slice(0, 3));
    await close(p, '图标');
  });

  const run = async (queue, lanes) => Promise.all(Array.from({length: lanes}, async () => { while (queue.length) { const job = queue.shift(); await job().catch(e => failed.push('检查中断：' + e.message.split('\n').slice(0, 3).join(' ') + ' ' + (e.stack.match(/map\.browser\.cjs:\d+/) || ''))); } }));
  await run([...jobs, ...typed], 4);
  } finally { await browser.close(); }
  failed.forEach(x => console.log('FAIL', x.slice(0, 900)));
  console.log(`Chrome map: ${passed} passed, ${failed.length} failed`);
  process.exitCode = failed.length ? 1 : 0;
})();
