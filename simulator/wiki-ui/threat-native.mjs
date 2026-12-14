import {el, SOURCE_LABELS} from './ui-helpers.mjs';
import {SEC, atTime, coverState, distance} from '../threat/scene.mjs';
import {atDistance, decoy, rangeAnchors} from '../threat/attributes.mjs';
import {roleName} from './npc-controls.mjs';
import {button, clock, code, deviceNames, difficultyOptions, eventLabel, fmt, meters, muted, select, sheetValues, signed, tag, tierName, values, visibilityLabel} from './threat-ui.mjs';

function rawFields(rows) {
  return el('dl', {className: 'tc-raw'}, ...rows.map(([key, value]) =>
    el('div', {}, el('dt', {}, key), el('dd', {}, String(value)))));
}

export function renderSheet(ui, container, id) {
  const actor = ui.result?.inputs.actors.find(a => a.id === id);
  if (!actor) { container.replaceChildren(muted('等待战斗参数')); return () => {}; }
  const {opening} = actor;
  const base = values([['开场期望单发', fmt(opening.perShot, 0)], ['持续输出基准', fmt(opening.sustained, 0)],
    ['60 s 开火', actor.shots], ['60 s 平均输出', fmt(actor.damage / 60, 0)]]);
  const body = el('div', {className: 'tc-sheet', dataset: {tc: 'sheet'}});
  const time = el('b');
  container.replaceChildren(base,
    muted('按开场距离和目标取值。持续基准按开场属性估算，不含后续天赋变化。'),
    el('div', {className: 'tc-subhead'}, el('b', {}, '原生威胁属性'), time), body);
  let prior;
  return t => {
    const {sheet} = atTime(actor.phases, t);
    time.textContent = sheet.weapon + ' · ' + clock(t);
    if (prior === sheet) return;
    prior = sheet;
    const rows = sheet.contributions.map(row => {
      const delta = Object.entries(row.delta).filter(([,v]) => v).map(([k,v]) => k + ' ' + signed(v));
      return el('div', {className: 'tc-source'}, el('span', {}, row.label), muted(row.field + ' ' + signed(row.amount)), el('b', {}, delta.join(' · ') || '±0'));
    });
    body.dataset.b = sheet.B;
    body.replaceChildren(sheetValues(sheet), ...rows,
      muted(rows.length ? '边际变化按单独移除该来源重算。B 为 0 仍可能产生其他威胁。' : '仅使用武器原值和属性默认值。'));
  };
}

function damageSource(key) {
  const special = {negotiator: '实验 · 谈判传伤', turmoil: '实验 · 动荡均摊', blossom: '繁花收割', echo: '回声（期望）'};
  return deviceNames[key] ?? special[key] ?? SOURCE_LABELS[key] ?? key;
}

function describe(e) {
  switch (e.type) {
    case 'weapon.fire': return e.sheet.weapon + ' · ' + fmt(e.rpm, 2) + ' RPM · B ' + fmt(e.sheet.B, 4) +
      (e.sheet.pellets > 1 ? ' · 每发 ' + e.sheet.pellets + ' 枚弹丸' : '');
    case 'damage.resolved': {
      return damageSource(e.source) + ' · 有效 ' + fmt(e.amount) +
        (e.amount === e.requested ? '' : ' / 请求 ' + fmt(e.requested));
    }
    case 'target.death': return '生命耗尽 · ' + damageSource(e.source);
    case 'reload.start': return '匣内 ' + fmt(e.ammo, 0) + ' 发';
    case 'reload.round': return '装入 ' + fmt(e.ammo, 0) + ' 发';
    case 'reload.complete': return '恢复射击前计时';
    case 'actor.action': return '切换武器';
    case 'effect.state': return e.stacks ? '拔出加成生效' : '拔出加成结束';
    case 'threat.action': return e.action === 'taunt' ? signed(e.amount) + (e.expires == null ? ' · 持续' : ' · 至 ' + fmt(e.expires / SEC, 6) + ' s')
      : '修正 ' + signed(e.modifier);
    case 'script.decoy': return '诱饵 ' + signed(e.target) + ' · ' + code(e.ownerId) + ' ' + signed(e.owner) + ' · 反向 ' + signed(e.reverse);
    case 'status.change': return e.stacks + ' 层';
    case 'target.spawn': return '第 ' + (e.life + 1) + ' 次出现';
    default: return e.type;
  }
}

