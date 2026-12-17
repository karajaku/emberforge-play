"use strict";

// Awakening stones (docs/salvage-awakening/plan.md §3, §5). One wallet, s.salvage, holds the stones and the saved filter.
// It is created by the first thing that needs it (stones, a lock, a craft mark, a filter), so no mark exists without it.
const Salvage = (() => {
  const node = typeof module !== "undefined";
  const data = node ? require("./salvage-data.js") : SalvageData;
  const affixes = node ? require("./affix-craft.js") : AffixCraft;
  const balance = node ? require("./equipment-balance.js") : EquipmentBalance;
  const loot = node ? require("./hunt-loot.js") : HuntLoot;
  const {stone, awaken, boss:bossPay, rack, filter:defaults} = data.params;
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
  // Answers with the keys that are wrong and never throws: the board sends values by hand (tools/salvage-data-check.cjs).
  function dataErrors({params, definitions}) {
    const errors = [], leaves = new Set(definitions.map(def => def.key));
    const walk = (node, path) => {
      for (const key of Object.keys(node)) {
        const full = path + key;
        if (leaves.has(full)) continue;
        if (object(node[key]) && definitions.some(def => def.key.startsWith(full + "."))) walk(node[key], full + ".");
        else errors.push(full);
      }
    };
    if (!object(params)) return ["params"];
    walk(params, "");
    for (const {key, range, parts} of definitions) {
      const value = key.split(".").reduce((node, part) => node?.[part], params);
      if (!range) { if (!validFilter(value)) errors.push(key); continue; }
      if (parts ? !Array.isArray(value) || value.length !== parts.length : Array.isArray(value)) { errors.push(key); continue; }
      for (const n of [value].flat()) if (!int(n, ...range)) errors.push(key);
    }
    if (errors.length) return [...new Set(errors)];
    const {stone, awaken, boss} = params, rising = list => list.every((n, i) => !i || n >= list[i - 1]);
    if (!rising(stone.rarity) || stone.rarity[3] > 10 * stone.rarity[0]) errors.push("stone.rarity");
    if (!rising(stone.legacyTiers)) errors.push("stone.legacyTiers");
    if (awaken.from[0] !== 1 || awaken.from.some((n, i) => i && n <= awaken.from[i - 1])) errors.push("awaken.from");
    if (!rising(awaken.units)) errors.push("awaken.units");
    if (boss.stages.some((n, i) => i && n <= boss.stages[i - 1])) errors.push("boss.stages");
    return errors;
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
  // The price of the rank-th awakening of this base (rank 1 is the first). Never free: base 0 pays the starting value though
  // it gives no stones itself, and the board may set that value to 0 (docs/awaken-early/plan.md §3.2).
  function awakenCost(base, rank) {
    let step = 0;
    while (step + 1 < awaken.from.length && rank >= awaken.from[step + 1]) step++;
    return Math.max(1, stone.start + stone.perBase * base) * awaken.units[step];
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
  const copyFilter = filter => ({kinds:filter.kinds && [...filter.kinds], base:Array.isArray(filter.base) ? [...filter.base] : filter.base,
    tier:filter.tier, rarity:filter.rarity && [...filter.rarity]});
  function saveFilter(s, filter) {
    if (!validFilter(filter)) return {ok:false, message:"분해 조건을 확인하세요."};
    state(s).bulk = copyFilter(filter);
    return {ok:true, message:""};
  }

  // ---------- taking new pieces apart as they arrive (plan §6) ----------
  // Version 2 of the pouch: the automatic setting, its record, and the rack rule a map seals (run.salvage 1).
  const why = ["auto", "full"], recentMax = 20;
  function upgrade(s) {
    const pouch = state(s);
    pouch.version = 2;
    return pouch;
  }
  const autoOf = s => structuredClone(s.salvage?.auto ?? {on:false, filter:defaults.auto});
  function saveAuto(s, {on, filter} = {}) {
    const now = autoOf(s);
    if (on !== undefined && typeof on !== "boolean" || filter !== undefined && !validFilter(filter))
      return {ok:false, message:"분해 조건을 확인하세요."};
    upgrade(s).auto = {on:on ?? now.on, filter:copyFilter(filter ?? now.filter)};
    return {ok:true, message:""};
  }
  const emptyTally = () => ({count:[0, 0, 0, 0], stones:0, ore:0});
  const logOf = s => s.salvage?.log ?? {auto:emptyTally(), full:emptyTally(), recent:[]};
  // The stages whose first win paid a copy voucher before this rule. Frozen: saved wallets are checked against it,
  // and the board's boss.stages may differ from it.
  const voucherStages = Object.freeze([2, 4, 6, 8, 10]);
  function seal(s, run) {
    upgrade(s);
    run.salvage = 1;
    // A boss's first win pays stones where it used to pay a copy voucher (plan §8). The number is sealed as the fight opens;
    // a fight opened before this rule carries none and still pays the voucher, so an old voucher stage the data no longer lists seals 0.
    if (run.first !== 1 || run.tier <= Math.max(s.huntBest, s.bladeForge.cleared)) return;
    if (bossPay.stages.includes(run.tier)) run.firstStones = bossPay.gear * unit(balance.dropBase(run.tier));
    else if (voucherStages.includes(run.tier)) run.firstStones = 0;
  }
  // What the sealed number really put in the pouch: never past its cap.
  function payFirst(s, run) {
    const paid = Math.min(run.firstStones, stone.cap - held(s));
    earn(s, paid);
    return paid;
  }
  // How a piece compares with what is worn: forge-item-rules.js knows, and binds it here. {better(), repeated(), facts()}
  let judge = null;
  const bindJudge = fn => { judge = fn; };
  const room = (count, capacity) => Math.max(0, capacity + rack.spare - count);
  // A piece just rolled, in the shape it would be kept in. null: it goes to its rack. Otherwise it was taken apart on the spot
  // and both materials are paid: {why, stones, ore, rarity}. Uses no random number. keep: the setting and a full rack never
  // take it (a boss's first gear, a guide's piece); only a rack past its spare slots does, and its giver checks room() first.
  function incoming(s, item, {type, name, count, capacity, ore, keep = false}) {
    const view = judge(s, item, type), auto = s.salvage?.auto, worth = stones(item);
    // Better than the worn piece, unless it is a plain one the bag already holds the like of (docs/salvage-awakening/auto-duplicates.md).
    let kept;
    const better = () => kept ??= view.better() && !(rarityOf(item) === "normal" && view.repeated());
    const important = () => ["rare", "unique"].includes(rarityOf(item)) || better();
    let reason = "";
    if (!keep && auto?.on && fits(s, worth) && !filterReason(auto.filter, view.facts()) && !better()) reason = "auto";
    else if (count >= capacity && (!room(count, capacity) || !keep && !important())) reason = "full";
    if (!reason) return null;
    const paid = Math.min(worth, stone.cap - held(s)), rarity = rarityOf(item), pouch = upgrade(s);
    pouch.stones += paid;
    s.bladeForge.ore += ore;
    const log = pouch.log ??= logOf(s), tally = log[reason];
    tally.count[rarities.indexOf(rarity)]++;
    tally.stones += paid;
    tally.ore += ore;
    log.recent.unshift({name, rarity, base:item.base, why:reason, stones:paid, ore});
    log.recent.length = Math.min(log.recent.length, recentMax);
    return {why:reason, stones:paid, ore, rarity};
  }
  // The first condition a piece fails, as the short word its slot shows; "" when it passes all four (plan §5.1, §5.3).
  // facts: {rarity, kind, base, wornBase, tier}; wornBase null means there is nothing to be lower than.
  function filterReason(filter, {rarity, kind, base, wornBase, tier}) {
    if (filter.rarity && !filter.rarity.includes(rarity)) return rarityNames[rarity];
    if (filter.kinds && !filter.kinds.includes(kind)) return kindNames[kind] || "종류";
    if (filter.base === "worn" ? wornBase === null || base >= wornBase : filter.base && !filter.base.includes(base)) return baseName(base);
    if (filter.tier !== null && tier > filter.tier) return tier + "티어";
    return "";
  }

  function validItem(item) {
    return (item.crafted === undefined || item.crafted === true) && (item.locked === undefined || item.locked === true) &&
      (item.awakeningSpent === undefined || int(item.awakeningSpent, 1, Number.MAX_SAFE_INTEGER) && item.awakening >= 1);
  }
  const exact = (v, keys) => object(v) && Object.keys(v).length === keys.length && keys.every(key => Object.hasOwn(v, key));
  const tallied = n => int(n, 0, Number.MAX_SAFE_INTEGER);
  const validAuto = a => exact(a, ["on", "filter"]) && typeof a.on === "boolean" && validFilter(a.filter);
  const validTally = t => exact(t, ["count", "stones", "ore"]) && Array.isArray(t.count) && t.count.length === 4 &&
    t.count.every(tallied) && tallied(t.stones) && tallied(t.ore);
  const validLog = log => exact(log, ["auto", "full", "recent"]) && validTally(log.auto) && validTally(log.full) &&
    Array.isArray(log.recent) && log.recent.length <= recentMax && log.recent.every(row =>
      exact(row, ["name", "rarity", "base", "why", "stones", "ore"]) && typeof row.name === "string" && row.name.length > 0 && row.name.length <= 180 &&
      rarities.includes(row.rarity) && int(row.base, 0, 12) && why.includes(row.why) && tallied(row.stones) && tallied(row.ore));
  // "ok", "future" or "corrupt" for the save check.
  function check(s) {
    const pouch = s.salvage;
    if (pouch?.version > 2) return "future";
    const forge = s.bladeForge, items = [forge?.items, forge?.armors, forge?.outfit?.items].flatMap(list => Array.isArray(list) ? list : []);
    if (!items.every(item => object(item) && validItem(item))) return "corrupt";
    const run = s.mapHunt?.run, sealed = run?.salvage;
    if (run?.firstStones !== undefined && (sealed !== 1 || run.stage !== "boss" || run.first !== 1 || !int(run.firstStones, 0, stone.cap))) return "corrupt";
    if (sealed !== undefined && (sealed !== 1 || pouch?.version !== 2 || run.stage === undefined)) return "corrupt";
    if (pouch === undefined) return items.some(item => item.crafted || item.locked || item.awakeningSpent) ? "corrupt" : "ok";
    return object(pouch) && int(pouch.version, 1, 2) && int(pouch.stones, 0, stone.cap) &&
      Object.keys(pouch).every(key => ["version", "stones", "bulk", ...(pouch.version === 2 ? ["auto", "log"] : [])].includes(key)) &&
      (pouch.bulk === undefined || validFilter(pouch.bulk)) && (pouch.auto === undefined || validAuto(pouch.auto)) &&
      (pouch.log === undefined || validLog(pouch.log)) ? "ok" : "corrupt";
  }

  return {params:data.params, payFirst, voucherStages, defaults, rarities, rarityNames, kinds, kindNames, baseName, spare:rack.spare, dataErrors, unit, topTier, rarityOf,
    spentOn, refund, ownStones, stones, awakenCost, state, held, fits, fullMessage, lockedMessage, lockedRisk, gains, dismantle, earn, spend, markCrafted, validFilter, filterOf,
    saveFilter, filterReason, autoOf, saveAuto, logOf, seal, bindJudge, incoming, room, check, format};
})();
if (typeof module !== "undefined") module.exports = Salvage;
