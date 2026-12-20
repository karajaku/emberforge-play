"use strict";

// The board supplies the tutorial definitions. Rules supply saved state and the facts a card needs.
const TutorialModules = (() => {
  function readData() {
    if (typeof module === "undefined") return GuideData;
    try { return require("./guide-data.js"); }
    catch (error) { if (error.code !== "MODULE_NOT_FOUND") throw error; return {}; }
  }
  const data = readData();
  const list = data.params?.modules ?? [];
  const byKey = new Map(list.map(row => [row.key, row]));
  const stage = s => s?.mapHunt?.run?.tier ?? s?.mapHunt?.stage ?? ((s?.mapHunt?.highest ?? 0) + 1);
  const get = key => byKey.get(key);
  const enabled = (key, s) => {
    const row = get(key);
    if (!row || row.on === false) return false;
    const n = stage(s);
    return (row.minStage === undefined || n >= row.minStage) && (row.maxStage === undefined || n <= row.maxStage);
  };
  const priority = row => row.priority ?? 999;
  function ordered(group, s) {
    return list.filter(row => row.group === group && enabled(row.key, s)).sort((a, b) => priority(a) - priority(b));
  }
  function first(group, s, resolve) {
    for (const row of ordered(group, s)) {
      const result = resolve(row);
      if (result) return result;
    }
    return null;
  }
  function state(key, variant = "default", values = {}) {
    const variants = get(key)?.states;
    return Object.fromEntries(Object.entries({...variants?.default, ...variants?.[variant]}).map(([field, value]) =>
      [field, value.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (match, token) => String(values[token] ?? ""))]));
  }
  function card(key, variant, values, tip) {
    const v = state(key, variant, values);
    return {id:key, bold:v.title ?? "", fact:v.fact ?? "", voice:v.hint ?? v.title ?? "", mark:v.mark ?? "map", place:v.place ?? "forest", button:v.button,
      hand:v.hand, ...(v.action ? {press:v.action} : {}), tip:tip ?? {id:key}};
  }
  return {list, get, enabled, ordered, first, state, card};
})();

if (typeof module !== "undefined") module.exports = TutorialModules;
