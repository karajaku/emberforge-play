"use strict";
const saveKey = SaveStore.keys.current,
  settingsKey = "emberforge.preferences.v1";
const store = SaveStore.create(() => localStorage);
const saveLock = SaveStore.createLock({ get locks() { return navigator.locks; }, get indexedDB() { return window.indexedDB; } });
let state = null, storageError = null, ready = false;
let openTrainingAfterSave = false;
// Synchronous count of act() bodies running inside the save lock; blocks automatic stories.
let actInFlight = 0;
function isOfficialPlay() {
  return location.origin === "https://karajaku.github.io" &&
    ["/emberforge-play/", "/emberforge-play/index.html"].includes(location.pathname);
}
function readState() { return store.load({ guardArchived: isOfficialPlay() }); }
function startsInFirstJourney() {
  return store.currentKey === SaveStore.keys.current && (isOfficialPlay() || FirstForestSession.isLocal());
}
function newPlayerState() {
  if (!startsInFirstJourney()) return Game.freshJourney();
  history.replaceState(null, "", "#world");
  return Game.firstJourney.join(null, Game);
}
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const motionEnabled = () => prefs.motion && (prefs.motionOverride || !reducedMotion.matches);
function syncMotion() {
  document.body.dataset.motion = motionEnabled() ? "on" : "off";
  document.body.dataset.motionOverride = prefs.motionOverride ? "full" : "system";
  if (!motionEnabled()) {
    Impacts.clear(); Feedback.clear();
    MonsterMotion.stop(document);
    for (const animation of document.getAnimations()) animation.cancel();
  }
}
reducedMotion.addEventListener("change", syncMotion);
let prefs = { sound: true, music: true, musicVolume: .35, motion: !matchMedia("(prefers-reduced-motion: reduce)").matches, motionOverride:false };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(settingsKey) || "{}"));
} catch {}
let towerSceneError = "";
let towerScreen = "climb", towerChestTier = 0, towerBatchSize = 1, towerStartMode = "auto";
let archiveBlade = false;
let forgeOutfitSlot = "";
let gear = "weapon",
  towerMode = "infinite",
  modal = "",
  battle = null;
let huntStart = -1000,
  animationStart = -1000,
  lastFocus = null;
