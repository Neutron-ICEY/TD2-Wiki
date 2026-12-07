const path = require('node:path');

module.exports = async function guideShots(context, url, output) {
  const page = await context.newPage();
  try {
    await page.goto(new URL('?view=wiki', url).href);
    const idle = () => page.getByText('模拟已完成', {exact: true}).waitFor();
    await idle();
    const image = (name, area) => area.screenshot({path:path.join(output,'TD2-UI-DamageSimulatorGuide-'+name+'-Screenshot.png')});
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.slot-card img').evaluateAll(imgs => Promise.all(imgs.map(i => i.decode())));
    await image('Overview', page);
    await page.locator('[data-slot="primary"]').click();
    await image('WeaponDrawer', page.locator('[data-sim=slotDrawer]'));
    await page.locator('[data-sim=btnCloseDrawer]').click();
    const batch = page.locator('details').filter({has:page.getByText('批量设置',{exact:true})});
    await batch.locator('summary').first().click();
    await image('LoadoutBatch', batch);
    const team = page.locator('[data-sim=statsPanel] details').filter({has:page.locator('summary').filter({hasText:'队友增益与敌方减益'})}).last();
    if (!await team.evaluate(d => d.open)) await team.locator('summary').first().click();
    await image('StatsAndBuffs', page.locator('[data-sim=statsPanel]'));
    await page.getByRole('button',{name:'预设靶子'}).click();
    await page.getByRole('menuitem',{name:'英雄四人精英突击兵'}).click();
    await idle();
    await image('NpcAndCharts', page.locator('.pane-analysis'));
  } finally { await page.close(); }
};
