import {buildEquippedPrototype, equippedTalentUids, linkedWhiplash, weaponDestination, slotGearItem, slotWeaponModel} from './prototype-state.mjs';
import {grantOptions, slotNames, weaponSlots} from '../catalog.mjs';
import {
  defaultGear, defaultWeapon, equippedModel, fittingMods, gearModOptions,
  gearRollSlots, resolveFighter, weaponRollSlots,
} from '../loadout.mjs';
import {pickerArt} from '../../ui/calculators/picker-art.mjs';
import {fetchData} from './platform.mjs';
import {searchRows} from '../../ui/search/index.mjs';
import {WHIPLASH} from '../extra-mechanisms.mjs';
import {loadedMagazineCapacity,fighterParadox,formatExpectedShots} from '../paradox.mjs';
import {describeTalent, setTalentParents} from '../mechanisms.mjs';
import {
  ATTRIBUTE_GROUPS, BUILD_COLOR_PRESETS, CATEGORY_NAMES, EXTRA_OVERRIDE_DEFS, WEAPON_SLOT_NAMES,
  QUALITY_NAMES, STAT_LABELS, TALENT_INLINE_PARAMS, WEAPON_SOCKET_NAMES, assetUrl, attributeColor, badge, buildColorValue, editorChoice, editorRow, equipmentRollEditor, el, rollIconKey, socketField, talentSlot, findSpecWeaponTier3,
  fmt, fmtPct, formatEquipmentAttribute, gearIconUrl, gearQualityKey, isNamedItemTalent, isNonDpsTalent,
  isSpecWeaponDamageNode, renderTalentTooltip, specDisplayName, syncSpecWeaponNode, talentIconUrl,
  rangeControl, setRangeValue, uiIconUrl, weaponQualityKey,
} from './ui-helpers.mjs';
import {fullWatch} from './presets-loadout.mjs';
import {
  carrySlotPrototype, clearSlotPrototype, collectBuildPrototypeAugments, ensureSlotPrototype,
  getSlotPrototype, renderProtoRichText, renderPrototypeItemEditor, renderQualitySwitchBar,
  summarizeSlotPrototype, restoreOrdinaryQuality,
} from './prototype-panel.mjs';
import {equipmentQualityOptions, prototypeOptions, prototypeText} from '../prototypes.mjs';

const GEAR_GRID_ORDER = ['mask', 'backpack', 'chest', 'gloves', 'holster', 'kneepads'];
const inactiveWeapons = new WeakMap();
const openDetailsState = new Map();
const batchSelectionState = {sec: '暴击机率', mod: null, aug: null};

// Specialization-exclusive weapon attachments (native attachment UID -> owning specialization UID).
const SPEC_EXCLUSIVE_MODS = {
  '346395BC5CE2B63F00046C5104B52C5B': '346395BC5CC2B99600036014FF5641E9', // 枪手: 大型弹袋 (+50 子弹)
  '86C48E2D5D0D159700068014ACC7FFC8': '346395BC5CC2B99600036014FF5641E9', // 枪手: 大型弹袋 (+50 子弹)
  '346395BC5D4C0E18000536782439EDEF': '346395BC5D0A379900038CEFACEF046A', // 技师: 连锁激光瞄准器
  '346395BC5DB1A8480003A31180E53CC0': '544DB9085D8B8C81000459B0CDBF54B1', // 烈焰之墙: 战术短握把 (+15% 暴伤)
  '4CDCE5B25B7D7E3C0001EC03D6ECAB73': '5D4179F15AB8BE5E000525BA4972A14E', // 爆破专家: 小型激光瞄准器 (+7% 暴率)
  '4CDCE5B25B7D68560001E83EE014AF17': '5D4179F15ABB46D3000066CD81115529', // 生存专家: 步兵 5.56 弹匣
  '4CDCE5B25B7D7DC40001EBEFCA6C78C5': '5D4179F15AFD2E67005F48A5D47C660F', // 精准射手: 数码瞄准镜
};

function isModAllowedForSpec(modUid, specUid) {
  const requiredSpec = SPEC_EXCLUSIVE_MODS[modUid];
  return !requiredSpec || requiredSpec === specUid;
}

function persistentDetails(key, defaultOpen, summaryNode, ...children) {
  const isOpen = openDetailsState.has(key) ? openDetailsState.get(key) : defaultOpen;
  const det = el('details', {className: 'hud-details', open: isOpen}, summaryNode, ...children);
  det.addEventListener('toggle', () => { openDetailsState.set(key, det.open); });
  return det;
}

function optionalWeaponButton(ctx, slot) {
  const {build, catalog, weaponStatus, onMutate} = ctx;
  const entry = build.weapons[slot];
  const active = build.active ?? 'primary';
  const fallback = weaponSlots.find(other => other !== slot && build.weapons[other] &&
    weaponStatus.get(slotWeaponModel(catalog, build, other)?.uid)?.reasons.length === 0);
  return el('button', {type: 'button', className: 'hud-btn hud-btn-sm', 'aria-pressed': String(!!entry),
    disabled: !!entry && slot === active && !fallback,
    onClick: () => {
      if (!inactiveWeapons.has(build)) inactiveWeapons.set(build, {});
      const paused = inactiveWeapons.get(build);
      if (entry) {
        paused[slot] = {entry, edit: build._prototype?.weapons?.[slot], whiplash: build.extraMechanisms?.whiplash};
        clearSlotPrototype(build, 'weapons', slot);
        delete build.weapons[slot];
        if (entry.uid === WHIPLASH && build.extraMechanisms) delete build.extraMechanisms.whiplash;
        if (slot === active) build.active = fallback;
      } else {
        const prior = paused[slot];
        const model = prior && equippedModel(catalog, prior.entry, !!prior.edit?.enabled);
        if (!model || !weaponDestination(catalog, build, slot, model)) {
          openWeaponDrawer(ctx, slot, false, 'picker');
          return;
        }
        build.weapons[slot] = prior.entry;
        if (prior.edit) {
          build._prototype ??= {weapons: {}, gear: {}};
          build._prototype.weapons ??= {};
          build._prototype.weapons[slot] = prior.edit;
        }
        if (model.uid === WHIPLASH) build.extraMechanisms = {...build.extraMechanisms, whiplash: prior.whiplash ?? false};
        delete paused[slot];
      }
      onMutate(true);
    }}, (entry ? '停用' : '启用') + (weaponSlots.indexOf(slot) + 1) + '号位');
}
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function smartSwapGear(catalog, oldPiece, newUid) {
  const next = defaultGear(catalog, newUid);
  if (!oldPiece) return next;
  const db = catalog.combat;
  const item = db.items[newUid];
  const slotChoices = gearRollSlots(catalog, item);
  const usedIds = new Set();

  const original = catalog.combat.items[oldPiece.uid];
  const oldDefaultCore = original?.rule?.core.count === 1 ? gearRollSlots(catalog, original)[0][0] : null;
  const assigned = slotChoices.map((options,i) => {
    // Picking another model keeps its native drop core unless the player had recalibrated the previous one.
    const freshCore = i === 0 && item.rule?.core.selection === 'fixed' && item.rule.core.count === 1 &&
      (!oldDefaultCore || oldPiece.rolls?.[0]?.rule === oldDefaultCore);
    if (options.length === 1 || freshCore) {
      const rule = options[0];
      const r = db.rollRules[rule];
      usedIds.add(r.id);
      return {rule, value: r.granted ?? r.maximum};
    }
    return null;
  });

  const oldRolls = oldPiece.rolls ?? [];
  for (let i = 0; i < slotChoices.length; i++) {
    if (assigned[i]) continue;
    const options = slotChoices[i];
    const match = oldRolls.find(or => options.includes(or.rule) && !usedIds.has(db.rollRules[or.rule]?.id));
    if (match) {
      const r = db.rollRules[match.rule];
      usedIds.add(r.id);
      const val = r.constant || r.granted != null
        ? (r.granted ?? r.maximum)
        : clamp(match.value, r.minimum ?? 0, Math.max(r.maximum, r.granted ?? 0));
      assigned[i] = {rule: match.rule, value: val};
    } else {
      const fallback = options.find(k => !usedIds.has(db.rollRules[k]?.id)) ?? options[0];
      const r = db.rollRules[fallback];
      usedIds.add(r.id);
      assigned[i] = {rule: fallback, value: r.granted ?? r.maximum};
    }
  }
  next.rolls = assigned;
  if (item.mods > 0 && oldPiece.mods?.length) next.mods = structuredClone(oldPiece.mods.slice(0, item.mods));
  const grants = grantOptions(catalog, newUid, item.quality);
  if (oldPiece.talent && !grants.fixed.length && grants.choice.includes(oldPiece.talent)) next.talent = oldPiece.talent;
  return next;
}

function smartSwapWeapon(catalog, oldWeapon, newWeaponDef, specUid = null) {
  const next = defaultWeapon(catalog, newWeaponDef);
  next.expertise = oldWeapon ? (oldWeapon.expertise ?? 30) : 30;
  if (!oldWeapon) return next;
  const rollSlots = weaponRollSlots(catalog, newWeaponDef);
  if (rollSlots.length >= 3 && oldWeapon.rolls?.[2]) {
    const used = new Set(next.rolls.slice(0, 2).map(r => r?.id).filter(Boolean));
    const oldThird = oldWeapon.rolls[2];
    const match = rollSlots[2].find(o => o.id === oldThird.id && !used.has(o.id));
    if (match) {
      next.rolls[2] = {
        id: match.id,
        value: match.constant || match.granted != null ? (match.granted ?? match.maximum) : clamp(oldThird.value, match.minimum ?? 0, match.maximum),
      };
    }
  }
  const grants = grantOptions(catalog, newWeaponDef.uid, newWeaponDef.quality);
  if (oldWeapon.talent && !grants.fixed.length && grants.choice.includes(oldWeapon.talent)) next.talent = oldWeapon.talent;

  // Carry over compatible weapon attachments (exact UID first, otherwise matching attribute effect)
  const oldMods = oldWeapon.mods ?? {};
  const newSockets = catalog.combat.weapons[newWeaponDef.uid]?.sockets ?? [];
  const nextMods = {};
  for (const s of newSockets) {
    if (s.fixed) continue;
    const oldUid = oldMods[s.slot];
    if (!oldUid) continue;
    const fit = fittingMods(catalog, s).filter(m =>
      !m.bonuses.some(b => /Elites|NegativeRPM/.test(b.native)) && isModAllowedForSpec(m.uid, specUid));
    const exact = fit.find(m => m.uid === oldUid);
    if (exact) {
      nextMods[s.slot] = exact.uid;
      continue;
    }
    const oldMod = catalog.combat.attachments[oldUid];
    if (oldMod) {
      const key = weaponModEffectKey(oldMod);
      const sameEffect = fit.find(m => weaponModEffectKey(m) === key);
      if (sameEffect) nextMods[s.slot] = sameEffect.uid;
    }
  }
  if (Object.keys(nextMods).length) next.mods = nextMods;
  return next;
}

/** Resolve fighter safely by auto-disabling non-DPS & unadapted fixed talents on a cloned build. */
export function resolveBuildSafe(catalog, build, slot = build.active ?? 'primary', prepareBuildFn = null) {
  const prepared = prepareBuildFn ? prepareBuildFn(build) : build;
  return resolveFighter(catalog, prepared, slot);
}

