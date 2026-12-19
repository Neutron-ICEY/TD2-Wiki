import {unresolvedScope} from './talent-scope.mjs';
import {grantOptions,nativeCategory,nativeStat,passiveStat} from './catalog.mjs';
import {teamRole} from './team-effects.mjs';

const adapters = {
  talent_specialization_technician_dismantling_tier1:'dismantling',talent_specialization_technician_dismantling_tier2:'dismantling',
  talent_specialization_technician_dismantling_tier3:'dismantling',talent_specialization_technician_dismantling_tier4:'dismantling',
  talent_exotic_gear_loaded_for_bear:'afterburn',
  talent_gearset_truepatriot_5piece:'patriot',talent_gearset_truepatriot_warlock_chest:'patriotChest',
  talent_gearset_truepatriot_warlock_backpack:'patriotPack',talent_gearset_virtuoso_4pc:'virtuoso',
  talent_gearset_virtuoso_chest:'virtuosoChest',talent_gearset_virtuoso_back:'virtuosoPack',
  talent_gearset_camaraderie_4pc:'camaraderie',talent_gearset_camaraderie_chest:'camaraderieChest',
  talent_gearset_camaraderie_back:'camaraderiePack',talent_exotic_chest_bond:'bond',
  warlock_talent_exotic_chest_mk2:'ridgeway',talent_exotic_backpack_adaptation:'adaptation',
  talent_exotic_chest_firm_intent:'firmIntent',
  talent_gearset_from_the_shadows_into_the_light:'umbra',talent_gearset_from_the_shadows_into_the_light_chest:'umbraChest',
  talent_gearset_apex_protocol_4piece:'apexProtocol',talent_gearset_apex_protocol_chest:'apexChest',
  talent_specialization_gunner_emplacement:'emplacement',talent_specialization_gunner_coupler_tier1:'coupler',
  talent_specialization_gunner_coupler_tier2:'coupler',talent_specialization_gunner_coupler_tier3:'coupler',
  talent_mask_headshots_blind_target:'trauma',talent_chest_headshots_blind_target:'trauma',
  talent_weapon_headshot_apply_confuse:'headConfuse',talent_exotic_mask_invested:'invested',
  talent_gearset_throttle_control_4pc:'throttle',talent_gearset_throttle_control_chest:'throttleChest',
  talent_gearset_throttle_control_back:'throttlePack',talent_gearset_ongoingdirective_chest:'directiveChest',
  talent_gearset_hotshot_headache_backpack:'hotshotPack',talent_gearset_hotshot_headache_chest:'hotshotChest',
  talent_gearset_breaking_point_4pc:'breakingPoint',talent_gearset_breaking_point_chest:'breakingChest',
  talent_gearset_breaking_point_back:'breakingPack',
  talent_gearset_shocktrooper_4pc:'hunterFury',talent_gearset_shocktrooper_chest:'hunterChest',
  talent_gearset_shocktrooper_backpack:'hunterPack',talent_gearset_contagion_backpack:'eclipsePack',
  talent_gearset_contagion_4pc:'eclipse',talent_gearset_contagion_chest:'eclipseChest',
  talent_exotic_backpack_redmoon:'redMoon',talent_holster_swap_weapons_after_kill_increases_weapon_damage:'gunslinger',
  talent_gearset_courtesy_4pc:'courtesy',talent_gearset_courtesy_chest:'courtesyChest',
  talent_gearset_season08_4pc:'heartbreaker',talent_gearset_season08_chest:'heartbreakerChest',
  talent_gearset_season08_backpack:'heartbreakerPack',
  talent_gearset_strikersbattlegear_warlock:'striker',talent_gearset_strikersbattlegear_warlock_chest:'strikerChest',
  talent_gearset_strikersbattlegear_warlock_backpack:'strikerPack',warlock_talent_crits_increase_damage:'obliterate',
  talent_weapon_critical_hits_increase_reload_speed:'fastHands',talent_rifle_critical_hits_bullets_return:'boomerang',
  warlock_talent_headshot_kills_increase_next_weapon_hit:'headhunter',talent_gearset_negotiatorsdilemma_6piece:'negotiator',
  talent_gearset_negotiatorsdilemma_warlock_chest:'negotiatorChest',talent_gearset_negotiatorsdilemma_warlock_backpack:'negotiatorPack',
  talent_exotic_lmg_mk1_a:'plague',talent_exotic_rifle_mk1:'binary',warlock_talent_exotic_lmg_mk2:'bulletKing',
  talent_exotic_marksman_mk1:'charge',talent_weapon_damage_increased_by_range:'ranger',
  talent_weapon_low_ammo_gives_weapon_damage_buff:'optimist',talent_weapon_half_ammo_lowers_fire_rate_increases_weapon_damage:'measured',
  talent_lmg_reloading_from_empty_increases_damage_and_fire_rate:'frenzy',talent_weapon_missed_shots_in_cover_have_chance_to_return:'lucky',
  talent_weapon_missing_armor_increases_critical_hit_damage:'strained',talent_weapon_critical_hit_kills_increase_weapon_damage:'killer',
  talent_weapon_kills_close_range_increases_weapon_damage:'close',talent_weapon_bodyshots_increase_headshot_damage:'breadbasket',
  talent_chest_increased_weapon_damage_while_not_getting_hit:'vigilance',talent_back_skill_damage_increases_weapon_damage:'spark',
  warlock_talent_standing_near_allies_increases_damage:'companion',talent_mask_increased_damage_to_pulsed:'spotter',
  talent_gloves_destroy_weakpoint_increases_damage_done_from_all_sources:'opportunistic',warlock_talent_exotic_mask_mk1:'coyote',
  talent_exotic_lmg_startling:'startling',warlock_talent_exotic_marksman_mk2:'mantis',
  talent_exotic_mmr_high_priority_target:'shroud',talent_exotic_weapon_vindicator:'vindicator',
  talent_weapon_ensnare_headshot_summerevent_y8s2:'rabidD50',talent_exotic_weapon_prima_donna:'primaDonna',
  warlock_talent_exotic_assault_rifle_mk3:'bighorn',talent_mmr_first_shot_deals_increased_body_damage:'firstBlood',
  talent_exotic_smg_gangland_hit:'ganglandHit',talent_exotic_weapon_dragons_breath:'dragonsBreath',
  talent_exotic_weapon_confirm_execute:'confirmExecute',talent_exotic_weapon_voracious:'voracious',
  talent_exotic_rifle_mk3_a:'diamondback',talent_gimmick_weapon:'roamingShot',
  talent_gearset_futureiniative_warlock:'future',talent_gearset_futureiniative_warlock_chest:'futureChest',
  talent_weapon_increased_damage_to_burn:'ignited',talent_weapon_increased_damage_to_status_affected:'sadist',
  talent_weapon_increased_damage_to_blind:'eyeless',talent_weapon_bonus_weapon_damage_to_enemies_under_status_effect:'statusDamage',
  warlock_talent_weapon_hits_increase_skill_damage_and_skills_increase_weapon_damage:'inSync',
  talent_weapon_reload_from_empty_increases_mag_capacity:'overflow',talent_mask_headshots_increase_headshot_damage:'concussion',
  warlock_talent_exotic_rifle_mk4:'primers',talent_gearset_hotshot_headache:'hotshot',talent_gearset_ongoingdirective_6piece:'directive',
  warlock_talent_exotic_kneepads_mk2:'parkour',talent_exotic_assault_rifle_vector_mk2:'chameleon',
  talent_rifle_headshots_increase_weapon_damage:'rifleman',warlock_talent_scope_aiming_increases_damage:'focus',
  talent_weapon_sledgehammer:'sledgehammer',
  warlock_talent_damage_dealt_and_damage_taken_increased:'glass',
  talent_kneepads_increase_total_damage_while_in_cover:'composure',
  warlock_talent_exotic_backpack_mk2:'memento',warlock_talent_exotic_smg_mk2:'breatheFree',
  talent_exotic_assault_rifle_magpulpdr:'capacitor',
  talent_exotic_weapon_the_senate_actum_est:'actumEst',talent_weapon_thunder_strike:'thunder',
  talent_weapon_suppression_increase_weapon_damage:'overwhelm',
  talent_shotgun_reload_increases_damage_based_on_number_of_shells:'pumped',
  talent_shotgun_body_kills_refill_magazine_and_increase_damage:'pummel',
  warlock_talent_bonus_armor_grants_damage:'intimidate',
  warlock_talent_shield_damage_grants_group_bonus_armor:'protector',
  talent_exotic_kneepads_mk1_a:'standGround',
  talent_weapon_status_affected_kills_increase_group_crit_chance:'vindictive',
  talent_weapon_flatline:'flatline',talent_chest_kills_increase_weapon_damage_based_on_armor:'unstoppable',
  talent_smg_swap_to_this_increases_weapon_stability:'unwavering',talent_assault_rifle_full_reload_increases_handling:'onEmpty',
  talent_weapon_headshot_kills_increase_skill_power:'spike',talent_weapon_kills_repair_armor:'preservation',
  talent_weapon_boiling_point:'boiling',
  talent_weapon_immobilize:'immobilize',talent_weapon_addle:'addle',
  talent_weapon_technophobia:'technophobia',talent_weapon_streamline:'streamline',
  talent_weapon_behindyou:'behind',talent_weapon_destroying_weakpoints_grant_weapon_damage:'weakpointDamage',
  talent_weapon_cover_to_cover_increase_damage:'coverMoveDamage',talent_weapon_brazen:'brazen',
  talent_weapon_headshot_kills_increase_skill_healing:'reformation',talent_weapon_hits_increase_weapon_handling:'steadyHanded',
  talent_pistol_kills_have_chance_to_refill_magazine:'salvage',talent_mmr_no_armor_increases_headshot_damage:'naked',
  talent_kneepads_increase_weapon_handling_after_entering_cover:'braced',talent_specialization_gunner_barrage:'barrage',
  talent_gloves_damage_done_increased_to_status_affected:'wicked',warlock_talent_staying_in_cover_grants_group_damage:'overwatch',
  talent_weapon_stabilize:'stabilize',talent_exotic_pistol_mk1_a:'liberty',talent_exotic_smg_mpx:'backfire',
  talent_exotic_smg_mk1:'chatterbox',talent_exotic_assault_rifle_caduceus:'caduceus',
  talent_smg_rpm_decrease_optimal_range_increase_based_on_ammo_remaining:'outsider',
  talent_weapon_focused:'determined',talent_weapon_perfectly_focused:'perfectDetermined',
  talent_pistol_killing_downed_increases_crit_on_next_swap:'finisher',talent_weapon_back_and_forth:'exchange',
  talent_exotic_weapon_busy_little_bee:'busyBee',warlock_talent_weapon_swap_to_different_weapon_grants_damage:'versatile',
  talent_exotic_weapon_strega_unnerve:'strega',talent_exotic_shotgun_cryesix12:'scorpio',
  talent_exotic_ardent:'ironLung',warlock_talent_exotic_marksman_svd_01:'dreadEdict',
  talent_exotic_lmg_rpk74_pakhan:'pakhan',talent_exotic_weapon_big_alejandro:'alejandro',
  talent_weapon_blossom_harvest:'blossom',talent_weapon_precision_strike:'precisionStrike',
  talent_exotic_pistol_restrained:'restrained',talent_exotic_g36_enhanced_assault_rifle:'convergence',
  talent_exotic_pistol_overhere:'mosquito',talent_exotic_assault_rifle_pandoran_harmony:'pandora',
};
const notes = {
  dismantling:'仅对场景标明的机械 NPC 应用原生乘算修正。',afterburn:'普通弹丸对目标独立积层。开始装填或切换武器时，以最后一次原生最大物理伤害快照结算各目标层数。',
  patriot:'按原生顺序轮换旗色，命中时给该目标写入红旗承伤。白旗治疗、蓝旗减伤与满旗死亡爆炸不计入普通子弹。',
  patriotChest:'缩短旗色轮换间隔。',patriotPack:'增加红旗目标的承伤修正。',
  virtuoso:'按击杀距离分别授予限时类别武伤和爆头伤害，交替击杀达到门槛后进入合奏。',virtuosoChest:'提升两组类别武伤。',virtuosoPack:'减少合奏所需层数。',
  camaraderie:'追踪目标标记与本人贡献的武器击杀，每次合格击杀只计一位参与者，并按原生间隔衰减。',camaraderieChest:'提高同时标记上限。',camaraderiePack:'提高每层武伤。',
  bond:'范围内有盟友或技能物品时增加暴击伤害，取最高一档。',ridgeway:'近距命中施加出血。仅用已指定的状态时长，不推算出血跳伤或自身修复。',
  startling:'压制后增加对离开掩体目标的伤害，与队友提供的惊愕取最高值。',
  adaptation:'逐次命中、击杀与场景受击累积红蓝层，满层转换武伤。',firmIntent:'单弹丸合格命中消耗强制爆头并进入冷却。多弹丸及特殊部位顺序未确认，保留原命中分布。',
  umbra:'在掩体内按秒积层，出掩体后获得暴伤和射速并按移动状态衰减。装甲恢复不产生武器伤害。',umbraChest:'增加弃暗层数上限和掩体内每秒增量。',
  apexProtocol:'普通武器命中累积基础层，达到门槛后刷新限时武伤与技能分阶。基础衰减按未部署守护者计算。',apexChest:'加成满层期间，技能命中实际目标后限时增强伤害。',
  invested:'仅此面具的红色非核心词条增加暴击伤害。',coupler:'原生规则按装填完成次数授予下一次装填加速。',
  emplacement:'在同处停留满指定时间后获得武器控制力。',trauma:'头、身躯命中各自按冷却施加异常，异常自身伤害待验证。',
  headConfuse:'爆头按冷却施加混乱。持续时间采用场景值。',
  throttle:'持续开火立即增加一档，随后每秒增加一档。停火后每秒衰减，不使用敌方压制状态。控制力进入装填时钟，命中由场景给定。',
  throttleChest:'提高受控压制层数上限，需启用四件套。', throttlePack:'提高受控压制每层暴击伤害，需启用四件套。',
  directiveChest:'提高本人空尖弹伤害，需启用交战规则。', hotshotPack:'连续爆头奖励允许一次未爆头。', hotshotChest:'提高连续爆头的装甲奖励上限。',
  breakingPoint:'以合格步枪命中积层。装填完成后消费层数获得限时武伤和控制力，结束时补匣。',
  breakingChest:'延长尖兵奖励时长。',breakingPack:'提高尖兵每层武器伤害。',
  hunterFury:'近距离减益与合格武器击杀叠层分别增伤。混乱时长使用场景值。',hunterChest:'延长顶尖掠夺者击杀层数时长。',
  hunterPack:'扩大顶尖掠夺者击杀施加混乱的范围。',eclipse:'击杀时向邻近存活目标传播有起止时间的玩家异常。',
  eclipseChest:'增加间接传播半径及传播时长。',eclipsePack:'四件套生效时，对受异常影响的目标增伤。',
  redMoon:'从进入战斗起按原生八个月相循环增伤。普通武器循环不部署诱饵。',
  gunslinger:'切入武器获得限时总武伤。在有效期内再次切换会移除效果并进入冷却。',
  courtesy:'按实际蓝、黄装备核心和原生转换率折算红核心武伤。',courtesyChest:'提高核心训练的核心转换率。',
  technophobia:'对场景指定的机械目标应用原生承伤修正。各实体可单独指定类别。',
  behind:'场景指定敌人是否瞄准玩家。默认目标面向玩家。',
  streamline:'场景提供技能冷却状态。无技能冷却时获得该武器的伤害加成。',
  braced:'在掩体内获得武器控制力。装填速度参与计算，实际命中率由场景给定。',
  weakpointDamage:'明确的击破弱点事件启动限时武伤。',
  coverMoveDamage:'完成掩体间移动后获得限时武伤。',
  barrage:'实际或指定击杀开启短时射速加成。',
  wicked:'由玩家施加异常状态触发限时武伤。外部状态须明确施加者。',
  overwatch:'连续在掩体内达到原生时长后获得团队加成，离开掩体即失效。掩体间移动可维持。',
  brazen:'逐齐射统计命中弹丸，达到门槛后使下一次射击按命中弹丸数获得加成。',
  reformation:'爆头授予限时技能修复属性。实际治疗量属于生存系统。',
  steadyHanded:'按命中叠加准确度与稳定度。满层时补满弹匣并消耗层数。命中率仍由场景指定。',
  stabilize:'按实际射击记录准确度与稳定度层数。停火后按原生时限清层，命中率由场景指定。',
  naked:'命中无甲生命池时，获得限时爆头伤害。部件与普通甲池不会满足该条件。',
  salvage:'合格击杀使用独立的天赋随机流检定，成功时填满弹匣。',
  outsider:'击杀提高有效射程及准确度。有效射程进入衰减曲线，命中率由场景指定。',
  liberty:'身体命中叠加武伤，爆头消费已有层数并产生护盾修复事件。爆头的取值顺序使用场景候选。',
  backfire:'命中叠加暴伤。换弹产生按层数计算的自身流血请求，实际生存和移动影响未模拟。',
  chatterbox:'装填按半径内敌人数更新射速层，击杀返还部分弹药。可指定周围敌人数，或按场景的距离和实体相对位置计算。',
  caduceus:'暴击产生自身和队友的修复请求。可对照请求伤害与有效扣池两种换算基数。',
  immobilize:'对诱捕目标增伤，达到击杀数后命中施加诱捕。持续时间采用场景输入。',
  addle:'对混乱目标增伤，达到击杀数后命中施加混乱。持续时间采用场景输入。',
  determined:'自然爆头击杀使下次单弹丸命中成为爆头，可作用于战争猎犬。代表肉盾的完整头盔挡住强制爆头并保留充能。',
  perfectDetermined:'自然爆头击杀使下次合格命中成为暴击爆头。目标的暴击资格仍参与判定，触发当发不能再启动。',
  finisher:'击杀后的限定时间内收起手枪，限时暴击率与暴伤转给下一把武器。以开始换枪时刻启动转移。',
  busyBee:'按不同目标实例积层，收枪时按实际层数向其他武器提供限时武伤。重复命中同一实体只计一次。',
  exchange:'切入与切出分别授予限时射速和武伤。两个方向使用同一效果槽，随后启动的方向覆盖之前的效果。',
  versatile:'在主副武器类别不同的情况下换枪。近、中、远三档按当前类别判定，各类别独立冷却，切入生效。',
  strega:'实体击杀将范围内存活敌人逐一标记。每个目标的层数和刷新时间独立，外部击杀需提供目标位置。',
  scorpio:'每次实际命中的齐射积一层。按命中弹丸比例缩放场景指定的异常持续时间；毒素自身伤害、特殊免疫和完整服务器时序待实测。',
  ironLung:'按原生每发增量、基础弹容和降温间隔模拟过热。满热命中施加燃烧，持续时间由场景指定。燃烧自身伤害未计入。',
  dreadEdict:'身体和爆头积累不同层数。换弹消耗层数并授予加成装甲，武器爆头击杀直接补匣。',
  pakhan:'击杀积累下一匣容量。按原生基础弹容增加弹药，换匣后消耗已存层数。满匣边界取整为候选。',
  alejandro:'掩体中每发叠加武伤，合格击杀刷新。重新装填、收枪和原生时限可清层。',
  blossom:'按目标当前血甲总和占初始血甲的整档比例加成，无限靶的剩余比例可由场景指定。部件没有可比总血甲时不作精确推算。',
  precisionStrike:'远距击杀存层。近距命中时消耗层数，按原生每层系数取得限时近距增伤，触发当发遵循所选策略。',
  restrained:'场景中的护盾损毁事件启动限时伤害增幅，盾牌生命由外部输入。',
  convergence:'交替使用正常和增益中的命中门槛累层。满层换弹后获得限时爆头伤害和准确度。',
  mosquito:'单人命中累层、嘲讽、清除其他目标层数，并导出原生威胁输入。对白甲的额外伤害采用受方增幅候选；队友共享层数与真实选靶尚待验证。',
  pandora:'收枪时输出射击威胁修正，收起满原生时长后切入产生限时射速、武伤和威胁修正。初始收起等待从场景零点起算。',
  headhunter:'按所选致命请求额或有效额快照，下一次合格命中消耗。服务器取值点待实测。',
  negotiator:'按所选主目标请求额或有效额乘标记系数产生独立扣池。二次路由和击杀归属为候选。',
  plague:'按持续时间均摊、每秒结算一次。死亡时转至范围内最近的存活目标。周期相位和同距择敌待实测。',
  binary:'按下和释放各算一发。同一目标成对命中才叠层。爆炸按各实体位置和武器基础伤害候选结算。',
  charge:'原生满蓄时间及满蓄端点。中间蓄力采用线性候选。',
  bulletKing:'持续供弹及百次命中通知可用。返还给队友的确切数量未知。',
  fastHands:'按装填开始时的层数快照。原生锁速时刻待实测。',
  coyote:'按上次命中距离决定下一次射击的团队加成。',
  future:'满甲输出增益可用。队友治疗属于延期范围。',
  futureChest:'修正地面控制的满甲输出增益。',
  opportunistic:'霰弹枪或射手步枪命中触发，减益绑定命中目标。',
  primers:'按目标和肩侧积累基底。攻击基底按武器面板产生单独请求。防御基底的装甲板路由待实测。',
  hotshot:'追踪精确射手步枪连续爆头、下一发伤害和填匣。装甲奖励记录为外部状态。',
  directive:'状态命中标记、实体击杀获得空尖弹。记录出血施加；出血自身伤害与队友库存待验证。',
  chameleon:'部位计数分开，腿部占非爆头命中的比例由场景指定。增益生效期间同部位计数暂停为候选。',
  focus:'用户指定合格倍率瞄准镜已持续瞄准的状态。',
  parkour:'翻越或掩体间移动触发装填，并记录限时加成装甲。',
  glass:'原生对外伤害修正。自身受到的伤害属于生存范围。',
  composure:'进掩体增加总武器伤害，离开时移除。',
  memento:'玩家击杀掉落挂饰，拾取时按实际核心数产生短效增益并叠加长效武伤。长效层共用刷新时间为候选，技能与回复只记录数值。',
  breatheFree:'移动或冲刺按秒增加层数，上限为当前弹匣容量，每次开火消费一层。首个移动采样相位为场景假设。',
  capacitor:'完整配装按技能分阶增加武伤。命中产生技能伤害层并衰减；技能自身输出不参与累计。',
  actumEst:'命中满层后为下一匣授予电击弹；命中施加电击。电击持续时间由场景提供。',
  thunder:'对电击目标增伤，指定次数击杀后的下一次合格命中施加电击。受控持续时间由场景提供。',
  overwhelm:'压制由场景操作触发。每次按原生上限叠层并刷新持续时间。',
  pumped:'按本次实际装入发数叠加武伤。多段装填的当段取值点为候选。',
  pummel:'连续武器击杀达到阈值后填匣并获得武伤。可对照本版说明中的武器击杀和原生早期注释中的身体击杀。',
  intimidate:'用原生评估周期取得层数，失去加成装甲即清层。每个独立近距弹丸修正按乘算候选处理。',
  protector:'用显式盾牌受击事件触发自身加成装甲，记录队友授予比例。未模拟盾牌自身承伤与敌方选靶。',
  standGround:'静止按秒爬层，移动后保留至原生时限。抗硬直不改变给定的开火操作。',
  vindictive:'击杀具有合格状态的目标，按默认 PvE 参数授予限时暴击率与暴伤。队友来源需指定触发时刻或有效区间。',
  unstoppable:'击杀叠加总武器伤害，到达原生层数上限后仍会刷新时间。',
  unwavering:'切入武器时限时增加控制力；合格击杀刷新，收起后有锁定时间。以给定命中率运行，只将控制力中的装填速度计入时钟。',
  onEmpty:'从空匣装填后限时增加控制力。计入实际装填速度，命中率仍由场景给定。',
  spike:'爆头产生有期限的技能伤害状态，可在事件中查看。完整技能输出延期。',
  preservation:'击杀时发出带原生比例与持续时间的装甲修复事件。场景的实际装甲比例由外部给定。',
  boiling:'按这次射击前的弹量比例读取减暴或保证暴击。仍受目标的暴击资格限制。',
  flatline:'对脉冲目标增伤。达到击杀次数后下个合格命中施加脉冲，命中后的持续时间由场景指定。',
};
const handlingInputs=new Set(['WeaponRecoilKickModBonus','WeaponRecoilModBonus','WeaponSpreadSizeModBonus','WeaponAccuracyModBonus','WeaponSwitchingSpeedModBonus']);
const actionOnly = new Set(['determined','perfectDetermined','finisher','busyBee','exchange','versatile','strega','scorpio','ironLung','dreadEdict','pakhan','alejandro','blossom','precisionStrike','convergence','mosquito','pandora','boomerang','lucky','headhunter','binary','bulletKing','charge','plague','negotiator','overflow','measured','optimist','ranger','coyote','strikerChest','strikerPack','negotiatorChest','negotiatorPack','futureChest','passive','itemCount','bond','startling','mantis','shroud','vindicator','rabidD50','primaDonna','bighorn','firstBlood','ganglandHit','dragonsBreath','confirmExecute','voracious','diamondback','roamingShot']);
const itemCounts=new Set(['talent_exotic_backpack_ninjabike','talent_exotic_backpack_ninjabike_messenger']);
// Reviewed native effects with no weapon output. A missing adapter alone says nothing about damage.
const nonWeaponEffects = new Set([
  'talent_gear_back_firecrackers', 'talent_back_hoarder_grenade_enhancements',
  'talent_chest_grenade_kills_refund_grenade_and_increased_radius', 'warlock_talent_thrown_skills_explode',
  'warlock_talent_active_skills_increase_damage', 'warlock_talent_weapon_damage_grants_skill_damage',
  'talent_back_skill_kills_increase_skill_duration_and_damage', 'talent_exotic_holster_ac',
  'talent_back_skill_kills_reset_skill_cooldowns', 'talent_kneepads_kills_in_cover_reduce_skill_cooldowns',
  'talent_mask_hits_reduce_cooldown', 'talent_back_kills_increases_healing_done',
  'talent_gearset_foundrybulwark_warlock_chest', 'talent_gearset_foundrybulwark_warlock_backpack',
  'talent_gearset_futureiniative_warlock_backpack', 'talent_gearset_hardwired_warlock_chest',
  'talent_gearset_hardwired_warlock_backpack', 'talent_gearset_ortizreficere_chest',
  'warlock_skill_talent_shield_tier_7_invulnerability', 'talent_exotic_weapon_prima_donna_02',
  'talent_kneepads_headshots_in_cover_gives_armor', 'talent_chest_when_armor_breaks_get_free_repair_and_armor_kit',
  'talent_back_when_no_armor_has_chance_to_not_consume_armor_kit',
  // Non-DPS weapon talents (survival, shield repair, movement speed, melee, skill/status/CC utility)
  'talent_exotic_assault_rifle_mk1_a', 'talent_exotic_assault_rifle_mk1_b',
  'talent_exotic_weapon_doctor_home', 'talent_weapon_shield_healed_by_weapon_damage',
  'talent_weapon_sportmode_ui', 'talent_exotic_shotgun_mk2', 'talent_event_weapon_oh_carol',
  'warlock_talent_weapon_kills_grant_skill_tier', 'talent_weapon_headshot_kills_increase_skill_duration',
  'talent_specialization_flamethrower_sidearm', 'talent_exotic_weapon_capitulate',
  'talent_exotic_weapon_the_trap', 'warlock_talent_exotic_lmg_kac_01', 'talent_exotic_weapon_ouroboros',
]);
// Unquantifiable weapon talents (e.g. ally healing loop, AoE kill explosion, main-hand swap loop) -> baseline weapon DPS only.
const baselineOnlyEffects = new Set([
  'talent_exotic_subjugate', 'talent_weapon_on_my_mark',
  'talent_exotic_rifle_transfusion',
  'warlock_talent_exotic_pistol_mk2',
  'talent_exotic_pistol_faster_than_reloading',
]);
// Built-in weapon effects already baked into native weapon base stats (no toggle).
const fixedBuiltInEffects = new Set([
  'talent_exotic_shotgun_autentico','talent_gearset_courtesy_backpack',
]);
// These effects have no state to pre-charge. Event-only effects still need their recipient/event.
export const setTalentParents = {
  strikerChest:'striker',strikerPack:'striker',heartbreakerChest:'heartbreaker',heartbreakerPack:'heartbreaker',
  negotiatorChest:'negotiator',negotiatorPack:'negotiator',futureChest:'future',
  throttleChest:'throttle',throttlePack:'throttle',directiveChest:'directive',hotshotChest:'hotshot',hotshotPack:'hotshot',
  hunterChest:'hunterFury',hunterPack:'hunterFury',breakingChest:'breakingPoint',breakingPack:'breakingPoint',
  eclipseChest:'eclipse',eclipsePack:'eclipse',courtesyChest:'courtesy',umbraChest:'umbra',apexChest:'apexProtocol',
  patriotChest:'patriot',patriotPack:'patriot',virtuosoChest:'virtuoso',virtuosoPack:'virtuoso',
  camaraderieChest:'camaraderie',camaraderiePack:'camaraderie',
};
const binaryGearEffects = ['afterburn','dismantling','patriotChest','patriotPack','virtuosoChest','virtuosoPack','camaraderieChest','camaraderiePack','ridgeway','firmIntent','throttleChest','throttlePack','directiveChest','hotshotPack','hotshotChest',
  'breakingChest','breakingPack','hunterChest','hunterPack','eclipseChest','eclipsePack','courtesy','courtesyChest','eclipse','umbraChest','apexChest','invested','headConfuse','trauma'];
