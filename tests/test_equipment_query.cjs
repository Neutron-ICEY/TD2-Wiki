'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {compileFunction} = require('node:vm');
const {resolvePython} = require('../tools/equipment/import.cjs');
const {entries:registry} = require('../publishing/registry.json');
const {entities} = require('../data/equipment/records.json');
const craft = require('../data/equipment/crafting.json');

// Use the current Reader projection and shared matcher, independently of any browser preview.
const root = path.resolve(__dirname, '..');
const {command,args} = resolvePython(root);
const exportData = [
  'from pathlib import Path',
  'import json',
  'from tools.identity import registry',
  'from tools.equipment_query.catalog import catalog',
  'handbook, meta, _ = catalog(Path.cwd(), registry())',
  'print(json.dumps((handbook, meta), ensure_ascii=False))'
].join('\n');
const [handbook,meta] = JSON.parse(execFileSync(command,[...args,'-B','-X','utf8','-c',exportData],
  {cwd:root,encoding:'utf8',maxBuffer:8*1024*1024}));
const ui = name => readFileSync(path.join(root,'ui',name),'utf8');
const source = ['recipe','engine','detail','compare'].map(name => ui('equipment-query/'+name+'.js')).join('\n');
const build = compileFunction('"use strict";\n'+source+'\nreturn {IRecipe,IQuery,IDetail,ICompare};',
  ['HANDBOOK','I_META','imageUrl','icons','uiIcons','pages','searchRows']);
const image = name => '/wiki/Special:FilePath/'+encodeURIComponent(name);
const keys = new Proxy({}, {get:(_,key)=>key});
const pages = {resource:handbook.links.pages['游戏资料/资源'],query:'/wiki/Query'};
const search = compileFunction(ui('search/index.mjs').replace('export function searchRows','function searchRows')+
  '\nreturn searchRows;')();
let lookups = 0;
const {IRecipe,IQuery,IDetail,ICompare} = build(handbook,meta,image,keys,keys,pages,(...args)=>{
  lookups++;
  return search(...args);
});
const {items,B,M,metrics,indexes,every,scopes,options,query,match,tally} = IQuery;
const types = Object.keys(scopes);
const ask = x => query({...every,type:'weapon',sort:'dps',...x});
const list = x => ask(x).all;
const pick = name => Object.values(indexes).find(row=>row.o.z===name);

test('查询沿用正式图鉴各型号的归属、页面、伤害和面板读数', () => {
  assert.deepEqual(types.map(type=>list({type}).length),[295,68,110]);
  assert.deepEqual(['exotic','named','high'].map(kind=>list({kind}).length),[50,117,128]);
  const hosts = [['火种','双短管霰弹枪'],['精准射手 93R','93R'],['生存专家 D50','D50'],
    ['Maxim 9'],['犀牛左轮手枪特殊版'],['P320 XCompact']];
  for(const [name,page] of hosts){
    const {o,m} = pick(name);
    assert.equal(o.k,'named');
    assert.equal(items[m.parent]?.z,page);
    assert.equal(decodeURIComponent(o.url).replaceAll('_',' '),'/wiki/常规武器/'+(page?page+'#'+name:name));
  }
  const integer = n => n==null?null:Math.floor(n);
  let models = 0;
  for(const [id,entity] of Object.entries(entities)){
    for(const [i,row] of (entity.collections.武器型号资料?.rows||[]).entries()){
      const key = i?row.stable_id:id, weapon = row.data, s = weapon.stats;
      if(weapon.kind==='signature'){assert(!items[key]);continue;}
      const {uid,stats} = M[key];
      assert.equal(uid,weapon.装备UID.toLowerCase());
      assert.equal(stats.dps,integer(s.dps));
      assert.equal(stats.damage,integer(s.damage_ui??s.damage_with_mods??s.base_damage));
      assert.equal(stats.rpm,integer(s.rpm_with_mods??s.rpm));
      assert.equal(stats.mag,integer(s.magazine_with_mods??s.magazine));
      if(s.reload_unnecessary)assert.equal(stats.reload,null);
      else assert(Math.abs(stats.reload-s.reload_ui/1000)<0.00501);
      assert(Math.abs(stats.acc-s.accuracy_compare)<0.00501);
      assert(Math.abs(stats.stab-s.stability_compare)<0.00501);
      assert.equal(stats.range,integer(s.optimal_with_mods??s.optimal));
      models++;
    }
  }
  assert.equal(models,list().length);
  assert.equal(list().filter(r=>r.m.stats.dps!=null).length,294);
  assert.equal(list().at(-1).o.z,'玛伦牧羊犬');
  assert.equal(list({sort:'reload'}).at(-1).o.z,'枪弹王者');
});

