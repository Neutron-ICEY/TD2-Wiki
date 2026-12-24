'use strict';
const {launchChrome} = require('../tools/chrome.cjs');
const [base] = process.argv.slice(2);
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw new Error('Expected a loopback preview');
const PAGES = ['index', 'commendations', ...['foundfootage', 'comms', 'artifacts', 'echos', 'database', 'blacksites', 'comms-jtf'].map(x => 'collectibles-' + x)];
let passed = 0; const failed = [];
const ok = (name, value, note) => value ? passed++ : failed.push(name + (note === undefined ? '' : ' → ' + JSON.stringify(note)));

const launch = () => launchChrome({audioOutput: false});
const alone = async job => { const browser = await launch(); try { await job(browser); } finally { await browser.close(); } };

async function main(browser) {
  const sound = browser, url = page => base + '/progress-' + page + '.html', t = ok;
  const jobs = [], looks = {}, cells = {};
  const open = async (page, {from = browser, ...options} = {}) => {
    const context = await from.newContext({viewport: {width: 1440, height: 1000}, timezoneId: 'Asia/Shanghai', locale: 'zh-CN', ...options});
    const p = await context.newPage(); p.setDefaultTimeout(8000);
    p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
    await require('./topic-offline.cjs')(context, base, p.errors);
    p.on('response', r => r.status() >= 400 && !/favicon/.test(r.url()) && p.errors.push(r.status() + ' ' + r.url()));
    await p.goto(page.includes('#') ? url(page.split('#')[0]) + '#' + page.split('#')[1] : url(page)); await p.waitForTimeout(700);
    return p;
  };
  const close = p => p.context().close();
  const unit = page => page === 'index' ? '.pg-task' : '.pg-item';
  // 任一录音是否正在播放
  const playing = p => p.evaluate(() => [...document.querySelectorAll('.td2-radio')].filter(r => r.dataset.state === 'playing' || r.dataset.state === 'loading').map(r => r.id));
  const start = async (p, n) => {
    await p.locator('.pg-item > .pg-main').filter({visible: true}).nth(n).click();
  };

  for (const width of [1440, 1024, 390]) jobs.push(async () => {
    const p = await open('index', {viewport: {width, height: 900}});
    for (const page of PAGES) {
      await p.goto(url(page)); await p.waitForTimeout(450);
      const r = await p.evaluate(() => ({over: document.documentElement.scrollWidth - innerWidth, items: [...document.querySelectorAll('.pg-item, .pg-task')].filter(x => x.offsetParent || x.querySelector('.pg-main')?.offsetParent).length,
        broken: [...document.images].filter(i => i.complete && !i.naturalWidth && i.loading !== 'lazy').length, ready: !!document.querySelector('[data-progress][data-sd-ready]')}));
      t(`${page} ${width} 无横向溢出`, r.over <= 0, r.over);
      t(`${page} ${width} 有内容`, r.items > 0 && r.ready, r);
      t(`${page} ${width} 图片完整`, !r.broken, r.broken);
    }
    t(`${width} 无脚本错误`, !p.errors.length, p.errors.slice(0, 3));
    await close(p);
  });

  jobs.push(async () => {  // 搜索与排序
    const p = await open('commendations'), first = () => p.locator('.pg-item h4').filter({visible: true}).first().textContent();
    const before = await first();
    await p.getByRole('button', {name: '依字母排序'}).click(); await p.waitForTimeout(200);
    t('排序改变次序', await first() !== before);
    await p.getByRole('button', {name: '功绩顺序'}).click(); await p.waitForTimeout(200);
    t('恢复原次序', await first() === before);
    await p.fill('.td2-query-search', 'dasha'); await p.waitForTimeout(400);
    const hits = await p.locator('.pg-item h4').filter({visible: true}).allTextContents();
    t('拼音搜索', hits.length === 20 && hits.some(x => x.includes('大厦')), hits.length);
    await p.fill('.td2-query-search', 'zzzz'); await p.waitForTimeout(300);
    t('没有结果时有提示', await p.locator('.td2-query-empty').isVisible());
    await p.fill('.td2-query-search', ''); await p.waitForTimeout(300);
    t('清空后回到原分类', await first() === before && await p.locator('.sd-rail [aria-current]').count() === 1);
    await p.goto(url('index')); await p.waitForTimeout(500);
    await p.fill('.td2-query-search', 'baigong'); await p.waitForTimeout(400);
    t('任务的拼音搜索', await p.getByText('ISAC 陷入混乱').isVisible());
    for (const [page, noun] of [['index', '任务'], ['collectibles-comms', '收藏品'], ['commendations', '功勋']]) {
      if (page !== 'index') await p.goto(url(page));
      await p.fill('.td2-query-search', 'zzzxxyy0');
      const empty = p.locator('.td2-query-empty');
      await empty.waitFor({state: 'visible'});
      t(page + ' 空结果提示使用名称', await empty.textContent() === '没有符合条件的' + noun + '。');
    }
    t('搜索无脚本错误', !p.errors.length, p.errors.slice(0, 3));
    await close(p);
  });

  jobs.push(async () => {  // 分类与链接
    const p = await open('commendations');
    const link = p.locator('.sd-rail a', {hasText: '服务'});
    await link.click(); await p.waitForTimeout(300);
    t('切换分类', await link.getAttribute('aria-current') === 'true' && p.url().includes('#'), p.url());
    await p.evaluate(() => history.back()); await p.waitForTimeout(300);
    t('后退回到前一个分类', await link.getAttribute('aria-current') === null);
    const id = await p.evaluate(() => [...document.querySelectorAll('.sd-section')][3].querySelectorAll('[id^="commendation-"]')[5].id);
    await p.goto(url('index')); await p.goto(url('commendations') + '#' + id); await p.waitForTimeout(700);
    const state = await p.evaluate(id => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return {shown: r.width > 0, top: r.top, inside: r.top < innerHeight && r.bottom > 0}; }, id);
    t('链接指到一枚功勋', state.shown && state.inside, state);
    t('分类页链接无脚本错误', !p.errors.length, p.errors.slice(0, 3));
    await p.goto(url('collectibles-comms')); await p.waitForTimeout(500);
    const far = await p.evaluate(() => { const s = [...document.querySelectorAll('.sd-section')][40]; return {id: s.id, name: s.querySelector('h3').textContent, entry: s.querySelector('[id^="entry-"]').id}; });
    await p.click('.pg-choose');
    await p.locator(`.sd-rail a[href="#${far.id}"]`).click(); await p.waitForTimeout(400);
    t('很多分类时可以切换', await p.evaluate(id => !document.getElementById(id).hasAttribute('data-sd-skip'), far.id));
    t('选择面板随后收起', await p.locator('.pg-choose').getAttribute('aria-expanded') === 'false' && await p.locator(`.sd-rail a[href="#${far.id}"]`).isVisible());
    await p.goto(url('index')); await p.goto(url('collectibles-comms') + '#' + far.entry); await p.waitForTimeout(1200);
    t('链接指到一条录音', await p.locator('.td2-radio.is-ready:not([data-state="playing"]) .sd-play').filter({visible: true}).count() === 1, await playing(p));
    await close(p);
  });

  jobs.push(async () => {  // 录音
    const p = await open('collectibles-comms', {from: sound});
    await start(p, 1); await p.waitForTimeout(2200);
    const one = await playing(p);
    t('播放第二条', one.length === 1, one);
    t('字幕随播放移动', await p.waitForSelector('.td2-radio .sd-line.is-current', {state: 'attached', timeout: 5000}).then(() => true, () => false));
    await start(p, 3); await p.waitForTimeout(1800);
    const two = await playing(p);
    t('换一条时只有一条在播放', two.length === 1 && two[0] !== one[0], two);
    await p.click('.pg-choose');
    await p.locator('.sd-rail a').nth(5).click(); await p.waitForTimeout(500);
    const three = await playing(p);
    t('换分类时继续播放', three.length === 1, three);
    { await p.locator('.pg-dock .pg-close').click(); await p.waitForTimeout(300); t('关闭播放条', !(await playing(p)).length && !await p.locator('.pg-dock').isVisible()); }
    t('录音无脚本错误', !p.errors.length, p.errors.slice(0, 3));
    await close(p);
  });

  {
    for (const width of [1440, 390]) jobs.push(async () => {  // 主导航对照当前定版的赛季栏目
      const p = await open('commendations', {viewport: {width, height: 900}});
      const look = () => p.evaluate(() => [...document.querySelectorAll('.td2-st-tabs .td2-st-glyph')].map(g => g.parentNode).filter(e => e.offsetHeight).sort((a,b) => Number(a.hasAttribute('aria-current')) - Number(b.hasAttribute('aria-current'))).map(e => {
        const s = getComputedStyle(e), t = getComputedStyle(e.lastElementChild.lastElementChild || e.lastElementChild), r = e.getBoundingClientRect(), i = e.querySelector('.td2-st-glyph').getBoundingClientRect();
        return [e.textContent.trim(), s.backgroundColor, t.color, t.fontSize, t.fontWeight, Math.round(r.width), Math.round(r.height), Math.round(i.width)].join();
      }));
      const c = await look(); await p.goto(base + '/season-y8s4-calendar.html'); await p.waitForTimeout(500); const a = await look();
      t(width + ' 赛季与进度主导航每格均为 68px', [a, c].every(list => list.length >= 6 && list.every(item => Number(item.split(',').at(-2)) === 68)), [a,c]);
      const looks = rows => rows.map(x => x.split(',').slice(1)).map(x => [...x.slice(0, -3), ...x.slice(-2)].join()), [first, current] = [looks(a)[0], looks(a).at(-1)];  // 格数不同，宽度不比较
      t(`${width} 主导航的写法与全站一致`, looks(c).join('|') === [...Array(7).fill(first), current].join('|') && current.includes('rgb(255, 106, 19)') && c.every(row => Number(row.split(',').at(-2)) === 68), [c, a.at(-1)]);
      await close(p);
    });

    for (const [width, height, card, dock] of [[1440, 1000, 100, 130], [1024, 768, 100, 155], [390, 844, 118, 205]]) jobs.push(async () => {  // 录音卡片与播放条的高度，放不下的简介悬停看全文
      const p = await open('collectibles-comms', {from: sound, viewport: {width, height}}), high = await p.evaluate(() => [...document.querySelectorAll('.pg-item > .pg-main')].filter(e => e.offsetHeight && !e.closest('[data-sd-skip]')).map(e => Math.round(e.offsetHeight)));
      t(`${width} 录音卡片的高度`, high.length > 3 && high.every(h => h >= 95 && h <= card), high.slice(0, 8));
      const long = p.locator('.pg-main:has(.pg-brief)').filter({visible: true}), at = await long.evaluateAll(l => l.findIndex(e => { const b = e.querySelector('.pg-brief'); return b.scrollHeight > b.clientHeight + 2; }));
      if (at >= 0) { await long.nth(at).hover({position: {x: 90, y: 50}}); t(`${width} 悬停看全文`, await long.nth(at).evaluate(e => e.title === e.querySelector('.pg-brief').textContent && e.title.length > 10)); }
      await long.nth(1).click({position: {x: 30, y: 50}}); await p.waitForSelector('.pg-dock [data-state="playing"]'); const steady = new Set(); for (let i = 0; i < 12; i++) { steady.add(await p.evaluate(() => document.querySelector('.pg-dock').offsetHeight)); await p.waitForTimeout(300); } t(`${width} 播放时高度不变`, steady.size === 1, [...steady]); const off = await p.evaluate(() => { const [a, b] = ['.sd-play', '.sd-wave'].map(s => document.querySelector('.pg-dock ' + s).getBoundingClientRect()); return [b.left + b.width / 2 - a.left - a.width / 2, b.top + b.height / 2 - a.top - a.height / 2]; }); t(`${width} 波形在方格正中`, off.every(n => Math.abs(n) < .6), off); const r = await p.evaluate(() => { const d = document.querySelector('.pg-dock').getBoundingClientRect(); return {high: Math.round(d.height), low: Math.round(innerHeight - d.bottom), over: document.documentElement.scrollWidth - innerWidth, clip: [...document.querySelectorAll('.pg-dock button')].filter(e => e.offsetWidth).every(e => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; })}; });
      t(`${width} 播放条的高度`, r.high > 80 && r.high <= dock && r.low <= 1 && r.over <= 0 && r.clip, r);
      await close(p);
    });

    // 播放条固定在窗口底部：只有四条的页面也贴底，最后一张卡片与页脚都能滚到它的上方。old 模拟把外层当作定位基准的旧浏览器
    for (const [width, height] of [[1440, 1000], [390, 844]]) for (const old of [false, true]) jobs.push(async () => {
      const p = await open('collectibles-blacksites', {from: sound, viewport: {width, height}}), name = `${width}${old ? ' 旧浏览器' : ''}`; if (old) await p.addStyleTag({content: '.td2-topic { contain: layout; }'});
      await p.evaluate(() => [...document.querySelectorAll('.pg-cards .sd-rail a')].find(a => a.textContent.includes('国家债券银行')).click()); await p.waitForTimeout(300);
      const cards = p.locator('.pg-item > .pg-main').filter({visible: true}); t(`${name} 只有四条的页面`, await cards.count() === 4, await cards.count());
      await cards.nth(3).click({position: {x: 30, y: 50}}); await p.waitForSelector('.pg-dock [data-state="playing"]'); await p.waitForTimeout(400);
      const read = () => p.evaluate(() => { const d = document.querySelector('.pg-dock').getBoundingClientRect(), g = document.querySelector('.pg-cards').getBoundingClientRect(), last = [...document.querySelectorAll('.pg-item > .pg-main')].filter(e => e.offsetHeight && !e.closest('[data-sd-skip]')).pop().getBoundingClientRect(); return {low: innerHeight - d.bottom, sides: [Math.round(g.left - d.left), Math.round(d.right - g.right)], high: d.height, last: last.bottom - d.top, pad: parseFloat(document.body.style.paddingBottom) || 0, over: document.documentElement.scrollWidth - innerWidth}; });
      const a = await read(); await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(250); const z = await read();
      if (!old) t(`${name} 贴在窗口底部，与正文同宽`, [a, z].every(r => Math.abs(r.low) < 1 && r.sides[0] === r.sides[1] && r.sides[0] >= 12 && r.sides[0] <= 16 && r.over <= 0), [a, z]);
      t(`${name} 最后一张卡片不被盖住`, z.last <= 0 && (old ? !z.pad : Math.abs(z.pad - z.high) <= 1), z);
      await p.locator('.pg-dock > .pg-close').click(); await p.waitForTimeout(150); const rest = await p.evaluate(() => document.body.style.paddingBottom + document.documentElement.style.scrollPaddingBottom); t(`${name} 关闭后收回留白`, !rest, rest);
      await close(p);
    });

    for (const width of [1440, 1024, 390]) jobs.push(async () => {  // 主导航八格：桌面端一行，窄屏两行各四格；没有第二行，向下滚动时只有分类栏留在顶端
      const cells = {进度: 'index', 通信: 'collectibles-comms', 战场数据: 'collectibles-blacksites', 寻获的视频: 'collectibles-foundfootage', 工艺品: 'collectibles-artifacts', ECHO: 'collectibles-echos', 数据库: 'collectibles-database', 功勋: 'commendations'}, bad = [];
      const p = await open('index', {viewport: {width, height: 900}});
      for (const page of [...PAGES, 'collectibles-blacksites-blacksite-blacksite-1']) {
        await p.goto(url(page)); await p.waitForTimeout(250);
        const r = await p.evaluate(() => {
          const row = name => [...document.querySelectorAll(name + ' > span')].map(e => { const b = e.getBoundingClientRect(); return {name: e.textContent.trim(), to: e.querySelector('a')?.getAttribute('href') || '', now: e.getAttribute('aria-current'), top: Math.round(b.top), left: b.left, right: b.right}; });
          const e = document.querySelector('.pg-tabs > [aria-current]'), s = getComputedStyle(e);
          return {tabs: row('.pg-tabs'), look: [s.color, s.backgroundColor].join(), cut: [...document.querySelectorAll('.pg-tabs > span')].some(x => x.scrollWidth > x.clientWidth || !x.querySelector('.td2-st-glyph img')?.naturalWidth), bars: document.querySelectorAll('.td2-st-header [role="navigation"]').length, wide: innerWidth, sticky: [...document.querySelectorAll('.pg-tabs, .td2-st-header')].some(x => getComputedStyle(x).position === 'sticky')};
        });
        const [, set, part] = page.match(/^collectibles-([a-z]+)(-.+)?$/) || [], now = r.tabs.filter(x => x.now), lines = [...new Set(r.tabs.map(x => x.top))];
        if (r.tabs.map(x => x.name).join() !== Object.keys(cells).join() || r.tabs.some(x => x.right > r.wide || x.to && !x.to.endsWith(cells[x.name] + '.html') || !x.to !== (!!x.now && !part)) || r.cut || r.bars !== 1 || r.sticky || lines.some(y => r.tabs.filter(x => x.top === y).length !== (width === 390 ? 4 : 8))) bad.push([page, r]);
        if (now.length !== 1 || cells[now[0].name] !== (set ? 'collectibles-' + set : page) || now[0].now !== (part ? 'true' : 'page') || r.look !== 'rgb(0, 0, 0),rgb(255, 106, 19)') bad.push([page, now, r.look]);
      }
      t(`${width} 八格主导航`, !bad.length, bad.slice(0, 2));
      await p.goto(url('collectibles-comms')); await p.waitForTimeout(300); await p.evaluate(() => scrollTo(0, 1200)); await p.waitForTimeout(300);
      const top = await p.evaluate(() => { const y = s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }; return {tabs: y('.pg-tabs'), picker: y('.sd-picker')}; });
      t(`${width} 滚动后只有分类栏留在顶端`, top.tabs[1] < 0 && (width === 390 ? top.picker[1] < 0 : top.picker[0] === 0 && top.picker[1] === 72), top);
      await close(p);
    });

    for (const width of [1440, 1024, 390]) jobs.push(async () => {  // 格与格之间的短竖线：第一列不画，展开后上下对齐，按钮左侧同样有一条
      const p = await open('collectibles-comms', {viewport: {width, height: 900}}), bad = [];
      const lines = () => p.evaluate(() => {
        const mark = (e, clip) => { const s = getComputedStyle(e, '::before'), r = e.getBoundingClientRect(), x = r.left + parseFloat(s.left); return {x: Math.round(x * 2) / 2, seen: s.content !== 'none' && x >= clip - 3, tall: parseFloat(s.height) / r.height, look: s.backgroundColor + s.width, gap: r.left - x}; };
        const picker = document.querySelector('.sd-picker'), key = picker.querySelector('.pg-choose'), group = e => e.closest('.sd-group').getBoundingClientRect().left;
        return {cells: [...picker.querySelectorAll('.sd-group > div:not(.sd-group-name)')].filter(e => e.offsetParent).map(e => ({...mark(e, group(e)), left: Math.round(e.getBoundingClientRect().left - group(e))})), key: getComputedStyle(key).visibility === 'visible' ? mark(key, 0) : null};
      });
      for (const page of ['collectibles-comms', 'collectibles-artifacts', 'collectibles-database', 'commendations']) {
        await p.goto(url(page)); await p.waitForTimeout(300);
        for (const open of [false, true]) {
          if (open) { if (!await p.locator('.sd-picker[data-many]').count()) continue; await p.click('.pg-choose'); await p.waitForTimeout(150); }
          const r = await lines(), marks = r.cells.concat(r.key ? {...r.key, left: 1, gap: 12} : []), columns = new Set(r.cells.map(x => x.left));
          if (r.cells.some(x => x.seen !== x.left > 0) || marks.some(x => x.left && (!x.seen || x.tall < .45 || x.tall > .5 || x.look !== marks[0].look || x.gap < 8)) || new Set(r.cells.filter(x => x.seen).map(x => x.x)).size !== columns.size - 1 || !/rgba\(255, 255, 255, 0\.1[2-5]\d*\)1px/.test(marks[0].look)) bad.push([page, open, marks.slice(0, 8)]);
        }
      }
      t(`${width} 分类之间的短竖线`, !bad.length, bad.slice(0, 1));
      await close(p);
    });

    for (const width of [1440, 390]) jobs.push(async () => {  // 获取方式：在简介下面单独一行，浮层里写全
      const p = await open('collectibles-comms', {viewport: {width, height: 900}}), total = {}, bad = []; let none = 0;
      for (const [set, count] of Object.entries({comms: 931, blacksites: 75, foundfootage: 17, artifacts: 53, echos: 62, database: 225})) {
        await p.goto(url('collectibles-' + set)); await p.waitForTimeout(300);
        const r = await p.evaluate(() => {
          document.querySelectorAll('[data-sd-skip]').forEach(e => e.removeAttribute('data-sd-skip'));
          return [...document.querySelectorAll('.pg-item')].map(e => {
            const card = e.querySelector('.pg-main .pg-from'), more = e.querySelector('.pg-more .pg-from'), main = e.querySelector('.pg-main').getBoundingClientRect(), brief = e.querySelector('.pg-main .pg-brief')?.getBoundingClientRect(), r = card?.getBoundingClientRect();
            return {name: e.querySelector('h4').textContent, text: card?.textContent, same: !e.querySelector('.pg-more') || !card && !more || more?.textContent === '获取方式' + card?.textContent, cut: card && card.scrollWidth > card.clientWidth + 1, inside: !r || r.right <= main.right - 12 && r.bottom <= main.bottom - 8,
              place: !r || !r.width || (!brief || r.top >= brief.bottom - 1 && Math.abs(r.left - brief.left) < 1 && (!e.closest('[data-kind="photo"]') || Math.abs(brief.right - main.right + 24) < 2)), tall: Math.round(main.height)};
          });
        });
        total[set] = r.length; none += r.filter(x => !x.text).length;
        bad.push(...r.filter(x => !x.same || x.cut || !x.inside || !x.place).map(x => [set, x]).slice(0, 2));
        if (r.length !== count) bad.push([set, r.length]);
      }
      t(`${width} 每件收藏品都写了获取方式`, !bad.length && none === 2, [none, bad.slice(0, 4)]);
      await p.goto(url('collectibles-comms')); await p.waitForTimeout(300); await p.fill('.td2-query-search', '罗斯福岛'); await p.waitForTimeout(500);
      const found = await p.evaluate(() => [...document.querySelectorAll('.pg-item')].filter(e => e.offsetParent).map(e => e.textContent.includes('罗斯福岛')));
      t(`${width} 可以按地点搜索`, found.length >= 4 && found.every(Boolean), found.length);
      await close(p);
    });

    // 分类栏：平铺、溢出与展开
    const bar = p => p.evaluate(() => {
      const k = document.querySelector('.sd-picker'), many = k.hasAttribute('data-many'), key = k.querySelector('.pg-choose'), e = k.querySelector('.sd-rail [aria-current]');
      const links = [...k.querySelectorAll('.sd-rail a')], shown = links.filter(a => a.offsetParent), s = getComputedStyle(e), i = e.parentNode.querySelector('.sd-icon')?.getBoundingClientRect(), edge = k.getBoundingClientRect();
      return {many, key: getComputedStyle(key).visibility === 'visible' ? key.textContent : '', shown: shown.length, all: links.length, columns: getComputedStyle(k.querySelector('.sd-group:has([aria-current])')).gridTemplateColumns.split(' ').length,
        cells: shown.map(a => { const r = a.getBoundingClientRect(); return [r.left, r.width, r.height, r.top - edge.top].map(Math.round).join('/'); }), chosen: !!e.offsetParent,
        look: [s.fontSize, s.fontWeight, s.color, s.boxShadow, i ? Math.round(i.width) + 'x' + Math.round(i.height) : '24x24'].join(), height: Math.round(edge.height),
        out: shown.filter(a => { const r = a.parentNode.getBoundingClientRect(); return r.left < edge.left - 1 || r.right > (many ? key.getBoundingClientRect().left : edge.right) + 1; }).length, over: document.documentElement.scrollWidth - innerWidth};
    });
    for (const [page, wide, middle, narrow] of [['commendations', 0, 5, 2], ['collectibles-artifacts', 0, 0, 2], ['collectibles-echos', 6, 5, 2], ['collectibles-comms', 6, 5, 2], ['collectibles-database', 6, 5, 2], ['collectibles-blacksites', 6, 5, 2]]) jobs.push(async () => {
      const p = await open(page, {viewport: {width: 1440, height: 900}});
      for (const [width, least] of [[1440, wide], [1024, middle], [390, narrow], [1440, wide]]) {
        await p.setViewportSize({width, height: 900}); await p.waitForTimeout(200);
        const r = await bar(p); looks[r.look] = page;
        t(`${page} ${width} ${least ? '一行加展开按钮' : '全部平铺'}`, r.chosen && !r.out && r.over <= 0 && r.height <= 72 && (least ? r.many && r.key === '展开' && r.columns >= least && r.shown <= r.columns : !r.many && !r.key && r.shown === r.all), r);
        r.cells.forEach((cell, i) => { const key = `${width}/${i}`; (cells[key] = cells[key] || {})[cell] = page; });
        if (!least) continue;
        // 逐个点选：收起后留下的就是展开时的那一整行，各项的横向位置不变
        const moved = await p.evaluate(() => {
          const k = document.querySelector('.sd-picker'), key = k.querySelector('.pg-choose'), links = [...k.querySelectorAll('.sd-rail a')], bad = [];
          const box = a => { const r = a.parentNode.getBoundingClientRect(); return {name: a.hash, left: Math.round(r.left), middle: r.top + r.height / 2, group: a.closest('.sd-group')}; };
          for (const link of links) {
            key.click();
            if (links.some(a => !a.offsetParent) || key.textContent !== '收起') bad.push(['没有全部展开', link.textContent]);
            if (new Set(links.map(a => a.getBoundingClientRect().height)).size > 1 || links.some(a => a.querySelector('.pg-slide').getClientRects().length !== 1 || a.scrollWidth > a.clientWidth + 1)) bad.push(['行高不一或折行', link.textContent]);
            const at = box(link), row = links.map(box).filter(x => x.group === at.group && Math.abs(x.middle - at.middle) < 4).map(x => x.name + x.left).join();
            link.click();
            const rest = links.filter(a => a.offsetParent).map(box).map(x => x.name + x.left).join();
            if (rest !== row || link.getAttribute('aria-current') !== 'true' || k.hasAttribute('data-open')) bad.push([link.textContent, row, rest]);
          }
          return {count: links.length, bad: bad.slice(0, 2)};
        });
        t(`${page} ${width} 收起后保留所选的整行与列`, moved.count === r.all && !moved.bad.length, moved);
      }
      t(`${page} 分类栏无脚本错误`, !p.errors.length, p.errors.slice(0, 3));
      await close(p);
    });

    jobs.push(async () => {  // 展开之后的后退、搜索、点空白处，以及临界宽度
      const p = await open('collectibles-comms', {viewport: {width: 1440, height: 900}});
      const row = () => p.locator('.sd-rail a').filter({visible: true}).allTextContents(), pickOne = async name => { await p.click('.pg-choose'); await p.locator('.sd-rail a', {hasText: name}).first().click(); await p.waitForTimeout(200); };
      const first = await row(); await pickOne('兰里报告'); const second = await row(); await pickOne('红色阴影'); const third = await row();
      await p.evaluate(() => history.back()); await p.waitForTimeout(300);
      t('后退时换回原来的一行', second.includes('兰里报告') && third.includes('红色阴影') && (await row()).join() === second.join(), [first, second, third, await row()]);
      await p.fill('.td2-query-search', 'dasha'); await p.waitForTimeout(400); const during = await row(); await p.fill('.td2-query-search', ''); await p.waitForTimeout(400);
      t('搜索前后仍是同一行', during.join() === second.join() && (await row()).join() === second.join(), during);
      await p.click('.pg-choose'); await p.mouse.click(1400, 60); await p.waitForTimeout(200);
      t('点别处收起', (await row()).join() === second.join() && await p.locator('.pg-choose').getAttribute('aria-expanded') === 'false');
      // 逐像素越过临界宽度，每个宽度只允许一种结果，静止后不再变化
      await p.goto(url('commendations')); await p.waitForTimeout(600);
      const states = {}, sweep = [];
      for (let w = 1200; w > 1024; w -= 8) { await p.setViewportSize({width: w, height: 900}); await p.waitForTimeout(60); if ((await bar(p)).many) { sweep.push(w); break; } }
      await p.evaluate(() => { window.flips = 0; new MutationObserver(m => window.flips += m.length).observe(document.querySelector('.sd-picker'), {attributeFilter: ['data-many']}); });
      let turns = 0, last = null;
      for (const step of [...Array(13).keys(), ...[...Array(13).keys()].reverse(), ...Array(13).keys()]) {
        const w = sweep[0] - 2 + step; await p.setViewportSize({width: w, height: 900}); await p.waitForTimeout(50);
        const many = (await bar(p)).many; (states[w] = states[w] || new Set()).add(many); if (last !== null && last !== many) turns++; last = many;
      }
      await p.waitForTimeout(300);
      const flips = await p.evaluate(() => window.flips);
      t('临界宽度不反复切换', Object.values(states).every(s => s.size === 1) && turns >= 1 && flips <= turns + 1, {turns, flips, at: sweep[0]});
      await close(p);
    });

    for (const [page, order] of [['index', [1, 14, 2, 4, 0, 13]], ['commendations', [1, 5, 2, 4]], ['collectibles-comms', [1, 40, 2, 9]]]) jobs.push(async () => {  // 换到较短的分类后，页面底部没有空白
      const p = await open(page), left = [];
      await p.mouse.move(700, 500);
      for (const i of order) {
        await p.evaluate(i => document.querySelectorAll('.sd-picker a[href]')[i].click(), i); await p.waitForTimeout(250);
        for (let n = 0; n < 3; n++) await p.mouse.wheel(0, 20000);
        await p.waitForTimeout(400);
        left.push(await p.evaluate(() => Math.round(innerHeight - document.body.getBoundingClientRect().bottom)));
      }
      t(`${page} 换分类后页面底部没有多余空白`, left.every(x => Math.abs(x) < 3), left); await p.close();
    });
    for (const width of [1440, 1024, 390]) jobs.push(async () => {  // 进度页的展台与任务清单
      const p = await open('index', {viewport: {width, height: 900}}), n = `展台 ${width} `;
      const settle = () => p.waitForFunction(() => !document.getAnimations().some(a => a.effect.target.closest('.pg-stage')) && (window._x === (window._x = document.querySelector('.pg-stage .sd-rail').scrollLeft)), null, {polling: 150});
      await settle();
      const look = await p.evaluate(() => {
        const rail = document.querySelector('.pg-stage .sd-rail'), panels = [...rail.children], box = e => e.getBoundingClientRect(), shut = panels.filter(e => !e.querySelector('[aria-current]'));
        const word = e => { const q = document.createRange(); q.selectNodeContents(e.querySelector('a')); return box(q); };
        return {count: panels.length, line: new Set(panels.map(e => Math.round(box(e).top))).size, strip: Math.min(...shut.map(e => box(e).width)), spread: Math.max(...shut.map(e => box(e).width)) - Math.min(...shut.map(e => box(e).width)), wide: box(panels[0]).width, slides: rail.scrollWidth > rail.clientWidth + 1, over: document.documentElement.scrollWidth - innerWidth,
          photo: panels.filter(e => { const i = e.querySelector('.pg-photo img'), r = box(i), o = box(e); return getComputedStyle(i).objectFit !== 'cover' || Math.abs(i.naturalHeight / i.naturalWidth - 2) > .01 || r.width < o.width - 1 || r.height < o.height - 1; }).map(e => e.textContent),
          off: shut.filter(e => { const r = box(e), w = word(e), c = box(e.querySelector('.pg-cue')), mid = r.left + r.width / 2; return Math.abs(w.left + w.width / 2 - mid) > 2 || Math.abs(c.left + c.width / 2 - mid) > 1.5 || w.top < c.bottom || w.bottom > r.bottom - 8 || w.left < r.left + 6; }).map(e => e.textContent),
          starts: shut.map(e => [Math.round(word(e).top - box(e).top), Math.round(word(e).top - box(e.querySelector('.pg-cue')).bottom)].join())};
      });
      t(n + '十五条排成一行，未展开的等宽', look.count === 15 && look.line === 1 && look.spread < 1.5 && look.strip >= 44 && look.wide > look.strip * 3 && look.slides === (width === 390) && look.over <= 0, look);
      t(n + '底图按原比例铺满', !look.photo.length, look.photo); t(n + '图标与竖排文字居中，不裁切', !look.off.length, look.off);
      t(n + '竖排标题从同一高度写起', new Set(look.starts).size === 1 && Number(look.starts[0].split(',')[1]) >= 8, look.starts);
      const missed = [];
      for (const [i, x, y] of [[4, .1, .97], [9, .9, .02], [14, .5, .5], [12, .1, .3], [7, .9, .75], [1, .5, .1], [0, .05, .9]]) {  // 边角、图标、空白处都能点
        const panel = p.locator('.pg-panel').nth(i); await panel.scrollIntoViewIfNeeded(); await settle();
        const r = await panel.boundingBox(); await p.mouse.click(r.x + r.width * x, r.y + r.height * y);
        await p.waitForFunction(i => document.querySelectorAll('.pg-panel')[i].querySelector('[aria-current]'), i, {timeout: 1000}).catch(() => missed.push(i)); await settle();
        const fit = await p.evaluate(i => { const e = document.querySelectorAll('.pg-panel')[i].getBoundingClientRect(), r = document.querySelector('.pg-stage .sd-rail').getBoundingClientRect(); return e.left >= r.left - 1 && e.right <= r.right + 1; }, i);
        if (!fit) missed.push([i, '没有完整露出']);
      }
      t(n + '整条都能点', !missed.length, missed);
      const bad = [];
      for (let i = 14; i >= 0; i--) {
        const tile = p.locator('.pg-panel').nth(i); await tile.scrollIntoViewIfNeeded(); await tile.click(); await settle();
        // 清单的开头在视野里，或整份清单都在视野里
        const seen = await p.waitForFunction(() => { const r = document.querySelector('.sd-section:not([data-sd-skip])').getBoundingClientRect(); return r.top > 0 && (r.top < innerHeight * .62 || r.bottom <= innerHeight); }, null, {timeout: 1500}).then(() => true, () => false);
        const r = await p.evaluate(i => {
          const tile = document.querySelectorAll('.pg-panel')[i], open = [...document.querySelectorAll('.sd-section:not([data-sd-skip])')], s = open[0], list = s.querySelector('.pg-list'), tasks = [...list.children], box = e => e.getBoundingClientRect();
          return {one: open.length === 1 && s.querySelector('h3').textContent === tile.querySelector('a').textContent, total: tasks.filter(e => e.offsetParent).length === parseInt(s.querySelector('.pg-total').textContent), columns: new Set(tasks.map(e => Math.round(box(e).left))).size,
            wide: Math.abs(box(list).width - box(document.querySelector('.pg-stage')).width) < 2, flows: [list, s, s.parentNode].every(e => getComputedStyle(e).overflowY === 'visible'), lit: [...document.querySelectorAll('.pg-panel a')].filter(e => getComputedStyle(e).boxShadow.includes('rgb(255, 106, 19)')).length === 1 && getComputedStyle(tile.querySelector('a')).boxShadow.includes('rgb(255, 106, 19)'),
            tile: box(tile).bottom > 0, dialog: !!document.querySelector('.pg-dialog'), hash: decodeURIComponent(location.hash.slice(1)) === s.id};
        }, i);
        if (!r.one || !r.total || r.columns !== (width === 390 ? 1 : 2) || !r.wide || !r.flows || !r.lit || !seen || r.dialog || !r.hash || width === 1440 && !r.tile) bad.push([i, seen, r]);
      }
      t(n + '点一张就在下方整宽展开', !bad.length, bad.slice(0, 2));
      await p.evaluate(() => history.back()); await p.waitForTimeout(300);
      t(n + '后退回到前一张', await p.locator('.pg-panel').nth(1).locator('[aria-current]').count() === 1);
      const hint = await p.locator('.td2-query-search').evaluate(el => {
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = getComputedStyle(el).font;
        return {label: el.placeholder, text: ctx.measureText(el.placeholder).width, width: el.clientWidth};
      });
      t(n + '任务搜索提示完整可见', hint.label === '任务、活动或目标 · 拼音或首字母' && hint.width >= hint.text + 16, hint);
      await p.fill('.td2-query-search', 'baigong'); await p.waitForTimeout(400);
      const find = await p.evaluate(() => ({tasks: [...document.querySelectorAll('.pg-task')].filter(e => e.offsetParent).length, wall: !!document.querySelector('.pg-stage').offsetParent, top: document.querySelector('.pg-task:not([hidden])').getBoundingClientRect().top}));
      t(n + '搜索直接列出命中的任务', find.tasks > 0 && !find.wall && find.top < 500, find);
      await p.fill('.td2-query-search', ''); await p.waitForTimeout(400);
      t(n + '清空后回到所选的一张', await p.locator('.pg-stage').isVisible() && await p.locator('.pg-panel').nth(1).locator('[aria-current]').count() === 1);
      await p.goto(url('commendations')); await p.goto(url('index') + '#nz-liberation-3'); await p.waitForTimeout(700);
      const deep = await p.evaluate(() => { const r = document.getElementById('nz-liberation-3').getBoundingClientRect(); return {in: r.height > 0 && r.top >= 0 && r.bottom <= innerHeight, lit: document.querySelector('.pg-panel [aria-current]')?.textContent}; });
      t(n + '链接指到一项任务', deep.in && deep.lit === '解放', deep);
      t(n + '无脚本错误', !p.errors.length, p.errors.slice(0, 3));
      await close(p);
    });

    // 切换分类时的淡入，减少动态效果时没有
    for (const motion of ['no-preference', 'reduce']) jobs.push(() => alone(async from => {
      const p = await open('index', {from, reducedMotion: motion}), run = i => p.evaluate(i => { const a = document.querySelectorAll('.sd-rail a')[i]; a.click(); return document.getAnimations().filter(x => x.effect.target.closest('.sd-section') && x.effect.getTiming().duration === 115).length; }, i);
      const one = await run(3); await p.goto(url('commendations')); await p.waitForTimeout(500); const two = await run(2);
      t(`切换淡入 ${motion}`, motion === 'reduce' ? !one && !two : one === 2 && two === 2, [one, two]);
      await close(p);
    }, {'ui.prefersReducedMotion': motion === 'reduce' ? 1 : 0}));

    for (const width of [1440, 1024, 390]) jobs.push(async () => {  // 功勋卡片
      const p = await open('commendations', {viewport: {width, height: 900}});
      const all = [];
      for (const hash of await p.evaluate(() => [...document.querySelectorAll('.sd-section')].filter(s => s.querySelector('[data-kind="medal"]')).map(s => s.id))) {
        await p.evaluate(h => { location.hash = h; }, hash); await p.waitForTimeout(250);
        all.push(...await p.evaluate(() => [...document.querySelectorAll('[data-kind="medal"] > .pg-item')].filter(e => e.offsetParent).map(e => {
          const m = e.querySelector('.pg-main'), r = m.getBoundingClientRect(), box = q => m.querySelector(q)?.getBoundingClientRect(), h = box('h4'), s = box('.pg-score');
          const texts = [...m.querySelectorAll('h4, p')], hint = m.querySelector('.pg-hint'), rules = e.querySelectorAll('.pg-more .pg-lines li').length, brief = m.querySelector('.pg-brief');
          return {name: m.querySelector('h4').textContent, title: Math.round(h.left - r.left), score: Math.round(r.right - s.right), cut: m.scrollHeight > m.clientHeight + 1 || texts.some(x => x.getBoundingClientRect().bottom > r.bottom - 4 || x.scrollHeight > x.clientHeight + 2 && getComputedStyle(x).overflow !== 'visible' || getComputedStyle(x).webkitLineClamp !== 'none'),
            list: m.querySelectorAll('li').length, hint: hint ? Number(hint.textContent.match(/\d+/)[0]) : 0, rules, brief: !!brief, blank: !!m.querySelector('.pg-blank'), mask: getComputedStyle(m).maskImage !== 'none' || texts.some(x => getComputedStyle(x).maskImage !== 'none')};
        })));
      }
      const odd = f => all.filter(f).slice(0, 2);
      t(`功勋 ${width} 标题起始线一致`, all.length > 300 && all.some(x => x.blank) && new Set(all.map(x => x.title)).size === 1, [all.length, [...new Set(all.map(x => x.title))]]);
      t(`功勋 ${width} 分数贴右侧`, new Set(all.map(x => x.score)).size === 1 && all[0].score <= 28, [...new Set(all.map(x => x.score))]);
      t(`功勋 ${width} 文字不裁切`, !odd(x => x.cut || x.mask).length, odd(x => x.cut || x.mask));
      const listed = x => x.hint ? x.list || x.hint !== x.rules : x.rules > 1 || x.list !== x.rules;  // 没有主要求而只有一项时，这一项就是主要求
      t(`功勋 ${width} 卡片不列分项`, !odd(listed).length, odd(listed));
      const search = p.locator('#td2-page-actions .td2-query-search');
      t('功勋搜索提示 ' + width, await search.getAttribute('placeholder') === '功勋名称或要求 · 拼音或首字母');
      for (const term of ['zhunquedushurong', 'zqdsr']) {
        await search.fill(term);
        await p.waitForTimeout(400);
        t('功勋搜索 ' + term + ' ' + width, await p.locator('.pg-item:visible h4').filter({hasText:'准确度殊荣'}).count() === 1);
      }
      await p.fill('.td2-query-search', '披甲战士'); await p.waitForTimeout(400);
      await p.locator('.pg-item > .pg-main').filter({visible: true}).first().click(); await p.waitForTimeout(300);
      t(`功勋 ${width} 分项在浮层里`, await p.locator('.pg-dialog .pg-lines li').filter({visible: true}).count() === 6);
      t(`功勋 ${width} 无脚本错误`, !p.errors.length, p.errors.slice(0, 3));
      await close(p);
    });

    for (const width of [1440, 1024, 390]) jobs.push(async () => {  // 播放条：控制在上、字幕在下；展开的分类面板在它之上
      const p = await open('collectibles-comms', {viewport: {width, height: 900}, from: sound});
      await start(p, 1); await p.waitForSelector('.pg-dock .td2-radio[data-state="playing"]', {timeout: 6000}); await p.waitForTimeout(700);
      const order = () => p.evaluate(() => {
        const q = s => document.querySelector('.pg-dock ' + s).getBoundingClientRect(), wide = document.querySelector('.pg-dock .td2-radio').hasAttribute('data-script'), dock = q('.sd-play').top - document.querySelector('.pg-dock').getBoundingClientRect().top;
        const words = q(wide ? '.sd-script' : '.sd-caption');
        return {wide, top: Math.round(dock), below: ['.sd-play', '.sd-track', '.sd-toggle', '.pg-close', '.sd-title'].every(s => q(s).bottom <= words.top + 2), seen: words.height > 20 && words.bottom <= innerHeight + 1};
      });
      const small = await order(); await p.locator('.pg-dock .sd-toggle').click(); await p.waitForTimeout(500); const large = await order();
      t(`播放条 ${width} 控制在上字幕在下`, !small.wide && large.wide && small.below && large.below && small.seen && large.seen && small.top === large.top, [small, large]);
      const follow = await p.waitForFunction(() => { const s = document.querySelector('.pg-dock .sd-script'), c = s.querySelector('.sd-turn.is-current'); if (!c) return false; const r = c.getBoundingClientRect(), b = s.getBoundingClientRect(); return r.top >= b.top - 1 && r.top < b.bottom; }, null, {timeout: 4000}).then(() => true, () => false);
      t(`播放条 ${width} 全文跟随当前一句`, follow);
      await p.click('.pg-choose'); await p.waitForTimeout(200);
      const over = await p.evaluate(() => { const rail = document.querySelector('.sd-picker .sd-rail').getBoundingClientRect(), dock = document.querySelector('.pg-dock').getBoundingClientRect(), hits = [];
        for (let y = Math.max(dock.top, rail.top) + 4; y < Math.min(rail.bottom, innerHeight) - 4; y += 24) for (const x of [.05, .5, .8]) hits.push(!!document.elementFromPoint(rail.left + rail.width * x, y)?.closest('.sd-picker, .td2-query-controls'));
        return {points: hits.length, covered: hits.filter(x => !x).length}; });
      t(`播放条 ${width} 不盖住展开的分类`, over.points > 5 && !over.covered, over);
      await close(p);
    });
    for (const motion of ['no-preference', 'reduce']) for (const width of [1440, 1024, 390]) jobs.push(() => alone(async from => {  // 长名称：静止时从头写、右侧淡出，悬停或选中才滚动
      const p = await open('collectibles-comms', {from, reducedMotion: motion, viewport: {width, height: 900}}); await p.click('.pg-choose'); await p.mouse.move(2, 2); await p.waitForTimeout(400);
      const r = await p.evaluate(() => [...document.querySelectorAll('.sd-rail a')].map(a => { const w = a.querySelector('.pg-clip'), m = w.firstElementChild, over = m.offsetWidth - w.clientWidth;
        return {name: a.textContent, title: a.title === a.textContent, over, fade: getComputedStyle(w).maskImage !== 'none', still: !m.getAnimations().length && Math.abs(m.getBoundingClientRect().left - w.getBoundingClientRect().left) < 1, end: -parseFloat(a.style.getPropertyValue('--shift')) - over}; }));
      const long = r.filter(x => x.over > 0);
      t(`长名称 ${width} ${motion} 静止时从头显示`, r.every(x => x.title && x.still && x.fade === x.over > 0) && long.length >= 1 && long.length <= (width === 390 ? 5 : 2) && long.every(x => x.end >= 24), long);
      const link = p.locator('.sd-rail a', {hasText: '第 17 战术'}), runs = () => link.evaluate(a => a.querySelector('.pg-slide').getAnimations().length), moves = motion === 'reduce' ? 0 : 1;
      await link.scrollIntoViewIfNeeded(); await link.hover(); await p.waitForTimeout(150); const on = await runs(); await p.mouse.move(2, 2); await p.waitForTimeout(150); const off = await runs();
      await link.click(); await p.mouse.move(2, 2); await p.waitForTimeout(300); const chosen = await runs(); await p.click('.pg-choose'); await p.locator('.sd-rail a').first().click(); await p.click('.pg-choose'); await p.waitForTimeout(300); const left = await runs();
      t(`长名称 ${width} ${motion} 悬停或选中时滚动`, on === moves && off === 0 && chosen === moves && left === 0, [on, off, chosen, left]);
      await close(p);
    }, {'ui.prefersReducedMotion': motion === 'reduce' ? 1 : 0}));

    for (const width of [1440, 1024, 390]) jobs.push(async () => {  // 页头的搜索框：八页的位置与宽度相同，操作栏左侧为按钮，右侧为搜索框
      const p = await open('index', {viewport: {width, height: 900}}), seen = {}, wrong = [];
      const head = () => p.evaluate(() => { const box = s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }, search = box('#td2-page-actions > .td2-query-search'), copy = box('#td2-page-actions > button'), title = box('#firstHeading h1'), rail = document.querySelector('.pg-cards > .sd-picker');
        return {search, copy, title, actions: box('#td2-page-actions'), count: document.querySelectorAll('.td2-query-search').length, picker: rail ? Math.round(rail.getBoundingClientRect().width - document.querySelector('.pg-cards').getBoundingClientRect().width) : 0, bar: [...document.querySelectorAll('.td2-query-controls')].some(e => e.offsetParent), over: document.documentElement.scrollWidth - innerWidth}; });
      const aligned = r => r.copy[0] === r.title[0] && r.copy[1] === r.actions[1] && r.copy[1] >= r.title[1] + r.title[3] &&
        Math.abs(r.search[0] + r.search[2] - r.actions[0] - r.actions[2]) <= 1 &&
        (r.search[1] === r.copy[1] ? r.search[0] >= r.copy[0] + r.copy[2] + 8 :
          width === 390 && r.search[1] >= r.copy[1] + r.copy[3] + 8);
      const eight = PAGES.filter(x => x !== 'collectibles-comms-jtf');  // 单个分类的子页标题更长，窄屏会折行
      for (const page of eight) {
        await p.goto(url(page)); await p.waitForTimeout(450); const r = await head();
        // 页名可跨行，比较相对标题底边的间距，以及搜索框的横坐标与尺寸。
        const gap = r.actions[1] - r.title[1] - r.title[3];
        seen[[r.search[0], r.search[1] - r.actions[1], r.search[2], r.search[3]].join()] = page;
        if (r.count !== 1 || r.bar || r.picker || r.over > 0 || Math.abs(gap - 10) > 1 || !aligned(r) || r.search[3] !== r.copy[3]) wrong.push([page, r]);
      }
      t(`页头 ${width} 八页的搜索框一致`, eight.length === 8 && Object.keys(seen).length === 1 && !wrong.length, [seen, wrong.slice(0, 2)]);
      // 灰机皮肤在页头里另有指示器、修改记录，管理员还有编辑按钮
      await p.goto(url('collectibles-foundfootage')); await p.waitForTimeout(500); const plain = await head();
      const live = await p.evaluate(() => { const h = document.getElementById('firstHeading'), a = document.getElementById('td2-page-actions');
        h.insertAdjacentHTML('afterbegin', '<div class="huiji-indicator-box pull-right"><div class="mw-indicator"></div></div>'); h.querySelector('h1').insertAdjacentHTML('afterend', '<div id="contentSub"><div id="mw-content-subtitle">修改记录</div></div>');
        const sub = document.getElementById('contentSub').getBoundingClientRect(), act = a.getBoundingClientRect(), title = h.querySelector('h1').getBoundingClientRect(); return {sub: act.top >= sub.bottom && sub.top >= title.bottom && Math.abs(sub.left - title.left) < 1}; });
      const same = await head(); await p.evaluate(() => { for (const x of ['编辑表单', '编辑源码']) { const l = document.createElement('a'); l.href = '#'; l.textContent = x; document.getElementById('td2-page-actions').append(l); } }); const admin = await head();
      t(`页头 ${width} 适合灰机的页头`, live.sub && [plain, same, admin].every(aligned) &&
        same.search[0] === plain.search[0] && same.search.slice(2).join() === plain.search.slice(2).join() &&
        same.title.join() === plain.title.join() && admin.over <= 0 && admin.search[2] >= 140 &&
        (width === 390 ? admin.search[1] > admin.copy[1] : admin.search[1] === admin.copy[1]), [live, plain, same, admin]);
      await p.goto(url('collectibles-artifacts')); await p.waitForTimeout(500);
      t('收藏品搜索提示 ' + width, await p.locator('.td2-query-search').getAttribute('placeholder') === '收藏品名称 · 拼音或首字母');
      await p.fill('.td2-query-search', 'huashengdun'); await p.waitForTimeout(400);
      const find = await p.evaluate(() => ({text: document.querySelector('.td2-query-status').innerText, shown: document.querySelector('.td2-query-status').offsetHeight > 0, focus: document.activeElement.className, items: [...document.querySelectorAll('.pg-item')].filter(e => e.offsetParent).length}));
      await p.fill('.td2-query-search', ''); await p.waitForTimeout(300);
      t(`页头 ${width} 搜索与命中数量`, find.shown && /^显示 \d+ \/ \d+/.test(find.text) && find.items > 0 && find.items === parseInt(find.text.match(/\d+/)[0]) && find.focus === 'td2-query-search' && !await p.locator('.td2-query-status').isVisible(), find);
      // 展开的面板：各行的列对齐，按钮与最后一列之间留有间距
      await p.goto(url('collectibles-comms')); await p.waitForTimeout(500);
      const grid = () => p.evaluate(() => { const k = document.querySelector('.pg-choose'), q = document.createRange(); q.selectNodeContents(k); const rows = {}, links = [...document.querySelectorAll('.sd-rail a')].filter(a => a.offsetParent);
        for (const a of links) { const r = a.getBoundingClientRect(); (rows[Math.round(r.top)] = rows[Math.round(r.top)] || []).push([r.left, r.width].map(x => x.toFixed(1)).join('/')); }
        const full = Object.values(rows), most = full.reduce((a, b) => b.length > a.length ? b : a); return {rows: full.length, columns: most.length, off: full.filter(r => r.join() !== most.slice(0, r.length).join()).length, gap: q.getBoundingClientRect().left - Math.max(...links.map(a => a.getBoundingClientRect().right)), first: most.join()}; });
      const shut = await grid(); await p.click('.pg-choose'); await p.waitForTimeout(200); const wide = await grid();
      t(`分类栏 ${width} 上下各行对齐`, wide.rows > 9 && !wide.off && wide.first === shut.first && wide.columns === (width === 390 ? 2 : width === 1024 ? 5 : 6), [shut, wide]);
      t(`分类栏 ${width} 与展开按钮有间距`, shut.gap >= 16 && wide.gap >= 16, [shut.gap, wide.gap]);
      t(`页头 ${width} 无脚本错误`, !p.errors.length, p.errors.slice(0, 3));
      await close(p);
    });
    for (const width of [1440, 390]) jobs.push(async () => {  // 播放条只留关闭与字幕等功能
      const p = await open('collectibles-comms', {from: sound, viewport: {width, height: 900}});
      await start(p, 1); await p.waitForTimeout(1200);
      const names = await p.locator('.pg-dock button').filter({visible: true}).evaluateAll(b => b.map(x => x.getAttribute('aria-label') || x.textContent.trim()));
      t(`播放条 ${width} 没有上一条与下一条`, names.length > 2 && !names.some(x => /上一|下一/.test(x)) && names.includes('关闭播放条'), names);
      await close(p);
    });

    for (const width of [1440, 1024, 390]) jobs.push(() => alone(async from => {  // 视频播放器
      const p = await open('collectibles-foundfootage', {from, viewport: {width, height: width === 390 ? 844 : 900}}), n = `视频 ${width} `;
      const parts = []; p.on('response', r => /\.webm$/.test(r.url()) && parts.push([r.status(), r.headers()['content-range'], r.headers()['content-type']]));
      const get = () => p.evaluate(() => { const b = document.querySelector('.pg-dialog .pg-film'), m = b.querySelector('video'); return {state: b.dataset.state, at: m.currentTime, length: m.duration, volume: m.volume, muted: m.muted, w: m.videoWidth, full: document.fullscreenElement === b, caption: b.querySelector('.pg-film-caption').textContent, error: m.error && m.error.message}; });
      const until = (f, arg) => p.waitForFunction(f, arg, {timeout: 9000}).then(() => true, () => false), is = s => until(s => document.querySelector('.pg-dialog .pg-film')?.dataset.state === s, s);
      const slide = async (name, to) => { const b = await p.locator('.pg-dialog ' + name).boundingBox(), y = b.y + b.height / 2, x = b.x + b.width * to; await p.mouse.move(b.x + 6, y); await p.mouse.down(); await p.mouse.move((b.x + x) / 2, y, {steps: 4}); await p.mouse.move(x, y, {steps: 4}); await p.mouse.up(); };
      await p.locator('.pg-main').nth(8).click(); await until(() => document.querySelector('.pg-dialog video')?.readyState > 0);
      const first = await get();
      t(n + '打开后显示图片等待播放', first.state === 'idle' && Math.abs(first.length - 87) < 2 && await p.locator('.pg-film-start').isVisible(), first);
      const fits = await p.evaluate(() => { const c = document.querySelector('.pg-dialog').clientWidth, v = document.querySelector('.pg-dialog video').getBoundingClientRect(); return {out: [...document.querySelectorAll('.pg-dialog .pg-film-bar > *')].filter(e => e.offsetParent).filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > c || r.bottom > innerHeight; }).length, rows: new Set([...document.querySelectorAll('.pg-dialog .pg-film-bar button')].filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().top))).size, ratio: v.width / v.height}; });
      t(n + '控制条完整、画面 16:9', !fits.out && fits.rows === 1 && Math.abs(fits.ratio - 16 / 9) < .02, fits);
      await p.click('.pg-film-start');
      t(n + '播放', await is('playing') && await until(() => document.querySelector('.pg-dialog video').currentTime > .6), await get());
      await p.click('.pg-film-play'); const held = await is('paused'), a = (await get()).at; await p.waitForTimeout(350);
      t(n + '暂停', held && (await get()).at === a, [a, await get()]);
      await slide('.pg-film-seek', .5); await until(() => !document.querySelector('.pg-dialog video').seeking); let s = await get();
      t(n + '暂停时拖到一半', s.state === 'paused' && Math.abs(s.at / s.length - .5) < .04, s);
      await p.click('.pg-film-play'); await is('playing'); await slide('.pg-film-seek', .2); await is('playing'); await p.waitForTimeout(500); s = await get();
      t(n + '播放时往回拖', s.state === 'playing' && Math.abs(s.at / s.length - .2) < .05, s);
      t(n + '服务按范围返回', parts.length && parts.every(x => (x[0] === 206 || x[0] === 200) && x[2] === 'video/webm') && parts.some(x => x[0] === 206 && x[1]), parts.slice(0, 3));
      await p.locator('.pg-dialog .pg-jump').nth(3).click(); await p.waitForTimeout(600); s = await get();
      const line = await p.evaluate(() => { const l = document.querySelectorAll('.pg-dialog .pg-line')[3]; return {at: Number(l.dataset.at), on: l.classList.contains('is-current')}; });
      t(n + '点字幕跳到该句', Math.abs(s.at - line.at) < 2 && line.on && s.caption, [s, line]);
      if (await p.locator('.pg-film-volume').isVisible()) { await slide('.pg-film-volume', .4); s = await get(); t(n + '音量', Math.abs(s.volume - .4) < .08 && !s.muted, s); }
      await p.click('.pg-film-mute'); const quiet = (await get()).muted; await p.click('.pg-film-mute');
      t(n + '静音与恢复', quiet && !(await get()).muted);
      await p.click('.pg-film-subtitles'); const off = !await p.locator('.pg-film-caption').isVisible(); await p.click('.pg-film-subtitles');
      t(n + '字幕开关', off && await p.locator('.pg-film-subtitles').getAttribute('aria-pressed') === 'true');
      await p.click('.pg-film-full'); const big = await until(() => document.fullscreenElement?.matches('.pg-film')); await p.waitForTimeout(400);
      const size = await p.evaluate(() => { const r = document.fullscreenElement.getBoundingClientRect(); return [r.width, innerWidth, r.height, innerHeight, document.querySelector('.pg-film-full').getAttribute('aria-label')]; });
      t(n + '全屏铺满', big && Math.abs(size[0] - size[1]) < 1 && Math.abs(size[2] - size[3]) < 1 && size[4] === '退出全屏', size);
      await p.mouse.move(200, 200); await p.click('.pg-film-full');
      t(n + '退出全屏后浮层仍在', await until(() => !document.fullscreenElement) && await p.locator('.pg-dialog').isVisible() && (await get()).state === 'playing');
      await p.locator('.pg-dialog > .pg-next').click(); await until(() => document.querySelector('.pg-dialog video')?.readyState > 0); s = await get();
      t(n + '下一段从头等待并沿用音量', s.state === 'idle' && s.at === 0 && await p.locator('video').count() === 1 && (width === 390 || Math.abs(s.volume - .4) < .08), s);
      await p.click('.pg-film-start'); await is('playing'); await p.locator('.pg-dialog > .pg-close').click(); await p.waitForTimeout(300);
      t(n + '关闭后停止并还原卡片', await p.locator('video, .pg-film-bar, .pg-jump').count() === 0 && await p.locator('.pg-item > .pg-more > .pg-film').count() === 17 && !await p.locator('.pg-dialog').isVisible());
      t(n + '无脚本错误', !p.errors.length, p.errors.slice(0, 3));
      await close(p);
    }));

    jobs.push(async () => {  // 17 段都能在浏览器里解出画面与声音
      const p = await open('collectibles-foundfootage');
      const r = await p.evaluate(async () => {
        const out = [], queue = [...document.querySelectorAll('.pg-film')];
        await Promise.all([1, 2, 3].map(async () => { for (let box; box = queue.shift();) {
          const m = document.createElement('video'), name = box.closest('.pg-item').querySelector('h4').textContent; m.muted = true; m.preload = 'auto';
          const got = await new Promise(done => { m.onerror = () => done(m.error.message || 'error'); m.onloadeddata = () => { m.currentTime = m.duration / 2; }; m.onseeked = () => done('ok'); setTimeout(() => done('timeout'), 12000); m.src = box.querySelector('a').href; });
          out.push([name, got, m.videoWidth, m.videoHeight, Math.abs(m.duration - box.dataset.duration) < .1]); m.removeAttribute('src'); m.load();
        } }));
        return out;
      });
      const bad = r.filter(x => x[1] !== 'ok' || x[2] !== 1280 || x[3] !== 720 || !x[4]);
      t('17 段视频都能载入并跳到中段', r.length === 17 && !bad.length, bad);
      await close(p);
    });
  }

  jobs.push(() => alone(async from => {  // 键盘与浮层
    const p = await open('collectibles-artifacts', {from});
    {
      await p.locator('.pg-main button').nth(1).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      t('回车打开浮层', await p.locator('.pg-dialog').isVisible());
      await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200);
      t('方向键翻页', (await p.locator('.pg-at').textContent()).startsWith('3 /'), await p.locator('.pg-at').textContent());
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      const r = await p.evaluate(() => ({open: document.querySelector('.pg-dialog').open, chosen: document.querySelectorAll('.pg-item[data-open]').length, moved: document.querySelectorAll('.pg-dialog .pg-more').length, focus: document.activeElement.textContent, third: document.querySelectorAll('.pg-item h4')[2].textContent}));
      t('Esc 关闭并回到卡片', !r.open && !r.chosen && !r.moved && r.focus === r.third, r);
      await p.locator('.pg-main').first().click(); await p.waitForTimeout(300);
      t('鼠标打开浮层', await p.locator('.pg-dialog').isVisible());
      await p.mouse.click(20, 500); await p.waitForTimeout(300);
      t('点空白处关闭', !await p.locator('.pg-dialog').isVisible());
      await p.goto(url('collectibles-comms')); await p.waitForTimeout(500);
      const bar = () => p.evaluate(() => ({open: document.querySelector('.sd-picker').hasAttribute('data-open'), focus: document.activeElement.textContent, shown: !!document.activeElement.offsetParent}));
      await p.locator('.pg-choose').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); const moved = await bar();
      await p.keyboard.press('Escape'); const back = await bar();
      t('分类栏：回车展开，Tab 进入，Esc 收起', moved.open && ['政府', '国土战略局'].includes(moved.focus) && !back.open && back.focus === '展开', [moved, back]);
      await p.keyboard.press('Enter'); await p.locator('.sd-rail a', {hasText: '兰里报告'}).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200); const chosen = await bar();
      t('分类栏：回车选中后焦点留在原项', !chosen.open && chosen.focus === '兰里报告' && chosen.shown, chosen);
      await p.locator('.pg-choose').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Shift+Tab'); t('分类栏：焦点离开时收起', !(await bar()).open, await bar());
    }
    await (async () => {  // 播放器的按键
      await p.goto(url('collectibles-foundfootage')); await p.waitForTimeout(500);
      const at = () => p.locator('.pg-dialog video').evaluate(m => m.currentTime), page = () => p.locator('.pg-at').textContent(), state = () => p.locator('.pg-dialog .pg-film').getAttribute('data-state');
      await p.locator('.pg-main button').nth(1).focus(); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelector('.pg-dialog video')?.readyState > 0);
      await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
      t('播放前方向键翻页', (await page()).startsWith('3 /'), await page());
      await p.keyboard.press(' '); await p.waitForFunction(() => document.querySelector('.pg-dialog .pg-film').dataset.state === 'playing');
      const before = await at(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500); const after = await at();
      t('播放后方向键快进五秒', after - before > 4.5 && after - before < 8 && (await page()).startsWith('3 /'), [before, after]);
      await p.keyboard.press('m'); t('M 静音', await p.locator('.pg-dialog video').evaluate(m => m.muted)); await p.keyboard.press('m');
      await p.keyboard.press(' '); await p.waitForTimeout(300); t('空格暂停', await state() === 'paused', await state());
      await p.keyboard.press('f'); t('F 全屏', await p.waitForFunction(() => !!document.fullscreenElement, null, {timeout: 4000}).then(() => true, () => false));
      await p.waitForTimeout(400); await p.keyboard.press('f'); t('全屏里按键仍有效', await p.waitForFunction(() => !document.fullscreenElement, null, {timeout: 4000}).then(() => true, () => false)); await p.waitForTimeout(300);
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      t('Esc 关闭播放器', !await p.locator('.pg-dialog').isVisible() && await p.locator('video').count() === 0);
    })();
    t('键盘无脚本错误', !p.errors.length, p.errors.slice(0, 3));
    await close(p);
  }));

  jobs.push(async () => {  // 无脚本：全部内容可读
    for (const width of [1440, 390]) {
      const p = await open('index', {javaScriptEnabled: false, viewport: {width, height: 900}});
      for (const page of ['index', 'commendations', 'collectibles-artifacts', 'collectibles-comms-jtf']) {
        await p.goto(url(page)); await p.waitForTimeout(300);
        const all = await p.locator(unit(page)).count(), shown = await p.locator(unit(page) + ':visible').count();
        t(`无脚本 ${page} ${width} 全部写出`, all > 0 && all === shown, [all, shown]);
        if (page !== 'commendations') t(`无脚本 ${page} ${width} 正文可见`, await p.locator('.pg-item p, .pg-task p, .sd-said').filter({visible: true}).count() > 5);
      }
      {
        await p.goto(url('collectibles-foundfootage')); await p.waitForTimeout(300);
        const films = p.locator('.pg-film-file a[href$=".webm"]').filter({visible: true});
        t(`无脚本 ${width} 视频是文件链接`, await films.count() === 17 && await films.first().textContent() === '播放视频', await films.count());
      }
      await close(p);
    }
  });
  const run = job => job().catch(e => failed.push(e.message.split('\n').slice(0, 9).join(' ')));
  const [part, shares] = (process.env.PART || "1/1").split("/").map(Number), queue = jobs.filter((_, i) => i % shares === part - 1);  // PART=1/2 只跑一半
  await Promise.all(Array.from({length: 4}, async () => { while (queue.length) await run(queue.shift()); }));
  t('各页当前分类的写法相同', Object.keys(looks).length === 1, looks);
  t('折叠与不折叠的分类栏格子相同', Object.keys(cells).length > 10 && Object.values(cells).every(x => Object.keys(x).length === 1), Object.entries(cells).filter(x => Object.keys(x[1]).length > 1));
}

(async () => {
  const browser = await launch();
  try { await main(browser); } finally { await browser.close(); }
  failed.forEach(x => console.log('FAIL', x));
  console.log(`Chrome progress: ${passed} passed, ${failed.length} failed`);
  process.exitCode = failed.length ? 1 : 0;
})();
