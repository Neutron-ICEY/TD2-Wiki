const {test, before} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const file = key => fs.readFileSync(path.join(__dirname, '..', 'data', 'damage-simulator', key + '.json'));
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-6, value + ' ≠ ' + expected);
let prototypeOptions, catalog, data, attrs, sceneApi, model, jobs, damage, transfer, loadout, inputs, presets, battle, talents;
const SEC = 1e6, end = 60 * SEC;

before(async () => {
  const {readCombatCatalog} = await import('../simulator/catalog.mjs');
  const proto = await import('../simulator/prototypes.mjs');
  prototypeOptions = proto.prototypeOptions;
  const base = await readCombatCatalog(file('projection'), file('combat'));
  catalog = proto.withPrototypeCatalog(base, await proto.readPrototypeCatalog(base, file('prototypes')));
  attrs = await import('../simulator/threat/attributes.mjs');
  data = await attrs.readThreatCatalog(catalog, file('threat'));
  sceneApi = await import('../simulator/threat/scene.mjs');
  model = await import('../simulator/threat/replay.mjs');
  ({combatInputs: inputs} = await import('../simulator/threat/inputs.mjs'));
  battle = await import('../simulator/battle.mjs');
  transfer = await import('../simulator/wiki-ui/loadout-transfer.mjs');
  loadout = await import('../simulator/loadout.mjs');
  const {threatPolicy} = await import('../simulator/wiki-ui/threat-builds.mjs');
  const {describeTalent} = await import('../simulator/mechanisms.mjs');
  talents = new Map(Object.keys(catalog.combat.talents).map(uid => [uid, describeTalent(catalog, uid)]));
  const {createLoadoutJobs} = await import('../simulator/wiki-ui/loadout-jobs.mjs');
  const {createSimulationJobs} = await import('../simulator/wiki-ui/simulation-jobs.mjs');
  jobs = createLoadoutJobs(catalog, talents, threatPolicy(talents));
  damage = createSimulationJobs(catalog, talents);
  presets = await import('../simulator/wiki-ui/presets-loadout.mjs');
});

// Keep single-factor numerical oracles independent of the public six-piece builds.
const rifle = {}, carry = {carry:true}, cloak = {cloak:true}, quiet = {...carry,...cloak};
const drawn = {...quiet,active:'secondary'}, pistol = {active:'sidearm'};
function reference({carry, cloak, active='primary'} = rifle) {
  const weapon = uid => loadout.defaultWeapon(catalog,catalog.weapons.find(w => w.uid === uid));
  const weapons = {primary:weapon('66DB0604535F7C2B00001EAA186EB521')};
  if (carry) weapons.secondary = weapon('B005013569A6ABF100317BB7F32D5A19');
  if (active === 'sidearm') weapons.sidearm = weapon('B0050135656FF5BC0006A28C59A15616');
  const gear = cloak ? {kneepads:loadout.defaultGear(catalog,'E03CE5EA67F4D3750003701C794AEEDE')} : {};
  return {schema:1,build:catalog.build,kind:'loadout',id:'单项校验',active,weapons,gear};
}

function fixture(choices = [rifle,quiet]) {
  const scene = sceneApi.makeScene();
  // Two-observer fixture for the original numerical oracles. Test the full default field separately.
  scene.enemies.length = 2;
  while (scene.players.length < choices.length) scene.players.push(sceneApi.newPlayer(scene));
  scene.players.length = choices.length;
  if (choices.length === 1) scene.decoys = [];
  const roster = choices.map(options => jobs.prepareBuild(reference(options)));
  const run = () => inputs(catalog, data, scene, roster);
  const replay = (events = run()) => model.replay(scene, data, events);
  return {scene, roster, run, replay};
}

const nativeProfile = name => data.profiles.find(p => catalog.combat.npcs[p.uid].native === name);

test('all representative NPCs plus the thrower and melee tank use the correct faction, rank and level-40 party growth', async () => {
  const {representativeNpcs, representativeNpc} = await import('../simulator/encounter.mjs');
  const db = catalog.combat, seen = new Set();
  let cases = 0;
  for (let difficulty = 1; difficulty <= 6; difficulty++) {
    const rows = attrs.enemyTypes(data, difficulty);
    assert.deepEqual(rows.filter(r => !['thrower','melee'].includes(r.archetype)), representativeNpcs(catalog, difficulty));
    assert.deepEqual(rows.find(r => r.archetype === 'thrower').validRoles, ['None','Veteran','Elite','Named']);
    for (const {archetype, validRoles} of rows) {
      for (const role of ['None','Veteran','Elite','Named']) {
        const node = {archetype, role, difficulty};
        if (!validRoles.includes(role)) {
          assert.throws(() => attrs.enemyProjection(data, node, 1), /无效|缺少/);
          continue;
        }
        for (let party = 1; party <= 4; party++) {
          const {uid, health, nativeArmor, profile, mechanical} = attrs.enemyProjection(data, node, party);
          assert.equal(uid, profile.uid);
          assert.ok(health > 0 && nativeArmor >= 0 && Number.isFinite(profile.fields.myMaxActionThreat));
          assert.equal(mechanical, archetype === 'bigdog');
          if (archetype === 'melee') {
            assert.equal(db.npcs[uid].native, 'cul_tank');
            assert.equal(role, 'Elite');
            assert.equal(profile.base, 'MeleeThreatProfile');
            assert.deepEqual([health,nativeArmor], db.profiles[db.npcs[uid].profile].cases['40/'+difficulty+'/'+party]);
          } else if (archetype === 'thrower') {
            const name = difficulty === 5 ? (role === 'Named' ? 'leg_thrower_named' : 'leg_thrower') : 'bla_thrower';
            assert.equal(db.npcs[uid].native, name);
            assert.equal(profile.base, (difficulty === 5 ? 'Legendary' : '') + 'ThrowerBaseThreatProfile');
            const key = db.npcs[uid].profile.split('/')[0] + '/' + role + '/0';
            assert.deepEqual([health,nativeArmor], db.profiles[key].cases['40/'+difficulty+'/'+party]);
          } else {
            const expected = representativeNpc(catalog, {...node, party, level:40});
            assert.deepEqual([uid,health,nativeArmor], [expected.uid,expected.health,expected.nativeArmor]);
          }
          seen.add(uid);
          cases++;
        }
      }
    }
  }
  assert.equal(cases,668);
  assert.deepEqual(seen,new Set(data.profiles.map(p => p.uid)));
  assert.equal(nativeProfile('leg_rusher_named').base, 'LegendaryRusherBaseThreatProfile');
  assert.equal(nativeProfile('leg_rusher_named').action, 'RusherActionThreatProfile');
  assert.equal(nativeProfile('leg_sniper').base,'LegendarySniperBaseThreatProfile');
});

test('shared targets settle the selected rank health only and retain the mechanical trait in both life modes', () => {
  const {scene,run} = fixture([rifle]);
  const e = scene.enemies[0];
  Object.assign(e, {archetype:'bigdog', role:'Named', difficulty:5});
  const selection = attrs.enemyProjection(data,e,1);
  for (const life of ['infinite','health']) {
    scene.life = life;
    const out = run();
    assert.equal(out.targets[0].uid,selection.uid);
    assert.equal(out.targets[0].mechanical,true);
    near(out.targets[0].health,selection.health);
    near(out.targets[0].nativeArmor,selection.nativeArmor);
    const kill = out.events.findIndex(row => row.type === 'target.death');
    if (life === 'infinite') assert.equal(kill,-1);
    else {
      assert.ok(kill > 0);
      near(out.events.slice(0,kill).filter(x => x.type === 'damage.resolved').reduce((n,x) => n+x.amount,0),selection.health);
    }
  }
  e.role = 'None';
  assert.throws(() => run(),/无效/);
});

test('downed players keep LOS only, with no cover, firing or ramp even for a previous peek or full cover', () => {
  const {scene,run,replay} = fixture([rifle]);
  const p = scene.players[0], fields = nativeProfile('bla_assault').fields;
  for (const obscured of [false,true]) for (const cover of ['out','peek','exposed','full_cover']) {
    Object.assign(p, {down:true, obscured, cover, fire:'continuous'});
    const out=run();
    assert.equal(out.actors[0].shots,0);
    assert.ok(!out.events.some(e => e.actor === p.id && ['weapon.fire','damage.resolved','target.death'].includes(e.type)));
    const tr=replay(out).tracks[0], frame=tr.frames.at(-1);
    const {base}=model.explain(tr,frame,0);
    assert.equal(frame.target,-1);
    assert.equal(base.cover,0);
    assert.equal(base.ramp,0);
    assert.equal(base.down,fields.myInDownStateBaseThreat);
    assert.equal(base.sight,obscured ? 0 : fields.myInVisionConeBaseThreat);
  }
});

test('default field fits the 40 m view, binds four distinct native profiles and uses integer metres', async () => {
  const {snapMeter} = await import('../simulator/wiki-ui/threat-map.mjs');
  assert.equal(snapMeter(25.33), 25);
  assert.equal(snapMeter(25.56), 26);
  assert.equal(snapMeter(-1, 40), 0);
  assert.equal(snapMeter(61, 40), 40);
  assert.equal(snapMeter(86), 80);
  const scene = sceneApi.makeScene();
  assert.deepEqual(scene.enemies.map(e => e.id), ['e1','e2','e3','e4']);
  assert.deepEqual(scene.enemies.map(e => attrs.enemyProjection(data, e, 2).name), ['突击兵','猛击兵','狙击手','掷弹兵']);
  for (const p of [...scene.players,...scene.enemies,...scene.decoys]) {
    assert.ok([p.x,p.y].every(v => Number.isInteger(v) && v >= 0 && v <= 40));
  }
  const roster = presets.threatDefaults.map(doc => jobs.prepareBuild(doc));
  const stream = inputs(catalog, data, scene, roster);
  assert.equal(model.replay(scene, data, stream).live, 4 * end);
  scene.players[0].x = 21.5;
  assert.throws(() => inputs(catalog, data, scene, roster), /横坐标/);
});

