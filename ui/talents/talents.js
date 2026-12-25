const KIND = {weapon: '武器', gear: '防具', xweapon: '奇特武器', xgear: '奇特防具', set: '装备组'};
const state = {kind: 'weapon', slot: '', query: ''};
let current;

const rows = D.E.map(({id, f}) => {
  const t = T[id], perfect = T[f], kind = t.c.split('_')[0];
  return {id, kind, category: t.c, icon: t.i, name: name(t), en: t.en, perfect: f,
    uids: f ? [id, f] : [id], slots: new Set([...t.s, ...(perfect?.s || [])])};
});
for (const [id, item] of Object.entries(I)) {
  if (!item.x) continue;
  const kind = CLASS[item.s] ? 'xweapon' : 'xgear';
  rows.push({id, kind, category: kind, name: item.n, en: item.e, icon: T[item.x[0]].i,
    uids: item.x, slots: new Set([item.s])});
}
for (const s of D.S) {
  rows.push({id: s.u, kind: 'set', category: 'set', name: s.zh, en: s.en, icon: s.i, set: s,
    uids: [s.u, s.c, s.b], slots: new Set()});
}
const byId = new Map();
for (const row of rows) {
  for (const uid of [row.id, ...row.uids]) if (!byId.has(uid)) byId.set(uid, row);
}
const by = (...cats) => rows.filter(r => cats.includes(r.category)).sort((a, b) =>
  (D.R[a.name] || a.name).localeCompare(D.R[b.name] || b.name, 'zh-CN'));
const bands = [
  ['weapon', '武器天赋', by('weapon_ordinary')], ['weapon', '具名专属天赋', by('weapon_perfect', 'weapon_unique')],
  ['gear', '防具天赋', by('gear_ordinary')], ['gear', '具名专属天赋', by('gear_unique')],
  ['xweapon', '奇特武器', by('xweapon')], ['xgear', '奇特防具', by('xgear')], ['set', '装备组', by('set')],
];
const slots = {weapon: Object.keys(CLASS), xweapon: Object.keys(CLASS), xgear: Object.keys(GEAR),
  gear: ['chest', 'backpack', ...Object.keys(GEAR).filter(k => !['chest', 'backpack'].includes(k) &&
    rows.some(r => r.kind === 'gear' && r.slots.has(k)))]};

const tile = r => `<button type="button" class="tile" data-id="${r.id}" tabindex="-1">${pic(r.icon)}<span>${esc(r.name)}</span></button>`;
app.innerHTML = `<div class="term"><div><div class="console">
  <div class="cats five">${Object.entries(KIND).map(([k, n]) => `<button type="button" data-kind="${k}">${n}<b></b></button>`).join('')}</div>
  <div class="applies"><span>适用</span><div></div></div></div>
  ${bands.map(([k, n, rs]) => `<section class="band" data-kind="${k}"><h2>${n}<small></small></h2>
    <div class="wall">${rs.map(tile).join('')}</div></section>`).join('')}
  <p class="none" role="status" hidden></p></div><aside class="view" aria-live="polite"></aside></div>`;
