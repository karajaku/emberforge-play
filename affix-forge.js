"use strict";

function createAffixForge({
  rules,
  blades,
  outfit,
  forgeItems,
  journeyForge,
  name,
  pay,
  weaponAttack,
  recordGearRetired = () => false,
}) {
  const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
  // GD1: the old hunt's repeating ember (no map revision to seal) reads drop revision 1.
  const dropTables = typeof module !== "undefined" ? require("./drop-tables.js") : DropTables;
  const salvage = typeof module !== "undefined" ? require("./salvage-rules.js") : Salvage;
  const awakening = typeof module !== "undefined" ? require("./gear-awakening.js") : GearAwakening;
  const milestone = [1, 2, 3, 5];
  const materials = [1, 2, 3, 5];
  const craftOutcomes = { 6: "replaced", 7: "rerolled", 8: "removed", 9: "unique", 10: "corrupted" };
  const cardEmbers = [1, 2, 3, 5, 6];
  const fourthCardChance = 0.05;
  function wallet(s) {
    return (s.affixWallet ??= { version: 1, counts: Array(10).fill(0), claimed: [], revision: 0 });
  }
  function grant(s, rank, rng, monsterDrops) {
    const w = wallet(s),
      received = [];
    function credit(n, source) {
      w.counts[n - 1]++;
      received.push({ n, count: 1, source });
    }
    for (let i = 0; i < milestone.length; i++) {
      if (Math.max(s.huntBest, rank) >= milestone[i] && !w.claimed.includes(milestone[i])) {
        w.claimed.push(milestone[i]);
        credit(materials[i], "milestone");
      }
    }
    if (monsterDrops) {
      for (const drop of monsterDrops) {
        w.counts[drop.n-1]++;
        received.push({...drop,count:1,source:"hunt",sourceStage:rank});
      }
    } else {
      const old = dropTables.legacy();
      if (rng() < old["clear.ember"][rank % 5 === 0 ? "fifth" : "normal"]) credit(rules.weighted(old["ember.kindWeights"], rng) + 1, "hunt");
    }
    return received;
  }
  function journeyEntry(s, source) {
    if (!source.recordId || !s.journeyEconomy) return null;
    const id = "j:" + source.recordId;
    const item = {
      ...source,
      id,
      base: 0,
      rank: source.affixRank || 1,
      mods: source.mods || [],
      promotionGrade: source.grade,
    };
    return {
      id,
      item,
      label: name(source),
      source,
      worn: source === s.weapon,
      deployed: s.field.includes(source),
    };
  }
  function list(s, includeRecordGear = !recordGearRetired(s)) {
    const entries = forgeItems
      .list(s)
      .map(({ id, item, type, wornSlot }) => ({
        id,
        item,
        source: item,
        label: type === "outfit" ? outfit.name(item) : blades.name(item),
        worn: !!wornSlot,
      }));
    if (!includeRecordGear) return entries;
    for (const source of [s.weapon, ...s.bag, ...s.field, ...(s.recordGearRetirement?.weapons || [])]) {
      const entry = journeyEntry(s, source);
      if (entry) entries.push(entry);
    }
    return entries;
  }
  // OB1-B v3.4/v3.5 §9.2: the fitted ember (affixWallet.fit 1 = held, 2 = used) is the one ember of the chapter 1 guarantee
  // map. It uses the ember suited to the worn weapon's line count. On other gear it only adds the first or second line.
  // An already paid offer without a lineRules mark uses its original ember mapping.
  const fitKinds = [1, 2, 3, 5, 6];
  const wornWeapon = entry => !!entry.worn && rules.kindOf(entry.item) === "weapon";
  function fitted(entry, legacyOffer = false, paidBeforeAwakening = false) {
    const item = entry.item;
    if (!wornWeapon(entry)) return [1, 2].find(k => rules.eligible(item, k, blades.modDefs)) || 0;
    const k = (item.mods || []).length;
    const kinds = legacyOffer ? [1, 2, 2, 3, 5, 5, 6] : [1, 2, 3, 5, 5, 5, 6];
    const n = kinds[k];
    const probe = legacyOffer && k === 2 ? { ...item, mods: item.mods.slice(0, 1) } : item;
    return n && rules.eligible(probe, n, blades.modDefs, legacyOffer, paidBeforeAwakening) ? n : 0;
  }
  // The first journey's ember (docs/first-journey-craft/plan.md §5.1): held in firstJourney.ember (1), never in the wallet.
  // It is spent first whenever ember 1 is asked for, by every path (the ember bench, the rail's 옵션 제작, affix:item:<id>).
  const journeyEmber = (s, n, fit) => fit !== 1 && n === 1 && s.firstJourney?.ember === 1;
  // How many of ember n a save holds, the first journey's ember with the wallet's first embers. Every screen counts with this.
  const heldCount = (s, n) => (s.affixWallet?.counts?.[n - 1] || 0) + (n === 1 && s.firstJourney?.ember === 1 ? 1 : 0);
  const linesAfter = (item, n) => (item.mods || []).length + ([1, 2, 3, 5].includes(n) ? 1 : 0);
  // The same for an offer already paid for: its card screen is the first place left to say it.
  function pendingSeals(s) {
    const offer = s.affixWallet?.pending, item = offer && list(s).find(entry => entry.id === offer.id)?.item;
    return !!item && awakening.firstMark(item, linesAfter(item, offer.n));
  }
  function quote(s, id, n, fit) {
    const entry = list(s).find((i) => i.id === id);
    if (!entry) return { id, n, reason: "대상 장비가 없습니다.", count: 0 };
    const journeyCraft = journeyEmber(s, n, fit);
    const fitKind = fit === 1 ? fitted(entry) : 0;
    if (fit === 1) n = fitKind || n;
    const { item, worn } = entry,
      b = s.bladeForge,
      w = s.affixWallet,
      hunt = s.hunt;
    // The next encounter has yet to start. Only operations that add lines can
    // change its gear here, and the updated stats bind on explicit resume.
    const preparingAddition = hunt?.powerHeld === true && [1, 2, 3, 4, 5].includes(n);
    const count = fit === 1 ? (w?.fit === 1 ? 1 : 0) : journeyCraft ? 1 : w?.counts[n - 1] || 0;
    let reason = "";
    const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
    if (n === 9 && journey.requiredItem(s,entry.source)) reason = journey.protectedReason;
    else if (n === 9 && item.locked) reason = salvage.lockedMessage;
    else if (n === 9 && awakening.uniqueBlock(item)) reason = awakening.uniqueBlock(item);
    else if (item.mods && !rules.validLines(item, blades.modDefs)) reason = "기존 옵션 구성을 확인하세요.";
    else if (item.corrupted) reason = "타락한 장비입니다.";
    else if (
      entry.deployed ||
      item.soulChoice ||
      item.work ||
      item.finalTrial ||
      id === b.deployed ||
      id === b.extraDeployed
    )
      reason = "배치·진행 중인 공정을 확인하세요.";
    else if (
      !preparingAddition &&
      ((entry.source.recordId && entry.source.recordId === hunt?.weaponKey) ||
        [hunt?.bladeId, hunt?.armorId, ...(hunt?.affixGearIds || [])].includes(id) ||
        (hunt && !hunt.affixGearIds && worn && item.kind))
    )
      reason = "사냥이 끝난 후 사용할 수 있습니다.";
    else if (n === 9 && worn) reason = "파괴될 수 있어 착용 해제 후 사용할 수 있습니다.";
    else if (journeyCraft && (entry.source.firstForestItem !== journey.craft.item || (item.mods || []).length))
      reason = "첫불씨는 나무검에 새깁니다.";
    else if ((n === 5 || (fit === 1 && !fitKind && wornWeapon(entry))) && item.mods?.length >= 3 && item.mods.length < 6 && awakening.full(item))
      reason = awakening.fullMessage;
    else if (fit === 1 && !fitKind)
      reason = item.unique && wornWeapon(entry) ? "유니크에는 쓸 수 없습니다." : "맞춤 불씨는 착용 무기나, 일반·1옵션 매직에 씁니다.";
    else if (fit !== 1 && !rules.eligible(item, n, blades.modDefs)) reason = "옵션 수 또는 장비 상태가 맞지 않습니다.";
    else if (!count) reason = "재료가 부족합니다.";
    const token = JSON.stringify([
      id,
      item,
      w?.revision || 0,
      worn,
      b.deployed,
      b.extraDeployed,
      hunt?.id,
      hunt?.wave,
      hunt?.powerHeld === true,
      s._save?.generation,
      s.firstJourney?.ember,
    ]);
    // journey 1: the first journey's ember, one of the same three fixed cards, picked on the card screen and written by the
    // one command that carries it (docs/first-craft-cards/plan.md §6.2): nothing is stored while the player picks.
    // deferred 1: a boss fight is on, bound before this craft; the line counts from the next fight (plan §7).
    return { id, item, n, count, reason, token, cardChoice:cardEmbers.includes(n), ...(fit === 1 ? { fit: 1 } : {}),
      // seals: this work leaves the piece its first slot mark, which shuts ember 9 out (docs/awaken-early/plan.md §3.4).
      ...(!reason && awakening.firstMark(item, Math.max((item.mods || []).length, linesAfter(item, n))) ? { seals: 1 } : {}),
      ...(journeyCraft ? { journey: 1, cards: [...journey.craft.cards],
        ...(s.mapHunt?.run?.firstJourney === "boss" ? { deferred: 1 } : {}) } : {}) };
  }
  function cardBase(item, removedIndex) {
    const mods = [...(item.mods || [])];
    const removed = removedIndex === null ? null : mods.splice(removedIndex, 1)[0];
    return { base: { ...item, mods }, excluded: removed && rules.familyOf(removed) };
  }
  function rollCard(item, offer, rng, style) {
    const { base, excluded } = cardBase(item, offer.removedIndex);
    const available = rules.cardCandidates(base, excluded, style)
      .filter(key => !offer.cards.some(card => card.mod.key === key));
    if (!available.length) throw new RangeError("No alternate ember card");
    const key = available[Math.floor(rng() * available.length)];
    return rules.rollMod(base, key, rng);
  }
  function openCards(s, q, rng) {
    const w = wallet(s);
    const removedIndex = q.n === 6 ? Math.floor(rng() * q.item.mods.length) : null;
    const operationId = [s._save?.generation || s.created, q.id, w.revision + 1].join(":");
    const pending = { id:q.id, n:q.n, operationId, removedIndex, cards:[], ...(q.fit === 1 ? { fit:1 } : {}) };
    if (q.n === 3 || (q.n === 5 && q.item.mods.length === 3)) pending.lineRules = 1;
    if (q.n === 5 && awakening.managed(q.item)) pending.awakeningRules = 1;
    const size = rng() < fourthCardChance ? 4 : 3;
    while (pending.cards.length < size) {
      pending.cards.push({ mod:rollCard(q.item, pending, rng, s.bladeForge.style), used:false });
    }
    if (q.fit === 1) w.fit = 2;
    else w.counts[q.n - 1]--;
    w.version = 2;
    w.revision++;
    w.pending = pending;
    return { ok:true, pending:true, consumed:1, operationId, id:q.id, n:q.n, message:"새길 카드를 고르세요." };
  }
  function validPending(s) {
    const w = s.affixWallet, offer = w.pending;
    // Already paid offers keep their valid target and cards under the line rules at the time of purchase.
    if (offer?.lineRules !== undefined && offer.lineRules !== 1) return false;
    const legacyOffer = offer?.lineRules === undefined;
    const paidBeforeAwakening = offer?.awakeningRules === undefined;
    if (!paidBeforeAwakening && (offer.awakeningRules !== 1 || offer.n !== 5)) return false;
    if (offer?.fit !== undefined && (offer.fit !== 1 || w.fit !== 2 || !fitKinds.includes(offer.n))) return false;
    const entry = list(s, true).find(e => e.id === offer.id);
    const fitEntry = offer?.fit === 1 ? entry : null;
    if (!offer || !cardEmbers.includes(offer.n) || typeof offer.operationId !== "string" ||
        !Array.isArray(offer.cards) || ![3,4].includes(offer.cards.length)) return false;
    const item = entry?.item;
    // A fitted offer is checked against the plan (A) table for the item it was opened on (the worn weapon stays worn: every
    // other command is refused while an offer is open).
    if (!item || (!paidBeforeAwakening && !awakening.managed(item)) ||
        (fitEntry ? fitted(fitEntry, legacyOffer, paidBeforeAwakening) !== offer.n :
          !rules.eligible(item, offer.n, blades.modDefs, legacyOffer, paidBeforeAwakening))) return false;
    const index = offer.removedIndex;
    if (offer.n === 6 ? !Number.isInteger(index) || index < 0 || index >= item.mods.length : index !== null) return false;
    const {base, excluded} = cardBase(item, index);
    // Offers already paid for may contain options retired from new card draws.
    const keys = new Set(rules.candidates(base, excluded, true));
    return offer.cards.every(card => card && typeof card.used === "boolean" &&
      card.mod && Object.keys(card.mod).length === 3 && keys.delete(card.mod.key) && rules.validLines({...base, mods:[...base.mods, card.mod]}, blades.modDefs));
  }
  function cardAction(s, action, arg, rng) {
    const w = s.affixWallet, offer = w?.pending;
    if (!offer || arg?.operationId !== offer.operationId || arg.revision !== w.revision ||
        !Number.isInteger(arg.index) || !offer.cards[arg.index])
      return {ok:false, message:"현재 카드를 다시 확인하세요."};
    if (!validPending(s)) return {ok:false, message:"저장된 세공 후보를 확인하세요."};
    const entry = list(s).find(e => e.id === offer.id);
    const card = offer.cards[arg.index];
    if (action === "affixReroll") {
      if (card.used) return {ok:false, message:"이미 다시 뽑은 카드입니다."};
      card.mod = rollCard(entry.item, offer, rng, s.bladeForge.style);
      card.used = true;
      w.revision++;
      return {ok:true, pending:true, message:"카드 한 장을 다시 뽑았습니다."};
    }
    const before = structuredClone(entry.item);
    const {base:item} = cardBase(before, offer.removedIndex);
    item.mods.push({...card.mod});
    if (!item.mods.some(m => m.ascended)) delete item.ascended;
    writeItem(s, entry.source, offer.id, item);
    w.revision++;
    delete w.pending;
    return {ok:true, id:offer.id, n:offer.n, operationId:offer.operationId, consumed:0, before, item,
      outcome:craftOutcomes[offer.n] || "added", kind:"win", message:"선택한 옵션을 새겼습니다."};
  }
  function designate(s, id, key, rng) {
    const entry = list(s).find(e => e.id === id);
    const w = s.affixWallet, q = quote(s,id,3);
    if (!entry || q.reason || w?.pending || !Number.isSafeInteger(w?.revision + 1) ||
        !rules.candidates(entry.item).includes(key)) return {ok:false,message:"지정 세공할 장비를 다시 확인하세요."};
    const before = structuredClone(entry.item), item = {...before, mods:[...before.mods, rules.rollMod(before,key,rng)]};
    if (!rules.validLines(item,blades.modDefs)) return {ok:false,message:"현재 옵션 구성에는 새길 수 없습니다."};
    writeItem(s, entry.source, id, item);
    w.counts[2]--;
    w.revision++;
    return {ok:true,id,n:3,consumed:1,before,item,kind:"win",outcome:"added",message:"세 번째 옵션을 새겼습니다."};
  }
  function use(s, arg, rng) {
    const { id, n, token, fit } = arg || {}, q = quote(s, id, n, fit);
    if (fit !== undefined && (fit !== 1 || (n !== undefined && n !== q.n)))
      return { ok:false, message:"맞춤 불씨는 착용 무기나, 일반·1옵션 매직에 씁니다." };
    if (q.reason || token !== q.token) return { ok:false, message:q.reason || "장비가 바뀌었습니다." };
    if (q.journey) return journey.craft.cards.includes(arg.card) ? craftFirst(s, q, arg.card) :
      { ok:false, message:"새길 카드를 고르세요." };
    if (cardEmbers.includes(q.n)) return openCards(s, q, rng);
    const before = structuredClone(q.item),
      result = rules.apply(before, n, rng, blades.modDefs);
    if (!result.ok) return { ok: false, message: "재료를 사용할 수 없습니다." };
    const entry = list(s).find((e) => e.id === id),
      item = result.item;
    if (!item) {
      const journey = typeof module !== "undefined" ? require("./first-journey.js") : FirstJourney;
      if (journey.requiredItem(s,entry.source)) return {ok:false,message:journey.protectedReason};
      const rack = s.bladeForge;
      const inventory = [rack.items, rack.armors, rack.outfit?.items, s.bag].find((items) =>
        items?.includes(entry.source),
      );
      if (!inventory) return { ok: false, message: "착용 장비를 확인하세요." };
      inventory.splice(inventory.indexOf(entry.source), 1);
    } else {
      writeItem(s, entry.source, id, item);
    }
    const w = wallet(s);
    w.counts[n - 1]--;
    w.revision++;
    return {
      ok: true,
      id,
      n,
      consumed: 1,
      operationId: [s._save?.generation || s.created, id, w.revision].join(":"),
      outcome: item ? craftOutcomes[n] || "added" : "destroyed",
      kind: item ? "win" : "loss",
      before,
      item,
      message: rules.currency[n - 1] + (item ? " 사용 · 옵션 " + item.mods.length + "개" : " 사용 · 장비 파괴"),
    };
  }
  // The first journey's ember: the picked card's fixed line on the wooden sword, at once (plan §5.2-3,
  // docs/first-craft-cards/plan.md §6.2). The wallet is not touched.
  function craftFirst(s, q, card) {
    const entry = list(s).find((e) => e.id === q.id), before = structuredClone(q.item);
    const def = rules.defs[card];
    const item = { ...structuredClone(q.item), mods: [{ key: card, tier: 1, value: def.fixed }] };
    writeItem(s, entry.source, q.id, item);
    // A save holding crafted gear keeps a wallet (the save check asks for one). It stays empty: no count, no revision, so
    // the graduate's guarantee map (MapExpedition.neverHeldEmber) and the chapter guide's `crafted` are unchanged.
    wallet(s);
    s.firstJourney.ember = 2;
    return { ok: true, id: q.id, n: 1, consumed: 1, journey: 1, ...(q.deferred ? { deferred: 1 } : {}),
      operationId: [s._save?.generation || s.created, q.id, "first-ember"].join(":"),
      outcome: "added", kind: "win", before, item, card, message: "첫불씨 사용 · " + def.name + " 새김" };
  }
  function writeItem(s, target, id, item) {
    // The record sword (j:) is never taken apart, so it carries no mark; first-journey gear shows
    // its own line (forge-item-rules investment) and needs none.
    if (!id.startsWith("j:") && !target.firstForestItem) salvage.markCrafted(s, target);
    awakening.retainLimit(item, Math.max(target.mods?.length || 0, item.mods.length));
    if (item.awakeningFloor !== undefined) target.awakeningFloor = item.awakeningFloor;
    target.affixVersion = 1;
    target.mods = item.mods;
    if (id.startsWith("j:")) target.affixRank = item.rank;
    for (const k of ["unique", "uniqueStats", "corrupted", "sockets"])
      if (item[k] !== undefined) target[k] = item[k];
    if (!target.mods.some((m) => m.ascended)) delete target.ascended;
  }
  function growth(s, id) {
    const entry = list(s).find((e) => e.id === id);
    if (!entry || rules.kindOf(entry.item) !== "weapon" || !s.journeyEconomy) return null;
    const j = id.startsWith("j:"),
      item = entry.item;
    const grade = j ? item.grade : item.promotionGrade || 0;
    const level = j ? item.level : (item.growthLevel ?? item.level);
    const view = j
      ? { ...s, weapon: entry.source }
      : { ...s, weapon: { ...item, recordId: s.swordRecord.id, grade, level } };
    const plan = journeyForge(view, "weapon");
    if (!plan) return null;
    return {
      ...plan,
      grade,
      level,
      canForge: (!j || entry.worn) && plan.next > level && (j || level >= 20) && !item.work && !item.finalTrial,
      canPromote: (!j || entry.worn) && plan.canPromote && !item.work && !item.finalTrial,
    };
  }
  function grow(s, act, arg, rng) {
    const id = arg?.id,
      q = quote(s, id, 1),
      plan = growth(s, id);
    if (!plan || !q.token || arg.token !== q.token)
      return { ok: false, message: "승급할 검을 다시 선택하세요." };
    const entry = list(s).find((e) => e.id === id),
      target = entry.source,
      j = id.startsWith("j:");
    if (entry.deployed) return { ok: false, message: "배치한 검을 먼저 회수하세요." };
    if (act === "affixEquip") {
      if (j) wallet(s).journeyId = id;
      else {
        if (id === s.bladeForge.deployed || id === s.bladeForge.extraDeployed)
          return { ok: false, message: "배치한 검을 회수하세요." };
        s.bladeForge.equipped = id;
        delete wallet(s).journeyId;
      }
      wallet(s).revision++;
      return { ok: true, message: "사냥에 착용했습니다." };
    }
    if (s.bladeForge.deployed === id || s.bladeForge.extraDeployed === id)
      return { ok: false, message: "배치한 검을 먼저 회수하세요." };
    if (act === "affixPromote") {
      if (!plan.canPromote || ![0, 1, 2, 3].includes(arg.trait ?? 0))
        return { ok: false, message: "재련 단계와 공정을 확인하세요." };
      for (const m of target.mods || []) if (!rules.defs[m.key]) m.migrationGrade ??= plan.grade;
      if (j) target.grade++;
      else {
        target.promotionGrade = plan.grade + 1;
        target.growthLevel = plan.level;
      }
      if (plan.grade === 1) target.journeyTrait = arg.trait ?? 0;
      wallet(s).revision++;
      return {
        ok: true,
        message: "승급 완료 · 옵션 " + (1 + (plan.grade + 1) / 10).toFixed(2) + "배",
        promotion: { from: plan.grade, to: plan.grade + 1 },
      };
    }
    if (!plan.canForge || s.gold < plan.cost) return { ok: false, message: "재련 조건과 골드를 확인하세요." };
    pay(s, plan.cost);
    wallet(s).revision++;
    if (plan.success < 100 && rng() >= plan.success / 100)
      return { ok: true, message: "재련 실패 · 단계 유지" };
    if (j) target.level = plan.next;
    else target.growthLevel = plan.next;
    return {
      ok: true,
      message:
        "재련 +" +
        plan.next +
        " / " +
        plan.threshold +
        (plan.grade === 3 ? " · 최고 단계 기록" : " · 승급 준비") +
        " · 전투 수치 변화 0",
    };
  }
  function retireRecordOffer(s) {
    const w = s.affixWallet;
    if (!w) return;
    delete w.journeyId;
    const offer = w.pending;
    if (!offer?.id.startsWith("j:")) return;
    if (offer.fit === 1) w.fit = 1;
    else if (w.counts[offer.n - 1] < Number.MAX_SAFE_INTEGER) w.counts[offer.n - 1]++;
    else s.recordGearRetirement.refundEmber = offer.n;
    delete w.pending;
  }
  function releaseRetiredEmber(s) {
    const retirement = s.recordGearRetirement, n = retirement?.refundEmber;
    if (n && s.affixWallet.counts[n - 1] < Number.MAX_SAFE_INTEGER) {
      s.affixWallet.counts[n - 1]++;
      delete retirement.refundEmber;
    }
  }
  function battleWeapon(s) {
    if (!recordGearRetired(s)) {
      const j = journeyEntry(s, s.weapon);
      if (j && s.affixWallet?.journeyId === j.id) return { ...j.item, boundAttack: weaponAttack(s.weapon) };
    }
    return blades.current(s);
  }
  return { list, quote, pendingSeals, use, designate, cardAction, validPending, growth, grow, grant, battleWeapon, wallet, heldCount,
    retireRecordOffer, releaseRetiredEmber };
}

if (typeof module !== "undefined") module.exports = createAffixForge;
