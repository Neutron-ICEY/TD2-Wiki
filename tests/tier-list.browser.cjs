'use strict';
// node tests/tier-list.browser.cjs <tools.verify output> [new screenshot directory]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {launchChrome} = require('../tools/chrome.cjs');
const {expandPageSummary} = require('../tools/page-summary.cjs');
const {watchSummary, checkSummary} = require('./page-summary.cjs');
const dir = path.resolve(process.argv[2]);
const shots = process.argv[3];
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
const plan = JSON.parse(read('frontend/resource-plan.json'));
const entries = JSON.parse(read('publish/manifest.json')).entries;
const assets = new Map(entries.filter(e => e.kind === 'assets').map(e => [e.title.slice(5), e.file]));
const source = title => read('publish/' + entries.find(e => e.title === title).file);
const resources = new Map(plan.filter(e => e.title.startsWith('Gadget:TD2Reader') || e.title === 'Gadget:TD2TierList.js')
  .map(e => [e.title, read('frontend/' + e.file)]));
const title = entries.find(e => e.id === 'site-tier-list').title;
assert.equal(title, '娱乐/从夯到拉');
const body = expandPageSummary(source(title), source).replace(/__[A-Z_]+__/g, '')
  .replace('{{#html:TD2排名样式|{} }}', source('Html:TD2排名样式'))
  .replace('{{TD2边框角节点}}', source('模板:TD2边框角节点').split('<includeonly>')[1].split('</includeonly>')[0]);
