import {check,integer,number} from './contracts.mjs';
import {cumulativeAt,windowDps,compareCurves} from './statistics.mjs';
import {simulateCombat} from './battle.mjs';

export function sliding(curve,width,end) {
  if (width>end) return {width,series:[],peak:null};
  const starts=new Set([0,end-width]);
  for (const [t] of curve) {
    if(t+1<=end-width) starts.add(t+1);
    const s=t+1-width;
    if(s>=0 && s<=end-width)starts.add(s);
  }
  let peak=null;
  const series=[...starts].sort((a,b)=>a-b).map(start=>{
    const value=(cumulativeAt(curve,start+width,false)-cumulativeAt(curve,start,false))*1e6/width;
    if (!peak || value>peak.dps)peak={startUs:start,endUs:start+width,dps:value};
    return [start+width,value];
  });
  return {width,series,peak};
}
const trackedStates={'plague':'鼠疫层数','negotiator-mark':'谈判者标记','directive-mark':'交战规则标记',
  'shock-applied':'电击','bleed-applied':'出血','burn-applied':'燃烧','blind-applied':'致盲','pulse-applied':'脉冲','ensnare-applied':'诱捕','confuse-applied':'混乱',
  'poison-applied':'中毒',scorpio:'败血休克',strega:'灵感激发',mosquito:'蚊子之歌','primers':'基底'};

