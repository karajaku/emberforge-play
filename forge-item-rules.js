"use strict";

function createForgeItems(blades, outfit, craft, price, compareGear) {
  const economy = blades.economy;
  const awakening = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
  const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  const salvageOre = (type, item) => type === "outfit" ? outfit.salvageOre(item) : blades.salvageOre(item);
  function list(s) {
    const rack = blades.state(s), kit = outfit.state(s);
    const worn = new Map(Object.entries(kit.equipped).map(([slot, id]) => [id, slot]));
    return [
      ...rack.items.filter(item=>!item.firstJourneyEmpty).map(item => ({id:item.id, item, type:"blade", kind:"weapon",
        wornSlot:item.id === rack.equipped ? "weapon" : ""})),
      ...blades.armors(s).filter(item=>!item.firstJourneyEmpty).map(item => ({id:item.id, item, type:"chest", kind:"chest",
        wornSlot:item.id === rack.armorEquipped ? "chest" : ""})),
      ...kit.items.map(item => ({id:item.id, item, type:"outfit", kind:item.kind, wornSlot:worn.get(item.id) || ""})),
    ];
  }

  function enhancementQuote(type, item) {
    if (type === "outfit") return outfit.quote(item);
    return {cost:blades.cost(item), success:blades.rate(item), drop:blades.dropRate(item), destroy:blades.destroyRate(item)};
  }

  function canUsePermit(s, { type, item }) {
    if (type === "outfit" || item.level < 3 || item.level > 18 || item.work || item.finalTrial ||
        craft.stageIndex(item) >= 0 || blades.rate(item) >= 100) return false;
    const rack = blades.state(s);
    return item.id !== rack.deployed && item.id !== rack.extraDeployed;
  }

  function hasPermitTarget(s) {
    const rack = s.bladeForge;
    return !!(rack?.items?.some(item => canUsePermit(s, { type:"blade", item })) ||
      rack?.armors?.some(item => canUsePermit(s, { type:"chest", item })));
  }

  function standardCost(type, item) {
    let total = 0;
    for (let level = 0; level < item.level;) {
      // A mark identifies a completed workshop stage, including on older saves.
      // Its finishing fee covers both levels reached by that stage.
      const index = craft.stages.findIndex((stage, i) => level === stage.level &&
        stage.target <= item.level && item.marks?.[i]);
      if (index >= 0) {
        total += craft.fee(item, price, index);
        level = craft.stages[index].target;
      } else {
        const step = enhancementQuote(type, {...item, level});
        total += step.cost * 100 / step.success;
        level++;
      }
    }
    return total;
  }

  const serial = item => Number(item.id.slice(1));
  // What is worn once this entry is destroyed: the strongest spare of its kind, else a new iron item.
  // An outfit slot is simply left empty, and a stored item changes nothing that is worn.
  function successor(s, {id, type, wornSlot}) {
    if (!wornSlot) return null;
    if (type === "outfit") return {fate:"emptied", slot:wornSlot};
    const rack = blades.state(s);
    const spares = (type === "chest" ? blades.armors(s) : rack.items)
      .filter(item => item.id !== id && item.id !== rack.deployed && item.id !== rack.extraDeployed)
      .map(item => ({item, score:compareGear(s, item, type).score}))
      .sort((a, b) => b.score - a.score || serial(a.item) - serial(b.item));
    return spares.length ? {fate:"equipped", item:spares[0].item} : {fate:"granted"};
  }

  // The destroyed item is removed, the next item is worn and every hunt reference follows, in one step.
  function destroy(s, item, itemName) {
    const entry = s.bladeForge && list(s).find(candidate => candidate.item === item);
    if (!entry) return null;
    const {type} = entry;
    const rack = blades.state(s), kit = outfit.state(s);
    const next = successor(s, entry);
    const lost = itemName + " +" + item.level + " 소실";
    const items = type === "outfit" ? kit.items : type === "chest" ? blades.armors(s) : rack.items;
    items.splice(items.indexOf(item), 1);
    let result;
    if (!next) result = {fate:"lost", message:"보관 장비 " + lost + " · 강화 파괴"};
    else if (next.fate === "emptied") {
      delete kit.equipped[next.slot];
      result = {fate:"emptied", slot:next.slot, message:lost + " · 강화 파괴"};
    } else {
      const armor = type === "chest";
      const worn = next.item || blades.starter(armor ? "armor" : "blade",
        (armor ? "a" + ++rack.armorSerial : "b" + ++rack.serial));
      if (!next.item) items.push(worn);
      rack[armor ? "armorEquipped" : "equipped"] = worn.id;
      result = {fate:next.fate, nextId:worn.id,
        message:lost + " → " + blades.name(worn) + " +" + worn.level + (next.item ? " 착용" : " 지급") + " · 강화 파괴"};
    }
    // A running hunt keeps fighting with the numbers it bound at its start; only its references move.
    const key = type === "chest" ? "armorId" : "bladeId";
    const wornId = type === "outfit" ? undefined : type === "chest" ? rack.armorEquipped : rack.equipped;
    for (const holder of [s.hunt, s.mapHunt?.run?.hero]) {
      if (!holder) continue;
      if (wornId && holder[key] === item.id) {
        holder[key] = wornId;
        if (holder === s.hunt) result.huntRef = wornId;
      }
      if (holder.affixGearIds?.includes(item.id))
        holder.affixGearIds = [...new Set(holder.affixGearIds.map(id => id === item.id ? wornId : id).filter(Boolean))];
    }
    return result;
  }
  // Ways to pass this level without a destroy roll, as the rules stand for this item right now.
  function safePaths(type, item, wornSlot, permit, deployed) {
    const marks = type === "outfit" ? [] : [...new Set(item.marks || [])];
    const breakthrough = item.level === 19 && wornSlot && !item.finalTrial ? marks : [];
    let reason = "";
    if (!permit && !breakthrough.length) {
      if (type === "outfit") reason = "outfit";
      else if (item.level === 19) reason = marks.length ? "notWorn" : "noMark";
      else if (deployed) reason = "deployed";
      else reason = craft.stageIndex(item) >= 0 ? "process" : "noPermit";
    }
    return {permit, breakthrough, reason};
  }

  function quote(s, id) {
    const entry = list(s).find(candidate => candidate.id === id);
    if (!entry) return null;
    const {item, type, kind, wornSlot} = entry;
    const rack = blades.state(s);
    const deployed = id === rack.deployed || id === rack.extraDeployed;
    const hunting = id === s.hunt?.bladeId || id === s.hunt?.armorId;
    const recall = deployed ? "사냥터에 배치한 무기를 먼저 회수하세요." : "";
    let disposeBlocked = recall;
    if (wornSlot) disposeBlocked = "착용 중인 장비입니다.";
    else if (hunting) disposeBlocked = "현재 사냥에서 사용 중인 장비입니다.";
    else if (item.soulChoice) disposeBlocked = "영혼각인 후보를 먼저 확정하세요.";
    if (journey.requiredItem(s,item)) disposeBlocked = journey.protectedReason;
    let enhanceBlocked = recall;
    if (item.finalTrial) enhanceBlocked = "진행 중인 마지막 돌파를 먼저 마치세요.";
    else if (item.level >= 20) enhanceBlocked = "+20 완성 장비입니다.";
    const equipBlocked = wornSlot ? "이미 착용한 장비입니다." : recall;
    const equipped = outfit.state(s).equipped;
    const equipTargets = type === "outfit"
      ? outfit.slots.filter(slot => slot.kind === kind).map(({key}) => ({
        slot:key, currentId:equipped[key] ?? null,
      }))
      : [{slot:kind, currentId:type === "chest" ? rack.armorEquipped : rack.equipped}];

    const productionCost = standardCost(type, item);
    const value = economy.sale(item.level);
    const ore = salvageOre(type, item);
    const base = economy.scrolledQuote(s, enhancementQuote(type, item));
    if (journey.requiredItem(s,item) && base.destroy>0) enhanceBlocked=journey.protectedReason;
    enhanceBlocked ||= journey.enhanceCap(s,item);
    const baseOdds = {success:base.success, hold:100-base.success-base.drop-base.destroy, drop:base.drop, destroy:base.destroy};
    const {cost, baseCost, success, drop, destroy, hold} = economy.guardedQuote(s, base);
    const permitId = s.artisanCache?.status === "claimed" && canUsePermit(s, entry) ? s.artisanCache.id : undefined;
    const token = JSON.stringify([item, wornSlot, hunting, deployed, cost, success, value, ore, permitId, baseOdds, drop, destroy, economy.version,
      ...s.charms.map((count, i) => s.enabled[i] ? count : 0), base.scrolled ? s.scrolls : 0]);
    // Present only while this level can reset the item; a 0% table leaves every screen as it was.
    // Ranking the spares is only worth doing where a destroy can happen to something worn.
    const after = destroy > 0 ? successor(s, entry) : null;
    const risk = destroy > 0 ? {
      // What a destroy leaves worn: a named spare, a new iron item, an empty slot, or null for a stored item.
      after: after && {fate:after.fate, slot:after.slot, id:after.item?.id,
        name:after.fate === "emptied" ? "" : blades.name(after.item || blades.starter(type === "chest" ? "armor" : "blade", "")),
        level:after.item?.level ?? 0},
      noticeNeeded: !blades.riskNoticed(s),
      paths: safePaths(type, item, wornSlot, permitId !== undefined, deployed),
    } : null;
    return {...entry, cost, baseCost, baseOdds, success, hold, drop, destroy, risk, hunting, scrolled:base.scrolled,
      unscrolledSuccess:enhancementQuote(type, item).success,
      value, productionCost, ore, enhanceBlocked, disposeBlocked, equipBlocked, equipTargets, token,
      permitId, permitApplies: permitId !== undefined};
  }

  function act(s, action, request, rng, pay) {
    const q = quote(s, request?.id);
    if (!q || q.token !== request.token) {
      const message = action === "forgeItemEquip" ? "장비가 바뀌었습니다. 착용할 장비를 다시 확인하세요." :
        "장비가 바뀌었습니다. 대상과 금액을 다시 확인하세요.";
      return {ok:false, message};
    }
    const {item, type} = q;
    if (action === "forgeItemEquip") {
      if (q.equipBlocked) return {ok:false, message:q.equipBlocked};
      const target = q.equipTargets.find(entry => entry.slot === request.slot);
      if (!target || target.currentId !== request.currentId)
        return {ok:false, message:"착용 장비가 바뀌었습니다. 교체할 자리를 다시 확인하세요."};
      if (type === "outfit") return outfit.act(s, "outfitEquip", target.slot + ":" + item.id, rng, pay);
      return blades.act(s, type === "chest" ? "bladeArmorEquip" : "bladeEquip", item.id, rng, pay);
    }
    const itemName = type === "outfit" ? outfit.name(item) : blades.name(item);
    if (action === "forgeItemEnhance") {
      if (q.enhanceBlocked) return {ok:false, message:q.enhanceBlocked};
      if (request.permitId !== undefined) {
        if (!q.permitId || request.permitId !== q.permitId)
          return {ok:false, message:"현재 장비에 사용할 장인의 보증을 다시 확인하세요."};
        const result = blades.enhance(s, item, { cost:q.baseCost, success:100, drop:0, destroy:0 }, itemName, () => 0, pay, false);
        if (!result.ok) return result;
        s.artisanCache.status = "spent";
        return {...result, message:result.message + " · 장인의 보증 사용", item, type};
      }
      const result = blades.enhance(s, item, enhancementQuote(type, item), itemName, rng, pay);
      return {...result, item, type};
    }
    if (q.disposeBlocked) return {ok:false, message:q.disposeBlocked};
    if (action === "forgeItemSalvage") {
      if (type === "outfit") return outfit.act(s, "outfitSalvage", item.id, rng, pay);
      return blades.act(s, type === "chest" ? "bladeArmorSalvage" : "bladeSalvage", item.id, rng, pay);
    }
    if (action !== "forgeItemSell") return {ok:false, message:"대장간 작업을 확인하세요."};
    const items = type === "outfit" ? outfit.state(s).items : type === "chest" ? blades.armors(s) : blades.state(s).items;
    items.splice(items.indexOf(item), 1);
    s.gold += q.value;
    return {ok:true, kind:"win", message:itemName + " 판매 · +" + q.value.toLocaleString("ko-KR") + " G"};
  }

  function hasInvestment(item) {
    return item.level !== 0 || item.growthLevel !== undefined || item.promotionGrade ||
      item.ascended || item.work || item.finalTrial || item.marks?.length || item.grind?.length ||
      item.awakening || item.awakeningFloor || item.corrupted || item.sockets?.length || item.inherited || item.luckUsed || item.lungUsed ||
      item.bossProofs || Object.values(item.proofs || {}).some(Boolean) ||
      item.mods?.some(mod => mod.ascended);
  }

  function bulkEntries(s) {
    const rack = blades.state(s);
    const hero = s.mapHunt?.run?.hero;
    const huntIds = new Set([s.hunt?.bladeId, s.hunt?.armorId, ...(s.hunt?.affixGearIds || []),
      hero?.bladeId, hero?.armorId]);
    return list(s).map(entry => {
      const {id, item, type, wornSlot} = entry;
      let blocked = "";
      if (journey.requiredItem(s,item)) blocked = journey.protectedReason;
      else if (wornSlot) blocked = "착용 중인 장비";
      else if (id === rack.deployed || id === rack.extraDeployed) blocked = "사냥터에 배치한 장비";
      else if (huntIds.has(id)) blocked = "진행 중인 사냥의 장비";
      else if (id === s.affixWallet?.pending?.id || item.soulChoice || item.work || item.finalTrial)
        blocked = "작업 중인 장비";
      else if (item.recordId || item.locked) blocked = "보호 장비";
      else if (item.unique) blocked = "유니크 장비";
      else if (hasInvestment(item)) blocked = "강화 또는 가공 이력이 있는 장비";
      return {...entry, blocked, ore:salvageOre(type, item)};
    });
  }

  function duplicateKey({type, kind, item}) {
    if (blades.itemRarity(item).key !== "normal" || hasInvestment(item) ||
        (type === "outfit" ? item.affixVersion !== 1 :
          item.lootVersion !== 1 || ![undefined, 1].includes(item.affixVersion))) return null;
    const effect = type === "outfit" ? [item.element, item.mode] : type === "blade" ? [item.weaponKind || "sword"] : [];
    return JSON.stringify([type, kind, ...effect, item.base, item.grade, item.rank, item.itemLevel, item.lootVersion, item.affixVersion]);
  }

  function bulkList(s, selectedIds = []) {
    const entries = bulkEntries(s);
    const groups = new Map();
    const recommended = new Set();
    const selected = new Set(selectedIds);
    const awakeningBases = entries.filter(({item}) => awakening.managed(item) && item.mods.length >= 3 && !item.corrupted);
    for (const entry of entries) {
      if (selected.has(entry.id)) continue;
      if (awakening.ordinarySpare(entry.item) && awakeningBases.some(({item}) => awakening.sameOriginal(item, entry.item))) continue;
      const key = duplicateKey(entry);
      if (key === null) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    for (const group of groups.values()) {
      const keep = group[0].kind === "ring" ? 2 : 1;
      if (group.length <= keep) continue;
      const free = group.filter(entry => !entry.blocked);
      if (!free.length) continue;
      const {item, type, kind} = free[0];
      const slots = type === "outfit" ? outfit.slots.filter(slot => slot.kind === kind).map(slot => slot.key) : [kind];
      if (slots.some(slot => {
        const {current, delta, rows} = compareGear(s, item, type, slot);
        return !current || delta > 0 || rows.some(row => row.format === "interval" ? row.delta < 0 : row.delta > 0);
      })) continue;
      const reserve = Math.max(0, keep - (group.length - free.length));
      free.sort((a,b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
      for (const entry of free.slice(reserve)) recommended.add(entry.id);
    }
    return entries.map(({id, blocked, ore}) => ({id, blocked, ore, recommended:recommended.has(id)}));
  }

  function bulkQuote(s, ids) {
    const changed = {ok:false, message:"장비가 바뀌었습니다. 분해할 장비를 다시 확인하세요."};
    if (!Array.isArray(ids) || !ids.length) return {ok:false, message:"분해할 장비를 선택하세요."};
    const entries = bulkEntries(s);
    if (ids.length > entries.length || new Set(ids).size !== ids.length) return changed;
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    const selection = Array.from(ids, id => byId.get(id));
    if (selection.some(entry => !entry || entry.blocked)) return changed;
    const ore = selection.reduce((sum, entry) => sum + entry.ore, 0);
    if (!Number.isSafeInteger(blades.state(s).ore + ore))
      return {ok:false, message:"각인석 보유 한도에 도달했습니다."};
    const token = JSON.stringify(selection.map(({item, ore}) => [item, ore]));
    return {ok:true, ids:[...ids], ore, token};
  }

  function bulkSalvage(s, request) {
    const q = bulkQuote(s, request?.ids);
    if (!q.ok) return q;
    if (q.token !== request.token)
      return {ok:false, message:"장비가 바뀌었습니다. 분해할 장비를 다시 확인하세요."};
    const ids = new Set(q.ids);
    const rack = blades.state(s), kit = outfit.state(s);
    const remaining = items => items.filter(item => !ids.has(item.id));
    rack.items = remaining(rack.items);
    rack.armors = remaining(rack.armors);
    kit.items = remaining(kit.items);
    rack.ore += q.ore;
    return {ok:true, kind:"win", ore:q.ore, count:ids.size,
      message:ids.size.toLocaleString("ko-KR") + "개 분해 · 각인석 +" + q.ore.toLocaleString("ko-KR")};
  }
  return {list, quote, act, successor, destroy, hasPermitTarget, bulkEntries, bulkList, bulkQuote, bulkSalvage};
}
if (typeof module !== "undefined") module.exports = createForgeItems;
