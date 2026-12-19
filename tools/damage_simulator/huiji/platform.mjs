// Values are generated together with the Worker and verified data pages.
const release = TD2_SIM_RELEASE;
const script = title => mw.util.getUrl(title, {action:'raw', ctype:'text/javascript'});
const file = name => mw.util.getUrl('Special:FilePath/' + name);
export const pageUrl = title => mw.util.getUrl(title);
export const createSimulationWorker = () => new Worker(script(release.worker));

const verified = new Map();
export async function fetchData(name) {
  if (!verified.has(name)) verified.set(name, readData(name).catch(error => {
    verified.delete(name);
    throw error;
  }));
  return new Response(await verified.get(name));
}
async function readData(name) {
  const source = release.data[name];
  const response = await fetch(script(source.title));
  if (!response.ok) throw new Error('无法读取资料 · ' + name);
  const packed = Uint8Array.from(atob(await response.json()), c => c.charCodeAt(0));
  const bytes = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), b=>b.toString(16).padStart(2,'0')).join('');
  if (hash !== source.sha256) throw new Error('资料校验失败 · ' + name);
  return bytes;
}
export function assetUrl(path) {
  if (!path) return null;
  if (path === 'assets/ui/information.png') return file(release.informationIcon);
  if (!path.startsWith('assets/')) throw new Error('未登记的模拟器图片 · ' + path);
  return file(path.slice(path.lastIndexOf('/') + 1));
}
