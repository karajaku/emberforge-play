"use strict";
// Each command runs under the UI's save lock. The active run owns its seed,
// equipment and pending drops until a single terminal command settles them.
const MapExpedition = (() => {
  const actions = ["mapStart","mapStep","mapEvent","mapRetreat"];
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const fail = message => ({ok:false,message});
  function status(s) {
    if (s.mapHunt) return s.mapHunt;
    const highest = Math.max(0, s.bladeForge?.cleared || 0, s.huntBest || 0);
    return {version:1,highest,tickets:0,best:{},run:null,last:null};
  }
  function start(s, arg, random, deps) {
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
    const run = deps.rules.create(tier, deps.snapshot(s), Math.floor(random()*4294967296) >>> 0, id);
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
    if (paid) map.tickets--;
    map.run = run;
    s.mapHunt = map;
    return {ok:true,message:""};
  }
  function finish(s, map, run, retreat, t, random, deps) {
    const won = run.phase === "won" && !retreat;
    const previousBest = map.best[run.tier] ?? null;
    let reward = {gold:0,gear:[]};
    if (won) {
      reward = deps.rewards.credit(s,run,random,t,deps);
      if (run.tier > map.highest) {
        map.highest = run.tier;
        map.tickets = 1;
      } else if (run.tier === map.highest && map.tickets < Number.MAX_SAFE_INTEGER) map.tickets++;
      map.best[run.tier] = Math.min(previousBest ?? Infinity,run.elapsed);
    }
    map.last = {id:run.id,tier:run.tier,won,retreated:retreat,elapsed:run.elapsed,kills:run.kills,
      bossWins:run.bossWins,previousBest,...reward};
    map.run = null;
    return {ok:true,message:won ? "지도 완주 · "+run.tier+"단계" : retreat ? "지도에서 철수했습니다." : "지도 사냥 패배",
      kind:won ? "win" : "loss"};
  }
  function perform(s, act, arg, t, random, deps) {
    if (act === "mapStart") return start(s,arg,random,deps);
    const map = s.mapHunt, run = map?.run;
    if (!run || arg?.id !== run.id) return fail("종료된 지도입니다.");
    if (act === "mapRetreat") return finish(s,map,run,true,t,random,deps);
    let next;
    if (act === "mapEvent") {
      if (run.phase !== "event" || arg.event !== run.event || !["take","pass"].includes(arg.choice))
        return fail("이미 지나온 발견입니다.");
      next = deps.rules.choose(run,arg.choice);
      if (arg.choice === "take" && run.event === "food" && deps.foodAvailable(s)) {
        s.hunting.exploration.found++;
        s.hunting.free++;
        if (s.hunting.free === deps.foodCap) s.hunting.rechargeAt = null;
      }
      if (arg.choice === "take" && run.event === "chest") s.gold += Math.max(1,Math.round(deps.bladePrizeGold(run.tier,t)*0.25));
    } else {
      if (arg.elapsed !== run.elapsed || !positive(arg.ms) || arg.ms > 1000) return fail("지도 시간이 갱신되었습니다.");
      next = deps.rules.step(run,arg.ms);
    }
    if (next.phase === "won" || next.phase === "lost") return finish(s,map,next,false,t,random,deps);
    map.run = next;
    return {ok:true,message:""};
  }
  return {actions,status,perform};
})();
if (typeof module !== "undefined") module.exports = MapExpedition;
