"use strict";
// BL1-1 (docs/balance-equations-design.md §1.7): the map monster numbers of version 10 come from these
// formulas and one parameter set (web/map-balance.js), never from per-stage tables. The game and the
// local balance page call the same function. A table is computed once per parameter set and remembered.
const MapEquations = (() => {
  const NOW = Date.UTC(2026, 10, 23, 3, 0, 0);
  const gradeOdds = [.70, .20, .08, .02];

  // deps: Game (freshJourney, mapSnapshot, blades, monsterGold, mapRules), Balance (dropBase), data (MapBalance).
  function create(Game, Balance, data) {
    const maps = Game.mapRules, gold = Game.monsterGold;
    const node = typeof module !== "undefined";
    const combat = node ? require("./attack-speed-combat.js") : AttackSpeedCombat;
    const affix = node ? require("./affix-combat.js") : AffixCombat;
    const tables = new Map();
    let costs = null, budgets = null;
    const paramsOf = which => typeof which === "number" ? data.revision(which)?.params ?? null : which;

    function starter() {
      return Game.mapSnapshot(Game.freshJourney(NOW));
    }
    // The researched first stage sets the units: health, damage and time relative to the starter gear.
    function units(p) {
      const start = starter(), st = start.bladeCombat;
      const interval = Math.round(1000 / p["s1.attacksPerSecond"]), time = interval / start.intervalMs, beats = 1 / time;
      const health = p["s1.life"] / st.hp, damage = (p["s1.hitMin"] + p["s1.hitMax"]) / 2 / st.attack;
      return {health, damage, time, rating: 8 / health, counter: "charges",
        counterGain: {base: Math.floor(beats), extraChance: beats - Math.floor(beats), cap: p["counter.cap"]},
        spread: {sword: (p["s1.hitMax"] - p["s1.hitMin"]) / (p["s1.hitMax"] + p["s1.hitMin"]), ...p["weapon.spread"]}};
    }
    // The map gold a stage pays on average: every regular's grade drawn with the shipped odds, three bosses.
    function expectedBudget(tier) {
      const {regular, bosses, run} = maps.gradeProfiles(tier);
      const base = maps.goldReferenceProfiles().regular[0], {unit} = gold.calibration(), bonus = gold.riskBonus(run);
      const pay = profile => Math.max(1, Math.round(unit * gold.weight(profile, base) * bonus));
      return 60 * regular.reduce((sum, profile, g) => sum + gradeOdds[g] * pay(profile), 0) + bosses.reduce((sum, profile) => sum + pay(profile), 0);
    }
    // R3 §1.9.2 / R4 §1.10.2: the effective multiplier of every map effect at a stage, m^(1 − c); 1 when not attached.
    // c is effects.offsetSize for the effects that make one blow larger, effects.offsetCount for the rest.
    const sizeEffects = new Set(["might", "ritual", "wither"]);
    function effects(p, tier) {
      return Object.fromEntries(Object.entries(p["effects.table"]).map(([key, e]) =>
        [key, tier >= e.from ? Math.pow(e.m, 1 - p[sizeEffects.has(key) ? "effects.offsetSize" : "effects.offsetCount"]) : 1]));
    }
    // R3 §1.9.3: the damage model from the combat rules, not two constants.
    // χ: an ordinary swing's expected multiplier (hit, crit, a blocked hit that passes). κ: the heavy strike's share.
    let landing = null;
    function swingModel(st, u, interval) {
      landing ??= (() => {
        // attackCheck with base 2 against a six-sided defence face: 1 misses, 20 is critical, the rest hit or are blocked.
        let hit = 0, n = 0;
        for (let f = 1; f <= 6; f++) for (let roll = 1; roll <= 20; roll++, n++)
          if (combat.attackCheck(roll, f, 2).outcome === "hit") hit++;
        return {hit: hit / n, top: 1 / 20};
      })();
      const {hit, top} = landing, block = 18 / 20 - hit;
      const critScale = affix.critMultiplier({bladeCombat: st, enemyHp: 0, enemyMax: 1});
      const passes = (st.passesBlocks ?? st.blockedDamagePercent === 40) ? (st.blockedDamagePercent ?? 25) / 100 : 0;
      const chi = hit * (1 + st.critChance / 100 * (critScale - 1)) + top * critScale + block * passes;
      const land = hit + top, ratio = st.style === "heavy" && st.strike > 0 ? st.heavy / st.strike : 1;
      const swings = Math.max(combat.cooldown.heavyStrike * u.time / interval, 1 + 2 / land);
      const kappa = ratio > 1 ? (swings - 1 + ratio) / swings : 1;
      return {chi, kappa};
    }
    // Ref(t): the gear a first arrival affords with the share σ of the map gold earned so far, half on each piece.
    function reference(p, u, tier, earned) {
      costs ??= [0, ...Array.from({length: 20}, (_, i) => gold.investment(i + 1).gold)];
      let level = 0;
      while (tier > 1 && level < 20 && costs[level + 1] <= p["ref.spendShare"] * earned / 2) level++;
      const base = tier === 1 ? 0 : Balance.dropBase(Math.max(1, tier - 1));
      const s = Game.freshJourney(NOW), blade = Game.blades.current(s), chest = Game.blades.currentArmor(s);
      if (base) for (const item of [blade, chest]) Object.assign(item, {base, rank: Math.min(60, tier), itemLevel: tier});
      blade.level = level; chest.level = level;
      const snap = Game.mapSnapshot(s), st = snap.bladeCombat;
      const hp = Math.max(1, Math.round(Math.max(1, Math.round(st.hp * u.health)) * (tier >= 13 ? .94 : 1)));
      const attack = st.attack * u.damage, interval = Math.round(snap.intervalMs * u.time);
      const {chi, kappa} = swingModel(st, u, interval);
      const dps = attack * (st.hitScale || 1) * chi * kappa * 1000 / interval;
      // t0: from a boss's arrival to the first own swing (approach, entry delay on average, half an interval).
      const lead = (maps.approachMs + maps.entryDelay.base + maps.entryDelay.spread / 2 + interval / 2) / 1000;
      return {tier, base, level, hp, rating: st.armorRating || 0, defense: st.defense, attack, interval, dps, chi, kappa, lead};
    }
    function build(p) {
      const u = units(p), c = u.rating, last = 60;
      budgets ??= (() => {
        const {findMultiplier} = gold.calibration();
        return Array.from({length: last}, (_, i) => expectedBudget(i + 1) * findMultiplier);
      })();
      const refs = []; let earned = 0;
      for (let t = 1; t <= last; t++) { refs.push(reference(p, u, t, earned)); earned += budgets[t - 1]; }
      const ramp = p["ref.rampTier"], slope = (d, t) => Math.pow(1 + d, Math.max(0, t - ramp) / 10);
      const raw = t => refs[t - 1];
      // Step 1: the general formula on the raw reference gear (t = 2 … 60), steps and all.
      const general = {
        An: t => maps.strikeFor(p["hit.normalShare"] * slope(p["hit.slopePer10"], t) * raw(t).hp, raw(t).rating, raw(t).defense, c),
        Ab: t => maps.strikeFor(p["hit.bossShare"] * slope(p["hit.slopePer10"], t) * raw(t).hp, raw(t).rating, raw(t).defense, c),
        HPn: t => p["hp.killHits"] * slope(p["hp.slopePer10"], t) * raw(t).attack,
        // R3: boss health = (fight seconds × r_i − t0) × dps, so the time before the first swing is not counted twice.
        HPb1: t => (p["boss.fightSeconds"] - raw(t).lead) * raw(t).dps,
        HPb2: t => (p["boss.fightSeconds"] * p["boss.secondRatio"] - raw(t).lead) * raw(t).dps,
        HPb3: t => (p["boss.fightSeconds"] * p["boss.thirdRatio"] - raw(t).lead) * raw(t).dps,
        a: t => raw(t).attack,
        swing: t => raw(t).chi * raw(t).kappa,
      };
      // Step 2: a centred geometric moving average over the base-change width flattens the gear's stairs.
      const m = (p["ref.smoothSpan"] - 1) / 2, clamp = k => Math.min(last, Math.max(2, k));
      const smooth = f => t => {
        let sum = 0; for (let k = t - m; k <= t + m; k++) sum += Math.log(f(clamp(k)));
        return Math.exp(sum / (2 * m + 1));
      };
      const start = raw(1), first = {
        An: maps.strikeFor(p["s1.enemyHit"] / p["s1.life"] * start.hp, start.rating, start.defense, c),
        Ab: maps.strikeFor(p["s1.bossShare"] * start.hp, start.rating, start.defense, c),
        HPn: p["s1.killHits"] * start.attack,
        HPb1: (p["boss.fightSeconds"] - start.lead) * start.dps,
        HPb2: (p["boss.fightSeconds"] * p["boss.secondRatio"] - start.lead) * start.dps,
        HPb3: (p["boss.fightSeconds"] * p["boss.thirdRatio"] - start.lead) * start.dps,
      };
      // Step 3: join the first-stage block to the general formula over the ramp.
      const rows = [];
      const smoothed = Object.fromEntries(Object.keys(general).map(key => [key, smooth(general[key])]));
      for (let t = 1; t <= last; t++) {
        const w = Math.min(1, (t - 1) / (ramp - 1)), join = key => t === 1 ? first[key] : Math.pow(first[key], 1 - w) * Math.pow(smoothed[key](t), w);
        const row = {An: join("An"), Ab: join("Ab"), HPn: join("HPn"), HPb1: join("HPb1"), HPb2: join("HPb2"), HPb3: join("HPb3")};
        // Step 4: strikes never fall from one stage to the next.
        if (rows.length) { row.An = Math.max(row.An, rows.at(-1).An); row.Ab = Math.max(row.Ab, rows.at(-1).Ab); }
        row.aRef = t === 1 ? start.attack : smoothed.a(t);
        row.swing = t === 1 ? start.chi * start.kappa : smoothed.swing(t);
        row.interval = raw(t).interval;
        rows.push(row);
      }
      const ghp = gradeOdds.reduce((sum, odds, g) => sum + odds * maps.gradeHp[g], 0);
      // The share of a pack's health in magic grade and above, which the elite effect multiplies.
      const eliteShare = 1 - gradeOdds[0] / ghp;
      return {params: p, units: u, refs, rows, ghp, eliteShare};
    }
    function table(which) {
      const p = paramsOf(which);
      if (!p) return null;
      const key = typeof which === "number" ? "r" + which : JSON.stringify(p);
      if (!tables.has(key)) tables.set(key, build(p));
      return tables.get(key);
    }
    // The sealed numbers of one stage. Past stage 60 the reference gear stops and monsters keep growing.
    function threatAt(tier, which) {
      const tab = table(which);
      if (!tab) return null;
      const p = tab.params, row = tab.rows[Math.min(60, tier) - 1];
      const late = tier > 60 ? 1 + p["late.rate"] * Math.log2(1 + (tier - 60) / p["late.span"]) : 1;
      const HPn = row.HPn * late, fx = effects(p, tier);
      // R3: one row's clearing time with the effects on regulars; the game multiplies the ambush on top (PD fix 1).
      const rowSeconds = HPn / row.aRef * tab.ghp * fx.vitality * fx.fatigue * (1 + (fx.elite - 1) * tab.eliteShare) *
        row.interval / 1000 / row.swing;
      const windupMs = 1000 * Math.max(p["windup.minSeconds"], p["windup.killRatio"] * rowSeconds);
      return {normal: row.An * late, boss: row.Ab * late, normalHp: HPn,
        bossHp1: row.HPb1 * late, bossHp2: row.HPb2 * late, bossHp3: row.HPb3 * late, windupMs,
        packCap: Math.min(8, Math.round(p["pack.capStart"] + p["pack.capGrowth"] * (tier - 1))), skill: p["hit.skillCompress"], effects: fx,
        // R4 §1.10.3: the share of regulars whose first attack is a skill, from the first-stage block over the same ramp.
        daggerSingle: p["weapon.single.dagger"],
        open: p["s1.openShare"] + (p["skill.openShare"] - p["s1.openShare"]) * Math.min(1, (Math.min(60, tier) - 1) / (p["ref.rampTier"] - 1))};
    }
    return {
      latest: data.latest, revision: data.revision, definitions: data.definitions,
      units: which => { const p = paramsOf(which); return p ? units(p) : null; },
      table, threatAt, expectedBudget,
      swingModel,
      effects: (tier, which) => { const p = paramsOf(which); return p ? effects(p, tier) : null; },
    };
  }
  return {create};
})();
if (typeof module !== "undefined") module.exports = MapEquations;
