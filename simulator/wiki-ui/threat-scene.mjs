import {el, rangeControl, setRangeValue} from './ui-helpers.mjs';
import {inputValue} from '../numeric.mjs';
import {DEVICE_PAUSE, END, MAX_DEVICES, SEC, atTime, coverState, distance, deviceTiming, newEnemy, newDecoy, newDevice} from '../threat/scene.mjs';
import {button, clock, code, coverHints, coverModes, deploymentIcon, deviceNames, tierName, difficultyOptions, enemyName, eventLabel, fmt, head, markers, markerColor, meters, signed, timeAxis, muted, numeric, percent, select, tag, toggle, visibilityLabel} from './threat-ui.mjs';
import {decoy, enemyTypes, rangeAnchors} from '../threat/attributes.mjs';
import {availableRole, roleButtons} from './npc-controls.mjs';
import {createMap} from './threat-map.mjs';

function factions(ui) {
  const {scene, entries, state} = ui;
  const activePlayer = () => scene.players[state.activeBuildIndex];
  const available = p => !scene.decoys.some(d => d.owner === p.id);
  const owner = () => available(activePlayer()) ? activePlayer() : scene.players.find(available);
  const armedFull = scene.devices.length >= MAX_DEVICES;
  const decoysFull = !owner();
  const listFor = type => type === 'enemy' ? scene.enemies : type === 'decoy' ? scene.decoys : scene.devices;
  function add(type) {
    if (!ui.editable) return;
    const node = type === 'enemy' ? newEnemy(scene) :
      type === 'decoy' ? newDecoy(scene, owner()) : newDevice(scene, type, ui.observer);
    listFor(type).push(node);
    if (type === 'enemy') ui.observer = node.id;
    ui.selected = node.id;
    ui.commit();
  }
  function remove(node, type) {
    if (!ui.editable) return;
    const list = listFor(type), enemy = type === 'enemy';
    if (enemy && list.length === 1) return;
    list.splice(list.indexOf(node), 1);
    if (enemy) {
      if (ui.observer === node.id) ui.observer = scene.enemies[0].id;
      for (const p of [...scene.players, ...scene.devices]) if (p.target === node.id) p.target = ui.observer;
    }
    if (ui.selected === node.id) ui.selected = null;
    ui.commit();
  }
  function chip(node) {
    const {id} = node, {type, label, color} = entries[id];
    const enemy = type === 'enemy';
    const title = code(id) + ' · ' + label + (type === 'decoy' ? ' · ' + code(node.owner) + ' 部署' : '');
    const deletable = enemy ? scene.enemies.length > 1 : !!node.kind;
    const name = enemy ? label : type !== 'decoy' && deviceNames[type];
    const caption = name ? code(id) + ' ' + name : code(id);
    const action = '移除' + (enemy ? '敌人' : deviceNames[type]) + ' ' + code(id);
    return el('span', {className: 'tc-chip ' + type, style: {'--entity': color}},
      button([deploymentIcon(entries[id]), caption], () => ui.toggleNode(id), {className: 'tc-pick', dataset: {pick: id}, title, 'aria-label': title}),
      deletable && button('×', () => remove(node, type), {className: 'tc-remove', title: action, 'aria-label': action,
        dataset: {tc: 'remove-' + type, remove: id}}));
  }
  function group(enemy, nodes) {
    const who = enemy ? '敌方' : '友方';
    const label = enemy ? who : '友方（玩家与部署物）';
    const control = enemy ? button('+ 敌人', () => add('enemy'), {className: 'tc-add', disabled: nodes.length >= 4,
      title: '最多 4 个敌人', dataset: {tc: 'add-enemy'}}) :
      el('select', {className: 'tc-add', 'aria-label': '添加部署物', dataset: {tc:'add-device'},
        title: '诱饵 ' + scene.decoys.length + '/' + scene.players.length + ' · 每人限 1 个，机枪塔和无人机合计 ' + scene.devices.length + '/' + MAX_DEVICES,
        disabled: armedFull && decoysFull, onChange: event => add(event.target.value)},
      el('option', {value: '', disabled: true, selected: true}, armedFull && decoysFull ? '部署物已满' : '+ 部署物'),
      ...Object.entries(deviceNames).map(([key, name]) => {
        const disabled = key === 'decoy' ? decoysFull : armedFull;
        return el('option', {value: key, disabled}, name + (disabled ? ' · 已满' : ''));
      }));
    return el('div', {className: 'tc-faction', role: 'group', 'aria-label': label},
      el('b', {className: 'tc-side', title: label}, who),
      el('div', {className: 'tc-picks'}, ...nodes.map(chip), control));
  }
  return [group(false, [...scene.players, ...scene.decoys, ...scene.devices]), group(true, scene.enemies)];
}

