const {before,test} = require('node:test');
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const {resolve} = require('node:path');
const read = path => readFile(resolve(__dirname,'..',path));
let api, catalog, db, bytes, combat, scene, loadout;

before(async () => {
  api = await import('../simulator/index.mjs');
  catalog = await api.readCombatCatalog(await read('data/damage-simulator/projection.json'),await read('data/damage-simulator/combat.json'));
  bytes = await read(catalog.combat.prototypeCatalog);
  db = await api.readPrototypeCatalog(catalog,bytes);
  combat = api.withPrototypeCatalog(catalog,db);
  loadout = await import('../simulator/loadout.mjs');
  const {makePreset} = await import('../simulator/presets.mjs');
  scene = {...makePreset(catalog,'ordinary').scenario, durationUs:60e6, policies:{random:'expected'}};
});

const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+' / '+b);
const identify=(records,name)=>Object.keys(records).find(uid=>records[uid].name.en===name);
const chestUid='4CDCE5B25A9FB6D80008686B041CD49F';
function prototypeItem(uid,preferred={}) {
  const seen=new Set(), attributes={};
  for (const slot of api.prototypeOptions(db,uid).attributes.filter(s=>s.instanceIndex!==null)) {
    const pick=slot.choices.find(c=>preferred[slot.index]===db.attributes[c.attribute].key) ??
      slot.choices.find(c=>!seen.has(c.attribute));
    attributes[slot.index]={...pick,...(slot.fixedPercentage===null && {percentile:1})};
    seen.add(pick.attribute);
  }
  return {uid,prototype:{attributes}};
}
function buildFor(name='FAMAS 2010') {
  const weapon=catalog.weapons.find(w=>w.name===name);
  return {schema:1,build:catalog.build,id:name,kind:'loadout',weapons:{primary:prototypeItem(weapon.uid)},gear:{}};
}

