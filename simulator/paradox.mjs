import {check,integer,number} from './contracts.mjs';

const SHERIFF='B005013568FF5A9000038847C1515E5E';
const edgeOffset=j=>(j*0.6180339887498949)%1;

export function loadedMagazineCapacity(fighter) {
  let capacity=fighter.panel.magazine;
  for(const {def,control} of fighter.controls){
    if(control.mode!=='max' || !def.hasDynamicState)continue;
    if(def.adapter==='overflow')capacity=Math.floor(capacity*(1+def.params[0]));
    if(def.adapter==='pakhan')capacity+=Math.floor((fighter.native?.magazine??fighter.panel.magazine)*def.params[0]*def.params[1]);
  }
  return capacity;
}

export function parityProbability(p,trials) {
  number(p,'悖论单次判定概率',0,1);
  if(trials===1)return p;
  check(trials===8,'未支持的悖论齐射模型');
  return -Math.expm1(trials*Math.log1p(-2*Math.min(p,1-p)))/2;
}

// A discharge costs one. A successful request returns two, clipped at limit.
// Net downward crossings of edge j equal 1{from < j <= to} for an added load.
// Thus (1-P)v[j] = 1{from < j <= to} + P*v[j-1], including at the reflecting top.
export class ParadoxMagazine {
  constructor(limit,probability) {
    this.limit=integer(limit,'返弹上限',1);
    this.probability=number(probability,'悖论有效概率',0,1);
    this.r=probability/(1-probability);
    this.logR=Math.log(this.r);
  }
  // 1 + r + ... + r^(n-1). Use the descending form above unity.
  geometric(n) {
    if(!n)return 0;
    if(this.r===1)return n;
    if(this.r>1)return Math.pow(this.r,n-1)*Math.expm1(-n*this.logR)/Math.expm1(-this.logR);
    return Math.expm1(n*this.logR)/(this.r-1);
  }
  sumGeometric(n) {
    if(n<=1)return n;
    if(this.r===1)return n*(n+1)/2;
    const m=Math.floor(n/2);
    const even=(1+Math.pow(this.r,m))*this.sumGeometric(m)+m*this.geometric(m);
    return n%2?even+this.geometric(n):even;
  }
  visitsAt(j,from,to) {
    if(j<=from || to<=from)return 0;
    return this.geometric(Math.min(j,to)-from)*Math.pow(this.r,Math.max(0,j-to))/(1-this.probability);
  }
  visitsBetween(first,last,initial) {
    if(!initial || first>last)return 0;
    if(this.probability===1)return last===this.limit?Infinity:Math.max(0,last-Math.max(first,initial)+1);
    const end=Math.min(last,initial),n=Math.max(0,end-first+1);
    const below=n?n*this.geometric(first-1)+Math.pow(this.r,first-1)*this.sumGeometric(n):0;
    const above=Math.max(first,initial+1);
    const tail=above<=last?this.geometric(initial)*Math.pow(this.r,above-initial)*this.geometric(last-above+1):0;
    return (below+tail)/(1-this.probability);
  }
  summary(initial) {
    integer(initial,'初始装填量',0,this.limit);
    const expectedShots=this.visitsBetween(1,this.limit,initial);
    // An upward-biased finite chain can exceed Number.MAX_VALUE. Its mean is
    // still finite; beyond that magnitude the omitted linear term is sub-ulp.
    const log10Shots=!Number.isFinite(expectedShots) && this.probability<1
      ? ((this.limit+1)*this.logR+Math.log(-Math.expm1(-initial*this.logR))-
        2*Math.log(this.r-1)-Math.log1p(-this.probability))/Math.LN10:null;
    return {returnLimit:this.limit,initial,probability:this.probability,expectedShots,log10Shots,
      eventualDepletion:initial===0 || this.probability<1};
  }
  shotShare(first,last,summary) {
    if(Number.isFinite(summary.expectedShots))return this.visitsBetween(first,last,summary.initial)/summary.expectedShots;
    if(this.probability===1)return last===this.limit?1:0;
    return Math.exp((last-this.limit)*this.logR)*-Math.expm1(-(last-first+1)*this.logR);
  }
}

export function fighterParadox(fighter,capacity=fighter.panel.magazine) {
  const p=fighter.prototypeAugments?.paradoxChance??0;
  if(!p)return null;
  check(fighter.prototypeAugments.paradoxRefill===2,'悖论补弹数已变化，请复核有限弹容模型');
  const trials=fighter.panel.pellets;
  if(trials!==1 && !(fighter.category==='Shotgun' && trials===8 &&
    ['SemiAutoFireEvent','FullAutoFireEvent'].includes(fighter.panel.mode)))return null;
  // Both range recordings show 10 on the panel, 10 after reloading, and 11 on
  // the HUD. Use that observed ceiling only for the corresponding Sheriff setup.
  const limit=capacity===10 && (fighter.native?.uid===SHERIFF || fighter.uid===SHERIFF)?11:capacity;
  return new ParadoxMagazine(limit,parityProbability(p,trials));
}

export function formatExpectedShots({expectedShots,log10Shots}) {
  if(Number.isFinite(expectedShots))return String(Math.floor(expectedShots));
  if(log10Shots==null)return '∞';
  const exponent=Math.floor(log10Shots);
  return Math.pow(10,log10Shots-exponent).toFixed(2)+' × 10^'+exponent;
}

// Integer representative walk. Each supply credits the expected visits of the
// additional rounds only. Carry transition remainders through reloads. The
// final downward exit from each state stays available until its returns are used.
export class EquivalentMagazine {
  constructor(model) {
    this.model=model;
    this.supplies=new Map();
    this.states=new Map();
  }
  supply(from,to) {
    if(to===from)return;
    // A marked kill can replace a chambered or overfilled magazine as well
    // as topping one up. Remove the corresponding unused transition shares.
    const count=to>from?1:-1;
    if(count<0)[from,to]=[to,from];
    const key=from+'/'+to;
    let entry=this.supplies.get(key);
    if(!entry){entry={from,to,count:0};this.supplies.set(key,entry);}
    entry.count+=count;
    for(const cell of this.states.values())this.credit(cell,entry,count);
    if(!entry.count)this.supplies.delete(key);
  }
  credit(cell,{from,to},count) {
    const {model}=this,p=model.probability,j=cell.ammo;
    cell.upTarget+=count*p*model.visitsAt(j,from,to);
    cell.downTarget+=count*((from<j && j<=to?1:0)+p*model.visitsAt(j-1,from,to));
  }
  returns(ammo) {
    const p=this.model.probability;
    if(!p || p===1)return p===1;
    // Dynamic overfilled magazines spend their excess normally before the
    // Paradox return ceiling becomes reachable again.
    if(ammo>this.model.limit)return false;
    let cell=this.states.get(ammo);
    if(!cell) {
      cell={ammo,up:0,down:0,upTarget:0,downTarget:0};
      for(const grant of this.supplies.values())this.credit(cell,grant,grant.count);
      this.states.set(ammo,cell);
    }
    // Use the same rounding at both ends of each up/down edge. Staggering
    // adjacent edges avoids synchronising all fractional rounds in one reload.
    const ups=Math.floor(cell.upTarget+edgeOffset(ammo))-cell.up;
    const downs=Math.floor(cell.downTarget+edgeOffset(ammo-1))-cell.down;
    if(ups>0 && (downs<=1 || (cell.up+cell.down+1)*p>=cell.up+0.5)){
      cell.up++;return true;
    }
    cell.down++;return false;
  }
}
