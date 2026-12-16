"use strict";
const AffixView = (() => {
  const effects = [
    "카드 선택 · 일반에 1줄 추가 · 매직",
    "카드 선택 · 1옵션 매직에 1줄 추가",
    "카드 선택 · 2옵션 매직에 1줄 추가 · 레어",
    "일반에 옵션 4/5/6개 · 60/30/10% · 레어",
    "카드 선택 · 3~5옵션 레어에 1줄 추가",
    "4~6옵션 레어의 무작위 1줄을 선택한 카드로 교체",
    "모든 옵션의 종류·티어 유지 · 값만 재굴림",
    "무작위 옵션 1개 제거 · 등급이 내려갈 수 있음",
    "유니크 10% · 실패 90%는 장비 소실",
    "변화 없음 40% · 옵션 재추첨 35% · 소켓 재추첨 25% · 영구 타락",
  ];
  const meanings = {
    P1: "공격력",
    P2: "일반 타격 피해",
    P3: "강공 피해",
    P4: "반격 피해",
    P5: "파열 피해",
    P6: "HP 30% 이하 적 피해",
    P7: "조우 첫 직접 피해",
    P8: "최대 HP",
    P9: "방어도",
    P10: "상시 피격 감소",
    P11: "적 기술 피격 감소",
    P12: "HP 절반 이하 피격 감소",
    S1: "공격속도",
    S2: "보통 적중 시 추가 치명",
    S3: "치명 피해 배율",
    S4: "적중 시 기세 1 추가 확률",
    S5: "강공 대기 2초 단축 확률",
    S6: "기술 방어 시 HP 회복",
    S7: "처치 시 HP 회복",
    S8: "반격 뒤 다음 피격 감소",
    S9: "적중 시 상처 1 추가 확률",
    S10: "적 화염 저항 감소",
    S11: "적 냉기 저항 감소",
    S12: "적 번개 저항 감소",
  };
  const uniqueEffects = [
    "조우 첫 직접 피해 +60%, 다음 일반 타격부터 −10%",
    "적 기술 피격 −20%, 일반 공격 피격 +10%",
    "조우 첫 스킬 피해 +50%, 이후 스킬 −10%",
    "반격 피해 +40%, 강공 −15%",
    "HP 절반 이하 피격 −15%, 초과 피격 +5%",
    "공격속도 +15%, 일반 타격 피해 −8%",
    "강공 뒤 기세 1 유지, 강공 피해 −20%",
    "파열 필요 상처 1개 감소(최소 2), 파열 피해 −15%",
    "처치 시 HP 8% 회복, 최대 HP −10%",
  ];
  const units = (key) =>
    Game.affixes?.defs[key]?.unit ??
    (["P10", "S2", "S3", "S4", "S5", "S9", "S10", "S11", "S12", "plating"].includes(key) ? "%p" : "%");
  const number = (v) => Number(v).toLocaleString("ko-KR", { maximumFractionDigits: 2 });
  // A flat option reads in the new units through the one conversion (PB1, web/unit-display.js); others as stored.
  const amount = (key, v) => (typeof UnitDisplay !== "undefined" ? UnitDisplay.affix(key, v) : null) ?? number(v);
  function compatibility(key) {
    const def = Game.affixes?.defs[key];
    if (!def)
      return (
        Game.blades.modDefs[key] || {
          name: key,
          side: "prefix",
          ranges: Array.from({ length: 10 }, () => [0, 0]),
        }
      );
    return {
      ...def,
      side: def.side === "P" ? "prefix" : "suffix",
      ranges: Array.from({ length: 10 }, (_, i) => {
        const [a, b, scale] = Game.affixes.bounds(key, i + 1);
        return [a / scale, b / scale];
      }),
    };
  }
  const optionDef = (m) =>
    Game.affixes?.defs[m.key] || Game.blades.modDefs[m.key] || { name: m.key, side: "prefix" };
  const modName = (m) =>
    m.ascended
      ? (Game.endgame.armorTransform[m.ascended] || Game.endgame.transform[m.ascended])?.name || "초월 옵션"
      : optionDef(m).name;
  const side = (m) =>
    Game.affixes?.sideOf ? Game.affixes.sideOf(m) : optionDef(m).side === "prefix" ? "P" : "S";
  function value(m, item) {
    const v = item && Game.affixes?.effectiveValue ? Game.affixes.effectiveValue(item, m) : m.value;
    return Number.isFinite(v) ? amount(m.key, v) + units(m.key) : "—";
  }
  const slotNames = {
    weapon: "무기",
    armor: "흉갑",
    helm: "투구",
    shoulder: "어깨",
    legs: "다리",
    gloves: "장갑",
    neck: "목걸이",
    ring: "반지",
    cloak: "망토",
  };
  function marker(m) {
    const def = Game.affixes?.defs[m.key];
    return (
      (!def?.live ? "기존 · " : "") +
      "T" +
      m.tier +
      (def?.exclusiveSlot ? " · " + (slotNames[def.exclusiveSlot] || def.exclusiveSlot) + " 전용" : "")
    );
  }
  function summary(m, item) {
    const notes = marker(m).split(" · ").filter(part => !/^T\d+$/.test(part)).join(" · ");
    return side(m) + m.tier + " · " + modName(m) + (m.ascended ? " · 초월" : " +" + value(m, item)) + (notes ? " · " + notes : "");
  }
  function row(m, item, options = {}) {
    const sideKey = side(m), def = optionDef(m), mode = options.mode || "current";
    const explanation = meanings[m.key] || (def.exclusiveSlot ? def.description : "");
    const modeLabel = mode === "candidate" ? "후보 원값" : mode === "range" ? "후보 범위" : "";
    const shown = mode === "range" ? options.range : m.ascended ? "초월" : "+" + value(m,mode === "candidate" ? undefined : item);
    const notes = marker(m).split(" · ").filter(part => !/^T\d+$/.test(part)).join(" · ");
    return '<div class="equipment-affix item-affix affix-option" data-key="' + escapeHtml(m.key) + '" data-side="' + sideKey + '" data-tier="' + m.tier + '" data-value-source="' + mode + '">' +
      '<span class="equipment-affix-marker" aria-label="' + (sideKey === "P" ? "접두" : "접미") + ' T' + m.tier + '">' + sideKey + m.tier + '</span>' +
      '<span class="equipment-affix-text">' + escapeHtml(modName(m)) + ' <b>' + escapeHtml(shown) + '</b>' +
      (modeLabel ? '<small class="item-value-source">' + modeLabel + '</small>' : '') +
      (explanation && explanation !== modName(m) ? '<small>' + escapeHtml(explanation) + '</small>' : '') +
      (notes ? '<small class="equipment-option-note">' + escapeHtml(notes) + '</small>' : '') + '</span></div>';
  }
  function rows(item) {
    return ["P","S"].flatMap(key => (item.mods || []).filter(mod => side(mod) === key).map(mod => row(mod,item))).join("");
  }
  function options(item) {
    const changed = (item.mods || []).filter(mod => !mod.ascended && value(mod,item) !== value(mod));
    const effects = EquipmentTooltip.effects(item), affixes = rows(item);
    return '<section class="item-readout affix-readout" data-item-id="' + escapeHtml(item.id || (item.recordId ? "j:" + item.recordId : "")) + '">' +
      '<header class="item-readout-title">' + ItemDisplay.name(item) + ItemDisplay.meta(item) + '</header>' +
      (item.corrupted ? '<p class="affix-warning">잠김 · 타락 · 불씨 사용 불가 · 재련·승급 가능</p>' : '') +
      (effects ? '<div class="equipment-effects">' + effects + '</div>' : '') +
      (affixes ? '<div class="equipment-affixes">' + affixes + '</div>' : '') +
      (changed.length ? '<details class="item-option-original"><summary>옵션 원값·실효값</summary>' + changed.map(mod =>
        line(escapeHtml(summary(mod)), '원값 +' + value(mod) + ' → 실효값 +' + value(mod,item))).join("") + '</details>' : '') + '</section>';
  }
  const link = (id, label = "세공", cls = "action") => openBtn("affix:item:" + id, icon("anvil") + label, cls);
  function action(name, arg, label, disabled = false) {
    return (
      '<button class="primary" data-affix-act="' +
      name +
      '" data-affix-arg="' +
      escapeHtml(JSON.stringify(arg)) +
      '"' +
      (disabled ? " disabled" : "") +
      ">" +
      label +
      "</button>"
    );
  }
  function changes(before, after) {
    if (!after) return "";
    const old = before?.mods || [],
      now = after.mods || [];
    const rows = [];
    const snapshot = (label,mod,item,key) => '<div class="item-change" data-snapshot="' + key + '"><small>' + label + '</small>' + row(mod,item) + '</div>';
    for (const m of old)
      if (!now.some(n => n.key === m.key && n.ascended === m.ascended)) rows.push(snapshot("제거 · 이전 실효값",m,before,"before"));
    for (const m of now) {
      const was = old.find(n => n.key === m.key && n.ascended === m.ascended);
      if (!was) rows.push(snapshot("추가 · 현재 실효값",m,after,"after"));
      else if (was.tier !== m.tier || value(was,before) !== value(m,after)) {
        rows.push(snapshot("변경 전 실효값",was,before,"before") + snapshot("변경 후 실효값",m,after,"after"));
      }
    }
    if (JSON.stringify(before?.uniqueStats) !== JSON.stringify(after.uniqueStats)) {
      ["공격력", "최대 HP", "방어도"].forEach((name, i) =>
        rows.push(
          line(
            "고유 " + name,
            number(before?.uniqueStats?.[i] || 0) + "% → " + number(after.uniqueStats?.[i] || 0) + "%",
          ),
        ),
      );
    }
    if (!rows.length && JSON.stringify(before?.sockets) === JSON.stringify(after.sockets))
      rows.push(desc("옵션 수치 동일"));
    if (!before?.corrupted && after.corrupted) rows.push(desc("타락 확정 · 이후 옵션 변경 불가"));
    if (JSON.stringify(before?.sockets) !== JSON.stringify(after.sockets))
      rows.push(
        line(
          "봉인 소켓",
          (before?.sockets || []).map((k) => ({ fire: "불꽃", life: "숨결", iron: "철벽" })[k] || k).join("·") +
            " → " +
            (after.sockets || []).map((k) => ({ fire: "불꽃", life: "숨결", iron: "철벽" })[k] || k).join("·") +
            " (" +
            (before?.sockets?.length || 0) +
            "→" +
            (after.sockets?.length || 0) +
            "개)",
        ),
      );
    return '<section class="item-readout item-changes">' + rows.join("") + '</section>';
  }
  function growthButton(s, id) {
    const g = Game.weaponGrowth(s, id),
      token = Game.affixQuote(s, id, 1).token;
    if (g.canPromote) return openBtn("affix:growth:" + id, controlArt("hammer") + "승급", "primary");
    if (g.canForge)
      return action(
        "affixForge",
        { id, token },
        controlArt("hammer") + "재련<small>" + fmt(g.cost) + " G</small>",
        s.gold < g.cost,
      );
    return openBtn(
      "affix:item:" + id,
      controlArt("hammer") + "제작 확인<small>공정·승급 조건</small>",
      "primary",
    );
  }
  function promotion(s, id, growth) {
    const token = Game.affixQuote(s, id, 1).token;
    return growth.grade === 1
      ? "<h4>승급 특성 선택</h4>" +
          Game.journeyTraits
            .map((name, trait) =>
              action(
                "affixPromote",
                { id, token, trait },
                escapeHtml(name) +
                  "<small>" +
                  ["반격 피해 약 +3%", "적 HP 30% 미만 피해 +10%", "내 HP 35% 미만 피격 −13%", "강공 피해 +8%"][
                    trait
                  ] +
                  "</small>",
              ),
            )
            .join("")
      : action("affixPromote", { id, token, trait: 0 }, "승급");
  }
  function result(r, arg) {
    EmberView.consume(r);
    EmberScene.result(r, arg);
  }
  return {
    meanings,
    uniqueEffects,
    options,
    row,
    rows,
    units,
    amount,
    marker,
    summary,
    link,
    modName,
    optionDef,
    value,
    result,
    compatibility,
    promotion,
    growthButton,
    effects,
    changes,
  };
})();
