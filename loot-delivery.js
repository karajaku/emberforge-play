"use strict";
// A persisted payment schedule, separate from the combat RNG and equipment ledger.
const LootDelivery = (() => {
  const weights = [2200,1700,800,600,2500,600,100,800,100,600];
  const count = run => run.kills + run.bossWins;
  const portion = (budget, n, total) => Math.floor(budget / total) * n + Math.floor((budget % total) * n / total);
  function create(run, budget) {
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
    return {version:1,startCount,budget,paid:0,emberN,emberAt,emberPaid:false};
  }
  function valid(run) {
    const d = run.delivery, integer = (n,min,max) => Number.isSafeInteger(n) && n >= min && n <= max;
    if (!d || d.version !== 1 || !integer(d.startCount,0,62) || d.startCount > count(run) ||
        !integer(d.budget,63,Number.MAX_SAFE_INTEGER) || !integer(d.emberN,0,10) ||
        typeof d.emberPaid !== "boolean") return false;
    if (d.paid !== portion(d.budget,count(run)-d.startCount,63-d.startCount)) return false;
    const expected=create({...run,kills:d.startCount,bossWins:0},d.budget);
    if(d.emberN!==expected.emberN || d.emberAt!==expected.emberAt)return false;
    if (!d.emberN) return d.emberAt === 0 && !d.emberPaid;
    return integer(d.emberAt,d.startCount+1,63) && d.emberPaid === (count(run) >= d.emberAt);
  }
  return {create,valid,count,portion};
})();
if (typeof module !== "undefined") module.exports = LootDelivery;
