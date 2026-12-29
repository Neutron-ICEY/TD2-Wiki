const {test,before} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname,'..');
const read = name => fs.readFile(path.join(root,name),'utf8');
const base = {schema:1,build:'27507516'};
const target = {id:'body',pool:'health',capacity:'unbounded'};
const raw = {volley:100,rpm:60,magazine:4,reloadMs:1000,criticalChance:0,criticalDamage:1,headshotDamage:0.5};
const panel = (changes={},id='panel') => ({...base,id,kind:'panel',panel:{...raw,...changes}});
const scene = (changes={}) => ({...base,id:'scene',mode:'PvE',durationUs:4_000_000,distanceM:0,
  hitChance:1,headGivenHit:0,seed:91,target:{...target},...changes});
const close = (a,b,tol=1e-8) => assert.ok(Math.abs(a-b)<=tol,String(a)+' != '+String(b));
const mod = (stat,value,scope='weapon',source='roll') => ({scope,op:'add',source,stat,value});
let api, dataset, serialized, fixtures, damage, attributes;
const model = (name,modifiers=[]) => ({...base,id:name,kind:'model',uid:dataset.weapons.find(w=>w.name===name).uid,modifiers});
const run = (build=panel(),scenario=scene()) => api.simulate(dataset,build,scenario);
const times = (r,type) => r.events.filter(e=>e.type===type).map(e=>e.timeUs);

before(async () => {
  api = await import('../simulator/index.mjs');
  damage = await import('../simulator/damage.mjs');
  attributes = await import('../simulator/attributes.mjs');
  serialized = await read('data/damage-simulator/projection.json');
  dataset = await api.readProjection(serialized);
  fixtures = JSON.parse(await read('tests/fixtures/damage-simulator/native-cases.json'));
});

test('projection verifies exact bytes, rejects corruption and cannot share mutable state', async () => {
  assert.match(dataset.revision,/^[0-9a-f]{64}$/);
  await assert.rejects(api.readProjection(serialized.replace('FAMAS','FAMAX')),/checksum/);
  assert.ok(Object.isFrozen(dataset.weapons[0].range));
  assert.throws(()=>run({...panel(),build:'1'}),/build/);
  assert.throws(()=>run({...model('GR9'),datasetRevision:'stale'}),/revision/);
});

test('all 301 native items join to the 187 formal entities and 49 skill identities',async () => {
  const formal = JSON.parse(await read('data/equipment/native-map.json'));
  const ids = new Map(formal.weapons.flatMap(g=>g.items.map(i=>[i.uid,[g.id,i.source]])));
  assert.equal(ids.size,301);
  assert.equal(dataset.weapons.length,ids.size);
  for (const w of dataset.weapons) assert.deepEqual(ids.get(w.uid),[w.wikiId,w.source]);
  assert.equal(new Set(dataset.weapons.map(w=>w.wikiId)).size,187);
  assert.equal(dataset.talents.length,546);
  assert.equal(dataset.skills.length,49);
  assert.equal(dataset.talents.every(t=>t.execution==='unimplemented'),true);
  assert.ok(dataset.talents.some(t=>t.layers.some(l=>l.parameters.some(p=>p.scope==='myTalentOverrides'))));
});

test('three NPCs reproduce all nine conditional cases, armor and routes remain distinct',() => {
  for (const npc of dataset.npcs) {
    assert.deepEqual(npc.cases,fixtures.npc[npc.uid]);
    assert.equal(npc.ordinaryArmorRoute,null);
    assert.ok(npc.formulaRefs.every(r=>r.line>0 && r.uid));
    assert.throws(()=>run(panel(),scene({target:{nativeUid:npc.uid}})),/routing/);
  }
  assert.ok(dataset.npcs.some(n=>n.cases[0].nativeArmor===0));
  assert.ok(dataset.npcs.some(n=>n.cases[0].nativeArmor>0));
});

test('ordinary four grid uses extra headshot ratio and the historic additive rule',() => {
  const r=run(panel({criticalChance:0.375}),scene({hitChance:0.8,headGivenHit:0.375}));
  assert.deepEqual(r.shot.grid,{body:100,critBody:200,head:150,critHead:250});
  close(r.shot.perHit,fixtures.joint.expected_per_hit);
  close(r.shot.perShot,fixtures.joint.expected_per_trigger);
  assert.equal(r.assumptions.currentControlledFourGrid,0);
  assert.equal(r.assumptions.criticalHead,'historical-support');
});