export function renderLoadoutPanel(container, ctx) {
  const {catalog, manifest, build, prepareBuild, onMutate, openDrawer} = ctx;
  const frag = document.createDocumentFragment();

  let fighter = null;
  let resolveErr = null;
  try {
    fighter = resolveBuildSafe(catalog, build, build.active ?? 'primary', prepareBuild);
  } catch (e) {
    resolveErr = e.message;
  }

  // 1. Build Identity Bar
  const gearCards = GEAR_GRID_ORDER.map(slot => gearCardData(ctx, slot));
  const nameInput = el('input', {
    type: 'text', className: 'build-name-input', value: build.id, 'aria-label': '配装方案名称',
    onChange: () => {
      const next = nameInput.value.trim();
      if (next && next !== build.id) ctx.onRename(next);
      else nameInput.value = build.id;
    },
  });

  const curColor = buildColorValue(build);
  const colorPopover = el('div', {className: 'build-color-popover td2-frame', role: 'menu', hidden: true},
    el('span', {className: 'td2-frame-corners', 'aria-hidden': 'true'},
      ...['nw', 'ne', 'sw', 'se'].map(dir => el('span', {className: 'td2-corner-node td2-corner-' + dir}))),
    ...BUILD_COLOR_PRESETS.map(preset => el('button', {
      type: 'button',
      className: 'build-color-swatch' + (build._color === preset.key ? ' active' : ''),
      role: 'menuitemradio',
      'aria-checked': String(build._color === preset.key),
      'aria-label': `主题色：${preset.label}`,
      onClick: () => {
        colorPopover.hidden = true;
        colorBtn.setAttribute('aria-expanded', 'false');
        ctx.onColorChange?.(preset.key);
        colorBtn.style.setProperty('--swatch-color', preset.value);
        colorPopover.querySelectorAll('.build-color-swatch').forEach((btn, i) => {
          const active = BUILD_COLOR_PRESETS[i].key === preset.key;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-checked', String(active));
        });
      },
    },
      el('span', {className: 'build-color-circle', style: {'--swatch-color': preset.value}}),
      el('span', {className: 'build-color-name'}, preset.label),
    )),
  );
  const colorBtn = el('button', {
    type: 'button',
    className: 'build-color-trigger',
    title: '配装主题色',
    'aria-label': '选择配装主题色',
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    style: {'--swatch-color': curColor},
    onClick: ev => {
      ev.stopPropagation();
      const opening = colorPopover.hidden;
      colorPopover.hidden = !opening;
      colorBtn.setAttribute('aria-expanded', String(opening));
      if (opening) {
        const closeOnOutside = e => {
          if (!colorWrap.contains(e.target)) {
            colorPopover.hidden = true;
            colorBtn.setAttribute('aria-expanded', 'false');
            document.removeEventListener('pointerdown', closeOnOutside, true);
          }
        };
        document.addEventListener('pointerdown', closeOnOutside, {capture: true, signal: ctx.signal});
      }
    },
  });
  const colorWrap = el('div', {className: 'build-color-picker'}, colorBtn, colorPopover);

  const equipmentSec = el('section', {className: 'hud-section'},
    el('div', {className: 'hud-sec-head'},
      el('h2', {className: 'hud-sec-title'}, '装备配置'),
    ),
    el('div', {className: 'build-identity-bar'}, nameInput, colorWrap),
  );

  if (resolveErr) {
    equipmentSec.append(el('div', {className: 'error-box', style: {marginTop: '8px'}}, '配装校验未通过：' + resolveErr));
  }

  const activeWeaponSlot = build.active ?? 'primary';
  const firingWeapon = el('select', {'aria-label': '计算武器', onChange: () => {
    build.active = firingWeapon.value;
    onMutate(true);
  }}, ...weaponSlots.map(slot => {
    const model = build.weapons[slot] && slotWeaponModel(catalog, build, slot);
    const enabled = model && ctx.weaponStatus.get(model.uid)?.reasons.length === 0;
    return el('option', {value: slot, selected: slot === activeWeaponSlot, disabled: !enabled},
      WEAPON_SLOT_NAMES[slot] + (model ? ' · ' + model.name : ''));
  }));
  equipmentSec.append(el('div', {className: 'weapon-controls-bar'},
    el('div', {className: 'weapon-slots row-inline', role: 'group', 'aria-label': '可选武器槽'},
      ...weaponSlots.slice(1).map(slot => optionalWeaponButton(ctx, slot))),
    el('label', {className: 'weapon-calculation'}, '计算武器', firingWeapon)));
  const equipGrid = el('div', {className: 'equipment-grid', style: {marginTop: '8px'}});
  for (const slot of weaponSlots.filter(slot => slot === 'primary' || build.weapons[slot])) {
    equipGrid.append(renderWeaponCard(ctx, slot, slot === activeWeaponSlot));
  }
  for (const data of gearCards) equipGrid.append(renderGearCard(ctx, data));
  equipmentSec.append(equipGrid);

  // 4. Specialization & SHD Watch Bar
  const watchEntries = Object.entries(build.watch ?? {}).filter(([, v]) => v > 0);
  const watchSummary = watchEntries.length === 0
    ? '未投入点数'
    : Object.keys(fullWatch(catalog)).every(uid => build.watch[uid] === 50)
      ? 'SHD 1000+'
      : `已配置 ${watchEntries.length} 项手表属性`;
  const specLabel = build.specialization
    ? `${specDisplayName(catalog, build.specialization.uid)} · ${build.specialization.talents?.length ?? 0} 节点`
    : '未选择专长';

  equipmentSec.append(el('div', {className: 'spec-watch-bar'},
    el('button', {
      type: 'button', className: 'mini-card',
      onClick: () => openDrawer('专长配置', '选择专长与激活节点', body => renderSpecializationDrawer(body, ctx)),
    },
      el('div', {}, el('span', {className: 'mini-card-label'}, '专长'), el('span', {className: 'mini-card-val'}, specLabel)),
    ),
    el('button', {
      type: 'button', className: 'mini-card',
      onClick: () => openDrawer('国土战略局手表', '配置被动攻击与操控点数', body => renderWatchDrawer(body, ctx)),
    },
      el('div', {}, el('span', {className: 'mini-card-label'}, '国土战略局手表'), el('span', {className: 'mini-card-val'}, watchSummary)),
    ),
  ));
  renderQuickBatchTools(equipmentSec, ctx);
  frag.append(equipmentSec);

  // 5. Active Set Bonuses & Talents
  if (fighter) renderBonusesAndTalentsSection(frag, ctx, fighter);

  // 5b. Extensible Extra Combat Mechanisms (e.g. Whiplash swap-reload)
  renderLinkedTalents(frag, ctx, fighter);

  container.replaceChildren(frag);
  renderStatSummarySection(ctx.statsPanel, ctx, fighter);
}

function inventoryLines(className, points) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', points);
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  return svg;
}

// itemdetail_stats: Layout Bracket and Icon uses two normalized four-point paths.
function schematicBracket() {
  return inventoryLines('schematic-bracket', 'M2.5 95 H0 V0 H2.5 M97.5 0 H100 V95 H97.5');
}

function renderCardAttrRow(manifest, {iconKey, label, value = '', named, schematicMark, rowCls = ''}) {
  const mark = schematicMark && uiIconUrl(manifest, 'schematic:' + schematicMark);
  const src = iconKey && uiIconUrl(manifest, iconKey);
  return el('div', {className: 'card-attr-row ' + rowCls + (named ? ' is-named' : '') + (mark ? ' is-schematic-row' : ''), title: label},
    mark ? schematicBracket() : null,
    mark ? el('img', {className: 'card-schematic-mark', src: mark, alt: ''}) : null,
    src ? el('img', {src, alt: '', className: 'card-attr-icon'}) : null,
    el('span', {className: 'card-attr-name td2-name-window'}, el('span', {className: 'td2-name-motion'}, label)),
    value !== '' ? el('span', {className: 'card-attr-val num'}, value) : null);
}

function formatRoll(protoDb, uid, value, unit) {
  const pct = unit === '%' || unit === 'percent';
  if (protoDb?.attributes[uid]) return formatEquipmentAttribute(protoDb, uid, pct ? value / 100 : value);
  return String(Number(value.toFixed(2))) + (pct ? '%' : unit === 'number' ? '' : unit ?? '');
}

function modBonusParts(bonuses) {
  return (bonuses ?? []).filter(b => b.value !== 0).map(b => {
    const unit = b.unit ?? (b.native === 'WeaponClipSizeFlatBonus' ? '' : '%');
    const value = b.unit == null && unit === '%' ? b.value * 100 : b.value;
    return {label: b.name, value: Number(value.toFixed(2)) + unit};
  });
}

function weaponModEffectKey(mod) {
  const parts = (mod?.bonuses ?? [])
    .filter(b => b.value !== 0)
    .map(b => `${b.native}:${Number(b.value.toFixed(6))}`)
    .sort();
  return parts.length ? parts.join('|') : `name:${mod?.name ?? mod?.uid ?? ''}`;
}

function weaponModLabel(mod) {
  const effects = modBonusParts(mod?.bonuses).map(b => b.label + ' ' + b.value).join(' / ');
  return effects || mod?.name || '';
}

function dedupeWeaponMods(mods, currentUid = null) {
  const byKey = new Map();
  for (const m of mods) {
    const key = weaponModEffectKey(m);
    if (!byKey.has(key) || m.uid === currentUid) {
      byKey.set(key, m);
    }
  }
  return [...byKey.values()];
}

// Native GearModOffensive, GearModDefensive and GearModUtility containers in mod_attributelist_code1_data24.
const modPoolColors = {
  B00501356AD0DA6C000F735B5D197793: 'red',
  B00501356AD0DA6C000F735CA4D25AC0: 'blue',
  B00501356AD0DA6C000F735D35644744: 'yellow',
};

function cardFooterTag(kind, icon, text, mark) {
  return el('div', {className: 'card-footer-tag ' + kind + (mark ? ' is-schematic-row' : '')},
    mark ? schematicBracket() : null, mark ? el('img', {src: mark, alt: '', className: 'card-schematic-mark'}) : null,
    icon ? el('img', {src: icon, alt: '', className: 'card-footer-icon'}) : null, el('span', {}, text));
}

function augmentFooter(proto) {
  return proto?.augName ? cardFooterTag('is-proto', proto.augIcon, proto.augName + ' Lv.' + proto.augmentLevel) : null;
}

function talentFooter(catalog, manifest, proto, talentUids, owner, quality) {
  const tags = [];
  for (const uid of proto ? [proto.ordTalentUid] : talentUids) {
    if (!uid) continue;
    const name = proto?.ordTalentName ?? catalog.combat.talents[uid]?.name;
    if (!name) continue;
    const mark = proto?.talentReplacedBySchematic ? uiIconUrl(manifest, 'schematic:replace') : null;
    const named = isNamedItemTalent(catalog, uid, owner, quality);
    tags.push(cardFooterTag(named ? 'is-talent is-perfect-name' : 'is-talent', talentIconUrl(manifest, uid, name, proto?.ordTalentIcon), name, mark));
  }
  return tags.length ? el('div', {className: 'card-footer-stack'}, ...tags) : null;
}

function inventorySlot(classes, quality, props, ...content) {
  const qualityClasses = quality ? 'td2-equipment-heading-card td2-quality-' + (quality === 'named' ? 'high_end' : quality) + ' q-' + quality : 'is-empty';
  return el('button', {type: 'button', ...props, className: 'slot-card td2-frame ' + classes + ' ' + qualityClasses},
    el('span', {className: 'td2-frame-corners', 'aria-hidden': 'true'},
      ...['nw', 'ne', 'sw', 'se'].map(dir => el('span', {className: 'td2-corner-node td2-corner-' + dir}))),
    quality ? el('span', {className: 'td2-equipment-heading-accent', 'aria-hidden': 'true'}) : null,
    quality === 'prototype' ? prototypeTileLayers() : null, ...content);
}

// Native prototype_tile_bg layers: the static circuit texture plus two sweeps that only run while the augment can level up.
function prototypeTileLayers() {
  const layers = el('span', {className: 'proto-tile-layers', 'aria-hidden': 'true'},
    ...['proto-tile-pattern', 'proto-tile-sweep', 'proto-tile-sweep is-second'].map(className => el('span', {className})));
  // SeededRandomFloat01 x 2 s: both sweeps share one random phase per card.
  layers.style.setProperty('--proto-phase', (-Math.random() * 2).toFixed(2) + 's');
  return layers;
}

function itemHeading(name, label, icon, iconLabel, named = false) {
  return el('div', {className: 'wiki-card-head'},
    el('div', {className: 'wiki-card-title td2-name-window' + (named ? ' is-named-title' : ''), title: name},
      el('span', {className: 'td2-name-motion'}, name)),
    el('div', {className: 'wiki-card-sub'},
      el('span', {className: 'wiki-q-text'}, label),
      icon ? el('img', {className: 'wiki-slot-icon', src: icon, alt: '', title: iconLabel}) : null));
}

function inventoryArt(manifest, source, emblem = null, className = '') {
  const fit = manifest.artFit?.[source];
  const loading = className === 'picker-item-art' ? 'lazy' : 'eager';
  const img = source ? el('img', {loading, src: assetUrl(source), alt: '', className: 'inventory-item-image'}) : null;
  const window = fit ? el('div', {className: 'td2-weapon-art-window', style: {
    '--weapon-art-ratio': fit.w / fit.h, '--weapon-art-width': fit.w * 1.5 + 'px'}},
    el('div', {className: 'td2-weapon-art-image', style: {width: 100 * fit.width / fit.w + '%',
      left: -100 * fit.x / fit.w + '%', top: -100 * fit.y / fit.h + '%'}}, img)) : img;
  return el('div', {className: 'inventory-art ' + className},
    emblem ? el('img', {loading, src: emblem, alt: '', className: 'inventory-emblem'}) : null, window);
}

let pickerIndex, pickerRequest;
function pickerSearch(list, redraw) {
  let waiting = false;
  return (groups, query) => {
    if (!query.trim()) return groups;
    if (pickerIndex) return [{label: '搜索结果', rows: searchRows(pickerIndex, groups.flatMap(g => g.rows), query)}];
    list.replaceChildren(el('div', {role:'status', className:'row-inline'}, el('td2-loading', {variant:'compact'}), '正在加载'));
    if (!waiting) {
      waiting = true;
      pickerRequest ??= fetchData('picker-search.json').then(response => {
        if (!response.ok) throw Error('无法加载搜索索引');
        return response.json();
      }).then(index => { pickerIndex = index; }).finally(() => { pickerRequest = null; });
      pickerRequest.then(() => {
        waiting = false;
        if (list.isConnected) redraw();
      }, () => {
        waiting = false;
        if (list.querySelector('[role=status]')) list.replaceChildren(el('div', {role:'status'}, '搜索索引加载失败 ',
          el('button', {type:'button', className:'hud-btn hud-btn-sm', onClick:redraw}, '重试')));
      });
    }
    return [];
  };
}

function openWeaponDrawer(ctx, slot, main) {
  const role = WEAPON_SLOT_NAMES[slot];
  ctx.openDrawer(role, '选择与配置' + role, (body, heading, actions) => renderWeaponDrawer(body, ctx, slot, main, heading, actions));
}

