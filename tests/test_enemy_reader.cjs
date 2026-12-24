'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const vm=require('node:vm');
const babel=require('../ui/editor/tooling/node_modules/@babel/core');

// Exercise the actual Reader functions without exposing test hooks in the page.
const source=fs.readFileSync(require.resolve('../tools/enemy_reader/reader.js'),'utf8');
const ast=babel.parseSync(source,{babelrc:false,configFile:false,sourceType:'module'});
const functions=new Map();
babel.traverse(ast,{FunctionDeclaration({node}){
  if(node.id)functions.set(node.id.name,source.slice(node.start,node.end));
}});
function reader(name,env){
  return vm.runInNewContext('('+functions.get(name)+')',env);
}

function cardList(tiers,settings={}){
  const cards=tiers.map((tier,id)=>[{tier,id}]);
  const box={style:{setProperty(key,n){assert.equal(key,'--cols');box.cols=n;}},classList:{toggle(){}}};
  const toggle={setAttribute(){}};
  const env={group:'',word:'',document:{},buckets:()=>cards,capacity:()=>env.limit,
    q:s=>s==='#ea-results'?box:s==='[data-expand]'?toggle:{},has:()=>true,
    tierOrder:g=>g[0].tier||4,grade:u=>String(u.tier),
    tile:g=>'<button data-key="'+g[0].id+'"></button>',...settings};
  const render=reader('results',env);
  function grids(expanded){
    env.expanded=expanded;
    render();
    assert.equal(box.cols,env.limit);
    return [...box.innerHTML.matchAll(/<div class="ea-cards">(.*?)<\/div>/g)]
      .map(match=>[...match[1].matchAll(/data-key="(\d+)"/g)].map(m=>+m[1]));
  }
  return (index,limit,expected)=>{
    env.active=index==null?undefined:cards[index]?.[0]||{id:index};
    env.limit=limit;
    const expanded=grids(true);
    assert.equal(toggle.hidden,expanded.length<=1&&cards.length<=limit);
    const collapsed=grids(false);
    assert.deepEqual(collapsed,[expected]);
    const grid=expanded.find(items=>items.includes(index));
    if(grid)assert.equal(collapsed[0].indexOf(index),grid.indexOf(index)%limit);
  };
}

test('ordinary lists keep the complete selected row and never fill a short last row',()=>{
  const tiers=[1,1,2,2,2,3,3,3,3,3,0,0,0];
  for(const filter of [{group:'machine'},{word:'搜索'},{has:k=>k!=='tier'}]){
    const check=cardList(tiers,filter);
    check(7,5,[5,6,7,8,9]);
    check(7,4,[4,5,6,7]);
    check(7,3,[6,7,8]);
    check(7,2,[6,7]);
    check(11,5,[10,11,12]);
    check(12,4,[12]);
    check(null,4,[0,1,2,3]);
    check(99,4,[0,1,2,3]);
  }
});

test('tier grids start their own rows including the first, short and unranked groups',()=>{
  const check=cardList([1,1,2,2,2,3,3,3,3,3,3,3,3,0,0,0]);
  check(11,5,[10,11,12]);
  check(11,4,[9,10,11,12]);
  check(11,3,[11,12]);
  check(11,2,[11,12]);
  check(14,5,[13,14,15]);
  check(null,4,[0,1]);
  check(99,4,[0,1]);
  cardList([2,3,3])(2,5,[1,2]);
});

test('default and manual trial settings follow the available ranks across units and reset',()=>{
  const env={chosenRank:'',diff:0,party:0};
  const reset=reader('resetTrial',env),rank=reader('trialRank',env);
  const ordinary={r:'普通'},available=['普通','老兵','精英','具名'];
  reset();
  assert.deepEqual([rank(ordinary,available),env.diff,env.party],['精英',4,4]);
  assert.equal(rank({r:'具名'},['具名']),'具名');
  assert.equal(rank(ordinary,['老兵','普通']),'普通');
  assert.equal(rank(ordinary,['老兵']),'老兵');
  assert.equal(rank(ordinary,[]),'');
  env.chosenRank='老兵';env.diff=2;env.party=3;
  assert.equal(rank(ordinary,available),'老兵');
  assert.equal(rank({r:'精英'},['精英','具名']),'精英');
  assert.deepEqual([rank(ordinary,available),env.diff,env.party],['老兵',2,3]);
  reset();
  assert.deepEqual([rank(ordinary,available),env.diff,env.party],['精英',4,4]);
});

test('a failed patch rolls back damage but preserves hidden labels',async()=>{
  const canvas={dataset:{mask:'1'}},message={},hiddenPins=new Set([7]);
  let draws=0;
  const env={q:s=>s==='.ea-patches'?canvas:message,broken:1,patchId:0,loaded:true,
    shape:{_tiles:[]},atlas:Promise.reject(Error('missing parts.webp')),hiddenPins,
    annotate:()=>draws++,damage:()=>hiddenPins.clear()};
  await reader('compose',env)();
  assert.equal(env.broken,0);
  assert.equal(env.atlas,null);
  assert.equal(canvas.hidden,true);
  assert.equal(canvas.dataset.mask,'0');
  assert.equal(draws,2);
  assert.deepEqual([...hiddenPins],[7]);
  assert.equal(message.textContent,'部件图加载失败');
});

