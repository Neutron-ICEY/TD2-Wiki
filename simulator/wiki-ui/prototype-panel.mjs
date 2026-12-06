import {isCombatAugment, resolvePrototypeSlots} from '../prototype-equipment.mjs';
import {buildEquippedPrototype} from './prototype-state.mjs';
import {gearRollSlots, weaponRollSlots} from '../loadout.mjs';
import {grantOptions} from '../catalog.mjs';
import {describeTalent} from '../mechanisms.mjs';
import {
  equipmentQualityOptions,
  prototypeAttributeRange,
  prototypeAugmentPreview,
  prototypeIcon,
  prototypeOptions,
  prototypeText,
} from '../prototypes.mjs';
import {formatEquipmentAttribute as formatProtoAttrValue, WEAPON_SLOT_NAMES, attributeColor, badge, editorChoice, editorRow, equipmentRollEditor, el, rangeControl, setRangeValue, renderRichText, rollIconKey, fillTalentParameters, fmt, stripHtml, talentSlot, uiIconUrl} from './ui-helpers.mjs';

function drawerQuality(quality) {
  return ({Orange: 'high_end', GearSet: 'gear_set', Exotic: 'exotic'})[quality] ?? 'high_end';
}

const QUALITY_ZH = {
  Orange: '顶级',
  GearSet: '装备组',
  Prototype: '原型',
};

export {formatEquipmentAttribute as formatProtoAttrValue} from './ui-helpers.mjs';

export function formatProtoRangeDisplay(db, uid, range) {
  if (!range) return '—';
  const lo = formatProtoAttrValue(db, uid, range.min), hi = formatProtoAttrValue(db, uid, range.max);
  return lo === hi ? lo : lo + ' – ' + hi;
}

/** Format prototype rich text (including {0}/{1} parameter placeholders and <color> tags) into safe DOM nodes. */
export function renderProtoRichText(rawText, params = null) {
  return renderRichText(rawText, params);
}

/** Ensure build._prototype container exists and return slot prototype state (or null if ordinary). */
export function getSlotPrototype(build, kind, slot) {
  return build?._prototype?.[kind]?.[slot] ?? null;
}

/** Remove prototype state for a slot when switching back to ordinary or unequipping. */
export function clearSlotPrototype(build, kind, slot) {
  if (build?._prototype?.[kind]) delete build._prototype[kind][slot];
}

function editorSlots(options) {
  const generated = options.attributes.filter(s => s.status === 'generated' && s.choices.length);
  if (options.item.layoutType === 'Weapon') return generated;
  const order = s => s.isCoreAttribute ? 0 : s.isNamedAttribute ? 1 : 2;
  return generated.sort((a,b) => order(a) - order(b));
}

/** Create or sanitize a valid prototype state object for a configured item UID, preserving legal ordinary rolls & talent. */
export function ensureSlotPrototype(protoDb, build, kind, slot, uid, catalog = null) {
  build._prototype ??= {weapons: {}, gear: {}};
  build._prototype[kind] ??= {};
  const existing = build._prototype[kind][slot];
  if (existing && existing.uid === uid && existing.enabled) return existing;

  const ordEntry = build?.[kind]?.[slot];
  const ordinaryUids = (ordEntry?.rolls ?? []).map(r =>
    kind === 'weapons' ? r?.id : catalog?.combat.rollRules[r?.rule]?.uid);
  const opts = prototypeOptions(protoDb, uid, {recalibration: true});
  const attrs = {};
  const used = new Set();
  for (const [i,s] of editorSlots(opts).entries()) {
    const available = s.choices.filter(c => !used.has(c.attribute));
    const pick = available.find(c => c.attribute === ordinaryUids[i])
      ?? available.find(c => ordinaryUids.includes(c.attribute))
      ?? available.find(c => c.attribute === s.preset) ?? available[0];
    used.add(pick.attribute);
    attrs[s.index] = {...pick, ...(s.fixedPercentage == null && {percentile: 1})};
  }
  const ordTalentSlot = opts.ordinaryTalents[0];
  const keptTalent = ordTalentSlot?.choices.includes(ordEntry?.talent) ? ordEntry.talent : null;
  const state = {
    enabled: true,
    uid,
    attributes: attrs,
    ordinaryTalent: ordTalentSlot?.preset ?? keptTalent,
    augmentUid: opts.augment?.choices?.[0] ?? null,
    augmentLevel: protoDb.system.xp?.myPrototypeMaxLevel ?? 10,
    layoutUid: null,
    layoutTargets: {},
    layoutSkipTalent: false,
  };
  if (ordEntry) {
    delete ordEntry.rolls;
    delete ordEntry.talent;
  }
  build._prototype[kind][slot] = state;
  return state;
}

