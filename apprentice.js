"use strict";

// OB1 chapter guide (docs/onboarding-story/plan.md §5~§6, §11, §13). Read-only over the save: it names the
// next goal and the control that performs it, and never performs an action. Chapters are data; the engine
// reads the small predicate vocabulary below so later chapters only add content.
const Apprentice = (() => {
  const T = typeof module !== "undefined" ? require("./tutorial-modules.js") : TutorialModules;
  const G = () => (typeof Game !== "undefined" ? Game : require("./game.js"));
  const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
  // The rack and the starter chest are created lazily by the game on first access. Reading must not
  // write the save, so an unmaterialized save is read through a shallow copy that the game fills in.
  function view(s) {
    if (s.bladeForge?.armors && s.bladeForge.outfit) return s;
    const v = { ...s, bladeForge: s.bladeForge ? { ...s.bladeForge } : s.bladeForge, hunt: s.hunt ? { ...s.hunt } : s.hunt };
    safe(() => { G().blades.state(v); G().blades.armors(v); G().outfit.state(v); }, null);
    return v;
  }

  // ---------- progress values ----------
  const map = s => s.mapHunt || {};
  const highest = s => Math.max(0, map(s).highest || 0, s.huntBest || 0, s.bladeForge?.cleared || 0);
  const seen = s => (Array.isArray(s.apprentice?.seen) ? s.apprentice.seen : []);
  function entered(s, n) {
    const m = map(s);
    if (highest(s) >= n || (m.run && m.run.tier >= n) || (m.last && m.last.tier >= n)) return true;
    if (Object.keys(m.best || {}).some(k => Number(k) >= n)) return true;
    if (n === 1) return !!(m.last || m.run || s.huntBest > 0);
    return n === 2 && seen(s).includes("c1.entered");
  }
  const inRun = s => !!map(s).run;
  // Auto hunt (tutorial-guide plan-C §3.1): a map is almost always running, so the preparation goals wait for the first
  // result only, not for the map to stop. Gear changed during a map counts from the next one.
  const firstMapEnded = s => !!map(s).last || highest(s) >= 1;
  const levelPhase = s => map(s).run?.phase === "level";
  // LP1 §6.4: the points left (views.js heroPointsLeft: the run's in a map, else the save's).
  const points = s => safe(() => heroPointsLeft(s), s.heroLevel?.pending || 0);
  const levelCounts = s => {
    const c = s.heroLevel?.counts || {};
    let n = (c.attack || 0) + (c.life || 0) + (c.guard || 0);
    const run = map(s).run;
    if (run) n += safe(() => { const lv = G().mapRules.levelOf(run).counts; return lv.attack + lv.life + lv.guard; }, 0);
    return n;
  };
  const wallet = s => s.affixWallet || null;
  const embers = s => (wallet(s)?.counts || []).reduce((a, b) => a + (b || 0), 0);
  // OB1-B v3.4 §9.2: the fitted ember of the guarantee map (affixWallet.fit 1 held, 2 used) is an ember too.
  const hasEmber = s => embers(s) > 0 || !!wallet(s)?.pending || (wallet(s)?.claimed || []).length > 0 || (wallet(s)?.revision || 0) > 0 ||
    wallet(s)?.fit !== undefined;
  // A card offer is part of the craft: it counts once the card is chosen (no pending offer left).
  const crafted = s => (wallet(s)?.revision || 0) > 0 && !wallet(s)?.pending;
  const blade = s => safe(() => G().blades.current(s), null);
  // The first journey's empty armour slot is no chest (docs/first-journey-craft/plan.md §8.2): nothing is worn there.
  const chest = s => safe(() => { const a = G().blades.currentArmor(s); return a?.firstJourneyEmpty ? null : a; }, null);
  const rallyOpen = s => map(s).firstFall?.bossWins === 2 && (map(s).highest || 0) < 1;
  const usableEmber = (s, item, fit) => !!item && safe(() => !(fit ? G().affixQuote(s, item.id, undefined, 1) : G().affixQuote(s, item.id, 1)).reason, false);
  // The first-craft target: the worn blade, else the worn chest. Ember 1 only adds a line to a normal item; the fitted
  // ember (v3.4 §9.2) also takes a one-line magic item (as ember 2), so a magic drop worn first still leaves a craft.
  function emberTarget(s) {
    if (wallet(s)?.pending) return null;
    const one = (wallet(s)?.counts || [])[0] > 0, fit = wallet(s)?.fit === 1;
    if (!one && !fit) return null;
    for (const [slot, item] of [["weapon", blade(s)], ["chest", chest(s)]])
      if ((one && usableEmber(s, item)) || (fit && usableEmber(s, item, true))) return {slot, item};
    return null;
  }
  // The strongest wearable upgrade among blades and chests: the largest positive comparison score — among those that do
  // not lower the profile's combat power when worn (docs/profile/plan.md §4.5.1: the card never sends the chip down).
  // The power now unknown (null): the score alone decides, as before the profile (§4.8 condition 3).
  const wornPower = (s, patch) => safe(() => G().profilePower({...s, bladeForge: {...s.bladeForge, ...patch}}).power, null);
  function better(s) {
    const rack = s.bladeForge;
    if (!rack) return null;
    const found = [];
    const consider = (items, type, slot, worn, field) => {
      for (const item of items || []) {
        if (item.id === worn?.id) continue;
        const q = safe(() => G().forgeItems.quote(s, item.id), null);
        if (!q || q.equipBlocked) continue;
        const c = safe(() => G().compareGear(s, item, type), null);
        const delta = worn ? (c ? c.delta : 0) : (c ? Math.max(1, c.score) : 1);
        if (delta > 0) found.push({item, type, slot, delta, from: worn ? c.currentScore : 0, to: c ? c.score : 0, patch: {[field]: item.id}});
      }
    };
    consider(rack.items, "blade", "weapon", blade(s), "equipped");
    consider(rack.armors, "chest", "chest", chest(s), "armorEquipped");
    found.sort((a, b) => b.delta - a.delta);
    let best = null;
    if (found.length) {
      const now = wornPower(s, {});
      // The five largest scores only: a card draw asks twice, and a full rack would build 80 heroes (measured 3.6 ms on the
      // development PC; a phone is slower). A sixth candidate that would pass waits until one above it is worn or sold.
      for (const one of found.slice(0, 5)) {
        const next = now === null ? null : wornPower(s, one.patch);
        if (now === null || (next !== null && next >= now)) { const {patch, ...rest} = one; best = rest; break; }
      }
    }
    return best;
  }
  const enhanced = (s, slot, n) => ((slot === "weapon" ? blade(s) : chest(s))?.level || 0) >= n;
  const riskOf = item => !!item && safe(() => G().blades.dropRate(item) > 0 || G().blades.destroyRate(item) > 0, false);
  const costOf = item => safe(() => G().blades.cost(item), Infinity);

  const words = {
    entered: (s, n) => entered(s, n), stage: (s, n) => highest(s) >= n, enhanced: (s, slot, n) => enhanced(s, slot, n),
    picked: s => levelCounts(s) > 0, ember: hasEmber, emberUsable: s => !!emberTarget(s) || !!wallet(s)?.pending, crafted, noBetter: s => !better(s),
    wearing: (s, slot) => !!(slot === "weapon" ? blade(s) : chest(s)),
    firstMapEnded, inRun, levelPhase, pickTurn: s => levelPhase(s) || points(s) > 0, rallyOpen, notRally: s => !rallyOpen(s),
    seen: (s, id) => seen(s).includes(id), best: (s, n) => (s.best || 0) >= n, rebirths: (s, n) => (s.rebirths || 0) >= n,
  };
  const holds = (s, [word, ...args]) => !!words[word](s, ...args);

  const chapters = [{
    id:"c1", no:1, title:"돌다리", story:"단이네 숯수레가 다시 돌다리를 건너게 숲길을 연다.",
    goals:T.list.filter(row => row.group === "chapter" && row.goal).map(row => {
      const v = T.state(row.key);
      return {id:row.key, ...row.goal, verb:v.button, verbHunt:v.title, why:v.hint,
        ...(row.states.won ? {whyWon:row.states.won.hint} : {})};
    })
  }];
  const CHAPTER1_FORGE = chapters[0].goals.find(g => g.id === "c1.weapon").done.find(([word]) => word === "enhanced")?.[2];

  const chapter1 = chapters[0];
  const countedGoals = chapter1.goals.filter(g => g.counted);
  const lessons = countedGoals.map(g => [g.id, g.verbHunt && g.target !== "weapon" && g.target !== "chest" ? g.verbHunt : g.verb]);

  // Old lesson flags (deployment, collection) belong to saves already past chapter 1.
  const chapterDone = s => entered(s, 2) || (s.rebirths || 0) > 0 || !!s.apprentice?.deployed || !!s.apprentice?.collected;
  // OB1-B v3.6 §14.1: G6~G9 stay done once done (apprentice.c1Done, kept in ladder order). A goal is done when it is
  // latched or its done check holds now; the guide still names the first goal (ladder order) that is not done.
  const LATCH = ["c1.equip", "c1.craft", "c1.weapon", "c1.chest"];
  const latched = s => (Array.isArray(s.apprentice?.c1Done) ? s.apprentice.c1Done : []);
  const liveDone = (s, g) => g.done.some(c => holds(s, c));
  const goalDone = (s, g) => latched(s).includes(g.id) || liveDone(s, g);
  const goalTurn = (s, g) => g.when.every(c => holds(s, c));

  // ---------- after chapter 1 (plan §13.2, Q1~Q10) ----------
  function afterChapter(s, now) {
    const m = map(s), g = G(), rack = s.bladeForge;
    const rules = {
      "q.hunt":() => s.hunt ? tip("q.hunt","forest",".watch-start") : null,
      "q.order":() => {
        const order = safe(() => g.currentOrder(s), null);
        return order && (s.best || 0) >= order[0] ?
          tip("q.order","forge",'[data-act="order"]', {gold:(order[1] || 0).toLocaleString("ko-KR")}) : null;
      },
      "q.sell":() => {
        const sale = [...(rack?.items || []), ...(rack?.armors || [])].find(item => item.level >= 13 && item.id !== rack.equipped &&
          item.id !== rack.armorEquipped && item.id !== rack.deployed && item.id !== rack.extraDeployed &&
          item.id !== s.hunt?.bladeId && item.id !== s.hunt?.armorId && !item.soulChoice && !item.locked);
        return sale ? tip("q.sell","forge",'[data-forge-preview="sell"]',
          {gold:safe(() => g.saleValue(sale.level),0).toLocaleString("ko-KR")},{item:sale.id}) : null;
      },
      "q.equip":() => {
        const up = better(s);
        return up ? tip("q.equip","bag","",{delta:Math.round(up.delta)},{item:up.item.id,slot:up.slot}) : null;
      },
      "q.craft":() => {
        const fit = wallet(s);
        if (fit?.pending?.fit === 1) return tip("q.craft","forge","[data-ember-card]",{},
          {slot:chest(s)?.id === fit.pending.id ? "chest" : "weapon"},"pending");
        if (fit?.fit !== 1 || fit.pending) return null;
        const slot = [["weapon",blade(s)],["chest",chest(s)]].find(([,item]) => item && usableEmber(s,item,true))?.[0];
        return slot ? tip("q.craft","forge",'[data-home-ember="fit"]',{},{slot}) : null;
      },
      "q.enhance":() => {
        const last = m.last;
        if (!last || last.won || last.retreated || last.tier <= (m.highest || 0)) return null;
        const pieces = [["weapon",blade(s)],["chest",chest(s)]].filter(([,item]) => item).sort((a,b) => a[1].level - b[1].level);
        const [slot,item] = pieces[0] ?? [];
        if (!item || riskOf(item) || (s.gold || 0) < costOf(item) || item.level >= 20) return null;
        return tip("q.enhance","forge",".forge-strike",{slot:slot === "weapon" ? "무기" : "흉갑",level:item.level + 1},{slot});
      },
      "q.level":() => {
        const n = points(s);
        return n > 0 ? tip("q.level","forest","[data-hero-sheet]",{points:n},{press:"sheet"}) : null;
      },
      "q.collect":() => (s.unclaimed || 0) >= 1 && (rack?.deployed || rack?.extraDeployed || s.field?.length) ?
        tip("q.collect","forest",'[data-act="collect"]',{gold:Math.floor(s.unclaimed).toLocaleString("ko-KR")}) : null,
      "q.enter":() => {
        const top = m.highest || 0, open = (m.tickets || 0) > 0 || top < 1;
        return tip("q.enter","forest","",{top,next:top + 1,stage:Math.min(open ? top + 1 : top,61)}, {}, open ? "default" : "noTicket");
      }
    };
    return T.first("after",s, row => rules[row.key]()) ?? rules["q.collect"]() ?? rules["q.enter"]();
  }
  function tip(id, route, selector, facts = {}, extra = {}, variant) {
    const v = T.state(id,variant,facts);
    return {id,verb:v.button,verbHunt:v.title,button:v.title,route,selector,text:v.hint,
      ...(v.fact === undefined ? {} : {fact:v.fact}), ...extra};
  }

  // ---------- chapter 1 targets ----------
  function chapterTip(s, goal, now) {
    const g = G(), cleared = highest(s) >= 1;
    const base = { id: goal.id, verb: goal.verb, verbHunt: goal.verbHunt || goal.verb, button: goal.verbHunt || goal.verb,
      text: cleared && goal.whyWon || goal.why, fact: "", cleared };
    const target = {
      // Auto hunt (2026-12-08): the forest enters and resumes by itself. These goals keep the way to the forest
      // and point at no control there.
      enter: () => ({ route: "forest", selector: "", spots: { forge: '[data-go="forest"]' } }),
      enter2: () => ({ route: "forest", selector: "", spots: { forge: '[data-go="forest"]' }, fact: "2단계 · 지도 1장" }),
      resume: () => ({ route: "forest", selector: "", spots: { forge: '[data-go="forest"]' } }),
      rally: () => ({ route: "forest", selector: "", spots: { forge: '[data-go="forest"]' } }),
      // The bag is where gear is worn (plan-C §3.2: the same walk as the first journey's steps 3 and 5).
      equip: () => {
        const up = better(s);
        return { route: "bag", selector: "", item: up?.item.id, slot: up?.slot,
          fact: up ? "장비 점수 " + Math.round(up.from).toLocaleString("ko-KR") + "→" + Math.round(up.to).toLocaleString("ko-KR") : "" };
      },
      craft: () => {
        const offer = wallet(s)?.pending;
        const t = offer ? { slot: chest(s)?.id === offer.id ? "chest" : "weapon" } : emberTarget(s);
        return { route: "forge", selector: wallet(s)?.pending ? "[data-ember-card]" : '[data-home-ember="1"]', slot: t?.slot || "weapon" };
      },
      weapon: () => {
        const item = blade(s);
        const dps = safe(() => UnitDisplay.weaponOf(s, item).dpsText + "→" + UnitDisplay.weaponOf(s, {...item, level: item.level + 1}).dpsText, "");
        return { route: "forge", selector: ".forge-strike", slot: "weapon", fact: dps ? "초당 피해 " + dps : "" };
      },
      chest: () => {
        const item = chest(s);
        const d = safe(() => g.blades.armorStats(s, {...item, level: item.level + 1}).defense - g.blades.armorStats(s, item).defense, null);
        return { route: "forge", selector: ".forge-strike", slot: "chest", fact: d != null ? "피해 감소 +" + (Math.round(d * 10) / 10) + "%p" : "" };
      },
      none: () => ({ route: "forest", selector: "" }),
      sheet: () => ({ route: "forest", selector: "[data-hero-sheet]", press: "sheet", spots: { forge: '[data-go="forest"]' }, fact: "포인트 " + points(s) }),
    }[goal.target]();
    const out = { ...base, ...target };
    // A gold shortfall sends the player to the real way out, never to an unaffordable press (plan §14).
    if (goal.target === "weapon" || goal.target === "chest") {
      const item = goal.target === "weapon" ? blade(s) : chest(s);
      if (!item) return null;
      const short = costOf(item) - (s.gold || 0);
      if (short > 0) {
        // The goal keeps its name; the way out is the forest, where gold comes from.
        const lack = "골드가 " + short.toLocaleString("ko-KR") + " G 모자랍니다. 숲에서 더 모으세요.";
        return { ...out, route: "forest", selector: "", spots: { forge: '[data-go="forest"]' }, short, rally: rallyOpen(s), text: lack, fact: "골드 " + short.toLocaleString("ko-KR") + " G 부족 · 숲에서 모으기" };
      }
    }
    return out;
  }

  // ---------- public reading ----------
  // Which chapter-1 goal is current: the one order (tutorial-guide plan-C §3.1) that the card, the hand, the menu's
  // "now" line and the chapter count all read. ctx.forest: the forest's hunt scene is on screen. ctx.afterRescue: the
  // first fall's rescue was just shown and the forge has not been visited since.
  const goalOf = id => chapter1.goals.find(g => g.id === id);
  const PREP = ["c1.equip", "c1.craft", "c1.weapon", "c1.chest"];
  function choose(s, ctx = {}) {
    const m = map(s), bypass = ctx.bypass || [];
    if (ctx.forest && !m.run && m.last?.won && m.last.tier === 1) return { goal: goalOf("c1.next"), won: true };
    const pick = goalOf("c1.pick");
    if (T.enabled("c1.pick",s) && !ctx.afterRescue && !bypass.includes("c1.pick") && !goalDone(s, pick) && goalTurn(s,pick) && points(s) > 0) return { goal: pick };
    if (firstMapEnded(s)) for (const row of T.ordered("chapter",s).filter(row => PREP.includes(row.key))) {
      const goal = goalOf(row.key);
      if (!goalDone(s, goal) && goalTurn(s, goal)) return { goal };
    }
    if (!bypass.includes("c1.pick") && points(s) > 0) return { goal: null, level: true };
    if (highest(s) >= 1) return { goal: goalOf("c1.next") };
    if (m.run?.rally === 1 || !m.run && rallyOpen(s)) return { goal: goalOf("c1.rally") };
    if (m.last) return { goal: goalOf("c1.retry") };
    return { goal: goalOf(entered(s, 1) ? "c1.boss" : "c1.enter") };
  }
  const contextOf = arg => Array.isArray(arg) ? { bypass: arg } : arg || {};
  // The current chapter-1 goal object, or null once the chapter ends (or while a level-up stop asks).
  function currentGoal(s, ctx = []) {
    s = view(s);
    if (chapterDone(s) || s.hunt || levelPhase(s)) return null;
    return choose(s, contextOf(ctx)).goal;
  }
  function completed(s) { s = view(s); return countedGoals.map(g => goalDone(s, g) || chapterDone(s)); }
  function progress(s) {
    const done = completed(s).filter(Boolean).length;
    return { chapter: chapter1.no, title: chapter1.title, done, total: countedGoals.length, finished: chapterDone(s) };
  }
  // Index into lessons of the current counted goal, -1 when chapter 1 is over (kept for the menu).
  function next(s, ctx) {
    const goal = currentGoal(s, ctx);
    if (!goal) return chapterDone(s) ? -1 : countedGoals.findIndex(g => !goalDone(s, g));
    const i = countedGoals.indexOf(goal);
    return i >= 0 ? i : countedGoals.findIndex(g => !goalDone(s, g));
  }
  // What to do now and where: a read-only target, or null when nothing should be shown
  // (in-map level pick, the old hunt screen aside). ctx: see choose(); an array is read as its bypass list.
  function target(s, now = Date.now(), ctx = []) {
    s = view(s);
    ctx = contextOf(ctx);
    if (s.hunt?.exploration?.kind === "cart")
      return T.enabled("cart",s) ? tip("cart","forest","[data-explore-choice]") : null;
    if (s.hunt) return T.enabled("hunt",s) ? tip("hunt","forest",".watch-start") : null;
    if (levelPhase(s)) return null; // the scene itself asks for the pick, in every chapter
    if (chapterDone(s)) return afterChapter(s, now);
    const c = choose(s, ctx);
    // LP1 §6.4: points left come after the chapter's own goal (the first pick is c1.pick's).
    if (c.level) return T.enabled("c1.level",s) ? tip("c1.level","forest","[data-hero-sheet]",{points:points(s)},{press:"sheet"}) : null;
    if (!c.goal || !T.enabled(c.goal.id,s)) return null;
    const out = chapterTip(s, c.goal, now);
    if (!out) return null;
    // The stage 1 result, before the next map starts by itself.
    if (c.won) return { ...out, fact: "", text:T.state("c1.next","result").hint };
    return out;
  }

  // Read by the Node checks only (the screen reads card()). The automatic flag: missing means on.
  const guidance = (s) => target(s);
  function prompt(s, now = Date.now()) {
    if (s.apprentice?.auto === false) return null;
    const t = target(s, now);
    if (!t) return null;
    const p = progress(s);
    return { ...t, step: next(s), chapter: p, title: t.verbHunt || t.verb, compact: p.finished };
  }
  const firstWeapon = () => null;

  // ---------- the guide card (tutorial-guide plan-C §3, §5.4, §6.4) ----------
  // One card's data for the forest's hunt scene, or null when no card stands. Read-only, no screen needed.
  // The card says the task (bold) and its number (fact) only: no companion speaks (2026-12-08 user decision).
  // ctx: choose()'s forest and afterRescue; auto (apprentice.auto !== false).
  const FORGE_TIPS = new Set(["c1.craft", "c1.weapon", "c1.chest", "q.order", "q.sell", "q.craft", "q.enhance"]);
  function mainFieldCard(s, mode) {
    const game = G(), growth = game.fieldGrowth;
    if (!s.mainEntry || !growth) return null;
    const history = growth.history(s);
    if (mode === "train") {
      const q = growth.quote(s,"attack"), id = "main.train";
      return history.trained || !q || q.blocked ? null : T.card(id,"default",{},{id,mode,slot:undefined});
    }
    if (history.enhanced || !game.mainCraftGuide?.history(s).engraved) return null;
    const q = ["weapon","armor"].map(kind => growth.quote(s,kind)).find(quote => quote && !quote.blocked);
    const id = "main.enhance";
    return q ? T.card(id,"default",{slot:q.slot === "armor" ? "흉갑" : "무기"},{id,mode,slot:q.slot}) : null;
  }

  function mainCraftCard(s,ctx,id,n) {
    if (!s.mainEntry || highest(s) < 1 || s.affixWallet?.pending || map(s).run?.stage === "boss") return null;
    const game = G(), history = game.mainCraftGuide?.history(s), counts = s.affixWallet?.counts;
    if (!history || !counts?.[n - 1]) return null;
    const blocked = [history.engraved,history.second || history.rare,history.rare || history.rareWorn || history.spacing];
    if (blocked[n - 1]) return null;
    const all = game.affixList(s).filter(entry => !entry.id.startsWith("j:"));
    const preferred = all.filter(entry => entry.worn || entry.id === ctx.craftItem);
    const valid = entry => (entry.item.mods || []).length === n - 1 && !game.affixQuote(s,entry.id,n).reason;
    const entry = preferred.find(it => it.id === ctx.craftItem && valid(it)) ?? preferred.find(valid) ?? (n === 1 ? all.find(valid) : null);
    return entry ? T.card(id,"default",{item:entry.label},{id,item:entry.id,n}) : null;
  }

  function awakeningCraftCard(s) {
    const game = G(), id = "main.awakening.craft";
    if (!s.mainEntry || s.mainEntry.extraAwakeningCraft || s.affixWallet?.pending || !s.affixWallet?.counts?.[4]) return null;
    const choice = game.forgeItems.list(s).find(({id,item}) => item.mods?.length >= 3 &&
      (item.awakening >= 5 || item.awakeningFloor >= 4) && !game.affixQuote(s,id,5).reason);
    return choice ? T.card(id,"default",{item:game.blades.name(choice.item)},{id,item:choice.id,n:5}) : null;
  }

  function skillCard(s,ctx,only) {
    const field = map(s).run;
    if (!ctx.forest || !ctx.otherGearClear || field?.stage !== "field" || field.phase !== "combat" ||
        s.affixWallet?.pending || G().mapGauge(s)?.open) return null;
    const {entries,equipped} = G().skillLoadout.view(s);
    const owned = entries.filter(skill => skill.rank);
    if (!owned.length) return null;
    const usable = owned.filter(skill => skill.id !== "sweep" || field.hero.kind !== "dagger");
    if (!owned.some(skill => skill.hit)) {
      const id = "main.skill.equip", skill = usable.find(one => one.id === equipped) ?? usable[0];
      if (!skill || only && id !== only || !T.enabled(id,s)) return null;
      return T.card(id,skill.id === equipped ? "test" : "default",{skill:skill.name},{id:skill.id});
    }
    if (owned.some(skill => skill.hit === 2)) return null;
    const id = "main.skill.merge", skill = usable.find(one => one.rank === 2) ?? usable.find(one => one.copies > 0 && !one.deferred);
    if (!skill || only && id !== only || !T.enabled(id,s)) return null;
    const variant = skill.rank === 2 ? skill.id === equipped ? "test" : "equip" : "default";
    return T.card(id,variant,{skill:skill.name,copies:skill.copies},{id:skill.id});
  }

  function skillDrawCard(s,ctx) {
    const field = map(s).run, game = G(), id = "main.skill.draw";
    if (!ctx.forest || !ctx.otherGearClear || field?.stage !== "field" || field.phase !== "combat" ||
        s.affixWallet?.pending || game.mapGauge(s)?.open || !s.skillDraw) return null;
    const offer = game.skillDraw.quote(s), result = offer.result;
    if (result?.status === "test") {
      if (field.loadoutSkill?.id !== result.id || (result.id === "sweep" && field.hero.kind === "dagger")) return null;
      return T.card(id,"test",{skill:game.skillLoadout.skills[result.id].name});
    }
    const reviewing = result?.status === "review";
    return offer.ok || reviewing ? T.card(id,reviewing ? "review" : "default",
      {skill:reviewing ? game.skillLoadout.skills[result.id].name : ""},{id,reviewing}) : null;
  }

  // GA1 (docs/tutorial-growth/guide-board-apply/plan.md §4.4, §4.5): the board's guides, run by the engine. The engine
  // hands over what the card says (title, progress words, rewards, hand steps); this maps it onto the card the
  // screen already draws. The whole of the engine's answer rides along as card.engine for the screen
  // (docs/tutorial-growth/guide-board-apply/handoff-view.md).
  const engineShared = Object.freeze(["main.boss"]); // code notices that follow a guide of the same id once the engine is done
  const rewards = () => (typeof GuideRewards !== "undefined" ? GuideRewards : require("./guide-rewards.js"));
  function engineCard(s) {
    const game = G(), e = safe(() => game.guideEngine.card(s, game.guideDeps), null);
    if (!e) return null;
    const first = e.rewards[0], tab = e.steps.find(step => step.control.startsWith("tab."))?.control.slice(4);
    // The place of the task: the bag while a piece waits to be worn, awakened or taken apart, else the forest.
    const place = e.target || e.closing === "bag.cleanup" ? "bag" : "forest";
    const press = e.ready ? "main-claim" : e.open && place === "bag" ? "main-bag" : "";
    const hand = e.ready ? "card" : e.closing === "boss.button" ? "boss" : place !== "forest" && (tab || !press) ? "tab" : press ? "card" : "";
    return {id:e.id, bold:e.title, fact:e.fact, voice:rewards().engineLabel(e.title, e.fact, e.ready ? e.rewards.filter(r => r.pay === "guide") : []),
      mark:first && first.pay === "guide" && !first.slot ? "coin" : "map", place, press, hand,
      tip:{id:e.id, ...(e.target ? {item:e.target.item, slot:e.target.slot} : {})}, engine:e};
  }
  function card(s, ctx = {}, now = Date.now()) {
    if (ctx.auto === false) return null;
    // A boss fight or a craft card that waits rests the engine's card; the code below says what stands (plan §4.5-1).
    const guide = s.affixWallet?.pending || map(s).run?.stage === "boss" ? null : engineCard(s);
    // The short look at a craft that has just landed comes before the next task.
    if (guide && !guide.engine.ready && ctx.craftReview) return codeCard(s, ctx, now);
    if (guide && !guide.engine.yield) return guide;
    const coded = codeCard(s, ctx, now);
    // While a guide waits for its preparation number and gives way, a card of the code stands first; the gauge notice
    // does not (the engine's own card says the same number).
    return guide && (!coded || coded.id === "main.gauge") ? guide : coded;
  }
  function contextCard(s,ctx) {
    const game = G(), current = map(s).run, gauge = game.mapGauge(s), early = s.mainEntry && highest(s) < 1;
    const boss = current?.stage === "boss", pending = s.affixWallet?.pending;
    const train = early && T.enabled("main.train",s) && mainFieldCard(s,"train");
    const clear = ctx.forest && ctx.otherGearClear;
    const craftHistory = s.mainEntry && game.mainCraftGuide.history(s);
    const rare = s.mainEntry?.nextGear || craftHistory?.rareWorn || craftHistory?.rare;
    const field = clear && rare && current?.stage === "field";
    const canOffer = field && !gauge?.open && !pending;
    const rules = {
      "main.boss.status":() => {
        if (!early || !boss && !gauge?.open) return null;
        const c = T.card("main.boss.status",boss ? "fighting" : "default",{kills:gauge?.kills,need:gauge?.need},{id:"main.boss"});
        return {...c,id:"main.boss"};
      },
      "main.train":() => early && !boss && !gauge?.open ? train : null,
      "main.craft.effect":() => ctx.craftReview && (!early || !boss && !gauge?.open && !train) ?
        T.card("main.craft.effect","default",{effect:ctx.craftReview}) : null,
      "main.reward.claim":() => {
        const due = ctx.forest && !pending && !boss && game.diamond.claimable(s)[0];
        return due ? T.card("main.reward.claim","default",{name:due.name,diamond:due.diamond},{id:due.id,diamond:due.diamond}) : null;
      },
      "main.skill.draw":() => {
        const draw = skillDrawCard(s,ctx);
        return draw ? skillCard(s,ctx) ?? draw : null;
      },
      "main.gear.next":() => {
        const other = clear && game.nextGearGuide.candidate(s), id = "main.gear.next";
        return other ? T.card(id,other.mode === "compare" ? "compare" : "default",{label:other.label,comparison:other.fact},{...other,guide:id}) : null;
      },
      "main.gear.draw":() => {
        if (!canOffer) return null;
        const draw = game.equipmentDraw.guide(s), tickets = game.equipmentDraw.status(s).tickets, id = "main.gear.draw";
        if (draw.done || !draw.id && !(tickets && game.equipmentDraw.defaultSelection(s,true))) return null;
        const gear = draw.id && game.forgeItems.list(s).find(entry => entry.id === draw.id);
        return T.card(id,gear ? "compare" : draw.id ? "noItem" : "default",
          {item:gear ? (gear.type === "outfit" ? game.outfit : game.blades).name(gear.item) : "",tickets},{id,item:draw.id});
      },
      "main.essence.craft":() => {
        if (!canOffer || s.essences?.used) return null;
        const target = game.forgeItems.list(s).find(e => ["blade","chest"].includes(e.type) && e.item.mods?.length === 2 &&
          !game.essence.quote(s,e.id).reason), id = "main.essence.craft";
        return target ? T.card(id,"default",{item:game.blades.name(target.item)},{id,item:target.id}) : null;
      },
      "main.essence.source":() => {
        if (!field || gauge?.open) return null;
        const sources = game.essence.sources(s), selected = game.essence.status(s).source, goal = sources.find(source => source.id === selected);
        if (!sources.length || selected && !goal) return null;
        const skill = goal && skillCard(s,ctx);
        if (skill?.press) return skill;
        return T.card("main.essence.source",goal ? "seek" : "default",{name:goal?.name,detail:goal?.detail,stage:current.tier});
      },
      "main.gauge":() => early && !boss && !gauge?.open ?
        T.card("main.gauge","default",{gauge:gauge ? gauge.kills + " / " + gauge.need : ""}) : null,
      "main.craft.first":() => mainCraftCard(s,ctx,"main.craft.first",1),
      "main.craft.second":() => mainCraftCard(s,ctx,"main.craft.second",2),
      "main.craft.rare":() => mainCraftCard(s,ctx,"main.craft.rare",3),
      "main.enhance":() => mainFieldCard(s,"gear"),
      "main.skill.equip":() => skillCard(s,ctx,"main.skill.equip"),
      "main.skill.merge":() => skillCard(s,ctx,"main.skill.merge"),
      "main.awakening.craft":() => field ? awakeningCraftCard(s) : null
    };
    return T.first("context",s,row => s.mainEntry && boss && row.key !== "main.boss.status" ? null : rules[row.key]());
  }

  function codeCard(s,ctx,now) {
    const contextual = contextCard(s,ctx);
    if (contextual) return contextual;
    if (s.mainEntry && (map(s).run?.stage === "boss" || s.affixWallet?.pending)) return null;
    const t = target(s,now,ctx);
    if (s.mainEntry && t?.id === "q.craft") return null;
    if (!t?.id || ["cart","hunt","q.hunt"].includes(t.id) || !T.enabled(t.id,s)) return null;
    const forge = t.id === "c1.weapon" || t.id === "c1.chest";
    const place = t.short ? "forest" : t.route === "bag" ? "bag" : FORGE_TIPS.has(t.id) ? "forge" : "forest";
    const bold = forge ? t.verb : t.verbHunt;
    return {id:t.id,bold,voice:bold,fact:t.fact || "",press:t.press || "",place,
      hand:t.id === "c1.pick" ? "card" : place !== "forest" ? "tab" : "",mark:place === "forest" ? "map" : "coin",tip:t};
  }

  // ---------- progressive disclosure (plan §11) ----------
  function reveal(s) {
    s = view(s);
    const late = highest(s) >= 5 || (s.rebirths || 0) > 0;
    const rack = s.bladeForge || {};
    const w = wallet(s);
    // A held fitted ember (OB1-B §9.2, affixWallet.fit 1) opens the bench like a counted one: G7 asks for it.
    // The first journey's held first ember (docs/first-journey-craft/plan.md §3.1 row 4) opens the bench too: card 4 is
    // crafted there. It stays out of embers()/crafted(), so the chapter guide's own craft lesson is untouched (plan §5.1).
    const bench = late || embers(s) > 0 || w?.fit === 1 || crafted(s) || !!w?.pending || s.firstJourney?.ember === 1;
    const in2 = entered(s, 2);
    const risky = riskOf(blade(s)) || riskOf(chest(s));
    const guardsOn = (s.enabled || []).some(Boolean) || !!s.scrollOn;
    const spare = [...(rack.items || []), ...(rack.armors || [])].some(i => i.id !== rack.equipped && i.id !== rack.armorEquipped);
    const outfitWorn = Object.values(rack.outfit?.equipped || {}).some(Boolean);
    const gearCount = (rack.items?.length || 0) + (rack.armors?.length || 0) + (rack.outfit?.items?.length || 0);
    const order = safe(() => G().currentOrder(s), null);
    return {
      emberBench: bench,
      emberPick: late || (bench && in2),
      affixRail: bench,
      // 검술 버튼은 대장간에 세우지 않는다(2026-12-16 사용자 요청; 2026-12-03 검술 폐기 결정). 기존 검술 창은 가방의 '기술' → 전투 기술 창 →
      // '기존 검술'(기술 기록이 있는 저장, 11스테이지 이후)과 메뉴 → 플레이 안내 → '검술 고르기'로 연다. 버튼 자리는 숨긴 채 남겨
      // 다른 버튼의 자리가 바뀌지 않는다(game-ui.js reveal).
      style: false,
      guards: late || risky || guardsOn,
      guardsRisk: risky,
      dailyBlade: late,
      orders: late || (highest(s) >= 1 && !!order && (s.best || 0) >= order[0]) || (s.order || 0) > 0,
      bladeCollection: late || (in2 && (rack.items?.length || 0) >= 2),
      disposal: late || (in2 && spare),
      filters: late || outfitWorn || (in2 && gearCount >= 10),
      shopDot: !!map(s).last || highest(s) >= 1,
      fieldIncome: late || !!rack.deployed || !!rack.extraDeployed || (s.field?.length || 0) > 0 || (s.unclaimed || 0) > 0 ||
        (rack.items || []).some(i => i.level >= 13 && i.id !== rack.equipped),
      playGuide: late,
    };
  }
  // One-time notices due now (plan §11): shown once, then recorded in apprentice.seen.
  function alerts(s) {
    const r = reveal(s), late = highest(s) >= 5 || (s.rebirths || 0) > 0;
    if (late) return [];
    const journeyBench = s.firstJourney?.ember === 1 && !embers(s) && !wallet(s)?.fit;
    const eligible = {"reveal.ember":r.emberBench && !journeyBench,"c1.end":entered(s,2),"reveal.guards":r.guardsRisk};
    return T.ordered("alert",s).filter(row => eligible[row.key] && !words.seen(s,row.key))
      .map(({key}) => ({id:key,text:T.state(key).title}));
  }

  // ---------- save ----------
  const known = new Set(["c1.end", "c1.entered", "reveal.ember", "reveal.guards"]);
  function cleanSeen(list) {
    if (!Array.isArray(list)) return undefined;
    return [...new Set(list.filter(id => typeof id === "string" && known.has(id)))].slice(0, 32);
  }
  function restore(data, fresh) {
    if (data.apprentice) {
      const out = { ...fresh, ...data.apprentice };
      const list = cleanSeen(data.apprentice.seen);
      if (list) out.seen = list; else delete out.seen;
      return out;
    }
    const deployed = data.field.length > 0 || data.unclaimed > 0;
    return { ...fresh, visible: !data.attempts && !data.huntBest && !data.day && !deployed, tempered: data.heat > 0, deployed };
  }
  // First OB1 load fills seen once (plan §5.3); later calls record the chapter-1 stage-2 entry, which the map
  // record alone forgets after a replay of stage 1. Returns true when the save changed.
  function ensureSeen(s) {
    const a = s.apprentice || (s.apprentice = {});
    let changed = false;
    if (!Array.isArray(a.seen)) {
      a.seen = entered(s, 2) ? ["c1.end", "c1.entered", "reveal.ember", "reveal.guards"] : hasEmber(s) ? ["reveal.ember"] : [];
      changed = true;
    }
    if (!a.seen.includes("c1.entered") && (highest(s) >= 2 || (map(s).run?.tier || 0) >= 2 || (map(s).last?.tier || 0) >= 2)) {
      a.seen.push("c1.entered");
      changed = true;
    }
    // The screen calls this after every render (web/ui.js), so the chapter-1 latch is recorded at the same moment.
    if (ensureLatch(s)) changed = true;
    return changed;
  }
  // OB1-B v3.6 §14.1: records G6~G9 whose done check holds, sorted in ladder order whatever order they came true in.
  // Only after the first result (the four goals all wait for it; "no better gear" means nothing before that), also
  // while a later map runs (auto hunt, plan-C §3.1), or once chapter 1 is over. Never removes a value. A save without the field (older build) is filled the same way.
  function ensureLatch(s) {
    const a = s.apprentice || (s.apprentice = {});
    const v = view(s), have = latched(s);
    const open = firstMapEnded(v) || chapterDone(v);
    const want = LATCH.filter(id => have.includes(id) || (open && liveDone(v, chapter1.goals.find(g => g.id === id))));
    if (Array.isArray(a.c1Done) && want.length === a.c1Done.length) return false;
    a.c1Done = want;
    return true;
  }
  function markSeen(s, id) {
    if (!known.has(id)) return false;
    ensureSeen(s);
    if (s.apprentice.seen.includes(id)) return false;
    s.apprentice.seen.push(id);
    return true;
  }
  return { chapters, lessons, restore, completed, next, progress, currentGoal, guidance, target, prompt, card, reveal, alerts,
    ensureSeen, ensureLatch, markSeen, firstWeapon, CHAPTER1_FORGE, LATCH, engineShared, words: Object.keys(words) };
})();
if (typeof module !== "undefined") module.exports = Apprentice;
