import {readCombatCatalog} from '../catalog.mjs';
import {mountSimulator} from './shell.mjs';
import {createSimulationWorker, fetchData} from './platform.mjs';
import {resizeCharts, renderChartPair} from './charts.mjs';
import {readConfiguration} from '../configuration.mjs';
import {equippedTalentUids, applyPrototypeEditors, linkedWhiplash, slotGearItem, slotWeaponModel} from './prototype-state.mjs';
import {activeGearSetEffects} from '../loadout.mjs';
import {theoreticalBurstDps} from '../analysis.mjs';
import {describeTalent} from '../mechanisms.mjs';
import {readPrototypeCatalog, withPrototypeCatalog} from '../prototypes.mjs';
import {countBuildAttributes, renderLoadoutPanel, resolveBuildSafe} from './loadout-panel.mjs';
import {loadoutPresets, scenarioPresets, makeDefaultScene, buildStrikerBaseline} from './presets-loadout.mjs';
import {MAX_BUILDS, createLeaveGuard, limitHint, moveBuild, placeBuild, removeBuild, uniqueName} from './comparison.mjs';
import {readNativeLoadout} from './loadout-transfer.mjs';
import {placementButtons, renderExport, renderImport} from './transfer-panel.mjs';
import {renderResultsPanel} from './results-panel.mjs';
import {renderScenarioPanel, updateRunControls} from './scenario-panel.mjs';
import {
  CONDITIONAL_TALENT_ENV, FIXED_DURATION_US, FIXED_SEED,
  TALENT_INLINE_PARAMS, buildColorValue, computeGearSupport, computeWeaponSupport,
  el, ensureBuildColors, isNonDpsTalent, syncSpecWeaponNode, uiIconUrl,
} from './ui-helpers.mjs';

const simulator = document.getElementById('td2-damage-simulator');
const $ = id => simulator.querySelector('#' + id);
const leaveGuard = createLeaveGuard(globalThis);

const state = {
  catalog: null,
  protoDb: null,
  manifest: null,
  baseBytes: null,
  combatBytes: null,
  protoBytes: null,
  weaponStatus: null,
  gearStatus: null,
  talentStatus: null,

  config: null,
  activeBuildIndex: 0,
  baselineIndex: 0,
  result: null,

  worker: null,
  requestId: 0,
  liveJob: null,
  busy: false,
  dirty: true,
  runVersion: 0,
};

function showAlert(message, level = 'info') {
  const box = $('globalAlert');
  if (!message) { box.hidden = true; return; }
  box.textContent = message;
  box.dataset.level = level;
  box.hidden = false;
}

function disposeWorker() {
  if (state.worker) state.worker.terminate();
  state.worker = null;
  if (state.liveJob) { state.liveJob.reject(new Error('计算已取消')); state.liveJob = null; }
}

function callWorker(action, body) {
  const id = ++state.requestId;
  return new Promise((resolve, reject) => {
    state.liveJob = {id, resolve, reject};
    state.worker.postMessage({id, action, ...body});
  });
}

async function ensureWorker() {
  if (state.worker) return;
  state.worker = createSimulationWorker();
  state.worker.onmessage = ({data}) => {
    if (data.id !== state.liveJob?.id) return;
    const job = state.liveJob;
    state.liveJob = null;
    if (data.ok) job.resolve(data.result ?? data.revision);
    else job.reject(new Error(data.error));
  };
  state.worker.onerror = e => {
    if (state.liveJob) state.liveJob.reject(new Error(e.message));
    state.liveJob = null;
    disposeWorker();
  };
  await callWorker('load', {base: state.baseBytes, combat: state.combatBytes, prototypes: state.protoBytes ?? undefined});
}

/** Collect all granted talent UIDs for a loadout build so non-DPS/unadapted talents are cleanly turned off. */
function collectGrantedTalents(catalog, build) {
  const uids = new Set();
  if (build.kind !== 'loadout') {
    for (const t of build.talents ?? []) uids.add(t.uid);
    return uids;
  }
  const db = catalog.combat;
  const active = build.active ?? 'primary';
  const entry = build.weapons?.[active], weapon = slotWeaponModel(catalog, build, active);
  if (weapon) for (const uid of equippedTalentUids(catalog, entry, weapon.quality)) uids.add(uid);
  for (const [slot, piece] of Object.entries(build.gear ?? {})) {
    const item = slotGearItem(catalog, build, slot);
    if (item) for (const uid of equippedTalentUids(catalog, piece, item.quality)) uids.add(uid);
  }
  for (const {effect} of activeGearSetEffects(catalog, build)) {
    if (effect.value != null) continue;
    const uid = effect.id.split('_').at(-1).toUpperCase();
    if (db.talents[uid]) uids.add(uid);
  }
  for (const u of build.specialization?.talents ?? []) uids.add(u);
  return uids;
}