/** Convert the current native base slots, before schematic operations, to ordinary max rolls. */
export function restoreOrdinaryQuality(catalog, build, kind, slot) {
  const state = getSlotPrototype(build, kind, slot);
  if (!state) return;
  const entry = build[kind][slot];
  const weapon = kind === 'weapons';
  const item = weapon ? catalog.weapons.find(w => w.uid === entry.uid) : catalog.combat.items[entry.uid];
  if (!item) return;
  const choices = weapon ? weaponRollSlots(catalog, item) : gearRollSlots(catalog, item);
  const previous = editorSlots(prototypeOptions(catalog.prototypes, entry.uid, {recalibration:true}))
    .map(s => state.attributes[s.index].attribute);
  const used = new Set();
  entry.rolls = choices.map((options, i) => {
    const candidates = options.map(option => {
      const rule = weapon ? option : catalog.combat.rollRules[option];
      return {uid: weapon ? rule.id : rule.uid, key: option, value: rule.granted ?? rule.maximum};
    }).filter(candidate => !used.has(candidate.uid));
    const selected = candidates.find(c => c.uid === previous[i])
      ?? candidates.find(c => previous.includes(c.uid)) ?? candidates[0];
    if (!selected) return null;
    used.add(selected.uid);
    return weapon ? {id: selected.uid, value: selected.value} : {rule: selected.key, value: selected.value};
  });
  const {choice} = grantOptions(catalog, entry.uid, item.quality);
  if (choice.includes(state.ordinaryTalent)) entry.talent = state.ordinaryTalent;
  else delete entry.talent;
  clearSlotPrototype(build, kind, slot);
}

/** Preserve compatible prototype state (augment, level, schematic, roll percentiles) after swapping an item. */
export function carrySlotPrototype(catalog, protoDb, build, kind, slot, newUid, newQuality, oldProto, expertise = 0) {
  if (!protoDb || !oldProto?.enabled || !newUid) return;
  const qOpts = equipmentQualityOptions(catalog, protoDb, newUid, {quality: newQuality, level: 40, expertise});
  if (!qOpts.prototype) return;
  const nextState = ensureSlotPrototype(protoDb, build, kind, slot, newUid, catalog);
  const opts = prototypeOptions(protoDb, newUid, {recalibration: true});
  if (oldProto.augmentUid && opts.augment?.choices?.includes(oldProto.augmentUid)) {
    nextState.augmentUid = oldProto.augmentUid;
  }
  if (oldProto.augmentLevel != null) {
    const maxLv = protoDb.system.xp?.myPrototypeMaxLevel ?? 10;
    nextState.augmentLevel = Math.min(maxLv, Math.max(1, Math.round(oldProto.augmentLevel)));
  }
  if (oldProto.augmentDisabled != null) {
    nextState.augmentDisabled = Boolean(oldProto.augmentDisabled);
  }
  if (oldProto.layoutUid && opts.layouts?.includes(oldProto.layoutUid)) {
    nextState.layoutUid = oldProto.layoutUid;
    nextState.layoutSkipTalent = Boolean(oldProto.layoutSkipTalent);
    nextState.layoutTargets = {};
  }
  const oldAttrByUid = new Map(Object.values(oldProto.attributes ?? {}).map(a => [a.attribute, a]));
  for (const s of editorSlots(opts)) {
    const cur = nextState.attributes?.[s.index];
    const prev = cur && oldAttrByUid.get(cur.attribute);
    if (prev && s.fixedPercentage == null && typeof prev.percentile === 'number') {
      cur.percentile = prev.percentile;
    }
  }
}