test('武器同值并列，缺值置后；套装按件数升序与加成降序', () => {
  assert.equal(Object.keys(metrics).length,8);
  for(const sort of Object.keys(metrics))for(const asc of [true,false])for(const cat of ['*','突击步枪','冲锋枪,手枪']){
    const rows = list({sort,asc,cat}), value = r=>r.m.stats[sort];
    rows.forEach((r,i)=>{
      if(value(r)===null){assert(!r.rank);return;}
      assert.equal(r.rank,rows.findIndex(x=>value(x)===value(r))+1);
      if(i)assert(value(rows[i-1])!==null&&(asc?value(rows[i-1])<=value(r):value(rows[i-1])>=value(r)),sort);
    });
  }
  for(const bonus of options('set','bonus')){
    const rows = list({type:'set',bonus});
    assert(rows.length);
    rows.forEach((r,i)=>{
      const [pieces,,amount] = r.bonus[0];
      assert.equal(r.rank,undefined);
      assert(entities[r.id].effects.some(a=>a.模式==='PvE'&&a.属性===bonus&&Number(a.件数)===pieces&&Number(a.数值)===amount));
      if(i){
        const [n,,v] = rows[i-1].bonus[0];
        assert(n<pieces||n===pieces&&v>=amount);
      }
    });
  }
});

test('名称、拼音、首字母、型号和天赋共用搜索，途径、材料和加成可直接反查', () => {
  for(const row of Object.values(indexes)){
    const {z,e} = row.o, syllables = meta.index.readings[z]?.split(' ');
    const queries = [z,e];
    if(syllables)for(const short of [false,true]){
      let i = 0;
      queries.push(z.replace(/\p{Script=Han}/gu,()=>short?syllables[i++][0]:syllables[i++]));
    }
    for(const q of queries.filter(Boolean))assert(match(row,{...every,q}),q);
  }
  for(const [q,name] of [['jy686mgn','警用 686 麦格农'],['qxSRS','潜行 SRS'],['索耶中士','文件保管员'],
    ['ACS-12','左边'],['hx54','中国光能工业公司'],['凯尔索','小鸟应急包']]){
    assert(match(pick(name),{...every,q}),q);
  }
  for(const [q,kind,key] of [['高峰','source','summit'],['gaofeng','source','summit'],['gf大厦','source','summit'],
    ['武器控制力','bonus','武器控制力'],['wqkzl','bonus','武器控制力'],['手枪合金','material','B3CF2E925F72FA310003782BB54A760F']]){
    const x = ask({q});
    assert.equal(x.auto?.kind,kind,q);
    assert.equal(x.auto.key,key);
    assert.equal(Object.values(x.hits).reduce((a,b)=>a+b),x.facets[0].n);
    for(const type of types)assert.equal(list({type,q}).length,x.hits[type],q+type);
  }
  assert.equal(ask({q:'蚊子'}).auto,null);
  assert.equal(ask({type:'set',q:'大师'}).best.o.z,'大师');
  assert.deepEqual(ask({q:'十字弓'}).hits,{weapon:0,set:0,piece:0});
  for(const q of ['手枪','猎人','合金','高峰大厦','手枪合金','防御性战术面具']){
    lookups=0;
    ask({q});
    tally({...every,q,type:'weapon'});
    assert.equal(lookups,1,q);
  }
});

