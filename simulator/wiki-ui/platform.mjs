export const createSimulationWorker = () => new Worker(new URL('../worker.mjs', import.meta.url), {type: 'module'});
export const assetUrl = rel => rel ? new URL('../' + rel, import.meta.url).href : null;
export const atlasImage = () => null;
export const fetchData = name => fetch(new URL('../data/' + name, import.meta.url));
