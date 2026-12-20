"use strict";

// Compare the same loadout the profile would show after choosing the first
// equip action in the bag detail. Never run a command on the player's save.
const BagPower = (() => {
  const game = () => typeof module !== "undefined" ? require("./game.js") : Game;

  function afterEquip(s, {id, comparison, legacy}) {
    const slot = comparison?.slot;
    if (!id || !slot || legacy) return null;
    const rack = s.bladeForge;
    let preview;
    if (slot === "weapon") {
      if (id === rack.deployed || id === rack.extraDeployed) return null;
      preview = {...rack, equipped:id};
    } else if (slot === "chest") {
      preview = {...rack, armorEquipped:id};
    } else {
      const kit = rack.outfit;
      preview = {...rack, outfit:{...kit, equipped:{...kit.equipped, [slot]:id}}};
    }
    const {power} = game().profilePower({...s, bladeForge:preview});
    return Number.isFinite(power) ? power : null;
  }

  function sorted(s, items) {
    // Evaluate once per stored item, not once per comparison. Stable ties
    // preserve the original order, including unavailable previews at the end.
    return items.map(item => ({...item, wearPower:afterEquip(s, item)}))
      .sort((a, b) => (b.wearPower ?? -1) - (a.wearPower ?? -1));
  }

  return {sorted};
})();

if (typeof module !== "undefined") module.exports = BagPower;
