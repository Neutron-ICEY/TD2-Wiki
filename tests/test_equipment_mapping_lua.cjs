'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {lua}=require('../tools/equipment/catalog.cjs');
const compact=value=>lua(value,{compact:true});

test('mapping uses bare identifiers only for safe string keys',()=>{
  const words='and break do else elseif end false for function goto if in local nil not or repeat return then true until while';
  for(const key of [...words.split(' '),'image','0','012','123','12345678901234567890123456789012','a-b','中文','']){
    assert.equal(compact({[key]:'0007'}),'{["'+key+'"]="0007"}');
  }
  assert.equal(compact({id_3:1,_x:false,slot:[{image:'a.png'}]}),'{id_3=1,_x=false,slot={{["image"]="a.png"}}}');
  assert.equal(lua({id_3:1,_x:false,slot:[{image:'a.png'}]}),'{ ["id_3"]=1,["_x"]=false,["slot"]={ { ["image"]="a.png" } } }');
});

test('mapping preserves string escapes, empty tables and non-numeric identifiers',()=>{
  const text='\\\"\x007\n\x7f中';
  const quoted='"\\\\\\"\\0007\\010\\127中"';
  assert.equal(lua(text),quoted);
  assert.equal(compact({[text]:[text,null,{},[]],uid:'00123456789012345678901234567890'}),
    '{['+quoted+']={'+quoted+',nil,{},{}},uid="00123456789012345678901234567890"}');
  for(const invalid of [NaN,Infinity,-Infinity,()=>false,1n]){
    assert.throws(()=>compact({nested:[invalid]}),/finite Lua data literal/);
  }
});
