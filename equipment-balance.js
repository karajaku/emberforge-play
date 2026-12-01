"use strict";

const EquipmentBalance = (() => {
  // Base 0 is the starter. Bases I–V cover map stages 1–25.
  const tuning = Object.freeze({
    lastEarlyBase: 5, stagesPerBase: 5,
    weaponLift: .15, healthLift: .10, ratingLift: .20, monsterShare: .25,
  });
  const weaponPowers = [30, 35, 37, 40, 43, 50, 58, 66, 75, 78, 80, 82, 85];
  const addedDamageShare = .07;
  const minimumIncreases = {SN01: 2, SN02: 1.5, SN08: 1.4, PN18: 2, SN13: 2, SN14: 2, SN15: 2};
  const addedDamage = new Set(["PN07", "PN08", "PN09", "PN10"]);
  const dropBase = rank => 1 + Math.floor((rank - 1) / tuning.stagesPerBase);
  const validItemLevel = level => Number.isSafeInteger(level) && level >= 1;
  const validDropLevel = item => item.itemLevel === undefined ||
    (validItemLevel(item.itemLevel) && item.rank === Math.min(item.itemLevel, 60));
  const lateLevelGrowth = level => Math.log2(1 + Math.max(0, level - 60) / 20);
  function itemLevelMultiplier(level) {
    if (!validItemLevel(level)) return 1;
    return 1 + .0006 * (Math.min(level, 60) - 1) + .14 * lateLevelGrowth(level);
  }
  function itemLevelElementBonus(level) {
    if (!validItemLevel(level)) return 0;
    return Math.floor((Math.min(level, 60) - 1) / 30) + Math.floor(2 * lateLevelGrowth(level));
  }
  function optionValue(base, mod, definition) {
    const increase = addedDamage.has(mod.key)
      ? addedDamageShare * weaponPowers[base ?? 0] : minimumIncreases[mod.key];
    if (!increase) return mod.value;
    // Use the full T1–T10 interval. Mapping each tier independently would
    // make the strongest low-tier rolls outperform the next tier.
    const {low, high} = definition;
    return mod.value + increase * (high - mod.value) / (high - low);
  }
  function baseWeight(base, settings=tuning) {
    if (!Number.isInteger(base) || base < 1) return 0;
    return Math.max(0, (settings.lastEarlyBase + 1 - base) / settings.lastEarlyBase);
  }
  function weaponPower(base, settings=tuning) {
    return weaponPowers[base] * (1 + settings.weaponLift * baseWeight(base, settings));
  }
  // Monster pressure depends only on the stage. Freeze the two multipliers
  // at admission so future tuning also preserves maps already in progress.
  function mapPressure(tier, settings=tuning) {
    const {stagesPerBase, lastEarlyBase, monsterShare, weaponLift, healthLift} = settings;
    const end = stagesPerBase * lastEarlyBase + 1;
    const rise = Math.min(1, (tier - 1) / stagesPerBase);
    const fall = Math.max(0, Math.min(1, (end - tier) / Math.max(1, end - stagesPerBase - 1)));
    const share = rise * fall * monsterShare;
    return {hp: 1 + share * weaponLift, attack: 1 + share * healthLift};
  }
  return {tuning, dropBase, baseWeight, weaponPower, optionValue, mapPressure,
    validItemLevel, validDropLevel, itemLevelMultiplier, itemLevelElementBonus};
})();

if (typeof module !== "undefined") module.exports = EquipmentBalance;
