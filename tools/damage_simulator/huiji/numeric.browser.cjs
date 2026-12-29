const assert = require('node:assert/strict');

// Exercise both hosts with their packaged Workers, using only the fixture's own data.
module.exports = async function numericChecks(createPage, origin) {
  const checks = [];
  for (const host of ['tool', 'threat']) {
    const page = await createPage();
    const errors = [];
    try {
      page.setDefaultTimeout(10000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      await page.addInitScript(() => {
        const send = Worker.prototype.postMessage;
        window.inputs = [];
        Worker.prototype.postMessage = function(msg, ...args) {
          if (msg.action === 'simulate' || msg.action === 'threat') {
            window.inputs.push({builds: structuredClone(msg.builds), scene: structuredClone(msg.scenario ?? msg.scene)});
          }
          return send.call(this, msg, ...args);
        };
      });
      const at = selector => page.locator(selector);
      const field = name => page.getByLabel(name, {exact:true});
      const click = key => at('[data-sim=' + key + ']').click();
      const tabs = at('[data-sim=buildTabs] [role=tab]');
      const drawer = at('[data-sim=slotDrawerBody]');
      const idle = async () => {
        await page.waitForFunction(host => document.querySelector('[data-level=error]:not([hidden]), .td2-calculator-alert') ||
          (host === 'tool' ? document.querySelector('[data-sim=runStatusText]')?.textContent === '模拟已完成'
            : !!document.querySelector('[data-calculator=threat][aria-busy=false] [data-sim=resultsPanel][aria-busy=false]')), host);
        assert.equal(await at('[data-level=error]:not([hidden]), .td2-calculator-alert').count(), 0);
      };
      async function commit(input, text, expected, paste = false, key = 'Tab') {
        if (paste) {
          // Dispatch paste and perform its default text insertion without using the system clipboard.
          await input.focus();
          await input.press('Control+a');
          assert.ok(await input.evaluate((node, value) => {
            const data = new DataTransfer();
            data.setData('text/plain', value);
            return node.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}));
          }, String(text)));
          await page.keyboard.insertText(String(text));
        } else await input.fill(String(text));
        await input.press(key);
        assert.equal(await input.inputValue(), String(expected), String(input));
        assert.equal(await input.evaluate(n => n.validity.valid), true, String(input));
      }
      async function exportBuild() {
        await click('btnExportBuild');
        const doc = JSON.parse(await at('[data-sim=modalBody] textarea').inputValue());
        await click('btnCloseModal');
        return doc;
      }
      async function openImport(doc) {
        await click('btnImportBuild');
        await field('配装 JSON').fill(JSON.stringify(doc));
        await page.getByRole('button', {name:'读取 JSON'}).click();
      }
      async function selectWeapon(name) {
        await drawer.getByRole('searchbox').fill(name);
        await drawer.getByRole('button', {name,exact:true}).click();
        await click('btnCloseDrawer');
      }
      await page.goto(origin + '/' + host);
      await idle();
      if (host === 'tool') {
        for (const [name, end] of [['命中率（%）',70.25],['命中后爆头率（%）',30.1],['掩体外比例（%）',44.75],['交战距离（米）',98.25]]) {
          const input = field(name);
          await commit(input, 137, 100, true, 'Enter');
          await commit(input, -20, 0);
          await commit(input, end, end);
          await commit(input, '', end);
        }
        await idle();
        await click('btnCloneBuild');
        await idle();
        assert.equal(await tabs.count(), 3);
        assert.equal(await field('交战距离（米）').inputValue(), '98.25');
        await at('.build-tab.active .build-tab-del').click();
        await tabs.first().click();
        await page.getByRole('button', {name:'启用3号位'}).click();
        await selectWeapon('D50');
        await field('计算武器').selectOption('sidearm');
        await idle();
        assert.equal(await field('交战距离（米）').inputValue(), '98.25');
        const shared = await page.evaluate(() => window.inputs.slice(-4).map(({scene:s}) =>
          [s.distanceM,s.hitChance,s.headGivenHit,s.target.outOfCoverRatio]));
        assert.deepEqual(shared, Array(4).fill([98.25,.7025,.301,.4475]));
        await field('计算武器').selectOption('primary');
        await commit(field('交战距离（米）'), 15, 15);
        checks.push('shared scene, decimal percentages, roster and weapon changes');
      } else {
        await at('[data-pick=p1]').click();
        await commit(field('X / m'), 83, 80);
        await idle();
        await commit(field('X / m'), 23.6, 24, true);
        await idle();
        assert.equal(await page.evaluate(() => window.inputs.at(-1).scene.players[0].x), 24);
        checks.push('threat map position');
      }
      await at('.is-weapon-card[data-slot=primary]').click();
      const level = field('武器专精等级数值'), slider = field('武器专精等级');
      for (const [text,expected] of [[99,30],[-1,0],[17.6,18],['',18]]) {
        await commit(level,text,expected);
        assert.equal(await slider.inputValue(),String(expected));
      }
      await slider.press('Home');
      assert.equal(await level.inputValue(),'0');
      await slider.scrollIntoViewIfNeeded();
      const box = await slider.boundingBox(), y = box.y + box.height/2;
      await page.mouse.move(box.x + 5, y);
      await page.mouse.down();
      try { await page.mouse.move(box.x + box.width*0.7, y, {steps:12}); }
      finally { await page.mouse.up(); }
      const dragged = Number(await level.inputValue());
      assert.ok(dragged > 0 && dragged < 30 && Number.isInteger(dragged));
      assert.equal(await slider.inputValue(),String(dragged));
      await slider.press('ArrowRight');
      assert.equal(Number(await level.inputValue()),dragged + 1);
      await commit(field('武器词条 1数值'), 13.15, 13.2, true);
      assert.equal(await field('武器词条 1').inputValue(), '13.2');
      await field('武器词条 1数值').press('ArrowDown');
      await field('武器词条 1数值').press('Tab');
      assert.equal(await field('武器词条 1').inputValue(), '13.1');
      await commit(field('武器词条 2数值'), 17.26, 17.5);
      assert.equal(await field('武器词条 2').inputValue(), '17.5');
      await click('btnCloseDrawer');
      await at('.is-gear-card[data-slot=mask]').click();
      await commit(field('主要属性数值'), 12.34, 12.3);
      await commit(field('插件 1 数值'), 4.86, 4.9);
      assert.equal(await drawer.locator('input[type=range][aria-label^="插件 1"]').inputValue(), '4.9');
      await click('btnCloseDrawer');
      await at('summary').filter({hasText:'额外属性补正'}).click();
      for (const [stat, text, expected] of [['暴击伤害',-500.375,-500.375],['爆头伤害',-500,-500],['射速',-101,-90],
        ['射速',-95,-90],['强化效率',-1,0],['强化效率',12.125,12.125],['弹匣容量',-500,-500]]) {
        await commit(field(stat + ' (%)'), text, expected);
      }
      await idle();
      const doc = await exportBuild(), gun = doc.weapons.primary;
      assert.equal(gun.expertise, dragged + 1);
      assert.deepEqual(gun.rolls.slice(0,2).map(r=>r.value), [13.1,17.5]);
      assert.equal(doc.gear.mask.mods[0].value,4.9);
      assert.equal(doc.gear.mask.rolls.find(r=>r.rule==='core_weapon_damage').value,12.3);
      assert.ok(!('modifiers' in doc));
      const sent = await page.evaluate(id => window.inputs.flatMap(i=>i.builds).filter(b=>b.id===id).at(-1),doc.id);
      assert.deepEqual(Object.fromEntries(sent.modifiers.map(m=>[m.stat,m.value])),
        {criticalDamage:-5.00375, headFlat:-5, rpmBonus:-.9, augmentEfficiency:.12125, magazineBonus:-5});
      assert.equal(sent.weapons.primary.expertise,gun.expertise);
      assert.deepEqual(sent.weapons.primary.rolls,gun.rolls);
      assert.deepEqual(sent.gear.mask,doc.gear.mask);
      await tabs.last().click();
      await tabs.first().click();
      assert.deepEqual(await exportBuild(),doc);
      assert.equal(await field('爆头伤害 (%)').inputValue(),'-500');
      const bad = structuredClone(doc);
      bad.weapons.primary.expertise=31;
      await openImport(bad);
      await at('.transfer-status').filter({hasText:'专精等级'}).waitFor();
      assert.equal(await at('.transfer-preview button').count(),0);
      await click('btnCloseModal');
      assert.deepEqual(await exportBuild(),doc);
      assert.equal(await field('暴击伤害 (%)').inputValue(),'-500.375');
      await openImport(doc);
      await at('.transfer-preview').getByRole('button',{name:'替换当前配装'}).click();
      await idle();
      assert.deepEqual(await exportBuild(),doc);
      for (const stat of ['暴击伤害','爆头伤害','射速','强化效率','弹匣容量']) {
        assert.equal(await field(stat + ' (%)').inputValue(),'0');
      }
      assert.deepEqual(await page.evaluate(id=>window.inputs.flatMap(i=>i.builds).filter(b=>b.id===id).at(-1).modifiers??[],doc.id), []);
      checks.push(host + ' manual, drag, arrows, Worker, tab, export and import');
      await click('btnResetDefault');
      await idle();
      await at('.is-weapon-card[data-slot=primary]').click();
      await selectWeapon('话匣子');
      await commit(field('装填时附近敌人数'), 9, 5);
      await commit(field('装填时附近敌人数'), -3, 0);
      await commit(field('装填时附近敌人数'), 3.7, 4, true, 'Enter');
      await idle();
      assert.ok(!('talentParameters' in await exportBuild()));
      assert.ok(await page.evaluate(() => window.inputs.some(({scene}) =>
        (scene.players?.[0]?.conditions ?? scene.conditions)?.nearbyEnemies===4)));
      checks.push(host + ' Chatterbox');
      await click('btnResetDefault');
      await idle();
      await page.getByRole('button', {name:'启用3号位'}).click();
      await drawer.getByRole('searchbox').fill('Maxim 9');
      await drawer.getByRole('button', {name:'Maxim 9',exact:true}).click();
      for (const control of [level,slider]) {
        assert.ok(await control.isDisabled());
        assert.equal(await control.inputValue(),'0');
      }
      await click('btnCloseDrawer');
      await field('计算武器').selectOption('sidearm');
      await idle();
      await at('.batch-tools-details summary').click();
      await at('.batch-tools-details').getByRole('button',{name:'25级',exact:true}).click();
      await idle();
      const special=await exportBuild();
      assert.equal(special.weapons.primary.expertise,25);
      assert.equal(special.weapons.sidearm.expertise,0);
      const legacy=structuredClone(special);
      legacy.weapons.sidearm.expertise=30;
      await openImport(legacy);
      await at('.transfer-summary').filter({hasText:'Maxim 9 无对应精通数据，等级按 0 处理'}).waitFor();
      await at('.transfer-preview').getByRole('button',{name:'替换当前配装'}).click();
      await idle();
      assert.deepEqual(await exportBuild(),special);
      checks.push(host + ' sidearm without expertise data, batch and legacy import');
      await require('./sharing.browser.cjs')({page, host, at, field, click, tabs, idle, commit, openImport, exportBuild, selectWeapon});
      checks.push(host + ' loadout validation, sharing boundary, notes, keyboard and drag at 1440/390/320');
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  return checks;
};
