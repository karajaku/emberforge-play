"use strict";

// Awakening, paid in stones (docs/salvage-awakening/plan.md §3.2; layout: mockup 7). Short of stones, the scene leads
// to the bag's cleanup and that cleanup comes back here.
const GearAwakeningView = (() => {
  let host, id = "", origin = "";
  let sending = false, notice = "";
  let pending = null, receipt = null;
  const routeId = key => /^awakening:([ab][1-9]\d*)$/.exec(key)?.[1] || "";
  const number = value => Number(value).toLocaleString("ko-KR", {maximumFractionDigits:3});
  // Wooden gear has its own picture, the one the forge shows.
  const art = item => item.firstForestItem ? BladeView.sceneArt(item) : '<canvas width="128" height="144" data-sprite="' +
    escapeHtml(BladeView.sprite(item)) + '" aria-hidden="true"></canvas>';
  const title = item => escapeHtml(Game.blades.name(item)) + " +" + fmt(item.level);

  function button(label, action, {primary = false, disabled = false, sub = ""} = {}) {
    return '<button type="button" class="' + (primary ? "primary" : "action") +
      '" data-awaken-act="' + action + '"' + (disabled ? " disabled" : "") +
      '>' + escapeHtml(label) + (sub ? "<small>" + escapeHtml(sub) + "</small>" : "") + '</button>';
  }

  // docs/awaken-early/plan.md §3.8: the board's awakening guide stands now, may be put off, and is about this piece.
  // Whatever way the window was opened by, it then shows `나중에`.
  function laterGuide() {
    const guide = state.apprentice?.auto === false ? "" : Game.guideEngine.later(state);
    return guide && Game.guideDeps.able(state, "awaken", Game.guideEngine.card(state, Game.guideDeps)?.slot)?.item === id ? guide : "";
  }
  function enter(key, previous) {
    id = routeId(key);
    origin = ForgeItemView.copyDetailId(previous) === id ? previous : "";
    notice = "";
    pending = receipt = null;
  }
  // Opened by the bag's cleanup: closing leads to that piece's own detail.
  function fromBag(target) {
    const previous = "inventory-" + (target.startsWith("a") ? "huntarmor-" : "blade-") + target;
    enter("awakening:" + target, previous);
    modal = "awakening:" + target;
    displayModal();
    focus("confirm");
  }

  function head() {
    return '<header class="skill-station-head"><h2 id="awakening-title">장비 각성</h2>' +
      button("닫기", "close") + '</header>';
  }

  function body(item, rank) {
    return '<div class="awakening-body">' + art(item) + '<h3>' + title(item) +
      '</h3><p>각성 ' + fmt(rank) + '회</p></div>';
  }

  function price(q) {
    const n = Game.salvage.format, short = q.cost - q.held;
    return '<div class="awakening-price">' + InventoryView.stoneArt(44) + '<span>각성석</span><strong data-awaken-price' + (short > 0 ? ' data-short' : '') + '>' +
      n(q.held) + ' / ' + n(q.cost) + '</strong><span>' + (short > 0 ? n(short) + '개 부족' : '쓰고 나면 ' + n(q.held - q.cost)) + '</span></div>';
  }

  function stats(q) {
    return '<p>기본 ' + escapeHtml(q.stat) + '</p><strong data-awaken-stats>' + number(q.currentStat) +
      (q.nextStat > q.currentStat ? ' → ' + number(q.nextStat) : '') + '</strong>';
  }

  // Fewer than three lines cannot use a slot past the third yet, so a slot is not told as a prize (docs/awaken-early/plan.md §4.2).
  const few = q => q.lines < 3;
  const slots = (q, limit = q.limit) => "세공 옵션 " + fmt(q.lines) + " / 3줄 · " +
    (limit > 3 ? "3줄을 채우면 " + fmt(limit) + "번째 칸까지 열림" : "불씨로 채우기");
  const bold = text => text ? '<b>' + escapeHtml(text) + '</b>' : "";
  function nextUnlock(q) {
    if (few(q) && q.rank < q.maxRank) return q.goal ? fmt(q.goal.rank) + "회까지 하면 " + number(q.goal.stat) : "";
    if (q.nextLimit > q.limit) return fmt(q.nextRank) + "회에 " + fmt(q.nextLimit) + "번째 세공 칸 해금";
    return q.unlockAt ? "다음 해금 " + fmt(q.unlockAt) + "회" : "이후 각성은 기본 성능 상승";
  }

  function scene(q) {
    if (receipt) {
      const opened = receipt.nextLimit > receipt.limit, unlocked = opened && !few(receipt);
      const info = unlocked ? fmt(receipt.nextLimit) + "번째 세공 칸 해금" : "각성 " + fmt(receipt.nextRank) + "회 완료";
      const again = !!q.stat && q.rank < q.maxRank;
      return head() + '<div class="awakening-field result">' + body(q.item ?? receipt.item, receipt.nextRank) +
        '<div class="awakening-readout" role="status">' + stats(receipt) +
        '<b>' + info + '</b>' + (opened && !unlocked ? '<p>' + slots(receipt, receipt.nextLimit) + '</p>' : '') + '<p>각성석 ' + Game.salvage.format(receipt.cost) + '개 사용 · 보유 ' + Game.salvage.format(q.held) + '</p><p>' +
        nextUnlock(q.stat ? q : {...receipt, rank:receipt.nextRank, limit:receipt.nextLimit}) +
        '</p></div></div><div class="awakening-footer"' + (again ? ' data-pair' : '') + '>' +
        button(origin ? "장비로 돌아가기" : "모험으로 돌아가기", "finish", {primary:!again}) +
        (again ? button("이어서 각성", "again", {primary:true}) : "") + '</div>';
    }
    if (!q.item || !q.stat) {
      return head() + '<p role="status" class="awakening-empty">' + escapeHtml(q.reason || "이 장비를 찾을 수 없습니다.") +
        '</p><div class="awakening-footer">' + button("돌아가기", "close") + '</div>';
    }
    const complete = q.rank >= q.maxRank;
    const n = q.nextLimit > q.limit ? fmt(q.limit) + " → " + fmt(q.nextLimit) : fmt(q.limit);
    const note = notice || (q.short ? "안 쓰는 장비를 분해하면 얻습니다." : q.reason);
    const limit = few(q) ? slots(q) : complete ? "세공 한도 " + fmt(q.limit) + "줄" : "세공 한도 " + n + "줄";
    const strike = button(fmt(q.nextRank) + "회 각성", "confirm", {primary:!q.short, disabled:sending || !q.ok, sub:"각성석 " + Game.salvage.format(q.cost) + "개"});
    const left = laterGuide() ? button("나중에", "defer", {disabled:sending}) : "";
    const footer = complete ? button("돌아가기", "close", {primary:true}) :
      left + strike + (q.short ? button("장비 정리", "salvage", {primary:true, disabled:sending}) : "");
    return head() + '<div class="awakening-field' + (complete ? ' complete' : '') + '">' + body(q.item, q.rank) + (complete ? "" : price(q)) +
      '<div class="awakening-readout">' + (q.seals ? '<p class="awakening-seals" data-awaken-seals>각성하면 이 장비에 전설 불씨를 못 씁니다.</p>' : '') +
      stats(q) + bold(complete ? "최고 각성" : nextUnlock(q)) + '<p data-awaken-limit>' + limit + '</p>' +
      '<p class="awakening-notice" role="status" tabindex="-1">' + escapeHtml(note || "") +
      '</p></div></div><div class="awakening-footer"' + (q.short && !complete ? ' data-pair' : '') + '>' + footer + '</div>';
  }

  function focus(action = "close") {
    (host?.querySelector('[data-awaken-act="' + CSS.escape(action) + '"]:not(:disabled)') || host?.querySelector("button"))?.focus();
  }

  function display(s) {
    if (!host) {
      host = document.createElement("div");
      host.className = "awakening-overlay";
      host.innerHTML = '<section id="awakeningStage" class="skill-station awakening-stage" role="dialog" ' +
        'aria-modal="true" aria-labelledby="awakening-title"></section>';
      document.body.append(host);
    }
    const panel = host.firstElementChild;
    const target = panel.contains(document.activeElement) && document.activeElement;
    const q = Game.awakening.quote(s, id);
    host.hidden = false;
    panel.awakeningQuote = q;
    swapContent(panel, scene(q));
    if (target && !target.isConnected) focus(target.dataset.awakenAct);
    queueMicrotask(() => FirstForestView.selectGuideTarget());
  }

  function hide() {
    if (!host || host.hidden) return;
    host.hidden = true;
    queueMicrotask(() => FirstForestView.selectGuideTarget());
  }

  function leave() {
    if (origin && current() === "bag") {
      modal = origin;
      hide();
      displayModal();
      el("modalBody").querySelector('[data-open^="awakening:"]')?.focus();
      return;
    }
    closeModal();
  }

  function back() {
    if (!sending) leave();
  }

  function saved() {
    if (!pending) return;
    receipt = pending;
    pending = null;
  }

  function submit(b, action) {
    const q = host.firstElementChild.awakeningQuote;
    if (action === "confirm" && !q.ok) return;
    const key = modal;
    sending = true;
    b.disabled = true;
    return locked(() => {
      if (modal !== key) return;
      const result = action === "defer" ?
        Game.perform(state, "guideLater", laterGuide()) :
        Game.perform(state, "equipmentAwaken", {id, token:q.token});
      if (result.ok) {
        if (action === "confirm") pending = q;
        try { save(); }
        catch (error) { if (!store.pending) pending = null; throw error; }
      }
      sending = false;
      if (result.ok && action === "defer") return leave();
      notice = result.ok ? "" : result.message;
      render();
      display(state);
      if (receipt) focus("finish");
      else host.querySelector(".awakening-notice")?.focus();
    }).finally(() => { sending = false; b.disabled = false; });
  }

  function press(b) {
    if (!routeId(modal) || !host?.contains(b) || sending || storageError) return;
    const action = b.dataset.awakenAct;
    if (action === "close" || action === "finish") return leave();
    if (action === "salvage") return InventoryView.visitCleanup({from:id, guide:!!laterGuide()});
    if (action === "confirm" || action === "defer") return submit(b, action);
    if (action === "again") {
      receipt = null;
      notice = "";
      display(state);
      focus("confirm");
    }
  }

  return {routeId, enter, fromBag, display, hide, press, focus, back, saved,
    get host() { return host; }, get visible() { return !!host && !host.hidden; }};
})();