test('projection binds both revisions and rejects payload tampering', async () => {
  assert.ok(Object.isFrozen(data.attrs.B.expr));
  await assert.rejects(attrs.readThreatCatalog(catalog, file('threat').toString().replace('ThreatPerBullet', 'test')), /checksum/);
  await assert.rejects(attrs.readThreatCatalog({...catalog, combat: {...catalog.combat, revision: 'x'}}, file('threat')), /版本/);
  assert.equal(data.profiles.length, 21);
  assert.equal(nativeProfile('bla_rusher').fields.myCurrentTargetThreatMultiplier, 2);
});

test('all six shared loadouts round-trip, run both hosts for 60s and use valid level-10 prototypes', () => {
  const {loadoutPresets, makeDefaultScene, fullWatch} = presets;
  assert.equal(loadoutPresets.length,6);
  for (const [i,doc] of loadoutPresets.entries()) {
    const raw = api => transfer.readNativeLoadout(structuredClone(doc),api.validateImported,catalog).build;
    const a = raw(damage), b = raw(jobs);
    assert.deepEqual(transfer.encodeNativeLoadout(a),doc);
    assert.deepEqual(transfer.encodeNativeLoadout(b),doc);
    assert.deepEqual(doc.watch,fullWatch(catalog));
    assert.deepEqual(doc.specialization,loadoutPresets[0].specialization);
    assert.deepEqual(Object.keys(doc.gear).sort(),['backpack','chest','gloves','holster','kneepads','mask']);
    const prepared = damage.prepareBuild(a);
    for (const item of [...Object.values(doc.weapons), ...Object.values(doc.gear)]) {
      const configured = catalog.prototypes.items[item.uid]?.status === 'configured';
      assert.equal(!!item.prototype, !!(i%2) && configured,doc.id+' '+item.uid);
      if (item.prototype) {
        const {attributes,augment,ordinaryTalent} = item.prototype;
        const options = prototypeOptions(catalog.prototypes,item.uid);
        assert.deepEqual(augment,{uid:augment.uid,level:10});
        const active = [...Object.values(prepared.weapons),...Object.values(prepared.gear)].find(x=>x.uid===item.uid);
        assert.equal(active.prototype.augment.mode,'PvE');
        assert.ok(options.augment.choices.includes(augment.uid));
        for (const slot of options.attributes) {
          const pick = attributes[slot.index];
          assert.ok(slot.choices.some(c=>c.attribute===pick.attribute && c.pool===pick.pool));
          if (slot.fixedPercentage == null) assert.equal(pick.percentile,1);
        }
        if (options.ordinaryTalents.length) assert.ok(options.ordinaryTalents[0].choices.includes(ordinaryTalent));
      }
    }
    const {combat} = damage.simulationJob(a,makeDefaultScene());
    const run = battle.simulateCombat(catalog,combat.builds[0],combat.scenario);
    assert.equal(run.average.endUs,end);
    assert.ok(run.average.effective>0 && Number.isFinite(run.average.effective));
    const spec=jobs.prepareBuild(b), fighter=loadout.resolveFighter(catalog,spec);
    assert.ok(!fighter.controls.some(x=>x.def.adapter==='mosquito' || attrs.isTurmoil(x.def)));
    const scene=sceneApi.makeScene();
    scene.players.length=1;
    scene.model.transfer='damage-only';
    const stream=inputs(catalog,data,scene,[spec]);
    assert.ok(stream.actors[0].shots>0 && stream.actors[0].damage>0);
    assert.ok(!stream.actors[0].turmoil && !stream.actors[0].talents.some(t=>t.type==='mosquito'));
    assert.equal(model.replay(scene,data,stream).live,4*end);
    if (i===2 || i===3) {
      assert.equal(stream.actors[0].phases[0].sheet.B,0);
      assert.equal(doc.weapons.secondary.uid,'B005013569A6ABF100317BB7F32D5A19');
      assert.equal(doc.gear.kneepads.uid,'E03CE5EA67F4D3750003701C794AEEDE');
      assert.equal(Object.values(doc.gear).filter(v=>catalog.combat.items[v.uid].wikiId===catalog.combat.items[loadoutPresets[0].gear.backpack.uid].wikiId).length,4);
    }
    if (i>=4) {
      const find = name => fighter.controls.find(x=>x.def.adapter===name).def;
      assert.equal(loadout.negotiatorMarkCap(find('negotiator'),fighter.controls),5);
      near(find('negotiator').params[2]+find('negotiatorPack').params[2],1.22);
      assert.ok(fighter.sums.criticalChance <= .60);
      near(fighter.panel.criticalChance,.60);
      const copied = stream.events.filter(e=>e.type==='damage.resolved' && e.source==='negotiator');
      assert.deepEqual([...new Set(copied.map(e=>e.enemy))].sort(),['e2','e3','e4']);
    }
  }
});

test('default draw follows the equipped holstered talent, never a loadout name', async () => {
  const {createRoster} = await import('../simulator/wiki-ui/threat-builds.mjs');
  const scenario = sceneApi.makeScene(), builds = structuredClone(presets.threatDefaults);
  const roster = createRoster({catalog,talentStatus:talents,config:{scenario,builds}});
  const {id} = builds[1];
  builds[1].id='改名';
  roster.reset();
  assert.equal(scenario.players[1].pandora.draw,10);
  const actor = inputs(catalog,data,scenario,builds.map(d=>jobs.prepareBuild(d))).actors[1];
  assert.deepEqual(actor.phases.map(p=>[p.t,p.sheet.B]),[[0,0],[10*SEC,1.5],[30*SEC,.5]]);
  builds[1]={...builds[0],id};
  scenario.players[1]=sceneApi.newPlayer({...scenario,players:scenario.players.slice(0,1)});
  roster.reset();
  assert.equal(scenario.players[1].pandora.draw,null);
});

test('native negative channels add, clamp and retain independent D and G', () => {
  const values = [rifle, cloak, carry, quiet].map(opt => fixture([opt]).run().actors[0].phases[0].sheet);
  assert.deepEqual(values.map(a => [a.inputs.W, a.B, a.D, a.G]), [[1,1,1,1],[1,.5,1,1],[1,.5,1,1],[1,0,1,1]]);
  assert.deepEqual(values[3].contributions.map(c => c.delta.B), [-.5, -.5]);
  assert.deepEqual(attrs.finals(data, {...values[0].inputs, W: 10, F: 2, Dp: .5, Gn: 1}), {B: 24, D: 1.5, G: .5});
  assert.deepEqual(attrs.finals(data, {...values[0].inputs, Dn: 3}), {B: 0, D: 0, G: 1});
});

test('native Prototype slot calculation and marginal attribution respect the lower bound', () => {
  const b = jobs.prepareBuild(reference(quiet)), uid = b.gear.kneepads.uid;
  const {attributes} = prototypeOptions(catalog.prototypes, uid);
  const choices = Object.fromEntries(attributes.map(a => [a.index,
    {...a.choices[0], ...(a.fixedPercentage == null && {percentile: 1})}]));
  b.gear.kneepads = {uid, mods: [], prototype: {attributes: choices}};
  const sheet = attrs.threatSheet(catalog, data, b, 'primary', -.5);
  assert.equal(sheet.inputs.N, 1.25);
  assert.equal(sheet.B, 0);
  assert.equal(sheet.contributions.at(-1).delta.B, -.25);
});

test('a real two-piece bonus is applied once and shares Ninja and disable rules', () => {
  const b = jobs.prepareBuild(reference());
  const entries = Object.entries(catalog.combat.items);
  const add = slot => {
    const [uid] = entries.find(([,item]) => item.slot === slot && catalog.combat.sets[item.wikiId]?.name === '5.11 Tactical');
    b.gear[slot] = loadout.defaultGear(catalog, uid);
  };
  const value = () => attrs.threatSheet(catalog, data, b, 'primary').B;
  add('gloves');
  assert.equal(value(), 1);
  const [bag] = entries.find(([,item]) => item.ninja);
  b.gear.backpack = loadout.defaultGear(catalog, bag);
  assert.equal(value(), 2);
  const ninja = loadout.resolveFighter(catalog, b).controls.find(c => c.def.adapter === 'itemCount');
  b.talents = [{uid: ninja.def.uid, mode: 'off'}];
  assert.equal(value(), 1);
  add('chest');
  assert.equal(value(), 2);
});

test('draw credit, expiration, off switch and disabled firing are different states', () => {
  const {scene, run, roster} = fixture([quiet]);
  const p = scene.players[0];
  p.pandora.draw = 10;
  const trace = run();
  assert.deepEqual(trace.actors[0].phases.map(v => [v.t, v.sheet.B]), [[0,0],[10*SEC,1.5],[30*SEC,.5]]);
  const shots = trace.events.filter(e => e.type === 'weapon.fire');
  const mods = trace.events.filter(e => e.type === 'threat.action');
  assert.equal(mods.length, shots.filter(e => e.t < 30*SEC).length);
  assert.ok(mods.every(e => e.modifier === (e.t < 10*SEC ? -.5 : 1)));
  assert.ok(shots.some(e => e.t > 10*SEC && e.t < 30*SEC && e.rpm > shots[0].rpm));
  p.pandora.draw = 9.9;
  assert.deepEqual(run().actors[0].phases.map(v => v.sheet.B), [0, .5]);
  p.pandora.holstered = .1;
  assert.deepEqual(run().actors[0].phases.map(v => v.sheet.B), [0, 1.5, .5]);
  roster[0].talents = [{uid: mods[0].talent, mode: 'max'}];
  const held = run();
  assert.deepEqual(held.actors[0].phases.map(v => v.sheet.B), [0]);
  assert.ok(held.events.every(e => e.action !== 'draw'));
  assert.ok(held.events.filter(e => e.type === 'threat.action').every(e => e.modifier === -.5));
  roster[0].talents = [{uid: mods[0].talent, mode: 'off'}];
  assert.equal(run().actors[0].phases[0].sheet.B, .5);
  p.fire = 'none';
  assert.equal(run().actors[0].shots, 0);
});

