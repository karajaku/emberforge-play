"use strict";

// A kill pays its item in the same transaction that advances combat. The final
// boss also settles the map's clear rewards.
const MapRewards = (() => {
  const node = typeof module !== "undefined";
  const blades = node ? require("./blade-rules.js") : BladeRules;
  const outfit = node ? require("./regional-gear.js") : RegionalGear;
  const monsters = node ? require("./hunt-monsters.js") : HuntMonsters;
  const endgame = node ? require("./blade-endgame.js") : BladeEndgame;

  function grantEquipment(s, run, drop, gift, rng, receipt) {
    let item;
    if (drop.type === "outfit") {
      const result = outfit.reward(s, {
        rank: run.tier, encounterVersion: 1, affixRules: 1, dropRarity: drop.rarity,
      }, rng, true);
      item = result.outfitDrop;
      if (result.outfitSalvaged) receipt.overflow.push("착용 장비 보관함 가득 참 · 각인석 +1");
    } else {
      [item] = blades.rollGear(s, monsters.itemLevel(run.tier), null, rng, [drop.type], gift,
        100, true, receipt.overflow, {rarity: drop.rarity, monsterRules: true});
    }
    if (item) {
      const name = drop.type === "outfit" ? outfit.name(item) : blades.name(item);
      receipt.gear.push(blades.itemRarity(item).name + " · " + name);
    }
    return item;
  }

  function pickup(s, run, drop, rng) {
    const before=blades.state(s).ore;
    const receipt={gear:[],overflow:[]};
    const item=grantEquipment(s,run,drop,false,rng,receipt);
    if (!item) return {type:"ore",rarity:"normal",name:"각인석",count:s.bladeForge.ore-before};
    const result={type:drop.type,rarity:blades.itemRarity(item).key,name:receipt.gear[0],count:1};
    if (drop.type==="outfit") {
      result.kind=item.kind;
      result.icon="assets/outfit-atlas.webp";
    } else if (drop.type==="armor") result.icon="assets/armor.png";
    else {
      const kind=item.weaponKind;
      result.icon="assets/hunt/fp-blade"+(kind && kind!=="sword"?"-"+kind:"")+".webp";
    }
    return result;
  }

  function summary(pickups) {
    const gear=[], overflow=[];
    for(const item of pickups){
      if(item.type==="ore") overflow.push("보관함 가득 참 · 각인석 +"+item.count);
      else gear.push(item.name);
    }
    return {gear,overflow};
  }

  function credit(s, run, rng, time, {grantEmbers, bladePrizeGold, forestYield}) {
    if (run.phase !== "won") throw new Error("완주한 지도만 정산할 수 있습니다.");
    const forge = blades.state(s);
    const firstGift = run.tier === 1 && Math.max(forge.cleared, s.huntBest) === 0;
    // One provision buys a whole map. Pay materials against the entry, independently
    // of the number of enemies needed to summon the final boss.
    const receipt = {
      gold: bladePrizeGold(run.tier, time), ...summary(run.pickups || []), firstGift,
      ore: 1 + Number(rng() < .35), fiber: forestYield(run.tier),
      shards: Number(rng() < .65), seals: 1, charms: [0, 0, 0], embers: [],
    };
    if (rng() < .05) receipt.charms[monsters.weighted([60, 30, 10], rng)]++;
    forge.equipmentVersion = 1;
    if (firstGift) {
      for (const type of ["weapon", "armor", "outfit"]) grantEquipment(s, run, {type}, true, rng, receipt);
    }
    // Old runs without a pickup ledger sealed their rolls until a victory.
    if (!Array.isArray(run.pickups)) {
      for (const drop of run.loot) grantEquipment(s, run, drop, false, rng, receipt);
    }
    receipt.embers = grantEmbers(s, run.tier, rng).map(drop => drop.n);
    s.gold += receipt.gold;
    s.shards += receipt.shards;
    receipt.fiber = Math.min(receipt.fiber, Number.MAX_SAFE_INTEGER - s.forestFiber);
    s.forestFiber += receipt.fiber;
    receipt.charms.forEach((count, i) => { s.charms[i] += count; });
    forge.ore += receipt.ore;
    forge.seals += receipt.seals;
    forge.cleared = Math.max(forge.cleared, run.tier);
    s.huntBest = Math.max(s.huntBest, run.tier);
    s.monsterHunt ??= {version: 1};
    if (run.tier >= 60 && run.hero?.bladeId && run.hero?.armorId) {
      // Elder is the final boss of the earth map. Proof belongs to the equipment
      // used to enter, even if the player has selected a different loadout since.
      const proof = endgame.victory(s, {rank: 60, territoryRank: 60, encounterVersion: 1,
        bladeId: run.hero.bladeId, armorId: run.hero.armorId, bladeCombat: {style: run.hero.skill}});
      if (proof) receipt.bossProof = proof.replace(/^ · /, "");
    }
    const route = s.weapon.route;
    if (route?.trait === "edge" && s.huntNumber && route.hunt === s.huntNumber && route.progress === 0)
      route.progress = 1;
    return receipt;
  }
  return {credit,pickup,summary};
})();
if (typeof module !== "undefined") module.exports = MapRewards;
