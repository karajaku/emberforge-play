"use strict";

const AffixCraft = (() => {
  const balance = typeof module !== "undefined" ? require("./equipment-balance.js") : EquipmentBalance;
  const live = typeof module !== "undefined" ? require("./live-affixes.js") : LiveAffixes;
  const dropTables = typeof module !== "undefined" ? require("./drop-tables.js") : DropTables;
  const loot = typeof module !== "undefined" ? require("./hunt-loot.js") : HuntLoot;
  const kinds = ["weapon", "armor", "helm", "shoulder", "legs", "gloves", "neck", "ring", "cloak"];
  const prefixes = [
    "날카로운",
    "정확한",
    "격렬한",
    "되받는",
    "찢어내는",
    "마무리하는",
    "선제하는",
    "생명 어린",
    "견고한",
    "굳건한",
    "수호하는",
    "버티는",
  ];
  const suffixes = [
    "신속의",
    "예리함의",
    "치명의",
    "기세의",
    "재촉의",
    "응급의",
    "회생의",
    "철벽의",
    "상처의",
    "불길 침식의",
    "서리 침식의",
    "번개 침식의",
  ];
  const uniqueNames = [
    "새벽을 여는 날",
    "불굴의 잔갑",
    "첫 결심",
    "되받는 바위",
    "벼랑의 발걸음",
    "불면의 손",
    "꺼지지 않는 기세",
    "깊은 상흔",
    "귀환의 숨",
  ];
  const currency = [
    "첫불씨",
    "겹불씨",
    "도약 불씨",
    "만개 불씨",
    "별금 불씨",
    "뒤바꿈 불씨",
    "새벽 불씨",
    "비움 불씨",
    "전설 불씨",
    "금단 불씨",
  ];
  const pools = [
    "P1,P2,P3,P4,P5,P6,P7,P8,P10,P11,S1,S2,S3,S4,S5,S8,S9,S10,S11,S12".split(","), // 무기
    "P1,P2,P4,P6,P7,P8,P9,P10,P11,P12,S2,S4,S5,S6,S7,S8,S9,S10,S11,S12".split(","), // 흉갑
    "P1,P2,P3,P5,P6,P7,P8,P10,P11,P12,S2,S3,S4,S5,S6,S7,S8,S10,S11,S12".split(","), // 투구
    "P1,P2,P3,P4,P6,P8,P9,P10,P11,P12,S1,S2,S4,S6,S7,S8,S9,S10,S11,S12".split(","), // 어깨
    "P1,P2,P4,P5,P6,P8,P9,P10,P11,P12,S1,S3,S5,S6,S7,S8,S9,S10,S11,S12".split(","), // 다리
    "P1,P2,P3,P4,P5,P6,P7,P8,P9,P11,S1,S2,S3,S4,S5,S7,S9,S10,S11,S12".split(","), // 장갑
    "P1,P3,P4,P5,P6,P7,P8,P10,P11,P12,S1,S2,S3,S4,S5,S6,S9,S10,S11,S12".split(","), // 목걸이
    "P1,P2,P3,P4,P5,P6,P8,P10,P11,P12,S1,S2,S3,S6,S7,S8,S9,S10,S11,S12".split(","), // 반지
    "P1,P2,P5,P6,P7,P8,P9,P10,P11,P12,S1,S2,S5,S6,S7,S8,S9,S10,S11,S12".split(","), // 망토
  ];
  const defs = Object.fromEntries(
    [
      ["P", prefixes, "ABBBBBBABCDD"],
      ["S", suffixes, "DDBAACCDADDD"],
    ].flatMap(([side, names, groups]) =>
      names.map((name, i) => [side + (i + 1), { name, side, group: groups[i] }]),
    ),
  );
  const statFamilyCounts = {
    PN02: "P1", PN04: "P9", PN06: "P8", PN11: "P2", PN13: "P3", PN14: "P4", PN18: "P11",
    SN01: "S1", SN02: "S2", SN03: "S3", SN08: "P10", SN12: "S7",
    SN13: "S10", SN14: "S11", SN15: "S12", PN101: "P7", PN102: "P12",
    SN102: "S6", SN104: "S8", PN108: "P6",
  };
  const family = {
    ...statFamilyCounts,
    power: "P1",
    strike: "P2",
    heavy: "P3",
    counter: "P4",
    rupture: "P5",
    finish: "P6",
    vitality: "P8",
    plating: "P10",
    skillWard: "P11",
    lastWard: "P12",
    haste: "S1",
    momentum: "S4",
    cooldown: "S5",
    guard: "S6",
    parryHeal: "S6",
    recovery: "S7",
    mending: "S7",
    fortify: "S8",
    retaliation: "S8",
    wounds: "S9",
    bracing: "legacyBracing",
  };
  Object.assign(defs, live.defs);
  // The first journey's line (docs/first-journey-craft/plan.md §5.3): the first ember of cards 1~5 writes it on the wooden
  // sword, and nothing else does. Never in a pool or a card. fixed: the stored and effective value in game units: 37.5 ×
  // the damage unit (8/30) is +10.0 on the map's hits (a test pins it). No tier curve, no low-base factor, no refine grade.
  defs.FJ01 = { name: "공격력", kind: "고정", unit: "", side: "P", journey: true, fixed: 37.5,
    description: "첫 여정의 첫불씨로 새긴 고정 공격력입니다." };
  // The first craft's other two cards (docs/first-craft-cards/plan.md §4): lines of the same kind on the same wooden sword.
  // FJ02 divides the swing interval by 1 + value/100 (outside the haste cap); FJ03 multiplies the damage the hero takes by
  // 1 − value/100 (outside the defense cap). The values are the sizes the pre-measurement picked (pre-measure.md P1).
  defs.FJ02 = { name: "공격속도", kind: "고정", unit: "%", side: "S", journey: true, fixed: 125,
    description: "첫 여정의 첫불씨로 새긴 공격속도입니다. 다음 공격까지의 시간이 줄어듭니다." };
  defs.FJ03 = { name: "받는 피해 감소", kind: "고정", unit: "%", side: "S", journey: true, fixed: 50,
    description: "첫 여정의 첫불씨로 새긴 피해 감소입니다. 받는 피해가 줄어듭니다." };
  const familyOf = (mod) => family[mod.key] || mod.key;
  const sideOf = (mod) => defs[mod.key]?.side || (mod.key === "bracing" ? "P" : mod.key === "lastWard" ? "S" : familyOf(mod)[0]);
  const kindOf = (item) => item.kind || item.type || "weapon";
  const lines = (item) => item.mods || [];
  const rarity = item => loot.itemRarity(item).key;
  function integer(rng, min, max) {
    const r = rng();
    if (!(r >= 0 && r < 1)) throw new RangeError("Invalid random draw");
    return min + Math.floor(r * (max - min + 1));
  }
  function pool(item, includeCardOnly = false) {
    const kind = kindOf(item), keys = live.pools[kind] || [];
    return includeCardOnly && kind === "weapon" ? [...keys, "PN19"] : keys;
  }
  function bounds(key, t) {
    const def = defs[key];
    // A fixed line has one value: 7 (reroll the values) never takes it.
    if (def.fixed) return [def.fixed * 2, def.fixed * 2, 2];
    if (def.step) {
      const scale = Math.round(1 / def.step);
      const first = Math.round(def.low * scale);
      const points = Math.round(def.high * scale) - first + 1;
      return [first + Math.floor((t - 1) * points / 10), first + Math.floor(t * points / 10) - 1, scale];
    }
    const g = defs[key].group;
    if (g === "B") return [4 * t - 2, 4 * t, 1];
    if (g === "D") return [10 * t - 5, 10 * t, 10];
    return [2 * t - 1, 2 * t, g === "C" ? 10 : 1];
  }
  function candidates(item, excluded, includeBleed = false) {
    const used = new Set(lines(item).map(familyOf));
    const p = lines(item).filter((m) => sideOf(m) === "P").length;
    const s = lines(item).length - p;
    return pool(item, includeBleed).filter(
      (key) => !used.has(familyOf({key})) && familyOf({key}) !== excluded && (defs[key].side === "P" ? p : s) < 3,
    );
  }
  function cardCandidates(item, excluded, style) {
    const keys = candidates(item, excluded, style === "wound");
    return kindOf(item) === "weapon" ? keys.filter(key => key !== "PN101" && key !== "SN101") : keys;
  }
  function weighted(weights, rng) {
    let r = integer(
      rng,
      1,
      weights.reduce((a, b) => a + b, 0),
    );
    return weights.findIndex((weight) => (r -= weight) <= 0);
  }
  function add(item, rng, excluded) {
    const available = candidates(item, excluded);
    if (!available.length) throw new RangeError("No affix available");
    const key = available[integer(rng, 0, available.length - 1)];
    item.mods.push(rollMod(item, key, rng));
  }
  // ATC1 (docs/affix-tier-curve.md §4): tier t unlocks at stage S_t = 6t−5 as before, but its weight ramps in over the
  // `tierLead` stages before S_t. Integer form of (11−t)·clamp((r−S_t+L)/L, 0, 1), scaled by L. Stages clamp to 1–60.
  const tierLead = 6;
  const tierStage = (rank) => Math.min(60, Math.max(1, Math.trunc(Number(rank)) || 1));
  function tierWeights(rank) {
    const r = tierStage(rank);
    return Array.from({ length: 10 }, (_, i) => (10 - i) * Math.min(tierLead, Math.max(0, r - (6 * i + 1) + tierLead)));
  }
  const tierCap = (rank) => tierWeights(rank).findLastIndex((w) => w > 0) + 1;
  function rollMod(item, key, rng) {
    const tier = 1 + weighted(tierWeights(item.rank), rng);
    const [lo, hi, scale] = bounds(key, tier);
    return { key, tier, value: integer(rng, lo, hi) / scale };
  }
  function range(mod, legacyDefs) {
    if (defs[mod.key]) return bounds(mod.key, mod.tier);
    if (mod.ascended || !legacyDefs?.[mod.key]) return null;
    return [...legacyDefs[mod.key].ranges[mod.tier - 1], 1];
  }
  const awakening = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
  function eligible(item, n, legacyDefs, legacyOffer = false, paidBeforeAwakening = false) {
    if (
      !item ||
      item.corrupted ||
      !kinds.includes(kindOf(item)) ||
      !Number.isInteger(item.rank) ||
      item.rank < 1 ||
      item.rank > 60
    )
      return false;
    const mods = lines(item);
    const prefixes = mods.filter((m) => sideOf(m) === "P").length;
    if (prefixes > 3 || mods.length - prefixes > 3 || new Set(mods.map(familyOf)).size !== mods.length)
      return false;
    const k = mods.length;
    if (item.unique) return n === 10;
    switch (n) {
      case 1:
        return k === 0;
      case 9:
        return k === 0 && !awakening.marked(item);
      case 4:
        return awakening.managed(item) ? k >= 3 && awakening.rankOf(item) >= 5 &&
          !awakening.full(item) && candidates(item).length > 0 : k === 0;
      case 2:
        return k === 1;
      case 3:
        return k === (legacyOffer ? 3 : 2);
      case 5:
        return k >= (legacyOffer ? 4 : 3) && k <= 5 && (paidBeforeAwakening || !awakening.full(item));
      case 6:
        return k >= 4 && k <= 6;
      case 7:
        return lines(item).some((mod) => {
          const r = range(mod, legacyDefs);
          return r && r[0] < r[1];
        });
      case 8:
        return k > 0 && k <= 6;
      case 10:
        return true;
      default:
        return false;
    }
  }
  function apply(source, n, rng, legacyDefs) {
    if (!eligible(source, n, legacyDefs)) return { ok: false };
    const item = structuredClone(source);
    item.mods ??= [];
    if ([1, 2, 3, 5].includes(n)) add(item, rng);
    if (n === 4) {
      if (awakening.managed(item)) {
        const limit = awakening.limit(item);
        while (item.mods.length < limit && candidates(item).length) add(item, rng);
      } else {
        const count = 4 + weighted([60, 30, 10], rng);
        for (let i = 0; i < count; i++) add(item, rng);
      }
    }
    if (n === 6 || n === 8) {
      const [removed] = item.mods.splice(integer(rng, 0, item.mods.length - 1), 1);
      if (n === 6) add(item, rng, familyOf(removed));
    }
    if (n === 7)
      for (const mod of item.mods) {
        const r = range(mod, legacyDefs);
        if (r) mod.value = integer(rng, r[0], r[1]) / r[2];
      }
    if (n === 9) {
      if (rng() >= 0.1) return { ok: true, item: null };
      item.unique = kindOf(item);
      item.uniqueStats = [10, 10, 20];
    }
    if (n === 10) {
      item.corrupted = true;
      const result = weighted([40, 35, 25], rng);
      if (result === 1 && item.unique)
        item.uniqueStats = [10, 10, 20].map((v) => v * (rng() < 0.5 ? 0.8 : 1.2));
      if (result === 1 && !item.unique) {
        const count = Math.max(1, item.mods.length);
        item.mods = [];
        for (let i = 0; i < count; i++) add(item, rng);
      }
      if (result === 2)
        item.sockets = Array.from(
          { length: weighted([20, 60, 20], rng) },
          () => ["fire", "life", "iron"][integer(rng, 0, 2)],
        );
    }
    if (item.ascended && !item.mods.some((mod) => mod.ascended)) delete item.ascended;
    return { ok: true, item };
  }
  function effectiveValue(item, mod, balanced = true) {
    if (defs[mod.key]?.fixed) return defs[mod.key].fixed;
    // Stored rolls stay in the original range for crafting, inheritance and save validation.
    let value = balanced ? balance.optionValue(item.base, mod, defs[mod.key]) : mod.value;
    if (balanced && Number.isInteger(item.base) && (mod.key === "PN01" || mod.key === "PN05")) {
      value *= 0.4 + 0.0375 * Math.min(12, Math.max(0, item.base));
    }
    if (kindOf(item) !== "weapon") {
      if (!live.defs[mod.key]) return value;
      return value * (100 + 5 * Math.min(3, Math.floor((item.level || 0) / 5))) / 100;
    }
    const grade = item.promotionGrade ?? (item.recordId ? item.grade : 0);
    return (value * (10 + grade)) / (10 + (mod.migrationGrade || 0));
  }
  // GD1: the line counts are the drop data's (lines.*); params is the sealed revision of the map the piece fell on, otherwise 1.
  function generateDrop(item, rng, rarity, params=dropTables.legacy()) {
    const count = rarity===undefined ? weighted(params["lines.unrated"], rng) :
      rarity==="magic" ? 1+weighted(params["lines.magic"],rng) : rarity==="rare" ? 4+weighted(params["lines.rare"],rng) : 0;
    item.mods = [];
    item.affixVersion = 1;
    if (rarity==="unique") { item.unique=kindOf(item); item.uniqueStats=[10,10,20]; }
    for (let i = 0; i < count; i++) add(item, rng);
    return item;
  }
  function validLines(item, legacyDefs = {}) {
    if (!Array.isArray(item.mods) || item.mods.length > 6 || !kinds.includes(kindOf(item))) return false;
    const used = new Set();
    let prefixes = 0;
    for (const mod of item.mods) {
      if (!mod || !Number.isInteger(mod.tier) || mod.tier < 1) return false;
      const def = defs[mod.key];
      if (def?.journey) {
        // The first journey's line: the one line of the wooden sword, tier 1, its fixed value (plan §5.3).
        if (kindOf(item) !== "weapon" || item.firstForestItem !== "woodSword-1" || item.mods.length !== 1 || mod.tier !== 1 ||
            mod.value !== def.fixed || mod.ascended !== undefined || mod.migrationGrade !== undefined) return false;
      } else if (def) {
        const allowed = def.live ? pool(item, true) : pools[kinds.indexOf(kindOf(item))];
        if (
          !allowed.includes(mod.key) ||
          mod.tier > tierCap(item.rank) ||
          mod.ascended !== undefined ||
          mod.migrationGrade !== undefined
        )
          return false;
        const [lo, hi, scale] = bounds(mod.key, mod.tier);
        const raw = mod.value * scale;
        if (!Number.isFinite(mod.value) || Math.abs(raw - Math.round(raw)) > 1e-8 || Math.round(raw) < lo || Math.round(raw) > hi) return false;
      } else {
        const range = legacyDefs[mod.key]?.ranges?.[mod.tier - 1];
        if (kindOf(item) !== "weapon" && kindOf(item) !== "armor") return false;
        if (
          [
            "vitality",
            "plating",
            "bracing",
            "skillWard",
            "mending",
            "parryHeal",
            "lastWard",
            "retaliation",
          ].includes(mod.key) !==
          (kindOf(item) === "armor")
        )
          return false;
        if (
          !range ||
          mod.tier > (item.rank <= 10 ? 1 : item.rank <= 20 ? 2 : item.rank <= 40 ? 3 : 4) ||
          !Number.isInteger(mod.value) ||
          (mod.ascended ? mod.value !== 0 : mod.value < range[0] || mod.value > range[1])
        )
          return false;
        if (
          mod.migrationGrade !== undefined &&
          (!Number.isInteger(mod.migrationGrade) ||
            mod.migrationGrade < 0 ||
            mod.migrationGrade > (item.promotionGrade || 0))
        )
          return false;
      }
      const id = familyOf(mod);
      if (used.has(id)) return false;
      used.add(id);
      prefixes += Number(sideOf(mod) === "P");
    }
    return prefixes <= 3 && item.mods.length - prefixes <= 3;
  }
  function validState(item, legacyDefs) {
    if (
      item.promotionGrade !== undefined &&
      (kindOf(item) !== "weapon" ||
        !Number.isInteger(item.promotionGrade) ||
        item.promotionGrade < 0 ||
        item.promotionGrade > 3)
    )
      return false;
    if (
      item.growthLevel !== undefined &&
      (kindOf(item) !== "weapon" ||
        !Number.isInteger(item.growthLevel) ||
        item.growthLevel < 20 ||
        item.growthLevel > 9999)
    )
      return false;
    if (item.affixVersion === undefined)
      return (
        item.unique === undefined &&
        item.corrupted === undefined &&
        item.sockets === undefined &&
        item.uniqueStats === undefined
      );
    if (item.affixVersion !== 1 || !validLines(item, legacyDefs)) return false;
    if (item.corrupted !== undefined && item.corrupted !== true) return false;
    if (
      item.sockets !== undefined &&
      (!item.corrupted ||
        !Array.isArray(item.sockets) ||
        item.sockets.length > 2 ||
        item.sockets.some((k) => !["fire", "life", "iron"].includes(k)))
    )
      return false;
    if (!item.unique) return item.unique === undefined && item.uniqueStats === undefined;
    return (
      item.unique === kindOf(item) &&
      !item.mods.length &&
      Array.isArray(item.uniqueStats) &&
      item.uniqueStats.length === 3 &&
      item.uniqueStats.every(
        (value, i) =>
          value === [10, 10, 20][i] || (item.corrupted && [8, 12].includes(value / (i === 2 ? 2 : 1))),
      )
    );
  }
  return {
    statFamilyCounts,
    pool,
    currency,
    kinds,
    defs,
    uniqueNames,
    kindOf,
    rarity,
    sideOf,
    familyOf,
    bounds,
    eligible,
    apply,
    add,
    weighted,
    rollMod,
    tierWeights,
    tierCap,
    candidates,
    cardCandidates,
    effectiveValue,
    generateDrop,
    validLines,
    validState,
  };
})();
if (typeof module !== "undefined") module.exports = AffixCraft;
