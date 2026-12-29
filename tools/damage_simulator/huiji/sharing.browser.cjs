const assert = require('node:assert/strict');

module.exports = async function sharingChecks({page, host, at, field, click, tabs, idle, commit, openImport, exportBuild, selectWeapon}) {
  const trigger = field('编辑配装备注'), note = field('配装备注');
  const current = at('.build-tab.active'), caption = current.locator('.build-tab-weapon');
  const select = field('计算武器');
  const manual = field('武器伤害 (%)');
  const theme = () => trigger.evaluate(btn=>getComputedStyle(btn).color);
  const preview = at('.transfer-preview');
  async function apply(doc,action) {
    await openImport(doc);
    await preview.getByRole('button',{name:action}).click();
    await idle();
  }
  async function edit(text,key='Enter') {
    await trigger.click();
    await note.fill(text);
    await note.press(key);
    assert.ok(await note.isHidden());
  }
  async function latest(id) {
    return page.evaluate(id=>{
      const job=window.inputs.findLast(i=>i.builds.some(b=>b.id===id));
      const index=job.builds.findIndex(b=>b.id===id);
      return {build:job.builds[index],team:(job.scene.players?.[index]??job.scene).team??[],scene:job.scene};
    },id);
  }
  const sceneValues = scene => host==='tool' ? [scene.distanceM,scene.hitChance,scene.headGivenHit,scene.target.outOfCoverRatio]
    : [scene.players[0].x,scene.players[0].y,scene.enemies,scene.devices,scene.decoys];
  await click('btnResetDefault');
  await idle();
  const name=field('配装方案名称'), initialName=await name.inputValue();
  await name.fill('改名后编辑');
  await trigger.click();
  await note.fill('失焦后打开手枪栏');
  assert.equal(await current.locator('.build-tab-name').textContent(),'改名后编辑');
  await page.getByRole('button',{name:'启用3号位'}).click();
  await at('[data-sim=slotDrawerBody]').waitFor();
  assert.equal(await caption.textContent(),'失焦后打开手枪栏');
  await selectWeapon('D50');
  await idle();
  await name.fill(initialName);
  await edit('');
  await idle();
  const original=await exportBuild(), weapon=await caption.innerText();
  assert.equal(original.weapons.sidearm.rolls.length,2);
  assert.equal(original.active,'primary');
  assert.ok(!('note' in original));
  const bad=structuredClone(original);
  bad.weapons.sidearm.rolls.pop();
  await openImport(bad);
  await at('.transfer-status').filter({hasText:/weapons\.sidearm.*D50.*数量/}).waitFor();
  assert.equal(await preview.locator('button').count(),0);
  await click('btnCloseModal');
  assert.deepEqual(await exportBuild(),original);
  const emptyColor=await theme();
  assert.match(await trigger.evaluate(n=>getComputedStyle(n,'::before').maskImage),/TD2-UI-ProgressColReports-Icon\.png/);
  const long='<b>手枪 & “切换”</b> '+ '长文本 '.repeat(30).trim();
  const dimensions=()=>current.evaluate(tab=>[tab.offsetHeight,tab.querySelector('.build-tab-attrs').textContent]);
  for (const width of [1440,390,320]) {
    await page.setViewportSize({width,height:900});
    const before=await dimensions();
    await trigger.click();
    assert.equal(await note.getAttribute('placeholder'),'填写备注，留空时显示当前武器名称');
    assert.ok(await note.evaluate(n=>{
      const bar=n.parentElement.querySelector('.build-identity-bar').getBoundingClientRect();
      const lower=n.parentElement.querySelector('.weapon-controls-bar').getBoundingClientRect();
      const rect=n.getBoundingClientRect();
      return document.activeElement===n && rect.top>=bar.bottom && rect.top-bar.bottom<10 && rect.bottom<=lower.top &&
        rect.left>=bar.left-1 && rect.right<=bar.right+1 && document.documentElement.scrollWidth<=innerWidth;
    }),host+' note input '+width);
    await note.fill(long);
    await note.press('Enter');
    assert.equal(await caption.textContent(),long);
    assert.equal(await caption.getAttribute('title'),long+'\n'+weapon);
    assert.ok(await caption.evaluate(n=>!n.children.length && n.scrollWidth>n.clientWidth &&
      getComputedStyle(n).textOverflow==='ellipsis' && getComputedStyle(n).whiteSpace==='nowrap'));
    assert.deepEqual(await dimensions(),before);
    assert.notEqual(await theme(),emptyColor);
    await edit('不保存','Escape');
    assert.equal((await exportBuild()).note,long);
    await edit('   ');
    assert.equal(await theme(),emptyColor);
    assert.equal(await caption.innerText(),weapon);
    assert.ok(!('note' in await exportBuild()));
  }
  await page.setViewportSize({width:390,height:900});
  await trigger.click();
  await note.fill('失焦后切换');
  await tabs.nth(1).click();
  assert.notEqual(await current.locator('.build-tab-name').textContent(),original.id);
  assert.ok(!('note' in await exportBuild()));
  await at('.build-tab-weapon').first().click();
  assert.equal(await caption.innerText(),'失焦后切换');
  await select.selectOption('sidearm');
  await idle();
  assert.equal(await caption.getAttribute('title'),'失焦后切换\nD50');
  await edit('');
  assert.equal(await caption.innerText(),'D50');
  await select.selectOption('primary');
  await idle();
  await edit(long);
  await at('.build-color-trigger').click();
  await field('主题色：技能黄').click();
  assert.equal(await theme(),await at('.build-color-trigger').evaluate(btn=>getComputedStyle(btn).backgroundColor));
  const color=await theme();
  const drag=async()=>{
    const cards=at('.build-tab-weapon');
    await cards.first().scrollIntoViewIfNeeded();
    const a=await cards.first().boundingBox(), b=await cards.last().boundingBox();
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
    await page.mouse.down();
    try { await page.mouse.move(b.x+b.width/2+25,a.y+a.height/2,{steps:14}); }
    finally { await page.mouse.up(); }
    await idle();
    assert.equal(await current.getAttribute('data-index'),'1');
    assert.equal(await caption.textContent(),long);
    assert.equal(await theme(),color);
    await tabs.last().press('Alt+ArrowLeft');
    await idle();
    assert.equal(await current.getAttribute('data-index'),'0');
    assert.equal(await caption.textContent(),long);
  };
  await drag();
  await page.setViewportSize({width:320,height:900});
  await edit('拖动前');
  await trigger.click();
  await note.fill(long);
  await drag();
  await page.setViewportSize({width:1440,height:960});
  await drag();
  if (host==='tool') {
    await commit(field('交战距离（米）'),42,42);
    await commit(field('命中率（%）'),68,68);
  } else {
    const player=at('[data-pick=p1]');
    if (await player.getAttribute('aria-pressed')!=='true') await player.click();
    await commit(field('X / m'),23,23);
  }
  await idle();
  const scenario=sceneValues((await latest(original.id)).scene);
  const overrideSection=at('summary').filter({hasText:'额外属性补正'});
  if (!await manual.isVisible()) await overrideSection.click();
  await commit(manual,17,17);
  const team=at('[data-sim=teamPanel] details');
  if (!await team.evaluate(n=>n.open)) await team.locator('summary').click();
  await team.getByRole('group',{name:/投机取巧/}).getByRole('button').nth(1).click();
  await idle();
  const live=await latest(original.id);
  assert.equal(live.build.modifiers[0].value,.17);
  assert.equal(live.team.length,1);
  const file=await exportBuild();
  assert.deepEqual(file,{...original,note:long});
  const old={
    modifiers:[{source:'补正 · 武器伤害',stat:'weaponDamage',scope:'weapon',op:'add',value:.1},
      {source:'自定义来源',stat:'headFlat',scope:'weapon',op:'add',value:-2}],
    team:live.team, talents:[{uid:'旧天赋',mode:'max'}],talentParameters:{charge:1.25,chatterbox:5},
    extraMechanisms:{whiplash:true},startupUs:550000,scenario:{distanceM:90},hitChance:.123,policies:{random:'sampled'},
  };
  const {damageDefaults} = await import('../../../simulator/wiki-ui/presets-loadout.mjs');
  const prototype={...structuredClone(damageDefaults[1]),id:'加入原型',note:'原型备注'};
  const incoming=structuredClone({...prototype,...old});
  Object.assign(incoming.weapons.primary.prototype.augment,{enabled:false,efficiency:20,mode:'PvP'});
  await apply(incoming,'加入对比');
  assert.equal(await tabs.count(),3);
  assert.equal(await caption.innerText(),prototype.note);
  assert.deepEqual(await exportBuild(),prototype);
  const added=await latest(prototype.id);
  assert.deepEqual(added.build.modifiers??[],[]);
  assert.deepEqual(added.team,[]);
  assert.deepEqual(sceneValues(added.scene),scenario);
  assert.deepEqual(added.build.weapons.primary.prototype.augment,{...prototype.weapons.primary.prototype.augment,mode:'PvE'});
  await tabs.first().click();
  assert.equal(await manual.inputValue(),'17');
  assert.equal(await caption.textContent(),long);
  assert.equal((await latest(original.id)).team.length,1);
  const replacing={...file,note:'换入手枪'};
  await apply({...replacing,...old},'替换当前配装');
  assert.equal(await tabs.count(),3);
  assert.equal(await caption.textContent(),replacing.note);
  assert.equal(await manual.inputValue(),'0');
  assert.equal(await field('爆头伤害 (%)').inputValue(),'0');
  assert.deepEqual(await exportBuild(),replacing);
  const replaced=await latest(original.id);
  assert.deepEqual(replaced.build.modifiers??[],[]);
  assert.deepEqual(replaced.team,[]);
  assert.deepEqual(sceneValues(replaced.scene),scenario);
  assert.ok(!('note' in replaced.build) && !('startupUs' in replaced.build) && !('extraMechanisms' in replaced.build));
  assert.ok(!replaced.build.talents.some(t=>t.uid==='旧天赋'));
  await commit(manual,20,20);
  await idle();
  const applied=await latest(original.id);
  assert.deepEqual(applied.build.modifiers,[{stat:'weaponDamage',scope:'weapon',op:'add',source:'补正 · 武器伤害 (%)',value:.2}]);
  assert.deepEqual(await exportBuild(),replacing);
  await tabs.last().click();
  assert.deepEqual(await exportBuild(),prototype);
  await tabs.first().click();
  assert.equal(await manual.inputValue(),'20');
  await edit('');
  assert.deepEqual(await exportBuild(),original);
  assert.equal(await caption.innerText(),weapon);
  const legacy={...original,note:'第一行\n第二行'};
  await apply(legacy,'替换当前配装');
  await trigger.click();
  assert.equal(await note.inputValue(),'第一行 第二行');
  await note.press('Tab');
  assert.deepEqual(await exportBuild(),legacy);

  await click('btnResetDefault');
  await idle();
  await page.setViewportSize({width:320,height:900});
  await trigger.click();
  await note.fill('手指拖动保存');
  await caption.scrollIntoViewIfNeeded();
  const rect=await caption.boundingBox();
  const start=Math.round(rect.x+rect.width/2), y=Math.round(rect.y+rect.height/2);
  // A mouse down blurs the input. Chrome's native touch drag does not.
  const session=await page.context().newCDPSession(page);
  const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  try {
    await session.send('Emulation.setTouchEmulationEnabled',{enabled:true});
    await touch('touchStart',[{x:start,y}]);
    for(let i=1;i<=12;i++) await touch('touchMove',[{x:Math.round(start+(309-start)*i/12),y}]);
    await touch('touchEnd',[]);
    await at('.build-tab.active[data-index="1"]').waitFor();
    assert.ok(await note.isHidden());
    assert.equal(await caption.textContent(),'手指拖动保存');
    for (const [index,x] of [[0,start],[1,255]]) {
      await touch('touchStart',[{x,y}]);
      await touch('touchEnd',[]);
      await at('.build-tab.active[data-index="'+index+'"]').waitFor();
    }
  } finally {
    await session.send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await session.detach();
  }
  await idle();
  assert.ok(await note.isHidden());
  assert.equal(await caption.textContent(),'手指拖动保存');
  assert.equal((await exportBuild()).note,'手指拖动保存');
};
