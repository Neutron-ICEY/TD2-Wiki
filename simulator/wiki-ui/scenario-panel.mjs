import {representativeNpc, representativeNpcs} from '../encounter.mjs';
import {el, fmtCompact, rangeControl, setRangeValue} from './ui-helpers.mjs';
import {availableRole, difficulties, roleButtons, roleName} from './npc-controls.mjs';

const ESCALATION_TIERS = [
  [0, '关闭 (×1.0)'],
  [1, '分阶 1 (×2.0)'],
  [2, '分阶 2 (×3.5)'],
  [3, '分阶 3 (×5.5)'],
  [4, '分阶 4 (×8.0)'],
];

function detectTargetMode(target) {
  return target?.kind === 'npc-preset' || target?.kind === 'npc' ? 'npc' : 'invincible';
}

function currentOocRatio(target) {
  if (typeof target?.outOfCoverRatio === 'number' && Number.isFinite(target.outOfCoverRatio)) {
    return Math.min(1, Math.max(0, target.outOfCoverRatio));
  }
  return target?.outOfCover === false ? 0 : 1;
}

/** Extract armor percentage (0–100) from an invincible (or legacy generic) target. */
function readInvincibleArmorPct(target) {
  if (target?.kind === 'invincible' && typeof target.armorRatio === 'number') {
    return Math.min(100, Math.max(0, Math.round(target.armorRatio * 100)));
  }
  if (target?.pool === 'health') return 0;
  if (target?.pool === 'ordinaryArmor') return 100;
  const a = typeof target?.armor === 'number' ? target.armor : 0;
  const h = typeof target?.health === 'number' ? target.health : 0;
  const tot = a + h;
  return tot > 0 ? Math.round((a / tot) * 100) : 67;
}

/** Write clean invincible weighted-ratio target onto scenario. */
function writeInvincibleTarget(s, armorPct) {
  const ratio = currentOocRatio(s.target);
  const pct = Math.min(100, Math.max(0, Math.round(Number(armorPct) || 0)));
  s.target = {
    kind: 'invincible',
    id: '无敌靶子',
    name: '无敌靶子',
    armorRatio: pct / 100,
    outOfCover: ratio > 0,
    outOfCoverRatio: ratio,
    headEligible: true,
    critEligible: true,
  };
}

/** Write clean representative NPC preset target onto scenario. */
function writeNpcPresetTarget(s, catalog, {archetype = 'assault', role = 'Elite', difficulty = 4, party = 4, escalationTier = 0} = {}) {
  const ratio = currentOocRatio(s.target);
  const summaries = representativeNpcs(catalog, difficulty);
  const sum = summaries.find(x => x.archetype === archetype) ?? summaries[0];
  const validRole = availableRole(sum, role);
  const esc = difficulty === 4 ? escalationTier : 0;
  const roleLabel = roleName(validRole);
  s.target = {
    kind: 'npc-preset',
    id: `${roleLabel}${sum.name}`,
    archetype: sum.archetype,
    role: validRole,
    level: 40,
    difficulty,
    party,
    escalationTier: esc,
    repeat: true,
    outOfCover: ratio > 0,
    outOfCoverRatio: ratio,
  };
}

/** Simulation runs automatically after every edit; this bar only reports progress and offers a retry after a failure. */
export function updateRunControls(container, {busy, dirty, failed}) {
  const status = container.querySelector('[data-sim=runStatusText]'), retry = container.querySelector('[data-sim=btnRetrySim]');
  if (!status || !retry) return;
  const state = busy || dirty && !failed ? 'busy' : failed ? 'failed' : 'complete';
  status.replaceChildren(state === 'busy' ? '计算中…' : state === 'failed' ? '模拟失败' : '模拟已完成');
  if (state === 'busy') status.prepend(el('td2-loading', {variant: 'compact'}));
  status.className = 'run-status-text is-' + state;
  retry.hidden = state !== 'failed';
}

