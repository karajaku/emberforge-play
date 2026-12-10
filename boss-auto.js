"use strict";

// Auto boss challenge (docs/boss-auto/plan.md §4). The pure decisions of the boss button on a stage not passed yet:
// whether the device setting stands for this save, when it goes off, and when the boss is asked for. The screen owns
// the clock, the taps and the device setting (prefs.bossAuto); nothing here is saved in the game save, and the only
// command the screen sends is the mapBoss it already had.
const BossAuto = (() => {
  const text = v => typeof v === "string" ? v : "";
  // The device setting as read for this save: a setting made on another save (a game started over) reads as off (§4.1).
  function read(pref, saveId) {
    const on = !!pref && pref.on === true && !!text(pref.save) && pref.save === saveId;
    return {on, after: on ? text(pref.after) : ""};
  }
  // What the setting becomes when it is turned on. defeatId: the defeat result that stands now (seen before the press),
  // so that result does not turn it off again (§4.4).
  const turnedOn = (saveId, defeatId = "") => ({on: true, save: saveId, after: text(defeatId)});
  const lost = last => !!last && (last.kind === "fell" || last.kind === "notYet");
  const wait = Object.freeze({off: "", start: false, key: ""});
  // i: the inputs of §4.2. Returns {off, start, key}: off is "" | "quiet" | "moved" | "defeat"; start asks for the boss once.
  // The first line that fits decides.
  function decide(i) {
    if (!i.on) return wait;                                               // 1
    if (!i.visible || i.window) return wait;                              // 2
    if (i.journey) return {off: "quiet", start: false, key: ""};          // 3
    if (!i.staged || !i.gauge) return wait;                               // 4
    if (!i.gauge.standing) return {off: "moved", start: false, key: ""};  // 5
    const defeat = !i.run && lost(i.last);
    if (defeat && i.last.id !== i.after)                                  // 6
      return i.held ? wait : {off: "defeat", start: false, key: ""};
    if (i.run === "boss" || i.held) return wait;                          // 7
    if (i.gauge.kills < i.gauge.need) return wait;                        // 8
    if (i.stop || i.saving || i.hold) return wait;                        // 9
    if (defeat && !i.answered) return wait;                               // 10
    if (i.key === i.asked) return wait;                                   // 11
    return {off: "", start: true, key: i.key};                            // 12
  }
  // The request's mark: one request per save, entry number and stage (a refusal is not asked again until one changes).
  const key = (saveId, serial, stage) => saveId + ":" + serial + ":" + stage;
  // What a press of the boss button does where the hunt stands (§4.3). place: "journey" | "passed" | "stage" (a stage
  // not passed yet). Returns "once" (the press that was always there: one press, one fight), "on", "off" or "" (dropped).
  function press(place, on, held) {
    if (place !== "stage") return "once";
    if (held) return "";
    return on ? "off" : "on";
  }
  const words = Object.freeze({on: "자동 도전 켬 · 게이지가 차면 도전", off: "자동 도전 끔", defeat: "패배 · 자동 도전 끔"});
  // The words under the button: what is happening now comes first (a boss fight reads 도전 중 whether auto is on or not).
  const label = (fighting, on) => fighting ? "도전 중" : on ? "자동 도전" : "보스 도전";
  return {read, turnedOn, decide, key, press, words, label};
})();

if (typeof module !== "undefined") module.exports = BossAuto;
