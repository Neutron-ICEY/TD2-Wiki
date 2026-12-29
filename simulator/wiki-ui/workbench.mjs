import {readCombatCatalog} from '../catalog.mjs';
import {artworkReady} from '../../ui/calculators/artwork-ready.mjs';
import {mountSimulator} from './shell.mjs';
import {assetUrl, fetchData, pageUrl} from './platform.mjs';
import {wikiTooltip} from '../../ui/calculators/header.js';
import {slotWeaponModel} from './prototype-state.mjs';
import {describeTalent} from '../mechanisms.mjs';
import {readPrototypeCatalog, withPrototypeCatalog} from '../prototypes.mjs';
import {countBuildAttributes, renderLoadoutPanel} from './loadout-panel.mjs';
import {MAX_BUILDS, createLeaveGuard, limitHint, moveBuild, placeBuild, removeBuild, uniqueName} from './comparison.mjs';
import {readNativeLoadout} from './loadout-transfer.mjs';
import {placementButtons, renderExport, renderImport} from './transfer-panel.mjs';
import {
  buildColorValue, computeGearSupport, computeWeaponSupport,
  el, ensureBuildColors, uiIconUrl,
} from './ui-helpers.mjs';

// The host owns its metric, scenario, result and Worker protocol. Everything here is scoped to one mount.
export async function startWorkbench(simulator, signal, runtimeTitle, tool) {
  simulator.classList.add('td2-simulator', 'td2-calc-' + tool.id);
  const $ = key => simulator.querySelector('[data-sim="' + key + '"]');
  const leaveGuard = createLeaveGuard(globalThis);

  let host;
  const editorState = {details: new Map(), batch: {sec: '暴击机率', mod: null, aug: null}};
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
    failed: false,
    runVersion: 0,
    autoTimer: null,
  };

  function showAlert(message, level = 'info') {
    const box = $('globalAlert');
    if (!message) { box.hidden = true; return; }
    box.textContent = message;
    box.dataset.level = level;
    box.hidden = false;
  }

  function onMessageError() {
    disposeWorker(new Error('无法读取计算结果，请重试。'));
  }

  function disposeWorker(reason) {
    if (state.worker) {
      state.worker.removeEventListener('messageerror', onMessageError);
      state.worker.onmessage = state.worker.onerror = null;
      state.worker.terminate();
    }
    state.worker = null;
    if (state.liveJob) {
      state.liveJob.reject(reason ?? new Error('计算已取消'));
      state.liveJob = null;
    }
  }

  function callWorker(action, body) {
    const id = ++state.requestId;
    return new Promise((resolve, reject) => {
      state.liveJob = {id, action, resolve, reject};
      try {
        state.worker.postMessage({id, action, ...body});
      } catch (error) {
        disposeWorker(error);
      }
    });
  }

  async function ensureWorker() {
    if (state.worker) return;
    state.worker = tool.createWorker();
    state.worker.onmessage = ({data}) => {
      if (data.id !== state.liveJob?.id) return;
      const job = state.liveJob;
      state.liveJob = null;
      if (data.ok) job.resolve(data.result ?? data.revision);
      else { if (job.action === 'load') disposeWorker(); job.reject(new Error(data.error)); }
    };
    state.worker.addEventListener('messageerror', onMessageError);
    state.worker.onerror = e => disposeWorker(new Error(e.message || '计算中断，请重试。'));
    await callWorker('load', {base: state.baseBytes, combat: state.combatBytes, prototypes: state.protoBytes, ...host.workerData});
  }

  function invalidate() {
    cancelPendingSimulation();
    state.dirty = true;
    state.failed = false;
    host.invalidate?.();
    showAlert(null);
  }

  function onMutate(fullRedraw = true) {
    invalidate();
    if (fullRedraw) renderAll();
    else {
      renderBuildTabs();
      host.updateStatus();
    }
    leaveGuard.observe(state);
    scheduleSimulation();
  }

  // Every edit reruns the comparison. Sliders and typing settle for AUTO_RUN_DELAY_MS first;
  // discrete actions (talent modes, presets, imports, roster changes) call runNow and start at once.
  const AUTO_RUN_DELAY_MS = 250;
  function clearScheduledSimulation() {
    clearTimeout(state.autoTimer);
    state.autoTimer = null;
  }

  function scheduleSimulation() {
    clearScheduledSimulation();
    state.autoTimer = setTimeout(() => { state.autoTimer = null; void runSimulation(); }, AUTO_RUN_DELAY_MS);
  }

  function runNow() {
    clearScheduledSimulation();
    return runSimulation();
  }

  function cancelPendingSimulation() {
    if (!state.busy) return;
    state.runVersion++;
    disposeWorker();
    state.busy = false;
  }

  async function runSimulation() {
    clearScheduledSimulation();
    if (state.busy || signal.aborted) return;
    const version = ++state.runVersion;
    let jobs;
    try {
      jobs = host.plan();
    } catch (error) {
      state.dirty = true;
      state.failed = true;
      host.updateStatus();
      showAlert('配置校验失败：' + error.message, 'error');
      return;
    }
    state.busy = true;
    showAlert(null);
    host.scenario();
    try {
      await ensureWorker();
      if (version !== state.runVersion) return;
      const result = await host.calculate(jobs, callWorker);
      if (version !== state.runVersion) return;
      state.result = result;
      state.dirty = false;
      state.failed = false;
    } catch (error) {
      if (version !== state.runVersion) return;
      state.dirty = true;
      state.failed = true;
      showAlert(error.message, 'error');
    } finally {
      if (version === state.runVersion) {
        state.busy = false;
        host.scenario();
        host.results();
      }
    }
  }

  function changeOrder(from, to) {
    if (!moveBuild(state, from, to)) return;
    if (state.result && !state.dirty && !state.busy && host.reorder) {
      host.reorder(from, to);
      leaveGuard.observe(state);
      renderBuildTabs();
      host.results();
    } else rosterChanged();
  }

  function selectBuild(index) {
    state.activeBuildIndex = index;
    renderBuildTabs();
    renderLoadout();
    host.select?.();
  }

  function updateCaption(caption, build) {
    const weapon = slotWeaponModel(state.catalog, build)?.name ?? '未装配';
    const note = build.note?.trim();
    caption.textContent = note || weapon;
    caption.title = note ? note + '\n' + weapon : weapon;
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
      const caption = el('span', {className: 'build-tab-weapon'});
      updateCaption(caption, b);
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
        selectBuild(idx);
        holder.querySelectorAll('.build-tab-main')[idx].focus({preventScroll: true});
      };

      const tab = el('div', {
        className: 'build-tab' + (idx === state.activeBuildIndex ? ' active' : '') + (tool.baseline && idx === 0 ? ' is-baseline' : '') + (builds.length > 1 ? ' is-draggable' : ''),
        style: {'--tab-color': color},
        dataset: {index: String(idx)},
      },
        el('div', {className: 'build-tab-head'},
          el('button', {type: 'button', className: 'build-tab-main', role: 'tab', 'aria-selected': String(idx === state.activeBuildIndex),
            title: '拖动排序，或按 Alt + 左右方向键调整顺序',
            onKeydown: event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const dest = event.key === 'Home' ? 0 : event.key === 'End' ? builds.length - 1
                : Math.min(builds.length - 1, Math.max(0, idx + (event.key === 'ArrowRight' ? 1 : -1)));
              if (event.altKey) changeOrder(idx, dest);
              else selectBuild(dest);
              holder.querySelectorAll('.build-tab-main')[dest]?.focus({preventScroll: true});
            },
            onClick: () => { if (!tab.dataset.dragged) selectThis(); }},
            host.tabCode && el('b', {className: 'build-code'}, host.tabCode(idx)),
            el('span', {className: 'build-tab-name', title: b.id}, b.id),
          ),
          tool.baseline && idx === 0 ? el('span', {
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
              if (state.result && !state.dirty && !state.busy && host.remove) {
                host.remove(idx);
                leaveGuard.observe(state);
                renderAll();
              } else rosterChanged();
            },
          }, '×') : null,
        ),
        el('div', {className: 'build-tab-body', onClick: () => { if (!tab.dataset.dragged) selectThis(); }},
          caption,
          attrBar,
        ),
      );

      if (builds.length > 1) {
        // Avoid a native fling swallowing the next tap after a horizontal reorder.
        tab.addEventListener('touchmove', event => {
          if (tab.dataset.dragged && event.cancelable) event.preventDefault();
        }, {passive: false});
        tab.addEventListener('pointerdown', ev => {
          if (!ev.isPrimary || ev.button !== 0 || ev.target.closest('.build-tab-del')) return;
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
            if (moveEv.pointerId !== ev.pointerId) return;
            const rawDx = moveEv.clientX - startX;
            if (!dragging && Math.abs(rawDx) < 6) return;
            if (!dragging) {
              if (ev.pointerType === 'touch' && Math.abs(rawDx) <= Math.abs(moveEv.clientY - ev.clientY)) return;
              // A touch drag need not move focus before the cards change order.
              $('loadoutPanel').querySelector('.build-name-input:focus, .build-note-input:focus')?.blur();
              dragging = true;
              tab.dataset.dragged = '1';
              tab.setPointerCapture?.(ev.pointerId);
              tab.classList.add('is-dragging');
              tabs.forEach((node, j) => { if (j !== idx) node.classList.add('is-sliding'); });
            }
            const dx = Math.max(minDx, Math.min(maxDx, rawDx));
            tab.style.transform = `translate3d(${dx}px, 0, 0)`;
            // Clip the visual translation, but allow dropping onto a partially visible tab.
            const center = origin.left + origin.width / 2 + rawDx;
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
            if (commit) changeOrder(idx, targetIdx);
          };
          const onUp = e => { if (e.pointerId === ev.pointerId) finish(true); };
          const onCancel = e => { if (e.pointerId === ev.pointerId) finish(false); };
          window.addEventListener('pointermove', onMove, {signal});
          window.addEventListener('pointerup', onUp, {signal});
          window.addEventListener('pointercancel', onCancel, {signal});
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

  const teamPanel = tool.team ? el('div', {'data-sim': 'teamPanel'}) : null;

  function renderLoadout() {
    renderLoadoutPanel($('loadoutPanel'), {
      statsPanel: $('statsPanel'),
      signal,
      teamPanel, editorState, policy: host.policy,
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
        const tab = $('buildTabs').querySelector('.build-tab.active');
        const label = tab.querySelector('.build-tab-name');
        label.textContent = label.title = build.id;
        tab.querySelector('.build-tab-del')?.setAttribute('aria-label', '移除 ' + build.id);
        state.result = null;
        invalidate();
        leaveGuard.observe(state);
        void runNow();
      },
      onNoteChange: build => {
        // Blur may be the first event of a tab switch or drag. Keep the pointer target mounted.
        const index = state.config.builds.indexOf(build);
        const caption = $('buildTabs').querySelectorAll('.build-tab-weapon')[index];
        if (caption) updateCaption(caption, build);
        leaveGuard.observe(state);
      },
      onColorChange: colorKey => {
        const build = state.config.builds[state.activeBuildIndex];
        build._color = colorKey;
        leaveGuard.observe(state);
        renderBuildTabs();
        host.results();
      },
      prepareBuild: host.prepareBuild,
      onTalentChange: () => {
        const button = simulator.ownerDocument.activeElement;
        const label = button?.closest('.talent-mode-seg')?.getAttribute('aria-label');
        onMutate(true);
        if (label) {
          const group = [...$('loadoutPanel').querySelectorAll('.talent-mode-seg')].find(g => g.getAttribute('aria-label') === label);
          group?.querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
        }
        void runNow();
      },
      onMutate,
      openDrawer,
    });
  }

  function renderAll() {
    const team = teamPanel;
    const focusedTeamCtrl = team?.contains(document.activeElement) ? document.activeElement.dataset?.teamControl : null;
    renderBuildTabs();
    renderLoadout();
    host.scenario();
    if (focusedTeamCtrl) team.querySelector(`[data-team-control="${CSS.escape(focusedTeamCtrl)}"]`)?.focus({preventScroll: true});
    host.results();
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
      window.addEventListener('resize', positionLayer, {signal});
      document.addEventListener('scroll', positionLayer, {capture: true, signal});
      document.addEventListener('pointerdown', onOutsidePointerDown, {capture: true, signal});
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

  function renderVersionInfo() {
    const version = simulator.querySelector('.hud-version');
    version.style.setProperty('--info-icon', `url("${assetUrl('assets/ui/information.png')}")`);
    // The shell knows the Runtime's content address only after the bundle has been hashed.
    const build = runtimeTitle ? runtimeTitle.match(/-([0-9a-f]{20})\.js$/)?.[1] || '未知' : '本地开发版';
    wikiTooltip(version, tool.versionLabel + ' ' + build, signal);
    version.hidden = false;
  }

  function rosterChanged() {
    state.result = null;
    onMutate();
    void runNow();
  }

  function restoreDefaultComparison() {
    cancelPendingSimulation();
    const builds = host.defaults().map(doc => {
      const {build, reason} = readNativeLoadout(doc, host.validateImported, state.catalog);
      if (!build) throw new Error(reason);
      return build;
    });
    state.config = {schema: 2, build: state.catalog.build, builds, scenario: host.makeScene()};
    state.activeBuildIndex = state.baselineIndex = 0;
    host.reset?.();
    state.result = null;
    onMutate();
    leaveGuard.reset(state);
    return runNow();
  }

  function acceptBuild(build, action) {
    host.place?.(action);
    placeBuild(state, build, action);
    closeModal();
    rosterChanged();
  }

  function openPresetsModal() {
    openModal('预设方案', body => {
      const grid = el('div', {className: 'preset-grid'});
      const full = state.config.builds.length >= MAX_BUILDS;
      const hint = el('span', {className: 'muted', hidden: !full}, limitHint);
      for (const doc of host.presets) {
        const model = slotWeaponModel(state.catalog, doc);
        grid.append(el('article', {className: 'preset-card'},
          el('b', {className: 'preset-card-title'}, doc.name || doc.id),
          el('span', {className: 'preset-card-desc'}, [model?.name, ...(doc.tags ?? []), doc.author, doc.note].filter(Boolean).join(' · ')),
          placementButtons(full, action => {
            try {
              const loaded = readNativeLoadout(doc, host.validateImported, state.catalog);
              if (!loaded.build) throw new Error(loaded.reason);
              acceptBuild(loaded.build, action);
            } catch (error) { hint.hidden = false; hint.textContent = error.message; }
          })));
      }
      if (full) body.append(el('div', {className: 'row-inline preset-toolbar'}, hint));
      body.append(grid);
    });
  }


  /* ==================== Bootstrap ==================== */

  async function init() {
    mountSimulator(simulator, tool);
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
    signal.addEventListener('abort', () => {
      clearScheduledSimulation();
      ++state.runVersion;
      disposeWorker();
      hostObserver?.disconnect();
      leaveGuard.dispose();
      queueMicrotask(() => document._td2NavboxMotion?.());
    }, {once: true});
    if (document.body.classList.contains('simulator-preview') && new URLSearchParams(location.search).get('view') === 'wiki') {
      document.body.classList.add('wiki-width-preview', 'ns-0', 'action-view');
    }
    async function fetchFile(name) {
      const res = await fetchData(name);
      if (!res.ok) throw new Error('无法读取本地数据：' + name);
      return res;
    }

    const [baseBytes, combatBytes, protoBytes, talentDisplay, manifest] = await Promise.all([
      fetchFile('projection.json').then(r => r.arrayBuffer()),
      fetchFile('combat.json').then(r => r.arrayBuffer()),
      fetchFile('prototypes.json').then(r => r.arrayBuffer()),
      fetchFile('talent-display.json').then(r => r.json()),
      fetchFile('assets-manifest.json').then(r => r.json()),
      // Keep verifying the release's game update map independently of the Runtime version.
      fetchFile('game-updates.json').then(r => r.json()),
    ]);

    signal.throwIfAborted();
    state.baseBytes = baseBytes;
    state.combatBytes = combatBytes;
    state.protoBytes = protoBytes;
    state.manifest = manifest;
    $('lnkGuide').href = pageUrl(manifest.pages[tool.guide]);
    // Native prototype tile textures come from registered Files; workbench.css reads these variables.
    for (const [name, key] of [['--td2-proto-tile-bg', 'proto:bg'], ['--td2-proto-tile-bg2', 'proto:bg2'], ['--td2-proto-tile-quality', 'proto:quality']]) {
      simulator.style.setProperty(name, `url("${uiIconUrl(manifest, key)}")`);
    }
    state.armorByUid = new Map(manifest.armorPicker.flatMap(group =>
      group.rows.flatMap(row => row.members.map(uid => [uid, row]))));
    const baseCatalog = await readCombatCatalog(baseBytes, combatBytes);
    state.protoDb = protoBytes ? await readPrototypeCatalog(baseCatalog, protoBytes) : null;
    state.catalog = {...(state.protoDb ? withPrototypeCatalog(baseCatalog, state.protoDb) : baseCatalog), talentDisplay};
    signal.throwIfAborted();
    state.weaponStatus = computeWeaponSupport(state.catalog);
    state.gearStatus = computeGearSupport(state.catalog);
    state.talentStatus = new Map(Object.keys(state.catalog.combat.talents).map(u => [u, describeTalent(state.catalog, u)]));

    host = await tool.create({state, simulator, $, signal, onMutate, runNow, selectBuild, fetchFile});
    signal.throwIfAborted();
    renderVersionInfo();

    $('btnPresets').onclick = openPresetsModal;
    $('btnImportBuild').onclick = () => openModal('导入配装', body => renderImport(body, {
      catalog: state.catalog, armorPicker: state.manifest.armorPicker, validate: host.validateImported,
      full: state.config.builds.length >= MAX_BUILDS,
      apply(build, action, summary) {
        acceptBuild(build, action);
        showAlert(['已导入 ' + state.config.builds[state.activeBuildIndex].id, summary].filter(Boolean).join(' · '));
      },
    }));
    $('btnExportBuild').onclick = () => openModal('导出当前配装', body =>
      renderExport(body, state.config.builds[state.activeBuildIndex]));
    $('btnResetDefault').onclick = restoreDefaultComparison;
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
    }, {signal});

    $('btnCloneBuild').onclick = () => {
      const current = state.config.builds[state.activeBuildIndex];
      const clone = {...current, id: current.id + ' 副本'};
      delete clone._color;
      host.place?.('clone');
      placeBuild(state, clone, 'add');
      rosterChanged();
    };

    $('btnNewBuild').onclick = () => {
      host.place?.('add');
      placeBuild(state, host.newBuild('新建基准配装 ' + (state.config.builds.length + 1)), 'add');
      rosterChanged();
    };

    await restoreDefaultComparison();
    signal.throwIfAborted();
    if (!state.result) throw new Error($('globalAlert').textContent || '首次计算失败');
    await artworkReady(simulator, signal);
    signal.throwIfAborted();
  }

  await init();
}