test('an already drawn Agitator has only its remaining window', () => {
  const {scene, run} = fixture([drawn]);
  Object.assign(scene.players[0].pandora, {holstered: 10, elapsed: 19});
  assert.deepEqual(run().actors[0].phases.map(p => [p.t, p.sheet.B]), [[0,1.5],[SEC,.5]]);
  scene.players[0].pandora.elapsed = 20;
  assert.equal(run().actors[0].phases[0].sheet.B, .5);
});

test('decoy graph has three independent recipients, finite radius and unique injection per life', () => {
  assert.deepEqual(attrs.decoy(data, 6), {target: 2280, owner: -570, reverse: 2280});
  assert.deepEqual(attrs.decoy(data, 6, true), {target: 3420, owner: -570, reverse: 2280});
  assert.equal(attrs.decoy(data, 7).target, 4200);
  assert.throws(() => attrs.decoy(data, 8));
  const {scene, run, replay} = fixture();
  const out = run();
  assert.equal(out.events.filter(e => e.type === 'script.decoy').length, 2);
  const {tracks} = replay(out);
  const frame = t => sceneApi.atTime(tracks[0].frames, t * SEC);
  assert.equal(frame(8).parts[2][2], 2280);
  assert.equal(frame(23).parts[0][2], -570);
  assert.equal(frame(24).parts[1][2], 0);
  Object.assign(scene.decoys[0], {x: 80, y: 80});
  assert.equal(run().events.filter(e => e.type === 'script.decoy' && e.enemy === 'e1').length, 0);
});

test('Mosquito uses combat stacks and a single bounded experimental script contribution', () => {
  const {run, replay} = fixture([pistol]);
  const out = run();
  const first = out.events.find(e => e.action === 'taunt');
  assert.equal(first.amount, 9999);
  assert.equal(first.expires - first.t, 5 * SEC);
  assert.equal(out.events.filter(e => e.type === 'weapon.fire' && e.t <= first.t).length, 3);
  const frames = replay(out).tracks[0].frames;
  assert.equal(sceneApi.atTime(frames, first.t).parts[0][2], 9999);
  assert.equal(sceneApi.atTime(frames, first.expires).parts[0][2], 0);
});

test('shared clock reproduces the solo combat trace down to individual microseconds', () => {
  const {scene, run, roster} = fixture([rifle]);
  const trace = run();
  const solo = battle.simulateCombat(catalog, roster[0], {
    schema: 1, build: catalog.build, id: 'p1', mode: 'PvE', durationUs: end,
    target: {kind: 'invincible', id: 'e1', armorRatio: 0, outOfCover: true},
    distanceM: sceneApi.distance(scene.players[0], scene.enemies[0]), hitChance: 1, headGivenHit: 0,
    conditions: {cover: false}, policies: {random: 'expected'},
  });
  for (const type of ['weapon.fire','reload.start','reload.complete','damage.resolved']) {
    assert.deepEqual(trace.events.filter(e => e.type === type).map(e => [e.t, e.amount]),
      solo.events.filter(e => e.type === type).map(e => [e.timeUs, e.effective]));
  }
  assert.equal(trace.actors[0].damage, solo.totals.effective);
  assert.equal(trace.actors[0].opening.sustained, solo.static.theoreticalSustainedDps);
  assert.equal(trace.events.filter(e => e.type === 'target.death').length, 0);
});

test('focus fire has one shared HP budget, one death and a real gap for every shooter', () => {
  const {scene, run, replay, roster} = fixture([rifle,rifle,rifle,rifle]);
  scene.life = 'health';
  scene.respawn = 2.5;
  scene.players.forEach(p => p.target = 'e1');
  const out = run(), events = out.events.filter(e => e.enemy === 'e1');
  let lastDeath, hpLoss = 0, killed = 0;
  for (const e of events) {
    if (e.type === 'target.spawn') {
      if (lastDeath != null) assert.equal(e.t - lastDeath, 2.5 * SEC);
      hpLoss = 0;
      lastDeath = null;
    } else if (e.type === 'weapon.fire') assert.equal(lastDeath, null);
    else if (e.type === 'damage.resolved') hpLoss += e.amount;
    else if (e.type === 'target.death') {
      near(hpLoss, out.targets[0].health);
      assert.equal(lastDeath, null);
      lastDeath = e.t;
      killed++;
    }
  }
  assert.ok(killed > 1);
  assert.equal(out.actors.reduce((s, p) => s + p.kills, 0), killed);
  const {tracks, stats, live} = replay(out);
  assert.equal(tracks[0].segments.filter(s => s.dead).length, killed);
  const firstDeath = events.find(e => e.type === 'target.death');
  assert.equal(sceneApi.atTime(tracks[0].frames, firstDeath.t).deadUntil, firstDeath.t + 2.5*SEC);
  const ally = sceneApi.atTime(tracks[1].frames, firstDeath.t);
  // The rusher has zero ally-death gain. Change only its policy, keeping the lethal hit.
  near(ally.parts.reduce((sum, a) => sum + a[1], 0), 100 * nativeProfile('bla_rusher').fields.myHealthAllyPerecentDamageActionThreat);
  scene.enemies[1].archetype = 'assault';
  const survivor = replay(out).tracks[1];
  const assault = sceneApi.atTime(survivor.frames, firstDeath.t);
  assert.equal(tracks[1].markers.some(e => e.type === 'ally.death'), false);
  assert.deepEqual(survivor.markers.find(e => e.type === 'ally.death'),
    {type: 'ally.death', t: firstDeath.t, actor: firstDeath.actor, enemy: 'e2', ally: 'e1', delta: 300});
  const killer = stats.findIndex(s => s.id === firstDeath.actor);
  near(assault.parts[killer][1] - ally.parts[killer][1], 300);
  scene.enemies[1].archetype = 'rusher';
  near(stats.reduce((n, s) => n + s.held, 0), live);
  scene.players.reverse();
  roster.reverse();
  assert.deepEqual(run().events, out.events);
});

test('decay and damage denominators are policy choices independent of the native stream', () => {
  const {scene, run, replay} = fixture([rifle]);
  const p = scene.players[0];
  p.end = 1;
  const out = run(), hash = JSON.stringify(out);
  const score = (t, o = out) => sceneApi.atTime(replay(o).tracks[0].frames, t * SEC).parts[0][1];
  assert.ok(score(.1) > 2);
  scene.model.damage = 'none';
  const expiries = replay(out).tracks[0].markers.filter(e => e.type === 'decay');
  assert.deepEqual(expiries.map(e => e.t), [out.events.filter(e => e.type === 'weapon.fire').at(-1).t + 2 * SEC]);
  const shots = out.actors[0].shots;
  assert.equal(score(2), shots);
  near(score(3), Math.max(0, shots - (3 - expiries[0].t / SEC) * nativeProfile('bla_assault').fields.myActionThreatDecayRate));
  assert.equal(score(3.1), 0);
  scene.model.decay = 'none';
  assert.equal(score(3), shots);
  assert.equal(replay(out).tracks[0].markers.length, 0);
  scene.model.bullets = 'none';
  assert.equal(score(3), 0);
  scene.model.damage = 'percent';
  const percent = score(.1);
  scene.model.damage = 'fraction';
  near(score(.1)*100, percent);
  assert.equal(JSON.stringify(out), hash);
  assert.deepEqual(run(), out);
  p.cover = 'full_cover';
  scene.model.decay = 'auto';
  const lost = replay();
  assert.equal(sceneApi.atTime(lost.tracks[0].frames, 2.1*SEC).parts[0][1], 0);
  assert.equal(sceneApi.atTime(lost.tracks[0].frames, SEC).target, -1);
});

test('the vision bonus follows LOS at any bearing and distance, with no global flank score', () => {
  const {scene, replay} = fixture([rifle]);
  const f = nativeProfile('bla_assault').fields, p = scene.players[0], enemy = scene.enemies[0];
  const inputs = () => {
    const track = replay().tracks[0];
    return model.explain(track, track.frames[0], 0).base;
  };
  p.fire = 'none';
  assert.ok(f.myInVisionConeBaseThreat && f.myFlankedBaseThreat && f.myFlankingBaseThreat);
  assert.ok(!('facing' in enemy) && !('flank' in p));
  for (const [x,y] of [[0,0],[80,0],[0,80],[80,80]]) {
    Object.assign(p, {x, y});
    Object.assign(enemy, {x: 80-x, y: 80-y});
    const base = inputs();
    assert.equal(base.sight, f.myInVisionConeBaseThreat);
    assert.ok(!('flank' in base));
  }
  p.cover = 'full_cover';
  assert.equal(inputs().sight, 0);
  p.cover = 'peek';
  assert.equal(inputs().sight, f.myInVisionConeBaseThreat);
});

test('short downed visibility labels follow the two line of sight states', async () => {
  const {visibilityLabel} = await import('../simulator/wiki-ui/threat-ui.mjs');
  assert.deepEqual([false,true].map(visibilityLabel), ['可见','被遮挡']);
});

