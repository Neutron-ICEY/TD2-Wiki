'use strict';
// Run with tools.progress.preview --check topic-integration, against an asset-backed preview.
const assert = require('node:assert/strict');
const {launchChrome} = require('../tools/chrome.cjs');
const media = Object.values(require('../data/progress/videos.json'));
const collections = require('../data/progress/collections.json');
const sheets = ['TD2Topic.css', 'TD2Comms.css', 'TD2Picker.css', 'TD2Progress.css', 'TD2Map.css'];
const points = require('../data/map/locations.json');
const recordings = require('../data/progress/recordings.json');
const base = new URL(process.argv[2]);
assert.equal(base.hostname, '127.0.0.1');
const url = (page, hash='') => new URL(page + '.html' + hash, base).href;
const page = (p, name, hash) => p.goto(url(name, hash));
const movies = 'progress-collectibles-foundfootage';
const comms = 'progress-collectibles-comms';
const errors = [], checks = [];
function ok(name) { checks.push(name); console.log('PASS', name); }

async function withPage(browser, run, options={}) {
  const context = await browser.newContext({viewport:{width:1440,height:960}, locale:'zh-CN',
    timezoneId:'Asia/Shanghai', serviceWorkers:'block', ...options});
  try {
    const p = await context.newPage();
    p.setDefaultTimeout(11000);
    p.on('pageerror', e => errors.push(e.message));
    await require('./topic-offline.cjs')(context, base, errors);
    await run(p);
  } finally { await context.close(); }
}

async function slider(p, selector, value) {
  await p.locator(selector).evaluate((el, at) => {
    el.value = String(at);
    el.dispatchEvent(new Event('input', {bubbles:true}));
  }, value);
}

async function checkBilingual(lines, columns = false) {
  const pair = await lines.evaluateAll(nodes => nodes.map(node => {
    const {left, right, top, bottom} = node.getBoundingClientRect();
    return {lang: node.lang, text: node.textContent.trim(), left, right, top, bottom};
  }));
  assert.deepEqual(pair.map(row => row.lang), ['zh-CN', 'en']);
  assert(pair.every(row => row.text && row.right > row.left && row.bottom > row.top));
  const [zh, en] = pair;
  if (columns) assert(zh.right <= en.left && Math.abs(zh.top - en.top) < 1);
  else assert(zh.bottom <= en.top + 1);
}

async function films(p) {
  await page(p, movies);
  assert.equal(media.length, 17);
  assert.equal(await p.locator('.pg-main').count(), media.length);
  assert.equal(await p.locator('[data-season-section]').count(), 0);
  const seen = new Set(), ranges = new Set();
  p.on('response', response => {
    if (/\.webm$/.test(response.url()) && response.status() === 206 &&
        response.headers()['content-type'] === 'video/webm' && response.headers()['content-range']) {
      ranges.add(response.url().split('/').pop());
    }
  });
  const video = p.locator('.pg-dialog video');
  const turn = p.locator('.pg-dialog .pg-line');
  for (const clip of media) {
    await p.locator('#entry-' + clip.uid).click();
    await p.waitForFunction(() => document.querySelector('dialog video')?.readyState > 0);
    const info = await video.evaluate(v => [v.currentSrc.split('/').pop(), v.duration, v.videoWidth, v.videoHeight]);
    assert.equal(info[0], clip.file);
    assert(Math.abs(info[1] - Number(clip.duration)) < .05);
    assert.deepEqual(info.slice(2), [1280,720]);
    assert.equal(await turn.count(), clip.turns.length);
    assert(clip.turns.length > 0);
    const actual = await turn.evaluateAll(rows => rows.map(r => [r.dataset.at, r.dataset.until,
      r.querySelector('[lang="zh-CN"]').innerHTML, r.querySelector('[lang="en"]').innerHTML]));
    for (const [i, cue] of clip.turns.entries()) {
      assert.equal(+actual[i][0], +cue.at);
      assert.equal(+actual[i][1], +cue.stop);
      for (const [j, name] of ['zh','en'].entries()) {
        const decoded = await p.evaluate(text => {
          const div = document.createElement('div'); div.innerHTML = text; return div.innerHTML;
        }, cue[name]);
        assert.equal(actual[i][j+2], decoded, clip.file + ' ' + name + ' ' + i);
      }
    }
    await p.locator('.pg-film-start').click();
    await p.waitForFunction(() => {
      const v = document.querySelector('dialog video');
      return !v.paused && v.currentTime > .14 && v.getVideoPlaybackQuality().totalVideoFrames > 1;
    });
    await p.locator('.pg-film-play').click();
    await p.waitForFunction(() => document.querySelector('dialog video').paused);
    const cue = clip.turns.find(r => Number(r.stop) - Number(r.at) > .3);
    const nearStart = (+cue.at + +cue.stop) / 2;
    for (const seconds of [info[1] * .82, nearStart]) {
      await slider(p, '.pg-film-seek', seconds);
      await p.waitForFunction(at => {
        const v = document.querySelector('dialog video');
        return !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - at) < .06;
      }, seconds);
    }
    assert.equal(await p.locator('.pg-film-subtitles').getAttribute('aria-pressed'), 'true');
    await checkBilingual(p.locator('.pg-film-caption p[lang]:visible'));
    await checkBilingual(p.locator('.pg-dialog .pg-line.is-current p[lang]:visible'), true);
    await p.locator('.pg-dialog .pg-jump').last().click();
    await p.waitForFunction(at => {
      const v = document.querySelector('dialog video');
      return !v.seeking && !v.paused && v.currentTime >= at;
    }, Number(clip.turns.at(-1).at));
    const frames = await video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames);
    assert(frames > 1);
    const handle = await video.elementHandle();
    await p.locator('.pg-dialog .pg-close').click();
    await video.waitFor({state:'detached'});
    assert(await handle.evaluate(v => v.paused && !v.hasAttribute('src')));
    await handle.dispose();
    seen.add(info[0]);
    console.log('PLAY', clip.uid, info[0], info[1], clip.turns.length, 'cues', frames, 'decoded');
  }
  assert.equal(seen.size, media.length);
  assert.deepEqual(ranges, seen);
  ok('17 WebM files play, seek both ways, match native cues, show bilingual captions and transcripts, and release resources');
}