/** Clone a build, attach live Prototype configs, sync spec weapon node, auto-disable non-DPS talents. */
function prepareBuild(rawBuild, {burstMax = false} = {}) {
  const b = structuredClone(rawBuild);
  applyPrototypeEditors(b, b._prototype);
  delete b._prototype;
  for (const field of ['name', 'author', 'tags', 'note', 'talentParameters', '_d2bt', '_team']) delete b[field];

  if (b.kind === 'loadout') {
    for (const [slot, entry] of Object.entries(b.weapons)) {
      if (entry) entry.holstered = slot !== (b.active ?? 'primary');
    }
    if (b.extraMechanisms?.whiplash && !linkedWhiplash(b)) delete b.extraMechanisms.whiplash;
  }

  syncSpecWeaponNode(state.catalog, b);
  delete b._specWeaponDmg;

  const granted = collectGrantedTalents(state.catalog, b);
  const byUid = new Map((b.talents ?? []).filter(t => granted.has(t.uid)).map(t => [t.uid, t]));

  for (const uid of granted) {
    const def = state.talentStatus.get(uid) ?? describeTalent(state.catalog, uid);
    if (['passive', 'itemCount'].includes(def.adapter)) continue;
    if (isNonDpsTalent(def)) {
      byUid.set(uid, {uid, mode: 'off'});
      continue;
    }
    const existing = byUid.get(uid);
    // Respect explicitly disabled talents in BOTH Combat and Theoretical Burst / 4-grid (highest priority)
    if (existing?.mode === 'off') continue;
    if (burstMax && def.controls.includes('max')) {
      const extra = def.adapter === 'negotiator' && existing?.marks > 1 ? {marks: existing.marks} : {};
      byUid.set(uid, {uid, mode: 'max', ...extra});
    }
  }
  b.talents = [...byUid.values()];
  return b;
}

function getOocRatio(target) {
  if (typeof target?.outOfCoverRatio === 'number' && Number.isFinite(target.outOfCoverRatio)) {
    return Math.min(1, Math.max(0, target.outOfCoverRatio));
  }
  return target?.outOfCover === false ? 0 : 1;
}

/** Normalize team buffs to always-active [0, durationUs] intervals. */
function normalizeTeam(rawTeam, durationUs) {
  return (rawTeam ?? []).map(e => ({
    ...e,
    startUs: 0,
    endUs: durationUs,
  }));
}

/** Build effective scenario applying fixed 60s duration, deterministic expected mode, permanent team buffs, and enabled conditional talent env. */
function prepareScenario(rawScenario, build, talentParameters, team) {
  const s = structuredClone(rawScenario);
  s.durationUs = FIXED_DURATION_US;
  s.seed = FIXED_SEED;
  s.autoReload = true;
  s.actions = [];
  s.kills = s.kills ?? {mode: 'entity'};
  s.team = normalizeTeam(team, s.durationUs);
  s.conditions = {armor: 1, ...(s.conditions ?? {})};
  s.policies = {
    trigger: 'next-shot',
    pellets: 'per-pellet',
    crossing: 'carry-request',
    reload: 'snapshot-start',
    teamBands: 'different-ranges',
    ...(s.policies ?? {}),
    random: 'expected',
  };

  // Normalize target flags cleanly without clobbering representative NPC headEligible (e.g. Warhound)
  const ratio = getOocRatio(s.target);
  s.mode = 'PvE';
  delete s.target._unbounded;
  delete s.target.fixedForBurst;
  if (s.target.kind === 'invincible') {
    s.target.headEligible = true;
    s.target.critEligible = true;
  } else {
    s.target.repeat = true;
    if (s.target.kind !== 'npc-preset') {
      s.target.headEligible = true;
      s.target.critEligible = true;
    }
  }
  s.target.outOfCoverRatio = ratio;
  s.target.outOfCover = ratio > 0;

  // Auto-satisfy environment conditions for any equipped & ENABLED conditional DPS talents
  const activeAdapters = new Set();
  const offUids = new Set((build.talents ?? []).filter(t => t.mode === 'off').map(t => t.uid));
  for (const uid of collectGrantedTalents(state.catalog, build)) {
    if (offUids.has(uid)) continue;
    const def = state.talentStatus.get(uid);
    if (def && !isNonDpsTalent(def)) activeAdapters.add(def.adapter);
  }

  for (const adapter of activeAdapters) {
    const envCfg = CONDITIONAL_TALENT_ENV[adapter];
    if (envCfg) {
      if (envCfg.condKey) s.conditions[envCfg.condKey] = envCfg.onVal;
      if (envCfg.targetFlag) s.target[envCfg.targetFlag] = envCfg.onVal;
    }
    const paramCfg = TALENT_INLINE_PARAMS[adapter];
    if (paramCfg) {
      s.conditions[paramCfg.condKey] = talentParameters[adapter] ?? paramCfg.defaultVal;
    }
  }
  return s;
}

