'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

test('a cutout touching every edge keeps its atlas and picking coordinates inside the source', async () => {
  const source = readFileSync(join(__dirname,'../ui/tier-range/scene.js'),'utf8');
  let bounds, pixels;
  const context = {
    drawImage() {},
    getImageData(x,y,w,h) {
      bounds = [x,y,w,h];
      pixels = new Uint8ClampedArray(w*h*4);
      // The key colour is read at (0,0). Touch the top and left independently.
      for (const i of [5,4*w,w*h-1]) pixels.set([255,255,255,255],i*4);
      return {data:pixels};
    },
    putImageData() {}
  };
  const loadArt = vm.runInNewContext(source+'\nloadArt', {
    catalog:{one:{views:['view'],icon:'sheet',rect:[0,0,1,1],tier:1}},
    document:{createElement:()=>({getContext:()=>context})},
    Image:class { async decode() {} }
  });
  const {deck:[card]} = await loadArt(name=>name);
  const [,,w,h] = bounds;
  assert.deepEqual([...card.rect],bounds);
  assert.equal(card.hit(0,4.5/h),1);
  assert.equal(card.hit(5.5/w,0),1);
  assert.equal(card.hit(1-Number.EPSILON,1-Number.EPSILON),1);
  assert.equal(card.hit(0,0),0);
  assert.equal(pixels[(4*w-1)*4+3],0,'outline must not wrap into the previous row');
});
