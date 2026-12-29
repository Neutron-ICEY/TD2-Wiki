/* TD2 Reader Gadget 负责装备章节、模式切换、导航、页面操作、首页交互和资料图表。
   源码直接交给灰机 ResourceLoader，须使用其压缩器支持的 ES5 语法。运行时使用现代浏览器 API。 */
(function () {
  "use strict";
  // ResourceLoader 晚加载、记忆型 content hook 和重复加载共用一个入口。
  // 页面状态必须覆盖全页加成/天赋，不能随 hook 的局部根另建状态。
  if (document._td2BrandSetsRuntime) {
    document._td2BrandSetsRuntime.init(document);
    return;
  }
  var modeControls = null;
  var observedReader = null;
  var positionObserver = null;
  var STAGGER_INTERVAL = 6;
  var FADE_DURATION = 120;
  var navboxAnimations = new Map();
  var noteGroups = new Map();
  var notesId = 0;
  var sectionRoot = null;
  var sectionRefresh = false;

  function refreshSectionLayout() {
    if (sectionRefresh) return;
    sectionRefresh = true;
    requestAnimationFrame(function () {
      sectionRefresh = false;
      var spy = typeof jQuery !== 'undefined' && jQuery(document.body).data('bs.scrollspy');
      if (spy) { spy.refresh(); spy.process(); }
    });
  }

  function unwrapSkinSections(content) {
    // 灰机移动皮肤可能在 Reader 初始化后才包裹正文，保留标题锚点和原始子节点。
    content.querySelectorAll('.td2-brand h2[data-toggle="collapse"]').forEach(function (heading) {
      if (heading.closest('[data-td2-js-editor], #editform, .ve-init-target, table, .td2-navbox')) return;
      var boundary = heading.parentElement.matches('.mw-heading2') ? heading.parentElement : heading;
      if (!boundary.parentElement.matches('.td2-brand, .td2-brand-bonus-header, .td2-brand-top')) return;
      if (!/^#collapse_\d+$/.test(heading.getAttribute('href') || '') || !heading.querySelector('.collapse_arrow')) return;
      var skinPanel = boundary.nextElementSibling;
      if (skinPanel && '#' + skinPanel.id === heading.getAttribute('href')) skinPanel.replaceWith.apply(skinPanel, Array.from(skinPanel.childNodes));
      heading.querySelectorAll('.collapse_arrow').forEach(function (arrow) { arrow.remove(); });
      heading.removeAttribute('data-toggle');
      heading.removeAttribute('href');
      heading.removeAttribute('aria-expanded');
      heading.removeAttribute('aria-controls');
      if (heading.getAttribute('role') === 'button') heading.removeAttribute('role');
      heading.classList.remove('secondary', 'collapsed');
      if (/^collapseHead_\d+$/.test(heading.id)) heading.removeAttribute('id');
    });
  }

  function collectNotes(scope, content) {
    var groups = new Map();
    var lastBlock = null, heading = null;
    content.querySelectorAll('.td2-brand .mw-references-wrap').forEach(function (refs) {
      if (refs.closest('[data-td2-js-editor], #editform, .ve-init-target, table, .td2-navbox')) return;
      if (!refs.querySelector('ol.references > li')) return;
      // Lua 为各模式各输出一个面板，标题必须由这些相邻面板共用。
      var block = refs.parentElement.matches('.td2-brand-panel') ? refs.parentElement : refs;
      if (block === lastBlock || !block.parentElement.matches('.td2-brand')) return;
      var previous = block.previousElementSibling;
      while (previous && previous.matches('p.mw-empty-elt:empty, references:empty')) previous = previous.previousElementSibling;
      if (!lastBlock || previous !== lastBlock) {
        heading = null;
        if (previous && previous.hasAttribute('data-td2-notes-heading')) {
          heading = previous;
        } else if (!previous || !previous.matches('h2, .mw-heading2')) {
          heading = scope.createElement('h2');
          heading.setAttribute('data-td2-notes-heading', '');
          var title = scope.createElement('span');
          title.className = 'mw-headline';
          title.id = '注释';
          while (scope.getElementById(title.id)) title.id = 'td2-notes-' + (++notesId);
          title.textContent = '注释';
          heading.appendChild(title);
          block.before(heading);
        }
        if (heading) groups.set(heading, []);
      }
      if (heading) groups.get(heading).push(block);
      lastBlock = block;
    });
    return groups;
  }

  function addNotesLink(scope, content, title) {
    var list = scope.querySelector('#toc.toc-sidebar > .toc-ul-wrap > ul, #toc > ul');
    if (!list) return null;
    var item = scope.createElement('li');
    item.className = 'toclevel-1';
    item.setAttribute('data-td2-notes-link', title.id);
    var link = scope.createElement('a');
    link.href = '#' + title.id;
    link.textContent = title.textContent;
    item.appendChild(link);
    var navTitle = content.querySelector('.td2-navbox-heading > .mw-headline[id]');
    var nextLink = navTitle && list.querySelector('a[href="#' + CSS.escape(navTitle.id) + '"]');
    if (!nextLink) nextLink = list.querySelector('a[href="#top"], a[href="#firstHeading"]');
    var nextItem = nextLink && nextLink.closest('li');
    list.insertBefore(item, nextItem && nextItem.parentElement === list ? nextItem : null);
    return item;
  }

  function updateNotesVisibility() {
    noteGroups.forEach(function (group, heading) {
      var hidden = group.blocks.every(function (node) { return node.hidden; });
      if (heading.hidden !== hidden) {
        heading.hidden = hidden;
        refreshSectionLayout();
      }
      if (group.link) group.link.hidden = hidden;
    });
  }

  function mountReaderHeadings(scope) {
    var content = scope.querySelector('#mw-content-text');
    var excluded = '[data-td2-js-editor], #editform, .ve-init-target';
    if (content && (!content.querySelector('.td2-brand') || content.closest(excluded) ||
        (typeof mw !== 'undefined' && mw.config && (mw.config.get('wgNamespaceNumber') !== 0 || mw.config.get('wgAction') !== 'view')))) content = null;
    var notes = content ? collectNotes(scope, content) : new Map();
    scope.querySelectorAll('[data-td2-notes-heading]').forEach(function (heading) {
      if (!notes.has(heading)) heading.remove();
    });
    var notesLinks = new Map();
    scope.querySelectorAll('[data-td2-notes-link]').forEach(function (item) {
      var title = scope.getElementById(item.getAttribute('data-td2-notes-link'));
      var heading = title && title.parentElement;
      if (notes.has(heading)) notesLinks.set(heading, item);
      else item.remove();
    });
    noteGroups.clear();
    notes.forEach(function (blocks, heading) {
      var link = notesLinks.get(heading) || addNotesLink(scope, content, heading.querySelector('.mw-headline'));
      noteGroups.set(heading, {blocks: blocks, link: link});
    });
    if (!content) return;
    content.querySelectorAll('.td2-brand h2').forEach(function (heading) {
      if (heading.closest('.td2-inspector-anchor')) return;
      if (heading.closest('[data-td2-js-editor], #editform, .ve-init-target, table, .td2-navbox')) return;
      var boundary = heading.parentElement.matches('.mw-heading2') ? heading.parentElement : heading;
      if (boundary.parentElement.matches('.td2-brand, .td2-brand-bonus-header, .td2-brand-top')) {
        heading.classList.add('td2-section-heading');
      }
    });
    updateNotesVisibility();
    if (sectionRoot !== content.querySelector('.td2-brand')) {
      sectionRoot = content.querySelector('.td2-brand');
      refreshSectionLayout();
      revealSectionHash(true);
    }
  }

  function sectionTarget(hash) {
    if (!hash || hash === '#') return null;
    var id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch (error) {}
    return document.getElementById(id) || (id.includes(' ') ? document.getElementById(id.replace(/ /g, '_')) : null);
  }

  function revealSectionTarget(target) {
    var fold = target && target.closest('.td2-st-fold, .td2-st-updates');
    if (fold && fold._td2Expand) return fold._td2Expand();
    // 共用一次片段解析，只有目标所在的查询表需要撤销筛选。
    var query = target && target.matches('[data-query-row][hidden]') && target.closest('.td2-query');
    var reset = query && query.querySelector('.td2-query-reset:not([hidden])');
    if (reset) reset.click();
    var progress = target && target.closest('[data-progress]');
    if (progress && progress._td2ProgressReveal) return progress._td2ProgressReveal(target) || !!reset;
    if (reset) return true;
    var season = target && target.closest('[data-season-section]');
    if (season && season._td2SeasonReveal) return season._td2SeasonReveal(target);
    var inspector = target && target.closest('[data-td2-inspector]');
    var selectedInspector = inspector && inspector._td2InspectorSelect && inspector._td2InspectorSelect(target);
    if (!target || !target.closest('.td2-brand')) return false;
    var changed = false;
    var gallery = target.closest('.td2-looks, .td2-skin-gallery');
    if (gallery && gallery.hidden) {
      gallery.previousElementSibling.querySelector('.td2-looks-toggle').click();
      changed = true;
    }
    var skill = target.closest('.td2-skill-variant');
    var skills = skill && skill.closest('.td2-skills');
    if (skills && skills._td2SkillSelect && skill.hasAttribute('hidden')) {
      skills._td2SkillSelect(skill);
      changed = true;
    }
    var panel = target.closest('.td2-brand-panel');
    if (panel && panel.hidden && modeControls) {
      modeControls.choose(panel.classList.contains('td2-brand-pvp') ? 'PvP' : 'PvE');
      changed = true;
    }
    return changed || !!selectedInspector;
  }

  function scrollSectionTarget(target) {
    requestAnimationFrame(function () {
      if (!target.isConnected) return;
      var spy = typeof jQuery !== 'undefined' && jQuery(document.body).data('bs.scrollspy');
      var offset = spy ? Number(spy.options.offset) || 96 : 96;
      if (target.closest('.td2-topic')) {
        alignSkinBars();
        offset = Math.max(offset, parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
      }
      window.scrollTo(0, Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset));
      refreshSectionLayout();
    });
  }

  function revealSectionHash(initial) {
    var target = sectionTarget(location.hash);
    if (initial === true && target && target.matches('.td2-navbox-heading > .mw-headline')) {
      // The browser may have followed the fragment before Reader moved the navbox.
      var alignNavbox = function () {
        requestAnimationFrame(function () {
          if (sectionTarget(location.hash) === target) target.scrollIntoView({block: 'start'});
        });
      };
      if (document.readyState === 'complete') alignNavbox();
      else window.addEventListener('load', alignNavbox, {once: true});
      return;
    }
    if (revealSectionTarget(target) || (initial === true && target && target.closest('.td2-brand'))) scrollSectionTarget(target);
  }
  function openUpdate(root) {
    return root.querySelector('.td2-st-toggle[aria-expanded="true"]');
  }
  var mountSeasonUpdates = mountTopic('.td2-st-overview', function (root, life) {
    life.on(document, 'keydown', function (event) {
      if (event.key !== 'Escape') return;
      var button = openUpdate(root);
      if (!button) return;
      button._td2ShowUpdate(false, true);
      button.focus({preventScroll: true});
    });
    life.on(document, 'click', function (event) {
      if (!event.target.closest || event.target.closest('a, .td2-st-updates')) return;
      var button = openUpdate(root);
      if (button && !String(window.getSelection())) button._td2ShowUpdate(false, true);
    });
  });
  function mountEquipmentNavigation(scope) {
    mountSeasonUpdates(scope);
    navboxAnimations.forEach(function (finish, panel) { if (!panel.isConnected) finish(); });
    var content = scope.querySelector('#mw-content-text > .mw-parser-output') || scope.querySelector('#mw-content-text .mw-parser-output');
    if (!content) return;
    var boxes = Array.from(content.querySelectorAll('.td2-navbox:not(#td2-equipment-query *)'));
    var box = boxes[0];
    if (box) {
      boxes.slice(1).forEach(function (duplicate) { duplicate.remove(); });
      if (content.lastElementChild !== box) content.appendChild(box);
      var gearFooter = content.querySelector('.td2-gear-footer');
      if (gearFooter && gearFooter.nextElementSibling !== box) content.insertBefore(gearFooter, box);
    }
    var initialUpdate;
    Array.from(content.querySelectorAll('.td2-navbox-panel:not(#td2-equipment-query *), .td2-st-fold, .td2-st-updates')).forEach(function (panel) {
      var update = panel.classList.contains('td2-st-updates');
      var fold = update || panel.classList.contains('td2-st-fold');
      var heading = panel.firstElementChild;
      if (heading.querySelector('button')) return;
      var label = heading.querySelector('.mw-headline') || heading;
      var body = heading.nextElementSibling;
      var button = scope.createElement('button');
      button.type = 'button';
      if (fold) button.className = update ? 'td2-st-toggle' : 'sd-fold';
      var destination = label.querySelector('a[href]');
      if (update) {
        var caption = scope.createElement('span');
        caption.textContent = heading.classList.contains('td2-st-brief') ? '详情' : '更新记录';
        button.appendChild(caption);
        button.setAttribute('aria-label', heading.querySelector('strong').textContent + ' ' + caption.textContent);
      } else if (destination) button.setAttribute('aria-label', '展开或收起' + destination.textContent);
      else button.textContent = label.textContent;
      body.id = (fold ? 'td2-st-' : 'td2-navbox-') + panel.getAttribute('data-section');
      button.setAttribute('aria-controls', body.id);
      var animations = [];
      var frozen = [];
      var reduced = matchMedia('(prefers-reduced-motion: reduce)');
      function cancel() {
        animations.forEach(function (animation) { animation.onfinish = null; animation.cancel(); });
        animations = [];
        body.style.removeProperty('overflow');
        reduced.removeEventListener('change', finish);
        navboxAnimations.delete(panel);
      }
      function clearFrozen() {
        frozen.forEach(function (target) { target.style.removeProperty('opacity'); });
        frozen = [];
      }
      function finish() {
        cancel();
        clearFrozen();
        body.hidden = button.getAttribute('aria-expanded') !== 'true';
        body.inert = body.hidden;
      }
      function setOpen(open, animate) {
        var height = animate && !body.hidden ? body.getBoundingClientRect().height : 0;
        navboxAnimations.forEach(function (settle, child) {
          if (child !== panel && panel.contains(child)) settle();
        });
        if (!open) {
          animations.forEach(function (animation) {
            var target = animation.effect.target;
            // 子面板先结算可见性，外层只能冻结仍有布局框的交错目标。
            if (target !== body && target.getClientRects().length) {
              animation.commitStyles();
              frozen.push(target);
            }
          });
        }
        var opacity = animate && !open && !body.hidden ? parseFloat(getComputedStyle(body).opacity) : 1;
        cancel();
        if (open) clearFrozen();
        button.setAttribute('aria-expanded', String(open));
        if (!open && body.contains(document.activeElement)) button.focus();
        if (!animate || reduced.matches || !body.animate || panel.closest('[hidden]')) {
          finish();
          return;
        }
        body.hidden = false;
        body.inert = !open;
        var targetHeight = open ? body.getBoundingClientRect().height : 0;
        body.style.overflow = 'clip';
        if (open) {
          var targets = Array.from(body.querySelectorAll(fold ? '.td2-st-row:not(.td2-st-hidden)' : '.td2-navbox-heading, .td2-navbox-slot-label, .td2-navbox-card'))
            .filter(function (target) { return !target.closest('[hidden]'); })
            .map(function (target) { return {target: target, rect: target.getBoundingClientRect()}; })
            .sort(function (a, b) { return a.rect.top - b.rect.top || a.rect.left - b.rect.left; });
          animations = targets.map(function (item, index) {
            return item.target.animate([{opacity: 0}, {opacity: 1}], {
              duration: FADE_DURATION, delay: index * STAGGER_INTERVAL,
              easing: 'ease-out', fill: 'both'
            });
          });
        } else {
          animations = [body.animate([{opacity: opacity}, {opacity: 0}], {duration: 120, easing: 'ease-out', fill: 'both'})];
        }
        var distance = Math.abs(targetHeight - height);
        var duration = distance === 0 ? 0 : Math.min(320, Math.max(120, 110 + distance / 5));
        if (duration) {
          var heightAnimation = body.animate([{height: height + 'px'}, {height: targetHeight + 'px'}], {duration: duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)'});
          animations.push(heightAnimation);
          heightAnimation.onfinish = function () { body.style.removeProperty('overflow'); };
        } else {
          body.style.removeProperty('overflow');
        }
        if (!animations.length) { finish(); return; }
        var last = animations.reduce(function (latest, animation) {
          return animation.effect.getComputedTiming().endTime > latest.effect.getComputedTiming().endTime ? animation : latest;
        });
        last.onfinish = finish;
        navboxAnimations.set(panel, finish);
        reduced.addEventListener('change', finish);
      }
      if (update) {
        // 展开另一季时先结算旧面板高度，保持新行在视口内的位置。
        button._td2ShowUpdate = function (open, clicked) {
          var previous = open && openUpdate(panel.closest('.td2-st-overview'));
          if (previous && previous !== button) {
            var top = heading.getBoundingClientRect().top;
            previous._td2ShowUpdate(false, false);
            window.scrollBy(0, heading.getBoundingClientRect().top - top);
          }
          if (clicked && (open || sectionTarget(location.hash) === heading)) {
            history.replaceState(history.state, '', location.pathname + location.search + (open ? '#' + heading.id : ''));
          }
          setOpen(open, clicked);
        };
        panel._td2Expand = function () {
          if (button.getAttribute('aria-expanded') === 'true') return false;
          button._td2ShowUpdate(true, false);
          return true;
        };
        label.appendChild(button);
        heading.addEventListener('click', function () {
          button._td2ShowUpdate(button.getAttribute('aria-expanded') !== 'true', true);
        });
        body.querySelectorAll('.td2-st-log a').forEach(function (link) {
          link.target = '_blank';
          link.relList.add('noopener');
        });
        var initial = sectionTarget(location.hash) === heading;
        if (initial) initialUpdate = heading;
        setOpen(false, false);
        return;
      }
      if (fold) {
        panel._td2Expand = function () {
          if (button.getAttribute('aria-expanded') === 'true') return false;
          setOpen(true, false);
          return true;
        };
        setOpen(panel.contains(sectionTarget(location.hash)), false);
      } else setOpen((panel.getAttribute('data-default-open') || box.getAttribute('data-default-open')) !== 'false');
      button.addEventListener('click', function () { setOpen(button.getAttribute('aria-expanded') !== 'true', true); });
      if (destination) {
        label.classList.add('td2-navbox-linked-heading');
        label.appendChild(button);
      } else label.replaceChildren(button);
    });
    if (initialUpdate && initialUpdate.parentNode._td2Expand()) scrollSectionTarget(initialUpdate);
    if (!box) return;
    var reader = content.querySelector('.td2-brand');
    var title = typeof mw !== 'undefined' && mw.config ? mw.config.get('wgPageName') : reader && reader.getAttribute('data-brand');
    function pageName(value) {
      try { value = decodeURIComponent(value || ''); } catch (error) {}
      return (value || '').replace(/_/g, ' ').trim();
    }
    var normalized = pageName(title);
    Array.from(box.querySelectorAll('.td2-navbox-card')).forEach(function (card) {
      var target = card.getAttribute('data-target').split('#');
      var active = pageName(target[0]) === normalized;
      // 具名卡片和原版共用一个页面，片段只切换检视器。技能仍逐变体高亮。
      if (active && box.classList.contains('td2-skill-nav')) {
        var currentAnchor = pageName(reader && reader.classList.contains('td2-skills')
          ? reader.getAttribute('data-current-variant') : location.hash.slice(1));
        active = pageName(target[1]) === currentAnchor;
      }
      card.classList.toggle('td2-navbox-current', active);
      if (!card.querySelector('.td2-frame-corners')) {
        var corners = scope.createElement('span');
        corners.className = 'td2-frame-corners';
        corners.setAttribute('aria-hidden', 'true');
        ['nw', 'ne', 'sw', 'se'].forEach(function (corner) {
          var point = scope.createElement('span');
          point.className = 'td2-corner-node td2-corner-' + corner;
          corners.appendChild(point);
        });
        card.appendChild(corners);
      }
      var link = card.querySelector('.td2-navbox-name a');
      var selfLink = card.querySelector('.td2-navbox-name .selflink');
      if (!link && selfLink) {
        link = scope.createElement('a');
        link.href = location.href.split('#')[0] + (target[1] ? '#' + encodeURIComponent(target[1]) : '');
        link.textContent = selfLink.textContent;
        selfLink.replaceWith(link);
      }
      if (link && active) link.setAttribute('aria-current', 'page');
      else if (link) link.removeAttribute('aria-current');
    });
  }
  // 定位不依赖目录、皮肤坐标或滚动位置。
  function updateModePosition() {
    if (!modeControls || !modeControls.parentElement || modeControls.classList.contains('td2-inspector-mode')) return;
    var anchor = document.querySelector(".td2-brand");
    var view = document.defaultView;
    if (!anchor || !view || !anchor.getBoundingClientRect) return;
    var style = view.getComputedStyle(modeControls);
    var safe = parseFloat(style.paddingLeft) || 0;
    var width = modeControls.getBoundingClientRect().width;
    var viewport = document.documentElement.clientWidth;
    var left = Math.max(safe, Math.min(anchor.getBoundingClientRect().left - width - safe, viewport - width - safe));
    modeControls.style.setProperty("--td2-mode-offset", left + "px");
  }
  function comparableModePanel(panel) {
    var copy = panel.cloneNode(true);
    copy.querySelectorAll('sup.reference').forEach(function (reference) {
      var link = reference.querySelector('a[href^="#"]');
      var note = link && panel.ownerDocument.getElementById(link.getAttribute('href').slice(1));
      var text = note && note.querySelector('.reference-text');
      if (text) reference.replaceChildren(text.cloneNode(true));
    });
    copy.querySelectorAll('[id], [aria-labelledby], [aria-controls], [aria-describedby]').forEach(function (node) {
      ['id', 'aria-labelledby', 'aria-controls', 'aria-describedby'].forEach(function (attribute) {
        node.removeAttribute(attribute);
      });
    });
    copy.querySelectorAll('a[href^="#"]').forEach(function (link) {
      var href = link.getAttribute('href');
      link.setAttribute('href', href.replace(/[-_](?:pve|pvp)(?=$|[-_])/gi, ''));
    });
    copy.querySelectorAll('.td2-skill-level, .td2-skill-base').forEach(function (n) { n.remove(); });
    copy.querySelectorAll('[data-tier-values]').forEach(function (value) {
      value.textContent = value.getAttribute('data-tier-values');
      if (value.nextElementSibling) value.nextElementSibling.removeAttribute('hidden');
    });
    copy.querySelectorAll('.td2-skill-meter, .td2-skill-tiers, .td2-skill-tiers tbody, [data-tier], [data-talent-tier], .td2-skill-meter .filled').forEach(function (node) {
      ['aria-label', 'aria-checked', 'tabindex', 'title'].forEach(function (attribute) {
        node.removeAttribute(attribute);
      });
      node.classList.remove('is-overcharged', 'filled');
      if (node.hasAttribute('data-talent-tier')) node.classList.remove('td2-skill-boost');
      if (node.getAttribute('class') === '') node.removeAttribute('class');
    });
    return copy.innerHTML.replace(/\s+/g, ' ').trim();
  }

  function updateInspectorMode(root) {
    if (!modeControls || !modeControls.classList.contains('td2-inspector-mode')) return;
    var inactive = ':is([data-td2-inspector-detail], .td2-skill-variant, [data-for-variant])[hidden]';
    function panels(mode) {
      return Array.from(root.querySelectorAll('.td2-brand-panel.td2-brand-' + mode)).filter(function (panel) {
        return !panel.closest(inactive);
      });
    }
    var pve = panels('pve'), pvp = panels('pvp');
    var same = pve.length === pvp.length && pve.every(function (panel, index) {
      return comparableModePanel(panel) === comparableModePanel(pvp[index]);
    });
    modeControls.setAttribute('aria-disabled', String(same));
    modeControls.querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-disabled', String(same));
      if (same) button.setAttribute('aria-describedby', 'td2-mode-note');
      else button.removeAttribute('aria-describedby');
    });
    if (!same) modeControls.removeAttribute('data-mode-note-open');
  }

  // 检视器复用页头操作栏，其他 Reader 保留原有浮动挂载方式。
  function placeModeControls(scope) {
    if (!modeControls) return;
    var anchor = scope.querySelector(".td2-brand, [data-td2-growth-mode]");
    var inline = anchor && anchor.matches('[data-td2-inspector], [data-td2-growth-mode]') && scope.getElementById('td2-page-actions');
    modeControls.classList.toggle('td2-inspector-mode', !!inline);
    var track = modeControls.querySelector('.td2-inspector-mode-track');
    if (inline && !track) {
      track = readerElement('button', 'td2-inspector-mode-track');
      track.type = 'button';
      track.setAttribute('aria-label', '切换 PvE / PvP');
      track.addEventListener('click', function () {
        modeControls.requestMode(modeControls.getAttribute('data-mode') === 'PvE' ? 'PvP' : 'PvE', true);
      });
      modeControls.insertBefore(track, modeControls.children[1]);
      var note = readerElement('span', 'td2-mode-note', 'PvE/PvP 数值相同');
      note.id = 'td2-mode-note';
      note.setAttribute('role', 'tooltip');
      modeControls.appendChild(note);
      var controls = modeControls;
      scope.addEventListener('pointerdown', function (event) {
        if (!controls.contains(event.target)) controls.removeAttribute('data-mode-note-open');
      });
      controls.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          controls.removeAttribute('data-mode-note-open');
          controls.setAttribute('data-mode-note-dismissed', '');
        }
      });
      controls.addEventListener('focusin', function () { controls.removeAttribute('data-mode-note-dismissed'); });
      controls.addEventListener('pointerenter', function () { controls.removeAttribute('data-mode-note-dismissed'); });
    }
    if (track) track.hidden = !inline;
    var destination = inline || (anchor ? scope.body : null);
    if (destination && modeControls.parentElement !== destination) destination.appendChild(modeControls);
    else if (!destination && modeControls.parentElement) modeControls.parentElement.removeChild(modeControls);
    if (inline && anchor.hasAttribute('data-td2-inspector')) updateInspectorMode(anchor);
    else if (modeControls.hasAttribute('aria-disabled')) {
      modeControls.removeAttribute('aria-disabled');
      modeControls.querySelectorAll('button').forEach(function (button) {
        button.removeAttribute('aria-disabled');
        button.removeAttribute('aria-describedby');
      });
    }
    if (positionObserver && observedReader !== anchor) {
      positionObserver.disconnect();
      observedReader = anchor;
      if (anchor) {
        positionObserver.observe(anchor);
        positionObserver.observe(modeControls);
        positionObserver.observe(scope.body);
      }
    }
    updateModePosition();
  }

  function pageActionContext() {
    if (typeof mw === 'undefined' || !mw.config) return {title: '', pageid: 0, user: 0, groups: [], historical: false, key: 'preview'};
    // 内容页包括手工词条；不依赖装备 Reader 或表单是否存在。
    if (mw.config.get('wgNamespaceNumber') !== 0 || mw.config.get('wgAction') !== 'view' || mw.config.get('wgIsArticle') === false) return null;
    var params = new URL(location.href).searchParams;
    var context = {
      title: (mw.config.get('wgPageName') || '').replace(/_/g, ' '),
      pageid: mw.config.get('wgArticleId'), user: mw.config.get('wgUserId'),
      groups: mw.config.get('wgUserGroups') || [],
      historical: params.has('oldid') || params.has('diff')
    };
    context.key = JSON.stringify(context);
    return context;
  }

  function pageShareURL(scope) {
    var canonical = scope.querySelector('link[rel="canonical"]');
    var full = new URL(canonical ? canonical.href :
      (typeof mw !== 'undefined' && mw.util ? mw.util.getUrl(mw.config.get('wgPageName')) : location.href), location.href);
    full.hash = '';
    var pageid = typeof mw !== 'undefined' && mw.config && mw.config.get('wgArticleId');
    var util = typeof mw !== 'undefined' && mw.huijiApi || (typeof window !== 'undefined' && window.$cockpitUtil);
    // /p/ 是已在 TD2 核实的灰机页面 ID 路由；无需自建短链或在点击后等待网络。
    if (typeof pageid === 'number' && Number.isSafeInteger(pageid) && pageid > 0) {
      try {
        var short = new URL(util && typeof util.getPageUrlById === 'function' ? util.getPageUrlById(pageid, 'td2') : '/p/' + pageid, full);
        if (short.origin === full.origin && short.pathname === '/p/' + pageid && !short.search && !short.hash) return short.href;
        if (short.origin === full.origin && short.pathname === '/index.php' && short.search === '?curid=' + pageid && !short.hash) return new URL('/p/' + pageid, full).href;
      } catch (error) {}
    }
    return full.href;
  }


  function mountEditActions(scope, row, context) {
    var entry = scope.getElementById('td2-js-edit-entry');
    var source = scope.getElementById('ca-edit');
    if (entry) {
      entry.hidden = !row._td2CanEdit;
      // 表单入口由现有 Editor 在核实页面合同和权限后创建，公共框架不猜测表单。
      if (row._td2CanEdit && entry.parentElement !== row) row.insertBefore(entry, row.children[1] || null);
    }
    if (!source && row._td2CanEdit) {
      source = scope.createElement('a');
      source.id = 'ca-edit';
    }
    if (source) {
      source.hidden = !row._td2CanEdit;
      if (row._td2CanEdit) {
        var link = source.matches('a') ? source : source.querySelector('a');
        if (link) {
          link.textContent = '编辑源码';
          link.href = mw.util.getUrl(context.title, {action: 'edit'});
          link.hidden = false;
          if (source !== link) {
            source.removeAttribute('id');
            source.hidden = true;
            link.id = 'ca-edit';
          }
          var mode = row.querySelector('.td2-inspector-mode');
          if (link.parentElement !== row || mode && link.nextElementSibling !== mode) row.insertBefore(link, mode);
        }
      }
    }
    var skinSlot = scope.getElementById('huiji-h1-edit-button');
    if (skinSlot && !skinSlot.children.length && !skinSlot.textContent.trim()) skinSlot.remove();
  }

  function displayArticleTitle(scope, heading, context) {
    heading = heading || scope.getElementById('firstHeading');
    context = context || pageActionContext();
    if (!heading || !context) return;
    var full = context.title;
    var slash = full.indexOf('/');
    if (slash <= 0 || slash === full.length - 1) return;
    var title = heading.querySelector('h1');
    if (!title) return;
    var short = full.slice(slash + 1);
    // 资料卡上的实体名可能自带斜杠。只折叠层级分隔符。
    var identity = scope.querySelector('.td2-inspector:not(.td2-skills) .td2-brand-name-zh');
    var name = identity && identity.textContent.trim();
    if (name === full) return;
    if (short !== name) short = short.replace(/\//g, ' · ');
    // 图鉴的分类名称和数量分属链接的首个文本节点及其后的 small。
    var category = scope.querySelector('.td2-st-book .sd-families a[aria-current]');
    if (category && category.firstChild) short = '活动图鉴 · ' + category.firstChild.textContent.trim();
    var display = context.historical || context.groups.indexOf('sysop') !== -1 ? full : short;
    // 只更新与真实页名相符的文本节点，保留皮肤控件、DISPLAYTITLE 和浏览器标题。
    Array.from(title.childNodes).some(function (child) {
      var node = child.nodeType === 1 && child.matches('span') ? child.firstChild : child;
      if (!node || node.nodeType !== 3) return false;
      var text = node.nodeValue.trim().replace(/_/g, ' ');
      if (text !== full && !(node._td2FullTitle === full && text === node._td2DisplayedTitle)) return false;
      if (text !== display) {
        node._td2FullTitle = full;
        node._td2DisplayedTitle = display;
        node.nodeValue = node.nodeValue.replace(node.nodeValue.trim(), function () { return display; });
      }
      return true;
    });
  }

  function mountPageActions(scope) {
    var heading = scope.getElementById('firstHeading');
    var context = pageActionContext();
    var row = scope.getElementById('td2-page-actions');
    if (!heading || !context) {
      if (row) row.remove();
      return;
    }
    displayArticleTitle(scope, heading, context);
    if (row && row._td2PageKey !== context.key) { row.remove(); row = null; }
    if (!row) {
      row = scope.createElement('div');
      row.id = 'td2-page-actions';
      row._td2PageKey = context.key;
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', '页面操作');
      var copy = readerElement('button', '', '复制链接');
      copy.type = 'button';
      bindCopyButton(copy, function () { return pageShareURL(scope) + (scope.querySelector('[data-map], .td2-growth, #td2-equipment-query') ? location.hash : ''); });
      row.appendChild(copy);
      heading.appendChild(row);
      if (!heading.querySelector('.td2-page-heading-rule')) {
        var divider = readerRule(false);
        divider.className = 'a-hr td2-page-heading-rule';
        heading.appendChild(divider);
      }
      if (context.user > 0 && context.groups.indexOf('sysop') !== -1 && !context.historical && context.pageid > 0) {
        mw.loader.using(['mediawiki.util', 'mediawiki.api']).then(function () {
          return new mw.Api().get({action: 'query', meta: 'userinfo', uiprop: 'groups|rights',
            prop: 'info', pageids: context.pageid, intestactions: 'edit', formatversion: 2, maxage: 0, smaxage: 0});
        }).then(function (result) {
          var current = pageActionContext();
          if (!current || current.key !== context.key || scope.getElementById('td2-page-actions') !== row) return;
          var query = result.query || {}, user = query.userinfo || {}, pages = query.pages || [], page = pages.length === 1 && pages[0];
          row._td2CanEdit = user.id === context.user && !user.anon && (user.groups || []).indexOf('sysop') !== -1 &&
            (user.rights || []).indexOf('edit') !== -1 && !!page && !page.missing && page.ns === 0 &&
            page.pageid === context.pageid && page.title === context.title && !!page.actions && page.actions.edit === true;
          mountEditActions(scope, row, context);
        }).catch(function () { /* 权限未知时保留复制按钮；服务端仍负责拒绝未授权写入。 */ });
      }
    }
    mountEditActions(scope, row, context);
  }

  function bindCopyButton(copy, url) {
      if (copy._td2CopyBound) return;
      copy._td2CopyBound = true;
      copy.setAttribute('aria-live', 'polite');
      var copyTimer;
      var copyRequest = 0;
      copy.addEventListener('click', function () {
        var request = ++copyRequest;
        clearTimeout(copyTimer);
        copy.textContent = '复制链接';
        copy.classList.toggle('td2-copy-success', false);
        var copying;
        try { copying = navigator.clipboard.writeText(url()); }
        catch (error) { copying = Promise.reject(error); }
        Promise.resolve(copying).then(function () {
          if (request !== copyRequest) return;
          copy.textContent = '成功复制';
          copy.classList.toggle('td2-copy-success', true);
        }, function () {
          if (request !== copyRequest) return;
          copy.textContent = '复制失败';
        }).then(function () {
          if (request !== copyRequest) return;
          copyTimer = setTimeout(function () {
            copy.textContent = '复制链接';
            copy.classList.toggle('td2-copy-success', false);
          }, 1800);
        });
      });
  }

  var mountHomeServerStatus = mountTopic('.td2-home [data-td2-server-status] .td2-home-label a', function (link, life) {
    var tile = link.closest('[data-td2-server-status]');
    var scope = link.ownerDocument;
    var defaultLabel = link.textContent;
    var potatoLabel = tile.getAttribute('data-potato-label') || '土豆熟度';
    var delay = 60000;
    var remaining = delay;
    var timer = null;
    var started;

    function pause() {
      if (timer === null) return;
      window.clearTimeout(timer);
      timer = null;
      remaining = Math.max(0, remaining - (performance.now() - started));
    }

    function resume() {
      if (life.signal.aborted || !link.isConnected || scope.hidden || timer !== null || tile.matches(':hover, :focus-within') ||
          tile.classList.contains('td2-home-tile-potato')) return;
      started = performance.now();
      timer = window.setTimeout(function () {
        if (!link.isConnected || scope.hidden) {
          pause();
          return;
        }
        timer = null;
        tile.classList.add('td2-home-tile-potato');
        link.textContent = potatoLabel;
      }, Math.ceil(remaining));
    }

    function reset() {
      pause();
      tile.classList.remove('td2-home-tile-potato');
      if (link.textContent !== defaultLabel) link.textContent = defaultLabel;
      remaining = delay;
    }

    life.cleanup(reset);
    life.on(scope, 'visibilitychange', function () {
      if (scope.hidden) pause();
      else resume();
    });
    life.on(tile, 'mouseenter', reset);
    life.on(tile, 'focusin', reset);
    life.on(tile, 'mouseleave', resume);
    life.on(tile, 'focusout', function () { queueMicrotask(resume); });
    resume();
  });

  function homeRemaining(seconds) {
    var days = Math.floor(seconds / 86400);
    var hours = Math.floor(seconds / 3600) % 24;
    var minutes = Math.floor(seconds / 60) % 60;
    return days ? days + '天 ' + hours + '小时' :
      hours ? hours + '小时 ' + minutes + '分' : minutes ? minutes + '分钟' : '不足1分钟';
  }

  var seasonTimer;
  function updateHomeSeasons(scope) {
    if (seasonTimer !== undefined) window.clearTimeout(seasonTimer);
    var now = Math.floor(Date.now() / 1000);
    var next = Infinity;
    scope.querySelectorAll('.td2-home .td2-home-season-card').forEach(function (card) {
      var start = Number(card.dataset.start);
      var end = Number(card.dataset.end);
      var active = start <= now && now < end;
      card.classList.toggle('td2-home-season-off', !active);
      if (now < start && start < end) next = Math.min(next, start);
      if (!active) return;
      var left = end - now;
      var hours = Math.floor(left / 3600);
      var text = Math.floor(hours / 168) + '周 ' + (Math.floor(hours / 24) % 7) + '日 ' + (hours % 24) + '时';
      var time = card.querySelector('.td2-home-season-time');
      if (time.textContent !== text) time.textContent = text;
      var finish = card.querySelector('time[datetime]');
      if (finish) {
        var format = homeDateFormat();
        var deadline = homeDate(format, end).reading + (format ? ' 结束' : ' 结束（北京时间）');
        if (finish.textContent !== deadline) finish.textContent = deadline;
      }
      var ring = card.querySelector('.td2-home-ring');
      var elapsed = now - start;
      ring.style.setProperty('--td2-home-arc', (360 * elapsed / (end - start)).toFixed(4) + 'deg');
      ring.classList.toggle('td2-home-ring-filled', elapsed > 0);
      // Keep the arc moving between changes to the whole-hour reading.
      next = Math.min(next, end, now + left % 60 + 1);
    });
    if (Number.isFinite(next)) {
      seasonTimer = window.setTimeout(function () { updateHomeSeasons(scope); }, Math.min(2147483647, Math.max(1, next * 1000 - Date.now())));
    }
  }

  var eventDeck = null;
  var eventBoundaryTimer;

  function homeDateFormat(useServerTimeFor) {
    try {
      var zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      // 活动在上海时区沿用「北京时间」标记。无法识别本地时区时也使用这一读数。
      if (!zone || zone === useServerTimeFor) return null;
      var format = new Intl.DateTimeFormat('zh-CN', {timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset'});
      return typeof format.formatToParts === 'function' ? format : null;
    } catch (_) { return null; }
  }

  function homeDate(format, epoch, withYear) {
    var parts = {};
    if (!format) {
      var beijing = new Date((epoch + 8 * 3600) * 1000);
      parts.year = beijing.getUTCFullYear();
      parts.month = String(beijing.getUTCMonth() + 1);
      parts.day = String(beijing.getUTCDate());
      parts.hour = String(beijing.getUTCHours()).padStart(2, '0');
      parts.minute = String(beijing.getUTCMinutes()).padStart(2, '0');
      parts.timeZoneName = '北京时间';
    } else {
      format.formatToParts(epoch * 1000).forEach(function (part) { parts[part.type] = part.value; });
    }
    var date = withYear ? parts.year + '.' + parts.month.padStart(2, '0') + '.' + parts.day.padStart(2, '0') :
      parts.month + '月' + parts.day + '日';
    return {reading: date + ' ' + parts.hour + ':' + parts.minute,
      zone: parts.timeZoneName.replace('GMT', 'UTC').replace(/^UTC[+-]0$/, 'UTC')};
  }

  // 跨时区可能把月初的开放时间移到上月。只在日期改变时重新分组，保留原链接和时间窗。
  function localizeSchedule(list, format) {
    var rows = Array.from(list.querySelectorAll('.td2-st-entry'));
    var changed = false;
    rows.forEach(function (row) {
      var date = homeDate(format, Number(row.dataset.start), true).reading.slice(0, 10);
      if (row.dataset.date !== date) {
        row.dataset.date = date;
        changed = true;
      }
    });
    if (!changed) return;
    var months = list.querySelectorAll('.td2-st-month'), days = list.querySelector('.td2-st-day');
    var month, day, entries, previous = '';
    var fragment = document.createDocumentFragment();
    function group(sample) {
      var copy = sample.cloneNode(false);
      copy.appendChild(sample.firstElementChild.cloneNode(true));
      copy.appendChild(sample.lastElementChild.cloneNode(false));
      return copy;
    }
    rows.forEach(function (row) {
      var date = row.dataset.date, parts = date.split('.');
      if (date.slice(0, 7) !== previous.slice(0, 7)) {
        month = group(months[0]);
        month.querySelector('b').textContent = String(Number(parts[1]));
        month.querySelector('small').textContent = parts[0];
        fragment.appendChild(month);
      }
      if (date !== previous) {
        day = group(days);
        day.querySelector('b').textContent = parts[2];
        var weekday = new Date(Date.UTC(parts[0], Number(parts[1]) - 1, parts[2])).getUTCDay();
        day.querySelector('.td2-st-date span').textContent = '周' + '日一二三四五六'.charAt(weekday);
        month.lastElementChild.appendChild(day);
        entries = day.lastElementChild;
      }
      entries.appendChild(row);
      previous = date;
    });
    months.forEach(function (node) { node.remove(); });
    list.insertBefore(fragment, list.firstChild);
  }

  // 活动图鉴的每组已按开始时间、开放记录 ID 排序，奖励链接始终指向原场次。
  function updateBookOpening(list, labels) {
    var runs = list.querySelectorAll('.td2-st-run'), next, ended, past;
    runs.forEach(function (run) {
      var current = run.parentNode.dataset.state === 'active';
      if (run.dataset.state === 'archived') {
        if (current) {
          if (!ended || Number(run.dataset.end) > Number(ended.dataset.end)) ended = run;
        } else if (!past || Number(run.dataset.end) > Number(past.dataset.end)) past = run;
      } else if (!next && current) next = run;
      var link = run.querySelector('.td2-st-more a');
      if (link) {
        var text = run.dataset.state === 'archived' ? labels.pastAction : labels.action;
        if (text && text !== link.textContent) link.textContent = text;
      }
    });
    runs.forEach(function (run) {
      run.parentNode.classList.toggle('td2-st-hidden', run !== (next || ended || past));
    });
  }

  var topicTimer;
  function updateSeasonTopics(scope) {
    if (topicTimer !== undefined) window.clearTimeout(topicTimer);
    var topics = scope.querySelectorAll('.td2-season-topic');
    if (!topics.length) return;
    var now = Math.floor(Date.now() / 1000);
    var format = homeDateFormat();
    var next = Infinity;
    function setText(node, text) {
      if (node && node.textContent !== text) node.textContent = text;
    }
    topics.forEach(function (topic) {
      var detail = topic.querySelector('[data-season-section]');
      topic.querySelectorAll('[data-window]').forEach(function (row) {
        var start = Number(row.dataset.start), end = Number(row.dataset.end);
        var state = now < start ? 'upcoming' : now < end ? 'active' : 'archived';
        if (now < end) next = Math.min(next, now < start ? start : end);
        if (row.dataset.state !== state) row.dataset.state = state;
        if (row.dataset.show) row.classList.toggle('td2-st-hidden', state !== row.dataset.show);
        // An opening has one permalink as it moves from the schedule to the cards and history.
        if (row.dataset.show && row.matches('.td2-st-entry, .td2-st-card')) {
          if (row.dataset.show === state) row.id = 'event-' + row.dataset.window;
          else row.removeAttribute('id');
        }
        var badge = row.querySelector('.td2-st-status');
        if (badge && badge.closest('[data-window]') === row) setText(badge, state === 'archived' ? (badge.dataset.archive ? '已归档' : '已结束') :
          state === 'upcoming' ? badge.dataset.soon || '即将开放' : badge.dataset.notice ? '预告' : '进行中');
        var timer = row.querySelector('.td2-st-remaining');
        if (timer && timer.closest('[data-window]') === row) {
          var left = state === 'active' ? homeRemaining(end - now) : '';
          setText(timer, left ? (timer.dataset.nextScout ? left + '后更新' : '剩余 ' + left) : '');
          if (state === 'active') next = Math.min(next, now + (end - now) % 60 + 1);
        }
      });
      if (detail && detail.classList.contains('td2-st-book')) {
        detail.querySelectorAll('.td2-st-openings').forEach(function (list) { updateBookOpening(list, detail.dataset); });
      }
      topic.querySelectorAll('.td2-st-filter').forEach(function (list) {
        var empty = list.querySelector('.td2-st-empty, .td2-st-inactive');
        if (empty) empty.classList.toggle('td2-st-hidden', Array.from(list.querySelectorAll('[data-show]:not(.td2-st-hidden)'))
          .some(function (item) { return !item.parentElement.closest('.td2-st-hidden'); }));
      });
      topic.querySelectorAll('time[data-day]').forEach(function (day) {
        setText(day, homeDate(format, Number(day.dataset.day), true).reading.slice(5, 10));
      });
      topic.querySelectorAll('[data-calendar]').forEach(function (list) {
        var start = Number(list.dataset.from), end = Number(list.dataset.until || Infinity);
        list.classList.toggle('td2-st-hidden', now < start || now >= end);
        if (now < end) next = Math.min(next, now < start ? start : end);
      });
      topic.querySelectorAll('.td2-st-period').forEach(function (period) {
        var times = period.querySelectorAll('time[data-instant]');
        if (times.length !== 2) return;
        var a = homeDate(format, Number(times[0].dataset.instant), true);
        var b = homeDate(format, Number(times[1].dataset.instant), true);
        setText(times[0], period.classList.contains('td2-st-until') ? a.reading.slice(-5) : a.reading);
        setText(times[1], b.reading);
        var card = period.closest('.td2-st-card');
        if (card) (card.querySelector('.td2-st-card-link a') || card).title = period.textContent;
      });
      topic.querySelectorAll('.td2-st-dates').forEach(function (dates) {
        var start = homeDate(format, Number(dates.dataset.start), true).reading.slice(0, 10);
        var end = homeDate(format, Number(dates.dataset.end), true).reading.slice(0, 10);
        setText(dates, start + ' 至 ' + (start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end));
      });
      topic.querySelectorAll('.td2-st-schedule').forEach(function (list) {
        localizeSchedule(list, format);
      });
      if (detail && detail._td2SeasonRefresh) next = Math.min(next, detail._td2SeasonRefresh(now));
    });
    if (Number.isFinite(next)) {
      topicTimer = window.setTimeout(function () { updateSeasonTopics(scope); },
        Math.min(2147483647, Math.max(1, next * 1000 - Date.now())));
    }
  }

  function dissolveHomeCaption(caption) {
    if (!caption || !caption.clientWidth || !caption.clientHeight) return;
    var reveal = [.025, .22, .52, .80, .95, .99];
    var width = caption.clientWidth, height = caption.clientHeight;
    var canvas = document.createElement('canvas');
    canvas.width = width * reveal.length;
    canvas.height = height;
    canvas.style.width = (100 * reveal.length) + '%';
    var ctx = canvas.getContext('2d');
    if (!ctx || !canvas.animate) return;

    // 一组相邻小块共享出现时间，笔画从不规则的缺口中显现。
    var title = caption.querySelector('.td2-home-news-title');
    var cell = Math.max(2, Math.round(parseFloat(getComputedStyle(title).fontSize) / 7));
    var block = cell * 2, columns = Math.ceil(width / block);
    var clusters = Array.from({length: columns * Math.ceil(height / block)}, Math.random);
    ctx.fillStyle = getComputedStyle(caption).backgroundColor;
    ctx.fillRect(0, 0, canvas.width, height);
    for (var y = 0; y < height; y += cell) {
      for (var x = 0; x < width; x += cell) {
        var cluster = clusters[Math.floor(y / block) * columns + Math.floor(x / block)];
        var rank = cluster + (Math.random() - .5) * .24;
        for (var frame = 0; frame < reveal.length; frame++) {
          if (rank < reveal[frame]) ctx.clearRect(frame * width + x, y, Math.min(cell, width - x), cell);
        }
      }
    }
    var bounds = caption.getBoundingClientRect();
    caption.querySelectorAll('.td2-home-event-type, .td2-home-news-title, .td2-home-event-icon').forEach(function (part) {
      var range = document.createRange();
      range.selectNodeContents(part);
      var box = range.getBoundingClientRect();
      var style = getComputedStyle(part);
      ctx.fillStyle = part.classList.contains('td2-home-event-icon') ? '#fff' : style.color;
      ctx.globalAlpha = Number(style.opacity);
      for (var f = 0; f < 4; f++) {
        var count = Math.ceil(box.width / 50 * (1 - reveal[f]));
        for (var i = 0; i < count; i++) {
          var size = cell * (Math.random() < .3 ? 2 : 1);
          var px = box.left - bounds.left + Math.random() * Math.max(0, box.width - size);
          var py = box.top - bounds.top + Math.random() * Math.max(0, box.height - size);
          ctx.fillRect(f * width + Math.round(px), Math.round(py), size, size);
        }
      }
    });
    var overlay = document.createElement('span');
    overlay.className = 'td2-home-dissolve';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.appendChild(canvas);
    caption.appendChild(overlay);
    var animation = canvas.animate([{transform: 'none'}, {transform: 'translateX(-100%)'}], {
      duration: 200, easing: 'steps(' + reveal.length + ', end)'
    });
    animation.onfinish = animation.oncancel = function () { overlay.remove(); };
    return animation;
  }

  function mountHomeEvents(scope) {
    if (eventBoundaryTimer !== undefined) window.clearTimeout(eventBoundaryTimer);
    var panel = scope.querySelector('.td2-home .td2-home-events');
    var now = Math.floor(Date.now() / 1000);
    var next = Infinity;
    var format = panel && homeDateFormat('Asia/Shanghai');
    var slides = panel ? Array.from(panel.querySelectorAll('.td2-home-story')).filter(function (card) {
      if (!card.hasAttribute('data-start')) return true;
      var start = Number(card.dataset.start);
      var end = Number(card.dataset.end);
      var active = start <= now && now < end;
      card.classList.toggle('td2-home-event-off', !active);
      if (!active) {
        if (now < start) next = Math.min(next, start);
        return false;
      }
      next = Math.min(next, end);
      var remaining = card.querySelector('.td2-home-event-time');
      if (!remaining) return true;
      // 让时间提示和整卡都命中同一条真实链接，保留中键与键盘操作。
      var link = card.querySelector('.td2-home-card-link > a');
      var status = card.querySelector(':scope > .td2-home-event-status');
      if (link && status) {
        link.setAttribute('aria-label', card.getAttribute('aria-label'));
        link.appendChild(status);
      }
      var text = homeRemaining(end - now);
      if (remaining.textContent !== text) remaining.textContent = text;
      next = Math.min(next, now + (end - now) % 60 + 1);
      var a = homeDate(format, start), b = homeDate(format, end);
      remaining.parentElement.title = a.reading + (a.zone === b.zone ? '' : ' ' + a.zone) +
        ' 至 ' + b.reading + '（' + b.zone + '）';
      return true;
    }) : [];
    if (Number.isFinite(next)) {
      eventBoundaryTimer = window.setTimeout(function () { mountHomeEvents(scope); },
        Math.min(2147483647, Math.max(1, next * 1000 - Date.now())));
    }
    // 单张卡片进入轮播时也应保留键盘焦点。
    var selectedSlide = slides.find(function (slide) { return slide.contains(scope.activeElement); });
    var focusLabel = null;
    if (eventDeck) {
      if (eventDeck.panel === panel && slides.length === eventDeck.slides.length &&
          slides.every(function (slide, i) { return slide === eventDeck.slides[i]; })) return;
      if (eventDeck.panel === panel) {
        selectedSlide = panel.querySelector('.td2-home-story[aria-hidden="false"]');
        var focused = scope.activeElement;
        if (eventDeck.controls.contains(focused)) focusLabel = focused.getAttribute('aria-label');
        else if (selectedSlide && selectedSlide.contains(focused) && !slides.includes(selectedSlide)) focusLabel = '';
      }
      eventDeck.destroy();
      eventDeck = null;
    }
    if (slides.length < 2) {
      if (focusLabel !== null) {
        var heading = panel.querySelector('h2');
        heading.tabIndex = -1;
        heading.focus({preventScroll: true});
      }
      return;
    }

    var controls = document.createElement('div');
    controls.className = 'td2-home-event-controls';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '活动切换');
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var canHover = window.matchMedia('(hover: hover)');
    var current = Math.max(0, slides.indexOf(selectedSlide));
    var timer;
    var dissolve;
    var events = new AbortController();
    var options = {signal: events.signal};

    function button(parent, label, className) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = className;
      item.setAttribute('aria-label', label);
      item.title = label;
      parent.appendChild(item);
      return item;
    }
    function stepKey(key, label, direction) {
      var item = button(controls, label + '（' + key + '）', 'td2-home-event-key');
      item.setAttribute('aria-keyshortcuts', key);
      item.textContent = key;
      item.addEventListener('click', function () { step(direction); });
    }
    stepKey('Q', '上一项活动', -1);
    var dots = document.createElement('div');
    dots.className = 'td2-home-event-dots';
    controls.appendChild(dots);
    var selectors = slides.map(function (slide, index) {
      var item = button(dots, '显示' + slide.querySelector('.td2-home-news-title').textContent.trim(), 'td2-home-event-pick');
      item.addEventListener('click', function () { show(index); });
      return item;
    });
    stepKey('E', '下一项活动', 1);

    function show(index) {
      var changed = index !== current;
      if (changed && slides[current].contains(document.activeElement)) {
        selectors[index].focus({preventScroll: true});
      }
      current = index;
      slides.forEach(function (slide, i) {
        slide.inert = i !== current;
        slide.setAttribute('aria-hidden', String(i !== current));
        selectors[i].setAttribute('aria-pressed', String(i === current));
      });
      if (changed) {
        if (dissolve) dissolve.cancel();
        if (!motion.matches) dissolve = dissolveHomeCaption(slides[current].querySelector('.td2-home-news-caption'));
      }
      schedule();
    }
    function step(direction) {
      show((current + direction + slides.length) % slides.length);
    }
    function schedule() {
      window.clearTimeout(timer);
      if (events.signal.aborted || document.hidden || motion.matches) return;
      if ((canHover.matches && panel.matches(':hover')) || panel.querySelector(':focus-visible')) return;
      timer = window.setTimeout(function () { step(1); }, 12000);
    }
    document.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      var target = event.target;
      if (!target.closest || target.isContentEditable || target.closest('input, textarea, select, dialog, [role="dialog"], [role="textbox"], [role="searchbox"], [role="combobox"]')) return;
      if (target !== document.body && target !== document.documentElement && !panel.closest('.td2-home').contains(target)) return;
      var key = event.key.toLowerCase();
      var fromDot = dots.contains(target);
      if (key === 'q' || (fromDot && key === 'arrowleft')) step(-1);
      else if (key === 'e' || (fromDot && key === 'arrowright')) step(1);
      else return;
      event.preventDefault();
      if (fromDot) selectors[current].focus({preventScroll: true});
    }, options);
    panel.addEventListener('pointerenter', schedule, options);
    panel.addEventListener('pointerleave', schedule, options);
    panel.addEventListener('focusin', schedule, options);
    panel.addEventListener('focusout', function () { queueMicrotask(schedule); }, options);
    document.addEventListener('visibilitychange', schedule, options);
    canHover.addEventListener('change', schedule, options);
    motion.addEventListener('change', function () {
      if (motion.matches && dissolve) dissolve.cancel();
      schedule();
    }, options);
    panel.appendChild(controls);
    panel.classList.add('td2-home-rotating');
    show(current);
    if (focusLabel !== null) {
      var target = Array.from(controls.querySelectorAll('button')).find(function (item) {
        return item.getAttribute('aria-label') === focusLabel;
      });
      (target || selectors[current]).focus({preventScroll: true});
    }
    eventDeck = {panel: panel, slides: slides, controls: controls, destroy: function () {
      events.abort();
      window.clearTimeout(timer);
      if (dissolve) dissolve.cancel();
      controls.remove();
      panel.classList.remove('td2-home-rotating');
      slides.forEach(function (slide) { slide.inert = false; slide.removeAttribute('aria-hidden'); });
    }};
  }



  function readerElement(tag, className, label) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (label) node.textContent = label;
    return node;
  }

  function readerRule(vertical) {
    var rule = readerElement('div', vertical ? 'a-hr v' : 'a-hr');
    rule.setAttribute('aria-hidden', 'true');
    return rule;
  }

  function inspectorHeading(label) {
    var heading = readerElement('div', 'a-sh', label);
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '3');
    return heading;
  }

  function inspectorIdentity(top) {
    if (!top) return;
    var box = top.querySelector('.td2-brand-infobox');
    if (!box) return;
    box.classList.add('a-hero');
    var name = box.querySelector('.td2-brand-name-zh');
    var english = top.querySelector('.td2-brand-name-en');
    if (name && english) name.after(english);
  }

  function inspectorMaterialList(container, rows) {
    var base = readerElement('div');
    var special = readerElement('div');
    rows.forEach(function (row) {
      if (row.parentElement.title && !row.title) row.title = row.parentElement.title;
      var isSpecial = /td2-material-(?:high[-_]end|yellow|exotic|gear[-_]set|legendary)(?:\s|$)/.test(row.className);
      (isSpecial ? special : base).appendChild(row);
    });
    if (base.childElementCount && special.childElementCount) {
      container.classList.add('a-salv-split');
      base.prepend(readerElement('div', 'a-salv-hd', '基础材料'));
      special.prepend(readerElement('div', 'a-salv-hd', '部位与套装材料'));
      container.append(base, readerRule(true), special);
    } else {
      container.classList.add('a-salv-single');
      container.appendChild(base.childElementCount ? base : special);
    }
  }

  function inspectorBonuses(root) {
    var bonuses = root.querySelector('.td2-brand-bonuses');
    if (!bonuses) return;
    bonuses.classList.add('a-bonus');
    Array.from(bonuses.querySelectorAll('.td2-gear-effect-group')).forEach(function (group) {
      var label = group.querySelector('.td2-gear-effect-title');
      if (!label) return;
      var values = readerElement('div', 'val');
      Array.from(group.children).forEach(function (node) { if (node !== label) values.appendChild(node); });
      group.classList.add('a-bonus-row');
      label.classList.add('cnt');
      group.appendChild(values);
    });
    Array.from(bonuses.querySelectorAll('.td2-brand-effect')).forEach(function (row) {
      var count = /brand_bonus_(\d+)/.exec(row.id);
      if (!count) return;
      var values = readerElement('div', 'val');
      while (row.firstChild) values.appendChild(row.firstChild);
      row.classList.add('a-bonus-row');
      row.append(readerElement('span', 'cnt', count[1] + ' 件'), values);
    });
  }

  function fadePanel(panel) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
    return Array.from(panel.children).filter(function (node) {
      if (node.hidden || !node.animate) return false;
      var rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight &&
        rect.right > 0 && rect.left < window.innerWidth;
    }).slice(0, 8).map(function (node, i) {
      return node.animate([{opacity: .4}, {opacity: 1}], {duration: 115, delay: i * 6, easing: 'ease-out'});
    });
  }

  function inspectorChoices(root, cards, labels, weapon) {
    if (!cards.length) return;
    var menu = readerElement('div', 'td2-inspector-choices g-tiles' + (weapon ? ' wpn' : ''));
    var selected = -1;
    var controls = [];
    menu.setAttribute('role', 'tablist');
    menu.setAttribute('aria-label', weapon ? '型号' : '部位');
    var details = readerElement('div', 'a-detail');
    var placement = weapon ? labels[labels.length - 1].top : cards[0].parentElement;
    if (weapon) placement.after(menu, details);
    else placement.before(menu, details);
    cards.forEach(function (panel, index) {
      var label = labels[index];
      var official = label.heading.querySelector('.mw-headline[id]');
      if (!panel.id) panel.id = 'td2-' + (weapon ? 'weapon' : 'part') + '-' + (index + 1);
      panel.setAttribute('data-td2-inspector-detail', '');
      if (cards.length > 1 && label.named) {
        var heading = panel.parentElement.previousElementSibling;
        if (heading && heading.classList.contains('td2-inspector-anchor')) heading.setAttribute('data-td2-inspector-named', '');
        panel.setAttribute('data-td2-inspector-named', '');
      }
      details.appendChild(panel);
      if (cards.length === 1) return;
      if (index && label.named && !labels[index - 1].named) menu.appendChild(readerRule(true));
      var link = readerElement('a', 'g-tile' + (weapon ? ' wpn' : '') + (label.named ? ' named' : ''));
      link.href = '#' + encodeURIComponent(official ? official.id : label.heading.id || panel.id);
      link.id = panel.id + '-tab';
      link.setAttribute('role', 'tab');
      link.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', link.id);
      if (label.icon) {
        var glyph = label.icon.cloneNode(true);
        glyph.alt = '';
        glyph.classList.add('g-pic');
        link.appendChild(glyph);
      }
      link.appendChild(readerElement('span', 'g-name', label.heading.textContent.trim()));
      menu.appendChild(link);
      controls.push(link);
    });
    if (cards.length === 1) menu.remove();

    function select(index, writeHash, animate) {
      if (selected === index) return false;
      selected = index;
      cards.forEach(function (panel, i) {
        panel.hidden = i !== index;
        if (weapon) labels[i].top.hidden = panel.hidden;
        if (controls[i]) {
          controls[i].setAttribute('aria-selected', String(i === index));
          controls[i].tabIndex = i === index ? 0 : -1;
        }
      });
      if (labels[index].sources) {
        labels.forEach(function (label) { label.sources.hidden = label.sources !== labels[index].sources; });
      }
      updateInspectorMode(root);
      if (writeHash && controls[index] && controls[index].hash !== location.hash) {
        history.pushState(null, '', controls[index].hash);
      }
      if (animate) fadePanel(cards[index]);
      return true;
    }
    controls.forEach(function (link, index) {
      link.addEventListener('click', function (event) {
        if (event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        select(index, true, true);
      });
      link.addEventListener('keydown', function (event) {
        var next = index;
        if (event.key === 'ArrowLeft') next = (index + cards.length - 1) % cards.length;
        else if (event.key === 'ArrowRight') next = (index + 1) % cards.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = cards.length - 1;
        else if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        select(next, true, true);
        controls[next].focus();
      });
    });
    root._td2InspectorSelect = function (target) {
      if (!target) return select(0, false, false);
      var index = cards.indexOf(target.closest('[data-td2-inspector-detail]'));
      if (index < 0 && weapon) index = labels.findIndex(function (label) { return label.top.contains(target); });
      return index >= 0 && select(index, false, false);
    };
    var canonical = document.querySelector('link[rel="canonical"]');
    var target = sectionTarget(location.hash || (canonical && new URL(canonical.href).hash));
    if (!root._td2InspectorSelect(target)) select(0, false, false);
  }

  function mountAppearances(root) {
    var logo = root.querySelector('.a-hero .td2-brand-logo img');
    var galleries = Array.from(root.querySelectorAll('.td2-looks, .td2-skin-gallery'));
    function expand(open) {
      galleries.forEach(function (gallery) {
        gallery.hidden = !open;
        gallery.previousElementSibling.firstElementChild.setAttribute('aria-expanded', String(open));
      });
    }
    galleries.forEach(function (gallery) {
      var heading = gallery.previousElementSibling;
      var toggle = readerElement('button', 'a-sh td2-looks-toggle', heading.textContent);
      gallery.id = gallery.closest('[data-td2-inspector-detail]').id + '-looks';
      toggle.type = 'button';
      toggle.setAttribute('aria-controls', gallery.id);
      toggle.addEventListener('click', function () { expand(gallery.hidden); });
      heading.classList.remove('a-sh');
      heading.replaceChildren(toggle);
      if (logo) gallery.querySelectorAll('.td2-look-visual').forEach(function (visual) {
        var mark = logo.cloneNode(false);
        mark.className = 'td2-look-mark';
        mark.alt = '';
        visual.prepend(mark);
      });
    });
    var target = sectionTarget(location.hash);
    expand(!!target && galleries.some(function (gallery) { return gallery.contains(target); }));
  }

  function mountInspectorFamily(root) {
    var grids = Array.from(root.children).filter(function (node) { return node.matches('.td2-equipment-grid'); });
    var slots = grids[0] && Array.from(grids[0].children).filter(function (node) { return node.matches('.td2-equipment-card'); });
    if (!slots || !slots.length) return;
    var namedGrid = root.querySelector('.td2-named-grid');
    var named = namedGrid ? Array.from(namedGrid.children) : [];
    var salvage = grids.length > 1 && grids[grids.length - 1];
    if (salvage === namedGrid || !salvage || !salvage.querySelector('.td2-material-row')) salvage = null;
    var salvageCards = salvage ? Array.from(salvage.children) : [];
    var labels = slots.concat(named).map(function (card) {
      return {heading: card.querySelector('.td2-equipment-heading-zh'),
        icon: card.querySelector('.td2-equipment-heading-icon img'), named: named.indexOf(card) >= 0};
    });
    if (labels.some(function (label) { return !label.heading; })) return;
    var decks = [grids[0], namedGrid];
    if (salvageCards.length === slots.length) {
      var oldHeading = salvage.previousElementSibling;
      salvageCards.forEach(function (section, index) {
        var rows = Array.from(section.querySelectorAll('.td2-material-row'));
        if (!rows.length) return;
        var materials = readerElement('div');
        var heading = index === 0 && oldHeading ? oldHeading : inspectorHeading('分解产物');
        heading.classList.add('a-sh');
        slots[index].append(heading, materials);
        inspectorMaterialList(materials, rows);
        // Preserve associated qualifiers and anchors from the original rendering.
        var title = section.querySelector('.td2-equipment-heading-card');
        if (title) title.remove();
        if (section.textContent.trim() || section.querySelector('[id]')) slots[index].appendChild(section);
        else section.remove();
      });
      decks.push(salvage);
    }
    decks.forEach(function (grid) {
      if (!grid) return;
      var heading = grid.previousElementSibling;
      if (heading && heading.matches('h2, .mw-heading2')) heading.classList.add('td2-inspector-anchor');
    });
    slots.concat(named).forEach(function (card) {
      var attrs = card.querySelector('.td2-equipment-attributes');
      if (attrs) attrs.before(inspectorHeading('装备属性'));
    });
    // Reuse the original Lua source columns so anchors and links stay intact.
    var ordinarySources = root.querySelector(':scope > .td2-inspector-sources');
    if (ordinarySources && named.length) {
      labels.forEach(function (label, i) {
        var own = label.named && named[i - slots.length].querySelector(':scope > .td2-inspector-sources');
        label.sources = own || ordinarySources;
        if (!own) return;
        var divider = own.previousElementSibling;
        if (divider && divider.matches('.td2-divider-soft')) divider.remove();
        own.setAttribute('aria-label', label.heading.textContent.trim() + '制作与获取');
        ordinarySources.after(own);
      });
    }
    inspectorChoices(root, slots.concat(named), labels, false);
    mountAppearances(root);
    var acquisition = Array.from(root.children).find(function (child) {
      return child.matches('h2, .mw-heading2') && child.textContent.trim() === '制作与获取';
    });
    if (acquisition) acquisition.before(readerRule(false));
    decks.forEach(function (grid) { if (grid && !grid.childElementCount) grid.remove(); });
    inspectorBonuses(root);
  }

  function mountInspectorWeapon(root) {
    var cards = Array.from(root.querySelectorAll('.td2-weapon-unit'));
    if (!cards.length) return;
    var labels = cards.map(function (card) {
      return {top: card.querySelector('.td2-brand-top'), heading: card.querySelector('.td2-brand-name-zh'),
        icon: card.querySelector('.td2-brand-logo img'), named: card.classList.contains('td2-weapon-named')};
    });
    if (labels.some(function (label) { return !label.top || !label.heading; })) return;
    var list = root.querySelector('.td2-weapon-named-list');
    if (list && list.previousElementSibling) list.previousElementSibling.classList.add('td2-inspector-anchor');
    labels.forEach(function (label) {
      cards[0].before(label.top);
      inspectorIdentity(label.top);
      if (label.named) label.top.setAttribute('data-td2-inspector-named', '');
    });
    inspectorChoices(root, cards, labels, true);
    mountAppearances(root);
    if (list) list.remove();
    cards.forEach(function (card) {
      var control = card.querySelector('.td2-weapon-control');
      if (control) {
        Array.from(card.querySelectorAll('.td2-weapon-control')).forEach(function (item) {
          var value = item.querySelector('.td2-weapon-control-value');
          var meter = item.querySelector('.td2-weapon-bar');
          if (value && meter) meter.before(value);
        });
      }
      var first = card.firstElementChild;
      if (first && first.matches('h2, .mw-heading2') && first.textContent.trim() === '武器属性') {
        first.classList.add('td2-inspector-anchor');
      }
    });
  }

  function inspectorGearRows(root) {
    root.querySelectorAll('.td2-equipment-attributes').forEach(function (attributes) {
      var last;
      Array.from(attributes.querySelectorAll('.td2-equipment-row')).forEach(function (row) {
        var icon = row.querySelector(':scope > .td2-icon');
        var label = row.querySelector(':scope > .td2-row-label');
        var key = icon && icon.getAttribute('data-icon-key');
        if (key === 'equipment_row/talent_slot' && root.classList.contains('td2-gear-set')) {
          row.querySelectorAll('.td2-row-value a[href^="#"]').forEach(function (link) {
            link.replaceWith.apply(link, Array.from(link.childNodes));
          });
        }
        var kinds = new Set();
        row.querySelectorAll('.td2-row-value :is([data-icon-key="state/red"],[data-icon-key="state/blue"],[data-icon-key="state/yellow"])').forEach(function (glyph) {
          kinds.add(glyph.getAttribute('data-icon-key'));
        });
        if (kinds.size > 1) row.classList.add('td2-inspector-mixed');
        if (key && label && last && last.key === key && last.label === label.textContent.trim()) {
          row.classList.add('td2-inspector-continuation');
          row.previousElementSibling.classList.add('td2-inspector-continued');
          icon.setAttribute('aria-hidden', 'true');
          label.setAttribute('aria-hidden', 'true');
        }
        last = label && {key: key, label: label.textContent.trim()};
      });
    });
  }

  function inspectorSources(root) {
    root.querySelectorAll('.td2-source-heading').forEach(function (first) {
      if (first.closest('.td2-inspector-sources')) return;
      var columns = [];
      var node = first;
      while (node) {
        if (node.matches('.td2-source-heading')) columns.push([]);
        else if (!node.matches('.td2-divider-soft, .td2-acquisition-result, .td2-ordinary-blueprints, ul, ol, p, dl')) break;
        columns[columns.length - 1].push(node);
        node = node.nextElementSibling;
      }
      if (columns.length < 2) return;
      var grid = readerElement('div', 'td2-inspector-sources');
      first.before(grid);
      columns.forEach(function (contents) {
        var panel = readerElement('div', 'td2-inspector-source');
        contents.forEach(function (part) { panel.appendChild(part); });
        grid.appendChild(panel);
      });
    });
  }

  function pruneNamedToc(scope) {
    var toc = scope.getElementById('toc');
    if (!toc || !scope.querySelector('.td2-inspector-choices .g-tile.named')) return;
    // 皮肤可能将子项展平。按片段定位原章节和具名面板，只移除目录项。
    var changed = false;
    toc.querySelectorAll('a[href^="#"]').forEach(function (link) {
      var target = sectionTarget(link.hash);
      if (!target || !target.closest('[data-td2-inspector-named]')) return;
      var item = link.closest('li');
      if (item && toc.contains(item)) {
        item.remove();
        changed = true;
      }
    });
    if (changed) refreshSectionLayout();
  }

  function mountInspectors(scope) {
    scope.querySelectorAll('[data-td2-inspector]:not([data-td2-inspector-ready])').forEach(function (root) {
      root.setAttribute('data-td2-inspector-ready', '');
      var kind = root.getAttribute('data-td2-inspector');
      if (kind === 'family') inspectorSources(root);
      if (kind === 'weapon') mountInspectorWeapon(root);
      else {
        inspectorIdentity(root.querySelector('.td2-brand-top'));
        if (kind === 'family') mountInspectorFamily(root);
        inspectorGearRows(root);
      }
      if (kind !== 'family') inspectorSources(root);
    });
    pruneNamedToc(scope);
  }

  function mountSkills(scope) {
    Array.from(scope.querySelectorAll('.td2-skills')).forEach(function (root) {
      if (root._td2SkillSelect) return;
      var panels = Array.from(root.querySelectorAll('[data-panel]'));
      var cards = Array.from(root.querySelectorAll('.td2-skill-tab'));
      if (!cards.length) return;
      var tabs = cards.map(function (card) { return card.querySelector('.td2-navbox-name a'); });
      var fades = [];
      function select(index, writeHash, animate) {
        if (index < 0 || index >= panels.length) return;
        var changed = root.getAttribute('data-current-variant') !== panels[index].id;
        var id = panels[index].getAttribute('data-panel');
        panels.forEach(function (panel, i) {
          if (i === index) panel.removeAttribute('hidden');
          else panel.setAttribute('hidden', 'until-found');
          tabs[i].setAttribute('aria-selected', String(i === index));
          tabs[i].tabIndex = i === index ? 0 : -1;
          cards[i].classList.toggle('td2-navbox-current', i === index);
        });
        Array.from(root.querySelectorAll('[data-for-variant]')).forEach(function (part) {
          part.hidden = part.getAttribute('data-for-variant') !== id;
        });
        Array.from(root.querySelectorAll('[data-linked-variants]')).forEach(function (row) {
          row.classList.toggle('td2-skill-muted', row.getAttribute('data-linked-variants').split(' ').indexOf(id) < 0);
        });
        if (writeHash && sectionTarget(location.hash) !== panels[index]) {
          history.pushState(null, '', '#' + encodeURIComponent(panels[index].id));
        }
        root.setAttribute('data-current-variant', panels[index].id);
        updateInspectorMode(root);
        mountEquipmentNavigation(scope);
        if (changed) {
          fades.forEach(function (fade) { fade.cancel(); });
          fades = animate ? fadePanel(panels[index]) : [];
        }
      }
      function movement(key,index,count,back,forward) {
        if (key === back) return (index+count-1)%count;
        if (key === forward) return (index+1)%count;
        if (key === 'Home') return 0;
        if (key === 'End') return count-1;
        if (key === ' ' || key === 'Enter') return index;
        return -1;
      }
      root._td2SkillSelect = function (panel) { select(panels.indexOf(panel), false); };
      root.querySelector('.td2-skill-tabs').setAttribute('role', 'tablist');
      cards.forEach(function (card, index) {
        var tab = tabs[index], panel = panels[index];
        tab.id = 'skill-tab-' + card.getAttribute('data-variant');
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', panel.id);
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tab.id);
        card.addEventListener('click', function (e) {
          if (e.button || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
          e.preventDefault();
          select(index, true, e.isTrusted);
          tab.focus({preventScroll:true});
        });
        tab.addEventListener('keydown', function (e) {
          var next = movement(e.key,index,tabs.length,'ArrowLeft','ArrowRight');
          if (next < 0) return;
          e.preventDefault();
          select(next, true, e.isTrusted);
          tabs[next].focus();
        });
        panel.addEventListener('beforematch', function () { select(index,true); });
      });
      Array.from(root.querySelectorAll('.td2-skill-mode')).forEach(function (block) {
        var rows = Array.from(block.querySelectorAll('tr[data-tier]'));
        var labels = block.querySelectorAll('.td2-skill-level');
        var readings = Array.from(block.querySelectorAll('[data-tier-values]')).map(function (node) {
          var unit = node.nextElementSibling;
          return {node: node, values: node.getAttribute('data-tier-values').split('|'), unit: unit};
        });
        var meter = block.querySelector('.td2-skill-meter');
        var segments = Array.from(meter.children);
        var table = rows[0].closest('table');
        var header = table.rows[0];
        table.createTHead().appendChild(header);
        rows[0].parentElement.setAttribute('role','radiogroup');
        rows[0].parentElement.setAttribute('aria-label',table.getAttribute('aria-label'));
        function setTier(index) {
          rows.forEach(function (r,i) {
            r.setAttribute('aria-checked',String(i===index));
            r.tabIndex = i===index ? 0 : -1;
          });
          readings.forEach(function (reading) {
            var value = reading.values[index], base = reading.values[0];
            reading.node.textContent = value;
            if (reading.unit) reading.unit.hidden = value === '—';
            if (value !== base && !reading.hint) {
              var suffix = reading.unit && base !== '—' ? reading.unit.textContent : '';
              reading.hint = readerElement('small', 'td2-skill-base', '分阶 0：' + base + suffix);
              reading.node.parentElement.appendChild(reading.hint);
            }
            if (reading.hint) reading.hint.hidden = value === base;
          });
          var label = rows[index].querySelector('.td2-skill-tier-label').textContent;
          labels.forEach(function (n) { n.textContent = label; });
          meter.setAttribute('aria-label',label);
          meter.title = label;
          meter.classList.toggle('is-overcharged',index > segments.length);
          segments.forEach(function (segment,i) { segment.classList.toggle('filled',i < index); });
          Array.from(block.querySelectorAll('[data-talent-tier]')).forEach(function (n) {
            n.classList.toggle('td2-skill-boost', Number(n.getAttribute('data-talent-tier')) === index);
          });
        }
        rows.forEach(function (row,i) {
          row.setAttribute('role','radio');
          row.addEventListener('click',function () { setTier(i); row.focus({preventScroll:true}); });
          row.addEventListener('keydown',function (e) {
            var next=movement(e.key,i,rows.length,'ArrowUp','ArrowDown');
            if (next < 0) return;
            e.preventDefault();
            setTier(next);
            rows[next].focus();
          });
        });
        setTier(0);
      });
      var mods = root.querySelector('.td2-skill-mods');
      if (mods && mods.querySelector('[data-linked-variants]')) {
        var heading = mods.previousElementSibling;
        if (heading && heading.matches('.mw-heading2')) heading = heading.querySelector('h2');
        if (heading && heading.matches('h2')) {
          heading.appendChild(readerElement('span', 'td2-skill-mod-hint', '暗淡 = 当前变体不适用'));
        }
      }
      root.classList.add('td2-skill-ready');
      // 灰机按片段重定向时，canonical 已指向变体，地址栏会稍后才更新。
      var canonical = scope.querySelector('link[rel="canonical"]');
      var target = sectionTarget(location.hash || (canonical && new URL(canonical.href).hash));
      select(Math.max(0,panels.indexOf(target && target.closest('[data-panel]'))),false);
    });
  }
  var pageScripts = {};
  // Production binds the matching runtime, style and first data group.
  var atlasRelease = null;
  var atlasScript, atlasStyle, atlasRoot, atlasController;
  function loadEnemyAtlas(scope) {
    if (!atlasRelease || typeof mw === 'undefined' || !window.CSSScopeRule ||
        !window.DecompressionStream || !window.crypto || !window.crypto.subtle) return;
    var root = scope.querySelector('.td2-atlas[data-atlas="1"]');
    if (atlasRoot === root) return;
    if (atlasController) atlasController.abort();
    atlasRoot = root;
    if (!root) return;
    var controller = atlasController = new AbortController();
    var signal = controller.signal;
    function retry() {
      if (signal.aborted || !root.isConnected) return;
      controller.abort();
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = '重新加载图鉴';
      button.addEventListener('click', function () {
        button.remove();
        atlasRoot = null;
        loadEnemyAtlas(document);
      }, {once: true});
      root.appendChild(button);
    }
    Promise.resolve(mw.loader.using('mediawiki.util')).then(function () {
      if (signal.aborted) return;
      if (!atlasStyle) {
        atlasStyle = new Promise(function (resolve, reject) {
          var link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = mw.util.getUrl(atlasRelease.style, {action:'raw', ctype:'text/css'});
          link.onload = resolve;
          link.onerror = function () { link.remove(); atlasStyle = null; reject(new Error('图鉴样式加载失败')); };
          document.head.appendChild(link);
        });
      }
      if (!atlasScript) {
        atlasScript = Promise.resolve(mw.loader.getScript(mw.util.getUrl(atlasRelease.script, {action:'raw', ctype:'text/javascript'}))).then(function () {
          if (!document._td2BrandSetsRuntime.atlas) throw new Error('图鉴入口加载失败');
          return document._td2BrandSetsRuntime.atlas;
        }).catch(function (error) { atlasScript = null; throw error; });
      }
      var first = fetch(mw.util.getUrl(atlasRelease.first, {action:'raw', ctype:'text/javascript'}), {signal:signal})
        .then(function (response) {
          if (!response.ok) throw new Error('图鉴资料读取失败');
          return response.json();
        });
      return Promise.all([atlasScript, atlasStyle, first]).then(function (parts) {
        if (root.isConnected && !signal.aborted) return parts[0](root, signal, parts[2]);
      });
    }).catch(retry);
  }

  function sizePageTool(scope, root) {
    function measure() {
      if (!root.isConnected) return;
      var top = root.getBoundingClientRect().top + window.scrollY;
      var height = Math.max(0, Math.ceil(top)) + 'px';
      if (root.style.getPropertyValue('--td2-calculator-top') !== height) {
        root.style.setProperty('--td2-calculator-top', height);
      }
    }
    measure();
    var heading = scope.getElementById('firstHeading');
    if (heading && root._td2Heading !== heading && typeof ResizeObserver !== 'undefined') {
      if (root._td2HeadingObserver) root._td2HeadingObserver.disconnect();
      root._td2Heading = heading;
      // 皮肤顶栏也会改变正文起点。下一帧再调整高度，避免在同一轮观察中改写被观察的布局。
      root._td2HeadingObserver = new ResizeObserver(function () {
        if (root.isConnected) return requestAnimationFrame(measure);
        root._td2HeadingObserver.disconnect();
      });
      root._td2HeadingObserver.observe(heading);
      root._td2HeadingObserver.observe(root);
      root._td2HeadingObserver.observe(scope.body);
    }
  }

  function pageToolFailure(label, retry) {
    var status = readerElement('div', 'td2-calculator-status');
    status.setAttribute('role', 'alert');
    var box = readerElement('div', 'td2-calculator-alert');
    var head = readerElement('div', 'td2-calculator-alert-head');
    var icon = readerElement('i', 'td2-calculator-alert-icon');
    icon.setAttribute('aria-hidden', 'true');
    head.append(readerElement('span', '', '注意：'), icon);
    var body = readerElement('div', 'td2-calculator-alert-body');
    body.appendChild(readerElement('span', '', label));
    box.append(head, body);
    var button = readerElement('button');
    button.type = 'button';
    var key = readerElement('i', 'td2-calculator-key');
    key.setAttribute('aria-hidden', 'true');
    button.append(key, readerElement('span', '', '重试'));
    button.addEventListener('click', retry, {once: true});
    status.append(box, button);
    return status;
  }

  function pageScript(title, mount) {
    if (!pageScripts[title]) {
      pageScripts[title] = Promise.resolve(mw.loader.using('mediawiki.util')).then(function () {
        return mw.loader.getScript(mw.util.getUrl(title, {action: 'raw', ctype: 'text/javascript'}));
      }).then(function () {
        if (!document._td2BrandSetsRuntime[mount]) throw new Error(title + '加载失败');
        return document._td2BrandSetsRuntime[mount];
      }).catch(function (error) {
        pageScripts[title] = null;
        throw error;
      });
    }
    return pageScripts[title];
  }

  function enhancePage(scope, selector, title, mount) {
    var runtime = document._td2BrandSetsRuntime;
    if (runtime[mount]) {
      runtime[mount](scope);
    } else if (scope.querySelector(selector) && typeof mw !== 'undefined' && mw.loader && mw.loader.using) {
      // Optional controls only. On load failure leave the server-rendered document intact.
      pageScript(title, mount).then(function (start) {
        start(scope);
        if (mount === 'initSeasonDetails') updateSeasonTopics(scope);
      }).catch(function () {});
    }
  }

  function loadPageTool(scope, selector, title, mount, label, life) {
    var root = scope.querySelector(selector);
    if (!root) return;
    var signal = life && life.signal;
    sizePageTool(scope, root);
    if (root.hasAttribute('data-mounted')) return;
    root.setAttribute('data-mounted', '');
    var loading = root.querySelector('.td2-calculator-status');
    var initial = Array.from(root.childNodes);
    function fail(reason) {
      root.removeEventListener('td2-tool-error', fail);
      if (!root.isConnected || signal && signal.aborted) return;
      root.removeAttribute('data-state');
      root.replaceChildren.apply(root, initial);
      var message = label + '加载失败，请稍后再试一次。';
      if (reason && reason.type === 'td2-tool-error') message = reason.detail;
      if (reason && reason.name === 'NotSupportedError') message = reason.message;
      var error = pageToolFailure(message, function () {
        error.replaceWith(loading);
        root.removeAttribute('data-mounted');
        loadPageTool(scope, selector, title, mount, label, life);
      });
      loading.replaceWith(error);
      if (scope.activeElement === scope.body) error.querySelector('button').focus({preventScroll: true});
    }
    root.addEventListener('td2-tool-error', fail, {signal: signal});
    var ready = pageScript(title, mount);
    if (mount === 'mountEquipmentQuery') {
      ready = Promise.all([ready, pageScript('Gadget:TD2WeaponPlots.js', 'weaponPlots')]).then(function (pair) {
        return function () { return pair[0](root, life); };
      });
    }
    ready.then(function (start) {
      if (root.isConnected && !(signal && signal.aborted)) return start(root, signal);
    }).then(function () {
      if (!root.isConnected || signal && signal.aborted) return;
      loading.remove();
    }).catch(fail);
  }

  function pageTool(selector, title, mount, label) {
    return mountTopic(selector, function (root, life) {
      var initial = Array.from(root.childNodes);
      life.cleanup(function () {
        if (root._td2HeadingObserver) root._td2HeadingObserver.disconnect();
        root._td2Heading = null;
        root.removeAttribute('data-mounted');
        root.replaceChildren.apply(root, initial);
      });
      loadPageTool(root.ownerDocument, selector, title, mount, label, life);
    });
  }
  var mountRanking = pageTool('#td2-tier', 'Gadget:TD2TierList.js', 'mountTierList', '排名');
  var mountQueryPage = pageTool('#td2-equipment-query', 'Gadget:TD2EquipmentQuery.js', 'mountEquipmentQuery', '装备与武器查询');

  function initBrandSets(root) {
    // 内容钩子、观察器和重复加载都可能早于解析结束。等 DOMContentLoaded 再采集整页的面板与表格行。
    if (document.readyState === "loading") return;
    var node = root && root[0] ? root[0] : root;
    var scope = node && node.ownerDocument ? node.ownerDocument : document;
    mountHomeServerStatus(scope);
    loadEnemyAtlas(scope);
    var article = scope.querySelector('#mw-content-text');
    if (article) unwrapSkinSections(article);
    mountInspectors(scope);
    enhancePage(scope, '.td2-inspector .td2-source-heading a[href*="#item"]', 'Gadget:TD2EquipmentRecipes.js', 'initEquipmentRecipes');
    mountSkills(scope);
    enhancePage(scope, '[data-season-section] :is(.sd-rail, .sd-all, .sd-tiers, [data-levels])', 'Gadget:TD2Season.js', 'initSeasonDetails');
    enhancePage(scope, '[data-progress]', 'Gadget:TD2Progress.js', 'initProgress');
    enhancePage(scope, '[data-map]', 'Gadget:TD2Map.js', 'initMap');
    enhancePage(scope, '.td2-radio, [data-progress] [data-spoken]', 'Gadget:TD2Comms.js', 'initComms');
    mountSchedules(scope);
    mountEquipmentNavigation(scope);
    if (document._td2NavboxMotion) document._td2NavboxMotion();
    mountPageActions(scope);
    mountRanking(scope);
    mountQueryPage(scope);
    loadPageTool(scope, '#td2-tier-range', 'Gadget:TD2TierRange.js', 'mountTierRange', '靶场');
    loadPageTool(scope, '#td2-talents', 'Gadget:TD2Talents.js', 'mountTalents', '天赋');
    loadPageTool(scope, '#td2-specializations', 'Gadget:TD2Specializations.js', 'mountSpecializations', '专长');
    loadPageTool(scope, '#td2-expertise', 'Gadget:TD2Expertise.js', 'mountExpertise', '专精');
    if (document._td2BrandSetsRuntime.initThreatVision) document._td2BrandSetsRuntime.initThreatVision(scope);
    if (document._td2BrandSetsRuntime.initWeaponCharts) document._td2BrandSetsRuntime.initWeaponCharts(scope);
    if (document._td2BrandSetsRuntime.initArticleKit) document._td2BrandSetsRuntime.initArticleKit(scope);
    var anchor = scope.querySelector(".td2-brand, [data-td2-growth-mode]");
    var panels = Array.from(scope.querySelectorAll(".td2-brand-panel"));
    var previous = modeControls || scope.querySelector(".td2-brand-mode-controls");
    if (previous && previous.choose) previous.choose(previous.getAttribute("data-mode") || "PvE");
    if (anchor && (panels.length || anchor.matches('[data-td2-inspector], [data-td2-growth-mode]')) && !previous) {
      var controls = document.createElement("div");
      controls.className = "td2-brand-mode-controls";
      controls.setAttribute("role", "group");
      controls.setAttribute("aria-label", "选择 PvE 或 PvP 数值");
      var buttons = [];
      function choose(mode) {
        controls.setAttribute("data-mode", mode);
        var growth = scope.querySelector('[data-td2-growth-mode]');
        if (growth && growth.dataset.td2GrowthMode !== mode) {
          growth.dataset.td2GrowthMode = mode;
          growth.dispatchEvent(new Event('td2-mode-change'));
        }
        Array.from(scope.querySelectorAll(".td2-brand-panel")).forEach(function (panel) {
          var active = panel.classList.contains("td2-brand-" + mode.toLowerCase());
          panel.hidden = !active;
          panel.classList.toggle("td2-mode-pvp", active && mode === "PvP");
        });
        buttons.forEach(function (button) { button.setAttribute("aria-pressed", String(button.textContent === mode)); });
        updateNotesVisibility();
      }
      function requestMode(mode, showNote) {
        if (controls.getAttribute('aria-disabled') === 'true') {
          if (showNote) {
            controls.removeAttribute('data-mode-note-dismissed');
            controls.toggleAttribute('data-mode-note-open');
          }
          return;
        }
        choose(mode);
      }
      function addButtons(group) {
        var localButtons = [];
        ["PvE", "PvP"].forEach(function (mode, index) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "td2-frame";

        button.textContent = mode;
        var corners = document.createElement("span");
        corners.className = "td2-frame-corners";
        corners.setAttribute("aria-hidden", "true");
        ["nw", "ne", "sw", "se"].forEach(function (corner) {
          var point = document.createElement("span");
          point.className = "td2-corner-node td2-corner-" + corner;
          corners.appendChild(point);
        });
        button.appendChild(corners);
        button.addEventListener("click", function () { requestMode(mode, true); });
        button.addEventListener("keydown", function (event) {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            var next = 1 - index;
            requestMode(next === 0 ? "PvE" : "PvP");
            localButtons[next].focus();
          }
        });
        buttons.push(button); localButtons.push(button);
        group.appendChild(button);
      });
      }
      addButtons(controls);
      modeControls = controls;
      controls.choose = choose;
      controls.requestMode = requestMode;
      choose("PvE");
    }
    if (previous) modeControls = previous;
    placeModeControls(scope);
    mountReaderHeadings(scope);
    mountSkinBars(scope);
  }
  // 日程也会随页面片段换入、移除。离开专题后释放监听、轮播和边界定时器。
  var schedulesBound = false;
  function mountSchedules(scope) {
    var present = !!scope.querySelector('.td2-home, .td2-season-topic');
    if (!present && !schedulesBound) return;
    if (present !== schedulesBound) {
      var listen = present ? 'addEventListener' : 'removeEventListener';
      scope[listen]('visibilitychange', resumeSchedules);
      if (scope.defaultView) scope.defaultView[listen]('pageshow', resumeSchedules);
      schedulesBound = present;
    }
    updateHomeSeasons(scope);
    mountHomeEvents(scope);
    updateSeasonTopics(scope);
  }
  function resumeSchedules() {
    if (document.hidden || document.readyState === 'loading') return;
    mountSchedules(document);
  }
  if (typeof ResizeObserver !== "undefined") positionObserver = new ResizeObserver(updateModePosition);
  if (document.defaultView) document.defaultView.addEventListener("resize", updateModePosition);
  if (document.defaultView) document.defaultView.addEventListener('hashchange', function () { mountEquipmentNavigation(document); revealSectionHash(); });
  if (document.defaultView) document.defaultView.addEventListener('popstate', function () {
    if (!location.hash) {
      var progress = document.querySelector('[data-progress]');
      if (progress && progress._td2ProgressReveal) progress._td2ProgressReveal(null);
      var season = document.querySelector('[data-season-section]');
      if (season && season._td2SeasonReveal) season._td2SeasonReveal(null);
      var inspector = document.querySelector('[data-td2-inspector]');
      if (inspector && inspector._td2InspectorSelect) inspector._td2InspectorSelect(null);
      var skills = document.querySelector('.td2-skills');
      if (skills && skills._td2SkillSelect) skills._td2SkillSelect(skills.querySelector('[data-panel]'));
    }
    revealSectionHash();
  });
  document.addEventListener('click', function (event) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    var element = event.target.nodeType === 1 ? event.target : event.target.parentElement;
    var link = element.closest('a[href]');
    if (!link || link.download || (link.target && link.target !== '_self') || link.origin !== location.origin || link.pathname !== location.pathname || link.search !== location.search) return;
    if (link.closest('.td2-skill-tabs, .td2-inspector-choices, [data-progress] .sd-rail, [data-map] .sd-rail, [data-season-section]:not([data-season-section="modifiers"]) .sd-rail, [data-sd-paged] .sd-tiers')) return;
    var target = sectionTarget(link.hash);
    var changed = revealSectionTarget(target);
    if (changed) scrollSectionTarget(target);
  }, true);
  // 导航名称和旅程长条件共用阅读速度与两端停顿，只切换滚动方向。
  function animateOverflow(text, distance, vertical) {
    var travel = distance / 14 * 1000, pause = 1800, duration = travel + 500 + pause * 2;
    var axis = vertical ? 'translateY(' : 'translateX(';
    var start = axis + '0)', end = axis + '-' + distance + 'px)';
    return text.animate([
      {transform: start, offset: 0},
      {transform: start, offset: pause / duration},
      {transform: end, offset: (pause + travel) / duration},
      {transform: end, offset: (pause * 2 + travel) / duration, easing: 'ease-in-out'},
      {transform: start, offset: 1}
    ], {duration: duration, iterations: Infinity, easing: 'linear'});
  }
  // 灰机的两条顶栏固定在窗口顶端，第二条在向下滚动时收到第一条后面。吸顶的内容从两条可见的下沿开始：
  // --td2-top 是此刻的下沿，--td2-bars 是两条都展开时的高度。没有顶栏时不写，样式使用各自的默认值。
  var barFrame = 0, barListeners;
  function alignSkinBars() {
    if (barFrame) cancelAnimationFrame(barFrame);
    barFrame = 0;
    var topics = document.querySelectorAll('.td2-topic'), top = 0, height = 0, moving = false;
    if (!topics.length) return;
    document.querySelectorAll('#skin-root, .skin-subnav').forEach(function (bar) {
      if (getComputedStyle(bar).position !== 'fixed') return;
      top = Math.max(top, bar.getBoundingClientRect().bottom);
      height += bar.offsetHeight;
      moving = moving || bar.getAnimations().some(function (animation) { return animation.playState === 'running' && animation.effect.getTiming().iterations !== Infinity; });
    });
    topics.forEach(function (topic) {
      var style = topic.style, now = height ? Math.ceil(top) + 'px' : '', full = height ? height + 'px' : '';
      if (style.getPropertyValue('--td2-top') !== now) style.setProperty('--td2-top', now);
      if (style.getPropertyValue('--td2-bars') !== full) style.setProperty('--td2-bars', full);
    });
    if (moving) queueSkinBars();
  }
  function queueSkinBars() {
    if (!barFrame) barFrame = requestAnimationFrame(alignSkinBars);
  }
  function mountSkinBars(scope) {
    if (!scope.defaultView || !scope.querySelector('.td2-topic')) {
      if (barListeners) barListeners.abort();
      if (barFrame) cancelAnimationFrame(barFrame);
      barListeners = null;
      barFrame = 0;
      return;
    }
    if (!barListeners) {
      barListeners = new AbortController();
      var signal = barListeners.signal;
      scope.defaultView.addEventListener('scroll', queueSkinBars, {passive: true, signal: signal});
      scope.defaultView.addEventListener('resize', queueSkinBars, {signal: signal});
      scope.addEventListener('transitionrun', function (event) {
        if (event.target.matches('#skin-root, .skin-subnav')) queueSkinBars();
      }, {signal: signal});
    }
    queueSkinBars();
  }

  // Reader 可能接到同一个片段多次，也可能只收到下一页的内容钩子。
  // 每个根节点只有一份订阅，离开文档时统一撤销跨页面的事件、观察器和异步工作。
  function mountTopic(selector, mount) {
    var active = new Map();
    return function (scope) {
      active.forEach(function (dispose, root) {
        if (!root.isConnected) { active.delete(root); dispose(); }
      });
      scope.querySelectorAll(selector).forEach(function (root) {
        if (!root.isConnected || active.has(root)) return;
        var controller = new AbortController(), cleanups = [];
        function dispose() {
          controller.abort();
          cleanups.reverse().forEach(function (fn) { fn(); });
        }
        function watch(observer) {
          cleanups.push(function () { observer.disconnect(); });
          return observer;
        }
        active.set(root, dispose);
        try {
          mount(root, {
            signal: controller.signal,
            on: function (target, type, handler, options) {
              target.addEventListener(type, handler, Object.assign(
                {signal: controller.signal}, options === true ? {capture: true} : options
              ));
            },
            cleanup: function (fn) { cleanups.push(fn); },
            changes: function (fn) { return watch(new MutationObserver(fn)); },
            size: function (fn) { return watch(new ResizeObserver(fn)); }
          });
        } catch (error) {
          active.delete(root);
          dispose();
          throw error;
        }
      });
    };
  }

  function topicSearch(root, life, mount) {
    var search, original, bar, menu;
    function place() {
      var actions = document.getElementById('td2-page-actions');
      if (!search) search = root.querySelector('.td2-query-search');
      if (!actions || !search || actions === bar) return;
      if (!original) {
        original = search.parentNode;
        life.cleanup(function () { original.prepend(search); });
      }
      bar = actions;
      bar.prepend(search);
      if (menu) bar.append(menu);
      else if (mount) menu = mount(bar, search);
    }
    place();
    // 查询框和操作栏加载的顺序不固定，页名也可能单独换入。
    life.changes(function (changes) {
      if (!bar || !bar.isConnected || changes.some(function (m) { return m.target === bar.parentNode; })) place();
    }).observe(document.body, {childList: true, subtree: true});
  }

  // 分类栏。各页用同一种格子，格数只由宽度决定。一行放得下就平铺；放不下或分了好几组时，平时只露出所选的那一行，
  // 末尾的按钮展开全部。收起与展开用同一组列，每一项始终在自己的行和列上，选中项不会被挪到别的位置。
  function mountPicker(root, life) {
    var picker = root.querySelector(':scope > .sd-picker'), rail = picker && picker.querySelector('.sd-rail');
    if (!rail) return;
    var groups = Array.from(rail.querySelectorAll('.sd-group'), function (group) {
      return Array.from(group.querySelectorAll('a[href]'), function (link) { return link.parentNode; });
    });
    var columns = 1, chosen = rail.querySelector('[aria-current]'), current = chosen ? chosen.parentNode : groups[0][0];
    var key = readerElement('button', 'pg-choose');
    key.type = 'button';
    life.on(key, 'click', function () { open(!picker.hasAttribute('data-open')); });
    life.cleanup(function () {
      key.remove();
      picker.removeAttribute('data-open');
      picker.removeAttribute('data-many');
      names.forEach(function (name) { name.link.textContent = name.text.textContent; });
    });
    picker.prepend(key);
    // 名称保持一行。放不下的平时从头显示、右侧淡出，悬停或选中时才横向滚动。
    var names = Array.from(rail.querySelectorAll('a[href]'), function (link) {
      var clip = document.createElement('span'), text = document.createElement('span');
      clip.className = 'pg-clip';
      text.className = 'pg-slide';
      link.title = text.textContent = link.textContent;
      clip.append(text);
      link.replaceChildren(clip);
      return {link: link, clip: clip, text: text};
    });
    function measure() {
      names.map(function (name) { return name.clip.clientWidth && name.text.offsetWidth - name.clip.clientWidth; }).forEach(function (over, i) {
        var link = names[i].link, shift = over + 24;  // 多移动淡出的宽度，末尾的字才会完整露出
        link.toggleAttribute('data-long', over > 0);
        link.style.setProperty('--shift', -shift + 'px');
        link.style.setProperty('--time', Math.max(6, shift / 9) + 's');
      });
    }

    function place() {
      groups.forEach(function (list) {
        var at = list.indexOf(current);
        list.forEach(function (item, i) {
          item.toggleAttribute('data-off', at < 0 || Math.floor(i / columns) !== Math.floor(at / columns));
        });
      });
      measure();
    }
    function open(on) {
      picker.toggleAttribute('data-open', on);
      key.setAttribute('aria-expanded', String(on));
      key.textContent = on ? '收起' : '展开';
      if (!on) return;
      measure();
      rail.style.maxHeight = Math.max(320, innerHeight - picker.getBoundingClientRect().top - (root.querySelector('.pg-dock:not([hidden])') ? 0 : 24)) + 'px';
      rail.scrollTop = current.offsetTop + current.offsetHeight > rail.clientHeight ? current.offsetTop - rail.clientHeight / 2 : 0;
    }
    // 按钮的位置始终留着，所以格子的宽度与是否平铺无关，临界宽度下不会来回切换。
    function fit() {
      var group = rail.querySelector('.sd-group');
      if (life.signal.aborted || !picker.clientWidth) return;
      picker.style.setProperty('--room', picker.clientWidth - key.offsetWidth + 'px');
      columns = getComputedStyle(group).gridTemplateColumns.split(' ').length;
      var many = groups.length > 1 || groups[0].length > columns;
      picker.toggleAttribute('data-many', many);
      if (!many && picker.hasAttribute('data-open')) open(false);
      place();
    }

    open(false);
    life.on(root, 'td2-section', function (event) {
      groups.forEach(function (list) {
        list.forEach(function (item) {
          if (sectionTarget(item.querySelector('a[href]').hash) === event.detail.section) current = item;
        });
      });
      open(false);
      place();
    });
    life.on(document, 'click', function (event) { if (!picker.contains(event.target)) open(false); });
    life.on(picker, 'focusout', function (event) { if (event.relatedTarget && !picker.contains(event.relatedTarget)) open(false); });
    life.on(picker, 'keydown', function (event) {
      if (event.key !== 'Escape' || !picker.hasAttribute('data-open')) return;
      open(false);
      key.focus();
    });
    life.size(fit).observe(picker);
    document.fonts.ready.then(fit);
    fit();
  }

  function commsReady() {
    var init = document._td2BrandSetsRuntime.initComms;
    return init ? Promise.resolve(init) : pageScript('Gadget:TD2Comms.js', 'initComms');
  }
  document._td2BrandSetsRuntime = {init: initBrandSets, sectionTarget: sectionTarget,
    mountTopic: mountTopic, topicSearch: topicSearch, mountPicker: mountPicker, commsReady: commsReady,
    scrollSectionTarget: scrollSectionTarget, animateOverflow: animateOverflow, displayArticleTitle: displayArticleTitle};
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { initBrandSets(document); });
  } else {
    initBrandSets(document);
  }
  if (typeof MutationObserver !== "undefined") new MutationObserver(function (changes) {
    // 复用原观察器，覆盖晚到的 Reader、编辑入口和异步目录。
    var tocChanged = false;
    if (changes.some(function (m) {
      if (m.target && m.target.nodeType === 1) {
        // 工具重绘时旧面板可能已脱离文档。只跳过当前记录，整块替换仍由外层父节点上报。
        if (!m.target.isConnected ||
            m.target.closest('.td2-growth, #td2-damage-simulator, #td2-threat-calculator, #td2-tier, #td2-tier-range, #td2-equipment-query')) return false;
        if (m.type === 'attributes') return m.target.matches('.td2-brand h2');
        if (m.target.closest('.td2-radio .sd-player')) return true;
        if (m.addedNodes.length && m.target.closest('#toc')) tocChanged = true;
      }
      return Array.from(m.addedNodes).concat(Array.from(m.removedNodes || [])).some(function (n) {
      return n.nodeType===1 && n.querySelector && (
        n.matches("#firstHeading, #td2-js-edit-entry, #ca-edit, #toc") || n.querySelector("#firstHeading, #td2-js-edit-entry, #ca-edit, #toc") ||
        n.matches(".td2-navbox, .td2-atlas, .td2-topic, .td2-home, [data-td2-server-status], .td2-query, #td2-tier, #td2-equipment-query, .td2-radio, .td2-radio audio, [data-season-section], [data-progress], [data-map]") ||
        n.querySelector(".td2-navbox, .td2-atlas, .td2-topic, .td2-home, [data-td2-server-status], .td2-query, #td2-tier, #td2-equipment-query, .td2-radio, [data-season-section], [data-progress], [data-map]") ||
        n.matches(".td2-brand, .td2-brand-panel, .mw-references-wrap, .td2-threat-vision, h2") ||
        n.querySelector(".td2-brand, .td2-brand-panel, .td2-threat-vision"));
    });})) initBrandSets(document);
    else if (tocChanged) pruneNamedToc(document);
  }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['data-toggle']});
  // MediaWiki 动态加载页面片段时复用同一个增强入口；普通浏览器不需要 mw。
  if (typeof mw !== "undefined" && mw.hook) {
    mw.hook("wikipage.content").add(initBrandSets);
  }
})();

