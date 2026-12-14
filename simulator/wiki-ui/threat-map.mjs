import {atTime, coverState, distance, us} from '../threat/scene.mjs';
import {rangeAnchors} from '../threat/attributes.mjs';
import {clamp, code, coverModes, fmt, meters, svg, visibilityLabel} from './threat-ui.mjs';

const translate = (x, y) => 'translate(' + x + ' ' + y + ')';
const inside = (size, p) => p.x >= 0 && p.x <= size && p.y >= 0 && p.y <= size;

export function snapMeter(value, size = 80) {
  return clamp(Math.round(value), 0, size);
}

function referenceNode(ui, entry) {
  if (entry.type === 'enemy') return ui.scene.players[ui.state.activeBuildIndex];
  return ui.entries[entry.node.target ?? ui.observer].node;
}

// The frame and labels stay upright. Only the world layer maps (0, 0) to the lower left.
function grid(size) {
  const lines = [], ticks = [], step = size === 40 ? 1 : 5, major = size / 8;
  function mark(axis, n, x, y) {
    const label = svg('text', {'data-axis': axis, x, y}, n + (n === size && axis === 'x' ? ' m' : ''));
    ticks.push({label, x, y});
  }
  for (let n = 0; n <= size; n += step) {
    const m = n * 80 / size;
    lines.push(svg('path', {d: 'M' + m + ' 0V80M0 ' + (80 - m) + 'H80', class: n % major ? 'fine' : 'major'}));
    if (n % (2 * major)) continue;
    // One zero serves both axes. All numerals sit inside the playable square.
    if (!n) mark('x y', 0, 2.3, 78.4);
    else {
      mark('x', n, n === size ? 76 : m, 78.4);
      mark('y', n, 2.3, Math.max(2.8, 80 - m + .65));
    }
  }
  return {layer: svg('g', {class: 'tc-grid'}, ...lines, ...ticks.map(t => t.label)), ticks};
}

function nodeSymbol(type, outer = false) {
  // Vertices (±√3 r, -r), (0, 2r) keep the incenter on the world coordinate.
  if (type === 'enemy') return svg('polygon', {points: outer ?
    '-5.46,-3.15 5.46,-3.15 0,6.3' : '-4.16,-2.4 4.16,-2.4 0,4.8'});
  if (type === 'player') return svg('circle', {r: 3.15});
  return svg('rect', {x: -3.4, y: -3.4, width: 6.8, height: 6.8});
}

function playerBadges(shape) {
  const tile = () => svg('rect', {x: -1.88, y: -1.88, width: 3.76, height: 3.76, rx: .55});
  const fireTitle = svg('title'), coverTitle = svg('title');
  const fire = svg('g', {class: 'tc-fire'}, fireTitle, tile(),
    svg('path', {class: 'tc-flash', transform: 'scale(.0195)',
      d: 'M-66 0L-2-13L-38-47L25-34L5-81L59-42L66-14H34L54 0L34 14H66L59 42L5 81L25 34L-38 47L-2 13Z'}),
    svg('path', {class: 'tc-slash', d: 'M-1.48 1.5L1.48-1.5'}));
  const cover = svg('g', {class: 'tc-cover'}, coverTitle, tile(),
    svg('path', {class: 'tc-shield', d: 'M-1.22-1.08L0-1.4L1.22-1.08V.08Q1.2.94 0 1.45Q-1.2.94-1.22.08Z'}),
    svg('path', {class: 'tc-blocked', d: 'M-.9-.38H.9V.22H-.9Z'}),
    svg('path', {class: 'tc-slash', d: 'M-1.48 1.5L1.48-1.5'}));
  const downTitle = svg('title');
  const down = svg('g', {class: 'tc-down'}, downTitle, tile(),
    svg('path', {d: 'M-.42-1.31H.42V-.42H1.31V.42H.42V1.31H-.42V.42H-1.31V-.42H-.42Z'}));
  shape.append(fire, cover, down);
  return {fire, fireTitle, cover, coverTitle, down, downTitle};
}

