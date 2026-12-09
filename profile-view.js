"use strict";
/* Profile (docs/profile/plan.md §8): the header chip, the sheet over the scene, and the name, title and picture windows.
   Every value is ProfileRules' or Game's; this file decides only what is shown where. The windows are #shade's
   (ui.js showModal: focus trap, Escape, the hunt's stop) under the keys "profile", "profile:name", "profile:titles"
   and "profile:icons"; profile.css gives them the iron sheet instead of the cream dialog. */
const ProfileView = (() => {
  const rules = () => (typeof ProfileRules !== "undefined" ? ProfileRules : require("./profile-rules.js"));
  const game = () => (typeof Game !== "undefined" ? Game : require("./game.js"));
  const html = value => escapeHtml(String(value ?? ""));
  const portrait = id => "assets/profile/" + id + ".webp";
  const sword = '<img src="assets/first-forest/sword-icon.png" alt="">';
  const noTitle = "칭호 없음";
  const owns = key => key === "profile" || (typeof key === "string" && key.startsWith("profile:"));
  const sub = key => owns(key) && key !== "profile";

  // ── What the chip says (plan §8.1). The number is the chip's short form; the reading name carries it whole.
  function chip(s) {
    const R = rules(), p = game().profilePower(s), name = R.nameOf(s), title = R.titleOf(s?.profile?.title)?.name || "";
    const icon = R.icons.includes(s?.profile?.icon) ? s.profile.icon : R.icons[0];
    return {name, title, icon, power:p.power === null ? "—" : R.brief(p.power), whole:p.power === null ? "—" : R.whole(p.power),
      label:"내 프로필, " + name + (title ? ", " + title : "") + ", " + (p.power === null ? "전투력 확인 불가" : "전투력 " + R.whole(p.power))};
  }
  // Header gold (plan §8.1): under 360px a million or more takes the chip's short form (rounded down); else as it was.
  const gold = (amount, width, usual) => (width < 360 && amount >= 1e6 ? rules().brief(amount) : usual(amount));
  // The level and the picks the power reads: a map step that changed neither changed nothing the chip shows.
  function levelKey(s) {
    const G = game(), run = G.mapStatus(s).run, lv = (run && G.mapRules.levelOf(run)) || s.heroLevel;
    return lv ? lv.level + ":" + ["attack", "life", "guard"].map(k => lv.counts?.[k] ?? 0).join(":") : "";
  }
  let drawn = null, drawnLevel = null;
  // step: the redraw follows a map step (several a second). The button itself is never replaced: focus and place stay.
  function sync(s, step = false) {
    const node = document.getElementById("profileChip");
    if (!node || !s) return;
    const level = levelKey(s);
    if (step && drawn && level === drawnLevel) return;
    drawnLevel = level;
    const c = chip(s), key = JSON.stringify(c);
    if (key === drawn) { node.hidden = false; return; }
    drawn = key;
    const text = (id, value) => { const n = document.getElementById(id); if (n.textContent !== value) n.textContent = value; };
    const face = document.getElementById("profileFace");
    if (face.getAttribute("src") !== portrait(c.icon)) face.setAttribute("src", portrait(c.icon));
    text("profileTitle", c.title || noTitle);
    text("profileName", c.name);
    text("profilePower", c.power);
    node.dataset.titled = String(!!c.title);
    node.setAttribute("aria-label", c.label);
    node.hidden = false;
  }

  // ── The sheet (plan §8.2, §5). The stat lines read the hero the character sheet reads.
  const fighting = run => !!run && (run.stage === "boss" || run.firstJourney === "boss");
  // A boss fight keeps the gear of the moment the challenge was pressed: true once the worn gear no longer builds that hero.
  const stale = (run, now) => fighting(run) && !!now &&
    (JSON.stringify(run.hero.bladeCombat) !== JSON.stringify(now.bladeCombat) || run.hero.intervalMs !== now.intervalMs);
  function reading(s, tier) {
    const G = game(), d = HeroSheet.data(s, tier), run = d.run, p = G.profilePower(s);
    let hero, maxHp, lifeParts;
    if (run) ({hero, maxHp, lifeParts} = run);
    else {
      ({hero, maxHp} = HeroSheet.outsideHero(s, tier, d.counts, d.level));
      lifeParts = G.mapSnapshot(s, {armorRule:2, heroLevel:G.heroLevel.BASE}).lifeParts; // the parts an entry seals (Game.entryHero)
    }
    const rows = p.units ? rules().stats(hero, maxHp, p.units, p.deps, lifeParts) : [];
    if (!run) { const life = rows.find(r => r.key === "life"); if (life) life.note = d.tier + "단계 입장 기준"; }
    return {d, rows, power:p.power, stale:stale(run, p.hero), highest:G.mapStatus(s).highest || 0};
  }
  function detail(s, tier) {
    const R = rules(), c = chip(s), {d, rows, power, stale:old, highest} = reading(s, tier);
    const share = Math.max(0, Math.min(100, Math.floor(100 * d.xp / d.need)));
    const line = r => '<li data-stat="' + r.key + '"><span>' + html(r.name) + (r.note ? '<small>' + html(r.note) + '</small>' : '') + '</span><b>' + html(r.value) + '</b></li>';
    return '<div class="pf-sheet" data-profile="detail">' +
      '<div class="pf-id"><button type="button" class="pf-facebtn" data-open="profile:icons" aria-label="프로필 그림 바꾸기">' +
        '<img class="pf-portrait" src="' + portrait(c.icon) + '" alt=""><small>바꾸기</small></button>' +
      '<div class="pf-idwords">' +
        '<button type="button" class="pf-line" data-open="profile:name" aria-label="이름 ' + html(c.name) + ', 이름 바꾸기"><b>' + html(c.name) + '</b><small>이름 바꾸기</small></button>' +
        '<button type="button" class="pf-line" data-open="profile:titles" aria-label="칭호 ' + html(c.title || "없음") + ', 칭호 고르기">' +
          (c.title ? '<b>' + html(c.title) + '</b>' : '<span>' + noTitle + '</span>') + '<small>칭호 고르기</small></button>' +
        '<p class="pf-lvline"><b>Lv.' + d.level + '</b><span class="pf-xp" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + share +
          '"><i style="width:' + share + '%"></i></span><small>' + R.whole(d.xp) + ' / ' + R.whole(d.need) + '</small></p>' +
        (d.pending > 0 ? '<p class="pf-points">포인트 ' + d.pending + ' · Lv 버튼에서 사용</p>' : '') +
      '</div></div>' +
      '<div class="pf-two"><p><small>전투력</small><b' + (power === null ? ' aria-label="전투력 확인 불가"' : '') + '>' + sword + (power === null ? "—" : R.whole(power)) + '</b></p>' +
        '<p><small>최고 스테이지</small><b' + (highest ? '' : ' data-none') + '>' + (highest ? highest + "단계" : "기록 없음") + '</b></p></div>' +
      '<p class="pf-hint">장비·레벨·포인트의 평타 힘 · 스킬과 속성은 빼고 셈</p>' +
      '<h3 class="pf-sub" id="pf-stats-title">능력치</h3>' +
      (old ? '<p class="pf-hint" data-profile-stale>보스전 중 · 능력치는 도전을 누른 때의 장비</p>' : '') +
      '<ul class="pf-stats" tabindex="0" aria-labelledby="pf-stats-title">' + (rows.map(line).join("") || '<li><span>능력치를 읽을 수 없습니다</span><b>—</b></li>') + '</ul>' +
      '<button type="button" class="pf-close" data-close>닫기</button></div>';
  }

  // ── The name window (plan §6). value: trimmed. ok: may be sent. same: nothing to send, the window only closes.
  // refuse: the refusal line shows — never for a single allowed character still being typed, unless a send was tried.
  function nameState(raw, current, tried = false) {
    const R = rules(), value = String(raw ?? "").trim(), ok = R.validName(value);
    // Too short so far, and the rule would take the same characters once there were enough of them (the rule is asked, not copied).
    const typing = [...value].length < R.nameLength.min && (!value || R.validName(value.repeat(R.nameLength.min)));
    return {value, ok, same:value === current, count:[...value].length, refuse:!ok && (tried || !typing)};
  }
  let draft = null, lastKey = "", composing = false;
  function nameWindow(s) {
    const R = rules(), current = R.nameOf(s), st = nameState(draft ?? current, current);
    return '<div class="pf-sheet" data-profile="name">' +
      '<label class="pf-input" for="profileNameInput"><span>새 이름</span><input id="profileNameInput" type="text" maxlength="' + R.nameLength.max +
        '" value="' + html(draft ?? current) + '" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-describedby="pf-name-hint pf-name-refusal"></label>' +
      '<p class="pf-hint pf-namehint" id="pf-name-hint"><span>' + R.nameLength.min + '~' + R.nameLength.max + '자 · 한글·영문·숫자</span><span id="pf-name-count">' + st.count + '/' + R.nameLength.max + '</span></p>' +
      '<p class="pf-refusal" id="pf-name-refusal" role="alert" data-profile-status>' + (st.refuse ? html(R.nameRefusal) : '') + '</p>' +
      '<div class="pf-actions"><button type="button" class="pf-close" data-profile-back>취소</button>' +
      '<button type="button" class="pf-main" data-profile-name' + (st.ok ? '' : ' disabled') + '>바꾸기</button></div></div>';
  }
  // Shows the typed value's state without redrawing the window (the input keeps its caret and the keyboard stays up).
  function nameTyped(tried = false) {
    const input = document.getElementById("profileNameInput");
    if (!input) return null;
    const R = rules(), st = nameState(input.value, R.nameOf(state), tried);
    draft = input.value;
    document.getElementById("pf-name-count").textContent = st.count + "/" + R.nameLength.max;
    document.getElementById("pf-name-refusal").textContent = st.refuse ? R.nameRefusal : "";
    document.querySelector("#modalBody [data-profile-name]").disabled = !st.ok;
    return st;
  }
  function sendName() {
    const st = nameTyped(true);
    if (!st || !st.ok) return;
    if (st.same) return back(); // the same name: no command, the window only closes
    send("profileName", st.value, "name");
  }

  // ── The title window (plan §7.2): held titles first, then the locked ones; a locked row has nothing to press.
  function titleWindow(s) {
    const R = rules(), worn = R.titleOf(s?.profile?.title)?.name || "";
    const row = t => '<li data-title="' + t.id + '"' + (t.held ? '' : ' data-locked') + (t.worn ? ' data-worn' : '') + '><span><b>' + html(t.name) + '</b><small>' + html(t.need) + '</small></span>' +
      (t.worn ? '<button type="button" class="pf-close" data-profile-title-clear aria-label="' + html(t.name) + ' 떼기">떼기</button>' :
        t.held ? '<button type="button" class="pf-main" data-profile-title="' + t.id + '" aria-label="' + html(t.name) + ' 달기">달기</button>' :
        '<em>잠김</em>') + '</li>';
    return '<div class="pf-sheet" data-profile="titles">' +
      '<p class="pf-now"><small>지금 칭호</small><b' + (worn ? '' : ' data-none') + '>' + html(worn || noTitle) + '</b></p>' +
      '<p class="pf-refusal" role="status" data-profile-status></p>' +
      '<ul class="pf-titles" tabindex="0" aria-label="칭호 목록">' + R.titleRows(s).map(row).join("") + '</ul>' +
      '<button type="button" class="pf-close" data-profile-back>닫기</button></div>';
  }

  // ── The picture window (plan §7.3): one row of four; the pressed one shows large, `이 그림 쓰기` settles it.
  let picked = null;
  function iconWindow(s) {
    const R = rules(), current = chip(s).icon, shown = R.icons.includes(picked) ? picked : current;
    const cell = (id, i) => '<li><button type="button" data-profile-pick="' + id + '" aria-pressed="' + (id === shown) + '" aria-label="그림 ' + (i + 1) + (id === current ? ', 사용 중' : '') + '">' +
      '<img src="' + portrait(id) + '" alt="">' + (id === current ? '<small>사용 중</small>' : '') + '</button></li>';
    return '<div class="pf-sheet" data-profile="icons">' +
      '<div class="pf-preview"><img class="pf-portrait" src="' + portrait(shown) + '" alt="고른 그림 ' + (R.icons.indexOf(shown) + 1) + '"></div>' +
      '<p class="pf-refusal" role="status" data-profile-status></p>' +
      '<ul class="pf-icons" aria-label="프로필 그림">' + R.icons.map(cell).join("") + '</ul>' +
      '<div class="pf-actions"><button type="button" class="pf-close" data-profile-back>닫기</button>' +
      '<button type="button" class="pf-main" data-profile-icon="' + shown + '"' + (shown === current ? ' disabled' : '') + '>이 그림 쓰기</button></div></div>';
  }

  // → [title, html] for ui.js modalDataContent. tier: the stage the character sheet reads outside a map.
  function content(s, key, tier) {
    if (key !== "profile:name" || lastKey !== key) draft = null;
    if (key !== "profile:icons") picked = null;
    lastKey = key;
    if (key === "profile:name") return ["이름 바꾸기", nameWindow(s)];
    if (key === "profile:titles") return ["칭호 고르기", titleWindow(s)];
    if (key === "profile:icons") return ["프로필 그림 바꾸기", iconWindow(s)];
    return ["내 프로필", detail(s, tier)];
  }

  // The window ui.js has open now (its own `modal`).
  const open = () => (typeof modal === "string" ? modal : "");
  // ── Focus (plan §8.2): a window opens on its title (the name window on its input, all selected); coming back to the
  // sheet lands on the line that was left.
  let returnTo = "";
  function focus(key) {
    const body = document.getElementById("modalBody"), title = document.getElementById("modalTitle");
    let target = null;
    if (key === "profile:name") { target = document.getElementById("profileNameInput"); target?.select(); }
    else if (key === "profile" && returnTo) target = body.querySelector('[data-open="profile:' + returnTo + '"]');
    returnTo = "";
    if (!target) { title.tabIndex = -1; target = title; }
    target.focus({preventScroll:true});
  }
  // From a window back to the sheet (취소, 닫기, Escape, a press outside).
  function back() {
    if (!sub(open())) return;
    returnTo = open().slice("profile:".length);
    showModal("profile");
  }
  // The command goes the way every command goes (ui.js act: the save lock, the save, the server path). A success comes
  // back to the sheet (act-modal-rules.js); the focus returns to the line it started from.
  function send(action, arg, from) {
    return Promise.resolve(act(action, arg)).then(() => { if (open() === "profile") { returnTo = from; focus("profile"); } });
  }
  // A press inside a profile window. → true when it was this file's.
  function click(d, button) {
    if (!owns(open())) return false;
    if ("profileBack" in d) { back(); return true; }
    if ("profileName" in d) { sendName(); return true; }
    if (d.profileTitle) { button.disabled = true; send("profileTitle", d.profileTitle, "titles"); return true; }
    if ("profileTitleClear" in d) { button.disabled = true; send("profileTitleClear", "", "titles"); return true; }
    if (d.profilePick) {
      picked = d.profilePick;
      displayModal();
      document.querySelector('#modalBody [data-profile-pick="' + picked + '"]')?.focus({preventScroll:true});
      return true;
    }
    if (d.profileIcon) { button.disabled = true; send("profileIcon", d.profileIcon, "icons"); return true; }
    return false;
  }
  // A refused command's message, shown in the open window (ui.js notify).
  function status(message) {
    const line = document.querySelector("#modalBody [data-profile-status]");
    if (line) line.textContent = message;
    return !!line;
  }
  if (typeof document !== "undefined") {
    document.addEventListener("compositionstart", e => { if (e.target.id === "profileNameInput") composing = true; });
    document.addEventListener("compositionend", e => { if (e.target.id === "profileNameInput") { composing = false; nameTyped(); } });
    // Hangul being composed is not judged until the composition ends.
    document.addEventListener("input", e => { if (e.target.id === "profileNameInput" && !composing && !e.isComposing) nameTyped(); else if (e.target.id === "profileNameInput") draft = e.target.value; });
    document.addEventListener("keydown", e => {
      if (e.target.id !== "profileNameInput" || e.key !== "Enter" || e.isComposing || composing) return;
      e.preventDefault();
      sendName();
    });
  }
  return {owns, sub, chip, gold, levelKey, sync, stale, nameState, modal:content, focus, back, click, status, noTitle};
})();
if (typeof module !== "undefined") module.exports = ProfileView;
