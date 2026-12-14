// Experimental, replaceable policy. The native inputs (including weapon and script
// values) are read-only. No scores, switches or rays from this file are observations.
import {enemyProjection, rangeAnchors} from './attributes.mjs';
import {END, SEC, atTime, coverState, distance, us} from './scene.mjs';

export function rangeScore(anchors, meters, policy) {
  const i = anchors.findIndex(a => a.meters >= meters);
  if (i < 0) return anchors.at(-1).value;
  const upper = anchors[i];
  if (!i || policy === 'step') return upper.value;
  const lower = anchors[i - 1];
  return lower.value + (upper.value - lower.value) * (meters - lower.meters) / (upper.meters - lower.meters);
}

function geometry(enemy, profile, node, model, firing, added) {
  const {exposed, noLos} = coverState(node, firing);
  const f = profile.fields;
  const m = distance(node, enemy);
  const range = rangeScore(rangeAnchors(f), m, model.distance);
  // Only a live observer scores a visible player. Deployments use their own skill and script inputs.
  const sight = node.kind || noLos ? 0 : f.myInVisionConeBaseThreat;
  const entity = node.kind ? f.mySkillBaseThreat : f.myPlayerBaseThreat + f.myPlayerFactionBaseThreat;
  const cover = node.kind || node.down ? 0 : node.cover !== 'out' ? (exposed ? f.myExposedInCoverBaseThreat : 0) : f.myOutOfCoverBaseThreat;
  const down = node.down ? f.myInDownStateBaseThreat : 0;
  return {noLos, range, sight, entity, added, cover, down, decoy: node.kind === 'decoy',
    fixed: range + sight + entity + added + cover + down, ramp: node.cover === 'out' && !node.down};
}

const deployed = (location, t) => t >= location.start && t < location.end;

function locationAt(location, t) {
  return location.firing && atTime(location.firing, t).active ? location.active : location.idle;
}

export function chooseTarget(scores, current, multiplier) {
  const limit = current >= 0 ? scores[current] * multiplier : 0;
  let best = -1;
  for (const [i, score] of scores.entries()) {
    if (score > (best === -1 ? 0 : scores[best])) best = i;
  }
  // 100 × 1.15 is one representable step below 115. Equality must retain the incumbent.
  return limit > 0 && (best < 0 || scores[best] - limit <= Number.EPSILON * limit) ? current : best;
}

function actionDelta(e, self, f, model, health) {
  if (e.type === 'weapon.fire' && self && model.bullets !== 'none') {
    return e.sheet.B * e.sheet.G * (model.bullets === 'pellet' ? e.sheet.pellets : 1);
  }
  if (e.type === 'damage.resolved' && model.damage !== 'none') {
    // The candidate secondary route gives only the victim its own damage input.
    if (!self && (e.source === 'negotiator' || e.source === 'turmoil')) return 0;
    const ratio = e.health / health * (model.damage === 'percent' ? 100 : 1);
    const factor = self ? f.myHealthPerecentDamageActionThreat : f.myHealthAllyPerecentDamageActionThreat;
    return ratio * factor * e.sheet.D * e.sheet.G;
  }
  if (e.type === 'target.death' && !self) return f.myAllyKilledActionThreat;
  return 0;
}

function checkpoint(t) {
  return {t, bullets: 0, damage: 0, allyDamage: 0, kills: 0, capped: 0};
}

// Only snapshot counters on a gain or a reset. The residual is the exact decay applied by the
// reducer, including partial intervals at the cap. Never sum rounded presentation values.
export function explain(track, frame, i) {
  const g = locationAt(track.locations[i], frame.t), [base, action, script] = frame.parts[i];
  if (frame.deadUntil || (g.decoy && !script) || !deployed(track.locations[i], frame.t)) return null;
  const ramp = g.ramp ? frame.ramp : 0;
  const {bullets, damage, allyDamage, kills, capped} = atTime(track.gains[i], frame.t);
  const decay = Math.min(0, action - (bullets + damage + allyDamage + kills + capped));
  const taunt = frame.taunts[i] ?? 0;
  return {
    base: {range: g.range, sight: g.sight, entity: g.entity, added: g.added, cover: g.cover, down: g.down,
      ramp, capped: Math.min(0, base - (g.fixed + ramp))},
    action: {bullets, damage, allyDamage, kills, capped, decay},
    script: {decoy: script - taunt, taunt},
  };
}

