import {readConfiguration} from '../configuration.mjs';
import {MAX_DISTANCE_M} from '../numeric.mjs';
import {number} from '../contracts.mjs';
import {createLoadoutJobs, normalizeTeam, standardTalentModes} from './loadout-jobs.mjs';
import {CONDITIONAL_TALENT_ENV, FIXED_DURATION_US, FIXED_SEED, isNonDpsTalent} from './ui-helpers.mjs';

export const damagePolicy = {
  exclude: isNonDpsTalent,
  excludedLabel: '不计入伤害计算',
  excludedHint: def => def.adapter === 'plague' ? '瘟疫叠层、跳伤和传播的实战差异较大，仅计算武器子弹伤害' : null,
  modes: standardTalentModes,
  stats: Object.values,
};

export function createSimulationJobs(catalog, talentStatus) {
  const {inlineConditions, prepareBuild, validateImported} = createLoadoutJobs(catalog, talentStatus, damagePolicy);

  function getOocRatio(target) {
    if (typeof target?.outOfCoverRatio === 'number' && Number.isFinite(target.outOfCoverRatio)) {
      return Math.min(1, Math.max(0, target.outOfCoverRatio));
    }
    return target?.outOfCover === false ? 0 : 1;
  }

  /** Build effective scenario applying fixed 60s duration, deterministic expected mode, permanent team buffs, and enabled conditional talent env. */
  function prepareScenario(rawScenario, build, talentParameters, team) {
    const s = structuredClone(rawScenario);
    number(s.distanceM, '交战距离', 0, MAX_DISTANCE_M);
    s.durationUs = FIXED_DURATION_US;
    s.seed = FIXED_SEED;
    s.autoReload = true;
    s.actions = [];
    s.kills = s.kills ?? {mode: 'entity'};
    s.team = normalizeTeam(team, s.durationUs);
    s.conditions = {armor: 1, ...(s.conditions ?? {})};
    s.policies = {
      trigger: 'next-shot',
      pellets: 'per-pellet',
      crossing: 'carry-request',
      reload: 'snapshot-start',
      teamBands: 'different-ranges',
      ...(s.policies ?? {}),
      random: 'expected',
    };

    // Normalize target flags cleanly without clobbering representative NPC headEligible (e.g. Warhound)
    const ratio = getOocRatio(s.target);
    s.mode = 'PvE';
    delete s.target._unbounded;
    delete s.target.fixedForBurst;
    if (s.target.kind === 'invincible') {
      s.target.headEligible = true;
      s.target.critEligible = true;
    } else {
      s.target.repeat = true;
      if (s.target.kind !== 'npc-preset') {
        s.target.headEligible = true;
        s.target.critEligible = true;
      }
    }
    s.target.outOfCoverRatio = ratio;
    s.target.outOfCover = ratio > 0;

    // Only damage comparisons assume all supporting conditions are met.
    const flags = inlineConditions(build, talentParameters, adapter => {
      const envCfg = CONDITIONAL_TALENT_ENV[adapter];
      if (envCfg?.condKey) s.conditions[envCfg.condKey] = envCfg.onVal;
      if (envCfg?.targetFlag) s.target[envCfg.targetFlag] = envCfg.onVal;
    }, team);
    Object.assign(s.conditions, flags);
    return s;
  }

  function burstTarget(target) {
    if (target.kind === 'npc-preset') return {...target, fixedForBurst: true, repeat: false};
    if (target.kind === 'invincible') return {...target};
    const armor = Number.isFinite(target.armor) ? target.armor : 0;
    const health = Number.isFinite(target.health) ? target.health : 0;
    const armorRatio = target.pool === 'ordinaryArmor' ? 1 : armor / (armor + health || 1);
    return {kind: 'invincible', armorRatio, outOfCoverRatio: getOocRatio(target),
      headEligible: target.headEligible !== false, critEligible: target.critEligible !== false,
      mechanical: target.mechanical === true, aimsAtPlayer: target.aimsAtPlayer};
  }

  function simulationJob(raw, sharedScene) {
    const params = raw.talentParameters ?? {};
    const build = prepareBuild(raw);
    const scene = prepareScenario(sharedScene, build, params, raw._team);
    const validated = readConfiguration(catalog, {schema: 2, build: catalog.build, builds: [build], scenario: scene});
    const burstDurationUs = 1_500_000;
    const burstScene = {
      schema: 1, build: catalog.build, id: '理论爆发DPS', mode: 'PvE', seed: FIXED_SEED,
      durationUs: burstDurationUs, autoReload: false, windowUs: 1_000_000,
      distanceM: validated.scenario.distanceM, hitChance: validated.scenario.hitChance, headGivenHit: validated.scenario.headGivenHit,
      policies: {trigger: 'next-shot', pellets: 'per-pellet', crossing: 'carry-request', reload: 'snapshot-start',
        teamBands: 'different-ranges', random: 'expected'},
      target: burstTarget(scene.target), kills: {mode: 'none'}, actions: [],
      team: normalizeTeam(raw._team, burstDurationUs),
      conditions: {armor: 1, bonusArmor: 1, cover: true, pulse: true, status: true,
        bleed: true, burn: true, blind: true, shock: true, confuse: true, ensnare: true,
        skillsOnCooldown: false, skillObjectDistanceM: scene.conditions.skillObjectDistanceM,
        chargeSeconds: params.charge ?? 2, nearbyEnemies: params.chatterbox ?? 5},
    };
    return {combat: {builds: validated.builds, scenario: validated.scenario},
      burst: {builds: [prepareBuild(raw, {burstMax: true})], scenario: burstScene}};
  }

  return {prepareBuild, validateImported, simulationJob};
}
