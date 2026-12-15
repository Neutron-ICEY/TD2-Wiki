import {check, integer, number} from '../contracts.mjs';

export const END = 60_000_000;
export const MAX_DEVICES = 8;
export const SEC = 1_000_000;
export const us = seconds => Math.round(seconds * SEC);
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// These are scene assumptions. Actual exposure follows the shared combat clock.
export function coverState({cover: mode, down, obscured}, firing) {
  if (down) return {noLos: !!obscured, exposed: false};
  return {noLos: mode === 'full_cover' && !firing,
    exposed: mode === 'exposed' || (mode === 'peek' || mode === 'full_cover') && firing};
}

export function availableId(prefix, list, limit = 4) {
  for (let i = 1; i <= limit; i++) if (!list.some(row => row.id === prefix + i)) return prefix + i;
  throw new RangeError('最多 ' + limit + ' 个实体');
}

// Prefer the 40 m field for additions. Manual placement can still overlap other nodes.
function placement(scene, x, y) {
  const occupied = [...scene.players, ...scene.decoys, ...scene.devices, ...scene.enemies];
  const preferred = {x, y};
  const clear = (point, gap = 10) => occupied.every(n => distance(n, point) >= gap);
  if (clear(preferred)) return preferred;
  for (const size of [40, 80]) {
    // Leave room for the number and timer once the initial field fills up.
    const gap = size === 40 ? 10 : 14;
    let nearest;
    for (let x = 3; x <= size - 3; x++) for (let y = 3; y <= size - 3; y++) {
      const p = {x, y};
      if (clear(p, gap) && (!nearest || distance(p, preferred) < distance(nearest, preferred))) nearest = p;
    }
    if (nearest) return nearest;
  }
  return preferred;
}

export function newEnemy(scene) {
  const id = availableId('e', scene.enemies), i = Number(id[1]) - 1;
  return {id, ...placement(scene, [5,34,20,25][i], [34,30,36,19][i]),
    archetype: ['assault','rusher','sniper','thrower'][i], difficulty: 4, role: 'None', cover: false};
}

export function newPlayer(scene) {
  const id = availableId('p', scene.players), i = Number(id[1]) - 1;
  return {id, ...placement(scene, [7,34,16,24][i], [7,6,2,8][i]),
    target: scene.enemies[i % scene.enemies.length].id,
    cover: 'out', down: false, obscured: false, fire: 'continuous', burst: 3, pause: 3,
    start: 0, end: 60, pandora: {holstered: 0, elapsed: 0, draw: null}};
}

const devicePrefixes = {turret: 't', drone: 'u'};

export function newDecoy(scene, owner) {
  check(scene.players.some(p => p.id === owner?.id), '诱饵缺少部署者');
  check(!scene.decoys.some(d => d.owner === owner.id), '同一玩家只能放置一个诱饵');
  const id = availableId('d', scene.decoys), i = Number(id[1]) - 1;
  return {id, kind: 'decoy', owner: owner.id, tier: 6, start: 8, end: 24,
    ...placement(scene, [12,35,4,15][i], [24,17,17,14][i])};
}

export function newDevice(scene, kind, target = scene.enemies[0].id) {
  check(Object.hasOwn(devicePrefixes, kind), '部署物类型无效');
  check(scene.devices.length < MAX_DEVICES, '机枪塔和无人机合计最多 ' + MAX_DEVICES + ' 个');
  const id = availableId(devicePrefixes[kind], scene.devices, MAX_DEVICES);
  return {id, kind, target, tier: 6, start: 0, end: 60,
    ...placement(scene, kind === 'turret' ? 35 : 14, 16)};
}

// A separate modeling assumption, not a BT:Shoot parameter or an observed cooldown.
export const DEVICE_PAUSE = .5;
export function deviceTiming(cadence) {
  const midpoint = ([lo, hi]) => (lo + hi) / 2;
  return {burst: midpoint(cadence.burst), aim: midpoint(cadence.aim)};
}

