import {slotWeaponModel} from './prototype-state.mjs';
import {grantOptions} from '../catalog.mjs';
import {describeTalent, weaponSupport} from '../mechanisms.mjs';
import {attributeStep, inputValue, MAX_RELOAD_ENEMIES} from '../numeric.mjs';

export const FIXED_SEED = 91;
export const FIXED_DURATION_US = 60_000_000;

export const SERIES_COLORS = Array.from({length: 8}, (_, i) => 'var(--series-' + i + ')');

/** Game-native attribute/quality color presets for build cards & charts (bound to each build, not its slot index). */
export const BUILD_COLOR_PRESETS = [
  {key: 'red',        label: '武器红',   value: 'var(--td2-core-red)'},
  {key: 'blue',       label: '装甲蓝',   value: 'var(--td2-core-blue)'},
  {key: 'yellow',     label: '技能黄',   value: 'var(--td2-core-yellow)'},
  {key: 'proto',      label: '原型紫',   value: 'var(--td2-proto)'},
  {key: 'gear_set',   label: '装备组绿', value: 'var(--td2-gear-set)'},
  {key: 'shd',        label: 'SHD橙',    value: 'var(--td2-orange)'},
  {key: 'white_tusk', label: '白牙银',   value: 'var(--td2-white-tusk)'},
];

export function buildColorValue(build, fallbackIndex = 0) {
  const key = build?._color;
  const preset = BUILD_COLOR_PRESETS.find(p => p.key === key)
    ?? BUILD_COLOR_PRESETS[fallbackIndex % BUILD_COLOR_PRESETS.length];
  return preset.value;
}

export function ensureBuildColors(builds) {
  const used = new Set();
  for (const b of builds) {
    if (b._color && BUILD_COLOR_PRESETS.some(p => p.key === b._color)) used.add(b._color);
    else delete b._color;
  }
  for (const b of builds) {
    if (b._color) continue;
    const free = BUILD_COLOR_PRESETS.find(p => !used.has(p.key)) ?? BUILD_COLOR_PRESETS[0];
    b._color = free.key;
    used.add(free.key);
  }
}

export const WEAPON_SLOT_NAMES = {primary: '主武器', secondary: '副武器', sidearm: '随身武器'};

export const CATEGORY_NAMES = {
  AssaultRifle: '突击步枪',
  SubMachinegun: '冲锋枪',
  LightMachinegun: '轻机枪',
  Rifle: '步枪',
  SniperRifle: '射手步枪',
  Shotgun: '霰弹枪',
  Pistol: '手枪',
  SignatureWeapon: '特有武器',
};

export const QUALITY_NAMES = {
  high_end: '顶级',
  named: '具名',
  prototype: '原型',
  gear_set: '装备组',
  exotic: '奇特',
  signature: '特有',
};

export const STAT_LABELS = {
  volley: '面板齐射伤害',
  weaponDamage: '武器伤害',
  typeDamage: '武器类别伤害',
  talentDamage: '武器天赋武伤',
  gearTalentDamage: '总武器伤害',
  amplifiedDamage: '独立增伤',
  typeFlat: '基础平坦伤害',
  criticalChance: '暴击机率',
  capBonus: '暴击率上限',
  criticalDamage: '暴击伤害',
  headFlat: '爆头伤害',
  headMod: '爆头伤害倍率',
  rpmBonus: '射速',
  magazineFlat: '子弹',
  magazineBonus: '弹匣容量',
  reloadSpeed: '装弹速度',
  reloadFlatMs: '装弹时间减免',
  rangeFlatM: '射程增量',
  rangeBonus: '有效射程',
  healthDamage: '生命值伤害',
  armorDamage: '对装甲的伤害',
  outOfCoverDamage: '对离开掩体目标的伤害',
  skillTier: '技能分阶',
  recoilBonus: '稳定度',
  spreadBonus: '准确度',
  switchSpeedBonus: '切换速度',
  augmentEfficiency: '强化效率',
};

