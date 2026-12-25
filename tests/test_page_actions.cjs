const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const reader = fs.readFileSync(path.join(root, 'ui/brand-sets/brand-sets.js'), 'utf8');
const entry = fs.readFileSync(path.join(root, 'ui/editor/src/site-entry.js'), 'utf8');
const policy = require('../ui/editor/src/site-entry-policy');
const raw = fs.readFileSync(path.join(root, require('../tools/identity.cjs').page('set:4cdce5b25c405137000321f5482f6f7b').source), 'utf8');

// 页面操作的 DOM 合同；布局和真实剪贴板另由浏览器预览验证。
class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = {}; this.events = {}; this.dataset = {}; this.style = {}; this.className = ''; this.nodeType = 1; }
  appendChild(node) { node.remove(); this.children.push(node); node.parentElement = this; return node; }
  append(...nodes) { nodes.forEach(node => this.appendChild(node)); }
  get firstChild() { return this.children[0] || null; }
  get childNodes() { return this.children; }
  get nextElementSibling() { const items=this.parentElement.children; return items[items.indexOf(this)+1] || null; }
  insertBefore(node, ref) { node.remove(); const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, node); node.parentElement = this; }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(n => n !== this); this.parentElement = null; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  removeAttribute(k) { delete this.attributes[k]; }
  addEventListener(k, fn) { this.events[k] = fn; }
  matches(s) { return s.split(',').some(t => { t=t.trim(); return t[0]==='#' ? this.id===t.slice(1) : t[0]==='.' ? this.className.split(' ').includes(t.slice(1)) : t[0]==='[' ? Object.hasOwn(this.attributes,t.slice(1,-1)) : this.tagName===t.toUpperCase(); }); }
  querySelectorAll(s) { return this.children.flatMap(n => [...(n.matches(s) ? [n] : []), ...n.querySelectorAll(s)]); }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  getElementById(id) { return this.querySelector('#' + id); }
  closest(s) { for(let n=this;n;n=n.parentElement) if(n.matches(s)) return n; return null; }
  focus() { this.focused = true; }
  get classList() { return {contains: n => this.className.split(' ').includes(n), toggle: (n, on) => { this.className = this.className.split(' ').filter(c => c !== n).concat(on ? [n] : []).join(' '); }}; }
}
const flush = async () => { for(let i=0;i<16;i++) await Promise.resolve(); };
function setup(options = {}) {
  const title = options.title || (options.form ? '品牌套装-5.11 Tactical' : '威胁度');
  const values = {wgPageName:title, wgArticleId:903, wgNamespaceNumber:0, wgAction:'view', wgIsArticle:true,
    wgUserId:options.role==='admin'?1:options.role==='user'?2:0, wgUserName:options.role==='admin'?'Admin':null,
    wgUserGroups:options.role==='admin'?['sysop','verified']:options.role==='user'?['user','verified']:['*'], ...options.config};
  const doc = new Element('document'); doc.readyState='complete'; doc.body=doc; doc.documentElement=doc; doc.createElement=tag=>new Element(tag);
  const heading = new Element('header'); heading.id='firstHeading'; doc.appendChild(heading);
  const h1 = heading.appendChild(new Element('h1'));
  const label = options.wrap ? h1.appendChild(new Element('span')) : h1;
  const text = label.appendChild(new Element()); text.nodeType=3; text.nodeValue=options.displayTitle ?? title;
  const extra = h1.appendChild(new Element('button')); extra.textContent='皮肤入口';
  doc.title=title+' · TD2 Wiki';
  const skinSlot = new Element('div'); skinSlot.id='huiji-h1-edit-button'; skinSlot.textContent=''; heading.appendChild(skinSlot);
  const native = new Element('a'); native.id='ca-edit'; native.textContent='skin edit'; skinSlot.appendChild(native);
  if(options.otherHeadingAction) skinSlot.appendChild(new Element('button'));
  const canonical = new Element('link'); canonical.href='https://td2.huijiwiki.com/wiki/' + encodeURIComponent(title);
  const query = doc.querySelector.bind(doc);
  doc.querySelector=s=>s==='link[rel="canonical"]'?canonical:
    s==='.td2-inspector:not(.td2-skills) .td2-brand-name-zh' && options.identity ? {textContent:options.identity} : query(s);
  const calls=[], copied=[], timers=[];
  const response = {query:{userinfo:{id:values.wgUserId,name:values.wgUserName,groups:values.wgUserGroups,rights:['edit']},pages:[{pageid:values.wgArticleId,title,ns:0,actions:{edit:true}}]}};
  if(options.deny) options.deny(response);
  const api = {get:async p=>{
    calls.push(p);
    if(options.networkError) throw Error('offline');
    if(options.defer) await options.defer;
    if(p.prop==='revisions') return {query:{pages:[{pageid:values.wgArticleId,title,revisions:[{slots:{main:{content:raw}}}]}]}};
    const result=JSON.parse(JSON.stringify(response));
    if(p.prop.includes('templates')) result.query.pages[0].templates=options.form?[{title:'Template:品牌套装信息'}]:[];
    return result;
  }};
  const mw = {config:{get:k=>values[k]},loader:{using:()=>Promise.resolve()},Api:function(){return api;},
    util:{getUrl:(t,params)=>'https://td2.huijiwiki.com/wiki/'+encodeURIComponent(t)+(params?'?'+new URLSearchParams(params):''),addPortletLink:()=>null},
    huijiApi:options.helper===null?null:{getPageUrlById:options.helper||((id,prefix)=>'https://'+prefix+'.huijiwiki.com/p/'+id)},
    td2EditorEntryPolicy:policy};
  const env={document:doc,mw,URL,console,location:{href:canonical.href+(options.query||''),origin:'https://td2.huijiwiki.com'},
    navigator:{clipboard:options.noClipboard?undefined:{writeText:options.writeText||(text=>{copied.push(text);return Promise.resolve();})}},
    setTimeout:fn=>timers.push(fn),clearTimeout:()=>{}};
  env.window=env;
  if (options.MutationObserver) env.MutationObserver = options.MutationObserver;
  vm.runInNewContext(reader,env);
  return {doc,mw,env,values,response,calls,copied,timers,native,h1,text,extra,init:()=>doc._td2BrandSetsRuntime.init(doc),
    row:()=>doc.getElementById('td2-page-actions'),labels:()=>doc.getElementById('td2-page-actions')?.children.filter(n=>!n.hidden).map(n=>n.textContent||n.querySelector('a')?.textContent)};
}