function renderWeaponCard(ctx, slot, main) {
  const {catalog, protoDb, manifest, build} = ctx;
  const role = WEAPON_SLOT_NAMES[slot];
  const open = () => openWeaponDrawer(ctx, slot, main);
  const entry = build.weapons?.[slot];
  const w = slotWeaponModel(catalog, build, slot);
  const protoState = w ? getSlotPrototype(build, 'weapons', slot) : null;
  const protoSum = (protoState?.enabled && protoState.uid === entry?.uid) ? summarizeSlotPrototype(catalog, protoDb, manifest, protoState) : null;
  const qKey = protoSum ? 'prototype' : (w ? weaponQualityKey(w) : '');
  const qLabel = qKey === 'named' ? '顶级' : QUALITY_NAMES[qKey];

  if (!w) {
    return inventorySlot('is-weapon-card', null, {'aria-label': '选择' + role, 'data-slot': slot,
      title: '选择' + role, onClick: open},
      inventoryLines('vacant-slot-lines', 'M0 0 L100 100 M0 100 L100 0'));
  }

  const art = manifest.weapons[entry.uid] ?? manifest.weapons[w.uid];
  const grants = grantOptions(catalog, w.uid, w.quality);
  const talentUids = grants.fixed.length ? grants.fixed : (entry.talent ? [entry.talent] : []);
  const card = inventorySlot('is-weapon-card' + (main ? ' is-active-weapon' : '') + (protoSum?.canIncreaseLevel ? ' is-proto-upgradable' : ''), qKey,
    {'data-slot': slot, 'aria-label': role + ' · ' + w.name, onClick: open});

  // Middle column: Weapon Core (core:weapon) -> Weapon Minor (weapon:minor) -> Schematic Add
  const attrRows = [];
  if (protoSum) {
    for (const c of protoSum.chips) {
      attrRows.push(renderCardAttrRow(manifest, {
        iconKey: rollIconKey(true, c.isCore),
        label: c.name,
        value: c.valueStr,
        named: c.isNamed,
        schematicMark: c.schematicMark,
      }));
    }
  } else {
    const rollSlots = weaponRollSlots(catalog, w);
    (entry.rolls ?? []).forEach((r, ri) => {
      const opt = rollSlots[ri]?.find(o => o.id === r?.id);
      if (!opt) return;
      const valStr = formatRoll(protoDb, opt.id, r.value, opt.unit);
      attrRows.push(renderCardAttrRow(manifest, {
        iconKey: rollIconKey(true, catalog.combat.weapons[w.uid].rolls[ri].core),
        label: opt.name,
        value: valStr,
        named: catalog.combat.weapons[w.uid].rolls[ri].named,
      }));
    });
  }

  // Right column: 4 Weapon Attachments with official attachment icons (Optics / Muzzle / Underbarrel / Magazine)
  const modRows = [];
  const socketOrder = ['OpticsSocket', 'MuzzleSocket', 'UnderbarrelSocket', 'MagazineSocket'];
  const sockets = catalog.combat.weapons[w.uid]?.sockets ?? [];
  for (const sk of socketOrder) {
    const s = sockets.find(x => x.slot === sk);
    if (!s) continue;
    const chosen = s.fixed ? s.mods : fittingMods(catalog, s).filter(mod => mod.uid === entry.mods?.[sk]);
    const parts = chosen.flatMap(mod => {
      const bonuses = modBonusParts(mod.bonuses);
      return bonuses.length ? bonuses : [{label: mod.name}];
    });
    if (!parts.length) parts.push({label: '无配件'});
    modRows.push(el('div', {className: 'weapon-socket'},
      ...parts.map((part, index) => renderCardAttrRow(manifest, {...part,
        iconKey: index === 0 ? 'wmod:' + sk : null, rowCls: chosen.length ? 'is-wmod' : 'is-empty-mod'}))));
  }

  card.append(el('img', {className: 'weapon-slot-number', src: uiIconUrl(manifest, 'equipped:' + slot), alt: ''}),
    el('div', {className: 'inventory-card weapon-card'},
    el('div', {className: 'card-identity'},
      itemHeading(w.name, qLabel, uiIconUrl(manifest, 'ammo:' + w.category), CATEGORY_NAMES[w.category], w.kind === 'named'),
      inventoryArt(manifest, art, null, 'weapon-art'), augmentFooter(protoSum)),
    el('div', {className: 'card-item-details'},
      el('div', {className: 'card-attr-list'}, ...attrRows),
      talentFooter(catalog, manifest, protoSum, talentUids, w.uid, w.quality)),
    el('div', {className: 'card-attr-list weapon-mods'}, ...modRows)));
  return card;
}

function gearCardData(ctx, slot) {
  const {catalog, protoDb, manifest, build} = ctx;
  const item = slotGearItem(catalog, build, slot), piece = build.gear?.[slot];
  const db = catalog.combat, rows = [];
  if (!item) return {slot, rows};
  const edit = getSlotPrototype(build, 'gear', slot);
  const proto = edit?.enabled && edit.uid === piece.uid ? summarizeSlotPrototype(catalog, protoDb, manifest, edit) : null;
  const addedRows = [];
  if (proto) {
    for (const chip of proto.chips) {
      const target = chip.schematicMark === 'add' ? addedRows : rows;
      target.push({kind: chip.isCore ? 'core' : 'minor', color: chip.colorKey, label: chip.name, value: chip.valueStr,
        named: chip.isNamed, schematicMark: chip.schematicMark});
    }
  } else {
    for (const roll of piece.rolls ?? []) {
      const rule = db.rollRules[roll.rule];
      if (!rule) continue;
      rows.push({kind: rule.core ? 'core' : 'minor', color: rule.core || attributeColor(protoDb, rule.uid),
        label: rule.name, value: formatRoll(protoDb, rule.uid, roll.value, rule.unit),
        named: item.rule?.id?.startsWith('named:') && item.rule.minor.fixed.includes(roll.rule)});
    }
    rows.sort((a, b) => Number(b.kind === 'core') - Number(a.kind === 'core'));
  }
  for (const mod of piece.mods ?? []) {
    if (!mod) continue;
    const pool = db.gearModPools.find(key => db.rollOptions[key + '/Orange'].some(opt => opt.id === mod.id));
    const opt = pool && db.rollOptions[pool + '/Orange'].find(opt => opt.id === mod.id);
    if (opt) rows.push({kind: 'mod', color: modPoolColors[pool], label: opt.name, value: formatRoll(protoDb, opt.id, mod.value, opt.unit)});
  }
  return {slot, rows: rows.concat(addedRows), item, piece, proto};
}

export function countBuildAttributes(catalog, protoDb, manifest, build) {
  const rows = GEAR_GRID_ORDER.flatMap(slot => gearCardData({catalog, protoDb, manifest, build}, slot).rows);
  const count = (kind, color) => rows.filter(r => r.kind === kind && r.color === color).length;
  return {
    core: {red: count('core', 'red'), blue: count('core', 'blue'), yellow: count('core', 'yellow')},
    minor: {red: count('minor', 'red'), blue: count('minor', 'blue'), yellow: count('minor', 'yellow')},
  };
}

function armorDisplayName(ctx, item, uid) {
  if (!item) return '';
  const fallback = item.rule?.id?.startsWith('named:') || item.quality === 'Exotic' ? item.name
    : item.unbranded ?? ctx.catalog.combat.sets[item.wikiId]?.name ?? item.name;
  return ctx.armorByUid.get(uid)?.name ?? fallback;
}

function renderGearCard(ctx, {slot, rows, item, piece, proto}) {
  const {catalog, manifest, openDrawer} = ctx;
  const slotIcon = uiIconUrl(manifest, 'slot:' + slot);
  const name = armorDisplayName(ctx, item, piece?.uid);
  const open = () => openDrawer(slotNames[slot], name || `选择${slotNames[slot]}装备`, (body, heading, actions) => renderGearDrawer(body, ctx, slot, heading, actions));
  if (!item) return inventorySlot('is-gear-card', null, {onClick: open, 'data-slot': slot, 'aria-label': '选择' + slotNames[slot]},
    inventoryLines('vacant-slot-lines', 'M0 0 L100 100 M0 100 L100 0'));
  const qKey = proto ? 'prototype' : gearQualityKey(item, catalog.combat.sets[item.wikiId]);
  const talents = equippedTalentUids(catalog, piece, item.quality);
  return inventorySlot('is-gear-card' + (proto?.canIncreaseLevel ? ' is-proto-upgradable' : ''), qKey, {onClick: open, 'data-slot': slot, 'aria-label': `${slotNames[slot]} · ${name}`},
    el('div', {className: 'inventory-card gear-card-2col'},
      el('div', {className: 'card-identity'},
        itemHeading(name, qKey === 'named' ? '顶级' : QUALITY_NAMES[qKey], slotIcon, slotNames[slot], Boolean(item.rule?.id?.startsWith('named:'))),
        inventoryArt(manifest, manifest.gear[piece.uid], gearIconUrl(manifest, item), 'gear-art'), augmentFooter(proto)),
      el('div', {className: 'card-item-details'},
        el('div', {className: 'card-attr-list'}, ...rows.map(row => renderCardAttrRow(manifest, {...row,
          iconKey: row.kind === 'mod' ? 'mod:' + row.color : rollIconKey(false, row.kind === 'core', row.color)}))),
        talentFooter(catalog, manifest, proto, talents, piece.uid, item.quality))));
}

/** Classify a granted talent UID into (groupOrder: 0 武器 / 1 奇特 / 2 绿装 / 3 金装), quality CSS class, and Named-Perfect flag. */
function classifyTalentOrigin(catalog, build, uid) {
  const db = catalog.combat;
  const activeSlot = build.active ?? 'primary';
  const wEntry = build.weapons?.[activeSlot];
  const w = slotWeaponModel(catalog, build, activeSlot);

  // 1. Check active weapon (ordinary, prototype, named, or exotic weapon)
  if (w) {
    const wProto = build._prototype?.weapons?.[activeSlot];
    const isFromWeapon = equippedTalentUids(catalog, wEntry, w.quality, buildEquippedPrototype(wProto)).includes(uid);
    if (isFromWeapon) {
      const qCls = w.kind === 'exotic' || w.kind === 'signature' ? 'is-q-exotic' : 'is-q-highend';
      return {
        group: 0,
        qCls,
        isNamedPerfect: isNamedItemTalent(catalog, uid, w.uid, w.quality),
      };
    }
  }

  // 2. Check equipped gear pieces (Exotic -> Group 1, GearSet -> Group 2, High-End/Named -> Group 3)
  for (const [slot, piece] of Object.entries(build.gear ?? {})) {
    if (!piece) continue;
    const item = slotGearItem(catalog, build, slot);
    if (!item) continue;
    const gProto = build._prototype?.gear?.[slot];
    if (equippedTalentUids(catalog, piece, item.quality, buildEquippedPrototype(gProto)).includes(uid)) {
      if (item.quality === 'Exotic') {
        return {group: 1, qCls: 'is-q-exotic', isNamedPerfect: false};
      }
      const set = db.sets[item.wikiId];
      if (item.quality === 'GearSet' || set?.quality === 'GearSet') {
        return {group: 2, qCls: 'is-q-set', isNamedPerfect: false};
      }
      return {
        group: 3,
        qCls: 'is-q-highend',
        isNamedPerfect: isNamedItemTalent(catalog, uid, piece.uid, item.quality),
      };
    }
  }

  // 3. Check GearSet / Brand set-bonus talents (e.g. Striker 4pc, Negotiator 4pc, Heartbreaker 4pc)
  for (const set of Object.values(db.sets ?? {})) {
    for (const eff of set.effects ?? []) {
      if (eff.value == null && eff.id.split('_').at(-1).toUpperCase() === uid) {
        if (set.quality === 'GearSet') {
          return {group: 2, qCls: 'is-q-set', isNamedPerfect: false};
        }
        return {group: 3, qCls: 'is-q-highend', isNamedPerfect: isNamedItemTalent(catalog, uid)};
      }
    }
  }

  return {group: 3, qCls: 'is-q-highend', isNamedPerfect: isNamedItemTalent(catalog, uid)};
}

const binaryModes = [['off', '禁用'], ['auto', '启用']];

function talentModeSwitch(name, mode, options, change, lockedOff = false) {
  return el('div', {className: 'segmented segmented-sm talent-mode-seg', role: 'group',
    'aria-label': name + (options === binaryModes ? '开关' : '状态')},
    ...options.map(([value, label]) => el('button', {type: 'button',
      className: value === mode ? 'active' + (value === 'auto' ? '' : ' is-' + value) : '',
      'aria-pressed': String(mode === value), disabled: value === 'off' && lockedOff,
      title: value === 'off' && lockedOff ? '此武器的扳机或供弹方式需要该天赋' : null,
      onClick: () => { if (value !== mode) change(value); }}, label)));
}

function talentCard({name, quality, icon, perfect, note, controls, off}) {
  return el('div', {className: 'talent-row ' + quality, 'data-talent-mode': off ? 'off' : 'on'},
    el('div', {className: 'talent-row-top'},
      el('span', {className: 'row-inline talent-row-heading'},
        icon ? el('img', {src: icon, alt: '', className: 'talent-row-icon'}) : null,
        el('span', {className: 'talent-row-name' + (perfect ? ' is-perfect-name' : '')}, name)),
      el('div', {className: 'talent-row-controls'}, ...controls)),
    note ? el('div', {className: 'talent-row-note'}, note) : null);
}

function augmentCard(aug, change, scopeTag) {
  const off = aug.states.every(state => state.augmentEnabled === false);
  return talentCard({name: aug.name, quality: 'is-q-proto', icon: aug.iconUrl, off,
    note: scopeTag ? el('span', {}, renderProtoRichText(aug.desc, aug.parameters), ' ', scopeTag)
      : renderProtoRichText(aug.desc, aug.parameters),
    controls: [talentModeSwitch(aug.name, off ? 'off' : 'auto', binaryModes, mode => {
      for (const state of aug.states) state.augmentEnabled = mode !== 'off';
      change();
    })]});
}

