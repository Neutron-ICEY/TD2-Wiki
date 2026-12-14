import {simulateSharedTargets} from '../battle.mjs';
import {fighterSlots, resolveFighter} from '../loadout.mjs';
import {decoy, enemyProjection, isTurmoil, threatSheet, turmoilTransfer} from './attributes.mjs';
import {DEVICE_PAUSE, END, deviceTiming, distance, us, validateScene} from './scene.mjs';

function* fireWindows(node) {
  const {end} = node;
  if (node.fire === 'none' || node.down) return;
  for (let start = node.start; start < end; start += node.burst + node.pause) {
    const stop = node.fire === 'burst' ? Math.min(start + node.burst, end) : end;
    yield [start, stop];
    if (stop === end) break;
  }
}

// Fire/stop commands change the trigger, never the actor's magazine or talent timers.
function firingActions(player) {
  const actions = [];
  const command = (type, seconds) => actions.push({type, timeUs: us(seconds)});
  for (const [start, stop] of fireWindows(player)) {
    if (start && !actions.length) command('stop', 0);
    if (start) command('fire', start);
    if (us(stop) < END) command('stop', stop);
  }
  return actions;
}

function participant(catalog, data, {hostTalents, ...build}, player, scene, targets) {
  const enemy = scene.enemies.find(e => e.id === player.target);
  const active = build.active ?? 'primary';
  const actions = firingActions(player);
  const silent = player.fire === 'none' || player.down;
  const record = {id: player.id, phases: [], shots: 0, damage: 0, kills: 0, reloads: 0, talents: [],
    firing: [{t: 0, active: false}]};
  const others = scene.model.transfer === 'damage-only' ? scene.enemies.filter(e => e !== enemy)
    .sort((a,b) => distance(a, enemy) - distance(b, enemy) || a.id.localeCompare(b.id)) : [];
  let split;
  const {holstered, elapsed, draw} = player.pandora;
  let pandora;
  for (const slot of fighterSlots(build)) {
    const fighter = resolveFighter(catalog, build, slot);
    for (const {def, control} of fighter.controls) {
      if (slot === active && isTurmoil(def) && hostTalents?.includes(def.uid)) {
        record.turmoil = turmoilTransfer(def);
        const {radius} = record.turmoil;
        const {excludedArchetypes} = data.derived.turmoil;
        const recipients = others.filter(e => {
          const {uid} = targets.find(t => t.id === e.id);
          return distance(e, enemy) <= radius && !excludedArchetypes.includes(data.npcCatalog.combat.npcs[uid].archetype);
        });
        split = {...record.turmoil, ids: recipients.map(e => e.id)};
      }
      if (!['mosquito','pandora'].includes(def.adapter) || control.mode === 'off') continue;
      const talent = {uid: def.uid, name: def.name, type: def.adapter, params: def.params, mode: control.mode, slot};
      record.talents.push(talent);
      if (def.adapter === 'pandora') pandora = talent;
    }
  }
  const sheets = new Map();
  function phase(t, slot, modifier) {
    const key = slot + '/' + modifier;
    if (!sheets.has(key)) sheets.set(key, threatSheet(catalog, data, build, slot, modifier));
    const sheet = sheets.get(key), last = record.phases.at(-1);
    if (last?.sheet !== sheet) {
      if (last?.t === t) record.phases.pop();
      record.phases.push({t, sheet});
    }
    return sheet;
  }
  let modifier = 0;
  if (pandora) {
    const p = pandora.params;
    if (active !== pandora.slot) {
      modifier = -p[0];
      if (pandora.mode !== 'max' && draw != null) actions.push({type: 'swap', slot: pandora.slot, timeUs: us(draw)});
    } else if (pandora.mode === 'max' || (holstered >= p[1] && elapsed < p[5])) modifier = p[4];
  }
  phase(0, active, modifier);
  const scenario = {schema: 1, build: catalog.build, id: player.id, mode: 'PvE', distanceM: distance(player, enemy),
    hitChance: 1, headGivenHit: 0, actions, conditions: {...player.conditions, cover: !player.down && player.cover !== 'out'},
    team: player.team ?? [], policies: {random: 'expected', teamBands: 'different-ranges'}};
  return {id: player.id, target: enemy.id, build, scenario, silent, split, marks: others.map(e => e.id),
    pandora: player.pandora, talent: pandora, record, phase, active};
}

// Aim before each burst, then pause before the next aim. Use half-open windows
// and absolute shot offsets so rounding a 950 RPM interval does not accumulate.
function* shotTimes(node, duration, weapon, cadence) {
  const {aim, burst} = deviceTiming(cadence);
  const end = us(Math.min(node.end, node.start + duration));
  const cycle = us(aim + burst + DEVICE_PAUSE);
  for (let start = us(node.start) + us(aim); start < end; start += cycle) {
    const stop = Math.min(start + us(burst), end);
    for (let i = 0; ; i++) {
      const t = start + us(i * 60 / weapon.rpm);
      if (t >= stop) break;
      yield t;
    }
  }
}

function deviceSource(data, node) {
  const {tiers, weapon, cadence} = data.devices[node.kind], tier = tiers[node.tier];
  const sheet = {weapon: weapon.name, B: weapon.myCausesDetectionHit ? weapon.W : 0, D: 1, G: 1, pellets: 1};
  return {id: node.id, target: node.target, kind: node.kind, damage: tier.damage, rpm: weapon.rpm,
    times: shotTimes(node, tier.duration, weapon, cadence),
    record: {id: node.id, phases: [{t: us(node.start), sheet}], shots: 0, damage: 0, kills: 0}};
}

