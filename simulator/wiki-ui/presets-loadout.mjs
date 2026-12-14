import {BUILD} from '../contracts.mjs';
import {describeTalent} from '../mechanisms.mjs';
import {FIXED_DURATION_US, FIXED_SEED} from './ui-helpers.mjs';
import striker from './presets/striker-ar.json' with {type: 'json'};
import prototypeStriker from './presets/striker-prototype.json' with {type: 'json'};
import cloak from './presets/striker-cloak.json' with {type: 'json'};
import prototypeCloak from './presets/striker-cloak-prototype.json' with {type: 'json'};
import negotiator from './presets/negotiator-ar.json' with {type: 'json'};
import prototypeNegotiator from './presets/negotiator-prototype.json' with {type: 'json'};

export const loadoutPresets = [striker, prototypeStriker, cloak, prototypeCloak, negotiator, prototypeNegotiator];
export const damageDefaults = [striker, prototypeStriker];
export const threatDefaults = [striker, cloak];

export function buildStrikerBaseline(catalog, id = striker.id) {
  if (striker.build !== catalog.build) throw new Error('基准配装与当前游戏版本不一致');
  return {...structuredClone(striker), id};
}

export function fullWatch(catalog, level = 50) {
  const out = {};
  for (const [uid, t] of Object.entries(catalog.combat.talents)) {
    if (t.grants?.includes('watch_path') && describeTalent(catalog, uid).adapter === 'passive') {
      out[uid] = level;
    }
  }
  return out;
}

export function makeDefaultScene(overrides = {}) {
  return {
    schema: 1, build: BUILD,
    id: '标准 60s 靶场对比',
    mode: 'PvE',
    durationUs: FIXED_DURATION_US,
    seed: FIXED_SEED,
    distanceM: 15,
    hitChance: 1,
    headGivenHit: 0.10,
    // Invincible weighted armor/health ratio target (default 67% armor / 33% health)
    target: {
      kind: 'invincible',
      id: '无敌靶子',
      name: '无敌靶子',
      armorRatio: 0.67,
      outOfCover: true,
      outOfCoverRatio: 1,
      headEligible: true,
      critEligible: true,
    },
    windowUs: 1_000_000,
    kills: {mode: 'entity'},
    actions: [],
    conditions: {armor: 1},
    policies: {
      trigger: 'next-shot',
      pellets: 'per-pellet',
      crossing: 'carry-request',
      reload: 'snapshot-start',
      random: 'expected',
    },
    ...overrides,
  };
}

export const scenarioPresets = [
  {name: '甲血 2:1 循环靶', create: () => makeDefaultScene()},
  {name: '英雄四人精英突击兵', create: () => makeDefaultScene({
    id: '英雄四人精英突击兵',
    target: {kind: 'npc-preset', id: '精英突击兵', archetype: 'assault', role: 'Elite',
      level: 40, difficulty: 4, party: 4, escalationTier: 0, repeat: true, outOfCover: true, outOfCoverRatio: 1},
  })},
];
