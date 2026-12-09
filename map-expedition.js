"use strict";
// Each command runs under the UI's save lock. A kill and its inventory receipt
// commit together; the immutable equipment snapshot still governs this fight.
const MapExpedition = (() => {
  const delivery = typeof module !== "undefined" ? require("./loot-delivery.js") : LootDelivery;
  const bag = typeof module !== "undefined" ? require("./hunt-bag.js") : HuntBag;
  const heroLevel = typeof module !== "undefined" ? require("./hero-level.js") : HeroLevel;
  const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  const actions = ["mapStart","mapFirstBoss","mapStep","mapEvent","mapRetreat","mapHeal","mapLevel","heroLevelPick"];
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
    const pending=j.resumeBoss, mode=button||pending?"boss":"field";
    const level=s.heroLevel??heroLevel.fresh(), id=w.id+"-"+arg.serial;
    const opts={armorRule:2,heroLevel:heroLevel.BASE}, hero=deps.snapshot(s,opts);
    // docs/first-journey-craft/plan.md §6.2: the boss is fitted to this hero and to the same hero without the first-ember
    // line (the button and a boss carried over from the old forest alike, PD §15-5).
    const journeyBoss=mode==="boss" ? deps.rules.fitJourneyBoss(hero,deps.snapshot(journey.withoutCraft(s),opts),
      level,deps.rules.pointsVersion,journey.bossFit,journey.crafted(s)) : undefined;
    const run=deps.rules.create(1,hero,pending?.seed??(Math.floor(random()*4294967296)>>>0),id,
      deps.rules.pointsVersion,{level:level.level,xp:level.xp,counts:level.counts},
      {firstJourney:mode,bossSet:"rally",...(journeyBoss?{journeyBoss}:{})});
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
      if (journey.active(s) && !j.wins) j.gauge=Math.min(journey.gaugeMax,j.gauge+kills);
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
      journey.queueNotice(j,"bossWon");
    }
    // A lost boss fight keeps how much of the elder was left (plan §10.1): the result draws `고목왕 체력 n%` from it.
    const elder=!field && lost && !retreat ? next.enemies.find(e=>e.grade==="boss") : null;
    map.last={id:next.id,tier:1,firstJourney:next.firstJourney,won,retreated:retreat,elapsed:next.elapsed,
      kills:next.kills,bossWins:next.bossWins,previousBest:null,gold:next.delivery.paid,gear:[],
      pathDistance:deps.rules.approach(next).distance,...(elder?{boss:{hp:elder.hp,maxHp:elder.maxHp}}:{})};
    return {...result,kind:won?"win":"loss",
      message:won?"고목왕 토벌":retreat?"사냥터에서 철수했습니다.":"사냥에서 패배했습니다."};
  }
  function start(s, arg, random, deps, t) {
    const map = status(s), w = s.hunting, tier = arg?.tier;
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
    const graduate = s.firstJourney?.version === 2 && s.firstJourney.forest === 2;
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
      next = deps.rules.step(run,arg.ms);
      if (next === run) return fail(run.phase === "level" ? "능력을 고른 뒤 사냥을 이어가세요." : "발견을 마친 뒤 사냥을 이어가세요.");
    }
    if (run.firstJourney) return journeyStep(s,act,map,run,next,deps);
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
    next.pickups = (run.pickups || []).concat(pickups);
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
        if(Number.isInteger(h.lootIndex))items.push(next.pickups[h.lootIndex]);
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
  return {actions,status,perform,neverHeldEmber};
})();
if (typeof module !== "undefined") module.exports = MapExpedition;
