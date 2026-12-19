/** The base dataset uses schema 1. The Functional Lab configuration, trace and export use schema 2. */
export type BuildNumber = '27507516';
export interface Versioned {schema:1; build:BuildNumber; id:string}
export type Scope = 'weapon' | 'target';
export interface AttributeModifier {
  source:string; op:'add'; scope:Scope;
  stat:'weaponDamage'|'typeDamage'|'talentDamage'|'gearTalentDamage'|'amplifiedDamage'|'typeFlat'|'criticalChance'|'capBonus'|
    'criticalDamage'|'headFlat'|'headMod'|'rpmBonus'|'magazineFlat'|'magazineBonus'|'reloadSpeed'|
    'reloadFlatMs'|'rangeFlatM'|'rangeBonus'|'switchSpeedBonus'|'augmentEfficiency'|'healthDamage'|'armorDamage'|'outOfCoverDamage';
  value:number;
}
export interface Distances {optimal:number; long:number; limit:number}
export type FireMode = 'FullAutoFireEvent' | 'SemiAutoFireEvent';
export interface Panel {
  volley:number; farVolley?:number|null; range?:Distances|null; pellets?:number; mode?:FireMode;
  rpm:number; magazine:number; reloadMs:number; emptyReloadMs?:number; autoDelayMs?:number;
  criticalChance:number; criticalDamage:number; headshotDamage:number; criticalCap?:number;
}
export interface WeaponInstance {uid:string; level?:40; quality?:string; mode?:FireMode}
export type InputSpec = Versioned & {modifiers?:AttributeModifier[];datasetRevision?:string} &
  ({kind:'panel';panel:Panel;category?:string}|({kind:'model'} & WeaponInstance));

export type TalentControl = {uid:string} & (
  /** Total marked targets for Negotiator's Dilemma, including the active target. */
  {mode:'auto'|'max';marks?:number}|{mode:'off'|'always'|'full'}|{mode:'fixed';stacks:number}|
  {mode:'coverage';fraction:number;denominator:string;distribution:string}|
  {mode:'manual';intervals:[number,number][]});
/** Historical reserved input accepted only for capability detection by the base-only API. */
export interface LegacyLoadoutSpec extends Versioned {
  kind:'loadout'; weapon:WeaponInstance & {attachments:string[];rolls:AttributeModifier[]};
  equipment:{slot:string;uid:string;quality:string;rolls:AttributeModifier[];mods:string[]}[];
  specializationUid?:string; watch?:Record<string,number>; expertise?:Record<string,number>; talents:TalentControl[];
}
/** M2 state belongs to one simulation instance. */
export interface TalentState {
  uid:string; owner:string; targetInstance:string|null; initialStacks:number; stacks:number; maxStacks:number;
  cooldownUntilUs:number|null; expiresUs:number|null; nextDecayUs:number|null;
  readPolicy:'snapshot'|'dynamic'; snapshot:Record<string,number>|null;
}
export interface TargetProfile {
  id:string;pool:'health'|'ordinaryArmor';capacity:number|'unbounded';origin?:'theoretical'|'custom';
  outOfCover?:boolean;outOfCoverRatio?:number;headEligible?:boolean;critEligible?:boolean;repeat?:boolean;
}
export interface InvincibleTarget {
  kind:'invincible';armorRatio:number;id?:string;name?:string;mechanical?:boolean;
  outOfCover?:boolean;outOfCoverRatio?:number;headEligible?:boolean;critEligible?:boolean;
}
export interface TargetMixture {kind:'mixture';denominator:'successful-hits';members:{weight:number;target:TargetProfile|InvincibleTarget}[]}
export interface ScenarioSpec extends Versioned {
  mode:'PvE';durationUs:number;firstShotUs?:number;clickIntervalUs?:number;postReloadUs?:number;
  initialAmmo?:number;reserve?:number|'unbounded';autoReload?:boolean;
  distanceM:number;hitChance:number;headGivenHit:number;seed?:number;windows?:[number,number][];
  target:TargetProfile|InvincibleTarget|TargetMixture;
}
export interface NativeReference {uid:string;source:string;line:number}
export interface NpcProjection {
  uid:string;name:string;role:string;source:string;progressionUid:string;progressionSources:string[];
  cases:{level:number;difficulty:number;party:number;health:number;nativeArmor:number}[];
  formulaRefs:NativeReference[];ordinaryArmorRoute:null;parts:{uid:string;name:string;capacity:null;route:null}[];partPools:null;
}
export interface WeaponDefinition {
  uid:string;wikiId:string;weaponUid:string;name:string;source:string;weaponSource:string;
  category:string;kind:string;level:number;quality:string;mode:string;modes:string[];unsupported:string[];
  preAffixVolley:number|null;baseScale:number|null;physicalNear:number;physicalFar:number;
  rpm:number;rpmSpread:[number,number];pellets:number;magazine:number;reloadMs:number;emptyReloadMs:number;
  autoDelayMs:number;range:Distances|null;criticalChance:number;criticalModifier:number;headMultiplier:number;
  fixedMods:{uid:string;source:string;bonuses:{uid:string;name:string;value:number;unit:string}[]}[];
  threatPerBullet:number;modesNative:Record<string,string>;generationConfig:string[];generationSources:string[];
}
export interface EquipmentDefinition {wikiId:string;template:string;definitions:{uid:string;source:string}[]}
export interface TalentDefinition {uid:string;name:string;source:string;execution:'unimplemented';
  layers:{uid:string;source:string;line:number;parameters:{scope:string;members:unknown[]}[]}[]}
