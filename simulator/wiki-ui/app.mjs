import {startWorkbench} from './workbench.mjs';
import {createSimulationWorker} from './platform.mjs';
import {buildColorValue} from './ui-helpers.mjs';
import {resizeCharts, renderChartPair} from './charts.mjs';
import {createSimulationJobs, damagePolicy} from './simulation-jobs.mjs';
import {theoreticalBurstDps} from '../analysis.mjs';
import {loadoutPresets, damageDefaults, scenarioPresets, makeDefaultScene, buildStrikerBaseline} from './presets-loadout.mjs';
import {renderResultsPanel} from './results-panel.mjs';
import {renderScenarioPanel, updateRunControls} from './scenario-panel.mjs';

export function start(simulator, signal, runtimeTitle) {
  return startWorkbench(simulator, signal, runtimeTitle, {
    id: 'damage', guide: 'guide', title: '配装伤害模拟器', versionLabel: '模拟器版本',
    analysisLabel: '战斗场景与模拟结果', team: true, baseline: true,
    decorate(root, prefix) {
      root.insertAdjacentHTML('beforeend', `
    <dialog data-sim="chartDialog" class="chart-dialog" aria-labelledby="${prefix}chartDialogTitle">
      <header class="modal-header"><h2 id="${prefix}chartDialogTitle" data-sim="chartDialogTitle">伤害曲线</h2><button type="button" data-sim="btnCloseCharts" class="hud-btn hud-btn-sm" autofocus>收起</button></header>
      <div class="workbench-scroll" data-sim="enlargedCharts"></div>
    </dialog>`);
    },
    createWorker: createSimulationWorker, create: createDamage,
  });
}

function createDamage({state, $, signal, onMutate, runNow}) {
  const simulation = createSimulationJobs(state.catalog, state.talentStatus);
  const weaponModes = new Map(state.catalog.weapons.map(w => [w.weaponUid, w.mode]));

  function renderScenario() {
    renderScenarioPanel($('scenarioPanel'), {
      signal,
      catalog: state.catalog,
      scenario: state.config.scenario,
      scenarioPresets,
      busy: state.busy,
      dirty: state.dirty,
      failed: state.failed,
      onMutate,
      onRun: () => runNow(),
      onResetTarget: () => { state.config.scenario.target = makeDefaultScene().target; onMutate(); },
      onApplyPreset: preset => { state.config.scenario = preset.create(); onMutate(); runNow(); },
    });
  }

  function renderResults() {
    const colors = state.config.builds.map((b, i) => buildColorValue(b, i));
    renderResultsPanel($('resultsPanel'), state.result, state.baselineIndex, openChartDialog, colors, weaponModes);
    resizeCharts($('resultsPanel'));
  }

  function openChartDialog(options) {
    const dialog = $('chartDialog'), holder = $('enlargedCharts');
    holder.replaceChildren(renderChartPair(options));
    dialog.showModal();
    resizeCharts(holder);
  }

  const redrawCharts = () => {
    resizeCharts($('resultsPanel'));
    if ($('chartDialog').open) resizeCharts($('enlargedCharts'));
  };
  const chartObserver = new ResizeObserver(redrawCharts);
  signal.addEventListener('abort', () => chartObserver.disconnect(), {once: true});
  chartObserver.observe($('resultsPanel'));
  chartObserver.observe($('enlargedCharts'));
  function observePixelRatio() {
    matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)').addEventListener('change', () => {
      redrawCharts(); observePixelRatio();
    }, {once: true, signal});
  }
  observePixelRatio();
  const charts = $('chartDialog');
  $('btnCloseCharts').onclick = () => charts.close();
  charts.onclick = event => {
    if (event.target !== charts) return;
    const {left, right, top, bottom} = charts.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) charts.close();
  };
  charts.onclose = () => { $('enlargedCharts').replaceChildren(); resizeCharts($('resultsPanel')); };

  return {
    ...simulation,
    policy: damagePolicy,
    presets: loadoutPresets, defaults: () => damageDefaults, makeScene: makeDefaultScene,
    newBuild: id => buildStrikerBaseline(state.catalog, id),
    scenario: renderScenario, results: renderResults,
    updateStatus: () => updateRunControls($('scenarioPanel'), state),
    remove(index) { state.result.runs.splice(index, 1); },
    reorder(from, to) {
      const [run] = state.result.runs.splice(from, 1);
      state.result.runs.splice(to, 0, run);
    },
    plan: () => state.config.builds.map(b => simulation.simulationJob(b, state.config.scenario)),
    async calculate(jobs, callWorker) {
      const runs = [];
      let eventCount = 0;
      for (const job of jobs) {
        const combat = await callWorker('simulate', {...job.combat, metric: 'effective'});
        const run = combat.runs[0];
        eventCount += run.events.length;
        if (eventCount > 260000) throw new RangeError('比较规模超过限制');
        const burst = await callWorker('simulate', {...job.burst, metric: 'effective'});
        const br = burst.runs[0];
        run._isInvincible = job.combat.scenario.target.kind === 'invincible';
        run._burstDps = theoreticalBurstDps(br);
        run._burstShot = br.shot;
        run._burstMagazine = br.static?.perMagazine;
        runs.push(run);
      }
      return {runs, metric: 'effective'};
    },
  };
}
