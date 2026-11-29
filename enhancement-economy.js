"use strict";
// Current level -> next ordinary enhancement. Evidence: reference/sword-raising-2026-11-29.json.
// This table intentionally does not change attack, workshop fees or journey/promotion growth.
const EnhancementEconomy = (() => {
  const version = "sword-raising-2026-11-29-r2";
  const costs = Object.freeze([1,2,3,5,7,10,15,20,30,40,50,200,400,100000,250000,500000,1000000,2500000,6000000,15000000]);
  const successes = Object.freeze([100,100,100,95,90,85,80,75,70,60,50,40,30,20,10,5,4,3,2,1]);
  const sales = Object.freeze([0,150,400,800,1500,3000,5000,8000,15000,30000,50000,100000,250000,500000,1000000,2500000,5000000,15000000,50000000,100000000,300000000]);
  function quote(level) {
    if (!Number.isInteger(level) || level < 0 || level >= 20) return null;
    const success = successes[level], drop = level >= 10 ? 10 : 0, destroy = level >= 11 ? 5 : 0;
    return {cost:costs[level], success, hold:100-success-drop-destroy, drop, destroy};
  }
  function sale(level) {
    return Number.isInteger(level) && level >= 0 && level <= 20 ? sales[level] : 0;
  }
  return Object.freeze({version,costs,successes,sales,quote,sale});
})();
if (typeof module !== "undefined") module.exports = EnhancementEconomy;
