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
  const noRun = s => !map(s).run && !s.hunt;
  const mapEnded = s => noRun(s) && (!!map(s).last || highest(s) >= 1);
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
  const chest = s => safe(() => G().blades.currentArmor(s), null);
  const food = (s, now) => safe(() => { const w = G().huntingStatus(s, now); return (w.free || 0) + (w.purchased || 0); }, 0);
  const dailyReady = (s, now) => safe(() => { const d = G().day(now); return !(s.day >= d || s.hunting.daily >= d); }, false);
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
  // The strongest wearable upgrade among blades and chests: the largest positive comparison score.
  function better(s) {
    let best = null;
    const rack = s.bladeForge;
    if (!rack) return null;
    const consider = (items, type, slot, worn) => {
      for (const item of items || []) {
        if (item.id === worn?.id) continue;
        const q = safe(() => G().forgeItems.quote(s, item.id), null);
        if (!q || q.equipBlocked) continue;
        const c = safe(() => G().compareGear(s, item, type), null);
        const delta = worn ? (c ? c.delta : 0) : (c ? Math.max(1, c.score) : 1);
        if (delta > 0 && (!best || delta > best.delta)) best = {item, type, slot, delta, from: worn ? c.currentScore : 0, to: c ? c.score : 0};
      }
    };
    consider(rack.items, "blade", "weapon", blade(s));
    consider(rack.armors, "chest", "chest", chest(s));
    return best;
  }
  const enhanced = (s, slot, n) => ((slot === "weapon" ? blade(s) : chest(s))?.level || 0) >= n;
  const riskOf = item => !!item && safe(() => G().blades.dropRate(item) > 0 || G().blades.destroyRate(item) > 0, false);
  const costOf = item => safe(() => G().blades.cost(item), Infinity);

  const words = {
    entered: (s, n) => entered(s, n), stage: (s, n) => highest(s) >= n, enhanced: (s, slot, n) => enhanced(s, slot, n),
    picked: s => levelCounts(s) > 0, ember: hasEmber, emberUsable: s => !!emberTarget(s) || !!wallet(s)?.pending, crafted, noBetter: s => !better(s),
    wearing: (s, slot) => !!(slot === "weapon" ? blade(s) : chest(s)),
    noRun, mapEnded, inRun, levelPhase, pickTurn: s => levelPhase(s) || points(s) > 0, rallyOpen, notRally: s => !rallyOpen(s), notStage: (s, n) => highest(s) < n,
    introPresented: s => !!s.story?.introPresented, intro: (s, n) => (s.story?.intro || 0) >= n,
    seen: (s, id) => seen(s).includes(id), best: (s, n) => (s.best || 0) >= n, rebirths: (s, n) => (s.rebirths || 0) >= n,
  };
  const holds = (s, [word, ...args]) => !!words[word](s, ...args);

  // OB1-B §6.3: the chapter 1 forge target N of G8 (weapon) and G9 (chest), +7 as the PD approved from the §8.4a v3.6
  // measurement (the smallest N that passes both seed sets); the verbs, the reasons and the done checks all read this one number.
  const CHAPTER1_FORGE = 7;

  // ---------- chapter 1 (plan §6.1) ----------
  // say: [who, forge line, hunt line]. counted: part of the {done}/{9} chapter count (G1 and G6 are not).
  const chapters = [
    { id: "c1", no: 1, title: "돌다리", story: "단이네 숯수레가 다시 돌다리를 건너게 숲길을 연다.", goals: [
      { id: "c1.story", verb: "", when: [["noRun"], ["notStage", 1]], done: [["introPresented"], ["intro", 1], ["entered", 1]], target: "intro" },
      { id: "c1.enter", verb: "숲 사냥", verbHunt: "1단계 입장", counted: true,
        say: ["yeonhwa", "숲 입구 무리부터 쫓아내자", "멧돼지부터 쫓아내자"], when: [], done: [["entered", 1]], target: "enter",
        why: "숲 입구의 멧돼지 무리가 돌다리를 막고 있습니다. 1단계 지도에 들어가 무리를 쫓아내세요." },
      // LP1 §6.4: a stop asks (the scene owns that moment) or points are left after it (the Lv button).
      { id: "c1.pick", verb: "능력 고르기", counted: true, when: [["pickTurn"]], done: [["picked"], ["entered", 2]], target: "sheet",
        say: ["yeonhwa", "남겨 둔 힘을 어디에 쓸래?", "Lv 옆에서 써 보렴."],
        why: "레벨이 오르면 능력 포인트가 생깁니다. 공격·체력·방어에 쓰면 계속 남습니다. 바로 고르지 않아도 포인트로 남아 Lv 옆에서 쓸 수 있습니다." },
      { id: "c1.ember", verb: "불씨 줍기", counted: true, when: [["inRun"]], done: [["ember"], ["entered", 2]], target: "none",
        why: "사냥 중에 불씨를 주울 수 있습니다." },
      { id: "c1.boss", verb: "사냥 재개", counted: true, say: ["yeonhwa", "우두머리까지 가 보자", "우두머리까지 가 보자"],
        when: [["inRun"]], done: [["mapEnded"], ["stage", 1]], target: "resume",
        why: "멈춘 지도를 이어 가세요. 마지막 우두머리 고목왕을 쓰러뜨리면 지도를 완주합니다." },
      { id: "c1.equip", verb: "착용", verbHunt: "새 장비 착용", say: ["yeonhwa", "주운 장비가 더 튼튼하구나.", "주운 장비를 살펴보자."],
        when: [["noRun"], ["mapEnded"]], done: [["noBetter"], ["entered", 2]], target: "equip",
        why: "주운 장비 가운데 지금보다 센 것이 있습니다. 강화하기 전에 먼저 갈아입으세요." },
      { id: "c1.craft", verb: "불씨 세공", counted: true, say: ["yeonhwa", "숲 불씨로 무기에 힘을 새기자.", "불씨로 무기를 손보자."],
        sayChest: ["yeonhwa", "숲 불씨로 흉갑을 손보자.", "불씨로 흉갑을 손보자."],
        when: [["noRun"], ["mapEnded"], ["emberUsable"], ["noBetter"]], done: [["crafted"], ["entered", 2]], target: "craft",
        why: "주운 불씨로 착용한 장비에 옵션 한 줄을 새깁니다." },
      { id: "c1.weapon", verb: "무기 강화 +" + CHAPTER1_FORGE, verbHunt: "무기 강화", counted: true, say: ["yeonhwa", "고목왕을 넘게 무기를 벼리자.", "무기부터 벼리자."],
        // GS1 §6.4: once stage 1 is cleared (first try or rally) the lines stop speaking of the boss. bubble: the forge speech.
        sayWon: ["yeonhwa", "2단계 전에 무기를 벼려 두자.", "무기를 벼려 두자."],
        bubble: "고목왕 전에 무기를 +" + CHAPTER1_FORGE + "까지 벼리자.", bubbleWon: "2단계 전에 무기를 +" + CHAPTER1_FORGE + "까지 벼리자.",
        when: [["noRun"], ["mapEnded"], ["noBetter"], ["wearing", "weapon"]], done: [["enhanced", "weapon", CHAPTER1_FORGE], ["entered", 2]], target: "weapon",
        why: "고목왕을 빨리 쓰러뜨리려면 무기를 +" + CHAPTER1_FORGE + "까지 강화하세요.",
        whyWon: "고목왕을 넘었습니다. +" + CHAPTER1_FORGE + "까지는 실패해도 단계가 내려가지 않습니다. 2단계 전에 무기를 강화해 두세요. 건너뛰고 2단계로 가도 됩니다." },
      { id: "c1.chest", verb: "흉갑 강화 +" + CHAPTER1_FORGE, verbHunt: "흉갑 강화", counted: true, say: ["yeonhwa", "고목왕을 버티게 흉갑을 손보자.", "흉갑을 손보고 오자."],
        sayWon: ["yeonhwa", "2단계는 더 세게 친다", "2단계는 더 세게 친다"],
        bubble: "한 번 더 버티게 흉갑을 +" + CHAPTER1_FORGE + "까지 손보자.", bubbleWon: "2단계 전에 흉갑도 +" + CHAPTER1_FORGE + "까지 손보자.",
        when: [["noRun"], ["mapEnded"], ["noBetter"], ["wearing", "chest"]], done: [["enhanced", "chest", CHAPTER1_FORGE], ["entered", 2]], target: "chest",
        why: "흉갑을 +" + CHAPTER1_FORGE + "까지 강화하면 받는 피해가 줄어듭니다.",
        whyWon: "2단계부터 적의 공격이 세집니다. 흉갑을 +" + CHAPTER1_FORGE + "까지 강화하면 받는 피해가 줄어듭니다. 건너뛰고 2단계로 가도 됩니다." },
      { id: "c1.rally", verb: "숲 사냥", verbHunt: "고목왕 설욕", counted: true, say: ["yeonhwa", "이번엔 고목왕을 넘자", "아버지가 저 고목 위에요"],
        sayHuntWho: "dani", when: [["noRun"], ["rallyOpen"]], done: [["stage", 1]], target: "rally",
        why: "준비를 마쳤으면 고목왕에게 곧장 다시 도전하세요. 식량 1개가 듭니다." },
      // Not in the ladder table: the first fall happened before the third boss, so there is no rally (plan §14 v3.1 row).
      { id: "c1.retry", verb: "숲 사냥", verbHunt: "1단계 입장", say: ["yeonhwa", "이번엔 고목왕을 넘자", "이번엔 고목왕을 넘자"],
        when: [["noRun"], ["mapEnded"], ["notRally"]], done: [["stage", 1]], target: "enter",
        why: "준비를 마쳤으면 1단계 지도에 다시 들어가 고목왕까지 가세요." },
      { id: "c1.next", verb: "숲 사냥", verbHunt: "2단계 입장", counted: true, say: ["dani", "다리 너머 지도를 얻었어요", "다리 너머 지도를 얻었어요"],
        when: [["stage", 1]], done: [["entered", 2]], target: "enter2",
        why: "돌다리 너머 2단계 지도로 나가세요." },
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
    if (m.run) return tip("q.resume", "재개", "사냥 재개", "forest", '[data-map-action="resume"]', "진행 중인 지도를 이어 가세요. 숲의 재개 버튼을 눌러야 사냥이 이어집니다.", {fact: m.run.tier + "단계"});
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
    if (up) return tip("q.equip", "착용", "새 장비 착용", "forge", ".thumb-equip", "지금보다 센 장비가 있습니다. 먼저 갈아입으세요.", {item: up.item.id, slot: up.slot, fact: "+" + Math.round(up.delta)});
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
    if (points(s) > 0) return tip("q.level", "능력", "능력 포인트", "forest", "[data-hero-sheet]", pointsLine(points(s)), {fact: "Lv." + s.heroLevel.level});
    if (food(s, now) < 1) return dailyReady(s, now)
      ? tip("q.daily", "보급", "출석 보급", "shop", '[data-open="daily"]', "식량이 없습니다. 상점의 오늘 보급품에서 식량을 받으세요.", {fact: "출석"})
      : tip("q.wait", "대기", "식량 대기", "forest", '[data-open="huntWallet"]', "식량이 없습니다. 비축 식량이 다시 찰 때까지 기다리세요.", {fact: "식량 0"});
    if ((s.unclaimed || 0) >= 1 && (rack?.deployed || rack?.extraDeployed || s.field?.length))
      return tip("q.collect", "수익", "수익 수령", "forest", '[data-act="collect"]', "모인 수익을 받으세요.", {fact: Math.floor(s.unclaimed).toLocaleString("ko-KR") + " G"});
    // GS1 §6.6: without a map for the next stage the guide names the stage that can be entered.
    const top = m.highest || 0, open = (m.tickets || 0) > 0 || top < 1, next = Math.min(open ? top + 1 : top, 60 + 1);
    return tip("q.enter", "입장", next + "단계 입장", "forest", '[data-map-action="start"]',
      open ? next + "단계 지도에 들어가세요." : (top + 1) + "단계 지도가 없습니다. " + top + "단계를 다시 완주해 지도를 얻으세요.", {fact: next + "단계"});
  }
  function tip(id, verb, verbHunt, route, selector, why, extra = {}) {
    return { id, verb, verbHunt, button: verbHunt, route, selector, text: why, who: "", say: "", sayHunt: "", ...extra };
  }

  // ---------- chapter 1 targets ----------
  function chapterTip(s, goal, now) {
    const g = G(), cleared = highest(s) >= 1;
    let say = goal.say || ["", "", ""];
    const base = { id: goal.id, verb: goal.verb, verbHunt: goal.verbHunt || goal.verb, button: goal.verbHunt || goal.verb,
      text: cleared && goal.whyWon || goal.why, fact: "", cleared, sayForge: (cleared && goal.bubbleWon) || goal.bubble || "" };
    const target = {
      enter: () => ({ route: "forest", selector: '[data-map-action="start"]', spots: { forge: '[data-go="forest"]' } }),
      enter2: () => ({ route: "forest", selector: '[data-map-action="start"]', spots: { forge: '[data-go="forest"]' }, fact: "2단계 · 지도 1장" }),
      resume: () => ({ route: "forest", selector: '[data-map-action="resume"]', spots: { forge: '[data-go="forest"]' } }),
      rally: () => ({ route: "forest", selector: '[data-map-action="rally"]', spots: { forge: '[data-go="forest"]' } }),
      equip: () => {
        const up = better(s);
        return { route: "forge", selector: ".thumb-equip", item: up?.item.id, slot: up?.slot,
          fact: up ? "전투력 " + Math.round(up.from).toLocaleString("ko-KR") + "→" + Math.round(up.to).toLocaleString("ko-KR") : "" };
      },
      craft: () => {
        const offer = wallet(s)?.pending;
        const t = offer ? { slot: chest(s)?.id === offer.id ? "chest" : "weapon" } : emberTarget(s);
        if (t?.slot === "chest") say = goal.sayChest;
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
      intro: () => ({ route: "forge", selector: "", open: "intro" }),
      none: () => ({ route: "forest", selector: "" }),
      sheet: () => ({ route: "forest", selector: "[data-hero-sheet]", spots: { forge: '[data-go="forest"]' }, fact: "포인트 " + points(s) }),
    }[goal.target]();
    if (cleared && goal.sayWon) say = goal.sayWon;
    const out = { ...base, ...target, who: say[0], whoHunt: goal.sayHuntWho || say[0], say: say[1], sayHunt: say[2] };
    // Gold or food shortfalls send the player to the real way out, never to an unaffordable press (plan §14).
    if (goal.target === "weapon" || goal.target === "chest") {
      const item = goal.target === "weapon" ? blade(s) : chest(s);
      if (!item) return null;
      const short = costOf(item) - (s.gold || 0);
      if (short > 0) {
        if (food(s, now) >= 1) {
          const t = rallyOpen(s) ? chapterTip(s, chapter1.goals.find(x => x.id === "c1.rally"), now) : chapterTip(s, chapter1.goals.find(x => x.id === "c1.retry"), now);
          const lack = "골드가 " + short.toLocaleString("ko-KR") + " G 모자라구나. 숲에서 더 모아 오렴.";
          return { ...t, who: "yeonhwa", whoHunt: "yeonhwa", say: lack, sayHunt: lack, text: lack,
            fact: "골드 " + short.toLocaleString("ko-KR") + " G 부족" };
        }
        return supply(s, now);
      }
    }
    if (["enter", "enter2", "rally"].includes(goal.target) && food(s, now) < 1) return supply(s, now);
    return out;
  }
  function supply(s, now) {
    return dailyReady(s, now)
      ? tip("c1.daily", "출석 보급", "출석 보급", "shop", '[data-open="daily"]', "식량이 없습니다. 상점의 오늘 보급품에서 식량을 받으세요.")
      : tip("c1.wait", "식량 대기", "식량 대기", "forest", '[data-open="huntWallet"]', "식량이 없습니다. 비축 식량이 다시 찰 때까지 기다리세요.");
  }

  // ---------- public reading ----------
  // The current chapter-1 goal object, or null once the chapter ends.
  function currentGoal(s, bypass = []) {
    s = view(s);
    if (chapterDone(s)) return null;
    for (const goal of chapter1.goals) if (!bypass.includes(goal.id) && !goalDone(s, goal) && goalTurn(s, goal)) return goal;
    return null;
  }
  function completed(s) { s = view(s); return countedGoals.map(g => goalDone(s, g) || chapterDone(s)); }
  function progress(s) {
    const done = completed(s).filter(Boolean).length;
    return { chapter: chapter1.no, title: chapter1.title, done, total: countedGoals.length, finished: chapterDone(s) };
  }
  // Index into lessons of the current counted goal, -1 when chapter 1 is over (kept for the menu).
  function next(s) {
    const goal = currentGoal(s);
    if (!goal) return chapterDone(s) ? -1 : countedGoals.findIndex(g => !goalDone(s, g));
    const i = countedGoals.indexOf(goal);
    return i >= 0 ? i : countedGoals.findIndex(g => !goalDone(s, g));
  }
  // What to do now and where: a read-only target, or null when nothing should be shown
  // (in-map level pick, in-map loot, the opening story).
  function target(s, now = Date.now(), bypass = []) {
    s = view(s);
    if (s.hunt?.exploration?.kind === "cart")
      return tip("cart", "보상 선택", "보상 선택", "forest", "[data-explore-choice]", "수레 보상을 하나 고르세요. 장비와 골드 중 지금 필요한 것을 선택합니다.");
    if (s.hunt) return tip("hunt", "사냥 재개", "사냥 재개", "forest", ".watch-start", "저장된 사냥이 남아 있습니다. 숲의 사냥 버튼으로 이어 가세요. 숲의 재개 버튼을 눌러야 사냥이 이어집니다.");
    if (levelPhase(s)) return null; // the scene itself asks for the pick, in every chapter
    if (chapterDone(s)) return afterChapter(s, now);
    if (inRun(s)) return chapterTip(s, chapter1.goals.find(g => g.id === "c1.boss"), now);
    // LP1 §6.4: points left come after the chapter's own goal (the first pick is c1.pick's).
    const goal = currentGoal(s, bypass);
    if (!bypass.includes("c1.pick") && (!goal || goal.target === "none") && points(s) > 0)
      return tip("c1.level", "능력 포인트", "능력 포인트", "forest", "[data-hero-sheet]", pointsLine(points(s)), {fact: "Lv." + s.heroLevel.level});
    if (!goal || goal.target === "none") return null;
    return chapterTip(s, goal, now);
  }
  const guidance = (s) => target(s);
  // The automatic panel follows the persisted flag; missing means on.
  function prompt(s, now = Date.now()) {
    if (s.apprentice?.auto === false) return null;
    const t = target(s, now);
    if (!t || t.open === "intro") return null;
    const p = progress(s);
    return { ...t, step: next(s), chapter: p, title: t.verbHunt || t.verb, compact: p.finished };
  }

  // ---------- progressive disclosure (plan §11) ----------
  function reveal(s) {
    s = view(s);
    const late = highest(s) >= 5 || (s.rebirths || 0) > 0;
    const rack = s.bladeForge || {};
    const w = wallet(s);
    // A held fitted ember (OB1-B §9.2, affixWallet.fit 1) opens the bench like a counted one: G7 asks for it.
    const bench = late || embers(s) > 0 || w?.fit === 1 || crafted(s) || !!w?.pending;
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
      style: late || (!!rack.style && rack.style !== "heavy"),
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
    if (!late && r.emberBench && !words.seen(s, "reveal.ember")) out.push({ id: "reveal.ember", text: "불씨로 장비에 옵션을 새길 수 있다" });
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
  // Only between maps (the four goals all wait for the map to end; "no better gear" means nothing before that) or once
  // chapter 1 is over. Never removes a value. A save without the field (older build) is filled the same way.
  function ensureLatch(s) {
    const a = s.apprentice || (s.apprentice = {});
    const v = view(s), have = latched(s);
    const open = (noRun(v) && mapEnded(v)) || chapterDone(v);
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
  // FW1's first-weapon guide is merged into the chapter panel (plan §11); kept as a stub for callers.
  const firstWeapon = () => null;
  return { chapters, lessons, restore, completed, next, progress, currentGoal, guidance, target, prompt, reveal, alerts, supply,
    ensureSeen, ensureLatch, markSeen, firstWeapon, CHAPTER1_FORGE, LATCH, words: Object.keys(words) };
})();
if (typeof module !== "undefined") module.exports = Apprentice;
