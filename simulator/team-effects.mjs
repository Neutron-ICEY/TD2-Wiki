import {check} from './contracts.mjs';

// A team window is an explicit grant. Wearing its source does not grant it to the wearer.
const external = {
  talent_gearset_field_general_4pc:'fieldGeneral',
  talent_gearset_field_general_chest:'fieldGeneralChest',
  warlock_skill_talent_pulse_tier_7_group_buff:'weakness',
  talent_exotic_mask_aiming_pulses_and_increases_damage:'attackOrder',
  specialization_tac_link_1:'sharpshooter',
  specialization_tac_link_2:'demolitionist',
  specialization_tac_link_3:'survivalist',
  talent_specialization_flamethrower_taclink:'firewall',
};
const recipients = {
  future:'player', coyote:'player', opportunistic:'target', vindictive:'player', overwatch:'player',
  patriot:'target', bond:'player', fieldGeneral:'player', scorpio:'target', weakness:'target',
  attackOrder:'target', startling:'player', sharpshooter:'player', demolitionist:'player',
  survivalist:'player', firewall:'player',
};

export function teamRole(key, adapter) {
  const family=external[key]??adapter;
  return recipients[family] ? {teamAdapter:family,teamRecipient:recipients[family]} :
    family==='fieldGeneralChest' ? {teamAdapter:family} : {};
}

export function validateTeamEffect(def,e) {
  check(def?.teamRecipient,'该队友增益尚未适配');
  check(e.recipient===def.teamRecipient,'队友效果受益者不匹配');
  if (e.chest!==undefined) {
    check(typeof e.chest==='boolean','队友增益 chest 必须是布尔值');
    check(['future','fieldGeneral'].includes(def.teamAdapter),'仅队友地面控制和举手之劳可指定 chest');
  }
  if (e.backpack!==undefined)
    check(def.teamAdapter==='patriot' && typeof e.backpack==='boolean','仅队友红、白及蓝可指定布尔值 backpack');
}

// Use the same native parameter and upgrade for the event loop, selectors and stat breakdown.
export function teamBonuses(def,e,support) {
  const p=def.params;
  switch (def.teamAdapter) {
  case 'future':return {gearTalentDamage:p[0]+(e.chest?support('futureChest')[2]:0)};
  case 'overwatch':return {gearTalentDamage:p[1]};
  case 'opportunistic':return {amp:p[0]};
  case 'vindictive':return {criticalChance:p[1],criticalDamage:p[2]};
  case 'patriot':return {amp:p[1]+(e.backpack?support('patriotPack')[6]:0)};
  case 'bond':return {criticalDamage:p[1]};
  case 'fieldGeneral':return {outOfCoverDamage:p[3]+(e.chest?support('fieldGeneralChest')[0]:0)};
  case 'scorpio':return {amp:p[5]};
  case 'weakness':return {amp:p[0]};
  case 'attackOrder':return {amp:p[2]};
  case 'startling':return {outOfCoverDamage:p[1]};
  case 'sharpshooter':return {headFlat:p[0]};
  case 'demolitionist':return {outOfCoverDamage:p[0]*0.01};
  // talentrule_specialization_survivalist_taclink(2) declares a literal 1.1 modifier.
  case 'survivalist':return {amp:0.10};
  case 'firewall':return {amp:p[0]};
  case 'coyote':return {}; // distance band depends on the current shot
  default:throw new TypeError('未知队友增益 '+def.name);
  }
}

export function activeTeamEffect({entry:e,def},now,victim,distance,flags) {
  if (now<e.startUs || now>=e.endUs || (e.targetId && e.targetId!==victim.id)) return false;
  const m=e.distanceM??0,p=def.params;
  if (e.radiusM!=null && m>e.radiusM) return false;
  switch (def.teamAdapter) {
  case 'future':return flags.armor===1;
  case 'bond':case 'vindictive':return m<=p[0];
  case 'fieldGeneral':return m<=p[5];
  case 'sharpshooter':return e.enemyDistanceM==null || distance<e.enemyDistanceM;
  case 'firewall':return e.enemyDistanceM==null || e.enemyDistanceM<=p[1];
  default:return true;
  }
}