test('integer distance labels preserve exact combat and interpolation distances', async () => {
  const {meters} = await import('../simulator/wiki-ui/threat-ui.mjs');
  const {scene, replay} = fixture([rifle]);
  const p = scene.players[0], e = scene.enemies[0];
  Object.assign(p, {x: 2, y: 2});
  Object.assign(e, {x: 12, y: 12});
  const d = sceneApi.distance(p, e);
  near(d, Math.sqrt(200));
  assert.equal(meters(d), '14 m');
  assert.equal(meters(14.6), '15 m');
  const track = replay().tracks[0];
  const anchors = attrs.rangeAnchors(nativeProfile('bla_assault').fields);
  const base = model.explain(track, track.frames[0], 0).base;
  near(base.range, model.rangeScore(anchors, d, 'linear'));
  assert.notEqual(base.range, model.rangeScore(anchors, 14, 'linear'));
});

test('both hosts keep team variants local and validate native recipients and upgrades', async () => {
  const {buildTeamBuffCatalog,teamEntry}=await import('../simulator/wiki-ui/team-panel.mjs');
  const groups=buildTeamBuffCatalog(talents);
  const raw=groups.map(g=>teamEntry(g,g.variants.at(-1)));
  const build=reference();
  const doc=transfer.encodeNativeLoadout({...build,_team:raw});
  assert.equal(raw.length,16);
  assert.ok(!('team' in doc));
  const red=raw.find(e=>e.backpack);
  assert.equal(talents.get(red.uid).teamAdapter,'patriot');
  const field=raw.find(e=>talents.get(e.uid).teamAdapter==='fieldGeneral');
  assert.equal(field.chest,true);
  for(const host of [jobs,damage]){
    host.validateImported({...build,_team:raw});
    const saved=transfer.readNativeLoadout({...doc,team:raw},host.validateImported,catalog).build;
    assert.equal(saved._team,undefined);
    assert.deepEqual(transfer.encodeNativeLoadout(saved),doc);
    for(const entry of [{...red,backpack:1},{...red,chest:true},{...red,recipient:'player'},
      {...field,backpack:true},{...field,hitDistanceM:2},{...field,uid:'bad'}])
      assert.throws(()=>host.validateImported({...build,_team:[entry]}),TypeError);
  }
  const conditions=jobs.inlineConditions(jobs.prepareBuild(build),{},undefined,raw);
  assert.ok(conditions.status && conditions.pulse);
  const plans=damage.simulationJob({...build,_team:raw},presets.makeDefaultScene());
  for(const plan of Object.values(plans)){
    assert.ok(plan.scenario.conditions.pulse && plan.scenario.conditions.status);
    assert.equal(plan.scenario.team.length,16);
    assert.ok(plan.scenario.team.every(e=>e.startUs===0 && e.endUs===plan.scenario.durationUs));
    assert.ok(battle.simulateCombat(catalog,plan.builds[0],{...plan.scenario,durationUs:1}).shot.perShot>0);
  }
});

test('Beacon wearer selection persists through burst and team overrides without summing tiers',async()=>{
  const {collectTeamContributions}=await import('../simulator/wiki-ui/team-panel.mjs');
  const build=reference(),d=[...talents.values()].find(t=>t.adapter==='bond');
  build.gear.chest=loadout.defaultGear(catalog,'B005013568FF53C70003883405545FF8');
  const ally={uid:d.uid,source:'信标',recipient:'player'};
  for (const [mode,team,bonus] of [['off',[],0],['auto',[],.15],['max',[],.30],['auto',[ally],.30],['max',[ally],.30]]){
    build.talents=[{uid:d.uid,mode}];build._team=team;
    for(const plan of Object.values(damage.simulationJob(build,presets.makeDefaultScene()))){
      const result=battle.simulateCombat(catalog,plan.builds[0],{...plan.scenario,durationUs:1});
      const {body,critBody}=result.shot.grid;
      near(critBody/body-1,result.weapon.panel.criticalDamage+bonus);
      const rows=collectTeamContributions(build,talents,result.weapon.controls);
      near(rows.filter(r=>r.stat==='criticalDamage').reduce((total,r)=>total+r.value,0),bonus);
    }
  }
});

test('native team effects are per player, shared with the damage host and only affect damage-based threat', async () => {
  const {normalizeTeam} = await import('../simulator/wiki-ui/loadout-jobs.mjs');
  const {describeTalent} = await import('../simulator/mechanisms.mjs');
  const {scene, run, replay, roster} = fixture([rifle,rifle]);
  const [p,q] = scene.players;
  Object.assign(q, {x: p.x, y: p.y, target: p.target});
  p.end = q.end = 1;
  const defs = Object.keys(catalog.combat.talents).map(uid => describeTalent(catalog, uid));
  const opp = defs.find(d => d.adapter === 'opportunistic');
  const raw = [{uid: opp.uid, source: '队友', recipient: 'target'}];
  const {encodeNativeLoadout,readNativeLoadout} = transfer;
  const doc = encodeNativeLoadout({...reference(), _team: raw});
  const rebuilt = readNativeLoadout(doc, jobs.validateImported, catalog).build;
  const imported = readNativeLoadout(doc, damage.validateImported, catalog).build;
  assert.equal(rebuilt._team,undefined);
  assert.equal(imported._team,undefined);
  p.team = normalizeTeam(raw, end);
  assert.deepEqual(p.team, [{...raw[0], startUs:0, endUs:end}]);
  assert.equal(raw[0].startUs, undefined);
  assert.equal(roster.length, 2);
  const stream = run(), [a,b] = stream.actors;
  near(a.damage, b.damage * (1 + opp.params[0]));
  assert.equal(a.shots,b.shots);
  const track = replay(stream).tracks[0];
  const actions = [0,1].map(i => model.explain(track, track.frames[0], i).action);
  near(actions[0].bullets, actions[1].bullets);
  near(actions[0].damage, actions[1].damage * (1 + opp.params[0]));
});

test('raw anchors and strict switching thresholds', () => {
  const profile = nativeProfile('bla_assault');
  const a = attrs.rangeAnchors(profile.fields);
  assert.deepEqual(attrs.atDistance(a, 8).exact.map(v => v.value), [1000]);
  assert.equal(model.rangeScore(a, 5.5, 'linear'), 3000);
  assert.equal(model.rangeScore(a, 5.5, 'step'), 1000);
  assert.equal(model.chooseTarget([100, 115], 0, 1.15), 0);
  assert.equal(model.chooseTarget([100, 116], 0, 1.15), 1);
  assert.equal(model.chooseTarget([100, 200], 0, 2), 0);
  assert.equal(model.chooseTarget([100, 201], 0, 2), 1);
  assert.equal(model.chooseTarget([0, 0], 1, 2), -1);
});

test('KPI accounting, linked segments and exact boundary seeking', () => {
  const {replay} = fixture();
  const {tracks, stats, live} = replay();
  assert.equal(live, 2 * end);
  assert.deepEqual(stats.map(s => [s.held / SEC, s.switches]), [[45.1,1],[60,0],[14.9,1]]);
  for (const track of tracks) {
    assert.equal(track.segments[0].t, 0);
    assert.equal(track.segments.at(-1).end, end);
    for (const seg of track.segments) {
      assert.equal(sceneApi.atTime(track.frames, seg.t).target, seg.target);
      assert.equal(sceneApi.atTime(track.frames, seg.end - 1).target, seg.target);
    }
  }
  near(stats.reduce((n, s) => n + s.share, 0), 1);
  assert.equal(sceneApi.atTime(tracks[0].frames, end).t, end - 1);
});

test('four observers and four decoys stay bounded even when every player is down', () => {
  const {scene, replay} = fixture([rifle,quiet,drawn,pistol]);
  while (scene.enemies.length < 4) scene.enemies.push(sceneApi.newEnemy(scene));
  scene.decoys = [];
  for (const p of scene.players) {
    p.down = true;
    scene.decoys.push(sceneApi.newDecoy(scene, p));
  }
  const nodes = [...scene.players, ...scene.decoys, ...scene.enemies];
  for (const [i, a] of nodes.entries()) {
    assert.ok(a.x >= 0 && a.x <= 40 && a.y >= 0 && a.y <= 40);
    for (const b of nodes.slice(i+1)) assert.ok(sceneApi.distance(a, b) >= 10, a.id + ' vs ' + b.id);
  }
  const result = replay();
  assert.equal(result.tracks.length, 4);
  assert.equal(result.order.length, 8);
  assert.ok(result.stats.slice(0,4).every(s => !s.held));
  for (const track of result.tracks) {
    assert.ok(track.frames.every(f => f.totals.every(Number.isFinite)));
    assert.equal(track.frames[0].target, -1);
  }
  assert.throws(() => sceneApi.newEnemy(scene));
  scene.enemies[0].x = NaN;
  assert.throws(() => replay(), /横坐标/);
});

test('every breakdown reconciles after caps, decay, friendly casualties and resets', () => {
  const {scene, replay} = fixture([pistol,rifle,quiet]);
  // An unengaged observer remains alive while the two attacked enemies respawn.
  scene.enemies.push(sceneApi.newEnemy(scene));
  Object.assign(scene.players[0], {x: scene.enemies[0].x - 1, y: scene.enemies[0].y, end: 29});
  Object.assign(scene.players[1], {end: 4, cover: 'exposed'});
  const visited = new Set();
  for (const life of ['infinite', 'health']) {
    scene.life = life;
    const {tracks} = replay();
    for (const track of tracks) {
      for (const frame of track.frames) {
        frame.parts.forEach((parts, i) => {
          const expanded = model.explain(track, frame, i);
          if (!expanded) {
            assert.deepEqual(parts, [0, 0, 0]);
            return;
          }
          for (const [j, key] of ['base', 'action', 'script'].entries()) {
            const rows = Object.entries(expanded[key]);
            near(rows.reduce((sum, [,v]) => sum + v, 0), parts[j]);
            for (const [field, amount] of rows) if (Math.abs(amount) > 1e-6) visited.add(key + '.' + field);
          }
          near(frame.totals[i], Math.max(0, parts.reduce((a,b) => a + b, 0)));
        });
      }
    }
  }
  for (const field of ['base.capped','base.sight','base.cover','action.capped','action.decay','action.kills',
      'action.allyDamage','script.decoy','script.taunt']) assert.ok(visited.has(field), field);
});