const walls = $$('.band'), tiles = $$('.tile'), view = $('.view');
const box = Object.assign(document.createElement('input'), {
  className: 'td2-talent-search', type: 'search', autocomplete: 'off', spellcheck: false,
  placeholder: '天赋、装备或效果 · 拼音或首字母'
});
box.setAttribute('aria-label', '搜索天赋、装备或效果');
document.getElementById('td2-page-actions').append(box);
events.signal.addEventListener('abort', () => box.remove(), {once: true});
const norm = s => s.toLowerCase().normalize('NFKC').replace(/[\s·・'’.,，。、!！?？“”"\-–—…&:：()（）]+/g, '');
function keywords(names) {
  const values = names.filter(Boolean).map(norm), spellings = [];
  for (const label of names) {
    if (!D.R[label]) continue;
    const parts = D.R[label].split(' ');
    spellings.push(parts.join(''), parts.map(s => s[0]).join(''));
  }
  return q => values.some(v => v === q) ? 110 : values.some(v => v.startsWith(q)) ? 100 :
    values.some(v => v.includes(q)) ? 90 : spellings.some(v => v.startsWith(q)) ? 80 : 0;
}
// Each exotic matches its own host, even when another weapon shares the talent UID.
for (const row of rows) {
  const records = row.uids.map(id => T[id]);
  const title = keywords([row.name, row.en, ...records.flatMap(t => [t.zh, t.en])]);
  const owners = keywords(records.flatMap(t => t.c.endsWith('_exotic') ? [] : t.o.map(u => I[u].n)));
  const body = norm(records.map(t => [...t.b, ...(t.p || [])].map(([v]) => v).join('') + (t.q || '')).join('') +
    [...row.slots].map(s => SLOT[s]).join('') + KIND[row.kind]);
  row.score = q => !q ? 1 : title(q) || (owners(q) && 60) || (body.includes(q) ? 20 : 0);
}
function noResults() {
  const q = norm(state.query);
  let best = 0, id;
  for (const [uid, [zh, en, effect]] of Object.entries(D.more)) {
    const score = q && (keywords([zh, en])(q) || (norm(effect).includes(q) ? 20 : 0));
    if (score > best) { best = score; id = uid; }
  }
  const link = wiki(D.specialization) + (id ? '#t=' + id : '');
  $('.none').innerHTML = `没有符合的装备天赋。<a href="${link}">专长页${id ? ' · ' + esc(D.more[id][0]) : ''}</a>`;
  current = null;
  view.replaceChildren();
  tiles.forEach(el => { el.removeAttribute('aria-current'); el.tabIndex = -1; });
}

// Keep every tile in place while its band has at least one matching result.
function filter(search = false) {
  const q = norm(state.query);
  const scores = new Map(rows.map(r => [r, r.score(q)]));
  const live = rows.filter(r => scores.get(r));
  const count = k => live.filter(r => r.kind === k).length;
  const matches = r => r.kind === state.kind && (!state.slot || r.slots.has(state.slot));
  if (search && q && !live.some(matches)) {
    state.slot = '';
    if (!count(state.kind)) state.kind = Object.keys(KIND).find(count) || state.kind;
  }
  let first, best = 0;
  for (const band of walls) {
    band.hidden = band.dataset.kind !== state.kind;
    if (band.hidden) continue;
    const buttons = $$('.tile', band);
    let count = 0;
    for (const button of buttons) {
      const row = byId.get(button.dataset.id);
      const score = matches(row) ? scores.get(row) : 0;
      button.classList.toggle('no', !score);
      button.disabled = !score;
      if (score) count++;
      if (score > best) { first = row; best = score; }
    }
    band.hidden = !count;
    $('small', band).innerHTML = count < buttons.length ? `<b>${count}</b> / ${buttons.length}` : count;
  }
  $('.none').hidden = !!first;
  view.hidden = !first;
  $$('.cats button').forEach(b => {
    const n = count(b.dataset.kind);
    b.setAttribute('aria-pressed', b.dataset.kind === state.kind);
    $('b', b).textContent = q ? n : '';
    b.classList.toggle('zero', !n);
  });
  const row = $('.applies'), list = slots[state.kind];
  row.hidden = !list;
  $('div', row).innerHTML = (list || []).map(k => {
    const active = live.some(r => r.kind === state.kind && r.slots.has(k));
    return `<button type="button" class="ic${active ? '' : ' zero'}" data-slot="${k}" data-tip="${SLOT[k]}"
      aria-label="${SLOT[k]}" aria-pressed="${state.slot === k}">${pic(D.icons[k])}</button>`;
  }).join('');
  if (!first) noResults();
  else if ((q && search) || !current || !matches(current) || !scores.get(current)) show(first);
}

function show(row, push) {
  current = row;
  for (const button of tiles) {
    const selected = button.dataset.id === row.id;
    if (selected) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.tabIndex = selected ? 0 : -1;
  }
  const s = row.set, i = I[row.id], t = T[row.id];
  let h;
  if (s) {
    h = head('set', row.icon, '装备组', row.name, row.en);
    const parts = [['4 件套', s.u], ['胸甲增强', s.c, s.items.chest], ['背包增强', s.b, s.items.backpack]];
    h += parts.map(([n, u, it]) => `<section><h3>${pic(T[u].i)}<span><small>${n}</small>${esc(name(T[u]))}</span></h3>
      ${text(u)}${it ? items([it]) : ''}</section>`).join('');
  } else if (i) {
    h = head('exotic', row.icon, KIND[row.kind], row.name, row.en, [i.s]);
    h += i.x.map(u => `<section><h3>${i.x.length > 1 && T[u].i ? pic(T[u].i) : ''}<span>${esc(name(T[u]))}
      <small>${esc(T[u].en)}</small></span></h3>${text(u)}</section>`).join('');
    h += `<section>${items([row.id])}</section>`;
  } else {
    const kind = KIND[row.kind] + '天赋', own = t.c.endsWith('_ordinary');
    const label = own ? kind : (t.c.endsWith('_perfect') ? '完美' : '具名') + kind;
    h = head(own ? '' : 'named', row.icon, label, row.name, row.en, own ? t.s : []);
    h += `<section>${text(row.id)}${items(t.o)}</section>`;
    if (row.perfect) {
      const p = T[row.perfect];
      h += head('named', p.i, '完美' + kind, name(p), p.en);
      h += `<section>${text(row.perfect)}${items(p.o)}</section>`;
    }
  }
  view.innerHTML = h;
  view.scrollTop = 0;
  if (push) saveSelection();
}

// Keep the copied link in sync with the inspector. Group one search edit into one history entry.
let editing = false;
function saveSelection(search = false) {
  const id = current?.uids[0];
  // Two pairs of exotic weapons share a talent. Disambiguate only the second host.
  const value = !id ? '' : byId.get(id) === current ? id : id + '&i=' + current.id;
  const changed = setHash('t', value, search && editing);
  editing = search && !!state.query && (editing || changed);
}

app.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const {id, kind, slot} = b.dataset;
  if (id) show(byId.get(id), true);
  if (kind && kind !== state.kind) {
    state.kind = kind;
    state.slot = '';
    filter();
    saveSelection();
  }
  if (slot) {
    state.slot = state.slot === slot ? '' : slot;
    filter();
    saveSelection();
    $(`[data-slot="${slot}"]`).focus({preventScroll: true});
  }
});
app.addEventListener('keydown', e => {
  const tile = e.target.closest('.tile');
  if (!tile || !/^Arrow/.test(e.key)) return;
  e.preventDefault();
  const live = tiles.filter(b => !b.disabled && !b.closest('.band').hidden);
  const i = live.indexOf(tile);
  const to = e.key === 'ArrowRight' ? live[i + 1] : e.key === 'ArrowLeft' ? live[i - 1] : toward(e.key, tile, live);
  if (to) {
    show(byId.get(to.dataset.id), true);
    to.focus({preventScroll: true});
    to.scrollIntoView({block: 'nearest'});
  }
});
function search() {
  state.query = box.value.trim();
  filter(true);
  saveSelection(true);
}
box.addEventListener('input', search);
box.addEventListener('blur', () => { editing = false; });
box.addEventListener('keydown', e => { if (e.key === 'Escape') { box.value = ''; search(); } });
root.addEventListener('td2-mode-change', () => {
  if (!current) return;
  const y = view.scrollTop;
  show(current);
  view.scrollTop = y;
});
function open() {
  const id = (hash('t') || '').toUpperCase(), item = byId.get((hash('i') || '').toUpperCase());
  if (Object.hasOwn(D.more, id)) {
    location.replace(mw.util.getUrl(D.specialization) + '#t=' + id);
    return;
  }
  const row = item?.uids.includes(id) ? item : byId.get(id);
  state.kind = row?.kind || 'weapon';
  editing = false;
  state.slot = state.query = box.value = '';
  current = null;
  filter();
  if (row) {
    show(row);
    $('.tile[aria-current]').scrollIntoView({block: 'nearest'});
  }
}
open();
listen('hashchange', open);
