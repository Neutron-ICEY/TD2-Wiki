import {check,object} from './contracts.mjs';
import {passiveStat,statistic} from './catalog.mjs';
import {equipmentQualityOptions,prototypeAttributeRoll,prototypeAugmentPreview,prototypeLayoutTargets,
  prototypeOptions,prototypePrimaryStats,prototypeSchematicParameters,prototypeText} from './prototypes.mjs';

const ECHO='C541AEEB69315D340010C1CB1056BDD8', PARADOX='C541AEEB691EC6F70003C4739B76B4AD';

export function isCombatAugment(uid) {
  return uid===ECHO || uid===PARADOX;
}

export function prototypeTalent(options,config,db) {
  const ordinary=options.ordinaryTalents[0];
  if (config.ordinaryTalent!=null) check(ordinary?.choices.includes(config.ordinaryTalent),'Invalid Prototype ordinary talent');
  const layout=config.layout;
  if (layout && Object.hasOwn(layout,'skipTalent')) check(typeof layout.skipTalent==='boolean','Invalid Prototype layout skipTalent');
  const replacement=layout?.skipTalent ? null : db.layouts[layout?.uid]?.replaceTalent;
  return replacement ?? config.ordinaryTalent ?? ordinary?.preset ?? null;
}

export function equippedAugment(db,entry,options=prototypeOptions(db,entry.uid)) {
  const augment=entry.prototype.augment;
  if (augment) check(options.augment?.choices.includes(augment.uid),'Invalid Prototype augment');
  if (augment?.enabled !== undefined) check(typeof augment.enabled === 'boolean','Invalid Prototype augment switch');
  return augment;
}

/** Resolve declared slots in native operation order. Each choice snapshots its own before/after rows. */
export function resolvePrototypeSlots(db, uid, config, {reselectInvalid = false} = {}) {
  const options = prototypeOptions(db, uid, {recalibration:true});
  const attributes = object(config.attributes, 'Prototype attributes');
  const slots = db.slotGroups[db.configs[options.item.config].attributeSlots].slots;
  const baseRows = Array(slots.length).fill(null);
  const seen = new Set();
  for (const slot of options.attributes) {
    if (slot.instanceIndex === null) continue;
    const pick = attributes[slot.index];
    check(pick && !seen.has(pick.attribute), 'Missing or duplicate Prototype attribute at slot ' + slot.index);
    const value = prototypeAttributeRoll(db, uid, slot.index, pick.attribute, pick.pool, pick.percentile, db.system.quality, {recalibration:true});
    baseRows[slot.index] = {attribute: pick.attribute, value, core: slot.isCoreAttribute, named: slot.isNamedAttribute};
    seen.add(pick.attribute);
  }
  check(Object.keys(attributes).length === seen.size, 'Unexpected Prototype attribute slot');
  const rows = [...baseRows], steps = [];
  const layout = config.layout;
  const talent = prototypeTalent(options, config, db);
  if (layout == null) return {options, baseRows, rows, steps, talent, parameters: null};
  check(options.layouts.includes(layout.uid), 'Schematic does not fit the Prototype item');
  const parameters = prototypeSchematicParameters(db, layout.uid, layout.mode ?? 'PvE');
  const targets = object(layout.targets ?? {}, 'Prototype layout targets');
  const candidates = prototypeLayoutTargets(db, uid, layout.uid, baseRows.map(r => r?.attribute ?? null));
  // Both laboratory pick lists write the same occupied-slot array. A skip reserves nothing.
  const used = new Set();
  for (const op of ['replace', 'replaceValues']) {
    for (const [i, param] of parameters[op].entries()) {
      const key = op + ':' + i;
      const indices = candidates[op][i].filter(index => !used.has(index));
      const choices = indices.map(index => {
        const before = rows[index];
        const after = op === 'replace'
          ? {...before, attribute: param.attribute, value: param.value, schematicMark: 'replace'}
          : {...before, value: prototypeAttributeRoll(db, uid, index, before.attribute, attributes[index].pool,
              param.value, db.system.quality, {recalibration:true}), schematicMark: 'scale'};
        return {index, before, after};
      });
      let selected = targets[key];
      if (!Object.hasOwn(targets, key) || (reselectInvalid && selected !== 'skip' && !indices.includes(selected))) {
        selected = indices[0] ?? 'skip';
      }
      if (selected !== 'skip') {
        const choice = choices.find(c => c.index === selected);
        check(choice, 'Invalid schematic target ' + key);
        rows[selected] = choice.after;
        used.add(selected);
      }
      steps.push({key, op, param, choices, selected});
    }
  }
  check(Object.keys(targets).every(key => steps.some(step => step.key === key)), 'Unknown schematic target');
  for (const row of parameters.add) rows.push({...row, schematicMark: 'add'});
  return {options, baseRows, rows, steps, talent, parameters};
}