test('筛选组内取并集、组间取交集，单选计数与结果一致', () => {
  const samples = [{type:'weapon'},{type:'set'},{type:'piece'},{type:'weapon',kind:'exotic',cat:'手枪,步枪'},
    {type:'piece',cat:'面具',mode:'event,craft'},{type:'set',bonus:'武器伤害'},{type:'weapon',mode:'pvp',exclude:'common'},
    {type:'piece',exclude:'common'},{type:'set',mode:'common,pvp'},{type:'weapon',material:'B3CF2E925F72FA310003782BB54A760F'},
    {type:'piece',source:'summit',mode:'craft'},{type:'weapon',q:'高峰'}];
  for(const state of samples){
    const counts = tally({...every,sort:'dps',...state});
    for(const group of Object.keys(scopes[state.type].groups)){
      const choices = options(state.type,group);
      assert.equal(IQuery.pack(state.type,group,new Set()),'*');
      for(const value of choices){
        assert.equal(list({...state,[group]:value}).length,counts[group][value]||0,JSON.stringify(state)+group+value);
      }
      if(group==='exclude')assert.equal(IQuery.pack(state.type,group,new Set(['common'])),'common');
      else if(group!=='bonus')assert.equal(IQuery.pack(state.type,group,new Set(choices)),'*');
    }
  }
  const rows = list({cat:'冲锋枪,手枪',kind:'exotic,named'});
  assert.deepEqual(new Set(rows.map(r=>r.id)),new Set(list().filter(r=>['冲锋枪','手枪'].includes(r.o.c)
    &&['exotic','named'].includes(r.o.k)).map(r=>r.id)));
  assert.equal(IQuery.pack('set','bonus',new Set(['武器控制力','武器伤害'])),'武器控制力');
  const pool = (row,...keys)=>row.o.eq.some(([k])=>keys.includes(k));
  const common = row=>pool(row,'loot'),pvp = row=>pool(row,'darkzone','conflict','@dzp','@conf','@spec');
  for(const type of types){
    for(const [filter,predicate] of [[{mode:'common'},common],[{mode:'pvp'},pvp],
      [{mode:'pvp',exclude:'common'},r=>pvp(r)&&!common(r)],[{mode:'pvp,common'},r=>pvp(r)||common(r)],
      [{mode:'vendor'},r=>pool(r,'vendor')]]){
      const expected = list({type}).filter(predicate);
      assert.deepEqual(new Set(list({type,...filter}).map(r=>r.id)),new Set(expected.map(r=>r.id)));
    }
  }
  assert.equal(list({mode:'pvp'}).length,246);
  assert.equal(list({mode:'pvp',exclude:'common'}).length,52);
});

