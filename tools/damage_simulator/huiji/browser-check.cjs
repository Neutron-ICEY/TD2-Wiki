// Exercise the published byte streams, with only the MediaWiki host supplied by the fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {launchChrome} = require('../../chrome.cjs');
const {preview} = require('./preview.cjs');

const root = path.resolve(__dirname, '../../..');

async function offlinePage(browser, origin, options) {
  const page = await browser.newPage(options);
  await page.route(url => url.origin !== origin && !['data:', 'blob:'].includes(url.protocol), route => {
    const request = route.request();
    // Keep antivirus-injected scripts offline without logging per-session URLs.
    if (request.resourceType() === 'script' && new URL(request.url()).hostname.endsWith('.scr.kaspersky-labs.com')) {
      return route.fulfill({contentType: 'text/javascript', body: ''});
    }
    return route.abort();
  });
  return page;
}

async function checkOptionPalette(page) {
  const palette = option => option.evaluate(node => {
    const {color, backgroundColor} = getComputedStyle(node);
    return [color, backgroundColor];
  });
  const talent = page.getByLabel('批量原型天赋');
  const normal = await palette(talent.locator('option:enabled:not(:checked)').first());
  const selected = await palette(talent.locator('option:checked'));
  const disabled = await palette(page.getByLabel('计算武器', {exact:true}).locator('option:disabled').first());
  function luminance(rgb) {
    const channels = rgb.match(/[\d.]+/g).map(Number);
    assert.equal(channels.length, 3, 'Popup colors must be opaque');
    const [r,g,b] = channels.map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
    return .2126*r + .7152*g + .0722*b;
  }
  for (const pair of [normal,selected]) {
    const [low,high] = pair.map(luminance).sort((a,b) => a-b);
    assert.ok((high+.05)/(low+.05) >= 4.5, pair.join(' on '));
  }
  assert.notDeepEqual(normal, selected);
  assert.notDeepEqual(normal, disabled);
}

async function checkSheriffCard(browser, origin) {
  const page = await offlinePage(browser, origin, {viewport:{width:1440,height:900}});
  try {
    await page.goto(origin+'/tool');
    await page.locator('[data-sim=buildTabs] [role=tab]').nth(1).click();
    const panel=page.locator('.talent-row').filter({has:page.getByRole('group',{name:'悖论开关'})});
    const body=panel.locator('.talent-row-note');
    // Both the active prototype weapon and six armor pieces initially grant Paradox.
    await body.getByText('42%',{exact:true}).waitFor();
    assert.equal(await panel.locator('.talent-row-name').innerText(),'悖论');
    assert.doesNotMatch(await panel.innerText(),/Lv\.|6 件|部位/);
    const breakdown=page.getByText('属性分类明细',{exact:true});
    await breakdown.click();
    const sources=await breakdown.locator('..').textContent();
    assert.match(sources,/莱克星顿 · 突击步枪伤害/);
    assert.match(sources,/齐射 · 武器伤害/);
    assert.doesNotMatch(sources,/<\/?color\b/);
    await breakdown.click();
    const checkRate=async(on,value)=>{
      await panel.getByRole('button',{name:on?'启用':'禁用',exact:true}).click();
      await body.getByText(value,{exact:true}).waitFor();
    };
    await page.locator('[data-slot="primary"]').click();
    // Lexington has three fixed percentiles. Its calibration steps cannot take a target.
    const layout=page.locator('select').filter({has:page.getByRole('option',{name:'远地点',exact:true})});
    await layout.selectOption({label:'远地点'});
    assert.equal(await page.getByText('无可校准属性',{exact:true}).count(),3);
    assert.equal(await page.locator('.proto-slot-choice').count(),0);
    await layout.selectOption({label:'（不使用示意图）'});
    await page.getByRole('searchbox').fill('警长');
    await page.locator('.picker-list').getByRole('button',{name:'警长',exact:true}).click();
    await page.locator('[data-sim=btnCloseDrawer]').click();
    await body.getByText('36%',{exact:true}).waitFor();
    assert.match(await body.innerText(),/36%.*2 发子弹/);
    const capacity=page.getByText('（期望容量 71）',{exact:true});
    await capacity.waitFor();
    assert.equal(await capacity.evaluate(e=>e.parentElement.textContent),'8（期望容量 71）');
    const badge=page.getByText('×8弹丸总伤',{exact:true}).first();
    await badge.waitFor();
    assert.ok(await badge.evaluate(e=>e.classList.contains('td2-calculator-tag')));
    await page.setViewportSize({width:390,height:844});
    await checkRate(false,'0%');
    assert.equal(await capacity.count(),0);
    await checkRate(true,'36%');
    await capacity.waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    return {magazine:8,displayedExpected:71,inlineChance:'36%',pellets:8};
  } finally {await page.close();}
}