async function detach(p, selector) {
  await p.evaluate(selector => {
    const root = document.querySelector(selector);
    const placeholder = document.createComment('Article replacement');
    window.detached = {root, placeholder, audio:root.querySelector('.pg-dock audio'), video:root.querySelector('video')};
    root.replaceWith(placeholder);
  }, selector);
  await p.waitForFunction(() => !window.detached.root.hasAttribute('data-sd-ready'));
  const result = await p.evaluate(() => {
    const {root, audio, video} = window.detached;
    return {
      stopped: (!audio || audio.paused) && (!video || (video.paused && !video.hasAttribute('src'))),
      cleaned: !root.querySelector('.pg-dialog,.pg-dock,.pg-layer-all:is(button),.sd-play,.pg-plane'),
      busy: root.querySelectorAll('[data-busy]').length,
      searches: document.querySelectorAll('#td2-page-actions .td2-query-search').length,
      padding: document.body.style.paddingBottom,
      scroll: document.documentElement.style.scrollPaddingBottom
    };
  });
  assert.deepEqual(result, {stopped:true,cleaned:true,busy:0,searches:0,padding:'',scroll:''}, selector + ' cleanup');
}
async function restore(p, selector) {
  await p.evaluate(() => {
    const {root, placeholder} = window.detached;
    history.replaceState(history.state, '', location.pathname);
    placeholder.replaceWith(root);
    delete window.detached;
    for (let i=0; i<4; i++) document._td2BrandSetsRuntime.init(document);
  });
  await p.locator(selector + '[data-sd-ready]').waitFor({state:'attached'});
  assert.equal(await p.locator('#td2-page-actions .td2-query-search').count(), 1);
  assert.equal(await p.locator('[data-season-section]').count(), 0);
  assert.equal(await p.evaluate(() => typeof document._td2BrandSetsRuntime.initSeasonDetails), 'undefined');
}