export function makeScene() {
  const scene = {life: 'infinite', respawn: 4, players: [], enemies: [], decoys: [], devices: [],
    model: {distance: 'linear', bullets: 'round', damage: 'percent', decay: 'auto', transfer: 'damage-only', protection: true}};
  for (let i = 0; i < 4; i++) scene.enemies.push(newEnemy(scene));
  for (let i = 0; i < 2; i++) scene.players.push(newPlayer(scene));
  scene.decoys.push(newDecoy(scene, scene.players[0]));
  return scene;
}

export function validateScene(scene, data, builds) {
  const {players, enemies, decoys, devices, life, respawn, model} = scene;
  check(['infinite','health'].includes(life), '目标血量模式无效');
  number(respawn, '复活延迟', 0.1, 60);
  integer(players.length, '配装数量', 1, 4);
  check(players.length === builds.length, '实体与配装数量不一致');
  integer(enemies.length, '敌人数量', 1, 4);
  integer(decoys.length, '诱饵数量', 0, players.length);
  integer(devices.length, '机枪塔与无人机总数', 0, MAX_DEVICES);
  for (const [group, prefix] of [[players, 'p'], [enemies, 'e'], [decoys, 'd'], [devices, null]]) {
    check(new Set(group.map(n => n.id)).size === group.length, '实体编号冲突');
    for (const node of group) {
      const key = prefix ?? devicePrefixes[node.kind];
      const limit = prefix ? 4 : MAX_DEVICES;
      check(key && node.id?.[0] === key && /^[a-z][1-9]$/.test(node.id) && +node.id[1] <= limit, '实体编号或类型无效');
    }
  }
  for (const node of [...players, ...decoys, ...devices, ...enemies]) {
    integer(node.x, '横坐标', 0, 80);
    integer(node.y, '纵坐标', 0, 80);
  }
  for (const node of enemies) {
    integer(node.difficulty, '敌人难度', 1, 6);
  }
  for (const node of [...players, ...devices]) {
    check(enemies.some(e => e.id === node.target), '没有指定攻击目标');
  }
  for (const p of players) {
    check(['none','continuous','burst'].includes(p.fire), '开火模式无效');
    if (p.fire === 'burst') {
      integer(p.burst, '每轮开火时长', 1, 60);
      integer(p.pause, '每轮停火时长', 1, 60);
    }
    check(typeof p.down === 'boolean' && typeof p.obscured === 'boolean', '倒地状态无效');
    check(['out','peek','exposed','full_cover'].includes(p.cover), '掩体状态无效');
    if (p.fire !== 'none') {
      integer(p.start, '开火开始时间', 0, 59);
      integer(p.end, '开火结束时间', p.start + 1, 60);
    }
    if (p.pandora.draw != null) number(p.pandora.draw, '拔出时刻', 0, 59.9);
    number(p.pandora.holstered, '收起时长', 0, 60);
    number(p.pandora.elapsed, '拔出时长', 0, 60);
  }
  check(new Set(decoys.map(d => d.owner)).size === decoys.length, '同一玩家只能放置一个诱饵');
  for (const d of decoys) {
    check(d.kind === 'decoy' && players.some(p => p.id === d.owner), '诱饵缺少部署者');
  }
  for (const d of [...decoys, ...devices]) {
    number(d.start, '部署时间', 0, 59.9);
    number(d.end, '结束时间', 0.1, 60);
    check(us(d.end) > us(d.start), '结束时间应晚于部署时间');
    const def = d.kind === 'decoy' ? data.decoy : data.devices[d.kind];
    integer(d.tier, '技能分阶', 0, def.tiers.length - 1);
  }
  check(['linear','step'].includes(model.distance) && ['round','pellet','none'].includes(model.bullets) &&
    ['percent','fraction','none'].includes(model.damage) && ['auto','none'].includes(model.decay) &&
    ['off','damage-only'].includes(model.transfer) && typeof model.protection === 'boolean', '未知推演策略');
}

// Values at any seek position are the last committed sample at or before the cursor.
export function atTime(rows, t) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return rows[lo - 1];
}
