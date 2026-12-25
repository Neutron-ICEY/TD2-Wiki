// Shared talent and specialization inspector.
const {T, I} = D;
const CLASS = {AssaultRifle: '突击步枪', SubMachinegun: '冲锋枪', LightMachinegun: '轻机枪',
  Rifle: '步枪', SniperRifle: '射手步枪', Shotgun: '霰弹枪', Pistol: '随身武器'};
const GEAR = {mask: '面具', backpack: '背包', chest: '胸甲', gloves: '手套', holster: '枪套', kneepads: '护膝'};
const SLOT = {...CLASS, SignatureWeapon: '特有武器', ...GEAR};
const name = t => t.zh || t.en;
function wiki(target) {
  const [title, anchor] = target.split('#');
  return esc(mw.util.getUrl(title) + (anchor ? '#' + encodeURIComponent(anchor) : ''));
}
function rich(parts) {
  const chars = s => esc(s).replace(/[\ue001-\ue003]/g, c =>
    `<img class="core" src="${img(D.core[c.charCodeAt(0) - 0xe001])}" alt="">`);
  return parts.map(([value, color], i) => {
    const number = /^[+-]?[\d,.]+%?$/.test(value) && !/^x\d/.test(parts[i + 1]?.[0]) && !/^x\d/.test(parts[i - 1]?.[0]);
    const cls = number ? (color + ' n').trim() : color;
    return value.split('\n').map(s => s && (cls ? `<span class="${cls}">${chars(s)}</span>` : chars(s))).join('<br>');
  }).join('').replace(/(<br>\s*){2,}/g, '<span class="gp"></span>');
}
function text(uid) {
  const t = T[uid];
  const body = t.p && root.dataset.td2GrowthMode === 'PvP' ? t.p : t.b;
  return `<div class="tx">${rich(body)}${t.q ? `<p class="rq">${esc(t.q)}</p>` : ''}</div>`;
}
function head(q, icon, label, zh, en, slots = [], fork = '') {
  const fit = slots.map(k => `<span role="img" aria-label="${SLOT[k]}" data-tip="${SLOT[k]}">${pic(D.icons[k])}</span>`);
  return `<div class="vh${q && ' q-' + q}">${fork || pic(icon)}<div><p>${esc(label)}</p><h2>${esc(zh)}</h2>
    <p>${esc(en)}</p>${fit.length ? `<div class="fit">${fit.join('')}</div>` : ''}</div></div>`;
}
function items(ids) {
  if (!ids.length) return '';
  return '<div class="items">' + ids.map(uid => {
    const i = I[uid], owner = i.l.split('#')[0].split('/').pop();
    const of = i.q === 'named' && owner !== i.n ? ' · ' + owner : '';
    return `<a class="q-${i.q}" href="${wiki(i.l)}" target="_blank" rel="noopener">${pic(i.i)}
      <span><b>${esc(i.n)}</b><small>${SLOT[i.s]}${esc(of)}</small></span></a>`;
  }).join('') + '</div>';
}

// Move to the nearest target in the requested direction, including sparse tree layouts.
function toward(key, current, live) {
  const side = /Left|Right/.test(key), sign = /Right|Down/.test(key) ? 1 : -1;
  const mid = el => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const [x, y] = mid(current);
  let to, best = Infinity;
  for (const b of live) {
    const [p, q] = mid(b);
    const go = (side ? p - x : q - y) * sign, off = Math.abs(side ? q - y : p - x);
    if (b === current || go < 20) continue;
    const distance = side ? go + off * 3 : go * 4 + off;
    if (distance < best) { best = distance; to = b; }
  }
  return to;
}

const tip = Object.assign(document.createElement('div'), {className: 'tip', hidden: true});
root.append(tip);
function showTip(e) {
  const target = e.target.closest('[data-tip]');
  tip.hidden = !target;
  if (!target) return;
  tip.textContent = target.dataset.tip;
  const r = target.getBoundingClientRect(), b = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2)) + 'px';
  tip.style.top = (r.top - b.height - 8 < 50 ? r.bottom + 8 : r.top - b.height - 8) + 'px';
}
const hideTip = () => { tip.hidden = true; };
app.addEventListener('mouseover', showTip);
app.addEventListener('focusin', showTip);
app.addEventListener('focusout', hideTip);
app.addEventListener('mouseleave', hideTip);
listen('scroll', hideTip, {passive: true, capture: true});
