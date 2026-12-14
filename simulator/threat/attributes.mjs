import {check, freeze, number} from '../contracts.mjs';
import {readCatalogPayload} from '../catalog.mjs';
import {representativeNpc, representativeNpcs} from '../encounter.mjs';
import {activeGearSetEffects, resolveFighter} from '../loadout.mjs';

export async function readThreatCatalog(catalog, bytes) {
  const data = await readCatalogPayload(bytes, 'Threat');
  check(data.schema === 4 && data.build === catalog.build && data.baseRevision === catalog.revision &&
    data.combatRevision === catalog.combat.revision, '威胁档案与战斗数据版本不一致');
  const {npcs, profiles, representatives, targetScaling} = catalog.combat;
  // Growth, role restrictions and legendary overrides use the same resolver.
  const npcCatalog = {combat: {npcs, profiles, targetScaling, representatives: {...representatives, thrower: data.thrower, melee: data.melee}}};
  const ids = new Set(data.profiles.map(p => p.uid));
  check(ids.size === data.profiles.length && data.profiles.every(p => npcs[p.uid] && p.base && p.action && Number.isFinite(p.fields?.mySkillBaseThreat)) &&
    ['turret','drone'].every(k => {
      const d = data.devices?.[k];
      return Number.isFinite(d?.myAddedBaseThreat) && d.tiers.length === 8 &&
        d.tiers.every(v => v.damage > 0 && v.duration > 0) &&
        ['burst','aim'].every(field => {
          const bounds = d.cadence?.[field];
          return bounds?.length === 2 && bounds.every(Number.isFinite) && bounds[0] > 0 && bounds[1] >= bounds[0];
        }) &&
        d.weapon.rpm > 0 && Number.isFinite(d.weapon.W) && typeof d.weapon.myCausesDetectionHit === 'boolean';
    }) && data.derived?.turmoil?.excludedArchetypes.length > 0 &&
    Object.values(npcCatalog.combat.representatives).every(r => ids.has(r.uid) &&
      (!r.legendaryUid || ids.has(r.legendaryUid)) && (!r.legendaryNamed || ids.has(r.legendaryNamed.uid))) &&
    Object.entries(data.setEffects).every(([id, effect]) => catalog.combat.sets[id]?.effects.some(e => e.id === effect)),
    '威胁档案引用无效');
  return freeze({...data, npcCatalog});
}

export function enemyTypes(data, difficulty) {
  return representativeNpcs(data.npcCatalog, difficulty);
}

export function enemyProjection(data, {archetype, role, difficulty}, party) {
  const stats = representativeNpc(data.npcCatalog, {archetype, role, difficulty, party, level: 40});
  const profile = data.profiles.find(p => p.uid === stats.uid);
  check(profile, '缺少对应的威胁档案');
  return {...stats, profile};
}

// Evaluate only the operators in the projected dictionary. No evaluation of source text.
function evaluate(node, inputs) {
  if (typeof node === 'number') return node;
  if (typeof node === 'string') return number(inputs[node], node, -Infinity);
  const left = evaluate(node[1], inputs), right = evaluate(node[2], inputs);
  switch (node[0]) {
    case '+': return left + right;
    case '-': return left - right;
    case '*': return left * right;
    case 'max': return Math.max(left, right);
    default: throw new Error('未知字典运算 ' + node[0]);
  }
}

export function finals(data, inputs) {
  return Object.fromEntries(['B', 'D', 'G'].map(key =>
    [key, number(evaluate(data.attrs[key].expr, inputs), key)]));
}

export const isTurmoil = def => def.native === 'talent_kneepads_turmoil_bewildered';

export function turmoilTransfer(def) {
  check(isTurmoil(def), '动荡天赋不匹配');
  const value = key => def.writes.find(row => row.attribute === 'talent_kneepads_bewildered_' + key)?.value;
  return {uid: def.uid, rate: number(value('percent_damage_to_transfer'), '迷惑传伤比例', 0, 1),
    radius: number(value('transfer_radius'), '迷惑传伤半径', 0)};
}

export function decoy(data, tier, ownedMech = false) {
  if (!Number.isInteger(tier) || tier < 0 || tier >= data.decoy.tiers.length) throw new RangeError('诱饵分阶');
  const threat = evaluate(data.decoy.expr, {base: data.decoy.base, bonus: data.decoy.tiers[tier]});
  const normal = data.decoy.scale * threat;
  return {target: normal * (ownedMech ? data.decoy.mech : 1), owner: normal * data.decoy.owner, reverse: normal};
}

const bands = [['Melee','近战'], ['Close','近'], ['Medium','中'], ['Long','远'], ['Extreme','极远']];
export function rangeAnchors(fields) {
  return bands.map(([key, label]) => ({label, meters: fields['my' + key + 'Range'],
    value: fields['my' + key + 'RangeBaseThreat']})).sort((a, b) => a.meters - b.meters);
}

export function atDistance(anchors, meters) {
  number(meters, '距离', 0);
  return {exact: anchors.filter(a => a.meters === meters), lower: anchors.filter(a => a.meters < meters).at(-1),
    upper: anchors.find(a => a.meters > meters)};
}

const keys = ['F','P','N','Dp','Dn','Gp','Gn'];
export function threatSheet(catalog, data, build, slot, modifier = 0) {
  const db = catalog.combat, fighter = resolveFighter(catalog, build, slot);
  const W = number(fighter.threatPerBullet, 'Weapon.ThreatPerBullet', 0);
  const inputs = Object.fromEntries(keys.map(key => [key, data.attrs[key].default]));
  inputs.W = W;
  const contributions = [];
  function add(label, field, amount) {
    inputs[field] += number(amount, field, -Infinity);
    contributions.push({label, field, amount});
  }
  // Prototype resolution has already applied quality, schematic substitutions and scaling.
  // Ordinary gear rolls use percentage points. A fixed named roll can be omitted from a build.
  const fields = new Map(keys.map(key => [data.attrs[key].uid, key]));
  for (const row of fighter.contributions) {
    if (fields.has(row.attribute)) add(row.source.replace(/<[^>]*>/g, ''), fields.get(row.attribute), row.value);
  }
  for (const piece of Object.values(build.gear ?? {})) {
    if (!piece || piece.prototype) continue;
    const item = db.items[piece.uid];
    for (const id of new Set([...(item.rule?.minor.fixed ?? []), ...(piece.rolls ?? []).map(r => r.rule)])) {
      const rule = db.rollRules[id];
      if (!fields.has(rule.uid)) continue;
      const value = piece.rolls?.find(r => r.rule === id)?.value ?? (rule.constant ? rule.minimum : undefined);
      add(item.name, fields.get(rule.uid), value / (rule.unit === 'percent' ? 100 : 1));
    }
  }
  for (const {id, pieces, effect} of activeGearSetEffects(catalog, build)) {
    if (data.setEffects[id] === effect.id) {
      const extra = pieces < effect.pieces ? ' · 足智多谋' : '';
      add(db.sets[id].name + ' ' + effect.pieces + ' 件' + extra, 'P', effect.value / 100);
    }
  }
  if (modifier < 0) add('扰乱 · 收起', 'N', -modifier);
  if (modifier > 0) add('扰乱 · 拔出', 'P', modifier);
  const values = finals(data, inputs);
  for (const row of contributions) {
    const without = finals(data, {...inputs, [row.field]: inputs[row.field] - row.amount});
    row.delta = Object.fromEntries(Object.keys(values).map(k => [k, values[k] - without[k]]));
  }
  return {slot, weapon: fighter.native.name, pellets: fighter.panel.pellets, inputs, ...values, contributions};
}