async function firstCalculations(browser, origin) {
  const page = await offlinePage(browser, origin);
  try {
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      const digest = async value => {
        const bytes = new TextEncoder().encode(JSON.stringify(value));
        const hash = await crypto.subtle.digest('SHA-256',bytes);
        return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
      };
      window.calculations = [];
      Worker.prototype.postMessage = function(message, ...rest) {
        if (message.action === 'simulate') {
          const row = {preset:message.builds[0].id, durationUs:message.scenario.durationUs};
          window.calculations.push(row);
          digest(message).then(hash=>{row.request=hash;});
          const identityFree = structuredClone(message);
          delete identityFree.builds[0].id;
          digest(identityFree).then(hash=>{row.withoutName=hash;});
          const normalized=structuredClone(message), build=normalized.builds[0];
          const uid='6CFEC5E6641C6CDD000AD91900EA2AEE';
          row.shockMode=build.talents.find(t=>t.uid===uid)?.mode??'auto';
          build.talents=build.talents.filter(t=>t.uid!==uid);
          digest(normalized).then(hash=>{row.otherInputs=hash;});
          const observe = ({data}) => {
            if (data.id !== message.id) return;
            this.removeEventListener('message',observe);
            digest(data.result).then(hash=>{row.result=hash;});
            const run=data.result.runs[0];
            row.ruleset=run.ruleset;
            row.shots=run.stats.shots;
            row.avg=run.average.effective;
            row.expectedShots=run.paradox?.expectedShots??null;
            row.runId=run.runId;
            // Independent hashes still cover every field when only the rule version changes.
            const comparable=JSON.stringify(data.result).replaceAll('/'+run.ruleset+'-', '/{ruleset}-')
              .replaceAll(JSON.stringify(run.ruleset),'"{ruleset}"');
            digest(comparable).then(hash=>{row.comparable=hash;});
            digest([run.curves,run.totals,run.stats,run.conditionalGrids,run.static,run.ttk,
              run.events.filter(e=>['weapon.fire','reload.start','reload.complete','damage.resolved'].includes(e.type))
                .map(e=>[e.timeUs,e.type,e.damageSource,e.requested,e.effective,e.ammoBefore,e.rpm])])
              .then(hash=>{row.output=hash;});
          };
          this.addEventListener('message',observe);
        }
        return send.call(this,message,...rest);
      };
    });
    await page.goto(origin+'/tool');
    await page.waitForFunction(()=>window.calculations.length===4 && window.calculations.every(r=>r.request && r.result && r.comparable && r.output && r.otherInputs && r.withoutName));
    return await page.evaluate(()=>window.calculations);
  } finally { await page.close(); }
}

