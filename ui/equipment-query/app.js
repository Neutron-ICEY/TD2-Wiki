document._td2BrandSetsRuntime.mountEquipmentQuery = function (root, life) {
 root.insertAdjacentHTML('beforeend', layout);
 const $=id=>root.querySelector('#'+id), q=$('q'),list=$('list'),view=$('detail'),conditions=$('conditions');
 const {signal,on}=life;
 const arrow=imageUrl(uiIcons.DirectionArrow);
 root.style.setProperty('--sort-arrow','url("'+arrow+'")');
 const reader=document._td2BrandSetsRuntime;
 reader.topicSearch(root,life,()=>conditions);
 life.cleanup(()=>{
   conditions.remove();
   root.classList.remove('show','filtering');
 });
 const {items,B,mats,used,entries,keys,own,scopes,scopeOf,options,pack,single,every,qualities,metrics,lowFirst,sources,attrs,indexes,match,applied,tally,list:split,has,query}=IQuery;
 const {esc:e,number:num}=IRecipe,{pic,fmt,plus,icon,ammoIcon,gap,tag,detail}=IDetail;
 const narrow=matchMedia('(max-width:780px)');
 const blank={type:'weapon',q:'',...every,sort:'dps',asc:false,source:'',material:'',item:'',recipe:'',pin:''};
 let s,result,current,order=[];
 // memo 记住各分类自己的筛选，from 是清空搜索后要回到的分类与物品。
 let memo={},from=null;
 // 实际生效的条件每次现取，选中的物品或对照变了也不会用到旧的。
 const active=()=>applied(s,result.auto);
 const wide=x=>!!(x.q.trim()||x.source||x.material);
 function stateHash(){
   const p=new URLSearchParams();
   if(s.type!=='weapon'||wide(s))p.set('type',s.type);
   for(const k of ['q','source','material'])if(s[k])p.set(k,s[k]);
   for(const g of keys(scopes[s.type].groups))if(s[g]!=='*')p.set(g,s[g]);
   if(s.type==='weapon'&&s.sort!=='dps')p.set('sort',s.sort);
   if(s.asc)p.set('asc','1');
   for(const k of ['item','recipe','pin'])if(s[k])p.set(k,s[k]);
   if(s.pin&&s.stance&&s.stance!=='stand')p.set('stance',s.stance);
   return p.toString().replaceAll('%3A',':');
 }
 // 页面历史与站点其他控件共享，仅读写本工具的状态。
 const saved=()=>history.state?.td2Query;
 function sync(){
   if(signal.aborted||!root.isConnected)return;
   const mobile=root.classList.contains('show');
   const td2Query={scroll:list.scrollTop,top:view.scrollTop,mobile,fromList:mobile&&!!saved()?.fromList};
   history.replaceState({...history.state,td2Query},'','#'+stateHash());
 }
 function filters(visible){
   root.classList.toggle('filtering',visible);
   $('more').setAttribute('aria-expanded',visible);
   $('more').textContent=visible?'收起筛选':'筛选';
 }
 function show(v){
   const visible=v&&narrow.matches;
   root.classList.toggle('show',visible);
   q.hidden=visible;
   conditions.hidden=visible;
   if(visible)filters(false);
 }
 function init(){
   // Wiki 可能把图鉴和资源页深链的首个等号编码进片段。搜索词仍只由 URLSearchParams 解码一次。
   const hash=location.hash.slice(1).replace(/^(item|material)%3D/i,'$1=');
   const p=new URLSearchParams(hash),x=saved(),get=k=>p.get(k)||'';
   s={...blank,q:get('q'),asc:get('asc')==='1'};memo={};from=null;
   for(const [k,data] of entries({source:sources,material:mats,recipe:B,item:items,pin:items}))if(own(data,get(k)))s[k]=get(k);
   if(own(metrics,get('sort')))s.sort=get('sort');
   if(s.pin&&items[s.pin].t!=='weapon')s.pin='';
   s.stance=s.pin&&own(reader.weaponChartTools.stances,get('stance'))?get('stance'):'stand';
   priorReading=null;
   if(s.recipe&&B[s.recipe].id!==s.item)s.recipe='';
   s.type=s.item?scopeOf(s.item):own(scopes,get('type'))?get('type'):p.has('bonus')?'set':'weapon';
   for(const g of keys(scopes[s.type].groups))if(p.has(g))s[g]=pack(s.type,g,new Set(split(get(g))));
   if(wide(s)&&!s.item&&!p.has('type'))follow();
   q.value=s.q;
   const start=s.item;
   show(x?.mobile??!!start);
   render('init');
   // 搜索直链也可能只有词而没有 item，等自动选中后再记下返回位置。
   if(wide(s))from={type:s.type,item:s.item};
   if(x){list.scrollTop=x.scroll||0;view.scrollTop=x.top||0;sync()}
 }
 // 换到另一分类时，各自的选择原样保留。
 function turn(type){
   if(s.type===type)return;
   memo[s.type]={...Object.fromEntries(keys(every).map(g=>[g,s[g]])),item:s.item,asc:s.asc};
   s.type=type;s.item='';s.asc=false;s.recipe='';
   Object.assign(s,memo[type]||every);
 }
 // 搜索在已选的筛选里查找，筛选保持不动。换分类只有一种情况：原来的分类里根本没有这个词。
 function follow(){
   const home=from?.type||s.type,{hits,full}=query(s,memo),rest=keys(scopes).filter(t=>t!==home);
   turn(full[home]?home:rest.find(t=>hits[t])||rest.find(t=>full[t])||home);
 }
 // 改动搜索词、途径或材料。全部清空后回到搜索前的分类与物品，搜索时点选过的物品会留住。
 function seek(change){
   if(!wide(s)||!from||s.pin&&s.type==='weapon'&&current&&s.item!==s.pin)from={type:s.type,item:s.item};
   change();
   if(wide(s))return follow();
   if(from){turn(from.type);s.item=from.item||s.item}
   from=null;
 }
 // 筛选栏与游戏内相同：不选时全部亮着，选了其中几项，其余的变暗。重绘后保留滚动位置和键盘焦点。
 function drawFilters(){
   const f=active(),n=tally(s),bar=$('boxes'),a=bar.contains(document.activeElement)?document.activeElement.dataset:{},focus=a.opt?`[data-opt="${a.opt}"][data-value="${CSS.escape(a.value)}"]`:'',top=bar.scrollTop;
   const row=(g,v,name)=>{
     const on=f[g]!=='*'&&has(f[g],v),c=n[g][v]||0;
     return `<button class="opt" data-opt="${g}" data-value="${e(v)}" aria-pressed="${on}" ${c||on?'':'disabled'}>${g==='cat'?ammoIcon(v):''}<span>${e(name)}</span><small>${c}</small></button>`;
   };
   bar.innerHTML=entries(scopes[s.type].groups).map(([g,[title,all]])=>{
     // 搜索时与地图页一样，只列出有结果的选项。
     const names=new Map(all),trim=wide(s)&&Object.values(n[g]).some(Boolean),rows=list=>list.filter(v=>!trim||n[g][v]||f[g]!=='*'&&has(f[g],v)).map(v=>row(g,v,names.get(v))).join('');
     if(g==='exclude')return `<div class="group" data-group="exclude" role="group" aria-label="${title}">${rows(options(s.type,g))}</div>`;
     return `<div class="group${f[g]==='*'?'':' narrowed'}" data-group="${g}" role="group" aria-label="${title}"><h3>${title}</h3>${
       g==='bonus'?attrs.map(([name,list])=>[name,rows(list)]).filter(a=>a[1]).map(([name,html])=>`<h4>${name}</h4>`+html).join(''):rows(options(s.type,g))}</div>`;
   }).join('');
   bar.scrollTop=top;
   if(focus)bar.querySelector(focus)?.focus({preventScroll:true});
 }
 function toolbar(){
   const weapon=s.type==='weapon',f=active();
   for(const b of root.querySelectorAll('#scope [data-type]')){
     b.setAttribute('aria-pressed',b.dataset.type===s.type);
     b.querySelector('small').textContent=wide(s)?result.hits[b.dataset.type]:'';
   }
   drawFilters();menu(false);
   for(const group of [$('ranking'),$('comparison')]){
     group.hidden=!weapon;
     group.disabled=!weapon;
   }
   $('sort').textContent=metrics[s.sort];
   $('sort').setAttribute('aria-label','排序指标，'+metrics[s.sort]);
   $('sortmenu').innerHTML=entries(metrics).map(([k,n])=>`<button role="option" data-sort="${k}" aria-selected="${k===s.sort}">${n}</button>`).join('');
   $('by').textContent=result.metric==='bonus'?f.bonus:'';
   $('columnHint').textContent=s.type==='piece'?'天赋':result.metric==='bonus'?'所需件数升序':'';
   $('total').innerHTML=`<b>${result.all.length}</b> <small>${scopes[s.type].unit}</small>`;
   // 已选的条件列在操作栏，每组一枚，点一下就取消。左栏滚动后仍看得到自己在查什么。
   const chip=(k,n)=>`<button type="button" class="chip" data-drop="${k}" title="取消「${e(n)}」"><span>${e(n)}</span><i aria-hidden="true">×</i></button>`;
   conditions.innerHTML=entries(scopes[s.type].groups).filter(([g])=>s[g]!=='*'&&result.auto?.kind!==g).map(([g,[,all]])=>{
     const names=new Map(all),a=split(s[g]).map(v=>names.get(v));return chip(g,a.length>2?a[0]+'等 '+a.length+' 项':a.join('、'));
   }).join('')+(s.source?chip('source',sources[s.source].n):'')+(s.material?chip('material',mats[s.material].n):'');
   $('reset').disabled=!s.source&&!s.material&&keys(scopes[s.type].groups).every(g=>s[g]==='*');
   const direction=$('direction');
   direction.textContent=s.asc?'升序':'降序';
   direction.title=metrics[s.sort]+' '+direction.textContent+'，点击改为'+(s.asc?'降序':'升序');
   direction.setAttribute('aria-label',direction.title);
 }
 const kindName={source:'途径',material:'材料',bonus:'加成'};
 function facet({kind,key,n}){
   const o=kind==='source'?sources[key]:kind==='material'?mats[key]:{n:key},on=result.auto?.kind===kind&&result.auto.key===key;
   const art=kind==='source'?icon(key):kind==='material'?`<img alt="" src="${e(imageUrl(o.i))}">`:'';
   return `<button class="facet" title="数量为各分类的合计" data-suggest="${kind}" data-key="${e(key)}" aria-pressed="${on}"><small>${kindName[kind]}</small>${art}<span>${e(o.n)}</span><b>共 ${n}</b></button>`;
 }
 const cls={brand:'brands',gearset:'gear_sets',high:'regular',named:'named',exotic:'exotics'};
 const corners='<span class="td2-frame-corners" aria-hidden="true">'+['nw','ne','sw','se'].map(n=>'<i class="td2-corner-node td2-corner-'+n+'"></i>').join('')+'</span>';
 function card({id,o,m,scope,rank,part,blue,eq,bonus},base){
   const f=active(),metric=result.metric,bits=[];
   if(scope==='weapon')bits.push(o.c);
   else if(scope==='piece')bits.push(o.c,o.s);
   else if(part.length)bits.push(part[0].slot,part[0].n+(part.length>1?' 等 '+part.length+' 个':''));
   else bits.push(...m.bonuses.filter(b=>!metric||b!==bonus[0]).map(b=>b[1]));
   if(f.source)bits.push([...(eq.length?['成品']:[]),...new Set(blue.map(u=>B[u].op==='craft'?'图纸':IRecipe.op[B[u].op]))].join(' / '));
   if(f.material&&blue.length){
     // 只在同一制作方式内合并各部位的数量。制作与重新配置分别标出。
     const craftOnly=blue.every(u=>B[u].op==='craft');
     const totals=entries(IRecipe.op).flatMap(([op,name])=>{
       const amounts=blue.filter(u=>B[u].op===op).map(u=>B[u].m.find(([k])=>k===f.material)[1]);
       if(!amounts.length)return [];
       const amount=[...new Set([Math.min(...amounts),Math.max(...amounts)])].map(num).join('–');
       return [(op==='craft'?(craftOnly?'每件':'制作'):name)+' '+amount];
     });
     bits.length=scope==='set'||totals.length>1?0:1;
     bits.push(totals.join(' · ')+(totals.length===1?' 个':''));
   }
   const fixed=id===s.pin,on=!fixed&&id===s.item,tagName=fixed?'div':'button';
   const note=fixed?(!inList(id)?'筛选外':o.c):bits.filter(Boolean).join(' · ');
   const side=metric?`<span class="value">${metric==='bonus'?plus(bonus[0]):fmt(m,metric)}${base?gap(m,base.m,metric):''}</span>`:scope==='piece'&&m.talent?`<span class="trait">${e(m.talent)}</span>`:'';
   return `<div class="td2-navbox-panel" data-section="${cls[o.k]}"><${tagName} class="td2-navbox-card row q-${o.k}${on?' td2-navbox-current':''}${fixed?' pinned':''}" data-id="${id}" ${fixed?'':'aria-pressed="'+on+'"'} title="${e(o.z+' · '+qualities[o.k]+' · '+note)}">
     ${metric?`<small class="rank">${metric==='bonus'?bonus[0][0]+' 件':rank??''}</small>`:''}<img alt="" src="${pic(o)}" loading="lazy"><span class="rowtitle"><strong class="td2-navbox-name">${e(o.z)}</strong><small>${fixed?tag('基准'):scope==='weapon'?ammoIcon(o.c):''}${fixed?'<span class="base-note">'+e(note)+'</span>':e(note)}</small></span>${side}<i class="grip" aria-hidden="true"></i>${corners}</${tagName}></div>`;
 }
 const inList=id=>result.all.find(r=>r.id===id);
 // 交换两把跨筛选的武器时允许查看原基准，但它不参与筛选数量或排名。
 function comparisonRow(id){
   if(!id||!s.pin||s.type!=='weapon'||items[id]?.t!=='weapon')return null;
   return inList(id)||{...match(indexes[id],every),eq:[],blue:[],outside:true};
 }
 function drawList(){
   const {all}=result,here=scopes[s.type],base=comparisonRow(s.pin),more=result.full[s.type];
   order=all.map(r=>r.id);
   const none=()=>s.material&&!used.has(s.material)?'<span>装备和武器的配方都用不到这种材料</span>':
     more?`<span>当前筛选没有符合的${here.n}</span><button type="button" data-loosen>取消筛选，显示 ${more} ${here.unit}</button>`:`<span>没有找到符合的${here.n}</span>`;
   const reference=$('reference');
   reference.hidden=!base;
   reference.innerHTML=base?card(base,null):'';
   const facets=result.facets.length?`<div class="facets">${result.facets.map(facet).join('')}</div>`:'';
   list.innerHTML=facets+all.filter(r=>r.id!==s.pin).map(r=>card(r,base)).join('')+(all.length?'':`<div class="empty">${none()}</div>`);
   list.classList.toggle('ranked',!!result.metric);list.classList.toggle('counted',result.metric==='bonus');
 }
 // 选中项始终留在排序位置，切换时只更新两行的状态。
 const selected=()=>list.querySelector('button.row[aria-pressed=true]');
 function selectRow(id){
   const prev=selected(),next=list.querySelector(`button.row[data-id="${CSS.escape(id)}"]`);
   if(prev===next)return;
   if(prev){prev.setAttribute('aria-pressed','false');prev.classList.remove('td2-navbox-current')}
   if(next){next.setAttribute('aria-pressed','true');next.classList.add('td2-navbox-current')}
 }
 function reveal(){
   const el=selected();if(!el||!list.clientHeight)return;
   const a=el.getBoundingClientRect(),l=list.getBoundingClientRect(),top=l.top;
   if(a.top<top||a.bottom>l.bottom)list.scrollTop+=a.top-top-Math.max(0,(l.bottom-top-a.height)/2);
 }
 // 右栏跟随章节切换。下一件太短或没有该节时，保留原意，直到读者滚动到别处。
 let reading,priorReading;
 function bookmark(){
   // 双卡布局固定，换枪或交换时保留图中正在看的位置。
   if(view.querySelector('.paired-plots'))return view.scrollTop;
   if(narrow.matches)return;
   if(reading&&view.scrollTop===reading.top)return reading;
   if(view.scrollTop<=2)return;
   const origin=view.getBoundingClientRect().top,y=el=>el.getBoundingClientRect().top-origin;
   const sections=[...view.querySelectorAll('[data-block]')],end=view.scrollHeight-view.clientHeight-view.scrollTop<2;
   const area=sections.filter(el=>y(el)<=view.clientHeight*.28).at(-1)||(end?sections[0]:null);
   if(!area)return;
   const sub=y(area)<-28&&[...area.querySelectorAll('h4')].filter(el=>y(el)<=24).at(-1);
   return {block:area.dataset.block,sub:sub?.textContent,offset:Math.max(0,Math.min(y(sub||area),view.clientHeight*.4))};
 }
 function restoreReading(mark){
   reading=null;
   if(!mark){view.scrollTop=0;return}
   const section=view.querySelector(`[data-block="${mark.block}"]`);
   const sub=section&&mark.sub&&[...section.querySelectorAll('h4')].find(el=>el.textContent===mark.sub);
   const dest=sub||section||view.querySelector('[data-block="获取"]');
   view.scrollTop=dest?view.scrollTop+dest.getBoundingClientRect().top-view.getBoundingClientRect().top-mark.offset:0;
   reading={...mark,top:view.scrollTop};
 }
 function drawView(position){
   const f=active(),hold=$('hold'),swap=$('swap'),base=s.type==='weapon'&&items[s.pin];$('tip').hidden=true;
   hold.disabled=!base&&!current;
   hold.textContent=base?'取消对照':'固定对照';
   hold.title=base?'取消与「'+base.z+'」的对照':current?'将「'+current.o.z+'」固定为对照':'请先选择武器';
   swap.hidden=!base;swap.disabled=!base||!current||s.item===s.pin;
   swap.title=swap.disabled?'选择另一把武器后可交换':'改用「'+current.o.z+'」作基准，查看「'+base.z+'」';
   $('sorting').classList.toggle('comparing',!!base);
   if(base)$('reference').querySelector('.base-note').textContent=!inList(s.pin)?'筛选外':s.item===s.pin?'再选一把武器':base.c;
   if(!current){view.innerHTML='';reading=null;show(false);return}
   const i=order.indexOf(current.id);
   $('mobile').querySelector('span').textContent=i<0?'筛选外':(i+1)+' / '+order.length;
   for(const b of $('mobile').querySelectorAll('button[data-step]'))b.disabled=!neighbor(Number(b.dataset.step));
   $('mobile-compare').hidden=s.type!=='weapon';
   $('mobile-hold').textContent=hold.textContent;
   $('mobile-swap').hidden=swap.hidden;
   $('mobile-swap').disabled=swap.disabled;
   view.innerHTML=detail(current,f);
   const plots=view.querySelector('.paired-plots');
   if(plots)s.stance=ICompare.mount(plots,indexes[s.pin],current,s.stance,key=>{s.stance=key;sync()});
   if(f.material)for(const a of view.querySelectorAll(`.td2-material-row[data-m="${CSS.escape(f.material)}"]`)){
     const plan=a.closest('[data-plan]');
     if(!plan||current.blue.includes(plan.dataset.plan))a.classList.add('hit');
   }
   if(typeof position==='number'){reading=null;view.scrollTop=position}
   else restoreReading(position);
 }
 function render(cause='filter'){
   result=query(s,memo);
   const previous=s.item;
   const keep=inList(s.item)||(cause!=='filter'&&result.all.length&&comparisonRow(s.item));
   // 已固定的武器不再自动成为候选。只有基准命中时仍可查看其单件资料。
   current=keep||(result.best?.id===s.pin&&result.all.find(r=>r.id!==s.pin))||result.best||null;
   s.item=current?.id||'';
   if(cause==='filter'||s.item!==previous)s.recipe='';
   toolbar();drawList();list.scrollTop=0;
   if(previous&&cause!=='sort'&&!result.facets.length)reveal();
   drawView(cause==='sort'&&s.item===previous?view.scrollTop:undefined);sync();
 }
 function open(id,mobile=true){
   const next=inList(id);if(!next||id===s.pin)return;
   // 再点搜索自动选中的物品也算明确选择，清空搜索后应保留它。
   if(from)from={type:s.type,item:id};
   if(id===s.item&&!narrow.matches)return;
   if(narrow.matches&&mobile&&!root.classList.contains('show')){
     sync();history.pushState({...history.state,td2Query:{...saved(),mobile:true,fromList:true}},'',location.href);
   }
   if(id!==s.item)s.recipe='';
   s.item=id;current=next;
   selectRow(id);
   if(mobile)show(true);
   drawView(bookmark());sync();
 }
 // 点搜索给出的途径、材料或加成，改为按它筛选。
 function suggest(kind,key){
   if(kind==='bonus'){s.q='';from=null;turn('set');s.bonus=key}
   else seek(()=>{s.q='';s[kind]=key});
   q.value='';show(false);render();
 }
 // 固定只改变基准行。交换一次更新两张卡、差值、对应词条与地址，不动筛选。
 function compare(action){
   const y=list.scrollTop;
   let position=bookmark();
   if(action==='swap'){
     if(!s.pin||!current||s.item===s.pin)return;
     [s.pin,s.item]=[s.item,s.pin];s.recipe='';
     current=comparisonRow(s.item);
   }else if(s.pin){
     s.pin='';s.stance='stand';
     position=priorReading;priorReading=null;
     if(!inList(s.item)){current=result.best||null;s.item=current?.id||'';s.recipe=''}
   }else{
     if(!current)return;
     priorReading=position;position=null;
     s.pin=s.item;s.stance='stand';
   }
   if(from&&current)from={type:s.type,item:s.item};
   drawList();list.scrollTop=y;
   if(action==='swap'||!s.pin)reveal();
   drawView(position);sync();
   if(s.pin&&s.pin===s.item)list.focus({preventScroll:true});
 }
 function setSort(v){if(s.sort===v)return;s.sort=v;s.asc=lowFirst.includes(v);render('sort')}
 // 取消当前分类的全部选择，恢复成全部显示。搜索词、排序与对照保留。
 function reset(){
   Object.assign(s,every,{source:'',material:''});
   if(!wide(s))from=null;
   show(false);render();
 }
 // 方向键沿实际排序前进，跨过基准枪。只有进入视口之外才滚动。
 function neighbor(dir){
   let i=order.indexOf(s.item);
   if(i===-1&&dir<0)i=order.length;
   do{i+=dir}while(order[i]&&order[i]===s.pin);
   return order[i];
 }
 function step(dir){
   const id=neighbor(dir);
   if(!id)return;
   open(id);reveal();sync();
 }
 // 返回列表复用进入详情前的历史位置，保留详情内刚交换或取消的基准。
 let returning=false;
 function showList(){
   show(false);list.scrollTop=saved()?.scroll||0;
   reveal();sync();
 }
 function escapeList(){
   if(!saved()?.fromList)return showList();
   if(returning)return;
   returning=true;history.back();
 }
 function menu(on){
   $('sortmenu').hidden=!on;$('sort').setAttribute('aria-expanded',on);
   if(on)$('sortmenu').querySelector('[aria-selected=true]')?.focus();
 }
 $('direction').onclick=()=>{s.asc=!s.asc;render('sort')};
 $('reset').onclick=reset;
 $('hold').onclick=()=>compare('toggle');
 $('swap').onclick=()=>compare('swap');
 $('back').onclick=escapeList;
 $('sort').onclick=()=>menu($('sortmenu').hidden);
 $('mobile-hold').onclick=()=>{
   const pinning=!s.pin;
   compare('toggle');
   if(pinning)escapeList();
 };
 $('mobile-swap').onclick=$('swap').onclick;
 $('more').onclick=()=>filters(!root.classList.contains('filtering'));
 $('more').disabled=!narrow.matches;
 for(const type of ['pointerdown','focusin'])on(document,type,ev=>{if(!ev.target.closest('#sortwrap'))menu(false)});
 $('boxes').onclick=ev=>{
   const b=ev.target.closest('[data-opt]');if(!b)return;
   const {opt:g,value:v}=b.dataset,old=active()[g],now=new Set(old==='*'?[]:split(old)),had=now.has(v);
   if(single.includes(g))now.clear();
   now[had?'delete':'add'](v);
   choose(g,pack(s.type,g,now));
 };
 function choose(g,v){
   // 搜索词本身正作为加成条件时，改选项即接管它。
   if(result.auto?.kind===g){s.q=q.value='';from=null}
   if(g==='exclude'&&v==='common'&&s.mode!=='*'){
     const keep=new Set(split(s.mode));keep.delete('common');
     s.mode=pack(s.type,'mode',keep);
   }
   s[g]=v;render();
 }
 q.oninput=()=>{
   // 搜索词变了就看新的最佳结果，不停在上一次的物品上。
   seek(()=>{s.q=q.value;s.item=''});if(wide(s))s.item='';
   show(false);render();
 };
 function keydown(ev){
   if(ev.isComposing||ev.altKey||ev.metaKey||ev.ctrlKey)return;
   if(ev.key==='Escape'){
     if(!$('sortmenu').hidden){menu(false);$('sort').focus()}
     else if(root.classList.contains('show'))escapeList();
     else if(root.classList.contains('filtering'))filters(false);
     else if(ev.target===q&&q.value){q.value='';q.oninput()}
     return;
   }
   if(ev.target===q&&ev.key==='Enter'){
     ev.preventDefault();if(current){open(current.id);q.blur()}
     return;
   }
   if(ev.target===$('sort')&&['ArrowDown','ArrowUp'].includes(ev.key)){
     ev.preventDefault();menu(true);return;
   }
   if(ev.target.closest('#sortmenu')&&['ArrowDown','ArrowUp'].includes(ev.key)){
     ev.preventDefault();ev.target[ev.key==='ArrowDown'?'nextElementSibling':'previousElementSibling']?.focus();return;
   }
   // 上下方向键只在列表里换一项，其余位置照常滚动页面。
   if(ev.target.closest('#list')&&['ArrowDown','ArrowUp'].includes(ev.key)&&!narrow.matches){
     ev.preventDefault();step(ev.key==='ArrowDown'?1:-1);
     selected()?.focus({preventScroll:true});
   }
 }
 on(root,'keydown',keydown);
 on(q,'keydown',keydown);
 function click(ev){
   if(ev.target.closest('a')&&!ev.ctrlKey&&!ev.metaKey&&!ev.shiftKey)sync();
   const b=ev.target.closest('button');if(!b)return;
   const d=b.dataset;
   if(d.type){turn(d.type);if(from)from={type:s.type,item:''};show(false);render()}
   else if(d.id)open(d.id);
   else if(d.sort){menu(false);setSort(d.sort);$('sort').focus()}
   else if(d.step)step(Number(d.step));
   else if(d.suggest)suggest(d.suggest,d.key);
   else if(d.drop){if(d.drop in every)s[d.drop]='*';else seek(()=>{s[d.drop]=''});render()}
   else if('loosen' in d){Object.assign(s,every);render()}
 }
 on(root,'click',click);
 on(conditions,'click',click);
 // 注释与天赋页相同：悬停或键盘聚焦时显示，滚动时收起。
 const tip=$('tip'),hide=()=>{tip.hidden=true};
 function explain(ev){
   const t=ev.target.closest('[data-tip]');tip.hidden=!t;if(!t)return;
   tip.textContent=t.dataset.tip;
   const r=t.getBoundingClientRect(),b=tip.getBoundingClientRect();
   tip.style.left=Math.max(8,Math.min(innerWidth-b.width-8,r.left))+'px';
   tip.style.top=(r.top-b.height-8<8?r.bottom+8:r.top-b.height-8)+'px';
 }
 for(const type of ['mouseover','focusin'])on(view,type,explain);
 for(const type of ['mouseleave','focusout'])on(view,type,hide);
 on(window,'scroll',hide,{passive:true,capture:true});
 // 占位滚动条按实际宽度扣除，悬浮滚动条宽度为零。
 function gutter(){
   root.style.setProperty('--gut',list.offsetWidth-list.clientWidth+'px');
 }
 on(window,'resize',gutter);gutter();
 on(narrow,'change',()=>{
   $('more').disabled=!narrow.matches;
   filters(false);show(false);sync();reveal();
 });
 on(window,'popstate',()=>{
   const back=returning;
   returning=false;
   if(back&&saved())showList();else init();
 });
 init();
};
