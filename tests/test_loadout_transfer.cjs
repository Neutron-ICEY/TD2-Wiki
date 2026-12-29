const {before, test} = require('node:test');
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const path = require('node:path');

let catalog, loadout, transfer, presets, hosts, ensureSlotPrototype;
before(async () => {
  const read = file => readFile(path.resolve(__dirname, '..', file));
  const api = await import('../simulator/index.mjs');
  const base = await api.readCombatCatalog(await read('data/damage-simulator/projection.json'),
    await read('data/damage-simulator/combat.json'));
  catalog = api.withPrototypeCatalog(base, await api.readPrototypeCatalog(base, await read(base.combat.prototypeView)));
  loadout = await import('../simulator/loadout.mjs');
  transfer = await import('../simulator/wiki-ui/loadout-transfer.mjs');
  presets = await import('../simulator/wiki-ui/presets-loadout.mjs');
  ({ensureSlotPrototype} = await import('../simulator/wiki-ui/prototype-panel.mjs'));
  const {describeTalent} = await import('../simulator/mechanisms.mjs');
  const {createSimulationJobs} = await import('../simulator/wiki-ui/simulation-jobs.mjs');
  const {createLoadoutJobs} = await import('../simulator/wiki-ui/loadout-jobs.mjs');
  const {threatPolicy} = await import('../simulator/wiki-ui/threat-builds.mjs');
  const talents = new Map(Object.keys(catalog.combat.talents).map(uid => [uid,describeTalent(catalog,uid)]));
  hosts = [createSimulationJobs(catalog,talents), createLoadoutJobs(catalog,talents,threatPolicy(talents))];
});

const gun = name => loadout.defaultWeapon(catalog,catalog.weapons.find(w=>w.name===name));
const read = (doc, host) => transfer.readNativeLoadout(doc,host.validateImported,catalog);
function rejectSlot(doc, slot, pattern) {
  const before = structuredClone(doc);
  for (const host of hosts) assert.throws(() => read(doc,host), e => {
    assert.match(e.message,new RegExp('weapons\\.'+slot));
    assert.match(e.message,pattern);
    return true;
  });
  assert.deepEqual(doc,before);
}

test('导入校验所有已装备栏位，当前计算武器及旧携带标记均不能掩盖坏词条', () => {
  const source = structuredClone(presets.damageDefaults[0]);
  source.weapons.secondary = gun('FAMAS 2010');
  source.weapons.sidearm = gun('D50');
  assert.equal(source.weapons.sidearm.rolls.length,2);
  for (const slot of Object.keys(source.weapons)) {
    for (const [change, error] of [
      [v => v.rolls.pop(), /数量/],
      [v => delete v.rolls, /数量/],
      [v => v.rolls.push(v.rolls[0]), /数量/],
      [v => v.rolls[1]=null, /rolls\.1/],
      [v => delete v.rolls[1].value, /rolls\.1/],
      [v => v.rolls[1]=v.rolls[0], /重复/],
      [v => v.rolls.reverse(), /槽位/],
      [v => v.rolls[0].value=500, /rolls\.0/],
      [v => v.rolls[0].value=-1, /rolls\.0/],
      [v => v.mods.UnknownSocket='invalid', /插槽/],
      [v => v.talent='invalid', /天赋槽/],
      [v => v.quality='invalid', /品质/],
      [v => v.expertise=30.5, /专精/],
      [v => v.expertise=31, /专精/],
      [v => v.expertise=-1, /专精/],
    ]) {
      const doc = structuredClone(source);
      if (slot==='primary') doc.active='secondary';
      doc.weapons[slot].holstered = true;
      change(doc.weapons[slot]);
      rejectSlot(doc,slot,error);
    }
  }
  const doc = structuredClone(source);
  doc.weapons.secondary = gun('D50');
  rejectSlot(doc,'secondary',/槽位/);
  doc.weapons.secondary = gun('白色死神');
  doc.weapons.secondary.rolls[1].value--;
  rejectSlot(doc,'secondary',/固定/);
  doc.weapons.secondary = null;
  doc.weapons.sidearm.rolls[0].value = 12.35;
  for (const host of hosts) {
    const {build,diagnostics} = read(doc,host);
    assert.ok(!('secondary' in build.weapons));
    assert.deepEqual(diagnostics.warnings,[{path:'weapons.sidearm.rolls.0',reason:'按词条步进调整',
      value:{requested:12.35,effective:12.4}}]);
    assert.equal(doc.weapons.sidearm.rolls[0].value,12.35);
    build.active = 'sidearm';
    const saved = transfer.encodeNativeLoadout(build);
    assert.equal(saved.weapons.sidearm.rolls[0].value,12.4);
    assert.deepEqual(read(saved,host),{build});
  }
});

