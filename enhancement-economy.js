"use strict";
// Current level -> next ordinary enhancement. Evidence: reference/sword-raising-2026-11-29.json.
// This table intentionally does not change attack, workshop fees or journey/promotion growth.
const EnhancementEconomy = (() => {
  const version = "sword-raising-2026-11-30-guards";
  const costs = Object.freeze([1,2,3,5,7,10,15,20,30,40,50,200,400,100000,250000,500000,1000000,2500000,6000000,15000000]);
  const successes = Object.freeze([100,100,100,95,90,85,80,75,70,60,50,40,30,20,10,5,4,3,2,1]);
  const sales = Object.freeze([0,150,400,800,1500,3000,5000,8000,15000,30000,50000,100000,250000,500000,1000000,2500000,5000000,15000000,50000000,100000000,300000000]);
  function quote(level) {
    if (!Number.isInteger(level) || level < 0 || level >= 20) return null;
    const success = successes[level], drop = level >= 10 ? 10 : 0, destroy = level >= 11 ? 5 : 0;
    return {cost:costs[level], success, hold:100-success-drop-destroy, drop, destroy};
  }
  function activeGuards(s) {
    return s.enabled.map((on, i) => on && s.charms[i] > 0);
  }
  function guardedQuote(s, base) {
    const [spirit, smith, god] = activeGuards(s);
    const drop = spirit || god ? 0 : base.drop || 0;
    const destroy = smith || god ? 0 : base.destroy || 0;
    return {...base, baseCost:base.cost, cost:god ? 0 : base.cost, drop, destroy,
      hold:100 - base.success - drop - destroy};
  }
  // ST1: an equipped 10% forge scroll multiplies the table's success by 1.1 (cap 100).
  // The added share comes out of "hold"; drop and destroy stay as the table has them.
  // Screens and the strike read this one function, so the shown odds are the rolled odds.
  function scrollActive(s, base) {
    return !!(s.scrollOn && s.scrolls > 0 && base.success < 100);
  }
  function scrolledQuote(s, base) {
    if (!scrollActive(s, base)) return {...base, scrolled:false};
    const success = Math.min(100, Math.round(base.success * 110) / 100);
    const out = {...base, success, scrolled:true};
    if (base.hold !== undefined) out.hold = base.hold - (success - base.success);
    return out;
  }
  function spendScroll(s) {
    s.scrolls--;
    if (!s.scrolls) s.scrollOn = false;
    return " · 10% 주문서 −1 (잔여 " + s.scrolls.toLocaleString("ko-KR") + "장)";
  }
  function rollOutcome(chances, roll) {
    if (roll < chances.success) return "success";
    if (chances.destroy > 0 && roll >= 100 - chances.destroy) return "destroy";
    if (chances.drop > 0 && roll >= 100 - chances.destroy - chances.drop) return "drop";
    return "hold";
  }
  const blessings = Object.freeze(["정령의 가호", "대장장이의 가호", "신의 가호"]);
  function spendGuard(s, outcome) {
    let slot;
    if (s.enabled[2] && s.charms[2] > 0) slot = 2;
    else if (outcome === "drop") slot = 0;
    else if (outcome === "destroy") slot = 1;
    else return "";
    if (!s.enabled[slot] || !s.charms[slot]) return "";
    s.charms[slot]--;
    if (!s.charms[slot]) s.enabled[slot] = false;
    return " · " + blessings[slot] + " −1 (잔여 " + s.charms[slot].toLocaleString("ko-KR") + "개)";
  }
  function sale(level) {
    return Number.isInteger(level) && level >= 0 && level <= 20 ? sales[level] : 0;
  }
  return Object.freeze({version,costs,successes,sales,quote,sale,activeGuards,guardedQuote,scrollActive,scrolledQuote,spendScroll,rollOutcome,spendGuard,blessings});
})();
if (typeof module !== "undefined") module.exports = EnhancementEconomy;
