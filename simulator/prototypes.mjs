import {check, freeze} from './contracts.mjs';

function boundRevision(catalog, revision) {
  const combat = catalog.combat;
  return [combat.prototypeCatalog,combat.prototypeView].some(p => p && combat.inputs[p] === revision);
}

export function withPrototypeCatalog(catalog, protoDb) {
  check(protoDb?.build === catalog.build && boundRevision(catalog, protoDb.revision), 'Prototype catalog revision mismatch');
  return Object.freeze({...catalog, prototypes:protoDb});
}

export async function readPrototypeCatalog(catalog, bytes) {
  const buffer = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  const revision = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
  check(boundRevision(catalog, revision), 'Prototype catalog checksum mismatch');
  const data = JSON.parse(new TextDecoder().decode(buffer));
  const {code, data: version} = catalog.generation;
  check(data.schema === 1 && data.build === catalog.build && data.generation === `code${code}_data${version}`,
    'Prototype catalog version mismatch');
  if (data.view === 'loadout') {
    data.sockets = Object.fromEntries(Object.entries(data.socketOwners).map(([uid,index]) => [uid,data.socketProfiles[index]]));
    delete data.socketOwners;
    delete data.socketProfiles;
  }
  return freeze({...data, revision});
}

/** Return the rich native text, or the reviewed fallback with visible provenance. */
export function prototypeText(db, binding, language = 'zh') {
  check(['zh','en'].includes(language),'Unsupported language');
  if (typeof binding === 'string') {
    const uid = binding;
    const definition = db.attributes[uid];
    binding = definition?.label ?? definition?.inactiveName;
    if (!binding) {
      const label = db.attributeLabels[uid];
      if (language === 'zh' && label?.text) return {text:label.text,language:'zh',status:label.status};
      return {text:definition?.key ?? null,language:null,status:definition ? 'native-key' : 'missing'};
    }
  }
  const extra = db.localization[binding?.guid];
  const en = binding?.en || extra?.en;
  if (language === 'zh' && binding?.zh) return {text:binding.zh,language:'zh',status:'official'};
  if (language === 'zh' && extra?.text) return {text:extra.text,language:'zh',status:extra.status};
  if (en) return {text:en,language:'en',status:language === 'zh' ? 'english-fallback' :
    (binding?.enSource || extra?.enSource || 'official')};
  return {text:null,language:null,status:'missing'};
}

function profile(db,item,quality) {
  const config = db.configs[item.config];
  if (quality === db.system.quality) return config;
  check(item.baseQualities.includes(quality) && config.baseSlots[quality], 'Unsupported equipment quality');
  return config.baseSlots[quality];
}

function group(db, item, key, quality = db.system.quality) {
  return db.slotGroups[profile(db,item,quality)[key]]?.slots ?? [];
}

function resolvePool(pools, uid) {
  const seen = new Set();
  while (pools[uid]?.alias) {
    check(!seen.has(uid), 'Circular Prototype pool alias');
    seen.add(uid);
    uid = pools[uid].alias;
  }
  check(pools[uid], 'Unknown Prototype pool');
  return pools[uid];
}

function itemFor(db, uid) {
  const item = db.items[uid];
  check(item?.status === 'configured', 'Item has no confirmed Prototype configuration');
  return item;
}

export function equipmentQualityOptions(catalog,db,uid,instance = {}) {
  const item = db.items[uid];
  const weapon = catalog.weapons.find(w => w.uid === (item?.modelUid ?? uid));
  const ordinary = catalog.combat.items[uid] ?? weapon;
  const {quality,level,expertise,requiredExpertise} = instance;
  for (const n of [level,expertise,requiredExpertise]) {
    check(n === undefined || Number.isInteger(n) && n >= 0,'Invalid equipment instance');
  }
  const reasons = [];
  if (item?.status !== 'configured') reasons.push('no-prototype-configuration');
  if (item && quality !== undefined && !item.baseQualities.includes(quality)) reasons.push('base-quality');
  if (level !== undefined && level < db.system.minItemLevel) reasons.push('item-level');
  if (expertise !== undefined && requiredExpertise !== undefined && expertise !== requiredExpertise) reasons.push('expertise');
  return {uid,modelUid:item?.modelUid ?? uid,ordinaryQualities:item?.baseQualities ?? (ordinary ? [ordinary.quality] : []),
    prototype:item?.status === 'configured',status:item?.status ?? db.excluded[uid] ?? 'unknown-item',
    level:db.system.minItemLevel,upgradeCost:db.system.upgradeCost,upgradeBlocks:reasons,
    upgradeStatus:reasons.length ? 'ineligible' : 'requires-instance-and-account'};
}

function generated(slot) {
  return !slot.isRemoved && !slot.generationStatus;
}

