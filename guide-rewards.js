"use strict";

// The rewards a first-journey card shows (docs/tutorial-guide/reward-button-plan.md §4.2·4.7). No DOM: the forest's
// card (first-forest-view.js) draws these, and tests/guide-rewards.test.cjs checks them against the board.
// Every amount is read from the rules (first-journey.js): gold from the step's reward, card 1's first ember from the
// guide's ember, and card 8's hammer from the rules' spares. Nothing here repeats a number.
const GuideRewards = (() => {
  // The words for each kind, in the units of the notices after a claim (`나무검 1자루`, `나무갑옷 1벌`).
  const names = {
    gold: n => "골드 " + n,
    diamond: n => "다이아 " + n,
    woodSword: n => "나무검 " + n + "자루",
    woodArmor: n => "나무갑옷 " + n + "벌",
    stoneHammer: n => "돌머리망치 " + n + "자루",
    ember: n => "첫불씨 " + n + "개",
  };
  const gearOf = mark => String(mark).split("-")[0];

  // g: Game.firstJourney.guide(s). rules: Game.firstJourney (last, spares).
  function list(g, rules) {
    if (!g || g.kind === "open" || !(g.step >= 1)) return [];
    const gear = new Map();
    // Card 1 gives the first ember (docs/first-journey-craft/plan.md §3.1); the count is the rules' (guide().ember).
    if (g.ember > 0) gear.set("ember", g.ember);
    if ((g.arg ?? g.step) === rules.last) for (const mark of rules.spares) gear.set(gearOf(mark), (gear.get(gearOf(mark)) || 0) + 1);
    const items = [...gear].map(([kind, amount]) => ({ kind, amount }));
    if (g.reward > 0) items.push({ kind: g.rewardKind ?? "gold", amount: g.reward });
    return items;
  }
  const speech = items => items.map(item => names[item.kind](item.amount)).join(", ");
  // The name of a card that gives now: its title, its progress when it has one, and what it gives.
  const label = (heading, progress, items) => [heading, progress, "보상 받기: " + speech(items)].filter(Boolean).join(" · ");

  // A visible quantity is only needed when the picture stands for more than one reward.
  const cells = items => items.map(item => ({ kind: item.kind, text: item.amount > 1 ? "×" + item.amount : "" }));
  // GA1 (docs/tutorial-growth/guide-board-apply/plan.md §4.4): an engine guide's rewards carry their own words — the
  // board's item name and amount — so nothing is named here. rewards: [{type, amount, icon, pay}].
  const engineSpeech = rewards => rewards.map(r => r.type + " " + r.amount).join(", ");
  const engineLabel = (heading, progress, rewards) =>
    [heading, progress, rewards.length ? "보상 받기: " + engineSpeech(rewards) : ""].filter(Boolean).join(" · ");
  // The first reward that has a picture, with its amount; every other reward is counted in +n, drawn or not (a reward
  // without a picture is read aloud only: plan §9.1 row 7, the first ember and `+1`).
  function engineCells(rewards) {
    const shown = rewards.filter(r => r.icon);
    return shown.slice(0, 1).map(r => ({ icon: r.icon, type: r.type, text: r.amount > 1 ? "×" + r.amount : "",
      more: rewards.length > 1 ? "+" + (rewards.length - 1) : "" }));
  }
  return { names, list, speech, label, cells, engineSpeech, engineLabel, engineCells };
})();
if (typeof window !== "undefined") window.GuideRewards = GuideRewards;
if (typeof module !== "undefined") module.exports = GuideRewards;
