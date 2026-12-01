const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const catalog=require('../tools/equipment/catalog.cjs').data();
const local=require('../ui/editor/src/local-session.js');
const scope=require('../ui/editor/src/page-scope.js');

test('skill variant and tier-talent notes are editable by native ID and mode',()=>{
  const raw=fs.readFileSync('wiki/pages/skills/技能-护盾.wiki','utf8');
  const open=source=>local.create(source,[],catalog.options);
  const session=open(raw);
  assert(scope.check(raw,1).ok);
  const bulwark='544db9085a5e1b0b00015d5d950a7317';
  const note='天赋脚注:'+bulwark+':PvP';
  const tierNote=Object.keys(session.rules).find(k=>k.startsWith('天赋脚注:'+bulwark+'-') && k.endsWith(':PvE'));
  assert(tierNote);
  session.edit(note,'人工模式脚注');
  session.edit(tierNote,'人工超载脚注');
  session.edit('其他机制','人工研究');
  session.editBody('人工正文');
  const saved=session.serialize().raw;
  const reopened=open(saved);
  assert.equal(reopened.state.fields[note].value,'人工模式脚注');
  assert.equal(reopened.state.fields[tierNote].value,'人工超载脚注');
  assert.equal(reopened.state.body,'人工正文');
  assert.equal(reopened.serialize().raw,saved);
  for(const field of ['资料ID','生命值','分阶 6'])assert.throws(()=>session.edit(field,'1'),/READ_ONLY/);
  assert(!scope.check('#REDIRECT [[技能-护盾#堡垒]]',1).ok);
});
