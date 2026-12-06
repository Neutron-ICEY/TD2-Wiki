import {check,integer,number,Unsupported} from './contracts.mjs';
import {ratioAmounts,targetProfile} from './target.mjs';

const roleOrder=['None','Veteran','Elite','Named'];
const representativeNames={hunter:'猎人'};
export function representativeNpcs(catalog,difficulty=4) {
  return Object.entries(catalog.combat.representatives).map(([archetype,{uid,profiles,legendaryNamed}])=>({
    archetype,uid,name:representativeNames[archetype] ?? catalog.combat.npcs[uid].name,
    validRoles:roleOrder.filter(role=>Object.hasOwn(profiles,role) && !(difficulty===5 && role==='Named' && legendaryNamed===null)),
  }));
}
export function representativeNpc(catalog,{archetype,role,difficulty=4,party=1,escalationTier=0,level=40}) {
  const preset=representativeNpcs(catalog,difficulty).find(row=>row.archetype===archetype);
  const entry=catalog.combat.representatives[archetype];
  const named=difficulty===5 && role==='Named' ? entry?.legendaryNamed : undefined;
  // Archived catalogs predate the White Tusk binding. A null binding in a current catalog is an unavailable target.
  if (named===null) throw new Unsupported([preset.name+'缺少可核实的白牙标准具名原型']);
  check(preset && preset.validRoles.includes(role),'无效的代表 NPC 或阶级 role');
  check(level===40,'代表 NPC 等级必须为 40');
  integer(difficulty,'difficulty',1,6);integer(party,'party',1,4);integer(escalationTier,'escalationTier',0,4);
  const {profiles,targetScaling}=catalog.combat;
  const legProfile=difficulty===5 ? (named?.profile ?? entry.legendaryProfiles?.[role]) : undefined;
  const pair=profiles[legProfile ?? entry.profiles[role]].cases[[level,difficulty,party].join('/')];
  const scale=difficulty===4?targetScaling.escalation[escalationTier]:1;
  const health=pair[0]*scale,nativeArmor=pair[1]*scale,mechanical=archetype==='bigdog';
  const plated=mechanical || archetype==='tank';
  const ordinaryArmor=plated?0:nativeArmor,ratio=targetScaling.plateHealthRatio[role];
  const uid = named?.uid ?? (legProfile && entry.legendaryUid) ?? preset.uid;
  return {...preset,uid,role,health,nativeArmor,ordinaryArmor,part:plated?health*ratio:0,
    armorRatioForBurst:ordinaryArmor/(ordinaryArmor+health),headEligible:!mechanical,mechanical,
    plateNote:plated?(mechanical?'躯干甲':'头盔')+'按单块建模，耐久为最大生命的 '+ratio+' 倍。':null};
}

