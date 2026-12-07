const assert = require('node:assert/strict');

async function auditStorage(context, origin) {
  await context.addInitScript(expectedOrigin => {
    if (location.origin !== expectedOrigin) return;
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    const store = descriptor.get.call(window);
    const initial = store.length;
    let accesses = 0;
    Object.defineProperty(window, 'localStorage', {...descriptor, get() { accesses++; return store; }});
    window.storageAudit = () => ({initial, final:store.length, accesses});
  }, origin);
}

async function assertNoStorage(page) {
  assert.deepEqual(await page.evaluate(() => window.storageAudit()), {initial:0, final:0, accesses:0});
}

async function checkLeaveGuard(context, openPreview, idle) {
  const page = await context.newPage();
  await openPreview(page);
  const click = id => page.locator('[data-sim='+id+']').click();
  const reset = async () => { await click('btnResetDefault'); await idle(page); };
  const scene = page.locator('[data-sim=scenarioPanel]');
  const chest = page.locator('.is-gear-card:has(img[alt="胸甲"])');
  const intercepted = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', {cancelable:true})));
  const cleanDialogs = [];
  const acceptUnexpected = dialog => { cleanDialogs.push(dialog.type()); return dialog.accept(); };
  async function cancelNavigation(start) {
    const appeared = page.waitForEvent('dialog', {timeout:8000});
    await start();
    const dialog = await appeared;
    assert.equal(dialog.type(), 'beforeunload');
    await dialog.dismiss();
  }

  await assertNoStorage(page);
  assert.deepEqual(await page.locator('.hud-actions button').allTextContents(), ['预设方案','导入配装','导出配装','恢复基准']);
  assert.equal(await intercepted(), false);
  await page.locator('.build-tab-main').last().click();
  await page.locator('.chart-expand').click();
  await page.locator('[data-sim=enlargedCharts] svg').first().hover();
  await click('btnCloseCharts');
  await scene.getByRole('button', {name:'重置靶子'}).click();
  await click('btnRunSim'); await idle(page);
  await chest.click();
  await page.locator('[data-sim=slotDrawerBody] .picker-search').fill('芬里斯');
  await click('btnCloseDrawer');
  await click('btnImportBuild');
  await page.getByRole('textbox', {name:'配装 JSON'}).fill('{');
  await click('btnCloseModal');
  assert.equal(await intercepted(), false, 'Viewing, searches and unapplied imports leave the baseline pristine');
  page.on('dialog', acceptUnexpected);
  await page.reload(); await idle(page);
  page.off('dialog', acceptUnexpected);
  assert.deepEqual(cleanDialogs, []);

  await click('btnExportBuild');
  const doc = JSON.parse(await page.locator('[data-sim=modalBody] textarea').inputValue());
  await click('btnCloseModal');
  await click('btnImportBuild');
  await page.getByRole('textbox', {name:'配装 JSON'}).fill(JSON.stringify({...doc, id:'离开确认验收'}));
  await page.getByRole('button', {name:'读取 JSON'}).click();
  assert.equal(await intercepted(), false);
  await page.locator('.transfer-preview').getByRole('button', {name:'替换当前配装'}).click();
  assert.equal(await intercepted(), true);
  await reset();
  await scene.getByRole('button', {name:'预设靶子'}).click();
  await scene.getByRole('menuitem', {name:'英雄四人精英突击兵'}).click();
  await idle(page);
  assert.equal(await intercepted(), true);
  await reset();
  await page.locator('.build-tab-del').last().click();
  assert.equal(await intercepted(), true, 'Removing a calculated build protects even cached results');
  await reset();
  await page.locator('.build-tab').last().dragTo(page.locator('.build-tab').first());
  assert.equal(await intercepted(), true);
  await reset();
  await chest.click();
  const roll = page.locator('[data-sim=slotDrawerBody] .roll-editor-row input[type=range]').first();
  const original = await roll.inputValue();
  await roll.press('ArrowLeft');
  assert.notEqual(await roll.inputValue(), original);
  await click('btnCloseDrawer');
  await cancelNavigation(() => page.evaluate(() => { setTimeout(() => location.reload(), 0); }));
  await click('btnRunSim'); await idle(page);
  assert.equal(await intercepted(), true);
  await reset();
  assert.equal(await intercepted(), false);
  const hit = scene.locator('input[type=number]').first();
  await hit.fill('80');
  assert.equal(await intercepted(), true, 'An unblurred number field is protected');
  await hit.press('Tab');
  await cancelNavigation(() => page.close({runBeforeUnload:true}));
  assert.equal(await hit.inputValue(), '80');
  await reset();
  assert.equal(await hit.inputValue(), '100');
  await assertNoStorage(page);
  page.on('dialog', acceptUnexpected);
  await Promise.all([page.waitForEvent('close'), page.close({runBeforeUnload:true})]);
  assert.deepEqual(cleanDialogs, [], 'Pristine reload and closing after reset must not show a dialog');
}

module.exports = {auditStorage, assertNoStorage, checkLeaveGuard};