test('effective probability clips before use and distinguishes unavailable from zero',() => {
  assert.equal(run(panel({criticalChance:1.4})).shot.criticalChance,0.6);
  assert.equal(run(panel({criticalChance:-0.1})).shot.criticalChance,0);
  assert.equal(run(panel({criticalChance:0.5}),scene({target:{...target,critEligible:false}})).shot.criticalChance,0);
  assert.equal(run(panel(),scene({hitChance:0})).totals.effective,0);
  for (const bad of [null,undefined,NaN]) assert.throws(()=>run(panel({volley:bad})));
  assert.throws(()=>run(panel(),scene({target:{...target,capacity:null}})));
  assert.throws(()=>run(panel(),scene({distanceM:8})),/distance/);
});

test('cover ratio scales the shot grid and takes precedence over the legacy flag',() => {
  const spec={...panel({criticalChance:.4}),modifiers:[mod('outOfCoverDamage',.2,'target')]};
  const weapon=api.normalizeBuild(dataset,spec), s=scene({headGivenHit:.25});
  const shot=fields=>damage.shotDamage(weapon,s,{...target,headEligible:true,critEligible:true,...fields});
  const covered=shot({outOfCover:false});
  assert.deepEqual(shot({outOfCover:true,outOfCoverRatio:0}),covered);
  assert.deepEqual(shot({outOfCover:false,outOfCoverRatio:1}),shot({outOfCover:true}));
  const half=run(spec,{...s,target:{...target,outOfCoverRatio:.5}});
  assert.equal(half.target.outOfCoverRatio,.5);
  assert.deepEqual(half.shot,shot({outOfCoverRatio:.5}));
  for (const [cell,value] of Object.entries(covered.grid)) {
    close(half.shot.grid[cell],value*(1+.5*weapon.targetBonuses.outOfCover));
  }
  assert.ok(!Object.hasOwn(run(spec,s).target,'outOfCoverRatio'));
  for (const value of [-.1,1.2,NaN]) {
    assert.throws(()=>shot({outOfCoverRatio:value}),TypeError);
    assert.throws(()=>run(spec,{...s,target:{...target,outOfCoverRatio:value}}),TypeError);
  }
  assert.throws(()=>run(spec,{...s,target:{...target,outOfCover:'yes',outOfCoverRatio:.5}}),TypeError);
});

test('fixed item sources, raw head multiplier and normalized panel give equivalent trajectories',() => {
  const spec=model('GR9',[mod('typeDamage',0.15),mod('criticalChance',0.25),mod('rpmBonus',0.1)]);
  const native=dataset.weapons.find(w=>w.uid===spec.uid);
  const m=run(spec,scene({distanceM:45,headGivenHit:0.35}));
  close(m.weapon.panel.criticalChance,0.3);
  close(m.weapon.panel.headshotDamage,native.headMultiplier-1);
  const manual={...base,id:'copy',kind:'panel',panel:m.weapon.panel};
  const p=run(manual,m.scenario);
  assert.deepEqual(p.shot,m.shot);
  assert.deepEqual(p.curves,m.curves);
  assert.deepEqual(p.stats,m.stats);
  assert.throws(()=>run({...manual,modifiers:[mod('weaponDamage',0.15)]}),/included/);
  assert.throws(()=>run(model('GR9',[mod('criticalChance',0.05,'weapon',native.fixedMods[0].uid)])),/already included/);
  assert.throws(()=>run(model('GR9',[mod('rpmBonus',0.1),mod('rpmBonus',0.1)])),/Duplicate modifier/);
});

test('physical group order, ammunition and reload formula boundaries match native fixtures',() => {
  const w={...dataset.weapons.find(w=>w.name==='FAMAS 2010'),baseScale:2,physicalNear:10,
    reloadMs:2000,emptyReloadMs:2000};
  const p=attributes.modelAttributes(w,{typeFlat:3,weaponDamage:0.1,typeDamage:0.2,talentDamage:0.3,
    gearTalentDamage:0.25,reloadSpeed:1,reloadFlatMs:200},10);
  close(p.volley,46);
  assert.equal(p.reloadMs,900);
  assert.equal(attributes.clipSize(10,2,0.25),15);
  assert.equal(attributes.clipSize(10,2,-0.25),9);
  assert.equal(attributes.clipSize(10,2,-0.001),11);
  assert.equal(attributes.clipSize(2,40,0.5),2);
  assert.equal(attributes.clipSize(1,40,0.5),1);
  assert.equal(attributes.clipSize(30,0,-0.5),15);
  assert.equal(attributes.clipSize(30,0,-5),1);
  assert.equal(attributes.clipSize(2,40,-5),2);
  assert.equal(attributes.clipSize(1,40,-5),1);
});

