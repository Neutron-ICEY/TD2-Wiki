const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=name=>fs.readFile(path.join(root,name),'utf8');
let catalog,api,makePreset,presets,analysis,loadout,support,config,encounter;
const p=id=>makePreset(catalog,id);
function run(data,index=0){return api.simulate(catalog,data.builds[index],data.scenario);}
const events=(r,t)=>r.events.filter(e=>e.type===t);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b)),a+' / '+b);
const talent=name=>Object.entries(catalog.combat.talents).find(([,v])=>v.name===name)[0];

function singleWeaponBuild(name) {
  const model=catalog.weapons.find(w=>w.name===name);
  const active=model.category==='Pistol'?'sidearm':'primary';
  const entry=loadout.defaultWeapon(catalog,model);
  return {schema:1,build:catalog.build,id:name,kind:'loadout',active,weapons:{[active]:entry},gear:{}};
}

for (const name of ['莱克星顿','丰收之人','拖把']) {
  test(name+' retains its native stats and executes its selected weapon talent',()=>{
    const build=singleWeaponBuild(name);
    const entry=build.weapons[build.active];
    entry.talent=talent('游骑兵');
    const scene={...p('ordinary').scenario,durationUs:1e6};
    config.readConfiguration(catalog,{schema:2,build:catalog.build,builds:[build],scenario:scene});
    const result=api.simulateCombat(catalog,build,scene);
    assert.ok(result.stats.shots>0 && result.totals.effective>0);
    assert.deepEqual(result.weapon.controls.map(c=>c.def.uid),[entry.talent]);
    const {panel,sums,contributions}=result.weapon;
    if(name==='莱克星顿')assert.deepEqual([sums.typeDamage,sums.healthDamage,sums.outOfCoverDamage],[.15,.21,.1]);
    if(name==='丰收之人'){assert.equal(panel.rpm,149);near(result.weapon.native.physicalNear,545.840027);}
    if(name==='拖把'){
      const recovery=contributions.find(c=>c.name==='击杀时回复装甲');
      assert.equal(recovery.value,.1);assert.equal(recovery.stat,null);
    }
  });
}

test('linked laser remains equipped without changing the panel or imposing pulse on the target',()=>{
  const laser='346395BC5D4C0E18000536782439EDEF', build=singleWeaponBuild('莱克星顿');
  build.weapons.primary.talent=talent('停搏');
  const scene={...p('ordinary').scenario,durationUs:1e6,conditions:{pulse:false}};
  const bare=api.simulateCombat(catalog,build,scene);
  const bonuses=catalog.combat.attachments[laser].bonuses;
  assert.ok(bonuses.some(b=>b.native==='DamageDoneToElitesModBonus'));
  assert.ok(bonuses.every(b=>b.value===0));
  build.weapons.primary.mods.UnderbarrelSocket=laser;
  const equipped=api.simulateCombat(catalog,build,scene);
  assert.deepEqual(equipped.weapon.panel,bare.weapon.panel);
  assert.equal(equipped.totals.effective,bare.totals.effective);
  assert.equal(build.weapons.primary.mods.UnderbarrelSocket,laser);
  const pulsed=api.simulateCombat(catalog,build,{...scene,conditions:{pulse:true}});
  assert.ok(pulsed.totals.effective>equipped.totals.effective);
});

test('a named model with a changed generation binding or missing choice pool still requires review',()=>{
  const w=catalog.weapons.find(w=>w.name==='莱克星顿');
  const missing='未定位该型号固定效果';
  assert.ok(support.weaponSupport(catalog,{...w,generationConfig:['unknown']}).reasons.includes(missing));
  const db=catalog.combat;
  const withoutGrant={...catalog,combat:{...db,grants:{...db.grants,[w.uid]:{}}}};
  assert.ok(support.weaponSupport(withoutGrant,w).reasons.includes(missing));
});

test('a nonzero unsupported attachment write is rejected even with a known display label',()=>{
  const laser='346395BC5D4C0E18000536782439EDEF', build=singleWeaponBuild('莱克星顿');
  build.weapons.primary.mods.UnderbarrelSocket=laser;
  const db=catalog.combat, attachment=db.attachments[laser];
  for(const native of ['DamageDoneToElitesModBonus','WeaponNegativeRPMModBonus','UnknownAttachmentWrite','toString']){
    const bonuses=attachment.bonuses.map(b=>b.native==='DamageDoneToElitesModBonus'?{...b,native,name:'射速',value:.1}:b);
    const changed={...catalog,combat:{...db,attachments:{...db.attachments,[laser]:{...attachment,bonuses}}}};
    assert.throws(()=>loadout.resolveFighter(changed,build),e=>e.name==='Unsupported' && e.reasons.includes(native));
  }
});

test('an unknown firing mode cannot use ordinary weapon timing', () => {
  const weapon = catalog.weapons.find(w => support.weaponSupport(catalog,w).reasons.length === 0);
  const mode = 'UnmappedFireEvent';
  const status = support.weaponSupport(catalog,{...weapon,mode});
  assert.ok(status.reasons.some(reason => reason.includes(mode)));
  const native = catalog.combat.weapons[weapon.uid];
  const extended = {...catalog,combat:{...catalog.combat,weapons:{...catalog.combat.weapons,
    [weapon.uid]:{...native,nativeFlags:[...native.nativeFlags,'fire-mode:'+weapon.mode+','+mode,'unmapped-trigger']}}}};
  const reasons = support.weaponSupport(extended,weapon).reasons;
  assert.ok(reasons.some(reason => reason.includes(mode)));
  assert.ok(reasons.some(reason => reason.includes('unmapped-trigger')));
});

function timingCase(adapters,durationUs) {
  const data=p('grid'), b=data.builds[0];
  b.talents=adapters.map(adapter=>{
    const uid=Object.keys(catalog.combat.talents).find(uid=>api.describeTalent(catalog,uid).adapter===adapter);
    assert.ok(uid,adapter);
    return {uid,mode:'auto'};
  });
  Object.assign(b.panel,{magazine:250,criticalChance:0});
  Object.assign(data.scenario,{durationUs,headGivenHit:0,hitChance:1});
  data.scenario.policies.random='expected';
  return data;
}

test('one pulsed shotgun volley gives one Heartbreaker stack and individual Striker stacks',()=>{
  const data=timingCase(['heartbreaker','striker'],1);
  data.builds[0].panel.pellets=8;
  data.scenario.conditions.pulse=true;
  const r=run(data);
  assert.equal(r.stats.hits,8);
  assert.equal(r.effects.find(e=>e.name==='突袭者赌注').history.at(-1)[1],8);
  assert.deepEqual(r.events.filter(e=>e.reason==='pulsed-hit').map(e=>e.stacks),[1]);
});

test('Scorpio cannot renew a capped mark and Alejandro refreshes cover time only on a kill',()=>{
  const data=timingCase(['scorpio'],26e6);
  const marks=run(data).events.filter(e=>e.status==='scorpio');
  const i=marks.findIndex(e=>e.stacks===9);
  assert.ok(i>0 && i+1<marks.length);
  assert.equal(marks[i+1].stacks,1);
  assert.ok(marks[i+1].timeUs>=marks[i].expiresUs);
  const cover=timingCase(['alejandro'],27e6);
  cover.builds[0].panel.rpm=300;
  cover.scenario.conditions.cover=true;
  const expired=()=>run(cover).events.filter(e=>e.reason==='expired').map(e=>e.timeUs);
  assert.deepEqual(expired(),[15e6]);
  cover.scenario.kills={mode:'manual',times:[{timeUs:10e6}]};
  assert.deepEqual(expired(),[25e6]);
});

test('Breadbasket ignores leg hits and expires at reload start, while Iron Lung clears on reload completion',()=>{
  const data=timingCase(['breadbasket','ironLung'],4e6);
  data.scenario.actions=[{type:'stop',timeUs:1.9e6+1},{type:'reload',timeUs:2e6}];
  const r=run(data), start=events(r,'reload.start')[0], complete=events(r,'reload.complete')[0];
  assert.ok(r.events.some(e=>e.reason==='body' && e.stacks>0));
  assert.equal(r.events.find(e=>e.reason==='reload-start').timeUs,start.timeUs);
  assert.equal(r.events.find(e=>e.reason==='barrel-reset').timeUs,complete.timeUs);
  data.scenario.conditions.legGivenBody=1;
  const legs=run(data);
  assert.ok(events(legs,'impact.hit').every(e=>e.part==='leg'));
  assert.ok(!legs.events.some(e=>e.reason==='body'));
});

test('a short move gates Sawyer even after stopping and an ineligible kill preserves Pummel progress',()=>{
  const data=timingCase(['standGround'],15e6);
  data.scenario.actions=[{type:'motion',value:'move',timeUs:2.1e6},{type:'motion',value:'stationary',timeUs:2.2e6}];
  const ticks=run(data).events.filter(e=>e.reason==='stationary').map(e=>e.timeUs);
  assert.deepEqual(ticks.slice(0,3),[1e6,2e6,13e6]);
  const kills=timingCase(['pummel'],2e6);
  const uid=talent('拳拳到肉'), threshold=api.describeTalent(catalog,uid).params[0];
  kills.builds[0].talents=[{uid,mode:'auto'}];kills.scenario.policies.pummelKill='body';
  const tags=[false,true,...Array(threshold-1).fill(false)];
  kills.scenario.kills={mode:'manual',times:tags.map((head,i)=>({timeUs:(i+1)*1e5,head}))};
  const refill=run(kills).events.filter(e=>e.type==='ammo.change' && e.reason==='body-kills');
  assert.deepEqual(refill.map(e=>e.timeUs),[tags.length*1e5]);
});

test('Elmo clears at threshold, builds a fresh counter before reload and excludes shock shots',()=>{
  const data=timingCase(['actumEst'],29e6);
  data.builds[0].panel.magazine=120;
  const r=run(data), complete=r.events.find(e=>e.reason==='shock-charge-complete');
  const grant=r.events.find(e=>e.status==='shock-magazine-loaded');
  assert.equal(complete.stacks,0);assert.ok(complete.timeUs<grant.timeUs);
  assert.equal(r.events.filter(e=>e.reason==='shock-magazine-charge' && e.timeUs>complete.timeUs && e.timeUs<grant.timeUs).length,20);
  const fired=new Set(r.events.filter(e=>e.status==='shock-round-fired').map(e=>e.timeUs));
  assert.ok(fired.size>=100);
  assert.ok(!r.events.some(e=>e.reason==='shock-magazine-charge' && fired.has(e.timeUs)));
  data.builds[0].panel.magazine=100;
  const empty=run(data);
  assert.equal(empty.events.find(e=>e.status==='shock-magazine-loaded').timeUs,
    empty.events.find(e=>e.reason==='shock-charge-complete').timeUs);
});

test('Precision Strike retains spent stacks during the buff and clears them once at expiry',()=>{
  const data=timingCase(['precisionStrike'],9e6), s=data.scenario;
  s.distanceM=30;
  s.kills={mode:'manual',times:[{timeUs:.5e6},{timeUs:2.1e6}]};
  s.actions=[{type:'distance',timeUs:1e6,value:5},{type:'distance',timeUs:2e6,value:30},{type:'distance',timeUs:3e6,value:5}];
  const r=run(data), active=r.events.filter(e=>e.status==='close-damage');
  assert.equal(active.length,1);
  assert.deepEqual(r.events.filter(e=>e.reason==='long-range-kill').map(e=>e.timeUs),[.5e6]);
  assert.deepEqual(r.events.filter(e=>e.reason==='close-damage-expired').map(e=>e.timeUs),[active[0].expiresUs]);
});

test('fixed representative burst retains the helmet and mechanical rules, and conditional grids use the same snapshot',()=>{
  const data=timingCase(['perfectDetermined'],.5e6), b=data.builds[0], s=data.scenario;
  b.talents[0].mode='max';b.panel.volley=1e8;s.headGivenHit=1;
  s.target={kind:'npc-preset',archetype:'tank',role:'Elite',fixedForBurst:true};
  assert.ok(events(run(data),'impact.hit').every(e=>!e.head));
  s.target.archetype='bigdog';
  assert.ok(events(run(data),'impact.hit').every(e=>e.head && e.critical));
  s.target.critEligible=false;
  assert.ok(events(run(data),'impact.hit').every(e=>e.head && !e.critical));
  const grid=timingCase(['headhunter','sledgehammer'],1);
  grid.builds[0].talents.forEach(t=>t.mode='max');
  grid.builds[0].modifiers=[modifier('outOfCoverDamage',.15,'target'),modifier('armorDamage',.1,'target')];
  grid.scenario.target={kind:'invincible',armorRatio:.67,outOfCoverRatio:.4};
  const conditional=run(grid).conditionalGrids;
  for (const [pool,ratio] of [['armor',1],['health',0]]) for (const [key,out] of [['cover',0],['ooc',1]]) {
    grid.scenario.target={kind:'invincible',armorRatio:ratio,outOfCoverRatio:out};
    assert.deepEqual(conditional[pool][key],run(grid).shot.grid);
  }
});

function whiplashCase(){
  const model=catalog.weapons.find(w=>w.name==='GR9');
  const build={schema:1,build:catalog.build,id:'换枪测试',kind:'loadout',weapons:{primary:loadout.defaultWeapon(catalog,model)},gear:{}};
  const scenario={...p('ordinary').scenario,durationUs:60e6,policies:{random:'expected',reload:'dynamic-progress'}};
  return {build,scenario};
}

before(async()=>{
  api=await import('../simulator/index.mjs');analysis=await import('../simulator/analysis.mjs');
  loadout=await import('../simulator/loadout.mjs');support=await import('../simulator/mechanisms.mjs');
  config=await import('../simulator/configuration.mjs');encounter=await import('../simulator/encounter.mjs');
  ({makePreset,validationPresets:presets}=await import('../simulator/presets.mjs'));
  catalog=await api.readCombatCatalog(...await Promise.all(['projection','combat'].map(n=>read('data/damage-simulator/'+n+'.json'))));
});

test('single-shot highlighting counts the white armor bar, excludes destructible parts and compares the full volley before rounding',async()=>{
  const {singleShotCells}=await import('../simulator/wiki-ui/results-panel.mjs');
  const scene=timingCase([],1);
  scene.builds[0].panel.pellets=2;
  const cells=(archetype,role,kind='npc-preset')=>{
    scene.scenario.target=kind==='invincible'?{kind,armorRatio:.3}:{kind,archetype,role,difficulty:4,party:4};
    const result=run(scene);
    const pools=result.targets[0].initial;
    const limit=kind==='invincible'?100:pools.health+pools.ordinaryArmor;
    result._burstShot={...result.shot,grid:{body:(limit-.25)/2,critBody:limit/2,head:(limit+.25)/2,critHead:(limit+1)/2}};
    return {cells:singleShotCells(result),pools,limit};
  };
  const elite=cells('assault','Elite');
  assert.ok(elite.pools.ordinaryArmor>0 && elite.cells[0].damage>elite.pools.health);
  assert.deepEqual(elite.cells.map(c=>c.aboveHealthBar),[false,false,true,true]);
  for (const name of ['tank','bigdog']) {
    const plated=cells(name,'Elite');
    assert.equal(plated.pools.ordinaryArmor,0);
    assert.ok(plated.pools.part>plated.limit);
    assert.equal(plated.cells[2].damage,null);
    const runWithPlate=run(scene);
    runWithPlate._burstShot={...runWithPlate.shot,grid:{...runWithPlate.shot.grid,body:(plated.limit+1)/2}};
    assert.deepEqual(singleShotCells(runWithPlate)[0],{damage:plated.limit+1,aboveHealthBar:true});
  }
  assert.ok(cells(null,null,'invincible').cells.every(c=>!c.aboveHealthBar));
});