function projectileFixture(name, echo = false) {
  const sample = fixture([rifle]), b = sample.roster[0];
  const weapon = catalog.weapons.find(w => w.name === name);
  b.weapons.primary = loadout.defaultWeapon(catalog, weapon);
  if (echo) {
    const uid = reference(cloak).gear.kneepads.uid;
    const augment = Object.keys(catalog.prototypes.augments).find(k => catalog.prototypes.augments[k].name.en === 'Echo');
    const {attributes} = prototypeOptions(catalog.prototypes, uid);
    const choices = Object.fromEntries(attributes.map(a => [a.index,
      {...a.choices[0], ...(a.fixedPercentage == null && {percentile: 1})}]));
    b.gear.kneepads = {uid, mods: [], prototype: {attributes: choices, augment: {uid: augment, level: 10}}};
  }
  sample.scene.players[0].end = 1;
  const fighter = loadout.resolveFighter(catalog, b);
  return {...sample, b, fighter};
}

test('Echo and Blossom Harvest settle from the same projectile without recursive amplification or extra B', () => {
  const {scene, b, fighter, run, replay} = projectileFixture('初次绽放', true);
  const {def} = fighter.controls.find(c => c.def.adapter === 'blossom');
  const [rate, step] = def.params;
  const chance = fighter.prototypeAugments.echoChance;
  assert.ok(chance > 0);
  const stream = run(), first = stream.events.filter(e => !e.t);
  const hits = first.filter(e => e.type === 'damage.resolved');
  assert.deepEqual(hits.map(e => e.source), ['weapon','blossom','echo']);
  assert.equal(first.filter(e => e.type === 'weapon.fire').length, 1);
  const [base, blossom, echo] = hits;
  near(blossom.amount, base.amount * Math.floor(.5 / step) * rate);
  near(echo.amount, base.amount * chance);
  const sum = hits.reduce((n,e) => n + e.health, 0);
  near(sum, stream.actors[0].opening.perShot);
  const track = replay(stream).tracks[0];
  const points = model.explain(track, track.frames[0], 0).action;
  const profile = attrs.enemyProjection(data, scene.enemies[0], 1).profile.fields;
  near(points.bullets, base.sheet.B * base.sheet.G);
  near(points.damage, sum / stream.targets[0].health * 100 * profile.myHealthPerecentDamageActionThreat * base.sheet.D * base.sheet.G);
  b.talents = [{uid: def.uid, mode: 'off'}];
  const off = run().events.filter(e => e.type === 'damage.resolved' && !e.t);
  assert.deepEqual(off.map(e => e.source), ['weapon','echo']);
  near(off[0].amount, base.amount);
  near(off[1].amount, echo.amount);
  b.talents[0].mode = 'max';
  near(run().events.find(e => e.source === 'blossom').amount, base.amount * Math.floor(1 / step) * rate);
});

test('Blossom Harvest uses the pre-hit health step and can receive one kill; only actual lost HP reaches allies', () => {
  const {scene, run, fighter, replay} = projectileFixture('初次绽放');
  const [rate, step] = fighter.controls.find(c => c.def.adapter === 'blossom').def.params;
  scene.life = 'health';
  Object.assign(scene.enemies[0], {difficulty:2, y:9});
  const trace = run(), hits = trace.events.filter(e => e.type === 'damage.resolved');
  const maximum = trace.targets[0].health;
  let remaining = maximum;
  for (let i = 0; i < hits.length; i += 2) {
    const direct = hits[i], extra = hits[i+1];
    assert.equal(direct.source, 'weapon');
    assert.equal(extra.source, 'blossom');
    assert.equal(extra.t, direct.t);
    near(extra.requested, direct.requested * Math.floor(remaining / maximum / step + 1e-9) * rate);
    remaining -= direct.health + extra.health;
    near(remaining,extra.after);
  }
  near(remaining,0);
  assert.ok(hits.at(-1).health < hits.at(-1).requested);
  const deaths = trace.events.filter(e => e.type === 'target.death');
  assert.deepEqual(deaths.map(e => [e.source,e.t]), [['blossom',hits.at(-1).t]]);
  assert.equal(trace.actors[0].kills,1);
  near(trace.actors[0].damage,maximum);
  const ally = replay(trace).tracks[1];
  const f = attrs.enemyProjection(data,scene.enemies[1],1).profile.fields;
  near(ally.gains[0].at(-1).allyDamage,100 * f.myHealthAllyPerecentDamageActionThreat * hits[0].sheet.D * hits[0].sheet.G);
});

test('two- and eight-projectile rounds with Echo change only the selected detection count', () => {
  for (const [name, n] of [['饥饿之人',2], ['KSG Shotgun',8]]) {
    const {scene,run,replay,fighter,b} = projectileFixture(name,true);
    const stream = run(), first = stream.events.filter(e => !e.t);
    const shots = first.filter(e => e.type === 'weapon.fire');
    const hits = first.filter(e => e.type === 'damage.resolved');
    assert.equal(shots.length, 1);
    assert.equal(shots[0].sheet.pellets,n);
    assert.equal(hits.length,n*2);
    for (let i=0; i<n; i++) {
      assert.equal(hits[2*i].source,'weapon');
      assert.equal(hits[2*i+1].source,'echo');
      near(hits[2*i+1].amount, hits[2*i].amount * fighter.prototypeAugments.echoChance);
    }
    const {B,D,G} = shots[0].sheet;
    const total = hits.reduce((a,e) => a+e.health,0);
    const f = attrs.enemyProjection(data, scene.enemies[0], 1).profile.fields;
    for (const [mode,count] of [['round',1],['pellet',n],['none',0]]) {
      scene.model.bullets = mode;
      const tr = replay(stream).tracks[0];
      const action = model.explain(tr,tr.frames[0],0).action;
      near(action.bullets, B*G*count);
      near(action.damage, total/stream.targets[0].health*100*f.myHealthPerecentDamageActionThreat*D*G);
    }
    if (name === '饥饿之人') {
      const primer = fighter.controls.find(c => c.def.adapter === 'primers');
      b.talents = [{uid:primer.def.uid,mode:'max'}];
      scene.model.bullets = 'round';
      const forced = run();
      assert.ok(forced.events.some(e => e.type === 'damage.resolved' && e.source === 'offensive-primers'));
      const tr = replay(forced).tracks[0];
      const action = model.explain(tr,tr.frames[0],0).action;
      near(action.bullets,B*G);
      const forcedTotal = forced.events.filter(e => !e.t && e.type === 'damage.resolved').reduce((v,e) => v+e.health,0);
      assert.ok(forcedTotal>total);
      near(action.damage,forcedTotal/stream.targets[0].health*100*f.myHealthPerecentDamageActionThreat*D*G);
    }
  }
});

test('a mechanical NPC without an owner binding receives the normal decoy input', () => {
  const {scene,run} = fixture();
  const enemy = scene.enemies[0], d = scene.decoys[0];
  const dog = attrs.enemyTypes(data,enemy.difficulty).find(row => row.archetype === 'bigdog');
  Object.assign(enemy,{archetype:dog.archetype,role:dog.validRoles[0],x:d.x,y:d.y});
  const trace = run();
  assert.equal(trace.targets[0].mechanical,true);
  const injection = trace.events.find(e => e.enemy === enemy.id && e.type === 'script.decoy');
  const normal = attrs.decoy(data,d.tier);
  near(injection.target,normal.target);
  assert.notEqual(injection.target,attrs.decoy(data,d.tier,true).target);
});

test('shotgun detection alternatives do not multiply resolved damage again', () => {
  const {scene, roster, run, replay} = fixture([rifle]);
  const gun = catalog.weapons.find(w => w.uid === '346395BC5D5BAC7F000382E47F13FD96');
  roster[0].weapons.primary = loadout.defaultWeapon(catalog, gun);
  scene.players[0].end = 1;
  const stream = run();
  const {sheet} = stream.events.find(e => e.type === 'weapon.fire');
  assert.ok(sheet.pellets > 1 && sheet.B > 0);
  const ledger = bullets => {
    scene.model.bullets = bullets;
    const track = replay(stream).tracks[0];
    return model.explain(track, track.frames.at(-1), 0).action;
  };
  const round = ledger('round'), pellet = ledger('pellet'), none = ledger('none');
  near(round.bullets, sheet.B * sheet.G * stream.actors[0].shots);
  near(pellet.bullets, round.bullets * sheet.pellets);
  near(pellet.damage, round.damage);
  near(none.damage, round.damage);
  near(none.bullets, 0);
  assert.deepEqual(run(), stream);
});

test('charge parameters flow through the common talent controls without forcing cover', () => {
  const {scene, roster, run} = fixture([rifle]);
  const gun = catalog.weapons.find(w => w.uid === '5D4179F15BD9C83400030DB924AA0FB5');
  roster[0].weapons.primary = loadout.defaultWeapon(catalog, gun);
  const p = scene.players[0];
  p.conditions = jobs.inlineConditions(roster[0], {charge: 1.25});
  assert.deepEqual(p.conditions, {chargeSeconds: 1.25});
  assert.equal(run().events.find(e => e.type === 'weapon.fire').t, 1250000);
  p.conditions = jobs.inlineConditions(roster[0], {});
  assert.equal(run().events.find(e => e.type === 'weapon.fire').t, 2 * SEC);
});

