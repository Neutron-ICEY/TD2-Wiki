import {readThreatCatalog} from '../threat/attributes.mjs';
import {END, makeScene} from '../threat/scene.mjs';
import {createSimulationWorker} from './platform.mjs';
import {el} from './ui-helpers.mjs';
import {startWorkbench} from './workbench.mjs';
import {createLoadoutJobs, normalizeTeam} from './loadout-jobs.mjs';
import {createRoster, threatPolicy} from './threat-builds.mjs';
import {buildStrikerBaseline, loadoutPresets, threatDefaults} from './presets-loadout.mjs';
import {button, clamp, describeEntities, muted, numeric, toggle} from './threat-ui.mjs';
import {createSceneView} from './threat-scene.mjs';
import {renderSheet, renderNative} from './threat-native.mjs';
import {renderModel} from './threat-results.mjs';

export function start(simulator, signal, runtimeTitle) {
  return startWorkbench(simulator, signal, runtimeTitle, {
    id: 'threat', guide: 'threatGuide', team: true, title: '配装仇恨模拟器', versionLabel: '模拟器版本', analysisLabel: '战场沙盘与仇恨归属',
    createWorker: () => createSimulationWorker('../threat/worker.mjs'), create: createThreat,
    decorate(root) {
      root.querySelector('[data-sim=btnResetDefault]').textContent = '重置战场';
      root.querySelector('[data-sim=btnNewBuild]').textContent = '+ 添加玩家';
      const sections = [['配装属性','statsPanel'], ['战场沙盘','scenarioPanel'], ['查看结果','resultsPanel']];
      const jumps = el('nav', {className: 'tc-jumps', 'aria-label': '跳转至模拟器区域'},
        ...sections.map(([name, key]) => button(name, () => {
          const section = root.querySelector('[data-sim=' + key + ']');
          section.tabIndex = -1;
          section.focus({preventScroll: true});
          section.scrollIntoView({block: 'start'});
        })));
      root.querySelector('.workbench').before(jumps);
    },
  });
}

function addTalentInputs(ui, ctx, def, controls) {
  const mode = ctx.build.talents?.find(t => t.uid === def.uid)?.mode;
  if (ctx.policy.hostTalent(def) || def.adapter === 'negotiator') {
    controls.push(muted('随派生传伤策略'));
    return;
  }
  if (def.adapter === 'mosquito') {
    controls.push(muted(def.params[0] + ' 层 · ' + def.params[2] + ' s'));
    return;
  }
  if (def.adapter !== 'pandora') return;
  const p = ui.scene.players[ui.state.activeBuildIndex].pandora;
  const active = ctx.prepareBuild(ctx.build);
  const slot = active.active ?? 'primary';
  const carried = Object.entries(active.weapons).some(([s, e]) => s !== slot && e && !e.holstered);
  const update = key => v => { p[key] = v; ctx.onTalentChange(); };
  if (mode === 'max') controls.push(muted(carried ? '收起减项生效' : '持续拔出加成'));
  else controls.push(el('div', {className: 'tc-talent-window'},
    numeric('此前收起 / s', p.holstered, 0, 60, update('holstered')),
    carried ? toggle('定时拔出', p.draw != null, v => update('draw')(v ? def.params[1] : null))
      : numeric('已拔出 / s', p.elapsed, 0, 60, update('elapsed')),
    carried && p.draw != null && numeric('拔出时刻 / s', p.draw, 0, 59.9, update('draw'))));
}