export const SOURCE_LABELS = {
  weapon: '武器直击',
  echo: '回声额外伤害',
  plague: '鼠疫周期伤害',afterburn:'后燃',
  negotiator: '谈判者标记转移',
  'binary-explosion': '无情引爆范围伤害',
  'offensive-primers': '饥饿之人攻击基底',
};

export const WEAPON_SOCKET_NAMES = {
  OpticsSocket: '光学仪器', UnderbarrelSocket: '下枪管', MuzzleSocket: '枪口', MagazineSocket: '弹匣',
};

export const SPEC_NAME_MAP = {
  demolitionist: '爆破专家',
  survivalist: '生存专家',
  gunner: '重机枪手',
  technician: '技师',
  sharpshooter: '精准射手',
  flamethrower: '烈焰之墙',
};

/** Non-DPS talents (status-only, healing, repair, utility, pure handling) shown by name only and skipped in DPS calc. */
export const NON_DPS_ADAPTERS = new Set([
  'plague',       // 正式 Wiki 排除实战差异较大的瘟疫叠层、跳伤与传播；研究工作台保留原机制。
  'preservation', // 维护保存（击杀修甲）
  'reformation',  // 改革（爆头技能修复）
  'spike',        // 刺击（爆头技能伤害）
  'caduceus',     // 双蛇杖（暴击修甲）
  'protector',    // 守护者（蓝甲来源，与威吓解耦）
  'stabilize',    // 稳定之手（纯准确/稳定）
  // 以下只给目标施加状态或修甲上限，不改武器伤害、射速、装弹、弹容与暴击；
  // 依赖这些状态的增伤天赋启用时已由 CONDITIONAL_TALENT_ENV 自动满足条件。
  'actumEst',     // 谢幕（电击弹施加电击）
  'trauma',       // 创伤（命中施加出血/致盲）
  'headConfuse',  // 雪中送乱（爆头施加混乱）
  'ridgeway',     // 嗜血先锋（近距命中施加出血）
  'hotshotChest', // 英勇无畏（只提高连续爆头的装甲奖励上限）
]);

/** Environment flags auto-satisfied whenever a conditional DPS talent is enabled (turned off simply disables the talent). */
export const CONDITIONAL_TALENT_ENV = {
  technophobia: {targetFlag: 'mechanical', onVal: true},
  behind:       {targetFlag: 'aimsAtPlayer', onVal: false},
  streamline:   {condKey: 'skillsOnCooldown', onVal: false},
  intimidate:   {condKey: 'bonusArmor', onVal: 1},
  composure:    {condKey: 'cover', onVal: true},
  overwatch:    {condKey: 'cover', onVal: true},
  braced:       {condKey: 'cover', onVal: true},
  alejandro:    {condKey: 'cover', onVal: true},
  future:       {condKey: 'armor', onVal: 1},
  companion:    {condKey: 'skillObjectDistanceM', onVal: 2},
  spotter:      {condKey: 'pulse', onVal: true},
  flatline:     {condKey: 'pulse', onVal: true},
  sadist:       {condKey: 'bleed', onVal: true},
  ignited:      {condKey: 'burn', onVal: true},
  eyeless:      {condKey: 'blind', onVal: true},
  thunder:      {condKey: 'shock', onVal: true},
  immobilize:   {condKey: 'ensnare', onVal: true},
  addle:        {condKey: 'confuse', onVal: true},
  statusDamage: {condKey: 'status', onVal: true},
};

/** Numeric-parameter DPS talents (shown alongside their single enable toggle). */
export const TALENT_INLINE_PARAMS = {
  chatterbox: {label: '装填时附近敌人数', condKey: 'nearbyEnemies', min: 0, max: MAX_RELOAD_ENEMIES, step: 1, defaultVal: 3},
  charge:     {label: '蓄力时间（秒）', condKey: 'chargeSeconds', min: 0, max: 3, step: 0.25, defaultVal: 2},
};