test('Reader skips redraws inside tools and still handles adjacent page changes in the same batch', () => {
  let notify, scans = 0, mounts = 0;
  class Observer {
    constructor(callback) { notify = callback; }
    observe() {}
  }
  const {doc} = setup({MutationObserver: Observer});
  doc._td2BrandSetsRuntime.initWeaponCharts = () => { mounts++; };
  const connected = () => Object.assign(new Element(), {isConnected:true});
  const article = connected();
  const part = new Element();
  part.querySelector = () => { scans++; return null; };
  const changes = [];
  for (const props of [{className:'td2-growth'}, {id:'td2-damage-simulator'}, {id:'td2-threat-calculator'},
                       {id:'td2-tier'}, {id:'td2-tier-range'}]) {
    const root = Object.assign(connected(), props);
    changes.push({target:root, addedNodes:[part]}, {target:root.appendChild(connected()), addedNodes:[], removedNodes:[part]});
  }
  const replaced = Object.assign(new Element(), {isConnected:false});
  changes.push({target:replaced, addedNodes:[], removedNodes:[part]});
  notify(changes);
  assert.equal(scans, 0);
  const heading = new Element('h2');
  notify([...changes, {target:article, addedNodes:[heading]}]);
  assert.equal(scans, 0);
  assert.equal(mounts, 1);
  notify([{target:article, addedNodes:[], removedNodes:[heading]}]);
  assert.equal(mounts, 2);
});

test('entertainment articles use the same heading and page link as skill articles', async()=>{
  for (const title of ['技能/护盾', '娱乐/从夯到拉', '娱乐/品阶靶场']) {
    const h=setup({title});
    h.init();
    assert.equal(h.text.nodeValue, title.split('/')[1]);
    assert.equal(h.row().parentElement, h.doc.getElementById('firstHeading'));
    assert.deepEqual(h.labels(), ['复制链接']);
    h.row().children[0].events.click();
    await flush();
    assert.deepEqual(h.copied,['https://td2.huijiwiki.com/p/903']);
  }
});

