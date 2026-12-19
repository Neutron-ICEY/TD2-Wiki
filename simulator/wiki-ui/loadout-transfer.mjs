import {check, keys, object, Unsupported, version} from '../contracts.mjs';
import {slots, weaponSlots} from '../catalog.mjs';
import {applyPrototypeEditors, restorePrototypeEditors} from './prototype-state.mjs';
import {TALENT_INLINE_PARAMS} from './ui-helpers.mjs';
import {loadCompatibility as defaultCompatibility} from './compatibility.mjs';

const fields = ['schema', 'build', 'id', 'kind', 'active', 'weapons', 'gear', 'watch', 'specialization',
  'talents', 'modifiers', 'extraMechanisms', 'startupUs', 'datasetRevision', 'combatRevision',
  'name', 'tags', 'author', 'note', 'talentParameters'];

// Keep the player's choices. prepareBuild() also applies effective combat policies and is for validation only.
export function encodeNativeLoadout(build) {
  check(build.kind === 'loadout', '请选择一套装备配装');
  const doc = structuredClone(Object.fromEntries(fields.filter(k => build[k] !== undefined).map(k => [k, build[k]])));
  if (build._specWeaponDmg !== undefined) doc.specWeaponDamage = build._specWeaponDmg;
  if (build._team !== undefined) {
    doc.team = build._team.map(({startUs, endUs, ...effect}) => structuredClone(effect));
    checkTeam(doc.team);
  }
  applyPrototypeEditors(doc, build._prototype);
  for (const entry of [...Object.values(doc.weapons), ...Object.values(doc.gear)]) {
    if (entry?.prototype) checkPrototype(entry.prototype);
  }
  return doc;
}

function checkTeam(team) {
  check(Array.isArray(team) && team.length <= 32, '队友效果列表无效');
  for (const effect of team) {
    keys(effect, ['source','uid','recipient','chest','backpack','hitDistanceM'], '配装队友效果');
    check(typeof effect.uid === 'string' && typeof effect.source === 'string' && effect.source.length > 0 &&
      ['player','target'].includes(effect.recipient) &&
      (effect.chest === undefined || typeof effect.chest === 'boolean') &&
      (effect.backpack === undefined || typeof effect.backpack === 'boolean') &&
      (effect.hitDistanceM === undefined || Number.isFinite(effect.hitDistanceM) && effect.hitDistanceM >= 0),
      '配装队友效果无效');
  }
}

