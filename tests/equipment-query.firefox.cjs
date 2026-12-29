'use strict';
// node tests/equipment-query.firefox.cjs <tools.verify output>
// Use the installed Firefox's native WebDriver BiDi endpoint with a disposable profile.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const {setTimeout: sleep} = require('node:timers/promises');
const {serve} = require('./equipment-query-page.cjs');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const {port} = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function offlineFirefox(site, test) {
  const exe = process.env.FIREFOX || 'C:/Program Files/Mozilla Firefox/firefox.exe';
  assert(fs.existsSync(exe), 'Set FIREFOX to the installed Firefox executable');
  const dist = fs.realpathSync(path.join(__dirname,'../dist'));
  assert.equal(dist,path.resolve(__dirname,'../dist'));
  const port = await freePort();
  const profile = fs.mkdtempSync(path.join(dist,'firefox-query-'));
  assert.equal(path.dirname(fs.realpathSync(profile)),dist);
  const child = spawn(exe,['--no-remote','--headless','--offline','--profile',profile,'--remote-debugging-port='+port],
    {stdio:'ignore',windowsHide:true});
  const exited = new Promise(resolve => child.once('close',resolve));
  const pending = new Map(), errors = [], origin = new URL(site.url).origin;
  let socket, sequence = 0, startError;
  child.once('error', error => { startError = error; });
  function call(method,params={}) {
    const id = ++sequence;
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error(method+' timeout'));
      },12000);
      pending.set(id, msg => {
        clearTimeout(timer);
        if(msg.type==='error') reject(Error(method+' '+msg.message));
        else resolve(msg.result);
      });
      socket.send(JSON.stringify({id,method,params}));
    });
  }
  // Replay the exact local document over BiDi so HTTP intermediaries cannot inject scripts.
  // Only assets from the same test server are allowed through the browser's network stack.
  async function route({request,url}) {
    const parsed = new URL(url);
    if(parsed.origin!==origin) {
      errors.push('Unexpected origin '+parsed.origin);
      return call('network.failRequest',{request});
    }
    if(parsed.origin+parsed.pathname!==site.url) return call('network.continueRequest',{request});
    const res = await fetch(url,{redirect:'error'});
    assert.equal(res.status,200);
    const headers = ['content-type','content-security-policy'].map(name =>
      ({name,value:{type:'string',value:res.headers.get(name)}}));
    const body = {type:'base64',value:Buffer.from(await res.arrayBuffer()).toString('base64')};
    return call('network.provideResponse',{request,statusCode:res.status,headers,body});
  }
  try {
    for(let i=0; i<80 && !socket && child.exitCode===null && !startError; i++){
      await sleep(250);
      socket = await new Promise(resolve => {
        const ws = new WebSocket('ws://127.0.0.1:'+port+'/session');
        ws.onopen = () => resolve(ws);
        ws.onerror = () => resolve();
      });
    }
    if(startError) throw startError;
    assert(socket, 'Firefox BiDi did not start');
    socket.onmessage = event => {
      const {id,method,params,...message} = JSON.parse(event.data);
      if(id) {
        pending.get(id)?.(message);
        pending.delete(id);
      } else if(method==='network.beforeRequestSent' && params.isBlocked) {
        route(params.request).catch(error => {
          errors.push(error.message);
          console.error(error);
        });
      } else if(method==='network.responseCompleted' && params.response.status>=400) {
        errors.push(params.response.status+' '+params.response.url);
      } else if(method==='log.entryAdded' && params.type==='javascript' && params.level==='error') {
        errors.push(params.text);
      }
    };
    const session = await call('session.new',{capabilities:{}});
    console.log('Firefox',session.capabilities.browserVersion);
    const {context} = await call('browsingContext.create',{type:'tab'});
    await call('session.subscribe',{
      contexts:[context],events:['network.beforeRequestSent','network.responseCompleted','log.entryAdded']
    });
    await call('network.addIntercept',{
      phases:['beforeRequestSent'],contexts:[context],
      urlPatterns:['https','http'].map(protocol => ({type:'pattern',protocol}))
    });
    await test(call,context,site.url);
    assert.deepEqual(errors,[]);
  } finally {
    if(socket?.readyState===1) {
      await call('browser.close').catch(()=>{});
      socket.close();
    }
    await Promise.race([exited,sleep(3000,undefined,{ref:false})]);
    if(child.exitCode===null && child.signalCode===null && !startError) {
      child.kill();
      await exited;
    }
    console.log('Firefox closed',child.exitCode,child.signalCode);
    assert.equal(fs.realpathSync(profile),profile);
    assert.equal(path.dirname(profile),dist);
    fs.rmSync(profile,{recursive:true,maxRetries:5,retryDelay:200});
  }
}

