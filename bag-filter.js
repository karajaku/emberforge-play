"use strict";

// Only filter stored inventory entries. Salvage and forge selections have
// different meanings and lifetimes, even though they share these labels.
const BagFilter = (() => {
  const defaults = () => ({kind:"", rarity:"", lock:""});
  const active = filter => !!(filter.kind || filter.rarity || filter.lock);
  function options() {
    const {kinds, kindNames, rarities, rarityNames} = (typeof module !== "undefined" ? require("./game.js") : Game).salvage;
    return {
      kind:[["","전체"], ["weapon","무기 전체"], ...kinds.map(key => [key, kindNames[key]])],
      rarity:[["","전체"], ...rarities.map(key => [key, rarityNames[key]])],
      lock:[["","전체"], ["locked","잠김"], ["unlocked","잠기지 않음"]]
    };
  }
  function summary(filter) {
    return Object.entries(options()).filter(([key]) => filter[key])
      .map(([key, choices]) => choices.find(([value]) => value === filter[key])[1]).join(" · ");
  }
  function matches(entry, filter) {
    const item = entry.gearItem;
    if (filter.rarity && filter.rarity !== entry.rarity.key) return false;
    if (filter.lock && !!item.locked !== (filter.lock === "locked")) return false;
    if (!filter.kind) return true;
    if (entry.legacy ? entry.itemType === "armor" : item.type === "armor") return filter.kind === "chest";
    if (item.kind) return filter.kind === item.kind;
    // Older swords have no weaponKind, just as in blades.weaponProfile.
    return filter.kind === "weapon" || filter.kind === (item.weaponKind ?? "sword");
  }
  function select(items, filter) {
    return active(filter) ? items.filter(entry => matches(entry, filter)) : items;
  }
  return {defaults, active, options, summary, select};
})();

if (typeof module !== "undefined") module.exports = BagFilter;
