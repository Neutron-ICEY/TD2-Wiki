import {check,integer,number,keys} from './contracts.mjs';
import {WeaponEffects,weaponStackLimit} from './weapon-effects.mjs';

const sec=x=>Math.round(x*1_000_000);
const inAllyRange=(flags,radius)=>Math.min(flags.allyDistanceM??Infinity,flags.skillObjectDistanceM??Infinity)<=radius;
export const onKillStatus={thunder:'shock',flatline:'pulse',eyeless:'blind',ignited:'burn',sadist:'bleed',immobilize:'ensnare',addle:'confuse'};
const impairments=['bleed','shock','burn','blind','confuse','ensnare','poison','disrupt'];
export function statusAffected(flags,target,timeUs) {
  return !!flags.status || impairments.some(k=>flags[k] || target[k+'Until']>timeUs);
}
const stackTypes=new Set(['throttle','hunterFury','breakingPoint','umbra','apexProtocol','striker','obliterate','fastHands','breadbasket','strained','focus','rifleman','overwhelm','pumped','breatheFree','intimidate','standGround','backfire','stabilize','unstoppable']);
const parameterFields={auto:[],max:[],off:[],always:[],full:[],fixed:['stacks'],initial:['stacks'],coverage:['fraction','denominator','distribution','periodUs'],
  start:['timeUs'],manual:['intervals']};
function strategy(control,maximum,end,adapter) {
  const fields=adapter==='negotiator' && ['auto','max'].includes(control.mode)?['marks']:parameterFields[control.mode];
  keys(control,['uid','mode',...fields],'天赋策略');
  if (['fixed','initial'].includes(control.mode)) integer(control.stacks,'初始或固定层数',0,maximum);
  let spans=[];
  if (control.mode==='start') spans=[[integer(control.timeUs,'手动启动时间'),end]];
  if (control.mode==='manual') {
    check(Array.isArray(control.intervals) && control.intervals.length<=1000,'手动区间无效');
    let last=0;
    for (const [a,b] of control.intervals) {integer(a,'区间开始',last);last=integer(b,'区间结束',a+1);spans.push([a,b]);}
  }
  if (control.mode==='coverage') {
    check(control.denominator==='combat-time','覆盖率分母应为完整场景时长');
    check(['front','back','periodic'].includes(control.distribution),'覆盖率必须指定分布');
    const f=number(control.fraction,'覆盖率',0,1), length=Math.round(end*f);
    if (control.distribution==='front') spans=[[0,length]];
    else if (control.distribution==='back') spans=[[end-length,end]];
    else {
      const period=integer(control.periodUs??1_000_000,'覆盖周期',1000);
      check(end/period<=3000,'覆盖区间过多');
      let allocated=0;
      for (let a=0;a<end;a+=period) {
        const stop=Math.min(end,a+period),through=Math.round(stop*f);
        spans.push([a,a+through-allocated]);allocated=through;
      }
    }
  }
  return spans.filter(([a,b])=>b>a);
}