function activity(actor, t, active) {
  const {firing} = actor.record;
  if (!firing || firing.at(-1).active === active) return;
  if (firing.at(-1).t === t) firing.pop();
  if (firing.at(-1)?.active !== active) firing.push({t, active});
}

function observe(events, participants, actor, e) {
  const {record, talent, active, phase} = actor;
  const t = e.timeUs, row = {type: e.type, t, actor: actor.id, enemy: e.targetId};
  switch (e.type) {
    case 'actor.action':
      if (e.action === 'stop' || e.action === 'swap') activity(actor, t, false);
      if (e.action !== 'swap' || !talent) return;
      row.weapon = phase(t, talent.slot, talent.mode === 'max' ? talent.params[4] : 0).weapon;
      row.action = 'draw';
      break;
    case 'effect.state':
      if (!talent || talent.uid !== e.talentUid || (active !== talent.slot && e.reason === 'initial-max')) return;
      phase(t, talent.slot, e.stacks ? talent.params[4] : 0);
      Object.assign(row, {action: e.stacks ? 'primed' : 'expired', reason: e.reason, stacks: e.stacks});
      break;
    case 'weapon.fire': {
      const sheet = record.phases.at(-1).sheet;
      activity(actor, t, true);
      record.shots++;
      Object.assign(row, {ammo: e.ammoBefore, rpm: e.rpm, sheet});
      actor.lastShot = {id: e.id, row};
      break;
    }
    case 'reload.complete':
      record.reloads++;
      break;
    case 'reload.start':
    case 'reload.round':
      activity(actor, t, false);
      row.ammo = e.loaded ?? e.ammo;
      break;
    case 'damage.resolved':
      record.damage += e.effective;
      Object.assign(row, {requested: e.requested, amount: e.effective, health: e.health, source: e.damageSource,
        after: e.after, sheet: record.phases.at(-1).sheet});
      break;
    case 'target.death':
      for (const shooter of participants) if (shooter.target === e.targetId) activity(shooter, t, false);
      row.source = e.damageSource;
      record.kills++;
      break;
    case 'threat.action':
      // The actual shot's parent link takes precedence over a preview of its talent window.
      if (e.action === 'firing-threat-modifier') {
        if (actor.lastShot?.id !== e.parentId) throw new Error('开火威胁事件没有对应的射击');
        const shot = actor.lastShot.row;
        shot.sheet = phase(t, shot.sheet.slot, e.modifier);
      }
      Object.assign(row, {action: e.action, modifier: e.modifier, amount: e.nativeAmount,
        expires: e.expiresUs, talent: e.talentUid, attribute: e.nativeAttributeUid});
      break;
    case 'status.change':
      if (e.status !== 'mosquito') return;
      Object.assign(row, {action: e.status, stacks: e.stacks});
      break;
    default: return;
  }
  events.push(row);
}

export function combatInputs(catalog, data, scene, builds) {
  validateScene(scene, data, builds);
  const events = [], targets = [];
  const victims = scene.enemies.map(enemy => {
    const {uid, health, nativeArmor, mechanical, headEligible} = enemyProjection(data, enemy, builds.length);
    const target = {id: enemy.id, uid, outOfCover: !enemy.cover, mechanical, headEligible};
    targets.push({id: enemy.id, uid, health, nativeArmor, mechanical});
    // Resolve the representative's exact growth row first. Only the health pool participates in settlement.
    return scene.life === 'health' ? {...target, pool: 'health', capacity: health} :
      {...target, kind: 'invincible', armorRatio: 0};
  });
  // Stable simultaneous discharges, independent of tab sorting or enemy insertion order.
  const players = scene.players.map((p, i) => participant(catalog, data, builds[i], p, scene, targets))
    .sort((a, b) => a.id.localeCompare(b.id));
  const sources = scene.devices.map(d => deviceSource(data, d)).sort((a,b) => a.id.localeCompare(b.id));
  const openings = simulateSharedTargets(catalog, victims, players, {
    sources, durationUs: END, respawnUs: us(scene.respawn),
    onSpawn: (target, t) => events.push({type: 'target.spawn', t, enemy: target.id, actor: null, life: target.respawns}),
    onEvent: (actor, event) => observe(events, players, actor, event),
  });
  const actors = players.map(({record}, i) => {
    const {panel, shot, steady} = openings[i];
    record.opening = {rpm: panel.rpm, magazine: panel.magazine, reload: panel.emptyReloadMs,
      perShot: shot.perShot, sustained: steady.theoreticalSustainedDps};
    return record;
  });
  for (const enemy of scene.enemies) {
    // A new incarnation is a new entity. Never emit periodic +T for an already seen enemy.
    const lives = events.filter(e => e.enemy === enemy.id && (e.type === 'target.spawn' || e.type === 'target.death'));
    for (const d of scene.decoys) {
      if (distance(d, enemy) > data.decoy.radius) continue;
      for (let i = 0; i < lives.length; i += 2) {
        const t = Math.max(lives[i].t, us(d.start));
        const expires = Math.min(lives[i + 1]?.t ?? END, us(d.end));
        if (t < expires) events.push({type: 'script.decoy', actor: d.id, enemy: enemy.id, t, expires,
          ownerId: d.owner, ...decoy(data, d.tier)});
      }
    }
  }
  events.sort((a, b) => a.t - b.t);
  return {events, actors, targets, devices: sources.map(source => source.record)};
}
