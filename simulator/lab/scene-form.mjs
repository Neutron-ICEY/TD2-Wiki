import {el,grid,block,input,select,button,jsonField,table} from './dom.mjs';
import {npcProjection} from '../encounter.mjs';
import {MAX_DISTANCE_M, MAX_RELOAD_ENEMIES, percent} from '../numeric.mjs';
export function renderScene(parent,ctx) {
  const {scene:s,catalog:c,change,refresh,fail}=ctx,db=c.combat;
  const set=(obj,k,v)=>{obj[k]=v;change();};const redraw=fn=>{fn();change();refresh();};
  parent.replaceChildren();const f=grid();parent.append(f);
  const us=(root,label,obj,key,defaultValue=0)=>input(root,label+'（秒）',(obj[key]??defaultValue)/1e6,
    v=>set(obj,key,Math.round(v*1e6)),{min:['durationUs','windowUs'].includes(key)?1e-6:0,max:key==='durationUs'?600:undefined,step:1e-6});
  us(f,'时长',s,'durationUs');us(f,'场景首发等待',s,'firstShotUs');
  input(f,'命中率（%）',percent(s.hitChance),v=>set(s,'hitChance',percent(v,-2)),{min:0,max:100});
  input(f,'命中后的爆头率（%）',percent(s.headGivenHit),v=>set(s,'headGivenHit',percent(v,-2)),{min:0,max:100});
  input(f,'距离（米）',s.distanceM,v=>set(s,'distanceM',v),{min:0,max:MAX_DISTANCE_M});
  input(f,'种子',s.seed,v=>set(s,'seed',v),{min:0,max:0xffffffff,step:1});
  input(f,'初始弹量（留空为满匣）',s.initialAmmo,v=>{if(v==null)delete s.initialAmmo;else s.initialAmmo=v;change();},{min:0,step:1,optional:true});
  input(f,'备弹（留空为无限）',s.reserve==='unbounded'?null:s.reserve,v=>set(s,'reserve',v??'unbounded'),{min:0,step:1,optional:true});
  select(f,'空匣自动装填',[['yes','开启'],['no','关闭']],s.autoReload===false?'no':'yes',v=>set(s,'autoReload',v==='yes'));
  us(f,'换靶耗时',s,'switchUs');us(f,'滑动窗口',s,'windowUs',1e6);
  const targetBox=block('目标与波次',true);parent.append(targetBox);
  const target=s.target;
  const kind=target.kind??(target.pool?target.pool:'custom');
  const members=()=>({kind:'entities',members:[{id:'目标 1',health:800000,armor:0,part:0,spawnUs:0,wave:1,xM:0}]});
  const npcRows=()=>Object.entries(db.npcs).filter(([,v])=>['ordinary','special-routing'].includes(v.group)&&Object.keys(db.profiles[v.profile]?.cases??{}).length);
  function npcForm(root,target) {
    select(root,'原型',npcRows().map(([u,v])=>[u,v.name+' · '+v.native+' · '+v.role]),target.uid,v=>redraw(()=>target.uid=v));
    for(const [key,label,options] of [['level','等级',[30,40]],['difficulty','难度输入',[1,2,3,4,5]],['party','人数',[1,2,3,4]]])
      select(root,label,options.map(x=>[String(x),String(x)]),String(target[key]),v=>redraw(()=>target[key]=Number(v)));
    try {const p=npcProjection(c,target);root.append(el('small','条件生命 '+Math.round(p.health).toLocaleString()+'　原生护甲 '+Math.round(p.nativeArmor).toLocaleString()+'。'+p.limitation));}
    catch(e){root.append(el('p',e.message,'error'));}
  }
  select(targetBox,'目标类型',[['health','生命靶'],['ordinaryArmor','普通装甲靶'],['entities','自定义 / 多实体 / 部件'],['npc','真实 NPC'],['mixture','按命中次数加权']],kind,v=>redraw(()=>{
    if(v==='entities')s.target=members();
    else if(v==='npc')s.target={kind:'npc',id:'NPC',uid:Object.keys(db.npcs).find(u=>db.npcs[u].native==='cle_assault'),route:'health-only',level:40,difficulty:4,party:1};
    else if(v==='mixture')s.target={kind:'mixture',denominator:'successful-hits',members:['health','ordinaryArmor'].map(pool=>({weight:1,target:{id:pool,pool,capacity:'unbounded'}}))};
    else s.target={id:'主靶',pool:v,capacity:'unbounded'};
  }));
  if(target.pool){
    const t=grid();targetBox.append(t);
    input(t,'容量（留空为无限）',target.capacity==='unbounded'?null:target.capacity,v=>set(target,'capacity',v??'unbounded'),{min:1,optional:true});
    for(const [k,label] of [['outOfCover','掩体外'],['headEligible','可爆头'],['critEligible','可暴击']])
      select(t,label,[['yes','是'],['no','否']],(target[k]??k!=='outOfCover')?'yes':'no',v=>set(target,k,v==='yes'));
  }
  if(kind==='mixture'){
    for(const m of target.members)input(targetBox,m.target.pool==='health'?'生命命中权重':'装甲命中权重',m.weight,v=>set(m,'weight',v),{min:0});
  }
  if(kind==='npc'){
    const t=grid();targetBox.append(t);
    npcForm(t,target);
  }
  function targetBehavior(root,member){
    select(root,'机械目标',[['no','否'],['yes','是']],member.mechanical?'yes':'no',v=>set(member,'mechanical',v==='yes'));
    select(root,'瞄准玩家',[['yes','是'],['no','否']],member.aimsAtPlayer===false?'no':'yes',v=>set(member,'aimsAtPlayer',v==='yes'));
  }
  if(target.pool || kind==='npc')targetBehavior(targetBox,target);
  if(kind==='entities'){
    for(const [i,m] of target.members.entries()){
      const t=grid();targetBox.append(t);
      input(t,'实体名称',m.id,v=>set(m,'id',v),{text:true});
      if(m.kind==='npc'){npcForm(t,m);input(t,'波次',m.wave??1,v=>set(m,'wave',v),{min:1,step:1});input(t,'位置（米）',m.xM??0,v=>set(m,'xM',v));}
      else for(const [key,label] of [['health','生命'],['armor','普通装甲'],['part','部件耐久'],['xM','位置（米）'],['wave','波次'],['resistance','抗性（0–1）'],['bodyMultiplier','部位倍率']])
        input(t,label,m[key]??(key==='bodyMultiplier'||key==='wave'?1:0),v=>set(m,key,v),key==='wave'?{min:1,step:1}:{min:key==='xM'?undefined:0,max:key==='resistance'?1:undefined});
      us(t,'出现',m,'spawnUs');
      targetBehavior(t,m);
      for(const [k,label] of [['immune','免疫伤害'],['outOfCover','掩体外'],['headEligible','可爆头'],['critEligible','可暴击']])
        select(t,label,[['yes','是'],['no','否']],(m[k]??k.endsWith('Eligible'))?'yes':'no',v=>set(m,k,v==='yes'));
      if(target.members.length>1)button(t,'移除此实体',()=>redraw(()=>target.members.splice(i,1)));
    }
    button(targetBox,'添加实体',()=>redraw(()=>{
      let n=target.members.length+1;while(target.members.some(x=>x.id==='目标 '+n))n++;
      target.members.push({id:'目标 '+n,health:800000,spawnUs:0,xM:0,wave:1});
    }));
    button(targetBox,'添加 NPC 实体',()=>redraw(()=>{
      let n=1;while(target.members.some(x=>x.id==='NPC '+n))n++;
      target.members.push({kind:'npc',id:'NPC '+n,uid:npcRows()[0][0],route:'health-only',level:40,difficulty:4,party:1});
    }));
  }
  jsonField(targetBox,'完整目标配置',s.target,v=>ctx.replaceScene({...s,target:v}),fail);
  const kbox=block('外部击杀与条件');parent.append(kbox);
  s.conditions??={};
  for(const [key,label] of [['allyDistanceM','最近盟友距离（米）'],['skillObjectDistanceM','最近技能物品距离（米）']])
    input(kbox,label,s.conditions[key],v=>{if(v==null)delete s.conditions[key];else s.conditions[key]=v;change();},{min:0,optional:true});
  select(kbox,'有技能处于冷却',[['no','否'],['yes','是']],s.conditions.skillsOnCooldown?'yes':'no',v=>set(s.conditions,'skillsOnCooldown',v==='yes'));
  input(kbox,'装填时附近敌人数（留空按实体位置）',s.conditions.nearbyEnemies,v=>{
    if(v==null)delete s.conditions.nearbyEnemies;else s.conditions.nearbyEnemies=v;change();
  },{min:0,max:MAX_RELOAD_ENEMIES,step:1,optional:true});
  const k=s.kills??{mode:'entity'};
  select(kbox,'驱动天赋的击杀来源',[['entity','实体真实死亡'],['none','禁用击杀触发'],['fixed','指定首次＋固定间隔'],['random','指定首次＋指数随机间隔'],['manual','手动时间线']],k.mode,v=>redraw(()=>{
    s.kills=v==='manual'?{mode:v,times:[{timeUs:1e6,head:false}]}:['fixed','random'].includes(v)?{mode:v,firstUs:1e6,intervalUs:2e6,tags:{}}:{mode:v};
  }));
  if(['fixed','random'].includes(k.mode)){const t=grid();kbox.append(t);us(t,'首次击杀',k,'firstUs');us(t,'后续平均间隔',k,'intervalUs');
    for(const [key,label] of [['head','爆头击杀'],['critical','暴击击杀']])select(t,label,[['no','否'],['yes','是']],k.tags?.[key]?'yes':'no',v=>{k.tags??={};set(k.tags,key,v==='yes');});}
  if(k.mode==='manual')jsonField(kbox,'击杀时间线（微秒）',k.times,v=>redraw(()=>k.times=v),fail);
  const aBox=block('开停火、换枪与外部事件');parent.append(aBox);
  const actions=s.actions??=[];
  for(const [i,a] of actions.entries()){
    const t=grid();aBox.append(t);
    us(t,'时刻',a,'timeUs');t.append(el('span',a.type+(a.id?' · '+a.id:'')));
    if(a.type==='swap')select(t,'武器栏位',['primary','secondary','sidearm'],a.slot,v=>set(a,'slot',v));
    if(['target','mark'].includes(a.type))input(t,'目标 ID',a.id,v=>set(a,'id',v),{text:true});
    const range={distance:{max:MAX_DISTANCE_M},armor:{max:1},bonusArmor:{},ammo:{max:10000,step:1}}[a.type];
    if(range)input(t,'数值',a.value??0,v=>set(a,'value',v),{min:0,...range});
    if(a.type==='motion')select(t,'移动方式',[['stationary','静止'],['move','移动'],['sprint','冲刺']],a.value,v=>set(a,'value',v));
    if(['cover','pulse'].includes(a.type))select(t,'状态',[['on','生效'],['off','解除']],a.value?'on':'off',v=>set(a,'value',v==='on'));
    if(a.type==='status'){
      select(t,'异常状态',['bleed','burn','blind','shock','confuse','ensnare'].map((key,j)=>[key,['出血','燃烧','致盲','电击','混乱','诱捕'][j]]),
        a.key??'bleed',v=>set(a,'key',v));
      select(t,'状态开关',[['on','施加'],['off','解除']],a.value?'on':'off',v=>set(a,'value',v==='on'));
      select(t,'施加者',[['scene','外部'],['player','玩家']],a.source??'scene',v=>set(a,'source',v));
    }
    button(t,'删除操作',()=>redraw(()=>actions.splice(i,1)));
  }
  const actionNames={fire:'开火',stop:'停火',reload:'手动装填',swap:'换枪',target:'换靶',mark:'标记',skill:'技能释放',skillHit:'技能命中',
    damaged:'受到伤害',armor:'自身装甲比例',bonusArmor:'加成装甲比例',shieldHit:'盾牌受击',shieldBreak:'护盾被摧毁',motion:'改变移动方式',suppress:'压制敌人',
    pulse:'目标脉冲',status:'目标异常状态',ammo:'补充弹药',distance:'改变距离',weakpoint:'击破弱点',pickup:'拾取挂饰',cover:'掩体状态',vault:'翻越',coverMove:'掩体间移动',grenadeHit:'手雷命中'};
  const newType=select(aBox,'新操作',Object.entries(actionNames),'stop',()=>{});
  button(aBox,'添加操作',()=>redraw(()=>{const type=newType.value;
    const a={type,timeUs:0};
    if(type==='swap')a.slot='secondary';if(['target','mark'].includes(type))a.id=s.target.members?.[0]?.id??s.target.id;
    if(['ammo','armor','bonusArmor','distance'].includes(type))a.value=1;if(['pulse','cover'].includes(type))a.value=true;
    if(type==='status')Object.assign(a,{key:'bleed',value:true,source:'player'});
    if(type==='motion')a.value='move';actions.push(a);s.actions=actions;
  }));
  jsonField(aBox,'完整操作日程（微秒）',actions,v=>ctx.replaceScene({...s,actions:v}),fail);
  const team=block('队友增益与敌方减益');parent.append(team);
  const supported=[...ctx.talentStatus.values()].filter(t=>t.teamRecipient);
  for(const [i,e] of (s.team??[]).entries()){
    const t=grid();team.append(t);
    const family=ctx.talentStatus.get(e.uid)?.teamAdapter;
    select(t,'队友效果',supported.map(d=>[d.uid,d.name]),e.uid,v=>redraw(()=>{
      e.uid=v;e.recipient=ctx.talentStatus.get(v).teamRecipient;
      for(const key of ['targetId','hitDistanceM','enemyDistanceM','chest','backpack'])delete e[key];
    }));
    const upgrade=(key,label)=>select(t,label,[['no','否'],['yes','是']],e[key]?'yes':'no',v=>set(e,key,v==='yes'));
    if(family==='patriot')upgrade('backpack','含爱国强化');
    if(family==='future'||family==='fieldGeneral')upgrade('chest',family==='future'?'含战术优势':'含闪电战');
    if(family==='sharpshooter'||family==='firewall')
      input(t,'队友距敌人（米，留空为满足条件）',e.enemyDistanceM,v=>{if(v==null)delete e.enemyDistanceM;else e.enemyDistanceM=v;change();},{min:0,optional:true});
    input(t,'施加者',e.source,v=>set(e,'source',v),{text:true});us(t,'生效',e,'startUs');us(t,'到期',e,'endUs');
    input(t,'队友距离（米）',e.distanceM??0,v=>set(e,'distanceM',v),{min:0});
    input(t,'手动范围（米，留空为已在范围内）',e.radiusM,v=>{if(v==null)delete e.radiusM;else e.radiusM=v;change();},{min:0,optional:true});
    if(e.recipient==='target')input(t,'受击目标 ID（空值为全部）',e.targetId??'',v=>set(e,'targetId',v),{text:true});
    if(ctx.talentStatus.get(e.uid)?.adapter==='coyote')input(t,'队友命中距离（米）',e.hitDistanceM??s.distanceM,v=>set(e,'hitDistanceM',v),{min:0});
    button(t,'删除效果',()=>redraw(()=>s.team.splice(i,1)));
  }
  button(team,'添加队友效果',()=>redraw(()=>{s.team??=[];const d=supported.find(t=>t.adapter==='future');s.team.push({uid:d.uid,source:'队友 '+(s.team.length+1),startUs:0,endUs:s.durationUs,recipient:'player'});}));
  const policy=block('时序策略与统计窗口');parent.append(policy);const pg=grid();policy.append(pg);s.policies??={};
  for (const [key,label,entries] of [
    ['trigger','触发当发',[['next-shot','下一发读取'],['trigger-shot','当发读取（候选）']]],
    ['pellets','多弹丸监听',[['per-pellet','逐弹丸'],['per-volley','每齐射一次']]],
    ['reload','装填取速',[['snapshot-start','装填开始锁速'],['dynamic-progress','按进度动态取速']]],
    ['crossing','跨池结算',[['stop-unknown','停在未知边界'],['discard','本发溢出作过量'],['carry-request','同量纲剩余额传递']]],
    ['lethal','致命伤害快照',[['requested','致命请求额'],['effective','有效扣池额']]],
    ['transfer','标记转移基数',[['requested','主目标请求额'],['effective','主目标有效扣池']]],
    ['teamBands','群体本能的多来源',[['strongest','同项取最大'],['different-ranges','不同距离档相加（候选）']]],
    ['pummelKill','拳拳到肉击杀资格',[['weapon','连续武器击杀'],['body','连续身体击杀（候选）']]],
    ['repairBasis','双蛇杖修复基数',[['effective','有效扣池'],['requested','请求伤害']]]])
    select(pg,label,entries,s.policies[key]??entries[0][0],v=>set(s.policies,key,v));
  us(pg,'半自动点击间隔',s,'clickIntervalUs');
  input(pg,'装填后恢复（秒，空值为一发间隔）',s.postReloadUs==null?null:s.postReloadUs/1e6,v=>{if(v==null)delete s.postReloadUs;else s.postReloadUs=Math.round(v*1e6);change();},{min:0,step:.000001,optional:true});
  jsonField(policy,'统计窗口（微秒）',s.windows??[],v=>redraw(()=>s.windows=v),fail);
  jsonField(policy,'操作与外部状态',s.conditions??{},v=>ctx.replaceScene({...s,conditions:v}),fail);
  jsonField(policy,'完整场景配置',s,v=>ctx.replaceScene(v),fail);
}
