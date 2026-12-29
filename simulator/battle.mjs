import {check,configRevision,integer,number,COMBAT_RULESET as RULESET,Unsupported} from './contracts.mjs';
import {fighterSlots,negotiatorMarkCap,resolveFighter} from './loadout.mjs';
import {modelAttributes,critChance} from './attributes.mjs';
import {shotDamage,rollImpact,randomStream,weightedDamage} from './damage.mjs';
import {clockPolicy,firingTimeline} from './timeline.mjs';
import {aggregateEvents,makeLedger} from './events.mjs';
import {loadedMagazineCapacity,fighterParadox,EquivalentMagazine} from './paradox.mjs';
import {staticMetrics,stepCurve,windowDps} from './statistics.mjs';
import {encounter,hitProfile,settle} from './encounter.mjs';
import {Effects,onKillStatus,statusAffected} from './effects.mjs';
import {describeTalent} from './mechanisms.mjs';
import {activeTeamEffect,teamBonuses,validateTeamEffect} from './team-effects.mjs';
import {combatScenario,killSchedule,Schedule} from './schedule.mjs';

const SECOND=1_000_000;
const add=(obj,k,v)=>{obj[k]=(obj[k]??0)+v;};
const seconds=value=>Math.round(value*SECOND);

function stepAcc(acc,key,probability) {
  const total=(acc.get(key)??0)+probability;
  const triggered=total>=1-1e-12;
  acc.set(key,triggered?total-1:total);
  return triggered;
}
function expectedImpact(shot,acc) {
  const hit=stepAcc(acc,'hit',shot.hitChance);
  const head=hit && stepAcc(acc,'head',shot.headGivenHit);
  const critical=hit && stepAcc(acc,'crit',shot.criticalChance);
  return {hit,head,critical,part:head?'head':'body',cell:'expected'};
}

export function currentPanel(w,changes) {
  if (w.native) {
    const sums={...w.sums};
    for (const [key,v] of Object.entries(changes)) if(key!=='forcedCrit')add(sums,key,v);
    const panel=modelAttributes({...w.native,fixedMods:[]},sums,w.headCap,w.criticalOverride,w.headFloor);
    if(changes.forcedCrit)panel.criticalChance=1;
    return panel;
  }
  const p=w.panel;
  const relative=(name,increment)=>Math.max(0,1+(increment??0)/(1+(w.panelGroups[name]??0)));
  const mul=relative('weapon',changes.talentDamage)*relative('gear',changes.gearTalentDamage);
  return {...p,volley:p.volley*mul,farVolley:p.farVolley==null?null:p.farVolley*mul,
    range:p.range&&{...p.range,optimal:p.range.optimal*relative('range',changes.rangeBonus),long:p.range.long*relative('range',changes.rangeBonus)},
    rpm:Math.max(1,p.rpm*relative('rpm',changes.rpmBonus)),criticalChance:changes.forcedCrit?1:critChance(p.criticalChance+(changes.criticalChance??0),w.criticalCap),
    criticalDamage:Math.max(0,p.criticalDamage+(changes.criticalDamage??0)),headshotDamage:p.headshotDamage+(changes.headFlat??0),
    reloadMs:p.reloadMs/Math.max(0.00001,relative('reload',changes.reloadSpeed)),emptyReloadMs:p.emptyReloadMs/Math.max(0.00001,relative('reload',changes.reloadSpeed))};
}
function expectedBonus(shot,bonus) {
  if (!bonus) return shot;
  const factor=1+bonus;
  return {...shot,grid:Object.fromEntries(Object.entries(shot.grid).map(([cell,n])=>[cell,n*factor])),
    perHit:shot.perHit*factor,perProjectile:shot.perProjectile*factor,perShot:shot.perShot*factor,
    perfectBodyPerShot:shot.perfectBodyPerShot*factor};
}
function weightedTrace(catalog,w,spec,s) {
  if (w.controls.some(r=>r.control.mode!=='off' && !['passive','itemCount'].includes(r.def.adapter)) ||
      s.actions.length || s.team.length || !['FullAutoFireEvent','SemiAutoFireEvent'].includes(w.panel.mode)) {
    throw new Unsupported(['权重混合仅支持静态独立命中。带状态的比较请使用多实体目标。']);
  }
  const mix=weightedDamage(w,s,s.target),clock=clockPolicy(w.panel,s),expected=[];
  const chance=w.prototypeAugments?.echoChance;
  if (chance) {
    for (const member of mix.members) member.shot=expectedBonus(member.shot,chance);
    mix.perHit*=1+chance;
    mix.perShot*=1+chance;
  }
  // Neither weapon swapping for ammo nor Paradox depends on the recipient.
  // Reuse the combat ammo clock for these policies, then weight each emitted volley.
  const frames=w.prototypeAugments?.paradoxChance || w.extraMechanisms?.whiplash
    ? simulateCombat(catalog,spec,{...s,target:{id:'clock',pool:'health',capacity:'unbounded'}}).events
    : firingTimeline(w.panel,{...s,firstShotUs:s.firstShotUs+w.startupUs},clock);
  for (const f of frames) {
    if (f.type==='weapon.fire') expected.push({timeUs:f.timeUs,type:'expectation.volley',expected:mix.perShot});
    check(expected.length<=12000,'加权射击规模超过限制');
  }
  const curves={theoretical:stepCurve(expected,'expectation.volley','expected')};
  return {schema:2,kind:'hit-weighted-expectation',ruleset:RULESET,build:catalog.build,datasetRevision:catalog.revision,
    combatRevision:catalog.combat.revision,buildSpec:spec,weapon:w,scenario:s,mix,clock,expected,events:[],curves,
    average:windowDps(curves,0,s.durationUs),windows:s.windows.map(v=>windowDps(curves,...v)),ttk:{status:'not-applicable',timeUs:null}};
}

export function simulateCombat(catalog,spec,input) {
  return prepareCombat(catalog,spec,input);
}

// One clock for the whole field. A shooter keeps a single designated target, even
// during respawn. Secondary hits must settle against that same target instance,
// including enemies that currently have no direct attackers.
export function simulateSharedTargets(catalog,targets,actors,{durationUs,respawnUs,onEvent,onSpawn,sources=[]}) {
  check(actors.length>=1 && actors.length<=4 && typeof onEvent==='function','共享战斗参与者无效');
  const permanent = t => !t.repeat && !t.spawnUs && (['npc','invincible'].includes(t.kind) ||
    (t.kind == null && t.pool === 'health' && Number.isFinite(t.capacity)));
  check(targets.length>=1 && targets.length<=4 && targets.every(permanent),'共享战斗需要常驻目标');
  integer(respawnUs,'重生延迟',1);
  const queue=new Schedule(durationUs);
  const victims=encounter(catalog,{target:{kind:'entities',members:targets}});
  const groups=new Map();
  function live(ids) {
    return ids.map(id=>groups.get(id).victim).filter(t=>t.spawned && !t.terminal);
  }
  function death(dead) {
    const group=groups.get(dead.id);
    for(const listener of group.listeners) listener.pause();
    queue.at(queue.now+respawnUs,0,()=>{
      // Never let delayed effects or marks cross incarnations.
      group.victim={...group.original,spawned:true,spawnUs:queue.now,respawns:dead.respawns+1};
      onSpawn(group.victim,queue.now);
      for(const listener of group.listeners) listener.spawn(group.victim);
    });
  }
  victims.forEach((victim,i)=>{
    groups.set(victim.id,{queue,target:targets[i],victim,original:{...victim},listeners:[],death,live,onEvent});
    queue.at(0,0,()=>{victim.spawned=true;onSpawn(victim,0);});
  });
  const openings=actors.map(actor=>{
    const group=groups.get(actor.target);
    check(group,'没有指定攻击目标');
    // Silent participants need panel metrics only. Do not run even forced on-spawn effects.
    const preview=actor.silent?{...group,victim:{...group.original},queue:new Schedule(durationUs),listeners:[],onEvent:()=>{}}:group;
    return prepareCombat(catalog,actor.build,{...actor.scenario,target:group.target,durationUs},preview,actor);
  });
  // Additional direct hits share the target incarnation and death callbacks, but no
  // player talents. Resolve simultaneous shots after the player fire queue (priority 5).
  for (const source of sources) {
    const group=groups.get(source.target);
    check(group,'没有指定攻击目标');
    number(source.damage,'独立来源伤害',0);
    for (const timeUs of source.times) queue.at(timeUs,6,()=>{
      const victim=group.victim;
      if (!victim.spawned || victim.terminal) return;
      const common={targetId:victim.id,timeUs,damageSource:source.kind};
      onEvent(source,{...common,type:'weapon.fire',rpm:source.rpm});
      const result=settle(victim,source.damage,timeUs,'stop-unknown');
      onEvent(source,{...common,type:'damage.resolved',...result});
      if (result.transition==='dead') {
        onEvent(source,{...common,type:'target.death'});
        death(victim);
      }
    });
  }
  queue.run();
  return openings;
}

