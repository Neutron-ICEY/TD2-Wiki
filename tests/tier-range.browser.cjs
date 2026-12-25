'use strict';
// node tests/tier-range.browser.cjs <tools.verify directory> [screenshot directory]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {launchChrome} = require('../tools/chrome.cjs');
const {expandPageSummary} = require('../tools/page-summary.cjs');
const {watchSummary, checkSummary} = require('./page-summary.cjs');
const [dir, shots] = process.argv.slice(2);
const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
const plan = new Map(JSON.parse(read('frontend/resource-plan.json')).map(r => [r.title,r]));
const files = new Map(JSON.parse(read('publish/manifest.json')).entries.map(r => [r.title, r.file]));
const resource = title => read('frontend/'+plan.get(title).file);
const article = title => read('publish/'+files.get(title));
const title = '娱乐/品阶靶场', script = 'Gadget:TD2TierRange.js', base = 'http://127.0.0.1';
const body = expandPageSummary(article(title), article).replace(/__[A-Z_]+__/g, '')
  .replace('{{#html:TD2品阶靶场样式|{} }}', article('Html:TD2品阶靶场样式'));
const skin = fs.readFileSync(path.join(__dirname, '../tools/equipment/preview-skin.css'), 'utf8');
const html = show => '<!doctype html><meta charset="utf-8"><script>document.documentElement.classList.add("client-js")</script>' +
  '<style>' + skin + article('MediaWiki:Common.css') +
  resource('Gadget:TD2Reader.css') + 'body{background:#181a1c;margin:0;color:white}main{width:94%;margin:auto;padding-top:24px}</style>' +
  '<body class="ns-0 ns-subject action-view"><main id="wiki-body">' +
  '<header id="firstHeading" class="page-header"><h1>'+title+'</h1></header>' +
  '<div id="mw-content-text"><div class="mw-parser-output">' +
  (show ? body : '') + '</div></div></main><script src="/wiki/Gadget:TD2Reader.js"></script>';

