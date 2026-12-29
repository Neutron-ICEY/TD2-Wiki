import {BUILD, check, COMBAT_RULESET, EVENT_TYPES, EVIDENCE, SCHEMA, RULESET, Unsupported} from './contracts.mjs';

export function makeLedger(catalog, build, scenario, target, scenarioRevision,ruleset=RULESET) {
  const runId = [scenario.id,build.id,scenarioRevision,build.inputRevision,catalog.revision.slice(0,16),ruleset]
    .map(encodeURIComponent).join('/');
  const actor = runId+'/player', targetInstance = runId+'/target/1';
  const shared = {runId,build:catalog.build,weaponUid:build.uid,weaponDefinitionUid:build.weaponUid,
    weaponInstance:runId+'/weapon/1',weaponCategory:build.category,damageSource:'weapon',damageType:'physical',
    actor,owner:actor,targetId:target.id,entityInstance:targetInstance,distanceM:scenario.distanceM};
  const events = [];
  let lastTime = -1, order = 0;
  function emit(type,timeUs,parent=null,details={},policy='m1-clock') {
    check(Object.hasOwn(EVENT_TYPES,type),'Unknown event '+type);
    check(Number.isSafeInteger(timeUs) && timeUs >= lastTime && timeUs < scenario.durationUs,'Unordered or out-of-window event');
    order = timeUs === lastTime ? order+1 : 0;
    lastTime = timeUs;
    const id = runId+'/e'+events.length;
    const event = {...shared,id,type,timeUs,order,parentId:parent?.id??null,rootId:parent?.rootId??id,
      evidence:EVIDENCE.policy,policy,...details};
    if (EVENT_TYPES[type] === 'scenario') {
      Object.assign(event,{actor:null,owner:null,weaponInstance:null,weaponUid:null,weaponDefinitionUid:null,
        weaponCategory:null,damageSource:null,damageType:null});
    }
    events.push(event);
    return event;
  }
  return {events,emit,runId};
}

// Only the resolution owns amounts. Raw/Final are listener notifications and may use either order.
export function aggregateEvents(events) {
  const totals = {requested:0,effective:0,health:0,ordinaryArmor:0,part:0,overkill:0,rejected:0,undetermined:0};
  const stats = {triggers:0,shots:0,projectiles:0,hits:0,misses:0,crits:0,headshots:0,reloadsStarted:0,
    reloadsCompleted:0,ammoSpent:0,kills:0};
  const counts = {'weapon.trigger':'triggers','weapon.fire':'shots','projectile.spawn':'projectiles',
    'impact.miss':'misses','reload.start':'reloadsStarted','reload.complete':'reloadsCompleted','actor.kill':'kills'};
  const settled = new Set();
  for (const e of events) {
    if (Object.hasOwn(counts,e.type)) stats[counts[e.type]]++;
    if (e.type === 'ammo.change' && e.reason === 'fire') stats.ammoSpent += -e.delta;
    if (e.type === 'impact.hit') {
      stats.hits++;
      stats.crits += Number(e.critical);
      stats.headshots += Number(e.head);
    }
    if (e.type !== 'damage.resolved') continue;
    check(typeof e.damageId === 'string' && !settled.has(e.damageId),'Missing or duplicate damage identity');
    settled.add(e.damageId);
    for (const k of Object.keys(totals)) {
      if (e[k] === null || totals[k] === null) totals[k] = null;
      else {
        check(Number.isFinite(e[k]) && e[k] >= 0,'Invalid settled '+k);
        totals[k] += e[k];
      }
    }
  }
  return {totals,stats};
}

export function exportEvents(result) {
  if (result.kind === 'combat-trace') {
    const fields=['schema','ruleset','build','datasetRevision','combatRevision','runId','scenario','scenarioRevision','buildSpec','clock','assumptions','events'];
    return Object.fromEntries(fields.map(k=>[k,result[k]]));
  }
  if (result.kind !== 'single-target') throw new Unsupported(['no-discrete-event-stream']);
  return {schema:SCHEMA,ruleset:RULESET,build:result.build,datasetRevision:result.datasetRevision,runId:result.runId,
    scenario:result.scenario,scenarioRevision:result.scenarioRevision,buildSpec:result.buildSpec,weapon:result.weapon,
    clock:result.clock,assumptions:result.assumptions,
    events:result.events};
}

export function readEventExport(input) {
  const bundle = typeof input === 'string' ? JSON.parse(input) : input;
  const combat=bundle.schema===2 && [COMBAT_RULESET,'combat-pve-7','combat-pve-6','combat-pve-5','combat-pve-4','combat-pve-3','combat-pve-2'].includes(bundle.ruleset);
  const ordinary=bundle.schema===SCHEMA && [RULESET,'ordinary-pve-1'].includes(bundle.ruleset);
  check(bundle.build === BUILD && (combat || ordinary),'Unknown event version');
  check(typeof bundle.runId === 'string' && Array.isArray(bundle.events),'Invalid event export');
  const roots = new Map();
  const requests = new Map();
  const resolved = new Set();
  let time = -1, order = -1;
  for (const e of bundle.events) {
    check(Object.hasOwn(EVENT_TYPES,e.type) && e.runId === bundle.runId && e.build === bundle.build,'Invalid event context');
    check(typeof e.id === 'string' && !roots.has(e.id),'Duplicate or missing event id');
    check(Number.isSafeInteger(e.timeUs) && e.timeUs >= 0 && e.timeUs < bundle.scenario.durationUs &&
      e.timeUs >= time && Number.isSafeInteger(e.order) && e.order === (e.timeUs === time ? order+1 : 0),'Invalid event order');
    const root = e.parentId === null ? e.id : roots.get(e.parentId);
    check(root !== undefined && root === e.rootId,'Broken event ancestry');
    if (e.type === 'damage.request') {
      check(Number.isFinite(e.amount) && e.amount >= 0,'Invalid damage request');
      requests.set(e.id,e.amount);
    } else if (e.type === 'damage.resolved') {
      check(requests.has(e.damageId) && e.requested === requests.get(e.damageId),'Unmatched damage request');
      resolved.add(e.damageId);
      if (combat) {
        const accounted=e.effective+e.rejected+e.overkill+e.undetermined;
        const tolerance=1e-8*Math.max(1,e.requested);
        check(Math.abs(accounted-e.requested)<=tolerance && Math.abs(e.health+e.ordinaryArmor+e.part-e.effective)<=tolerance,'Settlement does not balance');
      }
    }
    roots.set(e.id,root);
    time = e.timeUs;
    order = e.order;
  }
  if (combat) check(requests.size===resolved.size,'Unsettled damage request');
  return {bundle,...aggregateEvents(bundle.events)};
}
