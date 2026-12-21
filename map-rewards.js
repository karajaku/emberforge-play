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
  const dropTables = node ? require("./drop-tables.js") : DropTables;
  const awakening = node ? require("./gear-awakening.js") : GearAwakening;
  const salvage = node ? require("./salvage-rules.js") : Salvage;
  const equipment = node ? require("./equipment-balance.js") : EquipmentBalance;
  const copyStages = salvage.voucherStages;
  const copyVoucher = Object.freeze({type:"material", name:"원형 여분 교환권", icon:"base-copy", rarity:"rare", count:1});

  function validCopyWallet(wallet, cleared) {
    return !!wallet && typeof wallet === "object" && !Array.isArray(wallet) &&
      Object.keys(wallet).length === 3 && wallet.version === 1 && Array.isArray(wallet.earned) &&
      wallet.earned.length > 0 && wallet.earned.every((stage, i) =>
        copyStages.includes(stage) && stage <= cleared && (i === 0 || stage > wallet.earned[i - 1])) &&
      Number.isInteger(wallet.used) && wallet.used >= 0 && wallet.used <= wallet.earned.length;
  }

  function awardCopyVoucher(s, tier, receipt) {
    if (!copyStages.includes(tier) || tier <= Math.max(s.huntBest, s.bladeForge.cleared)) return;
    const wallet = s.baseCopies ??= {version:1, earned:[], used:0};
    if (wallet.earned.includes(tier)) return;
    wallet.earned.push(tier);
    receipt.clearPickups.push({...copyVoucher});
  }

  const copyBalance = s => s.baseCopies ? s.baseCopies.earned.length - s.baseCopies.used : 0;

  function copySource(s, id) {
    const forge = s.bladeForge, kit = forge?.outfit;
    if (typeof id !== "string") return null;
    const rack = {
      b:[forge, forge?.items, "serial", blades.rackCapacity],
      a:[forge, forge?.armors, "armorSerial", blades.rackCapacity],
      g:[kit, kit?.items, "serial", outfit.capacity],
    }[id[0]];
    if (!rack) return null;
    const [store, items, sequence, capacity] = rack;
    const item = items?.find(gear => gear.id === id);
    if (!item || !Number.isInteger(item.base) || item.base < 1 || !blades.bases[item.base] ||
        item.unique || item.recordId || item.journeyBlade || item.firstForestItem || item.firstJourneyEmpty) return null;
    const rank = 1 + (item.base - 1) * equipment.tuning.stagesPerBase;
    const preview = {base:item.base, rank, itemLevel:rank, level:0, grade:0, mods:[], affixVersion:1};
    if (id[0] === "g") Object.assign(preview, {kind:item.kind, element:item.element, mode:item.mode});
    else {
      preview.lootVersion = 1;
      if (id[0] === "a") preview.type = "armor";
      else {
        preview.weaponKind = item.weaponKind || "sword";
        // The copy gets the next rack number, which also determines its sword appearance.
        if (preview.weaponKind === "sword") preview.id = "b" + (store[sequence] + 1);
      }
    }
    return {store, items, sequence, capacity, preview};
  }

  function copyStatus(s, id) {
    const credits = copyBalance(s), source = copySource(s, id), preview = source?.preview ?? null;
    let reason = "";
    if (!source) reason = "교환할 가방 장비를 선택하세요.";
    else if (s.affixWallet?.pending) reason = "대장간에서 새길 카드를 먼저 선택하세요.";
    else if (credits < 1) reason = "원형 여분 교환권이 없습니다.";
    else if (source.items.length >= source.capacity) reason = "해당 장비 보관함이 가득 찼습니다.";
    else if (!Number.isSafeInteger(source.store[source.sequence] + 1)) reason = "장비 번호의 한도에 도달했습니다.";
    const token = reason ? null : JSON.stringify([s._save?.generation || s.hunting.id, id,
      s.baseCopies.earned, s.baseCopies.used, preview]);
    return {credits, id, token, reason, preview};
  }

  function exchangeCopy(s, {id, token} = {}) {
    const quote = copyStatus(s, id);
    if (quote.reason || token !== quote.token)
      return {ok:false, message:quote.reason || "교환 견적이 바뀌었습니다. 장비를 다시 확인하세요."};
    const {store, items, sequence, preview} = copySource(s, id);
    const serial = store[sequence] + 1, itemId = id[0] + serial;
    const name = id[0] === "g" ? outfit.name(preview) : blades.name(preview);
    items.push({...preview, id:itemId});
    store[sequence] = serial;
    s.baseCopies.used++;
    return {ok:true, id, itemId, message:`${name} 여분을 받았습니다.`};
  }

  const baseCopySupply = {stages:copyStages, voucher:copyVoucher, valid:validCopyWallet,
    balance:copyBalance, status:copyStatus, exchange:exchangeCopy};
  // GD1: the material and kind values of a map's rolls come from the drop revision it sealed (run.drops; a map without the mark,
  // every map of version 12 or older and the first journey's, reads revision 1). Weighted lists in the code's order.
  const charmWeights = p => [p["charm.kindWeights"].spirit, p["charm.kindWeights"].smith, p["charm.kindWeights"].god];
  const emberChance = (p, tier) => p["clear.ember"][tier % 5 === 0 ? "fifth" : "normal"];

  // Keep the original generic sword names on receipts sealed with the older drop tables.
  function receiptName(item, type, run) {
    if (type === "outfit") return outfit.name(item);
    return blades.name(run && (run.drops ?? 1) < 3 && blades.swordFamily(item) ? {...item, id:null} : item);
  }
  function describe(item, type, run) {
    const result={type,grade:item.grade,rarity:blades.itemRarity(item).key,
      name:blades.itemRarity(item).name+" · "+receiptName(item,type,run),count:1};
    if (item.itemLevel !== undefined) result.itemLevel = item.itemLevel;
    if (Number.isInteger(item.base)) result.base = item.base;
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
    // run.salvage: the spare slots and the automatic setting (salvage-rules.js incoming). A gift and a boss's gear are kept.
    const incoming = run.salvage === 1 ? [] : undefined, keep = gift || run.stage === "boss";
    let item;
    if (drop.type === "outfit") {
      const result = outfit.reward(s, {
        rank: run.tier, encounterVersion: 1, affixRules: 1, dropRarity: drop.rarity,
        itemLevelRules: run.itemLevelRules, drops: dropTables.forRun(run), incoming, keep,
      }, rng, true);
      item = result.outfitDrop;
      if (result.outfitSalvaged) receipt.overflow.push("착용 장비 보관함 가득 참 · 각인석 +1");
    } else {
      [item] = blades.rollGear(s, monsters.itemLevel(run.tier), null, rng, [drop.type], gift,
        100, true, receipt.overflow, {rarity: drop.rarity, monsterRules: true,
          itemLevel: run.itemLevelRules === 1 ? run.tier : undefined, drops: dropTables.forRun(run), awakeningDrops: awakening.sealOf(run), incoming, keep});
    }
    if (incoming?.length) {
      const row = takenApart(incoming[0], drop);
      receipt.taken = row;
      receipt.clearPickups?.push(row);
      return undefined;
    }
    if (item) {
      const name = receiptName(item,drop.type,run);
      receipt.gear.push(blades.itemRarity(item).name + " · " + name);
      receipt.clearPickups?.push(describe(item,drop.type,run));
    }
    else if(blades.state(s).ore>oreBefore)receipt.clearPickups?.push({type:"ore",rarity:"normal",name:"각인석",count:blades.state(s).ore-oreBefore});
    return item;
  }

  // One piece taken apart as it arrived, kept as one row of the hunt's record (plan §6).
  const takenApart = ({type, why, stones, ore, rarity, name}, drop) => stones ?
    {type:"stone", count:stones, ore, from:type, rarity:drop.rarity ?? rarity, why, name} :
    {type:"ore", rarity:"normal", name:"각인석", count:ore};

  function pickup(s, run, drop, rng) {
    const before=blades.state(s).ore;
    const receipt={gear:[],overflow:[]};
    const item=grantEquipment(s,run,drop,false,rng,receipt);
    if (receipt.taken) return receipt.taken;
    if (!item) return {type:"ore",rarity:"normal",name:"각인석",count:s.bladeForge.ore-before};
    return describe(item,drop.type,run);
  }

  // Active runs still record the roll's bucket so earlier builds can read the same hunt.
  function sealPickup(item, drop) {
    if (drop.rarity !== "magic" || item.rarity !== "rare") return item;
    return {...item, rarity:"magic", name:item.name.replace(/^레어 · /, "매직 · "), rareByLines:1};
  }

  function displayPickup(item) {
    if (item.rareByLines !== 1) return item;
    const {rareByLines, ...display} = item;
    return {...display, rarity:"rare", name:item.name.replace(/^매직 · /, "레어 · ")};
  }

  function summary(pickups) {
    const gear=[], overflow=[];
    for(const item of pickups){
      if(item.type==="stone") overflow.push((item.why==="auto"?"자동 분해":"보관함 가득 참")+" · 각성석 +"+item.count+" · 각인석 +"+item.ore);
      else if(item.type==="ore") overflow.push("보관함 가득 참 · 각인석 +"+item.count);
      else gear.push(displayPickup(item).name);
    }
    return {gear,overflow};
  }

  function credit(s, run, rng, time, {grantEmbers, bladePrizeGold, forestYield}) {
    if (run.phase !== "won") throw new Error("완주한 지도만 정산할 수 있습니다.");
    const forge = blades.state(s);
    const firstGift = run.tier === 1 && Math.max(forge.cleared, s.huntBest) === 0, legacy = dropTables.legacy();
    // One provision buys a whole map. Pay materials against the entry, independently
    // of the number of enemies needed to summon the final boss.
    const receipt = {
      gold: run.delivery?.budget ?? bladePrizeGold(run.tier, time), ...summary(run.pickups || []), firstGift, clearPickups:[],
      ore: 1 + Number(rng() < .35), fiber: forestYield(run.tier),
      shards: Number(rng() < legacy["clear.shards"]), seals: 1, charms: [0, 0, 0], embers: [],
    };
    // An old map's clear (version 12 or older, no new entry): revision 1. The ore's .35 stays in the code (gd1-plan §6.3).
    if (rng() < legacy["clear.charm"]) receipt.charms[monsters.weighted(charmWeights(legacy), rng)]++;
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
  // BC1 (docs/tutorial-guide/plan-boss.md §5.2): what an old clear paid in materials, as the dice of one regular kill of a
  // version 13 pack. Each material falls with odds (its mean count per old clear) / N(t), N(t) sealed on the map. The roll
  // uses the command's random stream and goes straight into the wallets; it is never written to run.loot or run.pickups
  // (those pair one to one with the gear rolls). A retried save writes the same candidate, so it is not rolled twice.
  // GD1: the means (clear.ore, clear.shards, clear.seals, clear.charm, clear.fiber, clear.ember) and the kind weights are the
  // sealed drop revision's.
  const charmNames = ["정령의 가호","대장장이의 가호","신의 가호"], charmIcons = ["spirit","smith","god"];
  function fieldDrops(s, run, rng, {ensureWallet}) {
    const n = run.threat.fieldCount, forge = blades.state(s), items = [], p = dropTables.forRun(run);
    const material = (name, icon, rarity) => items.push({type:"material", name, icon, rarity, count:1});
    if (rng() < p["clear.ore"] / n && forge.ore < Number.MAX_SAFE_INTEGER) { forge.ore++; material("각인석", "ore", "normal"); }
    if (rng() < dropTables.fiber(p, run.tier) / n && s.forestFiber < Number.MAX_SAFE_INTEGER) { s.forestFiber++; material("숲결 섬유", "fiber", "normal"); }
    if (rng() < p["clear.shards"] / n && s.shards < Number.MAX_SAFE_INTEGER) { s.shards++; material("별의 파편", "shards", "rare"); }
    if (rng() < p["clear.seals"] / n && forge.seals < Number.MAX_SAFE_INTEGER) { forge.seals++; material("우두머리 인장", "seal", "rare"); }
    if (rng() < p["clear.charm"] / n) {
      const i = monsters.weighted(charmWeights(p), rng);
      if (s.charms[i] < Number.MAX_SAFE_INTEGER) { s.charms[i]++; material(charmNames[i], charmIcons[i], "rare"); }
    }
    // The repeating ember of an old map (clear.ember: normal, fifth on every fifth stage), with the ember kind weights.
    if (rng() < emberChance(p, run.tier) / n) {
      const i = monsters.weighted(p["ember.kindWeights"], rng), wallet = ensureWallet(s);
      if (wallet.counts[i] < Number.MAX_SAFE_INTEGER) { wallet.counts[i]++; items.push(ember(i + 1)); }
    }
    return items;
  }
  // v3.7 §5.7.1: the first win's share of one material, β × M — the whole part, and one more with the odds of the rest
  // (the mean is exactly β × M).
  const shareCount = (mean, rng) => { const whole = Math.floor(mean), rest = mean - whole; return whole + (rest > 0 && rng() < rest ? 1 : 0); };
  function firstMaterials(s, run, rng, {ensureWallet}) {
    const share = run.threat.firstShare, forge = blades.state(s), items = [], p = dropTables.forRun(run);
    const room = (held, n) => Math.min(n, Number.MAX_SAFE_INTEGER - held);
    const material = (name, icon, rarity, count) => { if (count) items.push({type:"material", name, icon, rarity, count}); return count; };
    forge.ore += material("각인석", "ore", "normal", room(forge.ore, shareCount(share * p["clear.ore"], rng)));
    s.forestFiber += material("숲결 섬유", "fiber", "normal", room(s.forestFiber, shareCount(share * dropTables.fiber(p, run.tier), rng)));
    s.shards += material("별의 파편", "shards", "rare", room(s.shards, shareCount(share * p["clear.shards"], rng)));
    forge.seals += material("우두머리 인장", "seal", "rare", room(forge.seals, shareCount(share * p["clear.seals"], rng)));
    for (let n = shareCount(share * p["clear.charm"], rng); n > 0; n--) {
      const i = monsters.weighted(charmWeights(p), rng);
      if (s.charms[i] < Number.MAX_SAFE_INTEGER) { s.charms[i]++; material(charmNames[i], charmIcons[i], "rare", 1); }
    }
    for (let n = shareCount(share * emberChance(p, run.tier), rng); n > 0; n--) {
      const i = monsters.weighted(p["ember.kindWeights"], rng), wallet = ensureWallet(s);
      if (wallet.counts[i] < Number.MAX_SAFE_INTEGER) { wallet.counts[i]++; items.push(ember(i + 1)); }
    }
    return items;
  }
  // The stage boss fell (version 13). A first win pays the sealed share once: the gold β × W(t), the stage's milestone
  // ember, on stage 1 the three first-gift pieces, and (v3.7 §5.7.1, a map that sealed firstShare) β of an old clear's
  // materials from the same table the pack's dice read. Every win records the stage as cleared and, from stage 60 on,
  // marks that boss's proof. The ascension seal (v3.7 §5.7.2): one on the stage's first win; on a win over a stage already
  // cleared, one with the sealed odds sealChance (a map that sealed none pays one every win, as before).
  function bossCredit(s, run, rng, {grantEmbers, ensureWallet, guideCovers}) {
    if (run.phase !== "won" || run.stage !== "boss") throw new Error("이긴 보스 도전만 정산할 수 있습니다.");
    const forge = blades.state(s), first = run.first === 1;
    const receipt = {gold:0, ...summary(run.pickups || []), firstGift:false, clearPickups:[], embers:[]};
    forge.equipmentVersion = 1;
    if (first) {
      receipt.gold = run.delivery.budget;
      s.gold += receipt.gold;
      if (receipt.gold) receipt.clearPickups.push({type:"gold", rarity:"normal", name:"골드", count:receipt.gold, icon:"coins"});
      receipt.firstGift = run.tier === 1 && Math.max(forge.cleared, s.huntBest) === 0;
      if (receipt.firstGift) for (const type of ["weapon", "armor", "outfit"]) {
        const entry = type !== "outfit" ? s.mainEntry : null;
        // GA1 plan §5.4: a main-entry save's first weapon and chest are the board's guides' to give (received or not
        // yet), whenever the guide data hands that slot over. An older save that already took the piece skips it too.
        if (entry && (Object.hasOwn(entry, type) || guideCovers?.(type))) continue;
        const item = grantEquipment(s, run, {type}, true, rng, receipt);
        if (entry) entry[type] = item?.id ?? null;
      }
      const clearEmbers = grantEmbers(s, run.tier, rng, []);
      receipt.embers = clearEmbers.map(drop => drop.n);
      receipt.clearPickups.push(...clearEmbers.map(drop => ember(drop.n)));
      // Rolled after everything the first win already rolled, with this command's stream; straight into the wallets.
      if (run.threat.firstShare !== undefined) receipt.clearPickups.push(...firstMaterials(s, run, rng, {ensureWallet}));
      if (run.firstStones === undefined) awardCopyVoucher(s, run.tier, receipt);
      else {
        const count = salvage.payFirst(s, run);
        if (count) receipt.clearPickups.push({type:"material", name:"각성석", icon:"stone", rarity:"rare", count});
      }
    }
    forge.cleared = Math.max(forge.cleared, run.tier);
    s.huntBest = Math.max(s.huntBest, run.tier);
    s.monsterHunt ??= {version: 1};
    if (run.tier >= 60 && run.hero?.bladeId && run.hero?.armorId) {
      const seal = first || run.threat.sealChance === undefined || rng() < run.threat.sealChance;
      const proof = endgame.stageVictory(s, {tier: run.tier, bladeId: run.hero.bladeId, armorId: run.hero.armorId, style: run.hero.skill, seal});
      if (proof) {
        receipt.bossProof = proof.replace(/^ · /, "");
        receipt.clearPickups.push({type:"material", name:receipt.bossProof, icon:"proof", rarity:"unique", count:1});
      }
    }
    const route = s.weapon.route;
    if (route?.trait === "edge" && s.huntNumber && route.hunt === s.huntNumber && route.progress === 0) route.progress = 1;
    return receipt;
  }
  // BC1 v3.11 §5.8.6-5 (PD pd-review-gauge-measure.md (나)): what a stage boss's first win handed over, for the result to show
  // again — the materials by kind, the embers by kind, a display score for each piece of gear and the ore of pieces taken apart
  // because a rack was full. Read from what the command paid (the boss's own pickups and the settlement's list); nothing is rolled.
  const spoilIcons = {ore:"ore", fiber:"fiber", shards:"shards", seal:"seals"};
  function spoils(pickups, clearPickups, score) {
    const materials = {ore:0, fiber:0, shards:0, seals:0, charms:[0,0,0]}, embers = Array(10).fill(0), gear = [];
    let salvaged = 0, baseCopyVoucher = 0, stones = 0;
    for (const it of [...pickups, ...clearPickups]) {
      if (it.type === "ore") salvaged += it.count;
      else if (it.type === "ember") embers[it.n - 1] += it.count;
      else if (it.type === "material") {
        if (spoilIcons[it.icon]) materials[spoilIcons[it.icon]] += it.count;
        else if (charmIcons.includes(it.icon)) materials.charms[charmIcons.indexOf(it.icon)] += it.count;
        else if (it.icon === copyVoucher.icon) baseCopyVoucher += it.count;
        else if (it.icon === "stone") stones += it.count;
      } else if (it.type === "weapon" || it.type === "armor" || it.type === "outfit") gear.push(score(displayPickup(it)));
    }
    return {materials, embers, gear, salvaged, ...(baseCopyVoucher ? {baseCopyVoucher} : {}), ...(stones ? {stones} : {})};
  }
  // The most a first win can hand over at a share of the clear's materials (floor + one for the fraction); the embers add the
  // four milestone embers a late first clear may still owe. GD1 §4.3: the means are the largest of every drop revision (they
  // are never removed, so the cap never falls under spoils recorded on an earlier revision).
  function spoilsMax(tier, share) {
    const most = mean => Math.floor(share * mean) + 1, top = key => dropTables.maxOver(key);
    return {ore:most(top("clear.ore")), fiber:most(dropTables.maxOver("clear.fiber", tier)), shards:most(top("clear.shards")), seals:most(top("clear.seals")),
      charms:most(top("clear.charm")), embers:most(dropTables.maxOver("clear.ember", tier % 5 === 0 ? "fifth" : "normal")) + 4};
  }
  return {credit,pickup,sealPickup,displayPickup,summary,ember,describe,grantEquipment,fieldDrops,bossCredit,spoils,spoilsMax,baseCopySupply};
})();
if (typeof module !== "undefined") module.exports = MapRewards;
