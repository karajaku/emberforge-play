"use strict";
// GD1 (docs/game-data/gd1-plan.md §4.1~§4.3, §5): the drop data of web/drop-data.js — read, checked and frozen here, and the
// drop formulas that read it. The data file holds the values only (definitions + revisions, appended, never edited); the
// formulas live here once, and the game, the checking tool (tools/game-data-check.cjs) and the board read the same ones.
// A browser page that loads broken data does not throw: DropTables.error holds the reason and the game stops before it reads
// or writes a save. Node throws when the file is required.
const DropTables = (() => {
  const node = typeof module !== "undefined";
  // The keys the formulas read (format 1). The data's definitions must name exactly these.
  const KEYS = Object.freeze(["monster.gradeShare", "monster.gradeHp", "monster.gradeAttack", "monster.gradeGold", "monster.gradeXp", "monster.gradeGearQuantity", "monster.gradeGearRarity", "map.gear.chance", "map.gear.bossChance", "map.gear.rarePlus", "map.gear.unique",
    "map.gear.riskRarePlus", "map.gear.riskUnique", "map.gear.riskMax", "map.gear.magicShare", "map.gear.typeWeights",
    "clear.ore", "clear.shards", "clear.seals", "clear.charm", "clear.fiber", "clear.ember", "charm.kindWeights", "ember.kindWeights",
    "baseGrade.rare", "baseGrade.epic", "baseGrade.legend", "baseGrade.bossBonus", "baseGrade.legacyItemPercent",
    "lines.magic", "lines.rare", "lines.unrated", "stage.monsterGradeShare", "stage.bossRareFloor"]);
  const SHAPES = ["number", "byKey", "list", "steps"];
  const DEF_FIELDS = ["key", "group", "name", "unit", "meaning", "basis", "shape", "parts", "range", "integer", "decimals", "sum", "reason", "used"];
  // Korean names of the parts, for the messages only.
  const PART_NAMES = {normal:"일반", magic:"매직", rare:"레어", unique:"유니크", boss:"보스", weapon:"무기", armor:"흉갑", outfit:"착용 장비",
    spirit:"정령", smith:"대장장이", god:"신", base:"기본", slope:"단계당", from:"시작 단계", fifth:"5단계마다", count:"개수",
    epic:"III", legend:"IV", bossOrFirst:"보스·첫 판"};
  const GRADES = ["normal", "magic", "rare", "unique", "boss"];
  const TYPES = ["weapon", "armor", "outfit"];

  const fmt = n => typeof n === "number" ? (Number.isInteger(n) && Math.abs(n) >= 1000 ? n.toLocaleString("ko-KR") : String(n)) : JSON.stringify(n);
  const obj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fail = message => { const e = new Error(message); e.code = "drop-data"; throw e; };
  // Korean particles after a name or a number: the last spoken syllable decides (a final ㄹ takes "로", not "으로").
  const DIGITS = "영일이삼사오육칠팔구";
  function josa(word, pair) {
    const text = String(word).replace(/\([^()]*\)$/, "").replace(/[`%\s]+$/, "");
    let ch = text.at(-1) ?? "";
    if (/[0-9]/.test(ch)) ch = DIGITS[+ch];
    const code = ch.charCodeAt(0) - 0xac00, final = code >= 0 && code < 11172 ? code % 28 : 0;
    const [withFinal, without] = pair.split("/");
    if (pair === "으로/로") return word + (final && final !== 8 ? withFinal : without);
    return word + (final ? withFinal : without);
  }
  const label = (def, part) => part === undefined ? def.name : def.name + "(" + (PART_NAMES[part] ?? part) + ")";
  const per = (value, part) => obj(value) ? value[part] : value;

  function checkDefinition(def, i) {
    if (!obj(def)) fail("정의 " + (i + 1) + "번이 묶음이 아닙니다.");
    for (const k of Object.keys(def)) if (!DEF_FIELDS.includes(k)) fail("정의 `" + def.key + "`에 모르는 칸이 있습니다: `" + k + "`");
    for (const k of ["key", "name", "unit", "meaning", "basis"]) if (typeof def[k] !== "string" || !def[k]) fail("정의 " + (i + 1) + "번의 `" + k + "` 칸이 비었습니다.");
    if (!["tune", "locked"].includes(def.group)) fail("정의 `" + def.key + "`의 group은 tune 또는 locked여야 합니다.");
    if ((def.group === "locked") !== (typeof def.reason === "string" && def.reason.length > 0)) fail("정의 `" + def.key + "`: 잠긴 값에만 잠긴 이유(reason)를 둡니다.");
    if (!SHAPES.includes(def.shape)) fail("정의 `" + def.key + "`의 모양을 모릅니다: `" + def.shape + "`");
    if ((def.shape === "number") !== (def.parts === undefined)) fail("정의 `" + def.key + "`: 수 하나가 아닌 모양에만 parts를 둡니다.");
    if (def.parts !== undefined && (!Array.isArray(def.parts) || !def.parts.length || def.parts.some(p => typeof p !== "string" || !p) || new Set(def.parts).size !== def.parts.length))
      fail("정의 `" + def.key + "`의 parts가 올바르지 않습니다.");
    if (def.shape === "steps" && !same(def.parts, ["from", "count"])) fail("정의 `" + def.key + "`: 계단표의 parts는 from, count입니다.");
    const parts = def.shape === "byKey" ? def.parts : [undefined];
    for (const part of parts) {
      const r = per(def.range, part), int = per(def.integer, part), dec = per(def.decimals, part);
      if (!Array.isArray(r) || r.length !== 2 || !r.every(Number.isFinite) || r[0] > r[1]) fail("정의 `" + def.key + "`의 허용 범위가 올바르지 않습니다.");
      if (typeof int !== "boolean") fail("정의 `" + def.key + "`의 integer가 올바르지 않습니다.");
      if (!Number.isSafeInteger(dec) || dec < 0 || dec > 6 || (int && dec !== 0)) fail("정의 `" + def.key + "`의 decimals가 올바르지 않습니다.");
    }
    if (def.sum !== undefined && !(obj(def.sum) && Object.keys(def.sum).length === 1 &&
      (Number.isFinite(def.sum.eq) || Number.isFinite(def.sum.min)))) fail("정의 `" + def.key + "`의 합계 규칙이 올바르지 않습니다.");
    if (!Array.isArray(def.used) || def.used.some(u => typeof u !== "string")) fail("정의 `" + def.key + "`의 used가 올바르지 않습니다.");
  }
  // One number of one revision: finite, an integer where the definition says so, inside the range, at most `decimals` places.
  function checkNumber(def, part, v) {
    const name = label(def, part);
    if (typeof v !== "number" || !Number.isFinite(v)) fail(name + ": 수가 아닙니다(입력 " + fmt(v) + ").");
    const [lo, hi] = per(def.range, part), dec = per(def.decimals, part);
    if (per(def.integer, part) && !Number.isInteger(v)) fail(name + ": 정수만 쓸 수 있습니다(입력 " + fmt(v) + ").");
    if (Number(v.toFixed(dec)) !== v)
      fail(name + ": 소수 " + ["", "첫째", "둘째", "셋째", "넷째", "다섯째", "여섯째"][dec] + " 자리까지만 쓸 수 있습니다(입력 " + fmt(v) + ").");
    if (v < lo || v > hi) fail(name + ": " + fmt(lo) + "~" + fmt(hi) + " 사이여야 합니다(입력 " + fmt(v) + ").");
  }
  // shape: every key, every part, nothing else (rule `shape`), then each number.
  function checkValue(def, v) {
    if (def.shape === "number") return checkNumber(def, undefined, v);
    if (def.shape === "byKey") {
      if (!obj(v)) fail(def.name + " `" + def.key + "`: " + def.parts.join("·") + " 묶음이어야 합니다.");
      for (const k of Object.keys(v)) if (!def.parts.includes(k)) fail("`" + def.key + "`에 `" + k + "` 칸은 없습니다.");
      for (const p of def.parts) { if (!Object.hasOwn(v, p)) fail("`" + def.key + "`에 `" + p + "` 칸이 빠졌습니다."); checkNumber(def, p, v[p]); }
    } else if (def.shape === "list") {
      if (!Array.isArray(v) || v.length !== def.parts.length) fail(def.name + " `" + def.key + "`: " + def.parts.length + "개짜리 목록이어야 합니다.");
      v.forEach((n, i) => checkNumber({...def, name:def.name + " " + def.parts[i]}, undefined, n));
    } else {
      if (!Array.isArray(v) || !v.length) fail(def.name + " `" + def.key + "`: 계단표여야 합니다.");
      for (const row of v) {
        if (!obj(row) || !same(Object.keys(row).sort(), ["count", "from"])) fail("`" + def.key + "`의 칸은 from과 count만 씁니다.");
        checkNumber(def, undefined, row.count);
        if (!Number.isSafeInteger(row.from) || row.from < 1) fail(def.name + ": 단계(from)는 1 이상의 정수여야 합니다(입력 " + fmt(row.from) + ").");
      }
      // fiber.steps: the first step is 1 and the steps go up.
      if (v[0].from !== 1 || v.some((row, i) => i && row.from <= v[i - 1].from)) fail(def.name + "의 단계는 1부터 커지는 순서여야 합니다.");
    }
    if (def.sum) {
      const total = (def.shape === "byKey" ? def.parts.map(p => v[p]) : v).reduce((a, b) => a + b, 0);
      if (def.sum.eq !== undefined && total !== def.sum.eq) fail(def.name + "의 합은 " + josa(fmt(def.sum.eq), "이어야/여야") + " 합니다(지금 " + fmt(total) + ").");
      if (def.sum.min !== undefined && total < def.sum.min) fail(def.name + "의 합은 " + fmt(def.sum.min) + " 이상이어야 합니다(지금 " + fmt(total) + ").");
    }
  }
  // monster.grades: the normal grade is the 1 the others are measured from, and no grade is below the one before it.
  const GRADE_RATIOS = ["monster.gradeHp", "monster.gradeAttack", "monster.gradeGold", "monster.gradeXp"];
  function checkGrades(p, defs) {
    for (const key of GRADE_RATIOS) {
      const v = p[key], name = defs[key].name;
      if (v.normal !== 1) fail(name + ": 일반은 기준이라 1이어야 합니다(입력 " + fmt(v.normal) + ").");
      if (key === "monster.gradeAttack") continue;
      for (const [low, high] of [["normal", "magic"], ["magic", "rare"], ["rare", "unique"]]) if (v[high] < v[low])
        fail(name + ": " + josa(PART_NAMES[high] + "(" + fmt(v[high]) + ")", "이/가") + " " + PART_NAMES[low] + "(" + fmt(v[low]) + ")보다 작을 수 없습니다.");
    }
  }
  // map.order: every grade at risk 0 and at the highest risk — unique% ≤ rare-or-better% ≤ 100.
  function checkOrder(p) {
    for (const risk of [0, p["map.gear.riskMax"]]) for (const g of GRADES) {
      const rarePlus = p["map.gear.rarePlus"][g] + risk * p["map.gear.riskRarePlus"];
      const unique = p["map.gear.unique"][g] * (1 + risk * p["map.gear.riskUnique"]);
      const who = "지도 " + (g === "boss" ? "보스" : PART_NAMES[g] + " 몬스터") + ": 위험 " + risk + "에서 ";
      if (rarePlus > 100) fail(who + "레어 이상(" + rarePlus.toFixed(2) + "%)이 100%를 넘습니다.");
      if (unique > rarePlus) fail(who + "유니크(" + unique.toFixed(2) + "%)가 레어 이상(" + rarePlus.toFixed(2) + "%)보다 클 수 없습니다.");
    }
  }
  // baseGrade.total: stages 1~60 with the boss bonus on and off — II·III·IV each ≥ 0 and together ≤ 10000.
  function checkBaseGrade(p) {
    for (let rank = 1; rank <= 60; rank++) for (const bonus of [true, false]) {
      const w = baseGradeWeights(p, rank, bonus), top = w[1] + w[2] + w[3];
      const at = "품질: " + rank + "단계" + (bonus && rank % 5 === 0 ? "(보스)" : "") + "에서 ";
      if (w.slice(1).some(n => n < 0)) fail(at + "가중치가 0보다 작습니다.");
      if (top > 10000) fail(at + "2·3·4 합이 " + josa(fmt(top), "으로/로") + " 10,000을 넘습니다.");
    }
  }
  const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
  function validDate(text) {
    const m = typeof text === "string" && DATE.exec(text);
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }
  // validate(data, {previous}): throws an Error with a Korean sentence at the first broken rule; returns data when it holds.
  // previous (rule `append`): the definitions and the revisions of the previous file stay as they were, exactly one revision
  // is added and its number is the last one + 1.
  function validate(data, {previous} = {}) {
    if (!obj(data)) fail("자료가 묶음이 아닙니다.");
    if (!same(Object.keys(data), ["format", "name", "definitions", "revisions"])) fail("자료의 최상위 칸은 format, name, definitions, revisions입니다.");
    if (data.format !== 1) fail("자료 형식 " + josa(fmt(data.format), "은/는") + " 이 게임이 읽을 수 없습니다(형식 1).");
    if (data.name !== "drops") fail("드랍 자료가 아닙니다(name " + fmt(data.name) + ").");
    if (!Array.isArray(data.definitions)) fail("정의(definitions)가 목록이 아닙니다.");
    data.definitions.forEach(checkDefinition);
    const keys = data.definitions.map(d => d.key);
    if (!same(keys, KEYS)) {
      const missing = KEYS.filter(k => !keys.includes(k)), extra = keys.filter(k => !KEYS.includes(k));
      fail("정의의 키가 게임이 읽는 키와 다릅니다" + (missing.length ? "(빠짐: " + missing.join(", ") + ")" : "") + (extra.length ? "(남음: " + extra.join(", ") + ")" : "") +
        (!missing.length && !extra.length ? "(순서)" : "") + ".");
    }
    const defs = Object.fromEntries(data.definitions.map(d => [d.key, d]));
    if (!Array.isArray(data.revisions) || !data.revisions.length) fail("개정판이 하나도 없습니다.");
    data.revisions.forEach((rev, i) => {
      if (!obj(rev) || !same(Object.keys(rev), ["id", "date", "note", "params"])) fail("개정판 " + (i + 1) + "번째의 칸은 id, date, note, params입니다.");
      if (rev.id !== i + 1) fail("개정판 번호는 1부터 1씩 늘어야 합니다(" + (i + 1) + "번째가 " + fmt(rev.id) + ").");
      if (!validDate(rev.date)) fail("개정판 " + rev.id + "의 날짜는 YYYY-MM-DD여야 합니다(입력 " + fmt(rev.date) + ").");
      if (typeof rev.note !== "string" || [...rev.note.trim()].length < 1 || [...rev.note].length > 80) fail("개정판 " + rev.id + "의 메모는 1~80자여야 합니다.");
      if (!obj(rev.params)) fail("개정판 " + rev.id + "의 값(params)이 묶음이 아닙니다.");
      for (const k of Object.keys(rev.params)) if (!defs[k]) fail("개정판 " + rev.id + ": 정의에 없는 값이 있습니다: `" + k + "`");
      for (const k of KEYS) {
        if (!Object.hasOwn(rev.params, k)) fail("개정판 " + rev.id + ": `" + k + "`(" + defs[k].name + ") 값이 빠졌습니다.");
        try { checkValue(defs[k], rev.params[k]); } catch (e) { fail("개정판 " + rev.id + " · " + e.message); }
      }
      // locked: a locked value is the same as revision 1's.
      for (const k of KEYS) if (defs[k].group === "locked" && i && !same(rev.params[k], data.revisions[0].params[k]))
        fail("개정판 " + rev.id + " · " + josa(defs[k].name, "은/는") + " 잠긴 값이라 바꿀 수 없습니다(이유: " + defs[k].reason + ").");
      try { checkGrades(rev.params, defs); checkOrder(rev.params); checkBaseGrade(rev.params); } catch (e) { fail("개정판 " + rev.id + " · " + e.message); }
    });
    if (previous !== undefined) {
      if (!obj(previous) || !Array.isArray(previous.revisions) || !Array.isArray(previous.definitions)) fail("이전 자료를 읽을 수 없습니다.");
      if (data.format !== previous.format || data.name !== previous.name) fail("자료 형식이나 종류는 저장으로 바꿀 수 없습니다.");
      if (!same(data.definitions, previous.definitions)) fail("값의 정의는 저장으로 바꿀 수 없습니다. 정의는 코드 작업으로만 바꿉니다.");
      for (const old of previous.revisions) {
        const now = data.revisions.find(r => r.id === old.id);
        if (!now) fail("이미 있는 개정판 " + josa(old.id, "을/를") + " 지우려 했습니다. 개정판은 지울 수 없습니다.");
        if (!same(now, old)) fail("이미 있는 개정판 " + josa(old.id, "을/를") + " 바꾸려 했습니다. 되돌리려면 '이 값으로 새 개정판'을 쓰세요.");
      }
      if (data.revisions.length !== previous.revisions.length + 1) fail("저장 한 번에 새 개정판은 하나만 덧붙입니다(지금 " + (data.revisions.length - previous.revisions.length) + "개).");
    }
    return data;
  }
  const freeze = v => { if (v && typeof v === "object") { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };

  // ---------- the formulas (§5.4); the operation order is the one of the code they replace (§4.9) ----------
  // The map kill's odds of one risk level, each grade: gear (%), rare or better and unique as shares of one roll (gear × %/100).
  function mapOdds(p, risk) {
    const odds = {};
    for (const grade of GRADES) {
      const gear = grade === "boss" ? p["map.gear.bossChance"] : p["map.gear.chance"][grade];
      const rarePlus = gear * (p["map.gear.rarePlus"][grade] + risk * p["map.gear.riskRarePlus"]) / 100;
      const unique = gear * p["map.gear.unique"][grade] * (1 + risk * p["map.gear.riskUnique"]) / 100;
      odds[grade] = Object.freeze({gear, rarePlus, unique});
    }
    return Object.freeze(odds);
  }
  // A three-line piece rolled in the magic bucket is shown as rare. The roll still uses mapOdds.
  function threeLineMagicShare(p) {
    const weights = p["lines.magic"];
    return weights[2] / weights.reduce((sum, weight) => sum + weight, 0);
  }
  function displayMapOdds(p, odds) {
    const promotedShare = p["map.gear.magicShare"] * threeLineMagicShare(p);
    return Object.freeze(Object.fromEntries(Object.entries(odds).map(([grade, o]) =>
      [grade, Object.freeze({...o, rarePlus: o.rarePlus + (o.gear - o.rarePlus) * promotedShare})],
    )));
  }
  // The rarity of a piece that dropped (p: the roll on the same % scale as odds.gear, already below it).
  function pickRarity(p, odds, roll) {
    return roll < odds.unique ? "unique" : roll < odds.rarePlus ? "rare" :
      roll < odds.rarePlus + (odds.gear - odds.rarePlus) * p["map.gear.magicShare"] ? "magic" : "normal";
  }
  // A stage kill's equipment count and the conditional rarity of each awarded piece.
  function fieldGear(p, odds, grade, share) {
    const quantity = Number(p["monster.gradeGearQuantity"][grade]);
    const rarity = Number(p["monster.gradeGearRarity"][grade]);
    const base = Math.max(0, Math.min(1, odds.gear * share / 100));
    const rare = Number(p["map.gear.rarePlus"][grade]) / 100;
    const rarePlus = odds.gear ? odds.rarePlus / odds.gear : rare;
    const unique = odds.gear ? odds.unique / odds.gear : 0;
    const magic = (1 - rarePlus) * p["map.gear.magicShare"];
    const higher = rarePlus + magic;
    const factor = 1 + rarity / 100;
    const scale = factor / (1 + higher * (factor - 1));
    return {boosted: quantity > 0 || rarity > 0, expected: base * (1 + quantity / 100),
      unique: unique * scale, rarePlus: rarePlus * scale, magicOrBetter: higher * scale,
      displayRarePlus: (rarePlus + magic * threeLineMagicShare(p)) * scale};
  }
  function atLeastOne(expected, chance) {
    const whole = Math.floor(expected);
    return 1 - (1 - chance) ** whole * (1 - (expected - whole) * chance);
  }
  // The grade of a regular: roll < thresholds[0] normal, < [1] magic, < [2] rare, otherwise unique (cumulative ÷ 10000).
  const gradeShare = (p, fieldTier) => fieldTier >= 6 ? p["stage.monsterGradeShare"] : p["monster.gradeShare"];
  function gradeThresholds(p, fieldTier) {
    const s = gradeShare(p, fieldTier);
    return Object.freeze([s.normal / 10000, (s.normal + s.magic) / 10000, (s.normal + s.magic + s.rare) / 10000]);
  }
  // The kind of a piece: typeRoll × total against the running sum (weights 1·1·1 give floor(typeRoll × 3)).
  function pickType(p, roll) {
    const w = p["map.gear.typeWeights"], total = TYPES.reduce((a, t) => a + w[t], 0), x = roll * total;
    let run = 0;
    for (const t of TYPES) { run += w[t]; if (w[t] > 0 && x < run) return t; }
    return TYPES.findLast(t => w[t] > 0);
  }
  // The base grade weights [I, II, III, IV] of a stage; bossBonus: the 5th-stage bonus of the forest and exploration rolls.
  function baseGradeWeights(p, rank, bossBonus) {
    const boss = bossBonus && rank % 5 === 0, mul = p["baseGrade.bossBonus"];
    const part = (key, m) => { const g = p[key]; return rank < g.from ? 0 : (g.base + g.slope * (rank - g.from)) * (boss ? m : 1); };
    const rare = part("baseGrade.rare", mul.rare), epic = part("baseGrade.epic", mul.epic), legend = part("baseGrade.legend", mul.legend);
    return [10000 - rare - epic - legend, rare, epic, legend];
  }
  // The fiber of an old clear at a stage: the count of the last step whose `from` it has reached (the first step below it).
  function fiber(p, tier) {
    const steps = p["clear.fiber"];
    let count = steps[0].count;
    for (const step of steps) if (tier >= step.from) count = step.count;
    return count;
  }

  // ---------- the loaded data ----------
  let data = null, error = null, base = null;
  function install(source) {
    if (source === undefined) fail("게임 자료 파일(drop-data.js)을 읽지 못했습니다.");
    const copy = freeze(structuredClone(validate(source)));
    return copy;
  }
  function revisionEntry(id) {
    if (error) fail(error);
    const rev = Number.isSafeInteger(id) ? data.revisions[id - 1] : undefined;
    if (!rev) fail("드랍 자료 개정판 " + josa(fmt(id), "이/가") + " 없습니다.");
    return rev;
  }
  const revision = id => revisionEntry(id).params;
  const latest = () => { if (error) fail(error); return data.revisions.length; };
  const legacy = () => revision(1);
  // A run's sealed revision (R2); a run without the mark reads revision 1 (R3).
  const forRun = run => revision(run?.drops ?? 1);
  // An open board game can have missed several revisions. Preserve the exact rules (and cached
  // parameter objects) of every revision that could already be sealed into a running map.
  function acceptAppended(source) {
    const previous = data;
    if (previous && same(previous, source)) return latest();
    if (previous && (!Array.isArray(source?.revisions) || source.revisions.length <= previous.revisions.length ||
      !same(source?.definitions, previous.definitions) ||
      !previous.revisions.every((entry, i) => same(entry, source.revisions[i]))))
      fail("드랍 자료의 기존 개정판이나 정의가 달라졌습니다. 마지막으로 확인한 개정판을 유지합니다.");
    const checked = install(source);
    data = previous ? Object.freeze({...checked, definitions: previous.definitions,
      revisions: Object.freeze([...previous.revisions, ...checked.revisions.slice(previous.revisions.length)])}) : checked;
    error = null;
    return latest();
  }
  // The most any revision gave a value (the spoils cap, §4.3): a number, a part of a byKey value, or (clear.fiber) a stage.
  function maxOver(key, part) {
    if (error) fail(error);
    if (!KEYS.includes(key)) fail("모르는 드랍 값입니다: `" + key + "`");
    return Math.max(...data.revisions.map(r => key === "clear.fiber" ? fiber(r.params, part) : part === undefined ? r.params[key] : r.params[key][part]));
  }
  // Test only (C2): put another data set in place, checked the same way; null puts the file's data back. Game code never calls it.
  function testReplace(source) {
    if (source === null) { data = base; error = null; return; }
    data = install(source);
    error = null;
  }
  try { base = data = install(node ? require("./drop-data.js") : (typeof DropData === "undefined" ? undefined : DropData)); }
  catch (e) {
    if (node) throw e;
    error = "게임 자료 확인 필요 · " + e.message;
  }

  return Object.freeze({KEYS, validate, revision, revisionEntry, latest, legacy, forRun, maxOver, mapOdds, displayMapOdds, threeLineMagicShare, pickRarity, gradeShare, gradeThresholds, pickType,
    baseGradeWeights, fiber, fieldGear, atLeastOne, acceptAppended, get error() { return error; }, get data() { if (error) fail(error); return data; }, testReplace});
})();
if (typeof module !== "undefined") module.exports = DropTables;