function burstTarget(target) {
  if (target.kind === 'npc-preset') return {...target, fixedForBurst: true, repeat: false};
  if (target.kind === 'invincible') return {...target};
  const armor = Number.isFinite(target.armor) ? target.armor : 0;
  const health = Number.isFinite(target.health) ? target.health : 0;
  const armorRatio = target.pool === 'ordinaryArmor' ? 1 : armor / (armor + health || 1);
  return {kind: 'invincible', armorRatio, outOfCoverRatio: getOocRatio(target),
    headEligible: target.headEligible !== false, critEligible: target.critEligible !== false,
    mechanical: target.mechanical === true, aimsAtPlayer: target.aimsAtPlayer};
}

function onMutate(fullRedraw = true) {
  cancelPendingSimulation();
  state.dirty = true;
  showAlert(null);
  if (fullRedraw) renderAll();
  else {
    renderBuildTabs();
    updateRunControls($('scenarioPanel'), state);
  }
  leaveGuard.observe(state);
}

function cancelPendingSimulation() {
  if (!state.busy) return;
  state.runVersion++;
  disposeWorker();
  state.busy = false;
}

function validateImported(build) {
  for (const control of build.talents ?? []) {
    if (!Object.hasOwn(state.catalog.combat.talents, control.uid)) throw new TypeError('未知天赋策略 · ' + control.uid);
  }
  for (const e of build._team ?? []) {
    const adapter = state.talentStatus.get(e.uid)?.adapter;
    if (!['coyote','future','opportunistic','vindictive','overwatch'].includes(adapter) ||
        e.recipient !== (adapter === 'opportunistic' ? 'target' : 'player') ||
        e.chest !== undefined && adapter !== 'future' || e.hitDistanceM !== undefined && adapter !== 'coyote')
      throw new TypeError('无效队友效果 · ' + e.uid);
  }
  readConfiguration(state.catalog, {schema: 2, build: state.catalog.build,
    builds: [prepareBuild(build)], scenario: makeDefaultScene()});
}

function simulationJob(raw, sharedScene) {
  const params = raw.talentParameters ?? {};
  const build = prepareBuild(raw);
  const scene = prepareScenario(sharedScene, build, params, raw._team);
  const validated = readConfiguration(state.catalog, {schema: 2, build: state.catalog.build, builds: [build], scenario: scene});
  const burstDurationUs = 1_500_000;
  const burstScene = {
    schema: 1, build: state.catalog.build, id: '理论爆发DPS', mode: 'PvE', seed: FIXED_SEED,
    durationUs: burstDurationUs, autoReload: false, windowUs: 1_000_000,
    distanceM: validated.scenario.distanceM, hitChance: validated.scenario.hitChance, headGivenHit: validated.scenario.headGivenHit,
    policies: {trigger: 'next-shot', pellets: 'per-pellet', crossing: 'carry-request', reload: 'snapshot-start',
      teamBands: 'different-ranges', random: 'expected'},
    target: burstTarget(scene.target), kills: {mode: 'none'}, actions: [],
    team: normalizeTeam(raw._team, burstDurationUs),
    conditions: {armor: 1, bonusArmor: 1, cover: true, pulse: true, status: true,
      bleed: true, burn: true, blind: true, shock: true, confuse: true, ensnare: true,
      skillsOnCooldown: false, allyDistanceM: 2, chargeSeconds: params.charge ?? 2, nearbyEnemies: params.chatterbox ?? 5},
  };
  return {combat: {builds: validated.builds, scenario: validated.scenario},
    burst: {builds: [prepareBuild(raw, {burstMax: true})], scenario: burstScene}};
}

