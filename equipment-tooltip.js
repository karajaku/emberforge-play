"use strict";

// Presentation only. Comparisons and every action still come from the existing views/rules.
const EquipmentTooltip = (() => {
  const number = value => Number(value).toLocaleString("ko-KR", {maximumFractionDigits:2});
  const paragraph = (label, value) => '<p class="equipment-stat"><span>' + escapeHtml(label) + '</span> <b>' + value + '</b></p>';
  const section = (body, cls, label) => body ? '<section class="' + cls + '" aria-label="' + label + '">' + body + '</section>' : '';
  const fold = (body, label = "비교·상세") => '<details class="equipment-details"><summary>' + escapeHtml(label) + '</summary><div class="equipment-details-body">' + body + '</div></details>';

  function stats(comparison, type) {
    // A comparison also includes options lost on swapping. They belong only in its folded table.
    const allowed = {
      blade:["attack","minDamage","maxDamage","critChance","interval"],
      chest:["armorRating","hp","defense","skillWard","lastWard","guardBonus"],
    }[type];
    const rows = comparison.rows.filter(row => row.value && !row.key.startsWith("affix-") && !row.key.startsWith("total-") && (!allowed || allowed.includes(row.key)));
    return rows.map(row => {
      if (row.key === "maxDamage") return "";
      if (row.key === "minDamage") {
        const high = rows.find(stat => stat.key === "maxDamage")?.value ?? row.value;
        return paragraph("한 방 피해", number(row.value) + (high === row.value ? "" : "–" + number(high)));
      }
      return paragraph(row.label, row.format === "interval" ? HuntStrikes.interval(row.value) : number(row.value) + row.unit);
    }).join("");
  }
  function affixes(item) {
    const mods = item.mods || [];
    return ["P","S"].flatMap(side => mods.filter(mod => Game.affixes.sideOf(mod) === side).map(mod => {
      const def = AffixView.optionDef(mod), special = def.exclusiveSlot;
      const explanation = AffixView.meanings[mod.key] || (special ? def.description : "");
      return '<div class="equipment-affix" data-side="' + side + '" data-tier="' + mod.tier + '" data-key="' + escapeHtml(mod.key) + '">' +
        '<span class="equipment-affix-marker" aria-label="' + (side === "P" ? "접두" : "접미") + ' T' + mod.tier + '">' + side + mod.tier + '</span>' +
        '<span class="equipment-affix-text">' + escapeHtml(AffixView.modName(mod)) + (mod.ascended ? ' · 초월' : ' <b>+' + escapeHtml(AffixView.value(mod,item)) + '</b>') +
        (explanation && explanation !== AffixView.modName(mod) ? '<small>' + escapeHtml(explanation) + '</small>' : '') +
        (!def.live || special ? '<small class="equipment-option-note">' + escapeHtml(AffixView.marker(mod).split(" · ").filter(part => !/^T\d+$/.test(part)).join(" · ")) + '</small>' : '') + '</span></div>';
    })).join("");
  }
  function effects(item) {
    let body = "";
    if (item.unique) body += '<p class="equipment-unique">' + escapeHtml(AffixView.uniqueEffects[Game.affixes.kinds.indexOf(Game.affixes.kindOf(item))] || "") + '</p>';
    if (item.uniqueStats) body += paragraph("고유 효과", "공격력 +" + number(item.uniqueStats[0]) + "% · HP +" + number(item.uniqueStats[1]) + "% · 방어도 +" + number(item.uniqueStats[2]) + "%");
    for (const mod of item.mods || []) if (mod.ascended) {
      const effect = Game.endgame.armorTransform[mod.ascended] || Game.endgame.transform[mod.ascended];
      if (effect) body += '<p><b>' + escapeHtml(effect.name) + '</b><br>' + escapeHtml(effect.detail) + '</p>';
    }
    if (item.sockets?.length) body += paragraph("자동 활성 봉인 소켓", item.sockets.map(socket => {
      const key = typeof socket === "string" ? socket : socket.type || socket.key;
      return escapeHtml({fire:"불꽃 · 공격력 +3%",life:"숨결 · HP +3%",iron:"철벽 · 방어도 +6%"}[key] || key || "룬");
    }).join("<br>"));
    return body;
  }
  function optionDetails(item) {
    return (item.mods || []).map(mod => {
      const changed = !mod.ascended && AffixView.value(mod,item) !== AffixView.value(mod);
      return paragraph(AffixView.modName(mod) + " · " + AffixView.marker(mod), mod.ascended ? "초월 효과 적용" :
        (changed ? "원값 +" + AffixView.value(mod) + " → 실효값 +" : "+") + AffixView.value(mod,item));
    }).join("");
  }
  function render(s, item, type, options = {}) {
    const comparison = options.comparison || Game.compareGear(s,item,type);
    const legacy = type.startsWith("legacy");
    const kind = type === "blade" ? Game.blades.weaponProfile(item).name : type === "chest" || type === "legacyArmor" ? "흉갑" :
      type === "legacyWeapon" ? "기록 무기" : Game.outfit.slots.find(slot => slot.kind === item.kind)?.name.replace(/ [12]$/, "") || "장비";
    const grade = legacy ? Game.grades[item.grade] : Game.blades.baseGradeNames[item.grade];
    const meta = [kind, grade, item.promotionGrade ? "승급 " + item.promotionGrade + "등급" : "", item.unique ? "유니크" : ""].filter(Boolean).join(" · ");
    const warning = (item.corrupted ? '<p class="equipment-warning">잠김 · 타락 · 불씨 사용 불가 · 재련·승급 가능</p>' : "") + (options.warnings || "");
    return '<article class="equipment-tooltip" data-type="' + type + '" data-item-id="' + escapeHtml(item.id || item.recordId || type) + '">' +
      (options.art ? '<div class="bag-detail-art equipment-art" aria-hidden="true">' + options.art + '</div>' : '') +
      '<div class="equipment-meta">' + escapeHtml(meta) + '</div>' +
      section(stats(comparison,type),"equipment-stats","장비 수치") +
      section((options.traits || "") + effects(item),"equipment-effects","장비 특성") +
      section(affixes(item),"equipment-affixes","접두·접미 옵션") +
      '<footer class="equipment-summary">' + GearCompareView.score(comparison) + '<span class="equipment-status">' + escapeHtml(options.status || (comparison.equipped ? "착용 중" : "미착용")) + '</span></footer>' + warning +
      fold((options.comparisonInActions ? "" : GearCompareView.detail(comparison,type,options.totals || [])) + optionDetails(item) + (options.details || ""),options.comparisonInActions ? "장비 상세" : "비교·상세") +
      '<div class="equipment-actions">' + (options.actions || "") + '</div></article>';
  }
  return {render,fold};
})();
