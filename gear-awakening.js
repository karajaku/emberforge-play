"use strict";

const GearAwakening = (() => {
  const thresholds = [5, 10, 20];
  const maxRank = 30;
  const rankOf = item => item?.awakening || 0;
  // The four weapon kinds and the chest piece, of any base, rarity and number of lines (docs/awaken-early/plan.md §3.1).
  // Judged by the piece alone, never by the save's progress: a piece already awakened must stay valid.
  const supported = item => !!item && Number.isInteger(item.base) && item.base >= 0 && !item.recordId && !item.firstJourneyEmpty &&
    (item.type === "armor" ? /^a[1-9]\d*$/ : /^b[1-9]\d*$/).test(item.id) && (!item.type || item.type === "armor");
  const managed = item => supported(item) && !item.unique;
  // What awakened before that: swords and chest pieces of base I and up. Hunts sealed then and the save format still read it.
  const original = item => managed(item) && item.base > 0 && !item.firstForestItem &&
    (item.type === "armor" || (item.weaponKind ?? "sword") === "sword");
  const widened = item => managed(item) && !original(item);
  // A new piece keeps three lines by the rule its hunt sealed: 1 the original gear (run.awakeningDrops alone), 2 everything
  // that awakens (run.awakeningWide beside it). The wide rule has a mark of its own so that an earlier build reads the
  // hunt as one of a newer format, not as a broken one.
  const dropSeal = Object.freeze({awakeningDrops:1, awakeningWide:1});
  const sealOf = run => run?.awakeningWide === 1 ? 2 : run?.awakeningDrops;
  function trimDrop(item, seal) {
    if ((seal === 2 ? managed(item) : seal === 1 && original(item)) && item.mods.length > 3) item.mods.length = 3;
  }
  function attackBonus(item, raw) {
    const rank = rankOf(item);
    return Math.min(rank, 5) * Math.max(1, raw * .015) +
      Math.min(Math.max(0, rank - 5), 15) * Math.max(1, raw * .008) +
      Math.max(0, rank - 20) * Math.max(1, raw * .004);
  }
  const armorBonus = item => rankOf(item) + Math.min(rankOf(item), 5);
  const earnedLimit = item => 3 + thresholds.filter(n => rankOf(item) >= n).length;
  // Unmarked equipment already in a save keeps its legitimately occupied slots.
  const limit = item => managed(item) ? Math.max(earnedLimit(item), item.awakeningFloor || 0, item.mods?.length || 0) : 6;
  const full = item => managed(item) && item.mods.length >= limit(item);
  // A unique keeps no awakening record (valid below), so gear holding either mark never takes ember 9.
  const marked = item => item?.awakening !== undefined || item?.awakeningFloor !== undefined;
  const uniqueBlock = item => !marked(item) ? "" : rankOf(item) ? "각성한 장비에는 쓸 수 없습니다." :
    "4옵션 이상이던 장비는 사용 불가";
  const fullMessage = "각성으로 세공 칸을 먼저 여세요.";
  // Whether working this many lines leaves the piece its first mark, which shuts ember 9 out for good (plan §3.4).
  const firstMark = (item, lines) => managed(item) && !marked(item) && lines > earnedLimit(item);
  function retainLimit(item, lines = item.mods?.length || 0) {
    if (managed(item) && lines > Math.max(earnedLimit(item), item.awakeningFloor || 0)) item.awakeningFloor = lines;
  }
  function valid(item) {
    if (!marked(item)) return true;
    return managed(item) &&
      (item.awakening === undefined || Number.isInteger(item.awakening) && item.awakening >= 1 && item.awakening <= maxRank) &&
      (item.awakeningFloor === undefined || Number.isInteger(item.awakeningFloor) && item.awakeningFloor >= 4 && item.awakeningFloor <= 6);
  }
  function bind(blades) {
    const salvage = typeof module !== "undefined" ? require("./salvage-rules.js") : Salvage;
    const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
    // Closed only while the first journey's own forest is on (plan §3.1). Buttons, cards and wooden gear's lock read this one.
    const open = s => !journey.fieldOpen(s);
    // Paid in awakening stones (docs/salvage-awakening/plan.md §3.2); a lock does not stop it.
    function quote(s, id) {
      const rack = blades.state(s);
      const items = (typeof id === "string" && id.startsWith("a")) ? blades.armors(s) : rack.items;
      const item = items.find(i => i.id === id);
      const refuse = reason => ({ok:false, reason, item, cost:0, held:salvage.held(s)});
      if (!open(s)) return refuse("첫 여정을 마치면 각성할 수 있습니다.");
      if (!managed(item)) return refuse("각성할 수 있는 무기나 흉갑을 선택하세요.");
      if (journey.requiredItem(s, item)) return refuse(journey.protectedReason);
      const rank = rankOf(item), nextRank = Math.min(maxRank, rank + 1);
      const next = {...item, awakening:nextRank};
      const isArmor = item.type === "armor";
      const statValue = gear => isArmor ? blades.armorRating(gear) : blades.attack(gear);
      const currentLimit = limit(item);
      // The next milestone past this awakening and what the piece would have there; none on the last one.
      const at = [...thresholds, maxRank].find(n => n > nextRank);
      const unlockAt = thresholds.find((n, index) => n > rank && 4 + index > currentLimit);
      const info = {item, rank, nextRank, maxRank, limit:currentLimit, nextLimit:limit(next), unlockAt,
        // seals: this awakening is the piece's first mark, so ember 9 is gone after it.
        lines:item.mods.length, seals:!marked(item), goal:at ? {rank:at, stat:statValue({...item, awakening:at})} : null,
        stat:isArmor ? "방어도" : "공격력", currentStat:statValue(item), nextStat:statValue(next),
        cost:rank < maxRank ? salvage.awakenCost(item.base, nextRank) : 0, held:salvage.held(s), spent:salvage.spentOn(item)};
      const fail = reason => ({...info, ok:false, reason});
      if (rank >= maxRank) return fail("30회 각성을 마쳤습니다.");
      if (s.affixWallet?.pending) return fail("결제한 세공 후보를 먼저 선택하세요.");
      if (item.corrupted || item.soulChoice || item.work || item.finalTrial ||
          [rack.deployed, rack.extraDeployed, s.hunt?.bladeId, s.hunt?.armorId, ...(s.hunt?.affixGearIds || [])].includes(id))
        return fail("배치·타락·진행 중인 공정을 확인하세요.");
      // short: everything but the stones is in place.
      if (info.held < info.cost) return {...fail("각성석이 " + salvage.format(info.cost - info.held) + "개 모자랍니다."), short:info.cost - info.held};
      return {...info, ok:true, reason:"", token:JSON.stringify([s._save?.generation ?? s.created, s._save?.revision ?? 0, id, rank, item, info.cost, info.held])};
    }
    function perform(s, arg) {
      const {id, token} = arg || {};
      const q = quote(s, id);
      if (!q.ok || q.token !== token) return {ok:false, message:q.reason || "각성 전 장비 상태를 다시 확인하세요."};
      salvage.spend(s, q.cost);
      retainLimit(q.item);
      q.item.awakening = q.nextRank;
      q.item.awakeningSpent = q.spent + q.cost;
      return {ok:true, kind:"win", rank:q.nextRank, itemId:id, cost:q.cost,
        // Fewer than three lines cannot use a new slot yet, so it is not announced as one.
        message:"각성 " + q.nextRank + "회" + (q.nextLimit > q.limit ? q.lines < 3 ? " 완료" : " · 세공 칸 해금" : "")};
    }
    return {quote, perform, open, managed};
  }

  return {rankOf, supported, managed, widened, dropSeal, sealOf, trimDrop, firstMark, limit, full, fullMessage, marked, uniqueBlock, retainLimit, valid, bind, attackBonus, armorBonus};
})();
if (typeof module !== "undefined") module.exports = GearAwakening;
