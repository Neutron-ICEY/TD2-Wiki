// Only for double-clicking an offline preview. HTTP previews use the original Reader request.
(function () {
  'use strict';
  if (location.protocol !== 'file:') return;
  var directory = new URL('.', location.href);
  var read = window.fetch;
  window.fetch = function (input, options) {
    if (typeof input !== 'string') return read.apply(this, arguments);
    var url = new URL(input, directory);
    var file = url.pathname.slice(directory.pathname.length);
    if (url.protocol !== 'file:' || url.host !== directory.host || !url.pathname.startsWith(directory.pathname) ||
        url.search !== '?action=render' || !/^progress-collectibles-(comms|blacksites)-[\w-]+\.html$/.test(file)) {
      return read.apply(this, arguments);
    }
    return new Promise(function (resolve, reject) {
      var element = document.createElement('script'), signal = options && options.signal;
      function finish(error, text) {
        if (signal) signal.removeEventListener('abort', abort);
        element.remove();
        if (error) reject(error);
        else resolve(new Response(text, {headers: {'Content-Type': 'text/html;charset=utf-8'}}));
      }
      function abort() { finish(new DOMException('Cancelled', 'AbortError')); }
      if (signal && signal.aborted) return abort();
      if (signal) signal.addEventListener('abort', abort, {once:true});
      element.src = new URL('recordings/' + file + '.js', directory).href;
      element.receive = function (html) { finish(null, html); };
      element.onerror = function () { finish(new Error('Missing local recording page')); };
      document.head.appendChild(element);
    });
  };
})();