test('carried weapons never fire and only an enabled holster effect changes the main weapon trajectory', async()=>{
  const {build,scenario}=whiplashCase();
  const baseline=api.simulate(catalog,build,scenario);
  const {weaponDestination}=await import('../simulator/wiki-ui/prototype-state.mjs');
  const whip=catalog.weapons.find(w=>w.name==='鞭挞');
  const ordinaryPistol=catalog.weapons.find(w=>w.category==='Pistol' && w.kind==='normal');
  const otherExotic=catalog.weapons.find(w=>w.category!=='Pistol' && w.kind==='exotic');
  assert.equal(build.weapons.sidearm,undefined);
  build.weapons.sidearm={...loadout.defaultWeapon(catalog,whip),holstered:true};
  assert.equal(weaponDestination(catalog,build,'primary',ordinaryPistol),null);
  assert.equal(weaponDestination(catalog,build,'primary',otherExotic),null);
  assert.equal(weaponDestination(catalog,build,'sidearm',ordinaryPistol),'sidearm');
  assert.deepEqual(loadout.fighterSlots(build),['primary']);
  const saved=config.readConfiguration(catalog,{schema:2,build:catalog.build,scenario,builds:[build]});
  assert.deepEqual(api.simulate(catalog,saved.builds[0],scenario).curves,baseline.curves);
  build.extraMechanisms={whiplash:true};
  const linked=api.simulate(catalog,build,scenario);
  assert.notDeepEqual(linked.curves,baseline.curves);
  assert.ok(events(linked,'reload.start').some(e=>e.reason==='whiplash-swap'));
  assert.deepEqual(linked.weapon.panel,baseline.weapon.panel);
  build.weapons={sidearm:loadout.defaultWeapon(catalog,ordinaryPistol)};
  build.active='sidearm';
  assert.equal(weaponDestination(catalog,build,'secondary',ordinaryPistol),null);
  assert.equal(weaponDestination(catalog,build,'primary',otherExotic),'primary');
});

test('Whiplash uses the native holster interval and a four-phase swap; switch speed changes reload share and 60s DPS',()=>{
  const {build,scenario}=whiplashCase();
  const ordinary=api.simulate(catalog,build,scenario);
  build.extraMechanisms={whiplash:true};
  const whip=catalog.weapons.find(w=>w.name==='鞭挞');
  build.weapons.sidearm=loadout.defaultWeapon(catalog,whip);
  const run=api.simulate(catalog,build,scenario);
  const timing=run.weapon.extraMechanisms.whiplash;
  assert.equal(timing.cooldownUs,5e6);
  // Each standing in-combat clip is 2/3 s. GR9 has speed 1, and Whiplash's
  // 1.55 class multiplier and 50% underbarrel reach the local animation cap of 2.
  assert.equal(timing.roundTripUs,2e6);
  const starts=events(run,'reload.start'),ends=events(run,'reload.complete');
  assert.ok(starts[0].timeUs>timing.cooldownUs && starts.length>=2);
  for(const [i,start] of starts.entries()){
    assert.equal(start.reason,'whiplash-swap');
    assert.equal(ends[i].parentId,start.id);
    assert.equal(ends[i].timeUs-start.timeUs,timing.roundTripUs);
    const ammo=events(run,'ammo.change').find(e=>e.parentId===start.id);
    assert.equal(ammo.timeUs-start.timeUs,timing.legUs);
    assert.equal(ammo.after,run.weapon.panel.magazine);
  }
  assert.ok(run.average.effective>ordinary.average.effective);
  assert.ok(api.analyze(run).reloadShare<api.analyze(ordinary).reloadShare);
  build.modifiers=[modifier('switchSpeedBonus',.5)];
  const quick=api.simulate(catalog,build,scenario);
  assert.equal(quick.weapon.extraMechanisms.whiplash.legUs,Math.round(1e6*(2/3/1.5+2/3/2)));
  assert.ok(api.analyze(quick).reloadUs<api.analyze(run).reloadUs);
  build.active='sidearm';
  assert.throws(()=>api.resolveFighter(catalog,build),/鞭挞.*奇特/);
  assert.throws(()=>api.readConfiguration(catalog,{schema:2,build:catalog.build,builds:[build],scenario}),/鞭挞.*奇特/);
});

test('Whiplash first becomes ready after holster time, including idle time; returning starts a fresh interval',()=>{
  const {build,scenario}=whiplashCase();build.extraMechanisms={whiplash:true};
  const first=2e6;
  function reloads(at,more=[]) {
    const actions=[{type:'stop',timeUs:first+1},{type:'reload',timeUs:at},...more];
    const run=api.simulate(catalog,build,{...scenario,firstShotUs:first,durationUs:16e6,actions});
    return events(run,'reload.start').map(e=>[e.timeUs,e.reason]);
  }
  assert.deepEqual(reloads(first+5e6-1),[[first+5e6-1,undefined]]);
  const at=first+5e6;
  const leg=api.resolveFighter(catalog,build).extraMechanisms.whiplash.legUs;
  const returned=at+2*leg;
  const fire=[{type:'fire',timeUs:returned+1},{type:'stop',timeUs:returned+2}];
  assert.deepEqual(reloads(at,[...fire,{type:'reload',timeUs:returned+5e6-1}]),
    [[at,'whiplash-swap'],[returned+5e6-1,undefined]]);
  assert.deepEqual(reloads(at,[...fire,{type:'reload',timeUs:returned+5e6}]),
    [[at,'whiplash-swap'],[returned+5e6,'whiplash-swap']]);
});

test('Whiplash refills both long guns from finite reserves once on draw and a cancelled swap cannot refill later',()=>{
  const {build,scenario}=whiplashCase();
  build.extraMechanisms={whiplash:true};
  build.weapons.secondary=p('loadout').builds[0].weapons.primary;
  const actions=[{type:'swap',slot:'secondary',timeUs:2e5},{type:'stop',timeUs:8e5},{type:'reload',timeUs:6e6}];
  const simulate=extra=>api.simulate(catalog,build,{...scenario,durationUs:10e6,reserve:2,actions:[...actions,...extra]});
  const refunds=r=>events(r,'ammo.change').filter(e=>e.reason==='whiplash-swap');
  const both=refunds(simulate([]));assert.equal(both.length,2);
  assert.notEqual(both[0].weaponInstance,both[1].weaponInstance);
  assert.ok(both.every(e=>e.delta===2 && e.reserve===0));
  const cancel=simulate([{type:'swap',slot:'primary',timeUs:6e6+1}]);
  assert.equal(refunds(cancel).length,0);
  assert.ok(cancel.events.some(e=>e.status==='reload-interrupted'));
});
test('catalog identifies all weapons and talents, preserves exact M1 growth and selected current NPC inventory',()=>{
  const db=catalog.combat;
  assert.equal(Object.keys(db.npcs).length,2424);
  assert.equal(Object.keys(db.profiles).length,431);
  assert.ok(!Object.values(db.npcs).some(row=>/(?:^|_)ca0[78](?:_|$)/i.test(row.native)));
  const selectable=Object.values(db.npcs).filter(row=>['ordinary','special-routing'].includes(row.group)
    && Object.keys(db.profiles[row.profile]?.cases??{}).length);
  assert.equal(selectable.length,1283);
  assert.ok(!selectable.some(row=>/test|(?:^|_)default(?:_|$)/i.test(row.native)));
  // Dialogue and follow fixtures have ordinary names. The range uses some of the same development assets.
  for (const uid of ['BF7470CE588F306300007CF5766E61D9','BF7470CE58AC0B0500007CFC903ACE09','BF7AF8C8551036730000F6F51FE20306'])
    assert.ok(!Object.hasOwn(db.npcs,uid));
  for (const name of ['boo_shootingtarget_target','boo_shootingtarget2','boo_shootingtarget3'])
    assert.ok(selectable.some(row=>row.native===name));
  const boss=db.npcs.C54B7AE26B05BC8D00040A8EBD5181BC;
  assert.deepEqual([boss.name,boss.group,boss.profile],['约库尔','special-routing','C54B7AE26B05C2EC000424C079CD2372/Named/0']);
  const growth=db.profiles[boss.profile].cases;
  assert.equal(Object.keys(growth).length,48);
  for (const level of [30,40]) for (let d=1;d<=6;d++) for (let party=1;party<=4;party++) {
    const pair=growth[[level,d,party].join('/')];
    assert.equal(pair.length,2);
    assert.ok(pair.every(value=>Number.isFinite(value)&&value>0));
  }
  assert.deepEqual(growth['40/4/4'],[7410250.47702938,96376090.01916824]);
  assert.ok(!db.items['40EFA9D56A9ECB1E000395BAEE0D0B53']&&!db.grants['40EFA9D56A9ECB1E000395BAEE0D0B53']);
  assert.ok(db.talents['5D4179F15D7A121100066AB52BE20482']);
  const shared=db.grants['4CDCE5B25A9FB69D0008686157EE729B'].OrangeChoice;
  assert.equal(new Set(shared).size,24);
  assert.deepEqual(shared,db.grants['4CDCE5B25BADEC1D0002B4DB43DDF762'].OrangeChoice);
  assert.equal(Object.keys(db.weapons).length,catalog.weapons.length);
  for(const w of catalog.weapons){const r=support.weaponSupport(catalog,w);assert.ok(r.status);assert.equal(r.uid,w.uid);}
  for(const t of catalog.talents){const d=support.describeTalent(catalog,t.uid);assert.ok(d.reason && d.status);assert.equal(d.uid,t.uid);}
  for(const n of catalog.npcs)for(const row of n.cases){
    const data=encounter.npcProjection(catalog,{uid:n.uid,...row,route:'health-only'});
    near(data.health,row.health);near(data.nativeArmor,row.nativeArmor);
  }
  const u=Object.keys(db.npcs).find(u=>db.npcs[u].group==='noncombat');
  assert.throws(()=>encounter.npcProjection(catalog,{uid:u,route:'health-only'}),/未开放/);
});
test('every validation preset runs, retains accounting identity and exports a versioned replay',()=>{
  for(const [id] of presets){
    const data=p(id), imported=config.readConfiguration(catalog,config.writeConfiguration(catalog,data));
    assert.deepEqual(imported.builds,data.builds);
    for(const [i] of data.builds.entries()){
      const r=run(data,i);assert.ok(r.curves.theoretical.length,id);
      if(r.kind!=='combat-trace'){assert.throws(()=>api.exportEvents(r));continue;}
      const exportData=api.exportEvents(r);
      const back=api.readEventExport(JSON.stringify(exportData));
      assert.deepEqual(back.totals,r.totals,id);
      near(r.totals.effective,r.curves.effective.at(-1)?.[1]??0);
      near(r.totals.requested,r.totals.effective+r.totals.rejected+r.totals.overkill+r.totals.undetermined);
      assert.equal(events(r,'damage.resolved').length,events(r,'damage.raw_notice').length);
      assert.equal(events(r,'damage.resolved').length,events(r,'damage.final_notice').length);
      assert.equal(new Set(events(r,'actor.kill').map(e=>e.entityInstance)).size,r.stats.kills);
    }
  }
});
test('passive build and final panel use one four-grid calculation',()=>{
  const data=p('loadout');const b=data.builds[0],f=loadout.resolveFighter(catalog,b);
  for(const field of ['weaponDamage','typeDamage','healthDamage'])assert.ok(f.contributions.some(x=>x.stat===field),field);
  const manual={schema:1,build:catalog.build,kind:'panel',id:'manual',panel:f.panel,modifiers:[]};
  for(const [stat,k] of [['healthDamage','health'],['armorDamage','ordinaryArmor'],['outOfCoverDamage','outOfCover']])
    manual.modifiers.push({stat,value:f.targetBonuses[k],scope:'target',op:'add',source:'resolved'});
  assert.deepEqual(run(data).shot,api.simulate(catalog,manual,data.scenario).shot);
  const altered=structuredClone(b);altered.gear.chest=altered.gear.mask;
  assert.throws(()=>loadout.resolveFighter(catalog,altered),/部位/);
  const bad=structuredClone(b);bad.weapons.primary.mods.MuzzleSocket='bad';assert.throws(()=>loadout.resolveFighter(catalog,bad),/配件/);
  const over=structuredClone(b);over.weapons.primary.rolls[0].value=10000;assert.throws(()=>loadout.resolveFighter(catalog,over),/Invalid/);
  const notGranted=structuredClone(b);notGranted.talents=[{uid:talent('基利和库力奇'),mode:'auto'}];
  assert.throws(()=>loadout.resolveFighter(catalog,notGranted),/授予/);
});
test('weapon third roll and Fox’s Prayer both increase damage to out-of-cover targets',()=>{
  const {builds:[build],scenario}=p('loadout');
  const primary=build.weapons.primary;
  const model=catalog.weapons.find(w=>w.uid===primary.uid);
  const roll=loadout.weaponRollSlots(catalog,model)[2].find(r=>r.name==='对离开掩体目标的伤害');
  primary.rolls[2]={id:roll.id,value:10};
  build.gear.kneepads=loadout.defaultGear(catalog,'5D4179F15D7B64B3000519A333E11BE3');
  near(loadout.resolveFighter(catalog,build).targetBonuses.outOfCover,0.18);

  const shotDamage=outOfCover=>{
    const target={...scenario.target,outOfCover,critEligible:false};
    const trace=api.simulateCombat(catalog,build,{...scenario,target,headGivenHit:0,durationUs:1e5});
    return events(trace,'damage.resolved')[0].effective;
  };
  const inCover=shotDamage(false), outOfCover=shotDamage(true);
  assert.ok(inCover>0);
  near(outOfCover,inCover*1.18);
});
test('expected combat and burst DPS respect cover uptime on pool, custom and NPC members',()=>{
  const data=p('grid'),s=data.scenario,build=data.builds[0];
  build.modifiers=[modifier('outOfCoverDamage',.2,'target')];
  Object.assign(s,{durationUs:200000,hitChance:.4});
  s.policies.random='expected';
  for (const member of [s.target,{id:'armor',armor:'unbounded'},p('npc').scenario.target]) {
    const simulate=fields=>{
      s.target={kind:'entities',members:[{...member,...fields}]};
      return run(data);
    };
    const covered=simulate({outOfCover:false}),exposed=simulate({outOfCover:true});
    assert.equal(simulate({outOfCoverRatio:0,outOfCover:true}).totals.effective,covered.totals.effective);
    assert.equal(simulate({outOfCoverRatio:1}).totals.effective,exposed.totals.effective);
    const half=simulate({outOfCoverRatio:.5});
    const factor=1+.5*covered.weapon.targetBonuses.outOfCover;
    assert.equal(half.targets[0].outOfCoverRatio,.5);
    near(half.totals.effective,covered.totals.effective*factor);
    near(half.static.burstDps,covered.static.burstDps*factor);
    for (const value of [-.1,1.2,NaN]) assert.throws(()=>simulate({outOfCoverRatio:value}),TypeError);
  }
});

function teamEffect(name,fields={}) {
  const uid=talent(name),def=api.describeTalent(catalog,uid);
  return {uid,source:name,recipient:def.teamRecipient,startUs:0,endUs:30e6,...fields};
}

test('all team-only sources keep their native parameters and cannot be enabled as personal talents',async()=>{
  const {buildTeamBuffCatalog,teamEntry,collectTeamContributions}=await import('../simulator/wiki-ui/team-panel.mjs');
  const defs=new Map(Object.keys(catalog.combat.talents).map(uid=>[uid,api.describeTalent(catalog,uid)]));
  const groups=buildTeamBuffCatalog(defs);
  assert.equal(groups.length,16);
  for(const [name,receiver,value,stat] of [
    ['红、白及蓝','target',.30,'amplifiedDamage'],['羁绊','player',.30,'criticalDamage'],
    ['举手之劳','player',.45,'outOfCoverDamage'],['败血休克','target',.20,'amplifiedDamage'],
    ['弱点利用','target',.15,'amplifiedDamage'],['攻击指令','target',.10,'amplifiedDamage'],
    ['惊愕','player',.30,'outOfCoverDamage'],['爆破专家战术链接','player',.05,'outOfCoverDamage'],
    ['精准射手战术链接','player',.10,'headFlat'],['生存专家战术链接','player',.10,'amplifiedDamage'],
    ['烈焰之墙战术链接','player',.10,'amplifiedDamage'],
  ]){
    const d=defs.get(talent(name));
    assert.equal(d.teamRecipient,receiver,name);
    if(!['红、白及蓝','羁绊','败血休克','惊愕'].includes(name))assert.deepEqual(d.controls,['off'],name);
    const g=groups.find(g=>g.key===d.teamAdapter),v=g.variants.at(-1),entry=teamEntry(g,v);
    assert.equal(entry.uid,d.uid);
    assert.match(v.label,new RegExp(Math.round(value*100)+'%'));
    const rows=collectTeamContributions({_team:[teamEntry(g,g.variants[0]),entry,entry]},defs);
    assert.equal(rows.length,1);
    assert.equal(rows[0].stat,stat);near(rows[0].value,value);
  }
  assert.match(groups.find(g=>g.key==='scorpio').variants[0].label,/9 层/);
});

