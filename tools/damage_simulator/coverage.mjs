import {readFile, writeFile} from 'node:fs/promises';
import {readCombatCatalog,grantOptions,nativeCategory,statistic} from '../../simulator/catalog.mjs';
import {describeTalent,weaponSupport} from '../../simulator/mechanisms.mjs';
import {defaultWeapon,resolveFighter} from '../../simulator/loadout.mjs';
import {readPrototypeCatalog,withPrototypeCatalog} from '../../simulator/prototypes.mjs';
import {NON_DPS_ADAPTERS} from '../../simulator/wiki-ui/ui-helpers.mjs';

const root=new URL('../../',import.meta.url);
const json=name=>readFile(new URL('data/damage-simulator/'+name+'.json',root),'utf8');
const basic=await readCombatCatalog(await json('projection'),await json('combat'));
const db=await readPrototypeCatalog(basic,await json('prototypes'));
const catalog=withPrototypeCatalog(basic,db), combat=catalog.combat;
const dest=new URL('evidence/damage-simulator/coverage-'+catalog.build+'.md',root);
const labels={full:'完整',partial:'部分',pending:'可量化待接入',outside:'循环外／范围排除',unknown:'证据不足'};
const grade=(kind,reason)=>({kind,reason});
const additionalPartial=new Set(['chameleon','liberty','chatterbox','pummel','standGround','actumEst','mosquito','firmIntent','afterburn','apexChest','virtuoso','umbra','adaptation','breatheFree']);
function talentGrade(uid) {
  const d=describeTalent(catalog,uid), aug=db.augments[uid];
  if (aug) {
    const name=aug.name.en;
    if (name==='Paradox') return grade('full','普通单弹丸按枪判定，普通八弹丸按奇偶合并。每枪最多请求补 2 发，有限弹容和溢出计入期望与输出循环。两档靶场实测已验收。');
    if (name==='Echo') return grade('partial','独立原型通道读取最终概率。齐射监听次数与多件叠加仍有实机边界。');
    if (name==='Amalgam') return grade('unknown','显示面板概率与冷却，随机异常的分布、时长及派生伤害未进入正式事件。');
    return grade('outside','可预览配装后的实际参数。'+({Anomaly:'治疗依据技能伤害。',Entropy:'基础装甲转生命值。',Trapper:'延长控制状态时长；当前武器场景使用给定时长。',Synesthesia:'命中减少技能冷却。',Atomize:'改变手雷半径与伤害。',Quantum:'提供限时伤害抗性。'}[name]??'无普通武器伤害写入。'));
  }
  if (d.adapter==='plague') return grade('outside','维护者明确排除。正式页面只结算鼠疫子弹，叠层跳伤和传播保留在研究工作台。');
  if (NON_DPS_ADAPTERS.has(d.adapter)) return grade('outside',d.reason);
  if (d.displayTag==='fixed-active') return grade('full','固定效果已在原生型号或装备属性槽结算。');
  if (d.native==='talent_exotic_pistol_faster_than_reloading') return grade('partial','联动模式追踪收枪就绪、换枪两段时钟与主副武器补匣。主动使用此手枪时的专属射速和武伤尚未接入。');
  if (d.adapter) return grade(['partial','approximate'].includes(d.status) || additionalPartial.has(d.adapter)?'partial':'full',d.reason);
  if (d.scope) return grade(d.scope,d.reason);
  if (d.outsideWeaponDps || d.status==='outside') return grade('outside',d.reason);
  return grade(d.status==='missing'?'unknown':'pending',d.reason);
}
function combined(rows) {
  if (!rows.length || rows.every(r=>r.kind==='outside')) return 'outside';
  if (rows.every(r=>r.kind==='full')) return 'full';
  return rows.length===1?rows[0].kind:'partial';
}
const talents=new Map(Object.keys(combat.talents).map(uid=>[uid,talentGrade(uid)]));
const byUid=uid=>talents.get(uid);
const effects=new Map(), armors=[], models=[], prototypes=[];
for (const [id,set] of Object.entries(combat.sets)) {
  const rows=set.effects.map(e=>{
    if (e.value===null) return byUid(e.id.split('_').at(-1).toUpperCase());
    const stats=Object.values(nativeCategory).map(k=>statistic(e.name,k)).filter(Boolean);
    return stats.length ? grade(stats.every(s=>['recoilBonus','spreadBonus','switchSpeedBonus'].includes(s))?'partial':'full',e.name+'进入原生配装属性；命中率与切枪时间按场景输入。')
      : grade('outside',e.name+'不直接写入本轮普通武器射击、弹匣或装填。');
  });
  effects.set(id,{name:set.name,kind:combined(rows),rows});
}
for (const [uid,item] of Object.entries(combat.items)) {
  const {fixed}=grantOptions(catalog,uid,item.quality);
  const source=effects.get(item.wikiId);
  const rows=source?[...source.rows]:[];
  rows.push(...fixed.map(byUid));
  // All catalog armor can contribute its own legal rolls. Enumerate the distinguishing effect separately.
  armors.push({uid,name:item.name,quality:item.quality,kind:combined(rows),detail:[source?.name,...fixed.map(u=>combat.talents[u].name)].filter(Boolean).join('、')||'独立属性槽，无专属伤害天赋'});
}
for (const w of catalog.weapons) {
  const result=weaponSupport(catalog,w), slot=w.category==='Pistol'?'sidearm':'primary';
  const blocked=[...result.reasons];
  if (!blocked.length) try {
    const fixed=grantOptions(catalog,w.uid,w.quality).fixed;
    resolveFighter(catalog,{schema:1,build:catalog.build,id:w.name,kind:'loadout',active:slot,gear:{},
      weapons:{[slot]:defaultWeapon(catalog,w)},talents:fixed.filter(u=>!describeTalent(catalog,u).adapter || NON_DPS_ADAPTERS.has(describeTalent(catalog,u).adapter)).map(uid=>({uid,mode:'off'}))});
  } catch(error) {blocked.push(error.message);}
  const fixed=result.fixed.map(byUid);
  const kind=blocked.length?(w.kind==='signature'?'outside':result.status==='unimplemented'?'pending':'unknown'):
    fixed.some(r=>['partial','pending','unknown'].includes(r.kind)) || result.fixed.some(u=>{const d=describeTalent(catalog,u);return d.adapter==='plague' || d.displayTag==='baseline-only';})?'partial':'full';
  models.push({uid:w.uid,name:w.name,kind,blocked,detail:blocked.join('、')||result.fixed.map(u=>combat.talents[u].name+'（'+labels[byUid(u).kind]+'）').join('、')||'普通发射路径；可选天赋按所选 UID 另计'});
}
for (const [uid,item] of Object.entries(db.items)) {
  const model=item.layoutType==='Weapon'?models.find(w=>w.uid===item.modelUid):effects.get(item.wikiId);
  prototypes.push({uid,name:item.name?.zh??uid,kind:model?.kind??'outside',detail:(item.layoutType==='Weapon'?'共用武器型号 ':'共用装备系列 ')+(model?.name??'自制部件，仅有属性槽')});
}
const cell=v=>String(v).replace(/\|/g,'／').replace(/\s+/g,' ').trim();
const out=['# 配装伤害模拟器计算覆盖明细','',
'游戏 build '+catalog.build+'。按正式 Wiki 的配装解析、自动开关、事件消费者及属性写入分级。武器表还用合法出厂词条逐型号实际调用 resolveFighter。普通武器循环限普通 PvE；研究工作台的额外能力单独注明。','',
'天赋按原生 UID 去重，普通、完美和不同专精阶各保留一行。原型强化和联动属于同一批 UID，子表不可与总数相加。已实现的静态被动和装备槽位也计入。完整表示该行在给定场景内的普通武器写入已覆盖；部分也包括监听、时序、联动或派生伤害仍有边界的机制。实际某个目标或某次射击可贡献零。','',
'武器看普通射击和固定效果，可选天赋另查天赋表。套装逐档核对；合集含不同状态时计部分。防具表按独立系列／固定效果分级，通用词条另行结算。原型物品表引用其型号或系列，方案改变的属性和所授天赋按变更后参数计算。','',
'| 对象 | 总数 | '+Object.values(labels).join(' | ')+' |','|---|---:|---:|---:|---:|---:|---:|'];
function summary(title,rows) {
  const nums=Object.keys(labels).map(k=>rows.filter(r=>r.kind===k).length);
  if (nums.reduce((a,b)=>a+b,0)!==rows.length) throw Error('Unclassified '+title);
  out.push('| '+[title,rows.length,...nums].join(' | ')+' |');
}
summary('原生天赋 UID', [...talents.values()]); summary('其中原型强化',Object.keys(db.augments).map(byUid));
summary('武器型号',models);
for (const [type,title] of [['Orange','品牌套装'],['GearSet','装备组']])
  summary(title,[...effects].filter(([id])=>combat.sets[id].quality===type).map(([,s])=>s));