(function () {
  'use strict';
  if (typeof ResizeObserver === 'undefined' || typeof matchMedia === 'undefined') return;
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', start, {once: true}); } else start();
  function start() {
  if (document._td2NavboxMotion) { document._td2NavboxMotion(); return; }
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var entries = new Map();
  var navbox = null;
  var motionPanels = [];
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(update);
  }
  var resize = new ResizeObserver(schedule);
  function update() {
    pending = false;
    if (navbox) navbox.querySelectorAll('.td2-navbox-name a').forEach(function (link) {
      if (entries.has(link)) return;
      var window = document.createElement('span');
      window.className = 'td2-name-window';
      var text = document.createElement('span');
      text.className = 'td2-name-motion';
      text.textContent = link.textContent;
      link.title = link.closest('.td2-navbox-card').title || link.textContent;
      link.textContent = '';
      window.appendChild(text);
      link.appendChild(window);
      entries.set(link, {window: window, text: text, distance: -1, animation: null});
      resize.observe(window);
    });
    motionPanels.forEach(function (root) {
      root.querySelectorAll('.td2-name-window').forEach(function (window) {
        if (entries.has(window)) return;
        entries.set(window, {window: window, text: window.firstElementChild, distance: -1, animation: null});
        resize.observe(window);
      });
    });
    entries.forEach(function (entry, link) {
      var visible = link.isConnected && link.getClientRects().length && !document.hidden;
      var distance = visible && !reduced.matches ? Math.max(0, entry.text.scrollWidth - entry.window.clientWidth) : 0;
      if (distance <= 1) distance = 0;
      if (distance !== entry.distance) {
        if (entry.animation) entry.animation.cancel();
        entry.distance = distance;
        entry.animation = distance ? document._td2BrandSetsRuntime.animateOverflow(entry.text, distance) : null;
      }
      if (!link.isConnected) { resize.unobserve(entry.window); entries.delete(link); }
    });
  }
  var changes = new MutationObserver(schedule);
  function attachNavbox() {
    var current = document.querySelector('#mw-content-text .td2-navbox');
    // The previous published simulator still uses the two ID selectors during rollout.
    var panels = new Set(document.querySelectorAll('.td2-simulator :is([data-sim=loadoutPanel], [data-sim=slotDrawerBody], #loadoutPanel, #slotDrawerBody), [data-td2-motion-panel]'));
    // Dynamic lists replace their rows inside a stable, named panel.
    document.querySelectorAll('.mw-parser-output .td2-name-window').forEach(function (clip) {
      if (clip.closest('.td2-navbox, .td2-simulator')) return;
      var panel = clip.closest('.mw-parser-output [id]');
      if (panel) panels.add(panel);
    });
    if (current === navbox && panels.size === motionPanels.length &&
        motionPanels.every(function (panel) { return panels.has(panel); })) return;
    changes.disconnect();
    navbox = current;
    motionPanels = Array.from(panels);
    if (navbox) changes.observe(navbox, {subtree: true, childList: true, attributes: true, attributeFilter: ['hidden']});
    motionPanels.forEach(function (panel) { changes.observe(panel, {subtree: true, childList: true}); });
    schedule();
  }
  // Mount callbacks may run just before the first rows are inserted.
  document._td2NavboxMotion = function () { queueMicrotask(attachNavbox); };
  reduced.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', schedule);
  document.fonts.ready.then(schedule);
  document.fonts.addEventListener('loadingdone', schedule);
  document._td2NavboxMotion();
  }
}());

