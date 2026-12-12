import {representativeNpc, representativeNpcs} from '../encounter.mjs';
import {el, fmtCompact, rangeControl, setRangeValue} from './ui-helpers.mjs';

const ROLE_DEFS = [
  {role: 'None', label: '一般', cls: 'npc-role-red'},
  {role: 'Veteran', label: '老练', cls: 'npc-role-purple'},
  {role: 'Elite', label: '精英', cls: 'npc-role-gold'},
  {role: 'Named', label: '具名', cls: 'npc-role-named'},
];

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
  const validRole = sum.validRoles.includes(role)
    ? role
    : (sum.validRoles.includes('Elite') ? 'Elite' : sum.validRoles[0]);
  const esc = difficulty === 4 ? escalationTier : 0;
  const roleLabel = ROLE_DEFS.find(r => r.role === validRole)?.label ?? validRole;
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

/** Build the 5 clean team-buff categories dynamically from native catalog talents. */
function buildTeamBuffCatalog(talentStatus) {
  const all = [...talentStatus.values()];
  const byAdapter = adapter => all.filter(t => t.adapter === adapter);

  const groups = [];
  const coyote = byAdapter('coyote')[0];
  if (coyote) {
    const p = coyote.params ?? [15, 25, 0.25, 0.1, 0.1, 0.25];
    groups.push({
      key: 'coyote',
      label: '群体本能（土狼面具）',
      recipient: 'player',
      variants: [
        {id: 'near', label: `0–${p[0]}m（+${Math.round(p[2] * 100)}% 暴伤）`, uid: coyote.uid, hitDistanceM: Math.max(1, p[0] - 5)},
        {id: 'mid', label: `${p[0]}–${p[1]}m（+${Math.round(p[3] * 100)}% 暴率 / +${Math.round(p[4] * 100)}% 暴伤）`, uid: coyote.uid, hitDistanceM: (p[0] + p[1]) / 2},
        {id: 'far', label: `${p[1]}m+（+${Math.round(p[5] * 100)}% 暴率）`, uid: coyote.uid, hitDistanceM: p[1] + 5},
      ],
    });
  }

  const future = byAdapter('future')[0];
  const futureChest = byAdapter('futureChest')[0];
  if (future) {
    const basePct = Math.round((future.params?.[0] ?? 0.15) * 100);
    const chestPct = Math.round(((future.params?.[0] ?? 0.15) + (futureChest?.params?.[2] ?? 0.1)) * 100);
    groups.push({
      key: 'future',
      label: '地面控制（未来主动权）',
      recipient: 'player',
      variants: [
        {id: 'base', label: `基础 4 件（+${basePct}% 总武伤）`, uid: future.uid, chest: false},
        {id: 'chest', label: `含未来胸甲（+${chestPct}% 总武伤）`, uid: future.uid, chest: true},
      ],
    });
  }

  const opp = byAdapter('opportunistic').sort((a, b) => (a.params?.[0] ?? 0) - (b.params?.[0] ?? 0));
  if (opp.length) {
    groups.push({
      key: 'opportunistic',
      label: '投机取巧（敌方易伤）',
      recipient: 'target',
      variants: opp.map(d => ({
        id: d.uid,
        label: `${d.name}（+${Math.round((d.params?.[0] ?? 0) * 100)}% 易伤）`,
        uid: d.uid,
      })),
    });
  }

  const ovw = byAdapter('overwatch').sort((a, b) => (a.params?.[1] ?? 0) - (b.params?.[1] ?? 0));
  if (ovw.length) {
    groups.push({
      key: 'overwatch',
      label: '掩体掩护',
      recipient: 'player',
      variants: ovw.map(d => ({
        id: d.uid,
        label: `${d.name}（+${Math.round((d.params?.[1] ?? 0) * 100)}% 总武伤）`,
        uid: d.uid,
      })),
    });
  }

  const vind = byAdapter('vindictive').sort((a, b) => (a.params?.[1] ?? 0) - (b.params?.[1] ?? 0));
  if (vind.length) {
    groups.push({
      key: 'vindictive',
      label: '报复之心',
      recipient: 'player',
      variants: vind.map(d => ({
        id: d.uid,
        label: `${d.name}（+${Math.round((d.params?.[1] ?? 0) * 100)}% 暴率/暴伤）`,
        uid: d.uid,
      })),
    });
  }
  return groups;
}