test('plate range uses only known plate slots and compares numbers before formatting',()=>{
  const card={bar:'role_reference',plates:[2,0,3]};
  let summary;
  const field={insertAdjacentHTML:(_,html)=>{summary=html;}};
  const render=reader('armorSummary',{card,q:()=>field,num:n=>n.toLocaleString('zh-CN')});
  render({},100,[950,1,12000,1800]);
  assert.match(summary,/装甲板 · 3 块，每块耐久.*<b>950–12,000<\/b>/);
  render({},100,[950,1,950,950]);
  assert.match(summary,/<b>950<\/b>/);
  summary=null;
  render({},100,[950,1,950]);
  assert.equal(summary,null);
});

test('a disabled damage column cannot consume the adjacent party value',async()=>{
  const slot={dataset:{}},shots=[];
  const env={card:{ranks:{elite:'g0'},shots:{}},role:'elite',diff:1,party:1,
    I:{metricsPerFile:1},statsId:0,q:()=>slot,all:()=>[],num:String,comment:()=>{},
    has:k=>k==='party',load:async()=>({rows:{g0:[0]},values:[1.25]}),updateShots:v=>shots.push(v)};
  await reader('scores',env)();
  assert.equal(slot.dataset.case,'40/1/1');
  assert.deepEqual(shots,[]);
});

test('the 24 level 40 conditions address each projected row exactly once',async()=>{
  const slot={dataset:{}},shots=[],row=Array.from({length:24},(_,i)=>i);
  const env={card:{ranks:{elite:'g0'},shots:{}},role:'elite',I:{metricsPerFile:1},statsId:0,
    q:()=>slot,all:()=>[],num:String,comment:()=>{},has:k=>k==='damage',
    load:async()=>({rows:{g0:row},values:row}),updateShots:v=>shots.push(v)};
  const scores=reader('scores',env);
  for(env.diff=1;env.diff<=6;env.diff++)for(env.party=1;env.party<=4;env.party++){
    await scores();
    assert.equal(slot.dataset.case,'40/'+env.diff+'/'+env.party);
  }
  assert.deepEqual(shots,row);
});

test('pending data is shared and recently read groups survive eviction',async()=>{
  let n=0;
  const controller=new AbortController();
  const load=reader('cached',{})(2,controller.signal,async key=>{
    n++;
    if(key==='bad')throw Error(key);
    return n;
  });
  const a=load('a');
  assert.equal(load('a'),a);
  await load('b');
  assert.equal(load('a'),a);
  await load('c');
  assert.equal(load('a'),a);
  assert.equal(await load('b'),4);
  await assert.rejects(load('bad'),/bad/);
  await assert.rejects(load('bad'),/bad/);
  assert.equal(n,6);
  const b=load('b');
  controller.abort();
  assert.notEqual(b,load('b'));
});

test('switching cards starts all known resources and discards a late selection',async()=>{
  const pending=new Map(),starts=[];
  const load=key=>{starts.push(key);return new Promise(resolve=>pending.set(key,resolve));};
  const env={requestId:0,root:{dataset:{}},q:()=>({}),active:null,I:{roles:['普通','精英']},chosenRank:'',
    asset:'',step:0,load,request:load,portrait:async path=>{starts.push(path);}};
  env.trialRank=reader('trialRank',env);
  const show=reader('show',env);
  const first=show({id:'one',a:'old',shard:'d-1',r:'普通',route:['first',true,3,6]});
  assert.deepEqual(starts,['art/first/0.webp','d-1','m-6','art/first/0.json']);
  const second=show({id:'two',a:'new',shard:'d-2',r:'普通',route:['second',false,0,null]});
  assert.deepEqual(starts.slice(4),['art/second/0.webp','d-2','m-0']);
  pending.get('d-1')({});
  pending.get('m-6')({});
  pending.get('art/first/0.json')({});
  await first;
  assert.equal(env.active,null);
  assert.equal(env.root.dataset.current,undefined);
  // A detached mount invalidates the remaining request before its completion.
  env.requestId++;
  pending.get('d-2')({});
  pending.get('m-0')({});
  await second;
  assert.equal(env.root.dataset.current,undefined);
});

test('an unregistered image releases the loading state and shows the fallback',async()=>{
  const stage={dataset:{}},ghost={hidden:true},picture={hidden:false};
  const nodes={'#ea-stage':stage,'.ea-portrait':picture,'.ea-ghost':ghost,
    '.ea-overlay':{replaceChildren(){}},'#ea-comment':{},'#ea-markers':{replaceChildren(){}}};
  let missing;
  const env={asset:'unknown',frameId:0,patchId:0,portrait:null,pins:[],media(path){missing=path;throw Error('missing');},
    Image:class {},q:s=>nodes[s],details(){},loaded:true};
  env.localPortrait=reader('localPortrait',env);
  await reader('rotate',env)(0);
  assert.equal(missing,'art/unknown/0.webp');
  assert.equal(stage.dataset.state,'fallback');
  assert.equal(ghost.hidden,false);
  assert.equal(picture.hidden,true);
  assert.equal(env.loaded,false);
});