async function createThreat({state, simulator, $, signal, fetchFile, selectBuild, onMutate, runNow}) {
  const threat = await (await fetchFile('threat.json')).arrayBuffer();
  const data = await readThreatCatalog(state.catalog, threat);
  const roster = createRoster(state);
  const policy = threatPolicy(state.talentStatus);
  const jobs = createLoadoutJobs(state.catalog, state.talentStatus, policy);
  let animation, lastTime, sceneView, paintSheet, paintResults;
  const ui = {
    state, $, data, choose, jump, play, pause, details: new Set(), folds: new Set(), time: 0, filter: 'all',
    toggleNode(id) {
      choose(ui.selected === id && ui.field.visible(id) ? null : id);
    },
    get scene() { return state.config.scenario; },
    get result() { return !state.dirty && state.result || null; },
    get editable() { return state.failed || !!ui.result; },
    commit() {
      onMutate(false);
      void runNow();
    },
  };
  policy.talentInputs = (ctx, def, controls) => addTalentInputs(ui, ctx, def, controls);
  policy.afterStats = section => section.append(el('div', {className: 'tc-stats', dataset: {sim: 'threatStats'}}));

  function seek(t) {
    ui.time = clamp(Math.round(t), 0, END);
    if (!ui.result) return;
    sceneView?.paint(ui.time);
    paintSheet?.(ui.time);
    paintResults?.(ui.time);
  }

  function pause() {
    ui.playing = false;
    if (ui.playButton) ui.playButton.textContent = '播放';
    cancelAnimationFrame(animation);
  }

  function play() {
    if (ui.playing) { pause(); return; }
    if (!ui.result) return;
    if (ui.time >= END) seek(0);
    ui.playing = true;
    ui.playButton.textContent = '暂停';
    lastTime = performance.now();
    function step(timestamp) {
      if (!ui.playing || signal.aborted) return;
      if (timestamp - lastTime >= 32) {
        seek(ui.time + (timestamp - lastTime) * 1000 * ui.speed);
        lastTime = timestamp;
      }
      if (ui.time === END) pause();
      else animation = requestAnimationFrame(step);
    }
    animation = requestAnimationFrame(step);
  }

  function jump(t, observer) {
    pause();
    if (observer && observer !== ui.observer) choose(observer);
    seek(t);
  }

  function updateResults() {
    ui.chartObserver?.disconnect();
    ui.chartObserver = null;
    const host = $('resultsPanel');
    const focus = document.activeElement;
    const control = host.contains(focus) && focus.closest('.tc-gantt button, [data-curve]');
    const model = renderModel(ui, host), inputs = renderNative(ui, host);
    paintResults = t => { model(t); inputs(t); };
    if (control) {
      const {observer, start, curve} = control.dataset;
      if (curve) {
        host.querySelector('[data-curve="' + curve + '"]')?.focus({preventScroll: true});
        return;
      }
      const row = observer ?? control.parentElement.dataset.gantt;
      const period = start && host.querySelector('[data-gantt="' + row + '"] [data-start="' + start + '"]');
      (period || host.querySelector('[data-observer="' + row + '"]'))?.focus({preventScroll: true});
    }
  }

  function updateSheet() {
    const stats = $('threatStats');
    paintSheet = stats && renderSheet(ui, stats, ui.scene.players[state.activeBuildIndex].id);
  }

  function choose(id) {
    if (!ui.editable) return;
    if (ui.selected === id) {
      sceneView.syncMap();
      return;
    }
    const entity = ui.entries[id];
    if (entity?.type === 'player' && entity.index !== state.activeBuildIndex) {
      selectBuild(entity.index);
      return;
    }
    ui.selected = id;
    const changed = entity?.type === 'enemy' && id !== ui.observer;
    if (changed) ui.observer = id;
    sceneView.selectNode();
    if (changed && ui.result) {
      updateResults();
      paintResults(ui.time);
    }
  }

  function draw() {
    const result = ui.result;
    if (!result && !state.failed) {
      ui.status?.();
      return;
    }
    const active = document.activeElement;
    const previous = simulator.contains(active) ? active : null;
    ui.entries = describeEntities(ui);
    if (sceneView?.scene !== ui.scene) {
      ui.field?.destroy();
      ui.field = ui.editor = null;
      sceneView = createSceneView(ui);
    }
    // An edit can change the roster even if its worker fails. Sync the nodes before painting.
    sceneView.refresh();
    // Replacing a focused editor can finish a pending input and invalidate its previous result.
    if (ui.result !== result) return;
    if (!result) {
      $('resultsPanel').setAttribute('aria-busy', 'false');
      ui.chartObserver?.disconnect();
      ui.chartObserver = paintResults = paintSheet = null;
      $('resultsPanel').replaceChildren();
      $('threatStats')?.replaceChildren();
      return;
    }
    updateSheet();
    updateResults();
    seek(ui.time);
    if (previous && !previous.isConnected) {
      const key = ['aria-label','data-pick','data-node','data-tc','data-npc-role','data-observer','data-choice'].find(k => previous.hasAttribute(k));
      if (key) simulator.querySelector('[' + key + '="' + CSS.escape(previous.getAttribute(key)) + '"]')?.focus({preventScroll: true});
    }
  }

  simulator.addEventListener('keydown', event => {
    if (event.defaultPrevented || !$('modalBackdrop').hidden || !$('slotDrawerBackdrop').hidden ||
        simulator.querySelector('dialog[open]')) return;
    if (event.key === ' ' && !event.repeat && !event.target.closest('input,textarea,button,summary,select,[contenteditable=true]')) {
      event.preventDefault();
      play();
    }
    if (event.key !== 'Escape' || !ui.selected) return;
    ui.field?.cancelDrag();
    choose(null);
  }, {signal});
  signal.addEventListener('abort', () => {
    pause();
    ui.chartObserver?.disconnect();
    ui.field?.destroy();
  }, {once: true});
  return {
    ...jobs, policy, presets: loadoutPresets, workerData: {threat},
    tabCode: i => ui.scene.players[i].id.toUpperCase(),
    defaults: () => threatDefaults,
    newBuild: id => buildStrikerBaseline(state.catalog, id),
    makeScene,
    reset() {
      roster.reset();
      ui.time = 0;
      ui.speed = 1;
      ui.viewSize = 40;
      ui.selected = null;
      ui.observer = ui.scene.enemies[0].id;
      ui.folds.clear();
      ui.filter = 'all';
      ui.details.clear();
    },
    place: roster.place,
    invalidate() {
      pause();
      ui.selected = roster.sync() ?? ui.selected;
      $('resultsPanel').setAttribute('aria-busy', 'true');
    },
    select() {
      ui.selected = ui.scene.players[state.activeBuildIndex].id;
      if (!ui.editable) return;
      sceneView.selectNode();
      if (!ui.result) return;
      updateSheet();
      paintSheet?.(ui.time);
    },
    scenario: () => ui.status?.(),
    results() {
      $('resultsPanel').setAttribute('aria-busy', String(state.dirty));
      draw();
    },
    updateStatus() {
      if (state.failed) draw();
      else ui.status?.();
    },
    plan() {
      const builds = state.config.builds.map(b => jobs.prepareBuild(b));
      const players = ui.scene.players.map((p, i) => ({
        ...p, team: normalizeTeam(state.config.builds[i]._team, END),
        conditions: jobs.inlineConditions(builds[i], state.config.builds[i].talentParameters, undefined, state.config.builds[i]._team),
      }));
      return {scene: {...ui.scene, players}, builds};
    },
    calculate: (job, run) => run('threat', job),
  };
}
