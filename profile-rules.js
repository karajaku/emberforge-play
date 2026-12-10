"use strict";
// Profile (docs/profile/plan.md): the player's name, title and picture, and how the header chip shortens a number.
// Every rule lives here; the save check, the commands and the screen call these functions, never a copy.
const ProfileRules = (() => {
  const version = 1;
  const defaultName = "잿불지기";
  // The guild name's rule (web/game.js "guild"): no spaces, complete Hangul syllables, Latin letters and digits.
  const namePattern = /^[가-힣a-zA-Z0-9]{2,12}$/;
  const nameLength = Object.freeze({min:2, max:12});
  const nameRefusal = "이름은 공백 없이 한글·영문·숫자 2~12자입니다.";
  // Removing an id after release needs a new sub-version: a save that holds it would read as corrupt.
  const icons = Object.freeze(["portrait-1", "portrait-2", "portrait-3", "portrait-4"]);
  // Titles (plan §7.1): no effect on any rule; each is held once its record is reached and never lost. `need` is the line a
  // locked title shows. Names fit the chip: eight characters at most, spaces included.
  const titles = Object.freeze([
    {id:"firstEmber", name:"첫 불씨의 주인", need:"첫 여정을 마침", met:(s, graduated) => !!graduated},
    {id:"mossHunter", name:"이끼숲 사냥꾼", need:"1단계 보스 처치", met:s => (s.mapHunt?.highest ?? 0) >= 1},
    {id:"deepGuide", name:"깊은 숲 길잡이", need:"10단계 보스 처치", met:s => (s.mapHunt?.highest ?? 0) >= 10},
    {id:"steelWrist", name:"강철 손목", need:"무기 강화 +10 달성", met:s => (s.best ?? 0) >= 10},
    {id:"seasoned", name:"숙련 모험가", need:"레벨 10 달성", met:s => (s.heroLevel?.level ?? 1) >= 10},
    {id:"hammerAgain", name:"다시 드는 망치", need:"강화 중 장비가 한 번 부서짐", met:s => (s.forgeRisk?.breaks ?? 0) >= 1}
  ].map(Object.freeze));
  const titleIds = Object.freeze(titles.map(t => t.id));
  const titleOf = id => titles.find(t => t.id === id) || null;
  // The ids whose record stands now. graduated: FirstJourney.graduated(s), passed in (this file requires nothing).
  const met = (s, graduated) => titles.filter(t => { try { return !!t.met(s, graduated); } catch { return false; } }).map(t => t.id);
  // Writes the titles newly met into the profile, in the table's order; returns their ids.
  function collect(s, graduated) {
    if (!s?.profile || !Array.isArray(s.profile.titles)) return [];
    const got = met(s, graduated).filter(id => !s.profile.titles.includes(id));
    s.profile.titles.push(...got);
    return got;
  }
  // The title window's rows: held ones first (the latest on top), then the locked ones in the table's order.
  function titleRows(s) {
    const held = [...(s?.profile?.titles || [])].reverse(), worn = s?.profile?.title ?? null;
    return [...held.map(id => ({...titleOf(id), held:true, worn:id === worn})),
      ...titles.filter(t => !held.includes(t.id)).map(t => ({...t, held:false, worn:false}))].map(({met, ...row}) => row);
  }

  const obj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const validName = name => typeof name === "string" && namePattern.test(name);
  const fresh = () => ({version, name:null, title:null, titles:[], icon:icons[0]});
  function valid(p) {
    return obj(p) && Object.keys(p).length === 5 && p.version === version &&
      (p.name === null || validName(p.name)) &&
      Array.isArray(p.titles) && p.titles.every(id => titleIds.includes(id)) && new Set(p.titles).size === p.titles.length &&
      (p.title === null || p.titles.includes(p.title)) && icons.includes(p.icon);
  }
  // What the screen shows: a save without a name (or without a profile) reads as the default name.
  const nameOf = s => (s?.profile && validName(s.profile.name) ? s.profile.name : defaultName);

  // Chip number (plan §4.6): below one million the whole number; from there 만·억·조, always rounded down.
  const groups = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const steps = [[1e12, "조"], [1e8, "억"], [1e4, "만"]];
  function brief(value) {
    if (!Number.isFinite(value) || value < 0) return "—";
    const n = Math.floor(value);
    if (n < 1e6) return groups(n);
    const [size, word] = steps.find(([size]) => n >= size);
    // Integer arithmetic only: tenths of the unit, rounded down.
    const tenths = Math.floor(n / (size / 10)), whole = Math.floor(tenths / 10);
    if (whole >= 1000) return groups(whole) + word;
    return whole + (tenths % 10 ? "." + (tenths % 10) : "") + word;
  }
  const whole = value => (Number.isFinite(value) && value >= 0 ? groups(Math.floor(value)) : "—");

  // ── Combat power (plan §4.2): P = round(K × √(D × E)), from the hero a map entry builds. No enemy, no stage.
  //   D = (s·h·w·χ + pLand·f) × 1000 / I        the ordinary swing's expected damage per second
  //   E = min(2H, H + R/(c·σ0)) / ((1 − G/100)·g)   health an enemy must cut through, armour read at the reference blow σ0·H
  // deps: {combat: AttackSpeedCombat, affix: AffixCombat}; units: MapEquations.units(revision).
  const powerVersion = 1, K = 100, sigma0 = 0.30;
  let landing = null;
  function landingOf(combat) {
    // The same enumeration as MapEquations.swingModel: base 2 against a six-sided defence face.
    if (!landing) {
      let hit = 0, top = 0, blocked = 0, n = 0;
      for (let f = 1; f <= 6; f++) for (let roll = 1; roll <= 20; roll++, n++) {
        const o = combat.attackCheck(roll, f, 2).outcome;
        if (o === "hit") hit++; else if (o === "critical") top++; else if (o === "blocked") blocked++;
      }
      landing = {hit:hit / n, top:top / n, blocked:blocked / n};
    }
    return landing;
  }
  const positive = v => Number.isFinite(v) && v > 0, amount = v => Number.isFinite(v) && v >= 0;
  function parts(hero, units, deps) {
    const st = hero?.bladeCombat;
    if (!st || !units || !deps) return null;
    const {hit, top, blocked} = landingOf(deps.combat);
    const critChance = deps.affix.critChance({bladeCombat:st, firstHit:false}, null);
    const critScale = deps.affix.critMultiplier({bladeCombat:st, enemyHp:0, enemyMax:1});
    const passes = (st.passesBlocks ?? st.blockedDamagePercent === 40) ? (st.blockedDamagePercent ?? 25) / 100 : 0;
    const chi = hit * (1 + critChance / 100 * (critScale - 1)) + top * critScale + blocked * passes;
    const w = (st.journeyWork?.[0] === 1 ? 0.97 : 1) * (st.journeyWork?.[2] === 1 ? 1.03 : 1);
    // The first craft's guard card (FJ03) takes its share off every blow, the same factor the fight applies
    // (docs/first-craft-cards/plan.md §4.5), so the power reads it as endurance.
    const g = (st.journeyWork?.[0] === 1 ? 0.95 : 1) * deps.affix.journeyWard(st);
    const flat = (st.affix?.live?.PN07 || 0) * units.damage;
    const s = st.strike, h = st.hitScale || 1, I = hero.intervalMs, H = hero.hp, R = st.armorRating || 0, G = st.defense || 0;
    const sigma = deps.sigma0 ?? sigma0, threshold = units.rating * sigma * H;
    if (![s, h, I, H, chi, units.rating, units.damage].every(positive) || ![R, G, flat, critChance].every(amount) || G >= 100) return null;
    const damage = (s * h * w * chi + (hit + top) * flat) * 1000 / I;
    const endurance = Math.min(2 * H, H + R / (units.rating * sigma)) / ((1 - G / 100) * g);
    return {damage, endurance, capped:R >= threshold, threshold, critChance, critScale, flat, chi};
  }
  function power(hero, units, deps) {
    const p = parts(hero, units, deps), value = p && Math.round(K * Math.sqrt(p.damage * p.endurance));
    return positive(value) ? value : null;
  }
  // §4.2.1: armour past this adds nothing to the power until health grows.
  const guardCapped = (hero, units, deps) => !!parts(hero, units, deps)?.capped;

  // ── The sheet's stat lines (plan §5). hero/maxHp: what the character sheet reads; lifeParts may be absent.
  function stats(hero, maxHp, units, deps, lifeParts) {
    const st = hero.bladeCombat, p = parts(hero, units, deps), a = st.affix;
    const pct = v => Math.round(v * 10) / 10 + "%", one = v => (Math.round(v * 10) / 10).toFixed(1);
    const rows = [
      {key:"attack", name:"공격", value:one(st.attack)},
      {key:"speed", name:"공격속도", value:positive(hero.intervalMs) ? (Math.round(100000 / hero.intervalMs) / 100).toFixed(2) + "회/초" : "—"},
      {key:"life", name:"최대 체력", value:groups(Math.ceil(maxHp))},
      {key:"guard", name:"방어", value:groups(Math.round(st.armorRating || 0)),
        ...(p?.capped ? {note:"방어 효과 최대 · 전투력에는 더 오르지 않습니다. 체력을 올리면 다시 오릅니다."} : {})},
      {key:"critChance", name:"치명 확률", value:p ? pct(p.critChance) : "—", note:"평타가 보통으로 맞았을 때"},
      {key:"critScale", name:"치명 피해", value:p ? Math.round(p.critScale * 100) + "%" : "—"}];
    const extra = (key, name, v, value, note) => { if (Number.isFinite(v) && v > 0) rows.push({key, name, value:value(v), ...(note ? {note} : {})}); };
    extra("defense", "상시 피해 감소", st.defense, pct, "최대 45%");
    extra("skillWard", "기술 피해 감소", st.skillWard, pct, "적의 기술에만");
    extra("lastWard", "위기 피해 감소", st.lastWard, pct, "체력이 절반 이하일 때");
    extra("journeyWard", "받는 피해 감소", a?.journeyWard, pct, "첫불씨로 새긴 옵션");
    extra("attackBonus", "공격 증가", a?.applied?.P1, v => "+" + pct(v), "위 공격에 이미 들어 있음");
    extra("strikeBonus", "일반 공격 피해", a?.applied?.P2, v => "+" + pct(v), "평타에만");
    extra("flat", "물리 추가 피해", p?.flat, one, "맞을 때마다");
    extra("lifeBonus", "체력 증가", lifeParts?.bonus, v => "+" + pct(v), "위 최대 체력에 이미 들어 있음");
    return rows;
  }

  return {version, defaultName, namePattern, nameLength, nameRefusal, icons, titleIds, validName, fresh, valid, nameOf, brief, whole, titles, titleOf, met, collect, titleRows,
    powerVersion, K, sigma0, parts, power, guardCapped, stats};
})();
if (typeof module !== "undefined") module.exports = ProfileRules;