test('quality changes retain ordered calibrated armor, native talent and mod, and reroll only the quality-dependent values',async()=>{
  const {ensureSlotPrototype,restoreOrdinaryQuality}=await import('../simulator/wiki-ui/prototype-panel.mjs');
  const {buildEquippedPrototype}=await import('../simulator/wiki-ui/prototype-state.mjs');
  const {resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const b=buildFor(), piece=b.gear.chest=loadout.defaultGear(combat,chestUid);
  const mod=loadout.gearModOptions(combat).find(row=>row.name==='暴击伤害');
  piece.mods=[{id:mod.id,value:7}];
  const talent=api.prototypeOptions(db,chestUid).ordinaryTalents[0].choices.find(uid=>api.describeTalent(combat,uid).adapter==='obliterate');
  piece.talent=talent;
  piece.rolls=[{rule:'core_armor',value:20000},{rule:'ordinary_minor_critical_hit_chance',value:2},
    {rule:'ordinary_minor_critical_hit_damage',value:4}];
  const ps=ensureSlotPrototype(db,b,'gear','chest',chestUid,combat);
  assert.equal(piece.rolls,undefined);
  assert.equal(ps.ordinaryTalent,talent);
  const rows=resolvePrototypeSlots(db,chestUid,buildEquippedPrototype(ps)).baseRows;
  assert.deepEqual(rows.map(r=>r.attribute),['core_armor','ordinary_minor_critical_hit_chance','ordinary_minor_critical_hit_damage']
    .map(key=>combat.combat.rollRules[key].uid));
  assert.equal(rows[0].core,true);
  const options=api.prototypeOptions(db,chestUid,{recalibration:true});
  const yellow=options.attributes[0].choices.find(c=>c.attribute===combat.combat.rollRules.core_skill_tier.uid);
  ps.attributes[0]={...yellow,percentile:1};
  const projected={...b,gear:{chest:{...piece,prototype:buildEquippedPrototype(ps)}}};
  assert.equal(api.resolveFighter(combat,projected).cores.yellow,1);
  const targets=api.prototypeLayoutTargets(db,chestUid,identify(db.layouts,'Jackpot'),rows.map(r=>r.attribute));
  assert.ok(targets.replace.every(indices=>!indices.includes(0)));
  restoreOrdinaryQuality(combat,b,'gear','chest');
  assert.deepEqual(piece.rolls.map(r=>r.value),[1,6,12]);
  assert.equal(piece.talent,talent);
  assert.deepEqual(piece.mods,[{id:mod.id,value:7}]);
  assert.equal(api.resolveFighter(combat,b).cores.yellow,1);
  const picaro=Object.values(combat.combat.items).find(it=>it.name==='痞子枪套');
  assert.deepEqual(loadout.gearRollSlots(combat,picaro)[0],['core_armor','core_skill_tier']);
});

test('chart marks the actual crossing only between confirmed leads',async()=>{
  const {confirmedOvertakes}=await import('../simulator/wiki-ui/charts.mjs');
  const {compareCurves}=await import('../simulator/statistics.mjs');
  const plot=(left,right,end)=>confirmedOvertakes(compareCurves(left,right,end)).map(c=>c.timeUs);
  assert.deepEqual(plot([[0,100],[200000,101]],[[0,99],[100000,102]],2000000),[]);
  assert.deepEqual(plot([[0,100],[3200000,202]],[[0,99],[1200000,150],[4500000,250]],6000000),[3200000,4500000]);
  assert.deepEqual(plot([[0,100],[2000000,150],[2200000,155]],[[0,98],[1000000,150],[2050000,153],[2400000,200]],3500000),[1000000]);
});

test('the four weapon handling subtotals retain the fixed attachment, set and direct watch sources',async()=>{
  const {buildStrikerBaseline}=await import('../simulator/wiki-ui/presets-loadout.mjs');
  const build=buildStrikerBaseline(combat), fighter=api.resolveFighter(combat,build);
  for (const stat of ['spreadBonus','recoilBonus','switchSpeedBonus','reloadSpeed']) {
    const rows=fighter.contributions.filter(c=>c.stat===stat);
    assert.ok(rows.some(c=>c.source.includes('突袭者') && c.name==='武器控制力' && c.value===.15));
    assert.ok(rows.some(c=>c.source.startsWith('固定配件') && c.name==='武器控制力' && c.value===.1));
    if (stat!=='switchSpeedBonus') assert.ok(rows.some(c=>c.source.startsWith('手表') && Math.abs(c.value-.1)<1e-6));
    near(fighter.sums[stat],rows.reduce((total,c)=>total+c.value,0));
  }
});

test('disabling equipped prototype augments affects both burst and combat and preserves the equipped identity',async()=>{
  const b=buildFor(), cfg=b.weapons.primary.prototype;
  const echo=identify(db.augments,'Echo'), short={...scene,durationUs:1e6};
  const baseline=api.simulate(combat,b,short);
  cfg.augment={uid:echo,level:10};
  const enabled=api.simulate(combat,b,short);
  cfg.augment.enabled=false;
  const disabled=api.simulate(combat,b,short);
  assert.ok(enabled.static.burstDps>disabled.static.burstDps);
  assert.equal(disabled.static.burstDps,baseline.static.burstDps);
  assert.equal(disabled.totals.requested,baseline.totals.requested);
  const {restorePrototypeEditors,buildEquippedPrototype}=await import('../simulator/wiki-ui/prototype-state.mjs');
  const restored=restorePrototypeEditors(structuredClone(b));
  assert.deepEqual(buildEquippedPrototype(restored._prototype.weapons.primary).augment,{uid:echo,level:10,mode:'PvE',enabled:false});
});

test('shared schematic resolution is pure and card, editor steps, saved skips and combat agree',async()=>{
  const {resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const {buildEquippedPrototype,restorePrototypeEditors}=await import('../simulator/wiki-ui/prototype-state.mjs');
  const {summarizeSlotPrototype,formatProtoAttrValue}=await import('../simulator/wiki-ui/prototype-panel.mjs');
  const b=buildFor(), piece=b.gear.chest=prototypeItem(chestUid,{1:'WeaponDamageMultiplierHeadFlatBonus',2:'allskills_healing_mod_Bonus'});
  const uid=identify(db.layouts,'Jackpot');
  piece.prototype.layout={uid,mode:'PvE',targets:{'replace:0':'skip','replace:1':1}};
  const before=structuredClone(piece.prototype), fighter=api.resolveFighter(combat,b);
  const slots=resolvePrototypeSlots(db,chestUid,piece.prototype);
  assert.deepEqual(piece.prototype,before);
  const [first,second]=slots.steps;
  assert.equal(first.selected,'skip');assert.equal(second.selected,1);
  const selected=second.choices.find(c=>c.index===second.selected);
  assert.deepEqual(selected.before,slots.baseRows[1]);assert.deepEqual(selected.after,slots.rows[1]);
  const build=restorePrototypeEditors(structuredClone(b)), edit=build._prototype.gear.chest;
  assert.deepEqual(buildEquippedPrototype(edit).layout,before.layout);
  const summary=summarizeSlotPrototype(combat,db,{},edit);
  for (const row of slots.rows.filter(Boolean)) {
    assert.ok(fighter.contributions.some(c=>c.attribute===row.attribute && c.value===row.value));
    assert.ok(summary.chips.some(c=>c.name===api.prototypeText(db,row.attribute).text &&
      c.valueStr===formatProtoAttrValue(db,row.attribute,row.value) && c.schematicMark===row.schematicMark));
  }
  piece.prototype.layout.targets['replace:1']=999;
  assert.throws(()=>resolvePrototypeSlots(db,chestUid,piece.prototype),/target/);
  const repaired=resolvePrototypeSlots(db,chestUid,piece.prototype,{reselectInvalid:true});
  assert.equal(repaired.steps[0].selected,'skip');
  assert.ok(repaired.steps[1].choices.some(c=>c.index===repaired.steps[1].selected));
  assert.equal(piece.prototype.layout.targets['replace:1'],999);
});

test('Wiki attribute values match projected native endpoints, augment levels, and display units',async()=>{
  const {formatProtoAttrValue}=await import('../simulator/wiki-ui/prototype-panel.mjs');
  const view=await api.readPrototypeCatalog(catalog,await read(catalog.combat.prototypeView));
  const numeric=s=>Number(s.replace(/[,%s/]/g,''));
  for (const pool of Object.values(view.attributePools)) for (const [uid,row] of Object.entries(pool.rolls??{})) {
    for (const [i,value] of row.rollEndpoints.entries())
      assert.equal(numeric(formatProtoAttrValue(view,uid,value)),Number(row.displayEndpoints[i]),uid);
  }
  for (const aug of Object.values(view.augments)) for (const branch of Object.values(aug.branches))
    for (const p of branch.parameters) for (const [i,value] of p.levelValues.entries())
      assert.equal(numeric(formatProtoAttrValue(view,p.attribute,value)),Number(p.displayValues[i]),p.attribute);
  for (const [uid,attr] of Object.entries(view.attributes)) {
    const formatted=formatProtoAttrValue(view,uid,2);
    if (attr.bonus==='Percentage') assert.match(formatted,/%$/);
    else if (attr.unit==='Seconds') assert.match(formatted,/s$/);
    else if (attr.unit==='HPPerSecond') assert.match(formatted,/\/s$/);
    else if (attr.key==='SkillPowerFlatBonus') {
      assert.equal(formatted,'2.0');
      assert.equal(formatProtoAttrValue(view,uid,1),'1.0');
      assert.equal(formatProtoAttrValue(view,uid,1.5),'1.5');
    }
    else assert.equal(formatted,'2');
  }
});

test('full-stack burst counts each Echo expectation once and reuses core multi-mark transfers',async()=>{
  const {theoreticalBurstDps}=await import('../simulator/analysis.mjs');
  const b=buildFor(), echo=identify(db.augments,'Echo');
  b.weapons.primary.prototype.augment={uid:echo,level:10};
  const r=api.simulateCombat(combat,b,{...scene,durationUs:1});
  near(theoreticalBurstDps(r),r.static.burstDps);
  assert.ok(r.weapon.prototypeAugments.echoChance>0);
  const p={schema:1,build:catalog.build,kind:'panel',id:'marked',panel:r.weapon.panel,
    talents:[{uid:Object.keys(catalog.combat.talents).find(u=>api.describeTalent(combat,u).adapter==='negotiator'),mode:'max',marks:3}]};
  p.panel={...p.panel,criticalChance:.5};
  const neg=api.simulateCombat(combat,p,{...scene,target:{kind:'invincible',armorRatio:.5},durationUs:1});
  const transferred=neg.events.filter(e=>e.type==='damage.resolved' && e.damageSource==='negotiator').reduce((n,e)=>n+e.requested,0);
  assert.ok(transferred>0);
  near(theoreticalBurstDps(neg),(neg.expected[0].expected+transferred)*1e6/neg.clock.spacingUs);
});

test('real FAMAS and Ceska Prototype endpoints, rolls, base armor and cores reach combat and saved configurations',()=>{
  const b=buildFor(), gun=b.weapons.primary;
  b.gear.chest=prototypeItem(chestUid,{1:'WeaponCriticalHitDamageFlatBonus',2:'allskills_healing_mod_Bonus'});
  gun.quality='Prototype';
  const primary=api.prototypePrimaryStats(combat,db,gun.uid);
  const f=api.resolveFighter(combat,b);
  assert.equal(f.native.physicalNear,primary.physicalNear);
  assert.equal(f.native.physicalFar,primary.physicalFar);
  assert.equal(f.cores.red,1);
  for (const piece of [gun,b.gear.chest]) for(const [i,pick] of Object.entries(piece.prototype.attributes)) {
    const raw=api.prototypeAttributeRoll(db,piece.uid,+i,pick.attribute,pick.pool,pick.percentile);
    assert.ok(f.contributions.some(c=>c.attribute===pick.attribute && c.value===raw));
  }
  const armor=api.prototypePrimaryStats(combat,db,chestUid);
  assert.ok(f.contributions.some(c=>c.attribute===armor.attribute && c.value===armor.armor));
  const repair=b.gear.chest.prototype.attributes[2].attribute;
  assert.equal(db.attributes[repair].key,'allskills_healing_mod_Bonus');
  assert.equal(f.contributions.find(c=>c.attribute===repair).stat,null);
  near(f.panel.volley,primary.baseVolley*(1+f.sums.weaponDamage+f.sums.typeDamage));
  near(f.panel.farVolley,primary.physicalFar*(1+f.sums.weaponDamage+f.sums.typeDamage));
  const ordinary=buildFor();ordinary.id='ordinary';
  const model=catalog.weapons.find(w=>w.uid===gun.uid);
  ordinary.weapons.primary=loadout.defaultWeapon(catalog,model);
  ordinary.gear.chest=loadout.defaultGear(catalog,chestUid);
  const slots=loadout.weaponRollSlots(catalog,model);
  ordinary.weapons.primary.rolls.forEach((r,i)=>r.value=slots[i].find(a=>a.id===r.id).minimum??1.5);
  for (const roll of ordinary.gear.chest.rolls) roll.value=catalog.combat.rollRules[roll.rule].minimum;
  const config={build:catalog.build,schema:2,builds:[b,ordinary],scenario:scene};
  assert.deepEqual(api.readConfiguration(combat,api.writeConfiguration(combat,config)).builds,[b,ordinary]);
  const prototype=api.simulate(combat,b,scene), baseline=api.simulate(combat,ordinary,scene);
  assert.ok(prototype.average.effective>baseline.average.effective);
  const compare=api.compareCombat(combat,[b,ordinary],scene);
  assert.equal(compare.pairs.length,1);
  assert.throws(()=>api.resolveFighter(catalog,b),/Prototype catalog/);
  const bad=structuredClone(b);delete bad.weapons.primary.prototype.attributes[1];
  assert.throws(()=>api.resolveFighter(combat,bad),/slot/);
  const excluded=catalog.weapons.find(w=>w.kind==='exotic' && api.weaponSupport(catalog,w).reasons.length===0 && w.category!=='Pistol');
  bad.weapons.primary={...gun,uid:excluded.uid};
  assert.throws(()=>api.resolveFighter(combat,bad),/Prototype quality/);
});

test('schematic add, replace and replaceValues use declared targets and native mode values in DPS',()=>{
  const s={...scene,durationUs:1e6};
  const b=buildFor(), gun=b.weapons.primary, base=api.simulate(combat,b,s);
  const layout=(name,mode,targets)=>gun.prototype.layout={uid:identify(db.layouts,name),mode,targets};
  for(const mode of ['PvE','PvP']) {
    layout('Spitfire',mode);
    const extra=api.prototypeSchematicParameters(db,gun.prototype.layout.uid,mode).add[0].value;
    const added=api.simulate(combat,b,s);
    near(added.weapon.panel.rpm,base.weapon.panel.rpm*(1+extra));
    near(added.static.burstDps,added.shot.perShot*1e6/added.clock.spacingUs);
    assert.equal(added.average.effective>base.average.effective,extra>0);
    layout('Reliant',mode,{'replace:0':2,'replaceValues:0':0});
    const params=api.prototypeSchematicParameters(db,gun.prototype.layout.uid,mode);
    const replaced=api.simulate(combat,b,s);
    const pick=gun.prototype.attributes[0];
    near(replaced.weapon.sums.typeDamage,api.prototypeAttributeRoll(db,gun.uid,0,pick.attribute,pick.pool,mode==='PvE'?.8:0));
    near(replaced.weapon.panel.criticalDamage,base.weapon.panel.criticalDamage+params.replace[0].value);
    assert.equal(replaced.weapon.sums.criticalChance,undefined);
    assert.ok(replaced.static.burstDps<base.static.burstDps);
    gun.prototype.layout.targets['replaceValues:0']=2;
    assert.throws(()=>api.resolveFighter(combat,b),/Invalid schematic target replaceValues:0/);
  }
  layout('Reliant','PvE',{'replace:0':999});
  assert.throws(()=>api.resolveFighter(combat,b),/schematic target/);
});

test('skipping the first Jackpot replacement leaves the first legal slot available for the second',()=>{
  const b=buildFor();
  const piece=b.gear.chest=prototypeItem(chestUid,{1:'WeaponDamageMultiplierHeadFlatBonus',2:'allskills_healing_mod_Bonus'});
  const base=api.resolveFighter(combat,b);
  const uid=identify(db.layouts,'Jackpot'), params=api.prototypeSchematicParameters(db,uid);
  piece.prototype.layout={uid,targets:{'replace:0':'skip'}};
  const head=piece.prototype.attributes[1];

  const resolved=api.resolveFighter(combat,b);
  const run=api.simulateCombat(combat,b,{...scene,durationUs:1e6});
  for (const fighter of [resolved,run.weapon]) {
    assert.ok(!fighter.contributions.some(c=>c.attribute===head.attribute));
    assert.equal(fighter.sums.weaponDamage,base.sums.weaponDamage);
    assert.equal(fighter.panel.criticalDamage,base.panel.criticalDamage);
    near(fighter.sums.criticalChance,base.sums.criticalChance+params.replace[1].value);
    assert.equal(fighter.cores.red,1);
  }
});

test('skipping Knightfall calibration preserves the weapon roll and still grants its armor damage',()=>{
  const b=buildFor(), gun=b.weapons.primary, base=api.resolveFighter(combat,b);
  const uid=identify(db.layouts,'Knightfall'), params=api.prototypeSchematicParameters(db,uid);
  gun.prototype.layout={uid,targets:{'replaceValues:0':'skip'}};
  const skipped=api.resolveFighter(combat,b);
  assert.equal(skipped.sums.typeDamage,base.sums.typeDamage);
  near(skipped.sums.armorDamage,(base.sums.armorDamage??0)+params.add[0].value);
  gun.prototype.layout.targets={'replaceValues:0':2};
  const applied=api.resolveFighter(combat,b);
  assert.equal(applied.sums.typeDamage,base.sums.typeDamage);
  const pick=gun.prototype.attributes[2];
  near(applied.sums.criticalChance,api.prototypeAttributeRoll(db,gun.uid,2,pick.attribute,pick.pool,.8));
  assert.equal(applied.sums.armorDamage,skipped.sums.armorDamage);
});

test('laboratory reserves each slot once, permits both weapon cores for calibration and retains skips',async()=>{
  const {restorePrototypeEditors,buildEquippedPrototype}=await import('../simulator/wiki-ui/prototype-state.mjs');
  const {resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const b=buildFor(), gun=b.weapons.primary, chest=b.gear.chest=prototypeItem(chestUid);
  for (const [piece,name,cores] of [[gun,'Reliant',[0,1]],[chest,'Jackpot',[0]]]) {
    const opts=api.prototypeOptions(db,piece.uid);
    assert.deepEqual(opts.attributes.filter(s=>s.isCoreAttribute).map(s=>s.index),cores);
    assert.ok(opts.attributes.filter(s=>s.isCoreAttribute).every(s=>s.schematicReplaceable));
    piece.prototype.layout={uid:identify(db.layouts,name),targets:{}};
    const resolved=resolvePrototypeSlots(db,piece.uid,piece.prototype);
    for (const step of resolved.steps) {
      if (step.op==='replaceValues') {
        assert.deepEqual(step.choices.map(c=>c.index),cores);
        continue;
      }
      assert.ok(step.choices.every(c=>!cores.includes(c.index)));
      for (const index of cores) {
        piece.prototype.layout.targets={[step.key]:index};
        assert.throws(()=>api.resolveFighter(combat,b),/Invalid schematic target/);
      }
    }
    assert.equal(new Set(resolved.steps.map(s=>s.selected)).size,resolved.steps.length);
    piece.prototype.layout.targets={};
  }
  gun.prototype.layout.targets={'replace:0':'skip','replaceValues:0':'skip'};
  const editor=restorePrototypeEditors(structuredClone(b))._prototype.weapons.primary;
  assert.deepEqual(editor.layoutTargets,gun.prototype.layout.targets);
  assert.ok(resolvePrototypeSlots(db,gun.uid,buildEquippedPrototype(editor)).steps.every(s=>s.selected==='skip'));
});

test('a named weapon keeps the named minor, calibrates its cores and receives the independent addition',async()=>{
  const {resolvePrototype,resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const b=buildFor('拖把'), gun=b.weapons.primary, uid=identify(db.layouts,'Knightfall');
  const options=api.prototypeOptions(db,gun.uid);
  assert.ok(options.layouts.includes(uid));
  assert.equal(options.attributes.find(s=>s.isNamedAttribute).schematicReplaceable,false);
  gun.prototype.layout={uid};
  const result=resolvePrototypeSlots(db,gun.uid,gun.prototype);
  assert.deepEqual(result.steps[0].choices.map(c=>c.index),[0,1]);
  assert.equal(result.steps[0].selected,0);
  assert.deepEqual(result.rows[2],result.baseRows[2]);
  assert.equal(result.rows.at(-1).schematicMark,'add');
  const equipped=resolvePrototype(combat,gun,'Shotgun'), addition=api.prototypeSchematicParameters(db,uid).add[0];
  assert.ok(equipped.contributions.some(c=>c.attribute===addition.attribute && c.value===addition.value));
});

test('all six core schematics replace the color, the contribution and the displayed chip in both modes',async()=>{
  const {summarizeSlotPrototype}=await import('../simulator/wiki-ui/prototype-panel.mjs');
  const {restorePrototypeEditors}=await import('../simulator/wiki-ui/prototype-state.mjs');
  const {resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const maskUid='346395BC5DE1057F000AB842BA100169';
  for (const [type,slot,uid] of [['Brand','chest',chestUid],['Gear','mask',maskUid]]) {
    for (const [name,core,pve,pvp] of [['Armor','blue',255001,170000],['Skill Tier','yellow',1.5,1],['Weapon Damage','red',.225,.15]]) {
      for (const mode of ['PvE','PvP']) {
        const b=buildFor(), piece=b.gear[slot]=prototypeItem(uid);
        const layout=identify(db.layouts,type+' Core: '+name);
        piece.prototype.layout={uid:layout,mode,targets:{'replace:0':0}};
        const resolved=resolvePrototypeSlots(db,uid,piece.prototype);
        assert.deepEqual(resolved.steps[0].choices.map(c=>c.index),[0]);
        const value=mode==='PvE'?pve:pvp;
        const fighter=api.resolveFighter(combat,b);
        assert.deepEqual(fighter.cores,{red:0,yellow:0,blue:0,[core]:1});
        assert.equal(fighter.contributions.find(c=>c.core===core).value,value);
        if (core==='yellow') assert.equal(fighter.sums.skillTier,value);
        near(fighter.sums.weaponDamage??0,core==='red'?value:0);
        const edit=restorePrototypeEditors(structuredClone(b))._prototype.gear[slot];
        const chip=summarizeSlotPrototype(combat,db,{},edit).chips[0];
        assert.equal(chip.isCore,true);
        assert.equal(chip.colorKey,core);
        assert.equal(chip.schematicMark,'replace');
        piece.prototype.layout.targets['replace:0']=1;
        assert.throws(()=>api.resolveFighter(combat,b),/Invalid schematic target/);
      }
    }
  }
});

test('a calibrated yellow core cannot be rolled, and Capacitor consumes its fractional tier',async()=>{
  const {resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const b=buildFor(), piece=b.gear.chest=prototypeItem(chestUid);
  const options=api.prototypeOptions(db,chestUid,{recalibration:true});
  const yellow=options.attributes[0].choices.find(c=>c.attribute===combat.combat.rollRules.core_skill_tier.uid);
  piece.prototype.attributes[0]={...yellow,percentile:1};
  piece.prototype.layout={uid:identify(db.layouts,'Apogee')};
  const result=resolvePrototypeSlots(db,chestUid,piece.prototype);
  assert.deepEqual(result.steps.map(s=>s.selected),[1,2,'skip']);
  assert.equal(result.rows[0].value,1.5);
  piece.prototype.layout={uid:identify(db.layouts,'Brand Core: Skill Tier')};
  b.weapons.primary=loadout.defaultWeapon(combat,catalog.weapons.find(w=>w.name==='电容突击'));
  const run=()=>api.simulateCombat(combat,b,{...scene,distanceM:0,durationUs:1});
  const a=run();
  piece.prototype.layout.mode='PvP';
  const normal=run();
  const cap=a.weapon.controls.find(t=>t.def.adapter==='capacitor').def.params[4];
  const base=1+(a.weapon.sums.typeDamage??0)+(a.weapon.sums.weaponDamage??0);
  const unbuffed=a.weapon.panel.volley/a.weapon.panel.pellets/base;
  const shot=tiers=>Math.floor(Math.fround(unbuffed*(base+tiers*cap)));
  near(a.shot.perShot/normal.shot.perShot,shot(1.5)/shot(1));
});

test('calibration uses the selected native interval regardless of the previous roll, including explicit and default PvP zeros',async()=>{
  const {resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const {encodeNativeLoadout,readNativeLoadout}=await import('../simulator/wiki-ui/loadout-transfer.mjs');
  const {restorePrototypeEditors,applyPrototypeEditors}=await import('../simulator/wiki-ui/prototype-state.mjs');
  const b=buildFor(), piece=b.gear.chest=prototypeItem(chestUid,{1:'WeaponCriticalHitDamageFlatBonus'});
  for (const pick of Object.values(piece.prototype.attributes)) pick.percentile=.25;
  const resolve=()=>resolvePrototypeSlots(db,chestUid,piece.prototype);
  for (const [name,mode,fraction] of [['Mechanism','PvE',1],['Apogee','PvE',.8],['Apogee','PvP',0],['Safeguard','PvP',0]]) {
    piece.prototype.layout={uid:identify(db.layouts,name),mode,targets:{'replaceValues:0':1}};
    const result=resolve(), pick=piece.prototype.attributes[1];
    assert.equal(result.rows[1].value,api.prototypeAttributeRoll(db,chestUid,1,pick.attribute,pick.pool,fraction));
    assert.equal(result.steps[0].param.source,name==='Safeguard'?'schema-default':'native');
    assert.equal(pick.percentile,.25);
  }
  const validate=edit=>api.resolveFighter(combat,applyPrototypeEditors(structuredClone(edit),edit._prototype));
  const doc=encodeNativeLoadout(restorePrototypeEditors(structuredClone(b)));
  assert.deepEqual(encodeNativeLoadout(readNativeLoadout(doc,validate,combat).build),doc);
  const layout=doc.gear.chest.prototype.layout;
  layout.uid=identify(db.layouts,'Mechanism');
  layout.targets['replaceValues:1']=1;
  assert.throws(()=>readNativeLoadout(doc,validate,combat),/槽位/);
  assert.throws(()=>encodeNativeLoadout(doc),/槽位/);
  assert.throws(()=>api.resolveFighter(combat,doc),/Invalid schematic target/);
  layout.targets['replaceValues:1']='skip';
  layout.mode='default';
  assert.throws(()=>readNativeLoadout(doc,validate,combat),/示意图/);
  layout.mode='PvE';
  doc.weapons.secondary={...structuredClone(doc.weapons.primary),holstered:true};
  doc.weapons.secondary.prototype.layout={uid:identify(db.layouts,'Reliant'),targets:{'replace:0':0}};
  assert.throws(()=>readNativeLoadout(doc,validate,combat),/Invalid schematic target/);
});

test('every schematic resolves in both modes in the full catalog and its compact loadout view',async()=>{
  const {resolvePrototypeSlots}=await import('../simulator/prototype-equipment.mjs');
  const view=await api.readPrototypeCatalog(catalog,await read(catalog.combat.prototypeView));
  const covered=new Set();
  for (const uid of Object.keys(db.items)) {
    const options=api.prototypeOptions(db,uid);
    const missing=options.layouts.filter(k=>!covered.has(k));
    if (!missing.length) continue;
    const {prototype}=prototypeItem(uid);
    for (const id of missing) for (const mode of ['PvE','PvP']) {
      prototype.layout={uid:id,mode};
      const full=resolvePrototypeSlots(db,uid,prototype);
      const compact=resolvePrototypeSlots(view,uid,prototype);
      assert.deepEqual(compact.rows,full.rows);
      assert.deepEqual(compact.steps,full.steps);
      const occupied=new Set();
      for (const step of full.steps) {
        for (const {index,before} of step.choices) {
          assert.ok(!occupied.has(index) && !before.named);
          if (step.op==='replace') assert.equal(!!before.core,step.param.coreOnly);
          else {
            const {attribute,pool}=prototype.attributes[index];
            assert.ok(api.prototypeAttributeRange(db,uid,index,attribute,pool).requiresInstance);
          }
        }
        if (step.selected!=='skip') occupied.add(step.selected);
      }
      covered.add(id);
    }
  }
  assert.equal(covered.size,177);
});

test('skipping the Glass Cannon talent preserves the ordinary grant and its combat DPS',()=>{
  const b=buildFor(), piece=b.gear.chest=prototypeItem(chestUid);
  const uid=identify(db.layouts,'Talent: Glass Cannon');
  const talent=api.prototypeOptions(db,chestUid).ordinaryTalents[0].choices.find(t=>api.describeTalent(combat,t).adapter==='obliterate');
  piece.prototype.ordinaryTalent=talent;
  const short={...scene,durationUs:1e6}, ordinary=api.simulateCombat(combat,b,short);
  piece.prototype.layout={uid,skipTalent:true};
  const skipped=api.simulateCombat(combat,b,short);
  assert.deepEqual(skipped.weapon.controls.map(r=>r.def.uid),[talent]);
  assert.equal(skipped.average.effective,ordinary.average.effective);
  piece.prototype.layout.skipTalent=false;
  const applied=api.simulateCombat(combat,b,short);
  assert.deepEqual(applied.weapon.controls.map(r=>r.def.uid),[db.layouts[uid].replaceTalent]);
  assert.ok(applied.average.effective>skipped.average.effective);
});

test('configuration round-trips explicit skips and rejects unknown operations, illegal slots and non-boolean talent flags',()=>{
  const b=buildFor(), piece=b.gear.chest=prototypeItem(chestUid);
  const layout=piece.prototype.layout={uid:identify(db.layouts,'Jackpot'),targets:{'replace:0':'skip'},skipTalent:true};
  const config={schema:2,build:catalog.build,builds:[b],scenario:scene};
  assert.deepEqual(api.readConfiguration(combat,api.writeConfiguration(combat,config)).builds,[b]);
  for (const key of ['replace:99','replaceValues:0']) {
    layout.targets={[key]:'skip'};
    assert.throws(()=>api.readConfiguration(combat,config),/Unknown schematic target/);
  }
  layout.targets={'replace:0':'skip','replace:1':999};
  assert.throws(()=>api.resolveFighter(combat,b),/Invalid schematic target replace:1/);
  delete layout.targets;
  for (const invalid of [null,'false',1]) {
    layout.skipTalent=invalid;
    assert.throws(()=>api.readConfiguration(combat,config),/skipTalent/);
  }
});

test('a Glass Cannon schematic replaces only the ordinary grant and Echo copies the amplified hit exactly once',()=>{
  const b=buildFor(), piece=b.gear.chest=prototypeItem(chestUid);
  const glass=identify(db.layouts,'Talent: Glass Cannon'),uid=db.layouts[glass].replaceTalent;
  piece.prototype.ordinaryTalent=api.prototypeOptions(db,chestUid).ordinaryTalents[0].choices
    .find(t=>api.describeTalent(combat,t).adapter==='obliterate');
  const short={...scene,durationUs:1e5,hitChance:.7};
  const ordinary=api.simulate(combat,b,short);
  for(const mode of ['PvE','PvP']) {
    piece.prototype.layout={uid:glass,mode};
    delete piece.prototype.augment;
    const baseline=api.simulate(combat,b,short);
    assert.deepEqual(baseline.weapon.controls.map(r=>r.def.uid),[uid]);
    assert.ok(baseline.static.burstDps>ordinary.static.burstDps);
    const echo=identify(db.augments,'Echo');
    piece.prototype.augment={uid:echo,level:10,efficiency:.25};
    const chance=api.prototypeAugmentPreview(db,echo,10,{efficiency:.25}).parameters[0].panelValue;
    const run=api.simulate(combat,b,short), sources=api.analyze(run).sources;
    assert.deepEqual(run.weapon.controls,baseline.weapon.controls);
    assert.equal(run.weapon.prototypeAugments.echoChance,chance);
    near(sources.weapon.requested,baseline.totals.requested);
    near(sources.echo.requested,sources.weapon.requested*chance);
    near(run.static.burstDps,baseline.static.burstDps*(1+chance));
    near(run.average.theoretical,baseline.average.theoretical*(1+chance));
    assert.equal(api.readEventExport(api.exportEvents(run)).totals.requested,run.totals.requested);
  }
  const echo=piece.prototype.augment.uid;
  b.weapons.primary.prototype.augment={uid:echo,level:1};
  const sum=api.prototypeAugmentPreview(db,echo,1,{efficiency:0}).parameters[0].panelValue+
    api.prototypeAugmentPreview(db,echo,10,{efficiency:.25}).parameters[0].panelValue;
  assert.equal(api.resolveFighter(combat,b).prototypeAugments.echoChance,sum);
  const sampled=api.simulate(combat,b,{...scene,hitChance:1,policies:{random:'sampled'}});
  const parents=new Map(sampled.events.map(e=>[e.id,e]));
  const packets=sampled.events.filter(e=>e.type==='damage.derived' && e.damageSource==='echo');
  assert.ok(packets.length>0 && packets.length<sampled.stats.hits);
  for (const e of sampled.events.filter(e=>e.type==='damage.request' && e.damageSource==='echo')) {
    const weapon=parents.get(parents.get(e.parentId).parentId);
    assert.equal(weapon.damageSource,'weapon');assert.equal(e.amount,weapon.requested);
  }
});

test('Paradox settles at most one return per volley on misses and keeps the physical magazine in both policies',()=>{
  const b=buildFor('ACS-12'),gun=b.weapons.primary,uid=identify(db.augments,'Paradox');
  gun.prototype.ordinaryTalent=api.prototypeOptions(db,gun.uid).ordinaryTalents[0].choices
    .find(t=>api.describeTalent(combat,t).adapter==='strained');
  const s={...scene,hitChance:0,policies:{random:'expected',pellets:'per-volley'}};
  const before=api.simulate(combat,b,s);
  gun.prototype.augment={uid,level:10};
  assert.equal(before.weapon.panel.pellets,8);
  for (const random of ['expected','sampled']) {
    const run=api.simulate(combat,b,{...s,policies:{...s.policies,random}});
    const {paradoxChance,paradoxRefill}=run.weapon.prototypeAugments;
    assert.equal(run.weapon.panel.magazine,before.weapon.panel.magazine);
    assert.equal(paradoxRefill,2);
    assert.equal(run.stats.hits,0);
    assert.ok(run.stats.reloadsStarted<before.stats.reloadsStarted);
    assert.ok(run.stats.shots>before.stats.shots && run.stats.shots<=Math.ceil(60*run.weapon.panel.rpm/60));
    const refunds=run.events.filter(e=>e.type==='ammo.change' && e.reason==='paradox');
    assert.ok(refunds.length>0 && refunds.every(e=>e.delta<=paradoxRefill && e.after<=run.weapon.panel.magazine));
    assert.equal(new Set(refunds.map(e=>e.parentId)).size,refunds.length);
    assert.ok(Math.abs(run.paradox.probability-(1-(1-2*paradoxChance)**8)/2)<1e-12);
    assert.ok(refunds.every(e=>e.requested===2));
    assert.ok(run.events.filter(e=>e.type==='weapon.fire').every(e=>e.ammoBefore>0 && e.magazineCapacity===run.weapon.panel.magazine));
    assert.equal(run.static.theoreticalSustainedDps,null);
  }
});

test('Measured, Optimist and Boiling use pre-shot ammo; the fixed-condition sustained metric weights both damage and time',()=>{
  const b=buildFor(),gun=b.weapons.primary;
  const choices=api.prototypeOptions(db,gun.uid).ordinaryTalents[0].choices;
  gun.prototype.augment={uid:identify(db.augments,'Paradox'),level:10};
  const baseScene={...scene,hitChance:1,headGivenHit:0,durationUs:60e6,policies:{random:'expected'}};
  for (const adapter of ['measured','optimist','boiling']){
    const uid=choices.find(t=>api.describeTalent(combat,t).adapter===adapter);
    assert.ok(uid,adapter);gun.prototype.ordinaryTalent=uid;
    const run=api.simulate(combat,b,baseScene);
    const {initial:capacity,probability}=run.paradox;
    const fires=run.events.filter(e=>e.type==='weapon.fire'),readings=new Map();
    for(let i=0;i<fires.length;i++){
      const e=fires[i];
      assert.equal(e.cycleShot,e.magazine===fires[i-1]?.magazine?fires[i-1].cycleShot+1:1);
      assert.equal(e.shotIndex,i);
      readings.set(e.ammoBefore,{rpm:e.rpm,damage:run.expected[i].expected});
    }
    assert.equal(readings.size,capacity);
    const lowest=readings.get(1),highest=readings.get(capacity);
    if(adapter==='measured')assert.ok(lowest.rpm<highest.rpm && lowest.damage>highest.damage);
    else assert.ok(lowest.rpm===highest.rpm && lowest.damage>highest.damage);
    let cyclesDamage=0,cyclesTime=0,previous=0;
    for(let j=1;j<=capacity;j++){
      const count=(1+probability*previous)/(1-probability);
      const {rpm,damage}=readings.get(j);
      cyclesDamage+=count*damage;cyclesTime+=count*Math.round(60e6/rpm);previous=count;
    }
    cyclesTime+=run.clock.delayUs+run.clock.reloadUs+Math.round(60e6/lowest.rpm)-Math.round(60e6/highest.rpm);
    near(run.static.theoreticalSustainedDps,cyclesDamage/cyclesTime*1e6);
    assert.equal(run.static.basis,'finite-magazine-occupation');
  }
});

test('one Echo panel aggregates equipped augments and applies a schematic efficiency write',()=>{
  const b=buildFor(),echo=identify(db.augments,'Echo');
  b.weapons.primary.prototype.augment={uid:echo,level:1};
  b.weapons.secondary=prototypeItem(catalog.weapons.find(w=>w.name==='GR9').uid);
  b.weapons.secondary.prototype.augment={uid:echo,level:4};
  const chest=b.gear.chest=prototypeItem(chestUid);
  chest.prototype.layout={uid:identify(db.layouts,'Optimizer')};
  chest.prototype.augment={uid:echo,level:10};
  const efficiency=api.prototypeSchematicParameters(db,chest.prototype.layout.uid).add
    .find(r=>db.attributes[r.attribute].key==='Augment_Efficiency_Final').value;
  const chance=[1,4,10].reduce((n,level)=>n+api.prototypeAugmentPreview(db,echo,level,{efficiency}).parameters[0].panelValue,0);
  for(const slot of ['primary','secondary']) assert.equal(api.resolveFighter(combat,b,slot).prototypeAugments.echoChance,chance);
  b.modifiers=[{stat:'augmentEfficiency',scope:'weapon',op:'add',source:'补正 · 强化效率 (%)',value:.2}];
  const corrected=api.resolveFighter(combat,b,'primary');
  near(corrected.sums.augmentEfficiency,efficiency+.2);
  near(corrected.contributions.filter(row=>row.stat==='augmentEfficiency').reduce((sum,row)=>sum+row.value,0),efficiency+.2);
  const expected=[1,4,10].reduce((n,level)=>n+api.prototypeAugmentPreview(db,echo,level,{efficiency:efficiency+.2}).parameters[0].panelValue,0);
  near(corrected.prototypeAugments.echoChance,expected);
});

test('a grenade-only backpack contributes its gear stats without adding a weapon damage event',()=>{
  const b=buildFor();
  const uid=Object.keys(catalog.combat.items).find(uid=>catalog.combat.items[uid].name==='节日快递');
  const holiday=Object.keys(catalog.combat.talents).find(u=>catalog.combat.talents[u].native==='talent_gear_back_firecrackers');
  const mixed=Object.keys(catalog.combat.talents).find(u=>catalog.combat.talents[u].native==='warlock_talent_healing_allies_buffs_them');
  assert.equal(api.describeTalent(combat,holiday).outsideWeaponDps,true);
  assert.equal(api.describeTalent(combat,mixed).outsideWeaponDps,false);
  b.gear.backpack=loadout.defaultGear(combat,uid);
  const fighter=api.resolveFighter(combat,b);
  assert.equal(fighter.controls.find(c=>c.def.uid===holiday).control.mode,'off');
  const short={...scene,durationUs:1e6};
  const implicit=api.simulate(combat,b,short);
  const disabled=api.simulate(combat,{...b,talents:[{uid:holiday,mode:'off'}]},short);
  assert.deepEqual(implicit.totals,disabled.totals);
  assert.ok(implicit.totals.effective>0);
});

test('a schematic weapon talent keeps its stacks on its own weapon, and crafted variants retain their item UID',()=>{
  const b=buildFor(),layout=identify(db.layouts,'Talent: Strained'),talent=db.layouts[layout].replaceTalent;
  b.weapons.primary.prototype.layout={uid:layout};
  b.weapons.secondary=prototypeItem(catalog.weapons.find(w=>w.name==='GR9').uid);
  b.weapons.secondary.prototype.ordinaryTalent=talent;
  const run=api.simulate(combat,b,{...scene,durationUs:3e6,actions:[{type:'swap',slot:'secondary',timeUs:1.5e6}]});
  assert.deepEqual(run.effects.map(r=>r.id),['primary/'+talent,'secondary/'+talent]);
  const crafted=Object.keys(db.items).find(u=>{
    const item=db.items[u];
    return item.layoutType==='Weapon' && item.modelUid!==u && item.layoutSubType!=='Pistol' &&
      api.weaponSupport(catalog,catalog.weapons.find(w=>w.uid===item.modelUid)).reasons.length===0;
  });
  b.weapons={primary:prototypeItem(crafted)};
  const shot=api.simulate(combat,b,{...scene,durationUs:1e5}).events.find(e=>e.type==='weapon.fire');
  assert.equal(shot.weaponUid,crafted);
  assert.equal(shot.weaponDefinitionUid,catalog.weapons.find(w=>w.uid===db.items[crafted].modelUid).weaponUid);
});

test('all six improvised armor pieces support ordinary and prototype rolls and never grant a brand bonus',()=>{
  const entries=Object.entries(combat.combat.items).filter(([,item])=>item.unbranded==='临时制作');
  assert.deepEqual(entries.map(([,it])=>it.slot).sort(),['backpack','chest','gloves','holster','kneepads','mask']);
  const b=buildFor();
  const mod=loadout.gearModOptions(combat).find(r=>r.name==='暴击伤害');
  for(const [uid,item] of entries) {
    const piece=loadout.defaultGear(combat,uid);
    assert.equal(piece.rolls.length,3);
    assert.deepEqual(loadout.gearRollSlots(combat,item)[0],['core_weapon_damage','core_armor','core_skill_tier']);
    assert.equal(item.mods,1);
    b.gear[item.slot]={...piece,mods:[{id:mod.id,value:mod.maximum}]};
  }
  for(const prototype of [false,true]) {
    if(prototype) for(const [uid,item] of entries) Object.assign(b.gear[item.slot],prototypeItem(uid));
    assert.deepEqual(loadout.activeGearSetEffects(combat,b),[]);
    const f=api.resolveFighter(combat,b);
    assert.equal(f.contributions.filter(c=>c.source.includes('插件')).length,6);
  }
});

test('Crafted gear and skipped named slots preserve mods, legal targets and fixed talent grants',()=>{
  const b=buildFor();
  const maskUid=Object.keys(db.items).find(u=>db.items[u].name.en==='Improvised Mask');
  const mod=loadout.gearModOptions(combat).find(r=>r.name==='暴击伤害');
  b.gear.mask={...prototypeItem(maskUid),mods:[{id:mod.id,value:mod.maximum}]};
  const namedUid=Object.keys(db.items).find(u=>db.items[u].name.zh?.includes('木匠'));
  b.gear.chest=prototypeItem(namedUid);
  const options=api.prototypeOptions(db,namedUid);
  const fixed=options.ordinaryTalents[0].preset;
  b.talents=[{uid:fixed,mode:'off'}];
  assert.deepEqual(Object.keys(b.gear.chest.prototype.attributes),['0','1','3']);
  const f=api.resolveFighter(combat,b);
  assert.ok(f.contributions.some(c=>c.source.includes('插件') && c.stat==='criticalDamage'));
  assert.equal(f.controls[0].def.uid,fixed);
  b.gear.chest.prototype.layout={uid:identify(db.layouts,'Jackpot'),targets:{'replace:0':2}};
  assert.throws(()=>api.resolveFighter(combat,b),/schematic target/);
  b.gear.chest.prototype.layout={uid:identify(db.layouts,'Talent: Glass Cannon')};
  assert.throws(()=>api.resolveFighter(combat,b),/Schematic/);
});

test('hit-weighted results use the combat ammo trajectory with Paradox, Whiplash and Echo',()=>{
  const b=buildFor('GR9');
  b.weapons.primary.prototype.augment={uid:identify(db.augments,'Paradox'),level:10};
  b.gear.chest=prototypeItem(chestUid);
  b.gear.chest.prototype.augment={uid:identify(db.augments,'Echo'),level:10};
  b.extraMechanisms={whiplash:true};
  const direct=api.simulate(combat,b,scene);
  const target={kind:'mixture',denominator:'successful-hits',members:[{target:scene.target,weight:1}]};
  const mix=api.simulate(combat,b,{...scene,target});
  near(mix.mix.perShot,direct.shot.perShot);
  assert.deepEqual(mix.expected.map(e=>e.timeUs),direct.expected.map(e=>e.timeUs));
  near(mix.average.theoretical,direct.average.effective);
});

test('Worker attaches Prototype bytes atomically, orders pending loads, and still accepts the two-catalog load',async()=>{
  const base=await read('data/damage-simulator/projection.json'), combatBytes=await read('data/damage-simulator/combat.json');
  const view=await read(catalog.combat.prototypeView);
  const b=buildFor();b.weapons.primary.prototype.augment={uid:identify(db.augments,'Echo'),level:10};
  const s={...scene,durationUs:1e5},messages=[];
  const old=globalThis.self;
  try {
    globalThis.self={postMessage:m=>messages.push(m)};
    await import('../simulator/worker.mjs');
    const send=(action,fields)=>self.onmessage({data:{id:action,action,...fields}});
    const sim=()=>send('simulate',{builds:[b],scenario:s});
    for(const prototypes of [view.toString('utf8'),Uint8Array.from(view),Uint8Array.from(view).buffer]) {
      await Promise.all([send('load',{base,combat:combatBytes,prototypes}),sim()]);
      assert.equal(messages.at(-2).ok,true);
      assert.deepEqual(messages.at(-1).result,api.compareCombat(combat,[b],s));
    }
    await send('load',{base,combat:combatBytes,prototypes:'{}'});
    assert.match(messages.at(-1).error,/checksum/);
    await sim();assert.equal(messages.at(-1).ok,true);
    await send('load',{base,combat:combatBytes});
    await sim();assert.match(messages.at(-1).error,/Prototype catalog/);
  } finally {
    if(old===undefined) delete globalThis.self;else globalThis.self=old;
  }
});

test('a combat revision binds the exact prototype bytes', async () => {
  await assert.rejects(api.readPrototypeCatalog(catalog,Buffer.concat([bytes,Buffer.from('\n')])),/checksum/);
});

test('native slot, schematic type, expertise and ownership are independent constraints', () => {
  const augments = Object.keys(db.augments).sort();
  for (const [uid,item] of Object.entries(db.items)) {
    const o = api.prototypeOptions(db,uid);
    assert.deepEqual(o.augment.choices.toSorted(),augments);
    assert.ok(o.ordinaryTalents.every(s => !s.choices.some(id => db.augments[id])));
    assert.ok(o.layouts.every(id => ['Any',item.layoutType].includes(db.layouts[id].type)));
  }
  const [uid] = Object.entries(db.items).find(([,v]) => v.layoutType==='BrandSet');
  const [jackpot] = Object.entries(db.layouts).find(([,v]) => v.name.en==='Jackpot');
  assert.deepEqual(api.prototypeOptions(db,uid,{expertise:10,unlockedLayouts:[jackpot]}).layouts,[jackpot]);
  assert.deepEqual(api.prototypeOptions(db,uid,{expertise:9,unlockedLayouts:[jackpot]}).layouts,[]);
  assert.deepEqual(api.prototypeOptions(db,uid,{expertise:30,unlockedLayouts:[]}).layouts,[]);
  assert.throws(() => api.prototypeOptions(db,Object.keys(db.excluded)[0]));
});

test('random rolls require an instance percentile, fixed rolls use the native preset', () => {
  let random = 0, fixed = 0, outsidePool = 0;
  for (const [uid] of Object.entries(db.items)) {
    for (const s of api.prototypeOptions(db,uid).attributes) {
      if (!s.choices.length) {
        assert.equal(s.status,'skipped-unmatched-preset');
        assert.equal(s.instanceIndex,null);
        assert.equal(s.issue,null);
        outsidePool++;
        continue;
      }
      const {attribute,pool} = s.choices[0];
      const args = [db,uid,s.index,attribute,pool];
      if (s.presetPercentage>=0) {
        assert.ok(Number.isFinite(api.prototypeAttributeRoll(...args)));
        assert.throws(() => api.prototypeAttributeRoll(...args,0.5));
        fixed++;
      } else {
        assert.ok(Number.isFinite(api.prototypeAttributeRoll(...args,0.5)));
        assert.throws(() => api.prototypeAttributeRoll(...args));
        random++;
      }
      assert.throws(() => api.prototypeAttributeRoll(db,uid,s.index,attribute,'invalid',0.5));
    }
  }
  assert.ok(random && fixed);
  assert.equal(outsidePool,5);
});

test('the laboratory protects named slots and permits the same UID in its own slot', () => {
  const [jackpot,layout] = Object.entries(db.layouts).find(([,v]) => v.name.en==='Jackpot');
  const [gear] = Object.entries(db.items).find(([id,v]) => v.layoutType==='BrandSet' &&
    api.prototypeOptions(db,id).attributes.filter(s => !s.isNamedAttribute && !s.isCoreAttribute).length>=2);
  const slots = api.prototypeOptions(db,gear).attributes;
  const current = slots.map(s => s.preset ?? s.choices[0].attribute);
  const target = slots.find(s => !s.isNamedAttribute && !s.isCoreAttribute).index;
  current[target] = layout.replace[0].attribute;
  const targets = api.prototypeLayoutTargets(db,gear,jackpot,current);
  assert.deepEqual(targets.replace[0],current.flatMap((id,i) =>
    id===layout.replace[0].attribute && !slots[i].isNamedAttribute ? [i] : []));
  const [weapon] = Object.entries(db.items).find(([id,v]) => v.layoutType==='Weapon' &&
    api.prototypeOptions(db,id).ordinaryTalents.some(s => s.isNamedTalent));
  assert.ok(api.prototypeOptions(db,weapon).layouts.every(id => !db.layouts[id].replaceTalent));
});

test('augment levels, mode overrides and panel efficiency have separate values', () => {
  const [uid] = Object.entries(db.augments).find(([,v]) => v.name.en==='Paradox');
  assert.equal(api.prototypeAugmentParameters(db,uid,1)[0].display,'1.5');
  const p = api.prototypeAugmentParameters(db,uid,10,'default',0.25)[0];
  assert.equal(p.display,'6');
  assert.equal(p.panelValue,Math.fround(p.raw*1.25));
  assert.equal(api.prototypeAugmentParameters(db,uid,10)[0].panelValue,null);
  assert.equal(api.prototypeAugmentParameters(db,uid,10,'Augments_DZBlackoutHardcore')[0].display,'1');
  assert.throws(() => api.prototypeAugmentParameters(db,uid,10,'PvP'));
  assert.throws(() => api.prototypeAugmentParameters(db,uid,0));
});

test('ordinary and Prototype editors follow the display increments, including half and ceiling', async () => {
  const {inputValue,rollLimits,percent}=await import('../simulator/numeric.mjs');
  const {prototypeRollValues,formatEquipmentAttribute}=await import('../simulator/wiki-ui/ui-helpers.mjs');
  const view=await api.readPrototypeCatalog(catalog,await read(catalog.combat.prototypeView));
  assert.equal(percent(.29),29);
  assert.equal(percent(28.35,-2),.2835);
  assert.equal(inputValue(1.15,{step:.1}),1.2);
  assert.equal(inputValue(1.125,{step:.25}),1.25);
  const seen=new Set(),steps=new Set();
  const rows=[...Object.values(catalog.combat.rollRules),...loadout.gearModOptions(catalog),
    ...catalog.weapons.flatMap(w=>loadout.weaponRollSlots(catalog,w).flat())];
  for(const row of rows){
    const uid=row.uid??row.id,limits=rollLimits(row,view);
    const key=JSON.stringify([uid,limits]);
    if(seen.has(key))continue;
    seen.add(key);
    const {min,max,step,fixed}=limits;
    assert.equal(inputValue(min-1,limits),min);
    assert.equal(inputValue(max+1,limits),max);
    if(fixed){assert.equal(min,max);continue;}
    steps.add(step);
    if(!view.attributes[uid])continue;
    for(const n of [min,min+step,max-step,max].filter(x=>x<=max && x>=min)){
      const value=inputValue(n,limits);
      const display=formatEquipmentAttribute(view,uid,['%','percent'].includes(row.unit)?value/100:value);
      const suffix=['%','percent'].includes(row.unit)?'%':view.attributes[uid].unit==='HPPerSecond'?'/s':'';
      const digits=view.attributes[uid].key==='SkillPowerFlatBonus'?1:0;
      assert.equal(display,value.toLocaleString('zh-CN',{minimumFractionDigits:digits})+suffix,row.name);
    }
  }
  assert.deepEqual(steps,new Set([1,.5,.1]));
  const ranges=new Set();
  for(const uid of Object.keys(view.items)){
    const options=api.prototypeOptions(view,uid,{recalibration:true});
    for(const slot of options.attributes.filter(s=>s.status==='generated'))for(const {attribute,pool} of slot.choices){
      const args=[view,uid,slot.index,attribute,pool];
      const range=api.prototypeAttributeRange(...args,options.quality,{recalibration:true});
      const key=JSON.stringify([attribute,range.min,range.max]);
      if(!range.requiresInstance || ranges.has(key))continue;
      ranges.add(key);
      const {min,max,step,percentile,display}=prototypeRollValues(view,attribute,range);
      const ticks=Math.round(1/step);
      for(let i=Math.round(min*ticks);i<=Math.round(max*ticks);i++){
        const v=i/ticks;
        const raw=api.prototypeAttributeRoll(...args,percentile(v),options.quality,{recalibration:true});
        assert.equal(display(raw),v,view.attributes[attribute].key);
      }
    }
  }
  assert.ok(ranges.size>0);
});

test('manual headshot reduction keeps the actual Prototype rifle core after interpolation',async()=>{
  const b=buildFor('经典 M44 卡宾枪');
  const primary=b.weapons.primary;
  const slot=api.prototypeOptions(db,primary.uid).attributes.find(s=>s.isCoreAttribute &&
    db.attributes[primary.prototype.attributes[s.index]?.attribute]?.key==='WeaponDamageMultiplierHeadDefaultFlatBonus');
  const pick=primary.prototype.attributes[slot.index];
  pick.percentile=.3125;
  const head=api.prototypeAttributeRoll(db,primary.uid,slot.index,pick.attribute,pick.pool,pick.percentile);
  b.modifiers=[{stat:'headFlat',scope:'weapon',op:'add',source:'补正 · 爆头伤害 (%)',value:-5}];
  const w=loadout.resolveFighter(combat,b);
  near(w.panel.headshotDamage,head);
  near((await import('../simulator/battle.mjs')).currentPanel(w,{headFlat:.5}).headshotDamage,head);
  assert.equal(pick.percentile,.3125);
});

test('Wiki and browser use the same source-bound text and loadout data', async () => {
  const viewBytes = await read(catalog.combat.prototypeView);
  const view = await api.readPrototypeCatalog(catalog,viewBytes);
  assert.ok(viewBytes.length < bytes.length / 3);
  for (const key of ['acquisition','graphs','discovery','inputs','presetParameterSources']) assert.equal(view[key],undefined);
  const names = Object.values(view.items).filter(v => !v.name.zh);
  for (const v of names) {
    const shown = api.prototypeText(view,v.name);
    if (shown.status === 'machine') assert.ok(shown.text.startsWith('[机器翻译]'));
    assert.equal(api.prototypeText(view,v.name,'en').text,v.name.en);
    assert.deepEqual(api.prototypeText(view,v.name),api.prototypeText(db,v.name));
    assert.equal(api.prototypeText(view,{...v.name,zh:'官方译名'}).text,'官方译名');
  }
  for (const [uid,attr] of Object.entries(view.attributes)) {
    const label = api.prototypeText(view,uid);
    if (label.status === 'machine' || label.status === 'machine-label') {
      assert.equal(label.language,'zh',attr.key);
      assert.ok(label.text.startsWith('[机器翻译]'));
    }
    assert.deepEqual(label,api.prototypeText(db,uid));
  }
  for (const uid of Object.keys(view.ordinaryTalentSprites)) {
    assert.ok(catalog.combat.talents[uid]);
    assert.deepEqual(api.prototypeIcon(view,uid),api.prototypeIcon(db,uid));
  }
  const currency = view.system.currency;
  const {key} = api.prototypeIcon(view,currency);
  const manifest = {prototypeAssets:{[key]:'assets/core.png'}};
  assert.deepEqual(api.prototypeIcon(view,currency.uid,manifest),{key,url:'/assets/core.png'});
  for (const [sprite,entry] of Object.entries(view.sprites)) {
    assert.equal(entry.asset_refs.length,1);
    const [ref] = entry.asset_refs;
    assert.deepEqual(api.prototypeIcon(view,{sprite},{prototypeAssets:{[ref]:'assets/talent.png'}}),
      {key:ref,url:'/assets/talent.png'});
  }
  for (const [uid,item] of Object.entries(view.items)) {
    assert.ok(item.asset_ref && !item.image);
    assert.deepEqual(api.prototypeIcon(view,uid),api.prototypeIcon(db,uid));
    for (const quality of [...item.baseQualities,'Prototype']) {
      const actual = api.prototypeOptions(view,uid,{quality});
      const expected = api.prototypeOptions(db,uid,{quality});
      for (const k of ['attributes','ordinaryTalents','augment','sockets','layouts']) assert.deepEqual(actual[k],expected[k]);
      for (const slot of actual.attributes) {
        for (const {attribute,pool} of slot.choices) {
          const range = api.prototypeAttributeRange(view,uid,slot.index,attribute,pool,quality);
          assert.ok(range.max >= range.min && range.display.every(v => typeof v==='string'));
          if (slot.fixedPercentage !== null) assert.equal(range.min,range.max);
        }
      }
      assert.deepEqual(api.prototypePrimaryStats(catalog,view,uid,quality),api.prototypePrimaryStats(catalog,db,uid,quality));
    }
  }
});

test('the five chest pieces skip the third declaration in both qualities', () => {
  const preset = '3797E3755B885C61000239B175F90E8D';
  const affected = Object.keys(db.items).filter(uid => api.prototypeOptions(db,uid).attributes.some(s => s.preset===preset));
  assert.deepEqual(affected.map(uid => db.items[uid].name.zh.replace(/<[^>]+>/g,'')).sort(),
    ['圣女之护','木匠','靠近','燃烧器','珍藏'].sort());
  const [layout] = Object.entries(db.layouts).find(([,v]) => v.name.en==='Jackpot');
  for (const uid of affected) {
    assert.deepEqual(api.equipmentQualityOptions(catalog,db,uid).ordinaryQualities,['Orange']);
    assert.deepEqual(api.equipmentQualityOptions(catalog,db,uid,{quality:'Purple',level:39,expertise:1,requiredExpertise:30}).upgradeBlocks,
      ['base-quality','item-level','expertise']);
    for (const quality of ['Orange','Prototype']) {
      const o = api.prototypeOptions(db,uid,{quality});
      assert.deepEqual(o.attributes.map(s=>s.instanceIndex),[0,1,null,2]);
      const bad = o.attributes[2];
      assert.equal(bad.schematicReplaceable,false);
      assert.equal(bad.fixedAttribute,null);
      assert.throws(()=>api.prototypeAttributeRoll(db,uid,2,preset,bad.pools[0],0.5,quality));
      const choices = o.attributes[1].choices;
      assert.deepEqual(choices,o.attributes[3].choices);
      const picked = [o.attributes[0].preset,choices[0].attribute,null,choices[1].attribute];
      const filtered = api.prototypeOptions(db,uid,{quality,currentAttributes:picked});
      assert.ok(!filtered.attributes[3].choices.some(c => c.attribute===picked[1]));
      if (quality==='Prototype') {
        assert.ok(o.augment);
        const targets = api.prototypeLayoutTargets(db,uid,layout,picked);
        assert.ok(targets.replace.every(ids => !ids.includes(2)));
        assert.deepEqual(targets.instanceTargets.replace,targets.replace.map(ids=>ids.map(i=>o.attributes[i].instanceIndex)));
      } else {
        assert.equal(o.augment,undefined);
        assert.deepEqual(o.layouts,[]);
      }
      const primary = api.prototypePrimaryStats(catalog,db,uid,quality);
      const f = Math.fround;
      assert.equal(primary.armor,f(f(3358*140*f(.24))*f(1.4)));
    }
  }
});

test('base weapon damage, mode-specific schematic values and augment previews stay outside combat', () => {
  const model = catalog.weapons.find(w=>!w.unsupported.length && db.items[w.uid]);
  const primary = api.prototypePrimaryStats(catalog,db,model.uid);
  assert.equal(primary.scale,model.baseScale);
  assert.equal(primary.baseVolley,model.preAffixVolley);
  const layout = Object.keys(db.layouts).find(k=>db.layouts[k].name.en==='Jackpot');
  assert.deepEqual(api.prototypeSchematicParameters(db,layout,'PvP').replace.map(r=>r.value),[.12,.06]);
  const uid = Object.keys(db.augments).find(k=>db.augments[k].name.en==='Paradox');
  const special = api.prototypeAugmentPreview(db,uid,10,{mode:'Augments_DZBlackoutHardcore'});
  assert.equal(special.parameters[0].display,'1');
  assert.equal(special.nextLevelXp,null);
  assert.equal(special.combatApplied,false);
  const plain = api.prototypeAugmentPreview(db,uid,1,{mode:'PvP'});
  assert.equal(plain.branch,'default');
  assert.equal(plain.parameters[0].panelValue,null);
  assert.equal(plain.nextLevelCoreCost,2);
  assert.throws(()=>api.prototypeAugmentPreview(db,uid,1,{mode:'unknown'}));
});

test('prototype card parameters use the same effective chances as combat and preserve script constants',async()=>{
  const {aggregateAugmentParameters,resolveAugments}=await import('../simulator/prototype-equipment.mjs');
  for(const [uid,def] of Object.entries(db.augments)){
    const cfg=[1,5,10].map(level=>({uid,level}));
    cfg[1].enabled=false;
    const params=aggregateAugmentParameters(db,cfg,.1);
    const previews=cfg.filter(c=>c.enabled!==false).map(c=>api.prototypeAugmentPreview(db,uid,c.level,{efficiency:.1}).parameters);
    near(params[0].panelValue,previews.reduce((v,p)=>v+p[0].panelValue,0));
    for(const [i,param] of params.entries()) if(i) assert.equal(param.raw,Math.max(...previews.map(p=>p[i].raw)));
    const off=aggregateAugmentParameters(db,cfg.map(a=>({...a,enabled:false})),.1);
    assert.equal(off[0].panelValue,0);
    const maximum=Array.from({length:25},()=>({uid,level:10,efficiency:1}));
    const combat=resolveAugments(db,maximum,0);
    if(def.name.en==='Paradox' || def.name.en==='Echo') {
      assert.equal(aggregateAugmentParameters(db,maximum,0)[0].panelValue,1);
      assert.equal(def.name.en==='Echo'?combat.echoChance:combat.paradoxChance,1);
    }
    if(def.name.en==='Paradox'){
      const six=Array.from({length:6},()=>({uid,level:10}));
      const values=resolveAugments(db,six,0);
      near(values.paradoxChance,.36);assert.equal(values.paradoxRefill,2);
    }
  }
});
