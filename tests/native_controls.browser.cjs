// Run from the repository root with the project's Playwright browser environment.
const assert = require('node:assert/strict');
const {firefox, webkit} = require('playwright');
const {launchChrome} = require('../tools/chrome.cjs');

const controls = `<select><optgroup label="分组"><option>当前</option><option>正常</option>
  <option disabled>禁用</option></optgroup><optgroup disabled label="不可用"><option>禁用组</option></optgroup></select>
  <input type="text" placeholder="输入"><textarea placeholder="输入"></textarea>
  <input type="checkbox"><input type="radio"><input type="date"><input type="file">
  <input type="password"><input type="submit"><button>操作</button><button disabled>禁用</button>`;

async function styles(locator, pseudo) {
  return locator.evaluateAll((nodes, pseudo) => nodes.map(node => {
    const {color, backgroundColor, colorScheme, opacity, outlineStyle, appearance, borderRadius} = getComputedStyle(node, pseudo);
    return {color, backgroundColor, colorScheme, opacity, outlineStyle, appearance, borderRadius};
  }), pseudo);
}

async function check(engine, browser, width) {
  const page = await browser.newPage({viewport: {width, height: 850}});
  try {
    await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
      <header><input type="search"></header><form id="editform">${controls}</form>
      <dialog open><button>关闭</button></dialog>
      <main><section class="td2-control-palette" style="background:#191919;color:#eee">${controls}</section>
      <section data-td2-js-editor><textarea placeholder="输入"></textarea></section></main>`);
    for (const path of ['tools/equipment/preview-skin.css','wiki/pages/site/Common.css','ui/editor/editor.css'])
      await page.addStyleTag({path});
    await page.addScriptTag({path:'ui/editor/src/ui-primitives.js'});
    await page.evaluate(() => {
      const field = TD2EditorLab.uiPrimitives.create(document).ReferenceList({
        id:'reference', label:'引用', choices:[{id:'a', label:'选项', group:'分组'}],
        getSelected:()=>[], setSelected(){}, addLabel:'添加',
      });
      document.querySelector('[data-td2-js-editor]').append(field.element);
    });
    const platform = page.locator('header input, #editform *, dialog button');
    const original = await styles(platform);
    const editorOption = page.locator('#reference optgroup option');
    const whiteField = page.locator('[data-td2-js-editor] textarea');
    const [before] = await styles(editorOption);
    const [editorField] = await styles(whiteField);
    await page.addStyleTag({path:'ui/brand-sets/brand-sets.css'});
    assert.deepEqual(await styles(platform), original);
    await page.locator('dialog').evaluate(dialog => dialog.close());
    assert.deepEqual(await styles(whiteField), [editorField]);
    const [after] = await styles(editorOption);
    assert.equal(after.color, 'rgb(245, 245, 245)');
    assert.equal(after.backgroundColor, 'rgb(32, 33, 36)');
    const root = page.locator('.td2-control-palette');
    const select = root.locator('select');
    const normal = root.locator('option').nth(1);
    assert.deepEqual(await styles(normal), [after]);
    assert.equal((await styles(root.locator('optgroup').first()))[0].color, after.color);
    for (const index of [2,3]) assert.equal((await styles(root.locator('option').nth(index)))[0].color,'rgb(155, 159, 165)');
    await select.selectOption({label:'正常'});
    assert.equal((await styles(normal))[0].backgroundColor,'rgb(255, 106, 19)');
    await select.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    assert.equal((await styles(select))[0].outlineStyle,'solid');
    await select.evaluate(node => { node.disabled = true; });
    assert.equal((await styles(normal))[0].color,'rgb(155, 159, 165)');
    assert.equal((await styles(normal))[0].backgroundColor,after.backgroundColor);
    for (const type of ['date','file','password','submit']) {
      assert.equal((await styles(root.locator('input[type='+type+']')))[0].color,after.color);
    }
    const button = root.getByRole('button',{name:'操作'});
    await button.hover();
    assert.equal((await styles(button))[0].backgroundColor,'rgb(55, 57, 62)');
    assert.equal((await styles(root.locator('button:disabled')))[0].color,'rgb(155, 159, 165)');
    const checkbox = root.getByRole('checkbox');
    const radio = root.getByRole('radio');
    assert.notEqual((await styles(radio))[0].appearance,'none');
    await checkbox.hover();
    assert.equal(await checkbox.evaluate(el=>getComputedStyle(el).borderTopColor),'rgb(255, 255, 255)');
    await checkbox.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    assert.equal((await styles(checkbox))[0].outlineStyle,'solid');
    await page.keyboard.press('Space');
    assert.ok(await checkbox.isChecked());
    assert.equal((await styles(checkbox))[0].backgroundColor,'rgb(255, 106, 19)');
    assert.match(await checkbox.evaluate(el=>getComputedStyle(el,'::before').clipPath),/^polygon/);
    for (const role of ['checkbox','radio']) {
      const box = root.getByRole(role);
      await box.check();
      assert.ok(await box.isChecked());
      assert.equal((await styles(box))[0].colorScheme,'dark');
      await box.evaluate(node => { node.disabled = true; });
      assert.ok(await box.isDisabled());
      assert.equal((await styles(box))[0].color,'rgb(155, 159, 165)');
    }
    assert(Number((await styles(checkbox))[0].opacity)<1);
    await page.evaluate(()=>{
      for (const name of ['td2-atlas','td2-calculator','td2-damage-simulator']) {
        const sample=document.createElement('div');
        if(name==='td2-damage-simulator')sample.id=name;else sample.className=name;
        sample.innerHTML='<input type="checkbox" checked>';
        document.querySelector('main').append(sample);
      }
    });
    const owned = page.locator('main input[type=checkbox]');
    const states = await styles(owned);
    assert.equal(states.length,4);
    assert(states.every(s=>s.appearance==='none'&&s.borderRadius==='0px'&&s.backgroundColor==='rgb(255, 106, 19)'));
    assert.deepEqual(await styles(platform),original);
    if(engine==='chrome'){
      await page.emulateMedia({forcedColors:'active'});
      assert((await styles(owned)).every(s=>s.appearance==='auto'));
      assert(await owned.evaluateAll(xs=>xs.every(x=>x.checked&&getComputedStyle(x,'::before').content==='none')));
      await page.emulateMedia({forcedColors:'none'});
    }
    const text = root.locator('input[type=text]');
    assert.equal((await styles(text))[0].color, after.color);
    const [placeholder] = await styles(text,'::placeholder');
    assert.equal(placeholder.opacity, '1');
    return {engine, version:browser.version(), width, editorOptionBefore:before, editorOptionAfter:after,
      darkPlaceholder:placeholder.color, lightEditorPlaceholder:(await styles(whiteField,'::placeholder'))[0].color};
  } finally { await page.close(); }
}

(async () => {
  const engines = process.argv.slice(2);
  for (const engine of engines.length ? engines : ['chrome']) {
    assert(['chrome','firefox','webkit'].includes(engine), 'Expected chrome, firefox or webkit');
    const browser = engine === 'chrome' ? await launchChrome() : await ({firefox,webkit}[engine]).launch();
    try { for (const width of [1440,390]) console.log(JSON.stringify(await check(engine,browser,width))); }
    finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
