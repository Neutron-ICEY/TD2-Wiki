import {readCombatCatalog} from './catalog.mjs';
import {readPrototypeCatalog,withPrototypeCatalog} from './prototypes.mjs';
import {compareCombat,sensitivity} from './analysis.mjs';

let catalog;
let pending=Promise.resolve();
self.onmessage=({data})=>pending=pending.then(()=>handle(data));

async function handle(data) {
  const {id,action}=data;
  try {
    if(action==='load') {
      const next=await readCombatCatalog(data.base,data.combat);
      catalog=data.prototypes===undefined ? next : withPrototypeCatalog(next,await readPrototypeCatalog(next,data.prototypes));
      self.postMessage({id,ok:true,revision:catalog.combat.revision});return;
    }
    if(!catalog) throw new Error('数据尚未载入');
    let result;
    if(action==='simulate')result=compareCombat(catalog,data.builds,data.scenario,data.metric);
    else if(action==='scan')result=sensitivity(catalog,data.builds,data.scenario,data.options);
    else throw new Error('未知 Worker 请求');
    self.postMessage({id,ok:true,result});
  } catch(e) {
    self.postMessage({id,ok:false,error:e.message,reasons:e.reasons??[]});
  }
}