export interface Catalog {
  schema:1;build:BuildNumber;generation:{code:1;data:24};revision:string;sourceId:string;
  scope:string;unavailable:string[];evidence:Record<string,unknown>;units:Record<string,string>;
  weapons:readonly WeaponDefinition[];equipment:readonly EquipmentDefinition[];talents:readonly TalentDefinition[];
  skills:readonly {uid:string;source:string;familyId:string;familyUid:string;platformUid:string;scriptUid:string;booUid:string}[];
  npcs:readonly NpcProjection[];formulas:Record<string,NativeReference & {base:string;rounding:string;branches:unknown[]}>;
}
export interface NormalizedWeapon {
  id:string;uid:string|null;weaponUid:string|null;wikiId:string|null;source:'model'|'panel';category:string|null;
  revision:string;inputRevision:string;panel:Panel & Required<Pick<Panel,'mode'|'pellets'|'autoDelayMs'|'emptyReloadMs'>>;
  targetBonuses:{health:number;ordinaryArmor:number;outOfCover:number};fixedMods:string[];
  threatPerBullet:number|null;threatAttributeUid:string;nativeRpmSpread:[number,number]|null;emptyReloadBasis:string;
}
export type EventType =
  'combat.start'|'target.spawn'|'target.switch'|'weapon.trigger'|'weapon.fire'|'projectile.spawn'|'ammo.change'|
  'impact.hit'|'impact.miss'|'damage.request'|'damage.raw_notice'|'damage.final_notice'|'damage.resolved'|
  'pool.change'|'armor.zero'|'target.death'|'actor.kill'|'reload.start'|'reload.complete'|'weapon.ready'|
  'talent.trigger'|'effect.state'|'external.buff'|'external.debuff'|'external.kill'|'skill.action'|'actor.damaged'|
  'actor.armor'|'actor.downed'|'part.break'|'weakpoint.trigger'|'damage.derived'|'projectile.redirect'|
  'wave.transition'|'status.change'|'reload.round'|'actor.action'|'threat.action'|'expectation.volley';
export interface CombatEvent {
  type:EventType;runId:string;build:BuildNumber;id:string;timeUs:number;order:number;parentId:string|null;rootId:string;
  actor:string|null;owner:string|null;weaponUid:string|null;weaponDefinitionUid:string|null;weaponInstance:string|null;
  weaponCategory:string|null;damageSource:string|null;damageType:string|null;targetId:string;entityInstance:string;
  distanceM:number;evidence:string;policy:string;damageId?:string;[payloadField:string]:unknown;
}
export interface DamageAmounts {requested:number;effective:number;ordinaryArmor:number;health:number;part:number;
  overkill:number;rejected:number;undetermined:number}
export interface SettledDamage extends CombatEvent, DamageAmounts {
  type:'damage.resolved';damageId:string;before:number|'unbounded';after:number|'unbounded';virtual:boolean;
}
/** Reserved M2–M5 messages. Native notifications and external scenarios carry their own evidence. */
export type ExtensionEvent = CombatEvent & (
  {type:'damage.raw_notice'|'damage.final_notice';damageId:string;amount:number|null;listenerUid:string|null}|
  {type:'external.kill';qualification:string;origin:'scenario';targetId:string}|
  {type:'talent.trigger'|'effect.state';talentUid:string;state:TalentState;triggerId:string|null}|
  {type:'external.buff'|'external.debuff';sourceInstance:string;effectUid:string;untilUs:number|null;modifiers:AttributeModifier[]}|
  {type:'skill.action';skillUid:string;skillInstance:string;owner:string;action:'release'|'hit'|'state'}|
  {type:'actor.armor'|'actor.damaged';resource:string;amount:number|null;armorFraction:number|null}|
  {type:'target.switch';previousInstance:string|null;entityInstance:string}|
  {type:'projectile.redirect'|'damage.derived';originalOwner:string|null;parentId:string});
