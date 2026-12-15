import {el} from './ui-helpers.mjs';
import {explain} from '../threat/replay.mjs';
import {END, SEC, atTime} from '../threat/scene.mjs';
import {button, clock, code, eventLabel, fmt, head, markerColor, markers, muted, percent, svg, tag, timeAxis} from './threat-ui.mjs';

const totalFormat = new Intl.NumberFormat('zh-CN', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const duration = t => (t / SEC).toFixed(1) + ' s';

function overview(ui) {
  const {entries, result} = ui, cursors = [];
  const cards = el('div', {className: 'tc-kpis'},
    el('div', {className: 'tc-columns'}, ...['对象','累计锁定','占比','转火','净锁定'].map(text => el('span', {}, text))));
  for (const {id, held, share, focused, switches} of result.stats) {
    const entry = entries[id];
    cards.append(el('article', {style: {'--entity': entry.color}, dataset: {kpi: id}},
      tag(entry), el('div', {className: 'tc-measure'},
        el('b', {title: '累计锁定时长，按每个敌人分别计时，可超过 60 秒。'}, duration(held)),
        el('div', {className: 'tc-meter'}, el('i', {style: {width: share * 100 + '%'}})),
        el('span', {title: '累计锁定时长 ÷ 所有敌人的存活总时长（' + duration(result.live) + '）'}, fmt(share * 100) + '%')),
      el('div', {className: 'hud-sub'},
        el('span', {title: '转火到该目标的次数，不含首次锁定和复活后首次锁定。'}, String(switches)),
        el('span', {title: '同时被多个敌人锁定的时间只计一次。'}, duration(focused)))));
  }
  const gantt = el('div', {className: 'tc-gantt'});
  for (const track of result.tracks) {
    const id = track.id;
    const bar = el('div', {className: 'tc-bar', dataset: {gantt: id}});
    for (const [index, seg] of track.segments.entries()) {
      const entry = entries[result.order[seg.target]];
      const title = code(id) + ' · ' + clock(seg.t) + ' – ' + clock(seg.end) + ' · ' +
        (seg.dead ? '阵亡' : entry ? code(entry.node.id) + ' ' + entry.label : '无目标');
      bar.append(button(entry ? code(entry.node.id) : '', () => ui.jump(seg.t, id), {title, 'aria-label': title, tabIndex: index ? -1 : 0,
        className: 'tc-period' + (seg.dead ? ' dead' : ''), dataset: {start: seg.t, end: seg.end,
          target: entry?.node.id ?? (seg.dead ? 'dead' : 'none')},
        style: {left: percent(seg.t), width: percent(seg.end - seg.t), backgroundColor: entry?.color}}));
    }
    // One Tab stop per track. Arrow keys reach every segment, including very short ones.
    bar.addEventListener('focusin', ({target}) => {
      for (const button of bar.querySelectorAll('button')) button.tabIndex = button === target ? 0 : -1;
    });
    bar.addEventListener('keydown', event => {
      const {target, key} = event;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
      event.preventDefault();
      const next = key === 'ArrowLeft' ? target.previousElementSibling : target.nextElementSibling;
      if (next?.matches('button')) next.focus({preventScroll: true});
    });
    const cursor = el('i', {className: 'tc-cursor'});
    cursors.push(cursor);
    bar.append(cursor);
    gantt.append(button(code(id), () => ui.choose(id), {'aria-pressed': String(ui.observer === id),
      className: 'tc-track', title: code(id) + ' · ' + entries[id].label, dataset: {observer: id}}), bar);
  }
  gantt.append(el('span', {}), timeAxis());
  const node = el('section', {className: 'hud-section'}, head('全场仇恨统计', muted('实验性模拟 · 60 s')),
    el('div', {className: 'tc-subhead'}, el('b', {}, '仇恨归属'), muted('点色段跳到该段起点 · 斜纹表示阵亡')),
    gantt, cards);
  return {node, paint(t) { for (const cursor of cursors) cursor.style.left = percent(t); }};
}

function curve(ui, track) {
  const {frames} = track, {entries, result} = ui;
  let max = 1;
  for (const f of frames) max = Math.max(max, f.threshold, ...f.totals);
  const magnitude = Math.pow(10, Math.floor(Math.log10(max / 4)));
  // Finer ticks just above a power of ten still leave the full protection line visible.
  const step = max <= 8 * magnitude ? magnitude / 4 : magnitude;
  const top = Math.ceil(max / (4 * step)) * 4 * step;
  const plot = svg('svg', {class: 'tc-chart', role: 'img', 'aria-label': '仇恨总分阶梯图，虚线为当前目标保护门槛'});
  const events = markers(ui, track.id).filter(e => e.type !== 'decay' && !e.type.startsWith('reload.'));
  const cursor = svg('path', {class: 'tc-now'});
  const cross = svg('path'), dots = result.order.map(id => svg('circle', {r: 3.5, fill: entries[id].color}));
  const hover = svg('g', {class: 'tc-hover', visibility: 'hidden'}, cross, ...dots);
  const tip = el('div', {className: 'tc-chart-tip', hidden: true});
  let width, height;
  const x = t => +(t * width / END).toFixed(3);
  const y = n => +(height - 16 - n / top * (height - 34)).toFixed(2);
  function stairs(index) {
    let line = '', prev;
    for (const frame of frames) {
      const level = y(index == null ? frame.threshold : frame.totals[index]);
      if (prev !== level) line += prev == null ? 'M0 ' + level : 'H' + x(frame.t) + 'V' + level;
      prev = level;
    }
    return line + 'H' + x(END);
  }
  // Use CSS pixels for both axes. Changing the plot width must not change marker radii.
  function resize(w, h) {
    if (w <= 0 || h <= 34 || (width === w && height === h)) return;
    width = w; height = h;
    plot.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const layer = svg('g');
    for (const seg of track.segments) if (seg.dead) layer.append(svg('rect',
      {class: 'tc-gap', x: x(seg.t), y: 14, width: x(seg.end) - x(seg.t), height: h - 30}));
    for (let i = 0; i <= 4; i++) layer.append(svg('path', {class: i ? 'tc-rule' : 'tc-rule baseline', d: 'M0 ' + y(i * top / 4) + 'H' + x(END)}));
    for (let i = 0; i <= 6; i++) layer.append(svg('path', {class: 'tc-rule', d: 'M' + x(i * END / 6) + ' 14V' + y(0)}));
    result.order.forEach((id, i) => layer.append(svg('path', {class: 'tc-series', 'data-series': id, stroke: entries[id].color, d: stairs(i)})));
    layer.append(svg('path', {class: 'tc-series tc-threshold', d: stairs(null)}));
    for (const e of events) {
      const series = result.order.indexOf(e.actor), frame = atTime(frames, e.t);
      const cy = e.type === 'switch' ? h - 7 : e.type.endsWith('.death') || e.type === 'target.spawn' ? 8 : y(frame.totals[series] ?? 0);
      const title = [clock(e.t), e.actor && code(e.actor), eventLabel(e)].filter(Boolean).join(' · ');
      layer.append(svg('circle', {cx: x(e.t), cy, r: 4, fill: markerColor(ui, e),
        class: 'tc-event', 'data-event': e.type, 'data-at': e.t}, svg('title', {}, title)));
    }
    cursor.setAttribute('d', 'M0 0V' + h);
    cursor.setAttribute('transform', 'translate(' + x(ui.time) + ' 0)');
    hover.setAttribute('visibility', 'hidden');
    tip.hidden = true;
    plot.replaceChildren(layer, cursor, hover);
  }
  const timeAt = event => {
    const rect = plot.getBoundingClientRect();
    return event.target.dataset.at == null ? Math.max(0, Math.min(END, Math.round((event.clientX - rect.left) / rect.width * END))) :
      Number(event.target.dataset.at);
  };
  plot.addEventListener('click', event => ui.jump(timeAt(event)));
  plot.addEventListener('pointermove', event => {
    if (!width) return;
    const t = timeAt(event), frame = atTime(frames, t), cx = x(t);
    const cy = Math.max(y(top), Math.min(y(0), event.clientY - plot.getBoundingClientRect().top));
    cross.setAttribute('d', 'M' + cx + ' ' + y(top) + 'V' + y(0) + 'M0 ' + cy + 'H' + width);
    dots.forEach((dot, i) => {
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', y(frame.totals[i]));
    });
    hover.setAttribute('visibility', 'visible');
    tip.replaceChildren(clock(t), ...result.order.map((id, i) =>
      el('span', {style: {color: entries[id].color}}, code(id) + ' ' + fmt(frame.totals[i]))));
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(width - tip.offsetWidth, cx > width / 2 ? cx - tip.offsetWidth - 10 : cx + 10)) + 'px';
  });
  plot.addEventListener('pointerleave', () => {
    hover.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });
  const axisY = el('div', {className: 'tc-y'}, ...[4,3,2,1,0].map(i => el('span', {}, fmt(i * top / 4))));
  const now = el('div', {className: 'tc-latest'});
  const node = el('div', {className: 'tc-plot'},
    el('div', {className: 'tc-chart-wrap'}, axisY, el('div', {className:'tc-graph'}, plot, tip), el('span', {}), timeAxis()),
    now);
  return {node, mount() {
    const rect = plot.getBoundingClientRect();
    resize(rect.width, rect.height);
    ui.chartObserver = new ResizeObserver(([entry]) => resize(entry.contentRect.width, entry.contentRect.height));
    ui.chartObserver.observe(plot);
  }, paint(t) {
    if (width) cursor.setAttribute('transform', 'translate(' + x(t) + ' 0)');
    const last = atTime(events, t);
    now.textContent = last ? [clock(last.t), last.actor && code(last.actor), eventLabel(last)].filter(Boolean).join(' · ') : '';
  }};
}

