(function () {
  'use strict';
  var shell, observer;
  // Calculators near the first screen mount at once; ones further down wait until they approach the viewport.
  var MARGIN = 400;
  function start(root) {
    if (!shell) shell = mw.loader.getScript(mw.util.getUrl('__SHELL__', {action: 'raw', ctype: 'text/javascript'}));
    shell.then(function () { window.TD2CalculatorShell.attach(root); }, function () {
      shell = null;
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
      retry.onclick = function () { listening.abort(); start(root); };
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
    var box = root.getBoundingClientRect();
    // Lets the full-page loading area centre its glyph in the viewport (see Reader CSS).
    root.style.setProperty('--td2-calculator-top', Math.max(0, Math.round(box.top)) + 'px');
    if (!window.IntersectionObserver || box.top < innerHeight + MARGIN && box.bottom > -MARGIN) return start(root);
    observer = observer || new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        start(entry.target);
      });
    }, {rootMargin: MARGIN + 'px 0px'});
    observer.observe(root);
  }
  mw.hook('wikipage.content').add(function ($content) {
    var node = $content[0], selector = '[data-calculator].td2-calculator, #td2-damage-simulator:empty';
    if (node.matches && node.matches(selector)) schedule(node);
    node.querySelectorAll(selector).forEach(schedule);
  });
}());
