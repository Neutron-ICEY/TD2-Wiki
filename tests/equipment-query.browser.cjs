'use strict';
// node tests/equipment-query.browser.cjs <tools.verify output>
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const {launchChrome} = require('../tools/chrome.cjs');
const {resolvePython} = require('../tools/equipment/import.cjs');
const {serve} = require('./equipment-query-page.cjs');

function articles() {
  const root = path.resolve(__dirname,'..');
  const {command,args} = resolvePython(root);
  const source = [
    'import json',
    'from pathlib import Path',
    'from tools.identity import registry',
    'from tools.equipment.preview import render',
    'rows = {r["id"]:r for r in registry()}',
    'urls = {r["title"]:"/wiki/"+r["title"].replace(" ","_") for r in rows.values()}',
    'pages = {}',
    'for key in ["weapon-page-66db06045347bd7e00001eb56094f70b","brand-511-tactical","resource-index"]:',
    ' r = rows[key]',
    ' pages[r["title"].replace(" ","_")] = render(Path(r["source"]).read_text("utf8"),Path("dist"),urls,page_title=r["title"])',
    'print(json.dumps(pages,ensure_ascii=False))'
  ].join('\n');
  return JSON.parse(execFileSync(command,[...args,'-B','-X','utf8','-c',source],
    {cwd:root,encoding:'utf8',maxBuffer:8*1024*1024}));
}