async function runSimulation() {
  if (state.busy) return;
  const version = ++state.runVersion;
  let jobs;
  try {
    jobs = state.config.builds.map(b => simulationJob(b, state.config.scenario));
  } catch (error) {
    state.dirty = true;
    updateRunControls($('scenarioPanel'), state);
    showAlert('配置校验失败：' + error.message, 'error');
    return;
  }
  state.busy = true;
  showAlert(null);
  renderScenario();
  try {
    await ensureWorker();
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
    if (version !== state.runVersion) return;
    state.result = {runs, metric: 'effective'};
    state.dirty = false;
  } catch (error) {
    if (version !== state.runVersion) return;
    state.dirty = true;
    showAlert(error.message, 'error');
  } finally {
    if (version === state.runVersion) {
      state.busy = false;
      renderScenario();
      renderResults();
    }
  }
}

function renderBuildTabs() {
  const holder = $('buildTabs');
  const previousName = holder.querySelector('.build-tab.active .build-tab-name')?.textContent;
  holder.replaceChildren();
  const builds = state.config.builds;
  ensureBuildColors(builds);
  const full = builds.length >= MAX_BUILDS;
  for (const [id, hint] of [['btnCloneBuild', '复制当前配装'], ['btnNewBuild', '基于默认基准新增一套配装']]) {
    const btn = $(id);
    btn.disabled = full;
    btn.title = full ? limitHint : hint;
    if (id === 'btnNewBuild') {
      if (full) btn.dataset.limitHint = limitHint;
      else delete btn.dataset.limitHint;
    }
  }
  $('btnExportBuild').disabled = builds[state.activeBuildIndex].kind !== 'loadout';
  const starUrl = uiIconUrl(state.manifest, 'star');
  builds.forEach((b, idx) => {
    const color = buildColorValue(b, idx);
    const weaponName = slotWeaponModel(state.catalog, b)?.name ?? '未装配';
    const counts = countBuildAttributes(state.catalog, state.protoDb, state.manifest, b);

    const attrBar = el('span', {className: 'core-pill-bar build-tab-attrs', 'aria-label': '防具主属性与次属性数量'});
    for (const [kind, icon, labelPrefix] of [['core', 'state:', '主属性'], ['minor', 'core:', '次属性']]) {
      const group = el('span', {className: 'core-pill-group'});
      for (const [cKey, cLabel] of [['red', '攻击'], ['blue', '防御'], ['yellow', '效能']]) {
        const val = counts[kind][cKey];
        group.append(el('span', {className: 'core-pill-item', title: `${cLabel}${labelPrefix} ${val}`},
          el('img', {src: uiIconUrl(state.manifest, icon + cKey), alt: ''}),
          el('span', {className: 'num'}, String(val))));
      }
      attrBar.append(group);
    }

    const selectThis = () => {
      state.activeBuildIndex = idx; renderBuildTabs(); renderLoadout();
      holder.querySelectorAll('.build-tab-main')[idx].focus({preventScroll: true});
    };

    const tab = el('div', {
      className: 'build-tab' + (idx === state.activeBuildIndex ? ' active' : '') + (idx === 0 ? ' is-baseline' : '') + (builds.length > 1 ? ' is-draggable' : ''),
      style: {'--tab-color': color},
      dataset: {index: String(idx)},
    },
      el('div', {className: 'build-tab-head'},
        el('button', {type: 'button', className: 'build-tab-main', role: 'tab', 'aria-selected': String(idx === state.activeBuildIndex),
          onClick: () => { if (!tab.dataset.dragged) selectThis(); }},
          el('span', {className: 'build-tab-name', title: b.id}, b.id),
        ),
        idx === 0 ? el('span', {
          className: 'baseline-star',
          title: '当前基准配装（水平拖动配装卡可调整顺序）',
          'aria-label': '当前基准配装',
          style: starUrl ? {'--star-icon': `url("${starUrl}")`} : {},
        }) : null,
        builds.length > 1 ? el('button', {
          type: 'button', className: 'build-tab-del', title: '移除此配装方案', 'aria-label': '移除 ' + b.id,
          onClick: ev => {
            ev.stopPropagation();
            if (!removeBuild(state, idx)) return;
            state.baselineIndex = 0;
            if (state.result && !state.dirty && !state.busy) {
              state.result.runs.splice(idx, 1);
              leaveGuard.observe(state);
              renderAll();
            } else rosterChanged();
          },
        }, '×') : null,
      ),
      el('div', {className: 'build-tab-body', onClick: () => { if (!tab.dataset.dragged) selectThis(); }},
        el('span', {className: 'build-tab-weapon', title: weaponName}, weaponName),
        attrBar,
      ),
    );

    if (builds.length > 1) {
      tab.addEventListener('pointerdown', ev => {
        if (ev.button !== 0 || ev.target.closest('.build-tab-del')) return;
        const tabs = [...holder.querySelectorAll('.build-tab')];
        const rects = tabs.map(node => node.getBoundingClientRect());
        const stripRect = holder.getBoundingClientRect();
        const origin = rects[idx];
        const gap = tabs.length > 1 ? Math.max(0, rects[1].left - rects[0].right) : 8;
        const shiftPx = origin.width + gap;
        const startX = ev.clientX;
        const minDx = stripRect.left - origin.left;
        const maxDx = stripRect.right - origin.right;
        let dragging = false;
        let targetIdx = idx;

        const onMove = moveEv => {
          const rawDx = moveEv.clientX - startX;
          if (!dragging && Math.abs(rawDx) < 6) return;
          if (!dragging) {
            dragging = true;
            tab.dataset.dragged = '1';
            tab.setPointerCapture?.(ev.pointerId);
            tab.classList.add('is-dragging');
            tabs.forEach((node, j) => { if (j !== idx) node.classList.add('is-sliding'); });
          }
          const dx = Math.max(minDx, Math.min(maxDx, rawDx));
          tab.style.transform = `translate3d(${dx}px, 0, 0)`;
          const center = origin.left + origin.width / 2 + dx;
          let nextIdx = 0;
          for (let j = 0; j < rects.length; j++) {
            if (j === idx) continue;
            if (center > rects[j].left + rects[j].width / 2) nextIdx++;
          }
          if (nextIdx !== targetIdx) {
            targetIdx = nextIdx;
            tabs.forEach((node, j) => {
              if (j === idx) return;
              let offset = 0;
              if (idx < targetIdx && j > idx && j <= targetIdx) offset = -shiftPx;
              else if (idx > targetIdx && j >= targetIdx && j < idx) offset = shiftPx;
              node.style.transform = offset ? `translate3d(${offset}px, 0, 0)` : '';
            });
          }
        };

        const finish = commit => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          if (!dragging) return;
          if (tab.hasPointerCapture?.(ev.pointerId)) tab.releasePointerCapture(ev.pointerId);
          tabs.forEach(node => {
            node.classList.remove('is-dragging', 'is-sliding');
            node.style.transform = '';
          });
          setTimeout(() => { delete tab.dataset.dragged; }, 0);
          if (commit && targetIdx !== idx && moveBuild(state, idx, targetIdx)) {
            if (state.result && !state.dirty && !state.busy) {
              const [movedRun] = state.result.runs.splice(idx, 1);
              state.result.runs.splice(targetIdx, 0, movedRun);
            }
            leaveGuard.observe(state);
            renderBuildTabs();
            renderResults();
          }
        };
        const onUp = () => finish(true);
        const onCancel = () => finish(false);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      });
    }
    holder.append(tab);
  });
  if (previousName !== builds[state.activeBuildIndex].id) {
    const current = holder.querySelector('.build-tab.active').getBoundingClientRect();
    const strip = holder.getBoundingClientRect();
    if (current.right > strip.right) holder.scrollLeft += current.right - strip.right;
    else if (current.left < strip.left) holder.scrollLeft -= strip.left - current.left;
  }
}

