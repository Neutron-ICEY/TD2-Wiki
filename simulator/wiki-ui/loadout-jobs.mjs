import {activeGearSetEffects} from '../loadout.mjs';
import {readConfiguration} from '../configuration.mjs';
import {describeTalent} from '../mechanisms.mjs';
import {validateTeamEffect} from '../team-effects.mjs';
import {makeDefaultScene} from './presets-loadout.mjs';
import {equippedTalentUids, applyPrototypeEditors, linkedWhiplash, slotGearItem, slotWeaponModel} from './prototype-state.mjs';
import {syncSpecWeaponNode, TALENT_INLINE_PARAMS} from './ui-helpers.mjs';

export const binaryModes = [['off', '禁用'], ['auto', '启用']];

/** Normalize team buffs to always-active [0, durationUs] intervals. */
export function normalizeTeam(rawTeam, durationUs) {
  return (rawTeam ?? []).map(e => ({
    ...e,
    startUs: 0,
    endUs: durationUs,
  }));
}

export function standardTalentModes(def) {
  if (def.adapter === 'bond') return [['off', '禁用'], ['auto', '技能物品 +' + Math.round(100 * def.params[2]) + '%'], ['max', '盟友 +' + Math.round(100 * def.params[1]) + '%']];
  if (def.adapter === 'startling') return [['off', '禁用'], ['auto', '按压制触发'], ['max', '持续生效']];
  if (def.adapter === 'bighorn') return [['off', '禁用'], ['auto', '关镜'], ['max', '开镜']];
  if (def.hasDynamicState && def.adapter !== 'coyote') return [['off', '禁用'], ['auto', '实战'], ['max', '满层']];
  return binaryModes;
}

// Validation and combat receive a copy. Export always uses the original editor choices.
export function createLoadoutJobs(catalog, talentStatus, policy) {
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
    for (const [slot, entry] of Object.entries(build.weapons ?? {})) {
      if (slot === active || !entry || entry.holstered) continue;
      const other = slotWeaponModel(catalog, build, slot);
      if (other) for (const uid of equippedTalentUids(catalog, entry, other.quality)) uids.add(uid);
    }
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

  /** Clone a build, attach live Prototype configs, sync spec weapon node, apply the selected talent policy. */
  function prepareBuild(rawBuild, {burstMax = false} = {}) {
    const b = structuredClone(rawBuild);
    applyPrototypeEditors(b, b._prototype);
    delete b._prototype;
    for (const field of ['name', 'author', 'tags', 'note', 'talentParameters', '_d2bt', '_team']) delete b[field];

    if (b.kind === 'loadout') {
      for (const [slot, entry] of Object.entries(b.weapons)) {
        if (entry) entry.holstered = slot !== (b.active ?? 'primary');
      }
      policy.armWeapons?.(catalog, b);
      if (b.extraMechanisms?.whiplash && !linkedWhiplash(b)) delete b.extraMechanisms.whiplash;
    }

    syncSpecWeaponNode(catalog, b);
    delete b._specWeaponDmg;

    delete b.hostTalents;
    const granted = collectGrantedTalents(b);
    const byUid = new Map((b.talents ?? []).filter(t => granted.has(t.uid)).map(t => [t.uid, t]));

    for (const uid of granted) {
      const def = talentStatus.get(uid) ?? describeTalent(catalog, uid);
      if (['passive', 'itemCount'].includes(def.adapter)) continue;
      if (policy.hostTalent?.(def)) {
        // Only the host implements this talent. Keep the engine disabled, without changing exported controls.
        if (byUid.get(uid)?.mode !== 'off') (b.hostTalents ??= []).push(uid);
        byUid.set(uid, {uid, mode: 'off'});
        continue;
      }
      if (policy.exclude(def)) {
        byUid.set(uid, {uid, mode: 'off'});
        continue;
      }
      const existing = byUid.get(uid);
      // Respect explicitly disabled talents in BOTH Combat and Theoretical Burst / 4-grid (highest priority)
      if (existing?.mode === 'off') continue;
      if (burstMax && def.adapter !== 'bond' && def.controls.includes('max')) {
        const extra = def.adapter === 'negotiator' && existing?.marks > 1 ? {marks: existing.marks} : {};
        byUid.set(uid, {uid, mode: 'max', ...extra});
      }
    }
    b.talents = [...byUid.values()];
    return b;
  }

  function validateImported(build) {
    for (const control of build.talents ?? []) {
      if (!Object.hasOwn(catalog.combat.talents, control.uid)) throw new TypeError('未知天赋策略 · ' + control.uid);
    }
    for (const e of build._team ?? []) {
      const def = talentStatus.get(e.uid);
      validateTeamEffect(def, e);
      if (e.hitDistanceM !== undefined && def.adapter !== 'coyote')
        throw new TypeError('无效队友效果 · ' + e.uid);
    }
    readConfiguration(catalog, {schema: 2, build: catalog.build,
      builds: [prepareBuild(build)], scenario: makeDefaultScene()});
  }

  function inlineConditions(build, parameters = {}, forAdapter, team = []) {
    const off = new Set((build.talents ?? []).filter(t => t.mode === 'off').map(t => t.uid));
    const conditions = {};
    for (const e of team) {
      const key = talentStatus.get(e.uid)?.teamAdapter;
      if (key === 'survivalist') conditions.status = true;
      if (key === 'weakness') conditions.pulse = true;
    }
    for (const uid of collectGrantedTalents(build)) {
      const def = talentStatus.get(uid);
      if (!def || off.has(uid) || policy.exclude(def)) continue;
      if (def.adapter === 'bond') conditions.skillObjectDistanceM = 2;
      forAdapter?.(def.adapter);
      const param = TALENT_INLINE_PARAMS[def.adapter];
      if (param) conditions[param.condKey] = parameters?.[def.adapter] ?? param.defaultVal;
    }
    return conditions;
  }

  return {collectGrantedTalents, prepareBuild, validateImported, inlineConditions};
}