function checkPrototype(config) {
  keys(config, ['attributes', 'ordinaryTalent', 'augment', 'layout'], '原型装备');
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
    check(typeof a.uid === 'string' && Number.isInteger(a.level) && a.level >= 1 && a.level <= 10 &&
      (a.enabled === undefined || typeof a.enabled === 'boolean') &&
      (a.efficiency === undefined || Number.isFinite(a.efficiency)), '原型强化格式无效');
  }
  if (config.layout != null) {
    const l = config.layout;
    keys(l, ['uid', 'mode', 'targets', 'skipTalent'], '原型示意图');
    check(typeof l.uid === 'string' && l.uid.length > 0 && (l.mode === undefined || ['PvE','PvP'].includes(l.mode)) &&
      (l.skipTalent === undefined || typeof l.skipTalent === 'boolean'),
      '原型示意图格式无效');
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

export function readNativeLoadout(doc, validate) {
  keys(doc, [...fields, 'specWeaponDamage', 'team'], 'Wiki 单配装');
  check(doc.kind === 'loadout', '仅支持单套装备配装');
  version(doc);
  for (const k of ['name', 'author', 'note']) check(doc[k] === undefined || typeof doc[k] === 'string', k + ' 须为文字');
  check(doc.tags === undefined || (Array.isArray(doc.tags) && doc.tags.every(t => typeof t === 'string')), 'tags 须为文字数组');
  if (doc.specWeaponDamage !== undefined) check(typeof doc.specWeaponDamage === 'boolean', '专精开关须为布尔值');
  if (doc.talents !== undefined) check(Array.isArray(doc.talents) &&
    doc.talents.every(t => t && typeof t.uid === 'string' && typeof t.mode === 'string') &&
    new Set(doc.talents.map(t => t.uid)).size === doc.talents.length, '天赋策略格式无效或重复');
  if (doc.talentParameters !== undefined) {
    keys(doc.talentParameters, Object.keys(TALENT_INLINE_PARAMS), '天赋参数');
    for (const [k, v] of Object.entries(doc.talentParameters)) {
      const {min, max} = TALENT_INLINE_PARAMS[k];
      check(Number.isFinite(v) && v >= min && v <= max, '天赋参数超出范围');
    }
  }
  for (const [kind, allowed] of [['weapons', weaponSlots], ['gear', slots]]) {
    keys(doc[kind], allowed, kind);
    for (const entry of Object.values(doc[kind])) {
      keys(entry, kind === 'weapons' ? ['uid', 'rolls', 'mods', 'talent', 'prototype', 'quality', 'expertise', 'holstered']
        : ['uid', 'rolls', 'mods', 'talent', 'prototype'], kind);
      check(typeof entry.uid === 'string' && entry.uid.length > 0, '装备缺少 UID');
      if (entry.holstered !== undefined) check(typeof entry.holstered === 'boolean', '武器携带状态无效');
      if (entry.rolls !== undefined) check(Array.isArray(entry.rolls) && entry.rolls.every(r =>
        r && typeof r[kind === 'weapons' ? 'id' : 'rule'] === 'string' && Number.isFinite(r.value)), '词条格式无效');
      if (entry.mods !== undefined) {
        if (kind === 'gear') check(Array.isArray(entry.mods) && entry.mods.every(m =>
          m && typeof m.id === 'string' && Number.isFinite(m.value)), '防具插件格式无效');
        else {
          object(entry.mods, '武器配件');
          check(Object.values(entry.mods).every(uid => typeof uid === 'string'), '武器配件 UID 无效');
        }
      }
      if (entry.prototype != null) {
        check(!entry.rolls && !entry.talent, '原型装备重复指定普通词条或天赋');
        checkPrototype(entry.prototype);
      }
    }
  }
  if (doc.team !== undefined) checkTeam(doc.team);
  const build = restorePrototypeEditors(structuredClone(doc));
  if (build.team !== undefined) {
    build._team = build.team;
    delete build.team;
  }
  if (build.specWeaponDamage !== undefined) {
    build._specWeaponDmg = build.specWeaponDamage;
    delete build.specWeaponDamage;
  }
  try {
    validate(build);
  } catch (error) {
    // A known but unsupported mechanic remains editable and may be shared as a draft.
    if (error instanceof Unsupported) return {draft: build, reason: error.message};
    throw error;
  }
  return {build};
}

// Native imports and startup never evaluate the external option dictionary.
export async function inspectLoadout(text, {catalog, armorPicker, validate, loadCompatibility = defaultCompatibility}) {
  let data;
  try { data = JSON.parse(text.trim().replace(/^\uFEFF/, '')); }
  catch { throw new TypeError('JSON 格式错误'); }
  if (data && !Array.isArray(data) && typeof data === 'object' &&
      ('kind' in data || 'weapons' in data || 'builds' in data)) {
    const selected = readNativeLoadout(data, validate);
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
      try {
        mapper ??= compat.createMapper(catalog, armorPicker);
        const ir = compat.decodeBuild(data, index);
        const result = mapper.importBuild(ir);
        const editable = result.build ?? result.draft;
        if (!editable) throw failure();
        delete editable._d2bt;
        if (ir.note) editable.note = ir.note;
        if (result.build) {
          try { validate(editable); }
          catch (error) {
            if (!(error instanceof Unsupported)) throw error;
            return {draft: editable, diagnostics: result.diagnostics, reason: error.message};
          }
        }
        if (result.draft) result.reason = result.diagnostics.warnings.find(w => w.reason.includes('未通过校验'))?.value
          ?? '没有可参与计算的武器';
        return result;
      } catch { throw failure(); }
    }};
  } catch { throw failure(); }
}