export interface Shot {
  grid:Record<'body'|'critBody'|'head'|'critHead',number>;probability:Shot['grid'];perHit:number;perShot:number;
  perProjectile:number;perfectBodyPerShot:number;criticalChance:number;headGivenHit:number;hitChance:number;
  headEligible:boolean;critEligible:boolean;
}
export interface Clock {mechanicalIntervalUs:number;spacingUs:number;fullSpanUs:number;delayUs:number;reloadUs:number;recoveryUs:number;
  cycleUs:number;recoveryPolicy:string}
export type StepCurve = [timeUs:number,cumulative:number][];
export interface WindowResult {startUs:number;endUs:number;[metric:string]:number}
export interface RunStatistics {triggers:number;shots:number;projectiles:number;hits:number;misses:number;crits:number;
  headshots:number;reloadsStarted:number;reloadsCompleted:number;ammoSpent:number;kills:number}
interface ResultBase {schema:1;build:BuildNumber;ruleset:string;datasetRevision:string;scenarioRevision:string;buildSpec:InputSpec;
  scenario:ScenarioSpec;weapon:NormalizedWeapon;clock:Clock;assumptions:Record<string,unknown>;
  expected:{type:'expectation.volley';timeUs:number;magazine:number;expected:number}[]}
export interface SimulationResult extends ResultBase {
  kind:'single-target';runId:string;events:CombatEvent[];shot:Shot;target:TargetProfile|(InvincibleTarget&{id:string;pool:'ratio';capacity:'unbounded'});totals:DamageAmounts;
  static:{perHit:number;perShot:number;burstDps:number;theoreticalSustainedDps:number;perMagazine:number;
    perfectBodyBurstDps:number;perfectBodySustainedDps:number};
  curves:Record<'requested'|'effective'|'theoretical',StepCurve>;stats:RunStatistics;
  average:WindowResult;windows:WindowResult[];ttk:{status:'killed'|'censored'|'not-applicable';timeUs:number|null};
  terminal:{condition:'dead'|'armor-broken'|null;timeUs:number|null;remaining:number|'unbounded'};
}
export interface MixtureResult extends ResultBase {
  kind:'hit-weighted-expectation';status:'analytic-only';mix:{denominator:'successful-hits';totalWeight:number;
    members:{target:string;share:number;shot:Shot}[];perHit:number;perShot:number};
  events:[];curves:{theoretical:StepCurve};ttk:{status:'not-applicable';timeUs:null};
}
export type EventExport = Pick<SimulationResult,'schema'|'ruleset'|'build'|'datasetRevision'|'runId'|'scenario'|
  'buildSpec'|'scenarioRevision'|'weapon'|'clock'|'assumptions'|'events'>;
export interface DeltaSeries {status:'overtaken'|'no-overtake';
  crossings:{timeUs:number;from:string;to:string}[];intervals:{startUs:number;endUs:number;leader:string}[];
  points:{timeUs:number;left:number;right:number;delta:number;relativeToRight:number|null;leader:string}[]}
export class Unsupported extends Error {reasons:string[]}
export const EVENT_TYPES:Readonly<Record<EventType,string>>;
export function readProjection(bytes:string|Uint8Array|ArrayBuffer):Promise<Catalog>;
export function normalizeBuild(catalog:Catalog,spec:InputSpec|LegacyLoadoutSpec):NormalizedWeapon;
export function validateTalentControl(control:TalentControl):TalentControl;
export function validateTalentControls(controls:TalentControl[]):TalentControl[];
export type NormalizedScenario = ScenarioSpec & Required<Pick<ScenarioSpec,'firstShotUs'|'clickIntervalUs'|'reserve'|'autoReload'|'seed'|'windows'>>;
export function scenarioSpec(s:ScenarioSpec):NormalizedScenario;
export function clockPolicy(panel:NormalizedWeapon['panel'],s:NormalizedScenario):Clock;
export function firingTimeline(panel:NormalizedWeapon['panel'],s:NormalizedScenario,clock:Clock):Generator<{
  type:'weapon.fire'|'reload.start'|'reload.complete'|'weapon.ready';timeUs:number;magazine:number;
  ammoBefore?:number;ammoAfter?:number;loaded?:number;reserve?:number|'unbounded'}>;
export function simulate(catalog:CombatCatalog,spec:CombatBuild,scenario:CombatScenario):CombatRun;
export function simulate(catalog:Catalog,spec:InputSpec,scenario:ScenarioSpec):SimulationResult|MixtureResult;
export function compare(catalog:CombatCatalog,builds:CombatBuild[],scenario:CombatScenario,metric?:Metric):CombatComparison;
export function compare(catalog:Catalog,builds:InputSpec[],scenario:ScenarioSpec,metric?:'effective'|'requested'|'theoretical'):
  {schema:1;build:BuildNumber;scenarioId:string;metric:string;runs:(SimulationResult|MixtureResult)[];pairs:(DeltaSeries & {left:string;right:string})[]};
