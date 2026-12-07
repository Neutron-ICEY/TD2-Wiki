const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

test('calculator search keeps literal matches ahead of pinyin and accepts mixed syllables', async () => {
  const {searchRows} = await import('../ui/search/index.mjs');
  const rows = ['a','b','c'].map(uid=>({uid}));
  const index = {aliases:{a:['警长','Sheriff'],b:['JZ'],c:['副警长']},
    readings:{警长:'jing zhang',副警长:'fu jing zhang'}};
  const find = q => searchRows(index,rows,q).map(x=>x.uid);
  assert.deepEqual(find('j Z'),['b','a','c']);
  assert.deepEqual(find('警长'),['a','c']);
  for (const q of ['JING zhang','警zhang','jing长','警z']) assert.equal(find(q)[0],'a');
  assert.deepEqual(find('SherIFF'),['a']);
  assert.deepEqual(find('  '),['a','b','c']);
});

test('Measured uses the current volley cadence on both sides of the half-magazine boundary', async () => {
  const {readCombatCatalog} = await import('../simulator/catalog.mjs');
  const {simulateCombat} = await import('../simulator/battle.mjs');
  const {makeDefaultScene} = await import('../simulator/wiki-ui/presets-loadout.mjs');
  const {buildInstantDpsCurve} = await import('../simulator/wiki-ui/results-panel.mjs');
  const {cumulativeAt} = await import('../simulator/statistics.mjs');
  const source = name => fs.readFile('data/damage-simulator/'+name+'.json');
  const db = await readCombatCatalog(await source('projection'),await source('combat'));
  const w = db.weapons.find(w=>w.name==='FAMAS 2010');
  const talent = Object.keys(db.combat.talents).find(uid=>db.combat.talents[uid].name==='精密计算');
  const spec = {schema:1,build:db.build,id:'精密计算验证',kind:'model',uid:w.uid,talents:[{uid:talent,mode:'auto'}]};
  const scene = makeDefaultScene({durationUs:8e6,headGivenHit:0,target:{kind:'invincible',armorRatio:0,outOfCover:true}});
  const run = simulateCombat(db,spec,scene);
  const curve = buildInstantDpsCurve(run,'effective',scene.durationUs);
  const shots = run.events.filter(e=>e.type==='weapon.fire');
  for (const shot of shots) {
    const amount = run.events.filter(e=>e.type==='damage.resolved' && e.timeUs===shot.timeUs).reduce((n,e)=>n+e.requested-e.rejected,0);
    assert.ok(Math.abs(cumulativeAt(curve,shot.timeUs)-amount*shot.rpm/60)<1e-6);
  }
  assert.deepEqual(shots.slice(14,16).map(e=>[e.timeUs,e.rpm,e.ammoBefore]),[[746662,1125,16],[827963,738,15]]);
  for (const start of run.events.filter(e=>e.type==='reload.start')) assert.equal(cumulativeAt(curve,start.timeUs),0);
  assert.ok(curve.length < shots.length);
});

test('instant DPS retains semi-auto click limits, weapon swap waits and stop gaps', async () => {
  const {buildInstantDpsCurve} = await import('../simulator/wiki-ui/results-panel.mjs');
  const {cumulativeAt} = await import('../simulator/statistics.mjs');
  const modes = new Map([['a','FullAutoFireEvent'],['b','SemiAutoFireEvent']]);
  const fire=(timeUs,weaponDefinitionUid)=>[{type:'weapon.fire',timeUs,rpm:600,weaponDefinitionUid},
    {type:'damage.resolved',timeUs,requested:100,rejected:0}];
  const events=[...fire(0,'a'),{timeUs:50000,type:'actor.action',action:'swap'},...fire(500000,'b'),
    ...fire(700000,'b'),{timeUs:800000,type:'actor.action',action:'stop'},...fire(1000000,'b')];
  const curve=buildInstantDpsCurve({events,scenario:{clickIntervalUs:200000}},'effective',1500000,modes);
  assert.deepEqual([0,50000,499999,500000,799999,800000,999999,1000000,1250000].map(t=>cumulativeAt(curve,t)),
    [1000,0,0,500,500,0,0,500,0]);
});
