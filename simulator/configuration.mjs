import {check} from './contracts.mjs';
import {combatScenario} from './schedule.mjs';
import {describeTalent} from './mechanisms.mjs';
import {validateTeamEffect} from './team-effects.mjs';
import {fighterSlots,resolveFighter} from './loadout.mjs';
import {encounter} from './encounter.mjs';
import {targetProfile} from './target.mjs';

export function readConfiguration(catalog,input) {
  if(typeof input==='string')check(input.length<=2_000_000,'配置文件过大');
  const value=typeof input==='string'?JSON.parse(input):structuredClone(input);
  check(value && typeof value==='object','配置必须是 JSON 对象');
  // M1 command-line files contain independently versioned builds and a scenario.
  if (value.schema==null && value.builds && value.scenario) Object.assign(value,{schema:2,build:value.scenario.build});
  check(value.schema===2 && value.build===catalog.build,'存档版本或游戏版本不兼容');
  if(value.dataRevision)check(value.dataRevision===catalog.combat.revision,'存档属于其他数据修订');
  check(Array.isArray(value.builds) && value.builds.length>0 && value.builds.length<=8,'配装数量无效');
  check(new Set(value.builds.map(b=>b.id)).size===value.builds.length,'多个配装重名');
  const scene=combatScenario(value.scenario);
  for (const e of scene.team) validateTeamEffect(describeTalent(catalog,e.uid),e);
  if(scene.target.kind==='mixture'){
    const members=scene.target.members;
    check(scene.target.denominator==='successful-hits' && Array.isArray(members) && members.length>0 && members.length<=96,'混合目标或权重分母无效');
    check(members.every(m=>Number.isFinite(m.weight) && m.weight>=0) && members.some(m=>m.weight>0),'权重必须有限且至少有一项为正');
    for(const m of members)targetProfile(m.target);
  }else encounter(catalog,scene);
  for (const b of value.builds) {
    const slots=fighterSlots(b);
    check(slots.includes(b.active??'primary'),'缺少起始武器');
    for(const slot of slots)resolveFighter(catalog,b,slot);
  }
  return {...value,dataRevision:catalog.combat.revision};
}
export function writeConfiguration(catalog,config) {
  return JSON.stringify(readConfiguration(catalog,config),null,2);
}
