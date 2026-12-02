"use strict";

// MC1 (docs/map-continuous-hunt-design.md). The pure decisions of a continuous map chain:
// which stage the next map enters and why a chain stops. The screen owns timers and taps,
// and the chain itself lives in memory only; nothing here is saved.
const MapContinuous = (() => {
  const modes = Object.freeze(["next", "repeat"]);
  const reasons = Object.freeze({
    defeat: "패배", retreat: "지도 포기", food: "무료 식량 없음", full: "보관함 가득",
    locked: "입장 불가", manual: "연속 중지", away: "화면을 떠남",
  });
  const grades = ["magic", "rare", "unique"];
  const mode = value => modes.includes(value) ? value : "next";

  function start(tier, chosen, gold) {
    return {mode: mode(chosen), tier, rounds: 0, wins: 0, gold0: gold, ticketsUsed: 0, ticketLost: false,
      items: {magic: 0, rare: 0, unique: 0}, seen: null};
  }
  // Count a finished map once, whichever render first sees its receipt.
  function record(chain, last) {
    if (!chain || !last || chain.seen === last.id) return chain;
    const items = {...chain.items};
    for (const item of last.bagItems || []) {
      if (item.type === "material" || item.type === "ember" || !grades.includes(item.rarity)) continue;
      items[item.rarity] += Number.isSafeInteger(item.count) && item.count > 0 ? item.count : 1;
    }
    // HL1: the levels a map raised (version 11 receipts carry them; older maps raise none).
    const levels = (chain.levels || 0) + Math.max(0, (last.level?.to ?? 0) - (last.level?.from ?? 0));
    return {...chain, rounds: chain.rounds + 1, wins: chain.wins + Number(!!last.won), items, levels, seen: last.id};
  }
  // After a map closes: the next entry, or the reason to stop. A defeat never re-enters,
  // and a chain only spends free provisions; purchased ones stay for a deliberate tap.
  function decide(map, hunting, chain) {
    const last = map?.last;
    if (!chain || !last || map.run) return {stop: "locked"};
    if (last.retreated) return {stop: "retreat"};
    // On a loss the record is unchanged, so a stage above it was a ticket entry.
    if (!last.won) return {stop: "defeat", ticketLost: last.tier > 1 && last.tier > map.highest};
    if (last.overflow?.length) return {stop: "full"};
    if (!(hunting?.free >= 1)) return {stop: "food"};
    const tier = chain.mode === "repeat" ? chain.tier : last.tier + 1;
    const ticket = tier > 1 && tier > map.highest;
    if (tier > Math.max(1, map.highest + 1) || (ticket && !(map.tickets > 0))) return {stop: "locked"};
    return {tier, ticket};
  }
  function entered(chain, ticket) {
    return {...chain, ticketsUsed: chain.ticketsUsed + Number(!!ticket)};
  }
  function stopText(stop) {
    if (!stop) return "";
    if (stop.stop === "manual") return reasons.manual;
    return "연속 멈춤 · " + reasons[stop.stop] + (stop.ticketLost ? " · 도전 지도 1장 잃음" : "");
  }
  function summary(chain, gold) {
    if (!chain || !chain.rounds) return "";
    const fmt = n => Math.max(0, n).toLocaleString("ko-KR");
    const parts = ["연속 " + chain.rounds + "판", "완주 " + chain.wins, "골드 +" + fmt(gold - chain.gold0)];
    if (chain.levels) parts.push("레벨 +" + chain.levels);
    if (chain.items.magic) parts.push("매직 " + chain.items.magic);
    if (chain.items.rare) parts.push("레어 " + chain.items.rare);
    if (chain.items.unique) parts.push("유니크 " + chain.items.unique);
    return parts.join(" · ");
  }
  return {modes, reasons, mode, start, record, decide, entered, stopText, summary};
})();

if (typeof module !== "undefined") module.exports = MapContinuous;