export class Effects {
  constructor(context,fighters) {
    this.ctx=context;this.records=new Map();this.forSlot=new Map();this.armorUntil=new Map();
    this.weapons=new WeaponEffects(this);
    for (const fighter of fighters.values()) {
      const list=[];
      for (const {def,control} of fighter.controls) {
        const weaponScoped=fighter.weaponTalentUid!==undefined ? fighter.weaponTalentUid===def.uid :
          fighter.native && ((context.catalog.combat.grants[fighter.uid]?.[fighter.native.quality+'Fixed']??[]).includes(def.uid) ||
            context.spec.weapons?.[fighter.slot]?.talent===def.uid);
        const key=(weaponScoped?fighter.slot:'/gear')+'/'+def.uid;
        let r=this.records.get(key);
        if (!r) {
          const p=def.params, t=def.adapter;
          let max=1;
          const support = type => fighter.controls.find(c => c.def.adapter === type && c.control.mode !== 'off')?.def.params;
          if (t==='throttle') max=p[0]+(support('throttleChest')?.[0]??0);
          if (t==='hunterFury') max=p[5];
          if (t==='breakingPoint') max=fighter.panel.magazine;
          if (t==='umbra') max=p[1]+(support('umbraChest')?.[4]??0);
          if (t==='apexProtocol') max=p[3];
          if (t==='camaraderie') max=p[2];
          if (t==='adaptation') max=p[0];
          if (t==='virtuoso') max=p[7]+(support('virtuosoPack')?.[1]??0);
          if (t==='redMoon') max=control.mode==='max'?5:p[9];
          if (t==='striker') max=p[1]+(fighter.controls.find(c=>c.def.adapter==='strikerChest' && c.control.mode!=='off')?.def.params[4]??0);
          if (t==='heartbreaker') max=p[3]+(fighter.controls.find(c=>c.def.adapter==='heartbreakerChest' && c.control.mode!=='off')?.def.params[2]??0);
          if (t==='negotiator') max=p[4];
          if (t==='optimist') max=Math.floor((1-1/fighter.panel.magazine+1e-9)/p[0]);
          if (t==='hotshot') max=3;
          if (t==='binary') max=p[0];
          if (t==='primers') max=p[3];
          if (t==='plague') max=p[2];
          if (t==='strega') max=p[2];
          if (t==='scorpio') max=p[4];
          if (t==='bond') max=2;
          if (t==='mosquito') max=p[0];
          if (['obliterate','breadbasket','strained','rifleman'].includes(t)) max=p[2];
          if (t==='focus') max=Math.round(p[1]/p[0]);
          if (t==='fastHands') max=p[1];
          if (t==='memento') max=p[9];
          if (t==='breatheFree') max=fighter.panel.magazine;
          if (t==='capacitor') max=p[0];
          if (t==='actumEst'||t==='standGround') max=p[1];
          if (['intimidate','pumped','overwhelm'].includes(t)) max=p[2];
          if (t==='unstoppable') max=p[2];
          if (t==='liberty') max=p[0];
          if (t==='steadyHanded') max=p[1];
          if (['backfire','chatterbox','stabilize'].includes(t)) max=t==='stabilize'?Math.round(p[1]/p[0]):p[2];
          if (t==='brazen') max=fighter.panel.pellets;
          max=weaponStackLimit(t,p,fighter)??max;
          const spans=strategy(control,max,context.scene.durationUs,t);
          r={key,def,t,p,max,control,forced:control.mode==='max' && def.hasDynamicState,n:0,token:0,expiresUs:null,snapshot:0,extra:0,lockedUntil:0,spans,history:[],slot:weaponScoped?fighter.slot:null};
          if (t==='negotiator') r.marks=control.marks??null;
          this.records.set(key,r);
        }
        list.push(r);
      }
      this.forSlot.set(fighter.slot,list);
    }
  }
  get list() {return this.forSlot.get(this.ctx.fighter().slot);}
  find(type) {return this.list.find(r=>r.t===type && r.control.mode!=='off');}
  auto(r) {return ['auto','initial'].includes(r.control.mode) || (r.control.mode==='max' && !r.forced);}
  cores() {
    const w=this.ctx.fighter();
    const cores=w.source==='loadout'?w.cores:this.ctx.flags.cores??w.cores;
    for (const color of ['red','blue','yellow']) integer(cores[color],color+' 核心数',0,8);
    return cores;
  }
  hasBonusArmor() {
    const memento=this.find('memento');
    return this.ctx.flags.bonusArmor>0 || this.armorUntil.size>0 || this.find('protector')?.forced ||
      this.find('heartbreaker')?.n>0 || (memento?.forced && this.cores().blue>0);
  }
  grantArmor(r,parent,fraction,duration) {
    if (!fraction) return;
    const end=this.ctx.queue.now+sec(duration);
    this.armorUntil.set(r.key,end);
    const e=this.ctx.emit('actor.armor',parent,{talentUid:r.def.uid,bonusFraction:fraction,expiresUs:end});
    this.ctx.queue.at(end,1,()=>{
      if(this.armorUntil.get(r.key)!==end)return;
      this.armorUntil.delete(r.key);
      const expired=this.ctx.emit('actor.armor',e,{talentUid:r.def.uid,bonusFraction:0,reason:'expired'});
      this.refreshConditions(expired);
    });
  }
  refreshConditions(parent=null) {
    const {flags}=this.ctx;
    for (const r of this.list) {
      if(!this.auto(r))continue;
      if (r.t==='emplacement') {
        const still=(flags.motion??'stationary')==='stationary';
        if (still!==r.still) {
          r.still=still;
          const token=(r.stanceToken??0)+1;r.stanceToken=token;
          if (!still) this.set(r,0,'moved',parent);
          else this.ctx.queue.at(this.ctx.queue.now+sec(r.p[1]),2,()=>{
            if (r.stanceToken===token) this.set(r,1,'stationary',parent);
          });
        }
      }
      if(r.t==='standGround') {
        const moving=(flags.motion??'stationary')!=='stationary';
        if(moving && !r.wasMoving && r.n) r.movementGateUntil=this.ctx.queue.now+sec(r.p[2]);
        r.wasMoving=moving;
      }
      if(r.t==='intimidate' && !this.hasBonusArmor()) this.set(r,0,'bonus-armor-lost',parent);
      if(r.t==='composure' || r.t==='braced') this.set(r,flags.cover?1:0,'cover',parent);
      if(r.t==='streamline') this.set(r,flags.skillsOnCooldown?0:1,'skill-cooldowns',parent);
      if(r.t==='overwatch' && Boolean(flags.cover)!==Boolean(r.inCover)){
        r.inCover=Boolean(flags.cover);
        const token=(r.coverToken??0)+1;r.coverToken=token;
        if(r.inCover) this.ctx.queue.at(this.ctx.queue.now+sec(r.p[0]),2,()=>{
          if(r.coverToken===token)this.set(r,1,'held-cover',parent);
        });
        else this.set(r,0,'left-cover',parent);
      }
      if(r.t==='spotter') this.set(r,flags.pulse?1:0,'pulse',parent);
      if(r.t==='bond') {
        const ally=flags.allyDistanceM!=null && flags.allyDistanceM<=r.p[0];
        const skill=flags.skillObjectDistanceM!=null && flags.skillObjectDistanceM<=r.p[0];
        this.set(r,ally?2:skill?1:0,'bond-range',parent);
      }
      if(r.t==='companion') this.set(r,inAllyRange(flags,r.p[0])?1:0,'ally-range',parent);
      if(r.t==='future') this.set(r,flags.armor===1?1:0,'full-armor',parent);
    }
  }
  set(r,n,why,parent=null,duration=0) {
    if (r.forced) {n=r.max;duration=0;}
    n=Math.max(0,Math.min(r.max,n));
    const preserveExpiry=duration==='preserve' && n>0;
    if (r.n!==n || (!preserveExpiry && duration>0)) {
      r.n=n;
      const e=this.ctx.emit('effect.state',parent,{talentUid:r.def.uid,effectKey:r.key,stacks:n,reason:why});
      r.history.push([this.ctx.queue.now,n]);
      if (!preserveExpiry) {
        const token=++r.token;
        r.expiresUs=duration && n>0?this.ctx.queue.now+sec(duration):null;
        if (r.expiresUs!==null) this.ctx.queue.at(r.expiresUs,1,()=>{
          if (token===r.token) this.set(r,0,'expired',e);
        });
      }
      this.ctx.rateChanged?.();
      return e;
    }
    return parent;
  }
  firing(active, parent) {
    const r = this.find('throttle');
    if (!r || !this.auto(r) || Boolean(r.firing) === active) return;
    r.firing = active;
    const generation = (r.phaseGeneration ?? 0) + 1;
    r.phaseGeneration = generation;
    const q = this.ctx.queue;
    const tick = () => {
      if (r.phaseGeneration !== generation) return;
      this.set(r, r.n + (active ? r.p[4] : -r.p[3]), active ? 'firing-tick' : 'stopped-decay', parent);
      if (active ? r.n < r.max : r.n > 0) q.at(q.now + 1_000_000, 2, tick);
    };
    if (active) tick();
    else if (r.n) q.at(q.now + 1_000_000, 2, tick);
  }
  initialize() {
    const q=this.ctx.queue;
    for (const r of this.records.values()) {
      const {mode}=r.control;
      if (mode==='off') continue;
      if (r.forced) {
        const ev=this.set(r,r.max,'initial-max');
        const {t,p}=r;
        if(t==='spike' || t==='reformation' || t==='capacitor')this.ctx.emit('status.change',ev,{
          talentUid:r.def.uid,status:t==='reformation'?'skill-repair':'skill-damage',value:t==='capacitor'?r.n*p[1]:p[0]});
        if(t==='protector'){
          this.ctx.emit('actor.armor',ev,{talentUid:r.def.uid,bonusFraction:p[0]});
          this.ctx.emit('external.buff',ev,{talentUid:r.def.uid,recipient:'allies',bonusArmorFraction:p[1]});
        }
        if(t==='memento') {
          const cores=this.cores();
          this.ctx.emit('status.change',ev,{talentUid:r.def.uid,status:'trophy-buffs',shortWeaponDamage:p[0]*cores.red,
            skillEfficiency:p[2]*cores.yellow,longSkillEfficiency:p[7]*r.n,armorRegen:p[6]*r.n,bonusFraction:p[1]*cores.blue});
        }
        if(t==='heartbreaker')this.ctx.emit('actor.armor',ev,{talentUid:r.def.uid,
          bonusFraction:r.n*(p[1]+(this.find('heartbreakerPack')?.p[2]??0))});
      } else if (['always','full','fixed','initial'].includes(mode)) {
        const n=mode==='always'?1:mode==='full'?r.max:r.control.stacks;
        this.set(r,n,'initial-'+mode,null,mode==='initial'&&['obliterate','rifleman'].includes(r.t)?r.p[1]:0);
      } else if (mode==='auto' && r.t==='vigilance') this.set(r,1,'initial-condition');
      for (const [a,b] of r.spans) {
        q.at(a,1,()=>this.set(r,stackTypes.has(r.t)?r.max:1,'scenario-begin'));
        q.at(b,1,()=>this.set(r,0,'scenario-end'));
      }
      if (r.t==='camaraderie' && this.auto(r)) {
        const tick=()=>{this.set(r,r.n-r.p[4],'decay');q.at(q.now+sec(r.p[5]),2,tick);};
        q.at(sec(r.p[5]),2,tick);
      }
      if (r.t==='umbra' && this.auto(r)) {
        const tick=()=>{
          const flags=this.ctx.flags;
          const delta=flags.cover?r.p[0]+(this.find('umbraChest')?.p[5]??0):-(flags.motion==='sprint'?r.p[5]:r.p[4]);
          this.set(r,r.n+delta,'cover-stacks');q.at(q.now+1_000_000,2,tick);
        };
        q.at(1_000_000,2,tick);
      }
      if (r.t==='redMoon' && this.auto(r)) {
        const phase=()=>{this.set(r,r.n%r.max+1,'moon-phase');q.at(q.now+sec(r.p[0]),2,phase);};
        phase();
      }
      if (r.t==='striker' && this.auto(r)) {
        const tick=()=>{
          const chest=this.find('strikerChest');
          const loss=r.n>150 && chest?chest.p[3]:r.n>100 && chest?chest.p[2]:r.n>50?r.p[3]:r.p[2];
          this.set(r,r.n-loss,'decay');q.at(q.now+1_000_000,2,tick);
        };
        q.at(1_000_000,2,tick);
      }
      if (r.t==='focus' && this.auto(r)) {
        const tick=()=>{this.set(r,this.ctx.flags.scoped?r.n+1:0,'qualified-scope');q.at(q.now+1_000_000,2,tick);};
        q.at(1_000_000,2,tick);
      }
      if (r.t==='heartbreaker' && this.auto(r)) {
        const tick=()=>{this.set(r,r.n-r.p[4],'decay');this.refreshConditions();q.at(q.now+1_000_000,2,tick);};
        q.at(1_000_000,2,tick);
      }
      if (['breatheFree','standGround','intimidate'].includes(r.t) && this.auto(r)) {
        const interval=r.t==='intimidate'?sec(r.def.periodSeconds):1_000_000;
        const tick=()=>{
          if (this.list.includes(r)) {
            const moving=this.ctx.flags.motion??'stationary';
            if (r.t==='intimidate') this.set(r,this.hasBonusArmor()?r.n+1:0,'bonus-armor-check');
            if (r.t==='breatheFree' && moving!=='stationary') this.set(r,r.n+r.p[moving==='sprint'?1:0],'movement');
            if (r.t==='standGround' && moving==='stationary' && q.now>=(r.movementGateUntil??0)) this.set(r,r.n+1,'stationary',null,r.p[2]);
          }
          q.at(q.now+interval,2,tick);
        };
        q.at(interval,2,tick);
      }
      if(r.t==='glass') this.set(r,1,'equipped');
    }
    this.refreshConditions();
  }
  adaptationStack(r, blue, parent) {
    r.blue=(r.blue??0)+(blue?1:0);
    this.set(r,r.n+1,blue?'incoming-stack':'outgoing-stack',parent);
    if (r.n===r.max) {
      r.converted=r.blue*r.p[2];
      r.blue=0;this.set(r,0,'convert-stacks',parent);
    }
  }
  hit(hit,ev,victim,volley,shockBullet) {
    for (const r of this.list) {
      if (r.t==='heartbreaker' && r.control.mode!=='off') {
        if (hit.head) this.weapons.status(victim,r,'pulse',r.p[0],ev);
        if (this.auto(r) && r.lastPulsedVolley!==volley && (this.ctx.flags.pulse || victim.pulseUntil>this.ctx.queue.now || this.ctx.teamPulse(victim))) {
          r.lastPulsedVolley=volley;
          this.set(r,r.n+1,'pulsed-hit',ev);
          this.ctx.emit('actor.armor',ev,{talentUid:r.def.uid,bonusFraction:r.n*(r.p[1]+(this.find('heartbreakerPack')?.p[2]??0))});
        }
        continue;
      }
      if (r.forced && r.t==='ironLung') this.weapons.event(r,'hit',ev,hit,victim);
      if (!this.auto(r) && !(r.forced && ['steadyHanded','liberty'].includes(r.t))) continue;
      const p=r.p;
      this.weapons.event(r,'hit',ev,hit,victim);
      if (r.t==='adaptation') {
        r.hits=((r.hits??0)+1)%p[5];
        if (!r.hits) this.adaptationStack(r,false,ev);
      }
      if (r.t==='ridgeway' && this.ctx.distance()<=p[0]) this.weapons.status(victim,r,'bleed',this.ctx.flags.bleedSeconds??0,ev);
      if (r.t==='patriot') {
        const period=sec(p[0]+(this.find('patriotChest')?.p[0]??0));
        if (Math.floor(this.ctx.queue.now/period)%3===0 && !victim.redFlag) {
          victim.redFlag=true;this.ctx.emit('status.change',ev,{status:'red-flag',talentUid:r.def.uid,stacks:1},victim);
        }
      }
      if (r.t==='trauma' || r.t==='headConfuse') {
        const kind=r.t==='headConfuse'?'confuse':hit.head?'blind':'bleed';
        if ((hit.head || r.t==='trauma' && hit.part==='body') && this.ctx.queue.now>=(r[kind+'Ready']??0)) {
          const duration=r.t==='trauma'?p[hit.head?2:3]:this.ctx.flags.confuseSeconds??0;
          this.weapons.status(victim,r,kind,duration,ev);
          r[kind+'Ready']=this.ctx.queue.now+sec(p[r.t==='trauma' && !hit.head?1:0]);
        }
      }
      if (r.t==='apexProtocol') {
        r.hits=(r.hits??0)+1;
        if (r.hits===p[0]) {r.hits=0;this.set(r,r.n+1,'hit-threshold',ev,p[2]);}
        if (!r.nextDecay && r.hits) {
          const decay=()=>{
            r.hits=Math.max(0,r.hits-p[4]);
            r.nextDecay=r.hits>0;
            if(r.nextDecay)this.ctx.queue.at(this.ctx.queue.now+sec(p[6]),2,decay);
          };
          r.nextDecay=true;this.ctx.queue.at(this.ctx.queue.now+sec(p[6]),2,decay);
        }
      }
      if (r.t==='breakingPoint' && !r.reward && ['Rifle','SniperRifle'].includes(this.ctx.fighter().category)) {
        r.max=this.ctx.fighter().panel.magazine;
        this.set(r,r.n+1,'rifle-hit',ev);
      }
      if (r.t==='striker') this.set(r,r.n+1,'raw-hit',ev);
      else if (r.t==='obliterate' && hit.critical) this.set(r,r.n+1,'critical',ev,p[1]);
      else if (r.t==='fastHands' && hit.critical) this.set(r,r.n+1,'raw-critical',ev);
      else if(r.t==='steadyHanded'){
        this.set(r,r.n+1,'hit-handling',ev);
        if(r.n===r.max){this.ctx.refill(ev,'steady-hits');this.set(r,0,'stacks-spent',ev);}
      }
      else if(r.t==='backfire')this.set(r,r.n+1,'hit-critical-damage',ev,p[1]);
      else if(r.t==='liberty'){
        if(hit.head){
          if(r.n)this.ctx.emit('actor.armor',ev,{talentUid:r.def.uid,recipient:'shield',repairFraction:r.n*p[1]});
          this.set(r,0,'headshot-shield-repair',ev);
        }else this.set(r,r.n+1,'body-hit',ev);
      }
      else if(r.t==='naked' && !victim.ordinaryArmor && !victim.part)this.set(r,1,'unarmored-hit',ev,p[1]);
      else if(r.t==='reformation' && hit.head){
        this.set(r,1,'headshot-repair-bonus',ev,p[1]);
        this.ctx.emit('status.change',ev,{status:'skill-repair',talentUid:r.def.uid,value:p[0],expiresUs:this.ctx.queue.now+sec(p[1])});
      }
      else if (r.t==='spike' && hit.head) {
        this.set(r,1,'headshot-skill-bonus',ev,p[1]);
        this.ctx.emit('status.change',ev,{status:'skill-damage',talentUid:r.def.uid,value:p[0],expiresUs:this.ctx.queue.now+sec(p[1])});
      }
      else if (r.t==='actumEst' && !shockBullet) {
        this.set(r,r.n+p[0],'shock-magazine-charge',ev);
        if(r.n===r.max) {
          this.set(r,0,'shock-charge-complete',ev);
          this.ctx.chargeShockMagazine(r,ev);
        }
      }
      else if (r.t==='capacitor') {
        this.set(r,r.n+1,'skill-damage-stack',ev);
        const token=(r.decayToken??0)+1;r.decayToken=token;
        const step=()=>{
          if(r.decayToken!==token || !r.n)return;
          this.set(r,r.n-1,'skill-damage-decay',ev);
          this.ctx.queue.at(this.ctx.queue.now+sec(1/p[3]),2,step);
        };
        this.ctx.queue.at(this.ctx.queue.now+sec(p[2]),2,step);
      }
      else if (r.t==='rifleman' && hit.head) this.set(r,r.n+1,'headshot',ev,p[1]);
      else if (r.t==='chameleon') {
        const part=hit.part==='leg'?'leg':hit.head?'head':'body';
        r.zones??={};const zone=r.zones[part]??={n:0,end:0};
        if (this.ctx.queue.now<zone.end) continue;
        zone.n++;
        const idx={head:0,body:4,leg:7}[part],duration=p[{head:3,body:6,leg:9}[part]];
        if (zone.n>=p[idx]) {zone.end=this.ctx.queue.now+sec(duration);zone.n=0;}
        this.ctx.emit('status.change',ev,{talentUid:r.def.uid,status:'chameleon-'+part,stacks:zone.n,expiresUs:zone.end});
      }
      else if (r.t==='breadbasket') {
        if (hit.head) this.set(r,0,'head-consume',ev);
        else if (hit.part==='body' || hit.part==='arm') this.set(r,r.n+1,'body',ev,p[1]);
      }
      else if (r.t==='concussion' && hit.head) this.set(r,1,'headshot',ev,this.ctx.fighter().category==='SniperRifle'?p[2]:p[1]);
      else if (r.t==='opportunistic' && ['Shotgun','SniperRifle'].includes(this.ctx.fighter().category)) {
        victim.debuffUntil=this.ctx.queue.now+sec(p[1]);this.set(r,1,'hit-debuff',ev,p[1]);
      } else if (r.t==='inSync') r.weaponUntil=this.ctx.queue.now+sec(p[1]);
      else if (r.t==='coyote') {r.lastDistance=this.ctx.distance();this.set(r,1,'last-hit-distance',ev);}
    }
  }
  event(type,event,info={}) {
    for (const r of this.list) {
      if(r.forced && r.t==='scorpio' && type==='volley' && info.hits && !info.victim.terminal){
        for (const kind of ['poison','confuse','shock']){
          const duration=number(this.ctx.flags[kind+'Seconds']??0,'场景满弹丸状态时长',0);
          this.weapons.status(info.victim,r,kind,duration*info.hits/this.ctx.fighter().panel.pellets,event);
        }
      }
      if (!this.auto(r) && !(r.forced && ['backfire','chatterbox','pummel','dreadEdict'].includes(r.t))) continue;
      const p=r.p;
      this.weapons.event(r,type,event,info);
      switch (type) {
      case 'kill':
        if (r.t==='adaptation' && info.damageSource==='weapon') this.adaptationStack(r,false,event);
        if (r.t==='camaraderie' && info.damageSource==='weapon' && this.ctx.targets.find(target=>target.id===event.targetId)?.camaraderieUntil>this.ctx.queue.now)
          this.set(r,r.n+1,'marked-self-kill',event);
        if (r.t==='virtuoso' && this.ctx.queue.now>=(r.finaleUntil??0)) {
          const band=this.ctx.distance()>p[0]?'far':'near';
          r[band+'Until']=this.ctx.queue.now+sec(p[6]);
          if (r.band!==band) this.set(r,r.n+1,'alternating-kill',event);
          r.band=band;
          if (r.n===r.max) {
            r.finaleUntil=r[band+'Until'];r.band=null;this.set(r,0,'symphony',event);
          }
        }
        if (r.t==='eclipse') {
          const victim=this.ctx.targets.find(v=>v.id===event.targetId);
          const chest=this.find('eclipseChest');
          for (const [kind,duration] of Object.entries(victim?.eclipseDurations??{})) {
            if (victim[kind+'Until']<=this.ctx.queue.now) continue;
            for (const other of this.ctx.targets) {
              if (other===victim || !other.spawned || other.terminal || Math.abs(other.xM-victim.xM)>p[0]+(chest?.p[4]??0)) continue;
              this.weapons.status(other,r,kind,duration*(p[1]+(chest?.p[5]??0)),event);
            }
          }
        }
        if (r.t==='hunterFury' && this.ctx.distance()<=p[0] && info.damageSource==='weapon') {
          this.set(r,r.n+1,'near-weapon-kill',event,p[4]+(this.find('hunterChest')?.p[2]??0));
          const victim=this.ctx.targets.find(v=>v.id===event.targetId);
          const radius=p[2]+(this.find('hunterPack')?.p[2]??0);
          for (const other of this.ctx.targets) if (victim && other!==victim && other.spawned && !other.terminal && Math.abs(other.xM-victim.xM)<=radius)
            this.weapons.status(other,r,'confuse',this.ctx.flags.confuseSeconds??0,event);
        }
        if((r.t==='determined' || r.t==='perfectDetermined') && info.head && !info.forcedHead)
          this.set(r,1,'natural-headshot-kill',event);
        if(r.t==='salvage' && this.ctx.perkTriggers('salvage',p[0]))this.ctx.refill(event,'salvage');
        if(r.t==='chatterbox')this.ctx.refill(event,'chatterbox-kill',Math.floor(this.ctx.fighter().panel.magazine*p[3]));
        if(r.t==='barrage')this.set(r,1,'kill-rpm',event,p[1]);
        if(r.t==='outsider')this.set(r,1,'kill-range-accuracy',event,p[3]);
        if(r.t==='vindictive' && info.statusAffected)this.set(r,1,'status-kill',event,p[3]);
        if(r.t==='unstoppable')this.set(r,r.n+1,'kill-stack',event,p[1]);
        if(r.t==='unwavering' && r.n)this.set(r,1,'kill-refresh',event,p[1]);
        if(r.t==='preservation')this.ctx.emit('actor.armor',event,{talentUid:r.def.uid,repairFraction:p[0]+(info.head?p[2]:0),durationUs:sec(p[1]),reason:'on-kill-repair'});
        if(r.t==='memento') {
          r.trophies=(r.trophies??0)+1;
          this.ctx.emit('status.change',event,{talentUid:r.def.uid,status:'trophy-dropped',available:r.trophies});
        }
        if(Object.hasOwn(onKillStatus,r.t))r.killCount=(r.killCount??0)+1;
        if(r.t==='pummel' && (this.ctx.scene.policies.pummelKill==='weapon' || info.head===false) && (info.damageSource??'weapon')==='weapon') {
          r.killCount=(r.killEnd>this.ctx.queue.now?r.killCount:0)+1;
          r.killEnd=this.ctx.queue.now+sec(p[3]);
          if(r.forced || r.killCount>=p[0]) {
            r.killCount=0;this.ctx.refill(event,'body-kills');this.set(r,1,'body-kills',event,p[2]);
          }
        }
        if (r.t==='headhunter' && info.head && info.amount>0) {
          const w=this.ctx.fighter().panel;
          r.snapshot=Math.min(info.amount*p[1],w.volley*(w.headshotDamage>p[4]?p[3]:p[2]));
          this.set(r,1,'lethal-head-snapshot',event,p[0]);
        }
        if (r.t==='killer' && info.critical) this.set(r,1,'critical-kill',event,p[1]);
        if (r.t==='close' && this.ctx.distance()<=p[0]) this.set(r,1,'near-kill',event,p[2]);
        if (r.t==='concussion' && info.head) {r.extra=this.ctx.queue.now+sec(p[4]);this.set(r,1,'headshot-kill',event,p[4]);}
        break;
      case 'pickup':
        if(r.t==='memento' && r.trophies>0) {
          r.trophies--;
          const fighter=this.ctx.fighter();
          const cores=fighter.source==='loadout'?fighter.cores:this.ctx.flags.cores;
          check(cores,'拾取追悼挂饰需要完整配装或已知的红蓝黄核心数');
          for(const color of ['red','blue','yellow'])integer(cores[color],color+' 核心数',0,8);
          r.shortUntil=this.ctx.queue.now+sec(p[3]);r.red=cores.red;
          this.grantArmor(r,event,p[1]*cores.blue,p[3]);
          this.set(r,r.n+1,'trophy-picked-up',event,p[8]);
          this.ctx.emit('status.change',event,{talentUid:r.def.uid,status:'trophy-buffs',shortWeaponDamage:p[0]*cores.red,
            skillEfficiency:p[2]*cores.yellow,longSkillEfficiency:p[7]*r.n,armorRegen:p[6]*r.n,shortUntilUs:r.shortUntil});
        }
        break;
      case 'shieldHit':
        if(r.t==='protector') {
          this.grantArmor(r,event,p[0],p[2]);this.set(r,1,'shield-hit',event,p[2]);
          this.ctx.emit('external.buff',event,{talentUid:r.def.uid,recipient:'allies',bonusArmorFraction:p[1],expiresUs:this.ctx.queue.now+sec(p[2])});
        }
        break;
      case 'loaded':
        if(r.t==='pumped' && info.rounds>0)this.set(r,r.n+info.rounds,'rounds-loaded',event,p[1]);
        break;
      case 'suppress':
        if(r.t==='overwhelm')this.set(r,r.n+1,'suppression',event,p[1]);
        if(r.t==='startling')this.set(r,1,'suppression',event,p[2]);
        break;
      case 'reloadStart':
        if(r.t==='breadbasket') this.set(r,0,'reload-start',event);
        break;
      case 'reload':
        if (r.t==='coupler') {
          r.reloadCount=((r.reloadCount??0)+1)%p[0];
          this.set(r,r.reloadCount===0?1:0,'completed-reloads',event);
        }
        if (r.t==='breakingPoint' && r.n && !r.reward) {
          r.reward=r.n;
          this.set(r,0,'stacks-spent',event);
          const end=this.ctx.queue.now+sec(p[2]+(this.find('breakingChest')?.p[1]??0));
          r.rewardEnd=end;
          this.ctx.queue.at(end,1,()=>{
            if (r.rewardEnd!==end) return;
            r.reward=0;this.ctx.refill(event,'breaking-point-expired');
          });
        }
        if(r.t==='chatterbox')this.set(r,Math.min(r.max,this.ctx.nearby(p[1])),'enemies-on-reload',event);
        if(r.t==='backfire' && r.n)this.ctx.emit('actor.damaged',event,{talentUid:r.def.uid,reason:'self-bleed',durationUs:sec(p[3]),armorFraction:r.n*p[4],trajectory:'candidate-self-damage'});
        if (r.t==='fastHands' || r.t==='strained') this.set(r,0,'reload-complete',event);
        if (r.t==='frenzy' && info.empty) this.set(r,1,'empty-reload',event,p[2]);
        if (r.t==='onEmpty' && info.empty) this.set(r,1,'empty-handling',event,p[1]);
        break;
      case 'volley':
        if(r.t==='brazen')this.set(r,info.hits>=p[1]?info.hits:0,'pellets-for-next-shot',event);
        if(r.t==='stabilize'){
          this.set(r,r.n+1,'shot-accuracy-stability',event,p[2]);
          this.ctx.emit('status.change',event,{talentUid:r.def.uid,status:'weapon-handling',accuracy:r.n*p[0],stability:r.n*p[0]});
        }
        break;
      case 'statusApplied':
        if (r.t==='eclipse' && event.status?.endsWith('-applied') && event.assumedDurationUs>0) {
          const victim=this.ctx.targets.find(v=>v.id===event.targetId);
          if (victim) (victim.eclipseDurations??={})[event.status.slice(0,-8)]=event.assumedDurationUs/1_000_000;
        }
        if(r.t==='wicked')this.set(r,1,'status-applied',event,p[1]);break;
      case 'weakpoint':
        if(r.t==='weakpointDamage')this.set(r,1,'weakpoint-destroyed',event,p[1]);break;
      case 'coverMove':
        if(r.t==='coverMoveDamage')this.set(r,1,'cover-move',event,p[1]);break;
      case 'damaged':
        if (r.t==='adaptation') {
          r.incoming=((r.incoming??0)+1)%p[6];
          if (!r.incoming)this.adaptationStack(r,true,event);
        }
        if (r.t==='vigilance') {
          this.set(r,0,'damage-lockout',event);const end=this.ctx.queue.now+sec(p[1]);r.lockedUntil=end;
          this.ctx.queue.at(end,1,()=>{if(r.lockedUntil===end)this.set(r,1,'cooldown-ready',event);});
        } break;
      case 'skill':case 'skillHit':
        if (r.t==='apexProtocol' && type==='skillHit' && r.n===r.max) {
          const chest=this.find('apexChest');
          if (chest && this.ctx.queue.now>=(r.markReady??0)) {
            this.ctx.target().apexUntil=this.ctx.queue.now+sec(chest.p[1]);
            r.markReady=this.ctx.queue.now+sec(chest.p[2]);
          }
        }
        if (r.t==='inSync') this.set(r,1,'skill',event,p[3]);
        if (r.t==='spark' && type==='skillHit') this.set(r,1,'skill-damage',event,p[1]);
        break;
      case 'stop':
        if (r.t==='strained') this.set(r,0,'release',event);
        break;
      case 'holster':
        if (r.t==='breakingPoint' && ['Rifle','SniperRifle'].includes(this.ctx.fighter().category)) {
          r.reward=0;r.rewardEnd=null;this.set(r,0,'weapon-change',event);this.ctx.refill(event,'breaking-point-switch',undefined,false);
        }
        if(r.t==='pummel'){r.killCount=0;this.set(r,0,'holstered',event);}
        if(r.t==='unwavering'){r.lockedUntil=this.ctx.queue.now+sec(p[2]);this.set(r,0,'holstered',event);}
        break;
      case 'equip':
        if (r.t==='gunslinger' && this.ctx.queue.now>=r.lockedUntil) {
          if (r.n) {this.set(r,0,'switch-lockout',event);r.lockedUntil=this.ctx.queue.now+sec(p[2]);}
          else this.set(r,1,'switched-weapon',event,p[1]);
        }
        if(r.t==='unwavering' && this.ctx.queue.now>=r.lockedUntil)this.set(r,1,'equipped-weapon',event,p[1]);
        break;
      case 'trigger':
        if (info.uid===r.def.uid && !['headhunter','boomerang','plague','binary','charge'].includes(r.t)) this.set(r,Math.min(r.max,info.stacks??1),'manual-trigger',event,info.durationSeconds??0);
        break;
      }
    }
  }
  moonBonus() {
    const r=this.find('redMoon');
    if (!r || !r.n) return 0;
    // Native parameter slots ordered new, waxing, full, waning.
    return r.p[[0,3,7,1,8,2,6,4,5][r.n]];
  }
  modifiers(ammo,flags,target,distance,separateHits=false) {
    const w=this.ctx.fighter(),changes={}, q=this.ctx.queue;
    let amp=1,armorAmp=1,blossom;
    const add=(k,v)=>{changes[k]=(changes[k]??0)+v;};
    this.weapons.applyTransfers(changes,w.slot);
    for (const r of this.list) {
      if (r.control.mode==='off') continue;
      const {n,p,t,forced}=r, automatic=this.auto(r);
      const active=condition=>automatic?condition:n>0;
      if(t==='blossom') {
        const rate=this.weapons.blossomBonus(r,target);
        // The shared battlefield settles ChangeHealth separately. Solo combat-pve-7 keeps its combined grid.
        if(separateHits) blossom={uid:r.def.uid,rate};
        else amp*=1+rate;
        continue;
      }
      amp*=this.weapons.modifier(r,changes,target,distance);
      switch (t) {
      case 'glass':amp*=1+p[0];break;
      case 'composure':if(n)add('gearTalentDamage',p[0]);break;
      case 'pummel':if(n)add('talentDamage',p[1]);break;
      case 'pumped':add('talentDamage',n*p[0]);break;
      case 'overwhelm':add('talentDamage',n*p[0]);break;
      case 'standGround':add('gearTalentDamage',n*p[0]);break;
      case 'breatheFree':if(n)amp*=1+p[2];break;
      case 'intimidate':if(forced || distance<=p[1])amp*=(1+p[0])**n;break;
      case 'memento':
        add('talentDamage',n*p[5]+(forced?this.cores().red*p[0]:r.shortUntil>q.now?r.red*p[0]:0));break;
      case 'capacitor':{
        const tiers=flags.skillTier??(w.source==='loadout'?Math.min(6,w.sums.skillTier??0):w.sums.skillTier);
        check(tiers!=null,'技能电容需要完整配装或场景中的技能分阶');
        // The Capacitor script multiplies SkillPowerFinal directly, including half tiers.
        add('talentDamage',Math.min(6,number(tiers,'技能分阶',0,6)+(this.find('apexProtocol')?.n??0))*p[4]);break;
      }
      case 'thunder':case 'flatline':case 'ignited':case 'eyeless':case 'sadist':case 'immobilize':case 'addle':{
        const kind=onKillStatus[t];
        if(active(flags[kind] || target[kind+'Until']>q.now))amp*=1+p[0];break;
      }
      case 'unwavering':case 'onEmpty':case 'braced':if(n)add('reloadSpeed',p[0]);break;
      case 'dismantling':if(target.mechanical)amp*=1+p[0];break;
      case 'behind':if(active(target.aimsAtPlayer===false))amp*=1+p[0];break;
      case 'technophobia':if(active(target.mechanical))amp*=1+p[0];break;
      case 'wicked':if(n)add('gearTalentDamage',p[0]);break;
      case 'brazen':amp*=1+n*p[0];break;
      case 'liberty':add('talentDamage',n*p[2]);break;
      case 'streamline':case 'weakpointDamage':case 'coverMoveDamage':add('talentDamage',n*p[0]);break;
      case 'barrage':case 'chatterbox':add('rpmBonus',n*p[0]);break;
      case 'backfire':add('criticalDamage',n*p[0]);break;
      case 'naked':add('headFlat',n*p[0]);break;
      case 'outsider':add('rangeBonus',n*p[0]);break;
      case 'unstoppable':add('gearTalentDamage',n*p[0]);break;
      case 'boiling':
        // The last fraction of the magazine forces critical hits past the ordinary cap.
        if(forced || ammo/w.panel.magazine<=p[0]) changes.forcedCrit=true;
        else add('criticalChance',-p[1]);break;
      case 'adaptation':add('talentDamage',(n-(r.blue??0))*p[1]+(r.converted??0));break;
      case 'camaraderie':add('talentDamage',n*(p[1]+(this.find('camaraderiePack')?.p[0]??0)));add('criticalDamage',n*p[6]);break;
      case 'virtuoso':{
        const finale=forced || r.finaleUntil>q.now, chest=this.find('virtuosoChest');
        const near=finale || r.nearUntil>q.now, far=finale || r.farUntil>q.now;
        const mixed=['AssaultRifle','LightMachinegun'].includes(w.category);
        const closeGun=['Shotgun','SubMachinegun','Pistol'].includes(w.category);
        const factor=finale?p[8]:1;
        if (far && (mixed || closeGun)) add('talentDamage',(mixed?p[3]+(chest?.p[5]??0):p[1]+(chest?.p[3]??0))*factor);
        if (near && !closeGun) add('talentDamage',(mixed?p[3]+(chest?.p[5]??0):p[2]+(chest?.p[4]??0))*factor);
        if (near) add('headFlat',p[5]*factor);
        break;
      }
      case 'emplacement':case 'coupler':if(n)add('reloadSpeed',p[t==='coupler'?1:0]);break;
      case 'umbra':
        if(!flags.cover || forced){add('criticalDamage',n*p[2]);add('rpmBonus',n*p[3]);}break;
      case 'apexProtocol':{
        add('talentDamage',n*p[1]);
        const chest=this.find('apexChest');
        if (chest && target.apexUntil>q.now) amp*=1+chest.p[3];
        break;
      }
      case 'throttle':
        add('criticalDamage',n*(p[2]+(this.find('throttlePack')?.p[0]??0)));
        add('reloadSpeed',n*p[1]);break;
      case 'hunterFury':
        if(distance<=p[0])amp*=1+p[1];
        amp*=(1+p[3])**n;break;
      case 'breakingPoint':{
        if (!['Rifle','SniperRifle'].includes(w.category)) break;
        const layers=forced?w.panel.magazine:r.reward??0;
        add('talentDamage',layers*(p[1]+(this.find('breakingPack')?.p[2]??0)));
        add('reloadSpeed',layers*p[0]);break;
      }
      case 'redMoon':amp*=1+this.moonBonus();break;
      case 'courtesy':{
        const {blue,yellow}=this.cores();
        add('talentDamage',(blue+yellow)*p[1]*(p[0]+(this.find('courtesyChest')?.p[2]??0)));break;
      }
      case 'gunslinger':add('gearTalentDamage',n*p[0]);break;
      case 'eclipsePack':if(this.find('eclipse') && statusAffected(flags,target,q.now))amp*=1+p[0];break;
      case 'striker':amp*=1+n*(p[0]+(this.find('strikerPack')?.p[2]??0));break;
      case 'heartbreaker':if(active(flags.pulse || target.pulseUntil>q.now))amp*=1+n*p[2];break;
      case 'negotiator':add('criticalDamage',(forced?n:r.extra)*p[3]);break;
      case 'obliterate':add('gearTalentDamage',n*p[0]);break;
      case 'focus':add('gearTalentDamage',n*p[0]);break;
      case 'rifleman':add('talentDamage',n*p[0]);break;
      case 'chameleon':
        if(forced || r.zones?.head?.end>q.now){add('criticalChance',p[1]);add('criticalDamage',p[2]);}
        if(forced || r.zones?.body?.end>q.now)add('talentDamage',p[5]);
        if(forced || r.zones?.leg?.end>q.now)add('reloadSpeed',p[8]);break;
      case 'hotshot':if(w.category==='SniperRifle' && (forced || r.sequence>0))add('headFlat',p[0]);break;
      case 'sledgehammer':if(forced || target.sledgeUntil>q.now)armorAmp*=1+p[0];break;
      case 'fastHands':add('reloadSpeed',n*p[0]);break;
      case 'killer':add('criticalDamage',n*p[0]);break;
      case 'close':if(n)add('talentDamage',p[1]);break;
      case 'vigilance':case 'spark':if(n)add('gearTalentDamage',p[0]);break;
      case 'strained':if(n)add('criticalDamage',n*p[0]);break;
      case 'companion':if(active(inAllyRange(flags,p[0])))add('gearTalentDamage',p[1]);break;
      case 'spotter':if(active(flags.pulse || target.pulseUntil>q.now))amp*=1+p[0];break;
      case 'ranger':amp*=1+Math.floor(distance/p[1])*p[0];break;
      case 'optimist':add('talentDamage',(forced?n:Math.floor(Math.max(0,1-ammo/w.panel.magazine+1e-9)/p[0]))*p[1]);break;
      case 'measured':{
        const first=!forced && ammo>w.panel.magazine/2;add('rpmBonus',p[first?0:2]);add(first?'talentDamage':'gearTalentDamage',p[first?1:3]);break;
      }
      case 'frenzy':if(n){const factor=Math.floor(w.panel.magazine/p[3]);add('talentDamage',factor*p[0]);add('rpmBonus',factor*p[1]);}break;
      case 'breadbasket':add('headFlat',n*p[0]);break;
      case 'inSync':if(n)add('talentDamage',p[2]*(forced || r.weaponUntil>q.now?2:1));break;
      case 'concussion':if(n)add('gearTalentDamage',p[0]);if(forced || r.extra>q.now)add('gearTalentDamage',p[3]);break;
      case 'statusDamage':if(active(statusAffected(flags,target,q.now)))amp*=1+p[0];break;
      }
    }
    return {changes,amp,armorAmp,blossom};
  }
}
