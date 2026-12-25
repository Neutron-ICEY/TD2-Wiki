const {X, icons} = D;
const fmt = n => n.toLocaleString('en-US', {maximumFractionDigits: 1});
const CAT = {Gear: '防具', Weapons: '武器', Skills: '技能'};
const PARTS = Object.entries({mask: '面具', backpack: '背包', chest: '胸甲', gloves: '手套', holster: '枪套', kneepads: '护膝'})
  .map(([k, n]) => ({k, n, cat: 'Gear', icon: icons[k], base: X.armor[k]}));
const targets = [...PARTS, {k: 'weapon', cat: 'Weapons', attr: '武器伤害'}, ...X.skill.map(s => ({k: s.u, cat: 'Skills'}))];
const target = k => targets.find(t => t.k === k) || targets.find(t => t.k === 'chest');
const ICON = {Gear: icons.chest, Weapons: icons.weapon, Skills: icons.skills};
const SEC = [['cost', '改良消耗', icons.cost], ['rank', '精通与捐赠', icons.rank], ['kill', '击杀经验与机制', icons.kill]];
const points = l => X.global.slice(0, l).reduce((a, b) => a + b, 0);
function matsOf(category) {
  const rows = X.bill[category];
  const last = u => rows.findLastIndex(r => r[u]);
  return Object.keys(X.mat).filter(u => last(u) >= 0).sort((a, b) => last(a) - last(b));
}
function range(value) {
  const [a, b] = (/^\d+,\d+$/.test(value) ? value : '').split(',').map(Number);
  return b > a && b <= 30 ? [a, b] : [0, 30];
}
function expState() {
  const [key, ...levels] = (hash('e') || '').split(',');
  const [from, to] = range(levels.join(','));
  return {k: target(key).k, from, to};
}
let st = expState(), dragging = false, replaceDrag = false;

/* 双端刻度：.axis 是刻度，.win 是选中区间。拖动离指针较近的一端，方向键微调 */
const grips = (a, b, n) => `<div class="win"><div><button type="button" class="grip l" role="slider" aria-label="${a}" aria-valuemin="0" aria-valuemax="${n - 1}"></button><button type="button" class="grip r" role="slider" aria-label="${b}" aria-valuemin="1" aria-valuemax="${n}"></button></div></div>`;
function place(host, a, b, n) {
  const w = $('.win > div', host);
  w.style.left = a / n * 100 + '%';
  w.style.width = (b - a) / n * 100 + '%';
  [['.l', a], ['.r', b]].forEach(([k, v]) => {
    const g = $('.grip' + k, w);
    g.textContent = v;
    g.setAttribute('aria-valuenow', v);
    if (k === '.l') g.setAttribute('aria-valuemax', b - 1);
    else g.setAttribute('aria-valuemin', a + 1);
  });
}
function ranger(host, n, get, put, over) {
  const ax = $('.axis', host);
  let drag = null;
  function at(e) {
    const r = ax.getBoundingClientRect();
    return Math.max(0, Math.min(n, (e.clientX - r.left) / r.width * n));
  }
  function to(side, value) {
    const [a, b] = get();
    if (side === 'l') put(Math.max(0, Math.min(value, b - 1)), b);
    else put(a, Math.min(n, Math.max(value, a + 1)));
  }
  host.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    const grip = e.target.closest('.grip');
    if (!grip && !e.target.closest('.axis, .bars')) return;
    e.preventDefault();
    host.setPointerCapture(e.pointerId);
    dragging = true;
    const p = at(e), [a, b] = get();
    if (grip) {
      drag = grip.classList.contains('l') ? 'l' : 'r';
      grip.focus({preventScroll: true});
    } else {
      drag = Math.abs(p - a) < Math.abs(p - b) ? 'l' : 'r';
      to(drag, drag === 'l' ? Math.floor(p) : Math.ceil(p));
    }
  });
  host.addEventListener('pointermove', e => {
    if (!e.isPrimary) return;
    if (drag) to(drag, Math.round(at(e)));
    else over(e.target.closest('.axis, .bars') ? Math.min(n, Math.floor(at(e)) + 1) : 0);
  });
  const finish = () => { drag = null; dragging = replaceDrag = false; };
  host.addEventListener('lostpointercapture', finish);
  host.addEventListener('pointercancel', finish);
  host.addEventListener('pointerleave', () => { if (!drag) over(0); });
  host.addEventListener('keydown', e => {
    const grip = e.target.closest('.grip');
    const delta = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1}[e.key];
    if (!grip || !delta || drag) return;
    e.preventDefault();
    to(grip.classList.contains('l') ? 'l' : 'r', Number(grip.textContent) + delta);
  });
}


