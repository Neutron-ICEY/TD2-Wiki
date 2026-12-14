import {defineLoader} from './loader.js';

export {defineLoader};

const instances = new Map();
let removals;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Game front-end popup: "注意：" title bar, message, optional error-code bar, then the key-prompt retry button.
// entry.js renders the same markup when the shell itself cannot load.
function failure(status, detail, retry) {
  const alert = element('div', 'td2-calculator-alert');
  const head = element('div', 'td2-calculator-alert-head');
  const icon = element('i', 'td2-calculator-alert-icon');
  icon.setAttribute('aria-hidden', 'true');
  head.append(element('span', '', '注意：'), icon);
  const body = element('div', 'td2-calculator-alert-body');
  body.append(element('span', '', '计算器加载失败，请稍后再试一次。'));
  if (detail) body.append(element('span', 'td2-calculator-alert-code', detail));
  alert.append(head, body);
  status.setAttribute('role', 'alert');
  status.replaceChildren(alert, retry);
}

// Space retries like the game's accept prompt while the button is on screen and focus is not in a control.
// The first visible failure takes the key; later listeners see defaultPrevented.
function shortcut(button, signal) {
  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target.closest?.('input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
    const box = button.getBoundingClientRect();
    if (!button.isConnected || box.bottom < 0 || box.top > innerHeight) return;
    event.preventDefault();
    button.click();
  }, {signal});
}

function retryButton(onRetry, signal) {
  const button = element('button');
  button.type = 'button';
  button.setAttribute('aria-keyshortcuts', 'Space');
  const key = element('i', 'td2-calculator-key');
  key.setAttribute('aria-hidden', 'true');
  button.append(key, element('span', '', '重试'));
  shortcut(button, signal);
  button.addEventListener('click', onRetry, {signal});
  return button;
}

// The status fades out over the first screen while the content fades in, then leaves the DOM.
async function reveal(root, status, content) {
  content.hidden = false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return status.remove();
  status.style.height = status.offsetHeight + 'px';
  root.classList.add('is-revealing');
  await Promise.race([
    new Promise(resolve => status.addEventListener('animationend', function done(event) {
      if (event.target !== status) return;
      status.removeEventListener('animationend', done);
      resolve();
    })),
    new Promise(resolve => setTimeout(resolve, 400)),
  ]);
  if (status.parentNode !== root) return;
  status.remove();
  root.classList.remove('is-revealing');
}

export function unmount(root) {
  const instance = instances.get(root);
  if (!instance) return;
  instances.delete(root);
  instance.abort();
  root.classList.remove('is-revealing');
  root.removeAttribute('aria-busy');
  root.replaceChildren();
  if (!instances.size) removals.disconnect();
}

// A content hook can fire repeatedly or replace a previously mounted article.
export async function mount(root, load, prepare) {
  if (instances.has(root) || !root.isConnected) return;
  defineLoader();
  const instance = new AbortController();
  instances.set(root, instance);
  removals ??= new MutationObserver(changes => {
    if (!changes.some(change => change.removedNodes.length)) return;
    for (const node of instances.keys()) if (!node.isConnected) unmount(node);
  });
  if (instances.size === 1) removals.observe(document.body, {childList: true, subtree: true});
  const status = document.createElement('div');
  status.className = 'td2-calculator-status';
  status.setAttribute('role', 'status');
  const loader = document.createElement('td2-loading');
  loader.setAttribute('variant', 'native');
  const label = document.createElement('span');
  label.className = 'td2-calculator-status-label';
  label.textContent = '正在加载';
  status.append(label);
  const content = document.createElement('div');
  content.hidden = true;
  root.setAttribute('aria-busy', 'true');
  // Re-measured here because the page may have shifted since entry.js ran; Reader CSS uses it to centre the full-page glyph.
  root.style.setProperty('--td2-calculator-top', Math.max(0, Math.round(root.getBoundingClientRect().top)) + 'px');
  root.replaceChildren(status, content);
  try {
    if (prepare) await prepare();
    instance.signal.throwIfAborted();
    status.prepend(loader);
    const start = await load();
    instance.signal.throwIfAborted();
    await start(content, instance.signal);
    instance.signal.throwIfAborted();
    await reveal(root, status, content);
    if (instance.signal.aborted) return;
    root.setAttribute('aria-busy', 'false');
  } catch (error) {
    if (instance.signal.aborted) return;
    instance.abort();
    content.remove();
    root.setAttribute('aria-busy', 'false');
    // The failed job is already aborted. The retry shortcut belongs to the remaining mount.
    const retry = new AbortController();
    instances.set(root, retry);
    failure(status, error?.message, retryButton(() => { unmount(root); mount(root, load, prepare); }, retry.signal));
  }
}
