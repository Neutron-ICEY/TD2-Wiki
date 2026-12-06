// Exercise the published byte streams, with only the MediaWiki host supplied by the fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../../..');
async function check(candidate) {
  const release = JSON.parse(await fs.readFile(path.join(candidate, 'manifest.json')));
  const targets = new Map(release.targets.map(row => [row.title, row]));
  const policy = "default-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'";
  const bootstrap = `
    const getUrl=(title,params={})=>'/index.php?'+new URLSearchParams({title,...params});
    function getScript(src){return new Promise((ok,fail)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=fail;document.head.append(s)})}
    function load(href){const l=document.createElement('link');l.rel='stylesheet';l.href=href;document.head.append(l)}
    window.mw={util:{getUrl},config:{get:key=>({wgNamespaceNumber:0,wgAction:'view',wgIsArticle:true,wgPageName:'配装伤害模拟器'})[key]},
      hook:()=>({add:fn=>fn({0:document.body,find:selector=>document.body.querySelectorAll(selector)})}),
      loader:{getScript,load,using:async ids=>{
        if(ids.join()!=='ext.gadget.TD2P16SandboxStyle,ext.gadget.TD2P16SandboxScripts')throw Error(ids);
        load(getUrl('Gadget:TD2Reader.css'));await getScript(getUrl('Gadget:TD2Reader.js'));
      }}};
    getScript(getUrl('Gadget:TD2DamageSimulator.js'));
  `;
  const served = new Set();
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const send = (mime, body) => {
        res.writeHead(200, {'Content-Type':mime,'Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff'});
        res.end(body);
      };
      if (url.pathname === '/favicon.ico') {res.writeHead(204); res.end(); return}
      if (url.pathname === '/mock-mediawiki.js') return send('text/javascript',bootstrap);
      if (['/tool','/ordinary'].includes(url.pathname)) {
        const markup = url.pathname === '/tool'
          ? (await fs.readFile(path.join(candidate,targets.get('配装伤害模拟器').path),'utf8')).replace('__NOTOC__','') : '';
        return send('text/html; charset=utf-8','<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><body class="ns-0 action-view"><div id="mw-content-text">'+markup+'</div><script src="/mock-mediawiki.js"></script>');
      }
      const filePath = '/wiki/Special:FilePath/';
      const title = url.pathname.startsWith(filePath) ? 'File:'+decodeURIComponent(url.pathname.slice(filePath.length))
        : url.searchParams.get('title')?.replace(/^Special:FilePath\//,'File:');
      const target = targets.get(title);
      if ((url.pathname === '/index.php' || url.pathname.startsWith(filePath)) && target) {
        served.add(title);
        const mime = title.startsWith('File:') ? title.endsWith('.jpg') ? 'image/jpeg' : 'image/png'
          : title.endsWith('.css') ? 'text/css' : 'text/javascript';
        return send(mime,await fs.readFile(target.path ? path.join(candidate,target.path) : path.join(root,target.source)));
      }
      res.writeHead(404); res.end();
    } catch (e) {res.writeHead(500); res.end(String(e))}
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true});
    const page = await browser.newPage({viewport:{width:1440,height:960}});
    const origin = 'http://127.0.0.1:'+server.address().port;
    const failures = [], workers = [];
    page.on('pageerror', e => failures.push(e.message));
    page.on('requestfailed', r => failures.push(r.url()+' '+r.failure()?.errorText));
    page.on('response', r => {if(r.status()>=400) failures.push(r.status()+' '+r.url())});
    page.on('console',m=>{if(m.type()==='error') failures.push(m.text())});
    page.on('worker', w => workers.push(new URL(w.url()).searchParams.get('title')));
    await page.goto(origin+'/ordinary',{waitUntil:'networkidle'});
    assert.deepEqual([...served],[release.entry]);
    await page.goto(origin+'/tool');
    const idle=async()=>{
      await page.waitForFunction(()=>document.querySelector('#runStatusText')?.textContent==='模拟已完成' ||
        document.querySelector('#globalAlert[data-level=error]:not([hidden])'),null,{timeout:30000});
      assert.equal(await page.locator('#runStatusText').textContent(),'模拟已完成',await page.locator('#globalAlert').textContent());
    };
    await idle();
    assert.deepEqual(await page.locator('.kpi-title').allTextContents(),['常规AR突袭','原型压力突袭']);
    const numbers = () => page.locator('.kpi-dps b.num').allTextContents();
    assert.deepEqual(await numbers(),['7.54M','18.60M']);
    const columnCount = () => page.locator('.workbench').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);
    assert.equal(await columnCount(),2);
    for (const [index,file] of ['striker-ar','striker-prototype'].entries()) {
      const native = JSON.parse(await fs.readFile(path.join(root,'simulator/wiki-ui/presets',file+'.json')));
      await page.locator('#buildTabs [role=tab]').nth(index).click();
      await page.locator('#btnExportBuild').click();
      assert.deepEqual(JSON.parse(await page.locator('#modalBody textarea').inputValue()),native);
      await page.locator('#btnCloseModal').click();
      await page.locator('#btnImportBuild').click();
      const input=page.getByRole('textbox',{name:'配装 JSON'});
      await input.fill('[{"Name":"Test"}]');
      await page.getByRole('button',{name:'读取 JSON'}).click();
      await page.getByText('当前版本支持 Wiki 导出的单配装 JSON',{exact:true}).waitFor();
      await input.fill(JSON.stringify(native));
      await page.getByRole('button',{name:'读取 JSON'}).click();
      await page.locator('.transfer-preview').getByRole('button',{name:'替换当前配装'}).click();
      await page.locator('#btnRunSim').click(); await idle();
    }
    assert.deepEqual(await numbers(),['7.54M','18.60M']);
    await page.locator('[data-slot="primary"]').click();
    await page.locator('#slotDrawerBody .picker-item').first().waitFor();
    await page.locator('#btnCloseDrawer').click();
    assert.ok(await page.locator('.slot-card svg image').count()>0);
    await page.locator('.slot-card img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
    await page.setViewportSize({width:390,height:844});
    assert.equal(await columnCount(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const name of Object.values(release.data)) assert.ok(served.has(name.title),name.title);
    assert.ok(workers.includes(release.worker),'Dedicated worker missing');
    assert.ok(served.has('File:TD2-UI-DamageSimulator-Background.png'),'Wiki background was not served locally');
    assert.deepEqual(failures,[]);
    console.log(JSON.stringify({dps:await numbers(),workers,requests:served.size,widths:[1440,390],errors:failures}));
  } finally {await browser?.close(); await new Promise(resolve=>server.close(resolve))}
}
check(path.resolve(process.argv[2])).catch(error=>{console.error(error);process.exitCode=1});