const secOf = () => { const s = hash('s'); return SEC.some(([k]) => k === s) ? s : 'cost'; };
let sec = secOf();
/* 全局专精的起止等级。每升 1 阶精通给 1 点进度，所以所需点数就是所需总阶数 */
let lv = [0, 30];
/* 击杀分区选中的敌人：X.kill 的序号 */
const FOE = [['普通', 'red'], ['老兵', 'purple'], ['精英与具名', 'gold']];
let foe = 0;
function readMore() {
  lv = range(hash('m'));
  foe = /^[012]$/.test(hash('n')) ? Number(hash('n')) : 0;
}
readMore();
const FAM = [...new Set(X.skill.map(s => s.f))];
/* 图标、栏位、折算比例、用它完成击杀时的额外比例。特有武器在原生公式里同样有这 11% */
const SHARE = [
  [ICON.Gear, '每件防具', ...X.shares.Gear], [ICON.Skills, '每个技能', ...X.shares.Skill],
  [ICON.Weapons, '主武器、副武器', ...X.shares.Weapon], [icons.pistol, '随身武器', ...X.shares.Weapon],
  [icons.signature, '特有武器', ...X.shares.SignatureWeapon],
];
const FULL = Math.max(...SHARE.map(x => x[2] + x[3]));
const SET = X.bonus.map((v, i) => [v, i]).filter(([v]) => v);
const MATS = Object.values(X.mat).filter(m => m.d);

/* 每级用量和装甲都舍去小数；区间用量是逐级整数之和 */
const bill = (c, a, b) => { const o = {}; for (const r of X.bill[c].slice(a, b)) for (const [u, v] of Object.entries(r)) o[u] = (o[u] || 0) + v; return o; };
const armor = (t, l) => Math.floor(t.base * (100 + l) / 100);
const tb = (h, b) => `<table class="tb"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${b.map(r => `<tr>${r.join('')}</tr>`).join('')}</tbody></table>`;
/* 汇总条：每格上方是名称，下方是同一字号的数值，三格等宽，单位和补充说明跟在数值右侧 */
const step = (a, b) => `${a}<i></i><em>${b}</em>`;
const cell = ([n, v, x]) => `<div><span>${n}</span><p><b>${v}</b>${x ? `<small>${x}</small>` : ''}</p></div>`;
const sum = (k, cells) => { $(`[data-sum=${k}]`).innerHTML = cells.map(cell).join(''); };
const axis = n => `<div class="axis">${Array.from({ length: n }, (_, i) => `<span>${i + 1}</span>`).join('')}</div>`;
const bars = (vals, inside) => { const m = Math.max(...vals); return `<div class="bars">${vals.map((v, i) => `<i data-v="${v}" class="${inside(i) ? 'in' : ''}" style="height:${v ? Math.max(2, v / m * 100) : 0}%"></i>`).join('')}</div>`; };
/* 折算卡：data-per 是每阶用量，区间一变只改主数字 */
const card = (icon, n, per, unit, ref, cls = '') => `<li class="card${cls}"><h4>${pic(icon)}${n}</h4><p><b><span data-per="${per}"></span>${unit}</b></p><p class="ref"><span>单件 ${fmt(per * X.ranks)}${unit}</span><i> · </i><span>${ref}</span></p></li>`;
const td = (v, cls = '') => `<td${cls && ` class="${cls}"`}>${v}</td>`;