function matchTeamGroupAndVariant(groups, entry, talentStatus) {
  const adapter = talentStatus.get(entry.uid)?.adapter;
  const g = groups.find(x => x.key === adapter) ?? groups[0];
  if (!g) return {group: null, variant: null};
  if (g.key === 'coyote') {
    const d = entry.hitDistanceM ?? 10;
    const v = d < 15 ? g.variants[0] : d <= 25 ? g.variants[1] : g.variants[2];
    return {group: g, variant: v ?? g.variants[0]};
  }
  if (g.key === 'future') {
    const v = entry.chest ? g.variants[1] : g.variants[0];
    return {group: g, variant: v ?? g.variants[0]};
  }
  const v = g.variants.find(x => x.uid === entry.uid) ?? g.variants[0];
  return {group: g, variant: v};
}

function applyVariantToTeamEntry(entry, group, variant) {
  entry.uid = variant.uid;
  entry.recipient = group.recipient;
  if (variant.hitDistanceM != null) entry.hitDistanceM = variant.hitDistanceM;
  else delete entry.hitDistanceM;
  if (group.key === 'future') {
    if (variant.chest) entry.chest = true;
    else delete entry.chest;
  } else {
    delete entry.chest;
  }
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
  const teamList = ctx.build ? (ctx.build._team ?? []) : (s.team ?? []);
  const teamCount = teamList.length;
  const advLabel = `队友增益与敌方减益${teamCount ? ` · 已启用 ${teamCount} 项` : ''}`;
  let advDet = ctx.teamPanel.querySelector('details');
  if (!advDet) {
    advDet = el('details', {className: 'hud-details', open: teamCount > 0}, el('summary'));
    ctx.teamPanel.append(advDet);
  }
  advDet.firstElementChild.textContent = advLabel;
  const previousFocus = advDet.contains(document.activeElement) ? document.activeElement.dataset.teamControl : null;
  const advBody = el('div', {className: 'details-body'});
  renderAdvancedScenario(advBody, ctx);
  if (advDet.children[1]) advDet.children[1].replaceWith(advBody);
  else advDet.append(advBody);
  if (previousFocus) advBody.querySelector(`[data-team-control="${CSS.escape(previousFocus)}"]`)?.focus({preventScroll: true});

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

    // Separate color-coded quality/role selector
    const roleBtns = el('div', {className: 'segmented segmented-sm npc-role-seg', role: 'group', 'aria-label': '老练度'},
      ...ROLE_DEFS.map(rd => {
        const valid = curSum.validRoles.includes(rd.role);
        const legendaryNamed = t.difficulty === 5 && rd.role === 'Named' && t.archetype !== 'hunter';
        return el('button', {
          type: 'button',
          disabled: !valid,
          title: valid ? (legendaryNamed ? '白牙标准具名' : rd.label) : legendaryNamed
            ? `${curSum.name}缺少可核实的白牙标准具名原型` : `${curSum.name}无此老练度`,
          'aria-pressed': String(t.role === rd.role),
          className: `${rd.cls}${t.role === rd.role ? ' active' : ''}`,
          onClick: () => {
            if (!valid) return;
            writeNpcPresetTarget(s, catalog, {
              archetype: t.archetype,
              role: rd.role,
              difficulty: Number(t.difficulty ?? 4),
              party: Number(t.party ?? 4),
              escalationTier: Number(t.escalationTier ?? 0),
            });
            onMutate(true);
          },
        }, rd.label);
      }),
    );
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
    }, ...[[1, '一般'], [2, '困难'], [3, '挑战'], [4, '英雄'], [6, '大师'], [5, '传奇']].map(([v, txt]) =>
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

function renderAdvancedScenario(body, ctx) {
  const {scenario: s, talentStatus, onMutate} = ctx;
  s.kills = {mode: 'entity'};
  s.switchUs = 0;

  const groups = buildTeamBuffCatalog(talentStatus);
  const getTeam = () => (ctx.build ? (ctx.build._team ?? []) : (s.team ?? []));
  const setTeam = next => {
    if (ctx.build) ctx.build._team = next;
    else s.team = next;
  };
  const team = getTeam();
  const durationUs = s.durationUs ?? 60_000_000;

  // Helper to classify a Coyote hitDistanceM into band id ('near' | 'mid' | 'far')
  const coyoteBandOf = (entry, coyoteParams) => {
    const p = coyoteParams ?? [15, 25];
    const d = entry.hitDistanceM ?? 10;
    return d < p[0] ? 'near' : d <= p[1] ? 'mid' : 'far';
  };

  const list = el('div', {className: 'team-buff-grid'});

  for (const group of groups) {
    const row = el('div', {className: 'team-buff-row'});
    const labelWrap = el('div', {className: 'team-buff-label'},
      el('b', {}, group.label),
      group.key === 'coyote'
        ? el('span', {className: 'muted', style: {fontSize: '11px'}}, '同距离与自身不叠加，不同距离可共存')
        : null,
    );

    if (group.key === 'coyote') {
      const coyoteDef = [...talentStatus.values()].find(t => t.adapter === 'coyote');
      const bandWrap = el('div', {className: 'row-inline', style: {gap: '8px', flexWrap: 'wrap'}});
      for (const v of group.variants) {
        const isChecked = team.some(e =>
          talentStatus.get(e.uid)?.adapter === 'coyote' && coyoteBandOf(e, coyoteDef?.params) === v.id,
        );
        const chk = el('input', {
          type: 'checkbox',
          dataset: {teamControl: group.key + '-' + v.id},
          checked: isChecked,
          onChange: () => {
            const next = getTeam().filter(e =>
              !(talentStatus.get(e.uid)?.adapter === 'coyote' && coyoteBandOf(e, coyoteDef?.params) === v.id),
            );
            if (chk.checked) {
              const entry = {source: `队友土狼(${v.id})`, startUs: 0, endUs: durationUs};
              applyVariantToTeamEntry(entry, group, v);
              next.push(entry);
            }
            setTeam(next);
            onMutate(true);
          },
        });
        bandWrap.append(el('label', {className: 'inline-toggle team-coyote-chk'}, chk, v.label));
      }
      row.append(labelWrap, bandWrap);
    } else {
      // Single-select segmented control: 关闭 | variant 1 | variant 2 ... (guarantees zero duplicates)
      const activeEntry = team.find(e => talentStatus.get(e.uid)?.adapter === group.key);
      const activeVarId = activeEntry
        ? matchTeamGroupAndVariant(groups, activeEntry, talentStatus).variant?.id ?? null
        : null;

      const seg = el('div', {className: 'segmented segmented-sm', role: 'group', 'aria-label': group.label},
        el('button', {
          type: 'button',
          className: activeVarId == null ? 'active' : '',
          dataset: {teamControl: group.key + '-off'}, 'aria-pressed': String(activeVarId == null),
          onClick: () => {
            if (activeVarId == null) return;
            setTeam(getTeam().filter(e => talentStatus.get(e.uid)?.adapter !== group.key));
            onMutate(true);
          },
        }, '关闭'),
        ...group.variants.map(v => el('button', {
          type: 'button',
          className: activeVarId === v.id ? 'active' : '',
            dataset: {teamControl: group.key + '-' + v.id}, 'aria-pressed': String(activeVarId === v.id),
          onClick: () => {
            if (activeVarId === v.id) return;
            const next = getTeam().filter(e => talentStatus.get(e.uid)?.adapter !== group.key);
            const entry = {source: `队友 · ${group.label}`, startUs: 0, endUs: durationUs};
            applyVariantToTeamEntry(entry, group, v);
            next.push(entry);
            setTeam(next);
            onMutate(true);
          },
        }, v.label)),
      );
      row.append(labelWrap, seg);
    }
    list.append(row);
  }

  body.append(list);
}
