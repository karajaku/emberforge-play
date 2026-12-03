"use strict";

let storyScene = null;
const storyPath = (name) => "assets/story/" + name + ".webp";
const storyArt = {
  rain: "비에 젖은 단이가 대장간 문간에서 빨간 끈에 매달린 방울을 들어 보인다.",
  bridge: "멧돼지가 숯수레 앞의 돌다리를 가로막고 있다.",
  ribbon: "연화가 검 손잡이에 빨간 천을 감는다.",
  willow: "맨발인 아버지 곁에서 단이가 버드나무에 걸린 짚신을 가리킨다.",
  home: "다시 방울을 단 숯수레가 아침 햇살 속에서 마을로 돌아온다.",
  tools: "단이가 무딘 낫과 도끼가 든 보따리를 펼친다. 한쪽에 작은 망치가 놓여 있다.",
  lamplight: "단이가 등잔을 들자 완성한 검 위로 긴 불빛이 비친다.",
  embers: "환생 화로에 내려놓은 검이 금빛 불티로 흩어진다.",
  hammers: "새 칼과 크기가 다른 망치 두 자루 앞에서 단이가 소매를 걷는다.",
};
// A scene can describe the same picture its own way (design-review-v3 R7: the lamplight picture, read as a rescue).
function storyAlt(id, art) {
  if (id === "rescue") return state.mapHunt?.firstFall?.bossWins === 2
    ? "밤의 대장간. 단이가 등잔을 비추고, 연화가 고목왕 앞에서 돌아온 검을 손으로 쓸어 본다."
    : "밤의 대장간. 단이가 등잔을 비추고, 연화가 숲에서 돌아온 검을 손으로 쓸어 본다.";
  return storyArt[art];
}
function storyButton(action, label, style = "mini") {
  return '<button class="' + style + '" data-story="' + action + '">' + label + "</button>";
}
function speech(who, text, action = "") {
  return '<div class="speech"><img src="' + storyPath(who) +
    '" alt=""><div><b>' + CharcoalStory.names[who] + "</b><p>" + text + "</p>" +
    action + "</div></div>";
}
// A waiting exploration cart has no turn; only a battle can be charging.
function huntCharging(s) {
  return !!s.hunt && Number.isInteger(s.hunt.turn) && Game.huntCharge(s.hunt.turn);
}
function storyChat(s, place) {
  const words = CharcoalStory.dialogue(s, place, huntCharging(s));
  if (!words) return "";
  const [who, text, target] = words;
  const scenes = { bridge: "다리 건너 살펴보기", bundle: "꾸러미 풀어 보기", lesson: "작업대 살펴보기" };
  const routes = { forge: "대장간으로", forest: "이끼숲으로", bag: "보관함으로" };
  let destination = target;
  if (s.apprentice.deployed && (target === "forest" || (place === "forest" && !s.hunt && !target && !s.story.home))) {
    destination = "forest/field";
    routes[destination] = "배치 수익 확인";
  } else if (target === "bag" && s.bag.some(g => g.level >= 13)) {
    destination = "bag/stored";
    routes[destination] = "보관 무기 보기";
  }
  const action = scenes[target] ? storyButton(target, scenes[target]) :
    target === "ritual" ? openBtn("rebirth", "환생 조건 살펴보기", "mini") :
    routes[destination] ? go(destination, routes[destination]) : "";
  return '<aside class="story-chat" aria-label="동료 대화">' + speech(who, text, action) + "</aside>";
}
function phoneStoryButton(s, place) {
  const words = CharcoalStory.dialogue(s, place, huntCharging(s));
  if (!words) return "";
  const [who] = words;
  return '<button class="companion-button" data-open="companion" aria-label="' +
    CharcoalStory.names[who] + '와 대화"><img src="' + storyPath(who) + '" alt="">' +
    (who === "dani" ? "단이" : "연화") + "와 대화</button>";
}
function storyBook(s) {
  const requirements = { rescue: "첫 패배 후", bridge: "첫 지도 완주 후", home: "첫 토벌과 배치 수익 수령 후",
    bundle: "첫 토벌과 배치 수익 수령 후", light: "첫 토벌·배치 수익 수령과 +20 달성 후", lesson: "첫 토벌·배치 수익 수령과 첫 환생 후" };
  function leaf(id) {
    const chapter = CharcoalStory.chapters[id];
    const open = CharcoalStory.unlocked(s, id);
    const seen = s.story[id] >= chapter.pages;
    const note = open ? (seen ? "다시 읽기" : s.story[id] ? "이어서 읽기" : "이야기 듣기") : requirements[id];
    return '<button class="story-leaf" data-story="' + id + '" ' + (open ? "" : "disabled") +
      '><img src="' + storyPath(chapter.cover) + '" alt=""><span><b>' + chapter.title +
      "</b><small>" + note + "</small></span></button>";
  }
  return ["이야기", CharcoalStory.volumes.map((volume, i) =>
    '<h3 class="volume-title">' + (i + 1) + "권 · " + volume.title + "</h3>" +
    volume.scenes.map(leaf).join("")).join("") +
    storyButton("quiet", s.story.quiet ? "이야기·동료 대화 안내 켜기" : "이야기·동료 대화 안내 끄기")];
}
// The bridge's 2단계로 frames the stage-2 entrance only when that is the guide's goal too; otherwise the panel
// and the frame would point at different things (OB1 design report), so the bridge closes onto the guide's goal.
function bridgeToNext() {
  return !state.rebirths && current() === "forest" && Apprentice.target(state, Date.now())?.id === "c1.next";
}
function storyPage() {
  const { id, replay, page, answer } = storyScene;
  const chapter = CharcoalStory.chapters[id];
  const [art, who, text] = CharcoalStory.frame(id, page, answer, state.story.firstGift, state);
  const volume = CharcoalStory.volumes.find(v => v.scenes.includes(id));
  const next = page < chapter.pages - 1 ? "계속 듣기" : replay ? "이야기 목록" :
    id === "intro" && !state.huntBest ? "숲으로" :
    id === "rescue" ? "대장간으로" :
    id === "bridge" && bridgeToNext() ? "2단계로" :
    id === "light" && !state.rebirths && (state.bladeForge ? state.best >= 20 : state.weapon.level === 20) ? "지금은 검 간직하기" : "돌아가기";
  const playerReply = id === "intro" && page === 0;
  let buttons = playerReply ?
    Object.entries(CharcoalStory.questions).map(([key, question]) => storyButton(key, question, "action")).join("") :
    storyButton("next", next, "primary");
  if (!replay && page === chapter.pages - 1) {
    if (id === "home" && !state.story.bundle && !state.rebirths)
      buttons += storyButton("unpack", "단이의 꾸러미 보기", "action");
    if (id === "light" && (state.bladeForge ? state.best >= 20 : state.weapon.level === 20) && !state.rebirths)
      buttons += storyButton("ritual", "환생 조건 살펴보기", "action");
  }
  return [chapter.title, '<div class="story-art"><img alt="' + storyAlt(id, art) + '" src="' + storyPath(art) +
    '"></div><div class="story-script">' +
    (playerReply ? '<p class="story-perspective">스승 연화 곁에서 풀무를 밟던 나는 손을 멈췄다. 문간에 선 단이의 옷자락에서 빗물이 뚝뚝 떨어졌다.</p>' : "") +
    speech(who, text) +
    (playerReply ? '<div class="reply-label" id="playerReply">내 대답 · 견습 대장장이</div><div class="story-actions" role="group" aria-labelledby="playerReply">' :
      '<div class="story-actions">') + buttons + "</div>" +
    '<div class="story-foot"><small>' + volume.title + " · " + (page + 1) + " / " + chapter.pages +
    "</small>" + storyButton("skip", replay ? "목록으로" : id === "rescue" ? "나중에" : "장면 건너뛰기", "textbtn") + "</div></div>"];
}
// OB1 R1 (design-review-v3): a window opens only once its pictures are decoded, so its first frame is never an
// empty picture box (D6). Decoded scenes are remembered; without an Image (tests) or past the wait it opens anyway.
const storyDecoded = new Set();
let storyOpening = null;
function storyPictures(id, answer) {
  const chapter = CharcoalStory.chapters[id], art = new Set([chapter.cover]);
  for (let page = 0; page < chapter.pages; page++)
    try { art.add(CharcoalStory.frame(id, page, answer, state.story.firstGift, state)[0]); } catch {}
  return [...art].filter(Boolean).map(storyPath);
}
function decodeStory(id, answer) {
  const files = storyPictures(id, answer).filter(file => !storyDecoded.has(file));
  if (!files.length || typeof Image !== "function") return null;
  const wait = files.map(file => {
    const img = new Image();
    img.src = file;
    return (img.decode ? img.decode() : Promise.resolve()).then(() => storyDecoded.add(file), () => {});
  });
  return Promise.race([Promise.all(wait), new Promise(done => setTimeout(done, 1500))]);
}
function startStory(id, fromBook = false) {
  if (!CharcoalStory.unlocked(state, id)) return;
  const page = state.story[id];
  const replay = page >= CharcoalStory.chapters[id].pages;
  // Any non-replay open, automatic or from the book, is not offered again this session.
  if (!replay) storyShown.add(id);
  const loading = decodeStory(id, state.story.answer);
  if (loading) {
    const ticket = storyOpening = { id, fromBook };
    loading.then(() => {
      if (storyOpening !== ticket) return;
      storyOpening = null;
      // Something else took the screen meanwhile: offer the scene again at the next safe point of this session.
      if (modal && modal !== "storyBook") { if (!replay) storyShown.delete(id); return; }
      openStory(id, fromBook);
    });
    return;
  }
  openStory(id, fromBook);
}
function openStory(id, fromBook) {
  const page = state.story[id];
  const replay = page >= CharcoalStory.chapters[id].pages;
  storyScene = { id, fromBook, replay, page: replay ? 0 : page, answer: state.story.answer };
  showModal("storyScene");
  if (id === "home" && storyScene.page === 0) sound("bell");
  focusStoryPage();
}
function focusStoryPage() {
  el("modalBody").querySelector(".story-actions button")?.focus({ preventScroll: true });
}
// Session-only automatic story state. Windows and pages come from CharcoalStory.autoScene.
const storyShown = new Set(); // scenes opened (not replayed) in this session
let storyHold = false;        // set when a scene closes; released by the next transition or action success
let pendingLocate = false;    // a next-goal locate deferred while a story is open
function releaseStoryHold() { storyHold = false; }
function storyBadge() {
  const eligible = Object.keys(CharcoalStory.chapters).filter(id => CharcoalStory.unlocked(state, id));
  const unread = !state.story.quiet && eligible.some(id => state.story[id] < CharcoalStory.chapters[id].pages);
  for (const node of [document.querySelector('[data-open="storyBook"]'), document.querySelector('.ui-utilities summary')]) {
    if (!node) continue;
    node.classList.toggle("story-ready", unread);
    node.setAttribute("aria-label", node.matches('summary') ? (unread ? "메뉴 · 읽지 않은 이야기" : "메뉴") : (unread ? "이야기 · 읽지 않은 장면" : "이야기"));
  }
}
// Safe places: forge, inventory, growth and the forest deployment page; never the forest hunt page.
function storySafePlace() {
  const place = current();
  if (["forge", "bag", "growth"].includes(place)) return true;
  return place === "forest" && typeof phonePage === "function" && phonePage("forest") === "field";
}
// OB1-B §7.3, §10.1 (design-review-v3 R5, R7): the hunt result is a safe place for the two chapter-1 result scenes only,
// once the map has ended and its result has settled (no chain, no pick, no loot still landing).
const resultScenes = ["rescue", "bridge"];
function storyResultPlace() {
  return current() === "forest" && typeof phonePage === "function" && phonePage("forest") === "hunt" &&
    typeof HuntingMapView !== "undefined" && !!HuntingMapView.resultSettled;
}
function storyBlocked() {
  if (!ready || storageError || !state || state.story.quiet || modal || storyHold || storyOpening || !(storySafePlace() || storyResultPlace())) return true;
  if (typeof InventoryView !== "undefined" && InventoryView.cleanupActive) return true;
  return !!(state.hunt || HuntWatch.active || repeatHunting.active || repeatHunting.summary?.unconfirmed || autoCombat.active ||
    (typeof forgePress !== "undefined" && forgePress) ||
    (typeof heldForgePress !== "undefined" && heldForgePress) || // finger still down after a long-press strike
    (typeof actInFlight !== "undefined" && actInFlight > 0) ||
    (typeof Feedback !== "undefined" && Feedback.busy?.()));
}
// Opens at most one scene per safe point. `release` marks a transition or action success.
function autoStory(release = false) {
  if (!ready || storageError || !state) return;
  if (release) releaseStoryHold();
  storyBadge();
  if (storyBlocked()) return;
  const id = CharcoalStory.autoScene(state, storyShown);
  if (id && (storySafePlace() || resultScenes.includes(id))) startStory(id);
}
function finishStory(session, action) {
  storyHold = true;
  closeModal(false);
  render();
  if (action === "unpack") return startStory("bundle", session.fromBook);
  if (action === "ritual" && !state.rebirths && (state.bladeForge ? state.best >= 20 : state.weapon.level === 20)) return state.bladeForge ? nav("growth/rebirth") : showModal("rebirth");
  if (session.fromBook) return showModal("storyBook");
  // OB1-B §7.3: 대장간으로 closes onto the forge and the goal the panel names there; 나중에 and × stay on the result.
  if (!session.replay && action === "next" && session.id === "rescue") {
    pendingLocate = false;
    if (Apprentice.target(state, Date.now())?.route === "forge") return focusLesson();
    return nav("forge");
  }
  // OB1 §4·§10.2: the last intro page goes to the forest, the bridge one back to the stage-2 entrance.
  // Locating only moves and marks the control; the player still presses it (food is spent by the player).
  if (!session.replay && action === "next" && session.id === "intro" && !state.huntBest) {
    pendingLocate = false;
    return focusLesson();
  }
  // PD ③: 2단계로 only closes the window and frames 2단계 입장 on this page; the player presses it.
  if (!session.replay && action === "next" && session.id === "bridge" && bridgeToNext()) {
    pendingLocate = false;
    lessonSpot = { place: "forest", selector: '[data-map-action="start"]' };
    render();
    const spot = el("screen").querySelector(".lesson-target");
    spot?.setAttribute("aria-describedby", "lesson-action-hint");
    return spot?.focus({ preventScroll: true });
  }
  if (pendingLocate || !session.replay && action === "next" && session.id === "bridge" && !state.rebirths) {
    pendingLocate = false;
    return focusLesson();
  }
  const prompt = el("apprentice");
  (prompt && !prompt.hidden && prompt.querySelector("button") || document.querySelector(".ui-utilities summary"))
    ?.focus({ preventScroll: true });
}
function storyInput(action) {
  if (Object.keys(CharcoalStory.chapters).includes(action)) return startStory(action, modal === "storyBook");
  if (action === "quiet") return locked(() => {
    sync();
    state.story.quiet = !state.story.quiet;
    save();
    render();
    displayModal();
    el("modalBody").querySelector("[data-story=quiet]")?.focus();
  });
  if (modal !== "storyScene" || !storyScene) return;
  const session = storyScene;
  const { id, page } = session;
  const chapter = CharcoalStory.chapters[id];
  return locked(() => {
    if (storyScene !== session || modal !== "storyScene" || session.page !== page) return;
    sync();
    if (!session.replay && state.story[id] !== page) {
      // Another tab moved this scene. Close it without reopening a stale page.
      storyHold = true;
      closeModal(false);
      render();
      return;
    }
    if (action === "close") {
      // R1 (plan v3.2 §19): the intro's × lands where 장면 건너뛰기 does — the forge stays, the panel names 숲 사냥
      // and the window is not offered again. The unread page stays unread for the story book (ST1).
      if (!session.replay && id === "intro" && !state.story.introPresented) {
        state.story.introPresented = true;
        save();
      }
      return finishStory(session, action);
    }
    if (Object.keys(CharcoalStory.questions).includes(action)) {
      session.answer = action;
      sound("bell");
    }
    session.page = action === "skip" ? chapter.pages : page + 1;
    if (!session.replay) {
      state.story[id] = session.page;
      if (id === "intro") state.story.answer = session.answer;
      save();
    }
    if (session.page < chapter.pages) {
      displayModal();
      focusStoryPage();
      return;
    }
    return finishStory(session, action);
  });
}