test('out-of-cover team modifiers add to the target bucket once across shots, fractional exposure and conditional grids',()=>{
  const data=timingCase([],2e5),s=data.scenario,b=data.builds[0];
  b.modifiers=[modifier('outOfCoverDamage',.2,'target')];
  const field=teamEffect('举手之劳'),chest=teamEffect('举手之劳',{chest:true});
  const startling=teamEffect('惊愕'),demolition=teamEffect('爆破专家战术链接');
  const simulate=(team,ratio=1)=>{s.team=team;s.target.outOfCoverRatio=ratio;return run(data);};
  const base=simulate([],0);
  near(simulate([field]).shot.perShot,base.shot.perShot*1.50);
  near(simulate([chest]).shot.perShot,base.shot.perShot*1.65);
  b.talents=[{uid:startling.uid,mode:'max'}];
  for(const ratio of [0,.5,1]){
    const result=simulate([field,chest,startling,startling,demolition,demolition],ratio);
    const factor=1+ratio*(.20+.45+.30+.05);
    near(result.shot.perShot,base.shot.perShot*factor);
    near(result.totals.effective,base.totals.effective*factor);
    near(result.static.burstDps,base.static.burstDps*factor);
    for(const pool of Object.values(result.conditionalGrids))near(pool.ooc.body,pool.cover.body*2);
    near(result.weapon.targetBonuses.outOfCover,.2);
  }
  b.talents[0].mode='auto';
  s.actions=[{timeUs:1e5,type:'suppress'}];
  s.durationUs=15.2e6;
  const amounts=events(simulate([{...field,endUs:1e5}]),'damage.resolved').map(e=>e.requested);
  near(amounts[0],150000);near(amounts[1],150000);near(amounts.at(-1),120000);
});

test('own and allied red flags, Scorpio and pulse effects use strongest per family on the affected target',()=>{
  const data=timingCase([],3e5),s=data.scenario,b=data.builds[0];
  const red=teamEffect('红、白及蓝'),pack=teamEffect('红、白及蓝',{backpack:true});
  const venom=teamEffect('败血休克'),pulse=teamEffect('弱点利用'),order=teamEffect('攻击指令');
  const shot=(...team)=>{s.team=team;return run(data).shot.grid.body;};
  const zero=shot();
  near(shot(red),zero*1.15);near(shot(pack,red),zero*1.3);
  near(shot(pulse),zero);s.conditions.pulse=true;
  near(shot(pulse,pulse),zero*1.15);s.conditions.pulse=false;
  near(shot(order,pulse),zero*1.10*1.15);
  b.talents=[{uid:red.uid,mode:'max'},{uid:venom.uid,mode:'max'}];
  near(shot(pack,red,venom,venom),zero*1.3*1.2);
  b.talents.push({uid:talent('爱国强化'),mode:'auto'});
  near(shot(red,venom,order,order,pulse),zero*1.3*1.2*1.1*1.15);
  b.talents=[];
  s.target={kind:'entities',members:[{id:'a',health:1e9},{id:'b',health:1e9}]};
  s.actions=[{type:'target',id:'b',timeUs:1e5}];
  s.team=[{...pack,targetId:'a'},{...venom,targetId:'b',endUs:2e5}];
  const requests=events(run(data),'damage.resolved');
  assert.deepEqual(requests.map(e=>e.targetId),['a','b','b']);
  requests.forEach((e,i)=>near(e.requested,zero*[1.30,1.20,1][i]));
  for(const e of [{...red,recipient:'player'},{...pack,backpack:1},{...venom,backpack:true},{...red,chest:true}]){
    s.team=[e];
    assert.throws(()=>run(data),TypeError);
    assert.throws(()=>config.readConfiguration(catalog,data),TypeError);
  }
});

test('Beacon applies one critical damage tier within ten meters including the wearer and deployed skill',()=>{
  const data=timingCase(['bond'],1),s=data.scenario,b=data.builds[0];
  const bonus=(allyDistanceM,skillObjectDistanceM,team=[])=>{
    Object.assign(s,{conditions:{allyDistanceM,skillObjectDistanceM},team});
    const {body,critBody}=run(data).shot.grid;
    return critBody/body-1-b.panel.criticalDamage;
  };
  near(bonus(11,11),0);near(bonus(11,10),.15);near(bonus(10,10),.30);
  const ally=teamEffect('羁绊',{distanceM:10});
  near(bonus(11,10,[ally,ally]),.30);near(bonus(10,10,[ally]),.30);
  near(bonus(11,10,[{...ally,distanceM:10.1}]),.15);
  b.talents.push({uid:talent('同伴'),mode:'auto'});
  const before=run(data).shot.grid.body;
  near(bonus(11,2),.15);
  assert.ok(run(data).shot.grid.body>before);
  b.talents[0].mode='off';near(bonus(1,1),0);near(bonus(1,1,[ally]),.30);
});

test('tactical links use enemy distance from the link source, status and headshot eligibility',()=>{
  const data=timingCase([],1),s=data.scenario;
  const fire=teamEffect('烈焰之墙战术链接',{enemyDistanceM:10}),sharp=teamEffect('精准射手战术链接',{enemyDistanceM:11});
  const survival=teamEffect('生存专家战术链接');
  const shot=(...team)=>{s.team=team;return run(data).shot.grid;};
  const base=shot();
  near(shot(sharp,sharp).body,base.body);
  near(shot(sharp).head,base.head+base.body*.10);
  near(shot({...sharp,enemyDistanceM:10}).head,base.head);
  near(shot(fire,fire).body,base.body*1.1);
  near(shot({...fire,enemyDistanceM:10.01},survival).body,base.body);
  s.conditions.burn=true;
  near(shot(fire,survival,survival).body,base.body*1.1*1.1);
});

test('a teammate Future chest uses the native bonus during full armor and its active interval',()=>{
  const data=p('grid'),s=data.scenario,build=data.builds[0];
  Object.assign(s,{headGivenHit:0,durationUs:300000});
  s.policies.random='expected';
  build.panel.criticalChance=0;
  const future=api.describeTalent(catalog,talent('地面控制'));
  const chest=api.describeTalent(catalog,talent('战术优势'));
  const entry={uid:future.uid,source:'ally',recipient:'player',startUs:0,endUs:200000};
  s.team=[entry];
  s.actions=[{type:'armor',timeUs:100000,value:.5},{type:'armor',timeUs:200000,value:1}];
  const amounts=()=>events(run(data),'damage.resolved').map(e=>e.requested);
  const base=build.panel.volley;
  const ordinary=amounts();
  const buffed=bonus=>Math.floor(Math.fround(base*(1+bonus)));
  assert.deepEqual(ordinary,[buffed(future.params[0]),base,base]);
  entry.chest=false;assert.deepEqual(amounts(),ordinary);
  entry.chest=true;
  assert.deepEqual(amounts(),[buffed(future.params[0]+chest.params[2]),base,base]);
  entry.chest=1;assert.throws(amounts,{name:'TypeError',message:/chest/});
  entry.uid=talent('投机取巧');entry.recipient='target';
  for (const value of [true,false]) {
    entry.chest=value;assert.throws(amounts,{name:'TypeError',message:/chest/});
  }
});
test('unadapted fixed gear talents require explicit off and preserve item and brand attributes',()=>{
  const {builds:[build],scenario}=p('loadout');
  delete build.gear.chest;
  const baseline=loadout.resolveFighter(catalog,build);
  build.gear.chest=loadout.defaultGear(catalog,'B00501356A6AFC980010EA7B3C3EE12D');
  const uid=talent('完美重新补给');
  assert.deepEqual(support.describeTalent(catalog,uid).controls,['off']);
  assert.throws(()=>loadout.resolveFighter(catalog,build),{name:'Unsupported',message:/完美重新补给/});
  build.talents=[{uid,mode:'off'}];
  const fighter=loadout.resolveFighter(catalog,build);
  near(fighter.sums.weaponDamage,baseline.sums.weaponDamage+0.15+0.06);

  const trace=api.simulateCombat(catalog,build,scenario);
  assert.ok(trace.totals.effective>0);
  const effect=trace.effects.find(e=>e.id.endsWith('/'+uid));
  assert.equal(effect?.mode,'off');
  assert.deepEqual(effect.history,[]);
});
test('three real cores and Ninja grant only existing sets one extra virtual piece',()=>{
  const db=catalog.combat,b=p('loadout').builds[0];
  const ninja=Object.keys(db.items).find(u=>db.items[u].ninja);
  b.gear.backpack=loadout.defaultGear(catalog,ninja);
  assert.equal(b.gear.backpack.rolls.length,3);
  const setId=Object.keys(db.sets).find(u=>db.sets[u].name==='突袭者战斗装备');
  for(const slot of ['mask','chest','gloves']){
    const key=Object.keys(db.items).find(u=>db.items[u].wikiId===setId && db.items[u].slot===slot);
    b.gear[slot]=loadout.defaultGear(catalog,key);
  }
  const w=loadout.resolveFighter(catalog,b);
  assert.ok(w.controls.some(r=>r.def.adapter==='striker'));
  assert.ok(w.controls.some(r=>r.def.adapter==='strikerChest'));
  assert.ok(!w.controls.some(r=>r.def.adapter==='strikerPack'));
  assert.ok(w.unlocked.some(x=>x.set===setId && x.pieces===3 && x.virtual===1));
});
test('mutually exclusive control, same-shot timing, independently timed expiry and decays',()=>{
  const data=p('timing'),b=data.builds[0],s=data.scenario;
  s.headGivenHit=0;b.panel.criticalChance=0;b.panel.rpm=60;
  const next=run(data);s.policies.trigger='trigger-shot';const at=run(data);
  assert.ok(events(at,'damage.resolved')[0].effective>events(next,'damage.resolved')[0].effective);
  b.talents.push(b.talents[0]);assert.throws(()=>run(data),/唯一/);b.talents.pop();
  b.talents[0]={...b.talents[0],mode:'initial',stacks:51};s.hitChance=0;
  assert.ok(run(data).effects[0].history.some(([t,n])=>t===1e6 && n===49));
  Object.assign(b.talents[0],{fraction:.5});assert.throws(()=>run(data),/unrecognized/);
  const ob=run(p('obliterate'));assert.ok(events(ob,'effect.state').some(e=>e.reason==='expired'));
  const coverage=p('coverage');
  const r=coverage.builds.map((_,i)=>run(coverage,i));
  for(const v of r)near(analysis.analyze(v).talents[0].coverage,.5);
  assert.notEqual(r[0].totals.effective,r[1].totals.effective);
  const paused=p('skill');const eventsSkill=events(run(paused),'effect.state');
  assert.ok(eventsSkill.some(e=>e.reason==='damage-lockout')&&eventsSkill.some(e=>e.reason==='cooldown-ready'));
});
test('state changes future reload, ammo feedback and incumbent clock, hand reload and swap keep separate clips',()=>{
  const f=p('fast');
  const [on,off]=f.builds.map((_,i)=>run(f,i));
  const reload=r=>events(r,'reload.complete')[0].timeUs-events(r,'reload.start')[0].timeUs;
  assert.ok(reload(on)<reload(off));
  const a=p('ammo');const king=run(a),boom=run(a,1);
  assert.equal(king.stats.reloadsStarted,0);assert.ok(events(boom,'ammo.change').some(e=>e.reason==='boomerang'));
  const tube=run(p('tube'));assert.ok(events(tube,'reload.round').length);assert.ok(tube.events.some(e=>e.status==='reload-interrupted'));
  const swap=run(p('swap'));assert.equal(new Set(events(swap,'weapon.fire').map(e=>e.weaponInstance)).size,3);
  const cycle=run(p('burst'));assert.ok(cycle.stats.shots>cycle.stats.triggers);
  const charge=run(p('charge'));assert.equal(events(charge,'weapon.fire')[0].timeUs,2e6);
  assert.ok(events(king,'ammo.change').every(e=>e.after-e.before===e.delta));
});
test('target crossing and immunity conserve requests and suppress precise NPC TTK',()=>{
  const data=p('routing');
  const stopped=run(data);assert.ok(stopped.totals.undetermined>0);assert.equal(stopped.stats.kills,0);
  data.scenario.policies.crossing='carry-request';const carried=run(data);assert.equal(carried.stats.kills,1);
  near(carried.totals.effective,180000);assert.equal(events(carried,'part.break').length,1);assert.equal(events(carried,'armor.zero').length,1);
  data.scenario.target.members[0].immune=true;const immune=run(data);assert.equal(immune.totals.effective,0);near(immune.totals.requested,immune.totals.rejected);
  const npc=run(p('npc'));assert.equal(npc.ttk.timeUs,null);assert.ok(npc.ttk.candidateUs>0);
  const waves=run(p('waves'));assert.equal(waves.stats.kills,3);assert.ok(waves.deaths[2].timeUs>=5e6);
});
test('true and external kills do not double-trigger, kill snapshot and separate per-target lineage',()=>{
  const d=p('headhunter'),r=run(d),hits=events(r,'damage.resolved');
  assert.ok(hits[1].requested>hits[0].requested);
  d.scenario.kills={mode:'manual',times:[{timeUs:1,head:true,amount:1234}]};const fake=run(d);
  assert.equal(events(fake,'external.kill').length,1);assert.equal(events(fake,'effect.state').filter(e=>e.reason==='lethal-head-snapshot').length,1);
  assert.equal(fake.stats.kills,5);
  const neg=run(p('negotiator'));
  assert.ok(events(neg,'damage.resolved').some(e=>e.damageSource==='negotiator' && e.targetId==='靶 2'));
  const plague=run(p('plague'));assert.ok(events(plague,'damage.resolved').some(e=>e.damageSource==='plague'));
  assert.ok(events(plague,'status.change').some(e=>e.reason==='death-transfer'));
  const binary=run(p('binary'));assert.ok(events(binary,'damage.resolved').some(e=>e.damageSource==='binary-explosion' && e.targetId==='靶 2'));
  const shoulder=run(p('shoulder'));assert.ok(events(shoulder,'damage.resolved').some(e=>e.damageSource==='offensive-primers'));
  assert.ok(events(shoulder,'actor.armor').some(e=>e.bonusFraction>0));
  const hollow=run(p('hollow'));assert.ok(events(hollow,'ammo.change').some(e=>e.roundType==='hollow-point'));
  assert.ok(events(hollow,'status.change').some(e=>e.status==='bleed-applied'));
});
test('source, recipient and range qualify team windows; random intervals repeat per seed',()=>{
  const data=p('team');
  const base=structuredClone(data);base.scenario.team=[];
  const a=run(data),b=run(base);assert.ok(a.totals.effective>b.totals.effective);
  for(const e of data.scenario.team){e.distanceM=11;e.radiusM=10;}
  near(run(data).totals.effective,b.totals.effective);
  const kills=p('kill');kills.scenario.kills.mode='random';
  const ticks=()=>events(run(kills),'external.kill').map(e=>e.timeUs);
  const first=ticks();assert.deepEqual(ticks(),first);kills.scenario.seed++;assert.notDeepEqual(ticks(),first);
});
test('sliding peak includes both boundaries in the integer clock; seed summaries and crossings',()=>{
  const a=analysis.sliding([[0,100],[2e6,170],[3e6,250]],2e6,4e6);
  assert.equal(a.peak.dps,75);
  assert.equal(analysis.sliding([],5,4).peak,null);
  const d=p('scan');d.builds.push({...structuredClone(d.builds[0]),id:'same'});
  const o={...d.scan,min:0,max:1,step:.5,samples:4};
  const first=analysis.sensitivity(catalog,d.builds,d.scenario,o);
  assert.deepEqual(first,analysis.sensitivity(catalog,d.builds,d.scenario,o));
  assert.equal(first.rows[0].builds[0].mean,0);
  for(const row of first.rows){near(row.pairedDifference.mean,0);assert.ok(row.builds[0].p05<=row.builds[0].p95);}
  assert.throws(()=>analysis.sensitivity(catalog,d.builds,d.scenario,{...o,step:.00001}),/上限/);
  const comp=p('startup'),r=analysis.compareCombat(catalog,comp.builds,comp.scenario);
  assert.equal(r.pairs[0].firstLead.timeUs,0);assert.ok(r.pairs[0].crossings.length);
});
test('mutated export and stale data fail independently of the producer',()=>{
  const d=p('threat'),r=run(d);const e=structuredClone(api.exportEvents(r));
  assert.equal(e.ruleset,'combat-pve-8');
  assert.ok(e.runId.includes('/'+e.ruleset+'-'));
  for (const ruleset of ['combat-pve-7','combat-pve-6','combat-pve-5','combat-pve-4','combat-pve-3','combat-pve-2']) {
    const prior=JSON.parse(JSON.stringify(e).replaceAll(e.ruleset,ruleset));
    const restored=api.readEventExport(JSON.stringify(prior));
    assert.equal(restored.bundle.ruleset,ruleset);
    assert.equal(restored.bundle.runId,prior.runId);
    assert.notEqual(restored.bundle.runId,e.runId);
    assert.deepEqual(restored.totals,r.totals);
  }
  assert.throws(()=>api.readEventExport({...e,ruleset:'unknown'}),/Unknown event version/);
  e.events.find(v=>v.type==='damage.resolved').effective++;
  assert.throws(()=>api.readEventExport(e),/balance/);
  assert.throws(()=>config.readConfiguration(catalog,{...d,dataRevision:'different'}),/修订/);
});
test('scope contains 99 unique explicit decisions and its lab links resolve',async()=>{
  const scope=JSON.parse(await read('docs/damage-simulator/scope.json')), rows=[...scope.features,...scope.productCapabilities];
  assert.equal(new Set(rows.map(v=>v.id)).size,99);
  for(const r of rows){assert.ok(r.current && r.support.status);if(r.support.preset)assert.ok(presets.some(p=>p[0]===r.support.preset));}
});