const noCharge=new Set([...binaryGearEffects,'passive','itemCount','glass','strikerChest','strikerPack','heartbreakerChest','heartbreakerPack',
  'negotiatorChest','negotiatorPack','futureChest','ranger','bulletKing','parkour','preservation','caduceus','salvage','lucky',
  'mantis','shroud','vindicator','rabidD50','primaDonna','firstBlood','ganglandHit','dragonsBreath','confirmExecute','diamondback','roamingShot']);
export function describeTalent(catalog,uid) {
  const row=catalog.combat.talents[uid];
  if (!row) throw new TypeError('未知天赋 '+uid);
  const key=row.native.toLowerCase().replace(/_perfect(?:ed)?$/,'');
  let adapter=adapters[key];
  if (itemCounts.has(key) || key==='ninja_backpack_talent_exotic') adapter='itemCount';
  const isPassiveParam=p=>{const key=p.attribute??p.key;return nativeStat[key]||nativeCategory[key]||/^WeaponDamageMultiplierHead(MarksmanRifle|Rifle)FlatBonus$/.test(key);};
  if (!adapter && row.form==='attribute_list_only' && row.params.length && row.params.every(p=>isPassiveParam(p) || p.value===0) && row.params.some(isPassiveParam)) adapter='passive';
  const signatureOnly=adapter==='passive' && row.params.every(p=>(p.attribute??p.key)==='SignatureDamageModBonus');
  const handlingOnly=adapter==='passive' && row.params.every(p=>handlingInputs.has(p.attribute??p.key));
  const activeFeatures=row.features.filter(k=>!['B06','B07','B08','E01','E02','E06','V03'].includes(k));
  const deferred = !adapter && activeFeatures.length && activeFeatures.every(k=>['H11','E08','E09','E20','E21','E23'].includes(k));
  const isBaselineOnly = !adapter && baselineOnlyEffects.has(key);
  const isFixedBuiltIn = !adapter && fixedBuiltInEffects.has(key);
  const scope = !adapter && unresolvedScope(row);
  const outsideWeaponDps = !adapter && (nonWeaponEffects.has(key) || isBaselineOnly || isFixedBuiltIn);
  const displayTag = isFixedBuiltIn ? 'fixed-active' : isBaselineOnly ? 'baseline-only' : outsideWeaponDps ? 'non-dps' : null;
  const status = signatureOnly||handlingOnly?'partial':adapter ? (['plague','negotiator','headhunter','binary','charge','intimidate','pumped','breatheFree'].includes(adapter)?'approximate':
    ['camaraderie','patriot','ridgeway','firmIntent','bond','virtuoso','adaptation','apexProtocol','umbra','trauma','invested','throttle','hunterFury','redMoon','courtesy','eclipse','bulletKing','future','inSync','sadist','eyeless','ignited','hotshot','directive','primers','parkour','sledgehammer','capacitor','memento','protector','actumEst','thunder','flatline','spike','preservation','caduceus','liberty','backfire','reformation','immobilize','addle','scorpio','ironLung','mosquito'].includes(adapter)?'partial':'conditional')
    : deferred || outsideWeaponDps?'outside':row.lineageIssue || row.missingGraphs?.length || !(row.graphs.length || row.rules.length)?'missing':'unimplemented';
  const pending=row.lineageIssue?'继承链待确认 '+row.lineageIssue:row.missingGraphs?.length?'缺少所引用的原生脚本 '+row.missingGraphs.join('、'):
    row.graphs.length?'技能脚本的监听、条件或写入尚未适配':row.rules.length?'原生规则的触发条件及结算尚未适配':'所授属性的武器输出消费者尚未确认';
  return {uid,name:row.name,native:row.native,adapter,status,outsideWeaponDps,displayTag,hasDynamicState:!!adapter && !noCharge.has(adapter),source:row.source,features:row.features,
    ...teamRole(key,adapter),
    ...(scope && {scope:scope.category}),
    reason:scope?.reason??(signatureOnly?'可解析特有武器的专精属性。普通武器不享受这项加成，特有武器射击路径尚未开放。':
      handlingOnly?'原生操控属性已计入配装来源。战斗使用场景给定的命中率和切换耗时。':
      notes[adapter]??(adapter?'默认 PvE 分支，显式场景条件。':outsideWeaponDps?'该效果不计入武器输出。':deferred?'该已识别分支属于延期范围。':pending+'。')),
    rules:row.rules,graphs:row.graphs,tooltip:row.tooltip,conditionalGrant:row.conditionalGrant,periodSeconds:row.periodSeconds,
    params:row.params.map(p=>p.value),writes:row.params,controls:!adapter?['off']:actionOnly.has(adapter)||binaryGearEffects.includes(adapter)||['heartbreakerChest','heartbreakerPack','hotshot','primers','parkour','chameleon','directive','sledgehammer','memento','capacitor','actumEst','thunder','flatline','pummel','protector','glass','preservation','boiling','brazen','salvage','steadyHanded','chatterbox','caduceus','immobilize','addle','liberty'].includes(adapter)?['auto','off','max']:
    ['auto','off','max','always','full','fixed','initial','coverage','start','manual']};
}
export function passiveWrites(def,category) {
  if (def.adapter==='lucky') return [{stat:'magazineBonus',value:def.params[0]}];
  if (def.adapter!=='passive') return [];
  return def.writes.map(p=>({stat:passiveStat(p.attribute??p.key,category),value:p.value})).filter(p=>p.stat);
}
const combatFireModes = new Set(['FullAutoFireEvent','SemiAutoFireEvent','BurstFireEvent','BinaryFireEvent','ChargedFireEvent']);
const combatWeaponCategories = new Set(Object.values(nativeCategory));
const blockedWeaponFlags = new Set(['special-projectile','scripted-payload','unresolved-cadence','unresolved-damage','ambiguous-fixed-socket']);
const reviewedWeaponFlags = new Set(['fixed-talent-consumer','special-item-or-prescribed-talent','unreviewed-fixed-modifier',
  'incremental-reload','unresolved-distance','special-ammo','wind-up']);

