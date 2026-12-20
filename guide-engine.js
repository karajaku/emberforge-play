"use strict";

// GA1 guide engine (docs/tutorial-growth/guide-board-apply/plan.md §4, §5). The guides are the board's data
// (guide-data.js); this file holds only the materials: what counts as one step of an objective, how a reward kind is
// put into the save, and which controls a hand may point at. No guide's order, number or text is written here, and no
// word the screen shows: every word comes from the data.
//   s.guideRun = {version, at:{id, n}|null, done:[guide id…], paid:["guide id@n"…], gear:{weapon?, armor?}}
// at: the current guide and its progress. done: guides finished and paid. paid: mid-way grants handed over.
// gear: the id of the piece a guide last put on a rack, by slot (only the hand reads it).
const GuideEngine = (() => {
  const node = typeof module !== "undefined";
  const blades = node ? require("./blade-rules.js") : BladeRules;
  const diamond = node ? require("./diamond.js") : Diamond;
  const diamondReward = Object.freeze({type:"다이아", pay:"diamond", amount:diamond.guideRewardRange, icon:"assets/draw/diamond-96.png"});
  // The check tool writes guide-data.js through this engine's materials, so a missing file reads as "no guide".
  const shipped = node ? (() => { try { return require("./guide-data.js"); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; return null; } })() : GuideData;

  // ---------- materials (plan §4.1): the one list the check tool and the board read ----------
  // objectives: key and first name as on the board (tools/ui-board/board.js GOBJECTIVES). kind event: counted while the
  // guide is current. kind state: met by what the save holds now (a total of 2 or more counts the events instead).
  // ready false: listed, not counted by the game yet (plan §12).
  const materials = Object.freeze({
    objectives: Object.freeze([
      {key:"kill", name:"적 처치", total:3, kind:"event", settings:["stage"], ready:true},
      {key:"bossChallenge", name:"보스 도전", total:1, kind:"event", prep:"gauge", ready:true},
      {key:"bossWin", name:"보스 승리", total:1, kind:"state", ready:true},
      {key:"equip", name:"아이템 장착", total:1, kind:"state", target:true, ready:true},
      {key:"enhance", name:"장비 강화", total:1, kind:"event", target:true, ready:true},
      {key:"train", name:"수련", total:1, kind:"event", ready:true},
      {key:"craft", name:"세공", total:1, kind:"event", target:true, ready:false},
      {key:"skillEquip", name:"기술 장착", total:1, kind:"event", ready:false},
      {key:"draw", name:"뽑기", total:1, kind:"event", ready:false},
      {key:"salvage", name:"장비 분해", total:1, kind:"event", ready:true},
      {key:"awaken", name:"각성", total:1, kind:"event", prep:"stones", target:true, settings:["later"], ready:true},
      {key:"inspect", name:"콘텐츠 확인", kind:"event", ready:false},
    ].map(Object.freeze)),
    // Target slots a guide can name, and the reward kinds a guide can pay (a reward's type, or its slot).
    slots: Object.freeze(["weapon", "armor"]),
    rewards: Object.freeze([
      {type:"골드", pay:"gold"},
      diamondReward,
      {type:"무기", pay:"gear", slot:"weapon"},
      {type:"흉갑", pay:"gear", slot:"armor"},
    ].map(Object.freeze)),
    // GT1 (docs/growth-tab/plan.md §6.4): the bottom menu's growth cell and the growth panel's training card, gear tab
    // and enhance button. Where each stands on the screen is the view's (first-forest-view.js engineTarget).
    controls: Object.freeze(["tab.bag", "tab.forge", "tab.world", "bag.item", "sheet.equip", "bag.cleanup", "sheet.awaken", "boss.button", "card",
      "tab.growth", "growth.train", "growth.gear", "growth.enhance"]),
    settings: Object.freeze({pay:Object.freeze(["guide", "show"]), stuck:Object.freeze(["wait", "give", "skip"]),
      offClaims:Object.freeze(["auto", "hold"])}),
    // docs/awaken-early/plan.md §3.8: what a guide stands after (its `after`), and what passes it without its rewards
    // (its `passIf`, any one of them). The rules answer each by its key (deps.met).
    waits: Object.freeze([{key:"firstEmber", name:"첫불씨를 새긴 뒤 (새길 첫불씨가 없으면 바로)"}].map(Object.freeze)),
    passes: Object.freeze([{key:"awakened", name:"이미 각성한 적이 있음"}, {key:"stones", name:"첫 각성 비용이 이미 있음"}].map(Object.freeze)),
    // The save's own bounds (plan §5.1): the format's, not the data's current values.
    idPattern: "^[A-Za-z0-9_.-]{1,64}$",
  });
  const ID = new RegExp(materials.idPattern);
  const objectiveOf = key => materials.objectives.find(row => row.key === key);
  const object = v => !!v && typeof v === "object" && !Array.isArray(v);
  const highest = s => (Number.isInteger(s.mapHunt?.highest) ? s.mapHunt.highest : 0);

  const defaultPay = (reward, claim) => claim || reward?.type === diamondReward.type ? "guide" : "show";

  // ---------- reading the data (plan §8.3, the game's column: a value the tool would refuse is read safely) ----------
  function compile(data) {
    const p = object(data?.params) ? data.params : {}, defs = Array.isArray(data?.definitions) ? data.definitions : [];
    const range = (key, part) => { const r = defs.find(row => row.key === key)?.range; return part !== undefined && object(r) ? r[part] : r; };
    const whole = (n, r) => Number.isInteger(n) && Array.isArray(r) && n >= r[0] && n <= r[1];
    const word = v => (typeof v === "string" && whole(v.length, range("words")) ? v : "");
    const stageOf = v => (whole(v, range("stage")) ? v : null);
    const rewardOf = (r, pay) => {
      const kind = materials.rewards.find(k => k.type === r?.type) ?? materials.rewards.find(k => k.slot && k.slot === r?.slot);
      const payable = !!kind && whole(r.amount, kind.amount ?? range("guides[].rewards[].amount", kind.type));
      return {type:String(r?.type ?? ""), amount:Number.isInteger(r?.amount) ? r.amount : 0, icon:typeof r?.icon === "string" ? r.icon : "",
        pay:pay === "guide" && payable ? "guide" : "show", kind:kind?.pay ?? "", slot:kind?.slot ?? "", stage:stageOf(r?.stage)};
    };
    const guides = [], seen = new Set();
    const list = Array.isArray(p.guides) ? p.guides.slice(0, range("guides")?.[1] ?? 0) : [];
    for (const g of list) {
      if (!object(g) || typeof g.id !== "string" || !ID.test(g.id) || seen.has(g.id)) continue;
      const goal = object(g.objective) ? g.objective : null, row = goal ? objectiveOf(goal.action) : null;
      // An objective the game cannot count, a total out of range or a target the game does not have: the guide is left out.
      if (goal && (!row || !row.ready || !whole(goal.total, range("guides[].objective.total")))) continue;
      const target = goal?.target;
      if (target !== undefined && target !== null && (!row.target || target.type !== "slot" || !materials.slots.includes(target.slot))) continue;
      seen.add(g.id);
      const claim = g.claim === true, total = goal ? goal.total : 0;
      const counted = !!row && (row.kind === "event" || total > 1);
      const rewards = (Array.isArray(g.rewards) ? g.rewards : []).map(r =>
        rewardOf(r, materials.settings.pay.includes(r?.pay) ? r.pay : defaultPay(r, claim)));
      // A mid-way grant belongs to a counted objective and to a step the guide reaches.
      const grants = !counted ? [] : (Array.isArray(g.grants) ? g.grants : [])
        .filter(grant => object(grant) && whole(grant.at, [1, total]) && Array.isArray(grant.rewards))
        .map(grant => ({at:grant.at, receipt:whole(grant.receipt,[1,9999]) ? grant.receipt : grant.at,
          rewards:grant.rewards.map(r => rewardOf(r, "guide")).filter(r => r.pay === "guide")}))
        .filter(grant => grant.rewards.length);
      const steps = (Array.isArray(g.steps) ? g.steps : []).map(step => {
        const spot = object(p.targets) ? p.targets[step?.target] : null;
        return {target:String(step?.target ?? ""), control:materials.controls.includes(spot?.control) ? spot.control : "",
          bubble:typeof step?.bubble === "string" ? step.bubble : ""};
      }).filter(step => step.control);
      guides.push({id:g.id, title:String(g.title ?? ""), doing:String(g.doing ?? ""), done:String(g.done ?? ""), open:String(g.open ?? ""),
        claim, action:row?.key ?? "", total, counted, label:word(goal?.label) || word(p.objectiveNames?.[row?.key]) || row?.name || "",
        slot:target?.slot ?? "", stage:stageOf(goal?.stage), stuck:materials.settings.stuck.includes(g.stuck) ? g.stuck : materials.settings.stuck[0],
        yield:g.yield === true, after:materials.waits.some(one => one.key === g.after) ? g.after : "",
        passIf:(Array.isArray(g.passIf) ? g.passIf : []).filter(key => materials.passes.some(one => one.key === key)),
        later:g.later === true && !!row?.settings?.includes("later"), rewards, grants, steps});
    }
    const prep = {};
    for (const row of materials.objectives) if (row.prep) prep[row.key] = word(p.words?.prep?.[row.key]);
    return {guides, prep, claimBubble:word(p.words?.claimBubble),
      offClaims:materials.settings.offClaims.includes(p.engine?.offClaims) ? p.engine.offClaims : materials.settings.offClaims[0]};
  }
  let table = compile(shipped);
  // The checks and the measuring tool read another data set through the same engine; load() puts the shipped one back.
  function load(data) { table = compile(data ?? shipped); return table; }

  // ---------- the run ----------
  const fresh = () => ({version:1, at:null, done:[], paid:[], gear:{}});
  const active = s => !!s?.mainEntry && object(s.guideRun);
  const current = s => table.guides.find(g => !s.guideRun.done.includes(g.id) && !diamond.guidePaid(s, "done", g.id)) ?? null;
  const rackOf = (s, slot) => (slot === "weapon" ? s.bladeForge?.items : s.bladeForge?.armors) ?? [];
  const wornOf = (s, slot) => {
    try { const item = slot === "weapon" ? blades.current(s) : blades.currentArmor(s); return item && !item.firstJourneyEmpty ? item : null; }
    catch { return null; }
  };
  const slotsOf = g => (g.slot ? [g.slot] : materials.slots);
  // What the save holds now meets the objective (a state objective asked once; a boss already passed).
  function holds(s, g) {
    if (g.action === "bossChallenge") return highest(s) >= 1;
    if (g.counted) return false;
    if (g.action === "bossWin") return highest(s) >= 1;
    if (g.action === "equip") return slotsOf(g).some(slot => !!wornOf(s, slot));
    return false;
  }
  function progress(s, g) {
    const at = s.guideRun.at, n = at?.id === g.id ? at.n : 0;
    return holds(s, g) ? g.total : Math.min(g.total, n);
  }
  // The piece the hand points at for an equip guide: the one a guide put there, else the first real piece of the slot.
  function wearable(s, g) {
    for (const slot of slotsOf(g)) {
      if (wornOf(s, slot)) continue;
      const rack = rackOf(s, slot).filter(item => !item.firstJourneyEmpty);
      const item = rack.find(one => one.id === s.guideRun.gear[slot]) ?? rack[0];
      if (item) return {slot, item:item.id};
    }
    return null;
  }
  // What the objective acts on now: {slot, item} of a piece, true (there is something, no one piece to name) or null.
  // deps.able(s, action, slot): the rules' own answer for taking gear apart and for awakening.
  const needsGear = ["equip", "salvage", "awaken"];
  const subject = (s, g, deps) => g.action === "equip" ? wearable(s, g) : deps.able ? deps.able(s, g.action, g.slot) : null;
  // What the guide stands after has not happened yet: no card, and its events are not counted.
  const waiting = (s, g, deps) => !!g.after && !deps.met?.(s, g.after);
  // A guide the player has started is not taken away from them by what its own steps bring in.
  const passes = (s, g, deps) => !!g.passIf.length && !progress(s, g) && g.passIf.some(key => deps.met?.(s, key));
  const payable = g => g.rewards.filter(r => r.pay === "guide");
  const assignsDiamond = id => table.guides.some(g => g.id === id && payable(g).some(r => r.kind === "diamond"));
  const rewardsFor = (s, g) => s.guideRewards?.claimed.includes(g.id) ?
    g.rewards.filter(r => r.pay !== "guide" || r.kind !== "diamond") : g.rewards;
  const dueFor = (s, g) => rewardsFor(s, g).filter(r => r.pay === "guide");
  const amountOf = (rewards, kind) => rewards.reduce((sum, r) => sum + (r.kind === kind ? r.amount : 0), 0);

  // The racks these pieces go to still have their spare slots; a reward waits rather than being taken apart (salvage §6).
  function hasRoom(s, rewards, {deps}) {
    const need = {};
    for (const r of rewards) if (r.kind === "gear") need[r.slot] = (need[r.slot] ?? 0) + r.amount;
    return Object.entries(need).every(([slot, n]) => !deps.room || deps.room(s, slot) >= n);
  }
  // Check the whole payout before changing balances, storage or receipts.
  function payBlock(s, rewards, env, receiptCount = 1) {
    if (!Number.isSafeInteger(s.gold + amountOf(rewards, "gold"))) return "limit";
    if (!hasRoom(s, rewards, env)) return "room";
    return diamond.guideLimit(s, amountOf(rewards, "diamond"), receiptCount);
  }

  function pay(s, rewards, env, out, kind, key) {
    const gems = amountOf(rewards, "diamond");
    if (gems) diamond.creditGuide(s, kind, key, gems);
    for (const r of rewards) {
      if (r.kind === "gold") {
        s.gold += r.amount;
        out.push({type:"gold", rarity:"normal", name:r.type, count:r.amount, icon:"coins"});
      } else if (r.kind === "diamond") {
        out.push({type:"diamond", name:r.type, count:r.amount, icon:"diamond"});
      } else if (r.kind === "gear") {
        // The roll's stage: the reward's own, else the pack the kill fell in, else where the save stands now (plan §4.1).
        // A guide's piece always follows the spare-slot rule, whatever the running map sealed.
        const run = {...(r.stage ? env.deps.conditions(r.stage) : env.run ?? env.deps.conditions(env.deps.stage(s))), salvage:1};
        for (let i = 0; i < r.amount; i++) {
          env.deps.ensureWallet(s);
          s.itemLevelVersion = 1;
          const receipt = {gear:[], overflow:[], clearPickups:[]};
          const item = env.deps.grant(s, run, {type:r.slot}, true, env.random, receipt);
          out.push(...receipt.clearPickups);
          if (item) s.guideRun.gear[r.slot] = item.id; else delete s.guideRun.gear[r.slot];
        }
      }
    }
  }
  // Keep the same receipt when the board moves the grant earlier or later.
  const receiptKey = (g, grant) => g.id + "@" + grant.receipt;
  const grantsDue = (run, g, n) => g.grants.filter(grant => grant.at <= n && !run.paid.includes(receiptKey(g,grant)));
  function payGrants(s, g, grants, env, out) {
    const rewards = grants.flatMap(grant => grant.rewards);
    const receipts = grants.filter(grant => amountOf(grant.rewards, "diamond") > 0).length;
    if (s.guideRun.paid.length + grants.length > 256 || payBlock(s,rewards,env,receipts)) return false;
    for (const grant of grants) {
      const key = receiptKey(g, grant);
      pay(s, grant.rewards, env, out, "grant", key);
      s.guideRun.paid.push(key);
    }
    return true;
  }
  function finish(s, g) {
    const done = s.guideRun.done;
    // The ledger keeps the format's bound: ids no longer in the data go first.
    if (done.length >= 256) s.guideRun.done = done.filter(id => table.guides.some(one => one.id === id));
    s.guideRun.done.push(g.id);
  }
  // Moves the run as far as it goes without a press: latches a met state, pays what is paid by itself, passes guides
  // already met (plan §4.3). Returns what was put into the save, as loot rows. env.auto false: the guide is switched off.
  // fired: the objective an event is about to count. Its guide is neither passed nor skipped before the count: the save
  // already shows what the event did (docs/awaken-early/plan.md §3.8).
  function settle(s, env, fired = "") {
    const out = [];
    if (!active(s)) return out;
    const run = s.guideRun;
    for (let guard = 0; guard <= table.guides.length; guard++) {
      const g = current(s);
      if (!g) { run.at = null; break; }
      if (run.at?.id !== g.id) run.at = {id:g.id, n:0};
      if (holds(s, g)) run.at.n = g.total;
      const dueGrants = grantsDue(run,g,run.at.n);
      if (dueGrants.length && (waiting(s,g,env.deps) || !payGrants(s,g,dueGrants,env,out))) break;
      if (run.at.n < g.total) {
        if (waiting(s, g, env.deps) || g.action && g.action === fired) break;
        if (passes(s, g, env.deps)) { finish(s, g); continue; }
        // Nothing to wear, take apart or awaken and the guide says to pass: it ends without its rewards.
        if (g.stuck === "skip" && needsGear.includes(g.action) && !subject(s, g, env.deps)) { finish(s, g); continue; }
        break;
      }
      const due = dueFor(s, g);
      if (g.claim && due.length && !(env.auto === false && table.offClaims === "auto")) break;
      if (payBlock(s, due, env)) break;
      pay(s, due, env, out, "done", g.id);
      finish(s, g);
    }
    return out;
  }
  // One event of an objective. info: {stage} for a kill, {slot} for an equip, an enhancement or an awakening, {count} when
  // one command did several (gear taken apart together); what goes past the total is not carried to the next guide.
  function event(s, name, info, env) {
    if (!active(s)) return [];
    const out = settle(s, env, name), g = current(s), run = s.guideRun;
    if (g && g.action === name && g.counted && run.at.n < g.total && !waiting(s, g, env.deps) &&
        (g.stage === null || g.stage === info?.stage) && (!g.slot || !info?.slot || g.slot === info.slot)) {
      // A mid-way piece without room waits: the event is not counted until there is a slot.
      const next = Math.min(g.total,run.at.n + (info?.count ?? 1)), due = grantsDue(run,g,next);
      if (due.length && !payGrants(s,g,due,env,out)) return out;
      run.at.n = next;
    }
    out.push(...settle(s, env));
    return out;
  }
  const owns = (s, id) => active(s) && typeof id === "string" && current(s)?.id === id;
  // The press on a finished guide's reward.
  function claim(s, id, env) {
    const g = owns(s, id) ? current(s) : null, due = g ? dueFor(s, g) : [];
    if (!g || !g.claim || !due.length || progress(s, g) < g.total) return {ok:false, reason:"notReady"};
    const reason = payBlock(s, due, env);
    if (reason) return {ok:false, reason};
    const paid = [];
    pay(s, due, env, paid, "done", g.id);
    finish(s, g);
    paid.push(...settle(s, env));
    return {ok:true, id, paid, message:paid.map(item => item.name + (item.count > 1 ? " " + item.count : "")).join(", ")};
  }
  // The guide that may be put off now (the awakening window it opened shows the button): it ends without its rewards.
  const later = s => { const g = active(s) ? current(s) : null; return g?.later && progress(s, g) < g.total ? g.id : ""; };
  function putOff(s, id) {
    if (typeof id !== "string" || !id || later(s) !== id) return {ok:false};
    finish(s, current(s));
    return {ok:true, id};
  }
  // plan §5.4: a guide hands this slot's piece over (a reward it pays or a mid-way grant), so the first boss's gift leaves it out.
  const covers = slot => table.guides.some(g => payable(g).some(r => r.slot === slot) || g.grants.some(grant => grant.rewards.some(r => r.slot === slot)));

  // ---------- the card (plan §4.4): data only, the screen draws it ----------
  // deps.gauge(s): the boss gauge {kills, need} or null. Null too while the guide gives its place to the code's cards:
  // what it stands after has not happened, or (stuck "give") there is nothing to do it with yet.
  function card(s, deps) {
    if (!active(s)) return null;
    const g = current(s);
    if (!g) return null;
    const n = progress(s, g), complete = n >= g.total, due = dueFor(s, g), ready = complete && g.claim && due.length > 0;
    const found = !complete && needsGear.includes(g.action) ? subject(s, g, deps) : null;
    if (!complete && (waiting(s, g, deps) || passes(s, g, deps) || g.stuck === "give" && needsGear.includes(g.action) && !found)) return null;
    let prep = null;
    if (!complete && objectiveOf(g.action)?.prep === "gauge") {
      const gauge = deps.gauge(s);
      if (gauge && gauge.kills < gauge.need) prep = {n:gauge.kills, total:gauge.need, label:table.prep[g.action] || g.label};
    }
    // Too few stones for the piece: the card counts the stones and leads to the cleanup.
    if (found?.short) prep = {n:found.held, total:found.cost, label:table.prep[g.action] || g.label};
    const count = prep ?? (g.action ? {n, total:g.total, label:g.label} : null);
    const fact = count ? (count.label ? count.label + " " : "") + count.n + "/" + count.total : complete && g.done ? g.done : g.doing;
    const target = found?.item && !found.short ? {slot:found.slot, item:found.item} : null;
    // The control that ends the objective is pointed at even when no step names it.
    const closing = found?.short ? "bag.cleanup" : complete || prep ? "" : g.action === "equip" ? "sheet.equip" : g.action === "bossChallenge" ? "boss.button" :
      g.action === "salvage" && found ? "bag.cleanup" : g.action === "awaken" && found ? "sheet.awaken" : "";
    return {id:g.id, title:g.title, fact, claim:g.claim && due.length > 0, ready, action:g.action, progress:count, prep:!!prep,
      yield:g.yield && !!prep, rewards:rewardsFor(s, g).map(({type, amount, icon, pay, slot}) => ({type, amount, icon, pay, slot})),
      slot:g.slot, open:g.open, steps:complete ? [] : g.steps.map(step => ({...step})), closing, target,
      bubble:ready ? table.claimBubble : ""};
  }

  // ---------- save (plan §5) ----------
  // An older main-entry save is carried over once as it is read: no reward is paid back, none is lost.
  function adopt(s) {
    const run = fresh(), entry = s.mainEntry ?? {}, ids = table.guides.map(g => g.id);
    if (highest(s) >= 1) run.done = ids;
    else {
      const adoption = shipped.params.adoption;
      if (Object.hasOwn(entry,"weapon")) run.done = [...adoption.weaponDone];
      if (Object.hasOwn(entry,"armor")) {
        const guide = table.guides.find(g => g.id === adoption.armorGrant);
        const grants = guide?.grants.filter(grant => grant.rewards.some(r => r.slot === "armor")) ?? [];
        run.paid = [...new Set([adoption.armorAt,...grants.map(grant => grant.receipt)])].map(at => adoption.armorGrant + "@" + at);
      }
    }
    s.guideRun = run;
    return run;
  }
  // "ok", "future" (a newer build's save) or "corrupt". Never reads the data: retuning a guide breaks no save.
  function check(s) {
    const run = s.guideRun;
    if (run === undefined) return "ok";
    if (run?.version > 1) return "future";
    const keys = (v, n) => object(v) && Object.keys(v).length === n;
    const ledger = (list, pattern) => Array.isArray(list) && list.length <= 256 &&
      list.every(id => typeof id === "string" && pattern.test(id)) && new Set(list).size === list.length;
    if (!keys(run, 5) || run.version !== 1 || !object(s.mainEntry) ||
        !(run.at === null || (keys(run.at, 2) && typeof run.at.id === "string" && ID.test(run.at.id) &&
          Number.isInteger(run.at.n) && run.at.n >= 0 && run.at.n <= 9999)) ||
        !ledger(run.done, ID) || !ledger(run.paid, /^[A-Za-z0-9_.-]{1,64}@[1-9]\d{0,3}$/) || !object(run.gear) ||
        Object.entries(run.gear).some(([slot, id]) => !materials.slots.includes(slot) || typeof id !== "string" ||
          !(slot === "weapon" ? /^b[1-9]\d*$/ : /^a[1-9]\d*$/).test(id))) return "corrupt";
    return "ok";
  }
  return {materials, defaultPay, load, fresh, active, settle, event, owns, assignsDiamond, claim, later, putOff, covers, card, adopt, check,
    get guides() { return table.guides; }, get data() { return shipped; }};
})();

if (typeof module !== "undefined") module.exports = GuideEngine;
