import {check,configRevision,integer,keys,number,Unsupported,version} from './contracts.mjs';
import {normalizeBuild} from './input.mjs';
import {manualHeadFloor,modelAttributes,sumModifiers,TARGET_STATS,validatePanel} from './attributes.mjs';
import {inputValue, MAX_EXPERTISE, rollLimits} from './numeric.mjs';
import {grantOptions,slots,statistic,weaponSlots,nativeStat} from './catalog.mjs';
import {describeTalent,passiveWrites,weaponSupport} from './mechanisms.mjs';
import {equippedAugment,prototypeTalent,resolvePrototype,resolvePrototypeSlots,resolveAugments} from './prototype-equipment.mjs';
import {prototypeOptions} from './prototypes.mjs';
import {whiplashTiming,WHIPLASH} from './extra-mechanisms.mjs';

const colors={red:'core_weapon_damage',blue:'core_armor',yellow:'core_skill_tier'};
const prototypeGearSlots={Mask:'mask',BodyArmor:'chest',Backpack:'backpack',Holster:'holster',Gloves:'gloves',Kneepad:'kneepads'};
export function gearRollSlots(catalog,item) {
  const db=catalog.combat;
  if (item.slots) return item.slots.map(s=>s.rule?[s.rule]:db.pools[s.pool]??[]);
  const rule=item.rule;
  const out=[];
  const fixedMinorUids=new Set(rule.minor.fixed.map(key=>db.rollRules[key].uid));
  for (let i=0;i<rule.core.count;i++) {
    const original=colors[rule.core.types[i]];
    // A single ordinary armor core can be recalibrated. Keep the native drop first for fresh items.
    if (rule.core.count===1) out.push([...new Set([original,...Object.values(colors)])].filter(key=>!fixedMinorUids.has(db.rollRules[key].uid)));
    else out.push(rule.core.selection==='random'?rule.core.types.map(c=>colors[c]):[original]);
  }
  const ordinary=Object.keys(db.rollRules).filter(k=>k.startsWith('ordinary_minor_') && !fixedMinorUids.has(db.rollRules[k].uid));
  for (let i=0;i<rule.minor.count;i++) out.push(rule.minor.fixed[i]?[rule.minor.fixed[i]]:ordinary);
  return out;
}
export function weaponRollSlots(catalog,w) {
  return catalog.combat.weapons[w.uid].rolls.map(r=>r.id?[r]:r.pools.flatMap(p=>catalog.combat.rollOptions[p+'/'+w.quality]??[]));
}
export function gearModOptions(catalog) {
  return catalog.combat.gearModPools.flatMap(u=>catalog.combat.rollOptions[u+'/Orange']);
}
export function fittingMods(catalog,socket) {
  if (socket.fixed) return socket.mods;
  return Object.entries(catalog.combat.attachments).filter(([,m])=>socket.tags.some(t=>m.tags.includes(t))).map(([uid,m])=>({uid,...m}));
}
function weaponAttachment(catalog,model,slot,uid) {
  const socket=catalog.combat.weapons[model.uid].sockets.find(x=>x.slot===slot);
  check(socket && !socket.fixed,'配件插槽锁定或不存在 '+slot);
  const mod=fittingMods(catalog,socket).find(m=>m.uid===uid);
  check(mod,'配件标签与武器插槽不符 '+slot);
  return mod;
}

export function defaultGear(catalog,uid) {
  const item=catalog.combat.items[uid];
  const used=new Set();
  return {uid,rolls:gearRollSlots(catalog,item).map(options=>{
    const rule=options.find(k=>!used.has(catalog.combat.rollRules[k]?.id));
    used.add(catalog.combat.rollRules[rule]?.id);
    return {rule,value:catalog.combat.rollRules[rule]?.maximum??0};
  }),mods:[]};
}
export function defaultWeapon(catalog,w) {
  const used=new Set();
  return {uid:w.uid,quality:w.quality,rolls:weaponRollSlots(catalog,w).map(options=>{
    const r=options.find(r=>!used.has(r.id));
    if (!r) return null;
    used.add(r.id);
    return {id:r.id,value:r.granted??r.maximum};
  }),mods:{},expertise:0};
}

