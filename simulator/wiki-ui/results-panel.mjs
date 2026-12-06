import {
  SERIES_COLORS, SOURCE_LABELS,
  el, fmt, fmtCompact, fmtPct, tsec,
} from './ui-helpers.mjs';
import {renderChartPair} from './charts.mjs';

/**
 * Derive exact zero-jitter Instantaneous DPS curve from actual firing and reload events:
 * - While firing: damage_on_shot / shot_spacing_s
 * - While reloading: 0
 */
export function buildInstantDpsCurve(run, metric, endUs) {
  const events = run.events ?? [];
  if (!events.length) return [];
  const dmgByTime = new Map();
  for (const e of events) {
    if (e.type === 'damage.resolved') {
      const nonOverkill = e.requested != null
        ? Math.max(0, e.requested - (e.rejected ?? 0))
        : (e[metric] ?? e.effective ?? 0);
      dmgByTime.set(e.timeUs, (dmgByTime.get(e.timeUs) ?? 0) + nonOverkill);
    }
  }
  const fires = [];
  const reloadWindows = [];
  let curReloadStart = null;
  for (const e of events) {
    if (e.type === 'weapon.fire') {
      fires.push(e.timeUs);
    } else if (e.type === 'reload.start') {
      curReloadStart = e.timeUs;
    } else if (e.type === 'weapon.ready' && curReloadStart != null) {
      reloadWindows.push([curReloadStart, e.timeUs]);
      curReloadStart = null;
    }
  }
  if (curReloadStart != null) reloadWindows.push([curReloadStart, endUs]);

  const fallbackSpacing = run.clock?.spacingUs ?? 66_667;
  const pts = [];
  let rIdx = 0;

  for (let i = 0; i < fires.length; i++) {
    const t = fires[i];
    while (rIdx < reloadWindows.length && reloadWindows[rIdx][0] < t) {
      const [rs, re] = reloadWindows[rIdx++];
      pts.push([rs, 0], [re, 0]);
    }
    const nextFire = i + 1 < fires.length ? fires[i + 1] : null;
    const nextReload = rIdx < reloadWindows.length ? reloadWindows[rIdx][0] : null;
    let dtUs = fallbackSpacing;
    if (nextFire != null && (nextReload == null || nextFire < nextReload)) {
      dtUs = Math.max(1, nextFire - t);
    } else if (i > 0) {
      const prevDt = t - fires[i - 1];
      if (prevDt > 0 && prevDt < fallbackSpacing * 2.5) dtUs = prevDt;
    }
    const dmg = dmgByTime.get(t) ?? 0;
    const dps = dmg / (dtUs / 1e6);
    if (!pts.length && t > 0) pts.push([0, 0], [t, 0]);
    pts.push([t, dps]);
  }
  while (rIdx < reloadWindows.length) {
    const [rs, re] = reloadWindows[rIdx++];
    pts.push([rs, 0], [Math.min(endUs, re), 0]);
  }
  if (pts.length && pts.at(-1)[0] < endUs) {
    pts.push([endUs, pts.at(-1)[1]]);
  }
  return pts;
}

/** Compute average TTK (in microseconds) across all recorded target deaths, or null if invincible / no kills. */
function averageTtkUs(run) {
  if (run._isInvincible || run.ttk?.status === 'not-applicable') return null;
  const deaths = run.deaths ?? [];
  if (!deaths.length) return null;
  const totalTaken = deaths.reduce((sum, d) => sum + (d.takenUs ?? 0), 0);
  return totalTaken / deaths.length;
}

