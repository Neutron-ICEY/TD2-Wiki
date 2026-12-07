(function () {
  'use strict';
  var shell;
  function start(root) {
    if (!shell) shell = mw.loader.getScript(mw.util.getUrl('__SHELL__', {action: 'raw', ctype: 'text/javascript'}));
    shell.then(function () { window.TD2CalculatorShell.attach(root); }, function () {
      shell = null;
      var retry = document.createElement('button');
      retry.textContent = '重试';
      retry.onclick = function () { start(root); };
      root.replaceChildren('计算器加载失败。', retry);
    });
  }
  mw.hook('wikipage.content').add(function ($content) {
    var node = $content[0], selector = '[data-calculator].td2-calculator, #td2-damage-simulator:empty';
    if (node.matches && node.matches(selector)) start(node);
    node.querySelectorAll(selector).forEach(start);
  });
}());