test('所有普通型号、无词条型号与原型 UID 按自身槽位校验，原型可与基础型号异号', t => {
  const db = catalog.prototypes;
  const prototypes = Object.entries(db.items).filter(([,v]) => v.status==='configured' && v.layoutType==='Weapon');
  let empty=0, mapped=0;
  function check(model, uid) {
    const slot = model.category==='Pistol' ? 'sidearm' : 'secondary';
    const doc = {schema:1,build:catalog.build,id:'目录校验',kind:'loadout',gear:{},
      weapons:{primary:gun('FAMAS 2010'),[slot]:loadout.defaultWeapon(catalog,model)}};
    const entry = doc.weapons[slot];
    if (uid) {
      if (uid!==model.uid) mapped++;
      entry.uid = uid;
      ensureSlotPrototype(db,doc,'weapons',slot,uid,catalog);
    } else if (!entry.rolls.length) {
      empty++;
      delete entry.rolls;
    }
    const file = transfer.encodeNativeLoadout(doc);
    for (const host of hosts) {
      const result = read(file,host);
      assert.ok(result.build,uid ?? model.name);
      assert.deepEqual(transfer.encodeNativeLoadout(result.build),file);
    }
  }
  for (const model of catalog.weapons) check(model);
  for (const [uid,item] of prototypes) check(catalog.weapons.find(w=>w.uid===item.modelUid),uid);
  assert.ok(empty && mapped);
  t.diagnostic(catalog.weapons.length+' models, '+empty+' without rolls, '+prototypes.length+' prototypes, '+mapped+' mapped UIDs');
});

test('原型副武器与手枪校验来源池、百分位、天赋和强化，保留原生精度', () => {
  const doc = structuredClone(presets.damageDefaults[0]);
  doc.weapons.secondary = structuredClone(presets.damageDefaults[1].weapons.primary);
  doc.weapons.sidearm = gun('D50');
  const edit = ensureSlotPrototype(catalog.prototypes,doc,'weapons','sidearm',doc.weapons.sidearm.uid,catalog);
  edit.attributes[1].percentile = .4321567;
  const source = transfer.encodeNativeLoadout(doc);
  for (const host of hosts) {
    const {build} = read(source,host);
    assert.deepEqual(transfer.encodeNativeLoadout(build),source);
    for (const slot of ['secondary','sidearm']) host.validateImported({...build,active:slot});
  }
  for (const slot of ['sidearm','secondary']) {
    for (const change of [p=>delete p.attributes[1], p=>p.attributes[1]=p.attributes[0],
      p=>p.attributes[0].pool='bad',p=>p.attributes[8]=p.attributes[1],p=>p.attributes[0].percentile=2,
      p=>p.augment.uid='bad',p=>p.augment.level=11,p=>p.ordinaryTalent='bad',p=>p.ordinaryTalent={mode:'off'}]) {
      const copy = structuredClone(source);
      change(copy.weapons[slot].prototype);
      rejectSlot(copy,slot,/原型|Prototype/);
    }
  }
  source.weapons.secondary.prototype.attributes[0].percentile=.5;
  rejectSlot(source,'secondary',/Fixed Prototype percentile/);
});

