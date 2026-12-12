// Values are generated together with the Worker and verified data pages.
const release = TD2_SIM_RELEASE;
let artwork;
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
  if (name === 'assets-manifest.json') artwork = JSON.parse(new TextDecoder().decode(bytes)).huijiArt;
  return bytes;
}
export function assetUrl(path) {
  if (!path) return null;
  if (path === 'assets/ui/information.png') return file(release.informationIcon);
  if (artwork.files[path]) return file(artwork.files[path]);
  if (artwork.cells[path]) return '/' + path;
  throw new Error('未登记的模拟器图片 · ' + path);
}
export function atlasImage(props) {
  const cell = artwork?.cells[props.src.replace(/^\//,'')];
  if (!cell) return null;
  const [sheet,x,y,w,h] = cell;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns,'svg');
  svg.setAttribute('width',w); svg.setAttribute('height',h);
  svg.setAttribute('viewBox','0 0 '+w+' '+h);
  if (props.className) svg.setAttribute('class',props.className);
  if (props.alt) { svg.setAttribute('role','img'); svg.setAttribute('aria-label',props.alt); }
  else svg.setAttribute('aria-hidden','true');
  if (props.title) {
    const title = document.createElementNS(ns,'title'); title.textContent = props.title; svg.append(title);
  }
  const clip = document.createElementNS(ns,'svg');
  clip.setAttribute('width',w); clip.setAttribute('height',h);
  const image = document.createElementNS(ns,'image');
  image.setAttribute('href',file(sheet)); image.setAttribute('x',-x); image.setAttribute('y',-y);
  image.setAttribute('width',2048); image.setAttribute('height',2048);
  clip.append(image); svg.append(clip);
  return svg;
}