export function compareCurves(a:StepCurve,b:StepCurve,durationUs:number):DeltaSeries;
export function aggregateEvents(events:CombatEvent[]):{totals:{[K in keyof DamageAmounts]:number|null};stats:RunStatistics};
export function exportEvents(result:SimulationResult):EventExport;
export function readEventExport(bundle:string|EventExport):{bundle:EventExport}&ReturnType<typeof aggregateEvents>;
export function windowDps(curves:Record<string,StepCurve>,startUs:number,endUs:number):WindowResult;

export type WeaponSlot = 'primary'|'secondary'|'sidearm';
export type GearSlot = 'mask'|'chest'|'holster'|'backpack'|'gloves'|'kneepads';
export type Metric = 'effective'|'requested'|'theoretical';
export type CombatControl = TalentControl|{uid:string;mode:'initial';stacks:number}|{uid:string;mode:'start';timeUs:number}|
  {uid:string;mode:'coverage';fraction:number;denominator:'combat-time';distribution:'periodic';periodUs:number};
export interface EquippedPrototype {
  /** Keys are native declared slot indices, including gaps for skipped declarations. */
  attributes:Record<string,{attribute:string;pool:string;percentile?:number}>;
  ordinaryTalent?:string|null;
  augment?:{uid:string;level:number;mode?:string;efficiency?:number;enabled?:boolean}|null;
  /** replace:N then replaceValues:N. Each declared slot may be picked once across both operations. */
  layout?:{uid:string;mode?:'PvE'|'PvP';targets?:Record<string,number|'skip'>;skipTalent?:boolean}|null;
}
export interface EquippedWeapon {
  holstered?:boolean;
  uid:string;quality?:string;rolls?:{id:string;value:number}[];prototype?:EquippedPrototype;mods?:Record<string,string>;talent?:string;expertise?:number;
}
export interface EquippedGear {
  uid:string;rolls?:{rule:string;value:number}[];prototype?:EquippedPrototype;mods?:{id:string;value:number}[];talent?:string;
}
export interface LoadoutSpec extends Versioned {
  kind:'loadout';weapons:Partial<Record<WeaponSlot,EquippedWeapon>>;gear:Partial<Record<GearSlot,EquippedGear>>;
  active?:WeaponSlot;watch?:Record<string,number>;specialization?:{uid:string;talents:string[]};modifiers?:AttributeModifier[];
  extraMechanisms?:{whiplash?:boolean};
  combatRevision?:string;datasetRevision?:string;startupUs?:number;talents?:CombatControl[];
}
export type CombatBuild = LoadoutSpec | (InputSpec & {startupUs?:number;talents?:CombatControl[];talent?:string;
  skillTier?:number;combatRevision?:string;panelGroups?:Partial<Record<'weapon'|'gear'|'reload'|'rpm'|'range',number>>});
export interface NpcInput {
  kind:'npc';uid:string;id:string;route:'health-only';level?:30|40;difficulty?:number;party?:number;
  aimsAtPlayer?:boolean;mechanical?:boolean;repeat?:boolean;outOfCover?:boolean;outOfCoverRatio?:number;
}
export type NpcArchetype = 'assault'|'rusher'|'sniper'|'heavy'|'tank'|'bigdog';
export type NpcRole = 'None'|'Veteran'|'Elite'|'Named';
export interface RepresentativeNpcSelection {
  archetype:NpcArchetype;role:NpcRole;level?:40;difficulty?:1|2|3|4|5;party?:1|2|3|4;escalationTier?:0|1|2|3|4;
}
export interface RepresentativeNpcSummary {archetype:NpcArchetype;uid:string;name:string;validRoles:NpcRole[]}
export interface RepresentativeNpcProjection extends RepresentativeNpcSummary {
  role:NpcRole;health:number;nativeArmor:number;ordinaryArmor:number;part:number;armorRatioForBurst:number;
  headEligible:boolean;mechanical:boolean;plateNote:string|null;
}
export interface NpcPresetInput extends RepresentativeNpcSelection {
  kind:'npc-preset';id?:string;name?:string;fixedForBurst?:boolean;repeat?:boolean;outOfCover?:boolean;outOfCoverRatio?:number;
  critEligible?:boolean;spawnUs?:number;wave?:number;xM?:number;
}
export interface EntityInput {
  id:string;health?:number|'unbounded';armor?:number|'unbounded';part?:number|'unbounded';
  spawnUs?:number;wave?:number;xM?:number;immune?:boolean;resistance?:number;bodyMultiplier?:number;repeat?:boolean;
  headEligible?:boolean;critEligible?:boolean;outOfCover?:boolean;outOfCoverRatio?:number;mechanical?:boolean;aimsAtPlayer?:boolean;
}
export type CombatTarget = (TargetProfile & {mechanical?:boolean;aimsAtPlayer?:boolean})|TargetMixture|InvincibleTarget|NpcPresetInput|NpcInput|EntityInput|
  {kind:'entities';members:(EntityInput|(NpcInput&EntityInput)|TargetProfile|(InvincibleTarget&{spawnUs?:number;wave?:number;xM?:number})|NpcPresetInput)[]};
