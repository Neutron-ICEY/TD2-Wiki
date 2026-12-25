'use strict';
const assert = require('node:assert/strict');

// Record the first rendering opportunity after the parser inserts the paragraph.
async function watchSummary(page) {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const summary = document.querySelector('p.td2-static-summary');
      if (!summary) return;
      observer.disconnect();
      requestAnimationFrame(() => { window.summaryFirstDisplay = getComputedStyle(summary).display; });
    });
    observer.observe(document, {childList:true, subtree:true});
    document.addEventListener('DOMContentLoaded', () => observer.disconnect(), {once:true});
  });
}

async function checkSummary(page, selector, fixture) {
  const url = new URL(page.url());
  await page.waitForFunction(() => window.summaryFirstDisplay !== undefined);
  assert.equal(await page.evaluate(() => window.summaryFirstDisplay), 'none', url.href);
  const summary = page.locator('p.td2-static-summary');
  assert.equal(await summary.count(), 1);
  const result = await summary.evaluate((p, selector) => {
    const root = document.querySelector(selector);
    const measure = () => {
      const {x, y, width, height} = root.getBoundingClientRect();
      return [x, y, width, height, document.documentElement.scrollHeight];
    };
    const mounted = measure();
    const hidden = p.nextElementSibling === root && getComputedStyle(p).display === 'none' && !p.getClientRects().length;
    const next = p.nextSibling;
    p.remove();
    const without = measure();
    root.parentElement.insertBefore(p, next);
    return {hidden, mounted, without, text:p.textContent};
  }, selector);
  assert.ok(result.hidden, url.href);
  assert.deepEqual(result.mounted, result.without, url.href);
  assert.match(result.text, /^[^{}。]{24,44}。$/u);

  const off = await page.context().browser().newPage({javaScriptEnabled:false, viewport:{width:320,height:640}});
  try {
    await off.route('**/*', route => {
      const request = route.request();
      if (fixture && request.isNavigationRequest()) return route.fulfill({contentType:'text/html', body:fixture});
      return new URL(request.url()).origin === url.origin ? route.continue() : route.abort();
    });
    await off.goto(url.href);
    const visible = off.locator('p.td2-static-summary');
    assert.equal(await visible.count(), 1);
    assert.ok(await visible.isVisible(), url.href);
    assert.equal(await visible.innerText(), result.text);
    const readable = await visible.evaluate(p => {
      const box = p.getBoundingClientRect();
      const luminance = color => color.match(/\d+/g).slice(0, 3).reduce((sum, value, i) => {
        const c = value / 255;
        return sum + [.2126, .7152, .0722][i] * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      }, 0);
      const body = getComputedStyle(document.body).backgroundColor;
      const bg = body === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.documentElement).backgroundColor : body;
      return box.left >= 0 && box.right <= innerWidth && p.scrollWidth <= p.clientWidth &&
        (luminance(getComputedStyle(p).color) + .05) / (luminance(bg) + .05) >= 4.5;
    });
    assert.ok(readable, 'Unreadable summary on narrow dark preview: ' + url.href);
  } finally {
    await off.close();
  }
}

module.exports = {watchSummary, checkSummary};