/* Reader chart geometry and readouts share an ease-in-out curve. */
(function () {
  'use strict';
  function chartProgress(start, now, duration) {
    var progress = Math.max(0, Math.min(1, (now - start) / (duration || 200)));
    if (progress === 0 || progress === 1) return progress;
    // Solve the time coordinate of cubic-bezier(0.42, 0, 0.58, 1).
    var t = progress;
    for (var i = 0; i < 5; i++) {
      t -= (t * (1.26 + t * (-0.78 + 0.52 * t)) - progress) / (1.26 + t * (-1.56 + 1.56 * t));
    }
    return t * t * (3 - 2 * t);
  }

  /* Vision comparison: values and native icons belong to the article markup. */
  var visionMounts = new Map();
  function initVision(scope) {
    visionMounts.forEach(function (destroy, root) {
      if (!root.isConnected) {
        destroy();
        visionMounts.delete(root);
      }
    });
    scope.querySelectorAll('.td2-threat-distance-figure').forEach(function (figure) {
      var plot = figure.querySelector('.td2-threat-distance-plot');
      if (!plot || plot.querySelector('svg')) return;
      // The adjacent table owns the distance values; the ruler only projects them.
      var distances = Array.from(figure.querySelectorAll('table tr')).slice(1).map(function (row) { return Number(row.cells[1].textContent.trim()); });
      if (!distances.length || !distances.every(Number.isFinite)) return;
      var maximum = Math.max.apply(null, distances);
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 154" aria-hidden="true" style="display:block;width:100%;height:auto;"><g font-family="Arial, sans-serif"><path d="M46 76H434M46 69V83" fill="none" stroke="#eee" stroke-opacity=".5" stroke-width="1.5"/><text x="3" y="82" font-family="Microsoft YaHei, sans-serif" font-size="18" fill="#b8b8b8">敌人</text>';
      distances.forEach(function (distance, index) {
        var x = 46 + 388 * distance / maximum, lower = index % 2 === 1;
        var y = lower ? 137 : 40, end = lower ? 104 : 50;
        var unitX = x + (String(distance).length === 1 ? 13.6209 : 21.9632);
        svg += '<path d="M'+x+' 76V'+end+'" stroke="#eee" stroke-opacity=".35" fill="none"/><circle cx="'+x+'" cy="76" r="2.5" fill="#ff6a13"/><text x="'+x+'" y="'+y+'" fill="#ff6a13" font-size="30" text-anchor="middle" font-weight="600">'+distance+'</text><text x="'+unitX+'" y="'+y+'" fill="#ff6a13" font-size="19">米</text>';
      });
      plot.innerHTML = svg + '</g></svg>';
    });
    scope.querySelectorAll('.td2-threat-vision').forEach(function (root) {
      if (visionMounts.has(root)) return;
      var scaleIcon = root.querySelector('.vision-scale-source img');
      var scaleUrl = scaleIcon && scaleIcon.getAttribute('src');
      var panels = Array.from(root.querySelectorAll('.enemy')).map(function (element) {
        var diagram = element.querySelector('.diagram');
        diagram.innerHTML = '<svg class="plot" viewBox="0 0 280 224" role="img"><circle class="vision-reference" cx="140" cy="112" r="94" fill="#eee" fill-opacity=".08" stroke="#eee" stroke-opacity=".45" stroke-width=".85"/><path class="vision-main" fill="#ff6a13" fill-opacity=".28" stroke="none"/><path class="vision-peripheral" fill="#eee" fill-opacity=".14" stroke="none"/><path d="M132.48 18L140 10.48L147.52 18Z" fill="#ddd" fill-opacity=".85"/><circle class="vision-center" cx="140" cy="112" r="2.162" fill="#eee" fill-opacity=".9"/><g aria-label="直径 200 米"><image class="vision-scale-icon" x="118" y="212" width="10" height="10" opacity=".72"/><text x="132" y="221" fill="#b8b8b8" font-family="Arial, Microsoft YaHei, sans-serif" font-size="10">200 米</text></g></svg><span class="missing" hidden>未明确配置</span>';
        var icon = diagram.querySelector('.vision-scale-icon');
        if (scaleUrl) icon.setAttribute('href', scaleUrl);
        else icon.remove();
        return {
          element: element, data: JSON.parse(element.getAttribute('data-vision')),
          svg: diagram.querySelector('.plot'), main: diagram.querySelector('.vision-main'),
          peripheral: diagram.querySelector('.vision-peripheral'), center: diagram.querySelector('.vision-center'),
          missing: diagram.querySelector('.missing'), numbers: Array.from(element.querySelectorAll('[data-number]')),
          current: null, target: null
        };
      });
      var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
      var frame = 0;
      var selection = {profile: 'default', purpose: 'investigation', state: 'idle'};
      var labels = {profile: {default: '默认', legendary: '传奇'}, purpose: {investigation: '调查', alert: '警戒'}, state: {idle: '待机', combat: '战斗', aim: '瞄准'}};
      var controls = root.querySelector('.controls');
      var events = new AbortController();
      var options = {signal: events.signal};
      var rows = [['profile','配置'],['purpose','视野'],['state','状态']].map(function (axis) {
        var row = document.createElement('div'); row.className = 'control-row';
        var label = document.createElement('span'); label.className = 'control-label'; label.textContent = axis[1];
        var buttons = document.createElement('div'); buttons.className = 'buttons'; buttons.setAttribute('role','group'); buttons.setAttribute('aria-label',axis[1]);
        Object.keys(labels[axis[0]]).forEach(function (key) {
          var button = document.createElement('button'); button.type = 'button'; button.textContent = labels[axis[0]][key];
          button.dataset.axis = axis[0]; button.dataset.value = key;
          button.addEventListener('click',function () {
            if (selection[axis[0]] === key) return;
            selection[axis[0]] = key; render(true);
          }, options);
          buttons.appendChild(button);
        });
        row.append(label,buttons); controls.appendChild(row);
        return row;
      });
      root.querySelectorAll('.native-icon').forEach(function (icon) {
        var image = icon.querySelector('img');
        if (!image) return;
        function mask() {
          if (!image.naturalWidth) return;
          if (typeof CSS === 'undefined' || !(CSS.supports('mask-image','url("x")') || CSS.supports('-webkit-mask-image','url("x")'))) return;
          // CDN masks require CORS; keep the original image until that request succeeds.
          var maskImage = new Image();
          maskImage.crossOrigin = 'anonymous';
          maskImage.addEventListener('load', function () {
            icon.style.setProperty('--icon','url("'+maskImage.src+'")');
            icon.classList.add('masked');
          }, {once: true, signal: events.signal});
          maskImage.src = image.currentSrc || image.src;
        }
        image.addEventListener('load',mask,options); mask();
      });
      function sector(angle, radius) {
        if (!angle || !radius) return '';
        var r = 94 * radius / 100;
        // Two arcs close the full circle without drawing an edge to the centre.
        if (angle === 360) return 'M140 '+(112-r)+'A'+r+' '+r+' 0 1 1 140 '+(112+r)+'A'+r+' '+r+' 0 1 1 140 '+(112-r)+'Z';
        var a = angle * Math.PI / 360, x = r * Math.sin(a), y = r * Math.cos(a);
        return 'M140 112L'+(140-x).toFixed(3)+' '+(112-y).toFixed(3)+'A'+r+' '+r+' 0 '+(angle>180?1:0)+' 1 '+(140+x).toFixed(3)+' '+(112-y).toFixed(3)+'Z';
      }
      function paint(panel, values, final) {
        panel.current = values;
        panel.main.setAttribute('d',sector(values[0],values[1]));
        panel.peripheral.setAttribute('d',sector(values[2],values[3]));
        panel.center.style.display = '';
        panel.numbers.forEach(function (number) {
          var i = Number(number.dataset.number);
          number.textContent = final ? values[i] : Number(values[i].toFixed(panel.precision[i]));
        });
      }
      function render(animate) {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        var moving = false;
        controls.querySelectorAll('button').forEach(function (button) { button.setAttribute('aria-pressed', String(selection[button.dataset.axis] === button.dataset.value)); });
        root.querySelectorAll('[data-profile-icon]').forEach(function (icon) { icon.style.display = icon.dataset.profileIcon === selection.profile ? '' : 'none'; });
        root.querySelector('[data-selection-label]').textContent = labels.purpose[selection.purpose]+' · '+labels.state[selection.state];
        root.querySelector('.selection-summary').setAttribute('aria-label',labels.profile[selection.profile]+'配置，'+labels.purpose[selection.purpose]+'视野，'+labels.state[selection.state]);
        panels.forEach(function (panel) {
          var profile = panel.data[selection.profile];
          var v = profile && profile[selection.state] && profile[selection.state][selection.purpose];
          var previous = panel.target;
          panel.target = v || null;
          panel.missing.hidden = !!v;
          panel.numbers.forEach(function (number) { number.nextElementSibling.hidden = !v; });
          if (v) {
            panel.svg.setAttribute('aria-label','主要 '+v[0]+'°／'+v[1]+' 米，周边 '+v[2]+'°／'+v[3]+' 米');
            panel.from = panel.current ? panel.current.slice() : v.slice();
            panel.precision = v.map(function (value,i) { return Number.isInteger(value) && (!previous || Number.isInteger(previous[i])) ? 0 : 1; });
            if (animate && !reduced.matches && panel.current && v.some(function (value,i) { return value !== panel.current[i]; })) {
              moving = true;
            } else {
              panel.from = v.slice();
              paint(panel,v,true);
            }
          } else {
            panel.current = null;
            panel.svg.setAttribute('aria-label','未明确配置');
            panel.main.setAttribute('d','');
            panel.peripheral.setAttribute('d','');
            panel.center.style.display = 'none';
            panel.numbers.forEach(function (number) { number.textContent = '—'; });
          }
        });
        if (!moving) return;
        var start = performance.now();
        function tick(now) {
          if (!root.isConnected) { frame = 0; return; }
          var progress = chartProgress(start, now);
          panels.forEach(function (panel) {
            if (!panel.target) return;
            var values = progress === 1 ? panel.target : panel.from.map(function (value,i) { return value+(panel.target[i]-value)*progress; });
            paint(panel,values,progress===1);
          });
          frame = progress < 1 ? requestAnimationFrame(tick) : 0;
        }
        frame = requestAnimationFrame(tick);
      }
      render(false);
      reduced.addEventListener('change',function () { if (reduced.matches) render(false); }, options);
      visionMounts.set(root, function () {
        events.abort();
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        rows.forEach(function (row) { row.remove(); });
      });
    });
  }
  if (!document._td2BrandSetsRuntime.initThreatVision) {
    document._td2BrandSetsRuntime.initThreatVision = initVision;
    if (document.readyState !== 'loading') initVision(document);
  }

// Weapon control charts. Each article owns its stance and native model data.
function attributes(element, values) {
  Object.keys(values).forEach(function (key) { element.setAttribute(key, values[key]); });
  return element;
}

function axisNumber(value) {
  return String(value).replace("-", "−");
}

function makeSVG(tag, attrs, label) {
  var element = attributes(document.createElementNS("http://www.w3.org/2000/svg", tag), attrs);
  if (label !== undefined) element.textContent = label;
  return element;
}

var weaponGridCm = 25;
var weaponMinSpanCm = 200;
var weaponSpanStepCm = 2 * weaponGridCm;

function weaponChartSpan(horizontalReach, upperReach, bottomOrigin) {
  var margin = weaponGridCm / 2;
  var required = Math.max(2 * (horizontalReach + margin), (bottomOrigin ? 1 : 2) * (upperReach + margin));
  // At exactly half a cell from an edge, the next tier is already due.
  var steps = Math.max(0, Math.floor((required - weaponMinSpanCm) / weaponSpanStepCm) + 1);
  return weaponMinSpanCm + steps * weaponSpanStepCm;
}

// Collect the extents of one comparison before starting either chart's animation.
var pairedAxes;
function drawTogether(render) {
  var queue = [];
  pairedAxes = queue;
  try { render(); } finally { pairedAxes = null; }
  var x = 0, y = 0, start = performance.now();
  queue.forEach(function (entry) {
    x = Math.max(x, entry.x);
    y = Math.max(y, entry.y);
  });
  queue.forEach(function (entry) { entry.draw(x, y, entry.paint, start); });
}

function mountWeaponAxes(section, bottomOrigin) {
  var stage = section.querySelector(".recoil-stage");
  var chart = stage.querySelector("svg"), field = chart.querySelector("svg");
  var grid = field.querySelector(".grid, .recoil-grid");
  var axes = field.querySelector(".axes, .recoil-axes");
  var series = field.querySelector(".recoil-series");
  var labels = chart.querySelector(".ticks, .recoil-labels");
  var lines = makeSVG("path", {}), border = makeSVG("rect", {}), unit = makeSVG("text", {}, "厘米");
  grid.replaceChildren(lines, border);
  labels.replaceChildren(unit);

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var ticks = new Map();
  var span = weaponMinSpanCm, targetSpan = span, progress = 1, fadeStart = 0, frame = 0;
  var width, height, left, top, side = 0;

  function selectTick(value, horizontal) {
    var key = (horizontal ? "x" : "y") + value;
    var tick = ticks.get(key);
    if (!tick) {
      var text = makeSVG("text", horizontal ? {"text-anchor":"middle"} :
        {"text-anchor":"end", "dominant-baseline":"central"}, axisNumber(value));
      tick = {text:text, value:value, horizontal:horizontal, weight:0, from:0};
      ticks.set(key, tick);
      labels.append(text);
    }
    tick.to = 1;
  }

  function layout() {
    var small = width < 450, digits = String(targetSpan).length;
    var gutter = Math.max(small ? 34 : 40, 12 + 7 * digits);
    var headroom = 22, footroom = 32;
    side = Math.min(width - 2 * gutter, height - headroom - footroom);
    if (side <= 0) return;
    left = (width - side) / 2;
    top = headroom + (height - headroom - footroom - side) / 2;
    chart.setAttribute("viewBox", [0, 0, width, height].join(" "));
    attributes(field, {x:left, y:top, width:side, height:side});
    attributes(unit, {x:left, y:top - 8});

    // Keep ticks common to both tiers. On interruption, fade from their displayed weights.
    fadeStart = progress;
    ticks.forEach(function (tick) { tick.from = tick.weight; tick.to = 0; });
    var cells = targetSpan / weaponGridCm, pixelsPerCell = side / cells;
    var labelGap = Math.max(small ? 32 : 40, 14 + 7 * digits);
    var labelStep = Math.ceil(labelGap / pixelsPerCell) * weaponGridCm;
    for (var i = 0; i <= cells; i++) {
      var x = i * weaponGridCm - targetSpan / 2;
      var y = bottomOrigin ? i * weaponGridCm : x;
      var edge = i === 0 || i === cells, room = Math.min(i, cells - i) * pixelsPerCell;
      if (edge || x === 0 || (x % labelStep === 0 && room >= labelGap)) selectTick(x, true);
      if (edge || y === 0 || (y % labelStep === 0 && room >= 20)) selectTick(y, false);
    }
  }

  function drawScale() {
    if (side <= 0) return;
    var half = span / 2, low = bottomOrigin ? 0 : -half, high = low + span;
    var pixelsPerCm = side / span;
    field.setAttribute("viewBox", [-half, -high, span, span].join(" "));
    // Clip the incoming trace to the plot while leaving room below zero for baseline dots.
    if (series) {
      var clipHeight = span + weaponGridCm / 2;
      attributes(series, {x:-half, y:-high, width:span, height:clipHeight, viewBox:[-half, -high, span, clipHeight].join(" ")});
    }
    var path = [];
    for (var x = (Math.floor(-half / weaponGridCm) + 1) * weaponGridCm; x < half; x += weaponGridCm) {
      if (x !== 0) path.push("M " + x + " " + (-high) + " V " + (-low));
    }
    for (var y = (Math.floor(low / weaponGridCm) + 1) * weaponGridCm; y < high; y += weaponGridCm) {
      if (y !== 0) path.push("M " + (-half) + " " + (-y) + " H " + half);
    }
    lines.setAttribute("d", path.join(" "));
    attributes(border, {x:-half, y:-high, width:span, height:span});
    axes.setAttribute("d", "M " + (-half) + " 0 H " + half + " M 0 " + (-high) + " V " + (-low));

    var blend = progress === 1 ? 1 : (progress - fadeStart) / (1 - fadeStart);
    ticks.forEach(function (tick, key) {
      if (progress === 1 && !tick.to) {
        tick.text.remove();
        ticks.delete(key);
        return;
      }
      tick.weight = tick.from + (tick.to - tick.from) * blend;
      var v = tick.value;
      var room = (tick.horizontal ? half - Math.abs(v) : Math.min(high - v, v - low)) * pixelsPerCm;
      attributes(tick.text, {
        x:tick.horizontal ? left + (half + v) * pixelsPerCm : left - 8,
        y:tick.horizontal ? top + side + 20 : top + (high - v) * pixelsPerCm,
        opacity:tick.weight * Math.max(0, Math.min(1, 1 + room / 8))
      });
    });
  }

  function resize() {
    var bounds = stage.getBoundingClientRect();
    if (width === bounds.width && height === bounds.height) return;
    width = bounds.width;
    height = bounds.height;
    layout();
    drawScale();
  }
  resize();
  new ResizeObserver(resize).observe(stage);

  return function show(horizontalReach, upperReach, paintData, clock) {
    if (pairedAxes) {
      pairedAxes.push({draw: show, x: horizontalReach, y: upperReach, paint: paintData});
      return;
    }
    var next = weaponChartSpan(horizontalReach, upperReach, bottomOrigin);
    var from = span, zoom = next !== from;
    var updateScale = zoom || next !== targetSpan;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    targetSpan = next;
    if (updateScale) {
      progress = 0;
      layout();
    }

    function paint(p) {
      // Interpolate pixels per centimetre. The matching data fraction keeps the
      // circles and viewport in step, even when a stance change crosses several tiers.
      if (updateScale) {
        progress = p;
        span = p === 1 ? next : p === 0 ? from : 1 / ((1 - p) / from + p / next);
        drawScale();
      }
      if (paintData) paintData(p === 1 ? 1 : p * span / next);
    }
    if (reduced.matches || side <= 0 || !section.isConnected || (!zoom && !paintData) ||
        section.closest('.td2-inspector .td2-weapon-charts[data-still]')) {
      paint(1);
      return;
    }
    var start = clock === undefined ? performance.now() : clock, duration = zoom ? 240 : 200;
    function tick(now) {
      var p = reduced.matches || !section.isConnected ? 1 : chartProgress(start, now, duration);
      paint(p);
      frame = p < 1 ? requestAnimationFrame(tick) : 0;
    }
    paint(0);
    frame = requestAnimationFrame(tick);
  };
}

function mountAccuracy(section, model) {
  var chart = section.querySelector(".chart");
  var world = chart.querySelector(".world");
  var initialRing = world.querySelector(".start-ring");
  var limitRing = world.querySelector(".end-ring");
  var point = world.querySelector(".pinpoint");
  var initialValue = section.querySelector('[data-part="start-angle"]');
  var limitValue = section.querySelector('[data-part="end-angle"]');
  var formatAngle = new Intl.NumberFormat("zh-CN", {maximumFractionDigits:2});
  var showExtent = mountWeaponAxes(section, false);
  var current;

  function radius(angle) {
    return projectionMetres * 100 * Math.tan(angle * Math.PI / 180);
  }

  function paint(angles) {
    var start = angles[0], end = angles[1];
    var startRadius = radius(start), endRadius = radius(end);
    current = angles;
    attributes(initialRing, {r:startRadius, visibility:start === end ? "hidden" : "visible"});
    limitRing.setAttribute("r", endRadius);
    point.setAttribute("visibility", Math.min(start, end) === 0 ? "visible" : "hidden");
    point.classList.toggle("at-end", end === 0);
    initialValue.textContent = formatAngle.format(start);
    limitValue.textContent = formatAngle.format(end);
  }

  return function showAccuracy(modeButton) {
    var mode = modeButton.dataset.mode;
    var target = model.angles[mode];
    chart.querySelector("title").textContent = model.name + "，" + modeButton.textContent + "精准度，" +
      projectionMetres + " 米，初始扩散 " + formatAngle.format(target[0]) + "°，极限扩散 " + formatAngle.format(target[1]) + "°";
    var reach = radius(Math.max(target[0], target[1]));
    if (!current || target.every(function (angle, i) { return angle === current[i]; })) {
      paint(target);
      showExtent(reach, reach);
      return;
    }
    var from = current;
    showExtent(reach, reach, function (progress) {
      paint(progress === 1 ? target : from.map(function (angle, i) { return angle + (target[i] - angle) * progress; }));
    });
  };
}

var projectionMetres = 10;
var distanceCaption = '<small class="td2-chart-distance">距离 ' + projectionMetres + ' 米</small>';
var panelMarkup = [
  '',
  '  <figure data-part="weapon-accuracy" class="spread-panel">',
  '    <figcaption>精准度</figcaption>',
  '    <div class="recoil-stage">',
  '      <svg class="chart" role="img" xmlns="http://www.w3.org/2000/svg">',
  '        <title></title>',
  '        <svg class="world" overflow="hidden">',
  '          <g class="board"></g>',
  '          <g class="grid"></g>',
  '          <path class="axes" vector-effect="non-scaling-stroke"/>',
  '          <circle class="start-ring" cx="0" cy="0"/>',
  '          <circle class="end-ring" cx="0" cy="0"/>',
  '          <path class="pinpoint" d="M 0 0 h 0" visibility="hidden"/>',
  '        </svg>',
  '        <g class="ticks" aria-hidden="true"></g>',
  '      </svg>',
  '    </div>',
  '    <div class="modes" role="group" aria-label="精准度射击姿态"></div>',
  '    ' + distanceCaption,
  '    <dl class="td2-chart-readouts">',
  '      <div class="td2-weapon-stat">',
  '        <dt>初始扩散</dt>',
  '        <dd><span data-part="start-angle"></span><span class="angle-unit">°</span></dd>',
  '      </div>',
  '      <div class="td2-weapon-stat">',
  '        <dt>极限扩散</dt>',
  '        <dd><span data-part="end-angle"></span><span class="angle-unit">°</span></dd>',
  '      </div>',
  '    </dl>',
  '  </figure>',
  '  <figure data-part="weapon-recoil" class="recoil-component">',
  '    <figcaption>后坐力</figcaption>',
  '    <div class="recoil-stage">',
  '      <svg class="recoil-graphic" role="img" xmlns="http://www.w3.org/2000/svg">',
  '        <title></title>',
  '        <svg class="recoil-field">',
  '          <g class="recoil-grid"></g>',
  '          <g class="recoil-target"></g>',
  '          <path class="recoil-axes" vector-effect="non-scaling-stroke"/>',
  '          <svg class="recoil-series" overflow="hidden"></svg>',
  '        </svg>',
  '        <g class="recoil-labels" aria-hidden="true"></g>',
  '      </svg>',
  '    </div>',
  '    ' + distanceCaption,
  '  </figure>'
].join('\n');

var stances = {stand:"站立瞄准", move:"移动瞄准", cover:"掩体瞄准", blind:"掩体盲射", hip:"腰射"};
var palette = [[91,222,133], [240,218,76], [255,157,65], [248,84,74]];

function shotColor(index, count) {
  var position = 3 * index / Math.max(1, count - 1);
  var segment = Math.min(2, Math.floor(position));
  var rgb = palette[segment].map(function (a, i) {
    return Math.round(a + (palette[segment + 1][i] - a) * (position - segment));
  });
  return "rgb(" + rgb.join(",") + ")";
}

function mountRecoil(section, trace) {
  var setExtent = mountWeaponAxes(section, true);
  var minX = 0, maxX = 0, upperReach = 0;
  function includePoint(pair) {
    var point = pair.split(",");
    var x = Number(point[0]);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    upperReach = Math.max(upperReach, -Number(point[1]));
    return point;
  }
  var cloud = makeSVG("g", {class:"recoil-traces"});
  var farthest = Math.max.apply(null, trace.distances);
  var order = trace.groups.map(function (_, i) { return i; }).filter(function (i) { return i !== trace.medoid; });
  order.sort(function (a, b) { return trace.distances[b] - trace.distances[a]; });
  order.push(trace.medoid);
  order.forEach(function (index) {
    var representative = index === trace.medoid;
    var closeness = farthest ? 1 - trace.distances[index] / farthest : 1;
    var group = makeSVG("g", {class:"recoil-dots " + (representative ? "representative" : "other"),
      opacity:representative ? 1 : .34 + .38 * closeness});
    var dots = trace.groups[index].split(" ").map(function (pair, shot) {
      var point = includePoint(pair);
      return makeSVG("circle", {cx:point[0], cy:point[1], fill:shotColor(shot, trace.shots), "data-shot":shot + 1});
    });
    if (representative && dots.length > 1) {
      trace.path.split(" ").forEach(includePoint);
      var line = makeSVG("polyline", {class:"recoil-line", points:trace.path,
        fill:"none", stroke:"white", "stroke-linejoin":"round", "vector-effect":"non-scaling-stroke"});
      group.append.apply(group, dots.slice(1, -1).concat(line, dots[0], dots[dots.length - 1]));
    } else group.append.apply(group, dots);
    cloud.append(group);
  });
  section.querySelector(".recoil-series").replaceChildren(cloud);
  setExtent(Math.max(-minX, maxX), upperReach);
  section.querySelector(".recoil-graphic title").textContent = (section.dataset.name || section.closest(".td2-weapon-charts").dataset.name) +
    "，" + projectionMetres + " 米后坐力轨迹";
  if (section.closest('.td2-inspector')) {
    // The traces are in centimetres on the existing 10 m projection plane.
    var plane = projectionMetres * 100;
    var values = [Math.atan(upperReach / plane), Math.atan(maxX / plane) - Math.atan(minX / plane)];
    var format = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 1});
    var readouts = document.createElement('dl');
    readouts.className = 'td2-chart-readouts';
    ['垂直后座', '水平后座'].forEach(function (label, i) {
      var item = document.createElement('div');
      item.className = 'td2-weapon-stat';
      var name = document.createElement('dt');
      name.textContent = label;
      var value = document.createElement('dd');
      value.textContent = format.format(values[i] * 180 / Math.PI);
      var unit = document.createElement('span');
      unit.className = 'angle-unit';
      unit.textContent = '°';
      value.append(unit);
      item.append(name, value);
      readouts.append(item);
    });
    section.append(readouts);
  }
}

