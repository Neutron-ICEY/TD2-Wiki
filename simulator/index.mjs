import {check, configRevision, EVIDENCE, RULESET, SCHEMA, Unsupported} from './contracts.mjs';
import {normalizeBuild} from './input.mjs';
import {randomStream, rollImpact, shotDamage, weightedDamage} from './damage.mjs';
import {clockPolicy, firingTimeline, scenarioSpec} from './timeline.mjs';
import {targetProfile, targetState, resolvePool} from './target.mjs';
import {aggregateEvents, makeLedger} from './events.mjs';
import {compareCurves, staticMetrics, stepCurve, windowDps} from './statistics.mjs';
import {simulateCombat} from './battle.mjs';
import {compareCombat} from './analysis.mjs';
export {simulateCombat};
export {readCombatCatalog} from './catalog.mjs';
export {readPrototypeCatalog,withPrototypeCatalog,prototypeText,prototypeIcon,equipmentQualityOptions,prototypeOptions,
  prototypeLayoutTargets,prototypeAttributeRoll,prototypeAttributeRange,prototypeAugmentParameters,prototypeAugmentPreview,
  prototypePrimaryStats,prototypeSchematicParameters} from './prototypes.mjs';
export {resolveFighter} from './loadout.mjs';
export {describeTalent,weaponSupport} from './mechanisms.mjs';
export {npcProjection,representativeNpc,representativeNpcs} from './encounter.mjs';
export {analyze,compareCombat,sensitivity} from './analysis.mjs';
export {readConfiguration,writeConfiguration} from './configuration.mjs';

export {readProjection, validateTalentControl, validateTalentControls, EVENT_TYPES, Unsupported} from './contracts.mjs';
export {normalizeBuild} from './input.mjs';
export {scenarioSpec, clockPolicy, firingTimeline} from './timeline.mjs';
export {aggregateEvents, exportEvents, readEventExport} from './events.mjs';
export {windowDps, compareCurves} from './statistics.mjs';

function fire(ledger, frame, previous, shot, state, weapon, random) {
  const {timeUs,magazine} = frame;
  const {emit} = ledger;
  // Automatic fire uses one held input. Each discharge has its own projectile children.
  const trigger = weapon.panel.mode === 'SemiAutoFireEvent' || !previous.trigger
    ? emit('weapon.trigger',timeUs,null,{action:weapon.panel.mode === 'SemiAutoFireEvent'?'press':'hold'})
    : previous.trigger;
  previous.trigger = trigger;
  const firing = emit('weapon.fire',timeUs,trigger,{magazine,readyEventId:previous.ready?.id??null});
  emit('ammo.change',timeUs,firing,{reason:'fire',delta:-1,before:frame.ammoBefore,after:frame.ammoAfter});
  const projectiles = [];
  for (let i=0;i<weapon.panel.pellets;i++) projectiles.push(emit('projectile.spawn',timeUs,firing,{pellet:i}));
  for (const projectile of projectiles) {
    const impact = rollImpact(shot,random);
    if (!impact.hit) {
      emit('impact.miss',timeUs,projectile,{},'seeded-independent-pellets');
      continue;
    }
    const {part,head,critical,amount} = impact;
    const hit = emit('impact.hit',timeUs,projectile,{part,head,critical},'seeded-independent-pellets');
    const request = emit('damage.request',timeUs,hit,{amount,cell:impact.cell},'ordinary-pve-four-grid');
    const settlement = resolvePool(state,amount,timeUs);
    const policy=settlement.pool==='ratio'?'invincible-ratio':'single-pool';
    const record = emit('damage.resolved',timeUs,request,{damageId:request.id,...settlement},policy);
    if (settlement.effective > 0) {
      for (const pool of ['ordinaryArmor','health']) if (settlement[pool]>0) {
        emit('pool.change',timeUs,record,{pool,before:settlement.before,after:settlement.after,
          effective:settlement[pool],virtual:settlement.virtual},policy);
      }
    }
    if (settlement.transition === 'dead') {
      const death = emit('target.death',timeUs,record);
      emit('actor.kill',timeUs,death,{damageId:request.id});
    } else if (settlement.transition === 'armor-broken') {
      emit('armor.zero',timeUs,record);
    }
  }
  previous.fire = firing;
}

