/* 查询规则。武器、套装与单件装备各有自己的筛选组。一组什么都不选就是不限，选了哪几项就只看哪几项。套装加成只选一项。 */
const IQuery = (() => {
 const D=HANDBOOK,{meta:M,targets,attrs,index}=I_META,{blueprints:B,caches,mats,items,acts}=D;
 const entries=Object.entries,keys=Object.keys,own=(o,k)=>Object.hasOwn(o,k);
 const scopeOf=id=>items[id].t==='weapon'?'weapon':M[id].parts?'set':'piece';
 const qualities={exotic:'奇特',named:'具名',high:'顶级',brand:'品牌套装',gearset:'装备组'};
 const metrics={dps:'DPS',damage:'伤害',rpm:'射速',mag:'弹匣',reload:'装弹时间',acc:'准确度',stab:'稳定度',range:'最优距离'};
 const lowFirst=['reload'];
 // 成品按直接途径分别入组。开箱前怎样取得箱子由 via 反查，不把箱子的商人当作成品商人。
 const modes={common:'常规掉落',pvp:'暗区与冲突战',vendor:'商人轮换',cache:'奇特贮藏箱',limited:'限定获取',event:'活动获取',craft:'定向制作',reconfigure:'重新配置'};
 const sourceMode={loot:'common',vendor:'vendor','@exotic':'cache',event:'event',
   ...Object.fromEntries(['darkzone','conflict','@dzp','@conf','@spec'].map(k=>[k,'pvp'])),
   ...Object.fromEntries(['mission','boss','bounty','classified','manhunt','summit','paradise','brokenrain','darkhours','ironhorse','centralpark','spec','season','veteran','preorder'].map(k=>[k,'limited']))};
 const planMode=u=>B[u].op==='craft'?'craft':'reconfigure';
 const modesOf=o=>new Set([...o.eq.map(([k])=>sourceMode[k]),...o.r.map(planMode)].filter(Boolean));
 const sources={...acts,...Object.fromEntries(entries(caches).map(([k,v])=>['@'+k,{...v,g:'贮藏箱'}]))};
 const bonuses=Object.fromEntries(attrs.flatMap(([g,list])=>list.map(n=>[n,g])));
 const indexes=Object.fromEntries(entries(items).map(([id,o])=>[id,{id,o,m:M[id],scope:scopeOf(id),modes:modesOf(o),models:M[id].parts||[]}]));
 const present=(scope,f)=>new Set(Object.values(indexes).filter(r=>r.scope===scope).flatMap(f));
 const pick=(all,has)=>keys(all).filter(k=>has.has(k)).map(k=>[k,all[k]]);
 const same=list=>list.map(k=>[k,k]);
 const slots=['面具','背包','胸甲','手套','枪套','护膝'];
 const scopes={
   weapon:{n:'武器',unit:'把',groups:{cat:['枪种',same(['突击步枪','冲锋枪','轻机枪','步枪','射手步枪','霰弹枪','手枪'])],kind:['品质',['exotic','named','high'].map(k=>[k,qualities[k]])]}},
   set:{n:'套装',unit:'套',groups:{kind:['类型',['brand','gearset'].map(k=>[k,qualities[k]])],bonus:['套装加成',same(keys(bonuses))]}},
   piece:{n:'单件装备',unit:'件',groups:{cat:['部位',same(slots)],kind:['品质',['exotic','named'].map(k=>[k,qualities[k]])]}}
 };
 for(const k of keys(scopes)){
   scopes[k].groups.mode=['获取方式',pick(modes,present(k,r=>[...r.modes]))];
   scopes[k].groups.exclude=['排除条件',[['common','排除常规掉落']]];
 }
 // 选择状态：* 为不限，其余为逗号分隔的选项。全部选上与不选相同。
 const list=v=>v?v.split(','):[],has=(v,x)=>v==='*'||list(v).includes(x);
 const options=(scope,g)=>scopes[scope].groups[g][1].map(x=>x[0]);
 const single=['bonus'];
 const pack=(scope,g,set)=>{const all=options(scope,g).filter(x=>set.has(x)).slice(0,single.includes(g)?1:undefined);return !all.length||g!=='exclude'&&all.length===options(scope,g).length?'*':all.join()};
 const every={cat:'*',kind:'*',mode:'*',bonus:'*',exclude:'*'};
 const used=new Set(Object.values(B).flatMap(r=>r.m.map(a=>a[0])));
 // 名称、型号、途径、材料与加成共用一份索引，按前缀分开。
 // 具名武器也能用原型的名称搜到，但排在原型后面。
 const names=keys(index.aliases).map(uid=>({uid,variant:!!M[uid.slice(2)]?.parent})).sort((a,b)=>a.variant-b.variant);
 const unfiltered={q:'',any:true,items:new Map(),parts:new Set(),facets:[]};
 let last=unfiltered;
 function find(q){
   if(!q)return unfiltered;
   if(last.q===q)return last;
   const f=last={q,items:new Map(),parts:new Set(),facets:[]};
   const plain=q.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'');
   if(!plain){f.any=!q.trim();return f}
   for(const {uid} of searchRows(index,names,q)){
     const [p,k]=[uid[0],uid.slice(2)];
     if(p==='i')f.items.set(k,f.items.size);
     else if(p==='p')f.parts.add(k);
     else if(plain.length>1&&f.facets.length<4){
       const kind={s:'source',m:'material',b:'bonus'}[p],n=count(kind,k);
       if(n)f.facets.push({kind,key:k,n});
     }
   }
   return f;
 }
 const via=(key,source)=>!source||key===source||key.startsWith('@')&&sources[key]?.ways.some(w=>w.act===source&&!w.craft);
 function match(row,s){
   const {o,m,models,scope}=row;
   if(s.exclude==='common'&&row.modes.has('common'))return;
   if(!has(s.kind,o.k)||scope!=='set'&&!has(s.cat,o.c)||s.mode!=='*'&&!list(s.mode).some(k=>row.modes.has(k)))return;
   const bonus=scope!=='set'||s.bonus==='*'?[]:m.bonuses.filter(b=>has(s.bonus,b[1]));
   if(scope==='set'&&s.bonus!=='*'&&!bonus.length)return;
   // 统计途径和材料时没有搜索词，不要让这些内部扫描挤掉正在输入的词。
   const f=find(s.q),whole=f.any||f.items.has(row.id);
   const part=whole?[]:models.filter(x=>f.parts.has(x.uid));
   if(!whole&&!part.length)return;
   const eq=s.material?[]:o.eq.filter(([k])=>via(k,s.source));
   const plans=o.r.filter(u=>{
     const r=B[u];
     return (!part.length||part.some(x=>x.uid===targets[u].uid))&&(!s.material||r.m.some(([k])=>k===s.material))&&(!s.source||r.sources.some(([k])=>via(k,s.source)));
   });
   if((s.material||s.source)&&!eq.length&&!plans.length)return;
   // 材料、部位型号、图纸来源必须命中同一张配方。左栏的制作方式计数也只用这些配方。
   const modes=new Set(row.modes);
   modes.delete('craft');modes.delete('reconfigure');
   const other=s.mode==='*'||list(s.mode).some(k=>modes.has(k));
   for(const u of plans)modes.add(planMode(u));
   const blue=other?plans:plans.filter(u=>has(s.mode,planMode(u)));
   if(!other&&!blue.length)return;
   // 同名或近似型号可能命中多个部位。以配方为条件时只标记真正能制作的型号。
   const parts=other&&!s.material&&(!s.source||eq.length)?part:part.filter(p=>blue.some(u=>targets[u].uid===p.uid));
   return {...row,modes,part:parts,eq:other?eq:[],blue,bonus};
 }
 const scan=(s,type=s.type)=>Object.values(indexes).filter(r=>r.scope===type).map(r=>match(r,s)).filter(Boolean);
 const count=(kind,key)=>keys(scopes).reduce((n,t)=>n+(kind==='bonus'&&t!=='set'?0:scan({...every,[kind]:key},t).length),0);
 const coll=new Intl.Collator('zh-CN',{numeric:true}),alpha=(a,b)=>coll.compare(a.o.z,b.o.z)||a.id.localeCompare(b.id);
 // 搜索词不是任何物品或型号、却是途径、材料或加成时，直接按它筛选。
 function resolve(s){
   const f=find(s.q),facets=s.q?f.facets:[];
   const auto=facets.length&&!f.items.size&&!f.parts.size?facets[0]:null;
   return {facets,auto};
 }
 // 搜索词换成对应的条件之后，实际生效的查询。
 const applied=(s,auto)=>auto?{...s,q:'',[auto.kind]:auto.key}:s;
 // 各分类的结果数。当前分类按现有筛选，其他分类按各自记住的筛选 memo，点过去就是这么多。memo 为空时都不筛选。
 const totals=(s,auto,memo)=>Object.fromEntries(keys(scopes).map(t=>[t,auto?.kind==='bonus'&&t!=='set'?0:
   scan({...s,...(memo&&t===s.type?{}:{...every,...memo?.[t]}),...(auto?.kind==='bonus'?{bonus:auto.key}:{})},t).length]));
 const sum=o=>Object.values(o).reduce((a,b)=>a+b,0);
 function query(raw,memo={}){
   const {facets:hints,auto}=resolve(raw),s=applied(raw,auto),all=auto?.kind==='bonus'&&s.type!=='set'?[]:scan(s);
   const metric=s.type==='weapon'?own(metrics,s.sort)?s.sort:'dps':s.type==='set'&&s.bonus!=='*'?'bonus':null;
   const hits=totals(s,auto,memo),full=totals(s,auto),facets=hints.map(f=>({...f,n:sum(totals(applied(raw,f),f,memo))}));
   for(const row of all)row.value=!metric?null:metric==='bonus'?row.bonus[0][2]:row.m.stats[metric];
   const order=options(s.type,'kind'),byKind=(a,b)=>order.indexOf(a.o.k)-order.indexOf(b.o.k);
   // 套装加成按所需件数从少到多，件数相同的数值大的在前。
   all.sort((a,b)=>{
     if(metric==='bonus'){
       const [x,,v]=a.bonus[0],[y,,w]=b.bonus[0];
       if(x!==y||v!==w)return x-y||w-v;
     }else if(metric){
       const x=a.value,y=b.value;
       if((x==null)!==(y==null))return x==null?1:-1;
       if(x!==y)return (x-y)*(s.asc?1:-1);
     }
     return byKind(a,b)||alpha(a,b);
   });
   if(metric!=='bonus')all.forEach((row,i)=>{if(row.value!=null)row.rank=all[i-1]?.value===row.value?all[i-1].rank:i+1});
   const found=find(s.q).items,best=s.q?all.reduce((a,b)=>(found.get(b.id)??1e6)<(found.get(a?.id)??1e7)?b:a,null):all[0];
   return {all,hits,full,metric,facets,auto,best};
 }
 // 每个选项旁的数量：其他组的选择不变，只选这一项时有多少。
 function tally(raw){
   const s=applied(raw,resolve(raw).auto),out={};
   for(const g of keys(scopes[s.type].groups)){
     const n=out[g]={};
     for(const r of scan({...s,[g]:'*'})){
       const values=g==='cat'?[r.o.c]:g==='kind'?[r.o.k]:g==='mode'?r.modes:
         g==='exclude'?(r.modes.has('common')?[]:['common']):new Set(r.m.bonuses.map(b=>b[1]));
       for(const v of values)n[v]=(n[v]||0)+1;
     }
   }
   return out;
 }
 return {D,M,items,B,acts,caches,mats,used,entries,keys,own,scopes,scopeOf,options,pack,single,every,slots,qualities,metrics,lowFirst,modes,sourceMode,sources,attrs,bonuses,find,count,tally,list,has,indexes,via,applied,query,match};
})();