function drawTarget(node, target, url, onBaseline) {
  function rect(bounds, attrs) {
    return Object.assign({x:bounds[0], y:bounds[1], width:bounds[2], height:bounds[3]}, attrs);
  }
  var board = target.board;
  if (onBaseline) node.setAttribute("transform", "translate(0 " + -(board[1] + board[3]) + ")");
  node.append(makeSVG("rect", rect(board, {class:"recoil-board"})));
  if (url) node.append(makeSVG("image", rect(target.paper, {href:url, class:"recoil-paper", preserveAspectRatio:"xMidYMid meet"})));
  node.append(makeSVG("rect", rect(board, {class:"recoil-board-edge", fill:"none", "vector-effect":"non-scaling-stroke"})));
}

function mountRangeAxis(axis) {
  var marks = Array.from(axis.querySelectorAll(".td2-weapon-range-mark"));
  function layout() {
    var bounds = axis.getBoundingClientRect();
    if (!bounds.width) return;
    marks.forEach(function (mark) { mark.style.marginLeft = ""; });
    var labels = marks.map(function (mark) {
      var rect = mark.getBoundingClientRect();
      var anchor = rect.left - bounds.left;
      return {mark:mark, anchor:anchor, width:rect.width};
    });
    var totalWidth = labels.reduce(function (sum, label) { return sum + label.width; }, 0);
    var gap = Math.min(8, Math.max(0, (bounds.width - totalWidth) / Math.max(1, labels.length - 1)));
    var right = bounds.width;
    for (var i = labels.length - 1; i >= 0; i--) {
      var label = labels[i];
      label.left = Math.min(label.anchor, right - label.width);
      right = label.left - gap;
    }
    // Only push right when the leftmost labels have run out of room.
    var left = 0;
    labels.forEach(function (label) {
      left = Math.max(left, label.left);
      label.mark.style.marginLeft = (left - label.anchor) + "px";
      left += label.width + gap;
    });
  }
  axis.dataset.mounted = "true";
  layout();
  if (typeof ResizeObserver !== "undefined") {
    var observer = new ResizeObserver(layout);
    observer.observe(axis);
    marks.forEach(function (mark) { observer.observe(mark); });
  }
}