const playing = p => p.waitForFunction(() => {
  const a = document.querySelector('.pg-dock audio');
  return a && !a.paused && a.currentTime > .08 && a.readyState >= 2;
});
async function radios(p) {
  await page(p, comms);
  const dock = p.locator('.pg-dock');
  const first = p.locator('.pg-item[data-spoken] .pg-main:visible').first();
  const next = p.locator('.pg-item[data-spoken]:not([data-open]):not(:has(> .td2-radio)) .pg-main:visible').first();
  assert.equal(await p.locator('[data-spoken]').count(), 914);
  await first.click();
  await playing(p);
  const a = await dock.locator('audio').elementHandle();
  await dock.locator('.sd-play').click();
  assert(await a.evaluate(a => a.paused));
  await slider(p,'.pg-dock .sd-seek',1.1);
  await p.waitForFunction(() => !document.querySelector('.pg-dock audio').seeking);
  assert(Math.abs(await a.evaluate(a => a.currentTime)-1.1) < .1);
  await checkBilingual(dock.locator('.sd-caption > :last-child p[lang]:not(.sd-next):visible'));
  await dock.locator('.sd-toggle').click();
  assert(await dock.locator('.sd-script').isVisible());
  assert(await dock.locator('.sd-caption').isHidden());
  await checkBilingual(dock.locator('.sd-turn').first().locator('.sd-said[lang]:visible'), true);
  assert(await dock.locator('.sd-script br').count() > 0);
  const transcript = await dock.locator('.sd-line').first().textContent();
  assert(transcript.includes('现在状况到底怎样'));
  await dock.locator('.sd-toggle').click();
  assert(await dock.locator('.sd-script').isHidden());
  await checkBilingual(dock.locator('.sd-caption > :last-child p[lang]:not(.sd-next):visible'));
  const uid = (await next.getAttribute('id')).slice('entry-'.length);
  const response = p.waitForResponse(r => r.url().endsWith('?action=render') && r.status()===200);
  await next.click();
  await response;
  await playing(p);
  const live = dock.locator('.sd-caption > :last-child');
  await checkBilingual(live.locator('p[lang]:not(.sd-next):visible'));
  assert.match(await live.locator('[lang=en]').innerText(), /be terrible\./);
  assert(await dock.locator('.sd-turn').first().locator('[lang=en] br').count() > 0);
  assert((await dock.locator('audio').evaluate(el=>el.currentSrc)).endsWith('/'+recordings[uid].file));
  assert(await a.evaluate(a=>a.paused));
  await a.dispose();
  assert.equal(await p.locator('audio').evaluateAll(nodes=>nodes.filter(n=>!n.paused).length),1);
  await detach(p,'[data-progress]');
  await restore(p,'[data-progress]');
  assert.equal(await p.locator('.pg-dock').count(),1);
  assert.equal(await p.locator('.td2-radio .sd-play').count(),2);
  await first.click();
  await playing(p);
  await dock.locator('.pg-close').click();
  await dock.waitFor({state:'hidden'});
  await p.waitForFunction(() => !document.body.style.paddingBottom);
  assert(await p.locator('audio').evaluateAll(nodes => nodes.every(n=>n.paused)));
  ok('Local and lazy audio, seek, bilingual captions and transcripts, preserved line breaks, single playback and remount');
}

async function lateAudio(p) {
  // TimedMediaHandler can supply the native player after a recording has moved to the dock.
  await p.route(u => u.href === url(comms) || u.search === '?action=render', async route => {
    const response = await route.fetch();
    const pending = route.request().url() === url(comms) ? '<audio></audio>' : '';
    const body = (await response.text()).replace(/<audio\b[^>]*>[\s\S]*?<\/audio>/g, pending + '<template>$&</template>');
    await route.fulfill({response, body});
  });
  await page(p, comms);
  const dock = p.locator('.pg-dock');
  const entries = p.locator('.pg-item[data-spoken] .pg-main:visible');
  const toggle = dock.locator('.sd-toggle');
  async function supplyAudio(expanded) {
    const placeholder = dock.locator('.sd-player template');
    await placeholder.waitFor({state:'attached'});
    assert.equal(await dock.locator('.sd-play').count(), 0);
    assert.equal(await dock.locator('.sd-script').isVisible(), expanded);
    await placeholder.evaluate(node => node.parentElement.replaceChildren(document.importNode(node.content, true)));
    await toggle.waitFor();
  }
  assert.equal(await p.locator('.pg-item > .td2-radio[data-reading] .sd-player template').count(), 1);
  await entries.first().click();
  await supplyAudio(false);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert(await dock.locator('.sd-script').isHidden());
  await playing(p);
  await p.locator('.pg-item[data-open][data-state="playing"]').waitFor();
  await checkBilingual(dock.locator('.sd-caption > :last-child p[lang]:not(.sd-next):visible'));
  await toggle.click();
  assert(await dock.locator('.sd-script').isVisible());
  await entries.nth(1).click();
  await supplyAudio(true);
  await playing(p);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await checkBilingual(dock.locator('.sd-turn').first().locator('.sd-said[lang]:visible'), true);
  await dock.locator('.sd-play').click();
  await p.locator('.pg-item[data-open][data-state="paused"]').waitFor();
  await dock.locator('audio').evaluate(a => a.replaceWith(a.cloneNode(true)));
  await p.locator('.pg-item[data-open][data-state="idle"]').waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert(await dock.locator('audio').evaluate(a => a.paused));
  await toggle.click();
  await entries.nth(2).click();
  await dock.locator('.sd-player template').waitFor({state:'attached'});
  await dock.locator('.pg-close').click();
  const third = entries.nth(2).locator('..');
  assert.equal(await third.locator('.sd-script').getAttribute('hidden'), null);
  await third.locator('template').evaluate(node => node.replaceWith(document.importNode(node.content, true)));
  await third.locator('.sd-toggle').waitFor({state:'attached'});
  assert(await third.locator('audio').evaluate(a => a.paused));
  assert(await dock.isHidden());
  const link = '#' + await entries.first().getAttribute('id');
  await p.goto('about:blank');
  await page(p, comms, link);
  await supplyAudio(false);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert(await dock.locator('audio').evaluate(a => a.paused && !a.currentTime));
  ok('Late native audio on index and lazy recording, collapsed bilingual captions, remembered transcript and playback state');
}

