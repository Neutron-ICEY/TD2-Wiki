// Serve only manifest targets and the loopback MediaWiki fixture.
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {expandPageSummary} = require('../../page-summary.cjs');

const root = path.resolve(__dirname, '../../..');
async function preview(candidate, port = 0) {
  const release = JSON.parse(await fs.readFile(path.join(candidate, 'manifest.json')));
  const targets = new Map(release.targets.map(row => [row.title, row]));
  const directory = await fs.realpath(candidate);
  const dist = await fs.realpath(path.join(root, 'dist'));
  if (path.dirname(directory) !== dist) throw Error('Use a candidate directory under dist');
  const files = new Map();
  for (const row of release.targets) {
    const base = row.path ? directory : path.join(root, 'assets');
    const requested = row.path ? path.resolve(base, row.path) : path.resolve(root,row.source);
    const file = await fs.realpath(requested);
    if (!file.startsWith(base + path.sep) || file !== requested) throw Error('Unexpected candidate path');
    const bytes = await fs.readFile(file);
    if (createHash('sha256').update(bytes).digest('hex') !== row.sha256) throw Error(row.title);
    files.set(row.title, bytes);
  }
  const source = title => files.get(title).toString('utf8');
  const skin = await fs.readFile(path.join(root,'tools/equipment/preview-skin.css'));
  // Older review packages predate the Registry ID to article title mapping.
  const damageTitle = release.articles?.['site-damage-simulator'] ?? '配装伤害模拟器';
  const threatTitle = release.articles?.['site-threat-calculator'] ?? '配装仇恨模拟器';
  const template = release.articles?.['template-td2-calculator'] ?? '模板:TD2计算器';
  function mount(title, key) {
    const body = expandPageSummary(source(title), source).replace('__NOTOC__','');
    // Archived releases used a literal mount in the article and have no template target.
    const tag = '{{TD2计算器|' + key + '}}';
    const embed = body.includes(tag)
      ? source(template).match(/<includeonly>([\s\S]*?)<\/includeonly>/)[1].replace('{{{1}}}', key)
      : body;
    return {embed, article: body.replace(tag, embed)};
  }
  const {article, embed} = mount(damageTitle, 'damage');
  const threat = files.has(threatTitle) && mount(threatTitle, 'threat');
  const policy = "default-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'";
  const bootstrap = `
    const getUrl=(title,params={})=>'/index.php?'+new URLSearchParams({title,...params});
    function getScript(src){return new Promise((ok,fail)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=fail;document.head.append(s)})}
    function load(href){const l=document.createElement('link');l.rel='stylesheet';l.href=href;document.head.append(l)}
    const hooks=new Map();
    const content=node=>({0:node,find:selector=>node.querySelectorAll(selector)});
    function hook(name) {
      if (!hooks.has(name)) {
        const handlers=[];
        hooks.set(name,{add(fn){handlers.push(fn);if (name==='wikipage.content') fn(content(document.body))},
          fire(node){handlers.forEach(fn=>fn(content(node)))}});
      }
      return hooks.get(name);
    }
    window.mw={util:{getUrl},config:{get:key=>({wgNamespaceNumber:0,wgAction:'view',wgIsArticle:true,wgPageName:document.title})[key]},
      hook,
      loader:{getScript,load,using:async ids=>{
        if(ids.join()!=='ext.gadget.TD2P16SandboxStyle,ext.gadget.TD2P16SandboxScripts')throw Error(ids);
        if (!document.getElementById('reader-style')) load(getUrl('Gadget:TD2Reader.css'));
        await getScript(getUrl('Gadget:TD2Reader.js'));
      }}};
    getScript(getUrl('Gadget:TD2DamageSimulator.js'));
  `;
  const served = new Set();
  const raw = title => '/index.php?' + new URLSearchParams({title});
  const gallery = `<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>计算器加载动效</title><link rel="stylesheet" href="${raw('Gadget:TD2Reader.css')}"><link rel="stylesheet" href="${raw(release.common_style)}">
    <body style="margin:2rem;background:#191919;color:#eee;font:1rem system-ui"><main class="td2-calculator">
    <h1>计算器加载动效</h1>${[['native','首次加载'],['ring','常规加载'],['compact','局部计算']].map(([variant,label])=>
      '<section><h2>'+label+'</h2><div class="td2-calculator-status"><td2-loading variant="'+variant+'"></td2-loading></div></section>').join('')}
    <p><button type="button">暂停动画</button></p></main><script src="${raw(release.shell)}"></script><script src="/gallery.js"></script>`;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const send = (mime, body) => {
        res.writeHead(200, {'Content-Type':mime,'Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff'});
        res.end(body);
      };
      if (url.pathname === '/favicon.ico') {res.writeHead(204); res.end(); return}
      if (url.pathname === '/client-js.js') return send('text/javascript', "document.documentElement.classList.add('client-js')");
      if (url.pathname === '/mock-mediawiki.js') return send('text/javascript',bootstrap);
      if (url.pathname === '/wiki-skin.css') return send('text/css',skin);
      if (url.pathname === '/loaders') return send('text/html; charset=utf-8',gallery);
      if (url.pathname === '/gallery.js') return send('text/javascript', `
        TD2CalculatorShell.defineLoader();
        const button = document.querySelector('button');
        button.onclick = () => {
          const paused = document.body.toggleAttribute('data-paused');
          for (const loader of document.querySelectorAll('td2-loading')) {
            for (const a of loader.getAnimations({subtree:true})) paused ? a.pause() : a.play();
          }
          button.textContent = paused ? '继续动画' : '暂停动画';
        };`);
      const articles = {'/tool': article, '/multi': embed + embed, '/ordinary': ''};
      if (threat) Object.assign(articles, {'/threat': threat.article, '/both': article + threat.article});
      if (Object.hasOwn(articles, url.pathname)) {
        const markup = articles[url.pathname], title = url.pathname === '/threat' ? threatTitle : damageTitle;
        const head = markup.includes('td2-static-summary')
          ? '<script src="/client-js.js"></script><link id="reader-style" rel="stylesheet" href="'+raw('Gadget:TD2Reader.css')+'">'
          : '';
        return send('text/html; charset=utf-8', '<!doctype html><html lang="zh-CN"><meta charset=utf-8>' +
          '<meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title>' +
          '<link rel="stylesheet" href="/wiki-skin.css">'+head+
          '<body class="ns-0 ns-subject action-view" style="margin:0;background:#191919;color:#f5f5f5">' +
          '<div id="wiki-body"><div id="content"><div id="mw-content-text" class="mw-parser-output" ' +
          'style="width:calc(100% - 30px);max-width:1330px;margin:auto">'+markup+
          '</div></div></div><script src="/mock-mediawiki.js"></script>');
      }
      const filePath = '/wiki/Special:FilePath/';
      const title = url.pathname.startsWith(filePath) ? 'File:'+decodeURIComponent(url.pathname.slice(filePath.length))
        : url.searchParams.get('title')?.replace(/^Special:FilePath\//,'File:');
      const target = targets.get(title);
      if ((url.pathname === '/index.php' || url.pathname.startsWith(filePath)) && target) {
        served.add(title);
        const mime = title.startsWith('File:') ? title.endsWith('.jpg') ? 'image/jpeg' : 'image/png'
          : title.endsWith('.css') ? 'text/css' : 'text/javascript';
        return send(mime,files.get(title));
      }
      res.writeHead(404); res.end();
    } catch (e) {res.writeHead(500); res.end(String(e))}
  });
  await new Promise((resolve,reject) => server.once('error',reject).listen(port,'127.0.0.1',resolve));
  return {server, release, served, origin:'http://127.0.0.1:'+server.address().port};
}
module.exports = {preview};
if (require.main === module) preview(path.resolve(process.argv[2]),Number(process.argv[3] || 0))
  .then(({origin}) => console.log(origin+'/tool')).catch(error=>{console.error(error);process.exitCode=1});
