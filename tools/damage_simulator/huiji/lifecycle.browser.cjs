const assert = require('node:assert/strict');

module.exports = async function checkLifecycle(browser, origin, release) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const urlFor = title => url => url.searchParams.get('title') === title;
  const host = page.locator('[data-calculator]');
  const status = page.locator('.td2-calculator-status');
  const ready = () => page.waitForFunction(() => [...document.querySelectorAll('[data-calculator]')]
    .every(node => node.getAttribute('aria-busy') === 'false' && node.querySelector('.kpi-dps')));
  try {
    let allowRuntime;
    const gate = new Promise(resolve => { allowRuntime = resolve; });
    await page.route(urlFor(release.runtime), async route => { await gate; await route.continue(); });
    await page.addInitScript(() => {
      // Suspend delivery of one actual computation, both at startup and on an automatic rerun.
      const send = Worker.prototype.postMessage;
      window.holdCalculation = true;
      Worker.prototype.postMessage = function(message, ...rest) {
        if (message.action === 'simulate' && window.holdCalculation) {
          window.holdCalculation = false;
          window.resumeCalculation = () => { window.resumeCalculation = null; send.call(this,message,...rest); };
        } else send.call(this,message,...rest);
      };
    });
    await page.goto(origin+'/tool',{waitUntil:'domcontentloaded'});
    await status.locator('.td2-loader--native svg').first().waitFor();
    assert.equal((await status.first().innerText()).trim(), '正在加载');
    assert.equal(page.workers().length, 0);
    allowRuntime();
    await page.waitForFunction(() => !!window.resumeCalculation);
    assert.equal(page.workers().length, 1);
    assert.equal(await status.isVisible(), true);
    await page.evaluate(() => window.resumeCalculation());
    await ready();
    assert.equal(await status.count(), 0);
    await page.evaluate(() => { window.holdCalculation = true; });
    await host.locator('[data-sim=btnResetDefault]').click();
    await page.waitForFunction(() => !!window.resumeCalculation);
    await host.locator('[data-sim=runStatusText] .td2-loader--compact').waitFor();
    assert.equal(await host.getByRole('button', {name:'运行模拟'}).count(), 0);
    await page.evaluate(() => window.resumeCalculation());
    await host.locator('[data-sim=runStatusText] .td2-loader--compact').waitFor({state:'detached'});

    await page.route(urlFor(release.data['combat.json'].title),
      route => route.fulfill({status:503,body:'unavailable'}), {times:1});
    await page.goto(origin+'/tool');
    await status.getByRole('button', {name:'重试'}).waitFor();
    assert.match(await status.innerText(), /无法读取资料.*combat/);
    assert.equal(await status.locator('td2-loading').count(), 0);
    await page.evaluate(() => { window.holdCalculation = false; });
    await status.getByRole('button', {name:'重试'}).click();
    await ready();

    // A valid gzip page under the wrong content address must fail the SHA check.
    await page.route(urlFor(release.data['combat.json'].title), async route => {
      const url = new URL(route.request().url());
      url.searchParams.set('title', release.data['projection.json'].title);
      await route.fulfill({response:await route.fetch({url:url.href})});
    }, {times:1});
    await page.goto(origin+'/tool');
    await status.getByRole('button',{name:'重试'}).waitFor();
    assert.match(await status.innerText(),/资料校验失败.*combat/);
    await page.evaluate(() => { window.holdCalculation = false; });
    await status.getByRole('button',{name:'重试'}).click();
    await ready();

    const requests = [];
    page.on('request', request => requests.push(new URL(request.url()).searchParams.get('title')));
    await page.goto(origin+'/multi');
    await page.waitForFunction(() => !!window.resumeCalculation);
    await page.evaluate(() => window.resumeCalculation());
    await ready();
    assert.equal(await host.count(), 2);
    assert.equal(page.workers().length, 2);
    for (const [name,{title}] of Object.entries(release.data)) assert.equal(requests.filter(t=>t===title).length,name === 'picker-search.json' ? 0 : 1,title);
    assert.equal(await page.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map(node=>node.id);
      return new Set(ids).size === ids.length;
    }),true);
    for(const instance of [host.first(),host.last()]){
      await instance.locator('[data-sim=buildTabs] [role=tab]').nth(1).click();
      await instance.getByText('（期望容量 296）',{exact:true}).waitFor();
    }
    const toggle=host.first().getByRole('group',{name:'悖论开关'});
    await toggle.getByRole('button',{name:'禁用',exact:true}).click();
    await host.first().getByText('（期望容量 296）',{exact:true}).waitFor({state:'detached'});
    await host.first().getByText('模拟已完成',{exact:true}).waitFor();
    assert.equal(await host.last().getByText('（期望容量 296）',{exact:true}).count(),1);
    assert.notEqual(await host.first().locator('.kpi-dps b.num').nth(1).innerText(),
      await host.last().locator('.kpi-dps b.num').nth(1).innerText());
    await toggle.getByRole('button',{name:'启用',exact:true}).click();
    await host.first().getByText('（期望容量 296）',{exact:true}).waitFor();
    await host.first().getByText('模拟已完成',{exact:true}).waitFor();
    assert.deepEqual(await host.first().locator('.kpi-dps b.num').allTextContents(),
      await host.last().locator('.kpi-dps b.num').allTextContents());
    for(const instance of [host.first(),host.last()])await instance.locator('[data-sim=buildTabs] [role=tab]').first().click();
    await host.first().getByRole('button',{name:'+ 复制当前配装'}).click();
    assert.deepEqual(await Promise.all([0,1].map(i=>host.nth(i).getByRole('tab').count())), [3,2]);
    await page.evaluate(() => mw.hook('wikipage.content').fire(document.body));
    assert.equal(await host.first().getAttribute('aria-busy'),'false');
    assert.equal(await host.first().getByRole('tab').count(),3);
    assert.equal(page.workers().length,2);
    const closed = Promise.race(page.workers().map(worker => new Promise(resolve => worker.once('close',resolve))));
    await host.first().evaluate(node=>{ window.removedHost=node; node.remove(); });
    await closed;
    assert.equal(page.workers().length,1);
    await page.evaluate(() => {
      document.querySelector('#mw-content-text').append(window.removedHost);
      mw.hook('wikipage.content').fire(window.removedHost);
    });
    // The reinserted host sits below the fold, so it waits for the viewport before mounting again.
    assert.equal(await host.last().getAttribute('aria-busy'),null);
    assert.equal(page.workers().length,1);
    await host.last().scrollIntoViewIfNeeded();
    await ready();
    assert.equal(await host.last().getByRole('tab').count(),2);
    assert.equal(page.workers().length,2);

    await page.goto(origin+'/loaders');
    for (const variant of ['native','ring','compact']) {
      const loader = page.locator('.td2-loader--'+variant);
      await loader.scrollIntoViewIfNeeded();
      await page.waitForFunction(type=>!document.querySelector('.td2-loader--'+type)?.classList.contains('is-paused'),variant);
      assert.ok(await loader.evaluate(e=>e.getAnimations({subtree:true}).length > 0));
    }
    const compact = page.locator('.td2-loader--compact');
    await compact.evaluate(node=>{node.hidden=true;});
    assert.equal(await compact.evaluate(e=>e.getAnimations({subtree:true}).length),0);
    await compact.evaluate(node=>{node.hidden=false;});
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.locator('main').evaluate(e=>e.getAnimations({subtree:true}).length),0);
    await page.goto(origin+'/ordinary');
    await page.evaluate(() => {
      const legacy = document.createElement('div');
      legacy.id = 'td2-damage-simulator';
      legacy.className = 'td2-simulator td2-control-palette';
      document.querySelector('#mw-content-text').append(legacy);
      window.holdCalculation = false;
      mw.hook('wikipage.content').fire(legacy);
    });
    await host.waitFor();
    await ready();
    assert.deepEqual(await host.locator('.kpi-dps b.num').allTextContents(), ['7.54M','18.60M']);
    assert.deepEqual(errors,[]);
    return {loadingBeforeRuntime:true, heldFirstCalculation:true, compactRerun:true,
      retryAfter503:true, retryAfterHashMismatch:true, sharedDataRequests:6, instances:2,
      workerReleased:true, remounted:true, isolatedParadox:true, reducedMotionAnimations:0, cachedArticle:true};
  } finally { await page.close(); }
};
