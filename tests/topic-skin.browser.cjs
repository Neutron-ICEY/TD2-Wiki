'use strict';
const {launchChrome} = require('../tools/chrome.cjs');
const [base] = process.argv.slice(2);
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error('Expected a loopback preview');
// 预览里没有灰机的皮肤。这里补上线上的两条固定顶栏（2026-12-23 实测：各 50px，第二条向下滚动时收起）和页头里的修改记录，
// 检查赛季、活动与进度各页的吸顶内容、链接跳转和页名；另查“寻获的视频”的标题行与功勋的排序栏。
let passed = 0; const failed = [];
const ok = (name, value, note) => value ? passed++ : failed.push(name + ' → ' + JSON.stringify(note));

function skin() {
  if (window.top !== window || document.getElementById('skin-root')) return;
  const style = document.createElement('style');
  style.textContent = `body { padding-top: 100px !important; } #skin-root, .skin-subnav { position: fixed; left: 0; right: 0; height: 50px; }
    #skin-root { top: 0; z-index: 99; background: #203; } .skin-subnav { top: 50px; z-index: 98; background: #042; transition: transform .2s; } .skin-subnav.is-collapsed { transform: translateY(-50px); }`;
  document.head.append(style);
  const root = document.createElement('div'), nav = document.createElement('div');
  root.id = 'skin-root'; nav.className = 'skin-subnav';
  document.body.prepend(root, nav);
  let last = scrollY;
  addEventListener('scroll', () => { if (scrollY !== last) nav.classList.toggle('is-collapsed', scrollY > last && scrollY > 100); last = scrollY; });
  const heading = document.getElementById('firstHeading'), title = heading && heading.querySelector('h1');
  if (!title) return;
  title.insertAdjacentHTML('beforebegin', '<div class="huiji-indicator-box pull-right"><div class="mw-indicator"></div></div>');
  title.insertAdjacentHTML('afterend', '<div id="contentSub"><div id="mw-content-subtitle"><a href="#">Neutron</a>&nbsp;于8天前<a href="#">修改了</a>此页面。</div></div>');
}

