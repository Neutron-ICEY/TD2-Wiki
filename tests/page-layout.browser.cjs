'use strict';
// node tests/page-layout.browser.cjs dist/<preview>/pages dist/<simulator> [dist/<screenshots>]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {launchChrome} = require('../tools/chrome.cjs');
const {preview} = require('../tools/damage_simulator/huiji/preview.cjs');
const {watchSummary, checkSummary} = require('./page-summary.cjs');

const pulse = 'skill-family-d165bd135b7557f20001cecd33a2a42b';
const calculators = {simulator: '/tool', 'threat-calculator': '/threat'};
const samples = {
  'brand-providence': '.a-hero', 'gearset-ortiz': '.a-hero', 'exotic-coyote': '.a-hero',
  'weapon-acs12': '.a-hero', [pulse]: '.td2-skills h2', 'skill-index': '.td2-navbox-heading',
  'hub-calculators': '.td2-hub-list li', guide: '.td2-callout', 'threat-guide': '.td2-callout', copyright: '.mw-parser-output > p',
  'crafting-acquisition': '.mw-parser-output > h2', prototype: '.td2-article > p',
  threat: '.mw-parser-output > .td2-callout', simulator: '.hud-header', 'threat-calculator': '.hud-header'
};

function measure(first) {
  const rect = e => e.getBoundingClientRect();
  const visible = selector => [...document.querySelectorAll(selector)].filter(e =>
    e.checkVisibility({visibilityProperty:true}) && rect(e).width && rect(e).height && !e.closest('.td2-inspector-anchor'));
  const errors = [];
  function check(ok, message) {
    if (!ok && errors.length < 10) errors.push(message);
  }
  const near = (a,b) => Math.abs(a-b) < .05;
  const rule = document.querySelector('.td2-page-heading-rule');
  const lead = document.querySelector(first);
  const gap = rect(lead).top - rect(rule).bottom;
  check(near(gap,18),first+' top gap '+gap);
  check(getComputedStyle(rule.parentElement,'::after').content==='none','duplicate heading rule');
  check(document.documentElement.scrollWidth <= innerWidth,'page overflow');
  check(near(rect(lead).left,rect(rule).left) && near(rect(lead).right,rect(rule).right),first+' width');
  for (const e of visible('#td2-page-actions > button,.td2-skill-family,.build-tab:first-child,.pane-loadout > * > .hud-section:first-child')) {
    check(near(rect(e).left,rect(rule).left),e.className+' left edge');
  }
  const joined = '.td2-calc-threat .tc-switches .hud-btn';
  const buttons = visible('#td2-page-actions button, #td2-page-actions a, .buttons button, .hud-btn, .td2-skill-tab, .g-tile')
    .filter(e=>!e.closest('.td2-inspector-mode') && !e.matches(joined));
  for (const el of buttons) {
    const next = el.nextElementSibling;
    if (!buttons.includes(next)) continue;
    const a=rect(el), b=rect(next);
    if (near(a.top,b.top)) check(b.left-a.right>=5,el.className+' button gap '+(b.left-a.right));
  }

  function checkClip(host) {
    const r=rect(host);
    for (let p=host; p && p!==document.body; p=p.parentElement) {
      const style=getComputedStyle(p);
      if (style.overflowX==='visible') continue;
      const left=rect(p).left+p.clientLeft, right=left+p.clientWidth;
      if (r.left<left-.5 || r.right>right+.5) continue; // Partially scrolled out.
      check(r.left-left>=1.5 && right-r.right>=1.5,host.className+' clipped by '+p.className);
    }
  }

  // Compare the painted edges with the border box, independently of the CSS variable names.
  let sets = 0;
  for (const [pseudo, selector] of [
    ['::before','.g-tile,.td2-skill-tab,.hud-btn,.td2-inspector-source'],
    ['::after','#td2-page-actions :is(button,a):not(.td2-inspector-mode *),.td2-callout,.td2-proto-core,.td2-query-reset,'+
      '.buttons button,.td2-navbox-heading,.td2-section-heading,.a-sh,.td2-talent-section-title,.hud-header,.build-tab.active,'+
      '.hud-section,.hud-sec-head,.td2-query-controls,.td2-threat-vision .controls,.mw-parser-output > h2,.td2-article > h2,#td2-threat-content > h2']
  ]) {
    for (const e of visible(selector)) {
      const s=getComputedStyle(e,pseudo), box=getComputedStyle(e);
      if (e.matches(joined)) {
        check(s.display==='none','joined button has decorative corners');
        continue;
      }
      const left=parseFloat(s.left)+parseFloat(box.borderLeftWidth);
      const right=parseFloat(s.right)+parseFloat(box.borderRightWidth);
      check(s.content==='""' && s.backgroundSize.startsWith('4px 4px') && near(left,-1.5) && near(right,-1.5),
        (e.className||e.tagName)+pseudo+' offsets '+[left,right,s.backgroundSize]);
      checkClip(e);
      sets++;
    }
  }
  for (const e of visible('.td2-frame-corners > .td2-corner-node')) {
    const host=e.offsetParent, box=rect(host), dot=rect(e);
    const x=e.matches('.td2-corner-nw,.td2-corner-sw') ? dot.left-box.left : box.right-dot.right;
    const y=e.matches('.td2-corner-nw,.td2-corner-ne') ? dot.top-box.top : box.bottom-dot.bottom;
    check(dot.width===4 && dot.height===4 && near(x,-1.5) && near(y,-1.5), host.className+' '+e.className+' '+[x,y]);
    if (e.matches('.td2-corner-nw')) checkClip(host);
    sets++;
  }
  for (const e of visible('.a-hr,.td2-weapon-named-divider')) {
    const a=getComputedStyle(e,'::before'), b=getComputedStyle(e,'::after');
    check(a.width==='4px' && b.width==='4px' && a.left==='-1.5px' && b.right==='-1.5px',e.className+' endpoints');
    checkClip(e);
    sets++;
  }
  if (first==='.hud-header') {
    const bar=document.querySelector('.build-tabs'), tabs=visible('.build-tab');
    const box=rect(bar), left=rect(tabs[0]);
    check(left.left-box.left>=1.5 && left.top-box.top>=1.5 && box.top+bar.clientHeight-left.bottom>=1.5,'clipped tab');
    bar.scrollLeft=bar.scrollWidth;
    check(box.right-rect(tabs.at(-1)).right>=1.5,'clipped final tab');
    bar.scrollLeft=0;
  }
  return {errors,gap,sets};
}

