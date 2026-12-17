"use strict";

// Awakening stones (docs/salvage-awakening/plan.md §3, §5). One wallet, s.salvage, holds the stones and the saved filter.
// It is created by the first thing that needs it (stones, a lock, a craft mark, a filter), so no mark exists without it.
const Salvage = (() => {
  const node = typeof module !== "undefined";
  const data = node ? require("./salvage-data.js") : SalvageData;
  const affixes = node ? require("./affix-craft.js") : AffixCraft;
  const loot = node ? require("./hunt-loot.js") : HuntLoot;
  const {stone, awaken, rack, filter:defaults} = data.params;
  const rarities = ["normal", "magic", "rare", "unique"];
  const rarityNames = {normal:"일반", magic:"매직", rare:"레어", unique:"유니크"};
  const kindNames = {sword:"한손검", axe:"도끼", mace:"철퇴", dagger:"단검", chest:"흉갑", helm:"투구", shoulder:"어깨",
    legs:"다리", gloves:"장갑", neck:"목걸이", ring:"반지", cloak:"망토"};
  const kinds = Object.keys(kindNames);
  const roman = ["순철","I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"];
  const baseName = base => base ? "베이스 " + roman[base] : roman[0];
  const int = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
  const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const format = n => n.toLocaleString("ko-KR");

  // What the values must never allow: a loop that pays, or a range the plan did not weigh (plan §3.4, §4).
  function dataErrors({params, definitions}) {
    const errors = [];
    for (const {key, range} of definitions) {
      if (!range) continue;
      const value = key.split(".").reduce((node, part) => node?.[part], params);
      for (const n of [value].flat()) if (!int(n, ...range)) errors.push(key);
    }
    const {stone, awaken, filter} = params, rising = list => list.every((n, i) => !i || n >= list[i - 1]);
    if (stone.rarity.length !== 4 || !rising(stone.rarity) || stone.rarity[3] > 10 * stone.rarity[0]) errors.push("stone.rarity");
    if (stone.legacyTiers.length !== 4 || !rising(stone.legacyTiers)) errors.push("stone.legacyTiers");
    if (awaken.from[0] !== 1 || awaken.from.length !== awaken.units.length || !rising(awaken.units) ||
        awaken.from.some((n, i) => i && n <= awaken.from[i - 1])) errors.push("awaken");
    for (const key of ["bulk", "guide"]) if (!validFilter(filter[key])) errors.push("filter." + key);
    return [...new Set(errors)];
  }

  const unit = base => base > 0 ? stone.start + stone.perBase * base : 0;
  const levelShare = level => Math.max(0, Math.min(stone.levelMax, Math.floor(((level ?? 0) - stone.levelFrom) / stone.levelStep)));
  // The highest option tier on today's 1~10 scale; 0 without options. A unique's own lines are not options.
  function topTier(item) {
    if (item.unique) return 0;
    return Math.max(0, ...(item.mods || []).map(mod => affixes.defs[mod.key] ? mod.tier : stone.legacyTiers[mod.tier - 1] ?? 0));
  }
  const rarityOf = item => loot.itemRarity(item).key;
  const spentOn = item => item.awakeningSpent || 0;
  const refund = item => Math.floor(spentOn(item) * stone.refundPercent / 100);
  function ownStones(item) {
    if (!(item.base > 0)) return 0;
    const percent = stone.rarity[rarities.indexOf(rarityOf(item))] * (100 + stone.tierPercent * topTier(item)) +
      stone.enhancePercent * Math.max(0, (item.level || 0) - stone.enhanceFrom + 1);
    return Math.floor((unit(item.base) + levelShare(item.itemLevel)) * percent / 100);
  }
  const stones = item => ownStones(item) + refund(item);
  // The price of the rank-th awakening of this base (rank 1 is the first).
  function awakenCost(base, rank) {
    let step = 0;
    while (step + 1 < awaken.from.length && rank >= awaken.from[step + 1]) step++;
    return unit(base) * awaken.units[step];
  }

  const state = s => s.salvage ??= {version:1, stones:0};
  const held = s => s.salvage?.stones ?? 0;
  const fits = (s, n) => held(s) + n <= stone.cap;
  const lockedMessage = "잠근 장비입니다. 잠금을 먼저 풀어 주세요.";
  const lockedRisk = "잠근 장비는 파괴될 수 있는 강화를 할 수 없습니다.";
  const fullMessage = "각성석 보유 한도에 도달했습니다.";
  function earn(s, n) {
    if (n) state(s).stones += n;
  }
  function spend(s, n) {
    if (held(s) < n) throw new RangeError("Not enough awakening stones");
    state(s).stones -= n;
  }
  const gains = (n, ore) => (n ? "각성석 +" + format(n) + " · " : "") + "각인석 +" + format(ore);
  // One piece taken apart on its own: pays both materials. The caller removes it after an ok, in the same command.
  function dismantle(s, item, ore) {
    if (item.locked) return {ok:false, message:lockedMessage};
    const n = stones(item);
    if (!fits(s, n)) return {ok:false, message:fullMessage};
    earn(s, n);
    s.bladeForge.ore += ore;
    return {ok:true, message:gains(n, ore)};
  }
  function markCrafted(s, item) {
    state(s);
    item.crafted = true;
  }

  const listOf = (value, known) => value === null ||
    Array.isArray(value) && value.length <= known.length && new Set(value).size === value.length && value.every(v => known.includes(v));
  const bases = Array.from({length:12}, (_, i) => i + 1);
  function validFilter(f) {
    return object(f) && Object.keys(f).length === 4 && listOf(f.kinds, kinds) && listOf(f.rarity, rarities) &&
      (f.base === "worn" || listOf(f.base, bases)) && (f.tier === null || int(f.tier, 1, 9));
  }
  const filterOf = s => structuredClone(s.salvage?.bulk ?? defaults.bulk);
  function saveFilter(s, filter) {
    if (!validFilter(filter)) return {ok:false, message:"분해 조건을 확인하세요."};
    state(s).bulk = {kinds:filter.kinds && [...filter.kinds], base:Array.isArray(filter.base) ? [...filter.base] : filter.base,
      tier:filter.tier, rarity:filter.rarity && [...filter.rarity]};
    return {ok:true, message:""};
  }
  // The first condition a piece fails, as the short word its slot shows; "" when it passes all four (plan §5.1, §5.3).
  // facts: {rarity, kind, base, wornBase, tier}; wornBase null means there is nothing to be lower than.
  function filterReason(filter, {rarity, kind, base, wornBase, tier}) {
    if (filter.rarity && !filter.rarity.includes(rarity)) return rarityNames[rarity];
    if (filter.kinds && !filter.kinds.includes(kind)) return kindNames[kind];
    if (filter.base === "worn" ? wornBase === null || base >= wornBase : filter.base && !filter.base.includes(base)) return baseName(base);
    if (filter.tier !== null && tier > filter.tier) return tier + "티어";
    return "";
  }

  function validItem(item) {
    return (item.crafted === undefined || item.crafted === true) && (item.locked === undefined || item.locked === true) &&
      (item.awakeningSpent === undefined || int(item.awakeningSpent, 1, Number.MAX_SAFE_INTEGER) && item.awakening >= 1);
  }
  // "ok", "future" or "corrupt" for the save check.
  function check(s) {
    const pouch = s.salvage;
    if (pouch?.version > 1) return "future";
    const forge = s.bladeForge, items = [forge?.items, forge?.armors, forge?.outfit?.items].flatMap(list => Array.isArray(list) ? list : []);
    if (!items.every(item => object(item) && validItem(item))) return "corrupt";
    if (pouch === undefined) return items.some(item => item.crafted || item.locked || item.awakeningSpent) ? "corrupt" : "ok";
    return object(pouch) && pouch.version === 1 && int(pouch.stones, 0, stone.cap) &&
      Object.keys(pouch).every(key => ["version", "stones", "bulk"].includes(key)) &&
      (pouch.bulk === undefined || validFilter(pouch.bulk)) ? "ok" : "corrupt";
  }

  return {params:data.params, defaults, rarities, rarityNames, kinds, kindNames, baseName, spare:rack.spare, dataErrors, unit, topTier, rarityOf,
    spentOn, refund, ownStones, stones, awakenCost, state, held, fits, fullMessage, lockedMessage, lockedRisk, gains, dismantle, earn, spend, markCrafted, validFilter, filterOf,
    saveFilter, filterReason, check, format};
})();
if (typeof module !== "undefined") module.exports = Salvage;