function inspector(ui, focusRange) {
  const {scene, entries, selected, data} = ui;
  if (!selected) return {form: el('div', {className: 'tc-inspector', hidden: true})};
  const entity = entries[selected], {node, type, profile} = entity;
  const set = key => v => { node[key] = v; ui.commit(); };
  const pair = (...fields) => el('div', {className: 'tc-pair'}, ...fields);
  const coordinate = key => numeric(key.toUpperCase() + ' / m', () => node[key], 0, 80, set(key), 1);
  const coordinates = pair(coordinate('x'), coordinate('y'));
  const [x, y] = coordinates.querySelectorAll('input');
  const heading = tag(entity);
  if (entity.icon) heading.prepend(deploymentIcon(entity));
  const group = (label, ...content) => el('div', {className: 'tc-group'}, el('div', {className: 'tc-group-title'}, label), ...content);
  const metrics = rows => el('dl', {className: 'tc-metrics'}, ...rows.flatMap(([label, value]) =>
    [el('dt', {}, label), el('dd', {}, value)]));
  const switches = (label, value, options, change, disabled = false) =>
    el('div', {className: 'tc-switches', role: 'group', 'aria-label': label},
      ...options.map(([key, text, title]) => button(text, () => change(key), {title, disabled,
        dataset: {choice: key}, 'aria-pressed': String(key === value)})));
  const live = el('div', {className: 'tc-live'});
  const time = el('time'), phase = el('span'), lock = el('span');
  live.append(time, phase, lock);
  const identity = el('div', {className: 'tc-identity'}, heading, coordinates);
  const fields = el('div', {className: 'tc-fields'});
  const form = el('div', {className: 'tc-inspector', dataset: {selected}}, identity, live, fields);
  const distanceLabel = el('span', {className: 'tc-dist'});
  if (type !== 'enemy') live.append(distanceLabel);
  const targets = () => select('攻击目标', node.target,
    scene.enemies.map(e => [e.id, code(e.id) + ' · ' + entries[e.id].label]), set('target'), {disabled: !!node.down});
  const setup = (...controls) => el('div', {className: 'tc-setup'}, ...controls);
  const timing = (...controls) => el('div', {className: 'tc-timing'}, ...controls);
  const track = ui.result?.tracks.find(t => t.id === selected);
  const actor = ui.result?.inputs.actors.find(a => a.id === selected);
  if (type === 'enemy') {
    identity.append(toggle('掩体内', node.cover, set('cover')));
    const summaries = enemyTypes(data, node.difficulty);
    const changeType = (archetype, difficulty) => {
      const next = enemyTypes(data, difficulty).find(row => row.archetype === archetype);
      Object.assign(node, {archetype, difficulty, role: availableRole(next, node.role)});
      ui.commit();
    };
    const current = summaries.find(row => row.archetype === node.archetype);
    const stats = ui.result?.inputs.targets.find(row => row.id === selected);
    fields.append(
      group('兵种与难度', pair(
        select('兵种', node.archetype, summaries.map(row => [row.archetype, enemyName(row)]),
          value => changeType(value, node.difficulty)),
        select('难度', node.difficulty, difficultyOptions, value => changeType(node.archetype, Number(value))))),
      group('老练度', roleButtons(current, node, set('role'))),
      group('数值', metrics([
        ['投影生命', stats && el('b', {title: String(stats.health), dataset: {tc:'enemy-hp'}}, fmt(stats.health, 0))],
        ['等级 / 人数', '40 级 · ' + scene.players.length + ' 人'],
        ['保护倍率', track ? '×' + fmt(track.multiplier, 2) : '—'],
        ['距离档', rangeAnchors(profile.fields).map(a => a.meters).join(' / ') + ' m'],
      ])));
  } else if (type === 'player') {
    identity.append(toggle('倒地', node.down, down => {
      if (down) node.obscured = node.cover === 'full_cover';
      node.down = down;
      ui.commit();
    }));
    const fire = group('开火模式', switches('开火模式', node.down ? 'none' : node.fire,
      [['continuous','持续开火','持续射击，弹匣打空后换弹'], ['burst','间歇开火','按设置的时长交替开火和停火'], ['none','不开枪','只保留站位和部署物等影响']], set('fire'), node.down));
    const attack = setup(targets(), fire);
    if (!node.down && node.fire !== 'none') {
      const times = timing(numeric('开始 / s', node.start, 0, node.end - 1, set('start'), 1),
        numeric('结束 / s', node.end, node.start + 1, 60, set('end'), 1));
      if (node.fire === 'burst') times.append(
        numeric('每轮开火 / s', node.burst, 1, 60, set('burst'), 1),
        numeric('每轮停火 / s', node.pause, 1, 60, set('pause'), 1));
      attack.append(times);
    }
    const stance = node.down ? group('倒地视线', switches('倒地视线', node.obscured ? 'hidden' : 'visible',
      [['visible', visibilityLabel(false)], ['hidden', visibilityLabel(true)]], value => set('obscured')(value === 'hidden'))) :
      group('掩体状态', switches('掩体状态', node.cover, Object.entries(coverModes).map(([key, label]) =>
        [key, label, coverHints[key]]), set('cover')), muted(coverHints[node.cover]));
    fields.append(attack, stance);
  } else {
    const device = data.devices[type];
    const tiers = device?.tiers ?? data.decoy.tiers;
    const owners = scene.players.filter(p => !scene.decoys.some(d => d !== node && d.owner === p.id));
    const assignment = device ? targets() : group('部署者', switches('部署者', node.owner,
      owners.map(p => [p.id, code(p.id), entries[p.id].label]), set('owner')));
    // Keep the HTML bounds on the same decimal grid as the submitted times (e.g. 0.2 to 0.3).
    const latestStart = inputValue(node.end - .1, {step: .1});
    const earliestEnd = inputValue(node.start + .1, {step: .1});
    fields.append(setup(assignment,
      select('技能分阶', node.tier, tiers.map((tier, i) =>
        [i, tierName(i) + (device ? '' : ' · +' + fmt(tier * 100) + '%')]), v => set('tier')(Number(v))),
      timing(numeric('部署 / s', node.start, 0, latestStart, set('start')),
        numeric('结束 / s', node.end, earliestEnd, 60, set('end')))));
    if (device) {
      const {weapon} = device, spec = tiers[node.tier];
      const {aim, burst} = deviceTiming(device.cadence);
      const record = ui.result?.inputs.devices.find(a => a.id === selected);
      const info = group('自动射击', metrics([
        ['单发', el('b', {title: String(spec.damage)}, fmt(spec.damage, 0))],
        ['武器', 'W ' + weapon.W + ' · ' + weapon.rpm + ' RPM'],
        ['节拍', '瞄准 ' + fmt(aim) + ' s · 射击 ' + fmt(burst) + ' s'],
        ['60 s 合计', record ? record.shots + ' 发 · ' + record.kills + ' 次击杀' : '—'],
      ]));
      info.dataset.tc = 'device-stats';
      fields.append(info);
    } else {
      const values = decoy(data, node.tier);
      fields.append(group('诱饵数值', metrics([['敌人 → 诱饵', signed(values.target)],
        ['敌人 → ' + code(node.owner), signed(values.owner)], ['筛选半径', meters(data.decoy.radius)]])));
    }
  }
  identity.append(button('×', () => ui.choose(null), {'aria-label':'返回全局'}));
  function sync() {
    x.value = node.x;
    y.value = node.y;
    if (type === 'enemy') return;
    const id = node.target ?? ui.observer, enemy = entries[id];
    const m = distance(node, enemy.node);
    if (focusRange) focusRange.textContent = meters(m);
    const band = rangeAnchors(enemy.profile.fields).find(a => a.meters >= m);
    distanceLabel.textContent = '距 ' + code(id) + ' ' + meters(m) + (band ? ' · ' + band.label + '档内' : '');
  }
  function paint(t) {
    if (!ui.result) { live.hidden = true; return; }
    time.textContent = clock(t);
    if (track) {
      const frame = atTime(track.frames, t);
      phase.textContent = frame.deadUntil ? '已阵亡' : frame.target < 0 ? '无目标' : '锁定 ' + code(ui.result.order[frame.target]);
      lock.hidden = !!frame.deadUntil;
      lock.textContent = '保护门槛 ' + fmt(frame.threshold);
    } else {
      const by = ui.result.tracks.filter(r => ui.result.order[atTime(r.frames, t).target] === selected);
      lock.textContent = by.length ? '被 ' + by.map(r => code(r.id)).join('、') + ' 锁定' : '无敌人锁定';
      lock.classList.toggle('warn', !!by.length);
      if (node.kind) {
        phase.textContent = t < node.start * SEC ? fmt(node.start - t / SEC) + ' s 后部署' :
          t >= node.end * SEC ? '已结束' : '剩余 ' + fmt(node.end - t / SEC) + ' s';
      } else {
        const firing = !node.down && atTime(actor.firing, t).active;
        phase.textContent = node.down ? '倒地 · ' + visibilityLabel(node.obscured) :
          (node.fire === 'none' ? '不开枪' : firing ? '开火中' : '换弹 / 停火') +
          (coverState(node, firing).noLos ? ' · 无视线' : ' · 有视线');
      }
    }
  }
  return {form, sync, paint};
}