/** Resolve concise display info for a Prototype slot card (augment icon, level, schematic name, roll chips). */
export function summarizeSlotPrototype(catalog, protoDb, manifest, protoState) {
  if (!protoDb || !protoState?.enabled) return null;
  const uid = protoState.uid;
  if (protoDb.items[uid]?.status !== 'configured') return null;

  const resolved = resolvePrototypeSlots(protoDb, uid, buildEquippedPrototype(protoState));
  const augDef = protoState.augmentUid ? protoDb.augments[protoState.augmentUid] : null;
  const augName = augDef ? prototypeText(protoDb, augDef.name).text : null;
  const augIcon = protoState.augmentUid ? prototypeIcon(protoDb, protoState.augmentUid, manifest)?.url : null;
  const layoutDef = protoState.layoutUid ? protoDb.layouts[protoState.layoutUid] : null;
  const layoutName = layoutDef ? prototypeText(protoDb, layoutDef.name).text : null;

  const ordered = editorSlots(resolved.options).map(s => resolved.rows[s.index])
    .concat(resolved.rows.slice(resolved.baseRows.length));
  const chips = [];
  for (const w of ordered) {
    const name = prototypeText(protoDb, w.attribute).text ?? w.attribute;
    const valStr = formatProtoAttrValue(protoDb, w.attribute, w.value);
    const colorKey = attributeColor(protoDb, w.attribute);
    chips.push({
      name,
      valueStr: valStr,
      text: `${name} ${valStr}`,
      isCore: w.core,
      isNamed: w.named,
      colorKey,
      schematicMark: w.schematicMark,
    });
  }

  const ordTalentUid = resolved.talent;
  const replacement = protoDb.replacementTalents[ordTalentUid];
  const ordTalentName = prototypeText(protoDb, replacement?.name).text
    ?? catalog.combat.talents[ordTalentUid]?.name ?? ordTalentUid;
  const talentReplacedBySchematic = Boolean(resolved.parameters?.replaceTalent && !protoState.layoutSkipTalent);
  const ordTalentIcon = ordTalentUid ? (prototypeIcon(protoDb, ordTalentUid, manifest)?.url ?? null) : null;

  return {
    augName, augIcon, augmentLevel: protoState.augmentLevel ?? 1,
    layoutName, ordTalentUid, ordTalentName, ordTalentIcon,
    talentReplacedBySchematic, chips,
  };
}

/**
 * Render the quality switch bar (Ordinary vs Prototype) inside a Weapon or Gear drawer.
 * Returns { isPrototype, qOpts }.
 */
export function renderQualitySwitchBar(parent, {catalog, protoDb, manifest, build, kind, slot, uid, baseQuality, expertise = 0, onMutate, onRedraw}) {
  if (!protoDb || !uid) return {isPrototype: false, qOpts: null};

  const qOpts = equipmentQualityOptions(catalog, protoDb, uid, {
    quality: baseQuality,
    level: 40,
    expertise,
  });
  const protoState = getSlotPrototype(build, kind, slot);
  const isPrototype = Boolean(protoState?.enabled && protoState.uid === uid && qOpts.prototype);

  if (!qOpts.prototype) {
    return {isPrototype: false, qOpts};
  }

  const box = el('div', {className: 'proto-quality-bar quality-frame q-' + (isPrototype ? 'prototype' : drawerQuality(baseQuality))});
  const ordinary = kind === 'weapons' ? catalog.weapons.find(w => w.uid === uid) : catalog.combat.items[uid];
  const ordLabel = qOpts.ordinaryQualities.map(q => QUALITY_ZH[q] ?? q).join(' / ') || '顶级';
  const switcher = el('div', {className: 'segmented segmented-sm', role: 'group', 'aria-label': '品质切换'},
    el('button', {
      type: 'button',
      className: !isPrototype ? 'active' : '', disabled: !ordinary,
      onClick: () => {
        if (!isPrototype || !ordinary) return;
        restoreOrdinaryQuality(catalog, build, kind, slot);
        onMutate(true);
        onRedraw();
      },
    }, ordLabel),
    el('button', {
      type: 'button',
      className: isPrototype ? 'active' : '',
      onClick: () => {
        if (isPrototype) return;
        ensureSlotPrototype(protoDb, build, kind, slot, uid, catalog);
        onMutate(true);
        onRedraw();
      },
    }, '原型'),
  );

  box.append(
    el('div', {className: 'row-inline', style: {justifyContent: 'space-between', width: '100%'}},
      el('span', {className: 'field-label'}, '品质'),
      switcher,
    ),
  );

  parent.append(box);
  return {isPrototype, qOpts};
}