const metrics = [
  {key: 'dps', label: '实战平均 DPS', value: r => r.average.effective, format: fmtCompact},
  {key: 'burst', label: '理论爆发DPS', value: r => r._burstDps, format: fmtCompact, empty: 'N/A'},
  {key: 'total', label: '总伤害', value: r => r.curves.effective?.at(-1)?.[1] ?? 0, format: fmtCompact},
  {key: 'share', label: '射击占比', value: r => r.analysis?.fireShare, format: n => fmtPct(n, 1),
    difference: n => Number((100 * n).toFixed(2)) + '%'},
  {key: 'ttk', label: '平均 TTK', value: averageTtkUs, format: tsec, empty: 'N/A', lowerBetter: true},
  {key: 'kills', label: '击杀', value: r => r._isInvincible ? null : r.stats?.kills, format: String, empty: 'N/A'},
];
const counters = [
  {key: 'shots', label: '发射数', value: r => r.stats?.shots, format: String},
  {key: 'magazine', label: '弹匣理论总伤', value: r => r._burstMagazine, format: fmtCompact},
];

function metricValue(metric, run, reference) {
  const value = metric.value(run), base = reference && metric.value(reference);
  const line = el('div', {className: 'comparison-value'}, el('b', {className: 'num'},
    value == null ? metric.empty ?? '—' : metric.format(value)));
  if (!Number.isFinite(value) || !Number.isFinite(base) || value === base) return line;
  const diff = value - base, up = diff > 0;
  const sign = up ? '+' : '−', magnitude = Math.abs(diff);
  const format = metric.difference ?? metric.format;
  let display = format(magnitude);
  // Preserve the sign and meaning of changes below the normal UI precision.
  if (metric.key === 'share' && magnitude < 0.0001) display = '<0.01%';
  if (metric.key === 'ttk' && magnitude < 10000) display = '<0.01s';
  if (['dps', 'burst', 'total', 'magazine'].includes(metric.key) && magnitude < 1) display = '<1';
  line.append(el('small', {className: 'kpi-delta ' + (up !== Boolean(metric.lowerBetter) ? 'pos' : 'neg'),
    title: run.buildSpec.id + ' − ' + reference.buildSpec.id}, sign + display));
  return line;
}

export function renderResultsPanel(container, result, baselineIndex, onExpand, colors = []) {
  container.replaceChildren();

  if (!result) {
    container.append(el('section', {className: 'hud-section'},
      el('div', {className: 'hud-sec-head'}, el('h2', {className: 'hud-sec-title'}, '模拟结果')),
      el('p', {className: 'muted'}, '配装或场景已更改。点击上方「运行模拟」刷新结果。'),
    ));
    return;
  }

  const {runs, metric} = result;
  const endUs = runs[0].scenario.durationUs;
  const colorOf = idx => colors[idx] ?? SERIES_COLORS[idx % SERIES_COLORS.length];

  const sec = el('section', {className: 'hud-section'});
  sec.append(el('div', {className: 'hud-sec-head'},
    el('h2', {className: 'hud-sec-title'}, '实战模拟结果与对比'),
  ));

  const kpiGrid = el('div', {className: 'kpi-grid'});
  runs.forEach((run, index) => {
    const reference = index === baselineIndex ? null : runs[baselineIndex];
    kpiGrid.append(el('article', {className: 'kpi-card', style: {'--series-color': colorOf(index)}},
      el('div', {className: 'kpi-head'}, el('b', {className: 'kpi-title'}, run.buildSpec.id)),
      el('div', {className: 'kpi-metrics'}, ...metrics.map(metric =>
        el('div', {className: 'kpi-metric kpi-' + metric.key}, el('span', {className: 'metric-label'}, metric.label),
          metricValue(metric, run, reference))))));
  });
  sec.append(kpiGrid);

  // Interactive Step Charts (each with symmetric 1:1 aligned leader ribbon below)
  const options = [
    {title: '累计伤害', endUs, baselineIndex,
      series: runs.map((r, i) => ({name: r.buildSpec.id, color: colorOf(i), points: r.curves[metric]}))},
    {title: '瞬时DPS', endUs, baselineIndex,
      series: runs.map((r, i) => ({name: r.buildSpec.id, color: colorOf(i), points: buildInstantDpsCurve(r, metric, endUs)}))},
  ];
  sec.append(renderChartPair(options, () => onExpand(options)));

  // Flat single-scroll analysis tables
  const pane = el('div', {className: 'analysis-pane', style: {marginTop: '12px'}});
  renderOverviewTables(pane, runs, metric, baselineIndex);
  sec.append(pane);

  container.append(sec);
}

