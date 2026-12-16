"use strict";

const GearAwakeningView = (() => {
  let host, id = "", origin = "", fromGuide = false;
  let materialId = "", picking = false, sending = false, notice = "";
  let pending = null, receipt = null;
  const routeId = key => /^awakening:([ab][1-9]\d*)$/.exec(key)?.[1] || "";
  const number = value => Number(value).toLocaleString("ko-KR", {maximumFractionDigits:3});
  const art = item => '<canvas width="128" height="144" data-sprite="' +
    escapeHtml(BladeView.sprite(item)) + '" aria-hidden="true"></canvas>';
  const title = item => escapeHtml(Game.blades.name(item)) + " +" + fmt(item.level);

  function button(label, action, {primary = false, disabled = false} = {}) {
    return '<button type="button" class="' + (primary ? "primary" : "action") +
      '" data-awaken-act="' + action + '"' + (disabled ? " disabled" : "") +
      '>' + escapeHtml(label) + '</button>';
  }

  function enter(key, previous, guide) {
    id = routeId(key);
    origin = ForgeItemView.copyDetailId(previous) === id ? previous : "";
    fromGuide = guide;
    materialId = "";
    picking = false;
    notice = "";
    pending = receipt = null;
  }

  function head() {
    return '<header class="skill-station-head"><h2 id="awakening-title">장비 각성</h2>' +
      button("닫기", "close") + '</header>';
  }

  function body(item, rank) {
    return '<div class="awakening-body">' + art(item) + '<h3>' + title(item) +
      '</h3><p>남길 장비 · 각성 ' + fmt(rank) + '회</p></div>';
  }

  function identify(item, materials) {
    const index = materials.findIndex(entry => entry.id === item.id);
    return '<span>+0 · 일반</span><span>아이템 레벨 ' + fmt(item.itemLevel ?? item.rank) +
      '</span><small>' + fmt(index + 1) + '번 여분</small>';
  }

  function slot(q, selected) {
    let control = '<strong>0개</strong>';
    if (selected) {
      control = '<button type="button" class="awakening-slot-button selected" data-awaken-act="pick">' +
        art(selected) + '<b>선택됨</b>' + identify(selected, q.materials) + '</button>';
    } else if (q.materials.length) {
      control = '<button type="button" class="awakening-slot-button" data-awaken-act="pick">' +
        '여분 고르기<small>보유 ' + fmt(q.materials.length) + '개</small></button>';
    }
    return '<div class="awakening-material"><p>소모할 여분</p>' + control + '</div>';
  }

  function candidates(q) {
    const choices = q.materials.map(item =>
      '<button type="button" class="awakening-slot-button" data-awaken-act="choose" data-awaken-id="' +
      escapeHtml(item.id) + '" aria-pressed="' + (item.id === materialId) + '">' +
      art(item) + identify(item, q.materials) + '</button>').join("");
    return head() + '<div class="awakening-field list">' + body(q.item, q.rank) +
      '<div class="awakening-choices"><p>소모할 여분 · ' + escapeHtml(Game.blades.name(q.item)) +
      '</p><div class="awakening-options" aria-label="여분 목록">' + choices + '</div></div></div>' +
      '<div class="awakening-footer">' + button("선택 취소", "cancel") + '</div>';
  }

  function stats(q) {
    return '<p>기본 ' + escapeHtml(q.stat) + '</p><strong data-awaken-stats>' + number(q.currentStat) +
      ' → ' + number(q.nextStat) + '</strong>';
  }

  function nextUnlock(q) {
    if (q.nextLimit > q.limit) return fmt(q.nextRank) + "회에 " + fmt(q.nextLimit) + "번째 세공 칸 해금";
    return q.unlockAt ? "다음 해금 " + fmt(q.unlockAt) + "회" : "이후 각성은 기본 성능 상승";
  }

  function scene(q) {
    if (receipt) {
      const unlocked = receipt.nextLimit > receipt.limit;
      const info = unlocked ? fmt(receipt.nextLimit) + "번째 세공 칸 해금" : "각성 " + fmt(receipt.nextRank) + "회 완료";
      return head() + '<div class="awakening-field result">' + body(q.item ?? receipt.item, receipt.nextRank) +
        '<div class="awakening-readout" role="status">' + stats(receipt) +
        '<b>' + info + '</b><p>여분 1개 사용 · ' + nextUnlock(q.item ? q : {...receipt, rank:receipt.nextRank, limit:receipt.nextLimit}) +
        '</p></div></div><div class="awakening-footer">' +
        button(origin ? "장비로 돌아가기" : "모험으로 돌아가기", "finish", {primary:true}) + '</div>';
    }
    if (!q.item || !q.stat) {
      return head() + '<p role="status" class="awakening-empty">' + escapeHtml(q.reason || "이 장비를 찾을 수 없습니다.") +
        '</p><div class="awakening-footer">' + button("돌아가기", "close") + '</div>';
    }
    const selected = q.materials.find(item => item.id === materialId);
    const complete = q.rank >= q.maxRank;
    const n = q.nextLimit > q.limit ? fmt(q.limit) + " → " + fmt(q.nextLimit) : fmt(q.limit);
    const note = notice || (q.materials.length ? "" : q.reason);
    const limit = complete ? "세공 한도 " + fmt(q.limit) + "줄" : "세공 한도 " + n + "줄";
    const help = !q.materials.length && q.reason?.startsWith("같은 원형") ?
      '<p>사냥·장비 뽑기에서 같은 원형을 찾으세요.</p>' : '';
    const footer = complete ? button("돌아가기", "close", {primary:true}) :
      (fromGuide ? button("나중에", "defer", {disabled:sending}) : "") +
      button(fmt(q.nextRank) + "회 각성 · 여분 1개", "confirm", {primary:true, disabled:sending || !q.ok});
    return head() + '<div class="awakening-field">' + body(q.item, q.rank) + slot(q, selected) +
      '<div class="awakening-readout">' + stats(q) + '<b>' + escapeHtml(complete ? "최고 각성" : nextUnlock(q)) +
      '</b><p data-awaken-limit>' + limit + '</p>' + help +
      '<p class="awakening-notice" role="status" tabindex="-1">' + escapeHtml(note || "") +
      '</p></div></div><div class="awakening-footer">' + footer + '</div>';
  }

  function focus(action = "close", itemId = "") {
    const selector = '[data-awaken-act="' + CSS.escape(action) + '"]' +
      (itemId ? '[data-awaken-id="' + CSS.escape(itemId) + '"]' : "") + ':not(:disabled)';
    (host?.querySelector(selector) || host?.querySelector("button"))?.focus();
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
    const q = Game.awakening.quote(s, id, materialId || undefined);
    picking = picking && !!q.materials.length;
    host.hidden = false;
    panel.awakeningQuote = q;
    swapContent(panel, picking ? candidates(q) : scene(q));
    if (target && !target.isConnected) focus(target.dataset.awakenAct, target.dataset.awakenId);
  }

  function hide() {
    if (host) host.hidden = true;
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
    if (sending) return;
    if (!picking) return leave();
    picking = false;
    display(state);
    focus("pick");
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
        Game.perform(state, "awakeningDefer", {id}) :
        Game.perform(state, "equipmentAwaken", {id, materialId, token:q.token});
      if (result.ok) {
        if (action === "confirm") pending = q;
        try { save(); }
        catch (error) { if (!store.pending) pending = null; throw error; }
      }
      sending = false;
      if (result.ok && action === "defer") return leave();
      notice = result.ok ? "" : result.message;
      if (!result.ok) materialId = "";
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
    if (action === "cancel") return back();
    if (action === "confirm" || action === "defer") return submit(b, action);
    if (action === "pick") picking = true;
    if (action === "choose") {
      materialId = b.dataset.awakenId;
      picking = false;
      notice = "";
    }
    display(state);
    if (picking) focus("choose", materialId);
    else focus("confirm");
  }

  return {routeId, enter, display, hide, press, focus, back, saved,
    get host() { return host; }, get visible() { return !!host && !host.hidden; }};
})();
