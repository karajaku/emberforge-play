"use strict";
// HL1 (docs/hero-level-design.md): the hero's own level. Map kills pay experience; a level-up raises the hero's
// health on its own and lets the player pick one of three permanent bonuses. Health no longer comes from the
// chest armour's base and enhancement (armour rule 2): it comes from the level. Every number lives here, and the
// map, the other fights, the save checks and the balance tables all call these functions, never a copy.
const HeroLevel = (() => {
  // §5.1 experience: a regular pays e(t) = perKill × t^stageExp, a boss bossWeight regulars; L → L+1 needs N × L^p.
  const xp = Object.freeze({perKill:10, stageExp:1, bossWeight:10, needBase:150, needExp:2});
  // §5.4 defeat: a map at fromTier or above lost at zero health takes share × need(L), never below the level's start.
  const penalty = Object.freeze({share:.08, fromTier:20});
  // §5.2.1 health (raw equipment units): the level's own health and one 'life' pick.
  const life = Object.freeze({base:170, early:34.5, perLevel:3.2, pick:12});
  // §5.2.3 the three bonuses and their caps (added, never multiplied). v5 §5.7.4: life 18 → 12, guard 15 → 25; gate B adjustment 2 (PD): 14 and 15 failed on new seeds, 12 kept.
  const bonus = Object.freeze({attack:.04, life:life.pick, guard:25});
  const choices = Object.freeze(["attack", "life", "guard"]);
  const cap = 25, CAP = cap * choices.length;
  const BASE = Object.freeze({level:1, counts:Object.freeze({attack:0, life:0, guard:0})});

  const int = (v, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= min && v <= max;
  const obj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const need = level => Math.round(xp.needBase * Math.pow(level, xp.needExp));
  const killXp = tier => Math.round(xp.perKill * Math.pow(tier, xp.stageExp));
  const bossXp = tier => xp.bossWeight * killXp(tier);
  // What a map pays for its kills so far: the map recomputes it from the kill count, so nothing is paid twice.
  const runXp = (tier, kills, bossWins) => killXp(tier) * (kills + xp.bossWeight * bossWins);
  // BC1 (docs/tutorial-guide/plan-boss.md §5.2, §5.5): map version 13. X(t), the experience of one old map (60 regulars and
  // three bosses), is spread over the stage's reference count N(t) of regular kills; the stage boss's first win pays the share β.
  const stageXp = tier => runXp(tier, 60, 3);
  const fieldXp = (tier, count) => Math.round(stageXp(tier) / count);
  const bossFirstXp = (tier, share) => Math.round(share * stageXp(tier));
  const picksAt = level => Math.min(level - 1, CAP);
  function advance(level, points, gain) {
    let l = level, x = points + gain;
    while (x >= need(l)) { x -= need(l); l++; }
    return {level:l, xp:x};
  }
  const healthAt = level => life.base + life.early * Math.min(level - 1, 2) + life.perLevel * Math.max(0, level - 3);
  // The hero's health before equipment options: the level's health and the 'life' picks.
  const baseHealth = (level, nLife) => healthAt(level) + life.pick * nLife;
  // Raw health in the exact order of the equipment rules (affix-combat apply, then the cloak), so a map and its
  // save check rebuild the same integer. parts: {flat, bonus, lining, cloak} from the worn equipment.
  const rawHp = (parts, level, nLife) =>
    Math.round(((baseHealth(level, nLife) + parts.flat) * (1 + parts.bonus / 100) * parts.lining) * parts.cloak);
  // Map health: the unit conversion of HeroUnits.bind, rounding included.
  const mapHp = (parts, level, nLife, units) => Math.max(1, Math.round(rawHp(parts, level, nLife) * units.health));
  const attackFactor = counts => 1 + bonus.attack * counts.attack;
  const sum = counts => choices.reduce((n, key) => n + counts[key], 0);
  // The reference spread of n picks: attack, life, guard in turn, a capped bonus skipped. The balance table and
  // the reference picker use this one function.
  function mixCounts(n) {
    const counts = {attack:0, life:0, guard:0};
    let left = Math.min(n, CAP), i = 0;
    while (left > 0) {
      const key = choices[i++ % choices.length];
      if (counts[key] < cap) { counts[key]++; left--; }
    }
    return counts;
  }
  const damageKeys = ["attack", "strike", "heavy", "counter", "rupture", "minDamage", "maxDamage"];
  // Outside a map: the level on the equipment build (raw units, integers as before).
  function applyRaw(stats, counts) {
    const f = attackFactor(counts), out = {...stats};
    if (counts.attack) {
      for (const key of damageKeys) if (Number.isFinite(out[key])) out[key] = Math.round(out[key] * f);
      if (out.fixedAttack !== undefined) out.fixedAttack *= f;
      if (out.affix?.bleedPower !== undefined)
        out.affix = {...out.affix, bleedPower:Number.isInteger(out.affix.bleedPower) ? Math.round(out.affix.bleedPower * f) : out.affix.bleedPower * f};
    }
    if (counts.guard) out.armorRating = out.armorRating + bonus.guard * counts.guard;
    return out;
  }
  // A map: the level-free bound hero plus the level's health and the picks. Entry and every level-up call this,
  // and the save check rebuilds the hero with it.
  function applyMap(heroBase, parts, level, counts, units) {
    const hero = JSON.parse(JSON.stringify(heroBase)), st = hero.bladeCombat, f = attackFactor(counts);
    const hp = mapHp(parts, level, counts.life, units);
    st.hp = hp; hero.hp = hp;
    if (counts.attack) {
      for (const key of damageKeys) st[key] *= f;
      if (st.fixedAttack !== undefined) st.fixedAttack *= f;
      if (st.affix?.bleedPower !== undefined) st.affix.bleedPower *= f;
      for (const key of ["attack", "minDamage", "maxDamage"]) hero[key] *= f;
    }
    if (counts.guard) st.armorRating += bonus.guard * counts.guard;
    return hero;
  }
  const fresh = () => ({version:1, level:1, xp:0, counts:{attack:0, life:0, guard:0}, pending:0});
  const validCounts = c => obj(c) && Object.keys(c).length === 3 && choices.every(key => int(c[key], 0, cap));
  function valid(h) {
    return obj(h) && Object.keys(h).length === 5 && h.version === 1 && int(h.level, 1, 1e6) && int(h.xp, 0) && h.xp < need(h.level) &&
      validCounts(h.counts) && int(h.pending, 0) && sum(h.counts) + h.pending === picksAt(h.level);
  }
  const validParts = p => obj(p) && Object.keys(p).length === 4 && Number.isFinite(p.flat) && p.flat >= 0 && p.flat <= 10000 &&
    Number.isFinite(p.bonus) && p.bonus >= 0 && p.bonus <= 300 && Number.isFinite(p.lining) && p.lining >= 1 && p.lining <= 1.2 + 1e-9 &&
    (p.cloak === 1 || p.cloak === .9);
  // The level a fight uses: "current" reads the save, BASE is level 1 with no picks, or an explicit {level, counts}.
  function resolve(s, which = "current") {
    if (which === "current") return s?.heroLevel && valid(s.heroLevel) ? s.heroLevel : BASE;
    return which || BASE;
  }
  // §5.4: the experience a lost map takes. Retreats and maps below fromTier take nothing.
  const loss = (h, tier) => tier >= penalty.fromTier ? Math.min(h.xp, Math.round(penalty.share * need(h.level))) : 0;
  return {xp, penalty, life, bonus, choices, cap, CAP, BASE, need, killXp, bossXp, runXp, stageXp, fieldXp, bossFirstXp, picksAt, advance, healthAt, baseHealth,
    rawHp, mapHp, attackFactor, sum, mixCounts, applyRaw, applyMap, fresh, valid, validCounts, validParts, resolve, loss};
})();
if (typeof module !== "undefined") module.exports = HeroLevel;
