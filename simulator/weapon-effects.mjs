import {number,Unsupported} from './contracts.mjs';

const seconds=value=>Math.round(value*1e6);
const add=(changes,key,value)=>{changes[key]=(changes[key]??0)+value;};
export function weaponStackLimit(type,p,fighter) {
  switch(type){
  case 'busyBee':case 'pakhan':return p[1];
  case 'ironLung':return Math.ceil((fighter.native?.magazine??fighter.panel.magazine)*p[1]);
  case 'dreadEdict':case 'precisionStrike':return p[0];
  case 'alejandro':return p[2];
  case 'convergence':return p[5];
  case 'bighorn':return p[3];
  case 'confirmExecute':return p[1];
  case 'voracious':return p[5];
  case 'roamingShot':return p[5];
  case 'primaDonna':return p[0];
  default:return null;
  }
}

export class WeaponEffects {
  constructor(effects) {
    this.fx=effects;
    this.ctx=effects.ctx;
    this.transfers=new Map();
  }
  // A holstered weapon owns the cause; the equipped fighter receives the attributes.
  transfer(r,stats,count,duration,parent,direction) {
    const key='transfer/'+r.t;
    let buff=this.transfers.get(key);
    if(!buff){
      buff={key,def:r.def,t:r.t,p:r.p,control:r.control,max:r.max,n:0,token:0,history:[],slot:null};
      this.transfers.set(key,buff);
      this.fx.records.set(key,buff);
    }
    Object.assign(buff,{stats,max:r.max,sourceSlot:this.ctx.fighter().slot,direction,def:r.def,displayName:r.def.name+' · 换枪加成'});
    this.fx.set(buff,count,'weapon-transfer-'+direction,parent,duration);
  }
  applyTransfers(modifiers,slot) {
    for(const r of this.fx.records.values()){
      if(!r.forced)continue;
      const drawn=!r.slot || slot===r.slot;
      if(r.t==='exchange'){
        add(modifiers,'talentDamage',r.p[drawn?0:3]);add(modifiers,'rpmBonus',r.p[drawn?1:4]);
      } else if(!drawn && r.t==='busyBee')add(modifiers,'talentDamage',r.max*r.p[3]);
      else if(!drawn && r.t==='finisher'){
        add(modifiers,'criticalChance',r.p[1]);add(modifiers,'criticalDamage',r.p[2]);
      }
    }
    for(const r of this.transfers.values()){
      const applies=r.direction==='out'?slot!==r.sourceSlot:slot===r.sourceSlot;
      if(!r.n || !applies)continue;
      for(const [stat,value] of Object.entries(r.stats))add(modifiers,stat,value*r.n);
    }
  }
  mark(victim,r,cap,duration,parent) {
    const old=victim[r.t],q=this.ctx.queue;
    const stacks=Math.min(cap,1+(old?.until>q.now?old.stacks:0));
    const state={stacks,until:q.now+seconds(duration),bonus:r.t==='scorpio' && stacks===cap?r.p[5]:0};
    victim[r.t]=state;
    this.ctx.emit('status.change',parent,{status:r.t,stacks,talentUid:r.def.uid,expiresUs:state.until},victim);
    return stacks;
  }
  status(victim,r,kind,duration,parent) {
    const expiresUs=this.ctx.queue.now+seconds(duration);
    victim[kind+'Until']=Math.max(victim[kind+'Until']??0,expiresUs);
    const applied=this.ctx.emit('status.change',parent,{status:kind+'-applied',stacks:1,talentUid:r.def.uid,
      expiresUs:victim[kind+'Until'],assumedDurationUs:seconds(duration)},victim);
    if(kind!=='pulse')this.fx.event('statusApplied',applied);
  }
  taunt(r,target,parent) {
    const {queue:q}=this.ctx,p=r.p;
    if(target.tauntUntil>q.now)return;
    const stacks=(target.mosquito?.stacks??0)+1;
    const state={stacks};target.mosquito=state;
    const record=()=>this.ctx.emit('status.change',parent,{status:'mosquito',stacks:state.stacks,talentUid:r.def.uid},target);
    record();
    if(stacks>=p[0]){
      target.tauntUntil=q.now+seconds(p[2]);target.tauntArmor=p[4];
      this.ctx.emit('threat.action',parent,{action:'taunt',nativeAmount:p[3],nativeAttributeUid:r.def.writes[3].uid,
        talentUid:r.def.uid,expiresUs:target.tauntUntil,recipient:target.id},target);
      for(const other of this.ctx.targets){
        if(!other.mosquito)continue;
        other.mosquito=null;
        this.ctx.emit('status.change',parent,{status:'mosquito',stacks:0,talentUid:r.def.uid},other);
      }
      return;
    }
    const decay=()=>{
      if(target.mosquito!==state||target.terminal)return;
      state.stacks--;record();
      if(state.stacks)q.at(q.now+seconds(p[1]),2,decay);
    };
    q.at(q.now+seconds(p[1]),2,decay);
  }
  firingThreat(parent) {
    for(const r of this.fx.records.values()){
      if(r.t!=='pandora'||r.control.mode==='off')continue;
      const holstered=r.slot && r.slot!==this.ctx.fighter().slot;
      if(holstered||r.n)this.ctx.emit('threat.action',parent,{action:'firing-threat-modifier',talentUid:r.def.uid,
        sourceWeaponSlot:r.slot,modifier:holstered?-r.p[0]:r.p[4],nativeAttributeUid:r.def.writes[holstered?0:4].uid});
    }
  }
  event(r,type,parent,info,target=this.ctx.target()) {
    const {p}=r,{queue:q,flags}=this.ctx,fx=this.fx;
    switch(r.t){
    case 'mosquito':
      if(type==='hit')this.taunt(r,target,parent);break;
    case 'pandora':
      if(type==='holster'){r.holsteredAt=q.now;fx.set(r,0,'holstered',parent);}
      if(type==='equip' && q.now-(r.holsteredAt??0)>=seconds(p[1]))fx.set(r,1,'primed-draw',parent,p[5]);
      break;
    case 'busyBee':
      if(type==='hit'){
        r.marked??=new Set();
        if(!r.marked.has(target)){r.marked.add(target);fx.set(r,r.n+1,'different-entity',parent);}
      }else if(type==='holster' && r.n){
        this.transfer(r,{talentDamage:p[3]},r.n,p[2],parent,'out');
        r.marked.clear();fx.set(r,0,'stacks-transferred',parent);
      }
      break;
    case 'finisher':
      if(type==='kill')fx.set(r,1,'swap-armed',parent,p[0]);
      if(type==='holster' && r.n){
        this.transfer(r,{criticalChance:p[1],criticalDamage:p[2]},1,p[3],parent,'out');
        fx.set(r,0,'swap-consumed',parent);
      }
      break;
    case 'exchange':
      if(type==='equip')this.transfer(r,{talentDamage:p[0],rpmBonus:p[1]},1,p[2],parent,'in');
      if(type==='holster')this.transfer(r,{talentDamage:p[3],rpmBonus:p[4]},1,p[5],parent,'out');
      break;
    case 'versatile':
      if(type==='equip' && info.previousSlot!=='sidearm' && this.ctx.fighter().slot!=='sidearm'){
        const category=this.ctx.fighter().category;
        r.ready??=new Map();
        if(category!==info.previousCategory && q.now>=(r.ready.get(category)??0)){
          r.ready.set(category,q.now+seconds(p[8]));r.category=category;fx.set(r,1,'category-switch',parent,p[0]);
        }
      }
      break;
    case 'precisionStrike':
      if(type==='kill' && !(r.buffEnd>q.now) && this.ctx.distance()>p[1])fx.set(r,r.n+1,'long-range-kill',parent);
      if(type==='hit' && r.n && !(r.buffEnd>q.now) && this.ctx.distance()<=p[1]){
        r.spent=r.n;r.buffEnd=q.now+seconds(p[3]);
        q.at(r.buffEnd,1,()=>fx.set(r,0,'close-damage-expired',parent));
        this.ctx.emit('status.change',parent,{status:'close-damage',reason:'near-target-consumed',talentUid:r.def.uid,stacks:r.spent,expiresUs:r.buffEnd});
      }
      break;
    case 'strega':
      if(type==='kill'){
        const killed=this.ctx.targets.find(t=>t.id===parent.targetId);
        const x=parent.type==='actor.kill'?killed?.xM:info.xM;
        if(x==null)throw new Unsupported(['灵感激发的外部击杀需要死亡位置 xM']);
        for(const t of this.ctx.targets)if(t.spawned && !t.terminal && Math.abs(t.xM-x)<=p[0])this.mark(t,r,p[2],p[3],parent);
      }
      break;
    case 'scorpio':
      if(type==='volley' && info.hits && !info.victim.terminal){
        const victim=info.victim;
        if(victim.scorpio?.until>q.now && victim.scorpio.stacks===p[4]) break;
        const stacks=this.mark(victim,r,p[4],p[0],parent);
        for(const [threshold,kind] of [[p[1],'poison'],[p[2],'confuse'],[p[3],'shock']]){
          if(stacks===threshold){
            const duration=number(flags[kind+'Seconds']??0,'场景满弹丸状态时长',0)*info.hits/this.ctx.fighter().panel.pellets;
            this.status(victim,r,kind,duration,parent);
          }
        }
      }
      break;
    case 'ironLung':
      if(type==='volley'){
        fx.set(r,r.n+p[0],'barrel-heat',parent);
        const generation=(r.cooling??0)+1;r.cooling=generation;
        const cool=()=>{
          if(r.cooling!==generation || !r.n)return;
          fx.set(r,r.n-p[3],'barrel-cooling',parent);q.at(q.now+seconds(p[2]),2,cool);
        };
        q.at(q.now+seconds(p[2]),2,cool);
      }
      if(type==='hit' && r.n===r.max && !(target.burnUntil>q.now))
        this.status(target,r,'burn',number(flags.burnSeconds??0,'场景燃烧时长',0),parent);
      if(type==='reload' || type==='holster'){r.cooling=(r.cooling??0)+1;fx.set(r,0,'barrel-reset',parent);}
      break;
    case 'dreadEdict':
      if(type==='hit')fx.set(r,r.n+(info.head?2:1),'hit-stacks',parent);
      if(type==='kill' && info.head)this.ctx.refill(parent,'headshot-kill-refill');
      if(type==='reloadStart' && r.n){fx.grantArmor(r,parent,r.n*p[3],p[4]);fx.set(r,0,'reload-armor',parent);}
      break;
    case 'pakhan':
      if(type==='kill')fx.set(r,r.n+1,'next-magazine',parent);
      if(type==='reload')fx.set(r,0,'expanded-magazine-loaded',parent);
      break;
    case 'alejandro':
      if(type==='volley' && flags.cover)fx.set(r,r.n+1,'cover-fire',parent,r.n?'preserve':p[3]);
      if(type==='kill' && flags.cover && r.n)fx.set(r,r.n,'cover-kill-refresh',parent,p[3]);
      if(type==='reloadStart' || type==='holster')fx.set(r,0,'cover-fire-reset',parent);
      break;
    case 'convergence':
      if(type==='hit'){
        r.hits=(r.hits??0)+1;
        if(r.hits>=(r.buffEnd>q.now?p[3]:p[2])){r.hits=0;fx.set(r,r.n+1,'hit-count',parent);}
      }
      if(type==='reload' && r.n===r.max){
        r.buffEnd=q.now+seconds(p[1]);fx.set(r,0,'full-stacks-reloaded',parent);
        this.ctx.emit('status.change',parent,{status:'headshot-bonus',talentUid:r.def.uid,value:p[4],accuracy:p[0],expiresUs:r.buffEnd});
      }
      break;
    case 'restrained':
      if(type==='shieldBreak')fx.set(r,1,'shield-destroyed',parent,p[1]);
      break;
    case 'bighorn':
      if(!r.forced && type==='hit' && info.head)fx.set(r,r.n+1,'headshot-stack',parent);
      break;
    case 'firstBlood':
      if(r.firstShots==null)r.firstShots=p[1];
      if(type==='volley' && r.firstShots>0)r.firstShots--;
      if(type==='reload')r.firstShots=p[1];
      break;
    case 'confirmExecute':
      if(type==='hit'){
        if(info.head){r.consumeBonus=r.n*p[3];fx.set(r,0,'headshot-consume',parent);}
        else{r.consumeBonus=0;fx.set(r,r.n+1,'body-stack',parent);}
      }
      break;
    case 'voracious':
      if(type==='hit'){
        r.hits=(r.hits??0)+1;
        if(r.hits>=p[0]){r.hits=0;fx.set(r,r.n+1,'hit-100',parent);}
      }
      break;
    case 'diamondback':
      if(r.marked==null)r.marked=true;
      if(type==='hit' && r.marked){r.marked=false;r.buffEnd=q.now+seconds(p[10]);}
      if(type==='reload')r.marked=true;
      break;
    case 'roamingShot':
      if(type==='hit'){
        if(r.n>=r.max)fx.set(r,0,'roaming-discharge',parent);
        else if(info.head)fx.set(r,Math.min(r.max,r.n+p[4]),'headshot-charge',parent);
      }
      break;
    }
  }
  blossomBonus({p,forced},target) {
    if(forced)return Math.floor(1/p[1]+1e-9)*p[0];
    const initial=target.initial;
    const finite=[initial.health,initial.ordinaryArmor].every(Number.isFinite);
    if(target.part && this.ctx.flags.remainingFraction==null)throw new Unsupported(['部件目标需要明确指定总血甲剩余比例']);
    const fraction=finite&&!target.part?(target.health+target.ordinaryArmor)/(initial.health+initial.ordinaryArmor):
      number(this.ctx.flags.remainingFraction??0.5,'场景剩余血甲比例',0,1);
    return Math.floor(fraction/p[1]+1e-9)*p[0];
  }
  modifier(r,changes,target,distance) {
    const {p,n}=r,now=this.ctx.queue.now;
    switch(r.t){
    case 'pandora':if(n){add(changes,'rpmBonus',p[2]);add(changes,'talentDamage',p[3]);}break;
    case 'dreadEdict':add(changes,'talentDamage',n*p[1]);add(changes,'headFlat',n*p[2]);break;
    case 'alejandro':add(changes,'talentDamage',n*p[0]);break;
    case 'convergence':if(r.forced || r.buffEnd>now)add(changes,'headFlat',p[4]);break;
    case 'restrained':if(n)return 1+p[0];break;
    case 'precisionStrike':if(r.forced)return 1+n*p[2];if(r.buffEnd>now && distance<=p[1])return 1+r.spent*p[2];break;
    case 'strega':if(r.forced)return 1+n*p[1];if(target.strega?.until>now)return 1+target.strega.stacks*p[1];break;
    case 'startling':add(changes,'outOfCoverDamage',p[1]);break;
    case 'mantis':add(changes,'headFlat',p[0]);break;
    case 'shroud':add(changes,'weaponDamage',p[0]);break;
    case 'vindicator':add(changes,'weaponDamage',p[0]);break;
    case 'rabidD50':add(changes,'weaponDamage',p[0]);break;
    case 'primaDonna':return 1+p[0]*p[1];
    case 'bighorn':
      if(r.forced)return p[1];
      add(changes,'headFlat',n*p[2]);
      break;
    case 'firstBlood':
      if((r.firstShots??p[1])>0)changes.forcedHead=true;
      break;
    case 'ganglandHit':{
      const marks=Math.max(1,Math.min(p[2],r.control?.marks??1));
      return 1+p[0]+(marks-1)*p[1];
    }
    case 'dragonsBreath':{
      const se=this.ctx.fighter().sums?.statusEffects??0;
      return 1+se*p[0];
    }
    case 'confirmExecute':
      if(r.consumeBonus>0)return 1+r.consumeBonus;
      if(n>0)return 1+n*p[2];
      break;
    case 'voracious':{
      add(changes,'reloadSpeed',n*p[4]);
      if(n>0){
        const initial=target.initial;
        const finite=[initial.health,initial.ordinaryArmor].every(Number.isFinite);
        const remaining=finite&&!target.part?(target.health+target.ordinaryArmor)/(initial.health+initial.ordinaryArmor):0.5;
        // Voracious nodes 597–607 halve the remaining fraction before the damage lerp (426).
        const scale=(target.nativeArmor??initial.ordinaryArmor)<=0 ? 0.5 : 1;
        return 1+n*p[2]*Math.max(0,Math.min(1,1-remaining*scale));
      }
      break;
    }
    case 'diamondback':{
      const marked=r.marked??true;
      if(marked){changes.forcedCrit=true;return 1+p[0];}
      if(r.buffEnd>now)changes.forcedCrit=true;
      break;
    }
    case 'roamingShot':
      if(n>=r.max)return 1+p[0];
      break;
    case 'versatile':{
      const category=this.ctx.fighter().category;
      if(!n || (!r.forced && r.category!==category))break;
      if(['Shotgun','SubMachinegun'].includes(category)&&(r.forced || distance<=p[2]))return 1+p[1];
      if(['Rifle','SniperRifle'].includes(category)&&(r.forced || distance>p[4]))return 1+p[3];
      if(['AssaultRifle','LightMachinegun'].includes(category)&&(r.forced || distance>=p[6]&&distance<=p[7]))return 1+p[5];
      break;
    }
    }
    return 1;
  }
}
