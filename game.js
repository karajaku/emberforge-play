"use strict";
const Game = (() => {
  const economy = typeof module !== "undefined" ? require("./enhancement-economy.js") : EnhancementEconomy;
  const endgame = typeof module !== "undefined" ? require("./blade-endgame.js") : BladeEndgame;
  const blades = typeof module !== "undefined" ? require("./blade-rules.js") : BladeRules;
  const firstJourney = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  const outfit = typeof module !== "undefined" ? require("./regional-gear.js") : RegionalGear;
  const createForge = typeof module !== "undefined" ? require("./forge-item-rules.js") : createForgeItems;
  const journey = typeof module !== "undefined" ? require("./journey-rules.js") : JourneyRules;
  const story = typeof module !== "undefined" ? require("./charcoal-story.js") : CharcoalStory;
  const craft = typeof module !== "undefined" ? require("./swordcraft.js") : Swordcraft;
  const forgeItems = createForge(blades, outfit, craft, price, (...args) => compareGear(...args));
  const awakeningRules = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
  const awakening = awakeningRules.bind(blades);
  const salvage = typeof module !== "undefined" ? require("./salvage-rules.js") : Salvage;
  // Every enhancement entry point ends a destroy through the same removal, hand-over and reference move.
  blades.setDestroyFinisher(forgeItems.destroy);
  const finale = typeof module !== "undefined" ? require("./breakthrough.js") : Breakthrough;
  const dice = typeof module !== "undefined" ? require("./dice-combat.js") : DiceCombat;
  const power = typeof module !== "undefined" ? require("./combat-power.js") : CombatPower;
  const asc = typeof module !== "undefined" ? require("./attack-speed-combat.js") : AttackSpeedCombat;
  const trail = typeof module !== "undefined" ? require("./hunt-trail.js") : HuntTrail;
  const monsters = typeof module !== "undefined" ? require("./hunt-monsters.js") : HuntMonsters;
  const explore = typeof module !== "undefined" ? require("./exploration-rules.js") : ExplorationRules;
  const shop = typeof module !== "undefined" ? require("./relic-shop.js") : RelicShop;
  const compare = typeof module !== "undefined" ? require("./gear-comparison.js") : createGearComparison;
  const affixes=typeof module!=="undefined"?require("./affix-craft.js"):AffixCraft;
  const dropTables=typeof module!=="undefined"?require("./drop-tables.js"):DropTables;
  const makeAffixForge=typeof module!=="undefined"?require("./affix-forge.js"):createAffixForge;
  const af=makeAffixForge({rules:affixes,blades,outfit,forgeItems,journeyForge,name,pay:payForgeFee,weaponAttack,recordGearRetired});
  const makeEssence = typeof module !== "undefined" ? require("./essence.js") : createEssence;
  const essence = makeEssence(af, affixes);
  const compareGear = compare({blades, outfit, endgame, craft, dice, stats, battleWeapon:af.battleWeapon});
  const grades = blades.baseGradeNames;
  const live = typeof module !== "undefined" ? require("./live-data.js") : LiveData;
  const mapRules = typeof module !== "undefined" ? require("./hunting-map.js") : HuntingMap;
  const mapBalance = typeof module !== "undefined" ? require("./map-balance.js") : MapBalance;
  const mapEquations = typeof module !== "undefined" ? require("./map-equations.js") : MapEquations;
  const modeBalance = typeof module !== "undefined" ? require("./mode-balance.js") : ModeBalance;
  const modeEquations = typeof module !== "undefined" ? require("./mode-equations.js") : ModeEquations;
  const heroUnits = typeof module !== "undefined" ? require("./hero-units.js") : HeroUnits;
  const heroLevel = typeof module !== "undefined" ? require("./hero-level.js") : HeroLevel;
  const affixCombat = typeof module !== "undefined" ? require("./affix-combat.js") : AffixCombat;
  const profileRules = typeof module !== "undefined" ? require("./profile-rules.js") : ProfileRules;
  const equipmentBalance = typeof module !== "undefined" ? require("./equipment-balance.js") : EquipmentBalance;
  const monsterGold = typeof module !== "undefined" ? require("./monster-gold-equations.js") : MonsterGoldEquations;
  const mapRewards = typeof module !== "undefined" ? require("./map-rewards.js") : MapRewards;
  const skillLoadout = typeof module !== "undefined" ? require("./skill-loadout.js") : SkillLoadout;
  const skillDraw = typeof module !== "undefined" ? require("./skill-draw.js") : SkillDraw;
  const equipmentDraw = typeof module !== "undefined" ? require("./equipment-draw.js") : EquipmentDraw;
  const diamond = typeof module !== "undefined" ? require("./diamond.js") : Diamond;
  const guideEngine = typeof module !== "undefined" ? require("./guide-engine.js") : GuideEngine;
  const bagReceipts = typeof module !== "undefined" ? require("./hunt-bag.js") : HuntBag;
  const expeditions = typeof module !== "undefined" ? require("./map-expedition.js") : MapExpedition;
  // No caller in web/ since map entries stopped using food (tutorial-guide plan §3.4): the map rules are always told
  // "no food". Kept exported for the tests that pin that the supply discovery cannot give food back.
  // BC1 §9 (G4): with the stage rules live there is no food — no refill, none handed out, no old forest hunt (the designated
  // boss retry included: bosses of stage 60 and up pay the ascension seals). The save fields stay and are only never written.
  // One switch with the stage rules, so the published path keeps its food until the rules are published.
  const foodRetired = () => mapRules.stageAdmissible();
  // The browser publishes the retirement. Historical rule fixtures can opt in explicitly.
  let recordGearRetirementEnabled = typeof module === "undefined";
  function recordGearRetired(s) {
    return recordGearRetirementEnabled || !!s?.recordGearRetirement;
  }
  const mapFoodAvailable = s => explore.foodPossible(s.hunting?.exploration,s.hunting?.free,hunting.cap);
  function huntBag(s, legacy = false) {
    const bag=bagReceipts.read(s,legacy), run=s.mapHunt?.run;
    if (!legacy && run?.firstJourney==="field" && firstJourney.growing(s) && run.kills===s.firstJourney.kills) {
      const item=firstJourney.growthGearReceipt(s,blades);
      if (item) bag.items.push(item);
    }
    return bag;
  }
  function huntGoldTally(s, legacy = false) {
    if (legacy) {
      if (s.hunt || bagReceipts.retreat(s)) return {amount:0,partial:false};
      const last=s.lastHunt;
      if (!last) return null;
      if (last.claimedGold !== undefined) return {amount:last.claimedGold,partial:false};
      // Discoveries with a receiptId credit the chest in the same action.
      if (last.receiptId) return {amount:last.reward,partial:false};
      if (!last.chestId || s.chests.some(c=>c.id===last.chestId)) return {amount:0,partial:false};
      if (s.lastChest?.source==='forest' && s.lastChest.id===last.chestId) return {amount:s.lastChest.gold,partial:false};
      return {amount:0,partial:true};
    }
    const {run,last}=expeditions.status(s);
    if (run) return {amount:(run.delivery?.paid||0)+(run.supplyGold||0)+(run.chestGold||0),partial:!!run.chests && run.chestGold===undefined};
    if (!last) return null;
    return {amount:last.gold+(last.supplyGold||0)+(last.chestGold||0),partial:last.bossWins>=2 && last.chestGold===undefined};
  }
  // opts (HL1 §5.2.3): {armorRule, heroLevel}. A map seals the level-free hero (heroLevel BASE) and its health
  // parts; HeroLevel.applyMap puts the level on it. The default is the current level on armour rule 2.
  function mapSnapshot(s, opts = {}) {
    const worn = af.battleWeapon(s), bare = worn.firstJourneyEmpty;
    // First-forest bare-hand to wood damage ratio on the shared strike resolver.
    const item = bare ? {...worn,weaponKind:"dagger",boundAttack:Math.round(blades.attack(worn)*10/14)} : worn;
    const {lifeParts, ...st} = blades.skills(s, item, undefined, undefined, undefined, false, true, {...opts, parts:true});
    if (bare) {st.opening=0;st.passesBlocks=false;}
    const kind = item.weaponKind || "sword";
    const haste = st.mods.haste || 0, lowHaste = st.affix?.applied.SN105 || 0;
    // FJ02, the first craft's pace card (docs/first-craft-cards/plan.md §4.2): the interval over 1 + X/100, past the haste cap.
    const beat = h => asc.journeyInterval(asc.mapTiming(kind, h).interval, st);
    return { kind, skill: st.style, bladeId:item.id, armorId:blades.currentArmor(s).id,
      hp: st.hp, attack: st.attack, minDamage: st.minDamage,
      maxDamage: st.maxDamage, defense: st.defense, critChance: st.critChance, haste,
      intervalMs: beat(haste),
      ...(lowHaste ? {lowHpIntervalMs:beat(haste + lowHaste)} : {}),
      bladeCombat: st, fieldKit: outfit.build(s), ...(lifeParts ? {lifeParts} : {}) };
  }
  // The hero a map entry builds from the worn gear, before any stage condition (docs/profile/plan.md §4.3): the sealed
  // level-free snapshot, the map's units, then the level and the picks. The character sheet and the profile both read it.
  function entryHero(s, level, counts) {
    const revision = mapRules.revisionFor(mapRules.levelVersion), units = api.mapEquations.units(revision);
    const {lifeParts, ...snapshot} = mapSnapshot(s, {armorRule:2, heroLevel:heroLevel.BASE});
    return heroLevel.applyMap(mapRules.unitHero(snapshot, revision), lifeParts, level, counts, units);
  }
  // The profile's number (docs/profile/plan.md §4): the worn gear and the level now, never the run's own hero, no stage.
  // null when it cannot be computed; never stored.
  function profilePower(s) {
    try {
      const run = api.mapStatus(s).run, lv = (run && mapRules.levelOf(run)) || (heroLevel.valid(s.heroLevel) ? s.heroLevel : heroLevel.fresh());
      const units = api.mapEquations.units(mapRules.revisionFor(mapRules.levelVersion)), hero = entryHero(s, lv.level, lv.counts);
      const deps = {combat:asc, affix:affixCombat};
      return {power:profileRules.power(hero, units, deps), capped:profileRules.guardCapped(hero, units, deps), hero, units, deps};
    } catch (error) { return {power:null, capped:false, hero:null, units:null, deps:null}; }
  }

  // Keep the admission stage, the item generation level and the reward source separate.
  function huntDropMeta(h) {
    return {encounterVersion:1,encounters:h.encounters.map(e=>({...e})),escapedWaves:[...h.escapedWaves],
      bonusEncounter:h.bonusEncounter,...(h.challenge!==undefined?{challenge:h.challenge}:{}),sourceStage:h.rank,entryId:h.id,
      ...(h.itemLevelRules===1?{itemLevelRules:1}:{})};
  }
  function emptyWave(wave) {
    return {wave,gearDrops:[],outfitDrops:[],emberDrops:[],materials:[]};
  }
  function grantHuntItem(s,h,type,rarity,source,gift,rng,row,pickups) {
    const forge=blades.state(s), oreBefore=forge.ore;
    let item, name, icon;
    if (type==="outfit") {
      const result=outfit.reward(s,{...h,dropRarity:rarity,dropSource:source},rng,true);
      item=result.outfitDrop;
      if (item) { row.outfitDrops.push(item); name=outfit.name(item); icon=item.kind; }
      else if (result.outfitSalvaged) row.materials.push("착용 장비 보관함 가득 참 · 각인석 +1");
    } else {
      [item]=blades.rollGear(s,monsters.itemLevel(h.rank),null,rng,[type],gift,100,true,row.materials,{rarity,source,monsterRules:true,
        itemLevel:h.itemLevelRules === 1 ? h.rank : undefined});
      if (item) { row.gearDrops.push(item); name=blades.name(item); icon=type==="armor"?"cuirass":"blade-"+(item.weaponKind||"sword"); }
    }
    if (item) pickups.push({type:"gear",grade:item.grade,rarity:blades.itemRarity(item).key,name,count:1,icon,
      ...(item.itemLevel!==undefined?{itemLevel:item.itemLevel}:{})});
    else if (forge.ore>oreBefore) pickups.push({type:"material",rarity:"normal",name:"자동 분해 · 각인석",count:forge.ore-oreBefore,icon:"ore"});
  }

  function confirmedWaves(h) {
    return h.wave+Number(h.ended==="enemy" || h.ended==="escape" || h.enemyHp===0);
  }
  function validChallengeKillLoot(h,validReceipt=()=>true) {
    if (!h?.killLoot) return h?.killLoot===undefined;
    const {version,rows}=h.killLoot;
    if (h.encounterVersion!==1 || version!==1 || !Array.isArray(rows) || !Array.isArray(h.encounters) ||
        !Array.isArray(h.escapedWaves) || rows.length!==confirmedWaves(h) || rows.length>h.encounters.length) return false;
    const itemIds=new Set();
    return rows.every((r,i)=>{
      if (h.escapedWaves.includes(i)) return r===null;
      if (!r || r.wave!==i || !Array.isArray(r.gearDrops) || !Array.isArray(r.outfitDrops) ||
          r.gearDrops.length+r.outfitDrops.length>1 || !Array.isArray(r.emberDrops) || r.emberDrops.length>1 ||
          !Array.isArray(r.materials) || r.materials.length>10 || !r.materials.every(x=>typeof x==="string" && x.length<180)) return false;
      if (![...r.gearDrops,...r.outfitDrops,...r.emberDrops].every(x=>x && x.sourceWave===i &&
          x.sourceStage===h.rank && (x.entryId===undefined || x.entryId===h.id))) return false;
      for (const item of [...r.gearDrops,...r.outfitDrops]) {
        if (itemIds.has(item.id)) return false;
        itemIds.add(item.id);
      }
      if (r.emberDrops.some(d=>d.source!=="hunt")) return false;
      return validReceipt({...huntDropMeta(h),gearDrops:r.gearDrops,outfitDrops:r.outfitDrops,
        materialPrize:r.materials.join(" · "),...(r.emberDrops.length?{emberDrops:r.emberDrops}:{})});
    });
  }
  function payConfirmedHuntKills(s,h,rng,pickups) {
    if (h.encounterVersion!==1) return;
    s.instantHuntLoot={version:1};
    const {rows}=h.killLoot??={version:1,rows:[]};
    while (rows.length<confirmedWaves(h)) {
      const wave=rows.length;
      if (h.escapedWaves.includes(wave)) { rows.push(null); continue; }
      const enemy=h.encounters[wave], drop=monsters.rollDrops(enemy.grade,rng), forge=blades.state(s);
      const source={sourceWave:wave,sourceStage:h.rank,entryId:h.id}, row=emptyWave(wave), wallet=af.wallet(s);
      if (drop.gear && !(h.rank===1 && forge.cleared===0))
        grantHuntItem(s,h,drop.gear.type,drop.gear.rarity,source,false,rng,row,pickups);
      if (drop.ember) {
        wallet.counts[drop.ember-1]++;
        row.emberDrops.push({n:drop.ember,count:1,source:"hunt",...source});
        pickups.push({type:"ember",n:drop.ember,rarity:monsters.emberRarity(drop.ember).key,name:affixes.currency[drop.ember-1],count:1});
      }
      function material(name,count,icon,rarity) {
        if (!count) return;
        row.materials.push(name+" +"+count); pickups.push({type:"material",name,count,icon,rarity});
      }
      forge.ore+=drop.ore; material("각인석",drop.ore,"ore","normal");
      const fiber=Math.min(Number.MAX_SAFE_INTEGER-s.forestFiber,Number(drop.fiber)*forestYield(h.rank));
      s.forestFiber+=fiber; material("숲결 섬유",fiber,"fiber","normal");
      s.shards+=drop.shards; material("별의 파편",drop.shards,"shards","rare");
      drop.charms.forEach((n,j)=>{s.charms[j]+=n;material(blessings[j],n,["spirit","smith","god"][j],"rare");});
      if (enemy.grade==="boss") {
        forge.seals++; material("우두머리 인장",1,"seal","rare");
        if (h.rank>=60) {
          const proof=endgame.victory(s,{...h,rank:60,territoryRank:45+5*monsters.bossKinds.indexOf(enemy.kind)});
          if (proof) material(proof.slice(3,-3),1,"ascensionSeal","unique");
        }
      }
      rows.push(row);
    }
  }

  function monsterLoot(s,h,random,chest,time) {
    const b=blades.state(s), first=h.rank===1 && b.cleared===0;
    const rows=h.killLoot.rows.filter(Boolean);
    const row={gearDrops:rows.flatMap(r=>r.gearDrops),outfitDrops:rows.flatMap(r=>r.outfitDrops),materials:rows.flatMap(r=>r.materials)};
    if (first) {
      const source={source:"gift",sourceStage:h.rank,entryId:h.id};
      for (const type of ["weapon","armor","outfit"]) grantHuntItem(s,h,type,undefined,source,true,random,row,[]);
    }
    b.equipmentVersion=1;
    if (h.challenge===undefined) b.cleared=Math.max(b.cleared,h.rank);
    const emberDrops=[...rows.flatMap(r=>r.emberDrops),...af.grant(s,h.rank,random,[])];
    const goldFactor=rows.reduce((sum,r)=>sum+(h.encounters[r.wave].kind==="goblin"?0:monsters.grades[h.encounters[r.wave].grade].gold),0);
    const base=bladePrizeGold(h.rank,time);
    const extraRatio=chest.base ? chest.extra/chest.base : 0;
    chest.base=Math.round(base*goldFactor);
    chest.counter=0; chest.extra=Math.round(chest.base*extraRatio); chest.gold=chest.base+chest.extra;
    if (h.goblinCaught) {chest.goblinGold=Math.round(base*.5);chest.gold+=chest.goblinGold;}
    Object.assign(chest,{fiber:0,shards:0,charms:[0,0,0],scrolls:0,encounterVersion:1,sourceStage:h.rank});
    const receipt={...huntDropMeta(h),gearDrops:row.gearDrops,outfitDrops:row.outfitDrops,materialPrize:row.materials.join(" · "),
      ...(emberDrops.length?{emberDrops}:{}),...(first?{firstGearChoice:true}:{})};
    receipt.bladePrize=blades.rewardText(receipt);
    return receipt;
  }

  function huntGearPlans(s, rank, hasFieldKit) {
    const first = rank > (s.bladeForge?.cleared ?? 0);
    const boss = rank % 5 === 0;
    const outfitFull = s.bladeForge?.outfit?.items.length >= outfit.capacity;
    const outfitReward = !hasFieldKit ? null : outfitFull ? "outfitSalvaged" : "outfit";
    if ((first && rank % 5 === 1) || (boss && !hasFieldKit)) {
      return [{chance:100, gear:["weapon","armor"], outfit:rank === 1 ? outfitReward : null}];
    }

    const outfitOnly = boss ? (first ? 0 : 50) : (hasFieldKit ? 35 : 0);
    const mainChance = (100 - outfitOnly) / 2;
    const plans = [
      {chance:mainChance, gear:["weapon"], outfit:boss ? outfitReward : null},
      {chance:mainChance, gear:["armor"], outfit:boss ? outfitReward : null},
    ];
    if (outfitOnly && !outfitFull) {
      plans.push({chance:outfitOnly, gear:[], outfit:outfitReward});
    } else if (outfitOnly) {
      // Still credit the overflow material, and supply one usable equipment drop.
      plans.push(
        {chance:outfitOnly / 2, gear:["weapon"], outfit:outfitReward},
        {chance:outfitOnly / 2, gear:["armor"], outfit:outfitReward},
      );
    }
    return plans;
  }

  function huntGearOdds(s, rank) {
    const active = s.hunt?.rank === rank && s.hunt.bladeCombat;
    const plans = huntGearPlans(s, rank, !active || Boolean(s.hunt.fieldKit));
    const odds = {min:3, max:0, weapon:0, armor:0, outfit:0, outfitSalvaged:0};
    for (const plan of plans) {
      const count = plan.gear.length + Number(plan.outfit === "outfit");
      odds.min = Math.min(odds.min, count);
      odds.max = Math.max(odds.max, count);
      for (const type of plan.gear) odds[type] += plan.chance;
      if (plan.outfit) odds[plan.outfit] += plan.chance;
    }
    return odds;
  }
  function baseSwordChances(level) {
    const swordRates = live.current.balance.swordRates;
    if (!swordRates[level]) return null;
    const [success, drop, destroy] = swordRates[level];
    return { success, hold: 100 - success - drop - destroy, drop, destroy };
  }
  const income = [2000, 4000, 8000, 16000, 30000, 50000, 80000, 120000];
  const mining = { stepMs: 6000, maxTanks: 500, feverCost: 100, feverMultiplier: 10 };
  // Legacy ranges validate boxes whose contents were sealed before the rebalance.
  const previousTowerGold = [[10000, 50000], [5000000, 15000000], [300000000, 1000000000], [5000000000, 10000000000]];
  const towerRewards = [
    { max: 40, name: "낡은 나무 상자", minGold: 10000, maxGold: 50000 },
    { max: 80, name: "견고한 강철 상자", minGold: 45000, maxGold: 55000 },
    { max: 120, name: "화려한 황금 상자", minGold: 170000, maxGold: 290000 },
    { max: Infinity, name: "봉인된 고대의 함", minGold: 600000, maxGold: 1500000 },
  ];
  const towerChestKinds = [...towerRewards.map(row => row.name), "심연의 상자", "심해 유물 상자", "고대 유물 상자"];
  const towerBatchSizes = [1, 10, 50, 100, 1000];
  const towerModes = ["manual", "auto", "fast"];
  const towerPhaseMs = 700;
  const fastTowerChunk = 64;
  const fragmentNames = ["희미한 파편", "반짝이는 파편", "찬란한 파편"];
  function towerChestCounts(s) {
    const counts = towerChestKinds.map(() => 0);
    for (const c of s.chests) if (c.source === "tower" && counts[c.tier] !== undefined) counts[c.tier]++;
    return counts;
  }
  function towerReward(floor) {
    return towerRewards.find(reward => floor <= reward.max);
  }
  const blessings = economy.blessings;
  const oreNames = ["석탄", "구리", "은", "금", "보석", "다이아", "에테르", "미스릴"];
  const orePrices = [50000, 100000, 500000, 3000000, 5000000, 30000000, 1000000000, 50000000000];
  const bosses = [
    "수련의 허수아비",
    "강철 수문장",
    "광폭한 검귀",
    "무형의 그림자",
    "불굴의 석상",
    "혈향의 나찰",
    "천공의 수호자",
    "불멸의 거인",
    "파멸의 검성",
    "심연의 군주",
    "불괴의 마신",
    "허공의 지배자",
    "시련의 초월자",
    "파천의 마룡",
    "절대자의 잔영",
    "무저갱의 폭군",
    "종말의 사도",
    "천멸의 화신",
    "태초의 공포",
    "시련의 종언",
  ];
  const imprints = {
    luck: ["행운", 5, 1.5, 50],
    lung: ["폐활량", 10, 5, 50],
    land: ["영토", 500, 500, 5],
  };
  const journeys = {
    edge: { name: "사냥꾼의 검", task: "이끼숲 토벌" },
    ward: { name: "장인의 검", task: "정밀 담금질" },
    yield: { name: "개척자의 검", task: "별의 파편 납품" },
  };
  const techniques = {
    luck: { name: "쌍타", text: "+13~+17에서 성공하면 두 단계 상승. 실패 시 일반 강화 위험 적용" },
    lung: { name: "호흡 단조", text: "+13부터 정밀 담금질 두 번으로 한 단계 확정 상승. 최대 +19" },
    land: {
      name: "수비대 호위",
      text: "+13부터 미수령 배치 수익 2,000 G로 다음 하락·파괴 한 번 방지",
    },
  };
  const routeTargets = [4, 7, 15];
  // 1.4 saves recorded the next route step, but not which early lessons were claimed.
  function migrateTraining(s) {
    for (const w of [s.weapon, ...s.bag, ...s.field]) {
      const r = w.route;
      if (!r || r.learned !== undefined) continue;
      r.learned = [0, 4, 7, 7][r.step] || 0;
      r.index = s.inheritedRecipe?.trait === r.trait ? s.inheritedRecipe.index : null;
    }
  }
  function breakPattern(w) {
    const r = w.route;
    if (!r?.learned || !Number.isInteger(r.index) || !w.seal) return null;
    return {
      trait: r.trait,
      index: r.index,
      seal: w.seal.key,
      level: r.learned,
      mark: r.learned === 7 ? w.marks?.[0] || null : null,
      ...(r.learned === 7 && w.grind ? { grind: [...w.grind] } : {}),
    };
  }
  function reforgeOptions(s) {
    const w = s.weapon,
      p = w.pattern,
      recipe = s.inheritedRecipe;
    if (
      !p ||
      !recipe ||
      !s.imprints[p.seal] ||
      recipe.trait !== p.trait ||
      recipe.index !== p.index ||
      (w.route && (w.route.trait !== p.trait || w.route.index !== p.index)) ||
      (w.seal && w.seal.key !== p.seal) ||
      w.level >= p.level ||
      w.marks?.length
    )
      return null;
    return { pattern: p, copyFee: p.mark ? craft.fee(w, price, 0) : null };
  }
  function imprintCost(s, key) {
    const level = s.imprints[key],
      def = imprints[key];
    return key === "land" && !level ? 15 : Math.floor(def[1] + level * def[2]);
  }
  function routeTask(s) {
    const r = s.weapon.route;
    if (!r || r.step >= routeTargets.length) return null;
    const target = routeTargets[r.step];
    const needed = r.step + 1;
    const open = s.weapon.level >= [0, 4, 13][r.step];
    const ready =
      r.trait === "yield" ? s.shards >= needed : r.progress >= (r.trait === "edge" ? 1 : needed);
    const supplyGold = needed * 1000;
    const canSupply = r.trait === "yield" && s.unclaimed >= supplyGold;
    return { target, needed, open, ready, supplyGold, canSupply, threshold: [0, 4, 13][r.step] };
  }
  function recordWeapon(s) {
    const w = s.weapon;
    s.best = Math.max(s.best, w.level);
    if (w.level >= 15) w.forgePeak = knownPeak(w);
    while (w.route && w.level >= routeTargets[w.route.step]) {
      w.route.step++;
      w.route.progress = 0;
      delete w.route.hunt;
    }
  }
  function techniqueAvailable(s, key) {
    const w = s.weapon,
      seal = w.seal;
    if (seal?.key !== key || seal.uses >= 2 || w.level < 13) return false;
    if (key === "luck") return w.level <= 17;
    if (key === "lung") return w.level < 19 && seal.beats >= 2;
    return w.level < 20 && !seal.escort && Math.floor(s.unclaimed) >= 2000;
  }
  const orders = [
    [3, 1200, 1],
    [7, 4500, 2],
    [13, 16000, 3],
    [16, 120000, 4],
    [19, 500000, 5],
    [20, 1000000, 8],
    [21, 3000000, 12],
    [25, 10000000, 20],
  ];
  const freshGear = (grade = 0) => ({ level: 0, grade, star: 0 });
  const day = (t) => new Date(t + 32400000).toISOString().slice(0, 10);
  function week(t) {
    const date = new Date(t + 32400000);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }
  const freshTrial = () => ({
    floor: 1,
    buffs: { attack: 0, hp: 0 },
    choices: [],
    claimed: [],
    best: 0,
    done: false,
  });
  const hunting = { initial: 30, cap: 30, interval: 600000, get daily() { return live.current.balance.dailyTickets; } };
  function freshHunting(t) {
    return { version: 1, id: globalThis.crypto.randomUUID(), free: hunting.initial, purchased: 0,
      rechargeAt: null, observedAt: t, daily: "", serial: 0, lastStart: null };
  }
  // Local trial only: device time and restored snapshots are not server authority.
  function settleHunting(s, t = Date.now()) {
    if (!s.hunting) {
      s.hunting = freshHunting(t);
      s.hunting.daily = s.day || "";
    }
    const w = s.hunting;
    t = Math.max(t, w.observedAt);
    w.observedAt = t;
    if (w.free >= hunting.cap) w.rechargeAt = null;
    else if (!foodRetired()) {
      w.rechargeAt ??= t;
      const count = Math.floor(Math.max(0, t - w.rechargeAt) / hunting.interval);
      w.free = Math.min(hunting.cap, w.free + count);
      w.rechargeAt = w.free >= hunting.cap ? null : w.rechargeAt + count * hunting.interval;
    }
    if (s.hunt && !s.hunt.id) {
      s.hunt.id = "legacy-" + w.id;
      s.hunt.ticketSource = null; // Never charge a battle that predates migration.
    }
    return w;
  }
  function huntingStatus(s, t = Date.now()) {
    const copy = { hunting: { ...s.hunting }, hunt: null };
    const w = settleHunting(copy, t);
    return { ...w, remaining: w.rechargeAt === null ? null :
      Math.max(0, w.rechargeAt + hunting.interval - w.observedAt) };
  }
  function resetProgress(s, t = Date.now(), { keepFood = false, startFirstJourney = false, startMain = false } = {}) {
    const wallet = settleHunting(s, t);
    const next = startMain ? freshMain(t) : startFirstJourney ? firstJourney.startGrowth({freshJourney, blades}, t) :
      s.journeyEconomy ? freshJourney(t) : fresh(t);
    next.hunting = { ...wallet, lastStart: wallet.lastStart && { ...wallet.lastStart } };
    // The exploration food ledger survives resets so a new run cannot re-earn its allowance.
    if (wallet.exploration !== undefined) next.hunting.exploration = JSON.parse(JSON.stringify(wallet.exploration));
    if (s.artisanCache !== undefined) next.artisanCache = { ...s.artisanCache };
    if (s.forgeRisk !== undefined) next.forgeRisk = { ...s.forgeRisk };
    if (s.monsterHunt !== undefined) next.monsterHunt={version:1};
    if (s.instantHuntLoot !== undefined) next.instantHuntLoot={version:1};
    if (!keepFood) {
      next.hunting.free = hunting.initial;
      next.hunting.rechargeAt = null;
    }
    next.day = s.day; // Resetting progress does not grant another daily supply.
    return next;
  }
  function startSwordRecord(s, origin, attach = true) {
    // A historical save can identify today's equipped blade, but not its original owner.
    const id = origin === "equipped" ? (s._save?.generation || s.hunting.id) : globalThis.crypto.randomUUID();
    if (attach) s.weapon.recordId = id;
    s.swordRecord = { id, origin, startLevel: s.weapon.level, hits: 0, recent: [], promotionVersion: 1 };
  }
  function enableJourney(s, newGame = false) {
    if (s.journeyEconomy?.version === 1) {
      const old = s.journeyEconomy;
      const pending = s.chests.filter(chest => chest.journeyBundle === 1);
      const xp = journey.convertLegacyXp(old.xp + 10 * (old.bundles + pending.length));
      for (const chest of pending) delete chest.journeyBundle;
      if (s.lastChest) delete s.lastChest.journeyBundle;
      s.journeyEconomy = { version: 2, xp, previousBest: old.previousBest };
    }
    if (s.journeyEconomy) return;
    const recorded = [s.weapon, ...s.bag, ...s.field].find(g => g.recordId === s.swordRecord.id);
    if (recorded) {
      // Credit time already deployed before retiring the first blade's passive income.
      if (s.field.includes(recorded)) settle(s);
      recorded.journeyBlade = true;
    }
    s.journeyEconomy = { version: 2, xp: 0, previousBest: newGame ? 0 : s.best };
    s.swordRecord.promotionVersion = 2;
    if (newGame) s.gold = 1000;
  }
  function freshJourney(t = Date.now()) {
    const retiring = recordGearRetired();
    const s = fresh(t, !retiring);
    enableJourney(s, true);
    if (retiring) s.recordGearRetirement = {version:1, weapons:[]};
    return s;
  }
  function freshMain(t = Date.now()) {
    const s = freshJourney(t);
    s.gold = 0;
    s.mainEntry = {version:1, kills:0};
    s.guideRun = guideEngine.fresh();
    blades.current(s).firstJourneyEmpty = true;
    blades.currentArmor(s).firstJourneyEmpty = true;
    return s;
  }
  function isJourneyGear(s, g) {
    return !!(s.journeyEconomy && g && (g.journeyArmor || (g.recordId && g.recordId === s.swordRecord?.id)));
  }
  function retireRecordGear(s, t = Date.now()) {
    if (!recordGearRetired(s)) return;
    if (!s.recordGearRetirement) blades.currentArmor(s);
    const retirement = s.recordGearRetirement ??= {version:1, weapons:[]};
    const retired = g => isJourneyGear(s, g);

    // A running old hunt can still read its equipped gear. Pack snapshots already
    // contain their combat stats and do not need these slots.
    if (!s.hunt) {
      if (retired(s.weapon)) {
        retirement.weapons.push(s.weapon);
        s.weapon = freshGear();
      }
      if (retired(s.armor) || s.armor.level || s.armor.grade || s.armor.star) {
        retirement.armor = s.armor;
        s.armor = freshGear();
      }
    }
    if (s.field.some(retired)) settleDeployment(s, t);
    for (const key of ["bag", "field"]) {
      if (!s[key].some(retired)) continue;
      retirement.weapons.push(...s[key].filter(retired));
      s[key] = s[key].filter(g => !retired(g));
    }

    af.retireRecordOffer(s);
  }
  function canAdoptSword(s) {
    return !recordGearRetired(s) && !!s.journeyEconomy && !s.firstJourney && ![s.weapon, ...s.bag, ...s.field].some(g => g.recordId === s.swordRecord.id);
  }
  function journeySmith(s) {
    const { xp } = s.journeyEconomy;
    const info = journey.smith(xp);
    return { ...info, xp, floor: journey.xpAt(info.level), next: info.level < 70 ? journey.xpAt(info.level + 1) : null };
  }
  function earnSmithXp(s, amount) {
    if (s.journeyEconomy) s.journeyEconomy.xp = Math.min(Number.MAX_SAFE_INTEGER, s.journeyEconomy.xp + amount);
  }
  function payForgeFee(s, amount) {
    s.gold -= amount;
    earnSmithXp(s, amount);
  }
  function journeyForge(s, type) {
    if (recordGearRetired(s) || !s.journeyEconomy || !["weapon", "armor"].includes(type)) return null;
    const g = s[type], weapon = type === "weapon";
    if (weapon && !isJourneyGear(s, g)) return null;
    const processIndex = weapon ? craft.stageIndex(g) : -1;
    const missing = weapon ? craft.stages.findIndex((_, i) => !g.marks?.[i]) : -1;
    const targetGrade = weapon && g.grade < 3 ? g.grade + 1 : null;
    const threshold = targetGrade ? journey.thresholds[g.grade] : journey.limit;
    const needsProcess = processIndex >= 0;
    const atThreshold = !!targetGrade && g.level >= threshold;
    const canPromote = atThreshold && missing < 0;
    const canChooseTrait = weapon && g.grade >= 2 && g.journeyTrait === undefined && g.level >= 200 && missing < 0;
    const limit = journey.limit;
    const ceiling = Math.min(threshold, missing >= 0 ? craft.stages[missing].level : limit);
    const next = Math.max(g.level, Math.min(g.level + 1, ceiling));
    const cap = journey.smith(s.journeyEconomy.xp).cap;
    const fee = target => journey.cost(g.level, target, cap);
    let bulk = g.level, end = Math.min(ceiling, limit - 1);
    while (bulk < end) {
      const mid = Math.ceil((bulk + end) / 2);
      if (fee(mid) <= s.gold) bulk = mid;
      else end = mid - 1;
    }
    return { level:g.level, grade:g.grade, targetGrade, threshold, processIndex,
      needsProcess, atThreshold, canPromote, canChooseTrait, limit, next, cost:fee(next), success:journey.forgeSuccess(next, cap),
      bulk, bulkCost:fee(bulk), bulkSuccess:journey.forgeSuccess(bulk, cap) };
  }
  const journeyOrders = [[3,200],[7,500],[200,10000],[500,25000],[1000,50000],[2000,100000],[5000,250000],[9999,500000]];
  const bladeOrders = [[3,200],[5,350],[7,500],[9,1000],[11,1800],[13,3000],[16,5000],[20,12000]];
  function currentOrder(s) {
    const order = orders[s.order];
    if (!order) return null;
    const prior = !s.journeyEconomy || order[0] <= s.journeyEconomy.previousBest
      ? order : [...journeyOrders[s.order], order[2]];
    // Pay an earned historical order before switching to attainable +20 objectives.
    if (!s.bladeForge || (s.bladeForge.previousBest >= prior[0] && prior[1] >= bladeOrders[s.order][1])) return prior;
    return [...bladeOrders[s.order], order[2]];
  }
  // ST1 gold shop (docs/shop-tab/plan.md §4). Journey saves read the live prices; older saves keep their old-unit list.
  const goldShopItems = Object.freeze({
    scroll: {name:"10% 주문서", unit:"장", legacy:1000000, give:(s, n) => { s.scrolls += n; }, owned:s => s.scrolls},
    tank: {name:"산소통", unit:"개", legacy:10000000, give:(s, n) => { s.tanks += n; }, owned:s => s.tanks},
  });
  function goldShopPrice(s, id) {
    const item = goldShopItems[id];
    if (!item) return 0;
    return s.journeyEconomy ? live.current.goldShop[id] : item.legacy;
  }
  function goldShopBuy(s, request) {
    const id = request?.id, count = request?.count, item = goldShopItems[id];
    if (!item || !Number.isSafeInteger(count) || count < 1 || count > 999)
      return {ok:false, message:"품목과 수량을 확인하세요."};
    const total = goldShopPrice(s, id) * count;
    if (!Number.isSafeInteger(total)) return {ok:false, message:"품목과 수량을 확인하세요."};
    if (s.gold < total)
      return {ok:false, message:"골드 " + (total - s.gold).toLocaleString("ko-KR") + " G 부족"};
    s.gold -= total;
    item.give(s, count);
    return {ok:true, kind:"win", message:item.name + " +" + count + " · 보유 " + item.owned(s).toLocaleString("ko-KR") + item.unit};
  }
  function dailyGold(s) {
    return s.journeyEconomy ? live.current.balance.journeyDailyGold + 10 * Math.min(s.best, journey.limit) : live.current.balance.dailyGold;
  }
  function fresh(t = Date.now(), attachRecord = true) {
    const s = {
      version: 2,
      forestFiber: 0,
      huntLining: 0,
      hunting: freshHunting(t),
      story: story.fresh(),
      apprentice: { visible: true, tempered: false, deployed: false, collected: false },
      lastHunt: null,
      chests: [],
      chestSerial: 0,
      lastChest: null,
      gold: 12000,
      forgeClues: 0,
      weapon: freshGear(),
      armor: freshGear(),
      bag: [],
      field: [],
      best: 0,
      order: 0,
      heat: 0,
      temperStart: 0,
      hunt: null,
      huntBest: 0,
      attempts: 0,
      hits: 0,
      breaks: 0,
      charms: [3, 3, 1],
      enabled: [false, false, false],
      scrolls: 3,
      scrollOn: false,
      shards: 4,
      tickets: 0,
      tanks: 1,
      ore: Array(8).fill(0),
      dive: null,
      autoMine: null,
      lastAutoMine: null,
      fever: 0,
      souls: 0,
      rebirths: 0,
      lifeSouls: 0,
      inheritedRecipe: null,
      imprints: { luck: 0, lung: 0, land: 0 },
      tower: 1,
      towerRun: null,
      lastTowerRun: null,
      trial: freshTrial(),
      relics: [],
      relicScrolls: {},
      equippedRelic: -1,
      stones: 0,
      points: 0,
      activeMs: 0,
      marks: 0,
      guild: null,
      profile: profileRules.fresh(),
      week: week(t),
      day: "",
      last: t,
      fieldIncomeVersion: 2,
      unclaimed: 0,
      created: t,
      log: [],
    };
    startSwordRecord(s, "starter", attachRecord);
    return s;
  }
  function gradeForLevel(level) {
    return level >= 19 ? 3 : level >= 13 ? 2 : level >= 7 ? 1 : 0;
  }
  function bladeStage(g) {
    return g.recordId ? g.grade : Math.max(g.grade, gradeForLevel(g.level));
  }
  function nextEnhancementStats(s, type) {
    const next = { ...s[type], level: s[type].level + 1 };
    return stats({ ...s, [type]: next });
  }
  function name(g, type = "weapon") {
    return type === "armor" ? live.current.game.armors[g.grade] : live.current.game.swords[bladeStage(g)];
  }
  const liningCosts = Object.freeze([3, 12, 30, 75, 180]);
  // GD1: the old clear's fiber steps (clear.fiber) of drop revision 1 — the old forest, its chests and the old maps' clears.
  // A version 13 map reads its sealed revision in map-rewards.js.
  const forestYield = rank => dropTables.fiber(dropTables.legacy(), rank);
  function huntStats(s) {
    const base = stats(s);
    return { attack: base.attack, hp: Math.round(base.hp * (100 + 4 * s.huntLining) / 100) };
  }
  function boundHuntWeapon(s, key) {
    return key && [s.weapon, ...s.bag, ...s.field, ...(s.recordGearRetirement?.weapons || [])]
      .find(gear => (gear.recordId || gear.huntKey) === key);
  }
  function huntBladeState(s, encounter) {
    if (encounter?.blade) return encounter.blade;
    const blade = boundHuntWeapon(s, encounter?.weaponKey) || s.weapon;
    return { stage: bladeStage(blade), level: blade.level };
  }
  function huntBlade(s, encounter) {
    const blade = huntBladeState(s, encounter);
    return { ...blade, name: blade.name || live.current.game.swords[blade.stage] };
  }
  function weaponAttack(weapon, level = weapon.level) {
    return Math.round(
      (24 + 9 * level ** 1.65 + weapon.star) *
        (1 + weapon.grade * 0.3) *
        (1 + 0.1 * craft.count(weapon, "edge")) *
        (1 + craft.grindBonus(weapon.grind, 2) / 100),
    );
  }
  function bossGearRatio(level, target) {
    return Math.max(.15, Math.min(4, (level + 45) / (target + 45)));
  }
  function bossDamageMultiplier(armorLevel, rank) {
    return 1 / bossGearRatio(armorLevel, journey.stageBalance(rank).a) ** 1.1;
  }
  function migrateJourneyOpponent(s) {
    const h = s.hunt;
    if (h?.journeyBattle !== 1 || h.opponentVersion === 2) return;
    const stats = trail.opponent(h.rank, h.enemyKind, true);
    const fraction = h.enemyMax > 0 ? Math.min(1, h.enemyHp / h.enemyMax) : 0;
    h.enemyHp = fraction > 0 ? Math.max(1, Math.round(stats.hp * fraction)) : 0;
    h.enemyMax = stats.hp;
    h.enemyAttack = stats.attack;
    if (h.rank % 5 === 0) {
      h.armorDamageMultiplier = bossDamageMultiplier(s.armor.level, h.rank);
      const blade = boundHuntWeapon(s, h.weaponKey);
      if (blade) {
        const entryBlade = blade.recordId ? {...blade, grade:h.blade.stage} : blade;
        h.attack = weaponAttack(entryBlade, h.blade.level);
      }
    }
    delete h.journeyForce;
    h.opponentVersion = 2;
  }
  function bindHuntWeapon(s) {
    s.hunt.weaponKey = s.weapon.recordId || (s.weapon.huntKey ??= s.hunt.id);
  }
  function restoreHuntWeapon(s) {
    if (s.lastHunt) s.lastHunt.blade ??= huntBladeState(s, s.lastHunt);
    const h = s.hunt;
    if (!h) return;
    h.blade ??= huntBladeState(s, h);
    if (h.journeyBattle !== 1 || h.weaponKey !== undefined) return;
    // Old saves did not identify the entry weapon. Recover a pending upgrade
    // when the recorded blade's pre-forge attack matches the saved encounter.
    function entryAttack(level) {
      const attack = weaponAttack(s.weapon, level);
      if (h.opponentVersion === 2 || h.rank % 5 !== 0) return attack;
      // The old five-stage bosses scaled the entry sword against these fixed milestones.
      const target = [20,200,600,1000,1500,2000,3500,5000,6750,8500,9250,9999][h.rank / 5 - 1];
      return Math.max(1, Math.round(attack * bossGearRatio(level, target) ** 6));
    }
    const currentAttack = entryAttack(s.weapon.level);
    if (h.attack !== currentAttack && s.weapon.recordId === s.swordRecord.id && s.swordRecord.recent.some(hit =>
      hit.from < s.weapon.level && entryAttack(hit.from) === h.attack)) {
      h.attack = currentAttack;
    }
    if (h.attack === currentAttack) bindHuntWeapon(s);
    else h.weaponKey = null;
  }
  function applyHuntWeaponUpgrade(s) {
    const h = s.hunt;
    if (h?.journeyBattle === 1 && h.weaponKey && h.weaponKey === (s.weapon.recordId || s.weapon.huntKey)) {
      h.attack = weaponAttack(s.weapon);
      h.blade = huntBladeState(s);
    }
  }
  function stats(s, trial = false, raid = false) {
    let attack = weaponAttack(s.weapon);
    let hp = Math.round(
      (160 + 46 * s.armor.level ** 1.6 + s.armor.star) * (1 + s.armor.grade * 0.3),
    );
    if (trial) {
      attack += s.trial.buffs.attack;
      hp += s.trial.buffs.hp;
    }
    const relic = s.relics[s.equippedRelic];
    if (raid && relic)
      attack = Math.round((attack + (relic.extraAttack || 0)) * (1 + relic.power / 100));
    return { attack, hp };
  }
  function price(g) {
    return Math.round((80 + 40 * g.level ** 1.8) * (1 + g.grade * 0.5));
  }
  function saleValue(g) {
    return economy.sale(g.level);
  }
  // The old broken-sword XP contract is independent from ordinary sale prices.
  function brokenSwordValue(g) {
    return 300 + Math.round(price(g) * (1 + g.level) * 1.6);
  }
  function brokenSwordBonus(s, sword) {
    if (!s.journeyEconomy) return "";
    const value = brokenSwordValue(sword);
    earnSmithXp(s, value);
    return " · 대장장이 +" + value.toLocaleString("ko-KR") + " XP";
  }
  function enhancementCost(s, g) {
    if (s.journeyEconomy && (g === s.armor || isJourneyGear(s, g))) {
      return journey.step(g.level + 1);
    }
    return s.enabled[2] && s.charms[2] > 0 ? 0 : (economy.quote(g.level)?.cost ?? 0);
  }
  function enhancementChances(s, g, focusBonus = 0) {
    if (s.journeyEconomy && (g === s.armor || isJourneyGear(s, g))) {
      const success = journey.forgeSuccess(Math.min(g.level + 1, journey.limit), journey.smith(s.journeyEconomy.xp).cap);
      return {success, hold:100 - success, drop:0, destroy:0};
    }
    const sword = baseSwordChances(g.level);
    const base = (g === s.armor ? live.current.balance.armorRates[g.level] : sword?.success) ?? 0;
    const success = Math.min(
      100,
      (base + s.imprints.luck * 0.2 + s.heat) * (s.scrollOn && s.scrolls ? 1.1 : 1) + focusBonus,
    );
    const failure = 100 - success;
    // Success bonuses displace holds first on cards with explicit risks.
    const destroy = sword ? Math.min(failure, sword.destroy) : g.level >= 15 ? failure * 0.15 : 0;
    const drop = sword ? Math.min(failure - destroy, sword.drop) : g.level >= 12 ? failure - destroy : 0;
    return { success, hold: failure - destroy - drop, drop, destroy };
  }
  function odds(s, g) {
    return enhancementChances(s, g).success;
  }
  function enhancementProtection(s, g) {
    const active = economy.activeGuards(s);
    const swordWard = g === s.weapon && (g.seal?.escort || craft.wards(g) > 0);
    return { active, drop: active[0] || active[2] || swordWard, destroy: active[1] || active[2] || swordWard };
  }
  function nextEnhancementChances(s, g) {
    const chances = enhancementChances(s, g);
    const protection = enhancementProtection(s, g);
    for (const outcome of ["drop", "destroy"]) {
      if (protection[outcome]) {
        chances.hold += chances[outcome];
        chances[outcome] = 0;
      }
    }
    return chances;
  }
  function perMinute(g) {
    if (g.journeyBlade) return 0;
    return 6 * Math.round(
      (income[Math.min(g.level, 20) - 13] || 0) *
        [1, 6.5, 55, 200][g.grade] *
        (1 + 0.35 * craft.count(g, "yield")) * (1 + craft.grindBonus(g.grind, 1) / 100),
    );
  }
  function knownPeak(g) {
    // A completed +15 route is also evidence on old swords without a recorded peak.
    const routePeak =
      g.route?.step >= routeTargets.length ? routeTargets[routeTargets.length - 1] : 0;
    return Math.min(19, Math.max(g.level, g.forgePeak || 0, routePeak));
  }
  function midRecovery(g) {
    if (g.level !== 14) return null;
    const target = Math.min(16, knownPeak(g));
    return target >= 15 ? { target, cost: price({ level: target - 1, grade: g.grade }) } : null;
  }
  function enhancementNotebook(s) {
    const g = s.weapon;
    const peak = knownPeak(g);
    const active = peak >= 17 && g.level < 20;
    const normalRate = odds(s, g);
    const focusRate = Math.min(100, normalRate + 15);
    return {
      peak,
      active,
      canRestore: active && g.level < peak,
      clues: s.forgeClues || 0,
      focusRate,
      bonus: focusRate - normalRate,
      focusCost: 1,
      restoreCost: 2,
      restoreGold: active ? price({ level: peak - 1, grade: g.grade }) : 0,
    };
  }
  const forestEnemies = [
    { kind: "moss", name: "이끼등 멧돼지", trait: "이끼 가죽", hint: "2턴부터 3턴마다 돌진 · 방어 후 반격", first: 2, interval: 3, power: 3 },
    { kind: "red", name: "붉은갈기 멧돼지", trait: "붉은 갈기", hint: "2턴부터 3턴마다 돌진 · 강공으로 먼저 끝내거나 방어", first: 2, interval: 3, power: 3 },
    { kind: "stone", name: "바위등 멧돼지", trait: "단단한 가죽", hint: "베기 피해 20% 감소 · 강공은 가죽을 뚫음", first: 2, interval: 3, power: 3 },
    { kind: "swift", name: "잿빛 질주멧돼지", trait: "빠른 돌진", hint: "2턴부터 2턴마다 2배 돌진 · 방어와 반격을 자주 교대", first: 2, interval: 2, power: 2 },
    { kind: "crown", name: "황금엄니 우두머리", trait: "우두머리", hint: "3턴부터 4턴마다 4배 돌진 · 돌진 전 기세를 모으세요", first: 3, interval: 4, power: 4 },
  ];
  function huntEnemy(huntOrRank) {
    if (huntOrRank?.encounterVersion===1) {
      const h=huntOrRank,grade=h.encounters[h.wave].grade;
      return {...trail.enemy(h.rank,h.enemyKind),rank:h.rank,grade,gradeName:monsters.grades[grade].name,elite:grade==="boss"};
    }
    const rank = Math.max(1, Math.min(60, Number(typeof huntOrRank === "number" ? huntOrRank : huntOrRank?.rank) || 1));
    if (huntOrRank?.trailVersion === 1) return trail.enemy(huntOrRank.territoryRank || rank, huntOrRank.enemyKind);
    // An already-running legacy hunt keeps its original moves until it ends.
    const enemy = typeof huntOrRank === "number" ? forestEnemies[(rank - 1) % 5]
      : forestEnemies.find(e => e.kind === huntOrRank?.enemyKind) || forestEnemies[0];
    const depth = Math.floor((rank - 1) / 5);
    const habitat = ["이끼숲 초입", "붉은 낙엽길", "안개 바위골", "고목의 심장"][Math.min(3, Math.floor(depth / 3))];
    const prefix = depth >= 9 ? "태고의 " : depth >= 6 ? "심연의 " : depth >= 3 ? "고목의 " : depth >= 1 ? "깊은숲 " : "";
    return { ...enemy, rank, habitat, name: prefix + enemy.name, elite: enemy.kind === "crown" };
  }
  function huntCharge(turnOrHunt) {
    const h = typeof turnOrHunt === "number" ? { turn: turnOrHunt } : turnOrHunt;
    const enemy = huntEnemy(h);
    return h.turn >= enemy.first && (h.turn - enemy.first) % enemy.interval === 0;
  }
  function canStoreWeapon(w) {
    return Boolean(w.level || w.grade || w.route || w.seal || w.pattern);
  }
  function canDive(w) {
    return w.level >= 19 || w.grade > 0;
  }
  function mineEntryRequirement(s) {
    return recordGearRetired(s) ? "착용 무기 +19 또는 승급 1등급 이상" : "무기 +19 또는 승급 II 이상";
  }
  function canExploreMine(s) {
    if (!recordGearRetired(s)) return canDive(s.weapon);
    const weapon = blades.current(s);
    return !weapon.firstJourneyEmpty && (weapon.level >= 19 || weapon.promotionGrade >= 1);
  }
  function huntHealth({ number, hp, maxHp, enemyHp, enemyMax }) {
    return { number, hp, maxHp, enemyHp, enemyMax };
  }
  function huntMove(h, action) {
    const heavy = action === "heavyStrike", block = action === "block";
    const charge = huntCharge(h), enemy = huntEnemy(h);
    const momentum = h.momentum ?? 1;
    const hide = enemy.kind === "stone" && !heavy ? 0.8 : 1;
    const damage = block ? 0 : Math.min(h.enemyHp, Math.round(h.attack * (h.counter ? 2.5 : 1) * (heavy ? 2 : 1) * hide));
    const exposure = block ? 0.15 * (1 - (h.guardReduction || 0) / 100) : heavy ? 1.5 : 1;
    const retaliation = Math.max(1, Math.round(h.enemyAttack * (charge ? enemy.power : 1) * exposure));
    return {
      available: !heavy || (h.rank >= 2 && momentum >= 2),
      damage, taken: damage >= h.enemyHp ? 0 : Math.min(h.hp, retaliation),
      momentum: heavy ? 0 : Math.min(2, momentum + (block && !charge ? 0 : 1)),
    };
  }
  function settleDeployment(s, t) {
    if (t > s.last) {
      // Settle pre-update time at the old rate before switching existing saves.
      const divisor = s.fieldIncomeVersion === 2 ? 1 : 6;
      const fieldRate=s.field.reduce((n,g)=>n+perMinute(g)/divisor,0);
      const b=s.bladeForge;
      const bladeIncome=b ? b.items.reduce((sum,i)=>sum+(i.id===b.deployed || i.id===b.extraDeployed ? blades.income(i):0),0) : 0;
      s.unclaimed += ((t - s.last) / 60000) * (fieldRate+bladeIncome);
      s.last = t;
    }
    s.fieldIncomeVersion = 2;
  }
  function settle(s, t = Date.now()) {
    settleHunting(s, t);
    settleDeployment(s, t);
    s.fever ??= 0;
    settleAutoMine(s, t);
    if (s.week !== week(t)) {
      s.week = week(t);
      s.trial = freshTrial();
    }
  }
  // ST1 (docs/shop-tab/plan.md §4.2): a journey-economy save mines one tank at a time to 1,500 m, the lung imprint
  // adds no air there, ore sells ÷ journeyOreDivisor and the god blessing never drops. Older saves keep every old rule.
  const journeyMineDepth = 1500;
  function diveOxygen(s) {
    return s.journeyEconomy ? 100 : 100 + 10 * s.imprints.lung;
  }
  // Shop counter preview (plan §8): expected ore gold at the current market and expected blessings for one plain tank,
  // using the same step depths, ore bands (miningLoot) and sale price (marketPrice) as the real dive.
  function tankOutlook(s, t) {
    const steps = Math.floor(diveOxygen(s) / 10);
    let ore = 0;
    for (let k = 1; k <= steps; k++) {
      const top = Math.min(7, 1 + Math.floor(50 * k / 400));
      let sum = 0;
      for (let i = 0; i <= top; i++) sum += marketPrice(i, t, s);
      ore += 2.5 * sum / (top + 1);
    }
    return { ore, charms: steps * 0.15, steps };
  }
  function miningLoot(depth, multiplier, random, journeyCharms = false) {
    const int = (a, b) => a + Math.floor(random() * (b - a + 1));
    const ore = Array(8).fill(0), charms = [0, 0, 0];
    const index = int(0, Math.min(7, 1 + Math.floor((depth - 1000) / 400)));
    ore[index] = int(1, 4) * multiplier;
    const shards = random() < 0.25 ? multiplier : 0;
    // Both branches draw one number, so a seeded auto run consumes the same sequence.
    if (random() < 0.15) charms[journeyCharms ? int(0, 1) : int(0, 2)] = multiplier;
    const marks = random() < 0.1 ? multiplier : 0;
    const stones = random() < 0.03 ? multiplier : 0;
    return { ore, charms, shards, marks, stones };
  }
  function addMiningLoot(target, loot) {
    loot.ore.forEach((q, i) => { target.ore[i] += q; });
    loot.charms.forEach((q, i) => { target.charms[i] += q; });
    for (const key of ["shards", "marks", "stones"]) target[key] += loot[key];
  }
  function settleAutoMine(s, t) {
    const job = s.autoMine;
    if (!job) return;
    const completed = Math.min(job.limit, Math.max(0, Math.floor((t - job.started) / job.tankMs)));
    // Persist the PRNG cursor so reloads and different polling intervals give the same loot.
    const random = () => {
      job.seed = (Math.imul(job.seed, 1664525) + 1013904223) >>> 0;
      return job.seed / 4294967296;
    };
    while (job.completed < completed) {
      for (let step = 1; step <= job.steps; step++) {
        const loot = miningLoot(1000 + step * 50, 1, random, !!s.journeyEconomy);
        addMiningLoot(s, loot);
        addMiningLoot(job.loot, loot);
      }
      job.completed++;
      s.fever++;
    }
    if (job.completed === job.limit) {
      s.lastAutoMine = { ...job, finished: job.started + job.limit * job.tankMs };
      s.autoMine = null;
    }
  }
  function awardChest(s, source, rank, base, counter, int, fixedGold = false) {
    const chest = rollChest(s, source, rank, base, counter, int, fixedGold);
    (s.chests ||= []).push(chest);
    return chest;
  }
  // Rolls one chest and reserves its id. It neither stores nor credits the chest.
  function rollChest(s, source, rank, base, counter, int, fixedGold = false) {
    s.chestSerial = (s.chestSerial || 0) + 1;
    const id = s.created + "-" + s.chestSerial;
    const charms = [0, 0, 0];
    if (source === "tower") {
      const reward = rank >= 11 && rank <= 40 && int(1, 100) <= 10 ? towerRewards[1] : towerReward(rank);
      const roll = int(1, 100);
      const tier = towerRewards.indexOf(reward);
      const fragments = [0, 0, 0];
      if (tier <= 1 && roll >= 16 && roll <= 30)
        fragments[tier === 1 ? 1 : roll <= 23 ? 0 : roll <= 28 ? 1 : 2] = 1;
      const gold = roll > 30 && roll <= 75 ? int(reward.minGold, reward.maxGold) : 0;
      if (roll > 75 && roll <= 97) charms[roll <= 87 ? 0 : roll <= 94 ? 1 : 2]++;
      return { id, source, rank, tier, name: reward.name, towerLootVersion: 3, fragments,
        gold, base: gold, extra: 0, counter: 0, shards: 0, charms, scrolls: Number(roll === 98 || roll === 99),
        stones: Number(roll === 100) };
    }
    const roll = int(1, 100);
    const tier = roll <= 70 ? 0 : roll <= 95 ? 1 : 2;
    const percent = tier === 0 ? int(0, 10) : tier === 1 ? int(12, 25) : int(30, 50);
    const extra = fixedGold ? 0 : Math.round((base + counter) * percent / 100);
    const shards = Number(rank % 3 === 0) + (tier === 2 ? int(2, 4) : tier);
    if (tier === 2) charms[int(0, 2)]++;
    return { id, source, rank, tier, base, counter, extra, gold: base + counter + extra, shards, charms, scrolls: 0 };
  }
  function towerDrop(s, floor, int, inventory = s.chests) {
    if (int(1, 100) > 40) return null;
    const chest = rollChest(s, "tower", floor, 0, 0, int);
    inventory.push(chest);
    return chest;
  }
  // Credits a chest's contents. The fiber balance is checked before anything changes.
  function creditChest(s, c) {
    if (c.materialRule === 1) {
      const balance = s.forestFiber + c.fiber;
      if (!Number.isSafeInteger(balance)) return { ok: false, message: "섬유 보관 한도에 도달했습니다. 보물은 보관함에 남습니다." };
      s.forestFiber = balance;
    }
    s.gold += c.gold;
    if (c.source==="forest" && s.lastHunt?.chestId===c.id) {
      if (s.lastHunt.encounterVersion===1) s.lastHunt.claimedGold=c.gold;
      const items=bagReceipts.currencyItems(c);
      if (items.length) s.lastHunt.bagChestItems=items;
    }
    s.shards += c.shards;
    s.scrolls += c.scrolls;
    if (c.source === "tower") {
      s.stones += c.stones ?? 0;
      if (c.fragments?.some(Boolean)) {
        s.towerFragments ||= [0, 0, 0];
        c.fragments.forEach((n, i) => { s.towerFragments[i] += n; });
      }
    }
    c.charms.forEach((amount, i) => { s.charms[i] += amount; });
    s.lastChest = c;
    return { ok: true };
  }
  function openTowerSelection(s, selected) {
    if (!selected.length) return { ok: false, message: "열 수 있는 등반 상자가 없습니다." };
    const receipt = { ...(selected.length === 1 ? selected[0] : { source: "tower", rank: selected[0].rank,
      tier: selected.reduce((highest, c) => Math.max(highest, c.tier), 0) }), name: selected.length === 1 ? selected[0].name : "등반 상자 " + selected.length + "개",
      rankEnd: selected.at(-1).rank, openedCount: selected.length, emptyCount: 0, legacyCount: 0,
      gold: 0, shards: 0, scrolls: 0, stones: 0, charms: [0, 0, 0], fragments: [0, 0, 0] };
    delete receipt.towerLootVersion;
    for (const c of selected) {
      for (const key of ["gold", "shards", "scrolls", "stones"]) receipt[key] += c[key] ?? 0;
      c.charms.forEach((n, i) => { receipt.charms[i] += n; });
      c.fragments?.forEach((n, i) => { receipt.fragments[i] += n; });
      if (!c.towerLootVersion) receipt.legacyCount++;
      if (!c.gold && !c.shards && !c.scrolls && !c.stones && !c.charms.some(Boolean) && !c.fragments?.some(Boolean)) receipt.emptyCount++;
    }
    const fits = (balance, gain) => Number.isSafeInteger(balance + gain) && gain >= 0;
    if (!["gold", "shards", "scrolls", "stones"].every(k => fits(s[k], receipt[k])) ||
        !receipt.charms.every((n, i) => fits(s.charms[i], n)) ||
        !receipt.fragments.every((n, i) => fits(s.towerFragments?.[i] ?? 0, n))) return { ok: false, message: "보유 한도로 인해 상자를 보관합니다." };
    creditChest(s, receipt);
    const opened = new Set(selected.map(c => c.id));
    s.chests = s.chests.filter(c => !opened.has(c.id));
    return { ok: true, message: "등반 상자 " + selected.length + "개 개봉" };
  }
  function bladePrizeGold(rank, t = Date.now()) {
    return Math.round(
      (blades.area(rank).g * live.forestMultiplier(t) * live.current.balance.journeyForestGold) / 1400,
    );
  }
  function bladeWorkshop(s, action, arg, t, rng, pressedAt, w) {
    const i = craft.stageIndex(w);
    const armor = w.type === "armor";
    const stageName = armor ? blades.armorStageNames[i] : craft.stages[i]?.title;
    const fail = (message) => ({ ok: false, message });
    const ok = (message, kind = "craft") => ({ ok: true, message, kind });
    if (action === "bladeFinalStart" || action === "bladeFinalMove") {
      const view = {
        weapon: w,
        gold: s.gold,
        shards: s.shards,
        unclaimed: s.unclaimed,
        finalTrialNumber: s.finalTrialNumber,
      };
      const finish = w.finalTrial;
      let result;
      if (action === "bladeFinalStart") {
        if (!finale.start(view, arg, price, t, rng)) return fail("장비의 특성·단계·제련비를 확인하세요.");
        s.finalTrialNumber = view.finalTrialNumber;
        result = ok(finale.methods[arg].name + " 시작");
      } else {
        const progress = finale.move(view, arg, price, t, pressedAt);
        if (!progress) return fail("돌파 진행과 재료를 확인하세요.");
        result = ok(progress.note || "돌파 진행");
        if (progress.outcome !== "continue") {
          delete w.finalTrial;
          if (progress.outcome === "win") {
            w.level = 20;
            result = ok(blades.name(w) + " +20 완성", "win");
          }
          if (progress.outcome === "loss" && finish.key === "edge") {
            w.level = 18;
            s.forgeClues++;
            result = ok("삼격 절단 실패 · +18 · 단서 +1", "loss");
          }
        }
      }
      payForgeFee(s, s.gold - view.gold);
      s.shards = view.shards;
      s.unclaimed = view.unclaimed;
      return result;
    }
    if (i < 0 || (armor && w.level >= 20) || w.finalTrial) return fail("지금 진행할 장비 공정이 없습니다.");
    if (action === "bladeWorkStart") {
      if (!w.work || w.work.failed) w.work = craft.makeWork(i, rng, t);
      return ok(stageName);
    }
    if (!w.work || w.work.index !== i) return fail("공정을 먼저 시작하세요.");
    if (action === "bladeWorkMove") {
      if (!craft.play(w.work,String(arg),pressedAt)) return fail("현재 사용할 수 없는 동작입니다.");
      if (armor && i===2 && w.work.dips) w.work.note=w.work.ready ? "흉갑 담금질 완료" : "겉판 냉각 완료 · 안감을 식히세요.";
      return ok(w.work.note || "공정 진행");
    }
    if (action !== "bladeWorkFinish" || !w.work.ready || !Object.hasOwn(craft.traits, arg))
      return fail("공정을 마치고 특성을 선택하세요.");
    const fee = craft.fee(w, price, i);
    if (s.gold < fee) return fail("마감 골드가 부족합니다.");
    payForgeFee(s, fee);
    (w.marks ??= []).push(arg);
    if (i === 0) w.grind = [...w.work.passes];
    w.level = Math.max(w.level, craft.stages[i].target);
    delete w.work;
    return ok(stageName + " 완료 · " + blades.name(w) + " +" + w.level, "win");
  }
  // A hunt on the rule clock (diceVersion 3) binds the AS1-1 kind numbers; every other blade hunt keeps
  // the numbers shipped before it, also when it is bound again midway (hand-over §3, R9).
  // UC1-1 (docs/unified-combat-design.md §2.6): a boss retry started on the common rules (diceVersion 4) runs on the
  // same clock with the map's hero in the researched units and enemies from the mode set.
  const unitHuntVersion = 4;
  const onRuleClock = h => h?.diceVersion === asc.diceVersion || h?.diceVersion === unitHuntVersion;
  const onUnitRules = h => h?.diceVersion === unitHuntVersion;
  // A draft mode set may be played by the balance tools and the tests only, like a draft map revision.
  let modeDraftAllowed = false;
  const modeAdmissible = mode => modeDraftAllowed || !modeBalance.revision(mode, modeBalance.latest(mode))?.draft;
  const unitHuntHero = (s, id) => heroUnits.bind(mapSnapshot(s), api.modeEquations.hunt(id).units);
  const unitBind = hero => ({ interval: hero.intervalMs, hitScale: hero.bladeCombat.hitScale });
  // Kind values a running encounter keeps when its weapon is bound again (hand-over §2.9).
  const kindTraits = ["hitScale", "woundGain", "ruptureAt", "deepWounds", "passesBlocks", "blockedDamagePercent"];
  function bindBladeCombat(s, h, item=af.battleWeapon(s), armor=blades.currentArmor(s), style=blades.state(s).style, prepared) {
    blades.state(s).equipmentVersion = 1;
    const outfitRating = h.bladeCombat ? (h.bladeCombat.outfitArmorRating ?? 0) : undefined;
    h.armorId = armor.id;
    h.bladeId = item.id;
    if (h.affixRules===1) h.affixGearIds=[item.id,armor.id,...Object.values(s.bladeForge.outfit?.equipped||{})];
    h.blade = { stage: gradeForLevel(item.level), level: item.level, name: blades.name(item), weaponKind:item.weaponKind ?? "sword" };
    h.bladeCombat = prepared ?? blades.skills(s,item,armor,style,outfitRating,!onRuleClock(h),h.balanceVersion === 1);
    h.attack = h.bladeCombat.attack;
  }
  function refreshHuntGear(s, id) {
    const h = s.hunt;
    if (!h?.bladeCombat || h.affixRules===1 || onUnitRules(h) || h.bladeId?.startsWith("j:") || h.powerHeld || !id || (id !== h.bladeId && id !== h.armorId)) return;
    const weapon = blades.state(s).items.find(item => item.id === h.bladeId);
    const armor = blades.armors(s).find(item => item.id === h.armorId) || blades.currentArmor(s);
    const priorMax = h.maxHp;
    const kept = onRuleClock(h) && h.events > 0 ? Object.fromEntries(kindTraits.map(key => [key, h.bladeCombat[key]])) : null;
    bindBladeCombat(s, h, weapon, armor, h.bladeCombat.style);
    if (kept) Object.assign(h.bladeCombat, kept);
    if (onRuleClock(h)) asc.rebind(h);
    h.maxHp = h.bladeCombat.hp;
    h.hp = Math.max(1, Math.min(h.maxHp, h.hp + h.maxHp - priorMax));
  }
  function preparedHunt(s) {
    const h = s.hunt, timed = onRuleClock(h);
    if (onUnitRules(h)) {
      // The gear worn now, bound by the same function as the map, on the hunt's own mode set.
      const hero = unitHuntHero(s, h.modeBalance), ready = { ...h, bladeCombat: hero.bladeCombat, attack: hero.attack,
        fieldKit: outfit.build(s, undefined, undefined, true), maxHp: hero.hp, hp: h.turn === 1 ? hero.hp : Math.min(h.hp, hero.hp),
        blade: { ...h.blade, weaponKind: hero.kind } };
      if (hero.lowHpIntervalMs !== undefined) ready.lowHpIntervalMs = hero.lowHpIntervalMs; else delete ready.lowHpIntervalMs;
      asc.rebind(ready, unitBind(hero));
      return ready;
    }
    const bladeCombat = blades.skills(s, af.battleWeapon(s), undefined, undefined, undefined, !timed, h.balanceVersion === 1);
    const maxHp = bladeCombat.hp;
    const ready = { ...h, bladeCombat, fieldKit: outfit.build(s, undefined, undefined, h.balanceVersion === 1), maxHp,
      hp: h.turn === 1 ? maxHp : Math.min(h.hp, maxHp) };
    if (timed) {
      // The weapon worn now may be of another kind: its interval, hit scale and first attack apply.
      ready.blade = { ...h.blade, weaponKind: af.battleWeapon(s).weaponKind ?? "sword" };
      asc.rebind(ready);
    }
    return ready;
  }

  function huntPower(s) {
    const h = s.hunt;
    if (!h || h.enemyKind === "goblin" || trail.awaitingNext(h)) return null;
    if (onRuleClock(h))
      return h.powerVersion === asc.powerVersion && h.events === 0 ? asc.estimate(h.powerHeld ? preparedHunt(s) : h) : null;
    if (h.powerVersion !== power.version || h.waveTurn !== 1) return null;
    return power.estimate(h.powerHeld ? preparedHunt(s) : h);
  }
  const huntTrailResult = h => {
    const result = h.trailVersion ? {trailVersion:1, wave:h.wave, bonusEncounter:h.bonusEncounter} : {};
    if (h.bladeCombat) Object.assign(result,{bladeCombat:h.bladeCombat,armorId:h.armorId,wounds:h.wounds,territoryRank:h.territoryRank,fieldKit:h.fieldKit});
    if (h.encounterVersion===1) Object.assign(result,{encounterVersion:1,encounters:h.encounters.map(e=>({...e})),enemyGrade:h.enemyGrade,
      escapedWaves:[...h.escapedWaves],affixRules:1,...(h.challenge!==undefined?{challenge:h.challenge}:{})});
    return result;
  };
  // What a result keeps of the fight itself: the last roll of a turn fight, or the last strikes, the rule
  // time (the last event time of every encounter, added up) and the own attacks of a fight on the rule clock.
  const huntRecord = (h, roll) => onRuleClock(h)
    ? { diceVersion: h.diceVersion, lastStrikes: h.lastStrikes, duration: (h.elapsed || 0) + h.clock, attacks: h.attacks || 0 }
    : roll ? { diceVersion: h.diceVersion, lastDice: roll } : {};

  function holdStrongerOpponent(s) {
    if (!huntPower(s)?.blocked) return false;
    s.hunt.powerHeld = true;
    return true;
  }
  function bladeAttributes(s, trial = false, raid = false) {
    if (!s.bladeForge) return stats(s, trial, raid);
    // The tower and the guild target keep the kind numbers shipped before AS1-1 until AS1-2 (R8).
    const build = blades.skills(s, af.battleWeapon(s), undefined, undefined, undefined, true, !trial && !raid),
      original = build.attack;
    if (trial) {
      build.attack += Math.round(Math.sqrt(s.trial.buffs.attack));
      build.hp += Math.round(Math.sqrt(s.trial.buffs.hp) * 2);
    }
    const relic = raid ? s.relics[s.equippedRelic] : null;
    if (relic)
      build.attack = Math.round((build.attack + Math.sqrt(relic.extraAttack || 0)) * (1 + relic.power / 100));
    for (const key of ["heavy", "counter", "rupture", "strike", "minDamage", "maxDamage"])
      build[key] = Math.round((build[key] * build.attack) / original);
    const elementKit=build.affix?.exposure.some(n=>n>0) ? outfit.build(s, undefined, undefined, !trial && !raid) : undefined;
    return { attack: build.attack, hp: build.hp, bladeCombat: build,
      ...(!trial && !raid ? {balanceVersion:1} : {}),
      ...(elementKit ? {fieldKit:elementKit,rank:Math.max(1,s.bladeForge.cleared)}:{}) };
  }
  // Tower floors and the guild target use the forest's actual turn resolver, including affix procs.
  function bladeDuel(attributes, enemyHp, enemyAttack, turnLimit, random, enemyKey = "charge", frames) {
    const h = {
      bladeCombat: attributes.bladeCombat,fieldKit:attributes.fieldKit,rank:attributes.rank,
      hp: attributes.hp,
      maxHp: attributes.hp,
      attack: attributes.attack,
      enemyHp,
      enemyMax: enemyHp,
      enemyAttack,
      waveTurn: 1,
      counter: false,
      momentum: 1,
      firstHit: true,
      wounds: 0,
      enemySkillState: { key: enemyKey, cooldown: 2, interval: 3, power: 2 },
      skillCooldowns: { heavyStrike: 0, counter: 0 },
    };
    let turns = 0;
    while (h.hp > 0 && h.enemyHp > 0 && turns < turnLimit) {
      const m = dice.turn(h, dice.face(random), dice.face(random), random);
      Object.assign(h, {
        wounds: m.wounds,
        ruptured: m.ruptured,
        firstHit: m.firstHit, usedAffixSkill:m.usedAffixSkill,
        fortified: m.fortified,
        counter: m.counter,
        skillCooldowns: m.skillCooldowns,
        enemySkillState: m.enemySkillState,
        momentum: m.momentum,
      });
      if (frames) frames.push({ damage: m.damage, taken: m.taken, healed: m.healed || 0, critical: !!m.critical });
      h.enemyHp -= m.damage;
      h.hp = Math.min(h.maxHp, h.hp - m.taken + m.healed);
      h.waveTurn++;
      turns++;
    }
    return { turns, win: h.enemyHp === 0, timedOut: h.hp > 0 && h.enemyHp > 0, damage: enemyHp - h.enemyHp };
  }
  // HL1 v5.1 §5.8.4: the map progress a tower ladder is priced at, and the ladder a climb seals (balanced common-rule
  // gear only). The ladder changes how far a climb gets, never the chest ledger.
  const towerProgress = s => Math.max(1, expeditions.status(s).highest);
  function sealTowerLadder(s, attributes) {
    return attributes.bladeCombat && attributes.balanceVersion === 1 ? {set: modeBalance.latest("tower"), progress: towerProgress(s)} : null;
  }
  const towerLadder = run => run?.ladder ? api.modeEquations.ladder("tower", run.ladder.set, run.ladder.progress) : null;
  // ladder: modeEquations.ladder(...) or null. It applies to balanced tower floors and to trial floors only; the
  // unbalanced ladder (40 + 6f, 8 + 0.45f) and the path without common-rule gear stay as they were.
  function towerBattle(f, tr, attributes, random=Math.random, frames, ladder=null) {
    if (attributes.bladeCombat) {
      const balanced = attributes.balanceVersion === 1;
      const hp0 = tr ? 65 + 10 * f : 40 + (balanced ? 9 : 6) * f;
      const atk0 = tr ? Math.round(11 + 0.7 * f) : Math.round(8 + (balanced ? 0.68 : 0.45) * f);
      const {hp, attack: atk} = ladder && (tr || balanced) ? api.modeEquations.floor(ladder, hp0, atk0) : {hp: hp0, attack: atk0};
      return {f,hp:attributes.hp,attack:attributes.attack,enemyHp:hp,enemyAtk:atk,tr,
        ...bladeDuel(attributes,hp,atk,tr?20:60,random,["charge","bind","crush","dust"][(f-1)%4],frames)};
    }
    const { attack, hp } = attributes;
    const enemyHp = Math.round((tr ? 66 : 36) * Math.pow(1.09, Math.min(f, 120)) + (f - 1) * (tr ? 650 : 55));
    const enemyAtk = Math.round((tr ? 28 : 12) * Math.pow(1.06, Math.min(f, 120)) + f * (tr ? 14 : 3));
    const attacksToWin = Math.ceil(enemyHp / attack);
    const attacksToLose = Math.ceil(hp / enemyAtk);
    const turnLimit = tr ? 20 : Infinity;
    const win = attacksToWin <= Math.min(attacksToLose, turnLimit);
    const turns = Math.min(attacksToWin, attacksToLose, turnLimit);
    const timedOut = !win && attacksToLose > turnLimit;
    return { f, hp, attack, enemyHp, enemyAtk, win, tr, turns, timedOut };
  }
  // Persist the stream between actions so pacing and a reload cannot change a run's rolls.
  function towerRandom(run) {
    return () => {
      run.seed = (run.seed + 0x6d2b79f5) >>> 0;
      let n = Math.imul(run.seed ^ run.seed >>> 15, run.seed | 1);
      n ^= n + Math.imul(n ^ n >>> 7, n | 61);
      return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
  }
  function beginTowerCombat(s, run) {
    const frames = run.attributes.bladeCombat ? [] : null;
    const fight = towerBattle(s.tower, false, run.attributes, towerRandom(run), frames, towerLadder(run));
    run.combat = { floor: s.tower, turn: 0, phase: "start", playerHp: fight.hp, maxHp: fight.hp,
      enemyHp: fight.enemyHp, enemyMax: fight.enemyHp, damage: 0, taken: 0, healed: 0, critical: false, fight, frames };
  }
  function resolveTowerFloor(s, run, fight, t) {
    run.combat = null;
    run.battle = fight;
    if (!fight.win) {
      if (run.fastLoot) {
        for (const c of run.fastLoot) s.chests.push(c);
        delete run.fastLoot;
      }
      finishTowerRun(s, "defeat", t);
      s.tower = 1;
      return;
    }
    const rng = towerRandom(run);
    const int = (a, b) => a + Math.floor(rng() * (b - a + 1));
    const chest = towerDrop(s, s.tower, int, run.fastLoot || s.chests);
    fight.chestName = chest?.name ?? null;
    if (chest) {
      run.chests.push(chest.id);
      if (run.chestCounts) run.chestCounts[chest.tier]++;
    }
    run.cleared++;
    s.tower++;
  }
  function beginFastTower(s, run, t) {
    Object.assign(run, { mode: "fast", paused: false, startFloor: s.tower, cleared: 0, chests: [], chestCounts: [0, 0, 0, 0] });
    return runFastTower(s, run, t);
  }
  function runFastTower(s, run, t) {
    run.fastLoot ||= [];
    for (let i = 0; i < fastTowerChunk; i++) {
      const fight = run.combat?.fight || towerBattle(s.tower, false, run.attributes, towerRandom(run), undefined, towerLadder(run));
      resolveTowerFloor(s, run, fight, t);
      if (!fight.win) return { ok: true, kind: "loss", battle: fight };
    }
    run.nextAt = 0;
    return { ok: true, kind: "info" };
  }
  function advanceTowerCombat(s, run, t) {
    run.nextAt = t + towerPhaseMs;
    if (!run.combat) {
      beginTowerCombat(s, run);
      return;
    }
    const c = run.combat;
    if (c.phase === "attack" && (c.enemyHp > 0 || c.healed || c.taken)) {
      c.phase = "counter";
      c.playerHp = Math.max(0, Math.min(c.maxHp, c.playerHp - c.taken + c.healed));
    } else if (c.turn === c.fight.turns) {
      resolveTowerFloor(s, run, c.fight, t);
    } else {
      const frame = c.frames?.[c.turn];
      c.turn++;
      c.phase = "attack";
      c.damage = frame?.damage ?? Math.min(c.enemyHp, c.fight.attack);
      c.enemyHp = Math.max(0, c.enemyHp - c.damage);
      c.taken = frame?.taken ?? (c.enemyHp ? Math.min(c.playerHp, c.fight.enemyAtk) : 0);
      c.healed = frame?.healed || 0;
      c.critical = !!frame?.critical;
    }
  }
  function finishTowerRun(s, reason, t) {
    s.lastTowerRun = { ...s.towerRun, reason, finished: t };
    s.towerRun = null;
  }
  function hasBossRetry(s, rank) {
    return rank === 5 && s.bladeForge?.firstBossRetry === "ready";
  }
  // One gear plan per reward, drawn exactly like a forest victory.
  function pickGearPlan(plans, random) {
    let gearRoll = plans.length > 1 ? random() * 100 : 0;
    return plans.find(entry => {
      gearRoll -= entry.chance;
      return gearRoll < 0;
    }) ?? plans.at(-1);
  }
  function explorationBlade(s) {
    const item = blades.current(s);
    return { stage: gradeForLevel(item.level), level: item.level, name: blades.name(item), weaponKind: item.weaponKind ?? "sword" };
  }
  // Treasure and the cart's gear bundle: the victory's gear plan and ore, without boss or progress effects.
  function explorationLoot(s, rank, plan, random, affixRules, monsterRules, itemLevelRules) {
    const b = blades.state(s);
    b.equipmentVersion = 1;
    const overflow=[];
    const gearDrops = blades.rollGear(s, monsterRules===1 ? monsters.itemLevel(rank) : rank, null, random,
      plan.gear, false,100,affixRules===1,overflow,{monsterRules:monsterRules===1,itemLevel:itemLevelRules===1 ? rank : undefined});
    b.ore += 1;
    const loot = { gearDrops, materialPrize: ["각인석 +1",...overflow].join(" · ") };
    loot.bladePrize = blades.rewardText(loot);
    if (plan.outfit) Object.assign(loot, outfit.reward(s, { rank,affixRules,monsters:monsterRules,itemLevelRules }, random, true));
    return loot;
  }
  // Completing the next stage by exploration is progress; repeats change nothing.
  function completeExploration(s, rank, monsterRules=false) {
    const b = blades.state(s);
    if (rank !== b.cleared + 1) return false;
    b.cleared = rank;
    b.equipmentVersion = 1;
    s.huntBest = Math.max(s.huntBest, rank);
    const record = s.huntRecord ??= { version: 1, explored: [] };
    if (monsterRules) record.version=2;
    if (!record.explored.includes(rank)) {
      record.explored.push(rank);
      record.explored.sort((a, b) => a - b);
      if (record.version===2) record.explored=record.explored.slice(-36);
    }
    return true;
  }
  function explorationResult(entry, exploration, reward, extra = {}) {
    return { id: entry.id, ticketSource: entry.ticketSource, rank: entry.rank, blade: { ...entry.blade },
      health: { number: entry.number, hp: entry.maxHp, maxHp: entry.maxHp, enemyHp: 0, enemyMax: 0 },
      turns: 0, damageTaken: 0, ripostes: 0, reward, bonus: 0, exploration, ...extra };
  }
  function cartReceipt(last) {
    return { id: last.id, choice: last.exploration.choice, receiptId: last.receiptId, gold: last.reward };
  }
  function explorationEvent(e) {
    return { kind: e.kind, table: e.table, roll: e.roll, name: e.name };
  }
  function huntOutcome(last) {
    if (!last) return null;
    if (last.exploration) return "explored";
    return last.chestId ? "victory" : "defeat";
  }
  function artisanEligible(s) {
    const ledger = s.hunting?.exploration;
    return (ledger === undefined || explore.validLedger(ledger)) &&
      !["pending", "claimed"].includes(s.artisanCache?.status) && forgeItems.hasPermitTarget(s);
  }
  // Detail-view helper: the table the next opt-in start would use. No randomness, no mutation.
  function explorationPreview(s, rank, source, monsterRules) {
    const w = s.hunting;
    const cleared = s.bladeForge ? s.bladeForge.cleared : (s.huntBest || 0);
    const charge = source ?? (hasBossRetry(s, rank) ? "retry" : w && w.free > 0 ? "free" : "purchased");
    const stagePhase = explore.phase(rank, cleared);
    const none = { eligible: false, phase: stagePhase, foodPossible: false, table: null,
      odds: { combat: 100, treasure: 0, food: 0, cart: 0 } };
    if (!w || !explore.eligible({ explore: explore.version, combat: explore.combat, source: charge, rank, cleared,monsters:monsterRules }))
      return none;
    const ledger = w.exploration === undefined ? explore.freshLedger() : w.exploration;
    const valid = explore.validLedger(ledger);
    if (valid && !Number.isSafeInteger(ledger.consumed + 1)) return none;
    const after = valid ? { ...ledger, consumed: ledger.consumed + 1 } : ledger;
    const free = charge === "free" ? w.free - 1 : w.free;
    const foodPossible = valid && explore.foodPossible(after, free, hunting.cap);
    const cooling = valid ? ledger.cartCooldown > 0 : [1, 2].includes(ledger?.cartCooldown);
    const table = explore.tableKey(stagePhase, foodPossible, cooling);
    return { eligible: true, phase: stagePhase, foodPossible, table, odds: { ...explore.tables[table] } };
  }
  // Save format 12 (hand-over §4.1): the mark is set before anything of AS1-1 can be stored (a fight on the
  // rule clock, its result, an attack-speed affix, the mace's new pass-through) and is never cleared.
  function markAttackSpeed(s) {
    if (s.attackSpeed !== undefined) return;
    const fight = h => !!h && (onRuleClock(h) || h.powerVersion === asc.powerVersion ||
      (h.bladeCombat && (h.bladeCombat.mods?.haste !== undefined || ![25, 40].includes(h.bladeCombat.blockedDamagePercent ?? 25))));
    if (fight(s.hunt) || fight(s.lastHunt) || s.bladeForge?.items?.some(item => item.mods?.some(mod => mod.key === "haste")))
      s.attackSpeed = { version: 1 };
  }
  const mainCraftFields = [null, "first", "second", "rare"];
  const isCraftRare = item => item?.mods?.length >= 3 && affixes.rarity(item) === "rare";
  function wearsCraftRare(s) {
    const rack = s.bladeForge, kit = rack?.outfit;
    const blade = !recordGearRetired(s) && s.affixWallet?.journeyId && s.affixWallet.journeyId === "j:" + s.weapon?.recordId
      ? s.weapon : rack?.items.find(item => item.id === rack.equipped);
    const armor = rack?.armors?.find(item => item.id === rack.armorEquipped);
    return isCraftRare(blade) || isCraftRare(armor) ||
      !!kit?.items.some(item => isCraftRare(item) && Object.values(kit.equipped).includes(item.id));
  }
  function mainCraftHistory(s) {
    const record = s.mainEntry?.craft;
    const first = record?.first === true, second = record?.second === true, rare = record?.rare === true;
    // The published first-entry build stored a completed fitted choice in the wallet before the guide record existed.
    const fittedFinished = !!s.mainEntry && s.affixWallet?.fit === 2 && !s.affixWallet.pending;
    return { first, second, rare, rareWorn:record?.rareWorn === true || (!rare && !!s.mainEntry && wearsCraftRare(s)),
      engraved:first || second || rare || fittedFinished, spacing:record?.waitFor !== undefined };
  }
  function selectMainCraftTarget(s, id) {
    const record = s.mainEntry?.craft;
    if (!record?.waitFor || s.affixWallet?.pending) return false;
    const entry = af.list(s).find(candidate => candidate.id === id);
    if (!entry || affixes.kindOf(entry.item) === record.waitFor) return false;
    delete record.waitFor;
    return true;
  }
  const mainCraftGuide = {history:mainCraftHistory, select:selectMainCraftTarget};

  function noteMainCraft(s, action, result, pack, woreRare) {
    if (!s.mainEntry || !result.ok) return;
    if ((action === "affixUse" || action === "affixChoose") &&
        result.outcome === "added" && !result.journey && result.operationId &&
        result.id === result.before?.id && result.id === result.item?.id) {
      const prior = result.before.mods, lines = result.item.mods;
      const key = mainCraftFields[lines?.length];
      if (key && lines.length === prior.length + 1 &&
          prior.every((mod, i) => JSON.stringify(mod) === JSON.stringify(lines[i])) &&
          (key !== "rare" || isCraftRare(result.item))) {
        const record = s.mainEntry.craft ??= {version:1};
        if (key === "second" && !record.second && !record.rare && !record.rareWorn)
          record.waitFor = affixes.kindOf(result.item);
        record[key] = true;
        if (key === "rare") delete record.waitFor;
      }
    }
    const record = s.mainEntry.craft;
    if (action === "mapStep" && pack && result.mapDrops?.length && record?.waitFor)
      delete record.waitFor;
    if (!record?.rare && !record?.rareWorn && (woreRare || wearsCraftRare(s))) {
      const next = s.mainEntry.craft ??= {version:1};
      next.rareWorn = true;
      delete next.waitFor;
    }
  }
  const nextGear = () => nextGearGuide ??= (typeof module !== "undefined" ? require("./next-gear-guide.js") : createNextGearGuide)(api);
  let nextGearGuide;
  function perform(s, ...rest) {
    if (!firstJourney.growthAllowed(s,rest[0],rest[1]))
      return {ok:false,message:"첫 여정의 안내를 먼저 완료하세요."};
    const activeField = s.mapHunt?.run?.firstJourney==="field" && s.mapHunt.run.stage===undefined ? s.mapHunt.run : null;
    const before = activeField && [activeField.hero.bladeId,activeField.hero.armorId];
    // BC1 §5.3: a version 13 pack is rebuilt whenever the gear a command left differs from the sealed one (not a list of commands).
    const pack = !activeField && s.mapHunt?.run?.stage==="field" ? s.mapHunt.run : null;
    // GT1 §4.2 BG5: the stage boss fight in progress takes the gear a command left too (not the first journey's boss).
    const bossFight = !pack && s.mapHunt?.run?.stage==="boss" && !s.mapHunt.run.firstJourney ? s.mapHunt.run : null;
    // Titles (docs/profile/plan.md §7.2): held as soon as their record stands, written here and nowhere else. Only a title
    // this command reached is announced (result.titles) — not one an older save already met, and none during the first journey.
    const titlesBefore = s.profile ? profileRules.met(s, firstJourney.graduated(s)) : null;
    // A pre-guide save can already be wearing a rare item when the first command removes it.
    const woreRare = !!s.mainEntry && !s.mainEntry.craft?.rare &&
      !s.mainEntry.craft?.rareWorn && wearsCraftRare(s);
    const otherPartBefore = s.mainEntry && nextGear().before(s, rest[0], rest[1]);
    const hadLegacyHunt = !!s.recordGearRetirement && !!s.hunt;
    const result = performAction(s, ...rest);
    if (result.ok) {
      af.releaseRetiredEmber(s);
      if (hadLegacyHunt && !s.hunt) retireRecordGear(s, rest[2]);
    }
    if (result.ok && guideEngine.active(s)) guideAfter(s, rest, result);
    if (s.mainEntry) nextGear().record(s, rest[0], otherPartBefore, result, pack);
    noteMainCraft(s, rest[0], result, pack, woreRare);
    if (result.ok && firstJourney.growing(s)) firstJourney.growthChanged(s,rest[0]);
    if (result.ok && titlesBefore && s.profile) {
      const got = profileRules.collect(s, firstJourney.graduated(s)).filter(id => !titlesBefore.includes(id));
      if (got.length && !firstJourney.active(s)) result.titles = got.map(id => profileRules.titleOf(id).name);
    }
    const fighting = pack ?? bossFight;
    if (result.ok && fighting && s.mapHunt?.run?.id === fighting.id) {
      const sealedRecordWeapon = recordGearRetired(s) && fighting.hero?.bladeId?.startsWith("j:");
      // Let the first encounter saved with the retired weapon finish before the pack switches gear; a boss fight
      // saved with it goes to its end as it was sealed (docs/record-gear-retirement.md).
      if (sealedRecordWeapon ? pack && result.mapDrops?.length : fighting === s.mapHunt.run && !String(rest[0]).startsWith("map"))
        mapRules.rearmField(s.mapHunt.run,mapSnapshot(s,{armorRule:2,heroLevel:heroLevel.BASE}));
    }
    // Keep a placeholder while a sealed encounter still refers to it.
    if (result.ok && s.mainEntry && ["bladeEquip", "bladeArmorEquip", "forgeItemEquip", "mapStep", "mapRetreat", "mapStage"].includes(rest[0])) {
      const rack = blades.state(s), hero = s.mapHunt?.run?.hero;
      if (rack.equipped !== "b1" && hero?.bladeId !== "b1" && rack.items[0]?.firstJourneyEmpty) rack.items.shift();
      if (rack.armorEquipped !== "a1" && hero?.armorId !== "a1" && rack.armors[0]?.firstJourneyEmpty) rack.armors.shift();
    }
    if (result.ok && activeField && activeField===s.mapHunt?.run && (before[0]!==blades.current(s).id ||
        before[1]!==blades.currentArmor(s).id || ["forgeItemEnhance","firstJourneyTrain","affixUse"].includes(rest[0])))
      mapRules.rearmFirstField(activeField,mapSnapshot(s,{armorRule:2,heroLevel:heroLevel.BASE}));
    markAttackSpeed(s);
    return result;
  }
  // GA1 (docs/tutorial-growth/guide-board-apply/plan.md §4): what the guide engine needs from the rules. conditions: what
  // a regular pack of that stage seals for its gear rolls when it starts now (map-expedition.js startStage).
  // Slots left in a rack, its spare ones included (docs/salvage-awakening/plan.md §6). A first challenge in progress holds
  // back what its win hands over.
  const giftSlots = stage => stage === 1 ? 2 : 1;
  function rackRoom(s, slot) {
    const forge = s.bladeForge, run = s.mapHunt?.run;
    const free = slot === "outfit" ? salvage.room(forge?.outfit?.items.length ?? 0, outfit.capacity) :
      salvage.room((slot === "armor" ? forge?.armors : forge?.items)?.length ?? 0, blades.rackCapacity);
    return run?.stage === "boss" && run.first === 1 ? free - giftSlots(run.tier) : free;
  }
  // The rack that stops a first challenge of that stage, by its word; "" when all three have room for the win.
  const rackWords = {weapon:"무기", armor:"흉갑", outfit:"원소 장비"};
  const crowded = (s, stage) => rackWords[Object.keys(rackWords).find(slot => rackRoom(s, slot) < giftSlots(stage))] ?? "";
  const rackStatus = s => Object.keys(rackWords).map(slot => {
    const forge = s.bladeForge, count = (slot === "outfit" ? forge?.outfit?.items : slot === "armor" ? forge?.armors : forge?.items)?.length ?? 0;
    const capacity = slot === "outfit" ? outfit.capacity : blades.rackCapacity;
    return {slot, name:rackWords[slot], count, capacity, spare:salvage.spare, used:Math.max(0, count - capacity)};
  });
  const guideDeps = {
    room:rackRoom,
    grant:mapRewards.grantEquipment, ensureWallet:s => af.wallet(s),
    conditions:tier => ({tier, itemLevelRules:1, drops:dropTables.latest(), ...awakeningRules.dropSeal, salvage:1}),
    stage:s => expeditions.stageOf(expeditions.status(s)), gauge:s => expeditions.gauge(s, mapRules),
  };
  // GA1 materials "장비 분해" and "각성": whether there is a piece to do it with (docs/awaken-early/plan.md §3.8). Taking
  // apart asks for the plain gear the guide's own cleanup picks; awakening looks at the worn weapon, then the worn chest.
  // Too few stones is not a missing piece while there is gear to take apart: {short, held, cost} says how many.
  guideDeps.able = (s, action, slot) => {
    const spare = () => forgeItems.bulkAny(s, salvage.defaults.guide);
    if (action === "salvage") return spare() || null;
    if (action !== "awaken") return null;
    const found = forgeItems.list(s).filter(({type, wornSlot}) => wornSlot && (type === "blade" || type === "chest")).map(entry =>
      ({entry, slot:entry.type === "blade" ? "weapon" : "armor", offer:awakening.quote(s, entry.id)}))
      .filter(one => (!slot || slot === one.slot) && (one.offer.ok || one.offer.short))
      .sort((a, b) => Number(b.slot === "weapon") - Number(a.slot === "weapon"));
    const best = found.find(one => one.offer.ok) ?? (found.length && spare() ? found[0] : null);
    if (!best) return null;
    const {ok, held, cost} = best.offer;
    return {slot:best.slot, item:best.entry.id, ...(ok ? {} : {short:true, held, cost})};
  };
  // What a guide stands after and what passes it (GuideEngine.materials waits and passes).
  guideDeps.met = (s, key) => {
    if (key === "firstEmber") {
      if (!((s.mapHunt?.highest ?? 0) >= 1) || s.affixWallet?.pending) return false;
      return mainCraftHistory(s).engraved || !s.affixWallet?.counts?.[0] ||
        !af.list(s).some(entry => !entry.id.startsWith("j:") && !(entry.item.mods || []).length && !af.quote(s, entry.id, 1).reason);
    }
    if (key === "awakened") return s.mainEntry?.awakeningGuide === "done" || forgeItems.list(s).some(({item}) => item.awakening > 0);
    if (key === "stones") { const body = guideDeps.able(s, "awaken", ""); return !!body && !body.short; }
    return false;
  };
  const guideEnv = (s, random) => ({deps:guideDeps, random, auto:s.apprentice?.auto !== false});
  const gearSlot = id => ({b:"weapon", a:"armor"})[String(id ?? "")[0]] ?? "";
  // After a command that succeeded: its guide event, then whatever moves by itself (a state met, an automatic reward).
  // Kills are counted inside the map command, where their loot is listed. What a guide paid rides on result.guidePaid.
  function guideAfter(s, [act, arg, , random = Math.random], result) {
    const env = guideEnv(s, random), paid = [];
    const fire = (name, info) => paid.push(...guideEngine.event(s, name, info, env));
    if (act === "mapBoss" && s.mapHunt?.run?.first === 1) fire("bossChallenge");
    else if (act === "mapStep" && result.mapPack === "bossWon" && s.mapHunt?.last?.first === 1) fire("bossWin");
    else if (act === "fieldGrowthTrain") fire("train");
    else if (act === "bagGearSalvage") fire("salvage", {count:result.count});
    else if (act === "forgeItemSalvage") fire("salvage");
    else if (act === "equipmentAwaken") fire("awaken", {slot:gearSlot(arg?.id)});
    else if (act === "forgeItemEnhance" || act === "fieldGrowthEnhance") { const slot = gearSlot(arg?.id); if (slot) fire("enhance", {slot}); }
    else if (act === "bladeEquip" || act === "bladeArmorEquip" || act === "forgeItemEquip") {
      const slot = act === "bladeEquip" ? "weapon" : act === "bladeArmorEquip" ? "armor" : gearSlot(arg?.id);
      if (slot) fire("equip", {slot});
    }
    paid.push(...guideEngine.settle(s, env));
    if (paid.length) result.guidePaid = [...(result.guidePaid ?? []), ...paid];
  }
  const firstJourneyClosed = ["trial", "startTower", "fastTower", "autoMine", "dive"];
  const fieldGrowthActions = ["fieldGrowthTrain", "fieldGrowthEnhance", "fieldGrowthRiskAck"];
  const fieldGrowthAttempt = s => s.fieldGrowth?.attempt ?? 0;

  function fieldGrowthQuote(s, kind) {
    const run = s.mapHunt?.run;
    // GT1 §4.2 BG1: the stage boss fight quotes like a pack does. The first journey's maps do not (BG6).
    if (!run || !["field", "boss"].includes(run.stage) || run.phase !== "combat" || run.version < mapRules.stageVersion ||
        run.firstJourney || firstJourney.fieldOpen(s) || s.affixWallet?.pending) return null;
    const context = {kind, tier:run.tier, runId:run.id, attempt:fieldGrowthAttempt(s)};
    const limitReached = context.attempt >= Number.MAX_SAFE_INTEGER ? "성장 기록 한도에 도달했습니다." : "";
    if (firstJourney.drills.includes(kind)) {
      const count = firstJourney.trainingSteps(s)[kind], cost = firstJourney.trainingCost, limit = firstJourney.trainingLimit;
      const blocked = limitReached || (count >= limit ? "수련을 마쳤습니다." : s.gold < cost ? "골드가 부족합니다." : "");
      return {...context, cost, count, limit, gain:firstJourney.effect[kind], blocked};
    }
    if (kind !== "weapon" && kind !== "armor") return null;
    const worn = kind === "weapon" ? blades.current(s) : blades.currentArmor(s);
    const quote = forgeItems.quote(s, worn.id);
    if (!quote?.wornSlot) return {...context, slot:kind, blocked:"착용 중인 장비가 없습니다."};
    return {...quote, ...context, slot:kind,
      blocked:limitReached || quote.enhanceBlocked || (s.gold < quote.cost ? "골드가 부족합니다." : "")};
  }

  function recordFieldGrowth(s) {
    const record = s.fieldGrowth ??= {version:1, attempt:0, steps:firstJourney.trainingSteps(s), enhanced:false};
    record.attempt = Math.min(Number.MAX_SAFE_INTEGER, record.attempt + 1);
    return record;
  }

  // GT1 §4.3: may the growth panel open on this save, and if not, why. Not "is a fight running" — the panel opens between
  // packs and after a defeat too; only the quote says whether a button can act now.
  //   journey: the first journey (its own training and enhancing)   pending: a refinement waits to be paid
  //   legacy:  a hunt the panel does not serve (the older map rules, the old hunt screen, the stage rules switched off)
  function fieldGrowthGate(s) {
    const run = s.mapHunt?.run;
    if (firstJourney.fieldOpen(s) || run?.firstJourney) return {ok:false, reason:"journey"};
    if (s.affixWallet?.pending) return {ok:false, reason:"pending"};
    if (!mapRules.stageAdmissible() || s.hunt || (run && run.version < mapRules.stageVersion)) return {ok:false, reason:"legacy"};
    return {ok:true};
  }

  const fieldGrowth = {
    quote:fieldGrowthQuote,
    gate:fieldGrowthGate,
    history:s => ({trained:Object.values(firstJourney.trainingSteps(s)).some(n => n > 0), enhanced:s.fieldGrowth?.enhanced ?? false}),
  };

  const recordGearActions = new Set(["adoptSword", "journeyForge", "journeyBulk", "promoteSword", "altar"]);
  const legacyForgeActions = new Set(["beginPath", "routeSupply", "routeFinish", "reforge", "attune", "breathForge",
    "hireEscort", "finalStart", "finalMove", "craftStart", "craftMove", "craftInherit", "craftFinish", "recoverEdge",
    "restorePeak", "focusEnhance", "doubleStrike", "enhance", "temperStart", "temper", "sell", "keep", "rebirth", "fuse"]);
  function performAction(s, act, arg, t = Date.now(), random = Math.random, pressedAt = t) {
    settle(s, t);
    const fail = (message) => ({ ok: false, message });
    if (recordGearRetired(s) && (recordGearActions.has(act) ||
        (typeof act === "string" && act.startsWith("affix") && typeof arg?.id === "string" && arg.id.startsWith("j:")) ||
        (legacyForgeActions.has(act) && (arg === "armor" || isJourneyGear(s, s.weapon))))) {
      return fail("기록 장비와 전용 작업이 종료되었습니다.");
    }
    if (act === "soulRebirth" &&
        [...blades.state(s).items,...blades.armors(s)].some(item=>item.id===arg?.id&&firstJourney.requiredItem(s,item)))
      return fail(firstJourney.protectedReason);
    const success = (message, kind = "info") => {
      s.log.unshift({ message, time: t, kind });
      s.log.length = Math.min(s.log.length, 30);
      return { ok: true, message, kind };
    };
    const int = (a, b) => a + Math.floor(random() * (b - a + 1));
    // Carry the enhancement outcome to the screen; a destroy also names the level it fell from.
    const forged = (result) => {
      const done = success(result.message, result.kind);
      if (result.outcome) done.outcome = result.outcome;
      if (result.from !== undefined) done.from = result.from;
      // A destroy says what became of the slot: lost, emptied, a spare equipped or iron granted.
      for (const key of ["fate", "nextId", "slot"]) if (result[key] !== undefined) done[key] = result[key];
      return done;
    };
    if (act === "affixReroll" || act === "affixChoose") {
      const result = af.cardAction(s, act, arg, random);
      if (s.mainEntry && act === "affixChoose" && result.ok && result.n === 5 && awakeningRules.managed(result.item))
        s.mainEntry.extraAwakeningCraft = true;
      return result;
    }
    if (s.affixWallet?.pending) return fail("대장간에서 새길 카드를 먼저 선택하세요.");
    if (act === "essenceSource") return essence.choose(s,arg?.kind);
    if (act === "essenceCraft") return essence.craft(s, arg, random);
    if (act === "nextGearDefer") return nextGear().defer(s, arg);
    if (act === "firstJourneyNotice") {
      const result = firstJourney.confirmNotice(s,arg);
      return result.ok ? {ok:true,message:""} : fail(result.message);
    }
    if (act === "firstJourneyGuide") {
      const result=firstJourney.claim(s,arg,blades);
      return result.ok?success(result.message,result.kind):fail(result.message);
    }
    if (act === "firstJourneyTrain" || act === "firstJourneyClaim") {
      const result = firstJourney.act(s, act, arg, blades);
      return result.ok ? success(result.message, result.kind) : fail(result.message);
    }
    if (act === "firstJourneyOpen") {
      // Stage admission and settlement share one commit, including failure.
      if (firstJourney.growing(s)) {
        const draft=structuredClone(s);
        const opened=firstJourney.openWorld(draft,arg);
        if (!opened.ok) return fail(opened.message);
        const entered=performAction(draft,"mapStart",{stageRules:1,tier:1,serial:draft.hunting.serial+1},t,random);
        if (!entered.ok || draft.mapHunt?.run?.stage!=="field") return fail(entered.message || "1단계 진입을 확인하세요.");
        Object.assign(s,draft);
        return success(opened.message,opened.kind);
      }
      const result = firstJourney.openWorld(s, arg);
      return result.ok ? success(result.message, result.kind) : fail(result.message);
    }
    if (act === "bagGearSalvage") {
      const result = forgeItems.bulkSalvage(s, arg);
      if (result.ok) success(result.message, result.kind);
      return result;
    }
    if (act === "gearLock") return forgeItems.lock(s, arg);
    if (act === "salvageFilter") return salvage.saveFilter(s, arg?.filter);
    if (act === "salvageAuto") return salvage.saveAuto(s, arg);
    if (act === "baseCopyExchange") {
      const result = mapRewards.baseCopySupply.exchange(s, arg ?? {});
      if (result.ok) {
        af.wallet(s);
        s.itemLevelVersion = 1;
        success(result.message);
      }
      return result;
    }
    // The guide's own "나중에": it ends without its reward, in the engine's ledger only.
    if (act === "guideLater")
      return guideEngine.putOff(s, typeof arg === "string" ? arg : arg?.id).ok ? {ok:true, message:""} : fail("안내가 바뀌었습니다.");
    if (act === "equipmentAwaken") {
      const result = awakening.perform(s, arg);
      if (result.ok) {
        if (s.mainEntry) s.mainEntry.awakeningGuide = "done";
        success(result.message, result.kind);
      }
      return result;
    }
    if (act === "equipmentDrawReview") return equipmentDraw.review(s,arg?.id);
    if (act === "guideRewardClaim") {
      // A finished main guide pays once (docs/diamond-draw/plan.md §5.2). No window opens and no world random is used.
      const id = typeof arg === "string" ? arg : arg?.id;
      // GA1 plan §4.3: the engine's current guide takes the press; any other id is the diamond ledger's.
      if (guideEngine.owns(s, id)) {
        const paid = guideEngine.claim(s, id, guideEnv(s, random));
        if (!paid.ok) {
          const reasons = {limit:"골드 보관 한도에 도달했습니다.", room:"보관함에 자리가 없습니다. 장비를 정리하고 받으세요.",
            diamondLimit:"다이아 보유 한도에 도달했습니다. 다이아를 사용하고 받으세요.", diamondHistory:"다이아 수령 기록 한도에 도달했습니다."};
          return fail(reasons[paid.reason] ?? "받을 수 있는 가이드 보상이 없습니다.");
        }
        return {...success(paid.message), guideClaim:id, guidePaid:paid.paid};
      }
      if (guideEngine.active(s) && guideEngine.assignsDiamond(id)) return fail("받을 수 있는 가이드 보상이 없습니다.");
      const result = diamond.claim(s, id);
      if (result.ok) success(result.message);
      return result;
    }
    if (act === "equipmentDraw") {
      const result = equipmentDraw.perform(s, arg);
      if (result.ok) {
        af.wallet(s);
        s.itemLevelVersion = 1;
        success(result.message);
      }
      return result;
    }
    if (act === "testGrantEmbers") {
      const wallet = af.wallet(s);
      if (wallet.counts.some(count => !Number.isSafeInteger(count + 10)) ||
          !Number.isSafeInteger(wallet.revision + 1)) return fail("불씨 보유 한도에 도달했습니다.");
      wallet.counts = wallet.counts.map(count => count + 10);
      wallet.revision++;
      return success("불씨 10종을 각각 10개 받았습니다.");
    }
    if (skillLoadout.actions.includes(act)) return skillLoadout.act(s, act, arg);
    if (skillDraw.actions.includes(act)) return skillDraw.act(s, act, arg);
    if (expeditions.actions.includes(act)) {
      const result = expeditions.perform(s, act, arg, t, random, {
        rules:mapRules, rewards:mapRewards, salvage, crowded, skillLoadout, skillDraw, equipmentDraw, essence, snapshot:mapSnapshot, routeTask, blades,
        grantEmbers:af.grant, bladePrizeGold, forestYield, foodCap:hunting.cap,
        goldMultiplier:time=>live.forestMultiplier(time)*live.current.balance.journeyForestGold/1400,
        exploration: explore, foodAvailable: () => false, ensureWallet:af.wallet,
        guideCovers:slot => guideEngine.covers(slot),
        guideKill:(state, run, rng) => guideEngine.event(state, "kill", {stage:run.tier}, {...guideEnv(state, rng), run}),
        // The comparison score the forge shows for a piece just received (0 when the piece is not on a rack).
        gearScore:(state, it) => { const e = it.itemId ? forgeItems.list(state).find(x => x.id === it.itemId) : null, n = e ? compareGear(state, e.item, e.type)?.score : 0;
          return Number.isFinite(n) && n > 0 ? Math.min(Number.MAX_SAFE_INTEGER, Math.round(n)) : 0; },
      });
      if (result.ok && result.message) success(result.message, result.kind);
      return result;
    }
    // docs/first-craft-cards/plan.md §4.5 (PD 2026-12-10): the tower, the trial and the mine belong to the open world; while
    // the first journey's forest is open their fights would meet the first craft's lines outside the map's rules.
    if (firstJourneyClosed.includes(act) && firstJourney.fieldOpen(s)) return fail("첫 여정을 먼저 마치세요.");
    if (act === "huntStart" && s.mapHunt?.run) return fail("진행 중인 지도를 먼저 마치세요.");
    if (act === "affixUse") {
      const result=af.use(s,arg,random);
      if (result.ok) success(result.message,result.kind);
      return result;
    }
    if (["affixForge","affixPromote","affixEquip"].includes(act)) {
      if (act==="affixEquip" && typeof arg?.id==="string" && arg.id.startsWith("j:") && arg.id!=="j:"+s.weapon.recordId) {
        const q=af.quote(s,arg.id,1);
        const index=s.bag.findIndex(i=>i.recordId && "j:"+i.recordId===arg.id);
        if (!q.token || q.token!==arg.token || index<0) return fail("보관된 검을 다시 선택하세요.");
        const result=performAction(s,"equip",index,t,random,pressedAt);
        if (!result.ok) return result;
        af.wallet(s).journeyId=arg.id;
        af.wallet(s).revision++;
        return success("선택한 검을 사냥에 착용했습니다.");
      }
      if (arg?.id==="j:"+s.weapon.recordId && act!=="affixEquip") {
        if (af.quote(s,arg.id,1).token!==arg.token) return fail("검이 바뀌었습니다.");
        const result=performAction(s,act==="affixForge"?"journeyForge":"promoteSword",act==="affixForge"?"weapon":arg.trait??0,t,random,pressedAt);
        if (result.ok) af.wallet(s).revision++;
        return result;
      }
      const result=af.grow(s,act,arg,random);
      if (result.ok) success(result.message);
      return result;
    }
    const fieldAction = fieldGrowthActions.includes(act);
    if (fieldAction) {
      const quote = fieldGrowthQuote(s, arg?.kind);
      if (!quote || quote.tier !== arg.tier || quote.runId !== arg.runId || quote.attempt !== arg.attempt)
        return fail("현재 전투와 성장 단계를 다시 확인하세요.");
      if (quote.blocked) return fail(quote.blocked);
      if (act === "fieldGrowthTrain") {
        if (!firstJourney.drills.includes(quote.kind)) return fail("수련할 능력을 다시 확인하세요.");
        s.gold -= quote.cost;
        const record = recordFieldGrowth(s);
        record.steps[quote.kind] = quote.count + 1;
        const label = {attack:"공격", life:"체력", guard:"방어"}[quote.kind];
        return success(label + " 수련 " + record.steps[quote.kind] + "/" + quote.limit);
      }
      if (!quote.item || quote.id !== arg.id || quote.token !== arg.token)
        return fail("착용 장비와 강화 조건을 다시 확인하세요.");
      if (act === "fieldGrowthRiskAck") {
        if (!quote.risk?.noticeNeeded) return fail("강화 파괴 안내를 다시 확인하세요.");
        act = "forgeRiskAck";
        arg = undefined;
      } else {
        act = "forgeItemEnhance";
        arg = {id:quote.id, token:quote.token};
      }
    }
    if (act === "forgeRiskAck") {
      // Confirms the one-time destroy notice. Nothing else changes, and repeating it is harmless.
      if (arg !== undefined) return fail("강화 파괴 안내를 다시 확인하세요.");
      // A version 1 record confirmed the earlier rule (level reset only); its counters carry over.
      if (s.forgeRisk?.version !== 2)
        s.forgeRisk = { version: 2, attempts: s.forgeRisk?.attempts || 0, breaks: s.forgeRisk?.breaks || 0 };
      if (fieldAction) recordFieldGrowth(s);
      return { ok: true, message: "", kind: "info" };
    }
    if (["forgeItemEnhance", "forgeItemEquip", "forgeItemSell", "forgeItemSalvage"].includes(act)) {
      endgame.record(s);
      const result = forgeItems.act(s, act, arg, random, payForgeFee);
      if (!result.ok) return result;
      if (act==="forgeItemEquip" && arg.slot==="weapon" && s.affixWallet) delete s.affixWallet.journeyId;
      if (act === "forgeItemEnhance") {
        if (fieldAction || s.fieldGrowth || s.mainEntry) recordFieldGrowth(s).enhanced = true;
        const {item, type} = result;
        if (type === "blade") s.best = Math.max(s.best, item.level);
        if (type !== "outfit" && item.level === 20) endgame.record(s);
        refreshHuntGear(s, result.huntRef ?? item.id);
      }
      return forged(result);
    }
    if (typeof act==="string" && act.startsWith("outfit")) {
      const result=outfit.act(s,act,arg,random,payForgeFee);
      return result.ok ? forged(result) : result;
    }
    const soulAction=typeof act==="string" && act.startsWith("soul");
    if (soulAction || (typeof act === "string" && act.startsWith("blade"))) {
      const armorAction=act.startsWith("bladeArmor");
      const workshopAction=armorAction ? act.replace("bladeArmor","blade") : act;
      const workshop=workshopAction.startsWith("bladeWork") || workshopAction.startsWith("bladeFinal");
      const target=armorAction ? blades.currentArmor(s) : blades.current(s);
      endgame.record(s);
      const result=soulAction ? endgame.act(s,act,arg,random) :
        workshop ? bladeWorkshop(s,workshopAction,arg,t,random,pressedAt,target) : blades.act(s,act,arg,random,payForgeFee);
      if (!result.ok) return result;
      if (act==="bladeEquip" && s.affixWallet) delete s.affixWallet.journeyId;
      const changedId=soulAction ? arg?.id : target.id;
      const changedStats=["bladeForge","bladeEtch","bladePolish","bladeWorkFinish","bladeFinalMove","soulTransfer","soulChoose","soulAscend"].includes(workshopAction) || act==="bladeArmor";
      if (changedStats) refreshHuntGear(s, result.huntRef ?? changedId);
      if (act==="bladeForge" || act==="bladeWorkFinish" || act==="bladeFinalMove") {
        s.best=Math.max(s.best,blades.current(s).level);
      }
      if (target.level===20) endgame.record(s);
      return forged(result);
    }
    const type = arg === "armor" ? "armor" : "weapon";
    const g = s[type];
    const validIndex = (list, index) =>
      Number.isInteger(index) && index >= 0 && index < list.length;
    const chanceGrade = () => {
      const r = random();
      return r < 0.005 ? 3 : r < 0.035 ? 2 : r < 0.2 ? 1 : 0;
    };
    if (act === "enhance" && s.journeyEconomy && (type === "armor" || isJourneyGear(s, g))) {
      act = "journeyForge";
      arg = type;
    }
    switch (act) {
      case "adoptSword": {
        if (!canAdoptSword(s)) return fail("현재 검의 기록을 확인하세요.");
        s.previousSwordRecord = s.swordRecord;
        startSwordRecord(s, "successor");
        s.weapon.journeyBlade = true;
        s.swordRecord.promotionVersion = 2;
        return success("장착한 검의 여정을 시작합니다.");
      }
      case "journeyForge":
      case "journeyBulk": {
        const plan = journeyForge(s, arg);
        if (!plan) return fail("재련할 장비를 확인하세요.");
        if (g.finalTrial) return fail("진행 중인 돌파를 먼저 마치세요.");
        const bulk = act === "journeyBulk";
        const to = bulk ? plan.bulk : plan.next;
        if (plan.next <= g.level) return fail("다음 공정 또는 승급 조건을 확인하세요.");
        const cost = bulk ? plan.bulkCost : plan.cost;
        if (to <= g.level || s.gold < cost) return fail("재련할 골드가 부족합니다.");
        const from = g.level;
        payForgeFee(s, cost);
        s.attempts++;
        if (type === "armor") g.journeyArmor = true;
        const chance = bulk ? plan.bulkSuccess : plan.success;
        if (chance < 100 && random() >= chance / 100)
          return success("재련 실패 · +" + from + " 유지 · " + cost.toLocaleString() + " G", "loss");
        g.level = to;
        if (type === "weapon") {
          recordWeapon(s);
          applyHuntWeaponUpgrade(s);
          const r = s.swordRecord;
          r.recent.unshift({ from, to, at: t, safe: true });
          r.recent.length = Math.min(30, ++r.hits);
        }
        s.hits++;
        return success("재련 성공 · +" + from + " → +" + to + " · " + cost.toLocaleString() + " G", "win");
      }
      case "chooseSwordTrait":
      case "promoteSword": {
        const plan = journeyForge(s, "weapon");
        const choosing = act === "chooseSwordTrait";
        if (s.weapon.finalTrial) return fail("진행 중인 돌파를 먼저 마치세요.");
        if (!(choosing ? plan?.canChooseTrait : plan?.canPromote)) return fail("검의 제작 공정과 강화 단계를 확인하세요.");
        if (![0,1,2,3,"0","1","2","3"].includes(arg)) return fail("승급 선택을 확인하세요.");
        if (choosing) {
          s.weapon.journeyTrait = Number(arg);
          return success("검 특성 · " + journey.bladeTraits[Number(arg)], "win");
        }
        const from = s.weapon.grade, to = from + 1;
        if (to === 2) s.weapon.journeyTrait = Number(arg);
        s.weapon.grade = to;
        return { ...success(grades[to] + " · " + name(s.weapon), "win"), promotion:{from,to} };
      }
      case "craftHuntLining": {
        if (!s._save || arg?.generation !== s._save.generation || arg.revision !== s._save.revision ||
            arg.expectedLevel !== s.huntLining) return fail("제작 상태가 바뀌었습니다. 현재 단계를 확인하세요.");
        const cost = liningCosts[s.huntLining];
        if (!cost || s.forestFiber < cost) return fail(cost ? "숲결 섬유가 부족합니다." : "안감이 완성되었습니다.");
        s.forestFiber -= cost;
        s.huntLining++;
        return success("숲 방호 안감 " + s.huntLining + "단계 완성", "win");
      }
      case "openChest": {
        const index = (s.chests || []).findIndex((c) => c.id === arg);
        if (index < 0) return fail("이미 열었거나 보관함에 없는 상자입니다.");
        const c = s.chests[index];
        if (c.source === "tower") {
          const result = openTowerSelection(s, [c]);
          return result.ok ? success(result.message, "win") : result;
        }
        const credited = creditChest(s, c);
        if (!credited.ok) return fail(credited.message);
        s.chests.splice(index, 1);
        return success("보물상자 개봉 · " + c.gold.toLocaleString() + " G", "win");
      }
      case "beginPath": {
        const w = s.weapon,
          recipe = s.inheritedRecipe;
        if (!s.rebirths || !recipe || w.route || w.level >= 15)
          return fail("시작할 전승 수련이 없습니다.");
        w.route = { trait: recipe.trait, index: recipe.index, learned: 0, step: 0, progress: 0 };
        recordWeapon(s);
        return success(journeys[recipe.trait].name + " 수련 시작");
      }
      case "routeSupply":
      case "routeFinish": {
        const task = routeTask(s);
        const supply = act === "routeSupply";
        if (arg && Number(arg) !== task?.target) return fail("수련 목표가 바뀌었습니다.");
        if (!task?.open || !(supply ? task.canSupply : task.ready))
          return fail("수련 조건을 먼저 달성하세요.");
        if (supply) s.unclaimed -= task.supplyGold;
        else if (s.weapon.route.trait === "yield") s.shards -= task.needed;
        if (task.target <= 7) s.weapon.route.learned = task.target;
        s.weapon.level = task.target;
        recordWeapon(s);
        return success("전승 수련 완료 · 검 +" + task.target, "win");
      }
      case "reforge": {
        const options = reforgeOptions(s);
        if (!options || !["blank", "copy"].includes(arg))
          return fail("이 검에서 사용할 수 있는 초벌본이 없습니다.");
        const { pattern: p, copyFee } = options;
        const copy = arg === "copy";
        if (copy && (copyFee === null || s.gold < copyFee))
          return fail("첫 연마 기록과 마감 비용이 필요합니다.");
        const w = s.weapon;
        if (copy) {
          payForgeFee(s, copyFee);
          w.marks = [p.mark];
          if (p.grind) w.grind = [...p.grind];
        }
        w.level = copy ? craft.stages[0].target : p.level;
        w.route = { trait: p.trait, index: p.index, learned: p.level, step: 0, progress: 0 };
        w.seal = { key: p.seal, uses: 0, beats: 0 };
        delete w.pattern;
        recordWeapon(s);
        return success(
          "초벌본 재제작 · +" +
            w.level +
            " · " +
            (copy ? craft.traits[p.mark].name : "칼날 특성 새로 선택"),
          "win",
        );
      }
      case "attune": {
        if (
          !s.rebirths ||
          !Object.prototype.hasOwnProperty.call(techniques, arg) ||
          !s.imprints[arg] ||
          s.weapon.seal ||
          s.weapon.level >= 20
        )
          return fail("이 검에는 해금한 주각인 하나를 새길 수 있습니다.");
        s.weapon.seal = { key: arg, uses: 0, beats: 0 };
        return success(imprints[arg][0] + " 주각인 · " + techniques[arg].name + " 습득");
      }
      case "breathForge":
      case "hireEscort": {
        const key = act === "breathForge" ? "lung" : "land";
        if (!techniqueAvailable(s, key)) return fail("각인 기술의 사용 조건을 확인하세요.");
        const seal = s.weapon.seal;
        seal.uses++;
        if (key === "land") {
          s.unclaimed -= 2000;
          seal.escort = true;
          return success("수비대 도착 · 다음 하락 또는 파괴 1회 보호");
        }
        seal.beats = 0;
        s.weapon.level++;
        recordWeapon(s);
        return success("호흡 단조 완료 · 검 +" + s.weapon.level, "win");
      }
      case "finalStart": {
        if (!finale.start(s, arg, price, t, random)) return fail("검의 특성, 진행 중인 돌파, 시작 비용을 확인하세요.");
        earnSmithXp(s, s.weapon.finalTrial.fee);
        return success(finale.methods[arg].name + " 시작");
      }
      case "finalMove": {
        const w = s.weapon,
          f = w.finalTrial;
        const gold = s.gold;
        const result = finale.move(s, arg, price, t, pressedAt);
        if (!result) return fail("돌파 수련 상태와 보유 재료를 확인하세요.");
        if (gold > s.gold) earnSmithXp(s, gold - s.gold);
        if (result.outcome === "continue") return { ok: true, kind: "training", message: "" };
        const method = finale.methods[f.key].name;
        delete w.finalTrial;
        if (result.outcome === "cancel") return success("납품 계획을 취소했습니다.");
        s.attempts++;
        if (result.outcome === "win") {
          w.level = 20;
          w.finishMethod = f.key;
          s.hits++;
          recordWeapon(s);
          return success(method + " 완성 · " + name(w) + " +20", "win");
        }
        if (f.key === "edge") {
          w.forgePeak = 19;
          w.level = 18;
          s.forgeClues = (s.forgeClues || 0) + 1;
          return success(method + " 실패 · " + result.note + " · +18로 하락 · 단서 +1", "loss");
        }
        return success(method + " 실패 · " + result.note + " · +19 유지 · 제련비 소모", "loss");
      }
      case "craftStart":
      case "craftMove":
      case "craftInherit":
      case "craftFinish": {
        const sword = s.weapon,
          i = craft.stageIndex(sword);
        if (i < 0) return fail("지금 진행할 제작 공정이 없습니다.");
        const stage = craft.stages[i],
          w = sword.work;
        if (act === "craftStart") {
          if (!w || w.index !== i || w.failed) sword.work = craft.makeWork(i, random, t);
          return { ok: true, kind: "craft" };
        }
        const inherit = act === "craftInherit";
        let trait = arg;
        if (inherit) {
          if (s.inheritedRecipe?.index !== i) return fail("이 공정에 전승한 제작법이 없습니다.");
          trait = s.inheritedRecipe.trait;
        } else {
          if (!w || w.index !== i) return fail("제작 공정을 먼저 시작하세요.");
          if (act === "craftMove")
            return craft.play(w, String(arg), t)
              ? { ok: true, kind: "craft" }
              : fail("현재 사용할 수 없는 동작입니다.");
          if (!w.ready) return fail("공정을 마치고 특성을 선택하세요.");
        }
        if (!Object.prototype.hasOwnProperty.call(craft.traits, trait))
          return fail("검 특성을 선택하세요.");
        const recorded = isJourneyGear(s, sword);
        const options = journey.processOptions[i];
        const choice = recorded ? options.findIndex(o => o.key === trait) : -1;
        if (recorded && choice < 0) return fail("이 공정의 마감을 선택하세요.");
        const fee = craft.fee(sword, price, i);
        if (s.gold < fee) return fail("마감 비용이 부족합니다. 작업 진행은 저장됩니다.");
        payForgeFee(s, fee);
        sword.marks = sword.marks || [];
        sword.marks[i] = trait;
        if (choice >= 0) (sword.journeyWork ??= [null, null, null])[i] = choice;
        if (i === 0) {
          const passes = inherit ? s.inheritedRecipe.grind : w.passes;
          if (passes) sword.grind = [...passes];
        }
        sword.level = Math.max(sword.level, stage.target);
        recordWeapon(s);
        delete sword.work;
        return success(
          stage.title +
            (inherit ? " 전승" : " 완료") +
            " · " +
            name(sword) +
            " +" +
            sword.level +
            " · " +
            (choice >= 0 ? options[choice].name : craft.traits[trait].name),
          "win",
        );
      }
      case "recoverEdge": {
        const w = s.weapon,
          recovery = midRecovery(w);
        if (!recovery || Number(arg) !== recovery.target)
          return fail("현재 검에서 재단조할 수 있는 단계를 확인하세요.");
        if (s.gold < recovery.cost) return fail("재단조 비용이 부족합니다.");
        payForgeFee(s, recovery.cost);
        w.forgePeak = knownPeak(w);
        w.level = recovery.target;
        return success("칼날 재단조 · +14 → +" + w.level + " · " + recovery.cost.toLocaleString() + " G", "win");
      }
      case "restorePeak": {
        if (type !== "weapon") return fail("단조 수첩은 검에만 사용할 수 있습니다.");
        const book = enhancementNotebook(s);
        if (!book.canRestore) return fail("이 검이 잃어버린 단계가 없습니다.");
        if (book.clues < book.restoreCost || s.gold < book.restoreGold)
          return fail("복원에 필요한 단서 또는 골드가 부족합니다.");
        s.forgeClues -= book.restoreCost;
        payForgeFee(s, book.restoreGold);
        const old = s.weapon.level;
        s.weapon.level = book.peak;
        return success("기록 복원 · +" + old + " → +" + book.peak + " · 단서 " + book.restoreCost + "개 사용", "win");
      }
      case "focusEnhance":
      case "doubleStrike":
      case "enhance": {
        if (isJourneyGear(s, g)) return fail("여정 장비는 대장간에서 재련하세요.");
        if (g.finalTrial) return fail("진행 중인 마지막 돌파를 마치거나 포기하세요.");
        const double = act === "doubleStrike";
        if (double && (type !== "weapon" || !techniqueAvailable(s, "luck")))
          return fail("쌍타 사용 조건을 확인하세요.");
        if (g.level >= 20) return fail("20강부터는 초월 합성으로 성장합니다.");
        const book = type === "weapon" ? enhancementNotebook(s) : null;
        const focused = act === "focusEnhance";
        if (focused && (!book?.active || book.clues < book.focusCost))
          return fail("집중 강화에는 +17을 달성한 검과 단서 1개가 필요합니다.");
        const protection = enhancementProtection(s, g);
        const guards = protection.active;
        const cost = enhancementCost(s, g);
        if (s.gold < cost) return fail("골드가 부족합니다. 장비 판매 또는 출석 보상을 이용하세요.");
        const chances = enhancementChances(s, g, focused ? book.bonus : 0);
        if (double) g.seal.uses++;
        if (focused) s.forgeClues -= book.focusCost;
        if (book && book.peak >= 15) g.forgePeak = book.peak;
        payForgeFee(s, cost);
        s.attempts++;
        s.heat = 0;
        if (s.scrollOn && s.scrolls) {
          s.scrolls--;
          if (!s.scrolls) s.scrollOn = false;
        }
        const rolled = economy.rollOutcome(chances, random() * 100);
        const spent = economy.spendGuard(s, rolled);
        if (rolled === "success") {
          const previousStage = bladeStage(g);
          const from = g.level;
          if (type === "weapon" && !s.swordRecord && !recordGearRetired(s)) startSwordRecord(s, "equipped");
          g.level += double ? 2 : 1;
          if (type === "weapon" && g.recordId && g.recordId === s.swordRecord?.id) {
            const record = s.swordRecord;
            record.hits++;
            record.recent.unshift({ from, to: g.level, at: t });
            record.recent.length = Math.min(record.recent.length, 30);
          }
          s.hits++;
          if (type === "weapon") {
            recordWeapon(s);
            applyHuntWeaponUpgrade(s);
          }
          const evolved = type === "weapon" && bladeStage(g) > previousStage;
          const message =
            (double ? "쌍타 성공 · " : focused ? "집중 강화 · " : "") +
              name(g, type) +
              " +" +
              g.level;
          return success(message + (evolved ? " · 검 외형 진화!" : " 강화 성공") + spent, "win");
        }
        const destroyed = rolled === "destroy";
        const dropped = rolled === "drop";
        // Record the failure before resolving protection or replacing a destroyed sword.
        const note = focused ? " · 단서 1개 사용 후 1개 회수" : book?.active ? " · 단서 +1" : "";
        if (book?.active) s.forgeClues = (s.forgeClues || 0) + 1;
        const harmful = !guards[2] && ((destroyed && !guards[1]) || (dropped && !guards[0]));
        if (type === "weapon" && harmful && g.seal?.escort) {
          g.seal.escort = false;
          return success("수비대 호위 · " + (destroyed ? "파괴" : "하락") + " 방지" + note);
        }
        if (type === "weapon" && harmful && craft.wards(g) > 0) {
          g.spentWards = (g.spentWards || 0) + 1;
          return success(
            "검등 보강 1회 소모 · " +
              (destroyed ? "파괴" : "하락") +
              " 방지 · +" +
              g.level +
              " 유지" +
              note,
          );
        }
        if (destroyed && !protection.destroy) {
          const bonus = type === "weapon" ? brokenSwordBonus(s, g) : "";
          s[type] = freshGear();
          const pattern = type === "weapon" ? breakPattern(g) : null;
          if (pattern) s.weapon.pattern = pattern;
          s.breaks++;
          return success(
            "장비가 파괴되어 순철 장비를 다시 받았습니다." +
              note +
              (pattern ? " · 초벌본 +" + pattern.level + " 회수" : "") + bonus,
            "loss",
          );
        }
        if (dropped && !protection.drop) {
          g.level--;
          const recovery = type === "weapon" ? midRecovery(g) : null;
          return success(
            "강화 실패 · +" +
              g.level +
              "로 하락" +
              note +
              (recovery ? " · +" + recovery.target + " 재단조 가능" : ""),
            "loss",
          );
        }
        return success("강화 유지 · +" + g.level + (destroyed ? " · 파괴 방어" : dropped ? " · 하락 방어" : "") + spent + note, "loss");
      }
      case "guard": {
        const i = Number(arg);
        if (!validIndex(s.charms, i) || !s.charms[i]) return fail("보유한 가호가 없습니다.");
        s.enabled[i] = !s.enabled[i];
        if (i === 2 && s.enabled[2]) s.enabled = [false, false, true];
        if (i < 2 && s.enabled[i]) s.enabled[2] = false;
        return success(blessings[i] + (s.enabled[i] ? " 장착" : " 해제"));
      }
      case "scroll":
        if (!s.scrolls) return fail("주문서가 없습니다.");
        s.scrollOn = !s.scrollOn;
        return success("10% 주문서 " + (s.scrollOn ? "장착" : "해제"));
      case "temperStart":
        s.temperStart = t;
        return { ok: true, message: "", kind: "start" };
      case "temper": {
        const elapsed = t - s.temperStart;
        if (!s.temperStart || elapsed < 0 || elapsed > 15000) {
          s.temperStart = 0;
          return fail("담금질을 다시 시작하세요.");
        }
        const pos = temperPosition(elapsed);
        s.temperStart = 0;
        const good = pos >= 0.55 && pos <= 0.78;
        const w = s.weapon,
          task = routeTask(s);
        let training = "";
        if (good && w.route?.trait === "ward" && task?.open && !task.ready) {
          w.route.progress++;
          training += " · 수련 " + w.route.progress + "/" + task.needed;
        }
        if (
          good &&
          w.seal?.key === "lung" &&
          w.level >= 13 &&
          w.level < 19 &&
          w.seal.uses < 2 &&
          w.seal.beats < 2
        ) {
          w.seal.beats++;
          training += " · 호흡 " + w.seal.beats + "/2";
        }
        s.heat = good ? 5 : 1;
        s.apprentice.tempered = true;
        const gold = good ? 450 : 100;
        s.gold += gold;
        return success(
          (good ? "정밀 타격" : "담금질 완료") +
            " · 다음 강화 +" +
            s.heat +
            "%p · " +
            gold +
            " G" +
            training,
          good ? "win" : "info",
        );
      }
      case "order": {
        const order = currentOrder(s);
        if (!order || s.best < order[0]) return fail("목표 강화를 달성하세요.");
        s.gold += order[1];
        s.shards += order[2];
        s.order++;
        return success(
          "의뢰 완료 · " + order[1].toLocaleString() + " G와 별의 파편 " + order[2] + "개",
          "win",
        );
      }
      case "sell": {
        if (isJourneyGear(s, g)) return fail("여정 장비는 계속 보관합니다.");
        if (g.level < 1) return fail("1강 이상 장비를 판매할 수 있습니다.");
        const value = saleValue(g);
        s.gold += value;
        s[type] = freshGear(chanceGrade());
        return success(
          "장비 판매 +" + value.toLocaleString() + " G · " + name(s[type], type) + " 획득",
        );
      }
      case "keep":
        if (!canStoreWeapon(s.weapon) && !isJourneyGear(s, s.weapon))
          return fail("강화한 무기를 보관하세요.");
        if (s.bag.length >= 20) return fail("보관함이 가득 찼습니다.");
        s.bag.push(s.weapon);
        if (s.affixWallet) delete s.affixWallet.journeyId;
        s.weapon = freshGear();
        return success("무기를 보관했습니다.");
      case "equip": {
        const i = Number(arg);
        if (!validIndex(s.bag, i)) return fail("무기를 선택하세요.");
        const previous = s.weapon;
        if (recordGearRetired(s) && (isJourneyGear(s, s.bag[i]) || isJourneyGear(s, previous)))
          return fail("진행 중인 옛 사냥을 마친 뒤 무기를 바꾸세요.");
        s.weapon = s.bag.splice(i, 1)[0];
        if (s.affixWallet) delete s.affixWallet.journeyId;
        if (isJourneyGear(s, previous) || previous.level || previous.grade || previous.route || previous.seal || previous.pattern)
          s.bag.push(previous);
        return success(name(s.weapon) + " 장착");
      }
      case "deploy": {
        const i = Number(arg);
        if (isJourneyGear(s, s.bag[i])) return fail("배치에는 보조 검을 사용하세요.");
        if (!validIndex(s.bag, i) || s.bag[i].level < 13)
          return fail("보관한 13강 이상 무기가 필요합니다.");
        if (s.field.length >= 2 + s.imprints.land) return fail("사냥터 슬롯이 가득 찼습니다.");
        s.field.push(s.bag.splice(i, 1)[0]);
        s.apprentice.deployed = true;
        return success("사냥터 배치 · 배치 수익 시작");
      }
      case "recall": {
        const i = Number(arg);
        if (!validIndex(s.field, i) || s.bag.length >= 20 || (recordGearRetired(s) && isJourneyGear(s, s.field[i])))
          return fail("회수할 무기와 빈 보관함 칸이 필요합니다.");
        s.bag.push(s.field.splice(i, 1)[0]);
        return success("보관함으로 무기를 회수했습니다.");
      }
      case "collect": {
        const value = Math.floor(s.unclaimed);
        if (value < 1) return fail("배치 수익이 쌓이면 수령할 수 있습니다.");
        s.gold += value;
        s.unclaimed -= value;
        s.apprentice.collected = true;
        return success("배치 수익 +" + value.toLocaleString() + " G", "win");
      }
      case "daily":
        if (s.day >= day(t) || s.hunting.daily >= day(t)) return fail("오늘 보상을 이미 받았습니다.");
        s.day = day(t);
        s.hunting.daily = s.day;
        if (!foodRetired()) {
          s.hunting.free += hunting.daily;
          if (s.hunting.free >= hunting.cap) s.hunting.rechargeAt = null;
        }
        s.gold += dailyGold(s);
        s.tickets += 5;
        s.tanks++;
        s.charms[0] += 3;
        s.charms[1] += 3;
        return success("출석 · " + (foodRetired() ? "" : "식량 " + hunting.daily + "개, ") + dailyGold(s).toLocaleString("ko-KR") + " G, 입장권 5장, 산소통 1개, 가호 2종 각 3개", "win");
      case "tank":
      case "goldShop": {
        const bought = goldShopBuy(s, act === "tank" ? {id:"tank", count:1} : arg);
        return bought.ok ? success(bought.message, bought.kind) : bought;
      }
      case "huntStart": {
        const w = s.hunting;
        const request = typeof arg === "object" && arg !== null ? arg.request : w.serial + 1;
        if (!Number.isSafeInteger(request) || request < 1) return fail("사냥 시작 요청이 올바르지 않습니다.");
        if (request <= w.serial) {
          if (request === w.lastStart?.request) {
            const pending = s.hunt?.id === w.lastStart.id;
            // Exploration starts return the same receipt plus the event that was already drawn.
            const explored = pending ? s.hunt.exploration :
              s.lastHunt?.id === w.lastStart.id ? s.lastHunt.exploration : undefined;
            if (explored) return { ok: true, message: pending ? "수레의 보상을 먼저 고르세요." : "이미 처리한 탐험입니다.",
              receipt: { ...w.lastStart }, exploration: explorationEvent(explored) };
            return { ok: true, message: pending ? "진행 중이던 전투입니다." : "이미 처리한 사냥 시작입니다.", receipt: { ...w.lastStart } };
          }
          return fail("이미 처리한 이전 사냥 요청입니다.");
        }
        if (request !== w.serial + 1) return fail("최신 사냥 상태를 다시 확인하세요.");
        if (s.artisanCache?.status === "pending") return fail("장인의 보물함에서 선택한 뒤 출발하세요.");
        if (s.hunt) return fail(s.hunt.exploration ? "수레의 보상을 먼저 고르세요." : "이미 교전 중입니다.");
        const rank = Number(typeof arg === "object" && arg !== null ? arg.rank : arg);
        const monsterRules=arg?.monsters===1, challenge=arg?.challenge;
        if ((arg?.monsters!==undefined && !monsterRules) || (monsterRules && (arg.combat!==asc.id || arg.affixRules!==1)))
          return fail("사냥 규칙을 확인하세요.");
        const itemLevelRules=arg?.itemLevelRules;
        if (itemLevelRules !== undefined && (itemLevelRules !== 1 || !monsterRules))
          return fail("장비 획득 규칙을 확인하세요.");
        // BC1 v3.11 §5.8.6-4: under the stage rules the boss retry is gone, said plainly (the save stays as it is).
        if (challenge!==undefined && foodRetired()) return fail("우두머리 재도전은 없어졌습니다. 이미 넘은 스테이지의 보스에서 초월 인장을 얻습니다.");
        if (challenge!==undefined && (!monsterRules || !Number.isInteger(challenge) || challenge<0 || challenge>3 || rank!==60 || (s.bladeForge?.cleared||0)<60))
          return fail("우두머리 재도전 조건을 확인하세요.");
        // UC1-1: the retry on the common rules is asked for explicitly, like a version 10 map.
        const unitRules = arg?.unitRules;
        if (unitRules !== undefined && (unitRules !== 1 || challenge === undefined || arg.combat !== asc.id))
          return fail("사냥 규칙을 확인하세요.");
        if (unitRules === 1 && !modeAdmissible("hunt")) return fail("새 사냥 규칙이 아직 공개되지 않았습니다.");
        // UC1-1 §2.1.1: once the map is open, an ordinary hunt in the old forest is not started any more (a hunt
        // already running still finishes). Only the boss retry enters the old forest scene.
        // HL1 v5 D4 (PD 2026-12-03): once the map is open, no new forest hunt besides the boss retries, whatever rules the
        // request names (a request without monsters: 1 slipped past the UC1-1 check). A save that never entered the map
        // keeps its forest for now: the screen sends new players to the map (hunting-map-view.js usesLegacy), and closing
        // it would rewrite the legacy forest tests — left to the PD (docs/hl1/gate-b-v5.md D4).
        if (foodRetired()) return fail("지도 사냥에서 진행하세요.");
        if (challenge === undefined && !hasBossRetry(s, rank) && s.mapHunt) return fail("지도 사냥에서 진행하세요.");
        if (!Number.isSafeInteger(rank) || rank < 1 || rank > (monsterRules ? s.huntBest+1 : Math.min(60, s.huntBest + 1)))
          return fail("먼저 이전 지역을 토벌하세요.");
        if (w.free + w.purchased < 1)
          return fail("비축 식량이 부족해 사냥을 떠날 수 없습니다. 식량 보급이나 출석 보상을 확인하세요.");
        const journeyBattle = arg?.combat === "journey-v1";
        const d20Battle = arg?.combat === "blade-d20-v1";
        const timedBattle = arg?.combat === asc.id;
        const bladeBattle = d20Battle || timedBattle || arg?.combat === "blade-v1";
        const retry = bladeBattle && hasBossRetry(s, rank);
        if (bladeBattle && !monsterRules && (blades.state(s).items.length>=120 || blades.armors(s).length>=120))
          return fail("장비 보관함이 가득 찼습니다. 가득 찬 부위의 여분 장비를 분해하세요.");
        const trailBattle = bladeBattle || journeyBattle || arg?.combat === "trail-v1";
        if (bladeBattle && rank>blades.state(s).cleared+1) return fail("무기로 이전 지역을 먼저 토벌하세요.");
        // Exploration is explicit opt-in. Every refusal happens before food is charged.
        const exploring = typeof arg === "object" && arg !== null && arg.explore !== undefined;
        if (exploring && (arg.explore !== explore.version || !explore.combats.includes(arg.combat)))
          return fail("탐험 규칙을 확인하세요.");
        if (exploring && !retry && explore.validLedger(w.exploration) && !Number.isSafeInteger(w.exploration.consumed + 1))
          return fail("탐험 기록 한도에 도달했습니다. 저장 기록을 확인해 주세요.");
        if ((exploring || monsterRules) && !Number.isSafeInteger(s.forestFiber + forestYield(rank)*(monsterRules?3:1)))
          return fail("섬유 보관 한도에 도달했습니다. 사냥을 시작할 수 없습니다.");
        if (bladeBattle && arg.affixRules===1) af.wallet(s);
        if (monsterRules) s.monsterHunt={version:1};
        const dropRules = itemLevelRules === 1 ? {itemLevelRules} : {};
        if (itemLevelRules === 1) s.itemLevelVersion=1;
        const clearedBefore = bladeBattle ? blades.state(s).cleared : 0;
        const st = bladeBattle ? blades.skills(s, af.battleWeapon(s), undefined, undefined, undefined, !timedBattle, monsterRules) : trailBattle ? huntStats(s) : stats(s),
          enemyHp = 90 + Math.round(36 * (rank - 1) ** 1.65);
        const enemy = huntEnemy(rank);
        const task = routeTask(s);
        const source = retry ? "retry" : w.free > 0 ? "free" : "purchased";
        if (retry) s.bladeForge.firstBossRetry = "used";
        else w[source]--;
        if (s.lastHunt?.firstGearChoice) delete s.lastHunt.firstGearChoice;
        if (w.free < hunting.cap && w.rechargeAt === null) w.rechargeAt = w.observedAt;
        w.serial = request;
        w.lastStart = { request, id: w.id + "-" + request, rank, source };
        delete s.fieldBagRetreat;
        s.huntNumber = (s.huntNumber || 0) + 1;
        if (s.weapon.route?.trait === "edge" && task?.open && rank >= task.needed)
          s.weapon.route.hunt = s.huntNumber;
        let event = null, ledgerNote = "";
        if (exploring) {
          if (w.exploration === undefined) w.exploration = explore.freshLedger();
          const ledger = w.exploration, ledgerOK = explore.validLedger(ledger);
          // An invalid ledger is never repaired or advanced in play; it only disables food.
          if (ledgerOK && (source === "free" || source === "purchased")) ledger.consumed++;
          if (!ledgerOK) ledgerNote = " · 탐험 원장 확인 필요";
          if (explore.eligible({ explore: arg.explore, combat: arg.combat, source, rank, cleared: clearedBefore,monsters:arg.monsters,challenge })) {
            const foodOK = ledgerOK && explore.foodPossible(ledger, w.free, hunting.cap);
            const cooling = ledgerOK ? ledger.cartCooldown > 0 : [1, 2].includes(ledger?.cartCooldown);
            const table = explore.tableKey(explore.phase(rank, clearedBefore), foodOK, cooling);
            const roll = int(0, 99); // First draw after the charge, before any battle randomness.
            const kind = explore.pick(table, roll);
            if (ledgerOK) ledger.cartCooldown = explore.cooldownAfter(ledger.cartCooldown, kind);
            event = { kind, table, roll, region: explore.region(rank), name: explore.findName(kind, rank),...(monsterRules?{monsters:1}:{}) };
          }
        }
        if (event && event.kind !== "combat") {
          outfit.state(s);
          const entry = { id: w.lastStart.id, request, ticketSource: source, number: s.huntNumber, rank,
            blade: explorationBlade(s), hp: st.hp, maxHp: st.hp };
          const exploration = { version: 1, ...event };
          const artisan = event.kind === "treasure" && arg.artisan === 1 && artisanEligible(s);
          const place = trail.region(rank).name + " " + rank + "단계 탐험 · ";
          const done = (message, kind) =>
            ({ ...success(message + ledgerNote, kind), receipt: { ...w.lastStart }, exploration: explorationEvent(event) });
          if (event.kind === "food") {
            w.free++;
            w.exploration.found++;
            if (w.free >= hunting.cap) w.rechargeAt = null;
            s.lastHunt = explorationResult(entry, { ...exploration, food: 1 }, 0);
            completeExploration(s, rank, monsterRules);
            return done(place + event.name + " · 식량 +1", "win");
          }
          const base = bladePrizeGold(rank, t);
          const plan = pickGearPlan(monsterRules ? huntGearPlans({...s,bladeForge:{...s.bladeForge,cleared:rank}},2,true) : huntGearPlans(s, rank, true), random);
          if (event.kind === "treasure") {
            const loot = explorationLoot(s, rank, plan, random,arg.affixRules,arg.monsters,itemLevelRules);
            const chest = rollChest(s, "forest", rank, base, 0, int, false);
            Object.assign(chest, { materialRule: 1, entryId: entry.id, fiber: forestYield(rank),
              exploration: { version: 1, kind: "treasure",...(monsterRules?{monsters:1}:{}) }, huntLoot: loot });
            creditChest(s, chest); // Fiber was checked before the charge.
            s.lastHunt = explorationResult(entry, exploration, chest.gold, { receiptId: chest.id, ...loot,bagChestItems:bagReceipts.currencyItems(chest) });
            completeExploration(s, rank, monsterRules);
            if (artisan && random() < explore.artisanChance)
              s.artisanCache = { version: 1, id: entry.id, rank, status: "pending" };
            return done(place + event.name + " · " + chest.gold.toLocaleString() + " G", "win");
          }
          const offer = rollChest(s, "forest", rank, base, 0, int, false);
          Object.assign(offer, { materialRule: 1, entryId: entry.id, fiber: forestYield(rank) });
          s.hunt = { ...entry,...dropRules,...(arg.affixRules===1?{affixRules:1}:{}), exploration: { ...exploration,
            plan: { gear: [...plan.gear], outfit: plan.outfit ?? null }, offer, saleGold: base } };
          return done(place + event.name + " · 보상을 하나 고르세요", "info");
        }
        s.hunt = {
          id: w.lastStart.id,
          request,
          ticketSource: source,
          number: s.huntNumber,
          ...dropRules,
          blade: huntBladeState(s),
          rank,
          enemyKind: enemy.kind,
          turn: 1,
          hp: st.hp,
          maxHp: st.hp,
          attack: st.attack,
          guardReduction: craft.grindBonus(s.weapon.grind, 0),
          enemyHp,
          enemyMax: enemyHp,
          enemyAttack: 20 + 9 * rank,
          counter: false,
          momentum: 1,
          ripostes: 0,
          last: enemy.name + " 출현 · " + enemy.trait,
        };
        // Explicit per-battle model: old saves and untagged legacy callers retain their rules.
        if (arg?.combat === "dice-v1" || trailBattle) {
          s.hunt.diceVersion=timedBattle ? asc.diceVersion : d20Battle ? 2 : 1;s.hunt.skillVersion=1;s.hunt.skillCooldowns={heavyStrike:0,counter:0};
          s.hunt.enemySkillState={cooldown:enemy.first,interval:enemy.interval,power:enemy.power};
        }
        let unitHero = null;
        if (trailBattle) {
          if (bladeBattle) {
            if (monsterRules) {
              s.balanceVersion = 1;
              s.hunt.balanceVersion = 1;
            }
            if (arg.affixRules===1) { s.hunt.affixRules=1; af.wallet(s); }
            bindBladeCombat(s,s.hunt);
            outfit.state(s);
            s.hunt.fieldKit=outfit.build(s, undefined, undefined, monsterRules);
            const b=blades.state(s);
            if(!monsterRules && rank===60 && b.cleared===60) s.hunt.territoryRank=45+5*b.master;
          }
          if (journeyBattle) {
            s.hunt.journeyBattle = 1;
            s.hunt.opponentVersion = 2;
            bindHuntWeapon(s);
            if (s.weapon.journeyWork) s.hunt.journeyWork = [...s.weapon.journeyWork];
            if (s.weapon.journeyTrait !== undefined) s.hunt.journeyTrait = s.weapon.journeyTrait;
          }
          // Older tabs reject skill version 2 before they can resolve a wave as a full stage.
          s.hunt.skillVersion = 2;
          s.hunt.trailVersion = 1;
          s.hunt.materialRule = 1;
          s.hunt.bonusEncounter = monsterRules ? false : random() < .15;
          s.hunt.goblinCaught = false;
          if (monsterRules) {
            const encounters=monsters.create(rank,trail.region(rank).pack,random,challenge);
            if (challenge!==undefined || s.instantHuntLoot) { s.instantHuntLoot={version:1}; s.hunt.killLoot={version:1,rows:[]}; }
            Object.assign(s.hunt,{encounterVersion:1,encounters,escapedWaves:[],bonusEncounter:encounters.some(e=>e.kind==="goblin"),
              ...(challenge!==undefined?{challenge}:{})});
          }
          if (unitRules === 1) {
            const id = modeBalance.latest("hunt");
            unitHero = unitHuntHero(s, id);
            Object.assign(s.hunt, { modeBalance: id, bladeCombat: unitHero.bladeCombat, attack: unitHero.attack,
              hp: unitHero.hp, maxHp: unitHero.hp,
              ...(unitHero.lowHpIntervalMs !== undefined ? { lowHpIntervalMs: unitHero.lowHpIntervalMs } : {}) });
          }
          if (journeyBattle && rank % 5 === 0)
            s.hunt.armorDamageMultiplier = bossDamageMultiplier(s.armor.level, rank);
          trail.enter(s.hunt, 0);
          if (timedBattle) {
            // The rule clock replaces the turn counters; the power guard is part of these rules.
            if (unitHero) asc.begin(s.hunt, unitBind(unitHero), api.modeEquations.hunt(s.hunt.modeBalance).enemyIntervalMs);
            else asc.begin(s.hunt);
            delete s.hunt.waveTurn;
            delete s.hunt.skillCooldowns;
            Object.assign(s.hunt, { elapsed: 0, attacks: 0, powerVersion: asc.powerVersion, skillVersion: 3 });
            if (unitHero) Object.assign(s.hunt, { diceVersion: unitHuntVersion, healCarry: 0, counterCharges: 0 });
            holdStrongerOpponent(s);
            if (monsterRules) s.hunt.skillVersion=4;
          } else if (d20Battle && arg.power === power.version) {
            s.hunt.powerVersion = power.version;
            s.hunt.skillVersion = 3; // Older tabs must not resume a fight without the preparation guard.
            holdStrongerOpponent(s);
          }
        }
        const started = { ...success(huntEnemy(s.hunt).habitat + " " + rank + "구역 사냥 시작 · " + (retry ? "지원 재도전 · 식량 소모 없음" : "식량 1개 사용") + ledgerNote), receipt: { ...w.lastStart } };
        if (event) started.exploration = explorationEvent({ ...event, name: huntEnemy(s.hunt).name });
        return started;
      }
      case "artisanChoose": {
        const cache = s.artisanCache;
        if (!cache || arg?.id !== cache.id || !["open", "pass"].includes(arg.choice))
          return fail("선택할 장인의 보물함을 다시 확인하세요.");
        const opened = arg.choice === "open";
        if (cache.status !== "pending") {
          const repeated = opened ? ["claimed", "spent"].includes(cache.status) : cache.status === "passed";
          return repeated ? { ok: true, repeated: true, kind: "info", message: "이미 선택한 보물함입니다." } :
            fail("이미 다른 선택을 한 보물함입니다.");
        }
        if (opened) {
          const forge = blades.state(s);
          if (forge.ore < explore.artisanCost) return fail("봉인을 풀려면 각인석 2개가 필요합니다.");
          forge.ore -= explore.artisanCost;
        }
        cache.status = opened ? "claimed" : "passed";
        return opened ? success("장인의 보증 1회 획득", "win") : success("기본 보물만 챙겼습니다.");
      }
      case "huntChoose": {
        const h = s.hunt, id = arg?.id, choice = arg?.choice;
        if (!explore.choices.includes(choice)) return fail("수레의 두 보상 중 하나를 고르세요.");
        const last = s.lastHunt;
        if (!(h?.exploration?.kind === "cart" && h.id === id)) {
          if (last?.exploration?.kind === "cart" && last.id === id) {
            if (last.exploration.choice !== choice) return fail("이미 다른 보상을 골랐습니다.");
            return { ok: true, repeated: true, message: "이미 받은 수레 보상입니다.", kind: "info", receipt: cartReceipt(last) };
          }
          return fail(h?.exploration ? "수레 정보가 바뀌었습니다. 현재 선택지를 확인하세요." : "고를 수레 보상이 없습니다.");
        }
        const e = h.exploration;
        if (choice === "gear" && (blades.state(s).items.length >= 120 || blades.armors(s).length >= 120))
          return fail("장비 보관함이 가득 찼습니다. 가득 찬 부위의 여분 장비를 분해하거나 금속을 파세요.");
        if (!Number.isSafeInteger(s.forestFiber + e.offer.fiber))
          return fail("섬유 보관 한도에 도달했습니다. 보상은 그대로 남습니다.");
        const loot = explorationLoot(s, h.rank, choice === "gear" ? e.plan : { gear: [], outfit: null }, random,h.affixRules,e.monsters,h.itemLevelRules);
        const sale = choice === "gold" ? { saleGold: e.saleGold } : {};
        const chest = { ...e.offer, charms: [...e.offer.charms], exploration: { version: 1, kind: "cart", choice, ...sale,...(e.monsters===1?{monsters:1}:{}) }, huntLoot: loot };
        chest.gold += sale.saleGold || 0;
        creditChest(s, chest);
        s.lastHunt = explorationResult(h, { version: 1, kind: "cart", table: e.table, roll: e.roll, region: e.region,
          name: e.name, choice, ...sale,...(e.monsters===1?{monsters:1}:{}) }, chest.gold, { receiptId: chest.id, ...loot,bagChestItems:bagReceipts.currencyItems(chest) });
        completeExploration(s, h.rank, e.monsters===1);
        s.hunt = null;
        return { ...success(trail.region(h.rank).name + " " + h.rank + "단계 탐험 · " +
          (choice === "gear" ? "장비 챙기기" : "금속 팔기") + " · " + chest.gold.toLocaleString() + " G", "win"),
          receipt: cartReceipt(s.lastHunt) };
      }
      case "huntAdvance": {
        const h = s.hunt;
        if (h?.exploration) return fail("탐험 보상을 먼저 고르세요.");
        if (!trail.awaitingNext(h) || arg?.id !== h.id || arg.wave !== h.wave ||
            h.wave + 1 >= trail.pack(h).length) return fail("이어질 조우가 없습니다.");
        const mapPickups=[];
        payConfirmedHuntKills(s,h,random,mapPickups);
        if (onRuleClock(h)) {
          h.elapsed = (h.elapsed || 0) + h.clock;
          asc.advance(h);
          delete h.waveTurn;
        } else trail.enter(h, h.wave + 1);
        holdStrongerOpponent(s);
        return { ok: true, message: h.last, kind: "info", mapPickups };
      }
      case "huntResume": {
        const h = s.hunt;
        if (!h?.powerHeld || arg?.id !== h.id || arg.wave !== h.wave)
          return fail("준비 중인 조우가 바뀌었습니다.");
        const ready = preparedHunt(s);
        const estimate = (onRuleClock(h) ? asc : power).estimate(ready);
        if (estimate.blocked) return fail(estimate.unavailable ? "전투력을 계산할 수 없습니다." : "적의 전투력이 아직 더 높습니다.");
        const mapPickups=[];
        payConfirmedHuntKills(s,h,random,mapPickups);
        bindBladeCombat(s, h, af.battleWeapon(s), blades.currentArmor(s), ready.bladeCombat.style, ready.bladeCombat);
        if (onUnitRules(h)) {
          asc.rebind(h, { interval: ready.interval, hitScale: ready.bladeCombat.hitScale });
          if (ready.lowHpIntervalMs !== undefined) h.lowHpIntervalMs = ready.lowHpIntervalMs; else delete h.lowHpIntervalMs;
        } else if (onRuleClock(h)) asc.rebind(h);
        Object.assign(h, { fieldKit: ready.fieldKit, hp: ready.hp, maxHp: ready.maxHp });
        delete h.powerHeld;
        return {...success("같은 상대에게 도전합니다."), mapPickups};
      }
      case "flee": {
        if (!s.hunt) return fail("교전 중인 적이 없습니다.");
        if (arg?.id !== undefined && (arg.id !== s.hunt.id || arg.wave !== s.hunt.wave))
          return fail("조우가 바뀌었습니다.");
        const mapPickups=[];
        payConfirmedHuntKills(s,s.hunt,random,mapPickups);
        const spent = s.hunt.ticketSource === "free" || s.hunt.ticketSource === "purchased";
        s.fieldBagRetreat={id:s.hunt.id,serial:s.hunting.serial,items:bagReceipts.waveItems(s.hunt)};
        s.hunt = null;
        return {...success("숲길에서 안전하게 퇴각했습니다." + (spent && !foodRetired() ? " 사용한 식량은 돌려받을 수 없습니다." : "")), mapPickups};
      }
      case "strike":
      case "heavyStrike":
      case "block": {
        const h = s.hunt;
        if (!h) return fail("먼저 사냥을 시작하세요.");
        if (h.exploration) return fail("탐험 보상을 먼저 고르세요.");
        if (trail.awaitingNext(h)) return fail("다음 적을 기다리고 있습니다.");
        if (h.powerHeld) return fail("대장간에서 준비하거나 조우를 넘기세요.");
        const mapPickups=[];
        payConfirmedHuntKills(s,h,random,mapPickups);
        if (holdStrongerOpponent(s)) return {...success("적의 전투력이 더 높아 사냥을 멈췄습니다."), mapPickups};
        if (onRuleClock(h)) {
          // One command resolves one event; the resolver commits it to the hunt (hand-over §3).
          const event = asc.step(h, random);
          if (event.actor === "player") h.attacks = (h.attacks || 0) + 1;
          const impact = { kind: event.move === "counter" ? "counter" : "slash", damage: event.damage || 0, taken: event.taken || 0 };
          if (event.actor === "enemy" && h.rank === 5 && event.taken > (h.strongestHit?.taken || 0))
            h.strongestHit = { kind: h.enemyKind, skill: event.move === "attack" ? null : event.move, taken: event.taken };
          if (h.encounterVersion===1 && h.ended==="escape" && !h.escapedWaves.includes(h.wave)) h.escapedWaves.push(h.wave);
          if (h.ended === "enemy" && h.enemyKind==="goblin") h.goblinCaught=true;
          payConfirmedHuntKills(s,h,random,mapPickups);
          if (h.ended === "enemy" && !asc.hasNext(h)) return victory(null, impact, event);
          if (h.ended === "player") return defeat(null, impact, event);
          h.last = event.actor === "escape" ? "고블린 도주" : "공격속도 전투";
          return { ok: true, message: "", kind: "info", impact, event, mapPickups };
        }
        // Existing dice saves acquire optional skill state on their next committed turn.
        if(h.diceVersion===1){
          h.skillVersion=h.trailVersion ? 2 : 1;
          if(!h.enemySkillState){const enemy=huntEnemy(h);h.enemySkillState={cooldown:Math.max(0,enemy.first-h.turn+1),interval:enemy.interval,power:enemy.power};}
        }
        const roll = h.diceVersion === 2 ? dice.d20Turn(h, random) :
          h.diceVersion === 1 ? dice.turn(h, dice.face(random), dice.face(random), random) : null;
        const charge = !roll && huntCharge(h),
          block = roll ? roll.player === "block" : act === "block";
        const move = roll ? {...roll, available:true} : huntMove(h, act);
        if (roll) {h.lastDice=roll;h.skillCooldowns=roll.skillCooldowns;h.enemySkillState=roll.enemySkillState;}
        if (!move.available) return fail("2구역부터 기세 2칸으로 강공을 사용할 수 있습니다.");
        const { damage, taken } = move;
        if (h.bladeCombat) {
          h.wounds=roll.wounds; h.ruptured=roll.ruptured; h.firstHit=roll.firstHit; h.usedAffixSkill=roll.usedAffixSkill; h.fortified=roll.fortified;
          if (!taken) h.hp=Math.min(h.maxHp,h.hp+roll.healed);
        }
        h.momentum = move.momentum;
        const impact = {
          kind: block ? (charge ? "parry" : "block") : (roll?roll.skill==='counter':h.counter) ? "counter" : "slash",
          damage: Math.min(h.enemyHp, damage),
          taken: 0,
        };
        if (roll?roll.skill==='counter':!block&&h.counter) h.ripostes = (h.ripostes || 0) + 1;
        h.enemyHp = Math.max(0, h.enemyHp - damage);
        if (!h.enemyHp) {
          if (h.trailVersion && h.wave + 1 < trail.pack(h).length) {
            if (h.enemyKind === "goblin") h.goblinCaught = true;
            h.counter = roll.counter;
            h.turn++;
            return { ok:true, message:"", kind:"info", impact };
          }
          return victory(roll, impact);
        }
        // The last enemy fell: the chest, the loot and the result. Shared by turn fights and the rule clock.
        function victory(roll, impact, event) {
          const trailResult = huntTrailResult(h);
          const base = h.bladeCombat ? bladePrizeGold(h.rank,t) : h.journeyBattle ? journey.area(h.rank, t).prize : live.forestGold(h.rank, t);
          const bonus = !h.bladeCombat && !h.journeyBattle && h.ripostes ? base / 4 : 0;
          const chest = awardChest(s, "forest", h.rank, base, bonus, int, !!h.journeyBattle);
          if (h.materialRule === 1) {
            Object.assign(chest, { materialRule: 1, entryId: h.id, fiber: forestYield(h.rank) });
          }
          if (h.goblinCaught && !h.journeyBattle) {
            chest.goblinGold = base / 2;
            chest.gold += chest.goblinGold;
          }
          s.lastHunt = {
            ...trailResult,
            id: h.id, ticketSource: h.ticketSource,
            ...huntRecord(h, roll),
            health: huntHealth(h),
            blade: huntBladeState(s, h),
            rank: h.rank,
            enemyKind: huntEnemy(h).kind,
            ...(onRuleClock(h) ? {} : { turns: h.turn }),
            damageTaken: h.maxHp - h.hp,
            ripostes: h.ripostes || 0,
            chestId: chest.id,
            reward: chest.gold,
            bonus,
          };
          if (h.encounterVersion===1) {
            const receipt=monsterLoot(s,h,random,chest,t);
            s.lastHunt.reward=chest.gold;
            Object.assign(s.lastHunt,receipt); chest.huntLoot=receipt;
          } else if (h.bladeCombat) {
            const firstClear = h.rank === 1 && blades.state(s).cleared === 0;
            const plan = pickGearPlan(huntGearPlans(s, h.rank, Boolean(h.fieldKit)), random);
            const receipt = blades.rollReward(s,h,random,plan.gear);
            receipt.materialPrize += endgame.victory(s,h);
            if (h.affixRules===1) {
              const drops = af.grant(s, h.rank, random);
              if (drops.length) receipt.emberDrops = drops;
            }
            receipt.bladePrize = blades.rewardText(receipt);
            if (receipt.emberDrops) receipt.bladePrize += " · " + receipt.emberDrops.map(drop => affixes.currency[drop.n - 1]).join(" · ");
            if (plan.outfit) Object.assign(receipt, outfit.reward(s,h,random,true));
            if (firstClear) receipt.firstGearChoice = true;
            if (h.territoryRank) receipt.territoryRank = h.territoryRank;
            Object.assign(s.lastHunt, receipt);
            // Keep the item IDs with this chest even if another fight finishes before it opens.
            chest.huntLoot = receipt;
          }
          if (h.challenge===undefined) s.huntBest = Math.max(s.huntBest, h.rank);
          const route = s.weapon.route;
          const trained =
            route?.trait === "edge" && h.number && route.hunt === h.number && route.progress === 0;
          if (trained) route.progress = 1;
          s.hunt = null;
          return {
            ...success(
              "토벌 성공 · 보물상자 발견" +
                (trained ? " · 전승 수련 달성" : ""),
              "win",
            ),
            ...(chest.huntLoot?.emberDrops ? { receiptId: chest.id, emberDrops: chest.huntLoot.emberDrops } : {}),
            impact, mapPickups, ...(event ? { event } : {}),
          };
        }
        impact.taken = Math.min(taken, h.hp);
        if (h.bladeCombat && h.rank === 5 && impact.taken > (h.strongestHit?.taken || 0))
          h.strongestHit = { kind: h.enemyKind, skill: roll.enemySkill, taken: impact.taken };
        h.hp = Math.max(0, h.hp - taken + (taken && h.bladeCombat ? roll.healed : 0));
        if (roll && (h.waveTurn ?? h.turn) >= 40) h.hp = 0;
        h.counter = roll?roll.counter:block && charge;
        if (!h.hp) return defeat(roll, impact);
        function defeat(roll, impact, event) {
          const trailResult = huntTrailResult(h);
          if (h.bladeCombat && h.rank === 5 && s.bladeForge.cleared < 5 && !s.bladeForge.firstBossRetry)
            s.bladeForge.firstBossRetry = "ready";
          s.lastHunt = {
            ...trailResult,
            ...(h.strongestHit ? { strongestHit: h.strongestHit } : {}),
            id: h.id, ticketSource: h.ticketSource,
            ...huntRecord(h, roll),
            health: huntHealth(h),
            blade: huntBladeState(s, h),
            rank: h.rank,
            enemyKind: huntEnemy(h).kind,
            ...(onRuleClock(h) ? {} : { turns: h.turn }),
            damageTaken: h.maxHp,
            ...(h.killLoot ? {bagItems:bagReceipts.waveItems(h)} : {}),
            ripostes: h.ripostes || 0,
            reward: 0,
            bonus: 0,
          };
          s.hunt = null;
          return { ...success("사냥 실패 · 장비를 챙겨 야영지로 돌아왔습니다.", "loss"), impact, mapPickups, ...(event ? { event } : {}) };
        }
        h.turn++;
        if (h.trailVersion) h.waveTurn++;
        if (roll) {h.last = "주사위 전투"; return {ok:true, message:"", kind:"info", impact};}
        h.last =
          (h.counter ? "돌진 방어 · 다음 공격 2.5배" : block ? "방어 태세" : (act === "heavyStrike" ? "강공 " : "타격 ") + damage) +
          " · 받은 피해 " +
          taken;
        return { ok: true, message: h.last, kind: h.counter ? "win" : "info", impact };
      }
      case "air": {
        if (s.dive?.fever) return fail("피버 탐사는 산소통 한 개로 진행합니다.");
        if (s.journeyEconomy) return fail("여정 광산은 산소통 한 개로 " + journeyMineDepth.toLocaleString("ko-KR") + " m까지 탐사합니다.");
        if (!s.dive || !s.tanks) return fail("탐사 중에 여분 산소통을 사용할 수 있습니다.");
        s.tanks--;
        s.dive.oxygen += diveOxygen(s);
        s.dive.capacity = Math.max(s.dive.capacity || 0, s.dive.oxygen);
        return success("산소통 연결 · 탐사를 이어갑니다.");
      }
      case "surface":
        if (!s.dive) return fail("탐사가 진행 중이지 않습니다.");
        s.dive = null;
        return success("채굴한 광물을 가지고 복귀했습니다.");
      case "dive": {
        if (s.dive || s.autoMine) return fail("진행 중인 탐사를 먼저 마치세요.");
        if (!canExploreMine(s)) return fail("광산 입장: " + mineEntryRequirement(s));
        if (!s.tanks) return fail("산소통이 필요합니다.");
        s.tanks--;
        const oxygen = diveOxygen(s);
        const fever = s.fever >= mining.feverCost;
        if (fever) s.fever -= mining.feverCost;
        s.dive = { depth: 1000, oxygen, capacity: oxygen, fever };
        return success(fever ? "피버 발동 · 이번 탐사 드롭 보상 10배" : "수심 1,000 m에서 탐사를 시작합니다.");
      }
      case "mine": {
        if (!s.dive) return fail("먼저 탐사를 시작하세요.");
        const d = s.dive;
        // PD C3: a dive saved below the journey limit under the older rules surfaces instead of mining deeper.
        if (s.journeyEconomy && d.depth >= journeyMineDepth) {
          s.dive = null;
          return success("여정 광산 " + journeyMineDepth.toLocaleString("ko-KR") + " m · 지상 복귀");
        }
        d.capacity ??= Math.max(d.oxygen, diveOxygen(s));
        d.depth += 50;
        d.oxygen -= 10;
        const loot = miningLoot(d.depth, d.fever ? mining.feverMultiplier : 1, random, !!s.journeyEconomy);
        addMiningLoot(s, loot);
        const i = loot.ore.findIndex(q => q > 0);
        const qty = loot.ore[i];
        let bonus = d.fever ? " · 피버 ×10" : "";
        if (loot.shards) bonus += " · 별의 파편 +" + loot.shards;
        if (loot.charms.some(Boolean)) bonus += " · 가호 +" + loot.charms.reduce((a, b) => a + b, 0);
        if (loot.marks) bonus += " · 길드 징표 +" + loot.marks;
        if (loot.stones) bonus += " · 전설 제련석 +" + loot.stones;
        if (d.oxygen <= 0 || (s.journeyEconomy && d.depth >= journeyMineDepth)) {
          s.dive = null;
          bonus += " · 지상 복귀";
        }
        return success(d.depth + " m · " + oreNames[i] + " ×" + qty + bonus);
      }
      case "autoMine": {
        if (s.dive || s.autoMine) return fail("진행 중인 탐사를 먼저 마치세요.");
        if (!canExploreMine(s)) return fail("광산 입장: " + mineEntryRequirement(s));
        const count = Number(arg);
        if (!Number.isInteger(count) || count < 1 || count > mining.maxTanks || count > s.tanks)
          return fail("보유 산소통 안에서 1~500개를 선택하세요.");
        const steps = Math.floor(diveOxygen(s) / 10);
        s.tanks -= count;
        s.autoMine = {
          total: count, limit: count, completed: 0, started: t,
          steps, tankMs: steps * mining.stepMs,
          seed: Math.floor(random() * 4294967296) >>> 0,
          loot: { ore: Array(8).fill(0), charms: [0, 0, 0], shards: 0, marks: 0, stones: 0 },
        };
        return success("자동 탐사 시작 · 산소통 " + count + "개 예약");
      }
      case "stopAutoMine": {
        const job = s.autoMine;
        if (!job) return fail("진행 중인 자동 탐사가 없습니다.");
        if (job.stopping) return fail("사용 중인 산소통을 마치고 복귀합니다.");
        job.stopping = true;
        const limit = job.completed + 1;
        const refund = job.limit - limit;
        s.tanks += refund;
        job.limit = limit;
        return success("현재 산소통을 마치고 복귀 · 남은 " + refund + "개 반환");
      }
      case "market": {
        const value = s.ore.reduce((n, q, i) => n + q * marketPrice(i, t, s), 0);
        if (!value) return fail("판매할 광물이 없습니다.");
        s.gold += value;
        s.ore.fill(0);
        return success("광물 판매 +" + value.toLocaleString() + " G", "win");
      }
      case "altar":
        if (!s.shards) return fail("별의 파편이 부족합니다.");
        s.shards--;
        g.star = type === "armor" ? int(400, 1200) : int(200, 600);
        // PB1: the notice reads in the researched units (web/unit-display.js); the stored amount is unchanged.
        return success(
          "별의 제단 · " + (type === "armor" ? "체력" : "공격력") + " +" +
            (typeof UnitDisplay === "undefined" ? g.star : (type === "armor" ? UnitDisplay.health(g.star) : UnitDisplay.damage(g.star))).toLocaleString(),
          "win",
        );
      case "rebirth": {
        if (isJourneyGear(s, s.weapon)) return fail("환생에는 보조 검을 장착하세요.");
        if (s.weapon.level !== 20) return fail("20강 무기를 장착하세요.");
        const choices = s.weapon.marks || [];
        if (choices.length && arg !== "keep") {
          const index = arg === "" || arg == null ? 0 : Number(arg);
          if (!Number.isInteger(index) || !craft.stages[index] || !craft.traits[choices[index]])
            return fail("전승할 공정을 선택하세요.");
          s.inheritedRecipe = { index, trait: choices[index] };
          if (index === 0 && s.weapon.grind) s.inheritedRecipe.grind = [...s.weapon.grind];
        }
        const pts = [20, 60, 200, 600][s.weapon.grade];
        if (!s.rebirths) {
          if (!s.story) s.story = story.restore(s);
          s.story.firstGift = { points: pts, trait: s.inheritedRecipe?.trait || null };
        }
        s.souls += pts;
        s.lifeSouls += pts;
        s.rebirths += pts / 20;
        s.weapon = freshGear();
        if (!isJourneyGear(s, s.armor)) s.armor = freshGear();
        return success("환생 완료 · 영혼 포인트 +" + pts, "win");
      }
      case "imprint": {
        if (!Object.prototype.hasOwnProperty.call(imprints, arg)) return fail("각인을 선택하세요.");
        const def = imprints[arg],
          level = s.imprints[arg],
          cost = imprintCost(s, arg);
        if (level >= def[3] || s.souls < cost)
          return fail("영혼 포인트가 부족하거나 최대 단계입니다.");
        s.souls -= cost;
        s.imprints[arg]++;
        return success(def[0] + " 각인 Lv." + s.imprints[arg], "win");
      }
      case "startTower":
      case "fastTower": {
        const mode = act === "fastTower" ? "fast" : (arg?.mode ?? arg);
        if (!towerModes.includes(mode) || s.towerRun) return fail("등반 방식을 확인하세요.");
        if (arg?.expectedSerial !== undefined && arg.expectedSerial !== (s.towerSerial || 0))
          return fail("이미 처리한 등반입니다.");
        if (s.tower === 1 && !s.tickets) return fail("1층 새 등반에는 입장권이 필요합니다.");
        const paid = s.tower === 1;
        if (paid) s.tickets--;
        s.towerSerial = (s.towerSerial || 0) + 1;
        const run = s.towerRun = { id: s.created + "-tower-" + s.towerSerial, liveRule: 1,
          startFloor: s.tower, cleared: 0, chests: [], chestCounts: [0, 0, 0, 0], mode, paused: false,
          seed: Math.floor(random() * 4294967296) >>> 0, attributes: bladeAttributes(s),
          nextAt: t + towerPhaseMs, started: t, battle: null, combat: null };
        const ladder = sealTowerLadder(s, run.attributes);
        if (ladder) run.ladder = ladder;
        if (run.attributes.balanceVersion === 1) s.balanceVersion = 1;
        if (mode === "fast") return runFastTower(s, run, t);
        if (mode === "auto") beginTowerCombat(s, run);
        return success(paid ? "1층 새 등반 · 입장권 1장 사용" : s.tower + "층 이어가기 · 무료");
      }
      case "towerMode":
      case "pauseTower":
      case "resumeTower":
      case "manualTowerStep":
      case "fastTowerStep": {
        const run = s.towerRun;
        if (!run) return fail("진행 중인 등반이 없습니다.");
        // A v2.7 run has already paid its entrance fee and owns all earlier drops.
        if (!run.liveRule) {
          run.liveRule = 1;
          run.mode ||= "fast";
          run.seed = Math.floor(random() * 4294967296) >>> 0;
        }
        if (run.fastLoot && act !== "fastTowerStep") return fail("고속 등반 정산 중입니다.");
        if (act === "towerMode") {
          if (!towerModes.includes(arg) || arg === run.mode) return fail("등반 방식을 확인하세요.");
          run.mode = arg;
          if (arg === "fast") return beginFastTower(s, run, t);
          if (arg === "auto" && !run.paused && !run.combat) beginTowerCombat(s, run);
        } else if (act === "pauseTower" || act === "resumeTower") {
          if (Boolean(run.paused) === (act === "pauseTower")) return fail("");
          run.paused = act === "pauseTower";
          run.combat = null;
          if (!run.paused && run.mode === "fast") return beginFastTower(s, run, t);
          if (!run.paused && run.mode === "auto") beginTowerCombat(s, run);
        } else {
          if (run.paused || (run.mode === "manual") !== (act === "manualTowerStep") ||
              (act !== "manualTowerStep" && t < run.nextAt)) return fail("");
          if (run.mode === "fast") return run.fastLoot ? runFastTower(s, run, t) : beginFastTower(s, run, t);
          if (run.mode === "auto") {
            advanceTowerCombat(s, run, t);
            return { ok: true, kind: s.towerRun ? "info" : "loss" };
          }
          const fight = run.combat?.fight || towerBattle(s.tower, false, run.attributes, towerRandom(run), undefined, towerLadder(run));
          resolveTowerFloor(s, run, fight, t);
          return { ok: true, kind: fight.win ? "win" : "loss", battle: fight };
        }
        run.nextAt = t + towerPhaseMs;
        return success(act === "towerMode" ? "등반 방식 변경" : run.paused ? "등반 일시정지" : "등반 재개");
      }
      case "stopTower":
        if (!s.towerRun || s.towerRun.fastLoot) return fail("종료할 수 있는 등반이 없습니다.");
        s.towerRun.combat = null;
        finishTowerRun(s, "stopped", t);
        return success("등반 종료 · 현재 층과 획득한 상자를 보존합니다.");
      case "openTowerBatch":
      case "openTowerChests": {
        let selected;
        if (act === "openTowerBatch") {
          if (!towerBatchSizes.includes(arg?.count) || !Number.isInteger(arg.tier) || !towerRewards[arg.tier])
            return fail("상자 종류와 수량을 확인하세요.");
          selected = s.chests.filter(c => c.source === "tower" && c.tier === arg.tier).slice(0, arg.count);
          if (!selected.length || selected[0].id !== arg.firstId) return fail("보관 수량이 바뀌었습니다.");
        } else {
          const ids = new Set((s.towerRun || s.lastTowerRun)?.chests);
          selected = s.chests.filter(c => c.source === "tower" && ids.has(c.id));
        }
        const result = openTowerSelection(s, selected);
        return result.ok ? success(result.message, "win") : result;
      }
      case "tower":
      case "trial": {
        const tr = act === "trial", trial = s.trial;
        if (tr && (trial.choices.length || trial.done))
          return fail("보상을 선택하거나 처음부터 도전하세요.");
        if (!tr && s.towerRun) return fail("고속 등반을 먼저 마치세요.");
        if (!tr && s.tower === 1 && !s.tickets) return fail("입장권이 필요합니다. 오늘의 출석 보상을 확인하세요.");
        if (!tr && s.tower === 1) s.tickets--;
        const f = tr ? trial.floor : s.tower;
        // One manual floor or a trial floor has no run: it is priced at the progress of this moment (v5.1 §5.8.4).
        const attributes = bladeAttributes(s, tr);
        const ladder = !attributes.bladeCombat ? null : tr ? api.modeEquations.ladder("trial", modeBalance.latest("trial"), towerProgress(s)) :
          sealTowerLadder(s, attributes) && api.modeEquations.ladder("tower", modeBalance.latest("tower"), towerProgress(s));
        const fight = towerBattle(f, tr, attributes, random, undefined, ladder || null);
        const { win, turns, timedOut } = fight;
        let message = f + "층 · " + turns + "턴 " + (win ? "승리" : timedOut ? "제한 초과 · 패배" : "패배");
        let chest;
        if (win && tr) {
          trial.best = Math.max(trial.best, f);
          trial.choices = [
            { type: "attack", amount: int(500, 1600) },
            { type: "hp", amount: int(3000, 10000) },
            trial.claimed.includes(f)
              ? { type: "attack", amount: int(600, 1700) }
              : { type: "shards", amount: int(1, 4) },
          ];
        } else if (win) {
          s.tower++;
          chest = towerDrop(s, f, int);
          fight.chestName = chest?.name ?? null;
          message += chest ? " · 보물상자 발견" : " · 상자 없음";
        } else if (!tr) s.tower = 1;
        const result = success(message, win ? "win" : "loss");
        result.battle = fight;
        if (chest) result.battle.chestId = chest.id;
        return result;
      }
      case "reward": {
        const tr = s.trial,
          i = Number(arg);
        if (!validIndex(tr.choices, i)) return fail("보상을 선택하세요.");
        const c = tr.choices[i];
        if (c.type === "shards") {
          s.shards += c.amount;
          tr.claimed.push(tr.floor);
        } else tr.buffs[c.type] += c.amount;
        tr.choices = [];
        if (tr.floor === 100) tr.done = true;
        else tr.floor++;
        return success("시련 보상을 받았습니다.", "win");
      }
      case "restart":
        s.trial = { ...freshTrial(), claimed: s.trial.claimed, best: s.trial.best };
        return success("1층부터 다시 도전합니다.");
      case "shop": {
        // ST1: the counter may buy several at once ({id, count}); a bare id stays one purchase.
        const request = arg && typeof arg === "object" ? arg : {id:arg, count:1};
        const item = shop.find(request.id), count = request.count;
        if (!item || !Number.isSafeInteger(count) || count < 1 || count > 999 || (item.id === "3" && count !== 1))
          return fail("품목과 수량을 확인하세요.");
        const total = item.price * count;
        if (!Number.isSafeInteger(total) || s.points < total) return fail("품목과 보유 포인트를 확인하세요.");
        if (item.id === "3" && s.relics.length >= 20) return fail("유물 보관함이 가득 찼습니다.");
        if (count > 1) {
          s.points -= total;
          shop.adjust(s, item, count);
          return success(item.name + " " + count + "개 구입", "win");
        }
        s.points -= item.price;
        if (item.id === "3") {
          if (random() < 0.2) return success("이번 뽑기에서는 유물이 나오지 않았습니다.");
          addRelic(s, int(1, 4));
          return success("유물을 획득했습니다.", "win");
        }
        shop.adjust(s, item, 1);
        return success(item.name + " 구입", "win");
      }
      case "resell": {
        const item = shop.find(arg?.id), count = arg?.count;
        if (!item?.sell || !Number.isSafeInteger(count) || count < 1 || count > shop.owned(s, item))
          return fail("판매 품목과 보유 수량을 확인하세요.");
        const payout = count * item.sell;
        if (!Number.isSafeInteger(payout)) return fail("이 품목은 짝수 단위로 판매하세요.");
        shop.adjust(s, item, -count);
        s.points += payout;
        return success(item.name + " " + count + "개 판매 · +" + payout + " P", "win");
      }
      case "relicScroll": {
        const item = shop.find(arg);
        if (!shop.scrolls.includes(item) || !shop.owned(s, item)) return fail("보유한 유물 주문서를 선택하세요.");
        const reason = shop.restriction(s.relics[s.equippedRelic], item);
        if (reason) return fail(reason);
        return success(...shop.apply(s, item, random));
      }
      case "relic": {
        const i = Number(arg);
        if (!validIndex(s.relics, i)) return fail("유물을 선택하세요.");
        s.equippedRelic = i;
        return success("대표 유물을 지정했습니다.");
      }
      case "polish": {
        const r = s.relics[s.equippedRelic];
        if (!r || !s.shards || r.tries >= 10)
          return fail("대표 유물, 별의 파편, 남은 시도가 필요합니다.");
        s.shards--;
        r.tries++;
        if (random() < 0.6) {
          r.power = shop.boost(r.power, 30);
          return success("유물 강화 성공", "win");
        }
        r.failures++;
        return success("유물 강화 실패", "loss");
      }
      case "guild": {
        if (s.guild || s.marks < 10 || s.gold < 3000000000)
          return fail("길드 창설에는 징표 10개와 30억 G가 필요합니다.");
        const n = String(arg).trim();
        if (!/^[가-힣a-zA-Z0-9]{2,12}$/.test(n))
          return fail("길드명은 공백 없이 한글·영문·숫자 2~12자입니다.");
        s.gold -= 3000000000;
        s.marks -= 10;
        s.guild = { name: n, raids: 0, last: "" };
        return success("길드를 창설했습니다.");
      }
      case "profileName": {
        const n = String(arg ?? "").trim();
        if (!profileRules.validName(n)) return fail(profileRules.nameRefusal);
        if (!s.profile) s.profile = profileRules.fresh();
        s.profile.name = n;
        return success("이름을 바꿨습니다.");
      }
      case "profileTitle": {
        if (!s.profile?.titles.includes(arg)) return fail("아직 얻지 못한 칭호입니다.");
        s.profile.title = arg;
        return success("칭호를 달았습니다 · " + profileRules.titleOf(arg).name);
      }
      case "profileTitleClear": {
        if (!s.profile || s.profile.title === null) return fail("달고 있는 칭호가 없습니다.");
        s.profile.title = null;
        return success("칭호를 뗐습니다.");
      }
      case "profileIcon": {
        if (!profileRules.icons.includes(arg)) return fail("고를 수 없는 그림입니다.");
        if (!s.profile) s.profile = profileRules.fresh();
        s.profile.icon = arg;
        return success("프로필 그림을 바꿨습니다.");
      }
      case "raid": {
        if (!s.guild || s.guild.last === day(t))
          return fail("하루 한 번 길드 레이드에 도전할 수 있습니다.");
        s.guild.last = day(t);
        const attributes=bladeAttributes(s,false,true);
        const damage=attributes.bladeCombat ? bladeDuel(attributes,1000000,Math.round(12+blades.state(s).cleared*.35),10,random,"crush").damage : attributes.attack*10;
        s.guild.raids++;
        // HL1 v5 §5.8.5: the gold divides out the expected level's kill factor at the player's map progress.
        s.gold += attributes.bladeCombat ? api.modeEquations.raidGold(modeBalance.latest("raid"), towerProgress(s), damage) : damage * 100;
        s.points += 200;
        if (s.relics.length < 20) addRelic(s, int(1, 4));
        // PB1: only the notice converts (web/unit-display.js); the gold paid stays on the older-unit damage.
        return success("레이드 피해 " + (typeof UnitDisplay === "undefined" ? damage : UnitDisplay.damage(damage)).toLocaleString() + " · 200 P 획득", "win");
      }
      case "fuse": {
        if (isJourneyGear(s, s.weapon)) return fail("대표 검은 대장간에서 승급하세요.");
        const a = s.weapon,
          l = a.level,
          i = s.bag.findIndex((b) => !isJourneyGear(s, b) && b.level === l && b.grade === 3),
          idx = l - 20;
        if (s.rebirths < 2000 || a.grade !== 3 || idx < 0 || idx > 4 || i < 0)
          return fail("환생 2,000회와 강화 단계가 같은 " + grades[3] + " 무기 2개가 필요합니다.");
        const cost = [150e9, 300e9, 1e12, 2e12, 4e12][idx],
          stones = 10 * (idx + 1),
          souls = 5 * (idx + 1);
        if (s.gold < cost || s.stones < stones || s.souls < souls)
          return fail("골드, 전설 제련석 또는 영혼 포인트가 부족합니다.");
        s.gold -= cost;
        s.stones -= stones;
        s.souls -= souls;
        const roll = random() * 100,
          rate = [0.5, 0.35, 0.2, 0.1, 0.05][idx];
        if (roll < rate) {
          a.level++;
          s.best = Math.max(s.best, a.level);
          s.bag.splice(i, 1);
          return success("초월 성공 · +" + a.level, "win");
        }
        if (roll < rate + 15) {
          const [lostSword] = s.bag.splice(i, 1);
          return success("초월 실패 · 보조 무기가 파괴되었습니다." + brokenSwordBonus(s, lostSword), "loss");
        }
        return success("초월 실패 · 두 무기가 유지되었습니다.", "loss");
      }
      default:
        return fail("알 수 없는 행동입니다.");
    }
  }
  function addRelic(s, base) {
    s.relics.push({ power: base, tries: 0, failures: 0 });
    if (s.equippedRelic < 0) s.equippedRelic = 0;
  }
  function marketPrice(i, t, s) {
    const period = Math.floor((t + 32400000) / 28800000);
    const price = orePrices[i] * (1.25 + 0.7 * Math.sin(period * 1.6 + i * 2.1));
    return Math.round(s?.journeyEconomy ? price / live.current.balance.journeyOreDivisor : price);
  }
  function temperPosition(elapsed) {
    return 1 - Math.abs((elapsed % 1800) / 900 - 1);
  }
  const api = {
    firstJourney, fieldGrowth, baseCopySupply: mapRewards.baseCopySupply, equipmentDraw, diamond, awakening, salvage, rackStatus,
    bossCrowded:s => { const map = expeditions.status(s), stage = expeditions.stageOf(map); return stage > map.highest ? crowded(s, stage) : ""; },
    profileRules, entryHero, profilePower,
    monsterGold,validChallengeKillLoot, mapRules, mapSnapshot, skillLoadout, skillDraw, essence, mapBalance, mapFoodAvailable, huntGoldTally, huntBag,
    foodRetired, recordGearRetired, retireRecordGear, canExploreMine, mineEntryRequirement,
    enableRecordGearRetirement: flag => { recordGearRetirementEnabled = !!flag; },
    validHuntBagItems:bagReceipts.validItems, mapStatus:expeditions.status, mapStage:s=>expeditions.stageOf(expeditions.status(s)),
    mapSpoilsMax:tier=>mapRewards.spoilsMax(tier, mapBalance.definitions.find(d => d.key === "boss.firstShare").range[1]),
    mapGauge:s=>expeditions.gauge(s,mapRules), mapResult:s=>expeditions.result(s,mapRules),
    monsters,affixes,validEmberOffer:af.validPending,affixQuote:af.quote,affixPendingSeals:af.pendingSeals,affixHeld:af.heldCount,affixList:af.list,weaponGrowth:af.growth,compareGear, forgeItems, blades, outfit, endgame, bladeAttributes, bladeDuel, bladePrizeGold, forestYield, liningCosts, huntStats, huntBlade, huntGearOdds, restoreHuntWeapon, migrateJourneyOpponent, hunting, settleHunting, huntingStatus, hasBossRetry, resetProgress,
    mainCraftGuide, get nextGearGuide() { return nextGear(); }, startSwordRecord, freshJourney, freshMain, guideEngine, guideDeps, enableJourney, isJourneyGear, canAdoptSword, journeyForge, journeySmith, saleValue, currentOrder, dailyGold, goldShopItems, goldShopPrice, diveOxygen, journeyMineDepth, tankOutlook,
    journeyProcessOptions: i => journey.processOptions[i],
    huntArea: journey.area, journeyTraits: journey.bladeTraits,
    migrateTraining,
    reforgeOptions,
    breakPattern,
    journeys,
    techniques,
    routeTask,
    imprintCost,
    techniqueAvailable,
    enhancementNotebook,
    midRecovery,
    huntCharge,
    huntEnemy,
    huntPower,
    huntTimed: onRuleClock,
    huntUnitRules: onUnitRules,
    unitHuntVersion,
    modeBalance,
    heroUnits,
    allowDraftModeBalance: flag => { modeDraftAllowed = !!flag; },
    modeAdmissible,
    huntOutcome,
    explorationPreview,
    artisanEligible,
    exploration: explore,
    // D1 extraction seams, exposed so tests can verify their side-effect contract (E3 §7.0).
    rollChest,
    creditChest,
    trail,
    canStoreWeapon,
    canDive,
    mining,
    towerReward,
    towerRewards,
    previousTowerGold,
    towerChestKinds, towerBatchSizes, towerChestCounts, fragmentNames,
    huntMove,
    orders,
    bladeStage,
    temperPosition,
    fresh,
    settle,
    perform,
    stats,
    nextEnhancementStats,
    price,
    odds,
    enhancementChances,
    enhancementCost,
    baseSwordChances,
    nextEnhancementChances,
    perMinute,
    day,
    name,
    grades,
    blessings,
    oreNames,
    marketPrice,
    bosses,
    imprints,
    heroLevel,
  };
  // Version 10 maps read the balance formulas through the finished game API (BL1-1).
  api.affixCombat = affixCombat;
  api.mapEquations = mapEquations.create(api, equipmentBalance, mapBalance);
  mapRules.useEquations(api.mapEquations);
  // UC1: modes on the common rules read the map's reference gear and units through the same instance.
  api.modeEquations = modeEquations.create(api.mapEquations, mapRules, modeBalance, monsters.grades, api);
  trail.useModeStats(h => api.modeEquations.huntEnemy(h.modeBalance, h.enemyKind, h.enemyGrade));
  return api;
})();
if (typeof module !== "undefined") module.exports = Game;
