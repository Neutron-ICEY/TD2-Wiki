export const createSimulationWorker = (entry = '../worker.mjs') => new Worker(new URL(entry, import.meta.url), {type: 'module'});
export const assetUrl = rel => rel ? new URL('../' + rel, import.meta.url).href : null;
export const atlasImage = () => null;
export const fetchData = name => fetch(new URL('../data/' + name, import.meta.url));
// The combined Reader preview includes offline guides. Standalone previews use the Wiki.
export const pageUrl = title => document.querySelector('link[rel="help"]')?.href ??
  'https://td2.huijiwiki.com/wiki/' + encodeURI(title.replaceAll(' ', '_'));