// These named models use a choice pool. Their distinguishing properties are already
// represented by the weapon projection. Keep unrelated named payloads closed for review.
const namedChoiceConfigs = new Map([
  ['B005013566FBEFE6000531DB88C1AEAD','B005013566FE3EBD00036C4B740B16D3'], // Lexington: prescribed rolls.
  ['B005013566B0BCCE00036BB076EA472C','5D4179F15BC88FFB000304112F75E0C2'], // The Harvest: native damage and RPM.
  ['BFAAA1FC5F1AA7BC000AEBBDCF421B84','BFAAA1FC5F1AD1780048AEB8614F8332'], // The Mop: armor on kill is a roll.
  ['B0050135671A1EE400036C9EBECA4F53','5D4179F1599A90D80009F22376CAD672'], // 初见
  ['BFAAA1FC5F1AA958000D1A784E375D54','BFAAA1FC5F1AD1B10048AEB9CF11C03B'], // “Kard”定制 TDI
  ['B00501356AC76779000383006F7CEF03','B00501356ACB2BCB000EBC92C24A9C92'], // 齿轮发条
  ['B00501356733695B001024BED2BC5A2B','5D4179F15B09146700237682DCCF5372'], // 弹弓
  ['BFAAA1FC5E174A0700034EE5F3D74553','BFAAA1FC5E174CE500034EF033F0E915'], // 后备猎枪
  ['B005013568EDE337000371B66022909C','B005013568EDE5C1000371C1EEB945A1'], // 印花代理人
  ['4CDCE5B25BE710B70003A997813B7F22','5D4179F15B090F51000D781CECAA3FE7'], // 阿德蕾斯提雅
  ['BFAAA1FC5E18B60D00034EF167CA052C','BFAAA1FC5E18BB4900034EFD8A664281'], // 白色死神
  ['B005013567D05C1B00036E1818DF3BC2','5D4179F15B090F51000D781CECAA3FE7'], // 手提篮子
  ['B00501356AF1A4690016B330D33D57C5','B00501356AF1ABDD000BBF4827C6960C'], // 军需官
  ['B005013569285DFE000372F366576231','B005013569285E6E000372FA49467708'], // 敲钟人
]);

