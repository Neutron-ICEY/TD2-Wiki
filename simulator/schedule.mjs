import {check,integer,number} from './contracts.mjs';
import {scenarioSpec} from './timeline.mjs';
import {randomStream} from './damage.mjs';

const actions=new Set(['fire','stop','reload','swap','target','distance','condition','skill','skillHit','damaged','armor',
  'status','pulse','kill','weakpoint','pickup','vault','coverMove','grenadeHit','cover','mark','ammo','trigger','shieldHit','shieldBreak','motion','suppress','bonusArmor']);
export function combatScenario(input) {
  const {actions:commands=[],kills={mode:'entity'},policies={},switchUs=0,windowUs=1_000_000,team=[],conditions={},...base}=input;
  const scene=scenarioSpec(base);
  integer(scene.durationUs,'最长 10 分钟',1,600_000_000);
  integer(switchUs,'切换耗时',0);
  integer(windowUs,'滑动窗口',1);
  check(Array.isArray(commands) && commands.length<=5000,'操作日程过长');
  for (const a of commands) {
    check(actions.has(a.type),'未知操作 '+a.type);integer(a.timeUs,'操作时间');
    if (a.type==='distance') number(a.value,'距离',0);
    if (a.type==='ammo') integer(a.value,'弹药数量',0,10000);
    if (a.type==='armor') number(a.value,'自身装甲比例',0,1);
    if (a.type==='bonusArmor') number(a.value,'加成装甲比例',0);
    if (a.type==='motion') check(['stationary','move','sprint'].includes(a.value),'移动状态无效');
  }
  check(Array.isArray(team) && team.length<=32,'队友效果过多');
  for (const e of team) {
    check(typeof e.source==='string' && e.source && typeof e.uid==='string','队友效果缺少来源');
    integer(e.startUs,'效果开始');integer(e.endUs,'效果结束',e.startUs+1);
    number(e.distanceM??0,'队友距受益者',0);number(e.radiusM??0,'作用半径',0);
    if(e.enemyDistanceM!==undefined)number(e.enemyDistanceM,'队友距目标',0);
    if(e.hitDistanceM!==undefined)number(e.hitDistanceM,'队友命中距离',0);
    check(['player','target'].includes(e.recipient),'队友受益对象无效');
  }
  const members=scene.target.kind==='entities'?scene.target.members:[scene.target];
  const crossing=Array.isArray(members) && members.some(t=>t.kind==='npc-preset')?'target-default':'stop-unknown';
  const p={trigger:'next-shot',pellets:'per-pellet',reload:'snapshot-start',crossing,
    lethal:'requested',transfer:'requested',teamBands:'strongest',pummelKill:'weapon',repairBasis:'effective',random:'sampled',...policies};
  for (const [k,values] of Object.entries({trigger:['next-shot','trigger-shot'],pellets:['per-pellet','per-volley'],
    random:['sampled','expected'],reload:['snapshot-start','dynamic-progress'],crossing:['target-default','stop-unknown','discard','carry-request'],
    lethal:['requested','effective'],transfer:['requested','effective'],teamBands:['strongest','different-ranges'],pummelKill:['weapon','body'],repairBasis:['requested','effective']})) check(values.includes(p[k]),'未知时序策略 '+k);
  check(['entity','none','fixed','random','manual'].includes(kills.mode),'未知击杀来源');
  if (['fixed','random'].includes(kills.mode)) {
    integer(kills.firstUs,'首次击杀时间');integer(kills.intervalUs,'平均击杀间隔',1);
    check(scene.durationUs/kills.intervalUs<5000,'击杀事件规模超过限制');
  }
  if (kills.mode==='manual') {
    check(Array.isArray(kills.times) && kills.times.length<=5000,'手动击杀时间线无效');
    for (const k of kills.times) integer(k.timeUs,'手动击杀时间');
  }
  return {...scene,actions:commands,kills,policies:p,switchUs,windowUs,team,conditions};
}
export function killSchedule(scene) {
  const k=scene.kills;
  if (k.mode==='manual') return k.times;
  if (!['random','fixed'].includes(k.mode)) return [];
  const random=randomStream(scene.seed^0x4b19e73c);
  const result=[];
  for (let timeUs=k.firstUs;timeUs<scene.durationUs;) {
    check(result.length<10000,'击杀事件规模超过限制');
    result.push({timeUs,...k.tags});
    const delta=k.mode==='fixed' || scene.policies.random==='expected'?k.intervalUs:Math.max(1,Math.round(-Math.log(1-random())*k.intervalUs));
    timeUs+=delta;
  }
  return result;
}
// Stable min-heap. At equal times player/expiry events precede reload, periodic damage and discharge.
export class Schedule {
  constructor(end) {this.end=end;this.heap=[];this.serial=0;this.now=0;}
  before(a,b) {return a.time<b.time || (a.time===b.time && (a.priority<b.priority || a.priority===b.priority && a.id<b.id));}
  at(time,priority,fn) {
    integer(time,'事件时间',this.now);
    if (time>=this.end) return;
    check(this.serial<150000,'模拟事件规模超过限制，请缩短时长');
    const e={time,priority,fn,id:this.serial++}, h=this.heap;
    let i=h.length;
    h.push(e);
    while (i>0) {
      const parent=(i-1)>>1;
      if (!this.before(e,h[parent])) break;
      h[i]=h[parent];i=parent;
    }
    h[i]=e;
  }
  run() {
    const h=this.heap;
    while (h.length) {
      const e=h[0],last=h.pop();
      if (h.length) {
        let i=0;
        while (2*i+1<h.length) {
          let c=2*i+1;
          if (c+1<h.length && this.before(h[c+1],h[c])) c++;
          if (!this.before(h[c],last)) break;
          h[i]=h[c];i=c;
        }
        h[i]=last;
      }
      this.now=e.time;e.fn();
    }
  }
}
