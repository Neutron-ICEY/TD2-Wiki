import {el,block,select,table,dump,plot,fmt,tsec,button} from './dom.mjs';
const metricNames={effective:'有效扣池',requested:'请求伤害',theoretical:'直击发射期望'};
const statusNames={killed:'击杀',candidate:'候选',unresolved:'路由未知',censored:'窗口内存活','not-applicable':'不适用'};
const sourceNames={weapon:'武器直击',echo:'回声额外伤害',plague:'鼠疫周期伤害',negotiator:'谈判者标记转移','binary-explosion':'无情引爆范围伤害','offensive-primers':'饥饿之人攻击基底'};
const statNames={shots:'射击',projectiles:'弹丸',hits:'命中',misses:'未命中',crits:'暴击',headshots:'爆头',reloadsStarted:'开始装填',reloadsCompleted:'完成装填',kills:'实体击杀'};
export function showResults(parent,result,onMetric) {
  parent.replaceChildren();
  const {runs,pairs,metric}=result,end=runs[0].scenario.durationUs;
  const names=runs.map(r=>r.buildSpec.id);
  select(parent,'曲线与比较口径',Object.keys(runs[0].curves).map(k=>[k,metricNames[k]]),metric,onMetric);
  const lead=el('div',null,'kpis');parent.append(lead);
  for(const r of runs){
    const box=el('div');box.append(el('small',r.buildSpec.id+' · '+metricNames[metric]+'平均 DPS'),el('b',fmt(r.average[metric])),
      el('small','累计 '+fmt(r.curves[metric].at(-1)?.[1]??0)));lead.append(box);
  }
  plot(parent,'累计伤害',runs.map((r,i)=>({name:names[i],points:r.curves[metric]})),end);
  plot(parent,'滑动窗口 DPS',runs.map((r,i)=>({name:names[i],points:r.analysis.rolling[metric].series})),end);
  const stacks=runs.flatMap((r,i)=>(r.effects??[]).filter(v=>v.history.length).map(v=>({name:names[i]+' · '+v.name,points:v.history})));
  if(stacks.length)plot(parent,'天赋层数',stacks,end);
  const statuses=runs.flatMap((r,i)=>(r.analysis.states??[]).map(v=>({name:names[i]+' · '+v.target+' · '+v.name,points:v.history})));
  if(statuses.length)plot(parent,'逐目标状态',statuses,end);
  if(pairs.length){
    const d=block('配装累计差与反超',true);parent.append(d);
    table(d,['对照','首次领先','反超时刻','最终差'],pairs.map(p=>[p.left+' / '+p.right,p.firstLead?tsec(p.firstLead.timeUs)+' '+(p.firstLead.leader==='left'?p.left:p.right):'平局',
      p.crossings.map(v=>tsec(v.timeUs)+' '+(v.to==='left'?p.left:p.right)).join('、')||'未发生',fmt(p.points.at(-1)?.delta)]));
  }
  for(const [i,r] of runs.entries()){
    const d=block(names[i]+' · 统计、结算与事件',i===0);parent.append(d);
    if(r.kind==='hit-weighted-expectation'){
      table(d,['目标','命中权重','每次齐射期望'],r.mix.members.map(m=>[m.target,fmt(m.share*100)+'%',fmt(m.shot.perShot)]));
      d.append(el('small','分母为成功命中次数。加权期望没有实体死亡轨迹。'));continue;
    }
    const {shot,static:steady,analysis:a,totals:t}=r;
    table(d,['开场单弹丸','身体','暴击身体','头部','暴击头部'],[['条件伤害',...['body','critBody','head','critHead'].map(k=>fmt(shot.grid[k]))]]);
    table(d,['指标','数值','指标','数值'],[
      ['每发射弹丸期望',fmt(shot.perProjectile),'每次齐射期望',fmt(shot.perShot)],
      ['初态爆发 DPS',fmt(steady?.burstDps),'初态理论持续 DPS',fmt(steady?.theoreticalSustainedDps)],
      ['初态每匣期望',fmt(steady?.perMagazine),'窗口峰值 DPS',fmt(a.rolling[metric].peak?.dps)],
      ['请求伤害',fmt(t.requested),'有效伤害',fmt(t.effective)],['过量伤害',fmt(t.overkill),'被拒绝 / 未定额',fmt(t.rejected)+' / '+fmt(t.undetermined)],
      ['首次开火',tsec(a.firstShotUs),'实体击杀',r.stats.kills],['TTK',r.ttk.timeUs==null && r.ttk.candidateUs==null?statusNames[r.ttk.status]:statusNames[r.ttk.status]+' '+tsec(r.ttk.timeUs??r.ttk.candidateUs),'装填占比',fmt(a.reloadShare*100)+'%'],
      ['射击占用',tsec(a.fireUs),'射击占比',fmt(a.fireShare*100)+'%']
    ]);
    if(steady?.theoreticalSustainedDps==null)d.append(el('small','该机械模式没有可重复的普通整匣周期，以实际事件窗口为准。'));
    if(r.windows.length)table(d,['窗口','理论 DPS','请求 DPS','有效 DPS'],r.windows.map(v=>[tsec(v.startUs)+' – '+tsec(v.endUs),fmt(v.theoretical),fmt(v.requested),fmt(v.effective)]));
    table(d,['来源','请求','有效'],Object.entries(a.sources).map(([k,v])=>[sourceNames[k]??k,fmt(v.requested),fmt(v.effective)]));
    if(a.talents.length)table(d,['天赋','平均层数','最大层','全程覆盖率','首次 / 满层'],a.talents.map(t=>[t.name,fmt(t.average),t.max,fmt(t.coverage*100)+'%',tsec(t.firstTriggerUs)+' / '+tsec(t.fullUs)]));
    if(a.states.length)table(d,['目标','状态','平均层数','最高层','全程覆盖率'],a.states.map(v=>[v.target,v.name,fmt(v.average),v.max,fmt(v.coverage*100)+'%']));
    if(r.deaths.length)table(d,['目标','场景击杀时刻','出现后耗时','口径'],r.deaths.map(x=>[x.id,tsec(x.timeUs),tsec(x.takenUs),x.exact?'指定路由':'候选路由']));
    const timeline=block('装填与操作时间线');d.append(timeline);
    table(timeline,['时间','事件','目标 / 武器'],r.events.filter(e=>e.type.startsWith('reload.')||['actor.action','target.switch','weapon.ready','target.death'].includes(e.type)).map(e=>[tsec(e.timeUs),e.type+(e.action?' · '+e.action:''),e.targetId]));
    const debug=block('事件列表与单次伤害展开');d.append(debug);
    const types=['damage.resolved',...new Set(r.events.map(e=>e.type).filter(t=>t!=='damage.resolved'))];
    const holder=el('div');let page=0,type='damage.resolved';
    select(debug,'事件类型',types,type,v=>{type=v;page=0;eventPage();});debug.append(holder);
    function eventPage(){
      holder.replaceChildren();const rows=r.events.filter(e=>e.type===type),idMap=new Map(r.events.map(e=>[e.id,e]));
      holder.append(el('small',rows.length+' 条 · 每页 30 条'));
      table(holder,['时刻','目标','来源','展开'],rows.slice(page*30,page*30+30).map(e=>{
        const expand=block(e.amount!=null?fmt(e.amount):e.effective!=null?fmt(e.effective):e.type);
        expand.addEventListener('toggle',()=>{if(!expand.open||expand.childElementCount>1)return;
          const chain=[];for(let n=e;n;n=idMap.get(n.parentId))chain.unshift(n);
          expand.append(el('pre',JSON.stringify(chain,null,2)));
        });return [tsec(e.timeUs),e.targetId,e.damageSource,expand];
      }));
      if(page>0)button(holder,'上一页',()=>{page--;eventPage();});
      if((page+1)*30<rows.length)button(holder,'下一页',()=>{page++;eventPage();});
    }eventPage();
    dump(d,'每匣实际伤害与统计', {magazines:a.magazines,counts:Object.fromEntries(Object.entries(statNames).map(([k,v])=>[v,r.stats[k]])),targets:r.targets});
    dump(d,'采用的策略与证据',r.assumptions);
  }
}