test('every executable model runs through both model and instance entry points, including fixed consumers',()=>{
  const scene=p('ordinary').scenario;
  Object.assign(scene,{durationUs:4200000,hitChance:1,conditions:{skillTier:0}});
  for(const w of catalog.weapons){
    if(support.weaponSupport(catalog,w).reasons.length)continue;
    const slot=w.category==='Pistol'?'sidearm':'primary';
    const base={schema:1,build:catalog.build,id:w.uid};
    const model={...base,kind:'model',uid:w.uid},full={...base,kind:'loadout',active:slot,
      weapons:{[slot]:loadout.defaultWeapon(catalog,w)},gear:{}};
    for(const input of [model,full]){
      const result=api.simulateCombat(catalog,input,scene);
      assert.ok(result.stats.shots>0 && Number.isFinite(result.totals.effective),w.name);
      for(const uid of support.weaponSupport(catalog,w).fixed)assert.ok(result.weapon.controls.some(v=>v.def.uid===uid),uid);
    }
  }
  for(const [preset,adapter] of [['binary','binary'],['charge','charge'],['ammo','bulletKing']]){
    const build=p(preset).builds[0],w=catalog.weapons.find(v=>v.uid===build.uid);
    const uid=support.weaponSupport(catalog,w).fixed.find(uid=>support.describeTalent(catalog,uid).adapter===adapter);
    assert.ok(uid,adapter);
    build.talents=[{uid,mode:'off'}];
    assert.throws(()=>api.simulateCombat(catalog,build,scene),{name:'Unsupported',message:/固定天赋/},adapter);
  }
});

test('trophy pickup consumes a drop, counts real cores and records separate short and long bonuses',()=>{
  const data=p('trophy'),r=run(data);
  const buffs=events(r,'status.change').filter(e=>e.status==='trophy-buffs');
  assert.ok(buffs.length>0 && buffs.length<=r.stats.kills);
  const def=support.describeTalent(catalog,talent('已确认击杀'));
  near(buffs[0].shortWeaponDamage,r.weapon.cores.red*def.params[0]);
  near(buffs.at(-1).longSkillEfficiency,buffs.length*def.params[7]);
  near(buffs[0].shortUntilUs,buffs[0].timeUs+def.params[3]*1e6);
  data.scenario.kills={mode:'none'};
  assert.ok(!run(data).events.some(e=>e.status==='trophy-buffs'));
});

test('shield damage grants temporary armor and projectile stacks only benefit a close target',()=>{
  const data=p('shield'),r=run(data),close=events(r,'damage.resolved');
  assert.ok(r.effects.find(a=>a.name==='威吓').history.some(([t,n])=>n===0 && t===4e6));
  const impact=close.find(x=>x.timeUs===2e6);
  data.scenario.distanceM=15;
  const far=events(run(data),'damage.resolved').find(e=>e.timeUs===impact.timeUs);
  assert.ok(impact.effective>far.effective);
  assert.ok(events(r,'external.buff').some(e=>e.recipient==='allies'));
});

test('movement consumes one stack per shot, shock loads on reload, skill cores affect only the proper output',()=>{
  const motion=run(p('motion')),spent=events(motion,'effect.state').filter(e=>e.reason==='stack-spent');
  assert.equal(spent[0].stacks,15);
  const shock=run(p('shock')),loaded=shock.events.find(e=>e.status==='shock-magazine-loaded');
  assert.ok(loaded && shock.events.some(e=>e.status==='shock-round-fired' && e.timeUs>loaded.timeUs));
  assert.ok(shock.events.some(e=>e.status==='shock-applied' && e.assumedDurationUs===2e6));
  const data=p('capacitor'),a=run(data),b=run(data,1);
  assert.ok(b.shot.grid.body>a.shot.grid.body);
  assert.equal(a.stats.shots,b.stats.shots);
  assert.ok(a.events.some(e=>e.reason==='skill-damage-decay'));
  const cover=run(p('cover'));
  assert.ok(cover.effects.some(t=>t.name==='泰然自若' && t.history.some(([time,n])=>time===5e6 && n===0)));
  assert.ok(cover.effects.some(t=>t.name==='排山倒海' && t.history.some(([,n])=>n===2)));
});

test('shotgun kill and reload consumers use actual eligible kills and loaded rounds',()=>{
  const data=p('grid');data.scenario.target={kind:'entities',members:Array.from({length:6},(_,i)=>({id:String(i),health:500}))};
  data.scenario.headGivenHit=0;data.builds[0].talents=[{uid:talent('拳拳到肉'),mode:'auto'}];
  const r=run(data);
  assert.ok(r.events.some(e=>e.type==='ammo.change' && e.reason==='body-kills' && e.delta>0));
  data.scenario.headGivenHit=1;
  assert.ok(run(data).events.some(e=>e.reason==='body-kills'));
  data.scenario.policies.pummelKill='body';
  assert.ok(!run(data).events.some(e=>e.reason==='body-kills'));
  const reload=p('tube');reload.builds[0].talents=[{uid:talent('充满干劲'),mode:'auto'}];
  const tube=run(reload);
  near(tube.events.find(e=>e.reason==='rounds-loaded').stacks,tube.events.find(e=>e.type==='reload.round').loaded);
});

test('candidate crossing, sampled transfer basis, explicit cap and panel groups retain their own meaning',()=>{
  const route=p('routing');route.scenario.policies.crossing='carry-request';
  const crossed=run(route);assert.equal(crossed.ttk.status,'candidate');assert.equal(crossed.ttk.timeUs,null);
  const h=p('headhunter'),requested=run(h);h.scenario.policies.lethal='effective';const clamped=run(h);
  assert.ok(events(requested,'damage.resolved')[1].requested>events(clamped,'damage.resolved')[1].requested);
  const d=p('negotiator');d.scenario.target.members[0].health=1;
  Object.assign(d.builds[0].panel,{criticalCap:1,criticalChance:1});
  const first=run(d);d.scenario.policies.transfer='effective';const other=run(d);
  assert.ok(first.events.find(e=>e.type==='damage.resolved'&&e.damageSource==='negotiator').requested>
    other.events.find(e=>e.type==='damage.resolved'&&e.damageSource==='negotiator').requested);
  const panel=p('grid');panel.builds[0].panel.criticalCap=1;panel.builds[0].panel.criticalChance=1;
  assert.equal(run(panel).shot.criticalChance,1);
  panel.builds[0].talents=[{uid:talent('抹灭性破坏'),mode:'fixed',stacks:10}];
  const initial=run(panel).shot.grid.body;panel.builds[0].panelGroups={gear:1};
  near(run(panel).shot.grid.body-100000,(initial-100000)/2);
  const mixed=p('mix');mixed.builds[0].startupUs=1e6;
  assert.equal(run(mixed).expected[0].timeUs,1e6);
  assert.throws(()=>config.readConfiguration(catalog,{...mixed,builds:[{schema:1,build:catalog.build,id:'bad',kind:'loadout',weapons:{}}]}),/起始武器/);
});

test('target state histories follow death transfer, expiry and independent marked entities',()=>{
  const plague=run(p('plague')),states=api.analyze(plague).states;
  assert.ok(states.filter(v=>v.kind==='plague'&&v.max>0&&v.coverage>0).length>1);
  const first=states.find(v=>v.target===plague.deaths[0].id);
  assert.ok(first.history.some(([t,n])=>t===plague.deaths[0].timeUs && n===0));
  assert.ok(states.every(v=>v.coverage>=0 && v.coverage<=1));
  const neg=api.analyze(run(p('negotiator')));
  assert.ok(neg.states.some(v=>v.kind==='negotiator-mark' && v.max===1));
});

test('team copies, native recipient radius and explicit armor route are applied once',()=>{
  const data=p('grid'),crit=talent('群体本能');
  data.scenario.headGivenHit=0;data.builds[0].panel.criticalChance=1;data.builds[0].panel.criticalCap=1;
  data.builds[0].talents=[{uid:crit,mode:'auto'}];data.scenario.distanceM=5;
  const self=run(data);
  data.scenario.team=[{uid:crit,source:'队友',recipient:'player',startUs:0,endUs:data.scenario.durationUs,hitDistanceM:5}];
  const combined=run(data);
  near(events(self,'damage.resolved')[2].effective,events(combined,'damage.resolved')[2].effective);
  data.scenario.team[0].hitDistanceM=20;data.scenario.policies.teamBands='different-ranges';
  assert.ok(events(run(data),'damage.resolved')[2].effective>events(self,'damage.resolved')[2].effective);
  data.builds[0].talents=[];const v=support.describeTalent(catalog,talent('报复之心'));
  const team=data.scenario.team[0];team.uid=v.uid;team.distanceM=v.params[0];
  const inside=run(data);team.distanceM++;const outside=run(data);
  assert.ok(inside.totals.effective>outside.totals.effective);
});

test('empty reload, low ammunition, kill and headshot rules read the actual event',()=>{
  const d=p('grid'),b=d.builds[0];
  Object.assign(b.panel,{criticalChance:0,magazine:5,reloadMs:100});
  Object.assign(d.scenario,{headGivenHit:0,durationUs:4e6,postReloadUs:0});
  b.talents=['沸点','满溢','空无一物','无人能挡的力量'].map(name=>({uid:talent(name),mode:'auto'}));
  d.scenario.kills={mode:'manual',times:[{timeUs:5e5}]};
  const r=run(d);
  assert.deepEqual(events(r,'impact.hit').slice(0,5).map(e=>e.critical),[false,false,false,true,true]);
  assert.ok(events(r,'ammo.change').some(e=>e.after===10 && e.reason==='reload'));
  assert.ok(r.events.some(e=>e.reason==='empty-handling'));
  assert.ok(r.events.some(e=>e.reason==='kill-stack' && e.stacks===1));
  d.scenario.headGivenHit=1;d.scenario.kills.times[0].head=true;
  b.talents=['维护保存','刺击','改革'].map(name=>({uid:talent(name),mode:'auto'}));
  const buffs=run(d).events;
  assert.ok(buffs.some(e=>e.reason==='on-kill-repair' && e.repairFraction>0));
  assert.ok(buffs.some(e=>e.status==='skill-damage' && e.value>0));
  assert.ok(buffs.some(e=>e.status==='skill-repair' && e.value>0));
});

test('named shotgun pellet thresholds and forced headshots change the following discharge',()=>{
  const d=p('brazen');d.scenario.hitChance=1;
  const r=run(d),fire=events(r,'weapon.fire'),requests=events(r,'damage.request');
  const def=support.describeTalent(catalog,talent('完美铅弹喷射'));
  const first=requests.find(e=>e.timeUs===fire[0].timeUs&&e.cell==='body');
  const second=requests.find(e=>e.timeUs===fire[1].timeUs&&e.cell==='body');
  near(second.amount/first.amount,1+r.weapon.panel.pellets*def.params[0]);
  const setup=p('determined');
  const hits=events(run(setup),'impact.hit').filter(e=>e.timeUs>=1e6);
  assert.ok(hits[0].critical && hits[0].head);assert.equal(hits[1].head,false);
  setup.scenario.kills={mode:'entity'};setup.scenario.headGivenHit=1;
  setup.scenario.target={kind:'entities',members:Array.from({length:4},(_,i)=>({id:'npc'+i,health:1}))};
  const forced=run(setup);
  assert.equal(forced.events.filter(e=>e.reason==='natural-headshot-kill').length,2);
  assert.equal(forced.events.filter(e=>e.reason==='forced-head-consumed').length,2);
});

test('real magazine refills, reload proximity, self damage and shield repairs have separate ledgers',()=>{
  const chatter=p('chatterbox'),a=run(chatter),b=run(chatter,1);
  assert.equal(a.events.find(e=>e.reason==='enemies-on-reload').stacks,3);
  assert.ok(events(a,'weapon.fire')[0].rpm>events(b,'weapon.fire')[0].rpm);
  assert.ok(a.events.some(e=>e.reason==='chatterbox-kill' && e.delta>0));
  const back=run(p('backfire'));
  assert.ok(back.events.some(e=>e.reason==='self-bleed' && e.armorFraction>0));
  assert.equal(back.effects[0].history.at(-1)[1],0);
  const d=p('grid');d.builds[0].panel.magazine=500;d.scenario.durationUs=9e6;
  d.builds[0].talents=[{uid:talent('完美双手沉稳'),mode:'auto'},{uid:talent('完美稳定之手'),mode:'auto'}];
  const steady=run(d);assert.ok(steady.events.some(e=>e.reason==='steady-hits' && e.delta===75));
  assert.ok(steady.events.some(e=>e.status==='weapon-handling' && e.accuracy>0));
  d.builds[0].talents=[{uid:talent('不自由，毋宁死'),mode:'auto'}];
  assert.ok(run(d).events.some(e=>e.recipient==='shield' && e.repairFraction>0));
  d.scenario.headGivenHit=1;d.scenario.target={id:'fragile',pool:'health',capacity:1};
  Object.assign(d.builds[0].panel,{criticalCap:1,criticalChance:1});
  d.builds[0].talents=[{uid:talent('双蛇杖'),mode:'auto'}];
  const clamped=run(d);d.scenario.policies.repairBasis='requested';
  assert.ok(run(d).events.find(e=>e.reason==='critical-repair').repairAmount>clamped.events.find(e=>e.reason==='critical-repair').repairAmount);
});

test('per-target filters, timed cover groups and external weakpoint, status and skill conditions',()=>{
  const mech=p('mechanical'),active=run(mech);
  mech.scenario.target.mechanical=false;
  assert.ok(active.shot.grid.body>run(mech).shot.grid.body);
  assert.ok(run(mech,1).events.some(e=>e.reason==='skill-cooldowns'&&e.timeUs===3e6 && e.stacks===0));
  const ow=p('overwatch'),covered=run(ow);
  assert.ok(covered.events.some(e=>e.reason==='held-cover' && e.timeUs===10e6));
  ow.builds[0].talents[0].mode='off';const team=run(ow);
  near(covered.totals.effective,team.totals.effective);
  const d=p('grid');d.scenario.headGivenHit=0;
  d.builds[0].talents=['完美弱点','迅捷快手','恶人','鼓起勇气','完美赤裸'].map(name=>({uid:talent(name),mode:'auto'}));
  d.scenario.actions=[{timeUs:1e6,type:'weakpoint'},{timeUs:1e6,type:'coverMove'},{timeUs:0,type:'cover',value:true},
    {timeUs:2e6,type:'status',source:'player',key:'burn',value:true}];
  const gains=run(d);
  for(const reason of ['weakpoint-destroyed','cover-move','cover','status-applied','unarmored-hit'])
    assert.ok(gains.events.some(e=>e.reason===reason && e.stacks>0),reason);
  for(const [name,kind] of [['完美混乱冲击','confuse'],['完美制动','ensnare'],['停搏','pulse']]){
    const def=support.describeTalent(catalog,talent(name));
    d.builds[0].talents=[{uid:def.uid,mode:'auto'}];d.scenario.actions=[];
    d.scenario.kills={mode:'manual',times:Array.from({length:def.params[1]},()=>({timeUs:1e5}))};
    d.scenario.conditions[kind+'Seconds']=2;
    const trace=run(d);assert.ok(trace.events.some(e=>e.status===kind+'-applied' && e.expiresUs===e.timeUs+2e6));
  }
});

