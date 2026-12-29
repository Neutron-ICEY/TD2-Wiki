import {check, configRevision, freeze, keys, number, optional, Unsupported, validateTalentControls, version} from './contracts.mjs';
import {critChance, manualHeadFloor, modelAttributes, sumModifiers, validatePanel} from './attributes.mjs';

export function normalizeBuild(catalog, spec) {
  version(spec);
  check(spec.build === catalog.build,'Build and projection differ');
  if (spec.kind === 'loadout') {
    validateTalentControls(optional(spec.talents,[]));
    throw new Unsupported(['full-loadout:M3']);
  }
  check(['panel','model'].includes(spec.kind),'Unknown build input');
  const baseKeys = ['schema','build','id','kind','modifiers','datasetRevision'];
  if (spec.datasetRevision !== undefined) check(spec.datasetRevision === catalog.revision,'Stale dataset revision');
  keys(spec,[...baseKeys,...(spec.kind === 'panel' ? ['panel','category'] : ['uid','quality','level','mode'])],'build');
  const sums = sumModifiers(optional(spec.modifiers,[]),spec.kind);
  let w, panel;
  if (spec.kind === 'panel') {
    const source = spec.panel;
    panel = {...source, pellets:optional(source.pellets,1),mode:optional(source.mode,'FullAutoFireEvent'),
      emptyReloadMs:optional(source.emptyReloadMs,source.reloadMs),autoDelayMs:optional(source.autoDelayMs,0)};
    validatePanel(panel);
    panel.criticalChance = critChance(panel.criticalChance,number(optional(panel.criticalCap,0.6),'criticalCap',0,1));
    delete panel.criticalCap;
  } else {
    w = catalog.weapons.find(r => r.uid === spec.uid);
    if (!w) throw new Unsupported(['unknown-model:'+spec.uid]);
    const reasons = [...w.unsupported];
    if (optional(spec.level,40) !== 40 || optional(spec.quality,w.quality) !== w.quality) reasons.push('instance-level-or-quality');
    if (optional(spec.mode,w.mode) !== w.mode) reasons.push('alternate-fire-mode');
    if (reasons.length) throw new Unsupported(reasons);
    const fixedSources = new Set(w.fixedMods.map(m => m.uid));
    check(!(spec.modifiers??[]).some(m=>fixedSources.has(m.source)), 'Fixed attachment already included');
    panel = modelAttributes(w,sums,Number(catalog.formulas.weapondamageheadcap.base),0,manualHeadFloor(spec.modifiers));
    if (panel.rpm <= 0 || panel.magazine < 1) throw new Unsupported(['unfireable-instance']);
    validatePanel(panel);
  }
  return freeze({id:spec.id,uid:w?.uid??null,weaponUid:w?.weaponUid??null,wikiId:w?.wikiId??null,
    category:w?.category??spec.category??null,threatPerBullet:w?.threatPerBullet??null,
    threatAttributeUid:catalog.formulas.threatperbulletfinal.uid,
    emptyReloadBasis:w && w.emptyReloadMs < 0 ? 'regular-duration-for-native-sentinel' : 'provided-duration',
    source:spec.kind, fixedMods:w?.fixedMods.map(m=>m.uid)??[], revision:catalog.revision, inputRevision:configRevision(spec),
    nativeRpmSpread:w?.rpmSpread??null,
    ...(sums.amplifiedDamage && {sums:{amplifiedDamage:sums.amplifiedDamage}}),
    panel:structuredClone(panel),targetBonuses:{health:sums.healthDamage??0,ordinaryArmor:sums.armorDamage??0,outOfCover:sums.outOfCoverDamage??0}});
}