test('fixed-distance curves handle both endpoints, clipping, zero width and limit before long',() => {
  const f=d=>damage.physicalAt(d,10,30,50,100,20);
  assert.deepEqual([0,10,20,30,50,51].map(f),[100,100,60,20,20,0]);
  assert.equal(damage.physicalAt(10,10,10,20,100,20),100);
  assert.equal(damage.physicalAt(15,10,30,15,100,20),80);
  assert.equal(damage.physicalAt(15.01,10,30,15,100,20),0);
});

test('real representative weapons reproduce level-40 pre-affix volleys and per-pellet floor',() => {
  const fixtures=[
    ['FAMAS 2010',45272.55859375,45272,1,'FullAutoFireEvent'],
    ['战术 Vector SBR 9mm',40505.54296875,40505,1,'FullAutoFireEvent'],
    ['GR9',null,49480,1,'FullAutoFireEvent'],
    ['KARD-45',114267.375,114267,1,'SemiAutoFireEvent'],
    ['SIX12',409568.5625,51196,8,'SemiAutoFireEvent'],
  ];
  for (const [name,baseDamage,body,pellets,mode] of fixtures) {
    const spec=model(name);
    const record=dataset.weapons.find(w=>w.uid===spec.uid);
    const r=run(spec,scene({durationUs:1,seed:1}));
    if (baseDamage!==null) assert.equal(record.preAffixVolley,baseDamage);
    assert.equal(r.shot.grid.body,body);
    assert.equal(r.weapon.panel.mode,mode);
    assert.equal(r.stats.projectiles,pellets);
    assert.equal(r.stats.ammoSpent,1);
    close(r.shot.perShot,r.shot.perProjectile*pellets);
    assert.equal(r.totals.requested,r.events.filter(e=>e.type==='impact.hit').reduce((n,h)=>n+r.shot.grid[h.head?'head':h.critical?'critBody':'body'],0));
  }
  assert.throws(()=>run(model('复仇女神')),/ChargedFireEvent/);
  const tube=dataset.weapons.find(w=>w.kind==='normal' && w.unsupported.includes('incremental-reload'));
  assert.throws(()=>run(model(tube.name)),/incremental-reload/);
  assert.throws(()=>run({...model('FAMAS 2010'),quality:'Purple'}),/quality/);
  assert.throws(()=>run(panel(),scene({mode:'PvP'})),/mode:PvP/);
});

test('clock distinguishes N-shot span, reload endpoints and a repeated magazine cycle',() => {
  const spec=panel({rpm:120,magazine:3,emptyReloadMs:900,autoDelayMs:200});
  const r=run(spec,scene({durationUs:3_000_000,postReloadUs:250_000}));
  assert.deepEqual(times(r,'weapon.fire'),[0,500000,1000000,2350000,2850000]);
  assert.deepEqual(times(r,'reload.start'),[1200000]);
  assert.deepEqual(times(r,'reload.complete'),[2100000]);
  assert.deepEqual(times(r,'weapon.ready'),[2350000]);
  assert.equal(r.clock.fullSpanUs,1000000);
  assert.equal(r.clock.cycleUs,2350000);
  close(r.static.theoreticalSustainedDps,300/2.35);
  assert.equal(r.static.burstDps,200);
  assert.equal(r.static.perMagazine,300);
});

test('half-open windows include the first shot, exclude the right edge and an exact ready boundary',() => {
  const r=run(panel(),scene({firstShotUs:500000,durationUs:2500000,windows:[[0,500000],[500000,1500000]]}));
  assert.deepEqual(times(r,'weapon.fire'),[500000,1500000]);
  assert.equal(r.windows[0].effective,0);
  assert.equal(r.windows[1].effective,100);
  assert.equal(r.average.effective,80);
  assert.equal(run(panel(),scene({firstShotUs:4000000})).stats.shots,0);
  const single=run(panel({magazine:1,emptyReloadMs:500}),scene({postReloadUs:500000,durationUs:1000000}));
  assert.deepEqual(times(single,'weapon.fire'),[0]);
  assert.equal(single.clock.fullSpanUs,0);
  assert.equal(single.clock.cycleUs,1000000);
});