let bagGearPendingResult = null;
const allRoutes = ["forge", "world", "bag", "shop", "growth", ...Object.keys(zones)];
const current = () => {
  const [id, page] = location.hash.slice(1).split("/");
  if (id === "world" && !page) return "forest";
  return allRoutes.includes(id) ? id : "forge";
};
const images = {};
for (const id of [
  "blade",
  "blade1",
  "blade2",
  "blade3",
  "blade-axe",
  "blade-mace",
  "blade-dagger",
  "cuirass",
  "boar",
  "scarecrow",
  "sentinel",
  "golem",
  "dragon",
]) {
  const im = new Image();
  im.src = "assets/" + id + "-sheet.png";
  images[id] = im;
}
function save(mode = "normal") {
  state = store.commit(state, mode);
  if (openTrainingAfterSave) {
    openTrainingAfterSave = false;
    history.replaceState(null,"","#forge/training");
  }
  repeatHunting.committed();
  if (bagGearPendingResult) {
    InventoryView.finishCleanup(state,bagGearPendingResult);
    bagGearPendingResult = null;
  }
}
function sync() {
  const completed = state.autoMine?.completed;
  Game.settle(state);
  return completed !== state.autoMine?.completed;
}
let queue = Promise.resolve();
let restarting = false, firstJourneyResetPending = false, lastLiningPress = -Infinity;
const autoCombat = AutoCombat.create({
  game: Game, hunt: () => state?.hunt,
  allowed: () => ready && !storageError && !restarting && !document.hidden,
  execute: guard => act(null, "", undefined, guard),
});
const repeatHunting = RepeatHunting.create({
  game: Game, state: () => state,
  allowed: () => ready && !storageError && !restarting && !document.hidden,
  execute: guard => act(null, "", undefined, undefined, guard),
});
function startAutoHunt(rank) {
  if (!repeatHunting.start(rank)) return;
  if (state.hunt) autoCombat.select("auto");
  else autoCombat.stop();
  render(); repeatHunting.refresh();
}
function failSave(error) {
  FirstForestSession.stopClock();
  cancelForgePress();
  HuntEffects.cancel();
  HuntWatch.stop('', false);
  repeatHunting.stop(error.code === "conflict" ? "저장 충돌" : "저장 실패");
  autoCombat.stop();
  storageError = error.code || "write";
  Feedback.clear();
  GameSound.stop();
  renderHuntMode();
  showSaveGuard();
}
function locked(fn, maintenance = false) {
  const run = () => {
    if (restarting || (!maintenance && (!ready || storageError))) return;
    if (!maintenance) store.check();
    return fn();
  };
  queue = queue.catch(() => {}).then(() => saveLock(run)).catch(failSave);
  return queue;
}
function reloadNewGame() {
  HuntWatch.stop('', false);
  repeatHunting.stop("초기화");
  autoCombat.stop();
  restarting = true;
  history.replaceState(null, "", state.firstJourney ? "#world" : "#forge");
  location.reload();
}
function startNewGame() {
  HuntWatch.stop('', false);
  repeatHunting.stop("초기화");
  autoCombat.stop();
  return locked(() => {
    if (modal !== "confirmNewGame") return;
    const startFirstJourney = startsInFirstJourney();
    state = Game.resetProgress(state, Date.now(), { startFirstJourney });
    firstJourneyResetPending = startFirstJourney;
    save("reset");
    reloadNewGame();
  });
}
function showSaveGuard() {
  const messages = {
    corrupt: "저장 데이터가 손상되었습니다. 원본은 그대로 보존되어 있습니다.",
    missing: "최신 저장을 찾을 수 없습니다. 남아 있는 정상본을 확인해 주세요.",
    future: "더 최신 버전에서 만든 저장입니다. 게임을 업데이트한 뒤 다시 열어 주세요. 이전 저장으로 되돌리지 않습니다.",
    quota: "기기의 저장 공간이 부족합니다. 공간을 확보한 뒤 재시도해 주세요. 정상본을 지우지 않았습니다.",
    access: "브라우저가 저장 접근을 허용하지 않습니다. 이 사이트의 저장 권한을 확인해 주세요.",
    write: "이 기기에 저장하지 못했습니다. 저장 기능을 확인하고 재시도해 주세요.",
    conflict: "다른 탭에서 진행이 바뀌었습니다. 이 탭의 진행으로 덮어쓰지 않았습니다.",
    locking: "안전한 저장 잠금을 사용할 수 없어 읽기 전용으로 대기합니다. 다른 탭을 닫고 저장이 허용된 최신 브라우저에서 다시 열어 주세요.",
    "no-backup": "복구 가능한 직전 정상본을 찾지 못했습니다. 원본은 보존되어 있습니다.",
  };
  let backup = null;
  try { backup = store.backup(); } catch {}
  const time = value => value ? new Date(value).toLocaleString("ko-KR") : "아직 없음";
  el("saveGuardMessage").textContent = messages[storageError] || messages.write;
  el("saveGuardPending").textContent = store.pending
    ? "미저장 진행을 이 탭에 보관하고 있습니다. 재시도 전까지 추가 진행을 멈췄습니다. 이 탭을 닫으면 미저장 진행은 사라집니다."
    : "진행 변경과 자동 진행을 멈췄습니다. 임시 새 게임으로 전환하지 않습니다.";
  el("saveGuardTime").textContent = "마지막 정상 저장: " + time(store.lastSavedAt);
  if (repeatHunting.summary?.unconfirmed) el("saveGuardPending").textContent +=
    " 반복 요약은 정상 저장된 소비·결과만 집계합니다. 미확정 입장·결과·보물은 같은 후보의 저장 재시도 성공 후 한 번 반영하며 반복은 재개하지 않습니다.";
  el("saveBackupInfo").textContent = backup?.firstForest ? "직전 정상본: 첫 여정 · 완료한 가이드 " + backup.firstForest.claimed + "개 · " + fmt(backup.gold) + " G" : backup ? "직전 정상본: " + time(backup._save?.savedAt || backup.last) +
    " · 무기 +" + backup.weapon.level + " · " + fmt(backup.gold) + " G · 환생 " + backup.rebirths + "회" : "복구 가능한 직전 정상본 없음";
  el("saveRetry").hidden = storageError === "future" || storageError === "conflict";
  el("saveRecover").hidden = !backup || storageError === "future" || store.pending || storageError === "conflict";
  // An unreadable wallet cannot safely be replaced with a new first grant.
  el("saveReset").hidden = true;
  el("saveReload").textContent = store.pending ? "미저장 진행을 포기하고 최신 저장 읽기" : "최신 저장 다시 읽기";
  el("saveGuard").hidden = false;
  for (const node of document.querySelectorAll("body > header, body > main, #noticeSlot, #quest-dialogue, #quest-speech-status, #mobileNav, #shade")) node.inert = true;
  el("saveGuardTitle").focus();
}
function resumeSaved() {
  if (Game.firstJourney.canJoin(state)) {
    state = Game.firstJourney.join(state, Game);
    history.replaceState(null, "", state.firstJourney.claimed>=5 ? "#forge/training" : "#world");
    save("firstForestHandoff");
  }
  FirstForestSession.unmount();
  Game.blades.state(state);
  HuntWatch.stop('', false);
  repeatHunting.stop("저장 복귀");
  autoCombat.stop();
  storageError = null;
  ready = true;
  HuntWatch.restoreReceipt();
  active = 0;
  tickTime = Date.now();
  el("saveGuard").hidden = true;
  for (const node of document.querySelectorAll("[inert]")) node.inert = false;
  closeModal(false);
  render();
  autoStory(true); // session start or save recovery is a safe point
}
// An animation that ends by itself re-checks the story it deferred, once.
Feedback.onIdle(() => {
  syncLesson();
  autoStory();
});
function storageAction(action) {
  if (action === "reload") {
    if (!store.pending || confirm("이 탭의 미저장 진행을 포기하고 기기의 최신 저장을 읽을까요?")) location.reload();
    return;
  }
  if (action === "reset") return;
  if (action === "recover" && !confirm("표시된 직전 정상본으로 복구할까요? 비축 식량도 그때의 잔량으로 돌아갑니다. 현재 원본도 별도로 보존합니다.")) return;
  return locked(() => {
    if (!storageError) return; // Ignore already queued recovery/retry double-clicks.
    if (action === "recover") state = store.recover();
    else if (store.pending) {
      save();
      if (firstJourneyResetPending) return reloadNewGame();
    } else {
      firstJourneyResetPending = false;
      state = readState();
      if (!state) { state = newPlayerState(); save(); }
      else if (store.needsMigration) save();
    }
    if (InventoryView.cleanupSending)
      InventoryView.finishCleanup(state,{ok:false,message:"저장에 기록되지 않았습니다. 분해할 장비를 다시 확인하세요."});
    resumeSaved();
  }, true);
}
const toast = el("toast");
let toastTimer = 0, toastRevision = 0, toastDeadline = 0, toastRemaining = 4500, toastPaused = false;
function dismissToast() {
  clearTimeout(toastTimer);
  toast.classList.remove("on");
  el("noticeSlot").hidden = true;
  syncLesson();
  requestAnimationFrame(() => { fitNoticeRails(); placeLesson(); showLessonAlert(); });
  document.querySelectorAll(".has-notice").forEach(node => node.classList.remove("has-notice"));
}
// Bound side actions by the measured caption, including wrapped names and summaries.
let forgeRailObserver;
function fitNoticeRails() {
  const layout = document.querySelector('#screen > .forge-layout');
  const stage = layout?.querySelector('.stage-side');
  const caption = stage?.querySelector('.forge-slide .caption, .scene .caption');
  if (!stage || !caption) return;
  let right = stage.querySelector('.forge-dispose-rail');
  const duel = stage.querySelector(':scope > .ui-daily-duel');
  if (duel) {
    if (!right) {
      right = document.createElement('nav');
      right.className = 'ui-forge-rail forge-dispose-rail';
      right.setAttribute('aria-label', '대장간 추가 작업');
      stage.append(right);
    }
    right.setAttribute('aria-label', '대장간 추가 작업');
    right.prepend(duel);
  }
  const rails = [...stage.querySelectorAll('.ui-forge-rail')];
  if (!rails.length) return;
  for (const rail of rails) rail.classList.remove('notice-bounded');
  const defaultTop = parseFloat(getComputedStyle(rails[0]).top);
  const origin = stage.getBoundingClientRect();
  const top = layout.classList.contains('has-notice') ? el('noticeSlot').getBoundingClientRect().bottom + 4 : origin.top + defaultTop;
  const height = Math.max(0, caption.getBoundingClientRect().top - 4 - top);
  for (const rail of rails) {
    rail.classList.add('notice-bounded');
    rail.style.setProperty('--notice-rail-top', (top - origin.top) + 'px');
    rail.style.setProperty('--notice-rail-height', height + 'px');
    rail.classList.remove('notice-compact');
    if (rail.scrollHeight > rail.clientHeight + 1) rail.classList.add('notice-compact');
    if (!rail.dataset.noticeScroll) {
      rail.dataset.noticeScroll = 'true';
      const indicators = () => {
        rail.classList.toggle('can-scroll-up', rail.scrollTop > 1);
        rail.classList.toggle('can-scroll-down', rail.scrollTop + rail.clientHeight < rail.scrollHeight - 1);
      };
      rail.addEventListener('scroll', indicators, {passive:true});
      rail.addEventListener('focusin', event => {
        const button = event.target.closest('button');
        if (!button) return;
        revealNoticeRailButton(button);
      });
    }
    if (rail.contains(document.activeElement)) revealNoticeRailButton(document.activeElement);
    rail.classList.toggle('can-scroll-up', rail.scrollTop > 1);
    rail.classList.toggle('can-scroll-down', rail.scrollTop + rail.clientHeight < rail.scrollHeight - 1);
  }
}
function revealNoticeRailButton(button) {
  const rail = button.closest('.notice-bounded');
  if (!rail) return;
  const b = button.getBoundingClientRect(), r = rail.getBoundingClientRect();
  if (b.top < r.top) rail.scrollTop -= Math.ceil(r.top - b.top);
  else if (b.bottom > r.bottom) rail.scrollTop += Math.ceil(b.bottom - r.bottom);
}
function observeNoticeRails() {
  forgeRailObserver?.disconnect();
  forgeRailObserver = new ResizeObserver(() => { fitNoticeRails(); placeLesson(); });
  for (const node of document.querySelectorAll('#screen > .forge-layout .stage-side, #screen > .forge-layout .caption')) forgeRailObserver.observe(node);
  fitNoticeRails();
}
window.addEventListener('resize', fitNoticeRails);
function placeToast() {
  const slot = el("noticeSlot");
  if(EmberScene.visible && toast.classList.contains("on")){
    EmberScene.host.querySelector(".ember-scene-message")?.append(slot);slot.hidden=false;scheduleToastDismissal();return;
  }
  // Keep the live region outside replaced screen/modal markup while rendering.
  if (!toast.classList.contains("on")) return;
  document.querySelectorAll(".has-notice").forEach(node => node.classList.remove("has-notice"));
  const inModal = !el("shade").hidden;
  if (inModal && (modal.startsWith("blade") || modal.startsWith("soul:") ||
      modal.startsWith("outfit:") || modal.startsWith("inventory-") || modal === "storyScene")) { dismissToast(); return; }
  const host = inModal ? el("modalBody") :
    document.querySelector("#screen > .forge-layout") || el("screen");
  host.prepend(slot);
  host.classList.add("has-notice");
  slot.hidden = false;
  requestAnimationFrame(() => { fitNoticeRails(); placeLesson(); scheduleToastDismissal(); });
}
function scheduleToastDismissal() {
  clearTimeout(toastTimer);
  const body = el("noticeText"), revision = toastRevision;
  const overflowing = body.scrollHeight > body.clientHeight + 1;
  body.setAttribute("aria-label", overflowing ? "알림 내용 · 위아래로 스크롤하여 전체 읽기" : "알림 내용");
  if (!toast.classList.contains("on")) return;
  const reading = overflowing || toast.matches(":hover, :focus-within");
  if (reading) {
    if (!toastPaused && toastDeadline) toastRemaining = Math.max(0, toastDeadline - performance.now());
    toastPaused = true;
    toastDeadline = 0;
    return;
  }
  if (toastPaused || !toastDeadline) toastDeadline = performance.now() + toastRemaining;
  toastPaused = false;
  toastTimer = setTimeout(() => { if (revision === toastRevision) dismissToast(); }, Math.max(0, toastDeadline - performance.now()));
}
el("noticeClose").addEventListener("click", dismissToast);
toast.addEventListener("pointerenter", scheduleToastDismissal);
toast.addEventListener("focusin", scheduleToastDismissal);
toast.addEventListener("pointerleave", scheduleToastDismissal);
toast.addEventListener("focusout", () => requestAnimationFrame(scheduleToastDismissal));
toast.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); dismissToast(); }
});
function notify(msg, kind = "info", forgeItem = false, title = "") {
  if (HuntWatch.active && current() === 'forest' && !modal) return;
  if (!msg) return;
  if ((modal.startsWith("blade") || modal.startsWith("soul:")) && !el("shade").hidden) {
    let status=el("bladeActionStatus");
    if (!status) {
      status=document.createElement("p");
      status.id="bladeActionStatus"; status.setAttribute("role","status");
      el("modalBody").prepend(status);
    }
    dismissToast();
    status.textContent=msg;
    return;
  }
  clearTimeout(toastTimer);
  toastRevision++;
  toastRemaining = 4500;
  toastDeadline = performance.now() + toastRemaining;
  toastPaused = false;
  const titles = { "forge-success": "강화 성공", "forge-hold": "강화 유지",
    "forge-drop": "강화 하락", "forge-destroy": "장비 파괴", "forge-promotion": "검 승급", loss: "주의", win: "획득 · 완료" };
  el("noticeTitle").textContent = title || titles[kind] || "";
  el("noticeMessage").textContent = msg;
  toast.className = "on " + kind + (forgeItem ? " forge-item-notice" : "");
  el("noticeText").scrollTop = 0;
  placeToast();
  syncLesson();
}
// `layered`: the sound joins the ones still playing instead of ending them (two strikes of one instant).
function sound(kind, delay = 0, layered = false) {
  if (prefs.sound && !document.hidden) GameSound.play(kind, delay, layered);
}
function syncMusic() {
  if (!state) return;
  const options = { enabled: prefs.music, volume: prefs.musicVolume, hidden: document.hidden };
  const forest = state.firstForest;
  if (forest) {
    const cue = forest.screen === "forest" ? (forest.boss ? "battle" : "forest") :
      GameMusic.resolve({ route: forest.screen === "gear" ? "bag" : "forge" });
    GameMusic.update(cue, options);
    return;
  }
  const route = current();
  if (route === "forest" && state.mapHunt?.run?.firstJourney === "boss") {
    GameMusic.update("battle", options);
    return;
  }
  GameMusic.update(GameMusic.resolve({ route, modal, story: storyScene, state, page: phonePage(route), towerMode }),
    options);
}
function soulQuote(s, arg) {
  const b = Game.blades.state(s), g = Game.endgame.info(s);
  return JSON.stringify([(arg.id?.startsWith("a") ? Game.blades.armors(s) : b.items).find(item => item.id === arg.id), b.equipped, b.armorEquipped, s.hunt?.bladeId, s.hunt?.armorId,
    b.ore, b.cleared, g.deployed, g.souls, g.gift, g.unlocked, g.tokens, g.bossSeals,
    arg.id && arg.key ? Game.endgame.transferTargets(s,arg).map(item=>item.id) : null]);
}
function outfitQuote(s, action, arg) {
  const [first, second] = arg.split(":");
  const data = Game.outfit.state(s), id = second || first;
  const item = data.items.find(it => it.id === id);
  const wearing = Object.entries(data.equipped).find(([, value]) => value === id);
  return JSON.stringify([action, item, wearing?.[0], second && data.equipped[first]]);
}
function bindForgeRequests(container) {
  for (const button of container.querySelectorAll("[data-forge-action]"))
    button.forgeRequest = ForgeItemView.request(button.dataset.forgeAction,button.dataset.equipSlot,container === el("screen"),button.hasAttribute('data-forge-permit'));
}
function bindOutfitQuotes(container) {
  for (const button of container.querySelectorAll('[data-act^="outfit"]'))
    button.outfitQuote = outfitQuote(state, button.dataset.act, button.dataset.arg);
}
const emberTestMode = new URLSearchParams(location.search).get("test") === "embers";
function act(action, arg = "", pressedAt, automaticGuard, repeatGuard, expectedSoul, expectedOutfit) {
  if (action === "testGrantEmbers" && !emberTestMode) return;
  const emberLegacyId=EmberScene.visible && (["craftStart","craftMove","craftFinish","craftInherit"].includes(action) || action?.startsWith("final")) ? EmberScene.selectedId : "";
  const forgeItemAction = action?.startsWith("forgeItem");
  const forgeVersion = forgeItemAction && ForgeItemView.version;
  const forgeWornItem = action === "outfitForge" && current() === "forge" && !modal;
  const sourceInventoryMenu = modal.startsWith("inventory-") && !automaticGuard && !repeatGuard ? modal : "";
  const bulkQuote = action === "journeyBulk" && typeof arg === "object" ? arg : null;
  if (bulkQuote) arg = bulkQuote.type;
  const armorAction = !!action?.startsWith("bladeArmor");
  const equivalent = armorAction ? action.replace("bladeArmor","blade") : action;
  const bladeTargeted = ["bladeForge","bladeEtch","bladePolish","bladeWorkStart","bladeWorkMove","bladeWorkFinish","bladeFinalStart","bladeFinalMove","blade"].includes(equivalent);
  const bladeQuote = () => JSON.stringify(armorAction ? Game.blades.currentArmor(state) : Game.blades.current(state));
  const expectedBlade = bladeTargeted && bladeQuote();
  if (!repeatGuard && action === "openChest" && repeatHunting.active) {
    repeatHunting.stop("수동 전환"); autoCombat.stop();
  }
  const manualBattle = !automaticGuard && ["strike", "heavyStrike", "block", "flee"].includes(action);
  const manualId = manualBattle ? state?.hunt?.id : null;
  if (manualBattle) {
    repeatHunting.stop(action === "flee" ? "퇴각" : "수동 전환");
    autoCombat.stop(); // Invalidate even callbacks already waiting for the save lock.
    renderHuntMode();
  }
  if (action === "huntStart" && !repeatGuard && repeatHunting.active) {
    notify("자동 사냥을 먼저 중단해 주세요."); return;
  }
  // Capture the request before queueing: rapid clicks share one start sequence.
  if (action === "huntStart" && typeof arg !== "object" && state)
    arg = { rank: arg, request: state.hunting.serial + 1 };
  const heldEnhance = action === "enhance" && !!automaticGuard;
  let settled = false;
  return locked(() => {
    actInFlight++;
    try { return perform(); }
    finally {
      actInFlight--;
      // One automatic-story check per successful action, after Feedback has started.
      // If an animation is still on screen, Feedback.onIdle re-checks when it ends.
      if (settled) {
        syncLesson();
        autoStory(true);
      }
    }
  });
  function perform() {
    if (action === "firstJourneyNotice" && (Game.firstJourney.notice(state) !== arg || !FirstForestView.noticeReady(arg))) return;
    if ((action === "firstJourneyTrain" || action === "firstJourneyClaim") && !FirstForestView.drillReady()) return;
    if (action === "bagGearSalvage") {
      if (!InventoryView.ownsCleanupRequest(arg) || current() !== "bag") return;
      sync();
      const result = Game.perform(state,action,arg);
      if (result.ok) {
        // On a write fault, only the already-staged candidate can be retried.
        bagGearPendingResult = result;
        try { save(); }
        catch (error) {
          if (!store.pending) bagGearPendingResult = null;
          throw error;
        }
      } else InventoryView.finishCleanup(state,result);
      render();
      return;
    }
    if (forgeItemAction && !ForgeItemView.guard(action,arg.id,forgeVersion,arg.permitId)) return;
    if (action === "huntStart" && !repeatGuard && repeatHunting.active) return;
    if (!repeatGuard && action === "openChest" && repeatHunting.active) {
      repeatHunting.stop("수동 전환"); autoCombat.stop();
    }
    if (automaticGuard) {
      action = automaticGuard();
      if (!action) return;
    } else if (manualBattle) {
      if (!manualId || state.hunt?.id !== manualId) return;
      // A manual move may itself wait for the lock while another mode is selected.
      // Its eventual execution still owns exactly one manual turn.
      repeatHunting.stop(action === "flee" ? "퇴각" : "수동 전환");
      autoCombat.stop();
    }
    sync();
    if(emberLegacyId && ("j:"+state.weapon.recordId!==emberLegacyId || !EmberScene.visible || EmberScene.selectedId!==emberLegacyId)){
      render();if(modal)displayModal();
      notify("착용한 검이 바뀌었습니다. 공정을 진행할 검을 다시 선택하세요.","loss");
      return;
    }
    if (expectedOutfit && expectedOutfit !== outfitQuote(state, action, arg)) {
      render(); if (modal) displayModal();
      notify("착용 장비가 바뀌었습니다. 현재 장비와 비용을 다시 확인하세요.");
      return;
    }
    if (expectedSoul && expectedSoul !== soulQuote(state, arg)) {
      render(); if (modal) displayModal();
      notify("무기나 재료가 바뀌었습니다. 새 조건을 확인하세요.");
      return;
    }
    if (bladeTargeted && expectedBlade !== bladeQuote()) {
      render(); if (modal) displayModal();
      notify("장비가 바뀌었습니다. 비용과 제작할 장비를 다시 확인하세요.");
      return;
    }
    if (bulkQuote) {
      const currentQuote = Game.journeyForge(state, arg);
      if (!currentQuote || ["level", "bulk", "bulkCost", "bulkSuccess"].some(key => currentQuote[key] !== bulkQuote[key])) {
        render();
        if (modal) displayModal();
        notify("재련 조건이 달라졌습니다. 새 비용과 성공률을 확인하세요.");
        return;
      }
    }
    if (repeatGuard) {
      const next = repeatGuard();
      if (!next) { render(); return; }
      action = next.action; arg = next.arg;
    }
    // A strike of the forest scene is one event among others still playing: its command ends no sound or motion (M1-d).
    if (!(automaticGuard && (HuntWatch.active || HuntingMapView.active))) {
      Feedback.clear(true); // the forge hammer may stay raised and strike again (FP1 §9.3)
      // The third timing input is already sounding; committing its result must not cut it off.
      if (!(action === "affixUse" && EmberScene.host?.dataset.timing === "sending")) GameSound.stop();
    }
    const heldGuards = heldEnhance ? Game.blades.economy.activeGuards(state) : null;
    const goldBefore = state.gold;
    const breaksBefore = state.breaks;
    const actionLevel = () => {
      if (forgeItemAction) return Game.forgeItems.quote(state,arg.id)?.item.level;
      if (forgeWornItem) return Game.outfit.state(state).items.find(item => item.id === arg)?.level;
      if (armorAction) return Game.blades.currentArmor(state).level;
      if (["bladeForge","bladeWorkFinish","bladeFinalMove"].includes(action)) return Game.blades.current(state).level;
      return state[arg === "armor" ? "armor" : "weapon"].level;
    };
    const gearBefore = actionLevel();
    const workWeapon = armorAction ? Game.blades.currentArmor(state) : action.startsWith("blade") ? Game.blades.current(state) : state.weapon;
    const sparring = ["craftMove","bladeWorkMove"].includes(equivalent) && workWeapon.work?.index === 1;
    const finalKey = ["finalMove","bladeFinalMove"].includes(equivalent) && workWeapon.finalTrial?.key;
    const strong = sparring && Swordcraft.heavy(workWeapon.work);
    const beforeHunt = state.hunt;
    const beforeMap = action === "mapStep" ? state.mapHunt?.run : null;
    const beforeHuntHealth = state.hunt && {...state.hunt};
    if (action === "huntStart" && arg && typeof arg === "object") arg = { ...arg, combat:arg.combat || Game.exploration.combat, affixRules:1 };
    const destroyBefore = action === "forgeItemEnhance" ? Game.forgeItems.quote(state,arg.id)?.destroy : 0;
    // If this hit destroys the item, its own picture is where the destroy is shown (FD2 §9.3).
    const goneSlide = action === "forgeItemEnhance" ? ForgeItemView.slide() : null;
    const priorOffer = state.affixWallet?.pending;
    const affixDisplayLabel=action==="affixUse" ? Game.affixList(state).find(x=>x.id===arg.id)?.label : "";
    const beforeWorkshop = ["forgeItemEquip", "bladeEquip", "bladeArmorEquip", "affixUse", "affixChoose", "forgeItemEnhance"]
      .includes(action) && !Apprentice.progress(state).finished ? [...state.apprentice.c1Done || []] : null;
    const result = Game.perform(state, action, arg, undefined, undefined, pressedAt);
    if (result.ok && beforeWorkshop) recordQuestReaction(beforeWorkshop);
    if(action==="affixUse" && result.ok){result.displayLabel=affixDisplayLabel;dismissToast();}
    if(action === "openTowerBatch") {
      towerSceneError=result.ok ? "" : result.message;
      dismissToast();
      if(!result.ok) { render(); return; }
    }
    EmberView.observe(state,result);
    if (result.ok && (action === "affixUse" || action === "affixChoose")) {
      if (result.pending) modal = "affix:cards";
      else {
        AffixView.result(result, action === "affixChoose" ? priorOffer : arg);
        modal = "affix:result";
      }
    }
    // The rules refuse an unannounced hit that could reset the item. Nothing changed, so show the notice.
    if (!result.ok && result.code === "riskNotice") {
      if (forgeItemAction) modal = "";
      render();
      if (modal) displayModal();
      else if (ForgeItemView.openRiskNotice()) return;
      notify(result.message, "loss");
      return;
    }
    if (!result.ok && (action === "openChest" || action === "craftHuntLining")) {
      if (repeatGuard && repeatHunting.active) repeatHunting.stop("보물 수령 실패");
      notify(result.message, "loss");
      render();
      return;
    }
    repeatHunting.stage(action, result, beforeHunt, arg);
    const confirmedJourneyNotice = result.ok && action === "firstJourneyNotice";
    if (confirmedJourneyNotice && arg === "trainingOpen") openTrainingAfterSave = true;
    save();
    if (confirmedJourneyNotice) closeModal(false);
    if(result.ok && result.mapHits?.length) HuntingMapView.receiveHits(result.mapId,result.mapHits,beforeMap);
    if(result.ok && result.mapHeals?.length) HuntingMapView.receiveHeals(result.mapId,result.mapHeals);
    // HL2: a kill that raised the level, with the rules' fill (mapLevelFill), opens the level-up fanfare once.
    if(result.ok && action === "mapStep") HuntingMapView.receiveLevel(result.mapId,beforeMap,result.mapLevelFill);
    if(result.ok && (result.mapPickups?.length || result.mapDrops?.length)) HuntingMapView.receiveLoot(result.mapPickups,result.mapDrops);
    HuntWatch.stageOutcome(beforeHuntHealth, action, result);
    if (repeatGuard) {
      if (!result.ok) repeatHunting.stop(action === "openChest" ? "보물 수령 실패" : "입장 불가");
      else if (action === "huntStart" && repeatHunting.active) autoCombat.select("auto");
    }
    // A completed/retreated battle must clear intent before rendering the result.
    autoCombat.refresh(false);
    if (result.ok && ["craftMove","bladeWorkMove"].includes(equivalent)) animationStart = performance.now();
    if (result.impact) huntStart = performance.now();
    // A destroy is named by the rules: the item is gone. `state.breaks` stays the older forge's own record.
    const destroyed = result.ok && result.outcome === "destroy";
    // The forge turns to what took the gone item's place before the redraw below.
    if (destroyed && forgeItemAction) ForgeItemView.afterDestroy(state, result);
    if (action !== "affixUse" && action !== "affixChoose" && result.ok && result.outcome) ForgeItemView.hold(result.outcome, destroyBefore,
      action === "forgeItemEnhance" ? Game.forgeItems.quote(state,arg.id)?.destroy : 0);
    const forgeAction = destroyed || action === "forgeItemEnhance" || forgeWornItem || [
      "enhance",
      "bladeForge",
      "bladeArmor",
      "bladeWorkFinish",
      "bladeArmorWorkFinish",
      "focusEnhance",
      "restorePeak",
      "recoverEdge",
      "reforge",
      "craftFinish",
      "craftInherit",
      "routeFinish",
      "routeSupply",
      "doubleStrike",
      "journeyForge",
      "journeyBulk",
      "breathForge",
      "temper",
    ].includes(action);
    const forgeOutcome = !(result.ok && forgeAction) ? null : destroyed ? "destroy" : Feedback.forgeOutcome(
      gearBefore, actionLevel(),
      state.breaks > breaksBefore, result.kind,
    );
    const retryOutcome = heldEnhance && (forgeOutcome === "hold" || forgeOutcome === "drop");
    const shortOfGold = retryOutcome && state.gold < Game.enhancementCost(state, state[arg]);
    const guardDepleted = retryOutcome && heldGuards.some((on, i) => on && state.charms[i] === 0);
    const repeatStrike = retryOutcome && !shortOfGold && !guardDepleted;
    if (result.ok && forgeAction) {
      animationStart = performance.now();
      navigator.vibrate?.(result.kind === "win" ? 18 : 36);
    }
    if (forgeItemAction) modal = "";
    const inventoryAction = result.ok && !!sourceInventoryMenu && modal === sourceInventoryMenu;
    if (inventoryAction) modal = "";
    if (result.ok && action === "bladeMaster") { HuntWatch.selectMaster(); modal = ""; }
    if (result.ok && action === "outfitSalvage") modal = "outfit:slots";
    if (result.ok && action === "outfitEquip" && modal === "outfit:forgeEquip:" + forgeOutfitSlot) modal = "";
    if (result.ok && equivalent === "bladeSalvage") modal = armorAction ? "bladeArmorCollection" : "bladeCollection";
    if (result.ok && action === "soulRebirth") {
      const targets = Game.endgame.transferTargets(state,arg);
      modal = targets.length === 1 ? "soul:transfer:"+targets[0].id : "soul:targets:transfer";
    }
    if (result.ok && ["soulLuck","soulPolish"].includes(action)) modal = "soul:craft:" + arg.id;
    if (result.ok && ["soulChoose","soulTransfer","soulAscend"].includes(action)) modal = (arg.id.startsWith("a") ? "bladeArmorItem-" : "bladeItem-") + arg.id;
    if (result.ok && action === "temperStart") modal = "temper";
    if (result.ok && equivalent === "bladeWorkStart") modal = armorAction ? "bladeArmorWork" : "bladeWork";
    if (result.ok && equivalent === "bladeFinalStart") modal = armorAction ? "bladeArmorFinal" : "bladeFinal";
    if (result.ok && equivalent === "bladeWorkFinish") modal = "";
    if (result.ok && action === "craftStart") modal = "craft";
    if (!repeatGuard && result.ok && ["openChest", "openTowerChests"].includes(action)) modal = "treasure";
    if (result.ok && action === "stopTower") modal = "";
    if (result.ok && action === "openTowerBatch") { modal = ""; towerScreen = "chests"; }
    if (result.ok && ["craftFinish", "autoMine", "promoteSword", "chooseSwordTrait", "journeyBulk"].includes(action)) modal = "";
    if (result.ok && action === "finalStart") modal = "final";
    if (result.ok && finalKey && !workWeapon.finalTrial) modal = "";
    if (
      action === "temper" ||
      (["sell", "rebirth", "restart", "guild", "fuse", "raid"].includes(action) && result.ok)
    )
      modal = "";
    if (result.battle && !["manualTowerStep","fastTowerStep","startTower","towerMode","resumeTower"].includes(action)) {
      battle = { ...result.battle, start: performance.now(), message: result.message };
      modal = "battle";
    }
    // The forest scene shows its own strikes event by event and is not redrawn for them (hand-over §7.2 M1-a).
    const stagedHit = HuntWatch.present(beforeHuntHealth, action, result);
    if(stagedHit && result.ok && (result.mapPickups?.length || !state.hunt))HuntingMapView.refreshFieldBag();
    if (!stagedHit) {
      render();
      if (modal) {
        // Keep the receipt, keyboard focus and expanded comparisons stable between automatic turns.
        // RL2 §R2-5: the map keeps running behind a rail detail; its steps do not redraw the detail.
        const mapBehindDetail = action.startsWith("map") && HuntingMapView.railDetail(modal);
        if (modal !== "firstJourneyNotice" &&
            (!(automaticGuard || repeatGuard) || !HuntLootView.isReader(modal)) && !mapBehindDetail) displayModal();
        if (result.ok && ["affixUse","affixReroll","affixChoose"].includes(action)) EmberScene.focus();
        if (action === "guard" && (modal === "forgeGuards" || modal === "guards")) {
          el("modalBody").querySelector('[data-act="guard"][data-arg="' + arg + '"]')?.focus({preventScroll:true});
        }
      } else closeModal(inventoryAction);
    }
    if (confirmedJourneyNotice && !modal) requestAnimationFrame(() => {
      if (!modal && !storageError) document.querySelector(".journey-guide-target")?.focus({preventScroll:true});
    });
    if (result.impact && !stagedHit) showHuntDamage(document.querySelector("#screen .combat-hud"), result.impact, motionEnabled());
    if (result.ok && motionEnabled()) {
      const stage = document.querySelector("#screen .scene");
      if (result.impact && !stagedHit) {
        const hit = result.impact;
        const label = hit.damage
          ? (hit.kind === "counter" ? "반격 " : "") + "−" + fmt(hit.damage)
          : (hit.kind === "parry" ? "돌진 방어" : "방어") + " · 받은 피해 " + fmt(hit.taken);
        Impacts.play(stage, hit.kind, label, !state.hunt);
      } else if (finalKey && (finalKey !== "yield" || result.kind === "win")) {
        Impacts.play(
          ["final","bladeFinal","bladeArmorFinal"].includes(modal) ? document.querySelector("#modalBody .final-scene") : stage,
          result.kind === "loss"
            ? "fracture"
            : finalKey === "edge"
              ? "slash"
              : finalKey === "ward"
                ? "parry"
                : "forge",
        );
      } else if (sparring) {
        const kind = arg === "parry" ? (strong ? "parry" : "block") : "slash";
        Impacts.play(document.querySelector("#modalBody .modal-scene"), kind);
      } else if (action === "huntStart" || action === "flee") Impacts.clear();
    }
    // A settled cart choice is shown as the receipt in the forest itself, not as a second toast.
    const sceneReceipt = result.ok && (action.startsWith("map") || (["huntChoose","artisanChoose"].includes(action) && current() === "forest" && phonePage("forest") === "hunt") || (["startTower","towerMode","pauseTower","resumeTower","stopTower","openTowerBatch"].includes(action) && current() === "tower"));
    // The drill scene is its own receipt: a notice above it would move the button the next tap is aimed at.
    const journeyReceipt = result.ok && (action === "firstJourneyTrain" || action === "firstJourneyClaim" ||
      (["firstJourneyGuide","firstJourneyOpen"].includes(action) && !!Game.firstJourney.notice(state)));
    if (!repeatGuard && (!["affixUse","affixChoose","affixReroll"].includes(action) || !result.ok) && action !== "temperStart" && !sceneReceipt && !journeyReceipt && !(result.ok && ["openChest", "openTowerChests"].includes(action)) && !result.battle && !result.impact && result.message)
    {
      // The rule's log line ends with the result's name; the notice titles it and says what is gone and what is worn now.
      const text = !destroyed ? result.message : result.message.replace(/ · 강화 파괴$/, "") +
        (result.fate === "emptied" ? " · " + ForgeItemView.slotName(result.slot) + " 칸 비움" : "");
      notify(text + (guardDepleted ? " · 장착 가호 소진으로 연속 강화 종료" : shortOfGold ? " · 골드 부족으로 연속 강화 종료" : ""), result.promotion ? "forge-promotion" : forgeOutcome ? "forge-" + forgeOutcome : result.ok ? result.kind : "loss", forgeItemAction, destroyed ? "강화 파괴" : "");
      // The notice holds two lines. If naming the spare needs a third, the scene's name tag names it instead.
      const shortTail = destroyed && {equipped:"여벌 착용", granted:"순철 지급", emptied:"칸 비움"}[result.fate];
      if (shortTail && el("noticeText").scrollHeight > el("noticeText").clientHeight + 1)
        el("noticeMessage").textContent = text.split(/ → | · /)[0] + " · " + shortTail;
      // A guard's last charge must not be cut off: the next hit is unprotected.
      else if (/\(잔여 0개\)/.test(text) && el("noticeText").scrollHeight > el("noticeText").clientHeight + 1)
        el("noticeMessage").textContent = "가호 소진 · " + text.split(" · ")[0];
    }
    if (result.ok && action !== "temperStart") {
      const stage = document.querySelector("#screen .scene");
      const chest = ["openChest", "openTowerChests"].includes(action);
      const reward = ["collect", "daily", "order", "sell", "market", "reward"].includes(action);
      const ascension = (["rebirth", "imprint", "fuse", "polish"].includes(action) || (action === "shop" && Number(arg) === 3) || (action === "finalMove" && state.weapon.level === 20)) && result.kind === "win";
      const animate = motionEnabled();
      if (forgeAction || result.promotion) {
        const level = actionLevel();
        const promotedTo = result.promotion?.to;
        const label = promotedTo ? ItemDisplay.baseGrade({grade:promotedTo}) + " 승급" : action === "temper" ? (state.heat === 5 ? "정밀 타격" : "담금질 완료") :
          destroyed ? "파괴 · 소실" : state.breaks > breaksBefore ? "장비 파괴" : level > gearBefore ? "+" + fmt(level) + (action === "journeyForge" || action === "journeyBulk" ? " 재련 완료" : " 강화 성공") : level < gearBefore ? "+" + level + " · 하락" :
          result.kind === "win" ? "단조 완료" : "+" + level + " · 유지";
        const outcome = promotedTo ? "success" : forgeOutcome;
        // A finished process (+7·+9·+11) or a promotion winds the hammer up further (FP1 §9.3).
        const finale = !!promotedTo || ["craftFinish","craftInherit","bladeWorkFinish","bladeArmorWorkFinish"].includes(action);
        // A destroy plays on the gone item's own picture and ends before the next item slides in. Where that
        // picture is not on screen, the picture that is must not look struck: only the sound and the notice tell it.
        const goneScene = destroyed && animate && forgeItemAction ? ForgeItemView.stageVanish(goneSlide) : null;
        if (animate && (!destroyed || goneScene)) Feedback.play("forge", goneScene || stage, label, outcome, repeatStrike, promotedTo, finale, goneScene ? ForgeItemView.vanishMs - 30 : 0); // gone a moment before the next item comes in
        sound(repeatStrike && outcome === "hold" ? "forge-repeat-hold" : "forge-" + outcome, animate ? Feedback.strikeMs / 1000 : 0);
      } else if (chest) {
        if (animate && !(current() === "forest" && state.lastChest?.huntLoot?.emberDrops?.length)) {
          const report = repeatGuard && document.querySelector(".watch-report");
          Feedback.play("chest", report || document.querySelector(".chest-reveal .chest-art"), report ? "" : "+" + fmt(state.lastChest.gold) + " G");
        }
        sound("chest", animate ? Feedback.chestMs / 1000 : 0);
      } else if (reward) {
        if (animate) Feedback.play("coins", modal ? el("modalBody") : stage, state.gold > goldBefore ? "+" + fmt(state.gold - goldBefore) + " G" : "보상 획득");
        sound("coins");
      } else if (ascension) {
        if (animate) Feedback.play("ascend", modal ? el("modalBody") : stage, action === "rebirth" ? "환생 완료" : "성장 완료");
        sound("ascend");
      } else if (action !== "mapStep" && action !== "affixUse" && !stagedHit) sound(result.impact?.kind || (sparring ? (arg === "parry" ? "parry" : "slash") : action === "mine" ? "mine" : result.kind));
    }
    settled = result.ok;
    autoCombat.refresh();
    repeatHunting.refresh();
    return repeatStrike;
  }
}
function renderHuntMode() {
  const repeatHost = document.querySelector("[data-repeat-panel]");
  if (repeatHost) repeatHost.outerHTML = repeatPanel(state);
  const host = document.querySelector("[data-hunt-mode-controls]");
  const focusedMode = document.activeElement?.dataset.huntMode;
  if (host) {
    host.outerHTML = huntModeControls(state);
    if (focusedMode) document.querySelector('[data-hunt-mode="' + focusedMode + '"]')?.focus({ preventScroll: true });
  }
}
function nav(id) {
  if (state?.affixWallet?.pending || modal === "firstJourneyNotice") return;
  InventoryView.closeCleanup();
  cancelForgePress();
  Impacts.clear();
  Feedback.clear();
  GameSound.stop();
  closeModal(false);
  if (location.hash.slice(1) === id) {
    if (id === "world" && HuntWatch.active) HuntWatch.stop("", false);
    releaseStoryHold(); // a page transition is a safe point for the next automatic story
    render();
    document.querySelector("main").scrollTop = 0;
    scrollTo(0, 0);
  } else {
    const fromMap = location.hash === "#world/map" && Object.hasOwn(zones, id);
    location.hash = id;
    if (fromMap) history.replaceState({ ...history.state, fromAdventureMap: true }, "");
  }
}
// ST1: the forge's guard window also equips the 10% scroll, with what one scroll saves on the item now on the bench (plan §4.1).
function forgeScrollRow(s) {
  const id = ForgeItemView.shown?.id;
  const q = id ? Game.forgeItems.quote(s, id) : null;
  const advice = ShopView.scrollAdvice(s, q, {label:"이 장비"});
  return row("10% 주문서 ×" + fmt(s.scrolls), "성공률 ×1.1 · 시도마다 1장 · " + advice.text,
    '<button type="button" class="mini guard-toggle' + (s.scrollOn ? ' active' : '') + '" data-act="scroll" aria-label="10% 주문서 ' +
      (s.scrollOn ? '장착 해제' : '장착') + '" aria-pressed="' + !!s.scrollOn + '"' + (s.scrolls ? '' : ' disabled') + '>' +
      (s.scrollOn ? '장착 해제' : '장착') + '</button>', "shop/scroll-forge-10");
}
function renderMobileNav(parent) {
  const menu = el("mobileNav");
  if (!menu.firstElementChild) {
    menu.innerHTML = navItems.map(([, label, art]) =>
      '<button type="button" class="navitem">' + controlArt(art) + label + '</button>').join("");
  }
  const daily = dailyAvailable(state);
  const points = heroPointsLeft(state);
  // Keep the buttons connected while combat redraws, including during a native press.
  navItems.forEach(([key], index) => {
    const button = menu.children[index];
    const active = parent === key;
    const route = key === "shop" ? ShopView.tabTarget() : key;
    const alert = key === "shop" && daily ? "상점 · 오늘의 보급품 받을 수 있음" :
      key === "growth" && points ? "성장 · 능력 포인트 " + points : null;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    if (button.dataset.go !== route) button.dataset.go = route;
    button.toggleAttribute("data-alert", !!alert);
    if (alert) button.setAttribute("aria-label", alert);
    else button.removeAttribute("aria-label");
  });
}