test('获取、图纸、材料都展开到具体目标，链接直达已登记页面', () => {
  const titles = new Set(registry.map(r=>r.title));
  const known = link=>{
    assert(link.startsWith('/wiki/'),link);
    const title = decodeURIComponent(link.slice(6).split('#')[0]).replaceAll('_',' ');
    assert(titles.has(title),link);
  };
  let recipes = 0, materials = 0, sources = 0;
  for(const [id,row] of Object.entries(indexes)){
    const {o} = row;
    assert(row.modes.size,o.z);
    known(o.url);
    const state = {...every,item:id,type:row.scope};
    const html = IDetail.detail(match(row,state),state);
    assert.doesNotMatch(html,/\b(?:undefined|NaN|Infinity|null)\b|<a [^>]*href="#|<button/,o.z);
    assert.equal((html.match(/data-plan=/g)||[]).length,o.r.length,o.z);
    for(const [,link] of html.matchAll(/ href="([^"]+)"/g))known(link);
    const routes = [...html.matchAll(/<li class="[^"]*" data-source="([^"]*)">([\s\S]*?)<\/li>/g)];
    const expected = [...o.eq,...o.r.flatMap(u=>B[u].sources)];
    assert.deepEqual(new Set(routes.map(x=>x[1])),new Set(expected.map(([k])=>k)),o.z);
    for(const [,key,body] of routes){
      assert.doesNotMatch(body,/data-tip=| hidden/);
      assert.match(body,/class="(?:reason|rate)"/);
      if(IQuery.sources[key]?.ways)assert.equal((body.match(/class="way/g)||[]).length,IQuery.sources[key].ways.length);
      if(body.includes('class="rates total"'))assert.match(body,/单张几率未知|单件几率未知/);
    }
    for(const [key,text] of expected){
      const required = text.match(/\[持有(.+?)\]/)?.[1];
      if(required)assert(routes.some(([,k,body])=>k===key&&body.includes('需持有'+required)),o.z+text);
      if(key==='conflict')assert(html.includes('普罗米修斯终端轮换出售'));
      if(key==='control')assert(html.includes('警戒等级 3 以上'));
    }
    for(const [source] of o.eq)if(source)assert(match(row,{...state,source}).eq.length);
    for(const uid of o.r){
      const r = B[uid], original = craft.blueprints[uid];
      assert(!original.random);
      assert.deepEqual(original.targets,[meta.targets[uid].uid]);
      assert.equal(r.op,original.purpose);
      assert.equal(r.id,id);
      assert(IRecipe.label(uid));
      for(const [material] of r.m){
        const selected = {...state,mode:r.op==='craft'?'craft':'reconfigure',material,recipe:uid};
        const result = match(row,selected);
        assert(result.blue.includes(uid));
        const view = IDetail.detail(result,selected);
        const marker = 'data-m="'+material+'"';
        assert(view.includes('data-plan="'+uid+'"')&&view.includes(marker));
        const cost = IRecipe.cost(uid);
        assert(cost.includes(marker)&&cost.includes('#material-'+material.toLowerCase()));
        assert(IRecipe.cost(uid,true).includes('#material='+material));
        materials++;
      }
      for(const [source] of r.sources)if(source){
        assert(match(row,{...state,source}).blue.includes(uid));
        sources++;
      }
      recipes++;
    }
  }
  assert.equal(recipes,Object.keys(B).length);
  assert.deepEqual([recipes,materials,sources],[669,2665,1536]);
});

test('材料、制作方式和部位型号必须同时满足同一张图纸', () => {
  for(const type of types)for(const material of IQuery.used){
    const counts = tally({...every,type,material}).mode;
    for(const mode of ['craft','reconfigure']){
      const expected = Object.values(indexes).filter(r=>r.scope===type).flatMap(r=>{
        const plans = r.o.r.filter(u=>(B[u].op==='craft')===(mode==='craft')&&B[u].m.some(([k])=>k===material));
        return plans.length?[[r.id,plans]]:[];
      });
      const actual = list({type,material,mode}).map(x=>[x.id,x.blue]);
      assert.deepEqual(new Map(actual),new Map(expected),type+material+mode);
      assert.equal(counts[mode]||0,expected.length);
    }
  }
  assert.equal(IQuery.used.size,126);
  assert.equal(list({q:'手枪合金',mode:'reconfigure'}).length,0);
  assert.equal(list({q:'手枪合金',mode:'craft'}).length,4);
  assert(!list({q:'高峰大厦',mode:'craft'}).some(r=>r.o.z==='电容突击'));
  assert(list({q:'高峰大厦',mode:'reconfigure'}).some(r=>r.o.z==='电容突击'));
  assert(!list({type:'set',mode:'craft',q:'防御性战术面具'}).length);
  assert(!list({type:'set',mode:'craft',q:'防破片夹克'}).length);
  assert(list({type:'set',mode:'craft',q:'HX 54 复制品'}).length);
  let models = 0;
  for(const row of Object.values(indexes))for(const part of row.models){
    if(!part.n)continue;
    const result = match(row,{...every,q:part.n});
    if(!result?.part.length)continue;
    const plans = row.o.r.filter(u=>result.part.some(p=>p.uid===meta.targets[u].uid)&&B[u].op==='craft');
    const hit = match(row,{...every,q:part.n,mode:'craft'});
    assert.deepEqual(hit?.blue||[],plans,row.o.z+part.n);
    assert.equal(!!hit,!!plans.length);
    if(hit)assert(hit.part.every(p=>plans.some(u=>meta.targets[u].uid===p.uid)),part.n);
    models++;
  }
  assert.equal(models,497);
});

test('对照仅展示两把武器和逐项差值，角度按显示精度取当前减基准', () => {
  const pin = pick('电容突击').id, row = pick('GR9');
  const html = IDetail.detail(row,{...every,pin});
  assert.equal((html.match(/data-side=/g)||[]).length,2);
  assert.equal((html.match(/data-metric=/g)||[]).length,16);
  assert.match(html,/class="paired-plots"/);
  assert.doesNotMatch(html,/class="(?:sources|art|plan|blocks)"/);
  const gap = (now,base,key) => IDetail.gap({stats:{[key]:now}},{stats:{[key]:base}},key);
  assert.equal(gap(1.25,2,'reload'),'<em class="up">−0.75</em>');
  assert.equal(gap(2,1,'damage'),'<em class="up">+1</em>');
  assert.equal(gap(2,null,'damage'),'');
  assert.equal(gap(2,2,'damage'),'');
  const {angleGap} = ICompare;
  const base = ['0.11°','0.55°','6.6°','2.3°'], current = ['1.1°','0.6°','8°','3.9°'];
  const expected = ['0.99°','0.05°','1.4°','1.6°'];
  for(const [i,angle] of base.entries()){
    const recoil = i>1;
    assert.deepEqual(angleGap(angle,current[i],recoil),{text:'+'+expected[i],tone:'down'});
    assert.deepEqual(angleGap(current[i],angle,recoil),{text:'−'+expected[i],tone:'up'});
    assert.deepEqual(angleGap(angle,angle,recoil),{text:'',tone:''});
    assert.deepEqual(angleGap(angle,'—',recoil),{text:'',tone:''});
  }
});
