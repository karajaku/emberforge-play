"use strict";
const saveKey = SaveStore.keys.current,
  settingsKey = "emberforge.preferences.v1";
const store = SaveStore.create(() => localStorage);
const saveLock = SaveStore.createLock({ get locks() { return navigator.locks; }, get indexedDB() { return window.indexedDB; } });
let state = null, storageError = null, ready = false;
const fieldCraftReview = createFieldCraftReview(Game);
let openTrainingAfterSave = false;
// Synchronous count of act() bodies running inside the save lock; blocks automatic stories.
let actInFlight = 0;
function isOfficialPlay() {
  return location.origin === "https://karajaku.github.io" &&
    ["/emberforge-play/", "/emberforge-play/index.html"].includes(location.pathname);
}
// A local development address starts in the same main adventure as the published game.
function isLocalPlay() { return ["localhost","127.0.0.1","[::1]"].includes(location.hostname); }
function readState() { return store.load({ guardArchived: isOfficialPlay() }); }
function startsInMainAdventure() {
  return store.currentKey === SaveStore.keys.current && (isOfficialPlay() || isLocalPlay());
}
function newPlayerState() {
  if (!startsInMainAdventure()) return Game.freshJourney();
  history.replaceState(null, "", "#world");
  return Game.freshMain();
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
let baseCopyReceipt = null, baseCopyPending = null, baseCopySending = false;
let skillLegacyReturn = false;
const allRoutes = ["forge", "world", "bag", "shop", "growth", ...Object.keys(zones)];
const current = () => {
  const [id, page] = location.hash.slice(1).split("/");
  if (id === "world" && !page) return "forest";
  // The main screen is the adventure (the forest): an unknown or missing place is that screen.
  return allRoutes.includes(id) ? id : "forest";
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
  SkillLoadoutView.saved();
  EquipmentDrawView.saved();
  GearAwakeningView.saved();
  if (baseCopyPending) {
    baseCopyReceipt = baseCopyPending;
    baseCopyPending = null;
  }
  fieldCraftReview.invalidate(state);
  HuntingMapView.fieldGrowthSaved();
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
let restarting = false, newGameResetPending = false, lastLiningPress = -Infinity;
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
  history.replaceState(null, "", (state.mainEntry || state.firstJourney) ? "#world" : "#forge");
  location.reload();
}
function startNewGame() {
  HuntWatch.stop('', false);
  repeatHunting.stop("초기화");
  autoCombat.stop();
  return locked(() => {
    if (modal !== "confirmNewGame") return;
    const startMain = startsInMainAdventure();
    state = Game.resetProgress(state, Date.now(), { startMain });
    newGameResetPending = startMain;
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
  const rack = backup?.bladeForge;
  const worn = rack?.items.find(item => item.id === rack.equipped && !item.firstJourneyEmpty);
  const weapon = backup && Game.recordGearRetired(backup) ? worn : backup?.weapon;
  const weaponNote = weapon ? " · 무기 +" + (weapon.growthLevel ?? weapon.level) : "";
  el("saveBackupInfo").textContent = backup?.firstForest ? "직전 정상본: 첫 여정 · 완료한 가이드 " + backup.firstForest.claimed + "개 · " + fmt(backup.gold) + " G" : backup ? "직전 정상본: " + time(backup._save?.savedAt || backup.last) +
    weaponNote + " · " + fmt(backup.gold) + " G · 환생 " + backup.rebirths + "회" : "복구 가능한 직전 정상본 없음";
  el("saveRetry").hidden = storageError === "future" || storageError === "conflict";
  el("saveRecover").hidden = !backup || storageError === "future" || store.pending || storageError === "conflict";
  // An unreadable wallet cannot safely be replaced with a new first grant.
  el("saveReset").hidden = true;
  el("saveReload").textContent = store.pending ? "미저장 진행을 포기하고 최신 저장 읽기" : "최신 저장 다시 읽기";
  el("saveGuard").hidden = false;
  for (const node of document.querySelectorAll("body > header, body > main, #noticeSlot, #guide-status, #mobileNav, #shade")) node.inert = true;
  el("saveGuardTitle").focus();
}
function resumeSaved() {
  // 2026-12-08: the game opens on the adventure (forest) screen. An address that names a place is kept.
  if (!location.hash) history.replaceState(history.state, "", "#world");
  if (Game.firstJourney.canJoin(state)) {
    state = Game.firstJourney.join(state, Game);
    history.replaceState(null, "", state.firstJourney.claimed>=5 ? "#forge/training" : "#world");
    save("firstForestHandoff");
  }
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
  refreshGuide();
  autoStory();
});
function storageAction(action) {
  if (action === "reload") {
    if (!store.pending || confirm("이 탭의 미저장 진행을 포기하고 기기의 최신 저장을 읽을까요?")) location.reload();
    return;
  }
  if (action === "reset") return;
  if (action === "recover" && !confirm("표시된 직전 정상본으로 복구할까요? " + (Game.foodRetired() ? "" : "비축 식량도 그때의 잔량으로 돌아갑니다. ") + "현재 원본도 별도로 보존합니다.")) return;
  return locked(() => {
    if (!storageError) return; // Ignore already queued recovery/retry double-clicks.
    if (action === "recover") state = store.recover();
    else if (store.pending) {
      save();
      if (newGameResetPending) return reloadNewGame();
    } else {
      newGameResetPending = false;
      state = readState();
      if (!state) { state = newPlayerState(); save(); }
      else if (store.needsMigration) save();
    }
    if (InventoryView.cleanupSending)
      InventoryView.finishCleanup(state,{ok:false,message:"저장에 기록되지 않았습니다. 분해할 장비를 다시 확인하세요."});
    resumeSaved();
  }, true);
}
// The notice is one translucent band over everything else, at 30% of the screen's height (BA1 plan 5.3). It stays on
// <body>, takes no press and moves nothing: no screen, window or scene makes room for it.
const toast = el("toast");
let toastTimer = 0, toastRevision = 0, toastDeadline = 0, toastRemaining = 4500, toastPaused = false;
// A long notice is given time, not a scroll: 4.5 s, then 0.06 s for each character past 30, 10 s at most.
const toastDuration = text => Math.min(10000, 4500 + Math.max(0, [...String(text)].length - 30) * 60);
// A title earned (docs/profile/plan.md §7.2): one line in the notice, no window, the hunt goes on. It waits for a notice
// already up (a destroyed item's, say) and for an open window (the story a first win opens) and is shown once after them.
let titleNotice = "", titleUp = false;
function announceTitles(names) {
  titleNotice = (titleNotice ? titleNotice + ", " : "칭호 획득 · ") + names.join(", ");
  showTitleNotice();
}
function showTitleNotice() {
  if (!titleNotice || titleUp || modal || toast.classList.contains("on")) return;
  titleUp = true;
  notify(titleNotice, "title");
  if (!toast.classList.contains("on")) titleUp = false; // the notice was not put up (an old hunt in progress): it waits
}
function dismissToast() {
  clearTimeout(toastTimer);
  toast.classList.remove("on");
  el("noticeSlot").hidden = true;
  if (titleUp) { titleUp = false; titleNotice = ""; } // the title's line has been read (or closed)
  requestAnimationFrame(showLessonAlert);
  showTitleNotice();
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
  const top = origin.top + defaultTop;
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
  // The rails can move without the screen resizing (a caption that wraps): the guide's hand follows them.
  FirstForestView.placeGuide();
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
  forgeRailObserver = new ResizeObserver(() => { fitNoticeRails(); });
  for (const node of document.querySelectorAll('#screen > .forge-layout .stage-side, #screen > .forge-layout .caption')) forgeRailObserver.observe(node);
  fitNoticeRails();
}
window.addEventListener('resize', fitNoticeRails);
// A screen, window or scene drawn again leaves the notice where it is; only the windows that never show one end it.
function syncToast() {
  if (!toast.classList.contains("on")) return;
  if (!el("shade").hidden && (modal.startsWith("blade") || modal.startsWith("soul:") ||
      modal.startsWith("outfit:") || modal.startsWith("inventory-") || modal === "storyScene" || ProfileView.owns(modal))) {
    titleUp = false; // a title's line covered by a window is shown again when the window closes
    dismissToast(); return;
  }
  scheduleToastDismissal();
}
function scheduleToastDismissal() {
  clearTimeout(toastTimer);
  if (!toast.classList.contains("on")) return;
  const revision = toastRevision;
  // The notice takes no pointer, so only keyboard focus inside it (its close button) holds the clock.
  if (toast.matches(":focus-within")) {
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
toast.addEventListener("focusin", scheduleToastDismissal);
toast.addEventListener("focusout", () => requestAnimationFrame(scheduleToastDismissal));
toast.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); dismissToast(); }
});
function notify(msg, kind = "info", forgeItem = false, title = "") {
  if (HuntWatch.active && current() === 'forest' && !modal) return;
  if (!msg) return;
  // A profile window shows a refused command's message in its own line; no notice is laid over the sheet.
  if (ProfileView.owns(modal) && !el("shade").hidden && ProfileView.status(msg)) { dismissToast(); return; }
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
  if (titleUp && msg !== titleNotice) titleUp = false; // another notice takes the line: the title follows it
  const titles = { "forge-success": "강화 성공", "forge-hold": "강화 유지",
    "forge-drop": "강화 하락", "forge-destroy": "장비 파괴", "forge-promotion": "검 승급", loss: "주의", win: "획득 · 완료" };
  clearTimeout(toastTimer);
  toastRevision++;
  const heading = title || titles[kind] || "";
  toastRemaining = toastDuration(heading + msg);
  toastDeadline = performance.now() + toastRemaining;
  toastPaused = false;
  el("noticeTitle").textContent = heading;
  el("noticeMessage").textContent = msg;
  toast.className = "on " + kind + (forgeItem ? " forge-item-notice" : "");
  el("noticeSlot").hidden = false;
  syncToast();
}
// `layered`: the sound joins the ones still playing instead of ending them (two strikes of one instant).
function sound(kind, delay = 0, layered = false) {
  if (prefs.sound && !document.hidden) GameSound.play(kind, delay, layered);
}
function syncMusic() {
  if (!state) return;
  const options = { enabled: prefs.music, volume: prefs.musicVolume, hidden: document.hidden };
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
function testMenuAvailable() { return isOfficialPlay() || isLocalPlay(); }
let testAttackReduced = false;
function testAttackAvailable() {
  return testMenuAvailable() && !location.pathname.startsWith("/mole-game/");
}
function act(action, arg = "", pressedAt, automaticGuard, repeatGuard, expectedSoul, expectedOutfit) {
  if (action === "testGrantEmbers" && !emberTestMode && (modal !== "testMenu" || !testMenuAvailable())) return;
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
        refreshGuide();
        autoStory(true);
      }
    }
  });
  function perform() {
    if (action === "firstJourneyNotice" && (Game.firstJourney.notice(state) !== arg || !FirstForestView.noticeReady(arg))) return;
    if (action === "firstJourneyTrain" && !FirstForestView.drillReady()) return;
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
    const work = action === "affixUse" || action === "affixChoose";
    const firstCraft = work && state.mainEntry && !Game.mainCraftGuide.history(state).engraved;
    const affixDisplayLabel=action==="affixUse" ? Game.affixList(state).find(x=>x.id===arg.id)?.label : "";
    if (action === "mapStep" && testAttackReduced) arg = { ...arg, testAttackReduced: true };
    const result = Game.perform(state, action, arg, undefined, undefined, pressedAt);
    if(action==="affixUse" && result.ok){result.displayLabel=affixDisplayLabel;dismissToast();}
    if(action === "openTowerBatch") {
      towerSceneError=result.ok ? "" : result.message;
      dismissToast();
      if(!result.ok) { render(); return; }
    }
    EmberView.observe(state,result);
    if (action === "essenceCraft" && result.ok) {
      dismissToast();
      AffixView.result(result,{id:arg.id,n:3});
      modal = "affix:result";
    }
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
    if (result.ok && (action === "mapBoss" || action === "mapStage" || action === "mapRetreat")) fieldCraftReview.clear();
    if (firstCraft) fieldCraftReview.arm(state, result);
    if (action === "mapStep" && fieldCraftReview.observe(state, beforeMap, result, performance.now()))
      setTimeout(refreshGuide, fieldCraftReview.duration + 10);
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
    const forgeAction = destroyed || action === "forgeItemEnhance" || forgeWornItem || ActModalRules.forgeStrikes.includes(action);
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
    // Which window follows this action: one ordered table (act-modal-rules.js). New actions add a row there.
    const routed = ActModalRules.next({
      action, equivalent, armorAction, arg, ok: result.ok, battle: result.battle, repeatGuard,
      forgeItemAction, sourceInventoryMenu, forgeOutfitSlot, finalKey, finalTrial: finalKey && workWeapon.finalTrial,
      transferTargets: target => Game.endgame.transferTargets(state, target),
    }, modal);
    modal = routed.modal;
    const inventoryAction = routed.inventoryAction;
    if (routed.selectMaster) HuntWatch.selectMaster();
    if (routed.towerScreen) towerScreen = routed.towerScreen;
    if (routed.battle) battle = { ...result.battle, start: performance.now(), message: result.message };
    // The forest scene shows its own strikes event by event and is not redrawn for them (hand-over §7.2 M1-a).
    const stagedHit = HuntWatch.present(beforeHuntHealth, action, result);
    if(stagedHit && result.ok && (result.mapPickups?.length || !state.hunt))HuntingMapView.refreshFieldBag();
    if (!stagedHit) {
      // A map step redraws several times a second: the chip reads its number again only when the level moved (plan §8.1).
      mapStepRedraw = action === "mapStep";
      try { render(); } finally { mapStepRedraw = false; }
      if (modal) {
        // Keep the receipt, keyboard focus and expanded comparisons stable between automatic turns.
        // RL2 §R2-5: the map keeps running behind a rail detail; its steps do not redraw the detail.
        const mapBehindDetail = action.startsWith("map") && HuntingMapView.railDetail(modal);
        if (modal !== "firstJourneyNotice" &&
            (!(automaticGuard || repeatGuard) || !HuntLootView.isReader(modal)) && !mapBehindDetail) displayModal();
        if (result.ok && ["affixUse","affixReroll","affixChoose","essenceCraft"].includes(action)) EmberScene.focus();
        if (action === "guard" && (modal === "forgeGuards" || modal === "guards")) {
          el("modalBody").querySelector('[data-act="guard"][data-arg="' + arg + '"]')?.focus({preventScroll:true});
        }
        if (action === "testGrantEmbers" && modal === "testMenu") {
          el("modalBody").querySelector('[data-act="testGrantEmbers"]')?.focus({preventScroll:true});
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
    // A drill's reward taken on the forest's card is the same: its notice would still stand over the next drill's button.
    const journeyReceipt = result.ok && (action === "firstJourneyTrain" || action === "firstJourneyClaim" ||
      (["firstJourneyGuide","firstJourneyOpen"].includes(action) && !!Game.firstJourney.notice(state)));
    // The profile sheet shows a name, title or picture that was set: no notice repeats it.
    const profileReceipt = result.ok && ProfileView.owns(modal) && action.startsWith("profile");
    if (!repeatGuard && (!["affixUse","affixChoose","affixReroll","essenceCraft"].includes(action) || !result.ok) && action !== "temperStart" && !sceneReceipt && !journeyReceipt && !profileReceipt && !(result.ok && ["openChest", "openTowerChests"].includes(action)) && !result.battle && !result.impact && result.message)
    {
      // The rule's log line ends with the result's name; the notice titles it and says what is gone and what is worn now.
      const text = !destroyed ? result.message : result.message.replace(/ · 강화 파괴$/, "") +
        (result.fate === "emptied" ? " · " + ForgeItemView.slotName(result.slot) + " 칸 비움" : "");
      notify(text + (guardDepleted ? " · 장착 가호 소진으로 연속 강화 종료" : shortOfGold ? " · 골드 부족으로 연속 강화 종료" : ""), result.promotion ? "forge-promotion" : forgeOutcome ? "forge-" + forgeOutcome : result.ok ? result.kind : "loss", forgeItemAction, destroyed ? "강화 파괴" : "");
    }
    if (result.titles?.length) announceTitles(result.titles);
    if (result.ok && action !== "temperStart") {
      const stage = document.querySelector("#screen .scene");
      const chest = ["openChest", "openTowerChests"].includes(action);
      const reward = ["collect", "daily", "order", "sell", "market", "reward"].includes(action);
      const ascension = (["rebirth", "imprint", "fuse", "polish"].includes(action) || (action === "shop" && Number(arg) === 3) || (action === "finalMove" && state.weapon.level === 20)) && result.kind === "win";
      const animate = motionEnabled();
      if (forgeAction || result.promotion) {
        const level = actionLevel();
        const promotedTo = result.promotion?.to;
        const label = promotedTo ? ItemDisplay.promotion(promotedTo) + " 완료" : action === "temper" ? (state.heat === 5 ? "정밀 타격" : "담금질 완료") :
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
// Growth lessons open a destination only when the player can use its first action.
// Hash changes, restored tabs and in-game links all go through this same mapping.
function lessonRoute(id, step) {
  if (!step) return id;
  if (step>=2 && (id==="bag" || id==="bag/gear")) return "bag/gear";
  if (step>=8 && id==="forge/training") return id;
  if (step>=6 && id==="forge") return step>=8 ? "forge/training" : "forge";
  return "world";
}
function growthLesson() {
  return Game.firstJourney.growing(state) ? Game.firstJourney.guide(state).step : 0;
}
function nav(id) {
  id = lessonRoute(id, growthLesson());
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
function renderMobileNav(parent, step) {
  const menu = el("mobileNav");
  if (!menu.firstElementChild) {
    menu.innerHTML = navItems.map(([key, label, art]) =>
      '<button type="button" class="navitem" data-nav="' + key + '">' + controlArt(art) + label + '</button>').join("");
  }
  const daily = dailyAvailable(state);
  // GT1 (docs/growth-tab/plan.md §5.1): `성장` opens and closes the growth panel instead of going to a screen, and
  // while the panel is drawn the middle cell (`모험`) is `닫기`. Cells are found by name (data-nav), never by place.
  const gate = Game.fieldGrowth.gate(state), open = HuntingMapView.growthPanel.open;
  navGrowthOpen = open;
  // Keep the buttons connected while combat redraws, including during a native press.
  navItems.forEach(([key, label], index) => {
    const button = menu.children[index];
    const growth = key === "growth", closing = key === "world" && open;
    const active = growth ? open || parent === key : parent === key && !closing;
    const route = key === "shop" ? ShopView.tabTarget() : key;
    button.disabled = (!!step && key !== "world" && lessonRoute(key,step) === "world") || (growth && gate.reason === "journey");
    const alert = step ? null : key === "shop" && daily ? "상점 · 오늘의 보급품 받을 수 있음" : closing ? "닫기" : null;
    button.classList.toggle("active", active);
    if (active && !(growth && parent !== key)) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    const word = closing ? "닫기" : label;
    if (button.lastChild.data !== word) button.lastChild.data = word;
    if (growth) {
      button.setAttribute("aria-expanded", String(open));
      button.setAttribute("aria-controls", "growthPanel");
      // A hunt the panel does not serve (the older map rules): the cell is dimmed and says why when pressed.
      const dim = gate.reason === "legacy";
      button.toggleAttribute("data-nav-dim", dim);
      if (dim) button.setAttribute("aria-disabled", "true"); else button.removeAttribute("aria-disabled");
    } else if (closing) {
      delete button.dataset.go;
      button.dataset.navClose = "";
    } else {
      delete button.dataset.navClose;
      if (button.dataset.go !== route) button.dataset.go = route;
    }
    button.toggleAttribute("data-alert", !!alert && !closing);
    if (alert) button.setAttribute("aria-label", alert);
    else button.removeAttribute("aria-label");
  });
}
let navGrowthOpen = false;
// GT1 §4.3: the bottom menu's `성장`. Closed → open (from another screen: to the adventure, opening there); open → close.
function pressGrowthTab() {
  if (!state || modal === "firstJourneyNotice") return;
  const gate = Game.fieldGrowth.gate(state);
  if (!gate.ok) {
    if (gate.reason === "legacy") notify("이 사냥에서는 성장을 열 수 없습니다.");
    return;
  }
  if (HuntingMapView.growthPanel.open) return void HuntingMapView.closeGrowthPanel();
  const here = current() === "forest" && phonePage("forest") === "hunt";
  if (here && modal) closeModal(false);
  // A guide that speaks of training or enhancing opens its own tab and piece (plan §6.3); else the last one used.
  if (!HuntingMapView.openGrowthPanel(FirstForestView.growthAsk() || {}) || here) return;
  nav("world");
}

// A control taken out of the page between pointerdown and pointerup loses the browser's click, even when the same
// element is put back (the forest hunt redraws its map about five times a second, and 8 of 10 mouse presses on the
// boss gate were lost, 2026-12-09). So a redraw keeps the control being pressed, and the boxes around it, in the page
// and draws everything else anew around them. The kept control takes its new attributes (disabled included) and its
// new words in place; only insides of another shape are put in anew, which can still lose that one click.
let pressedControl = null;
const pressableControl = "button,a[href],summary,[role=button],[data-act],[data-map-action],[data-go],[data-open]";
// The naming attributes. Buttons that share them (a level-up's three picks, a discovery's finds) are told apart by
// the rest of their data-* attributes.
const controlIdentity = ["id", "name", "data-act", "data-arg", "data-map-action", "data-go", "data-open", "data-field-bag", "data-pref"];
// Hosts that code fills after the redraw (the hunt's bag): a control in one that the new content does not have keeps
// its host, with what code put in it.
const filledHost = "[data-field-bag-dock-host],[data-field-bag-reader-host]";
document.addEventListener("pointerdown", event => {
  pressedControl = event.isPrimary && event.target.closest?.(pressableControl) || null;
}, true);
for (const type of ["pointerup", "pointercancel"])
  document.addEventListener(type, event => {
    if (!event.isPrimary) return;
    // The click (and a touch's tap) follows the release: the control is let go only after it.
    const released = pressedControl;
    setTimeout(() => { if (pressedControl === released) pressedControl = null; }, 150);
  }, true);
addEventListener("blur", () => { pressedControl = null; });

// A finger lifted on a control of the hunt scene that the phone did not turn into a click is pressed once by hand
// (2026-12-09: on a phone the guide's reward and the boss gate took several taps, while every emulated tap landed;
// mobile browsers may drop the click of a tap when the page changes around it, and the hunt redraws about five times a
// second). Any click in that time means the tap was heard, so nothing is pressed twice; a real click that still comes
// late (a phone may hold it while it watches the page change) is swallowed once, for a second after the hand press.
const tapFallbackMs = 350, lateClickMs = 1000;
let tapFallback = null, tapPressed = null;
document.addEventListener("pointerup", event => {
  if (event.pointerType !== "touch" || !event.isPrimary) return;
  const control = pressedControl;
  if (!control?.isConnected || !control.closest(".hunt-map")) return;
  const box = control.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return;
  const pending = tapFallback = { control, heard: false };
  setTimeout(() => {
    if (tapFallback !== pending) return;
    tapFallback = null;
    if (pending.heard) return;
    const target = control.isConnected ? control : pressedCounterpart(control, document);
    if (!target || target.disabled || target.getAttribute("aria-disabled") === "true") return;
    const guideCard = target.matches('button[data-act="guideRewardClaim"]') ? target.closest(".journey-guide") : null;
    tapPressed = { control, target, guideCard, until: performance.now() + lateClickMs };
    target.click();
  }, tapFallbackMs);
}, true);
// On window, so that no handler registered before this one can hide a click from it.
addEventListener("click", event => {
  if (tapFallback) tapFallback.heard = true;
  const late = tapPressed;
  if (!late || !event.isTrusted || event.detail === 0) return;
  tapPressed = null;
  if (performance.now() > late.until) return;
  const hit = event.target.closest?.(pressableControl);
  // A delayed click can land on the next guide's button, now in the same card.
  const sameCard = hit && late.guideCard?.contains(hit);
  if (hit && (sameCard || hit === late.control || hit === late.target || hit === pressedCounterpart(late.control, document))) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
// A new touch is a new tap: its click is the player's, not the late one.
addEventListener("pointerdown", event => {
  if (tapFallback) tapFallback.heard = true;
  if (event.pointerType === "touch") tapPressed = null;
}, true);

// The pressed control's one counterpart in the new content: same tag and the same naming attributes (at least one),
// then, among several, the one whose data-* attributes are all the same.
function pressedCounterpart(control, content) {
  const names = [...controlIdentity, ...control.getAttributeNames().filter(name => name.endsWith("-host"))];
  if (!names.some(name => control.hasAttribute(name))) return null;
  let found = Array.from(content.querySelectorAll(control.tagName)).filter(node =>
    names.every(name => node.getAttribute(name) === control.getAttribute(name)));
  if (found.length > 1) {
    const data = control.getAttributeNames().filter(name => name.startsWith("data-"));
    found = found.filter(node => data.every(name => node.getAttribute(name) === control.getAttribute(name)));
  }
  return found.length === 1 ? found[0] : null;
}

// Puts html into host. While a control in host is pressed and the new content has it too, the control and its
// ancestors up to host stay in the page; returns true when it could do that.
function keepPressedControl(host, html) {
  const control = pressedControl;
  if (!control?.isConnected || control === host || !host.contains(control)) return false;
  const template = document.createElement("template");
  template.innerHTML = html;
  let anchor = control, fresh = pressedCounterpart(control, template.content);
  if (!fresh) {
    anchor = control.parentNode?.closest(filledHost);
    if (!anchor || !host.contains(anchor)) return false;
    fresh = pressedCounterpart(anchor, template.content);
    if (!fresh) return false;
  }
  const chain = (node, top) => {
    const list = [];
    for (let at = node; at && at !== top; at = at.parentNode) list.unshift(at);
    return list;
  };
  const olds = chain(anchor, host), news = chain(fresh, template.content);
  if (olds[0]?.parentNode !== host || olds.length !== news.length ||
      olds.some((node, i) => node.tagName !== news[i].tagName)) return false;
  let oldBox = host, newBox = template.content;
  olds.forEach((keep, i) => {
    const next = news[i], kids = Array.from(newBox.childNodes), at = kids.indexOf(next);
    for (const child of Array.from(oldBox.childNodes)) if (child !== keep) child.remove();
    keep.before(...kids.slice(0, at));
    keep.after(...kids.slice(at + 1));
    syncAttributes(keep, next);
    oldBox = keep; newBox = next;
  });
  // A kept host keeps what code put in it; that code brings it up to date after the redraw.
  if (anchor === control) syncInsides(control, fresh);
  return true;
}

function syncAttributes(keep, next) {
  for (const name of keep.getAttributeNames()) if (!next.hasAttribute(name)) keep.removeAttribute(name);
  for (const { name, value } of next.attributes) if (keep.getAttribute(name) !== value) keep.setAttribute(name, value);
}

// Brings the pressed control's insides up to date without taking out the node under the pointer.
function syncInsides(keep, next) {
  const olds = Array.from(keep.childNodes), news = Array.from(next.childNodes);
  if (olds.length !== news.length || olds.some((node, i) => node.nodeType !== news[i].nodeType || node.nodeName !== news[i].nodeName)) {
    if (keep.innerHTML !== next.innerHTML) keep.replaceChildren(...news);
    return;
  }
  olds.forEach((node, i) => {
    if (node.nodeType === Node.ELEMENT_NODE) { syncAttributes(node, news[i]); syncInsides(node, news[i]); }
    else if (node.nodeValue !== news[i].nodeValue) node.nodeValue = news[i].nodeValue;
  });
}

function swapContent(host, html) {
  if (!keepPressedControl(host, html)) host.innerHTML = html;
}

function renderScreen(screen, view) {
  if (keepPressedControl(screen, view)) return;
  const map = screen.firstElementChild;
  const card = !modal && map?.matches(".hunt-map") ?
    map.querySelector(":scope > .journey-guide") : null;
  const reward = card?.querySelector("button[data-act=guideRewardClaim],button[data-act=firstJourneyGuide],button[data-act=firstJourneyClaim],button[data-act=firstJourneyOpen]");
  const mainClaim = reward?.dataset.act === "guideRewardClaim";
  const nextReward = reward && !mainClaim && Game.firstJourney.guide(state);
  const sameJourneyReward = (nextReward?.claimable || nextReward?.kind === "open") &&
    reward.dataset.arg === String(nextReward.arg ?? nextReward.step);
  if (mainClaim || sameJourneyReward) {
    const template = document.createElement("template");
    template.innerHTML = view;
    const next = template.content.firstChild;
    if (next?.matches?.(".hunt-map:not([data-sheet-mode],[data-level-mode],[data-discovery-mode])") &&
        !next.nextSibling && !map.nextSibling && !next.querySelector(".hm-details") &&
        map.dataset.stageTier === next.dataset.stageTier &&
        (mainClaim || (map.hasAttribute("data-journey-map") && next.hasAttribute("data-journey-map") &&
          map.dataset.pathRun === next.dataset.pathRun))) {
      // Detaching the card between pointerdown and pointerup can cancel the browser's click.
      // The guide mount after this redraw refreshes the button if the active guide changed.
      syncAttributes(map, next);
      for (const child of Array.from(map.childNodes)) {
        if (child !== card) child.remove();
      }
      map.prepend(...next.childNodes);
      return;
    }
  }
  screen.innerHTML = view;
}

let mapStepRedraw = false;
// Header gold: under 360px a million or more takes the chip's short form (docs/profile/plan.md §8.1).
// Diamonds stand beside it from the first claim on (a save with the diamond ledger), even at 0 (docs/diamond-draw/plan.md §9.1).
// A save without the ledger has neither the word nor the picture in the header.
const drawGold = () => {
  el("gold").textContent = ProfileView.gold(state.gold, document.documentElement.clientWidth, brief);
  const gems = Game.diamond.status(state), slot = el("diamondWallet");
  if (slot.hidden === gems.owned) {
    slot.hidden = !gems.owned;
    slot.title = gems.owned ? "보유 다이아" : "";
    slot.innerHTML = gems.owned ? '<img src="assets/draw/diamond-20.png" width="20" height="20" alt="다이아"><b></b>' : "";
  }
  if (gems.owned) slot.lastChild.textContent = ProfileView.gold(gems.balance, document.documentElement.clientWidth, brief);
};
function render() {
  if (!state) return;
  const towerTrayScroll=document.querySelector(".tower-chest-tray")?.scrollLeft || 0;
  const towerActive=document.activeElement?.closest(".tower-play-scene button");
  const towerFocusKey=towerActive && ["act","towerModeChoice","towerTier","towerBatch","towerScreen","tower"].find(key=>towerActive.dataset[key]!==undefined);
  const towerFocusValue=towerFocusKey && towerActive.dataset[towerFocusKey];
  const towerRulesOpen=!!document.querySelector(".tower-rules[open]");
  // ST1: the board page left the adventure tab; its old address opens the shop (plan §8).
  if (location.hash === "#world/board") history.replaceState(history.state, "", "#shop");
  if (Game.recordGearRetired(state)) {
    const [route, page] = location.hash.slice(1).split("/");
    if (route === "forge" && page === "craft") history.replaceState(history.state, "", "#forge");
    if (route === "altar") history.replaceState(history.state, "", "#bag/relics");
  }
  const step = growthLesson();
  const destination = lessonRoute(location.hash.slice(1), step);
  if (step && destination !== location.hash.slice(1)) history.replaceState(history.state, "", "#"+destination);
  if (step) document.body.dataset.growthStep = step;
  else delete document.body.dataset.growthStep;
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
  const forgeCraftTab = id === "forge" && Game.recordGearRetired(state) &&
    el("pageNav").querySelector('[data-go="forge/craft"]');
  if (forgeCraftTab) {
    delete forgeCraftTab.dataset.go;
    const item = gear === "armor" ? Game.blades.currentArmor(state) : Game.blades.current(state);
    forgeCraftTab.dataset.open = "affix:item:" + item.id;
  }
  if (step || InventoryView.cleanupActive) el("pageNav").hidden = true;
  renderMobileNav(parent,step);
  drawGold();
  ProfileView.sync(state, mapStepRedraw);
  el("profileChip").disabled = !!step;
  const wallet = Game.huntingStatus(state);
  el("huntTickets").textContent = brief(wallet.free + wallet.purchased);
  const titles = {
    forge: ["대장간", "BLACKSMITH"],
    world: ["모험 지도", "WORLD MAP"],
    bag: [InventoryView.cleanupActive ? InventoryView.cleanupTitle() : "보관함", "INVENTORY"],
    shop: ["상점", "SHOP"],
    growth: ["성장 기록", "PROGRESSION"],
  };
  const [title, en] = titles[id] || zones[id];
  el("title").innerHTML = step ? "" :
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
    "</div>" + (id === "bag" ? InventoryView.cleanupTabs() : "") + "</div>";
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
        metric("배치한 검", (Game.recordGearRetired(state)
          ? state.field.filter(item => !Game.isJourneyGear(state, item)).length + Game.endgame.info(state).deployed.length
          : state.field.length) + "자루"),
      );
  const screen = el("screen");
  const huntButtonFocused = document.activeElement?.matches(".watch-start");
  const mapActionFocus = document.activeElement?.dataset.mapAction;
  const mapDiscoverySlot = document.activeElement?.dataset.discoverySlot;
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
  // The panel can close inside this draw (the hero fell): the bottom menu follows in the same draw.
  if (HuntingMapView.growthPanel.open !== navGrowthOpen) renderMobileNav(parent, step);
  // Food is the old hunt screen's entry cost only (plan §3.4): its wallet shows while that screen stands.
  document.querySelector(".ticket-wallet").hidden = Game.foodRetired() || !screen.querySelector(".watch-ground");
  if (id !== "forest") FirstForestView.mountGuide(state,id);
  EmberView.afterRender();
  bindOutfitQuotes(screen);
  // OB1 §5.3: fill apprentice.seen once and record the chapter-1 stage-2 entry; persist only when it changed.
  if (ready && !storageError && Apprentice.ensureSeen(state)) save();
  GameUI.shell();
  observeNoticeRails();
  syncToast();
  showLessonAlert();
  autoStory();
  bindForgeRequests(screen);
  syncJourneyNotice();
  syncMusic();
}
const preparedAfterFall = new Set();
// Where food can still be spent: a saved old hunt, or the boss retry that opens after stage 60.
// BC1 (plan-boss.md §8): the new hunt rules use no food, so nothing on screen offers or counts it.
const foodInUse = s => !Game.foodRetired() && (!!s.hunt || Game.blades.state(s).cleared >= 60);

// What the screen knows and the guide's reading needs (web/apprentice.js choose and card). null while the save is
// not ready: no card and no hand then.
let mainCraftSelection = "";
function noteMainCraftSelection(id) {
  if (!state?.mainEntry || !id) return;
  mainCraftSelection = id;
  if (!Game.mainCraftGuide?.history(state).spacing) {
    refreshGuide();
    return;
  }
  void locked(() => {
    if (Game.mainCraftGuide.select(state, id)) save();
    refreshGuide();
  });
}

function lessonContext() {
  if (!ready || storageError || !state) return null;
  const forest = current() === "forest" && phonePage("forest") === "hunt";
  const firstFall = state.mapHunt?.firstFall?.run;
  const afterRescue = !!(forest && !state.mapHunt?.run && firstFall && state.mapHunt?.last?.id === firstFall && !preparedAfterFall.has(firstFall));
  const fight = forest && document.querySelector("#screen .hunt-map");
  const cleanField = !!fight && !modal && !HuntingMapView.fieldGrowthOpen &&
    !fight.matches("[data-sheet-mode],[data-level-mode],[data-discovery-mode],[data-field-bag-open=true]") &&
    !fight.querySelector(".hm-details,[data-defeat-guide]") && !Game.mapGauge(state)?.open;
  return { forest, afterRescue, otherGearClear:cleanField, auto: state.apprentice?.auto !== false,
    craftReview:fieldCraftReview.read(state, cleanField, performance.now()),
    craftItem:current() === "forge" ? mainCraftSelection : "" };
}
// The legacy menu summarizes the old chapter; the main journey uses its forest guide.
function lessonMenuTarget() {
  return Apprentice.target(state, Date.now(), lessonContext() || {});
}
// Draws the guide again where the screen changed without a full render (a window, a notice, a held press).
function refreshGuide() {
  if (!ready || storageError || !state) return;
  FirstForestView.mountGuide(state, current());
}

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
  const automatic = state.apprentice.auto !== false;
  const toggle = lessonButton("auto", automatic ? "자동 안내 끄기" : "자동 안내 켜기");
  if (state.mainEntry) {
    const hint = automatic ? "모험에서 현재 가이드를 확인하세요." : "자동 안내를 켜면 모험에 가이드가 표시됩니다.";
    return ["튜토리얼", desc(hint) + toggle];
  }
  const tip = lessonMenuTarget();
  const progress = Apprentice.progress(state);
  const done = Apprentice.completed(state);
  const chapter = Apprentice.chapters[0];
  const verb = tip ? (current() === "forest" ? tip.verbHunt : tip.verb) : "";
  return [
    "튜토리얼",
    (tip ? row("지금 할 일 · " + verb, tip.text, "") : "") +
    desc(automatic ? "게임 화면에서 현재 목표의 조작을 표시합니다." : "자동 목표 표시를 껐습니다. 여기서 현재 목표를 읽을 수 있습니다.") +
    toggle +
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
  const content=modalDataContent();
  if(current()==="bag"){
    const detail=ForgeItemView.awakeningDetail(state,modal,content);
    return ForgeItemView.copyDetail(state,modal,detail,baseCopyReceipt?.key===modal?baseCopyReceipt.message:"");
  }
  return ForgeItemView.detail(state,modal,content);
}
async function exchangeBaseCopy(button) {
  const key=modal, id=ForgeItemView.copyDetailId(key);
  if(current()!=="bag" || !id || baseCopySending)return;
  baseCopySending=true;
  button.disabled=true;
  const token=button.dataset.baseCopyToken;
  try {
    await locked(()=>{
      if(current()!=="bag" || modal!==key)return;
      const result=Game.perform(state,"baseCopyExchange",{id,token});
      if(result.ok){
        baseCopyPending={key,message:result.message};
        try { save(); }
        catch(error) { if(!store.pending)baseCopyPending=null; throw error; }
      }else baseCopyReceipt={key,message:result.message};
      render();
      displayModal();
      el("modalBody").querySelector("[data-base-copy-result]")?.focus();
    });
  } finally {
    button.disabled=false;
    baseCopySending=false;
  }
}
// The lock of one piece, from its detail or from the forge's own place (docs/salvage-awakening/plan.md §5.5). The window stays open.
function toggleGearLock(button) {
  const key = modal, {gearLock:id} = button.dataset, on = button.getAttribute("aria-pressed") !== "true";
  button.disabled = true;
  return locked(() => {
    if (modal !== key) return;
    const result = Game.perform(state,"gearLock",{id,on});
    if (result.ok) save();
    render();
    if (modal) displayModal();
    if (!result.ok) notify(result.message);
    document.querySelector(modal ? "#modalBody [data-gear-lock]" : "#screen .forge-strike")?.focus({preventScroll:true});
  }).finally(() => { button.disabled = false; });
}
function modalDataContent() {
  const s = state;
  if (modal === "firstJourneyNotice")
    return ["첫 여정 안내",FirstForestView.journeyNotice(Game.firstJourney.notice(s))];
  if (modal.startsWith("forgeItem:")) return ForgeItemView.modalContent(modal);
  if (modal.startsWith("outfit:")) return OutfitView.modal(s, modal);
  if (modal.startsWith("soul:")) return SoulView.modal(s, modal);
  if (ProfileView.owns(modal)) return ProfileView.modal(s, modal, HuntingMapView.sheetTier());
  if (modal === "huntLoot") return HuntLootView.detailView(s);
  if (modal === "firstGearCompare") return HuntWatch.compareLoot(s);
  if (modal.startsWith("blade")) return BladeView.modal(s, modal);
  if (!archiveBlade && modal === "help") return BladeView.modal(s, "bladeGuide");
  if (modal.startsWith("inventory-")) return InventoryView.menu(s, modal.slice("inventory-".length));
  if (modal === "bagFilter") return InventoryView.filterSheet();
  if (modal.startsWith("bagCompare:")) return InventoryView.cleanupDetail(s,modal.slice("bagCompare:".length));
  if (modal === "storyScene") return storyPage();
  if (modal === "storyBook") return storyBook(s);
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
          (Game.recordGearRetired(s) ? "" : swordJournal(s) + (s.previousSwordRecord ? swordJournal(s, s.previousSwordRecord) : "") +
            (Game.canAdoptSword(s) ? desc("이전 검이 사라졌습니다. 장착한 검으로 새 여정을 시작할 수 있습니다.") +
              btn("adoptSword", "현재 검의 기록 시작", "", "action") : "")) + section("최근 활동") +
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
    case "testMenu":
      return [
        "테스트",
        desc("현재 저장에 불씨 10종을 각각 10개 추가합니다.") +
          btn("testGrantEmbers", "불씨 10개씩 지급") +
          (testAttackAvailable() ? row(
            "숲 사냥 공격력",
            (testAttackReduced ? "현재 10%" : "현재 100%") +
              "<br>스테이지 사냥·보스에 적용<br>새로고침하면 100%로 복구",
            '<button type="button" class="action" data-test-attack>' +
              (testAttackReduced ? "100%로 복구" : "10%로 전환") + '</button>',
          ) : ""),
      ];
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
          (growthLesson() ? "" : '<div class="settings-links">' + openBtn("daily", icon("gift") + "오늘의 출석 보상") +
          openBtn("lessons", icon("hammer") + "대장장이 수업 · 튜토리얼") +
          openBtn("help", icon("book-open") + "플레이 안내") + "</div>") +
          row("게임 진행", "새 게임으로 돌아갑니다.", openBtn("confirmNewGame", "처음부터 시작", "action danger")),
      ];
    case "confirmNewGame": {
      const purchased = Game.huntingStatus(state).purchased;
      return [
        "처음부터 시작할까요?",
        desc("장비, 골드, 재료, 환생과 이야기 기록을 초기화합니다." + (Game.foodRetired() ? "" : " 기본 비축 식량은 " +
          Game.hunting.initial + "개로 돌아갑니다." +
          (purchased ? " 구매 식량 " + fmt(purchased) + "개는 유지됩니다." : ""))) +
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
            "③ 기록 중인 검은 세 제작 공정을 마친 뒤 +20에서 승급 II, +200에서 승급 III, +1,000에서 승급 IV에 오릅니다. +20 보조 검은 환생 의식에 쓸 수 있습니다.",
          ) +
          desc("④ 도전의 탑에서는 무기의 공격력과 방어구의 체력이 모두 적용됩니다.") +
          "</div>",
      ];
    case "daily": {
      const claimed = !dailyAvailable(s);
      return [
        "오늘의 출석 보상",
        '<p class="desc" data-attendance-day="' + Game.day(Date.now()) + '">오늘 ' + Game.day(Date.now()) + " · 한국 시간(KST) 자정 갱신 · 로컬 기기 시각 기준</p>" +
          // Food is spent only on the old hunt screen (the boss retry after stage 60, a saved old hunt): its row shows there.
          (foodInUse(s) ? row("비축 식량 +" + Game.hunting.daily + "개", "출석 식량은 " + Game.hunting.cap + "개를 넘겨 보유할 수 있습니다.", '<img class="hunt-food-icon" src="assets/hunt-food.png" alt="">') : "") +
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
        (!Game.canExploreMine(s) ? line("입장", Game.mineEntryRequirement(s)) : "") +
        btn("autoMine", "자동 탐사 시작", "", "primary", !max || !Game.canExploreMine(s) || !!s.dive || !!s.autoMine)];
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
      if (Game.isJourneyGear(s, s.weapon)) return ["초월 합성", desc("초월에 사용할 승급 IV 보조 검을 장착하세요. 기록 중인 검은 대장간에서 계속 벼릴 수 있습니다.") +
        go("bag/stored", "보관 무기 보기", "primary")];
      const i = Math.max(0, Math.min(4, s.weapon.level - 20));
      return [
        "초월 합성",
        desc(
          "같은 단계 승급 IV 무기 두 자루가 필요합니다. 실패 시 15% 확률로 보관함의 보조 무기가 파괴됩니다.",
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
  if (modal === "skillDraw") {
    EmberScene.hide();
    SkillLoadoutView.hide();
    EquipmentDrawView.hide();
    GearAwakeningView.hide();
    el("shade").hidden = true;
    SkillDrawView.display(state);
    document.body.style.overflow = "hidden";
    refreshGuide();
    syncMusic();
    return;
  }
  SkillDrawView.hide();
  if (GearAwakeningView.routeId(modal)) {
    EmberScene.hide();
    SkillLoadoutView.hide();
    EquipmentDrawView.hide();
    el("shade").hidden = true;
    GearAwakeningView.display(state);
    document.body.style.overflow = "hidden";
    refreshGuide();
    syncMusic();
    return;
  }
  GearAwakeningView.hide();
  if (modal === "equipmentDraw") {
    EmberScene.hide();
    SkillLoadoutView.hide();
    el("shade").hidden = true;
    EquipmentDrawView.display(state);
    document.body.style.overflow = "hidden";
    refreshGuide();
    syncMusic();
    return;
  }
  EquipmentDrawView.hide();
  if (modal === "skillLoadout") {
    EmberScene.hide();
    el("shade").hidden = true;
    SkillLoadoutView.display(state);
    document.body.style.overflow = "hidden";
    refreshGuide();
    syncMusic();
    return;
  }
  SkillLoadoutView.hide();
  if (EmberScene.isRoute(modal)) {
    el("shade").hidden=true;
    EmberScene.display(state,modal);
    document.body.style.overflow="hidden";
    refreshGuide();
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
  const bagItem = current() === "bag" && (modal.startsWith("inventory-") || modal.startsWith("outfit:item:") || modal.startsWith("bagCompare:")) ||
    current() === "forge" && !!modal && modal === ForgeItemView.inspected;
  el("shade").classList.toggle("bag-item-sheet", bagItem);
  el("shade").querySelector(".bag-sheet-close").hidden = !bagItem && !equipmentItem;
  const titleNode = el("modalTitle");
  titleNode.textContent = title;
  if (GearGradeView.emphasized(rarity)) titleNode.dataset.rarity = rarity.key;
  else delete titleNode.dataset.rarity;
  if (rarity) titleNode.setAttribute("aria-label", title + " · " + rarity.name);
  else titleNode.removeAttribute("aria-label");
  swapContent(el("modalBody"), html);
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
  syncToast();
  document.body.style.overflow = "hidden";
  refreshGuide();
  syncMusic();
}
function syncJourneyNotice() {
  if (!ready || storageError || modal || state?.affixWallet?.pending || !Game.firstJourney.notice(state)) return;
  showModal("firstJourneyNotice");
}

function showModal(key, trigger = document.activeElement) {
  if (key!==modal) baseCopyReceipt=null;
  if (!ready || storageError || (modal === "firstJourneyNotice" && key !== modal)) return;
  if (key === "testMenu" && !testMenuAvailable()) return;
  if (Game.recordGearRetired(state) && ["craft", "final", "swordPromotion", "swordTrait"].includes(key)) {
    key = gear === "armor" ? "bladeArmorCraft" : "bladeCraft";
  }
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
  if (key === "equipmentDraw") EquipmentDrawView.enter(state, trigger?.hasAttribute("data-equipment-draw-guide"));
  if (key === "bagFilter") InventoryView.beginFilter();
  if (key === "skillDraw") SkillDrawView.enter(modal);
  if (key!==modal && GearAwakeningView.routeId(key))
    GearAwakeningView.enter(key, modal);
  if (key === "skillLoadout") SkillLoadoutView.enter(trigger?.dataset.skillFocus,
    trigger?.closest('[data-journey-card]')?.dataset.goal === "main.skill.merge");
  modal = key;
  displayModal();
  if (GearAwakeningView.visible) { GearAwakeningView.focus(); return; }
  if (EquipmentDrawView.visible) { EquipmentDrawView.focus(); return; }
  if (SkillLoadoutView.visible) { SkillLoadoutView.focus(); return; }
  if (SkillDrawView.visible) { SkillDrawView.focus(); return; }
  if(EmberScene.visible) {EmberScene.focus();return;}
  if (ProfileView.owns(modal)) return ProfileView.focus(modal);
  if (key === "forgeItem:filter") el("shade").scrollTop = 0;
  // ID1: the equipment sheet hides its title ✕; its one close (the ✕ under the window) takes focus, as the title ✕ did,
  // so Enter on open never presses an action.
  const sheetClose = el("shade").classList.contains("equipment-sheet") ? el("shade").querySelector(".bag-sheet-close") : null;
  const focus = key === "confirmNewGame" ? el("modalBody").querySelector("[data-open=settings]") : sheetClose ||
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
  SkillLoadoutView.hide();
  EquipmentDrawView.hide();
  EquipmentDrawView.forget();
  GearAwakeningView.hide();
  SkillDrawView.hide();
  skillLegacyReturn = false;
  ForgeItemView.invalidate();
  const provisionDialog = modal === "huntWallet" || modal === "daily";
  baseCopyReceipt = null;
  modal = "";
  guidedGearDialog = null;
  HuntingMapView.railDetail(modal);
  storyScene = null;
  battle = null;
  el("shade").hidden = true;
  if (ready) HuntingMapView.refreshDiscoveryClock();
  syncToast();
  document.body.style.overflow = "";
  refreshGuide();
  syncMusic();
  if (provisionDialog) HuntWatch.refreshWallet();
  showTitleNotice();
  if (!focus) return;
  syncJourneyNotice();
  if (modal === "firstJourneyNotice") return;
  const key = lastFocus?.dataset.open;
  const targets = [
    lastFocus,
    key === "bagFilter" && document.querySelector('[data-open="bagFilter"]'),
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
let guidedGearDialog;
function deferNextGear(id) {
  if (!id) return;
  return act("nextGearDefer",{id});
}
function openNextGear(id, trigger) {
  const quote = Game.nextGearGuide.candidate(state);
  if (!quote || quote.mode !== "compare" || quote.id !== id) return;
  const key = "inventory-" + (quote.slot === "armor" ? "huntarmor-" : "blade-") + id;
  guidedGearDialog = {id, key};
  showModal(key, trigger);
}
function openSkillLegacy(trigger) {
  skillLegacyReturn = true;
  showModal("bladeStyles", trigger);
}
function dismissModal() {
  if (modal === "firstJourneyNotice") return;
  if (GearAwakeningView.visible) return GearAwakeningView.back();
  if (SkillDrawView.visible) return SkillDrawView.back();
  if (EquipmentDrawView.visible && EquipmentDrawView.back()) return; // 확률 closes back to the choice
  if (modal === "bladeStyles" && skillLegacyReturn) {
    skillLegacyReturn = false;
    modal = "skillLoadout";
    displayModal();
    SkillLoadoutView.focus("legacy");
    return;
  }
  const postponed = guidedGearDialog?.key === modal ? guidedGearDialog.id : "";
  guidedGearDialog = null;
  if(EmberScene.closeDetail())return;
  Feedback.clear();
  GameSound.stop();
  if (modal === "confirmNewGame") showModal("settings");
  else if (modal === "storyScene") storyInput("close");
  else if (ProfileView.sub(modal)) ProfileView.back(); // a name, title or picture window closes back to the sheet
  else {
    // A comparison opened from a draw result closes back to that result (equipment-draw-view.js compare).
    const drawn = EquipmentDrawView.returning(modal);
    closeModal(!drawn);
    if (drawn) {
      EquipmentDrawView.restore(drawn);
      lastFocus = drawn.origin;
      modal = "equipmentDraw";
      displayModal();
      EquipmentDrawView.focus("inspect", "", "", drawn.id);
      return;
    }
    if (postponed) void deferNextGear(postponed);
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
    const focusScope = GearAwakeningView.visible ? GearAwakeningView.host :
      SkillDrawView.visible ? SkillDrawView.host : EquipmentDrawView.visible ? EquipmentDrawView.host : SkillLoadoutView.visible ? SkillLoadoutView.host : EmberScene.visible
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
      refreshGuide();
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
  if ("testAttack" in d) {
    if (modal !== "testMenu" || !testAttackAvailable()) return;
    testAttackReduced = !testAttackReduced;
    displayModal();
    el("modalBody").querySelector("[data-test-attack]")?.focus({ preventScroll: true });
    return;
  }
  if ("bagPowerSort" in d && current() === "bag") return InventoryView.togglePowerSort();
  if (modal === "bagFilter") {
    if (d.bagFilter || "bagFilterReset" in d) return InventoryView.editFilter(d);
    if ("bagFilterApply" in d) return InventoryView.applyFilter();
  }
  if ("bagFilterClear" in d && current() === "bag") return InventoryView.applyFilter(true);
  if (d.bagCleanup && current() === "bag") return InventoryView.cleanupAction(state,d.bagCleanup,d);
  if ("salvageHunt" in d) return InventoryView.visitCleanup({hunt:true});
  if (d.gearLock) return toggleGearLock(b);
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
  if (d.guideOpen === "other-gear") return openNextGear(d.otherGear,b);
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
  if ("archiveBlade" in d) {
    if (Game.recordGearRetired(state)) return;
    archiveBlade = true;
    forgeOutfitSlot = "";
    gear = d.archiveBlade === "armor" ? "armor" : "weapon";
    return nav("forge");
  }
  if ("bladeTarget" in d) return act(d.bladeTarget, el("bladeTarget").value);
  if ("bladeHome" in d) { archiveBlade = false; ForgeItemView.selectSlot(state,d.bladeHome === "armor" ? "chest" : "weapon"); return nav("forge"); }
  if (d.forgeSlot) {
    const key = d.forgeSlot;
    if (key !== "weapon" && !Game.outfit.slots.some(slot => slot.key === key)) return;
    archiveBlade = false;
    ForgeItemView.selectSlot(state,key);
    closeModal(false);
    render();
    noteMainCraftSelection(ForgeItemView.shown?.id);
    el("screen").querySelector('.forge-slot-switch [data-open]')?.focus({preventScroll:true});
    return;
  }
  if (d.forgeStep) {
    ForgeItemView.step(Number(d.forgeStep));
    noteMainCraftSelection(ForgeItemView.shown?.id);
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
    if (d.guideOpen !== "craft") noteMainCraftSelection(d.forgeItem);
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
    if (!archiveBlade) {
      const slot = gear === "armor" ? "chest" : "weapon";
      ForgeItemView.selectSlot(state,slot);
      if (current() === "forge") noteMainCraftSelection(Game.forgeItems.list(state).find(entry => entry.wornSlot === slot)?.id);
    }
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
  // GT1: the bottom menu's 성장 and, while the panel is open, its middle cell.
  if (d.nav === "growth" && b.closest("#mobileNav")) return pressGrowthTab();
  if ("navClose" in d && b.closest("#mobileNav")) return void HuntingMapView.closeGrowthPanel();
  if (d.go) return nav(d.go);
  if (current() === "shop" && ShopView.click(d, state)) return;
  if (ProfileView.click(d, b)) return;
  if (d.open?.startsWith("towerChest-")) {
    towerChestTier = Number(d.open.slice(11)); towerScreen = "chests"; towerMode = "infinite"; towerSceneError=""; closeModal(false);
    if (current() !== "tower") location.hash = "tower"; else render(); return;
  }
  if (d.open === "towerRun") { towerScreen = "climb"; closeModal(false); render(); return; }
  if (d.open) return showModal(d.open, b);
  if (d.skillView) return SkillLoadoutView.press(b);
  if (d.skillDraw) return SkillDrawView.press(b);
  if (d.drawAct) return EquipmentDrawView.press(b);
  if (d.awakenAct) return GearAwakeningView.press(b);
  if ("close" in d) return dismissModal();
  if (d.baseCopyToken) return exchangeBaseCopy(b);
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
    drawGold();
    const wallet = Game.huntingStatus(state);
    el("huntTickets").textContent = brief(wallet.free + wallet.purchased);
  });
}
document.addEventListener("visibilitychange", () => {
  document.body.dataset.visibility = document.hidden ? "hidden" : "visible";
  syncMusic();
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
  refreshGuide(); // a map can start or stop without a full render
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
// GD1: drop data that failed its check (DropTables.error) stops the game before the save is read or written: the save
// protection screen, in its own layout, says so with the check's message and offers only a reload.
function showDataGuard(message) {
  storageError = "data";
  el("saveGuardTitle").textContent = "게임 자료 확인 필요 · 진행 일시 중지";
  el("saveGuardMessage").textContent = message;
  for (const id of ["saveGuardPending", "saveGuardTime", "saveBackupInfo"]) el(id).textContent = "";
  for (const id of ["saveRetry", "saveRecover", "saveReset"]) el(id).hidden = true;
  el("saveReload").textContent = "다시 읽기";
  el("saveGuard").hidden = false;
  for (const node of document.querySelectorAll("body > header, body > main, #noticeSlot, #guide-status, #mobileNav, #shade")) node.inert = true;
  el("saveGuardTitle").focus();
}
if (DropTables.error) showDataGuard(DropTables.error);
else {
  locked(() => {
    state = readState();
    if (!state) { state = newPlayerState(); save(); }
    else if (store.needsMigration) save();
    resumeSaved();
  }, true);
  requestAnimationFrame(animate);
}
