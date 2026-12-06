// Serve the homepage, skill and page-actions previews under /site/, /skills/ and /actions/.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function inspectNames(page, reduced = false) {
  await page.waitForSelector('.td2-navbox .td2-name-window');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const cards = await page.locator('.td2-navbox-card:visible').evaluateAll(cards => cards.map(card => {
    const clip = card.querySelector('.td2-name-window');
    const text = clip.firstElementChild;
    const icon = card.querySelector('.td2-navbox-slot-watermark');
    return {
      name: text.textContent, width: clip.clientWidth, textWidth: text.scrollWidth,
      gap: icon ? icon.getBoundingClientRect().left - clip.getBoundingClientRect().right : null,
      moves: text.getAnimations().length > 0,
    };
  }));
  assert.ok(cards.length);
  for (const card of cards) {
    if (card.gap !== null) assert.ok(card.gap >= -0.5, JSON.stringify(card));
    assert.equal(card.moves, !reduced && card.textWidth - card.width > 1, JSON.stringify(card));
  }
  return cards;
}

async function check(base) {
  assert.equal(new URL(base).hostname, '127.0.0.1');
  const browser = await chromium.launch({channel:'msedge', chromiumSandbox:true});
  try {
    for (const width of [1440, 768, 390]) {
      const context = await browser.newContext({viewport:{width, height:900}, hasTouch:width === 390});
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      for (const path of ['site/equipment.html', 'site/weapons.html', 'skills/index.html']) {
        await page.goto(new URL(path, base).href);
        const cards = await inspectNames(page);
        console.log(width, path, cards.length, 'cards,', cards.filter(card => card.moves).length, 'scrolling');
        if (path === 'site/equipment.html') {
          // Exercise a tight article column and then a wider one in the same viewport.
          for (const [articleWidth, moves] of [[214, true], [310, false]]) {
            await page.locator('.td2-navbox').evaluate((box, w) => { box.style.width = w + 'px'; }, articleWidth);
            const rows = await inspectNames(page);
            assert.equal(rows.find(card => card.name === '忍者摩托车信差护膝').moves, moves);
            assert.equal(rows.find(card => card.name === '追悼').moves, false);
            if (moves) {
              await page.emulateMedia({reducedMotion:'reduce'});
              await inspectNames(page, true);
              await page.emulateMedia({reducedMotion:'no-preference'});
            }
          }
        }
      }
      await page.goto(new URL('site/index.html', base).href);
      // Huiji suppresses its external-link glyph via the same pseudo-element as the internal card hit area.
      await page.addStyleTag({content:'.plainlinks a.external::after { display:none !important; }'});
      const tile = page.locator('[data-td2-server-status]');
      const link = tile.locator('a.external');
      await tile.scrollIntoViewIfNeeded();
      await link.evaluate(a => a.addEventListener('click', e => {
        e.preventDefault();
        a.dataset.hits = String(Number(a.dataset.hits || 0) + 1);
      }));
      const box = await tile.boundingBox();
      for (const [x, y] of [[8, 8], [box.width/2, box.height/2], [box.width-8, box.height-8]]) {
        if (width === 390) await tile.tap({position:{x, y}});
        else await tile.click({position:{x, y}});
      }
      await link.focus();
      await page.keyboard.press('Enter');
      assert.equal(await link.getAttribute('data-hits'), '4');
      assert.equal(await link.getAttribute('href'), 'https://www.ubisoft.com/zh-cn/game/the-division/the-division-2/status');
      if (width === 1440) {
        const color = tile => tile.evaluate(el => getComputedStyle(el).backgroundColor);
        await page.locator('.td2-home-tile .td2-navbox-name a').first().focus();
        const internal = page.locator('.td2-home-tile.td2-navbox-card').first();
        await internal.hover();
        const highlighted = await color(internal);
        assert.notEqual(await color(tile), highlighted);
        await tile.hover();
        assert.equal(await color(tile), highlighted);
      }
      await page.goto(new URL('actions/threat.html', base).href);
      await page.waitForSelector('#td2-page-actions #ca-edit');
      assert.equal(await page.locator('#huiji-h1-edit-button').count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
}

check(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
