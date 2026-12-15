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

const shoots = node => !!node?.target && !node.down && node.fire !== 'none';
let mapId = 0;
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
    if (n % major) continue;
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
  const prefix = 'tc-lock-' + ++mapId + '-';
  const map = svg('svg', {class: 'tc-map', role: 'group', tabindex: '0'});
  const floor = svg('g'), world = svg('g', {class: 'tc-world'});
  const rings = svg('g', {class: 'tc-rings'}), links = svg('g', {class: 'tc-links'});
  const clip = svg('svg', {overflow: 'hidden'}, rings, links);
  const actors = svg('g'), nodes = new Map(), orders = svg('g', {class: 'tc-orders'}), defs = svg('defs');
  const aimLine = svg('path', {class: 'tc-aim-line'}), edge = svg('path', {class: 'tc-aim-edge'});
  const arrow = svg('path', {class: 'tc-aim-arrow', d: 'M-3.1-1.5L0 0L-3.1 1.5Z'});
  const aim = svg('g', {class: 'tc-aim'}, edge, aimLine, arrow);
  const guide = svg('path', {class: 'tc-distance-line'});
  const readout = svg('text', {y: .88}), box = svg('rect', {y: -2.35, height: 4.7, rx: .4});
  const ruler = svg('g', {class: 'tc-ruler'}, box, readout);
  clip.append(guide);
  // The shaft passes under nodes. Keep the tip visible even at short distances.
  world.append(clip, aim, orders, actors, ruler);
  map.append(defs, floor, world);
  let size, unit, drag, ticks, px, width, layoutChanged;
  const symbolSize = () => Math.min(unit * .9, px * 3.6);
  // Keep the true anchor for dragging. Only the glyph moves inward at the map boundary.
  function visual(p) {
    const edge = (p.kind ? 8 : 6.5) * symbolSize();
    return {x: clamp(p.x, edge, size - edge), y: clamp(p.y, edge, size - edge)};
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
    const glyph = svg('g', {}, ring, svg('g', {class: 'tc-symbol'}, nodeSymbol(type), content));
    shape.append(title, glyph);
    const item = {shape, title, glyph};
    if (icon) {
      item.status = svg('tspan', {dx: .75});
      glyph.append(svg('text', {class: 'tc-device-label', y: 6.55},
        svg('tspan', {class: 'tc-device-code'}, code(id)), item.status));
    }
    if (type === 'enemy') {
      item.status = svg('text', {class: 'tc-state'});
      glyph.append(item.status);
      item.gradient = svg('linearGradient', {id: prefix + id, gradientUnits: 'userSpaceOnUse'},
        svg('stop', {offset: 0}), svg('stop', {offset: 1, 'stop-opacity': .38}));
      defs.append(item.gradient);
      item.ray = svg('path', {'data-ray': id, stroke: 'url(#' + prefix + id + ')'});
      item.arrow = svg('path', {class: 'tc-lock-tip', d: 'M-2.2-1.1L0 0L-2.2 1.1Z'});
      item.link = svg('g', {}, item.ray, item.arrow);
      links.append(item.link);
    } else {
      item.caption = svg('text', {class: 'tc-counter'});
      item.badge = svg('g', {class: 'tc-watch'}, svg('circle', {r: 1.75}), item.caption);
      glyph.append(item.badge);
      if (type === 'player') item.icons = playerBadges(glyph);
    }
    nodes.set(id, item);
    actors.append(shape);
    shape.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault(); ui.toggleNode(id);
        return;
      }
      const delta = {ArrowUp:[0,1], ArrowDown:[0,-1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[event.key];
      if (!delta || !ui.editable) return;
      event.preventDefault();
      const node = ui.entries[id].node;
      if (ui.selected !== id) ui.choose(id);
      const step = event.shiftKey ? 5 : 1;
      node.x = snapMeter(node.x + step * delta[0]);
      node.y = snapMeter(node.y + step * delta[1]);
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
      map.focus({preventScroll: true});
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

  // Reversing the direction reverses the normal, so a mutual pair is exactly 10 CSS pixels apart.
  function direction(from, to, mutual, reach) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
    const offset = mutual ? 5 * px : 0;
    const x0 = from.x - uy * offset, y0 = from.y + ux * offset;
    const start = Math.min(length * .28, 3 * symbolSize());
    const end = length - Math.min(length * .38, reach);
    const x = x0 + ux * end, y = y0 + uy * end;
    const scale = Math.min(symbolSize(), length / 10);
    const a = x0 + ux * start, b = y0 + uy * start;
    return {x1:a, y1:b, x2:x, y2:y,
      d: 'M' + a + ' ' + b + 'L' + x + ' ' + y,
      tip: translate(x, y) + ' rotate(' + Math.atan2(dy, dx) * 180 / Math.PI + ') scale(' + scale + ')'};
  }

  function attack(entry, b, fraction) {
    const a = entry.node, target = nodes.get(b.id);
    aim.dataset.actor = a.id;
    aim.dataset.target = b.id;
    world.style.setProperty('--entity', entry.color);
    const dest = inside(size, b) ? visual(b) :
      {x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction};
    const line = direction(visual(a), dest, target.ray.dataset.target === a.id, 5.7 * symbolSize());
    edge.setAttribute('d', line.d);
    aimLine.setAttribute('d', line.d);
    arrow.setAttribute('transform', line.tip);
  }

  function layoutOrders() {
    const depth = new Map();
    orders.replaceChildren();
    for (const {node, color} of Object.values(ui.entries)) {
      if (!shoots(node)) continue;
      const enemy = ui.entries[node.target].node;
      if (!inside(size, enemy)) continue;
      const k = depth.get(enemy.id) ?? 0, radius = 21 + 5 * k;
      depth.set(enemy.id, k + 1);
      let d = '';
      for (const x of [-1,1]) for (const y of [-1,1]) {
        d += 'M' + x * (radius - 6) + ' ' + y * radius + 'h' + x * 6 + 'v' + -y * 6;
      }
      const pos = visual(enemy), u = symbolSize() / 3.6;
      const corners = svg('path', {class: 'tc-bracket', d, stroke: color,
        'data-shooter': node.id, 'data-enemy': enemy.id,
        transform: translate(pos.x, pos.y - 3.5 * u) + ' scale(' + u + ')'});
      corners.classList.toggle('active', ui.selected === node.id);
      orders.append(corners);
    }
  }

  function layoutRings() {
    rings.replaceChildren();
    delete rings.dataset.center;
    const entry = ui.entries[ui.selected];
    if (!entry) return;
    const center = entry.type === 'enemy' ? entry : ui.entries[entry.node.target ?? ui.observer];
    const c = center.node;
    rings.dataset.center = c.id;
    rings.setAttribute('transform', translate(c.x, c.y));
    const anchors = rangeAnchors(center.profile.fields);
    const point = entry === center ? referenceNode(ui, entry) : entry.node;
    const range = distance(c, point);
    const lower = anchors.filter(a => a.meters < range).at(-1)?.meters ?? 0;
    const upper = anchors.find(a => a.meters >= range)?.meters ?? size * Math.SQRT2;
    const arc = r => 'M' + -r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + 2*r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2*r + ' 0';
    if (upper > lower) rings.append(svg('path', {class: 'tc-band', 'fill-rule': 'evenodd', d: arc(upper) + (lower ? arc(lower) : '')}));
    for (const {meters: r, label} of anchors) {
      rings.append(svg('circle', {r, 'data-meters': r}));
      for (const angle of [-.8,.8,-2.34,2.34,-.32,.32,1.35,-1.35]) {
        const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
        if (Math.min(c.x+x, size-c.x-x) < 30*px || Math.min(c.y+y, size-c.y-y) < 10*px) continue;
        if (Object.values(ui.entries).some(({node}) =>
          Math.abs(c.x+x-node.x) < 42*px && Math.abs(c.y+y-node.y) < 22*px)) continue;
        rings.append(svg('text', {transform: translate(x, y) + ' scale(' + px + ' ' + -px + ')'}, meters(r) + ' · ' + label));
        break;
      }
    }
  }

  function measure() {
    const entry = ui.entries[drag?.id ?? ui.selected];
    const aiming = shoots(entry?.node) && entry.node.id === ui.selected && inside(size, entry.node);
    const show = aiming || !!drag;
    map.classList.toggle('aiming', aiming);
    ruler.style.display = show ? '' : 'none';
    guide.style.display = show && !aiming ? '' : 'none';
    if (!show) {
      delete aim.dataset.actor;
      delete aim.dataset.target;
      return;
    }
    const a = entry.node, b = referenceNode(ui, entry);
    const m = distance(a, b);
    readout.textContent = meters(m);
    readout.dataset.reference = b.id;
    ruler.style.setProperty('--entity', aiming ? entry.color : 'var(--td2-orange)');
    const scale = px * 4.2;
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
    if (aiming) attack(entry, b, fraction);
    else guide.setAttribute('d', 'M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y);
    // Keep the value next to the order and out of the symbols and their badges.
    const gap = scale * sign * (Math.abs(dx) * half + Math.abs(dy) * 2.35 + (m < 14 * scale ? 7 : 2.5));
    let x, y;
    for (const offset of [gap, -gap, 1.65 * gap, -1.65 * gap, 2.4 * gap, -2.4 * gap]) {
      x = clamp(midX + offset * dx, half * scale, size - half * scale);
      y = clamp(midY + offset * dy, 3 * scale, size - 3 * scale);
      if (!Object.values(ui.entries).some(e =>
        Math.abs(e.node.x - x) < (half + 5) * scale && Math.abs(e.node.y - y) < 7.8 * scale)) break;
    }
    ruler.setAttribute('transform', translate(x, y) + ' scale(' + scale + ' ' + -scale + ')');
  }

  function position() {
    for (const [id, {shape, title, badge, icons, status}] of nodes) {
      const {node, label} = ui.entries[id];
      shape.style.display = inside(size, node) ? '' : 'none';
      const scale = symbolSize(), pos = visual(node);
      shape.setAttribute('transform', translate(node.x, node.y) + ' scale(' + scale + ' ' + -scale + ')');
      nodes.get(id).glyph.setAttribute('transform', translate((pos.x-node.x)/scale, (node.y-pos.y)/scale));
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
    layoutOrders();
    layoutRings();
    alignTicks();
    ui.editor?.sync?.();
    layoutChanged = true;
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
      px = size / (width || 640);
      map.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
      map.setAttribute('aria-label', size + ' 米沙盘。左下角为原点，向右和向上递增。方向键移动 1 米，按住 Shift 移动 5 米。');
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
    position();
    paint(ui.time);
  }

  function paint(t) {
    const watched = new Map();
    const selected = ui.entries[ui.selected]?.node;
    let updateAim = layoutChanged;
    for (const enemy of ui.scene.enemies) {
      const {shape, status, link, ray, arrow} = nodes.get(enemy.id);
      const track = ui.result?.tracks.find(r => r.id === enemy.id);
      const frame = track && atTime(track.frames, t);
      const dead = !!frame?.deadUntil;
      shape.classList.toggle('dead', dead);
      status.textContent = dead ? fmt((frame.deadUntil - t) / 1e6, 1) + 's' : '';
      const target = frame?.target >= 0 ? ui.result.order[frame.target] : null;
      if (target) watched.set(target, (watched.get(target) ?? 0) + 1);
      if (!layoutChanged && ray.getAttribute('data-target') === target) continue;
      if (selected?.target === enemy.id) updateAim = true;
      link.style.display = target && inside(size, enemy) ? '' : 'none';
      if (!target) { ray.removeAttribute('data-target'); continue; }
      const {node, color} = ui.entries[target];
      const mutual = target === ui.selected && shoots(selected) && selected.target === enemy.id;
      const dest = inside(size, node) ? visual(node) : node;
      const line = direction(visual(enemy), dest, mutual, 4.8 * symbolSize());
      link.classList.toggle('dim', !!selected && target !== ui.selected && enemy.id !== ui.selected);
      link.style.setProperty('--entity', color);
      const {gradient} = nodes.get(enemy.id);
      for (const key of ['x1','y1','x2','y2']) gradient.setAttribute(key, line[key]);
      for (const stop of gradient.children) stop.style.stopColor = color;
      ray.setAttribute('d', line.d);
      ray.setAttribute('data-target', target);
      arrow.setAttribute('transform', line.tip);
    }
    if (updateAim) measure();
    layoutChanged = false;
    for (const [id, {shape, status, caption, badge, icons}] of nodes) {
      if (!badge) continue;
      const entry = ui.entries[id];
      badge.style.display = watched.has(id) ? '' : 'none';
      caption.textContent = String(watched.get(id) ?? 0);
      const p = entry.node;
      if (p.kind) {
        const inactive = t < us(p.start) || t >= us(p.end);
        shape.classList.toggle('inactive', inactive);
        status.textContent = t < us(p.start) ? fmt((us(p.start) - t) / 1e6) + 's' :
          inactive ? '结束' : fmt((us(p.end) - t) / 1e6) + 's';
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
      const info = coverModes[p.cover] + (noLos ? ' · 无视线' : exposed ? ' · 暴露 · 有视线' : p.cover === 'peek' ? ' · 缩回 · 有视线' : ' · 有视线');
      if (icons.coverTitle.textContent !== info) icons.coverTitle.textContent = info;
    }
  }
  const observer = new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width || entry.contentRect.width === width) return;
    width = entry.contentRect.width;
    px = size / width;
    position();
    paint(ui.time);
  });
  observer.observe(map);
  return {map, paint, sync, cancelDrag, destroy: () => observer.disconnect(), visible: id => inside(size, ui.entries[id].node)};
}
