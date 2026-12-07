import {
  SERIES_COLORS, SOURCE_LABELS,
  badge, el, fmt, fmtCompact, fmtPct, tsec,
} from './ui-helpers.mjs';
import {renderChartPair} from './charts.mjs';

/** Shot-cycle output. The Worker schedules the following bullet with its new RPM.
 * A cross-phase interval therefore cannot normalize the damage of the preceding bullet.
 * Keep the original accepted shot-damage basis (including overkill). */
export function buildInstantDpsCurve(run, metric, endUs, weaponModes = new Map()) {
  const shots = [], damage = new Map(), pauses = [];
  let segment = 0;
  for (const e of run.events ?? []) {
    if (e.type === 'damage.resolved') {
      const amount = e.requested == null ? (e[metric] ?? 0) : Math.max(0, e.requested - (e.rejected ?? 0));
      damage.set(e.timeUs, (damage.get(e.timeUs) ?? 0) + amount);
    } else if (e.type === 'weapon.fire') {
      shots.push({e, segment});
    } else if (e.type === 'reload.start' || e.type === 'actor.action' && ['swap','stop'].includes(e.action)
        || e.type === 'target.switch' && e.readyUs > e.timeUs) {
      pauses[segment++] = e.timeUs;
    }
  }
  const points = [];
  const put = (t, value) => {
    if (points.at(-1)?.[0] === t) points.pop();
    if ((points.at(-1)?.[1] ?? 0) !== value) points.push([t, value]);
  };
  function nominal(e) {
    const mode = weaponModes.get(e.weaponDefinitionUid) ?? run.weapon?.panel?.mode;
    const spacing = 60e6 / e.rpm;
    return mode === 'SemiAutoFireEvent' ? Math.max(spacing, (run.scenario.clickIntervalUs ?? 0)) : spacing;
  }
  for (let i = 0; i < shots.length; i++) {
    const {e, segment} = shots[i], following = shots[i+1];
    const next = following?.segment === segment ? following.e : null;
    const mode = weaponModes.get(e.weaponDefinitionUid) ?? run.weapon?.panel?.mode;
    const regular = ['FullAutoFireEvent','SemiAutoFireEvent'].includes(mode);
    // Burst, binary and charged triggers have additional clocks. Use a measured
    // interval inside the same firing sequence, never time spent swapping or reloading.
    const previous = shots[i-1];
    let spacing = nominal(e);
    if (!regular) {
      if (next) spacing = next.timeUs - e.timeUs;
      else if (previous?.segment === segment) spacing = e.timeUs - previous.e.timeUs;
    }
    put(e.timeUs, (damage.get(e.timeUs) ?? 0) * 1e6 / Math.max(1, spacing));
    const boundary = pauses[segment] ?? endUs;
    const due = e.timeUs + Math.round(spacing);
    const continuous = next && (!regular || next.timeUs - e.timeUs <= Math.round(nominal(next)));
    const idle = Math.min(due, boundary);
    if (!continuous && idle < (next?.timeUs ?? endUs)) put(idle, 0);
  }
  return points;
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

export function renderResultsPanel(container, result, baselineIndex, onExpand, colors = [], weaponModes) {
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
      series: runs.map((r, i) => ({name: r.buildSpec.id, color: colorOf(i), points: buildInstantDpsCurve(r, metric, endUs, weaponModes)}))},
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
        ? el('span', {}, run.buildSpec.id, ' ', badge(`×${pellets}弹丸总伤`))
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