test('guest and verified non-admin readers get copy only, even if edit is allowed', async()=>{
  for(const role of ['guest','user']) for(const form of [false,true]) {
    const h=setup({role,form}); await flush(); assert.deepEqual(h.labels(),['复制链接']); assert(h.native.hidden); assert.equal(h.calls.length,0);
    vm.runInNewContext(entry,h.env); await flush(); assert.equal(h.doc.getElementById('td2-js-edit-entry'),null);
  }
});
test('real Editor contract supplies form entry; manual mechanism has no form', async()=>{
  for(const form of [false,true]) {
    const h=setup({role:'admin',form}); vm.runInNewContext(entry,h.env); await h.mw.td2EditorEntryStart; await flush(); h.init();
    assert.deepEqual(h.labels(),form?['复制链接','编辑表单','编辑源码']:['复制链接','编辑源码']);
    assert.equal(h.doc.getElementById('ca-edit').href,h.mw.util.getUrl(h.values.wgPageName,{action:'edit'}));
    assert.equal(h.doc.getElementById('huiji-h1-edit-button'),null);
    assert.equal(h.native.parentElement,h.row());
    const count=h.calls.length;h.init();vm.runInNewContext(reader,h.env);await flush();assert.equal(h.calls.length,count);assert.equal(h.doc.querySelectorAll('#td2-page-actions').length,1);
  }
});
test('moving the source edit link preserves neighbouring skin controls', async()=>{
  const h=setup({role:'admin', otherHeadingAction:true}); await flush(); h.init();
  assert.equal(h.doc.getElementById('huiji-h1-edit-button').children[0].tagName,'BUTTON');
  assert.equal(h.native.parentElement,h.row());
});
test('late permissions and Editor entry both precede the inspector mode switch in DOM order',async()=>{
  for(const formFirst of [true,false]){
    const h=setup({role:'admin',form:true});
    const mode=new Element();mode.className='td2-inspector-mode';mode.textContent='PvE/PvP';h.row().appendChild(mode);
    const entry=new Element('a');entry.id='td2-js-edit-entry';entry.textContent='编辑表单';
    if(formFirst)h.h1.appendChild(entry);
    await flush();
    if(!formFirst){assert.deepEqual(h.labels(),['复制链接','编辑源码','PvE/PvP']);h.h1.appendChild(entry);}
    h.init();h.init();
    assert.deepEqual(h.labels(),['复制链接','编辑表单','编辑源码','PvE/PvP']);
    assert.equal(h.native.nextElementSibling,mode);
  }
});
test('only the visible article label is shortened; the title, URL and clipboard stay canonical',async()=>{
  for(const [title,expected,identity] of [
    ['常规装备/5.11 Tactical','5.11 Tactical'], ['游戏资料/装备','装备'],
    ['技能/无人机/前锋','无人机 · 前锋'], ['实用工具/配装伤害模拟器','配装伤害模拟器'],
    ['实用工具/配装仇恨模拟器','配装仇恨模拟器'], ['实用工具/配装伤害模拟器/使用指南','配装伤害模拟器 · 使用指南'],
    ['实用工具/配装仇恨模拟器/使用指南','配装仇恨模拟器 · 使用指南'],
    ['常规装备/名称A/B','名称A/B','名称A/B'], ['名称A/B','名称A/B','名称A/B'], ['首页','首页']
  ])for(const role of ['guest','user']) {
    const h=setup({title,role,identity,wrap:role==='user',query:'?debug=1#section',config:{wgPageName:title.replace(/ /g,'_')}});
    h.init();h.init();assert.equal(h.text.nodeValue,expected);assert.equal(h.doc.title,title+' · TD2 Wiki');
    assert.equal(h.extra.parentElement,h.h1);assert.equal(h.extra.textContent,'皮肤入口');
    assert.equal(h.values.wgPageName,title.replace(/ /g,'_'));
    assert.equal(h.env.location.href,'https://td2.huijiwiki.com/wiki/'+encodeURIComponent(title)+'?debug=1#section');
    h.row().children[0].events.click();await flush();assert.deepEqual(h.copied,['https://td2.huijiwiki.com/p/903']);
  }
});
test('sysop membership, non-reading contexts and custom labels preserve the full heading',()=>{
  const title='游戏机制/威胁度与索敌机制';
  for(const options of [{role:'admin'},{config:{wgUserGroups:['sysop']}},{config:{wgNamespaceNumber:10}},
    {config:{wgAction:'edit'}},{config:{wgIsArticle:false}},{query:'?diff=5'},{query:'?oldid=2'}]){
    assert.equal(setup({title,...options}).text.nodeValue,title);
  }
  assert.equal(setup({title,displayTitle:'作者自定义/保留'}).text.nodeValue,'作者自定义/保留');
  const h=setup({title});h.values.wgUserGroups=['sysop'];h.init();assert.equal(h.text.nodeValue,title);
});
test('server permission, group, and page identity failures never expose edit controls',async()=>{
  for(const deny of [r=>r.query.pages[0].actions.edit=false,r=>r.query.userinfo.groups=['verified'],r=>r.query.userinfo.rights=[],
    r=>r.query.userinfo.id=9,r=>r.query.pages[0].pageid=2,r=>r.query.pages[0].title='同名装备',r=>r.query.pages[0].missing=true]){
    const h=setup({role:'admin',deny});await flush();assert.deepEqual(h.labels(),['复制链接']);assert(h.native.hidden);
  }
  const offline=setup({role:'admin',networkError:true});await flush();assert.deepEqual(offline.labels(),['复制链接']);
});
test('historical views copy current page; non-content actions have no toolbar',async()=>{
  for(const query of ['?oldid=1','?diff=2']){const h=setup({role:'admin',query});await flush();assert.deepEqual(h.labels(),['复制链接']);assert.equal(h.calls.length,0);}
  for(const config of [{wgNamespaceNumber:-1},{wgNamespaceNumber:10},{wgNamespaceNumber:1},{wgAction:'edit'},{wgIsArticle:false}])assert.equal(setup({config}).row(),null);
});
test('late permission responses cannot add controls to a different page',async()=>{
  let release;const defer=new Promise(resolve=>{release=resolve;});const h=setup({role:'admin',defer});const old=h.row();h.values.wgPageName='新页面';h.values.wgArticleId=904;h.init();release();await flush();assert.equal(old.parentElement,null);assert.deepEqual(h.labels(),['复制链接']);
});
test('official PID URLs, canonical fallback, and clipboard feedback',async()=>{
  for(const options of [{},{helper:null},{helper:()=>'/index.php?curid=903'}]){
    const h=setup(options);h.row().children[0].events.click();await flush();assert.deepEqual(h.copied,['https://td2.huijiwiki.com/p/903']);assert.equal(h.row().children[0].textContent,'成功复制');assert.equal(h.doc.querySelector('textarea'),null);h.timers.at(-1)();assert.equal(h.row().children[0].textContent,'复制链接');
  }
  for(const options of [{config:{wgArticleId:0}},{config:{wgArticleId:-1}},{config:{wgArticleId:1.5}},{config:{wgArticleId:undefined}},
    {helper:()=>'/p/999'},{helper:()=> 'https://other.test/p/903'},{helper:()=>{throw Error('unavailable');}}]){
    const h=setup({...options,query:'?td2edit=1#section'});h.row().children[0].events.click();await flush();assert.deepEqual(h.copied,['https://td2.huijiwiki.com/wiki/'+encodeURIComponent('威胁度')]);
  }
  for(const options of [{noClipboard:true},{writeText:()=>Promise.reject(Error('denied'))},{writeText:()=>{throw Error('unavailable');}}]){
    const failure=setup(options);failure.row().children[0].events.click();await flush();assert.equal(failure.row().children[0].textContent,'复制失败');assert.deepEqual(failure.copied,[]);
  }
});