app.innerHTML = `<div class="deck">
  <div class="cats">${SEC.map(([k, n, i]) => `<button type="button" data-sec="${k}">${pic(i)}${n}</button>`).join('')}</div>

  <div data-panel="cost">
  <div class="kinds" role="group" aria-label="改良对象">${Object.entries(CAT).map(([k, n]) => `<button type="button" data-cat="${k}">${pic(ICON[k])}${n}</button>`).join('')}</div>
  <div class="sum" data-sum="level" aria-live="polite"></div>
  <div class="chart" data-chart="level">${axis(30)}<div class="lanes"></div>${grips('当前等级', '目标等级', 30)}</div>

  <section class="attrs" data-for="Gear"><h3>防具基础装甲提升</h3><div class="parts"></div></section>
  <section class="attrs" data-for="Skills"><h3>技能分支的加成属性</h3><p class="note">每改良 1 级，对应属性 +1%，30 级为 +30%。</p><div class="fams">${FAM.map(n => `<section><h3>${n}</h3>${X.skill.filter(s => s.f === n).map(s => `<div>${pic(s.i)}<span>${s.n}</span><b>${s.a}</b></div>`).join('')}</section>`).join('')}</div></section>
  </div>

  <div data-panel="rank">
  <p class="lede">每升 1 阶物品精通需 ${fmt(X.rank)} 经验，提供 ${X.pointsPerRank} 点专精进度，满 ${X.ranks} 阶共 ${X.ranks * X.pointsPerRank} 点。</p>
  <div class="sum" data-sum="rank" aria-live="polite"></div>
  <div class="chart solo" data-chart="all">${axis(30)}<div class="lanes"><div class="lane">${bars(X.global, () => false)}</div></div>${grips('当前专精等级', '目标专精等级', 30)}</div>

  <h2>捐赠折算<small data-full></small></h2>
  <h3>捐赠装备</h3><ul class="cards two">${[[ICON.Gear, '品牌、装备组防具'], [ICON.Weapons, '武器、具名、奇特等装备']].map(([i, n], j) => card(i, n, X.itemDonate[j].per, ' 件', `每件 ${fmt(X.itemDonate[j].xp)}`)).join('')}</ul>
  <h3>捐赠材料<small>每批 ${fmt(X.rank * MATS[0].d[0] / MATS[0].d[1])} 经验</small></h3><ul class="cards five">${MATS.map(m => card(m.i, m.zh, m.d[1], '', `每批 ${m.d[0]}`, ' m-' + m.q)).join('')}</ul>
  </div>

  <div data-panel="kill">
  <h2>击杀经验</h2><p>击杀敌人获得的精通经验仅取决于敌人品阶，与世界难度无关，按下列栏位比例同时折算给身上每件装备和技能。</p>
  <div class="foes" role="group" aria-label="敌人品阶">${FOE.map(([n, c], i) => `<button type="button" class="q-${c}" data-foe="${i}"><span>${n}</span><b>${fmt(X.kill[i])}</b><small>基础击杀经验${i ? `<em> +${fmt((X.kill[i] / X.kill[0] - 1) * 100)}%</em>` : ''}</small></button>`).join('')}</div>
  <div class="split">
    <section><h3>各栏位单杀精通经验</h3><div class="shares" role="table" aria-label="各栏位单杀精通经验">
      <div role="row"><span role="columnheader">栏位</span><span role="columnheader">比例</span><span role="columnheader">单杀经验</span><span role="columnheader">完成击杀时</span></div>
      ${SHARE.map(([i, n, v, k]) => `<div role="row"><span role="cell">${pic(i)}${n}</span><i aria-hidden="true"><u style="width:${v / FULL * 100}%"></u>${k ? `<s style="width:${k / FULL * 100}%"></s>` : ''}</i><span role="cell">${v}%</span><b role="cell" data-pct="${v}"></b>${k ? `<b role="cell" data-pct="${v + k}"></b>` : '<b role="cell">–</b>'}</div>`).join('')}</div>
      <p class="note"><s></s>完成击杀的武器额外 +${X.shares.Weapon[1]}%</p></section>
    <section><h3>同品牌 / 同装备组加成</h3><ol class="stair">${SET.map(([v, i]) => `<li><b>+${v}%</b><i style="--h:${v / SET.at(-1)[0]}"></i><span>${i} 件</span></li>`).join('')}</ol><p class="note">穿戴同一品牌或装备组，防具获得的额外经验加成。</p></section></div>

  <h2>机制说明</h2><div class="facts">
    <section><h3>改良条件</h3><p class="tags"><span class="t-high">顶级</span><span class="t-set">装备组</span><span class="t-exotic">奇特</span></p><p>物品精通须满 ${X.ranks} 阶，且位于物品栏中。</p></section>
    <section><h3>精通等阶</h3><dl><div><dt>品牌、装备组</dt><dd>整套共用</dd></div><div><dt>普通装备与制作复刻版</dt><dd>共用</dd></div></dl></section>
    <section><h3>暗区规则</h3><dl class="zones"><div><dt>经典暗区</dt><dd class="on">启用</dd></div><div><dt>平衡化暗区</dt><dd class="off">停用</dd></div></dl></section></div>
  </div></div>`;