const SPEC_CAT_TOKEN = {
  AssaultRifle: 'ar_dmg',
  SubMachinegun: 'smg_dmg',
  LightMachinegun: 'lmg_dmg',
  Rifle: 'rifle_dmg',
  SniperRifle: 'marksman_dmg',
  Shotgun: 'shotgun_dmg',
  Pistol: 'sidearm_damage',
};

export function isSpecWeaponDamageNode(nativeName) {
  return /_(ar_dmg|smg_dmg|lmg_dmg|rifle_dmg|marksman_dmg|shotgun_dmg|sidearm_damage|signature)_tier\d+$/i.test(nativeName ?? '');
}

export function findSpecWeaponTier3(catalog, specUid, weaponCategory) {
  const token = SPEC_CAT_TOKEN[weaponCategory];
  if (!token || !specUid) return null;
  const ids = catalog.combat.grants[specUid]?.specialization ?? [];
  const suffix = `_${token}_tier3`;
  return ids.find(u => (catalog.combat.talents[u]?.native ?? '').toLowerCase().endsWith(suffix)) ?? null;
}

/** Keep specialization weapon-category +15% node synchronized with the build's active weapon category. */
export function syncSpecWeaponNode(catalog, build) {
  if (!build?.specialization?.uid) return;
  const specUid = build.specialization.uid;
  const activeWeapon = slotWeaponModel(catalog, build);
  const current = build.specialization.talents ?? [];
  const hasAnyWeaponDmg = current.some(u => isSpecWeaponDamageNode(catalog.combat.talents[u]?.native));
  const enabled = build._specWeaponDmg ?? hasAnyWeaponDmg;
  const nonWeapon = current.filter(u => !isSpecWeaponDamageNode(catalog.combat.talents[u]?.native));
  if (enabled && activeWeapon) {
    const t3 = findSpecWeaponTier3(catalog, specUid, activeWeapon.category);
    if (t3) nonWeapon.push(t3);
  }
  build.specialization.talents = nonWeapon;
}

/** Extra player-configurable stat overrides (positive or negative). */
export const EXTRA_OVERRIDE_DEFS = [
  {stat: 'weaponDamage',     label: '武器伤害 (%)',       scope: 'weapon'},
  {stat: 'gearTalentDamage', label: '总武器伤害 (%)',     scope: 'weapon'},
  {stat: 'amplifiedDamage',  label: '独立增伤 (%)',       scope: 'weapon', highlight: true},
  {stat: 'criticalChance',   label: '暴击机率 (%)',       scope: 'weapon'},
  {stat: 'criticalDamage',   label: '暴击伤害 (%)',       scope: 'weapon'},
  {stat: 'headFlat',         label: '爆头伤害 (%)',       scope: 'weapon'},
  {stat: 'outOfCoverDamage', label: '对离开掩体目标的伤害 (%)', scope: 'target'},
  {stat: 'armorDamage',      label: '对装甲的伤害 (%)',     scope: 'target'},
  {stat: 'healthDamage',     label: '生命值伤害 (%)',       scope: 'target'},
  {stat: 'rpmBonus',         label: '射速 (%)',           scope: 'weapon'},
  {stat: 'augmentEfficiency',label: '强化效率 (%)',       scope: 'weapon'},
  {stat: 'magazineBonus',    label: '弹匣容量 (%)',       scope: 'weapon'},
];