function renderBonusesAndTalentsSection(container, ctx, fighter) {
  const {catalog, protoDb, manifest, build, onTalentChange} = ctx;
  const db = catalog.combat;

  // Exclude specialization nodes (already controlled in Specialization bar) and passive stat grants
  const specTalentUids = new Set(build.specialization?.talents ?? []);
  const visibleControls = fighter.controls.filter(c =>
    !['passive', 'itemCount'].includes(c.def.adapter) && !specTalentUids.has(c.def.uid),
  );
  const protoAugs = collectBuildPrototypeAugments(protoDb, manifest, build, fighter.sums.augmentEfficiency ?? 0);
  const activeAugments = protoAugs.dps.filter(aug => !aug.carried);
  const totalTalents = visibleControls.length + activeAugments.length + protoAugs.nonDps.length;

  // 套装加成只列属性词条（带数值）；四件套 / 胸甲 / 背包天赋已在下方天赋列表中出现，这里不重复
  const statBonuses = fighter.unlocked.map(u => {
    const set = db.sets[u.set];
    const effect = set?.effects?.find(e => e.name === u.name && (e.slot ?? null) === (u.slot ?? null));
    return {u, set, effect};
  }).filter(({effect}) => effect?.value != null);

  const sec = el('section', {className: 'hud-section'});
  sec.append(el('div', {className: 'hud-sec-head'},
    el('h2', {className: 'hud-sec-title'}, '已激活套装与天赋'),
    el('span', {className: 'hud-sub'}, `${statBonuses.length} 项套装加成 · ${totalTalents} 项天赋`),
  ));

  if (statBonuses.length) {
    const bonusList = el('div', {className: 'set-bonus-list', style: {marginBottom: '10px'}});
    for (const {u, set, effect} of statBonuses) {
      const isBrand = set?.quality !== 'GearSet';
      const pieceTag = effect.slot
        ? (slotNames[effect.slot] ?? effect.slot)
        : effect.pieces != null
          ? `${effect.pieces}件`
          : (u.virtual ? `${u.pieces}+${u.virtual}件` : `${u.pieces}件`);
      const value = Number(effect.value);
      // 套装名 · 件数（胶囊，样式见 sim.css .set-bonus-count）· 词条名 · 数值；件数自带分隔，不再用「·」
      bonusList.append(el('span', {className: 'set-bonus-pill' + (isBrand ? ' is-brand' : '')},
        el('span', {className: 'set-bonus-set'}, set?.name ?? ''),
        el('span', {className: 'set-bonus-count'}, pieceTag),
        el('span', {className: 'set-bonus-name'}, u.name),
        el('b', {className: 'set-bonus-value'}, `${value > 0 ? '+' : ''}${value}${effect.unit ?? ''}`),
      ));
    }
    sec.append(bonusList);
  }

  // Stable sort by group: 0 武器 -> 1 奇特 -> 2 绿装 -> 3 金装 (preserving natural order inside each group, keeping non-DPS in place)
  const orderedControls = visibleControls
    .map((entry, idx) => ({entry, idx, origin: classifyTalentOrigin(catalog, build, entry.def.uid)}))
    .sort((a, b) => (a.origin.group - b.origin.group) || (a.idx - b.idx));

  const list = el('div', {className: 'talent-control-list'});
  const hasNegotiatorChest = fighter.controls.some(c => c.def.adapter === 'negotiatorChest' && c.control.mode !== 'off');

  const renderControlRow = ({entry: {def, control}, origin}) => {
    const nonDps = isNonDpsTalent(def);
    const stored = (build.talents ?? []).find(t => t.uid === def.uid);
    const current = stored ?? control;
    const curMode = current.mode === 'off' ? 'off' : current.mode === 'max' ? 'max' : 'auto';
    const isEnabled = curMode !== 'off';

    const setTalentEntry = nextObj => {
      build.talents = (build.talents ?? []).filter(t => t.uid !== def.uid);
      if (nextObj) build.talents.push(nextObj);
    };

    const ctrlNodes = [];
    const parent = setTalentParents[def.adapter];
    const parentInactive = parent && !fighter.controls.some(c => c.def.adapter === parent && c.control.mode !== 'off');
    if (parentInactive) {
      ctrlNodes.push(badge('需启用四件套', '', '装备并启用对应四件套后生效'));
    } else if (nonDps) {
      if (def.adapter === 'plague') ctrlNodes.push(badge('不计入伤害计算', '', '瘟疫叠层、跳伤和传播的实战差异较大，仅计算武器子弹伤害'));
      else if (def.displayTag === 'fixed-active') ctrlNodes.push(badge('固定生效', '', '已计入装备属性'));
      else if (['pending', 'unknown'].includes(def.scope) || !def.scope && (def.displayTag === 'baseline-only' || !def.adapter && !def.outsideWeaponDps && def.status !== 'outside'))
        ctrlNodes.push(badge('机制未计入', 'warn', def.reason));
      else ctrlNodes.push(badge('不计入伤害计算', '', def.reason));
    }

    if (!nonDps && !parentInactive) {
      if (def.adapter === 'negotiator' && isEnabled) {
        const cap = hasNegotiatorChest ? 5 : 3;
        const curMarks = clamp(Number(current.marks ?? 1) || 1, 1, cap);
        const mSel = el('select', {
          style: {width: 'auto', minHeight: '24px', fontSize: '12px'},
          title: '总标记目标数（含主目标；额外标记暴击伤害直接结算至主目标）',
          onChange: () => {
            const val = clamp(Number(mSel.value) || 1, 1, cap);
            if (curMode === 'max') setTalentEntry({uid: def.uid, mode: 'max', ...(val > 1 && {marks: val})});
            else setTalentEntry(val === 1 ? null : {uid: def.uid, mode: 'auto', marks: val});
            onTalentChange();
          },
        }, ...Array.from({length: cap}, (_, i) => i + 1).map(n => el('option', {
          value: String(n),
          selected: curMarks === n,
        }, n === 1 ? '1 标记（仅主目标）' : `${n} 标记（+${n - 1} 传递）`)));
        ctrlNodes.push(el('span', {className: 'muted'}, '总标记数'), mSel);
      }

      const paramCfg = TALENT_INLINE_PARAMS[def.adapter];
      if (paramCfg && isEnabled) {
        const curV = build.talentParameters?.[def.adapter] ?? paramCfg.defaultVal;
        const num = el('input', {
          type: 'number', min: paramCfg.min, max: paramCfg.max, step: paramCfg.step, value: curV,
          style: {width: '62px', minHeight: '24px', fontSize: '12px'},
          onChange: () => {
            (build.talentParameters ??= {})[def.adapter] = clamp(Number(num.value) || 0, paramCfg.min, paramCfg.max);
            onTalentChange();
          },
        });
        ctrlNodes.push(el('span', {className: 'muted'}, paramCfg.label), num);
      }

      const applyMode = nextMode => {
        if (nextMode === 'off') {
          setTalentEntry({uid: def.uid, mode: 'off'});
        } else if (nextMode === 'max') {
          const extra = def.adapter === 'negotiator' && current.marks > 1
            ? {marks: clamp(current.marks, 1, hasNegotiatorChest ? 5 : 3)}
            : {};
          setTalentEntry({uid: def.uid, mode: 'max', ...extra});
        } else {
          if (def.adapter === 'negotiator' && current.marks > 1) {
            setTalentEntry({uid: def.uid, mode: 'auto', marks: clamp(current.marks, 1, hasNegotiatorChest ? 5 : 3)});
          } else {
            setTalentEntry(null);
          }
        }
        if (def.adapter === 'negotiatorChest' && nextMode === 'off') {
          const negotiator = fighter.controls.find(c => c.def.adapter === 'negotiator');
          const markControl = build.talents.find(t => t.uid === negotiator?.def.uid);
          if (markControl?.marks > 3) markControl.marks = 3;
        }
        onTalentChange();
      };

      const options = def.adapter === 'bighorn' ? [['off', '禁用'], ['auto', '关镜'], ['max', '开镜']]
        : def.hasDynamicState && def.adapter !== 'coyote' ? [['off', '禁用'], ['auto', '实战'], ['max', '满层']] : binaryModes;
      const weapon = slotWeaponModel(catalog, build);
      const fixed = weapon && ['binary', 'charge', 'bulletKing'].includes(def.adapter)
        && grantOptions(catalog, weapon.uid, weapon.quality).fixed.includes(def.uid);
      ctrlNodes.push(talentModeSwitch(def.name, options === binaryModes && isEnabled ? 'auto' : curMode, options, applyMode, fixed));
    }

    list.append(talentCard({name: def.name, quality: origin.qCls, perfect: origin.isNamedPerfect,
      icon: talentIconUrl(manifest, def.uid, def.name), note: renderTalentTooltip(catalog, def),
      controls: ctrlNodes, off: parentInactive || !nonDps && !isEnabled}));
  };

  const weaponAugDps = activeAugments.filter(a => a.weapon);
  const gearAugDps = activeAugments.filter(a => !a.weapon);

  for (const item of orderedControls.filter(x => x.origin.group === 0)) renderControlRow(item);
  for (const aug of weaponAugDps) list.append(augmentCard(aug, onTalentChange));
  for (const item of orderedControls.filter(x => x.origin.group > 0)) renderControlRow(item);
  for (const aug of gearAugDps) list.append(augmentCard(aug, onTalentChange));

  for (const aug of protoAugs.nonDps) {
    const randomStatus = protoDb.augments[aug.uid].name.en === 'Amalgam';
    list.append(augmentCard(aug, onTalentChange, randomStatus
      ? badge('机制未计入', 'warn', '随机状态的种类、持续时间和派生伤害未模拟')
      : badge('不计入伤害计算', '', '此强化的面板参数不直接产生普通武器伤害')));
  }

  if (!totalTalents) {
    sec.append(el('p', {className: 'muted', style: {margin: 0}}, '当前配装未授予动态天赋。'));
  } else {
    sec.append(list);
  }
  container.append(sec);
}

function renderLinkedTalents(container, ctx, fighter) {
  const {catalog, protoDb, manifest, build, onTalentChange} = ctx;
  const list = el('div', {className: 'talent-control-list'});
  const sec = el('section', {className: 'hud-section linked-talents'},
    el('div', {className: 'hud-sec-head'}, el('h2', {className: 'hud-sec-title'}, '联动天赋')));
  if (linkedWhiplash(build)) {
    const weapon = slotWeaponModel(catalog, build, 'sidearm');
    const [uid] = grantOptions(catalog, weapon.uid, weapon.quality).fixed;
    const def = describeTalent(catalog, uid), enabled = build.extraMechanisms?.whiplash === true;
    const toggle = talentModeSwitch(def.name, enabled ? 'auto' : 'off', binaryModes, mode => {
      build.extraMechanisms = {...build.extraMechanisms, whiplash: mode !== 'off'};
      onTalentChange();
    });
    list.append(talentCard({name: def.name, quality: weapon.kind === 'exotic' ? 'is-q-exotic' : 'is-q-highend',
      perfect: isNamedItemTalent(catalog, uid, weapon.uid, weapon.quality), off: !enabled,
      icon: talentIconUrl(manifest, uid, def.name), note: renderTalentTooltip(catalog, def), controls: [toggle]}));
  }
  const {dps} = collectBuildPrototypeAugments(protoDb, manifest, build, fighter?.sums.augmentEfficiency ?? 0);
  for (const aug of dps.filter(a => a.carried)) {
    list.append(augmentCard(aug, onTalentChange));
  }
  if (list.childElementCount) { sec.append(list); container.append(sec); }
}

function renderExtraOverridesSection(container, ctx) {
  const {build, onMutate} = ctx;
  const activeCount = (build.modifiers ?? []).filter(m => m.source.startsWith('补正 · ') && m.value !== 0).length;

  const summary = el('summary', {},
    el('span', {}, `额外属性补正${activeCount ? ` · 已调整 ${activeCount} 项` : ''}`),
  );
  const det = persistentDetails('extra-overrides', activeCount > 0, summary);

  const body = el('div', {className: 'details-body'});
  const fGrid = el('div', {className: 'form-grid form-grid-tight'});

  for (const def of EXTRA_OVERRIDE_DEFS) {
    const source = '补正 · ' + def.label;
    const existing = (build.modifiers ?? []).find(m => m.source === source && m.stat === def.stat);
    const valPct = existing ? Number((existing.value * 100).toFixed(2)) : 0;
    const inp = el('input', {
      type: 'number',
      step: 1,
      min: def.stat === 'rpmBonus' ? -90 : -100,
      'aria-label': def.label,
      value: valPct,
      className: valPct !== 0 ? 'is-nonzero' : '',
      onChange: () => {
        const raw = Number(inp.value) || 0;
        const clamped = def.stat === 'rpmBonus' ? Math.max(-90, raw)
          : def.stat === 'augmentEfficiency' ? Math.max(-100, raw) : raw;
        if (clamped === valPct) return;
        build.modifiers = (build.modifiers ?? []).filter(m => !(m.source === source && m.stat === def.stat));
        if (clamped !== 0) {
          build.modifiers.push({source, stat: def.stat, scope: def.scope, op: 'add', value: clamped / 100});
        }
        onMutate(true);
      },
    });
    fGrid.append(el('div', {className: 'field' + (def.highlight ? ' field-highlight' : '')},
      el('label', {}, def.label),
      inp,
    ));
  }

  body.append(fGrid);
  if (activeCount > 0) {
    body.append(el('div', {className: 'row-inline'},
      el('button', {
        type: 'button', className: 'hud-btn hud-btn-xs hud-btn-ghost',
        onClick: () => {
          build.modifiers = (build.modifiers ?? []).filter(m => !m.source.startsWith('补正 · '));
          onMutate(true);
        },
      }, '清空全部补正'),
    ));
  }
  det.append(body);
  container.append(det);
}