async function run() {
  if (shots) fs.mkdirSync(shots, {recursive:true});
  const browser = await launchChrome({chromiumSandbox: true});
  try {
    const page = await browser.newPage({viewport:{width:1360,height:840}, deviceScaleFactor:2.5});
    await watchSummary(page);
    page.setDefaultTimeout(6000);
    const errors = [], requested = new Set(), gadgets = new Set();
    let loads = 0, release, delivery = 'failure';
    const delayed = new Promise(resolve => {release=resolve;});
    const delayedIcon = JSON.parse(/^const talentIcons = (.+);$/m.exec(resource(script))[1]).overdogs;
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install();
    await page.addInitScript(() => {
      window.mw = {
        config:{get:k=>({wgPageName:'娱乐/品阶靶场',wgArticleId:2000,wgAction:'view',wgNamespaceNumber:0,wgUserGroups:[]})[k]},
        util:{getUrl:(name,args)=>'/wiki/'+name+(args?'?'+new URLSearchParams(args):'')},
        loader:{using:()=>Promise.resolve(),getScript:url=>new Promise((resolve,reject)=>{
          const s=document.createElement('script');s.src=url;s.onload=resolve;s.onerror=reject;document.head.append(s);
        })}
      };
      let seed = 437;
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedLink=text;}}});
      Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      // Observe the actual draw batches without a test API in the shipped Gadget.
      window.trace = {programs:0, textures:0, frames:0, draws:0};
      const proto = WebGL2RenderingContext.prototype;
      for (const method of ['createProgram','createTexture','clear','drawArrays','bufferSubData','uniform4f','uniform3f']) {
        const original = proto[method];
        proto[method] = function (...a) {
          if (method === 'createProgram') trace.programs++;
          if (method === 'createTexture') trace.textures++;
          if (method === 'clear') trace.frames++;
          if (method === 'drawArrays' && ++trace.draws===2) {
            trace.first = {
              loading:!!document.querySelector('.td2-calculator-status .td2-loader--native'),
              visible:this.canvas.checkVisibility({visibilityProperty:true}),
              boards:a[2]
            };
          }
          if (method === 'uniform4f') trace.camera = a.slice(1);
          if (method === 'uniform3f') trace.lens = a.slice(1);
          if (method === 'bufferSubData') trace.vertices = Array.from(a[2].subarray(0,a[4]));
          return original.apply(this,a);
        };
      }
    });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      const name = decodeURIComponent(url.pathname).replace(/^\/wiki\//,'');
      if (name.startsWith('Gadget:')) gadgets.add(name);
      if (name === title || name === 'other')
        return route.fulfill({contentType:'text/html;charset=utf-8',body:html(name === title)});
      if (name === script) {
        assert.equal(url.searchParams.get('action'),'raw');
        assert.equal(url.searchParams.get('ctype'),'text/javascript');
        loads++;
      }
      if (name === script || name === 'Gadget:TD2Reader.js')
        return route.fulfill({contentType:'text/javascript;charset=utf-8',body:resource(name)});
      const file = name.replace('Special:FilePath/','File:');
      if (!files.has(file)) return route.abort();
      if (file === 'File:'+delayedIcon) {
        if (delivery === 'failure') return route.abort();
        if (delivery === 'slow') await delayed;
      }
      if (plan.get(script).dependencies.includes(file)) requested.add(file);
      return route.fulfill({path:path.resolve(dir, 'publish', files.get(file))});
    });
    const shot = async name => {
      if (shots) await page.screenshot({path:path.join(shots, name+'.png'),scale:'css',animations:name==='loading'?'allow':'disabled'});
    };
    const state = name => page.locator('#td2-tier-range[data-state="'+name+'"]').waitFor();
    const text = key => page.locator('.tr-'+key).textContent();
    const click = key => page.locator('.tr-'+key).click();
    const canvas = page.locator('.tr-stage > canvas');
    await page.goto(base+'/wiki/other');
    assert.equal(loads,0);
    assert.deepEqual([...gadgets],['Gadget:TD2Reader.js']);
    gadgets.clear();
    await page.goto(base+'/wiki/'+title);
    const retry = page.getByRole('alert').getByRole('button',{name:'重试'});
    await retry.waitFor();
    assert.equal(await page.locator('.td2-calculator-alert').count(),1);
    assert.equal(await page.locator('.td2-calculator-alert-body').textContent(),'靶场加载失败，请稍后再试一次。');
    assert.equal(await page.locator('.tr-game').count(),0);
    await shot('failure');
    delivery = 'slow';
    await retry.click();
    const loading = page.locator('.td2-tier-loading');
    await loading.locator('.td2-loader--native .td2-nl-sweep').waitFor();
    assert.equal(await loading.locator('.td2-calculator-status-label').textContent(),'正在加载');
    assert.equal(await page.locator('.tr-game').isVisible(),false);
    assert.equal(await page.locator('.tr-tools').isVisible(),false);
    assert.equal(await page.evaluate(()=>trace.draws),0);
    await shot('loading');
    delivery = 'fast';
    release();
    await state('ready');
    await checkSummary(page, '#td2-tier-range', html(true));
    const first = await page.evaluate(()=>trace.first);
    assert.ok(first.loading && !first.visible && first.boards >= 6*6, JSON.stringify(first));
    assert.equal(await loading.count(),0);
    await page.evaluate(()=>document._td2BrandSetsRuntime.init(document));
    assert.deepEqual(await page.locator('h1').allTextContents(),['品阶靶场']);
    assert.equal(await page.locator('#firstHeading > .td2-page-heading-rule').count(),1);
    const actions = page.locator('#firstHeading > #td2-page-actions');
    assert.deepEqual(await actions.locator('button,label').allTextContents(),['复制链接']);
    const tools = page.locator('.tr-hud .tr-tools');
    assert.deepEqual(await tools.locator('label,button').allTextContents(),['灵敏度','静音','重开']);
    assert.equal(await page.locator('.tr-hud .tr-metrics > div').count(),6);
    assert.equal(loads,1);
    assert.deepEqual([...gadgets],['Gadget:TD2Reader.js',script]);
    const icons = page.locator('#td2-tier-range .td2-inspector .tr-talents .g-tile img');
    assert.equal(await icons.count(),2);
    await icons.evaluateAll(images=>Promise.all(images.map(image=>image.decode())));
    assert.match(await page.evaluate(()=>getComputedStyle(document.body,'::before').backgroundImage),/^radial-gradient/);
    assert.deepEqual(requested,new Set(plan.get(script).dependencies));
    assert.equal(await page.locator('.tr-sheet').isVisible(),false);
    assert.deepEqual(await page.locator('.tr-scoring span').allTextContents(),['正确 +10','错阶 −5','空枪 −1']);
    assert.equal(await page.locator('.tr-help').isVisible(),false);
    assert.equal(await canvas.evaluate(c=>c.width),Math.round((await canvas.boundingBox()).width*2));
    await page.waitForFunction(()=>trace.draws>0);
    const checkFit = async () => {
      const dims = await canvas.evaluate(c=>({
        bottom:c.getBoundingClientRect().bottom+scrollY-innerHeight,
        overflow:document.documentElement.scrollWidth-innerWidth,
        stageOverflow:c.parentNode.scrollHeight-c.parentNode.clientHeight
      }));
      assert.ok(dims.bottom<=0 && dims.bottom>=-14 && dims.overflow<=0 && dims.stageOverflow<=1, JSON.stringify(dims));
    };
    await checkFit();
    await shot('ready');
    // A skin banner can shift the entire article without resizing the heading or viewport.
    for (const top of ['80px','']) {
      await page.locator('main').evaluate((el,value)=>{el.style.paddingTop=value;},top);
      await page.waitForFunction(()=>{
        const root=document.querySelector('#td2-tier-range');
        return parseInt(root.style.getPropertyValue('--td2-calculator-top'))===Math.ceil(root.getBoundingClientRect().top+scrollY);
      });
      await checkFit();
    }
    const before = await page.evaluate(()=>trace.draws);
    await page.waitForTimeout(180);
    assert.equal(await page.evaluate(()=>trace.draws),before);
    assert.equal(await page.evaluate(()=>trace.textures),1);
    assert.equal(await page.evaluate(()=>trace.programs),1);
    assert.equal(await page.evaluate(()=>trace.frames*2),before);
    await page.setViewportSize({width:1280,height:720});
    await checkFit();
    await shot('compact');
    await page.setViewportSize({width:1360,height:840});
    await actions.getByRole('button',{name:'复制链接'}).click();
    assert.equal(await page.evaluate(()=>window.copiedLink),base+'/p/2000');
    const gain = page.locator('.tr-gain input'), hide = page.locator('.tr-hide input');
    const mode = name => page.locator('[data-talent="'+name+'"]').click();
    const order = () => page.locator('.tr-order b').allTextContents();
    const orderLow = ['3 阶','2 阶','1 阶'], orderHigh = [...orderLow].reverse();
    assert.deepEqual(await order(),orderLow);
    assert.equal(await hide.isChecked(),false);
    assert.deepEqual(await gain.evaluate(n=>[n.type,n.min,n.max,n.step]),['number','0.1','5','0.1']);
    for (const [value,expected] of [['0','0.1'],['9','5.0']]) {
      await gain.fill(value);
      await gain.blur();
      assert.equal(await gain.inputValue(),expected);
    }
    await gain.fill('2.3');
    await gain.blur();
    await click('mute');
    assert.equal(await page.locator('.tr-mute').getAttribute('aria-pressed'),'true');
    await canvas.click();
    await state('playing');
    assert.equal(await canvas.evaluate(c=>document.pointerLockElement===c),true);
    assert.equal(await page.locator('.tr-help').isVisible(),true);
    assert.equal(await text('help'),'Esc 暂停');
    const old = await page.evaluate(()=>trace.camera);
    await page.mouse.move(715,435);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForFunction(a=>trace.camera[0]!==a,old[0]);
    assert.ok([10,-5,-1].includes(+await text('score')));
    await page.keyboard.press('Escape');
    await state('paused');
    assert.equal(await page.locator('.tr-help').isVisible(),false);
    const frozen = await text('time');
    await page.clock.fastForward(3000);
    assert.equal(await text('time'),frozen);
    await click('guide');
    assert.deepEqual(await page.locator('.tr-sheet b').allTextContents(),orderHigh);
    assert.equal(await page.locator('.tr-shade').isVisible(),true);
    await shot('guide');
    await click('guide');
    await page.evaluate(()=>{
      HTMLCanvasElement.prototype.requestPointerLock = () => {
        document.dispatchEvent(new Event('pointerlockerror'));
      };
    });
    await click('start');
    await state('paused');
    assert.equal(await text('hint'),'请稍等片刻再点击继续');
    await page.clock.fastForward(2000);
    assert.equal(await text('time'),frozen);
    await shot('cooldown');
    await page.evaluate(()=>{
      HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new Error('cooldown'));
    });
    await click('restart');
    async function checkReady() {
      await state('ready');
      await page.waitForFunction(()=>document.pointerLockElement===null);
      assert.equal(await text('start'),'点击靶场开始');
      assert.equal(await text('score'),'0');
      await page.clock.fastForward(2500);
      assert.equal(await text('time'),'01:00');
      await state('ready');
    }
    await checkReady();
    await click('start');
    await state('paused');
    assert.equal(await text('hint'),'请稍等片刻再点击继续');
    assert.equal(await text('time'),'01:00');
    await page.evaluate(()=>{ delete HTMLCanvasElement.prototype.requestPointerLock; });
    await click('start');
    await state('playing');
    assert.equal(await canvas.evaluate(c=>document.pointerLockElement===c),true);
    // A pointer-locked cursor cannot normally reach the toolbar. Activate the real button directly.
    await page.locator('.tr-restart').evaluate(button=>button.click());
    await checkReady();
    await page.reload();
    await state('ready');
    assert.equal(await gain.inputValue(),'2.3');

    const groups = JSON.parse(/^const catalog = (.+);$/m.exec(resource(script))[1]);
    const cards = Object.values(groups).flatMap(g=>g.views.map(()=>({tier:g.tier,name:g.name})));
    async function points() {
      // Invert our observed draw data: one body and, when enabled, one glyph per board.
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      const targets = await canvas.evaluate((c,cards)=>{
        const {vertices:v, camera:[,,sin,cos],lens:[sx,sy,eye]}=trace;
        const rect=c.getBoundingClientRect(), result=[];
        const hidden = document.querySelector('.tr-hide input').checked;
        const stride = hidden ? 54 : 108;
        function point(i, height) {
          const x=(v[i]+v[i+9])/2, z=(v[i+2]+v[i+11])/2;
          const y=(1-height)*v[i+1]+height*v[i+19]-eye, depth=z*cos+y*sin;
          return {x:rect.left+rect.width*(1+x*sx/depth)/2,
            y:rect.top+rect.height*(1-(y*cos-z*sin)*sy/depth)/2};
        }
        for(let i=0;i<v.length;i+=stride) {
          const tile=Math.floor(v[i+3]*6)+6*Math.floor(v[i+4]*(4*228+68)/228);
          result.push({...cards[tile],...point(i,.62),glyph:hidden ? null : point(i+54,.5)});
        }
        return result;
      },cards);
      assert.ok(targets.length>=6 && targets.length<=8);
      assert.deepEqual(new Set(targets.map(p=>p.tier)),new Set([1,2,3]));
      return targets;
    }
    const fire = ({x,y})=>page.mouse.click(x,y);
    const end = async () => {
      await page.clock.fastForward(60000);
      await state('ended');
      assert.equal(await text('time'),'00:00');
      assert.equal(await page.locator('.tr-result').isVisible(),true);
    };
    // Both capability branches run the same shipped page, without manual mode controls.
    await page.addInitScript(()=>{
      if (location.search === '?unsupported') {
        HTMLCanvasElement.prototype.requestPointerLock = undefined;
      }
      if (location.search === '?coarse') {
        const query = window.matchMedia.bind(window);
        window.matchMedia = name=>name==='(pointer: coarse)' ? {matches:true} : query(name);
      }
    });
    await page.goto(base+'/wiki/'+title+'?unsupported');
    await state('ready');
    assert.equal(await gain.isVisible(),false);
    await click('start');
    await state('playing');
    assert.equal(await hide.isDisabled(),true);
    const wave=(await points()).sort((a,b)=>b.tier-a.tier);
    const still = await page.evaluate(()=>trace.draws);
    await page.clock.fastForward(1250);
    assert.equal(await text('time'),'00:59');
    assert.equal(await page.evaluate(()=>trace.draws),still);
    const wrong=wave.at(-1);
    await fire(wrong);
    assert.equal(await text('score'),'-5');
    assert.match(await text('feedback'),/仍有 3 阶/);
    await shot('wrong-tier');
    await fire(wrong);
    await fire(wave[0].glyph);
    assert.equal(await text('score'),'-11');
    await canvas.click({position:{x:10,y:90}});
    assert.equal(await text('errors'),'2');
    assert.equal(await text('score'),'-12');
    for (const [i,pt] of wave.entries()) {
      await fire(pt);
      assert.equal(+await text('hits'),i+1,JSON.stringify(pt));
    }
    const total=wave.length*10-12;
    const accuracy=Math.round(100*wave.length/(wave.length+4))+'%';
    assert.equal(+await text('score'),total);
    assert.equal(await text('accuracy'),accuracy);
    await page.waitForFunction(()=>document.querySelector('.tr-current')?.textContent==='3 阶');
    await page.waitForTimeout(200);
    await shot('wave');
    await end();
    assert.equal(await text('mode'),'制胜 · 显示图标');
    assert.equal(await text('final-misses'),'2');
    assert.equal(await text('final-errors'),'2');
    assert.equal(+await text('final-hits'),wave.length);
    assert.equal(await text('final-accuracy'),accuracy);
    const arc=await page.locator('.tr-rate').evaluate(el=>parseFloat(el.style.getPropertyValue('--correct')));
    assert.equal(Math.round(arc)+'%',accuracy);
    assert.equal(await page.locator('.tr-mode img').getAttribute('src'),await icons.first().getAttribute('src'));
    assert.equal(+await text('total b'),total);
    assert.equal(await page.locator('.tr-total strong').isVisible(),true);
    assert.equal(await page.locator('.tr-list canvas').count(),1);
    assert.equal(await text('list'),wrong.name+wrong.tier+' 阶误击 2 次');
    await shot('ended');
    await click('again');
    await state('playing');
    assert.equal(await text('score'),'0');
    await end();
    assert.equal(await text('list'),'零误判');
    assert.equal(await page.locator('.tr-total strong').isVisible(),false);
    await page.goto(base+'/wiki/'+title+'?coarse');
    await state('ready');
    assert.equal(+await text('best'),total);
    assert.equal(await gain.isVisible(),false);
    const shown = await points();
    await hide.check();
    assert.deepEqual(await points(),shown.map(p=>({...p,glyph:null})));
    await hide.uncheck();
    await mode('shroud');
    assert.deepEqual(await order(),orderHigh);
    assert.equal(await text('best'),'0');
    await click('start');
    await state('playing');
    const reverse=(await points()).sort((a,b)=>a.tier-b.tier);
    await fire(reverse.at(-1));
    assert.equal(await text('score'),'-5');
    assert.match(await text('feedback'),/仍有 1 阶/);
    for (const pt of reverse) await fire(pt);
    assert.equal(+await text('hits'),reverse.length);
    await end();
    const high=reverse.length*10-5;
    assert.equal(+await text('best'),high);
    for (const [talent,count] of [['shroud',1],['overdogs',2]]) {
      await mode(talent);
      if (!await hide.isChecked()) await hide.check();
      assert.equal(await text('best'),'0');
      await click('start');
      await state('playing');
      const boards=(await points()).sort((a,b)=>talent==='shroud' ? a.tier-b.tier : b.tier-a.tier);
      if (count===1) await shot('hidden');
      for (const pt of boards.slice(0,count)) await fire(pt);
      await end();
      assert.equal(await text('mode'),(count===1?'裹尸布':'制胜')+' · 隐藏图标');
      assert.equal(await text('list'),'零误判');
      assert.equal(+await text('best'),count*10);
      if (count===1) await shot('perfect');
    }
    await page.reload();
    await state('ready');
    assert.equal(+await text('best'),total);
    await hide.check();
    assert.equal(await text('best'),'20');
    await mode('shroud');
    assert.equal(await text('best'),'10');
    await hide.uncheck();
    assert.equal(+await text('best'),high);
    await canvas.evaluate(c=>c.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));
    await retry.waitFor();
    assert.equal(await tools.locator('.tr-restart').count(),0);
    await retry.click();
    await checkReady();
    assert.equal(await tools.locator('.tr-restart').count(),1);
    assert.deepEqual(errors,[]);
    console.log('Tier range OK', {targets:wave.length, records:[total,high,10,20], images:requested.size, gadgets:[...gadgets]});
  } finally {
    await browser.close();
  }
}
run().catch(error=>{console.error(error); process.exitCode=1;});