let teamPanelNode = null;
function getTeamPanel() {
  if (!teamPanelNode) teamPanelNode = el('div', {id: 'teamPanel'});
  return teamPanelNode;
}

function renderLoadout() {
  renderLoadoutPanel($('loadoutPanel'), {
    statsPanel: $('statsPanel'),
    teamPanel: getTeamPanel(),
    catalog: state.catalog,
    protoDb: state.protoDb,
    manifest: state.manifest,
    build: state.config.builds[state.activeBuildIndex],
    scenario: state.config.scenario,
    talentStatus: state.talentStatus,
    weaponStatus: state.weaponStatus,
    gearStatus: state.gearStatus,
    armorByUid: state.armorByUid,
    onRename: name => {
      const build = state.config.builds[state.activeBuildIndex];
      build.id = uniqueName(state.config.builds, name, state.activeBuildIndex);
      rosterChanged();
    },
    onColorChange: colorKey => {
      const build = state.config.builds[state.activeBuildIndex];
      build._color = colorKey;
      renderBuildTabs();
      renderResults();
    },
    prepareBuild,
    onMutate,
    openDrawer,
  });
}

function renderScenario() {
  renderScenarioPanel($('scenarioPanel'), {
    teamPanel: getTeamPanel(),
    catalog: state.catalog,
    build: state.config.builds[state.activeBuildIndex],
    scenario: state.config.scenario,
    talentStatus: state.talentStatus,
    scenarioPresets,
    busy: state.busy,
    dirty: state.dirty,
    onMutate,
    onRun: () => runSimulation(),
    onResetTarget: () => { state.config.scenario.target = makeDefaultScene().target; onMutate(); },
    onApplyPreset: preset => { state.config.scenario = preset.create(); onMutate(); runSimulation(); },
  });
}