test('form transport rechecks permission before save and sends no denied write',async()=>{
  const transport=require('../ui/editor/src/mediawiki-adapter');
  for(const deny of [r=>r.user.groups=['verified'],r=>r.user.rights=[],r=>r.page.actions.edit=false]) {
    let posts=0;
    const state={user:{id:1,name:'Admin',groups:['sysop'],rights:['edit']},page:{title:'品牌套装-5.11 Tactical',pageid:617,ns:0,actions:{edit:true}}};
    const api={get:async p=>({curtimestamp:'2026-11-16T12:00:00Z',query:{userinfo:state.user,pages:[{...state.page,
      ...(p.rvprop?{revisions:[{revid:2602,parentid:2601,timestamp:'2026-11-16T11:00:00Z',sha1:'test',slots:{main:{contentmodel:'wikitext',contentformat:'text/x-wiki',content:raw}}}]}:{})}]}}),
      post:async()=>{posts++;throw Error('unexpected write');}};
    const adapter=transport.create(api,{origin:transport.ORIGIN,target:state.page.title,pageid:617,contractPages:true,enableWrites:true});
    const base=await adapter.load();deny(state);
    await assert.rejects(adapter.save(base,raw+'\n'),/EDITOR_ACCESS_DENIED|EDIT_LOGIN_REQUIRED/);assert.equal(posts,0);
  }
});
