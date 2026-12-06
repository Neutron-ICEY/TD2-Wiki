import {check,number} from './contracts.mjs';

export const WHIPLASH='B005013569A7CF8100056F48118E48CD';
const SWITCH_BONUS='4F5DDEA25410024900001B190DD20269';

// Steam 26862566, raw_files/rogue/game system data/juice/weapon/.
// myWeaponSwitchSpeedMultiplier affects draw and holster (weapon.fruit:742).
// These are the non-default overrides in the supported long-gun and Rhino lineages.
const ownerSpeed=new Map([
  ['player_weapon_assaultrifle_acr_t3.mweapon',1.4], // line 10
  ['player_weapon_assaultrifle_m4_t2.mweapon',1.4], // line 17
  ['player_weapon_rifle_m4_t1.mweapon',1.4], // line 96
  ['player_weapon_rifle_m4_t2.mweapon',1.4], // line 96
  ['player_weapon_rifle_gilboadbr_exotic.mweapon',1.4], // line 95
  ['player_weapon_marksmanrifle_scar.mweapon',1.05], // line 123
  ['player_weapon_rifle_scar.mweapon',1.05], // line 125
  ['weapon_pistol_v1.mweapon',1.55], // line 126
]);

function phaseSeconds(weapon,bonus) {
  const speed=weapon.lineage.map(path=>ownerSpeed.get(path.split('/').at(-1))).find(v=>v!==undefined)??1;
  // Standing in-combat full clips, hun_animsys_player.manimsysbin.decompiled:
  // long gun 191666/191713, pistol 191854/191901. Use the complete animation
  // phases as the simulator clock; cancel frames are not measured.
  // weapon_dictionary.mdict:1374,1378,1382. The local-player branch of
  // player_weaponswitch_logic.mcompoundnode.decompiled (36-39,71,96,151,598-609)
  // feeds the reciprocal of the clamped switch multiplier to Animation:LengthScale.
  const multiplier=speed*Math.max(0.00001,1+bonus);
  return 0.66666669/Math.max(1,Math.min(2,multiplier));
}

export function whiplashTiming(catalog,main,mainBonus,sidearmBonus) {
  const pistol=catalog.weapons.find(w=>w.uid===WHIPLASH);
  const fixed=catalog.combat.grants[WHIPLASH].ExoticFixed;
  const param=fixed.flatMap(uid=>catalog.combat.talents[uid].params)
    .find(p=>p.key==='talent_exotic_pistol_faster_than_reloading_holster_duration');
  const cooldownUs=Math.round(number(param?.value,'Whiplash holster duration',0)*1e6);
  const bonuses=pistol.fixedMods.flatMap(m=>m.bonuses).filter(b=>b.uid===SWITCH_BONUS);
  check(bonuses.every(b=>b.unit==='%'),'Unknown Whiplash switch speed unit');
  const pistolBonus=sidearmBonus+bonuses.reduce((sum,b)=>sum+b.value/100,0);
  const legUs=Math.round(1e6*(phaseSeconds(main,mainBonus)+phaseSeconds(pistol,pistolBonus)));
  return {cooldownUs,legUs,roundTripUs:2*legUs,basis:'standing-full-animation-phases'};
}