export function weaponExpertise(catalog,uid) {
  return catalog.combat.weapons[uid]?.expertise.find(v=>v.name==='武器伤害');
}

function selectedRoll(row,value,label) {
  check(row && row.maximum!=null && !row.instance_value_pending,label+' 词条范围未知');
  if (row.constant || row.granted!=null) check(value===(row.granted??row.maximum),label+' 固定属性值不可替换');
  return number(value,label,row.minimum??0,Math.max(row.maximum,row.granted??0));
}

// Validate every equipped slot before a preview can become a build. Only the
// editor snaps legacy display values. Combat keeps the supplied precision.
export function checkEditorRolls(catalog,build,adjust) {
  function verify(roll,row,path) {
    selectedRoll(row,roll.value,path);
    const next=inputValue(roll.value,rollLimits(row,catalog.prototypes));
    if (roll.value!==next) {
      check(adjust,path+' 词条精度无效');
      adjust(path,roll.value,next,'按词条步进调整');
      roll.value=next;
    }
    return roll.value;
  }
  for (const [slot,entry] of Object.entries(build.weapons??{})) {
    if (!entry) continue;
    const path='weapons.'+slot;
    let model;
    try {
      model=equippedModel(catalog,entry);
      check(weaponSlots.includes(slot) && model && (model.category==='Pistol')===(slot==='sidearm'),'武器槽位不符或型号未知');
      check(entry.quality===undefined || entry.quality===model.quality ||
        (entry.prototype && entry.quality===catalog.prototypes.system.quality),'武器品质与型号不符');
      if (entry.expertise!==undefined) integer(entry.expertise,'武器专精等级',0,MAX_EXPERTISE);
      // Older editors copied a nonzero level even onto weapons with no projected bonus.
      if (entry.expertise && !weaponExpertise(catalog,model.uid)) {
        check(adjust,'未投影此武器的精通公式');
        adjust(path+'.expertise',entry.expertise,0,model.name+' 无对应精通数据，等级按 0 处理');
        entry.expertise=0;
      }
      if (entry.prototype) {
        check(!entry.rolls && !entry.talent,'原型武器重复指定普通词条或天赋');
        const {options}=resolvePrototypeSlots(catalog.prototypes,entry.uid,entry.prototype);
        equippedAugment(catalog.prototypes,entry,options);
      } else if (entry.talent) received(catalog,model,entry.talent,new Set());
      for (const [socket,uid] of Object.entries(entry.mods??{})) {
        weaponAttachment(catalog,model,socket,uid);
      }
    } catch (error) {
      throw new TypeError(path+' · '+error.message);
    }
    if (!entry.prototype) weaponRolls(catalog,model,entry,verify,path);
  }
  const mods=gearModOptions(catalog);
  for (const [slot,entry] of Object.entries(build.gear??{})) {
    entry?.rolls?.forEach((roll,i)=>verify(roll,catalog.combat.rollRules[roll.rule],'gear.'+slot+'.rolls.'+i));
    entry?.mods?.forEach((mod,i)=>verify(mod,mods.find(r=>r.id===mod.id),'gear.'+slot+'.mods.'+i));
  }
}

function weaponRolls(catalog,model,entry,verify,path='武器') {
  const choices=weaponRollSlots(catalog,model), seen=new Set();
  const {rolls=[]}=entry;
  check(Array.isArray(rolls) && rolls.length===choices.length,
    path+' · '+model.name+' 武器词条数量错误，应为 '+choices.length+' 条');
  return choices.map((options,i)=>{
    const v=rolls[i], label=path+'.rolls.'+i;
    check(v && !seen.has(v.id),label+' 武器属性缺失或重复');
    seen.add(v.id);
    const row=options.find(o=>o.id===v.id);
    check(row,label+' 词条不属于该槽位');
    const value=verify ? verify(v,row,label) : selectedRoll(row,v.value,label);
    const intrinsic=catalog.combat.weapons[model.uid].rolls[i].core || row.constant || row.granted!=null;
    return {name:row.name,value:value/(row.unit==='%'?100:1),intrinsic};
  });
}
function received(catalog,item,chosen,defs) {
  const options=grantOptions(catalog,item.uid,item.quality);
  for (const u of options.fixed) defs.add(u);
  if (chosen) {
    check(options.choice.includes(chosen) && !options.fixed.length,'不符合该物品的原生天赋槽');
    defs.add(chosen);
  }
}
export function equippedGearItem(catalog,uid,isPrototype=false) {
  const ordinary=catalog.combat.items[uid];
  if (ordinary || !isPrototype) return ordinary;
  const item=catalog.prototypes?.items[uid], slot=prototypeGearSlots[item?.layoutSubType];
  if (slot) return {uid,slot,wikiId:item.wikiId,name:item.name?.zh??uid,quality:item.baseQualities[0]};
}

