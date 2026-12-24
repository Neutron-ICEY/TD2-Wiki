/* Standalone anchors work before the optional Reader enhancement is loaded. */
(function () {
  'use strict';
  var reader = document._td2BrandSetsRuntime;
  if (!reader || reader.initProgress) return;

  function control(bar, text, action) {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', action);
    bar.appendChild(button);
    return button;
  }

  function press(button, on) { button.setAttribute('aria-pressed', String(on)); }

  function iconButton(name, label, action) {
    var node = document.createElement('button');
    node.type = 'button';
    node.className = name;
    node.setAttribute('aria-label', label);
    node.addEventListener('click', action);
    return node;
  }

  // 名称是打开一项的按钮。录音的名称本来就是链接。
  function opener(item) {
    var name = item.querySelector('h4'), key = name.querySelector('a, button');
    if (key) return key;
    key = document.createElement('button');
    key.type = 'button';
    key.append.apply(key, name.childNodes);
    name.append(key);
    return key;
  }

  function plainClick(event) {
    return !(event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || String(getSelection()));
  }

  /* 进度各页的浮层：点一张卡片，在屏幕中间看大图与全文。全文平时留在卡片里，打开时移进浮层。 */
  function mountViewer(root, searchable, life) {
    var panels = new Map(), chosen = null, film = null, dialog = document.createElement('dialog'), at = document.createElement('span');
    root.querySelectorAll('[data-pair] > .pg-item').forEach(function (item) {
      var panel = item.querySelector('.pg-more');
      if (panel) panels.set(item, panel);
    });
    if (!panels.size) return null;

    function visible() {
      return Array.from(root.querySelectorAll('[data-pair] > .pg-item:not([hidden])')).filter(function (item) {
        return panels.has(item) && !item.closest('[data-sd-skip]');
      });
    }
    function close(item) {
      var panel = panels.get(item);
      if (film) film.remove();
      film = null;
      item.removeAttribute('data-open');
      panel.setAttribute('hidden', searchable ? 'until-found' : '');
      item.append(panel);
    }
    function pick(item) {
      if (item === chosen) return;
      if (chosen) close(chosen);
      chosen = item;
      if (!item) return;
      var rows = visible(), i = rows.indexOf(item), panel = panels.get(item);
      item.setAttribute('data-open', '');
      panel.removeAttribute('hidden');
      at.textContent = i + 1 + ' / ' + rows.length;
      back.disabled = i <= 0;
      next.disabled = i === rows.length - 1;
      dialog.setAttribute('aria-label', item.querySelector('h4').textContent);
      if (item.dataset.quality) dialog.dataset.quality = item.dataset.quality;
      dialog.dataset.kind = item.parentNode.dataset.kind;
      dialog.prepend(panel);
      panel.scrollTop = panel.querySelector('.pg-words').scrollTop = 0;
      if (panel.querySelector('.pg-film')) film = mountFilm(panel);
      if (dialog.open) return;
      dialog.showModal();
      dialog.focus({preventScroll: true});
    }
    function choose(item) {
      pick(item);
      opener(item).focus({preventScroll: true});
      history.replaceState(history.state, '', '#' + item.querySelector('.pg-main').id);
    }
    function go(step) {
      var rows = visible(), item = rows[rows.indexOf(chosen) + step];
      if (item) choose(item);
    }

    var back = iconButton('pg-back', '上一项', function () { go(-1); }), next = iconButton('pg-next', '下一项', function () { go(1); });
    dialog.className = 'pg-dialog';
    dialog.tabIndex = -1;
    at.className = 'pg-at';
    dialog.append(back, next, at, iconButton('pg-close', '关闭', function () { dialog.close(); }));
    root.append(dialog);
    life.cleanup(function () {
      pick(null);
      dialog.remove();
      panels.forEach(function (panel) { panel.removeAttribute('hidden'); });
    });
    panels.forEach(function (panel, item) {
      opener(item);
      panel.setAttribute('hidden', searchable ? 'until-found' : '');
      life.on(panel, 'beforematch', function () { pick(item); });
    });
    life.on(root, 'click', function (event) {
      var main = event.target.closest('[data-pair] .pg-main');
      if (event.target.closest('.pg-from a')) return;  // 地点链接到地图
      if (!main || !panels.has(main.parentNode) || !plainClick(event)) return;
      event.preventDefault();
      choose(main.parentNode);
    });
    // 关闭后回到原来的卡片。
    life.on(dialog, 'close', function () {
      var item = chosen;
      if (!item) return;
      pick(null);
      opener(item).focus({preventScroll: true});
    });
    life.on(dialog, 'click', function (event) { if (event.target === dialog) dialog.close(); });
    life.on(dialog, 'keydown', function (event) {
      var step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (film && film.key(event)) { event.preventDefault(); return; }
      if (!step || event.target.matches('input')) return;
      event.preventDefault();
      go(step);
    });
    // 全屏时的 Esc 只退出全屏。
    life.on(dialog, 'cancel', function (event) { if (document.fullscreenElement) event.preventDefault(); });
    return function (target) {
      var item = target.closest('.pg-item');
      if (panels.has(item)) pick(item);
    };
  }

  /* 视频播放器：在浮层里播放寻获的视频，字幕取自下方的原生字幕全文。 */
  var mountFilm = (function () {
    // 音量与是否显示字幕，换一段视频时保持不变。
    var volume = 1, muted = false, captioned = true;
    var ICONS = {
      play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
      sound: 'M3 9h4l5-4v14l-5-4H3zM14.5 8.5q3 3.5 0 7l1.1 1q4-4.5 0-9zM17.2 5.6q5.3 6.4 0 12.8l1.1 1q6.2-7.4 0-14.8z',
      silent: 'M3 9h4l5-4v14l-5-4H3zM15 9.4 16.4 8l2.4 2.5L21.2 8l1.4 1.4-2.4 2.5 2.4 2.5-1.4 1.4-2.4-2.5-2.4 2.5-1.4-1.4 2.4-2.5z',
      expand: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
      shrink: 'M8 4h2v6H4V8h4zM14 4h2v4h4v2h-6zM4 14h6v6H8v-4H4zM14 14h6v2h-4v4h-2z'
    };

    function make(parent, tag, name, attrs) {
      var node = document.createElement(tag);
      if (name) node.className = name;
      Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
      if (parent) parent.append(node);
      return node;
    }
    function draw(node, name) {
      if (node.dataset.icon === name) return;
      node.dataset.icon = name;
      node.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>';
    }
    function format(seconds) {
      var m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }

    // 在 panel 的 .pg-film 里建立播放器。返回 key 处理浮层里的按键，remove 用于拆除。文件不存在时保留原来的图片。
    return function (panel) {
      var box = panel.querySelector('.pg-film'), link = box.querySelector('.pg-film-file a[href]:not(.new)');
      if (!link) return null;
      var length = Number(box.dataset.duration), lines = [], jumps = [], state = '', shown = null, frame = 0, rest = 0, begun = false, dead = false, pending = null;
      var stop = new AbortController();
      function on(node, types, action) {
        types.split(' ').forEach(function (type) { node.addEventListener(type, action, {signal: stop.signal}); });
      }

      var video = make(null, 'video', '', {playsinline: '', preload: 'metadata', src: link.href});
      box.prepend(video);
      var caption = make(box, 'div', 'pg-film-caption', {'aria-hidden': 'true'});
      var big = make(box, 'button', 'pg-film-start', {type: 'button', 'aria-label': '播放视频'});
      var note = make(box, 'p', 'pg-film-note', {role: 'status'});
      var bar = make(box, 'div', 'pg-film-bar', {role: 'group', 'aria-label': '视频控制'});
      var seek = make(bar, 'input', 'pg-film-seek', {type: 'range', min: 0, max: length, step: .01, value: 0, 'aria-label': '播放进度'});
      var play = make(bar, 'button', 'pg-film-play', {type: 'button'});
      var time = make(bar, 'span', 'pg-film-time'), now = make(time, 'b'), all = make(time, 'span');
      var mute = make(bar, 'button', 'pg-film-mute', {type: 'button', 'aria-label': '静音'});
      var loud = make(bar, 'input', 'pg-film-volume', {type: 'range', min: 0, max: 100, step: 5, 'aria-label': '音量'});
      var subtitles = make(bar, 'button', 'pg-film-subtitles', {type: 'button'});
      var full = make(bar, 'button', 'pg-film-full', {type: 'button'});
      subtitles.textContent = '字幕';
      draw(big, 'play');
      video.volume = volume;
      video.muted = muted;

      // 字幕全文里的每一句都能点，跳到对应的时刻。
      panel.querySelectorAll('.pg-line').forEach(function (row) {
        var line = {row: row, at: Number(row.dataset.at), until: Number(row.dataset.until), parts: Array.from(row.querySelectorAll('p'))};
        var jump = make(null, 'button', 'pg-jump', {type: 'button', 'aria-label': '跳转到 ' + format(line.at)});
        jump.textContent = format(line.at);
        row.prepend(jump);
        jumps.push(jump);
        lines.push(line);
      });
      subtitles.hidden = !lines.length;

      function duration() { return video.duration > 0 && isFinite(video.duration) ? video.duration : length; }
      function at() { return pending === null ? video.currentTime : pending; }
      function say(line) {
        if (line === shown) return;
        if (shown) shown.row.classList.remove('is-current');
        shown = line;
        caption.replaceChildren();
        if (!line) return;
        line.row.classList.add('is-current');
        if (line.row.dataset.who) make(caption, 'p', 'pg-who').textContent = line.row.dataset.who;
        line.parts.forEach(function (part) { caption.append(part.cloneNode(true)); });
      }
      function update() {
        if (dead) return;
        var moment = at(), total = duration(), next = video.error ? 'error' : video.ended ? 'ended' :
          !video.paused ? video.readyState < 3 ? 'loading' : 'playing' : begun ? 'paused' : 'idle';
        if (next !== state) {
          state = next;
          box.dataset.state = state;
          var active = state === 'playing' || state === 'loading', label = active ? '暂停' : state === 'ended' ? '重新播放' : state === 'error' ? '重试' : '播放';
          draw(play, active ? 'pause' : 'play');
          play.setAttribute('aria-label', label);
          big.setAttribute('aria-label', label + '视频');
          note.textContent = state === 'error' ? '视频载入失败，可以重试。' : '';
          wake();
        }
        seek.max = total;
        if (Math.abs(seek.value - moment) > .005) seek.value = moment;
        seek.style.setProperty('--p', (total ? Math.min(moment / total, 1) * 100 : 0).toFixed(2) + '%');
        if (now.textContent !== format(moment)) {
          now.textContent = format(moment);
          seek.setAttribute('aria-valuetext', format(moment) + '，共 ' + format(total));
        }
        all.textContent = format(total);
        say(state !== 'idle' && state !== 'ended' && lines.find(function (line) { return moment + .001 >= line.at && moment < line.until; }) || null);
        cancelAnimationFrame(frame);
        if (state === 'playing') frame = requestAnimationFrame(update);
      }
      function level() {
        volume = video.volume;
        muted = video.muted;
        var quiet = muted || !volume;
        draw(mute, quiet ? 'silent' : 'sound');
        mute.setAttribute('aria-pressed', String(quiet));
        loud.value = quiet ? 0 : volume * 100;
        loud.style.setProperty('--p', loud.value + '%');
      }
      function show(shownCaptions) {
        captioned = shownCaptions;
        box.toggleAttribute('data-captions', captioned);
        subtitles.setAttribute('aria-pressed', String(captioned));
      }
      // 播放中指针停住两秒半后收起控制条，移动指针或按键时再出现。
      function wake() {
        box.removeAttribute('data-rest');
        clearTimeout(rest);
        if (state === 'playing') rest = setTimeout(function () {
          if (!bar.matches(':hover') && !bar.querySelector(':focus-visible')) box.setAttribute('data-rest', '');
        }, 2500);
      }
      function toggle() {
        if (!video.paused && !video.error) { video.pause(); return; }
        begun = true;
        if (video.error) { pending = at(); video.load(); }
        var started = video.play();
        if (started) started.catch(function (error) {
          if (dead || error.name === 'AbortError') return;
          if (error.name === 'NotAllowedError') note.textContent = '浏览器没有允许播放，请再点一次。';
          update();
        });
      }
      // 元数据到达之前只记下位置。
      function go(moment) {
        moment = Math.max(0, Math.min(moment, duration()));
        begun = true;
        if (video.readyState) video.currentTime = moment;
        else pending = moment;
        update();
      }
      function isFull() { return document.fullscreenElement === box; }
      function toggleFull() {
        if (isFull()) document.exitFullscreen();
        else if (box.requestFullscreen) box.requestFullscreen().catch(function () {});
        else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();  // iPhone 只能让视频自己全屏
      }

      on(video, 'loadedmetadata', function () {
        if (pending !== null) video.currentTime = pending;
        pending = null;
        update();
      });
      on(video, 'play pause playing waiting canplay seeking seeked ended timeupdate durationchange error', update);
      on(video, 'volumechange', level);
      on(big, 'click', function () { toggle(); play.focus({preventScroll: true}); });
      on(play, 'click', toggle);
      on(box, 'click', function (event) {
        if (event.target !== video) return;
        if (event.pointerType === 'touch' && box.hasAttribute('data-rest')) wake();
        else toggle();
      });
      on(video, 'dblclick', toggleFull);
      on(box, 'pointermove pointerdown keydown focusin', wake);
      on(seek, 'input', function () { go(Number(seek.value)); });
      on(mute, 'click', function () {
        if (video.muted || !video.volume) {
          if (!video.volume) video.volume = .5;
          video.muted = false;
        } else video.muted = true;
      });
      on(loud, 'input', function () {
        video.volume = loud.value / 100;
        video.muted = false;
        if (Math.abs(video.volume * 100 - loud.value) > 1) loud.hidden = true;  // iOS 只允许用系统音量
      });
      on(subtitles, 'click', function () { show(!captioned); });
      on(full, 'click', toggleFull);
      on(document, 'fullscreenchange', function () {
        draw(full, isFull() ? 'shrink' : 'expand');
        full.setAttribute('aria-label', isFull() ? '退出全屏' : '全屏');
        if (!panel.contains(document.activeElement)) full.focus({preventScroll: true});  // Firefox 进入全屏时会丢掉浮层上的焦点，按键随之失效
        wake();
      });
      on(panel, 'click', function (event) {
        var row = event.target.closest('.pg-line'), line = row && lines.find(function (item) { return item.row === row; });
        if (!line || String(getSelection())) return;
        go(line.at);
        if (video.paused) toggle();
      });
      draw(full, 'expand');
      full.setAttribute('aria-label', '全屏');
      show(captioned);
      level();
      update();

      // 左右键在播放开始前翻到上一项、下一项，开始后快退、快进五秒。
      function key(event) {
        var step = {ArrowLeft: -5, ArrowRight: 5}[event.key], name = event.key.toLowerCase();
        if (step && event.target !== loud && (begun || event.target === seek)) go(at() + step);
        else if (name === ' ' && !event.target.matches('button, a')) toggle();
        else if (name === 'f') toggleFull();
        else if (name === 'm') mute.click();
        else return false;
        wake();
        return true;
      }

      return {key: key, remove: function () {
        dead = true;
        stop.abort();
        clearTimeout(rest);
        cancelAnimationFrame(frame);
        if (isFull()) document.exitFullscreen();
        video.pause();
        video.removeAttribute('src');
        video.load();
        if (shown) shown.row.classList.remove('is-current');
        [video, caption, big, note, bar].concat(jumps).forEach(function (node) { node.remove(); });
        ['data-state', 'data-rest', 'data-captions'].forEach(function (name) { box.removeAttribute(name); });
      }};
    };
  })();

  // 窄屏的展台可以横向滑动，展开的一条移到中间。各条的宽度正在过渡，位置按最终宽度计算。
  function mountStage(root, life) {
    var rail = root.querySelector('.pg-stage .sd-rail'), calm = matchMedia('(prefers-reduced-motion: reduce)');
    if (!rail) return;
    life.on(root, 'td2-section', function (event) {
      var panels = Array.from(rail.children), style = getComputedStyle(rail);
      var at = panels.findIndex(function (panel) { return decodeURIComponent(panel.querySelector('a[href]').hash.slice(1)) === event.detail.section.id; });
      var step = parseFloat(getComputedStyle(panels[0]).minWidth) + parseFloat(style.columnGap);
      var wide = parseFloat(style.getPropertyValue('--open')) * parseFloat(getComputedStyle(document.documentElement).fontSize);
      if (at >= 0 && rail.scrollWidth > rail.clientWidth) rail.scrollTo({left: at * step - (rail.clientWidth - wide) / 2, behavior: calm.matches ? 'auto' : 'smooth'});
    });
  }

  // 点选分类后的淡入，与装备页切换部位相同。
  function mountSwitch(root, life) {
    var stage = root.querySelector('.pg-stage'), calm = matchMedia('(prefers-reduced-motion: reduce)'), from = 0;
    life.on(root, 'click', function () { from = scrollY; }, true);
    life.on(root, 'click', function (event) {
      var link = event.target.closest('.sd-rail a[href]'), section = link && event.defaultPrevented && reader.sectionTarget(link.hash);
      if (!section) return;
      // 展台留在视野里，只滚动到清单露出足够多为止。屏幕太矮时直接滚动到清单。
      if (stage && stage.offsetHeight < innerHeight * .6) {
        var top = from + Math.max(0, section.getBoundingClientRect().top - innerHeight * .6);
        requestAnimationFrame(function () { if (!life.signal.aborted) scrollTo(0, top); });
      }
      if (calm.matches) return;
      Array.from(section.children).forEach(function (node, i) {
        node.animate([{opacity: .4}, {opacity: 1}], {duration: 115, delay: i * 6, easing: 'ease-out'});
      });
    });
  }

  // 窗口底部的录音播放条。打开时页面末尾补出同样的高度，最后一张卡片与页脚都能滚到它的上方。
  function mountDock(root, life) {
    var items = Array.from(root.querySelectorAll('.pg-item[data-spoken]')), dock = document.createElement('div'), current = null, watch = null, wide = false;
    if (!items.length) return;
    /* 录音与字幕按小节分页存放。播放时取来那一页的对应一段。 */
    var pages = new Map();
    function page(url) {
      if (!pages.has(url)) {
        pages.set(url, fetch(url, {signal: life.signal}).then(function (response) {
          if (!response.ok) throw new Error(response.status);
          return response.text();
        }).then(function (html) { return new DOMParser().parseFromString(html, 'text/html'); }));
        pages.get(url).catch(function () { pages.delete(url); });
      }
      return pages.get(url);
    }

    // 名称链接同时提供小节页和录音锚点。首条、小节页和已载入的条目都可直接播放。
    function loadRecording(item) {
      var link = item.querySelector('h4 > a');
      if (!link || item.querySelector(':scope > .td2-radio') || item.hasAttribute('data-busy')) return Promise.resolve();
      var id = link.hash.slice(1), url = link.href.split('#')[0];
      item.setAttribute('data-busy', '');
      return page(url + (url.includes('?') ? '&' : '?') + 'action=render').then(function (source) {
        if (life.signal.aborted) return;
        var radio = source.getElementById(id);
        if (!radio) throw new Error(id);
        item.appendChild(document.importNode(radio, true));
      }).catch(function () {
        if (life.signal.aborted) return;
        var note = document.createElement('p'), other = document.createElement('a');
        note.className = 'pg-failed';
        other.href = link.href;
        other.textContent = '在单独页面打开';
        note.append('录音没有载入。', other);
        item.appendChild(note);
      }).then(function () { item.removeAttribute('data-busy'); });
    }

    function follow(radio, play) {
      var key, caption, script = radio.querySelector('.sd-script');
      function sync() {
        // 灰机可能在播放条打开后才挂载或替换 audio。每套新控件只同步一次。
        if (!key || !radio.contains(key)) {
          key = radio.querySelector('.sd-play');
          // 原生播放按钮等待音源时还没有 is-ready，全文也应沿用播放条的开关。
          if (script) script.hidden = !key && !wide;
          if (!key) return;
          caption = radio.querySelector('.sd-caption');
          if (caption) watch.observe(caption, {childList: true, subtree: true});
          var toggle = radio.querySelector('.sd-toggle');
          if (toggle && radio.hasAttribute('data-script') !== wide) toggle.click();
          if (play && radio.querySelector('audio').paused) key.click();
          play = false;
        }
        if (current && current.dataset.state !== radio.dataset.state) current.dataset.state = radio.dataset.state || '';
        // 当前一句和用于量高的副本随宽度折行，全文保留原生断行。
        if (caption) caption.querySelectorAll('br').forEach(function (br) { br.replaceWith(' '); });
      }
      watch = new MutationObserver(sync);
      watch.observe(radio, {attributes: true, attributeFilter: ['class', 'data-state']});
      sync();
    }
    function release() {
      if (!current) return;
      if (watch) watch.disconnect();
      var radio = dock.querySelector('.td2-radio'), note = dock.querySelector('.pg-failed'), script = dock.querySelector('.sd-script');
      if (script) script.hidden = false;
      if (radio) {
        radio.querySelectorAll('audio').forEach(function (audio) { audio.pause(); });
        current.append(radio);
      }
      if (note) note.remove();
      current.removeAttribute('data-open');
      current.removeAttribute('data-state');
      current = null;
      dock.hidden = true;
    }
    function start(item, play) {
      if (current === item) {
        if (play && dock.querySelector('.sd-play')) dock.querySelector('.sd-play').click();
        return;
      }
      release();
      current = item;
      item.setAttribute('data-open', '');
      // 名称链接指向录音所在的页面，载入失败时仍可从那里打开。
      Promise.all([loadRecording(item), reader.commsReady().catch(function () { return null; })]).then(function (result) {
        var radio = item.querySelector(':scope > .td2-radio, :scope > .pg-failed');
        if (life.signal.aborted || current !== item || !radio) return;
        radio.removeAttribute('data-reading');
        dock.prepend(radio);
        dock.hidden = false;
        if (result[1]) result[1](root);
        if (result[1] && radio.querySelector('.sd-player')) follow(radio, play);
      });
    }
    dock.className = 'pg-dock';
    dock.hidden = true;
    dock.append(iconButton('pg-close', '关闭播放条', release));
    life.on(dock, 'click', function (event) {
      var toggle = event.target.closest('.sd-toggle');
      if (toggle) wide = toggle.getAttribute('aria-expanded') === 'true';
    });
    root.append(dock);
    var padding = document.body.style.paddingBottom, scrollPadding = document.documentElement.style.scrollPaddingBottom;
    life.cleanup(function () {
      release();
      dock.remove();
      pages.clear();
      document.body.style.paddingBottom = padding;
      document.documentElement.style.scrollPaddingBottom = scrollPadding;
    });
    life.size(function () {
      var high = dock.offsetHeight, end = dock.getBoundingClientRect().bottom;
      // 较旧的浏览器把容器查询的外层当作定位基准，它会落在正文末尾，这时改用吸底。
      if (high && Math.abs(end - innerHeight) > 1 && Math.abs(end - root.parentNode.getBoundingClientRect().bottom) < 1) dock.setAttribute('data-flow', '');
      high = high && !dock.hasAttribute('data-flow') ? high + 'px' : '';
      document.body.style.paddingBottom = high || padding;
      document.documentElement.style.scrollPaddingBottom = high || scrollPadding;
    }).observe(dock);
    items.forEach(opener);
    life.on(root, 'click', function (event) {
      var main = event.target.closest('.pg-item[data-spoken] > .pg-main');
      if (event.target.closest('.pg-from a')) return;
      if (!main || !plainClick(event)) return;
      event.preventDefault();
      history.replaceState(history.state, '', '#' + main.id);
      start(main.parentNode, true);
    });
    // 指向一条录音的链接只打开播放条，不自动播放。
    function point() {
      var target = reader.sectionTarget(location.hash), item = target && root.contains(target) && target.closest('.pg-item[data-spoken]');
      if (item) start(item, false);
    }
    life.on(window, 'hashchange', point);
    point();
  }

  /* 排序在每个分类内进行，依据与名称同游戏。“功绩顺序”是游戏的默认顺序，也是页面输出的顺序。不再开放的始终排在最后。 */
  function mountSort(lists, controls, life) {
    var bar = document.createElement('div'), collator = new Intl.Collator('zh-Hans-CN-u-co-pinyin', {numeric: true});
    var orders = Array.from(lists, function (list) { return Array.from(list.children); });
    function first(mark) { return function (a, b) { return b.hasAttribute(mark) - a.hasAttribute(mark); }; }
    var retired = function (a, b) { return a.hasAttribute('data-retired') - b.hasAttribute('data-retired'); };
    var buttons = [
      ['功绩顺序', function () { return 0; }],
      ['依字母排序', function (a, b) { return collator.compare(a.querySelector('h4').textContent, b.querySelector('h4').textContent); }],
      ['任务', first('data-mission')],
      ['开放世界', first('data-world')]
    ].map(function (order, index) {
      return control(bar, order[0], function () {
        lists.forEach(function (list, i) {
          list.append.apply(list, orders[i].slice().sort(function (a, b) { return retired(a, b) || order[1](a, b); }));
        });
        buttons.forEach(function (button, i) { press(button, i === index); });
      });
    });
    var label = document.createElement('span');
    label.textContent = '排序依据：';
    bar.prepend(label);
    bar.className = 'pg-sort';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', '排序依据');
    buttons.forEach(function (button, i) { press(button, !i); });
    controls.insertBefore(bar, controls.querySelector('.td2-query-status'));
    life.cleanup(function () {
      lists.forEach(function (list, i) { list.append.apply(list, orders[i]); });
      bar.remove();
    });
    return bar;
  }

  function mount(root, life) {
    var nav = root.querySelector('.sd-picker .sd-rail');
    var anchors = nav ? Array.from(nav.querySelectorAll('a[href]')) : [];
    var sections = nav ? anchors.map(function (a) { return reader.sectionTarget(a.hash); }) : Array.from(root.querySelectorAll('.sd-section'));
    if (!sections.length || sections.some(function (node) { return !node || !root.contains(node); })) return;
    var requested = null, searchable = 'onbeforematch' in document.documentElement;
    var finding = false, show = null, sort = null;

    function choose() {
      var selected = requested || sections[0];
      sections.forEach(function (panel, index) {
        var visible = finding ? !!panel.querySelector('[data-query-row]:not([hidden])') : panel === selected;
        if (!visible && !panel.hasAttribute('data-sd-skip')) {
          panel.querySelectorAll('audio').forEach(function (audio) { audio.pause(); });
        }
        panel.toggleAttribute('data-sd-skip', !visible);
        if (searchable && !visible) panel.setAttribute('hidden', 'until-found');
        else panel.removeAttribute('hidden');
        panel.toggleAttribute('data-sd-only', !finding && visible);
        if (!nav) return;
        anchors[index].parentNode.toggleAttribute('data-empty', finding && !visible);
        if (visible && !finding) anchors[index].setAttribute('aria-current', 'true');
        else anchors[index].removeAttribute('aria-current');
      });
      root.toggleAttribute('data-sd-find', finding);
      // 排序写在所排的列表的标题行里。
      if (sort) {
        var list = sections.find(function (panel) { return !panel.hasAttribute('data-sd-skip') && panel.querySelector('[data-sortable]'); });
        sort.hidden = !list;
        if (list) list.querySelector('.pg-head').appendChild(sort);
      }
      root.dispatchEvent(new CustomEvent('td2-section', {detail: {section: selected, finding: finding}}));
    }

    // 页内查找命中收起的一项时，浏览器先发出 beforematch，这里随即切换到那一项。
    if (searchable) {
      life.on(root, 'beforematch', function (event) {
        var section = event.target.closest('.sd-section');
        if (section) root._td2ProgressReveal(section);
      });
    }

    // 用鼠标点选之后焦点跟到所选的一项，这时不画键盘焦点框。
    life.on(root, 'pointerdown', function () { root.setAttribute('data-pointer', ''); });
    life.on(document, 'keydown', function () { root.removeAttribute('data-pointer'); }, true);
    root.setAttribute('data-sd-ready', '');
    // 简介放不下时，悬停在卡片上看全文。
    life.on(root, 'pointerover', function (event) {
      var card = event.target.closest('.pg-main'), brief = card && card.querySelector('.pg-brief');
      if (brief) card.title = brief.scrollHeight > brief.clientHeight + 2 ? brief.textContent : '';
    });
    reader.topicSearch(root, life, function (bar, search) {
      // 收藏品子页标题可能很长，完整范围保留在查询框的读屏标签中。
      var scope = root.hasAttribute('data-set') ? '收藏品名称' : root.dataset.queryPlaceholder.replace(/^搜索/, '');
      search.placeholder = scope + ' · 拼音或首字母';
    });
    show = mountViewer(root, searchable, life);
    mountDock(root, life);
    reader.mountPicker(root, life);
    mountStage(root, life);
    mountSwitch(root, life);
    // Reader 的查询内核负责匹配，并在每次更新后改写计数。搜索时各分类的命中项一起列出，清空后回到原来的分类。
    function connect() {
      var controls = root.querySelector('.td2-query-controls'), lists = root.querySelectorAll('[data-sortable]');
      if (!controls) return false;
      life.changes(function () {
        finding = !controls.querySelector('.td2-query-reset').hidden;
        choose();
      }).observe(controls.querySelector('.td2-query-status'), {childList: true});
      if (lists.length) {
        sort = mountSort(lists, controls, life);
        choose();
      }
      return true;
    }
    if (root.matches('.td2-query') && !connect()) {
      life.changes(function (_, observer) { if (connect()) observer.disconnect(); }).observe(root, {childList: true});
    }

    // 锚点可以是选中项、其中的条目，也可以是包含多个选中项的分组。
    root._td2ProgressReveal = function (target) {
      var section = target && (target.closest('.sd-section') || target.querySelector('.sd-section'));
      if (target && sections.indexOf(section) < 0) return false;
      var hidden = target && target.closest('[data-sd-skip]');
      requested = section;
      choose();
      if (target && show) show(target);
      return !!hidden;
    };

    if (nav) life.on(nav, 'click', function (event) {
      var link = event.target.closest('a[href]');
      if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, '', link.hash);
      root._td2ProgressReveal(reader.sectionTarget(link.hash));
      // 窄屏时列表在内容上方，切换后把内容带进视野。
      if (finding ? !requested.hasAttribute('data-sd-skip') : requested.getBoundingClientRect().top > innerHeight * .6) reader.scrollSectionTarget(requested);
    });
    life.cleanup(function () {
      delete root._td2ProgressReveal;
      root.removeAttribute('data-sd-ready');
      root.removeAttribute('data-sd-find');
      sections.forEach(function (panel) {
        panel.removeAttribute('data-sd-skip');
        panel.removeAttribute('data-sd-only');
        panel.removeAttribute('hidden');
      });
    });
    choose();
    var initial = reader.sectionTarget(location.hash);
    if (initial && root.contains(initial)) {
      root._td2ProgressReveal(initial);
      reader.scrollSectionTarget(initial);
    }
  }
  reader.initProgress = reader.mountTopic('[data-progress]', mount);
})();