test('every selectable weapon and armor default can produce finite combat and threat inputs', async t => {
  const {weaponSupport} = await import('../simulator/mechanisms.mjs');
  const {computeGearSupport} = await import('../simulator/wiki-ui/ui-helpers.mjs');
  const {scene} = fixture([rifle]);
  scene.enemies.length = 1;
  function verify(doc, uid) {
    const {build, reason} = transfer.readNativeLoadout(doc, jobs.validateImported, catalog);
    assert.ok(build, uid + ' · ' + reason);
    const prepared = jobs.prepareBuild(build);
    scene.players[0].conditions = jobs.inlineConditions(prepared);
    const {actors: [actor]} = inputs(catalog, data, scene, [prepared]);
    assert.ok(actor.shots && actor.damage > 0, uid);
    for (const {sheet: s} of actor.phases) assert.ok([s.inputs.W, s.B, s.D, s.G].every(Number.isFinite), uid);
  }
  const weapons = catalog.weapons.filter(w => !weaponSupport(catalog, w).reasons.length);
  for (const w of weapons) {
    const active = w.category === 'Pistol' ? 'sidearm' : 'primary';
    const weapons = {...reference().weapons, [active]: loadout.defaultWeapon(catalog, w)};
    verify({...reference(), active, weapons}, w.uid);
  }
  scene.players[0].end = 1;
  const gear = [...computeGearSupport(catalog)].filter(([, status]) => status.supported);
  for (const [uid] of gear) {
    const slot = catalog.combat.items[uid].slot;
    verify({...reference(), gear: {[slot]: loadout.defaultGear(catalog, uid)}}, uid);
  }
  assert.ok(weapons.length && gear.length);
  t.diagnostic(weapons.length + ' selectable weapon models over 60 s and ' + gear.length + ' armor defaults at opening');
});

test('silent support never fires, deals damage, kills or taunts, including forced effects', () => {
  const {scene, roster, run, replay} = fixture([pistol,rifle]);
  const p = scene.players[0];
  p.fire = 'none';
  scene.life = 'health';
  scene.players[1].fire = 'none';
  const mosquito = loadout.resolveFighter(catalog, roster[0], 'sidearm').controls.find(c => c.def.adapter === 'mosquito');
  roster[0].talents = [{uid: mosquito.def.uid, mode: 'max'}];
  const stream = run();
  assert.ok(stream.events.every(e => ['target.spawn','script.decoy'].includes(e.type)));
  assert.ok(stream.actors.every(a => !a.shots && !a.kills && !a.damage && a.opening.rpm > 0));
  for (const track of replay(stream).tracks) {
    assert.ok(track.frames.every(f => f.parts[0][1] === 0 && f.parts[1][1] === 0));
    assert.ok(track.frames[0].parts[0][0] > 0);
    assert.ok(sceneApi.atTime(track.frames, 9*SEC).parts[0][2] < 0);
  }
});

test('burst commands preserve the magazine and decay during each pause, including a clipped last round', () => {
  const {scene, run, replay} = fixture([rifle]);
  Object.assign(scene.players[0], {start: 1, end: 10, fire: 'burst', burst: 1, pause: 3});
  scene.model.damage = 'none';
  const stream = run(), track = replay(stream).tracks[0];
  const shots = stream.events.filter(e => e.type === 'weapon.fire');
  assert.ok(shots.length && shots.every(e => [1,5,9].includes(Math.floor(e.t/SEC))));
  assert.ok(shots.find(e => e.t === 5*SEC).ammo < shots[0].ammo);
  const action = t => sceneApi.atTime(track.frames, t*SEC).parts[0][1];
  assert.ok(action(2) > 0 && !action(4.9) && action(5) > 0 && !action(8.9));
  assert.ok(track.markers.some(e => e.type === 'decay' && e.t > 3*SEC && e.t < 5*SEC));
  Object.assign(scene.players[0], {burst: 3, pause: 3, end: 9});
  const burst = run().events.filter(e => e.type === 'weapon.fire');
  assert.ok(burst.some(e => e.t >= 7*SEC));
  assert.ok(burst.every(e => e.t < 4*SEC || e.t >= 7*SEC && e.t < 9*SEC));
  for (const field of ['burst','pause','start','end']) {
    const p = scene.players[0], value = p[field];
    p[field] = .5;
    assert.throws(run);
    p[field] = value;
  }
});

test('peek follows real discharges, reloads and stops, exposed stays visible, full cover loses LOS', () => {
  const {scene, run, replay} = fixture([rifle]);
  const p = scene.players[0], f = nativeProfile('bla_assault').fields;
  Object.assign(p, {cover: 'peek', start: 1, end: 15});
  const stream = run(), track = replay(stream).tracks[0];
  const frame = (t, tr = track) => sceneApi.atTime(tr.frames, t);
  const base = (t, tr = track) => model.explain(tr, frame(t, tr), 0).base;
  const reload = stream.events.find(e => e.type === 'reload.start');
  const complete = stream.events.find(e => e.type === 'reload.complete');
  const next = stream.events.find(e => e.type === 'weapon.fire' && e.t >= complete.t);
  assert.equal(base(0).cover, 0);
  assert.equal(base(SEC).cover, f.myExposedInCoverBaseThreat);
  assert.equal(base(reload.t).cover, 0);
  assert.equal(base(next.t - 1).cover, 0);
  assert.equal(base(next.t).cover, f.myExposedInCoverBaseThreat);
  assert.equal(base(15*SEC).cover, 0);
  assert.equal(base(15*SEC).ramp, 0);
  p.cover = 'full_cover';
  const hidden = replay().tracks[0];
  assert.equal(base(0, hidden).sight, 0);
  assert.equal(base(SEC, hidden).sight, f.myInVisionConeBaseThreat);
  assert.equal(base(SEC, hidden).cover, f.myExposedInCoverBaseThreat);
  assert.equal(frame(reload.t, hidden).target, -1);
  assert.equal(base(reload.t, hidden).sight, 0);
  const lastShot = stream.events.filter(e => e.type === 'weapon.fire' && e.t < reload.t).at(-1);
  const start = lastShot.t + f.myActionThreatDecayNoLosDelay*SEC;
  assert.ok(hidden.markers.some(e => e.type === 'decay' && e.t === start));
  p.cover = 'exposed';
  p.fire = 'none';
  assert.equal(base(55*SEC, replay().tracks[0]).cover, f.myExposedInCoverBaseThreat);
  p.cover = 'out';
  assert.equal(base(55*SEC, replay().tracks[0]).ramp, f.myTimeOutOfCoverRampUpPerSecondMax);
  Object.assign(p, {cover: 'peek', fire: 'burst', burst: 2, pause: 3});
  const bursts = replay().tracks[0];
  assert.equal(base(SEC, bursts).cover, f.myExposedInCoverBaseThreat);
  assert.equal(base(3*SEC, bursts).cover, 0);
  assert.equal(base(6*SEC, bursts).cover, f.myExposedInCoverBaseThreat);
});

function fieldFixture() {
  const field = fixture([rifle]);
  const {scene} = field;
  while (scene.enemies.length < 4) scene.enemies.push(sceneApi.newEnemy(scene));
  // The fourth enemy is outside 30 m. The second and third are exactly 10 and 30 m away.
  scene.enemies.forEach((e, i) => Object.assign(e, {x: [20,30,50,51][i], y: 25, archetype: 'assault'}));
  Object.assign(scene.players[0], {x: 20, y: 33, end: 2});
  return field;
}

function negotiationBuild(chest = false) {
  const doc = reference(), db = catalog.combat;
  const slots = ['mask','gloves','holster','backpack'];
  if (chest) slots.push('chest');
  for (const [uid, item] of Object.entries(db.items)) {
    if (db.sets[item.wikiId]?.name === '谈判者困境' && slots.includes(item.slot)) {
      doc.gear[item.slot] = loadout.defaultGear(catalog, uid);
    }
  }
  return doc;
}

function turmoilBuild() {
  const doc = reference();
  doc.gear.kneepads = loadout.defaultGear(catalog, 'B005013567B5935200036DD2A7E091D1');
  return doc;
}

test('the default battle counts secondary damage without changing unrelated loadouts', () => {
  const {scene, run} = fixture();
  assert.equal(scene.model.transfer, 'damage-only');
  const baseline = run();
  scene.model.transfer = 'off';
  assert.deepEqual(run(), baseline);
});

test('Negotiator uses the core transfer on critical hits and the nearest live marks, without extra bullet inputs', () => {
  const {scene, roster, run, replay} = fieldFixture();
  const doc = negotiationBuild();
  roster[0] = jobs.prepareBuild(doc);
  const {controls} = loadout.resolveFighter(catalog, roster[0]);
  const {def} = controls.find(c => c.def.adapter === 'negotiator');
  scene.model.transfer = 'off';
  const off = run();
  assert.ok(!off.events.some(e => e.source === 'negotiator'));
  scene.model.transfer = 'damage-only';
  const on = run(), tr = replay(on).tracks;
  const secondary = on.events.filter(e => e.type === 'damage.resolved' && e.source === 'negotiator');
  assert.deepEqual([...new Set(secondary.map(e => e.enemy))], ['e2','e3']);
  assert.equal(off.actors[0].shots, on.actors[0].shots);
  assert.ok(!on.events.some(e => e.type === 'weapon.fire' && e.enemy !== 'e1'));
  const detail = (track, actor = 0) => model.explain(track, sceneApi.atTime(track.frames, 2*SEC), actor).action;
  const total = secondary.filter(e => e.enemy === 'e2').reduce((sum,e) => sum + e.health, 0);
  const expected = 100 * total / on.targets[1].health * nativeProfile('bla_assault').fields.myHealthPerecentDamageActionThreat;
  near(detail(tr[1]).damage, expected);
  assert.ok(expected > 0 && detail(tr[1]).bullets === 0 && detail(tr[2]).bullets === 0);
  near(detail(tr[3]).allyDamage, detail(replay(off).tracks[3]).allyDamage);
  const marks = n => {
    doc.talents = [{uid: def.uid, mode: 'auto', marks: n}];
    roster[0] = jobs.prepareBuild(doc);
    return run().events.filter(e => e.source === 'negotiator');
  };
  assert.deepEqual([...new Set(marks(2).map(e => e.enemy))], ['e2']);
  assert.deepEqual(marks(1), []);
  scene.model.transfer = 'off';
  assert.deepEqual(marks(3), []);
  assert.equal(run().actors[0].damage, off.actors[0].damage);
  scene.model.transfer = 'damage-only';
  doc.talents = [{uid: def.uid, mode: 'off'}];
  roster[0] = jobs.prepareBuild(doc);
  assert.ok(!run().events.some(e => e.source === 'negotiator'));
  roster[0] = jobs.prepareBuild(negotiationBuild(true));
  assert.deepEqual([...new Set(run().events.filter(e => e.source === 'negotiator').map(e => e.enemy))], ['e2','e3','e4']);
});