async function check(candidate, baseline) {
  const {release, served, server, origin} = await preview(candidate);
  let browser;
  try {
    browser = await launchChrome({chromiumSandbox: true});
    const page = await offlinePage(browser, origin, {viewport:{width:1440,height:960}});
    const failures = [], workers = [];
    page.on('pageerror', e => failures.push(e.message));
    page.on('requestfailed', r => failures.push(r.url()+' '+r.failure()?.errorText));
    page.on('response', r => {if(r.status()>=400) failures.push(r.status()+' '+r.url())});
    page.on('console',m=>{if(m.type()==='error') failures.push(m.text())});
    page.on('worker', w => workers.push(new URL(w.url()).searchParams.get('title')));
    await page.goto(origin+'/ordinary',{waitUntil:'networkidle'});
    assert.deepEqual([...served],[release.entry]);
    await page.goto(origin+'/tool');
    const idle=async()=>{
      await page.waitForFunction(()=>document.querySelector('[data-sim=runStatusText]')?.textContent==='模拟已完成' ||
        document.querySelector('[data-sim=globalAlert][data-level=error]:not([hidden])'),null,{timeout:30000});
      assert.equal(await page.locator('[data-sim=runStatusText]').textContent(),'模拟已完成',await page.locator('[data-sim=globalAlert]').textContent());
    };
    await idle();
    assert.deepEqual(await page.locator('.kpi-title').allTextContents(),['常规突袭 · 雷神','原型突袭 · 压力莱克星顿']);
    const categoryIcons = page.locator('.is-weapon-card .wiki-slot-icon');
    assert(await categoryIcons.count() > 0);
    for (const icon of await categoryIcons.all()) {
      await icon.evaluate(img => img.decode());
      assert.match(await icon.getAttribute('src'), /TD2-UI-WeaponClass\w+-Icon\.png/);
    }
    await page.locator('[data-calculator][aria-busy="false"]').waitFor();
    const tags = await page.locator('.td2-calculator-tag:visible, .set-bonus-count:visible').evaluateAll(nodes=>nodes.map(el=>{
      const css = getComputedStyle(el);
      return {count:el.classList.contains('set-bonus-count'), color:css.color, border:css.borderTopColor,
        size:[css.fontSize,css.lineHeight,css.padding,css.borderRadius], height:el.getBoundingClientRect().height};
    }));
    assert(tags.some(tag=>!tag.count) && tags.some(tag=>tag.count));
    for (const tag of tags) {
      assert.deepEqual(tag.size,['11px','14.85px','1px 6px','999px']);
      assert(Math.abs(tag.height-18.85)<0.1);
      if (tag.count) assert(['rgb(255, 175, 16)','rgb(93, 225, 130)'].includes(tag.color));
      else assert.deepEqual([tag.color,tag.border],['rgb(195, 195, 195)','rgb(85, 85, 85)']);
    }
    const numbers = () => page.locator('.kpi-dps b.num').allTextContents();
    assert.deepEqual(await numbers(),['7.54M','18.60M']);
    const columnCount = () => page.locator('.workbench').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);
    const checkHeader = async () => {
      assert.equal(await page.title(),'实用工具/配装伤害模拟器');
      assert.equal(await page.locator('.hud-title-group h2').innerText(),'配装伤害模拟器');
      // The displayed identifier must match this candidate's verified Runtime bytes.
      assert.equal(await page.locator('.hud-accent-bar').isHidden(),true);
      const id = release.targets.find(t=>t.title===release.runtime).sha256.slice(0,20);
      assert.equal(release.runtime,'Gadget:TD2DamageSimulatorRuntime-'+id+'.js');
      const version = page.locator('.hud-title-group h2 + button.hud-version');
      assert.equal(await version.textContent(),'');
      const icon = 'TD2-UI-DamageSimulatorInformation-Icon.png';
      const mask = await version.evaluate(e=>getComputedStyle(e,'::before').maskImage);
      assert.ok(mask.includes(icon),mask);
      await page.waitForFunction(name=>performance.getEntriesByType('resource').some(r=>r.name.includes(name)),icon);
      assert.ok(served.has('File:'+icon));
      await version.hover();
      assert.equal(await version.evaluate(e=>getComputedStyle(e,'::before').backgroundColor),'rgb(255, 106, 19)');
      assert.equal(await version.getAttribute('aria-label'),'模拟器版本 '+id);
      const before = page.url();
      await version.click();
      const hint = page.locator('.hud-version-hint[role=tooltip]');
      assert.ok(await hint.isVisible());
      assert.equal(await hint.innerText(),'模拟器版本 '+id);
      assert.ok(await hint.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
      await version.press('Escape');
      assert.ok(await hint.isHidden());
      assert.equal(page.url(),before);
      const guide = page.locator('.hud-actions a.hud-btn');
      assert.equal(await guide.innerText(),'使用指南');
      assert.equal(decodeURI(new URL(await guide.getAttribute('href'),origin).pathname),'/index.php');
      assert.equal(new URL(await guide.getAttribute('href'),origin).searchParams.get('title'),'实用工具/配装伤害模拟器/使用指南');
      const centers = await page.locator('.hud-title-group h2,.hud-version').evaluateAll(nodes=>nodes.map(e=>{
        const box = e.getBoundingClientRect();
        return box.y + box.height / 2;
      }));
      assert.equal(centers.length,2);
      assert.ok(Math.max(...centers)-Math.min(...centers)<=1,JSON.stringify(centers));
    };
    await checkHeader();
    assert.equal(await columnCount(),2);
    for (const [index,file] of ['striker-ar','striker-prototype'].entries()) {
      const native = JSON.parse(await fs.readFile(path.join(root,'simulator/wiki-ui/presets',file+'.json')));
      await page.locator('[data-sim=buildTabs] [role=tab]').nth(index).click();
      if (file === 'striker-prototype') await checkOptionPalette(page);
      await page.locator('[data-sim=btnExportBuild]').click();
      assert.deepEqual(JSON.parse(await page.locator('[data-sim=modalBody] textarea').inputValue()),native);
      await page.locator('[data-sim=btnCloseModal]').click();
      await page.locator('[data-sim=btnImportBuild]').click();
      const input=page.getByRole('textbox',{name:'配装 JSON'});
      await input.fill('[{"Name":"Test"}]');
      await page.getByRole('button',{name:'读取 JSON'}).click();
      await page.getByText('当前版本支持 Wiki 导出的单配装 JSON',{exact:true}).waitFor();
      await input.fill(JSON.stringify(native));
      await page.getByRole('button',{name:'读取 JSON'}).click();
      await page.locator('.transfer-preview').getByRole('button',{name:'替换当前配装'}).click();
      await idle();
    }
    assert.deepEqual(await numbers(),['7.54M','18.60M']);
    await page.locator('[data-slot="primary"]').click();
    await page.locator('[data-sim=slotDrawerBody] .picker-item').first().waitFor();
    const searchData = release.data['picker-search.json'].title;
    assert.ok(!served.has(searchData));
    await page.route(url => url.searchParams.get('title') === searchData, route => route.fulfill({status:200,contentType:'application/json',body:'"bad"'}), {times:1});
    await page.getByRole('searchbox').fill('SAEMYQ');
    await page.getByRole('button',{name:'重试',exact:true}).click();
    await page.locator('.picker-list').getByRole('button',{name:'圣艾尔莫引擎',exact:true}).waitFor();
    await page.locator('[data-sim=btnCloseDrawer]').click();
    assert.equal(await page.locator('.slot-card svg image').count(),0);
    assert.equal(release.targets.some(row=>row.title.includes('Atlas1-Icon.png')),false);
    assert.ok(await page.locator('.slot-card img.inventory-item-image[src*="TD2-Gear-"]').count()>0);
    assert.ok(await page.locator('.slot-card img[src*="TD2-Talent-"]').count()>0);
    await page.locator('.slot-card img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
    await page.setViewportSize({width:390,height:844});
    await checkHeader();
    assert.equal(await columnCount(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const name of Object.values(release.data)) assert.ok(served.has(name.title),name.title);
    assert.ok(workers.includes(release.worker),'Dedicated worker missing');
    // Calculator pages use the standard-panel gradient instead of the background photo.
    assert.match(await page.evaluate(()=>getComputedStyle(document.body,'::before').backgroundImage),/^radial-gradient/);
    // The real skin applies pointer-events:none to generic disabled component classes.
    await page.addStyleTag({content:'.is-disabled {pointer-events:none}'});
    for (const index of [0,1]) {
      await page.locator('[data-sim=buildTabs] [role=tab]').nth(index).click();
      const groups = page.locator('.talent-mode-seg');
      const labels = await groups.evaluateAll(nodes=>nodes.map(g=>g.getAttribute('aria-label')));
      for (const label of labels) {
        const group = page.getByRole('group',{name:label,exact:true});
        const original = await group.locator('[aria-pressed=true]').innerText();
        const options = await group.locator('button:enabled').allTextContents();
        for (const option of [...options, original]) {
          const button = group.getByRole('button',{name:option,exact:true});
          await button.click();
          assert.equal(await button.getAttribute('aria-pressed'),'true');
        }
        await idle();
        assert.deepEqual(await numbers(),['7.54M','18.60M']);
      }
    }
    assert.deepEqual(failures,[]);
    const sheriff = await checkSheriffCard(browser,origin);
    const lifecycle = await require('./lifecycle.browser.cjs')(() => offlinePage(browser, origin), origin, release);
    const numeric = await require('./numeric.browser.cjs')(() => offlinePage(browser, origin, {viewport:{width:1440,height:960}}), origin);
    let calculations;
    if (baseline) {
      const old = await preview(baseline);
      try {
        calculations = await firstCalculations(browser, origin);
        const reference=await firstCalculations(browser,old.origin);
        for (const [index,row] of calculations.entries()) {
          const prior=reference[index];
          if (row.result===prior.result) {assert.deepEqual(row,prior);continue;}
          if (row.preset !== prior.preset && row.ruleset === prior.ruleset) {
            assert.equal(row.withoutName, prior.withoutName, 'only the display name changed');
            for (const key of ['avg','shots','expectedShots','output']) assert.equal(row[key], prior[key], key);
            continue;
          }
          if (row.request===prior.request && row.ruleset!==prior.ruleset) {
            assert.notEqual(row.runId,prior.runId);
            if(row.ruleset==='combat-pve-7' && prior.ruleset==='combat-pve-6' && row.preset==='原型突袭 · 压力莱克星顿'){
              assert.ok(Math.abs(row.expectedShots-296.093719)<0.00001);
              if(row.durationUs===60e6){
                assert.equal(row.shots,968);
                assert.ok(Math.abs(row.avg-18602629.4029)<0.01);
              }
              continue;
            }
            assert.equal(row.comparable,prior.comparable,'complete result excluding the ruleset identity');
            assert.equal(row.output,prior.output);
            continue;
          }
          // Only the mode of St. Elmo's shock rounds may differ: they apply shock outside the damage loop.
          assert.equal(row.preset,'常规突袭 · 雷神');
          assert.notEqual(row.shockMode,prior.shockMode);
          assert.ok([row.shockMode,prior.shockMode].includes('off'));
          assert.equal(row.otherInputs,prior.otherInputs);
          assert.equal(row.output,prior.output,'damage, shots, reloads, grids and statistics');
        }
      } finally { await new Promise(resolve=>old.server.close(resolve)); }
    }
    console.log(JSON.stringify({dps:await numbers(),workers,requests:served.size,widths:[1440,390],sheriff,lifecycle,numeric,calculations,errors:failures}));
  } finally {await browser?.close(); await new Promise(resolve=>server.close(resolve))}
}
check(path.resolve(process.argv[2]),process.argv[3] && path.resolve(process.argv[3]))
  .catch(error=>{console.error(error);process.exitCode=1});