function stream(ui) {
  const events = ui.result.inputs.events.filter(e => e.enemy === ui.observer);
  const summary = el('div', {className: 'tc-bucket'}), rows = el('div', {className: 'tc-events'});
  const group = select('事件类型', ui.filter, [['all','全部'],['fire','开火'],['damage','伤害'],['reload','换弹'],
    ['life','击杀与复活'],['talent','脚本与天赋']], v => { ui.filter = v; page = 0; show(); });
  const previous = button('上一页', () => { page--; show(); });
  const next = button('下一页', () => { page++; show(); });
  const counter = muted('');
  const shell = el('div', {className: 'details-body'},
    summary, el('div', {className: 'tc-pagination'}, group, previous, counter, next), rows);
  let second, current = [], page = 0;
  const category = type => type.startsWith('reload') ? 'reload' : type.startsWith('target.') ? 'life'
    : type === 'weapon.fire' ? 'fire' : type === 'damage.resolved' ? 'damage' : 'talent';
  function show() {
    const filtered = current.filter(e => ui.filter === 'all' || category(e.type) === ui.filter);
    const pages = Math.max(1, Math.ceil(filtered.length / 8));
    previous.disabled = !page;
    next.disabled = page === pages - 1;
    counter.textContent = (page + 1) + ' / ' + pages;
    rows.replaceChildren(...filtered.slice(page * 8, page * 8 + 8).map(e =>
      button([el('time', {}, (e.t / SEC).toFixed(6)), e.actor ? tag(ui.entries[e.actor], false) : muted('—'),
        el('span', {}, eventLabel(e)), el('span', {}, describe(e))], () => ui.jump(e.t),
      {className: 'tc-event-row', dataset: {at: e.t, event: e.type, ...(e.source && {source: e.source})}, title: e.type + ' · ' + e.t + ' μs' +
        (e.type === 'damage.resolved' ? ' · 有效 ' + e.amount + ' / 请求 ' + e.requested : '')})));
    if (!filtered.length) rows.append(muted('该秒内无此类事件'));
  }
  return {shell, paint(t) {
    const s = Math.min(59, Math.floor(t / SEC));
    if (s !== second) {
      second = s;
      current = events.filter(e => e.t >= s * SEC && e.t < (s + 1) * SEC);
      const count = type => current.filter(e => e.type === type).length;
      const damage = current.filter(e => e.type === 'damage.resolved').reduce((n, e) => n + e.amount, 0);
      summary.replaceChildren(values([['时间 / s', s + ' – ' + (s + 1)], ['开火', count('weapon.fire')], ['有效伤害', fmt(damage, 1)], ['击杀', count('target.death')]]));
      page = 0; show();
    }
    for (const row of rows.children) row.classList.toggle('at-time', Number(row.dataset.at) === t);
  }};
}

function deploymentInputs({data, entries, result}) {
  const cards = result.inputs.devices.map(record => {
    const entry = entries[record.id], {node} = entry, def = data.devices[node.kind];
    const {weapon} = def, tier = def.tiers[node.tier];
    return el('div', {className: 'tc-input-card', dataset: {device: node.id}},
      el('div', {className: 'tc-subhead'}, tag(entry), muted(code(node.target) + ' · ' + record.shots + ' 发 · ' + record.kills + ' 次击杀')),
      values([['实体基础项', signed(def.myAddedBaseThreat)], ['W / RPM', weapon.W + ' / ' + weapon.rpm],
        ['单发面板', fmt(tier.damage, 0)], ['有效伤害', fmt(record.damage, 0)]]));
  });
  const windowLabel = ([lo, hi]) => (lo === hi ? lo : '随机 ' + lo + '–' + hi) + ' s';
  const catalog = Object.entries(data.devices).map(([key, def]) => {
    const w = def.weapon;
    return el('details', {dataset: {definition: key}},
      el('summary', {}, deviceNames[key] + ' · 实体 ' + signed(def.myAddedBaseThreat) +
        ' · W ' + w.W + ' · ' + w.rpm + ' RPM'),
      rawFields([['实体', def.name], ['UID', def.uid], ['myAddedBaseThreat', def.myAddedBaseThreat],
        ['自身 Base 档案', def.base], ['自身 Action 档案', def.action],
        ['自身 myIgnoreThreats', String(def.myIgnoreThreats).toUpperCase()],
        ['绑定武器', w.name], ['武器 UID', w.uid], ['W / RPM', w.W + ' / ' + w.rpm],
        ['射击前瞄准', windowLabel(def.cadence.aim)], ['单轮射击', windowLabel(def.cadence.burst)],
        ['myDetectionSoundType', w.myDetectionSoundType],
        ['myCausesDetectionHit', String(w.myCausesDetectionHit).toUpperCase()],
        ...def.tiers.map((tier, i) => [tierName(i), '单发 ' + fmt(tier.damage, 2) + ' · ' + tier.duration + ' s'])]));
  });
  return el('div', {className: 'tc-deployments'}, ...cards,
    el('h3', {}, '部署物原生参数'), ...catalog,
    muted('40 级 PvE 基础面板。W 对应检测盒命中。自身档案描述部署物作为观察方时的配置。'));
}

