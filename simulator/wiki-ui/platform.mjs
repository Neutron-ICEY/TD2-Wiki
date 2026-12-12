export const createSimulationWorker = () => new Worker(new URL('../worker.mjs', import.meta.url), {type: 'module'});
export const assetUrl = rel => rel ? new URL('../' + rel, import.meta.url).href : null;
export const atlasImage = () => null;
export const fetchData = name => fetch(new URL('../data/' + name, import.meta.url));
// Local previews link to the published Wiki page.
export const pageUrl = title => 'https://td2.huijiwiki.com/wiki/' + encodeURI(title.replaceAll(' ', '_'));
