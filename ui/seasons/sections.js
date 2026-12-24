/* Standalone anchors work before the optional Reader enhancement is loaded. */
(function () {
  'use strict';
  var reader = document._td2BrandSetsRuntime;
  if (!reader || reader.initSeasonDetails) return;

  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function control(bar, text, action) {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', action);
    bar.appendChild(button);
    return button;
  }

  function press(button, on) { button.setAttribute('aria-pressed', String(on)); }

  /* 多重奖励：格子只画第一项，点开后每项奖励各成一格，从原位并排铺开，不推动其他格子。
     再点一次、点别处或按 Esc 收起。 */
  function mountRewards(root, signal) {
    var opened = null;
    function close(back) {
      if (!opened) return;
      opened.tile.removeAttribute('data-open');
      opened.tile.parentNode.removeAttribute('data-spread');
      opened.button.setAttribute('aria-expanded', 'false');
      if (back) opened.button.focus();
      opened = null;
    }
    function place(entry) {
      var grid = entry.tile.parentNode, layout = getComputedStyle(grid), columns = layout.gridTemplateColumns.split(' ').length;
      var span = Math.min(entry.count, columns), column = Array.prototype.indexOf.call(grid.children, entry.tile) % columns;
      entry.panel.style.setProperty('--span', span);
      entry.panel.style.setProperty('--shift', Math.max(0, column + span - columns));
      grid.setAttribute('data-spread', '');
      entry.panel.style.setProperty('--gap', layout.columnGap);
    }
    root.querySelectorAll('.sd-level > .sd-all').forEach(function (panel) {
      var tile = panel.parentNode, chip = tile.querySelector('.sd-plus'), button = document.createElement('button');
      var entry = {tile: tile, panel: panel, button: button, count: panel.children.length};
      button.type = 'button';
      button.className = 'sd-plus';
      button.textContent = chip.textContent;
      button.setAttribute('aria-label', '展开全部 ' + entry.count + ' 项奖励');
      button.setAttribute('aria-expanded', 'false');
      chip.replaceWith(button);
      panel.tabIndex = -1;
      panel.setAttribute('role', 'group');
      panel.setAttribute('aria-label', '全部 ' + entry.count + ' 项奖励');
      tile.addEventListener('click', function (event) {
        if (event.target.closest('a') || String(getSelection())) return;
        var same = opened && opened.tile === tile;
        close(same && !event.detail);
        if (same) return;
        place(entry);
        opened = entry;
        tile.setAttribute('data-open', '');
        button.setAttribute('aria-expanded', 'true');
        if (!event.detail) panel.focus({preventScroll: true});
      }, {signal: signal});
    });
    document.addEventListener('click', function (event) { if (opened && !opened.tile.contains(event.target)) close(); }, {signal: signal});
    document.addEventListener('keydown', function (event) { if (opened && event.key === 'Escape') close(true); }, {signal: signal});
    window.addEventListener('resize', function () { if (opened) place(opened); }, {signal: signal});
    signal.addEventListener('abort', function () { close(false); });
    return close;
  }

  function tools(parent, label) {
    var bar = document.createElement('div');
    bar.className = 'sd-tools';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', label);
    parent.prepend(bar);
    return bar;
  }

  var searchable = 'onbeforematch' in document.documentElement;
  function showPanel(panel, visible) {
    panel.toggleAttribute('data-sd-skip', !visible);
    if (searchable && !visible) panel.setAttribute('hidden', 'until-found');
    else panel.removeAttribute('hidden');
  }

  function mountPass(root, book, closeRewards, signal) {
    var rail = book.querySelector('.sd-tiers'), pages = book.querySelector('.sd-pages');
    var ticks = Array.from(rail.querySelectorAll('a[href]'));
    var grids = Array.from(pages.children);
    if (!grids.length || ticks.length !== grids.length ||
        ticks.some(function (tick, i) { return reader.sectionTarget(tick.hash) !== grids[i]; })) return;

    var current = -1, highlighted, bar = document.createElement('div'), counter = document.createElement('span');
    bar.className = 'sd-pager';
    counter.setAttribute('aria-live', 'polite');
    counter.setAttribute('aria-atomic', 'true');
    var previous = control(bar, '‹', function () { turn(current - 1); });
    previous.setAttribute('aria-label', '上一页');
    bar.appendChild(counter);
    var next = control(bar, '›', function () { turn(current + 1); });
    next.setAttribute('aria-label', '下一页');
    book.prepend(bar);
    pages.tabIndex = 0;
    pages.setAttribute('role', 'group');
    pages.setAttribute('aria-label', '季票奖励，上下方向键翻页');
    ticks.forEach(function (tick) { tick.title = tick.textContent + ' 级'; });

    var reduced = matchMedia('(prefers-reduced-motion: reduce)'), print = matchMedia('print');
    var animations = [];
    function cancelTurn() {
      animations.forEach(function (animation) { animation.cancel(); });
      animations = [];
    }
    function animateTurn(forward) {
      if (reduced.matches || print.matches || !pages.animate) return;
      // 沿用 Reader 导航的 120ms 淡入和 6ms 交错，回翻时同时反转位移与显现顺序。
      var cards = Array.from(grids[current].children);
      if (!forward) cards.reverse();
      var from = {opacity: .4, transform: forward ? 'translateY(10px)' : 'translateY(-10px)'};
      animations = cards.map(function (card, i) {
        return card.animate([from, {opacity: 1, transform: 'none'}], {
          duration: 120, delay: i * 6, easing: 'ease-out', fill: 'backwards'
        });
      });
    }
    reduced.addEventListener('change', cancelTurn, {signal: signal});
    print.addEventListener('change', cancelTurn, {signal: signal});
    window.addEventListener('beforeprint', cancelTurn, {signal: signal});
    // 多重奖励会跨格展开，先解除进场位移创建的层叠上下文。
    pages.addEventListener('click', cancelTurn, {capture: true, signal: signal});
    signal.addEventListener('abort', cancelTurn);

    function show(index, target) {
      cancelTurn();
      // pushState 不会清除上一次原生 :target，翻回同组时只标记当前地址对应的等级。
      if (highlighted) highlighted.removeAttribute('data-highlight');
      highlighted = target && target.closest('.sd-level');
      if (highlighted) highlighted.setAttribute('data-highlight', '');
      if (current === index) return false;
      if (closeRewards) closeRewards(false);
      var moveFocus = current >= 0 && grids[current].contains(document.activeElement);
      current = index;
      grids.forEach(function (grid, i) {
        showPanel(grid, index === i);
        if (index === i) ticks[i].setAttribute('aria-current', 'page');
        else ticks[i].removeAttribute('aria-current');
      });
      previous.disabled = index === 0;
      next.disabled = index === grids.length - 1;
      setText(counter, '页 ' + String(index + 1).padStart(2, '0') + '/' + grids.length);
      if (moveFocus) pages.focus({preventScroll: true});
      return true;
    }
    function turn(index, source) {
      if (index < 0 || index >= grids.length) return;
      var forward = index > current;
      if (show(index) && source !== 'find') animateTurn(forward);
      if (location.hash === ticks[index].hash) return;
      if (source === 'wheel' || source === 'find') history.replaceState(null, '', ticks[index].hash);
      else history.pushState(null, '', ticks[index].hash);
    }
    root._td2SeasonReveal = function (target) {
      var index = target ? grids.indexOf(target.closest('.sd-page')) : 0;
      return index >= 0 && show(index, target);
    };
    rail.addEventListener('click', function (event) {
      var tick = event.target.closest('a[href]');
      if (!tick || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey) return;
      event.preventDefault();
      turn(ticks.indexOf(tick));
    }, {signal: signal});
    if (searchable) pages.addEventListener('beforematch', function (event) {
      var panel = event.target.closest('.sd-page'), target = reader.sectionTarget(location.hash);
      if (panel && target && panel.contains(target)) show(grids.indexOf(panel), target);
      else turn(grids.indexOf(panel), 'find');
    }, {signal: signal});

    function directionAllowed(event, step) {
      return step && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
        current + step >= 0 && current + step < grids.length;
    }
    document.addEventListener('keydown', function (event) {
      var step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (!directionAllowed(event, step)) return;
      if (!book.contains(event.target)) {
        if (event.target !== document.body) return;
        var box = pages.getBoundingClientRect();
        if (box.top < 64 || box.bottom > innerHeight) return;
      }
      event.preventDefault();
      turn(current + step);
      if (rail.contains(event.target)) ticks[current].focus({preventScroll: true});
    }, {signal: signal});
    // 只在奖励格上消费垂直滚动。首尾、触控板横移、缩放和普通页面滚动交给浏览器。
    var last = -Infinity, direction = 0, delta = 0, turned = false;
    pages.addEventListener('wheel', function (event) {
      var step = Math.sign(event.deltaY);
      if (!directionAllowed(event, step) || !event.cancelable || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      var box = pages.getBoundingClientRect();
      if (box.height > innerHeight - 80 || box.bottom < 80 + box.height / 2 || box.top > innerHeight - box.height / 2) return;
      event.preventDefault();
      if (event.timeStamp - last > 160 || direction !== step) { delta = 0; turned = false; }
      direction = step;
      last = event.timeStamp;
      if (turned) return;
      delta += event.deltaMode ? 40 : Math.abs(event.deltaY);
      if (delta < 40) return;
      turned = true;
      turn(current + step, 'wheel');
    }, {passive: false, signal: signal});
    book.setAttribute('data-sd-paged', '');
    var initial = reader.sectionTarget(location.hash);
    if (initial && root._td2SeasonReveal(initial)) {
      reader.scrollSectionTarget(book.offsetHeight < innerHeight - 96 ? book : initial);
    } else show(0);
    signal.addEventListener('abort', function () {
      bar.remove();
      book.removeAttribute('data-sd-paged');
      if (highlighted) highlighted.removeAttribute('data-highlight');
      ['tabindex', 'role', 'aria-label'].forEach(function (attr) { pages.removeAttribute(attr); });
      ticks.forEach(function (tick) { tick.removeAttribute('aria-current'); tick.removeAttribute('title'); });
      grids.forEach(function (grid) { showPanel(grid, true); });
    });
  }

  // 详情可回看往期场次，选择器只标记本季排期。
  function mountEventBook(root, anchors, sections, signal) {
    var tabs = root.querySelector('.sd-families');
    var view = root.querySelector('.sd-view'), picker = root.querySelector('.sd-picker');
    var groups = Array.from(picker.querySelectorAll('.sd-group'));
    var options = tabs ? Array.from(tabs.querySelectorAll('a[href]')) : [];
    var current, family, list, category;
    var choices = {};
    // 仅记住读者明确选择的条目。跨图鉴页面沿用同一标签页的选择，禁止存储时仍可在页内切换。
    function choiceKey(group) {
      var season = root.querySelector('.td2-st-current[data-state="active"]');
      return 'td2.atlas.' + (season ? season.dataset.window : 'off') + '.' + (group ? group.id : picker.id);
    }
    function remember(section) {
      var key = choiceKey(section.closest('.sd-family'));
      choices[key] = section.id;
      try { sessionStorage.setItem(key, section.id); } catch (error) { /* storage disabled */ }
    }
    function enter(target) {
      category = target && target.matches('.sd-family') ? target : null;
      if (!target) return null;
      var key = choiceKey(category), id = choices[key];
      try { id = sessionStorage.getItem(key) || id; } catch (error) { /* use in-page choice */ }
      var saved = id && document.getElementById(id);
      return saved && sections.indexOf(saved) >= 0 && (!category || category.contains(saved)) ? saved : null;
    }
    var back = document.createElement('div'), arrows = document.createElement('div');
    back.className = 'sd-book-controls';
    arrows.className = 'sd-book-controls';
    function go(target) {
      var hash = '#' + target.id;
      if (location.hash !== hash) history.pushState(null, '', hash);
      root._td2SeasonReveal(target);
    }
    var returnLink = control(back, '‹ 返回列表', function () {
      var link = anchors[sections.indexOf(current)];
      go(family || picker);
      link.focus({preventScroll: true});
      link.scrollIntoView({block: 'nearest'});
    });
    function step(offset) {
      var row = list[list.indexOf(current) + offset];
      if (!row) return;
      go(row);
      returnLink.focus({preventScroll: true});
      reader.scrollSectionTarget(root);
    }
    var previous = control(arrows, '上一项', function () { step(-1); });
    var next = control(arrows, '下一项', function () { step(1); });
    function neighbor(button, section) {
      button.disabled = !section;
      var name = button.querySelector('span');
      if (!name) name = button.appendChild(document.createElement('span'));
      setText(name, section ? anchors[sections.indexOf(section)].querySelector('.sd-event-label > span').textContent : '');
    }
    view.prepend(back);
    view.appendChild(arrows);

    function show(section, reading) {
      current = section;
      family = current.closest('.sd-family');
      list = family ? Array.from(family.querySelectorAll('.sd-section')) : sections;
      groups.forEach(function (group) {
        group.hidden = !!family && group.dataset.family !== family.id;
      });
      options.forEach(function (link) {
        if (link.hash === (family ? '#' + family.id : '#event-list')) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
      if (reader.displayArticleTitle) reader.displayArticleTitle(document);
      root.toggleAttribute('data-reading', reading || list.length === 1);
      back.hidden = list.length === 1;
      var position = list.indexOf(current);
      neighbor(previous, list[position - 1]);
      neighbor(next, list[position + 1]);
    }
    function refresh() {
      var first, fallback;
      sections.forEach(function (section, index) {
        var stamp = anchors[index].querySelector('.sd-event-label small');
        var run = section.querySelector('.td2-st-openings > [data-state="active"]:not(.td2-st-hidden) > .td2-st-run');
        var phase = run ? run.dataset.state : 'none';
        if (stamp.dataset.phase !== phase) stamp.dataset.phase = phase;
        var label = run ? run.querySelector('.td2-st-status').textContent : '';
        if (phase === 'upcoming') label += ' · ' + run.querySelector('time').textContent.slice(5, 10);
        setText(stamp, label);
        if (category && !category.contains(section)) return;
        if (!fallback) fallback = section;
        if (!run || phase === 'archived') return;
        var start = Number(run.dataset.start);
        // 同一时刻，进行中的开始时间必然早于任何预告。
        if (!first || start < first.start || start === first.start && run.dataset.window < first.id) {
          first = {start: start, id: run.dataset.window, section: section};
        }
      });
      return first ? first.section : fallback;
    }
    function open(event) {
      var link = event.target.closest('a[href]');
      if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey) return;
      var target = reader.sectionTarget(link.hash);
      if (!target || !root.contains(target)) return;
      event.preventDefault();
      go(target);
      reader.scrollSectionTarget(root);
    }
    if (tabs) {
      tabs.addEventListener('click', open, {signal: signal});
      tabs.addEventListener('keydown', function (event) {
        var offset = {ArrowRight: 1, ArrowLeft: -1}[event.key];
        if (!offset || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        var link = options[(options.indexOf(event.target) + offset + options.length) % options.length];
        link.focus({preventScroll: true});
        link.click();
      }, {signal: signal});
    }
    root.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && back.offsetHeight) returnLink.click();
    }, {signal: signal});
    signal.addEventListener('abort', function () {
      back.remove();
      arrows.remove();
      groups.forEach(function (group) { group.hidden = false; });
      root.removeAttribute('data-reading');
    });
    return {show: show, refresh: refresh, back: back, enter: enter, remember: remember};
  }

  function mountLevels(root, signal) {
    var print = window.matchMedia('print');
    root.querySelectorAll('.sd-mod').forEach(function (panel) {
      var values = Array.from(panel.querySelectorAll('[data-levels]'));
      if (!values.length) return;
      var max = Math.max.apply(null, values.map(function (node) { return node.dataset.levels.split(' ').length; }));
      var bar = tools(panel.querySelector('.sd-mod-body'), '主动改装等级');
      var selected = 0;
      function setLevel(index) {
        if (!print.matches) selected = index;
        Array.from(bar.children).forEach(function (button, i) { press(button, index === i); });
        values.forEach(function (node) {
          var levels = node.dataset.levels.split(' ');
          node.textContent = index && levels[index - 1] != null ? levels[index - 1] : levels.join(' / ');
        });
      }
      for (var level = 0; level <= max; level++) {
        control(bar, level ? String(level) : '全部', setLevel.bind(null, level));
      }
      setLevel(0);
      print.addEventListener('change', function () { setLevel(print.matches ? 0 : selected); }, {signal: signal});
    });
  }

  function mountObjectives(root, signal) {
    var reduced = matchMedia('(prefers-reduced-motion: reduce)'), print = matchMedia('print');
    var rows = new Map(), chosen, paging = false;
    var observer = reader.animateOverflow && root.animate && typeof ResizeObserver !== 'undefined' &&
      new ResizeObserver(function (entries) {
        entries.forEach(function (entry) { refresh(rows.get(entry.target.closest('.sd-objective'))); });
      });

    function refresh(item) {
      if (!item || !observer) return;
      var active = item !== chosen && !paging && !print.matches && !reduced.matches && !document.hidden &&
        !item.row.closest('[data-sd-skip]');
      var distance = active ? Math.max(0, item.text.offsetHeight - item.clip.clientHeight) : 0;
      if (item.distance !== distance) {
        if (item.scroll) item.scroll.cancel();
        item.distance = distance;
        item.scroll = distance > 1 ? reader.animateOverflow(item.text, distance, true) : null;
      }
      if (item.scroll) {
        if (item.row.matches(':hover, :focus-within')) item.scroll.pause();
        else if (item.scroll.playState === 'paused') item.scroll.play();
      }
    }

    // 奖励节点只有一份。打印时移回对应条件下面，避免跨页对照或重复锚点。
    function place(item) {
      if (!item || !item.detail.childElementCount) return;
      var parent = item === chosen && !paging && !print.matches ? item.side : item.row.parentNode;
      if (item.detail.parentNode !== parent) parent.appendChild(item.detail);
    }
    function select(item) {
      if (!item || item === chosen) return false;
      var last = chosen;
      chosen = item;
      if (last) {
        last.row.removeAttribute('data-selected');
        press(last.button, false);
        place(last);
        refresh(last);
      }
      item.row.setAttribute('data-selected', '');
      press(item.button, true);
      place(item);
      refresh(item);
      return true;
    }
    function activate(item) {
      var hash = '#' + item.row.id;
      if (location.hash !== hash) history.pushState(null, '', hash);
      select(item);
    }
    root.querySelectorAll('.sd-stage .sd-objective').forEach(function (row) {
      var clip = row.querySelector('.sd-objective-text'), amount = row.querySelector('.sd-amount');
      var detail = row.nextElementSibling, side = row.closest('.sd-stage').querySelector('.sd-side');
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'sd-select-goal';
      button.setAttribute('aria-label', amount.textContent + ' · ' + clip.textContent);
      press(button, false);
      amount.replaceWith(button);
      button.appendChild(amount);
      if (detail.childElementCount) {
        detail.id = 'detail-' + row.id;
        button.setAttribute('aria-controls', detail.id);
      }
      side.setAttribute('aria-live', 'polite');
      var item = {row: row, button: button, clip: clip, text: clip.firstElementChild, side: side, detail: detail};
      rows.set(row, item);
      if (observer) {
        observer.observe(clip);
        observer.observe(item.text);
        ['mouseenter', 'mouseleave', 'focusin', 'focusout'].forEach(function (type) {
          row.addEventListener(type, function () { refresh(item); }, {signal: signal});
        });
      }
      row.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.target.closest('a') ||
            (!button.contains(event.target) && String(getSelection()))) return;
        activate(item);
      }, {signal: signal});
      button.addEventListener('keydown', function (event) {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        var goal = row.parentNode;
        var next = event.key === 'ArrowDown' ? goal.nextElementSibling : event.key === 'ArrowUp' && goal.previousElementSibling;
        if (!next) return;
        event.preventDefault();
        var control = next.querySelector('.sd-select-goal');
        control.focus({preventScroll: true});
        control.click();
        next.scrollIntoView({block: 'nearest'});
      }, {signal: signal});
    });
    function update() { place(chosen); rows.forEach(refresh); }
    if (observer) root.setAttribute('data-sd-motion', '');
    reduced.addEventListener('change', update, {signal: signal});
    print.addEventListener('change', update, {signal: signal});
    window.addEventListener('beforeprint', function () { paging = true; update(); }, {signal: signal});
    window.addEventListener('afterprint', function () { paging = false; update(); }, {signal: signal});
    document.addEventListener('visibilitychange', update, {signal: signal});
    signal.addEventListener('abort', function () {
      if (observer) observer.disconnect();
      root.removeAttribute('data-sd-motion');
      chosen = null;
      rows.forEach(function (item) {
        if (item.scroll) item.scroll.cancel();
        place(item);
        item.row.removeAttribute('data-selected');
        item.button.replaceWith(item.button.firstElementChild);
        item.side.removeAttribute('aria-live');
      });
    });
    return function (stage, target) {
      var goal = target && target.closest('.sd-goal');
      return select(rows.get((goal || stage).querySelector('.sd-objective')));
    };
  }

  function mount(root, signal) {
    var topic = root.dataset.seasonSection, nav = root.querySelector('.sd-picker .sd-rail');
    var closeRewards, book = root.querySelector('.sd-book');
    if (root.querySelector('.sd-level > .sd-all')) {
      root.setAttribute('data-sd-ready', '');
      closeRewards = mountRewards(root, signal);
    }
    if (book) return mountPass(root, book, closeRewards, signal);
    if (topic === 'modifiers') mountLevels(root, signal);
    if (!nav) return;
    var anchors = Array.from(nav.querySelectorAll('a[href]'));
    var sections = anchors.map(function (link) { return reader.sectionTarget(link.hash); });
    if (!sections.length || sections.some(function (node) { return !node || !root.contains(node); })) return;
    var catalog = root.classList.contains('td2-st-book') && mountEventBook(root, anchors, sections, signal);
    var hunt = topic === 'manhunt', requested = null, current = null, latest = sections[0];
    var all = false, showAll, overview = '#all';
    var revealObjective = topic === 'journey' && mountObjectives(root, signal);

    function choose(target) {
      var selected = requested || latest;
      sections.forEach(function (panel, index) {
        var visible = all ? panel.classList.contains('sd-scout') : panel === selected;
        if ((!visible && !panel.hasAttribute('data-sd-skip')) || all) {
          panel.querySelectorAll('audio').forEach(function (audio) { audio.pause(); });
        }
        showPanel(panel, visible);
        panel.toggleAttribute('data-sd-only', !all && visible);
        if (visible && !all) anchors[index].setAttribute('aria-current', 'true');
        else anchors[index].removeAttribute('aria-current');
      });
      if (catalog) catalog.show(selected, !!target && !!target.closest('.sd-section'));
      if (showAll) press(showAll, all);
      root.toggleAttribute('data-sd-all', all);
      current = selected;
      return revealObjective && revealObjective(selected, target);
    }

    root.setAttribute('data-sd-ready', '');
    if (searchable) root.addEventListener('beforematch', function (event) {
      var section = event.target.closest('.sd-section');
      if (section) root._td2SeasonReveal(event.target);
    }, {signal: signal});
    nav.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      var offset = {ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1}[event.key];
      if (!offset) return;
      var controls = Array.from(nav.querySelectorAll('button, a[href]')).filter(function (item) {
        return !item.closest('[hidden]');
      });
      var next = controls[controls.indexOf(event.target) + offset];
      event.preventDefault();
      if (next) {
        next.focus({preventScroll: true});
        next.click();
        if (next.offsetHeight) next.scrollIntoView({block: 'nearest'});
      }
    }, {signal: signal});
    // 总表是列表的第一项，与各周用同一种选法，也有自己的地址。
    if (hunt) {
      showAll = control(nav, '全部周次', function () {
        if (location.hash !== overview) history.pushState(null, '', overview);
        root._td2SeasonReveal(null);
      });
      nav.prepend(showAll);
    }

    // 锚点可以是选中项、其中的条目，也可以是包含多个选中项的分组。
    root._td2SeasonReveal = function (target) {
      if (catalog && (!target || target.matches('.sd-family, .sd-picker'))) {
        requested = catalog.enter(target);
        latest = catalog.refresh();
        choose();
        return false;
      }
      var section = target && (target.closest('.sd-section') || target.querySelector('.sd-section'));
      if (target && sections.indexOf(section) < 0) return false;
      if (catalog) catalog.remember(section);
      var hidden = target && (target.closest('[data-sd-skip]') || hunt && all);
      requested = section;
      all = !target && !!showAll && location.hash === overview;
      return !!choose(target) || !!hidden;
    };

    window.addEventListener('popstate', function () {
      if (showAll && location.hash === overview) root._td2SeasonReveal(null);
    }, {signal: signal});

    root._td2SeasonRefresh = function (now) {
      var next = Infinity;
      if (catalog) latest = catalog.refresh();
      if (hunt) {
        // 往期赛季从第一周读起，进行中的赛季停在最近开放的一周。
        var running = root.querySelector('.td2-st-header').dataset.state === 'active';
        latest = sections[0];
        sections.forEach(function (panel, i) {
          if (!panel.hasAttribute('data-release')) return;
          var time = Number(panel.dataset.release), future = time > now;
          if (future) next = Math.min(time, next);
          else if (running) latest = panel;
          anchors[i].toggleAttribute('data-future', future);
          anchors[i].toggleAttribute('data-hvt', panel.dataset.hvt === '1');
          panel.toggleAttribute('data-future', future);
          setText(panel.querySelector('.sd-release'), future ? '尚未开放' : '开放时间');
        });
        sections.forEach(function (panel, i) { anchors[i].toggleAttribute('data-live', running && panel === latest); });
      }
      if (!current || (!requested && latest !== current && !all && !current.contains(document.activeElement) &&
          !Array.from(current.querySelectorAll('audio')).some(function (a) { return !a.paused; }))) choose();
      return next;
    };

    nav.addEventListener('click', function (event) {
      var link = event.target.closest('a[href]');
      if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, '', link.hash);
      root._td2SeasonReveal(reader.sectionTarget(link.hash));
      // 窄屏时列表在内容上方，切换后把内容带进视野。
      if (catalog && catalog.back.offsetHeight) {
        catalog.back.firstChild.focus({preventScroll: true});
        reader.scrollSectionTarget(root);
      } else if (requested && requested.getBoundingClientRect().top > innerHeight * .6) reader.scrollSectionTarget(requested);
    }, {signal: signal});
    root._td2SeasonRefresh(Math.floor(Date.now() / 1000));
    var initial = reader.sectionTarget(location.hash);
    if (initial && root.contains(initial)) {
      root._td2SeasonReveal(initial);
      reader.scrollSectionTarget(catalog && initial.matches('.sd-family, .sd-picker') ? root : initial);
    } else if (location.hash === overview) root._td2SeasonReveal(null);
  }
  var mounted = new Map();
  reader.initSeasonDetails = function (scope) {
    mounted.forEach(function (controller, root) {
      if (!root.isConnected) {
        controller.abort();
        root.querySelectorAll('.sd-tools, .sd-rail > button').forEach(function (bar) { bar.remove(); });
        delete root._td2SeasonRefresh;
        delete root._td2SeasonReveal;
        mounted.delete(root);
      }
    });
    scope.querySelectorAll('[data-season-section]').forEach(function (root) {
      if (mounted.has(root)) return;
      var controller = new AbortController();
      mounted.set(root, controller);
      mount(root, controller.signal);
    });
  };
})();
