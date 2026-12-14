import {readCombatCatalog} from '../catalog.mjs';
import {readPrototypeCatalog, withPrototypeCatalog} from '../prototypes.mjs';
import {readThreatCatalog} from './attributes.mjs';
import {combatInputs} from './inputs.mjs';
import {replay} from './replay.mjs';

let catalog, data;
self.onmessage = async ({data: message}) => {
  const {id, action} = message;
  try {
    if (action === 'load') {
      const base = await readCombatCatalog(message.base, message.combat);
      catalog = withPrototypeCatalog(base, await readPrototypeCatalog(base, message.prototypes));
      data = await readThreatCatalog(catalog, message.threat);
      self.postMessage({id, ok: true, revision: data.revision});
    } else if (action === 'threat' && data) {
      const {scene, builds} = message;
      const inputs = combatInputs(catalog, data, scene, builds);
      self.postMessage({id, ok: true, result: {inputs, ...replay(scene, data, inputs)}});
    } else throw new Error('未知威胁计算请求或数据尚未载入');
  } catch (error) {
    self.postMessage({id, ok: false, error: error.message});
  }
};