function modelControls(ui, life, health) {
  const {model} = ui.scene;
  const change = key => v => { model[key] = v; ui.commit(); };
  const details = el('dialog', {className: 'tc-assumptions', 'aria-label': '战场设定与模拟规则'},
    head('战场设定与模拟规则', button('×', () => details.close(), {'aria-label': '关闭模拟规则'})), life, health,
    el('div', {className: 'tc-policies'},
      select('距离计算', model.distance, [['linear','线性过渡'],['step','按档位取值']], change('distance')),
      select('子弹计数', model.bullets, [['round','每次开火'],['pellet','按弹丸数'],['none','不计子弹']], change('bullets')),
      select('受伤折算', model.damage, [['percent','生命百分比'],['fraction','生命比例'],['none','不计伤害']], change('damage')),
      select('仇恨衰减', model.decay, [['auto','随视线自动衰减'],['none','关闭衰减']], change('decay')),
      select('派生传伤', model.transfer,
        [['off','仅计主目标'],['damage-only','多目标受伤']], change('transfer')),
      toggle('应用当前目标保护倍率', model.protection, change('protection'))),
    el('ul', {className: 'tc-notes'},
      el('li', {}, '本工具直接采用游戏原生武器、装备、脚本与 NPC 参数档案；但最终的仇恨合成、白甲伤害折算与转火判定未在本地客户端公开（主要由服务端结算），因此以下动态曲线与锁定结果仅作实验性对比推演。'),
      el('li', {}, '位置、行动和脚本分数相加，最低为 0。超过保护门槛才转火。按生命损失折算受伤，友军即时感知。行动分增加后重新计时，按视线状态衰减。'),
      el('li', {}, '站位固定，不模拟寻路、墙体或 AI 行为树。有视线就加分，倒地或无视线时不锁定。不计侧翼、任务目标和其他敌人的锁定。'),
      el('li', {}, '探头模式在停火或换弹时缩回。盲射是否算暴露尚无实测。多弹丸是否合并计分未知。'),
      el('li', {}, '派生传伤默认多目标受伤。派生伤害暂只计受伤，不重复计命中，实际仇恨待验证。谈判优先标记最近的存活敌人，动荡在合格目标间均摊。'),
      el('li', {}, '机枪塔与无人机独立计分，实体修正与技能基础项相加后封顶。每轮先瞄准再射击，无人机取区间中点。轮间另停 ' + DEVICE_PAUSE + ' s 为模型假设。归属、合成顺序与实际节拍待验证。')));
  return details;
}