function sampledTrace(catalog,weapon,scenario,clock,shot,target,scenarioRevision) {
  const ledger = makeLedger(catalog,weapon,scenario,target,scenarioRevision);
  const {emit} = ledger;
  const state = targetState(target);
  const random = randomStream(scenario.seed);
  const start = emit('combat.start',0);
  emit('target.spawn',0,start,{capacity:target.capacity,pool:target.pool});
  const previous = {fire:null,start:null,ready:null,trigger:null};
  for (const frame of firingTimeline(weapon.panel,scenario,clock)) {
    if (state.terminal) break;
    if (frame.type === 'weapon.fire') {
      fire(ledger,frame,previous,shot,state,weapon,random);
    } else if (frame.type === 'reload.start') {
      previous.start = emit(frame.type,frame.timeUs,previous.fire??start,{magazine:frame.magazine});
    } else if (frame.type === 'reload.complete') {
      previous.complete = emit(frame.type,frame.timeUs,previous.start,{magazine:frame.magazine});
      emit('ammo.change',frame.timeUs,previous.complete,{reason:'reload',delta:frame.loaded,before:0,after:frame.loaded,reserve:frame.reserve});
    } else {
      previous.ready = emit(frame.type,frame.timeUs,previous.complete,{magazine:frame.magazine},clock.recoveryPolicy);
    }
  }
  return {...ledger,state};
}

function theoryEvents(panel,scenario,clock,perShot) {
  const events = [];
  for (const frame of firingTimeline(panel,scenario,clock)) {
    if (frame.type === 'weapon.fire') {
      events.push({type:'expectation.volley',timeUs:frame.timeUs,magazine:frame.magazine,expected:perShot});
    }
  }
  return events;
}

export function simulate(catalog,spec,input) {
  if (catalog.combat) return simulateCombat(catalog,spec,input);
  const scenario = scenarioSpec(input);
  const weapon = normalizeBuild(catalog,spec);
  const clock = clockPolicy(weapon.panel,scenario);
  const common = {schema:SCHEMA,build:catalog.build,ruleset:RULESET,datasetRevision:catalog.revision,
    scenarioRevision:configRevision(scenario),
    buildSpec:structuredClone(spec),scenario:structuredClone(scenario),weapon,clock,
    assumptions:{criticalHead:EVIDENCE.historical,currentControlledFourGrid:0,critHeadRule:'1+extraCHD+extraHSD',
      conditionGroups:'fixed-ordinary-pool-and-cover',distanceVariance:'zero',cadence:'nominal-rpm',
      resume:clock.recoveryPolicy,random:'mulberry32-independent-hit-head-crit-per-pellet',
      pelletOrder:'index-order-at-one-time',serverNotificationOrder:EVIDENCE.unknown,
      targetCrossing:EVIDENCE.unknown,rawFinalEmission:EVIDENCE.future}};
  if (scenario.target?.kind === 'mixture') {
    const mix = weightedDamage(weapon,scenario,scenario.target);
    const expected = theoryEvents(weapon.panel,scenario,clock,mix.perShot);
    return {...common,kind:'hit-weighted-expectation',mix,expected,curves:{theoretical:stepCurve(expected,'expectation.volley','expected')},
      status:'analytic-only',events:[],ttk:{status:'not-applicable',timeUs:null}};
  }
  const target = targetProfile(scenario.target);
  const shot = shotDamage(weapon,scenario,target);
  const {runId,events,state} = sampledTrace(catalog,weapon,scenario,clock,shot,target,common.scenarioRevision);
  const expected = theoryEvents(weapon.panel,scenario,clock,shot.perShot);
  const curves = {theoretical:stepCurve(expected,'expectation.volley','expected'),
    requested:stepCurve(events,'damage.request','amount'),effective:stepCurve(events,'damage.resolved','effective')};
  const {stats,totals} = aggregateEvents(events);
  const ttk = state.terminal === 'dead' ? {status:'killed',timeUs:state.terminalUs}
    : {status:target.pool === 'health' && target.capacity !== 'unbounded' ? 'censored' : 'not-applicable',timeUs:null};
  return {...common,kind:'single-target',runId,target,shot,static:staticMetrics(weapon.panel,shot,clock),
    events,expected,curves,stats,totals,ttk,terminal:{condition:state.terminal,timeUs:state.terminalUs,remaining:state.remaining},
    average:windowDps(curves,0,scenario.durationUs),windows:scenario.windows.map(w=>windowDps(curves,...w))};
}

export function compare(catalog,builds,scenario,metric) {
  if (catalog.combat) return compareCombat(catalog,builds,scenario,metric);
  metric??='effective';
  check(Array.isArray(builds) && builds.length >= 2,'Comparison requires at least two configurations');
  check(new Set(builds.map(b=>b.id)).size === builds.length,'Configuration ids must be distinct');
  const runs = builds.map(b => simulate(catalog,b,scenario));
  if (!runs.every(r => Object.hasOwn(r.curves,metric))) throw new Unsupported(['comparison-metric:'+metric]);
  const pairs = [];
  for (let i=0;i<runs.length;i++) {
    for (let j=i+1;j<runs.length;j++) {
      pairs.push({left:builds[i].id,right:builds[j].id,...compareCurves(runs[i].curves[metric],runs[j].curves[metric],scenario.durationUs)});
    }
  }
  return {schema:SCHEMA,build:catalog.build,scenarioId:scenario.id,metric,runs,pairs};
}