export function resolvePrototype(catalog,entry,category) {
  const db=catalog.prototypes, uid=entry.uid, config=entry.prototype;
  check(db,'Prototype catalog must be loaded');
  check(equipmentQualityOptions(catalog,db,uid).prototype,'Item has no Prototype quality');
  const {options,rows,talent}=resolvePrototypeSlots(db,uid,config);
  const augment=equippedAugment(db,entry,options);
  const primary=prototypePrimaryStats(catalog,db,uid);
  if (primary.armor!==null) rows.push({attribute:primary.attribute,value:primary.armor});
  const rules=Object.values(catalog.combat.rollRules);
  let headCore=0;
  const contributions=rows.filter(Boolean).map(({attribute,value,core,named})=>{
    const def=db.attributes[attribute], name=prototypeText(db,attribute).text??def.key;
    const rule=rules.find(r=>r.uid===attribute && !!r.core===!!core && def.wikiAttributeIds.includes(r.id));
    const stat=def.key==='Augment_Efficiency_Final'?'augmentEfficiency':
      passiveStat(def.key,category)??statistic(def.label?.zh??rule?.name??name,category);
    if ((core || named) && stat==='headFlat') headCore+=value;
    const color=core && rule?.core;
    return {source:(options.item.name?.zh??uid)+' · '+name,attribute,name,stat,value,...(color && {core:color})};
  });
  return {options,primary,contributions,talent,augment,headCore};
}

// One script reads the final panel value across enabled items. Fixed payloads (rounds,
// seconds, resistance) belong to the script and are not multiplied by the item count.
export function aggregateAugmentParameters(db, augments, efficiency) {
  const previews = augments.map(a => ({
    enabled: a.enabled !== false,
    params: prototypeAugmentPreview(db, a.uid, a.level, {
      mode: a.mode ?? 'PvE', efficiency: a.efficiency ?? efficiency,
    }).parameters,
  }));
  const active = previews.filter(p => p.enabled);
  return previews[0].params.map((param, i) => {
    if (!param.panelAttribute) {
      const values = (active.length ? active : previews).map(p => p.params[i].raw);
      return {...param, raw: Math.max(...values)};
    }
    let value = active.reduce((sum, p) => sum + p.params[i].panelValue, 0);
    check(Number.isFinite(value) && value >= 0, 'Invalid Prototype panel value');
    if (db.attributes[param.attribute].key.endsWith('_activation_chance')) value = Math.min(1, value);
    return {...param, panelValue: value};
  });
}

export function resolveAugments(db, augments, efficiency) {
  const result = {echoChance: 0, paradoxChance: 0, paradoxRefill: 0};
  for (const uid of [ECHO, PARADOX]) {
    const equipped = augments.filter(a => a.uid === uid && a.enabled !== false);
    if (!equipped.length) continue;
    const params = aggregateAugmentParameters(db, equipped, efficiency);
    const chance = params.find(p => p.panelAttribute).panelValue;
    if (uid === ECHO) result.echoChance = chance;
    else {
      result.paradoxChance = chance;
      const refill = params.find(p => db.attributes[p.attribute].key === 'talent_augment_paradox_ammo_refill').raw;
      check(Number.isSafeInteger(refill) && refill >= 0, 'Invalid Paradox refill');
      result.paradoxRefill = refill;
    }
  }
  return result;
}