(async () => {
  const browser = await launchChrome({audioOutput: false});
  try {
  const jobs = [], open = async (page, width, plain, height = 900) => {
    const context = await browser.newContext({viewport: {width, height}, timezoneId: 'Asia/Shanghai', locale: 'zh-CN'});
    if (!plain) await context.addInitScript(`document.addEventListener('DOMContentLoaded', ${skin});`);
    const p = await context.newPage(); p.setDefaultTimeout(8000); p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
    await require('./topic-offline.cjs')(context, base, p.errors);
    await p.goto(`${base}/${page.replace(/#|$/, m => '.html' + m)}`); await p.waitForTimeout(500);
    return p;
  };
  const to = async (p, ...stops) => { for (const y of stops) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(500); } };
  const bars = () => Math.max(...[...document.querySelectorAll('#skin-root, .skin-subnav')].map(e => e.getBoundingClientRect().bottom));

  // 与普通页面相同，页名、修改记录、操作按钮、标题分割线从上到下排列。
  for (const width of [1440, 1024, 390]) for (const page of ['season-current', 'season-y8s3', 'season-y8s4-manhunt', 'season-y8s4-modifiers', 'event-index', 'event-global-ambush', 'event-y8s4-polar-light', 'progress-index', 'progress-collectibles-comms-year8-season3-manhunt', 'progress-commendations', 'map']) jobs.push(async () => {
    const read = p => p.evaluate(() => {
      const box = s => { const e = document.querySelector('#firstHeading > ' + s), r = e && e.getBoundingClientRect(); return r && {left: Math.round(r.left), right: Math.round(r.right), top: r.top, bottom: r.bottom, height: r.height}; };
      const range = document.createRange(); range.selectNodeContents(document.querySelector('#firstHeading > h1'));
      return {title: box('h1'), text: Math.round(range.getBoundingClientRect().left), sub: box('#contentSub'), act: box('#td2-page-actions'), copy: box('#td2-page-actions > button'), rule: box('.td2-page-heading-rule'), head: Math.round(document.getElementById('firstHeading').getBoundingClientRect().left), over: document.documentElement.scrollWidth - innerWidth};
    });
    const p = await open(page, width), live = await read(p); await p.context().close();
    const q = await open(page, width, true), plain = await read(q); await q.context().close();
    const aligned = r => r.title.left === r.head && r.copy.left === r.head && r.act.left === r.head &&
      r.copy.top >= (r.sub || r.title).bottom && r.rule.height > 0 && r.rule.left === r.head &&
      r.rule.right === r.act.right && r.rule.top >= r.act.bottom && r.over <= 0;
    ok(`${page} ${width} 页名、操作按钮与分割线左对齐`, aligned(live) && aligned(plain) &&
      live.text === plain.text && live.title.left === plain.title.left && live.act.right === plain.act.right, {live, plain});
    ok(`${page} ${width} 修改记录位于标题和操作栏之间`, live.sub.left === live.title.left &&
      live.sub.top >= live.title.bottom - 1 && live.act.top >= live.sub.bottom, live);
    ok(`${page} ${width} 无脚本错误`, !p.errors.length && !q.errors.length, [...p.errors, ...q.errors]);
  });

  // 吸顶内容：两条顶栏都在、第二条收起时，都在顶栏下面；没有顶栏时位置与原来相同
  const sticky = [['season-current', '.td2-st-year h3', [1440, 1024], 72], ['event-index', '.td2-st-month h3', [1440, 1024], 72], ['season-y8s4-modifiers', '[data-kind="active"] .sd-mod-head', [1440, 1024], 72], ['season-y8s1-modifiers', '[data-kind="active"] .sd-mod-head', [1440], 72],
    ['progress-commendations', '.sd-picker', [1440, 1024, 390], 0], ['progress-collectibles-comms', '.sd-picker', [1440, 1024, 390], 0], ['progress-collectibles-artifacts', '.sd-picker', [1440, 1024, 390], 0]];
  for (const [page, name, widths, bare] of sticky) for (const width of widths) jobs.push(async () => {
    const at = p => p.evaluate(([name]) => {
      // 正处于吸顶状态的那一个：它的容器跨过窗口上缘
      const e = [...document.querySelectorAll(name)].filter(e => e.offsetParent).find(e => { const r = e.parentNode.getBoundingClientRect(); return r.top < 0 && r.bottom > e.offsetHeight + 130; });
      return {top: e ? e.getBoundingClientRect().top : null, position: e && getComputedStyle(e).position, bars: Math.max(0, ...[...document.querySelectorAll('#skin-root, .skin-subnav')].map(e => e.getBoundingClientRect().bottom))};
    }, [name]);
    const p = await open(page, width, false, 700), q = await open(page, width, true, 700);
    const y = await p.evaluate(name => { const e = [...document.querySelectorAll(name)].filter(e => e.offsetParent).sort((a, b) => (b.parentNode.offsetHeight - b.offsetHeight) - (a.parentNode.offsetHeight - a.offsetHeight))[0]; return Math.round(e.parentNode.getBoundingClientRect().top + scrollY + 60); }, name);
    await to(p, y - 40, y); const down = await at(p);
    // 最后一组可能已接近页底。用实际落点回滚，确保真的触发第二条顶栏展开。
    await to(p, y + 40);
    await to(p, await p.evaluate(() => scrollY - 5));
    const up = await at(p);
    await to(q, y - 100); const none = await at(q);
    const under = bare === 72 ? 22 : bare;  // 日期标题比顶栏低 22px
    if (width === 390) ok(`${page} ${width} 窄屏分类栏不吸顶`, down.position !== 'sticky', down);
    else {
      ok(`${page} ${width} 第二条收起时在顶栏下面`, down.bars === 50 && down.top !== null && Math.abs(down.top - 50 - under) <= 1, down);
      ok(`${page} ${width} 两条都在时在顶栏下面`, up.bars === 100 && up.top !== null && Math.abs(up.top - 100 - under) <= 1, up);
      ok(`${page} ${width} 没有顶栏时与原来相同`, none.top !== null && Math.abs(none.top - bare) <= 1, none);
    }
    ok(`${page} ${width} 滚动无脚本错误`, !p.errors.length, p.errors);
    await p.context().close(); await q.context().close();
  });

  // 顶栏展开的途中分类栏跟着移动。脚本比顶栏的动画晚一帧，允许短暂相差几像素，停下后必须对齐
  jobs.push(async () => {
    const p = await open('progress-commendations', 1440);
    await to(p, 900, 1000);
    const gap = await p.evaluate(async () => {
      const gaps = []; scrollTo(0, 940);
      for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); gaps.push(document.querySelector('.sd-picker').getBoundingClientRect().top - Math.max(...[...document.querySelectorAll('#skin-root, .skin-subnav')].map(e => e.getBoundingClientRect().bottom))); }
      return {gaps: gaps.map(Math.round), last: document.querySelector('.skin-subnav').getBoundingClientRect().bottom};
    });
    ok('展开途中分类栏跟随顶栏', gap.last === 100 && gap.gaps.at(-1) === 0 && gap.gaps.filter(x => Math.abs(x) > 14).length <= 1 && gap.gaps.slice(-8).every(x => !x), gap);
    await p.context().close();
  });

  // 链接跳转：目标在顶栏与分类栏下面
  for (const width of [1440, 1024, 390]) for (const page of ['progress-commendations', 'progress-collectibles-comms', 'season-y8s4-pass', 'season-y8s3-manhunt', 'season-y8s4-modifiers']) jobs.push(async () => {
    let p = await open(page, width);
    const id = await p.evaluate(() => { const s = [...document.querySelectorAll('.sd-section')].at(-2) || document, all = [...(s === document ? document.querySelector('.td2-st-detail') : s).querySelectorAll('.pg-main[id], [id^="level-"], [id^="transcript-"], [id^="modifier-"]')]; return all[Math.floor(all.length * .7)]?.id; });
    await p.context().close();
    p = await open(page + '#' + id, width); await p.waitForTimeout(900);
    const at = await p.evaluate(id => {
      const e = document.getElementById(id), r = e.getBoundingClientRect(), k = document.querySelector('.pg-cards > .sd-picker'), bottom = Math.max(...[...document.querySelectorAll('#skin-root, .skin-subnav')].map(e => e.getBoundingClientRect().bottom));
      const cover = k && getComputedStyle(k).position === 'sticky' ? k.getBoundingClientRect().bottom : bottom;
      return {id, top: r.top, cover, end: scrollY + innerHeight >= document.documentElement.scrollHeight - 2, view: innerHeight};
    }, id);
    ok(`${page} ${width} 链接的目标没有被挡住`, at.top >= at.cover - 1 && at.top < at.view, at);
    await p.context().close();
  });

  // 地图：从链接打开时，图层、画面与点位都在顶栏和分类栏下面，桌面端整个画面在视野里
  for (const width of [1440, 1024, 390]) jobs.push(async () => {
    const p = await open('map#region=dc&layer=comms&id=051AA2325B530A9E0008BC9F1A319F76', width); await p.waitForTimeout(700);
    const at = await p.evaluate(() => { const y = s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }; return {bars: Math.max(...[...document.querySelectorAll('#skin-root, .skin-subnav')].map(e => e.getBoundingClientRect().bottom)), picker: y('.sd-picker'), layers: y(document.querySelector('.pg-layers').offsetHeight ? '.pg-layers' : '.pg-map-bar'), map: y('.pg-map'), mark: y('.pg-marks [data-on]'), card: y('.pg-spot-card'), high: innerHeight}; });
    ok(`地图 ${width} 不被顶栏挡住`, at.mark[0] >= at.map[0] && (width === 390 ? at.map[0] >= at.bars : at.picker[0] >= at.bars && at.layers[0] >= at.picker[1] - 1 && at.map[1] <= at.high + 1 && at.card[0] >= at.map[0]), at);
    ok(`地图 ${width} 无脚本错误`, !p.errors.length, p.errors);
    await p.context().close();
  });

  // 标题行：分类栏或页名已写出名称时不再重复，只留数量与集齐奖励
  for (const width of [1440, 1024, 390]) jobs.push(async () => {
    const rows = {};
    for (const page of ['collectibles-foundfootage', 'collectibles-artifacts', 'collectibles-comms-jtf', 'commendations', 'index']) {
      const p = await open('progress-' + page, width, true);
      rows[page] = await p.evaluate(() => {
        const head = [...document.querySelectorAll('.pg-head')].find(e => e.offsetParent), total = head.querySelector('.pg-total').getBoundingClientRect(), list = head.nextElementSibling.getBoundingClientRect(), r = head.getBoundingClientRect(), end = Math.max(...[...head.children].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().bottom));
        return {title: head.querySelector('h3').getBoundingClientRect().width > 2, name: head.querySelector('h3').textContent, left: Math.round(total.left - r.left), total: head.querySelector('.pg-total').textContent, reward: !!head.querySelector('.pg-reward')?.offsetParent, gap: list.top - end};
      });
      if (page === 'collectibles-foundfootage') {
        await p.fill('.td2-query-search', '1'); await p.waitForTimeout(400);
        ok(`${width} 寻获的视频搜索时写出分类名`, await p.locator('.pg-head h3').first().evaluate(e => e.getBoundingClientRect().width > 40), 0);
      }
      await p.context().close();
    }
    const film = rows['collectibles-foundfootage'], art = rows['collectibles-artifacts'];
    ok(`${width} 寻获的视频不重复标题`, !film.title && film.left === 0 && film.total === '17 件' && film.reward, film);
    ok(`${width} 寻获的视频与工艺品的标题行相同`, film.left === art.left && Math.abs(film.gap - art.gap) <= 1 && !art.title, {film, art});
    ok(`${width} 小节页不重复标题`, !rows['collectibles-comms-jtf'].title, rows['collectibles-comms-jtf']);
    ok(`${width} 进度页保留标题`, rows.index.title, rows.index);
    ok(`${width} 标题行与列表之间有空隙`, Object.values(rows).every(r => r.gap >= 7), rows);
  });
  for (const width of [390, 500, 600, 700, 800, 1024]) jobs.push(async () => {
    const p = await open('progress-commendations', width, true);
    const r = await p.evaluate(() => {
      const bar = document.querySelector('.pg-sort'), box = e => e.getBoundingClientRect(), label = box(bar.querySelector('span')), keys = [...bar.querySelectorAll('button')].map(box), card = [...document.querySelectorAll('.pg-item')].find(e => e.offsetParent).getBoundingClientRect();
      return {sameRow: Math.abs((label.top + label.bottom) / 2 - (keys[0].top + keys[0].bottom) / 2) < 6, after: Math.round(keys[0].left - label.right), rows: new Set(keys.map(k => Math.round(k.top))).size, room: Math.round(box(bar).width), gap: Math.round(card.top - Math.max(...keys.map(k => k.bottom))), over: document.documentElement.scrollWidth - innerWidth};
    });
    ok(`${width} 排序标签与按钮同行`, r.sameRow && r.after >= 0 && r.after < 40 && r.over <= 0, r);
    ok(`${width} 排序按钮${width < 500 ? '放不下时换行' : '排在一行'}`, width < 500 || r.rows === 1, r);
    ok(`${width} 排序栏与第一张卡片之间有空隙`, r.gap >= 8 && r.gap <= 20, r);
    await p.context().close();
  });

  // 赛季与活动的每一页，四种宽度：没有横向溢出、缺图和脚本错误
  const all = require('../publishing/registry.json').entries
    .filter(row => row.kind === 'pages' && row.namespace === 0 && /^(season|event)-/.test(row.id))
    .map(row => row.id).sort();
  const parts = ['', '-modifiers', '-journey', '-pass', '-manhunt'];
  const expected = ['season-current', 'season-y8s3-calendar', 'season-y8s4-calendar',
    ...['y6s2', 'y6s3', 'y7s1', 'y7s2', 'y7s3', 'y8s1', 'y8s2', 'y8s3', 'y8s4'].flatMap(s => parts.map(x => 'season-' + s + x)),
    ...['index', 'rotation', 'global', 'global-ambush', 'global-corrosive-shell', 'global-golden-bullet', 'global-guardians', 'y8s4-polar-light'].map(x => 'event-' + x)];
  const missing = expected.filter(id => !all.includes(id));
  if (missing.length || new Set(all).size !== all.length) throw new Error('Missing or duplicate topic pages: ' + missing.join(', '));
  console.log(all.length + ' distinct registered season and event pages at 1440, 1024, 390 and 320 px');
  for (const width of [1440, 1024, 390, 320]) for (let i = 0; i < 6; i++) jobs.push(async () => {
    const p = await open(all[i], width, true);
    for (let k = i; k < all.length; k += 6) {
      if (k > i) { await p.goto(`${base}/${all[k]}.html`); await p.waitForTimeout(150); }
      // Y8S3 日程已归档，正文的 22 条活动默认全部折叠。展开后用同一标准检查可见正文。
      if (all[k] === 'season-y8s3-calendar') {
        const rows = p.locator('.td2-st-history .td2-st-row:visible');
        const closed = await rows.count() === 0 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        await p.locator('#history button').click();
        const count = await rows.count();
        ok(`${all[k]} ${width} 归档日程完整展开`, closed && count === 22, {closed, count});
      }
      const r = await p.evaluate(() => ({over: document.documentElement.scrollWidth - innerWidth, broken: [...document.images].filter(i => i.complete && !i.naturalWidth && i.loading !== 'lazy').length, text: document.querySelector('.td2-topic').innerText.length}));
      ok(`${all[k]} ${width} 完整`, r.over <= 0 && !r.broken && r.text > 100 && !p.errors.length, {...r, errors: p.errors.splice(0)});
    }
    await p.context().close();
  });

  const [part, shares] = (process.env.PART || '1/1').split('/').map(Number), queue = jobs.filter((_, i) => i % shares === part - 1);
  await Promise.all(Array.from({length: 4}, async () => { while (queue.length) { const job = queue.shift(); await job().catch(e => failed.push('检查中断：' + e.message.split('\n')[0] + ' ' + (e.stack.match(/topic-skin\.browser\.cjs:\d+/) || ''))); } }));
  } finally { await browser.close(); }
  failed.forEach(x => console.log('FAIL', x));
  console.log(`Chrome skin: ${passed} passed, ${failed.length} failed`);
  process.exitCode = failed.length ? 1 : 0;
})();
