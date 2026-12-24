import {searchRows} from '../../ui/search/index.mjs';

export function cached(limit,signal,read){
  const cache=new Map();
  signal.addEventListener('abort',()=>cache.clear(),{once:true});
  return key=>{
    if(cache.has(key)){
      const hit=cache.get(key);
      cache.delete(key);
      cache.set(key,hit);
      return hit;
    }
    const pending=read(key).catch(error=>{
      if(cache.get(key)===pending)cache.delete(key);
      throw error;
    });
    if(cache.size>=limit)cache.delete(cache.keys().next().value);
    cache.set(key,pending);
    return pending;
  };
}

export async function mount(root,signal,request,media,portrait) {
const listen=(type,callback)=>root.addEventListener(type,callback,{signal});
const q=(s,p=root)=>p.querySelector(s), all=(s,p=root)=>Array.from(p.querySelectorAll(s));
const html=s=>String(s==null?'—':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rich=s=>html(s).replace(/&lt;color name=(?:&quot;)?(?:legendary_)?orange(?:&quot;)?&gt;/g,'<em>').replace(/&lt;\/color&gt;/g,'</em>').replace(/\n/g,'<br>');
const num=v=>v==null||v===false?'—':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:3});
const icon=(id,cls='')=>id&&has('icons')?'<span aria-hidden="true" class="ea-icon ea-i'+id+' '+cls+'"></span>':'';
const load=cached(9,signal,key=>request('data/'+key+'.json'));
const fallback=root.innerHTML;
const roleClass={'普通':'ea-normal','老兵':'ea-veteran','精英':'ea-elite','具名':'ea-named'};
const groups={weak:'弱点',armor:'装甲板',device:'可破坏附件'};
let I, units, by, traits, active, card, requestId=0, frameId=0, statsId=0, f='',cat='',word='',group='',expanded=false;
let view=0, asset='', shape={}, pins=[], blocked=true, selected=null, preview=null, step=0, loaded=false;
let showMarks=true, tip=null;
const hiddenPins=new Set();
let role='',chosenRank,diff,party;
const capacity=()=>Math.min(5,Math.max(2,Math.floor((root.clientWidth+7)/192)));
const sections={common:'通用兵种',exclusive:'势力特有',machine:'机械单位',device:'部署装置'};
let batch=capacity();
const frame=TD2_ATLAS_FRAME;
// The RGB WebPs have a baked (21, 25, 28) matte. Key only that narrow colour
// range out of the completed frame so the model and callouts keep their colours.
const matteFilter='<svg class="ea-filters" width="0" height="0" aria-hidden="true">'+
  '<filter id="ea-matte" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1">'+
  '<feFlood flood-color="#15191c" result="matte"/>'+
  '<feBlend mode="difference" in="SourceGraphic" in2="matte"/>'+
  '<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  64 64 64 0 -.25" result="coverage"/>'+
  '<feComposite in="SourceGraphic" in2="coverage" operator="in"/></filter></svg>';