/** Collect all equipped Prototype augments on a build, aggregated by augment UID for both DPS and non-DPS augments. */
export function collectBuildPrototypeAugments(protoDb, manifest, build, efficiency) {
  const dpsMap = new Map();
  const nonDpsMap = new Map();
  if (!protoDb || !build?._prototype) return {dps: [], nonDps: []};

  const slotLabels = {
    ...WEAPON_SLOT_NAMES,
    mask: '面具', chest: '胸甲', backpack: '背包', gloves: '手套', holster: '枪套', kneepads: '护膝',
  };

  for (const kind of ['weapons', 'gear']) {
    for (const [slot, ps] of Object.entries(build._prototype[kind] ?? {})) {
      if (!ps?.enabled || !ps.augmentUid || !protoDb.augments[ps.augmentUid]) continue;
      const augDef = protoDb.augments[ps.augmentUid];
      const name = prototypeText(protoDb, augDef.name).text ?? ps.augmentUid;
      const desc = prototypeText(protoDb, augDef.description).text ?? '';
      const iconUrl = prototypeIcon(protoDb, ps.augmentUid, manifest)?.url;
      const lv = ps.augmentLevel ?? (protoDb.system.xp?.myPrototypeMaxLevel ?? 10);
      const preview = protoDb.client?.status === 'verified-client'
        ? prototypeAugmentPreview(protoDb, ps.augmentUid, lv, {mode: ps.augmentMode ?? 'PvE', efficiency: ps.augmentEfficiency ?? efficiency})
        : null;
      const primaryParam = preview?.parameters?.[0] ?? null;
      const primaryAttr = primaryParam?.panelAttribute ?? primaryParam?.attribute ?? null;
      const primaryVal = primaryParam ? (primaryParam.panelAttribute ? primaryParam.panelValue : primaryParam.raw) : null;
      const primaryStr = primaryParam ? formatProtoAttrValue(protoDb, primaryAttr, primaryVal) : '—';

      if (isCombatAugment(ps.augmentUid)) {
        const carried = kind === 'weapons' && slot !== (build.active ?? 'primary');
        const mapKey = (carried ? 'carried:' : 'active:') + ps.augmentUid;
        if (!dpsMap.has(mapKey)) {
          dpsMap.set(mapKey, {
            states: [], entries: [], uid: ps.augmentUid, weapon: kind === 'weapons', carried,
            name, desc, iconUrl, level: lv, mode: ps.augmentMode ?? 'PvE',
            primaryAttr, preview, totalVal: 0, allVal: 0, hasNumeric: false,
          });
        }
        const b = dpsMap.get(mapKey);
        b.states.push(ps);
        if (kind === 'weapons') b.weapon = true;
        b.entries.push({slotLabel: slotLabels[slot], level: lv, valueStr: primaryStr});
        if (typeof primaryVal === 'number' && Number.isFinite(primaryVal)) {
          b.allVal += primaryVal;
          if (ps.augmentEnabled !== false) b.totalVal += primaryVal;
          b.hasNumeric = true;
        }
      } else {
        if (!nonDpsMap.has(ps.augmentUid)) {
          nonDpsMap.set(ps.augmentUid, {
            uid: ps.augmentUid,
            name,
            desc,
            iconUrl,
            primaryAttr,
            entries: [], states: [],
            totalVal: 0,
            hasNumeric: false,
          });
        }
        const bucket = nonDpsMap.get(ps.augmentUid);
        bucket.states.push(ps);
        bucket.entries.push({slotLabel: slotLabels[slot], level: lv, valueStr: primaryStr, preview});
        if (typeof primaryVal === 'number' && Number.isFinite(primaryVal)) {
          if (ps.augmentEnabled !== false) bucket.totalVal += primaryVal;
          bucket.hasNumeric = true;
        }
      }
    }
  }

  const dps = [...dpsMap.values()].map(b => {
    const shownVal = b.totalVal > 0 ? b.totalVal : b.allVal;
    const primaryStr = b.hasNumeric && b.primaryAttr
      ? formatProtoAttrValue(protoDb, b.primaryAttr, shownVal)
      : (b.entries[0]?.valueStr ?? '—');
    const mergedParams = b.preview?.parameters?.map((p, idx) => idx === 0 && b.hasNumeric
      ? {...p, ...(p.panelAttribute ? {panelValue: shownVal} : {raw: shownVal})}
      : p);
    const slotLabel = b.entries.length === 1
      ? `${b.entries[0].slotLabel} Lv.${b.entries[0].level}`
      : `${b.entries.length} 件 · ${b.entries.map(e => `${e.slotLabel} Lv.${e.level}`).join(' + ')}`;
    return {
      ...b,
      primaryStr,
      slotLabel,
      preview: b.preview ? {...b.preview, parameters: mergedParams} : null,
    };
  });

  const nonDps = [...nonDpsMap.values()].map(b => ({
    ...b,
    totalStr: b.hasNumeric && b.primaryAttr ? formatProtoAttrValue(protoDb, b.primaryAttr, b.totalVal) : '—',
  }));
  return {dps, nonDps};
}