function canRecalibrateCore(item,slots,index) {
  const slot = slots[index];
  return item.layoutType !== 'Weapon' && slot.isCoreAttribute && !slot.isNamedAttribute &&
    slots.filter(s => generated(s) && s.isCoreAttribute).length === 1;
}

function legalAttribute(slots,index,id,recalibrateCore = false) {
  return slots[index].preset && !recalibrateCore ? slots[index].preset === id :
    !slots.some((s,i) => i !== index && s.preset === id);
}

export function prototypeOptions(db, uid, {quality=db.system.quality,expertise,unlockedLayouts,currentAttributes,recalibration=false} = {}) {
  const item = itemFor(db, uid);
  check(expertise === undefined || (Number.isInteger(expertise) && expertise >= 0), 'Invalid Expertise');
  const unlocked = unlockedLayouts === undefined ? null : new Set(unlockedLayouts);
  const slots = group(db,item,'attributeSlots',quality);
  if (currentAttributes !== undefined) {
    check(Array.isArray(currentAttributes) && currentAttributes.length === slots.length &&
      currentAttributes.every((id,i) => id === null || generated(slots[i]) && Object.hasOwn(db.attributes,id)),
      'Expected attribute UIDs or null by declared slot');
  }
  const issues = db.unresolvedSlots[profile(db,item,quality).attributeSlots] ?? [];
  let nextIndex = 0;
  const attributes = slots.flatMap((slot,index) => {
    if (slot.isRemoved) return [];
    const issue = issues.find(r => r.slot === index)?.reason ?? null;
    const active = generated(slot) && !issue;
    const editableCore = recalibration && canRecalibrateCore(item,slots,index);
    const seen = new Set();
    const choices = active ? slot.pools.flatMap(pool => {
      const {rolls, removed} = resolvePool(db.attributePools,pool);
      return Object.entries(rolls).flatMap(([attribute,row]) => {
        if (seen.has(attribute) || !legalAttribute(slots,index,attribute,editableCore) || removed.includes(attribute) ||
            (!slot.preset && row.requiredLevel > db.level) ||
            currentAttributes?.some((id,i) => i !== index && id === attribute)) return [];
        seen.add(attribute);
        return [{attribute,pool}];
      });
    }) : [];
    return [{...slot,index,instanceIndex:active ? nextIndex++ : null,choices,issue,
      status:issue ? 'requires-review' : slot.generationStatus ?? 'generated',
      fixedAttribute:active && !editableCore ? slot.preset ?? null : null,fixedPercentage:active && slot.presetPercentage >= 0 ? slot.presetPercentage : null,
      schematicReplaceable:active && quality === db.system.quality && !slot.isNamedAttribute}];
  });
  const talents = group(db,item,'talentSlots',quality).flatMap((slot,index) => {
    if (slot.isRemoved) return [];
    const choices = slot.preset ? [slot.preset] : slot.pools.flatMap(pool => {
      const {members, removed} = resolvePool(db.talentPools,pool);
      return members.filter(id => !removed.includes(id));
    });
    return [{...slot,index,choices:[...new Set(choices)]}];
  });
  const qualities = db.system.qualityOrder;
  const qualityIndex = qualities.indexOf(quality);
  const sockets = (db.sockets[item.socketOwner]?.slots ?? []).filter(s =>
    !s.blocked && !s.excluded.includes(quality) && qualities.indexOf(s.minimum) <= qualityIndex &&
    qualities.indexOf(s.maximum) >= qualityIndex);
  const ordinaryTalents = talents.filter(s => !s.isAugment);
  const layouts = quality !== db.system.quality ? [] : Object.entries(db.layouts).filter(([id,l]) =>
    fitsType(item,l) && (!l.replaceTalent || ordinaryTalents.some(s => !s.isNamedTalent)) &&
    (expertise === undefined || expertise >= l.minExpertise) && (!unlocked || l.unlockedByDefault || unlocked.has(id))
  ).map(([id]) => id);
  return {item,quality,attributes,ordinaryTalents,
    augment:talents.find(s => s.isAugment),layouts,sockets};
}

function fitsType(item,layout) {
  return layout.type === 'Any' || (layout.type === item.layoutType &&
    (layout.subType === 'Any' || layout.subType === item.layoutSubType));
}