export function weaponSupport(catalog,w) {
  const ext=catalog.combat.weapons[w.uid];
  const {fixed,choice}=grantOptions(catalog,w.uid,w.quality);
  const defs=fixed.map(u=>describeTalent(catalog,u));
  const reasons=[];
  if (!combatWeaponCategories.has(w.category)) reasons.push('未适配的武器类别：' + w.category);
  const fireModes = [w.mode, ...ext.nativeFlags.filter(f => f.startsWith('fire-mode:')).flatMap(f => f.slice(10).split(','))];
  for (const mode of new Set(fireModes)) {
    if (!combatFireModes.has(mode)) reasons.push('未适配的射击模式：' + (mode || '未知'));
  }
  if (w.baseScale===null || !w.range || !w.rpm || w.magazine<1 || w.physicalNear===null) reasons.push('缺少该等级的面板或距离端点');
  if (ext.nativeFlags.some(f=>blockedWeaponFlags.has(f))) reasons.push('专用发射载荷或基础射击尚未闭合');
  for (const flag of ext.nativeFlags) {
    if (!flag.startsWith('fire-mode:') && !blockedWeaponFlags.has(flag) && !reviewedWeaponFlags.has(flag)) {
      reasons.push('未识别的武器机制：' + flag);
    }
  }
  if (w.kind==='signature') reasons.push('特有武器生成与弹药');
  const choiceOnly=w.kind==='named' && choice.length>0 && w.generationConfig?.length===1 &&
    namedChoiceConfigs.has(w.uid) && w.generationConfig[0]===namedChoiceConfigs.get(w.uid);
  if (!fixed.length && (ext.nativeFlags.includes('fixed-talent-consumer') || (w.kind!=='normal' && !choiceOnly))) reasons.push('未定位该型号固定效果');
  const intrinsicMissing=reasons.length;
  const unresolved = defs.filter(d=>!d.adapter && !d.outsideWeaponDps);
  for (const def of unresolved) reasons.push(def.name+' · '+def.reason);
  if (w.mode==='BinaryFireEvent' && !defs.some(d=>d.adapter==='binary')) reasons.push('双动扳机专属消费者');
  if (w.mode==='ChargedFireEvent' && !defs.some(d=>d.adapter==='charge')) reasons.push('蓄力端点');
  if (ext.nativeFlags.includes('special-ammo') && !defs.some(d=>d.adapter==='bulletKing')) reasons.push('特殊供弹路径');
  if (ext.nativeFlags.includes('wind-up')) reasons.push('预热期间逐发端点未闭合');
  const onlyUnimplemented=!intrinsicMissing && reasons.length===unresolved.length && unresolved.some(d=>d.status==='unimplemented') && !unresolved.some(d=>d.status==='missing');
  return {uid:w.uid,name:w.name,fixed,status:reasons.length?(onlyUnimplemented?'unimplemented':'missing'):defs.some(d=>d.status==='approximate')?'approximate':
    defs.some(d=>d.status==='partial')?'partial':'conditional',reasons};
}