test('weapon transfers cross slots once, expire, and leave the source magazine independent',()=>{
  const bee=p('bee'),r=run(bee);
  const charge=r.effects.find(e=>e.name==='勤劳小蜜蜂');
  const gift=r.effects.find(e=>e.name==='勤劳小蜜蜂 · 换枪加成');
  assert.deepEqual(charge.history.map(p=>p[1]),[1,2,0]);
  assert.deepEqual(gift.history,[[2e6,2],[12e6,0]]);
  const old=bee.builds[0].weapons.sidearm,base=bee.builds[0];
  base.talents=[{uid:talent('勤劳小蜜蜂'),mode:'off'}];
  const off=run(bee);
  const sum=(result,lo,hi)=>events(result,'damage.request').filter(e=>e.timeUs>=lo&&e.timeUs<hi).reduce((n,e)=>n+e.amount,0);
  assert.ok(sum(r,2e6,12e6)>sum(off,2e6,12e6));
  near(sum(r,12e6,16e6),sum(off,12e6,16e6));assert.equal(old.uid,r.weapon.uid);
  for(const [name,direction] of [['完美终结者','out'],['完美反复','in']]){
    const uid=talent(name),w=catalog.weapons.find(w=>(catalog.combat.grants[w.uid]?.[w.quality+'Fixed']??[]).includes(uid));
    const d=p('swap'),b=d.builds[0],slot=w.category==='Pistol'?'sidearm':'secondary';
    b.weapons[slot]=loadout.defaultWeapon(catalog,w);b.active=direction==='out'?slot:'primary';
    d.scenario.kills={mode:'manual',times:[{timeUs:1e6}]};
    d.scenario.actions=[{type:'swap',timeUs:2e6,slot:direction==='out'?'primary':slot}];
    assert.ok(run(d).events.some(e=>e.reason==='weapon-transfer-'+direction && e.stacks===1),name);
  }
});

test('target-specific layers, heat and native threat inputs survive replay without producing extra settlements',()=>{
  const strega=api.analyze(run(p('strega'))).states.filter(s=>s.kind==='strega');
  assert.deepEqual(strega.map(x=>[x.target,x.max]),[['靶 2',1],['靶 3',2]]);
  const scorpio=run(p('scorpio')),states=api.analyze(scorpio).states;
  assert.ok(states.some(s=>s.kind==='scorpio' && s.max===9));
  assert.ok(states.some(s=>s.kind==='poison-applied' && s.coverage>0));
  const heat=run(p('heat'));assert.ok(heat.events.some(e=>e.reason==='barrel-cooling'));
  assert.ok(heat.events.some(e=>e.status==='burn-applied'));
  const taunt=run(p('taunt')),action=taunt.events.find(e=>e.type==='threat.action' && e.action==='taunt');
  const def=support.describeTalent(catalog,talent('蚊子之歌'));
  assert.equal(action.nativeAmount,def.params[3]);assert.equal(action.nativeAttributeUid,def.writes[3].uid);
  near(api.readEventExport(api.exportEvents(taunt)).totals.effective,taunt.totals.effective);
  const armed=run(p('holsterThreat')),mod=events(armed,'threat.action');
  assert.ok(mod.some(e=>e.timeUs<11e6 && e.modifier<0));
  assert.ok(mod.some(e=>e.timeUs>=11e6 && e.modifier>0));
  assert.ok(mod.every(e=>e.nativeAttributeUid && armed.events.find(x=>x.id===e.parentId).type==='weapon.fire'));
});

test('stored kills change next magazines, distance and shield actions change active damage',()=>{
  const d=p('grid');d.scenario.kills={mode:'manual',times:[{timeUs:1e5,head:true},{timeUs:25e4,head:true}]};
  d.builds[0].talents=[{uid:talent('帕坎'),mode:'auto'}];d.builds[0].panel.magazine=4;
  assert.ok(events(run(d),'ammo.change').some(e=>e.reason==='reload'&&e.after===14));
  d.builds[0].talents=['精准攻击','节制','掩体枪手','句点','聚合'].map(name=>({uid:talent(name),mode:'auto'}));
  d.scenario.distanceM=35;d.scenario.conditions.cover=true;
  d.scenario.actions=[{timeUs:.6e6,type:'distance',value:3},{timeUs:1e6,type:'shieldBreak'}];d.scenario.durationUs=20e6;
  const trace=run(d);
  for(const reason of ['long-range-kill','near-target-consumed','shield-destroyed','cover-fire','hit-stacks','headshot-kill-refill','hit-count'])
    assert.ok(trace.events.some(e=>e.reason===reason),reason);
});

test('handling-only grants expose their values and signature-only grants retain their weapon restriction',()=>{
  const accuracy=support.describeTalent(catalog,talent('完美百步穿杨'));
  assert.equal(accuracy.status,'partial');
  assert.deepEqual(support.passiveWrites(accuracy,'AssaultRifle'),[{stat:'spreadBonus',value:accuracy.params[0]}]);
  const signature=support.describeTalent(catalog,talent('特有武器伤害－第 1 阶'));
  assert.equal(signature.status,'partial');
  assert.equal(support.passiveWrites(signature,'SignatureWeapon')[0].stat,'typeDamage');
  assert.deepEqual(support.passiveWrites(signature,'AssaultRifle'),[]);
});

function modifier(stat,value,scope='weapon') {
  return {source:'test',op:'add',scope,stat,value};
}
function assertShotScale(actual,base,factor) {
  for(const key of Object.keys(base.grid))near(actual.grid[key],base.grid[key]*factor);
  for(const key of ['perHit','perProjectile','perShot','perfectBodyPerShot'])near(actual[key],base[key]*factor);
  assert.deepEqual(actual.probability,base.probability);
}
test('independent amplification scales settled shots and each member of a weighted mixture',()=>{
  const data=p('mix'),mixture=data.scenario.target;
  const mods=data.builds[0].modifiers;
  mods.push(modifier('weaponDamage',.35),modifier('gearTalentDamage',.25),modifier('criticalChance',.4));
  const simulate=(target,amp)=>{
    const build={...data.builds[0],modifiers:amp==null?mods:[...mods,modifier('amplifiedDamage',amp)]};
    return api.simulateCombat(catalog,build,{...data.scenario,target,hitChance:.75});
  };
  const target=mixture.members[0].target,base=simulate(target),mix=simulate(mixture);
  for(const value of [.2,-.25,-1,-1.2]) {
    const factor=Math.max(0,1+value),trace=simulate(target,value),weighted=simulate(mixture,value);
    assertShotScale(trace.shot,base.shot,factor);
    near(trace.totals.requested,base.totals.requested*factor);
    near(trace.static.burstDps,base.static.burstDps*factor);
    weighted.mix.members.forEach((m,i)=>assertShotScale(m.shot,mix.mix.members[i].shot,factor));
    for(const key of ['perHit','perShot'])near(weighted.mix[key],mix.mix[key]*factor);
    near(weighted.curves.theoretical.at(-1)[1],mix.curves.theoretical.at(-1)[1]*factor);
  }
  const timing=p('timing');
  timing.scenario.policies.trigger='trigger-shot';
  const unscaled=run(timing);timing.builds[0].modifiers=[modifier('amplifiedDamage',-.2)];
  near(run(timing).totals.requested,unscaled.totals.requested*.8);
});

test('negative weapon and target modifiers retain their signs and valid panel values',()=>{
  const data=p('ordinary'),build=data.builds[0];
  const base=loadout.resolveFighter(catalog,build);
  build.modifiers=Object.entries({weaponDamage:-.15,gearTalentDamage:-.1,amplifiedDamage:-.2,criticalChance:-.1,
    criticalDamage:-.2,headFlat:-.1,rpmBonus:-.1,reloadSpeed:-.1,magazineBonus:-.1}).map(([k,v])=>modifier(k,v));
  for(const key of ['healthDamage','armorDamage','outOfCoverDamage'])build.modifiers.push(modifier(key,-.1,'target'));
  const r=run(data),w=r.weapon;
  for(const m of build.modifiers)near(w.sums[m.stat],(base.sums[m.stat]??0)+m.value);
  near(w.panel.volley,base.panel.volley*.85*.9);near(w.panel.rpm,base.panel.rpm*.9);
  near(w.panel.reloadMs,base.panel.reloadMs/.9);
  near(w.panel.criticalDamage,Math.max(0,base.panel.criticalDamage-.2));
  near(w.panel.headshotDamage,base.panel.headshotDamage-.1);
  assert.ok(w.panel.magazine<base.panel.magazine && r.totals.effective>0);
});

test('weapon expertise validates every slot, including a holstered second weapon',()=>{
  const b=singleWeaponBuild('M249 B');
  b.weapons.secondary={...singleWeaponBuild('经典 M44 卡宾枪').weapons.primary,holstered:true};
  for(const slot of ['primary','secondary']){
    for(const value of [0,30]){
      b.weapons[slot].expertise=value;
      assert.ok(loadout.resolveFighter(catalog,b).panel.volley>0);
    }
    for(const value of [-1,15.5,31,99,null,'10']){
      b.weapons[slot].expertise=value;
      assert.throws(()=>loadout.resolveFighter(catalog,b),/专精等级/);
    }
    b.weapons[slot].expertise=0;
  }
});

test('manual headshot subtraction keeps actual weapon rolls, named stats and locked attachments',async()=>{
  const {currentPanel}=await import('../simulator/battle.mjs');
  const debit={...modifier('headFlat',-5),source:'补正 · 爆头伤害 (%)'};
  for(const [name,expected] of [['M249 B',.65],['经典 M44 卡宾枪',1.11],['白色死神',1.37],
      ['复仇女神',1.56],['Maxim 9',1.09],['自由',1.05]]){
    const b=singleWeaponBuild(name);
    b.modifiers=[modifier('headFlat',.8),debit];
    const w=loadout.resolveFighter(catalog,b);
    near(w.panel.headshotDamage,expected);
    near(currentPanel(w,{headFlat:.2}).headshotDamage,expected);
    assert.equal(w.contributions.find(r=>r.source===debit.source).value,-5);
  }
  const b=singleWeaponBuild('经典 M44 卡宾枪');
  b.weapons.primary.rolls[1].value=87;
  b.modifiers=[debit];
  near(loadout.resolveFighter(catalog,b).panel.headshotDamage,.87);
  const saw=singleWeaponBuild('M249 B');
  saw.modifiers=[modifier('headFlat',.8),{...debit,value:-.3}];
  const w=loadout.resolveFighter(catalog,saw);
  near(w.panel.headshotDamage,1.15);
  near(currentPanel(w,{headFlat:.2}).headshotDamage,1.35);
  near(currentPanel(w,{headMod:-1}).headshotDamage,-1);
  saw.modifiers=[debit];
  const scene={...p('ordinary').scenario,headGivenHit:1,durationUs:1e6};
  const run=api.simulateCombat(catalog,saw,scene);
  near(run.shot.grid.head/run.shot.grid.body,1.65);
  near(run.weapon.panel.headshotDamage,.65);
});

test('signed overrides keep their inputs while the panel and live fire enforce final limits',async()=>{
  const {currentPanel}=await import('../simulator/battle.mjs');
  const b=singleWeaponBuild('M249 B');
  b.modifiers=['weaponDamage','gearTalentDamage','criticalDamage','criticalChance','amplifiedDamage','magazineBonus']
    .map(stat=>modifier(stat,-5));
  for(const stat of ['healthDamage','armorDamage','outOfCoverDamage'])b.modifiers.push(modifier(stat,-5,'target'));
  b.modifiers.push(modifier('rpmBonus',-.9),modifier('augmentEfficiency',0));
  const w=loadout.resolveFighter(catalog,b);
  assert.equal(w.panel.volley,0);
  assert.equal(w.panel.criticalChance,0);
  assert.equal(w.panel.criticalDamage,0);
  assert.equal(w.panel.magazine,1);
  near(w.panel.rpm,85);
  assert.equal(currentPanel(w,{rpmBonus:-.18}).rpm,1);
  for(const m of b.modifiers)assert.equal(w.contributions.find(c=>c.source===m.source && c.stat===m.stat).value,m.value);
  const scene={...p('ordinary').scenario,durationUs:60e6};
  const zero=api.simulateCombat(catalog,b,scene);
  assert.equal(zero.totals.requested,0);
  assert.ok(zero.stats.shots>0);
  b.modifiers=[modifier('rpmBonus',-.9)];
  b.weapons.primary.talent=talent('精密计算');
  const measured=api.simulateCombat(catalog,b,{...scene,initialAmmo:1});
  assert.deepEqual(events(measured,'weapon.fire').map(e=>e.rpm),[1]);
  for(const [stat,value] of [['rpmBonus',-.901],['augmentEfficiency',-.01]]){
    b.modifiers=[modifier(stat,value)];
    assert.throws(()=>loadout.resolveFighter(catalog,b),new RegExp(stat));
  }
});

test('expected pellets resolve the four-grid mean at every positive hit chance',()=>{
  const data=p('grid'),panel=data.builds[0].panel,s=data.scenario;
  Object.assign(panel,{volley:400,pellets:4,criticalDamage:1,headshotDamage:.5});
  Object.assign(s,{headGivenHit:.25,durationUs:500000,seed:1});
  const sampled=run(data);
  s.policies.random='sampled';assert.deepEqual(run(data),sampled);
  s.policies.random='invalid';assert.throws(()=>run(data),/random/);
  s.policies.random='expected';
  for(const hitChance of [0,.13,.5,1])for(const crit of [0,.37,.6]){
    panel.criticalChance=crit;s.hitChance=hitChance;
    const r=run(data),perHit=100*(1+crit+.25*.5);
    assert.deepEqual(r.shot.grid,{body:100,critBody:200,head:150,critHead:250});
    near(r.shot.perHit,perHit);near(r.shot.perShot,4*hitChance*perHit);
    near(r.totals.effective,r.stats.projectiles*hitChance*perHit);
    assert.equal(r.stats.misses,hitChance?0:r.stats.projectiles);
    assert.equal(r.stats.hits,hitChance?r.stats.projectiles:0);
    for(const e of events(r,'damage.request')){near(e.amount,hitChance*perHit);assert.equal(e.cell,'expected');}
    assert.ok(events(r,'impact.hit').every(e=>e.expected===true));
  }
});

function singleNegotiator(marks) {
  const data=p('grid');
  data.builds[0].talents=[{uid:talent('敌对谈判'),mode:'auto',marks}];
  data.scenario.policies.random='expected';
  return data;
}
const transfers=r=>events(r,'damage.resolved').filter(e=>e.damageSource==='negotiator');

function negotiatorShots(real) {
  const data=singleNegotiator(2),build=data.builds[0],s=data.scenario;
  Object.assign(build.panel,{volley:100000,rpm:600,magazine:100,criticalCap:1,criticalChance:.5,criticalDamage:1,headshotDamage:.5});
  Object.assign(s,{durationUs:150000,hitChance:1,headGivenHit:0});
  const primary={id:'主靶',health:'unbounded'};
  s.target=real?{kind:'entities',members:[primary,{id:'次靶',health:'unbounded'}]}:primary;
  if (real) s.actions=[{type:'mark',timeUs:0,id:'次靶'}];
  return data;
}

test('a real mark transfers one conditional 200,000 crit across two 50% shots',()=>{
  const r=run(negotiatorShots(true));
  const direct=events(r,'damage.resolved').filter(e=>e.damageSource==='weapon');
  assert.deepEqual(direct.map(e=>e.requested),[150000,150000]);
  assert.deepEqual(transfers(r).map(e=>[e.targetId,e.requested]),[['次靶',130000]]);
});