function renderScreen(screen, view) {
  const map = screen.firstElementChild;
  const card = !modal && map?.matches(".hunt-map[data-journey-map]") &&
    map.querySelector(":scope > .journey-guide");
  const reward = card && card.querySelector("button[data-act=firstJourneyGuide],button[data-act=firstJourneyOpen]");
  const nextReward = reward && Game.firstJourney.guide(state);
  if ((nextReward?.claimable || nextReward?.kind === "open") && reward.dataset.arg === String(nextReward.step)) {
    const template = document.createElement("template");
    template.innerHTML = view;
    const next = template.content.firstChild;
    if (next?.matches?.(".hunt-map[data-journey-map]:not([data-sheet-mode],[data-level-mode],[data-discovery-mode])") &&
        !next.nextSibling && !map.nextSibling && !next.querySelector(".hm-details") &&
        map.dataset.pathRun === next.dataset.pathRun && map.dataset.stageTier === next.dataset.stageTier) {
      // Detaching the card between pointerdown and pointerup can cancel the browser's click.
      for (const name of map.getAttributeNames()) {
        if (!next.hasAttribute(name)) map.removeAttribute(name);
      }
      for (const { name, value } of next.attributes) {
        if (map.getAttribute(name) !== value) map.setAttribute(name, value);
      }
      for (const child of Array.from(map.childNodes)) {
        if (child !== card) child.remove();
      }
      map.prepend(...next.childNodes);
      return;
    }
  }
  screen.innerHTML = view;
}

