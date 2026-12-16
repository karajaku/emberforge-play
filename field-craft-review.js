"use strict";

// A short-lived observation of the first permanent craft, using the field's own hero binding.
function createFieldCraftReview(game) {
  const fields = {
    SN01:{label:"공격 간격", read:run => run.hero.intervalMs, show:value => (value / 1000).toFixed(2), unit:"초"},
    PN01:{label:"기본 공격력", read:run => run.hero.attack, show:value => Number(value.toFixed(2))},
    PN02:{label:"기본 공격력", read:run => run.hero.attack, show:value => Number(value.toFixed(2))},
    PN05:{label:"최대 체력", read:run => run.maxHp, show:value => value},
    PN06:{label:"최대 체력", read:run => run.maxHp, show:value => value},
  };
  const duration = 4200;
  const snapshot = s => game.mapSnapshot(s, {armorRule:2, heroLevel:game.heroLevel.BASE});
  const level = s => [s.heroLevel?.level ?? 1, ...game.heroLevel.choices.map(key => s.heroLevel?.counts?.[key] ?? 0)];
  const binding = (s, hero) => JSON.stringify([hero, level(s), s.bladeForge?.outfit?.equipped, game.firstJourney.trainingSteps(s)]);
  const withFormerItem = (s, item) => {
    const restore = items => items?.map(owned => owned.id === item.id ? item : owned);
    const rack = s.bladeForge, outfit = rack.outfit;
    return {...s, bladeForge:{...rack, items:restore(rack.items), armors:restore(rack.armors),
      ...(outfit ? {outfit:{...outfit, items:restore(outfit.items)}} : {})}};
  };

  let pending = null, result = null;
  function clear() { pending = result = null; }
  function arm(s, receipt) {
    if (!s.mainEntry || !receipt.ok || receipt.outcome !== "added" || receipt.journey || !receipt.operationId) return false;
    const {item, before, id} = receipt;
    if (before?.id !== id || item?.id !== id || before.mods.length !== 0 || item.mods.length !== 1) return false;
    const key = item.mods[0].key;
    if (!fields[key] || !game.affixList(s).some(entry => entry.id === id && entry.worn)) return false;
    const after = snapshot(s), former = snapshot(withFormerItem(s, before));
    pending = {key, after, former, binding:binding(s, after), tier:game.mapStage(s), runId:null, lastStrike:null};
    result = null;
    return true;
  }
  function observe(s, run, command, now) {
    if (!pending || !command.ok || !run) return false;
    const next = s.mapHunt?.run;
    const {key, after, former, tier, runId} = pending;
    if (run.stage !== "field" || run.phase !== "combat" || run.version < game.mapRules.stageVersion ||
        run.tier !== tier || next?.id !== run.id || (runId && runId !== run.id) ||
        (key === "SN01" && (run.hero.lowHpIntervalMs || (run.threat?.effects?.fatigue ?? 1) !== 1))) {
      clear();
      return false;
    }
    pending.runId = run.id;
    const hits = command.mapHits || [];
    if (!hits.length) return false;
    if (binding(s, snapshot(s)) !== pending.binding) { clear(); return false; }

    const field = fields[key];
    if (!pending.values) {
      const previous = structuredClone(run), current = structuredClone(run);
      game.mapRules.rearmField(previous, former);
      game.mapRules.rearmField(current, after);
      const actual = field.read(run), from = field.show(field.read(previous)), to = field.show(actual);
      if (field.read(current) !== actual || from === to) { clear(); return false; }
      pending.values = {actual, fact:field.label + " " + from + " → " + to + (field.unit || "")};
    }
    const {actual, fact} = pending.values;
    const main = hits.filter(hit => hit.side === "player" && !hit.secondary);
    let observed = key === "PN05" || key === "PN06" || main.length > 0;
    if (key === "SN01") {
      observed = false;
      for (const hit of main) {
        const last = pending.lastStrike;
        const ordinary = hit.skill === "strike" && hit.damage > 0 && !hit.critical;
        if (ordinary && last?.enemyId === hit.enemyId && hit.at - last.at === actual) observed = true;
        pending.lastStrike = ordinary && !hit.defeated ? hit : null;
      }
    }
    if (!observed) return false;
    pending = null;
    result = {fact, until:now + duration, binding:binding(s, after), tier};
    return true;
  }
  function invalidate(s) {
    const ready = pending ?? result;
    if (ready && (game.mapStage(s) !== ready.tier || binding(s, snapshot(s)) !== ready.binding)) clear();
  }
  function read(s, allowed, now) {
    if (!result) return "";
    if (!allowed || now >= result.until || game.mapStage(s) !== result.tier || binding(s, snapshot(s)) !== result.binding) {
      result = null;
      return "";
    }
    return result.fact;
  }
  return {arm, observe, clear, invalidate, read, duration};
}

if (typeof module !== "undefined") module.exports = createFieldCraftReview;
