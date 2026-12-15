import {el, assetUrl, buildColorValue} from './ui-helpers.mjs';
import {enemyProjection} from '../threat/attributes.mjs';
import {difficulties} from './npc-controls.mjs';

const formatters = [0,1,2,3,4,5,6].map(maximumFractionDigits =>
  new Intl.NumberFormat('zh-CN', {maximumFractionDigits}));
export const fmt = (n, digits = 1) => Number.isFinite(n) ? formatters[digits].format(n) : '—';
export const meters = n => fmt(n, 0) + ' m';
export const signed = n => (n > 0 ? '+' : '') + fmt(n, 3);
export const clock = t => (t / 1e6).toFixed(2) + ' s';
export const code = id => id.toUpperCase();
export const coverModes = {
  out: '平地暴露',
  peek: '半身掩体',
  exposed: '掩体暴露',
  full_cover: '全身掩体',
};
export const coverHints = {
  out: '离开掩体，始终可见。敌人会随时间累加脱离掩体的仇恨。',
  peek: '开火时探头，停火或换弹时缩回。缩回后敌人仍能看见你。',
  exposed: '在掩体内持续露身。即使停火或换弹，仍按暴露计分。',
  full_cover: '开火时探头并恢复视线，停火或换弹时缩回。缩回后敌人看不见你。',
};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const percent = t => (t / 600000) + '%';
export const muted = text => el('span', {className: 'hud-sub'}, text);

export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children.flat());
  return node;
}

export function button(label, onClick, props = {}) {
  return el('button', {type: 'button', className: 'hud-btn hud-btn-sm', onClick, ...props}, label);
}

export function field(label, control) {
  return el('label', {className: 'tc-field'}, el('span', {}, label), control);
}

export function numeric(label, value, min, max, change, step = .1) {
  // A drag can move a coordinate before the next worker reply replaces its editor.
  const current = typeof value === 'function' ? value : () => value;
  const input = el('input', {type: 'number', value: current(), min, max, step, 'aria-label': label,
    onChange() {
      if (!Number.isFinite(input.valueAsNumber)) { input.value = current(); return; }
      const v = clamp(Math.round(input.valueAsNumber / step) * step, min, max);
      input.value = Number(v.toFixed(3));
      // Replacing a focused number input can commit a second change on blur.
      if (input.valueAsNumber === current()) return;
      value = input.valueAsNumber;
      change(value);
    }});
  return field(label, input);
}

export function select(label, value, choices, change, props = {}) {
  const menu = el('select', {'aria-label': label, ...props, onChange: () => change(menu.value)},
    ...choices.map(([k, title]) => el('option', {value: k, selected: String(k) === String(value)}, title)));
  return field(label, menu);
}

export function toggle(label, value, change) {
  const box = el('input', {type: 'checkbox', checked: value, onChange: () => change(box.checked)});
  return el('label', {className: 'tc-toggle'}, box, label);
}

export function timeAxis() {
  return el('div', {className: 'tc-axis'}, ...[0,10,20,30,40,50,60].map(n =>
    el('span', {style: {left: n / 60 * 100 + '%'}}, n + (n === 60 ? ' s' : ''))));
}

export function head(title, ...extras) {
  return el('div', {className: 'hud-sec-head'}, el('h2', {className: 'hud-sec-title'}, title), ...extras);
}

export const enemyName = row => ({thrower: '投掷兵', melee: '近战肉盾'})[row.archetype] ?? row.name;
export const deviceNames = {decoy: '诱饵', turret: '突击机枪塔', drone: '前锋无人机'};
export const tierName = tier => tier === 7 ? '超载' : tier + ' 阶';
export const difficultyOptions = difficulties.map(([id, label]) => [id, id === 1 ? '普通' : label]);
export const visibilityLabel = obscured => obscured ? '被遮挡' : '可见';