test('partial magazine, no ammo, empty start and finite reserve terminate with exact inventory',() => {
  const opts={initialAmmo:1,reserve:2,durationUs:6000000,postReloadUs:0};
  const r=run(panel(),scene(opts));
  assert.deepEqual(times(r,'weapon.fire'),[0,1000000,2000000]);
  assert.equal(r.stats.ammoSpent,3);
  assert.equal(r.stats.reloadsCompleted,1);
  assert.equal(run(panel(),scene({...opts,initialAmmo:0,reserve:0})).stats.shots,0);
  assert.deepEqual(times(run(panel(),scene({...opts,initialAmmo:0,firstShotUs:3000000})),'weapon.fire'),[3000000,4000000]);
  assert.equal(run(panel(),scene({...opts,autoReload:false})).stats.shots,1);
  assert.throws(()=>run(panel(),scene({initialAmmo:9})),/initialAmmo/);
});

test('cadence rounds absolute offsets, click speed limits semiautomatic shots',() => {
  const r=run(model('FAMAS 2010'),scene({durationUs:210000}));
  assert.deepEqual(times(r,'weapon.fire'),[0,66667,133333,200000]);
  assert.deepEqual(times(run(model('KARD-45'),scene({durationUs:910000,clickIntervalUs:450000})),'weapon.fire'),[0,450000,900000]);
  const slow = run(panel({magazine:1,rpm:600,mode:'SemiAutoFireEvent',reloadMs:50}),
    scene({clickIntervalUs:500000,postReloadUs:0,durationUs:500001}));
  assert.deepEqual(times(slow,'weapon.ready'),[100000]);
  assert.deepEqual(times(slow,'weapon.fire'),[0,500000]);
});

test('finite health ledger reproduces synthetic study case and stops at unique death',() => {
  const r=run(panel(),scene({target:{...target,capacity:250}}));
  const resolved=r.events.filter(e=>e.type==='damage.resolved');
  assert.deepEqual(resolved.map(e=>[e.timeUs,e.requested,e.health,e.overkill]),
    fixtures.ledger.A.map(e=>[e.t_us,e.resolved,e.health,e.overkill]));
  assert.deepEqual(r.ttk,{status:'killed',timeUs:2000000});
  assert.equal(r.stats.kills,1);
  assert.equal(r.curves.requested.at(-1)[1],300);
  assert.equal(r.curves.effective.at(-1)[1],250);
  assert.equal(r.curves.theoretical.at(-1)[1],400);
  assert.equal(resolved.at(-1).before,50);
  assert.equal(resolved.at(-1).after,0);
});

test('finite armor exhaustion cannot trigger a kill or exact cross-pool TTK',() => {
  const build={...panel(),modifiers:[mod('armorDamage',0.5,'target'),mod('healthDamage',3,'target'),
    mod('outOfCoverDamage',0.2,'target')]};
  const r=run(build,scene({target:{...target,pool:'ordinaryArmor',capacity:100,outOfCover:true}}));
  close(r.shot.grid.body,180);
  assert.equal(r.terminal.condition,'armor-broken');
  assert.equal(r.ttk.status,'not-applicable');
  assert.equal(r.totals.ordinaryArmor,100);
  assert.equal(r.stats.kills,0);
  assert.equal(times(r,'armor.zero').length,1);
  const infinite=run(build,scene({target:{...target,pool:'ordinaryArmor'}}));
  assert.equal(infinite.totals.effective,600);
  assert.equal(infinite.terminal.remaining,'unbounded');
  assert.equal(run(panel(),scene({target:{...target,capacity:2000}})).ttk.status,'censored');
});

test('simultaneous pellets after depletion preserve request, rejection, effective and overkill',() => {
  const r=run(panel({volley:300,pellets:3}),scene({target:{...target,capacity:50}}));
  assert.equal(r.stats.projectiles,3);
  assert.equal(r.stats.kills,1);
  assert.deepEqual([r.totals.requested,r.totals.effective,r.totals.overkill,r.totals.rejected],[300,50,50,200]);
  assert.equal(r.stats.hits,3);
});

