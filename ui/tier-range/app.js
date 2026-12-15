function shuffle(rows) {
  const pool = rows.slice();
  for (let i = pool.length-1; i > 0; --i) {
    const j = Math.floor(Math.random()*(i+1));
    [pool[i],pool[j]] = [pool[j],pool[i]];
  }
  return pool;
}

function wave(deck, now) {
  const size = 6 + Math.floor(Math.random()*3);
  const pool = shuffle(deck);
  const cards = [3,2,1].map(tier => pool.splice(pool.findIndex(c => c.tier === tier), 1)[0]);
  const rows = [slots.slice(0,3), slots.slice(3,8), slots.slice(8)].map(shuffle);
  const spots = rows.flatMap(row => row.splice(0,2));
  spots.push(...shuffle(rows.flat()).slice(0,size-6));
  return shuffle(cards.concat(pool.slice(0, size-3))).map((card,i) => ({
    card, slot: spots[i], born: now, down: null, error: -Infinity
  }));
}

let previous;
document._td2BrandSetsRuntime.mountTierRange = async function (root) {
  previous?.abort();
  const controller = new AbortController();
  previous = controller;
  const {signal} = controller;
  const file = name => mw.util.getUrl('Special:FilePath/' + name);
  root.insertAdjacentHTML('beforeend', layout);
  const $ = selector => root.querySelector(selector);
  const canvas = $('canvas'), game = $('.tr-game');
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false});
  if (!gl) throw new DOMException('靶场需要支持 WebGL 2 的浏览器。', 'NotSupportedError');
  const talents = root.querySelectorAll('[data-talent]'), hide = $('.tr-hide input');
  const icons = Array.from(talents, button => {
    const image = button.querySelector('img');
    image.src = file(talentIcons[button.dataset.talent]);
    return image.decode();
  });
  const [art] = await Promise.all([loadArt(file), ...icons]);
  if (signal.aborted || !root.isConnected) return;
  const scene = renderer(canvas, gl, art.atlas);
  const deck = art.deck;
  const gain = $('.tr-gain input'), mute = $('.tr-mute');
  const prompt = $('.tr-prompt'), start = $('.tr-start'), result = $('.tr-result');
  const guide = $('.tr-guide'), sheet = $('.tr-sheet'), feedback = $('.tr-feedback');
  const aim = typeof canvas.requestPointerLock === 'function' && !matchMedia('(pointer: coarse)').matches;
  const duration = 60000, mistakes = new Map();
  const prefix = 'td2-tier-range:';
  let talent = talents[0], order, best, pbKey;
  let state = 'ready', muted = false, audio;
  let hits, errors, misses, targets, elapsed = 0, since;
  let frame, tick, animateUntil, message;

  function read(key, fallback) {
    try {
      const value = Number(localStorage.getItem(prefix+key) ?? fallback);
      return Number.isFinite(value) ? value : fallback;
    } catch { return fallback; }
  }

  function save(key, value) {
    try { localStorage.setItem(prefix+key, String(value)); } catch { /* Storage is optional. */ }
  }

  function sensitivity(value) {
    return Math.max(.1, Math.min(5, Math.round(value*10)/10));
  }
  let speed = sensitivity(read('sensitivity', 1));
  gain.value = speed.toFixed(1);
  $('.tr-gain').hidden = !aim;

  function classLabel(group) {
    const label = document.createElement('span'), icon = document.createElement('canvas');
    icon.width = icon.height = 64;
    icon.getContext('2d').drawImage(art.atlas, ...group.glyph, 0,0,64,64);
    label.append(icon, group.name);
    return label;
  }

  for (const tier of [1,2,3]) {
    const row = document.createElement('div'), title = document.createElement('b');
    const classes = document.createElement('div');
    title.textContent = tier + ' 阶';
    row.append(title, classes);
    for (const group of Object.values(catalog)) {
      if (group.tier === tier) classes.append(classLabel(group));
    }
    $('.tr-classes').append(row);
  }

  function enableSound() {
    if (muted || !window.AudioContext) return;
    try {
      audio ||= new AudioContext();
      audio.resume().catch(() => {});
    } catch { /* Scoring also works without audio output. */ }
  }

  function tone(good) {
    if (!audio || muted || audio.state !== 'running') return;
    const osc = audio.createOscillator(), volume = audio.createGain(), t = audio.currentTime;
    osc.frequency.value = good ? 880 : 180;
    volume.gain.setValueAtTime(.065, t);
    volume.gain.exponentialRampToValueAtTime(.0001, t + .085);
    osc.connect(volume).connect(audio.destination);
    osc.start(t);
    osc.stop(t+.09);
  }

  function requiredTier() {
    return order.find(tier => targets.some(t => t.down == null && t.card.tier === tier));
  }

  function score() { return hits*10 - errors*5 - misses; }

  function accuracy() {
    const total = hits + errors + misses;
    return total ? Math.round(100*hits/total)+'%' : '—';
  }

  function stats() {
    const tier = requiredTier();
    root.querySelectorAll('.tr-order b').forEach((b, i) => {
      b.textContent = order[i] + ' 阶';
      b.classList.toggle('tr-current', tier === order[i]);
    });
    $('.tr-score').textContent = score();
    $('.tr-hits').textContent = hits;
    $('.tr-errors').textContent = errors;
    $('.tr-best').textContent = best;
    $('.tr-accuracy').textContent = accuracy();
  }

  function notice(text, bad = false) {
    clearTimeout(message);
    feedback.textContent = text;
    feedback.classList.toggle('tr-bad', bad);
    feedback.hidden = false;
    message = setTimeout(() => { feedback.hidden = true; }, bad ? 750 : 280);
  }

  function controls(hint) {
    const playing = state === 'playing', paused = state === 'paused', ended = state === 'ended';
    root.dataset.state = state;
    for (const button of talents) {
      button.setAttribute('aria-pressed', button === talent);
      button.disabled = playing || state === 'locking';
    }
    hide.disabled = playing || state === 'locking';
    $('.tr-top').title = paused ? '切换天赋或图标将重置本局' : '';
    $('.tr-shade').hidden = sheet.hidden && !paused && !ended;
    $('.tr-reticle').hidden = !aim || !sheet.hidden || paused || ended;
    canvas.style.cursor = playing && !aim ? 'crosshair' : ended ? 'default' : 'pointer';
    prompt.hidden = !sheet.hidden || !(paused || state === 'ready');
    result.hidden = !ended || !sheet.hidden;
    $('.tr-foot').hidden = ended || !sheet.hidden;
    $('.tr-pause').hidden = !playing || aim;
    $('.tr-prompt strong').hidden = !paused;
    $('.tr-start span').textContent = paused ? '继续练习' : '点击靶场开始';
    $('.tr-hint').textContent = hint || (aim ? '移动鼠标瞄准 · 左键射击 · Esc 暂停' : '直接点击目标射击');
    $('.tr-help').hidden = !playing || !aim;
  }

  function showSheet(show) {
    sheet.hidden = !show;
    guide.setAttribute('aria-expanded', show);
    controls();
  }

  function clock() {
    return Math.min(duration, elapsed + (state === 'playing' ? performance.now()-since : 0));
  }

  function stop(next, hint) {
    elapsed = clock();
    state = next;
    clearTimeout(tick);
    cancelAnimationFrame(frame);
    frame = 0;
    feedback.hidden = true;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    controls(hint);
  }

  function finish() {
    stop('ended');
    $('.tr-time').textContent = '00:00';
    $('.tr-mode').replaceChildren(talent.querySelector('img').cloneNode(), talent.textContent +
      (hide.checked ? ' · 隐藏图标' : ' · 显示图标'));
    $('.tr-total b').textContent = score();
    $('.tr-total strong').hidden = score() <= best;
    if (score() > best) {
      best = score();
      save(pbKey, best);
      $('.tr-best').textContent = best;
    }
    $('.tr-final-hits').textContent = hits;
    $('.tr-final-errors').textContent = errors;
    $('.tr-final-misses').textContent = misses;
    $('.tr-final-accuracy').textContent = accuracy();
    const shots = hits+errors+misses;
    $('.tr-rate').style.setProperty('--correct', (shots ? hits/shots : 0)*100+'%');
    $('.tr-rate').style.setProperty('--judged', (shots ? (hits+errors)/shots : 0)*100+'%');
    const list = $('.tr-list');
    list.replaceChildren();
    if (!mistakes.size) list.textContent = '零误判';
    for (const [group,count] of mistakes) {
      const row = document.createElement('div'), tier = document.createElement('span');
      tier.textContent = group.tier + ' 阶';
      row.append(classLabel(group), tier, '误击 ' + count + ' 次');
      list.append(row);
    }
    list.scrollTop = 0;
  }

  function timer() {
    const now = clock();
    if (now >= duration) return finish();
    const seconds = Math.ceil((duration-now)/1000);
    $('.tr-time').textContent = seconds === 60 ? '01:00' : '00:'+String(seconds).padStart(2,'0');
    tick = setTimeout(timer, 1000-now%1000);
  }

  // Static frames need no loop. Input and the short stand-up, hit and fall animations
  // invalidate the next frame. The independent round clock only updates once per second.
  function draw() {
    frame = 0;
    if (!root.isConnected) return stop('paused');
    const now = clock();
    if (state === 'playing' && now >= duration) return finish();
    if (state === 'playing' && !requiredTier() && now >= animateUntil) {
      targets = wave(deck, now);
      stats();
      animateUntil = now+135;
    }
    scene.draw(targets, now, hide.checked);
    if (state === 'playing' && now < animateUntil) invalidate();
  }

  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function reset(keepPreview = false) {
    stop('ready');
    hits = errors = misses = elapsed = animateUntil = 0;
    mistakes.clear();
    const mode = talent.dataset.talent;
    order = mode === 'shroud' ? [1,2,3] : [3,2,1];
    const key = 'pb:' + mode + (hide.checked ? ':hidden' : ':visible');
    if (key !== pbKey) best = read(key, 0);
    pbKey = key;
    if (!keepPreview) targets = wave(deck, -200);
    scene.reset();
    $('.tr-time').textContent = '01:00';
    showSheet(false);
    stats();
    draw();
  }

  function pause() {
    if (state === 'playing' || state === 'locking') {
      if (clock() >= duration) finish();
      else stop('paused');
    }
  }

  function play() {
    since = performance.now();
    state = 'playing';
    controls();
    timer();
    invalidate();
  }

  // Exiting with Esc can block the next lock request. Keep the clock stopped
  // and wait for a new user gesture, even on browsers that also reject a Promise.
  function lockFailed() {
    if (state !== 'locking') return;
    stop('paused', '请稍等片刻再点击继续');
    invalidate();
  }

  function begin() {
    if (state === 'locking' || state === 'playing') return;
    if (state === 'ended') reset();
    enableSound();
    if (!aim) return play();
    state = 'locking';
    controls();
    try { canvas.requestPointerLock()?.catch(lockFailed); }
    catch { lockFailed(); }
  }

  function shoot(nx, ny) {
    const now = clock();
    if (now >= duration) return finish();
    const tier = requiredTier();
    if (!tier) return;
    const target = scene.pick(targets, nx, ny);
    if (!target) {
      misses++;
      notice('未命中　−1', true);
    } else if (target.card.tier === tier) {
      hits++;
      target.down = now;
      animateUntil = now+165;
      notice('+10');
    } else {
      errors++;
      const group = target.card.group;
      mistakes.set(group, (mistakes.get(group) || 0)+1);
      target.error = now;
      animateUntil = now+180;
      notice('场上仍有 ' + tier + ' 阶　−5', true);
    }
    tone(target?.card.tier === tier);
    stats();
    if (target) invalidate();
  }

  function on(el, type, fn) { el.addEventListener(type, fn, {signal}); }
  on(document, 'pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      if (state === 'locking') play();
      else if (state !== 'playing') document.exitPointerLock();
    } else if (aim && state === 'playing') pause();
  });
  on(document, 'pointerlockerror', lockFailed);
  on(document, 'mousemove', e => {
    if (state !== 'playing' || document.pointerLockElement !== canvas) return;
    scene.turn(e.movementX, e.movementY, speed*.0018);
    invalidate();
  });
  on(canvas, 'pointerdown', e => {
    if (e.button !== 0 || !e.isPrimary) return;
    if (!sheet.hidden) return showSheet(false);
    if (state === 'ended') return;
    if (state !== 'playing') return begin();
    if (aim) {
      if (document.pointerLockElement === canvas) shoot(0,0);
      return;
    }
    const box = canvas.getBoundingClientRect();
    shoot(2*(e.clientX-box.left)/box.width-1, 1-2*(e.clientY-box.top)/box.height);
  });
  on(start, 'click', begin);
  on($('.tr-again'), 'click', begin);
  on($('.tr-restart'), 'click', () => reset());
  on($('.tr-pause'), 'click', pause);
  on(guide, 'click', () => { pause(); showSheet(sheet.hidden); });
  on(document, 'keydown', e => {
    if (e.key === 'Escape') {
      if (!sheet.hidden) showSheet(false);
      else pause();
    }
  });
  on(window, 'blur', pause);
  on(document, 'visibilitychange', () => { if (document.hidden) pause(); });
  on(gain, 'change', () => {
    if (Number.isFinite(gain.valueAsNumber)) speed = sensitivity(gain.valueAsNumber);
    gain.value = speed.toFixed(1);
    save('sensitivity', speed);
  });
  on(mute, 'click', () => {
    muted = !muted;
    if (!muted && state === 'playing') enableSound();
    mute.setAttribute('aria-pressed', muted);
    mute.title = muted ? '取消静音' : '静音';
  });
  function changeRules() { reset(state === 'ready'); }
  for (const button of talents) on(button, 'click', () => {
    if (button === talent) return;
    talent = button;
    changeRules();
  });
  on(hide, 'change', changeRules);
  const observer = new ResizeObserver(() => {
    if (!root.isConnected) return controller.abort();
    if (scene.resize()) {
      cancelAnimationFrame(frame);
      draw();
    }
  });
  signal.addEventListener('abort', () => {
    stop('paused');
    observer.disconnect();
    clearTimeout(message);
    audio?.close();
  });
  on(canvas, 'webglcontextlost', e => {
    e.preventDefault();
    controller.abort();
    root.dispatchEvent(new CustomEvent('td2-tool-error', {detail:'图形上下文已丢失，请重试。'}));
  });
  // 首帧按实际布局绘制，Reader 在挂载完成后才移除加载圆环。
  game.hidden = false;
  scene.resize();
  reset();
  observer.observe(canvas);
};
