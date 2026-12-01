'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

async function main() {
  const [url, output] = process.argv.slice(2);
  const base = new URL(url);
  assert.equal(base.hostname, '127.0.0.1');
  const root = path.resolve(__dirname, '../..');
  const dir = path.resolve(root, output);
  assert(dir.startsWith(path.join(root, 'dist')+path.sep));
  fs.mkdirSync(dir);
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  const records = read('data/skills/records.json');
  const entries = read('publishing/registry.json').entries;
  const expertiseLimit = read('data/brand-sets/equipment-base-rules.json').expertise.max_level;
  const families = Object.values(records.families);
  const iconIds = families.flatMap(f=>[f.symbol_ref, ...f.variants.flatMap(v=>
    v.specialization ? [v.symbol_ref,v.specialization.asset_ref] : [v.symbol_ref])]);
  const assets = new Map(entries.filter(r=>r.kind==='assets').map(r=>[r.id,r]));
  const assetNames = Object.fromEntries(Object.keys(records.media).map(id=>[id,path.basename(assets.get(id).source)]));
  const browser = await chromium.launch({channel:'msedge'});
  const faults = [], pictures = new Set();
  const results = {families:0, variants:0, tierSelections:0, statReadings:0, unresolved:0, models:0, treeRewards:0, skins:0, maxSegmentOffsetPx:0};
  try {
    const context = await browser.newContext({viewport:{width:1440,height:1000}, deviceScaleFactor:2, reducedMotion:'reduce'});
    await context.route('**/*',route => new URL(route.request().url()).origin===base.origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror',e => faults.push(e.message));
    page.on('response',r => { if (r.status()>=400) faults.push(r.status()+' '+r.url()); });
    await page.goto(base.href);
    const collectImages = async () => {
      const loaded = await page.locator('.mw-parser-output img').evaluateAll(async images=>{
        await Promise.all(images.map(img=>img.decode()));
        return images.map(img=>new URL(img.currentSrc).pathname);
      });
      loaded.forEach(src=>pictures.add(src));
    };
    await collectImages();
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
    for (const [id,family] of Object.entries(records.families)) {
      const name = entries.find(r=>r.kind==='pages' && r.related_entity===id).title;
      const address = new URL(name+'.html',base);
      assert(destinations.some(link=>decodeURI(link).split('#')[0]===name+'.html'),name+' index');
      await page.goto(address.href);
      await page.waitForSelector('.td2-skills.td2-skill-ready');
      await collectImages();
      const checks = await page.evaluate(({family,attrs,pools,meter,expertiseLimit,assetNames})=>{
        const all=(selector,node=document)=>Array.from(node.querySelectorAll(selector));
        const require=(condition,message)=>{if(!condition)throw Error(family.name.zh+' '+message);};
        const assetIs=(img,id)=>img && decodeURIComponent(new URL(img.currentSrc).pathname).endsWith('/images/'+assetNames[id]);
        const tally={states:0,readings:0,missing:0,models:0,rewards:0,skins:0,maxOffset:0};
        const tabs=all('[role=tab]'), root=document.querySelector('.td2-skills');
        require(tabs.length===family.variants.length,'tab count');
        require(!root.querySelector('.td2-skill-rail details') && !root.textContent.includes('手柄操作'),'keyboard controls only');
        const gallery=all('.td2-weapon-skin-card',root);
        require(gallery.length===family.skins.length,'all native skin items');
        gallery.forEach((card,i)=>{
          const art=card.querySelector('.td2-weapon-skin-art'), img=art.querySelector('img');
          const rect=art.getBoundingClientRect(), pic=img.getBoundingClientRect();
          require(assetIs(img,family.skins[i].asset_ref) && img.naturalWidth===img.naturalHeight,'original square canvas');
          require(rect.width>0 && Math.abs(rect.width-rect.height)<1 &&
            Math.abs(rect.x-pic.x)<1 && Math.abs(rect.width-pic.width)<1 && Math.abs(rect.height-pic.height)<1,'edge-to-edge skin art');
          tally.skins++;
        });
        const definitions=family.sockets.filter(s=>s.slot!=='SkillSkin'), mods=all('.td2-weapon-mod',root);
        require(mods.length===definitions.length,'mod slot count');
        mods.forEach((mod,i)=>{
          const slot=definitions[i];
          all('.td2-bonus-line',mod).forEach((row,j)=>{
            const ids=Object.values(slot.panel_links)[j], icons=all('.td2-skill-mod-variants img',row);
            require(icons.length===(ids.length===tabs.length?0:ids.length),'variant qualifiers');
            icons.forEach((img,k)=>{
              const v=family.variants.find(v=>v.uid===ids[k]);
              require(assetIs(img,v.symbol_ref) && img.alt===v.name.zh,'mod variant icon and name');
            });
          });
          const details=mod.querySelector('details');
          details.open=true;
          const items=all('li',details);
          require(items.length===slot.mods.length,'model count');
          items.forEach((li,j)=>{
            const model=slot.mods[j], label=li.querySelector('.td2-skill-mod-name'), effect=li.querySelector('.td2-skill-mod-effects');
            const spec=label.querySelector('.td2-icon');
            require(label.textContent===(model.name.zh || model.name.embedded),'model name on its own');
            require(Boolean(spec)===Boolean(model.specialization),'specialization reward identity');
            if(spec){
              const image=spec.querySelector('img'), text=document.createRange();
              text.selectNodeContents(label.firstChild);
              const words=text.getBoundingClientRect(), badge=image.getBoundingClientRect();
              require(assetIs(image,model.specialization.asset_ref) && image.alt===model.specialization.name.zh &&
                spec.title===image.alt && badge.left>=words.right && badge.width>0 &&
                Math.abs((badge.top+badge.bottom-words.top-words.bottom)/2)<2,'inline tree reward icon');
              tally.rewards++;
            }
            require(!effect.textContent.includes('随机一项'),'model bonuses without a pool prefix');
            const rolls=Object.values(model.qualities||{}).flat(), fixed=model.fixed_bonuses||[];
            for(const a of fixed) require(effect.textContent.includes(attrs[a.attribute].label.zh),'fixed attribute');
            for(const r of rolls){
              const keys=r.preset?[r.preset]:r.pools.flatMap(p=>pools[p].map(a=>a.myAttribute));
              for(const id of keys) require(effect.textContent.includes(attrs[id].label.zh.replace(/[：: ]+$/u,'')),'model attribute');
            }
            if(!rolls.length && !fixed.length) require(effect.textContent==='词条待确认','unknown mod');
            tally.models++;
          });
          details.open=false;
        });
        const sources=all('.td2-acquisition-result',root);
        require(sources.length===tabs.length,'acquisition entry count');
        for(const mark of all('.td2-skill-tab:not(.td2-navbox-current) .td2-navbox-slot-watermark',root)){
          require(getComputedStyle(mark).opacity==='0.16' && getComputedStyle(mark.querySelector('img')).filter==='none',
            'unselected tab watermark');
        }
        for (const [i,v] of family.variants.entries()) {
          tabs[i].click();
          require(tabs.filter(t=>t.ariaSelected==='true').length===1 && tabs[i].ariaSelected==='true','tab selection');
          const active=root.querySelector('[data-panel]:not([hidden])');
          require(active.id===v.name.zh && active.dataset.panel===v.uid.toLowerCase(),'active panel');
          const rail=root.querySelector('[data-for-variant]:not([hidden])');
          require(rail.dataset.forVariant===active.dataset.panel,'active controls');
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
          if(v.mission) require(sourceText.includes(v.mission.name.zh),'direct mission reward');
          if(v.guardian) require(sourceText.includes(v.guardian.area.zh) && sourceText.includes(v.guardian.name.zh),'guardian reward');
          if(reward && reward===v.cost){
            const box=sourceIcon.getBoundingClientRect();
            require(box.width===24 && box.height===24,'shared inline currency icon size');
            require(sourceText.includes('解锁平台时可任选一个分支') && sourceText.includes('追加分支消耗') &&
              sourceText.includes(v.cost.name.zh+' × '+v.cost.amount),'quartermaster first choice and additional cost');
          }
          if(v.specialization) {
            for(const current of [card,nav]){
              const mark=current.querySelector('.td2-navbox-slot-watermark'), image=mark.querySelector('img');
              const box=mark.getBoundingClientRect();
              require(assetIs(image,v.specialization.asset_ref) && box.width===32 && box.height===32 &&
                getComputedStyle(mark).opacity==='0.16' && getComputedStyle(image).filter==='brightness(0)','selected specialization watermark');
              require(getComputedStyle(current.querySelector('.td2-navbox-icon')).opacity==='1','full-strength variant icon');
            }
          }
          if(i>0) require(heading.previousElementSibling.matches('.td2-divider-soft'),'source divider');
          for(const mode of ['pve','pvp']) {
            all('.td2-brand-mode-controls button').find(b=>b.textContent.trim().toLowerCase()===mode).click();
            const block=active.querySelector('.td2-skill-mode:not([hidden])');
            require(block.dataset.skillMode===mode,'mode');
            const scroll=block.querySelector('.td2-skill-scroll'), tierHeading=scroll.previousElementSibling;
            require(tierHeading.textContent.trim()==='技能分阶' && !tierHeading.querySelector('img'),'tier heading without a core icon');
            const statsHead=block.querySelector('.td2-skill-stats-head');
            require(statsHead.textContent.trim()==='数值' && !statsHead.querySelector('img,.td2-skill-meter') &&
              statsHead.nextElementSibling.matches('.td2-weapon-stats'),'standalone stats heading');
            require(scroll.querySelector('table').getBoundingClientRect().width+1>=scroll.clientWidth,'full-width tier table');
            const radios=all('[role=radio]',block), stats=all('[data-attribute]',block);
            const expected=v.stats.values[mode], columns=v.stats.attributes;
            require(radios.length===expected.length && stats.length===columns.length,'native matrix dimensions');
            const track=tierHeading.querySelector('.td2-skill-meter');
            require(track && tierHeading.firstChild.textContent==='技能分阶' && !scroll.querySelector('.td2-skill-meter') &&
              all('.td2-skill-meter',block).length===1,'one meter after the tier heading text');
            const titleText=document.createRange();
            titleText.selectNodeContents(tierHeading.firstChild);
            const gap=track.getBoundingClientRect().left-titleText.getBoundingClientRect().right;
            require(gap>=0 && gap<=16,'meter adjacent to the heading');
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
              for(const [j,raw] of row.entries()) {
                const a=attrs[columns[j]], cell=stats[j];
                const actual=cell.querySelector('[data-tier-values]').textContent;
                require(cell.dataset.attribute===columns[j] && cell.querySelector('dt').textContent===a.label.zh,'field order');
                if(raw===null) {
                  require(actual==='待确认','unresolved value');
                  tally.missing++;
                } else {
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
      },{family,attrs:records.attributes,pools:records.attachments.pools,meter:records.tier_meter,expertiseLimit,assetNames});
      results.families++; results.variants+=family.variants.length;
      results.tierSelections+=checks.states; results.statReadings+=checks.readings; results.unresolved+=checks.missing;
      results.models+=checks.models; results.treeRewards+=checks.rewards; results.skins+=checks.skins;
      results.maxSegmentOffsetPx=Math.max(results.maxSegmentOffsetPx,checks.maxOffset);
    }
    const shield = new URL('技能-护盾.html',base);
    await page.goto(shield.href+'#'+encodeURIComponent('反弹护盾'));
    const active = page.locator('[data-panel]:not([hidden])');
    assert.equal(await active.getAttribute('id'),'偏移');
    const bulwark=page.getByRole('tab',{name:'堡垒',exact:true});
    await bulwark.click();
    const pointer=await bulwark.evaluate(link=>{
      const card=link.closest('.td2-navbox-card'), nav=document.querySelector('.td2-skill-nav .td2-navbox-current');
      return [getComputedStyle(card).outlineStyle,getComputedStyle(link).outlineStyle,getComputedStyle(link,'::after').outlineStyle,
        getComputedStyle(card).backgroundColor===getComputedStyle(nav).backgroundColor];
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
    const widths=[320,390,456,457,482,499,600,678,747,768,960,1024];
    results.maxRailEdgeOffsetPx=0;
    for(const width of widths) {
      await page.setViewportSize({width,height:850});
      const checkAll=width===390 || width===747;
      for(const name of (checkAll?families.map(f=>f.name.zh):['护盾','蜂窝','无人机','智能掩护'])) {
        await page.goto(new URL('技能-'+name+'.html',base).href);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' viewport '+width);
        const panel=page.locator('[data-panel]:not([hidden]) .td2-skill-mode:not([hidden])');
        assert.equal(await panel.locator('.td2-skill-tiers-head .td2-skill-meter:visible').count(),1);
        assert.equal(await panel.locator('tbody .td2-skill-meter').count(),0);
        const tabs=page.getByRole('tab');
        const count=checkAll ? await tabs.count() : 1;
        for(let index=0;index<count;index++) {
          if(index) await tabs.nth(index).evaluate(tab=>tab.click());
          const [hero,...cards]=await page.locator('.td2-skill-rail').evaluate(rail=>[
            rail.querySelector('.td2-skill-family'),...rail.querySelectorAll('[data-for-variant]:not([hidden]) .td2-skill-rail-card')
          ].map(node=>node.getBoundingClientRect().toJSON()));
          const first=cards[0], last=cards.at(-1), where=name+' '+index+' @ '+width;
          assert(cards.length>0 && cards.every((card,i)=>!i ||
            (card.left===first.left && card.right===first.right && cards[i-1].bottom<card.top)),'stacked variant cards '+where);
          if(width<=456 || width>960) {
            assert(hero.bottom<first.top && hero.left===first.left && hero.right===first.right,'three-card column '+where);
          } else {
            const offset=Math.max(Math.abs(hero.top-first.top),Math.abs(hero.bottom-last.bottom));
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
          await page.locator('.td2-weapon-skin-card').first().scrollIntoViewIfNeeded();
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
    console.log(JSON.stringify(results));
  } finally {
    await browser.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