function collectTeamContributions(build, scenario, talentStatus) {
  const out = [];
  const team = build?._team ?? scenario?.team;
  if (!team?.length || !talentStatus) return out;
  const futureChestDef = [...talentStatus.values()].find(t => t.adapter === 'futureChest');
  for (const entry of team) {
    const def = talentStatus.get(entry.uid);
    if (!def) continue;
    const p = def.params ?? [];
    if (def.adapter === 'coyote') {
      const d = entry.hitDistanceM ?? 10;
      const near = p[0] ?? 15, mid = p[1] ?? 25;
      if (d < near) {
        out.push({stat: 'criticalDamage', value: p[2] ?? 0.25, source: `队友增益 · 群体本能 (0–${near}m)`, _sourceKind: 'team'});
      } else if (d <= mid) {
        out.push({stat: 'criticalChance', value: p[3] ?? 0.1, source: `队友增益 · 群体本能 (${near}–${mid}m)`, _sourceKind: 'team'});
        out.push({stat: 'criticalDamage', value: p[4] ?? 0.1, source: `队友增益 · 群体本能 (${near}–${mid}m)`, _sourceKind: 'team'});
      } else {
        out.push({stat: 'criticalChance', value: p[5] ?? 0.25, source: `队友增益 · 群体本能 (${mid}m+)`, _sourceKind: 'team'});
      }
    } else if (def.adapter === 'future') {
      const val = (p[0] ?? 0.15) + (entry.chest ? (futureChestDef?.params?.[2] ?? 0.1) : 0);
      out.push({stat: 'gearTalentDamage', value: val, source: `队友增益 · 地面控制${entry.chest ? '（含胸甲）' : ''}`, _sourceKind: 'team'});
    } else if (def.adapter === 'opportunistic') {
      out.push({stat: 'amplifiedDamage', value: p[0] ?? 0.1, source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
    } else if (def.adapter === 'overwatch') {
      out.push({stat: 'gearTalentDamage', value: p[1] ?? 0.12, source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
    } else if (def.adapter === 'vindictive') {
      const val = p[1] ?? 0.15;
      out.push({stat: 'criticalChance', value: val, source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
      out.push({stat: 'criticalDamage', value: val, source: `队友增益 · ${def.name}`, _sourceKind: 'team'});
    }
  }
  return out;
}

function renderStatSummarySection(container, ctx, fighter) {
  const {catalog, build, prepareBuild} = ctx;
  if (!fighter) {
    try { fighter = resolveBuildSafe(catalog, build, build.active ?? 'primary', prepareBuild); }
    catch { container.replaceChildren(); return; }
  }
  const p = fighter.panel;
  const tb = fighter.targetBonuses ?? {health: 0, ordinaryArmor: 0, outOfCover: 0};
  const overrideChc = fighter.criticalOverride ?? 0;
  const rawBaseChc = (fighter.native?.criticalChance ?? 0) + (fighter.sums?.criticalChance ?? 0) - overrideChc;
  const baseCap = Math.min(1, 0.6 + (fighter.sums?.capBonus ?? 0));
  const overflowChc = fighter.native ? Math.max(0, rawBaseChc - baseCap) : 0;
  const isOverCap = p.criticalChance > baseCap + 1e-6;
  const isOverflow = overflowChc > 1e-6;
  const isExactCap = !isOverCap && !isOverflow && p.criticalChance >= baseCap - 1e-6;
  const chcCls = (isOverCap || isOverflow) ? 'danger' : isExactCap ? 'accent' : '';
  const chcNode = isOverflow
    ? [fmtPct(p.criticalChance), el('span', {className: 'stat-val-note'}, `（溢出 ${fmtPct(overflowChc)}）`)]
    : fmtPct(p.criticalChance);
  const ampExtra = fighter.sums?.amplifiedDamage ?? 0;

  const sec = el('section', {className: 'hud-section'});
  sec.append(el('div', {className: 'hud-sec-head'},
    el('h2', {className: 'hud-sec-title'}, '属性汇总'),
  ));

  const capacity = loadedMagazineCapacity(fighter);
  const paradox = fighterParadox(fighter,capacity);
  const continuous = fighter.controls.some(({def,control}) => def.adapter==='bulletKing' && control.mode!=='off');
  let magNode = String(capacity);
  if (fighter.prototypeAugments?.paradoxChance || continuous) {
    const expCap = continuous ? '∞' : paradox ? formatExpectedShots(paradox.summary(capacity)) : '—';
    const title = continuous ? '持续供弹，无需装填。' : paradox
      ? '从满匣到打空的平均开火数。返弹当枪结算，超过返弹上限的部分丢弃。'
      : '该特殊发射模式的返弹期望尚未确定。';
    magNode = [String(capacity), el('span', {className: 'stat-val-note muted', title}, `（期望容量 ${expCap}）`)];
  }

  const cells = [
    ['面板单发/齐射', p.pellets > 1 ? `${fmt(p.volley / p.pellets)} ×${p.pellets}` : fmt(p.volley), 'accent'],
    ['每分钟射速', fmt(p.rpm), ''],
    ['弹匣容量', magNode, ''],
    ['装弹 / 空匣', `${(p.reloadMs / 1000).toFixed(2)}s / ${(p.emptyReloadMs / 1000).toFixed(2)}s`, ''],
    ['暴击机率', chcNode, chcCls],
    ['暴击伤害', fmtPct(p.criticalDamage), ''],
    ['爆头伤害', fmtPct(p.headshotDamage), ''],
    ['有效射程', p.range ? `${fmt(p.range.optimal, 0)}m / ${fmt(p.range.long, 0)}m` : '—', ''],
    ['对离开掩体目标的伤害', fmtPct(tb.outOfCover), ''],
    ['对装甲的伤害', fmtPct(tb.ordinaryArmor), ''],
    ['生命值伤害', fmtPct(tb.health), ''],
    ['独立增伤补正', `${ampExtra >= 0 ? '+' : ''}${fmtPct(ampExtra)}`, ampExtra !== 0 ? 'accent' : ''],
  ];

  const grid = el('div', {className: 'stat-summary-grid'});
  for (const [label, val, cls] of cells) {
    const valEl = el('span', {className: 'stat-val ' + cls});
    if (Array.isArray(val)) valEl.append(...val);
    else valEl.textContent = val;
    grid.append(el('div', {className: 'stat-cell'},
      el('span', {className: 'stat-label'}, label),
      valEl,
    ));
  }
  sec.append(grid);

  // Extra stat overrides & team buffs live inside 属性汇总 above 属性分类明细
  renderExtraOverridesSection(sec, ctx);
  if (ctx.teamPanel) sec.append(ctx.teamPanel);

  // Grouped Attribute Breakdown by Player Category (hide empty / zero categories)
  const fixedModNames = new Map();
  for (const sock of catalog.combat.weapons?.[fighter.uid]?.sockets ?? []) {
    for (const m of sock.mods ?? []) {
      if (m.uid && m.name) fixedModNames.set(m.uid.toUpperCase(), m.name);
    }
  }
  const formatContributionSource = rawSource => {
    const m = String(rawSource ?? '').match(/^固定配件\s+([0-9A-Fa-f]{16,})$/);
    if (!m) return rawSource;
    const uid = m[1].toUpperCase();
    const realName = fixedModNames.get(uid) ?? catalog.combat.attachments?.[uid]?.name;
    return realName ? `固定配件 · ${realName}` : '固定配件';
  };

  const allContributions = [
    ...fighter.contributions.map(c => ({
      ...c,
      _sourceKind: String(c.source ?? '').startsWith('补正 · ') ? 'override' : 'base',
    })),
    ...collectTeamContributions(build, ctx.scenario, ctx.talentStatus),
  ];

  const provDet = persistentDetails('stat-breakdown', false, el('summary', {}, '属性分类明细'));
  const provBody = el('div', {className: 'details-body'});

  for (const grp of ATTRIBUTE_GROUPS) {
    const items = allContributions.filter(c => c.stat != null && grp.stats.includes(c.stat) && Math.abs(c.value) > 1e-9);
    if (!items.length) continue;

    // Aggregate subtotals by display stat within this group (and merge additive weapon % stats for summary chips)
    const subtotals = new Map();
    const mergedChips = {base: 0, override: 0, team: 0};
    let mergedPct = true;
    const mergeWeaponDmg = grp.id === 'weaponDamage';
    for (const c of items) {
      const key = c.stat;
      const label = STAT_LABELS[c.stat] ?? c.name ?? '其他';
      const isPct = !['volley', 'magazineFlat', 'skillTier', 'rangeFlatM', 'reloadFlatMs', 'typeFlat'].includes(c.stat);
      if (!subtotals.has(key)) subtotals.set(key, {label, base: 0, override: 0, team: 0, sum: 0, isPct, entries: []});
      const rec = subtotals.get(key);
      rec.sum += c.value;
      const kind = c._sourceKind === 'override' ? 'override' : c._sourceKind === 'team' ? 'team' : 'base';
      rec[kind] += c.value;
      rec.entries.push(c);
      if (mergeWeaponDmg && isPct) mergedChips[kind] += c.value;
    }
    if ([...subtotals.values()].every(s => Math.abs(s.sum) <= 1e-9)) continue;

    const fmtChip = (val, isPct) => isPct ? `${val >= 0 ? '+' : ''}${fmtPct(val)}` : `${val >= 0 ? '+' : ''}${fmt(val, 1)}`;
    const summaryChips = [];
    if (mergeWeaponDmg) {
      for (const [kind, cls] of [['base', ''], ['override', ' is-override-val'], ['team', ' is-team-val']]) {
        if (Math.abs(mergedChips[kind]) > 1e-9) {
          summaryChips.push(el('span', {className: 'attr-chip' + cls}, fmtChip(mergedChips[kind], mergedPct)));
        }
      }
      const flatRec = subtotals.get('typeFlat');
      if (flatRec && Math.abs(flatRec.sum) > 1e-9) {
        summaryChips.push(el('span', {className: 'attr-chip'}, `${flatRec.label} ${fmtChip(flatRec.sum, false)}`));
      }
    } else {
      for (const s of subtotals.values()) {
        const prefix = grp.title === s.label ? '' : `${s.label} `;
        for (const [kind, cls] of [['base', ''], ['override', ' is-override-val'], ['team', ' is-team-val']]) {
          if (Math.abs(s[kind]) > 1e-9) {
            summaryChips.push(el('span', {className: 'attr-chip' + cls}, prefix + fmtChip(s[kind], s.isPct)));
          }
        }
      }
    }

    const grpDet = persistentDetails('stat-group:' + grp.id, !grp.collapsed,
      el('summary', {},
        el('span', {}, grp.title),
        el('span', {className: 'row-inline', style: {gap: '4px'}}, ...summaryChips.slice(0, 6)),
      ),
    );
    grpDet.style.marginTop = '0';
    const grpRows = [];
    for (const s of subtotals.values()) {
      for (const c of s.entries) {
        const vStr = s.isPct ? `${c.value >= 0 ? '+' : ''}${fmtPct(c.value)}` : fmt(c.value, 1);
        const valCls = 'num' + (c._sourceKind === 'override' ? ' is-override-val' : c._sourceKind === 'team' ? ' is-team-val' : '');
        grpRows.push(el('tr', {},
          el('td', {}, s.label),
          el('td', {}, formatContributionSource(c.source) + (c.name === '武器控制力' && !c.source.includes('武器控制') ? ' · 武器控制力' : '')),
          el('td', {className: valCls}, vStr),
        ));
      }
    }
    grpDet.append(el('div', {className: 'details-body', style: {padding: '6px 8px'}},
      el('div', {className: 'table-wrap'},
        el('table', {className: 'hud-table'},
          el('thead', {}, el('tr', {}, el('th', {}, '属性'), el('th', {}, '来源'), el('th', {}, '数值'))),
          el('tbody', {}, ...grpRows),
        ),
      ),
    ));
    provBody.append(grpDet);
  }

  provDet.append(provBody);
  sec.append(provDet);
  container.replaceChildren(sec);
}

/* ==================== Slot Editor Drawers ==================== */

function renderWeaponDrawer(body, ctx, slot, main, heading, actions) {
  const {catalog, manifest, build, weaponStatus, onMutate} = ctx;

  const drawContent = () => {
    body.replaceChildren();
    actions.replaceChildren();
    const entry = build.weapons?.[slot];
    const currentWeapon = slotWeaponModel(catalog, build, slot);
    heading.textContent = currentWeapon?.name ?? '选择' + WEAPON_SLOT_NAMES[slot];

    if (currentWeapon && !main && slot !== 'primary') {
      actions.append(el('button', {type: 'button', className: 'hud-btn hud-btn-sm hud-btn-danger', onClick: () => {
        if (inactiveWeapons.has(build)) delete inactiveWeapons.get(build)[slot];
        clearSlotPrototype(build, 'weapons', slot);
        delete build.weapons[slot];
        if (entry.uid === WHIPLASH && build.extraMechanisms) delete build.extraMechanisms.whiplash;
        onMutate(true);
        drawContent();
        body.querySelector('.picker-search')?.focus({preventScroll: true});
      }}, '卸下' + WEAPON_SLOT_NAMES[slot]));
    }

    if (currentWeapon) {
      const {isPrototype} = renderQualitySwitchBar(body, {
        catalog, protoDb: ctx.protoDb, manifest, build, kind: 'weapons', slot,
        uid: entry.uid, baseQuality: currentWeapon.quality,
        expertise: entry.expertise ?? 0, onMutate, onRedraw: drawContent,
      });

      if (isPrototype) {
        renderPrototypeItemEditor(body, {
          loadoutEfficiency: () => resolveBuildSafe(catalog, build, build.active ?? 'primary', ctx.prepareBuild).sums.augmentEfficiency ?? 0,
          catalog, protoDb: ctx.protoDb, manifest, build, kind: 'weapons', slot,
          uid: entry.uid, renderBaseEditor: proto => renderWeaponAttributesEditor(body, ctx, slot, entry, currentWeapon, drawContent, proto),
          onMutate, onRedraw: drawContent,
        });
      } else {
        renderWeaponAttributesEditor(body, ctx, slot, entry, currentWeapon, drawContent);
      }
    }

    const pickerSec = el('div', {className: 'hud-section drawer-picker'},
      el('div', {className: 'hud-sec-head'}, el('h3', {className: 'hud-sec-title'}, '更换武器')),
    );
    let searchQ = '';
    const cards = new Map();
    let catFilter = 'ALL';
    let kindFilter = 'ALL';

    const searchInp = el('input', {
      type: 'search', className: 'picker-search', placeholder: '搜索武器名、型号或拼音…',
      onInput: () => { searchQ = searchInp.value.trim().toLowerCase(); renderList(); },
    });
    const allCandidates = catalog.weapons.filter(w => w.kind !== 'signature' && weaponDestination(catalog, build, slot, w));
    const categories = slot === 'sidearm' ? ['Pistol'] : ['AssaultRifle', 'SubMachinegun', 'LightMachinegun', 'Rifle', 'SniperRifle', 'Shotgun'];
    for (const w of allCandidates) if (!categories.includes(w.category)) categories.push(w.category);
    const qualityRank = {exotic: 0, named: 1, normal: 2};
    const byCategory = categories.map(key => ({key, label: CATEGORY_NAMES[key] ?? key,
      rows: allCandidates.filter(w => w.category === key)
        .sort((a,b) => qualityRank[a.kind] - qualityRank[b.kind] || a.name.localeCompare(b.name, 'zh-CN'))
    }));
    const catSel = el('select', {style: {width: 'auto'}, onChange: () => { catFilter = catSel.value; renderList(); }},
      el('option', {value: 'ALL'}, '全部类别'),
      ...categories.map(c => el('option', {value: c}, CATEGORY_NAMES[c] ?? c)),
    );
    const kindSel = el('select', {style: {width: 'auto'}, onChange: () => { kindFilter = kindSel.value; renderList(); }},
      el('option', {value: 'ALL'}, '全部品质'),
      el('option', {value: 'normal'}, '顶级'),
      el('option', {value: 'named'}, '具名'),
      el('option', {value: 'exotic'}, '奇特'),
    );

    const listWrap = el('div', {className: 'picker-list', style: {marginTop: '8px'}});
    const filterGroups = pickerSearch(listWrap, renderList);
    pickerSec.append(el('div', {className: 'picker-toolbar'}, searchInp, catSel, kindSel), listWrap);
    body.append(pickerSec);

    function renderList() {
      listWrap.replaceChildren();
      const groups = byCategory.filter(g => catFilter === 'ALL' || catFilter === g.key)
        .map(g => kindFilter === 'ALL' ? g : {...g, rows:g.rows.filter(w => w.kind === kindFilter)});
      for (const {label, rows: groupItems} of filterGroups(groups, searchQ)) {
        if (!groupItems.length) continue;

        const grid = el('div', {className: 'navbox-grid'});
        for (const w of groupItems) {
          if (cards.has(w.uid)) { grid.append(cards.get(w.uid)); continue; }
          const qKey = weaponQualityKey(w);
          const limits = weaponStatus.get(w.uid).reasons;
          const selected = currentWeapon?.uid === w.uid;
          const card = el('button', {
            type: 'button',
            disabled: main && limits.length > 0,
            title: limits.length ? w.name + ' · 暂不能作为计算武器 · ' + limits.join('、') : w.name,
            'aria-label': w.name, 'aria-pressed': String(selected),
            className: `picker-item q-${qKey}${selected ? ' selected' : ''}`,
            onClick: () => {
              if (entry?.uid === w.uid) return;
              const oldProto = getSlotPrototype(build, 'weapons', slot) ? structuredClone(getSlotPrototype(build, 'weapons', slot)) : null;
              restoreOrdinaryQuality(catalog, build, 'weapons', slot);
              clearSlotPrototype(build, 'weapons', slot);
              const nextWeapon = smartSwapWeapon(catalog, entry, w, build.specialization?.uid ?? null);
              build.weapons[slot] = nextWeapon;
              if (oldProto) carrySlotPrototype(catalog, ctx.protoDb, build, 'weapons', slot, w.uid, w.quality, oldProto, nextWeapon.expertise ?? 0);
              if (!main && w.uid === WHIPLASH) build.extraMechanisms = {...build.extraMechanisms, whiplash: true};
              if (!linkedWhiplash(build) && build.extraMechanisms) delete build.extraMechanisms.whiplash;
              onMutate(true);
              drawContent();
            },
          },
            pickerArt(() => inventoryArt(manifest, manifest.weapons[w.uid], null, 'picker-item-art')),
            el('span', {className: 'picker-item-name td2-name-window'}, el('span', {className: 'td2-name-motion'}, w.name)),
          );
          cards.set(w.uid, card);
          grid.append(card);
        }
        listWrap.append(el('div', {className: 'navbox-group'},
          el('div', {className: 'navbox-group-head'},
            el('span', {}, label),
            el('span', {className: 'muted'}, `${groupItems.length} 把`),
          ),
          grid,
        ));
      }
      if (!listWrap.childElementCount) listWrap.append(el('p', {className: 'muted'}, '未找到匹配的武器。'));
    }
    renderList();
  };
  drawContent();
}

function appendOrdinaryTalent(section, ctx, entry, quality, label, redraw, proto) {
  const {catalog, manifest, onMutate} = ctx;
  if (proto?.replacement) { section.append(proto.replacement()); return; }
  const grants = proto ? {fixed: proto.talent?.preset ? [proto.talent.preset] : [], choice: proto.talent?.choices ?? []}
    : grantOptions(catalog, entry.uid, quality);
  const active = proto ? proto.state.ordinaryTalent : entry.talent;
  for (const uid of grants.fixed) {
    const def = describeTalent(catalog, uid);
    const name = el('select', {disabled: true, 'aria-label': '固定天赋',
      className: isNamedItemTalent(catalog, uid, entry.uid, quality) ? 'is-perfect-name' : ''}, el('option', {}, def.name));
    section.append(talentSlot('固定天赋', editorChoice(name, talentIconUrl(manifest, uid, def.name)), renderTalentTooltip(catalog, def)));
  }
  if (grants.fixed.length || !grants.choice.length) return;
  const choices = grants.choice.map(uid => describeTalent(catalog, uid));
  const select = el('select', {onChange: () => {
    if (proto) proto.state.ordinaryTalent = select.value || null;
    else if (select.value) entry.talent = select.value;
    else delete entry.talent;
    onMutate(true);
    redraw();
  }}, el('option', {value: ''}, '（未选择' + (label === '武器' ? '武器' : '防具') + '天赋）'),
    ...choices.map(def => el('option', {value: def.uid, selected: def.uid === active}, def.name)));
  const selected = active ? describeTalent(catalog, active) : null;
  section.append(talentSlot(label + '天赋', editorChoice(select, selected && talentIconUrl(manifest, active, selected.name)),
    selected ? renderTalentTooltip(catalog, selected) : ''));
}

function renderWeaponAttributesEditor(body, ctx, slot, entry, w, redraw, proto) {
  const {catalog, build, onMutate} = ctx;
  const db = catalog.combat;

  const attrSec = el('div', {className: 'hud-section roll-editor-section quality-frame q-' + (proto ? 'prototype' : weaponQualityKey(w))},
    el('div', {className: 'hud-sec-head'},
      el('h3', {className: 'hud-sec-title'}, '武器属性、专精与天赋'),
    ),
  );

  // Expertise
  const expNum = el('input', {
    type: 'number', 'aria-label': '武器专精等级数值', min: 0, max: 30, step: 1, value: entry.expertise ?? 0,
    onChange: () => { entry.expertise = clamp(Math.round(Number(expNum.value) || 0), 0, 99); expNum.value = entry.expertise; setRangeValue(expRange, entry.expertise); onMutate(true); },
  });
  const expRange = rangeControl({
    'aria-label': '武器专精等级', min: 0, max: 30, step: 1, value: Math.min(30, entry.expertise ?? 0),
    onInput: () => { entry.expertise = Number(expRange.value); expNum.value = entry.expertise; onMutate(true); },
  });
  attrSec.append(el('div', {className: 'roll-editor-row'},
    el('div', {className: 'roll-editor-top'},
      el('span', {}, '武器专精等级'),
      expNum,
    ),
    expRange,
    el('div', {className: 'roll-range-meta'}, el('span', {}, '专精等级'), el('span', {}, '范围：0 – 30')),
  ));

  // Weapon rolls
  if (proto) proto.renderRolls(attrSec);
  else weaponRollSlots(catalog, w).forEach((options, i) => {
    const cur = entry.rolls?.[i];
    if (!options.length || !cur) return;
    const rowDef = options.find(o => o.id === cur.id) ?? options[0];
    const isFixed = Boolean(rowDef.constant || rowDef.granted != null);
    const minV = rowDef.minimum ?? 0;
    const maxV = Math.max(rowDef.maximum ?? 0, rowDef.granted ?? 0);
    const stepV = maxV > 20 ? 1 : 0.1;

    const sel = el('select', {
      disabled: options.length <= 1,
      onChange: () => {
        const picked = options.find(o => o.id === sel.value);
        if (picked) { entry.rolls[i] = {id: picked.id, value: picked.granted ?? picked.maximum}; onMutate(true); redraw(); }
      },
    }, ...options.map(o => el('option', {value: o.id, selected: o.id === cur.id}, o.name)));
    const icon = uiIconUrl(ctx.manifest, rollIconKey(true, db.weapons[w.uid].rolls[i].core));
    attrSec.append(equipmentRollEditor({select: sel, icon, label: '武器词条 ' + (i + 1), min: minV, max: maxV, step: stepV,
      range: `范围：${minV} – ${maxV}${rowDef.unit || ''}`, value: cur.value, fixed: isFixed, refresh: redraw,
      setValue: value => { cur.value = value; onMutate(true); }}));
  });

  appendOrdinaryTalent(attrSec, ctx, entry, w.quality, '武器', redraw, proto);
  body.append(attrSec);

  // Attachments
  const sockets = db.weapons[w.uid]?.sockets ?? [];
  if (sockets.length) {
    const modSec = el('div', {className: 'hud-section quality-frame q-' + (proto ? 'prototype' : weaponQualityKey(w))},
      el('div', {className: 'hud-sec-head'}, el('h3', {className: 'hud-sec-title'}, '武器配件插槽')),
    );
    const fGrid = el('div', {className: 'form-grid'});
    for (const s of sockets) {
      const label = WEAPON_SOCKET_NAMES[s.slot] ?? s.name ?? s.slot;
      if (s.fixed) {
        const desc = s.mods.map(weaponModLabel).join('、');
        fGrid.append(socketField(label, el('div', {className: 'muted'}, desc), badge('固定')));
      } else {
        const curModUid = entry.mods?.[s.slot] ?? null;
        const specUid = build.specialization?.uid ?? null;
        const fit = dedupeWeaponMods(
          fittingMods(catalog, s).filter(m =>
            !m.bonuses.some(b => /Elites|NegativeRPM/.test(b.native))
            && (isModAllowedForSpec(m.uid, specUid) || m.uid === curModUid)),
          curModUid,
        );
        const sel = el('select', {
          onChange: () => { entry.mods ??= {}; if (sel.value) entry.mods[s.slot] = sel.value; else delete entry.mods[s.slot]; onMutate(true); },
        },
          el('option', {value: ''}, '无配件'),
          ...fit.map(m => el('option', {value: m.uid, selected: curModUid === m.uid}, weaponModLabel(m))),
        );
        fGrid.append(socketField(label, sel));
      }
    }
    modSec.append(fGrid);
    body.append(modSec);
  }
}

function renderGearDrawer(body, ctx, slot, heading, actions) {
  const {catalog, manifest, build, onMutate} = ctx;
  const db = catalog.combat;

  const drawContent = () => {
    body.replaceChildren();
    actions.replaceChildren();
    const piece = build.gear?.[slot];
    const item = slotGearItem(catalog, build, slot);
    heading.textContent = armorDisplayName(ctx, item, piece?.uid) || `选择${slotNames[slot]}装备`;

    if (item) {
      actions.append(el('button', {
        type: 'button', className: 'hud-btn hud-btn-sm hud-btn-danger',
        onClick: () => {
          clearSlotPrototype(build, 'gear', slot);
          delete build.gear[slot];
          onMutate(true);
          drawContent();
          body.querySelector('.picker-search')?.focus({preventScroll: true});
        },
      }, '卸下此部位'));

      const {isPrototype} = renderQualitySwitchBar(body, {
        catalog, protoDb: ctx.protoDb, manifest, build, kind: 'gear', slot,
        uid: piece.uid, baseQuality: item.quality,
        expertise: 0, onMutate, onRedraw: drawContent,
      });

      if (isPrototype) {
        renderPrototypeItemEditor(body, {
          loadoutEfficiency: () => resolveBuildSafe(catalog, build, build.active ?? 'primary', ctx.prepareBuild).sums.augmentEfficiency ?? 0,
          catalog, protoDb: ctx.protoDb, manifest, build, kind: 'gear', slot,
          uid: piece.uid, renderBaseEditor: proto => renderGearAttributesEditor(body, ctx, slot, piece, item, drawContent, proto),
          onMutate, onRedraw: drawContent,
        });
      } else {
        renderGearAttributesEditor(body, ctx, slot, piece, item, drawContent);
      }
    }

    const pickerSec = el('div', {className: 'hud-section drawer-picker'},
      el('div', {className: 'hud-sec-head'},
        el('h3', {className: 'hud-sec-title'}, `选择${slotNames[slot]}装备`),
      ),
    );
    let searchQ = '';
    const cards = new Map();
    let qFilter = 'ALL';
    const bySlot = manifest.armorPicker.map(g => ({...g, rows:g.rows.filter(row => row.slot === slot)}));

    const searchInp = el('input', {
      type: 'search', className: 'picker-search', placeholder: '搜索装备、品牌、装备组或拼音…',
      onInput: () => { searchQ = searchInp.value.trim().toLowerCase(); renderList(); },
    });
    const qSel = el('select', {'aria-label': '防具分类', style: {width: 'auto'}, onChange: () => { qFilter = qSel.value; renderList(); }},
      el('option', {value: 'ALL'}, '全部分类'),
      ...manifest.armorPicker.map(group => el('option', {value: group.key}, group.label)));

    const listWrap = el('div', {className: 'picker-list armor-picker', style: {marginTop: '8px'}});
    const filterGroups = pickerSearch(listWrap, renderList);
    pickerSec.append(el('div', {className: 'picker-toolbar'}, searchInp, qSel), listWrap);
    body.append(pickerSec);

    function renderList() {
      listWrap.replaceChildren();
      const groups = bySlot.filter(g => qFilter === 'ALL' || g.key === qFilter);
      for (const {label, rows: groupItems} of filterGroups(groups, searchQ)) {
        if (!groupItems.length) continue;

        const grid = el('div', {className: 'navbox-grid'});
        for (const {uid, members, name, icon} of groupItems) {
          if (cards.has(uid)) { grid.append(cards.get(uid)); continue; }
          const it = db.items[uid];
          const set = db.sets[it.wikiId];
          const selected = members.includes(piece?.uid);
          const card = el('button', {
            type: 'button',
            className: `picker-item q-${gearQualityKey(it, set)}${selected ? ' selected' : ''}`,
            title: name, 'aria-label': name, 'aria-pressed': String(selected),
            onClick: () => {
              if (selected) { body.scrollTop = 0; return; }
              if (it.quality === 'Exotic') {
                for (const s of GEAR_GRID_ORDER) {
                  if (s !== slot && build.gear?.[s] && db.items[build.gear[s].uid]?.quality === 'Exotic') {
                    delete build.gear[s];
                    clearSlotPrototype(build, 'gear', s);
                  }
                }
              }
              const oldProto = getSlotPrototype(build, 'gear', slot) ? structuredClone(getSlotPrototype(build, 'gear', slot)) : null;
              restoreOrdinaryQuality(catalog, build, 'gear', slot);
              clearSlotPrototype(build, 'gear', slot);
              build.gear[slot] = smartSwapGear(catalog, piece, uid);
              if (oldProto) carrySlotPrototype(catalog, ctx.protoDb, build, 'gear', slot, uid, it.quality, oldProto, 0);
              onMutate(true);
              drawContent();
              body.scrollTop = 0;
            },
          },
            icon ? pickerArt(() => el('img', {className: 'picker-navigation-icon', decoding: 'async', src: assetUrl(icon), alt: ''})) : null,
            el('span', {className: 'picker-item-name td2-name-window'}, el('span', {className: 'td2-name-motion'}, name)),
          );
          cards.set(uid, card);
          grid.append(card);
        }
        listWrap.append(el('div', {className: 'navbox-group'},
          el('div', {className: 'navbox-group-head'},
            el('span', {}, label),
            el('span', {className: 'muted'}, `${groupItems.length} 件`),
          ),
          grid,
        ));
      }
      if (!listWrap.childElementCount) listWrap.append(el('p', {className: 'muted'}, '未找到匹配的防具。'));
    }
    renderList();
  };
  drawContent();
}

function renderGearAttributesEditor(body, ctx, slot, piece, item, redraw, proto) {
  const {catalog, onMutate} = ctx;
  const db = catalog.combat;
  const set = db.sets[item.wikiId];
  const qKey = gearQualityKey(item, set);

  const sec = el('div', {className: 'hud-section gear-editor roll-editor-section quality-frame q-' + (proto ? 'prototype' : qKey)},
    el('div', {className: 'hud-sec-head'}, el('h3', {className: 'hud-sec-title'}, '属性词条、插件与天赋')));

  if (proto) proto.renderRolls(sec);
  else gearRollSlots(catalog, item)
    .map((options, i) => ({options, i, cur: piece.rolls?.[i], rule: piece.rolls?.[i] && db.rollRules[piece.rolls[i].rule]}))
    .filter(x => x.cur && x.rule)
    .sort((a, b) => (a.rule.core ? 0 : 1) - (b.rule.core ? 0 : 1) || a.i - b.i)
    .forEach(({options, i, cur, rule}) => {
    const isFixed = Boolean(rule.constant || rule.granted != null);
    const minV = rule.minimum ?? 0;
    const maxV = Math.max(rule.maximum ?? 0, rule.granted ?? 0);
    const stepV = rule.unit === 'number' ? 1 : 0.1;

    const sel = el('select', {
      disabled: options.length <= 1,
      onChange: () => {
        const nextRule = db.rollRules[sel.value];
        if (nextRule) { piece.rolls[i] = {rule: sel.value, value: nextRule.granted ?? nextRule.maximum}; onMutate(true); redraw(); }
      },
    }, ...options.filter(k => !piece.rolls.some((r,j) => i !== j && r?.rule === k)).map(k => el('option', {value: k, selected: k === cur.rule}, db.rollRules[k]?.name ?? k)));

    const label = rule.core ? '主要属性' : '次要属性';
    const icon = uiIconUrl(ctx.manifest, rollIconKey(false, Boolean(rule.core), rule.core || attributeColor(ctx.protoDb, rule.uid)));
    sec.append(equipmentRollEditor({select: sel, icon, label, min: minV, max: maxV, step: stepV, fixed: isFixed, refresh: redraw,
      value: isFixed && rule.core === 'yellow' ? formatRoll(ctx.protoDb, rule.uid, cur.value, rule.unit) : cur.value,
      range: `范围：${formatRoll(ctx.protoDb, rule.uid, minV, rule.unit)} – ${formatRoll(ctx.protoDb, rule.uid, maxV, rule.unit)}`,
      setValue: value => { cur.value = value; onMutate(true); }}));
  });

  const count = proto ? proto.modCount : item.mods;
  if (count > 0) {
    const modOpts = gearModOptions(catalog);
    for (let i = 0; i < count; i++) {
      const mod = piece.mods?.[i];
      const opt = mod ? modOpts.find(o => o.id === mod.id) : null;
      const mSel = el('select', {
        onChange: () => {
          piece.mods = (piece.mods ?? []).filter(Boolean);
          if (!mSel.value) piece.mods.splice(i, 1);
          else {
            const picked = modOpts.find(o => o.id === mSel.value);
            const nextMod = {id: picked.id, value: picked.maximum};
            if (i < piece.mods.length) piece.mods[i] = nextMod;
            else piece.mods.push(nextMod);
          }
          onMutate(true);
          redraw();
        },
      },
        el('option', {value: ''}, `防具插件槽 ${i + 1}（空）`),
        ...modOpts.map(o => el('option', {value: o.id, selected: mod?.id === o.id}, o.name)),
      );
      let numInp = null, slider = null;
      if (opt && mod) {
        const stepV = opt.maximum > 100 ? 1 : 0.1;
        numInp = el('input', {
          type: 'number', 'aria-label': `插件 ${i + 1} 数值`, min: opt.minimum, max: opt.maximum, step: stepV, value: mod.value,
          onChange: () => { mod.value = clamp(Number(numInp.value) || opt.minimum, opt.minimum, opt.maximum); numInp.value = mod.value; setRangeValue(slider, mod.value); onMutate(true); },
        });
        slider = rangeControl({
          'aria-label': `插件 ${i + 1} · ${opt.name}`, min: opt.minimum, max: opt.maximum, step: stepV, value: mod.value,
          onInput: () => { mod.value = Number(slider.value); numInp.value = mod.value; onMutate(true); },
        });
      }
      const pool = opt && db.gearModPools.find(key => db.rollOptions[key + '/Orange'].some(row => row.id === opt.id));
      const rangeText = opt
        ? `范围：${formatRoll(ctx.protoDb, opt.id, opt.minimum, opt.unit)} – ${formatRoll(ctx.protoDb, opt.id, opt.maximum, opt.unit)}`
        : '未插入';
      sec.append(editorRow([
          editorChoice(mSel, pool && uiIconUrl(ctx.manifest, 'mod:' + modPoolColors[pool])),
          numInp ?? el('input', {type: 'text', value: '—', disabled: true, 'aria-label': `插件 ${i + 1} 未插入`}),
        ],
        slider,
        el('div', {className: 'roll-range-meta'}, el('span', {}, '装备插件'), el('span', {}, rangeText)),
      ));
    }
  }

  appendOrdinaryTalent(sec, ctx, piece, item.quality, slotNames[slot], redraw, proto);
  body.append(sec);
}

function renderWatchDrawer(body, ctx) {
  const {catalog, build, onMutate} = ctx;
  const db = catalog.combat;
  const watchUids = Object.keys(db.talents).filter(u => db.talents[u].grants?.includes('watch_path') && describeTalent(catalog, u).adapter === 'passive');

  const draw = () => {
    body.replaceChildren();
    body.append(el('div', {className: 'row-inline'},
      el('button', {type: 'button', className: 'hud-btn hud-btn-primary hud-btn-sm', onClick: () => { build.watch = fullWatch(catalog, 50); onMutate(true); draw(); }}, '一键满级'),
      el('button', {type: 'button', className: 'hud-btn hud-btn-sm hud-btn-ghost', onClick: () => { build.watch = {}; onMutate(true); draw(); }}, '全部清零'),
    ));
    for (const uid of watchUids) {
      const def = describeTalent(catalog, uid);
      const val = build.watch?.[uid] ?? 0;
      const perPoint = def.writes?.[0]?.value ?? 0;
      const describe = points => `${def.name}（当前 +${(perPoint * points * 100).toFixed(1)}%）`;
      const caption = el('span', {}, describe(val));
      const setRank = raw => {
        const rank = clamp(Math.round(Number(raw) || 0), 0, 50);
        build.watch ??= {};
        build.watch[uid] = rank;
        numInp.value = rank;
        setRangeValue(slider, rank);
        caption.textContent = describe(rank);
        onMutate(true);
      };
      const numInp = el('input', {
        type: 'number', 'aria-label': def.name + '点数', min: 0, max: 50, step: 1, value: val,
        onChange: () => setRank(numInp.value),
      });
      const slider = rangeControl({
        'aria-label': def.name, min: 0, max: 50, step: 1, value: val,
        onInput: () => setRank(slider.value),
      });
      body.append(el('div', {className: 'roll-editor-row'},
        el('div', {className: 'roll-editor-top'}, caption, numInp),
        slider,
      ));
    }
  };
  draw();
}

function renderSpecializationDrawer(body, ctx) {
  const {catalog, build, onMutate} = ctx;
  const db = catalog.combat;
  const specs = Object.entries(db.grants).filter(([, v]) => v.specialization);

  const pickUniqueFamilies = specUid => {
    const available = db.grants[specUid]?.specialization ?? [];
    const families = new Map();
    for (const uid of available) {
      const def = describeTalent(catalog, uid);
      if (!def.adapter) continue;
      const nat = db.talents[uid].native ?? '';
      if (isSpecWeaponDamageNode(nat)) continue;
      const fam = nat.toLowerCase().replace(/_t(?:ier)?\d+$/, '');
      if (!families.has(fam)) families.set(fam, []);
      families.get(fam).push({uid, def, nat});
    }
    return [...families.values()].map(nodes => {
      // Pick the max-tier node for this unique specialization perk
      const sorted = [...nodes].sort((a, b) => {
        const ma = Number(a.nat.match(/(\d+)$/)?.[1] ?? 0);
        const mb = Number(b.nat.match(/(\d+)$/)?.[1] ?? 0);
        return mb - ma;
      });
      return {allUids: nodes.map(n => n.uid), maxNode: sorted[0]};
    });
  };

  const draw = () => {
    body.replaceChildren();
    const specSel = el('select', {
      onChange: () => {
        if (!specSel.value) {
          delete build.specialization;
          delete build._specWeaponDmg;
        } else {
          const uid = specSel.value;
          const uniqueMax = pickUniqueFamilies(uid).map(f => f.maxNode.uid);

          const activeWeapon = slotWeaponModel(catalog, build);
          const wNode = activeWeapon ? findSpecWeaponTier3(catalog, uid, activeWeapon.category) : null;
          build.specialization = {uid, talents: [...(wNode ? [wNode] : []), ...uniqueMax]};
          build._specWeaponDmg = true;
        }
        const nextSpecUid = build.specialization?.uid ?? null;
        for (const ws of weaponSlots) {
          const mods = build.weapons?.[ws]?.mods;
          if (!mods) continue;
          for (const [sock, mUid] of Object.entries(mods)) {
            if (!isModAllowedForSpec(mUid, nextSpecUid)) delete mods[sock];
          }
        }
        onMutate(true);
        draw();
      },
    },
      el('option', {value: ''}, '未选择专长'),
      ...specs.map(([uid]) => el('option', {value: uid, selected: build.specialization?.uid === uid}, specDisplayName(catalog, uid))),
    );
    body.append(el('div', {className: 'field'}, el('label', {}, '选择专长'), specSel));
    if (!build.specialization) return;

    syncSpecWeaponNode(catalog, build);
    const activeSet = new Set(build.specialization.talents ?? []);

    const weaponDmgOn = [...activeSet].some(u => isSpecWeaponDamageNode(db.talents[u]?.native));

    const grid = el('div', {className: 'form-grid', style: {gridTemplateColumns: '1fr'}});

    // 1. Unified single toggle for active weapon category +15% damage (no 7x3 tier clutter)
    const wChk = el('input', {
      type: 'checkbox',
      checked: weaponDmgOn,
      onChange: () => {
        build._specWeaponDmg = wChk.checked;
        syncSpecWeaponNode(catalog, build);
        onMutate(true);
        draw();
      },
    });
    grid.append(el('label', {className: 'roll-editor-row', style: {cursor: 'pointer'}},
      el('div', {className: 'row-inline'}, wChk, el('b', {}, '武器类别伤害加成')),
      el('span', {className: 'muted'}, '开启即满额强化当前激活武器类别，切枪自动匹配；关闭则不计入专长武器伤害。'),
    ));

    // 2. Specialization-unique nodes only (each as a single max-tier ON/OFF toggle)
    for (const {allUids, maxNode} of pickUniqueFamilies(build.specialization.uid)) {
      const {uid, def} = maxNode;
      const isOn = allUids.some(u => activeSet.has(u));
      const baseTitle = def.name.replace(/－第\s*\d+\s*阶$/, '');
      const chk = el('input', {
        type: 'checkbox',
        checked: isOn,
        onChange: () => {
          const next = new Set(build.specialization.talents ?? []);
          for (const u of allUids) next.delete(u);
          if (chk.checked) next.add(uid);
          build.specialization.talents = [...next];
          onMutate(true);
          draw();
        },
      });
      grid.append(el('label', {className: 'roll-editor-row', style: {cursor: 'pointer'}},
        el('div', {className: 'row-inline'}, chk, el('b', {}, baseTitle)),
        def.tooltip ? el('span', {className: 'muted'}, renderTalentTooltip(catalog, def)) : null,
      ));
    }

    body.append(el('div', {className: 'hud-section'},
      el('div', {className: 'hud-sec-head'}, el('h3', {className: 'hud-sec-title'}, '专长强化开关（满额）')),
      grid,
    ));
  };
  draw();
}

/* ==================== Quick Batch Loadout Tools ==================== */

function renderQuickBatchTools(container, ctx) {
  const {catalog, protoDb, build, onMutate} = ctx;
  const db = catalog.combat;

  const setAllCores = targetColor => {
    for (const slot of GEAR_GRID_ORDER) {
      const piece = build.gear?.[slot];
      if (!piece) continue;
      const item = db.items[piece.uid];
      if (!item) continue;
      const ps = getSlotPrototype(build, 'gear', slot);
      if (ps?.enabled && protoDb) {
        const opts = prototypeOptions(protoDb, piece.uid, {recalibration: true});
        const coreSlot = opts.attributes.find(s => s.status === 'generated' && s.isCoreAttribute && s.choices.length > 1);
        if (!coreSlot) continue;
        const pick = coreSlot.choices.find(c => attributeColor(protoDb, c.attribute) === targetColor);
        if (pick) ps.attributes[coreSlot.index] = {...pick, ...(coreSlot.fixedPercentage == null && {percentile: 1})};
      } else {
        const slotChoices = gearRollSlots(catalog, item);
        const opts0 = slotChoices[0] ?? [];
        if (opts0.length <= 1) continue;
        const match = opts0.find(k => db.rollRules[k]?.core === targetColor);
        if (match) {
          const r = db.rollRules[match];
          piece.rolls[0] = {rule: match, value: r.granted ?? r.maximum};
        }
      }
    }
    onMutate(true);
  };

  // Collect all secondary roll attribute names available across rollRules
  const secAttrNames = [];
  const preferredSec = ['暴击机率', '暴击伤害', '爆头伤害', '武器控制力', '状态效果', '技能伤害', '技能加速', '装甲恢复', '危害防护', '爆炸物抗性', '技能修复'];
  const allSecNames = new Set();
  for (const r of Object.values(db.rollRules ?? {})) {
    if (!r.core && !r.constant && r.granted == null && r.name) allSecNames.add(r.name);
  }
  for (const nm of preferredSec) if (allSecNames.has(nm)) secAttrNames.push(nm);
  for (const nm of [...allSecNames].sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
    if (!secAttrNames.includes(nm)) secAttrNames.push(nm);
  }

  const setAllSecondary = (secIdx, attrName) => {
    for (const slot of GEAR_GRID_ORDER) {
      const piece = build.gear?.[slot];
      if (!piece) continue;
      const item = db.items[piece.uid];
      if (!item) continue;
      const ps = getSlotPrototype(build, 'gear', slot);
      if (ps?.enabled && protoDb) {
        const opts = prototypeOptions(protoDb, piece.uid, {recalibration: true});
        const nonCore = opts.attributes.filter(s => s.status === 'generated' && !s.isCoreAttribute && !s.isNamedAttribute && s.choices.length > 1);
        const targetSlot = nonCore[secIdx];
        if (!targetSlot) continue;
        const usedOthers = new Set(Object.entries(ps.attributes)
          .filter(([idx]) => Number(idx) !== targetSlot.index)
          .map(([, v]) => v?.attribute));
        const pick = targetSlot.choices.find(c => !usedOthers.has(c.attribute) && prototypeText(protoDb, c.attribute).text === attrName);
        if (pick) ps.attributes[targetSlot.index] = {...pick, ...(targetSlot.fixedPercentage == null && {percentile: 1})};
      } else {
        const slotChoices = gearRollSlots(catalog, item);
        const nonCoreIndices = [];
        for (let i = 0; i < slotChoices.length; i++) {
          const curRule = db.rollRules[piece.rolls?.[i]?.rule];
          if (curRule && !curRule.core && slotChoices[i].length > 1) nonCoreIndices.push(i);
        }
        const i = nonCoreIndices[secIdx];
        if (i == null) continue;
        const usedIds = new Set((piece.rolls ?? []).filter((_, j) => j !== i).map(r => db.rollRules[r?.rule]?.id).filter(Boolean));
        const match = slotChoices[i].find(k => {
          const r = db.rollRules[k];
          return r && r.name === attrName && !usedIds.has(r.id);
        });
        if (match) {
          const r = db.rollRules[match];
          piece.rolls[i] = {rule: match, value: r.granted ?? r.maximum};
        }
      }
    }
    onMutate(true);
  };

  const setAllMods = modId => {
    const modOpts = gearModOptions(catalog);
    const picked = modId ? modOpts.find(o => o.id === modId) : null;
    for (const slot of GEAR_GRID_ORDER) {
      const piece = build.gear?.[slot];
      if (!piece) continue;
      const item = db.items[piece.uid];
      if (!item) continue;
      const ps = getSlotPrototype(build, 'gear', slot);
      let count = item.mods ?? 0;
      if (ps?.enabled && protoDb) {
        try {
          const opts = prototypeOptions(protoDb, piece.uid, {recalibration: true});
          count = opts.modSlots ?? count;
        } catch { /* fallback to item.mods */ }
      }
      if (count <= 0) continue;
      if (!picked) {
        piece.mods = [];
      } else {
        piece.mods = Array.from({length: count}, () => ({id: picked.id, value: picked.maximum}));
      }
    }
    onMutate(true);
  };

  const toggleAllPrototype = enable => {
    if (!protoDb) return;
    for (const slot of weaponSlots) {
      const entry = build.weapons?.[slot];
      if (!entry) continue;
      const w = catalog.weapons.find(x => x.uid === entry.uid);
      if (!w) continue;
      const isProto = Boolean(getSlotPrototype(build, 'weapons', slot)?.enabled);
      if (enable && !isProto) {
        const qOpts = equipmentQualityOptions(catalog, protoDb, entry.uid, {quality: w.quality, level: 40, expertise: entry.expertise ?? 0});
        if (qOpts.prototype) ensureSlotPrototype(protoDb, build, 'weapons', slot, entry.uid, catalog);
      } else if (!enable && isProto) {
        restoreOrdinaryQuality(catalog, build, 'weapons', slot);
      }
    }
    for (const slot of GEAR_GRID_ORDER) {
      const piece = build.gear?.[slot];
      if (!piece) continue;
      const item = db.items[piece.uid];
      if (!item) continue;
      const isProto = Boolean(getSlotPrototype(build, 'gear', slot)?.enabled);
      if (enable && !isProto) {
        const qOpts = equipmentQualityOptions(catalog, protoDb, piece.uid, {quality: item.quality, level: 40, expertise: 0});
        if (qOpts.prototype) ensureSlotPrototype(protoDb, build, 'gear', slot, piece.uid, catalog);
      } else if (!enable && isProto) {
        restoreOrdinaryQuality(catalog, build, 'gear', slot);
      }
    }
    onMutate(true);
  };

  const setAllAugmentLevel = lv => {
    if (!protoDb || !build._prototype) return;
    const maxLv = protoDb.system.xp?.myPrototypeMaxLevel ?? 10;
    const clamped = clamp(lv, 1, maxLv);
    for (const kind of ['weapons', 'gear']) {
      for (const ps of Object.values(build._prototype[kind] ?? {})) {
        if (ps?.enabled) ps.augmentLevel = clamped;
      }
    }
    onMutate(true);
  };

  const setAllAugmentUid = augUid => {
    if (!protoDb || !build._prototype || !augUid) return;
    for (const kind of ['weapons', 'gear']) {
      for (const ps of Object.values(build._prototype[kind] ?? {})) {
        if (!ps?.enabled || !ps.uid) continue;
        const opts = prototypeOptions(protoDb, ps.uid, {recalibration: true});
        if (opts.augment?.choices?.includes(augUid)) {
          ps.augmentUid = augUid;
        }
      }
    }
    onMutate(true);
  };

  const setAllExpertise = lv => {
    for (const slot of weaponSlots) {
      if (build.weapons?.[slot]) build.weapons[slot].expertise = clamp(lv, 0, 30);
    }
    onMutate(true);
  };

  const setAllRollRatio = ratio => {
    const scaleVal = (minV, maxV, isInt) => {
      const raw = minV + (maxV - minV) * ratio;
      return isInt ? Math.round(raw) : Number(raw.toFixed(1));
    };
    for (const slot of weaponSlots) {
      const entry = build.weapons?.[slot];
      if (!entry) continue;
      const ps = getSlotPrototype(build, 'weapons', slot);
      if (ps?.enabled && protoDb) {
        const opts = prototypeOptions(protoDb, entry.uid, {recalibration: true});
        for (const s of opts.attributes) {
          if (s.status === 'generated' && s.fixedPercentage == null && ps.attributes[s.index]) {
            ps.attributes[s.index].percentile = ratio;
          }
        }
      } else {
        const w = catalog.weapons.find(x => x.uid === entry.uid);
        if (!w) continue;
        weaponRollSlots(catalog, w).forEach((options, i) => {
          const cur = entry.rolls?.[i];
          const def = cur && options.find(o => o.id === cur.id);
          if (!def || def.constant || def.granted != null) return;
          cur.value = scaleVal(def.minimum ?? 0, def.maximum ?? 0, (def.maximum ?? 0) > 20);
        });
      }
    }
    const modOpts = gearModOptions(catalog);
    for (const slot of GEAR_GRID_ORDER) {
      const piece = build.gear?.[slot];
      if (!piece) continue;
      const ps = getSlotPrototype(build, 'gear', slot);
      if (ps?.enabled && protoDb) {
        const opts = prototypeOptions(protoDb, piece.uid, {recalibration: true});
        for (const s of opts.attributes) {
          if (s.status === 'generated' && s.fixedPercentage == null && ps.attributes[s.index]) {
            ps.attributes[s.index].percentile = ratio;
          }
        }
      } else {
        for (const cur of piece.rolls ?? []) {
          const rule = cur && db.rollRules[cur.rule];
          if (!rule || rule.constant || rule.granted != null) continue;
          cur.value = scaleVal(rule.minimum ?? 0, rule.maximum ?? 0, rule.unit === 'number');
        }
      }
      for (const m of piece.mods ?? []) {
        const opt = m && modOpts.find(o => o.id === m.id);
        if (opt) m.value = scaleVal(opt.minimum ?? 0, opt.maximum ?? 0, (opt.maximum ?? 0) > 100);
      }
    }
    onMutate(true);
  };

  const selectedSec = secAttrNames.includes(batchSelectionState.sec) ? batchSelectionState.sec : (secAttrNames[0] ?? '');
  const secSel = el('select', {
    'aria-label': '批量次要属性',
    onChange: () => { batchSelectionState.sec = secSel.value; },
  }, ...secAttrNames.map(nm => el('option', {value: nm, selected: nm === selectedSec}, nm)));

  const modOpts = gearModOptions(catalog);
  const defaultModId = modOpts.find(o => o.name === '暴击伤害')?.id ?? '';
  const selectedMod = batchSelectionState.mod === null ? defaultModId : batchSelectionState.mod;
  const modSel = el('select', {
    'aria-label': '批量装备插件',
    onChange: () => { batchSelectionState.mod = modSel.value; },
  },
    el('option', {value: '', selected: selectedMod === ''}, '清空全部插件'),
    ...modOpts.map(o => el('option', {value: o.id, selected: o.id === selectedMod}, o.name)),
  );

  const hasAnyProto = ['weapons', 'gear'].some(k =>
    Object.values(build._prototype?.[k] ?? {}).some(ps => ps?.enabled));

  let augSel = null;
  if (hasAnyProto && protoDb) {
    const augUids = [];
    const seenAug = new Set();
    for (const kind of ['weapons', 'gear']) {
      for (const ps of Object.values(build._prototype?.[kind] ?? {})) {
        if (!ps?.enabled || !ps.uid) continue;
        const opts = prototypeOptions(protoDb, ps.uid, {recalibration: true});
        for (const u of opts.augment?.choices ?? []) {
          if (!seenAug.has(u) && protoDb.augments?.[u]) {
            seenAug.add(u);
            augUids.push(u);
          }
        }
      }
    }
    if (augUids.length) {
      const selectedAug = augUids.includes(batchSelectionState.aug) ? batchSelectionState.aug : augUids[0];
      augSel = el('select', {
        'aria-label': '批量原型天赋',
        onChange: () => { batchSelectionState.aug = augSel.value; },
      }, ...augUids.map(u => el('option', {value: u, selected: u === selectedAug}, prototypeText(protoDb, protoDb.augments[u].name).text ?? u)));
    }
  }

  const body = el('div', {className: 'details-body batch-tools-body'},
    el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '核心属性'),
      el('div', {className: 'batch-tool-actions'},
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs is-core-red', onClick: () => setAllCores('red')}, '全火'),
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs is-core-blue', onClick: () => setAllCores('blue')}, '全蓝'),
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs is-core-yellow', onClick: () => setAllCores('yellow')}, '全黄'),
      ),
    ),
    el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '次要属性'),
      el('div', {className: 'batch-tool-actions'},
        secSel,
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs', onClick: () => setAllSecondary(0, secSel.value)}, '设次要1'),
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs', onClick: () => setAllSecondary(1, secSel.value)}, '设次要2'),
      ),
    ),
    el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '装备插件'),
      el('div', {className: 'batch-tool-actions'},
        modSel,
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs', onClick: () => setAllMods(modSel.value)}, '应用全部'),
      ),
    ),
    el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '原型品质'),
      el('div', {className: 'batch-tool-actions'},
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs is-proto-btn', onClick: () => toggleAllPrototype(true)}, '全原型'),
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs', onClick: () => toggleAllPrototype(false)}, '全常规'),
      ),
    ),
    augSel ? el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '原型天赋'),
      el('div', {className: 'batch-tool-actions'},
        augSel,
        el('button', {type: 'button', className: 'hud-btn hud-btn-xs is-proto-btn', onClick: () => setAllAugmentUid(augSel.value)}, '应用全部'),
      ),
    ) : null,
    hasAnyProto ? el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '原型增强'),
      el('div', {className: 'batch-tool-actions'},
        ...[1, 5, 10].map(lv => el('button', {
          type: 'button', className: 'hud-btn hud-btn-xs is-proto-btn', onClick: () => setAllAugmentLevel(lv),
        }, `Lv.${lv}`)),
      ),
    ) : null,
    el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '武器专精'),
      el('div', {className: 'batch-tool-actions'},
        ...[0, 15, 25, 30].map(lv => el('button', {
          type: 'button', className: 'hud-btn hud-btn-xs', onClick: () => setAllExpertise(lv),
        }, `${lv}级`)),
      ),
    ),
    el('div', {className: 'batch-tool-row'},
      el('span', {className: 'batch-tool-label'}, '词条数值'),
      el('div', {className: 'batch-tool-actions'},
        ...[[1, '100%'], [0.95, '95%'], [0.75, '75%'], [0.5, '50%']].map(([r, lbl]) => el('button', {
          type: 'button', className: 'hud-btn hud-btn-xs', onClick: () => setAllRollRatio(r),
        }, lbl)),
      ),
    ),
  );

  const det = persistentDetails('quick-batch-tools', false,
    el('summary', {}, el('span', {}, '批量设置')),
    body,
  );
  det.classList.add('batch-tools-details');
  container.append(det);
}