function accuracyLegend(caption) {
  var legend = document.createElement('span');
  legend.className = 'td2-accuracy-legend';
  legend.innerHTML = '<span class="td2-chart-ring"></span>初始 <span class="td2-chart-ring end"></span>极限';
  caption.appendChild(legend);
}

function recoilKey(recoil, trace) {
  var key = document.createElement('div');
  key.className = 'td2-recoil-key';
  key.appendChild(document.createTextNode('第 1 发'));
  var scale = document.createElement('span');
  scale.className = 'td2-recoil-key-scale';
  scale.setAttribute('aria-hidden', 'true');
  for (var step = 0; step < 5; step++) {
    var segment = document.createElement('i');
    segment.style.backgroundColor = shotColor(Math.round(step * (trace.shots - 1) / 4), trace.shots);
    scale.appendChild(segment);
  }
  key.append(scale, document.createTextNode('第 ' + trace.shots + ' 发'));
  recoil.querySelector('.td2-chart-readouts').before(key);
}

function initCharts(scope) {
  scope.querySelectorAll(".td2-weapon-range-axis:not([data-mounted])").forEach(mountRangeAxis);
  scope.querySelectorAll(".td2-weapon-charts:not([data-mounted])").forEach(function (root) {
    var img = root.querySelector(".td2-chart-art img");
    var artUrl = img ? img.currentSrc || img.src : "";
    root.dataset.mounted = "true";
    var target = JSON.parse(root.dataset.target);
    var body = document.createElement("div");
    body.className = "td2-chart-panels";
    body.innerHTML = panelMarkup;
    root.append(body);
    var accuracy = body.querySelector(".spread-panel");
    var angles = root.dataset.angles && JSON.parse(root.dataset.angles);
    var inspected = !!root.closest('.td2-inspector');
    if (inspected) root.setAttribute('data-still', '');
    var availableStances = Object.keys(stances).filter(function (key) { return angles && angles[key]; });
    if (availableStances.length) {
      drawTarget(accuracy.querySelector(".board"), target, artUrl, false);
      var modes = accuracy.querySelector(".modes");
      var show = mountAccuracy(accuracy, {name:root.dataset.name, angles:angles});
      var select = function (button) {
        if (button.getAttribute("aria-pressed") === "true") return;
        Array.prototype.forEach.call(modes.children, function (b) { b.setAttribute("aria-pressed", String(b === button)); });
        show(button);
      };
      availableStances.forEach(function (key) {
        var button = document.createElement("button");
        button.type = "button";
        button.textContent = stances[key];
        button.dataset.mode = key;
        button.addEventListener("click", function () { root.removeAttribute('data-still'); select(button); });
        modes.append(button);
      });
      select(modes.firstElementChild);
      if (inspected) {
        var caption = accuracy.querySelector('figcaption');
        accuracyLegend(caption);
        modes.before(accuracy.querySelector('.td2-chart-distance'));
      }
    } else accuracy.remove();
    var recoil = body.querySelector(".recoil-component");
    if (root.dataset.recoil) {
      drawTarget(recoil.querySelector(".recoil-target"), target, artUrl, true);
      var trace = JSON.parse(root.dataset.recoil);
      mountRecoil(recoil, trace);
      if (inspected) {
        recoilKey(recoil, trace);
      }
    } else recoil.remove();
  });
}
if (!document._td2BrandSetsRuntime.initWeaponCharts) {
  document._td2BrandSetsRuntime.weaponChartTools = {
    stances: stances, panelMarkup: panelMarkup, legend: accuracyLegend, key: recoilKey,
    mountAccuracy: mountAccuracy, mountRecoil: mountRecoil, drawTarget: drawTarget, together: drawTogether
  };
  document._td2BrandSetsRuntime.initWeaponCharts = initCharts;
  if (document.readyState !== "loading") initCharts(document);
}
})();