export interface CombatScenario extends Omit<ScenarioSpec,'target'> {
  target:CombatTarget;switchUs?:number;windowUs?:number;
  actions?:{type:string;timeUs:number;[field:string]:unknown}[];conditions?:Record<string,unknown>;
  team?:{uid:string;source:string;recipient:'player'|'target';startUs:number;endUs:number;targetId?:string;
    distanceM?:number;radiusM?:number;hitDistanceM?:number;enemyDistanceM?:number;chest?:boolean;backpack?:boolean}[];
  kills?:{mode:'entity'|'none'}|{mode:'manual';times:({timeUs:number}&Record<string,unknown>)[]}|
    {mode:'fixed'|'random';firstUs:number;intervalUs:number;tags?:Record<string,unknown>};
  policies?:{random?:'sampled'|'expected';trigger?:'next-shot'|'trigger-shot';pellets?:'per-pellet'|'per-volley';reload?:'snapshot-start'|'dynamic-progress';
    crossing?:'target-default'|'stop-unknown'|'discard'|'carry-request';lethal?:'requested'|'effective';transfer?:'requested'|'effective';
    teamBands?:'strongest'|'different-ranges';pummelKill?:'body'|'weapon';repairBasis?:'requested'|'effective'};
}
export type SupportStatus = 'conditional'|'approximate'|'partial'|'outside'|'missing'|'unimplemented';
export interface TalentSupport {
  teamAdapter?:string;teamRecipient?:'player'|'target';
  uid:string;name:string;native:string;adapter?:string;status:SupportStatus;outsideWeaponDps:boolean;hasDynamicState:boolean;source:string;reason:string;
  params:number[];controls:CombatControl['mode'][];features:string[];graphs:string[];rules:[string,number][];
}
export interface CombatCatalog extends Catalog {
  prototypes?:PrototypeDatabase;
  combat:{schema:2;revision:string;baseRevision:string;build:BuildNumber;prototypeCatalog:string;prototypeView:string;inputs:Record<string,string>;
    items:Record<string,{name:string;slot:GearSlot;wikiId:string;quality:string}>;
    talents:Record<string,{name:string;native:string;source:string}>;npcs:Record<string,{name:string;native:string;
      group:string;source:string;profile:string|null;parts:string[]}>;
    grants:Record<string,Record<string,string[]>>;sets:Record<string,{name:string;quality:string}>;
    attachments:Record<string,{name:string;tags:string[];source:string}>};
}
export interface Fighter {
  id:string;uid:string|null;category:string|null;slot:WeaponSlot;source:'panel'|'model'|'loadout';
  panel:Omit<Panel,'mode'>&{mode:FireMode|'BurstFireEvent'|'BinaryFireEvent'|'ChargedFireEvent'};
  controls:{def:TalentSupport;control:CombatControl}[];contributions:{source:string;stat:string|null;value:number;name?:string}[];
  unlocked:{set:string;name:string;pieces:number;virtual:number;slot:GearSlot|null}[];cores:Record<'red'|'blue'|'yellow',number>;
  prototypeAugments?:{echoChance:number;paradoxChance:number;paradoxRefill:number};
  weaponTalentUid?:string|null;
  extraMechanisms?:{whiplash?:{cooldownUs:number;legUs:number;roundTripUs:number;basis:'standing-full-animation-phases'}};
}
interface CombatResultBase {
  schema:2;build:BuildNumber;ruleset:string;datasetRevision:string;combatRevision:string;
  buildSpec:CombatBuild;weapon:Fighter;scenario:CombatScenario;clock:Clock;events:CombatEvent[];
  expected:{timeUs:number;type:'expectation.volley';expected:number;magazine:number;rpm?:number}[];
  average:WindowResult;windows:WindowResult[];
}
export interface CombatTrace extends CombatResultBase {
  kind:'combat-trace';runId:string;scenarioRevision:string;assumptions:Record<string,unknown>;
  paradox?:{returnLimit:number;initial:number;probability:number;expectedShots:number;log10Shots:number|null;eventualDepletion:boolean};
  shot:Shot;conditionalGrids:Record<'armor'|'health',Record<'ooc'|'cover',Shot['grid']>>;
  curves:Record<Metric,StepCurve>;totals:DamageAmounts;stats:RunStatistics;
  static:{burstDps:number|null;theoreticalSustainedDps:number|null;perMagazine:number;[field:string]:unknown};
  effects:{id:string;name:string;cap:number;mode:CombatControl['mode'];history:StepCurve}[];
  deaths:{id:string;timeUs:number;takenUs:number;exact:boolean}[];targets:Record<string,unknown>[];
  ttk:{status:'killed'|'candidate'|'unresolved'|'censored'|'not-applicable';timeUs:number|null;candidateUs?:number};
}
export interface CombatMixture extends CombatResultBase {
  kind:'hit-weighted-expectation';events:[];mix:MixtureResult['mix'];curves:{theoretical:StepCurve};
  ttk:{status:'not-applicable';timeUs:null};
}
export type CombatRun = CombatTrace|CombatMixture;
export interface CombatAnalysis {
  rolling:Partial<Record<Metric,{width:number;series:StepCurve;peak:{startUs:number;endUs:number;dps:number}|null}>>;
  sources?:Record<string,{requested:number;effective:number}>;magazines?:Record<string,number>;
  talents?:{id:string;name:string;mode:string;average:number;max:number;coverage:number;firstTriggerUs:number|null;fullUs:number|null}[];
  firstShotUs?:number|null;reloadUs?:number;fireUs?:number;reloadShare?:number;fireShare?:number;
  states?:{name:string;kind:string;target:string;history:StepCurve;average:number;max:number;coverage:number}[];
}
export interface CombatComparison {
  schema:2;build:BuildNumber;scenarioId:string;metric:Metric;randomPolicy:string;runs:(CombatRun&{analysis:CombatAnalysis})[];
  pairs:(DeltaSeries&{left:string;right:string;firstLead:{timeUs:number;leader:string}|null})[];
}
export interface ScanOptions {param?:string|null;uid?:string;min?:number;max?:number;step?:number;samples?:number;metric?:Metric}
export interface Distribution {n:number;mean:number;p05:number;median:number;p95:number;min:number;max:number}
export interface LabConfiguration {schema:2;build:BuildNumber;builds:CombatBuild[];scenario:CombatScenario;
  dataRevision?:string;preset?:string;scan?:ScanOptions|null}
