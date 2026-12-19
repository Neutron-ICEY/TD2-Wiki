// These scopes refer to the ordinary PvE weapon loop. Retain the original tooltip
// and the native UID in the audit so similarly named grants remain distinguishable.
const outside = 'outside', pending = 'pending', unknown = 'unknown';
const groups = [
  [outside, '队友辅助击杀后可在队友增益中启用掩体外伤害。自身标记与辅助击杀时序未模拟。', ['talent_gearset_field_general_4pc','talent_gearset_field_general_chest']],
  [outside, '超载脉冲可在队友增益中启用，作用于受脉冲影响的目标。', ['warlock_skill_talent_pulse_tier_7_group_buff']],
  [outside, '对其他队员生效，使用队友增益中的战术链接。', ['specialization_tac_link_1','specialization_tac_link_2','specialization_tac_link_3','talent_specialization_flamethrower_taclink']],
  [outside, '回复、抗性或加成装甲。普通射击的命中、伤害、弹量和射速不取该值。', [
    'warlock_talent_cover_to_cover_grants_group_bonus_armor','warlock_talent_shield_grants_invulnerable_and_group_bonus_armor',
    'warlock_talent_exotic_chest_mk1','talent_gloves_damage_done_crits_restore_health_and_armor',
    'talent_chest_bonus_health_increases_life_on_kill','talent_slot_equipped_armor_increased_while_reloading',
    'warlock_talent_disables_grants_nearby_bonus_armor','warlock_talent_nearby_enemies_grant_bonus_armor',
    'talent_exotic_backpack_quick_fix_combat_medic','talent_exotic_bob_and_weave','talent_exotic_chest_provocator_challenger',
    'talent_exotic_kneepads_impervious','talent_exotic_escape_plan','talent_gearset_stoic','talent_gearset_foundrybulwark',
    'talent_gearset_ortizreficere','talent_damage_from_skills_repairs_armor','talent_gearset_hotshot_headache_chest',
    'talent_gearset_from_the_shadows_into_the_light_backpack','talent_gearset_apex_protocol_backpack',
  ]],
  [outside, '作用于技能、治疗、手雷或部署物，需要对应的输出或生存循环。', [
    'warlock_talent_exotic_backpack_mk1a','warlock_talent_exotic_backpack_mk1b','talent_gearset_chest_increased_interest','warlock_talent_armor_kits_overcharge','warlock_talent_status_effects_increase_skill_damage_and_repair',
    'warlock_talent_shock_enemies_near_deployed_skills','talent_exotic_gloves_mk1_a','talent_exotic_holster_shocker_punch_defibrillator',
    'talent_gearset_hardwired','talent_gearset_minionmancer','talent_gearset_paladin','talent_gearset_team_fortress',
    'talent_gearset_ortizexuro','talent_gearset_backpack_over_engineered','talent_gearset_ongoingdirective_5piece',
    'talent_gearset_spontaneous_combustion','talent_gearset_field_general','warlock_skill_talent',
  ]],
  [outside, '触发需要友军、技能部署或治疗、敌方受击行为；固定单人射击没有该事件。', [
    'warlock_talent_deployed_skills_boost_allies','warlock_talent_healing_allies_buffs_them','warlock_talent_exotic_holster_mk2',
    'talent_exotic_gloves_exodus_gloves_smoke_screen','talent_exotic_gloves_over_the_top','virginia_talent_exotic_mask_catalyst_chemical_agent',
    'warlock_talent_exotic_mask_mk3','talent_exotic_rifle_transfusion',
    'talent_gearset_systemcorruption','talent_gearset_tipofthespear',
  ]],
  [outside, '当前射击场景没有守护者技能部署事件，未计入伤害放大。', ['talent_exotic_subjugate']],
  [outside, '单目标射击未计入额外标记与多目标伤害平摊。', ['talent_weapon_on_my_mark']],
  [outside, '该效果操作特有弹药、备弹、工具或控制状态，不直接写入普通子弹伤害。', [
    'talent_signature_','talent_specialization_flamethrower_signatureweapon','talent_specialization_gunner_weaponbonusarmor',
    'talent_holster_kill_status_effected_random_chance_grant_special_ammo','talent_weapon_watergun','talent_snowmaker_flurry',
  ]],
  [unknown, '需确认爆头击杀后的爆炸基数、可受击实体及爆炸诱发出血的结算。', ['warlock_talent_exotic_pistol_mk2']],
  [unknown, '队友已标记的敌人可启用易伤。自身逐目标瞄准、离开视线与重新获取计时未确认。', ['talent_exotic_mask_aiming_pulses_and_increases_damage']],
  [unknown, '步枪命中和爆头翻牌。手牌概率、洗牌与剩余强化弹的交接未核实，胸甲和背包依赖同一手牌结算。', ['talent_gearset_acesandeights']],
  [unknown, '需核实被传播状态的归属、继承的剩余时长和冷却内的重复传播。', ['talent_mask_status_effects_spread','talent_backpack_status_effects_spread']],
  [unknown, '持续伤害取震荡手雷的有效伤害基数，再受状态效果属性修正。正式武器投影未提供已核验的该基数与逐跳端点。', ['warlock_talent_exotic_mask_mk2']],
  [unknown, '需从所有交战实体判定最低品阶；现有靶场没有完整的交战成员及敌人分档。', ['talent_exotic_mask_weakest_link']],
  [unknown, '单敌人不能标记。仍需核对多敌人交战边界及对未标记者的加成，不能把标记者对玩家的增伤当成玩家武伤。', ['talent_exotic_ostracize']],
  [unknown, '向邻近另一敌人转移部分伤害，单敌人时正常；转移基数、第二实体选择和装甲分支仍待核实。', ['talent_kneepads_turmoil_bewildered']],
  [pending, '收枪计时和首发倍率已知；正式固定武器循环没有从收起切入手枪的动作，也未接入首发强制爆头。', ['talent_exotic_holster_mk1_a']],
  [pending, '需把合格副武器天赋授予主武器。原生资格检查对换枪类天赋的排除清单尚未闭合。', ['talent_exotic_abridged']],
  [pending, '两组增益和持续时间已知；主副武器交替切换、激活后弹匣快照及重切覆盖尚未接入正式循环。', ['talent_exotic_holster_equalizer_counterpoise']],
];
export function unresolvedScope(row) {
  const key = row.native.toLowerCase().replace(/_perfect(?:ed)?$/, '');
  for (const [category, reason, names] of groups)
    if (names.some(name => key === name || key.startsWith(name + '_') || name.endsWith('_') && key.startsWith(name)))
      return {category, reason};
  if (key.startsWith('talent_watch_')) return {category:outside,reason:'该手表节点只写入生存、技能或备弹属性。'};
  if (row.grants.includes('specialization_grid'))
    return {category:outside,reason:'专精节点的目标是特有武器、队友、补给、技能或生存；此分支不产生普通武器命中伤害。'};
  return null;
}