function renderResults() {
  const colors = state.config.builds.map((b, i) => buildColorValue(b, i));
  renderResultsPanel($('resultsPanel'), state.result, state.baselineIndex, openChartDialog, colors);
  resizeCharts($('resultsPanel'));
}

function renderAll() {
  const team = getTeamPanel();
  const focusedTeamCtrl = team.contains(document.activeElement) ? document.activeElement.dataset?.teamControl : null;
  renderBuildTabs();
  renderLoadout();
  renderScenario();
  if (focusedTeamCtrl) team.querySelector(`[data-team-control="${CSS.escape(focusedTeamCtrl)}"]`)?.focus({preventScroll: true});
  renderResults();
}

/* ==================== Drawers & Modals ==================== */

let activeLayer = null;
let layerOpener = null;
let hostObserver = null;

function positionLayer() {
  if (!activeLayer) return;
  const host = simulator.getBoundingClientRect();
  const nav = document.getElementById('skin-root')?.getBoundingClientRect();
  const navBottom = nav && nav.top <= 0 && nav.bottom > 0 ? nav.bottom : 0;
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  const top = Math.max(0, navBottom, host.top);
  Object.assign(activeLayer.style, {
    left: Math.max(0, host.left) + 'px', right: Math.max(0, width - host.right) + 'px',
    top: Math.min(top, height) + 'px', bottom: Math.max(0, height - host.bottom) + 'px',
  });
}

function onOutsidePointerDown(ev) {
  if (!activeLayer || activeLayer.hidden) return;
  const panel = activeLayer.querySelector('.slot-drawer, .modal-dialog');
  if (panel && panel.contains(ev.target)) return;
  if (activeLayer === $('slotDrawerBackdrop')) closeDrawer();
  else if (activeLayer === $('modalBackdrop')) closeModal();
}

function showLayer(layer, closeButton) {
  if (!activeLayer) {
    layerOpener = document.activeElement;
    hostObserver = new ResizeObserver(positionLayer);
    hostObserver.observe(simulator);
    const nav = document.getElementById('skin-root');
    if (nav) hostObserver.observe(nav);
    window.addEventListener('resize', positionLayer);
    document.addEventListener('scroll', positionLayer, true);
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
  }
  activeLayer = layer;
  layer.hidden = false;
  positionLayer();
  closeButton.focus({preventScroll: true});
}

function hideLayer(layer) {
  layer.hidden = true;
  if (activeLayer !== layer) return;
  activeLayer = null;
  hostObserver.disconnect();
  window.removeEventListener('resize', positionLayer);
  document.removeEventListener('scroll', positionLayer, true);
  document.removeEventListener('pointerdown', onOutsidePointerDown, true);
  if (layerOpener?.isConnected) layerOpener.focus({preventScroll: true});
}

