"use strict";

// A kill pays its item in the same transaction that advances combat. The final
// boss also settles the map's clear rewards.
const MapRewards = (() => {
  const node = typeof module !== "undefined";
  const blades = node ? require("./blade-rules.js") : BladeRules;
  const outfit = node ? require("./regional-gear.js") : RegionalGear;
  const monsters = node ? require("./hunt-monsters.js") : HuntMonsters;
  const endgame = node ? require("./blade-endgame.js") : BladeEndgame;
  const affixes = node ? require("./affix-craft.js") : AffixCraft;

  function describe(item, type) {
    const result={type,grade:item.grade,rarity:blades.itemRarity(item).key,
      name:blades.itemRarity(item).name+" · "+(type==="outfit"?outfit.name(item):blades.name(item)),count:1};
    if (item.itemLevel !== undefined) result.itemLevel = item.itemLevel;
    // RL2: a display reference to the owned item. Older builds ignore the extra key.
    if (typeof item.id === "string" && /^[abg][1-9]\d*$/.test(item.id)) result.itemId = item.id;
    if(type==="outfit") {result.kind=item.kind;result.icon="assets/outfit-atlas.webp";}
    else if(type==="armor")result.icon="assets/armor.png";
    else result.icon="assets/hunt/fp-blade"+(item.weaponKind && item.weaponKind!=="sword"?"-"+item.weaponKind:"")+".webp";
    return result;
  }
  const ember = n => ({type:"ember",n,rarity:monsters.emberRarity(n).key,name:affixes.currency[n-1],count:1});

  function grantEquipment(s, run, drop, gift, rng, receipt) {
    const oreBefore=blades.state(s).ore;
    let item;
    if (drop.type === "outfit") {
      const result = outfit.reward(s, {
        rank: run.tier, encounterVersion: 1, affixRules: 1, dropRarity: drop.rarity,
        itemLevelRules: run.itemLevelRules,
      }, rng, true);
      item = result.outfitDrop;
      if (result.outfitSalvaged) receipt.overflow.push("착용 장비 보관함 가득 참 · 각인석 +1");
    } else {
      [item] = blades.rollGear(s, monsters.itemLevel(run.tier), null, rng, [drop.type], gift,
        100, true, receipt.overflow, {rarity: drop.rarity, monsterRules: true,
          itemLevel: run.itemLevelRules === 1 ? run.tier : undefined});
    }
    if (item) {
      const name = drop.type === "outfit" ? outfit.name(item) : blades.name(item);
      receipt.gear.push(blades.itemRarity(item).name + " · " + name);
      receipt.clearPickups?.push(describe(item,drop.type));
    }
    else if(blades.state(s).ore>oreBefore)receipt.clearPickups?.push({type:"ore",rarity:"normal",name:"각인석",count:blades.state(s).ore-oreBefore});
    return item;
  }

  function pickup(s, run, drop, rng) {
    const before=blades.state(s).ore;
    const receipt={gear:[],overflow:[]};
    const item=grantEquipment(s,run,drop,false,rng,receipt);
    if (!item) return {type:"ore",rarity:"normal",name:"각인석",count:s.bladeForge.ore-before};
    return describe(item,drop.type);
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
      gold: run.delivery?.budget ?? bladePrizeGold(run.tier, time), ...summary(run.pickups || []), firstGift, clearPickups:[],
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
    const clearEmbers=grantEmbers(s,run.tier,rng,run.delivery?[]:undefined);
    receipt.embers = [...(run.delivery?.emberPaid?[run.delivery.emberN]:[]),...clearEmbers.map(drop=>drop.n)];
    receipt.clearPickups.push(...clearEmbers.map(drop=>ember(drop.n)));
    const remainingGold=receipt.gold-(run.delivery?.paid || 0);
    s.gold += remainingGold;
    if(remainingGold)receipt.clearPickups.push({type:"gold",rarity:"normal",name:"골드",count:remainingGold,icon:"coins"});
    s.shards += receipt.shards;
    receipt.fiber = Math.min(receipt.fiber, Number.MAX_SAFE_INTEGER - s.forestFiber);
    s.forestFiber += receipt.fiber;
    receipt.charms.forEach((count, i) => { s.charms[i] += count; });
    forge.ore += receipt.ore;
    forge.seals += receipt.seals;
    for(const [key,name,icon,rarity] of [["ore","각인석","ore","normal"],["fiber","숲결 섬유","fiber","normal"],["shards","별의 파편","shards","rare"],["seals","우두머리 인장","seal","rare"]])
      if(receipt[key])receipt.clearPickups.push({type:"material",name,icon,rarity,count:receipt[key]});
    receipt.charms.forEach((n,i)=>{if(n)receipt.clearPickups.push({type:"material",name:["정령의 가호","대장장이의 가호","신의 가호"][i],icon:["spirit","smith","god"][i],rarity:"rare",count:n});});
    forge.cleared = Math.max(forge.cleared, run.tier);
    s.huntBest = Math.max(s.huntBest, run.tier);
    s.monsterHunt ??= {version: 1};
    if (run.tier >= 60 && run.hero?.bladeId && run.hero?.armorId) {
      // Elder is the final boss of the earth map. Proof belongs to the equipment
      // used to enter, even if the player has selected a different loadout since.
      const proof = endgame.victory(s, {rank: 60, territoryRank: 60, encounterVersion: 1,
        bladeId: run.hero.bladeId, armorId: run.hero.armorId, bladeCombat: {style: run.hero.skill}});
      if (proof) receipt.bossProof = proof.replace(/^ · /, "");
      if(proof)receipt.clearPickups.push({type:"material",name:receipt.bossProof,icon:"proof",rarity:"unique",count:1});
    }
    const route = s.weapon.route;
    if (route?.trait === "edge" && s.huntNumber && route.hunt === s.huntNumber && route.progress === 0)
      route.progress = 1;
    return receipt;
  }
  return {credit,pickup,summary,ember,describe};
})();
if (typeof module !== "undefined") module.exports = MapRewards;