async function interruption(p) {
  await page(p, comms);
  const lazy = p.locator('.pg-item[data-spoken]:not([data-open]):not(:has(> .td2-radio)) .pg-main:visible').first();
  let release;
  const block = new Promise(done => release = done);
  const pending = p.waitForRequest(r => r.url().endsWith('?action=render'));
  await p.route('**/*?action=render', async r => { await block; await r.continue(); },{times:1});
  await lazy.click();
  await pending;
  assert.equal(await p.locator('[data-busy]').count(),1);
  try {
    await detach(p, '[data-progress]');
    await restore(p, '[data-progress]');
  } finally { release(); }
  assert.equal(await p.locator('.pg-failed,.pg-dock audio,[data-busy]').count(), 0);
  await p.route('**/*?action=render', r => r.fulfill({status:503,body:'Unavailable'}), {times:1});
  const target = await lazy.locator('h4 a').getAttribute('href');
  await lazy.click();
  const fallback = p.locator('.pg-dock .pg-failed a');
  await fallback.waitFor();
  assert.equal(await fallback.evaluate(a=>a.href), new URL(target, p.url()).href);
  await p.locator('.pg-dock .pg-close').click();
  await lazy.click();
  await playing(p);
  assert.equal(await p.locator('.pg-failed').count(),0);
  ok('Abort pending fragment, 503 fallback to the named subpage and successful retry');
}

async function filmReplacement(p) {
  await page(p, movies);
  await p.locator('.pg-main').first().click();
  await p.locator('.pg-film-start').click();
  await p.waitForFunction(() => document.querySelector('dialog video')?.currentTime > .1);
  await detach(p,'[data-progress]');
  await restore(p,'[data-progress]');
  assert.equal(await p.locator('.pg-dialog').count(),1);
  assert.equal(await p.locator('video').count(),0);
  await p.locator('.pg-main').first().click();
  assert.equal(await p.locator('.pg-film-start').count(),1);
  assert.equal(await p.locator('.pg-film-subtitles[aria-pressed="true"]').count(),1);
  await p.keyboard.press('Escape');
  await p.locator('.pg-dialog video').waitFor({state:'detached'});
  ok('Replace a playing video modal and reopen it with one set of controls');
}

async function mapCopy(p) {
  const target = points.find(point=>point.layer==='polar-light-bounties');
  const hash = '#region='+target.region+'&layer=polar-light-bounties&id='+target.uid+'&past=1';
  await p.addInitScript(() => {
    Object.defineProperty(navigator,'clipboard',{value:{writeText(value) {
      window.copied = value;
      return Promise.resolve();
    }}});
  });
  await page(p,'map',hash);
  await p.locator('.pg-spot-card:visible').waitFor();
  assert((await p.locator('.pg-spot-card').innerText()).includes(target.name));
  assert.equal(new URL(p.url()).hash,hash);
  const copy = p.getByRole('button',{name:'复制链接',exact:true});
  await copy.click();
  await p.waitForFunction(()=>!!window.copied);
  const shared = new URL(await p.evaluate(()=>window.copied));
  assert.equal(shared.hash,hash);
  assert(!/zoom|scale|offset/.test(shared.href));
  await p.locator('.pg-in').click();
  assert.equal(new URL(p.url()).hash,hash);
  for (let i=0;i<3;i++) {
    await detach(p,'[data-map]');
    await restore(p,'[data-map]');
    assert.equal(await p.locator('.pg-spot').count(),696);
    assert.equal(await p.locator('.pg-plane').count(),1);
    assert.equal(await p.locator('button.pg-layer-all').count(),1);
    assert.equal(await p.locator('button.pg-layer-all').getAttribute('aria-pressed'),'mixed');
    await p.locator('button.pg-layer-all').evaluate(el=>el.click());
    assert.equal(await p.locator('button.pg-layer-all').getAttribute('aria-pressed'),'true');
    await p.locator('button.pg-layer-all').evaluate(el=>el.click());
    assert.equal(await p.locator('button.pg-layer-all').getAttribute('aria-pressed'),'false');
    await p.locator('button.pg-layer-all').evaluate(el=>el.click());
    assert.equal(await p.locator('button.pg-layer-all').getAttribute('aria-pressed'),'true');
    await p.evaluate(value => {location.hash = value;},hash);
    await p.locator('.pg-spot-card:visible').waitFor();
    assert((await p.locator('.pg-spot-card').innerText()).includes(target.name));
  }
  ok('Map copy retains region, layer, point and history, excludes zoom, then survives three remounts');
}

