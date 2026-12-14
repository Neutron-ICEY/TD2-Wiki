import {check, freeze, readProjection} from './contracts.mjs';

export async function readCatalogPayload(bytes,name) {
  const text = typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes);
  const start = /^\{"sha256":"([0-9a-f]{64})","data":\n/.exec(text);
  check(start && text.endsWith('\n}\n'), 'Invalid '+name.toLowerCase()+' projection');
  const payload = text.slice(start[0].length,-3);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload)));
  const revision = [...digest].map(v=>v.toString(16).padStart(2,'0')).join('');
  check(revision===start[1], name+' projection checksum mismatch');
  return {...JSON.parse(payload),revision};
}

export async function readCombatCatalog(baseBytes, combatBytes) {
  const base = await readProjection(baseBytes);
  const combat = await readCatalogPayload(combatBytes,'Combat');
  check(combat.schema===2 && combat.build===base.build && combat.baseRevision===base.revision,'Combat and base revisions differ');
  check(base.weapons.every(w=>combat.weapons[w.uid]) && base.talents.every(t=>combat.talents[t.uid]),'Broken combat catalog bindings');
  return freeze({...base, combat});
}

export const slots = ['mask','chest','holster','backpack','gloves','kneepads'];
export const weaponSlots = ['primary','secondary','sidearm'];
export const slotNames = {mask:'面具',chest:'胸甲',backpack:'背包',holster:'枪套',gloves:'手套',kneepads:'护膝',
  primary:'主武器',secondary:'副武器',sidearm:'手枪'};

const attributes = {
  '技能分阶':'skillTier','技能分阶数':'skillTier',
  '武器伤害':'weaponDamage','暴击机率':'criticalChance','暴击率':'criticalChance','暴击伤害':'criticalDamage',
  '爆头伤害':'headFlat','子弹':'magazineFlat','弹匣容量':'magazineBonus','装弹速度':'reloadSpeed','装填速度':'reloadSpeed',
  '武器控制力':'weaponHandling','武器控制':'weaponHandling','准确度':'spreadBonus','稳定度':'recoilBonus','切换速度':'switchSpeedBonus',
  '射速':'rpmBonus','有效射程':'rangeBonus','对生命值的伤害':'healthDamage','生命值伤害':'healthDamage',
  '对装甲的伤害':'armorDamage','装甲伤害':'armorDamage',
  '对掩体外目标的伤害':'outOfCoverDamage','掩体外目标伤害':'outOfCoverDamage','对离开掩体目标的伤害':'outOfCoverDamage',
};
const categories = {'突击步枪伤害':'AssaultRifle','冲锋枪伤害':'SubMachinegun','霰弹枪伤害':'Shotgun','射手步枪伤害':'SniperRifle',
  '手枪伤害':'Pistol','轻机枪伤害':'LightMachinegun','步枪伤害':'Rifle','特有武器伤害':'SignatureWeapon'};
export function statistic(name,category) {
  if (Object.hasOwn(categories,name)) return categories[name]===category ? 'typeDamage' : null;
  return attributes[name]??null;
}
export const nativeStat = {
  SkillPowerFlatBonus:'skillTier',
  WeaponDamageModBonus:'weaponDamage',WeaponDamageMultiplierHeadFlatBonus:'headFlat',
  WeaponCriticalHitChanceFlatBonus:'criticalChance',WeaponCriticalHitDamageFlatBonus:'criticalDamage',
  WeaponClipSizeModBonus:'magazineBonus',WeaponClipSizeFlatBonus:'magazineFlat',WeaponReloadTimeMSModBonus:'reloadSpeed',
  WeaponRPMModBonus:'rpmBonus',WeaponRangeOptimalModBonus:'rangeBonus',WeaponHandlingModBonus:'weaponHandling',
  WeaponRecoilKickModBonus:'recoilBonus',WeaponRecoilModBonus:'recoilBonus',
  WeaponSpreadSizeModBonus:'spreadBonus',WeaponAccuracyModBonus:'spreadBonus',WeaponSwitchingSpeedModBonus:'switchSpeedBonus',
  WeaponCriticalHitChanceDefaultFlatBonus:'criticalChance',WeaponCriticalHitDamageDefaultFlatBonus:'criticalDamage',
};
export const nativeCategory = {AssaultRifleDamageModBonus:'AssaultRifle',LMGDamageModBonus:'LightMachinegun',SMGDamageModBonus:'SubMachinegun',
  PistolDamageModBonus:'Pistol',RifleDamageModBonus:'Rifle',MarksmanRifleDamageModBonus:'SniperRifle',ShotgunDamageModBonus:'Shotgun',
  SignatureDamageModBonus:'SignatureWeapon'};
export function passiveStat(key,category) {
  if (key==='WeaponDamageMultiplierHeadMarksmanRifleFlatBonus') return category==='SniperRifle'?'headFlat':null;
  if (key==='WeaponDamageMultiplierHeadRifleFlatBonus') return category==='Rifle'?'headFlat':null;
  return nativeStat[key]??(nativeCategory[key]===category?'typeDamage':null);
}
export function grantOptions(catalog,uid,quality) {
  const entry=catalog.combat.grants[uid]??{};
  return {fixed:entry[quality+'Fixed']??[],choice:entry[quality+'Choice']??[]};
}