export function activeGearSetEffects(catalog,build) {
  const db=catalog.combat, counts=new Map(), worn=new Map();
  let ninja=0;
  for (const [slot,piece] of Object.entries(build.gear??{})) {
    if (!piece) continue;
    const item=equippedGearItem(catalog,piece.uid,!!piece.prototype);
    if (!item) continue;
    worn.set(slot,item);
    if (item.quality==='Exotic') {
      if (item.ninja && !grantOptions(catalog,piece.uid,item.quality).fixed.some(uid=>
        build.talents?.some(t=>t.uid===uid && t.mode==='off'))) ninja=1;
    } else if (db.sets[item.wikiId]) {
      counts.set(item.wikiId,(counts.get(item.wikiId)??0)+1);
    }
  }
  const result=[];
  for (const [id,pieces] of counts) for (const effect of db.sets[id].effects) {
    if (pieces+ninja>=effect.pieces && (!effect.slot || worn.get(effect.slot)?.wikiId===id))
      result.push({id,pieces,ninja,effect});
  }
  return result;
}

function gearEffects(catalog,build,apply,defs,limits,equipPrototype) {
  const db=catalog.combat;
  let exotics=0;
  check(Object.keys(build.gear??{}).every(s=>slots.includes(s)),'未知防具槽位');
  for (const [slot,piece] of Object.entries(build.gear??{})) {
    if (!piece) continue;
    // Some crafted items only occur in the Prototype projection. Their own
    // socket profile and Wiki set binding still identify mods and set bonuses.
    const options=piece.prototype?equipPrototype(piece).options:null;
    const item=equippedGearItem(catalog,piece.uid,!!options);
    check(item && item.slot===slot,'防具与部位不匹配 '+slot);
    if (item.quality==='Exotic') exotics++;
    if (!options) {
      received(catalog,{...item,uid:piece.uid},piece.talent,defs);
      const choices=gearRollSlots(catalog,item), seen=new Set();
      check(Array.isArray(piece.rolls) && piece.rolls.length===choices.length,'防具属性槽数不符 '+item.name);
      piece.rolls.forEach((v,i)=>{
        check(choices[i].includes(v.rule),'该槽不允许此防具词条 '+item.name);
        const rule=db.rollRules[v.rule];
        check(rule && !seen.has(rule.id),'重复或缺少原生词条 '+item.name);
        seen.add(rule.id);
        const value=selectedRoll(rule,v.value,item.name);
        apply(item.name+' · '+rule.name,rule.name,value/(rule.unit==='percent'?100:1));
      });
    }
    const mods=piece.mods??[];
    const modCount=options?options.sockets.filter(s=>s.tags.includes('Gear')).length:item.mods;
    check(Array.isArray(mods) && mods.length<=modCount,'防具配件数量错误');
    for (const [i,m] of mods.entries()) {
      check(m && typeof m==='object' && typeof m.id==='string','防具插件格式无效');
      const r=gearModOptions(catalog).find(a=>a.id===m.id);
      apply(item.name+' · 插件 '+(i+1),r?.name,selectedRoll(r,m.value,'装备插件')/(r.unit==='%'?100:1));
    }
  }
  check(exotics<=1,'最多穿戴一件奇特防具');
  const unlocked=[];
  for (const {id,pieces,ninja,effect} of activeGearSetEffects(catalog,build)) {
    const label=db.sets[id].name+' · '+effect.pieces+'件 '+effect.name;
    unlocked.push({set:id,pieces,virtual:ninja,name:effect.name,slot:effect.slot});
    if (effect.value!=null) apply(label,effect.name,effect.value/(effect.unit==='%'?100:1));
    else {
      const uid=effect.id.split('_').at(-1).toUpperCase();
      if (db.talents[uid]) defs.add(uid);else limits.push(label+' 的天赋绑定未确认');
    }
  }
  return unlocked;
}