test('专长只接受节点标识，实际选择与模拟策略保持分离', () => {
  const doc = structuredClone(presets.damageDefaults[0]);
  const uid = doc.specialization.talents[0];
  for (const host of hosts) {
    assert.deepEqual(transfer.encodeNativeLoadout(read(doc,host).build).specialization,doc.specialization);
    for (const talents of ['bad', [{uid,mode:'off'}], [[]]]) {
      assert.throws(()=>read({...doc,specialization:{...doc.specialization,talents}},host),/专长或节点/);
    }
  }
});

test('两种模拟器的单配装只分享装备与说明，历史模拟参数不影响当前计算或再次导出', async () => {
  const {placeBuild} = await import('../simulator/wiki-ui/comparison.mjs');
  const mod = (stat,value,source) => ({stat,value,source,scope:'weapon',op:'add'});
  const overrides = [mod('weaponDamage',.1,'补正 · 武器伤害'),mod('headFlat',-5,'自定义')];
  const manual = [mod('weaponDamage',.2,'补正 · 武器伤害 (%)'),mod('headFlat',-5,'补正 · 爆头伤害 (%)')];
  const state = {modifiers:overrides, talents:[{uid:'old',mode:'off'}], team:[{source:'old'}],
    _team:[{}], _d2bt:{settings:{modifiers:overrides}, note:'旧备注'}, startupUs:90000, extraMechanisms:{whiplash:true},
    talentParameters:{chatterbox:5,charge:1.25},nearbyEnemies:5,chargeSeconds:1.25,hostTalents:['old'],
    scene:{players:[]},scenario:{distanceM:91},distanceM:91,hitChance:.1,headGivenHit:.9,target:{outOfCoverRatio:.1},
    conditions:{nearbyEnemies:5},policies:{random:'sampled'}};
  for (const host of hosts) for (const preset of presets.loadoutPresets) {
    const original = {...structuredClone(preset),specWeaponDamage:true,name:'标题',note:'<b>原样文本</b>',tags:['试用'],
      author:'作者',datasetRevision:catalog.revision,combatRevision:catalog.combat.revision};
    const legacy = structuredClone({...original,...state});
    legacy.weapons.primary.holstered = true;
    for (const piece of [...Object.values(legacy.gear),...Object.values(legacy.weapons)]) {
      if (piece.prototype) Object.assign(piece.prototype.augment,{mode:'PvP',enabled:false,efficiency:10});
    }
    const before = structuredClone(legacy);
    const clean = read(original,host).build;
    const {build} = read(legacy,host);
    assert.deepEqual(legacy,before);
    assert.deepEqual(build,clean);
    assert.deepEqual(build.talents,[]);
    assert.deepEqual(transfer.encodeNativeLoadout(legacy),original);
    assert.deepEqual(transfer.encodeNativeLoadout(build),original);
    assert.deepEqual(host.prepareBuild(build),host.prepareBuild(clean));
    assert.deepEqual(read(transfer.encodeNativeLoadout(build),host),{build});
    for (const action of ['add','replace']) {
      const config = {builds:[{id:'甲',modifiers:overrides},{id:'乙',modifiers:manual}],scenario:{distanceM:64,hitChance:.52}};
      const old = structuredClone(config);
      const comparison = {config,activeBuildIndex:0};
      placeBuild(comparison,build,action);
      const current = config.builds[comparison.activeBuildIndex];
      assert.deepEqual(current,clean);
      assert.deepEqual(config.scenario,old.scenario);
      assert.deepEqual(config.builds[1],old.builds[1]);
      if (action==='add') assert.deepEqual(config.builds[0],old.builds[0]);
      current.modifiers=manual;
      const live = host.prepareBuild(current);
      assert.deepEqual(live.modifiers,manual);
      const baseline = loadout.resolveFighter(catalog,host.prepareBuild(clean));
      const actual = loadout.resolveFighter(catalog,live);
      near(actual.sums.weaponDamage,baseline.sums.weaponDamage+.2);
      assert.ok(actual.panel.headshotDamage >= actual.native.headMultiplier-1-1e-6);
      assert.deepEqual(transfer.encodeNativeLoadout(current),original);
    }
  }
  function near(actual,expected) { assert.ok(Math.abs(actual-expected)<1e-6,actual+' vs '+expected); }
});