const has=k=>traits.has(k), which=u=>I.factions[u.f];
const kind=k=>I.classes[k].name, title=u=>u.n;
const category=u=>u.tags.includes('named')?'named':I.classes[u.a].group;
const grade=u=>u.tier?'品阶 '+u.tier+' 阶':'';
const tierOrder=list=>list[0].tier||4;
const faction=u=>which(u).name?u.f:'other';
const sideName=u=>which(u).name||(which(u).hint?'其他 · '+which(u).hint:'其他');
const usable=v=>v&&v!=='未知';
const choice=(value,text,sel)=>'<option value="'+html(value)+'"'+(String(value)===String(sel)?' selected':'')+'>'+html(text)+'</option>';
const selectBox=(id,label,opts)=>'<label>'+label+'<select id="'+id+'">'+opts+'</select></label>';
const table=(rows,heading=html)=>'<dl>'+rows.map(([l,r])=>'<div><dt>'+heading(l)+'</dt><dd>'+rich(r)+'</dd></div>').join('')+'</dl>';
const panel=(title,body,cls='')=>body?'<section class="ea-panel '+cls+'"><h3>'+title+'</h3>'+body+'</section>':'';
const tag=(v,cls='')=>usable(v)?'<span class="td2-resource-tag '+cls+'">'+html(v)+'</span>':'';
function init(data) {
  I=data;traits=new Set(I.enabled);
  resetTrial();
  const {factions,classes,names,roles,tags,size,metricsPerFile}=I;
  const start=I.units[I.start][0];
  // Redirects point into this exact order. Build-time exclusions already ran.
  units=I.units.map(([id,title,fac,cls,bits],i)=>{
    const [n,en]=names[title];
    const pos=id===start?0:i+(i<I.start?1:0);
    const glyph=classes[cls][1].unitIcons?.[id]??classes[cls][1].icon;
    const [native,side]=factions[fac];
    const profile=side.parent?side.hint:classes[cls][1].profiles?.[id];
    return {id,n,en,glyph,profile,route:I.routes?.[i],f:side.parent||native,a:classes[cls][0],r:roles[bits&3],tier:(bits>>10)&3,
      tags:tags.filter((t,j)=>bits&(16<<j)),shard:'d-'+Math.ceil(pos/size)};
  });
  I={difficulties:I.difficulties,links:I.links,start,roles,metricsPerFile,factions:Object.fromEntries(factions),classes:Object.fromEntries(classes)};
  by=new Map(units.map(u=>[u.id,u]));
  root.innerHTML='<header class="ea-mast"><span id="ea-total"></span><div id="ea-filter"></div></header>'+
    '<nav id="ea-tabs" aria-label="兵种分类"></nav><div id="ea-results" data-td2-motion-panel></div>'+
    '<div id="ea-live" role="status" aria-live="polite"></div>'+
    '<div id="ea-main"><div id="ea-switch"></div><div class="ea-deck"><div class="ea-left"><div class="ea-figure td2-frame">'+frame+
    matteFilter+'<header id="ea-name"></header><div id="ea-visual"></div></div><div id="ea-markers"></div></div>'+
    '<div class="ea-right"><div id="ea-metrics"></div><div id="ea-intro"></div><div id="ea-loadout"></div><div id="ea-more"></div></div></div>'+
    '<footer id="ea-links"></footer></div>';
  if(has('links'))q('#ea-links').innerHTML='<a href="'+html(I.links.targeting)+'">威胁度与索敌机制 ↗</a><a href="'+html(I.links.hub)+'">游戏机制 ↗</a>';
  if(has('search'))filters();
  document._td2NavboxMotion?.();
  results();route();
  window.addEventListener('hashchange',route,{signal});
  layout=new ResizeObserver(()=>{
    if(signal.aborted)return;
    if(batch!==capacity()){
      batch=capacity();
      results();
    }
  });
  layout.observe(root);
}
function filters(){
  const types=[['','全部资料'],['marked','有模型'],['team','队伍']];
  if(!has('cover')&&!has('turn'))types.splice(1,1);
  if(has('encounter'))types.push(['bounty','悬赏']);
  if(has('devices'))types.push(['summon','召唤物']);
  const ids=Array.from(new Set(units.map(faction))).sort((a,b)=>(a==='other')-(b==='other'));
  q('#ea-filter').innerHTML='<label class="ea-find"><input aria-label="搜索敌人" type="search" id="ea-query" placeholder="兵种、势力、悬赏 · 拼音或首字母" autocomplete="off" value="'+html(word)+'"></label>'+
    '<select aria-label="势力筛选" id="ea-side">'+choice('','全部势力',f)+ids.map(id=>choice(id,id==='other'?'其他':I.factions[id].name,f)).join('')+'</select>'+
    '<select aria-label="资料筛选" id="ea-type">'+types.map(x=>choice(x[0],x[1],cat)).join('')+
    '</select><button type="button" data-reset>重置</button>';
  const tabs=[['','全部'],...Object.entries(sections).filter(([k])=>units.some(u=>category(u)===k))];
  if(has('encounter'))tabs.push(['named','特殊首领']);
  q('#ea-tabs').innerHTML=tabs.map(([k,v])=>'<button data-group-tab="'+k+'" aria-pressed="'+(group===k)+'">'+v+'</button>').join('')+
    '<button data-expand aria-controls="ea-results"></button>';
}
// Fetch the shared dictionary on first use. A late response cannot replace a
// cleared query or another card selected through a deep link.
let searchIndex, searchSeq=0, hits=null;
const markedNames=new Set();
function clearQuery(){
  searchSeq++;word='';hits=null;markedNames.clear();
}
function prepareSearch(index){
  const aliases={...index.aliases};
  const names=[...new Set(Object.values(aliases).flat())];
  // Reuse the same field scores for highlighting individual encounter names.
  const labels=names.map(name=>{
    const uid='name/'+name;
    aliases[uid]=[name];
    return {uid,name};
  });
  return {aliases,readings:index.readings,names:labels,rows:units.map(u=>({uid:u.id}))};
}
async function search(text){
  clearQuery();
  const seq=searchSeq;
  const terms=text.trim().split(/\s+/).filter(Boolean);
  if(!terms.length){change();return;}
  if(!searchIndex){
    let index;
    try{index=await load('search');}
    catch(e){
      if(seq===searchSeq)q('#ea-live').textContent='搜索资料加载失败';
      return;
    }
    if(seq!==searchSeq)return;
    searchIndex=prepareSearch(index);
  }
  let rows=searchIndex.rows;
  for(const term of terms){
    rows=searchRows(searchIndex,rows,term);
    for(const row of searchRows(searchIndex,searchIndex.names,term))markedNames.add(row.name);
  }
  word=text.trim();
  // Prefer the visible card or faction over an English substring or an encounter alias.
  const priority=u=>Number(markedNames.has(sideName(u)))+
    (markedNames.has(u.n)?1:markedNames.has(kind(u.a))?0.5:0);
  hits=rows.map(row=>by.get(row.uid)).sort((a,b)=>priority(b)-priority(a));
  change();
}
function matches(u){
  return (!f||f===faction(u))&&(!cat||u.tags.includes(cat))&&
    (!group||category(u)===group)&&(!hits||hits.includes(u));
}
function buckets(){
  const result=new Map();
  for(const u of (hits||units).filter(matches)){
    const key=category(u)==='named'?u.id:u.a;
    if(!result.has(key))result.set(key,[]);
    result.get(key).push(u);
  }
  const rows=[...result.values()];
  if(!word&&!group)rows.sort((a,b)=>tierOrder(a)-tierOrder(b)||
    Number(category(a[0])==='named')-Number(category(b[0])==='named'));
  return rows;
}
function preferred(list){
  return list.includes(active)?active:list.find(u=>u.f===active?.f)||list[0];
}
function tile(list){
  const sel=list.includes(active),u=sel?active:preferred(list), boss=category(u)==='named';
  const emblems=new Map();
  for(const x of list){
    const id=which(x).icon;
    if(!id||!has('icons'))continue;
    if(!emblems.has(id))emblems.set(id,new Set());
    emblems.get(id).add(sideName(x));
  }
  const symbols=[...emblems].map(([id,names])=>'<span title="'+html([...names].join('、'))+'">'+icon(id)+'</span>').join('');
  const labels=[...new Set(list.map(sideName))].join('、');
  const name=boss?title(u):kind(u.a);
  const desc=html([name,labels].filter(Boolean).join(' · '));
  return '<button data-key="'+u.id+'" aria-pressed="'+sel+'" aria-label="'+desc+'" title="'+desc+'">'+
    '<span class="ea-kind">'+icon(u.glyph)+'<b class="td2-name-window"><span class="td2-name-motion">'+html(name)+'</span></b></span>'+
    '<small>'+(symbols||html(labels))+'</small></button>';
}
function results(){
  const list=buckets(),limit=capacity(), boss=group==='named';
  const focus=document.activeElement?.closest('#ea-results button');
  q('#ea-total').innerHTML='共 <b>'+list.length+'</b> '+(boss?'位':group?'类':'项');
  if(!has('search')){
    q('#ea-results').innerHTML=selectBox('ea-simple','选择兵种',list.map(g=>choice(preferred(g).id,title(g[0]),g.includes(active)?preferred(g).id:'')).join(''));return;
  }
  const grouped=!word&&!group&&has('tier');
  const grids=grouped?[1,2,3,4].map(n=>list.filter(g=>tierOrder(g)===n)).filter(rows=>rows.length):[list];
  const expand=q('[data-expand]');
  expand.hidden=grids.length<=1&&list.length<=limit;
  expand.setAttribute('aria-expanded',expanded);
  expand.textContent=expanded?'收起':'展开';
  const grid=items=>'<div class="ea-cards">'+items.map(tile).join('')+'</div>';
  let body='';
  if(!list.length)body='<p>没有匹配的敌人</p>';
  else if(!expanded){
    const chosen=list.find(g=>g.includes(active));
    const rows=grids.find(items=>items.includes(chosen))||grids[0];
    const start=Math.floor(Math.max(0,rows.indexOf(chosen))/limit)*limit;
    body=grid(rows.slice(start,start+limit));
  }else if(grouped){
    for(const rows of grids){
      const caption=grade(rows[0][0])||'不计入品阶';
      body+='<h3>'+caption+' <small>'+rows.length+'</small></h3>'+grid(rows);
    }
  }else body=grid(list);
  const box=q('#ea-results');
  box.style.setProperty('--cols',limit);
  box.classList.toggle('is-open',expanded);
  box.innerHTML=body;
  if(focus)q('.ea-cards [aria-pressed=true]')?.focus({preventScroll:true});
}
function reset(){
  clearQuery();f=cat=group='';expanded=false;
  if(has('search'))filters();
}
function resetTrial(){
  chosenRank='';diff=4;party=4;
}
function trialRank(u,available){
  return [chosenRank,'精英',u.r].find(rank=>available.includes(rank))||available[0]||'';
}
function change(){
  const list=buckets();
  expanded=!!word&&list.length>capacity();
  results();
  if(list.length){
    const g=list.find(g=>g.includes(active))||list.find(g=>g[0].a===active?.a)||list[0];
    go((word?list[0][0]:preferred(g)).id);
  }else{
    routing++;requestId++;statsId++;stopScene();
    q('#ea-main').hidden=true;delete root.dataset.ready;
  }
}
let routing=0;
async function route(){
  if(signal.aborted)return;
  const seq=++routing;
  // A deep link chosen while the first dictionary request is pending wins.
  if(!searchIndex&&q('#ea-query')?.value){clearQuery();q('#ea-query').value='';}
  let id=location.hash.slice(1).toUpperCase()||I.start;
  if(!by.has(id)&&/^[0-9A-F]{32}$/.test(id)){
    const redirects=await load('redirects').catch(()=>({}));
    if(seq!==routing)return;
    id=units[redirects[id]]?.id;
  }
  const u=by.get(id)||by.get(I.start);
  if(!matches(u))reset();
  await show(u);
}
function go(id){
  if(signal.aborted||!by.has(id))return;
  if(location.hash==='#'+id)route();else location.hash=id;
}
function switcher(u){
  if(category(u)==='named'){q('#ea-switch').replaceChildren();return;}
  const members=units.filter(x=>x.a===u.a&&category(x)!=='named'&&(!cat||x.tags.includes(cat)));
  const ids=[...new Set(members.map(x=>x.f))];
  const local=members.filter(x=>x.f===u.f).sort((a,b)=>!!a.profile-!!b.profile);
  const sides=ids.length>1?'<div class="ea-sides" role="group" aria-label="切换势力">'+
    ids.map(id=>{
      const x=u.f===id?u:members.find(v=>v.f===id);
      return '<button data-side="'+x.id+'" aria-pressed="'+(u.f===id)+'">'+icon(which(x).icon)+html(sideName(x))+'</button>';
    }).join('')+'</div>':'';
  const profiles=local.length>1&&local.some(x=>x.profile)?
    '<div class="ea-sides ea-profiles" role="group" aria-label="切换配置">'+
    local.map(x=>'<button data-profile="'+x.id+'" aria-pressed="'+(u===x)+'">'+
      html(x.profile||'默认')+'</button>').join('')+'</div>':tag(u.profile);
  q('#ea-switch').innerHTML=sides+profiles;
}
async function show(u){
  const token=++requestId;
  q('#ea-live').textContent='';q('#ea-main').hidden=false;delete root.dataset.ready;
  try {
    const [model,marked,...ranks]=u.route||[];
    const rank=trialRank(u,I.roles.filter((_,i)=>ranks[i]!=null));
    const metric=ranks[I.roles.indexOf(rank)];
    const angle=model===asset?step:0;
    if(model && !angle && portrait)portrait('art/'+model+'/0.webp').catch(()=>{});
    // Optional shards share the mount cache. Preserve the normal retry and fallback paths.
    const [group]=await Promise.all([
      load(u.shard),
      metric!=null && load('m-'+metric).catch(()=>null),
      marked && request('art/'+model+'/'+angle+'.json').catch(()=>null)
    ]);
    if(token!==requestId)return;
    active=u;card=group[u.id];root.dataset.current=u.id;
    role=trialRank(u,Object.keys(card.ranks||{}));results();
    switcher(u);
    q('#ea-name').innerHTML=(has('identity')?icon(which(u).icon,'ea-emblem'):'')+
      '<div class="ea-id"><div><h2>'+html(title(u))+'</h2>'+ (has('identity')&&u.en&&u.en!==title(u)?'<span lang="en">'+html(u.en)+'</span>':'')+'</div><div class="ea-badges">'+
      (u.tags.includes('named')&&kind(u.a)!==title(u)?tag(kind(u.a)):'')+tag(grade(u),'ea-grade')+
      (has('identity')?tag(sideName(u),'ea-faction')+tag('最低阶级 · '+u.r,'ea-min '+roleClass[u.r])+card.form.map(t=>tag(t)).join('')+
        tag(u.tags.includes('device')?'部署装置':u.tags.includes('summon')?'召唤物':''):'')+'</div></div>';
    scene();controls();details();root.dataset.ready=u.id;
  }catch(e){if(token===requestId){q('#ea-live').textContent='资料加载失败';q('#ea-main').hidden=true;}}
}
function controls(){
  ++statsId;
  const slot=q('#ea-metrics'), ranks=I.roles.filter(t=>card.ranks?.[t]);
  if(!['growth','party','damage'].some(has)){slot.replaceChildren();return;}
  if(!ranks.length){slot.replaceChildren();return;}
  slot.innerHTML=panel('属性','<div class="ea-params">'+
    selectBox('ea-role','阶级',ranks.map(t=>choice(t,t,role)).join(''))+
    selectBox('ea-diff','难度',I.difficulties.map((t,i)=>choice(i+1,t,diff)).join(''))+
    selectBox('ea-party','队伍',[1,2,3,4].map(t=>choice(t,t+' 人',party)).join(''))+
    '</div><div class="ea-numbers" aria-live="polite"></div>','ea-growth');
  scores();
}
async function scores(){
  const slot=q('.ea-numbers'), seq=++statsId, mid=card.ranks[role];
  slot.textContent='…';delete slot.dataset.case;
  all('[data-durability],[data-shot]').forEach(node=>{node.textContent='';});
  comment();
  try{
    const pack=await load('m-'+Math.ceil(+mid.slice(1)/I.metricsPerFile));
    if(seq!==statsId)return;
    const key=[40,diff,party].join('/'), fields=[];
    const offset=(diff-1)*4+party-1;
    if(has('growth'))fields.push('生命值','装甲条');
    const damageColumn=fields.length;
    if(has('damage'))fields.push('伤害相对成长倍率');
    if(has('party'))fields.push('组队生命比');
    const values=fields.map((_,i)=>pack.values[pack.rows[mid][offset*fields.length+i]]);
    slot.innerHTML=fields.map((name,i)=>{
      const value=values[i], major=has('growth')&&i<2;
      const formatted=value==null?'—':major?num(Math.round(value)):num(value)+' ×';
      return '<div class="'+(major?'ea-major ea-stat-'+i+(formatted.length>10?' is-wide':''):'ea-minor')+'"><span>'+name+'</span><b>'+formatted+'</b></div>';
    }).join('');
    if(has('growth')){
      const hp=values[0], durability=[];
      for(const node of all('[data-durability]')){
        const i=+node.dataset.durability, ratio=card.parts[i][2][I.roles.indexOf(role)];
        if(!Number.isFinite(hp)||!Number.isFinite(ratio))continue;
        durability[i]=Math.round(hp*ratio);
        node.textContent=num(durability[i]);
      }
      if(card.bar)armorSummary(slot,values[1],durability);
    }
    if(card.shots&&has('damage'))updateShots(values[damageColumn]);
    comment();
    slot.dataset.case=key;slot.dataset.rank=role;
  }catch(e){if(seq===statsId)slot.textContent='—';}
}
function weight(i){
  const part=card.parts?.[i];
  if(!part)return '';
  const value=usable(part[1])?num(part[1])+' ×':'';
  const hp=part[2]?'<b data-durability="'+i+'"></b>':'';
  return '<span class="ea-weight">'+hp+value+'</span>';
}
function armorSummary(slot,value,durability){
  const field=q('.ea-stat-1',slot);
  const supported=card.bar==='role_reference'||card.bar==='mission_threshold';
  const known=supported&&value>1;
  q('span',field).textContent=known?'装甲条参考值':'装甲条';
  if(!known){
    const pending=card.bar==='unknown'&&value>1;
    q('b',field).textContent=pending?'待核':'—';
    field.classList.toggle('is-empty',!pending);
  }
  if(!card.plates?.length)return;
  const plates=card.plates.map(i=>durability[i]);
  if(!plates.every(Number.isFinite))return;
  const low=Math.min(...plates), high=Math.max(...plates);
  const summary=low===high?num(low):num(low)+'–'+num(high);
  const title=plates.length===1?'装甲板耐久':'装甲板 · '+plates.length+' 块，每块耐久';
  field.insertAdjacentHTML('afterend','<div class="ea-minor ea-plates"><span>'+title+'</span><b>'+summary+'</b></div>');
}
function updateShots(multiplier){
  if(!Number.isFinite(multiplier))return;
  const hit=n=>num(Math.floor(n*multiplier));
  for(const box of all('[data-shot]')){
    const [hi,lo]=card.shots[role][+box.dataset.shot];
    box.innerHTML='<span>单发参考伤害</span><span>最佳射程<b>'+hit(hi)+'</b></span>'+
      '<span>长射程<b>'+(lo===false?'无此区间':hit(lo))+'</b></span>';
  }
}
function equipmentRows(rows,refs){
  if(!refs)return table(rows);
  const note=text=>'<div class="ea-note">单发参考伤害 · '+html(text)+'</div>';
  if(typeof refs[0]==='string'&&refs.every(v=>v===refs[0]))return table(rows)+note(refs[0]);
  return rows.map((row,i)=>table([row])+(Array.isArray(refs[i])?
    '<div class="ea-shots" data-shot="'+i+'"></div>':note(refs[i]))).join('');
}
function equipment(){
  const slot=q('#ea-equipment');
  if(!slot)return;
  const rank=role||active.r, rows=card.loadout[rank], refs=card.shots?.[rank];
  slot.innerHTML=rows?.length?panel('武器装备',equipmentRows(rows,refs)):'';
}
function details(){
  const c=card;
  const lines=usable(c.official)?c.official.split('\n').filter(Boolean):[];
  const official=lines.length?'<ul class="ea-hints">'+lines.map(l=>'<li>'+rich(l.replace(/^－/,''))+'</li>').join('')+'</ul>':'';
  q('#ea-intro').innerHTML=panel('战斗说明',official)+(usable(c.lore)?'<details class="ea-lore"><summary>背景资料</summary><blockquote>'+rich(c.lore)+'</blockquote></details>':'');
  const abilities=(c.actions||[]).map(([group,skills])=>panel(group,'<p>'+skills.map(html).join('、')+'</p>','ea-ability')).join('');
  q('#ea-loadout').innerHTML=abilities+(c.loadout?'<div id="ea-equipment" aria-live="polite"></div>':'')+
    panel('关联单位',c.calls?.map(k=>'<button data-key="'+k+'">'+html(title(by.get(k)))+'</button>').join(' '));
  equipment();
  const blocks=[];
  if(c.resist?.length)blocks.push(panel('抗性与减伤基值',table(c.resist.map(x=>[x[0],num(x[1]*100)+'%']))));
  if(c.parts?.length&&!q('.ea-legend'))q('#ea-markers').innerHTML=panel('部件耐久与计量倍率',
    '<dl>'+c.parts.map(([name],i)=>'<div><dt>'+html(name)+'</dt><dd>'+weight(i)+'</dd></div>').join('')+'</dl>');
  const encounters=[];
  const rows=(c.encounters||[]).map(([id,n,t])=>{
    const wave=c.waves?.find(x=>x[0]===id);
    return [n||'—',[t,wave?'第 '+wave[2]+' 波':''].filter(usable).join(' · ')||'—'];
  });
  if(!rows.length&&c.waves)for(const x of c.waves)rows.push([x[1]||'—','第 '+x[2]+' 波']);
  const match=name=>markedNames.has(name);
  const encounterName=name=>match(name)?'<mark class="is-match">'+html(name)+'</mark>':html(name);
  const visible=rows.filter(([n,t])=>n!=='—'||t!=='—');
  if(visible.length){
    visible.sort((a,b)=>Number(match(b[0]))-Number(match(a[0])));
    encounters.push(panel('悬赏遭遇',table(visible,encounterName),'ea-bounty'));
  }
  if(c.mentions?.length){
    const names=c.mentions.filter(usable).map(name=>'<li>'+encounterName(name)+'</li>').join('');
    if(names)encounters.push(panel('其他遭遇','<ul class="ea-mentions">'+names+'</ul>'));
  }
  const more=q('#ea-more');
  more.innerHTML=blocks.join('')+(encounters.length?'<div id="ea-encounters">'+encounters.join('')+'</div>':'');
  if(more.querySelector('.is-match'))q('#ea-intro').before(more);
  else q('#ea-loadout').after(more);
}
function partRow(p){
  const control=card.breaks?.includes(p.id)?'data-damage':'data-mark-part';
  return '<li data-id="'+p.id+'" data-group="'+p.group+'" data-slot="'+p.slot+'">'+
    '<button type="button" class="ea-part" '+control+'="'+p.id+'" aria-pressed="true" disabled>'+
    '<span class="co-ln">'+p.id+'</span><span class="co-lt">'+html(p.label)+'</span>'+weight(p.slot)+'</button></li>';
}
function turntable(){
  const arrow=(delta,label)=>'<button type="button" class="ea-step" data-turn-by="'+delta+'" aria-label="'+label+'">'+
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="'+
    (delta<0?'M11 2L5 8L11 14':'M5 2L11 8L5 14')+'" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>';
  const ticks='<span class="ea-ticks" aria-hidden="true">'+'<i></i>'.repeat(8)+'</span>';
  return '<div class="ea-rotation">'+arrow(-1,'向左旋转 45°')+'<div class="ea-track">'+ticks+
    '<input type="range" aria-label="旋转视角" min="0" max="7" step="1" value="0"></div>'+
    arrow(1,'向右旋转 45°')+'</div>';
}
function stopScene(){
  cancelAnimationFrame(paint);
  resize?.disconnect();loaded=false;frameId++;patchId++;
}
function scene(){
  stopScene();
  broken=0;atlas=null;
  const host=q('#ea-visual'), mark=q('#ea-markers');
  if(!has('turn')&&!has('cover')){host.innerHTML=mark.innerHTML='';return;}
  hiddenPins.clear();
  if(asset!==card.model)step=0;
  view=-1;
  asset=card.model; pins=asset&&has('marks')&&card.pins||[]; selected=preview=tip=null;
  shape={};
  const canTurn=asset&&has('turn')&&!card.still;
  if(!canTurn)step=0;
  host.innerHTML='<div id="ea-stage" tabindex="'+(canTurn?'0':'-1')+'" aria-label="外观" data-turn="'+!!canTurn+'"><div class="ea-ghost">'+icon(active.glyph||which(active).icon)+'<span>暂无外观图</span></div>'+
    '<img class="ea-portrait" hidden alt="'+html(title(active))+'">'+
    (card.breaks?'<canvas class="ea-patches" hidden aria-hidden="true"></canvas>':'')+
    '<div class="ea-overlay"></div><span id="ea-comment" role="status"></span></div>'+
    (canTurn?turntable():'')+
    (pins.length?'<div class="ea-flags"><label><input type="checkbox" data-marks '+(showMarks?'checked':'')+'>显示全部标注线</label>'+
      '<label><input type="checkbox" data-block '+(blocked?'checked':'')+'>显示遮挡</label></div>':'');
  const bound=new Set(pins.map(p=>p.slot));
  // A capacity without an anchor has no line to toggle.
  const unbound=card.parts?.map(([label],i)=>bound.has(i)?'':
    '<div data-slot="'+i+'"><dt class="co-lt">'+html(label)+'</dt><dd>'+weight(i)+'</dd></div>').join('');
  const [restore,hide]=card.breaks?['全部完好','全部破坏']:['全部显示','全部隐藏'];
  const toggles='<button type="button" data-damage="reset" disabled>'+restore+'</button>'+
    '<button type="button" data-damage="all" disabled>'+hide+'</button>';
  mark.innerHTML=pins.length?panel('部件标注',
    '<div class="ea-legend-title">'+toggles+(card.parts?.length?'<span>部件耐久 · 基础倍率</span>':'')+'</div>'+
    '<ol class="co-legend ea-legend">'+pins.map(partRow).join('')+'</ol>'+
    (unbound?'<dl class="ea-unbound">'+unbound+'</dl>':''),'ea-parts'):'';
  const stage=q('#ea-stage');
  if(pins.length){
    resize=new ResizeObserver(()=>{if(stage.isConnected&&loaded)annotate();});
    resize.observe(stage);
  }
  if(canTurn)bindRotation(stage);
  if(asset)yaw(step);else stage.dataset.state='placeholder';
}
let paint=0,layout,resize,broken=0,atlas=null,patchId=0;
const bit=id=>1<<(id-1);
const detached=p=>!!(p.parent&&(broken&bit(p.parent)));
const removed=p=>detached(p)||!!(broken&bit(p.id));
function damage(mode){
  selected=tip=null;
  preview=Number(mode)||null;
  if(mode==='reset'||mode==='all'){
    broken=0;hiddenPins.clear();
    if(mode==='all')for(const {id} of pins){
      if(card.breaks?.includes(id))broken|=bit(id);
      else hiddenPins.add(id);
    }
  }else broken^=bit(+mode);
  if(card.breaks)compose();else annotate();
}
// Each nontransparent pixel has exactly one compatible tile, including the exposed
// body at mask zero. An atlas is fetched only when damage is requested.
async function compose(){
  const canvas=q('.ea-patches');
  if(!canvas)return;
  const token=++patchId;
  canvas.hidden=true;
  canvas.dataset.mask='0';
  if(loaded)annotate();
  if(!broken||!loaded||!shape._tiles)return;
  try{
    if(!atlas){
      const image=new Image();
      image.src=media('art/'+asset+'/parts.webp');
      atlas=image.decode().then(()=>image);
    }
    const img=await atlas;
    if(token!==patchId||!canvas.isConnected)return;
    const portrait=q('.ea-portrait');
    if(canvas.width!==portrait.naturalWidth)canvas.width=portrait.naturalWidth;
    if(canvas.height!==portrait.naturalHeight)canvas.height=portrait.naturalHeight;
    const ctx=canvas.getContext('2d');
    // Composite at native resolution before scaling. Independently resampled alpha
    // edges would retain a thin outline of the intact shield.
    ctx.drawImage(portrait,0,0);
    // Zero-intact tiles are the sparse stripped base. Restore the nearest
    // compatible intact surfaces on top, including parts exposed by another break.
    for(const base of [true,false]){
      for(const [need,off,sx,sy,w,h,x,y] of shape._tiles){
        if(base?!need:need&&!(broken&need)&&(broken&off)===off)ctx.drawImage(img,sx,sy,w,h,x,y,w,h);
      }
    }
    canvas.dataset.mask=String(broken);
    canvas.hidden=false;
  }catch(e){
    if(token!==patchId)return;
    atlas=null;broken=0;annotate();
    q('#ea-comment').textContent='部件图加载失败';
  }
}
function bindRotation(stage){
  const slider=q('.ea-track input');
  const keys=e=>{
    const delta={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
    if(delta){e.preventDefault();yaw(step+delta);}
    else if(e.key==='Home'){e.preventDefault();yaw(0);}
    else if(e.key==='End'){e.preventDefault();yaw(7);}
  };
  q('.ea-rotation').onkeydown=stage.onkeydown=keys;
  slider.oninput=()=>yaw(+slider.value);
  let grab;
  stage.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||e.target.closest('button'))return;
    if(!e.target.closest('[data-id]'))stage.setPointerCapture(e.pointerId);
    grab={start:e.clientX,origin:step,id:e.pointerId,width:stage.clientWidth};
  };
  stage.onpointermove=e=>{
    if(!grab||grab.id!==e.pointerId)return;
    if(!stage.hasPointerCapture(e.pointerId)){
      if(Math.abs(e.clientX-grab.start)<4)return;
      stage.setPointerCapture(e.pointerId);
    }
    yaw(grab.origin+Math.round((grab.start-e.clientX)*8/grab.width));
  };
  stage.onpointerleave=e=>{if(!stage.hasPointerCapture(e.pointerId))grab=null;};
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
    if(grab?.id===e.pointerId)grab=null;
  };
}
// Buttons, stage drags and keyboard turns share the same eight stops.
function yaw(value){
  const next=step=((value%8)+8)%8;
  const slider=q('.ea-track input');
  if(slider){
    slider.value=step;
    slider.setAttribute('aria-valuetext',step===0?'正面':step*45+'°');
    all('.ea-ticks i').forEach((tick,i)=>tick.classList.toggle('is-current',i===step));
  }
  cancelAnimationFrame(paint);
  if(next===view)return;
  if(view<0)rotate(next);
  else paint=requestAnimationFrame(()=>rotate(next));
}
async function localPortrait(path){
  const img=new Image();
  img.src=media(path);
  await img.decode();
  return img;
}
async function rotate(i){
  if(!asset)return;
  view=i;preview=null;
  const token=++frameId;patchId++;
  const stage=q('#ea-stage'),key=asset+'/'+view;
  stage.dataset.state='loading';stage.dataset.frame=key;
  try{
    const path='art/'+key+'.webp';
    const picture=portrait?portrait(path):localPortrait(path);
    const metadata=async()=>{
      if(!pins.length)return {};
      const path='art/'+key+'.json';
      try{return await request(path);}
      catch(e){return token===frameId?request(path).catch(()=>null):null;}
    };
    const [img,overlay]=await Promise.all([picture,metadata()]);
    if(token!==frameId)return;
    img.hidden=false;img.className='ea-portrait';img.alt=title(active);
    shape=overlay||{};q('.ea-portrait').replaceWith(img);q('.ea-ghost').hidden=true;
    q('#ea-comment').textContent='';
    loaded=true;
    for(const button of all('.ea-legend-title button'))button.disabled=!overlay||!!card.breaks&&!shape._tiles;
    if(card.breaks){
      await compose();
      if(token!==frameId)return;
    }else annotate();
    stage.dataset.state='ready';
  }catch(e){
    if(token!==frameId)return;
    shape={};loaded=false;patchId++;
    const canvas=q('.ea-patches');if(canvas)canvas.hidden=true;
    q('.ea-portrait').hidden=true;q('.ea-ghost').hidden=false;
    stage.dataset.state='fallback';
    if(view!==0&&has('cover')){yaw(0);return;}
    q('.ea-overlay').replaceChildren();q('#ea-comment').textContent='';
    stage.dataset.turn='false';stage.tabIndex=-1;stage.onpointerdown=stage.onkeydown=null;
    q('#ea-markers').replaceChildren();q('.ea-flags')?.remove();q('.ea-rotation')?.remove();details();if(q('.ea-numbers'))scores();
  }
}
function highlight(id){
  all('.ea-overlay [data-id],.ea-legend [data-id]').forEach(n=>{
    n.classList.toggle('is-lit',+n.dataset.id===id);
    n.classList.toggle('is-dim',!!id&&+n.dataset.id!==id);
  });
  tip=pins.find(t=>t.id===id);
  comment();
}
// Reuse the formatted result of the active metrics request. The slot can also
// point to a part that has durability but no projected mesh.
function inView(p,s){
  return s&&(p.point?s.inFrame&&!s.behind:s.pixels>0);
}
function comment(){
  const box=q('#ea-comment');
  if(!box)return;
  if(!tip){box.textContent='';return;}
  const hp=q('[data-durability="'+tip.slot+'"]')?.textContent;
  const data=shape[tip.id];
  const state=!tip.id?'':detached(tip)?'随主体移除':removed(tip)?'已破坏':
    hiddenPins.has(tip.id)||!showMarks?'标注已隐藏':!data?'':!inView(tip,data)?'遮挡':'';
  box.textContent=[tip.label,tip.point?'骨点':groups[tip.group],hp,state].filter(Boolean).join(' · ');
}
// Work in CSS pixels. The single SVG group has an 11px outer square, 2px gap
// and 5px core. Browser zoom transforms the two shapes around the same centre.
function lock(item,extra=''){
  const {ax,ay,attr}=item;
  return '<g'+attr+' class="ea-pin '+extra+'" transform="translate('+(ax-5.5)+' '+(ay-5.5)+')">'+
    '<polygon fill="white" fill-rule="evenodd" points="0,0 11,0 11,11 0,11 0,0 1,1 1,10 10,10 10,1 1,1"/>'+
    '<rect x="3" y="3" width="5" height="5" fill="currentColor"/></g>';
}
// Pool adjacent labels until the rows fit, keeping the centre of each cluster
// close to its anchors. The same monotone order at both ends prevents crossings.
function lanes(line,gap,low,high){
  line.sort((a,b)=>a.ay-b.ay||a.p.id-b.p.id);
  const blocks=[];
  line.forEach(({ay},i)=>{
    let mean=ay-i*gap,count=1;
    while(blocks.length&&blocks.at(-1).mean>mean){
      const b=blocks.pop();
      mean=(b.mean*b.count+mean*count)/(count+b.count);
      count+=b.count;
    }
    blocks.push({mean,count});
  });
  let i=0;
  for(const {mean,count} of blocks){
    const start=Math.max(low,Math.min(high-gap*(line.length-1),Math.floor(mean)+.5));
    for(let j=0;j<count;j++,i++)line[i].y=start+i*gap;
  }
}
function routeLabels(items,W,H){
  const sides=[[],[]],lines=[],locks=[],labels=[];
  const space=Math.min(144,Math.floor(W*.21));
  const short=W<460||items.some(t=>t.p.label.length*13+16>space||Math.min(t.ax,W-t.ax)<space+24);
  // When nearly level anchors can exit on opposite sides, fan them outward.
  items.sort((a,b)=>a.ay-b.ay);
  for(const item of items){
    const side=+(item.ax>=W/2),near=sides[side].at(-1);
    const other=sides[1-side];
    if(near&&item.ay-near.ay<7&&other.every(t=>Math.abs(t.ay-item.ay)>=7&&Math.abs(t.ay-near.ay)>=7)){
      const inner=Math.abs(near.ax-W/2)<Math.abs(item.ax-W/2)?near:item;
      if(Math.abs(inner.ax-W/2)<W*.14){
        other.push(inner);
        if(inner===near)sides[side].pop();
        else continue;
      }
    }
    sides[side].push(item);
  }
  const count=Math.max(1,...sides.map(a=>a.length));
  const gap=short?Math.min(23,Math.floor((H-10)/count)):29;
  const size=short?gap-2:23;
  const margin=short?27:space;
  for(const [side,line] of sides.entries()){
    if(!line.length)continue;
    lanes(line,gap,Math.ceil(size/2)+4.5,Math.floor(H-size/2)-5.5);
    // Every turn lies between the outermost lock and the text column.
    // Upward runs turn from top to bottom, downward runs from bottom to top.
    // The first run to turn cannot cut across a neighbour's horizontal exit.
    const dir=side?1:-1,edge=(side?Math.floor(W)-margin:margin)+.5;
    const reach=Math.min(Math.floor(W*.265),...line.map(t=>Math.floor(side?W-t.ax:t.ax)-9));
    const inner=(side?Math.floor(W)-reach:reach)+.5;
    // Quantize the shared starts, keeping repeated heights on distinct scanlines.
    const exits=line.map(({ax,ay},i)=>{
      const j=line.findIndex(t=>dir*(t.ax-ax)>0&&Math.abs(t.ay-ay)<7);
      return j<0?ay:ay+(i<j?-5:5);
    }).sort((a,b)=>a-b);
    for(let i=line.length-2;i>=0;i--)exits[i]=Math.min(exits[i],exits[i+1]-2);
    for(let i=0;i<line.length;i++){
      const item=line[i];
      const exit=exits[i]=Math.max(item.ay-5,exits[i],i?exits[i-1]+2:0);
      if(Math.abs(item.y-exit)<2)item.y=exit;
    }
    const turns=line.map((_,i)=>i).filter(i=>line[i].y!==exits[i]);
    const tracks=turns.filter(i=>line[i].y<exits[i]).concat(turns.filter(i=>line[i].y>exits[i]).reverse());
    const step=Math.min(7,Math.floor(Math.abs(edge-inner)/Math.max(1,tracks.length)));
    for(const [i,item] of line.entries()){
      const {p,ax,y,attr,visible}=item;
      const muted=visible?'':'is-occluded';
      const exit=exits[i],start=ax+dir*5;
      const track=inner+dir*step*tracks.indexOf(i);
      const bends=y===exit?'':track+','+exit+' '+track+','+y+' ';
      lines.push('<g'+attr+' class="ea-wire '+muted+'"><polyline points="'+
        start+','+exit+' '+bends+edge+','+y+'"/>'+
        '<rect x="'+(edge-1.5)+'" y="'+(y-1.5)+'" width="3" height="3" fill="currentColor"/></g>');
      locks.push(lock(item,muted));
      labels.push('<button'+attr+' class="ea-label '+(short?'is-short ':'')+muted+'" style="height:'+size+
        'px;top:'+y+'px;'+(side?'left:':'right:')+(W-margin)+'px" aria-label="'+html(p.label)+'">'+
        (short?p.id:html(p.label))+'</button>');
    }
  }
  // Leave the transparent gap inside every lock clear even in dense rows.
  const holes=items.map(t=>'<rect x="'+(t.ax-6.5)+'" y="'+(t.ay-6.5)+'" width="13" height="13"/>');
  const mask='<mask id="ea-clear"><rect width="100%" height="100%" fill="white"/>'+holes.join('')+'</mask>';
  return {lines:mask+'<g mask="url(#ea-clear)">'+lines.join('')+'</g>'+locks.join(''),labels:labels.join('')};
}
function annotate(){
  const stage=q('#ea-stage');if(!stage||!loaded)return;
  const layer=q('.ea-overlay'),{width:W,height:H}=layer.getBoundingClientRect();
  if(W<2||H<2)return;
  const parts=[],items=[];
  for(const p of pins){
    const s=shape[p.id],li=q('.ea-legend [data-id="'+p.id+'"]');
    const visible=inView(p,s);
    const gone=removed(p), hidden=hiddenPins.has(p.id);
    const button=q('button',li), canBreak=button.hasAttribute('data-damage');
    button.disabled=canBreak?detached(p)||!shape._tiles:!s;
    button.setAttribute('aria-pressed',String(!gone&&!hidden));
    const action=canBreak?(detached(p)?'随主体移除':gone?'恢复':'破坏'):(hidden?'显示标注':'隐藏标注');
    button.setAttribute('aria-label',action+' · '+p.label);
    li.classList.toggle('is-broken',gone);
    if(!showMarks||!s||gone||hidden||(!visible&&(!blocked||!s.inFrame)))continue;
    const [x,y]=visible&&!p.point?s.visibleAnchor:s.pin;
    if(!(x>=0&&x<=1&&y>=0&&y<=1))continue;
    const attr=' data-id="'+p.id+'" data-group="'+p.group+'"';
    const item={p,ax:Math.floor(x*W)+.5,ay:Math.floor(y*H)+.5,attr,visible};
    if(visible&&!p.point)parts.push('<path'+attr+' d="'+s.path+'" fill-rule="evenodd" transform="scale('+W/1000+' '+H/1000+')" vector-effect="non-scaling-stroke"/>');
    items.push(item);
  }
  if(pins.length)q('[data-block]').disabled=!showMarks;
  if(!showMarks){layer.replaceChildren();highlight(preview||selected);return;}
  const {lines,labels}=routeLabels(items,W,H);
  layer.innerHTML='<svg width="100%" height="100%" aria-hidden="true">'+parts.join('')+lines+'</svg>'+labels;
  highlight(preview||selected);
}
listen('input',e=>{if(e.target.id==='ea-query'&&!e.isComposing)search(e.target.value);});
listen('compositionend',e=>{if(e.target.id==='ea-query')search(e.target.value);});
listen('change', e=>{
  const x=e.target,d=x.dataset;
  if(x.id==='ea-simple')return go(x.value);
  if(x.id==='ea-side'){f=x.value;change();}
  if(x.id==='ea-type'){cat=x.value;change();}
  if(['ea-role','ea-party','ea-diff'].includes(x.id)){
    if(x.id==='ea-role'){
      chosenRank=role=x.value;
      equipment();
    }
    diff=+q('#ea-diff').value;party=+q('#ea-party').value;scores();
  }
  if('marks' in d||'block' in d){
    if('marks' in d)showMarks=x.checked;
    else blocked=x.checked;
    selected=preview=null;annotate();
  }
});
listen('click', e=>{
  const el=e.target.closest('button,[data-id]');if(!el)return;const d=el.dataset;
  if('turnBy' in d)yaw(step+Number(d.turnBy));
  if('reset' in d){reset();resetTrial();go(I.start);}
  if('groupTab' in d){
    group=d.groupTab;
    all('[data-group-tab]').forEach(b=>b.setAttribute('aria-pressed',b===el));
    change();
  }
  if('expand' in d){expanded=!expanded;results();}
  if('profile' in d){
    if(word&&!matches(by.get(d.profile))){clearQuery();q('#ea-query').value='';}
    go(d.profile);
  }
  if('side' in d){
    const next=by.get(d.side);
    if(f){f=faction(next);q('#ea-side').value=f;}
    go(d.side);
  }
  if('key' in d){
    const fromGrid=!!el.closest('.ea-cards');
    if(expanded&&fromGrid){
      expanded=false;
      if(q('#ea-tabs').getBoundingClientRect().top<0)q('#ea-tabs').scrollIntoView({block:'start'});
    }
    go(d.key);
  }
  if('markPart' in d){
    const id=+d.markPart;
    if(hiddenPins.has(id))hiddenPins.delete(id);else hiddenPins.add(id);
    selected=null;preview=id;annotate();
  }
  if('damage' in d)damage(d.damage);
  if('id' in d&&!el.closest('.ea-legend')){selected=selected===+d.id?null:+d.id;highlight(selected);}
});
for(const type of ['mouseover','focusin'])listen(type,e=>{
  const x=e.target.closest('[data-id],[data-slot]');
  if(!x||x.contains(e.relatedTarget))return;
  if(x.dataset.id){
    if(x.closest('.ea-legend'))preview=+x.dataset.id;
    highlight(+x.dataset.id);
  }else{
    tip={label:q('.co-lt',x).textContent,slot:+x.dataset.slot};
    comment();
  }
});
for(const type of ['mouseout','focusout'])listen(type,e=>{
  const x=e.target.closest('[data-id],[data-slot]');
  if(!x||x.contains(e.relatedTarget))return;
  if(x.closest('.ea-legend'))preview=null;
  highlight(selected);
});
signal.addEventListener('abort',()=>{
  routing++;requestId++;statsId++;searchSeq++;
  stopScene();layout?.disconnect();atlas=null;
  delete root.dataset.ready;delete root.dataset.current;
  root.innerHTML=fallback;
  document._td2NavboxMotion?.();
},{once:true});
// Do not speculate on another UID's data when following a deep link.
if(!location.hash){
  load(root.dataset.detail).catch(()=>{});
  if(root.dataset.metric)load(root.dataset.metric).catch(()=>{});
}
const index=await load('index');
if(!signal.aborted)init(index);
}