export const ATTRIBUTE_GROUPS = [
  {id: 'weaponDamage',      title: '武器伤害',             stats: ['weaponDamage', 'typeDamage', 'talentDamage', 'typeFlat']},
  {id: 'totalWeaponDamage', title: '总武器伤害',           stats: ['gearTalentDamage']},
  {id: 'amplifiedDamage',   title: '独立增伤',             stats: ['amplifiedDamage']},
  {id: 'chc',               title: '暴击机率',             stats: ['criticalChance', 'capBonus']},
  {id: 'chd',      title: '暴击伤害',         stats: ['criticalDamage']},
  {id: 'hsd',      title: '爆头伤害',         stats: ['headFlat', 'headMod']},
  {id: 'ooc',      title: '对离开掩体目标的伤害', stats: ['outOfCoverDamage']},
  {id: 'armor',    title: '对装甲的伤害',         stats: ['armorDamage']},
  {id: 'health',   title: '生命值伤害',           stats: ['healthDamage']},
  {id: 'rpm',      title: '射速',                 stats: ['rpmBonus']},
  {id: 'magazine', title: '弹匣容量',             stats: ['magazineBonus', 'magazineFlat']},
  {id: 'reload',   title: '装弹速度',             stats: ['reloadSpeed', 'reloadFlatMs']},
  {id: 'accuracy', title: '准确度',           stats: ['spreadBonus']},
  {id: 'stability',title: '稳定度',           stats: ['recoilBonus']},
  {id: 'switch',   title: '切换速度',         stats: ['switchSpeedBonus']},
  {id: 'range',    title: '有效射程',         stats: ['rangeBonus', 'rangeFlatM']},
  {id: 'augment',  title: '强化效率',         stats: ['augmentEfficiency']},
  {id: 'other',    title: '其他属性',         stats: ['skillTier'], collapsed: true},
];

export function isNonDpsTalent(def) {
  if (!def) return true;
  if (!def.adapter) return true;
  return NON_DPS_ADAPTERS.has(def.adapter);
}

export function el(tag, props = {}, ...children) {
  if (tag === 'img' && props.src?.startsWith('/assets/')) {
    props = {...props, src: assetUrl(props.src.slice(1))};
  }
  const node = document.createElement(tag);
  if (typeof props === 'string') {
    node.textContent = props;
  } else if (props && typeof props === 'object') {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = String(v);
      else if (k === 'style' && typeof v === 'object') {
        for (const [prop, value] of Object.entries(v)) {
          if (prop.startsWith('--')) node.style.setProperty(prop, value);
          else node.style[prop] = value;
        }
      }
      else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k in node && k !== 'list' && k !== 'role') node[k] = v;
      else node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const ch of children.flat()) {
    if (ch === undefined || ch === null || ch === false) continue;
    node.append(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
  }
  return node;
}

export function badge(text, variant = '', title = null) {
  return el('span', {className: 'td2-calculator-tag' + (variant ? ' badge-' + variant : ''), title}, text);
}

export function setRangeValue(slider, value) {
  slider.value = value;
  const span = Number(slider.max) - Number(slider.min);
  const fraction = span > 0 ? (Number(slider.value) - Number(slider.min)) / span : 0;
  slider.style.setProperty('--range-fill', (100 * fraction) + '%');
}

export function rangeControl(props) {
  const slider = el('input', {type: 'range', ...props, className: 'td2-range'});
  setRangeValue(slider, props.value);
  slider.addEventListener('input', () => setRangeValue(slider, slider.value));
  return slider;
}

// Only commit completed edits. A paired slider or map drag may change the fallback during focus.
export function numberInput({value, min, max, step, ...props}, change) {
  const current = typeof value === 'function' ? value : () => value;
  const input = el('input', {type: 'number', min, max, step, value: current(), ...props});
  // Free decimal fields retain their precision and still support native arrow keys.
  function updateStep() {
    const [mantissa, exponent = 0] = input.value.split(/e/i);
    const digits = (mantissa.split('.')[1]?.length ?? 0) - Number(exponent);
    input.step = digits > 0 ? '1e-' + digits : '1';
  }
  if (!step) {
    updateStep();
    input.addEventListener('input', updateStep);
  }
  input.addEventListener('change', () => {
    const previous = current();
    const next = Number.isFinite(input.valueAsNumber)
      ? inputValue(input.valueAsNumber, {min, max, step}) : previous;
    input.value = next;
    if (!step) updateStep();
    if (next === previous) return;
    if (typeof value !== 'function') value = next;
    change(next);
  });
  return input;
}

