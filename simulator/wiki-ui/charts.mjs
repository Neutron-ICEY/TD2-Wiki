import {cumulativeAt} from '../statistics.mjs';
import {SERIES_COLORS, el, fmtCompact, tsec} from './ui-helpers.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Qualify uninterrupted leads on the full event timeline, before any pixel-based label spacing.
export function confirmedOvertakes(pair) {
  if (!pair) return [];
  const markers = [];
  let previous = null, i = 0;
  for (const interval of pair.intervals) {
    let separated = false;
    while (i < pair.points.length && pair.points[i].timeUs < interval.endUs) {
      const {left, right, delta} = pair.points[i++];
      if (Math.abs(delta) >= .02 * Math.max(left, right) && delta !== 0) separated = true;
    }
    if (interval.leader === 'tie' || !separated || interval.endUs - interval.startUs < 1_000_000) continue;
    if (previous && previous !== interval.leader) {
      markers.push({timeUs: interval.startUs, from: previous, to: interval.leader});
    }
    previous = interval.leader;
  }
  return markers;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  return node;
}

/**
 * Render an interactive true-step SVG chart (strict H-then-V steps, zero diagonal interpolation).
 * series: [{ name, color, points: [[timeUs, value], ...] }]
 * crossings: [{ timeUs, from, to }] (optional overtake markers)
 */
