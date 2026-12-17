"use strict";

// OB1 chapter guide (docs/onboarding-story/plan.md §5~§6, §11, §13). Read-only over the save: it names the
// next goal and the control that performs it, and never performs an action. Chapters are data; the engine
// reads the small predicate vocabulary below so later chapters only add content.
const Apprentice = (() => {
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
  const pointsLine = n => "능력 포인트가 " + n + " 남았습니다. Lv 옆 +" + n + "을 눌러 쓰세요.";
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

  // OB1-B §6.3: the chapter 1 forge target N of G8 (weapon) and G9 (chest), +7 as the PD approved from the §8.4a v3.6
  // measurement (the smallest N that passes both seed sets); the verbs, the reasons and the done checks all read this one number.
  const CHAPTER1_FORGE = 7;

  // ---------- chapter 1 (plan §6.1) ----------
  // counted: part of the {done}/{9} chapter count (G6 is not).
  // when: read for the four preparation goals only. Which goal is current is decided in one place, choose() below.
  const chapters = [
    { id: "c1", no: 1, title: "돌다리", story: "단이네 숯수레가 다시 돌다리를 건너게 숲길을 연다.", goals: [
      { id: "c1.enter", verb: "숲 사냥", verbHunt: "1단계 사냥", counted: true, when: [], done: [["entered", 1]], target: "enter",
        why: "숲 입구의 멧돼지 무리가 돌다리를 막고 있습니다. 모험 화면에 있으면 1단계 사냥이 저절로 시작됩니다." },
      // LP1 §6.4: a stop asks (the scene owns that moment) or points are left after it (the Lv button).
      { id: "c1.pick", verb: "능력 고르기", counted: true, when: [["pickTurn"]], done: [["picked"], ["entered", 2]], target: "sheet",
        why: "레벨이 오르면 능력 포인트가 생깁니다. 공격·체력·방어에 쓰면 계속 남습니다. 바로 고르지 않아도 포인트로 남아 Lv 옆에서 쓸 수 있습니다." },
      { id: "c1.ember", verb: "불씨 줍기", counted: true, when: [["inRun"]], done: [["ember"], ["entered", 2]], target: "none",
        why: "사냥 중에 불씨를 주울 수 있습니다." },
      { id: "c1.boss", verb: "숲 사냥", verbHunt: "1단계 사냥", counted: true,
        when: [["inRun"]], done: [["firstMapEnded"], ["stage", 1]], target: "resume",
        why: "모험 화면에 있으면 사냥이 이어집니다. 마지막 우두머리 고목왕을 쓰러뜨리면 지도를 완주합니다." },
      { id: "c1.equip", verb: "착용", verbHunt: "새 장비 착용",
        when: [["firstMapEnded"]], done: [["noBetter"], ["entered", 2]], target: "equip",
        why: "주운 장비 가운데 지금보다 센 것이 있습니다. 강화하기 전에 먼저 갈아입으세요." },
      { id: "c1.craft", verb: "불씨 세공", counted: true,
        when: [["firstMapEnded"], ["emberUsable"], ["noBetter"]], done: [["crafted"], ["entered", 2]], target: "craft",
        why: "주운 불씨로 착용한 장비에 옵션 한 줄을 새깁니다." },
      { id: "c1.weapon", verb: "무기 강화 +" + CHAPTER1_FORGE, verbHunt: "무기 강화", counted: true,
        when: [["firstMapEnded"], ["noBetter"], ["wearing", "weapon"]], done: [["enhanced", "weapon", CHAPTER1_FORGE], ["entered", 2]], target: "weapon",
        // GS1 §6.4: once stage 1 is cleared (first try or rally) the reason stops speaking of the boss.
        why: "고목왕을 빨리 쓰러뜨리려면 무기를 +" + CHAPTER1_FORGE + "까지 강화하세요.",
        whyWon: "고목왕을 넘었습니다. +" + CHAPTER1_FORGE + "까지는 실패해도 단계가 내려가지 않습니다. 2단계 전에 무기를 강화해 두세요. 건너뛰고 2단계로 가도 됩니다." },
      { id: "c1.chest", verb: "흉갑 강화 +" + CHAPTER1_FORGE, verbHunt: "흉갑 강화", counted: true,
        when: [["firstMapEnded"], ["noBetter"], ["wearing", "chest"]], done: [["enhanced", "chest", CHAPTER1_FORGE], ["entered", 2]], target: "chest",
        why: "흉갑을 +" + CHAPTER1_FORGE + "까지 강화하면 받는 피해가 줄어듭니다.",
        whyWon: "2단계부터 적의 공격이 세집니다. 흉갑을 +" + CHAPTER1_FORGE + "까지 강화하면 받는 피해가 줄어듭니다. 건너뛰고 2단계로 가도 됩니다." },
      { id: "c1.rally", verb: "숲 사냥", verbHunt: "고목왕 다시 넘기", counted: true,
        when: [["rallyOpen"]], done: [["stage", 1]], target: "rally",
        why: "준비를 마쳤으면 모험 화면으로 돌아가세요. 고목왕에게 곧장 다시 도전합니다." },
      // Not in the ladder table: the first fall happened before the third boss, so there is no rally (plan §14 v3.1 row).
      { id: "c1.retry", verb: "숲 사냥", verbHunt: "1단계 사냥",
        when: [["firstMapEnded"], ["notRally"]], done: [["stage", 1]], target: "enter",
        why: "준비를 마쳤으면 모험 화면으로 돌아가세요. 1단계 사냥이 다시 시작됩니다." },
      { id: "c1.next", verb: "숲 사냥", verbHunt: "2단계 사냥", counted: true,
        when: [["stage", 1]], done: [["entered", 2]], target: "enter2",
        why: "돌다리 너머 2단계 사냥이 모험 화면에서 이어집니다." },
    ] },
  ];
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
    const m = map(s), g = G();
    if (s.hunt) return tip("q.hunt", "재개", "사냥 재개", "forest", ".watch-start", "저장된 사냥이 남아 있습니다. 숲의 사냥 버튼으로 이어 가세요.", {fact: "숲"});
    const order = safe(() => g.currentOrder(s), null);
    if (order && (s.best || 0) >= order[0])
      return tip("q.order", "의뢰", "의뢰 수령", "forge", '[data-act="order"]', "달성한 의뢰의 보상을 받으세요.", {fact: (order[1] || 0).toLocaleString("ko-KR") + " G"});
    const rack = s.bladeForge;
    if (rack) {
      const sale = [...(rack.items || []), ...(rack.armors || [])].find(item => item.level >= 13 && item.id !== rack.equipped &&
        item.id !== rack.armorEquipped && item.id !== rack.deployed && item.id !== rack.extraDeployed &&
        item.id !== s.hunt?.bladeId && item.id !== s.hunt?.armorId && !item.soulChoice && !item.locked);
      if (sale) return tip("q.sell", "판매", "+13 판매", "forge", '[data-forge-preview="sell"]', "착용하지 않은 +13 장비를 팔아 골드를 마련하세요. 확인 창에서 한 번 더 묻습니다.",
        {item: sale.id, fact: safe(() => g.saleValue(sale.level), 0).toLocaleString("ko-KR") + " G"});
    }
    const up = better(s);
    if (up) return tip("q.equip", "착용", "새 장비 착용", "bag", "", "지금보다 센 장비가 있습니다. 먼저 갈아입으세요.", {item: up.item.id, slot: up.slot, fact: "+" + Math.round(up.delta)});
    // GS1 §6.5: the one fitted ember of a save, for a player who went straight on from the stage 1 result.
    const fit = wallet(s);
    if (fit?.pending?.fit === 1) return tip("q.craft", "세공", "불씨 세공", "forge", "[data-ember-card]", "맞춤 불씨의 카드를 고르세요.",
      {slot: chest(s)?.id === fit.pending.id ? "chest" : "weapon", fact: "맞춤 불씨"});
    if (fit?.fit === 1 && !fit.pending) {
      const slot = [["weapon", blade(s)], ["chest", chest(s)]].find(([, item]) => item && usableEmber(s, item, true))?.[0];
      if (slot) return tip("q.craft", "세공", "불씨 세공", "forge", '[data-home-ember="fit"]', "쓰지 않은 맞춤 불씨가 있습니다. 착용한 장비에 옵션 한 줄을 새기세요.", {slot, fact: "맞춤 불씨"});
    }
    const last = m.last;
    if (last && !last.won && !last.retreated && last.tier > (m.highest || 0)) {
      const pieces = [["weapon", blade(s)], ["chest", chest(s)]].filter(([, item]) => item);
      pieces.sort((a, b) => a[1].level - b[1].level);
      const weak = pieces[0];
      if (weak && !riskOf(weak[1]) && (s.gold || 0) >= costOf(weak[1]) && weak[1].level < 20)
        return tip("q.enhance", "강화", (weak[0] === "weapon" ? "무기" : "흉갑") + " 강화", "forge", ".forge-strike", "새 단계에서 졌습니다. 약한 쪽 장비를 한 단계 강화하세요.",
          {slot: weak[0], fact: (weak[0] === "weapon" ? "무기" : "흉갑") + " +" + (weak[1].level + 1)});
    }
    // LP1 §6.4: points left block nothing, so they come after orders, sales, gear and enhancing.
    if (points(s) > 0) return tip("q.level", "능력", "능력 고르기", "forest", "[data-hero-sheet]", pointsLine(points(s)), {fact: "포인트 " + points(s), press: "sheet"});
    if ((s.unclaimed || 0) >= 1 && (rack?.deployed || rack?.extraDeployed || s.field?.length))
      return tip("q.collect", "수익", "수익 수령", "forest", '[data-act="collect"]', "모인 수익을 받으세요.", {fact: Math.floor(s.unclaimed).toLocaleString("ko-KR") + " G"});
    // GS1 §6.6: without a map for the next stage the guide names the stage that can be entered.
    const top = m.highest || 0, open = (m.tickets || 0) > 0 || top < 1, next = Math.min(open ? top + 1 : top, 60 + 1);
    // Auto hunt: the forest enters by itself, so this tip has no control to point at (2026-12-08; its fate is slice C's).
    return tip("q.enter", "사냥", next + "단계 사냥", "forest", "",
      open ? "모험 화면에 있으면 " + next + "단계 사냥이 이어집니다." : (top + 1) + "단계 지도가 없습니다. " + top + "단계를 완주하면 지도를 얻습니다.", {fact: next + "단계"});
  }
  function tip(id, verb, verbHunt, route, selector, why, extra = {}) {
    return { id, verb, verbHunt, button: verbHunt, route, selector, text: why, ...extra };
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
    if (!ctx.afterRescue && !bypass.includes("c1.pick") && !goalDone(s, pick) && points(s) > 0) return { goal: pick };
    if (firstMapEnded(s)) for (const id of PREP) {
      const goal = goalOf(id);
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
      return tip("cart", "보상 선택", "보상 선택", "forest", "[data-explore-choice]", "수레 보상을 하나 고르세요. 장비와 골드 중 지금 필요한 것을 선택합니다.");
    if (s.hunt) return tip("hunt", "사냥 재개", "사냥 재개", "forest", ".watch-start", "저장된 사냥이 남아 있습니다. 숲의 사냥 버튼으로 이어 가세요. 숲의 재개 버튼을 눌러야 사냥이 이어집니다.");
    if (levelPhase(s)) return null; // the scene itself asks for the pick, in every chapter
    if (chapterDone(s)) return afterChapter(s, now);
    const c = choose(s, ctx);
    // LP1 §6.4: points left come after the chapter's own goal (the first pick is c1.pick's).
    if (c.level) return tip("c1.level", "능력 포인트", "능력 고르기", "forest", "[data-hero-sheet]", pointsLine(points(s)), {fact: "포인트 " + points(s), press: "sheet"});
    const out = chapterTip(s, c.goal, now);
    if (!out) return null;
    // The stage 1 result, before the next map starts by itself.
    if (c.won) return { ...out, fact: "", text: "고목왕을 넘었습니다. 다리 너머 2단계 사냥이 곧 이어집니다." };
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
  function mainEntryCard(s) {
    const entry = s.mainEntry;
    if (!entry || highest(s) >= 1) return null;
    const gauge = G().mapGauge(s);
    const notice = (id, bold, fact, voice = bold) => ({id, bold, fact, voice, mark:"map", place:"forest", tip:{id}});
    if (map(s).run?.stage === "boss") return notice("main.boss", "1단계 보스와 전투 중", "");
    if (gauge?.open) return {...notice("main.boss", "1단계 보스에 도전하기", gauge.kills + " / " + gauge.need), hand:"boss"};

    // The first weapon and chest belong to the board's guides now (GA1 plan §4.5): the engine's card stands before this one.
    return mainFieldCard(s, "train") ??
      notice("main.gauge", "사냥하며 보스 게이지 채우기", gauge ? gauge.kills + " / " + gauge.need : "");
  }
  function mainFieldCard(s, mode) {
    const game = G(), growth = game.fieldGrowth;
    if (!s.mainEntry || !growth) return null;
    const history = growth.history(s);
    let id, bold, fact, slot;
    if (mode === "train") {
      const q = growth.quote(s, "attack");
      if (history.trained || !q || q.blocked) return null;
      id = "main.train"; bold = "전투 중 수련하기"; fact = "공격 · 체력 · 방어";
    } else {
      if (history.enhanced || !game.mainCraftGuide?.history(s).engraved) return null;
      const q = ["weapon", "armor"].map(kind => growth.quote(s, kind)).find(quote => quote && !quote.blocked);
      if (!q) return null;
      id = "main.enhance"; bold = "착용 장비 강화하기"; slot = q.slot;
      fact = slot === "armor" ? "흉갑" : "무기";
    }
    return {id, bold, fact, voice:bold, mark:"coin", place:"forest", hand:"card",
      press:"main-growth", tip:{id, mode, slot}};
  }
  const mainCraftLessons = [
    {id:"main.craft.first", n:1, bold:"첫불씨 새기기"},
    {id:"main.craft.second", n:2, bold:"겹불씨로 한 줄 추가"},
    {id:"main.craft.rare", n:3, bold:"첫 희귀 장비 만들기"},
  ];
  function mainCraftCard(s, ctx) {
    if (!s.mainEntry || highest(s) < 1 || s.affixWallet?.pending || map(s).run?.stage === "boss") return null;
    const game = G(), history = game.mainCraftGuide?.history(s);
    if (!history) return null;
    const counts = s.affixWallet?.counts;
    if (!counts?.slice(0, 3).some(Boolean)) return null;
    const blocked = [history.engraved, history.second || history.rare, history.rare || history.rareWorn || history.spacing];
    const all = game.affixList(s).filter(entry => !entry.id.startsWith("j:"));
    const preferred = all.filter(entry => entry.worn || entry.id === ctx.craftItem);
    for (const {id, n, bold} of mainCraftLessons) {
      if (blocked[n - 1] || !counts[n - 1]) continue;
      const valid = entry => (entry.item.mods || []).length === n - 1 && !game.affixQuote(s, entry.id, n).reason;
      const entry = preferred.find(it => it.id === ctx.craftItem && valid(it)) ?? preferred.find(valid) ??
        (n === 1 ? all.find(valid) : null);
      if (entry) return {id, bold, voice:bold, fact:entry.label, mark:"coin", place:"forge",
        press:"main-craft", hand:"card", tip:{id, item:entry.id, n}};
    }
    return null;
  }
  function awakeningCard(s, extra = false) {
    const game = G();
    if (!s.mainEntry || (extra ? s.mainEntry.extraAwakeningCraft : s.mainEntry.awakeningGuide) ||
        s.affixWallet?.pending || (extra && !s.affixWallet?.counts?.[4])) return null;
    const gear = game.forgeItems.list(s).filter(({item}) => item.mods?.length >= 3);
    if (!extra && gear.some(({item}) => item.awakening)) return null;
    const id = extra ? "main.awakening.craft" : "main.awakening.first";
    if (!extra) {
      // docs/salvage-awakening/plan.md §8: take spare gear apart for stones, then awaken — one card, worn gear first.
      const offers = [...gear.filter(entry => entry.wornSlot), ...gear.filter(entry => !entry.wornSlot)]
        .map(entry => ({entry, offer:game.awakening.quote(s, entry.id)})).filter(({offer}) => offer.ok || offer.short);
      const body = offers.find(({offer}) => offer.ok) ?? offers[0];
      if (!body) return null;
      const {offer, entry} = body;
      if (!offer.ok && !game.forgeItems.bulkAny(s, game.salvage.defaults.guide)) return null;
      const bold = offer.ok ? "각성하기" : "장비 분해하기";
      const fact = "각성석 " + game.salvage.format(offer.held) + " / " + game.salvage.format(offer.cost);
      return {id, bold, fact, voice:bold + " · " + fact, mark:"stone", place:"forge", hand:"card",
        press:offer.ok ? "main-awakening" : "main-salvage", tip:{id, item:entry.id}};
    }
    const choice = gear.find(({id, item}) => (item.awakening >= 5 || item.awakeningFloor >= 4) && !game.affixQuote(s, id, 5).reason);
    if (!choice) return null;
    const bold = "열린 세공 칸에 별금 쓰기";
    return {id, bold, fact:game.blades.name(choice.item), voice:bold, mark:"coin", place:"forge", hand:"card",
      press:"main-craft", tip:{id, item:choice.id, n:5}};
  }
  function skillCard(s, ctx) {
    const field = map(s).run;
    if (!ctx.forest || !ctx.otherGearClear || field?.stage !== "field" || field.phase !== "combat" ||
        s.affixWallet?.pending || G().mapGauge(s)?.open) return null;
    const {entries, equipped} = G().skillLoadout.view(s);
    const owned = entries.filter(skill => skill.rank);
    if (!owned.length) return null;
    const usable = owned.filter(skill => skill.id !== "sweep" || field.hero.kind !== "dagger");
    if (!owned.some(skill => skill.hit)) {
      const skill = usable.find(skill => skill.id === equipped) ?? usable[0];
      if (!skill) return null;
      const testing = skill.id === equipped;
      const bold = testing ? "사냥에서 기술 발동 확인" : "사냥 기술 장착하기";
      return {id:"main.skill.equip", bold, fact:skill.name, voice:bold + " · " + skill.name, mark:"map",
        place:"forest", ...(testing ? {} : {press:"main-skill", hand:"card"}), tip:{id:skill.id}};
    }
    if (owned.some(skill => skill.hit === 2)) return null;
    const skill = usable.find(skill => skill.rank === 2) ?? usable.find(skill => skill.copies > 0 && !skill.deferred);
    if (!skill) return null;
    const testing = skill.rank === 2 && skill.id === equipped;
    const bold = testing ? "합성한 기술 써 보기" : skill.rank === 2 ? "합성한 기술 장착하기" : "같은 기술 합성하기";
    const fact = skill.name + (skill.rank === 2 ? " · 2단계" : " · 여분 " + skill.copies + "개");
    return {id:"main.skill.merge", bold, fact, voice:bold + " · " + fact, mark:"map",
      place:"forest", ...(testing ? {} : {press:"main-skill", hand:"card"}), tip:{id:skill.id}};
  }
  function skillDrawCard(s, ctx) {
    const field = map(s).run, game = G();
    if (!ctx.forest || !ctx.otherGearClear || field?.stage !== "field" || field.phase !== "combat" ||
        s.affixWallet?.pending || game.mapGauge(s)?.open || !s.skillDraw) return null;
    const offer = game.skillDraw.quote(s), result = offer.result;
    const id = "main.skill.draw";
    if (result?.status === "test") {
      if (field.loadoutSkill?.id !== result.id || (result.id === "sweep" && field.hero.kind === "dagger")) return null;
      const bold = "뽑은 기술 써 보기";
      return {id,bold,fact:game.skillLoadout.skills[result.id].name,voice:bold,mark:"map",place:"forest",tip:{id}};
    }
    const reviewing = result?.status === "review";
    if (!offer.ok && !reviewing) return null;
    const bold = reviewing ? "뽑은 기술 쓰임 비교하기" : "기술 뽑기권 사용하기";
    const fact = reviewing ? game.skillLoadout.skills[result.id].name : "보유 1장";
    return {id,bold,fact,voice:bold,mark:"coin",place:"forest",hand:"card",press:"main-skill-draw",tip:{id,reviewing}};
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
    if (guide && !guide.engine.yield) return guide;
    const coded = codeCard(s, ctx, now);
    // While a guide waits for its preparation number and gives way, a card of the code stands first; the gauge notice
    // does not (the engine's own card says the same number).
    return guide && (!coded || coded.id === "main.gauge") ? guide : coded;
  }
  function codeCard(s, ctx, now) {
    const entry = mainEntryCard(s);
    if (ctx.craftReview && (!entry || entry.id === "main.gauge")) {
      const id = "main.craft.effect", bold = "새긴 효과 확인";
      return {id, bold, fact:ctx.craftReview, voice:bold + " · " + ctx.craftReview, mark:"coin", place:"forest", tip:{id}};
    }
    if (entry && entry.id !== "main.gauge") return entry;
    if (s.mainEntry && map(s).run?.stage === "boss") return null;
    // A finished guide's diamonds wait on the card before the next task (docs/diamond-draw/plan.md §5.2):
    // one claim at a time, in the table's order, never during a boss fight or while a craft card waits.
    const due = ctx.forest && !s.affixWallet?.pending && map(s).run?.stage !== "boss" && G().diamond.claimable(s)[0];
    if (due) {
      const bold = due.name + " 완료", fact = "다이아 ×" + due.diamond;
      return {id:"main.reward.claim", bold, fact, voice:bold + " · 다이아 " + due.diamond + " 받기", mark:"diamond",
        place:"forest", hand:"card", press:"main-claim", tip:{id:due.id, diamond:due.diamond}};
    }
    const skillDraw = skillDrawCard(s, ctx);
    if (skillDraw) return skillCard(s, ctx) ?? skillDraw;
    if (ctx.forest && ctx.otherGearClear) {
      const other = G().nextGearGuide.candidate(s);
      if (other) {
        const id = "main.gear.next", bold = other.mode === "compare" ? other.label + " 비교하기" : other.label + " 강화하기";
        return {id, bold, fact:other.fact, voice:bold + " · " + other.fact, mark:"coin", place:"forest", hand:"card",
          press:other.mode === "compare" ? "main-other-compare" : "main-growth", tip:{...other, guide:id}};
      }
    }
    const game=G(), craftHistory=s.mainEntry && game.mainCraftGuide.history(s);
    const firstRareWorn=s.mainEntry?.nextGear || craftHistory?.rareWorn || craftHistory?.rare;
    const canGuideAwakening = ctx.forest && ctx.otherGearClear && firstRareWorn && map(s).run?.stage === "field";
    if (canGuideAwakening) {
      const first = awakeningCard(s);
      if (first) return first;
    }
    if (ctx.forest && ctx.otherGearClear && firstRareWorn && !game.mapGauge(s)?.open &&
        map(s).run?.stage === "field" && !s.affixWallet?.pending) {
      const draw = game.equipmentDraw.guide(s), tickets = game.equipmentDraw.status(s).tickets;
      if (!draw.done && (draw.id || tickets && game.equipmentDraw.defaultSelection(s, true))) {
        const id = "main.gear.draw", bold = draw.id ? "뽑은 장비" : "장비 뽑기권 사용하기";
        const gear = draw.id && game.forgeItems.list(s).find(entry => entry.id === draw.id);
        const fact = gear ? (gear.type === "outfit" ? game.outfit : game.blades).name(gear.item) :
          "보유 " + tickets + "장";
        const voice = draw.id ? "뽑은 장비 비교하기" : bold;
        return {id,bold,fact,voice,mark:"coin",place:"forest",hand:"card",press:"main-draw",tip:{id,item:draw.id}};
      }
    }
    if (ctx.forest && ctx.otherGearClear && firstRareWorn && !s.essences?.used && !game.mapGauge(s)?.open &&
        map(s).run?.stage === "field" && !s.affixWallet?.pending) {
      const target = game.forgeItems.list(s).find(e => ["blade","chest"].includes(e.type) && e.item.mods?.length === 2 &&
        !game.essence.quote(s,e.id).reason);
      if (target) {
        const id="main.essence.craft", bold="세 번째 옵션 지정하기";
        return {id,bold,fact:game.blades.name(target.item),voice:bold,mark:"coin",place:"forge",hand:"card",
          press:"main-essence",tip:{id,item:target.id}};
      }
    }
    if (ctx.forest && ctx.otherGearClear && firstRareWorn && map(s).run?.stage === "field" &&
        !game.mapGauge(s)?.open) {
      const sources=game.essence.sources(s), selected=game.essence.status(s).source;
      const goal=sources.find(source=>source.id===selected);
      if (sources.length && (!selected || goal)) {
        if (goal) {
          const skill = skillCard(s, ctx);
          if (skill?.press) return skill;
        }
        const id = "main.essence.source", bold = goal ? goal.name + " 얻기" : "에센스 획득처 고르기";
        const fact = goal ? goal.detail : map(s).run.tier + "단계";
        return {id,bold,fact,voice:bold,mark:"map",place:"forest",
          ...(goal ? {} : {press:"main-essence-source",hand:"card"}),tip:{id}};
      }
    }
    const growth = entry ?? mainCraftCard(s, ctx) ?? mainFieldCard(s, "gear");
    if (growth) return growth;
    const skill = skillCard(s, ctx);
    if (skill) return skill;
    if (canGuideAwakening) {
      const extra = awakeningCard(s, true);
      if (extra) return extra;
    }
    if (s.mainEntry && s.affixWallet?.pending) return null;
    const t = target(s, now, ctx);
    if (s.mainEntry && t?.id === "q.craft") return null;
    // Nothing to do by hand: the old hunt screen, a map that enters by itself, income (its card waits for a screen check).
    if (!t || !t.id || ["cart", "hunt", "q.hunt", "q.enter", "q.collect", "c1.ember"].includes(t.id)) return null;
    const forge = t.id === "c1.weapon" || t.id === "c1.chest";
    const press = t.press || "";
    const place = t.short ? "forest" : t.route === "bag" ? "bag" : FORGE_TIPS.has(t.id) ? "forge" : "forest";
    const out = { id: t.id, bold: forge ? t.verb : t.verbHunt, fact: t.fact || "", press, place,
      // The hand on the forest: the card's own word for the first pick, the bottom tab for a walk, none for what happens by itself.
      hand: t.id === "c1.pick" ? "card" : place !== "forest" ? "tab" : "", mark: place === "forest" ? "map" : "coin", tip: t };
    // Read aloud (#guide-status): the task sentence alone.
    out.voice = out.bold;
    return out;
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
    const r = reveal(s), out = [], late = highest(s) >= 5 || (s.rebirths || 0) > 0;
    // The first journey's ember opens the bench under card 4's hand: its own notice waits for an ember of the wallet.
    const journeyBench = s.firstJourney?.ember === 1 && !embers(s) && !wallet(s)?.fit;
    if (!late && r.emberBench && !journeyBench && !words.seen(s, "reveal.ember")) out.push({ id: "reveal.ember", text: "불씨로 장비에 옵션을 새길 수 있다" });
    if (!late && entered(s, 2) && !words.seen(s, "c1.end")) out.push({ id: "c1.end", text: "대장간 작업대가 늘었다" });
    if (!late && r.guardsRisk && !words.seen(s, "reveal.guards")) out.push({ id: "reveal.guards", text: "가호: 하락·파괴를 막는다" });
    return out;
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
