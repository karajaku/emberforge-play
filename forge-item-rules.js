"use strict";

function createForgeItems(blades, outfit, craft, price, compareGear) {
  const economy = blades.economy;
  const salvage = typeof module !== "undefined" ? require("./salvage-rules.js") : Salvage;
  const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  const awakening = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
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
    const held = blades.heldBy(s, item);
    const recall = deployed ? "사냥터에 배치한 무기를 먼저 회수하세요." : "";
    let disposeBlocked = recall;
    if (wornSlot) disposeBlocked = "착용 중인 장비입니다.";
    else if (held) disposeBlocked = held.message;
    else if (item.locked) disposeBlocked = salvage.lockedMessage;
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
    const lockBlocked = item.locked && destroy > 0 && permitId === undefined;
    if (lockBlocked) enhanceBlocked ||= salvage.lockedRisk;
    const token = JSON.stringify([item, wornSlot, hunting, deployed, cost, success, value, ore, permitId, baseOdds, drop, destroy, economy.version,
      ...s.charms.map((count, i) => s.enabled[i] ? count : 0), base.scrolled ? s.scrolls : 0]);
    // Present only while this level can reset the item; a 0% table leaves every screen as it was.
    // Ranking the spares is only worth doing where a destroy can happen to something worn.
    const after = destroy > 0 ? successor(s, entry) : null;
    const risk = destroy > 0 ? {
      // What a destroy leaves worn: a named spare, a new iron item, an empty slot, or null for a stored item.
      after: after && {fate:after.fate, slot:after.slot, id:after.item?.id,
        name:after.fate === "emptied" ? "" : blades.name(after.item || (type === "chest" ?
          blades.starter("armor", "") : blades.starter("blade", "b" + (rack.serial + 1)))),
        level:after.item?.level ?? 0},
      noticeNeeded: !blades.riskNoticed(s),
      paths: safePaths(type, item, wornSlot, permitId !== undefined, deployed),
    } : null;
    return {...entry, cost, baseCost, baseOdds, success, hold, drop, destroy, risk, hunting, scrolled:base.scrolled,
      unscrolledSuccess:enhancementQuote(type, item).success,
      value, productionCost, ore, stones:salvage.stones(item), refund:salvage.refund(item), lockBlocked,
      locked:item.locked === true, lockable:lockable(s, item), enhanceBlocked, disposeBlocked, equipBlocked, equipTargets, token,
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
    if (!salvage.fits(s, q.refund)) return {ok:false, message:salvage.fullMessage};
    items.splice(items.indexOf(item), 1);
    s.gold += q.value;
    salvage.earn(s, q.refund);
    return {ok:true, kind:"win", message:itemName + " 판매 · +" + q.value.toLocaleString("ko-KR") + " G" +
      (q.refund ? " · 각성석 +" + salvage.format(q.refund) : "")};
  }

  // What was put into a piece, as the short word its slot shows; "" for a plain one (plan §5.3).
  function investment(item) {
    if (item.level) return "강화 +" + item.level;
    if (item.awakening) return "각성 " + item.awakening + "회";
    if (item.crafted || item.firstForestItem && item.mods?.length || item.awakeningFloor || item.sockets?.length || item.luckUsed || item.lungUsed) return "세공함";
    if (item.inherited) return "전승";
    if (item.ascended || item.mods?.some(mod => mod.ascended)) return "초월";
    if (item.corrupted) return "타락";
    if (item.promotionGrade || item.growthLevel !== undefined || item.marks?.length || item.grind?.length || item.bossProofs ||
        Object.values(item.proofs || {}).some(Boolean)) return "가공함";
    return "";
  }

  // The piece as it would be with the worn one's enhancement and awakening, where it has less; null when nothing would change
  // (docs/awaken-early/plan.md §3.7). Awakening is evened only between two pieces that can awaken. The bag, the forge and
  // automatic salvage all compare with this one copy.
  const awakens = item => awakening.managed(item) && !item.corrupted;
  function evened(worn, item) {
    if (!worn || worn.growthLevel !== undefined || item.growthLevel !== undefined) return null;
    const level = Math.max(worn.level, item.level), own = awakening.rankOf(item);
    const rank = awakens(worn) && awakens(item) ? Math.max(awakening.rankOf(worn), own) : own;
    return level === item.level && rank === own ? null : {...item, level, ...(rank ? {awakening:rank} : {})};
  }

  // Stronger than what is worn now, or once evened with it; an empty slot counts as weaker.
  function better(s, {item, type}) {
    const now = compareGear(s, item, type), worn = now.current;
    if (!worn || now.delta > 0) return true;
    const even = evened(worn, item);
    return !!even && compareGear(s, even, type).delta > 0;
  }

  // Whether the bag already holds as many pieces this good as the part has places (rings two, the rest one): a plain new piece
  // is then no longer kept for being better than the worn one (docs/salvage-awakening/auto-duplicates.md §2). Both sides are
  // rated at the level and awakening better() used. Worn, deployed and record gear and gear that cannot share a level are not counted.
  // others: the kept pieces of its kind, oldest first. rated: scores already worked out, by piece, level and awakening.
  const kindOf = ({item, type, kind}) => type === "blade" ? item.weaponKind || "sword" : kind;
  const places = kind => Math.max(1, outfit.slots.filter(slot => slot.kind === kind).length);
  function keptByKind(s) {
    const rack = blades.state(s), groups = new Map();
    for (const entry of list(s)) {
      const {id, item, wornSlot} = entry;
      if (wornSlot || id === rack.deployed || id === rack.extraDeployed || item.recordId || item.growthLevel !== undefined) continue;
      const kind = kindOf(entry);
      if (groups.has(kind)) groups.get(kind).push(entry);
      else groups.set(kind, [entry]);
    }
    return groups;
  }
  function repeated(s, entry, others, rated = new Map()) {
    const {item, type} = entry, worn = compareGear(s, item, type).current;
    const {level, awakening:rank} = evened(worn, item) || item;
    const score = one => {
      const key = one.id + ":" + level + ":" + (rank || 0);
      if (one === item || !rated.has(key)) rated.set(key, compareGear(s, {...one, level, awakening:awakens(one) ? rank : one.awakening}, type).score);
      return rated.get(key);
    };
    const mine = score(item);
    let need = places(kindOf(entry));
    for (let i = others.length - 1; i >= 0 && need; i--) if (others[i].item !== item && score(others[i].item) >= mine) need--;
    return !need;
  }

  // The base "lower than worn" compares with; null when the slot is empty or a record sword fights (plan §5.1).
  function wornBases(s) {
    const rack = blades.state(s), kit = outfit.state(s), result = {};
    result.blade = s.affixWallet?.journeyId ? null : rack.items.find(item => item.id === rack.equipped)?.base ?? null;
    result.chest = blades.armors(s).find(item => item.id === rack.armorEquipped)?.base ?? null;
    for (const {key, kind} of outfit.slots) {
      if (kind === "armor") continue;
      const base = kit.items.find(item => item.id === kit.equipped[key])?.base ?? null;
      result[kind] = result[kind] === null || base === null ? null : Math.min(base, result[kind] ?? base);
    }
    return result;
  }

  // Every piece with what each way of taking it apart asks: blocked — nothing may take it; the rest is judged by bulkPick.
  function bulkEntries(s) {
    const rack = blades.state(s);
    return list(s).map(entry => {
      const {id, item, type, wornSlot} = entry;
      let blocked = "", mark = "";
      const held = blades.heldBy(s, item);
      const block = (why, word) => { blocked = why; mark = word; };
      if (journey.requiredItem(s,item)) block(journey.protectedReason, "첫 여정");
      else if (wornSlot) block("착용 중인 장비", "착용");
      else if (id === rack.deployed || id === rack.extraDeployed) block("사냥터에 배치한 장비", "배치");
      else if (held) block(held.key === "hunt" ? "진행 중인 사냥의 장비" : "작업 중인 장비", held.key === "hunt" ? "사냥 중" : "작업 중");
      else if (item.recordId) block("기록 장비", "기록");
      else if (item.locked) block("잠근 장비", "잠금");
      return {...entry, blocked, mark, ore:salvageOre(type, item), stones:salvage.stones(item)};
    });
  }

  const factsOf = ({item, type, kind}, worn) => ({rarity:salvage.rarityOf(item), kind:kindOf({item, type, kind}),
    base:item.base, wornBase:worn[type === "outfit" ? kind : type] ?? null, tier:salvage.topTier(item)});

  const judge = (s, item, type) => {
    const slot = {weapon:"blade", armor:"chest"}[type] ?? type, entry = {item, type:slot, kind:slot === "chest" ? "chest" : item.kind};
    return {better:() => better(s, entry), repeated:() => repeated(s, entry, keptByKind(s).get(kindOf(entry)) || []), facts:() => factsOf(entry, wornBases(s))};
  };
  salvage.bindJudge(judge);

  // The facts a filter reads, worked out once per bag; changing a condition only re-reads them (bulkPick).
  function bulkScan(s) {
    const worn = wornBases(s), kept = keptByKind(s), rated = new Map(), serial = id => Number(id.replace(/^\D+/, ""));
    for (const group of kept.values()) group.sort((a, b) => serial(a.id) - serial(b.id));
    return bulkEntries(s).map(entry => {
      const {id, item, blocked} = entry, rarity = salvage.rarityOf(item), ahead = !blocked && better(s, entry);
      // repeat: the automatic setting would have taken it, had it been on while this bag filled up.
      const repeat = ahead && rarity === "normal" &&
        repeated(s, entry, (kept.get(kindOf(entry)) || []).filter(one => serial(one.id) < serial(id)), rated);
      return {...entry, rarity, invested:investment(item), better:ahead, repeat, facts:factsOf(entry, worn)};
    });
  }
  // Whether a filter would take anything that gives stones: the comparison with worn gear is worked out last and stops at the first hit.
  function bulkAny(s, filter) {
    const worn = wornBases(s);
    return bulkEntries(s).some(entry => !entry.blocked && !investment(entry.item) && salvage.stones(entry.item) > 0 &&
      !salvage.filterReason(filter, factsOf(entry, worn)) && !better(s, entry));
  }

  // Which pieces go, and the one reason each of the others stays (plan §5.3). invested: take worked-on gear too.
  // put and out are the pieces pressed in or out by hand; nothing puts in a blocked one. auto: judge as the automatic setting does.
  function bulkPick(scan, filter, {invested = false, put = new Set(), out = new Set(), auto = false} = {}) {
    return scan.map(entry => {
      const {id} = entry;
      const reason = entry.mark || (put.has(id) ? "" : !invested && entry.invested || (entry.better && !(auto && entry.repeat) ? "더 좋음" : "") ||
        salvage.filterReason(filter, entry.facts) || (out.has(id) ? "뺐음" : ""));
      return {...entry, pick:!reason, reason};
    });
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
    const stones = selection.reduce((sum, entry) => sum + entry.stones, 0);
    if (!Number.isSafeInteger(blades.state(s).ore + ore))
      return {ok:false, message:"각인석 보유 한도에 도달했습니다."};
    if (!salvage.fits(s, stones)) return {ok:false, message:salvage.fullMessage};
    const token = JSON.stringify(selection.map(({item, ore, stones}) => [item, ore, stones]));
    return {ok:true, ids:[...ids], ore, stones, token};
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
    salvage.earn(s, q.stones);
    return {ok:true, kind:"win", ore:q.ore, stones:q.stones, count:ids.size,
      message:ids.size.toLocaleString("ko-KR") + "개 분해 · " + salvage.gains(q.stones, q.ore)};
  }

  const lockable = (s, item) => !item.recordId && !item.firstJourneyEmpty && !journey.requiredItem(s, item) &&
    !(item.firstForestItem && journey.fieldOpen(s));
  function lock(s, {id, on} = {}) {
    const item = list(s).find(entry => entry.id === id)?.item;
    if (!item || typeof on !== "boolean" || !lockable(s, item)) return {ok:false, message:"잠글 장비를 확인하세요."};
    salvage.state(s);
    if (on) item.locked = true;
    else delete item.locked;
    return {ok:true, kind:"info", message:on ? "장비를 잠갔습니다." : "잠금을 풀었습니다."};
  }
  return {list, quote, act, successor, destroy, hasPermitTarget, bulkEntries, bulkScan, bulkPick, bulkAny, bulkQuote, bulkSalvage, evened, lockable, lock, judge};
}
if (typeof module !== "undefined") module.exports = createForgeItems;