export type CombatExport = Pick<CombatTrace,'schema'|'ruleset'|'build'|'datasetRevision'|'combatRevision'|'runId'|'scenario'|
  'scenarioRevision'|'buildSpec'|'clock'|'assumptions'|'events'>;
export function readCombatCatalog(base:string|Uint8Array|ArrayBuffer,combat:string|Uint8Array|ArrayBuffer):Promise<CombatCatalog>;
export interface NativeText {guid:string;en:string|null;zh:string|null;enSource?:string}
export interface PrototypeItem {
  wikiId:string;recordId:string;modelUid:string;source?:string;config:string;socketOwner:string|null;genType:string|null;
  name:NativeText|null;
  kind:string;status:string;baseQualities:string[];layoutType:string;layoutSubType:string;
  asset_ref:string;image?:string|null;sprite:string|null;
}
export interface PrototypeLayout {
  name:NativeText|null;description:NativeText|null;source?:string;type:string;subType:string;minExpertise:number;
  unlockedByDefault:boolean;quality:string;sprite:string;tags:string[];sourceInfo:string[];
  add:{attribute:string;pve:number;pvp:number;pvpAuthored:boolean}[];replace:{attribute:string;pve:number;pvp:number;coreOnly:boolean;pvpAuthored:boolean}[];
  /** Absolute percentiles within the target roll's range, including 0 for the lower endpoint. */
  replaceValues:{pve:number;pvp:number;pvpAuthored:boolean}[];replaceTalent:string|null;
}
type SlotProfile = {attributeSlots:string|null;talentSlots:string|null};
type PrototypeSocket = {socket:string;minimum:string;maximum:string;tags:string[];excluded:string[];preattached:string|null;blocked:boolean};
export interface PrototypeDatabase {
  schema:1;build:BuildNumber;generation:string;revision:string;level:number;view?:'loadout';
  powerBounds:[number,number];inputs?:string[];client:{status:string;source?:string;sha256?:string};
  excluded:Record<string,string>;localization:Record<string,{status:string;text:string|null;en:string|null;officialZh:string|null;enSource:string|null;pack?:string}>;
  attributeLabels:Record<string,{sourceKey:string;text:string|null;status:string}>;
  items:Record<string,PrototypeItem>;layouts:Record<string,PrototypeLayout>;
  configs:Record<string,SlotProfile&{source?:string;definition?:string;primaryRange:string|null;baseSlots:Record<string,SlotProfile>}>;
  slotGroups:Record<string,{source?:string;definition?:string;line?:number;slots:Omit<PrototypeSlot,'index'>[]}>;
  sockets:Record<string,{slots:PrototypeSocket[]}>;
  primaryRanges:Record<string,{fields:{myAttribute?:string;myMin?:string;myMax?:string}}>;
  primaryCurves:Record<string,{genTypes:Record<string,number>;qualityModifiers:Record<string,number>;brackets:Record<string,string>[];
    levelValues?:Record<string,Record<string,number>>}>;
  unresolvedSlots:Record<string,{slot:number;attribute:string;reason:string}[]>;
  attributePools:Record<string,{alias:string;source?:string;line?:number}|{source?:string;line?:number;removed:string[];
    rolls:Record<string,{requiredLevel:number;qualityModifier:number;prototypeMax:number;powerEndpoints:[number,number];
      baseModifiers:Record<string,number>;baseDisplayEndpoints?:Record<string,[string,string]>;maxCurveAtMinPower:number;
      rollEndpoints?:[number,number];rangeQueryEndpoints?:[number,number];displayEndpoints?:[string,string]}>}>;
  talentPools:Record<string,{alias:string;source?:string;line?:number}|{source?:string;line?:number;members:string[];removed:string[]}>;
  augments:Record<string,{name:NativeText;description:NativeText;sprite:string;source?:string;
    branches:Record<string,{parameters:{attribute:string;value:number;levelValues?:number[];displayValues?:string[]}[];
      curves:{attribute:string;A:number;B:number;C:number}[]}>;script?:{uid:string;source:string;graph:string}}>;
  attributes:Record<string,{key:string;label:NativeText|null;inactiveName?:NativeText&{enabled:false;embeddedEn:string|null};formula:string|null;unit:string;bonus:string;roles:string[];
    wikiAttributeIds:string[];formulaInputs?:string[];consumers?:string[];categories:string[];decimals:number;rounding:string;sign:boolean}>;
  replacementTalents:Record<string,{source?:string;name:NativeText|null;sprite:string|null;description:NativeText|null}>;
  ordinaryTalentSprites:Record<string,string|null>;
  sprites:Record<string,{asset_refs:string[]}>;
  system:{quality:string;qualityOrder:string[];minItemLevel:number;upgradeCost:number;changeLayoutCost:number;
    levelCosts:number[];changeAugmentCosts:number[];terminalChanceSettings:number[];panelOverrides:Record<string,string>;
    conversionBlueprints:string[];sourceInfo:Record<string,{introductionLevel:number;tags:string[];text:NativeText}>;
    seasonBonuses:{grants:{attribute:string}[];tuning:{attribute:string}[]};
    currency:{uid:string;binding:string;source?:string;name:NativeText;description:NativeText;sprite:string};xp:{myPrototypeMaxLevel:number;requiredForNextLevel?:number[]}};
  acquisition?:{caches:Record<string,{source:string;lootTables:string[];sprite:string|null}>;resources:Record<string,{source:string;currency:string}>;
    lootTables:Record<string,{source:string;role:string;groups:unknown;itemSelectors?:{field:string;line:number;tags:string[]}[]}>;
    entryPoints:Record<string,{source:string;type:string;refs:string[]}>};
}
export interface PrototypeSlot {
  index:number;pools:string[];preset?:string;presetPercentage?:number;isNamedAttribute?:boolean;isCoreAttribute?:boolean;
  isNamedTalent?:boolean;isAugment?:boolean;isRemoved?:boolean;generationStatus?:'skipped-unmatched-preset';fixedDisplay?:string;fixedDisplays?:Record<string,string>;
}
export function readPrototypeCatalog(catalog:CombatCatalog,bytes:string|Uint8Array|ArrayBuffer):Promise<PrototypeDatabase>;
export function withPrototypeCatalog(catalog:CombatCatalog,protoDb:PrototypeDatabase):CombatCatalog & {prototypes:PrototypeDatabase};
export function prototypeText(db:PrototypeDatabase,binding:NativeText|string|null,language?:'zh'|'en'):{text:string|null;language:'zh'|'en'|null;status:string};
export function prototypeIcon(db:PrototypeDatabase,object:string|{asset_ref?:string|null;sprite?:string|null},
  assetManifest?:{prototypeAssets:Record<string,string>}):{key:string;url:string|null}|null;