function render() {
  if (!state || state.firstForest) return;
  const towerTrayScroll=document.querySelector(".tower-chest-tray")?.scrollLeft || 0;
  const towerActive=document.activeElement?.closest(".tower-play-scene button");
  const towerFocusKey=towerActive && ["act","towerModeChoice","towerTier","towerBatch","towerScreen","tower"].find(key=>towerActive.dataset[key]!==undefined);
  const towerFocusValue=towerFocusKey && towerActive.dataset[towerFocusKey];
  const towerRulesOpen=!!document.querySelector(".tower-rules[open]");
  // ST1: the board page left the adventure tab; its old address opens the shop (plan §8).
  if (location.hash === "#world/board") history.replaceState(history.state, "", "#shop");
  InventoryView.beforeRender();
  ForgeItemView.cancelSwipe();
  HuntEffects.cancel();
  HuntingMapView.beforeRender();
  HuntWatch.beforeRender();
  const id = current(),
    parent = zones[id] ? "world" : id;
  syncMotion();
  document.body.dataset.place = id;
  document.body.dataset.page = phonePage(id);
  phonePageNav(id);
  if (InventoryView.cleanupActive) el("pageNav").hidden = true;
  renderMobileNav(parent);
  el("gold").textContent = brief(state.gold);
  const wallet = Game.huntingStatus(state);
  el("huntTickets").textContent = brief(wallet.free + wallet.purchased);
  const titles = {
    forge: ["대장간", "BLACKSMITH"],
    world: ["모험 지도", "WORLD MAP"],
    bag: [InventoryView.cleanupReviewing ? "분해 확인" : InventoryView.cleanupActive ? "장비 정리" : "보관함", "INVENTORY"],
    shop: ["상점", "SHOP"],
    growth: ["성장 기록", "PROGRESSION"],
  };
  const [title, en] = titles[id] || zones[id];
  el("title").innerHTML =
    '<div class="titlebar"><div><div class="eyebrow">' +
    en +
    "</div><h1>" +
    title +
    '</h1></div><div class="title-actions">' +
    openBtn("storyBook", icon("book-open") + "이야기", "ghost") +
    openBtn("lessons", icon("circle-help") + "튜토리얼", "ghost") +
    (id === "forge"
      ? openBtn("journal", icon("scroll-text") + "강화 기록", "ghost")
      : id === "forest" && phonePage(id) === "hunt"
        ? (!HuntWatch.active && Game.blades.state(state).cleared ? openBtn("huntPlan", icon("compass") + "사냥 구역", "ghost") : !HuntWatch.active ? openBtn("bladeLoot-1","획득 확률","ghost") : "") +
          openBtn("huntRules", icon("swords") + "사냥 규칙", "ghost") + HuntingMapView.menuLink(state)
      : zones[id]
        ? go("world/map", icon("compass") + "모험 지도", "ghost")
        : openBtn("daily", icon("gift") + "출석 보상", "ghost")) +
    "</div></div>";
  let view;
  if (id === "forge") view = GameUI.forge(state, forgeView(state));
  else if (id === "bag") view = InventoryView.view(state);
  // LP1 §6.2: the character sheet opened from the hero line stands in the growth page's place.
  else if (id === "growth") view = HuntingMapView.sheetOpen === "growth" ? HuntingMapView.sheetView(state) : growthView(state);
  else if (id === "shop") view = ShopView.view(state);
  else if (id === "forest" && phonePage(id) === "hunt") {
    view = HuntingMapView.usesLegacy(state)
      ? HuntWatch.view(state) + HuntingMapView.legacyLink(state)
      : HuntingMapView.view(state);
  }
  else if (zones[id]) view = zoneView(state, id);
  else
    view =
      adventureMap(state) +
      metrics(
        metric("최고 진행", state.huntBest ? state.huntBest + "단계" : "첫 도전"),
        metric("탑 입장권", fmt(state.tickets) + "장"),
        metric("배치한 검", state.field.length + "자루"),
      );
  const screen = el("screen");
  const huntButtonFocused = document.activeElement?.matches(".watch-start");
  const mapActionFocus = document.activeElement?.dataset.mapAction;
  const mapDiscoverySlot = document.activeElement?.dataset.discoverySlot;
  document.body.append(el("noticeSlot"));
  renderScreen(screen, view);
  InventoryView.afterRender(state);
  const towerTray=screen.querySelector(".tower-chest-tray"); if(towerTray) towerTray.scrollLeft=towerTrayScroll;
  if(towerRulesOpen && screen.querySelector(".tower-rules")) screen.querySelector(".tower-rules").open=true;
  if(towerFocusKey) {
    const attr=towerFocusKey.replace(/[A-Z]/g,c=>"-"+c.toLowerCase());
    screen.querySelector('[data-'+attr+'="'+CSS.escape(towerFocusValue)+'"]:not(:disabled)')?.focus({preventScroll:true});
  }
  if (huntButtonFocused) screen.querySelector(".watch-start")?.focus({ preventScroll: true });
  if (mapActionFocus) {
    const slot = mapDiscoverySlot === undefined ? "" : '[data-discovery-slot="'+CSS.escape(mapDiscoverySlot)+'"]';
    screen.querySelector('[data-map-action="'+CSS.escape(mapActionFocus)+'"]'+slot)?.focus({preventScroll:true});
  }
  HuntWatch.afterRender();
  HuntingMapView.afterRender();
  if (id !== "forest") FirstForestView.mountGuide(state,id);
  EmberView.afterRender();
  bindOutfitQuotes(screen);
  // OB1 §5.3: fill apprentice.seen once and record the chapter-1 stage-2 entry; persist only when it changed.
  if (ready && !storageError && Apprentice.ensureSeen(state)) save();
  GameUI.shell();
  observeNoticeRails();
  placeToast();
  syncLesson();
  showLessonAlert();
  autoStory();
  bindForgeRequests(screen);
  syncJourneyNotice();
  syncMusic();
}
function lessonBusy() {
  return HuntingMapView.active || HuntWatch.active || repeatHunting.active || autoCombat.active || !!repeatHunting.summary?.unconfirmed;
}

function clearLessonTarget() {
  const target = document.querySelector(".lesson-target");
  if (!target) return;
  target.classList.remove("lesson-target", "lesson-target-anchor");
  const description = (target.getAttribute("aria-describedby") || "").split(/\s+/)
    .filter(id => id && id !== "quest-dialogue-line");
  if (description.length) target.setAttribute("aria-describedby", description.join(" "));
  else target.removeAttribute("aria-describedby");
}

function frameLessonTarget(target, describe) {
  target.classList.add("lesson-target");
  if (getComputedStyle(target).position === "static") target.classList.add("lesson-target-anchor");
  if (describe) {
    const previous = target.getAttribute("aria-describedby");
    target.setAttribute("aria-describedby", [previous, "quest-dialogue-line"].filter(Boolean).join(" "));
  }
}

const preparedAfterFall = new Set();

function lessonMenuTarget() {
  const forestResult = current() === "forest" && phonePage("forest") === "hunt" && !state.mapHunt?.run;
  const firstFall = state.mapHunt?.firstFall?.run;
  const afterRescue = forestResult && firstFall && state.mapHunt?.last?.id === firstFall && !preparedAfterFall.has(firstFall);
  const bypass = state.story.quiet ? ["c1.story"] : [];
  if (afterRescue) bypass.push("c1.pick");
  const tip = Apprentice.target(state, Date.now(), bypass);
  if (Apprentice.progress(state).finished || current() !== "forest" || phonePage("forest") !== "hunt" ||
      !state.mapHunt?.last?.won || state.mapHunt.last.tier !== 1 || state.mapHunt.run) return tip;
  const wallet = Game.huntingStatus(state);
  if (wallet.free + wallet.purchased < 1) return Apprentice.supply(state, Date.now());
  return { id: "c1.next", verb: "숲 사냥", verbHunt: "2단계 입장", route: "forest",
    selector: '[data-map-action="start"]', who: "dani", whoHunt: "dani",
    say: "다리 너머로 가는 길을 찾았어요.", sayHunt: "이제 아버지와 수레가 다리를 건널 수 있어요.",
    text: "고목왕을 넘었습니다. 다리 너머 2단계 지도를 펼치세요." };
}

function availableQuestControl(selector, root = document) {
  if (!selector) return null;
  return [...root.querySelectorAll(selector)].find(node => {
    if (!node.matches("button,a[href],summary") ||
        node.closest('[hidden],[inert],[aria-disabled="true"],[aria-hidden="true"],button:disabled,[data-locked]')) return false;
    const { left, top, width, height } = node.getBoundingClientRect();
    if (!width || !height || getComputedStyle(node).visibility !== "visible") return false;
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    return hit && node.contains(hit);
  }) || null;
}

function questControl(tip) {
  if (!tip || tip.open) return null;
  const where = current();
  const screen = el("screen");
  const pick = selector => availableQuestControl(selector, screen);
  const onForge = where === "forge" && phonePage("forge") === "work";
  const forgeTab = '#mobileNav [data-go="forge"]';
  const bagTab = '#mobileNav [data-go="bag"]';
  const shown = ForgeItemView.shown;
  if (tip.route === "forge" && onForge) {
    if (tip.item && shown?.id !== tip.item) {
      return pick('[data-forge-step="' + ForgeItemView.directionTo(tip.item) + '"]') || availableQuestControl(bagTab);
    }
    if (tip.slot && !tip.item && shown?.wornSlot !== tip.slot)
      return pick('[data-gear="' + (tip.slot === "chest" ? "armor" : "weapon") + '"]') || availableQuestControl(bagTab);
    if (tip.id === "c1.craft") return pick('[data-goal-step="ember-start"]') || pick('[data-goal-step="ember-pick"].ember-usable');
    if (tip.id === "q.order") return pick('[data-go="forge/orders"]');
    return pick(tip.selector);
  }
  if (tip.route === where) {
    if (where === "forest") {
      const wanted = ["c1.enter", "c1.retry", "c1.rally"].includes(tip.id) ? 1 : tip.id === "c1.next" ? 2 : 0;
      const shownTier = Number(screen.querySelector(".hunt-map")?.dataset.stageTier) || 0;
      if (wanted && shownTier && wanted !== shownTier) return pick('[data-map-action="select"]');
    }
    const control = pick(tip.selector) || availableQuestControl(tip.selector);
    if (control) return control;
    if (tip.id === "c1.retry") return pick('[data-map-action="restart"]');
    if (tip.id === "c1.rally" && !state.mapHunt?.run) return pick('[data-map-action="restart"],[data-map-action="start"]');
    if (tip.id === "q.collect") return availableQuestControl('[data-go="forest/field"],[data-map-action="field"]');
    return null;
  }
  if (tip.route === "forge") {
    if (where === "bag" && tip.item) {
      const item = CSS.escape(tip.item);
      const target = pick('[data-open="inventory-blade-' + item + '"],[data-open="inventory-huntarmor-' + item + '"]');
      if (target) return target;
      // The item may be farther down the current list. Let the player scroll to it.
      if (el("screen").querySelector('[data-open="inventory-blade-' + item + '"],[data-open="inventory-huntarmor-' + item + '"]')) return null;
      return availableQuestControl('#pageNav [data-go="bag/gear"]:not([aria-current])');
    }
    return pick('[data-go="forge"]') || availableQuestControl(forgeTab);
  }
  if (tip.route === "forest") {
    if (tip.id === "c1.wait" || tip.id === "q.wait") return availableQuestControl('[data-open="huntWallet"]');
    return pick('[data-go="forest"]') || availableQuestControl('#mobileNav [data-go="world"]');
  }
  if (tip.route === "shop") return availableQuestControl('#mobileNav [data-go^="shop"]');
  return null;
}

function modalQuestControl(tip) {
  if (!modal || !tip || state.apprentice.auto === false) return null;
  if (EmberScene.visible && tip.id === "c1.craft" && state.affixWallet?.pending)
    return availableQuestControl('#emberStage[data-ember-cards] [data-affix-act="affixChoose"]');
  if (current() !== "bag" || !tip.item || !["c1.equip", "q.equip"].includes(tip.id)) return null;
  if (!["inventory-blade-", "inventory-huntarmor-"].some(prefix => modal === prefix + tip.item)) return null;
  const body = el("modalBody");
  return availableQuestControl('[data-act="bladeEquip"],[data-act="bladeArmorEquip"],[data-forge-item="' +
    CSS.escape(tip.item) + '"]', body);
}


let introReply = false;
let introReceiptQueued = false;

function canShowQuest() {
  if (!ready || storageError || !state || InventoryView.cleanupActive || lessonBusy() ||
      forgePress || heldForgePress || actInFlight || ForgeItemView.riskOpen || Feedback.busy?.() ||
      toast.matches(".on.forge-drop,.on.forge-destroy")) return false;
  return current() !== "forest" || !HuntingMapView.questBusy &&
    !document.querySelector(".hunt-map[data-level-mode],.hunt-map[data-discovery-mode]");
}

function canShowIntroReply() {
  return current() === "forge" && phonePage("forge") === "work" && !modal && !state.story.quiet &&
    !!state.story.answer && (introReply || state.story.intro === 1 && CharcoalStory.autoScene(state) === "intro");
}

function rememberIntroReply() {
  if (introReceiptQueued || state.story.intro !== 1) return;
  const hash = location.hash;
  const answer = state.story.answer;
  introReceiptQueued = true;
  requestAnimationFrame(() => locked(() => {
    introReceiptQueued = false;
    const host = el("quest-dialogue");
    if (location.hash !== hash || !canShowQuest() || !canShowIntroReply() ||
        host.hidden || host.dataset.occluded !== undefined || !host.getClientRects().length || host.dataset.beat !== "intro-reply" ||
        state.story.intro !== 1 || state.story.answer !== answer) return;
    introReply = true;
    state.story.intro = CharcoalStory.chapters.intro.pages;
    save();
    storyBadge();
  }));
}

const workshopReaction = {
  "c1.equip": "새 장비가 몸에 맞는구나.",
  "c1.craft": "불씨의 힘이 장비에 남았구나.",
  "c1.weapon": "칼날이 잘 섰구나.",
  "c1.chest": "흉갑이 한결 든든하구나."
};
let nextQuestReaction = "";

function recordQuestReaction(before) {
  Apprentice.ensureLatch(state);
  const done = state.apprentice.c1Done.findLast(id => !before.includes(id));
  if (done) nextQuestReaction = workshopReaction[done];
}

function questSpeech(tip, target) {
  if (!tip || tip.open) return null;
  const here = current();
  if (canShowIntroReply()) {
    const [, who, text] = CharcoalStory.introReply(state.story.answer);
    return { id: "intro-reply", who, text };
  }
  const finished = Apprentice.progress(state).finished;
  if (!state.story.quiet && !finished) {
    const who = here === "forest" ? tip.whoHunt : tip.who;

    let text = here === "forest" ? tip.sayHunt : tip.say;
    if (here === "forge") {
      const level = Apprentice.CHAPTER1_FORGE;
      if (tip.id === "c1.weapon") text = "고목왕을 넘게 검을 +" + level + "까지 벼리자.";
      if (tip.id === "c1.chest") text = "한 번 더 버티게 흉갑을 +" + level + "까지 손보자.";
    }
    if (text) {
      const response = here === "forge" && nextQuestReaction;
      return { id: tip.id, who, text: response ? response + " " + text : text };
    }
  }
  if (state.apprentice.auto !== false && (finished || !target || !tip.who && !tip.whoHunt))
    return { id: tip.id, text: tip.text };
  return null;
}

function syncLesson() {
  if (state?.firstForest) return;
  const host = el("quest-dialogue");
  const previous = document.querySelector(".lesson-target");
  if (ready && current() !== "forge") {
    introReply = false;
    nextQuestReaction = "";
  }
  const tip = !Game.firstJourney.worldClosed(state) && canShowQuest() ? lessonMenuTarget() : null;
  const target = modal ? modalQuestControl(tip) : tip && state.apprentice.auto !== false ? questControl(tip) : null;
  const speech = modal ? null : questSpeech(tip, target);
  host.hidden = !speech;
  if (speech) {
    const { id, who, text } = speech;
    if (host.dataset.beat !== id || host.dataset.speech !== text) {
      host.dataset.beat = id;
      host.dataset.speech = text;
      const portrait = who ? '<img src="' + storyPath(who) + '" alt="">' : "";
      const name = who ? '<b>' + escapeHtml(CharcoalStory.names[who]) + '</b>' : "";
      host.innerHTML = portrait + '<div>' + name + '<p id="quest-dialogue-line">' + escapeHtml(text) + '</p></div>';
    }
    placeLesson();
    const announcement = (who ? CharcoalStory.names[who] + " · " : "") + text;
    const status = el("quest-speech-status");
    if (host.dataset.occluded === undefined && status.textContent !== announcement) status.textContent = announcement;
    if (id === "intro-reply") rememberIntroReply();
  }
  const described = target?.getAttribute("aria-describedby")?.split(" ").includes("quest-dialogue-line") || false;
  const visible = !host.hidden && host.dataset.occluded === undefined;
  if (previous !== target || target && described !== visible) {
    clearLessonTarget();
    if (target) frameLessonTarget(target, visible);
  }
}