async function check(directory) {
  const site = await serve(directory,articles());
  const errors = [];
  let browser;
  try {
    browser = await launchChrome();
    const origin = new URL(site.url).origin;
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
    await page.route('**/*',async route=>{
      const u = new URL(route.request().url());
      if(u.origin===origin && route.request().isNavigationRequest()){
        // Keep the local document identical to the fixture in the Firefox test.
        const response = await fetch(u,{redirect:'error'});
        return route.fulfill({status:response.status,headers:{
          'content-type':response.headers.get('content-type'),
          'content-security-policy':response.headers.get('content-security-policy')
        },body:await response.text()});
      }
      if(u.origin===origin) return route.continue();
      errors.push(u.origin);
      return route.abort();
    });
    const mounted = () => page.waitForSelector('#td2-equipment-query #list button.row');
    const param = key => new URLSearchParams(new URL(page.url()).hash.slice(1)).get(key);
    const article = name => page.goto(origin+'/wiki/'+name);
    const rerun = () => page.evaluate(()=>document._td2BrandSetsRuntime.init(document));
    const titles = async () => page.locator('.paired-plots .angle-gap').allTextContents();
    const fire = 'weapon_346395bc5e16e746000e41012ad4b07d';
    await page.goto(site.url+'#item='+fire);
    await mounted();
    assert.equal(await page.innerText('#article'),'火种');
    await page.click('#article');
    await page.waitForSelector('[id="火种"]');
    assert.equal(decodeURI(new URL(page.url()).pathname),'/wiki/常规武器/双短管霰弹枪');
    assert.equal(decodeURI(new URL(page.url()).hash),'#火种');
    assert(await page.evaluate(()=>{
      const bars = [...document.querySelectorAll('.td2-weapon-bar')];
      return bars.length>=6 && bars.every(b => getComputedStyle(b).transform==='none' &&
        getComputedStyle(b.firstElementChild).transform==='none' &&
        b.firstElementChild.getAttribute('style')==='width:'+b.getAttribute('aria-valuenow')+'%');
    }));
    const link = page.locator('.td2-source-heading a[href$="#item='+fire+'"]').first();
    await link.click();
    await mounted();
    assert.equal(param('item'),fire);
    console.log('Named sidearm, original host, straight weapon meters and return link passed');

    await article('常规装备/5.11_Tactical');
    const summary = page.locator('.iq-article summary:visible').first();
    await summary.waitFor();
    const n = await page.locator('.iq-article details').count();
    assert(n>0);
    await rerun();
    assert.equal(await page.locator('.iq-article details').count(),n);
    assert.equal(await page.locator('.iq-bill').count(),0);
    await summary.click();
    const bill = page.locator('.iq-article .iq-bill:visible').first();
    await bill.waitFor();
    const uid = await bill.getAttribute('data-uid');
    const amount = await bill.locator('[data-price] .td2-material-quantity').innerText();
    const material = await bill.locator('[data-m]').first().getAttribute('data-m');
    const resource = bill.locator('.td2-material-name a').first();
    assert((await resource.getAttribute('href')).endsWith('#material-'+material.toLowerCase()));
    await summary.click();
    await summary.click();
    assert.equal(await page.locator('.iq-article .iq-bill').count(),1);
    const scripts = await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name));
    assert(scripts.some(s=>s.includes('TD2EquipmentRecipes.js')));
    assert(!scripts.some(s=>/TD2(EquipmentQuery|WeaponPlots)\.js/.test(s)));
    await resource.click();
    await page.waitForSelector('#material-'+material.toLowerCase());
    await page.locator('a[href$="#material='+material+'"]').click();
    await mounted();
    assert.equal(param('material'),material);
    assert(await page.locator('#conditions').innerText());
    await page.goto(site.url+'#material%3D'+material);
    await page.reload();
    await mounted();
    assert.equal(param('material'),material);
    console.log('Lazy recipe, material and reverse query passed',uid,amount,material);

    const pair = '#item=weapon:5d4179f1577ce4a100001132aa845a98&pin=weapon:346395bc5f44c8090003a975adb87a3f&stance=hip';
    await page.goto(site.url+'?bars=0'+pair);
    await mounted();
    await page.waitForSelector('.paired-plots .angle-gap');
    await rerun();
    assert.equal(await page.locator('#q').count(),1);
    assert.equal(await page.locator('#list button.row').count(),294);
    const scroll = () => page.evaluate(()=>['#list','#detail'].map(s=>document.querySelector(s).scrollTop));
    const [start,detail] = await scroll();
    const delta = start>100 ? -1 : 1;
    await page.hover('#list');
    for(let j=0;j<6;j++) await page.mouse.wheel(0,12*delta);
    await page.waitForFunction(y=>document.getElementById('list').scrollTop!==y,start);
    assert.equal((await scroll())[1],detail);
    await page.hover('#detail');
    await page.mouse.wheel(0,320);
    await page.waitForFunction(y=>document.getElementById('detail').scrollTop>y,detail);
    assert.equal(new URL(page.url()).hash,pair);
    for(const selector of ['.world','.recoil-field']) {
      const boxes = await page.locator('.paired-plots '+selector).evaluateAll(nodes=>nodes.map(e=>e.getAttribute('viewBox')));
      assert(boxes[0] && boxes[0]===boxes[1] && boxes.length===2);
    }
    await page.waitForFunction(()=>document.querySelectorAll('.angle-gap')[0]?.textContent==='−0.35°');
    assert.deepEqual(await titles(),['−0.35°','−0.5°','−4.3°','−1.7°']);
    await page.click('#swap');
    await page.waitForFunction(()=>document.querySelectorAll('.angle-gap')[0]?.textContent==='+0.35°');
    assert.deepEqual(await titles(),['+0.35°','+0.5°','+4.3°','+1.7°']);
    await page.getByRole('button',{name:'复制链接'}).click();
    await page.waitForFunction(()=>window.copiedLink);
    assert.equal(new URL(await page.evaluate(()=>window.copiedLink)).hash,new URL(page.url()).hash);
    await page.click('#hold');
    assert.equal(param('pin'),null);
    await page.fill('#q','huozhong');
    await page.waitForSelector('#list [data-id="'+fire+'"]');
    assert.equal(param('item'),fire);
    assert.deepEqual(errors,[]);
    console.log('Shared scales, four deltas, swap, clipboard, repeated mount and pinyin passed');
  } finally {
    await browser?.close();
    await site.close();
  }
}

check(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
