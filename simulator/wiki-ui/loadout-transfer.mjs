import {check, keys, object, Unsupported, version} from '../contracts.mjs';
import {slots, weaponSlots} from '../catalog.mjs';
import {checkEditorRolls} from '../loadout.mjs';
import {applyPrototypeEditors, restorePrototypeEditors} from './prototype-state.mjs';
import {loadCompatibility as defaultCompatibility} from './compatibility.mjs';

const fields = ['schema', 'build', 'id', 'kind', 'active', 'weapons', 'gear', 'watch', 'specialization',
  'specWeaponDamage', 'datasetRevision', 'combatRevision', 'name', 'tags', 'author', 'note'];

// Old files can contain simulation state. Never restore it, even as opaque metadata.
const legacyFields = ['talents', 'talentParameters', 'modifiers', 'extraMechanisms', 'startupUs',
  'team', '_team', 'hostTalents', '_d2bt', 'scenario', 'scene', 'conditions', 'policies', 'actions',
  'target', 'distanceM', 'hitChance', 'headGivenHit', 'outOfCoverRatio', 'mode', 'durationUs', 'seed',
  'windowUs', 'switchUs', 'kills', 'autoReload', 'nearbyEnemies', 'chargeSeconds',
  'life', 'respawn', 'players', 'enemies', 'decoys', 'devices', 'model'];

function sharedCopy(build) {
  return structuredClone(Object.fromEntries(fields.filter(k => build[k] !== undefined).map(k => [k, build[k]])));
}

export function encodeNativeLoadout(build) {
  check(build.kind === 'loadout', '请选择一套装备配装');
  const doc = sharedCopy(build);
  if (build._specWeaponDmg !== undefined) doc.specWeaponDamage = build._specWeaponDmg;
  applyPrototypeEditors(doc, build._prototype);
  normalizeEquipment(doc);
  return doc;
}

function normalizePrototype(config) {
  keys(config, ['attributes', 'ordinaryTalent', 'augment', 'layout'], '原型装备');
  if (config.ordinaryTalent != null) check(typeof config.ordinaryTalent === 'string' && config.ordinaryTalent.length,
    '原型普通天赋 UID 无效');
  object(config.attributes, '原型属性');
  for (const pick of Object.values(config.attributes)) {
    keys(pick, ['attribute', 'pool', 'percentile'], '原型词条');
    check(typeof pick.attribute === 'string' && typeof pick.pool === 'string' &&
      (pick.percentile === undefined || Number.isFinite(pick.percentile) && pick.percentile >= 0 && pick.percentile <= 1),
      '原型词条格式无效');
  }
  if (config.augment != null) {
    const a = config.augment;
    keys(a, ['uid', 'level', 'mode', 'efficiency', 'enabled'], '原型强化');
    check(typeof a.uid === 'string' && Number.isInteger(a.level) && a.level >= 1 && a.level <= 10, '原型强化格式无效');
    delete a.mode;
    delete a.enabled;
    delete a.efficiency;
  }
  if (config.layout != null) {
    const l = config.layout;
    keys(l, ['uid', 'mode', 'targets', 'skipTalent'], '原型示意图');
    check(typeof l.uid === 'string' && l.uid.length > 0 && (l.mode === undefined || ['PvE','PvP'].includes(l.mode)) &&
      (l.skipTalent === undefined || typeof l.skipTalent === 'boolean'),
      '原型示意图格式无效');
    delete l.mode;
    if (l.targets !== undefined) {
      const occupied = new Set();
      for (const [key,index] of Object.entries(object(l.targets, '替换目标'))) {
        check(/^(?:replace|replaceValues):(0|[1-9]\d*)$/.test(key), '示意图步骤无效');
        if (index === 'skip') continue;
        check(Number.isSafeInteger(index) && index >= 0 && !occupied.has(index), '示意图槽位无效或重复');
        occupied.add(index);
      }
    }
  }
}

function checkRolls(rolls, key, path) {
  check(Array.isArray(rolls), path + ' 须为词条数组');
  for (const [i, roll] of rolls.entries()) {
    check(typeof roll?.[key] === 'string' && Number.isFinite(roll.value), path + '.' + i + ' 词条缺失或格式无效');
    keys(roll, [key, 'value'], path + '.' + i);
  }
}