export function numberRange({label, numberLabel = label + '数值', value, min, max, step, disabled, style}, change) {
  const number = numberInput({'aria-label': numberLabel, min, max, step, value: () => value, disabled, style},
    next => { setRangeValue(slider, next); update(next); });
  function update(next) {
    value = next;
    number.value = next;
    change(next);
  }
  const slider = rangeControl({'aria-label': label, min, max, step, value, disabled,
    onInput: () => update(slider.valueAsNumber)});
  return [number, slider];
}

export function editorChoice(control, icon) {
  return el('div', {className: 'editor-choice'},
    icon ? el('img', {src: icon, alt: ''}) : null, control);
}

export function rollIconKey(isWeapon, isCore, color) {
  if (isWeapon) return isCore ? 'core:weapon' : 'weapon:minor';
  return color ? (isCore ? 'state:' : 'core:') + color : 'row:minor';
}

export function editorRow(controls, ...details) {
  return el('div', {className: 'roll-editor-row'}, el('div', {className: 'roll-editor-top'}, ...controls), ...details);
}

export function equipmentRollEditor({select, icon, label, range, min, max, value, step, fixed, setValue}) {
  const [number, slider] = numberRange({label, min, max, value, step, disabled: fixed}, setValue);
  return editorRow([editorChoice(select, icon), number],
    fixed ? null : slider,
    el('div', {className: 'roll-range-meta'},
      el('span', {}, fixed ? `${label}（固定）` : label),
      el('span', {}, range)));
}

export function talentSlot(label, content, note, tag) {
  return el('div', {className: 'roll-editor-row talent-slot'},
    el('div', {className: 'row-inline editor-row-label'}, el('span', {className: 'field-label'}, label), tag),
    content, note ? el('div', {className: 'muted'}, note) : null);
}

export function socketField(label, content, tag) {
  return el('div', {className: 'field socket-field'}, el('label', {}, label, tag), content);
}

const unitSuffix = {Seconds: 's', HPPerSecond: '/s'};
const rounding = {Ceiling: [0, 1, 'ceil'], Floor: [0, 1, 'floor'], Nearest: [0, 1, 'halfExpand'],
  NearestHalf: [1, 5, 'halfExpand'], NearestTenth: [1, 1, 'halfExpand']};
const numberFormats = new Map();

function roundedValue(value, style, digits, increment, mode) {
  const key = [style, digits, increment, mode].join('/');
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat('en-US', {style, useGrouping: false,
      minimumFractionDigits: digits, maximumFractionDigits: digits, roundingIncrement: increment, roundingMode: mode});
    numberFormats.set(key, format);
  }
  return Number(format.format(value).replace('%', ''));
}

/** Match native_attributes.display_roll: apply the native increment before the displayed decimal precision. */
export function formatEquipmentAttribute(db, uid, raw) {
  if (!Number.isFinite(raw)) return '—';
  const {bonus, unit, decimals, rounding: mode, key} = db.attributes[uid];
  const style = bonus === 'Percentage' ? 'percent' : 'decimal';
  const value = rounding[mode] ? roundedValue(roundedValue(raw, style, ...rounding[mode]), 'decimal', decimals, 1, 'halfEven')
    : roundedValue(raw, style, decimals, 1, 'halfEven');
  if (unit === 'Seconds' && value === 0 && raw !== 0) {
    return raw.toLocaleString('zh-CN', {maximumSignificantDigits: 7}) + unitSuffix.Seconds;
  }
  return value.toLocaleString('zh-CN', {minimumFractionDigits: key === 'SkillPowerFlatBonus' ? decimals : 0, maximumFractionDigits: decimals}) + (bonus === 'Percentage' ? '%' : unitSuffix[unit] ?? '');
}