function watchAndSpecialization(catalog,build,defs,writes,category) {
  const ranks=build.watch??{};
  for (const [uid,rank] of Object.entries(ranks)) {
    const def=describeTalent(catalog,uid);
    check(catalog.combat.talents[uid].grants.includes('watch_path') && def.adapter==='passive','未知或未支持的手表属性');
    integer(rank,'手表投入点数',0,50);
    for (const m of passiveWrites(def,category)) writes.push({...m,value:m.value*rank,source:'手表 · '+def.name});
  }
  if (build.specialization) {
    const spec=build.specialization;
    const allowed=catalog.combat.grants[spec.uid]?.specialization;
    check(allowed && Array.isArray(spec.talents),'专精方案未知');
    const groups=new Set();
    for (const uid of spec.talents) {
      check(allowed.includes(uid),'天赋不属于该专精');
      const family=catalog.combat.talents[uid].native.toLowerCase().replace(/_tier\d+$/,'');
      check(!groups.has(family),'同一专精分支只能选择一阶');
      groups.add(family);defs.add(uid);
    }
  }
}

export function negotiatorMarkCap(def,controls) {
  const chest=controls.find(c=>c.def.adapter==='negotiatorChest' && c.control.mode!=='off');
  return def.params[1]+(chest?.def.params[2]??0);
}

export function equippedModel(catalog,entry,isPrototype=!!entry?.prototype) {
  let uid=entry?.uid;
  if (isPrototype) {
    check(catalog.prototypes,'Prototype catalog must be loaded');
    const item=catalog.prototypes.items[uid];
    check(item?.status==='configured','Item has no Prototype quality');
    uid=item.modelUid;
  }
  return catalog.weapons.find(w=>w.uid===uid);
}

// When explicitly equipped for the automatic swap, Whiplash is a holstered
// mechanism. Drawing it to fire is a separate, unsupported exotic firing mode.
export function fighterSlots(spec) {
  if (spec.kind!=='loadout') return ['primary'];
  return Object.keys(spec.weapons??{}).filter(s=>spec.weapons[s] && !spec.weapons[s].holstered && !(s==='sidearm' && s!==spec.active &&
    spec.extraMechanisms?.whiplash===true && spec.weapons[s].uid===WHIPLASH));
}

