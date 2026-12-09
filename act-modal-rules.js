"use strict";
// Which window (modal) the screen shows after an action has been performed and saved.
// ui.js act() hands over what it already knows and applies the answer; this file reads no DOM or game state.
//
// The rules run top to bottom and each matching rule overwrites the window chosen so far, so a later rule wins
// (e.g. `temper` closes the window even when it failed, and a battle result is decided last). A new action's
// window goes into this table as one entry, in the place that keeps that order; act() itself is not branched.
const ActModalRules = (() => {
  // Actions whose success plays the forge strike (hammer, outcome label and sound) in act().
  const forgeStrikes = Object.freeze([
    "enhance",
    "bladeForge",
    "bladeArmor",
    "bladeWorkFinish",
    "bladeArmorWorkFinish",
    "focusEnhance",
    "restorePeak",
    "recoverEdge",
    "reforge",
    "craftFinish",
    "craftInherit",
    "routeFinish",
    "routeSupply",
    "doubleStrike",
    "journeyForge",
    "journeyBulk",
    "breathForge",
    "temper",
  ]);
  // Tower steps draw their own battle in the tower scene, so their battle result opens no battle window.
  const towerBattles = Object.freeze(["manualTowerStep", "fastTowerStep", "startTower", "towerMode", "resumeTower"]);
  const closing = Object.freeze(["craftFinish", "autoMine", "promoteSword", "chooseSwordTrait", "journeyBulk"]);
  const profile = Object.freeze(["profileName", "profileTitle", "profileTitleClear", "profileIcon"]);
  const closingAlways = Object.freeze(["sell", "rebirth", "restart", "guild", "fuse", "raid"]);

  // Each entry: when(c, modal) → truthy to apply; to: the next window (a string or c → string); signal: what act()
  // must also do at that point. `c` fields:
  //   action      the action actually performed (after an automatic or repeat guard may have replaced it)
  //   equivalent  bladeArmor* renamed to blade*, from the action as pressed; armorAction  pressed a bladeArmor*
  //   arg         the argument actually performed      ok  result.ok      battle  result.battle
  //   repeatGuard the repeat-hunting guard, if any      forgeItemAction  the action pressed was forgeItem*
  //   sourceInventoryMenu  the inventory-* window the action was pressed from, or ""
  //   forgeOutfitSlot      the forge's outfit slot      finalKey  the final-trial move pressed, if any
  //   finalTrial           the work weapon's final trial after the action (still open or gone)
  //   transferTargets(arg) the soul-transfer targets, asked only for a successful soulRebirth
  const rules = [
    { when: c => c.forgeItemAction, to: "" },
    { when: (c, modal) => c.ok && !!c.sourceInventoryMenu && modal === c.sourceInventoryMenu, to: "", signal: "inventoryAction" },
    { when: c => c.ok && c.action === "bladeMaster", to: "", signal: "selectMaster" },
    { when: c => c.ok && c.action === "outfitSalvage", to: "outfit:slots" },
    { when: (c, modal) => c.ok && c.action === "outfitEquip" && modal === "outfit:forgeEquip:" + c.forgeOutfitSlot, to: "" },
    { when: c => c.ok && c.equivalent === "bladeSalvage", to: c => c.armorAction ? "bladeArmorCollection" : "bladeCollection" },
    { when: c => c.ok && c.action === "soulRebirth", to: c => {
      const targets = c.transferTargets(c.arg);
      return targets.length === 1 ? "soul:transfer:" + targets[0].id : "soul:targets:transfer";
    } },
    { when: c => c.ok && ["soulLuck", "soulPolish"].includes(c.action), to: c => "soul:craft:" + c.arg.id },
    { when: c => c.ok && ["soulChoose", "soulTransfer", "soulAscend"].includes(c.action),
      to: c => (c.arg.id.startsWith("a") ? "bladeArmorItem-" : "bladeItem-") + c.arg.id },
    { when: c => c.ok && c.action === "temperStart", to: "temper" },
    { when: c => c.ok && c.equivalent === "bladeWorkStart", to: c => c.armorAction ? "bladeArmorWork" : "bladeWork" },
    { when: c => c.ok && c.equivalent === "bladeFinalStart", to: c => c.armorAction ? "bladeArmorFinal" : "bladeFinal" },
    { when: c => c.ok && c.equivalent === "bladeWorkFinish", to: "" },
    { when: c => c.ok && c.action === "craftStart", to: "craft" },
    { when: c => !c.repeatGuard && c.ok && ["openChest", "openTowerChests"].includes(c.action), to: "treasure" },
    { when: c => c.ok && c.action === "stopTower", to: "" },
    { when: c => c.ok && c.action === "openTowerBatch", to: "", signal: "towerChests" },
    { when: c => c.ok && closing.includes(c.action), to: "" },
    { when: c => c.ok && c.action === "finalStart", to: "final" },
    { when: c => c.ok && c.finalKey && !c.finalTrial, to: "" },
    { when: c => c.action === "temper" || (closingAlways.includes(c.action) && c.ok), to: "" },
    // Profile (docs/profile/plan.md §6, §7): a name, title or picture that was set comes back to the profile sheet.
    { when: c => c.ok && profile.includes(c.action), to: "profile" },
    { when: c => c.battle && !towerBattles.includes(c.action), to: "battle", signal: "battle" },
  ];

  // → { modal, inventoryAction, selectMaster, towerScreen, battle }. act() runs the signals' effects itself.
  function next(c, modal) {
    const out = { modal, inventoryAction: false, selectMaster: false, towerScreen: "", battle: false };
    for (const rule of rules) {
      const hit = rule.when(c, out.modal);
      // inventoryAction keeps the raw value of its test (act() passes it to closeModal).
      if (rule.signal === "inventoryAction") out.inventoryAction = hit;
      if (!hit) continue;
      out.modal = typeof rule.to === "function" ? rule.to(c) : rule.to;
      if (rule.signal === "selectMaster") out.selectMaster = true;
      if (rule.signal === "towerChests") out.towerScreen = "chests";
      if (rule.signal === "battle") out.battle = true;
    }
    return out;
  }

  return { forgeStrikes, towerBattles, next };
})();
if (typeof module !== "undefined") module.exports = ActModalRules;