function derivedInputs(data) {
  const names = {negotiator: '敌对谈判', turmoil: '动荡', echo: '回声', bloom: '繁花收割'};
  return el('details', {dataset: {tc:'derived-inputs'}}, el('summary', {}, '派生伤害 · 原生脚本'),
    rawFields(Object.entries(names).map(([key, name]) => {
      const graph = data.derived[key];
      return [name, graph.channel + ' [' + graph.node + ']'];
    })),
    muted('这四张脚本图单独调用扣血节点，未见额外的检测命中节点。动荡的传伤目标排除肉盾、战争猎犬和可破坏物。'),
    rawFields([['FindAgentsInSphere · 排除类型', data.derived.turmoil.excludedArchetypes.join(' · ')]]));
}

export function renderNative(ui, host) {
  const {result, entries, data} = ui;
  const observer = entries[ui.observer], {profile, node} = observer;
  const targets = result.inputs.targets.find(t => t.id === node.id);
  const anchors = rangeAnchors(profile.fields);
  const panels = result.inputs.actors.map(actor => {
    const entity = entries[actor.id];
    const holder = el('div');
    const card = el('div', {className: 'tc-input-card'},
      el('div', {className: 'tc-subhead'}, tag(entity), muted(code(entity.node.target) + ' · ' + actor.shots + ' 发 · ' + actor.kills + ' 次击杀')),
      holder,
      actor.turmoil && muted('迷惑 · 武器伤害转移 ' + fmt(actor.turmoil.rate * 100) + '% · 半径 ' +
        meters(actor.turmoil.radius) + ' · 不作用于装甲板' + (ui.scene.model.transfer === 'off' ? ' · 传伤已关闭' : '')),
      ...actor.talents.map(({type, mode, params: p}) => muted((type === 'mosquito' ?
        '蚊子之歌 · 共享 ' + p[0] + ' 层 · 输入 ' + p[3] + ' · 窗口 ' + p[2] + ' s' :
        '扰乱 · 收起 N +' + p[0] + ' · 满 ' + p[1] + ' s 后拔出 P +' + p[4] + ' · ' + p[5] + ' s') +
        (mode === 'max' ? ' · 手动持续生效' : ''))));
    let current;
    return {card, paint(t) {
      const {sheet} = atTime(actor.phases, t);
      if (current === sheet) return;
      current = sheet;
      holder.replaceChildren(sheetValues(sheet),
        el('details', {}, el('summary', {}, sheet.weapon + ' · 属性输入'), rawFields(Object.entries(sheet.inputs))));
    }};
  });
  const inputs = el('div', {className: 'details-body'},
    ...panels.map(p => p.card),
    ...ui.scene.decoys.map(d => {
      const {target, owner, reverse} = decoy(data, d.tier);
      return el('div', {className: 'tc-input-card'}, tag(entries[d.id]),
        values([['敌人 → 诱饵', signed(target)], ['敌人 → ' + code(d.owner), signed(owner)], ['诱饵 → 敌人', signed(reverse)], ['筛选半径', meters(data.decoy.radius)]]),
        muted('假设部署和复活时立即检测。' + (targets.mechanical ?
          '机械目标还需有有效所属者才触发 ×' + data.decoy.mech + '。当前未指定所属者，按常规分支计算。' : '')));
    }),
    deploymentInputs(ui), derivedInputs(data),
    el('details', {}, el('summary', {}, '原生属性公式'), rawFields(['B','D','G'].map(k => [k, data.attrs[k].raw]))));
  const sight = [];
  const difficulty = difficultyOptions.find(([id]) => id === node.difficulty)[1];
  const native = ui.state.catalog.combat.npcs[profile.uid];
  const info = el('div', {className: 'details-body'},
    values([['投影生命', fmt(targets.health, 0)],['原生护甲', fmt(targets.nativeArmor, 0)],
      ['难度 / 老练度', difficulty + ' / ' + roleName(node.role)],['等级 / 人数', '40 级 / ' + ui.scene.players.length + ' 人']]),
    el('div', {className: 'tc-ranges'}, ...anchors.map(a => el('div', {}, muted(a.label + ' ' + meters(a.meters)), el('b', {}, a.value)))),
    el('div', {className: 'tc-subhead'}, el('b', {}, '技能基础项'), muted('mySkillBaseThreat')),
    values(ui.scene.enemies.map(e => [code(e.id) + ' ' + entries[e.id].label, signed(entries[e.id].profile.fields.mySkillBaseThreat)])),
    ...Object.values(entries).filter(e => e.type !== 'enemy').map(e => {
      const m = distance(e.node, node);
      const {exact, lower, upper} = atDistance(anchors, m);
      const bounds = exact.length ? exact : [lower, upper].filter(Boolean);
      const geometry = meters(m);
      const label = muted(geometry);
      const actor = result.inputs.actors.find(a => a.id === e.node.id);
      if (actor) sight.push(t => {
        const {noLos, exposed} = coverState(e.node, atTime(actor.firing, t).active);
        const state = e.node.down ? '倒地 · ' + visibilityLabel(e.node.obscured) :
          noLos ? '无视线' : exposed ? '暴露' : e.node.cover === 'peek' ? '隐藏' : '有视线';
        const text = geometry + ' · ' + state;
        if (label.textContent !== text) label.textContent = text;
      });
      return el('div', {className: 'tc-source'}, tag(e, false), label,
        el('b', {}, (exact.length ? '命中档位 ' : '邻档 ') + bounds.map(b => meters(b.meters)).join(' / ')));
    }),
    rawFields([['原生名称', native.name], ['原生定义', native.native], ['UID', profile.uid],
      ['BaseThreatProfile', profile.base], ['ActionThreatProfile', profile.action], ...Object.entries(profile.fields)]));
  const trace = stream(ui);
  trace.shell.append(el('p', {className: 'tc-note'},
    '玩家按身体命中、期望伤害和无限备弹计算。' +
    (result.inputs.events.some(e => e.source === 'echo' || e.source === 'blossom') ?
      '回声按触发概率取期望，繁花收割按命中前的剩余血甲分档。假设两者独立扣血，不互相触发，不追加子弹威胁。' : '') +
    (ui.scene.model.transfer === 'damage-only' ? '派生传伤按实验性策略结算。' : '')));
  // Keep expanded sections across observer/roster changes. Hidden ledgers need no playback updates.
  function fold(id, title, body, paint) {
    const section = el('details', {className: 'hud-details', dataset: {native:id}, open: ui.folds.has(id),
      onToggle() {
        if (!section.isConnected) return;
        if (section.open) {
          ui.folds.add(id);
          paint(ui.time);
        } else ui.folds.delete(id);
      }},
    el('summary', {}, el('span', {}, title), id !== 'inputs' && tag(observer)), body);
    return {section, paint(t) { if (section.open) paint(t); }};
  }
  const blocks = [
    fold('inputs', '配装、部署物与脚本输入', inputs, t => panels.forEach(p => p.paint(t))),
    fold('enemy', '敌人原生档案参数表', info, t => sight.forEach(update => update(t))),
    fold('events', '每秒底层事件流水', trace.shell, trace.paint),
  ];
  host.append(el('section', {className: 'hud-section tc-native', 'aria-label': '原生参数与模拟事件'},
    ...blocks.map(b => b.section)));
  return t => { for (const b of blocks) b.paint(t); };
}