function observer(scene, data, inputs, enemy, entities, ticks) {
  const {profile} = enemyProjection(data, enemy, scene.players.length);
  const {model} = scene, f = profile.fields;
  const health = new Map(inputs.targets.map(row => [row.id, row.health]));
  const locations = entities.map(node => {
    const device = node.kind && data.devices[node.kind];
    const added = device ? device.myAddedBaseThreat : 0;
    return {idle: geometry(enemy, profile, node, model, false, added),
      active: geometry(enemy, profile, node, model, true, added),
      firing: inputs.actors.find(a => a.id === node.id)?.firing,
      start: device ? us(node.start) : 0, end: device ? us(node.end) : END};
  });
  const index = new Map(entities.map((node, i) => [node.id, i]));
  const multiplier = model.protection ? f.myCurrentTargetThreatMultiplier : 1;
  const frames = [], segments = [], switches = [], markers = [];
  let previous = 0, current = -1, deadUntil = 0, born = 0, cursor = 0;
  const states = entities.map(node => ({
    id: node.id, action: 0, lastGain: 0, decaying: false, scripts: [], gains: [checkpoint(0)],
  }));
  const normalDelay = us(f.myActionThreatDecayDelay), hiddenDelay = us(f.myActionThreatDecayNoLosDelay);
  for (const t of ticks) {
    if (model.decay === 'auto') for (const [i, s] of states.entries()) {
      if (!s.action || !deployed(locations[i], previous)) continue;
      // The stance at the left endpoint governs the elapsed interval, never the new frame.
      const {noLos} = locationAt(locations[i], previous);
      const rate = noLos ? f.myActionThreatDecayNoLosRate : f.myActionThreatDecayRate;
      const start = Math.max(previous, s.lastGain + (noLos ? hiddenDelay : normalDelay));
      const dt = t - start;
      if (dt <= 0 || !rate) continue;
      if (!s.decaying) markers.push({t: start, actor: s.id, enemy: enemy.id, type: 'decay'});
      s.decaying = true;
      s.action = Math.max(0, s.action - rate * dt / SEC);
    }
    previous = t;
    while (cursor < inputs.events.length && inputs.events[cursor].t <= t) {
      const e = inputs.events[cursor++], self = e.enemy === enemy.id;
      if (self && e.type === 'target.spawn') { deadUntil = 0; born = t; }
      if (self && e.type === 'target.death') {
        deadUntil = t + us(scene.respawn);
        for (const s of states) { s.action = 0; s.scripts = []; s.gains.push(checkpoint(t)); }
      }
      if (deadUntil || !e.actor) continue;
      const s = states[index.get(e.actor)];
      if (self && e.type === 'script.decoy') {
        s.scripts.push({value: e.target, expires: e.expires});
        states[index.get(e.ownerId)].scripts.push({value: e.owner, expires: e.expires});
      }
      if (self && e.type === 'threat.action' && e.action === 'taunt') {
        s.scripts = s.scripts.filter(v => !v.taunt);
        s.scripts.push({taunt: true, value: e.amount, expires: e.expires ?? END});
      }
      const delta = actionDelta(e, self, f, model, health.get(e.enemy));
      if (delta > 0) {
        const field = e.type === 'weapon.fire' ? 'bullets' : e.type === 'target.death' ? 'kills' : self ? 'damage' : 'allyDamage';
        let gain = s.gains.at(-1);
        if (gain.t !== t) {
          gain = {...gain, t};
          s.gains.push(gain);
        }
        gain[field] += delta;
        const raw = s.action + delta;
        s.action = Math.min(f.myMaxActionThreat, raw);
        gain.capped += s.action - raw;
        s.lastGain = t;
        s.decaying = false;
        if (e.type === 'target.death') {
          markers.push({t, actor: e.actor, enemy: enemy.id, ally: e.enemy, type: 'ally.death', delta});
        }
      }
    }
    const seconds = Math.max(0, (t - born) / SEC - f.myTimeOutOfCoverRampUpPerSecondDelay);
    const ramp = Math.min(seconds * f.myTimeOutOfCoverRampUpPerSecondBaseThreat, f.myTimeOutOfCoverRampUpPerSecondMax);
    const parts = [], totals = [], candidates = [], taunts = [];
    for (const [i, s] of states.entries()) {
      const node = entities[i], g = locationAt(locations[i], t);
      if (s.scripts.length) s.scripts = s.scripts.filter(v => v.expires > t);
      const present = !deadUntil && deployed(locations[i], t) && (!g.decoy || s.scripts.length > 0);
      const base = present ? Math.min(f.myMaxBaseThreat, g.fixed + (g.ramp ? ramp : 0)) : 0;
      const script = s.scripts.reduce((n, v) => n + v.value, 0);
      if (s.scripts.length) taunts[i] = s.scripts.find(v => v.taunt)?.value;
      const action = present ? s.action : 0;
      const total = Math.max(0, base + action + script);
      parts.push([base, action, script]);
      totals.push(total);
      candidates.push(!present || node.down || g.noLos ? 0 : total);
    }
    const next = chooseTarget(candidates, current, multiplier);
    if (current !== next && current >= 0 && next >= 0) switches.push({t, from: current, to: next});
    current = next;
    const last = segments.at(-1);
    if (!last || last.target !== current || last.dead !== !!deadUntil) {
      if (last) last.end = t;
      segments.push({t, end: END, target: current, dead: !!deadUntil});
    }
    frames.push({t, target: current, deadUntil, parts, totals, ramp, taunts, threshold: current < 0 ? 0 : totals[current] * multiplier});
  }
  return {id: enemy.id, multiplier, frames, segments, switches, markers, locations, gains: states.map(s => s.gains)};
}