async function mapRollover(p) {
  const target = points.find(point=>point.layer==='polar-light');
  const region = '#region='+target.region+'&layer=';
  const active = region+target.layer+'&id='+target.uid;
  const initial = await page(p,'map',region+'all');
  const [start,finish] = await p.evaluate(html=>{
    const source = new DOMParser().parseFromString(html,'text/html');
    const layer = source.querySelector('[data-layer="polar-light"][data-finish]');
    return [Number(layer.dataset.start), Number(layer.dataset.finish)];
  },await initial.text());
  assert(start>0 && finish>start);
  await p.addInitScript(t=>{
    window.now = Number(sessionStorage.getItem('rollover-time')) || t;
    const now = ()=>window.now*1000;
    Object.defineProperty(Date,'now',{get:()=>now,set(){}});
    Object.defineProperty(navigator,'clipboard',{value:{writeText(value) {
      window.copied = value;
      return Promise.resolve();
    }}});
  },start-1);
  const tick = time=>p.evaluate(t=>{
    sessionStorage.setItem('rollover-time',String(t));
    window.now = t;
    document.dispatchEvent(new Event('visibilitychange'));
  },time);
  const count = async()=>Number.parseInt(await p.locator('.pg-map-bar .pg-total').textContent(),10);
  const card = p.locator('.pg-spot-card');
  await p.reload();
  await p.locator('.pg-marks button').first().waitFor();
  const before = await count();
  await tick(start);
  assert.equal(await count(),before+23);
  await tick(finish-1);
  await p.evaluate(hash=>{location.hash=hash},active);
  await card.waitFor({state:'visible'});
  assert.equal(await count(),20);
  const historyLength = await p.evaluate(()=>history.length);
  await tick(finish);
  await card.waitFor({state:'hidden'});
  assert.equal(await count(),0);
  assert.equal(await p.evaluate(()=>history.length),historyLength);
  assert.equal(new URL(p.url()).hash,region+'none');
  await p.getByRole('button',{name:'复制链接',exact:true}).click();
  await p.waitForFunction(()=>!!window.copied);
  assert.equal(new URL(await p.evaluate(()=>window.copied)).hash,region+'none');
  await p.reload();
  await p.locator('.pg-bygone').waitFor();
  assert.equal(await count(),0);
  assert(await card.isHidden());
  await p.evaluate(hash=>{location.hash=hash},active);
  await card.waitFor({state:'visible'});
  assert.equal(new URL(p.url()).hash,active+'&past=1');
  assert.equal(await count(),20);
  assert((await card.innerText()).includes('已结束'));
  await p.goBack();
  await card.waitFor({state:'hidden'});
  assert.equal(new URL(p.url()).hash,region+'none');
  await p.goForward();
  await card.waitFor({state:'visible'});
  assert.equal(new URL(p.url()).hash,active+'&past=1');
  ok('Map at exact start and finish, expired selection, copied view, historical link and back/forward');
}

