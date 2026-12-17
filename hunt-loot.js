"use strict";
const HuntLoot = (() => {
  const dropTables = typeof module !== "undefined" ? require("./drop-tables.js") : DropTables;
  // The record sword's promotions. A drop's own quality reads as 품질 1~4 in its detail (docs/salvage-awakening/plan.md §7).
  const baseGradeNames = ["승급 I", "승급 II", "승급 III", "승급 IV"];
  const qualityName = grade => "품질 " + (grade + 1);
  function equipmentLevelName(level) {
    return Number.isSafeInteger(level) && level >= 1 ? "Lv." + level.toLocaleString("ko-KR") : "";
  }
  const itemRarities = [
    {key:"rare", name:"레어", minLines:3},
    {key:"magic", name:"매직", minLines:1},
    {key:"normal", name:"일반", minLines:0},
  ];
  function itemRarity(item) {
    // Owned gear has mods. A hunt receipt keeps only the count at drop time.
    if (item.unique) return {key:"unique",name:"유니크"};
    const lines = item.mods?.length ?? item.lines ?? 0;
    return itemRarities.find(rarity => lines >= rarity.minLines);
  }
  const baseGradeRules = [
    { caps: [1, 1], min: 0, max: 2 },
    { caps: [2, 1], min: 2, max: 3 },
    { caps: [2, 2], min: 3, max: 4 },
    { caps: [3, 3], min: 4, max: 6 },
  ];
  // Grade rolls use basis points. Equipment types roll independently. GD1: the weights are the drop data's (baseGrade.*);
  // params is the revision the roll reads — a map's sealed one, otherwise revision 1.
  function weights(rank, bossBonus=true, params=dropTables.legacy()) {
    return dropTables.baseGradeWeights(params, rank, bossBonus);
  }
  function dropOdds(rank, first = false) {
    const legacy = dropTables.legacy()["baseGrade.legacyItemPercent"];
    const itemPercent = rank % 5 === 0 || (first && rank % 5 === 1) ? legacy.bossOrFirst : legacy.normal;
    const distribution = weights(rank);
    return {
      itemPercent,
      grades: distribution.map((w) => w / 100),
      perWin: distribution.map((w) => (w * itemPercent) / 10000),
    };
  }
  function rollGrade(rank, rng, bossBonus=true, params=dropTables.legacy()) {
    let roll = Math.min(9999, Math.floor(rng() * 10000));
    const chances = weights(rank,bossBonus,params);
    for (let grade = 0; grade < 3; grade++) {
      if (roll < chances[grade]) return grade;
      roll -= chances[grade];
    }
    return 3;
  }
  const armorDefs = {};
  function mod(side, key, name, ranges) {
    armorDefs[key] = { side, name, ranges };
  }
  const small = [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
  ];
  const defense = [
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
  ];
  mod("prefix", "vitality", "최대 체력", small);
  mod("prefix", "plating", "상시 피해 감소", defense);
  mod("prefix", "bracing", "방어 중 피격 감소", [
    [3, 5],
    [6, 8],
    [9, 11],
    [12, 14],
  ]);
  mod("prefix", "skillWard", "적 스킬 피격 감소", small);
  mod("suffix", "mending", "처치 후 최대 체력 회복", defense);
  mod("suffix", "parryHeal", "스킬 방어 시 최대 체력 회복", defense);
  mod("suffix", "lastWard", "체력 절반 이하 피격 감소", small);
  mod("suffix", "retaliation", "반격 후 다음 피격 감소", small);
  const armorStageNames = ["흉갑 연마", "수문장의 내구 시험", "이중 담금질"];
  return { baseGradeNames, qualityName, equipmentLevelName, itemRarity, baseGradeRules, dropOdds, rollGrade, armorDefs, armorStageNames };
})();
if (typeof module !== "undefined") module.exports = HuntLoot;
