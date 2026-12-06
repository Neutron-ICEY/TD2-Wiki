import {check} from './contracts.mjs';

export function stepCurve(events,type,field) {
  let sum = 0;
  const points = [];
  for (const e of events) {
    if (e.type !== type) continue;
    sum += e[field];
    const previous = points.at(-1);
    if (previous && previous[0] === e.timeUs) previous[1] = sum;
    else points.push([e.timeUs,sum]);
  }
  return points;
}

// Left limit for half-open window boundaries, inclusive for a rendered post-event step.
export function cumulativeAt(curve,timeUs,inclusive=true) {
  let low = 0, high = curve.length;
  while (low < high) {
    const mid = Math.floor((low+high)/2);
    if (inclusive ? curve[mid][0] <= timeUs : curve[mid][0] < timeUs) low = mid+1;
    else high = mid;
  }
  return low ? curve[low-1][1] : 0;
}

export function windowDps(curves,startUs,endUs) {
  check(Number.isSafeInteger(startUs) && Number.isSafeInteger(endUs) && endUs > startUs && startUs >= 0,'Invalid window');
  const out = {startUs,endUs};
  for (const [key,curve] of Object.entries(curves)) {
    out[key] = (cumulativeAt(curve,endUs,false)-cumulativeAt(curve,startUs,false))*1e6/(endUs-startUs);
  }
  return out;
}

export function staticMetrics(panel,shot,clock) {
  const rate = 1e6/clock.spacingUs, cycleRate = panel.magazine*1e6/clock.cycleUs;
  return {perHit:shot.perHit,perShot:shot.perShot,burstDps:shot.perShot*rate,
    theoreticalSustainedDps:shot.perShot*cycleRate,perMagazine:shot.perShot*panel.magazine,
    perfectBodyBurstDps:shot.perfectBodyPerShot*rate,perfectBodySustainedDps:shot.perfectBodyPerShot*cycleRate};
}

export function compareCurves(a,b,durationUs) {
  const times = [...new Set([0,...a.map(p=>p[0]),...b.map(p=>p[0])])].sort((x,y)=>x-y);
  const points = [], intervals = [], crossings = [];
  let previousStrict = null;
  for (const t of times) {
    check(t >= 0 && t < durationUs,'Curve outside shared time window');
    const left = cumulativeAt(a,t), right = cumulativeAt(b,t), delta = left-right;
    const leader = delta > 0 ? 'left' : delta < 0 ? 'right' : 'tie';
    points.push({timeUs:t,left,right,delta,relativeToRight:right===0?null:delta/right,leader});
    if (!intervals.length || intervals.at(-1).leader !== leader) {
      if (intervals.length) intervals.at(-1).endUs = t;
      intervals.push({startUs:t,endUs:durationUs,leader});
    }
    if (leader === 'tie') continue;
    if (previousStrict && leader !== previousStrict) crossings.push({timeUs:t,from:previousStrict,to:leader});
    previousStrict = leader;
  }
  return {points,intervals,crossings,status:crossings.length?'overtaken':'no-overtake'};
}
