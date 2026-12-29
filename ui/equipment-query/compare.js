// 图表内部、图例和读数使用 Reader 的组件。这里按指标排两列，共享姿态与坐标范围。
const ICompare = (() => {
 const elem=(tag,cls,text)=>{
   const el=document.createElement(tag);
   if(cls)el.className=cls;
   if(text)el.textContent=text;
   return el;
 };
 // 按图鉴实际显示的角度相减。姿态切换过程中，读数会随图表逐帧变化。
 function angleGap(left,right,recoil){
   const diff=Number((parseFloat(right)-parseFloat(left)).toFixed(recoil?1:2));
   if(!Number.isFinite(diff)||!diff)return {text:'',tone:''};
   return {text:(diff<0?'−':'+')+Math.abs(diff)+'°',tone:diff<0?'up':'down'};
 }
 function compareReadouts(figures,recoil){
   const [left,right]=figures.map(f=>[...f.querySelectorAll('.td2-chart-readouts dd')]);
   if(!left.length||!right.length)return;
   const values=right.map(dd=>{
     const value=elem('span','readout-angle'),gap=elem('span','angle-gap');
     value.append(...dd.childNodes);
     dd.append(value,gap);
     return {value,gap};
   });
   function update(){
     values.forEach(({value,gap},i)=>{
       const {text,tone}=angleGap(left[i].textContent,value.textContent,recoil);
       gap.className=tone?'angle-gap '+tone:'angle-gap';
       gap.textContent=text;
     });
   }
   update();
   if(!recoil){
     const observer=new MutationObserver(update);
     for(const f of figures)for(const v of f.querySelectorAll('[data-part$="-angle"]')){
       observer.observe(v,{childList:true});
     }
   }
 }
 function mount(host,base,current,stance,change){
   const {weaponChartTools:wiki,weaponPlots:{models,traces,target}}=document._td2BrandSetsRuntime;
   const template=document.createElement('template');
   template.innerHTML=wiki.panelMarkup;
   const pair=[base,current].map(row=>{
     const model=models[row.m.uid.toLowerCase()];
     return {name:row.o.z,angles:model.angles,trace:traces[model.trace]};
   });
   const valid=pair.filter(m=>m.angles);
   const keys=Object.keys(wiki.stances).filter(k=>valid.length&&valid.every(m=>m.angles[k]));
   if(!keys.includes(stance))stance='stand';
   function panel(recoil){
     const section=elem('figure','td2-weapon-charts td2-chart-panels');
     section.dataset.still='';
     section.dataset.mounted='';
     const sample=template.content.querySelector(recoil?'.recoil-component':'.spread-panel');
     const header=sample.querySelector('figcaption').cloneNode(true);
     const title=header.textContent;
     section.dataset.block=title;
     section.setAttribute('aria-label',title);
     header.setAttribute('role','heading');header.setAttribute('aria-level','3');
     if(!recoil)wiki.legend(header);
     const distance=sample.querySelector('.td2-chart-distance').cloneNode(true);
     const modes=sample.querySelector('.modes')?.cloneNode(false);
     const available=pair.some(m=>recoil?m.trace:m.angles);
     section.append(header);
     if(!available){
       section.append(elem('div','unavailable both','暂无'+title+'数据'));
       host.append(section);
       return;
     }
     const figures=pair.map((model,i)=>{
       const f=sample.cloneNode(true);
       f.dataset.name=model.name;
       f.setAttribute('aria-label',(i?'当前':'基准')+' · '+model.name+' · '+title);
       for(const el of f.querySelectorAll('figcaption,.modes,.td2-chart-distance'))el.remove();
       if(!(recoil?model.trace:model.angles)){
         f.replaceChildren(elem('div','unavailable','暂无'+title+'数据'));
       }
       section.append(f);
       return f;
     });
     section.append(distance);
     if(modes)section.append(modes);
     host.append(section);
     const show=[];
     function select(btn){
       if(btn.getAttribute('aria-pressed')==='true')return;
       for(const b of modes.children)b.setAttribute('aria-pressed',String(b===btn));
       wiki.together(()=>show.forEach(draw=>draw(btn)));
     }
     wiki.together(()=>{
       pair.forEach((model,i)=>{
         const f=figures[i];
         if(f.querySelector('.unavailable'))return;
         wiki.drawTarget(f.querySelector(recoil?'.recoil-target':'.board'),target,imageUrl(targetImage),recoil);
         if(recoil){
           wiki.mountRecoil(f,model.trace);
           wiki.key(f,model.trace);
         }else show.push(wiki.mountAccuracy(f,model));
       });
     });
     if(modes){
       for(const key of keys){
         const b=elem('button','',wiki.stances[key]);
         b.type='button';b.dataset.mode=key;
         b.onclick=()=>{
           if(stance===key)return;
           section.removeAttribute('data-still');
           select(b);stance=key;change(key);
         };
         modes.append(b);
       }
       select(modes.querySelector('[data-mode="'+stance+'"]'));
     }
     compareReadouts(figures,recoil);
   }
   panel(false);panel(true);
   return stance;
 }
 return {mount,angleGap};
})();