test('real and virtual marks agree on crit chance, head mix, missed shots and backpack rate',()=>{
  for (const real of [true,false]) for (const policy of ['requested','effective']) {
    for (const [crit,head,hit,pack,expected] of [
      [0,.25,1,false,0], [1,0,1,false,520000], [.5,.25,1,false,276250],
      [.5,.25,1,true,518500], [.5,.25,.5,false,138125], [1,1,1,true,1220000],
    ]) {
      const data=negotiatorShots(real),b=data.builds[0],s=data.scenario;
      Object.assign(s,{durationUs:300001,hitChance:hit,headGivenHit:head});
      s.policies.transfer=policy;
      b.panel.criticalChance=crit;
      if (pack) b.talents.push({uid:talent('紧急措施'),mode:'auto'});
      const hits=transfers(run(data));
      if (!crit) assert.equal(hits.length,0);
      near(hits.reduce((sum,e)=>sum+e.requested,0),expected);
    }
  }
});

test('effective critical body and head each use pre-impact pools, resistance and crossing policy',()=>{
  for (const real of [true,false]) for (const [policy,crossing,total] of [
    ['requested','discard',143000], ['effective','discard',106600], ['effective','carry-request',114400],
  ]) {
    const data=negotiatorShots(real),s=data.scenario;
    const main=real?s.target.members[0]:s.target;
    Object.assign(main,{armor:170000,health:900000,resistance:.2});
    Object.assign(s,{durationUs:1,headGivenHit:.4});
    Object.assign(s.policies,{transfer:policy,crossing});
    data.builds[0].panel.criticalChance=1;
    // Body/head request 200k/250k, then 160k/200k after resistance. Discard caps each at 170k.
    const [event]=transfers(run(data));
    near(event.requested,total);
  }
});

test('expected transfers converge with seeded samples on a fixed marked target',()=>{
  const total=r=>transfers(r).reduce((sum,e)=>sum+e.requested,0);
  for (const real of [true,false]) {
    const data=negotiatorShots(real),s=data.scenario;
    Object.assign(s,{durationUs:4000000,hitChance:.8,headGivenHit:.35});
    s.policies.transfer='effective';
    (real?s.target.members[0]:s.target).resistance=.2;
    const expected=total(run(data));
    near(expected,40*.8*.5*217500*.8*.65);
    s.policies.random='sampled';
    let sum=0;
    for (let seed=1;seed<=256;seed++) {s.seed=seed;sum+=total(run(data));}
    assert.ok(Math.abs(sum/256-expected)/expected<.025, String(sum/256)+' vs '+expected);
  }
});

test('each expected pellet transfers only its critical share at the equipped Negotiator rate',()=>{
  const data=singleNegotiator(1),s=data.scenario,build=data.builds[0],neg=build.talents[0];
  Object.assign(build.panel,{volley:400,pellets:4,criticalChance:.5,criticalDamage:1,headshotDamage:.5});
  Object.assign(s,{durationUs:1,hitChance:.4,headGivenHit:.25});
  assert.equal(transfers(run(data)).length,0);
  const baseRate=api.describeTalent(catalog,neg.uid).params[2];
  const pack=api.describeTalent(catalog,talent('紧急措施'));
  const chest=talent('目标充足环境');
  // Conditional critical body/head amounts are 200 and 250 per pellet.
  const expectedCrit=.4*.5*(.75*200+.25*250);
  for (const [marks,addons,rate] of [[3,[],baseRate],[3,[pack.uid],baseRate+pack.params[2]],[5,[chest],baseRate]]) {
    neg.marks=marks;
    build.talents=[neg,...addons.map(uid=>({uid,mode:'auto'}))];
    const r=run(data),derived=events(r,'damage.derived'),direct=events(r,'damage.resolved').filter(e=>e.damageSource==='weapon');
    assert.equal(derived.length,4);
    assert.deepEqual(derived.map(e=>e.fromDamageId),direct.map(e=>e.damageId));
    assert.ok(derived.every(e=>e.extraMarks===marks-1 && e.talentUid===neg.uid && e.targetId===s.target.id));
    assert.equal(transfers(r).length,4);
    for (const e of transfers(r)) near(e.effective,expectedCrit*rate*(marks-1));
  }
  s.hitChance=0;assert.equal(transfers(run(data)).length,0);
  s.hitChance=1;s.target.critEligible=false;assert.equal(transfers(run(data)).length,0);
});

test('Negotiator mark counts require auto mode and an active chest to raise the cap',()=>{
  const data=singleNegotiator(4),build=data.builds[0],neg=build.talents[0];
  data.scenario.durationUs=1;
  for (const value of [4,0,2.5,'3',null]) {
    neg.marks=value;assert.throws(()=>run(data),{name:'TypeError',message:/marks/});
  }
  const chest={uid:talent('目标充足环境'),mode:'off'};
  build.talents.push(chest);
  neg.marks=5;assert.throws(()=>run(data),{name:'TypeError',message:/marks/});
  chest.mode='auto';assert.equal(events(run(data),'damage.derived')[0].extraMarks,4);
  neg.marks=6;assert.throws(()=>run(data),{name:'TypeError',message:/marks/});
  neg.marks=1;neg.mode='off';assert.throws(()=>run(data),{name:'TypeError',message:/marks/});
  build.talents=[{uid:talent('快手族'),mode:'auto',marks:1}];assert.throws(()=>run(data),{name:'TypeError',message:/marks/});
  build.talents[0].mode='off';
  data.scenario.target=p('mix').scenario.target;
  assert.throws(()=>run(data),{name:'TypeError',message:/marks/});
});

test('a saved loadout uses its granted Negotiator chest when validating marks',()=>{
  const data=p('loadout'),build=data.builds[0],s=data.scenario;
  const db=catalog.combat,setId=Object.keys(db.sets).find(id=>db.sets[id].name==='谈判者困境');
  for (const slot of ['chest','mask','holster','gloves']) {
    const uid=Object.keys(db.items).find(uid=>db.items[uid].wikiId===setId && db.items[uid].slot===slot);
    build.gear[slot]=loadout.defaultGear(catalog,uid);
  }
  build.talents=[{uid:talent('敌对谈判'),mode:'auto',marks:5}];
  s.durationUs=1;s.policies.random='expected';
  const restored=config.readConfiguration(catalog,config.writeConfiguration(catalog,data));
  assert.equal(events(run(restored),'damage.derived')[0].extraMarks,4);
  build.talents.push({uid:talent('目标充足环境'),mode:'off'});
  assert.throws(()=>config.readConfiguration(catalog,data),{name:'TypeError',message:/marks/});
});

test('lethal expected hits transfer to the new life in a comparison with a plain build',()=>{
  const data=singleNegotiator(3),build=data.builds[0],s=data.scenario;
  Object.assign(build.panel,{volley:100,criticalChance:.5,criticalDamage:1});
  Object.assign(s,{durationUs:1,headGivenHit:0,target:{id:'cycle',health:100,repeat:true}});
  const plain={...build,id:'plain',talents:[]},rate=api.describeTalent(catalog,build.talents[0].uid).params[2];
  for (const policy of ['requested','effective']) {
    s.policies.transfer=policy;
    const {runs:[marked,control]}=api.compare(catalog,[build,plain],s);
    const [direct,transfer]=events(marked,'damage.resolved');
    assert.equal(direct.requested,150);assert.equal(direct.effective,100);
    const basis=.5*(policy==='effective'?100:200);
    near(transfer.requested,basis*rate*2);
    assert.equal(transfer.entityInstance,events(marked,'target.spawn')[1].entityInstance);
    assert.ok(transfer.effective>0);
    assert.equal(transfers(control).length,0);
    near(marked.totals.effective,control.totals.effective+transfer.effective);
  }
  s.target.repeat=false;assert.equal(transfers(run(data)).length,0);
});

test('sampled simplified transfers follow actual critical hits and the selected damage basis',()=>{
  const data=singleNegotiator(3),s=data.scenario,neg=data.builds[0].talents[0];
  Object.assign(s,{durationUs:3000000,hitChance:.7,target:{id:'resistant',health:'unbounded',resistance:.25}});
  s.policies.random='sampled';
  const rate=api.describeTalent(catalog,neg.uid).params[2];
  for (const policy of ['requested','effective']) {
    s.policies.transfer=policy;
    const r=run(data),direct=events(r,'damage.resolved').filter(e=>e.damageSource==='weapon');
    const critIds=new Set(events(r,'impact.hit').filter(e=>e.critical).map(e=>e.id));
    const critRequests=events(r,'damage.request').filter(e=>critIds.has(e.parentId));
    const derived=events(r,'damage.derived'),received=transfers(r);
    assert.ok(critRequests.length>0 && critRequests.length<direct.length);
    assert.deepEqual(derived.map(e=>e.fromDamageId),critRequests.map(e=>e.id));
    assert.equal(received.length,critRequests.length);
    for (const [i,e] of received.entries()) {
      const original=direct.find(d=>d.damageId===derived[i].fromDamageId);
      near(e.requested,original[policy]*rate*2);
    }
  }
});

test('real secondary marks retain their original transfer timing and recipient',()=>{
  const data=p('negotiator'),s=data.scenario,neg=data.builds[0].talents[0];
  Object.assign(s,{durationUs:2000000,hitChance:.5});
  const amounts=r=>transfers(r).map(e=>[e.timeUs,e.targetId,e.requested]);
  for (const policy of ['expected','sampled']) {
    s.policies.random=policy;
    delete neg.marks;
    const legacy=amounts(run(data));
    assert.ok(legacy.length && legacy.every(([,id])=>id===s.actions[0].id));
    neg.marks=3;
    const r=run(data);
    assert.deepEqual(amounts(r),legacy);
    assert.ok(events(r,'damage.derived').every(e=>!Object.hasOwn(e,'extraMarks')));
  }
});

test('expected hit and critical listeners ramp on accumulated hits across seeds',()=>{
  const data=p('grid'),s=data.scenario;
  const names=['突袭者赌注','抹灭性破坏','快手族'];
  data.builds[0].talents=names.map(name=>({uid:talent(name),mode:'auto'}));
  Object.assign(data.builds[0].panel,{rpm:1200,criticalChance:.6});
  Object.assign(s,{durationUs:1000000,hitChance:.5,headGivenHit:.3,seed:1});
  s.policies.random='expected';
  const a=run(data);s.seed=99999;const b=run(data);
  for(const key of ['totals','average','curves','effects'])assert.deepEqual(a[key],b[key]);
  assert.equal(a.stats.projectiles,20);assert.equal(a.stats.crits,6);assert.equal(a.stats.headshots,3);
  const stackTimes=reason=>events(a,'effect.state').filter(e=>e.reason===reason).map(e=>e.timeUs);
  assert.deepEqual(stackTimes('raw-hit'),Array.from({length:10},(_,i)=>50000+i*100000));
  for(const reason of ['critical','raw-critical'])assert.deepEqual(stackTimes(reason),[150000,350000,450000,650000,850000,950000]);
});

test('expected ammo perks have independent counters and external kills use their mean interval',()=>{
  const data=p('grid'),s=data.scenario;
  const controls=['boomerang','lucky','salvage'].map(adapter=>{
    const uid=Object.keys(catalog.combat.talents).find(k=>support.describeTalent(catalog,k).adapter===adapter);
    return {uid,mode:'auto'};
  });
  data.builds[0].talents=controls;
  Object.assign(data.builds[0].panel,{magazine:200,criticalChance:.6});
  Object.assign(s,{durationUs:10000000,seed:1,hitChance:.5,kills:{mode:'random',firstUs:0,intervalUs:500000}});
  s.conditions.cover=true;s.policies.random='expected';
  const a=run(data);s.seed=99999;const b=run(data);
  for(const key of ['totals','average','curves','effects'])assert.deepEqual(a[key],b[key]);
  const refunds=(r,key)=>events(r,'ammo.change').filter(e=>e.reason===key).map(e=>e.timeUs);
  const probabilities=controls.map((c,i)=>support.describeTalent(catalog,c.uid).params[i===1?1:0]);
  for(const [i,[key,opportunities]] of [['boomerang',30],['lucky-shot',50],['salvage',20]].entries()){
    assert.deepEqual(refunds(a,key),refunds(b,key));
    assert.equal(refunds(a,key).length,Math.floor(probabilities[i]*opportunities+1e-12));
  }
  assert.deepEqual(events(a,'external.kill').map(e=>e.timeUs),Array.from({length:20},(_,i)=>i*500000));
});

test('one repeating armor and health template cycles past 96 kills and preserves first-life TTK',()=>{
  const data=p('grid'),s=data.scenario;
  Object.assign(data.builds[0].panel,{volley:100,criticalChance:0,magazine:300});
  data.builds[0].talents=[{uid:talent('短兵相接'),mode:'auto'}];
  Object.assign(s,{distanceM:0,headGivenHit:0,durationUs:20000000,target:{id:'cycle',armor:100,health:100,repeat:true},kills:{mode:'none'}});
  s.policies.crossing='carry-request';s.policies.random='expected';
  const r=run(data),spawns=events(r,'target.spawn');
  assert.equal(r.targets.length,1);assert.equal(r.targets[0].respawns,100);
  assert.equal(spawns.length,101);assert.equal(spawns.at(-1).respawn,100);
  assert.equal(new Set(spawns.map(e=>e.entityInstance)).size,101);
  assert.equal(r.stats.kills,100);assert.equal(r.deaths.length,100);
  assert.deepEqual(r.deaths[0],{id:'cycle',timeUs:100000,takenUs:100000,exact:true});
  assert.deepEqual(r.deaths[1],{id:'cycle',timeUs:300000,takenUs:200000,exact:true});
  assert.equal(r.ttk.timeUs,100000);assert.equal(r.ttk.status,'killed');
  assert.equal(r.totals.ordinaryArmor,10000);assert.equal(r.totals.health,10000);
  assert.ok(r.effects.every(e=>e.history.every(([,n])=>!n)));
  s.kills.mode='entity';assert.ok(run(data).effects.some(e=>e.history.some(([,n])=>n>0)));
  s.kills.mode='none';s.target.armor=40;s.switchUs=250000;s.durationUs=1000000;
  const crossed=run(data);
  assert.deepEqual(crossed.deaths.map(e=>e.timeUs),[100000,450000,800000]);
  assert.equal(crossed.ttk.status,'candidate');assert.equal(crossed.ttk.candidateUs,100000);
  assert.deepEqual(api.readEventExport(api.exportEvents(crossed)).totals,crossed.totals);
});

test('depleted armor respawns without kills, while immune and unresolved targets never respawn',()=>{
  const data=p('grid'),s=data.scenario;
  Object.assign(s,{headGivenHit:0,durationUs:500000,target:{id:'armor',pool:'ordinaryArmor',capacity:1,repeat:true}});
  const armor=run(data);
  assert.equal(armor.targets[0].respawns,5);assert.equal(armor.deaths.length,0);assert.equal(armor.stats.kills,0);
  s.target.immune=true;const immune=run(data);
  assert.equal(immune.targets[0].respawns,0);assert.equal(immune.totals.effective,0);
  s.target={id:'unknown',armor:1,health:5,repeat:true};const stopped=run(data);
  assert.equal(stopped.targets[0].respawns,0);assert.ok(stopped.totals.undetermined>0);
  const npc=p('npc');npc.scenario.target.repeat=true;
  npc.builds=[data.builds[0]];npc.builds[0].panel.volley=1e10;
  const repeated=run(npc);assert.ok(repeated.targets[0].respawns>1);assert.equal(repeated.ttk.status,'candidate');
});

test('a periodic kill ends that life’s status history and delays an already scheduled shot',()=>{
  const data=p('grid'),s=data.scenario,build=data.builds[0];
  const plague=loadout.resolveFighter(catalog,p('plague').builds[0]).controls.find(c=>c.def.adapter==='plague');
  build.talents=[{uid:plague.def.uid,mode:'auto'}];
  Object.assign(build.panel,{volley:100,rpm:60000000/1050000,criticalChance:0});
  Object.assign(s,{durationUs:2500000,switchUs:300000,headGivenHit:0,target:{id:'cycle',health:100.001,repeat:true}});
  const r=run(data);
  assert.deepEqual(events(r,'weapon.fire').map(e=>e.timeUs),[0,1300000]);
  assert.deepEqual(r.deaths.map(d=>d.timeUs),[1000000,2300000]);
  const ticks=events(r,'damage.resolved').filter(e=>e.damageSource==='plague');
  assert.deepEqual(ticks.map(e=>e.timeUs),[1000000,2300000]);
  assert.equal(new Set(ticks.map(e=>e.entityInstance)).size,2);
  const states=analysis.analyze(r).states.filter(e=>e.kind==='plague');
  assert.equal(states.length,2);
  for(const [i,state] of states.entries()){
    assert.equal(state.history.at(-1)[0],r.deaths[i].timeUs);
    near(state.coverage,.4);
  }
});

