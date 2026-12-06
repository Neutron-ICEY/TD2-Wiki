import {check, keys, label, number, optional, Unsupported} from './contracts.mjs';

export function targetProfile(input) {
  if (input?.nativeUid || input?.pools) throw new Unsupported(['NPC-or-multiple-pool-routing:M4']);
  const ratio=input?.kind==='invincible';
  const fields=ratio?['kind','armorRatio','name','mechanical']:['pool','capacity','origin'];
  keys(input,['id','outOfCover','outOfCoverRatio','headEligible','critEligible',...fields],'target');
  const target = {...input,origin:optional(input.origin,'theoretical')};
  if (ratio) {
    number(input.armorRatio,'armorRatio',0,1);
    target.id??='target-0';target.pool='ratio';target.capacity='unbounded';
  } else {
    check(['health','ordinaryArmor'].includes(input.pool),'Unsupported pool route');
    check(input.capacity === 'unbounded' || number(input.capacity,'target capacity',Number.MIN_VALUE) > 0,'Invalid capacity');
  }
  label(target.id,'target id');
  if (input.outOfCoverRatio !== undefined) number(input.outOfCoverRatio,'target outOfCoverRatio',0,1);
  check(['theoretical','custom'].includes(target.origin),'Unsupported target origin');
  for (const key of ['outOfCover','headEligible','critEligible']) {
    target[key] = optional(input[key],key !== 'outOfCover');
    check(typeof target[key] === 'boolean','Invalid target '+key);
  }
  return target;
}

export function targetState(profile) {
  return {profile,remaining:profile.capacity,terminal:null,terminalUs:null};
}
export function ratioAmounts(effective,armorRatio) {
  return {ordinaryArmor:effective*armorRatio,health:effective*(1-armorRatio)};
}

// A simultaneous later pellet can encounter a pool exhausted by an earlier pellet.
export function resolvePool(state, requested, timeUs) {
  const pool = state.profile.pool;
  const before = state.remaining;
  const virtual = before === 'unbounded';
  let effective = 0, rejected = 0, overkill = 0, transition = null;
  if (state.terminal) {
    rejected = requested;
  } else {
    effective = virtual ? requested : Math.min(before,requested);
    overkill = requested-effective;
    if (!virtual) {
      state.remaining = before-effective;
      if (state.remaining === 0) {
        transition = pool === 'health' ? 'dead' : 'armor-broken';
        state.terminal = transition;
        state.terminalUs = timeUs;
      }
    }
  }
  return {pool,before,after:state.remaining,virtual,requested,effective,overkill,rejected,undetermined:0,
    health:pool === 'health' ? effective : 0,ordinaryArmor:pool === 'ordinaryArmor' ? effective : 0,
    ...(pool==='ratio' && ratioAmounts(effective,state.profile.armorRatio)),part:0,transition};
}
