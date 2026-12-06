import {check, keys, number, Unsupported} from './contracts.mjs';
import {targetProfile} from './target.mjs';

export function physicalAt(distance, optimal, long, limit, near, far) {
  const f = Math.fround;
  [distance, optimal, long, limit, near, far] = [distance, optimal, long, limit, near, far].map(f);
  if (distance > limit) return 0;
  if (distance > long) return far;
  const width = f(long-optimal);
  if (distance < optimal || Math.abs(width) < f(0.00001)) return near;
  const t = f(f(distance-optimal)/width);
  return f(far+f(f(1-t)*f(near-far)));
}

export function shotDamage(weapon, scenario, target, scale=Math.max(0,1+(weapon.sums?.amplifiedDamage??0)), extra=0) {
  const p = weapon.panel;
  const near = Math.floor(Math.fround(p.volley/p.pellets));
  let physical = near;
  if (p.range) {
    const {optimal,long,limit} = p.range;
    physical = physicalAt(scenario.distanceM,optimal,long,limit,near,Math.floor(Math.fround(p.farVolley/p.pellets)));
  } else if (scenario.distanceM !== 0) {
    throw new Unsupported(['panel-distance-endpoints-required']);
  }
  const poolFactor = pool => Math.max(0,1+(weapon.targetBonuses[pool]??0));
  const armorFactor = poolFactor('ordinaryArmor')*(target.armorAmp??1);
  const portion = target.pool==='ratio'
    ? target.armorRatio*armorFactor+(1-target.armorRatio)*poolFactor('health')
    : target.pool==='ordinaryArmor'?armorFactor:poolFactor('health');
  const oocRatio = target.outOfCoverRatio !== undefined ? number(target.outOfCoverRatio,'outOfCoverRatio',0,1) : (target.outOfCover ? 1 : 0);
  const cover = oocRatio > 0 ? Math.max(0,1+oocRatio*weapon.targetBonuses.outOfCover) : 1;
  const body = physical * portion * cover;
  const head = target.headEligible ? scenario.headGivenHit : 0;
  const critical = target.critEligible ? p.criticalChance : 0;
  const both = head*critical;
  const grid = {body,critBody:body*(1+p.criticalDamage),head:body*(1+p.headshotDamage),
    critHead:body*(1+p.criticalDamage+p.headshotDamage)};
  if (scale!==1 || extra!==0) {
    for (const cell of Object.keys(grid)) grid[cell]=grid[cell]*scale+extra;
  }
  const probability = {body:(1-head)*(1-critical),critBody:(1-head)*critical,head:head*(1-critical),critHead:both};
  const perHit = Object.keys(grid).reduce((sum,k) => sum+probability[k]*grid[k],0);
  const inRange = !p.range || Math.fround(scenario.distanceM) <= Math.fround(p.range.limit);
  const hit = inRange ? scenario.hitChance : 0;
  return {grid,probability,headEligible:!!target.headEligible,critEligible:!!target.critEligible,
    hitChance:hit,headGivenHit:head,criticalChance:critical,perHit,
    perProjectile:hit*perHit,perShot:hit*perHit*p.pellets,perfectBodyPerShot:grid.body*p.pellets};
}

// Weights count successful hits. Each component uses the same hit probability and firing policy.
export function weightedDamage(weapon, scenario, mix) {
  keys(mix,['kind','denominator','members'],'mixture');
  check(mix.denominator === 'successful-hits' && Array.isArray(mix.members) && mix.members.length,'Invalid mixture denominator or members');
  const parts = mix.members.map(m => {
    keys(m,['weight','target'],'mixture member');
    return {weight:number(m.weight,'hit weight',0),target:targetProfile(m.target)};
  });
  const total = parts.reduce((n,c)=>n+c.weight,0);
  number(total,'weight sum',Number.MIN_VALUE);
  const members = parts.map(m => ({target:m.target.id,share:m.weight/total,shot:shotDamage(weapon,scenario,m.target)}));
  const perHit = members.reduce((n,c)=>n+c.share*c.shot.perHit,0);
  const perShot = members.reduce((n,c)=>n+c.share*c.shot.perShot,0);
  return {denominator:mix.denominator,totalWeight:total,members,perHit,perShot};
}

// Simulation PRNG, local to one run. Exactly three independent draws per emitted pellet.
export function randomStream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15),1|state);
    t = (t + Math.imul(t ^ (t >>> 7),61|t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollImpact(shot, random) {
  const hit = random() < shot.hitChance;
  const head = random() < shot.headGivenHit;
  const critical = random() < shot.criticalChance;
  if (!hit) return {hit:false};
  const cell = head ? (critical ? 'critHead' : 'head') : (critical ? 'critBody' : 'body');
  return {hit,head,critical,part:head?'head':'body',cell,amount:shot.grid[cell]};
}
