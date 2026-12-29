/* 右侧详情只陈述选中的物品。链接一律打开图鉴、天赋、资源或地图页面，不改动左侧的查询。 */
const IDetail = (() => {
 const {D,B,mats,sources,metrics,lowFirst,qualities,slots,keys,indexes,via,has,sourceMode}=IQuery;
 const {esc:e,number:num,used,cost,op,credits}=IRecipe;
 const ui=n=>e(imageUrl(uiIcons[n]));
 const ammo={'突击步枪':'AR','冲锋枪':'SMG','轻机枪':'LMG','步枪':'Rifle','射手步枪':'Marksman','霰弹枪':'Shotgun','手枪':'Pistol'};
 const ammoIcon=c=>ammo[c]?`<img alt="" class="ammo" src="${ui(ammo[c]+'Ammo')}">`:'';
 const units={range:' m',reload:' 秒'}, short=(o,m)=>m.stats?o.c:[m.parts?qualities[o.k]:o.c,o.s].filter(Boolean).join(' · ');
 const pic=o=>e(imageUrl(o.i));
 const fmt=(m,k)=>m.stats[k]==null?(m.noReload&&k==='reload'?'无需装弹':'—'):num(m.stats[k])+(units[k]||'');
 const plus=([,,v,u])=>'+'+num(v)+u;
 const own=n=>e(imageUrl(icons[n])),marks={loot:ui('Drop'),common:ui('Drop'),pvp:ui('DarkZone'),darkzone:ui('DarkZone'),conflict:ui('ProgressConflictProjects'),
   mission:ui('MissionMain'),boss:own('boss'),bounty:ui('Bounty'),classified:ui('ProgressBlackSite'),manhunt:ui('Manhunt'),centralpark:ui('ProgressCentralPark'),
   summit:own('summit'),paradise:own('incursion'),brokenrain:own('incursion'),darkhours:own('raid'),ironhorse:own('raid'),spec:ui('Specializations'),
   season:ui('Battlepass'),event:ui('EventsTimeline'),vendor:own('vendor'),inaya:ui('Craft'),control:own('control'),retaliation:own('retaliation'),projects:own('projects'),descent:ui('ProgressDescentLogoBig'),veteran:own('gift'),preorder:own('gift')};
 const slotIcon={'面具':'Mask','背包':'Backpack','胸甲':'Chest','手套':'Gloves','枪套':'Holster','护膝':'Kneepads'};
 // 标签用正式站的胶囊样式，与资源页的“上限”相同。
 const tag=(text,note='')=>`<span class="td2-resource-tag"${note?` data-tip="${e(note)}" tabindex="0"`:''}>${e(text)}</span>`;
 const icon=k=>marks[k]||k[0]==='@'?`<img alt="" class="mark" src="${marks[k]||own('cache')}">`:'';
 const link=(url,n,note)=>url?`<a href="${e(url)}" title="${note}">${e(n)}</a>`:e(n);
 const talentPage=D.links.pages['游戏资料/天赋'];
 const talent=m=>{
   const text=(m.icon?`<img alt="" src="${e(imageUrl(m.icon))}">`:'')+`<span>${e(m.talent)}</span>`;
   return m.tid?`<a class="talent" href="${talentPage}#t=${m.tid}" title="在天赋页查看">${text}</a>`:`<span class="talent">${text}</span>`;
 };
 // 指标名与武器页相同，连发、双向扳机与满蓄力武器写明周期。
 const cycle={burst:'连发 ',binary:'双发 ',charged:'满蓄力 '};
 const status=(m,k)=>k==='mag'&&m.noReload?'标称弹匣':(k==='dps'&&cycle[m.mode]||'')+metrics[k];
 const bars=['acc','stab'],tiles=keys(metrics).filter(k=>!bars.includes(k));
 // 对照时白色为两把共有的长度，多出的一段标绿，缺少的一段标红。
 const track=(m,k,base)=>{
   const at=x=>Math.max(0,Math.min(100,x.stats[k]||0)),a=at(m),b=base?at(base):a;
   return `<i class="track"><i style="width:${Math.min(a,b)}%"></i>${a!==b?`<i class="${a>b?'gain':'loss'}" style="left:${Math.min(a,b)}%;width:${Math.abs(a-b)}%"></i>`:''}</i>`;
 };
 // 差值按好坏着色。装弹时间越短越好。
 const gap=(m,base,k)=>{
   const a=m.stats[k],b=base.stats[k];if(a==null||b==null||a===b)return '';
   const d=Number((a-b).toFixed(2));
   return `<em class="${d*(lowFirst.includes(k)?-1:1)>0?'up':'down'}">${d>0?'+':'−'}${num(Math.abs(d))}</em>`;
 };
 // 具名武器的原型关系保留在搜索和图鉴中，标题卡只展示枪种。
 const identity=({o,m},side)=>`<div class="identity"><h2 class="td2-brand-name-zh"><a ${side==='pin'?'':'id="article" '}href="${e(o.url)}" title="打开图鉴页">${e(o.z)}</a></h2>
   ${!side&&o.e!==o.z?`<p class="en">${e(o.e)}</p>`:''}<p class="category">${ammoIcon(o.c)}<span>${e(short(o,m))}</span></p>${m.talent&&!m.parts?`<p>${talent(m)}</p>`:''}</div>`;
 const art=({o})=>`<a class="art" href="${e(o.url)}" tabindex="-1" aria-hidden="true"><img src="${pic(o)}" alt=""></a>`;
 // side 为 now 时在每项数值下写出与 base 的差值，为 pin 时留出同样的位置，左右逐行对齐。
 function stats({m},s,side,base){
   const on=k=>s.sort===k?' on':'',diff=k=>side==='now'?gap(m,base,k):'';
   return `<div class="stats">${tiles.map(k=>`<div class="stat${on(k)}" data-metric="${k}"><span>${status(m,k)}</span><b>${fmt(m,k)}</b>${side?`<div class="gap">${diff(k)}</div>`:''}</div>`).join('')}</div>
     <div class="meters">${bars.map(k=>`<div class="meter${on(k)}" data-metric="${k}"><span>${metrics[k]}</span>${track(m,k,side==='now'?base:null)}<b>${fmt(m,k)}</b>${side?`<div class="gap">${diff(k)}</div>`:''}</div>`).join('')}</div>`;
 }
 // 并排对照。先固定的那把在左边不动，后选的在右边，随列表更换，差值写在它下面。
 function versus(row,s){
   const base=indexes[s.pin];
   const side=(r,k)=>`<section class="side q-${r.o.k}" data-side="${k}" aria-label="${k==='now'?'当前':'基准'}：${e(r.o.z)}"><div class="who">${tag(k==='pin'?'基准':r.outside?'当前 · 筛选外':'当前')}${identity(r,k)}</div>${stats(r,s,k,base.m)}</section>`;
   return `<div class="versus" data-current="${row.id}">${side(base,'pin')}${side(row,'now')}</div><div class="paired-plots"></div>`;
 }
 function hero(row,pinned){
   const {id,o,m}=row;
   return `<div class="hero td2-brand-infobox-frame q-${o.k}${m.parts?' set':''}" data-current="${id}">${pinned?'':art(row)}${identity(row)}</div>`;
 }
 function gear({m},s){
   if(!m.parts)return '';
   const tile=(n,text,cls)=>`<div class="stat ${cls}"><span>${n} 件</span>${text}</div>`;
   return `<div class="stats bonuses">${m.bonuses.map(b=>tile(b[0],`<div>${e(b[1])}<b>${e(plus(b))}</b></div>`,s.bonus!=='*'&&has(s.bonus,b[1])?'on':'')).join('')}${m.talent?tile(4,`<div>${talent(m)}</div>`,''):''}</div>`;
 }
 // 几率与上方数值一样分格，名称在上，数字在下。只有一项时放在途径右边，占第三列，不另起一行。
 const share=([n,v])=>`<div><span>${e(n)}</span><b>${e(v)}</b></div>`;
 const rates=list=>list.length===1?`<div class="rate">${share(list[0])}</div>`:`<div class="rates" style="--n:${Math.max(3,list.length)}">${list.map(share).join('')}</div>`;
 // 几件共用的合计几率不是这一件的几率，写成普通字号，说明与数字放在同一行。
 const total=(list,[n,note])=>`<div class="rates total" style="--n:${list.length}"><div><b>${n}</b><span>${note}</span></div>${list.map(share).join('')}</div>`;
 function band(k,i){
   const a=D.rates[k];if(i==null||!a.rows[i])return '';
   const [n,,vs]=a.rows[i],list=a.cols.map((col,j)=>[col,vs[j]]).filter(x=>x[1]!=null).map(([c,v])=>[c,typeof v==='number'?v+'%':v]);
   return k==='retaliation'?total(list,['势力图纸合计','单张几率未知']):n.includes('或')?total(list,['两件合计','单件几率未知']):rates(list);
 }
 // 途径名单独标出，正文开头不再重复。
 const after=(k,t)=>{const n=sources[k]?.n,x=n&&t.startsWith(n)?t.slice(n.length).match(/^( - | DLC：|，|：|(?=出售|完成|$))(.*)/):null;return x?x[2]:t};
 const words=t=>e(t.replace('等级3以上','等级 3 以上').replace(/ \[([^\]]+)\]/g,'（$1）'));
 // 名称与说明分两列对齐，部位型号使用。
 const pair=(name,text)=>`<div><dt>${name}</dt><dd>${text}</dd></div>`;
 const table=(rows,cls='')=>rows.length?`<dl class="lines ${cls}">${rows.join('')}</dl>`:'';
 // 每行左侧是途径，右侧是本件的条件。单项几率仍占末列，多难度共用下方分格。
 const cell=({key,name=sources[key].n,url=D.links.maps[key],title='在地图上查看',mark='',text='',body='',hit})=>{
   const one=body.startsWith('<div class="rate"'),cls=[one?'one':'',hit?'hit':''].filter(Boolean).join(' ');
   const label=`<div class="what">${icon(key)}<b>${link(url,name,title)}</b></div>`;
   const why=`<div class="reason">${text}${mark}</div>`;
   return `<li class="${cls}" data-source="${e(key)}">${one?`<div class="single">${label}${text||mark?why:''}</div>`:label+why}${body}</li>`;
 };
 const grid=list=>`<ul class="sources">${list.join('')}</ul>`;
 const need=t=>t.match(/\[持有(.+?)\]/)?.[1],rate=t=>t.match(/ \[([\d.]+%)\]$/)?.[1];
 const requires=t=>`<strong class="requires">需持有${e(t)}</strong>`;
 // 以箱为单位列出领取、兑换和制箱条件。搜到其中一条时将它放在最前面。
 function cache(key,s,condition,hit){
   const {ways}=sources[key],many=ways.some(w=>w.act!==ways[0].act);
   const match=w=>hit&&w.act===s.source&&!w.craft;
   const rows=[...ways].sort((a,b)=>Number(match(b))-Number(match(a))).map(w=>{
     const name=w.craft?'制作此箱':sources[w.act].n;
     const lead=many?`<span class="via">${link(w.craft?'':D.links.maps[w.act],name,'在地图上查看')}</span>`:'';
     const text=many&&!w.craft?after(w.act,w.text):w.text;
     return `<div class="way${match(w)?' matched':''}">${lead}<span>${words(text)}</span></div>`;
   });
   if(!many)return cell({key,hit,text:rows.join('')});
   const head=condition?requires(condition):e(sources[key].desc.split('。')[0]);
   return cell({key,hit,text:head,body:`<div class="paths">${rows.join('')}</div>`});
 }
 const order=['@exotic','loot','vendor','darkzone','conflict','@named','@field','@dzp','@conf','@spec','event'];
 const gather=list=>{const map=new Map();for(const [k,t] of list)map.set(k,[...map.get(k)||[],t]);return [...map]};
 function drops(row,s){
   const {id,o}=row,p=D.links.points[id];
   if(!o.eq.length)return `<p class="unknown">没有成品途径，${o.r.some(u=>B[u].op==='craft')?'用图纸制作。':'见下方。'}</p>`;
   const hit=k=>!!s.source&&row.eq.some(([v])=>v===k)&&via(k,s.source);
   const first=k=>(hit(k)?-40:0)+(s.mode!=='*'&&has(s.mode,sourceMode[k])?-20:0)+order.indexOf(k);
   return grid(gather(o.eq).sort((a,b)=>first(a[0])-first(b[0])).map(([k,list])=>{
     if(sources[k].ways)return cache(k,s,need(list[0]),hit(k));
     if(k==='loot')return cell({key:k,text:e(sources[k].hint),hit:hit(k)});
     if(k==='vendor')return cell({key:k,text:'每周轮换出售',hit:hit(k)});
     if(k==='conflict')return cell({key:k,text:words(list[0].replace(' [原型]','')),mark:list[0].includes('[原型]')?tag('原型'):'',hit:hit(k)});
     const odd=list.every(rate),clean=t=>after(k,rate(t)?t.replace(/ \[[^\]]+\]$/,''):t);
     // 地点链到地图，途径名链到赛季页或地图上的同类地点。
     const place=t=>{if(p?.key!==k)return words(t);const a=link(p.url,p.name,'在地图上查看');return t.includes(p.name)?words(t).replace(e(p.name),a):a+'：'+words(t)};
     const i=o.rate?.[k],pair=D.rates[k]?.rows[i]?.[0],body=i!=null?band(k,i):odd?rates(list.map(t=>[clean(t),rate(t)])):'';
     return cell({key:k,hit:hit(k),mark:k==='centralpark'?tag('需要 DLC'):'',
       ...k==='manhunt'?{url:D.links.hunt[id],title:'查看赛季的猎捕行动'}:{url:p?.key===k?'':D.links.maps[k]},
       text:[...(odd?[]:list.map(t=>place(clean(t).replace('两件共用',(pair||'').replace('或','与')+'共用')))),k==='paradise'||k==='brokenrain'?'通关钥匙奖励每周一次':''].filter(Boolean).join('<br>'),body});
   }));
 }
 const origins=(b,s)=>b.sources.length?grid(gather(b.sources).sort(([a],[b])=>Number(via(b,s.source))-Number(via(a,s.source))).map(([k,list])=>{
   const n=list[0],hit=!!s.source&&via(k,s.source);
   if(sources[k]?.ways)return cache(k,s,'',hit);
   if(k==='retaliation')return cell({key:k,hit,body:band(k,D.rates[k].rows.findIndex(a=>n.includes(a[0]))),text:`${e(n.split(' [')[0])} · ${e(n.match(/报复行动：([^\]]+)/)?.[1])}`});
   const instruction=t=>{
     if(k==='inaya'&&need(t))return '向依娜亚购买，'+requires(need(t));
     if(k==='inaya'&&t==='依娜亚出售')return '向依娜亚购买';
     return words(after(k,t));
   };
   return cell({key:k,name:k?sources[k].n:'条件',hit,text:list.map(instruction).join('<br>')});
 })):'<p class="unknown">尚未确认，已解锁后可制作。</p>';
 const narrowed=s=>s.material||s.source;
 const lit=(u,row,s)=>u===s.recipe||(narrowed(s)||row.part.length)&&row.blue.includes(u);
 // 正在查材料或型号时，用量写在图纸来源前面。
 const ordered=(first,from,bill)=>first?bill+from:from+bill;
 const plan=(u,row,s)=>`<div class="plan${u===s.recipe?' hit':''}" data-plan="${u}">${used(u)}${ordered(s.material,`<h4>图纸来源</h4>${origins(B[u],s)}`,`<h4>制作材料</h4>${cost(u)}`)}</div>`;
 const bySlot=(a,b)=>slots.indexOf(a)-slots.indexOf(b);
 // 一个型号怎么制作：有自己的图纸，也可能由随机品牌图纸产出，两种都有时都写。
 function make(row){
   const random=new Map((I_META.random[row.id]||[]).map(t=>[t.target,t.name]));
   return x=>(row.o.r.some(u=>I_META.targets[u].uid===x.uid)?tag('可指定制作'):'')+(random.has(x.uid)?tag('随机产出','「'+random.get(x.uid)+'」图纸随机产出'):'');
 }
 const place=slot=>`<img class="mark" alt="" src="${ui('Gear'+slotIcon[slot])}">${e(slot)}`;
 // 按型号搜索时，先答出它是什么部位、能不能制作。
 const found=row=>row.part.length?`<div class="found">${row.part.map(x=>`<div><b>${place(x.slot)}</b><span>${e(x.n)}</span>${make(row)(x)||'<small>没有图纸</small>'}</div>`).join('')}</div>`:'';
 function models(row){
   const how=make(row);
   return table(slots.filter(slot=>row.models.some(x=>x.slot===slot)).map(slot=>pair(place(slot),row.models.filter(x=>x.slot===slot).map(x=>`<span class="model${row.part.includes(x)?' hit':''}">${e(x.n)}${how(x)}</span>`).join(''))),'models');
 }
 // 同一套装各部位的图纸来源相同，费用与用量按部位并成一张表。
 function matrix(row,s){
   const plans=[...row.o.r].sort((a,b)=>bySlot(B[a].slot,B[b].slot)),need=[...new Set(plans.flatMap(u=>B[u].m.map(([k])=>k)))];
   const amount=(u,k)=>B[u].m.find(x=>x[0]===k)?.[1];
   need.sort((x,y)=>plans.filter(u=>amount(u,y)).length-plans.filter(u=>amount(u,x)).length);
   // 搜索的型号用哪一列，整列标出。
   const column=u=>u===s.recipe||row.part.length&&row.blue.includes(u)?' class="column"':'';
   const line=(cls,attr,head,cell)=>`<tr class="${cls}" ${attr}><th scope="row">${head}</th>${plans.map(u=>`<td${column(u)}>${cell(u)?num(cell(u)):'<i>–</i>'}</td>`).join('')}</tr>`;
   return `<div class="plan">${ordered(s.material||row.part.length,`<h4>图纸来源</h4>${origins(B[plans[0]],s)}`,`<h4>各部位用量</h4>
    <div class="tablewrap"><table class="matrix"><thead><tr><th scope="col">材料</th>${plans.map(u=>`<th scope="col" class="${lit(u,row,s)?'hit':''}" data-plan="${u}" title="${e(I_META.targets[u].model||'')}">${e(B[u].slot)}</th>`).join('')}</tr></thead>
    <tbody>${line('','data-price',`<span><img alt="" src="${e(credits)}">E 点数</span>`,u=>B[u].price)}${need.map(k=>line(`td2-material-${mats[k].q} ${s.material===k?'hit':''}`,`data-m="${k}"`,`<a href="${e(pages.resource)}#material-${k.toLowerCase()}" title="查看资源图鉴"><img alt="" src="${e(imageUrl(mats[k].i))}">${e(mats[k].n)}</a>`,u=>amount(u,k))).join('')}</tbody></table></div>`)}</div>`;
 }
 // 制作方式直接作为分节标题，与获取、部位型号同级，不再套一层。
 const recipes=(row,s)=>row.m.parts?row.o.r.length?[[op[B[row.o.r[0]].op],matrix(row,s)]]:[]:
   keys(op).map(k=>[op[k],row.o.r.filter(u=>B[u].op===k).map(u=>plan(u,row,s)).join('')]).filter(x=>x[1]);
 // 对照模式下只展示可横向比较的内容。
 function detail(row,s){
   const {m}=row,paired=m.stats&&s.pin&&s.pin!==row.id;
   const head=paired?versus(row,s):hero(row,row.id===s.pin)+(m.stats?stats(row,s):gear(row,s));
   if(m.stats&&s.pin)return head;
   const made=recipes(row,s),got=['获取',drops(row,s)];
   const recipeOnly=s.mode!=='*'&&s.mode?.split(',').every(k=>k==='craft'||k==='reconfigure');
   const ahead=made.length&&(s.material||s.recipe||row.part.length||s.source&&!row.eq.length||recipeOnly)&&(s.recipe||row.blue.length);
   if(ahead){
     const matches=([title])=>row.blue.some(u=>op[B[u].op]===title);
     made.sort((a,b)=>Number(matches(b))-Number(matches(a)));
   }
   const sections=[...(ahead?[...made,got]:[got,...made]),...(m.parts?[['部位型号',models(row)]]:[])];
   return head+found(row)+
     `<div class="blocks">${sections.map(([title,body])=>`<section data-block="${title}"><h3>${title}</h3>${body}</section>`).join('')}</div>`;
 }
 return {pic,fmt,plus,icon,ammoIcon,gap,tag,detail};
})();
