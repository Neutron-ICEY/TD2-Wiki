import {defineLoader} from './loader.js';

export {defineLoader};

const instances = new Map();
let removals;

export function unmount(root) {
  const instance = instances.get(root);
  if (!instance) return;
  instances.delete(root);
  instance.abort();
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
  status.textContent = '正在加载';
  const content = document.createElement('div');
  content.hidden = true;
  root.setAttribute('aria-busy', 'true');
  root.replaceChildren(status, content);
  try {
    if (prepare) await prepare();
    instance.signal.throwIfAborted();
    status.prepend(loader);
    const start = await load();
    instance.signal.throwIfAborted();
    await start(content, instance.signal);
    instance.signal.throwIfAborted();
    content.hidden = false;
    status.remove();
    root.setAttribute('aria-busy', 'false');
  } catch (error) {
    if (instance.signal.aborted) return;
    instance.abort();
    content.remove();
    root.setAttribute('aria-busy', 'false');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = '重试';
    retry.onclick = () => { unmount(root); mount(root, load, prepare); };
    status.replaceChildren('计算器加载失败。' + (error?.message || ''), retry);
  }
}
