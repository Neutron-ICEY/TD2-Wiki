'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

async function main() {
  const [url, output, weaponPage] = process.argv.slice(2);
  const base = new URL(url);
  assert.equal(base.hostname, '127.0.0.1');
  const root = path.resolve(__dirname, '../..');
  const dir = path.resolve(root, output);
  assert(dir.startsWith(path.join(root, 'dist')+path.sep));
  fs.mkdirSync(dir);
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  const records = read('data/skills/records.json');
  const entries = read('publishing/registry.json').entries;
  const modFixture = read('evidence/skills/build-26862566/mods.json');
  const expectedMods = Object.fromEntries(modFixture.ordinary.flatMap(group=>group.models.map(uid=>[uid,group.bonuses])));
  for(const [uid,line] of Object.entries(modFixture.specializations)) expectedMods[uid]=[line];
  const expertiseLimit = read('data/brand-sets/equipment-base-rules.json').expertise.max_level;
  const families = Object.values(records.families);
  const byId = new Map(entries.map(row=>[row.id,row]));
  const familyPage = family=>byId.get('skill-family-'+family.uid.toLowerCase());
  const fileLabels = new Map(families.map(f=>[familyPage(f).id+'.html',f.name.zh || f.name.en]));
  function familyUrl(sample, fragment) {
    const matches=typeof sample==='string' ? families.filter(f=>f.name.zh===sample) : [sample];
    assert.equal(matches.length,1,'registered skill family '+sample);
    const address=new URL(familyPage(matches[0]).id+'.html',base);
    if (fragment) address.hash=fragment;
    return address;
  }
  async function checkWorkbenchGap(page) {
    const {above, below, rem}=await page.evaluate(()=>{
      const heading=document.getElementById('技能属性').closest('h2');
      const reader=document.querySelector('.td2-skills').getBoundingClientRect();
      const card=document.querySelector('.td2-skill-family').getBoundingClientRect();
      const box=heading.getBoundingClientRect();
      return {above:box.top-reader.top,
        below:card.top-box.bottom, rem:parseFloat(getComputedStyle(document.documentElement).fontSize)};
    });
    assert(Math.abs(above)<1,'reader starts with the first chapter: '+above);
    assert(Math.abs(below-.8*rem)<1,'weapon chapter spacing above skill cards: '+below);
  }
  const iconIds = families.flatMap(f=>f.variants.flatMap(v=>
    v.specialization ? [v.symbol_ref,v.specialization.asset_ref] : [v.symbol_ref]));
  const assets = new Map(entries.filter(r=>r.kind==='assets').map(r=>[r.id,r]));
  const assetNames = Object.fromEntries(Object.keys(records.media).map(id=>[id,path.basename(assets.get(id).source)]));
  const browser = await chromium.launch({channel:'msedge'});
  const faults = [], pictures = new Set();
  const results = {families:0, variants:0, tierSelections:0, statReadings:0, tierCells:0, unresolved:0, models:0, treeRewards:0, skins:0, phoenixes:0, notes:0, maxSegmentOffsetPx:0};
  try {
    const context = await browser.newContext({viewport:{width:1440,height:1000}, deviceScaleFactor:2, reducedMotion:'reduce'});
    await context.route('**/*',route => new URL(route.request().url()).origin===base.origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror',e => faults.push(e.message));
    page.on('response',r => { if (r.status()>=400) faults.push(r.status()+' '+r.url()); });
    await page.goto(base.href);
    const collectImages = async () => {
      const loaded = await page.locator('.mw-parser-output img').evaluateAll(async images=>{
        await Promise.all(images.map(async img=>{
          try { await img.decode(); }
          catch(error) { throw Error(document.title+' image '+img.src+' '+error.message); }
        }));
        return images.map(img=>new URL(img.currentSrc).pathname);
      });
      loaded.forEach(src=>pictures.add(src));
    };
    await collectImages();
    assert.equal(await page.locator('.mw-parser-output > .td2-navbox-grid, #toc').count(),0,'index contains only the navigation');
    // The main heading links to the skill index; on the index itself MediaWiki renders a self-link instead.
    assert.equal(await page.locator('.td2-navbox-panel[data-section="all"] > .td2-navbox-heading a').first().getAttribute('href'),'index.html');
    const groups=page.locator('.td2-navbox-body .td2-navbox-linked-heading > a');
    assert.equal(await groups.count(),12,'clickable family headings');
    for(const link of await groups.all()){
      const label=await link.textContent();
      const filename=decodeURIComponent((await link.getAttribute('href')).split('#')[0]);
      assert.equal(fileLabels.get(filename),label);
      const button=link.locator('..').getByRole('button');
      await button.click();
      assert.equal(await button.getAttribute('aria-expanded'),'false');
      await button.click();
    }
    const indexIcons = await page.locator('.td2-navbox-icon img, .td2-navbox-slot-watermark img').evaluateAll(images=>
      images.map(img=>({url:img.currentSrc, size:[img.naturalWidth,img.naturalHeight], display:img.getBoundingClientRect().width})));
    const originals = new Map(iconIds.map(id=>{
      const file = assets.get(id).source;
      const png = fs.readFileSync(path.join(root,file));
      return [new URL('images/'+path.basename(file),base).href, [png.readUInt32BE(16),png.readUInt32BE(20)]];
    }));
    assert.deepEqual(indexIcons.map(img=>img.url).sort(),
      iconIds.map(id=>new URL('images/'+path.basename(assets.get(id).source),base).href).sort(),'all registered navigation icons');
    for(const img of indexIcons) {
      assert.deepEqual(img.size,originals.get(img.url),'native icon resolution');
      assert(img.display>0 && img.display<=40 && img.size[0]>=img.display*2,'navigation icon at 2× pixel density');
    }
    results.originalNavigationIcons=indexIcons.length;
    const destinations = await page.locator('.mw-parser-output a[href]').evaluateAll(
      links=>links.map(link=>link.getAttribute('href')).filter(h=>h.includes('.html')));
    for (const family of families) {
      const registered=familyPage(family);
      const address = familyUrl(family);
      assert(destinations.some(link=>decodeURI(link).split('#')[0]===registered.id+'.html'),registered.title+' index');
      await page.goto(address.href);
      await page.waitForSelector('.td2-skills.td2-skill-ready');
      await collectImages();
      const manual=fs.readFileSync(path.join(root,registered.source),'utf8');
      const notes=Object.fromEntries([...manual.matchAll(/^\|天赋脚注:([^:]+):通用=(.+)$/gmu)].map(m=>[m[1],m[2].trim()]));
      const checks = await page.evaluate(({family,attrs,pools,meter,expertiseLimit,assetNames,notes,expectedMods})=>{
        const all=(selector,node=document)=>Array.from(node.querySelectorAll(selector));
        const require=(condition,message)=>{if(!condition)throw Error(family.name.zh+' '+message);};
        const assetIs=(img,id)=>{
          if(!img) return false;
          const file=decodeURIComponent(new URL(img.currentSrc).pathname);
          return file.endsWith('/images/'+assetNames[id]) || (file.includes('/images/thumbs/') && file.endsWith('/'+assetNames[id]+'.png'));
        };
        const tally={states:0,readings:0,tierCells:0,missing:0,models:0,rewards:0,skins:0,phoenixes:0,notes:0,maxOffset:0};
        const suffix=a=>{
          if(a.bonus==='Percentage') return '%';
          if(a.unit!=='Value') return {Seconds:'秒',Meters:'米',HP:'HP',HPPerSecond:'HP/秒'}[a.unit];
          if(a.key.startsWith('pulse_howl_') && a.key.endsWith('_Final')){
            return {'冷却时间':'秒','范围':'米','标记持续时间':'秒','电击效果持续时间':'秒'}[a.label.zh] || '';
          }
          if(['锥角','增益效果角度'].includes(a.label.zh)) return '°';
          if(['PvP 承受伤害修改器','速度'].includes(a.label.zh)) return '倍';
          return a.key==='drone_bombardier_bomb_radius_flat_Bonus'?'米':'';
        };
        const tabs=all('[role=tab]'), root=document.querySelector('.td2-skills');
        const familyHead=root.querySelector('.td2-skill-family > .td2-skill-card-head');
        const [zh,en]=familyHead.children;
        require(all('.td2-skill-english',root).length===1 && en.matches('.td2-skill-english[lang=en]') &&
          zh.textContent===family.name.zh && en.textContent===family.platform_name.en.trim(),'bilingual family card title');
        const first=zh.getBoundingClientRect(), second=en.getBoundingClientRect();
        require(second.height>0 && second.top>=first.bottom &&
          Math.abs(first.x+first.width/2-second.x-second.width/2)<1,'English name centered below Chinese name');
        const chapters=['技能属性','改造模块',...(family.skins.length?['技能外观']:[]),...(Object.keys(notes).length?['注释']:[]),'技能导航'];
        const toc=all('#toc li a');
        require(JSON.stringify(toc.map(a=>decodeURIComponent(a.hash.slice(1))))===JSON.stringify(chapters),'public sections only in the TOC');
        for(const a of toc) require(document.getElementById(decodeURIComponent(a.hash.slice(1))),'TOC destination');
        const noteRows=all('.mw-references-wrap .reference-text',root);
        require(noteRows.length===Object.keys(notes).length,'one footnote body per manual note');
        for(const [id,text] of Object.entries(notes)){
          const target='cite_note-td2-note-'+id+'-shared',item=document.getElementById(target);
          require(item?.querySelector('.reference-text').textContent===text,'published footnote text '+id);
          const marks=all('sup.reference a[href="#'+target+'"]',root);
          const variant=family.variants.find(v=>v.uid.toLowerCase()===id);
          if(variant){
            require(marks.length===1 && marks[0].closest('.td2-skill-overview')?.closest('[data-panel]').id===variant.name.zh,'description annotation '+id);
          }else if(id.endsWith('-tiers')){
            require(marks.length===family.variants.length*2 && marks.every(a=>a.closest('.td2-skill-tiers-head')),'tier gate references');
          }else{
            require(marks.length===1 && marks[0].closest('.td2-skill-mod-line')?.textContent.includes('当前版本未生效') &&
              !marks[0].closest('.td2-skill-mod-line').hasAttribute('data-linked-variants'),'inactive battery reference');
          }
          for(const mark of marks) require(item.querySelector('a[href="#'+mark.parentElement.id+'"]'),'footnote return link');
          tally.notes++;
        }
        const ids=all('[id]').map(e=>e.id);
        require(ids.length===new Set(ids).size,'duplicate HTML anchor');
        require(!root.querySelector('[data-panel] :is(h2,h3,h4),[data-panel] .td2-skill-overview .td2-talent-icon'),'variant TOC or duplicate artwork');
        require(tabs.length===family.variants.length,'tab count');
        require(!root.querySelector('.td2-skill-rail details') && !root.textContent.includes('手柄操作'),'keyboard controls only');
        const gallery=all('.td2-skill-skin',root);
        require(gallery.length===family.skins.length,'all native skin items');
        gallery.forEach((card,i)=>{
          const art=card.querySelector('.td2-skill-ring'), img=art.querySelector('img');
          const rect=art.getBoundingClientRect(), pic=img.getBoundingClientRect();
          require(assetIs(img,family.skins[i].asset_ref) && img.naturalWidth===img.naturalHeight,'original square canvas');
          const ring=getComputedStyle(art,'::before'), style=getComputedStyle(img);
          require(rect.width===96 && ring.width==='80px' && ring.height==='80px' && pic.width===72 && pic.height===72 &&
            Math.abs(pic.left+pic.right-2*rect.left-art.clientWidth)<1 && Math.abs(pic.top+pic.bottom-rect.top-rect.bottom)<1 &&
            ring.borderRadius==='50%' && ring.backgroundColor!=='rgba(0, 0, 0, 0)' &&
            style.maskImage.includes('97%') && style.maskImage.includes('100%'),'centered circular skin and soft edge');
          if(['skill-skin-skill-skin-shield-shd','skill-skin-skill-skin-drone-shd'].includes(family.skins[i].asset_ref)){
            const canvas=document.createElement('canvas');
            canvas.width=img.naturalWidth; canvas.height=img.naturalHeight;
            const ctx=canvas.getContext('2d');
            ctx.drawImage(img,0,0);
            const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
            let red=0;
            for(let j=0;j<pixels.length;j+=4){
              require(pixels[j+1]===0 && pixels[j+2]===0 && pixels[j+3]===255,'red phoenix original RGB and alpha');
              if(pixels[j]>150) red++;
            }
            require(red>canvas.width*canvas.height*.05,'visible original phoenix');
            tally.phoenixes++;
          }
          tally.skins++;
        });
        const definitions=family.sockets.filter(s=>s.slot!=='SkillSkin'), mods=all('.td2-skill-mod',root);
        require(mods.length===definitions.length,'mod slot count');
        mods.forEach((mod,i)=>{
          const slot=definitions[i];
          all('.td2-skill-mod-line',mod).forEach((row,j)=>{
            const ids=Object.values(slot.panel_links)[j], icons=all('.td2-skill-mod-variants img',row);
            require(icons.length===(ids.length===tabs.length?0:ids.length),'variant qualifiers');
            icons.forEach((img,k)=>{
              const v=family.variants.find(v=>v.uid===ids[k]);
              require(assetIs(img,v.symbol_ref) && img.alt==='' && img.closest('[role="img"]')?.getAttribute('aria-label')===v.name.zh,'mod variant icon and name');
            });
          });
          const details=mod.querySelector('.td2-skill-models');
          const toggle=details.querySelector('.mw-collapsible-toggle');
          require(toggle.offsetWidth && details.classList.contains('mw-collapsed'),'visible plugin switch');
          toggle.click();
          const items=all('li',details);
          const models=slot.mods.filter(m=>!['developer_item','developer_cache'].includes(m.availability));
          require(items.length===models.length,'player model count');
          require(toggle.textContent==='插件型号 · '+items.length+' · 40 级 · 橙色品质' && items.every(item=>item.offsetHeight>0),'level and quality');
          items.forEach((li,j)=>{
            const model=models[j], label=li.querySelector('.td2-skill-mod-name'), effect=li.querySelector('.td2-skill-mod-effects');
            const spec=label.querySelector('.td2-icon');
            require(label.textContent===(model.name.zh || model.name.embedded),'model name on its own');
            require(Boolean(spec)===Boolean(model.specialization),'specialization reward identity');
            if(spec){
              const image=spec.querySelector('img'), text=document.createRange();
              text.selectNodeContents(label.firstChild);
              const words=text.getBoundingClientRect(), badge=image.getBoundingClientRect();
              require(assetIs(image,model.specialization.asset_ref) && image.alt==='' && spec.getAttribute('aria-label')===model.specialization.name.zh &&
                spec.title===model.specialization.name.zh && badge.left>=words.right && badge.width>0 &&
                Math.abs((badge.top+badge.bottom-words.top-words.bottom)/2)<2,'inline tree reward icon');
              tally.rewards++;
            }
            require(!effect.textContent.includes('随机一项'),'model bonuses without a pool prefix');
            const lines=effect.innerText.split('\n'), oracle=expectedMods[model.uid];
            require(oracle && oracle.every((s,k)=>s===lines[k]),'approved model panel '+model.uid+' '+lines.join(' | '));
            require(lines.includes('获取来源未证实')===(model.availability==='unconfirmed'),'unconfirmed model acquisition');
            const rolls=Object.values(model.qualities||{}).flat(), fixed=model.fixed_bonuses||[];
            for(const a of fixed) require(effect.textContent.includes(attrs[a.attribute].label.zh),'fixed attribute');
            for(const r of rolls){
              const keys=r.preset?[r.preset]:r.pools.flatMap(p=>pools[p].map(a=>a.myAttribute));
              for(const id of keys) require(effect.textContent.includes(attrs[id].label.zh.replace(/[：: ]+$/u,'')),'model attribute');
            }
            if(!rolls.length && !fixed.length) require(effect.textContent==='—','unbound mod');
            tally.models++;
          });
          toggle.click();
          require(items.every(item=>!item.offsetHeight),'plugin switch closes');
        });
        const sources=all('.td2-acquisition-result',root);
        require(sources.length===tabs.length,'acquisition entry count');
        require(!root.querySelector('.td2-skill-tab .td2-navbox-slot-watermark'),'variant tiles carry no specialization mark');
        for(const tab of tabs){
          const tile=tab.closest('.td2-skill-tab').getBoundingClientRect(), icon=tab.closest('.td2-skill-tab').querySelector('.td2-navbox-icon').getBoundingClientRect();
          require(icon.bottom<=tab.getBoundingClientRect().top+1 && Math.abs((icon.left+icon.right-tile.left-tile.right)/2)<1,'square tile: icon centred above the name');
        }
        for (const [i,v] of family.variants.entries()) {
          tabs[i].click();
          require(tabs.filter(t=>t.ariaSelected==='true').length===1 && tabs[i].ariaSelected==='true','tab selection');
          const active=root.querySelector('[data-panel]:not([hidden])');
          require(active.id===v.name.zh && active.dataset.panel===v.uid.toLowerCase(),'active panel');
          const rail=root.querySelector('[data-for-variant]:not([hidden])');
          require(rail.dataset.forVariant===active.dataset.panel && rail.querySelector('.td2-skill-action'),'active controls');
          const expertise=rail.querySelector('.td2-expertise-card');
          require(v.expertise.length ? expertise?.textContent.endsWith('等级上限：'+expertiseLimit+'级') : !expertise,'expertise level cap');
          const nav=document.querySelector('.td2-skill-nav .td2-navbox-current'), card=tabs[i].closest('.td2-navbox-card');
          require(nav.dataset.target.endsWith('#'+v.name.zh) && card.classList.contains('td2-navbox-current'),'current navigation');
          const icon=nav.querySelector('.td2-navbox-icon img').currentSrc;
          const heading=sources[i].previousElementSibling;
          require(heading.matches('.td2-source-heading') && heading.textContent.trim()===v.name.zh &&
            heading.querySelector('.td2-icon img').currentSrc===icon && card.querySelector('.td2-navbox-icon img').currentSrc===icon,'variant source heading and icon');
          const sourceIcon=sources[i].querySelector('p img');
          const reward=v.specialization || (!v.campaign && !v.expansion && !v.specialization_only && v.cost?.amount ? v.cost : null);
          require(reward?assetIs(sourceIcon,reward.asset_ref):!sourceIcon,'acquisition source icon');
          const sourceText=sources[i].textContent;
          if(v.pickup) require(sourceText.includes('中央公园，拾取嚎叫'),'interactive pickup reward');
          if(v.mission) require(sourceText.includes(v.mission.name.zh),'direct mission reward');
          if(v.guardian) require(sourceText.includes(v.guardian.area.zh) && sourceText.includes(v.guardian.name.zh),'guardian reward');
          if(reward && reward===v.cost){
            const box=sourceIcon.getBoundingClientRect();
            require(box.width===24 && box.height===24,'shared inline currency icon size');
            require(sourceText.includes('解锁平台时可任选一个分支') && sourceText.includes('追加分支消耗') &&
              sourceText.includes(v.cost.name.zh+' × '+v.cost.amount),'quartermaster first choice and additional cost');
          }
          const headSpec=active.querySelector('.td2-skill-inspector-head > .td2-skill-inspector-spec');
          require(Boolean(headSpec)===Boolean(v.specialization),'specialization icon on the variant head card');
          if(v.specialization) {
            const mark=nav.querySelector('.td2-navbox-slot-watermark'), image=mark.querySelector('img');
            const box=mark.getBoundingClientRect();
            require(assetIs(image,v.specialization.asset_ref) && box.width===32 && box.height===32 &&
              getComputedStyle(mark).opacity==='0.16' && getComputedStyle(image).filter==='brightness(0)','selected specialization watermark');
            require(getComputedStyle(nav.querySelector('.td2-navbox-icon')).opacity==='1','full-strength variant icon');
            const head=headSpec.parentElement.getBoundingClientRect(), spec=headSpec.getBoundingClientRect(), specImage=headSpec.querySelector('img');
            require(assetIs(specImage,v.specialization.asset_ref) && headSpec.getAttribute('aria-label')===v.specialization.name.zh &&
              headSpec.title===v.specialization.name.zh && head.right-spec.right<=20 && spec.left>head.left+head.width/2 &&
              Math.abs((spec.top+spec.bottom-head.top-head.bottom)/2)<2,'specialization icon at the right of the head card');
          }
          require(sources[i].closest('[data-panel]')===active && sources[i].offsetHeight>0,'source follows variant');
          for(const mode of ['pve','pvp']) {
            all('.td2-brand-mode-controls button').find(b=>b.textContent.trim().toLowerCase()===mode).click();
            const block=active.querySelector('.td2-skill-mode:not([hidden])');
            require(block.dataset.skillMode===mode,'mode');
            const scroll=block.querySelector('.td2-skill-scroll'), tierHeading=block.querySelector('.td2-skill-tiers-head');
            require(tierHeading.firstChild.textContent==='技能分阶' && !tierHeading.querySelector('img'),'tier heading without a core icon');
            const statsHead=block.querySelector('.td2-skill-stats-head');
            require(statsHead.firstChild.textContent==='数值' && !statsHead.querySelector('img,.td2-skill-meter') &&
              statsHead.nextElementSibling.matches('.td2-weapon-stats'),'standalone stats heading');
            require(scroll.querySelector('table').getBoundingClientRect().width+1>=scroll.clientWidth,'full-width tier table');
            const radios=all('[role=radio]',block), stats=all('[data-attribute]',block);
            const expected=v.stats.values[mode], columns=v.stats.attributes;
            require(radios.length===expected.length && stats.length===columns.length,'native matrix dimensions');
            const nativeTiers=mode==='pvp' && v.tiers.pvp_override ? v.tiers.pvp_override : v.tiers.pve;
            const headers=all('th[scope=col]',block).slice(1).map(th=>th.textContent);
            require(headers.length===new Set(headers).size,'unique tier column names');
            const track=block.querySelector('.td2-skill-tierbar .td2-skill-meter');
            require(track && tierHeading.firstChild.textContent==='技能分阶' && !scroll.querySelector('.td2-skill-meter') &&
              all('.td2-skill-meter',block).length===1,'one meter after the tier heading text');
            require(track.parentElement.previousElementSibling===tierHeading,'meter beneath tier heading');
            const segments=all('i',track), reference=segments.map(n=>n.getBoundingClientRect());
            for(const [tier,row] of expected.entries()) {
              radios[tier].click();
              const bounds=track.getBoundingClientRect();
              require(segments.length===v.tiers.pve.length-meter.excluded_unlocks &&
                all('.filled',track).length===Math.min(tier,segments.length),'lit segment count');
              require(Math.abs(bounds.width/bounds.height-meter.width/meter.height)<.1,'native meter aspect ratio');
              segments.forEach((segment,i)=>{
                const cell=segment.getBoundingClientRect(),ref=reference[i];
                const offset=Math.max(Math.abs(cell.left-ref.left),Math.abs(cell.right-ref.right));
                tally.maxOffset=Math.max(tally.maxOffset,offset);
                require(cell.width>2*cell.height && offset<.1,
                  'unaligned meter segment '+i+' in tier '+tier);
              });
              require(radios[tier].getAttribute('aria-checked')==='true' &&
                radios.filter(r=>r.getAttribute('aria-checked')==='true').length===1,'tier selection');
              const overcharged=tier>segments.length, state=overcharged?'超载':'分阶 '+tier;
              require(track.getAttribute('aria-label')===state && track.title===state &&
                track.classList.contains('is-overcharged')===overcharged,'current tier and overcharge');
              const native=tier?nativeTiers[tier-1]:null, bonuses=new Map();
              for(const [uid,effect] of Object.entries(native?.effects||{})){
                const attr=attrs[uid];
                let label=attr.label.zh;
                if(v.name.zh==='瞬发' && label==='最大目标数'){
                  label+=attr.key.includes('_platform_')?'（平台）':'（瞬发）';
                }
                require(!bonuses.has(label) && headers.includes(label),'native tier effect '+uid);
                const value=effect.components ? effect.components.reduce((n,r)=>n+r.value,0) : effect.value;
                bonuses.set(label,[value,attr]);
              }
              all('td',radios[tier]).forEach((td,k)=>{
                const native=bonuses.get(headers[k]),text=td.textContent;
                if(!native) require(text==='—','absent tier effect');
                else {
                  const [raw,attr]=native,units=suffix(attr);
                  const num=/^[+-]?[\d,.]+/u.exec(text)?.[0] || '';
                  require(num && text.slice(num.length)===units && !text.includes(' / '),'tier suffix '+headers[k]);
                  require(Math.abs(Number(num.replaceAll(',',''))-raw*(attr.bonus==='Percentage'?100:1))<=.5*10**(-attr.decimals)+1e-7,
                    'tier amount '+headers[k]+' '+text);
                }
                tally.tierCells++;
              });
              for(const [j,raw] of row.entries()) {
                const a=attrs[columns[j]], cell=stats[j];
                const actual=cell.querySelector('[data-tier-values]').textContent;
                require(cell.dataset.attribute===columns[j] && cell.querySelector('dt').textContent===a.label.zh,'field order');
                if(raw===null) {
                  require(actual==='—' && !cell.querySelector('small:not([hidden],.td2-skill-base)'),'unresolved value with no suffix');
                  tally.missing++;
                } else {
                  const units=suffix(a);
                  require((cell.querySelector('small:not([hidden],.td2-skill-base)')?.textContent||'')===units,'panel unit '+a.key);
                  const digits=Math.max(a.decimals,['秒','米'].includes(units) && a.key!=='pulse_howl_mark_radius_Final'?1:0);
                  require((actual.split('.')[1]||'').length===digits,'panel precision '+a.key);
                  const steps={Ceiling:1,Floor:1,Nearest:1,NearestTenth:.1,NearestHalf:.5};
                  let n=raw*(a.bonus==='Percentage'?100:1);
                  const step=steps[a.rounding];
                  if(step) {
                    const nearest=a.rounding==='Ceiling'?Math.ceil:a.rounding==='Floor'?Math.floor:Math.round;
                    n=nearest(n/step)*step;
                  }
                  const parsed=Number(actual.replaceAll(',',''));
                  require(Math.abs(parsed-n)<=.5*10**(-a.decimals)+1e-7, v.name.zh+' '+mode+' '+tier+' '+a.key+' '+actual+' / '+raw);
                }
                tally.readings++;
              }
              tally.states++;
            }
          }
        }
        return tally;
      },{family,attrs:records.attributes,pools:records.attachments.pools,meter:records.tier_meter,expertiseLimit,assetNames,notes,expectedMods});
      const lastTab=page.locator('[role=tab]').last();
      if (family.variants.length>1) await lastTab.click();
      const heading=page.getByRole('heading',{level:2,name:/^技能属性/});
      const workbench=page.locator('.td2-skill-workbench');
      const headingBox=await heading.boundingBox(), benchBox=await workbench.boundingBox();
      await checkWorkbenchGap(page);
      assert(headingBox && benchBox &&
        headingBox.y+headingBox.height<=benchBox.y && Math.abs(headingBox.x-benchBox.x)<1 &&
        Math.abs(headingBox.width-benchBox.width)<1,'visible full-width chapter above workbench');
      assert.equal(await heading.getByRole('button').count(),0);
      assert(await workbench.isVisible(),'static workbench');
      assert(await page.getByRole('heading',{level:2,name:/^改造模块/}).isVisible(),'next chapter stays visible');
      const contents=page.locator('#toc a');
      await contents.last().click();
      assert(await heading.evaluate(el=>el.getBoundingClientRect().bottom<0),'scrolled below the chapter');
      await contents.first().click();
      await page.waitForFunction(()=>decodeURIComponent(location.hash)==='#技能属性' &&
        document.getElementById('技能属性').getBoundingClientRect().top>=-1 &&
        document.getElementById('技能属性').getBoundingClientRect().top<innerHeight/2);
      assert(await workbench.isVisible(),'the first TOC item reaches the chapter');
      assert.equal(await lastTab.getAttribute('aria-selected'),'true','TOC preserves selected variant');
      results.families++; results.variants+=family.variants.length;
      results.tierSelections+=checks.states; results.statReadings+=checks.readings; results.tierCells+=checks.tierCells; results.unresolved+=checks.missing;
      results.models+=checks.models; results.treeRewards+=checks.rewards; results.skins+=checks.skins;
      results.phoenixes+=checks.phoenixes; results.notes+=checks.notes;
      results.maxSegmentOffsetPx=Math.max(results.maxSegmentOffsetPx,checks.maxOffset);
    }
    assert.deepEqual([results.families,results.variants,results.statReadings,results.unresolved,results.models,
      results.treeRewards,results.skins,results.phoenixes,results.notes],[12,49,3990,0,113,12,62,4,8]);
    await captureReleaseEvidence(page,base,dir,records,weaponPage,results,familyUrl);
    const shield = familyUrl('护盾');
    const active = page.locator('[data-panel]:not([hidden])');
    await page.route(shield.href, async route=>{
      const response=await route.fetch();
      const html=(await response.text()).replace('</head>', '<link rel="canonical" href="'+shield.href+'#突袭者"></head>');
      await route.fulfill({response,body:html});
    });
    await page.goto(shield.href);
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await active.getAttribute('id'),'突袭者','Huiji redirect fragment precedes the address bar update');
    await page.goto('about:blank');
    await page.goto(shield.href+'#'+encodeURIComponent('反弹护盾'));
    assert.equal(await active.getAttribute('id'),'偏移');
    await page.unroute(shield.href);
    const bulwark=page.getByRole('tab',{name:'堡垒',exact:true});
    await bulwark.click();
    const pointer=await bulwark.evaluate(link=>{
      const card=link.closest('.td2-navbox-card'), nav=document.querySelector('.td2-skill-nav .td2-navbox-current');
      return [getComputedStyle(card).outlineStyle,getComputedStyle(link).outlineStyle,getComputedStyle(link,'::after').outlineStyle,
        getComputedStyle(card).backgroundColor===getComputedStyle(nav,'::after').backgroundColor];
    });
    assert.deepEqual(pointer,['none','none','none',true],'mouse selection uses navbox fill without a focus outline');
    await bulwark.press('ArrowRight');
    assert.equal(await active.getAttribute('id'),'十字军');
    assert(await page.getByRole('tab',{name:'十字军',exact:true}).evaluate(link=>{
      const ring=getComputedStyle(link,'::after');
      return link.matches(':focus-visible') && ring.outlineStyle==='solid' &&
        ring.outlineColor!==getComputedStyle(link.closest('.td2-navbox-card')).backgroundColor;
    }),'distinct keyboard focus');
    await page.goBack();
    assert.equal(await active.getAttribute('id'),'堡垒');
    const first=active.locator('[data-skill-mode=pve] [role=radio]').first();
    await first.focus(); await first.press('End');
    assert.equal(await active.locator('[data-skill-mode=pve] .td2-skill-meter').getAttribute('aria-label'),'超载');
    await page.locator('[data-panel]').nth(3).dispatchEvent('beforematch');
    assert.equal(await active.getAttribute('id'),'突袭者');
    const rail = await page.locator('.td2-skill-rail-card:visible').first().evaluate(card=>{
      const a=card.getBoundingClientRect(), b=card.querySelector('.td2-skill-card-head').getBoundingClientRect();
      return [b.left-a.left,a.right-b.right];
    });
    assert(rail.every(delta=>Math.abs(delta)<=1.1),'structural divider reaches both frame edges');
    await page.goto(shield.href);
    const shieldTable=await active.locator('[data-skill-mode=pve] .td2-skill-tiers').evaluate(t=>
      [t.clientWidth,t.parentElement.clientWidth]);
    assert.equal(shieldTable[0],shieldTable[1],'shield table fills workbench without scrolling on desktop');
    results.shieldTableWidthPx=shieldTable[0];
    await page.locator('[data-skill-mode=pve] tr[data-tier="6"]').first().click();
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:path.join(dir,'护盾-桌面.png')});
    await active.locator('[data-skill-mode=pve] .td2-skill-tiers').screenshot({path:path.join(dir,'技能分阶-护盾.png')});
    for(const width of [1440,1100]){
      await page.setViewportSize({width,height:950});
      await page.goto(base.href);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'index width '+width);
      await page.screenshot({path:path.join(dir,'技能索引-'+width+'.png')});
      for(const [family,variant] of [['脉冲','扫描'],['脉冲','嚎叫'],['蜂窝','恢复'],['护盾','堡垒']]){
        await page.goto(familyUrl(family,variant).href);
        await page.waitForSelector('.td2-skill-ready');
        await page.evaluate(()=>window.scrollTo(0,0));
        assert.equal(await active.getAttribute('id'),variant);
        assert(await page.locator('#toc').isVisible(),'desktop sidebar '+width);
        const layout=await page.locator('.td2-skill-tabs').evaluate(t=>{
          const tabs=[...t.children],rows=new Map();
          for(const child of tabs){const top=child.getBoundingClientRect().top;rows.set(top,(rows.get(top)||0)+1);}
          const area=document.querySelector('#content').getBoundingClientRect();
          return {rows:[...rows.values()],overflow:document.documentElement.scrollWidth>innerWidth,
            clipped:t.getBoundingClientRect().right>area.right+1 || t.scrollWidth>t.clientWidth+1};
        });
        assert(!layout.overflow && !layout.clipped,family+' content bounds '+width);
        if(family==='脉冲'||family==='蜂窝') assert(layout.rows.reduce((a,b)=>a+b,0)===6 && layout.rows.every((n,i)=>i===layout.rows.length-1?n<=layout.rows[0]:n===layout.rows[0]),'six tiles wrap at the available width '+width);
        if(variant==='嚎叫'){
          const block=active.locator('[data-skill-mode=pve]');
          await block.locator('tr[data-tier="1"]').evaluate(row=>row.click());
          assert.deepEqual((await block.locator('th[scope=col]').allTextContents()).slice(1),['标记范围','电击效果持续时间','装甲伤害','神经过载']);
          assert.equal(await block.locator('tr[data-tier="1"] td').first().textContent(),'+24%');
        }
        await page.screenshot({path:path.join(dir,family+'-'+variant+'-'+width+'.png')});
        if(variant==='嚎叫') await active.locator('[data-skill-mode=pve] .td2-skill-tiers').screenshot({path:path.join(dir,'嚎叫-分阶表-'+width+'.png')});
        if(variant==='扫描'){
          const block=active.locator('[data-skill-mode=pve]'), title=block.locator('.td2-talent-title').first();
          assert.equal(await title.evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
          await block.locator('tr[data-tier="7"]').evaluate(row=>row.click());
          assert.equal(await title.evaluate(el=>getComputedStyle(el).color),await block.locator('dd').first().evaluate(el=>getComputedStyle(el).color));
        }
      }
    }
    const widths=[320,390,456,457,482,499,600,678,747,768,960,1024,1100];
    results.maxRailEdgeOffsetPx=0;
    for(const width of widths) {
      await page.setViewportSize({width,height:850});
      const checkAll=width===390 || width===747;
      for(const family of (checkAll?families:families.filter(f=>['护盾','蜂窝','无人机','智能掩护'].includes(f.name.zh)))) {
        const name=family.name.zh || family.name.en;
        await page.goto(familyUrl(family).href);
        await checkWorkbenchGap(page);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' viewport '+width);
        const panel=page.locator('[data-panel]:not([hidden]) .td2-skill-mode:not([hidden])');
        assert.equal(await panel.locator('.td2-skill-tierbar .td2-skill-meter:visible').count(),1);
        assert.equal(await panel.locator('tbody .td2-skill-meter').count(),0);
        const tabs=page.locator('.td2-skill-tab [role=tab]');
        const count=checkAll ? await tabs.count() : 1;
        for(let index=0;index<count;index++) {
          if(index) await tabs.nth(index).evaluate(tab=>tab.click());
          const [hero,...cards]=await page.locator('.td2-skill-rail').evaluate(rail=>[
            rail.querySelector('.td2-skill-family'),...rail.querySelectorAll('[data-for-variant]:not([hidden]) .td2-skill-rail-card')
          ].map(node=>node.getBoundingClientRect().toJSON()));
          const first=cards[0], where=name+' '+index+' @ '+width;
          assert(cards.length>0 && cards.every((card,i)=>!i ||
            (card.left===first.left && card.right===first.right && cards[i-1].bottom<card.top)),'stacked variant cards '+where);
          const contentWidth=await page.locator('.td2-skills').evaluate(el=>el.clientWidth);
          if(contentWidth>980) {
            assert(hero.bottom<first.top && hero.left===first.left && hero.right===first.right,'three-card column '+where);
          } else {
            const offset=Math.abs(hero.top-first.top);
            assert(hero.right<first.left && offset<.1,'flush adjacent cards '+where);
            results.maxRailEdgeOffsetPx=Math.max(results.maxRailEdgeOffsetPx,offset);
          }
        }
        if(checkAll) await tabs.first().evaluate(tab=>tab.click());
        if((width===747 || width===390) && name==='护盾') {
          await page.locator('.td2-skill-rail').screenshot({path:path.join(dir,'护盾-资料卡-'+width+'.png')});
        }
        if(width===482 && name==='蜂窝'){
          await panel.locator('[data-tier="4"]').click();
          await panel.screenshot({path:path.join(dir,'蜂窝-窄屏分阶.png')});
          await page.locator('.td2-skill-skin').first().scrollIntoViewIfNeeded();
          await page.screenshot({path:path.join(dir,'蜂窝-窄屏皮肤.png')});
        }
        if(width===390 && name==='无人机') await page.screenshot({path:path.join(dir,'无人机-窄屏.png')});
      }
    }
    await page.emulateMedia({media:'print'});
    const allPrinted=await page.locator('[data-panel]').evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).display!=='none'&&getComputedStyle(n).contentVisibility!=='hidden'));
    assert(allPrinted,'print hidden variants');
    const basic=await browser.newContext({javaScriptEnabled:false});
    const nojs=await basic.newPage();
    await nojs.goto(shield.href);
    assert.equal(await nojs.locator('[data-panel]:visible').count(),4);
    assert.equal(await nojs.locator('.td2-skill-mode:visible').count(),8);
    await basic.close();
    assert.deepEqual(faults,[]);
    results.images=pictures.size;
    results.viewports=[...widths,1440];
    results.keyboard=results.history=results.alias=results.beforematch=results.print=results.noJavaScript=true;
    fs.writeFileSync(path.join(dir,'result.json'),JSON.stringify(results,null,2)+'\n');
    const images=fs.readdirSync(dir).filter(f=>f.endsWith('.png')).sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
    const links=images.map(f=>'<figure><a href="'+encodeURIComponent(f)+'"><img loading="lazy" src="'+
      encodeURIComponent(f)+'" alt="'+f.slice(0,-4)+'"><figcaption>'+f.slice(0,-4)+'</figcaption></a></figure>').join('');
    fs.writeFileSync(path.join(dir,'index.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" '+
      'content="width=device-width, initial-scale=1"><title>技能页面 · Edge 验收截图</title><style>body{background:#191919;color:#eee;'+
      'font:16px/1.5 system-ui,sans-serif;margin:2rem}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:1.2rem}'+
      'figure{margin:0}img{width:100%;height:12rem;object-fit:contain;background:#121212}a{color:#ffab51}</style>'+
      '<h1>技能页面 · Edge 验收截图</h1><p><a href="result.json">查看核对统计</a></p><main>'+links+'</main></html>');
    console.log(JSON.stringify(results));
  } finally {
    await browser.close();
  }
}
async function captureReleaseEvidence(page,base,dir,records,weaponPage,results,familyUrl) {
  const shot=(element,name)=>element.screenshot({path:path.join(dir,name+'.png'),animations:'disabled'});
  const visit=async(family,variant)=>{
    const url=familyUrl(family,variant);
    await page.goto(url.href);
    await page.waitForSelector('.td2-skill-ready');
    await page.locator('.mw-parser-output img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
  };
  await visit('脉冲','嚎叫');
  for(const [mode,radii] of [['PvE',[20,25,29,34,39,44,49,66]],['PvP',[10,12,15,17,20,22,24]]]){
    await page.locator('.td2-brand-mode-controls button').filter({hasText:new RegExp('^'+mode+'$')}).click();
    const panel=page.locator('[data-panel]:not([hidden]) .td2-skill-mode:visible');
    const radius=panel.locator('[data-attribute="9E75F5EF69B2AF79000375E7DD855100"]');
    for(const [i,n] of radii.entries()){
      await panel.locator('[role=radio]').nth(i).evaluate(row=>row.click());
      assert.equal(await radius.locator('[data-tier-values]').textContent(),String(n));
      assert.equal(await radius.locator('small:not(.td2-skill-base)').textContent(),'米');
      await shot(panel,'嚎叫-'+mode+'-'+(i===7?'超载':'分阶'+i));
    }
  }
  await page.locator('.td2-brand-mode-controls button').filter({hasText:'PvE'}).click();
  for(const family of ['护盾','无人机']){
    await visit(family);
    await shot(page.locator('.td2-skill-skins'),family+'-圆框皮肤');
  }
  for(const [family,slotName] of [['脉冲','线圈槽位'],['化学物质发射器','']]){
    await visit(family);
    const target=slotName?page.locator('.td2-skill-mod').filter({hasText:slotName}).filter({hasText:'指向型发射器'}):
      page.locator('.td2-skill-mod').filter({hasText:'碳黑填料'});
    assert.equal(await target.count(),1,family+' modifier evidence');
    await target.locator('.td2-skill-models > .mw-collapsible-toggle').click();
    await shot(target,family+'-插件型号与加成');
  }
  const owners=Object.values(records.families);
  for(const owner of owners){
    const family=owner.name.zh;
    if(!['脉冲','蜂窝','无人机','萤火虫','智能掩护'].includes(family)) continue;
    await visit(family);
    const refs=page.locator('.mw-references-wrap').filter({has:page.locator('.reference-text')});
    await shot(refs,family+'-注释正文');
    const backrefs=await refs.locator('li').evaluateAll(rows=>rows.map(row=>row.querySelector('.mw-cite-backlink a').hash));
    for(const hash of backrefs){
      await refs.locator('a[href="'+hash+'"]').click();
      const mark=page.locator(hash);
      assert(await mark.isVisible(),'backlink opens annotated panel '+hash);
      const section=mark.locator('xpath=ancestor::*[contains(@class,"td2-skill-overview") or contains(@class,"td2-skill-tiers-head") or contains(@class,"td2-skill-mod-line")][1]');
      const variant=await mark.evaluate(el=>el.closest('[data-panel]')?.id);
      await shot(section,family+'-'+(variant||'偏离持续时间')+'-脚注位置');
      const body=await mark.locator('a').getAttribute('href');
      await mark.locator('a').click();
      assert(await page.locator(body).isVisible(),'forward note link '+body);
    }
  }
  if(weaponPage){
    const url=new URL(weaponPage,base);
    assert.equal(url.origin,base.origin);
    await page.goto(url.href);
    const gallery=page.locator('.td2-weapon-skins').first();
    assert(await gallery.isVisible(),'weapon skin gallery');
    await gallery.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
    const before=await shot(gallery,'武器皮肤-对照');
    const widths=await gallery.locator('.td2-weapon-skin-art').evaluateAll(arts=>arts.map(art=>{
      const img=art.querySelector('img'),s=getComputedStyle(img);
      return [s.maskImage,s.borderRadius,Math.abs(img.getBoundingClientRect().width-art.getBoundingClientRect().width)];
    }));
    assert(widths.length && widths.every(([mask,radius,delta])=>mask==='none' && radius==='0px' && delta<1));
    const count=await page.evaluate(()=>{
      const sheet=[...document.styleSheets].find(s=>s.href?.endsWith('/reader.css'));
      const rules=[...sheet.cssRules];
      let count=0;
      for(let i=rules.length-1;i>=0;i--) if(rules[i].selectorText?.includes('.td2-skills .td2-skill-skin')){
        sheet.deleteRule(i);count++;
      }
      return count;
    });
    assert(count>0 && before.equals(await gallery.screenshot({animations:'disabled'})),'weapon gallery pixels before and after removing all skill-skin selectors');
    results.weaponControl={page:weaponPage,skins:widths.length,identicalPixels:true};
  }
}

main().catch(e=>{console.error(e);process.exitCode=1;});
