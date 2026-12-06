import {equippedGearItem, equippedModel} from '../loadout.mjs';
import {grantOptions, weaponSlots} from '../catalog.mjs';
import {WHIPLASH} from '../extra-mechanisms.mjs';
import {prototypeOptions} from '../prototypes.mjs';
import {prototypeTalent} from '../prototype-equipment.mjs';

function hasPrototype(build, kind, slot) {
  const entry = build[kind]?.[slot], edit = build._prototype?.[kind]?.[slot];
  return !!entry && (!!entry.prototype || (edit?.enabled && edit.uid === entry.uid));
}

export function slotWeaponModel(catalog, build, slot = build.active ?? 'primary') {
  return equippedModel(catalog, build.weapons?.[slot], hasPrototype(build, 'weapons', slot));
}

export function weaponDestination(catalog, build, slot, weapon) {
  if (!weaponSlots.includes(slot) || (slot === 'sidearm') !== (weapon.category === 'Pistol')) return null;
  const exoticElsewhere = weapon.kind === 'exotic' && weaponSlots.some(other =>
    other !== slot && build.weapons?.[other] && slotWeaponModel(catalog, build, other)?.kind === 'exotic');
  return exoticElsewhere ? null : slot;
}

export function linkedWhiplash(build) {
  return build.weapons?.sidearm?.uid === WHIPLASH && (build.active ?? 'primary') !== 'sidearm';
}

export function slotGearItem(catalog, build, slot) {
  return equippedGearItem(catalog, build.gear?.[slot]?.uid, hasPrototype(build, 'gear', slot));
}

export function equippedTalentUids(catalog, entry, quality, config = entry.prototype) {
  if (config) {
    const db = catalog.prototypes;
    const talent = prototypeTalent(prototypeOptions(db, entry.uid), config, db);
    return talent ? [talent] : [];
  }
  const {fixed} = grantOptions(catalog, entry.uid, quality);
  return fixed.length ? fixed : entry.talent ? [entry.talent] : [];
}

export function buildEquippedPrototype(ps) {
  if (!ps?.enabled || !ps.attributes) return undefined;
  const attributes = {};
  for (const [k, v] of Object.entries(ps.attributes)) {
    if (!v?.attribute || !v?.pool) continue;
    attributes[k] = v.percentile === undefined
      ? {attribute: v.attribute, pool: v.pool}
      : {attribute: v.attribute, pool: v.pool, percentile: v.percentile};
  }
  const out = {attributes};
  if (ps.ordinaryTalent != null) out.ordinaryTalent = ps.ordinaryTalent;
  if (ps.augmentUid) {
    out.augment = {
      uid: ps.augmentUid,
      level: ps.augmentLevel ?? 10,
      mode: ps.augmentMode ?? 'PvE',
      ...(ps.augmentEfficiency !== undefined && {efficiency: ps.augmentEfficiency}),
      ...(ps.augmentEnabled === false && {enabled:false}),
    };
  }
  if (ps.layoutUid) {
    out.layout = {
      uid: ps.layoutUid,
      mode: ps.layoutMode ?? 'PvE',
      targets: {...ps.layoutTargets},
      ...(ps.layoutSkipTalent === true && {skipTalent: true}),
    };
  }
  return out;
}

export function applyPrototypeEditors(build, editors) {
  for (const kind of ['weapons', 'gear']) {
    for (const [slot, ps] of Object.entries(editors?.[kind] ?? {})) {
      const entry = build[kind]?.[slot];
      if (entry && ps?.enabled && ps.uid === entry.uid) {
        entry.prototype = buildEquippedPrototype(ps);
        delete entry.rolls;
        delete entry.talent;
      }
    }
  }
  return build;
}

/** Move a validated core item into the same editable state as a newly selected item. */
export function restorePrototypeEditors(build) {
  for (const kind of ['weapons', 'gear']) {
    for (const [slot, entry] of Object.entries(build[kind] ?? {})) {
      const config = entry?.prototype;
      if (!config) {
        const edit = build._prototype?.[kind]?.[slot];
        if (entry && edit?.enabled && edit.uid === entry.uid) {
          delete entry.rolls;
          delete entry.talent;
        }
        continue;
      }
      build._prototype ??= {};
      build._prototype[kind] ??= {};
      build._prototype[kind][slot] = {
        uid: entry.uid, enabled: true, attributes: config.attributes,
        ordinaryTalent: config.ordinaryTalent ?? null,
        augmentUid: config.augment?.uid ?? null, augmentLevel: config.augment?.level,
        ...(config.augment?.mode && {augmentMode: config.augment.mode}),
        ...(config.augment?.efficiency !== undefined && {augmentEfficiency: config.augment.efficiency}),
        augmentEnabled: config.augment?.enabled !== false,
        layoutUid: config.layout?.uid ?? null,
        ...(config.layout?.mode && {layoutMode: config.layout.mode}),
        layoutTargets: config.layout?.targets ?? {}, layoutSkipTalent: config.layout?.skipTalent === true,
      };
      delete entry.prototype;
      delete entry.rolls;
      delete entry.talent;
      if (entry.quality === 'Prototype') delete entry.quality;
    }
  }
  return build;
}
