import {inputValue} from '../numeric.mjs';

export function el(tag,text,cls) {
  const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;
}
export function block(title,open=false) {
  const d=el('details');d.open=open;d.append(el('summary',title));return d;
}
export const grid=()=>el('div',null,'grid');
export function field(parent,label,input) {const l=el('label',label);input.setAttribute('aria-label',label);l.append(input);parent.append(l);return input;}
export function select(parent,label,entries,current,change) {
  const s=el('select');
  for(const row of entries){const [value,text]=Array.isArray(row)?row:[row,row];s.add(new Option(text,value));}
  s.value=current??'';s.onchange=()=>change(s.value);return field(parent,label,s);
}
export function input(parent,label,value,change,opts={}) {
  const i=el('input');i.type=opts.text?'text':'number';if(!opts.text)i.step=opts.step??'any';
  if(opts.min!=null)i.min=opts.min;if(opts.max!=null)i.max=opts.max;i.value=value??'';
  i.disabled=!!opts.fixed;
  i.onchange=()=>{
    if(opts.text){change(i.value);return;}
    const empty=opts.optional && i.value==='' && !i.validity.badInput;
    const next=empty?null:Number.isFinite(i.valueAsNumber)?inputValue(i.valueAsNumber,opts):value;
    i.value=next??'';
    if(next===value)return;
    value=next;change(next);
  };
  return field(parent,label,i);
}
export function button(parent,label,fn) {const b=el('button',label);b.type='button';b.onclick=fn;parent.append(b);return b;}
export function jsonField(parent,label,value,assign,notify) {
  const box=block(label);parent.append(box);const a=el('textarea');a.value=JSON.stringify(value,null,2);a.setAttribute('aria-label',label);box.append(a);
  button(box,'应用'+label,()=>{try{assign(JSON.parse(a.value));}catch(e){notify(e);}});return box;
}
export function table(parent,headers,rows) {
  const wrap=el('div',null,'scroll'),tab=el('table'),head=tab.createTHead().insertRow();
  for(const name of headers)head.append(el('th',name));
  const body=tab.createTBody();for(const row of rows){const tr=body.insertRow();for(const value of row){const td=tr.insertCell();if(value instanceof Node)td.append(value);else td.textContent=value??'—';}}
  wrap.append(tab);parent.append(wrap);return tab;
}
export function dump(parent,name,value){const d=block(name);d.append(el('pre',JSON.stringify(value,null,2)));parent.append(d);return d;}
export function download(name,value) {
  const a=el('a');const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export const fmt=v=>v==null?'—':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:2});
export const tsec=t=>t==null?'—':fmt(t/1e6)+' 秒';
const colors=['#ffb770','#76c9e8','#acd887','#dab3fe','#e8919c','#d9ca75','#78dbc7','#c9b5a6'];
export function plot(parent,label,series,end) {
  const box=el('div');box.append(el('h3',label));parent.append(box);
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 640 150');svg.classList.add('plot');svg.setAttribute('role','img');svg.setAttribute('aria-label',label);
  const node=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n);return n;};
  const max=Math.max(1,...series.map(v=>v.points.reduce((m,p)=>Math.max(m,p[1]),0)));
  const x=t=>68+560*t/end,y=v=>122-105*v/max;
  for (const v of [0,max/2,max]){node('line',{x1:68,y1:y(v),x2:628,y2:y(v),stroke:'#39464c'});node('text',{x:62,y:y(v)+4,fill:'#b8c6cc','font-size':11,'text-anchor':'end'},v>=1e5?(v/1e4).toFixed(1)+'万':fmt(v));}
  node('text',{x:68,y:142,fill:'#b8c6cc','font-size':11},'0 秒');node('text',{x:628,y:142,fill:'#b8c6cc','font-size':11,'text-anchor':'end'},tsec(end));
  const legend=el('div',null,'legend');
  series.forEach(({name,points},i)=>{
    const color=colors[i%colors.length];
    let path='M68 122';
    for(const [t,v] of points)path+='H'+x(t).toFixed(2)+'V'+y(v).toFixed(2);
    node('path',{d:path+'H628',fill:'none',stroke:color,'stroke-width':1.8});
    const k=el('span'),marker=el('i');marker.style.background=color;k.append(marker,document.createTextNode(name));legend.append(k);
  });box.append(svg,legend);
}