const chart = id => $(`[data-chart=${id}]`), lanes = $('.lanes');

/* ---------- 分区 ---------- */
// One history entry per drag, even if the handle crosses many levels.
function save() {
  const section = sec === 'rank' ? '&s=rank&m=' + lv : sec === 'kill' ? '&s=kill&n=' + foe : '';
  setHash('e', [st.k, st.from, st.to].join(',') + section, replaceDrag);
  replaceDrag = dragging;
}
function open() {
  $$('[data-sec]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sec === sec));
  $$('[data-panel]').forEach(e => { e.hidden = e.dataset.panel !== sec; });
  seats();
}
/* 两个游标挨得太近会叠住，按实际宽度各让开一点；到头的一侧不再往外让 */
function seat(host, a, b, n) {
  place(host, a, b, n); const w = $('.axis', host).clientWidth, gap = w ? Math.max(0, 38 - (b - a) / n * w) : 0;
  host.style.setProperty('--sl', `${a === 0 ? 0 : b === n ? gap : gap / 2}px`); host.style.setProperty('--sr', `${b === n ? 0 : a === 0 ? gap : gap / 2}px`);
}
const seats = () => { seat(chart('level'), st.from, st.to, 30); seat(chart('all'), ...lv, 30); };

/* ---------- 改良 ---------- */
function draw() {
  const t = target(st.k), c = t.cat, { from, to } = st, need = bill(c, from, to), rows = X.bill[c], inside = i => i >= from && i < to;
  $$('[data-cat]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === c));
  $$('.attrs').forEach(e => { e.hidden = e.dataset.for !== c; });

  sum('level', [['改良等级', step(from, to), '级'], [{ Gear: '单件基础装甲', Weapons: t.attr, Skills: '分支对应属性' }[c], step(`+${from}%`, `+${to}%`)], ['需要专精等级', to, '级']]);
  $('.parts').innerHTML = tb(['部位', from ? `${from} 级` : '0 级（基础<span class="rp">）</span>', `${to} 级`, '增加'], PARTS.map(p => [td(`<span>${pic(p.icon)}${p.n}</span>`), td(fmt(armor(p, from))), td(fmt(armor(p, to)), 'o'), td('+' + fmt(armor(p, to) - armor(p, from)))]));

  const lane = (icon, n, sum, vals, q = '') => `<div class="lane"><div class="nm${q}">${pic(icon)}<span>${n}</span><b${sum ? '' : ' class="nil"'}>${sum ? fmt(sum) : ''}</b></div>${bars(vals, inside)}</div>`;
  lanes.innerHTML = matsOf(c).map(u => { const m = X.mat[u]; return lane(m.i, m.zh, need[u] || 0, rows.map(r => r[u] || 0), ' m-' + m.q); }).join('');
  seat(chart('level'), from, to, 30); ticks('level', inside);
}
function ticks(id, inside) { $$('.axis span', chart(id)).forEach((s, i) => { s.className = inside(i) ? 'in' : ''; }); hover(id, hot[id]); }
/* 单级用量为零时不显示标注。 */
const hot = { level: 0, all: 0 };
function hover(id, l) {
  const host = chart(id); hot[id] = l; $$('.hot', host).forEach(e => e.classList.remove('hot')); $$('.bars em', host).forEach(e => e.remove()); if (!l) return;
  $$('.axis span', host)[l - 1].classList.add('hot');
  $$('.bars', host).forEach(b => { const i = b.children[l - 1], v = +i.dataset.v; i.classList.add('hot'); if (!v) return; i.insertAdjacentHTML('beforeend', id === 'all' ? `<em class="${l < 6 ? 'l' : l > 25 ? 'r' : ''}">${v} 点 · ${v / X.pointsPerRank / X.ranks} 件满精通</em>` : `<em>${fmt(v)}</em>`); });
}
/* 触屏没有悬停，松手后保留最后一级的数字 */
const over = id => l => { if (l || matchMedia('(hover: hover)').matches) hover(id, l); };
/* 两张图的取值与写入；拖动时把数字停在刚改的那一级 */
const RANGE = {
  level: {get: () => [st.from, st.to], put: r => { [st.from, st.to] = r; draw(); }},
  all: {get: () => lv, put: r => { lv = r; ranks(); }}
};
const set = id => (a, b) => {
  const [from, to] = RANGE[id].get();
  if (a === from && b === to) return;
  hot[id] = a !== from ? a + 1 : b;
  RANGE[id].put([a, b]);
  save();
};

/* ---------- 精通与捐赠 ---------- */
function ranks() {
  const [a, b] = lv, n = (points(b) - points(a)) / X.pointsPerRank, inside = i => i >= a && i < b;
  sum('rank', [['专精等级', step(a, b), '级'], ['需要精通', fmt(n), '阶'], ['需精通经验', fmt(n * X.rank)]]);
  $$('.bars i', chart('all')).forEach((e, i) => { e.className = inside(i) ? 'in' : ''; });
  $('[data-full]').textContent = `${fmt(n / X.ranks)} 件满精通`;
  $$('[data-per]').forEach(e => { e.textContent = fmt(n * e.dataset.per); });
  seat(chart('all'), a, b, 30); ticks('all', inside);
}

/* ---------- 击杀经验 ---------- */
/* 折算结果有小数时保留一位，到账如何取整没有依据，不替它舍 */
function kills() {
  $$('[data-foe]').forEach(e => e.setAttribute('aria-pressed', +e.dataset.foe === foe)); $('.split').className = 'split q-' + FOE[foe][1];
  $$('[data-pct]').forEach(e => { e.textContent = (X.kill[foe] * e.dataset.pct / 100).toLocaleString('en-US', { maximumFractionDigits: 1 }); });
}

/* ---------- 区间：拖动和方向键 ---------- */
for (const id in RANGE) ranger(chart(id), 30, RANGE[id].get, set(id), over(id));
listen('resize', seats);
app.addEventListener('click', e => {
  const { sec: k, cat, foe: f } = e.target.closest('button')?.dataset || {};
  if (k && k !== sec) { sec = k; save(); open(); }
  if (cat && cat !== target(st.k).cat) { st.k = { Gear: 'chest', Weapons: 'weapon', Skills: X.skill[0].u }[cat]; save(); draw(); }
  if (f && +f !== foe) { foe = +f; save(); kills(); }
});
/* 拖动时游标会得到焦点；记下是不是键盘，焦点框只在键盘操作时显示 */
const deck = $('.deck');
app.addEventListener('keydown', () => { delete deck.dataset.mouse; }, true);
app.addEventListener('pointerdown', () => { deck.dataset.mouse = ''; }, true);
listen('hashchange', () => {
  st = expState();
  sec = secOf();
  readMore();
  draw(); ranks(); kills(); open();
});
draw(); ranks(); kills(); open();
