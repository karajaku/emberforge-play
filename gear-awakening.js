"use strict";

const GearAwakening = (() => {
  const thresholds = [5, 10, 20];
  const maxRank = 30;
  const rankOf = item => item?.awakening || 0;
  const supported = item => !!item && Number.isInteger(item.base) && item.base > 0 &&
    !item.recordId && !item.firstForestItem && !item.firstJourneyEmpty &&
    (item.type === "armor" ? /^a[1-9]\d*$/.test(item.id) :
      !item.type && /^b[1-9]\d*$/.test(item.id) && (item.weaponKind ?? "sword") === "sword");
  const managed = item => supported(item) && !item.unique;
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
  function retainLimit(item, lines = item.mods?.length || 0) {
    if (managed(item) && lines > Math.max(earnedLimit(item), item.awakeningFloor || 0)) item.awakeningFloor = lines;
  }
  function valid(item) {
    if (!marked(item)) return true;
    return managed(item) &&
      (item.awakening === undefined || Number.isInteger(item.awakening) && item.awakening >= 1 && item.awakening <= maxRank) &&
      (item.awakeningFloor === undefined || Number.isInteger(item.awakeningFloor) && item.awakeningFloor >= 4 && item.awakeningFloor <= 6);
  }
  const sameOriginal = (a, b) => managed(a) && managed(b) && a.base === b.base && a.type === b.type;
  const ordinarySpare = item => managed(item) && item.level === 0 && item.mods.length === 0;
  function bind(blades, forgeItems) {
    function quote(s, id, materialId) {
      const rack = blades.state(s);
      const items = (typeof id === "string" && id.startsWith("a")) ? blades.armors(s) : rack.items;
      const item = items.find(i => i.id === id);
      if (!managed(item)) return {ok:false, reason:"원형이 있는 한손검이나 흉갑을 선택하세요.", item, materials:[]};
      const rank = rankOf(item), nextRank = Math.min(maxRank, rank + 1);
      const eligible = blades.itemRarity(item).key === "rare" && item.mods.length >= 3;
      const next = {...item, awakening:nextRank};
      const isArmor = item.type === "armor";
      const statValue = gear => isArmor ? blades.armorRating(gear) : blades.attack(gear);
      const currentLimit = limit(item);
      const unlockAt = thresholds.find((n, index) => n > rank && 4 + index > currentLimit);
      const info = {item, rank, nextRank, maxRank, limit:currentLimit, nextLimit:limit(next), unlockAt,
        stat:isArmor ? "방어도" : "공격력", currentStat:statValue(item), nextStat:statValue(next), materials:[]};
      const fail = reason => ({...info, ok:false, reason});
      if (!eligible) return fail("세공 옵션이 3개 이상인 희귀 장비에서 각성할 수 있습니다.");
      if (rank >= maxRank) return fail("30회 각성을 마쳤습니다.");
      if (s.affixWallet?.pending) return fail("결제한 세공 후보를 먼저 선택하세요.");
      if (item.corrupted || item.locked || item.soulChoice || item.work || item.finalTrial ||
          [rack.deployed, rack.extraDeployed, s.hunt?.bladeId, s.hunt?.armorId, ...(s.hunt?.affixGearIds || [])].includes(id))
        return fail("잠금·배치·타락·진행 중인 공정을 확인하세요.");
      info.materials = forgeItems.bulkEntries(s)
        .filter(e => !e.blocked && e.id !== id && sameOriginal(item, e.item) && ordinarySpare(e.item) &&
          blades.itemRarity(e.item).key === "normal")
        .map(e => e.item);
      if (!info.materials.length) return fail("같은 원형의 미착용 일반 장비가 1개 필요합니다.");
      const material = info.materials.find(i => i.id === materialId);
      if (!material) return fail(materialId ? "사용할 여분 장비를 다시 확인하세요." : "사용할 여분 장비를 선택하세요.");
      return {...info, ok:true, reason:"", token:JSON.stringify([s._save?.generation ?? s.created, s._save?.revision ?? 0, id, rank, item, material])};
    }
    function perform(s, arg) {
      const {id, materialId, token} = arg || {};
      const q = quote(s, id, materialId);
      if (!q.ok || q.token !== token) return {ok:false, message:q.reason || "각성 전 장비 상태를 다시 확인하세요."};
      const items = q.item.type === "armor" ? blades.armors(s) : blades.state(s).items;
      const index = items.findIndex(item => item.id === materialId);
      if (index < 0) return {ok:false, message:"사용할 여분 장비를 다시 확인하세요."};
      retainLimit(q.item);
      q.item.awakening = q.nextRank;
      items.splice(index, 1);
      return {ok:true, kind:"win", rank:q.nextRank, itemId:id, materialId,
        message:"각성 " + q.nextRank + "회" + (q.nextLimit > q.limit ? " · 세공 칸 해금" : "")};
    }
    return {quote, perform};
  }

  return {rankOf, supported, managed, limit, full, fullMessage, marked, uniqueBlock, retainLimit, valid, sameOriginal, ordinarySpare, bind, attackBonus, armorBonus};
})();
if (typeof module !== "undefined") module.exports = GearAwakening;