export function renderScenarioPanel(container, ctx) {
  const {
    catalog, scenario: s,
    onMutate, onRun,
  } = ctx;
  container.replaceChildren();

  const sec = el('section', {className: 'hud-section'});
  const presets = ctx.scenarioPresets ?? [];
  const presetMenu = el('div', {className: 'td2-menu-popover td2-frame', role: 'menu', hidden: true},
    el('span', {className: 'td2-frame-corners', 'aria-hidden': 'true'},
      ...['nw', 'ne', 'sw', 'se'].map(dir => el('span', {className: 'td2-corner-node td2-corner-' + dir}))),
    ...presets.map(preset => el('button', {
      type: 'button', className: 'td2-menu-item', role: 'menuitem',
      onClick: () => {
        presetMenu.hidden = true;
        presetBtn.setAttribute('aria-expanded', 'false');
        ctx.onApplyPreset?.(preset);
      },
    }, preset.name)),
  );
  const presetBtn = el('button', {
    type: 'button', className: 'hud-btn hud-btn-sm',
    'aria-haspopup': 'menu', 'aria-expanded': 'false',
    onClick: ev => {
      ev.stopPropagation();
      const opening = presetMenu.hidden;
      presetMenu.hidden = !opening;
      presetBtn.setAttribute('aria-expanded', String(opening));
      if (opening) {
        const closeOnOutside = e => {
          if (!presetWrap.contains(e.target)) {
            presetMenu.hidden = true;
            presetBtn.setAttribute('aria-expanded', 'false');
            document.removeEventListener('pointerdown', closeOnOutside, true);
          }
        };
        document.addEventListener('pointerdown', closeOnOutside, {capture: true, signal: ctx.signal});
      }
    },
  }, '预设靶子');
  const presetWrap = el('div', {className: 'td2-menu-wrap'}, presetBtn, presetMenu);

  sec.append(el('div', {className: 'hud-sec-head'},
    el('h2', {className: 'hud-sec-title'}, '战斗场景'),
    el('div', {className: 'row-inline', style: {gap: '6px'}},
      presets.length ? presetWrap : null,
      el('button', {type: 'button', className: 'hud-btn hud-btn-sm', onClick: ctx.onResetTarget}, '重置靶子'),
    ),
  ));

  const commonGrid = el('div', {className: 'form-grid'});

  const hitInp = el('input', {
    type: 'number', min: 0, max: 100, step: 5, value: Number(((s.hitChance ?? 1) * 100).toFixed(1)),
    onChange: () => { s.hitChance = Math.min(1, Math.max(0, (Number(hitInp.value) || 0) / 100)); onMutate(false); },
  });
  commonGrid.append(el('div', {className: 'field'}, el('label', {}, '命中率（%）'), hitInp));

  const hsInp = el('input', {
    type: 'number', min: 0, max: 100, step: 5, value: Number(((s.headGivenHit ?? 0) * 100).toFixed(1)),
    onChange: () => { s.headGivenHit = Math.min(1, Math.max(0, (Number(hsInp.value) || 0) / 100)); onMutate(false); },
  });
  commonGrid.append(el('div', {className: 'field'}, el('label', {}, '命中后爆头率（%）'), hsInp));

  const distInp = el('input', {
    type: 'number', min: 0, max: 200, step: 1, value: s.distanceM ?? 10,
    onChange: () => { s.distanceM = Math.max(0, Number(distInp.value) || 0); onMutate(false); },
  });
  commonGrid.append(el('div', {className: 'field'}, el('label', {}, '交战距离（米）'), distInp));

  const oocPct = Math.round(currentOocRatio(s.target) * 100);
  const oocInp = el('input', {
    type: 'number', min: 0, max: 100, step: 5, value: oocPct,
    onChange: () => {
      const r = Math.min(1, Math.max(0, (Number(oocInp.value) || 0) / 100));
      s.target.outOfCoverRatio = r;
      s.target.outOfCover = r > 0;
      onMutate(false);
    },
  });
  commonGrid.append(el('div', {className: 'field'}, el('label', {}, '掩体外比例（%）'), oocInp));

  const mode = detectTargetMode(s.target);
  const targetSel = el('select', {
    onChange: () => {
      if (targetSel.value === 'invincible') {
        writeInvincibleTarget(s, 67);
      } else {
        writeNpcPresetTarget(s, catalog, {archetype: 'assault', role: 'Elite', difficulty: 4, party: 4, escalationTier: 0});
      }
      onMutate(true);
    },
  },
    el('option', {value: 'invincible', selected: mode === 'invincible'}, '无敌靶子'),
    el('option', {value: 'npc', selected: mode === 'npc'}, '真实 NPC'),
  );
  commonGrid.append(el('div', {className: 'field'}, el('label', {}, '靶子类型'), targetSel));

  sec.append(commonGrid);

  renderTargetInlineBar(sec, ctx, mode);

  sec.append(el('div', {className: 'scenario-run-row'},
    el('span', {'data-sim': 'runStatusText', role: 'status'}),
    el('button', {type: 'button', 'data-sim': 'btnRetrySim', className: 'hud-btn hud-btn-sm hud-btn-ghost', hidden: true, onClick: () => onRun()}, '重试'),
  ));

  updateRunControls(sec, ctx);
  s.kills = {mode: 'entity'};
  s.switchUs = 0;
  container.append(sec);
}