summary('常规装备库防具（含具名与奇特）',armors);summary('其中奇特防具',armors.filter(a=>a.quality==='Exotic'));
summary('原型可选物品身份',prototypes);
out.push('','普通武器基础路径通过 '+models.filter(w=>!w.blocked.length).length+' / '+models.length+'。原型登记 '+Object.keys(db.layouts).length+' 个方案。原生文件链接按当前维护工程解析。','');
function table(title,head,entries) {
  out.push('## '+title,'','| '+head.join(' | ')+' |','|'+head.map(()=>'---').join('|')+'|',...entries.map(row=>'| '+row.map(cell).join(' | ')+' |'),'');
}
for (const [kind,label] of Object.entries(labels)) {
  const rows=[...talents].filter(([,g])=>g.kind===kind).map(([uid,g])=>{
    const t=combat.talents[uid];
    return ['['+t.name.replace(/\s+/g,' ')+'](<../../resources/game/current/raw_files/'+t.source+'>)',uid,t.grants.join(' / '),g.reason];
  });
  table('天赋 · '+label,['天赋及原件','原生 UID','授予入口','覆盖与原因'],rows);
}
table('品牌与装备组的每个解锁档',['系列','门槛','效果','覆盖','原因'],Object.entries(combat.sets).flatMap(([id,s])=>
  s.effects.map((e,i)=>[s.name,e.pieces+'件'+(e.slot?' · '+e.slot:''),e.value==null?combat.talents[e.id.split('_').at(-1).toUpperCase()].name:e.name,labels[effects.get(id).rows[i].kind],effects.get(id).rows[i].reason])));
for(const [title,entries] of [['武器',models],['防具',armors],['原型物品绑定',prototypes]])
  table(title,['名称','物品 UID','覆盖','型号、固定效果或限制'],entries.map(r=>[r.name,r.uid,labels[r.kind],r.detail]));
const report=out.join('\n');
if (process.argv.includes('--write')) await writeFile(dest,report);
else if (process.argv.includes('--check')) {
  if (await readFile(dest,'utf8')!==report) throw Error('覆盖明细与实际投影或消费者不一致');
} else console.log(report.slice(0,report.indexOf('## 天赋')));