/** Candidates on the original item, before the laboratory reserves slots for individual steps. */
export function prototypeLayoutTargets(db, uid, layoutUid, currentAttributes) {
  const item = itemFor(db,uid);
  const layout = db.layouts[layoutUid];
  check(db.client.status === 'verified-client', 'Prototype slot rules require client review');
  check(layout && fitsType(item,layout), 'Schematic does not fit the item type');
  const slots = group(db,item,'attributeSlots');
  check(Array.isArray(currentAttributes) && currentAttributes.length === slots.length &&
    currentAttributes.every((id,i) => generated(slots[i]) ? typeof id === 'string' && Object.hasOwn(db.attributes,id) : id === null),
    'Expected current native attribute UIDs, with null for omitted slots');
  const sourceOrder = slots.flatMap((s,i) => generated(s) ? [i] : []);
  // The lab concatenates cores and minor bonuses. Store picks by declaration even if the core comes last.
  const eligible = sourceOrder.filter(i => !slots[i].isNamedAttribute);
  const cores = eligible.filter(i => slots[i].isCoreAttribute);
  const minors = eligible.filter(i => !slots[i].isCoreAttribute);
  const replace = layout.replace.map(r => (r.coreOnly ? cores : minors).filter(i =>
    (currentAttributes[i] === r.attribute || !currentAttributes.includes(r.attribute))));
  const talent = layout.replaceTalent ? group(db,item,'talentSlots').flatMap((s,i) =>
    s.isRemoved || s.isAugment || s.isNamedTalent ? [] : [i]) : [];
  const adjustable = layout.replaceValues.length ? [...cores,...minors].filter(i => {
    const slot = slots[i], attribute = currentAttributes[i];
    if (slot.presetPercentage >= 0) return false;
    return slot.pools.some(id => {
      const pool = resolvePool(db.attributePools,id);
      const range = pool.rolls[attribute]?.rangeQueryEndpoints;
      return range && !pool.removed.includes(attribute) && range[0] !== range[1];
    });
  }) : [];
  const replaceValues = layout.replaceValues.map(() => [...adjustable]);
  const instanceIndices = groups => groups.map(indices => indices.map(i => sourceOrder.indexOf(i)));
  return {replace,replaceValues,talent,instanceTargets:{replace:instanceIndices(replace),replaceValues:instanceIndices(replaceValues)}};
}

/** Native level-40 generation value before the attribute's UI conversion. A random slot needs an instance percentile. */
export function prototypeAttributeRoll(db, uid, index, attribute, pool, percentile, quality = db.system.quality, {recalibration=false} = {}) {
  const item = itemFor(db,uid);
  check(db.client.status === 'verified-client', 'Prototype roll requires client review');
  const slots = group(db,item,'attributeSlots',quality);
  const slot = slots[index];
  check(slot && generated(slot) && legalAttribute(slots,index,attribute,recalibration && canRecalibrateCore(item,slots,index)) && slot.pools.includes(pool),
    'Invalid Prototype attribute slot or pool');
  const {rolls, removed} = resolvePool(db.attributePools,pool);
  const roll = rolls[attribute];
  check(roll && !removed.includes(attribute) && (slot.preset || roll.requiredLevel <= db.level), 'Attribute has no confirmed slot range');
  const f = Math.fround;
  if (slot.presetPercentage >= 0) {
    check(percentile === undefined, 'Fixed Prototype percentile cannot be overridden');
    percentile = f(f(slot.presetPercentage) * f(0.01));
  } else {
    check(Number.isFinite(percentile) && percentile >= 0 && percentile <= 1, 'Expected an instance percentile in [0,1]');
  }
  const special = quality === db.system.quality && roll.prototypeMax > 0;
  const [low,high] = special ? roll.rollEndpoints : roll.powerEndpoints;
  const value = f(low + f(f(high-low) * f(percentile)));
  const modifier = quality === db.system.quality ? roll.qualityModifier : (roll.baseModifiers[quality] ?? 1);
  return special ? value : f(value * f(modifier));
}

export function prototypeAttributeRange(db,uid,index,attribute,pool,quality = db.system.quality,options) {
  const item = itemFor(db,uid), slots = group(db,item,'attributeSlots',quality);
  const slot = slots[index];
  check(slot,'Unknown attribute slot');
  const fixed = slot.presetPercentage >= 0;
  const args = [db,uid,index,attribute,pool];
  const min = prototypeAttributeRoll(...args,fixed ? undefined : 0,quality,options);
  const max = fixed ? min : prototypeAttributeRoll(...args,1,quality,options);
  const row = resolvePool(db.attributePools,pool).rolls[attribute];
  const fixedDisplay = slot.fixedDisplay ?? slot.fixedDisplays?.[attribute];
  const display = fixed ? [fixedDisplay,fixedDisplay] :
    (quality === db.system.quality ? row.displayEndpoints : row.baseDisplayEndpoints[quality]);
  return {min,max,display,unit:db.attributes[attribute].unit,bonus:db.attributes[attribute].bonus,
    fixedAttribute:!!slot.preset && !(options?.recalibration && canRecalibrateCore(item,slots,index)),
    fixedPercentile:fixed,requiresInstance:!fixed && min!==max};
}

