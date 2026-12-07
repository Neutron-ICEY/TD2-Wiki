import {activeGearSetEffects} from '../loadout.mjs';
import {readConfiguration} from '../configuration.mjs';
import {describeTalent} from '../mechanisms.mjs';
import {makeDefaultScene} from './presets-loadout.mjs';
import {equippedTalentUids, applyPrototypeEditors, linkedWhiplash, slotGearItem, slotWeaponModel} from './prototype-state.mjs';
import {CONDITIONAL_TALENT_ENV, FIXED_DURATION_US, FIXED_SEED, TALENT_INLINE_PARAMS,
  isNonDpsTalent, syncSpecWeaponNode} from './ui-helpers.mjs';

export function createSimulationJobs(catalog, talentStatus) {
  /** Collect all granted talent UIDs for a loadout build so non-DPS/unadapted talents are cleanly turned off. */
  function collectGrantedTalents(build) {
    const uids = new Set();
    if (build.kind !== 'loadout') {
      for (const t of build.talents ?? []) uids.add(t.uid);
      return uids;
    }
    const db = catalog.combat;
    const active = build.active ?? 'primary';
    const entry = build.weapons?.[active], weapon = slotWeaponModel(catalog, build, active);
    if (weapon) for (const uid of equippedTalentUids(catalog, entry, weapon.quality)) uids.add(uid);
    for (const [slot, piece] of Object.entries(build.gear ?? {})) {
      const item = slotGearItem(catalog, build, slot);
      if (item) for (const uid of equippedTalentUids(catalog, piece, item.quality)) uids.add(uid);
    }
    for (const {effect} of activeGearSetEffects(catalog, build)) {
      if (effect.value != null) continue;
      const uid = effect.id.split('_').at(-1).toUpperCase();
      if (db.talents[uid]) uids.add(uid);
    }
    for (const u of build.specialization?.talents ?? []) uids.add(u);
    return uids;
  }

  /** Clone a build, attach live Prototype configs, sync spec weapon node, auto-disable non-DPS talents. */
  function prepareBuild(rawBuild, {burstMax = false} = {}) {
    const b = structuredClone(rawBuild);
    applyPrototypeEditors(b, b._prototype);
    delete b._prototype;
    for (const field of ['name', 'author', 'tags', 'note', 'talentParameters', '_d2bt', '_team']) delete b[field];

    if (b.kind === 'loadout') {
      for (const [slot, entry] of Object.entries(b.weapons)) {
        if (entry) entry.holstered = slot !== (b.active ?? 'primary');
      }
      if (b.extraMechanisms?.whiplash && !linkedWhiplash(b)) delete b.extraMechanisms.whiplash;
    }

    syncSpecWeaponNode(catalog, b);
    delete b._specWeaponDmg;

    const granted = collectGrantedTalents(b);
    const byUid = new Map((b.talents ?? []).filter(t => granted.has(t.uid)).map(t => [t.uid, t]));

    for (const uid of granted) {
      const def = talentStatus.get(uid) ?? describeTalent(catalog, uid);
      if (['passive', 'itemCount'].includes(def.adapter)) continue;
      if (isNonDpsTalent(def)) {
        byUid.set(uid, {uid, mode: 'off'});
        continue;
      }
      const existing = byUid.get(uid);
      // Respect explicitly disabled talents in BOTH Combat and Theoretical Burst / 4-grid (highest priority)
      if (existing?.mode === 'off') continue;
      if (burstMax && def.controls.includes('max')) {
        const extra = def.adapter === 'negotiator' && existing?.marks > 1 ? {marks: existing.marks} : {};
        byUid.set(uid, {uid, mode: 'max', ...extra});
      }
    }
    b.talents = [...byUid.values()];
    return b;
  }

  function getOocRatio(target) {
    if (typeof target?.outOfCoverRatio === 'number' && Number.isFinite(target.outOfCoverRatio)) {
      return Math.min(1, Math.max(0, target.outOfCoverRatio));
    }
    return target?.outOfCover === false ? 0 : 1;
  }

  /** Normalize team buffs to always-active [0, durationUs] intervals. */
  function normalizeTeam(rawTeam, durationUs) {
    return (rawTeam ?? []).map(e => ({
      ...e,
      startUs: 0,
      endUs: durationUs,
    }));
  }

  /** Build effective scenario applying fixed 60s duration, deterministic expected mode, permanent team buffs, and enabled conditional talent env. */
  function prepareScenario(rawScenario, build, talentParameters, team) {
    const s = structuredClone(rawScenario);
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

    // Auto-satisfy environment conditions for any equipped & ENABLED conditional DPS talents
    const activeAdapters = new Set();
    const offUids = new Set((build.talents ?? []).filter(t => t.mode === 'off').map(t => t.uid));
    for (const uid of collectGrantedTalents(build)) {
      if (offUids.has(uid)) continue;
      const def = talentStatus.get(uid);
      if (def && !isNonDpsTalent(def)) activeAdapters.add(def.adapter);
    }

    for (const adapter of activeAdapters) {
      const envCfg = CONDITIONAL_TALENT_ENV[adapter];
      if (envCfg) {
        if (envCfg.condKey) s.conditions[envCfg.condKey] = envCfg.onVal;
        if (envCfg.targetFlag) s.target[envCfg.targetFlag] = envCfg.onVal;
      }
      const paramCfg = TALENT_INLINE_PARAMS[adapter];
      if (paramCfg) {
        s.conditions[paramCfg.condKey] = talentParameters[adapter] ?? paramCfg.defaultVal;
      }
    }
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

  function validateImported(build) {
    for (const control of build.talents ?? []) {
      if (!Object.hasOwn(catalog.combat.talents, control.uid)) throw new TypeError('未知天赋策略 · ' + control.uid);
    }
    for (const e of build._team ?? []) {
      const adapter = talentStatus.get(e.uid)?.adapter;
      if (!['coyote','future','opportunistic','vindictive','overwatch'].includes(adapter) ||
          e.recipient !== (adapter === 'opportunistic' ? 'target' : 'player') ||
          e.chest !== undefined && adapter !== 'future' || e.hitDistanceM !== undefined && adapter !== 'coyote')
        throw new TypeError('无效队友效果 · ' + e.uid);
    }
    readConfiguration(catalog, {schema: 2, build: catalog.build,
      builds: [prepareBuild(build)], scenario: makeDefaultScene()});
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
        skillsOnCooldown: false, allyDistanceM: 2, chargeSeconds: params.charge ?? 2, nearbyEnemies: params.chatterbox ?? 5},
    };
    return {combat: {builds: validated.builds, scenario: validated.scenario},
      burst: {builds: [prepareBuild(raw, {burstMax: true})], scenario: burstScene}};
  }

  return {prepareBuild, validateImported, simulationJob};
}
