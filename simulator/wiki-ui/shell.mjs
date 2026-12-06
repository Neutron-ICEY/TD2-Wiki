export function mountSimulator(root) {
  root.innerHTML = `
    <div class="simulator-layout">
      <header class="hud-header">
        <div class="hud-brand">
          <span class="hud-accent-bar" aria-hidden="true"></span>
          <div class="hud-title-group">
            <h1>TD2 配装伤害模拟器</h1>
            <a id="versionInfo" class="hud-info td2-status-icon" href="https://td2.huijiwiki.com/wiki/指南-配装伤害模拟器" target="_blank" rel="noopener"></a>
          </div>
        </div>
        <div class="hud-actions">
          <button type="button" id="btnPresets" class="hud-btn">预设方案</button>
          <button type="button" id="btnImportBuild" class="hud-btn">导入配装</button>
          <button type="button" id="btnExportBuild" class="hud-btn">导出配装</button>
          <button type="button" id="btnResetDefault" class="hud-btn">恢复基准</button>
        </div>
      </header>

      <section class="build-strip" aria-label="配装方案对比栏">
        <div id="buildTabs" class="build-tabs" role="tablist"></div>
        <div class="build-strip-actions">
          <button type="button" id="btnCloneBuild" class="hud-btn hud-btn-sm" title="复制当前配装用于控制变量对比">+ 复制当前配装</button>
          <button type="button" id="btnNewBuild" class="hud-btn hud-btn-sm" title="基于默认基准新增一套配装">+ 新建基准</button>
        </div>
      </section>

      <div id="globalAlert" class="global-alert" role="status" aria-live="polite" hidden></div>

      <main class="workbench">
        <section class="pane-loadout" aria-label="配装配置">
          <div id="loadoutPanel"></div>
          <div id="statsPanel"></div>
        </section>

        <section class="pane-analysis" aria-label="战斗场景与模拟结果">
          <div id="scenarioPanel"></div>
          <div id="resultsPanel"></div>
        </section>
      </main>
    </div>

    <dialog id="chartDialog" class="chart-dialog" aria-labelledby="chartDialogTitle">
      <header class="modal-header"><h2 id="chartDialogTitle">伤害曲线</h2><button type="button" id="btnCloseCharts" class="hud-btn hud-btn-sm" autofocus>收起</button></header>
      <div id="enlargedCharts"></div>
    </dialog>

    <div id="slotDrawerBackdrop" class="drawer-backdrop" hidden>
      <aside id="slotDrawer" class="slot-drawer td2-frame" role="dialog" aria-modal="true" aria-labelledby="slotDrawerTitle">
        <div class="td2-frame-corners"><span class="td2-corner-node td2-corner-nw"></span><span class="td2-corner-node td2-corner-ne"></span><span class="td2-corner-node td2-corner-sw"></span><span class="td2-corner-node td2-corner-se"></span></div>
        <div class="drawer-header">
          <div>
            <span id="slotDrawerKicker" class="drawer-kicker">装备配置</span>
            <h2 id="slotDrawerTitle">编辑槽位</h2>
          </div>
          <div id="slotDrawerActions" class="drawer-actions"></div>
          <button type="button" id="btnCloseDrawer" class="hud-btn hud-btn-sm">完成</button>
        </div>
        <div id="slotDrawerBody" class="drawer-body"></div>
      </aside>
    </div>

    <div id="modalBackdrop" class="modal-backdrop" hidden>
      <div id="modalDialog" class="modal-dialog td2-frame" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <div class="td2-frame-corners"><span class="td2-corner-node td2-corner-nw"></span><span class="td2-corner-node td2-corner-ne"></span><span class="td2-corner-node td2-corner-sw"></span><span class="td2-corner-node td2-corner-se"></span></div>
        <div class="modal-header">
          <h2 id="modalTitle">窗口</h2>
          <button type="button" id="btnCloseModal" class="hud-btn hud-btn-sm">关闭</button>
        </div>
        <div id="modalBody" class="modal-body"></div>
      </div>
    </div>
  `;
}