async function staticLists(p, print) {
  if (print) await p.emulateMedia({media:'print'});
  for (const [name, selector, count] of [
    ['map','.pg-spot',696], ['progress-index','.pg-task',195],
    [comms,'.pg-main',931], ['progress-collectibles-blacksites','.pg-main',75],
    ['progress-collectibles-echos','.pg-main',62], ['progress-collectibles-artifacts','.pg-main',53],
    ['progress-collectibles-database','.pg-main',225], [movies,'.pg-line',273],
    ['progress-commendations','.pg-more',306]
  ]) {
    await page(p, name);
    const list = p.locator(selector);
    assert.equal(await list.count(), count, name);
    assert.deepEqual(await p.evaluate(() => Array.from(document.styleSheets)
      .filter(sheet => sheet.href && /\/TD2.*\.css$/.test(sheet.href))
      .map(sheet => sheet.href.split('/').pop())), sheets);
    assert.equal(await p.locator('.td2-topic').evaluate(e => getComputedStyle(e).getPropertyValue('--st-muted').trim()), '#a9abae');
    const layout = await p.evaluate(() => ({
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      overlap: Array.from(document.querySelectorAll('.pg-list > .pg-item')).filter(item =>
        Array.from(item.children).some(child => child.getBoundingClientRect().bottom > item.getBoundingClientRect().bottom + 1)).length
    }));
    assert.deepEqual(layout, {overflow:0, overlap:0}, name + (print ? ' print' : ' static'));
    const group = collections.find(g => 'progress-collectibles-' + g.id === name);
    if (group) {
      const reward = await p.locator('.pg-reward').evaluateAll(nodes => nodes.map(node => [
        node.closest('.sd-section').id, ...Array.from(node.children, el => el.textContent)]));
      assert.deepEqual(reward, group.groups.flatMap(g => g.subsets).filter(s => s.reward)
        .map(s => [s.id, '集齐奖励', '8,300 E点数', '37,400 经验值', ...(s.additional || [])]));
    }
    assert.equal(await list.evaluateAll(rows=>rows.filter(row=>row.offsetHeight && row.innerText.trim()).length),
      count, name + (print?' print':' without scripts'));
    if (name==='map') {
      assert.equal(await p.locator('.pg-base a:visible').count(),16);
      assert.equal(await p.locator('.pg-when:visible').count(),23);
      const dates = await p.locator('.pg-when').allTextContents();
      assert(dates.every(date=>date==='12月17日 – 1月7日'));
      assert.equal(await p.locator('.pg-plane:visible').count(),0);
    }
    if (!print && name!=='map') {
      const viewport = p.viewportSize();
      for (const width of [viewport.width, 390, 320]) {
        await p.setViewportSize({...viewport, width});
        const tabs = await p.locator('.pg-tabs > span').evaluateAll(cells => cells.map(cell =>
          [cell.offsetHeight, cell.scrollWidth <= cell.clientWidth + 1]));
        assert.deepEqual(tabs, Array(8).fill([68, true]), name + ' navigation at ' + width);
      }
      await p.setViewportSize(viewport);
    }
    if (!print && name===movies) assert.equal(await p.locator('.pg-film-file a:visible').count(), 17);
    if (!print && name===comms) {
      assert.equal(await p.locator('.pg-item[data-away], [data-kind="text"] .pg-main > .pg-text').count(), 0);
      assert.equal(await p.locator('[data-spoken]:not(:has(> .td2-radio)) h4 > a:visible').count(), 913);
      const linked = await p.locator('[data-spoken] .pg-main').evaluateAll(nodes =>
        nodes.filter(n => n.querySelector('h4 > a')?.hash === '#recording-' + n.id.slice(6)).length);
      assert.equal(linked, 914);
      assert.equal(await p.locator('audio').count(),1);
      const hunt = p.locator('#comms-year6-season3-manhunt');
      assert.equal(await hunt.locator('h3').textContent(), '猎捕行动：沉重真相');
      const link = await hunt.locator('.pg-main h4 > a').first().getAttribute('href');
      await p.goto(new URL(link, p.url()).href);
      assert.equal(await p.locator('#firstHeading h1').textContent(), '进度/收藏品/通信/猎捕行动：沉重真相');
      assert.equal(await p.locator(':target.td2-radio audio').count(), 1);
    }
  }
  ok((print ? 'Print' : 'Without scripts') + ' full static lists, base maps, event dates, footage transcripts and commendations');
}
async function calendar(p) {
  let summary;
  for (const key of ['season-y8s4-calendar','event-index']) {
    await page(p,key);
    assert.equal(await p.locator('.td2-st-tabs:visible a').filter({hasText:'活动图鉴'}).count(),1);
    const cards=await p.locator('.td2-st-card').evaluateAll(nodes=>nodes.map(node=>{
      const title = node.querySelector('.td2-st-card-title')?.textContent;
      return {title, id:node.dataset.window, start:node.dataset.start, end:node.dataset.end,
        href:(node.matches('a') ? node : node.querySelector('a'))?.getAttribute('href') || null};
    }));
    for (const text of ['51 号政令联动活动','敬请关注！']) {
      const matching=cards.filter(row=>row.title===text);
      assert(matching.length && matching.every(row=>!row.href), text);
    }
    if (summary) assert.deepEqual(cards,summary,'Activity center follows the live season calendar');
    else summary=cards;
  }
  await page(p,'index');
  const tiles=p.locator('.td2-home-matrix .td2-home-tile:not(.td2-home-spare)');
  assert.equal(await tiles.count(),13);
  assert.equal(await tiles.locator('.td2-home-label a[href]').count(),13);
  assert.equal(await p.locator('.td2-home-spare[aria-hidden=true]:not(:has(a))').count(),3);
  const matrix = await tiles.evaluateAll(rows=>rows.map(row=>[row.querySelector('a')?.getAttribute('href'),row.querySelector('img')?.src]));
  for (const [key, icon] of [['talents','TalentSlot'],['specializations','Specializations'],['expertise','Research'],
    ['progress-index','Progress'],['map','Map']]) {
    assert(matrix.some(([dest,src])=>dest===key+'.html' && src.includes('TD2-UI-'+icon+'-Icon.png')));
  }
  assert(!matrix.some(([href])=>href==='event-index.html'));
  assert.deepEqual(await p.locator('.td2-home-news h2 a').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),
    ['season-current.html','event-index.html']);
  const stories=await p.locator('.td2-home-story').evaluateAll(rows=>rows.map(row=>[
    row.dataset.occurrence, row.getAttribute('aria-label'), row.querySelector('.td2-home-card-link a')?.getAttribute('href') || null]));
  for(const [id,title,dest] of stories) {
    const card=summary.find(row=>row.id===id);
    assert(card && card.href===dest, JSON.stringify({id,title,dest,card}));
  }
  for (const width of [1440,1024,768,390,360,320]) {
    await p.setViewportSize({width,height:960});
    const current=['.td2-home-season-card:not(.td2-home-season-off)',
      '.td2-home-story:not(.td2-home-event-off):not([aria-hidden=true])'];
    for (const selector of current) {
      const card=p.locator(selector);
      await card.evaluate(el=>el.scrollIntoView({block:'center'}));
      await p.waitForTimeout(220);
      const misses = await card.evaluate(el=>{
        const link=el.querySelector('.td2-home-card-link a'),rect=el.getBoundingClientRect(), bad=[];
        for(let i=0;i<=10;i++) for(let j=0;j<=10;j++) {
          const x=rect.left+2+(rect.width-4)*i/10, y=rect.top+2+(rect.height-4)*j/10;
          const top=document.elementFromPoint(x,y);
          if(!link || !link.contains(top))bad.push([i,j,top?.className]);
        }
        return bad;
      });
      assert.deepEqual(misses,[],width+' '+selector);
    }
  }
  ok('13 linked tiles, two linked headings, 1,452 card hit tests, calendar parity and all article destinations');
}

