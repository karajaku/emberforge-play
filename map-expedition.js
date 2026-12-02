"use strict";
// Each command runs under the UI's save lock. A kill and its inventory receipt
// commit together; the immutable equipment snapshot still governs this fight.
const MapExpedition = (() => {
  const delivery = typeof module !== "undefined" ? require("./loot-delivery.js") : LootDelivery;
  const bag = typeof module !== "undefined" ? require("./hunt-bag.js") : HuntBag;
  const actions = ["mapStart","mapStep","mapEvent","mapRetreat","mapHeal"];
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const fail = message => ({ok:false,message});
  function status(s) {
    if (s.mapHunt) return s.mapHunt;
    const highest = Math.max(0, s.bladeForge?.cleared || 0, s.huntBest || 0);
    return {version:1,highest,tickets:0,best:{},run:null,last:null};
  }
  function start(s, arg, random, deps, t) {
    const map = status(s), w = s.hunting, tier = arg?.tier;
    if (s.hunt || s.artisanCache?.status === "pending" ||
      s.chests.some(c => c.source === "forest" && c.id === s.lastHunt?.chestId))
      return fail("이전 사냥을 먼저 정산하세요.");
    if (map.run || !positive(arg?.serial) || arg.serial !== w.serial + 1)
      return fail("현재 지도 상태를 다시 확인하세요.");
    if (!positive(tier) || tier > Math.max(1,map.highest + 1)) return fail("아직 열리지 않은 지도입니다.");
    const paid = tier > 1 && tier > map.highest;
    if (paid && !map.tickets) return fail("최고 단계를 완주해 다음 지도를 획득하세요.");
    if (w.free + w.purchased < 1) return fail("입장하려면 식량 1개가 필요합니다.");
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
    const version = arg.unitRules === 1 ? deps.rules.unitVersion : arg.threatRules === 1 ? deps.rules.threatVersion : arg.earlyDamageRules === 1 ? deps.rules.earlyDamageVersion : arg.fixedFormation === 1 ? deps.rules.fixedFormationVersion :
      arg.finds === 2 ? deps.rules.discoveryRewardVersion :
      arg.finds === 1 ? deps.rules.discoveryVersion : deps.rules.currentVersion;
    const run = deps.rules.create(tier, deps.snapshot(s), Math.floor(random()*4294967296) >>> 0, id, version);
    let rewardLedger;
    try{rewardLedger=delivery.create(run,deps.bladePrizeGold(tier,t),arg.goldRules===1?{goldRules:1,multiplier:deps.goldMultiplier(t)}:undefined);}
    catch{return fail("골드 보상 범위를 확인하세요. 입장 자원은 소모하지 않았습니다.");}
    const source = w.free ? "free" : "purchased";
    const ledger = w.exploration ?? deps.exploration.freshLedger();
    if (!deps.exploration.validLedger(ledger) || ledger.consumed >= Number.MAX_SAFE_INTEGER)
      return fail("식량 원장을 확인하세요.");
    ledger.consumed++;
    w.exploration = ledger;
    w[source]--;
    if (w.free < deps.foodCap) w.rechargeAt ??= w.observedAt;
    w.serial = arg.serial;
    w.lastStart = {request:w.serial,id,rank:tier,source};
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
    map.version = run.version;
    map.run = run;
    s.mapHunt = map;
    return {ok:true,message:""};
  }
  function finish(s, map, run, retreat, t, random, deps) {
    const won = run.phase === "won" && !retreat;
    const previousBest = map.best[run.tier] ?? null;
    let reward = {gold:run.delivery?.paid || 0,...deps.rewards.summary(run.pickups),embers:run.delivery?.emberPaid?[run.delivery.emberN]:[]};
    if (won) {
      reward = deps.rewards.credit(s,run,random,t,deps);
      if (run.tier > map.highest) {
        map.highest = run.tier;
        map.tickets = 1;
      } else if (run.tier === map.highest && map.tickets < Number.MAX_SAFE_INTEGER) map.tickets++;
      map.best[run.tier] = Math.min(previousBest ?? Infinity,run.elapsed);
    }
    const {clearPickups=[],...receipt}=reward;
    // Old maps remember taking the chest, but not its live-event payout.
    const chestGold=run.chestGold ?? (run.chests ? undefined : 0);
    map.last = {id:run.id,tier:run.tier,won,retreated:retreat,elapsed:run.elapsed,kills:run.kills,
      ...(deps.rules.hasFixedFormation(run)?{pathDistance:deps.rules.approach(run).distance}:{}),
      ...(chestGold===undefined?{}:{chestGold}),
      ...(run.supplyGold===undefined?{}:{supplyGold:run.supplyGold}),
      bossWins:run.bossWins,previousBest,...receipt,bagItems:bag.mapItems(run,clearPickups),
      ...(run.delivery?.version===2?{goldPolicy:2}:{}),
      ...(run.supplies && run.foodPaid===undefined ? {bagPartial:true} : {})};
    map.run = null;
    return {ok:true,message:won ? "지도 완주 · "+run.tier+"단계" : retreat ? "지도에서 철수했습니다." : "지도 사냥 패배",
      kind:won ? "win" : "loss",clearPickups};
  }
  function perform(s, act, arg, t, random, deps) {
    if (act === "mapStart") return start(s,arg,random,deps,t);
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
      if (next === run) return fail("발견을 마친 뒤 사냥을 이어가세요.");
    }
    // Refuse before equipment, progression, wallet or food commits on any new kill.
    if(act==="mapStep"){
      const deaths=next.hits.filter(h=>h.side==="player" && h.defeated);
      let incoming=0;
      if(run.delivery?.version===2)incoming=deaths.reduce((sum,h)=>sum+run.delivery.goldById[h.enemyId],0);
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
    if(ledger.version===2)ledger.paidIds=[...ledger.paidIds];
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
        if(ledger.version===2)ledger.paidIds.push(h.enemyId);
        if(Number.isInteger(h.lootIndex))items.push(next.pickups[h.lootIndex]);
        if(ledger.emberN && !ledger.emberPaid && ledger.startCount+k===ledger.emberAt) {
          deps.ensureWallet(s).counts[ledger.emberN-1]++;
          ledger.emberPaid=true;items.push(deps.rewards.ember(ledger.emberN));
        }
        mapDrops.push({mapId:next.id,enemyId:h.enemyId,at:h.at,cell:h.cell,
          kind:h.enemyKind,grade:h.enemyGrade,items});
      }
    }
    s.instantHuntLoot ??= {version:1};
    const signals = act === "mapStep" ? {mapId:next.id,mapHits:next.hits,...(next.heals?.length?{mapHeals:next.heals}:{})} :
      act === "mapHeal" ? {mapId:next.id,mapHeals:next.heals} : {};
    if (act === "mapRetreat" || next.phase === "won" || next.phase === "lost") {
      const result=finish(s,map,next,act === "mapRetreat",t,random,deps);
      if(mapDrops.length)mapDrops.at(-1).items.push(...result.clearPickups);
      delete result.clearPickups;
      return {...result,mapPickups:pickups,mapDrops,...signals};
    }
    map.run = next;
    return {ok:true,message:"",mapPickups:pickups,mapDrops,...signals};
  }
  return {actions,status,perform};
})();
if (typeof module !== "undefined") module.exports = MapExpedition;