const skin = fs.readFileSync(path.join(__dirname, '../tools/equipment/preview-skin.css'), 'utf8');
const origin = 'http://127.0.0.1';
const pageHtml = show => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <script>document.documentElement.classList.add('client-js')</script>
  <style>${skin}\n${source('MediaWiki:Common.css')}\n${resources.get('Gadget:TD2Reader.css')}
  body{background:#191919;margin:0;color:white}main{margin:auto;width:94%;padding-top:24px}</style>
  <body class="ns-0 ns-subject action-view">
  <header hidden id="skin-root" style="position:fixed;inset:0 0 auto;height:50px;z-index:99"></header>
  <div hidden class="skin-subnav" style="position:fixed;inset:50px 0 auto;height:50px;z-index:98"></div>
  <main id="wiki-body">
  <header id="firstHeading" class="page-header"><h1>${show ? title : '普通页面'}</h1></header>
  <div id="mw-content-text"><div class="mw-parser-output">
  ${show ? body : ''}</div></div></main><script>
  window.mw={config:{get:k=>({wgPageName:${JSON.stringify(show ? title : '普通页面')},wgArticleId:2579,wgAction:'view',wgNamespaceNumber:0,wgUserGroups:[]})[k]},
    util:{getUrl:(name,args)=>'/wiki/'+name+(args?'?'+new URLSearchParams(args):'')},
    loader:{using:()=>Promise.resolve(),getScript:url=>new Promise((resolve,reject)=>{
      const s=document.createElement('script');s.src=url;s.onload=resolve;s.onerror=reject;document.head.append(s);
    })}};
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedLink=text;},write:async items=>{
    if(window.deny) throw Error('denied');
    const png=await items[0].getType('image/png');
    window.copied=[png.type,png.size];
  }}});
  </script><script src="/wiki/Gadget:TD2Reader.js"></script>`;

async function checkLayout(page, wrapped=false) {
  const geometry = await page.locator('#td2-tier').evaluate(root => {
    const middle = el => {const r = el.getBoundingClientRect(); return r.top + r.height/2;};
    const heads = [...root.querySelectorAll('.ranking .tl-bar h2, .pool .tl-bar h2')];
    const x = heads[0].getBoundingClientRect().left;
    const board = root.querySelector('.board'), shelf = root.querySelector('.shelf');
    const edge = el => {
      const line = getComputedStyle(el, '::after'), box = getComputedStyle(el);
      return [parseFloat(line.left)+parseFloat(box.borderLeftWidth), parseFloat(line.right)+parseFloat(box.borderRightWidth)];
    };
    return {
      top: root.querySelector('.tl-tabs').getBoundingClientRect().top-root.getBoundingClientRect().top,
      ends: heads.map(h=>edge(h.closest('.tl-bar'))),
      bottom: board.getBoundingClientRect().bottom+scrollY-innerHeight,
      poolGap: root.querySelector('.pool').getBoundingClientRect().top-board.getBoundingClientRect().bottom,
      poolWidth: root.querySelector('.pool').clientWidth-board.clientWidth,
      desktop: innerWidth>=960, boardOverflow: board.lastElementChild.getBoundingClientRect().bottom-board.getBoundingClientRect().bottom,
      buffer: [getComputedStyle(shelf).paddingLeft,getComputedStyle(shelf).marginLeft],
      pageOverflow: document.documentElement.scrollWidth-innerWidth,
      offsets: heads.map(h => h.getBoundingClientRect().left-x),
      padding: heads.map(h => getComputedStyle(h).paddingTop),
      amountOffset: middle(heads[1])-middle(root.querySelector('.amount')),
      groups: [...root.querySelectorAll('.family')].map(group=>{
        const name = group.querySelector('b'), button = group.querySelector('button').getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(name);
        return [name.getBoundingClientRect().left-x,button.left-range.getBoundingClientRect().right,button.left,button.width];
      }),
      ranks: [...root.querySelectorAll('.lane .tier')].map(el => {
        const {width,height} = el.getBoundingClientRect(), slots = el.parentNode.querySelector('.slots');
        return {width,height,slotHeight:slots.getBoundingClientRect().height,offset:middle(el)-middle(slots)};
      }),
      overflow: root.scrollWidth-root.clientWidth
    };
  });
  assert.deepEqual(geometry.padding,['0px','0px']);
  assert.ok(geometry.poolGap>0 && geometry.poolWidth===0, '待排区应在五档下方且与排名区等宽');
  assert.ok(Math.abs(geometry.amountOffset)<1 && Math.abs(geometry.offsets[0]-geometry.offsets[1])<1);
  if (geometry.desktop) {
    assert.ok(geometry.bottom<=0, JSON.stringify(geometry));
    assert.ok(geometry.boardOverflow<=1, JSON.stringify(geometry));
  }
  assert.equal(geometry.groups.length,3);
  for (const [x,gap,left,w] of geometry.groups) {
    assert.ok(Math.abs(x)<1 && gap>=12 && gap<=16, JSON.stringify(geometry.groups));
    assert.deepEqual([left,w],geometry.groups[0].slice(2));
  }
  assert.equal(geometry.ranks.length,5);
  for (const [index,r] of geometry.ranks.entries()) {
    assert.ok(r.width > 0 && Math.abs(r.width-r.height)<0.1 && Math.abs(r.offset)<1,JSON.stringify(r));
    if (wrapped && !index) assert.ok(r.slotHeight>r.height);
    else assert.ok(Math.abs(r.slotHeight-r.height)<=1,JSON.stringify(r));
  }
  assert.equal(geometry.top,0);
  for (const ends of geometry.ends) assert.deepEqual(ends,[-1.5,-1.5]);
  assert.deepEqual(geometry.buffer,['2px','-2px']);
  assert.ok(geometry.pageOverflow<=0);
  // scrollWidth 按整数像素记录，包含外扩 1.5px 的角点与滚动区缓冲。
  assert.ok(geometry.overflow<=2, 'overflow '+geometry.overflow);
}

async function checkPng(page) {
  const squares = await page.locator('dialog[open] img[src]').evaluate(async img => {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const color = (x,y) => pixels.slice((y*canvas.width+x)*4,(y*canvas.width+x)*4+3).join(',');
    return [...document.querySelectorAll('.lane .tier')].map(tier => {
      const tone = getComputedStyle(tier).backgroundColor.match(/\d+/g).join(',');
      const ys = Array.from({length:canvas.height},(_,y)=>y).filter(y=>color(60,y)===tone);
      const xs = Array.from({length:canvas.width},(_,x)=>x).filter(x=>color(x,ys[0]+8)===tone);
      return [xs.at(-1)-xs[0]+1, ys.at(-1)-ys[0]+1];
    });
  });
  for (const [width,height] of squares) assert.ok(width>0 && width===height,JSON.stringify(squares));
}

async function checkDragLifecycle(page,shot) {
  const weapons = page.locator('.category', {hasText:'常规武器'});
  await weapons.click();
  await page.locator('.shelf .tile').evaluateAll(tiles => {
    localStorage.setItem('td2-tier:v1:武器-normal',JSON.stringify([tiles.slice(0,80).map(t=>t.dataset.id)]));
  });
  await page.reload();
  await weapons.click();
  const cards = page.locator('.board .tile');
  assert.equal(await cards.count(),80);
  await page.evaluate(() => {
    window.painted=[];
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function (image,...args) {
      if (args.length===8) window.painted.push(image.src);
      return draw.call(this,image,...args);
    };
  });
  await page.locator('.preview').click();
  await page.locator('dialog[open] img').evaluate(img=>img.decode());
  assert.deepEqual(await page.evaluate(()=>window.painted),await cards.locator('img').evaluateAll(images=>images.map(img=>img.src)));
  assert(await page.locator('dialog[open] img').evaluate(async img=>{
    const root=img.closest('#td2-tier'), mark=document.createComment('');
    const url=img.src, revoke=URL.revokeObjectURL;
    let released=false;
    URL.revokeObjectURL=value=>{ if (value===url) released=true; revoke(value); };
    root.replaceWith(mark);
    await new Promise(requestAnimationFrame);
    URL.revokeObjectURL=revoke;
    mark.replaceWith(root);
    return released && !img.hasAttribute('src');
  }));
  await weapons.click();

  await page.evaluate(()=>{
    window.scrollTo(0,0);
    document.addEventListener('pointerdown',e=>{window.testPointer=e.pointerId;},{once:true});
  });
  await cards.first().hover();
  await page.mouse.down();
  await cards.nth(2).hover();
  const reads=await cards.nth(5).evaluate(async tile=>{
    const rect=tile.getBoundingClientRect();
    const target={pointerId:window.testPointer,clientX:rect.left+3,clientY:rect.top+15};
    let total=0;
    const measure=Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect=function() {
      if (this.matches('.slots .tile')) total++;
      return measure.call(this);
    };
    for(let i=0;i<100;i++) dispatchEvent(new PointerEvent('pointermove',target));
    const immediate=total;
    await new Promise(requestAnimationFrame);
    Element.prototype.getBoundingClientRect=measure;
    return [immediate,total];
  });
  assert.deepEqual(reads,[0,6]);
  await shot('drag');
  await page.evaluate(()=>{
    const scroll=window.scrollBy;
    window.scrollCalls=0;
    window.scrollBy=(...args)=>{ window.scrollCalls++; scroll(...args); };
  });
  await page.mouse.move(600, page.viewportSize().height-2);
  await page.waitForFunction(()=>window.scrollCalls>2 && scrollY>0);
  const stopped=await page.locator('#td2-tier').evaluate(async (old,html)=>{
    const markup=document.createElement('template');
    markup.innerHTML=html;
    old.replaceWith(markup.content.querySelector('#td2-tier'));
    const calls=window.scrollCalls;
    for (let i=0;i<5;i++) await new Promise(requestAnimationFrame);
    return calls===window.scrollCalls && !old.querySelector('.moving,.ghost,.cursor,.over');
  },body);
  assert(stopped);
  await page.mouse.up();
  await page.locator('.shelf .tile').first().waitFor();
  const timers=await page.locator('#td2-tier').evaluate(async root=>{
    const pending=new Map(), start=window.setTimeout, stop=window.clearTimeout;
    window.setTimeout=(fn,ms,...rest)=>{
      const id=start(fn,ms,...rest);
      if (ms===2300 || ms===260) pending.set(id,ms);
      return id;
    };
    window.clearTimeout=id=>{ pending.delete(id); stop(id); };
    root.querySelector('.reset').click();
    root.querySelector('.shelf .tile').dispatchEvent(new PointerEvent('pointerdown',{
      pointerType:'touch',pointerId:42,isPrimary:true,bubbles:true
    }));
    const before=[...pending.values()];
    const mark=document.createComment('');
    root.replaceWith(mark);
    await new Promise(requestAnimationFrame);
    window.setTimeout=start;
    window.clearTimeout=stop;
    mark.replaceWith(root);
    return [before,[...pending.values()]];
  });
  assert.deepEqual(timers,[[2300,260],[]]);
  await page.locator('.shelf').waitFor();
  assert.equal(await page.locator('.category').count(),9);
  await page.locator('.shelf .tile').first().dragTo(page.locator('.lane .slots').nth(1));
  assert.equal(await page.locator('.lane').nth(1).locator('.tile').count(),1);
}

async function run() {
  if (shots) fs.mkdirSync(shots);
  const browser = await launchChrome({chromiumSandbox: true});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1080}, hasTouch:true, serviceWorkers:'block'});
    await watchSummary(page);
    page.setDefaultTimeout(6000);
    const errors = [];
    let loads = 0;
    let delivery = 'failure', release;
    const delayed = new Promise(resolve => {release=resolve;});
    await page.addInitScript(()=>{
      window.loadingEvents = [];
      document.addEventListener('animationstart',event=>{
        if (event.animationName==='td2-tier-ready') window.loadingEvents.push(event.timeStamp);
      });
      const print = CanvasRenderingContext2D.prototype.fillText;
      window.printed = [];
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        window.printed.push(args[0]);
        return print.apply(this,args);
      };
    });
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const pathname = decodeURIComponent(url.pathname);
      if (['/ordinary','/wiki/'+title].includes(pathname))
        return route.fulfill({contentType:'text/html;charset=utf-8', body:pageHtml(pathname === '/wiki/'+title)});
      const resource = pathname.slice('/wiki/'.length);
      if (resource === 'Gadget:TD2TierList.js') {
        assert.equal(url.searchParams.get('action'), 'raw');
        assert.equal(url.searchParams.get('ctype'), 'text/javascript');
        loads++;
        if (delivery === 'failure') return route.abort();
        if (delivery === 'slow') await delayed;
      }
      if (resources.has(resource)) return route.fulfill({contentType:'text/javascript;charset=utf-8', body:resources.get(resource)});
      const file = assets.get(resource.replace(/^Special:FilePath\//, ''));
      if (file) return route.fulfill({path:path.join(dir, 'publish', file)});
      return route.abort();
    });
    const shot = async name => {
      if (shots) await page.screenshot({path:path.join(shots, name+'.png'), animations:name==='loading'?'allow':'disabled'});
    };
    await page.goto(origin+'/ordinary');
    assert.equal(loads, 0);
    const loading = page.locator('.td2-tier-loading');
    const url = origin+'/wiki/'+title;
    await page.goto(url);
    await page.getByRole('alert').getByText('排名加载失败，请稍后再试一次。').waitFor();
    assert.equal(await loading.count(),0);
    delivery='slow';
    await page.getByRole('button',{name:'重试'}).click();
    const sweep = loading.locator('.td2-nl-sweep');
    await sweep.waitFor({state:'attached'});
    assert.equal(await loading.evaluate(e=>getComputedStyle(e).animationDelay),'0.2s');
    await sweep.waitFor({state:'visible'});
    await page.waitForFunction(()=>window.loadingEvents.length>=1);
    assert.ok((await sweep.evaluate(e=>getComputedStyle(e).animationName)).includes('td2-sweep-360'));
    assert.ok(await page.evaluate(()=>getComputedStyle(document.body,'::before').backgroundImage.includes('radial-gradient')));
    await shot('loading');
    release();
    await page.locator('.shelf .tile').first().waitFor();
    assert.equal(await loading.count(),0);
    delivery='fast';
    loads = 0;
    await page.goto(origin+'/wiki/'+title);
    const tile = page.locator('.shelf .tile').first();
    await tile.waitFor();
    await checkSummary(page, '#td2-tier', pageHtml(true));
    assert.deepEqual(await page.evaluate(()=>window.loadingEvents),[]);
    assert.deepEqual(await page.locator('h1').allTextContents(), ['从夯到拉']);
    await page.evaluate(() => document._td2BrandSetsRuntime.init(document));
    assert.deepEqual(await page.locator('#firstHeading > #td2-page-actions button').allTextContents(), ['复制链接']);
    assert.deepEqual(await page.locator('.ranking .tl-actions button:visible').allTextContents(), ['撤销','重置','预览','复制图片']);
    assert.equal(await page.locator('#firstHeading > .td2-page-heading-rule').count(),1);
    assert.equal(loads, 1);
    assert.equal(await loading.count(),0);
    assert.equal(await page.locator('.tl-progress').count(),0);
    const link = page.getByRole('button',{name:'复制链接',exact:true});
    assert.equal(await link.count(),1);
    await checkLayout(page);
    await page.setViewportSize({width:1280,height:720});
    await checkLayout(page);
    await shot('compact');
    await page.setViewportSize({width:970,height:720});
    await page.locator('main').evaluate(el=>{el.style.paddingTop='80px';});
    await page.waitForFunction(()=>parseInt(document.querySelector('#td2-tier').style.getPropertyValue('--td2-calculator-top'))>=200);
    await checkLayout(page);
    await page.locator('main').evaluate(el=>{el.style.paddingTop='';});
    await page.setViewportSize({width:1440,height:1080});
    await page.waitForFunction(()=>parseInt(document.querySelector('#td2-tier').style.getPropertyValue('--td2-calculator-top'))<200);
    await link.waitFor();
    await shot('overview');
    await link.click();
    assert.equal(await page.evaluate(()=>window.copiedLink),origin+'/p/2579');
    const categories = page.locator('#td2-tier .category');
    assert.equal(await categories.count(), 9);
    const counts = [];
    for (const category of await categories.all()) {
      await category.click();
      const images = page.locator('.shelf .tile img');
      assert(await images.evaluateAll(list => list.every(img => img.loading==='lazy')));
      await images.evaluateAll(async list => {
        for (let i=0;i<list.length;i+=5) {
          list[i].scrollIntoView({block:'center'});
          await Promise.all(list.slice(i,i+5).map(img=>img.decode()));
        }
      });
      counts.push(await images.count());
      assert.ok(counts.at(-1) > 0);
      const box = await tile.boundingBox();
      assert.ok(Math.abs(box.width - box.height) < 1);
    }
    console.log('Loaded', counts);
    assert.equal(loads, 1);
    assert.equal(await loading.count(),0);
    assert.deepEqual(await page.evaluate(()=>window.loadingEvents),[]);
    const first = page.locator('button.tier').first(), editor = page.locator('textarea.tier-edit');
    const rename = async (name,key,index=0) => {
      await page.locator('button.tier').nth(index).click();
      assert.match(await page.locator('.guide').innerText(), /留空后按回车恢复默认名称/);
      if (name==='超强') await shot('rename');
      await editor.fill(name);
      if (key) await editor.press(key);
      else await page.locator('.ranking h2').click();
    };
    await rename('超强','Enter');
    await rename('取消改动','Escape');
    assert.equal(await first.textContent(),'超强');
    await rename('   ');
    assert.equal(await first.textContent(),'超强');
    await rename('临时名称','Enter',3);
    await rename('   ','Enter',3);
    assert.equal(await page.locator('button.tier').nth(3).textContent(),'NPC');
    await rename('','Escape');
    assert.equal(await first.textContent(),'超强');
    await rename('','Enter');
    assert.equal(await first.textContent(),'夯');
    await rename('我的排名');
    assert.equal(await first.textContent(),'我的排名');
    assert.ok(await page.locator('.undo').isDisabled());
    await tile.click();
    await page.locator('.tier').first().click();
    assert.equal(await editor.count(),0);
    assert.ok((await page.locator('.sr').textContent()).includes('我的排名'));
    await page.locator('.board .tile').click();
    await page.locator('button.tier').nth(1).click();
    assert.equal(await page.locator('.lane').nth(1).locator('.tile').count(),1);
    await page.locator('.undo').click();
    await page.locator('.preview').click();
    await checkPng(page);
    assert.ok(await page.evaluate(()=>window.printed.includes('从夯到拉')));
    assert.ok(await page.evaluate(()=>window.printed.includes('我的排名')));
    assert.ok(await page.evaluate(()=>!window.printed.some(s=>s.startsWith('已排 '))));
    const preview = page.locator('dialog[open]');
    const checkClosed = async () => {
      await page.locator('dialog').waitFor({state:'hidden'});
      await page.locator('dialog img[src]').waitFor({state:'detached'});
    };
    const box = await preview.boundingBox();
    const x = box.x + box.width/2, y = box.y + box.height/2;
    await page.mouse.click(x,y);
    await page.mouse.wheel(0,180);
    await page.waitForFunction(()=>document.querySelector('dialog .paper').scrollTop>0);
    await page.mouse.click(box.x+5,y);
    await page.mouse.down();
    await page.mouse.move(box.x/2,y,{steps:4});
    await page.mouse.up();
    assert.ok(await preview.isVisible());
    await page.mouse.click(box.x/2,y);
    await checkClosed();
    assert.equal(await page.locator('.board .tile').count(),1);
    await page.locator('.preview').click();
    await preview.waitFor();
    await page.keyboard.press('Escape');
    await checkClosed();
    await page.locator('.preview').click();
    await page.locator('.tl-close').click();
    await checkClosed();
    await categories.first().click();
    assert.equal(await first.textContent(),'我的排名');
    const search = page.locator('#td2-tier input');
    for (const q of ['戈兰装备有限公司','戈兰','gelan','glzb']) {
      await search.fill(q);
      assert.equal(await tile.textContent(), '戈兰');
    }
    await search.fill('');
    await tile.click();
    const lanes = page.locator('.lane');
    await lanes.nth(0).locator('.tier').click();
    assert.equal(await page.locator('.amount').textContent(),'37');
    await page.locator('.reset').click();
    assert.equal(await page.locator('.tl-toast').textContent(),'已重置品牌排名');
    await page.locator('.undo').click();
    assert.equal(await page.locator('.amount').textContent(),'37');
    await tile.hover();
    await page.mouse.down();
    await first.hover();
    await page.locator('.guide', {hasText:'我的排名'}).waitFor();
    assert.match(await page.locator('.guide').innerText(), /我的排名/);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await tile.dragTo(lanes.nth(1).locator('.slots'));
    assert.equal(await page.locator('.board .tile').count(), 2);
    await tile.click();
    const empty = lanes.nth(2);
    await empty.hover();
    assert.ok(await empty.evaluate(row => {
      const area = row.querySelector('.slots');
      return area.clientHeight === row.clientHeight && getComputedStyle(area).boxShadow !== 'none';
    }));
    await shot('placement');
    await page.keyboard.press('Escape');
    await page.locator('.undo').click();
    await page.reload();
    await page.locator('.board .tile').waitFor();
    assert.equal(await first.textContent(),'夯');
    assert.equal(await page.locator('.board .tile').count(), 1);
    await categories.last().click();
    assert.equal(await page.locator('.board .tile').count(), 1);
    await page.locator('.board .tile').dragTo(page.locator('.shelf'));
    assert.equal(await page.locator('.board .tile').count(), 0);
    await categories.nth(5).click();
    await rename('分享档','Enter');
    await tile.click();
    await page.locator('.tier').first().click();
    await page.locator('.ranking .copy').click();
    await page.waitForFunction(() => window.copied);
    const [mime, bytes] = await page.evaluate(() => window.copied);
    assert.ok(await page.evaluate(()=>window.printed.includes('分享档')));
    assert.ok(await page.evaluate(()=>!window.printed.some(s=>s.startsWith('已排 '))));
    assert.equal(mime, 'image/png');
    assert.ok(bytes > 0);
    await page.locator('.tl-toast').waitFor({state:'hidden'});
    await page.evaluate(() => {window.deny=true;});
    await page.locator('.ranking .copy').click();
    await page.locator('dialog .fallback').waitFor();
    await page.locator('dialog img').evaluate(img => img.decode());
    await shot('copy-fallback');
    await page.mouse.click(5,5);
    await checkClosed();
    await page.setViewportSize({width:390,height:844});
    await page.locator('.reset').click();
    await page.locator('.undo').click();
    assert.equal(await page.locator('.board .tile').count(), 1);
    await checkLayout(page);
    await page.locator('.tl-toast').waitFor({state:'hidden'});
    await shot('mobile');
    await page.setViewportSize({width:320,height:760});
    await rename('这是一个特别长的档位名称测试','Enter');
    assert.ok(await first.evaluate(e=>e.scrollHeight<=e.clientHeight && e.scrollWidth<=e.clientWidth));
    await checkLayout(page);
    for (let i=0;i<7;i++) {
      await tile.click();
      await lanes.first().locator('.tier').click();
    }
    await checkLayout(page,true);
    await page.locator('.preview').click();
    await checkPng(page);
    await page.touchscreen.tap(5,5);
    await checkClosed();
    // 灰机顶栏始终固定，二级导航在滚动时收起，两个高度可独立变化。
    await page.setViewportSize({width:1280,height:720});
    await page.evaluate(()=>{
      document.querySelector('#skin-root').hidden=false;
      document.querySelector('.skin-subnav').hidden=false;
      window.scrollTo(0,document.querySelector('.ranking').getBoundingClientRect().top+scrollY+20);
    });
    for (const [top,expected] of [[50,100],[0,50]]) {
      await page.locator('.skin-subnav').evaluate((el,t)=>{el.style.top=t+'px';window.scrollBy(0,12);},top);
      await page.waitForFunction(y=>Math.abs(document.querySelector('.ranking .tl-bar').getBoundingClientRect().top-y)<1,expected);
      assert.ok(await page.locator('.ranking .preview').evaluate(button=>{
        const r=button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      }));
    }
    await checkDragLifecycle(page,shot);
    assert.deepEqual(errors, []);
    console.log('Tier list passed', browser.version());
  } finally { await browser.close(); }
}
run().catch(err => { console.error(err); process.exitCode=1; });
