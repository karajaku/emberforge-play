"use strict";
// UC1 (docs/unified-combat-design.md §1.2, §2.3): the enemies of a mode on the common rules come from one
// parameter set (web/mode-balance.js) and the map's reference gear Ref(r) (web/map-equations.js), never from the
// old per-stage tables. The game and the balance tools call the same function.
const ModeEquations = (() => {
  // map: the game's MapEquations instance, rules: Game.mapRules (strikeFor), data: ModeBalance, grades: HuntMonsters.grades.
  // game (HL1 §5.8): Game for the fixed ladders (freshJourney through map.referenceSave, blades.skills, heroLevel).
  function create(map, rules, data, grades, game) {
    const cache = new Map();
    const node = typeof module !== "undefined";
    const heroLevel = node ? require("./hero-level.js") : HeroLevel;
    const paramsOf = (mode, which) => typeof which === "number" ? data.revision(mode, which) : which;
    const trail = node ? require("./hunt-trail.js") : HuntTrail;
    // The last published hunt set on the shipped armour rule (its map revision has no "armor.rule"): set 2.
    function skillBasisSet() {
      for (let id = data.latest("hunt"); id >= 1; id--) {
        const set = data.revision("hunt", id);
        if (set && !set.draft && !map.revision(set.unitsFrom)?.params["armor.rule"]) return id;
      }
      return null;
    }
    // The reference gear of the mode's stage on the map revision the set takes its units from. HL1 §5.8.3: a set
    // carrying "level.refShare" puts that share of the entry level's picks on the reference instead of the map's ρ.
    function reference(set) {
      const share = set.params["level.refShare"];
      const tab = share === undefined ? map.table(set.unitsFrom) : map.table({...map.revision(set.unitsFrom).params, "level.refShare": share});
      return {ref: tab.refs[set.params["ref.tier"] - 1], units: tab.units};
    }
    // HL1 §5.8.2: the player at map progress t cleared stages 1 … t once each: L_e(t) = ⌊ℓ(C(t))⌋ (no stop at 60),
    // n_e = mixCounts(⌊ρ_m (L_e − 1)⌋), and the kill factor K = 1 + 0.04 · n_e.attack (the rules differ only in the chest).
    function expected(progress, share = 1) {
      const t = Math.max(1, progress);
      let points = 0;
      for (let k = 1; k <= t; k++) points += heroLevel.runXp(k, 60, 3);
      const level = heroLevel.advance(1, 0, points).level, counts = heroLevel.mixCounts(Math.floor(share * (level - 1)));
      return {progress: t, level, counts, K: heroLevel.attackFactor(counts)};
    }
    // HL1 §5.8.4: the ladder of one tower set at one map progress. Rule 1 (st₁, the shipped armour health) and rule 2
    // with the expected level (st₂) on the same reference gear G(t), through the mode's own stats path (the tower:
    // legacy kind numbers, balanced; the trial: not balanced, its buffs left out of both).
    //   μ(st, a) = a (1 − min(.5, R/(R + 8a))) (1 − D/100)    hp' = round(hp · K^w_K)
    //   a* = strikeFor(μ(st₁, a) · H₂/H₁, R₂, D₂, 8)            a' = round(a · (a*/a)^w_S)
    const ladders = new Map();
    function ladder(mode, which, progress) {
      const set = paramsOf(mode, which);
      if (!set || !game) return null;
      const key = mode + ":" + (typeof which === "number" ? which : JSON.stringify(set)) + ":" + progress;
      if (ladders.has(key)) return ladders.get(key);
      const p = set.params, e = expected(progress, p["level.refShare"]);
      const s = map.referenceSave(set.mapRevision, e.progress), balanced = mode === "tower";
      const statsOf = opts => {
        const st = game.blades.skills(s, undefined, undefined, undefined, undefined, true, balanced, opts);
        return {hp: st.hp, rating: st.armorRating || 0, defense: st.defense || 0, attack: st.attack};
      };
      const one = statsOf({armorRule: 1, heroLevel: heroLevel.BASE}), two = statsOf({armorRule: 2, heroLevel: {level: e.level, counts: e.counts}});
      const result = Object.freeze({mode, set: set.id, progress: e.progress, level: e.level, counts: e.counts, K: e.K,
        hpWeight: p["lift.hpWeight"], hitWeight: p["lift.hitWeight"] ?? 1, one, two});
      ladders.set(key, result);
      return result;
    }
    function floor(lad, hp, attack) {
      if (!lad) return {hp, attack};
      const taken = map.mitigated(attack, lad.one.rating, lad.one.defense, 8) * lad.two.hp / lad.one.hp;
      const solved = rules.strikeFor(taken, lad.two.rating, lad.two.defense, 8);
      return {hp: Math.round(hp * Math.pow(lad.K, lad.hpWeight)), attack: Math.max(1, Math.round(attack * Math.pow(solved / attack, lad.hitWeight)))};
    }
    // HL1 §5.8.5: the raid pays gold = round(100 × damage / K(t)^w_K).
    function raidGold(which, progress, damage) {
      const set = paramsOf("raid", which);
      if (!set) return Math.round(100 * damage);
      return Math.round(100 * damage / Math.pow(expected(progress, set.params["level.refShare"]).K, set.params["lift.hpWeight"]));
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
      // HL1 v5 §5.8.3 (the conditional handle): a set with "hit.skillBasis" "after" re-solves each boss's skill power so
      // that, after this set's reference rating and defence, 'skill blow / basic blow' equals the basis set's (the last
      // published set on armour rule 1). The power stays a pre-mitigation factor like the kind's own (2–4).
      if (p["hit.skillBasis"] === "after") {
        const basis = hunt(skillBasisSet()), r2 = basis.ref, c2 = basis.units.rating;
        for (const [kind, b] of Object.entries(boss)) {
          const P = trail.enemy(1, kind).power, A2 = basis.boss[kind].attack;
          const tau = map.mitigated(A2 * P, r2.rating, r2.defense, c2) / map.mitigated(A2, r2.rating, r2.defense, c2);
          b.power = Math.max(1, rules.strikeFor(tau * map.mitigated(b.attack, ref.rating, ref.defense, c), ref.rating, ref.defense, c) / b.attack);
        }
      }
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
    return {latest: data.latest, revision: data.revision, definitions: data.definitions, hunt, huntEnemy, expected, ladder, floor, raidGold,
      units: (mode, which) => { const set = paramsOf(mode, which); return set ? map.units(set.unitsFrom) : null; }};
  }
  return {create};
})();
if (typeof module !== "undefined") module.exports = ModeEquations;