function placeLesson() {
  const host = el("quest-dialogue");
  if (host.hidden) return;
  const stage = el("screen");
  const place = current();
  const visibleBox = node => {
    const box = node?.getBoundingClientRect();
    return box?.width && box.height && getComputedStyle(node).visibility === "visible" ? box : null;
  };
  const header = document.querySelector("header").getBoundingClientRect().bottom;
  const nav = el("mobileNav").getBoundingClientRect().top;
  const boxes = selector => [...stage.querySelectorAll(selector)].map(visibleBox).filter(Boolean);
  const positions = [];
  let obstacles = boxes("button,a[href],summary,.scene .caption");
  if (place === "forge") {
    const actions = stage.querySelector(".forge-actions")?.getBoundingClientRect();
    if (actions) {
      const cells = [...stage.querySelectorAll(".forge-actions > [data-lesson-cell]")]
        .map(node => node.getBoundingClientRect()).filter(box => box.width > 0);
      if (cells.length > 1) positions.push({
        center: (cells[0].left + cells.at(-1).right) / 2,
        width: cells.at(-1).right - cells[0].left,
        top: actions.top, bottom: nav
      });
    }
    obstacles.push(...boxes(".forge-readout,.forge-guard-row,.ember-home,canvas[data-sprite]"));
  } else if (place === "forest") {
    obstacles.push(...boxes(".hm-player,.hm-status-line,.hm-footer > small,[data-field-bag-dock]," +
      ".hm-heading,.hm-target,.hm-stage > :not(.hm-floor),.watch-arena :is(.watch-readout,.watch-defeat,.watch-report,.watch-reward,.watch-loot)"));
  }
  const notice = visibleBox(toast);
  if (notice && toast.classList.contains("on")) obstacles.push(notice);
  positions.push({ center: innerWidth / 2, width: Math.min(330, innerWidth - 30), top: header, bottom: nav });
  for (const { center, width, top, bottom } of positions) {
    host.style.setProperty("--quest-left", center + "px");
    host.style.setProperty("--quest-width", width + "px");
    host.toggleAttribute("data-compact", width < 205);
    const { height, left, right } = host.getBoundingClientRect();
    const intersect = obstacles.filter(box => box.left < right && box.right > left).sort((a, b) => b.top - a.top);
    let floor = bottom - 8;
    for (const box of intersect) {
      if (box.top >= floor + 6 || box.bottom <= floor - height - 6) continue;
      floor = box.top - 6;
    }
    if (floor - height < top + 4) continue;
    host.style.setProperty("--quest-floor", floor + "px");
    delete host.dataset.occluded;
    host.removeAttribute("aria-hidden");
    return;
  }
  host.dataset.occluded = "";
  host.setAttribute("aria-hidden", "true");
}
new ResizeObserver(() => placeLesson()).observe(el("screen"));
addEventListener("resize", syncLesson);
document.addEventListener("scroll", () => requestAnimationFrame(placeLesson), { passive: true, capture: true });