test('hit-weighted mixture normalizes positive weights without minting kills or sampled DPS',() => {
  const s=scene({hitChance:0.5,target:{kind:'mixture',denominator:'successful-hits',members:[
    {weight:3,target:{...target,id:'red'}},{weight:1,target:{...target,id:'white',pool:'ordinaryArmor'}}]}});
  const r=run({...panel(),modifiers:[mod('armorDamage',1,'target')]},s);
  assert.equal(r.mix.perHit,125);
  assert.equal(r.mix.perShot,62.5);
  assert.equal(r.curves.theoretical.at(-1)[1],250);
  assert.equal(r.stats,undefined);
  assert.equal(r.ttk.status,'not-applicable');
  assert.throws(()=>api.exportEvents(r),/no-discrete/);
  assert.throws(()=>run(panel(),{...s,target:{...s.target,denominator:'time'}}),/denominator/);
  assert.throws(()=>run(panel(),{...s,target:{...s.target,members:[{weight:0,target}]}}),/weight/);
});

test('seed and state are private to each run; raw and final notifications never book damage',() => {
  const s=scene({durationUs:2_000_000,hitChance:0.56,headGivenHit:0.35});
  const b=panel({rpm:600,magazine:100,criticalChance:0.55});
  const first=run(b,s);
  const different=run(b,{...s,seed:s.seed+1});
  assert.notDeepEqual(first.events,different.events);
  assert.deepEqual(run(b,s),first);
  const bundle=JSON.parse(JSON.stringify(api.exportEvents(first)));
  const readback=api.readEventExport(bundle);
  assert.equal(bundle.ruleset,'ordinary-pve-2');
  const legacy=JSON.parse(JSON.stringify(bundle).replaceAll(bundle.ruleset,'ordinary-pve-1'));
  assert.equal(api.readEventExport(legacy).bundle.ruleset,'ordinary-pve-1');
  assert.throws(()=>api.readEventExport({...bundle,ruleset:'unknown'}),/Unknown event version/);
  assert.deepEqual(readback.totals,first.totals);
  assert.deepEqual(readback.stats,first.stats);
  assert.equal(bundle.events.some(e=>e.type.endsWith('_notice')),false);
  assert.ok(bundle.events.every(e=>Object.hasOwn(e,'actor') && Object.hasOwn(e,'owner') && Object.hasOwn(e,'rootId')));
  const record=first.events.find(e=>e.type==='damage.resolved');
  for (const notices of [['damage.final_notice','damage.raw_notice'],['damage.raw_notice','damage.final_notice']]) {
    assert.deepEqual(api.aggregateEvents([...notices.map(type=>({...record,type})),...first.events]).totals,first.totals);
  }
  assert.throws(()=>api.aggregateEvents([...first.events,record]),/duplicate/);
  bundle.events[3].parentId='not-an-event';
  assert.throws(()=>api.readEventExport(bundle),/ancestry/);
});

test('comparison retains ties, all crossovers and no-baseline percentages',() => {
  const a=[[0,10],[2,30],[4,40],[6,70]], b=[[1,10],[3,35],[5,60]];
  const p=api.compareCurves(a,b,8);
  assert.deepEqual(p.crossings.map(c=>[c.timeUs,c.to]),[[3,'right'],[4,'left'],[5,'right'],[6,'left']]);
  assert.equal(p.points[0].relativeToRight,null);
  assert.deepEqual(p.intervals.slice(0,2),[{startUs:0,endUs:1,leader:'left'},{startUs:1,endUs:2,leader:'tie'}]);
  assert.equal(api.compareCurves(a,a,8).status,'no-overtake');
  const all=api.compare(dataset,[panel({},'a'),panel({volley:75},'b'),panel({volley:130},'c')],scene());
  assert.equal(all.pairs.length,3);
  assert.ok(all.pairs.every(pair=>pair.status==='no-overtake'));
  assert.ok(all.runs.every(r=>r.scenario.seed===91 && r.scenario.durationUs===4000000));
});

test('build and talent-control contracts distinguish planned strategies from executable damage',() => {
  assert.throws(()=>api.validateTalentControls([{uid:'t',mode:'auto'},{uid:'t',mode:'full'}]),/Conflicting/);
  assert.throws(()=>api.validateTalentControl({uid:'t',mode:'auto',stacks:1}),/unrecognized/);
  assert.throws(()=>api.validateTalentControl({uid:'t',mode:'coverage',fraction:0.5}),/denominator/);
  assert.throws(()=>api.validateTalentControl({uid:'t',mode:'manual',intervals:[[0,5],[3,8]]}),/interval/);
  api.validateTalentControl({uid:'t',mode:'coverage',fraction:0.5,denominator:'time',distribution:'unspecified'});
  assert.throws(()=>run({...base,id:'future',kind:'loadout',equipment:[]}),/M3/);
});
