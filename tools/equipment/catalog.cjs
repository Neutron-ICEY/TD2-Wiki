'use strict';
const fs=require('node:fs'),path=require('node:path');
function references(root){return require('./database.cjs').references(require('./database.cjs').load(root));}
function skillEditor(root){
  const file=path.join(root,'data/skills/records.json');
  if(!fs.existsSync(file)){
    if(!require('../identity.cjs').registry(root).some(entry=>entry.id==='skill-data'))return {};
    // The collaboration checkout distributes only the reviewed Reader projection.
    const python=require('./import.cjs').resolvePython(root);
    return JSON.parse(require('node:child_process').execFileSync(python.command,
      [...python.args,'-B','-X','utf8','-m','tools.skills.editor'],{cwd:root,encoding:'utf8',windowsHide:true}));
  }
  const {families,attributes}=JSON.parse(fs.readFileSync(file,'utf8'));
  return Object.fromEntries(Object.keys(families).sort().map(id=>{
    const f=families[id];
    const talents=[{id:f.uid.toLowerCase()+'-tiers',mode:'通用',name:'技能分阶'}];
    for(const slot of f.sockets)for(const uid of slot.inactive_attributes||[]){
      talents.push({id:uid.toLowerCase(),mode:'通用',name:attributes[uid].label.zh});
    }
    for(const v of f.variants){
      talents.push({id:v.uid.toLowerCase(),mode:'通用',name:v.name.zh});
      for(const mode of ['PvE','PvP']){
        const uid=v.uid.toLowerCase();
        talents.push({id:uid,mode,name:v.name.zh});
        const key=mode.toLowerCase(), tiers=(key==='pvp'&&v.tiers.pvp_override)||v.tiers.pve;
        for(const row of tiers.slice(0,v.stats.values[key].length-1)){
          for(const t of row.talents){
            const field=uid+'-'+t.uid.toLowerCase();
            if(!talents.some(x=>x.mode===mode&&x.id===field))talents.push({id:field,mode,name:v.name.zh+' · '+t.name.zh});
          }
        }
      }
    }
    return [id,{template:'技能信息',title:f.name.zh,talents}];
  }));
}
function data(root=path.resolve(__dirname,'../..'),records=require('./database.cjs').load(root)){
  return {catalog:[],options:{allowBody:true,equipmentCatalog:{...require('./projection.cjs').editor(records),...skillEditor(root)}}};
}
const reserved=new Set('and break do else elseif end false for function goto if in local nil not or repeat return then true until while'.split(' '));
function lua(value,{compact=false}={}){
  const pad=compact?'':' ';
  function encode(value){
    if(value===null||value===undefined)return 'nil';
    if(typeof value==='string')return '"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\x00-\x1f\x7f]/g,c=>'\\'+c.charCodeAt(0).toString().padStart(3,'0'))+'"';
    if(compact && typeof value!=='object' && typeof value!=='boolean' && !Number.isFinite(value)){
      throw new TypeError('Expected a finite Lua data literal');
    }
    if(typeof value!=='object')return String(value);
    const entries=Array.isArray(value)?value.map(encode):Object.entries(value).map(([key,item])=>{
      // AssetDependencies scans the literal ["image"] field in the generated module.
      const bare=compact && key!=='image' && !reserved.has(key) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(key);
      return (bare?key:'['+encode(key)+']')+'='+encode(item);
    });
    return '{'+pad+entries.join(',')+pad+'}';
  }
  return encode(value);
}
function generate(root=path.resolve(__dirname,'../..'),check=false){
  require('./import.cjs').validateAdmission(root);
  const entries=require('../identity.cjs').registry(root);
  const address=(kind)=>'<noinclude>由 Registry 派生；参数 1 为稳定登记 ID。</noinclude><includeonly>{{#switch:{{{1|}}}'+entries.filter(e=>e.kind===kind||(kind==='pages'&&e.kind==='redirects')).map(e=>'|'+e.id+'='+(kind==='assets'?e.title.split(':').slice(1).join(':'):e.title)).join('')+'|#default=}}</includeonly>';
  const registered = new Map(entries.map(entry => [entry.id, entry.source]));
  const projections = {
    'asset-address':address('assets'),
    'page-address':address('pages'),
    'equipment-editor-data-values':'return {json='+lua(JSON.stringify(data(root)))+'}\n',
    'equipment-effect-mappings':'return '+lua(Object.fromEntries(references(root).map(r=>[r.id,r.modes])))+'\n',
    'equipment-mapping-data':'return '+lua(require('./projection.cjs').reader(require('./database.cjs').load(root),{workspace:root}),{compact:true})+'\n'
  };
  const outputs = Object.fromEntries(Object.entries(projections).map(([id, text]) => {
    if (!registered.has(id)) throw new Error('Missing registered equipment projection: '+id);
    return [registered.get(id), text];
  }));
  const registry=JSON.parse(fs.readFileSync(path.join(root,'publishing/registry.json'),'utf8')),generation=require('../generation.cjs');
  generation.apply(generation.plan(root,outputs,registry,'tools/equipment/catalog.cjs@v1'),check);
}
module.exports={data,lua,generate,references};if(require.main===module)generate(undefined,process.argv[2]==='check');
