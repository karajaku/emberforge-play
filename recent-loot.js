"use strict";

// RL1 (docs/recent-loot-rail.md). The order in which map loot arrived, kept in memory
// only. It reads settled state (run.pickups, last.bagItems) instead of loot effects,
// because effects are skipped while the page is hidden. Nothing here is saved.
const RecentLoot = (() => {
  const rewards = typeof module !== "undefined" ? require("./map-rewards.js") : MapRewards;
  const categories = Object.freeze(["unique", "rare", "ember", "magic", "material"]);
  const defaults = Object.freeze(["unique", "rare", "ember"]);
  const capacity = 60;
  const gearTypes = new Set(["weapon", "armor", "outfit", "gear"]);
  const positive = n => Number.isSafeInteger(n) && n > 0;

  // A full storage pays ore instead of the item; the bag stacks it as 각인석.
  function normalize(item) {
    if (!item || item.type === "gold" || !positive(item.count)) return null;
    if (item.type === "ore") return {type: "material", icon: "ore", name: "각인석", rarity: "normal", count: item.count};
    // A piece taken apart as it arrived: the row counts its awakening stones (docs/salvage-awakening/plan.md §6).
    if (item.type === "stone") return {type: "material", icon: "stone", name: "각성석", rarity: "normal", count: item.count};
    return item;
  }
  function category(item) {
    // Normal gear is never listed: it shares the rare art without its light (RL1 §4).
    if (gearTypes.has(item.type)) return ["unique", "rare", "magic"].includes(item.rarity) ? item.rarity : null;
    if (item.type === "ember") return "ember";
    if (item.type === "material") return item.rarity === "unique" ? "unique" : "material";
    return null;
  }
  const interest = item => ["unique", "rare", "ember"].includes(category(item));
  // Same identity as the bag: stacks for materials and embers, one row per gear.
  function stackKey(item) {
    if (item.type === "ember") return "ember:" + item.n;
    if (item.type === "material") return "material:" + item.name.replace(/ \+1$/, "");
    return null;
  }
  const gearKey = item => [item.type, item.name, item.itemLevel ?? "", item.rarity].join("|");
  const validId = id => typeof id === "string" && /^[abg][1-9]\d*$/.test(id);

  function filter(value) {
    if (!Array.isArray(value)) return new Set(defaults);
    return new Set(value.filter(name => categories.includes(name)));
  }
  const shown = (item, on) => on.has(category(item));

  function create() {
    return {entries: [], serial: 0, runId: null, length: 0, seen: [], closed: null, ready: false};
  }
  function push(log, item, on) {
    const key = stackKey(item), last = log.entries.at(-1);
    if (key && last?.key === key) {
      last.count += item.count;
      return;
    }
    log.entries.push({id: ++log.serial, key, item, count: item.count});
    if (log.entries.length <= capacity) return;
    // Evict what the player cannot see first, then what they do not watch for.
    const rules = [entry => !shown(entry.item, on), entry => !interest(entry.item), () => true];
    for (const rule of rules) {
      const index = log.entries.findIndex(rule);
      if (index >= 0) { log.entries.splice(index, 1); return; }
    }
  }
  function add(log, items, on) {
    for (const raw of items) {
      const item = normalize(raw);
      if (item && category(item)) push(log, item, on);
    }
  }
  // Clear rewards = the closed bag minus what was already recorded from this run.
  function clearRewards(bag, seen) {
    const stacks = new Map(), gear = new Map(), ids = new Set();
    for (const raw of seen) {
      const item = normalize(raw);
      if (!item) continue;
      const key = stackKey(item);
      if (key) stacks.set(key, (stacks.get(key) || 0) + item.count);
      else if (validId(item.itemId)) ids.add(item.itemId);
      else gear.set(gearKey(item), (gear.get(gearKey(item)) || 0) + 1);
    }
    const rest = [];
    for (const raw of bag) {
      const item = normalize(raw);
      if (!item) continue;
      const key = stackKey(item);
      if (key) {
        const left = item.count - (stacks.get(key) || 0);
        stacks.set(key, Math.max(0, (stacks.get(key) || 0) - item.count));
        if (left > 0) rest.push({...item, count: left});
      } else if (validId(item.itemId) && ids.has(item.itemId)) ids.delete(item.itemId);
      else if ((gear.get(gearKey(item)) || 0) > 0) gear.set(gearKey(item), gear.get(gearKey(item)) - 1);
      else rest.push(item);
    }
    // Something seen is missing from the bag: skip the clear rather than add a wrong row (RL1 §3.2).
    if (ids.size || [...stacks.values(), ...gear.values()].some(n => n > 0)) return [];
    return rest;
  }
  // Compare this render's map state with the last one seen. Idempotent for an unchanged state.
  function observe(log, map, on = filter()) {
    const run = map?.run, last = map?.last;
    if (!log.ready) {
      // A reload seeds only the current run, whose pickups keep their order.
      log.ready = true;
      if (!run) { log.closed = last?.id ?? null; return log; }
    }
    if (run) {
      if (run.id !== log.runId) {
        // A run that ended between two renders still pays its clear rewards.
        if (log.runId && log.closed !== log.runId && last?.id === log.runId) close(log, last, on);
        Object.assign(log, {runId: run.id, length: 0, seen: []});
      }
      const pickups = Array.isArray(run.pickups) ? run.pickups : [];
      if (pickups.length > log.length) {
        const fresh = pickups.slice(log.length).map(rewards.displayPickup);
        add(log, fresh, on);
        log.seen.push(...fresh);
        log.length = pickups.length;
      }
      return log;
    }
    if (last?.id && log.closed !== last.id) close(log, last, on);
    return log;
  }
  function close(log, last, on) {
    const bag = Array.isArray(last.bagItems) ? last.bagItems : [];
    // A run never seen in progress arrives as one batch; it cannot be ordered further.
    add(log, last.id === log.runId ? clearRewards(bag, log.seen) : bag, on);
    log.closed = last.id;
  }
  // Rows to draw, oldest first; neighbours with the same stack merge after filtering.
  function visible(log, on, limit) {
    const rows = [];
    for (const entry of log.entries) {
      if (!shown(entry.item, on)) continue;
      const previous = rows.at(-1);
      if (entry.key && previous?.key === entry.key) {
        previous.count += entry.count;
        previous.ids.push(entry.id);
        continue;
      }
      rows.push({id: entry.id, ids: [entry.id], key: entry.key, item: entry.item, count: entry.count});
    }
    return limit >= 0 ? rows.slice(Math.max(0, rows.length - limit)) : rows;
  }
  const names = {unique: "유니크", rare: "레어", ember: "불씨", magic: "매직", material: "재료"};
  function summary(rows) {
    const counts = {};
    for (const row of rows) {
      const c = category(row.item);
      counts[c] = (counts[c] || 0) + row.count;
    }
    const parts = categories.filter(c => counts[c]).map(c => names[c] + " " + counts[c]);
    return parts.length ? "최근 획득 · " + parts.join(" · ") : "최근 획득 없음";
  }
  // RL2: the owned item a rail cell refers to, or null when it was salvaged, sold or never numbered.
  const slotTypes = {weapon: "blade", armor: "chest", outfit: "outfit"};
  function owned(entries, item) {
    if (!item || !validId(item.itemId) || !slotTypes[item.type]) return null;
    return entries.find(entry => entry.id === item.itemId && entry.type === slotTypes[item.type]) || null;
  }
  // RL2 §R2-5: hunting continues only behind the detail opened from a rail cell.
  // The exemption ends for good once the modal closes or changes, even if it later returns.
  function detailGuard() { return {key: null}; }
  function railOpened(guard, key) { guard.key = key || null; return guard; }
  function exempt(guard, modal) {
    if (guard.key && modal !== guard.key) guard.key = null;
    return !!guard.key && modal === guard.key;
  }
  return {owned, detailGuard, railOpened, exempt, categories, defaults, capacity, names, filter, category, interest, create, observe, visible, summary, clearRewards};
})();
if (typeof module !== "undefined") module.exports = RecentLoot;