test('invincible target uses both weighted multipliers and accepts the whole request on both simulator entry points',async()=>{
  const data=p('grid'),build=data.builds[0],s=data.scenario;
  const base=await api.readProjection(await read('data/damage-simulator/projection.json'));
  Object.assign(s,{durationUs:250001,headGivenHit:0});
  build.panel.criticalChance=0;
  build.modifiers=[modifier('armorDamage',.8,'target'),modifier('healthDamage',.2,'target'),modifier('outOfCoverDamage',.4,'target')];
  const {conditions,windowUs,actions,policies,...simple}=s;
  for(const armorRatio of [0,.5,1]){
    const target={kind:'invincible',armorRatio,outOfCover:true,outOfCoverRatio:.25};
    const expected=build.panel.volley*(armorRatio*1.8+(1-armorRatio)*1.2)*1.1;
    const combat=api.simulateCombat(catalog,build,{...s,target});
    const ordinary=api.simulate(base,build,{...simple,target});
    for(const r of [combat,ordinary]){
      near(r.shot.grid.body,expected);near(r.shot.perShot,expected);
      assert.equal(r.ttk.status,'not-applicable');assert.equal(r.stats.kills,0);
      assert.equal(r.totals.requested,r.totals.effective);
      for(const hit of events(r,'damage.resolved')){
        assert.equal(hit.virtual,true);assert.equal(hit.effective,hit.requested);assert.equal(hit.overkill,0);
        near(hit.effective,expected);near(hit.ordinaryArmor,expected*armorRatio);near(hit.health,expected*(1-armorRatio));
      }
      api.readEventExport(api.exportEvents(r));
    }
    assert.equal(combat.targets[0].dead,false);assert.equal(combat.targets[0].terminal,false);
    assert.equal(combat.targets[0].capacity,'unbounded');
  }
  for(const value of [undefined,null,-.1,1.1,NaN])assert.throws(()=>api.simulateCombat(catalog,build,{...s,target:{kind:'invincible',armorRatio:value}}),/armorRatio/);
});

test('representative level-40 NPCs resolve every supported role, difficulty and party size from the catalog',()=>{
  const rows=api.representativeNpcs(catalog);
  assert.deepEqual(rows.map(x=>x.archetype).sort(),['assault','bigdog','heavy','hunter','rusher','sniper','tank']);
  const roles=['None','Veteran','Elite','Named'];
  const eliteHeroicFour={
    assault:[2223075.143108814,5461311.767752866],heavy:[3334612.714663221,8191967.6516293],
    rusher:[1482050.095405876,1820437.2559176222],sniper:[1482050.095405876,3640874.5118352445],
    tank:[5011556.680996748,5461311.767752866],bigdog:[6599754.3311042925,5461311.767752866],
    hunter:[6669225.429326442,16383935.3032586],
  };
  for(const {archetype,validRoles} of rows){
    const plate=['tank','bigdog'].includes(archetype);
    assert.deepEqual(validRoles,roles.slice(['tank','hunter'].includes(archetype)?2:archetype==='bigdog'?1:0));
    for(const role of roles){
      const select={archetype,role};
      if(!validRoles.includes(role)){assert.throws(()=>api.representativeNpc(catalog,select),/role/);continue;}
      for(let difficulty=1;difficulty<=6;difficulty++)for(let party=1;party<=4;party++){
        const choice={...select,difficulty,party};
        const expectedRoles=difficulty===5 && archetype==='heavy' ? validRoles.filter(r=>r!=='Named') : validRoles;
        assert.deepEqual(api.representativeNpcs(catalog,difficulty).find(r=>r.archetype===archetype).validRoles,expectedRoles);
        if(!expectedRoles.includes(role)){
          assert.throws(()=>api.representativeNpc(catalog,choice),/缺少可核实的白牙标准具名原型/);
          continue;
        }
        const v=api.representativeNpc(catalog,choice);
        assert.ok(v.health>0);assert.deepEqual(v.validRoles,expectedRoles);
        if(role==='Elite' && difficulty===4 && party===4){
          const [hp,armor]=eliteHeroicFour[archetype];near(v.health,hp);near(v.nativeArmor,armor);
        }
        assert.equal(v.mechanical,archetype==='bigdog');assert.equal(v.headEligible,!v.mechanical);
        assert.equal(v.ordinaryArmor,plate?0:v.nativeArmor);
        assert.equal(v.part,plate?v.health*(role==='Named'?4:2):0);
        assert.equal(v.armorRatioForBurst,v.ordinaryArmor/(v.ordinaryArmor+v.health));
        assert.equal(Boolean(v.plateNote),plate);
        for(const [escalationTier,mul] of [1,2,3.5,5,7].entries()){
          const up=api.representativeNpc(catalog,{...choice,escalationTier});
          for(const key of ['health','ordinaryArmor','part'])near(up[key],v[key]*(difficulty===4?mul:1));
          near(up.armorRatioForBurst,v.armorRatioForBurst);
        }
      }
    }
  }
  for(const bad of [{archetype:'other'},{level:30},{party:5},{difficulty:1.5},{escalationTier:5}]){
    assert.throws(()=>api.representativeNpc(catalog,{archetype:'assault',role:'Elite',...bad}),TypeError);
  }
});

test('Legendary Named encounters use the standard White Tusk UID and growth for each party size',()=>{
  const combat=catalog.combat;
  for(const archetype of ['assault','rusher','sniper','tank','bigdog']){
    const [uid,npc]=Object.entries(combat.npcs).find(([,n])=>n.native==='leg_'+archetype+'_named');
    assert.equal(npc.faction,'Legendary');
    const elite = api.representativeNpc(catalog,{archetype,role:'Elite',difficulty:5,party:4});
    assert.equal(combat.npcs[elite.uid].native,'leg_'+archetype);
    for(let party=1;party<=4;party++){
      const target={kind:'npc-preset',archetype,role:'Named',difficulty:5,party};
      const projected=api.representativeNpc(catalog,target);
      const [hp,armor]=combat.profiles[npc.profile].cases['40/5/'+party];
      const [entity]=encounter.encounter(catalog,{target});
      assert.equal(entity.uid,uid);
      assert.equal(entity.source,npc.source);
      near(projected.health,hp);near(projected.nativeArmor,armor);
      near(entity.health,hp);
      const plated=['tank','bigdog'].includes(archetype);
      near(entity.ordinaryArmor,plated?0:armor);near(entity.part,plated?hp*4:0);
    }
  }
  const standard=api.representativeNpc(catalog,{archetype:'tank',role:'Named',difficulty:5,party:4});
  const boss=Object.values(combat.npcs).find(n=>n.native==='leg_boss_verizon_tank');
  near(standard.health,10360158.19511687);
  near(combat.profiles[boss.profile].cases['40/5/4'][0],24940141.229373485);
  // An archived catalog can still reproduce its former selection with its original growth.
  const {legendaryNamed,...legacy}=combat.representatives.heavy;
  assert.equal(legendaryNamed,null);
  const archived={...catalog,combat:{...combat,representatives:{...combat.representatives,heavy:legacy}}};
  const oldTarget=api.representativeNpc(archived,{archetype:'heavy',role:'Named',difficulty:5,party:4});
  assert.equal(oldTarget.uid,legacy.uid);
  near(oldTarget.health,combat.profiles[legacy.profiles.Named].cases['40/5/4'][0]);
});

test('NPC bursts use the projected white armor ratio while finite hits break the active pool first',()=>{
  for(const archetype of ['assault','tank','bigdog']){
    const data=p('grid'),b=data.builds[0],s=data.scenario;
    s.target={kind:'npc-preset',archetype,role:'Elite'};
    const v=api.representativeNpc(catalog,s.target),plated=v.part>0;
    Object.assign(b.panel,{volley:1e6,criticalChance:0});s.headGivenHit=0;
    b.modifiers=[modifier('armorDamage',1,'target'),modifier('healthDamage',.25,'target')];
    delete s.policies.crossing;
    const r=run(data),hits=events(r,'damage.resolved');
    near(r.shot.perShot,1e6*(v.armorRatioForBurst*2+(1-v.armorRatioForBurst)*1.25));
    near(r.static.burstDps,r.shot.perShot*b.panel.rpm/60);
    near(hits[0].requested,plated?1.25e6:2e6);
    assert.equal(hits[0].pool,plated?'part':'ordinaryArmor');
    assert.equal(events(r,plated?'part.break':'armor.zero').length,1);
    near(r.totals.part,v.part);near(r.totals.ordinaryArmor,v.ordinaryArmor);near(r.totals.health,v.health);
    assert.equal(r.stats.kills,1);api.readEventExport(api.exportEvents(r));
  }
});

test('per-talent max pins native caps and conditional damage through a 60s fight including real reloads',()=>{
  // Expected body and critical-body damage are independent of the simulator state history.
  const rows=[
    ['突袭者赌注',1.65,0],['抹灭性破坏',1.20,0],['完美抹除',1.24,0],['杀手',1,.7],
    ['短兵相接',1.3,0],['无人能挡的力量',1.25,0],['敌对谈判',1,1],['惊心动魄',1.55,0],
    ['专注',1.5,0],['压力使然',1,.5],['乐天派',1.315,0],['完美同伴',1.2,0],['完美威吓',1.04**10,0],
  ];
  for(const [name,scale,critBonus] of rows){
    const data=p('grid'),b=data.builds[0],s=data.scenario,uid=talent(name);
    Object.assign(s,{durationUs:60e6,headGivenHit:0,distanceM:15,kills:{mode:'none'},policies:{random:'expected'}});
    const at=mode=>{b.talents=[{uid,mode}];return run(data);};
    const off=at('off'),auto=at('auto'),max=at('max');
    const body=Math.floor(b.panel.volley*scale+1e-6);
    assert.ok(Math.abs(max.shot.grid.body-body)<=1,name);
    near(max.shot.grid.critBody,max.shot.grid.body*(1+b.panel.criticalDamage+critBonus));
    assert.ok(max.shot.perHit>off.shot.perHit,name);near(auto.shot.perHit,off.shot.perHit);
    assert.deepEqual(off.effects[0].history,[]);assert.ok(max.stats.reloadsCompleted>0);
    assert.deepEqual(max.effects[0].history,[[0,max.effects[0].cap]],name);
    const hits=events(max,'damage.resolved');near(hits[0].effective,max.shot.perProjectile);
    near(hits.at(-1).effective,hits[0].effective);
  }
});

test('max and off leave neighboring auto effects and their reload clock independent',()=>{
  const data=p('grid'),b=data.builds[0],s=data.scenario;
  Object.assign(s,{durationUs:60e6,policies:{random:'expected'},kills:{mode:'manual',times:[{timeUs:3e6,critical:true}]}});
  s.actions=[{type:'damaged',timeUs:1e6}];
  b.talents=['突袭者赌注','抹灭性破坏','杀手','短兵相接','快手族'].map((name,i)=>
    ({uid:talent(name),mode:['max','auto','auto','off','max'][i]}));
  const r=run(data),record=i=>r.effects.find(e=>e.id.endsWith(b.talents[i].uid));
  assert.deepEqual(record(0).history,[[0,record(0).cap]]);
  assert.ok(record(1).history.length>2 && record(1).history[0][1]===1);
  assert.deepEqual(record(2).history,[[3e6,1],[13e6,0]]);
  assert.deepEqual(record(3).history,[]);
  const reloadCost=r=>events(r,'reload.complete')[0].timeUs-events(r,'reload.start')[0].timeUs;
  b.talents[4].mode='off';assert.equal(reloadCost(r),Math.round(reloadCost(run(data))/(1+40*.03)));
});

test('Negotiator max starts with marked-kill CHD and validates optional real or virtual mark counts',()=>{
  const data=singleNegotiator(3),b=data.builds[0],s=data.scenario;
  b.talents[0].mode='max';s.durationUs=600000;
  const r=run(data);
  const single=events(r,'damage.resolved').find(e=>e.damageSource==='weapon');
  near(r.shot.grid.critBody,r.shot.grid.body*(1+b.panel.criticalDamage+1));
  near(single.effective,r.shot.perProjectile);
  assert.ok(events(r,'damage.derived').every(e=>e.extraMarks===2));
  near(transfers(r)[0].effective,2*.65*(r.shot.probability.critBody*r.shot.grid.critBody+r.shot.probability.critHead*r.shot.grid.critHead));
  b.talents[0].marks=4;assert.throws(()=>run(data),/marks/);
  b.talents[0].marks=2;s.target={kind:'entities',members:['a','b','c'].map(id=>({id,health:'unbounded'}))};
  const actual=transfers(run(data));assert.ok(actual.length);assert.ok(actual.every(e=>e.targetId==='b'));
});

test('charged Determined overrides Warhound head eligibility once, while the Tank helmet preserves the charge',()=>{
  for(const name of ['坚决果断','完美坚决果断'])for(const random of ['sampled','expected']){
    const data=p('grid'),s=data.scenario,b=data.builds[0];
    b.talents=[{uid:talent(name),mode:'auto'}];
    Object.assign(b.panel,{criticalChance:0,volley:100});s.headGivenHit=1;s.durationUs=300001;s.policies={random,trigger:'trigger-shot'};
    const dog={kind:'npc-preset',id:'dog',archetype:'bigdog',role:'Veteran'};
    s.target=dog;
    assert.equal(run(data).stats.headshots,0);
    s.target={kind:'entities',members:[{id:'primer',health:1},dog]};
    const r=run(data),impacts=events(r,'impact.hit').filter(e=>e.targetId==='dog');
    assert.deepEqual(impacts.map(e=>e.head),[true,false,false]);
    assert.equal(impacts[0].critical,name==='完美坚决果断');
    near(events(r,'damage.request').find(e=>e.targetId==='dog').amount,100*(2+(impacts[0].critical ? .8 : 0)));
    assert.equal(events(r,'effect.state').filter(e=>e.reason==='forced-head-consumed').length,1);
    s.target={kind:'entities',members:[{id:'primer',health:1},{...dog,id:'tank',archetype:'tank',role:'Elite'}]};
    b.panel.volley=1e7;s.headGivenHit=1;s.policies.crossing='discard';
    const tank=run(data),hits=events(tank,'impact.hit').filter(e=>e.targetId==='tank');
    assert.deepEqual(hits.map(e=>e.head),[false,true]);
    assert.equal(events(tank,'effect.state').find(e=>e.reason==='forced-head-consumed').parentId,hits[1].id);
  }
});

test('every supported adapter advertises and accepts max, including event-only and passive controls',()=>{
  const data=p('grid'),b=data.builds[0],s=data.scenario;
  s.durationUs=2200000;s.conditions={skillTier:6,cores:{red:4,blue:1,yellow:1}};
  s.target={kind:'invincible',armorRatio:.5};
  const seen=new Set();
  for(const uid of Object.keys(catalog.combat.talents)){
    const def=api.describeTalent(catalog,uid);
    if(!def.adapter){assert.ok(!def.controls.includes('max'));continue;}
    assert.ok(def.controls.includes('max'),def.name);
    if(seen.has(def.adapter))continue;
    seen.add(def.adapter);
    // Final panel inputs already include static attributes. Model inputs accept them as separate writes.
    const build=def.adapter==='passive'?p('ordinary').builds[0]:b;
    build.talents=[{uid,mode:'max'}];
    const r=api.simulateCombat(catalog,build,s),effect=r.effects.find(e=>e.id.endsWith(uid));
    if(def.hasDynamicState)assert.deepEqual(effect.history,[[0,effect.cap]],def.native);
    else{
      build.talents=[{uid,mode:'auto'}];
      const auto=api.simulateCombat(catalog,build,s);
      near(r.totals.effective,auto.totals.effective);assert.deepEqual(r.stats,auto.stats);
    }
  }
  assert.ok(seen.has('heartbreaker') && seen.has('heartbreakerPack') && seen.has('perfectDetermined'));
});