function timeline(ui) {
  let ticks;
  const play = button(ui.playing ? '暂停' : '播放', ui.play, {dataset: {tc: 'play'}, className: 'hud-btn hud-btn-sm hud-btn-primary'});
  const output = el('output', {className: 'tc-clock', dataset: {tc: 'clock'}, 'aria-live': 'off'});
  const reset = button('归零', () => ui.jump(0), {dataset: {tc: 'zero'}, title: '暂停并回到 0 秒，保留当前配置'});
  const speed = el('div', {className: 'tc-speed tc-switches', role: 'group', 'aria-label': '播放倍速'},
    ...[1,2,4].map(n => button(n + '×', () => {
      ui.speed = n;
      for (const key of speed.children) key.setAttribute('aria-pressed', String(+key.dataset.speed === n));
    }, {dataset: {speed: n}, 'aria-pressed': String(ui.speed === n)})));
  const scrub = rangeControl({value: ui.time / SEC, min: 0, max: END / SEC, step: 'any', 'aria-label': '时间轴（秒）',
    dataset: {tc: 'time'}, onInput: () => ui.jump(Number(scrub.value) * SEC),
    onKeydown: event => {
      const d = {ArrowLeft:-1, ArrowDown:-1, ArrowUp:1, ArrowRight:1}[event.key];
      if (!d) return;
      event.preventDefault();
      ui.jump(ui.time + d * (event.shiftKey ? 1 : .1) * SEC);
    }});
  const strip = el('div', {className: 'tc-ticks', title: '最近事件', onClick: event => {
    if (!ticks.length) return;
    const rect = strip.getBoundingClientRect();
    const time = END * (event.clientX - rect.left) / rect.width;
    ui.jump(ticks.reduce((a, b) => Math.abs(b.t - time) < Math.abs(a.t - time) ? b : a).t);
  }});
  function update() {
    ticks = ui.result ? markers(ui) : [];
    strip.replaceChildren(...ticks.map(e => el('i', {className: e.type.startsWith('reload') || e.type === 'decay' ? 'small' : '',
      title: [clock(e.t), e.actor && code(e.actor), eventLabel(e)].filter(Boolean).join(' · '),
      style: {left: percent(e.t), background: markerColor(ui, e)}})));
  }
  const node = el('div', {className: 'tc-timeline', role: 'group', 'aria-label': '回放控制'},
    el('div', {className: 'tc-transport'}, play, reset, speed),
    output, el('div', {className: 'tc-slider'}, strip, scrub, timeAxis()));
  return {node, play, update, paint(t) {
    setRangeValue(scrub, t / SEC);
    scrub.setAttribute('aria-valuetext', clock(t));
    output.value = (t / SEC).toFixed(1) + ' s';
    output.dataset.time = t;
  }};
}