async function missionRoutes(p) {
  await page(p, 'progress-index');
  const tasks = await p.locator('.pg-task[id] .pg-from a[href*="map.html#"]').evaluateAll(links=>links.map(a=>({
    task:a.closest('.pg-task').id, uid:new URLSearchParams(decodeURIComponent(a.hash.slice(1))).get('id')
  })));
  assert.equal(tasks.length,67);
  assert.equal(new Set(tasks.map(r=>r.uid)).size,58);
  await page(p,'map');
  const returns = await p.locator('.pg-spot a[href*="progress-index.html#"]').evaluateAll(links=>links.map(a=>({
    task:a.hash.slice(1), uid:a.closest('.pg-spot').id.slice(6)
  })));
  const byTask=(a,b)=>a.task.localeCompare(b.task);
  assert.deepEqual(returns.sort(byTask),tasks.sort(byTask));
  const example=tasks.find(row=>row.task==='invaded-missions-2');
  await page(p,'map','#region=dc&layer=main&id='+example.uid);
  const link = p.locator('.pg-spot-card .pg-from a');
  await link.waitFor();
  assert.equal(await link.innerText(),'黯牙入侵');
  await link.click();
  await p.waitForURL(/progress-index\.html#invaded-missions-2$/);
  const task=p.locator('#'+example.task);
  await task.waitFor();
  await task.locator('.pg-from a').click();
  await p.waitForURL(/map\.html#.+/);
  assert.equal(new URLSearchParams(decodeURIComponent(new URL(p.url()).hash.slice(1))).get('id'),example.uid);
  await p.locator('.pg-spot-card .pg-from a').waitFor();
  ok('All 67 mission references have matching return links, including the nine shared invaded entrances');
}

async function optionalScripts(p) {
  // Reproduce MediaWiki's on-demand loader. Hold the requests across replacement of the entire article.
  function deferGadgets() {
    const original = mw.util.getUrl;
    const pending = {};
    window.requested = [];
    mw.util.getUrl = (title, opts) => /^Gadget:TD2\w+\.js$/.test(title) && opts?.action==='raw'
      ? title.slice(7) : original(title, opts);
    mw.loader = {
      using: () => Promise.resolve(),
      getScript: file => new Promise((resolve,reject) => {
        window.requested.push(file);
        pending[file] = success => {
          delete pending[file];
          if (!success) return reject(new Error('Optional gadget unavailable'));
          const script = document.createElement('script');
          script.onload = resolve;
          script.onerror = reject;
          script.src = file;
          document.head.append(script);
        };
      })
    };
    window.releaseGadget = (file, load) => pending[file](load);
  }
  await p.route(url(comms), async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/<script src="TD2(?:Progress|Comms)\.js"><\/script>/g, '')
      .replace('<script src="reader.js">','<script>('+deferGadgets.toString()+')()</script><script src="reader.js">');
    await route.fulfill({response,body});
  });
  await page(p,comms);
  const load = (file, success=true) => p.evaluate(([key, value]) => releaseGadget(key, value), [file,success]);
  const calls = () => p.evaluate(() => {
    for (let i=0; i<4; i++) document._td2BrandSetsRuntime.init(document);
    return window.requested;
  });
  const first = ['TD2Progress.js','TD2Comms.js'];
  await p.waitForFunction(()=>window.requested?.length===2);
  assert.deepEqual(await calls(),first);
  assert.equal(await p.locator('.pg-item').count(),931);
  await p.evaluate(async () => {
    window.originalArticle = document.querySelector('.td2-topic');
    const html = await (await fetch('map.html')).text();
    const article = new DOMParser().parseFromString(html,'text/html').querySelector('.td2-topic');
    originalArticle.replaceWith(article);
    document._td2BrandSetsRuntime.init(document);
  });
  await p.waitForFunction(()=>requested.length===3);
  assert.deepEqual(await calls(),first.concat('TD2Map.js'));
  await load('TD2Map.js',false);
  await p.waitForTimeout(100);
  assert.equal(await p.locator('[data-map] .pg-spot').count(),696);
  assert.equal(await p.locator('[data-map] .pg-plane').count(),0);
  await calls();
  await p.waitForFunction(()=>requested.length===4);
  await load('TD2Map.js');
  await p.locator('[data-map][data-sd-ready]').waitFor({state:'attached'});
  await load('TD2Comms.js');
  await load('TD2Progress.js');
  await p.waitForFunction(()=>!!document._td2BrandSetsRuntime.initProgress && !!document._td2BrandSetsRuntime.initComms);
  const expected = first.concat('TD2Map.js','TD2Map.js');
  assert.deepEqual(await calls(),expected);
  assert.equal(await p.locator('.pg-plane').count(),1);
  assert.equal(await p.locator('#td2-page-actions .td2-query-search').count(),1);
  assert(await p.evaluate(()=>!originalArticle.querySelector('[data-sd-ready],.pg-dock,.sd-play,.pg-dialog')));
  await p.evaluate(()=>{
    window.oldMap = document.querySelector('.td2-topic');
    oldMap.replaceWith(originalArticle);
  });
  await p.locator('[data-progress][data-sd-ready]').waitFor({state:'attached'});
  assert.deepEqual(await calls(),expected);
  assert.equal(await p.locator('#td2-page-actions .td2-query-search').count(),1);
  assert(await p.evaluate(()=>!oldMap.querySelector('[data-sd-ready],.pg-plane,.pg-map') &&
    !document._td2BrandSetsRuntime.initSeasonDetails));
  ok('Delayed Progress and Comms after changing to Map, failed Map request and retry, no leaked controls or Season load');
}

(async () => {
  const browser = await launchChrome({audioOutput:false});
  try {
    await withPage(browser, optionalScripts);
    await withPage(browser, radios);
    await withPage(browser, lateAudio);
    await withPage(browser, interruption);
    await withPage(browser, filmReplacement);
    await withPage(browser, mapCopy);
    await withPage(browser, mapRollover);
    await withPage(browser, calendar);
    await withPage(browser, p=>staticLists(p,false), {javaScriptEnabled:false});
    await withPage(browser, p=>staticLists(p,true));
    await withPage(browser, films);
    await withPage(browser, missionRoutes);
    assert.deepEqual(errors, []);
    console.log('All', checks.length, 'integration checks passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