export function prototypeRollValues(db, uid, range) {
  const def = db.attributes[uid];
  const display = raw => Number(formatEquipmentAttribute(db, uid, raw).replaceAll(',', '').replace(/[^0-9.+-]/g, ''));
  const min = display(range.min), max = display(range.max), step = attributeStep(def);
  function percentile(requested) {
    const value = inputValue(requested, {min, max, step});
    if (value >= max) return 1;
    if (value <= min) return 0;
    // Interpolation rounds to float32. Stay inside a one-sided display interval
    // so e.g. an entered 12% cannot reopen as ceil(12.000001) = 13%.
    const bias = def.rounding === 'Ceiling' ? -1 : def.rounding === 'Floor' ? 1 : 0;
    const raw = (value + bias * Math.abs(value) * 2 ** -22) / (def.bonus === 'Percentage' ? 100 : 1);
    return Math.max(0, Math.min(1, (raw - range.min) / (range.max - range.min)));
  }
  return {min, max, step, display, percentile};
}

export function fmt(n, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  if (typeof n !== 'number') return String(n);
  return n.toLocaleString('zh-CN', {maximumFractionDigits: digits, minimumFractionDigits: digits});
}

export function fmtCompact(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const abs = Math.abs(n);
  const units = [
    [1e15, 'P'],
    [1e12, 'T'],
    [1e9, 'G'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [div, suffix] of units) {
    if (abs >= div) {
      const v = n / div;
      const digits = Math.abs(v) >= 100 ? 1 : 2;
      return v.toFixed(digits) + suffix;
    }
  }
  return Math.round(n).toLocaleString('zh-CN');
}

export function fmtPct(ratio, digits = 1) {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) return '—';
  return (ratio * 100).toFixed(digits) + '%';
}

export function tsec(us) {
  if (us === null || us === undefined) return '—';
  const s = us / 1e6;
  return (Number.isInteger(s) ? s.toString() : s.toFixed(2).replace(/0$/, '')) + 's';
}

export function stripHtml(s) {
  return String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

export function fillTalentParameters(text, display) {
  return (text ?? '').replace(/\{(\d+)\}/g, (match, index) => display?.[index] ?? match);
}

const RICH_COLOR_CLASS = {
  orange: 'proto-hl-orange',
  legendary_orange: 'proto-hl-orange',
  yellow: 'proto-hl-yellow',
  blue: 'proto-hl-blue',
  light_blue: 'proto-hl-blue',
  red: 'proto-hl-red',
  white: 'proto-hl-white',
};

function appendRichSegment(parent, text, className = null) {
  const cleaned = String(text ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  const parts = cleaned.split(/\r?\n/);
  parts.forEach((part, idx) => {
    if (idx > 0) parent.append(document.createElement('br'));
    if (!part) return;
    parent.append(className ? el('span', {className}, part) : document.createTextNode(part));
  });
}

/** Render native game rich text (<color name="...">...</color> and line breaks) into safe DOM nodes. */
export function renderRichText(rawText, params = null) {
  if (!rawText) return '';
  let text = String(rawText);
  if (Array.isArray(params)) {
    text = text.replace(/\{(\d+)\}/g, (m, idxStr) => {
      const p = params[Number(idxStr)];
      if (!p) return m;
      return p.display ?? String(p.raw ?? m);
    });
  }
  const frag = document.createDocumentFragment();
  const re = /<color\s+name="([^">]+)"?>([\s\S]*?)<\/color>/gi;
  let last = 0;
  let match;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) appendRichSegment(frag, text.slice(last, match.index));
    const norm = match[1].trim().toLowerCase().replace(/\s+/g, '_');
    const cls = RICH_COLOR_CLASS[norm] ?? 'proto-hl-orange';
    appendRichSegment(frag, match[2], cls);
    last = re.lastIndex;
  }
  if (last < text.length) appendRichSegment(frag, text.slice(last));
  return frag;
}

export function formatTalentTooltip(catalog, def) {
  return stripHtml(fillTalentParameters(def.tooltip, catalog.talentDisplay?.[def.uid]));
}

export function renderTalentTooltip(catalog, def) {
  const raw = fillTalentParameters(def.tooltip, catalog.talentDisplay?.[def.uid]);
  return raw ? renderRichText(raw) : '';
}

