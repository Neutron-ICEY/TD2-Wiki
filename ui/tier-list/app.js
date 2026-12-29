let listeners;
document._td2BrandSetsRuntime.mountTierList = function (root, lifetime) {
  listeners?.abort();
  const controller = listeners = new AbortController();
  const {signal} = controller;
  lifetime?.addEventListener('abort', () => controller.abort(), {once:true});
  const {tabs, fit, logo, index: searchIndex} = catalog;
  const imageUrl = name => mw.util.getUrl('Special:FilePath/' + name);
  root.insertAdjacentHTML('beforeend', layout);
  const $ = selector => root.querySelector(selector);
  const tones = ['#ff7973', '#ffac60', '#f6d76e', '#9ed489', '#78b5ec'];
  const defaultLabels = ['夯', '顶级', '人上人', 'NPC', '拉完了'];
  const labels = defaultLabels.slice();
  const nav = $('.tl-tabs'), board = $('.board'), shelf = $('.shelf');
  const search = $('.tl-search input'), dialog = $('dialog');
  const copies = [...root.querySelectorAll('.copy')];
  const corners = $('.frame-source .td2-frame-corners');
  const drafts = new Map();
  let tab, draft, items, selected, drag, toastTimer, copying = false;

  // 灰机的二级导航在滚动时折叠到主顶栏后面，吸顶位置取两者可见下沿。
  const headers = [...document.querySelectorAll('#skin-root, .skin-subnav')];
  if (headers.length) {
    const toolbar = $('.ranking .tl-bar');
    function alignToolbar() {
      let top = 0;
      for (const header of headers) {
        if (getComputedStyle(header).position !== 'fixed') continue;
        top = Math.max(top, header.getBoundingClientRect().bottom);
      }
      const offset = Math.ceil(top) + 'px';
      if (toolbar.style.top !== offset) toolbar.style.top = offset;
    }
    alignToolbar();
    window.addEventListener('scroll', alignToolbar, {passive:true, signal});
    window.addEventListener('resize', alignToolbar, {signal});
    for (const header of headers) header.addEventListener('transitionend', alignToolbar, {signal});
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function status(text) {
    if (signal.aborted || !root.isConnected) return;
    const toast = $('.tl-toast');
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2300);
  }

  const displayName = card => card.short || card.name;
  const empty = () => labels.map(() => []);
  const key = () => 'td2-tier:v1:' + tab.key;
  function loadRows() {
    const rows = empty(), seen = new Set();
    try {
      const legacy = new Map(tab.cards.filter(c => c.id).map(c => [c.id, c.uid]));
      const saved = JSON.parse(localStorage.getItem(key()));
      if (!Array.isArray(saved)) return rows;
      let migrated = false;
      rows.forEach((row, i) => {
        if (!Array.isArray(saved[i])) return;
        saved[i] = saved[i].map(entry => {
          const id = legacy.get(entry) || entry;
          if (entry !== id) migrated = true;
          if (items.has(id) && !seen.has(id)) { row.push(id); seen.add(id); }
          return id;
        });
      });
      // Preserve unresolved entries during migration if the current catalogue is incomplete.
      if (migrated) localStorage.setItem(key(), JSON.stringify(saved));
    } catch { /* Storage can be unavailable in a local file or private context. */ }
    return rows;
  }

  function commit(rows, undo = false) {
    if (JSON.stringify(rows) === JSON.stringify(draft.rows)) { select(null); return; }
    if (!undo) {
      draft.history.push(draft.rows);
      if (draft.history.length > 160) draft.history.shift();
    }
    draft.rows = rows;
    try { localStorage.setItem(key(), JSON.stringify(rows)); }
    catch { status('浏览器未启用存储，本次排名只在当前页面保留'); }
    render();
  }

  function move(id, to, before = null) {
    if (id === before || !items.has(id)) { select(null); return; }
    const next = draft.rows.map(row => row.filter(x => x !== id));
    if (to !== 'pool') {
      const row = next[Number(to)];
      const index = row.indexOf(before);
      row.splice(index < 0 ? row.length : index, 0, id);
    }
    commit(next);
    $('.sr').textContent = displayName(items.get(id)) + '已移至' + (to === 'pool' ? '待排区' : labels[to]);
  }

  function openTab(data) {
    if (data === tab) return;
    cancelDrag();
    tab = data;
    items = new Map(tab.cards.map(c => [c.uid, c]));
    if (!drafts.has(tab)) drafts.set(tab, {rows: loadRows(), history: []});
    draft = drafts.get(tab);
    [...nav.querySelectorAll('button')].forEach((node, i) => node.setAttribute('aria-pressed', tabs[i] === tab));
    search.value = '';
    shelf.scrollTop = 0;
    render();
  }

  function tile(card, lazy = false) {
    const btn = el('button', 'tile g-tile');
    if (tab.weapon) btn.classList.add('weapon');
    if (tab.named) btn.classList.add('named');
    btn.type = 'button';
    btn.dataset.id = card.uid;
    btn.title = [card.hint || card.name, card.slot].filter(Boolean).join(' · ');
    btn.setAttribute('aria-pressed', 'false');
    const img = el('img', '');
    img.alt = '';
    img.draggable = false;
    if (lazy) img.loading = 'lazy';
    img.src = imageUrl(card.icon);
    const name = displayName(card);
    if (name.replace(/[^\x00-\xff]/g, 'xx').length > 12) btn.classList.add('long');
    if (tab.weapon || card.rect) {
      const [x,y,w,h,iw,ih] = card.rect || fit[card.icon];
      const art = el('div', 'art');
      img.style.setProperty('--wide', (100 * iw / w) + 'cqw');
      img.style.setProperty('--high', (100 * iw / h) + 'cqh');
      img.style.setProperty('--offset', 'translate(' + (-100*(x + w/2)/iw) + '%,' + (-100*(y + h/2)/ih) + '%)');
      art.append(img);
      btn.append(art);
    } else {
      btn.append(img);
    }
    btn.append(el('span', '', name));
    return btn;
  }

  function renderShelf() {
    const used = new Set(draft.rows.flat());
    const remaining = tab.cards.filter(c => !used.has(c.uid));
    const matches = searchRows(searchIndex, remaining, search.value);
    $('.amount').textContent = matches.length;
    const scroll = shelf.scrollTop;
    const content = document.createDocumentFragment();
    // Keep Navbox group order even when search reorders the matches.
    for (const slot of new Set(tab.cards.map(c => c.slot))) {
      const cards = matches.filter(c => c.slot === slot);
      if (!cards.length) continue;
      const grid = el('div', 'td2-navbox-grid');
      grid.append(...cards.map(card => tile(card, true)));
      if (slot) {
        const section = el('section', 'td2-navbox-slot-group');
        section.append(el('h3', 'td2-navbox-slot-label', slot), grid);
        content.append(section);
      } else {
        content.append(grid);
      }
    }
    if (!matches.length) content.append(el('p', 'empty', remaining.length ? '没有匹配的卡片' : '已全部排完'));
    shelf.replaceChildren(content);
    shelf.scrollTop = scroll;
  }

  function labelButton(i) {
    const label = el('button', 'tier td2-skill-ring', labels[i]);
    label.type = 'button';
    label.style.setProperty('--label-columns', Math.ceil(Math.sqrt([...labels[i]].length * 1.3)) + 0.5);
    label.setAttribute('aria-label', labels[i] + '，' + draft.rows[i].length + ' 张');
    return label;
  }

  function rename(button, i) {
    const input = el('textarea', 'tier tier-edit');
    input.setAttribute('aria-label', '档位名称');
    input.value = labels[i];
    input.addEventListener('keydown', e => {
      if (e.isComposing || !['Enter', 'Escape'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'Escape') input.value = labels[i];
      else if (!input.value.trim()) input.value = defaultLabels[i];
      input.blur();
      board.querySelectorAll('.tier')[i].focus({preventScroll:true});
    });
    input.addEventListener('blur', () => {
      labels[i] = input.value.replace(/\s+/g, ' ').trim() || labels[i];
      input.replaceWith(labelButton(i));
      selectionGuide();
    }, {once:true});
    button.replaceWith(input);
    input.focus({preventScroll:true});
    input.select();
    guide('编辑档位名称', '回车确认，留空后按回车恢复默认名称，Esc 取消。');
  }

  function render() {
    $('.undo').disabled = !draft.history.length;
    $('.reset').disabled = !draft.rows.some(row => row.length);
    board.replaceChildren(...draft.rows.map((row, i) => {
      const lane = el('div', 'lane td2-frame td2-skill-skin');
      lane.dataset.zone = i;
      lane.style.setProperty('--tone', tones[i]);
      const slots = el('div', 'slots');
      slots.append(...row.map(id => tile(items.get(id))));
      lane.append(corners.cloneNode(true), labelButton(i), slots);
      return lane;
    }));
    renderShelf();
    select(null);
  }

  const subject = $('.guide strong'), instructions = $('.guide .instructions');
  function guide(title, hint) {
    if (subject.textContent !== title) subject.textContent = title;
    if (instructions.textContent !== hint) instructions.textContent = hint;
  }

  function selectionGuide() {
    if (!selected) {
      guide('', '拖入档位，或点卡片再点档位。拖回待排区可移出。点击档名可修改。');
      return;
    }
    const insert = draft.rows.some(row => row.some(id => id !== selected));
    const action = $('.return').hidden ? '点档位放入' : '点档位移动';
    guide('已选「' + displayName(items.get(selected)) + '」',
      insert ? action + '，或点已排卡片插到它前面。' : action + '，再点一次卡片取消。');
  }

  function dragGuide(zone, before) {
    const id = drag.tile.dataset.id;
    const title = '拖动「' + displayName(items.get(id)) + '」';
    if (!zone) return guide(title, '拖到档位，或松手取消。');
    if (before === id) return guide(title, '松手保持原位。');
    if (zone === 'pool') {
      return guide(title, board.contains(drag.tile) ? '松手移回待排区。' : '拖到目标档位。');
    }
    const target = '「' + labels[zone] + '」';
    const insert = before ? '，排在「' + displayName(items.get(before)) + '」前' : '';
    guide(title, '松手放入' + target + insert + '。');
  }

  function select(id) {
    selected = id;
    const ranked = id && draft.rows.some(row => row.includes(id));
    const focus = document.activeElement;
    $('.td2-inspector').classList.toggle('choosing', !!id);
    for (const node of root.querySelectorAll('.tile')) node.setAttribute('aria-pressed', node.dataset.id === id);
    $('.cancel').hidden = !id;
    $('.return').hidden = !ranked;
    selectionGuide();
    if (focus?.classList.contains('tile') && id && focus.matches(':focus-visible')) {
      $('.tier').focus();
    }
  }

  for (const family of new Set(tabs.map(t => t.family))) {
    const group = el('div', 'family');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', family);
    group.append(el('b', '', family));
    for (const data of tabs.filter(t => t.family === family)) {
      const button = el('button', 'g-tile category');
      button.type = 'button';
      button.append(el('span', '', data.name));
      button.addEventListener('click', () => openTab(data));
      group.append(button);
    }
    nav.append(group);
  }
  search.addEventListener('input', () => { select(null); shelf.scrollTop = 0; renderShelf(); });
  $('.cancel').onclick = () => select(null);
  $('.return').onclick = () => move(selected, 'pool');
  $('.reset').onclick = () => { commit(empty()); status('已重置' + tab.name + '排名'); };
  $('.undo').onclick = () => {
    if (draft.history.length) commit(draft.history.pop(), true);
  };

  let blockClick = false, clickTimer;
  $('.workspace').addEventListener('click', e => {
    if (blockClick) { e.preventDefault(); return; }
    const tile = e.target.closest('.tile');
    const zone = e.target.closest('[data-zone]')?.dataset.zone;
    if (!zone) return;
    if (tile && (tile.dataset.id === selected || !selected || zone === 'pool')) {
      select(tile.dataset.id === selected ? null : tile.dataset.id);
    } else if (selected && zone !== 'pool') {
      const keyboard = e.detail === 0;
      move(selected, zone, tile?.dataset.id);
      if (keyboard) shelf.querySelector('.tile')?.focus({preventScroll:true});
    } else if (selected && e.target.closest('.shelf')) {
      move(selected, 'pool');
    } else if (e.target.matches('button.tier')) {
      rename(e.target, Number(zone));
    }
  });

  document.addEventListener('keydown', e => {
    if (dialog.open || e.defaultPrevented) return;
    if (e.key === 'Escape') { cancelDrag(); select(null); return; }
    if (drag || !root.contains(e.target) && e.target !== document.body || e.target.matches('input, select, textarea, [contenteditable]')) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault(); $('.undo').click();
    }
    if (selected && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault(); move(selected, 'pool');
    }
  }, {signal});

  // Keep the original tile in place during a drag so the drop index stays stable.
  function hit(x, y) {
    const zone = document.elementFromPoint(x, y)?.closest('#td2-tier [data-zone]');
    if (!zone) return {};
    if (zone.dataset.zone === 'pool') return {zone};
    const slots = zone.querySelector('.slots');
    let box;
    for (const tile of slots.children) {
      box = tile.getBoundingClientRect();
      if (y < box.top - 4 || (y <= box.bottom + 4 && x < box.left + box.width/2)) {
        return {zone, before:tile.dataset.id, left:box.left - 5, top:box.top, height:box.height};
      }
    }
    return box ? {zone, left:box.right + 3, top:box.top, height:box.height} : {zone};
  }

  function queuePoint() {
    if (drag?.ghost && drag.frame == null) drag.frame = requestAnimationFrame(point);
  }

  function point() {
    if (!drag?.ghost) return;
    if (!root.isConnected || !drag.tile.isConnected) return cancelDrag();
    drag.frame = null;
    const {x, y, ghost, cursor} = drag;
    const dy = y < 50 ? -Math.min(18,(50-y)/3) : y > innerHeight-50 ? Math.min(18,(y-innerHeight+50)/3) : 0;
    if (dy) {
      const previous = window.scrollY;
      window.scrollBy(0, dy);
      if (window.scrollY !== previous) queuePoint();
    }
    const place = hit(x, y);
    ghost.style.left = x + 'px';
    ghost.style.top = y + 'px';
    if (drag.zone !== place.zone || drag.before !== place.before) {
      dragGuide(place.zone?.dataset.zone, place.before);
      drag.before = place.before;
    }
    if (drag.zone !== place.zone) {
      drag.zone?.classList.remove('over');
      place.zone?.classList.add('over');
      drag.zone = place.zone;
    }
    cursor.hidden = !place.height;
    if (place.height) Object.assign(cursor.style, {left:place.left+'px', top:place.top+'px', height:place.height+'px'});
  }

  function begin() {
    if (!root.isConnected || !drag?.tile.isConnected) return cancelDrag();
    const {tile, pointer} = drag;
    try { tile.setPointerCapture(pointer); } catch { cancelDrag(); return; }
    const ghost = tile.cloneNode(true);
    const rect = tile.getBoundingClientRect();
    Object.assign(ghost.style, {width:rect.width+'px', height:rect.height+'px'});
    ghost.classList.add('ghost');
    ghost.setAttribute('aria-hidden','true');
    ghost.tabIndex = -1;
    tile.classList.add('moving');
    drag.ghost = ghost;
    drag.zone = null;
    drag.cursor = el('div', 'cursor');
    $('.td2-inspector').append(ghost, drag.cursor);
    queuePoint();
  }

  function cancelDrag() {
    if (!drag) return;
    const active = drag;
    drag = null;
    clearTimeout(active.timer);
    if (active.frame != null) cancelAnimationFrame(active.frame);
    active.tile.classList.remove('moving');
    if (active.tile.hasPointerCapture(active.pointer)) active.tile.releasePointerCapture(active.pointer);
    active.ghost?.remove();
    active.cursor?.remove();
    active.zone?.classList.remove('over');
    if (active.ghost && root.isConnected && !signal.aborted) selectionGuide();
  }

  $('.workspace').addEventListener('pointerdown', e => {
    const tile = e.target.closest('.tile');
    if (!tile || !e.isPrimary || e.button !== 0 || drag) return;
    drag = {tile, pointer:e.pointerId, x:e.clientX, y:e.clientY, touch:e.pointerType === 'touch'};
    if (drag.touch) drag.timer = setTimeout(begin, 260);
  }, {signal});
  root.addEventListener('touchmove', e => {
    if (drag?.ghost && e.cancelable) e.preventDefault();
  }, {passive:false, signal});
  root.addEventListener('contextmenu', e => { if (drag?.touch) e.preventDefault(); }, {signal});
  window.addEventListener('scroll', queuePoint, {passive:true, signal});
  window.addEventListener('resize', queuePoint, {signal});
  window.addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX-drag.x,e.clientY-drag.y) < 6) return;
      if (drag.touch) { cancelDrag(); return; }
      begin();
    }
    if (!drag) return;
    drag.x = e.clientX; drag.y = e.clientY;
    queuePoint();
  }, {signal});
  window.addEventListener('pointerup', e => {
    if (e.pointerId !== drag?.pointer) return;
    const {tile, ghost} = drag;
    if (!ghost) { cancelDrag(); return; }
    const {zone, before} = hit(e.clientX, e.clientY);
    cancelDrag();
    blockClick = true;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => { blockClick = false; }, 0);
    if (zone) move(tile.dataset.id, zone.dataset.zone, before);
  }, {signal});
  window.addEventListener('pointercancel', e => { if (e.pointerId === drag?.pointer) cancelDrag(); }, {signal});
  window.addEventListener('blur', cancelDrag, {signal});

  // A clean PNG uses the same data snapshot as the board, independent of viewport and scroll.
  async function imageOf({tab, rows, items, labels}) {
    const art = new Map();
    const used = rows.flat();
    await Promise.all([...new Set([logo, ...used.map(id => items.get(id).icon)])].map(async key => {
      const img = new Image();
      // FilePath can redirect to the Wiki CDN. Canvas export needs an anonymous CORS image.
      img.crossOrigin = 'anonymous';
      img.src = imageUrl(key);
      await img.decode();
      art.set(key, img);
    }));
    const cols = Math.max(6, Math.min(12, Math.max(...rows.map(row => row.length)), 6 + Math.ceil(used.length/13)));
    const side = 104, gap = 8, pad = 20, label = side + 2 * gap - 2;
    const namedInk = getComputedStyle(root).getPropertyValue('--a-q-named').trim();
    const captionInk = tab.named ? namedInk : '#fafafa';
    const heights = rows.map(row => Math.max(1, Math.ceil(row.length / cols)) * (side + gap) + gap);
    const width = pad*2 + label + 2 + gap + cols*(side + gap);
    const height = 90 + heights.reduce((sum, v) => sum + v, 0) + 4*gap + pad;
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const c = canvas.getContext('2d');
    c.scale(2, 2);
    c.imageSmoothingQuality = 'high';
    const fill = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
    const font = '"TD2 Latin Sansation", "PingFang SC", Arial, "Microsoft YaHei", sans-serif';
    function text(str, x, y, size, align='center', color='#fafafa') {
      c.font = 'bold ' + size + 'px ' + font;
      c.textAlign = align;
      c.textBaseline = 'middle';
      c.fillStyle = color;
      c.fillText(str, x, y);
    }
    function rankName(name, cx, cy) {
      const chars = [...name];
      const columns = Math.ceil(Math.sqrt(chars.length * 1.3));
      const size = Math.min(24, (label-10)/columns);
      c.font = 'bold ' + size + 'px ' + font;
      const count = c.measureText(name).width <= label-10 ? chars.length : columns;
      const lines = Math.ceil(chars.length/count);
      for (let j=0; j<lines; j++) {
        const line = chars.slice(j*count,(j+1)*count).join('');
        text(line, cx, cy+(j-(lines-1)/2)*size*1.2, size, 'center', '#141414');
      }
    }
    function caption(str, cx, cy) {
      const line = (s,y,size) => text(s,cx,y,size,'center',captionInk);
      const limit = side - 8;
      for (let size = 15; size >= 11; size--) {
        c.font = 'bold ' + size + 'px ' + font;
        if (c.measureText(str).width <= limit) { line(str, cy, size); return; }
        if (size > 14) continue;
        const chars = [...str];
        const splits = [];
        for (let j = 1; j < chars.length; j++) {
          const a = chars.slice(0, j).join('').trim(), b = chars.slice(j).join('').trim();
          const wa = c.measureText(a).width, wb = c.measureText(b).width;
          if (Math.max(wa, wb) <= limit) {
            const cutWord = /[a-zA-Z0-9]/.test(chars[j-1]) && /[a-zA-Z0-9]/.test(chars[j]);
            splits.push({a, b, score:Math.abs(wa-wb) + (cutWord ? 80 : 0)});
          }
        }
        if (splits.length) {
          const {a,b} = splits.sort((a,b) => a.score - b.score)[0];
          line(a, cy-8, size);
          line(b, cy+8, size);
          return;
        }
      }
      c.fillStyle = captionInk;
      c.fillText(str, cx, cy, limit);
    }
    fill('#191919', 0, 0, width, height);
    const brand = art.get(logo);
    c.drawImage(brand, pad, 38 - brand.height * 72 / brand.width, 144, brand.height * 144 / brand.width);
    fill('#707070', pad + 163, 21, 1, 34);
    text('从夯到拉', pad + 182, 39, 27, 'left');
    text(tab.name, pad + 316, 40, 22, 'left', '#ff792d');
    fill('#606060', pad, 74, width-2*pad, 1);
    for (const x of [pad, width-pad-4]) fill('#eee', x, 72, 4, 4);
    let y = 90;
    rows.forEach((row, i) => {
      const rowWidth = width - 2*pad;
      fill('#141414', pad, y, rowWidth, heights[i]);
      fill(tones[i], pad+1, y+(heights[i]-label)/2, label, label);
      fill('#404040', pad+label+1, y, 1, heights[i]);
      c.strokeStyle='#404040';
      c.lineWidth=1;
      c.strokeRect(pad+.5,y+.5,rowWidth-1,heights[i]-1);
      for (const dx of [-2, rowWidth-2]) for (const dy of [-2, heights[i]-2]) fill('#868686', pad+dx, y+dy, 4, 4);
      rankName(labels[i], pad + 1 + label/2, y+heights[i]/2);
      row.forEach((id, j) => {
        const card = items.get(id), img = art.get(card.icon);
        const x = pad + label + 2 + gap + (j%cols)*(side+gap);
        const top = y + gap + Math.floor(j/cols)*(side+gap);
        fill('#484848', x, top, side, side);
        fill(tab.weapon ? '#2b2b2b' : '#191919', x+1, top+1, side-2, side-2);
        for (const dx of [-1,side-3]) for (const dy of [-1,side-3]) fill('#878787', x+dx, top+dy, 4, 4);
        const [sx,sy,sw,sh] = card.rect || fit[card.icon] || [0,0,img.width,img.height];
        const k = Math.min((side-8)/sw, 45/sh);
        c.drawImage(img, sx,sy,sw,sh, x+(side-sw*k)/2, top+34-sh*k/2, sw*k, sh*k);
        caption(displayName(card), x+side/2, top+78);
      });
      y += heights[i] + gap;
    });
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('PNG')), 'image/png'));
  }

  const snapshot = () => imageOf({tab, rows:draft.rows, items, labels:labels.slice()});
  const previewImage = $('.paper img');
  let currentBlob, currentUrl;
  function preview(blob, fallback = false) {
    if (signal.aborted || !root.isConnected) return;
    if (!dialog.open) {
      currentBlob = blob;
      currentUrl = URL.createObjectURL(blob);
      previewImage.src = currentUrl;
      dialog.showModal();
      $('.paper').scrollTop = 0;
    }
    $('.fallback').hidden = !fallback;
    if (fallback) $('.fallback').textContent = '浏览器未允许直接复制。请右键或长按下图，选择“复制图片”。';
  }
  function clearPreview() {
    if (!currentUrl) return;
    previewImage.removeAttribute('src');
    URL.revokeObjectURL(currentUrl);
    currentUrl = currentBlob = null;
  }
  dialog.addEventListener('close', clearPreview, {signal});
  signal.addEventListener('abort', () => {
    cancelDrag();
    clearTimeout(toastTimer);
    clearTimeout(clickTimer);
    if (dialog.open) dialog.close();
    clearPreview();
  }, {once:true});
  $('.tl-close').onclick = () => dialog.close();
  $('.preview').onclick = async () => {
    try { preview(await snapshot()); }
    catch { status('图片生成失败，请刷新后重试'); }
  };
  async function copy() {
    if (copying) return;
    copying = true;
    copies.forEach(btn => { btn.disabled = true; });
    const png = dialog.open ? Promise.resolve(currentBlob) : snapshot();
    try {
      // Keep clipboard.write within the original user gesture, including on Safari.
      if (window.isSecureContext && window.ClipboardItem && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);
          if (dialog.open) dialog.close();
          status('图片已复制，可以直接粘贴');
          return;
        } catch { /* The same PNG remains available through the image context menu. */ }
      }
      preview(await png, true);
    } catch { status('图片生成失败，请刷新后重试'); }
    finally { copying = false; copies.forEach(btn => { btn.disabled = false; }); }
  }
  copies.forEach(btn => { btn.onclick = copy; });
  openTab(tabs[0]);
};