export function prototypePrimaryStats(catalog,db,uid,quality = db.system.quality) {
  const item = itemFor(db,uid);
  profile(db,item,quality);
  const fields = db.primaryRanges[db.configs[item.config].primaryRange]?.fields;
  const attribute = fields?.myAttribute ?? null;
  const curve = db.primaryCurves[attribute];
  const scales = curve?.levelValues?.[quality];
  const scale = scales?.[item.genType] ?? scales?.['*'];
  const result = {attribute,quality,genType:item.genType,power:db.powerBounds[0],scale:scale ?? null,
    armor:null,physicalNear:null,physicalFar:null,pellets:null,baseVolley:null,combatApplied:false};
  if (db.client.status !== 'verified-client' || scale === undefined || Number(fields.myMin ?? 0) || Number(fields.myMax ?? 0)) {
    return {...result,status:'requires-review'};
  }
  if (item.layoutType !== 'Weapon') return {...result,armor:scale,status:'configured'};
  const model = catalog.weapons.find(w => w.uid===item.modelUid);
  if (!model || model.level !== db.level || !(model.pellets > 0) ||
      ![model.physicalNear,model.physicalFar].every(Number.isFinite)) {
    return {...result,status:'missing-model-input'};
  }
  const f = Math.fround, multiplier = Math.max(0.5,scale);
  const near = f(f(model.physicalNear)*multiplier);
  return {...result,status:'configured',physicalNear:near,physicalFar:f(f(model.physicalFar)*multiplier),
    pellets:model.pellets,baseVolley:f(near*model.pellets)};
}

export function prototypeSchematicParameters(db,uid,mode = 'PvE') {
  const layout = db.layouts[uid];
  check(layout && ['PvE','PvP'].includes(mode),'Unknown schematic or mode');
  const field = mode === 'PvE' ? 'pve' : 'pvp';
  const select = rows => rows.map(({attribute,coreOnly,pvpAuthored,...values}) => ({
    ...(attribute && {attribute}),...(coreOnly !== undefined && {coreOnly}),value:values[field],
    source:mode === 'PvP' && !pvpAuthored ? 'schema-default' : 'native'
  }));
  return {mode,add:select(layout.add),replace:select(layout.replace),replaceValues:select(layout.replaceValues),
    replaceTalent:layout.replaceTalent,combatApplied:false};
}

/** The same registered asset IDs bind item art and talent icons in both projections. */
export function prototypeIcon(db,object,assetManifest) {
  if (typeof object === 'string') {
    const uid = object;
    object = db.items[uid] ?? db.layouts[uid] ?? db.augments[uid] ?? db.replacementTalents[uid] ??
      (uid === db.system.currency.uid ? db.system.currency : {sprite:db.ordinaryTalentSprites[uid]});
  }
  const sprite = db.sprites[object?.sprite];
  const key = object?.asset_ref || sprite?.asset_refs[0];
  if (!key) return null;
  const path = assetManifest?.prototypeAssets?.[key];
  return {key,url:path ? '/'+path : null};
}

export function prototypeAugmentParameters(db, uid, level, mode = 'default', efficiency) {
  const talent = db.augments[uid];
  check(db.client.status === 'verified-client' && talent && Object.hasOwn(talent.branches,mode),
    'Unknown or unverified Prototype augment mode');
  check(Number.isInteger(level) && level >= 1 && level <= db.system.xp.myPrototypeMaxLevel, 'Invalid augment level');
  check(efficiency === undefined || Number.isFinite(efficiency) && efficiency >= 0, 'Invalid final augment efficiency');
  return talent.branches[mode].parameters.map(p => {
    const raw = p.levelValues[level-1];
    const panelAttribute = db.system.panelOverrides[p.attribute] ?? null;
    let panelValue = raw;
    if (panelAttribute) {
      const formula = db.attributes[panelAttribute].formula.replace(/["\s]/g,'').toLowerCase();
      check(formula === '(1+augment_efficiency_final)*'+db.attributes[p.attribute].key.toLowerCase(),
        'Unreviewed augment panel formula');
      panelValue = efficiency === undefined ? null : Math.fround(Math.fround(1+Math.fround(efficiency))*raw);
    }
    return {attribute:p.attribute,raw,display:p.displayValues[level-1],panelAttribute,panelValue};
  });
}

export function prototypeAugmentPreview(db,uid,level,{mode='PvE',efficiency} = {}) {
  const talent = db.augments[uid];
  check(talent && (mode === 'PvE' || mode === 'PvP' || Object.hasOwn(talent.branches,mode)), 'Unknown augment mode');
  const branch = Object.hasOwn(talent.branches,mode) ? mode : 'default';
  const parameters = prototypeAugmentParameters(db,uid,level,branch,efficiency);
  return {level,mode,branch,parameters,efficiency:efficiency ?? null,combatApplied:false,
    nextLevelXp:db.system.xp.requiredForNextLevel[level-1] ?? null,
    nextLevelCoreCost:db.system.levelCosts[level-1] ?? null};
}
