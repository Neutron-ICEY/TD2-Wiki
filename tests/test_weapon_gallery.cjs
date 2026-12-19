const {test}=require('node:test');
const assert=require('node:assert/strict');
const {rows,skinCatalog}=require('../tools/equipment/weapons.cjs');
const database=require('../tools/equipment/database.cjs').load();
const skins=skinCatalog();
const images=new Map(require('../tools/identity.cjs').registry().filter(r=>r.kind==='assets').map(r=>[r.id,r.title.slice(5)]));
const families=Object.values(database.entities).filter(e=>e.template==='武器信息');

test('weapon galleries preserve applicable UIDs and the registered images for each model',()=>{
  const seen=new Set();
  for(const family of families){
    const models=family.collections.武器型号资料.rows.map(r=>r.data);
    const projected=rows(family,undefined,{},skins);
    const exclusive=new Set(models.flatMap(m=>(m.skins||[]).filter(s=>s.preattached&&s.tags.some(t=>t.startsWith('Skin_Named_Exclusive_'))).map(s=>s.uid)));
    for(const [i,model] of models.entries()){
      const applicable=(model.skins||[]).filter(s=>!exclusive.has(s.uid)||s.preattached);
      const ids=new Set(applicable.map(s=>s.uid));
      const cards=projected[i].skins;
      assert.equal(cards.length,ids.size,model.装备名称);
      for(const uid of ids){
        const entry=skins.get(uid);
        const card=cards.find(c=>c.image===images.get(entry.asset_ref));
        assert(card?.image,model.装备名称+' / '+uid);
        assert.equal(card.name,applicable.find(s=>s.uid===uid).name);
        assert.equal(card.en,entry.english_name);
        assert.equal(!!card.swatch,entry.image_method==='texture_cover');
        seen.add(uid);
      }
    }
  }
  assert.deepEqual(seen,new Set(skins.keys()));
});

test('ACS-12 variants order attached, reward and shared skins and collapse duplicate UIDs',()=>{
  const family=structuredClone(families.find(e=>e.fields.装备名称==='ACS-12'));
  const models=family.collections.武器型号资料.rows;
  for(const {data} of models)data.skins.push({...data.skins[0],preattached:false});
  const [base,left,roll,broker]=rows(family,undefined,{},skins);
  assert.deepEqual([base,left,roll,broker].map(r=>r.skins.length),[5,4,6,8]);
  assert.deepEqual(left.skins.slice(1),base.skins.slice(0,3));
  assert.deepEqual(roll.skins.slice(1),base.skins);
  assert.deepEqual(broker.skins.slice(3),base.skins);
  assert.deepEqual(broker.skins.slice(0,3).map(s=>s.en),['Stack Broker - Bronze','Stack Broker - Silver','Stack Broker - Gold']);
  assert.notEqual(left.image,base.image);
  assert.equal(roll.image,base.image);
  assert(roll.skins[0].swatch);
});
