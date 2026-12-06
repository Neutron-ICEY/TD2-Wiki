import {check, integer, keys, number, optional, Unsupported, version} from './contracts.mjs';

export function scenarioSpec(input) {
  version(input);
  keys(input,['schema','build','id','mode','durationUs','firstShotUs','reserve','initialAmmo','autoReload',
    'postReloadUs','clickIntervalUs','distanceM','hitChance','headGivenHit','target','seed','windows'],'scenario');
  if (input.mode !== 'PvE') throw new Unsupported(['mode:'+input.mode]);
  const scenario = {...input};
  integer(scenario.durationUs,'durationUs',1);
  scenario.firstShotUs = integer(optional(input.firstShotUs,0),'firstShotUs');
  scenario.clickIntervalUs = integer(optional(input.clickIntervalUs,0),'clickIntervalUs');
  if (input.postReloadUs !== undefined) integer(input.postReloadUs,'postReloadUs');
  scenario.reserve = optional(input.reserve,'unbounded');
  if (scenario.reserve !== 'unbounded') integer(scenario.reserve,'reserve');
  if (input.initialAmmo !== undefined) integer(scenario.initialAmmo,'initialAmmo');
  scenario.autoReload = optional(input.autoReload,true);
  check(typeof scenario.autoReload === 'boolean','Invalid autoReload');
  scenario.seed = integer(optional(input.seed,1),'seed',0,0xffffffff);
  number(input.distanceM,'distanceM',0);
  number(input.hitChance,'hitChance',0,1);
  number(input.headGivenHit,'headGivenHit',0,1);
  scenario.windows = optional(input.windows,[]);
  check(Array.isArray(scenario.windows),'Invalid windows');
  for (const w of scenario.windows) {
    check(Array.isArray(w) && w.length === 2,'Window must be [start,end)');
    integer(w[1],'window end',integer(w[0],'window start',0,scenario.durationUs)+1,scenario.durationUs);
  }
  return scenario;
}

export function clockPolicy(panel, scenario) {
  const interval = 60_000_000/panel.rpm;
  const spacing = panel.mode === 'SemiAutoFireEvent' ? Math.max(interval,scenario.clickIntervalUs) : interval;
  const recovery = optional(scenario.postReloadUs,Math.round(interval));
  const fullSpan = Math.round((panel.magazine-1)*spacing);
  const reloadUs = Math.round(1000*panel.emptyReloadMs);
  const delayUs = Math.round(1000*panel.autoDelayMs);
  const gap = Math.max(Math.round(spacing),delayUs+reloadUs+recovery);
  for (const [k,v] of Object.entries({fullSpan,reloadUs,delayUs,recovery,cycleUs:fullSpan+gap})) integer(v,k);
  return {mechanicalIntervalUs:interval,spacingUs:spacing,fullSpanUs:fullSpan,delayUs,reloadUs,recoveryUs:recovery,cycleUs:fullSpan+gap,
    recoveryPolicy:scenario.postReloadUs === undefined ? 'one-nominal-interval' : 'scenario-specified'};
}

// Mechanical events only. Time is rounded from the magazine's first shot, avoiding accumulated drift.
export function* firingTimeline(panel, scenario, clock) {
  let ammo = integer(optional(scenario.initialAmmo,panel.magazine),'initialAmmo',0,panel.magazine);
  let reserve = scenario.reserve;
  let magazine = 1;
  let first = scenario.firstShotUs;
  let last = null;
  const end = scenario.durationUs;
  while (true) {
    const count = ammo;
    for (let i=0;i<count;i++) {
      const timeUs = first + Math.round(i*clock.spacingUs);
      if (timeUs >= end) return;
      last = timeUs;
      yield {type:'weapon.fire',timeUs,magazine,ammoBefore:ammo,ammoAfter:--ammo};
    }
    if (!scenario.autoReload || reserve === 0) return;
    const start = (last ?? 0) + clock.delayUs;
    if (start >= end) return;
    yield {type:'reload.start',timeUs:start,magazine};
    const complete = start+clock.reloadUs;
    if (complete >= end) return;
    const loaded = reserve === 'unbounded' ? panel.magazine : Math.min(panel.magazine,reserve);
    ammo = loaded;
    if (reserve !== 'unbounded') reserve -= loaded;
    yield {type:'reload.complete',timeUs:complete,magazine:++magazine,loaded,reserve};
    const ready = Math.max(complete+clock.recoveryUs,last === null ? 0 : last+Math.round(clock.mechanicalIntervalUs));
    if (ready >= end) return;
    yield {type:'weapon.ready',timeUs:ready,magazine};
    first = Math.max(scenario.firstShotUs,ready,last === null ? 0 : last+Math.round(clock.spacingUs));
  }
}