function summarize(tracks, entities) {
  const stats = entities.map(({id}) => ({id, held: 0, focused: 0, switches: 0, share: 0}));
  let live = 0;
  const periods = tracks.flatMap(track => track.segments).sort((a, b) => a.t - b.t);
  const ends = entities.map(() => 0);
  for (const {t, end, target, dead} of periods) {
    if (!dead) live += end - t;
    if (target < 0) continue;
    stats[target].held += end - t;
    stats[target].focused += Math.max(0, end - Math.max(t, ends[target]));
    ends[target] = Math.max(ends[target], end);
  }
  for (const {switches} of tracks) for (const {to} of switches) stats[to].switches++;
  if (live) for (const s of stats) s.share = s.held / live;
  return {stats, live};
}

export function replay(scene, data, inputs) {
  // Include exact event boundaries between the 100 ms spatial/decay samples. Keep [0, 60s)
  // half-open, including the final left limit for the end-of-playback display.
  const times = new Set([END - 1]);
  for (let t = 0; t < END; t += 100_000) times.add(t);
  for (const d of scene.devices) {
    times.add(us(d.start));
    if (us(d.end) < END) times.add(us(d.end));
  }
  for (const actor of inputs.actors) for (const change of actor.firing) times.add(change.t);
  for (const e of inputs.events) {
    times.add(e.t);
    if (e.expires < END) times.add(e.expires);
  }
  const ticks = [...times].sort((a, b) => a - b);
  const byId = (a, b) => a.id.localeCompare(b.id);
  const entities = [...[...scene.players].sort(byId), ...[...scene.decoys, ...scene.devices].sort(byId)];
  const tracks = scene.enemies.map(e => observer(scene, data, inputs, e, entities, ticks));
  return {tracks, order: entities.map(e => e.id), ...summarize(tracks, entities)};
}