function renderTargetInlineBar(parent, ctx, mode) {
  const {catalog, scenario: s, onMutate} = ctx;
  const bar = el('div', {className: 'npc-inline-bar'});

  if (mode === 'invincible') {
    // Normalize legacy generic targets into kind:'invincible'
    if (s.target?.kind !== 'invincible') writeInvincibleTarget(s, readInvincibleArmorPct(s.target));
    const armorPct = readInvincibleArmorPct(s.target);
    const healthSpan = el('span', {className: 'num muted'}, `生命值 ${100 - armorPct}%`);

    const numInp = el('input', {
      type: 'number', min: 0, max: 100, step: 1, value: armorPct,
      style: {width: '72px', minHeight: '28px'},
      'aria-label': '装甲比例（0 到 100）',
      onChange: () => {
        const p = Math.min(100, Math.max(0, Math.round(Number(numInp.value) || 0)));
        numInp.value = String(p);
        setRangeValue(slider, p);
        healthSpan.textContent = `生命值 ${100 - p}%`;
        writeInvincibleTarget(s, p);
        onMutate(false);
      },
    });

    const slider = rangeControl({
      'aria-label': '装甲占比', min: 0, max: 100, step: 1, value: armorPct,
      onInput: () => {
        const p = Number(slider.value);
        numInp.value = String(p);
        healthSpan.textContent = `生命值 ${100 - p}%`;
        writeInvincibleTarget(s, p);
        onMutate(false);
      },
    });

    bar.append(
      el('div', {className: 'row-inline', style: {gap: '10px', flexWrap: 'wrap'}},
        el('span', {className: 'field-label'}, '装甲占比（%）'),
        numInp,
        el('div', {style: {flex: '1 1 200px', minWidth: '140px'}}, slider),
        healthSpan,
      ),
      el('div', {className: 'npc-meta-line'},
        '提示：无敌靶子不会死亡、无溢出伤害，击杀触发类天赋无法自动触发。',
      ),
    );
  } else {
    // Normalize legacy npc target to representative npc-preset
    if (s.target?.kind !== 'npc-preset') {
      writeNpcPresetTarget(s, catalog, {archetype: 'assault', role: 'Elite', difficulty: 4, party: 4, escalationTier: 0});
    }
    const t = s.target;
    const summaries = representativeNpcs(catalog, t.difficulty ?? 4);
    const curSum = summaries.find(x => x.archetype === t.archetype) ?? summaries[0];
    const isHeroic = Number(t.difficulty ?? 4) === 4;
    if (!isHeroic) t.escalationTier = 0;

    // Keep fixed 5-column layout across all difficulties so Escalation never causes layout jump
    const row = el('div', {className: 'form-grid npc-fields'});

    const archSel = el('select', {
      onChange: () => {
        writeNpcPresetTarget(s, catalog, {
          archetype: archSel.value,
          role: t.role,
          difficulty: Number(t.difficulty ?? 4),
          party: Number(t.party ?? 4),
          escalationTier: Number(t.escalationTier ?? 0),
        });
        onMutate(true);
      },
    }, ...summaries.map(x => el('option', {value: x.archetype, selected: t.archetype === x.archetype}, x.name)));
    row.append(el('div', {className: 'field'}, el('label', {}, '代表兵种'), archSel));

    const roleBtns = roleButtons(curSum, t, role => {
      writeNpcPresetTarget(s, catalog, {...t, role});
      onMutate(true);
    });
    row.append(el('div', {className: 'field'}, el('label', {}, '老练度'), roleBtns));

    const diffSel = el('select', {
      onChange: () => {
        const nextDiff = Number(diffSel.value);
        writeNpcPresetTarget(s, catalog, {
          archetype: t.archetype,
          role: t.role,
          difficulty: nextDiff,
          party: Number(t.party ?? 4),
          escalationTier: nextDiff === 4 ? Number(t.escalationTier ?? 0) : 0,
        });
        onMutate(true);
      },
    }, ...difficulties.map(([v, txt]) =>
      el('option', {value: String(v), selected: Number(t.difficulty ?? 4) === v}, txt),
    ));
    row.append(el('div', {className: 'field'}, el('label', {}, '难度'), diffSel));

    const partySel = el('select', {
      onChange: () => {
        writeNpcPresetTarget(s, catalog, {
          archetype: t.archetype,
          role: t.role,
          difficulty: Number(t.difficulty ?? 4),
          party: Number(partySel.value),
          escalationTier: Number(t.escalationTier ?? 0),
        });
        onMutate(true);
      },
    }, ...[[1, '1 人'], [2, '2 人'], [3, '3 人'], [4, '4 人']].map(([v, txt]) =>
      el('option', {value: String(v), selected: Number(t.party ?? 4) === v}, txt),
    ));
    row.append(el('div', {className: 'field'}, el('label', {}, '人数'), partySel));

    const escSel = el('select', {
      disabled: !isHeroic,
      title: isHeroic ? '英雄难度恶化分阶倍率' : '仅英雄难度可用',
      onChange: () => {
        if (!isHeroic) return;
        writeNpcPresetTarget(s, catalog, {
          archetype: t.archetype,
          role: t.role,
          difficulty: 4,
          party: Number(t.party ?? 4),
          escalationTier: Number(escSel.value),
        });
        onMutate(true);
      },
    }, ...ESCALATION_TIERS.map(([v, txt]) =>
      el('option', {value: String(v), selected: (isHeroic ? Number(t.escalationTier ?? 0) : 0) === v}, txt),
    ));
    row.append(el('div', {className: 'field'}, el('label', {}, '恶化变量'), escSel));

    bar.append(row);

    try {
      const proj = representativeNpc(catalog, t);
      const parts = [
        '生命值 ', el('b', {className: 'num'}, fmtCompact(proj.health)),
        ' · 装甲 ', el('b', {className: 'num'}, fmtCompact(proj.ordinaryArmor)),
      ];
      if (t.difficulty === 5 && t.role === 'Named' && catalog.combat.npcs[proj.uid].faction === 'Legendary') {
        parts.unshift('白牙标准具名 · ');
      }
      if (proj.ordinaryArmor > 0) {
        const ratioPct = Math.round(proj.armorRatioForBurst * 100);
        parts.push(` · ${ratioPct}%装甲：${100 - ratioPct}%生命值`);
      }
      if (proj.part > 0) {
        const plate = proj.mechanical ? '躯干甲' : '头盔';
        parts.push(' · 可破坏装甲板 ', el('b', {className: 'num'}, fmtCompact(proj.part)),
          ` [${plate} · 按生命值伤害估算]`);
      }
      if (!proj.headEligible) {
        parts.push(' · 无原生爆头判定');
      }
      bar.append(el('div', {className: 'npc-meta-line'}, ...parts));
    } catch (e) {
      bar.append(el('div', {className: 'error-box'}, e.reasons?.join('、') ?? e.message));
    }
  }

  parent.append(bar);
}