function showLessonAlert() {
  if (!ready || storageError || modal || toast.classList.contains("on") || current() !== "forge" || phonePage("forge") !== "work") return;
  let alerts = [];
  try { alerts = Apprentice.alerts(state); } catch (error) { console.error(error); return; }
  const alert = alerts[0];
  if (!alert) return;
  if (Apprentice.markSeen(state, alert.id)) save();
  notify(alert.text, "info", false, alert.id === "reveal.guards" ? "가호" : "새 작업");
}
function lessonButton(action, label) {
  return '<button class="mini" data-lesson="' + action + '">' + label + "</button>";
}
function lessonMenu() {
  const tip = lessonMenuTarget();
  const progress = Apprentice.progress(state);
  const done = Apprentice.completed(state);
  const automatic = state.apprentice.auto !== false;
  const chapter = Apprentice.chapters[0];
  const verb = tip ? (current() === "forest" ? tip.verbHunt : tip.verb) : "";
  return [
    "튜토리얼",
    (tip ? row("지금 할 일 · " + verb, tip.text, "") : "") +
    desc(automatic ? "게임 화면에서 현재 목표의 조작을 표시합니다." : "자동 목표 표시를 껐습니다. 여기서 현재 목표를 읽을 수 있습니다.") +
    lessonButton("auto", automatic ? "자동 안내 끄기" : "자동 안내 켜기") +
    "<details" + (progress.finished ? "" : " open") + "><summary>" + chapter.no + "장 " + chapter.title + " · " +
      progress.done + "/" + progress.total + "</summary>" +
      Apprentice.lessons.map(([id, label], i) => row(label, "", done[i] ? icon("check") : "")).join("") +
      desc(chapter.story + (progress.finished ? " 1장을 마쳤습니다." : " 장 끝: 2단계 지도로")) +
    "</details>" +
    (!archiveBlade ? "<details><summary>제작 설명</summary>" + BladeView.modal(state, "bladeGuide")[1] + "</details>" : ""),
  ];
}
const guardLabels = [
  "하락을 막을 때만 1개 소모",
  "파괴를 막을 때만 1개 소모",
  "무료 강화 1회당 1개 소모 · 하락과 파괴 방지",
];
function preferenceSwitch(key, label) {
  const on = prefs[key];
  return '<button class="pref-switch" role="switch" aria-checked="' + on + '" aria-label="' + label +
    '" data-pref="' + key + '"><i aria-hidden="true"></i>' + (on ? "켜짐" : "꺼짐") + "</button>";
}
function swordJournal(s, record = s.swordRecord) {
  if (!record) return "";
  const title = record === s.previousSwordRecord ? "이전 검의 기록" : record.origin === "starter" ? "첫 검의 기록" : "검의 기록";
  const equipped = s.weapon.recordId === record.id;
  const entries = record.recent.map(entry => {
    const when = new Date(entry.at).toLocaleString("ko-KR", {
      year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    });
    return '<li><time>' + when + '</time><b>' + (entry.safe && entry.to - entry.from > 1 ? "연속 재련 " : "") +
      '+' + fmt(entry.from) + ' → +' + fmt(entry.to) + '</b></li>';
  }).join("");
  return '<details class="sword-history"><summary>' + icon("sword") + title + '</summary>' +
    line("장착 상태", equipped ? "장착 중" : "미장착") + line("기록 시작", "+" + fmt(record.startLevel)) +
    line("기록한 강화 성공", fmt(record.hits) + "회") +
    (entries ? '<h3>최근 강화 성공</h3><ol>' + entries + '</ol>' : desc("기록된 강화 성공이 없습니다.")) +
    '</details>';
}
function modalData() {
  return ForgeItemView.detail(state,modal,modalDataContent());
}
function modalDataContent() {
  const s = state;
  if (modal === "firstJourneyNotice")
    return ["첫 여정 안내",FirstForestView.journeyNotice(Game.firstJourney.notice(s))];
  if (modal.startsWith("forgeItem:")) return ForgeItemView.modalContent(modal);
  if (modal.startsWith("outfit:")) return OutfitView.modal(s, modal);
  if (modal.startsWith("soul:")) return SoulView.modal(s, modal);
  if (modal === "huntLoot") return HuntLootView.detailView(s);
  if (modal === "firstGearCompare") return HuntWatch.compareLoot(s);
  if (modal.startsWith("blade")) return BladeView.modal(s, modal);
  if (!archiveBlade && modal === "help") return BladeView.modal(s, "bladeGuide");
  if (modal.startsWith("inventory-")) return InventoryView.menu(s, modal.slice("inventory-".length));
  if (modal.startsWith("bagCompare:")) return InventoryView.cleanupDetail(s,modal.slice("bagCompare:".length));
  if (modal === "companion") return ["동료 대화", storyChat(s, current())];
  if (modal === "storyScene") return storyPage();
  if (modal === "storyBook") {
    const book = storyBook(s);
    if (CharcoalStory.dialogue(s, current(), s.hunt && Game.huntCharge(s.hunt)))
      book[1] += openBtn("companion", "동료와 대화", "action");
    return book;
  }
  if (modal === "final") return finalWorkshop(s);
  if (modal === "craft") return craftWorkshop(s);
  switch (modal) {
    case "towerRun":
      return ["고속 등반 결과", towerRunView(s)];
    case "towerRewards":
      return ["무한의 탑 보물상자",desc("우리 게임 적용: 승리 시 40%로 상자를 얻습니다. 1~10층 나무, 11~40층은 상자 획득 시 나무 90%·강철 10%, 41~80층 강철, 81~120층 황금, 121층부터 고대입니다. 나무·강철 상자 꽝 15%, 황금·고대 상자 꽝 30%입니다. 원본에서 확인하지 못한 확률은 로컬 설계입니다.")];
    case "treasure":
      return ["상자 개봉", chestReceipt(s.lastChest) +
        (s.chests.length ? chestButton(s.chests[0]) : "") + '<button class="primary" data-close>확인</button>'];
    case "journal":
      return [
        "강화 기록",
        metrics(
          metric("시도", fmt(s.attempts)),
          metric("성공", fmt(s.hits)),
          metric("파괴", fmt(s.breaks)),
        ) +
          swordJournal(s) + (s.previousSwordRecord ? swordJournal(s, s.previousSwordRecord) : "") +
          (Game.canAdoptSword(s) ? desc("이전 검이 사라졌습니다. 장착한 검으로 새 여정을 시작할 수 있습니다.") +
            btn("adoptSword", "현재 검의 기록 시작", "", "action") : "") + section("최근 활동") +
          (s.log
            .map(
              (l) =>
                '<div class="checkline"><time>' +
                new Date(l.time).toLocaleTimeString("ko-KR", {
                  hour: "2-digit",
                  minute: "2-digit",
                }) +
                "</time>" +
                escapeHtml(l.message)
                  .replaceAll("무료 사냥권 ", "비축 식량 ")
                  .replaceAll("사냥권 1개 사용", "식량 1개 사용")
                  .replaceAll("사용한 사냥권", "사용한 식량")
                  .replaceAll("사냥 시작 · 무료 재도전", "사냥 시작 · 지원 재도전 · 식량 소모 없음") +
                "</div>",
            )
            .join("") || desc("첫 강화부터 여기에 기록됩니다.")),
      ];
    case "swordPromotion":
      return swordPromotionView(s);
    case "swordTrait":
      return swordPromotionView(s, true);
    case "forgeGuards":
    case "guards": {
      const ordinary = modal === "forgeGuards";
      return [
        "강화 가호",
        desc(
          "정령과 대장장이는 함께 장착할 수 있습니다. 듀얼 보호에서는 해당 결과를 막은 가호만 소모합니다. 신의 가호는 단독으로 장착합니다." +
            (ordinary ? "" : " 장착한 주문서는 강화 시도마다 1개씩 씁니다."),
        ) +
          Game.blessings
            .map((n, i) =>
              row(
                n + " ×" + s.charms[i],
                guardLabels[i],
                '<button type="button" class="mini guard-toggle' + (s.enabled[i] ? ' active' : '') +
                  '" data-act="guard" data-arg="' + i + '" aria-label="' + n + ' ' + (s.enabled[i] ? '장착 해제' : '장착') +
                  '" aria-pressed="' + s.enabled[i] + '"' + (s.charms[i] ? '' : ' disabled') + '>' +
                  (s.enabled[i] ? '장착 해제' : '장착') + '</button>',
                ["leaf", "hammer", "star"][i],
              ),
            )
            .join("") +
          (ordinary ? forgeScrollRow(s) + '<button type="button" class="action guard-return" data-close>대장간으로</button>' : row(
            "10% 주문서 ×" + s.scrolls,
            "기본 성공률 ×1.1",
            btn(
              "scroll",
              s.scrollOn ? "장착됨" : "장착",
              "",
              "mini " + (s.scrollOn ? "active" : ""),
              !s.scrolls,
            ),
          )),
      ];
    }
    case "temperGuide":
      return [
        "담금질 준비",
        desc("골드 소모 없이 시작합니다. 시작한 뒤 흰 바늘이 초록 구간에 들어오면 모루를 두드리세요. 빗나가도 골드를 얻습니다.") +
          openBtn("temper", icon("hammer") + "담금질 시작", "primary"),
      ];
    case "temper":
      return [
        "담금질",
        desc(
          "흰 바늘이 초록 구간에 들어올 때 모루를 두드리세요. 정밀 타격은 450 G와 다음 강화 성공률 +5%p를 줍니다.",
        ) +
          '<div class="tempo"><span class="target"></span><i id="needle"></i></div>' +
          btn("temper", icon("hammer") + "모루 두드리기", "", "primary"),
      ];
    case "risk": {
      const g = s[gear];
      const plan = Game.journeyForge(s, gear);
      if (plan) return ["재련 수첩", journeyDetails(s, gear, plan)];
      if (g.level >= 20) return ["현재 강화 조건", line("일반 강화", "최고 단계 도달") +
        (gear === "weapon" ? swordOddsTable(g.level) : "")];
      const chances = Game.enhancementChances(s, g);
      return [
        "현재 강화 조건",
        line("장비", ItemDisplay.name(g,{legacy:true,type:gear}) + ItemDisplay.meta(g)) +
          line("성공 확률", pct(chances.success)) +
          (gear === "weapon" && g.level >= 14 && g.level <= 16
            ? desc(
                "이 검이 +15 이상을 달성한 뒤 +14로 내려오면, 한 번의 재단조로 이전 단계까지 돌아갑니다. 복구 상한은 +16입니다.",
              )
            : "") +
          line(
            "보호 적용 전",
            "유지 " + pct(chances.hold) + " · 하락 " + pct(chances.drop) + " · 파괴 " + pct(chances.destroy),
          ) +
          line("담금질 보너스", "+" + s.heat + "%p") +
          (gear === "weapon" && Game.enhancementNotebook(s).active
            ? desc(
                "집중 강화도 하락·파괴 판정은 동일합니다. 보호된 실패도 단서 1개를 남깁니다. 복원은 골드와 단서만 쓰며 새 기록을 만들 수 없습니다. 파괴·환생 후 단서는 남고 해당 검의 기록은 사라집니다.",
              )
            : "") +
          (gear === "weapon" && Swordcraft.wards(g)
            ? line("검등 보강", Swordcraft.wards(g) + "회 보호")
            : "") +
          desc("강화를 꾹 누르면 유지·하락 뒤에도 계속 두드립니다. 성공·파괴, 골드 부족, 장착 가호 소진 시 멈춥니다. 손을 떼면 즉시 중단합니다.") +
          desc("대장간은 현재 보너스가 적용된 보호 전 확률을 표시합니다. 판정 후 가호가 하락이나 파괴를 막으면 현재 단계가 유지됩니다.") +
          (gear === "weapon" ? swordOddsTable(g.level) : ""),
      ];
    }
    case "settings":
      return [
        "환경 설정",
        (emberTestMode ? row("불씨 테스트", "누를 때마다 현재 저장에 10종을 각각 지급합니다.",
          btn("testGrantEmbers", "모든 불씨 +10")) : "") + row(
          "배경음",
          "장소와 상황에 따라 바뀌는 12곡",
          preferenceSwitch("music", "배경음"),
        ) + row(
          "배경음 크기",
          "효과음과 별도로 조절합니다",
          '<input type="range" id="musicVolume" aria-label="배경음 크기" min="0" max="100" step="5" value="' +
          Math.round((Number.isFinite(prefs.musicVolume) ? prefs.musicVolume : .35) * 100) + '" style="width:100px">',
        ) + row(
          "효과음",
          "망치·동전·전투·성장 효과음",
          preferenceSwitch("sound", "효과음"),
        ) +
          row(
            "애니메이션",
            !prefs.motion ? "게임 설정에서 움직임을 껐습니다" : !motionEnabled() ? "PC의 동작 줄이기 설정으로 정지 중입니다" : "공격·피격 연출이 켜져 있습니다",
            preferenceSwitch("motion", "애니메이션"),
          ) +
          ((reducedMotion.matches || prefs.motionOverride) ? row("연출 적용 방식", prefs.motionOverride ? "이 게임에서는 전체 연출을 사용합니다" : "기기 설정과 관계없이 이 게임의 연출을 켤 수 있습니다", '<button class="mini" data-motion-policy="'+(prefs.motionOverride?'system':'full')+'">'+(prefs.motionOverride?'기기 설정 따르기':'이 게임에서 연출 켜기')+'</button>') : '') +
          row(
            "저장 방식",
            storageError ? "현재 저장 불가" : "이 기기에 자동 저장 · 정상본 2개 보관",
            icon("archive"),
          ) +
          row("게임 버전", UpdateNotice.version(), "") +
          '<div class="settings-links">' + openBtn("daily", icon("gift") + "오늘의 출석 보상") +
          openBtn("lessons", icon("hammer") + "대장장이 수업 · 튜토리얼") +
          openBtn("help", icon("book-open") + "플레이 안내") + "</div>" +
          row("게임 진행", "새 게임으로 돌아갑니다.", openBtn("confirmNewGame", "처음부터 시작", "action danger")),
      ];
    case "confirmNewGame": {
      const purchased = Game.huntingStatus(state).purchased;
      return [
        "처음부터 시작할까요?",
        desc("장비, 골드, 재료, 환생과 이야기 기록을 초기화합니다. 기본 비축 식량은 " +
          Game.hunting.initial + "개로 돌아갑니다." +
          (purchased ? " 구매 식량 " + fmt(purchased) + "개는 유지됩니다." : "")) +
        desc("출석 수령 기록은 유지됩니다. 현재 저장을 별도로 보관하고 새 진행을 저장한 뒤 시작합니다.") +
          '<div class="actions">' + openBtn("settings", "취소") +
          '<button class="action danger" data-new-game>진행을 지우고 시작</button></div>',
      ];
    }
    case "lessons":
      return lessonMenu();
    case "help":
      return [
        "플레이 안내",
        '<div class="stack">' +
          desc(
            "① 대장간에서 무기와 방어구를 강화하세요. 담금질과 의뢰 보상으로 초반 골드를 마련할 수 있습니다.",
          ) +
          desc("② +13 이상 보조 검을 보관함에 넣고 사냥터에 배치하면 접속을 종료해도 골드가 쌓입니다.") +
          desc(
            "③ 기록 중인 검은 세 제작 공정을 마친 뒤 +20에서 베이스 II, +200에서 베이스 III, +1,000에서 베이스 IV로 승급합니다. +20 보조 검은 환생 의식에 쓸 수 있습니다.",
          ) +
          desc("④ 도전의 탑에서는 무기의 공격력과 방어구의 체력이 모두 적용됩니다.") +
          "</div>",
      ];
    case "daily": {
      const claimed = !dailyAvailable(s);
      return [
        "오늘의 출석 보상",
        '<p class="desc" data-attendance-day="' + Game.day(Date.now()) + '">오늘 ' + Game.day(Date.now()) + " · 한국 시간(KST) 자정 갱신 · 로컬 기기 시각 기준</p>" +
          row("비축 식량 +" + Game.hunting.daily + "개", "출석 식량은 " + Game.hunting.cap + "개를 넘겨 보유할 수 있습니다.", '<img class="hunt-food-icon" src="assets/hunt-food.png" alt="">') +
          row(fmt(Game.dailyGold(s)) + " G", "무한의 탑 입장권 5장 · 산소통 1개", icon("gift")) +
          row("가호 보급", "정령과 대장장이 가호 각 3개", icon("shield")) +
          btn(
            "daily",
            claimed ? "오늘 수령 완료" : "보급품 받기",
            "",
            "primary",
            claimed,
          ),
      ];
    }
    case "market":
      return [
        "심해 암시장",
        desc("시세는 한국 시간 0시, 8시, 16시에 갱신됩니다.") +
          Game.oreNames
            .map((n, i) => line(n + " ×" + s.ore[i], brief(Game.marketPrice(i, Date.now(), s)) + " G"))
            .join("") +
          btn("market", "보유 광물 일괄 판매", "", "primary", !s.ore.some(Boolean)),
      ];
    case "relicWorkshop": {
      const relic = s.relics[s.equippedRelic];
      if (!relic) return ["유물 강화", desc("보관함에서 대표 유물을 지정하세요.") + go("bag/relics", "유물 보관함")];
      const inventory = RelicShop.scrolls.filter(item => RelicShop.owned(s, item));
      return ["대표 유물 강화", line("레이드 공격력", "+" + relic.power + "%" + (relic.extraAttack ? " · 추가 +" + fmt(shownDamage(relic.extraAttack)) : "")) +
        line("남은 강화 기회", (10 - relic.tries) + " / 10회") + line("복구 가능한 실패", relic.failures + "회") +
        row("별의 파편 강화", "기본 공격력 보너스 · 성공 60% · 수치 +30%",
          btn("polish", "파편 1개", "", "mini", !s.shards || relic.tries >= 10)) +
        (inventory.length ? inventory.map(item => {
          const reason = RelicShop.restriction(relic, item);
          return row(item.name + " ×" + RelicShop.owned(s, item), item.text + (reason ? " · " + reason : ""),
            btn("relicScroll", "사용", item.id, "mini", !!reason));
        }).join("") : desc("상점의 포인트 진열대에서 유물 주문서를 살 수 있습니다.")) + go("shop/points", "포인트 진열대", "action")];
    }
    case "autoMineSetup": {
      const max = Math.min(Game.mining.maxTanks, s.tanks);
      const tankMs = Math.floor(Game.diveOxygen(s) / 10) * Game.mining.stepMs;
      return ["자동 탐사 예약",
        line("보유 산소통", fmt(s.tanks) + "개") +
        line("자동 하강", "50 m마다 산소 10 · " + Game.mining.stepMs / 1000 + "초") +
        line("산소통 한 개", miningTime(tankMs) + " · 피버 +1") +
        '<label for="autoTankCount">사용할 산소통 (1~' + max + '개)</label>' +
        '<input id="autoTankCount" type="number" inputmode="numeric" min="1" max="' + max + '" step="1" value="' + Math.min(10, max) + '">' +
        desc("화면을 닫아도 탐사가 이어집니다. 예약한 산소통을 먼저 맡기며, 중단하면 현재 산소통까지 마치고 남은 예약분을 돌려받습니다.") +
        desc("피버 100을 모은 뒤 직접 탐사를 시작하면 그 산소통의 드롭 보상이 10배가 됩니다.") +
        btn("autoMine", "자동 탐사 시작", "", "primary", !max || !Game.canDive(s.weapon) || !!s.dive || !!s.autoMine)];
    }
    case "miningResult":
      return ["자동 탐사 정산", miningResult(s)];
    case "rebirth":
      if (Game.isJourneyGear(s, s.weapon)) return ["환생 의식", line("필요 장비", "+20 보조 검") +
        desc("기록 중인 검을 보관하고 환생할 보조 검을 장착하세요.") + go("bag", "장비 보기", "primary")];
      return [
        "환생 의식",
        desc(s.armor.journeyArmor ? "장착한 보조 검을 바칩니다. 재련한 방어구는 계속 착용합니다." : "장착한 보조 검과 방어구가 일반 +0으로 돌아갑니다. 보관함과 사냥터는 유지됩니다.") +
          line(
            "획득 영혼 포인트",
            s.weapon.level === 20 ? [20, 60, 200, 600][s.weapon.grade] + " P" : "20강 무기 필요",
          ) +
          (s.weapon.finishMethod
            ? line("마지막 돌파", Breakthrough.methods[s.weapon.finishMethod].name)
            : "") +
          inheritancePicker(s) +
          btn("rebirth", s.armor.journeyArmor ? "보조 검을 바치고 환생" : "장착 장비를 바치고 환생", "", "primary", s.weapon.level !== 20),
      ];
    case "fusion": {
      if (Game.isJourneyGear(s, s.weapon)) return ["초월 합성", desc("초월에 사용할 베이스 IV 보조 검을 장착하세요. 기록 중인 검은 대장간에서 계속 벼릴 수 있습니다.") +
        go("bag/stored", "보관 무기 보기", "primary")];
      const i = Math.max(0, Math.min(4, s.weapon.level - 20));
      return [
        "초월 합성",
        desc(
          "같은 단계 베이스 IV 무기 두 자루가 필요합니다. 실패 시 15% 확률로 보관함의 보조 무기가 파괴됩니다.",
        ) +
          line("환생", fmt(s.rebirths) + " / 2,000") +
          line("목표", "+" + (21 + i)) +
          line("필요 골드", brief([150e9, 300e9, 1e12, 2e12, 4e12][i]) + " G") +
          line("전설 제련석", s.stones + " / " + 10 * (i + 1)) +
          line("영혼 포인트", s.souls + " / " + 5 * (i + 1)) +
          line("성공 확률", [0.5, 0.35, 0.2, 0.1, 0.05][i] + "%") +
          btn("fuse", "합성 시도", "", "primary"),
      ];
    }
    case "guild":
      return [
        "개인 길드",
        s.guild
          ? desc(s.guild.name + " · 대표 유물 효과가 적용됩니다.") +
            line("레이드 공격력", fmt(shownDamage(Game.bladeAttributes(s, false, true).attack))) + line("제한", "10턴") +
            desc(unitNote) +
            btn("raid", "일일 레이드 도전", "", "primary", s.guild.last === Game.day(Date.now()))
          : desc("길드 징표 10개와 30억 G로 개인 길드를 창설합니다.") +
            line("징표", s.marks + " / 10") +
            '<input id="guildName" maxlength="12" placeholder="길드 이름" aria-label="길드 이름">' +
            btn("guild", "길드 창설", "", "primary"),
      ];
    case "restart":
      return [
        "시련 다시 시작",
        desc(
          "시련 버프를 모두 지우고 1층으로 돌아갑니다. 이미 수령한 층별 재화 기록은 유지됩니다.",
        ) + btn("restart", "1층부터 다시 도전", "", "primary"),
      ];
    case "huntWallet":
      return ["비축 식량", '<section id="huntingWallet">' + huntingWalletContent(s) + '</section>'];
    case "huntPlan":
      return ["사냥 구역", typeof HuntingMapView !== "undefined" && HuntingMapView.usesLegacy(s)
        ? desc("이전 사냥을 정산한 후 지도 사냥을 이어갈 수 있습니다.")
        : HuntWatch.planView(s)];
    case "huntRules":
      // A waiting cart is not a battle; it reads the current forest rules and exploration odds.
      // A new hunt runs on the rule clock (AS1-1). A d20 hunt that was under way at the update keeps its turns.
      if (!s.hunt || s.hunt.exploration || Game.huntTimed(s.hunt)) return ["숲 사냥",
        desc("사냥 버튼을 짧게 누르면 이번 단계를 끝내고, 1초 꾹 누르면 다음 단계까지 이어서 사냥합니다. 사냥 중에 다시 누르면 멈춥니다.") +
        HuntWatch.exploreRules(s) +
        line("공격 간격", "무기 종류와 공격속도 옵션이 정합니다 · 우두머리 재도전의 적은 2초마다") +
        line("공격 굴림", "1은 빗나감 · 20은 치명타") +
        line("상처", "상처를 다 채우면 파열(단검 4개, 그 밖 3개)") +
        desc("양쪽이 자기 간격마다 공격하고, 타격 순간에 맞은 쪽 곁에 결과를 표시합니다. 공격 굴림과 기술 보정의 합이 방어 굴림으로 정한 목표 이상이면 명중하며, 명중한 공격에는 무기의 치명타 확률이 적용됩니다. 예고된 적 기술에는 방어 보정이 붙고 반격 검술은 보정이 더 큽니다. 굴림과 목표는 사냥을 중단한 뒤 사냥 구역에서 확인할 수 있습니다.") +
        desc("적 기술은 적의 공격 횟수로 셉니다. 황금 고블린은 4초에 달아나며, 그 전에 잡으면 상자에 기본 골드 +50%를 더합니다. 한 조우가 80초를 넘기면 패배합니다.") +
        desc("사냥에 나갈 때 식량을 1개 씁니다. 진행 중인 사냥은 식량이 없어도 재개할 수 있습니다. 새 사냥은 단계 제한 없이 이어지며 일반·매직·레어·우두머리를 무작위로 만납니다. 처치한 적의 전리품은 단계 전체를 이긴 뒤 받으며 패배·퇴각하면 받지 못합니다.") + openBtn("bladeLoot-"+(s.hunt?.rank || Game.blades.state(s).cleared+1),"등급별 획득 확률") + openBtn("bladeStyles","검술과 능력 확인")];
      if (s.hunt.diceVersion === 2) return ["숲 사냥",
        desc("사냥 버튼을 짧게 누르면 이번 단계를 끝내고, 1초 꾹 누르면 다음 단계까지 이어서 사냥합니다. 사냥 중에 다시 누르면 멈춥니다.") +
        HuntWatch.exploreRules(s) +
        line("공격 d20", "1은 빗나감 · 20은 치명타") +
        desc("이 사냥은 업데이트 전에 시작해 턴 규칙으로 끝까지 진행합니다. 한 턴에 내 공격과 적의 응답을 차례로 보여 주고, 타격 순간에 맞은 쪽 곁에 결과를 표시합니다. 공격 주사위와 기술 보정의 합이 방어 d6으로 정한 목표 이상이면 명중하며, 명중한 공격에는 무기의 치명타 확률이 적용됩니다. 예고된 적 기술에는 방어 보정이 붙고 반격 검술은 보정이 더 큽니다. 공격 눈과 방어 눈, 목표는 사냥을 중단한 뒤 사냥 구역에서 확인할 수 있습니다.") +
        desc("사냥에 나갈 때 식량을 1개 씁니다. 진행 중인 사냥은 식량이 없어도 재개할 수 있습니다. 다섯 단계마다 우두머리를 만납니다. 무기와 방어구는 보관함에서 비교하고 장착합니다.") + openBtn("bladeStyles","검술과 능력 확인")];
      if (s.hunt.bladeCombat) return ["숲 사냥", line("주사위", "1~3 타격 · 4~5 방어 · 6 강타") +
        desc("강공 검술은 기세 2를 써서 일격, 반격 검술은 적 스킬 방어 뒤 반격, 상처 검술은 상처 3겹부터 파열을 발동합니다.") +
        desc("다섯 단계마다 우두머리를 만납니다. 무기와 방어구는 보관함에서 비교하고 장착합니다.") + openBtn("bladeLoot-"+(s.hunt?.rank || Math.min(60,Game.blades.state(s).cleared+1)),"장비 획득 확률") + openBtn("bladeStyles","검술과 능력 확인")];
      return ["주사위 사냥", line("1~3 공격 · 4~5 방어 · 6 강공", "양쪽이 매 턴 굴립니다") +
        desc("강공은 공격력의 1.7배, 방어는 받는 피해를 75% 줄입니다. 먼저 쓰러뜨린 적은 반격하지 못합니다. 40턴 안에 쓰러뜨리지 못하면 패배합니다.") +
        desc("공격 주사위에 준비된 스킬이 자동 발동합니다. 강공은 2단계에서 열리고 기세 2가 필요합니다. 적 스킬을 방어하면 반격을 준비합니다.") +
        desc("식량 1개로 한 무리를 연달아 상대합니다. 다섯 단계마다 우두머리가 기다립니다. 승리하면 해당 단계의 골드와 숲결 섬유를 받습니다. 중단한 토벌은 식량 소모 없이 이어서 할 수 있습니다.")];
    case "battle": {
      if (!battle) return ["전투 기록", ""];
      return [
        (battle.tr ? "시련의 탑" : "무한의 탑") + " " + battle.f + "층",
        '<div class="modal-scene"><canvas width="144" height="144" data-sprite="' +
          creature(battle.f) +
          '"></canvas></div><b id="battleText"></b><div class="battle-controls">' + combatHud(battle.hp, battle.hp, battle.enemyHp, battle.enemyHp,
            Game.bosses[Math.min(19, Math.floor((battle.f - 1) / 5))]) +
          '<div id="battleEnd" hidden>' +
          (battle.tr && battle.win && s.trial.choices.length
            ? rewardView(s)
            : (s.chests?.find(c => c.id === battle.chestId) ? chestButton(s.chests.find(c => c.id === battle.chestId)) : '<button class="primary" data-close>확인</button>')) +
          "</div></div>",
      ];
    }
    default:
      if (modal.startsWith("sell-")) {
        const k = modal.slice(5),
          g = s[k];
        return [
          "장비 판매",
          desc(Game.name(g, k) + " +" + g.level + " 장비와 별의 옵션을 팔고 새 장비를 받습니다.") +
            line("판매 금액", fmt(Game.saleValue(g)) + " G") +
            btn("sell", "판매하고 새 장비 받기", k, "primary", g.level < 1),
        ];
      }
      return ["", ""];
  }
}
function displayModal() {
  if (state?.affixWallet?.pending) modal = "affix:cards";
  HuntingMapView.railDetail(modal); // RL2: a detail replaced by any other modal ends the hunt's exemption
  if (ready) HuntingMapView.refreshDiscoveryClock();
  if (EmberScene.isRoute(modal)) {
    el("shade").hidden=true;
    EmberScene.display(state,modal);
    document.body.style.overflow="hidden";
    syncLesson();
    syncMusic();
    return;
  }
  EmberScene.hide();
  cancelForgePress();
  const previousEquipment = el("modalBody").querySelector(".equipment-tooltip");
  const previousEquipmentKey = !el("shade").hidden && previousEquipment ? previousEquipment.dataset.type + ":" + previousEquipment.dataset.itemId : "";
  const [title, html, rarity] = modalData();
  document.body.dataset.storyMotion = motionEnabled() ? "on" : "off";
  el("shade").dataset.modal = modal;
  const equipmentItem = html.includes('class="equipment-tooltip"');
  el("shade").classList.toggle("equipment-sheet", equipmentItem);
  const bagItem = current() === "bag" && (modal.startsWith("inventory-") || modal.startsWith("outfit:item:") || modal.startsWith("bagCompare:"));
  el("shade").classList.toggle("bag-item-sheet", bagItem);
  el("shade").querySelector(".bag-sheet-close").hidden = !bagItem && !equipmentItem;
  const titleNode = el("modalTitle");
  titleNode.textContent = title;
  if (GearGradeView.emphasized(rarity)) titleNode.dataset.rarity = rarity.key;
  else delete titleNode.dataset.rarity;
  if (rarity) titleNode.setAttribute("aria-label", title + " · " + rarity.name);
  else titleNode.removeAttribute("aria-label");
  document.body.append(el("noticeSlot"));
  el("modalBody").innerHTML = html;
  for (const button of el("modalBody").querySelectorAll("[data-soul-act]"))
    button.soulQuote = soulQuote(state, JSON.parse(button.dataset.soulArg));
  bindOutfitQuotes(el("modalBody"));
  bindForgeRequests(el("modalBody"));
  el("shade").hidden = false;
  const nextEquipment = el("modalBody").querySelector(".equipment-tooltip");
  if (nextEquipment && previousEquipmentKey !== nextEquipment.dataset.type + ":" + nextEquipment.dataset.itemId) {
    el("modalBody").scrollTop = 0;
    el("shade").scrollTop = 0;
    el("shade").querySelector(".dialog").scrollTop = 0;
  }
  EmberView.afterRender();
  if(modal.startsWith("affix:")) {
    el("shade").scrollTop = 0;
    el("shade").querySelector(".dialog").scrollTop = 0;
    el("modalTitle").tabIndex = -1;
    el("modalTitle").focus({preventScroll:true});
    const shownAffixModal=modal;
    requestAnimationFrame(()=>{if(modal===shownAffixModal) el("shade").querySelector(".dialog").scrollTop=0;});
  }
  placeToast();
  document.body.style.overflow = "hidden";
  syncLesson();
  syncMusic();
}
function syncJourneyNotice() {
  if (!ready || storageError || modal || state?.affixWallet?.pending || !Game.firstJourney.notice(state)) return;
  HuntingMapView.holdForJourneyNotice();
  showModal("firstJourneyNotice");
}

