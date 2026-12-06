(function () {
  'use strict';
  mw.hook('wikipage.content').add(function ($content) {
    var root = $content.find('#td2-damage-simulator')[0];
    if (!root || root.dataset.loading) return;
    root.dataset.loading = 'true';
    var raw = function (title, type) {
      return mw.util.getUrl(title, {action: 'raw', ctype: type});
    };
    mw.loader.load(raw('__STYLE__', 'text/css'), 'text/css');
    mw.loader.using(['ext.gadget.TD2P16SandboxStyle','ext.gadget.TD2P16SandboxScripts']).then(function () {
      return mw.loader.getScript(raw('__RUNTIME__', 'text/javascript'));
    }).catch(function () { root.textContent = '模拟器加载失败，请刷新重试。'; });
  });
}());
