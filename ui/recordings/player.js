(function () {
  'use strict';
  var reader = document._td2BrandSetsRuntime;
  if (!reader || reader.initComms) return;
  var mounted = new Map();

  function exclusive(event) {
    mounted.forEach(function (entry) {
      if (entry.audio !== event.target && !entry.audio.paused) entry.audio.pause();
    });
  }

  reader.initComms = function (scope) {
    mounted.forEach(function (entry, root) {
      if (root.isConnected && root.querySelector('.sd-player audio') === entry.audio) return;
      entry.audio.pause();
      entry.audio.removeEventListener('play', exclusive);
      entry.dispose();
      mounted.delete(root);
    });
    scope.querySelectorAll('.td2-radio').forEach(function (root) {
      var audio = root.querySelector('.sd-player audio');
      if (!audio || mounted.has(root) || audio.error ||
          !(audio.currentSrc || audio.src || audio.querySelector('source[src]'))) return;
      audio.addEventListener('play', exclusive);
      mounted.set(root, {audio: audio, dispose: attachRadio(root, audio)});
    });
  };

  function attachRadio(root, audio) {
    var STATES = {
      idle: ['待播放', '播放录音'], loading: ['加载中', '暂停录音'],
      playing: ['播放中', '暂停录音'], paused: ['已暂停', '继续播放'],
      ended: ['播放结束', '重新播放'], error: ['加载失败', '重试加载录音']
    };
    var KEYS = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2, PageDown: -10, PageUp: 10 };
    var noop = function () {};
    var player = root && root.querySelector('.sd-player');
    var script = root && root.querySelector('.sd-script');
    var added = [], offs = [], cues = [], turns = [], captions = [], drawn = {};
    var pending = null, failed = false, dead = false, frame = 0, positioned = false;
    var fallback, deck, play, stop, seek, now, all, stateText, mute, volume, note, toggle, caption, next, wave, voice = '', level = 0, ticked = 0, pitch = 4;
    // 原生通讯波形 voip_waveform：一排等距细线，上下对称，两端收束，最长占方格高的四成。
    // 线距随方格大小取整像素，pitch 是线距。每根线按噪声各自起伏，整排的幅度跟随人声响度，没有声音时不画线。速度与幅度按游戏录屏逐帧测得。
    var BARS = 16, SPEED = 10, STEPS = 15, calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    function make(parent, tag, attrs, text) {
      var isSvg = /^(svg|path)$/.test(tag);
      var node = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
      Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
      if (text) node.textContent = text;
      if (parent) parent.appendChild(node);
      return node;
    }
    function on(node, types, fn, capture) {
      types.split(' ').forEach(function (type) {
        node.addEventListener(type, fn, !!capture);
        offs.push(function () { node.removeEventListener(type, fn, !!capture); });
      });
    }
    function number(value) {
      var n = parseFloat(value);
      return isFinite(n) && n >= 0 ? n : null;
    }
    function format(seconds) {
      var m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    function changed(key, value) {
      if (drawn[key] === value) return false;
      drawn[key] = value;
      return true;
    }
    function duration() {
      return isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallback;
    }
    function position() { return pending !== null ? pending : audio.currentTime; }

    // 音频未加载时只记录位置，待用户播放、元数据就绪后再定位，不触发预拉取
    function seekTo(time) {
      var total = duration();
      time = Math.max(0, total ? Math.min(time, total) : time);
      positioned = true;
      if (audio.readyState) audio.currentTime = time;
      else pending = time;
      update();
    }

    function hash(n) {
      n = Math.sin(n * 127.1) * 43758.5453;
      return (n - Math.floor(n)) * 2 - 1;
    }
    // 一维梯度噪声，取值 -1 至 1，在整数处过零。
    function noise(x) {
      var i = Math.floor(x), f = x - i, s = f * f * f * (f * (f * 6 - 15) + 10);
      return 2 * ((1 - s) * hash(i) * f + s * hash(i + 1) * (f - 1));
    }

    function draw(time) {
      var path = '', i, t, bump, y;
      for (i = 1; i < BARS; i++) {
        t = i / BARS;
        bump = t < .5 ? t * 2 : 2 - t * 2;
        bump = bump * bump * (3 - 2 * bump);
        y = noise(i * 17.37 + time * SPEED);
        y = Math.abs(y + (1 - y) * level * .7) * level * bump * 3.75 * pitch;
        if (level > .02) path += 'M' + (30.5 + (i - BARS / 2) * pitch) + ' ' + (30 - Math.max(.5, y)).toFixed(1) + 'v' + Math.max(1, y * 2).toFixed(1);
      }
      wave.setAttribute('d', path);
    }

    // 响度取自录音自身，每级 2 分贝。
    function follow(time) {
      var tick = performance.now(), pass = Math.min((tick - ticked) / 1000, .1);
      var loud = parseInt(voice.charAt(Math.floor(time * STEPS)), 16) || 0;
      ticked = tick;
      level += ((loud && .12 + loud * .05) - level) * (1 - Math.pow(.8, pass * 60));
      draw(time);
    }

    function build() {
      var title = root.querySelector('h4');
      var badge = root.querySelector('.sd-badge'), icon, track, time, tools;
      fallback = number(root.getAttribute('data-duration')) || 0;
      voice = root.getAttribute('data-voice') || '';
      deck = make(null, 'div', { 'class': 'sd-deck', role: 'group', 'aria-label': (title ? title.textContent.trim() + ' ' : '') + '录音播放器' });
      added.push(deck);

      // 平时显示这条通讯在游戏里的图标，指向按钮时换成播放或暂停。
      play = make(deck, 'button', { 'class': 'sd-play', type: 'button' });
      if (badge) play.appendChild(badge.cloneNode(true));
      icon = make(play, 'svg', { viewBox: '0 0 36 36', 'aria-hidden': 'true' });
      make(icon, 'path', { 'class': 'sd-icon-play', d: 'M14.2 11v14l11-7z' });
      make(icon, 'path', { 'class': 'sd-icon-pause', d: 'M12.8 12h3.4v12h-3.4zM19.8 12h3.4v12h-3.4z' });

      icon = make(play, 'svg', { 'class': 'sd-wave', viewBox: '0 0 60 60', 'aria-hidden': 'true' });
      wave = make(icon, 'path');
      level = .7;
      draw(0);
      level = 0;

      track = make(deck, 'div', { 'class': 'sd-track' });
      seek = make(track, 'input', { 'class': 'sd-seek', type: 'range', min: 0, max: 1, step: 0.01, value: 0, 'aria-label': '播放进度' });

      time = make(deck, 'div', { 'class': 'sd-time' });
      stop = make(time, 'button', { 'class': 'sd-stop', type: 'button', 'aria-label': '停止，回到开头' });
      icon = make(stop, 'svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
      make(icon, 'path', { d: 'M6 6h12v12H6z' });
      stateText = make(time, 'span', { 'class': 'sd-state' });
      now = make(time, 'span', { 'class': 'sd-at', 'aria-hidden': 'true' });
      all = make(time, 'span', { 'class': 'sd-total', 'aria-hidden': 'true' });
      tools = make(deck, 'div', { 'class': 'sd-meta' });

      mute = make(tools, 'button', { 'class': 'sd-mute', type: 'button', 'aria-label': '静音' });
      icon = make(mute, 'svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
      make(icon, 'path', { 'class': 'sd-speaker', d: 'M2 9h4l6-5v16l-6-5H2z' });
      make(icon, 'path', { 'class': 'sd-sound', d: 'M15 9q2 3 0 6M18 6q4 6 0 12' });
      make(icon, 'path', { 'class': 'sd-cross', d: 'M15 9l6 6M21 9l-6 6' });
      volume = make(tools, 'input', { 'class': 'sd-volume', type: 'range', min: 0, max: 100, step: 5, 'aria-label': '音量' });
      note = make(deck, 'p', { 'class': 'sd-note', role: 'status' });
      player.parentNode.insertBefore(deck, player.nextSibling);

      if (!script) return;
      Array.prototype.forEach.call(script.querySelectorAll('.sd-turn'), function (row) {
        var lines = Array.prototype.slice.call(row.querySelectorAll('.sd-line')), turn, at;
        lines = lines.filter(function (line) { return number(line.getAttribute('data-at')) !== null; });
        if (!lines.length) return;
        at = Math.min.apply(null, lines.map(function (line) { return number(line.getAttribute('data-at')); }));
        turn = { row: row, at: at, who: speaker(row), jump: make(null, 'button', { 'class': 'sd-jump', type: 'button', 'aria-label': '跳转到 ' + format(at) }, format(at)) };
        row.insertBefore(turn.jump, row.firstChild);
        row.classList.add('has-jump');
        added.push(turn.jump);
        turns.push(turn);
        lines.forEach(function (line) {
          cues.push({
            line: line, turn: turn, lang: line.parentNode.getAttribute('lang'), text: Array.prototype.slice.call(line.childNodes),
            at: number(line.getAttribute('data-at')), until: number(line.getAttribute('data-until')) || Infinity, on: false
          });
        });
      });
      toggle = make(tools, 'button', { 'class': 'sd-toggle', type: 'button', 'aria-expanded': 'false', 'aria-label': '完整字幕' });
      if (script.id) toggle.setAttribute('aria-controls', script.id);
      make(toggle, 'span', null, '字幕');
      icon = make(toggle, 'svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' });
      make(icon, 'path', { d: 'M2 4l4 4 4-4' });
      if (!cues.length) return;
      // 当前一句重复完整字幕的内容，读屏软件只读完整字幕。每种语言按自己的断句更新。
      caption = make(deck, 'div', { 'class': 'sd-caption', 'aria-hidden': 'true' });
      // 以最长的一句撑住高度，播放时下方内容不会上下跳动。
      var sizer = make(caption, 'div', { 'class': 'sd-sizer' }), live = make(caption, 'div');
      captions = [null, 'zh-CN', 'en'].map(function (lang) {
        var own = cues.filter(function (cue) { return !lang || cue.lang === lang; });
        var attrs = lang ? { lang: lang } : { 'class': 'sd-who' };
        function content(cue) { return lang ? cue.text : [document.createTextNode(cue.turn.who)]; }
        function size(cue) { return lang ? cue.line.textContent.length : cue.turn.who.length; }
        if (own.length) put(make(sizer, 'p', attrs), content(own.reduce(function (a, b) { return size(b) > size(a) ? b : a; })));
        return { cues: own, content: content, node: make(live, 'p', attrs) };
      });
      next = make(live, 'p', { 'class': 'sd-next', lang: 'zh-CN' });
    }

    // 同一人连续说话时，名字只写在第一行。
    function speaker(row) {
      var who = row.querySelector('.sd-who');
      while (!who && (row = row.previousElementSibling)) who = row.querySelector('.sd-who');
      return who ? who.textContent : '';
    }
    function put(node, content) {
      node.replaceChildren.apply(node, content.map(function (part) { return part.cloneNode(true); }));
    }

    function updateCues(time) {
      var live = !failed && !audio.ended && (time > 0 || positioned || !audio.paused);
      var speaking = false;
      // Chrome 在定位时会按采样点取整。
      time += 1 / 48000;
      turns.forEach(function (turn) { turn.on = false; });
      cues.forEach(function (cue) {
        cue.on = live && time >= cue.at && time < cue.until;
        if (cue.on) cue.turn.on = speaking = true;
        cue.line.classList.toggle('is-current', cue.on);
      });
      turns.forEach(function (turn) {
        turn.row.classList.toggle('is-current', turn.on);
        if (turn.on) turn.jump.setAttribute('aria-current', 'true');
        else turn.jump.removeAttribute('aria-current');
      });
      // 字幕在自己的框里滚动时，当前一句保持在上方三分之一处。读者的指针在框内时不打扰。
      var reading = turns.find(function (turn) { return turn.on; });
      if (reading && changed('reading', reading) && script.scrollHeight > script.clientHeight && getComputedStyle(script).overflowY === 'auto' && !script.matches(':hover')) {
        script.scrollTo({ top: reading.row.offsetTop - script.clientHeight / 3, behavior: calm.matches ? 'auto' : 'smooth' });
      }
      if (!caption) return;
      var fresh = false, after = null;
      captions.forEach(function (row, i) {
        var said = null;
        row.cues.forEach(function (cue) {
          if (cue.at <= time) { if (!said || cue.at >= said.at) said = cue; }
          else if (i === 1 && (!after || cue.at < after.at)) after = cue;
        });
        if (changed('caption' + i, said)) { put(row.node, said ? row.content(said) : []); fresh = true; }
      });
      // 短句下方的空位显示下一句，放不下时不显示，字幕区的高度始终不变。
      // 开始播放时字幕区才显示出来，这时再量一次。
      if (changed('live', live)) fresh = true;
      if (changed('next', after) || fresh) {
        put(next, after ? after.text : []);
        next.hidden = !after;
        if (after && live && next.offsetTop + next.offsetHeight > caption.firstChild.offsetTop + caption.firstChild.offsetHeight + .5) next.hidden = true;
      }
      if (changed('speaking', speaking)) caption.classList.toggle('is-silent', !speaking);
    }
    // timeupdate 间隔可能大于短句，播放期间用音轨时钟同步，暂停或缓冲时释放帧回调。
    function animate() {
      frame = 0;
      if (dead || !root.isConnected) return;
      update();
    }
    function update() {
      var total, time, state, percent;
      if (dead) return;
      total = duration();
      time = position();
      state = failed ? 'error' : audio.ended ? 'ended' :
        !audio.paused ? (audio.readyState < 3 ? 'loading' : 'playing') :
        pending !== null || !time ? 'idle' : 'paused';
      if (changed('state', state)) {
        root.setAttribute('data-state', state);
        stateText.textContent = STATES[state][0];
        play.setAttribute('aria-label', STATES[state][1]);
        pitch = play.offsetWidth && play.offsetWidth < 60 ? 3 : 4;
      }
      if (changed('total', total)) {
        seek.max = total || 1;
        seek.disabled = !total;
        all.textContent = total ? format(total) : '--:--';
        drawn.percent = drawn.second = null;
      }
      percent = total ? (Math.min(time / total, 1) * 100).toFixed(1) : '0';
      if (changed('percent', percent)) {
        deck.style.setProperty('--p', percent);
        seek.value = time;
      }
      if (changed('second', Math.floor(time))) {
        now.textContent = format(time);
        seek.setAttribute('aria-valuetext', format(time) + (total ? '，共 ' + format(total) : ''));
      }
      updateCues(time);
      if (state === 'playing' && !calm.matches) follow(time);
      if (state === 'playing' && !frame) frame = requestAnimationFrame(animate);
      else if (state !== 'playing' && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    }
    function updateVolume() {
      var silent = audio.muted || audio.volume === 0;
      mute.setAttribute('aria-pressed', String(silent));
      volume.value = silent ? 0 : audio.volume * 100;
    }
    function fail() {
      if (dead || failed) return;
      failed = true;
      openScript(true);
      note.textContent = '录音加载失败，已恢复原生播放器。可点击按钮重试，字幕仍可阅读。';
      audio.pause();
      update();
    }
    function openScript(open) {
      if (!toggle) return;
      root.toggleAttribute('data-script', open);
      toggle.setAttribute('aria-expanded', String(open));
    }
    // 指向完整字幕的链接直接展开对应内容。
    function followHash() {
      if (script.id && location.hash === '#' + script.id) openScript(true);
    }
    function togglePlay() {
      var promise;
      if (!failed && !audio.paused) { audio.pause(); return; }
      if (failed) { pending = position(); failed = false; audio.load(); }
      note.textContent = '';
      promise = audio.play();
      update();
      if (promise && promise.catch) promise.catch(function (error) {
        if (dead) return;
        if (error.name === 'NotSupportedError') fail();
        else if (error.name === 'NotAllowedError') note.textContent = '浏览器未允许播放，请再次点击播放按钮。';
        update();
      });
    }

    function bind() {
      on(play, 'click', function () {
        play.setAttribute('data-fresh', '');  // 刚点下播放时先看到波形，指针离开再回来才换成暂停图标
        togglePlay();
      });
      on(play, 'pointerleave blur', function () { play.removeAttribute('data-fresh'); });
      on(stop, 'click', function () {
        audio.pause();
        pending = null;
        positioned = false;
        if (audio.readyState) audio.currentTime = 0;
        update();
        play.focus({ preventScroll: true });
      });
      on(seek, 'input', function () { seekTo(Number(seek.value)); });
      on(seek, 'keydown', function (event) {
        var step = KEYS[event.key];
        if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        seekTo(position() + step);
      });
      on(mute, 'click', function () {
        var silent = audio.muted || audio.volume === 0;
        if (silent && audio.volume === 0) audio.volume = 0.5;
        audio.muted = !silent;
      });
      on(volume, 'input', function () {
        var value = Number(volume.value);
        audio.volume = value / 100;
        audio.muted = false;
        if (Math.abs(audio.volume * 100 - value) > 1) volume.hidden = true; // iOS 仅允许系统音量
      });
      on(audio, 'timeupdate play pause ended waiting canplay seeking seeked durationchange emptied', update);
      on(audio, 'volumechange', updateVolume);
      if (caption) on(window, 'resize', function () { drawn.next = undefined; update(); });
      on(audio, 'loadedmetadata playing', function () {
        var target = pending;
        pending = null;
        if (target !== null) audio.currentTime = Math.min(target, duration() || target);
        failed = false;
        note.textContent = '';
        update();
      });
      on(audio, 'error', function (event) {
        var sources = audio.querySelectorAll('source');
        if (event.target === audio ? audio.error : event.target === sources[sources.length - 1]) fail();
      }, true); // source 的 error 不冒泡，需在捕获阶段接收
      if (toggle) {
        on(toggle, 'click', function () { openScript(!root.hasAttribute('data-script')); });
        on(window, 'hashchange', followHash);
        followHash();
        if (root.hasAttribute('data-reading')) openScript(true);
      }
      if (cues.length) on(script, 'click', function (event) {
        var control = event.target.closest('a, button, input, summary, [tabindex]');
        var isJump = control && control.classList.contains('sd-jump');
        if (control && script.contains(control) && !isJump) return;
        if (!isJump && String(window.getSelection())) return; // 选取文字时不跳转
        cues.some(function (cue) {
          if (!cue.line.contains(event.target)) return false;
          seekTo(cue.at);
          return true;
        }) || turns.some(function (turn) {
          if (!turn.row.contains(event.target)) return false;
          seekTo(turn.at);
          return true;
        });
      });
    }

    function destroy() {
      if (dead) return;
      dead = true;
      if (frame) cancelAnimationFrame(frame);
      offs.forEach(function (off) { off(); });
      added.forEach(function (node) { if (node.parentNode) node.parentNode.removeChild(node); });
      cues.forEach(function (cue) { cue.line.classList.remove('is-current'); });
      turns.forEach(function (turn) { turn.row.classList.remove('has-jump', 'is-current'); });
      root.removeAttribute('data-script');
      root.classList.remove('is-ready');
      root.removeAttribute('data-state');
    }

    try {
      build();
      bind();
      updateVolume();
      update();
      root.classList.add('is-ready');
    } catch (error) {
      destroy();
      return noop;
    }
    return destroy;
  }

})();