export function npcProjection(catalog,spec) {
  const npc=catalog.combat.npcs[spec.uid];
  check(npc && ['ordinary','special-routing'].includes(npc.group),'此 NPC 未开放战斗投影');
  const key=[spec.level??40,spec.difficulty??4,spec.party??1].join('/');
  const pair=catalog.combat.profiles[npc.profile]?.cases[key];
  if (!pair) throw new Unsupported([npc.name+' 缺少所选成长条件']);
  check(spec.route==='health-only','需明确选择 NPC 生命池候选路由');
  return {health:pair[0],nativeArmor:pair[1],name:npc.name,source:npc.source,parts:npc.parts,
    limitation:'仅扣除原生生命。普通白甲、部件路由和死亡锁未验证，精确 TTK 未开放。'};
}
function pool(value,label) {
  if (value==='unbounded') return value;
  return number(value??0,label,0);
}
export function encounter(catalog,scenario) {
  const input=scenario.target;
  let members=input.kind==='entities'?input.members:[input];
  check(Array.isArray(members) && members.length>0 && members.length<=96,'目标数量应为 1–96');
  const ids=new Set();
  const targets=members.map((m,i)=>{
    let health=0,armor=0,part=0,source=null,nativeArmor=null,limitation=null;
    let preset,armorRatio;
    if (m.kind==='invincible') {
      armorRatio=number(m.armorRatio,'armorRatio',0,1);
      check(!m.immune && !m.resistance,'比例靶须接受全部请求伤害');
      if (armorRatio<1) health='unbounded';
      if (armorRatio>0) armor='unbounded';
    } else if (m.kind==='npc-preset') {
      preset=representativeNpc(catalog,m);
      ({health,ordinaryArmor:armor,part,nativeArmor}=preset);
      // A burst benchmark keeps the selected NPC's opening helmet and weighted pools for every shot.
      if (m.fixedForBurst===true) armorRatio=preset.armorRatioForBurst;
      source=catalog.combat.npcs[preset.uid].source;
      limitation=preset.plateNote;
    } else if (m.kind==='npc') {
      const info=npcProjection(catalog,m);
      ({health,source,nativeArmor,limitation}=info);
    } else if ('pool' in m) {
      const standard=targetProfile({id:m.id,pool:m.pool,capacity:m.capacity,origin:m.origin,
        outOfCover:m.outOfCover,critEligible:m.critEligible,headEligible:m.headEligible});
      if (standard.pool==='health') health=standard.capacity;else armor=standard.capacity;
    } else {
      health=pool(m.health,'生命');armor=pool(m.armor,'普通装甲');part=pool(m.part,'部件耐久');
    }
    check(health || armor || part,'目标至少需要一个承伤池');
    const id=m.id??('target-'+i);
    check(typeof id==='string' && !ids.has(id),'目标实例 ID 重复或无效');ids.add(id);
    return {...preset,id,uid:preset?.uid??m.uid??null,name:m.name??preset?.name??id,origin:m.kind??m.origin??'custom',health,ordinaryArmor:armor,part,
      ...(armorRatio!==undefined && {armorRatio,capacity:'unbounded'}),
      ...(preset?.archetype==='tank' && {helmetBlocksForcedHead:true}),
      initial:{health,ordinaryArmor:armor,part},source,nativeArmor,limitation,
      spawnUs:integer(m.spawnUs??0,'出现时间'),wave:m.wave??1,xM:number(m.xM??0,'实体位置'),
      immune:!!m.immune,resistance:number(m.resistance??0,'抗性',0,1),bodyMultiplier:number(m.bodyMultiplier??1,'部位倍率',0),
      mechanical:preset?.mechanical??(m.mechanical===true),aimsAtPlayer:m.aimsAtPlayer!==false,
      critEligible:m.critEligible!==false,headEligible:preset?.headEligible??(m.headEligible!==false),outOfCover:m.outOfCover===true,
      ...(m.outOfCoverRatio!==undefined && {outOfCoverRatio:number(m.outOfCoverRatio,'掩体外比例',0,1)}),
      repeat:m.repeat===true,respawns:0,dead:false,terminal:false,deathUs:null,firstHitUs:null,spawned:false};
  });
  return targets;
}
export function activePool(t) {
  if (t.armorRatio!==undefined) return 'ratio';
  if (t.part) return 'part';
  if (t.ordinaryArmor) return 'ordinaryArmor';
  return 'health';
}
export function hitProfile(t,forceHead=false) {
  return {pool:activePool(t),armorRatio:t.armorRatio,headEligible:(forceHead || t.headEligible) && !(t.helmetBlocksForcedHead && t.part),
    critEligible:t.critEligible,outOfCover:t.outOfCover,
    ...(t.outOfCoverRatio!==undefined && {outOfCoverRatio:t.outOfCoverRatio})};
}
// The candidate carry route keeps the original request's units. It does not apply another pool's multiplier twice.
export function settle(t,requested,timeUs,route) {
  const pool=activePool(t), before=pool==='ratio'?'unbounded':t[pool];
  const result={requested,effective:0,overkill:0,rejected:0,undetermined:0,health:0,ordinaryArmor:0,part:0,
    pool,before,after:before,changes:[],transition:null,virtual:before==='unbounded'};
  if (t.terminal || !t.spawned || t.immune) {result.rejected=requested;return result;}
  t.firstHitUs??=timeUs;
  if (pool==='ratio') {
    result.effective=requested;
    Object.assign(result,ratioAmounts(requested,t.armorRatio));
    for (const key of ['ordinaryArmor','health']) {
      if (result[key]) result.changes.push({pool:key,before,after:before,effective:result[key],virtual:true});
    }
    return result;
  }
  result.rejected=requested*t.resistance;
  let left=requested-result.rejected;
  for (const key of ['part','ordinaryArmor','health']) {
    const capacity=t[key];
    if (!capacity || left<=0) continue;
    const value=capacity==='unbounded'?left:Math.min(capacity,left);
    if (capacity!=='unbounded') t[key]-=value;
    result.changes.push({pool:key,before:capacity,after:t[key],effective:value,virtual:capacity==='unbounded'});
    result[key]+=value;result.effective+=value;left-=value;
    if (left>0 && (t.part || t.ordinaryArmor || t.health)) {
      t.limitation??='跨池候选路由 · '+route;
      if (route!=='carry-request') {
        if (route==='stop-unknown') {result.undetermined+=left;t.terminal=true;}
        else result.overkill+=left;
        left=0;
      }
    }
  }
  result.overkill+=left;result.after=t[pool];
  if (!t.part && !t.ordinaryArmor && !t.health) {
    t.terminal=true;
    if (t.initial.health) {t.dead=true;t.deathUs=timeUs;result.transition='dead';}
    else result.transition='depleted';
  }
  return result;
}
