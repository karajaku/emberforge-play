"use strict";

const SkillDrawView = (() => {
  let host, fromSkills = false, sending = false, notice = "";

  const available = s => {
    const offer = Game.skillDraw.quote(s);
    return offer.tickets > 0 || offer.result?.status === "review";
  };
  function enter(previous) {
    fromSkills = previous === "skillLoadout";
    notice = "";
  }
  function button(name, action, primary = false, blocked = false) {
    return '<button type="button" class="' + (primary ? "primary" : "action") +
      '" data-skill-draw="' + action + '"' + (sending || blocked ? " disabled" : "") +
      '>' + escapeHtml(name) + '</button>';
  }
  function head(title, tickets) {
    return '<header class="skill-station-head"><h2 id="skill-draw-title">' + title + '</h2>' +
      '<small>보유 ' + fmt(tickets) + '장</small>' + button("닫기", "close") + '</header>';
  }
  const status = text => '<p class="skill-feedback" role="status">' + escapeHtml(notice || text || "") + '</p>';
  const hero = (id, title, body) => '<div class="skill-hero">' + SkillLoadoutView.symbol(id) +
    '<strong>' + escapeHtml(title) + '</strong>' + body + '</div>';

  function drawPage(offer) {
    const {choices, ok, message} = offer, candidate = choices.length === 1 ? choices[0] : null;
    const list = choices.map(entry =>
      '<p><b>' + escapeHtml(entry.name) + ' ' + (candidate ? "확정" : fmt(entry.probability) + "%") +
      '</b><span>' + (entry.kind === "unlock" ? "새 기술" : "합성 여분 1개") + '</span></p>').join("");
    const label = candidate?.name || (choices.length ? "획득 후보" : offer.tickets ? "획득 후보 없음" : "기술 뽑기권 없음");
    return head("기술 뽑기", offer.tickets) +
      hero(candidate?.id, label, list ? '<div class="skill-draw-candidates">' + list + '</div>' : "") +
      (ok ? '<p class="skill-draw-price">' + (offer.free ? "테스트 중 · 재화 없이 뽑습니다" : "기술 뽑기권 1장 사용") + '</p>' : "") + status(message) +
      '<div class="skill-acts">' + button("한 번 뽑기", "draw", true, !ok) + '</div>';
  }
  function role(id, label) {
    const skill = Game.skillLoadout.skills[id];
    return '<div>' + SkillLoadoutView.symbol(id) +
      '<b>' + escapeHtml(label + " · " + (skill?.name || "기존 검술")) + '</b>' +
      '<small>' + escapeHtml(skill?.purpose || "지금 쓰는 검술") + '</small></div>';
  }
  function resultPage(s, offer) {
    const {id, kind} = offer.result, {equipped} = Game.skillLoadout.view(s);
    const skill = Game.skillLoadout.skills[id], copy = kind === "copy";
    const title = skill.name + (copy ? " 합성 여분" : " 1단계");
    const detail = copy ? "여분 1개 획득" : "새 기술 획득";
    const follow = copy ? '<p class="skill-draw-price">합성하면 2단계로 성장</p>' :
      '<div class="skill-choices skill-draw-comparison">' + role(equipped, "현재") + role(id, "획득") +
      '</div><p class="skill-draw-price">장착하면 다음 전투부터 사용</p>';
    return head("뽑기 결과", offer.tickets) + hero(id, title, '<p>' + detail + '</p>') +
      follow + status("") + '<div class="skill-acts">' +
      button(copy ? "여분 보관" : "유지", "keep") +
      button(copy ? "합성 보러 가기" : "장착", copy ? "merge" : "equip", true, !copy && equipped === id) + '</div>';
  }
  function display(s) {
    if (!host) {
      host = document.createElement("section");
      host.className = "skill-station skill-draw-station";
      host.setAttribute("role", "dialog");
      host.setAttribute("aria-modal", "true");
      host.setAttribute("aria-labelledby", "skill-draw-title");
      document.body.append(host);
    }
    host.hidden = false;
    const action = host.contains(document.activeElement) ? document.activeElement.dataset.skillDraw : "";
    const offer = Game.skillDraw.quote(s);
    host.skillDrawQuote = offer;
    host.innerHTML = offer.result?.status === "review" ? resultPage(s, offer) : drawPage(offer);
    if (action) focus(action);
  }
  function focus(action = "close") {
    const match = host?.querySelector('[data-skill-draw="' + CSS.escape(action) + '"]:not(:disabled)');
    (match || host?.querySelector('[data-skill-draw="close"]'))?.focus({preventScroll:true});
  }
  function hide() { if (host) host.hidden = true; }
  function back(mergeId = "") {
    if (!fromSkills && !mergeId) return closeModal();
    if (mergeId) SkillLoadoutView.enter(mergeId, false, true);
    modal = "skillLoadout";
    displayModal();
    SkillLoadoutView.focus(mergeId ? "cancel" : "draw");
  }
  async function press(control) {
    if (sending || modal !== "skillDraw" || !host?.contains(control)) return;
    const action = control.dataset.skillDraw;
    if (action === "close") return back();
    const offer = host.skillDrawQuote;
    if (!offer?.token || control.disabled) return;
    sending = true;
    control.disabled = true;
    try {
      await locked(() => {
        if (modal !== "skillDraw") return;
        const draw = action === "draw";
        const result = Game.perform(state, draw ? "skillDraw" : "skillDrawResolve",
          draw ? {token:offer.token} : {token:offer.token, choice:action});
        if (result.ok) save();
        notice = result.ok ? "" : result.message;
        sending = false;
        render();
        if (result.ok && !draw) return back(action === "merge" ? offer.result.id : "");
        displayModal();
        if (modal === "skillDraw") focus(result.ok ? "keep" : action);
      });
    } finally {
      sending = false;
      if (modal === "skillDraw" && !storageError && host.contains(control)) display(state);
    }
  }
  return {available, enter, display, focus, hide, back, press, get host(){return host;},
    get visible(){return !!host && !host.hidden;}};
})();
