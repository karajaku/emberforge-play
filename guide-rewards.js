"use strict";

// The rewards a first-journey card shows (docs/tutorial-guide/reward-button-plan.md §4.2·4.7). No DOM: the forest's
// card (first-forest-view.js) draws these, and tests/guide-rewards.test.cjs checks them against the board.
// Every amount is read from the rules (first-journey.js): gold from the step's reward, the items of card 2 and 4
// from what those claims give, and card 8's hammer from the rules' spares. Nothing here repeats a number.
const GuideRewards = (() => {
  // The words for each kind, in the units of the notices after a claim (`나무검 1자루`, `나무갑옷 1벌`).
  const names = {
    gold: n => "골드 " + n,
    woodSword: n => "나무검 " + n + "자루",
    woodArmor: n => "나무갑옷 " + n + "벌",
    stoneHammer: n => "돌머리망치 " + n + "자루",
  };
  const gearOf = mark => String(mark).split("-")[0];

  // g: Game.firstJourney.guide(s). rules: Game.firstJourney (last, spares).
  function list(g, rules) {
    if (!g || g.kind === "open" || !(g.step >= 1)) return [];
    const gear = new Map();
    if (g.step === 2) gear.set("woodSword", 1);
    if (g.step === 4) gear.set("woodArmor", 1);
    if (g.step === rules.last) for (const mark of rules.spares) gear.set(gearOf(mark), (gear.get(gearOf(mark)) || 0) + 1);
    const items = [...gear].map(([kind, amount]) => ({ kind, amount }));
    if (g.reward > 0) items.push({ kind: "gold", amount: g.reward });
    return items;
  }
  const speech = items => items.map(item => names[item.kind](item.amount)).join(", ");
  // The name of a card that gives now: its title, its progress when it has one, and what it gives.
  const label = (heading, progress, items) => [heading, progress, "보상 받기: " + speech(items)].filter(Boolean).join(" · ");

  // The cell of the reward box: the reward's picture with `×n` under it (one reward a card, plan v1.4 §0.1).
  const cells = items => items.map(item => ({ kind: item.kind, text: "×" + item.amount }));
  return { names, list, speech, label, cells };
})();
if (typeof window !== "undefined") window.GuideRewards = GuideRewards;
if (typeof module !== "undefined") module.exports = GuideRewards;
