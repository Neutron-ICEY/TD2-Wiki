/* Exercise the same page, worker and downloads used for manual acceptance. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {launchChrome}=require('../chrome.cjs');

async function main() {
  const url=new URL(process.argv[2]), output=process.argv[3];
  assert.equal(url.hostname,'127.0.0.1');
  const browser=await launchChrome();
  let ctx;
  const requests=[],errors=[],checks=[];
  const hostOrigins=new Set(),blocked={};
  try {
    ctx=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:960}});
    const control=await browser.newPage();
    await control.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.origin===url.origin)return route.continue();
      hostOrigins.add(u.origin);return route.abort();
    });
    await control.goto(new URL('/__blank_browser_control__',url).href,{waitUntil:'networkidle'});
    await control.close();
    const site=path.resolve(__dirname,'../../simulator');
    const sources=(await Promise.all((await fs.readdir(site,{recursive:true})).filter(f=>/\.(html|mjs|css)$/.test(f)).map(f=>fs.readFile(path.join(site,f),'utf8')))).join('\n');
    await ctx.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(/^https?:$/.test(u.protocol) && u.origin!==url.origin){
        blocked[u.origin]=(blocked[u.origin]??0)+1;
        if(!hostOrigins.has(u.origin)||sources.includes(u.hostname))errors.push('Unexpected external resource '+u.origin);
        return route.abort();
      }
      return route.continue();
    });
    const page=await ctx.newPage();
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(new URL(r.url()).pathname));
    await page.goto(url.href);
    const selected=id=>page.locator('#preset').selectOption(id);
    const status=()=>page.locator('#status').innerText();
    async function idle(prefix) {
      await page.waitForFunction(prefix=>{const n=document.querySelector('#status');return n.textContent.startsWith(prefix)||n.dataset.error==='true';},prefix,{timeout:35000});
      const value=await status();assert.ok(value.startsWith(prefix),value);
    }
    async function runPreset(id) {
      await selected(id);await page.locator('#loadrun').click();await idle(id==='scan'?'采样完成':'模拟完成');
      assert.ok(await page.locator('#resultView svg').count()>=2);
    }
    await idle('已加载');
    const ids=await page.locator('#preset option').evaluateAll(options=>options.map(o=>o.value));
    for(const id of ids) {await runPreset(id);checks.push('preset/'+id);}
    assert.ok(page.workers().length>0);
    await runPreset('loadout');
    async function commit(name,value,expected) {
      const input=page.getByLabel(name,{exact:true}).first();
      await input.fill(String(value));await input.press('Tab');
      assert.equal(await input.inputValue(),String(expected),name);
    }
    await commit('精通等级',99,30);
    await commit('精通等级',17.6,18);
    await commit('距离（米）',101,100);
    await commit('距离（米）',18.35,18.35);
    await commit('命中率（%）',-12,0);
    await commit('命中率（%）',87.25,87.25);
    await page.getByText('外部击杀与条件',{exact:true}).click();
    await commit('装填时附近敌人数（留空按实体位置）',6,5);
    await commit('装填时附近敌人数（留空按实体位置）','','');
    await commit('装填时附近敌人数（留空按实体位置）',2.8,3);
    checks.push('numeric-commit-and-optional-blank');
    const mask=page.locator('#buildForm details').filter({has:page.locator('summary',{hasText:'面具 ·'})}).first();
    await mask.locator('summary').first().click();
    const gearSelect=mask.getByLabel('装备',{exact:true}).first();
    assert.ok(await gearSelect.locator('option').count()>10);
    const selectedId=await gearSelect.inputValue();
    await gearSelect.selectOption(selectedId);
    await page.locator('#run').click();await idle('模拟完成');
    assert.ok((await page.locator('#buildForm').innerText()).includes('面板齐射'));
    await page.getByRole('button',{name:'保存当前配装',exact:true}).click();
    await page.getByRole('button',{name:'保存场景',exact:true}).click();
    let stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('td2-functional-lab-v2')));
    assert.ok(Object.keys(stored.builds).length && Object.keys(stored.scenes).length);
    checks.push('complete-loadout-form','persistent-build-and-scene');
    await runPreset('grid');
    await page.getByLabel('近端齐射伤害',{exact:true}).fill('120000');
    await page.getByLabel('近端齐射伤害',{exact:true}).press('Tab');
    await page.locator('#run').click();await idle('模拟完成');
    assert.ok((await page.locator('#results table').first().innerText()).includes('120,000'));
    await page.locator('#copy').click();assert.equal(await page.locator('#builds option').count(),2);
    await page.locator('#run').click();await idle('模拟完成');
    const dir=path.join(output,'downloads');await fs.mkdir(dir,{recursive:true});
    async function download(label,file){
      const promise=page.waitForEvent('download');await page.getByRole('button',{name:label,exact:true}).click();
      const d=await promise;const dest=path.join(dir,file);await d.saveAs(dest);return JSON.parse(await fs.readFile(dest,'utf8'));
    }
    const cfg=await download('导出配置 JSON','config.json');
    const result=await download('导出计算结果','result.json');
    const events=await download('导出威胁度事件','events.json');
    assert.equal(cfg.builds.length,2);assert.equal(result.simulation.pairs.length,1);
    const {readEventExport}=await import('../../simulator/events.mjs');
    assert.ok(readEventExport(events).totals.effective>0);
    await page.locator('#remove').click();
    await page.locator('#importFile').setInputFiles(path.join(dir,'config.json'));await idle('配置导入成功');
    assert.equal(await page.locator('#builds option').count(),2);
    await page.locator('#importFile').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"schema":99}')});
    await page.waitForFunction(()=>document.querySelector('#status').dataset.error==='true');
    assert.equal(await page.locator('#builds option').count(),2);
    checks.push('panel-edit-grid','duplicate-remove','configuration-roundtrip','result-download','threat-download-readback','invalid-import-preserves-config');
    await page.reload();await idle('已加载');await page.getByLabel('载入已存配装',{exact:true}).selectOption(Object.keys(stored.builds)[0]);
    assert.equal(await page.getByLabel('输入模式',{exact:true}).inputValue(),'loadout');
    await page.getByLabel('载入已存场景',{exact:true}).selectOption(Object.keys(stored.scenes)[0]);checks.push('restore-after-reload');
    for(const [key,value] of [['精通等级',18],['命中率（%）',87.25],['距离（米）',18.35],['装填时附近敌人数（留空按实体位置）',3]]) {
      assert.equal(await page.getByLabel(key,{exact:true}).first().inputValue(),String(value));
    }
    checks.push('numeric-restore');
    await runPreset('scan');await page.getByLabel('样本数',{exact:true}).fill('50');await page.getByLabel('样本数',{exact:true}).press('Tab');
    await page.locator('#doScan').click();await page.locator('#cancel').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('取消'));
    await runPreset('fast');checks.push('cancel-and-reuse-worker');
    await runPreset('mechanical');
    const values=page.locator('#resultView table').first();
    const baseline=await values.innerText();
    await page.getByLabel('机械目标',{exact:true}).selectOption('no');
    await page.locator('#run').click();await idle('模拟完成');
    assert.notEqual(await values.innerText(),baseline);checks.push('target-edit-recalculates');
    await runPreset('taunt');
    await page.getByText('事件列表与单次伤害展开',{exact:true}).click();
    await page.getByLabel('事件类型',{exact:true}).selectOption('threat.action');
    await page.locator('#resultView summary').filter({hasText:/^threat\.action$/}).first().click();
    const expanded=page.locator('#resultView details[open] > pre').filter({hasText:'nativeAttributeUid'}).first();
    await expanded.waitFor({state:'visible'});
    const chain=JSON.parse(await expanded.textContent());
    assert.equal(chain.at(-1).type,'threat.action');assert.equal(chain.at(-1).action,'taunt');
    checks.push('threat-cause-expanded');
    await page.getByText('武器、天赋与 NPC 的逐项支持状态',{exact:true}).click();
    await page.getByLabel('对象类别',{exact:true}).selectOption('天赋');await page.getByLabel('查询名称或 UID',{exact:true}).fill('猎头者');
    assert.ok((await page.locator('#coverage').innerText()).includes('猎头者'));checks.push('support-search');
    await page.locator('#coverage summary').filter({hasText:/^查看依据$/}).first().click();
    const material=page.locator('#coverage tbody details[open]').first();await material.waitFor({state:'visible'});
    const evidence=await material.innerText();
    assert.ok(evidence.includes('原生参数') && evidence.includes('涉及功能') && evidence.includes('.mtalent'));
    checks.push('individual-evidence');
    await page.locator('#load').click();await runPreset('full');
    await page.screenshot({path:path.join(output,'functional-lab.png')});
    assert.deepEqual(errors,[]);
    assert.ok(requests.includes('/worker.mjs'));assert.ok(requests.includes('/data/combat.json'));
    await fs.writeFile(path.join(output,'browser.json'),JSON.stringify({passed:true,url:url.href,browser:await browser.version(),
      checks,presets:ids.length,worker:true,errors,blankControlOrigins:[...hostOrigins],blocked},null,2)+'\n');
    console.log('Browser PASS:',checks.length,'checks,',ids.length,'presets,',url.href);
  } finally {
    try { await ctx?.close(); } finally { await browser.close(); }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
