(function () {
  'use strict';
  var shell, observer, removals;
  var waiting = new Set(), starting = new WeakSet();
  // Calculators near the first screen mount at once; ones further down wait until they approach the viewport.
  var MARGIN = 400;
  function stopWaiting(root) {
    if (!waiting.delete(root)) return;
    observer.unobserve(root);
    if (!waiting.size) removals.disconnect();
  }
  function start(root) {
    stopWaiting(root);
    if (!root.isConnected || starting.has(root)) return;
    starting.add(root);
    if (!shell) shell = mw.loader.getScript(mw.util.getUrl('__SHELL__', {action: 'raw', ctype: 'text/javascript'}));
    shell.then(function () {
      starting.delete(root);
      if (root.isConnected) window.TD2CalculatorShell.attach(root);
    }, function () {
      starting.delete(root);
      shell = null;
      if (!root.isConnected) return;
      // Same markup and Space shortcut as host.js failure(); the shell that owns them did not load.
      var el = function (tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
      };
      var status = el('div', 'td2-calculator-status'), alert = el('div', 'td2-calculator-alert');
      var head = el('div', 'td2-calculator-alert-head'), body = el('div', 'td2-calculator-alert-body');
      var icon = el('i', 'td2-calculator-alert-icon'), key = el('i', 'td2-calculator-key'), retry = el('button');
      var listening = new AbortController();
      status.setAttribute('role', 'alert');
      icon.setAttribute('aria-hidden', 'true');
      key.setAttribute('aria-hidden', 'true');
      head.append(el('span', '', '注意：'), icon);
      body.append(el('span', '', '计算器加载失败，请稍后再试一次。'));
      alert.append(head, body);
      retry.type = 'button';
      retry.setAttribute('aria-keyshortcuts', 'Space');
      retry.append(key, el('span', '', '重试'));
      // Before the shell loads there is no host unmount handler for this shortcut.
      var removal = new MutationObserver(function () {
        if (!retry.isConnected) listening.abort();
      });
      removal.observe(document.body, {childList: true, subtree: true});
      listening.signal.addEventListener('abort', function () { removal.disconnect(); }, {once: true});
      retry.addEventListener('click', function () { listening.abort(); start(root); }, {signal: listening.signal});
      document.addEventListener('keydown', function (event) {
        if (event.code !== 'Space' || event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.target.closest && event.target.closest('input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
        var box = retry.getBoundingClientRect();
        if (!retry.isConnected || box.bottom < 0 || box.top > innerHeight) return;
        event.preventDefault();
        retry.click();
      }, {signal: listening.signal});
      status.append(alert, retry);
      root.replaceChildren(status);
    });
  }
  function schedule(root) {
    if (!root.isConnected || starting.has(root) || root.hasAttribute('aria-busy')) return;
    var box = root.getBoundingClientRect();
    // Lets the full-page loading area centre its glyph in the viewport (see Reader CSS).
    root.style.setProperty('--td2-calculator-top', Math.max(0, Math.round(box.top)) + 'px');
    if (!window.IntersectionObserver || box.top < innerHeight + MARGIN && box.bottom > -MARGIN) return start(root);
    observer = observer || new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting && waiting.has(entry.target)) start(entry.target);
      });
    }, {rootMargin: MARGIN + 'px 0px'});
    // Before first visibility there is no mounted host to release an off-screen root.
    removals = removals || new MutationObserver(function (changes) {
      if (changes.some(function (change) { return change.removedNodes.length; })) {
        waiting.forEach(function (node) { if (!node.isConnected) stopWaiting(node); });
      }
    });
    if (!waiting.size) removals.observe(document.body, {childList: true, subtree: true});
    waiting.add(root);
    observer.observe(root);
  }
  mw.hook('wikipage.content').add(function ($content) {
    var node = $content[0], selector = '[data-calculator].td2-calculator, #td2-damage-simulator:empty';
    if (node.matches && node.matches(selector)) schedule(node);
    node.querySelectorAll(selector).forEach(schedule);
  });
}());
