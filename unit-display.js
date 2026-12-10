"use strict";
// PB1 gate B (docs/poe2-baseline-design.md §7.1, §12.6): the one place the screens turn numbers into the
// researched units. The map of version 10 already fights in them; every other mode computes in the older
// units and only its numbers are shown converted here. Combat power is never converted (PD).
// Nothing here changes a rule: health and damage are rounded for the eye, bars keep the true ratio.
const UnitDisplay = (() => {
  let cached = null, cachedId = null;
  const host = () => (typeof Game !== "undefined" ? Game : null);
  // The units of the newest balance revision (web/map-balance.js), from the starter gear and the research.
  function units() {
    const G = host(), eq = G?.mapEquations;
    if (!eq) return null;
    const id = eq.latest();
    if (cachedId !== id) { cached = eq.units(id); cachedId = id; }
    return cached;
  }
  // Older-unit health (the player's, an enemy's blow) and older-unit damage (the player's, an enemy's health).
  // A positive amount never reads as 0.
  const scaled = (n, k) => {
    if (!Number.isFinite(n) || n <= 0) return n > 0 ? n : 0;
    return k ? Math.max(1, Math.round(n * k)) : n;
  };
  const health = n => scaled(n, units()?.health);
  const damage = n => scaled(n, units()?.damage);
  // Health a fight converted to the new units at admission (the map hero): the rule rounds once the same way.
  const fmt = n => Math.round(n).toLocaleString("ko-KR");
  const tenth = n => (Math.round(n * 10) / 10).toFixed(1);
  // One decimal, rounded away from zero, a trailing .0 dropped (§12.6-2).
  function shortDecimal(n) {
    const v = Math.sign(n) * Math.round(Math.abs(n) * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }
  const eps = 1e-9;
  // A weapon in the new units: a = attack × hit scale, its whole-number range, damage and attacks per second.
  // fixed: the first journey's fixed line (FJ01), which moves the range without widening it. (FJ02·FJ03 are percents and
  // have no unit amount here: they show through the interval and the boss's blow, docs/first-craft-cards/plan.md §9.1.)
  function line({attack, spread = 0, interval, fixed = 0}) {
    const base = attack - fixed;
    const low = Math.max(0, Math.floor(fixed + base * (1 - spread) + eps)), high = Math.ceil(fixed + base * (1 + spread) - eps);
    const dps = attack * 1000 / interval, rate = 1000 / interval;
    return {low, high, dps, rate, interval,
      range: low === high ? fmt(low) : fmt(low) + "–" + fmt(high),
      dpsText: tenth(dps), rateText: (Math.round(rate * 100) / 100).toFixed(2)};
  }
  // The weapon as the map binds it (game.js mapSnapshot): worn armour and outfit included.
  function weaponOf(s, item) {
    const G = host(), u = units();
    // HL1 (C5): the item's own numbers, without the hero's level.
    const st = G.blades.skills(s, item, undefined, undefined, undefined, false, true, {heroLevel: G.blades.levelBase}), kind = item.weaponKind || "sword", haste = st.mods?.haste || 0;
    // FJ02 (docs/first-craft-cards/plan.md §4.2): the same division as game.js mapSnapshot, so the forge and the map agree.
    const base = AttackSpeedCombat.journeyInterval(AttackSpeedCombat.mapTiming(kind, haste).interval, st);
    if (!u) return line({attack: st.attack * (st.hitScale || 1), spread: 0, interval: base});
    return line({attack: st.attack * u.damage * (st.hitScale || 1), spread: u.spread[kind] ?? 0, interval: Math.round(base * u.time),
      fixed: (st.fixedAttack || 0) * u.damage * (st.hitScale || 1)});
  }
  // A version 10 map's own bound hero (already in the new units).
  function heroWeapon(hero) {
    const st = hero.bladeCombat;
    return line({attack: st.attack * (st.hitScale || 1), spread: st.spread || 0, interval: hero.intervalMs, fixed: (st.fixedAttack || 0) * (st.hitScale || 1)});
  }
  // The single weapon format of the forge, the bag, the comparison and the detail (§7.1): 지도 6–10 · 초당 피해 11.6.
  // UC1-1 (§2.7.1): the map and the boss retry fight with these numbers, so the word is `사냥` (dropped at UC1-5).
  const text = w => "사냥 " + w.range + " · 초당 피해 " + w.dpsText;
  const rate = w => "사냥 초당 " + w.rateText + "회";
  const weapon = (s, item) => text(weaponOf(s, item));
  // The health a worn chest gives on the map (round once, as the map's admission does).
  const armorHealth = hp => health(hp);
  // A map effect's percent change from its multiplier: +2.3%, −2.5%, +12%.
  function effectPercent(multiplier) {
    const p = (multiplier - 1) * 100;
    const t = shortDecimal(p);
    return (p < 0 ? "−" + t.replace("-", "") : "+" + t) + "%";
  }
  // Flat options read in the new units (§1.2, §11): attack and added damage × damage unit, health and
  // regeneration × health unit, heal on hit × health × time (a hit comes λ times as often). One decimal always.
  const affixKinds = {PN01: "damage", FJ01: "damage", PN07: "damage", PN08: "damage", PN09: "damage", PN10: "damage",
    PN05: "health", SN09: "health", SN10: "hit"};
  function affixFactor(key) {
    const u = units(), kind = affixKinds[key];
    if (!u || !kind) return null;
    return kind === "damage" ? u.damage : kind === "health" ? u.health : u.health * u.time;
  }
  // The number of a flat option as shown, or null when the option is not a flat unit amount.
  function affix(key, value) {
    const k = affixFactor(key);
    return k === null || !Number.isFinite(value) ? null : tenth(value * k);
  }
  // A comparison row (web/gear-comparison.js computes in the older units, and its score stays there): the value,
  // the value before and the change as shown. Rows that are not unit amounts pass through.
  const damageRows = new Set(["attack", "minDamage", "maxDamage", "heavy", "counter", "strike", "rupture"]);
  function row(stat) {
    const key = String(stat.key ?? "").replace(/^(affix|total)-/, "");
    if (String(stat.key ?? "") !== key) {
      const k = affixFactor(key);
      if (k === null) return stat;
      const v = Math.round(stat.value * k * 10) / 10, b = Math.round((stat.before ?? 0) * k * 10) / 10;
      return {...stat, value: v, before: b, delta: Math.round((v - b) * 10) / 10, decimals: 1};
    }
    const f = damageRows.has(key) ? damage : key === "hp" ? health : null;
    if (!f) return stat;
    const v = f(stat.value), b = f(stat.before ?? 0);
    return {...stat, value: v, before: b, delta: v - b};
  }
  return {units, affixFactor, affix, row, health, damage, armorHealth, shortDecimal, line, weaponOf, heroWeapon, text, rate, weapon, effectPercent, tenth};
})();
if (typeof module !== "undefined") module.exports = UnitDisplay;
