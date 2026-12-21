"use strict";
const BladeRules = (() => {
  const balance = typeof module !== "undefined" ? require("./equipment-balance.js") : EquipmentBalance;
  const economy = typeof module !== "undefined" ? require("./enhancement-economy.js") : EnhancementEconomy;
  const affixes = typeof module !== "undefined" ? require("./affix-craft.js") : AffixCraft;
  const combat = typeof module !== "undefined" ? require("./affix-combat.js") : AffixCombat;
  const loot = typeof module !== "undefined" ? require("./hunt-loot.js") : HuntLoot;
  const heroLevel = typeof module !== "undefined" ? require("./hero-level.js") : HeroLevel;
  const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  const styles = { heavy: "강공", counter: "반격", wound: "상처" };
  const names = [
    "이끼철",
    "불갈기",
    "안개결정",
    "고목심",
    "청이끼 강철",
    "홍염 송곳니",
    "서리맥 결정",
    "고목 수심",
    "심층 이끼강",
    "잿불왕 송곳니",
    "용비늘 결정",
    "천년 심재",
  ];
  const traits = ["조우 첫 타격 피해 +20%", "체력 30% 이하 적에게 피해 +15%", "강공 피해 +12%", "반격 피해 +30%"];
  const powers = [35, 36, 37, 38, 41, 42, 43, 44, 48, 49, 50, 51];
  const bases = [
    { name: "순철 검신", power: 30, trait: "기본 검신", family: -1 },
    ...names.map((n, i) => ({ name: n + " 검신", power: powers[i], family: i % 4, trait: traits[i % 4] })),
  ];
  // All affixes are percentages. Tier 4 is the highest; each integer within a tier is equiprobable.
  const modDefs = {};
  function define(side, key, name, ranges) {
    modDefs[key] = { side, name, ranges };
  }
  const damage = [
    [4, 6],
    [7, 10],
    [11, 15],
    [16, 20],
  ];
  const utility = [
    [3, 5],
    [6, 9],
    [10, 13],
    [14, 18],
  ];
  define("prefix", "power", "무기 공격력", [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
  ]);
  define("prefix", "strike", "일반 타격 피해", damage);
  define("prefix", "heavy", "강공 피해", damage);
  define("prefix", "counter", "반격 피해", damage);
  define("prefix", "rupture", "파열 피해", damage);
  define("prefix", "finish", "체력 30% 이하 적 피해", damage);
  define("suffix", "momentum", "일반 타격 추가 기세 확률", utility);
  define("suffix", "cooldown", "강공 대기 2초 단축 확률", utility);
  define("suffix", "guard", "스킬 방어 시 최대 체력 회복", [
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 5],
  ]);
  define("suffix", "fortify", "반격 후 다음 피격 감소", damage);
  define("suffix", "wounds", "상처 추가 중첩 확률", utility);
  define("suffix", "recovery", "처치 후 최대 체력 회복", [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
  ]);
  // AS1-1: shortens the own attack interval in forest hunts on the rule clock (hand-over §2.2).
  define("suffix", "haste", "공격속도", [
    [2, 2],
    [3, 4],
    [5, 6],
    [7, 8],
  ]);
  const weaponKeys = Object.keys(modDefs);
  Object.assign(modDefs,loot.armorDefs);
  for (const [key,def] of Object.entries(affixes.defs)) {
    define(def.side==="P"?"prefix":"suffix",key,def.name,Array.from({length:10},(_,i)=>{
      const [lo,hi,scale]=affixes.bounds(key,i+1);
      return [lo/scale,hi/scale];
    }));
  }
  const armorNames = ["순철 흉갑", ...names.map(n=>n+" 흉갑")];
  const awakening = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
  const salvage = typeof module !== "undefined" ? require("./salvage-rules.js") : Salvage;
  const value = (item, key) => affixes.effectiveValue(item,item.mods.find((m) => m.key === key) || {value:0});
  const craft = typeof module !== "undefined" ? require("./swordcraft.js") : Swordcraft;
  const marks = (item, key) => (item.marks || []).filter((mark) => mark === key).length;
  // Kind numbers of AS1-1 (hand-over §2.1): new forest hunts and every gear display. `interval` is the own
  // attack interval in ms; a hit is scaled by interval / 2000 inside the event resolver only.
  const weaponProfiles = {
    // `trait` and `trait2` are the two lines of the weapon detail (hand-over §7.4). Deep wounds: the chance,
    // on a hit, of one more wound; the wording names the chance so that it cannot read as "always".
    sword: {name:"한손검", trait:"균형 잡힌 속도와 피해", power:1, spread:0, critChance:5, interval:2000},
    axe: {name:"도끼", trait:"강공 피해 +8%", trait2:"깊은 상처 · 맞힐 때 35% 확률로 상처 하나 더", power:1.01, spread:.30, critChance:5, heavyMultiplier:1.08, interval:2400, deepWounds:35},
    mace: {name:"철퇴", trait:"막힌 타격의 35% 전달", trait2:"깊은 상처 · 맞힐 때 45% 확률로 상처 하나 더", power:.96, spread:.16, critChance:3, blockedDamagePercent:35, passesBlocks:true,
      interval:2600, deepWounds:45},
    dagger: {name:"단검", trait:"치명타 확률 24% · 치명타 피해 150%", trait2:"상처 4개에서 파열", power:.92, spread:.1, critChance:24, interval:1500, woundGain:.75, ruptureAt:4},
  };
  // The numbers shipped before AS1-1. The tower, the guild target and hunts on the turn rules keep them
  // until AS1-2 (hand-over §2.1, R8, R9); dice-combat.js tells the mace by its 40.
  const legacyProfiles = {
    sword: {...weaponProfiles.sword},
    axe: {...weaponProfiles.axe, power:.97, heavyMultiplier:1.12},
    mace: {...weaponProfiles.mace, power:.98, blockedDamagePercent:40},
    dagger: {...weaponProfiles.dagger},
  };
  const weaponKinds = Object.keys(weaponProfiles);
  const weaponProfile = (item, legacy=false) => (legacy ? legacyProfiles : weaponProfiles)[item.weaponKind ?? "sword"];
  // Only swords use the rack number to pick a variant. Quality and enhancement never change the family.
  function weaponFamily(item) {
    if (!item || item.firstJourneyEmpty || item.firstForestItem || item.recordId || item.journeyBlade ||
        item.unique || item.type === "armor" ||
        !/^b[1-9]\d*$/.test(item.id)) return null;
    const kind = item.weaponKind ?? "sword";
    if (kind !== "sword") return weaponKinds.includes(kind) ? kind : null;
    return /[13579]$/.test(item.id) ? "rapier" : "bastard";
  }
  const swordFamily = item => (item?.weaponKind ?? "sword") === "sword" ? weaponFamily(item) : null;
  const weaponNames = {rapier:"레이피어", bastard:"바스타드 소드",
    axe:"비어디드 액스", mace:"플랜지드 메이스", dagger:"론델 대거"};
  const name = item => item.firstJourneyEmpty ? (item.type === "armor" ? "미착용" : "맨손") :
    item.unique ? affixes.uniqueNames[affixes.kinds.indexOf(affixes.kindOf(item))] :
    item.firstForestItem ? (item.type === "armor" ? "나무갑옷" : item.firstForestItem === "stoneHammer-1" ? "돌머리망치" : "나무검") : item.type === "armor" ? armorNames[item.base] :
    (item.base ? names[item.base - 1] : "순철") + " " + (weaponNames[weaponFamily(item)] || weaponProfile(item).name);
  // Keep the older powers for deployment income and for fights already in progress.
  function attack(item, level = item.level, legacy = false, balanced = true) {
    if (item.boundAttack != null) return item.boundAttack;
    const raw = (balanced ? balance.weaponPower(item.base) * balance.itemLevelMultiplier(item.itemLevel) : bases[item.base].power) *
        weaponProfile(item, legacy).power *
        (1 + (balanced ? 0.065 : 0.08) * level) *
        (1 + value(item, "power") / 100) *
        (1 + 0.02 * marks(item, "edge")) *
        (1 + craft.grindBonus(item.grind, 2) / 100);
    return Math.round(raw + awakening.attackBonus(item, raw));
  }
  function weaponStats(item, level=item.level, legacy=false, balanced=true) {
    const power = attack(item,level,legacy,balanced);
    const profile = weaponProfile(item,legacy);
    const spread = Math.round(power * profile.spread);
    return {attack:power, minDamage:power-spread, maxDamage:power+spread, critChance:profile.critChance};
  }
  const armorWeights = {armor:8, helm:4, shoulder:3, legs:5, gloves:2, cloak:2};
  // HL1 armour rule 2 (docs/hero-level-design.md §5.2.2): the chest armour lost its health, so its enhancement
  // grows the rating faster. Rule 1 is the shipped formula, kept for the published balance revisions.
  // v5 §5.7.2: rule 2 moves the chest's worth to its defence percentage (per level, capped) and keeps the rating
  // growth small, so a big blow is not made heavier by a rating the map's monsters are re-solved against.
  const chestGrowth = Object.freeze({1:{k:.08, m:1}, 2:{k:.12, m:1}});
  const chestDefense = Object.freeze({1:{per:1.3, cap:32}, 2:{per:2, cap:40}});
  // The rule a call without an explicit armorRule uses: 2 in the game. Tools and the regression tests that replay the
  // shipped build switch to 1 to compare combat on the shipped hero (like HuntingMap.allowDraftBalance).
  let defaultRule = 2;
  const useArmorRule = rule => { if (![1, 2].includes(rule)) throw RangeError("Invalid armour rule"); defaultRule = rule; };
  function armorRating(item, level=item.level ?? 0, balanced=true, armorRule=defaultRule) {
    const kind = item.type || item.kind, weight = armorWeights[kind];
    if (!weight) return 0;
    const lift = balanced ? (1 + balance.tuning.ratingLift * balance.baseWeight(item.base)) * balance.itemLevelMultiplier(item.itemLevel) : 1;
    const {k, m} = kind === "armor" ? chestGrowth[armorRule] : chestGrowth[1];
    return Math.round(weight * lift * (1 + .18*item.base + .12*item.grade) * (1 + k*level)) + m*level +
      (kind === "armor" ? awakening.armorBonus(item) : 0);
  }
  function outfitArmorRating(s, balanced=true, armorRule=defaultRule) {
    const kit = s.bladeForge?.outfit;
    if (!kit) return 0;
    const worn = new Set(Object.values(kit.equipped));
    return kit.items.reduce((sum,item) => sum + (worn.has(item.id) ? armorRating(item, item.level, balanced, armorRule) : 0), 0);
  }
  const caps = (r) => (r <= 10 ? [1, 1] : r <= 20 ? [2, 1] : r <= 40 ? [2, 2] : r <= 50 ? [3, 2] : [3, 3]);
  const itemCaps = item => item.affixVersion===1 ? [3,3] : item.lootVersion === 1 ? loot.baseGradeRules[item.grade].caps : caps(item.rank);
  const maxTier = (r) => (r <= 10 ? 1 : r <= 20 ? 2 : r <= 40 ? 3 : 4);
  const cost = item => economy.quote(item.level)?.cost ?? 0;
  const rate = item => economy.quote(item.level)?.success ?? 0;
  const dropRate = item => economy.quote(item.level)?.drop ?? 0;
  // Kept as an explicit per-level table for the existing diagnostic/test API.
  const destroyRates = Object.fromEntries(Array.from({length:9},(_,i)=>[i+11,5]));
  const destroyRate = item => Math.min(100-rate(item)-dropRate(item),destroyRates[item.level] || 0);
  // Version 2 is the notice for "a destroyed item is gone"; a version 1 record read the earlier rule.
  const riskNoticed = (s) => s.forgeRisk?.version === 2;
  const income = (item) =>
    item && item.level >= 13
      ? Math.round(
          bases[item.base].power *
            (item.level - 12) *
            0.6 *
            (1 + 0.2 * marks(item, "yield")) *
            (1 + craft.grindBonus(item.grind, 1) / 100),
        )
      : 0;
  const salvageOre = item => 1 + item.mods.length;
  const armorRate = (s) => rate(currentArmor(s));
  const blade = (id, base, rank, level = 0) => ({ id, base, rank, level, grade: 0, mods: [] });
  const rackCapacity = 120;
  // The plain iron item a new game starts with; also handed out when a destroy leaves nothing to wear.
  const starter = (type, id) => type === "armor" ? { ...blade(id, 0, 1), type: "armor" } : blade(id, 0, 1);
  // Removes a destroyed item and settles what is worn next. Set by the forge rules, which can rank spares.
  let finishDestroy = null;
  const setDestroyFinisher = (finish) => { finishDestroy = finish; };
  function state(s) {
    if (!s.bladeForge) {
      const rank = Math.max(1, Math.min(60, s.huntBest || 0));
      const base = s.huntBest ? balance.dropBase(rank) : 0;
      // Keep prior weapons and their progress intact. Give returning smiths a playable equivalent.
      const item = blade("b1", base, rank, Math.min(20, s.weapon?.level || 0));
      s.bladeForge = {
        version: 1,
        items: [item],
        serial: 1,
        equipped: item.id,
        style: "heavy",
        ore: 0,
        seals: 0,
        deployed: null,
        previousBest: s.best || 0,
        cleared: s.huntBest || 0,
        master: 3,
      };
    }
    return s.bladeForge;
  }
  const current = (s) => {
    const b = state(s);
    return b.items.find((i) => i.id === b.equipped);
  };
  function armors(s) {
    const b = state(s);
    if (!b.armors) {
      const starter = blade("a1",0,Math.max(1,b.cleared),Math.min(20,s.armor.level));
      Object.assign(starter,{type:"armor",grade:s.armor.grade});
      b.armors=[starter];
      b.armorEquipped=starter.id;
      b.armorSerial=1;
      if (s.hunt?.bladeCombat && !s.hunt.armorId) s.hunt.armorId=starter.id;
    }
    return b.armors;
  }
  function currentArmor(s) {
    return armors(s).find(i=>i.id===s.bladeForge.armorEquipped);
  }
  function armorHealth(armor, level, balanced) {
    if (!balanced) return 170 + 6 * level + 2 * armor.base;
    const health = 170 + 5 * armor.base + (4 + 0.25 * armor.base) * level;
    return health * (1 + balance.tuning.healthLift * balance.baseWeight(armor.base)) * balance.itemLevelMultiplier(armor.itemLevel);
  }
  // Rule 2: the hero's health comes from the level (HeroLevel), the chest armour keeps only its options.
  const heroHealth = (armor, level, balanced, armorRule, lv) =>
    armorRule === 2 ? heroLevel.baseHealth(lv.level, lv.counts.life) : armorHealth(armor, level, balanced);
  function armorStats(s, armor=currentArmor(s), level=armor.level, weapon=current(s), outfitRating, balanced=true, armorRule=defaultRule, which="current") {
    outfitRating ??= outfitArmorRating(s, balanced, armorRule);
    const lv = heroLevel.resolve(s, which);
    const baseHealth=heroHealth(armor, level, balanced, armorRule, lv);
    const healthBonus= value(armor,"vitality")+2*marks(armor,"edge")+craft.grindBonus(armor.grind,2);
    const hp=Math.round(baseHealth*(1+healthBonus/100)*(1+.04*(s.huntLining||0)));
    const chest=chestDefense[armorRule] ?? chestDefense[1];
    const enhancedDefense=Math.round(level*chest.per)+armor.grade*2+3*marks(weapon,"ward");
    const baseDefense=armor.lootVersion===1 ? enhancedDefense : Math.min(chest.cap,enhancedDefense);
    const defense=Math.min(45,baseDefense+Math.ceil(armor.base/3)+value(armor,"plating")+3*marks(armor,"ward"));
    return {hp,defense,armorRating:(armor.firstJourneyEmpty?0:armorRating(armor,level,balanced,armorRule))+outfitRating, outfitArmorRating:outfitRating};
  }
  // `legacy`: the kind numbers shipped before AS1-1 and none of the bound kind traits.
  // opts.parts: also return the health parts (lifeParts) — a map's snapshot seals them; stored fights do not carry them.
  // opts (HL1 §5.2.3): armorRule 1 = the shipped armour health (published balance revisions), 2 = health from the
  // level; heroLevel "current" (the save), HeroLevel.BASE (level 1, no picks: item scores, a map's bound hero) or {level, counts}.
  function skills(s, item=current(s), armor=currentArmor(s), style=state(s).style, outfitRating, legacy=false, balanced=true, opts={}) {
    const armorRule = opts.armorRule ?? defaultRule, lv = armorRule === 2 ? heroLevel.resolve(s, opts.heroLevel ?? "current") : heroLevel.BASE;
    // First journey trainings (docs/first-journey-next/plan.md §4.3): attack on the weapon, guard on the armour rating,
    // life on the flat health the map seals. This is the one place that adds them.
    const family = bases[item.base].family, trained = journey.trained(s), training = trained.attack;
    const weapon = weaponStats(item, item.level, legacy, balanced);
    weapon.attack += training;
    weapon.minDamage += training;
    weapon.maxDamage += training;
    const a = weapon.attack;
    const profile = weaponProfile(item, legacy);
    const mods=Object.fromEntries(item.mods.filter(m=>!affixes.defs[m.key]).map(m=>[m.key,affixes.effectiveValue(item,m)]));
    const combined={
      guard:value(armor,"parryHeal"), recovery:value(armor,"mending")+marks(armor,"yield")+(armor.grind||[]).filter(z=>z===1).length,
      fortify:value(armor,"retaliation"),
    };
    for (const [key,bonus] of Object.entries(combined)) if (bonus) mods[key]=(mods[key]||0)+bonus;
    const blockBonus=(1-craft.grindBonus(item.grind,0)/100)*(1-craft.grindBonus(armor.grind,0)/100)*(1-value(armor,"bracing")/100);
    const pct = (key) => 1 + value(item, key) / 100;
    const stats = {
      ...weapon,
      blockedDamagePercent: profile.blockedDamagePercent ?? 25,
      ...armorStats(s,armor,armor.level,item,outfitRating,balanced,armorRule,lv),
      skillWard:value(armor,"skillWard"), lastWard:value(armor,"lastWard"),
      heavy: Math.round(a * 2.1 * pct("heavy") * (family === 2 ? 1.12 : 1) * (profile.heavyMultiplier ?? 1)),
      counter: Math.round(a * 2.8 * pct("counter") * (family === 3 ? 1.3 : 1) * (item.ascended?.style === "counter" ? 0.8 : 1)),
      rupture: Math.round(a * 0.85 * pct("rupture")),
      strike: Math.round(a * pct("strike")),
      opening: family === 0 ? 20 : 0,
      finish: value(item, "finish") + (family === 1 ? 15 : 0),
      style,
      ascension: item.ascended?.style,
      armorAscension: armor.ascended?.style,
      guardBonus: (1-blockBonus)*100,
      mods,
      // Kind traits bound to a hunt on the rule clock (hand-over §4.3).
      ...(legacy ? {} : { hitScale: profile.interval / 2000, woundGain: profile.woundGain ?? 1, ruptureAt: profile.ruptureAt ?? 3,
        deepWounds: profile.deepWounds ?? 0, passesBlocks: !!profile.passesBlocks }),
    };
    const outfit = s.bladeForge?.outfit;
    const worn = new Set(Object.values(outfit?.equipped || {}));
    const parts = outfitRating === 0 && (!item.id || !armor.id) ? [] : (outfit?.items || []).filter(i=>worn.has(i.id));
    if (item.journeyTrait!==undefined || item.journeyWork) {
      if (item.journeyTrait===0) stats.counter=Math.round(stats.counter/.97);
      if (item.journeyTrait===3) stats.heavy=Math.round(stats.heavy*1.08);
      const work=item.journeyWork || [];
      if (work[1]===1) stats.heavy=Math.round(stats.heavy*1.07);
      stats.promotedTrait=item.journeyTrait;
      stats.journeyWork=work;
    }
    const hpBase = {
      base:heroHealth(armor, armor.level, balanced, armorRule, lv),
      bonus:value(armor,"vitality")+2*marks(armor,"edge")+craft.grindBonus(armor.grind,2),
      lining:1+.04*(s.huntLining||0)
    };
    const built = combat.apply(stats,[item,armor,...parts],hpBase,balanced);
    if (trained.guard) built.armorRating = (built.armorRating || 0) + trained.guard;
    if (armorRule !== 2) return built;
    // The health parts the equipment adds (HL1 §5.2.1): the map seals them and HeroLevel.rawHp rebuilds the health.
    const {lifeParts:sealed = {flat:0, bonus:hpBase.bonus, lining:hpBase.lining, cloak:1}, ...rest} = built;
    const lifeParts = trained.life ? {...sealed, flat:sealed.flat + trained.life} : sealed;
    return {...heroLevel.applyRaw(rest, lv.counts), hp:heroLevel.rawHp(lifeParts, lv.level, lv.counts.life), ...(opts.parts ? {lifeParts} : {})};
  }
  const anchors = [
    [1, 30, 32, 8, 420],
    [5, 42, 73, 12, 900],
    [10, 60, 106, 16, 1800],
    [15, 77, 139, 19, 3000],
    [20, 88, 169, 23, 4400],
    [25, 92, 184, 24, 5000],
    [30, 97, 199, 25, 5800],
    [35, 101, 210, 26, 6500],
    [40, 106, 228, 27, 7200],
    [45, 109, 242, 28, 8000],
    [50, 114, 254, 29, 8800],
    [55, 121, 274, 30, 9600],
    [60, 125, 290, 31, 11000],
  ];
  function area(rank) {
    if (!Number.isSafeInteger(rank) || rank<1) throw RangeError("Invalid hunting stage");
    if (rank>60) {
      const x=Math.log2(1+(rank-60)/20);
      return {rank,attack:125,enemyHp:Math.round(290*(1+.35*x)),enemyAttack:Math.round(31*(1+.20*x)),g:Math.round(11000*(1+.15*x))};
    }
    const i = anchors.findIndex((row) => rank <= row[0]),
      hi = anchors[i],
      lo = anchors[Math.max(0, i - 1)];
    const t = (rank - lo[0]) / (hi[0] - lo[0] || 1);
    const field = (n) => Math.round(lo[n] + t * (hi[n] - lo[n]));
    return { rank, attack: field(1), enemyHp: field(2), enemyAttack: field(3), g: field(4) };
  }
  function available(item) {
    if (item.unique || item.corrupted) return [];
    const [p, s] = itemCaps(item);
    const prefixes = item.mods.filter((m) => modDefs[m.key].side === "prefix").length;
    const pool=item.type==="armor" ? Object.keys(loot.armorDefs) : weaponKeys;
    return pool.filter(
      (k) =>
        !item.mods.some((m) => affixes.familyOf(m) === affixes.familyOf({key:k})) &&
        (modDefs[k].side === "prefix" ? prefixes < p : item.mods.length - prefixes < s),
    );
  }
  const integer = (lo, hi, rng) => lo + Math.min(hi - lo, Math.floor(rng() * (hi - lo + 1)));
  function addMod(item, key, rng) {
    const choices = available(item);
    if (!choices.length || (key && !choices.includes(key))) return false;
    key ||= choices[integer(0, choices.length - 1, rng)];
    item.mods.push(rollMod(key,item.rank,rng));
    return true;
  }
  function rollMod(key,rank,rng) {
    const roll=rng();
    return rollValue(key,Math.min(maxTier(rank),roll<.4?1:roll<.72?2:roll<.94?3:4),rng);
  }
  function rollValue(key,tier,rng) {
    const [lo,hi]=modDefs[key].ranges[tier-1];
    return {key,tier,value:integer(lo,hi,rng)};
  }
  function validMod(m,rank) {
    if (!m || !Object.hasOwn(modDefs,m.key) || !Number.isInteger(m.tier) || m.tier<1 || m.tier>maxTier(rank) || m.ascended!==undefined) return false;
    const [lo,hi]=modDefs[m.key].ranges[m.tier-1];
    return Number.isInteger(m.value) && m.value>=lo && m.value<=hi;
  }
  function rollReward(s, h, rng, awardedTypes) {
    const b = state(s),
      boss = h.rank % 5 === 0,
      first = h.rank > b.cleared && h.rank % 5 === 1;
    const firstWeaponChoice = h.rank === 1 && b.cleared === 0;
    b.equipmentVersion = 1;
    b.cleared = Math.max(b.cleared, h.rank);
    const ore = boss ? 3 : 1;
    b.ore += ore;
    if (boss) b.seals++;
    const materialPrize = "각인석 +" + ore + (boss ? " · 우두머리 인장 +1" : "");
    const itemPercent = awardedTypes ? 100 : loot.dropOdds(h.rank,first).itemPercent;
    const overflow=[];
    const gearDrops = rollGear(s, h.rank, h.territoryRank, rng, awardedTypes ?? ["weapon","armor"], firstWeaponChoice, itemPercent,h.affixRules===1,overflow);
    return {gearDrops,materialPrize:[materialPrize,...overflow].join(" · ")};
  }
  // Forest victories and exploration share one roll. Overflow converts only the incoming item.
  function rollGear(s, rank, territoryRank, rng, types, firstWeaponChoice, itemPercent = 100, newAffixes = false, overflow = [], options = {}) {
    const b = state(s);
    const base = balance.dropBase(territoryRank || rank);
    const rolled=[];
    const armorRack=armors(s);
    for (const type of types) {
      if (itemPercent < 100 && rng()*100 >= itemPercent) continue;
      const isArmor=type==="armor";
      const id=isArmor ? "a"+ ++b.armorSerial : "b"+ ++b.serial;
      const item=blade(id,base,rank);
      if (options.itemLevel !== undefined) item.itemLevel = options.itemLevel;
      if (isArmor) item.type="armor";
      item.lootVersion=1;
      // GD1: options.drops — the drop revision of the map the piece fell on (sealed); without it revision 1.
      item.grade=loot.rollGrade(rank,rng,!options.monsterRules,options.drops);
      const rule=loot.baseGradeRules[item.grade];
      if (newAffixes) affixes.generateDrop(item,rng,options.rarity,options.drops);
      else {
        const count=integer(rule.min,rule.max,rng);
        for (let i=0;i<count;i++) addMod(item,null,rng);
      }
      rolled.push(item);
    }
    const incomingWeapon=rolled.find(i=>i.type!=="armor");
    if (incomingWeapon) incomingWeapon.weaponKind=weaponKinds[integer(firstWeaponChoice ? 1 : 0,weaponKinds.length-1,rng)];
    const gearDrops=[];
    for (const item of rolled) {
      const type=item.type||"weapon", rack=type==="armor"?armorRack:b.items;
      // A map that sealed the spare slots (run.salvage): judged as it would be kept, its lines cut first. options.incoming
      // gathers what was taken apart.
      if (options.incoming) {
        awakening.trimDrop(item, options.awakeningDrops);
        const taken = salvage.incoming(s, item, {type, name:name(item), count:rack.length, capacity:rackCapacity,
          ore:salvageOre(item), keep:options.keep});
        if (taken) { options.incoming.push({...taken, type, name:name(item)}); continue; }
      } else if (rack.length>=rackCapacity) {
        const ore=salvageOre(item);
        b.ore+=ore;
        overflow.push((type==="armor"?"흉갑":"무기")+" 보관함 가득 참 · "+name(item)+" ("+loot.itemRarity(item).name+") 자동 분해 · 각인석 +"+ore);
        continue;
      }
      awakening.trimDrop(item, options.awakeningDrops);
      rack.push(item);
      gearDrops.push({id:item.id,type,base,grade:item.grade,lines:item.mods.length,
        ...(item.itemLevel!==undefined?{itemLevel:item.itemLevel}:{}),
        ...(item.weaponKind?{weaponKind:item.weaponKind}:{}),...(newAffixes?{affixVersion:1}:{}),
        ...(item.unique?{unique:item.unique}:{}),...options.source});
    }
    return gearDrops;
  }
  // What holds a piece in place right now, whoever asks to take it: salvage one by one or in bulk, sell it (docs/salvage-awakening/plan.md §5.3).
  function heldBy(s, item) {
    const hero = s.mapHunt?.run?.hero, id = item.id;
    if ([s.hunt?.bladeId, s.hunt?.armorId, hero?.bladeId, hero?.armorId, ...(s.hunt?.affixGearIds || [])].includes(id))
      return {key:"hunt", message:"현재 사냥에서 사용 중인 장비입니다."};
    const message = item.soulChoice ? "영혼각인 후보를 먼저 확정하세요." : id === s.affixWallet?.pending?.id ? "진행 중인 세공을 먼저 마치세요." :
      item.work ? "진행 중인 제작 공정을 먼저 마치세요." : item.finalTrial ? "진행 중인 마지막 돌파를 먼저 마치세요." : "";
    return message ? {key:"work", message} : null;
  }
  function rewardText({gearDrops,materialPrize}) {
    const gear = gearDrops.map(item =>
      name(item) + " · " + loot.qualityName(item.grade) + " · 옵션 " + item.lines + "줄");
    return [...gear, materialPrize].join(" · ");
  }
  function reward(s,h,rng) {
    return rewardText(rollReward(s,h,rng));
  }
  function enhance(s, item, base, itemName, rng, pay, useGuards = true) {
    if (item.finalTrial) return {ok:false, message:"진행 중인 마지막 돌파를 먼저 마치세요."};
    if (item.level >= 20) return {ok:false, message:"+20 완성 장비입니다."};
    if (journey.requiredItem(s,item) && base.destroy>0) return {ok:false,message:journey.protectedReason};
    if (journey.enhanceCap(s,item)) return {ok:false,message:journey.enhanceCap(s,item)};
    // ST1: an equipped 10% scroll joins every ordinary strike (not a guarantee, which passes useGuards=false).
    if (useGuards) base = economy.scrolledQuote(s, base);
    const quote = useGuards ? economy.guardedQuote(s, base) : base;
    // A lock stops only a strike that can destroy; a guard or a guarantee brings that to 0.
    if (item.locked && quote.destroy > 0) return {ok:false, message:salvage.lockedRisk};
    if (s.gold < quote.cost) return {ok:false, message:"강화 골드가 부족합니다."};
    const destroy = Math.max(0, Math.min(100 - base.success, base.destroy || 0));
    const drop = Math.max(0, Math.min(100 - base.success - destroy, base.drop || 0));
    // The player must have seen the one-time notice before any hit that can reset the item.
    if (quote.destroy > 0 && !riskNoticed(s))
      return {ok:false, code:"riskNotice", message:"강화 파괴 안내를 먼저 확인하세요."};
    pay(s, quote.cost);
    const outcome = economy.rollOutcome({success:base.success, drop, destroy}, rng() * 100);
    // The scroll is spent only by an attempt that rolled (gold paid, notice seen).
    const spent = (useGuards ? economy.spendGuard(s, outcome) : "") + (base.scrolled ? economy.spendScroll(s) : "");
    const success = outcome === "success";
    if (quote.destroy > 0) s.forgeRisk.attempts++;
    if (outcome === "destroy") {
      if (!quote.destroy) return {ok:true, kind:"info", outcome:"hold", message:itemName + " +" + item.level + " 유지 · 파괴 방어" + spent};
      const from = item.level;
      s.forgeRisk.breaks++;
      // The item leaves the game here; nothing of it is kept or refunded.
      const gone = finishDestroy?.(s, item, itemName);
      if (gone) return {ok:true, kind:"loss", outcome:"destroy", from, ...gone};
      // An item outside every rack (rule-level calculations) restarts at +0, as its iron replacement would.
      item.level = 0;
      delete item.work;
      return {ok:true, kind:"loss", outcome:"destroy", from,
        message:itemName + " +" + from + " → +0 · 강화 파괴"};
    }
    if (outcome === "drop") {
      if (!quote.drop) return {ok:true, kind:"info", outcome:"hold", message:itemName + " +" + item.level + " 유지 · 하락 방어" + spent};
      const from = item.level;
      item.level = Math.max(0, from - 1);
      return {ok:true, kind:"loss", outcome:"drop", from,
        message:itemName + " +" + from + " → +" + item.level + " · 강화 하락"};
    }
    if (success) item.level++;
    return {ok:true, kind:success ? "win" : "info", outcome:success ? "success" : "hold",
      message:itemName + " +" + item.level + (success ? " 강화 성공" : " 강화 유지") + spent};
  }
  function act(s, action, arg, rng, pay) {
    const b = state(s);
    const armorAction=action.startsWith("bladeArmor");
    const item=armorAction ? currentArmor(s) : current(s);
    const ok = (message, kind = "win") => ({ ok: true, message, kind });
    const fail = (message) => ({ ok: false, message });
    const deployed = (id) => !!id && (id===b.deployed || id===b.extraDeployed);
    if (item.soulChoice && ["bladeEtch","bladePolish","bladeArmorEtch","bladeArmorPolish"].includes(action)) return fail("영혼각인 후보를 먼저 확정하세요.");
    switch (action) {
      case "bladeStyle":
        if (!Object.hasOwn(styles, arg)) return fail("검술을 확인하세요.");
        b.style = arg;
        return ok(styles[arg] + " 검술 선택");
      case "bladeMaster": {
        const i = Number(arg);
        if (b.cleared < 60 || !Number.isInteger(i) || i < 0 || i > 3) return fail("60단계 첫 승리가 필요합니다.");
        b.master = i;
        return ok(names[8 + i] + " 우두머리 추적");
      }
      case "bladeArmorEquip": {
        if (!armors(s).some(i=>i.id===arg)) return fail("방어구를 확인하세요.");
        b.armorEquipped=arg;
        return ok(name(currentArmor(s))+" 장착");
      }
      case "bladeArmorSalvage": {
        const rack=armors(s), index=rack.findIndex(i=>i.id===arg);
        if (journey.requiredItem(s,rack[index])) return fail(journey.protectedReason);
        if (index<0 || arg===item.id || arg===s.hunt?.armorId || rack[index].soulChoice) return fail("전투·장착 중인 방어구는 분해할 수 없습니다.");
        // Same guard as bulk salvage: a map run, running or stopped, keeps the armor it bound.
        if (arg===s.mapHunt?.run?.hero?.armorId) return fail("사냥 중인 장비는 지도가 끝난 뒤 분해할 수 있습니다.");
        const held=heldBy(s,rack[index]);
        if (held) return fail(held.message);
        const taken=salvage.dismantle(s,rack[index],salvageOre(rack[index]));
        if (!taken.ok) return fail(taken.message);
        rack.splice(index,1);
        return ok("방어구 분해 · "+taken.message);
      }
      case "bladeEquip": {
        const target = b.items.find((x) => x.id === arg);
        if (!target || deployed(target.id)) return fail("무기를 회수한 뒤 장착하세요.");
        b.equipped = target.id;
        return ok(name(target) + " 장착");
      }
      case "bladeDeploy": {
        const target = b.items.find((x) => x.id === arg);
        if (
          !target ||
          target.level < 13 ||
          target.soulChoice ||
          target.id === b.equipped ||
          target.id === s.hunt?.bladeId ||
          deployed(target.id) || (b.deployed && (b.extraDeployed || !(b.soul?.learned.land || s.imprints?.land)))
        )
          return fail("여분의 +13 이상 무기와 빈 배치 자리가 필요합니다.");
        if (b.deployed) b.extraDeployed=target.id;
        else b.deployed=target.id;
        return ok(name(target) + " 배치 · 분당 " + income(target) + " G");
      }
      case "bladeRecall": {
        const id=arg || b.deployed;
        if (!deployed(id)) return fail("배치한 무기를 확인하세요.");
        if (id===b.extraDeployed) b.extraDeployed=null;
        else { b.deployed=b.extraDeployed || null; b.extraDeployed=null; }
        return ok("무기를 보관함으로 회수했습니다.");
      }
      case "bladeSalvage": {
        const i = b.items.findIndex((x) => x.id === arg);
        if (journey.requiredItem(s,b.items[i])) return fail(journey.protectedReason);
        if (i < 0 || arg === b.equipped || arg === s.hunt?.bladeId || deployed(arg) || b.items[i].soulChoice)
          return fail("전투·장착 중인 무기는 분해할 수 없습니다.");
        if (arg === s.mapHunt?.run?.hero?.bladeId) return fail("사냥 중인 장비는 지도가 끝난 뒤 분해할 수 있습니다.");
        const held = heldBy(s, b.items[i]);
        if (held) return fail(held.message);
        const taken = salvage.dismantle(s, b.items[i], salvageOre(b.items[i]));
        if (!taken.ok) return fail(taken.message);
        b.items.splice(i, 1);
        return ok("무기 분해 · " + taken.message);
      }
      case "bladeArmor":
      case "bladeForge": {
        if (arg && arg !== item.id) return fail("장착 장비가 바뀌었습니다.");
        return enhance(s, item, {cost:cost(item), success:rate(item), drop:dropRate(item), destroy:destroyRate(item)}, name(item), rng, pay);
      }
      case "bladeArmorEtch":
      case "bladeEtch": {
        const charge = arg ? 8 : 2;
        if (b.ore < charge || (arg && !b.seals))
          return fail("각인석 " + charge + "개" + (arg ? "와 우두머리 인장 1개" : "") + "가 필요합니다.");
        if (awakening.full(item)) return fail(awakening.fullMessage);
        if (!addMod(item, arg, rng)) return fail("빈 접두·접미 자리와 중복 옵션을 확인하세요.");
        b.ore -= charge;
        if (arg) b.seals--;
        salvage.markCrafted(s, item);
        const m = item.mods.at(-1);
        return ok(modDefs[m.key].name + " +" + m.value + (m.key==="plating" ? "%p" : "%") + " 각인");
      }
      case "bladeArmorPolish":
      case "bladePolish": {
        const m = item.mods.find((x) => x.key === arg);
        if (!m || item.corrupted || item.unique || affixes.defs[m.key] || m.ascended || b.ore < 3) return fail("연마할 옵션과 각인석 3개가 필요합니다.");
        const [lo, hi] = modDefs[m.key].ranges[m.tier - 1];
        if (m.value >= hi) return fail("이미 이 등급의 최고 수치입니다.");
        b.ore -= 3;
        m.value = integer(lo, hi, rng);
        salvage.markCrafted(s, item);
        return ok(modDefs[m.key].name + " 연마 · " + m.value + (m.key==="plating" ? "%p" : "%"));
      }
    }
    return fail("알 수 없는 무기 행동입니다.");
  }
  function valid(b) {
    const nat = (n) => Number.isSafeInteger(n) && n >= 0,
      ids = new Set();
    if (
      !b ||
      b.version !== 1 ||
      (b.equipmentVersion !== undefined && b.equipmentVersion !== 1) ||
      !nat(b.serial) ||
      !nat(b.ore) ||
      !nat(b.cleared) ||
      !nat(b.master) ||
      b.master > 3 ||
      !Object.hasOwn(styles, b.style) ||
      !Array.isArray(b.items) ||
      !b.items.length ||
      b.items.length > rackCapacity + salvage.spare
    )
      return false;
    if (b.armors === undefined) {
      if (b.armorSerial !== undefined || b.armorEquipped !== undefined || b.items.some(i=>i?.lootVersion !== undefined)) return false;
    } else if (!Array.isArray(b.armors) || !b.armors.length || b.armors.length>rackCapacity+salvage.spare || !nat(b.armorSerial) ||
      !b.armors.some(i=>i?.id===b.armorEquipped) || b.armors.some(i=>i?.type!=="armor")) return false;
    if (b.items.some(i=>i?.type!==undefined)) return false;
    for (const i of [...b.items,...(b.armors||[])]) {
      const armor=i?.type==="armor";
      if (
        !i ||
        (i.weaponKind !== undefined && (armor || !weaponKinds.includes(i.weaponKind))) ||
        typeof i.id !== "string" ||
        !(armor ? /^a[1-9]\d*$/ : /^b[1-9]\d*$/).test(i.id) ||
        (i.firstForestItem !== undefined && !(i.firstForestItem === (armor ? "woodArmor-1" : "woodSword-1") ?
          [armor ? "a1" : "b1", armor ? "a2" : "b2"].includes(i.id) :
          (armor ? i.firstForestItem === "woodArmor-2" : ["woodSword-2","stoneHammer-1"].includes(i.firstForestItem)) && i.base === 0 &&
            (i.weaponKind === "mace") === (i.firstForestItem === "stoneHammer-1"))) ||
        (i.firstJourneyEmpty !== undefined && (i.firstJourneyEmpty !== true || i.firstForestItem ||
          i.id !== (armor ? "a1" : "b1") || i.level!==0 || i.base!==0 || i.mods?.length!==0)) ||
        Number(i.id.slice(1)) > (armor ? b.armorSerial : b.serial) ||
        ids.has(i.id) ||
        !nat(i.base) ||
        !bases[i.base] ||
        !nat(i.rank) ||
        i.rank < 1 ||
        i.rank > 60 ||
        !balance.validDropLevel(i) ||
        !nat(i.level) ||
        i.level > 20 ||
        !Array.isArray(i.mods) || !awakening.valid(i)
      )
        return false;
      if (
        !Number.isInteger(i.grade) || i.grade<0 || i.grade>3 ||
        (i.lootVersion!==undefined && i.lootVersion!==1) ||
        (!armor && i.lootVersion===undefined && i.grade!==0) ||
        (i.lootVersion===1 && i.affixVersion!==1 && i.mods.length<loot.baseGradeRules[i.grade].min) ||
        (i.marks !== undefined &&
          (!Array.isArray(i.marks) ||
            i.marks.length > 3 ||
            i.marks.some((m) => !["edge", "ward", "yield"].includes(m)))) ||
        (i.grind !== undefined &&
          (!Array.isArray(i.grind) || i.grind.length !== 3 || !i.grind.every((z) => [0, 1, 2].includes(z))))
      )
        return false;
      if (
        i.work !== undefined &&
        (!i.work ||
          !Number.isInteger(i.work.index) ||
          i.work.index < 0 ||
          i.work.index > 2 ||
          (i.work.index === 0 && !Array.isArray(i.work.passes)) ||
          (i.work.index === 1 && !["turn", "health", "enemy", "stamina", "offset"].every((k) => nat(i.work[k]))) ||
          (i.work.index === 2 && (!nat(i.work.dips) || i.work.dips > 2 || !Number.isFinite(i.work.started))))
      )
        return false;
      if (
        i.finalTrial !== undefined &&
        (!i.finalTrial ||
          i.level !== 19 ||
          !["edge", "ward", "yield"].includes(i.finalTrial.key) ||
          !nat(i.finalTrial.revision) ||
          !nat(i.finalTrial.id) ||
          !Array.isArray(i.finalTrial.loads))
      )
        return false;
      if (!affixes.validState(i,modDefs)) return false;
      ids.add(i.id);
      if (i.affixVersion===1) continue;
      const seen = { ...i, mods: [] };
      for (const m of i.mods) {
        if (!m || !available(seen).includes(m.key) || !nat(m.tier) || !m.tier || m.tier > maxTier(i.rank))
          return false;
        const [lo, hi] = modDefs[m.key].ranges[m.tier - 1];
        if (m.ascended===undefined ? !nat(m.value) || m.value<lo || m.value>hi : m.value!==0) return false;
        seen.mods.push(m);
      }
    }
    return (
      b.items.some(i=>i.id===b.equipped) &&
      nat(b.seals) &&
      (b.extraDeployed==null || (b.deployed && b.extraDeployed!==b.deployed && b.extraDeployed!==b.equipped && b.items.some(i=>i.id===b.extraDeployed && i.level>=13))) &&
      (b.deployed === null ||
        (b.deployed !== b.equipped && b.items.some((i) => i.id === b.deployed && i.level >= 13)))
    );
  }
  return {
    ...loot, armors, currentArmor, armorStats, armorRating, useArmorRule, chestGrowth, chestDefense, levelBase: heroLevel.BASE, weaponKinds, weaponProfile, weaponStats, itemCaps, rackCapacity,
    validItemLevel: balance.validItemLevel,
    styles,
    bases,
    modDefs,
    state,
    current,
    swordFamily, weaponFamily, weaponFamilyName:key=>weaponNames[key],
    name,
    attack,
    area,
    caps,
    cost,
    rate,
    destroyRate, destroyRates, dropRate, economy, riskNoticed, starter, setDestroyFinisher,
    income,
    salvageOre, enhance,
    armorRate,
    skills,
    available, maxTier, integer, rollMod, rollValue, validMod,
    reward, rollReward, rollGear, rewardText, heldBy,
    act,
    valid,
  };
})();
if (typeof module !== "undefined") module.exports = BladeRules;
