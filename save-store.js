"use strict";

// localStorage values are individually atomic. The current key is the commit point;
// nothing deletes the old current value before its replacement succeeds.
const SaveStore = (() => {
  const game = typeof module !== "undefined" ? require("./game.js") : Game;
  const awakening = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
  const dice = typeof module !== "undefined" ? require("./dice-combat.js") : DiceCombat;
  const apprentice = typeof module !== "undefined" ? require("./apprentice.js") : Apprentice;
  const story = typeof module !== "undefined" ? require("./charcoal-story.js") : CharcoalStory;
  const shop = typeof module !== "undefined" ? require("./relic-shop.js") : RelicShop;
  const delivery = typeof module !== "undefined" ? require("./loot-delivery.js") : LootDelivery;
  function saveKeys(current) {
    return { current, previous: current + ".previous", original: current + ".original" };
  }
  const standardKeys = saveKeys("emberforge.save.v1");
  const classicKeys = saveKeys("emberforge.classic.save.v1");
  const fault = (code) => Object.assign(new Error(code), { code });
  const dropTables = typeof module !== "undefined" ? require("./drop-tables.js") : DropTables;
  // GD1: drop data that failed its check (web/drop-data.js) stops every save read and write before it starts (ui.js shows
  // the protection screen with the check's message).
  const dataGuard = () => { if (dropTables.error) throw fault("data"); };
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const validWork = w => Array.isArray(w) && w.length === 3 && w.every(v => v === null || v === 0 || v === 1);
  const dieValue = (n, sides) => Number.isInteger(n) && n >= 1 && n <= sides;
  function validAttackCheck(check, face, base, bonus, equipmentCrit = false) {
    if (!object(check) || !dieValue(face, 20) || !dieValue(check.defense, 6) ||
        check.target !== base + check.defense || check.bonus !== bonus) return false;
    if (face === 1) return check.outcome === "miss";
    if (face === 20) return check.outcome === "critical";
    if (face + bonus < check.target) return check.outcome === "blocked";
    return check.outcome === "hit" || (equipmentCrit && check.outcome === "critical");
  }
  function validD20Roll(h) {
    const roll = h.lastDice;
    const bonus = roll.attackCheck?.bonus;
    const validBonus = roll.skill === "rupture" ? bonus === 2 :
      bonus === 0 || (roll.skill === "heavyStrike" && bonus === 2);
    const noReply = roll.enemyFace === null && roll.enemy === null && roll.replyCheck === null;
    const replyExpected = h.enemyKind !== "goblin" && (h.health?.enemyHp ?? h.enemyHp) > 0;
    const replyBase = dice.replyDefenseBase(h.bladeCombat.style, roll.enemySkill);
    return validBonus && roll.player === (roll.skill === "heavyStrike" ? "heavyStrike" : "strike") &&
      validAttackCheck(roll.attackCheck, roll.playerFace, 2, bonus, true) &&
      roll.critical === (roll.attackCheck.outcome === "critical") &&
      (replyExpected ? roll.enemy === "strike" && validAttackCheck(roll.replyCheck, roll.enemyFace, replyBase, 0) : noReply);
  }
  // `timed`: a hunt on the rule clock binds its kind values, checked by range so that a later build may
  // adjust the numbers while a hunt started on the old ones is still running (hand-over §4.3).
  // units: a version 10 map hero, whose damage range is in the new units (a real number; PB1 converts attack × 8/30).
  function validEquipmentStats(stats, timed = false, units = false) {
    const fields = ["minDamage","maxDamage","critChance","blockedDamagePercent","armorRating","outfitArmorRating"];
    const whole = key => units && (key === "minDamage" || key === "maxDamage") ? Number.isFinite(stats[key]) : Number.isSafeInteger(stats[key]);
    if (!timed && fields.every(key => stats[key] === undefined)) return true;
    const passed = timed ? stats.blockedDamagePercent >= 25 && stats.blockedDamagePercent <= 40 :
      [25,40].includes(stats.blockedDamagePercent);
    return fields.every(key => whole(key) && stats[key] >= 0) &&
      stats.minDamage > 0 && stats.minDamage <= stats.attack && stats.attack <= stats.maxDamage &&
      stats.critChance <= 100 && passed &&
      stats.outfitArmorRating <= stats.armorRating && (!timed || validKindTraits(stats));
  }
  function validAffixCombat(a) {
    const positive=n=>Number.isFinite(n) && n>=0;
    return object(a) && Array.isArray(a.unique) && a.unique.every(k=>game.affixes.kinds.includes(k)) &&
      new Set(a.unique).size===a.unique.length && Array.isArray(a.exposure) && a.exposure.length===3 &&
      a.exposure.every(positive) && a.critScale>=1.5 && a.critScale<=2.5 &&
      ["critBonus","critScale","baseMomentum","guardHeal","killHeal","bleedPower","baseRating","baseDefense",
        "baseSkillWard","baseLastWard","baseFortify"].every(k=>positive(a[k])) &&
      object(a.applied) && Object.values(a.applied).every(positive) &&
      (a.live === undefined || (object(a.live) && !Array.isArray(a.live) &&
        Object.entries(a.live).every(([key,value]) => game.affixes.defs[key]?.live && positive(value)) &&
        ["SN04","SN05","SN06","SN11","SN107","PN105","SN105"].every(k=>positive(a.applied[k]))));
  }
  function validKindTraits(stats) {
    const haste = stats.mods?.haste;
    return Number.isFinite(stats.hitScale) && stats.hitScale >= .5 && stats.hitScale <= 1.5 &&
      Number.isFinite(stats.woundGain) && stats.woundGain >= .5 && stats.woundGain <= 1 &&
      Number.isInteger(stats.ruptureAt) && stats.ruptureAt >= 2 && stats.ruptureAt <= 5 &&
      Number.isInteger(stats.deepWounds) && stats.deepWounds >= 0 && stats.deepWounds <= 50 &&
      typeof stats.passesBlocks === "boolean" &&
      (haste === undefined || (Number.isFinite(haste) && haste >= 0 && haste <= 25));
  }
  // One side's latest attack of a fight on the rule clock (the d20 fights keep theirs in lastDice).
  function validStrike(strike, side, h, latest) {
    if (strike === null || strike === undefined) return true;
    const whole = n => Number.isSafeInteger(n) && n >= 0;
    if (!object(strike) || !whole(strike.at) || strike.at > latest || !object(strike.check) ||
        ![strike.damage, strike.bleed, strike.taken].every(whole) ||
        ![strike.partial, strike.critical, strike.guarded].every(flag => typeof flag === "boolean") ||
        strike.critical !== (strike.check.outcome === "critical")) return false;
    if (side === "player") {
      const bonus = strike.check.bonus;
      return ["strike", "heavyStrike", "counter", "rupture"].includes(strike.move) && strike.taken === 0 && !strike.guarded &&
        (strike.move === "rupture" ? bonus === 2 : bonus === 0 || (strike.move === "heavyStrike" && bonus === 2)) &&
        validAttackCheck(strike.check, strike.check.roll, 2, bonus, true);
    }
    const skill = strike.move === "attack" ? null : strike.move;
    return (skill === null || skill === game.huntEnemy(h).skill) && strike.damage === 0 && strike.bleed === 0 && !strike.partial &&
      strike.guarded === (strike.check.outcome === "blocked") &&
      validAttackCheck(strike.check, strike.check.roll, dice.replyDefenseBase(h.bladeCombat.style, skill), 0);
  }
  function validStrikes(h, latest) {
    const strikes = h.lastStrikes;
    return object(strikes) && Object.keys(strikes).every(key => key === "player" || key === "enemy") &&
      validStrike(strikes.player, "player", h, latest) && validStrike(strikes.enemy, "enemy", h, latest);
  }
  // UC1-1: a boss retry on the common rules (diceVersion 4). The hero and the enemy are worked out again from the
  // hunt's mode set and compared; the fractions of the new units are checked by range.
  function validUnitHunt(h) {
    const tab = game.modeEquations.hunt(h.modeBalance), kind = h.blade?.weaponKind;
    if (!tab || h.challenge === undefined || h.enemyInterval !== tab.enemyIntervalMs ||
        !Number.isFinite(h.healCarry) || h.healCarry < 0 || h.healCarry >= 1 ||
        !Number.isInteger(h.counterCharges) || h.counterCharges < 0 || h.counterCharges > tab.units.counterGain.cap ||
        (h.lowHpIntervalMs !== undefined && (!Number.isInteger(h.lowHpIntervalMs) || h.lowHpIntervalMs < 1 || h.lowHpIntervalMs > h.interval)) ||
        !Number.isFinite(h.attack) || !Number.isFinite(h.enemyAttack) || h.enemyAttack <= 0) return false;
    if (JSON.stringify(h.bladeCombat.units) !== JSON.stringify(game.heroUnits.mark(kind, tab.units))) return false;
    const own = game.modeEquations.huntEnemy(h.modeBalance, h.enemyKind, h.enemyGrade);
    return !!own && h.enemyMax === own.hp && h.enemyAttack === own.attack &&
      (h.enemySkillState === undefined || h.enemySkillState.power === (own.power ?? game.trail.enemy(1, h.enemyKind)?.power));
  }
  // A running hunt on the rule clock (diceVersion 3, hand-over §4.2; version 4 above).
  function validTimedHunt(h) {
    const whole = n => Number.isSafeInteger(n) && n >= 0, goblin = h.enemyKind === "goblin", unit = h.diceVersion === 4;
    if (h.waveTurn !== undefined || h.skillCooldowns !== undefined || h.lastDice !== undefined) return false;
    if (unit ? !validUnitHunt(h) : h.modeBalance !== undefined || h.healCarry !== undefined || h.counterCharges !== undefined || h.lowHpIntervalMs !== undefined) return false;
    if (!whole(h.clock) || h.clock > 80000 || !whole(h.events) || !Number.isSafeInteger(h.turn) || h.turn < 1 ||
        !whole(h.elapsed) || !whole(h.attacks) ||
        !Number.isInteger(h.interval) || h.interval < (unit ? 1 : 1000) || h.interval > 2600 || (!unit && h.enemyInterval !== 2000) ||
        !Number.isSafeInteger(h.playerAt) || h.playerAt < h.clock ||
        (goblin ? h.enemyAt !== null : !Number.isSafeInteger(h.enemyAt) || h.enemyAt < h.clock)) return false;
    const ready = h.skillReady, floor = -(h.wave + 1) * 82600, ceiling = h.clock + 9000 + h.interval;
    if (!object(ready) || Object.keys(ready).length !== 2 ||
        ![ready.heavyStrike, ready.counter].every(at => Number.isSafeInteger(at) && at >= floor && at <= ceiling)) return false;
    if (!(h.lastMove === null || ["strike", "heavyStrike", "counter", "rupture"].includes(h.lastMove)) ||
        !(h.lastAttackAt === null || (whole(h.lastAttackAt) && h.lastAttackAt <= h.clock)) ||
        !validStrikes(h, h.clock)) return false;
    // A saved hunt has not been lost; an ended encounter waits for the next one.
    if (h.ended !== undefined && !(h.ended === "enemy" ? h.enemyHp === 0 : h.ended === "escape" && goblin)) return false;
    return h.enemyHp !== 0 || h.ended === "enemy";
  }
  // Without the format-12 mark a save holds nothing an earlier build cannot read (hand-over §4.1).
  function needsAttackSpeedMark(data) {
    const fight = h => !!h && (h.diceVersion >= 3 || h.powerVersion === 2 || h.duration !== undefined || h.attacks !== undefined ||
      h.lastStrikes !== undefined || (object(h.bladeCombat) && (h.bladeCombat.mods?.haste !== undefined ||
        ![undefined, 25, 40].includes(h.bladeCombat.blockedDamagePercent))));
    return fight(data?.hunt) || fight(data?.lastHunt) ||
      (Array.isArray(data?.bladeForge?.items) && data.bladeForge.items.some(i => Array.isArray(i?.mods) && i.mods.some(m => m?.key === "haste")));
  }
  // Format 9 marks exploration state; earlier builds compute at most 8 and reject it as future.
  function saveFormat(state) {
    // 75: the diamond wallet includes a first-journey reward receipt.
    if (state?.diamond?.version >= 3) return 75;
    // 74: the diamond wallet includes board-guide payment receipts.
    if (state?.diamond?.version >= 2) return 74;
    // 73: an early field pack whose first attacks use the new opening schedule.
    if (state?.mapHunt?.run?.openingRevision !== undefined) return 73;
    // 72: awakening reaches every weapon kind and base 0 (docs/awaken-early/plan.md §3.6) — a hunt sealed under the new line
    // rule, a mark on gear that could not hold one, or an offer paid for such gear. Anything else keeps its old number.
    const gear = [state?.bladeForge?.items, state?.bladeForge?.armors].flatMap(items => Array.isArray(items) ? items : []);
    const offer = state?.affixWallet?.pending;
    if (state?.mapHunt?.run?.awakeningWide !== undefined || gear.some(item => awakening.widened(item) && awakening.marked(item)) ||
        offer?.awakeningRules !== undefined && gear.some(item => item?.id === offer.id && awakening.widened(item))) return 72;
    // 71: retired records, preserved for old battles and the original saved gear.
    if (state?.recordGearRetirement !== undefined) return 71;
    // 68: awakening stones, gear locks and craft marks (docs/salvage-awakening/plan.md §6).
    // 69: pieces taken apart as they arrive, and the spare slots a map sealed (§6).
    // 70: a boss's first win that pays stones, sealed on its fight or kept in its result (§8).
    if (state?.mapHunt?.run?.firstStones !== undefined || state?.mapHunt?.last?.spoils?.stones !== undefined) return 70;
    if (state?.salvage !== undefined) return state.salvage?.version === 2 ? 69 : 68;
    // 67: the board's guides run by the engine (docs/tutorial-growth/guide-board-apply/plan.md §5.2). Earlier builds
    // read the save as a future one and leave it alone.
    if (state?.guideRun !== undefined) return 67;
    // 66: diamonds and the main guide's reward ledger (docs/diamond-draw/plan.md §8).
    if (state?.diamond !== undefined || state?.guideRewards !== undefined) return 66;
    if (state?.skillDraw !== undefined) return 65;
    const elementalItems = state?.bladeForge?.outfit?.items;
    if (Array.isArray(elementalItems) && elementalItems.length > game.outfit.legacyCapacity) return 64;
    const hasAwakening = items => Array.isArray(items) && items.some(item => item?.awakening !== undefined || item?.awakeningFloor !== undefined);
    if (state?.mapHunt?.run?.awakeningDrops !== undefined || state?.affixWallet?.pending?.awakeningRules !== undefined ||
        state?.mainEntry?.awakeningGuide !== undefined || state?.mainEntry?.extraAwakeningCraft !== undefined ||
        hasAwakening(state?.bladeForge?.items) ||
        hasAwakening(state?.bladeForge?.armors)) return 63;
    if (state?.equipmentDraw !== undefined || state?.mapHunt?.run?.drawSupply !== undefined) return 62;
    if (state?.essences !== undefined || state?.mapHunt?.run?.essenceSupply !== undefined) return 61;
    if (state?.skillLoadout !== undefined || state?.mapHunt?.run?.skillSupply !== undefined ||
        state?.mapHunt?.run?.loadoutSkill !== undefined) return 60;

    if (state?.baseCopies !== undefined) return 59;
    if (state?.mainEntry?.nextGear !== undefined) return 58;
    if (state?.mainEntry?.craft !== undefined) return 57;
    // The growth record owns paid training and the operation sequence for an unchanged enhancement quote.
    if (state?.fieldGrowth !== undefined) return 56;
    if (state?.mainEntry !== undefined) return 55;
    // The old build cannot resume a paid offer opened under the new rare promotion rules.
    if (state?.affixWallet?.pending?.lineRules === 1) return 54;
    if (state?.firstJourney?.growth!==undefined) return 53;
    // 52: MUD-R1's sealed field roster or the defeat screen's new enemy. Old builds see a future save.
    if (state?.mapHunt?.version === game.mapRules.rosterVersion) return 52;
    // 51: the first craft's cards (docs/first-craft-cards/plan.md §7) — an FJ02 or FJ03 line on a sword. Earlier builds read
    // those keys as unknown lines; the mark makes them refuse the save as future. Once the map opens the line becomes an
    // ordinary one and the save is 50 again (the format follows the content).
    if (state?.bladeForge?.items?.some(item => item?.mods?.some(m => m?.key === "FJ02" || m?.key === "FJ03"))) return 51;
    // 50: the first-ember journey (docs/first-journey-craft/plan.md §9.1) — the first journey's ember mark, its fitted boss and
    // the FJ01 line. Earlier builds read the ember mark as an unknown field and the boss map without its 64 cap; the mark
    // makes them refuse the save as future. (Integration rule: the largest format on main plus one.)
    if (state?.firstJourney?.ember !== undefined) return 50;
    // 49: GS1 (docs/graduate-stage1/plan.md §6.8) — a map in progress on balance revision 5 or later. Nothing of it stays in
    // the save once the map ends, so the mark goes with the map.
    // 50: BC1 (docs/tutorial-guide/plan-boss.md §10) — map version 13 (a pack or a stage boss), the stage the hunt stands on
    // (mapHunt.stage) and a stage boss's result. Earlier builds read these as a future save, not as a damaged one.
    if (state?.mapHunt?.version >= game.mapRules.stageVersion || state?.mapHunt?.stage !== undefined || state?.mapHunt?.last?.stage !== undefined || state?.mapHunt?.gauge !== undefined) return 50;
    if (state?.mapHunt?.run?.balance >= game.mapRules.gradRevision) return 49;
    // 48: cards 7~8 (docs/first-journey-next/plan.md §8.1) — the open forest mark, the two trainings, card 8's gear and notices.
    const j = state?.firstJourney;
    if (j && (j.forest !== undefined || j.life !== undefined || j.guard !== undefined || j.claimed >= 7 ||
        j.notices?.some(key => ["stoneHammer","worldOpen"].includes(key)) ||
        [...(state.bladeForge?.items ?? []), ...(state.bladeForge?.armors ?? [])].some(i => game.firstJourney.spares.includes(i?.firstForestItem)))) return 48;
    if (state?.firstJourney?.version === 2) return state.firstJourney.notices === undefined ? 46 : 47;
    if (state?.firstJourney !== undefined) return 45;
    if (state?.firstForest !== undefined) {
      const f=state.firstForest;
      if(Array.isArray(f?.mobs)&&f.mobs.some(m=>m?.approachLeft!==undefined))return 44;
      return f?.notices === undefined ? 42 : 43;
    }
    // LP1 (docs/level-points-design.md §5.2): map version 12 keeps level-up points (run.levelAck, a level start with points
    // left). v3.21 refuses a version 12 map as future by its map version; the mark says the same for the whole save.
    if (state?.mapHunt?.version >= game.mapRules.pointsVersion) return 41;
    // OB1-B (docs/onboarding-story/plan.md §7.4a): the first-fall record, a rally result and ledger version 3. Earlier builds
    // read a rally win (no kills, one boss, no best) as corrupt; the mark makes them refuse the save as future.
    // v3.4: the fitted ember (affixWallet.fit) and a sealed third-boss set (run.bossSet) carry the same mark.
    if (state?.mapHunt?.firstFall !== undefined || state?.mapHunt?.last?.rally !== undefined ||
        state?.lootDelivery?.version === 3 || state?.affixWallet?.fit !== undefined || state?.mapHunt?.run?.bossSet !== undefined ||
        state?.apprentice?.c1Done !== undefined) return 40;
    // HL2: a map saved right after a level-up carries the fill (run.levelFill). v3.20 skips the field and
    // reads the map, then this mark makes it refuse the save as future.
    if (state?.mapHunt?.run?.levelFill !== undefined) return 39;
    // HL1: the hero's level (and map version 11 with it). Earlier builds would drop the level and read a version 11 map
    // as corrupt; the mark makes them refuse the save as future.
    // v5 §5.8: a retry on hunt set 3 (a boss skill power that is not 2, 3 or 4) and a climb with a sealed tower ladder are
    // HL1 too — a save that never entered a map has no level record, so these mark it on their own.
    if (state?.heroLevel !== undefined || state?.mapHunt?.version >= game.mapRules.levelVersion ||
        [state?.hunt, state?.lastHunt].some(h => h?.modeBalance > 2) ||
        [state?.towerRun, state?.lastTowerRun].some(r => r?.ladder !== undefined)) return 38;
    // ATC1: affix tiers open on a ramp (affix-craft tierWeights). Earlier builds cap tiers at ceil(rank/6), so they would read a
    // ramp tier as a corrupt line; the format mark makes them refuse the save as future instead.
    if (state?.affixTierCurve === 1) return 37;
    // UC1-1: a hunt on the common rules (diceVersion 4). Earlier builds read its monster hunt as corrupt and would offer to
    // recover over it; the format mark makes them refuse it as future before they look at the hunt.
    if (state?.hunt?.diceVersion === 4 || state?.lastHunt?.diceVersion === 4) return 36;
    if (state?.mapHunt?.version === game.mapRules.unitVersion) return 35;
    if (state?.mapHunt?.version === game.mapRules.threatVersion) return 34;
    if (state?.mapHunt?.version === game.mapRules.earlyDamageVersion) return 33;
    if (state?.lootDelivery?.version === 2) return 32;
    if (state?.mapHunt?.run?.heldFormation) return 31;
    if (state?.mapHunt?.version === game.mapRules.fixedFormationVersion) return 30;
    if (state?.mapHunt?.version === game.mapRules.discoveryRewardVersion) return 29;
    if (state?.itemLevelVersion === 1) return 28;
    if (state?.mapHunt?.version === game.mapRules.discoveryVersion || state?.mapHunt?.last?.supplyGold !== undefined) return 27;
    if (state?.mapHunt?.version === 4) return 26;
    if (state?.lootDelivery !== undefined) return 25;
    if (state?.mapHunt?.version === 3) return 24;
    if (state?.mapHunt?.version === 2) return 23;
    if (state?.instantHuntLoot !== undefined) return 22;
    if (state?.mapHunt !== undefined) return 21;
    if (state?.affixWallet?.version === 2) return 20;
    if ([state?.chests, state?.towerRun?.fastLoot].some(boxes =>
      Array.isArray(boxes) && boxes.some(chest => chest?.towerLootVersion === 3))) return 19;
    if (state?.balanceVersion === 1) return 18;
    if (state?.towerSerial !== undefined || state?.towerFragments !== undefined ||
        state?.towerRun?.liveRule || state?.lastTowerRun?.liveRule ||
        (Array.isArray(state?.chests) && state.chests.some(c => c?.towerLootVersion >= 2))) return 17;
    if (state?.towerRun?.mode !== undefined || state?.lastTowerRun?.mode !== undefined ||
        state?.lastChest?.openedCount !== undefined || (Array.isArray(state?.chests) && state.chests.some(c => c?.towerLootVersion !== undefined))) return 16;
    if (state?.monsterHunt !== undefined) return 15;
    if (state?._save?.format === 14 || state?.hunt?.bladeCombat?.affix?.live) return 14;
    if (state?.affixWallet) {
      const hasLive = item => Array.isArray(item?.mods) && item.mods.some(m=>game.affixes.defs[m?.key]?.live);
      const inventories = [state.bag,state.field,state.bladeForge?.items,state.bladeForge?.armors,state.bladeForge?.outfit?.items];
      if (hasLive(state.weapon) || inventories.some(items=>Array.isArray(items) && items.some(hasLive))) return 14;
    }
    // Format 12 marks a save that has met the rule-clock forest combat or an attack-speed affix.
    if (state?.affixWallet!==undefined) return 13;
    if (state?.attackSpeed !== undefined) return 12;
    // Format 11 marks a save whose player has seen the destroy notice; earlier builds reject it as future.
    if (state?.forgeRisk !== undefined) return 11;
    if (state?.artisanCache !== undefined) return 10;
    if (state?.hunting?.exploration !== undefined || state?.huntRecord !== undefined || state?.hunt?.exploration !== undefined ||
        state?.lastHunt?.exploration !== undefined || state?.lastChest?.exploration !== undefined) return 9;
    const forge = state?.bladeForge;
    if (forge?.equipmentVersion === 1) return 8;
    if (forge?.firstBossRetry !== undefined) return 7;
    if (forge?.outfit!==undefined) return 6;
    if (forge?.soul?.version===2) return 5;
    if (forge?.armors!==undefined) return 4;
    if (forge?.soul?.version===1) return 3;
    return forge?.version===1 ? 2 : 1;
  }
  const stage = value => Number.isSafeInteger(value) && value >= 1;
  const modernHunt = value => value?.encounterVersion === 1;
  function validEncounterSnapshot(value) {
    const rank = value?.rank ?? value?.sourceStage;
    const snapshot = { ...value, rank, wave: value?.wave ?? value?.encounters?.length - 1 };
    if (!modernHunt(value) || !stage(rank) ||
        !game.monsters?.validEncounters(snapshot, game.trail.region(rank).pack) || !Array.isArray(value.escapedWaves) ||
        value.escapedWaves.length > 1 || new Set(value.escapedWaves).size !== value.escapedWaves.length) return false;
    return value.escapedWaves.every(wave => Number.isInteger(wave) && wave >= 0 && wave < value.encounters.length &&
      value.encounters[wave].kind === "goblin");
  }
  function validDropOrigin(drop, receipt) {
    if (!modernHunt(receipt)) return true;
    if (drop.sourceStage !== receipt.sourceStage || (drop.entryId !== undefined && drop.entryId !== receipt.entryId)) return false;
    if (drop.source === "gift") return receipt.sourceStage === 1 && drop.sourceWave === undefined;
    return Number.isInteger(drop.sourceWave) && drop.sourceWave >= 0 && drop.sourceWave < receipt.encounters.length &&
      !receipt.escapedWaves.includes(drop.sourceWave);
  }
  function validModernReceipt(receipt) {
    return validEncounterSnapshot(receipt) && stage(receipt.sourceStage) && typeof receipt.entryId === "string" && !!receipt.entryId &&
      (receipt.itemLevelRules === undefined || receipt.itemLevelRules === 1) &&
      (receipt.rank === undefined || receipt.rank === receipt.sourceStage);
  }
  function validGearDropLevel(drop, receipt) {
    if (modernHunt(receipt))
      return drop.itemLevel === (receipt.itemLevelRules === 1 ? receipt.sourceStage : undefined);
    return drop.itemLevel === undefined || game.blades.validItemLevel(drop.itemLevel);
  }
  function validOutfitDrops(receipt, outfit) {
    if (receipt.outfitDrops === undefined) return true;
    return modernHunt(receipt) && !!outfit && receipt.outfitDrop === undefined &&
      Array.isArray(receipt.outfitDrops) && receipt.outfitDrops.length <= 3 &&
      new Set(receipt.outfitDrops.map(drop => drop?.id)).size === receipt.outfitDrops.length &&
      receipt.outfitDrops.every(drop => game.outfit.validItem(drop, outfit.serial) && drop.level === 0 &&
        validGearDropLevel(drop, receipt) && validDropOrigin(drop, receipt));
  }
  function validGearDrops(result) {
    const drops = result.gearDrops;
    const modern = modernHunt(result);
    return (!modern || validModernReceipt(result)) && validEmberDrops(result.emberDrops, result) && Array.isArray(drops) &&
      drops.length <= (modern ? 6 : 2) && typeof result.materialPrize === "string" &&
      drops.every(d => d && ["weapon","armor"].includes(d.type) && typeof d.id === "string" &&
        (d.weaponKind === undefined || (d.type === "weapon" && game.blades.weaponKinds.includes(d.weaponKind))) &&
        (d.type === "armor" ? /^a[1-9]\d*$/ : /^b[1-9]\d*$/).test(d.id) && Number.isInteger(d.base) &&
        d.base > 0 && d.base < game.blades.bases.length && [0,1,2,3].includes(d.grade) && Number.isInteger(d.lines) &&
        validGearDropLevel(d, result) &&
        (d.affixVersion===1 ? d.lines>=0 && d.lines<=6 : d.lines >= game.blades.baseGradeRules[d.grade].min && d.lines <= game.blades.baseGradeRules[d.grade].max) &&
        (d.unique === undefined || (modern && d.unique === d.type && d.lines === 0 && d.affixVersion === 1)) && validDropOrigin(d, result)) &&
      new Set(drops.map(d => modern ? d.id : d.type)).size === drops.length;
  }
  function validEmberDrops(drops, receipt) {
    if (drops === undefined) return true; // Older receipts only have the material text.
    const modern = modernHunt(receipt);
    if (!Array.isArray(drops) || !drops.length || drops.length > (modern ? 7 : 5)) return false;
    const claimed = new Set();
    const randomDrops = new Set();
    for (const drop of drops) {
      if (!object(drop) || !Number.isInteger(drop.n) || drop.n < 1 || drop.n > 10 || drop.count !== 1) return false;
      const wave = modern ? drop.sourceWave : 0;
      if (drop.source === "hunt" && !randomDrops.has(wave) && (!modern || validDropOrigin(drop, receipt))) randomDrops.add(wave);
      else if (drop.source === "milestone" && [1, 2, 3, 5].includes(drop.n) && !claimed.has(drop.n) &&
          (!modern || drop.sourceWave === undefined)) claimed.add(drop.n);
      else return false;
    }
    return true;
  }
  function validHuntLoot(chest, outfit) {
    const loot = chest.huntLoot;
    return chest.source === "forest" && object(loot) && validGearDrops(loot) && typeof loot.bladePrize === "string" &&
      (loot.firstGearChoice === undefined || (chest.rank === 1 && loot.firstGearChoice === true)) &&
      (loot.territoryRank === undefined || (chest.rank === 60 && [45,50,55,60].includes(loot.territoryRank))) &&
      (!modernHunt(loot) || (loot.entryId === chest.entryId && loot.sourceStage === chest.rank)) &&
      validOutfitDrops(loot, outfit) &&
      (loot.outfitDrop === undefined || (outfit && game.outfit.validItem(loot.outfitDrop,outfit.serial) && loot.outfitDrop.level === 0)) &&
      (loot.outfitSalvaged === undefined || (loot.outfitSalvaged === true && !loot.outfitDrop));
  }
  const count = n => Number.isSafeInteger(n) && n >= 0;
  function validFoundChest(c, rank, entryId, monsters = c?.exploration?.monsters === 1) {
    return object(c) && typeof c.id === "string" && !!c.id && c.source === "forest" && c.rank === rank &&
      [0,1,2].includes(c.tier) && count(c.base) && c.counter === 0 && count(c.extra) && count(c.gold) && count(c.shards) &&
      Array.isArray(c.charms) && c.charms.length === 3 && c.charms.every(count) && c.scrolls === 0 &&
      c.materialRule === 1 && c.entryId === entryId && (monsters ? stage(rank) : rank <= 60) && c.fiber === game.forestYield(rank);
  }
  // The drawn event must be one this table can produce at this roll, with the region's own name.
  function validEvent(e, rank, kinds) {
    const rules = game.exploration;
    if (!object(e) || e.version !== 1 || !kinds.includes(e.kind) || typeof e.table !== "string" ||
        !Object.hasOwn(rules.tables, e.table) || !stage(rank) ||
        (e.monsters === undefined ? rank > 60 : e.monsters !== 1)) return false;
    const range = rules.ranges(e.table)[e.kind];
    return !!range && Number.isInteger(e.roll) && e.roll >= range.lo && e.roll <= range.hi &&
      e.region === rules.region(rank) && e.name === rules.findName(e.kind, rank);
  }
  const pendingForbidden = ["turn", "trailVersion", "diceVersion", "skillVersion", "bladeCombat", "materialRule",
    "fieldKit", "lastDice", "wave", "waveTurn", "bonusEncounter", "territoryRank", "bladeId", "armorId"];
  const resultForbidden = ["chestId", "lastDice", "diceVersion", "trailVersion", "bladeCombat", "fieldKit",
    "firstGearChoice", "territoryRank", "strongestHit"];
  function validateExploration(data, outfit, validEntry, entries, ids) {
    const corrupt = () => { throw fault("corrupt"); };
    const rules = game.exploration;
    const wallet = data.hunting, forge = data.bladeForge, ledger = wallet?.exploration;
    const h = data.hunt, last = data.lastHunt, chest = data.lastChest;
    if (ledger !== undefined && !rules.validLedger(ledger)) corrupt();
    if (data.huntRecord !== undefined && (!object(forge) || !rules.validRecord(data.huntRecord, forge.cleared))) corrupt();
    // Every exploration result came from an opt-in start, which always creates the ledger.
    if ((h?.exploration !== undefined || last?.exploration !== undefined || chest?.exploration !== undefined) &&
        (ledger === undefined || ledger.consumed < 1 || !object(forge))) corrupt();
    for (const c of data.chests || []) if (c.exploration !== undefined) corrupt(); // Finds are credited at once.

    if (h?.exploration !== undefined) {
      const e = h.exploration, start = wallet.lastStart;
      if (!object(e) || !object(start) || !validEntry(h.id) || h.id !== start.id || h.rank !== start.rank ||
          h.request !== wallet.serial || h.ticketSource !== start.source || !rules.sources.includes(h.ticketSource) ||
          !Number.isSafeInteger(h.number) || h.number < 1 || !Number.isSafeInteger(h.maxHp) || h.maxHp < 1 ||
          h.hp !== h.maxHp || !object(h.blade) ||
          Object.keys(h).some(k => k.startsWith("enemy") || pendingForbidden.includes(k)) ||
          !validEvent(e, h.rank, ["cart"]) || !rules.cartTables.includes(e.table) ||
          !rules.eligible({ explore: rules.version, combat: rules.combat, source: h.ticketSource, rank: h.rank, cleared: forge.cleared, monsters: e.monsters }) ||
          (e.table.startsWith("first") ? h.rank !== forge.cleared + 1 : h.rank > forge.cleared) ||
          !rules.validPlan(e.plan) || !validFoundChest(e.offer, h.rank, h.id, e.monsters === 1) ||
          e.offer.gold !== e.offer.base + e.offer.extra || e.saleGold !== e.offer.base ||
          ids.has(e.offer.id) || entries.has(h.id)) corrupt();
    }

    if (chest?.exploration !== undefined) {
      const x = chest.exploration;
      if (!object(x) || x.version !== 1 || !["treasure", "cart"].includes(x.kind) ||
          !validFoundChest(chest, chest.rank, chest.entryId) || chest.huntLoot === undefined ||
          !Array.isArray(chest.huntLoot.gearDrops)) corrupt();
      const gold = x.kind === "cart" && x.choice === "gold";
      if (x.kind === "treasure" ? x.choice !== undefined || x.saleGold !== undefined :
          !rules.choices.includes(x.choice) || (gold ? x.saleGold !== chest.base : x.saleGold !== undefined)) corrupt();
      if (chest.gold !== chest.base + chest.extra + (gold ? x.saleGold : 0)) corrupt();
      if (gold && (chest.huntLoot.gearDrops.length || chest.huntLoot.outfitDrop || chest.huntLoot.outfitSalvaged)) corrupt();
    }

    if (last?.exploration !== undefined) {
      const e = last.exploration, health = last.health;
      if (!validEntry(last.id) || !rules.sources.includes(last.ticketSource) || resultForbidden.some(k => last[k] !== undefined) ||
          !validEvent(e, last.rank, ["treasure", "food", "cart"]) || (e.monsters !== 1 && last.rank % 5 === 0) || last.rank > forge.cleared ||
          (e.table.startsWith("first") && !(Array.isArray(data.huntRecord?.explored) && data.huntRecord.explored.includes(last.rank))) ||
          last.turns !== 0 || last.damageTaken !== 0 || last.ripostes !== 0 || last.bonus !== 0 || !count(last.reward) ||
          !object(health) || !Number.isSafeInteger(health.maxHp) || health.maxHp < 1 || health.hp !== health.maxHp ||
          health.enemyHp !== 0 || health.enemyMax !== 0) corrupt();
      if (e.kind === "food") {
        if (e.food !== 1 || e.choice !== undefined || e.saleGold !== undefined || last.reward !== 0 || ledger.found < 1 ||
            ["receiptId", "gearDrops", "materialPrize", "bladePrize", "outfitDrop", "outfitSalvaged"].some(k => last[k] !== undefined)) corrupt();
      } else {
        const gold = e.kind === "cart" && e.choice === "gold";
        if (e.food !== undefined || (e.kind === "treasure" ? e.choice !== undefined || e.saleGold !== undefined :
            !rules.choices.includes(e.choice) || (gold ? !count(e.saleGold) : e.saleGold !== undefined))) corrupt();
        if (typeof last.receiptId !== "string" || !last.receiptId || !Array.isArray(last.gearDrops) ||
            (gold && (last.gearDrops.length || last.outfitDrop !== undefined || last.outfitSalvaged !== undefined))) corrupt();
        // Opening an older battle chest later replaces lastChest. While the receipt is still
        // lastChest it must be exactly the chest credited by the same start; it is never stored.
        if (chest?.id === last.receiptId) {
          if (chest.entryId !== last.id || chest.rank !== last.rank || chest.exploration?.kind !== e.kind ||
              chest.exploration.choice !== e.choice || chest.exploration.saleGold !== e.saleGold || last.reward !== chest.gold ||
              JSON.stringify(last.gearDrops) !== JSON.stringify(chest.huntLoot.gearDrops)) corrupt();
        } else if ((data.chests || []).some(c => c.id === last.receiptId || c.entryId === last.id)) corrupt();
      }
    }
  }
  function validateMapHunt(data) {
    const m = data.mapHunt;
    const count = n => Number.isSafeInteger(n) && n >= 0;
    if (m?.version > game.mapRules.lastVersion || m?.run?.version > game.mapRules.lastVersion) throw fault("future");
    // A balance revision this build does not know comes from a newer build: ask for the update.
    // newest: a draft revision (OB1-B revision 4) is known to this build, though the game does not admit it.
    if (Number.isSafeInteger(m?.run?.balance) && m.run.balance > game.mapBalance.newest()) throw fault("future");
    if (m?.firstFall?.version > 1) throw fault("future");
    // BC1: the stage the hunt stands on, 1 … highest + 1. An older save has none and reads as highest + 1.
    if (m?.stage !== undefined && (!Number.isSafeInteger(m.stage) || m.stage < 1 || !count(m.highest) || m.stage > m.highest + 1)) throw fault("corrupt");
    if (!object(m) || !Number.isInteger(m.version) || m.version < 1 || !count(m.highest) || !count(m.tickets) ||
        (m.version >= 2 && !data.instantHuntLoot) ||
        (m.version >= 4 && !data.lootDelivery) ||
        (m.version >= game.mapRules.earlyDamageVersion && ![2,3].includes(data.lootDelivery?.version)) ||
        (!m.highest && m.tickets) || !object(m.best) || !data.hunting || !data.monsterHunt)
      throw fault("corrupt");
    // S4 + S5: the first stage 1 fall that returned its food. The food ledger keeps the charge (the refund is not a find),
    // so the ledger's bound is untouched; a refund needs a charged entry behind it.
    const fall = m.firstFall;
    if (fall !== undefined && (!object(fall) || Object.keys(fall).length !== 4 || fall.version !== 1 ||
        typeof fall.run !== "string" || !fall.run || fall.run.length > 200 || fall.refunded !== 1 ||
        !Number.isSafeInteger(fall.bossWins) || fall.bossWins < 0 || fall.bossWins > 2 ||
        !(data.hunting?.exploration?.consumed >= 1) || data.lootDelivery?.version !== 3)) throw fault("corrupt");
    const staged = m.run?.version >= game.mapRules.stageVersion;
    // BC1 v3.11 §5.8.4 (PD conditions 1, 2): the boss challenge gauge, whatever version the map in progress is. ① it stands on
    // the stage not passed yet; ② a count of zero or more — no upper bound here (code review 2 C1): the need moves with every
    // revision that changes the ratio, the first-win share or the stage's count, and reading cuts the count to the need of the
    // day, so a bound could only refuse a save that was written whole; ③ a first challenge in progress stands on exactly the need its own
    // map sealed — a boss of a stage not passed opens on a full gauge only.
    const gauge = m.gauge, first = staged && m.run.stage === "boss" && m.run.first === 1 && m.run.firstJourney === undefined;
    if (gauge !== undefined && (!object(gauge) || Object.keys(gauge).length !== 2 || gauge.tier !== m.highest + 1 ||
        !count(gauge.kills))) throw fault("corrupt");
    if (first && m.run.threat?.gaugeNeed !== undefined && gauge?.kills !== m.run.threat.gaugeNeed) throw fault("corrupt");
    for (const [tier, ms] of Object.entries(m.best)) {
      const n = Number(tier);
      if (!Number.isSafeInteger(n) || n < 1 || n > m.highest || String(n) !== tier || !count(ms) || !ms)
        throw fault("corrupt");
    }
    if (m.run !== null) {
      const r = m.run, entry = data.hunting.lastStart;
      const journey = r?.firstJourney !== undefined;
      if (r?.delivery?.version > 4 || r?.delivery?.policyVersion > 1) throw fault("future");
      // GD1 R2: a sealed drop revision this game does not know comes from a newer build; one that is not a whole number ≥ 1
      // is corrupt (the rest of the mark's rules are in HuntingMap.validRun).
      if (r?.drops !== undefined) {
        if (!Number.isSafeInteger(r.drops) || r.drops < 1) throw fault("corrupt");
        if (r.drops > dropTables.latest()) throw fault("future");
      }
      if (Number.isSafeInteger(r?.rosterRevision) && r.rosterRevision > 1) throw fault("future");
      if (!game.mapRules.validRun(r) || r.version !== m.version || !["combat","event","level"].includes(r.phase) || data.hunt ||
          (r.itemLevelRules !== undefined && (r.itemLevelRules !== 1 || data.itemLevelVersion !== 1)) ||
          entry?.id !== r.id || entry.rank !== r.tier || r.tier > m.highest + 1)
        throw fault("corrupt");
      // BC1: a version 13 map stands on the save's stage; a boss map is a first challenge exactly when the stage is not passed yet.
      // A first-journey map of version 13 (plan §10 v3.5) keeps the lesson's own entry and ledger, checked below.
      if (staged && (r.tier !== (m.stage ?? m.highest + 1) || (!journey && (data.itemLevelVersion !== 1 || r.itemLevelRules !== 1 ||
          (r.stage === "boss" && (r.first === 1) !== (r.tier > m.highest)) || entry.source !== "free")))) throw fault("corrupt");
      // S3: a rally map in progress needs the first fall at the third boss and no clear yet (validRun checks its shape).
      if (r.rally !== undefined && (m.firstFall?.bossWins !== 2 || m.highest >= 1)) throw fault("corrupt");
      // v3.4 §20.5: a revision 4 stage 1 map carries a third-boss set exactly when it was entered before the first clear
      // (the clear only comes when a map ends, so it cannot happen under a map in progress).
      if (!staged && r.version >= game.mapRules.levelVersion && r.balance >= game.mapRules.rallyRevision && r.tier === 1 &&
          (r.bossSet !== undefined) !== (m.highest < 1)) throw fault("corrupt");
      // GS1 (docs/graduate-stage1/plan.md §6.8): the graduate's set belongs to a save that opened the map after card 8, and on
      // revision 5 that save's guarantee map carries no other set.
      const graduate = game.firstJourney.graduated(data);
      if (r.bossSet === "grad" && !graduate) throw fault("corrupt");
      if (r.balance >= game.mapRules.gradRevision && r.tier === 1 && r.delivery?.version === 3 && r.delivery.guarantee === 1 &&
          (r.bossSet === "grad") !== graduate) throw fault("corrupt");
      if (!!r.bankPoints!==game.firstJourney.growing(data) ||
          (r.lesson!==undefined && (!journey || r.lesson!==game.firstJourney.lesson(data)))) throw fault("corrupt");
      if (journey && (!game.firstJourney.fieldOpen(data) || (r.firstJourney==="boss" && !game.firstJourney.active(data)) || entry.source!=="journey" ||
          r.delivery?.version!==1 || r.delivery.budget!==100 || r.delivery.paid!==r.kills*5 ||
          (r.firstJourney==="boss" && !game.firstJourney.bossRunAllowed(data.firstJourney)))) throw fault("corrupt");
      if (data.instantHuntLoot || r.pickups !== undefined) {
        if (!data.instantHuntLoot || !Array.isArray(r.pickups) || r.pickups.length !== r.loot.length ||
            !r.pickups.every((item,i) => object(item) && ["ore",r.loot[i].type,...(r.salvage === 1 ? ["stone"] : [])].includes(item.type) &&
              (item.type !== "stone" || item.from === r.loot[i].type && ["auto","full"].includes(item.why) && count(item.ore)) &&
              typeof item.name === "string" && item.name.length > 0 && item.name.length <= 180 &&
              item.rarity === (item.type === "ore" ? "normal" : r.loot[i].rarity) &&
              (item.rareByLines === undefined || (item.rareByLines === 1 && !["ore","stone"].includes(item.type) &&
                item.rarity === "magic" && item.name.startsWith("매직 · "))) &&
              item.itemLevel === (!["ore","stone"].includes(item.type) && r.itemLevelRules === 1 ? r.tier : undefined) &&
              Number.isSafeInteger(item.count) && item.count > 0 && (["ore","stone"].includes(item.type) || item.count === 1)))
          throw fault("corrupt");
      }
      if(!journey && (data.lootDelivery || r.delivery !== undefined) && (!data.lootDelivery || !delivery.valid(r) ||
          (r.version >= game.mapRules.earlyDamageVersion && ![2,3,4].includes(r.delivery?.version)) ||
          // Ledger version 4 (map version 13) keeps the save-wide mark at 3.
          (r.delivery?.version >= 2 && data.lootDelivery.version < Math.min(3,r.delivery.version)) ||
          // S2: ledger version 3 belongs to revision 4 maps and only to them (version 13 maps carry ledger 4).
          (!staged && r.version >= game.mapRules.levelVersion && (r.delivery?.version === 3) !== (r.balance >= game.mapRules.rallyRevision))))throw fault("corrupt");
      if (!count((r.delivery?.paid ?? 0)+(r.supplyGold ?? 0)+(r.chestGold ?? 0))) throw fault("corrupt");
      if(r.foodPaid!==undefined && (typeof r.foodPaid!=="boolean" || r.supplies!==1))throw fault("corrupt");
      if(r.chestGold!==undefined && (!count(r.chestGold) || Boolean(r.chestGold)!==Boolean(r.chests)))throw fault("corrupt");
      // HL1 §5.5 S2: a version 11 map and the save's level are one record.
      if (r.version >= game.mapRules.levelVersion) {
        const lv = game.mapRules.levelOf(r), h = data.heroLevel;
        if (!h || h.level !== lv.level || h.xp !== lv.xp || h.pending !== lv.pending ||
            game.heroLevel.choices.some(k => h.counts[k] !== lv.counts[k])) throw fault("corrupt");
      }
      const build = r.hero?.bladeCombat;
      if (!build || !validEquipmentStats(build,true,r.version >= game.mapRules.unitVersion && !!build.units) || (build.affix && !validAffixCombat(build.affix)))
        throw fault("corrupt");
    }
    const l = m.last;
    if (l?.firstJourney !== undefined && (data.firstJourney?.version!==2 ||
        !["field","boss"].includes(l.firstJourney) || l.tier!==1 || l.gold!==l.kills*5 ||
        (l.firstJourney==="boss" ? (l.kills!==0 || l.bossWins!==Number(l.won) || l.won&&!data.firstJourney.wins) :
          (l.won || l.bossWins!==0 || l.kills>=20)))) throw fault("corrupt");
    // plan §10.1: a lost first-journey boss fight keeps the elder's health at the end (new saves); nothing else carries it.
    const elder = l?.boss, lostElder = l?.firstJourney==="boss" && !l.won && !l.retreated && data.firstJourney?.ember !== undefined;
    if (lostElder ? !(object(elder) && Object.keys(elder).length===2 && Number.isSafeInteger(elder.maxHp) &&
        Number.isSafeInteger(elder.hp) && elder.hp>=1 && elder.hp<=elder.maxHp) : elder!==undefined) throw fault("corrupt");
    // BC1: a stage boss's result (the only result version 13 leaves). No kills; one boss win when won; the share of the boss
    // left when not (1 to 100). A won stage is passed, so it lies at or under highest.
    // DF1 (plan-defeat.md §5.7): a regular pack lost (revision 8 on). Its kills, the last blow's enemy and its share left; nothing else.
    const fieldGrades = ["normal","magic","rare","unique"];
    if (l?.stage === "field" && (l.won !== false || l.retreated !== false || l.bossWins !== 0 || l.gold !== 0 || l.gear?.length !== 0 || !Number.isSafeInteger(l.kills) || l.kills < 0 ||
        l.kills > 19 || !Number.isSafeInteger(l.foeLeft) || l.foeLeft < 1 || l.foeLeft > 100 || !object(l.foe) ||
        Object.keys(l.foe).length !== 2 || typeof l.foe.kind !== "string" || !fieldGrades.includes(l.foe.grade) || l.previousBest !== null ||
        !Number.isSafeInteger(l.tier) || l.tier < 1 || l.tier > m.highest + 1 ||
        ["bossLeft","first","spoils","rally","firstJourney","supplyGold","chestGold"].some(k => l[k] !== undefined))) throw fault("corrupt");
    const mudDefeat = l?.foe?.kind==="mud-person";
    if (mudDefeat && (m.run!==null || l.stage!=="field" || l.foe.grade!=="normal" ||
        game.mapRules.stageRosterRevision(l.tier)!==1)) throw fault("corrupt");
    if (!m.run && (m.version===game.mapRules.rosterVersion)!==mudDefeat) throw fault("corrupt");
    if (l?.stage !== undefined && l.stage !== "field" && (l.stage !== "boss" || l.kills !== 0 || l.bossWins !== Number(l.won) || (l.won && (l.retreated || l.tier > m.highest)) ||
        !Number.isSafeInteger(l.bossLeft) || l.bossLeft < 0 || l.bossLeft > 100 || (l.bossLeft === 0) !== l.won ||
        (l.first !== undefined && l.first !== 1) || l.rally !== undefined || l.firstJourney !== undefined || l.previousBest !== null ||
        l.supplyGold !== undefined || l.chestGold !== undefined)) throw fault("corrupt");
    // BC1 v3.11 §5.8.6-5: what a stage boss's first win handed over, kept beside that result only. Shape and range: counts of
    // zero or more, the materials no more than a first win's share can be, a score for each piece named. Not checked against
    // the wallets. A result of an older map or of the first journey carries none.
    if (l?.spoils !== undefined) {
      const sp = l.spoils, mt = sp?.materials, most = l.stage === "boss" && count(l.tier) && l.tier >= 1 ? game.mapSpoilsMax(l.tier) : null;
      const counts = (v, n) => Array.isArray(v) && v.length === n && v.every(count), sum = v => v.reduce((a, b) => a + b, 0);
      const hasCopy = sp?.baseCopyVoucher !== undefined, hasStones = sp?.stones !== undefined;
      if (!most || !l.won || l.first !== 1 || !object(sp) || Object.keys(sp).length !== (hasCopy || hasStones ? 5 : 4) ||
          (hasStones && (!count(sp.stones) || sp.stones < 1 || data.salvage?.version !== 2)) ||
          (hasCopy && (sp.baseCopyVoucher !== 1 || !data.baseCopies?.earned?.includes(l.tier))) ||
          !object(mt) || Object.keys(mt).length !== 5 ||
          !["ore","fiber","shards","seals"].every(k => count(mt[k]) && mt[k] <= most[k]) || !counts(mt.charms, 3) || sum(mt.charms) > most.charms ||
          !counts(sp.embers, 10) || sum(sp.embers) > most.embers || !Array.isArray(sp.gear) || sp.gear.length !== l.gear?.length || !sp.gear.every(count) ||
          !count(sp.salvaged)) throw fault("corrupt");
    }
    if (l?.goldPolicy > 2) throw fault("future");
    if (l?.goldPolicy !== undefined && (l.goldPolicy !== 2 || ![2,3].includes(data.lootDelivery?.version))) throw fault("corrupt");
    // S1: a rally result is the stage 1 third boss alone: no kills, one boss win when won, no best of its own.
    // foodRefund marks the result of the first fall (§7.3).
    if (l?.rally !== undefined && (l.rally !== true || l.tier !== 1 || l.kills !== 0 || l.bossWins !== (l.won ? 1 : 0) ||
        l.supplyGold !== undefined || l.chestGold || l.foodRefund !== undefined || (l.won && (l.retreated || m.highest < 1)) ||
        data.lootDelivery?.version !== 3)) throw fault("corrupt");
    if (l?.foodRefund !== undefined && (l.foodRefund !== 1 || l.won || l.retreated || l.tier !== 1 || m.firstFall?.run !== l.id))
      throw fault("corrupt");
    if (l?.bagItems!==undefined && !game.validHuntBagItems(l.bagItems) ||
        l?.bagPartial!==undefined && (l.bagPartial!==true || !l.bagItems)) throw fault("corrupt");
    if (l?.bagItems?.some(item=>item.itemLevel!==undefined &&
        (item.itemLevel!==l.tier || data.itemLevelVersion!==1))) throw fault("corrupt");
    if (l !== null && (!object(l) || typeof l.id !== "string" || !count(l.tier) || !l.tier ||
        typeof l.won !== "boolean" || typeof l.retreated !== "boolean" || !count(l.elapsed) ||
        (l.pathDistance!==undefined && (!Number.isFinite(l.pathDistance) || l.pathDistance<0 || l.pathDistance>66.000001)) ||
        !count(l.gold) || (l.supplyGold!==undefined && (!count(l.supplyGold) || l.supplyGold<1 || l.bossWins<1)) ||
        (l.chestGold!==undefined && (!count(l.chestGold) || (l.chestGold>0 && l.bossWins<2))) ||
        !count(l.gold+(l.supplyGold ?? 0)+(l.chestGold ?? 0)) ||
        !count(l.kills) || l.kills > 60 || !count(l.bossWins) || l.bossWins > 3 ||
        !Array.isArray(l.gear) || !l.gear.every(name => typeof name === "string") ||
        (l.won && l.rally === undefined && l.firstJourney===undefined && l.stage === undefined &&
          (l.retreated || l.kills !== 60 || l.bossWins !== 3 || !m.best[l.tier])) ||
        !(l.previousBest === null || (count(l.previousBest) && l.previousBest > 0))))
      throw fault("corrupt");
  }
  function decode(raw) {
    let data;
    try { data = JSON.parse(raw); } catch { throw fault("corrupt"); }
    if (data?.firstForest !== undefined) {
      if (data.version > 3 || data.firstForest?.version > 1 || data._save?.format > 44) throw fault("future");
      const rules = typeof module !== "undefined" ? require("./first-forest.js") : FirstForest;
      const meta = data._save;
      if (!rules.valid(data) || meta?.format !== saveFormat(data) || !Number.isSafeInteger(meta.revision) || meta.revision < 1 ||
          typeof meta.generation !== "string" || !meta.generation || !Number.isSafeInteger(meta.savedAt) || meta.savedAt < 0) throw fault("corrupt");
      return data;
    }
    if (data?.firstJourney?.version > 2 || (data?.firstJourney !== undefined &&
        (data.version > 2 || data._save?.format > saveFormat(data)))) throw fault("future");
    // plan §9.2: a save of cards 1~5 from before the first-ember journey is moved once, as it is read. It must be whole in
    // its own format first; afterwards it carries the new format.
    if (game.firstJourney.needsMigration(data)) {
      if (data._save?.format !== saveFormat(data)) throw fault("corrupt");
      game.firstJourney.migrate(data, game.blades);
      data._save = {...data._save, format: saveFormat(data)};
    }
    if (data?.firstJourney !== undefined &&
        (!game.firstJourney.valid(data.firstJourney) || !game.firstJourney.validRack(data) ||
          data._save?.format !== saveFormat(data) || !data.bladeForge?.armors))
      throw fault("corrupt");
    // The kill count and its two keys are the bounds of formats 55~66 (the third and fifth kill of the first stage gave
    // the weapon and the chest). From format 67 the board's guides give them and the count stays where it was.
    const entry = data?.mainEntry, milestones = {weapon:3, armor:5};
    if (entry?.version > 1) throw fault("future");
    if (entry !== undefined && (!object(entry) || entry.version !== 1 || data.firstJourney !== undefined ||
        !Number.isInteger(entry.kills) || entry.kills < 0 || entry.kills > milestones.armor ||
        (entry.kills >= milestones.weapon && !Object.hasOwn(entry, "weapon")) || (entry.kills >= milestones.armor && !Object.hasOwn(entry, "armor")) ||
        (Object.hasOwn(entry, "weapon") && entry.weapon !== null && (typeof entry.weapon !== "string" || !/^b[1-9]\d*$/.test(entry.weapon))) ||
        (Object.hasOwn(entry, "armor") && entry.armor !== null && (typeof entry.armor !== "string" || !/^a[1-9]\d*$/.test(entry.armor)))))
      throw fault("corrupt");
    if (entry?.awakeningGuide !== undefined && !["done", "deferred"].includes(entry.awakeningGuide) ||
        entry?.extraAwakeningCraft !== undefined && entry.extraAwakeningCraft !== true) throw fault("corrupt");
    const nextGear = entry?.nextGear;
    if (nextGear !== undefined && (!object(nextGear) || !["weapon", "armor", ...game.outfit.slots.map(slot => slot.key)].includes(nextGear.slot) ||
        typeof nextGear.ready !== "boolean" || !["", "improved", "deferred"].includes(nextGear.end))) throw fault("corrupt");
    const mainCraft = entry?.craft;
    if (mainCraft?.version > 1) throw fault("future");
    if (mainCraft !== undefined) {
      const earned = ["first", "second", "rare", "rareWorn"];
      if (!object(mainCraft) || mainCraft.version !== 1 || !earned.some(key => mainCraft[key] === true) ||
          Object.keys(mainCraft).some(key => !["version", "waitFor", ...earned].includes(key)) ||
          earned.some(key => mainCraft[key] !== undefined && mainCraft[key] !== true) ||
          (mainCraft.waitFor !== undefined && (mainCraft.second !== true || mainCraft.rare || mainCraft.rareWorn ||
            !game.affixes.kinds.includes(mainCraft.waitFor)))) throw fault("corrupt");
    }
    // GA1 plan §5.3: a main-entry save from before the guide engine is carried over once, as it is read. It must not be
    // newer than its own format first; afterwards it carries the new format. Nothing is paid back and nothing is lost.
    if (entry !== undefined && data.guideRun === undefined) {
      if (data._save?.format > saveFormat(data)) throw fault("future");
      game.guideEngine.adopt(data);
      if (data._save) data._save = {...data._save, format: saveFormat(data)};
    }
    const guideCheck = game.guideEngine.check(data);
    if (guideCheck !== "ok") throw fault(guideCheck);
    const salvageCheck = game.salvage.check(data);
    if (salvageCheck !== "ok") throw fault(salvageCheck);
    const diamondCheck = game.diamond.check(data);
    if (diamondCheck !== "ok") throw fault(diamondCheck);
    if (data.equipmentDraw?.version > 1) throw fault("future");
    if (data.equipmentDraw !== undefined && !game.equipmentDraw.valid(data.equipmentDraw)) throw fault("corrupt");
    const drawRun = data.mapHunt?.run;
    if (drawRun?.awakeningDrops !== undefined && (drawRun.awakeningDrops !== 1 || drawRun.firstJourney ||
        drawRun.version < game.mapRules.stageVersion)) throw fault("corrupt");
    if (drawRun?.awakeningWide !== undefined && (drawRun.awakeningWide !== 1 || drawRun.awakeningDrops !== 1)) throw fault("corrupt");
    if (drawRun?.drawSupply !== undefined && (drawRun.drawSupply !== 1 || drawRun.stage !== "field" ||
        drawRun.version < game.mapRules.stageVersion || !game.equipmentDraw.reaches(drawRun.tier, data.mapHunt.highest)))
      throw fault("corrupt");
    if (data.skillLoadout?.version > 1) throw fault("future");
    if (data.skillLoadout !== undefined && !game.skillLoadout.valid(data.skillLoadout)) throw fault("corrupt");
    if (data.skillDraw?.version > 1) throw fault("future");
    if (data.skillDraw !== undefined && !game.skillDraw.valid(data)) throw fault("corrupt");
    const skillRun = data.mapHunt?.run;
    if (skillRun?.skillSupply !== undefined && (skillRun.skillSupply !== 1 || !game.skillLoadout.sourceAt(skillRun.tier) ||
        skillRun.stage !== "field")) throw fault("corrupt");
    const sealed = skillRun?.loadoutSkill;
    if (sealed !== undefined && (!game.mapRules.validLoadoutSkill(sealed) ||
        (data.skillLoadout?.[sealed.id]?.rank ?? 0) < sealed.rank)) throw fault("corrupt");
    const essences = data?.essences;
    if (essences?.version > 1) throw fault("future");
    if (essences !== undefined && !game.essence.valid(essences,data.mapHunt?.highest ?? 0)) throw fault("corrupt");
    const active = data.mapHunt?.run;
    if (active?.essenceSupply !== undefined && (active.essenceSupply!==1 ||
        !game.essence.sealed(active.stage,active.tier,data.mapHunt.highest))) throw fault("corrupt");
    const baseCopies = data?.baseCopies;
    if (baseCopies?.version > 1) throw fault("future");
    if (baseCopies !== undefined &&
        !game.baseCopySupply.valid(baseCopies, Math.min(data.mapHunt?.highest ?? 0, data.huntBest ?? 0, data.bladeForge?.cleared ?? 0)))
      throw fault("corrupt");
    const fieldGrowth = data?.fieldGrowth;
    if (fieldGrowth?.version > 1) throw fault("future");
    if (fieldGrowth !== undefined) {
      const {steps, attempt} = fieldGrowth ?? {}, journey = game.firstJourney;
      const legacy = journey.stepsOf(data.firstJourney);
      if (!object(fieldGrowth) || Object.keys(fieldGrowth).length !== 4 || fieldGrowth.version !== 1 ||
          !object(steps) || Object.keys(steps).length !== journey.drills.length ||
          journey.drills.some(key => !Number.isInteger(steps[key]) || steps[key] < 0 || steps[key] > journey.trainingLimit) ||
          !Number.isSafeInteger(attempt) || attempt < 1 || typeof fieldGrowth.enhanced !== "boolean" ||
          journey.drills.reduce((sum, key) => sum + Math.max(0, steps[key] - legacy[key]), Number(fieldGrowth.enhanced)) > attempt)
        throw fault("corrupt");
    }
    if (data?.itemLevelVersion > 1) throw fault("future");
    if (data?.itemLevelVersion !== undefined && data.itemLevelVersion !== 1) throw fault("corrupt");
    if (data?.affixTierCurve > 1) throw fault("future");
    if (data?.affixTierCurve !== undefined && data.affixTierCurve !== 1) throw fault("corrupt");
    const hunt=data?.lastHunt;
    const retreat=data?.fieldBagRetreat;
    if (retreat!==undefined && (!object(retreat) || typeof retreat.id!=="string" || !retreat.id ||
        retreat.serial!==undefined && (!Number.isSafeInteger(retreat.serial) || retreat.serial<0) ||
        !game.validHuntBagItems(retreat.items)) ||
        hunt?.bagItems!==undefined && !game.validHuntBagItems(hunt.bagItems) ||
        hunt?.bagChestItems!==undefined && !game.validHuntBagItems(hunt.bagChestItems)) throw fault("corrupt");
    if(hunt?.claimedGold!==undefined && (!hunt.chestId || !Number.isSafeInteger(hunt.claimedGold) ||
        hunt.claimedGold<0 || hunt.claimedGold!==hunt.reward || !Array.isArray(data.chests) || data.chests.some(c=>c?.id===hunt.chestId)))throw fault("corrupt");
    const instant = data?.instantHuntLoot;
    if(data?.lootDelivery?.version > 3)throw fault("future");
    if(data?.lootDelivery !== undefined && (!object(data.lootDelivery) || ![1,2,3].includes(data.lootDelivery.version) ||
        Object.keys(data.lootDelivery).length !== 1 || !data.instantHuntLoot || !data.mapHunt))throw fault("corrupt");
    if (instant?.version > 1) throw fault("future");
    if (instant !== undefined && (!object(instant) || instant.version !== 1 ||
        Object.keys(instant).length !== 1)) throw fault("corrupt");
    if (data?.heroLevel?.version > 1) throw fault("future");
    if (data?.heroLevel !== undefined && !game.heroLevel.valid(data.heroLevel)) throw fault("corrupt");
    if (data?.profile?.version > game.profileRules.version) throw fault("future");
    if (data?.profile !== undefined && !game.profileRules.valid(data.profile)) throw fault("corrupt");
    if (data?.mapHunt !== undefined) validateMapHunt(data);
    if (data?.heirloom !== undefined) throw fault("future");
    const balanceMarkers = [data?.balanceVersion, data?.hunt?.balanceVersion,
      data?.towerRun?.attributes?.balanceVersion, data?.lastTowerRun?.attributes?.balanceVersion];
    if (balanceMarkers.some(v => v > 1)) throw fault("future");
    if (balanceMarkers.some(v => v !== undefined && v !== 1) ||
        (balanceMarkers.slice(1).includes(1) && data.balanceVersion !== 1) ||
        (data?.hunt?.balanceVersion === 1 && data.hunt.encounterVersion !== 1)) throw fault("corrupt");
    const monsterMark = data?.monsterHunt;
    if (monsterMark?.version > 1) throw fault("future");
    if (monsterMark !== undefined && (!object(monsterMark) || monsterMark.version !== 1 || Object.keys(monsterMark).length !== 1))
      throw fault("corrupt");
    const hasMonsters = monsterMark !== undefined;
    if (hasMonsters && (!Number.isSafeInteger(data.huntBest) || data.huntBest < 0)) throw fault("corrupt");
    const allReceipts = [data?.hunt, data?.lastHunt, data?.lastChest, ...(Array.isArray(data?.chests) ? data.chests : [])];
    if (allReceipts.some(value => value?.encounterVersion > 1 || value?.huntLoot?.encounterVersion > 1 || value?.exploration?.monsters > 1))
      throw fault("future");
    if (!hasMonsters && (data?.huntBest > 60 || data?.bladeForge?.cleared > 60 || data?.huntRecord?.version > 1 || allReceipts.some(value =>
        value?.encounterVersion !== undefined || value?.encounters !== undefined || value?.enemyGrade !== undefined ||
        value?.outfitDrops !== undefined || value?.exploration?.monsters !== undefined || value?.huntLoot?.encounterVersion !== undefined)))
      throw fault("corrupt");
    const wallet=data?.affixWallet;
    if (wallet?.version>2) throw fault("future");
    if (wallet!==undefined && (!object(wallet) || ![1,2].includes(wallet.version) ||
        !Array.isArray(wallet.counts) || wallet.counts.length!==10 || wallet.counts.some(v=>!Number.isSafeInteger(v)||v<0) ||
        !Array.isArray(wallet.claimed) || wallet.claimed.some(i=>![1,2,3,5].includes(i)) ||
        new Set(wallet.claimed).size!==wallet.claimed.length || !Number.isSafeInteger(wallet.revision) || wallet.revision<0 ||
        (wallet.journeyId!==undefined && typeof wallet.journeyId!=="string") ||
        // OB1-B v3.4/v3.5 §9.2: the fitted ember, held (1) or used (2); an offer opened with it marks pending.fit and resolves to
        // ember 1, 2, 3, 5 or 6 (plan (A)); validEmberOffer below matches it with the item's line count.
        (wallet.fit!==undefined && (![1,2].includes(wallet.fit) || data?.lootDelivery?.version!==3)) ||
        (wallet.pending?.fit!==undefined && (wallet.pending.fit!==1 || wallet.fit!==2 || ![1,2,3,5,6].includes(wallet.pending.n))))) throw fault("corrupt");
    const retired = data?.recordGearRetirement;
    if (retired?.version > 1) throw fault("future");
    if (retired !== undefined && (!object(retired) || retired.version !== 1 || !Array.isArray(retired.weapons) ||
        Object.keys(retired).some(key => !["version", "weapons", "armor", "refundEmber"].includes(key)) ||
        retired.weapons.some(gear => gear?.journeyArmor !== true && (!gear?.recordId || gear.recordId !== data.swordRecord?.id)) ||
        (retired.refundEmber !== undefined && (![1, 2, 3, 5, 6].includes(retired.refundEmber) ||
          wallet?.counts[retired.refundEmber - 1] !== Number.MAX_SAFE_INTEGER)))) throw fault("corrupt");
    const owned=[data?.weapon, ...(Array.isArray(data?.bag) ? data.bag : []),
      ...(Array.isArray(data?.field) ? data.field : []), ...(retired?.weapons ?? [])];
    for (const item of owned.filter(i=>i?.affixVersion!==undefined)) {
      if (!wallet || !Number.isInteger(item.affixRank) || item.affixRank<1 || item.affixRank>60 ||
          !game.affixes.validState({...item,rank:item.affixRank,promotionGrade:item.grade})) throw fault("corrupt");
    }
    const rack=data?.bladeForge;
    if (data?.itemLevelVersion !== 1 && [rack?.items,rack?.armors,rack?.outfit?.items].some(items =>
        Array.isArray(items) && items.some(item=>item?.itemLevel!==undefined))) throw fault("corrupt");
    const marked=item=>item?.affixVersion!==undefined || item?.promotionGrade!==undefined || item?.growthLevel!==undefined;
    const anyNew=[rack?.items,rack?.armors,rack?.outfit?.items].some(items=>Array.isArray(items) && items.some(marked));
    if (!wallet && (anyNew || data?.hunt?.affixRules===1)) throw fault("corrupt");
    const maxFormat=saveFormat(data);
    if (data?.bladeForge?.equipmentVersion > 1) throw fault("future");
    if (data?.bladeForge?.soul?.version>2) throw fault("future");
    const outfit=data?.bladeForge?.outfit;
    if (instant && data.hunt?.encounterVersion === 1 && data.hunt.killLoot === undefined) throw fault("corrupt");
    if (data?.hunt?.killLoot !== undefined && (!instant ||
        !game.validChallengeKillLoot(data.hunt, row => validGearDrops(row) && validOutfitDrops(row,outfit))))
      throw fault("corrupt");
    if (outfit?.version>1) throw fault("future");
    if (data?.version > 2 || data?._save?.format > maxFormat || data?.hunting?.version > 1 || data?.bladeForge?.version>1) throw fault("future");
    if (data?.artisanCache?.version > 1) throw fault("future");
    if (data?.attackSpeed?.version > 1) throw fault("future");
    if (data?.attackSpeed !== undefined && (!object(data.attackSpeed) || data.attackSpeed.version !== 1 ||
        Object.keys(data.attackSpeed).length !== 1)) throw fault("corrupt");
    if (data?.attackSpeed === undefined && needsAttackSpeedMark(data)) throw fault(data?.hunt?.diceVersion > 4 ? "future" : "corrupt");
    const risk = data?.forgeRisk;
    if (risk?.version > 2) throw fault("future");
    if (risk !== undefined && (risk === null || typeof risk !== "object" || Array.isArray(risk) ||
        Object.keys(risk).length !== 3 || ![1, 2].includes(risk.version) ||
        ![risk.attempts, risk.breaks].every(n => Number.isSafeInteger(n) && n >= 0) || risk.breaks > risk.attempts))
      throw fault("corrupt");
    if (outfit!==undefined && !game.outfit.valid(outfit)) throw fault("corrupt");
    if (data?.bladeForge!==undefined && (!game.blades.valid(data.bladeForge) || !game.endgame.valid(data.bladeForge))) throw fault("corrupt");
    if (data?.bladeForge?.extraDeployed && !data.bladeForge.soul?.learned?.land && !(data.imprints?.land > 0)) throw fault("corrupt");
    const retry = data?.bladeForge?.firstBossRetry;
    if (retry !== undefined && !["ready", "used"].includes(retry)) throw fault("corrupt");
    if (data?.lastHunt?.gearDrops !== undefined && !validGearDrops(data.lastHunt)) throw fault("corrupt");
    for (const h of [data?.hunt, data?.lastHunt]) {
      if (h?.itemLevelRules !== undefined && (h.itemLevelRules !== 1 || data.itemLevelVersion !== 1 ||
          (h.encounterVersion !== 1 && h.exploration?.monsters !== 1))) throw fault("corrupt");
      if (h?.encounterVersion > 1) throw fault("future");
      if (h?.diceVersion > 4) throw fault("future");
      if (h?.encounterVersion !== undefined) {
        if (!hasMonsters || !validEncounterSnapshot(h) || h.trailVersion !== 1 || ![3,4].includes(h.diceVersion) ||
            h.affixRules !== 1 || !Number.isInteger(h.wave) || h.wave < 0 || h.wave >= h.encounters.length ||
            h.enemyKind !== h.encounters[h.wave].kind || h.enemyGrade !== h.encounters[h.wave].grade ||
            h.escapedWaves.some(wave => wave > h.wave) ||
            (h.challenge !== undefined && (!Number.isInteger(h.challenge) || h.challenge < 0 || h.challenge > 3 ||
              h.rank !== 60 || data.bladeForge?.cleared < 60))) throw fault("corrupt");
      } else if (h?.encounters !== undefined || h?.enemyGrade !== undefined || h?.escapedWaves !== undefined || h?.challenge !== undefined)
        throw fault("corrupt");
      if (h?.bladeCombat?.affix!==undefined && (!wallet || !validAffixCombat(h.bladeCombat.affix))) throw fault("corrupt");
      if (h?.affixGearIds!==undefined && (!Array.isArray(h.affixGearIds) || h.affixRules!==1 ||
          h.affixGearIds.length>10 || h.affixGearIds.some(id=>typeof id!=="string") ||
          new Set(h.affixGearIds).size!==h.affixGearIds.length)) throw fault("corrupt");
      if (h?.strongestHit !== undefined) {
        const hit = h.strongestHit;
        if (!object(hit) || !h.bladeCombat || h.rank !== 5 ||
            !(modernHunt(h) ? game.trail.pack(h) : game.trail.lineup(5, !!h.bonusEncounter)).includes(hit.kind) ||
            !(hit.skill === null || hit.skill === game.trail.enemy(5, hit.kind).skill) ||
            !Number.isSafeInteger(hit.taken) || hit.taken <= 0) throw fault("corrupt");
      }
      if (h?.firstGearChoice !== undefined && (h.firstGearChoice !== true || h !== data.lastHunt ||
          h.rank !== 1 || !h.bladeCombat || !h.chestId)) throw fault("corrupt");
      if (h?.fieldKit!==undefined && (!h.bladeCombat || !outfit || !game.outfit.validBuild(h.fieldKit))) throw fault("corrupt");
      if (h?.blade !== undefined && (!object(h.blade) ||
          (h.blade.weaponKind !== undefined && !game.blades.weaponKinds.includes(h.blade.weaponKind)) ||
          !Number.isInteger(h.blade.stage) || h.blade.stage < 0 || h.blade.stage >= 4 ||
          !Number.isSafeInteger(h.blade.level) || h.blade.level < 0)) throw fault("corrupt");
      if (h?.journeyWork !== undefined && !validWork(h.journeyWork)) throw fault("corrupt");
      if (h?.opponentVersion > 2) throw fault("future");
      if (h?.opponentVersion !== undefined && (h.opponentVersion !== 2 || h.journeyBattle !== 1)) throw fault("corrupt");
      if (h?.armorDamageMultiplier !== undefined && !(Number.isFinite(h.armorDamageMultiplier) && h.armorDamageMultiplier > 0)) throw fault("corrupt");
      if (h?.journeyBattle > 1) throw fault("future");
      if (h?.journeyBattle !== undefined && (h.journeyBattle !== 1 || h.trailVersion !== 1 ||
          (h.journeyForce !== undefined && !(Number.isFinite(h.journeyForce) && h.journeyForce > 0)) ||
          (h.journeyTrait !== undefined && ![0,1,2,3].includes(h.journeyTrait)))) throw fault("corrupt");
      if (h?.trailVersion > 1) throw fault("future");
      if (h?.diceVersion > 4) throw fault("future");
      if (h?.powerVersion > 2) throw fault("future");
      const timed = h?.diceVersion === 3 || h?.diceVersion === 4;
      if (h?.diceVersion === 4 && h.encounterVersion !== 1) throw fault("corrupt");
      if (h?.powerVersion !== undefined && (h !== data.hunt || h.powerVersion !== (timed ? 2 : 1) || ![2,3,4].includes(h.diceVersion))) throw fault("corrupt");
      if (h?.powerHeld !== undefined && (h.powerHeld !== true || h.powerVersion === undefined || (timed ? h.events !== 0 : h.waveTurn !== 1) ||
          h.enemyKind === "goblin" || h.enemyHp !== h.enemyMax || game.trail.awaitingNext(h))) throw fault("corrupt");
      if ([2,3,4].includes(h?.diceVersion) && (h.trailVersion !== 1 || !object(h.bladeCombat))) throw fault("corrupt");
      if (timed && h === data.hunt && h.powerVersion !== 2) throw fault("corrupt");
      const skillVersion = modernHunt(h) ? 4 : h?.powerVersion !== undefined ? 3 : h?.trailVersion === 1 ? 2 : 1;
      if (h?.skillVersion > skillVersion) throw fault("future");
      if (h?.trailVersion !== undefined) {
        if (h.trailVersion !== 1 || ![1,2,3,4].includes(h.diceVersion) || !stage(h.rank) || (!modernHunt(h) && h.rank > 60) ||
            typeof h.bonusEncounter !== "boolean" || !Number.isInteger(h.wave)) throw fault("corrupt");
        if (h.territoryRank!==undefined && (!h.bladeCombat || h.rank!==60 || ![45,50,55,60].includes(h.territoryRank))) throw fault("corrupt");
        if (h.bladeCombat && (!data.bladeForge || !Object.hasOwn(game.blades.styles,h.bladeCombat.style) ||
            !validEquipmentStats(h.bladeCombat, timed, h.diceVersion === 4 && object(h.bladeCombat.units)) ||
            (h.bladeCombat.armorAscension !== undefined && (data.bladeForge.soul?.version!==2 || !Object.hasOwn(game.endgame.armorTransform,h.bladeCombat.armorAscension))) ||
            (h.bladeCombat.ascension !== undefined && !Object.hasOwn(game.blades.styles,h.bladeCombat.ascension)) ||
            !object(h.bladeCombat.mods) || !["attack","hp","defense","heavy","counter","rupture","strike","opening","finish"].every(k=>Number.isFinite(h.bladeCombat[k]) && h.bladeCombat[k]>=0) ||
            (h.armorId!==undefined && (typeof h.armorId!=="string" || !/^a[1-9]\d*$/.test(h.armorId) || (h===data.hunt && !data.bladeForge.armors?.some(i=>i.id===h.armorId)))) ||
            (h===data.hunt && !data.bladeForge.items.some(i=>i.id===h.bladeId) && !(h.bladeId?.startsWith("j:") && [data.weapon,...data.bag,...data.field,...(retired?.weapons ?? [])].some(i=>"j:"+i.recordId===h.bladeId))) ||
            !Number.isInteger(h.wounds) || h.wounds<0 || h.wounds>(timed ? h.bladeCombat.ruptureAt + 1 : 4))) throw fault("corrupt");
        const pack = modernHunt(h) ? game.trail.pack(h) : game.trail.lineup(h.territoryRank || h.rank, h.bonusEncounter);
        if (h.wave < 0 || h.wave >= pack.length || pack[h.wave] !== h.enemyKind) throw fault("corrupt");
        if (h === data.hunt) {
          if (h.skillVersion !== skillVersion || (timed ? !validTimedHunt(h) : !Number.isInteger(h.waveTurn) || h.waveTurn < 1 || h.waveTurn > 40) ||
              typeof h.goblinCaught !== "boolean" || h.enemySkillState?.key !== game.huntEnemy(h).skill) throw fault("corrupt");
          if ((h.lastDice?.enemySkill === "escape" && h.enemyKind !== "goblin") ||
              (game.trail.awaitingNext(h) && h.wave === pack.length - 1)) throw fault("corrupt");
        }
      }
      if (h?.skillVersion !== undefined && h.skillVersion !== skillVersion) throw fault("corrupt");
      const heavyMax = h?.trailVersion === 1 ? 4 : 3;
      if(h?.skillCooldowns!==undefined&&(!object(h.skillCooldowns)||Object.entries(h.skillCooldowns).some(([key,n])=>!['heavyStrike','counter'].includes(key)||!Number.isInteger(n)||n<0||n>(key==='counter'?2:heavyMax))))throw fault("corrupt");
      if(h?.enemySkillState!==undefined&&(!object(h.enemySkillState)||!Number.isInteger(h.enemySkillState.cooldown)||h.enemySkillState.cooldown<0||h.enemySkillState.cooldown>4||![2,3,4].includes(h.enemySkillState.interval)||
        // HL1 v5 §5.8.3: a hunt on a mode set may carry a re-solved boss skill power; validUnitHunt compares it exactly.
        !(h.modeBalance!==undefined ? Number.isFinite(h.enemySkillState.power)&&h.enemySkillState.power>=1&&h.enemySkillState.power<=4 : [2,3,4].includes(h.enemySkillState.power))))throw fault("corrupt");
      if (h?.diceVersion !== undefined && ![1,2,3,4].includes(h.diceVersion)) throw fault("corrupt");
      if (timed) {
        // The result of a fight on the rule clock keeps its rule time and own attacks in place of `turns`.
        if (h.lastDice !== undefined || (h === data.lastHunt && (h.turns !== undefined || !validStrikes(h, 80000) ||
            ![h.duration, h.attacks].every(n => Number.isSafeInteger(n) && n >= 0)))) throw fault("corrupt");
      } else if (h?.lastStrikes !== undefined || h?.duration !== undefined || h?.attacks !== undefined ||
          h?.clock !== undefined || h?.events !== undefined || h?.skillReady !== undefined) {
        throw fault("corrupt");
      } else if (h?.diceVersion === 2) {
        if (h.lastDice !== undefined && (!object(h.lastDice) || !validD20Roll(h))) throw fault("corrupt");
      } else if (h?.lastDice && (!object(h.lastDice) ||
          ![h.lastDice.playerFace, h.lastDice.enemyFace].every(n => dieValue(n, 6)))) throw fault("corrupt");
    }
    const result=data?.lastHunt;
    // Battles prove an outfit drop with fieldKit+chestId; exploration finds prove it with their receipt.
    const outfitReceipt = !!result && (result.exploration !== undefined ? !!result.receiptId : !!result.fieldKit && !!result.chestId);
    if (result?.outfitDrops !== undefined && (!outfitReceipt || !validOutfitDrops(result, outfit))) throw fault("corrupt");
    if (result?.outfitDrop!==undefined && (!outfit || !outfitReceipt ||
        !game.outfit.validItem(result.outfitDrop,outfit.serial) || result.outfitDrop.level!==0)) throw fault("corrupt");
    if (result?.outfitSalvaged!==undefined && (result.outfitSalvaged!==true || !outfitReceipt || result.outfitDrop)) throw fault("corrupt");
    if (!object(data) || ![1, 2].includes(data.version) || !object(data.weapon) || !Array.isArray(data.field))
      throw fault("corrupt");
    if (data.created !== undefined && (!Number.isFinite(data.created) || Math.abs(data.created) > 8.64e15))
      throw fault("corrupt");
    const defaults = game.fresh(data.created);
    if (data.version === 2 && (!Number.isSafeInteger(data.forestFiber) || data.forestFiber < 0 ||
        !Number.isInteger(data.huntLining) || data.huntLining < 0 || data.huntLining > game.liningCosts.length))
      throw fault("corrupt");
    // Missing fields from old builds are migrated; present but malformed fields
    // must not silently become a fresh balance or equipment item.
    for (const [name, value] of Object.entries(defaults)) {
      if (!(name in data) || value === null) continue;
      const actual = data[name];
      if (typeof value === "number" ? !Number.isFinite(actual) :
          Array.isArray(value) ? !Array.isArray(actual) :
          object(value) ? !object(actual) : typeof actual !== typeof value) throw fault("corrupt");
    }
    function shape(actual, template) {
      if (Array.isArray(template)) return Array.isArray(actual) &&
        (!template.length || (actual.length === template.length && actual.every((v, i) => shape(v, template[i]))));
      if (object(template)) return object(actual) && Object.entries(template).every(([k, v]) => shape(actual[k], v));
      return typeof template === "number" ? Number.isFinite(actual) : typeof actual === typeof template;
    }
    for (const name of ["trial", "imprints", "ore", "charms", "enabled"])
      if (name in data && !shape(data[name], defaults[name])) throw fault("corrupt");
    for (const name of ["hunt", "dive", "autoMine", "lastAutoMine", "towerRun", "lastTowerRun", "guild", "lastChest", "lastHunt", "inheritedRecipe"])
      if (data[name] != null && !object(data[name])) throw fault("corrupt");
    const validFragments = a => Array.isArray(a) && a.length === 3 && a.every(n => Number.isSafeInteger(n) && n >= 0);
    if (data.towerFragments !== undefined && !validFragments(data.towerFragments)) throw fault("corrupt");
    if (data.towerSerial !== undefined && (!Number.isSafeInteger(data.towerSerial) || data.towerSerial < 1)) throw fault("corrupt");
    for (const run of [data.towerRun, data.lastTowerRun]) {
      // HL1 v5.1 §5.8.4: a sealed tower ladder is exactly {set, progress}, a published tower set and a progress the
      // save's map has reached (a progress is at least 1, so a save with no map stage allows 1).
      const ladder = run?.ladder;
      if (ladder !== undefined) {
        if (object(ladder) && Number.isSafeInteger(ladder.set) && ladder.set > game.modeBalance.latest("tower")) throw fault("future");
        const set = object(ladder) ? game.modeBalance.revision("tower", ladder.set) : null;
        if (!object(ladder) || Object.keys(ladder).length !== 2 || !set || set.draft || !Number.isSafeInteger(ladder.progress) ||
            ladder.progress < 1 || ladder.progress > Math.max(1, game.mapStatus(data).highest)) throw fault("corrupt");
      }
      if (run?.liveRule > 1) throw fault("future");
      if (run?.liveRule !== undefined) {
        if (run.liveRule !== 1 || !Number.isInteger(run.seed) || run.seed < 0 || run.seed > 0xffffffff ||
            !Number.isSafeInteger(run.startFloor) || run.startFloor < 1 || !Number.isSafeInteger(run.cleared) || run.cleared < 0) throw fault("corrupt");
        if (run.fastLoot !== undefined && (run !== data.towerRun || run.mode !== "fast" || run.paused ||
            !Array.isArray(run.fastLoot) || !Array.isArray(run.chests) || run.fastLoot.length !== run.chests.length ||
            run.fastLoot.some((c, i) => !c || c.id !== run.chests[i] || c.source !== "tower" || ![2,3].includes(c.towerLootVersion)))) throw fault("corrupt");
        const c = run.combat;
        if (c && (run !== data.towerRun || c.floor !== data.tower || c.fight?.f !== c.floor ||
            !["start","attack","counter"].includes(c.phase) || !Number.isSafeInteger(c.turn) || c.turn < 0 ||
            !Number.isSafeInteger(c.fight.turns) || c.turn > c.fight.turns ||
            ![c.playerHp,c.enemyHp,c.maxHp,c.enemyMax,c.damage,c.taken,c.healed].every(n => Number.isFinite(n) && n >= 0) ||
            c.playerHp > c.maxHp || c.enemyHp > c.enemyMax ||
            (c.frames !== null && (!Array.isArray(c.frames) || c.frames.length !== c.fight.turns ||
              c.frames.some(f => !f || ![f.damage,f.taken,f.healed].every(n => Number.isFinite(n) && n >= 0)))))) throw fault("corrupt");
      }
      if (run?.chestCounts !== undefined && (!Array.isArray(run.chestCounts) || run.chestCounts.length !== 4 ||
          !run.chestCounts.every(n => Number.isSafeInteger(n) && n >= 0) || !Array.isArray(run.chests) ||
          run.chestCounts.reduce((sum, n) => sum + n, 0) !== run.chests.length)) throw fault("corrupt");
      if (run?.mode !== undefined && (!["manual","auto","fast"].includes(run.mode) ||
          (run.paused !== undefined && typeof run.paused !== "boolean") || !Array.isArray(run.chests) ||
          !Number.isSafeInteger(run.nextAt) || !object(run.attributes))) throw fault("corrupt");
    }
    if (data.journeyEconomy !== undefined) {
      const j = data.journeyEconomy;
      if (j?.version > 2) throw fault("future");
      const count = n => Number.isSafeInteger(n) && n >= 0;
      if (!j || ![1,2].includes(j.version) || !count(j.xp) || !count(j.previousBest) ||
          (j.version === 1 && !count(j.bundles)) ||
          data.swordRecord?.promotionVersion !== 2) throw fault("corrupt");
    }
    for (const r of [data.swordRecord, data.previousSwordRecord]) {
      if (r === undefined) continue;
      if (r?.promotionVersion > 2) throw fault("future");
      const level = n => Number.isSafeInteger(n) && n >= 0;
      if (!object(r) || typeof r.id !== "string" || !r.id || !["starter", "equipped", "successor"].includes(r.origin) ||
          (r.promotionVersion !== undefined && ![1,2].includes(r.promotionVersion)) ||
          !level(r.startLevel) || !level(r.hits) || !Array.isArray(r.recent) || r.recent.length !== Math.min(r.hits, 30) ||
          r.recent.some(e => !object(e) || !level(e.from) || !level(e.to) ||
            (e.safe === true ? (r.promotionVersion !== 2 || e.to <= e.from || e.to > 9999) : (e.to !== e.from + 1 && e.to !== e.from + 2)) || !Number.isFinite(e.at))) throw fault("corrupt");
    }
    const retiredArmor = retired?.armor === undefined ? [] : [retired.armor];
    for (const gear of [data.weapon, data.armor ?? defaults.armor, ...(data.bag || []), ...data.field,
      ...(retired?.weapons ?? []), ...retiredArmor]) {
      if (gear?.journeyWork !== undefined && !validWork(gear.journeyWork)) throw fault("corrupt");
      if (gear?.journeyTrait !== undefined && ![0,1,2,3].includes(gear.journeyTrait)) throw fault("corrupt");
      if (gear?.journeyArmor !== undefined && gear.journeyArmor !== true) throw fault("corrupt");
      if (gear?.recordId !== undefined && data.swordRecord && gear.recordId !== data.swordRecord.id) throw fault("corrupt");
      if (!object(gear) || ![gear.level, gear.grade, gear.star].every(n => Number.isFinite(n) && n >= 0))
        throw fault("corrupt");
      for (const name of ["work", "route", "seal", "finalTrial", "pattern"])
        if (gear[name] != null && !object(gear[name])) throw fault("corrupt");
      for (const name of ["marks", "grind"])
        if (gear[name] != null && !Array.isArray(gear[name])) throw fault("corrupt");
    }
    if (data._save && (!object(data._save) || !Number.isInteger(data._save.format) || data._save.format<1 || data._save.format>maxFormat ||
        !Number.isSafeInteger(data._save.revision) || data._save.revision < 1 ||
        typeof data._save.generation !== "string" || !Number.isFinite(data._save.savedAt))) throw fault("corrupt");
    if ("hunting" in data) {
      const w = data.hunting;
      const count = n => Number.isSafeInteger(n) && n >= 0;
      const time = n => Number.isFinite(n) && Math.abs(n) <= 8.64e15;
      if (!object(w) || w.version !== 1 || typeof w.id !== "string" || !w.id ||
          !count(w.free) || !count(w.purchased) || !count(w.serial) || !time(w.observedAt) ||
          !(w.rechargeAt === null || time(w.rechargeAt)) ||
          typeof w.daily !== "string" || !/^(|\d{4}-\d{2}-\d{2})$/.test(w.daily) ||
          (w.free >= game.hunting.cap) !== (w.rechargeAt === null) ||
          (w.rechargeAt !== null && w.rechargeAt > w.observedAt)) throw fault("corrupt");
      // Starting over can leave the previous journey's retry receipt without an active hunt.
      const previousJourneyRetry = retry === undefined && data.hunt === null;
      if (w.serial === 0 ? w.lastStart !== null :
          !object(w.lastStart) || w.lastStart.request !== w.serial ||
          w.lastStart.id !== w.id + "-" + w.serial ||
          !stage(w.lastStart.rank) || (!hasMonsters && w.lastStart.rank > 60) ||
          !(["free", "purchased"].includes(w.lastStart.source) ||
            (w.lastStart.source === "journey" && w.lastStart.rank === 1 && (data.firstJourney?.version === 2 || !data.mapHunt)) ||
            (w.lastStart.source === "retry" && w.lastStart.rank === 5 &&
              (retry === "used" || previousJourneyRetry)))) throw fault("corrupt");
    }
    function validEntry(id) {
      const wallet = data.hunting;
      if (typeof id !== "string" || !wallet || !id.startsWith(wallet.id + "-")) return false;
      const serial = Number(id.slice(wallet.id.length + 1));
      return Number.isSafeInteger(serial) && serial >= 1 && serial <= wallet.serial && id === wallet.id + "-" + serial;
    }
    const h = data.hunt;
    const cache = data.artisanCache;
    if (cache !== undefined) {
      if (!object(cache) || Object.keys(cache).length !== 4 || cache.version !== 1 || !validEntry(cache.id) || !data.hunting.exploration ||
          !stage(cache.rank) || (!hasMonsters && (cache.rank > 60 || cache.rank % 5 === 0)) ||
          !["pending", "claimed", "passed", "spent"].includes(cache.status)) throw fault("corrupt");
      if (cache.status === "pending" && (h || data.hunting.lastStart?.id !== cache.id ||
          data.hunting.lastStart.rank !== cache.rank || !game.exploration.sources.includes(data.hunting.lastStart.source) ||
          (data.lastHunt && (data.lastHunt.id !== cache.id || data.lastHunt.exploration?.kind !== "treasure"))))
        throw fault("corrupt");
    }
    if (h?.materialRule > 1) throw fault("future");
    if (h?.materialRule !== undefined && (data.version !== 2 || h.materialRule !== 1 || h.trailVersion !== 1 ||
        !validEntry(h.id) || h.id !== data.hunting.lastStart.id || h.rank !== data.hunting.lastStart.rank ||
        h.ticketSource !== data.hunting.lastStart.source || h.request !== data.hunting.serial)) throw fault("corrupt");
    const entries = new Set(h?.materialRule ? [h.id] : []), ids = new Set();
    for (const c of [...(data.chests || []), ...(data.towerRun?.fastLoot || []), ...(data.lastChest ? [data.lastChest] : [])]) {
      if (!object(c)) throw fault("corrupt");
      if (c.towerLootVersion > 3) throw fault("future");
      if (c.towerLootVersion !== undefined) {
        if (!Number.isInteger(c.tier)) throw fault("corrupt");
        const reward = game.towerRewards[c.tier];
        const lowSteel = c.tier === 1 && c.rank >= 11 && c.rank <= 40;
        const [minGold, maxGold] = c.towerLootVersion === 3 && reward ?
          [reward.minGold, reward.maxGold] : game.previousTowerGold[c.tier] ?? [];
        const fragments = c.towerLootVersion >= 2 ? c.fragments : [0,0,0];
        if ((c.towerLootVersion === 1 && c.fragments !== undefined) || !validFragments(fragments) || fragments.some((n, i) => n > 0 && (c.tier > 1 || (c.tier === 1 && i !== 1)))) throw fault("corrupt");
        if (![1,2,3].includes(c.towerLootVersion) || c.source !== "tower" || typeof c.id !== "string" || !c.id ||
            !Number.isSafeInteger(c.rank) || c.rank < 1 ||
            (!reward || (reward !== game.towerReward(c.rank) && !lowSteel)) || !Array.isArray(c.charms) || c.charms.length !== 3 ||
            ![...c.charms, c.scrolls, c.stones].every(n => n === 0 || n === 1) ||
            !Number.isSafeInteger(c.gold) || (c.gold !== 0 && (c.gold < minGold || c.gold > maxGold)) ||
            c.base !== c.gold || c.shards !== 0 || c.extra !== 0 || c.counter !== 0 ||
            c.charms.reduce((a,b) => a+b, Number(c.gold > 0) + c.scrolls + c.stones + fragments.reduce((a,b) => a+b, 0)) > 1) throw fault("corrupt");
      }
      if (c.huntLoot !== undefined && !validHuntLoot(c, outfit)) throw fault("corrupt");
      if (modernHunt(c.huntLoot) && (!hasMonsters || !validEntry(c.huntLoot.entryId) ||
          !Number.isSafeInteger(c.fiber) || c.fiber < 0 || c.fiber % game.forestYield(c.rank) !== 0 ||
          c.fiber > (c.huntLoot.encounters.length - c.huntLoot.escapedWaves.length) * game.forestYield(c.rank))) throw fault("corrupt");
      if (c.materialRule > 1) throw fault("future");
      if (c.id !== undefined) {
        if (ids.has(c.id)) throw fault("corrupt");
        ids.add(c.id);
      }
      if (c.materialRule === undefined && c.fiber === undefined && c.entryId === undefined) continue;
      const monsterChest = modernHunt(c.huntLoot);
      const monsterFind = c.exploration?.monsters === 1;
      if (data.version !== 2 || c.materialRule !== 1 || c.source !== "forest" || !stage(c.rank) ||
          (!(monsterChest || monsterFind) && c.rank > 60) || (!monsterChest && c.fiber !== game.forestYield(c.rank)) || !validEntry(c.entryId) ||
          typeof c.id !== "string" || !c.id || entries.has(c.entryId) ||
          (data.lastHunt?.chestId === c.id && (data.lastHunt.id !== c.entryId || data.lastHunt.rank !== c.rank))) throw fault("corrupt");
      entries.add(c.entryId);
    }
    validateExploration(data, outfit, validEntry, entries, ids);
    // OB1-B v3.6 §14.1: the chapter-1 latch is a list in ladder order (known values, no repeats, at most four).
    const latch = data.apprentice?.c1Done;
    if (latch !== undefined && (!Array.isArray(latch) || latch.length > apprentice.LATCH.length ||
        latch.some((id, i) => !apprentice.LATCH.includes(id) || (i > 0 && apprentice.LATCH.indexOf(id) <= apprentice.LATCH.indexOf(latch[i - 1])))))
      throw fault("corrupt");
    const restored = { ...defaults, ...data, version: 2,
      forestFiber: data.version === 1 ? 0 : data.forestFiber, huntLining: data.version === 1 ? 0 : data.huntLining,
      fieldIncomeVersion: data.fieldIncomeVersion ?? 1,
      apprentice: apprentice.restore(data, defaults.apprentice) };
    for (const [key, count] of Object.entries(restored.relicScrolls)) {
      if (!shop.scrolls.includes(shop.find(key)) || !Number.isSafeInteger(count) || count < 0) throw fault("corrupt");
    }
    for (const relic of restored.relics) {
      if (!object(relic) || !Number.isFinite(relic.power) || relic.power <= 0 ||
          !Number.isInteger(relic.tries) || relic.tries < 0 || relic.tries > 10) throw fault("corrupt");
      if (relic.failures === undefined) relic.failures = shop.oldFailures(relic);
      if (!Number.isInteger(relic.failures) || relic.failures < 0 || relic.failures > relic.tries ||
          (relic.extraAttack !== undefined && (!Number.isFinite(relic.extraAttack) || relic.extraAttack <= 0))) throw fault("corrupt");
    }
    if (!("hunting" in data)) {
      delete restored.hunting;
      game.settleHunting(restored);
    } else if (restored.hunt && !restored.hunt.id) {
      restored.hunt.id = "legacy-" + restored.hunting.id;
      restored.hunt.ticketSource = null;
    }
    restored.story = story.restore({ ...restored, story: data.story });
    try { game.migrateTraining(restored); } catch { throw fault("corrupt"); }
    if (data.swordRecord === undefined) game.startSwordRecord(restored, "equipped", !game.recordGearRetired(restored));
    game.enableJourney(restored);
    game.restoreHuntWeapon(restored);
    game.migrateJourneyOpponent(restored);
    if (wallet?.pending !== undefined && (wallet.version !== 2 || !game.validEmberOffer(restored))) throw fault("corrupt");
    game.retireRecordGear(restored);
    return restored;
  }
  function storageFault(error, writing = false) {
    if (error.code && typeof error.code === "string") return error;
    return fault(error.name === "QuotaExceededError" ? "quota" :
      error.name === "SecurityError" || !writing ? "access" : "write");
  }
  function create(getStorage, id = () => globalThis.crypto.randomUUID()) {
    let keys = standardKeys, key = keys.current;
    let expected, lastSavedAt = null, pending = null, needsMigration = false;
    const read = name => { try { return getStorage().getItem(name); } catch (e) { throw storageFault(e); } };
    const write = (name, value) => {
      try { getStorage().setItem(name, value); } catch (e) { throw storageFault(e, true); }
    };
    function archiveKeys() {
      const names = [];
      try {
        const storage = getStorage();
        for (let i = 0; i < storage.length; i++) {
          const name = storage.key(i);
          if (name?.startsWith(standardKeys.current + ".preserved.")) names.push(name);
        }
      } catch (e) { throw storageFault(e); }
      return names;
    }
    // The journey conversion archived the last classic state under .preserved.<id>.
    // Resume the newest verified snapshot in the SAME save generation, leaving
    // the entire journey slot (including its backups) available to that build.
    function beforeJourney(journey) {
      const generation = journey._save?.generation;
      if (!generation) return null;
      const names = [standardKeys.previous, standardKeys.original, ...archiveKeys()];
      let best = null, revision = -1;
      for (const name of names) {
        const raw = read(name);
        if (raw === null) continue;
        let candidate;
        try { candidate = decode(raw); } catch { continue; }
        if (candidate._save?.generation === generation && candidate._save.revision > revision) {
          best = raw;
          revision = candidate._save.revision;
        }
      }
      return best;
    }
    function load({ guardArchived = false } = {}) {
      dataGuard();
      const raw = read(standardKeys.current);
      let journey;
      try { journey = JSON.parse(raw); } catch { /* decode reports corrupt data below */ }
      const migrated = journey?.version === 2 && journey?._save?.format === 1 && journey?.heirloom?.version === 1;
      const separate = read(classicKeys.current) !== null || read(classicKeys.previous) !== null || read(classicKeys.original) !== null;
      keys = separate || migrated ? classicKeys : standardKeys;
      key = keys.current;
      expected = keys === standardKeys ? raw : read(key);
      if (migrated && !separate) {
        const prior = beforeJourney(journey);
        if (prior !== null) { write(key, prior); expected = prior; }
      }
      pending = null;
      if (expected === null) {
        if (read(keys.previous) !== null || read(keys.original) !== null ||
            (guardArchived && keys === standardKeys && archiveKeys().length > 0)) throw fault("missing");
        return null;
      }
      const state = decode(expected);
      const before = JSON.parse(expected);
      needsMigration = !state.firstForest && (before.version === 1 || !before._save || !before.hunting ||
        before.journeyEconomy?.version !== 2 || !!(before.hunt && !before.hunt.id) ||
        (!!state.recordGearRetirement && !before.recordGearRetirement));
      lastSavedAt = state._save?.savedAt ?? state.last ?? null;
      return state;
    }
    function check() {
      if (expected === undefined || read(key) !== expected) throw fault("conflict");
    }
    function backup() {
      const raw = read(keys.previous);
      if (raw === null) return null;
      try { return decode(raw); } catch { return null; }
    }
    function commit(state, mode = "normal") {
      dataGuard();
      // Keep the same serialized candidate across retries (including a reset's
      // generation). No new game/action/random roll is executed on retry.
      if (!pending) {
        const generation = mode === "reset" || !state._save ? id() : state._save.generation;
        // The last gate of the format-12 invariant: content of AS1-1 is never written without its mark.
        if (state.attackSpeed === undefined && needsAttackSpeedMark(state)) state = { ...state, attackSpeed: { version: 1 } };
        // ATC1: every save of this build may hold a tier an earlier tier cap rejects, so all of them carry the mark.
        if (!state.firstForest && state.affixTierCurve === undefined) state = { ...state, affixTierCurve: 1 };
        const value = { ...state, version: state.firstForest ? 3 : 2, _save: { format: saveFormat(state), revision: (state._save?.revision || 0) + 1,
          generation, savedAt: Date.now() } };
        const raw = JSON.stringify(value);
        decode(raw);
        pending = { raw, mode, affixFormat:!!state.affixWallet, recordGearRetirement:!!state.recordGearRetirement,
          archive: key + ".preserved." + id() };
      }
      check();
      const { mode: operation, archive } = pending;
      if (operation === "recover") {
        const prior = read(keys.previous);
        if (prior !== null && read(archive + ".previous") === null && JSON.parse(prior).version === 1)
          write(archive + ".previous", prior);
      }
      if (expected !== null) {
        let valid = false;
        try { decode(expected); valid = true; } catch (e) {
          if (e.code === "future" || operation === "normal") throw e;
        }
        const prior = valid ? JSON.parse(expected) : null;
        const migrating = prior?.version === 1;
        if (operation !== "normal" || migrating ||
            (prior && ((pending.affixFormat && !prior.affixWallet) || (pending.recordGearRetirement && !prior.recordGearRetirement))))
          write(archive, expected);
        if (migrating) {
          const previous = read(keys.previous);
          if (previous !== null && read(archive + ".previous") === null) write(archive + ".previous", previous);
        }
        if (valid) {
          if (read(keys.original) === null) write(keys.original, expected);
          write(keys.previous, expected);
        }
      }
      const raw = pending.raw;
      write(key, raw); // Commit point; no fallible writes after this line.
      expected = raw;
      const result = decode(raw);
      lastSavedAt = result._save.savedAt;
      pending = null;
      needsMigration = false;
      return result;
    }
    function recover() {
      dataGuard();
      check();
      // Never recover over a future version, including one written since load.
      if (expected !== null) { try { decode(expected); } catch (e) { if (e.code === "future") throw e; } }
      const state = backup();
      if (!state) throw fault("no-backup");
      return commit(state, "recover");
    }
    return { load, check, commit, recover, backup, get currentKey() { return key; },
      get needsMigration() { return needsMigration; },
      get pending() { return !!pending; }, get lastSavedAt() { return lastSavedAt; } };
  }
  function createLock(environment) {
    let database;
    return async function exclusive(fn) {
      let locks, indexedDB;
      try { locks = environment.locks; if (!locks) indexedDB = environment.indexedDB; }
      catch { throw fault("locking"); }
      if (locks) return locks.request(standardKeys.current, fn);
      // IndexedDB readwrite transactions serialize across tabs too. The callback
      // must stay synchronous: all game/localStorage work runs in this transaction.
      if (!indexedDB) throw fault("locking");
      database ||= new Promise((resolve, reject) => {
        const request = indexedDB.open("emberforge-save-lock", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("mutex");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(fault("locking"));
        request.onblocked = () => reject(fault("locking"));
      });
      let db;
      try { db = await database; } catch { database = null; throw fault("locking"); }
      return new Promise((resolve, reject) => {
        let value, error;
        const transaction = db.transaction("mutex", "readwrite");
        transaction.objectStore("mutex").get("turn").onsuccess = () => {
          try { value = fn(); } catch (e) { error = e; }
        };
        transaction.oncomplete = () => error ? reject(error) : resolve(value);
        transaction.onerror = transaction.onabort = () => reject(error || fault("locking"));
      });
    };
  }
  return { keys: standardKeys, decode, create, createLock, saveFormat, needsAttackSpeedMark };
})();
if (typeof module !== "undefined") module.exports = SaveStore;
