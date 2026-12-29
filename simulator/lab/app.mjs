import {readCombatCatalog} from '../catalog.mjs';
import {integer,number} from '../contracts.mjs';
import {MAX_DISTANCE_M,MAX_RELOAD_ENEMIES,inputValue} from '../numeric.mjs';
import {checkEditorRolls} from '../loadout.mjs';
import {readPrototypeCatalog} from '../prototypes.mjs';
import {readConfiguration} from '../configuration.mjs';
import {describeTalent,weaponSupport} from '../mechanisms.mjs';
import {exportEvents,readEventExport} from '../events.mjs';
import {makePreset,validationPresets} from '../presets.mjs';
import {scanNames} from '../analysis.mjs';
import {renderBuild} from './build-form.mjs';
import {renderScene} from './scene-form.mjs';
import {showResults} from './results.mjs';
import {el,input,select,button,block,table,download,grid,fmt} from './dom.mjs';

const $=id=>document.getElementById(id);
let protoDb;
let catalog,scope,baseBytes,combatBytes,config,active=0,worker,requestId=0,lastResult,lastScan,metric;
let buildStatuses,talentStatuses,liveJob=null;
const status=(s,error=false)=>{$('status').textContent=s;$('status').dataset.error=String(error);};
const fail=e=>status(e.message??String(e),true);
const guarded=fn=>async()=>{try{await fn();}catch(e){fail(e);}};
function dispose() {if(worker)worker.terminate();worker=null;if(liveJob){liveJob.reject(new Error('计算已取消'));liveJob=null;}}
function call(action,body) {
  const id=++requestId;
  return new Promise((resolve,reject)=>{
    liveJob={id,resolve,reject};worker.postMessage({id,action,...body});
  });
}
async function readyWorker() {
  if(worker)return;
  worker=new Worker('../worker.mjs',{type:'module'});
  worker.onmessage=({data})=>{if(data.id!==liveJob?.id)return;const job=liveJob;liveJob=null;
    if(data.ok)job.resolve(data.result??data.revision);else job.reject(new Error(data.error));};
  worker.onerror=e=>{if(liveJob)liveJob.reject(new Error(e.message));liveJob=null;dispose();};
  await call('load',{base:baseBytes,combat:combatBytes});
}
function busy(v){$('cancel').disabled=!v;$('run').disabled=v;$('loadrun').disabled=v;const s=$('doScan');if(s)s.disabled=v;}
function changed() {
  if(liveJob){dispose();busy(false);}
  lastResult=null;lastScan=null;metric=undefined;$('resultView').textContent='配置已更改，运行后查看结果。';
  $('scanView').replaceChildren();status('配置已更改');storage();
}
function scanLimits(param) {
  if(param==='distanceM')return {min:0,max:MAX_DISTANCE_M};
  if(['hitChance','headGivenHit','mixShare','coverage'].includes(param))return {min:0,max:1};
  if(param==='initialStacks'||param?.endsWith('Us'))return {min:['durationUs','killIntervalUs'].includes(param)?1:0,step:1};
  return {};
}
function editable(input) {
  const data=readConfiguration(catalog,input),{scenario:s,scan}=data;
  number(s.distanceM,'交战距离',0,MAX_DISTANCE_M);
  for(const a of s.actions??[])if(a.type==='distance')number(a.value,'交战距离',0,MAX_DISTANCE_M);
  if(s.conditions?.nearbyEnemies!==undefined)integer(s.conditions.nearbyEnemies,'装填时附近敌人数',0,MAX_RELOAD_ENEMIES);
  if(scan?.param){
    const {min,max,step}=scanLimits(scan.param),validate=step?integer:number;
    const lo=validate(scan.min??0,'扫描最小值',min,max);
    validate(scan.max??lo,'扫描最大值',lo,max);
    validate(scan.step??1,'扫描步长',step??Number.EPSILON);
    integer(scan.samples??1,'种子样本数',1,128);
  }
  for(const build of data.builds)if(build.kind==='loadout')checkEditorRolls({...catalog,prototypes:protoDb},build);
  return data;
}
function render() {
  const b=config.builds[active];$('builds').replaceChildren(...config.builds.map((x,i)=>new Option(x.id,i)));$('builds').value=active;
  const ctx={catalog,protoDb,b,scene:config.scenario,change:changed,refresh:render,fail,weaponStatus:buildStatuses,talentStatus:talentStatuses,
    replaceBuild:v=>{const next=structuredClone(config);next.builds[active]=v;config=editable(next);changed();render();},
    replaceScene:v=>{config=editable({...config,scenario:v});changed();render();}};
  renderBuild($('buildForm'),ctx);renderScene($('sceneForm'),ctx);scanForm();storage();
  $('remove').disabled=config.builds.length<2;
}
function load(id) {
  const next=makePreset(catalog,id);
  changed();config=next;active=0;metric=undefined;$('preset').value=id;$('purpose').textContent=validationPresets.find(p=>p[0]===id)[2];
  render();status('已加载 · '+validationPresets.find(p=>p[0]===id)[1]);
}
async function run(runScan=false) {
  if(liveJob)throw new Error('已有计算任务');
  const data=editable(config);
  busy(true);status(runScan?'正在 Worker 中批量采样…':'正在 Worker 中运行模拟…');
  try {
    await readyWorker();
    if(runScan){
      lastScan=await call('scan',{builds:data.builds,scenario:data.scenario,options:data.scan??{samples:8}});
      const holder=$('scanView');holder.replaceChildren(el('p',lastScan.randomPolicy));
      table(holder,['输入值','配装','样本数','平均 DPS','P05','中位','P95','配对均差'],lastScan.rows.flatMap(row=>row.builds.map((b,i)=>[row.value??'固定',b.id,b.n,fmt(b.mean),fmt(b.p05),fmt(b.median),fmt(b.p95),i===0?fmt(row.pairedDifference?.mean):'—'])));
      status('采样完成 · '+lastScan.rows.length+' 个输入点');
    } else {
      lastResult=await call('simulate',{builds:data.builds,scenario:data.scenario,metric});
      showResults($('resultView'),lastResult,v=>{metric=v;guarded(()=>run())();});
      status('模拟完成 · '+lastResult.runs.length+' 套配装');
    }
  } finally {busy(false);storage();}
}
function scanForm() {
  const box=$('scanForm');box.replaceChildren();
  const o=config.scan??{param:'hitChance',min:.5,max:1,step:.1,samples:8};
  const g=grid();box.append(g);
  const update=(k,v)=>{config.scan??={...o};config.scan[k]=v;lastScan=null;$('scanView').replaceChildren();};
  select(g,'扫描参数',[['','只重复随机种子'],...Object.entries(scanNames)],o.param??'',v=>{
    const limits=scanLimits(v);
    update('param',v||null);
    update('min',inputValue(o.min??0,limits));update('max',inputValue(o.max??o.min??0,limits));
    if(limits.step)update('step',Math.max(1,Math.round(o.step??1)));
    scanForm();
  });
  if(o.param){
    const limits=scanLimits(o.param);
    for(const [k,label] of [['min','最小值'],['max','最大值']])input(g,label,o[k]??o.min??0,v=>{
      update(k,v);
      if(config.scan.min>config.scan.max){update(k==='min'?'max':'min',v);scanForm();}
    },limits);
    input(g,'步长',o.step??1,v=>update('step',v),{min:limits.step??Number.EPSILON,step:limits.step});
  }
  input(g,'样本数',o.samples??8,v=>update('samples',v),{min:1,max:128,step:1});
  if(['coverage','initialStacks'].includes(o.param)){
    const ts=config.builds[active].talents??[];select(g,'天赋策略',ts.map(t=>[t.uid,talentStatuses.get(t.uid)?.name]),o.uid??'',v=>update('uid',v));
  }
  box.append(el('small','命中与暴击类比率使用 0–1。型号和配装的暴击扫描值为额外增量。'));
  const b=button(box,'运行参数分析',guarded(()=>{config.scan??={...o};return run(true);}));b.id='doScan';
}
const key='td2-functional-lab-v2';
function saved(){return JSON.parse(localStorage.getItem(key)??'{"builds":{},"scenes":{}}');}
function storage() {
  if(!config)return;
  const box=$('storageForm');box.replaceChildren();const row=el('div',null,'row');box.append(row);
  let items;
  try{items=saved();}catch(e){fail(e);items={builds:{},scenes:{}};}
  const b=config.builds[active];
  const save=(type,name,value)=>{const db=saved();db[type][name]={revision:catalog.combat.revision,value:structuredClone(value)};localStorage.setItem(key,JSON.stringify(db));storage();status('已保存 · '+name);};
  button(row,'保存当前配装',guarded(()=>save('builds',b.id,b)));
  const sceneName=input(row,'场景存档名',config.scenario.id,()=>{},{text:true});
  button(row,'保存场景',guarded(()=>save('scenes',sceneName.value||'场景',config.scenario)));
  for(const [type,label] of [['builds','配装'],['scenes','场景']]) {
    select(row,'载入已存'+label,[['','选择存档'],...Object.keys(items[type]).map(s=>[s,s])],'',k=>{
      if(!k)return;try{const record=items[type][k];if(record.revision!==catalog.combat.revision)throw new Error('该存档数据版本不同');
        const next=structuredClone(config);
        if(type==='builds')next.builds[active]=record.value;else next.scenario=record.value;
        config=editable(next);changed();render();status('已载入 · '+k);
      }catch(e){fail(e);}
    });
  }
  const exp=el('div',null,'row');box.append(exp);
  button(exp,'导出配置 JSON',guarded(()=>download('td2-config.json',editable(config))));
  button(exp,'导出计算结果',()=>download('td2-results.json',{simulation:lastResult,scan:lastScan})).disabled=!lastResult&&!lastScan;
  button(exp,'导出威胁度事件',guarded(()=>{
    const bundle=exportEvents(lastResult.runs[active]);readEventExport(bundle);download('td2-threat-events.json',bundle);
  })).disabled=lastResult?.runs[active]?.kind!=='combat-trace';
  button(exp,'恢复默认配置',()=>load('ordinary'));
  const file=el('input');file.type='file';file.accept='.json,application/json';file.id='importFile';
  const label=el('label','导入配装与场景 JSON','file');label.append(file);box.append(label);
  file.onchange=guarded(async()=>{
    if(!file.files[0])return;
    const next=editable(await file.files[0].text());
    config=next;active=0;changed();render();$('purpose').textContent='已导入的本地配置';status('配置导入成功');
  });
}
const names={complete:'完整支持',conditional:'限定条件',approximate:'近似',manual:'手动条件',partial:'部分支持',missing:'关键证据或绑定缺口',unimplemented:'已有原件，尚未适配',outside:'范围外',deferred:'延期'};
function coverage(){
  const area=$('coverage');area.replaceChildren();
  const d=block('93 项功能与 6 项产品能力');area.append(d);
  table(d,['功能','完成状态','可验证范围 / 限制','预设'],[...scope.features,...scope.productCapabilities].map(v=>{
    const preset=validationPresets.find(p=>p[0]===v.support?.preset);
    const entry=preset?el('button',preset[1]):'—';
    if(preset)entry.onclick=guarded(async()=>{load(preset[0]);await run();if(config.preset==='scan')await run(true);$('results').scrollIntoView();});
    return [v.id+' '+v.name,names[v.support?.status]??'待核对',v.current,entry];
  }));
  const b=block('武器、天赋与 NPC 的逐项支持状态');area.append(b);
  const npcGroups={ordinary:'普通敌对候选','special-routing':'特殊承伤候选','alias-or-template':'别名或模板','missing-progression':'成长证据不足',
    'unconfirmed-hostility':'敌对关系未确认','special-mode':'特殊模式',deployable:'召唤物',noncombat:'非战斗对象'};
  const featureNames=new Map(scope.features.map(f=>[f.id,f.name]));
  const db=catalog.combat, rows=[
    ...catalog.weapons.map(w=>{const v=buildStatuses.get(w.uid);return ['武器',w.name,w.uid,names[v.status],v.reasons.join('、')||
      v.fixed.map(u=>talentStatuses.get(u).name+' · '+talentStatuses.get(u).reason).join('；')||'指定型号、品质与默认 PvE 分支',w.source];}),
    ...[...talentStatuses].map(([u,t])=>['天赋',t.name,u,names[t.status],t.reason,[t.source,...t.rules.map(([p,n])=>p+'#'+n),...t.graphs].join(' · ')]),
    ...Object.entries(db.npcs).map(([u,n])=>['NPC',n.name+' · '+n.native,u,npcGroups[n.group],
      ['ordinary','special-routing'].includes(n.group) && Object.keys(db.profiles[n.profile]?.cases??{}).length?'可选择成长条件。生命池路由仅提供候选击杀时间。':'该原型未开放计算',n.source])];
  const f=grid();b.append(f);let type='武器',needle='',page=0;
  const holder=el('div');select(f,'对象类别',['武器','天赋','NPC'],type,v=>{type=v;page=0;draw();});
  function searchRows(value){
    if(value===needle)return;
    needle=value;page=0;draw();
  }
  const search=input(f,'查询名称或 UID','',searchRows,{text:true});
  search.oninput=()=>searchRows(search.value);b.append(holder);
  function draw(){holder.replaceChildren();const list=rows.filter(r=>r[0]===type && r.join(' ').toLowerCase().includes(needle.toLowerCase()));
    holder.append(el('small',list.length+' 个对象，每页 40 条'));
    table(holder,['名称','状态','条件或原因','原生记录'],list.slice(page*40,page*40+40).map(r=>{
      const details=block('查看依据');
      details.append(el('small',r[2]+' · '+r[5]));
      if(r[0]==='天赋'){
        const talent=talentStatuses.get(r[2]);
        if(talent.tooltip)details.append(el('p',talent.tooltip.replace(/<[^>]+>/g,'')));
        if(talent.params.length)details.append(el('small','原生参数　'+talent.params.map((v,i)=>'{'+i+'} = '+v).join('，')));
        const related=talent.features.map(k=>featureNames.get(k)).filter(Boolean);
        if(related.length)details.append(el('p','涉及功能　'+related.join('、')));
      }
      return [r[1],r[3],r[4],details];
    }));
    if(page>0)button(holder,'上一页',()=>{page--;draw();});if((page+1)*40<list.length)button(holder,'下一页',()=>{page++;draw();});
  }draw();
}
async function init(){
  $('run').disabled=true;$('loadrun').disabled=true;
  async function file(name){const res=await fetch('../data/'+name);if(!res.ok)throw new Error('无法读取 '+name);return res;}
  [baseBytes,combatBytes,scope]=await Promise.all([file('projection.json').then(r=>r.arrayBuffer()),file('combat.json').then(r=>r.arrayBuffer()),file('scope.json').then(r=>r.json())]);
  catalog=await readCombatCatalog(baseBytes,combatBytes);
  protoDb=await readPrototypeCatalog(catalog,await (await file('prototypes.json')).arrayBuffer());
  buildStatuses=new Map(catalog.weapons.map(w=>[w.uid,weaponSupport(catalog,w)]));
  talentStatuses=new Map(Object.keys(catalog.combat.talents).map(u=>[u,describeTalent(catalog,u)]));
  $('version').textContent='Steam '+catalog.build+' · 生成 '+catalog.generation.code+' / '+catalog.generation.data+' · 修订 '+catalog.combat.revision.slice(0,12);
  $('preset').replaceChildren(...validationPresets.map(([id,n])=>new Option(n,id)));
  $('load').onclick=guarded(()=>load($('preset').value));$('loadrun').onclick=guarded(async()=>{load($('preset').value);await run();if(config.preset==='scan')await run(true);});
  $('run').onclick=guarded(()=>run());$('cancel').onclick=()=>{dispose();busy(false);status('计算已取消');};
  $('builds').onchange=()=>{active=Number($('builds').value);render();};
  $('copy').onclick=guarded(()=>{if(config.builds.length>=8)throw new Error('最多比较 8 套配装');const b=structuredClone(config.builds[active]);let id=b.id+' 副本';
    while(config.builds.some(v=>v.id===id))id+=' 2';b.id=id;config.builds.push(b);active=config.builds.length-1;changed();render();});
  $('remove').onclick=()=>{if(config.builds.length>1){config.builds.splice(active,1);active=0;changed();render();}};
  coverage();load('ordinary');busy(false);
}
init().catch(fail);
