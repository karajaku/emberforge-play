"use strict";

// Diamonds and the main guide's reward ledger (docs/diamond-draw/plan.md §5.1, §5.2, §8).
// s.diamond = {version, seed, earned, spent, draws}: the balance is earned − spent and is never stored.
// s.guideRewards = {version, claimed:[guide id…]}: a guide pays once, when its saved fact is true.
// Every fact below is something a save keeps once it becomes true, so a claim never depends on which card stands.
const Diamond = (() => {
  const data = typeof module !== "undefined" ? require("./diamond-data.js") : DiamondData;
  const {draw, wallet, guide} = data.params;
  const range = key => data.definitions.find(row => row.key === key).range;
  const skills = s => Object.values(s.skillLoadout ?? {}).filter(row => row && typeof row === "object");
  const facts = Object.freeze({
    "main.gear.draw": s => s.equipmentDraw?.reviewed === true,
    "main.awakening.first": s => s.mainEntry?.awakeningGuide === "done",
    "main.essence.craft": s => s.essences?.used === true,
    "main.skill.equip": s => skills(s).some(row => row.hit >= 1),
    "main.skill.merge": s => skills(s).some(row => row.hit >= 2),
    "main.skill.draw": s => s.skillDraw?.result?.status === "done",
    "main.awakening.craft": s => s.mainEntry?.extraAwakeningCraft === true,
  });
  // Read each time: a grant of 0 switches that guide's reward off, and all zeros switch diamonds off entirely.
  const grants = () => guide.grants.filter(row => row.diamond > 0);
  const claimed = s => s.guideRewards?.claimed ?? [];
  const frontier = s => (s.mapHunt?.highest ?? 0) + 1;

  function status(s) {
    const a = s.diamond;
    return {owned:!!a, balance:a ? a.earned - a.spent : 0, earned:a?.earned ?? 0, spent:a?.spent ?? 0, draws:a?.draws ?? 0,
      cap:wallet.cap, price:draw.price, counts:[...draw.counts], openStage:draw.openStage, open:frontier(s) >= draw.openStage,
      free:draw.free === 1, seed:a?.seed ?? seedOf(s)};
  }
  // Guides that can be claimed now, in the table's order.
  const claimable = s => grants().filter(row => facts[row.id](s) && !claimed(s).includes(row.id));
  function remaining(s) {
    const left = grants().filter(row => !claimed(s).includes(row.id));
    return {count:left.length, diamond:left.reduce((sum, row) => sum + row.diamond, 0)};
  }
  // FNV-1a over a string the save keeps for good. Neither a claim nor a diamond draw calls the world's random.
  function seedOf(s) {
    let hash = 0x811c9dc5;
    for (const ch of String(s.hunting?.id ?? s.created ?? "") + "|diamond") {
      hash ^= ch.codePointAt(0);
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }
  function claim(s, id) {
    const row = claimable(s).find(one => one.id === id);
    if (!row) return {ok:false, message:"받을 수 있는 가이드 보상이 없습니다."};
    const now = status(s);
    if (now.balance + row.diamond > wallet.cap) return {ok:false, message:"다이아를 더 가질 수 없습니다."};
    const a = s.diamond ??= {version:1, seed:seedOf(s), earned:0, spent:0, draws:0};
    (s.guideRewards ??= {version:1, claimed:[]}).claimed.push(row.id);
    a.earned += row.diamond;
    // Before the diamond draw opens, the notice says when it does (the stage is the data's).
    const use = frontier(s) >= draw.openStage ? "장비 뽑기에 씁니다" : draw.openStage + "단계부터 장비 뽑기에 씁니다";
    return {ok:true, id:row.id, diamond:row.diamond, message:"다이아 " + row.diamond + " · " + use};
  }
  // Called by the draw only after its quote passed.
  function charge(s, cost, count) {
    s.diamond.spent += cost;
    s.diamond.draws += count;
  }

  const whole = n => Number.isSafeInteger(n) && n >= 0;
  // "ok", "future" (a newer build's save) or "corrupt". The bounds come from the data's ranges, not its current
  // values, so retuning a price or a grant never breaks an existing save.
  function check(s) {
    const a = s.diamond, ledger = s.guideRewards;
    if (a === undefined && ledger === undefined) return "ok";
    if (a?.version > 1 || ledger?.version > 1) return "future";
    if (!ledger || typeof ledger !== "object" || Array.isArray(ledger) || Object.keys(ledger).length !== 2 ||
        ledger.version !== 1 || !Array.isArray(ledger.claimed) || ledger.claimed.length > 64 ||
        ledger.claimed.some(id => typeof id !== "string") || new Set(ledger.claimed).size !== ledger.claimed.length) return "corrupt";
    if (ledger.claimed.some(id => !guide.grants.some(row => row.id === id))) return "future";
    if (a === undefined) return ledger.claimed.length ? "corrupt" : "ok";
    const [low, high] = range("draw.price");
    if (!a || typeof a !== "object" || Array.isArray(a) || Object.keys(a).length !== 5 || a.version !== 1 ||
        !Number.isInteger(a.seed) || a.seed < 0 || a.seed > 0xffffffff || ![a.earned, a.spent, a.draws].every(whole) ||
        a.spent > a.earned || a.earned - a.spent > range("wallet.cap")[1] || a.spent < a.draws * low || a.spent > a.draws * high ||
        !ledger.claimed.length || a.earned > ledger.claimed.length * range("guide.grants")[1]) return "corrupt";
    return "ok";
  }
  return {data, facts, status, claimable, remaining, claim, charge, check};
})();

if (typeof module !== "undefined") module.exports = Diamond;
