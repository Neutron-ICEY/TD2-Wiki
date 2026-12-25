const list = D.SPEC;
const TYPE = { talent: '专长天赋', signature: '特有武器', grenade: '手雷', skill: '技能', skill_mod: '技能插件', sidearm: '副武器', weapon_mod: '武器配件', outfit: '制服', branch: '分支' };
const sum = a => a.reduce((x, y) => x + y, 0), key = s => s.en.toLowerCase();

/* ---------- 节点：名称、总点数、前后连接 ---------- */
for (const s of list) {
  const at = s.at = Object.fromEntries(s.n.map(n => [n.s, n]));
  for (const n of s.n) {
    const t = n.k === 'talent' && T[n.lv[0].t];
    n.zh = t ? name(t).replace(/\s*－\s*第\s*\d+\s*阶$/, '') : n.zh; n.en = t ? t.en.replace(/[\s:–-]*Tier 1$/, '') : n.en;
    n.sum = sum(n.lv.map(l => l.p)); n.post = [];
    n.pre = n.lv.flatMap(l => l.q).filter(([o]) => o !== n.s);
    if (n.to) { n.each = sum(at[n.to[0]].lv.map(l => l.p)); n.pick = n.cap / n.each; n.zh ||= '二选一分支'; }
  }
  for (const n of s.n) for (const [o] of n.pre) at[o].post.push(n.s);
}
function chain(s, n, direction) {
  const out = new Set();
  function visit(node) {
    const links = direction === 'pre' ? node.pre.map(p => p[0]) : node.post;
    for (const id of links) {
      if (out.has(id)) continue;
      out.add(id);
      visit(s.at[id]);
    }
  }
  visit(n);
  return out;
}

app.innerHTML = `<div class="term"><div><div class="specs" role="group" aria-label="专长">${list.map(s => `<button type="button" class="tile" data-spec="${key(s)}">${pic(s.i)}<span>${s.zh}</span></button>`).join('')}</div>
  <section class="band"></section></div><aside class="view" aria-live="polite"></aside></div>`;
const band = $('.band'), view = $('.view');
let spec, cur;

