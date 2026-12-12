import {calculatorHeader} from '../../ui/calculators/header.js';

let nextId = 0;

export function mountSimulator(root) {
  const prefix = 'td2-sim-' + ++nextId + '-';
  root.innerHTML = `
    <div class="simulator-layout">
        <div class="hud-actions">
          <button type="button" data-sim="btnPresets" class="hud-btn">预设方案</button>
          <button type="button" data-sim="btnImportBuild" class="hud-btn">导入配装</button>
          <button type="button" data-sim="btnExportBuild" class="hud-btn">导出配装</button>
          <button type="button" data-sim="btnResetDefault" class="hud-btn">恢复基准</button>
          <a data-sim="lnkGuide" class="hud-btn" target="_blank" rel="noopener">使用指南</a>
        </div>

      <section class="build-strip" aria-label="配装方案对比栏">
        <div data-sim="buildTabs" class="build-tabs" role="tablist"></div>
        <div class="build-strip-actions">
          <button type="button" data-sim="btnCloneBuild" class="hud-btn hud-btn-sm" title="复制当前配装用于控制变量对比">+ 复制当前配装</button>
          <button type="button" data-sim="btnNewBuild" class="hud-btn hud-btn-sm" title="基于默认基准新增一套配装">+ 新建基准</button>
        </div>
      </section>

      <div data-sim="globalAlert" class="global-alert" role="status" aria-live="polite" hidden></div>

      <main class="workbench">
        <section class="pane-loadout" aria-label="配装配置">
          <div data-sim="loadoutPanel"></div>
          <div data-sim="statsPanel"></div>
        </section>

        <section class="pane-analysis" aria-label="战斗场景与模拟结果">
          <div data-sim="scenarioPanel"></div>
          <div data-sim="resultsPanel"></div>
        </section>
      </main>
    </div>

    <dialog data-sim="chartDialog" class="chart-dialog" aria-labelledby="${prefix}chartDialogTitle">
      <header class="modal-header"><h2 id="${prefix}chartDialogTitle" data-sim="chartDialogTitle">伤害曲线</h2><button type="button" data-sim="btnCloseCharts" class="hud-btn hud-btn-sm" autofocus>收起</button></header>
      <div data-sim="enlargedCharts"></div>
    </dialog>

    <div data-sim="slotDrawerBackdrop" class="drawer-backdrop" hidden>
      <aside data-sim="slotDrawer" class="slot-drawer td2-frame" role="dialog" aria-modal="true" aria-labelledby="${prefix}slotDrawerTitle">
        <div class="td2-frame-corners"><span class="td2-corner-node td2-corner-nw"></span><span class="td2-corner-node td2-corner-ne"></span><span class="td2-corner-node td2-corner-sw"></span><span class="td2-corner-node td2-corner-se"></span></div>
        <div class="drawer-header">
          <div>
            <span data-sim="slotDrawerKicker" class="drawer-kicker">装备配置</span>
            <h2 id="${prefix}slotDrawerTitle" data-sim="slotDrawerTitle">编辑槽位</h2>
          </div>
          <div data-sim="slotDrawerActions" class="drawer-actions"></div>
          <button type="button" data-sim="btnCloseDrawer" class="hud-btn hud-btn-sm">完成</button>
        </div>
        <div data-sim="slotDrawerBody" class="drawer-body"></div>
      </aside>
    </div>

    <div data-sim="modalBackdrop" class="modal-backdrop" hidden>
      <div data-sim="modalDialog" class="modal-dialog td2-frame" role="dialog" aria-modal="true" aria-labelledby="${prefix}modalTitle">
        <div class="td2-frame-corners"><span class="td2-corner-node td2-corner-nw"></span><span class="td2-corner-node td2-corner-ne"></span><span class="td2-corner-node td2-corner-sw"></span><span class="td2-corner-node td2-corner-se"></span></div>
        <div class="modal-header">
          <h2 id="${prefix}modalTitle" data-sim="modalTitle">窗口</h2>
          <button type="button" data-sim="btnCloseModal" class="hud-btn hud-btn-sm">关闭</button>
        </div>
        <div data-sim="modalBody" class="modal-body"></div>
      </div>
    </div>
  `;
  const actions = root.querySelector('.hud-actions');
  const layout = actions.parentNode;
  const header = calculatorHeader('配装伤害模拟器', actions);
  layout.prepend(header);
}
