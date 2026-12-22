"use strict";
// Each command runs under the UI's save lock. A kill and its inventory receipt
// commit together; the immutable equipment snapshot still governs this fight.
const MapExpedition = (() => {
  const delivery = typeof module !== "undefined" ? require("./loot-delivery.js") : LootDelivery;
  const bag = typeof module !== "undefined" ? require("./hunt-bag.js") : HuntBag;
  const heroLevel = typeof module !== "undefined" ? require("./hero-level.js") : HeroLevel;
  const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  const dropTables = typeof module !== "undefined" ? require("./drop-tables.js") : DropTables;
  const awakening = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
  const actions = ["mapStart","mapFirstBoss","mapBoss","mapStage","mapStep","mapEvent","mapRetreat","mapHeal","mapLevel","heroLevelPick"];
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const fail = message => ({ok:false,message});
  function status(s) {
    if (s.mapHunt) return s.mapHunt;
    const highest = Math.max(0, s.bladeForge?.cleared || 0, s.huntBest || 0);
    return {version:1,highest,tickets:0,best:{},run:null,last:null};
  }
  // HL1 §5.5 S2: while a version 11 map runs, the save's level is the map's (entry level plus the kills' pay).
  function syncLevel(s, run, rules) {
    const lv = rules.levelOf(run);
    if (!lv) return;
    s.heroLevel = {version:1, level:lv.level, xp:lv.xp, counts:lv.counts, pending:lv.pending};
  }
  // A pick left over from a closed map (won together with a level-up, or a retreat).
  function pickOutside(s, arg) {
    const h = s.heroLevel, choice = arg?.choice;
    if (s.mapHunt?.run) return fail("진행 중인 지도에서 능력을 고르세요.");
    if (!h || !heroLevel.valid(h) || h.pending < 1) return fail("고를 능력이 없습니다.");
    if (!heroLevel.choices.includes(choice) || h.counts[choice] >= heroLevel.cap) return fail("고를 수 없는 능력입니다.");
    s.heroLevel = {...h, counts:{...h.counts, [choice]:h.counts[choice] + 1}, pending:h.pending - 1};
    return {ok:true, message:"", levelPick:choice};
  }
  // OB1-B §9: a save that never held an ember of the wallet (empty, no milestone, no craft, no card offer, no fitted ember).
  // The first journey's ember (firstJourney.ember) and the line it wrote (FJ01, later PN01) are NOT counted: that ember never
  // enters the wallet, so a graduate still meets the guarantee map and its fitted ember (docs/first-journey-craft/plan.md §8.3).
  function neverHeldEmber(s) {
    const aw = s.affixWallet;
    return !aw || (aw.counts.every(n => !n) && !aw.claimed.length && !aw.revision && !aw.pending && aw.fit === undefined);
  }
  function startJourney(s, act, arg, random, deps) {
    const j=s.firstJourney, map=status(s), w=s.hunting, prior=map.run;
    if (!journey.fieldOpen(s) || arg?.serial !== w.serial+1 || !positive(arg.serial) || s.hunt ||
        s.artisanCache?.status === "pending" ||
        !deps.rules.unitAdmissible()) return fail("현재 사냥 상태를 확인하세요.");
    const button=act==="mapFirstBoss";
    if (button ? (!journey.canBoss(s) || (arg.id??null)!==(prior?.id??null)) : (prior || arg.tier!==1))
      return fail("현재 사냥 또는 보스 도전 조건을 확인하세요.");
    // The first journey keeps its own maps (version 12 with the fitted elder, docs/first-journey-craft/plan.md, user 2026-12-09)
    // under the stage rules too: the stage maps of BC1 begin after the lesson (startStage refuses while the forest is open).
    const pending=j.resumeBoss, mode=button||pending?"boss":"field";
    const level=s.heroLevel??heroLevel.fresh(), id=w.id+"-"+arg.serial;
    const opts={armorRule:2,heroLevel:heroLevel.BASE}, hero=deps.snapshot(s,opts);
    // docs/first-journey-craft/plan.md §6.2: the boss is fitted to the same hero without the first-ember line, every number of
    // it (docs/first-craft-cards/plan.md §5.1; the button and a boss carried over from the old forest alike, PD §15-5).
    const lesson=journey.lesson(s);
    const journeyBoss=mode==="boss" ? lesson ? journey.lessonBoss : deps.rules.fitJourneyBoss(deps.snapshot(journey.withoutCraft(s),opts),
      level,deps.rules.pointsVersion,journey.bossFit,journey.crafted(s)) : undefined;
    const run=deps.rules.create(1,hero,pending?.seed??(Math.floor(random()*4294967296)>>>0),id,
      deps.rules.pointsVersion,{level:level.level,xp:level.xp,counts:level.counts},
      {firstJourney:mode,bossSet:"rally",lesson,bankPoints:journey.growing(s),
       practice:journey.craft.cards.includes(lesson) && j.kills===0,...(journeyBoss?{journeyBoss}:{})});
    if (pending) {
      run.hp=Math.max(1,Math.round(run.maxHp*pending.hero));
      run.enemies[0].hp=Math.max(1,Math.round(run.enemies[0].maxHp*pending.enemy));
      delete j.resumeBoss;
    }
    if (button) j.runs++;
    // The gauge empties whenever a boss fight starts, from the button or carried over (plan §4.1).
    if (mode==="boss") j.gauge=0;
    j.autoField=true;
    w.serial=arg.serial;
    w.lastStart={request:arg.serial,id,rank:1,source:"journey"};
    run.delivery={version:1,budget:100,paid:0};
    run.pickups=[];
    s.lootDelivery ??= {version:3};
    s.instantHuntLoot ??= {version:1};
    s.monsterHunt ??= {version:1};
    map.version=run.version;
    map.run=run;
    map.last=null;
    s.mapHunt=map;
    syncLevel(s,run,deps.rules);
    return {ok:true,message:""};
  }
  function journeyStep(s, act, map, run, next, deps) {
    const j=s.firstJourney, field=next.firstJourney==="field";
    const kills=act==="mapStep"?next.kills-run.kills:0, gold=kills*5;
    if (!Number.isSafeInteger(s.gold+gold) || !Number.isSafeInteger(j.kills+kills))
      return fail("골드 또는 사냥 기록 보관 한도에 도달했습니다.");
    const drops=gold?next.hits.filter(hit=>hit.side==="player"&&hit.defeated).map(hit=>({
      mapId:next.id,enemyId:hit.enemyId,at:hit.at,cell:hit.cell,kind:hit.enemyKind,grade:hit.enemyGrade,
      items:[{type:"gold",rarity:"normal",name:"골드",count:5,icon:"coins"}],
    })):[];
    if (kills) {
      s.gold+=gold;
      j.kills+=kills;
      // The boss gauge fills on every kill of the moss forest until the elder falls, whatever the card (plan §4.1;
      // user, 2026-12-09: "미리 채울 수도 있다").
      if (journey.growing(s)) {
        if (j.claimed===2) j.gauge=Math.min(journey.growthGauge,j.gauge+kills);
        const drop=journey.growthDrop(s,j.kills-kills,deps.blades);
        if (drop) drops[drop.index].items.push(drop.item);
      } else if (journey.active(s) && !j.wins) j.gauge=Math.min(journey.gaugeMax,j.gauge+kills);
      next.delivery={...run.delivery,paid:next.kills*5};
    }
    syncLevel(s,next,deps.rules);
    const draw=act==="mapStep"||act==="mapHeal";
    const result={ok:true,message:"",...(draw?{mapId:next.id,mapHits:next.hits,mapDrops:drops,
      mapHeals:next.heals,...(next.levelFill?{mapLevelFill:next.levelFill}:{})}:{})};
    const won=next.phase==="won", retreat=act==="mapRetreat", lost=next.phase==="lost";
    if (!won && !lost && !retreat) {map.run=next;return result;}
    map.run=null;
    // A cleared set of ordinary enemies is a continuation, never a full stage clear.
    if (field && won) return result;
    if (retreat || field && lost) j.autoField=false;
    if (!field && won && !j.wins) {
      j.wins=1;
      if (journey.growing(s)) {
        j.ember=1;
        const hit=next.hits.find(h=>h.side==="player" && h.defeated);
        drops.push({mapId:next.id,enemyId:hit.enemyId,at:hit.at,cell:hit.cell,kind:hit.enemyKind,grade:hit.enemyGrade,
          items:[{...deps.rewards.ember(1),name:"첫불씨"}]});
      } else journey.queueNotice(j,"bossWon");
    }
    // A lost boss fight keeps how much of the elder was left (plan §10.1): the result draws `고목왕 체력 n%` from it.
    const elder=!field && lost && !retreat ? next.enemies.find(e=>e.grade==="boss") : null;
    map.last={id:next.id,tier:1,firstJourney:next.firstJourney,won,retreated:retreat,elapsed:next.elapsed,
      ...(!field && won && journey.growing(s) ? {bagItems:drops.flatMap(d=>d.items)} : {}),
      kills:next.kills,bossWins:next.bossWins,previousBest:null,gold:next.delivery.paid,gear:[],
      pathDistance:deps.rules.approach(next).distance,...(elder?{boss:{hp:elder.hp,maxHp:elder.maxHp}}:{})};
    return {...result,kind:won?"win":"loss",
      message:won?"고목왕 토벌":retreat?"사냥터에서 철수했습니다.":"사냥에서 패배했습니다."};
  }
  // ---------- BC1 (docs/tutorial-guide/plan-boss.md §5, §10): map version 13 ----------
  // The stage the hunt stands on: 1 … highest + 1, kept in the save (mapHunt.stage). It moves only by a boss win or by
  // the player's own move (mapStage); nothing else changes it (G2).
  const stageOf = map => map.stage ?? map.highest + 1;
  // v3.11 §5.8: the boss challenge gauge — the regular kills counted on the stage not passed yet (highest + 1), kept in the
  // map record (mapHunt.gauge = {tier, kills}). A save without it, or one whose gauge stands elsewhere, reads as 0; a gauge
  // above what the rules ask now (another revision wrote it) is read down to that need. null: these rules have no gauge.
  function gaugeOf(map, rules) {
    const tier = map.highest + 1, g = rules.stageGauge(tier);
    if (!g) return null;
    const held = map.gauge?.tier === tier ? map.gauge.kills : 0;
    return {tier, kills:Math.min(g.need, held), need:g.need, kept:g.kept};
  }
  const gaugeSignal = g => ({kills:g.kills, need:g.need, kept:g.kept});
  // The gauge as the screen reads it (§5.8.5): null while the stage rules are closed or the first journey's forest is open.
  // standing: the hunt stands on the stage the gauge belongs to (a stage already passed has no gauge and its boss is open).
  function gauge(s, rules) {
    if (!rules.stageAdmissible() || journey.fieldOpen(s)) return null;
    const map = status(s), g = gaugeOf(map, rules);
    return g ? {...g, standing:stageOf(map) === g.tier, open:stageOf(map) !== g.tier || g.kills >= g.need} : null;
  }
  // §5.8.6-1: what the last result was, said in one place. won; notYet (a version 13 boss not beaten — a stage boss or the
  // first journey's, lost or retreated from); retreat (leaving any other map); defeat (a map of version 12 or older lost).
  // The screen reads this and does not infer it from which fields a result carries. gauge: as above, without the stage.
  function result(s, rules) {
    const map = status(s), l = map.last, g = gauge(s, rules);
    // DF1 (plan-defeat.md §5.3): fell — a version 13 regular pack lost (revision 8 on, field.hold 0).
    const kind = !l ? null : l.won ? "won" : l.stage === "field" ? "fell" : l.bossLeft !== undefined ? "notYet" : l.retreated ? "retreat" : "defeat";
    return {kind, bossLeft:l?.bossLeft ?? null, retreated:!!l?.retreated, gauge:g ? gaugeSignal(g) : null};
  }
  // mapStart {stageRules:1}: the next pack of the stage. mapBoss: the stage's boss alone; a pack in progress closes where
  // it stands (everything it paid stays, nothing is owed: kills pay at once).
  function startStage(s, act, arg, random, deps, t) {
    const map = status(s), w = s.hunting, prior = map.run, boss = act === "mapBoss", stage = stageOf(map);
    if (!deps.rules.stageAdmissible()) return fail("아직 공개되지 않은 사냥 규칙입니다.");
    // The first journey's forest has its own boss (mapFirstBoss): the stage boss waits until the lesson is over (code review 1 §1).
    if (journey.fieldOpen(s)) return fail("첫 여정을 먼저 마치세요.");
    if (s.hunt || s.artisanCache?.status === "pending" ||
      s.chests.some(c => c.source === "forest" && c.id === s.lastHunt?.chestId))
      return fail("이전 사냥을 먼저 정산하세요.");
    if (!positive(arg?.serial) || arg.serial !== w.serial + 1 || arg.tier !== stage ||
        (boss ? (arg.id ?? null) !== (prior?.id ?? null) || (prior && (prior.stage !== "field" || prior.firstJourney)) : !!prior))
      return fail("현재 사냥 상태를 다시 확인하세요.");
    if (s.heroLevel !== undefined && !heroLevel.valid(s.heroLevel)) return fail("영웅 레벨 기록을 확인하세요.");
    const h = s.heroLevel ?? heroLevel.fresh(), id = w.id + "-" + arg.serial, first = boss && stage > map.highest;
    // v3.11 §5.8.4: the boss of a stage not passed yet opens with a full gauge. Not a damaged save — not open yet.
    const full = first ? gaugeOf(map, deps.rules) : null;
    if (full && full.kills < full.need) return fail("보스 도전 게이지를 먼저 채우세요.");
    // A first win's gear is never lost: each rack keeps a slot for it before the fight (docs/salvage-awakening/plan.md §6).
    const crowded = first ? deps.crowded(s, stage) : "";
    if (crowded) return {...fail(crowded + " 보관함에 자리가 없습니다. 장비를 정리하고 도전하세요."), code:"rackFull"};
    const rosterRevision = boss ? undefined : deps.rules.stageRosterRevision(stage);
    const loadoutSkill = deps.skillLoadout?.snapshot(s);
    const run = deps.rules.create(stage, deps.snapshot(s, {armorRule:2, heroLevel:heroLevel.BASE}), Math.floor(random()*4294967296) >>> 0, id,
      rosterRevision === undefined ? deps.rules.stageVersion : deps.rules.rosterVersion,
      {level:h.level, xp:h.xp, counts:{...h.counts}},
      // GD1 R2: the map seals the latest drop revision at entry; every drop roll and save check of it reads that one.
      {stage:boss ? "boss" : "field", ...(first ? {first:1} : {}), drops:dropTables.latest(), rosterRevision, ...(loadoutSkill ? {loadoutSkill} : {})});
    if (!boss && deps.skillLoadout?.sourceAt(stage)) run.skillSupply = 1;
    if (!boss && deps.equipmentDraw?.reaches(stage, map.highest)) run.drawSupply = 1;
    if (deps.essence?.sealed(run.stage,stage,map.highest)) run.essenceSupply = 1;
    Object.assign(run, awakening.dropSeal);
    deps.salvage.seal(s, run);
    // The first-ember guarantee stays (plan §5.2): a stage 1 pack of a save that never held an ember.
    const aw = s.affixWallet, guarantee = !boss && stage === 1 &&
      (!aw || (aw.counts.every(n => !n) && !aw.claimed.length && !aw.revision && !aw.pending && aw.fit === undefined));
    let ledger;
    try { ledger = delivery.create(run, 0, {ledger:4, multiplier:deps.goldMultiplier(t), guarantee:guarantee ? 1 : 0}); }
    catch { return fail("골드 보상 범위를 확인하세요."); }
    w.serial = arg.serial;
    w.lastStart = {request:w.serial, id, rank:stage, source:"free"};
    s.huntNumber = (s.huntNumber || 0) + 1;
    const task = deps.routeTask(s);
    if (s.weapon.route?.trait === "edge" && task?.open && stage >= task.needed) s.weapon.route.hunt = s.huntNumber;
    s.monsterHunt = {version:1};
    s.instantHuntLoot = {version:1};
    run.pickups = [];
    run.itemLevelRules = 1;
    s.itemLevelVersion = 1;
    run.delivery = ledger;
    // The save-wide mark stays 3 (ledger 4 belongs to version 13 maps, which save format 50 marks).
    s.lootDelivery = {version:Math.max(s.lootDelivery?.version || 1, 3)};
    s.heroLevel = {version:1, level:h.level, xp:h.xp, counts:{...h.counts}, pending:h.pending ?? 0};
    map.version = run.version;
    map.run = run;
    map.stage = stage;
    // The line of the last challenge stands until the next one is pressed (plan §5.4).
    if (boss) map.last = null;
    // DF1 (plan-defeat.md §5.3, user 2026-12-09 안 A): a result not passed (a regular pack lost, or a boss not beaten) is gone once the
    // next regular pack starts. A boss's win stays (its first-win spoils are shown until the next boss result or a stage move).
    else if (map.last && !map.last.won && (map.last.stage === "field" || map.last.stage === "boss")) map.last = null;
    // The gauge stays full while the fight runs; it changes when the challenge ends (§5.8.2). Written as read (the save
    // check asks for exactly the need this map sealed).
    if (full) map.gauge = {tier:full.tier, kills:full.kills};
    s.mapHunt = map;
    return {ok:true, message:"", ...(boss && prior ? {mapClosed:prior.id} : {})};
  }
  // mapStage {stage}: stand on a stage already reached. A pack in progress closes; a boss fight must end first.
  function moveStage(s, arg, deps) {
    const map = status(s), run = map.run, stage = arg?.stage;
    if (!deps.rules.stageAdmissible()) return fail("아직 공개되지 않은 사냥 규칙입니다.");
    if (journey.fieldOpen(s)) return fail("첫 여정을 먼저 마치세요.");
    if (!positive(stage) || stage > map.highest + 1) return fail("아직 열리지 않은 스테이지입니다.");
    if (run && (run.version < deps.rules.stageVersion || run.stage !== "field" || (arg.id ?? null) !== run.id))
      return fail(run.stage === "boss" ? "보스와 싸우는 중에는 옮길 수 없습니다." : "현재 사냥 상태를 다시 확인하세요.");
    if (!run && arg.id != null) return fail("현재 사냥 상태를 다시 확인하세요.");
    if (stage === stageOf(map)) return fail("이미 서 있는 스테이지입니다.");
    map.run = null;
    if (map.version === deps.rules.rosterVersion) map.version = deps.rules.stageVersion;
    map.stage = stage;
    map.last = null;
    s.mapHunt = map;
    return {ok:true, message:"", mapStage:stage};
  }
  // A command on a running version 13 map. Kills pay at once: gold from the ledger, gear from the sealed rolls, the
  // guarantee ember, and (a pack) the material dice of this command.
  function stageStep(s, act, map, run, next, t, random, deps) {
    const field = next.stage === "field", deaths = act === "mapStep" ? next.hits.filter(h => h.side === "player" && h.defeated) : [];
    const incoming = field ? deaths.reduce((sum, h) => sum + run.delivery.goldById[h.enemyId], 0) : 0;
    if (!Number.isSafeInteger(s.gold + incoming + (field ? 0 : run.delivery.budget))) return fail("골드 보관 한도로 사냥을 멈췄습니다.");
    const drops = next.loot.slice(run.pickups.length);
    let pickups = [];
    if (drops.length) {
      deps.ensureWallet(s);
      pickups = drops.map(drop => deps.rewards.pickup(s, next, drop, random));
    }
    next.pickups = run.pickups.concat(pickups.map((item,i) => deps.rewards.sealPickup(item,drops[i])));
    const ledger = field ? {...run.delivery, paidIds:[...run.delivery.paidIds]} : {...run.delivery};
    next.delivery = ledger;
    const mapDrops = [];
    const drawFrom = field && deps.skillDraw?.eligibleFrom(s, run, next.hits);
    for (const h of deaths) {
      const items = [];
      if (field) {
        const amount = ledger.goldById[h.enemyId];
        ledger.paid += amount; s.gold += amount; ledger.paidIds.push(h.enemyId);
        items.push({type:"gold", rarity:"normal", name:"골드", count:amount, icon:"coins"});
      }
      if (Number.isInteger(h.lootIndex)) {
        const offset = h.lootIndex - run.pickups.length;
        items.push(...pickups.slice(offset, offset + (h.lootCount ?? 1)));
      }
      if (field) {
        if (ledger.emberN && !ledger.emberPaid && ledger.paidIds.length === ledger.emberAt) {
          deps.ensureWallet(s).fit = 1;
          ledger.emberPaid = true; items.push(deps.rewards.ember(ledger.emberN));
        }
        // The material dice read the map's sealed drop revision (map-rewards.js, run.drops).
        items.push(...deps.rewards.fieldDrops(s, next, random, {ensureWallet:deps.ensureWallet}));
        // GA1: one kill of the board's guides (web/guide-engine.js). A mid-way grant falls with this kill's loot.
        if (deps.guideKill) items.push(...deps.guideKill(s, next, random));
        const learned = deps.skillLoadout?.reward(s, run);
        if (learned) items.push(learned);
        const skillTicket = deps.skillDraw?.payAtKill(s, run, next.hits, h, drawFrom);
        if (skillTicket) items.push(skillTicket);
        const drawTicket = deps.equipmentDraw?.reward(s, run);
        if (drawTicket) items.push(drawTicket);
        const received = deps.essence?.payField(s,run,map.highest,h.enemyGrade);
        if (received) items.push(received);
      }
      mapDrops.push({mapId:next.id, enemyId:h.enemyId, at:h.at, cell:h.cell, kind:h.enemyKind, grade:h.enemyGrade, items});
    }
    if (act === "mapStep") {
      deps.skillLoadout?.recordHits(s, run, next.hits);
      deps.skillDraw?.recordHits(s, run, next.hits);
    }
    // v3.11 §5.8.1: the kills this command paid fill the gauge, when the pack is of the stage not passed yet.
    let filled = null;
    if (field && deaths.length && next.tier === map.highest + 1) {
      const g = gaugeOf(map, deps.rules);
      if (g) { map.gauge = {tier:g.tier, kills:Math.min(g.need, g.kills + deaths.length)}; filled = {mapGauge:{...gaugeSignal(g), kills:map.gauge.kills}}; }
    }
    syncLevel(s, next, deps.rules);
    const signals = act === "mapStep" ? {mapId:next.id, mapHits:next.hits, ...(next.heals?.length ? {mapHeals:next.heals} : {}),
      ...(next.levelFill ? {mapLevelFill:next.levelFill} : {})} :
      act === "mapHeal" ? {mapId:next.id, mapHeals:next.heals} : {};
    const retreat = act === "mapRetreat", won = next.phase === "won" && !retreat;
    if (!retreat && !won && next.phase !== "lost") { map.run = next; return {ok:true, message:"", mapPickups:pickups, mapDrops, ...signals, ...filled}; }
    map.run = null;
    if (map.version === deps.rules.rosterVersion) map.version = deps.rules.stageVersion;
    // DF1 (plan-defeat.md §5.3; revision 8, field.hold 0): a regular pack lost. Nothing owned goes down (each kill was paid when
    // it fell); the result names the last blow's enemy and how much of it was left (the boss's bossLeft formula).
    if (field && next.phase === "lost" && !retreat) {
      const h = next.lastHit, foe = next.enemies.find(e => e.id === h?.enemyId);
      // Keep the version fence while the result still shows the new species.
      if (foe?.kind === "mud-person") map.version = deps.rules.rosterVersion;
      map.last = {id:next.id, tier:next.tier, stage:"field", won:false, retreated:false, elapsed:next.elapsed, kills:next.kills, bossWins:0, gold:0, gear:[],
        previousBest:null, foe:{kind:foe?.kind ?? "", grade:foe?.grade ?? "normal"},
        foeLeft:foe ? Math.max(1, Math.min(100, Math.ceil(100 * foe.hp / foe.maxHp))) : 100};
      return {ok:true, message:"", mapPickups:pickups, mapDrops, ...signals, ...filled, mapPack:"fell"};
    }
    // A pack that ended (twenty kills, or closed) leaves no result: the next pack follows at once.
    if (field) return {ok:true, message:"", mapPickups:pickups, mapDrops, ...signals, ...filled, mapPack:won ? "cleared" : "closed"};
    let reward = {gold:0, ...deps.rewards.summary(next.pickups), embers:[]};
    if (won) {
      reward = deps.rewards.bossCredit(s, next, random, deps);
      const received = deps.essence?.payBoss(s,run,map.highest);
      if (received) reward.clearPickups.push(received);
      ledger.paid = reward.gold;
      const passed = next.tier > map.highest;
      map.highest = Math.max(map.highest, next.tier);
      map.stage = next.tier + 1;
      // §5.8.2: the next stage's gauge starts at 0, in the command that raised highest (PD condition 1).
      if (passed && (map.gauge || deps.rules.stageGauge(map.highest + 1))) map.gauge = {tier:map.highest + 1, kills:0};
    } else if (next.first === 1) {
      // Not passed (lost, or retreated from): what the map's own rules leave, half of the need (§5.8.2).
      const g = gaugeOf(map, deps.rules);
      if (g) map.gauge = {tier:g.tier, kills:Math.min(g.need, next.threat.gaugeKept ?? g.kept)};
    }
    const after = gaugeOf(map, deps.rules);
    const {clearPickups = [], ...receipt} = reward, boss = next.enemies[0];
    // §5.8.6-5: a first win keeps what it handed over beside its result (until the next boss result or a stage move).
    const spoils = won && next.first === 1 ? deps.rewards.spoils(next.pickups, clearPickups, item => deps.gearScore(s, item)) : null;
    if (mapDrops.length) mapDrops.at(-1).items.push(...clearPickups);
    // The stage boss's result: won, or how much of the boss was left (a whole percent, rounded up; plan §5.4).
    map.last = {id:next.id, tier:next.tier, stage:"boss", won, retreated:retreat, elapsed:next.elapsed, kills:0, bossWins:next.bossWins,
      previousBest:null, ...receipt, ...(next.first === 1 ? {first:1} : {}), ...(spoils ? {spoils} : {}),
      bossLeft:won ? 0 : Math.max(1, Math.min(100, Math.ceil(100 * boss.hp / boss.maxHp)))};
    return {ok:true, message:won ? next.tier + "스테이지 보스 처치" : "", kind:won ? "win" : "info", // DF1 §5.3: the screen's defeat guide says it
      mapPickups:pickups, mapDrops, ...signals, mapPack:won ? "bossWon" : "bossNotYet", ...(after ? {mapGauge:gaugeSignal(after)} : {}), ...(spoils ? {mapSpoils:structuredClone(spoils)} : {})};
  }
  function start(s, arg, random, deps, t) {
    const map = status(s), w = s.hunting, tier = arg?.tier;
    // §5.8.6-3: once the stage rules are open no map of version 12 or older is made (a map of the old rules would pass the
    // gauge by). One already running still ends by its own rules.
    if (deps.rules.stageAdmissible()) return fail("스테이지 사냥으로 들어갑니다.");
    // LP1 §5.1: a version 12 map (pointRules 1) enters with points left; older map rules still ask for the picks first.
    if (s.heroLevel?.pending > 0 && arg?.pointRules !== 1) return fail("레벨 업 능력을 먼저 고르세요.");
    if (s.hunt || s.artisanCache?.status === "pending" ||
      s.chests.some(c => c.source === "forest" && c.id === s.lastHunt?.chestId))
      return fail("이전 사냥을 먼저 정산하세요.");
    if (map.run || !positive(arg?.serial) || arg.serial !== w.serial + 1)
      return fail("현재 지도 상태를 다시 확인하세요.");
    if (!positive(tier) || tier > Math.max(1,map.highest + 1)) return fail("아직 열리지 않은 지도입니다.");
    const paid = tier > 1 && tier > map.highest;
    if (paid && !map.tickets) return fail("최고 단계를 완주해 다음 지도를 획득하세요.");
    const id = w.id + "-" + arg.serial;
    if (arg.finds !== undefined && ![1,2].includes(arg.finds)) return fail("발견 규칙을 확인하세요.");
    if (arg.itemLevelRules !== undefined && arg.itemLevelRules !== 1) return fail("장비 획득 규칙을 확인하세요.");
    if (arg.fixedFormation !== undefined && (arg.fixedFormation !== 1 || arg.finds !== 2)) return fail("몬스터 대형 규칙을 확인하세요.");
    if(arg.goldRules!==undefined && arg.goldRules!==1)return fail("골드 지급 규칙을 확인하세요.");
    if (arg.earlyDamageRules !== undefined && (arg.earlyDamageRules !== 1 || arg.fixedFormation !== 1 || arg.goldRules !== 1))
      return fail("초반 전투 규칙을 확인하세요.");
    if (arg.threatRules !== undefined && (arg.threatRules !== 1 || arg.earlyDamageRules !== 1))
      return fail("피격 규칙을 확인하세요.");
    if (arg.unitRules !== undefined && (arg.unitRules !== 1 || arg.threatRules !== 1))
      return fail("전투 단위 규칙을 확인하세요.");
    if (arg.unitRules === 1 && !deps.rules.unitAdmissible())
      return fail("아직 공개되지 않은 전투 규칙입니다. 입장 자원은 소모하지 않았습니다.");
    if (arg.levelRules !== undefined && (arg.levelRules !== 1 || arg.unitRules !== 1))
      return fail("영웅 레벨 규칙을 확인하세요.");
    if (arg.pointRules !== undefined && (arg.pointRules !== 1 || arg.levelRules !== 1))
      return fail("능력 포인트 규칙을 확인하세요.");
    // A save without a level record starts at level 1 (HL1 §5.6); the record is made when it first enters a map.
    if (arg.levelRules === 1 && s.heroLevel !== undefined && !heroLevel.valid(s.heroLevel)) return fail("영웅 레벨 기록을 확인하세요.");
    const version = arg.pointRules === 1 ? deps.rules.pointsVersion : arg.levelRules === 1 ? deps.rules.levelVersion : arg.unitRules === 1 ? deps.rules.unitVersion : arg.threatRules === 1 ? deps.rules.threatVersion : arg.earlyDamageRules === 1 ? deps.rules.earlyDamageVersion : arg.fixedFormation === 1 ? deps.rules.fixedFormationVersion :
      arg.finds === 2 ? deps.rules.discoveryRewardVersion :
      arg.finds === 1 ? deps.rules.discoveryVersion : deps.rules.currentVersion;
    // Version 11 seals the level-free hero and the entry level (HL1); version 10 keeps the shipped armour health.
    const leveled = version >= deps.rules.levelVersion, h = s.heroLevel ?? heroLevel.fresh();
    // OB1-B: revision 4 (published 2026-12-03) and later seal ledger version 3, the rally map and the first-ember guarantee.
    const revision = leveled ? deps.rules.revisionFor(version) : undefined, onboarding = leveled && revision >= deps.rules.rallyRevision;
    // OB1-B §7.2 rally (§7.7 c2): checked only after every ordinary admission check above has passed, so a rally request
    // is refused for the same reason as a plain one. The stage 1 third boss alone, open after a first fall at that boss
    // and before the first clear, on revision 4.
    if (arg.rally !== undefined && (arg.rally !== 1 || tier !== 1 || arg.levelRules !== 1))
      return fail("설욕 규칙을 확인하세요.");
    if (arg.rally === 1 && (map.firstFall?.bossWins !== 2 || map.highest >= 1))
      return fail("설욕할 우두머리가 없습니다.");
    if (arg.rally === 1 && !onboarding) return fail("이 지도 규칙에는 설욕이 없습니다. 입장 자원은 소모하지 않았습니다.");
    // §9: a stage 1 entry of a save that never held an ember.
    const guarantee = onboarding && tier === 1 && arg.rally !== 1 && neverHeldEmber(s);
    // v3.4 §8.2: the third-boss set, sealed for the whole map. The guarantee map is "first"; the rally and every other stage 1
    // entry before the first clear are "rally"; after the clear (and on other stages) there is none, as on revision 3.
    // GS1 (docs/graduate-stage1/plan.md §6.1): a save that finished the first journey (card 8, then opened the map) meets the
    // graduate's set on its guarantee map, revision 5 on. Every other save keeps "first".
    const graduate = journey.graduated(s);
    const bossSet = !onboarding || tier !== 1 ? undefined : arg.rally === 1 ? "rally" :
      guarantee ? (graduate && revision >= deps.rules.gradRevision ? "grad" : "first") :
      map.highest < 1 ? "rally" : undefined;
    const snapshot = version >= deps.rules.unitVersion ?
      deps.snapshot(s, {armorRule:leveled ? 2 : 1, heroLevel:heroLevel.BASE}) : deps.snapshot(s);
    const run = deps.rules.create(tier, snapshot, Math.floor(random()*4294967296) >>> 0, id, version,
      leveled ? {level:h.level, xp:h.xp, counts:{...h.counts}} : undefined,
      arg.rally === 1 ? {rally:1} : bossSet ? {bossSet} : undefined);
    let rewardLedger;
    try{rewardLedger=delivery.create(run,deps.bladePrizeGold(tier,t),arg.goldRules===1?{goldRules:1,multiplier:deps.goldMultiplier(t),
      ...(onboarding?{ledger:3,rally:arg.rally===1?1:0,guarantee:guarantee?1:0}:{})}:undefined);}
    catch{return fail("골드 보상 범위를 확인하세요. 입장 자원은 소모하지 않았습니다.");}
    // 2026-12-08 auto hunt (docs/tutorial-guide/plan-v2.md §3.4): a map entry costs no food. The ledger still counts the
    // entry, because the save check asks for consumed >= 1 beside a first-fall record; no food leaves the wallet.
    const ledger = w.exploration ?? deps.exploration.freshLedger();
    if (!deps.exploration.validLedger(ledger) || ledger.consumed >= Number.MAX_SAFE_INTEGER)
      return fail("식량 원장을 확인하세요.");
    ledger.consumed++;
    w.exploration = ledger;
    w.serial = arg.serial;
    // "free" is the value the save format keeps for a map entry; nothing was charged.
    w.lastStart = {request:w.serial,id,rank:tier,source:"free"};
    s.huntNumber = (s.huntNumber || 0) + 1;
    const task = deps.routeTask(s);
    if (s.weapon.route?.trait === "edge" && task?.open && tier >= task.needed)
      s.weapon.route.hunt = s.huntNumber;
    s.monsterHunt = {version:1};
    s.instantHuntLoot = {version:1};
    run.pickups = [];
    if (arg.itemLevelRules === 1) {
      run.itemLevelRules = 1;
      s.itemLevelVersion = 1;
    }
    run.delivery=rewardLedger;
    s.lootDelivery={version:Math.max(s.lootDelivery?.version||1,rewardLedger.version)};
    if (paid) map.tickets--;
    // HL1 §5.6: the level record is made when a save first enters a version 11 map.
    // LP1: a version 12 entry keeps the points left (the save's pending); version 11 entries have none.
    if (leveled) s.heroLevel = {version:1, level:h.level, xp:h.xp, counts:{...h.counts}, pending:h.pending ?? 0};
    map.version = run.version;
    map.run = run;
    s.mapHunt = map;
    return {ok:true,message:""};
  }
  function finish(s, map, run, retreat, t, random, deps) {
    const won = run.phase === "won" && !retreat;
    // HL1 §5.4: what the map paid stays; a loss at zero health on stage 20 or above takes 8% of the level's need.
    let levelReceipt;
    if (run.version >= deps.rules.levelVersion) {
      syncLevel(s, run, deps.rules);
      const h = s.heroLevel, start = run.levelStart, loss = run.phase === "lost" && !retreat ? heroLevel.loss(h, run.tier) : 0;
      levelReceipt = {from:start.level, to:h.level, xpBefore:h.xp, xpAfter:h.xp - loss, loss, need:heroLevel.need(h.level)};
      s.heroLevel = {...h, xp:h.xp - loss};
    }
    const previousBest = map.best[run.tier] ?? null, rally = run.rally === 1;
    let reward = {gold:run.delivery?.paid || 0,...deps.rewards.summary(run.pickups),embers:run.delivery?.emberPaid?[run.delivery.emberN]:[]};
    if (won) {
      // A rally win is a full clear (OB1-B §7.2): the same credit, highest and ticket; only its time is not a best record.
      reward = deps.rewards.credit(s,run,random,t,deps);
      if (run.tier > map.highest) {
        map.highest = run.tier;
        map.tickets = 1;
        // PD condition 1 (v3.11): every way highest rises moves a gauge the save holds to the new stage, at 0.
        if (map.gauge) map.gauge = {tier:map.highest + 1, kills:0};
      } else if (run.tier === map.highest && map.tickets < Number.MAX_SAFE_INTEGER) map.tickets++;
      if (!rally) map.best[run.tier] = Math.min(previousBest ?? Infinity,run.elapsed);
    }
    // OB1-B §7.3: the first stage 1 fall (not a retreat, not a rally) on revision 4 is recorded; it opens the rally.
    // 2026-12-08: an entry costs no food, so nothing is returned. `refunded:1` is only the mark the save format asks for.
    const entry = s.hunting?.lastStart;
    if (run.phase === "lost" && !retreat && !rally && run.tier === 1 && map.highest < 1 && !map.firstFall &&
        run.delivery?.version === 3 && entry?.id === run.id)
      map.firstFall = {version:1, run:run.id, refunded:1, bossWins:run.bossWins};
    const {clearPickups=[],...receipt}=reward;
    // Old maps remember taking the chest, but not its live-event payout.
    const chestGold=run.chestGold ?? (run.chests ? undefined : 0);
    map.last = {id:run.id,tier:run.tier,won,retreated:retreat,elapsed:run.elapsed,kills:run.kills,
      ...(deps.rules.hasFixedFormation(run)?{pathDistance:deps.rules.approach(run).distance}:{}),
      ...(chestGold===undefined?{}:{chestGold}),
      ...(run.supplyGold===undefined?{}:{supplyGold:run.supplyGold}),
      bossWins:run.bossWins,previousBest,...receipt,bagItems:bag.mapItems(run,clearPickups),
      ...(run.delivery?.version>=2?{goldPolicy:2}:{}),
      ...(run.supplies && run.foodPaid===undefined ? {bagPartial:true} : {}),
      ...(levelReceipt ? {level:levelReceipt} : {}),
      ...(rally ? {rally:true} : {})};
    map.run = null;
    return {ok:true,message:won ? "지도 완주 · "+run.tier+"단계" : retreat ? "지도에서 철수했습니다." : "지도 사냥 패배",
      kind:won ? "win" : "loss",clearPickups};
  }
  function perform(s, act, arg, t, random, deps) {
    if (act === "mapFirstBoss" || (act === "mapStart" && journey.fieldOpen(s))) return startJourney(s,act,arg,random,deps);
    if (act === "mapBoss" || (act === "mapStart" && arg?.stageRules !== undefined)) {
      if (act === "mapStart" && arg.stageRules !== 1) return fail("사냥 규칙을 확인하세요.");
      return startStage(s,act,arg,random,deps,t);
    }
    if (act === "mapStage") return moveStage(s,arg,deps);
    if (act === "mapStart") return start(s,arg,random,deps,t);
    if (act === "heroLevelPick") return pickOutside(s,arg);
    const map = s.mapHunt, stored = map?.run;
    if (!stored || arg?.id !== stored.id) return fail("종료된 지도입니다.");
    const run = arg.fixedFormation === 1 ? deps.rules.holdFormation(stored) : stored;
    let next;
    if (act === "mapRetreat") {
      next = run;
    } else if (act === "mapHeal") {
      if (arg.elapsed !== run.elapsed) return fail("지도 시간이 갱신되었습니다.");
      next = deps.rules.heal(run);
      if (next === run) return fail("지금은 회복약을 쓸 수 없습니다.");
    } else if (act === "mapLevel") {
      if (arg.elapsed !== run.elapsed) return fail("지도 시간이 갱신되었습니다.");
      next = deps.rules.pickLevel(run,arg.choice);
      if (next === run) return fail(arg.choice === "life" && run.version >= deps.rules.pointsVersion && deps.rules.foodHeld(run) ?
        "보급을 받은 뒤 계속하면 체력을 올릴 수 있습니다." : "지금은 고를 수 없는 능력입니다.");
    } else if (act === "mapEvent") {
      if (run.phase !== "event" || arg.event !== run.event)
        return fail("이미 지나온 발견입니다.");
      const foodAvailable = run.event === "food" && deps.foodAvailable(s);
      next = deps.rules.choose(run,arg.choice,foodAvailable);
      if (next === run) return fail("이미 처리했거나 선택할 수 없는 발견입니다.");
      if (run.version < deps.rules.discoveryVersion && arg.choice === "take" && run.event === "food")
        next.foodPaid=foodAvailable;
      if (run.version < deps.rules.discoveryVersion && arg.choice === "take" && run.event === "chest")
        next.chestGold=Math.max(1,Math.round(deps.bladePrizeGold(run.tier,t)*0.25));
      const gold = (next.chestGold ?? 0) - (run.chestGold ?? 0) + (next.supplyGold ?? 0) - (run.supplyGold ?? 0);
      const mapGold = (next.delivery?.budget ?? 0) + (next.chestGold ?? 0) + (next.supplyGold ?? 0);
      if (gold && (!Number.isSafeInteger(s.gold+gold) || !Number.isSafeInteger(mapGold)))
        return fail("골드 보관 한도를 확인하세요.");
      if (next.foodPaid && !run.foodPaid) {
        s.hunting.exploration.found++;
        s.hunting.free++;
        if (s.hunting.free === deps.foodCap) s.hunting.rechargeAt = null;
      }
      s.gold+=gold;
    } else {
      if (arg.elapsed !== run.elapsed || !positive(arg.ms) || arg.ms > 1000) return fail("지도 시간이 갱신되었습니다.");
      const reducedAttack = arg.testAttackReduced === true && !run.firstJourney && run.version >= deps.rules.stageVersion;
      next = deps.rules.step(run,arg.ms,reducedAttack);
      if (next === run) return fail(run.phase === "level" ? "능력을 고른 뒤 사냥을 이어가세요." : "발견을 마친 뒤 사냥을 이어가세요.");
    }
    if (run.firstJourney) return journeyStep(s,act,map,run,next,deps);
    if (run.version >= deps.rules.stageVersion) return stageStep(s,act,map,run,next,t,random,deps);
    // Refuse before equipment, progression, wallet or food commits on any new kill.
    if(act==="mapStep"){
      const deaths=next.hits.filter(h=>h.side==="player" && h.defeated);
      let incoming=0;
      if(run.delivery?.version>=2)incoming=deaths.reduce((sum,h)=>sum+run.delivery.goldById[h.enemyId],0);
      else if(run.delivery)incoming=delivery.portion(run.delivery.budget,delivery.count(next)-run.delivery.startCount,63-run.delivery.startCount)-run.delivery.paid;
      if(!Number.isSafeInteger(s.gold+incoming))return fail("골드 보관 한도로 사냥을 멈췄습니다.");
    }
    // A running v3.0 save has deterministic rolls but no inventory receipts yet.
    // Catch it up only after validating the command, including immediate retreat.
    const first = run.pickups?.length ?? 0;
    const drops = next.loot.slice(first);
    let pickups = [];
    if (drops.length) {
      deps.ensureWallet(s);
      pickups = drops.map(drop => deps.rewards.pickup(s,next,drop,random));
    }
    next.pickups = (run.pickups || []).concat(pickups.map((item,i) => deps.rewards.sealPickup(item,drops[i])));
    // Only newly confirmed kills publish effects. Catch-up equipment from old saves
    // remains owned, but must never appear to drop from a different living monster.
    const ledger={...(run.delivery || delivery.create(run,deps.bladePrizeGold(run.tier,t)))};
    if(ledger.version>=2)ledger.paidIds=[...ledger.paidIds];
    next.delivery=ledger;
    s.lootDelivery={version:Math.max(s.lootDelivery?.version||1,ledger.version)};
    const mapDrops=[];
    if(act==="mapStep") {
      const deaths=next.hits.filter(h=>h.side==="player" && h.defeated);
      for(const [index,h] of deaths.entries()) {
        const k=delivery.count(run)-ledger.startCount+index+1;
        const amount=delivery.payment({...run,delivery:ledger},h.enemyId,k);
        const items=[{type:"gold",rarity:"normal",name:"골드",count:amount,icon:"coins"}];
        ledger.paid+=amount;s.gold+=amount;
        if(ledger.version>=2)ledger.paidIds.push(h.enemyId);
        if(Number.isInteger(h.lootIndex))items.push(pickups[h.lootIndex-first]);
        if(ledger.emberN && !ledger.emberPaid && ledger.startCount+k===ledger.emberAt) {
          // v3.4 §9.2: the guarantee map pays the fitted ember (kind chosen when it is used), never a counted ember 1.
          const wallet=deps.ensureWallet(s);
          if(ledger.emberFit===1)wallet.fit=1;
          else wallet.counts[ledger.emberN-1]++;
          ledger.emberPaid=true;items.push(deps.rewards.ember(ledger.emberN));
        }
        mapDrops.push({mapId:next.id,enemyId:h.enemyId,at:h.at,cell:h.cell,
          kind:h.enemyKind,grade:h.enemyGrade,items});
      }
    }
    s.instantHuntLoot ??= {version:1};
    const signals = act === "mapStep" ? {mapId:next.id,mapHits:next.hits,...(next.heals?.length?{mapHeals:next.heals}:{}),
      ...(next.levelFill?{mapLevelFill:next.levelFill}:{})} :
      act === "mapHeal" ? {mapId:next.id,mapHeals:next.heals} : {};
    if (act === "mapRetreat" || next.phase === "won" || next.phase === "lost") {
      const result=finish(s,map,next,act === "mapRetreat",t,random,deps);
      if(mapDrops.length)mapDrops.at(-1).items.push(...result.clearPickups);
      delete result.clearPickups;
      return {...result,mapPickups:pickups,mapDrops,...signals};
    }
    map.run = next;
    syncLevel(s, next, deps.rules);
    return {ok:true,message:"",mapPickups:pickups,mapDrops,...signals};
  }
  return {actions,status,perform,neverHeldEmber,stageOf,gauge,result};
})();
if (typeof module !== "undefined") module.exports = MapExpedition;
