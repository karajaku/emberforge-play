"use strict";
// UC1 (docs/unified-combat-design.md §1.2, §2.3): the enemies of a mode on the common rules come from one
// parameter set (web/mode-balance.js) and the map's reference gear Ref(r) (web/map-equations.js), never from the
// old per-stage tables. The game and the balance tools call the same function.
const ModeEquations = (() => {
  // map: the game's MapEquations instance, rules: Game.mapRules (strikeFor), data: ModeBalance, grades: HuntMonsters.grades.
  function create(map, rules, data, grades) {
    const cache = new Map();
    const paramsOf = (mode, which) => typeof which === "number" ? data.revision(mode, which) : which;
    // The reference gear of the mode's stage on the map revision the set takes its units from.
    function reference(set) {
      const tab = map.table(set.unitsFrom);
      return {ref: tab.refs[set.params["ref.tier"] - 1], units: tab.units};
    }
    // The hunt retry: two regulars of stage 60, then the named boss.
    //   regular  HP = fight.normalSeconds × grade hp × dps_ref     A = strikeFor(hit.normalShare × grade attack × H_ref, R, D)
    //   boss     HP = fight.bossSeconds × kind ratio × dps_ref     A = strikeFor(hit.normalShare × hit.bossRatio × kind hit × H_ref, R, D)
    function hunt(which) {
      const set = paramsOf("hunt", which);
      if (!set) return null;
      const key = typeof which === "number" ? "hunt" + which : JSON.stringify(set);
      if (cache.has(key)) return cache.get(key);
      const p = set.params, {ref, units} = reference(set), c = units.rating;
      const hpOf = seconds => Math.max(1, Math.round(seconds * ref.dps));
      const hitOf = share => rules.strikeFor(share * ref.hp, ref.rating, ref.defense, c);
      const regular = grade => ({hp: hpOf(p["fight.normalSeconds"] * grades[grade].hp), attack: hitOf(p["hit.normalShare"] * grades[grade].attack)});
      const boss = Object.fromEntries(Object.entries(p["boss.kindRatio"]).map(([kind, r]) =>
        [kind, {hp: hpOf(p["fight.bossSeconds"] * r), attack: hitOf(p["hit.normalShare"] * p["hit.bossRatio"] * p["boss.kindHit"][kind])}]));
      const result = Object.freeze({set, units, ref, enemyIntervalMs: Math.round(1000 * p["enemy.intervalSeconds"]),
        regular: Object.fromEntries(["normal", "magic", "rare"].map(g => [g, regular(g)])), boss});
      cache.set(key, result);
      return result;
    }
    // The stats of one encounter of a hunt on the common rules.
    function huntEnemy(which, kind, grade) {
      const tab = hunt(which);
      if (!tab) return null;
      return grade === "boss" ? tab.boss[kind] ?? null : tab.regular[grade] ?? null;
    }
    return {latest: data.latest, revision: data.revision, definitions: data.definitions, hunt, huntEnemy,
      units: (mode, which) => { const set = paramsOf(mode, which); return set ? map.units(set.unitsFrom) : null; }};
  }
  return {create};
})();
if (typeof module !== "undefined") module.exports = ModeEquations;
