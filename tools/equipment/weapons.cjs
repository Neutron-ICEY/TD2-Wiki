'use strict';
const path=require('node:path'),identity=require('../identity.cjs'),crafting=require('./crafting.cjs');
const root=path.resolve(__dirname,'../..');
function skinCatalog(workspace=root){
  return new Map(identity.raw(workspace,'data/equipment/weapon-skins.json').skins.map(skin=>[skin.uid,skin]));
}
function rows(entity,workspace=root,blueprints,catalog=skinCatalog(workspace)){
  blueprints??=crafting.playerBlueprints(crafting.load(workspace),require('./acquisition.cjs').rules(workspace).unavailable_blueprints);
  const models=entity.collections?.武器型号资料?.rows||[];
  const modelsData=models.map(record=>record.data);
  const exclusiveDyes=new Set(modelsData.flatMap(model=>(model.skins||[])
    .filter(skin=>skin.preattached&&skin.tags.some(tag=>tag.startsWith('Skin_Named_Exclusive_')))
    .map(skin=>skin.uid)));
  // A sibling may inherit the socket for a named gun's default dye.
  const modelSkins=model=>(model?.skins||[]).filter(skin=>skin.preattached||!exclusiveDyes.has(skin.uid));
  const base=modelsData.find(model=>model.kind==='normal');
  const baseSkins=new Set(modelSkins(base).map(skin=>skin.uid));
  function rank(skin){
    if(skin.preattached)return 0;
    if(baseSkins.has(skin.uid))return 5;
    const medal=skin.tags.map(tag=>tag.match(/(?:^|_)Veteran_Reward_(Bronze|Silver|Gold)$/)).find(Boolean);
    return medal?{Bronze:2,Silver:3,Gold:4}[medal[1]]:1;
  }
  return models.map(record=>{
    const r=structuredClone(record.data),uids=[r.装备UID,...(r.variants||[]).map(v=>v.uid)];
    for(const roll of r.attributes||[]){
      const numbers=['maximum','granted'].filter(field=>Object.hasOwn(roll,field));
      if(Object.hasOwn(roll,'reference_field')||(numbers.length&&
          (numbers.some(field=>!Number.isFinite(roll[field]))||!roll.native_roll?.pools?.length||
           !roll.native_roll.quality||!/^code1_data[0-9]+$/.test(roll.native_roll.generation))))
        throw new Error('Weapon attribute requires native roll evidence: '+r.装备UID+' / '+roll.id);
      delete roll.native_roll;
    }
    if(r.asset_ref)r.image=identity.asset(r.asset_ref,workspace).title.split(':').slice(1).join(':');
    const available=new Map();
    for(const skin of modelSkins(r)){
      if(skin.preattached||!available.has(skin.uid))available.set(skin.uid,skin);
    }
    r.skins=[...available.values()].sort((a,b)=>rank(a)-rank(b)).map(skin=>{
      const entry=catalog.get(skin.uid);
      if(!entry||entry.asset_ref!==skin.asset_ref)throw new Error('Unregistered weapon skin: '+skin.uid);
      const card={name:skin.name,en:entry.english_name};
      if(entry.image_method==='texture_cover')card.swatch=true;
      if(skin.asset_ref)card.image=identity.asset(skin.asset_ref,workspace).title.split(':').slice(1).join(':');
      return card;
    });
    r.blueprints=Object.entries(blueprints).filter(([,b])=>b.targets.some(uid=>uids.includes(uid))).map(([uid,b])=>({uid,name:b.name||r.装备名称,purpose:b.purpose}));
    delete r.asset_ref;delete r.variants;
    return r;
  });
}
module.exports={rows,skinCatalog};
