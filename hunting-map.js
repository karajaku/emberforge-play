"use strict";

// A map has one rule clock. Pack composition and loot use the monster's sequence number;
// combat RNG is independent so a faster weapon does not reroll the route.
const HuntingMap = (() => {
  const node = typeof module !== "undefined";
  const balance = node ? require("./equipment-balance.js") : EquipmentBalance;
  const combat = node ? require("./attack-speed-combat.js") : AttackSpeedCombat;
  const heroUnits = node ? require("./hero-units.js") : HeroUnits;
  const trail = node ? require("./hunt-trail.js") : HuntTrail;
  const heroLevel = node ? require("./hero-level.js") : HeroLevel;
  const journey = node ? require("./first-journey.js") : FirstJourney;
  const drops = node ? require("./drop-tables.js") : DropTables;
  const grades = ["normal","magic","rare","unique","boss"];
  const rarities = ["normal","magic","rare","unique"];
  const types = ["weapon","armor","outfit"];
  const weaponAreas = {
    sword:{name:"횡베기",limit:3,singlePercent:100},
    mace:{name:"내려찍기",limit:4,singlePercent:100},
    axe:{name:"십자 베기",limit:5,singlePercent:100},
    dagger:{name:"찌르기",limit:1,singlePercent:115},
  };
  Object.values(weaponAreas).forEach(Object.freeze);
  const weaponArea = kind => weaponAreas[kind];
  const row = cell => Math.floor(cell/3), col = cell => cell%3;
  const order = [1,0,2,4,3,5,7,6,8];
  const byThreat = (a,b) => order.indexOf(a.cell)-order.indexOf(b.cell);
  const gradeHp = Object.freeze([1,1.18,1.4,2.2]);
  const fixedFormationVersion = 7;
  const earlyDamageVersion = 8;
  const threatVersion = 9;
  // PB1 (docs/poe2-baseline-design.md): map version 10 fights in the researched units. The rest of the
  // game keeps computing in the older units; a map converts the bound hero once at admission.
  // BL1-1 (docs/balance-equations-design.md): its units and monster numbers come from the formulas in
  // web/map-equations.js and a published revision of web/map-balance.js, wired in by game.js.
  const unitVersion = 10;
  // HL1 (docs/hero-level-design.md §5.5): map version 11 pays experience for its kills. It seals the level-free
  // hero (heroBase), its health parts and the entry level; HeroLevel.applyMap puts the level and the picks on it.
  // A level-up stops the rule clock in phase "level" until the player picks a bonus.
  const levelVersion = 11;
  // LP1 (docs/level-points-design.md §5.1): map version 12 keeps a level-up's picks as points. A stop asks only for the
  // levels gained since the last one the player answered (run.levelAck); "bank" answers it without a pick, and a
  // point is spent at any time in the fight. The hero may enter with points left (levelStart Σcounts ≤ picksAt).
  const pointsVersion = 12;
  // BC1 (docs/tutorial-guide/plan-boss.md §5, §10): map version 13 has two kinds of map and no defeat. run.stage "field" is a
  // pack of twenty regulars of the stage (no boss, no discovery, no flask; the hero holds at 1 health); "boss" is the stage's
  // boss alone, entered by the player's press. Kills pay at once (gold × γ, experience e(t), scaled gear odds), a level-up
  // never stops the clock, and the numbers are sealed from balance revision 6 on. A first boss win (run.first) pays once.
  const stageVersion = 13;
  // MUD-R1 keeps the stage rules and balance; version 14 fences the new field roster from older decoders.
  const rosterVersion = 14;
  const lastVersion = rosterVersion;
  const stageKinds = Object.freeze(["tusk","alpha","wyrm","elder"]);
  const stageBossKind = tier => stageKinds[(tier-1)%stageKinds.length];
  const isField = run => run.stage==="field", isStageBoss = run => run.stage==="boss";
  const openingLeadMs = 135;
  const hasQuickOpening = run => run.version >= stageVersion && isField(run) && !run.firstJourney && run.tier <= 5;
  let equations = null;
  const useEquations = provider => { equations = provider; };
  // A draft revision (web/map-balance.js) may be played by the balance tool and the tests — and, since 2026-12-09, by the game
  // page through its one switch file web/stage-rules-live.js (revision 7, frozen).
  let draftsAllowed = false;
  const allowDraftBalance = on => { draftsAllowed = !!on; };
  const unitAdmissible = () => draftsAllowed || !balanceOf().revision(balanceOf().latest())?.draft;
  // OB1-B: a draft revision on top of the published ones is entered by the measurement tool and the tests only (revision 4 was
  // the first, published 2026-12-03). Only the game page's switch (web/stage-rules-live.js) turns it on; Node never loads that file.
  let draftEntry = false;
  let quickOpening = false;
  const enterDraftRevision = (on, options) => {
    draftEntry = !!on;
    quickOpening = draftEntry && options?.quickOpening === true;
  };
  // OB1-B (docs/onboarding-story/plan.md §7, §9): the first revision with the rally map, the first-ember guarantee and
  // the first-fall refund (all sealed with ledger version 3).
  const rallyRevision = 4;
  // GS1 (docs/graduate-stage1/plan.md §6.1): "grad" is the guarantee map of a first-journey graduate, revision 5 on.
  const gradRevision = 5;
  const bossSets = ["first","rally","grad"];
  // Version 10 stays on the last revision before HL1 (armour rule 1, no level); version 11 enters the latest.
  function revisionFor(version) {
    const b=balanceOf();
    if (version >= levelVersion) return draftEntry && b.newest ? b.newest() : b.latest();
    for (let id=b.latest(); id>=1; id--) if (b.revision(id) && !b.revision(id).params["armor.rule"]) return id;
    return b.latest();
  }
  const balanceOf = id => { if (!equations) throw Error("Map equations are not wired"); return equations; };
  // Version 13 needs a revision that carries its keys (revision 6 on); while that one is a draft only the tool, the tests and the game page's switch enter.
  const stageRevision = id => balanceOf().revision(id)?.params["field.nLate"]!==undefined;
  // v3.11 §5.8: the boss challenge gauge of a stage as the rules stand now (the revision a new stage map enters): the kills
  // needed and what a challenge not won leaves. null: no gauge (a revision without the ratio).
  const stageGauge = tier => { const st=balanceOf().stageGauge?.(revisionFor(stageVersion),tier); return st ? {need:st.gaugeNeed,kept:st.gaugeKept} : null; };
  const stageAdmissible = () => { const id=revisionFor(stageVersion); return stageRevision(id) && (draftsAllowed || !balanceOf().revision(id).draft); };
  // HT1 (docs/hunt-threat-design.md §6). Reference armour at the anchor stages is a fixed
  // table: tests recompute it from the economy, admission never does.
  // These numbers belong to map version 9. A saved map is checked against them, so retuning
  // any of them needs a new map version; editing them in place rejects maps in progress.
  // bossHit is the share before the boss grade weight (x1.32): a boss basic hit lands near 3.3%.
  const threatRules = Object.freeze({
    normalHit:.12, bossHit:.025, skill:.5, rally:.4,
    heal:.5, cooldown:4000, auto:.35, start:1, cap:3, need:60, points:Object.freeze([2,3,4,6]),
    anchors:Object.freeze([[1,170,8,0,2.5],[5,249,34,17,1],[10,259,39,18,1.5],[20,252,44,19,3],
      [30,259,48,19,3],[45,286,57,20,2.5],[60,312,66,21,3]]
      .map(([tier,hp,rating,defense,windup])=>Object.freeze({tier,hp,rating,defense,windup}))),
  });
  // Inverse of the basic-hit mitigation in enemyAttack(): the attack that takes `taken` HP.
  function strikeFor(taken,rating,defense,c=8) {
    const keep=1-defense/100, capped=2*taken/keep;
    return rating>=c*capped ? capped : (c*taken+Math.sqrt(c*c*taken*taken+4*c*keep*taken*rating))/(2*c*keep);
  }
  const approachMs = 820;
  // A newly placed enemy steps in after base + up to spread ms (the boss's arrival in the balance formula too).
  const entryDelay = Object.freeze({base:300,spread:650});
  const hasFixedFormation = run => !!run && (run.version >= fixedFormationVersion || run.heldFormation !== undefined);
  const nearestRow = run => hasFixedFormation(run) ? row(run.enemies.find(e => e?.hp > 0)?.cell) : 0;
  function formation(run) {
    if(!run.enemies.length) return {targetId:null,centerCell:null,cells:[],targets:[]};
    if(run.version===1){
      const id=run.enemies[0].id;
      return {targetId:id,centerCell:null,cells:[],targets:[id]};
    }
    const fixed = hasFixedFormation(run);
    const line=run.enemies.filter(e=>(!fixed || e.hp>0) && (e.readyAt??0)<=(run.elapsed??0)).sort(byThreat);
    const lead=line.find(e=>row(e.cell)===nearestRow(run)), k=run.hero.kind;
    if(!lead) return {targetId:null,centerCell:null,cells:[],targets:[]};
    let cells=[lead.cell], center=lead.cell;
    if(k==="sword") cells=[0,1,2].map(c=>row(lead.cell)*3+c);
    if(k==="axe" || k==="mace"){
      const occupied=new Set(line.map(e=>e.cell));
      // Only an occupied cell can center a cross. Each candidate must cover the
      // primary target. Equal coverage favors the target, then the forward row.
      const centers=k==="axe" ? line.map(e=>e.cell) : [0,1,3,4];
      let coverage=0;
      for(const c of centers){
        const shape=k==="mace" ? [c,c+1,c+3,c+4]
          : order.filter(p=>Math.abs(row(p)-row(c))+Math.abs(col(p)-col(c))<=1);
        if(!shape.includes(lead.cell)) continue;
        const n=shape.filter(p=>occupied.has(p)).length;
        if(n>coverage || (k==="axe" && n===coverage && c===lead.cell)){
          coverage=n;center=c;cells=shape;
        }
      }
    }
    const primary=k==="axe"&&!fixed?line.find(e=>e.cell===center):lead;
    return {targetId:primary.id,centerCell:center,cells,
      targets:[primary.id,...line.filter(e=>e!==primary && cells.includes(e.cell)).map(e=>e.id)]};
  }
  function arrange(run) {
    // Vacancies pull the same lane forward, preserving the previous depth order.
    for(const c of [0,1,2]) run.enemies.filter(e=>e.cell!==undefined && col(e.cell)===c)
      .sort((a,b)=>a.cell-b.cell).forEach((e,i)=>{e.cell=i*3+c;});
    const used=new Set(run.enemies.filter(e=>e.cell!==undefined).map(e=>e.cell));
    for(const e of run.enemies) if(e.cell===undefined){
      e.cell=order.find(cell=>!used.has(cell));
      used.add(e.cell);
    }
    run.enemies.sort(byThreat);
  }
  const packs = ["boar","golem","tree","boar","tree","moth"];
  const bosses = [
    ["tusk","뿌리엄니 돌격대장"], ["golem","균열바위 수문장"], ["elder","이끼숲의 고목왕"],
  ];
  // HL1 v5 §5.7.1: the mean skill power of the regulars a map draws (same weights as the draw) and of its three bosses,
  // and the boss grade's attack weight (1 + 4 × 0.08). The balance formula solves the stage's skill multipliers with them.
  const skillPowers = () => ({normal: packs.reduce((a,k)=>a+trail.enemy(1,k).power,0)/packs.length,
    boss: bosses.reduce((a,[k])=>a+trail.enemy(1,k).power,0)/bosses.length});
  const bossAttackWeight = 1+grades.indexOf("boss")*.08;
  const mods = [
    ["vitality","몬스터 체력 +8%",8,1], ["fatigue","내 공격 간격 +5%",5,2],
    ["might","몬스터 공격력 +12%",12,2], ["frailty","내 최대 체력 −6%",6,2],
    ["fury","몬스터 공격 간격 −8%",8,2], ["elite","매직 이상 몬스터 체력 +12%",12,2],
    ["wither","전투·보급 회복량 −18%",18,1], ["champion","보스 체력 +12%",12,2],
    ["ambush","몬스터 첫 공격 준비시간 −25%",25,2], ["ritual","몬스터 기술 피해 +20%",20,3],
  ].map(([key,label,value,risk])=>Object.freeze({key,label,value,risk}));
  const uintMax = 0xffffffff;
  const int = (v,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  const obj = v=>v!==null && typeof v==="object" && !Array.isArray(v);
  const validTier=t=>int(t,1);
  const count = t=>Math.min(10,Math.max(0,t-9));
  const startsAt = Object.fromEntries(mods.map((effect,i)=>[effect.key,10+i]));
  const has = (run,key)=>run.tier>=startsAt[key];
  // The strength of an attached effect. Version 10 reads the effective multiplier sealed at admission
  // (R3: m^(1 − effects.offset)); earlier versions keep the written multiplier.
  const written = Object.freeze({vitality:1.08,fatigue:1.05,might:1.12,fury:.92,elite:1.12,wither:.82,champion:1.12,ambush:.75,ritual:1.2});
  const fx = (run,key)=>run.version>=unitVersion ? (run.threat?.effects?.[key] ?? 1) : has(run,key) ? written[key] : 1;
  // The eleven sets of modifiers are shared by admission previews, loot and save checks. GD1: the gear odds of each set come
  // from the drop data (web/drop-data.js through DropTables.mapOdds), once per drop revision. A map in progress reads the
  // revision it sealed (run.drops, a map without the mark revision 1); a preview outside a map reads the latest (§4.3 R2~R4).
  const effectSets=Array.from({length:11},(_,size)=>{
    const effects=Object.freeze(mods.slice(0,size));
    return {effects,risk:effects.reduce((sum,e)=>sum+e.risk,0)};
  });
  const planCache=new Map();
  function plansOf(rev) {
    const params=drops.revision(rev);
    let plans=planCache.get(params);
    if (!plans) {
      plans=effectSets.map(({effects,risk})=>{
        const odds=drops.mapOdds(params,risk);
        return Object.freeze({name:"이끼숲",element:"땅",effects,risk,odds,displayOdds:drops.displayMapOdds(params,odds)});
      });
      planCache.set(params,plans);
    }
    return plans;
  }
  const runDrops = run => run?.drops ?? 1;
  function preview(tier,rev=drops.latest()) {
    if (!validTier(tier)) throw RangeError("Invalid map tier");
    return plansOf(rev)[count(tier)];
  }
  // The stage window's odds of a stage (hunting-map-view.js '자세히', §4.3 R4 and [v2-c5]): the stage of the version 13 map in
  // progress shows the revision that map sealed, every other stage the latest.
  function stageOdds(tier,run) {
    const latest=drops.latest();
    const running=run?.version>=stageVersion && run.tier===tier;
    const rev=running ? runDrops(run) : latest, params=drops.revision(rev);
    // A challenge opened from an active field pack is a new expedition with the latest boss rule.
    const bossParams=running && isStageBoss(run) ? params : drops.revision(latest);
    const plan=preview(tier,rev);
    const detail={...plan,gradeShare:drops.gradeShare(params,tier),bossRareFloor:bossParams["stage.bossRareFloor"]};
    if (hasGearBonus(params)) {
      const share=running && isField(run) ? gearShare(run) : (balanceOf().stage(revisionFor(stageVersion),tier)?.gearFactor ?? 1);
      detail.fieldGear=Object.fromEntries(grades.slice(0,4).map(g=>[g,drops.fieldGear(params,plan.odds[g],g,share)]));
    }
    return detail;
  }
  function randomAt(seed,index,salt) {
    let n=(seed ^ Math.imul(index+1,0x9e3779b9) ^ Math.imul(salt,0x27d4eb2d))>>>0;
    n=Math.imul(n^(n>>>16),0x85ebca6b);
    n=Math.imul(n^(n>>>13),0xc2b2ae35);
    return ((n^(n>>>16))>>>0)/4294967296;
  }
  const discoveryVersion = 5;
  const discoveryRewardVersion = 6;
  const discoveryTable = Object.freeze([
    [3000,12,  50, 1200], [2400,15, 100, 1600], [1700,18, 150, 2100],
    [1100,21, 200, 2600], [ 700,25, 300, 3400], [ 500,30, 400, 4500],
    [ 300,36, 500, 6000], [ 170,44, 700, 8000], [  90,55,1000,11000],
    [  40,70,1500,16000],
  ].map(([chance,healPercent,supplyBps,chestBps]) =>
    Object.freeze({chance,healPercent,supplyBps,chestBps})));
  // New maps widen the gold differences while keeping the existing draw and recovery.
  const discoveryRewardTable = Object.freeze([
    [  50,   300], [ 100,   700], [ 175,  1300], [ 300,  2500], [ 500,  4500],
    [ 900,  7600], [1500, 12500], [2700, 20000], [5000, 30000], [9000, 50000],
  ].map(([supplyBps,chestBps],i) =>
    Object.freeze({...discoveryTable[i],supplyBps,chestBps})));

  function discoveryTiersAt(offset) {
    // Each interval is shorter than the distance between the three points.
    return [0,10000,20000].map(stride => {
      let point = offset + stride;
      return 1 + discoveryTable.findIndex(row => (point -= 3*row.chance) < 0);
    });
  }
  function discoveryTiers(seed, kind) {
    const encounter = kind === "food" ? 61 : 62;
    const offset = Math.floor(randomAt(seed,encounter,31)*10000);
    const tiers = discoveryTiersAt(offset);
    // The shuffle gives each slot the same odds as picking any one of the points.
    for (let i=2; i>0; i--) {
      const j = Math.floor(randomAt(seed,encounter,32+i)*(i+1));
      [tiers[i],tiers[j]] = [tiers[j],tiers[i]];
    }
    return tiers;
  }
  function discoveryPrize(run, kind, tier, hpBefore, foodPaid) {
    const table = run.version >= discoveryRewardVersion ? discoveryRewardTable : discoveryTable;
    const {healPercent,supplyBps,chestBps} = table[tier-1];
    const gold = Math.max(1,Math.round(run.delivery.budget*(kind==="food" ? supplyBps : chestBps)/10000));
    if (kind==="chest") return {tier,gold};
    const heal = Math.round(run.maxHp*healPercent/100*fx(run,"wither"));
    return {tier,gold,healPercent,healed:Math.min(run.maxHp-hpBefore,heal),food:Number(foodPaid)};
  }
  function discovery(run) {
    if (!run || run.version < discoveryVersion || run.phase !== "event") return null;
    const kind = run.event, selected = run.findChoices[kind];
    if (!selected) return {kind,selected:null};
    const options = discoveryTiers(run.seed,kind).map(tier => discoveryPrize(run,kind,tier,selected.hpBefore,run.foodPaid));
    return {kind,selected:selected.index,options};
  }
  // share (version 13 packs): every rarity's odds times the sealed gear share (field.gearKills / N(t)).
  const gearShare = run => run.version>=stageVersion && isField(run) ? run.threat.gearFactor : 1;
  // rev: the drop revision the roll reads (a map's sealed one); without it revision 1, the values before GD1.
  function rollGear(tier,grade,probability,typeRoll,share=1,rev=1) {
    const params=drops.revision(rev), odds=preview(tier,rev).odds[grade], p=probability*100/share;
    if (p>=odds.gear) return null;
    return {rarity:drops.pickRarity(params,odds,p),type:drops.pickType(params,typeRoll)};
  }
  // Data validation allows at most +2400%, so a 100% base chance can award 25 pieces.
  const maxGearPerKill=25;
  const hasGearBonus = p => Object.values(p["monster.gradeGearQuantity"]).some(Boolean) ||
    Object.values(p["monster.gradeGearRarity"]).some(Boolean);
  function killGear(run,id,grade) {
    if (run.firstJourney) return [];
    if (isStageBoss(run)) return run.first===1 ? [stageBossGear(run)].filter(Boolean) : [];
    const share=gearShare(run), rev=runDrops(run), roll=salt=>randomAt(run.seed,id,salt);
    const params=drops.revision(rev);
    if (run.version>=stageVersion && isField(run) &&
        (params["monster.gradeGearQuantity"][grade] || params["monster.gradeGearRarity"][grade])) {
      const gear=drops.fieldGear(params,preview(run.tier,rev).odds[grade],grade,share);
      const whole=Math.floor(gear.expected);
      const count=whole+Number(roll(11)<gear.expected-whole);
      return Array.from({length:count},(_,i)=>{
        // Slots 128–177 are reserved for the rarity and type of each piece from this kill.
        const value=roll(128+i*2);
        const rarity=value<gear.unique?"unique":value<gear.rarePlus?"rare":value<gear.magicOrBetter?"magic":"normal";
        return {rarity,type:drops.pickType(params,roll(129+i*2))};
      });
    }
    const item=rollGear(run.tier,grade,roll(11),roll(12),share,rev);
    return item ? [item] : [];
  }
  // BC1 §5.5 (v3.1): the stage boss's first win always leaves one boss-grade piece. The dice of whether it drops is gone (the
  // same roll, scaled into the gear part of the odds), the dice of its rarity and its kind stay as they are.
  function stageBossGear(run) {
    const rev=runDrops(run), odds=preview(run.tier,rev).odds.boss;
    const item=rollGear(run.tier,"boss",randomAt(run.seed,63,11)*odds.gear/100,randomAt(run.seed,63,12),1,rev);
    if (drops.forRun(run)["stage.bossRareFloor"] && (item?.rarity==="normal" || item?.rarity==="magic")) item.rarity="rare";
    return item;
  }
  // A regular's grade comes from its saved seed and the weights of the expedition it entered.
  function gradeFor(roll,params=drops.legacy(),fieldTier) {
    const [normal,magic,rare]=drops.gradeThresholds(params,fieldTier);
    return roll<normal?"normal":roll<magic?"magic":roll<rare?"rare":"unique";
  }
  const fieldGrade = (run,id) => gradeFor(randomAt(run.seed,id,1),drops.forRun(run),
    run.version>=stageVersion && isField(run) && !run.firstJourney ? run.tier : undefined);
  // docs/monster-grade-power/plan.md §3: a version 13 pack that sealed drop revision 2 or later reads its grades' health,
  // attack, gold and experience from that revision. null: the rules before it (gradeHp, 1 + g × .08, the weight, one flat share).
  const gradeRatioRevision = 2;
  function gradeRatios(run) {
    if (run.version<stageVersion || !isField(run) || run.firstJourney || runDrops(run)<gradeRatioRevision) return null;
    const p=drops.forRun(run);
    return {hp:p["monster.gradeHp"],attack:p["monster.gradeAttack"],gold:p["monster.gradeGold"],xp:p["monster.gradeXp"]};
  }
  // The experience a pack has paid: one sealed share a kill, times the ratio of the grade of each enemy that really fell.
  // The save check asks for the level before it has checked the list, so a broken one counts nothing here and is refused there.
  function fieldXp(run) {
    const ratio=gradeRatios(run);
    if (!ratio) return run.threat.killXp*run.kills;
    if (!Array.isArray(run.defeatedIds)) return 0;
    return run.defeatedIds.reduce((sum,id)=>sum+Math.round(run.threat.killXp*ratio.xp[fieldGrade(run,id)]),0);
  }
  function depth(tier) {
    return 1 + .038 * Math.min(tier-1,59) + .6 * Math.log2(1+Math.max(0,tier-60)/20);
  }
  // Map v3 brings the front line into contact earlier and more often.
  // Pin the pace and strike strength at entry for the entire expedition.
  const enemyBeat = run => run.version >= 3 ? 0.88 : 1;
  // Bigger early hits with fewer repeat swings. First wind-up is unchanged.
  // bossSet: OB1-B v3.4 §8.2, the sealed third-boss set of a stage 1 map before the first clear ("first" or "rally").
  function threatAt(tier,version=threatVersion,revision,bossSet) {
    if (version>=unitVersion) {
      const row=balanceOf().threatAt(tier,revision ?? balanceOf().latest(),bossSet,version>=stageVersion);
      if (!row) return null;
      const {rally,heal,cooldown,auto,cap,need}=threatRules;
      return {...row,rally,heal,cooldown,auto,cap,need};
    }
    const {anchors,normalHit,bossHit}=threatRules, last=anchors.length-1, c=8;
    const hpOf=a=>a.hp, shareOf=share=>share;
    // A running maximum keeps a later, frailer reference from lowering the strike.
    const curve=share=>{let top=0;return anchors.map(a=>top=Math.max(top,strikeFor(shareOf(share,a)*hpOf(a),a.rating,a.defense,c)));};
    const normal=curve(normalHit), boss=curve(bossHit), windup=anchors.map(a=>a.windup);
    let i=anchors.findLastIndex(a=>a.tier<=tier), u=0, late=1;
    if(i>=last){i=last-1;u=1;late=depth(tier)/depth(60);}
    else u=(tier-anchors[i].tier)/(anchors[i+1].tier-anchors[i].tier);
    // Equal neighbours stay exact instead of picking up rounding from the powers.
    const between=values=>values[i]===values[i+1] ? values[i] : Math.pow(values[i],1-u)*Math.pow(values[i+1],u);
    const {skill,rally,heal,cooldown,auto,cap,need}=threatRules;
    return {normal:between(normal)*late,boss:between(boss)*late,windup:between(windup),skill,rally,heal,cooldown,auto,cap,need};
  }
  const hasUnits = run => run.version >= unitVersion;
  const packCap = run => hasUnits(run) ? run.threat.packCap : 8;
  // The bound hero in the researched units: health, damage and time scale; armour rating stays and the
  // mitigation constant moves instead. Damage stays fractional until the final hit is rounded.
  // The exact mark a version 10 hero carries; save checks compare against it.
  const unitsOf = revision => balanceOf().units(revision ?? balanceOf().latest());
  // UC1: the conversion lives in web/hero-units.js, shared with every mode on the common rules.
  const unitMark = (kind,u) => heroUnits.mark(kind,u);
  const unitHero = (snapshot,revision) => heroUnits.bind(snapshot,unitsOf(revision));
  const hasThreat = run => run.version >= threatVersion;
  const earlyDamageWeight = run => run.version < earlyDamageVersion ? 0 : Math.max(0,(9-run.tier)/8);
  const stageRosterRevision = tier => int(tier,6,9) ? 1 : undefined;
  const validRoster = (revision, tier, version, stage, firstJourney) => version===rosterVersion
    ? revision===1 && stageRosterRevision(tier)===revision && stage==="field" && firstJourney===undefined
    : revision===undefined;

  // MUD-P1: use the first boar draw, preserving the wolf slot and the mole's share.
  // Derive the one substitution from the pack's seed and sealed drop table at both spawn and decode.
  function mudPersonId(run) {
    if (run.rosterRevision!==1 || !validRoster(run.rosterRevision,run.tier,run.version,run.stage,run.firstJourney)) return 0;
    const eligible = id => Math.floor(randomAt(run.seed,id,2)*packs.length)===0 &&
      fieldGrade(run,id)==="normal" && randomAt(run.seed,id,47)>=1/3;
    for (let id=6;id<=14;id++) if (eligible(id)) return id;
    for (let id=1;id<=5;id++) if (eligible(id)) return id;
    for (let id=15;id<=20;id++) if (eligible(id)) return id;
    return 0;
  }

  function monster(run,sequence,bossIndex=-1,gradeOverride) {
    const boss=bossIndex>=0, id=boss ? 61+bossIndex : sequence;
    const roll=salt=>randomAt(run.seed,id,salt);
    const staged=run.version>=stageVersion, stageBoss=staged && boss && isStageBoss(run) && !run.firstJourney;
    const grade=boss?"boss":run.lesson?"normal":gradeOverride || fieldGrade(run,id), g=grades.indexOf(grade);
    const kind=stageBoss?stageBossKind(run.tier):boss?bosses[bossIndex][0]:run.firstJourney==="field"?"boar":
      grade==="normal" && id===mudPersonId(run)?"mud-person":packs[Math.floor(roll(2)*packs.length)];
    const def=trail.enemy(1,kind);
    const base=boss?[445,540,670][bossIndex]:52 * (run.version>=2?1.20:1);
    const ratio=boss || run.lesson ? null : gradeRatios(run);
    const factor=boss?1:ratio?ratio.hp[grade]:gradeHp[g];
    // Version 10: the sealed formula gives the stage's regular and boss health; grade and effects multiply it.
    // Version 13: the stage boss has its own sealed health; a regular's base health is capped at maxHits basic hits of the
    // gear the pack is built on now (the level-free hero, so ability points do not move the cap; plan-boss.md §5.3).
    const sized=stageBoss ? run.threat.stageBossHp
      : staged && !boss && isField(run) ? Math.min(run.threat.normalHp,run.threat.maxHits*run.heroBase.bladeCombat.attack)
      : hasUnits(run) ? (boss?run.threat["bossHp"+(bossIndex+1)]:run.threat.normalHp)
      : base*depth(run.tier)*(run.pressure?.hp ?? 1);
    // The first journey's boss carries its own fitted numbers, sealed at entry (docs/first-journey-craft/plan.md §6.2).
    const fitted=boss ? run.journeyBoss : undefined;
    const maxHp=fitted ? fitted.hp : run.lesson ? 30 : Math.max(1,Math.round(sized*factor*fx(run,"vitality")*
      (g?fx(run,"elite"):1)*(boss?fx(run,"champion"):1)));
    const strikePower = run.version >= 3 ? 0.88 : 1;
    const earlyStrikeScale=1+(boss ? .10 : 1.5)*earlyDamageWeight(run);
    // OB1-B §8.2: the stage 1 third boss's own multiplier (revision 4 on, its sealed set) scales its basic hit and, through it, its skill.
    const attack=fitted ? fitted.attack : run.lesson ? journey.lessonStats(run.lesson).taken : hasThreat(run) ? (boss?run.threat.boss:run.threat.normal)*(ratio?ratio.attack[grade]:1+g*.08)*fx(run,"might")*(bossIndex===2?run.threat.finalBossHit ?? 1:1)*(stageBoss?run.threat.stageBossHit:1)*(staged&&!boss&&isField(run)?run.threat.fieldHit ?? 1:1)
      : strikePower*(boss?2.45:1.15)*depth(run.tier)*(1+g*.08)*(run.pressure?.attack ?? 1)*fx(run,"might")*earlyStrikeScale;
    return {id,kind,grade,level:run.tier,element:kind==="moth"?"바람":"땅",name:boss&&!stageBoss?bosses[bossIndex][1]:def.name,
      hp:maxHp,maxHp,attack,front:false,readyAt:run.elapsed+entryDelay.base+Math.floor(roll(3)*entryDelay.spread),
      // Version 10 (R4): a sealed share of regulars opens with the skill; the rest keep the kind's order.
      nextAttack:null,lastAttackAt:null,attacks:0,skill:def.skill,
      skillIn:hasUnits(run)&&!boss&&roll(17)<(run.threat?.open ?? 0) ? Math.min(def.first+1,2) : def.first+1,
      wounds:0,ruptured:false,firstHit:true,usedAffixSkill:false};
  }
  function fill(run) {
    const threshold=(run.bossWins+1)*20;
    if (run.kills===threshold && !run.enemies.length) {
      run.enemies.push(monster(run,0,run.bossWins));
      return;
    }
    // Gaps left in the pack fill in bursts as the road opens.
    const fixed = hasFixedFormation(run);
    if (run.enemies.length > (fixed ? 0 : 2)) return;
    const next=run.kills+run.enemies.length+1;
    const size=run.bankPoints ? 1 : 2+Math.floor(randomAt(run.seed,next,5)*(packCap(run)-1));
    for (let id=next;id<=threshold && run.enemies.length<size;id++) {
      const enemy = monster(run,id);
      if (fixed) enemy.cell = order[run.enemies.length];
      run.enemies.push(enemy);
    }
  }
  const waveSize = (seed, start, limit, cap=8) => Math.min(limit-start+1,2+Math.floor(randomAt(seed,start,5)*(cap-1)));

  function legacyDistance(kills) {
    const segment = Math.floor((Math.max(1,kills)-1)/20);
    return segment*20+Math.min(4,Math.floor((kills-segment*20)/4))*5;
  }

  function postsFor(enemies) {
    const posts = Array(9).fill(null);
    for (const enemy of enemies) posts[enemy.cell] = enemy.id;
    return posts;
  }

  function holdFormation(run) {
    if (!run || hasFixedFormation(run)) return run;
    const enemies = run.enemies.map((enemy,index)=>({...enemy,cell:enemy.cell ?? order[index]}));
    const regulars = enemies.filter(enemy=>enemy.id<=60);
    let stops = regulars.length ? row(regulars.at(-1).cell)-row(regulars[0].cell) : 0;
    let first = run.kills+regulars.length+1;
    for (let segment=run.bossWins;segment<3;segment++) {
      const limit = (segment+1)*20;
      for (;first<=limit;) {
        const size = waveSize(run.seed,first,limit,packCap(run));
        stops += Math.ceil(size/3);
        first += size;
      }
      if (segment!==run.bossWins || enemies[0]?.grade!=="boss") stops++;
    }
    const anchor = legacyDistance(run.kills);
    const spacing = Math.min(2.5,(66-anchor)/Math.max(1,stops));
    return {...run,enemies,heldFormation:{anchor,spacing,posts:postsFor(enemies)}};
  }

  // Each seeded encounter has one station per occupied row, plus the sector's boss.
  function approach(run) {
    if (run.bankPoints) return {distance:run.firstJourney==="boss"?20:run.kills,spacing:1,row:0};
    const enemy = run.enemies[0];
    if (run.heldFormation) {
      const {anchor,spacing} = run.heldFormation, near = enemy ? row(enemy.cell) : 0;
      return {distance:anchor+near*spacing,spacing,row:near};
    }
    const regular = enemy && enemy.id <= 60;
    const segment = regular ? Math.floor((enemy.id-1)/20) : enemy ? enemy.id-61 : Math.max(0,run.bossWins-1);
    const limit = (segment+1)*20;
    const first = regular ? enemy.id-order.indexOf(enemy.cell) : limit+1;
    const near = regular ? row(enemy.cell) : 0;
    let rows = 0, before = 0;
    for (let start = segment*20+1; start <= limit;) {
      const size = waveSize(run.seed,start,limit,packCap(run)), count = Math.ceil(size/3);
      if (start < first) before += count;
      rows += count;
      start += size;
    }
    const spacing = 20/(rows+1);
    return {distance:segment*20+(before+near)*spacing, spacing, row:near};
  }
  function attackInterval(run,e) {
    const boss=e.grade==="boss";
    if (boss && run.journeyBoss) return run.journeyBoss.interval;
    const interval=Math.round(enemyBeat(run)*(boss?4200:6400)*fx(run,"fury"));
    const repeatScale=boss ? 1 : 1+1.4*earlyDamageWeight(run);
    return Math.round(interval*repeatScale);
  }
  // Same generator and recurring threat as combat; no separate reward stat table.
  // HT1 D4: bigger strikes do not move the gold table. Threat maps price the v8 attack.
  function goldAttack(run,e) {
    if(!hasThreat(run)) return e.attack;
    const boss=e.grade==="boss", g=grades.indexOf(e.grade);
    return enemyBeat(run)*(boss?2.45:1.15)*depth(run.tier)*(1+g*.08)*(run.pressure?.attack ?? 1)*fx(run,"might")*
      (1+(boss ? .10 : 1.5)*earlyDamageWeight(run));
  }
  const goldProfile = (run,e) => ({id:e.id,grade:e.grade,maxHp:e.maxHp,attack:goldAttack(run,e),interval:attackInterval(run,e)});
  function rewardProfiles(origin) {
    const run=hasUnits(origin) ? {...origin,version:threatVersion} : origin, ratio=gradeRatios(origin);
    return Array.from({length:isField(origin)&&origin.version>=stageVersion?20:63},(_,i)=>{
      const e=i<60?monster(run,i+1):monster(run,0,i-60), profile=goldProfile(run,e);
      if (!ratio) return profile;
      // The gold ratio stands on the normal grade of the same stage, so a stronger grade is not paid for its health and attack
      // a second time. The elite effect on magic and above stays in the price.
      const plain=goldProfile(run,monster(run,i+1,-1,"normal"));
      return {...plain,grade:e.grade,pay:ratio.gold[e.grade]*(e.grade==="normal"?1:fx(run,"elite"))};
    });
  }
  // The v8 gold profiles of one stage per grade, for the reference gear's expected income (web/map-equations.js).
  function gradeProfiles(tier) {
    const run={version:earlyDamageVersion,tier,seed:0,elapsed:0,pressure:balance.mapPressure(tier)};
    return {run,regular:grades.slice(0,4).map(g=>goldProfile(run,monster(run,1,-1,g))),bosses:[0,1,2].map(i=>goldProfile(run,monster(run,0,i)))};
  }
  function goldReferenceProfiles() {
    // Preserve the existing gold unit when new maps change their actual threat.
    const run={version:fixedFormationVersion,tier:1,seed:0,elapsed:0,pressure:balance.mapPressure(1)};
    return {regular:grades.slice(0,4).map(g=>goldProfile(run,monster(run,1,-1,g))),
      bosses:[0,1,2].map(i=>goldProfile(run,monster(run,0,i)))};
  }
  // At 5G and 10 XP per kill, keep idle income under stage 1. Only the
  // approach stretches: the three practice kills and attack clocks stay intact.
  const idleEncounterMs=2600;
  function advanceFront(run, previousDistance) {
    if (run.lesson) {
      const e=run.enemies[0];
      e.front=true;
      e.cell=order[0];
      const {hit,beat}=journey.lessonStats(run.lesson);
      const practicing=run.practice && run.kills<3;
      const wait=!practicing && journey.craft.cards.includes(run.lesson)
        ? Math.max(500,idleEncounterMs-Math.ceil(e.hp/hit)*beat) : 500;
      e.readyAt=run.elapsed+(run.journeyBoss?0:wait);
      e.nextAttack=e.readyAt+(run.journeyBoss?.interval ?? 500);
      run.nextPlayerAt=e.readyAt+beat;
      return;
    }
    if (run.bankPoints) {
      const e=run.enemies[0];
      e.front=true;
      e.readyAt=Math.max(e.readyAt,run.elapsed+idleEncounterMs);
      e.nextAttack=firstAttackAt(run,e);
      return;
    }
    if (hasFixedFormation(run)) {
      if (run.enemies[0].grade === "boss") run.enemies[0].cell = order[0];
      const held = run.heldFormation;
      if (held && !held.posts.includes(run.enemies[0].id)) {
        run.heldFormation = {...held,anchor:previousDistance+held.spacing,posts:postsFor(run.enemies)};
      }
      const moving = previousDistance !== undefined && approach(run).distance > previousDistance;
      if (moving) run.nextPlayerAt = Math.max(run.nextPlayerAt,run.elapsed+approachMs);
      const nearest = nearestRow(run);
      for (const e of run.enemies.filter(e=>row(e.cell)===nearest).slice(0,2)) {
        if (e.front) continue;
        e.front = true;
        e.readyAt = Math.max(e.readyAt,run.elapsed+(moving ? approachMs : 180));
        e.nextAttack = firstAttackAt(run,e);
      }
      return;
    }
    if(run.version>=2){
      arrange(run);
      for(const e of run.enemies.slice(2)) if(e.front){e.front=false;e.nextAttack=null;}
    }
    for (const e of run.enemies.slice(0,2)) if (!e.front && (run.version===1 || row(e.cell)===0)) {
      e.front=true;
      e.readyAt=Math.max(e.readyAt,run.elapsed+180);
      e.nextAttack=firstAttackAt(run,e);
    }
  }
  // HT1 D8: regular monsters wind up longer, so a fast kill is a hit not taken.
  // Version 10: a regular's first wind-up is the sealed time, spread over the same ±20% draw.
  // The first journey's boss swings its sealed interval after it steps in, then every interval (plan §6.2).
  const firstAttackAt = (run,e) => {
    if (run.openingRevision === 1) return e.readyAt + openingLeadMs;
    if (e.grade==="boss" && run.journeyBoss) return e.readyAt + run.journeyBoss.interval;
    const windup = 1850 + randomAt(run.seed,e.id,9) * 950;
    const duration = hasUnits(run) && e.grade!=="boss" ? run.threat.windupMs * windup / 2325 :
      enemyBeat(run) * (hasThreat(run) && e.grade!=="boss" ? run.threat.windup : 1) * windup;
    return e.readyAt + Math.round(duration * fx(run,"ambush"));
  };
  const currentVersion = 4;
  // options.rally: OB1-B §7.2, the stage 1 third boss alone (version 11, revision 4 on). Kills and boss wins start at 0.
  // options.bossSet: OB1-B v3.4 §8.2, "first" or "rally" (a rally map is always "rally"); the admission decides it.
  function create(tier,whole,seed,id,version=currentVersion,levelStart,options) {
    const {lifeParts,...snapshot}=whole ?? {};
    if (!int(version,1,lastVersion)||!validTier(tier)||!int(seed,0,uintMax)||!id||typeof id!=="string"||!obj(snapshot?.bladeCombat)||
        !int(snapshot.hp,1)||!int(snapshot.intervalMs,100)) throw TypeError("Invalid map input");
    const leveled=version>=levelVersion;
    if (leveled && (!heroLevel.validParts(lifeParts) || !validStart(levelStart,version))) throw TypeError("Invalid map level input");
    const revision=version>=unitVersion ? revisionFor(version) : undefined;
    const staged=version>=stageVersion, stage=options?.stage;
    if (staged ? !["field","boss"].includes(stage) || !stageRevision(revision) || options.rally!==undefined ||
        (options.firstJourney===undefined ? options.bossSet!==undefined : options.firstJourney!==stage || options.first!==undefined ||
          (options.bossSet!==undefined && (options.bossSet!=="rally" || stage!=="boss"))) ||
        (options.first!==undefined && (options.first!==1 || stage!=="boss")) : stage!==undefined || options?.first!==undefined)
      throw TypeError("Invalid stage map input");
    // GD1 R2: a stage map (version 13, not the first journey's) seals the drop revision it entered with; no other map does.
    if (options?.drops!==undefined && (!staged || options.firstJourney!==undefined || !int(options.drops,1,drops.latest())))
      throw TypeError("Invalid drop revision input");
    const loadout = options?.loadoutSkill;
    if (loadout!==undefined && (!staged || options.firstJourney!==undefined || !combat.validLoadoutSkill(loadout)))
      throw TypeError("Invalid map loadout skill");
    const firstJourney=options?.firstJourney, journeyBoss=firstJourney==="boss";
    const rosterRevision = options?.rosterRevision;
    if (!validRoster(rosterRevision,tier,version,stage,firstJourney)) throw TypeError("Invalid stage roster revision");
    // A first-journey boss map needs its fitted numbers (fitJourneyBoss); no other map takes them.
    if (journeyBoss !== validJourneyBoss(options?.journeyBoss)) throw TypeError("Invalid first journey boss input");
    const rally=options?.rally===1, bossSet=rally || journeyBoss ? "rally" : options?.bossSet;
    if (firstJourney!==undefined && (!["field","boss"].includes(firstJourney) || rally || tier!==1 ||
        (version!==pointsVersion && !staged))) throw TypeError("Invalid first journey map input");
    if (options?.rally!==undefined && (!rally || !leveled || tier!==1 || revision<rallyRevision)) throw TypeError("Invalid rally map input");
    if (bossSet!==undefined && (!bossSets.includes(bossSet) || (rally && options.bossSet!==undefined && options.bossSet!=="rally") ||
        !leveled || tier!==1 || revision<rallyRevision || (bossSet==="grad" && (revision<gradRevision || rally || firstJourney!==undefined)))) throw TypeError("Invalid boss set input");
    const bound=version>=unitVersion ? unitHero(snapshot,revision) : JSON.parse(JSON.stringify(snapshot));
    const start=leveled ? {level:levelStart.level,xp:levelStart.xp,counts:{...levelStart.counts}} : null;
    const hero=leveled ? heroLevel.applyMap(bound,lifeParts,start.level,start.counts,unitsOf(revision)) : bound;
    const maxHp=frailHp(tier,hero.hp);
    const run={version,...(version>=2?{defeatedIds:[]}:{}),id,tier,seed,rng:seed,hero,hp:maxHp,maxHp,phase:"combat",elapsed:0,kills:0,bossWins:0,
      nextPlayerAt:Math.round(hero.intervalMs/2),lastAttackAt:null,lastMove:null,momentum:1,counter:false,fortified:false,
      skillReady:{heavyStrike:0,counter:0},enemies:[],loot:[],supplies:0,chests:0,event:null,lastHit:null,hits:[]};
    if (version >= 4) run.pressure = balance.mapPressure(tier);
    if (version >= discoveryVersion) run.findChoices = {food:null,chest:null};
    if (version >= threatVersion) {
      run.threat = threatAt(tier,version,revision,bossSet);
      if (revision!==undefined) run.balance = revision;
      if (bossSet!==undefined) run.bossSet = bossSet;
      // A version 13 pack has no flask (the hold stands in for it); the boss map starts with the usual one.
      run.potion = {charges:staged && stage==="field" ? 0 : threatRules.start,gauge:0,readyAt:0,half:[]};
      run.heals = [];
    }
    if (version >= unitVersion) Object.assign(run,{healCarry:0,counterCharges:0});
    if (leveled) Object.assign(run,{heroBase:bound,lifeParts:{...lifeParts},levelStart:start,picks:[]});
    if (version >= pointsVersion) run.levelAck = start.level;
    if (firstJourney) run.firstJourney=firstJourney;
    if (firstJourney && options.bankPoints) run.bankPoints=1;
    if (options?.practice) run.practice=1;
    if (options?.lesson!==undefined) {
      if (!firstJourney || version!==pointsVersion || !["bare","sword","armor",...journey.craft.cards].includes(options.lesson) ||
          (journeyBoss && options.lesson!=="armor")) throw TypeError("Invalid journey lesson");
      run.lesson=options.lesson;
      run.potion.charges=0;
    }
    if (journeyBoss) run.journeyBoss={...options.journeyBoss};
    if (staged) { run.stage=stage; if (options.first===1) run.first=1; }
    // Each new early field pack seals its opener so a save resumes with the same timing.
    if (quickOpening && hasQuickOpening(run)) run.openingRevision = 1;
    if (loadout) {
      run.loadoutSkill = {...loadout};
      run.loadoutSkillState = {energy:combat.loadoutTiming.capacity, readyAt:0, at:0};
    }
    // Before the first enemy is made: every roll of this map, its grades included, reads the sealed revision.
    if (options?.drops!==undefined) run.drops=options.drops;
    if (rosterRevision!==undefined) run.rosterRevision=rosterRevision;
    if (rally || journeyBoss || (staged && stage==="boss")) {
      // The full map's third boss itself (id 63): its gold share, its gear roll and its numbers match the full map.
      if (rally) run.rally=1;
      run.enemies.push(monster(run,0,2));
      advanceFront(run);
      return run;
    }
    fill(run);advanceFront(run);
    return run;
  }
  const frailHp = (tier,hp) => Math.max(1,Math.round(hp*(count(tier)>=4?.94:1)));
  // The sealed numbers of the first journey's boss: health, basic hit, skill power, basic-hit interval (ms), and whether the
  // hero it met carried the first-ember line (crafted 1) or not (0).
  const validJourneyBoss = jb => obj(jb) && Object.keys(jb).length===5 && int(jb.hp,1) && Number.isFinite(jb.attack) && jb.attack>0 &&
    Number.isFinite(jb.skill) && jb.skill>0 && int(jb.interval,1,60000) && [0,1].includes(jb.crafted);
  // docs/first-journey-craft/plan.md §6.2: the first journey's boss fitted to the hero who presses the button.
  //   health   HP_B = round((T0 − lead) · dps0), dps0 the expected damage per second of the hero without the first-ember line
  //   basic    A_B  = strikeFor(σ·H): after mitigation exactly the share σ of the hero's maximum health H
  //   skill    P_S  = strikeFor(κS·σ·H) / A_B, so the announced skill takes κS times the basic hit after mitigation
  //   interval round(3696 · φ) ms (3696 = 0.88 × 4200, the stage boss's beat)
  // bare: mapSnapshot of the save without the first-ember line. level: {level, counts}. crafted: whether the hero it met
  // carried the line. fit: FirstJourney.bossFit. Level and points move H and dps0 together, so they do not move the outcome;
  // the line does. Every number here comes from the hero without the line (docs/first-craft-cards/plan.md §5.1): a card that
  // raised H, R or D must not raise the boss's blow with it, or the guard card would cancel itself.
  function fitJourneyBoss(bare,level,version,fit,crafted) {
    const revision=revisionFor(version), u=unitsOf(revision);
    const {lifeParts,...snap}=bare;
    const plain=heroLevel.applyMap(unitHero(snap,revision),lifeParts,level.level,level.counts,u), H=frailHp(1,plain.hp), interval=plain.intervalMs;
    const dps0=balanceOf().dps(bare.bladeCombat,plain.bladeCombat.attack,u,interval);
    const lead=(entryDelay.base+entryDelay.spread/2+interval/2)/1000;
    const st=plain.bladeCombat, R=st.armorRating||0, D=st.defense||0, c=u.rating;
    const attack=strikeFor(fit.sigma*H,R,D,c);
    return {hp:Math.max(1,Math.round((fit.t0-lead)*dps0)),attack,skill:strikeFor(fit.skill*fit.sigma*H,R,D,c)/attack,
      interval:Math.round(enemyBeat({version})*4200*fit.phi),crafted:crafted?1:0};
  }
  // A map's entry level. Version 11: no pending picks (admission refuses them), so every level so far has its pick.
  // Version 12 (LP1): points may be left; they are picksAt(level) − Σcounts, never stored apart.
  const validStart = (l,version) => obj(l) && Object.keys(l).length===3 && int(l.level,1,1e6) && int(l.xp,0) && l.xp<heroLevel.need(l.level) &&
    heroLevel.validCounts(l.counts) && (version>=pointsVersion ? heroLevel.sum(l.counts)<=heroLevel.picksAt(l.level) :
      heroLevel.sum(l.counts)===heroLevel.picksAt(l.level));
  // The hero's level now: entry level plus what the kills so far paid. ups: the picks this map has earned.
  // pending: the points left. stop: the picks the current stop asks for (version 11: every pending pick; version 12:
  // the levels gained above run.levelAck).
  function levelOf(run) {
    if (!run || run.version<levelVersion) return null;
    // Version 13: a pack pays the sealed e(t) a kill; the boss map pays the sealed first-win share once, on the win.
    // A first-journey map keeps the lesson's own experience (the version 12 sum) on either version.
    const paid=run.version>=stageVersion && !run.firstJourney ? (isField(run) ? fieldXp(run) : run.first===1 && run.bossWins ? run.threat.bossXp : 0) :
      heroLevel.runXp(run.tier,run.kills,run.bossWins);
    const start=run.levelStart, now=heroLevel.advance(start.level,start.xp,paid);
    const ups=heroLevel.picksAt(now.level)-heroLevel.picksAt(start.level), counts={...start.counts};
    for (const pick of run.picks) counts[pick]++;
    if (run.version<pointsVersion) return {level:now.level,xp:now.xp,ups,pending:ups-run.picks.length,stop:ups-run.picks.length,counts};
    const pending=heroLevel.picksAt(now.level)-heroLevel.sum(start.counts)-run.picks.length;
    return {level:now.level,xp:now.xp,ups,pending,stop:Math.max(0,heroLevel.picksAt(now.level)-heroLevel.picksAt(run.levelAck)),counts};
  }
  // Rebuild the hero from the sealed level-free hero. A larger maximum fills the new room at once (D6), except a
  // version 12 point spent by the player (spend): it raises the maximum only, and a full bar stays full (LP1 §5.1).
  function applyLevel(run,spend=false) {
    const lv=levelOf(run), before=run.maxHp, full=run.hp===before;
    run.hero=heroLevel.applyMap(run.heroBase,run.lifeParts,lv.level,lv.counts,unitsOf(run.balance));
    run.maxHp=frailHp(run.tier,run.hero.hp);
    run.hp=spend && run.version>=pointsVersion ? (full ? run.maxHp : Math.min(run.hp,run.maxHp)) :
      Math.min(run.maxHp,run.hp+Math.max(0,run.maxHp-before));
    return lv;
  }
  function rearmFirstField(run, snapshot) {
    if (run?.firstJourney !== "field" || run.version>=stageVersion) return;
    const {lifeParts,...whole}=snapshot;
    run.heroBase=unitHero(whole,run.balance);
    run.lifeParts=lifeParts;
    applyLevel(run,true);
  }
  // BC1 §5.3 (map version 13): a pack in progress takes the gear as it is now. Whatever changed it (a swap, an enhancement, a
  // refinement that keeps the id), the level-free hero is built again; the health keeps its share of the new maximum (never
  // below 1) and every living enemy takes the health its kind has under the new hero (the kill-time cap moves with the
  // weapon), keeping its share too.
  // GT1 §4.2 (BG2·BG3·BG5, user 2026-12-17 "보스전떄도 성장 등 능력치 변화 가능하도록"): the stage boss fight takes it too. Only
  // the hero is built again; the boss holds its own sealed health and blow (monster() reads nothing of the hero for it), and
  // the flask, the clock and the dice value are left as they are. The first journey's boss still keeps the hero it met (BG6).
  // A boss fight that is over is not built again (a fallen hero must stay at 0); the pack's own condition is as BC1 left it.
  // BC1 §7: would the front enemy's announced skill land × 1.5 as the map stands now? The same condition the fight applies.
  const surge = run => { const e=run?.enemies?.find(unit=>unit.front) ?? run?.enemies?.[0]; return !!e && combat.amplifies(e.skill,{hp:run.hp,maxHp:run.maxHp,lastMove:run.lastMove}); };
  function rearmField(run, snapshot) {
    const stageBoss=!!run && isStageBoss(run) && !run.firstJourney;
    if (!run || run.version<stageVersion || !(isField(run) || (stageBoss && run.phase==="combat"))) return false;
    const {lifeParts,...whole}=snapshot, base=unitHero(whole,run.balance);
    if (JSON.stringify(base)===JSON.stringify(run.heroBase) && JSON.stringify(lifeParts)===JSON.stringify(run.lifeParts)) return false;
    const max=run.maxHp, hp=run.hp;
    run.heroBase=base;
    run.lifeParts={...lifeParts};
    applyLevel(run,true);
    run.hp=Math.max(1,Math.min(run.maxHp,Math.round(hp*run.maxHp/max)));
    if (stageBoss) return true;
    for (const e of run.enemies) {
      const top=monster(run,e.id,-1,e.grade).maxHp;
      if (top===e.maxHp) continue;
      e.hp=Math.max(1,Math.min(top,Math.round(e.hp*top/e.maxHp)));
      e.maxHp=top;
    }
    return true;
  }
  function rng(run) {
    run.rng=(Math.imul(1664525,run.rng)+1013904223)>>>0;
    return run.rng/4294967296;
  }
  function loadoutSkillStatus(run, at=run?.elapsed) {
    if (!run?.loadoutSkill) return null;
    const {energy, readyAt, at:previous} = run.loadoutSkillState, st = run.hero.bladeCombat;
    const pace = st.units.time, timing = combat.loadoutTiming;
    return {...run.loadoutSkill,
      energy:Math.min(timing.capacity, energy + Math.max(0, at - previous) / pace * timing.recoveryPerSecond / 1000),
      cost:timing.cost * (st.hitScale ?? 1), remainingMs:Math.ceil(Math.max(0, readyAt - at) / pace)};
  }

  function castLoadoutSkill(run, target, shape) {
    const current = loadoutSkillStatus(run);
    if (!current || current.remainingMs || current.energy < current.cost) return null;
    const eligible = current.id === "sweep" ? shape.targets.length >= 2 : target.hp <= target.maxHp * 0.3;
    if (!eligible) return null;
    run.loadoutSkillState = {energy:current.energy - current.cost, at:run.elapsed,
      readyAt:run.elapsed + Math.round(combat.loadoutTiming.cooldown * run.hero.bladeCombat.units.time)};
    return run.loadoutSkill;
  }
  function battle(run,e) {
    const def=trail.enemy(1,e.kind);
    return {rank:run.tier,territoryRank:1,enemyKind:e.kind,enemyHp:e.hp,enemyMax:e.maxHp,enemyAttack:e.attack,
      enemySkillState:{key:e.skill,cooldown:e.skillIn-1,interval:def.interval,
        // Version 11 on a revision sized after mitigation (v5 §5.7.1): the boss skill takes the sealed bossSkill too.
        // The first journey's boss: its sealed power alone (plan §6.2 P_S).
        power:e.grade==="boss"&&run.journeyBoss ? run.journeyBoss.skill*fx(run,"ritual") : (hasThreat(run)&&e.grade!=="boss"?1+(def.power-1)*run.threat.skill:
          run.version>=levelVersion&&Number.isFinite(run.threat?.bossSkill)?1+(def.power-1)*run.threat.bossSkill:def.power)*fx(run,"ritual")*
          // OB1-B v3.4 §8.2: k_S scales the announced skill of the stage 1 third boss (id 63) alone, never its basic hit.
          (e.grade==="boss"&&e.id===63&&hasThreat(run)?run.threat.finalBossSkill ?? 1:1)*
          // BC1 §5.4: the stage boss's hit multiplier is the basic hit's alone (the skill is a power over the attack, so it is
          // taken back out here); the announced skill has its own multiplier.
          (e.grade==="boss"&&run.version>=stageVersion&&isStageBoss(run)&&!run.firstJourney?run.threat.stageBossSkill/run.threat.stageBossHit:1)},
      enemyInterval:attackInterval(run,e),interval:run.hero.intervalMs,lowHpIntervalMs:run.hero.lowHpIntervalMs,
      bladeCombat:run.hero.bladeCombat,fieldKit:run.hero.fieldKit,
      ...(hasUnits(run)?{healCarry:run.healCarry,counterCharges:run.counterCharges}:{}),
      hp:run.hp,maxHp:run.maxHp,skillReady:run.skillReady,momentum:run.momentum,counter:run.counter,fortified:run.fortified,
      lastMove:run.lastMove,lastAttackAt:run.lastAttackAt,firstHit:e.firstHit,wounds:e.wounds,ruptured:e.ruptured,usedAffixSkill:e.usedAffixSkill};
  }
  // The first journey's boss: its plain basic hit and its announced skill's ordinary landing on the hero of this run, before
  // rounding (docs/first-craft-cards/plan.md §9.1), through the fight's own input (battle) and calculation (normalHit).
  function journeyBossBlows(run) {
    const e=run.enemies.find(unit=>unit.grade==="boss");
    if(!e||!run.journeyBoss) return null;
    const h=battle(run,e);
    return {normal:combat.normalHit(h),skill:combat.normalHit(h,e.skill,h.enemySkillState.power)};
  }
  const mend = run => fx(run,"wither");
  // One charge restores a share of maximum HP at once; the cooldown is the only time cost.
  function drink(run,kind) {
    const p=run.potion;
    if(!p || p.charges<1 || run.elapsed<p.readyAt || run.hp<=0 || run.hp>=run.maxHp) return false;
    const amount=Math.min(run.maxHp-run.hp,Math.round(run.threat.heal*run.maxHp*mend(run)));
    run.hp+=amount;
    run.potion={...p,charges:p.charges-1,readyAt:run.elapsed+run.threat.cooldown};
    run.heals.push({at:run.elapsed,kind,amount});
    return true;
  }
  function addCharge(run) {
    if(run.potion.charges<run.threat.cap) run.potion={...run.potion,charges:run.potion.charges+1};
  }
  function heal(origin) {
    if(!hasThreat(origin) || !["combat","event","level"].includes(origin.phase)) return origin;
    const run=copy(origin);
    return drink(run,"potion") ? run : origin;
  }
  // The first encounters are deterministic. Use the same map clock, hit records,
  // kill settlement, level accounting and save checks as regular combat.
  function lessonStrike(run,e,player) {
    const {hit,beat}=journey.lessonStats(run.lesson);
    if (!player) return {
      patch:{hp:run.hp-e.attack,enemyAt:run.elapsed+(run.journeyBoss?.interval ?? 60000),enemySkillState:{cooldown:0}},
      event:{move:"attack",taken:e.attack,rolled:e.attack,critical:false,check:{outcome:"hit"}}
    };
    const damage=Math.min(hit,e.hp), defeated=damage===e.hp;
    return {
      patch:{hp:!run.journeyBoss && defeated ? run.maxHp : run.hp,enemyHp:e.hp-damage,
        playerAt:run.elapsed+beat,lastAttackAt:run.elapsed,lastMove:"strike",firstHit:false},
      event:{move:"strike",damage,rolled:hit,critical:false,defeated,check:{outcome:"hit"}}
    };
  }
  function strike(run,e,player,testAttackReduced) {
    let h=battle(run,e);
    const r=()=>rng(run);
    const shape=player && run.version>=2 ? formation(run) : null;
    const loadout = player && run.loadoutSkill ? castLoadoutSkill(run,e,shape) : null;
    if(shape){
      if(shape.targetId!==e.id && !loadout && !combat.nextSkill(h,run.elapsed)){
        e=run.enemies.find(unit=>unit.id===shape.targetId);
        h=battle(run,e);
        h.mapBasicOnly=true;
      }
      // Version 10 seals the dagger's single-target multiplier with the balance revision (PB1 R3).
      const area=weaponArea(run.hero.kind);
      h.mapWeaponArea=hasUnits(run)&&run.hero.kind==="dagger"&&run.threat?.daggerSingle ? {...area,singlePercent:run.threat.daggerSingle} : area;
      // Version 10: the wither effect scales the own heals inside the fight, where the fraction carries to the next
      // hit. Taking a rounded-up share afterwards erased every one-point heal of the new units (PB1, found in gate A).
    }
    if (loadout) h.mapLoadoutSkill = loadout;
    // Version 10: the wither effect scales every heal inside the fight (own heals carry the fraction, a guard heal
    // rounds on its expected value). Taking a rounded-up share afterwards erased the one-point heals of the new units.
    if(hasUnits(run)) h.mapMend=fx(run,"wither");
    if (player && testAttackReduced) h.testAttackReduced = true;
    const {patch,event,secondaryDamage}=run.lesson?lessonStrike(run,e,player):
      player?combat.playerAttack(h,run.elapsed,r,combat.defaults):combat.enemyAttack(h,run.elapsed,r);
    for (const key of ["skillReady","momentum","counter","fortified","lastMove","lastAttackAt",...(hasUnits(run)?["healCarry","counterCharges"]:[])]) if(key in patch) run[key]=patch[key];
    run.hp=Math.max(0,Math.min(run.maxHp,patch.hp-(!has(run,"wither")?0:hasUnits(run)?0:Math.ceil((event.healed||0)*.18))));
    const hit={at:run.elapsed,side:player?"player":"enemy",enemyId:e.id,damage:player?event.damage:event.taken,
      critical:event.critical,skill:event.move,enemyName:e.name,defeated:!!event.defeated,result:event.check.outcome,
      ...(loadout?{skillId:loadout.id,skillRank:loadout.rank,skillDamage:event.skillDamage}:{}),
      ...(hasUnits(run)?{rolled:event.rolled}:{}),
      // BC1 §7 (map version 13): a landed skill that came × 1.5 by its kind's condition says so (`맹공`).
      ...(run.version>=stageVersion&&!player&&event.amplified&&event.taken>0?{surge:true}:{}),
      ...(run.version>=2||hasFixedFormation(run)?{cell:e.cell,centerCell:shape && (event.move==="strike"||event.move==="sweep")?shape.centerCell:e.cell,secondary:false}:{})};
    run.hits.push(hit);run.lastHit=hit;
    if (!player) {
      e.lastAttackAt=run.elapsed;e.nextAttack=patch.enemyAt;e.skillIn=patch.enemySkillState.cooldown+1;e.attacks++;
      // BC1 hold (plan-boss.md §4.1, the fork of revision key field.hold): in a version 13 pack the blow that would end the
      // fight leaves 1 health and the fight goes on. This branch and that key are the whole of the fork.
      if (!run.hp && run.version>=stageVersion && isField(run) && run.threat.hold===1) { run.hp=1; hit.held=true; }
      else if (!run.hp) run.phase="lost";
      // A blow that leaves the hero standing at or under the mark spends a charge by itself.
      else if (hasThreat(run) && run.hp<=run.threat.auto*run.maxHp) drink(run,"auto");
      return;
    }
    run.nextPlayerAt=run.elapsed+Math.round((patch.playerAt-run.elapsed)*fx(run,"fatigue"));
    for(const key of ["wounds","ruptured","firstHit","usedAffixSkill"]) if(key in patch) e[key]=patch[key];
    e.hp=patch.enemyHp;
    if(!run.lesson && hasThreat(run) && e.grade==="boss" && e.hp>0 && e.hp*2<e.maxHp && !run.potion.half.includes(e.id)){
      run.potion={...run.potion,half:[...run.potion.half,e.id]};
      addCharge(run);
    }
    const dead=e.hp?[]:[e];
    if(shape && secondaryDamage!==undefined){
      for(const id of shape.targets.slice(1)){
        const enemy=run.enemies.find(unit=>unit.id===id);
        const damage=Math.min(enemy.hp,secondaryDamage);
        enemy.hp-=damage;
        // Version 10 records each target's own rolled damage (the shared swing without the primary's bleeding).
        const secondary={...hit,enemyId:id,enemyName:enemy.name,cell:enemy.cell,secondary:true,damage,defeated:!enemy.hp,
          ...(loadout?{skillDamage:damage}:{}),
          ...(hasUnits(run)?{rolled:secondaryDamage}:{})};
        run.hits.push(secondary);run.lastHit=secondary;
        if(!enemy.hp) dead.push(enemy);
      }
    }
    if(!dead.length) return;
    // HL2: the level before this kill pays, so a level-up from it can fill the health (below).
    const levelBefore=run.version>=levelVersion ? levelOf(run).level : 0;
    // Settle the entire captured formation before advancing or spawning replacements.
    for(const unit of dead) {
      const gear=killGear(run,unit.id,unit.grade);
      const death=run.hits.findLast(h=>h.side==='player' && h.enemyId===unit.id && h.defeated);
      if(death)Object.assign(death,{enemyKind:unit.kind,enemyGrade:unit.grade,
        lootIndex:gear.length?run.loot.length:null,...(gear.length>1?{lootCount:gear.length}:{})});
      if(gear.length) run.loot.push(...gear);
      if(run.version>=2) run.defeatedIds.push(unit.id);
      if(unit.grade==="boss") {
        run.bossWins++;
        // OB1-B §7.2 (PD R-a): a rally map holds the third boss alone and ends won on its first boss kill.
        if(run.bossWins===3 || run.rally===1 || run.firstJourney==="boss" || isStageBoss(run)) run.phase="won";
        else {
          run.phase="event";run.event=run.bossWins===1?"food":"chest";
          // The rule clock stops at a discovery, so a cooldown must not outlast the fight.
          if(hasThreat(run)) run.potion={...run.potion,readyAt:Math.min(run.potion.readyAt,run.elapsed)};
        }
      } else {
        run.kills++;
        if((run.firstJourney==="field" || isField(run)) && run.kills===20) run.phase="won";
        if(hasThreat(run) && !isField(run)){
          // Kills, not speed, refill the flask; a full flask holds the gauge at the brim.
          let {charges,gauge}=run.potion;
          gauge+=threatRules.points[grades.indexOf(unit.grade)];
          while(gauge>=run.threat.need && charges<run.threat.cap){gauge-=run.threat.need;charges++;}
          run.potion={...run.potion,charges,gauge:Math.min(gauge,run.threat.need)};
        }
      }
    }
    const previousDistance = hasFixedFormation(run) ? approach(run).distance : undefined;
    run.enemies=run.enemies.filter(unit=>unit.hp>0);
    if(hasThreat(run) && !run.enemies.length && run.phase!=="won"){
      // HT1 D3: clearing an encounter returns part of what it cost.
      const lost=run.maxHp-run.hp, amount=Math.min(lost,Math.round(run.threat.rally*lost*mend(run)));
      if(amount>0){run.hp+=amount;run.heals.push({at:run.elapsed,kind:"rally",amount});}
    }
    if(run.phase==="combat"){fill(run);advanceFront(run,previousDistance);}
    if(run.version>=levelVersion){
      const lv=applyLevel(run);
      // HL2 (docs/level-up-fanfare-design.md): a level-up fills the health to the (frail) maximum at the kill,
      // once per kill however many levels it pays. The wither effect does not shrink it; the flask is untouched.
      // Kept apart from run.heals (the flask's record): v3.20 reads an unknown heal kind as corrupt, an unknown field it
      // skips, so the save format alone tells it the save is newer. Cleared by the next command, like hits and heals.
      if(lv.level>levelBefore && run.hp<run.maxHp){
        run.levelFill={at:run.elapsed,amount:run.maxHp-run.hp};
        run.hp=run.maxHp;
      }
      // The clock stops on the kill; a discovery from the same kill waits behind the pick (run.event stays).
      // Version 12 (LP1): only levels gained above the last answered stop stop the clock, never points left from before.
      // Version 13: a level-up never stops the clock (a pack left alone must go on killing); the points wait to be spent.
      if(run.version>=stageVersion || (run.firstJourney && run.bankPoints)) run.levelAck=lv.level;
      else if(lv.stop>0 && ["combat","event"].includes(run.phase)) run.phase="level";
    }
  }
  function copy(origin) {
    const {levelFill,...kept}=origin;
    return {...kept,...(origin.picks?{picks:[...origin.picks]}:{}),...(origin.version>=2?{defeatedIds:[...origin.defeatedIds]}:{}),
      skillReady:{...origin.skillReady},enemies:origin.enemies.map(e=>({...e})),loot:[...origin.loot],hits:[],
      ...(hasThreat(origin)?{potion:{...origin.potion,half:[...origin.potion.half]},heals:[]}:{})};
  }
  function step(origin,ms,testAttackReduced = false) {
    if (!int(ms,0,1000)) throw RangeError("Invalid map clock step");
    if (!["combat","event"].includes(origin.phase) || !ms) return origin;
    if (origin.version >= discoveryVersion && origin.phase === "event") return origin;
    const run=copy(origin), end=run.elapsed+ms;
    while(run.phase==="combat") {
      const front=run.enemies.filter(e=>e.front);
      const near = nearestRow(run);
      const firstReady=run.version===1 ? run.enemies[0].readyAt : Math.min(...run.enemies.filter(e=>row(e.cell)===near).map(e=>e.readyAt));
      const ownAt=Math.max(run.nextPlayerAt,firstReady);
      const target=run.version===1 ? run.enemies[0] : run.enemies.find(e=>row(e.cell)===near&&e.readyAt<=ownAt);
      const incoming=front.reduce((a,b)=>a.nextAttack<=b.nextAttack?a:b);
      const next=Math.min(ownAt,incoming.nextAttack);
      if(next>end) break;
      run.elapsed=next;
      strike(run,ownAt<=incoming.nextAttack?target:incoming,ownAt<=incoming.nextAttack,testAttackReduced);
    }
    if(run.phase==="combat"||(run.phase==="event" && run.version<discoveryVersion)) run.elapsed=end;
    return run;
  }
  function continueFromEvent(run) {
    const previousDistance = hasFixedFormation(run) ? approach(run).distance : undefined;
    run.phase="combat";run.event=null;
    run.nextPlayerAt=Math.max(run.elapsed+150,run.nextPlayerAt);
    fill(run);advanceFront(run,previousDistance);
    return run;
  }
  function chooseDiscovery(origin, choice, foodPaid) {
    const kind = origin.event, selected = origin.findChoices[kind];
    if ((choice === "pass" && !selected) || (choice === "continue" && selected)) return continueFromEvent(copy(origin));
    if (selected || !int(choice,0,2)) return origin;
    const run = copy(origin);
    const tier = discoveryTiers(run.seed,kind)[choice];
    const reward = discoveryPrize(run,kind,tier,run.hp,foodPaid);
    const receipt = {index:choice};
    if (kind==="food") {
      receipt.hpBefore=run.hp;
      run.hp+=reward.healed;
      if(hasThreat(run)) addCharge(run);
      run.foodPaid=foodPaid;
      run.supplyGold=reward.gold;
      run.supplies++;
    } else {
      run.chestGold=reward.gold;
      run.chests++;
    }
    run.findChoices={...run.findChoices,[kind]:receipt};
    return run;
  }
  // HL1: one pick at a level-up. The next swing on either side uses the rebuilt hero; no time passes.
  // LP1 (version 12): "bank" answers the stop without a pick (the rest stay points); a point is spent in the fight,
  // a discovery or a stop. A pick at a stop answers one of its levels (levelAck + 1).
  function pickLevel(origin,choice) {
    if (origin.version>=pointsVersion) return spendPoint(origin,choice);
    if (origin.phase!=="level" || !heroLevel.choices.includes(choice)) return origin;
    const lv=levelOf(origin);
    if (lv.pending<1 || lv.counts[choice]>=heroLevel.cap) return origin;
    const run=copy(origin);
    run.picks.push(choice);
    const now=applyLevel(run);
    run.phase=now.pending>0 ? "level" : run.event ? "event" : "combat";
    return run;
  }
  const foodHeld = run => run.event==="food" && !!run.findChoices?.food;
  function spendPoint(origin,choice) {
    const stopped=origin.phase==="level";
    if (choice==="bank") {
      if (!stopped) return origin;
      const run=copy(origin);
      run.levelAck=levelOf(run).level;
      run.phase=run.event ? "event" : "combat";
      return run;
    }
    if (!["combat","event","level"].includes(origin.phase) || !heroLevel.choices.includes(choice)) return origin;
    // A taken food stands checked against the maximum it healed (validDiscovery recomputes it) until the player goes on,
    // so a life point waits for "continue" there (LP1 §5.1, PD G1).
    if (choice==="life" && foodHeld(origin)) return origin;
    const lv=levelOf(origin);
    if (lv.pending<1 || lv.counts[choice]>=heroLevel.cap) return origin;
    const run=copy(origin);
    run.picks.push(choice);
    // A stop asks only while stop > 0, so levelAck < level and below Lv.76 here: each answered level is one pick.
    if (stopped) run.levelAck++;
    const now=applyLevel(run,true);
    if (stopped && !now.stop) run.phase=run.event ? "event" : "combat";
    return run;
  }
  function choose(origin,choice,foodPaid=false) {
    if (origin.phase!=="event") return origin;
    if (origin.version>=discoveryVersion) return chooseDiscovery(origin,choice,foodPaid);
    if (!["take","pass"].includes(choice)) return origin;
    const run=copy(origin);
    if(choice==="take" && run.event==="food"){
      run.supplies++;
      run.hp=Math.min(run.maxHp,run.hp+Math.round(run.maxHp*.18*fx(run,"wither")));
    }
    if(choice==="take" && run.event==="chest") run.chests++;
    return continueFromEvent(run);
  }
  function validDiscovery(run) {
    if (run.version<discoveryVersion) return run.findChoices===undefined && run.supplyGold===undefined;
    const choices = run.findChoices;
    // Version 13 has no discovery at all.
    if (run.version>=stageVersion) return obj(choices) && Object.keys(choices).length===2 && choices.food===null && choices.chest===null &&
      run.supplyGold===undefined && run.chestGold===undefined && run.foodPaid===undefined;
    // A rally ledger holds the third boss's share alone (OB1-B §7.2a), and a rally map has no discovery.
    if (run.rally===1 || run.firstJourney) return obj(choices) && Object.keys(choices).length===2 && choices.food===null && choices.chest===null &&
      int(run.delivery?.budget,1) && run.supplyGold===undefined && run.chestGold===undefined && run.foodPaid===undefined;
    if (!obj(choices) || Object.keys(choices).length!==2 || !int(run.delivery?.budget,63)) return false;
    for (const kind of ["food","chest"]) {
      const food = kind==="food", selected = choices[kind], claimed = food ? run.supplies : run.chests;
      const gold = food ? run.supplyGold : run.chestGold;
      if (selected===null) {
        if (claimed || gold!==undefined || (food && run.foodPaid!==undefined)) return false;
        continue;
      }
      if (!obj(selected) || Object.keys(selected).length!==(food ? 2 : 1) || !int(selected.index,0,2) ||
          !claimed || run.bossWins<(food ? 1 : 2) ||
          (food && (!int(selected.hpBefore,1,run.maxHp) || typeof run.foodPaid!=="boolean"))) return false;
      const tier = discoveryTiers(run.seed,kind)[selected.index];
      const reward = discoveryPrize(run,kind,tier,selected.hpBefore,run.foodPaid);
      if (gold!==reward.gold || (food && run.event==="food" && run.hp!==selected.hpBefore+reward.healed)) return false;
    }
    return true;
  }
  // HL1 §5.5 S3: the hero is exactly the sealed level-free hero with the level the kills paid and the picks made.
  function validLevel(r) {
    const keys=["heroBase","lifeParts","levelStart","picks"];
    if (r.version<levelVersion) return [...keys,"levelAck"].every(k=>r[k]===undefined);
    const points=r.version>=pointsVersion;
    if (!obj(r.heroBase)||!obj(r.heroBase.bladeCombat)||!heroLevel.validParts(r.lifeParts)||!validStart(r.levelStart,r.version)||
        !Array.isArray(r.picks)||!r.picks.every(p=>heroLevel.choices.includes(p))) return false;
    if (!points && r.levelAck!==undefined) return false;
    if (points && !int(r.levelAck,r.levelStart.level,1e6)) return false;
    const u=unitsOf(r.balance), lv=levelOf(r);
    if (balanceOf().revision(r.balance)?.params["armor.rule"]!==2) return false;
    if (r.heroBase.hp!==r.heroBase.bladeCombat.hp || r.heroBase.hp!==heroLevel.mapHp(r.lifeParts,1,0,u)) return false;
    if (heroLevel.choices.some(k=>lv.counts[k]>heroLevel.cap)) return false;
    // LP1 §5.1 invariants: levelAck ≤ level, points spent only from answered levels, a stop ⇔ an unanswered level.
    if (points ? r.levelAck>lv.level || lv.pending<0 ||
        heroLevel.sum(r.levelStart.counts)+r.picks.length>heroLevel.picksAt(r.levelAck) : r.picks.length>lv.ups) return false;
    if (["combat","event","level"].includes(r.phase) && (r.phase==="level")!==(lv.stop>0)) return false;
    // Version 13 answers every level as it comes: no stop is ever pending.
    if (r.version>=stageVersion && r.levelAck!==lv.level) return false;
    return JSON.stringify(r.hero)===JSON.stringify(heroLevel.applyMap(r.heroBase,r.lifeParts,lv.level,lv.counts,u));
  }
  function validRun(r) {
    if (!obj(r)||!int(r.version,1,lastVersion)||typeof r.id!=="string"||!r.id||r.id.length>200||!validTier(r.tier)||
        !int(r.seed,0,uintMax)||!int(r.rng,0,uintMax)||!int(r.elapsed,0,1e13)||
        !["combat","event","won","lost",...(r.version>=levelVersion?["level"]:[])].includes(r.phase)||!obj(r.hero?.bladeCombat)||!int(r.hero.intervalMs,100,60000)||
        !int(r.hero.hp,1)||(hasUnits(r)&&(!Number.isFinite(r.healCarry)||r.healCarry<0||r.healCarry>=1||!int(r.balance,1)||!balanceOf().revision(r.balance)||
          !int(r.counterCharges,0,unitsOf(r.balance).counterGain.cap)))||
        (!hasUnits(r)&&(r.healCarry!==undefined||r.counterCharges!==undefined||r.balance!==undefined))||!int(r.maxHp,1)||!int(r.hp,0,r.maxHp)||!int(r.kills,0,60)||!int(r.bossWins,0,3)||
        !int(r.nextPlayerAt,0)||!obj(r.skillReady)||!int(r.skillReady.heavyStrike,0)||!int(r.skillReady.counter,0)||
        !int(r.momentum,0,2)||typeof r.counter!=="boolean"||typeof r.fortified!=="boolean"||
        !int(r.supplies,0,1)||!int(r.chests,0,1)||!Array.isArray(r.loot)||r.loot.length>20*maxGearPerKill||
        !r.loot.every(l=>obj(l)&&types.includes(l.type)&&rarities.includes(l.rarity))||
        !Array.isArray(r.enemies)||r.enemies.length>8||!Array.isArray(r.hits)||r.hits.length>20) return false;
    if (r.openingRevision !== undefined && (r.openingRevision !== 1 || !hasQuickOpening(r))) return false;
    const st=r.hero.bladeCombat, kit=r.hero.fieldKit;
    if (r.loadoutSkill!==undefined) {
      const state=r.loadoutSkillState, timing=combat.loadoutTiming;
      if (r.version<stageVersion || r.firstJourney!==undefined || !combat.validLoadoutSkill(r.loadoutSkill) ||
          !obj(state) || Object.keys(state).length!==3 || !Number.isFinite(state.energy) ||
          state.energy<0 || state.energy>timing.capacity || !int(state.at,0,r.elapsed) ||
          (state.at===0 ? state.readyAt!==0 || state.energy!==timing.capacity :
            state.readyAt!==state.at+Math.round(timing.cooldown*st.units?.time))) return false;
    } else if (r.loadoutSkillState!==undefined) return false;
    // A version 10 hero carries exactly the rules' mark; older heroes carry none, so their combat stays unchanged.
    if (hasUnits(r) ? JSON.stringify(st.units)!==JSON.stringify(unitMark(r.hero.kind,unitsOf(r.balance))) || st.spread!==st.units.spread
        : st.units!==undefined || st.spread!==undefined) return false;
    if (r.hero.lowHpIntervalMs !== undefined && (!st.affix?.applied?.SN105 ||
        !int(r.hero.lowHpIntervalMs,hasUnits(r)?1:combat.minInterval,r.hero.intervalMs))) return false;
    if (!["sword","dagger","mace","axe"].includes(r.hero.kind) ||
        !["heavy","counter","wound"].includes(r.hero.skill) || r.hero.skill!==st.style ||
        !obj(st.mods) || !obj(kit) || !["conversion","exposure"].every(k=>obj(kit[k])&&
          ["fire","cold","lightning"].every(element=>Number.isFinite(kit[k][element]) && kit[k][element]>=0 && kit[k][element]<=100)) ||
        !["attack","strike","heavy","counter","rupture","hp","minDamage","maxDamage"].every(k=>hasUnits(r)&&k!=="hp" ? Number.isFinite(st[k])&&st[k]>0 : int(st[k],1)) ||
        !["opening","finish","guardBonus","defense","armorRating","critChance"].every(k=>Number.isFinite(st[k])&&st[k]>=0) ||
        st.hp!==r.hero.hp || r.maxHp!==Math.max(1,Math.round(r.hero.hp*(has(r,"frailty")?.94:1))) ||
        !(r.lastAttackAt===null||int(r.lastAttackAt,0,r.elapsed)) || !(r.lastMove===null||typeof r.lastMove==="string")) return false;
    const sharedResult=h=>["hit","critical"].includes(h.result) ||
      (weaponArea(r.hero.kind).limit>1 && (st.passesBlocks ?? st.blockedDamagePercent===40) && h.result==="blocked" && h.damage>0);
    const hitOK=h=>obj(h)&&int(h.at,0,r.elapsed)&&["player","enemy"].includes(h.side)&&int(h.enemyId,1,63)&&
      int(h.damage,0)&&typeof h.critical==="boolean"&&typeof h.skill==="string"&&typeof h.enemyName==="string"&&
      typeof h.defeated==="boolean"&&["hit","critical","blocked","miss"].includes(h.result) &&
      (h.skillId!==undefined || h.skillRank!==undefined || h.skillDamage!==undefined || Object.hasOwn(combat.loadoutSkills,h.skill) ?
        h.side==="player" && h.skillId===h.skill && h.skillId===r.loadoutSkill?.id && h.skillRank===r.loadoutSkill.rank &&
        int(h.skillDamage,0,h.damage) : true) &&
      (hasUnits(r) ? int(h.rolled,0) : h.rolled===undefined) &&
      (r.version===1 || (int(h.cell,0,8)&&int(h.centerCell,0,8)&&typeof h.secondary==="boolean"&&
        (!h.secondary || (h.side==="player"&&["strike","sweep"].includes(h.skill)&&sharedResult(h)))));
    if (!(r.lastHit===null||hitOK(r.lastHit)) || !r.hits.every(hitOK)) return false;
    // A level-up stop keeps the phase it interrupted: the fight (enemies stand) or a discovery (run.event).
    const fighting = r.phase==="level" ? r.event===null : ["combat","lost"].includes(r.phase);
    // OB1-B §7.2: a rally map is the stage 1 third boss alone on revision 4 or later, won on its one boss kill.
    // BC1: a version 13 map is a pack ("field") or the stage boss alone ("boss") on a revision that carries the stage keys.
    const staged = r.version>=stageVersion, pack = staged && r.stage==="field", stageBoss = staged && r.stage==="boss";
    if (staged ? !["field","boss"].includes(r.stage) || !stageRevision(r.balance) || r.rally!==undefined ||
        // The first-journey mark (plan §10 v3.5): the same kind as the map's; the rally set on its boss map and nowhere else.
        (r.firstJourney===undefined ? r.bossSet!==undefined : r.firstJourney!==r.stage || r.first!==undefined ||
          (r.stage==="boss" ? r.bossSet!=="rally" : r.bossSet!==undefined)) || ["level","event"].includes(r.phase) || r.supplies!==0 || r.chests!==0 || r.event!==null ||
        (r.first!==undefined && (r.first!==1 || !stageBoss)) || (pack && (r.bossWins!==0 || r.kills>20)) ||
        // The one optional key of a version 13 hit record: true or false, on an enemy's hit only.
        ![r.lastHit,...r.hits].every(h=>h===null || h.surge===undefined || (typeof h.surge==="boolean" && h.side==="enemy"))
      : r.stage!==undefined || r.first!==undefined) return false;
    // GD1 R2·R3: the sealed drop revision — an integer the game knows, on a version 13 map that is not the first journey's only
    // (a newer revision than the game knows is a future save, save-store.js). A map without the mark reads revision 1.
    if (r.drops!==undefined && (!staged || r.firstJourney!==undefined || !int(r.drops,1,drops.latest()))) return false;
    const lootPerKill=staged && isField(r) && !r.firstJourney && hasGearBonus(drops.forRun(r)) ? maxGearPerKill : 1;
    if (r.loot.length>r.kills*lootPerKill+r.bossWins) return false;
    if (!validRoster(r.rosterRevision,r.tier,r.version,r.stage,r.firstJourney)) return false;
    if (r.bankPoints!==undefined && (r.bankPoints!==1 || !r.firstJourney || r.version!==pointsVersion || r.enemies.length>1)) return false;
    if (r.practice!==undefined && (r.practice!==1 || !journey.craft.cards.includes(r.lesson))) return false;
    if (r.lesson!==undefined && (!r.bankPoints || !["bare","sword","armor",...journey.craft.cards].includes(r.lesson) ||
        (r.firstJourney==="boss" && (r.lesson!=="armor" || JSON.stringify(r.journeyBoss)!==JSON.stringify(journey.lessonBoss))) ||
        r.enemies.length>1 || r.potion?.charges!==0)) return false;
    const rally = r.rally!==undefined, solo = rally || r.firstJourney==="boss" || stageBoss;
    if (r.firstJourney!==undefined && (!["field","boss"].includes(r.firstJourney) || (r.version!==pointsVersion && !staged) ||
        r.tier!==1 || rally || r.loot.length || (r.firstJourney==="field" && (r.bossWins!==0 || r.kills>20)))) return false;
    if (solo && ((rally && r.rally!==1) || r.version<levelVersion || !(r.balance>=rallyRevision) || (!stageBoss && r.tier!==1) || r.kills!==0 ||
        !int(r.bossWins,0,1) || r.supplies!==0 || r.chests!==0 || r.event!==null || r.phase==="event")) return false;
    // OB1-B v3.4 §20.5: the sealed set. "first" is exactly the ember-guarantee map, a rally map is "rally"; the stage 1
    // maps after the first clear carry none (the save check compares it with mapHunt.highest).
    if (r.bossSet!==undefined && (!bossSets.includes(r.bossSet) || r.version<levelVersion || !(r.balance>=rallyRevision) ||
        r.tier!==1 || (r.bossSet==="grad" && !(r.balance>=gradRevision)))) return false;
    if (solo && !stageBoss && r.bossSet!=="rally") return false;
    // The first journey's boss map, and it alone, carries the fitted numbers its boss is checked against below.
    if ((r.firstJourney==="boss") !== (r.journeyBoss!==undefined) || (r.journeyBoss!==undefined && !validJourneyBoss(r.journeyBoss))) return false;
    if (!staged && r.balance>=rallyRevision && r.version>=levelVersion &&
        (r.delivery?.version===3 && r.delivery.guarantee===1)!==(r.bossSet==="first" || r.bossSet==="grad")) return false;
    if((!solo && (r.kills<20*r.bossWins || r.kills>20*(r.bossWins+1))) || (r.hp===0)!==(r.phase==="lost") ||
        (r.phase==="won")!==(r.firstJourney==="field" || pack ? r.kills===20 : r.bossWins===(solo ? 1 : 3)) || fighting!==(r.enemies.length>0) ||
        (r.bossWins===0 && r.supplies!==0)||(r.bossWins<2 && r.chests!==0)) return false;
    if (!validLevel(r)) return false;
    // HL2: the fill of the last command (one per kill, never on a map without levels).
    if (r.levelFill!==undefined && (r.version<levelVersion || !obj(r.levelFill) || Object.keys(r.levelFill).length!==2 ||
        !int(r.levelFill.at,0,r.elapsed) || !int(r.levelFill.amount,1,r.maxHp) ||
        // A stop (a pick waits, or the map is won) sits on the kill, so the health is still full. Past the pick cap the
        // fight goes on in the same command and a later blow may land (HL2 PD D2); then only the amount is checked.
        (["level","won"].includes(r.phase) && r.hp!==r.maxHp))) return false;
    if(r.phase==="event" || (r.phase==="level" && r.event!==null)){
      if(![1,2].includes(r.bossWins)||r.kills!==20*r.bossWins||r.event!==(r.bossWins===1?"food":"chest"))return false;
    }else if(r.event!==null)return false;
    if (!validDiscovery(r)) return false;
    const recordedIds = r.version>=2;
    const fixed = hasFixedFormation(r), nativeFixed = r.version>=fixedFormationVersion;
    const formationRun = recordedIds || fixed;
    const held = r.heldFormation;
    if (held !== undefined) {
      if (nativeFixed || !obj(held) || !Number.isFinite(held.anchor) || held.anchor<0 || held.anchor>66.000001 ||
          !Number.isFinite(held.spacing) || held.spacing<=0 || held.spacing>2.5 || !Array.isArray(held.posts) || held.posts.length!==9 ||
          !held.posts.every(id=>id===null || int(id,1,63))) return false;
      const ids = held.posts.filter(id=>id!==null);
      if (new Set(ids).size!==ids.length) return false;
    }
    if (r.version >= 4) {
      if (!obj(r.pressure) || ![r.pressure.hp, r.pressure.attack].every(n => Number.isFinite(n) && n >= 1 && n <= 2)) return false;
    } else if (r.pressure !== undefined) return false;
    if (hasThreat(r)) {
      const sealed=threatAt(r.tier,r.version,r.balance,r.bossSet), keys=Object.keys(sealed), p=r.potion;
      // Version 10 seals the effective effect multipliers as one object (R3); compare it key by key.
      const near=(a,b)=>obj(b) ? obj(a) && Object.keys(a).length===Object.keys(b).length && Object.keys(b).every(k=>near(a[k],b[k])) :
        Number.isFinite(a) && Math.abs(a-b)<=1e-9*Math.abs(b);
      if (!obj(r.threat) || Object.keys(r.threat).length!==keys.length || !keys.every(k=>near(r.threat[k],sealed[k])) ||
          !obj(p) || Object.keys(p).length!==4 || !int(p.charges,0,sealed.cap) || !int(p.gauge,0,sealed.need) || !int(p.readyAt,0) ||
          !Array.isArray(p.half) || new Set(p.half).size!==p.half.length ||
          !p.half.every(id=>solo ? id===63 : int(id,61,Math.min(63,61+r.bossWins))) ||
          !Array.isArray(r.heals) || r.heals.length>40 || !r.heals.every(h=>obj(h) && Object.keys(h).length===3 &&
            int(h.at,0,r.elapsed) && ["rally","potion","auto"].includes(h.kind) && int(h.amount,1,r.maxHp))) return false;
      // A version 13 pack carries an empty flask and never drinks.
      if (pack && (p.charges!==0 || p.gauge!==0 || p.half.length || r.heals.some(h=>h.kind!=="rally"))) return false;
    } else if (r.threat !== undefined || r.potion !== undefined || r.heals !== undefined) return false;
    if (solo) {
      // The one boss (id 63) stands in the front post until it falls; it is the only defeated id and the only loot roll.
      if (!Array.isArray(r.defeatedIds) || JSON.stringify(r.defeatedIds)!==JSON.stringify(r.bossWins ? [63] : []) ||
          r.heldFormation!==undefined || r.enemies.length!==1-r.bossWins) return false;
      for (const e of r.enemies) {
        if(!obj(e)||e.id!==63||e.grade!=="boss"||e.level!==r.tier||!int(e.hp,1)||!int(e.maxHp,e.hp)||e.cell!==order[0]||e.front!==true||
           !int(e.readyAt,0)||!int(e.nextAttack,r.elapsed)||!int(e.attacks,0)||!int(e.skillIn,1,8)||
           !(e.lastAttackAt===null||int(e.lastAttackAt,0,r.elapsed))||!int(e.wounds,0,6)||
           !["firstHit","ruptured","usedAffixSkill"].every(k=>typeof e[k]==="boolean")) return false;
        const expected=monster(r,63,2);
        if(["name","grade","kind","attack","maxHp","skill","element"].some(k=>e[k]!==expected[k]))return false;
        if (r.lesson) {
          const {interval,attack,hp}=journey.lessonBoss, {hit,beat}=journey.lessonStats(r.lesson);
          const dealt=Math.floor(r.elapsed/beat), taken=Math.floor(r.elapsed/interval);
          if (e.readyAt!==0 || e.nextAttack!==(taken+1)*interval || r.nextPlayerAt!==(dealt+1)*beat ||
              e.hp!==hp-dealt*hit || r.hp!==r.maxHp-taken*attack || r.maxHp<=attack*Math.floor(Math.ceil(hp/hit)*beat/interval))
            return false;
        }
      }
      if (r.firstJourney==="boss") return r.loot.length===0;
      // The stage boss rolls its gear on a first win only.
      const item=stageBoss ? (r.first===1 ? stageBossGear(r) : null) : rollGear(r.tier,"boss",randomAt(r.seed,63,11),randomAt(r.seed,63,12),1,runDrops(r));
      return JSON.stringify(r.loot.map(l=>[l.type,l.rarity]))===JSON.stringify(r.bossWins && item ? [[item.type,item.rarity]] : []);
    }
    const ids=new Set(), occupied=new Set();
    const isBoss=r.kills===(r.bossWins+1)*20;
    const near = nearestRow(r);
    let first = r.bossWins*20+1;
    if (r.bankPoints) first=r.kills+1;
    else if (nativeFixed && !isBoss && r.enemies.length) {
      const limit = (r.bossWins+1)*20;
      let size = waveSize(r.seed,first,limit,packCap(r));
      while (first+size-1 <= r.kills) {
        first += size;
        size = waveSize(r.seed,first,limit,packCap(r));
      }
      if (r.kills+r.enemies.length !== first+size-1) return false;
    }
    if (recordedIds){
      if(!Array.isArray(r.defeatedIds)||r.defeatedIds.length!==r.kills+r.bossWins) return false;
      for(const [i,id] of r.defeatedIds.entries()){
        const segment=Math.floor(i/21);
        // Each group of twenty regulars (in any order) must precede its boss.
        if(ids.has(id)||(i%21===20 ? id!==61+segment : !int(id,segment*20+1,Math.min((segment+1)*20,r.kills+(isBoss?0:r.enemies.length))))) return false;
        ids.add(id);
      }
    } else if(r.defeatedIds!==undefined) return false;
    for(const [i,e] of r.enemies.entries()){
      if(!obj(e)||!int(e.id,1,63)||!grades.includes(e.grade)||e.level!==r.tier||!int(e.hp,1)||!int(e.maxHp,e.hp)||
         !Number.isFinite(e.attack)||e.attack<=0||e.front!==(i<2 && (!formationRun || row(e.cell)===near))||!int(e.readyAt,0)||
         (e.front?!int(e.nextAttack,r.elapsed):e.nextAttack!==null)||!int(e.attacks,0)||!int(e.skillIn,1,8) ||
         (r.openingRevision===1 && e.front && e.attacks===0 && e.nextAttack!==e.readyAt+openingLeadMs)||
         !(e.lastAttackAt===null||int(e.lastAttackAt,0,r.elapsed))||!int(e.wounds,0,6)||
         !["firstHit","ruptured","usedAffixSkill"].every(k=>typeof e[k]==="boolean"))return false;
      if(isBoss && (e.id!==61+r.bossWins || r.enemies.length!==1)) return false;
      if(formationRun){
        if(!int(e.cell,0,8)||occupied.has(e.cell)||ids.has(e.id)||
            (!fixed&&row(e.cell)>0&&!occupied.has(e.cell-3))||(i>0 && byThreat(r.enemies[i-1],e)>=0)||
            (!isBoss&&!int(e.id,r.bossWins*20+1,Math.min(r.kills+r.enemies.length,(r.bossWins+1)*20))))return false;
        if (nativeFixed && e.cell !== order[isBoss ? 0 : e.id-first]) return false;
        if (held && (held.posts[e.cell]!==e.id || held.anchor+row(e.cell)*held.spacing>66.000001)) return false;
        ids.add(e.id);occupied.add(e.cell);
      }
      if(!recordedIds && !isBoss && e.id!==r.kills+i+1) return false;
      const expected=monster(r,e.id,isBoss?r.bossWins:-1);
      if(["name","grade","kind","attack","maxHp","skill","element"].some(k=>e[k]!==expected[k]))return false;
    }
    // Only credited kills can have pending equipment. Rebuild these few rolls from the
    // saved seed so a truncated or mixed-up receipt cannot be committed as map loot.
    if (r.firstJourney==="field") return r.loot.length===0;
    let cursor=0;
    function checkDrop(id,grade) {
      return killGear(r,id,grade).every(item=>{
        const saved=r.loot[cursor++];
        return saved?.type===item.type && saved.rarity===item.rarity;
      });
    }
    if(recordedIds){
      for(const id of r.defeatedIds) if(!checkDrop(id,id>60?"boss":fieldGrade(r,id))) return false;
    } else for(let id=1;id<=r.kills;id++){
        if(!checkDrop(id,fieldGrade(r,id)))return false;
        if(id%20===0 && id/20<=r.bossWins && !checkDrop(60+id/20,"boss")) return false;
      }
    return r.loot.length===cursor;
  }
  return {rearmField,surge,skillPowers,bossAttackWeight,stageBossBeatMs:enemyBeat({version:stageVersion})*4200,enemyTurn:battle,currentVersion,discoveryVersion,discoveryRewardVersion,fixedFormationVersion,earlyDamageVersion,threatVersion,threatRules,unitVersion,
    loadoutSkills:combat.loadoutSkills, validLoadoutSkill:combat.validLoadoutSkill, loadoutSkillStatus,
    levelVersion,pointsVersion,stageVersion,rosterVersion,stageAdmissible,stageGauge,stageBossKind,stageKinds,stageRosterRevision,lastVersion,rallyRevision,gradRevision,enterDraftRevision,levelOf,pickLevel,foodHeld,revisionFor,useEquations,allowDraftBalance,unitAdmissible,approachMs,entryDelay,unitHero,gradeHp,gradeProfiles,threatAt,strikeFor,heal,hasFixedFormation,holdFormation,approach,create,fitJourneyBoss,journeyBossBlows,preview,step,choose,validRun,rollGear,formation,weaponArea,rearmFirstField,
    discovery,discoveryTable,discoveryRewardTable,discoveryTiers,discoveryTiersAt,rewardProfiles,goldReferenceProfiles,
    gradeFor,fieldGrade,stageBossGear,randomAt,stageOdds,openingLeadMs};
})();
if(typeof module!=="undefined")module.exports=HuntingMap;