export function resolveFighter(catalog,spec,slot=spec.active??'primary') {
  version(spec);
  const db=catalog.combat;
  check(db && spec.build===catalog.build,'需要匹配的战斗数据');
  if (spec.datasetRevision) check(spec.datasetRevision===catalog.revision,'面板数据版本不同');
  if (spec.combatRevision) check(spec.combatRevision===db.revision,'战斗数据版本不同');
  const {talents=[],startupUs=0,panelGroups={},...basic}=spec;
  for(const [key,value] of Object.entries(panelGroups)){
    check(spec.kind==='panel' && ['weapon','gear','reload','rpm','range'].includes(key),'未知的面板既有加成组');
    number(value,'面板既有加成',-0.999999);
  }
  integer(startupUs,'武器操作准备时间');
  const defs=new Set(), contributions=[], limits=[];
  const augments=[], cores={red:0,blue:0,yellow:0};
  if (spec.extraMechanisms!==undefined) {
    check(spec.kind==='loadout','额外机制需要完整配装');
    keys(spec.extraMechanisms,['whiplash'],'extraMechanisms');
    check(spec.extraMechanisms.whiplash===undefined || typeof spec.extraMechanisms.whiplash==='boolean','whiplash must be boolean');
  }
  let whiplash,weaponTalentUid,weaponSwitchBonus=0,sidearmSwitchBonus=0;
  let weapon, native=null, sums={},unlocked=[], criticalOverride=0;
  let intrinsicHead=0,headFloor;
  if (spec.kind==='panel') {
    delete basic.combatRevision;
    weapon=normalizeBuild(catalog,basic);
    sums=weapon.sums??sums;
    contributions.push({source:'已包含配装的输入面板',stat:'volley',value:weapon.panel.volley});
  } else {
    check(['model','loadout'].includes(spec.kind),'输入模式无效');
    const complete=spec.kind==='loadout';
    if (complete) {
      check(Object.keys(spec.weapons??{}).every(s=>weaponSlots.includes(s)),'未知武器栏位');
      const equipped=Object.entries(spec.weapons).filter(([,v])=>v);
      let exoticCount=0;
      for (const [s,v] of equipped) {
        if (v.expertise!==undefined) integer(v.expertise,'武器专精等级',0,MAX_EXPERTISE);
        check(v.holstered===undefined || typeof v.holstered==='boolean','武器携带状态无效');
        check(!v.holstered || s!==(spec.active??'primary'),'主武器不能收起');
        const item=equippedModel(catalog,v);
        check(item && (item.category==='Pistol')===(s==='sidearm'),'武器槽位不符 '+s);
        if (item.kind==='exotic') exoticCount++;
        if (s!==slot && v.prototype) {
          const {options}=resolvePrototypeSlots(catalog.prototypes,v.uid,v.prototype);
          if (v.prototype.augment) augments.push(equippedAugment(catalog.prototypes,v,options));
        }
        if (spec.extraMechanisms?.whiplash && s!==slot && item.uid===WHIPLASH) {
          check(!v.quality || v.quality===item.quality,'鞭挞品质不匹配');
          check(!Object.keys(v.mods??{}).length,'鞭挞的配件插槽已锁定');
          check(!v.talent,'鞭挞使用固定天赋');
          if (v.rolls) sidearmSwitchBonus=weaponRolls(catalog,item,v)
            .filter(r=>['switchSpeedBonus','weaponHandling'].includes(statistic(r.name,item.category))).reduce((sum,r)=>sum+r.value,0);
        }
      }
      check(exoticCount<=1,'最多装备一把奇特武器');
    }
    const entry=complete?spec.weapons[slot]:spec;
    native=equippedModel(catalog,entry);
    check(native,'武器型号未知或槽位为空');
    if (spec.extraMechanisms?.whiplash && slot===(spec.active??'primary')) {
      check(native.kind!=='exotic','鞭挞换弹与当前奇特武器不兼容');
    }
    const useWhiplash=spec.extraMechanisms?.whiplash && native.kind!=='exotic' && slot!=='sidearm';
    if(spec.kind==='model' && spec.skillTier!=null)sums.skillTier=integer(spec.skillTier,'技能分阶',0,6);
    if (entry.level!=null && entry.level!==native.level) throw new Unsupported(['该等级未投影']);
    if (entry.mode!=null && entry.mode!==native.mode) throw new Unsupported(['该射击模式未投影']);
    const isPrototype=complete && entry.prototype;
    if (entry.quality && entry.quality!==native.quality && !(isPrototype && entry.quality===catalog.prototypes.system.quality)) throw new Unsupported(['该品质未投影']);
    const support=weaponSupport(catalog,native);
    if (support.reasons.length) throw new Unsupported([native.name,...support.reasons]);
    const apply=(source,name,value,intrinsic=false)=>{
      const stat=statistic(name,native.category);
      if (intrinsic && stat==='headFlat') intrinsicHead+=value;
      contributions.push({source,name,stat,value});
    };
    const fixedSources=new Set(native.fixedMods.map(m=>m.uid));
    check(!(spec.modifiers??[]).some(m=>fixedSources.has(m.source)),'固定配件已计入');
    for (const m of native.fixedMods) for (const b of m.bonuses) apply('固定配件 '+m.uid,b.name,b.value/(b.unit==='%'?100:1),true);
    const equipPrototype=piece=>{
      const proto=resolvePrototype(catalog,piece,native.category);
      contributions.push(...proto.contributions);
      if (proto.talent) defs.add(proto.talent);
      if (proto.augment) augments.push(proto.augment);
      if (piece!==entry) for (const c of proto.contributions) if (c.core) cores[c.core]++;
      return proto;
    };
    if (isPrototype) {
      const {primary,talent,headCore}=equipPrototype(entry);
      intrinsicHead+=headCore;
      weaponTalentUid=talent;
      check(primary.status==='configured','Prototype weapon damage is unresolved');
      // Both endpoints have already passed through the native quality curve.
      native={...native,physicalNear:primary.physicalNear,physicalFar:primary.physicalFar,baseScale:1};
    } else received(catalog,native,entry.talent,defs);
    if (complete && !isPrototype) {
      for (const r of weaponRolls(catalog,native,entry)) {
        apply(native.name+' · '+r.name,r.name,r.value,r.intrinsic);
      }
    }
    if (complete) {
      for (const [s,uid] of Object.entries(entry.mods??{})) {
        const m=weaponAttachment(catalog,native,s,uid);
        for (const b of m.bonuses) {
          // Attachment templates include zero writes for unrelated stats. A nonzero
          // write needs its own native consumer; a translated label can mean another stat.
          if (b.value===0) continue;
          const stat=Object.hasOwn(nativeStat,b.native)?nativeStat[b.native]:null;
          if (!stat && b.native!=='WeaponMeleeDamageDefaultModBonus') throw new Unsupported([b.native]);
          contributions.push({source:m.name,name:b.name,stat,value:b.value});
        }
      }
      const level=entry.expertise??0;
      const expert=weaponExpertise(catalog,native.uid);
      if (level) {
        check(expert,'未投影此武器的精通公式');
        const {A,B,C}=expert.formula;
        apply('武器精通 '+level,'武器伤害',A*level*level+B*level+C);
      }
      if (useWhiplash) weaponSwitchBonus=contributions.filter(c=>['switchSpeedBonus','weaponHandling'].includes(c.stat)).reduce((sum,c)=>sum+c.value,0);
      unlocked=gearEffects(catalog,spec,apply,defs,limits,equipPrototype);
      watchAndSpecialization(catalog,spec,defs,contributions,native.category);
    }
    for (const [stat,value] of Object.entries(sumModifiers(spec.modifiers??[],'model'))) sums[stat]=value;
    contributions.push(...(spec.modifiers??[]).map(m=>({...m,included:true})));
    if (!complete) for (const t of talents) defs.add(t.uid);
    for (const uid of defs) {
      const def=describeTalent(catalog,uid);
      if (def.outsideWeaponDps || talents.find(t=>t.uid===uid)?.mode==='off') continue;
      if (!def.adapter) throw new Unsupported([def.name,def.reason]);
      if (def.adapter==='invested' && complete) {
        const mask=spec.gear?.mask;
        const offensive=(mask?.rolls??[]).filter(({rule})=>{
          const roll=db.rollRules[rule];
          // The ordinary investor pool also runs with only the base and combat projections.
          return !roll.core && ['ordinary_minor_critical_hit_chance','ordinary_minor_critical_hit_damage','ordinary_minor_weapon_handling'].includes(rule);
        }).length;
        contributions.push({source:def.name,stat:'criticalDamage',value:offensive*def.params[0]});
      }
      for (const v of passiveWrites(def,native.category)) contributions.push({...v,source:def.name});
    }
    // _bonus_dictionary feeds handling into each of these four independent character-sheet bonuses.
    for (let i=contributions.length-1;i>=0;i--) {
      const c=contributions[i];
      if (c.stat==='weaponHandling') contributions.splice(i,1,...['reloadSpeed','spreadBonus','recoilBonus','switchSpeedBonus']
        .map(stat=>({...c,stat,name:'武器控制力'})));
    }
    for (const c of contributions) if (c.stat && !c.included) sums[c.stat]=(sums[c.stat]??0)+c.value;
    criticalOverride = contributions
      .filter(c => c.stat === 'criticalChance' && String(c.source ?? '').startsWith('补正 · '))
      .reduce((sum, c) => sum + c.value, 0);
    if (useWhiplash) {
      const mainBonus=sums.switchSpeedBonus??0;
      whiplash=whiplashTiming(catalog,native,mainBonus,mainBonus-weaponSwitchBonus+sidearmSwitchBonus);
    }
    // All attachment writes above have an owner. The M1 helper otherwise includes fixed CHC itself.
    const base={...native,fixedMods:[]};
    headFloor=manualHeadFloor(spec.modifiers,intrinsicHead);
    const panel=modelAttributes(base,sums,Number(catalog.formulas.weapondamageheadcap.base),criticalOverride,headFloor);
    const ordinary=panel.mode==='FullAutoFireEvent'?'FullAutoFireEvent':'SemiAutoFireEvent';
    validatePanel({...panel,mode:ordinary});
    weapon={id:spec.id,uid:entry.uid,weaponUid:native.weaponUid,wikiId:isPrototype?catalog.prototypes.items[entry.uid].wikiId:native.wikiId,category:native.category,
      threatPerBullet:native.threatPerBullet,threatAttributeUid:catalog.formulas.threatperbulletfinal.uid,panel,
      source:spec.kind,targetBonuses:{health:sums.healthDamage??0,ordinaryArmor:sums.armorDamage??0,outOfCover:sums.outOfCoverDamage??0}};
  }
  const ids=new Set();
  for (const control of talents) {
    check(control && !ids.has(control.uid),'同一天赋必须使用唯一策略');ids.add(control.uid);
    if (spec.kind==='loadout') {
      // A shared control may belong to another equipped weapon. Only the active weapon receives it.
      if (!defs.has(control.uid)) {
        const other=Object.entries(spec.weapons).some(([s,v])=>{
          if (!v || s===slot) return false;
          if (v.prototype) return prototypeTalent(prototypeOptions(catalog.prototypes,v.uid),v.prototype,catalog.prototypes)===control.uid;
          return v.talent===control.uid || grantOptions(catalog,v.uid,v.quality??'Orange').fixed.includes(control.uid);
        });
        check(other,'天赋未由当前配装授予');continue;
      }
    } else defs.add(control.uid);
  }
  const controls=[...defs].map(uid=>{
    const def=describeTalent(catalog,uid);
    return {def,control:talents.find(v=>v.uid===uid)??{uid,mode:def.outsideWeaponDps?'off':'auto'}};
  });
  for (const {def,control} of controls) {
    if (Object.hasOwn(control,'marks')) {
      check(def.adapter==='negotiator' && ['auto','max'].includes(control.mode),'仅自动或满层模式的敌对谈判可指定 marks');
      if (control.marks!==undefined) integer(control.marks,'谈判者标记数 marks',1,negotiatorMarkCap(def,controls));
    }
    if (!def.adapter && control.mode!=='off') throw new Unsupported([def.name,def.reason]);
    check(def.controls.includes(control.mode),'不适用的天赋控制策略 '+def.name);
    if (native && control.mode==='off' && ['binary','charge','bulletKing'].includes(def.adapter) &&
        grantOptions(catalog,native.uid,native.quality).fixed.includes(def.uid)) {
      throw new Unsupported([native.name+' 的扳机或供弹方式需要固定天赋']);
    }
    if (spec.kind==='panel' && def.adapter==='passive' && control.mode!=='off') {
      throw new Unsupported([def.name+' 是静态属性，请计入最终面板']);
    }
  }
  if (limits.length) throw new Unsupported(limits);
  if (spec.kind==='loadout') for (const piece of Object.values(spec.gear??{})) {
    if (piece?.prototype) continue;
    for (const roll of piece?.rolls??[]) {
      const color=db.rollRules[roll.rule].core;
      if (Object.hasOwn(cores,color)) cores[color]++;
    }
  }
  return {...weapon,inputRevision:configRevision(spec),native,sums,slot,controls,contributions,unlocked,startupUs,cores,panelGroups,
    ...(headFloor!==undefined && {headFloor}),
    ...(weaponTalentUid!==undefined && {weaponTalentUid}),
    ...(augments.length && {prototypeAugments:resolveAugments(catalog.prototypes,augments,sums.augmentEfficiency??0)}),
    ...(whiplash && {extraMechanisms:{whiplash}}),
    criticalOverride, criticalCap:spec.kind==='panel'?spec.panel.criticalCap??0.6:Math.min(1,0.6+(sums.capBonus??0)+Math.max(0,criticalOverride)),
    nativeMechanics:native?db.weapons[native.uid]:null,headCap:Number(catalog.formulas.weapondamageheadcap.base)};
}
