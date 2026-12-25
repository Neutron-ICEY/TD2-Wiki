// Executed inside the page-specific mount function. Keep selectors and events local to this article.
const $ = (selector, scope = root) => scope.querySelector(selector);
const $$ = (selector, scope = root) => Array.from(scope.querySelectorAll(selector));
const esc = value => String(value).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
const img = file => esc(mw.util.getUrl('Special:FilePath/' + file));
const pic = file => file
  ? `<img src="${img(file)}" alt="" loading="lazy" draggable="false">`
  : '<span class="noimg" aria-hidden="true"></span>';
const hash = key => new URLSearchParams(location.hash.slice(1)).get(key);
function setHash(key, value, replace = false) {
  const next = value ? '#' + key + '=' + value : '';
  if (next === location.hash) return false;
  history[replace ? 'replaceState' : 'pushState'](history.state, '', location.pathname + location.search + next);
  return true;
}

const app = document.createElement('div');
// Reader removes the loading panel after mount. Measure deep links at their final position.
root.prepend(app);
const events = new AbortController();
function listen(type, handler, options = {}) {
  window.addEventListener(type, handler, {...options, signal: events.signal});
}
// The skin can replace an article without leaving the document.
const detached = new MutationObserver(() => {
  if (!app.isConnected) {
    events.abort();
    detached.disconnect();
  }
});
detached.observe(document.body, {childList: true, subtree: true});
