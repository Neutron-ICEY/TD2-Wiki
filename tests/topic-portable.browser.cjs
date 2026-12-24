'use strict';
// node tests/topic-portable.browser.cjs dist/<portable site> dist/<fresh report>.json
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {pathToFileURL, fileURLToPath} = require('node:url');
const {launchChrome} = require('../tools/chrome.cjs');
const tracks = require('../data/progress/recordings.json');
const movies = Object.values(require('../data/progress/videos.json'));
const dist = fs.realpathSync(path.join(__dirname,'../dist')) + path.sep;
const dir = fs.realpathSync(process.argv[2]) + path.sep;
const report = path.resolve(process.argv[3]);
assert(dir.startsWith(dist) && dir!==dist && !report.startsWith(dir));
assert(report.endsWith('.json') && !fs.existsSync(report) && fs.realpathSync(path.dirname(report)).startsWith(dist));
const info = {sections:0,links:0,turns:0,zh:0,en:0,mixed:0,tracks:[]};
const errors = [];
function local(name) {
  const file = path.resolve(dir, name);
  assert(file.startsWith(dir) && fs.realpathSync(file)===file && fs.statSync(file).isFile());
  return file;
}
const url = name => pathToFileURL(local(name+'.html')).href;
const read = name => fs.readFileSync(local(name),'utf8').replaceAll('\r\n','\n');
const sum = buffer => createHash('sha256').update(buffer).digest('hex');
async function sample(p) {
  for (const group of ['comms','blacksites']) {
    await p.goto(url('progress-collectibles-'+group));
    const item = p.locator('.pg-item[data-spoken]:not([data-open]):not(:has(> .td2-radio)) .pg-main:visible').first();
    const uid = (await item.getAttribute('id')).slice(6);
    await item.click();
    await p.waitForFunction(()=> {
      const audio = document.querySelector('.pg-dock audio');
      return audio && audio.currentTime>.1 && !audio.paused;
    });
    const source = await p.locator('.pg-dock audio').evaluate(a=>a.currentSrc);
    assert.equal(fileURLToPath(source),local('images/'+tracks[uid].file));
    assert.equal(await p.locator('.pg-failed').count(),0);
    await p.locator('.pg-dock .pg-close').click();
    await p.waitForFunction(()=>Array.from(document.querySelectorAll('audio')).every(a=>a.paused));
    console.log('file: recording', group, uid);
  }
  await p.goto(url('progress-collectibles-foundfootage'));
  await p.locator('.pg-main').first().click();
  await p.locator('.pg-film-start').click();
  await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.1);
  await p.locator('.pg-dialog .pg-jump').last().click();
  await p.waitForFunction(()=>document.querySelector('video').currentTime>5 && !document.querySelector('video').seeking);
  await p.locator('.pg-dialog .pg-close').click();
  for (const clip of movies) {
    const data = fs.readFileSync(local('images/'+clip.file));
    assert.equal(sum(data),clip.content_sha256);
    assert.equal(data.length,clip.bytes);
  }
  await p.goto(url('map')+'#layer=events,bounties');
  await p.locator('.pg-plane img[data-ready]').first().waitFor({state:'attached'});
  assert(new URL(p.url()).hash.includes('region=manhattan'));
  console.log('file: video, seek, all media hashes and map deep link');
}