function targetHistories(run) {
  const records=new Map(),lifeEnds=new Map();
  const repeating=new Set(run.targets.filter(t=>t.repeat).map(t=>t.id));
  for(const e of run.events) {
    if(e.type==='target.death' || (e.type==='damage.resolved' && e.transition==='depleted' && repeating.has(e.targetId)))
      lifeEnds.set(e.entityInstance,e.timeUs);
    if(e.type!=='status.change' || !Object.hasOwn(trackedStates,e.status))continue;
    const key=JSON.stringify([e.entityInstance,e.status,e.shoulder??'']);
    if(!records.has(key))records.set(key,{name:trackedStates[e.status]+(e.shoulder?' · '+e.shoulder:''),
      target:e.targetId,history:[],expiry:null,kind:e.status});
    const r=records.get(key);
    if(r.expiry!=null && r.expiry<e.timeUs)r.history.push([r.expiry,0]);
    r.history.push([e.timeUs,e.stacks??1]);r.expiry=e.expiresUs??null;
    if(e.status==='primers' && e.detonated){
      const other=records.get(JSON.stringify([e.entityInstance,e.status,e.shoulder==='left'?'right':'left']));
      if(other)other.history.push([e.timeUs,0]);
    }
  }
  const end=run.scenario.durationUs;
  for(const [key,r] of records){
    const [instance]=JSON.parse(key);
    const stop=Math.min(r.expiry??end,lifeEnds.get(instance)??end,end);
    if(stop<end)r.history.push([stop,0]);
    let time=0,value=0,area=0,active=0,max=0;
    for(const [t,n] of [...r.history,[end,0]]){
      area+=(t-time)*value;if(value>0)active+=t-time;
      max=Math.max(max,n);time=t;value=n;
    }
    Object.assign(r,{average:area/end,max,coverage:active/end});
  }
  return [...records.values()];
}
export function analyze(run) {
  const s=run.scenario,end=s.durationUs,rolling={};
  for (const [k,curve] of Object.entries(run.curves)) rolling[k]=sliding(curve,s.windowUs,end);
  if(run.kind!=='combat-trace')return {rolling};
  const magazines={},sources={},talents=[];
  let reloadStart=null,reloadUs=0,fireStart=null,fireEnd=0,fireUs=0,firstShotUs=null;
  function finishFire(at) {
    if(fireStart!==null)fireUs+=Math.max(0,Math.min(fireEnd,at)-fireStart);
    fireStart=null;
  }
  for (const e of run.events) {
    if (e.type==='weapon.fire') {
      firstShotUs??=e.timeUs;
      if(fireStart!==null && e.timeUs>fireEnd+1)finishFire(e.timeUs);
      fireStart??=e.timeUs;fireEnd=e.timeUs+Math.round(60e6/e.rpm);
    }
    if (e.type==='reload.start') {finishFire(e.timeUs);reloadStart=e.timeUs;}
    if (e.type==='actor.action' && ['stop','swap'].includes(e.action) || e.type==='target.switch')finishFire(e.timeUs);
    if (e.type==='reload.complete' || e.status==='reload-interrupted') {
      if(reloadStart!==null)reloadUs+=e.timeUs-reloadStart;
      reloadStart=null;
    }
    if (e.type==='damage.resolved') {
      const key=[e.weaponInstance,e.magazine].join('#');
      magazines[key]=(magazines[key]??0)+e.effective;
      const src=sources[e.damageSource]??={requested:0,effective:0};
      src.requested+=e.requested;src.effective+=e.effective;
    }
  }
  if (reloadStart!==null)reloadUs+=end-reloadStart;
  finishFire(end);
  for(const effect of run.effects) {
    let last=0,n=0,area=0,active=0,max=0,first=null,full=null;
    for(const [t,v] of [...effect.history,[end,0]]) {
      area+=(t-last)*n;if(n>0)active+=t-last;
      if(v>0)first??=t;if(v>=effect.cap)full??=t;
      max=Math.max(max,v);last=t;n=v;
    }
    talents.push({id:effect.id,name:effect.name,mode:effect.mode,average:area/end,max,coverage:active/end,
      firstTriggerUs:first,fullUs:full,denominator:'combat-time'});
  }
  return {rolling,sources,magazines,talents,states:targetHistories(run),firstShotUs,reloadUs,fireUs,reloadShare:reloadUs/end,fireShare:fireUs/end,
    fireDefinition:'每次开火占用一个名义射击间隔，按停火、换靶、装填及场景末端截断。'};
}
export function compareCombat(catalog,builds,scene,metric) {
  check(Array.isArray(builds) && builds.length>0 && builds.length<=8,'可比较 1–8 套配装');
  check(new Set(builds.map(b=>b.id)).size===builds.length,'配装名称必须唯一');
  metric??=scene.target.kind==='mixture'?'theoretical':'effective';
  const runs=[],pairs=[];let eventCount=0;
  for (const spec of builds) {
    const result=simulateCombat(catalog,spec,scene);eventCount+=result.events.length;
    check(eventCount<=260000,'比较规模超过限制');
    result.analysis=analyze(result);runs.push(result);
  }
  for (let i=0;i<runs.length;i++) {
    check(runs[i].curves[metric],'所选比较口径不可用');
    for (let j=0;j<i;j++) {
      const pair=compareCurves(runs[j].curves[metric],runs[i].curves[metric],scene.durationUs);
      const lead=pair.intervals.find(p=>p.leader!=='tie');
      pairs.push({left:builds[j].id,right:builds[i].id,firstLead:lead?{timeUs:lead.startUs,leader:lead.leader}:null,...pair});
    }
  }
  return {schema:2,build:catalog.build,scenarioId:scene.id,runs,pairs,metric,randomPolicy:scene.policies?.random==='expected'?
    '按弹丸期望伤害结算，按累计概率触发效果。':'相同种子按发射弹丸序号配对。天赋及外部击杀使用独立随机流。'};
}
export const scanNames={hitChance:'命中率',headGivenHit:'命中后的爆头率',criticalChance:'暴击率',criticalDamage:'额外暴伤',
  distanceM:'距离（米）',firstShotUs:'首发等待（微秒）',startupUs:'武器启动（微秒）',firstKillUs:'首次击杀（微秒）',
  killIntervalUs:'击杀间隔（微秒）',coverage:'天赋覆盖率',initialStacks:'天赋初始层数',stopUs:'停火时间（微秒）',
  mixShare:'首个目标的命中占比',durationUs:'战斗时间（微秒）'};
