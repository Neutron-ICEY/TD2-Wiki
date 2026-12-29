// Limits for editable values. Ranges used by weapons and by the threat map are independent.
export const MAX_DISTANCE_M = 100;
export const MAX_EXPERTISE = 30;
export const MAX_RELOAD_ENEMIES = 5;

export function modifierMinimum(stat) {
  if (stat === 'rpmBonus') return -0.9;
  if (stat === 'augmentEfficiency') return 0;
}

// A decimal exponent shift avoids exposing 0.29 * 100 as 28.999999999999996 on reopen.
export function percent(value, places = 2) {
  const [digits, exponent = 0] = String(value).split('e');
  return Number(digits + 'e' + (Number(exponent) + places));
}

// All stepped controls use a whole number of ticks per unit, including halves and quarters.
export function inputValue(raw, {min = -Infinity, max = Infinity, step} = {}) {
  const bounded = Math.max(min, Math.min(max, raw));
  if (min === max || !step || step === 'any') return bounded;
  const ticks = Math.round(1 / step);
  const scaled = bounded * ticks;
  return Math.round(scaled + Math.abs(scaled) * Number.EPSILON) / ticks;
}

export function attributeStep(definition, unit) {
  if (!definition) return unit === '%' || unit === 'percent' ? 0.1 : 1;
  const {decimals, rounding} = definition;
  const increment = {NearestHalf: 0.5, NearestTenth: 0.1, Nearest: 1, Ceiling: 1, Floor: 1}[rounding];
  return Math.max(increment ?? 0, 10 ** -decimals);
}

export function rollLimits(row, db) {
  const fixed = Boolean(row.constant || row.granted != null);
  const max = row.granted ?? row.maximum;
  return {min: fixed ? max : row.minimum ?? 0, max, fixed,
    step: attributeStep(db?.attributes[row.uid ?? row.id], row.unit)};
}