/* ---------- 天赋树 ---------- */
const badge = n => n.to ? `${n.to.length} 选 ${n.pick}` : n.lv.length > 1 ? `${n.lv.length} 阶` : '';
const cost = n => n.to ? `上限 ${n.cap} 点` : n.sum ? `${n.sum} 点` : '不耗点数';
function node(n) {
  const core = n.k === 'signature', cls = core ? ' core' : n.to ? ' fork' : n.k === 'talent' ? '' : ' gift', b = badge(n);
  const area = core ? `3 / ${4 - spec.c0} / span 2 / span 2` : `${n.r + 1} / ${n.c + 1 - spec.c0}`;
  return `<button type="button" class="node${cls}" data-n="${n.s}" style="grid-area:${area}" tabindex="-1" data-tip="${esc(n.zh)}\n${TYPE[n.k]} · ${cost(n)}" aria-label="${esc(n.zh)}，${TYPE[n.k]}，${b && b + '，'}${cost(n)}">${n.to ? `<b>${n.cap}</b>` : pic(n.i)}${core ? `<span>${esc(n.zh)}</span>` : ''}${b ? `<small>${b}</small>` : ''}</button>`;
}
function line(a, b) {
  const dx = b.c - a.c, dy = b.r - a.r, len = Math.hypot(dx, dy), cut = dx && dy ? .43 : dy ? .37 : .41, x = dx / len * cut, y = dy / len * cut;
  return `<line data-a="${a.s}" data-b="${b.s}"${a.to ? ' class="any"' : ''} x1="${a.c + .5 + x}" y1="${a.r + .5 + y}" x2="${b.c + .5 - x}" y2="${b.r + .5 - y}"/>`;
}
/* 没有前置的节点都从中间的特有武器伸出一条细线。只表示结构，不算前置 */
function spoke(n) {
  const dx = n.c - 3.5, dy = n.r - 2.5, box = Math.min(.8 / Math.abs(dx), .68 / Math.abs(dy)), end = 1 - Math.min(.42 / Math.abs(dx), .38 / Math.abs(dy));
  return `<line class="root" data-r="${n.s}" x1="${4 + dx * box}" y1="${3 + dy * box}" x2="${4 + dx * end}" y2="${3 + dy * end}"/>`;
}
function draw(s) {
  spec = s; s.c0 = Math.min(...s.n.filter(n => n.k !== 'signature').map(n => n.c));
  $$('[data-spec]', app).forEach(b => b.dataset.spec === key(s) ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
  band.innerHTML = `<h2>${pic(s.i)}${s.zh}<small>上限 ${s.cap} 点</small></h2><div class="trunk"><div class="tree" style="--cols:${8 - s.c0}"><svg viewBox="${s.c0} 0 ${8 - s.c0} 6" preserveAspectRatio="none" aria-hidden="true">${s.n.filter(n => n.k !== 'signature' && !n.lv[0]?.q.length).map(spoke).join('')}${s.n.flatMap(n => [...new Set(n.pre.map(p => p[0]))].map(o => line(s.at[o], n))).join('')}</svg>${s.n.map(node).join('')}</div></div>
    <div class="tree-key"><span><i></i>物品</span>${s.n.filter(n => n.to).map(n => `<button type="button" data-go="${n.s}"><i></i>${n.pick === 1 ? n.to.map(o => esc(s.at[o].zh)).join(' / ') + '，只能选一个' : `武器伤害共 ${n.to.length} 条，最多点 ${n.cap} 点`}</button>`).join('')}</div>`;
}
/* 选中的节点常亮整条前置（橙）与后续（白） */
function light(n) {
  const pre = chain(spec, n, 'pre'), post = chain(spec, n, 'post'), has = (set, l, end) => set.has(+l.dataset[end]) || +l.dataset[end] === n.s;
  $$('line:not(.root)', band).forEach(l => {
    l.classList.toggle('pre', pre.has(+l.dataset.a) && has(pre, l, 'b'));
    l.classList.toggle('post', has(post, l, 'a') && post.has(+l.dataset.b));
  });
  $$('.root', band).forEach(l => l.classList.toggle('on', n.k === 'signature' || has(pre, l, 'r')));
}
/* 悬停只提亮与该节点直接相连的线，选中状态和其余节点都不变 */
function near(n) {
  for (const l of $$('line', band)) {
    const connected = l.dataset.r ? n === '0' || l.dataset.r === n : [l.dataset.a, l.dataset.b].includes(n);
    l.classList.toggle('near', !!n && connected);
  }
}

/* ---------- 检视窗 ---------- */
const hop = (s, o, note) => { const n = s.at[o]; return `<button type="button" data-go="${o}">${n.to ? '<i></i>' : pic(n.i)}<span>${esc(n.zh)}</span><small>${note}</small></button>`; };
function show(n, push) {
  cur = n; const s = spec, many = n.lv.length > 1;
  $$('.node', band).forEach(b => {
    const selected = +b.dataset.n === n.s;
    if (selected) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
    b.tabIndex = selected ? 0 : -1;
  });
  const branch = n.to ? `<div class="node fork"><b>${n.cap}</b></div>` : '';
  let h = head('', n.i, TYPE[n.k] + (n.f ? ' · ' + n.f : ''), n.zh, n.en, [], branch);
  h += `<section><dl class="facts"><dt>点数</dt><dd>${n.to ? `整个分支最多 <b>${n.cap}</b> 点` : n.sum ? `<b>${n.sum}</b> 点${many ? `（${n.lv.map(l => l.p).join(' + ')}）` : ''}` : '不耗点数'}</dd>${n.to ? `<dt>规则</dt><dd>${n.pick === 1 ? `每个 ${n.each} 点，${n.to.length} 个里只能选 1 个` : `每条点满 ${n.each} 点，${n.to.length} 条里最多点满 ${n.pick} 条`}</dd>` : ''}</dl></section>`;
  if (n.k === 'talent') h += `<section>${n.lv.map((l, i) => many ? `<div class="rank"><h4>第 ${i + 1} 阶<small>${l.p} 点</small></h4>${text(l.t)}</div>` : text(l.t)).join('')}</section>`;
  else {
    const link = n.w ? items([n.w]) : n.l ? `<a class="more" href="${wiki(n.l)}" target="_blank" rel="noopener">查看「${esc(n.k === 'skill' ? n.zh : n.f)}」技能资料</a>` : '';
    const body = (n.d?.length ? `<div class="tx">${rich(n.d)}</div>` : '') + (n.b ? `<dl class="facts">${n.b.map(([k, v]) => `<dt>${k}</dt><dd><b>${v}</b></dd>`).join('')}</dl>` : '') + link;
    if (body) h += `<section>${body}</section>`;
    if (many) h += `<section>${n.lv.map((l, i) => `<div class="rank slim"><h4>第 ${i + 1} 阶${l.d ? ` · ${esc(l.d)}` : ''}<small>${l.p} 点</small></h4></div>`).join('')}</section>`;
    for (const u of n.t || []) h += `<section><h3>${pic(T[u].i)}<span>${many ? `<small>第 ${n.lv.length} 阶天赋</small>` : ''}${esc(name(T[u]))}<small>${esc(T[u].en)}</small></span></h3>${text(u)}</section>`;
  }
  const after = n.to || n.post;
  h += `<section class="hops"><h4>前置节点${n.pre.length ? '' : '：无'}</h4>${n.pre.map(([o, l]) => hop(s, o, s.at[o].lv.length > 1 ? `需第 ${l} 阶` : '')).join('')}</section>`;
  if (after.length) h += `<section class="hops"><h4>${n.to ? '可选节点' : '后续节点'}</h4>${after.map(o => hop(s, o, cost(s.at[o]))).join('')}</section>`;
  view.innerHTML = h; view.scrollTop = 0; light(n); if (push) setHash('n', `${key(s)},${n.s}`);
}
const start = s => s.n.find(n => n.k === 'signature');
/* 窄屏时把选中的节点横向滚进画布 */
function reveal(scroll = false) {
  const b = $('.node[aria-current]', band), t = $('.trunk');
  if (scroll) b.scrollIntoView({block: 'nearest', inline: 'nearest'});
  t.scrollLeft += b.getBoundingClientRect().left - t.getBoundingClientRect().left + (b.offsetWidth - t.clientWidth) / 2;
}

/* ---------- 操作 ---------- */
app.addEventListener('click', e => {
  const {spec: k, n, go} = e.target.closest('button')?.dataset || {};
  if (k) {
    draw(list.find(s => key(s) === k));
    show(start(spec), true);
    reveal();
  } else if (n || go) {
    show(spec.at[n || go], true);
    if (go) {
      reveal(true);
      $('.node[aria-current]', band).focus({preventScroll: true});
    }
  }
});
band.addEventListener('mouseover', e => near(e.target.closest('.node')?.dataset.n));
band.addEventListener('mouseleave', () => near());
band.addEventListener('keydown', e => {
  const t = e.target.closest('.node');
  if (!t || !/^Arrow/.test(e.key)) return;
  e.preventDefault();
  const to = toward(e.key, t, $$('.node', band));
  if (to) {
    show(spec.at[to.dataset.n], true);
    to.focus({preventScroll: true});
    reveal(true);
  }
});
root.addEventListener('td2-mode-change', () => { const y = view.scrollTop; show(cur); view.scrollTop = y; });
/* 地址：#n=专长,槽位；也接受天赋编号 #t=，便于从天赋页跳来 */
function open() {
  const [k, i] = (hash('n') || '').split(','), t = (hash('t') || '').toUpperCase();
  let s = list.find(x => key(x) === k), n = s && Object.hasOwn(s.at, i) ? s.at[i] : null;
  if (!s && t) {
    for (const tree of list) {
      n = tree.n.find(m => m.t?.includes(t) || m.lv.some(l => l.t === t));
      if (n) { s = tree; break; }
    }
  }
  s ||= list[0];
  draw(s);
  show(n || start(s));
  reveal(!!n);
}
open(); listen('hashchange', open);