function openDrawer(kicker, title, renderFn) {
  $('slotDrawerKicker').textContent = kicker;
  $('slotDrawerTitle').textContent = title;
  const body = $('slotDrawerBody');
  const actions = $('slotDrawerActions');
  body.replaceChildren();
  actions.replaceChildren();
  renderFn(body, $('slotDrawerTitle'), actions);
  showLayer($('slotDrawerBackdrop'), $('btnCloseDrawer'));
}
function closeDrawer() {
  hideLayer($('slotDrawerBackdrop'));
  $('slotDrawerBody').replaceChildren();
}

function openModal(title, renderFn) {
  $('modalTitle').textContent = title;
  const body = $('modalBody');
  body.replaceChildren();
  renderFn(body);
  showLayer($('modalBackdrop'), $('btnCloseModal'));
}
function closeModal() { hideLayer($('modalBackdrop')); }

function renderVersionInfo(update) {
  const icon = $('versionInfo');
  const version = update ? update.version + ' · ' + update.season : '官方更新编号待核实';
  icon.dataset.tooltip = '适用游戏版本 · ' + version + ' · 使用指南';
  icon.setAttribute('aria-label', icon.dataset.tooltip);
  icon.style.setProperty('--info-icon', `url("${uiIconUrl(state.manifest, 'information')}")`);
}

function rosterChanged() {
  state.result = null;
  onMutate();
}

function restoreDefaultComparison() {
  cancelPendingSimulation();
  const builds = loadoutPresets.map(doc => {
    const {build} = readNativeLoadout(doc, validateImported);
    return build;
  });
  state.config = {schema: 2, build: state.catalog.build, builds, scenario: makeDefaultScene()};
  state.activeBuildIndex = state.baselineIndex = 0;
  rosterChanged();
  leaveGuard.reset(state);
  runSimulation();
}

function acceptBuild(build, action) {
  placeBuild(state, build, action);
  closeModal();
  rosterChanged();
}

function openPresetsModal() {
  openModal('预设方案', body => {
    const grid = el('div', {className: 'preset-grid'});
    const full = state.config.builds.length >= MAX_BUILDS;
    const hint = el('span', {className: 'muted', hidden: !full}, limitHint);
    for (const doc of loadoutPresets) {
      const model = slotWeaponModel(state.catalog, doc);
      grid.append(el('article', {className: 'preset-card'},
        el('b', {className: 'preset-card-title'}, doc.name || doc.id),
        el('span', {className: 'preset-card-desc'}, [model?.name, ...(doc.tags ?? []), doc.author, doc.note].filter(Boolean).join(' · ')),
        placementButtons(full, action => {
          try {
            const loaded = readNativeLoadout(doc, validateImported);
            if (!loaded.build) throw new Error(loaded.reason);
            acceptBuild(loaded.build, action); runSimulation();
          } catch (error) { hint.hidden = false; hint.textContent = error.message; }
        })));
    }
    if (full) body.append(el('div', {className: 'row-inline preset-toolbar'}, hint));
    body.append(grid);
  });
}

function openChartDialog(options) {
  const dialog = $('chartDialog'), holder = $('enlargedCharts');
  holder.replaceChildren(renderChartPair(options));
  dialog.showModal();
  resizeCharts(holder);
}

/* ==================== Bootstrap ==================== */

