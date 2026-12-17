"use strict";

const ForgeItemView = (() => {
  const defaults = {kind:"", rarity:"", worn:""};
  const filter = {...defaults};
  let selected = "", position = 0, emptySlot = "", visible = [], shown = null;
  let selectionVersion = 0, pending = null;
  // The hammer ignores taps for a moment after a hit that changes what the next tap risks.
  let holdUntil = 0, riskTarget = "", ackFrom = 0, ackTimer = 0, vanish = null;
  const enterHoldMs = 800, destroyHoldMs = 1000, tapHoldMs = 400;
  // A destroy is shown on the picture of the item that is gone; the next item slides in when it ends.
  const vanishContactMs = 180, vanishMs = 660, vanishSlideMs = 240;

  const slotName = key => Game.outfit.slots.find(slot => slot.key === key)?.name || "무기";
  const itemName = q => ItemDisplay.label(q.item);
  const filtering = () => Object.values(filter).some(Boolean);
  function matches(entry) {
    return (!filter.kind || filter.kind === entry.kind) &&
      (!filter.rarity || filter.rarity === Game.blades.itemRarity(entry.item).key) &&
      (!filter.worn || (filter.worn === "on") === Boolean(entry.wornSlot));
  }
  function selectSlot(s, slot) {
    const entry = Game.forgeItems.list(s).find(it => it.wornSlot === slot);
    if (!entry || !matches(entry)) Object.assign(filter, defaults);
    selected = entry?.id || "";
    emptySlot = entry ? "" : slot;
    selectionVersion++;
  }
  function selectItem(s, id) {
    const entry = Game.forgeItems.list(s).find(item => item.id === id);
    if (!entry) return false;
    if (!matches(entry)) Object.assign(filter, defaults);
    selected = entry.id;
    emptySlot = "";
    selectionVersion++;
    return true;
  }
  function view(s) {
    const all = Game.forgeItems.list(s);
    visible = Game.firstJourney.growing(s) ? all.filter(item=>item.wornSlot==="weapon") : all.filter(matches);
    if (emptySlot) {
      const filled = all.find(it => it.wornSlot === emptySlot);
      if (filled) selectSlot(s, emptySlot);
    }
    if (!emptySlot) {
      let index = visible.findIndex(it => it.id === selected);
      if (index < 0) {
        index = selected ? Math.min(position, visible.length - 1) : visible.findIndex(it => it.wornSlot === "weapon");
        index = Math.max(0, index);
      }
      position = index;
      selected = visible[index]?.id || "";
    }
    shown = selected && !emptySlot ? Game.forgeItems.quote(s, selected) : null;
    if (!shown && !emptySlot) {
      return '<div class="columns forge-layout forge-empty-results"><div class="stage-side">' +
        BladeView.switches("") + '<div class="forge-empty-message"><b>조건에 맞는 장비가 없습니다</b>' +
        '<button class="action" data-forge-reset>필터 초기화</button></div></div></div>';
    }
    const slot = shown?.wornSlot || emptySlot || (shown.type === "outfit" ? Game.compareGear(s,shown.item,"outfit").slot : shown.kind);
    gear = slot === "weapon" ? "weapon" : "armor";
    forgeOutfitSlot = slot === "weapon" || slot === "chest" ? "" : slot;
    if (forgeOutfitSlot) return OutfitView.forge(s,slot,shown);
    return gear === "weapon" ? BladeView.forge(s,shown) : BladeView.armor(s,shown);
  }
  const canStep = () => visible.length > (emptySlot ? 0 : 1);
  function neighborIndex(direction) {
    const index = emptySlot ? (direction > 0 ? -1 : 0) : position;
    return (index + direction + visible.length) % visible.length;
  }
  function directionTo(id) {
    const index = visible.findIndex(entry => entry.id === id);
    if (index < 0 || index === position && !emptySlot) return 0;
    if (emptySlot) return index <= visible.length / 2 ? 1 : -1;
    const forward = (index - position + visible.length) % visible.length;
    return forward <= visible.length / 2 ? 1 : -1;
  }
  function step(direction) {
    if (!canStep()) return;
    position = neighborIndex(direction);
    selected = visible[position].id;
    emptySlot = "";
    selectionVersion++;
    render();
  }
  function detailKey(q) {
    if (q.type === "outfit") return "outfit:item:" + q.id + (q.wornSlot ? ":" + q.wornSlot : "");
    if (q.wornSlot) return q.type === "chest" ? "bladeArmorInfo" : "bladeInfo";
    return (q.type === "chest" ? "bladeArmorItem-" : "bladeItem-") + q.id;
  }
  function strike(s,q) {
    if (q.type === "blade" && q.item.level >= 20 && Game.weaponGrowth?.(s,q.id)) return Game.weaponGrowth(s,q.id).canPromote ? openBtn("affix:growth:"+q.id,controlArt("hammer")+"승급<small>특성과 옵션 유지</small>","primary") : AffixView.growthButton(s,q.id);
    const chest = q.type === "chest";
    if (q.item.finalTrial && q.wornSlot)
      return openBtn(chest ? "bladeArmorFinal" : "bladeFinal", icon("hammer")+"돌파 계속<small>+20 마감</small>","primary");
    if (q.item.level === 20 && q.wornSlot && q.type !== "outfit")
      return openBtn(chest ? "bladeArmorCollection" : "bladeCollection",icon("check")+"강화 완료<small>+20 · 교체</small>","primary");
    // The first journey's cap (pd-approval.md condition 1): the button says it is locked; the sentence stands over the odds.
    const fee = q.lockBlocked ? "잠금 중" : capped(q) ? "+" + Game.firstJourney.swordCap + " 잠김" : q.enhanceBlocked ? escapeHtml(q.enhanceBlocked) : q.journeyMaterial ? "흉갑 강화 재료 1개" :
      fmt(q.cost) + " G" + (s.gold < q.cost ? " · 부족 " + fmt(q.cost - s.gold) + " G" : "");
    const blocked = q.enhanceBlocked || s.gold < q.cost;
    // The first risky hit of a save opens the notice instead of striking.
    const target = !blocked && q.risk?.noticeNeeded ? 'data-forge-preview="risk"' : 'data-forge-action="forgeItemEnhance"';
    const name = capped(q) || q.lockBlocked ? ' aria-label="강화 · ' + escapeHtml(q.enhanceBlocked) + '"' :
      q.success !== undefined ? ' aria-label="강화 · ' + fee + ' · 판정 확률 ' + oddsText(q.baseOdds) + '"' : "";
    return '<button class="primary" ' + target + (blocked ? " disabled" : "") + name +
      '>' + controlArt("hammer") + '강화<small>' + fee + '</small></button>';
  }
  const stoneLoss = q => '파괴되면 각성석 ' + Game.salvage.format(q.refund) + '개도 사라집니다';
  const capped = q => !!q.enhanceBlocked && q.enhanceBlocked === Game.firstJourney.swordCapReason;
  const oddsText = q => "성공 " + pct(q.success) + " · 유지 " + pct(q.hold) + " · 하락 " + pct(q.drop || 0) + " · 파괴 " + pct(q.destroy);

  // All ordinary equipment shares the same four-result quote; promotion retains its own meter.
  function odds(q) {
    const growth=q.type === "blade" && q.item.level >= 20 && Game.weaponGrowth?.(state,q.id);
    if(growth) return growth.canPromote ? '<b>승급 준비 완료</b><span>현재 +'+fmt(growth.level)+'</span>' : growth.canForge ? '<b>'+(growth.grade >= 3 ? '최종 승급 완료 · 최고 단계 기록' : '승급까지 +'+fmt(growth.level)+' / +'+fmt(growth.threshold))+'</b><div class="odds-bar"><i class="odds-success" style="width:'+pct(growth.success)+'"></i></div><span>성공 '+pct(growth.success)+' · 전투 변화 0</span>' : '<b>최종 재련 완료</b>';
    if (q.item.level >= 20) return '<b>일반 강화 완료 · +20</b>';
    // No odds for a strike that cannot be made: the reason in their place.
    if (capped(q)) return '<b>판정 +' + q.item.level + ' → +' + (q.item.level + 1) + '</b><span class="forge-cap" data-enhance-cap>' +
      escapeHtml(q.enhanceBlocked) + '</span>';
    // A locked piece is not struck while the strike could destroy it; the lock is undone here, away from the hammer.
    if (q.lockBlocked) return '<b class="forge-lock-step">판정 +' + q.item.level + ' → +' + (q.item.level + 1) + '</b><span class="forge-lock-note">' +
      escapeHtml(q.enhanceBlocked) + '</span><button type="button" class="action forge-unlock" data-gear-lock="' + escapeHtml(q.id) +
      '" aria-pressed="true">' + EquipmentTooltip.lockIcon + '잠금 풀기</button>' + forgeGuardButton(state);
    const raw = q.baseOdds;
    const bar = '<b>판정 +' + q.item.level + ' → +' + (q.item.level + 1) + '</b><div class="odds-bar" aria-hidden="true">' +
      [['success',raw.success],['hold',raw.hold],['drop',raw.drop],['destroy',raw.destroy]].map(([key,value]) =>
        value > 0 ? '<i class="odds-' + key + '" style="width:' + pct(value) + '"></i>' : '').join('') + '</div>';
    return bar + '<span class="forge-four-odds"><span>성공 ' + pct(raw.success) + ' · 유지 ' + pct(raw.hold) +
      '</span><span' + ((raw.drop || raw.destroy) ? ' class="forge-loss-odds"' : '') + '>하락 ' + pct(raw.drop) + ' · 파괴 ' + pct(raw.destroy) + '</span></span>' +
      (q.destroy > 0 && q.refund ? '<span class="forge-stone-loss">' + stoneLoss(q) + '</span>' : '') + (q.enhanceBlocked ? '' : forgeGuardButton(state));
  }

  function hold(outcome, before, after) {
    // The scene notice's 확인 sits over the hammer, so a second tap right after it must not strike either.
    // Any hit that leaves the next one able to destroy the item pauses the hammer, whatever its own result was
    // (a success into a risk level, or the last guard spent on a held result).
    const ms = (outcome === "destroy" || outcome === "drop") ? destroyHoldMs : outcome === "ack" || (!(before > 0) && after > 0) ? enterHoldMs : 0;
    if (ms) holdUntil = Math.max(holdUntil, performance.now() + ms);
  }
  const held = () => performance.now() < holdUntil;
  // A tap during the hold keeps it going: only a hand that has paused strikes next.
  function deferTap() { holdUntil = Math.max(holdUntil, performance.now() + tapHoldMs); }
  // Ways past this level with no destroy roll, each with what a failure costs.
  function safePaths(q) {
    const {paths} = q.risk, rows = [];
    if (state.charms[1]) rows.push(["대장장이의 가호", "파괴를 막을 때만 1개 소모"]);
    if (state.charms[2]) rows.push(["신의 가호", "무료 강화 1회당 1개 · 하락과 파괴 방지"]);
    if (paths.permit) rows.push(["장인의 보증", "이 강화 1회 성공 보장 · 파괴 없음 · 1회 소모"]);
    const choices = paths.breakthrough.length ? Breakthrough.choices(q.item, Game.price) : [];
    for (const {key, count, fee} of choices) {
      if (!paths.breakthrough.includes(key)) continue;
      const text = key === "edge" ? "실패하면 +" + (q.item.level - 1) + "로 하락 · 1회 " + fmt(fee) + " G" :
        key === "ward" ? "실패하면 제련비 소모, +" + q.item.level + " 유지 · 1회 " + fmt(fee) + " G" :
        "재료를 채우면 확정 · 납품 " + Breakthrough.rules(count).goal + "점(" +
          Object.values(Breakthrough.materials).map(m => m.name + " " + m.points + "점").join(" · ") + ")";
      rows.push([Breakthrough.methods[key].name, text]);
    }
    return rows;
  }
  const noPathReason = {
    outfit: "착용 칸 장비에는 보증과 돌파가 없습니다.",
    process: "제작 공정을 마치지 않아 보증 대상이 아닙니다.",
    noPermit: "장인의 보증을 보유하고 있지 않습니다.",
    deployed: "사냥터에 배치한 무기는 회수해야 보증을 쓸 수 있습니다.",
    notWorn: "착용하면 +19 돌파를 쓸 수 있습니다.",
    noMark: "공정 특성이 없어 +19 돌파를 쓸 수 없습니다.",
  };
  const pathList = rows => '<ul class="forge-risk-paths">' + rows.map(([name, text]) =>
    '<li><b>' + name + '</b><span>' + text + '</span></li>').join("") + '</ul>';
  // A running hunt keeps the numbers it started with; a fight waiting on the power check is compared again.
  const huntingNote = q => !q.hunting ? "" : desc(state.hunt?.powerHeld ?
    "멈춘 전투에 쓰는 장비입니다. 파괴되면 바뀐 장비로 전투력을 다시 비교합니다." :
    "지금 사냥에 쓰는 장비입니다. 파괴되어도 이번 사냥은 지금 능력치로 끝까지 싸우고, 다음 사냥부터 바뀐 장비로 싸웁니다.");
  const resetNote = q => '<p class="forge-risk-reset">파괴되면 이 장비는 사라집니다. 돌려받는 것은 없습니다.' +
    (q.refund ? ' ' + stoneLoss(q) + '.' : '') + '</p>';
  // What goes with the item, without its name: the level alone when it carries nothing else.
  function lostParts({item, type}) {
    const marks = type === "outfit" ? 0 : item.marks?.length || 0, lines = item.mods?.length || 0;
    // The grade line is the one the item's summary already uses (item level or base grade, unique, corrupted).
    const parts = [ItemDisplay.metadata(item), lines ? "옵션 " + fmt(lines) + "줄" : "", marks ? "특성 " + fmt(marks) + "개" : "",
      item.grind?.length ? "연마" : "", item.luckUsed || item.lungUsed || item.soulChoice ? "영혼각인" : "",
      item.inherited ? "전승 옵션" : ""].filter(Boolean);
    return parts.length ? parts.join(" · ") : "강화 +" + item.level;
  }
  function lossLines(q) {
    const {after} = q.risk;
    const next = !after ? "" : after.fate === "emptied" ? "칸이 빕니다" :
      escapeHtml(after.name) + " +" + after.level + (after.fate === "granted" ? " 지급" : "");
    return line("잃는 것", '<span class="forge-risk-lost" data-tone="down">' + escapeHtml(lostParts(q)) + '</span>') +
      (next ? line("파괴 뒤 착용", '<span class="forge-risk-after">' + next + '</span>') : "");
  }
  // The risk block that leads the detail of a level that can reset the item.
  function riskDetail(q) {
    const rows = safePaths(q), {paths} = q.risk;
    const table = [];
    for (let level = 0; level < 20; level++) {
      const {success,hold,drop,destroy} = EnhancementEconomy.quote(level);
      table.push('<tr' + (level === q.item.level ? ' aria-current="true"' : '') + '><th scope="row">+' + level + '</th><td>' + pct(success) +
        '</td><td>' + pct(hold) + '</td><td>' + pct(drop) + '</td><td>' + pct(destroy) + '</td></tr>');
    }
    const breakthrough = paths.breakthrough.length ?
      openBtn(q.type === "chest" ? "bladeArmorFinal" : "bladeFinal", icon("hammer") + "돌파 방식 선택", "action") : "";
    const permit = paths.permit ?
      '<button class="action" data-forge-preview="permit">성공 보장 사용 · ' + fmt(q.baseCost) + ' G</button>' : "";
    return '<section class="forge-risk-detail" aria-label="강화 파괴">' +
      line("강화 파괴", '<b data-tone="down">이번 강화 파괴 ' + pct(q.destroy) + '</b>') + resetNote(q) + lossLines(q) +
      line("보호 전 판정", oddsText(q.baseOdds)) + line("장착 보호",forgeGuardMode(state)) +
      (rows.length ? '<h3>파괴 없는 경로</h3>' + pathList(rows) + breakthrough + permit :
        '<p class="forge-risk-none"><b>파괴 없는 경로 없음</b> ' + noPathReason[paths.reason] + '</p>') + huntingNote(q) +
      '<details class="forge-risk-table"><summary>가호 미장착 시 단계별 강화 확률</summary><table class="loot-table"><thead><tr><th>단계</th><th>성공</th><th>유지</th><th>하락</th><th>파괴</th></tr></thead><tbody>' +
      table.join("") + '</tbody></table>' +
      '</details></section>';
  }
  function decorate(s,layout) {
    if (archiveBlade || !layout.querySelector(".forge-slot-switch")) return;
    if (riskTarget && (riskTarget !== shown?.id || !shown?.risk?.noticeNeeded)) riskTarget = "";
    if (riskTarget) mountRiskNotice(layout);
    else clearTimeout(ackTimer);
    layout.classList.add("forge-item-browser");
    const stage = layout.querySelector(".stage-side");
    const scene = stage.querySelector(".scene");
    const q = shown;
    if(s.artisanCache?.status==='claimed'){
      const help=layout.querySelector('.forge-help');
      if(help){help.textContent='보증';help.dataset.artisanHeld='';help.setAttribute('aria-label','장비 능력과 장인의 보증 사용 조건');}
    }
    function arrow(direction,label) {
      return '<button type="button" data-forge-step="' + direction + '" aria-label="' + label + '"' +
        (canStep() ? "" : " disabled") + '>' + icon("arrow-left") + '</button>';
    }
    const number = emptySlot ? "빈 부위" : fmt(position + 1) + " / " + fmt(visible.length);
    scene.insertAdjacentHTML("afterbegin",'<span class="forge-item-pager">' + number + '</span>');
    const stat = layout.querySelector(".forge-readout > .line");
    const center = document.createElement("div");
    center.className = "forge-step-stat";
    center.append(...stat.childNodes);
    stat.classList.add("forge-step-row");
    stat.append(center);
    stat.insertAdjacentHTML("afterbegin",arrow(-1,"이전 장비"));
    stat.insertAdjacentHTML("beforeend",arrow(1,"다음 장비"));
    const track = document.createElement("div");
    track.className = "forge-slide-track";
    track.append(makeSlide(s,scene,q));
    scene.append(track);
    // The piece in the middle opens the same sheet the bag opens for it.
    const art = q && inspectKey(q) && track.querySelector(":scope > .forge-slide > :is(canvas, .outfit-art, .ff-forge-equipment)");
    if (art) {
      art.dataset.forgeInspect = inspectKey(q);
      art.tabIndex = 0;
      art.setAttribute("role","button");
      art.setAttribute("aria-haspopup","dialog");
      art.setAttribute("aria-label",itemName(q) + " 정보 보기");
      art.removeAttribute("aria-hidden");
    }
  }
  // The bag's key for the shown piece (inventory-view.js entries, outfit-view.js entries).
  function inspectKey(q = shown) {
    if (!q || q.item?.firstJourneyEmpty) return "";
    if (q.type === "outfit") return "outfit:item:" + q.id;
    return "inventory-" + (q.type === "chest" ? "huntarmor-" : "blade-") + q.id;
  }
  let swipedAt = -Infinity, inspected = "";
  // The key rides on the drawn piece, so a tap opens what the player sees.
  function inspect(art) {
    const key = art.dataset.forgeInspect;
    if (!key || modal || !art.isConnected) return;
    cancelSwipe();
    inspected = key;
    showModal(key,art);
  }
  document.addEventListener("click", event => {
    const art = event.target.closest?.(".forge-item-browser [data-forge-inspect]");
    // A drag that moved the slide is not a tap on the piece.
    if (art && event.timeStamp - swipedAt > 400) inspect(art);
  });
  document.addEventListener("keydown", event => {
    if ((event.key !== "Enter" && event.key !== " ") || event.repeat) return;
    const art = event.target.closest?.(".forge-item-browser [data-forge-inspect]");
    if (!art) return;
    event.preventDefault();
    inspect(art);
  });
  function makeSlide(s,surface,q) {
    const slide = document.createElement("div");
    slide.className = "forge-slide";
    slide.toggleAttribute("data-empty", !q);
    slide.append(...surface.querySelectorAll(":scope > :is(canvas, .outfit-art, .ff-forge-equipment, .caption)"));
    if (q) {
      surface.querySelector(".location")?.remove();
      slide.querySelector(".caption").insertAdjacentHTML("beforeend",summary(s,q));
    }
    return slide;
  }
  function previewSlide(direction) {
    const q = Game.forgeItems.quote(state,visible[neighborIndex(direction)].id);
    const template = document.createElement("template");
    const artwork = q.type === "outfit" ? OutfitView.art(q.kind) : BladeView.sceneArt(q.item);
    const sprite = artwork ? "" : BladeView.sprite(q.item);
    template.innerHTML = scene("forge",itemName(q),"","",sprite,0,null,artwork,q.item);
    const slide = makeSlide(state,template.content.firstElementChild,q);
    placePreview(slide,direction);
    return slide;
  }
  function placePreview(slide,direction) {
    slide.setAttribute("aria-hidden","true");
    slide.style.transform = "translateX(" + direction * 100 + "%)";
  }
  // BC1 (design-boss-challenge.md 확인 4, 안 A): `· +13이면 +26` beside a weaker piece that wins at the worn piece's level
  // (`· 맞추면 +97` when awakening was evened too).
  function sameLevel(s,q) {
    const found = GearCompareView.sameLevel(s,q.item,q.type);
    return found ? ' <i data-tone="up" data-same-level>· ' + GearCompareView.evenedShort(found) + ' +' + fmt(found.gain) + '</i>' : '';
  }
  function summary(s,q) {
    const c = Game.compareGear(s,q.item,q.type);
    const delta = c.delta === 0 ? "0" : (c.delta < 0 ? "−" : "+") + fmt(Math.abs(c.delta));
    const baseline = q.kind === "ring" ? slotName(c.slot) + " 대비" : "착용 대비";
    // A weapon's interval and one hit open the summary (hand-over §7.5).
    const compactLevel = ItemDisplay.equipmentLevel(q.item) || ItemDisplay.baseGrade(q.item);
    const grade = (q.type === "blade" ? BladeView.hitMark(s,q.item) + " · " : "") + Game.blades.itemRarity(q.item).name + " · " + ItemDisplay.meta(q.item);
    const status = q.wornSlot ? (q.kind === "ring" ? slotName(q.wornSlot) + " 착용" : "착용 중") : (q.disposeBlocked ? "미착용 · " + (q.locked ? "잠금" : q.disposeBlocked) : "미착용");
    return '<div class="forge-item-summary"><span>' + grade + ' · <span class="forge-item-state">' + status + '</span></span>' +
      (compactLevel ? '<span class="forge-item-compact-level">' + compactLevel + '</span>' : '') + '<span>점수 <b>' +
      fmt(c.score) + '</b> <i data-tone="' + (c.delta > 0 ? "up" : c.delta < 0 ? "down" : "same") + '">' +
      baseline + ' ' + delta + '</i>' + sameLevel(s,q) + '</span><span class="forge-item-value">' + icon("coins") + '가치 <b>' + fmt(q.value) +
      ' G</b></span></div>';
  }
  let swipe = null;
  let settling = null;
  const translate = x => "translate3d(" + x + "px,0,0)";

  function clearSettle() {
    if (!settling) return;
    const {animation,preview} = settling;
    settling = null;
    animation.cancel();
    preview?.remove();
  }
  function cancelSwipe() {
    const active = swipe;
    swipe = null;
    if (active) {
      if (active.surface.hasPointerCapture(active.pointer)) active.surface.releasePointerCapture(active.pointer);
      active.track.style.removeProperty("transform");
      active.preview?.remove();
    }
    clearSettle();
  }
  function settle(track,offset,preview,duration) {
    track.style.removeProperty("transform");
    const animation = track.animate([{transform:translate(offset)},{transform:translate(0)}],{
      duration, easing:"cubic-bezier(.2,.75,.22,1)"
    });
    const transition = {animation,preview,track};
    settling = transition;
    animation.finished.then(() => {
      if (settling === transition) clearSettle();
    }, () => {});
  }
  function moveTrack(active,offset) {
    active.offset = Math.max(-active.width,Math.min(active.width,offset));
    const direction = active.offset < 0 ? 1 : -1;
    if (active.direction !== direction) {
      active.preview?.remove();
      active.direction = direction;
      active.preview = previewSlide(direction);
      active.track.append(active.preview);
    }
    active.track.style.transform = translate(active.offset);
  }
  document.addEventListener("pointerdown", event => {
    const surface = event.target.closest(".forge-item-browser .scene");
    if (!surface || event.target.closest("button") || !event.isPrimary || event.button !== 0 || modal || !canStep() || swipe) return;
    const track = surface.querySelector(".forge-slide-track");
    const from = settling?.track === track ? track.getBoundingClientRect().left - surface.getBoundingClientRect().left : 0;
    swipe = {
      surface, track, pointer:event.pointerId, width:track.clientWidth,
      x:event.clientX, y:event.clientY, movedX:event.clientX, movedAt:event.timeStamp,
      speed:0, from, offset:0, horizontal:false, motion:motionEnabled()
    };
    // Re-grab an in-flight slide at its current position.
    clearSettle();
    if (from) moveTrack(swipe,from);
  });
  document.addEventListener("pointermove", event => {
    const active = swipe;
    if (!active || event.pointerId !== active.pointer) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    if (!active.horizontal) {
      if (Math.max(Math.abs(dx),Math.abs(dy)) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx)) return cancelSwipe();
      if (Math.abs(dx) < Math.abs(dy) * 1.25) return;
      active.horizontal = true;
      active.surface.setPointerCapture(active.pointer);
    }
    if (event.clientX !== active.movedX) {
      active.speed = (event.clientX - active.movedX) / Math.max(1,event.timeStamp - active.movedAt);
      active.movedX = event.clientX;
      active.movedAt = event.timeStamp;
    }
    if (active.motion) moveTrack(active,active.from + dx);
  });
  function releaseSwipe(event) {
    const active = swipe;
    if (!active || event.pointerId !== active.pointer ||
        event.type === "lostpointercapture" && event.target !== active.surface) return;
    swipe = null;
    if (active.horizontal) swipedAt = event.timeStamp;
    const dx = event.clientX - active.x;
    const released = event.type === "pointerup" && active.horizontal && !modal;
    const flick = Math.abs(dx) >= 20 && event.timeStamp - active.movedAt < 80 &&
      Math.sign(dx) * active.speed >= .45;
    const advance = released && (Math.abs(dx) >= Math.min(72,active.width * .22) || flick);
    if (!advance) {
      if (active.offset && active.motion) settle(active.track,active.offset,active.preview,190);
      else {
        active.track.style.removeProperty("transform");
        active.preview?.remove();
      }
      return;
    }
    const direction = dx < 0 ? 1 : -1;
    const outgoing = active.track.firstElementChild;
    const motion = active.motion && motionEnabled();
    step(direction);
    if (motion) {
      const track = document.querySelector(".forge-item-browser .forge-slide-track");
      placePreview(outgoing,-direction);
      track.append(outgoing);
      const travel = Math.max(0,-direction * active.offset / active.width);
      const offset = direction * (1 - travel) * track.clientWidth;
      settle(track,offset,outgoing,240);
    }
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"])
    document.addEventListener(type,releaseSwipe);
  addEventListener("blur",cancelSwipe);

  function equipButton(q) {
    const ring = q.kind === "ring";
    const attr = ring ? 'data-forge-preview="equip" aria-haspopup="dialog"' :
      'data-forge-action="forgeItemEquip" data-equip-slot="' + q.equipTargets[0].slot + '"';
    const blocked = q.equipBlocked ? ' disabled title="' + escapeHtml(q.equipBlocked) + '" aria-label="착용 · ' + escapeHtml(q.equipBlocked) + '"' : "";
    return '<button class="action thumb-equip" ' + attr + blocked + '>' + controlArt("equip") + '<span>착용</span></button>';
  }
  function disposalButtons() {
    if (!shown) return "";
    const actions = [["sell","hand-coins","판매"],["salvage","pickaxe","분해"]];
    return '<nav class="ui-forge-rail forge-dispose-rail" aria-label="표시 장비 처분">' +
      actions.map(([mode,ico,name]) => '<button data-forge-preview="' + mode + '" aria-label="' + name +
        (shown.disposeBlocked ? ' · ' + escapeHtml(shown.disposeBlocked) : '') + '"' +
        (shown.disposeBlocked ? ' disabled title="' + escapeHtml(shown.disposeBlocked) + '"' : '') + '>' + icon(ico) + '<span>' + name +
        '</span></button>').join("") + '</nav>';
  }
  function filterField(id,title,choices) {
    const parts = id === "kind";
    return '<div class="forge-filter-field" data-filter-field="' + id + '" role="group" aria-label="' + title + '">' +
      (parts ? "" : '<span class="forge-filter-label" aria-hidden="true">' + (id === "worn" ? "착용" : title) + '</span>') +
      choices.map(([value,label]) => {
        const art = !parts ? "" : value === "weapon" ? controlArt("hunt") : OutfitView.art(value === "chest" ? "armor" : value);
        return '<button type="button" data-forge-filter="' + id +
        '" data-filter-value="' + value + '" aria-pressed="' + (value === filter[id]) + '">' +
        art + label + '<span class="forge-filter-check" aria-hidden="true">✓</span></button>';
      }).join("") + '</div>';
  }
  function filterCount() {
    return '장비 ' + fmt(visible.length) + '개';
  }
  function modalContent(key) {
    if (key === "forgeItem:filter") {
      const kinds = [["weapon","무기"],["chest","흉갑"],...Game.outfit.slots.filter(o=>o.kind!=="armor" && o.key!=="ring2").map(o=>[o.kind,o.kind === "ring" ? "반지" : o.name])];
      return ["장비 필터", '<output class="forge-filter-count" aria-live="polite">' + filterCount() + '</output>' +
        filterField("kind","부위",kinds) +
        filterField("rarity","등급",[["normal","일반"],["magic","매직"],["rare","레어"],["unique","유니크"]]) +
        filterField("worn","착용 상태",[["on","착용 중"],["off","미착용"]]) +
        '<div class="forge-filter-footer"><button type="button" data-forge-reset>초기화</button>' +
        '<button type="button" data-close>닫기</button></div>'];
    }
    const q = pending;
    if(key==='forgeItem:permit'&&q){
      const eligible=q.permitApplies&&q.permitId;
      const enough=state.gold>=q.baseCost;
      if(!eligible)return ['장인의 보증 사용 조건',line('선택 장비',ItemDisplay.name(q.item) + ItemDisplay.meta(q.item))+
        desc(q.enhanceBlocked||'일반 +3~+18 무기·흉갑 중 성공률 100% 미만인 적격 장비만 사용할 수 있습니다. 공정·마지막 돌파는 제외됩니다.')+
        desc('보증은 소모되지 않습니다. 대장간에서 다른 적격 장비를 선택해 상세를 확인하세요.')+'<button class="action" data-close>닫기</button>'];
      return ['장인의 보증 사용',line('선택 장비',ItemDisplay.name(q.item) + ItemDisplay.meta(q.item))+
        line('강화 결과','+'+q.item.level+' → +'+(q.item.level+1)+' · 성공 보장')+
        (q.risk?line('보호 전 판정',oddsText(q.baseOdds)):'')+
        line('정상 강화비',fmt(q.baseCost)+' G'+(!enough?' · 골드 부족':''))+
        desc('장인의 보증 1회를 사용합니다. 가호는 보관하고 정상 강화비를 냅니다.'+(q.risk?' 보증으로 강화하면 파괴 판정이 없습니다.':''))+
        '<div class="forge-dialog-actions"><button class="action" data-close>취소</button><button class="primary" data-forge-action="forgeItemEnhance" data-forge-permit'+
        (!eligible||!enough?' disabled':'')+'>성공 보장 사용<small>'+fmt(q.baseCost)+' G · 보증 1회 소모</small></button></div>'];
    }
    if (key === "forgeItem:equip" && q) {
      const baseline = Game.compareGear(state,q.item,"outfit").slot;
      const choices = q.equipTargets.map(({slot}) => {
        const c = Game.compareGear(state,q.item,"outfit",slot);
        const current = c.current ? ItemDisplay.name(c.current) + ItemDisplay.meta(c.current) : "빈칸";
        const delta = (c.delta > 0 ? "+" : c.delta < 0 ? "−" : "") + fmt(Math.abs(c.delta));
        return '<button class="action forge-ring-choice" data-forge-action="forgeItemEquip" data-equip-slot="' + slot + '">' +
          '<b>' + slotName(slot) + (slot === baseline ? ' <small class="forge-ring-baseline">비교 기준</small>' : '') + '</b><span>' + current + '</span><small>점수 차이 ' + delta + '</small></button>';
      });
      return ["반지 착용 위치", line("착용할 반지",ItemDisplay.name(q.item) + ItemDisplay.meta(q.item)) +
        '<div class="forge-ring-choices">' + choices.join("") + '</div><button class="action" data-close>취소</button>'];
    }
    const sell = key === "forgeItem:sell";
    if (!q) return ["장비 확인", desc("대장간에서 장비를 다시 선택하세요.")];
    const verb = sell ? "판매" : "분해";
    return ["장비 " + verb, line("선택한 장비",ItemDisplay.name(q.item) + ItemDisplay.meta(q.item)) +
      (sell ? line("받는 골드",fmt(q.value) + " G") + (q.refund ? desc("넣어 둔 각성석 " + Game.salvage.format(q.refund) + "개는 돌려받습니다.") : "") :
        EquipmentTooltip.salvageLines(state,q)) +
      desc(q.disposeBlocked || "강화 단계와 옵션을 포함해 이 장비 한 개가 사라집니다.") +
      '<div class="forge-dialog-actions"><button class="action" data-close>취소</button><button class="primary" data-forge-action="' +
      (sell ? "forgeItemSell" : "forgeItemSalvage") + '"' + (q.disposeBlocked ? " disabled" : "") + '>' + verb + ' 확정</button></div>'];
  }
  function filterChange(key, value) {
    if (key) filter[key] = filter[key] === value ? "" : value;
    else Object.assign(filter, defaults);
    emptySlot = "";
    selectionVersion++;
    render();
    if (modal === "forgeItem:filter") {
      const body = el("modalBody");
      for (const button of body.querySelectorAll("[data-forge-filter]")) {
        button.setAttribute("aria-pressed", filter[button.dataset.forgeFilter] === button.dataset.filterValue);
      }
      body.querySelector("output").textContent = filterCount();
    } else {
      el("screen").querySelector('[data-open="forgeItem:filter"]')?.focus({preventScroll:true});
    }
  }
  function preview(mode,button) {
    if (!shown || !["sell","salvage","equip","permit","risk"].includes(mode)) return;
    if (mode === "risk") return openRiskNotice();
    pending = structuredClone(shown);
    showModal("forgeItem:" + mode, button);
  }
  function request(action,slot,fromScreen,usePermit=false) {
    const quote = fromScreen ? shown : pending;
    if (!quote) return null;
    const base = {id:quote.id, token:quote.token};
    if(usePermit) return action==='forgeItemEnhance'&&quote.permitApplies&&quote.permitId?{...base,permitId:quote.permitId}:null;
    if (action !== "forgeItemEquip") return base;
    const target = quote.equipTargets.find(option => option.slot === slot);
    return target && {...base,...target};
  }
  function guard(action,id,version,permitId) {
    const source = {forgeItemEnhance:"", forgeItemEquip:shown?.kind === "ring" ? "forgeItem:equip" : "", forgeItemSell:"forgeItem:sell",forgeItemSalvage:"forgeItem:salvage"}[action];
    const permit=action==='forgeItemEnhance'&&permitId;
    return version === selectionVersion && current() === "forge" && phonePage("forge") === "work" && !archiveBlade &&
      modal === (permit?'forgeItem:permit':source) && selected === id && (!permit||pending?.permitId===permitId);
  }
  // Adds what only the forge knows to the shown item's detail: the destroy risk first, the permit last.
  function detail(s,key,content) {
    if(!shown||key!==detailKey(shown)||current()!=='forge'||phonePage('forge')!=='work')return content;
    const q=Game.forgeItems.quote(s,shown.id);
    if(!q)return content;
    let body=content[1];
    if(q.risk)body=riskDetail(q)+body;
    // A usable permit is offered inside the risk block; otherwise it keeps its place at the end.
    if(s.artisanCache?.status==='claimed'&&!q.risk?.paths.permit)
      body+='<section class="artisan-permit-detail"><b>장인의 보증 1회 보유</b><p>정상 골드 비용을 내고 적격 일반 강화 한 번의 성공을 보장합니다.</p>'+
        '<button class="action" data-forge-preview="permit">'+(q.permitApplies?'성공 보장 사용 · '+fmt(q.baseCost)+' G':'보증 사용 조건')+'</button></section>';
    return [content[0],body,...content.slice(2)];
  }
  function copyDetailId(key) {
    return /^(?:inventory-(?:blade|huntarmor)-|outfit:item:)([abg]\d+)(?::[a-z0-9]+)?$/.exec(key)?.[1] || '';
  }
  // docs/awaken-early/plan.md §4.1: every weapon and chest piece has the button in the same place; one that cannot awaken
  // keeps it unpressable with the reason. The other reasons are told in the awakening window.
  function awakeningDetail(s,key,content) {
    const id=copyDetailId(key), row=/(<div class="equipment-action-row">.*?)<\/div>/s;
    if(!/^[ab]/.test(id) || !row.test(content[1]) || !Game.awakening.open(s))return content;
    const q=Game.awakening.quote(s,id), item=q.item;
    if(!item || !item.unique && !Game.awakening.managed(item))return content;
    const why=item.unique ? "유니크 불가" : !q.stat ? "보호 장비" : item.corrupted && !q.rank ? "타락 불가" : "";
    const action='<button type="button" class="action awakening-entry"'+(why ? " disabled" : ' data-open="awakening:'+escapeHtml(id)+'"')+
      '><span>각성</span><small>'+(why || fmt(q.rank)+'회')+'</small></button>';
    return [content[0],content[1].replace(row,(_,actions)=>actions+action+'</div>'),...content.slice(2)];
  }
  function copyDetail(s,key,content,receipt) {
    const id=copyDetailId(key);
    if(!id || !s.baseCopies || !content[1]?.includes('class="equipment-tooltip"'))return content;
    const q=Game.baseCopySupply.status(s,id);
    if(!q.preview)return content;
    const preview=escapeHtml(ItemDisplay.label(q.preview))+' · 일반';
    const result=receipt || q.reason;
    const submit=q.token?'<p class="equipment-copy-result">'+preview+'</p><button type="button" class="action" data-base-copy-token="'+
      escapeHtml(q.token)+'">같은 원형 받기 · 교환권 1장</button>':'';
    const note=result?'<p class="equipment-copy-result" data-base-copy-result role="status" tabindex="-1">'+escapeHtml(result)+'</p>':'';
    const copy='<section class="equipment-copy" aria-label="원형 여분 교환"><p>원형 여분 교환권 보유 '+fmt(q.credits)+'장</p>'+submit+note+'</section>';
    return [content[0],content[1].replace(/<\/article>$/,copy+'</article>'),...content.slice(2)];
  }
  // The first dangerous hammer stays in the forge scene. It never pays or strikes.
  function mountRiskNotice(layout) {
    const actions = layout.querySelector('.forge-actions');
    if (!actions || !shown?.risk) return;
    actions.classList.add('forge-risk-open');
    for (const child of actions.children) { child.inert = true; child.setAttribute('aria-hidden','true'); }
    const guards = state.charms[1];
    // 확인 takes no tap, Enter or Space for a moment after the notice opens, so the hammer tap that opened it
    // cannot also confirm it. It stays focusable and says so; 취소 and Esc answer at once.
    const wait = ackFrom - performance.now();
    actions.insertAdjacentHTML('beforeend','<section class="forge-risk-scene" role="group" aria-label="강화 파괴 안내">' +
      '<p><b>파괴 ' + pct(shown.destroy) + ' · 이 장비가 사라집니다</b><span>' +
      (guards > 0 ? '대장장이의 가호 ' + fmt(guards) + '개 · 장착하면 막습니다' : '옵션·특성도 함께 사라집니다') + '</span></p>' +
      '<div><button class="action" data-forge-risk-cancel>취소</button><button class="primary" data-forge-risk-ack' +
      (wait > 0 ? ' aria-disabled="true"' : '') + '>확인</button></div></section>');
    clearTimeout(ackTimer);
    if (wait > 0) ackTimer = setTimeout(() => document.querySelector('#screen [data-forge-risk-ack]')?.removeAttribute('aria-disabled'), wait);
  }
  const ackReady = () => performance.now() >= ackFrom;
  function closeRiskNotice() {
    riskTarget = '';
    clearTimeout(ackTimer);
    render();
    el('screen').querySelector('.forge-strike')?.focus({preventScroll:true});
  }
  function openRiskNotice() {
    if (!shown?.risk || modal) return false;
    riskTarget = shown.id;
    ackFrom = performance.now() + enterHoldMs;
    render();
    el('screen').querySelector('[data-forge-risk-cancel]')?.focus({preventScroll:true});
    return true;
  }
  // What the forge shows once the selected item has been destroyed (FD2 §9.3): the item now worn in its place,
  // the emptied slot, or for a stored item a neighbour of the same kind. A filter stays on while the target fits it.
  function afterDestroy(s, result) {
    if (!shown || !result) return;
    const gone = shown, all = Game.forgeItems.list(s);
    if (result.fate === "equipped" || result.fate === "granted") { selectItem(s, result.nextId); return; }
    if (result.fate === "emptied") { selected = ""; emptySlot = result.slot; selectionVersion++; return; }
    const same = all.filter(entry => entry.kind === gone.kind);
    const inFilter = all.filter(matches), near = inFilter.filter(entry => entry.kind === gone.kind);
    // The same-kind item that took the lost one's place in the list, else the one before it.
    const pick = near.find(entry => inFilter.indexOf(entry) >= position) || near.at(-1) ||
      same.find(entry => entry.wornSlot) || same[0];
    if (pick) selectItem(s, pick.id);
    else {
      // Nothing of its kind is left: the list's own neighbour, outside the filter if the filter is now empty.
      if (!inFilter.length) Object.assign(filter, defaults);
      selectionVersion++;
    }
  }
  const slide = () => document.querySelector("#screen .forge-item-browser .forge-slide-track > .forge-slide:not([aria-hidden])");
  function endVanish() {
    const active = vanish;
    if (!active) return;
    vanish = null;
    clearTimeout(active.timer);
    active.fade?.cancel();
    active.outgoing.remove();
    active.incoming.style.removeProperty("visibility");
    return active;
  }
  // Called right after the redraw that followed a destroy: the gone item's slide goes back over the new one
  // until the effect on it has ended. Returns the scene to play that effect on, or null when nothing was staged.
  function stageVanish(outgoing) {
    endVanish();
    const track = document.querySelector("#screen .forge-item-browser .forge-slide-track");
    const incoming = track?.firstElementChild;
    if (!outgoing || !incoming || outgoing === incoming) return null;
    cancelSwipe();
    incoming.style.visibility = "hidden";
    outgoing.removeAttribute("aria-hidden");
    outgoing.style.removeProperty("transform");
    track.prepend(outgoing);
    const art = outgoing.querySelector(":scope > canvas, :scope > .outfit-art");
    const fade = art?.animate([{opacity:1},{opacity:0}],{duration:200, delay:vanishContactMs, fill:"forwards", easing:"ease-out"});
    const active = vanish = {outgoing, incoming, fade, timer:setTimeout(() => {
      if (vanish !== active) return;
      endVanish();
      // The destroyed item is not carried out: the next one comes in over the cleared anvil.
      if (track.isConnected && motionEnabled()) settle(track, track.clientWidth, null, vanishSlideMs);
    }, vanishMs)};
    return track.closest(".scene");
  }
  document.addEventListener('keydown',event => {
    if (riskTarget && event.key === 'Escape') { event.preventDefault(); closeRiskNotice(); }
  });
  return {view,selectSlot,selectItem,step,directionTo,detailKey,inspectKey,strike,odds,hold,held,deferTap,ackReady,afterDestroy,slide,stageVanish,endVanish,slotName,vanishMs,decorate,equipButton,disposalButtons,modalContent,filterChange,preview,request,guard,detail,copyDetail,copyDetailId,awakeningDetail,openRiskNotice,closeRiskNotice,filtering,cancelSwipe,capped,
    get riskOpen(){return Boolean(riskTarget);},get inspected(){return inspected;},
    get shown(){return shown;},get version(){return selectionVersion;},invalidate(){selectionVersion++;}};
})();
