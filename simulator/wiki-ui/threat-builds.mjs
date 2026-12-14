import {fighterSlots, resolveFighter} from '../loadout.mjs';
import {isTurmoil} from '../threat/attributes.mjs';
import {newPlayer} from '../threat/scene.mjs';
import {standardTalentModes} from './loadout-jobs.mjs';
import {equippedTalentUids, slotWeaponModel} from './prototype-state.mjs';

function pandoraSlot(catalog, build, talents) {
  for (const [slot, entry] of Object.entries(build.weapons)) {
    if (!entry) continue;
    const weapon = slotWeaponModel(catalog, build, slot);
    if (weapon && equippedTalentUids(catalog, entry, weapon.quality).some(uid => talents.get(uid)?.adapter === 'pandora')) {
      return slot;
    }
  }
}

export function threatPolicy(talents) {
  return {
    hostTalent: isTurmoil,
    exclude: def => !def.adapter && !isTurmoil(def),
    fieldMarks: true,
    excludedLabel: '未计入推演',
    armWeapons(catalog, build) {
      const slot = pandoraSlot(catalog, build, talents);
      if (slot) build.weapons[slot].holstered = false;
    },
    carried(ctx, fighter) {
      const build = ctx.prepareBuild(ctx.build);
      return fighterSlots(build).filter(slot => slot !== fighter.slot).flatMap(slot =>
        resolveFighter(ctx.catalog, build, slot).controls.filter(c => c.def.adapter === 'pandora'));
    },
    modes(def) {
      if (['mosquito','pandora'].includes(def.adapter)) {
        return [['off','禁用'], ['auto','按触发'], ['max','持续生效']];
      }
      return standardTalentModes(def);
    },
    stats: ({volley, rpm, magazine, reload}) => [volley, rpm, magazine, reload],
  };
}

// Bind sandbox positions to build objects, never to mutable names, export fields or tab order.
export function createRoster(state) {
  const nodes = new WeakMap();
  const talent = [...state.talentStatus.values()].find(def => def.adapter === 'pandora');
  let replace, copyWindow;
  function bind(build, node) {
    const slot = pandoraSlot(state.catalog, build, state.talentStatus);
    if (slot && slot === (build.active ?? 'primary')) node.pandora.holstered = talent.params[1];
    else if (slot && node.id === 'p2') node.pandora.draw = talent.params[1];
    nodes.set(build, node);
    return node;
  }
  return {
    reset() {
      const {builds, scenario} = state.config;
      builds.forEach((build, i) => bind(build, scenario.players[i]));
    },
    place(action) {
      const current = nodes.get(state.config.builds[state.activeBuildIndex]);
      replace = action === 'replace' ? current : null;
      copyWindow = action === 'clone' ? {...current.pandora} : null;
    },
    sync() {
      const {builds, scenario} = state.config;
      let placed;
      scenario.players = builds.map(build => {
        if (nodes.has(build)) return nodes.get(build);
        const fresh = newPlayerForBuild(scenario, replace);
        bind(build, fresh);
        if (copyWindow) fresh.pandora = copyWindow;
        replace = copyWindow = null;
        placed = fresh.id;
        return fresh;
      });
      scenario.decoys = scenario.decoys.filter(d => scenario.players.some(p => p.id === d.owner));
      return placed;
    },
  };
}

function newPlayerForBuild(scene, prior) {
  if (!prior) return newPlayer(scene);
  return {...prior, pandora: {holstered: 0, elapsed: 0, draw: null}};
}