test('Turmoil conserves weapon requests, splits only inside the native radius, and respects per-loadout disable', () => {
  const {scene, roster, run, replay} = fieldFixture();
  const noGear = run();
  scene.model.transfer = 'damage-only';
  assert.deepEqual(run(), noGear);
  const doc = turmoilBuild();
  roster[0] = jobs.prepareBuild(doc);
  const on = run(), transfers = on.events.filter(e => e.source === 'turmoil');
  const {uid, rate, radius} = on.actors[0].turmoil;
  assert.deepEqual([uid,rate,radius], ['C487423D67B5A8BB000C671ABB080A1B',.5,30]);
  assert.deepEqual([...new Set(transfers.map(e => e.enemy))], ['e2','e3']);
  const primary = on.events.filter(e => e.source === 'weapon');
  assert.equal(transfers.length, primary.length * 2);
  near(transfers[0].amount, primary[0].amount / 2);
  near(transfers[1].amount, transfers[0].amount);
  const tr = replay(on).tracks[1];
  const action = model.explain(tr, sceneApi.atTime(tr.frames, 2*SEC), 0).action;
  assert.ok(action.damage > 0 && !action.bullets);
  scene.model.transfer = 'off';
  const off = run();
  near(on.actors[0].damage, off.actors[0].damage);
  assert.ok(!off.events.some(e => e.source === 'turmoil'));
  scene.model.transfer = 'damage-only';
  doc.talents = [{uid, mode:'off'}];
  roster[0] = jobs.prepareBuild(doc);
  assert.equal(run().actors[0].turmoil, undefined);
  near(run().actors[0].damage, off.actors[0].damage);
  roster[0] = jobs.prepareBuild(turmoilBuild());
  scene.enemies.splice(1,2);
  near(run().actors[0].damage, off.actors[0].damage);
  assert.ok(!run().events.some(e => e.source === 'turmoil'));
});

test('combined transfers use retained damage for critical marks and never split a derived event again', () => {
  const {scene, roster, run} = fieldFixture();
  scene.model.transfer = 'damage-only';
  const doc = negotiationBuild();
  doc.gear.kneepads = turmoilBuild().gear.kneepads;
  roster[0] = jobs.prepareBuild(doc);
  const both = run(), {uid, rate} = both.actors[0].turmoil;
  doc.talents = [{uid, mode: 'off'}];
  roster[0] = jobs.prepareBuild(doc);
  const single = run();
  const hits = (stream, source) => stream.events.filter(e => e.type === 'damage.resolved' && e.source === source);
  // The fixture places exactly two other enemies in range.
  assert.equal(hits(both, 'turmoil').length, 2 * both.actors[0].shots);
  for (const source of ['weapon', 'negotiator']) {
    const retained = hits(both, source), whole = hits(single, source);
    assert.ok(whole.length);
    assert.deepEqual(retained.map(e => [e.t, e.enemy]), whole.map(e => [e.t, e.enemy]));
    retained.forEach((e, i) => near(e.requested, whole[i].requested * (1 - rate)));
  }
});

test('secondary HP loss, deaths, blocked shots, re-routing and respawns all use one combat clock', () => {
  for (const [source, doc] of [['turmoil', turmoilBuild()], ['negotiator', negotiationBuild()]]) {
    const {scene, roster, run, replay} = fieldFixture();
    const p = scene.players[0];
    p.end = 60;
    scene.life = 'health';
    scene.respawn = 2;
    scene.model.transfer = 'damage-only';
    roster[0] = jobs.prepareBuild(doc);
    scene.players.push({...sceneApi.newPlayer(scene), target:'e2', x:30, y:31});
    roster.push(jobs.prepareBuild(reference()));
    const stream = run(), result = replay(stream);
    const hp = new Map(), dead = new Map();
    let transferred = 0, secondaryDeaths = 0, respawns = 0;
    for (const e of stream.events) {
      const id = e.enemy;
      if (e.type === 'target.spawn') {
        if (dead.has(id)) {
          assert.equal(e.t - dead.get(id), scene.respawn * SEC);
          dead.delete(id);
          respawns++;
        }
        hp.set(id, stream.targets.find(x => x.id === id).health);
      }
      if (e.type === 'weapon.fire') assert.ok(!dead.has(id));
      if (e.type === 'damage.resolved') {
        assert.ok(!dead.has(id) || !e.amount);
        hp.set(id, hp.get(id) - e.health);
        near(hp.get(id), e.after);
        if (e.source === source) {
          assert.ok(e.amount > 0 && id !== 'e1');
          transferred++;
        }
      }
      if (e.type === 'target.death') {
        near(hp.get(id), 0);
        assert.ok(!dead.has(id));
        dead.set(id, e.t);
        if (e.source === source) secondaryDeaths++;
        const track = result.tracks.find(x => x.id === id);
        assert.equal(sceneApi.atTime(track.frames,e.t).deadUntil, e.t + scene.respawn * SEC);
      }
    }
    assert.ok(transferred > 1 && secondaryDeaths && respawns, source + ' ' + [transferred,secondaryDeaths,respawns]);
    if (source === 'negotiator') assert.ok(stream.events.some(e => e.source === source && e.enemy === 'e4'));
    const permuted = structuredClone(stream.events);
    scene.players.reverse();
    roster.reverse();
    assert.deepEqual(run().events, permuted);
  }
});

test('native skill weapons, matching tier damage and independent detection inputs', () => {
  assert.deepEqual(Object.keys(data.devices).sort(), ['drone','turret']);
  for (const [kind, base, W, rpm, damage, shots] of [
    ['turret',-1000,80,750,26544.901163339,23],
    ['drone',-800,100,950,16590.563227087,27],
  ]) {
    const {scene,run,replay} = fixture([cloak]);
    const p = scene.players[0];
    p.fire = 'none';
    const d = sceneApi.newDevice(scene,kind);
    scene.devices.push(Object.assign(d, {start:1.3,end:3.3}));
    assert.equal(d.tier,6);
    const def = data.devices[kind], weapon = def.weapon;
    assert.equal(def.myAddedBaseThreat,base);
    assert.equal(def.tiers.length,8);
    assert.equal(def.tiers[6].damage,damage);
    assert.deepEqual([weapon.W,weapon.rpm,weapon.myCausesDetectionHit],[W,rpm,true]);
    const out = run(), results = replay(out);
    assert.equal(out.actors[0].shots,0);
    assert.equal(out.devices[0].shots,shots);
    const fires = out.events.filter(e => e.type === 'weapon.fire');
    assert.equal(fires.length,shots);
    assert.ok(fires.every(e => e.actor === d.id && e.enemy === p.target && e.t >= 1.3*SEC && e.t < 3.3*SEC &&
      e.rpm === rpm && e.sheet.B === W && e.sheet.G === 1 && e.sheet.D === 1));
    near(out.devices[0].damage,damage*shots);
    const tr = results.tracks[0], i = results.order.indexOf(d.id);
    const detail = t => model.explain(tr,sceneApi.atTime(tr.frames,t),i);
    assert.equal(detail(1.3*SEC-1),null);
    const atStart = detail(1.3*SEC);
    assert.equal(atStart.base.added,base);
    assert.equal(atStart.action.bullets,0);
    assert.equal(atStart.action.damage,0);
    const first = kind === 'turret' ? 1_500_000 : 1_600_000;
    assert.equal(fires[0].t,first);
    assert.equal(detail(first-1).action.bullets,0);
    assert.equal(detail(first).action.bullets,W);
    assert.ok(detail(first).action.damage > 0);
    assert.equal(detail(3.3*SEC),null);
    assert.deepEqual(sceneApi.atTime(tr.frames,3.3*SEC).parts[i],[0,0,0]);
    assert.equal(model.explain(tr,sceneApi.atTime(tr.frames,2*SEC),0).action.bullets,0);
  }
});

test('melee and rusher observers use their own skill term before the candidate cap during pre-aim', () => {
  const {scene,replay} = fixture([rifle]);
  scene.players[0].fire = 'none';
  const d = sceneApi.newDevice(scene,'turret');
  scene.devices.push(Object.assign(d,{start:1.25,end:2.75}));
  Object.assign(scene.enemies[0], {archetype:'melee',role:'Elite'});
  const res = replay(), i = res.order.indexOf(d.id);
  assert.equal(nativeProfile('bla_tank').fields.mySkillBaseThreat,0);
  for (const [j,expected] of [[0,6000],[1,-4000]]) {
    const tr = res.tracks[j], frame = sceneApi.atTime(tr.frames,1.25*SEC);
    const {base,action} = model.explain(tr,frame,i);
    assert.deepEqual([base.added,base.entity,action.bullets],[-1000,expected,0]);
    assert.equal(frame.parts[i][0],Math.min(3000,base.range + expected - 1000));
    assert.equal(frame.target === i,j === 0);
    assert.notEqual(sceneApi.atTime(tr.frames,2.75*SEC).target,i);
  }
  assert.equal(res.stats[i].held,1.5*SEC);
});

