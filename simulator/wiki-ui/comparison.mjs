import {compareCurves} from '../statistics.mjs';
import {configRevision} from '../contracts.mjs';

export const MAX_BUILDS = 4;
export const limitHint = '最多同时对比 4 套配装';

// Simulation freshness and the edits a player would lose on navigation have separate lifetimes.
export function createLeaveGuard(target) {
  let isDirty = false;
  let initialRevision;
  const revision = ({config, baselineIndex}) => configRevision([config, baselineIndex]);
  function beforeUnload(event) {
    event.preventDefault();
    event.returnValue = '';
  }
  function markEdited() {
    if (isDirty) return;
    isDirty = true;
    target.addEventListener('beforeunload', beforeUnload);
  }
  return {
    markEdited,
    dispose() { target.removeEventListener('beforeunload', beforeUnload); },
    observe(state) {
      if (!isDirty && initialRevision !== undefined && revision(state) !== initialRevision) markEdited();
    },
    reset(state) {
      if (isDirty) target.removeEventListener('beforeunload', beforeUnload);
      isDirty = false;
      initialRevision = revision(state);
    },
  };
}

export function uniqueName(builds, name, except = -1) {
  const taken = new Set(builds.filter((_, i) => i !== except).map(b => b.id));
  let result = name;
  for (let i = 2; taken.has(result); i++) result = name + ' (' + i + ')';
  return result;
}

export function placeBuild(state, source, action) {
  const builds = state.config.builds;
  if (action !== 'add' && action !== 'replace') throw new TypeError('未知配装操作');
  if (action === 'add' && builds.length >= MAX_BUILDS) throw new RangeError(limitHint);
  const index = action === 'add' ? builds.length : state.activeBuildIndex;
  const next = structuredClone(source);
  next.id = uniqueName(builds, next.id, index);
  builds[index] = next;
  state.activeBuildIndex = index;
}

export function setBaseline(state, index) {
  if (!Number.isInteger(index) || !state.config.builds[index]) throw new RangeError('基准配装不存在');
  state.baselineIndex = index;
}

export function moveBuild(state, fromIndex, toIndex) {
  const builds = state.config.builds;
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex === toIndex
      || !builds[fromIndex] || !builds[toIndex]) return false;
  const active = builds[state.activeBuildIndex];
  const [moved] = builds.splice(fromIndex, 1);
  builds.splice(toIndex, 0, moved);
  state.activeBuildIndex = builds.indexOf(active);
  state.baselineIndex = 0;
  return true;
}

export function removeBuild(state, index) {
  const builds = state.config.builds;
  if (builds.length <= 1 || !builds[index]) return false;
  const active = builds[state.activeBuildIndex], base = builds[state.baselineIndex];
  builds.splice(index, 1);
  state.activeBuildIndex = builds.includes(active) ? builds.indexOf(active) : Math.min(index, builds.length - 1);
  state.baselineIndex = Math.max(0, builds.indexOf(base));
  return true;
}

export function baselinePairs(runs, baselineIndex, metric) {
  const base = runs[baselineIndex];
  return runs.flatMap((run, i) => i === baselineIndex ? [] : [{
    left: run.buildSpec.id, right: base.buildSpec.id, leftIndex: i, rightIndex: baselineIndex,
    ...compareCurves(run.curves[metric], base.curves[metric], base.scenario.durationUs),
  }]);
}