export function describeEntities(ui) {
  const {scene, state, data} = ui;
  const entries = {};
  scene.players.forEach((node, i) => {
    const build = state.config.builds[i];
    entries[node.id] = {node, label: build.id, color: buildColorValue(build, i), type: 'player', index: i};
  });
  const decoys = ['var(--series-2)', '#a3c7ff', '#e9afef', '#c2d7aa'];
  // Preserve the colours of surviving devices even if the first free number is reused.
  const palette = ['var(--series-6)', 'var(--series-7)', '#acb4ff', '#b3e65c',
    '#63d4ff', '#ff9ea7', '#d492ff', '#80efb7'];
  const retained = new Set(scene.devices.map(d => ui.entries?.[d.id]?.color));
  const free = palette.filter(color => !retained.has(color));
  for (const node of [...scene.decoys, ...scene.devices]) {
    const type = node.kind;
    const color = type === 'decoy' ? decoys[Number(node.id[1]) - 1] : ui.entries?.[node.id]?.color ?? free.shift();
    entries[node.id] = {node, label: deviceNames[type] + ' · ' + tierName(node.tier),
      color, type, icon: assetUrl(state.manifest.deployments[type])};
  }
  for (const node of scene.enemies) {
    const target = enemyProjection(data, node, scene.players.length);
    entries[node.id] = {node, profile: target.profile, label: enemyName(target), color: 'var(--td2-white-tusk)', type: 'enemy'};
  }
  return entries;
}

export function deploymentIcon(entity) {
  return entity.icon && el('img', {className: 'tc-skill-icon', src: entity.icon, alt: '', draggable: false});
}

export function tag(entity, full = true) {
  return el('span', {className: 'tc-tag', title: entity.label, style: {'--entity': entity.color}},
    el('b', {}, code(entity.node.id)), full && el('span', {}, entity.label));
}

export function values(values, className = 'tc-values') {
  return el('div', {className}, ...values.map(([label, value]) =>
    el('div', {}, el('span', {}, label), el('b', {}, String(value)))));
}

export function sheetValues(s) {
  return values([['W · 武器', fmt(s.inputs.W, 4)], ['B · 单发', fmt(s.B, 4)],
    ['D · 伤害', '×' + fmt(s.D, 4)], ['G · 总生成', '×' + fmt(s.G, 4)]]);
}

export function eventLabel(e) {
  switch (e.type) {
    case 'weapon.fire': return '开火';
    case 'damage.resolved': return '伤害结算';
    case 'target.death': return '击杀';
    case 'target.spawn': return e.life ? '复活' : '出现';
    case 'reload.start': return '换弹开始';
    case 'reload.round': return '逐发装填';
    case 'reload.complete': return '换弹完成';
    case 'threat.action': return e.action === 'taunt' ? '蚊子之歌' : '扰乱修正';
    case 'script.decoy': return '诱饵注入';
    case 'status.change': return '蚊子叠层';
    case 'actor.action': return '拔出' + e.weapon;
    case 'effect.state': return e.stacks ? '扰乱生效' : '扰乱结束';
    case 'switch': return '转火';
    case 'decay': return '行动开始衰减';
    case 'ally.death': return code(e.ally) + ' 阵亡 · 友军死亡输入 ' + signed(e.delta);
    default: return e.type;
  }
}

export function markers(ui, observer) {
  // Weapon windows and reloads also affect the other enemies' ally-damage input.
  const events = ui.result.inputs.events.filter(e =>
    ['reload.start','reload.complete','effect.state','actor.action'].includes(e.type) ||
    (!observer || e.enemy === observer) && (e.type === 'target.death' || e.type === 'script.decoy' ||
      e.type === 'target.spawn' && e.life || e.action === 'taunt'));
  for (const track of ui.result.tracks) {
    if (observer && observer !== track.id) continue;
    events.push(...track.markers);
    events.push(...track.switches.map(s => ({type: 'switch', t: s.t, enemy: track.id, actor: ui.result.order[s.to]})));
  }
  return events.sort((a, b) => a.t - b.t);
}

export function markerColor(ui, e) {
  if (e.type === 'switch') return 'var(--td2-orange)';
  if (e.type === 'target.death' || e.type === 'ally.death') return 'var(--td2-ink)';
  if (e.type === 'decay') return 'var(--td2-core-blue)';
  return ui.entries[e.actor]?.color ?? 'var(--td2-ink-muted)';
}
