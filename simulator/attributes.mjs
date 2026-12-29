import {check, keys, label, number, integer} from './contracts.mjs';
import {modifierMinimum} from './numeric.mjs';

export const TARGET_STATS = ['healthDamage','armorDamage','outOfCoverDamage'];
const WEAPON_STATS = ['weaponDamage','typeDamage','talentDamage','gearTalentDamage','amplifiedDamage','typeFlat','criticalChance',
  'capBonus','criticalDamage','headFlat','headMod','rpmBonus','magazineFlat','magazineBonus','reloadSpeed',
  'reloadFlatMs','rangeFlatM','rangeBonus','switchSpeedBonus','augmentEfficiency'];

export function sumModifiers(modifiers, kind) {
  check(Array.isArray(modifiers),'modifiers must be an array');
  const sums = {};
  const seen = new Set();
  for (const mod of modifiers) {
    keys(mod,['stat','value','source','scope','op'],'modifier');
    label(mod.source,'modifier source');
    const target = TARGET_STATS.includes(mod.stat);
    check(target || mod.stat === 'amplifiedDamage' || (kind === 'model' && WEAPON_STATS.includes(mod.stat)), 'Field already included or unsupported: '+mod.stat);
    check(mod.scope === (target ? 'target' : 'weapon') && mod.op === 'add','Unsupported modifier scope or operation');
    const id = JSON.stringify([mod.source,mod.stat,mod.scope]);
    check(!seen.has(id),'Duplicate modifier '+id);
    seen.add(id);
    sums[mod.stat] = (sums[mod.stat] ?? 0) + number(mod.value,mod.stat,modifierMinimum(mod.stat));
  }
  return sums;
}

export function clipSize(base, flat, modifier) {
  if (base === 1 || base === 2) return base;
  const before = base + flat;
  const extra = modifier > 0 ? Math.max(1,before*modifier) : modifier < 0 ? Math.min(-1,base*modifier) : 0;
  return Math.floor(Math.max(1,before+extra));
}

export function critChance(value, cap) {
  return Math.min(1,Math.max(0,Math.min(cap,value)));
}

// Only a player's manual deduction is limited by the equipped weapon's own roll.
export function manualHeadFloor(modifiers, core = 0) {
  if (modifiers?.some(m => m.stat === 'headFlat' && m.value < 0 && /^(补正|手填) · /.test(m.source))) return core;
}

export function modelAttributes(w, m, headCap, criticalOverride = 0, headFloor = -Infinity) {
  const f = Math.fround;
  const group = Math.max(0,1+(m.weaponDamage??0)+(m.typeDamage??0)+(m.talentDamage??0));
  const gear = Math.max(0,1+(m.gearTalentDamage??0));
  const physical = raw => (f(f(raw)*Math.max(0.5,w.baseScale))+(m.typeFlat??0))*group*gear;
  const near = Math.max(0,physical(w.physicalNear));
  const far = Math.max(0,physical(w.physicalFar));
  const lockedChance = w.fixedMods.flatMap(mod => mod.bonuses)
    .filter(b => b.uid === '4F5DDEA253EB6DD100001F28FCDEFA52').reduce((sum,b) => sum+b.value/100,0);
  const head = Math.min(headCap,(w.headMultiplier+Math.max(headFloor,m.headFlat??0))*Math.max(0,1+(m.headMod??0)));
  const reload = ms => Math.max(0,ms-(m.reloadFlatMs??0))/Math.max(0.00001,1+(m.reloadSpeed??0));
  const adjustRange = v => f(f(f(v)+f(m.rangeFlatM??0))*Math.max(0,f(1+f(m.rangeBonus??0))));
  return {
    volley:near*w.pellets, farVolley:far*w.pellets, pellets:w.pellets, mode:w.mode,
    // Measured can reduce RPM again after the manual -90% limit.
    rpm:Math.max(1,w.rpm*(1+(m.rpmBonus??0))), magazine:clipSize(w.magazine,m.magazineFlat??0,m.magazineBonus??0),
    reloadMs:reload(w.reloadMs), emptyReloadMs:reload(w.emptyReloadMs < 0 ? w.reloadMs : w.emptyReloadMs),
    autoDelayMs:w.autoDelayMs, range:{optimal:adjustRange(w.range.optimal),long:adjustRange(w.range.long),limit:w.range.limit},
    criticalChance:critChance(critChance(w.criticalChance+lockedChance+(m.criticalChance??0)-criticalOverride,0.6+(m.capBonus??0))+criticalOverride,1),
    criticalDamage:Math.max(1,0.25+w.criticalModifier+(m.criticalDamage??0))-1, headshotDamage:head-1,
  };
}

export function validatePanel(p) {
  keys(p,['volley','farVolley','pellets','rpm','magazine','reloadMs','emptyReloadMs','autoDelayMs','range','mode',
    'criticalChance','criticalDamage','headshotDamage','criticalCap'],'panel');
  integer(p.pellets,'pellets',1);
  integer(p.magazine,'magazine',1);
  number(p.rpm,'rpm',Number.EPSILON,60_000_000);
  for (const k of ['volley','reloadMs','emptyReloadMs','autoDelayMs','criticalDamage']) number(p[k],k,0);
  number(p.headshotDamage,'extra headshot ratio',-1);
  number(p.criticalChance,'criticalChance');
  check(['FullAutoFireEvent','SemiAutoFireEvent'].includes(p.mode),'Unsupported panel fire mode');
  if (p.range !== undefined && p.range !== null) {
    keys(p.range,['optimal','long','limit'],'range');
    for (const k of ['optimal','long','limit']) number(p.range[k],k,0);
    number(p.farVolley,'farVolley',0);
  } else {
    check(p.farVolley === undefined || p.farVolley === null,'A far endpoint requires distances');
  }
  return p;
}
