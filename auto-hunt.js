"use strict";

// Auto hunt (docs/tutorial-guide/plan-v2.md §2.2, §2.4). The pure decisions of the main screen's hunt:
// which map the next entry is, and how a defeat changes the way of hunting. The screen owns the clock,
// the taps and the device setting (prefs.autoHunt); nothing here is saved in the game save.
const AutoHunt = (() => {
  const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  const modes = Object.freeze(["advance", "repeat"]);
  const penaltyFrom = 20;
  const positive = n => Number.isSafeInteger(n) && n > 0;
  // The device setting as read: anything else is the default (advance, no stage of its own).
  function pref(value) {
    const mode = value?.mode === "repeat" ? "repeat" : "advance";
    return positive(value?.tier) ? {mode, tier: value.tier} : {mode};
  }
  const highest = m => Math.max(0, m?.highest || 0);
  // The highest stage that may be entered now: a completed one, or the next with a challenge map in hand.
  const reach = m => Math.max(1, highest(m) + (m?.tickets > 0 ? 1 : 0));
  // A completed stage that needs no challenge map and stands under the defeat penalty.
  function safeTier(m, from = penaltyFrom) {
    return Math.max(1, Math.min(highest(m), from - 1));
  }
  const entry = (m, tier, rally, from) => ({tier, rally: !!rally, ticket: tier > 1 && tier > highest(m), risk: tier >= from});
  // s: the save, m: Game.mapStatus(s), chosen: the device setting, memo: what this tab remembers (unused by the
  // decision itself: the last result is read from the save, so a reload decides the same), env: what the rules say now.
  function plan(s, m, chosen, memo, env = {}) {
    const from = env.penaltyFrom ?? penaltyFrom, p = pref(chosen), top = highest(m), last = m?.last;
    if (m?.run) return {hold: "running"};
    // BC1 (map version 13): one plan only — the pack of the stage the player stands on. No way of hunting, no defeat.
    if (env.staged) return {enter: {tier: env.stage, stage: "field", rally: false, ticket: false, risk: false}, reason: "pack"};
    const fieldOpen = env.fieldOpen ?? journey.fieldOpen(s);
    // 1. The first journey's own forest: stage 1; the rules choose the pack or the boss.
    if (fieldOpen) return {enter: {tier: 1, rally: false, ticket: false, risk: false}, reason: "journey"};
    // 2. Stage 1 not yet cleared: the rally when it is open, in turn with a run from the start after a rally lost.
    if (top < 1) {
      const open = env.rallyOpen ?? m?.firstFall?.bossWins === 2;
      const rallyLost = !!last && last.rally === true && !last.won && !last.retreated;
      return {enter: entry(m, 1, open && !rallyLost, from), reason: open ? (rallyLost ? "restart" : "rally") : "first"};
    }
    // 3. Repeat: the chosen stage, no higher than what may be entered.
    if (p.mode === "repeat") {
      const tier = Math.min(p.tier ?? top, reach(m));
      return {enter: entry(m, tier, false, from), reason: "repeat"};
    }
    // 4. Advance: one above a map just won; otherwise the stage the advance stands on (the next new one by default).
    let tier = last?.won ? last.tier + 1 : p.tier ?? top + 1;
    tier = Math.max(1, Math.min(tier, top + 1));
    if (tier > top && !(m?.tickets > 0)) return {enter: entry(m, top, false, from), reason: "ticket", wanted: tier};
    // No "locked" hold here: the line above keeps the stage at top + 1 or under. A refused entry is held by the screen.
    return {enter: entry(m, tier, false, from), reason: "advance"};
  }
  // The way of hunting after a map was lost (§2.4). memo.streak: defeats in a row on that same stage, this one included.
  function afterDefeat(m, last, chosen, memo, env = {}) {
    const from = env.penaltyFrom ?? penaltyFrom, p = pref(chosen), top = highest(m);
    if (!last || last.won || last.retreated) return p;
    // A version 13 boss not beaten is no defeat (BC1 §5.4): nothing was lost, the way of hunting stays.
    // DF1 (plan-defeat.md §5.5): a version 13 regular pack lost is the same — nothing was lost, the way of hunting stays.
    if (last.bossLeft !== undefined || last.stage === "field") return p;
    // Stage 1 before its first clear costs nothing: the plan turns the rally and the restart.
    if (top < 1 || last.firstJourney) return p;
    const ticket = last.tier > 1 && last.tier > top, risk = last.tier >= from;
    // A challenge map or experience was lost: never again without a press.
    if (ticket || risk) return {mode: "repeat", tier: safeTier(m, from)};
    // A stage that costs nothing: once more, and one stage down after two defeats in a row.
    return {mode: "repeat", tier: (memo?.streak ?? 1) >= 2 ? Math.max(1, last.tier - 1) : last.tier};
  }
  // Count a finished map once: the defeats in a row on one stage.
  function record(memo, last) {
    if (!last || memo?.seen === last.id) return memo || {seen: null, streak: 0, tier: 0};
    const lost = !last.won && !last.retreated && last.bossLeft === undefined && last.stage !== "field";
    return {seen: last.id, tier: last.tier, streak: lost ? (memo?.tier === last.tier ? (memo.streak || 0) : 0) + 1 : 0};
  }
  return {modes, penaltyFrom, pref, reach, safeTier, plan, afterDefeat, record};
})();

if (typeof module !== "undefined") module.exports = AutoHunt;
