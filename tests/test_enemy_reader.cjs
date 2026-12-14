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

test('an unregistered image releases the loading state and shows the fallback',async()=>{
  const stage={dataset:{}},ghost={hidden:true},picture={hidden:false};
  const nodes={'#ea-stage':stage,'.ea-portrait':picture,'.ea-ghost':ghost,
    '.ea-overlay':{replaceChildren(){}},'#ea-comment':{},'#ea-markers':{replaceChildren(){}}};
  const env={asset:'unknown',frameId:0,patchId:0,media(){throw Error('missing');},
    Image:class {},q:s=>nodes[s],details(){},loaded:true};
  await reader('rotate',env)(0);
  assert.equal(stage.dataset.state,'fallback');
  assert.equal(ghost.hidden,false);
  assert.equal(picture.hidden,true);
  assert.equal(env.loaded,false);
});
