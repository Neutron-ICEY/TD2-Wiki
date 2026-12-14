import {el, rangeControl, setRangeValue} from './ui-helpers.mjs';
import {DEVICE_PAUSE, END, MAX_DEVICES, SEC, deviceTiming, newEnemy, newDecoy, newDevice} from '../threat/scene.mjs';
import {button, clock, code, coverModes, deploymentIcon, deviceNames, tierName, difficultyOptions, enemyName, eventLabel, fmt, head, markers, markerColor, muted, numeric, percent, select, tag, toggle, visibilityLabel} from './threat-ui.mjs';
import {enemyTypes, rangeAnchors} from '../threat/attributes.mjs';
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

function inspector(ui) {
  const {scene, entries, selected, data} = ui;
  if (!selected) return {form: el('div', {className: 'tc-inspector tc-empty'}, '全局视角 · 角标表示锁定该目标的敌人数')};
  const entity = entries[selected], {node, type, profile} = entity;
  const set = key => v => { node[key] = v; ui.commit(); };
  const pair = (...fields) => el('div', {className: 'tc-pair'}, ...fields);
  const coordinate = key => numeric(key.toUpperCase() + ' / m', () => node[key], 0, 80, set(key), 1);
  const coordinates = pair(coordinate('x'), coordinate('y'));
  const [x, y] = coordinates.querySelectorAll('input');
  const heading = tag(entity);
  if (entity.icon) heading.prepend(deploymentIcon(entity));
  const identity = el('div', {className: 'tc-identity'}, heading, coordinates);
  const fields = el('div', {className: 'tc-fields'});
  const form = el('div', {className: 'tc-inspector', dataset: {selected}}, identity, fields);
  const target = () => select('攻击目标', node.target,
    scene.enemies.map(e => [e.id, code(e.id) + ' · ' + entries[e.id].label]), set('target'), {disabled: !!node.down});
  const fire = () => select('开火模式', node.down ? 'none' : node.fire,
    [['none', '不开枪 / 辅助'], ['continuous','持续开火'], ['burst','间歇开火']],
    set('fire'), {disabled: !!node.down});
  if (type === 'enemy') {
    const bands = el('span', {className: 'tc-radii', hidden: !ui.ranges},
      '距离圈 · ' + rangeAnchors(profile.fields).map(a => a.meters).join(' / ') + ' m');
    const summaries = enemyTypes(data, node.difficulty);
    const changeType = (archetype, difficulty) => {
      const next = enemyTypes(data, difficulty).find(row => row.archetype === archetype);
      Object.assign(node, {archetype, difficulty, role: availableRole(next, node.role)});
      ui.commit();
    };
    const current = summaries.find(row => row.archetype === node.archetype);
    fields.append(
      select('兵种', node.archetype, summaries.map(row => [row.archetype, enemyName(row)]),
        value => changeType(value, node.difficulty)),
      select('难度', node.difficulty, difficultyOptions, value => changeType(node.archetype, Number(value))),
      el('div', {className: 'tc-field tc-role'}, el('span', {}, '老练度'), roleButtons(current, node, set('role'))));
    const stats = ui.result?.inputs.targets.find(row => row.id === selected);
    form.append(el('div', {className: 'tc-enemy-options'},
      toggle('掩体内', node.cover, set('cover')), toggle('距离圈', ui.ranges, on => {
        ui.ranges = on;
        bands.hidden = !on;
        ui.field.sync(ui.viewSize);
      }),
      stats && el('span', {className: 'tc-health', title: String(stats.health), dataset: {tc:'enemy-hp'}},
        '40 级 · ' + scene.players.length + ' 人 · 生命 ', el('b', {}, fmt(stats.health, 0)))), bands);
  } else if (type === 'player') {
    identity.firstChild.after(toggle('倒地', node.down, down => {
      if (down) node.obscured = node.cover === 'full_cover';
      node.down = down;
      ui.commit();
    }));
    fields.append(target(),
    node.down ? select('倒地视线', node.obscured ? 'hidden' : 'visible',
      [['visible', visibilityLabel(false)],['hidden', visibilityLabel(true)]],
      value => set('obscured')(value === 'hidden')) :
      select('掩体状态', node.cover, Object.entries(coverModes), set('cover')),
    fire());
    if (!node.down && node.fire !== 'none') {
      fields.append(pair(numeric('开始 / s', node.start, 0, node.end - 1, set('start'), 1),
        numeric('结束 / s', node.end, node.start + 1, 60, set('end'), 1)));
      if (node.cover === 'full_cover') form.append(muted('开火时探头并恢复视线，停火或换弹时缩回。'));
    }
  } else {
    const device = data.devices[type];
    const tiers = device?.tiers ?? data.decoy.tiers;
    if (device) fields.append(target());
    else {
      const owners = scene.players.filter(p => !scene.decoys.some(d => d !== node && d.owner === p.id));
      fields.append(select('部署者', node.owner, owners.map(p => [p.id, code(p.id) + ' · ' + entries[p.id].label]), set('owner')));
    }
    fields.append(
      select('技能分阶', node.tier, tiers.map((tier, i) =>
        [i, tierName(i) + (device ? '' : ' · +' + fmt(tier * 100) + '%')]), v => set('tier')(Number(v))),
      pair(numeric('部署 / s', node.start, 0, node.end - .1, set('start')),
        numeric('结束 / s', node.end, node.start + .1, 60, set('end'))));
    if (device) {
      const {weapon} = device, spec = tiers[node.tier];
      const {aim, burst} = deviceTiming(device.cadence);
      form.append(el('div', {className: 'tc-device-info', dataset: {tc:'device-stats'}},
        el('b', {title: String(spec.damage)}, '单发 ' + fmt(spec.damage, 0)), 'W ' + weapon.W + ' · ' + weapon.rpm + ' RPM',
        muted('自动射击 · 瞄准 ' + fmt(aim) + ' s · 射击 ' + fmt(burst) + ' s')));
    }
  }
  if (type === 'player' && !node.down && node.fire === 'burst') fields.append(pair(
    numeric('每轮开火 / s', node.burst, 1, 60, set('burst'), 1),
    numeric('每轮停火 / s', node.pause, 1, 60, set('pause'), 1)));
  return {form, sync() {
    x.value = node.x;
    y.value = node.y;
  }};
}

