import {el,block,grid,field,select,input,button,jsonField,table,fmt} from './dom.mjs';
import {MAX_EXPERTISE, modifierMinimum, percent, rollLimits} from '../numeric.mjs';
import {slotNames,slots,weaponSlots,grantOptions} from '../catalog.mjs';
import {resolveFighter,defaultGear,defaultWeapon,gearRollSlots,weaponExpertise,weaponRollSlots,gearModOptions,fittingMods} from '../loadout.mjs';
import {describeTalent,weaponSupport} from '../mechanisms.mjs';
import {makePreset} from '../presets.mjs';

export const modeNames={auto:'自动触发',off:'禁用',always:'始终生效',full:'始终满层',fixed:'固定层数',initial:'自定义初始层数',
  coverage:'自定义覆盖率',start:'手动启动',manual:'手动区间'};
function choices(rows,empty='无') {return [['',empty],...rows];}
export function renderBuild(parent,ctx) {
  const {catalog:c,b,change,refresh,fail}=ctx, db=c.combat;parent.replaceChildren();
  const update=fn=>{fn();change();refresh();};
  const g=grid();parent.append(g);
  input(g,'方案名称',b.id,v=>update(()=>b.id=v),{text:true});
  select(g,'输入模式',[['panel','快速面板'],['model','武器＋手填汇总'],['loadout','完整配装']],b.kind,kind=>{
    const preset=makePreset(c,{panel:'grid',model:'ordinary',loadout:'loadout'}[kind]).builds[0];
    const id=b.id;Object.keys(b).forEach(k=>delete b[k]);Object.assign(b,preset,{id});change();refresh();
  });
  const modified=(obj,key,val)=>{obj[key]=val;change();source();};
  input(g,'武器操作准备（秒）',(b.startupUs??0)/1e6,v=>modified(b,'startupUs',Math.round(v*1e6)),{min:0});
  const allWeapons=c.weapons.map(w=>[w.uid,w.name+(ctx.weaponStatus.get(w.uid).reasons.length?' · 受限':'')]);
  if(b.kind==='panel') {
    const p=b.panel,box=block('武器面板',true),fields=grid();box.append(fields);parent.append(box);
    for(const [key,name,scale] of [['volley','近端齐射伤害',1],['farVolley','远端齐射伤害',1],['rpm','射速（RPM）',1],['magazine','弹匣容量',1],
      ['reloadMs','装填（秒）',.001],['emptyReloadMs','空匣装填（秒）',.001],['autoDelayMs','自动装填延迟（秒）',.001],['pellets','每发弹丸数',1],
      ['criticalChance','暴击率（%）',100],['criticalDamage','额外暴伤（%）',100],['headshotDamage','额外头伤（%）',100]]) {
      const range=['magazine','pellets'].includes(key)?{min:1,step:1}:key==='rpm'?{min:1,max:60000000}:
        key==='criticalChance'?{min:0,max:100}:key==='headshotDamage'?{min:-100}:{min:0};
      const start=p[key]??(key==='emptyReloadMs'?p.reloadMs:key==='pellets'?1:0);
      input(fields,name,scale===100?percent(start):start*scale,v=>modified(p,key,scale===100?percent(v,-2):v/scale),range);
    }
    select(fields,'开火方式',[['FullAutoFireEvent','全自动'],['SemiAutoFireEvent','半自动']],p.mode??'FullAutoFireEvent',v=>modified(p,'mode',v));
    const existing=block('面板已计入的加成');box.append(existing);
    existing.append(el('small','有动态加成时按既有乘区折算增量。空值按 0% 计算。'));
    for(const [key,label] of Object.entries({weapon:'武器伤害',gear:'总武器伤害',reload:'装填速度',rpm:'射速',range:'有效射程'})){
      input(existing,label+'既有加成（%）',percent(b.panelGroups?.[key]??0),v=>{
        b.panelGroups??={};modified(b.panelGroups,key,percent(v??0,-2));
      },{min:-99.9999,optional:true});
    }
    for(const [key,name] of [['optimal','最佳距离'],['long','远端距离'],['limit','最大距离']])input(fields,name+'（米）',p.range?.[key],v=>{
      p.range??={optimal:0,long:0,limit:0};modified(p.range,key,v);
    },{min:0});
  } else if (b.kind==='model') {
    select(g,'武器型号',allWeapons,b.uid,uid=>update(()=>{b.uid=uid;delete b.talent;}));
    input(g,'技能分阶（条件武器）',b.skillTier,v=>modified(b,'skillTier',v),{min:0,max:6,step:1});
    talentSlot(parent,c,b,c.weapons.find(w=>w.uid===b.uid),change,refresh);
  } else {
    select(g,'起始武器',weaponSlots.filter(s=>b.weapons[s]).map(k=>[k,slotNames[k]]),b.active??'primary',v=>update(()=>b.active=v));
    for (const slot of weaponSlots) {
      const entry=b.weapons[slot],w=c.weapons.find(w=>w.uid===entry?.uid),box=block(slotNames[slot]+' · '+(w?.name??'空'),slot==='primary');
      parent.append(box);
      const opts=c.weapons.filter(w=>(w.category==='Pistol')===(slot==='sidearm')).map(w=>[w.uid,w.name+(ctx.weaponStatus.get(w.uid).reasons.length?' · 受限':'')]);
      select(box,'型号',choices(opts,'空槽'),w?.uid,uid=>update(()=>{
        if(!uid)delete b.weapons[slot];else b.weapons[slot]=defaultWeapon(c,c.weapons.find(w=>w.uid===uid));
      }));
      if(!w)continue;
      const f=grid();box.append(f);field(f,'品质',el('span',w.quality,'readonly'));
      const max=weaponExpertise(c,w.uid)?MAX_EXPERTISE:0;
      input(f,'精通等级',entry.expertise??0,v=>modified(entry,'expertise',v),{min:0,max,step:1,fixed:!max});
      weaponRollSlots(c,w).forEach((options,i)=>{
        const value=entry.rolls[i];if(!options.length||!value){f.append(el('span','该槽缺少已核实的生成范围','error'));return;}
        const row=options.find(v=>v.id===value.id);
        select(f,'武器词条 '+(i+1),options.map(v=>[v.id,v.name]),value.id,id=>update(()=>{
          const r=options.find(v=>v.id===id);entry.rolls[i]={id,value:r.granted??r.maximum};
        }));
        input(f,(row?.name??'数值')+'（'+(row?.unit||'点')+'）',value.value,v=>modified(value,'value',v),rollLimits(row,ctx.protoDb));
      });
      for(const s of db.weapons[w.uid].sockets){
        if(s.fixed){field(f,s.name??s.slot,el('span',s.mods.map(m=>m.name).join('、')+' · 固定','readonly'));continue;}
        select(f,s.name??s.slot,choices(fittingMods(c,s).map(m=>[m.uid,m.name])),entry.mods?.[s.slot],id=>update(()=>{
          entry.mods??={};if(id)entry.mods[s.slot]=id;else delete entry.mods[s.slot];
        }));
      }
      talentSlot(box,c,entry,w,change,refresh);
    }
    for(const slot of slots) {
      const piece=b.gear[slot],item=db.items[piece?.uid],box=block(slotNames[slot]+' · '+(item?.name??'空'));parent.append(box);
      select(box,'装备',choices(Object.entries(db.items).filter(([,v])=>v.slot===slot).map(([u,v])=>[u,v.name+' · '+(db.sets[v.wikiId]?.name??'奇特')]),'空槽'),piece?.uid,uid=>update(()=>{
        if(uid)b.gear[slot]=defaultGear(c,uid);else delete b.gear[slot];
      }));
      if(!item)continue;
      const f=grid();box.append(f);
      gearRollSlots(c,item).forEach((options,i)=>{
        const v=piece.rolls[i];if(!v)return;
        select(f,'属性槽 '+(i+1),options.map(k=>[k,db.rollRules[k]?.name??k]),v.rule,k=>update(()=>piece.rolls[i]={rule:k,value:db.rollRules[k].granted??db.rollRules[k].maximum}));
        const r=db.rollRules[v.rule];
        input(f,(r?.name??v.rule)+' · 数值',v.value,n=>modified(v,'value',n),rollLimits(r,ctx.protoDb));
      });
      const opts=gearModOptions(c);
      for(let i=0;i<item.mods;i++){
        const mod=piece.mods?.[i],r=opts.find(o=>o.id===mod?.id);
        select(f,'防具插件 '+(i+1),choices(opts.map(o=>[o.id,o.name])),mod?.id,id=>update(()=>{
          piece.mods??=[];if(!id)piece.mods.splice(i,1);else piece.mods[i]={id,value:opts.find(o=>o.id===id).maximum};
        }));
        if(r)input(f,r.name+'（'+(r.unit||'点')+'）',mod.value,n=>modified(mod,'value',n),rollLimits(r,ctx.protoDb));
      }
      talentSlot(box,c,piece,{...item,uid:piece.uid},change,refresh);
    }
    const extra=block('手表与专精');parent.append(extra);const f=grid();extra.append(f);
    for(const [uid,def] of ctx.talentStatus)if(db.talents[uid].grants.includes('watch_path') && def.adapter==='passive'){
      input(f,'手表 · '+def.name,b.watch?.[uid]??0,v=>{b.watch??={};modified(b.watch,uid,v);},{min:0,max:50,step:1});
    }
    const specs=Object.entries(db.grants).filter(([,v])=>v.specialization);
    const shortSpec=ids=>ids.map(u=>db.talents[u].source).join(' ').match(/specialization_bonus_(demolitionist|survivalist|gunner|technician|sharpshooter|flamethrower)_signature/i)?.[1]??'专精';
    select(f,'专精',choices(specs.map(([u,v])=>[u,({demolitionist:'爆破专家',survivalist:'生存专家',gunner:'机枪手',technician:'技师',sharpshooter:'精准射手',flamethrower:'烈焰之墙'})[shortSpec(v.specialization).toLowerCase()]??u])),b.specialization?.uid,u=>update(()=>{
      if(u)b.specialization={uid:u,talents:[]};else delete b.specialization;
    }));
    if(b.specialization){const available=db.grants[b.specialization.uid].specialization;const list=el('select');list.multiple=true;
      for(const u of available){const o=new Option(db.talents[u].name+(ctx.talentStatus.get(u).adapter?'':' · 受限'),u);o.selected=b.specialization.talents.includes(u);list.add(o);}
      list.onchange=()=>modified(b.specialization,'talents',[...list.selectedOptions].map(o=>o.value));field(extra,'专精节点（可多选，每分支一阶）',list);}
  }
  {
    const box=block('汇总属性与条件修正');parent.append(box);const f=grid();box.append(f);
    for(const [key,name] of Object.entries({weaponDamage:'武器伤害',criticalChance:'暴击率',criticalDamage:'暴伤',headFlat:'头伤',rpmBonus:'射速',
      reloadSpeed:'装填速度',healthDamage:'生命伤害',armorDamage:'普通装甲伤害',outOfCoverDamage:'掩体外伤害'})) {
      const isTarget=['healthDamage','armorDamage','outOfCoverDamage'].includes(key);
      if(b.kind==='panel' && !isTarget) continue;
      const source='手填 · '+name,old=b.modifiers?.find(m=>m.source===source && m.stat===key);
      const min=modifierMinimum(key);
      input(f,name+'增量（%）',percent(old?.value??0),v=>{
        b.modifiers=(b.modifiers??[]).filter(m=>m!==old && !(m.source===source && m.stat===key));
        if(v)b.modifiers.push({stat:key,value:percent(v,-2),source,scope:['healthDamage','armorDamage','outOfCoverDamage'].includes(key)?'target':'weapon',op:'add'});change();sourceView();
      },{min:min==null?undefined:percent(min)});
    }
  }
  const states=block('天赋与动态状态',true);parent.append(states);
  let eligible=[...ctx.talentStatus.values()].filter(t=>t.adapter && t.adapter!=='passive');
  if (b.kind==='loadout') {
    try {const equipped=new Set(weaponSlots.filter(s=>b.weapons[s]).flatMap(s=>resolveFighter(c,b,s).controls.map(x=>x.def.uid)));
      eligible=eligible.filter(t=>equipped.has(t.uid));}catch {eligible=[];}
  }
  const picker=select(states,b.kind==='loadout'?'已授予天赋的策略':'添加天赋策略',choices(eligible.map(t=>[t.uid,t.name]),'选择天赋'),'',uid=>{
    if(!uid)return;update(()=>{b.talents??=[];if(!b.talents.some(v=>v.uid===uid))b.talents.push({uid,mode:'auto'});});
  });
  for(const v of b.talents??[]) {
    const def=ctx.talentStatus.get(v.uid);if(!def)continue;
    const line=el('div',null,'box'),f=grid();states.append(line);line.append(el('b',def.name),f);
    select(f,'控制方式',def.controls.map(k=>[k,modeNames[k]]),v.mode,m=>update(()=>{
      for(const k of Object.keys(v))if(k!=='uid')delete v[k];v.mode=m;
      if(['fixed','initial'].includes(m))v.stacks=1;
      if(m==='coverage')Object.assign(v,{fraction:.5,denominator:'combat-time',distribution:'front'});
      if(m==='start')v.timeUs=1e6;if(m==='manual')v.intervals=[[0,1e6]];
    }));
    if('stacks' in v)input(f,'层数',v.stacks,x=>modified(v,'stacks',x),{min:0,step:1});
    if(v.mode==='coverage'){
      input(f,'占全程时间（%）',percent(v.fraction),x=>modified(v,'fraction',percent(x,-2)),{min:0,max:100});
      select(f,'时段分布',[['front','前段'],['back','后段'],['periodic','均匀周期']],v.distribution,x=>update(()=>v.distribution=x));
      if(v.distribution==='periodic')input(f,'周期（秒）',(v.periodUs??1e6)/1e6,x=>modified(v,'periodUs',Math.round(x*1e6)),{min:.001});
    }
    if(v.mode==='start')input(f,'开始（秒）',v.timeUs/1e6,x=>modified(v,'timeUs',Math.round(x*1e6)),{min:0,step:.000001});
    if(v.mode==='manual')jsonField(line,'生效区间（秒）',v.intervals.map(pair=>pair.map(t=>t/1e6)),arr=>update(()=>v.intervals=arr.map(p=>p.map(t=>Math.round(t*1e6)))),fail);
    button(line,'移除策略',()=>update(()=>b.talents=b.talents.filter(x=>x!==v)));
    line.append(el('small',def.reason));
  }
  const summary=block('面板、来源与合法性',true);parent.append(summary);
  function sourceView() {
    while(summary.children.length>1)summary.lastChild.remove();
    try{
      const w=resolveFighter(c,b);summary.append(el('div','面板齐射 '+fmt(w.panel.volley)+'　射速 '+fmt(w.panel.rpm)+'　弹匣 '+w.panel.magazine));
      if(w.unlocked.length)summary.append(el('small',w.unlocked.map(v=>v.name+'（'+v.pieces+'＋'+v.virtual+' 件）').join('、')));
      table(summary,['属性来源','属性','输入值'],w.contributions.map(v=>[v.source,v.name??v.stat,fmt(v.value)]));
    } catch(e){summary.append(el('p',e.message,'error'));}
  }
  function source(){sourceView();}
  sourceView();jsonField(parent,'完整配装配置',b,value=>{ctx.replaceBuild(value);},fail);
}
function talentSlot(parent,c,entry,item,change,refresh) {
  if(!item)return;
  const {fixed,choice}=grantOptions(c,item.uid,item.quality);
  if(fixed.length)parent.append(el('small','固定天赋 · '+fixed.map(u=>c.combat.talents[u].name).join('、')));
  else if(choice.length)select(parent,'物品天赋',choices(choice.map(u=>[u,c.combat.talents[u].name])),entry.talent,u=>{if(u)entry.talent=u;else delete entry.talent;change();refresh();});
}