const shotColumns = [
  ['body', '普通身体'], ['critBody', '暴击身体'], ['head', '普通头部'], ['critHead', '暴击头部'],
];

export function singleShotCells(run) {
  const shot = run._burstShot;
  const pools = run.targets?.[0]?.initial;
  // White armor belongs to the health bar. A helmet or chassis is a separate destructible part.
  const healthBar = run.scenario.target.kind === 'npc-preset' ? pools.health + pools.ordinaryArmor : null;
  const pellets = run.weapon.panel.pellets;
  return shotColumns.map(([key]) => {
    const needsHead = key === 'head' || key === 'critHead';
    const needsCritical = key === 'critBody' || key === 'critHead';
    if (!shot || (needsHead && !shot.headEligible) || (needsCritical && !shot.critEligible)) {
      return {damage: null, aboveHealthBar: false};
    }
    const damage = shot.grid[key] * pellets;
    return {damage, aboveHealthBar: healthBar !== null && damage > healthBar};
  });
}

function renderOverviewTables(pane, runs, metric, baselineIndex) {
  const traceRuns = runs.filter(r => r.kind === 'combat-trace');
  if (traceRuns.length) {
    const shotRows = traceRuns.map(run => {
      const pellets = run.weapon.panel.pellets;
      const name = pellets > 1
        ? el('span', {}, run.buildSpec.id, ' ', el('span', {className: 'badge'}, `×${pellets}弹丸总伤`))
        : run.buildSpec.id;
      return [name, ...singleShotCells(run).map(({damage, aboveHealthBar}) => el('span', {
        className: 'num' + (aboveHealthBar ? ' single-shot-over-health' : ''),
      }, damage === null ? 'N/A' : fmt(damage, 0)))];
    });
    pane.append(buildTable('单发伤害', ['配装', ...shotColumns.map(([, label]) => label)], shotRows));
  }

  const sourceRows = [];
  for (const r of traceRuns) {
    const totalVal = Math.max(1, r.totals?.[metric] ?? 1);
    for (const [src, vals] of Object.entries(r.analysis?.sources ?? {})) {
      const amt = vals[metric] ?? vals.effective;
      const share = amt / totalVal;
      sourceRows.push([
        r.buildSpec.id,
        SOURCE_LABELS[src] ?? src,
        fmtCompact(amt),
        el('div', {className: 'row-inline', style: {gap: '6px'}},
          el('div', {className: 'bar-track', style: {width: '80px'}}, el('div', {className: 'bar-fill', style: {width: (share * 100).toFixed(1) + '%'}})),
          el('span', {className: 'num'}, fmtPct(share)),
        ),
      ]);
    }
  }
  if (sourceRows.length) {
    pane.append(buildTable('伤害构成', ['配装', '伤害来源', '累计伤害', '占比'], sourceRows));
  }

  const rows = [...metrics, ...counters].map(def => [def.label,
    ...runs.map((run, i) => metricValue(def, run, i === baselineIndex ? null : runs[baselineIndex]))]);
  pane.append(el('details', {className: 'hud-details comparison-metrics'},
    el('summary', {}, '各项指标'),
    el('div', {className: 'details-body'}, buildTable(null, ['对比指标', ...runs.map(r => r.buildSpec.id)], rows))));
}

function buildTable(title, headers, rows, rightAlignNums = false) {
  const tbl = el('table', {className: 'hud-table'},
    el('thead', {}, el('tr', {}, ...headers.map(h => el('th', {}, h)))),
    el('tbody', {}, ...rows.map(row => el('tr', {}, ...row.map((cell, ci) =>
      el('td', {className: rightAlignNums && ci > 0 && typeof cell === 'string' ? 'num' : ''}, cell),
    )))),
  );
  const wrap = el('div', {className: 'table-wrap'}, tbl);
  if (!title) return wrap;
  return el('div', {}, el('div', {className: 'field-label', style: {marginBottom: '5px'}}, title), wrap);
}
