"use strict";
// A persisted payment schedule, separate from the combat RNG and equipment ledger.
const LootDelivery = (() => {
  const gold = typeof module!=="undefined" ? require("./monster-gold-equations.js") : MonsterGoldEquations;
  const weights = [2200,1700,800,600,2500,600,100,800,100,600];
  const count = run => run.kills + run.bossWins;
  const portion = (budget, n, total) => Math.floor(budget / total) * n + Math.floor((budget % total) * n / total);
  function create(run, budget, options) {
    let draw=0;
    const random = () => {
      // Mix every seed before drawing: adjacent map seeds must not bias the first roll.
      let n=(run.seed ^ 0xa341316c ^ Math.imul(++draw,0x9e3779b9))>>>0;
      n=Math.imul(n^(n>>>16),0x85ebca6b);
      n=Math.imul(n^(n>>>13),0xc2b2ae35);
      return ((n^(n>>>16))>>>0)/4294967296;
    };
    let emberN = 0, emberAt = 0;
    const startCount = count(run), remaining = 63 - startCount;
    if (random() < (run.tier % 5 === 0 ? .4 : .2)) {
      let value = random() * weights.reduce((a,b) => a+b,0);
      emberN = weights.findIndex(w => (value -= w) < 0) + 1;
      emberAt = startCount + 1 + Math.floor(random() * remaining);
    }
    const legacy={version:1,startCount,budget,paid:0,emberN,emberAt,emberPaid:false};
    if(options?.goldRules!==1)return legacy;
    if(startCount!==0)throw RangeError("New gold policy starts at admission");
    return {...legacy,...gold.quote(run,options.multiplier),version:2,paidIds:[]};
  }
  function valid(run) {
    const d = run.delivery, integer = (n,min,max) => Number.isSafeInteger(n) && n >= min && n <= max;
    if(d?.version===2){
      if(d.startCount!==0 || !gold.validQuote(run,d) || !Array.isArray(d.paidIds) ||
          !Array.isArray(run.defeatedIds) || d.paidIds.length!==count(run) || d.paidIds.length!==run.defeatedIds.length ||
          d.paidIds.some((id,i)=>!integer(id,1,63)||id!==run.defeatedIds[i]) ||
          new Set(d.paidIds).size!==d.paidIds.length ||
          d.paid!==d.paidIds.reduce((sum,id)=>sum+d.goldById[id],0))return false;
      const expected=create({...run,kills:0,bossWins:0},420);
      return d.emberN===expected.emberN && d.emberAt===expected.emberAt && typeof d.emberPaid==="boolean" &&
        d.emberPaid===!!(d.emberN && count(run)>=d.emberAt);
    }
    if (!d || d.version !== 1 || !integer(d.startCount,0,62) || d.startCount > count(run) ||
        !integer(d.budget,63,Number.MAX_SAFE_INTEGER) || !integer(d.emberN,0,10) ||
        typeof d.emberPaid !== "boolean") return false;
    if (d.paid !== portion(d.budget,count(run)-d.startCount,63-d.startCount)) return false;
    const expected=create({...run,kills:d.startCount,bossWins:0},d.budget);
    if(d.emberN!==expected.emberN || d.emberAt!==expected.emberAt)return false;
    if (!d.emberN) return d.emberAt === 0 && !d.emberPaid;
    return integer(d.emberAt,d.startCount+1,63) && d.emberPaid === (count(run) >= d.emberAt);
  }
  const payment = (run,id,ordinal) => run.delivery.version===2 ? run.delivery.goldById[id] :
    portion(run.delivery.budget,ordinal,63-run.delivery.startCount)-run.delivery.paid;
  return {create,valid,count,portion,payment};
})();
if (typeof module !== "undefined") module.exports = LootDelivery;