test('device cadence uses native pre-aim, bounded shooting windows and a separate modeled pause', () => {
  assert.equal(sceneApi.DEVICE_PAUSE,.5);
  for (const [kind, first, cycle, perBurst, full] of [
    ['turret',200_000,3_200_000,32,604],
    ['drone',300_000,3_300_000,40,725],
  ]) {
    const {scene,run} = fixture([rifle]);
    scene.players[0].fire = 'none';
    const d = sceneApi.newDevice(scene,kind), def = data.devices[kind];
    scene.devices.push(d);
    assert.deepEqual(def.cadence.aim,kind === 'turret' ? [.2,.2] : [.1,.5]);
    assert.deepEqual(def.cadence.burst,kind === 'turret' ? [2.5,2.5] : [1,4]);
    assert.equal(run().devices[0].shots,full);
    d.start = .5;
    const start = 500_000 + first;
    d.end = start/SEC;
    assert.equal(run().devices[0].shots,0);
    d.end = (start + 2*cycle)/SEC;
    for (let tier = 0; tier <= 7; tier++) {
      d.tier = tier;
      const out = run(), shots = out.events.filter(e => e.type === 'weapon.fire');
      assert.equal(shots.length,2*perBurst);
      for (const [i,e] of shots.entries()) {
        const window = start + Math.floor(i/perBurst)*cycle;
        assert.equal(e.t,window+Math.round((i%perBurst)*60*SEC/def.weapon.rpm));
        assert.ok(e.t < window+2_500_000);
      }
      near(out.devices[0].damage,shots.length*def.tiers[tier].damage);
    }
    d.end += .001;
    assert.equal(run().devices[0].shots,2*perBurst+1);
  }
});

test('decoy quota follows distinct players and remains independent of eight armed devices', () => {
  for (let n = 1; n <= 4; n++) {
    const {scene, roster} = fixture([rifle,quiet,drawn,pistol].slice(0,n));
    scene.decoys = [];
    for (const player of scene.players) {
      scene.decoys.push(sceneApi.newDecoy(scene, player));
      assert.throws(() => sceneApi.newDecoy(scene, player), /同一玩家/);
    }
    assert.equal(scene.decoys.length,n);
    const validate = () => sceneApi.validateScene(scene, data, roster);
    validate();
    if (n > 1) {
      scene.decoys[0].owner = scene.players[1].id;
      assert.throws(validate, /同一玩家/);
      scene.decoys[0].owner = 'p1';
    }
    scene.decoys.push({...scene.decoys[0]});
    assert.throws(validate, /诱饵数量/);
  }
});

test('the shared eight-device limit permits every split, with independent T and U numbering', () => {
  for (let towers = 0; towers <= 8; towers++) {
    const {scene, roster} = fixture([rifle]);
    scene.decoys.push(sceneApi.newDecoy(scene, scene.players[0]));
    for (let i = 0; i < 8; i++) {
      const d = sceneApi.newDevice(scene, i < towers ? 'turret' : 'drone');
      assert.equal(d.id, i < towers ? 't'+(i+1) : 'u'+(i-towers+1));
      scene.devices.push(d);
    }
    sceneApi.validateScene(scene, data, roster);
    for (const kind of ['drone','turret']) assert.throws(() => sceneApi.newDevice(scene,kind), /合计最多/);
    scene.devices.push({...scene.devices[0]});
    assert.throws(() => sceneApi.validateScene(scene, data, roster), /机枪塔与无人机总数/);
    scene.devices.pop();
    const [removed] = scene.devices.splice(2,1);
    assert.equal(sceneApi.newDevice(scene,removed.kind).id,removed.id);
    scene.devices.push({...removed,id:removed.id[0]+'9'});
    assert.throws(() => sceneApi.validateScene(scene, data, roster), /编号/);
  }
});

test('four players, four decoys and eight armed devices share the full field and distinct colours', async () => {
  const {describeEntities} = await import('../simulator/wiki-ui/threat-ui.mjs');
  const {scene,roster,replay} = fixture([rifle,quiet,drawn,pistol]);
  while (scene.enemies.length < 4) scene.enemies.push(sceneApi.newEnemy(scene));
  for (const p of scene.players.slice(1)) scene.decoys.push(sceneApi.newDecoy(scene,p));
  for (let i=0;i<8;i++) scene.devices.push(sceneApi.newDevice(scene,i%2 ? 'drone' : 'turret'));
  const result = replay();
  assert.equal(result.tracks.length,4);
  assert.equal(new Set(result.order).size,16);
  assert.ok(result.tracks.every(track => track.frames.every(f => f.totals.length===16 && f.totals.every(Number.isFinite))));
  const deployments = {turret:'t.png',drone:'u.png',decoy:'d.png'};
  const ui = {scene,data,state:{config:{builds:roster},manifest:{deployments}}};
  ui.entries = describeEntities(ui);
  const colors = [...scene.devices,...scene.decoys].map(d => ui.entries[d.id].color);
  assert.equal(new Set(colors).size,12);
  assert.ok(colors.every(c => c && !c.includes('orange')));
  scene.devices.shift();
  scene.devices.push(sceneApi.newDevice(scene,'drone'));
  const next = describeEntities(ui);
  for (const d of scene.devices.slice(0,-1)) assert.equal(next[d.id].color,ui.entries[d.id].color);
  assert.equal(next.u5.color,colors[0]);
});

test('armed devices have no player ownership or trigger controls even at the one-player limit', () => {
  const {scene,run} = fixture([rifle]);
  const p = scene.players[0];
  Object.assign(p, {target:'e2',fire:'none'});
  for (let i=0;i<8;i++) {
    const d = sceneApi.newDevice(scene,i%2 ? 'drone' : 'turret');
    for (const key of ['owner','fire','burst','pause']) assert.ok(!Object.hasOwn(d,key));
    assert.equal(d.target,'e1');
    scene.devices.push(d);
  }
  scene.decoys.push(sceneApi.newDecoy(scene,p));
  const out = run();
  assert.equal(out.devices.length,8);
  assert.ok(out.devices.every(row => row.shots>0 && row.damage>0));
  assert.equal(out.actors[0].shots,0);
  const event = out.events.find(e=>e.type==='script.decoy');
  assert.equal(event.ownerId,p.id);
  near(event.owner,-.25*event.target);
  scene.decoys[0].owner = 'p2';
  assert.throws(run,/诱饵缺少部署者/);
  scene.decoys.length = 0;
  const d = scene.devices[0];
  assert.throws(() => sceneApi.newDevice(scene,'unknown'));
  for (const [key,value] of [['tier',8],['kind','any'],['end',0],['target','e4']]) {
    const before = d[key];
    d[key] = value;
    assert.throws(run);
    d[key] = before;
  }
});

test('devices share living targets with players and cannot fire at dead or double-count a kill', () => {
  const {scene,run} = fixture([rifle]);
  scene.life = 'health';
  scene.respawn = 2;
  scene.enemies[0].difficulty = 1;
  const p = scene.players[0];
  p.start = 30;
  for (const kind of ['turret','drone']) {
    scene.devices.push({...sceneApi.newDevice(scene,kind),tier:7});
  }
  const out = run(), victims = out.events.filter(e => e.enemy === 'e1');
  let death, remaining;
  for (const e of victims) {
    if (e.type === 'target.spawn') {
      if (e.life) assert.equal(e.t,death + 2*SEC);
      remaining = out.targets[0].health;
    } else if (e.type === 'weapon.fire') assert.ok(remaining > 0);
    else if (e.type === 'damage.resolved') {
      near(e.health,Math.min(e.requested,remaining));
      remaining -= e.health;
    } else if (e.type === 'target.death') {
      assert.equal(remaining,0);
      assert.ok(death == null || e.t >= death + 2*SEC);
      death = e.t;
    }
  }
  assert.ok(out.devices.some(r => r.kills > 0));
  assert.ok(out.actors[0].kills > 0);
  assert.equal(victims.filter(e => e.type === 'target.death').length,
    [...out.devices,...out.actors].reduce((sum,r)=>sum+r.kills,0));
});

test('ChangeHealth scripts and Turmoil recipient exclusions follow the native graph', () => {
  assert.deepEqual(Object.keys(data.derived).sort(),['bloom','echo','negotiator','turmoil']);
  assert.ok(Object.values(data.derived).every(v=>v.channel==='SkillScript:ChangeHealth' && v.explicitDetectionHit===false));
  assert.deepEqual(data.derived.turmoil.excludedArchetypes,['Tank','BigDog','BigDogConvoy','BigDogFlamer','DestructibleProp']);
  const {scene,roster,run} = fieldFixture();
  roster[0] = jobs.prepareBuild(turmoilBuild());
  scene.model.transfer = 'damage-only';
  for (const type of ['tank','melee','bigdog']) {
    Object.assign(scene.enemies[1],{archetype:type,role:'Elite'});
    const out = run();
    const transfers = out.events.filter(e => e.source === 'turmoil');
    assert.deepEqual([...new Set(transfers.map(e=>e.enemy))],['e3']);
    near(transfers[0].amount,out.events.find(e=>e.source==='weapon').amount);
  }
  Object.assign(scene.enemies[2],{archetype:'tank',role:'Elite'});
  assert.ok(!run().events.some(e => e.source === 'turmoil'));
  roster[0] = jobs.prepareBuild(negotiationBuild());
  assert.deepEqual([...new Set(run().events.filter(e=>e.source==='negotiator').map(e=>e.enemy))],['e2','e3']);
});
