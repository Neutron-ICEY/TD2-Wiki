import {mount} from './host.js';
export {defineLoader, unmount} from './host.js';

const release = TD2_SIM_RELEASE;
const resources = new Map();

function once(key, load) {
  if (!resources.has(key)) resources.set(key, Promise.resolve().then(load).catch(error => {
    resources.delete(key);
    throw error;
  }));
  return resources.get(key);
}

function stylesheet(title) {
  return once(title, () => new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = mw.util.getUrl(title, {action:'raw', ctype:'text/css'});
    link.onload = resolve;
    link.onerror = () => { link.remove(); reject(new Error('无法读取计算器样式')); };
    document.head.append(link);
  }));
}

export function attach(node) {
  let root = node;
  // Old article HTML and the stable entry can expire from Huiji caches independently.
  if (node.id === 'td2-damage-simulator') {
    if (node.querySelector('[data-calculator]')) return;
    root = document.createElement('div');
    root.dataset.calculator = 'damage';
    root.className = 'td2-calculator td2-control-palette';
    node.replaceChildren(root);
  }
  return mount(root, async () => {
    if (!Object.hasOwn(release.calculators, root.dataset.calculator)) throw new Error('计算器尚未登记。');
    const tool = release.calculators[root.dataset.calculator];
    await Promise.all([stylesheet(tool.style), once(tool.dependencies.join('|'), () => mw.loader.using(tool.dependencies))]);
    await once(tool.runtime, () => mw.loader.getScript(mw.util.getUrl(tool.runtime, {action:'raw', ctype:'text/javascript'})));
    const start = window[tool.module].start;
    return (content, signal) => start(content, signal, tool.runtime);
  }, () => stylesheet(release.commonStyle));
}