export function equipmentQualityOptions(catalog:CombatCatalog,db:PrototypeDatabase,uid:string,
  instance?:{quality?:string;level?:number;expertise?:number;requiredExpertise?:number}):{
  uid:string;modelUid:string;ordinaryQualities:string[];prototype:boolean;status:string;level:number;upgradeCost:number;
  upgradeStatus:'ineligible'|'requires-instance-and-account';upgradeBlocks:string[]};
export function prototypeOptions(db:PrototypeDatabase,uid:string,filters?:{quality?:string;expertise?:number;unlockedLayouts?:Iterable<string>;currentAttributes?:(string|null)[];recalibration?:boolean}):{
  item:PrototypeItem;quality:string;attributes:(PrototypeSlot&{choices:{attribute:string;pool:string}[];issue:string|null;instanceIndex:number|null;
    fixedAttribute:string|null;fixedPercentage:number|null;schematicReplaceable:boolean;status:'generated'|'requires-review'|'skipped-unmatched-preset'})[];
  ordinaryTalents:(PrototypeSlot&{choices:string[]})[];augment:(PrototypeSlot&{choices:string[]})|undefined;
  layouts:string[];sockets:PrototypeSocket[]};
export function prototypeAttributeRoll(db:PrototypeDatabase,uid:string,index:number,attribute:string,pool:string,percentile?:number,quality?:string,options?:{recalibration?:boolean}):number;
export function prototypeAttributeRange(db:PrototypeDatabase,uid:string,index:number,attribute:string,pool:string,quality?:string,options?:{recalibration?:boolean}):{
  min:number;max:number;display:[string,string];unit:string;bonus:string;fixedAttribute:boolean;fixedPercentile:boolean;requiresInstance:boolean};