function amount(node, value, label = '') {
  const prefix = label ? label + ' ' : '';
  const sign = value >= .05 ? '+' : '';
  node.textContent = prefix + sign + (Math.abs(value) < .05 ? '0' : fmt(value));
  node.title = prefix + (value > 0 ? '+' : '') + value;
}

function explanation(track, i) {
  const rows = [
    ['base', {range:'距离', sight:'视线', entity:'实体', ...(track.locations[i].idle.added && {added:'部署物修正'}), cover:'掩体', down:'倒地', ramp:'脱掩体累增', capped:'基础封顶'}],
    ['action', {bullets:'射击', damage:'自身受伤', allyDamage:'友军受伤', kills:'友军阵亡', capped:'行动封顶', decay:'衰减'}],
    ['script', {decoy:'诱饵', taunt:'蚊子之歌'}],
  ];
  const cells = [];
  const ledger = el('div', {className: 'tc-ledger'}, ...rows.map(([section, names], part) =>
    el('dl', {className: 'part-' + part}, ...Object.entries(names).map(([key, label]) => {
      const value = el('dd');
      cells.push({section, key, value});
      return el('div', {}, el('dt', {}, label), value);
    }))));
  const note = muted('');
  const node = el('div', {className: 'tc-explanation'}, ledger, note);
  return {node, paint(frame) {
    if (node.hidden) return;
    const parts = explain(track, frame, i);
    ledger.hidden = !parts;
    note.textContent = !parts ? frame.deadUntil ? '观察方已阵亡' : track.locations[i].idle.decoy ? '当前没有诱饵注入' : '不在部署时段'
      : '行动项自本次出现起累计，封顶和衰减按扣除量列示。';
    if (parts) for (const {section, key, value} of cells) {
      amount(value, parts[section][key]);
    }
  }};
}

