import {mount,cached} from './reader.js';

const plan=TD2_ATLAS_DATA;

async function read(row,signal,value){
  if(value===undefined){
    const url=mw.util.getUrl(row.title,{action:'raw',ctype:'text/javascript'});
    const res=await fetch(url,{signal});
    if(!res.ok)throw Error('图鉴资料读取失败');
    value=await res.json();
  }
  if(typeof value!=='string')throw Error('图鉴资料格式不符');
  const compressed=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes=await new Response(stream).arrayBuffer();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==row.sha256)throw Error('图鉴资料校验失败');
  const data=JSON.parse(new TextDecoder().decode(bytes));
  if(data.schema!==1 || data.build!==plan.build)throw Error('图鉴资料版本不符');
  return data;
}

function start(root,signal,first){
  const poster=root.querySelector('.ea-static img');
  const cover=poster?.currentSrc||poster?.src;
  let coverName;
  if(cover){
    try{coverName=decodeURIComponent(new URL(cover).pathname.split('/').at(-1));}
    catch{ /* Unusable poster URL. */ }
  }
  const files=new Map(Object.entries(plan.covers));
  signal.addEventListener('abort',()=>files.clear(),{once:true});
  const group=cached(10,signal,async id=>{
    const data=await read(plan.groups[id],signal,id==='first'?first:undefined);
    if(id==='first')first=undefined;
    if(signal.aborted)throw signal.reason;
    for(const [key,file] of Object.entries(data.images||{}))files.set(key,file);
    return data.rows;
  });
  async function request(path){
    const key=path.replace(/^data\//,'').replace(/\.json$/,'');
    const id=plan.keys[key] ?? plan.keys[key.substring(0,key.lastIndexOf('/'))];
    const rows=await group(id);
    if(!Object.hasOwn(rows,key))throw Error('图鉴分片缺失');
    if(key==='index')return {...rows.index,routes:plan.routes,links:Object.fromEntries(
      Object.entries(plan.links).map(([k,v])=>[k,mw.util.getUrl(v)]))};
    return rows[key];
  }
  function file(key){
    if(!files.has(key))throw Error('图鉴图片未登记');
    return mw.util.getUrl('Special:FilePath/'+files.get(key));
  }
  // Keep the current frame and two recent frames without guessing a CDN path.
  const portrait=cached(3,signal,async key=>{
    signal.throwIfAborted();
    const name=files.get(key);
    const img=new Image();
    const cancel=()=>img.removeAttribute('src');
    signal.addEventListener('abort',cancel,{once:true});
    try{
      if(name && (coverName===name || coverName===plan.frame[0]+'px-'+name)){
        img.src=cover;
        try{
          await img.decode();
          if(img.naturalWidth===plan.frame[0] && img.naturalHeight===plan.frame[1])return img;
        }catch{ /* The registered original remains available via FilePath. */ }
        signal.throwIfAborted();
      }
      img.src=file(key);
      await img.decode();
      return img;
    }finally{signal.removeEventListener('abort',cancel);}
  });
  return mount(root,signal,request,file,portrait);
}
document._td2BrandSetsRuntime.atlas=start;
