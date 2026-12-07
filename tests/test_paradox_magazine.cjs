const {before,test}=require('node:test');
const assert=require('node:assert/strict');
let ParadoxMagazine,EquivalentMagazine,parityProbability,formatExpectedShots;
before(async()=>({ParadoxMagazine,EquivalentMagazine,parityProbability,formatExpectedShots}=await import('../simulator/paradox.mjs')));
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+' vs '+b);

// Independent backward equations for an arbitrary per-shot reward at ammo j.
function solve(limit,p,reward) {
  const matrix=Array.from({length:limit},(_,i)=>{
    const row=Array(limit+1).fill(0);
    row[i]=1;
    if(i)row[i-1]-=1-p;
    row[Math.min(limit-1,i+1)]-=p;
    row[limit]=reward(i+1);
    return row;
  });
  for(let i=0;i<limit;i++){
    const pivot=matrix[i][i];
    for(let j=i;j<=limit;j++)matrix[i][j]/=pivot;
    for(let k=0;k<limit;k++)if(k!==i){
      const factor=matrix[k][i];
      for(let j=i;j<=limit;j++)matrix[k][j]-=factor*matrix[i][j];
    }
  }
  return [0,...matrix.map(row=>row[limit])];
}

test('binomial odd mass and stable finite capacity include last-round returns, overflow and exceptional limits',()=>{
  for(const p of [0,.06,.12,.36,.5,.76,1]){
    near(parityProbability(p,8),[8,56,56,8].reduce((s,c,i)=>s+c*p**(2*i+1)*(1-p)**(7-2*i),0));
    assert.equal(parityProbability(p,1),p);
  }
  assert.ok(parityProbability(1e-20,8)>0);
  for(const [limit,p] of [[1,0],[1,.9],[8,.12],[8,parityProbability(.36,8)],[11,parityProbability(.12,8)],
    [50,.36],[12,.5-1e-12],[12,.5+1e-12],[5,.7]]){
    const m=new ParadoxMagazine(limit,p),means=solve(limit,p,()=>1);
    const upper=solve(limit,p,j=>Number(j>limit/2));
    for(let a=0;a<=limit;a++){
      near(m.summary(a).expectedShots,means[a]);
      near(m.visitsBetween(Math.floor(limit/2)+1,limit,a),upper[a]);
    }
  }
  assert.equal(new ParadoxMagazine(50,.5).summary(50).expectedShots,2550);
  assert.equal(new ParadoxMagazine(8,1).summary(0).expectedShots,0);
  assert.equal(formatExpectedShots(new ParadoxMagazine(8,1).summary(8)),'∞');
  const huge=new ParadoxMagazine(1000,.99).summary(1000);
  assert.ok(huge.log10Shots>1900 && !formatExpectedShots(huge).includes('∞'));
  assert.equal(formatExpectedShots(new ParadoxMagazine(8,parityProbability(.36,8)).summary(8)),'71');
});

test('integer cycles converge by ammo state for full loads, partial reloads and genuine external grants',()=>{
  for(const [limit,initial,p] of [[8,8,parityProbability(.12,8)],[8,8,parityProbability(.36,8)],
    [11,10,parityProbability(.12,8)],[11,2,.42],[50,50,.36],[9,9,0],[5,2,.6]]){
    const m=new ParadoxMagazine(limit,p),schedule=new EquivalentMagazine(m);
    const rounds=1200,hist=Array(limit+1).fill(0);
    for(let round=0;round<rounds;round++){
      let ammo=initial;
      schedule.supply(0,ammo);
      while(ammo){
        hist[ammo]++;
        ammo=schedule.returns(ammo)?Math.min(limit,ammo+1):ammo-1;
      }
    }
    for(let j=1;j<=limit;j++)assert.ok(Math.abs(hist[j]-rounds*m.visitsAt(j,0,initial))<5);
    near(hist.reduce((a,b)=>a+b)/rounds,m.summary(initial).expectedShots,.0005);
  }
  const model=new ParadoxMagazine(11,.42);
  const whole=new EquivalentMagazine(model),partial=new EquivalentMagazine(model);
  whole.supply(0,10);partial.supply(0,3);partial.supply(3,11);partial.supply(11,10);
  let a=10;
  while(a){
    const grant=whole.returns(a);
    assert.equal(partial.returns(a),grant);
    a=grant?Math.min(11,a+1):a-1;
  }
});