export function createMap(ui) {
  const map = svg('svg', {class: 'tc-map', role: 'group'});
  const floor = svg('g'), world = svg('g', {class: 'tc-world'});
  const rings = svg('g', {class: 'tc-rings'}), links = svg('g', {class: 'tc-links'});
  const clip = svg('svg', {overflow: 'hidden'}, rings, links);
  const actors = svg('g'), nodes = new Map();
  const aimLine = svg('path', {class: 'tc-aim-line'}), edge = svg('path', {class: 'tc-aim-edge'});
  const arrow = svg('path', {class: 'tc-aim-arrow', d: 'M-2.9-1.6L.2 0L-2.9 1.6L-2.25 0Z'});
  const reticle = svg('g', {class: 'tc-reticle'}, svg('circle', {r: 5.45}),
    svg('path', {d: 'M-6.4 0H-4.75M4.75 0H6.4M0-6.4V-4.75M0 4.75V6.4'}));
  const aim = svg('g', {class: 'tc-aim'}, edge, aimLine, reticle);
  const guide = svg('path', {class: 'tc-distance-line'});
  const readout = svg('text', {y: .88}), box = svg('rect', {y: -2.35, height: 4.7, rx: .4});
  const ruler = svg('g', {class: 'tc-ruler'}, box, readout);
  clip.append(guide);
  // The shaft passes under nodes. Keep the tip visible even at short distances.
  world.append(clip, aim, actors, arrow, ruler);
  map.append(floor, world);
  let size, unit, drag, ticks;

  // Allow the full ring and badges to fit at an edge without reserving a wide border everywhere.
  function symbolSize(p) {
    const clearance = Math.min(p.x, p.y, size - p.x, size - p.y);
    const extent = p.kind ? 7.7 : 6.8;
    return Math.min(.9 * unit, (4 * unit + Math.max(0, clearance)) / extent);
  }

  function alignTicks() {
    const points = Object.values(ui.entries).map(e => e.node).filter(p => inside(size, p));
    for (const {label, x, y} of ticks) {
      const crowded = points.some(p => Math.abs(p.x / unit - x) < 8 && Math.abs(80 - p.y / unit - y) < 7);
      // Keep the tick on its grid line. Hiding it temporarily is safer than moving it.
      label.style.visibility = crowded ? 'hidden' : '';
    }
  }
  for (const [id, {type, icon}] of Object.entries(ui.entries)) {
    const shape = svg('g', {class: 'tc-node ' + type, 'data-node': id, tabindex: '0', role: 'button'});
    const title = svg('title');
    const ring = nodeSymbol(type, true);
    ring.setAttribute('class', 'tc-ring');
    if (type !== 'enemy') ring.setAttribute('transform', 'scale(1.26)');
    const content = icon
      ? svg('image', {href: icon, x: -2.8, y: -2.8, width: 5.6, height: 5.6, preserveAspectRatio: 'xMidYMid meet'})
      : svg('text', {y: .78}, code(id));
    shape.append(title, ring, svg('g', {class: 'tc-symbol'}, nodeSymbol(type), content));
    const item = {shape, title};
    if (icon) {
      item.status = svg('tspan', {dx: .75});
      shape.append(svg('text', {class: 'tc-device-label', y: 6.55},
        svg('tspan', {class: 'tc-device-code'}, code(id)), item.status));
    }
    if (type === 'enemy') {
      item.status = svg('text', {class: 'tc-state'});
      shape.append(item.status);
      item.ray = svg('path', {'data-ray': id});
      item.arrow = svg('path', {d: 'M-1.4 -1.1L.75 0L-1.4 1.1Z'});
      item.link = svg('g', {}, item.ray, item.arrow);
      links.append(item.link);
    } else {
      item.caption = svg('text', {class: 'tc-counter'});
      item.badge = svg('g', {class: 'tc-watch'}, svg('circle', {r: 1.75}), item.caption);
      shape.append(item.badge);
      if (type === 'player') item.icons = playerBadges(shape);
    }
    nodes.set(id, item);
    actors.append(shape);
    shape.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault(); ui.toggleNode(id);
        return;
      }
      const delta = {ArrowUp:[0,1], ArrowDown:[0,-1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[event.key];
      if (!delta || !ui.editable) return;
      event.preventDefault();
      const node = ui.entries[id].node;
      if (ui.selected !== id) ui.choose(id);
      node.x = snapMeter(node.x + delta[0]);
      node.y = snapMeter(node.y + delta[1]);
      ui.commit();
    });
  }

  function coords(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(world.getScreenCTM().inverse());
  }
  map.addEventListener('pointerdown', event => {
    const target = event.target.closest('[data-node]');
    if (drag || event.button !== 0 || !ui.editable) return;
    if (!target) {
      if (ui.selected) ui.choose(null);
      return;
    }
    event.preventDefault();
    ui.pause();
    const id = target.dataset.node;
    const node = ui.entries[id].node, pos = coords(event);
    drag = {id, pointer: event.pointerId, selected: ui.selected === id,
      clientX: event.clientX, clientY: event.clientY,
      dx: pos.x - node.x, dy: pos.y - node.y,
      initial: {x: node.x, y: node.y}};
    map.setPointerCapture(event.pointerId);
    target.focus({preventScroll: true});
    if (!drag.selected) ui.choose(id);
    position();
  });
  map.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 2) return;
    drag.moved = true;
    map.classList.add('dragging');
    const point = coords(event), node = ui.entries[drag.id].node;
    node.x = snapMeter(point.x - drag.dx, size);
    node.y = snapMeter(point.y - drag.dy, size);
    position();
    paint(ui.time);
  });
  function release(event) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const {initial, id, moved, selected} = drag;
    drag = null;
    map.classList.remove('dragging');
    const node = ui.entries[id].node;
    if (event.type !== 'pointerup') {
      node.x = initial.x; node.y = initial.y;
    } else if (selected && !moved) {
      ui.choose(null);
      return;
    }
    position(); paint(ui.time);
    if (node.x !== initial.x || node.y !== initial.y) ui.commit();
    else if (node.target && !inside(size, ui.entries[node.target].node)) ui.choose(id);
  }
  function cancelDrag() {
    if (!drag) return;
    const pointerId = drag.pointer;
    release({type: 'pointercancel', pointerId});
    if (map.hasPointerCapture(pointerId)) map.releasePointerCapture(pointerId);
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) map.addEventListener(type, release);
  map.addEventListener('click', event => {
    if (event.detail === 0) {
      const id = event.target.closest('[data-node]')?.dataset.node;
      if (id) ui.toggleNode(id);
      else if (ui.selected) ui.choose(null);
    }
  });

  function attack(entry, b, angle, length) {
    const a = entry.node;
    aim.dataset.actor = a.id;
    aim.dataset.target = b.id;
    world.style.setProperty('--entity', entry.color);
    const inView = inside(size, b);
    reticle.style.display = inView ? '' : 'none';
    reticle.setAttribute('transform', translate(b.x, b.y) + ' scale(' + symbolSize(b) + ')');
    const reach = length - Math.min(inView ? 5.95 * symbolSize(b) : .45 * unit, .38 * length);
    const x = a.x + reach * Math.cos(angle), y = a.y + reach * Math.sin(angle);
    const path = 'M' + a.x + ' ' + a.y + 'L' + x + ' ' + y;
    edge.setAttribute('d', path);
    aimLine.setAttribute('d', path);
    const scale = Math.min(unit, length / 12);
    arrow.setAttribute('transform', translate(x, y) + ' rotate(' + angle * 180 / Math.PI + ') scale(' + scale + ')');
  }

  function measure() {
    const entry = ui.entries[drag?.id ?? ui.selected];
    const aiming = !!entry?.node.target && !entry.node.down && entry.node.id === ui.selected && inside(size, entry.node);
    const show = aiming || !!drag;
    map.classList.toggle('aiming', aiming);
    ruler.style.display = show ? '' : 'none';
    guide.style.display = show && !aiming ? '' : 'none';
    if (!show) return;
    const a = entry.node, b = referenceNode(ui, entry);
    const m = distance(a, b);
    readout.textContent = meters(m);
    readout.dataset.reference = b.id;
    ruler.style.setProperty('--entity', aiming ? entry.color : 'var(--td2-orange)');
    const half = 1.55 + readout.textContent.length * .8;
    box.setAttribute('x', -half);
    box.setAttribute('width', 2 * half);
    // A manual zoom can put the target beyond the top or right edge.
    const fraction = Math.min(b.x > size ? (size - a.x) / (b.x - a.x) : 1,
      b.y > size ? (size - a.y) / (b.y - a.y) : 1);
    const midX = a.x + (b.x - a.x) * fraction / 2, midY = a.y + (b.y - a.y) * fraction / 2;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const dx = Math.sin(angle), dy = -Math.cos(angle);
    const sign = (midX - size / 2) * dx + (midY - size / 2) * dy > 0 ? -1 : 1;
    if (aiming) attack(entry, b, angle, m * fraction);
    else guide.setAttribute('d', 'M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y);
    // Keep the value next to the order and out of the symbols and their badges.
    const gap = unit * sign * (Math.abs(dx) * half + Math.abs(dy) * 2.35 + (m < 14 * unit ? 7 : 1.5));
    let x, y;
    for (const offset of [gap, -gap, 1.65 * gap, -1.65 * gap, 2.4 * gap, -2.4 * gap]) {
      x = clamp(midX + offset * dx, half * unit, size - half * unit);
      y = clamp(midY + offset * dy, 3 * unit, size - 3 * unit);
      if (!Object.values(ui.entries).some(e =>
        Math.abs(e.node.x - x) < (half + 5) * unit && Math.abs(e.node.y - y) < 7.8 * unit)) break;
    }
    ruler.setAttribute('transform', translate(x, y) + ' scale(' + unit + ' ' + -unit + ')');
  }

  function position() {
    for (const [id, {shape, title, badge, icons, status}] of nodes) {
      const {node, label} = ui.entries[id];
      shape.style.display = inside(size, node) ? '' : 'none';
      const scale = symbolSize(node);
      shape.setAttribute('transform', translate(node.x, node.y) + ' scale(' + scale + ' ' + -scale + ')');
      title.textContent = code(id) + ' · ' + label + ' · (' + node.x + ', ' + node.y + ') m' +
        (node.kind ? ' · ' + node.start + ' s 部署' : '') +
        (node.kind && node.target ? ' · 目标 ' + code(node.target) : '') +
        (icons ? node.down ? ' · 倒地 · ' + visibilityLabel(node.obscured) : ' · ' + coverModes[node.cover] + ' · 目标 ' + code(node.target) : '');
      shape.setAttribute('aria-label', title.textContent);
      shape.setAttribute('aria-pressed', String(id === ui.selected));
      shape.classList.toggle('observing', ui.observer === id);
      const side = node.x > size - 5 * unit ? -1 : 1;
      badge?.setAttribute('transform', translate(side * 3.22, -3.22));
      if (icons) {
        icons.fire.setAttribute('transform', translate(side * 3.5, 3.46));
        icons.cover.setAttribute('transform', translate(-side * 3.5, 3.46));
        icons.down.setAttribute('transform', translate(-side * 3.22, -3.22));
      }
      if (status && !node.kind) status.setAttribute('y', node.y < 9 * unit ? -5 : 9);
    }
    const center = ui.entries[rings.dataset.center]?.node;
    if (center) rings.setAttribute('transform', translate(center.x, center.y));
    alignTicks();
    ui.editor?.sync?.();
    measure();
  }

  function sync(zoom) {
    const focus = ui.entries[ui.selected];
    if (zoom) ui.viewSize = zoom;
    // Keep the pointer's world transform stable until the drag ends.
    else if (focus && !drag && (!inside(ui.viewSize, focus.node) ||
      focus.node.target && !inside(ui.viewSize, referenceNode(ui, focus)))) ui.viewSize = 80;
    if (size !== ui.viewSize) {
      size = ui.viewSize;
      unit = size / 80;
      map.setAttribute('viewBox', [-4 * unit, -4 * unit, 88 * unit, 88 * unit].join(' '));
      map.setAttribute('aria-label', size + ' 米沙盘。左下角为原点，向右和向上递增。拖动节点或用方向键移动，步长 1 米。');
      map.dataset.size = size;
      floor.setAttribute('transform', 'scale(' + unit + ')');
      const next = grid(size);
      ticks = next.ticks;
      floor.replaceChildren(svg('rect', {width: 80, height: 80, class: 'tc-floor'}), next.layer);
      world.setAttribute('transform', translate(0, size) + ' scale(1 -1)');
      clip.setAttribute('width', size);
      clip.setAttribute('height', size);
    }
    for (const [id, item] of nodes) {
      const entry = ui.entries[id];
      item.shape.style.setProperty('--entity', entry.color);
      if (item.icons) {
        if (entry.node.down) {
          delete item.shape.dataset.cover;
          item.icons.downTitle.textContent = '倒地 · ' + visibilityLabel(entry.node.obscured);
        } else item.shape.dataset.cover = entry.node.cover;
      }
    }
    const center = ui.entries[focus?.node.target ?? ui.observer];
    rings.dataset.center = center.node.id;
    rings.replaceChildren(...(ui.ranges ? rangeAnchors(center.profile.fields).map(({meters}) =>
      svg('circle', {r: meters, 'data-meters': meters})) : []));
    position();
    paint(ui.time);
  }

  function paint(t) {
    const watched = new Map();
    for (const enemy of ui.scene.enemies) {
      const {shape, status, link, ray, arrow} = nodes.get(enemy.id);
      const track = ui.result?.tracks.find(r => r.id === enemy.id);
      const frame = track && atTime(track.frames, t);
      const dead = !!frame?.deadUntil;
      shape.classList.toggle('dead', dead);
      status.textContent = dead ? fmt((frame.deadUntil - t) / 1e6, 1) + 's' : '';
      const target = frame?.target >= 0 ? ui.result.order[frame.target] : null;
      link.style.display = target ? '' : 'none';
      if (!target) { ray.removeAttribute('data-target'); continue; }
      watched.set(target, (watched.get(target) ?? 0) + 1);
      const {node, color} = ui.entries[target];
      const a = Math.atan2(node.y - enemy.y, node.x - enemy.x);
      const gap = Math.min(4.8 * symbolSize(node), distance(enemy, node));
      const x = node.x - gap * Math.cos(a), y = node.y - gap * Math.sin(a);
      link.style.setProperty('--entity', color);
      ray.setAttribute('d', 'M' + enemy.x + ' ' + enemy.y + 'L' + x + ' ' + y);
      ray.setAttribute('data-target', target);
      arrow.setAttribute('transform', translate(x, y) + ' rotate(' + a * 180 / Math.PI + ') scale(' + unit + ')');
    }
    for (const [id, {shape, status, caption, badge, icons}] of nodes) {
      if (!badge) continue;
      const entry = ui.entries[id];
      badge.style.display = watched.has(id) ? '' : 'none';
      caption.textContent = String(watched.get(id) ?? 0);
      const p = entry.node;
      if (p.kind) {
        const inactive = t < us(p.start) || t >= us(p.end);
        shape.classList.toggle('inactive', inactive);
        status.textContent = t < us(p.start) ? fmt((us(p.start) - t) / 1e6) + 's' : inactive ? '结束' : '';
        continue;
      }
      const actor = ui.result?.inputs.actors.find(a => a.id === id);
      const firing = !p.down && actor && atTime(actor.firing, t).active;
      const {noLos, exposed} = coverState(p, firing);
      shape.classList.toggle('exposed', !!exposed);
      shape.classList.toggle('no-los', !!noLos);
      const state = p.down ? 'down' : firing ? 'firing' : 'idle';
      if (shape.dataset.state !== state) shape.dataset.state = state;
      if (p.down) continue;
      const fireLabel = p.fire === 'none' ? '禁止开火' : firing ? '开火中' : '停火中';
      if (icons.fireTitle.textContent !== fireLabel) icons.fireTitle.textContent = fireLabel;
      const info = p.cover === 'full_cover' && exposed ? '全身掩体 · 开火探头 · 有视线' :
        p.cover === 'peek' ? coverModes.peek + (exposed ? ' · 暴露' : ' · 隐藏') : coverModes[p.cover];
      if (icons.coverTitle.textContent !== info) icons.coverTitle.textContent = info;
    }
  }
  return {map, paint, position, sync, cancelDrag, visible: id => inside(size, ui.entries[id].node)};
}
