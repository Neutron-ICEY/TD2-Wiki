/* 图鉴折叠栏与查询卡共用，配方编号决定目标与消耗。反查入口只放在图鉴里，查询页内只链接到资源图鉴。 */
const IRecipe = (() => {
 const D=HANDBOOK,M=I_META,b=D.blueprints;
 const op={craft:'定向制作',reconfigure:'重新配置',conversion:'外观转换'};
 const esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const number=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 const label=u=>{
   const r=b[u],same=D.items[r.id].r.filter(k=>b[k].slot===r.slot&&b[k].op===r.op);
   const series=same.length>1?(r.hasSources||r.sources?.length?'有来源图纸':'来源待确认'):'';
   return [r.slot,op[r.op],M.targets[u].model,series].filter(Boolean).map(esc).join(' · ');
 };
 // 结构与正式站的「模板:TD2材料行」相同，颜色、色条与图标尺寸由正式样式给出。
 const line=(q,img,name,n,more='',attr='')=>`<div class="td2-material-row td2-material-${q}" ${attr}><span class="td2-material-quality" aria-hidden="true"></span><span class="td2-icon">${img?`<img alt="" src="${img}">`:''}</span><span class="td2-material-name">${name}</span><span class="td2-material-value"><span class="td2-material-quantity">${n}</span>${more}</span></div>`;
 const credits=imageUrl(icons.credits);
 // 要交出的装备单独写成一条提醒，不混进材料里。
 function used(u,article=false){
   const r=b[u];if(!r.use.length)return '';
   const own=r.use.some(([i])=>i===r.id);
   return `<p class="iq-used"><b>${own?'消耗原件':'另需消耗'}</b>${r.use.map(([i,n,p])=>{
     const o=D.items[i],text=esc(own?D.items[r.id].z:n);
     return `<span>${o&&!own?`<img alt="" src="${esc(imageUrl(o.i))}">`:''}${own||!article?text:`<a href="${esc(pages.query)}#item=${i}${p?'&amp;recipe='+p:''}">${text}</a>`}</span>`;
   }).join('')}</p>`;
 }
 function cost(u,article=false){
   const r=b[u];
   return `${article?used(u,true):''}<div class="iq-bill td2-materials" data-uid="${u}">${line('credits',esc(credits),'E 点数',number(r.price),'','data-price')}${r.m.map(([m,n])=>{
     const a=D.mats[m],address=esc(pages.resource)+'#material-'+m.toLowerCase();
     return line(a.q,a.i?esc(imageUrl(a.i)):'',`<a href="${address}">${esc(a.n)}</a>`,number(n),article?`<a class="iq-more" href="${esc(pages.query)}#material=${m}" aria-label="反查${esc(a.n)}的用途">用途</a>`:'',`data-m="${m}"`);
   }).join('')}</div>`;
 }
 return {esc,number,label,used,cost,op,credits};
})();
