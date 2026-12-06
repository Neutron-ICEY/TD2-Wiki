import {check,BUILD} from './contracts.mjs';
import {defaultGear,defaultWeapon} from './loadout.mjs';
import {slots} from './catalog.mjs';

export const validationPresets=[
 ['ordinary','基础普通武器','FAMAS 2010 对无限生命靶。观察空匣装填间隙与累计阶梯。'],
 ['grid','暴击与爆头四格','对同一面板分别观察四格伤害、命中后的暴击概率与种子结果。暴头加算有历史证据。'],
 ['loadout','完整普通配装','三把武器与六件防具共同生成面板。更换配件、词条或品牌后检查来源明细。'],
 ['striker','突袭者从零层启动','观察命中加层和每秒分段衰减。停火区间仍然掉层。'],
 ['full','突袭者满层对照','两套相同输入分别自动爬层及始终满层，对比累计伤害。'],
 ['obliterate','抹除动态叠层','抹灭性破坏只在暴击后加层。长时间停火会使层数到期。'],
 ['fast','快手族动态换弹','暴击叠层会缩短下一次装填。对照组固定禁用。'],
 ['kill','击杀触发与首次等待','首次外部击杀之前没有近距离击杀增益。外部击杀数与实体死亡分列。'],
 ['headhunter','猎头者下一发快照','首个有限目标被爆头击杀后，把致命一击带到下一目标。取值点为具名候选。'],
 ['negotiator','谈判者多目标伤害','先标记次目标，再击中主目标。观察独立的派生请求及两个实体的扣池。'],
 ['plague','鼠疫周期伤害及转移','对近邻目标连续开火。死亡转移层数，按一秒周期均摊的候选口径查看来源。'],
 ['charge','复仇女神蓄力','对照普通等待与满蓄力的首发。中间蓄力百分比采用线性候选。'],
 ['ammo','特殊供弹与回力镖','枪弹王者持续供弹与步枪暴击返弹分别记账。检查装填记录和弹量变化。'],
 ['mix','生命与装甲权重混合','按成功命中给生命和普通甲分配权重，观察加权期望。'],
 ['npc','真实 NPC 成长与承伤','选择已核实的成长条件，显示生命与原生护甲。生命池候选只给条件击杀时间。'],
 ['waves','多实体连续击杀','不同时间出现的三名目标有各自容量与出现时间，换靶等待计入全程。'],
 ['team','队友增益及敌方减益','满甲地面控制与投机取巧在指定时间段生效，到期后伤害回落。'],
 ['coverage','天赋覆盖时段对照','相同时间比例放在前半段或后半段。停火使实际增益不同。'],
 ['startup','快慢启动与反超','一组立即开火、一组延后启动但单发更高。查看首次领先和反超时刻。'],
 ['scan','命中率敏感性','重复运行相同种子组，观察命中率扫描的均值、分位和配对差。'],
 ['threat','威胁度事件导出','保留 FAMAS 武器类别及威胁属性。导出的请求、通知和唯一结算可独立校验。'],
 ['tube','逐颗装填与打断','逐颗恢复弹药时手动开火，装填中断后只消费已装入的弹药。'],
 ['burst','M16A2 短点射','检查点射组内与组间的时钟及每扳机发数。'],
 ['binary','无情的双向扳机与范围伤害','按下、释放命中同一目标积累底火。引爆时按目标位置分别结算。'],
 ['timing','当发与下一发增层','切换场景中的触发当发策略，观察相同种子下累计差异。'],
 ['routing','跨白甲与独立部件','单发跨越部件、白甲、生命时比较具名路由。未知路由只报告已知可扣额。'],
 ['swap','换枪与手动装填','主、副、手枪在同一场景中有独立弹匣。按操作时刻切换并手动装填。'],
 ['skill','技能触发和自身状态','外部技能命中触发火花，受击暂时关闭警戒。开关反映在事件与曲线。'],
 ['hollow','空尖弹与击杀标记','命中有状态的目标，击杀后装入空尖弹。后续射击消耗特殊库存并施加出血。'],
 ['shoulder','左右肩攻击与防御基底','持续命中后切换射击肩侧。攻击基底产生单独的伤害请求，防御基底记录加成装甲。'],
 ['trophy','追悼挂饰与三核心','使用完整配装击杀后在指定时刻拾取挂饰。观察拾取前后的短效核心加成和长效武伤层数。'],
 ['shield','盾牌受击与威吓','盾牌受击触发守护者的加成装甲。观察近距离威吓逐层增加、加成装甲到期后清零。层间乘算是候选。'],
 ['motion','死亡女神的移动蓄层','停火并冲刺两秒后开火。观察弹匣限制的初始层数以及每次射击的消耗。'],
 ['shock','圣艾尔莫的下一匣电击弹','满足命中阈值并完成装填后，检查电击弹授予与消耗。电击持续时间使用场景假设。'],
 ['capacitor','电容突击与技能分阶','相同武器和命中，分别按零阶和六阶计算武器伤害。观察停火后的技能伤害层衰减。'],
 ['cover','掩体、压制与限时武伤','进入掩体并压制目标，再离开掩体。检查泰然自若开关、压制叠层和累计伤害变化。'],
 ['chatterbox','话匣子的装填与周围敌人数','从空匣开始，比较话匣子与关闭天赋时的射击间隔。观察附近三名敌人带来的射速层，实体击杀另行返弹。'],
 ['determined','坚决果断的下一发','一次外部爆头击杀后，只将下一次合格命中变为暴击爆头。后续身体伤害回到原值。'],
 ['brazen','霰弹命中数与下一次齐射','使用荆棘逐枚抽取命中。观察上一发达到门槛时，当前齐射的单枚请求额随着上一发实际命中数变化。'],
 ['overwatch','掩体团队增益的启动与去重','两个来源提供掩体掩护。观察十秒爬升后与队友区间重叠时的单发，以及离开掩体后剩余的队友加成。'],
 ['mechanical','机械目标及技能冷却条件','自定义机械目标下比较科技恐惧症和流线。场景在第三秒开始技能冷却，观察两条累计曲线的变化。'],
 ['backfire','逆火的暴伤层与自身流血','逆火命中叠加暴伤。观察换匣时的自身流血请求及停火后层数到期。'],
 ['bee','勤劳小蜜蜂换枪转移','用手枪击中两个不同目标，切回主枪。比较十秒内主枪收到的武伤和到期后的单发。'],
 ['scorpio','天蝎座逐齐射施加状态','单个齐射实际命中才叠一层。观察目标的中毒、混乱、电击和满层承伤。满弹丸时长由此场景指定。'],
 ['heat','铁肺的枪膛预热与降温','持续开火至满热，停火两秒后继续。观察满热后的燃烧、分段降温及装填清热。'],
 ['strega','女巫击杀后的范围标记','死亡位置附近的存活实体分别获得标记。十米外的下一组目标与六十米外的目标具有不同的标记记录。'],
 ['taunt','蚊子之歌的嘲讽事件','普通装甲靶累满层后产生带原生数值和期限的嘲讽事件。展开单发，对照嘲讽前后对白甲的请求伤害。'],
 ['holsterThreat','收枪与拔枪时的威胁修正','观察前十秒主枪发射时的收枪修正。第十一秒换入煽动者，查看射速、武伤和射击威胁修正的变化。'],
];
const base={schema:1,build:BUILD};
export function makePreset(catalog,id) {
  check(validationPresets.some(p=>p[0]===id),'未知预设');
  const db=catalog.combat;
  const lookup=name=>{const t=Object.entries(db.talents).find(([,v])=>v.name===name);check(t,'缺少天赋 '+name);return t[0];};
  const talent=(name,mode='auto',details={})=>({uid:lookup(name),mode,...details});
  const weapon=name=>{const w=catalog.weapons.find(w=>w.name===name);check(w,'缺少型号 '+name);return w;};
  const model=(name='FAMAS 2010',extra={})=>({...base,id:name,kind:'model',uid:weapon(name).uid,...extra});
  const panel=(name='面板 A',extra={})=>({...base,kind:'panel',id:name,panel:{volley:100000,farVolley:60000,
    range:{optimal:25,long:60,limit:100},rpm:600,magazine:30,reloadMs:1800,criticalChance:.5,criticalDamage:.8,headshotDamage:1,...extra}});
  const members=(n=3,hp=280000)=>({kind:'entities',members:Array.from({length:n},(_,i)=>({id:'靶 '+(i+1),health:hp,xM:i*5}))});
  const scene={...base,id:'验证场景',mode:'PvE',durationUs:12_000_000,seed:91,distanceM:10,hitChance:1,headGivenHit:.3,
    target:{id:'主靶',pool:'health',capacity:'unbounded'},windowUs:1_000_000,actions:[],conditions:{armor:1},
    policies:{trigger:'next-shot',pellets:'per-pellet',crossing:'stop-unknown',reload:'snapshot-start'}};
  let builds=[model()],scan=null;
  const single=(t,mode,options)=>{const b=panel();b.talents=[talent(t,mode,options)];builds=[b];};
  const clone=(b,name)=>({...structuredClone(b),id:name});
  function complete() {
    const rifle=weapon('FAMAS 2010'),side=catalog.weapons.find(w=>w.category==='Pistol' && w.kind==='normal' && !w.unsupported.length);
    const b={...base,id:'六槽普通配装',kind:'loadout',weapons:{primary:defaultWeapon(catalog,rifle),secondary:defaultWeapon(catalog,weapon('GR9')),
      sidearm:defaultWeapon(catalog,side)},gear:{},watch:{},active:'primary',talents:[]};
    const chosen=Object.entries(db.items).filter(([,v])=>v.quality==='Orange' && v.rule?.id.startsWith('slot:'));
    slots.forEach((slot,i)=>{
      const candidates=chosen.filter(([,v])=>v.slot===slot && (!db.grants[v.uid]?.OrangeFixed?.length));
      const [uid]=candidates[i%candidates.length];b.gear[slot]=defaultGear(catalog,uid);
    });
    const watch=Object.entries(db.talents).find(([,t])=>t.native==='talent_watch_offense_weapondamage');
    if(watch)b.watch[watch[0]]=25;
    b.weapons.primary.expertise=5;
    return b;
  }
  switch(id) {
  case 'grid':builds=[panel()];break;
  case 'loadout':builds=[complete()];break;
  case 'striker':case 'timing':single('突袭者赌注');scene.actions=[{type:'stop',timeUs:4e6},{type:'fire',timeUs:7e6}];break;
  case 'full':single('突袭者赌注');builds.push(clone(builds[0],'始终满层'));builds[1].talents[0].mode='full';break;
  case 'obliterate':single('抹灭性破坏');scene.durationUs=20e6;scene.actions=[{type:'stop',timeUs:5e6},{type:'fire',timeUs:17e6}];break;
  case 'fast':single('快手族');builds[0].panel.magazine=10;builds.push(clone(builds[0],'关闭快手族'));builds[1].talents[0].mode='off';break;
  case 'kill':single('短兵相接');scene.distanceM=3;scene.kills={mode:'fixed',firstUs:3e6,intervalUs:4e6};break;
  case 'headhunter':single('猎头者');scene.headGivenHit=1;scene.target=members(5,140000);break;
  case 'negotiator':single('敌对谈判');scene.target=members(3,8e6);scene.actions=[{timeUs:0,type:'mark',id:'靶 2'}];break;
  case 'plague':builds=[model('鼠疫')];scene.target=members(4,2600000);scene.durationUs=24e6;break;
  case 'charge':builds=[model('复仇女神')];scene.conditions.chargeSeconds=2;break;
  case 'ammo':builds=[model('枪弹王者'),{...panel('回力镖对照'),talents:[talent('回力镖')]}];break;
  case 'mix':builds=[model('FAMAS 2010',{modifiers:[{source:'生命伤害词条',scope:'target',op:'add',stat:'healthDamage',value:.21}]})];
    scene.target={kind:'mixture',denominator:'successful-hits',members:['health','ordinaryArmor'].map((pool,i)=>({weight:i+1,target:{id:pool,pool,capacity:'unbounded'}}))};break;
  case 'npc':{
    const uid=Object.keys(db.npcs).find(u=>db.npcs[u].native==='cle_assault');
    scene.target={id:'净化者突击兵',kind:'npc',uid,route:'health-only',level:40,difficulty:4,party:1};break;
  }
  case 'waves':scene.target=members();scene.target.members[2].spawnUs=5e6;scene.target.members[2].wave=2;scene.switchUs=350000;break;
  case 'team':scene.team=[{source:'队友 A',uid:lookup('地面控制'),recipient:'player',startUs:1e6,endUs:7e6},
    {source:'队友 B',uid:lookup('投机取巧'),recipient:'target',targetId:'主靶',startUs:3e6,endUs:9e6}];break;
  case 'coverage':single('抹灭性破坏','coverage',{fraction:.5,denominator:'combat-time',distribution:'front'});
    builds.push(clone(builds[0],'后半段覆盖'));builds[1].talents[0].distribution='back';scene.actions=[{type:'stop',timeUs:8e6}];break;
  case 'startup':builds=[panel('立即开火'),{...panel('延后 1.5 秒',{volley:165000}),startupUs:1500000}];break;
  case 'scan':builds=[panel()];scan={param:'hitChance',min:.3,max:1,step:.1,samples:8};break;
  case 'tube':{
    const gun=catalog.weapons.find(w=>w.kind==='normal' && w.unsupported.length===1 && w.unsupported[0]==='incremental-reload' && w.magazine>=4);
    builds=[model(gun.name)];scene.initialAmmo=1;scene.actions=[{type:'fire',timeUs:Math.round((gun.autoDelayMs+(gun.emptyReloadMs<0?gun.reloadMs:gun.emptyReloadMs)+100)*1000)}];
    if(scene.actions[0].timeUs<1e5)scene.actions[0].timeUs=2e6;break;
  }
  case 'burst':builds=[model('M16A2')];break;
  case 'binary':builds=[model('无情')];scene.target=members(2,20e6);break;
  case 'routing':scene.target={kind:'entities',members:[{id:'分层靶',part:30000,armor:50000,health:100000}]};break;
  case 'swap':builds=[complete()];scene.actions=[{type:'reload',timeUs:55e4},{type:'swap',slot:'secondary',timeUs:3e6},
    {type:'swap',slot:'sidearm',timeUs:6e6},{type:'swap',slot:'primary',timeUs:9e6}];break;
  case 'skill':builds=[{...panel(),talents:[talent('火花'),talent('警戒')]}];scene.actions=[{timeUs:1e6,type:'damaged'},{timeUs:2e6,type:'skillHit'}];break;
  case 'hollow':single('交战规则');scene.target=members(4,800000);scene.conditions.status=true;break;
  case 'shoulder':single('基利和库力奇');scene.actions=[{type:'condition',key:'shoulder',value:'left',timeUs:2e6},
    {type:'condition',key:'shoulder',value:'right',timeUs:4e6}];break;
  case 'trophy':{
    const b=complete();
    const uid=Object.keys(db.items).find(u=>db.items[u].name==='追悼');
    b.gear.backpack=defaultGear(catalog,uid);builds=[b];scene.target=members(6,125000);
    scene.actions=[1,2,3].map(t=>({type:'pickup',timeUs:t*1e6}));break;
  }
  case 'shield':builds=[{...panel(),talents:[talent('守护者'),talent('威吓')]}];
    scene.distanceM=5;scene.actions=[{type:'shieldHit',timeUs:1e6}];break;
  case 'motion':builds=[model('死亡女神')];scene.actions=[{type:'stop',timeUs:0},{type:'motion',value:'sprint',timeUs:0},
    {type:'fire',timeUs:2.1e6},{type:'motion',value:'stationary',timeUs:2.5e6}];break;
  case 'shock':builds=[model('圣艾尔莫引擎')];scene.durationUs=25e6;scene.conditions.shockSeconds=2;break;
  case 'capacitor':{
    builds=[0,6].map(n=>model('电容突击',{id:n+' 阶技能',skillTier:n}));
    scene.actions=[{type:'stop',timeUs:3e6}];break;
  }
  case 'cover':builds=[{...panel(),talents:[talent('泰然自若'),talent('排山倒海')]}];
    scene.actions=[{type:'cover',value:true,timeUs:1e6},{type:'suppress',timeUs:2e6},{type:'suppress',timeUs:3e6},{type:'cover',value:false,timeUs:5e6}];break;
  case 'chatterbox':{
    const gun=model('话匣子');builds=[gun,{...clone(gun,'关闭喋喋不休'),talents:[talent('喋喋不休','off')]}];
    scene.initialAmmo=0;scene.conditions.nearbyEnemies=3;scene.target=members(4,1800000);break;
  }
  case 'determined':builds=[model('先知')];scene.headGivenHit=0;
    scene.kills={mode:'manual',times:[{timeUs:1e6,head:true}]};break;
  case 'brazen':builds=[model('荆棘')];scene.hitChance=.8;scene.headGivenHit=0;break;
  case 'overwatch':
    single('掩体掩护');scene.conditions.cover=true;scene.durationUs=16e6;
    scene.actions=[{type:'cover',timeUs:12e6,value:false}];
    scene.team=[{source:'队友 A',uid:lookup('掩体掩护'),recipient:'player',startUs:8e6,endUs:14e6}];break;
  case 'mechanical':
    builds=[{...panel('科技恐惧症'),talents:[talent('科技恐惧症')]},{...panel('流线'),talents:[talent('流线')]}];
    scene.target.mechanical=true;scene.actions=[{type:'condition',key:'skillsOnCooldown',value:true,timeUs:3e6}];break;
  case 'backfire':builds=[model('逆火')];scene.actions=[{type:'stop',timeUs:7e6}];scene.durationUs=19e6;break;
  case 'bee':{
    const b=complete();
    b.active='sidearm';b.weapons.sidearm=defaultWeapon(catalog,weapon('勤劳小蜜蜂'));builds=[b];
    scene.target=members(2,25e6);scene.durationUs=16e6;
    scene.actions=[{timeUs:1e6,type:'target',id:'靶 2'},{timeUs:2e6,type:'swap',slot:'primary'}];break;
  }
  case 'scorpio':
    builds=[model('天蝎座')];scene.durationUs=22e6;scene.hitChance=.85;
    Object.assign(scene.conditions,{poisonSeconds:3,confuseSeconds:3,shockSeconds:3});break;
  case 'heat':
    builds=[model('铁肺')];scene.conditions.burnSeconds=3;
    scene.actions=[{timeUs:6e6,type:'stop'},{timeUs:8e6,type:'fire'}];break;
  case 'strega':
    builds=[model('女巫')];scene.target=members(4,300000);
    scene.target.members[2].xM=12;scene.target.members[3].xM=60;break;
  case 'taunt':builds=[model('蚊子')];scene.target.pool='ordinaryArmor';break;
  case 'holsterThreat':{
    const b=complete(),uid=lookup('扰乱');
    const gun=catalog.weapons.find(w=>(db.grants[w.uid]?.[w.quality+'Fixed']??[]).includes(uid));
    b.weapons.secondary=defaultWeapon(catalog,gun);builds=[b];scene.durationUs=17e6;
    scene.actions=[{type:'swap',slot:'secondary',timeUs:11e6}];break;
  }
  }
  return {schema:2,build:catalog.build,dataRevision:catalog.combat.revision,preset:id,builds,scenario:scene,scan};
}
