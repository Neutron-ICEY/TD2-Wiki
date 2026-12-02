'use strict';
const fs=require('node:fs'),path=require('node:path');
function workspace(root=process.env.TD2_WIKI_ROOT||path.resolve(__dirname,'../../..')){
  const resolved=path.resolve(root);
  if(!fs.existsSync(path.join(resolved,'data/equipment/records.json'))||!fs.existsSync(path.join(resolved,'data/equipment/attributes.json')))throw new Error('EDITOR_ROOT_INPUTS_NOT_FOUND: '+resolved);
  return resolved;
}
let cached;
function equipment(root){
  root=workspace(root);
  const recordFile=fs.statSync(path.join(root,'data/equipment/records.json'));
  const registryFile=fs.statSync(path.join(root,'publishing/registry.json'));
  const skillFile=fs.statSync(path.join(root,'data/skills/records.json'),{throwIfNoEntry:false})
    ||fs.statSync(path.join(root,'wiki/modules/TD2技能映射.lua'),{throwIfNoEntry:false});
  const stamp=[root,recordFile.mtimeMs,recordFile.size,registryFile.mtimeMs,registryFile.size,skillFile?.mtimeMs,skillFile?.size].join(':');
  if(cached?.stamp===stamp)return cached.data;
  const data={catalog:require(path.join(root,'tools/equipment/catalog.cjs')).data(root).options.equipmentCatalog};
  cached={stamp,data};return data;
}
module.exports={workspace,equipment};