export function isNamedItemTalent(catalog, uid, itemUid, quality) {
  const talent = catalog.combat.talents[uid];
  if (!talent) return false;
  if (talent.native?.endsWith('_perfect') || talent.name.startsWith('完美')) return true;
  const named = catalog.combat.items[itemUid]?.rule?.id.startsWith('named:') ||
    catalog.weapons.some(w => w.uid === itemUid && w.kind === 'named');
  return named && grantOptions(catalog, itemUid, quality).fixed.includes(uid);
}

export function weaponQualityKey(w) {
  if (!w) return 'high_end';
  if (w.kind === 'exotic' || w.kind === 'signature') return 'exotic';
  if (w.kind === 'named') return 'named';
  return 'high_end';
}

export function gearQualityKey(item, set) {
  if (!item) return 'high_end';
  if (item.quality === 'Exotic') return 'exotic';
  if (item.quality === 'GearSet' || set?.quality === 'GearSet') return 'gear_set';
  if (item.rule?.id?.startsWith('named:')) return 'named';
  return 'high_end';
}

import {assetUrl} from './platform.mjs';
export {assetUrl};

export function gearIconUrl(manifest, item) {
  if (!manifest || !item) return null;
  if (item.quality === 'Exotic') return null;
  return assetUrl(manifest.sets?.[item.wikiId]);
}

export function uiIconUrl(manifest, key) {
  return assetUrl(manifest?.ui?.[key]);
}

export function talentIconUrl(manifest, uid, name, protoIconFallback = null) {
  const u = uid ? String(uid).toUpperCase() : null;
  if (u && Object.hasOwn(manifest?.talents ?? {}, u)) return assetUrl(manifest.talents[u]);
  if (name && manifest?.talentsByName?.[name]) return assetUrl(manifest.talentsByName[name]);
  if (protoIconFallback) return protoIconFallback;
  return uiIconUrl(manifest, 'row:talent');
}

export function specDisplayName(catalog, specUid) {
  const ids = catalog.combat.grants[specUid]?.specialization ?? [];
  const joined = ids.map(u => catalog.combat.talents[u]?.source ?? '').join(' ');
  const m = joined.match(/specialization_bonus_(demolitionist|survivalist|gunner|technician|sharpshooter|flamethrower)_signature/i);
  return m ? (SPEC_NAME_MAP[m[1].toLowerCase()] ?? specUid) : specUid;
}

/** Precompute support status for all gear items. Unadapted fixed talents can now be auto-disabled via mode:'off'. */
export function computeGearSupport(catalog) {
  const db = catalog.combat;
  const map = new Map();
  for (const [uid, item] of Object.entries(db.items)) {
    const fixed = grantOptions(catalog, uid, item.quality).fixed;
    const unadaptedFixed = [];
    for (const tid of fixed) {
      const def = describeTalent(catalog, tid);
      if (!def.adapter) unadaptedFixed.push({uid: tid, name: def.name});
    }
    const set = db.sets[item.wikiId];
    if (set?.quality === 'GearSet' && (item.slot === 'chest' || item.slot === 'backpack')) {
      for (const eff of set.effects) {
        if (eff.slot === item.slot && eff.value == null) {
          const tid = eff.id.split('_').at(-1).toUpperCase();
          if (db.talents[tid] && !describeTalent(catalog, tid).adapter) {
            unadaptedFixed.push({uid: tid, name: eff.name});
          }
        }
      }
    }
    map.set(uid, {
      supported: true, // Thanks to mode:'off' fix, items remain equippable for attributes/brand bonuses
      hasUnadaptedTalent: unadaptedFixed.length > 0,
      unadaptedFixed,
      fixed,
    });
  }
  return map;
}

export function computeWeaponSupport(catalog) {
  const map = new Map();
  for (const w of catalog.weapons) {
    map.set(w.uid, weaponSupport(catalog, w));
  }
  return map;
}

const attributeColors = {Offensive: 'red', Defensive: 'blue', Support: 'yellow'};
export function attributeColor(db, uid) {
  return attributeColors[db?.attributes[uid]?.categories[0]];
}