function breakdown(ui, track) {
  const {order} = ui.result;
  const host = el('div', {className: 'tc-parts'});
  let current;
  const labels = ['位置', '行动', '脚本'];
  const rows = order.map((id, i) => {
    const bars = [0,1,2].map(i => el('i', {className: 'tc-part part-' + i}));
    const amounts = [0,1,2].map(i => el('span', {className: 'part-' + i}));
    const total = el('b');
    const axis = el('i', {className: 'tc-zero'});
    const details = explanation(track, i);
    details.node.hidden = !ui.details.has(id);
    const row = button([tag(ui.entries[id], false), el('div', {className: 'tc-stack'}, ...bars, axis),
      total, el('div', {className: 'tc-components'}, ...amounts)], () => {
      if (details.node.hidden) ui.details.add(id);
      else ui.details.delete(id);
      details.node.hidden = !ui.details.has(id);
      row.setAttribute('aria-expanded', String(!details.node.hidden));
      details.paint(current);
    }, {className: 'tc-break', dataset: {parts: id}, title: code(id) + ' · 展开或收起分项',
      'aria-expanded': String(!details.node.hidden)});
    host.append(row, details.node);
    return {row, amounts, bars, total, axis, details};
  });
  const title = el('div', {className: 'tc-subhead'}, el('b', {title: '负项在零线左侧，合计最低为 0。'}, '仇恨构成'),
    el('div', {className: 'tc-key'}, ...['Base','Action','Script'].map((name, i) =>
      el('span', {className: 'part-' + i}, name + ' · ' + labels[i]))));
  const node = el('div', {}, title, host);
  return {node, paint(frame) {
    current = frame;
    let min = 0, max = 1;
    for (const parts of frame.parts) {
      min = Math.min(min, parts.reduce((n, v) => n + Math.min(0, v), 0));
      max = Math.max(max, parts.reduce((n, v) => n + Math.max(0, v), 0));
    }
    const scale = 100 / (max - min);
    rows.forEach(({row, amounts, bars, total, axis, details}, i) => {
      details.paint(frame);
      const parts = frame.parts[i];
      row.classList.toggle('locked', frame.target === i);
      total.textContent = totalFormat.format(frame.totals[i]);
      total.title = String(frame.totals[i]);
      let left = -min, right = -min;
      axis.style.left = scale * left + '%';
      parts.forEach((v, j) => {
        bars[j].classList.toggle('negative', v < 0);
        if (v < 0) left += v;
        bars[j].style.left = scale * (v < 0 ? left : right) + '%';
        bars[j].style.width = scale * Math.abs(v) + '%';
        if (v > 0) right += v;
        amount(amounts[j], v, labels[j]);
        bars[j].title = amounts[j].title;
      });
    });
  }};
}