/* Article kit: searchable data lists and table-driven charts for mechanism and catalogue pages.
   Both read only the article markup (see 模块:TD2数据查询 and the .td2-chart contract) and mount once per node. */
(function () {
  'use strict';
  var runtime = document._td2BrandSetsRuntime;
  if (!runtime || runtime.initArticleKit) return;
  var collator = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('zh-Hans-CN', {numeric: true}) : null;
  var SVG = 'http://www.w3.org/2000/svg';

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function words(value) { return (value || '').trim().split(/\s+/).filter(Boolean); }
  function normalize(value) { return value.replace(/\s+/g, ' ').toLowerCase(); }

  /* ---- Pinyin matching ----
   * Same normalisation and match rules as the shared Wiki search matcher (ui/search/index.mjs):
   * literal text, full pinyin, initials, or Han characters mixed with syllables or initials.
   * Kept in ES5 here because the Gadget is a classic script. */
  var HAN = /[\u3400-\u9fff]/;
  var NON_WORD = (function () {
    try { return new RegExp('[^\\p{L}\\p{N}]', 'gu'); } catch (e) { return /[\s!-\/:-@\[-`{-~\u00b7\u3000-\u303f\uff00-\uff0f\uff1a-\uff20]/g; }
  })();
  function plain(value) {
    return (value.normalize ? value.normalize('NFKC') : value).toLowerCase().replace(/\u00fc/g, 'v').replace(NON_WORD, '');
  }
  function readingFields(value) {
    return (value || '').split('|').filter(Boolean).map(function (entry) {
      var cut = entry.indexOf(':');
      var chars = Array.from(plain(entry.slice(0, cut)));
      var syllables = entry.slice(cut + 1).split(' '), next = 0;
      var sounds = chars.map(function (c) { return HAN.test(c) ? syllables[next++] || c : c; });
      return {chars: chars, sounds: sounds, full: sounds.join(''),
        initials: sounds.map(function (sound) { return sound.charAt(0); }).join('')};
    });
  }
  // Each step consumes one character, one syllable or one initial, starting at any character.
  function mixedMatch(q, field) {
    var offsets = [];
    for (var i = 0; i < field.chars.length; ++i) {
      var next = [], starts = [0].concat(offsets);
      var tokens = [field.chars[i], field.sounds[i], field.sounds[i].charAt(0)];
      for (var j = 0; j < starts.length; ++j) {
        for (var k = 0; k < tokens.length; ++k) {
          if (q.substr(starts[j], tokens[k].length) !== tokens[k]) continue;
          var end = starts[j] + tokens[k].length;
          if (end === q.length) return true;
          if (next.indexOf(end) < 0) next.push(end);
        }
      }
      offsets = next;
    }
    return false;
  }
  function pinyinMatch(term, fields) {
    var q = plain(term);
    if (!q) return false;
    return fields.some(function (field) {
      return field.full.indexOf(q) >= 0 || field.initials.indexOf(q) >= 0 || (HAN.test(q) && mixedMatch(q, field));
    });
  }

  /* ---- Data query ---- */
  function mountQuery(root) {
    root.setAttribute('data-mounted', '');
    var rows = Array.prototype.slice.call(root.querySelectorAll('[data-query-row]'));
    if (!rows.length) return;
    var body = rows[0].parentNode;
    var order = rows.slice();
    var texts = rows.map(function (row) { return normalize(row.textContent); });
    var readings = rows.map(function (row) { return readingFields(row.getAttribute('data-query-readings')); });
    var facets = Array.prototype.map.call(root.querySelectorAll('.td2-query-facets > [data-facet]'), function (node) {
      var key = node.getAttribute('data-facet');
      return {
        key: key, label: node.getAttribute('data-label') || key, depends: node.getAttribute('data-depends'),
        options: Array.prototype.map.call(node.querySelectorAll('[data-value]'), function (option) {
          return {value: option.getAttribute('data-value'), label: option.textContent, when: words(option.getAttribute('data-when'))};
        }),
        tokens: rows.map(function (row) { return words(row.getAttribute('data-facet-' + key)); })
      };
    });
    // Optional sections: a [data-query-group] (with its heading) hides when none of its rows match.
    // Sorting reorders rows within the first row's parent, so sortable lists stay ungrouped.
    var groups = Array.prototype.map.call(root.querySelectorAll('[data-query-group]'), function (node) {
      return {node: node, rows: rows.filter(function (row) { return node.contains(row); })};
    });
    var state = {terms: [], selected: {}, sort: null, direction: 1};
    var unit = root.getAttribute('data-query-unit') || '项';

    var controls = element('div', 'td2-query-controls');
    var search = element('input', 'td2-query-search');
    search.type = 'search';
    search.placeholder = root.getAttribute('data-query-placeholder') || '搜索';
    search.setAttribute('aria-label', search.placeholder);
    var searchRow = element('div', 'td2-query-search-row');
    var reset = element('button', 'td2-query-reset', '清除条件');
    reset.type = 'button';
    searchRow.append(search, reset);
    controls.appendChild(searchRow);
    var facetRows = {};
    facets.forEach(function (facet) {
      var row = element('div', 'control-row');
      var group = element('div', 'buttons');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', facet.label);
      var all = element('button', '', '全部');
      all.type = 'button';
      all.dataset.value = '';
      group.appendChild(all);
      facet.buttons = [all];
      facet.options.forEach(function (option) {
        var button = element('button', '', option.label);
        button.type = 'button';
        button.dataset.value = option.value;
        option.button = button;
        group.appendChild(button);
        facet.buttons.push(button);
      });
      group.addEventListener('click', function (event) {
        var button = event.target.closest('button');
        if (!button) return;
        state.selected[facet.key] = button.dataset.value || null;
        update();
      });
      row.append(element('span', 'control-label', facet.label), group);
      facetRows[facet.key] = row;
      controls.appendChild(row);
    });
    var status = element('div', 'td2-query-status');
    status.setAttribute('role', 'status');
    controls.appendChild(status);
    var noun = root.getAttribute('data-query-noun') || unit.replace(/^个/, '');
    var empty = element('p', 'td2-query-empty', '没有符合条件的' + noun + '。');
    empty.hidden = true;
    root.insertBefore(controls, root.firstChild);
    root.appendChild(empty);

    var pending = 0;
    search.addEventListener('input', function () {
      if (pending) return;
      pending = requestAnimationFrame(function () {
        pending = 0;
        state.terms = normalize(search.value).split(' ').filter(Boolean);
        update();
      });
    });
    reset.addEventListener('click', function () {
      search.value = '';
      state.terms = [];
      state.selected = {};
      update();
      search.focus();
    });

    root.querySelectorAll('th[data-sort]').forEach(function (th) {
      var index = Array.prototype.indexOf.call(th.parentNode.children, th);
      var button = element('button', 'td2-query-sort');
      button.type = 'button';
      while (th.firstChild) button.appendChild(th.firstChild);
      th.appendChild(button);
      th.setAttribute('aria-sort', 'none');
      button.addEventListener('click', function () {
        if (state.sort === index) {
          if (state.direction === 1) state.direction = -1; else state.sort = null;
        } else {
          state.sort = index;
          state.direction = 1;
        }
        sort(th.getAttribute('data-sort'));
      });
    });

    function cellValue(row, index, kind) {
      var cell = row.children[index];
      var raw = cell ? (cell.getAttribute('data-sort-value') || cell.textContent.trim()) : '';
      return kind === 'number' ? Number(raw) || 0 : raw;
    }
    function sort(kind) {
      var sorted = order.slice();
      if (state.sort !== null) {
        var index = state.sort, direction = state.direction;
        sorted.sort(function (a, b) {
          var x = cellValue(a, index, kind), y = cellValue(b, index, kind);
          var result = kind === 'number' ? x - y : (collator ? collator.compare(x, y) : (x < y ? -1 : x > y ? 1 : 0));
          return (result || order.indexOf(a) - order.indexOf(b)) * direction;
        });
      }
      var fragment = document.createDocumentFragment();
      sorted.forEach(function (row) { fragment.appendChild(row); });
      body.appendChild(fragment);
      root.querySelectorAll('th[data-sort]').forEach(function (th) {
        var index = Array.prototype.indexOf.call(th.parentNode.children, th);
        th.setAttribute('aria-sort', index !== state.sort ? 'none' : state.direction === 1 ? 'ascending' : 'descending');
      });
    }

    function update() {
      facets.forEach(function (facet) {
        var parent = facet.depends && state.selected[facet.depends];
        var available = !facet.depends || !!parent;
        facetRows[facet.key].hidden = !available;
        facet.options.forEach(function (option) {
          option.button.hidden = !!parent && option.when.length > 0 && option.when.indexOf(parent) < 0;
        });
        var current = state.selected[facet.key];
        var option = facet.options.filter(function (o) { return o.value === current; })[0];
        if (!available || (current && (!option || option.button.hidden))) state.selected[facet.key] = null;
        facet.buttons.forEach(function (button) {
          button.setAttribute('aria-pressed', String((button.dataset.value || null) === (state.selected[facet.key] || null)));
        });
      });
      var shown = 0;
      rows.forEach(function (row, i) {
        var visible = state.terms.every(function (term) {
          return texts[i].indexOf(term) >= 0 || pinyinMatch(term, readings[i]);
        }) &&
          facets.every(function (facet) {
            var value = state.selected[facet.key];
            return !value || facet.tokens[i].indexOf(value) >= 0;
          });
        row.hidden = !visible;
        if (visible) shown++;
      });
      groups.forEach(function (group) {
        group.node.hidden = group.rows.every(function (row) { return row.hidden; });
      });
      var filtered = state.terms.length || facets.some(function (facet) { return state.selected[facet.key]; });
      reset.hidden = !filtered;
      status.textContent = filtered ? '显示 ' + shown + ' / ' + rows.length + ' ' + unit : '共 ' + rows.length + ' ' + unit;
      empty.hidden = shown > 0;
    }

    update();
  }

  /* ---- Table-driven charts ---- */
  var PALETTE = ['#ff6a13', '#e8e8e8', '#d6a348', '#66a87a'];
  var plots = new Map();
  var resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (entries) {
    entries.forEach(function (entry) {
      var chart = plots.get(entry.target);
      if (!chart) return;
      if (!entry.target.isConnected) { resize.unobserve(entry.target); plots.delete(entry.target); return; }
      if (Math.abs(entry.contentRect.width - chart.width) > 24) drawChart(chart);
    });
  }) : null;

  function svg(tag, attrs, text) {
    var node = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function parse(text) {
    var value = Number(String(text).replace(/[,%\s]|–.*$/g, '').replace('−', '-'));
    return Number.isFinite(value) ? value : null;
  }
  // 默认按列读取：首列为分类，带 data-series 的列为系列。data-orient="rows" 时转置：
  // 表头首行（除首格）为分类，每个以 th[data-series] 开头的行为一个系列。
  function readTable(root) {
    var table = root.querySelector('table');
    if (!table) return null;
    var rows = Array.prototype.filter.call(table.rows, function (row) { return row.cells.length; });
    var header = rows.shift();
    var series = [], categories;
    if (root.getAttribute('data-orient') === 'rows') {
      categories = Array.prototype.slice.call(header.cells, 1).map(function (cell) { return cell.textContent.trim(); });
      rows.forEach(function (row) {
        if (!row.cells[0].hasAttribute('data-series')) return;
        series.push({cell: row.cells[0], name: row.cells[0].textContent.trim(),
          values: Array.prototype.slice.call(row.cells, 1).map(function (cell) { return parse(cell.textContent); })});
      });
    } else {
      Array.prototype.forEach.call(header.cells, function (cell, index) {
        if (cell.hasAttribute('data-series')) series.push({cell: cell, index: index, name: cell.textContent.trim(), values: []});
      });
      categories = rows.map(function (row) { return row.cells[0].textContent.trim(); });
      series.forEach(function (s) { s.values = rows.map(function (row) { return row.cells[s.index] ? parse(row.cells[s.index].textContent) : null; }); });
    }
    return {categories: categories, series: series, xLabel: header.cells[0].textContent.trim()};
  }
  function format(value, unit) {
    var text = Math.abs(value - Math.round(value)) < 1e-9 ? String(Math.round(value)) : value.toFixed(value < 10 ? 2 : 1).replace(/0+$/, '').replace(/\.$/, '');
    return text + (unit || '');
  }
  function ticks(max) {
    var step = Math.pow(10, Math.floor(Math.log10(max || 1)));
    if (max / step < 2.5) step /= 5; else if (max / step < 5) step /= 2;
    var list = [];
    for (var v = 0; v <= max + 1e-9; v += step) list.push(Math.round(v * 1e6) / 1e6);
    return list;
  }

  function drawChart(chart) {
    var plot = chart.plot, data = chart.data, root = chart.root;
    var width = Math.max(300, Math.min(960, Math.round(plot.clientWidth || 560)));
    chart.width = width;
    var compact = width < 460;
    var height = compact ? 240 : Math.round(Math.min(380, Math.max(280, width * .4)));
    var unit = root.getAttribute('data-y-unit') || '';
    var all = [];
    data.series.forEach(function (s) { s.values.forEach(function (v) { if (v !== null) all.push(v); }); });
    var guides = words(root.getAttribute('data-guides')).map(Number).filter(Number.isFinite);
    var max = Number(root.getAttribute('data-y-max')) || Math.max.apply(null, all.concat(guides)) * 1.12;
    var grid = ticks(max);
    max = grid[grid.length - 1] < max ? grid[grid.length - 1] + (grid[1] - grid[0]) : grid[grid.length - 1];
    var left = compact ? 40 : 48, right = 14, top = 18, bottom = 44;
    var w = width - left - right, h = height - top - bottom;
    var y = function (v) { return top + h - h * v / max; };
    var bar = root.getAttribute('data-chart') === 'bar';
    var n = data.categories.length;
    var x = function (i) { return bar ? left + w * (i + .5) / n : left + (n === 1 ? w / 2 : w * i / (n - 1)); };
    var font = 'Arial, "Microsoft YaHei", sans-serif';
    var node = svg('svg', {viewBox: '0 0 ' + width + ' ' + height, width: width, height: height, role: 'img',
      'aria-label': root.getAttribute('aria-label') || '', 'font-family': font});
    var axis = svg('g', {fill: '#b8b8b8', 'font-size': compact ? 11 : 12});
    grid.concat(max > grid[grid.length - 1] ? [max] : []).forEach(function (v) {
      node.appendChild(svg('path', {d: 'M' + left + ' ' + y(v) + 'H' + (left + w), stroke: '#eee', 'stroke-opacity': v ? .12 : .45}));
      axis.appendChild(svg('text', {x: left - 7, y: y(v) + 4, 'text-anchor': 'end'}, format(v, unit)));
    });
    data.categories.forEach(function (label, i) {
      axis.appendChild(svg('text', {x: x(i), y: top + h + 18, 'text-anchor': 'middle'}, label));
    });
    axis.appendChild(svg('text', {x: left + w / 2, y: height - 6, 'text-anchor': 'middle', fill: '#8c8c8c'}, data.xLabel));
    node.appendChild(axis);
    guides.forEach(function (v) {
      node.appendChild(svg('path', {d: 'M' + left + ' ' + y(v) + 'H' + (left + w), stroke: '#ff6a13', 'stroke-opacity': .7, 'stroke-dasharray': '4 4'}));
      var label = root.getAttribute('data-guide-label');
      // Left-aligned: rising series usually meet a ceiling guide at the right edge.
      node.appendChild(svg('text', {x: left + 4, y: y(v) - 6, 'text-anchor': 'start', fill: '#ff6a13', 'font-size': 12},
        (label ? label + ' ' : '') + format(v, unit)));
    });
    data.series.forEach(function (s, k) {
      var color = PALETTE[k % PALETTE.length];
      var group = svg('g', {fill: color, stroke: color});
      if (bar) {
        var slot = w / n, gap = Math.min(18, slot * .2), band = (slot - gap * 2) / data.series.length;
        s.values.forEach(function (v, i) {
          if (v === null) return;
          var bx = left + slot * i + gap + band * k;
          var rect = svg('rect', {x: bx, y: y(v), width: Math.max(2, band - 4), height: top + h - y(v), stroke: 'none', 'fill-opacity': k ? .55 : .85});
          rect.appendChild(svg('title', {}, data.categories[i] + ' · ' + s.name + '：' + format(v, unit)));
          group.appendChild(rect);
          if (band >= 30) group.appendChild(svg('text', {x: bx + (band - 4) / 2, y: y(v) - 6, 'text-anchor': 'middle', stroke: 'none', 'font-size': 12, 'font-weight': 600}, format(v, unit)));
        });
      } else {
        var points = [];
        s.values.forEach(function (v, i) { if (v !== null) points.push([x(i), y(v), v, i]); });
        group.appendChild(svg('polyline', {points: points.map(function (p) { return p[0] + ',' + p[1]; }).join(' '), fill: 'none', 'stroke-width': 2}));
        points.forEach(function (p) {
          var dot = svg('rect', {x: p[0] - 3, y: p[1] - 3, width: 6, height: 6, stroke: 'none'});
          dot.appendChild(svg('title', {}, data.categories[p[3]] + ' · ' + s.name + '：' + format(p[2], unit)));
          group.appendChild(dot);
        });
      }
      node.appendChild(group);
    });
    plot.replaceChildren(node);
    if (!chart.legend && data.series.length > 1) {
      chart.legend = element('div', 'td2-chart-legend');
      data.series.forEach(function (s, k) {
        var item = element('span', 'td2-chart-key', s.name);
        item.style.setProperty('--key', PALETTE[k % PALETTE.length]);
        chart.legend.appendChild(item);
      });
      plot.parentNode.insertBefore(chart.legend, plot.nextSibling);
    }
  }

  function mountChart(root) {
    root.setAttribute('data-mounted', '');
    var data = readTable(root);
    if (!data || !data.series.length || !data.categories.length) return;
    var plot = root.querySelector('.td2-chart-plot');
    if (!plot) {
      plot = element('div', 'td2-chart-plot');
      root.insertBefore(plot, root.firstChild);
    }
    plot.setAttribute('aria-hidden', 'true');
    // 表格中的系列标题带上与图形相同的色块，表格本身即图例。
    data.series.forEach(function (s, k) {
      s.cell.classList.add('td2-chart-key');
      s.cell.style.setProperty('--key', PALETTE[k % PALETTE.length]);
    });
    var chart = {root: root, plot: plot, data: data, width: 0};
    drawChart(chart);
    if (resize) { plots.set(plot, chart); resize.observe(plot); }
  }

  runtime.initArticleKit = function (scope) {
    (scope || document).querySelectorAll('.td2-query:not([data-mounted])').forEach(mountQuery);
    (scope || document).querySelectorAll('.td2-chart:not([data-mounted])').forEach(mountChart);
  };
  if (document.readyState !== 'loading') runtime.initArticleKit(document);
})();