function drawPlot({title, series, endUs, formatVal = fmtCompact, crossings = [], baselineIndex}, W, H, onCursor) {
  const padL = 48, padR = 12, padT = 18, padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxVal = series.reduce((max, s) => s.points.reduce((n, p) => Math.max(n, p[1]), max), 1);
  const xOf = t => padL + (Math.min(endUs, Math.max(0, t)) / endUs) * plotW;
  const yOf = v => padT + plotH - (v / maxVal) * plotH;

  const svg = svgEl('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': title});

  // Grid lines & Y ticks
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  for (const frac of yTicks) {
    const val = maxVal * frac;
    const y = yOf(val);
    svg.append(svgEl('line', {x1: padL, x2: W - padR, y1: y, y2: y, stroke: frac === 0 ? 'var(--td2-border-strong)' : 'var(--td2-border)', 'stroke-width': 1}));
    const lbl = svgEl('text', {x: padL - 5, y: y + 4, 'text-anchor': 'end', fill: 'var(--td2-ink-muted)', 'font-size': 11.5});
    lbl.textContent = frac === 0 ? '0' : formatVal(val);
    svg.append(lbl);
  }

  // X ticks (5 ticks)
  for (let i = 0; i <= 4; i++) {
    const t = (endUs * i) / 4;
    const x = xOf(t);
    svg.append(svgEl('line', {x1: x, x2: x, y1: padT, y2: H - padB, stroke: 'var(--td2-divider)', 'stroke-width': 1}));
    const lbl = svgEl('text', {
      x, y: H - 7, 'text-anchor': i === 0 ? 'start' : i === 4 ? 'end' : 'middle', fill: 'var(--td2-ink-muted)', 'font-size': 11.5,
    });
    lbl.textContent = tsec(t);
    svg.append(lbl);
  }

  // True step curves: start at (0, 0), horizontal to event time t, vertical to post-event value v, horizontal to endUs
  series.forEach((s, idx) => {
    const color = s.color ?? SERIES_COLORS[idx % SERIES_COLORS.length];
    let d = `M ${xOf(0)} ${yOf(0)}`;
    for (const [t, v] of s.points) {
      const x = xOf(t), y = yOf(v);
      d += ` H ${x.toFixed(2)} V ${y.toFixed(2)}`;
    }
    d += ` H ${xOf(endUs).toFixed(2)}`;
    svg.append(svgEl('path', {d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'miter'}));
  });

  // Hover crosshair & dots
  const hoverLine = svgEl('line', {
    x1: padL, x2: padL, y1: padT, y2: H - padB,
    stroke: 'var(--td2-ink)', 'stroke-width': 1, 'stroke-dasharray': '2 2', visibility: 'hidden',
  });
  const hoverDots = series.map((s, idx) => svgEl('circle', {
    r: 3.5, fill: s.color ?? SERIES_COLORS[idx % SERIES_COLORS.length], stroke: 'var(--td2-bg-deep)', 'stroke-width': 1.2, visibility: 'hidden',
  }));
  svg.append(hoverLine, ...hoverDots);

  const tooltip = el('div', {className: 'chart-tooltip', hidden: true});
  const hitArea = svgEl('rect', {x: padL, y: padT, width: plotW, height: plotH, fill: 'transparent', cursor: 'crosshair'});
  svg.append(hitArea);

  function showCursor(timeUs) {
    if (timeUs == null) {
      hoverLine.setAttribute('visibility', 'hidden');
      for (const d of hoverDots) d.setAttribute('visibility', 'hidden');
      tooltip.hidden = true;
      return;
    }
    const x = xOf(timeUs);
    hoverLine.setAttribute('x1', String(x));
    hoverLine.setAttribute('x2', String(x));
    hoverLine.setAttribute('visibility', 'visible');

    const rows = [];
    const vals = series.map((s, idx) => {
      const val = cumulativeAt(s.points, timeUs, true);
      hoverDots[idx].setAttribute('cx', String(x));
      hoverDots[idx].setAttribute('cy', String(yOf(val)));
      hoverDots[idx].setAttribute('visibility', 'visible');
      rows.push(el('div', {className: 'chart-tooltip-row'},
        el('span', {style: {color: s.color ?? SERIES_COLORS[idx % SERIES_COLORS.length]}}, s.name),
        el('b', {}, formatVal(val)),
      ));
      return val;
    });

    if (series.length === 2) {
      const diff = vals[1 - baselineIndex] - vals[baselineIndex];
      // Same rule as the game's string_differencecolorizer: compare the displayed (rounded) values;
      // equal is white without a sign, higher is Positive In Menu with "+", lower is Negative In Menu.
      const shown = formatVal(diff), equal = !/[1-9]/.test(shown);
      rows.push(el('div', {className: 'chart-tooltip-row', style: {borderTop: '1px solid var(--td2-divider)', marginTop: '3px', paddingTop: '3px'}},
        el('span', {className: 'muted'}, '相对基准'),
        el('b', {style: {color: equal ? '#fff' : diff > 0 ? 'var(--td2-ok)' : 'var(--td2-danger)'}}, equal ? formatVal(0) : (diff > 0 ? '+' : '') + shown),
      ));
    }

    tooltip.replaceChildren(el('div', {className: 'chart-tooltip-time'}, `时刻 ${tsec(timeUs)}`), ...rows);
    tooltip.hidden = false;
  }
  hitArea.addEventListener('pointermove', ev => {
    const rect = svg.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    onCursor(Math.round(Math.min(1, Math.max(0, (x - padL) / plotW)) * endUs));
  });
  hitArea.addEventListener('pointerleave', () => onCursor(null));

  return {svg, tooltip, showCursor};
}

const stages = new WeakMap();

export function resizeCharts(container) {
  for (const stage of container.querySelectorAll('.chart-stage')) {
    const entry = stages.get(stage);
    const ratio = window.devicePixelRatio || 1;
    const rect = stage.getBoundingClientRect();
    // SVG coordinates are CSS pixels; snap the surface to device pixels on zoom/monitor changes.
    const width = Math.round(rect.width * ratio) / ratio, height = Math.round(rect.height * ratio) / ratio;
    if (!entry || width <= 60 || height <= 44 || (entry.width === width && entry.height === height && entry.ratio === ratio)) continue;
    const {svg, tooltip, showCursor} = drawPlot(entry.options, width, height, entry.onCursor);
    Object.assign(entry, {width, height, ratio, showCursor});
    stage.replaceChildren(svg, tooltip);
  }
}