async function run(call,context,base) {
  const read = async (fn,...args) => {
    const expression = 'JSON.stringify(('+fn+')(...'+JSON.stringify(args)+'))';
    const r = await call('script.evaluate',{target:{context},expression,awaitPromise:true});
    if(r.type==='exception') throw Error(r.exceptionDetails.text);
    return JSON.parse(r.result.value);
  };
  const text = selector => read(s => document.querySelector(s)?.innerText.trim() ?? null,selector);
  const visible = selector => read(s => !!document.querySelector(s)?.getClientRects().length,selector);
  async function waitFor(selector) {
    for(let i=0;i<100;i++) {
      if(await visible(selector)) return;
      await sleep(80);
    }
    throw Error('Missing '+selector+' in '+await text('body'));
  }
  async function go(url=base) {
    const target = new URL(url);
    assert.equal(target.origin+target.pathname,base);
    await call('browsingContext.navigate',{context,url,wait:'complete'});
    // A replay can show an out-of-filter comparison with the only matching weapon pinned.
    await waitFor('#td2-page-actions #q');
  }
  const action = (type,actions) => call('input.performActions',{context,actions:[{type,id:type,actions}]});
  async function click(selector) {
    await waitFor(selector);
    const {x,y,hit} = await read(s => {
      const el = document.querySelector(s);
      el.scrollIntoView({block:'nearest',behavior:'instant'});
      const r = el.getBoundingClientRect(), x = Math.round(r.left+r.width/2), y = Math.round(r.top+r.height/2);
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
    },selector);
    assert(hit, 'Pointer target covered '+selector);
    await action('pointer',[{type:'pointerMove',x,y},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]);
  }
  async function type(value) {
    await click('#q');
    await action('key',[...value].flatMap(value => [{type:'keyDown',value},{type:'keyUp',value}]));
  }
  async function open(width) {
    await call('browsingContext.setViewport',{context,viewport:{width,height:900}});
    await go();
    assert(await read(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      return rect('.skin-subnav').bottom===100 && rect('#firstHeading').top>=100 &&
        rect('#td2-equipment-query').top>=rect('#firstHeading').bottom &&
        rect('#list').height>100 && document.documentElement.scrollWidth<=innerWidth;
    }), 'Top bar and layout at '+width);
  }
  async function chart(stance) {
    await waitFor('.paired-plots .recoil-field');
    await sleep(350); // The Reader animates both the scale and angle readouts.
    const data = await read(() => {
      const all = s => [...document.querySelectorAll(s)];
      const pair = s => all('.paired-plots '+s).map(el => {
        // Firefox includes off-grid marks in a nested SVG's bounding box. The grid border
        // gives the actual plotted square and the outer viewport bounds the complete graphic.
        const {left,top,width,height} = el.querySelector('.grid rect,.recoil-grid rect').getBoundingClientRect();
        const box = el.ownerSVGElement.getBoundingClientRect();
        return {left,top,width,height,start:box.left,end:box.right,viewBox:el.getAttribute('viewBox')};
      });
      return {
        labels:all('.who h2').map(e => e.innerText.trim()),
        mode:document.querySelector('.paired-plots .modes [aria-pressed=true]').dataset.mode,
        scales:[pair('.world'),pair('.recoil-field')],
        angles:all('.paired-plots dd').map(dd => parseFloat(dd.textContent)),
        differences:all('.paired-plots .angle-gap').map(e => e.textContent),
        overflow:all('#detail,.paired-plots,.td2-chart-readouts').some(e=>e.scrollWidth>e.clientWidth+1)
      };
    });
    assert.equal(data.mode,stance);
    assert.equal(data.overflow,false);
    for(const pair of data.scales){
      assert.equal(pair.length,2,JSON.stringify(data));
      const [left,right] = pair;
      assert(left.end<=right.start);
      for(const plot of pair)assert(Math.abs(plot.height-plot.width)<1);
      assert(left.viewBox && left.width>0 && left.left+left.width<=right.left,JSON.stringify(data));
      assert.equal(right.viewBox,left.viewBox);
      assert(Math.abs(right.width-left.width)<1 && Math.abs(right.top-left.top)<1);
    }
    assert.equal(data.angles.length,8);
    assert(data.angles.every(Number.isFinite));
    const hundredths = data.angles.map(a => Math.round(a*100));
    assert.deepEqual(data.differences,[0,1,4,5].map(i => {
      const d = (hundredths[i+2]-hundredths[i])/100;
      return !d?'':(d<0?'−':'+')+Math.abs(d)+'°';
    }));
    return {labels:data.labels,angles:data.angles,differences:data.differences,
      scales:data.scales.map(pair => pair[0].viewBox)};
  }

  await open(1440);
  assert.equal(await text('#total b'),'295');
  await click('#sort');
  await click('[data-sort=rpm]');
  assert.equal(await text('#sort'),'射速');
  for(const desc of [true,false]){
    if(!desc) await click('#direction');
    const rpm = await read(() => [...document.querySelectorAll('#list .value')]
      .map(e => Number(e.textContent.replaceAll(',',''))));
    assert.equal(rpm.length,295);
    assert(rpm.every(Number.isFinite));
    assert.deepEqual(rpm,rpm.slice().sort((a,b)=>desc?b-a:a-b));
    assert.notEqual(rpm[0],rpm.at(-1));
  }
  const categories = ['突击步枪','手枪'];
  for(const name of categories) await click('[data-opt=cat][data-value="'+name+'"]');
  assert.equal(await read(() => document.querySelectorAll('[data-opt=cat][aria-pressed=true]').length),2);
  const selected = await read(() => [...document.querySelectorAll('#list .rowtitle small')].map(el => el.innerText.trim()));
  assert.deepEqual([...new Set(selected)].sort(),categories.slice().sort());
  await click('[data-opt=kind][data-value=named]');
  assert(await visible('#list .row.q-named'));
  assert(!await visible('#list .row:not(.q-named)'));
  await click('#reset');
  assert.equal(await text('#total b'),'295');
  console.log('1440px filters, RPM order and direction');

  await type('jy686mgn');
  assert.equal(await text('#detail h2'),'警用 686 麦格农');
  await type('\uE00C');
  assert.equal(await text('#total b'),'295');
  await type('dianrongtuji');
  assert.equal(await text('#detail h2'),'电容突击');
  await click('#hold');
  assert.equal(await text('#reference strong'),'电容突击');
  await type('\uE00Cgr9');
  const initial = await chart('stand');
  assert.deepEqual(initial.labels,['电容突击','GR9']);
  assert(initial.differences.every(Boolean));
  await click('.paired-plots [data-mode=move]');
  const moving = await chart('move');
  assert.notDeepEqual(moving.angles.slice(0,4),initial.angles.slice(0,4));
  assert.deepEqual(moving.angles.slice(4),initial.angles.slice(4));
  await click('#swap');
  const swapped = await chart('move');
  assert.deepEqual(swapped.labels,['GR9','电容突击']);
  assert.deepEqual(swapped.angles,[2,3,0,1,6,7,4,5].map(i => moving.angles[i]));
  const link = await read(() => location.href);
  const params = new URLSearchParams(new URL(link).hash.slice(1));
  assert(params.get('pin') && params.get('item') && params.get('stance')==='move');
  await go(base+'?bars=0');
  assert.equal(await read(() => document.querySelector('.skin-subnav').offsetHeight),0);
  await go(link);
  assert.deepEqual(await chart('move'),swapped);
  console.log('Search, pin, swap, both scales, four deltas, stance and link replay');

  for(const width of [390,320]) {
    await open(width);
    await click('#more');
    await click('[data-opt=cat][data-value=突击步枪]');
    await click('#more');
    await click('#list button.row[title^="大角突击步枪"]');
    const name = await text('#detail h2');
    assert.equal(name,'大角突击步枪');
    await click('#mobile-hold');
    await waitFor('#list button.row');
    assert.equal(await text('#reference strong'),name);
    await click('#list button.row[title^="隐形之手"]');
    // The Bighorn lacks a trace. Neither a recoil trajectory nor a delta should be invented.
    assert(await visible('.recoil-component .unavailable'));
    assert.equal(await read(()=>document.querySelectorAll('.recoil-field').length),1);
    assert.equal(await read(()=>document.querySelectorAll('.angle-gap').length),2);
    await click('#mobile-hold');
    assert.equal(await text('#detail h2'),'隐形之手');
    await click('#mobile-hold');
    await click('#list button.row[title^="电容突击"]');
    const pair = await chart('stand');
    assert.deepEqual(pair.labels,['隐形之手','电容突击']);
    await click('#mobile-swap');
    assert.deepEqual((await chart('stand')).labels,pair.labels.slice().reverse());
    await click('#back');
    await waitFor('#list button.row');
    assert.equal(await text('#reference strong'),pair.labels[1]);
    await click('#hold');
    assert(!await visible('#reference'));
    assert(await read(() => document.documentElement.scrollWidth<=innerWidth));
    console.log(width+'px pointer, filter, pin, swap, back and cancel');
  }
}

(async () => {
  assert(process.argv[2],'Expected tools.verify output');
  const site = await serve(process.argv[2]);
  try { await offlineFirefox(site,run); }
  finally { await site.close(); }
  console.log('Equipment query Firefox PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