function modelControls(ui) {
  const {model} = ui.scene;
  const change = key => v => { model[key] = v; ui.commit(); };
  const details = el('details', {className: 'tc-assumptions', open: ui.optionsOpen,
    onToggle: event => { if (event.target.isConnected) ui.optionsOpen = event.target.open; }},
    el('summary', {}, '模拟规则与说明', el('span', {className: 'tc-transfer-on'}, '派生传伤已开启')),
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
      el('li', {}, '派生伤害暂只计受伤，不重复计命中，实际仇恨待验证。谈判优先标记最近的存活敌人，动荡在合格目标间均摊。'),
      el('li', {}, '机枪塔与无人机独立计分，实体修正与技能基础项相加后封顶。每轮先瞄准再射击，无人机取区间中点。轮间另停 ' + DEVICE_PAUSE + ' s 为模型假设。归属、合成顺序与实际节拍待验证。')));
  return details;
}

function timeline(ui) {
  let ticks;
  const play = button(ui.playing ? '暂停' : '播放', ui.play, {dataset: {tc: 'play'}, className: 'hud-btn hud-btn-sm hud-btn-primary'});
  const output = el('output', {className: 'tc-clock', dataset: {tc: 'clock'}, 'aria-live': 'off'});
  const reset = button('归零', () => ui.jump(0), {dataset: {tc: 'zero'}, title: '暂停并回到 0 秒'});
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
  const node = el('div', {className: 'tc-timeline'},
    el('div', {className: 'tc-transport'}, play, reset),
    el('div', {className: 'tc-slider'}, strip, scrub, el('div', {className: 'tc-axis'},
      ...[0,10,20,30,40,50,60].map(n => el('span', {}, String(n))))), output, speed);
  return {node, play, update, paint(t) {
    setRangeValue(scrub, t / SEC);
    scrub.setAttribute('aria-valuetext', clock(t));
    output.value = clock(t);
    output.dataset.time = t;
  }};
}

export function createSceneView(ui) {
  const {scene, state} = ui;
  const status = el('span', {className: 'hud-sub', role: 'status'});
  const notice = modelControls(ui);
  const controls = timeline(ui);
  const choices = el('div', {className: 'tc-nodes'});
  const board = el('div', {className: 'tc-board'});
  const zoom = el('div', {className: 'tc-switches tc-zoom', role: 'group', 'aria-label': '沙盘视野'},
    ...[40, 80].map(size => button(size + ' m', () => syncMap(size), {dataset: {zoom: size}})));
  const life = el('div', {className: 'tc-life'});
  const health = muted('');
  const panel = el('section', {className: 'hud-section tc-sandbox'}, head('战场沙盘', status),
    notice, life, health, choices, board, controls.node);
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
    for (const key of choices.querySelectorAll('[data-pick]')) key.setAttribute('aria-pressed', String(key.dataset.pick === ui.selected));
    const next = inspector(ui);
    if (ui.editor) ui.editor.form.replaceWith(next.form);
    else board.append(next.form);
    ui.editor = next;
    syncMap();
  }
  function refresh() {
    const entries = Object.values(ui.entries);
    if (ui.selected && !ui.entries[ui.selected]) ui.selected = null;
    const transfer = notice.querySelector('.tc-transfer-on');
    if (transfer) transfer.hidden = scene.model.transfer !== 'damage-only';
    const ids = entries.map(e => e.node.id).join();
    if (lifeMode !== scene.life || roster !== ids) {
      lifeMode = scene.life;
      const fields = [select('目标血量', scene.life, [['infinite','无限血量木桩'],['health','真实血量 · 阵亡复活']], v => { scene.life = v; ui.commit(); })];
      if (lifeMode === 'health') fields.push(numeric('复活延迟 / s', scene.respawn, .1, 60, v => { scene.respawn = v; ui.commit(); }));
      life.replaceChildren(...fields, zoom);
      health.hidden = lifeMode !== 'health';
      health.textContent = '仅按投影生命值结算';
    }
    // Ordinary edits, pointer releases and worker replies keep the same SVG and scrubber.
    if (roster !== ids) {
      roster = ids;
      const next = createMap(ui);
      if (ui.field) ui.field.map.replaceWith(next.map);
      else board.prepend(next.map);
      ui.field = next;
    }
    choices.replaceChildren(...factions(ui));
    controls.update();
    selectNode();
  }
  return {scene, syncMap, selectNode, refresh, paint(t) { controls.paint(t); ui.field.paint(t); }};
}