function setValue(build,scene,param,value,uid) {
  if (['hitChance','headGivenHit','distanceM','firstShotUs','durationUs'].includes(param))scene[param]=value;
  else if(param==='startupUs')build.startupUs=value;
  else if(['criticalChance','criticalDamage'].includes(param)) {
    if(build.kind==='panel')build.panel[param]=value;
    else {
      build.modifiers??=[];build.modifiers.push({source:'敏感性增量',scope:'weapon',op:'add',stat:param,value});
    }
  } else if (param==='firstKillUs' || param==='killIntervalUs') {
    check(['fixed','random'].includes(scene.kills?.mode),'扫描击杀间隔需要固定或随机击杀源');
    scene.kills[param==='firstKillUs'?'firstUs':'intervalUs']=value;
  } else if(param==='coverage'||param==='initialStacks') {
    const control=build.talents?.find(t=>t.uid===uid);
    check(control,'需选中已有天赋策略');
    Object.assign(control,param==='coverage'?{mode:'coverage',fraction:value,denominator:'combat-time',distribution:'front'}:{mode:'initial',stacks:value});
    for(const k of Object.keys(control))if(!(param==='coverage'?['uid','mode','fraction','denominator','distribution']:['uid','mode','stacks']).includes(k))delete control[k];
  } else if(param==='stopUs') {
    scene.actions=(scene.actions??[]).filter(a=>a.type!=='stop');scene.actions.push({timeUs:value,type:'stop'});
  } else if(param==='mixShare') {
    check(scene.target.kind==='mixture' && scene.target.members.length===2,'权重扫描需要两个权重成员');
    number(value,'权重比例',0,1);scene.target.members[0].weight=value;scene.target.members[1].weight=1-value;
  } else throw new TypeError('未知扫描参数');
}
function distribution(values) {
  const sorted=[...values].sort((a,b)=>a-b),n=sorted.length;
  const q=p=>{const k=(n-1)*p,i=Math.floor(k);return sorted[i]+(sorted[Math.ceil(k)]-sorted[i])*(k-i);};
  const mean=values.reduce((a,b)=>a+b,0)/n;
  return {n,mean,p05:q(.05),median:q(.5),p95:q(.95),min:sorted[0],max:sorted.at(-1)};
}
export function sensitivity(catalog,builds,scene,options) {
  const {param,uid}=options;check(!param || Object.hasOwn(scanNames,param),'未知扫描变量');
  const n=integer(options.samples??1,'种子样本数',1,128), seed=integer(scene.seed??1,'种子',0,0xffffffff);
  const lo=number(options.min??0,'扫描最小值'),hi=number(options.max??lo,'扫描最大值',lo);
  const step=number(options.step??1,'扫描步长',Number.EPSILON);
  const points=param?Math.floor((hi-lo)/step+1e-8)+1:1;
  check(points<=201 && builds.length>0 && builds.length<=8 && points*n*builds.length<=512,'批量运行上限为 512 次、201 个采样点');
  let budget=0;
  const rows=[];
  for (let i=0;i<points;i++) {
    const value=Number((lo+i*step).toPrecision(14)),samples=builds.map(()=>[]);
    for (let j=0;j<n;j++) {
      for (const [b,spec] of builds.entries()) {
        const setup=structuredClone(spec),state=structuredClone(scene);
        state.seed=(seed+Math.imul(j,0x9e3779b9))>>>0;
        if(param)setValue(setup,state,param,value,uid);
        const result=simulateCombat(catalog,setup,state);
        budget+=result.events.length+result.expected.length;check(budget<=2_500_000,'批量事件预算超过限制');
        const metric=options.metric??(state.target.kind==='mixture'?'theoretical':'effective');
        check(Object.hasOwn(result.average,metric),'扫描口径不可用');samples[b].push(result.average[metric]);
      }
    }
    rows.push({value:param?value:null,builds:builds.map((b,k)=>({id:b.id,...distribution(samples[k])})),
      pairedDifference:builds.length===2?distribution(samples[0].map((v,j)=>v-samples[1][j])):null});
  }
  return {param,rows,unit:'DPS',samples:n,seed,randomPolicy:scene.policies?.random==='expected'?
    '各样本使用相同的确定性期望轨迹。':'共同种子，按发射机会配对；分位数使用线性插值。'};
}

/** Nominal burst at peak expected volley, including the engine's same-shot Negotiator transfers. */
export function theoreticalBurstDps(run) {
  if (run.static && run.static.burstDps === null) return null;
  const transfers=new Map();
  for (const event of run.events) {
    if (event.type==='damage.resolved' && event.damageSource==='negotiator')
      transfers.set(event.timeUs,(transfers.get(event.timeUs)??0)+event.requested);
  }
  if(!run.expected.length)return run.shot.perShot*1e6/run.clock.spacingUs;
  return run.expected.reduce((peak,row)=>{
    const spacing=row.rpm?Math.max(60e6/row.rpm,run.weapon.panel.mode==='SemiAutoFireEvent'?run.scenario.clickIntervalUs:0):run.clock.spacingUs;
    return Math.max(peak,(row.expected+(transfers.get(row.timeUs)??0))*1e6/spacing);
  },0);
}