export function prototypePrimaryStats(catalog:CombatCatalog,db:PrototypeDatabase,uid:string,quality?:string):{
  attribute:string|null;quality:string;genType:string|null;power:number;scale:number|null;armor:number|null;physicalNear:number|null;
  physicalFar:number|null;pellets:number|null;baseVolley:number|null;status:string;combatApplied:false};
type SchematicParameter = {attribute?:string;coreOnly?:boolean;value:number;source:'native'|'schema-default'};
export function prototypeSchematicParameters(db:PrototypeDatabase,uid:string,mode?:'PvE'|'PvP'):{
  mode:'PvE'|'PvP';add:SchematicParameter[];replace:SchematicParameter[];replaceValues:SchematicParameter[];replaceTalent:string|null;combatApplied:false};
export function prototypeLayoutTargets(db:PrototypeDatabase,uid:string,layoutUid:string,currentAttributes:(string|null)[]):{
  replace:number[][];replaceValues:number[][];talent:number[];instanceTargets:{replace:number[][];replaceValues:number[][]}};
export function prototypeAugmentParameters(db:PrototypeDatabase,uid:string,level:number,mode?:string,efficiency?:number):{
  attribute:string;raw:number;display:string;panelAttribute:string|null;panelValue:number|null}[];
export function prototypeAugmentPreview(db:PrototypeDatabase,uid:string,level:number,options?:{mode?:string;efficiency?:number}):{
  level:number;mode:string;branch:string;parameters:ReturnType<typeof prototypeAugmentParameters>;efficiency:number|null;
  nextLevelXp:number|null;nextLevelCoreCost:number|null;combatApplied:false};
export function resolveFighter(catalog:CombatCatalog,build:CombatBuild,slot?:WeaponSlot):Fighter;
export function describeTalent(catalog:CombatCatalog,uid:string):TalentSupport;
export function weaponSupport(catalog:CombatCatalog,weapon:WeaponDefinition):{uid:string;name:string;fixed:string[];status:SupportStatus;reasons:string[]};
export function npcProjection(catalog:CombatCatalog,spec:NpcInput):{health:number;nativeArmor:number;name:string;source:string;parts:string[];limitation:string};
export function representativeNpcs(catalog:CombatCatalog,difficulty?:RepresentativeNpcSelection['difficulty']):RepresentativeNpcSummary[];
export function representativeNpc(catalog:CombatCatalog,selection:RepresentativeNpcSelection):RepresentativeNpcProjection;
export function simulateCombat(catalog:CombatCatalog,build:CombatBuild,scenario:CombatScenario):CombatRun;
export function analyze(run:CombatRun):CombatAnalysis;
export function compareCombat(catalog:CombatCatalog,builds:CombatBuild[],scenario:CombatScenario,metric?:Metric):CombatComparison;
export function sensitivity(catalog:CombatCatalog,builds:CombatBuild[],scenario:CombatScenario,options:ScanOptions):{
  param?:string|null;rows:{value:number|null;builds:(Distribution&{id:string})[];pairedDifference:Distribution|null}[];
  unit:'DPS';samples:number;seed:number;randomPolicy:string};
export function readConfiguration(catalog:CombatCatalog,input:unknown):LabConfiguration;
export function writeConfiguration(catalog:CombatCatalog,config:LabConfiguration):string;
export function exportEvents(result:CombatTrace):CombatExport;
export function readEventExport(bundle:CombatExport):{bundle:CombatExport}&ReturnType<typeof aggregateEvents>;