async function inventory(p) {
  const loaded = new Set();
  const files=fs.readdirSync(path.join(dir,'recordings')).sort();
  assert.equal(files.length,86);
  for(const js of files) {
    assert.match(js,/^progress-collectibles-(comms|blacksites)-[\w-]+\.html\.js$/);
    const encoded = read('recordings/'+js);
    assert(encoded.startsWith('document.currentScript.receive(') && encoded.endsWith(');\n'));
    const page = js.slice(0,-3);
    const html = JSON.parse(encoded.slice('document.currentScript.receive('.length,-3));
    assert.equal(html,read(page));
    info.sections++;
    const rows = await p.evaluate(source=>{
      const doc = new DOMParser().parseFromString(source,'text/html');
      return Array.from(doc.querySelectorAll('.td2-radio'),el=>{
        let speaker='';
        return {uid:el.id.slice('recording-'.length),file:el.querySelector('audio').getAttribute('src'),
          voice:el.dataset.voice, turns:Array.from(el.querySelectorAll('.sd-turn'),row=>{
            const who=row.querySelector('.sd-who');
            if (who) speaker=who.textContent;
            const lines=lang=>Array.from(row.querySelectorAll(':scope > .sd-said[lang="'+lang+'"] > .sd-line'),cue=>
              [+cue.dataset.at,+cue.dataset.until,cue.innerHTML]);
            return {speaker,zh:lines('zh-CN'),en:lines('en')};
          })};
      });
    },html);
    for (const row of rows) {
      const clip=tracks[row.uid];
      assert(clip && !loaded.has(row.uid),row.uid);
      loaded.add(row.uid);
      assert.equal(row.file,'images/'+clip.file);
      assert.equal(row.voice,clip.voice);
      assert.equal(row.turns.length,clip.turns.length);
      const named=clip.turns.some(t=>t.who);
      if (named && clip.turns.some(t=>!t.who)) info.mixed++;
      for (const [i,turn] of clip.turns.entries()) {
        info.turns++;
        assert.equal(row.turns[i].speaker,turn.who || (named?'未署名':''),row.uid+' speaker '+i);
        for (const lang of ['zh','en']) {
          const expected=turn[lang].map(cue=>[+cue.at,+cue.stop,
            cue.text.replaceAll('&#91;','[').replaceAll('&#93;',']').replace(/&(?!amp;)/g,'&amp;')]);
          assert.deepEqual(row.turns[i][lang],expected,row.uid+' '+lang+' cue '+i);
          info[lang]+=expected.length;
        }
      }
    }
  }
  assert.deepEqual(loaded,new Set(Object.keys(tracks)));
  for(const group of ['comms','blacksites']) {
    const html=read('progress-collectibles-'+group+'.html');
    for (const [,file,id] of html.matchAll(/href="(progress-collectibles-[\w-]+\.html)#(recording-[A-F0-9]{32})"/g)) {
      assert(files.includes(file+'.js'));
      assert(read(file).includes('id="'+id+'"'));
      info.links++;
    }
  }
  assert.equal(info.links,988);
  console.log(info.sections, 'sections,',info.links,'links,',info.turns,'turns,',info.zh,'ZH,',info.en,'EN,',info.mixed,'mixed speaker tracks');
}

async function decode(p) {
  await p.goto(url('progress-index'));
  const all=Object.entries(tracks);
  for (let i=0;i<all.length;i+=4) {
    const batch=all.slice(i,i+4).map(([uid,clip])=>{
      const data = fs.readFileSync(local('images/'+clip.file));
      assert.equal(sum(data),clip.content_sha256,uid);
      assert.equal(data.length,clip.bytes);
      return {uid, data:data.toString('base64')};
    });
    const signals=await p.evaluate(async batch=>{
      const context=window.offlineAudio||(window.offlineAudio=new OfflineAudioContext(1,1,48000));
      return Promise.all(batch.map(async ({uid,data})=>{
        const input=Uint8Array.fromBase64(data);
        const clip=await context.decodeAudioData(input.buffer);
        const pcm=clip.getChannelData(0);
        let energy=0, peak=0;
        for(let j=0;j<pcm.length;j++) {
          const level=pcm[j];
          peak=Math.max(peak,Math.abs(level));
          energy+=level*level;
        }
        return {uid,seconds:clip.duration,peak,rms:Math.sqrt(energy/pcm.length)};
      }));
    },batch);
    for(const signal of signals) {
      const duration=Number(tracks[signal.uid].duration);
      assert(Math.abs(duration-signal.seconds)<.05 && signal.peak>.001 && signal.rms>.0001,JSON.stringify(signal));
      info.tracks.push(signal);
    }
    if(info.tracks.length%100===0) console.log('Decoded',info.tracks.length);
  }
  assert.equal(info.tracks.length,988);
  console.log('Decoded',info.tracks.length,'recordings, normal durations and non-silent channels');
}

(async()=>{
  const browser=await launchChrome({audioOutput:false});
  try {
    const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:960}});
    try {
      await context.route('**/*',route=>{
        const value=new URL(route.request().url());
        if(value.protocol==='file:') {
          const file=fileURLToPath(value);
          if(file.startsWith(dir) && fs.realpathSync(file)===file && fs.statSync(file).isFile()) return route.continue();
        }
        errors.push('Unexpected request to '+value.origin);
        return route.abort();
      });
      const p=await context.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error') errors.push(m.text().split('?')[0].slice(0,140));});
      await sample(p);
      await inventory(p);
      await decode(p);
      assert.deepEqual(errors,[]);
      fs.writeFileSync(report,JSON.stringify(info,null,2)+'\n',{flag:'wx'});
    } finally { await context.close(); }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