/**
 * Render the Prototype editor reusing the exact same `.hud-section` / `.roll-editor-row` template as ordinary items.
 */
export function renderPrototypeItemEditor(parent, {catalog, protoDb, manifest, build, kind, slot, uid, loadoutEfficiency, onMutate, onRedraw, renderBaseEditor}) {
  const protoState = ensureSlotPrototype(protoDb, build, kind, slot, uid);
  const clientVerified = protoDb.client?.status === 'verified-client';
  const resolve = options => resolvePrototypeSlots(protoDb, uid, buildEquippedPrototype(protoState), options);
  const resolved = clientVerified ? resolve() : null;
  const currentAttrs = resolved?.baseRows.map(row => row?.attribute ?? null);
  // Editing an earlier choice can invalidate a later target. Preserve all still-legal choices and skips.
  function updateTargets(patch) {
    Object.assign(protoState.layoutTargets, patch);
    if (protoState.layoutUid) {
      for (const step of resolve({reselectInvalid: true}).steps) {
        if (Object.hasOwn(protoState.layoutTargets, step.key)) protoState.layoutTargets[step.key] = step.selected;
      }
    }
    onMutate(true);
    onRedraw();
  }
  const opts = prototypeOptions(protoDb, uid, {
    quality: protoDb.system.quality,
    currentAttributes: currentAttrs, recalibration: true,
  });
  const coreIcon = prototypeIcon(protoDb, protoDb.system.currency.uid, manifest)?.url;
  const coreName = prototypeText(protoDb, protoDb.system.currency.name).text ?? '原型核心';

  const talentReplaced = Boolean(resolved?.parameters?.replaceTalent && !protoState.layoutSkipTalent);
  const replacement = talentReplaced ? () => {
    const repUid = resolved.talent;
    const rep = protoDb.replacementTalents[repUid];
    const name = prototypeText(protoDb, rep.name).text;
    const select = el('select', {disabled: true, 'aria-label': '示意图替换天赋'}, el('option', {}, name));
    return talentSlot('天赋槽', editorChoice(select, prototypeIcon(protoDb, repUid, manifest)?.url),
      renderProtoRichText(fillTalentParameters(prototypeText(protoDb, rep.description).text, catalog.talentDisplay?.[repUid])),
      badge('示意图已替换', 'proto'));
  } : null;

  renderBaseEditor({state: protoState, talent: opts.ordinaryTalents[0], replacement,
    modCount: opts.sockets.filter(s => s.tags.includes('Gear')).length,
    renderRolls(section) {
      if (!clientVerified) {
        section.append(el('p', {className: 'muted'}, '此版本的原型属性数值尚未验证。'));
        return;
      }
      for (const s of editorSlots(opts)) {
        const pick = protoState.attributes[s.index];
        const rng = prototypeAttributeRange(protoDb, uid, s.index, pick.attribute, pick.pool, opts.quality, {recalibration: true});
        const select = el('select', {disabled: s.choices.length <= 1,
          onChange: () => {
            const choice = s.choices.find(c => c.attribute === select.value);
            protoState.attributes[s.index] = {...choice, ...(s.fixedPercentage == null && {percentile: 1})};
            updateTargets({});
          }}, ...s.choices.map(c => el('option', {value: c.attribute, selected: c.attribute === pick.attribute},
            prototypeText(protoDb, c.attribute).text)));
        const color = attributeColor(protoDb, pick.attribute);
        const label = kind === 'weapons' ? '武器词条 ' + (s.instanceIndex + 1) : s.isCoreAttribute ? '主要属性' : '次要属性';
        const native = protoDb.attributes[pick.attribute];
        const scale = native.bonus === 'Percentage' ? 100 : 1;
        const display = raw => formatProtoAttrValue(protoDb, pick.attribute, raw).replaceAll(',', '').replace(/[^0-9.+-]/g, '');
        const min = Number(display(rng.min)), max = Number(display(rng.max));
        section.append(equipmentRollEditor({select, icon: uiIconUrl(manifest, rollIconKey(kind === 'weapons', s.isCoreAttribute, color)),
          label, range: '范围：' + formatProtoRangeDisplay(protoDb, pick.attribute, rng), min, max,
          value: display(resolved.baseRows[s.index].value), step: native.decimals ? 10 ** -native.decimals : 1,
          fixed: !rng.requiresInstance || min === max, refresh: onRedraw,
          setValue(value) {
            pick.percentile = value >= max ? 1 : value <= min ? 0 : Math.max(0, Math.min(1, (value / scale - rng.min) / (rng.max - rng.min)));
            onMutate(true);
          }}));
      }
    }});
  /* 2. Independent Prototype Augment Slot (unified single-row layout matching attribute rolls) */
  if (opts.augment?.choices?.length) {
    const augSec = el('div', {className: 'hud-section is-proto-section roll-editor-section'});
    augSec.append(el('div', {className: 'hud-sec-head'},
      el('h3', {className: 'hud-sec-title'}, '原型独立强化槽'),
    ));

    const augSel = el('select', {
      'aria-label': '强化',
      onChange: () => { protoState.augmentUid = augSel.value || null; delete protoState.augmentEnabled; onMutate(true); onRedraw(); },
    },
      el('option', {value: ''}, '（未装备强化）'),
      ...opts.augment.choices.map(u => {
        const def = protoDb.augments[u];
        const nm = def ? prototypeText(protoDb, def.name).text : u;
        return el('option', {value: u, selected: protoState.augmentUid === u}, nm ?? u);
      }),
    );

    const maxLv = protoDb.system.xp.myPrototypeMaxLevel ?? 10;
    const lv = Math.min(maxLv, Math.max(1, Number(protoState.augmentLevel) || 1));
    const hasAug = Boolean(protoDb.augments[protoState.augmentUid]);
    const augIcon = hasAug ? prototypeIcon(protoDb, protoState.augmentUid, manifest)?.url : null;
    const lvInp = el('input', {
      type: 'number', 'aria-label': '强化等级数值', min: 1, max: maxLv, step: 1, value: lv, disabled: !hasAug,
      onChange: () => updateLevel(Number(lvInp.value)),
    });
    const lvSlider = rangeControl({
      'aria-label': '强化等级', min: 1, max: maxLv, step: 1, value: lv, disabled: !hasAug,
      onInput: () => { lvInp.value = lvSlider.value; },
      onChange: () => updateLevel(Number(lvSlider.value)),
    });
    const details = el('div', {className: 'augment-level-details'});
    augSec.append(
      editorRow([editorChoice(augSel, augIcon), lvInp],
        lvSlider,
        el('div', {className: 'roll-range-meta'},
          el('span', {}, '强化等级'),
          el('span', {}, `范围：1 – ${maxLv}`))),
      details,
    );

    function updateLevel(value) {
      const level = Math.min(maxLv, Math.max(1, Math.round(value) || 1));
      protoState.augmentLevel = level;
      lvInp.value = String(level);
      setRangeValue(lvSlider, level);
      onMutate(true);
      renderLevelDetails(level);
    }
    function renderLevelDetails(level) {
      details.replaceChildren();
      if (!protoDb.augments[protoState.augmentUid] || !clientVerified) return;
      const augDef = protoDb.augments[protoState.augmentUid];
      const augDesc = prototypeText(protoDb, augDef.description).text;
      const preview = prototypeAugmentPreview(protoDb, protoState.augmentUid, level, {
        mode: protoState.augmentMode ?? 'PvE',
        efficiency: protoState.augmentEfficiency ?? loadoutEfficiency?.() ?? 0,
      });

      details.append(el('div', {className: 'proto-talent-preview'},
        el('div', {style: {minWidth: 0}},
          preview.branch && preview.branch !== 'default'
            ? el('div', {className: 'row-inline', style: {gap: '6px', marginBottom: '3px'}}, badge(`分支：${preview.branch}`))
            : null,
          el('div', {className: 'muted'}, renderProtoRichText(augDesc, preview.parameters)),
        ),
      ));

      if (preview.nextLevelXp != null || preview.nextLevelCoreCost != null) {
        details.append(el('div', {className: 'row-inline muted', style: {gap: '8px', fontSize: '11px'}},
          coreIcon ? el('img', {src: coreIcon, alt: coreName, className: 'proto-inline-icon'}) : null,
          el('span', {}, `升至 Lv.${preview.level + 1}：需经验 ${fmt(preview.nextLevelXp, 0)} · 消耗 ${preview.nextLevelCoreCost ?? 0} ${coreName}`),
        ));
      }
    }
    renderLevelDetails(lv);
    parent.append(augSec);
  }

  /* 3. Schematic (In-game Prototype Lab step-by-step slot targeting, native Skip & live Before -> After preview) */
  const LAYOUT_TYPE_ZH = {Weapon: '武器示意图', GearSet: '装备套组示意图', BrandSet: '品牌套组示意图', Any: '通用示意图'};
  const LAYOUT_SUBTYPE_ZH = {
    Any: '不限', AssaultRifle: '突击步枪', SubMachinegun: '冲锋枪', LightMachinegun: '轻机枪',
    Rifle: '步枪', MarksmanRifle: '射手步枪', Shotgun: '霰弹枪', Pistol: '手枪',
    BodyArmor: '防弹衣', Backpack: '背包', Mask: '面具', Gloves: '手套', Holster: '枪套', Kneepad: '护膝',
  };
  const iconAdd = uiIconUrl(manifest, 'schematic:add');
  const iconReplace = uiIconUrl(manifest, 'schematic:replace');
  const iconScale = uiIconUrl(manifest, 'schematic:scale');

  const laySec = el('div', {className: 'hud-section is-proto-section'});
  const curTab = protoState._layoutTab ?? 'all';
  const attrLayouts = opts.layouts.filter(u => !protoDb.layouts[u]?.replaceTalent);
  const talentLayouts = opts.layouts.filter(u => Boolean(protoDb.layouts[u]?.replaceTalent));
  const filteredLayouts = curTab === 'attr' ? attrLayouts : curTab === 'talent' ? talentLayouts : opts.layouts;

  const tabBar = el('div', {className: 'segmented segmented-sm', role: 'group', 'aria-label': '示意图分类'},
    el('button', {type: 'button', className: curTab === 'all' ? 'active' : '', onClick: () => { protoState._layoutTab = 'all'; onRedraw(); }}, `全部 (${opts.layouts.length})`),
    el('button', {type: 'button', className: curTab === 'attr' ? 'active' : '', onClick: () => { protoState._layoutTab = 'attr'; onRedraw(); }}, `属性 (${attrLayouts.length})`),
    el('button', {type: 'button', className: curTab === 'talent' ? 'active' : '', onClick: () => { protoState._layoutTab = 'talent'; onRedraw(); }}, `天赋 (${talentLayouts.length})`),
  );

  laySec.append(el('div', {className: 'hud-sec-head'},
    el('h3', {className: 'hud-sec-title'}, '示意图'),
    tabBar,
  ));

  const laySel = el('select', {
    onChange: () => {
      protoState.layoutUid = laySel.value || null;
      protoState.layoutTargets = {};
      protoState.layoutSkipTalent = false;
      onMutate(true);
      onRedraw();
    },
  },
    el('option', {value: ''}, '（不使用示意图）'),
    ...filteredLayouts.map(u => {
      const l = protoDb.layouts[u];
      const nm = prototypeText(protoDb, l.name).text ?? u;
      return el('option', {value: u, selected: protoState.layoutUid === u}, nm);
    }),
  );
  laySec.append(laySel);

  if (resolved?.parameters) {
    const layUid = protoState.layoutUid;
    const lay = protoDb.layouts[layUid];
    const layIcon = prototypeIcon(protoDb, layUid, manifest)?.url;
    const layName = prototypeText(protoDb, lay.name).text ?? layUid;
    const params = resolved.parameters;

    const typeZh = LAYOUT_TYPE_ZH[lay.type] ?? lay.type;
    const subZh = LAYOUT_SUBTYPE_ZH[lay.subType] ?? lay.subType;
    const metaBadges = [
      el('span', {className: 'badge badge-proto'}, subZh === '不限' ? typeZh : `${typeZh} · ${subZh}`),
    ];

    laySec.append(el('div', {className: 'proto-talent-preview'},
      layIcon ? el('img', {src: layIcon, alt: layName, className: 'proto-talent-icon'}) : null,
      el('div', {style: {minWidth: 0}},
        el('div', {className: 'row-inline', style: {gap: '5px', flexWrap: 'wrap'}}, el('b', {}, layName), ...metaBadges),
      ),
    ));

    const opsList = el('div', {className: 'proto-ops-list'});
    for (const [i, step] of resolved.steps.entries()) {
      const {op, param, key, choices, selected} = step;
      const replacing = op === 'replace';
      const nameOf = row => prototypeText(protoDb, row.attribute).text ?? row.attribute;
      const display = row => formatProtoAttrValue(protoDb, row.attribute, row.value);
      const heading = replacing ? (param.coreOnly ? '替换主属性' : '替换属性') : '相对数值替换';
      const detail = replacing ? nameOf(param) + ' ' + display(param) : '×' + Number((param.value * 100).toFixed(1)) + '%';
      const icon = replacing ? iconReplace : iconScale;
      const buttons = choices.map(({index, before, after}) => el('button', {
        type: 'button', className: 'proto-slot-choice' + (selected === index ? ' active' : ''),
        onClick: () => updateTargets({[key]: index}),
      },
        el('span', {className: 'muted'}, '槽 ' + (index + 1)),
        el('span', {}, nameOf(before) + ' ' + display(before)),
        el('span', {className: 'proto-diff-arrow'}, '→'),
        el('b', {}, (replacing ? nameOf(after) + ' ' : '') + display(after)),
      ));
      const skipped = selected === 'skip';
      buttons.push(el('button', {
        type: 'button', className: 'proto-slot-choice is-skip-btn' + (skipped ? ' active' : ''),
        onClick: () => updateTargets({[key]: 'skip'}),
      }, replacing ? '跳过（不替换此属性）' : '跳过（保留原数值）'));
      opsList.append(el('div', {className: 'proto-step-card' + (skipped ? ' is-skipped' : '')},
        el('div', {className: 'proto-step-head'},
          icon ? el('img', {src: icon, alt: '', className: 'schematic-op-icon'}) : null,
          badge('步骤 ' + (i + 1) + ' · ' + heading, 'proto'), el('b', {}, detail)),
        el('div', {className: 'proto-slot-choices'}, ...buttons),
      ));
    }

    // Step C: Added schematic attributes (always applied with schematic, no per-item skip in-game)
    for (const row of params.add) {
      const aName = prototypeText(protoDb, row.attribute).text ?? row.attribute;
      opsList.append(el('div', {className: 'proto-step-card is-schematic-add'},
        el('div', {className: 'proto-step-head'},
          iconAdd ? el('img', {src: iconAdd, alt: '', className: 'schematic-op-icon'}) : null,
          badge('示意图属性', 'proto'),
          el('b', {}, `${aName} +${formatProtoAttrValue(protoDb, row.attribute, row.value)}`),
        ),
      ));
    }

    // Step D: Talent replacement (skippable per native item_protolab)
    if (params.replaceTalent) {
      const rt = protoDb.replacementTalents[params.replaceTalent];
      const rtName = (rt ? prototypeText(protoDb, rt.name).text : null) ?? describeTalent(catalog, params.replaceTalent).name;
      const ordUid = protoState.ordinaryTalent;
      const ordName = ordUid
        ? ((protoDb.replacementTalents[ordUid] ? prototypeText(protoDb, protoDb.replacementTalents[ordUid].name).text : null) ?? catalog.combat.talents[ordUid]?.name ?? ordUid)
        : '原天赋';
      const skipped = Boolean(protoState.layoutSkipTalent);
      opsList.append(el('div', {className: 'proto-step-card' + (skipped ? ' is-skipped' : '')},
        el('div', {className: 'proto-step-head'},
          iconReplace ? el('img', {src: iconReplace, alt: '', className: 'schematic-op-icon'}) : null,
          badge('替换天赋', 'proto'),
          el('b', {}, rtName ?? params.replaceTalent),
        ),
        el('div', {className: 'proto-slot-choices'},
          el('button', {
            type: 'button',
            className: 'proto-slot-choice' + (!skipped ? ' active' : ''),
            onClick: () => { protoState.layoutSkipTalent = false; onMutate(true); onRedraw(); },
          },
            el('span', {}, ordName),
            el('span', {className: 'proto-diff-arrow'}, '→'),
            el('b', {}, rtName ?? params.replaceTalent),
          ),
          el('button', {
            type: 'button',
            className: 'proto-slot-choice is-skip-btn' + (skipped ? ' active' : ''),
            onClick: () => { protoState.layoutSkipTalent = true; onMutate(true); onRedraw(); },
          }, `跳过（保留 ${ordName}）`),
        ),
      ));
    }

    laySec.append(opsList);
  }
  parent.append(laySec);
}
