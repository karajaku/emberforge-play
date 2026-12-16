"use strict";

// One optional comparison after a Rare is actually equipped.
function createNextGearGuide(game) {
  const parts = {blade:"weapon", chest:"armor"};
  const label = {weapon:"무기", armor:"흉갑"};
  const rare = item => item?.mods?.length >= 3 && game.blades.itemRarity(item).key === "rare";
  const armed = s => s.mainEntry?.nextGear;
  function worn(s, slot) {
    const rack = s.bladeForge;
    if (slot === "weapon") {
      if (s.affixWallet?.journeyId && s.affixWallet.journeyId === "j:" + s.weapon?.recordId) return s.weapon;
      return rack?.items.find(item => item.id === rack.equipped);
    }
    if (slot === "armor") return rack?.armors?.find(item => item.id === rack.armorEquipped);
    return rack?.outfit?.items?.find(item => item.id === rack.outfit.equipped[slot]);
  }
  function rareSlot(s) {
    return ["weapon", "armor", ...Object.keys(s.bladeForge?.outfit?.equipped ?? {})].find(slot => rare(worn(s, slot)));
  }
  const slotFor = entry => parts[entry?.type];
  function view(s, slot, item) {
    const rack = s.bladeForge;
    if (slot === "armor")
      return {...s, bladeForge:{...rack, armorEquipped:item.id,
        armors:rack.armors.map(old => old.id === item.id ? item : old)}};
    const wallet = s.affixWallet && {...s.affixWallet};
    if (wallet) delete wallet.journeyId;
    return {...s, affixWallet:wallet, bladeForge:{...rack, equipped:item.id,
      items:rack.items.map(old => old.id === item.id ? item : old)}};
  }

  function comparison(s, slot, item, current, pressured) {
    const after = game.profilePower(view(s, slot, item));
    if (after.power === null || current.power === null || after.power < current.power) return null;
    const before = current.hero, hero = after.hero;
    const hp = hero.hp - before.hp, guard = hero.bladeCombat.armorRating - before.bladeCombat.armorRating;
    const attack = hero.attack - before.attack, pace = before.intervalMs - hero.intervalMs;
    const favorsSurvival = hp > 0 && guard >= 0 || guard > 0 && hp >= 0;
    const favorsAttack = hero.attack / hero.intervalMs > before.attack / before.intervalMs && (attack > 0 || pace > 0);
    if (pressured && !favorsSurvival || !favorsSurvival && !favorsAttack) return null;
    if (favorsSurvival && (pressured || !favorsAttack))
      return hp >= 1 ? "최대 체력 +" + Math.round(hp) : guard >= 1 ? "방어도 +" + Math.round(guard) : null;
    if (attack >= .01) return "기본 공격력 +" + Number(attack.toFixed(2));
    return pace >= 10 ? "공격 간격 " + Number((pace / 1000).toFixed(2)) + "초 감소" : null;
  }

  function candidate(s) {
    const record = armed(s), run = s.mapHunt?.run;
    if (!record?.ready || record.end || !rare(worn(s, record.slot)) || run?.stage !== "field" ||
        run.phase !== "combat" || s.affixWallet?.pending || game.mapGauge(s)?.open) return null;
    const current = game.profilePower(s), last = s.mapHunt?.last;
    const pressured = run.hp < .6 * run.maxHp || (last?.stage === "field" && last.tier === run.tier && last.won === false);
    const entries = game.forgeItems.list(s);
    for (const entry of entries) {
      const slot = slotFor(entry);
      if (!slot || slot === record.slot || entry.wornSlot || entry.item.firstJourneyEmpty) continue;
      if (entry.item.soulChoice || !(game.compareGear(s, entry.item, entry.type).delta > 0)) continue;
      const q = game.forgeItems.quote(s, entry.id);
      if (!q || q.equipBlocked) continue;
      const fact = comparison(s, slot, entry.item, current, pressured);
      if (fact) return {id:entry.id, mode:"compare", slot, fact, label:label[slot]};
    }
    for (const kind of ["weapon", "armor"]) {
      if (kind === record.slot) continue;
      const q = game.fieldGrowth.quote(s, kind);
      if (!q || q.blocked || !q.success || q.drop || q.destroy || !q.item) continue;
      const fact = comparison(s, kind, {...q.item, level:q.item.level + 1}, current, pressured);
      if (fact) return {id:q.id, mode:"enhance", slot:kind, fact, label:label[kind]};
    }
    return null;
  }

  const equip = new Set(["bladeEquip","bladeArmorEquip","forgeItemEquip","outfitEquip","affixEquip"]);
  const increase = new Set(["forgeItemEnhance","fieldGrowthEnhance"]);
  function before(s, action, arg) {
    if (!s.mainEntry || armed(s)?.end || (!equip.has(action) && !increase.has(action))) return null;
    const slot = armed(s)?.slot || rareSlot(s);
    if (!slot) return null;
    const id = typeof arg === "string" ? arg : arg?.id;
    const entry = game.forgeItems.list(s).find(one => one.id === id);
    const targetSlot = slotFor(entry);
    if (!targetSlot || targetSlot === slot) return null;
    if (equip.has(action)) {
      const current = game.profilePower(s);
      if (entry.wornSlot || !(game.compareGear(s, entry.item, entry.type).delta > 0) ||
          !comparison(s, targetSlot, entry.item, current, false)) return null;
    } else if (entry.wornSlot !== (targetSlot === "weapon" ? "weapon" : "chest")) return null;
    return {id, slot:targetSlot, level:entry.item.level};
  }

  function record(s, action, context, result, field) {
    if (!s.mainEntry || !result.ok || armed(s)?.end) return;
    const existing = armed(s);
    if (!existing) {
      const slot = rareSlot(s);
      if (slot) s.mainEntry.nextGear = {slot, ready:false, end:""};
    } else if (action === "mapStep" && field?.stage === "field" && result.mapDrops?.length) existing.ready = true;
    if (!armed(s) || !context) return;
    const now = worn(s, context.slot);
    if (now?.id === context.id && (equip.has(action) ||
        (increase.has(action) && result.outcome === "success" && now.level > context.level)))
      armed(s).end = "improved";
  }
  function defer(s, arg) {
    const record = armed(s);
    const entry = game.forgeItems.list(s).find(one => one.id === arg?.id);
    if (!record?.ready || record.end || !rare(worn(s, record.slot)) || !slotFor(entry) || slotFor(entry) === record.slot)
      return {ok:false, message:"다른 부위 안내가 바뀌었습니다."};
    record.end = "deferred";
    return {ok:true, message:""};
  }
  return {candidate, before, record, defer};
}

if (typeof module !== "undefined") module.exports = createNextGearGuide;