function legend() {
  const lines = [
    ['⇢', '锁定线', '虚线从敌人端亮起，箭头指向被锁者。'],
    ['⌖', '瞄准框', '四角框与射手同色。选中射手显示实线箭头和距离。'],
    ['③', '锁定数', '右上角数字表示锁定该对象的敌人数。'],
    ['▽', '敌人', '橙色倒三角是当前查看曲线的敌人。'],
    ['◉', '感知圈', '虚线圆表示距离档，橙色环带标出当前距离。'],
    ['▧', '状态', '玩家下方显示掩体与开火状态，部署物编号旁显示倒计时。'],
  ];
  const pop = el('div', {className: 'tc-legend', hidden: true, role: 'dialog', 'aria-label': '沙盘图例'},
    ...lines.map(([mark, label, desc]) => el('div', {}, el('i', {'aria-hidden': 'true'}, mark), el('b', {}, label), desc)),
    el('footer', {}, 'Esc 或点空白返回全局 · 空格 播放 / 暂停'));
  const trigger = button('图例', () => toggle(pop.hidden), {'aria-expanded': 'false'});
  function toggle(open) {
    pop.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
  }
  return el('div', {className: 'tc-help', onFocusout: e => {
    if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
  }, onKeydown: e => {
    if (e.key === 'Escape' && !pop.hidden) { e.preventDefault(); toggle(false); }
  }}, trigger, pop);
}
export function createSceneView(ui) {
  const {scene, state} = ui;
  const status = el('span', {className: 'hud-sub', role: 'status'});
  const controls = timeline(ui);
  const choices = el('div', {className: 'tc-nodes'});
  const mapbox = el('div', {className: 'tc-mapbox'});
  const board = el('div', {className: 'tc-board'}, mapbox);
  const zoom = el('div', {className: 'tc-switches tc-zoom', role: 'group', 'aria-label': '沙盘视野'},
    ...[40, 80].map(size => button(size + ' m', () => syncMap(size), {dataset: {zoom: size}})));
  const life = el('div', {className: 'tc-life'});
  const health = muted('');
  const notice = modelControls(ui, life, health);
  const openRules = () => { ui.pause(); notice.showModal(); };
  const tools = el('div', {className: 'tc-tools'});
  const mode = el('div', {className: 'tc-mode'});
  const panel = el('section', {className: 'hud-section tc-sandbox'}, head('战场沙盘', status, tools),
    notice, choices, el('div', {className: 'tc-map-bar'}, mode, zoom, legend()), board, controls.node);
  ui.$('scenarioPanel').replaceChildren(panel);
  ui.playButton = controls.play;
  ui.status = () => {
    const ready = !state.failed && !!ui.result;
    controls.play.disabled = !ready || state.busy;
    panel.setAttribute('aria-busy', String(state.busy || state.dirty && !state.failed));
    const outside = choices.querySelectorAll('.outside').length;
    if (state.failed) {
      status.replaceChildren('计算失败 ', button('重试', ui.commit, {dataset: {tc: 'retry'}}));
      return;
    }
    status.textContent = state.busy || state.dirty ? '计算中…' :
      outside ? outside + ' 个节点在视野外' : '';
  };
  let roster, lifeMode;
  function syncMap(size) {
    ui.field.sync(size);
    for (const key of zoom.children) key.setAttribute('aria-pressed', String(ui.viewSize === +key.dataset.zoom));
    for (const key of choices.querySelectorAll('[data-pick]')) key.classList.toggle('outside', !ui.field.visible(key.dataset.pick));
    ui.status();
  }
  function selectNode() {
    for (const key of choices.querySelectorAll('[data-pick]')) {
      key.setAttribute('aria-pressed', String(key.dataset.pick === ui.selected));
      key.classList.toggle('observing', key.dataset.pick === ui.observer);
    }
    const entity = ui.entries[ui.selected];
    const target = ui.entries[entity?.node.target];
    mode.replaceChildren();
    let focusRange;
    if (!entity) mode.append(el('b', {}, '全局视角'), ' · 点选对象进入焦点');
    else {
      mode.append(tag(entity, false));
      if (target && !entity.node.down && entity.node.fire !== 'none') {
        focusRange = muted('');
        mode.append('瞄准', tag(target), focusRange);
      } else mode.append(entity.label);
      mode.append(button('返回全局', () => ui.choose(null), {className: 'tc-return'}));
    }
    const next = inspector(ui, focusRange);
    if (ui.editor) ui.editor.form.replaceWith(next.form);
    else board.append(next.form);
    ui.editor = next;
    syncMap();
    next.paint?.(ui.time);
  }
  function refresh() {
    const entries = Object.values(ui.entries);
    if (ui.selected && !ui.entries[ui.selected]) ui.selected = null;
    const {model} = scene, real = scene.life === 'health', transfer = model.transfer === 'damage-only';
    const changed = [model.distance !== 'linear', model.bullets !== 'round', model.damage !== 'percent',
      model.decay !== 'auto', !model.protection].filter(Boolean).length;
    const pill = (text, title, active) => button(text, openRules, {title, className: 'tc-pill' + (active ? ' hot' : '')});
    tools.replaceChildren(pill(real ? '真实血量 · 复活 ' + fmt(scene.respawn) + ' s' : '无限血量', '目标血量', real),
      pill([el('span', {}, '派生传伤 · '), transfer ? '多目标受伤' : '仅计主目标'], '派生传伤', transfer),
      ...(changed ? [pill(changed + ' 项规则已调整', '其他规则', true)] : []),
      button('模拟规则与说明', openRules, {dataset: {tc:'rules'}}));
    const ids = entries.map(e => e.node.id).join();
    if (lifeMode !== scene.life || roster !== ids) {
      lifeMode = scene.life;
      const fields = [select('目标血量', scene.life, [['infinite','无限血量木桩'],['health','真实血量 · 阵亡复活']], v => { scene.life = v; ui.commit(); })];
      if (lifeMode === 'health') fields.push(numeric('复活延迟 / s', scene.respawn, .1, 60, v => { scene.respawn = v; ui.commit(); }));
      life.replaceChildren(...fields);
      health.hidden = lifeMode !== 'health';
      health.textContent = '仅按投影生命值结算';
    }
    // Ordinary edits, pointer releases and worker replies keep the same SVG and scrubber.
    if (roster !== ids) {
      roster = ids;
      ui.field?.destroy();
      const next = createMap(ui);
      if (ui.field) ui.field.map.replaceWith(next.map);
      else mapbox.append(next.map);
      ui.field = next;
    }
    choices.replaceChildren(...factions(ui));
    controls.update();
    selectNode();
  }
  return {scene, syncMap, selectNode, refresh, paint(t) {
    controls.paint(t);
    ui.field.paint(t);
    ui.editor.paint?.(t);
  }};
}