function renderStepChart(options, onCursor, action) {
  const {title, series, endUs} = options;
  const stage = el('div', {className: 'chart-stage'});
  stages.set(stage, {options, onCursor});
  const ribbon = series.length >= 2 ? renderSeriesLeaderRibbon(series, endUs) : null;
  const legend = el('div', {className: 'chart-legend'},
    ...series.map((s, idx) => el('span', {className: 'legend-item'},
      el('span', {className: 'legend-swatch', style: {background: s.color ?? SERIES_COLORS[idx % SERIES_COLORS.length]}}),
      s.name,
    )),
  );

  return el('div', {className: 'chart-box'},
    el('div', {className: 'chart-header'},
      el('span', {className: 'chart-title'}, title),
      action,
    ),
    stage,
    ribbon,
    legend,
  );
}

export function renderChartPair(options, onExpand) {
  const pair = el('div', {className: 'chart-pair'});
  const share = time => {
    for (const stage of pair.querySelectorAll('.chart-stage')) stages.get(stage)?.showCursor?.(time);
  };
  const expand = onExpand && el('button', {type: 'button', className: 'hud-btn hud-btn-sm chart-expand',
    onClick: onExpand}, '放大');
  options.forEach((option, index) => pair.append(renderStepChart(option, share, index === 0 ? expand : null)));
  return pair;
}

/** Multi-build leader ribbon aligned 1:1 with the chart's 0..endUs plot area (highest series color at each instant). */
export function renderSeriesLeaderRibbon(series, endUs) {
  const timeSet = new Set([0]);
  for (const s of series) {
    for (const [t] of s.points ?? []) if (t > 0 && t < endUs) timeSet.add(t);
  }
  const times = [...timeSet].sort((a, b) => a - b);
  const segs = [];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    const nextT = i + 1 < times.length ? times[i + 1] : endUs;
    if (nextT <= t) continue;
    let bestVal = 0;
    let winner = -1;
    for (let sIdx = 0; sIdx < series.length; sIdx++) {
      const val = cumulativeAt(series[sIdx].points, t, true);
      if (val > bestVal + 1e-9) {
        bestVal = val;
        winner = sIdx;
      }
    }
    const leader = bestVal <= 0 ? -1 : winner;
    const prev = segs.at(-1);
    if (prev && prev.leader === leader) prev.endUs = nextT;
    else segs.push({startUs: t, endUs: nextT, leader});
  }

  const ribbon = el('div', {className: 'lead-ribbon chart-lead-ribbon', title: '时间轴领先色带'});
  for (const seg of segs) {
    const pct = ((seg.endUs - seg.startUs) / endUs) * 100;
    if (pct <= 0) continue;
    const s = seg.leader >= 0 ? series[seg.leader] : null;
    const bg = s ? (s.color ?? SERIES_COLORS[seg.leader % SERIES_COLORS.length]) : 'var(--td2-divider)';
    const who = s ? `${s.name}领先` : '平局 / 无输出';
    ribbon.append(el('div', {
      className: 'lead-seg',
      style: {width: pct.toFixed(4) + '%', background: bg},
      title: `${tsec(seg.startUs)} – ${tsec(seg.endUs)}：${who}`,
    }));
  }
  return ribbon;
}

/** Visual 0-T ribbon showing leading intervals between two builds */
export function renderLeadRibbon(pair, leftName, rightName, leftColor, rightColor, endUs) {
  const ribbon = el('div', {className: 'lead-ribbon', title: '时间轴领先区间条'});
  for (const seg of pair.intervals ?? []) {
    const pct = ((seg.endUs - seg.startUs) / endUs) * 100;
    if (pct <= 0) continue;
    const bg = seg.leader === 'left' ? leftColor : seg.leader === 'right' ? rightColor : 'var(--td2-ink-dim)';
    const who = seg.leader === 'left' ? leftName : seg.leader === 'right' ? rightName : '平局';
    ribbon.append(el('div', {
      className: 'lead-seg',
      style: {width: pct.toFixed(3) + '%', background: bg},
      title: `${tsec(seg.startUs)} – ${tsec(seg.endUs)}：${who}领先`,
    }));
  }
  return ribbon;
}