async function run() {
  const [pages, candidate, shots, frontend]=process.argv.slice(2);
  const dist=fs.realpathSync(path.resolve(__dirname,'../dist'))+path.sep;
  const dir=fs.realpathSync(path.join(pages,'a'));
  assert(dir.startsWith(dist));
  if (shots) {
    assert(fs.realpathSync(path.dirname(shots))+path.sep===dist || fs.realpathSync(path.dirname(shots)).startsWith(dist));
    fs.mkdirSync(shots);
  }
  const sim=await preview(path.resolve(candidate));
  const errors=[];
  let browser, count=0, sets=0;
  try {
    browser=await launchChrome();
    const page=await browser.newPage({reducedMotion:'reduce'});
    await watchSummary(page);
    page.on('request',r=>{
      if(decodeURIComponent(r.url()).includes('TD2EnemyAtlas'))errors.push('Unexpected atlas request '+r.url());
    });
    if(frontend){
      const script=fs.readFileSync(path.join(frontend,'resources/TD2Reader.js'));
      await page.route(url=>url.protocol==='file:'&&url.pathname.endsWith('/reader.js'),
        r=>r.fulfill({contentType:'text/javascript',body:script}));
      await page.goto(pathToFileURL(path.join(dir,'home.html')).href);
      const atlas = page.locator('.td2-home-matrix').getByRole('link',{name:'敌人图鉴',exact:true});
      assert.equal(await atlas.count(),1);
      assert.equal(decodeURIComponent(await atlas.getAttribute('href')),'https://td2.huijiwiki.com/wiki/敌人图鉴');
    }
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,route=>new URL(route.request().url()).origin===sim.origin ? route.continue() : route.abort());
    // The calculator fixture normally omits the MediaWiki header.
    await page.route(url=>url.origin===sim.origin && Object.values(calculators).includes(url.pathname),async route=>{
      const response=await route.fetch();
      const html=await response.text();
      const title=html.match(/<title>([^<]+)<\/title>/)[1];
      const body=html.replace(/<div id="content"><div id="mw-content-text" class="mw-parser-output" (style="[^"]+")>/,
        '<div id="content" $1><header id="firstHeading" class="page-header"><h1 style="color:white">' + title + '</h1></header>'+
        '<div id="bodyContent"><div id="mw-content-text" class="mw-parser-output">')
        .replace('<script src="/mock-mediawiki.js">','</div><script src="/mock-mediawiki.js">');
      await route.fulfill({response,body});
    });
    for (const width of [1920,1440,1280,970,390,320]) {
      await page.setViewportSize({width,height:900});
      for (const [slug,first] of Object.entries(samples)) {
        const route=calculators[slug];
        await page.goto(route?sim.origin+route:pathToFileURL(path.join(dir,slug+'.html')).href);
        if (route) await page.locator('[data-calculator][aria-busy=false] .hud-header').waitFor();
        if (route && width===1440) await checkSummary(page, '.td2-simulator');
        async function record(label) {
          const result=await page.evaluate(measure,first);
          count++;
          sets+=result.sets;
          if (result.errors.length) errors.push([width,label,result.errors]);
        }
        await record(slug);
        if (shots && width===1440 && (route || [pulse,'gearset-ortiz','guide','threat-guide','skill-index'].includes(slug))) {
          await page.screenshot({path:path.join(shots,(slug===pulse?'pulse':slug)+'.png'),clip:{x:0,y:0,width,height:520}});
        }
        if (slug===pulse) {
          await page.locator('.td2-skills').evaluate(root=>root.insertAdjacentHTML('afterbegin',
            '<div id="toc" hidden>目录</div><span class="mw-empty-elt"></span><div></div>'));
          await record('pulse-toc');
          await page.locator(first).first().evaluate(h=>{
            const wrap=document.createElement('div');
            wrap.className='mw-heading mw-heading2';
            h.before(wrap);
            wrap.append(h);
          });
          await record('pulse-wrapped');
          const fallback=await page.locator('#firstHeading').evaluate(header=>{
            header.querySelector('.td2-page-heading-rule').remove();
            const s=getComputedStyle(header,'::after');
            return [s.left,s.right,s.bottom,s.height];
          });
          assert.deepEqual(fallback,['-1.5px','-1.5px','-1.5px','4px']);
        }
      }
    }
    console.log(JSON.stringify({count,sets,errors},null,2));
    assert.equal(errors.length,0);
  } finally {
    await browser?.close();
    sim.server.close();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