async function init() {
  mountSimulator(simulator);
  // Number fields and the build name commit on change, which may come after a reload shortcut.
  let editingField, initialValue;
  const fieldValue = field => field.type === 'number' ? field.valueAsNumber : field.value.trim();
  simulator.addEventListener('focusin', ({target}) => {
    editingField = target.matches('input[type="number"], .build-name-input') ? target : null;
    if (editingField) initialValue = fieldValue(editingField);
  });
  simulator.addEventListener('input', ({target}) => {
    if (target === editingField && !Object.is(fieldValue(target), initialValue)) leaveGuard.markEdited();
  });
  document._td2NavboxMotion?.();
  const redrawCharts = () => {
    resizeCharts($('resultsPanel'));
    if ($('chartDialog').open) resizeCharts($('enlargedCharts'));
  };
  const chartObserver = new ResizeObserver(redrawCharts);
  chartObserver.observe($('resultsPanel'));
  chartObserver.observe($('enlargedCharts'));
  function observePixelRatio() {
    matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)').addEventListener('change', () => {
      redrawCharts(); observePixelRatio();
    }, {once: true});
  }
  observePixelRatio();
  if (document.body.classList.contains('simulator-preview') && new URLSearchParams(location.search).get('view') === 'wiki') {
    document.body.classList.add('wiki-width-preview', 'ns-0', 'action-view');
  }
  async function fetchFile(name) {
    const res = await fetchData(name);
    if (!res.ok) throw new Error('无法读取本地数据：' + name);
    return res;
  }

  const [baseBytes, combatBytes, protoBytes, talentDisplay, manifest, updates] = await Promise.all([
    fetchFile('projection.json').then(r => r.arrayBuffer()),
    fetchFile('combat.json').then(r => r.arrayBuffer()),
    fetchFile('prototypes.json').then(r => r.arrayBuffer()),
    fetchFile('talent-display.json').then(r => r.json()),
    fetchFile('assets-manifest.json').then(r => r.json()),
    fetchFile('game-updates.json').then(r => r.json()).catch(() => ({})),
  ]);

  state.baseBytes = baseBytes;
  state.combatBytes = combatBytes;
  state.protoBytes = protoBytes;
  state.manifest = manifest;
  state.armorByUid = new Map(manifest.armorPicker.flatMap(group =>
    group.rows.flatMap(row => row.members.map(uid => [uid, row]))));
  const baseCatalog = await readCombatCatalog(baseBytes, combatBytes);
  state.protoDb = protoBytes ? await readPrototypeCatalog(baseCatalog, protoBytes) : null;
  state.catalog = {...(state.protoDb ? withPrototypeCatalog(baseCatalog, state.protoDb) : baseCatalog), talentDisplay};
  state.weaponStatus = computeWeaponSupport(state.catalog);
  state.gearStatus = computeGearSupport(state.catalog);
  state.talentStatus = new Map(Object.keys(state.catalog.combat.talents).map(u => [u, describeTalent(state.catalog, u)]));

  renderVersionInfo(updates[state.catalog.build]);

  $('btnPresets').onclick = openPresetsModal;
  $('btnImportBuild').onclick = () => openModal('导入配装', body => renderImport(body, {
    catalog: state.catalog, armorPicker: state.manifest.armorPicker, validate: validateImported,
    full: state.config.builds.length >= MAX_BUILDS,
    apply(build, action, summary) {
      acceptBuild(build, action);
      showAlert(['已导入 ' + state.config.builds[state.activeBuildIndex].id, summary].filter(Boolean).join(' · '));
    },
  }));
  $('btnExportBuild').onclick = () => openModal('导出当前配装', body =>
    renderExport(body, state.config.builds[state.activeBuildIndex]));
  $('btnResetDefault').onclick = restoreDefaultComparison;
  const charts = $('chartDialog');
  $('btnCloseCharts').onclick = () => charts.close();
  charts.onclick = event => {
    if (event.target !== charts) return;
    const {left, right, top, bottom} = charts.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) charts.close();
  };
  charts.onclose = () => { $('enlargedCharts').replaceChildren(); resizeCharts($('resultsPanel')); };
  $('btnCloseDrawer').onclick = closeDrawer;
  $('slotDrawerBackdrop').onclick = ev => { if (ev.target === $('slotDrawerBackdrop')) closeDrawer(); };
  $('btnCloseModal').onclick = closeModal;
  $('modalBackdrop').onclick = ev => { if (ev.target === $('modalBackdrop')) closeModal(); };
  window.addEventListener('keydown', ev => {
    if (!activeLayer) return;
    if (ev.key === 'Escape') {
      if (activeLayer === $('modalBackdrop')) closeModal(); else closeDrawer();
    } else if (ev.key === 'Tab') {
      const controls = [...activeLayer.querySelectorAll('button, input, select, textarea, a[href], summary, [tabindex="0"]')]
        .filter(node => !node.disabled && node.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (ev.shiftKey && document.activeElement === first || !ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        (ev.shiftKey ? last : first).focus();
      }
    }
  });

  $('btnCloneBuild').onclick = () => {
    const current = state.config.builds[state.activeBuildIndex];
    const clone = {...current, id: current.id + ' 副本'};
    delete clone._color;
    placeBuild(state, clone, 'add');
    rosterChanged();
  };

  $('btnNewBuild').onclick = () => {
    placeBuild(state, buildStrikerBaseline(state.catalog, '新建基准配装 ' + (state.config.builds.length + 1)), 'add');
    rosterChanged();
  };

  restoreDefaultComparison();
}

if (simulator) init().catch(e => {
  showAlert('初始化失败：' + (e.message ?? String(e)), 'error');
});