function showModal(key, trigger = document.activeElement) {
  if (!ready || storageError || (modal === "firstJourneyNotice" && key !== modal)) return;
  key=EmberScene.route(state,key);
  ForgeItemView.cancelSwipe();
  HuntLootView.open(state,key,modal);
  if (HuntWatch.active && !HuntLootView.isReader(key)) HuntWatch.stop('일시 중단');
  if (!modal) {
    lastFocus = trigger?.closest(".ui-utilities")?.querySelector("summary") || trigger;
  }
  if (key === "temper") {
    act("temperStart");
    return;
  }
  modal = key;
  displayModal();
  if(EmberScene.visible) {EmberScene.focus();return;}
  if (key === "forgeItem:filter") el("shade").scrollTop = 0;
  const focus = key === "confirmNewGame" ? el("modalBody").querySelector("[data-open=settings]") :
    el("shade").querySelector(key === "firstJourneyNotice" ? '[data-act="firstJourneyNotice"]' :
      key === "forgeItem:filter" ? "[data-forge-filter]" : "button");
  focus?.focus({ preventScroll: true });
}
function closeModal(focus = true) {
  if (state?.affixWallet?.pending && ready && !storageError) {
    modal = "affix:cards";
    displayModal();
    EmberScene.focus();
    return;
  }
  EmberScene.hide();
  ForgeItemView.invalidate();
  const provisionDialog = modal === "huntWallet" || modal === "daily";
  modal = "";
  HuntingMapView.railDetail(modal);
  storyScene = null;
  battle = null;
  el("shade").hidden = true;
  if (ready) HuntingMapView.refreshDiscoveryClock();
  placeToast();
  document.body.style.overflow = "";
  syncLesson();
  syncMusic();
  if (provisionDialog) HuntWatch.refreshWallet();
  if (!focus) return;
  syncJourneyNotice();
  if (modal === "firstJourneyNotice") return;
  const key = lastFocus?.dataset.open;
  const targets = [
    lastFocus,
    lastFocus?.classList.contains("watch-start") && el("screen").querySelector(".watch-start"),
    lastFocus?.classList.contains("forge-strike") && el("screen").querySelector(".forge-strike"),
    key && el("screen").querySelector('[data-open="' + CSS.escape(key) + '"]'),
    lastFocus?.classList.contains("bag-slot") && el("screen").querySelector(".bag-slot"),
    key === "daily" && el("screen").querySelector('[data-act="startTower"]'),
    el("pageNav").querySelector("[aria-current]"),
    el("mobileNav").querySelector("[aria-current]"),
  ];
  targets.find(node => node && node !== document.body && !node.disabled && node.getClientRects().length)
    ?.focus({ preventScroll: true });
}
function dismissModal() {
  if (modal === "firstJourneyNotice") return;
  if(EmberScene.closeDetail())return;
  Feedback.clear();
  GameSound.stop();
  if (modal === "confirmNewGame") showModal("settings");
  else if (modal === "storyScene") storyInput("close");
  else {
    closeModal();
    autoStory(); // the closed dialog was the only blocker; check once
  }
}
function back() {
  if (modal) {
    dismissModal();
    return true;
  }
  if (InventoryView.cleanupActive) {
    InventoryView.backCleanup();
    return true;
  }
  if (history.state?.fromAdventureMap && zones[current()]) {
    history.back();
    return true;
  }
  if (location.hash.includes("/")) {
    const [id, page, number] = location.hash.slice(1).split("/");
    nav(number ? phoneDestination(id, page) : id);
    return true;
  }
  if (current() !== "forge") {
    nav(zones[current()] && current() !== "forest" ? "world" : "forge");
    return true;
  }
  return false;
}
window.gameBack = back;
document.addEventListener("keydown", (e) => {
  cancelForgePress();
  if (storageError || !ready) return;
  if (!e.repeat) GameMusic.unlock();
  if (e.key === "Escape" && (modal || InventoryView.cleanupActive)) {
    back();
    e.preventDefault();
  }
  if (e.key === "Tab" && modal && (!EmberScene.visible || modal === "affix:cards" || EmberScene.host.querySelector(".ember-game-detail"))) {
    const focusScope = EmberScene.visible
      ? EmberScene.host.querySelector(".ember-game-detail") || EmberScene.host
      : el("shade");
    const items = [...focusScope.querySelectorAll("button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,a[href]")].filter(
      (n) => n.offsetWidth,
    );
    if (!items.length) return;
    if (e.shiftKey && document.activeElement === items[0]) {
      items.at(-1).focus();
      e.preventDefault();
    } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
      items[0].focus();
      e.preventDefault();
    }
  }
});
// The forge button is replaced on each render. Capture a long press on its stable host.
// `forgePress` is the pending/striking loop; cancelForgePress() stops only the loop. A long press
// that struck keeps its identity in `heldForgePress` until the finger actually lifts (U4): the loop
// may stop on its own (success, gold exhausted) while the finger is still down, and autoStory()
// must stay blocked until that real release, which then runs exactly one check.
let forgePress = null, consumedForgePress = false, heldForgePress = null;
function cancelForgePress() {
  clearTimeout(forgePress?.timer);
  forgePress = null;
}
function releaseForgePress(event) {
  const held = heldForgePress;
  if (!held || (event && held.id !== event.pointerId)) return false;
  heldForgePress = null;
  return true;
}
function beginForgePress(event) {
  if (!event.isPrimary || event.button !== 0) return;
  cancelForgePress();
  releaseForgePress(); // a new primary press means any earlier one has already lifted
  consumedForgePress = false;
  const button = event.target.closest('button[data-act="enhance"]:enabled');
  if (!button || !ready || storageError || modal) return;
  const press = { id: event.pointerId, gear: button.dataset.arg, rect: button.getBoundingClientRect() };
  forgePress = press;
  const valid = () => forgePress === press && !document.hidden && !modal && !storageError &&
    !restarting && current() === "forge" && phonePage("forge") === "work" && gear === press.gear;
  async function strike() {
    // Check inside the save lock too. The player can release while another tab holds it.
    const again = await act("enhance", press.gear, undefined, () => valid() ? "enhance" : null);
    if (again && valid()) press.timer = setTimeout(strike, 920);
    else if (forgePress === press) cancelForgePress();
  }
  press.timer = setTimeout(() => {
    if (!valid()) return;
    try { el("screen").setPointerCapture(press.id); }
    catch { cancelForgePress(); return; } // the pointer already lifted; treat as a tap
    consumedForgePress = true;
    heldForgePress = { id: press.id };
    strike();
  }, 420);
}
document.addEventListener("pointermove", event => {
  if (forgePress?.id !== event.pointerId) return;
  const { left, right, top, bottom } = forgePress.rect;
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
    cancelForgePress();
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
  document.addEventListener(type, event => {
    if (type === "lostpointercapture" && event.target !== el("screen")) return;
    if (forgePress?.id === event.pointerId) cancelForgePress();
    // Releasing a held hammer is a safe point, checked once (up, cancel and lost capture all
    // arrive for one release). A short tap is followed by its own act() check.
    if (releaseForgePress(event)) {
      syncLesson();
      autoStory();
    }
  });
addEventListener("blur", () => {
  cancelForgePress();
  // Window focus lost: no pointerup may follow, so release the hold instead of leaving it stuck.
  if (releaseForgePress()) autoStory();
});
document.addEventListener("contextmenu", event => {
  if (forgePress || event.target.closest('[data-act="enhance"]')) event.preventDefault();
});
let cutPress = null;
document.addEventListener("pointerdown", (e) => {
  if (prefs.sound) GameSound.unlock();
  GameMusic.unlock();
  beginForgePress(e);
  const button = e.target.closest("[data-act=finalMove],[data-act=bladeFinalMove],[data-act=bladeArmorFinalMove]");
  const needle = el("finalNeedle");
  cutPress = button && needle ? { button, time: needle.frameAt || Date.now() } : null;
});
document.addEventListener("pointercancel", () => {
  cutPress = null;
});
document.addEventListener("click", (e) => {
  if (prefs.sound) GameSound.unlock();
  GameMusic.unlock();
  if (consumedForgePress && e.detail > 0 && (e.target === el("screen") || e.target.closest('[data-act="enhance"]'))) return;
  const press = cutPress;
  cutPress = null;
  if (e.target === el("shade")) {
    dismissModal();
    return;
  }
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.storage) return storageAction(d.storage);
  if (storageError || !ready) return;
  if (d.bagCleanup && current() === "bag") return InventoryView.cleanupAction(state,d.bagCleanup,d.cleanupId);
  if ("duel" in d) {
    b.disabled = true;
    accrue();
    return flush().then(() => {
      b.disabled = false;
      if (!storageError && !restarting) location.assign("duel.html");
    });
  }
  if (d.repeat === "start") { startAutoHunt(Number(el("repeatRank")?.value)); return; }
  if (d.repeat === "stop") {
    repeatHunting.afterBattle();
    if (!repeatHunting.active) autoCombat.stop();
    render(); return;
  }
  if (d.huntMode) {
    if (d.huntMode === "auto") {
      const resultRank = state.chests.some(c => c.id === state.lastHunt?.chestId) ? state.lastHunt.rank : null;
      startAutoHunt(state.hunt?.rank || resultRank || repeatHunting.summary?.rank || state.lastHunt?.rank || Math.min(60, state.huntBest + 1));
    } else {
      repeatHunting.stop("수동 전환"); autoCombat.stop(); render();
    }
    return;
  }
  if ("newGame" in d) return startNewGame();
  if (d.affixAct === "affixUse") return EmberScene.startTiming(JSON.parse(d.affixArg));
  if (d.affixAct) {
    b.disabled = true;
    return act(d.affixAct,JSON.parse(d.affixArg));
  }
  if (d.story) return storyInput(d.story);
  if (d.lesson === "auto") return locked(() => {
    if (modal !== "lessons") return;
    sync();
    state.apprentice.auto = state.apprentice.auto === false; // persisted; missing means on
    save();
    render();
    displayModal();
    el("modalBody").querySelector('[data-lesson="auto"]')?.focus({ preventScroll: true });
  });
  if ("archiveBlade" in d) { archiveBlade = true; forgeOutfitSlot = ""; gear = d.archiveBlade === "armor" ? "armor" : "weapon"; return nav("forge"); }
  if ("bladeTarget" in d) return act(d.bladeTarget, el("bladeTarget").value);
  if ("bladeHome" in d) { archiveBlade = false; ForgeItemView.selectSlot(state,d.bladeHome === "armor" ? "chest" : "weapon"); return nav("forge"); }
  if (d.forgeSlot) {
    const key = d.forgeSlot;
    if (key !== "weapon" && !Game.outfit.slots.some(slot => slot.key === key)) return;
    archiveBlade = false;
    ForgeItemView.selectSlot(state,key);
    closeModal(false);
    render();
    el("screen").querySelector('.forge-slot-switch [data-open]')?.focus({preventScroll:true});
    return;
  }
  if (d.forgeStep) {
    ForgeItemView.step(Number(d.forgeStep));
    el("screen").querySelector('[data-forge-step="' + d.forgeStep + '"]')?.focus({preventScroll:true});
    return;
  }
  if ("forgeReset" in d || d.forgeFilter) return ForgeItemView.filterChange(d.forgeFilter,d.filterValue);
  // Right after a hit that entered a risk level or reset the item, the hammer takes no tap.
  const hammer = b.closest("#screen") && (d.forgePreview === "risk" || d.forgeAction === "forgeItemEnhance");
  if (hammer && ForgeItemView.held()) return ForgeItemView.deferTap();
  if (d.forgePreview) return ForgeItemView.preview(d.forgePreview,b);
  if ("forgeRiskCancel" in d) return ForgeItemView.closeRiskNotice();
  // 확인 answers neither a tap nor Enter or Space until the notice has been up for a moment.
  if ("forgeRiskAck" in d && !ForgeItemView.ackReady()) return;
  if ("forgeRiskAck" in d) return locked(() => {
    // Only the scene notice's own button confirms it; cancellation leaves it unread.
    if (!ForgeItemView.riskOpen) return;
    sync();
    if (Game.perform(state, "forgeRiskAck").ok) { save(); ForgeItemView.hold("ack"); }
    ForgeItemView.closeRiskNotice();
  });
  if (d.forgeItem) {
    // Leads from an item's detail to the forge with that item on the anvil.
    if (!ForgeItemView.selectItem(state,d.forgeItem)) return notify("이 장비는 보관함에 없습니다.");
    archiveBlade = false;
    closeModal(false);
    if (current() === "forge" && phonePage("forge") === "work") render();
    else nav("forge");
    el("screen").querySelector(".forge-strike")?.focus({ preventScroll: true });
    return;
  }
  if (d.forgeAction && b.forgeRequest) {
    b.disabled = true;
    return act(d.forgeAction,b.forgeRequest);
  }
  if (d.gear) {
    gear = d.gear;
    forgeOutfitSlot = "";
    if (d.go) archiveBlade = false;
    if (!archiveBlade) ForgeItemView.selectSlot(state,gear === "armor" ? "chest" : "weapon");
  }
  if (d.lootForge) {
    if (restarting || current() !== "forest" || !HuntLootView.select(state,d.lootForge,modal)) {
      notify("이 장비는 보관함에 없습니다.");
      return;
    }
    HuntWatch.stop('',false);
    archiveBlade = false;
    return nav("forge");
  }
  // LP1 (PD G2): a growth page tab pressed over the character sheet closes it and opens that page.
  if (d.go && HuntingMapView.sheetOpen === "growth" && b.closest("#pageNav")) HuntingMapView.dropSheet();
  if (d.go) return nav(d.go);
  if (current() === "shop" && ShopView.click(d, state)) return;
  if (d.open?.startsWith("towerChest-")) {
    towerChestTier = Number(d.open.slice(11)); towerScreen = "chests"; towerMode = "infinite"; towerSceneError=""; closeModal(false);
    if (current() !== "tower") location.hash = "tower"; else render(); return;
  }
  if (d.open === "towerRun") { towerScreen = "climb"; closeModal(false); render(); return; }
  if (d.open) return showModal(d.open, b);
  if ("close" in d) return dismissModal();
  if (d.soulAct) {
    b.disabled = true;
    return act(d.soulAct, JSON.parse(d.soulArg), undefined, undefined, undefined, b.soulQuote);
  }
  if (d.act) {
    if (d.act.startsWith("outfit")) {
      b.disabled = true;
      return act(d.act, d.arg, undefined, undefined, undefined, undefined, b.outfitQuote);
    }
    if (modal.startsWith("inventory-")) {
      // A stored slot can change index as soon as one action commits.
      if (el("modalBody").getAttribute("aria-busy") === "true") return;
      el("modalBody").setAttribute("aria-busy", "true");
      return act(d.act, d.arg).finally(() => el("modalBody").removeAttribute("aria-busy"));
    }
    if (d.act === "journeyBulk") {
      return act(d.act, { type: d.arg, level: Number(d.level), bulk: Number(d.bulk), bulkCost: Number(d.bulkCost), bulkSuccess: Number(d.bulkSuccess) });
    }
    if (d.act === "craftHuntLining") {
      if (performance.now() - lastLiningPress < 450 || !state._save) return;
      lastLiningPress = performance.now();
      b.disabled = true;
      return act(d.act, { generation: state._save.generation, revision: state._save.revision,
        expectedLevel: Number(d.level) });
    }
    if (d.act === "openTowerBatch") {
      return act("openTowerBatch", {tier:towerChestTier, count:towerBatchSize, firstId:d.firstId});
    }
    if (d.act === "startTower") { b.disabled=true; return act("startTower",{mode:towerStartMode,expectedSerial:Number(d.towerSerial)}); }
    if (d.act === "autoMine") return act("autoMine", el("autoTankCount").value);
    if (d.act === "reward" && modal === "battle") closeModal(false);
    if (d.act === "rebirth" && el("inheritChoice"))
      return act("rebirth", el("inheritChoice").value);
    return act(
      d.act,
      d.act === "guild" ? el("guildName").value : d.arg,
      press?.button === b && e.detail > 0 ? press.time : undefined,
    );
  }
  if (d.towerScreen) { dismissToast(); towerScreen=d.towerScreen; render(); return; }
  if (d.towerTier !== undefined) { towerChestTier=Number(d.towerTier); towerSceneError=""; render(); const choice=document.querySelector('[data-tower-tier="'+towerChestTier+'"]');choice?.focus({preventScroll:true});choice?.scrollIntoView({block:'nearest',inline:'nearest'}); return; }
  if (d.towerBatch) { towerBatchSize=Number(d.towerBatch); render(); document.querySelector('[data-tower-batch="'+towerBatchSize+'"]')?.focus({preventScroll:true}); return; }
  if (d.towerModeChoice) { towerStartMode=d.towerModeChoice; if(state.towerRun && (state.towerRun.mode||"fast")===towerStartMode) return; if(state.towerRun) return act("towerMode",towerStartMode); render(); return; }
  if (d.tower) { towerMode = d.tower; towerScreen="climb"; }
  if (d.motionPolicy) {
    HuntWatch.stop('',false);
    prefs.motionOverride=d.motionPolicy==='full';
    if(prefs.motionOverride)prefs.motion=true;
    syncMotion();
    try {localStorage.setItem(settingsKey,JSON.stringify(prefs));}catch{}
    render();if(modal)displayModal();return;
  }
  if (d.pref) {
    prefs[d.pref] = !prefs[d.pref];
    if (d.pref === "music") { syncMusic(); if (prefs.music) GameMusic.unlock(); }
    if (d.pref === "motion") syncMotion();
    if (d.pref === "sound") { if (prefs.sound) sound("coins"); else GameSound.stop(); }
    try {
      localStorage.setItem(settingsKey, JSON.stringify(prefs));
    } catch {}
    displayModal();
    el("modalBody").querySelector('[data-pref="' + d.pref + '"]').focus({ preventScroll: true });
    return;
  }
  render();
});
document.addEventListener("change", (e) => {
  if (e.target.id === "lootRank") { modal = "bladeLoot-"+Number(e.target.value); displayModal(); el("lootRank").focus(); }
  if (e.target.id === "repeatRank") {
    huntPreviewRank = Number(e.target.value);
    render(); el("repeatRank")?.focus({ preventScroll:true });
    return;
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "musicVolume") return;
  prefs.musicVolume = Number(e.target.value) / 100;
  syncMusic();
  GameMusic.unlock();
  try { localStorage.setItem(settingsKey, JSON.stringify(prefs)); } catch {}
});
addEventListener("hashchange", () => {
  if (state?.firstForest) return;
  if (current() === "forge" && state?.mapHunt?.firstFall) preparedAfterFall.add(state.mapHunt.firstFall.run);
  InventoryView.closeCleanup();
  cancelForgePress();
  Impacts.clear();
  Feedback.clear();
  GameSound.stop();
  // A route change never closes an open story; a deferred locate runs when it closes.
  if (modal !== "storyScene" && modal !== "firstJourneyNotice") closeModal(false);
  releaseStoryHold();
  render();
  el("screen").scrollTop = 0;
  document.querySelector("main").scrollTop = 0;
  scrollTo(0, 0);
});
addEventListener("storage", (e) => {
  if ((e.key === store.currentKey || e.key === null) && state?.firstForest && !storageError) {
    locked(() => store.check(), true);
    return;
  }
  if ((e.key === store.currentKey || e.key === null) && ready && !storageError) {
    HuntWatch.stop('일시 중단');
    repeatHunting.stop("저장 충돌");
    autoCombat.stop();
    renderHuntMode();
    locked(() => {}); // The queued baseline check also covers resets and storage.clear().
  }
});
let tickTime = Date.now(),
  active = 0;
function accrue() {
  if (!ready || storageError) { tickTime = Date.now(); return; }
  const now = Date.now();
  active += Math.max(0, Math.min(5000, now - tickTime));
  tickTime = now;
}
function flush() {
  if (!ready || storageError) return;
  const ms = active;
  active = 0;
  return locked(() => {
    sync();
    state.activeMs += ms;
    state.points += Math.floor(state.activeMs / 60000);
    state.activeMs %= 60000;
    save();
    el("gold").textContent = brief(state.gold);
    const wallet = Game.huntingStatus(state);
    el("huntTickets").textContent = brief(wallet.free + wallet.purchased);
  });
}
document.addEventListener("visibilitychange", () => {
  document.body.dataset.visibility = document.hidden ? "hidden" : "visible";
  syncMusic();
  if (state?.firstForest) return;
  if (document.hidden) {
    ForgeItemView.cancelSwipe();
    cancelForgePress();
    repeatHunting.stop("화면 숨김");
    autoCombat.stop();
    renderHuntMode();
    Feedback.clear();
    Impacts.clear();
    GameSound.stop();
    accrue();
    flush();
  }
  tickTime = Date.now();
});
addEventListener("pagehide", () => {
  if (state?.firstForest) {
    GameMusic.update("forest", { hidden: true });
    return;
  }
  cancelForgePress();
  repeatHunting.stop("페이지 종료");
  autoCombat.stop();
  renderHuntMode();
  GameMusic.update("forge", { hidden: true });
});
addEventListener("pageshow", () => syncMusic());
setInterval(() => {
  if (document.hidden || !ready || storageError) return;
  accrue();
  syncLesson(); // hunt watch and repeat hunting can start or stop without a full render
  const wallet = Game.huntingStatus(state);
  el("huntTickets").textContent = brief(wallet.free + wallet.purchased);
  const autoStart = document.querySelector('[data-repeat="start"]');
  HuntWatch.refreshWallet();
  if (autoStart) autoStart.disabled = wallet.free + wallet.purchased < 1;
  for (const button of document.querySelectorAll('[data-act="huntStart"]'))
    button.disabled = wallet.free + wallet.purchased < 1;
  const walletSummary = document.querySelector('[data-wallet-summary]');
  if (walletSummary) walletSummary.textContent = huntingWalletSummary(wallet);
  if (el("huntingWallet")) {
    const w = Game.huntingStatus(state);
    if (el("huntingWallet").firstElementChild?.dataset.huntingStatus !== huntingWalletKey(state, w))
      el("huntingWallet").innerHTML = huntingWalletContent(state);
    else el("huntingWallet").querySelector("[data-hunting-recharge]").textContent = huntingRechargeText(w);
  }
  if (modal === "daily" && document.querySelector("[data-attendance-day]")?.dataset.attendanceDay !== Game.day(Date.now())) displayModal();
  if (current() === "tower" && !state.tickets && dailyAvailable(state) &&
      el("screen").querySelector('[data-act="startTower"]:disabled') && !el("screen").querySelector('[data-open="daily"]')) render();
  if (state.autoMine) {
    locked(() => {
      const settled = sync();
      if (settled) {
        save();
        if (current() === "mine" || current() === "bag") render();
        if (modal.startsWith("inventory-")) displayModal();
        if (modal === "miningResult") displayModal();
      }
      const job = state.autoMine;
      if (job && el("autoRemaining")) {
        el("autoRemaining").textContent = miningTime(job.started + job.limit * job.tankMs - Date.now()) + " 남음";
        el("tankRemaining").textContent = miningTime(job.started + (job.completed + 1) * job.tankMs - Date.now()) + " 남음";
      }
    });
  } else locked(() => { sync(); });
  if (active >= 15000) flush();
  if (el("yield")) el("yield").textContent = brief(state.unclaimed);
  for (const balance of document.querySelectorAll("[data-field-balance]"))
    balance.textContent = fmt(state.unclaimed);
  const supply = document.querySelector("[data-act=routeSupply]"),
    escort = document.querySelector("[data-act=hireEscort]");
  if (supply) supply.disabled = !Game.routeTask(state)?.canSupply;
  if (escort) escort.disabled = !Game.techniqueAvailable(state, "land");
  const delivery = document.querySelector("#modalBody [data-arg$=':deliver']");
  const finishing = modal === "bladeArmorFinal" ? Game.blades.currentArmor(state) : modal === "bladeFinal" ? Game.blades.current(state) : state.weapon;
  if (["final","bladeFinal","bladeArmorFinal"].includes(modal) && delivery && finishing.finalTrial?.key === "yield")
    delivery.disabled = !Breakthrough.canDeliver(
      state,
      Breakthrough.invoice(finishing, Game.price),
    );
}, 1000);
function updateTowerChestNumbers() {
  const counts=Game.towerChestCounts(state),actual=Math.min(counts[towerChestTier]||0,towerBatchSize);
  const owned=el("towerOwned"),quantity=el("towerQuantity"),button=document.querySelector('[data-act="openTowerBatch"]');
  if(owned) owned.textContent="보유 "+fmt(counts[towerChestTier]||0)+"개";
  if(quantity) quantity.textContent="요청 "+fmt(towerBatchSize)+"개 · 실제 "+fmt(actual)+"개"+(towerChestTier>3?" · 현재 탑에서 획득할 수 없습니다":"");
  if(button) {button.textContent=actual+"개 열기";button.disabled=!actual;button.dataset.firstId=state.chests.find(c=>c.source==="tower"&&c.tier===towerChestTier)?.id||"";}
  document.querySelectorAll('[data-tower-tier]').forEach(b=>{const i=Number(b.dataset.towerTier);b.querySelector('small').textContent=fmt(counts[i]||0)+"개"+(i>3?" · 탑 드랍 없음":"");});
}
// The core clocks visible automatic phases; fast mode drains bounded calculation chunks.
let towerTickPending=false;
setInterval(() => {
  if(document.hidden || !ready || storageError || towerTickPending || !state.towerRun || state.towerRun.paused || state.towerRun.mode==="manual" || Date.now()<state.towerRun.nextAt) return;
  towerTickPending=true;
  locked(() => {
    const result=Game.perform(state,"fastTowerStep");
    if(!result.ok) return;
    save();
    if(state.towerRun?.mode === "fast") return;
    if(current()==="tower") {
      if(towerScreen==="chests") updateTowerChestNumbers();
      else if(!document.querySelector(".tower-rules[open]")) render();
    }
    if(current()==="bag") render();
  }).finally(()=>{towerTickPending=false;});
},50);
function animate(now) {
  if (!document.hidden && ready && !storageError) {
    const needle = el("finalNeedle");
    const working = ["bladeArmorFinal","bladeArmorWork"].includes(modal) ? Game.blades.currentArmor(state) : ["bladeFinal","bladeWork"].includes(modal) ? Game.blades.current(state) : state.weapon;
    if (["final","bladeFinal","bladeArmorFinal"].includes(modal) && working.finalTrial?.key === "edge" && needle) {
      needle.frameAt = Date.now();
      needle.style.left =
        Breakthrough.position(working.finalTrial, needle.frameAt) * 100 + "%";
    }
    if (
      ["craft","bladeWork","bladeArmorWork"].includes(modal) &&
      el("bathNeedle") &&
      working.work?.index === 2 &&
      !working.work.ready
    )
      el("bathNeedle").style.left = Swordcraft.needle(working.work, Date.now()) * 100 + "%";
    for (const canvas of document.querySelectorAll("canvas[data-sprite]")) {
      const id = canvas.dataset.sprite,
        im = images[id];
      if (!im?.naturalWidth) continue;
      const equipment = id.startsWith("blade") || id === "cuirass",
        actor = canvas.closest('.watch-actor'),
        delta = now - (actor ? Number(actor.dataset.attackAt ?? -1e6) : animationStart);
      let index = 0;
      if (motionEnabled()) {
        if(canvas.closest('#emberStage[data-timing]') ||
          (canvas.closest('#emberStage[data-ember-result="true"], #emberStage[data-ember-cards]') &&
            now-Number(canvas.dataset.emberStrikeAt ?? -1e6)>=0 &&
            now-Number(canvas.dataset.emberStrikeAt ?? -1e6)<480)) {
          const strikeDelta=now-Number(canvas.dataset.emberStrikeAt ?? -1e6);
          index=strikeDelta>=0&&strikeDelta<480?6+Math.floor(strikeDelta/80):0;
        } else if (equipment)
          index =
            delta >= 0 && delta < 480 ? 6 + Math.floor(delta / 80) : Math.floor(now / 160) % 6;
        else if ((id === "boar" || id === "golem") && (actor ? delta : now - huntStart) < 360)
          index = 4 + (Math.floor((actor ? delta : now - huntStart) / 90) % 4);
        else if (
          id === "sentinel" &&
          ["craft","bladeWork","bladeArmorWork"].includes(modal) &&
          delta >= 0 &&
          delta < 360 &&
          canvas.closest(".craft-scene")
        )
          index = 4 + Math.floor(delta / 90);
        else if (
          modal === "battle" &&
          battle &&
          canvas.closest(".modal-scene") &&
          el("battleEnd")?.hidden
        )
          index = 4 + (Math.floor((now - battle.start) / 90) % 4);
        else index = Math.floor(now / 180) % 4;
      }
      if (canvas.dataset.frame === String(index)) continue;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, 144);
      ctx.drawImage(im, index * canvas.width, 0, canvas.width, 144, 0, 0, canvas.width, 144);
      canvas.dataset.frame = index;
    }
    if (modal === "temper" && el("needle"))
      el("needle").style.left =
        Game.temperPosition(Math.max(0, Date.now() - state.temperStart)) * 100 + "%";
    if (modal === "battle" && battle) drawTowerBattle(battle, now, motionEnabled());
  }
  requestAnimationFrame(animate);
}
window.addEventListener("emberforge-rules-updated", () => {
  if (!ready || storageError) return;
  render();
  if (["daily", "huntWallet", "risk"].includes(modal)) displayModal();
});
el("brandIcon").innerHTML = icon("anvil");
el("coinIcon").innerHTML = icon("coins");
locked(() => {
  state = readState();
  if (!state) { state = newPlayerState(); save(); }
  else if (store.needsMigration) save();
  resumeSaved();
}, true);
requestAnimationFrame(animate);
