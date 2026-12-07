// Shared data and wire contracts. All time fields ending in Us use integer microseconds.
import {BUILD} from './data-build.mjs';
export {BUILD};
export const SCHEMA = 1;
export const RULESET = 'ordinary-pve-1';
export const COMBAT_RULESET = 'combat-pve-6';
export const EVIDENCE = Object.freeze({
  native: 'native-formula', current: 'current-behavior', historical: 'historical-support',
  policy: 'simulation-assumption', unknown: 'unresolved', future: 'unimplemented',
});

export class Unsupported extends Error {
  constructor(reasons) {
    super('Unsupported: ' + reasons.join(', '));
    this.name = 'Unsupported';
    this.reasons = [...reasons];
  }
}

export function check(test, message) {
  if (!test) throw new TypeError(message);
}

export function object(value, name) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), name + ' must be an object');
  return value;
}

export function keys(value, allowed, name) {
  object(value, name);
  const extra = Object.keys(value).filter(k => !allowed.includes(k));
  check(extra.length === 0, name + ' unrecognized fields: ' + extra.join(', '));
}

export function number(value, name, min = -Infinity, max = Infinity) {
  check(Number.isFinite(value) && value >= min && value <= max, 'Invalid ' + name);
  return value;
}

export function integer(value, name, min = 0, max = Number.MAX_SAFE_INTEGER) {
  check(Number.isSafeInteger(value), 'Expected integer ' + name);
  return number(value, name, min, max);
}

export function label(value, name) {
  check(typeof value === 'string' && value.length > 0, 'Missing ' + name);
  return value;
}

export function optional(value, fallback) {
  return value === undefined ? fallback : value;
}

// A stable replay identifier for JSON configuration, independent of object key order.
// Dataset integrity uses SHA-256 separately.
export function configRevision(value) {
  const json = JSON.stringify(value, (_key,v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(json)) hash = BigInt.asUintN(64,(hash ^ BigInt(byte))*0x100000001b3n);
  return hash.toString(16).padStart(16,'0');
}

export function version(spec) {
  object(spec, 'spec');
  check(spec.schema === SCHEMA && spec.build === BUILD, 'Unsupported schema or game build');
  label(spec.id, 'configuration id');
}

export function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

export async function readProjection(bytes) {
  const text = typeof bytes === 'string' ? bytes : new TextDecoder('utf-8', {fatal:true}).decode(bytes);
  const match = /^\{"sha256":"([a-f0-9]{64})","data":\n/.exec(text);
  check(match && text.endsWith('\n}\n'), 'Invalid projection envelope');
  const payload = text.slice(match[0].length,-3);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  check(actual === match[1], 'Projection checksum mismatch');
  const data = JSON.parse(payload);
  check(data.schema === SCHEMA && data.build === BUILD && data.generation?.code === 1 && data.generation?.data === 24,
    'Unsupported projection version');
  for (const [collection, key] of [['weapons','uid'],['equipment','wikiId'],['talents','uid'],['npcs','uid'],['skills','uid']]) {
    const rows = data[collection];
    check(Array.isArray(rows) && rows.length && rows.every(r => typeof r[key] === 'string'), 'Invalid '+collection);
    check(new Set(rows.map(r => r[key])).size === rows.length, 'Duplicate identity in '+collection);
  }
  return freeze({...data, revision:actual});
}

export const EVENT_TYPES = freeze({
  'combat.start':'scenario', 'target.spawn':'scenario', 'weapon.trigger':'simulated', 'weapon.fire':'simulated',
  'ammo.change':'simulated', 'projectile.spawn':'simulated', 'impact.hit':'sampled', 'impact.miss':'sampled',
  'damage.request':'accounting', 'damage.resolved':'accounting', 'pool.change':'accounting',
  'target.death':'accounting', 'actor.kill':'accounting', 'armor.zero':'accounting',
  'reload.start':'simulated', 'reload.complete':'simulated', 'weapon.ready':'simulated',
  'expectation.volley':'analytic', 'damage.raw_notice':'extension', 'damage.final_notice':'extension',
  'talent.trigger':'extension', 'effect.state':'extension', 'external.buff':'extension', 'external.debuff':'extension',
  'external.kill':'extension', 'skill.action':'extension', 'actor.damaged':'extension', 'actor.armor':'extension',
  'actor.downed':'extension', 'target.switch':'extension', 'part.break':'extension', 'weakpoint.trigger':'extension',
  'damage.derived':'extension', 'projectile.redirect':'extension', 'wave.transition':'extension',
  'status.change':'extension', 'reload.round':'extension', 'actor.action':'extension', 'threat.action':'extension',
});

export function validateTalentControl(control) {
  object(control,'talent control');
  const fields = {auto:['marks'],max:['marks'],off:[],always:[],full:[],fixed:['stacks'],coverage:['fraction','denominator','distribution'],
    manual:['intervals']};
  check(Object.hasOwn(fields,control.mode),'Unknown talent control');
  keys(control,['uid','mode',...fields[control.mode]],'talent strategy');
  label(control.uid,'talent UID');
  if (control.marks!==undefined) integer(control.marks,'marks',1);
  if (control.mode === 'fixed') integer(control.stacks,'stacks');
  if (control.mode === 'coverage') {
    number(control.fraction,'coverage',0,1);
    label(control.denominator,'coverage denominator');
    label(control.distribution,'coverage distribution or unspecified');
  }
  if (control.mode === 'manual') {
    check(Array.isArray(control.intervals),'Missing manual intervals');
    let last = 0;
    for (const interval of control.intervals) {
      check(Array.isArray(interval) && interval.length === 2,'Invalid interval');
      last = integer(interval[1],'interval end',integer(interval[0],'interval start',last)+1);
    }
  }
  return control;
}

export function validateTalentControls(controls) {
  check(Array.isArray(controls),'Expected talent controls');
  const seen = new Set();
  for (const control of controls) {
    validateTalentControl(control);
    check(!seen.has(control.uid),'Conflicting strategies for talent '+control.uid);
    seen.add(control.uid);
  }
  return controls;
}
