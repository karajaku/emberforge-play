"use strict";
const LiveData = (() => {
  const defaults = {
    game: {
      swords: ["순철 장검", "서리결 장검", "황혼의 마검", "태양의 성검"],
      armors: ["순철 흉갑", "청명한 흉갑", "황혼의 흉갑", "별무리 성갑"],
    },
    balance: {
      journeyDailyGold: 1000, journeyForestGold: 1400, journeyForgeBase: 100,
      // ST1: journey saves sell ore at the old price ÷ this. Bound to goldShop.tank below (docs/shop-tab/plan.md §5.2).
      journeyOreDivisor: 1000,
      dailyGold: 1000000, dailyTickets: 10, forestBaseGold: 800,
      // Indexed by current level. Sword tuples are success, drop, destruction. See reference/sword-raising-balance.md.
      swordRates: [
        [100,0,0], [100,0,0], [100,0,0], [95,0,0], [90,0,0],
        [85,0,0], [80,0,0], [75,0,0], [70,0,0], [60,0,0],
        [50,10,0], [40,10,5], [30,10,5], [20,10,5], [10,10,5],
        [5,10,5], [4,10,5], [3,10,5], [2,10,5], [1,10,5],
      ],
      armorRates: [100,100,100,95,90,85,80,75,70,60,50,40,30,20,10,5,4,3,2,1],
    },
    shop: { 0: 20, 1: 10, 2: 60, 3: 30, steady: 30, balance: 40, gamble: 60, option: 50, fate: 100, white: 200, chaos: 4000, origin: 10000 },
    // ST1 gold shop for journey-economy saves (docs/shop-tab/plan.md §5). Older saves keep their own price list in game.js.
    goldShop: { scroll: 8000, tank: 8000 },
    events: [],
  };
  let current = defaults;
  function keys(value, expected) {
    return value && typeof value === "object" && !Array.isArray(value) &&
      Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
  }
  function number(value, low, high) {
    return Number.isSafeInteger(value) && value >= low && value <= high;
  }
  function name(value) {
    return typeof value === "string" && value === value.trim() && /^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9 ·()-]{1,32}$/u.test(value);
  }
  function utc(value) {
    if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
    const ms = Date.parse(value);
    return Number.isFinite(ms) && new Date(ms).toISOString() === value;
  }
  // Remote configs written before a key existed are completed from the defaults, never rejected for it.
  function normalize(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return data;
    const out = {...data};
    if (!Object.hasOwn(out, "goldShop")) out.goldShop = {...defaults.goldShop};
    if (out.balance && typeof out.balance === "object" && !Array.isArray(out.balance)) {
      const balance = {...out.balance};
      for (const key of Object.keys(defaults.balance)) if (!Object.hasOwn(balance, key)) balance[key] = defaults.balance[key];
      out.balance = balance;
    }
    return out;
  }
  // A bought tank must never sell back for more than it cost, even at the best market and with fever (plan §5.2).
  function tankRange(divisor) {
    return {low:Math.ceil(7804570 / divisor), high:8000 + Math.floor(4025847 / divisor)};
  }
  function validate(input) {
    const data = normalize(input);
    if (!keys(data, Object.keys(defaults)) || !keys(data.game, ["swords", "armors"]) ||
        ![data.game.swords, data.game.armors].every(list => Array.isArray(list) && list.length === 4 && Array.from(list).every(name)))
      throw new Error("검과 갑옷 이름을 확인하세요.");
    const b = data.balance;
    if (!keys(b, Object.keys(defaults.balance)) || !number(b.dailyGold, 1, 100000000) ||
        !number(b.dailyTickets, 1, 100) || !number(b.forestBaseGold, 4, 100000) || b.forestBaseGold % 4)
      throw new Error("출석 보상과 숲 기본 골드 범위를 확인하세요.");
    if (!number(b.journeyDailyGold, 1, 100000000) || !number(b.journeyForestGold, 1, 100000) ||
        !number(b.journeyForgeBase, 2, 100000) || b.journeyForgeBase % 2)
      throw new Error("본편 출석 보상, 숲 골드와 재련 비용을 확인하세요.");
    const percent = n => number(n, 0, 100);
    if (!Array.isArray(b.swordRates) || b.swordRates.length !== 20 ||
        !Array.from(b.swordRates).every((row, level) => Array.isArray(row) && row.length === 3 &&
          Array.from(row).every(percent) && row[0] + row[1] + row[2] <= 100 && (level > 0 || row[1] === 0)) ||
        !Array.isArray(b.armorRates) || b.armorRates.length !== 20 || !Array.from(b.armorRates).every(percent))
      throw new Error("각 단계의 강화 확률과 합계를 확인하세요.");
    if (!keys(data.shop, Object.keys(defaults.shop)) ||
        !Object.entries(data.shop).every(([id, price]) => number(price, id === "2" ? 30 : 1, 1000000)))
      throw new Error("상점 구매 가격을 확인하세요.");
    if (!number(b.journeyOreDivisor, 600, 2000))
      throw new Error("본편 광물 시세 나눗수(600~2,000)를 확인하세요.");
    const tank = tankRange(b.journeyOreDivisor);
    if (!keys(data.goldShop, Object.keys(defaults.goldShop)) || !number(data.goldShop.scroll, 5000, 9500) ||
        !number(data.goldShop.tank, tank.low, tank.high))
      throw new Error("골드 상점 가격을 확인하세요. 주문서 5,000~9,500 G, 산소통 " +
        tank.low.toLocaleString("ko-KR") + "~" + tank.high.toLocaleString("ko-KR") + " G(광물 나눗수에 따라 달라짐)");
    if (!Array.isArray(data.events) || data.events.length > 24) throw new Error("이벤트는 최대 24개까지 등록할 수 있습니다.");
    const ids = new Set();
    for (const e of data.events) {
      if (!keys(e, ["id", "name", "enabled", "startsAt", "endsAt", "multiplier"]) ||
          typeof e.id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(e.id) ||
          ids.has(e.id) || !name(e.name) || typeof e.enabled !== "boolean" ||
          !utc(e.startsAt) || !utc(e.endsAt) || e.startsAt >= e.endsAt || !number(e.multiplier, 2, 10))
        throw new Error("이벤트 이름·기간·배율을 확인하세요.");
      ids.add(e.id);
    }
    return data;
  }
  function forestMultiplier(time) {
    let multiplier = 1;
    for (const e of current.events) {
      if (e.enabled && time >= Date.parse(e.startsAt) && time < Date.parse(e.endsAt))
        multiplier = Math.max(multiplier, e.multiplier);
    }
    return multiplier;
  }
  function forestGold(rank, time) {
    return rank * rank * current.balance.forestBaseGold * forestMultiplier(time);
  }
  return { defaults, normalize, validate, tankRange, forestMultiplier, forestGold, get current() { return current; }, apply(data) { current = validate(data); } };
})();
if (typeof module !== "undefined") module.exports = LiveData;