function normalizeEquipment(doc) {
  if (doc.specialization != null) {
    keys(doc.specialization, ['uid', 'talents'], '专长');
    const {uid, talents = []} = doc.specialization;
    check(typeof uid === 'string' && uid.length && Array.isArray(talents) &&
      talents.every(t => typeof t === 'string' && t.length), '专长或节点 UID 无效');
  }
  if (doc.watch != null) object(doc.watch, '手表');
  for (const [kind, allowed] of [['weapons', weaponSlots], ['gear', slots]]) {
    keys(doc[kind], allowed, kind);
    for (const [slot, entry] of Object.entries(doc[kind])) {
      const path = kind + '.' + slot, weapon = kind === 'weapons';
      if (weapon && entry === null) {
        delete doc.weapons[slot];
        continue;
      }
      keys(entry, weapon ? ['uid', 'rolls', 'mods', 'talent', 'prototype', 'quality', 'expertise', 'holstered']
        : ['uid', 'rolls', 'mods', 'talent', 'prototype'], path);
      check(typeof entry.uid === 'string' && entry.uid.length > 0, path + ' 缺少 UID');
      if (entry.talent != null) check(typeof entry.talent === 'string' && entry.talent.length, path + ' 天赋 UID 无效');
      delete entry.holstered;
      if (entry.rolls !== undefined) checkRolls(entry.rolls, weapon ? 'id' : 'rule', path + '.rolls');
      if (entry.mods !== undefined) {
        if (!weapon) checkRolls(entry.mods, 'id', path + '.mods');
        else {
          object(entry.mods, path + ' 武器配件');
          check(Object.values(entry.mods).every(uid => typeof uid === 'string'), path + ' 武器配件 UID 无效');
        }
      }
      if (entry.prototype != null) {
        check(!entry.rolls && !entry.talent, path + ' 原型装备重复指定普通词条或天赋');
        try { normalizePrototype(entry.prototype); }
        catch (error) { throw new TypeError(path + '.prototype · ' + error.message); }
      }
    }
  }
}

export function readNativeLoadout(doc, validate, catalog) {
  keys(doc, [...fields, ...legacyFields], 'Wiki 单配装');
  check(doc.kind === 'loadout', '仅支持单套装备配装');
  version(doc);
  for (const k of ['name', 'author', 'note']) check(doc[k] === undefined || typeof doc[k] === 'string', k + ' 须为文字');
  check(doc.tags === undefined || (Array.isArray(doc.tags) && doc.tags.every(t => typeof t === 'string')), 'tags 须为文字数组');
  if (doc.specWeaponDamage !== undefined) check(typeof doc.specWeaponDamage === 'boolean', '专精开关须为布尔值');
  check(catalog?.combat, '导入配装需要当前装备目录');
  const copy = sharedCopy(doc);
  normalizeEquipment(copy);
  const chest = copy.gear.chest?.uid;
  const result = {};
  // Older exports could contain a withdrawn chest. Keep other slots and never substitute a model.
  if (chest === '40EFA9D56A9ECB1E000395BAEE0D0B53' && !catalog.combat.items[chest]) {
    delete copy.gear.chest;
    result.diagnostics = {ambiguous: [], warnings: [], unmapped: [
      {path: 'gear.chest', value: chest, reason: '原胸甲已移出目录，胸甲栏留空'}
    ]};
  }
  checkEditorRolls(catalog, copy, (path, requested, effective, reason) => {
    result.diagnostics ??= {ambiguous: [], warnings: [], unmapped: []};
    result.diagnostics.warnings.push({path, reason, value: {requested, effective}});
  });
  const build = restorePrototypeEditors(copy);
  // Initialize the editor's own controls before the workbench assigns a color.
  build.talents = [];
  if (build.specWeaponDamage !== undefined) {
    build._specWeaponDmg = build.specWeaponDamage;
    delete build.specWeaponDamage;
  }
  try {
    validate(build);
  } catch (error) {
    // A known but unsupported mechanic remains editable and may be shared as a draft.
    if (error instanceof Unsupported) return {...result, draft: build, reason: error.message};
    throw error;
  }
  return {...result, build};
}

// Native imports and startup never evaluate the external option dictionary.
export async function inspectLoadout(text, {catalog, armorPicker, validate, loadCompatibility = defaultCompatibility}) {
  let data;
  try { data = JSON.parse(text.trim().replace(/^\uFEFF/, '')); }
  catch { throw new TypeError('JSON 格式错误'); }
  if (data && !Array.isArray(data) && typeof data === 'object' &&
      ('kind' in data || 'weapons' in data || 'builds' in data)) {
    const selected = readNativeLoadout(data, validate, catalog);
    return {format: 'Wiki', choices: [{name: data.name || data.id, index: 0}], select: () => selected};
  }
  const failure = () => new TypeError('第三方格式解析失败');
  if (!loadCompatibility) throw new TypeError('当前版本支持 Wiki 导出的单配装 JSON');
  try {
    const compat = await loadCompatibility();
    const choices = compat.listBuilds(data);
    if (!choices.length) throw failure();
    let mapper;
    return {format: 'Division2BuildTool', choices, select(index) {
      let ir;
      try {
        mapper ??= compat.createMapper(catalog, armorPicker);
        ir = compat.decodeBuild(data, index);
      } catch { throw failure(); }
      const result = mapper.importBuild(ir);
      const editable = result.build ?? result.draft;
      if (!editable) throw failure();
      const doc = encodeNativeLoadout(editable);
      // Only an empty conversion is preview-only. Every equipped candidate must pass
      // the same slot checks, including drafts rejected by the compatibility probe.
      if (result.draft && !doc.weapons[doc.active ?? 'primary']) {
        const reason = result.diagnostics.warnings.find(w => w.reason.includes('未通过校验'))?.value
          ?? '没有可参与计算的武器';
        return {draft: restorePrototypeEditors(doc), diagnostics: result.diagnostics, reason};
      }
      const selected = readNativeLoadout(doc, validate, catalog);
      result.diagnostics.warnings.push(...(selected.diagnostics?.warnings ?? []));
      return {...selected, diagnostics: result.diagnostics};
    }};
  } catch { throw failure(); }
}