test('max status, trophy and distance-band bonuses are calculated on the first shot without modifying scene conditions',()=>{
  const data=p('grid'),b=data.builds[0],s=data.scenario;
  s.conditions={pulse:false,cover:false,cores:{red:4,blue:1,yellow:1}};s.durationUs=300001;
  const def=key=>api.describeTalent(catalog,Object.keys(catalog.combat.talents).find(uid=>api.describeTalent(catalog,uid).adapter===key));
  const [flat,spotter,memento,coyote]=['flatline','spotter','memento','coyote'].map(def);
  b.talents=[flat,spotter,memento,coyote].map(({uid})=>({uid,mode:'max'}));
  const r=run(data),coreBonus=memento.params[9]*memento.params[5]+4*memento.params[0];
  near(r.shot.grid.body,Math.floor(b.panel.volley*(1+coreBonus))*(1+flat.params[0])*(1+spotter.params[0]));
  near(r.shot.grid.critBody/r.shot.grid.body,1+b.panel.criticalDamage+coyote.params[2]);
  assert.equal(s.conditions.pulse,false);
  s.distanceM=28;
  const far=run(data);
  near(far.shot.grid.critBody/far.shot.grid.body,1+b.panel.criticalDamage);
  near(far.shot.criticalChance,Math.min(.6,b.panel.criticalChance+coyote.params[5]));
});

test('Heartbreaker auto pulses on headshots and decays while max uses only the enabled chest cap',()=>{
  const d=p('grid'),b=d.builds[0],s=d.scenario;
  const uid=talent('惊心动魄'),chest=talent('极限心率'),pack=talent('寒冷');
  b.talents=[{uid,mode:'auto'},{uid:chest,mode:'auto'},{uid:pack,mode:'auto'}];
  s.headGivenHit=1;s.actions=[{type:'stop',timeUs:150000}];s.durationUs=2200000;
  const auto=run(d),base=auto.effects.find(e=>e.id.endsWith(uid));
  assert.equal(base.cap,100);assert.deepEqual(base.history,[[0,1],[100000,2],[1000000,1],[2000000,0]]);
  assert.ok(events(auto,'status.change').some(e=>e.status==='pulse-applied'));
  near(events(auto,'actor.armor')[0].bonusFraction,.025);
  b.talents[0].mode='max';b.talents[1].mode='off';
  const max=run(d);near(max.shot.grid.body,1.55*auto.shot.grid.body);
  assert.deepEqual(max.effects.find(e=>e.id.endsWith(uid)).history,[[0,50]]);
});

test('max charge, full opening magazine and target damage over time are observable before a first proc',()=>{
  for(const name of ['坚决果断','完美坚决果断']){
    const d=p('grid'),s=d.scenario;
    d.builds[0].talents=[{uid:talent(name),mode:'max'}];d.builds[0].panel.criticalChance=0;
    Object.assign(s,{headGivenHit:0,durationUs:300001,target:{kind:'npc-preset',archetype:'bigdog',role:'Elite'}});
    const r=run(d);
    assert.equal(r.shot.headGivenHit,1);assert.equal(r.shot.criticalChance,name==='完美坚决果断'?1:0);
    assert.ok(events(r,'impact.hit').every(e=>e.head));assert.deepEqual(r.effects[0].history,[[0,1]]);
  }
  const d=p('grid'),s=d.scenario,b=d.builds[0];
  const overflow=Object.keys(catalog.combat.talents).map(u=>api.describeTalent(catalog,u)).find(t=>t.adapter==='overflow');
  b.talents=[{uid:overflow.uid,mode:'max'}];s.durationUs=15e6;
  const expanded=run(d),capacity=Math.floor(b.panel.magazine*(1+overflow.params[0]));
  assert.equal(events(expanded,'weapon.fire')[0].ammoBefore,capacity);
  assert.ok(events(expanded,'reload.complete').every(e=>e.loaded===capacity));
  const plague=p('plague'),weapon=catalog.weapons.find(w=>w.uid===plague.builds[0].uid);
  const uid=api.weaponSupport(catalog,weapon).fixed.find(u=>api.describeTalent(catalog,u).adapter==='plague');
  plague.builds[0].talents=[{uid,mode:'max'}];
  Object.assign(plague.scenario,{firstShotUs:20e6,durationUs:12e6,target:{kind:'invincible',armorRatio:.5}});
  const ticking=run(plague);
  assert.equal(ticking.stats.shots,0);
  const ticks=events(ticking,'damage.resolved');assert.equal(ticks.length,11);
  assert.ok(ticks.every(e=>e.damageSource==='plague' && e.effective===ticks[0].effective));
});

test('a mixed encounter keeps the representative plate route and the custom unknown boundary independent on replay',()=>{
  const data=p('grid'),s=data.scenario,b=data.builds[0];
  b.panel.volley=2e7;b.panel.criticalChance=0;s.headGivenHit=0;
  s.target={kind:'entities',members:[{kind:'npc-preset',archetype:'tank',role:'Elite',id:'helmet'},
    {id:'unknown',part:1,health:1}]};
  delete s.policies.crossing;
  const r=run(data),hits=events(r,'damage.resolved');
  assert.deepEqual(hits.map(e=>[e.targetId,e.pool,e.policy]),[['helmet','part','discard'],['helmet','health','discard'],['unknown','part','stop-unknown']]);
  assert.equal(r.stats.kills,1);assert.ok(r.totals.undetermined>0);
  const replay=api.simulateCombat(catalog,b,r.scenario);
  assert.deepEqual(replay.totals,r.totals);
});

test('loadout saves preserve max and disabling Ninja removes only its virtual piece',()=>{
  const d=p('loadout'),b=d.builds[0],db=catalog.combat;
  const setId=Object.keys(db.sets).find(k=>db.sets[k].name==='突袭者战斗装备');
  const ninja=Object.keys(db.items).find(k=>db.items[k].ninja);
  b.gear={backpack:loadout.defaultGear(catalog,ninja)};
  for(const slot of ['mask','chest','gloves']){
    const uid=Object.keys(db.items).find(k=>db.items[k].wikiId===setId && db.items[k].slot===slot);
    b.gear[slot]=loadout.defaultGear(catalog,uid);
  }
  const striker=talent('突袭者赌注'),itemCount=db.grants[ninja].ExoticFixed[0];
  b.talents=[{uid:striker,mode:'max'}];d.scenario.target={kind:'invincible',armorRatio:.4};
  const saved=config.readConfiguration(catalog,config.writeConfiguration(catalog,d));
  const r=run(saved);assert.equal(r.effects.find(e=>e.id.endsWith(striker)).history[0][1],200);
  b.talents=[{uid:itemCount,mode:'off'}];
  const off=api.resolveFighter(catalog,b);
  assert.ok(!off.controls.some(c=>c.def.uid===striker));
  assert.ok(off.unlocked.every(u=>u.virtual===0));
  assert.deepEqual(off.cores,r.weapon.cores);
});

test('Tipping Scales uses immediate then one-second firing ticks, with a fresh delayed decay timer on release',()=>{
  const data=timingCase(['throttle'],6e6), b=data.builds[0], s=data.scenario;
  Object.assign(b.panel,{pellets:8,rpm:600});
  Object.assign(s,{firstShotUs:0,hitChance:0,actions:[{type:'stop',timeUs:2200000},{type:'fire',timeUs:4700000}]});
  const r=run(data), changes=events(r,'effect.state').filter(e=>['firing-tick','stopped-decay'].includes(e.reason));
  assert.deepEqual(changes.map(e=>[e.timeUs,e.stacks]),[[0,5],[1e6,10],[2e6,15],[3200000,11],[4200000,7],[4700000,12],[5700000,17]]);
  assert.equal(r.stats.hits,0);
  s.actions.push({type:'suppress',timeUs:2700000});
  assert.deepEqual(events(run(data),'effect.state').map(e=>[e.timeUs,e.stacks]),changes.map(e=>[e.timeUs,e.stacks]));
});

test('Tipping Scales equipment thresholds, real slots, off controls and independent native modifiers',()=>{
  const set=Object.entries(catalog.combat.sets).find(([,v])=>v.name==='倾斜天平')[0];
  const build=singleWeaponBuild('GR9'), scene={...p('ordinary').scenario,durationUs:1e6,target:{kind:'invincible',armorRatio:.5}};
  const equip=slot=>{const [uid]=Object.entries(catalog.combat.items).find(([,i])=>i.wikiId===set && i.slot===slot);build.gear[slot]=loadout.defaultGear(catalog,uid);};
  for(const slot of ['mask','chest','backpack']) equip(slot);
  const read=()=>api.simulateCombat(catalog,build,scene);
  assert.ok(!read().weapon.controls.some(c=>c.def.adapter==='throttle'));
  const main=talent('受控压制'),chest=talent('可持续性'),pack=talent('滚雪球');
  equip('gloves');
  const base=read().weapon.panel;
  for(const [c,b,cap,step] of [[true,true,75,.08],[true,false,75,.05],[false,true,50,.08],[false,false,50,.05]]){
    build.talents=[{uid:main,mode:'max'},{uid:chest,mode:c?'auto':'off'},{uid:pack,mode:b?'auto':'off'}];
    const r=read();
    assert.equal(events(r,'effect.state').find(e=>e.talentUid===main).stacks,cap);
    near(r.shot.grid.critBody/r.shot.grid.body,1+base.criticalDamage+cap*step);
  }
  build.talents=[{uid:main,mode:'off'}];
  const off=read();
  near(off.shot.grid.critBody/off.shot.grid.body,1+base.criticalDamage);
  assert.ok(!events(off,'effect.state').some(e=>e.talentUid===main));
});

test('native PvE gear cycles respect target, reload and distance conditions',()=>{
  const d=timingCase([],5e6), b=d.builds[0], s=d.scenario;
  const withTalent=(name,mode='auto')=>({uid:talent(name),mode});
  const base=run(d);
  b.talents=[withTalent('诱饵之王')];s.durationUs=26000000;
  const moon=run(d);
  assert.deepEqual(events(moon,'effect.state').filter(e=>e.reason==='moon-phase').map(e=>[e.timeUs,e.stacks]),
    [[0,1],[5e6,2],[10e6,3],[15e6,4],[20e6,5],[25e6,6]]);
  near(moon.shot.grid.body/base.shot.grid.body,1.05);
  b.talents=[withTalent('顶尖掠夺者')];s.distanceM=10;
  const close=run(d);b.talents=[];near(close.shot.grid.body/run(d).shot.grid.body,1.35);
  s.distanceM=30;const far=run(d);b.talents=[withTalent('顶尖掠夺者','auto')];near(run(d).shot.grid.body,far.shot.grid.body);
  s.conditions={status:true};b.talents=[withTalent('症状恶化')];const noSet=run(d);
  b.talents.push(withTalent('间接传播'));near(run(d).shot.grid.body/noSet.shot.grid.body,1.3);
  b.talents=[withTalent('交战规则','max')];const noChest=run(d);
  b.talents.push(withTalent('备战子弹'));near(run(d).shot.grid.body/noChest.shot.grid.body,1.6/1.4);
});

test('Afterburn uses actual projectile hits, one native physical endpoint and one settlement per marked target',()=>{
  const d=timingCase(['afterburn'],2e6), b=d.builds[0];
  Object.assign(b.panel,{pellets:8,rpm:60,magazine:8,volley:8000});
  Object.assign(d.scenario,{firstShotUs:0,actions:[{type:'stop',timeUs:100000},{type:'reload',timeUs:200000}]});
  const r=run(d);
  const damage=events(r,'damage.resolved').filter(e=>e.damageSource==='afterburn');
  assert.equal(damage.length,1);assert.equal(damage[0].timeUs,200000);
  near(damage[0].requested,1000*.85*8);
  d.scenario.hitChance=0;assert.ok(!run(d).events.some(e=>e.damageSource==='afterburn'));
});

test('alternate weapon phases and set effects change individual stats at the intended boundaries',()=>{
  const d=timingCase(['firmIntent'],3e6);
  Object.assign(d.builds[0].panel,{rpm:60,pellets:1});
  assert.deepEqual(events(run(d),'impact.hit').map(e=>e.head),[true,false,true]);
  d.builds[0].panel.pellets=8;
  assert.ok(events(run(d),'impact.hit').every(e=>!e.head));
  const cover=timingCase(['umbra'],4e6);
  cover.scenario.conditions={cover:true};
  cover.scenario.actions=[{type:'cover',value:false,timeUs:2500000}];
  const shots=events(run(cover),'weapon.fire');
  assert.ok(shots.filter(e=>e.timeUs<2500000).every(e=>e.rpm===shots[0].rpm));
  near(shots.find(e=>e.timeUs>=2500000).rpm,shots[0].rpm*(1+.004*20));
  const rifle=singleWeaponBuild('经典 M1A'), source=talent('尖兵');
  // A model input can exercise the set in isolation without six unrelated rolls.
  const b={schema:1,build:catalog.build,id:'尖兵',kind:'model',uid:rifle.weapons.primary.uid,talents:[{uid:source,mode:'auto'}]};
  const s={...p('ordinary').scenario,hitChance:1,headGivenHit:0,durationUs:28e6,policies:{random:'expected'}};
  const r=api.simulateCombat(catalog,b,s);
  assert.ok(r.events.some(e=>e.reason==='rifle-hit'));
  assert.ok(r.events.some(e=>e.reason==='stacks-spent'));
  assert.ok(r.events.some(e=>e.reason==='breaking-point-expired'));
});

test('solo marked kill grants one Camaraderie stack and Apex charges only after actual hits',()=>{
  const team=timingCase(['camaraderie'],13000000);
  team.scenario.target={kind:'entities',members:[{id:'marked',health:1},{id:'survivor',health:1e11}]};
  team.scenario.kills={mode:'entity'};
  const mark=run(team);
  assert.deepEqual(events(mark,'effect.state').filter(e=>e.reason==='marked-self-kill').map(e=>e.stacks),[1]);
  assert.ok(events(mark,'effect.state').some(e=>e.reason==='decay' && e.stacks===0));
  team.scenario.hitChance=0;
  assert.ok(!events(run(team),'effect.state').some(e=>e.reason==='marked-self-kill'));
  const apex=timingCase(['apexProtocol'],2500000);
  Object.assign(apex.builds[0].panel,{rpm:2400,pellets:1});
  const result=run(apex);
  const hits=events(result,'impact.hit');
  const tier=events(result,'effect.state').find(e=>e.reason==='hit-threshold');
  assert.equal(tier.timeUs,hits[49].timeUs);
  assert.equal(tier.stacks,1);
  apex.scenario.hitChance=0;
  assert.ok(!events(run(apex),'effect.state').some(e=>e.reason==='hit-threshold'));
});

test('unconfirmed weapons stay out of the picker and live graph talents keep baseline support',()=>{
  assert.ok(!catalog.weapons.some(w=>w.uid==='40EFA9D56AD5D682000385E68E6263A0'));
  for(const name of ['Sentinel','暴风雪']){
    const w=catalog.weapons.find(w=>w.name===name);
    const check=api.weaponSupport(catalog,w);
    assert.deepEqual(check.reasons,[]);
    assert.equal(api.describeTalent(catalog,check.fixed[0]).scope,'outside');
    const b=singleWeaponBuild(name), s={...p('ordinary').scenario,durationUs:3e6};
    const run=api.simulateCombat(catalog,b,s);
    assert.ok(run.stats.shots>0 && run.totals.effective>0);
    b.talents=[{uid:check.fixed[0],mode:'off'}];
    assert.deepEqual(api.simulateCombat(catalog,b,s).totals,run.totals);
  }
});

test('Voracious halves the remaining fraction only for NPCs without base armor',async()=>{
  const {WeaponEffects}=await import('../simulator/weapon-effects.mjs');
  const rules=new WeaponEffects({ctx:{queue:{now:0}}});
  const p=catalog.combat.talents.CA8A359B6A325E160003DCAE4E136588.params.map(row=>row.value);
  const result=(health,armor,baseArmor,n=1)=>rules.modifier({t:'voracious',p,n},{},{
    health,ordinaryArmor:armor,initial:{health:100,ordinaryArmor:baseArmor}
  });
  assert.equal(result(100,0,0),1.1);
  assert.equal(result(50,0,0),1.15);
  assert.equal(result(100,100,100),1);
  assert.equal(result(50,0,100),1.15);
  assert.equal(result(100,0,0,4),1.4);
});