function prepareCombat(catalog,spec,input,group,actor) {
  const s=combatScenario(input),q=group?.queue??new Schedule(s.durationUs);
  const fighters=new Map();
  const slots=fighterSlots(spec);
  for (const slot of slots) fighters.set(slot,resolveFighter(catalog,spec,slot));
  let w=fighters.get(spec.active??'primary');
  check(w,'未装备起始武器');
  const opening=w;
  if (s.target.kind==='mixture') return weightedTrace(catalog,w,spec,s);
  const targets=group?[group.victim]:encounter(catalog,s);
  const templates=targets.map(t=>t.repeat?{...t}:null),deathRecords=[];
  const targetOrder=new Map(targets.map((t,index)=>[t.id,index]));
  let target=targets[0], distance=s.distanceM, held=true, nextUs=s.firstShotUs+w.startupUs,fireTicket=0,reload=null;
  let lastFired=null, trigger=null, fireSince=null, burst=0, binaryFirst=null, chargeReady=false, switchingUntil=0;
  let whiplashHolsteredAt=null;
  const clips=new Map();
  const clip=()=>clips.get(w.slot);
  const flags={armor:1,...s.conditions};
  const {random,...timingPolicies}=s.policies, deterministic=random==='expected';
  // The default policy retains the existing revision and exported event identities.
  const runRevision=configRevision(deterministic?s:{...s,policies:timingPolicies});
  check(['stationary','move','sprint'].includes(flags.motion??'stationary'),'移动状态无效');
  if (s.reserve!=='unbounded' && [...fighters.values()].some(f=>f.controls.some(x=>x.def.adapter==='bulletKing' && x.control.mode!=='off'))) {
    throw new Unsupported(['枪弹王者百次命中的补充数量未知，当前需要无限备弹']);
  }
  const ledger=makeLedger(catalog,w,s,target,runRevision,RULESET+'-'+catalog.combat.revision.slice(0,16));
  const {runId,events}=ledger;
  const emit=(type,parent=null,details={},victim=target,policy='discrete-simulation')=>{
    check(events.length<180000,'事件账本超过 180000 条，请缩短场景或样本数');
    const record=ledger.emit(type,q.now,parent,{weaponUid:w.uid,weaponDefinitionUid:w.weaponUid,weaponCategory:w.category,
      threatPerBullet:w.threatPerBullet,threatAttributeUid:w.threatAttributeUid,weaponInstance:runId+'/weapon/'+w.slot,
      targetId:victim?.id??null,entityInstance:victim?runId+'/target/'+encodeURIComponent(victim.id)+(victim.respawns?'/respawn/'+victim.respawns:''):null,
      distanceM:distance,trajectory:random,...details},policy);
    group?.onEvent(actor,record);
    return record;
  };
  const context={scene:s,spec,catalog,queue:q,emit,flags,targets,fighter:()=>w,target:()=>target,distance:()=>distance};
  const fx=new Effects(context,fighters),expected=[],teamEffects=[],marks=new Map(),infection=new Map();
  for (const f of fighters.values()) {
    const capacity=loadedMagazineCapacity(f);
    const model=fighterParadox(f,capacity);
    const initial=f===w && s.initialAmmo!=null?integer(s.initialAmmo,'初始弹量',0,model?.limit??capacity):capacity;
    const cycle=deterministic && model?new EquivalentMagazine(model):null;
    cycle?.supply(0,initial);
    clips.set(f.slot,{capacity,ammo:initial,reserve:s.reserve,mag:1,cycleShot:0,model,cycle});
  }
  const paradox=clip().model?.summary(clip().ammo);
  function addAmmo(c,amount) {
    const before=c.ammo;
    c.ammo+=amount;
    if(c.cycle)c.cycle.supply(Math.min(before,c.model.limit),Math.min(c.ammo,c.model.limit));
  }
  const shotRandom=randomStream(s.seed),perkRandom=randomStream(s.seed^0x9e3779b9);
  const impactAcc=new Map(),perkAcc=new Map();
  const perkTriggers=(name,probability)=>deterministic?stepAcc(perkAcc,name,probability):perkRandom()<probability;
  context.perkTriggers=perkTriggers;
  function grantShockMagazine(r,parent) {
    const c=clip();
    // The graph uses ClipSize minus the chambered round. The simulator tracks nominal magazine capacity.
    c.shock=Math.floor(c.capacity*r.p[2]);
    emit('status.change',parent,{talentUid:r.def.uid,status:'shock-magazine-loaded',rounds:c.shock});
  }
  context.chargeShockMagazine=(r,parent)=>{
    if(clip().ammo>0) r.chargeNextMag=true;
    else {
      r.chargeNextMag=false;
      grantShockMagazine(r,parent);
    }
  };
  context.nearby=radius=>flags.nearbyEnemies==null?targets.filter(t=>t.spawned && !t.terminal && Math.abs(distance+t.xM-target.xM)<=radius).length:
    integer(flags.nearbyEnemies,'范围内敌人数',0,96);
  let shotIndex=0,bonusRound=0,binaryStacks=0,kingHits=0;
  const first=emit('combat.start');
  const teamLog=[];
  let swapTicket=0;
  let supportDefs;
  function support(name) {
    supportDefs??=Object.keys(catalog.combat.talents).map(uid=>describeTalent(catalog,uid));
    const def=supportDefs.find(d=>(d.teamAdapter??d.adapter)===name);
    check(def,'缺少队友强化天赋 '+name);
    return def.params;
  }
  for (const e of s.team) {
    const def=describeTalent(catalog,e.uid);
    validateTeamEffect(def,e);
    if (e.targetId) check(targets.some(t=>t.id===e.targetId),'队友目标不存在');
    teamEffects.push({entry:e,def,bonuses:teamBonuses(def,e,support)});
    for (const [timeUs,state] of [[e.startUs,'active'],[e.endUs,'expired']]) q.at(timeUs,1,()=>{
      const event=emit(e.recipient==='player'?'external.buff':'external.debuff',first,{sourceId:e.source,talentUid:e.uid,state,
        recipient:e.recipient,actor:e.source,owner:e.source,trajectory:'external-assumption',targetId:e.targetId??null},target,'manual-team-interval');
      teamLog.push(event.id);context.rateChanged?.();
    });
  }
  const activeTeam=(effect,victim)=>activeTeamEffect(effect,q.now,victim,distance,flags);
  context.teamPulse=victim=>teamEffects.some(effect=>effect.def.teamAdapter==='attackOrder' && activeTeam(effect,victim));
  // Pool each target's active grants with our own marks, including marks left by a holstered weapon.
  function targetFactor(victim,pulsed) {
    const patriot=fx.find('patriot'),scorpio=fx.find('scorpio');
    let red=patriot && (victim.redFlag || patriot.forced)?patriot.p[1]+(fx.find('patriotPack')?.p[6]??0):0;
    let poison=scorpio?.forced?scorpio.p[5]:victim.scorpio?.until>q.now?victim.scorpio.bonus:0;
    let order=0,weakness=0;
    for(const effect of teamEffects) {
      if(effect.entry.recipient!=='target' || !activeTeam(effect,victim))continue;
      const {amp}=effect.bonuses;
      switch(effect.def.teamAdapter) {
      case 'patriot':red=Math.max(red,amp);break;
      case 'scorpio':poison=Math.max(poison,amp);break;
      case 'attackOrder':order=Math.max(order,amp);break;
      case 'weakness':if(pulsed)weakness=Math.max(weakness,amp);break;
      }
    }
    return (1+red)*(1+poison)*(1+order)*(1+weakness);
  }
  const isPulsed=victim=>flags.pulse || victim.pulseUntil>q.now || context.teamPulse(victim);
  function modifiers(ammo=clip().ammo) {
    const pulsed=isPulsed(target);
    const state=fx.modifiers(ammo,pulsed?{...flags,pulse:true}:flags,target,distance,!!group), groups=new Map();
    if (w.sums.amplifiedDamage) state.amp*=Math.max(0,1+w.sums.amplifiedDamage);
    state.amp*=targetFactor(target,pulsed);
    const mosquito=fx.find('mosquito');
    if(mosquito?.forced || target.tauntUntil>q.now)state.armorAmp*=1+(mosquito?.forced?mosquito.p[4]:target.tauntArmor);
    const put=(family,k,v)=>groups.set(family+'/'+k,Math.max(groups.get(family+'/'+k)??0,v));
    const coyote=(p,m)=>{
      const band=m<p[0]?'near':m<=p[1]?'middle':'far';
      const family=s.policies.teamBands==='different-ranges'?'coyote-'+band:'coyote';
      if(band!=='far')put(family,'criticalDamage',band==='near'?p[2]:p[4]);
      if(band!=='near')put(family,'criticalChance',band==='middle'?p[3]:p[5]);
    };
    const selfCoyote=fx.find('coyote'),future=fx.find('future'),opportunity=fx.find('opportunistic');
    const vindictive=fx.find('vindictive');
    const overwatch=fx.find('overwatch');
    const bond=fx.find('bond'),startling=fx.find('startling');
    if(bond?.n)put('bond','criticalDamage',bond.p[bond.n===2?1:2]);
    if(startling?.n)put('startling','outOfCoverDamage',startling.p[1]);
    if(overwatch?.n)put('overwatch','gearTalentDamage',overwatch.p[1]);
    if(vindictive?.n){put('vindictive','criticalChance',vindictive.p[1]);put('vindictive','criticalDamage',vindictive.p[2]);}
    if(selfCoyote?.forced || selfCoyote?.lastDistance!=null)coyote(selfCoyote.p,selfCoyote.forced?distance:selfCoyote.lastDistance);
    if(future && (fx.auto(future)?flags.armor===1:future.n))put('future','gearTalentDamage',future.p[0]+(fx.find('futureChest')?.p[2]??0));
    if(opportunity && (fx.auto(opportunity)?target.debuffUntil>q.now:opportunity.n))put('opportunistic','amp',opportunity.p[0]);
    for (const effect of teamEffects) {
      const {def,entry,bonuses}=effect,family=def.teamAdapter;
      if(entry.recipient==='target' && family!=='opportunistic' || !activeTeam(effect,target))continue;
      if(family==='survivalist' && !statusAffected(flags,target,q.now))continue;
      if(family==='coyote')coyote(def.params,entry.hitDistanceM??distance);
      for(const [stat,value] of Object.entries(bonuses))put(family,stat,value);
    }
    for (const [group,v] of groups) {
      const [,k]=group.split('/');
      if(k==='amp') state.amp*=1+v;else add(state.changes,k,v);
    }
    return state;
  }
  function bonusRate(mods) {
    return (w.prototypeAugments?.echoChance??0)+(mods.blossom?.rate??0);
  }
  // Snapshot the same next-round state for the conditional grid and actual discharge.
  function roundBonuses(p,victim) {
    const charge=fx.find('charge'),directive=fx.find('directive'),binary=fx.find('binary');
    const hh=fx.find('headhunter'),returned=fx.find('boomerang');
    const determined=fx.find('determined')??fx.find('perfectDetermined');
    const intent=fx.find('firmIntent');
    const guaranteed=intent && p.pellets===1 && victim.headEligible && q.now>=intent.lockedUntil;
    const forceHead=!!(determined?.n || guaranteed) && !(victim.helmetBlocksForcedHead && victim.part);
    const specialBullet=directive && (directive.forced || clip().special>0);
    const primed=binary && (binary.forced || binaryStacks>=binary.p[0]);
    const chargeScale=charge?(charge.forced?1:Math.min(1,(flags.chargeSeconds??charge.p[1])/charge.p[1]))*charge.p[0]:1;
    const scale=chargeScale*(specialBullet?1+directive.p[0]+(fx.find('directiveChest')?.p[1]??0):1)*(primed?1+binary.p[2]:1)*(1+(returned?.forced?returned.p[1]:bonusRound));
    const snapshot=hh?.forced?p.volley*(p.headshotDamage>hh.p[4]?hh.p[3]:hh.p[2]):hh?.n?hh.snapshot:0;
    return {scale,snapshot,primed,specialBullet,forceHead,forceCrit:forceHead && !!determined?.n && determined.t==='perfectDetermined'};
  }
  function adjustedShot(p,victim,mods,round,snapshot=round.snapshot,armorRatio=victim.armorRatio) {
    const profile={...hitProfile(victim,round.forceHead),armorAmp:mods.armorAmp};
    if(armorRatio!==undefined)Object.assign(profile,{pool:'ratio',armorRatio});
    const targetBonuses=mods.changes.outOfCoverDamage?
      {...w.targetBonuses,outOfCover:w.targetBonuses.outOfCover+mods.changes.outOfCoverDamage}:w.targetBonuses;
    return shotDamage({...w,targetBonuses,panel:round.forceCrit?{...p,criticalChance:1}:p},
      {...s,distanceM:distance,headGivenHit:round.forceHead?1:s.headGivenHit},profile,mods.amp*round.scale*victim.bodyMultiplier,snapshot);
  }
  function panel(mods=modifiers()) {
    return {...currentPanel(w,mods.changes),magazine:clip().capacity};
  }
  function findTarget(id) {return targets.find(t=>t.id===id);}
  function choose(next,manual=false) {
    if (!next || !next.spawned || next.terminal) return false;
    if (target!==next) {
      const previous=target;target=next;switchingUntil=q.now+s.switchUs;
      const change=emit('target.switch',null,{from:previous?.id??null,to:next.id,readyUs:switchingUntil,manual});
      if (s.switchUs) fx.firing(false,change);
      announceTaunt(next,change);
    }
    return true;
  }
  function select() {
    if (target.spawned && !target.terminal) return true;
    return choose(targets.find(t=>t.spawned && !t.terminal));
  }
  function notifyKill(ev,info) {
    if (s.kills.mode==='entity') fx.event('kill',ev,info);
  }
  context.refill=(parent,reason,rounds=clip().capacity,wake=true)=>{
    const c=clip(),before=c.ammo;
    addAmmo(c,Math.max(0,Math.min(rounds,c.capacity-before)));
    emit('ammo.change',parent,{reason,before,after:c.ammo,delta:c.ammo-before});
    if (!wake) return;
    if (target.repeat && target.terminal) q.at(q.now,4,()=>arm());
    else arm();
  };
  function crossingRoute(victim) {
    return s.policies.crossing==='target-default'?(victim.origin==='npc-preset'?'discard':'stop-unknown'):s.policies.crossing;
  }
  function damage(victim,amount,source,parent,impact={},origin=null) {
    number(amount,'请求伤害',0);
    const identity=origin?{weaponUid:origin.weaponUid,weaponDefinitionUid:origin.weaponDefinitionUid,weaponInstance:origin.weaponInstance,
      weaponCategory:origin.weaponCategory,threatPerBullet:origin.threatPerBullet}:{};
    const common={damageSource:source,damageType:parent?.damageType??'physical',magazine:origin?.magazine??parent?.magazine??clip().mag,...identity};
    if(!['weapon','negotiator','turmoil','echo','blossom'].includes(source)){
      amount*=1+(fx.find('glass')?.p[0]??0);
      amount*=targetFactor(victim,isPulsed(victim))*(1+fx.moonBonus());
    }
    const req=emit('damage.request',parent,{...common,amount,cell:impact.cell??null},victim);
    emit('damage.raw_notice',req,{...common,damageId:req.id,listenerAmount:amount},victim,'candidate-raw-before-resolution');
    const route=crossingRoute(victim);
    const result=settle(victim,amount,q.now,route);
    const {changes,...value}=result;
    const record=emit('damage.resolved',req,{...common,damageId:req.id,...value},victim,route);
    for (const change of changes) {
      const loss=emit('pool.change',record,{...common,...change},victim);
      if (change.after===0 && change.pool!=='health') emit(change.pool==='part'?'part.break':'armor.zero',loss,common,victim);
    }
    emit('damage.final_notice',record,{...common,damageId:req.id,listenerAmount:amount},victim,'candidate-final-request-unclamped');
    if (victim.terminal) fx.find('afterburn')?.marked?.delete(victim);
    if (result.transition==='dead') {
      deathRecords.push({id:victim.id,timeUs:q.now,takenUs:q.now-victim.spawnUs,exact:!victim.limitation});
      const death=emit('target.death',record,common,victim);
      group?.death(victim);
      const kill=emit('actor.kill',death,{...common,damageId:req.id,head:!!impact.head,critical:!!impact.critical},victim);
      notifyKill(kill,{...impact,head:source==='weapon'?!!impact.head:null,amount:s.policies.lethal==='effective'?result.effective:amount,
        damageSource:source,statusAffected:statusAffected(flags,victim,q.now)});
      const directive=fx.find('directive');
      if (directive && victim.directiveUntil>q.now) {
        const c=clip(),before=c.ammo;addAmmo(c,c.capacity-before);c.special=c.ammo;
        emit('ammo.change',kill,{delta:c.ammo-before,before,after:c.ammo,roundType:'hollow-point',reason:'marked-kill'});
      }
      if (marks.delete(victim.id)) {
        const neg=fx.find('negotiator');
        emit('status.change',kill,{status:'negotiator-mark',stacks:0},victim);
        if (neg && !neg.forced) {neg.extra=Math.min(neg.max,neg.extra+1);fx.set(neg,neg.extra,'marked-kill',kill);}
      }
      const disease=infection.get(victim.id);
      if (disease && !disease.forced && disease.end>q.now) {
        infection.delete(victim.id);
        emit('status.change',kill,{status:'plague',stacks:0,talentUid:disease.uid,reason:'source-dead'},victim);
        const nearest=targets.filter(t=>t.spawned && !t.terminal && Math.abs(t.xM-victim.xM)<=disease.p[3])
          .sort((a,b)=>Math.abs(a.xM-victim.xM)-Math.abs(b.xM-victim.xM))[0];
        if (nearest) infect(nearest,disease,Math.floor(disease.n*disease.p[5]),kill);
      }
    }
    if (victim.repeat && result.effective>0 && (result.transition==='dead' || result.transition==='depleted')) {
      marks.delete(victim.id);
      infection.delete(victim.id);
      // A fresh instance also isolates delayed callbacks and post-impact listeners on the old life.
      const index=targetOrder.get(victim.id);
      const fresh={...templates[index],spawned:true,spawnUs:q.now,respawns:victim.respawns+1};
      targets[index]=fresh;
      if (target===victim) {
        target=fresh;
        switchingUntil=Math.max(switchingUntil,q.now+s.switchUs);
      }
      const spawn=emit('target.spawn',record,{origin:fresh.origin,pools:fresh.initial,respawn:fresh.respawns},fresh);
      primePlague(fresh,spawn);
      if(target===fresh)announceTaunt(fresh,spawn);
    }
    return record;
  }
  function infect(victim,source,added,parent) {
    if (!added || victim.terminal) return;
    const old=infection.get(victim.id), p=source.p, end=source.forced?s.durationUs:q.now+seconds(p[1]);
    const state=old??{...source,n:0};
    state.n=Math.min(p[2],state.n+added);state.end=end;state.origin=source.origin;state.base=source.base;
    infection.set(victim.id,state);
    const mark=emit('status.change',parent,{status:'plague',talentUid:source.uid,stacks:state.n,expiresUs:end,reason:parent.type==='actor.kill'?'death-transfer':'hit-stack'},victim);
    state.cause=mark;
    if (old) return;
    const tick=()=>{
      if(infection.get(victim.id)!==state || victim.terminal) return;
      if(q.now>state.end) {infection.delete(victim.id);emit('status.change',mark,{status:'plague',stacks:0},victim);return;}
      if(state.forced && !fx.find('plague')?.forced){infection.delete(victim.id);return;}
      const derived=emit('damage.derived',state.cause,{talentUid:source.uid,status:'plague',stacks:state.n,magazine:state.origin.magazine},victim,'uniform-one-second-ticks');
      damage(victim,state.base*p[0]*state.n/p[1],'plague',derived,{},state.origin);
      if(!victim.terminal)q.at(q.now+SECOND,3,tick);
    };
    q.at(q.now+SECOND,3,tick);
  }
  function primePlague(victim,parent) {
    const r=fx.find('plague');
    if(r?.forced && !victim.terminal && victim.spawned) {
      const ready=emit('effect.state',parent,{talentUid:r.def.uid,reason:'max-target',stacks:r.max,magazine:clip().mag},victim);
      infect(victim,{p:r.p,base:panel().volley,uid:r.def.uid,origin:ready,forced:true},r.max,ready);
    }
  }
  function announceTaunt(victim,parent) {
    const r=fx.find('mosquito');
    if(r?.forced)emit('threat.action',parent,{action:'taunt',talentUid:r.def.uid,recipient:victim.id,
      nativeAmount:r.p[3],nativeAttributeUid:r.def.writes[3].uid,reason:'max-target'},victim);
  }
  function applyMark(victim,r,ev) {
    if(!marks.has(victim.id) && marks.size>=negotiatorMarkCap(r.def,w.controls)) {
      const oldest=marks.keys().next().value;marks.delete(oldest);
      emit('status.change',ev,{status:'negotiator-mark',stacks:0,reason:'mark-cap'},findTarget(oldest));
    }
    const until=q.now+seconds(r.p[0]);
    marks.set(victim.id,until);
    const mark=emit('status.change',ev,{status:'negotiator-mark',stacks:1,expiresUs:until},victim);
    q.at(until,1,()=>{if(!(victim.repeat && victim.terminal) && marks.get(victim.id)===until) {marks.delete(victim.id);emit('status.change',mark,{status:'negotiator-mark',stacks:0,reason:'unmarked'},victim);}});
  }
  function transferWeight(neg,hasRealMarks,shot,critical) {
    if (!neg || (!hasRealMarks && !(neg.marks>1))) return 0;
    // Real marks follow individual crit triggers. Virtual marks distribute the same damage over all pellets.
    if (deterministic && !hasRealMarks) return shot.perHit>0 ? shot.hitChance*shot.criticalChance : 0;
    return critical ? 1 : 0;
  }
  function expectedCritBasis(victim,shot,share) {
    const {critBody,critHead}=shot.grid, head=shot.headGivenHit;
    const amount=requested=>s.policies.transfer==='effective'
      ? settle({...victim},requested*share,q.now,crossingRoute(victim)).effective : requested*share;
    // A finite pool can cap a head crit differently from a body crit. Both see the same pre-hit pools.
    return (head<1?(1-head)*amount(critBody):0)+(head>0?head*amount(critHead):0);
  }
  function transferMarks(neg,markTargets,victim,resolved,basis) {
    const rate=neg.p[2]+(fx.find('negotiatorPack')?.p[2]??0);
    if (markTargets.length) {
      for (const t of markTargets) {
        if (t && !t.terminal) {
          const derived=emit('damage.derived',resolved,{fromDamageId:resolved.damageId,talentUid:neg.def.uid},t);
          damage(t,basis*rate,'negotiator',derived);
        }
      }
    } else {
      const recv=victim.repeat && victim.terminal?target:victim;
      if (!recv || recv.terminal) return;
      const extraMarks=neg.marks-1;
      const derived=emit('damage.derived',resolved,{fromDamageId:resolved.damageId,talentUid:neg.def.uid,extraMarks},recv);
      damage(recv,basis*rate*extraMarks,'negotiator',derived);
    }
  }
  function arm(time=Math.max(q.now,nextUs,switchingUntil)) {
    const ticket=++fireTicket;
    if (!held || reload || !select()) return;
    q.at(Math.max(q.now,time,nextUs,switchingUntil),5,()=>{if(ticket===fireTicket && held && !reload) fire();});
  }
  function rateRead() {
    const p=panel();return Math.max(1,Math.round((reload?.empty?p.emptyReloadMs:p.reloadMs)*1000));
  }
  function completeReload(r) {
    if(reload!==r)return;
    const c=clip(),p=panel(),rounds=w.nativeMechanics?.reloadRounds??-1;
    if (r.swap) {
      reload=null;
      whiplashHolsteredAt=q.now;
      const complete=emit('reload.complete',r.event,{reason:'whiplash-swap',empty:r.empty,loaded:r.loaded});
      fx.event('equip',complete,{previousSlot:'sidearm',previousCategory:'Pistol'});
      nextUs=Math.max(q.now+(s.postReloadUs??0),nextUs);
      q.at(nextUs,4,()=>emit('weapon.ready',complete,{magazine:c.mag}));
      arm();return;
    }
    let capacity=p.magazine;
    const overflow=fx.find('overflow');
    if (overflow && !overflow.forced && r.fromEmpty && ((c.emptyReloads??0)+1)%overflow.p[1]===0) capacity=Math.floor(capacity*(1+overflow.p[0]));
    const pakhan=fx.find('pakhan');
    if(pakhan?.n && !pakhan.forced)capacity+=Math.floor((w.native?.magazine??p.magazine)*pakhan.p[0]*pakhan.n);
    const needed=Math.max(0,capacity-c.ammo);
    const loaded=Math.min(rounds>0?rounds:needed,needed,c.reserve==='unbounded'?Infinity:c.reserve);
    const before=c.ammo;addAmmo(c,loaded);if (c.reserve!=='unbounded')c.reserve-=loaded;
    const complete=emit(rounds>0?'reload.round':'reload.complete',r.event,{loaded,empty:r.empty});
    emit('ammo.change',complete,{reason:'reload',delta:loaded,before,after:c.ammo,reserve:c.reserve});
    fx.event('loaded',complete,{rounds:loaded});
    if (rounds>0 && c.ammo<capacity && c.reserve!==0) {
      r.event=complete;r.empty=false;r.start=q.now;r.progress=0;r.cost=rateRead();scheduleReload(r);return;
    }
    if (rounds>0) emit('reload.complete',complete);
    reload=null;c.mag++;c.cycleShot=0;if(r.fromEmpty)c.emptyReloads=(c.emptyReloads??0)+1;fx.event('reload',complete,{empty:r.fromEmpty});
    const elmo=fx.find('actumEst');
    if (elmo?.chargeNextMag || elmo?.forced) {
      elmo.chargeNextMag=false;
      grantShockMagazine(elmo,complete);
    }
    const spacing=SECOND*60/p.rpm;
    nextUs=Math.max(q.now+(s.postReloadUs??Math.round(spacing)),lastFired==null?0:lastFired+Math.round(spacing));
    q.at(nextUs,4,()=>emit('weapon.ready',complete,{magazine:c.mag}));
    arm();
  }
  function scheduleReload(r) {
    const seq=++r.seq;
    q.at(q.now+Math.max(1,Math.round((1-r.progress)*r.cost)),3,()=>{if(reload===r && seq===r.seq)completeReload(r);});
  }
  context.rateChanged=()=>{
    if (!reload || reload.swap || s.policies.reload!=='dynamic-progress')return;
    const r=reload;
    r.progress=Math.min(1,r.progress+(q.now-r.start)/r.cost);r.start=q.now;r.cost=rateRead();scheduleReload(r);
  };
  function beginReload(parent=null,manual=false) {
    const c=clip();
    if(reload || c.reserve===0 || c.ammo>=c.capacity || fx.find('bulletKing'))return;
    const timing=w.extraMechanisms?.whiplash;
    const swap=timing && whiplashHolsteredAt!==null && q.now-whiplashHolsteredAt>=timing.cooldownUs;
    ++fireTicket;
    const event=emit('reload.start',parent,{manual,magazine:c.mag,ammo:c.ammo,...(swap && {reason:'whiplash-swap'})});
    fx.firing(false,event);
    if (!swap) detonateAfterburn(event);
    fx.event(swap?'holster':'reloadStart',event);
    reload={event,start:q.now,seq:0,empty:c.ammo===0,fromEmpty:c.ammo===0,progress:0,cost:1,swap};
    if (swap) {
      const r=reload;
      reload.cost=timing.roundTripUs;
      whiplashHolsteredAt=null;
      bonusRound=0;binaryFirst=null;binaryStacks=0;
      // The native instant reload targets both long guns on drawing the primed sidearm.
      q.at(q.now+timing.legUs,3,()=>{
        if (reload!==r) return;
        detonateAfterburn(event);
        for (const slot of ['primary','secondary']) {
          const f=fighters.get(slot);
          if (!f) continue;
          const mag=clips.get(slot),before=mag.ammo;
          const loaded=Math.min(Math.max(0,mag.capacity-before),mag.reserve==='unbounded'?Infinity:mag.reserve);
          if (slot===w.slot) r.loaded=loaded;
          if (!loaded) continue;
          addAmmo(mag,loaded);mag.cycleShot=0;
          if (mag.reserve!=='unbounded') mag.reserve-=loaded;
          mag.mag++;
          emit('ammo.change',event,{reason:'whiplash-swap',before,after:mag.ammo,delta:loaded,reserve:mag.reserve,
            weaponUid:f.uid,weaponDefinitionUid:f.weaponUid,weaponCategory:f.category,weaponInstance:runId+'/weapon/'+slot});
        }
      });
    } else reload.cost=rateRead();
    fireSince=null;trigger=null;burst=0;chargeReady=false;scheduleReload(reload);
  }
  function detonateAfterburn(parent) {
    const effect=fx.find('afterburn');
    if (!effect?.marked?.size) return;
    const marked=effect.marked;
    effect.marked=new Map();
    for (const [victim,stacks] of marked) {
      if (victim.terminal) continue;
      const derived=emit('damage.derived',parent,{talentUid:effect.def.uid,stacks,damageType:'physical'},victim);
      damage(victim,effect.snapshot*effect.p[0]*stacks,'afterburn',derived,{},effect.origin);
    }
  }
  function refund(reason,parent) {
    const c=clip(),before=c.ammo;if(before<c.capacity)addAmmo(c,1);
    emit('ammo.change',parent,{delta:c.ammo-before,before,after:c.ammo,reason});
  }
  function fire() {
    if(!select())return;
    if (target.respawns && q.now<switchingUntil) {arm();return;}
    const c=clip();
    if(!c.ammo) {if(s.autoReload)beginReload();return;}
    let victim=target;
    const base=w.panel,mech=w.nativeMechanics,charge=fx.find('charge');
    if (charge && !chargeReady) {
      const hold=Math.min(number(charge.forced?charge.p[1]:flags.chargeSeconds??charge.p[1],'蓄力时间',0),mech?.chargeLimitSeconds??charge.p[1]);
      const press=emit('weapon.trigger',null,{action:'charge',holdUs:seconds(hold)});
      emit('status.change',press,{status:'charging'});chargeReady=true;nextUs=q.now+seconds(hold);arm();return;
    }
    const mode=base.mode,ammoBefore=c.ammo,magazine=c.mag;
    const binary=fx.find('binary'), binarySecond=mode==='BinaryFireEvent' && binaryFirst!==null;
    if (!trigger || mode==='SemiAutoFireEvent' || mode==='BinaryFireEvent' || mode==='BurstFireEvent' && burst===0 || charge)
      trigger=emit('weapon.trigger',null,{action:binarySecond?'release':mode==='FullAutoFireEvent'?'hold':'press'});
    const post=modifiers(), p=panel(post);
    const fired=emit('weapon.fire',trigger,{magazine,ammoBefore,rpm:p.rpm,shotIndex:shotIndex++,
      ...(c.model && {cycleShot:++c.cycleShot,magazineCapacity:c.capacity})});
    // Start with no pre-combat holster credit. Stopping fire does not pause the holster timer.
    if (spec.extraMechanisms?.whiplash) whiplashHolsteredAt??=q.now;
    fx.firing(true,fired);
    fx.weapons.firingThreat(fired);
    c.ammo--;emit('ammo.change',fired,{reason:'fire',before:ammoBefore,after:c.ammo,delta:-1});
    const round=roundBonuses(p,victim),{specialBullet,primed,snapshot,forceHead}=round;
    const directive=fx.find('directive');
    const shockBullet=fx.find('actumEst')?.forced || (c.shock??0)>0;
    if(shockBullet){c.shock=Math.max(0,(c.shock??0)-1);emit('status.change',fired,{status:'shock-round-fired',remaining:c.shock});}
    if(specialBullet){c.special=Math.max(0,(c.special??0)-1);emit('status.change',fired,{status:'hollow-point-fired',remaining:c.special});}
    const neg=fx.find('negotiator'), hh=fx.find('headhunter');
    bonusRound=0;
    const determined=fx.find('determined')??fx.find('perfectDetermined');
    if(determined && p.pellets!==1)throw new Unsupported(['坚决果断的多弹丸触发与消耗时序未确认']);
    const openingShot=adjustedShot(p,victim,post,round);
    const {echoChance=0}=w.prototypeAugments??{};
    expected.push({timeUs:q.now,type:'expectation.volley',expected:openingShot.perShot*(1+bonusRate(post)),magazine,
      ...(c.model && {rpm:p.rpm})});
    if(c.model && (c.cycle?c.cycle.returns(ammoBefore):perkRandom()<c.model.probability)){
      const before=c.ammo;
      c.ammo+=Math.max(0,Math.min(2,c.model.limit-before));
      emit('ammo.change',fired,{reason:'paradox',before,after:c.ammo,delta:c.ammo-before,requested:2},
        victim,deterministic?'equivalent-magazine':'sampled-volley');
    }
    let listened=false,consumed=false,hitAny=false,headAny=false,liveHits=0;
    let pelletMods=post;
    const returned=fx.find('boomerang'),lucky=fx.find('lucky'),disease=fx.find('plague');
    const sameShot=s.policies.trigger==='trigger-shot';
    function triggeredShot() {
      const state=modifiers(c.model?ammoBefore:undefined);
      return adjustedShot(panel(state),victim,state,round,consumed?0:snapshot);
    }
    for(let i=0;i<p.pellets;i++) {
      if (victim.repeat && victim!==target && target.id===victim.id && q.now>=switchingUntil) {
        victim=target;liveHits=0;pelletMods=modifiers(c.model?ammoBefore:undefined);
      }
      const recipient=victim.repeat?victim:target;
      const projectile=emit('projectile.spawn',fired,{pellet:i,magazine},recipient);
      // Preserve the existing special multi-projectile clock outside the two
      // validated firing patterns. Its finite-magazine expectation is unknown.
      if(!c.model && w.prototypeAugments?.paradoxChance && perkTriggers('paradox',w.prototypeAugments.paradoxChance))
        context.refill(fired,'paradox',w.prototypeAugments.paradoxRefill,false);
      let shot=openingShot;
      if (i) shot=deterministic && sameShot && !victim.terminal?triggeredShot():
        adjustedShot(p,victim,pelletMods,round,consumed?0:snapshot);
      // Sampled pellets always draw against the original volley probabilities.
      const roll=deterministic?expectedImpact(shot,impactAcc):rollImpact(openingShot,shotRandom);
      if (deterministic?shot.hitChance<=0:!roll.hit) {
        const miss=emit('impact.miss',projectile,{},recipient);
        if (lucky && flags.cover && perkTriggers('lucky',lucky.p[1]))refund('lucky-shot',miss);
        continue;
      }
      hitAny||=roll.hit;
      if(roll.hit && !victim.terminal)liveHits++;
      headAny||=roll.head;
      if (roll.hit && !roll.head && flags.legGivenBody && perkTriggers('leg',number(flags.legGivenBody,'非头部命中的腿部占比',0,1)))roll.part='leg';
      const impact=deterministic?{...roll,hit:true}:roll;
      const hit=emit('impact.hit',projectile,{part:impact.part,head:roll.head,critical:roll.critical,...(deterministic && {expected:true}),magazine},recipient);
      if(!roll.hit && lucky && flags.cover && perkTriggers('lucky',lucky.p[1]))refund('lucky-shot',hit);
      if(roll.hit && forceHead){
        impact.forcedHead=true;
        if(determined?.n && !determined.forced)fx.set(determined,0,'forced-head-consumed',hit);
      }
      const eligible=roll.hit && !victim.terminal && (s.policies.pellets==='per-pellet'||!listened);
      if (eligible && sameShot) {fx.hit(roll,hit,recipient,fired,shockBullet);shot=triggeredShot();}
      if (roll.hit && hh && !hh.forced && snapshot && !consumed) {fx.set(hh,0,'next-hit-consumed',hit);consumed=true;}
      const amount=deterministic?shot.perProjectile:shot.grid[roll.cell];
      const cap=neg?(neg.marks??negotiatorMarkCap(neg.def,w.controls))-1:0;
      const markTargets=!neg?[]:group?group.live(actor.marks).slice(0,cap):
        neg.forced?targets.filter(t=>t!==victim && t.spawned && !t.terminal).slice(0,cap):
        [...marks.keys()].filter(id=>id!==victim.id).map(findTarget);
      if (disease && !disease.forced && eligible) infect(victim,{p:disease.p,base:p.volley,uid:disease.def.uid,origin:fired},1,hit);
      if (neg && !neg.forced && roll.critical && eligible)applyMark(victim,neg,hit);
      const afterburn=fx.find('afterburn');
      if (afterburn && eligible) {
        afterburn.marked??=new Map();
        afterburn.marked.set(victim,Math.min(afterburn.p[1],(afterburn.marked.get(victim)??0)+1));
        afterburn.snapshot=p.volley/p.pellets;afterburn.origin=fired;
      }
      const buddy=fx.find('camaraderie');
      if (buddy && eligible && fx.auto(buddy)) {
        const cap=buddy.p[3]+(fx.find('camaraderieChest')?.p[0]??0);
        if (victim.camaraderieUntil>q.now || targets.filter(t=>!t.terminal && t.camaraderieUntil>q.now).length<cap)
          victim.camaraderieUntil=q.now+seconds(buddy.p[0]);
      }
      if (specialBullet && eligible) {
        victim.bleedUntil=q.now+seconds(number(flags.bleedSeconds??0,'场景出血持续时间',0));
        const applied=emit('status.change',hit,{status:'bleed-applied',stacks:1,expiresUs:victim.bleedUntil,assumedDurationUs:victim.bleedUntil-q.now},victim);
        fx.event('statusApplied',applied);
      }
      if(eligible){
        const kinds=new Set(shockBullet?['shock']:[]);
        for(const r of fx.list)if(Object.hasOwn(onKillStatus,r.t) && (r.forced || (fx.auto(r) && r.killCount>=r.p[1]))){
          r.killCount=0;kinds.add(onKillStatus[r.t]);
        }
        for(const k of kinds){
          const durationUs=seconds(number(flags[k+'Seconds']??0,'场景状态持续时间',0));
          victim[k+'Until']=q.now+durationUs;
          const applied=emit('status.change',hit,{status:k+'-applied',stacks:1,expiresUs:q.now+durationUs,assumedDurationUs:durationUs},victim);
          if(k!=='pulse')fx.event('statusApplied',applied);
        }
      }
      if(directive && eligible && (statusAffected(flags,victim,q.now) || specialBullet)){
        victim.directiveUntil=q.now+seconds(directive.p[1]);emit('status.change',hit,{status:'directive-mark',expiresUs:victim.directiveUntil});
      }
      // A shared field has concrete recipients. Never fold virtual marks back into its primary.
      const weight=group && (!markTargets.length || victim.terminal)?0:transferWeight(neg,markTargets.length>0,shot,roll.critical);
      const split=actor?.split;
      const recipients=split && !victim.terminal && !victim.part?group.live(split.ids).filter(t=>!t.part):[];
      const share=recipients.length?1-split.rate:1;
      const expectedBasis=deterministic && weight ? expectedCritBasis(victim,shot,share) : 0;
      const resolved=damage(victim,amount*share,'weapon',hit,impact);
      for(const other of recipients) {
        const derived=emit('damage.derived',resolved,{fromDamageId:resolved.damageId,talentUid:split.uid},other,'candidate-equal-split');
        damage(other,amount*split.rate/recipients.length,'turmoil',derived);
      }
      const intent=fx.find('firmIntent');
      if (roll.hit && intent && p.pellets===1 && resolved.effective>0 && q.now>=intent.lockedUntil)
        intent.lockedUntil=q.now+seconds(intent.p[0]);
      // Both scripts listen for projectiles. Never feed a derived hit back to either listener.
      if (post.blossom?.rate && !victim.terminal) {
        const derived=emit('damage.derived',resolved,{damageSource:'blossom',fromDamageId:resolved.damageId,
          talentUid:post.blossom.uid,magazine},victim,'candidate-pre-hit-health-step');
        damage(victim,resolved.requested*post.blossom.rate,'blossom',derived);
      }
      if (echoChance && (deterministic || perkTriggers('echo',echoChance))) {
        const derived=emit('damage.derived',resolved,{damageSource:'echo',fromDamageId:resolved.damageId,magazine},victim);
        damage(victim,deterministic?amount*echoChance:amount,'echo',derived);
      }
      const healing=fx.find('caduceus');
      if(healing && eligible && roll.critical){
        const basis=s.policies.repairBasis==='effective'?resolved.effective:resolved.requested;
        emit('actor.armor',resolved,{talentUid:healing.def.uid,recipient:'player-and-allies',repairAmount:basis*healing.p[0],reason:'critical-repair'});
      }
      const primers=fx.find('primers');
      if(primers && eligible) {
        const shoulder=flags.shoulder??(primers.forced?'left':'right');check(['left','right'].includes(shoulder),'肩侧无效');
        const opposite=shoulder==='right'?'left':'right',p=primers.p;
        victim.primers??={left:0,right:0};
        const count=primers.forced?primers.max:victim.primers[opposite],factor=count>=p[5]?p[6]:1;
        victim.primers[opposite]=0;
        victim.primers[shoulder]=primers.forced?primers.max:Math.min(p[3],victim.primers[shoulder]+1);
        const primer=emit('status.change',resolved,{status:'primers',shoulder,stacks:victim.primers[shoulder],detonated:count},victim.repeat?victim:target);
        if(count && opposite==='right')damage(victim,w.panel.volley*count*p[0]*factor,'offensive-primers',primer);
        if(count && opposite==='left')emit('actor.armor',primer,{bonusFraction:p[1]*count*factor,expiresUs:q.now+seconds(p[2]),plateBonusCandidate:p[7]});
      }
      if (eligible && !sameShot) fx.hit(roll,hit,victim.repeat?victim:target,fired,shockBullet);
      if (eligible) listened=true;
      if (returned && eligible && roll.critical && perkTriggers('boomerang',returned.p[0])) {
        refund('boomerang',resolved);bonusRound=returned.p[1];
      }
      if (roll.hit && fx.find('bulletKing')) {
        refund('continuous-feed',resolved);
        if (++kingHits%fx.find('bulletKing').p[0]===0) emit('effect.state',resolved,{reason:'team-ammo-grant',amount:null});
      }
      if (weight) {
        const basis=deterministic ? expectedBasis : resolved[s.policies.transfer];
        transferMarks(neg,markTargets,victim,resolved,weight*basis);
      }
      if (roll.hit && primed && i===0) {
        for(const t of targets.filter(t=>t.spawned && !t.terminal && Math.abs(t.xM-victim.xM)<=binary.p[1])) {
          const splash=emit('damage.derived',resolved,{fromDamageId:resolved.damageId,damageType:'explosive'},t);
          damage(t,p.volley*binary.p[3],'binary-explosion',splash);
        }
        binaryStacks=0;
      }
    }
    fx.event('volley',fired,{hits:liveHits,victim});
    const hotshot=fx.find('hotshot');
    if(hotshot && w.category==='SniperRifle'){
      const qualifying=headAny;
      const grace=fx.find('hotshotPack')?.p[0]??0;
      if (qualifying) hotshot.misses=0;
      else hotshot.misses=(hotshot.misses??0)+1;
      hotshot.sequence=hotshot.forced?hotshot.max:qualifying?(hotshot.sequence??0)+1:
        hotshot.misses<=grace?hotshot.sequence??0:0;
      emit('effect.state',fired,{talentUid:hotshot.def.uid,reason:'consecutive-headshots',stacks:hotshot.sequence});
      if(hotshot.sequence>=2 && qualifying)emit('actor.armor',fired,{bonusFraction:hotshot.p[1],cap:hotshot.p[2]+(fx.find('hotshotChest')?.p[2]??0)});
      if(hotshot.sequence>=3 && qualifying){const before=c.ammo;addAmmo(c,c.capacity-before);emit('ammo.change',fired,{reason:'headshot-refill',before,after:c.ammo,delta:c.ammo-before});}
    }
    if (fx.find('bulletKing') && !hitAny)refund('continuous-feed',fired);
    const movement=fx.find('breatheFree');
    if(movement && fx.auto(movement) && movement.n)fx.set(movement,movement.n-1,'stack-spent',fired);
    if (binary) {
      if (binarySecond && hitAny && binaryFirst===victim && !primed) binaryStacks++;
      binaryFirst=binarySecond?null:hitAny?victim:'miss';
      if(!binary.forced)emit('effect.state',fired,{effectKey:'binary',talentUid:binary.def.uid,stacks:binaryStacks,reason:'trigger-pair'});
    }
    fireSince??=q.now;
    const strained=fx.find('strained');
    if(strained && fx.auto(strained)) fx.set(strained,Math.floor((q.now-fireSince)/seconds(strained.p[1])),'held-fire',fired);
    const nextPanel=panel(),spacing=60*SECOND/nextPanel.rpm;
    let interval=mode==='SemiAutoFireEvent'?Math.max(spacing,s.clickIntervalUs):spacing;
    if (mode==='BurstFireEvent') {
      burst=(burst+1)%mech.burstSize;
      const inner=Math.floor(60000/mech.burstRpm)*1000;
      interval=burst?inner:Math.max(inner,(Math.floor(60000/nextPanel.rpm)+1)*1000,s.clickIntervalUs);
    }
    if (binary && binaryFirst!==null)interval=Math.max(1,flags.releaseUs??Math.round(spacing));
    nextUs=q.now+Math.max(1,Math.round(interval));lastFired=q.now;chargeReady=false;
    if (!c.ammo || switchingUntil>q.now || victim.terminal && !targets.some(t=>t.spawned && !t.terminal)) fx.firing(false,fired);
    if (!c.ammo && s.autoReload && c.reserve!==0) {
      const slot=w.slot;
      q.at(q.now+Math.round(p.autoDelayMs*1000),4,()=>{if(w.slot===slot && !c.ammo && (group || select()))beginReload(fired);});
    } else arm();
  }
  fx.initialize();
  if (actor?.pandora) {
    const prior=number(actor.pandora.holstered,'此前收起时长',0);
    const elapsed=number(actor.pandora.elapsed,'已拔出时长',0);
    for(const r of fx.records.values()) {
      if(r.t!=='pandora' || !fx.auto(r)) continue;
      if(r.slot!==w.slot) r.holsteredAt=-seconds(prior);
      else if(prior>=r.p[1] && elapsed<r.p[5]) fx.set(r,1,'primed-draw',first,r.p[5]-elapsed);
    }
  }
  for (const t of targets) q.at(t.spawnUs,0,()=>{
    t.spawned=true;const spawn=emit('target.spawn',first,{origin:t.origin,pools:t.initial,source:t.source,nativeArmor:t.nativeArmor},t);
    primePlague(t,spawn);
    if(t===target)announceTaunt(t,spawn);
    if (!targets.some(o=>o!==t && o.spawned && o.wave===t.wave))emit('wave.transition',spawn,{wave:t.wave},t);
    if (select())arm();
  });
  for (const k of killSchedule(s)) q.at(k.timeUs,2,()=>{
    const ev=emit('external.kill',first,{head:!!k.head,critical:!!k.critical,owner:k.owner??'player',trajectory:'external-assumption'},target,'scripted-kill');
    if (!k.owner || k.owner==='player')fx.event('kill',ev,k);
  });
  for (const a of s.actions) q.at(a.timeUs,1,()=>{
    const ev=emit('actor.action',first,{action:a.type,trajectory:'scenario-input'});
    switch(a.type) {
    case 'fire':
      if(reload && !reload.swap && w.nativeMechanics?.reloadRounds>0 && clip().ammo){emit('status.change',ev,{status:'reload-interrupted'});reload=null;}
      held=true;arm();break;
    case 'stop':fx.firing(false,ev);held=false;fireTicket++;trigger=null;chargeReady=false;fireSince=null;burst=0;fx.event('stop',ev);break;
    case 'reload':beginReload(ev,true);break;
    case 'swap':{
      check(fighters.has(a.slot),'换枪目标未装备');if(a.slot===w.slot)break;
      if(reload)emit('status.change',ev,{status:'reload-interrupted'});
      if(reload?.swap)whiplashHolsteredAt=q.now;
      const previousSlot=w.slot,previousCategory=w.category,ticket=++swapTicket;
      fx.firing(false,ev);fx.event('holster',ev);
      reload=null;fireTicket++;trigger=null;burst=0;binaryFirst=null;binaryStacks=0;bonusRound=0;chargeReady=false;fireSince=null;
      w=fighters.get(a.slot);switchingUntil=q.now+integer(a.delayUs??s.switchUs,'换枪耗时')+w.startupUs;
      q.at(switchingUntil,2,()=>{if(swapTicket===ticket){
        detonateAfterburn(ev);
        fx.event('equip',ev,{previousSlot,previousCategory});
        for(const t of targets)primePlague(t,ev);
        if(target.spawned && !target.terminal)announceTaunt(target,ev);
      }});arm();break;
    }
    case 'target':check(choose(findTarget(a.id),true),'指定目标未出现或已经退出');arm();break;
    case 'distance':distance=a.value;break;
    case 'motion':flags.motion=a.value;break;
    case 'bonusArmor':flags.bonusArmor=a.value;break;
    case 'shieldHit':case 'shieldBreak':{
      const impact=emit('actor.damaged',ev,{part:'shield',broken:a.type==='shieldBreak',trajectory:'external-assumption'});
      fx.event(a.type,impact);break;
    }
    case 'suppress':case 'pickup':fx.event(a.type,ev,a);break;
    case 'condition':check(typeof a.key==='string','外部条件缺少名称');flags[a.key]=a.value;break;
    case 'armor':flags.armor=a.value;emit('actor.armor',ev,{fraction:a.value});break;
    case 'damaged':emit('actor.damaged',ev);fx.event('damaged',ev);break;
    case 'skill':case 'skillHit':emit('skill.action',ev,{phase:a.type,skillUid:a.uid??null});fx.event(a.type,ev);break;
    case 'vault':case 'coverMove':{
      fx.event(a.type,ev,a);
      const talent=fx.find('parkour');
      if(talent){const c=clip(),before=c.ammo,available=c.reserve==='unbounded'?Infinity:c.reserve;
        const count=Math.min(available,Math.max(0,c.capacity-before));addAmmo(c,count);if(c.reserve!=='unbounded')c.reserve-=count;
        emit('ammo.change',ev,{delta:count,before,after:c.ammo,reason:'parkour-reload'});
        emit('actor.armor',ev,{bonusFraction:talent.p[0],expiresUs:q.now+seconds(talent.p[1])});arm();}
      break;
    }
    case 'grenadeHit':{
      const d=fx.find('sledgehammer'),t=findTarget(a.id??target.id);
      check(t && t.spawned && !t.terminal,'手雷未命中有效目标');
      if(d){t.sledgeUntil=q.now+seconds(d.p[2]);emit('external.debuff',ev,{talentUid:d.def.uid,expiresUs:t.sledgeUntil},t);}
      break;
    }
    case 'status':case 'cover':case 'pulse':{
      flags[a.key??a.type]=a.value;
      const change=emit('status.change',ev,{status:a.key??a.type,value:a.value,source:a.source??'scene'});
      if(a.type==='status' && a.value && a.source==='player')fx.event('statusApplied',change);
      break;
    }
    case 'kill':{
      check(s.kills.mode==='manual','手动击杀动作需要手动击杀模式');
      const kill=emit('external.kill',ev,{trajectory:'external-assumption',owner:a.owner??'player',head:a.head??null,critical:a.critical??null});
      if(!a.owner || a.owner==='player')fx.event('kill',kill,a);
      break;
    }
    case 'mark':{
      const neg=fx.list.find(r=>r.t==='negotiator'),t=findTarget(a.id);
      check(neg && t?.spawned && !t.terminal,'标记目标或对应天赋不可用');
      if(neg.control.mode!=='off')applyMark(t,neg,ev);
      break;
    }
    case 'ammo':context.refill(ev,'external-grant',a.value);break;
    case 'weakpoint':fx.event(a.type,emit('weakpoint.trigger',ev),a);break;
    case 'trigger':fx.event('trigger',ev,a);break;
    default:emit(a.type==='weakpoint'?'weakpoint.trigger':'status.change',ev,{status:a.type,value:a.value??true});
    }
    fx.refreshConditions(ev);context.rateChanged();
  });
  const initialMods=modifiers();
  const initialPanel=panel(initialMods);
  const openingRound=roundBonuses(initialPanel,target);
  const openingShotFor=(victim,ratio)=>expectedBonus(
    adjustedShot(initialPanel,victim,initialMods,openingRound,undefined,ratio),bonusRate(initialMods));
  const initialShot=openingShotFor(target,target.armorRatioForBurst??target.armorRatio);
  const gridsForPool=ratio=>({
    cover:openingShotFor({...target,outOfCoverRatio:0},ratio).grid,
    ooc:openingShotFor({...target,outOfCoverRatio:1},ratio).grid,
  });
  const conditionalGrids={armor:gridsForPool(1),health:gridsForPool(0)};
  const clock=clockPolicy(initialPanel,s);
  let steady=staticMetrics(initialPanel,initialShot,clock);
  const ordinaryClock=['FullAutoFireEvent','SemiAutoFireEvent'].includes(initialPanel.mode);
  const dynamicClock=['throttle','umbra','breakingPoint','emplacement','coupler','hotshot','bulletKing','boomerang','lucky',
    'overflow','frenzy','fastHands','outsider','chatterbox','barrage','steadyHanded','salvage','onEmpty','pakhan','dreadEdict','exchange'];
  const fixedForParadox=['passive','itemCount','measured','boiling','optimist','glass','ranger','flatline'];
  const changingEffect=opening.controls.some(({control,def})=>control.mode!=='off' &&
    (dynamicClock.includes(def.adapter) || (!paradox && def.adapter==='measured') ||
     (paradox && control.mode!=='max' && !fixedForParadox.includes(def.adapter))));
  const fixedCycle=ordinaryClock && !(opening.nativeMechanics?.reloadRounds>0) && !opening.extraMechanisms?.whiplash &&
    !changingEffect && (paradox || !opening.prototypeAugments?.paradoxChance);
  // Evaluate static damage and cadence at the same pre-shot ammo state.
  // Each return visit contributes its damage AND its own shot interval.
  if(!fixedCycle){
    steady={...steady,theoreticalSustainedDps:null,perfectBodySustainedDps:null,basis:'non-repeating-magazine-or-special-clock'};
    if(!ordinaryClock)steady.burstDps=null;
  } else if(paradox) {
    const c=clip(),model=c.model,load=c.capacity,cycle=model.summary(load);
    const ends=new Set([model.limit]);
    for(const r of fx.list) {
      if(r.forced || r.control.mode==='off')continue;
      if(r.t==='measured')ends.add(Math.floor(w.panel.magazine/2));
      if(r.t==='boiling')ends.add(Math.floor(w.panel.magazine*r.p[0]));
      if(r.t==='optimist')for(let k=1;k*r.p[0]<1;k++)ends.add(Math.floor(w.panel.magazine*(1+1e-9-k*r.p[0])));
    }
    const interval=p=>Math.round(Math.max(60*SECOND/p.rpm,p.mode==='SemiAutoFireEvent'?s.clickIntervalUs:0));
    let first=1,shotMean=0,bodyMean=0,timeMean=0;
    for(const last of [...ends].filter(n=>n>0 && n<=model.limit).sort((a,b)=>a-b)){
      const share=model.shotShare(first,last,cycle);
      const mods=modifiers(last),p=panel(mods);
      const shot=expectedBonus(adjustedShot(p,target,mods,roundBonuses(p,target),undefined,target.armorRatioForBurst??target.armorRatio),bonusRate(mods));
      shotMean+=share*shot.perShot;bodyMean+=share*shot.perfectBodyPerShot;timeMean+=share*interval(p);
      first=last+1;
    }
    const empty=panel(modifiers(0)),emptyInterval=Math.round(60*SECOND/empty.rpm);
    const gap=Math.max(emptyInterval,clock.delayUs+Math.round(1000*empty.emptyReloadMs)+(s.postReloadUs??emptyInterval));
    timeMean+=(gap-interval(panel(modifiers(load))))/cycle.expectedShots;
    steady={...steady,theoreticalSustainedDps:shotMean*SECOND/timeMean,perfectBodySustainedDps:bodyMean*SECOND/timeMean,
      perMagazine:shotMean===0?0:shotMean*cycle.expectedShots,basis:'finite-magazine-occupation'};
  }
  if(group) {
    group.listeners.push({
      pause(){
        fireTicket++;trigger=null;fireSince=null;chargeReady=false;burst=0;
        fx.firing(false,first);
      },
      spawn(fresh){
        target=targets[0]=fresh;
        marks.clear();infection.clear();
        const spawn=emit('target.spawn',first,{origin:fresh.origin,pools:fresh.initial,respawn:fresh.respawns},fresh);
        primePlague(fresh,spawn);
        announceTaunt(fresh,spawn);
        arm();
      }
    });
    return {panel:initialPanel,shot:initialShot,steady};
  }
  q.run();
  const curves={theoretical:stepCurve(expected,'expectation.volley','expected'),requested:stepCurve(events,'damage.request','amount'),
    effective:stepCurve(events,'damage.resolved','effective')};
  const {stats,totals}=aggregateEvents(events);
  const deaths=deathRecords.sort((a,b)=>a.timeUs-b.timeUs || targetOrder.get(a.id)-targetOrder.get(b.id));
  const ttk=deaths.length?{status:deaths[0].exact?'killed':'candidate',timeUs:deaths[0].exact?deaths[0].takenUs:null,candidateUs:deaths[0].takenUs}:
    {status:targets.some(t=>t.limitation)?'unresolved':targets.some(t=>t.initial.health && t.initial.health!=='unbounded')?'censored':'not-applicable',timeUs:null};
  const approx=[...new Set([...fx.records.values()].filter(r=>r.control.mode!=='off').map(r=>r.def.reason))];
  return {schema:2,ruleset:RULESET,kind:'combat-trace',runId,build:catalog.build,datasetRevision:catalog.revision,combatRevision:catalog.combat.revision,
    scenarioRevision:runRevision,buildSpec:spec,scenario:s,weapon:opening,clock,shot:initialShot,conditionalGrids,static:steady,...(paradox && {paradox}),
    events,expected,curves,stats,totals,ttk,deaths,targets,
    effects:[...fx.records.values()].map(r=>({id:r.key,name:r.displayName??r.def.name,cap:r.max,history:r.history,mode:r.control.mode})),
    assumptions:{criticalHead:'historical-support',currentControlledFourGrid:0,policies:s.policies,clock:'nominal-rpm',
      ...(paradox && {paradox:deterministic?'finite-capacity equivalent cycles; immediate volley settlement':'bounded sampled volley; immediate settlement'}),
      random:deterministic?'expected pellet damage; deterministic fractional triggers':'paired-by-emitted-projectile; independent kill and talent streams',expectation:'direct hits conditional on this firing trajectory',
      listenerOrder:'candidate, not observed server order',approx,manualConditions:s.conditions,
      panelBaseline:opening.source==='panel'?{missingGroupDefault:0,known:opening.panelGroups}:null},
    windows:s.windows.map(v=>windowDps(curves,...v)),average:windowDps(curves,0,s.durationUs)};
}