export function renderModel(ui, host) {
  const world = overview(ui);
  const track = ui.result.tracks.find(v => v.id === ui.observer);
  const chart = curve(ui, track), parts = breakdown(ui, track);
  const picker = el('div', {className: 'tc-switches tc-pick-curve', role: 'group', 'aria-label': '曲线观察对象'},
    ...ui.scene.enemies.map(({id}) => button(code(id) + ' ' + ui.entries[id].label, () => ui.choose(id),
      {'aria-pressed': String(ui.observer === id), dataset: {curve: id}})));
  const status = el('b', {dataset: {tc: 'watching'}}), limit = el('span', {className: 'tc-limit', title: '虚线表示当前目标的转火门槛'}), cursor = el('span', {className: 'tc-clock'});
  const detail = el('section', {className: 'hud-section tc-observer', dataset: {observing: ui.observer}},
    head('敌人仇恨曲线', picker),
    el('div', {className: 'tc-lock'}, cursor, status, limit), chart.node, parts.node);
  host.replaceChildren(world.node, detail);
  chart.mount();
  let last;
  return t => {
    const frame = atTime(track.frames, t);
    world.paint(t); chart.paint(t); cursor.textContent = clock(t);
    if (frame.deadUntil) status.textContent = '已阵亡 · ' + duration(frame.deadUntil - t) + ' 后复活';
    if (last === frame) return;
    last = frame;
    parts.node.hidden = limit.hidden = !!frame.deadUntil;
    if (frame.deadUntil) return;
    const target = ui.result.order[frame.target];
    if (target) status.replaceChildren('当前锁定 ', tag(ui.entries[target]));
    else status.textContent = '无目标';
    limit.textContent = '保护门槛 ×' + fmt(track.multiplier, 2) + ' · ' + fmt(frame.threshold);
    parts.paint(frame);
  };
}
