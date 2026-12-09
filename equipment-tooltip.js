"use strict";

// Presentation only. Comparisons and every action still come from the existing views/rules.
const EquipmentTooltip = (() => {
  const number = value => Number(value).toLocaleString("ko-KR", {maximumFractionDigits:2});
  const paragraph = (label, value) => '<p class="equipment-stat"><span>' + escapeHtml(label) + '</span> <b>' + value + '</b></p>';
  const section = (body, cls, label) => body ? '<section class="' + cls + '" aria-label="' + label + '">' + body + '</section>' : '';
  const fold = (body, label = "비교·상세") => '<details class="equipment-details"><summary>' + escapeHtml(label) + '</summary><div class="equipment-details-body">' + body + '</div></details>';

  // PB1 §7.1: a weapon's map numbers are the one weapon format (web/unit-display.js) — range, damage per second,
  // attacks per second — instead of the older attack, one-hit and interval rows. Unit amounts read converted.
  function weaponStats(s, item) {
    const w = UnitDisplay.weaponOf(s, item);
    return paragraph("사냥", w.range + " · 초당 피해 " + w.dpsText) + paragraph("사냥 공격", "초당 " + w.rateText + "회");
  }
  function stats(comparison, type, s, item) {
    // A comparison also includes options lost on swapping. They belong only in its folded table.
    const allowed = {
      blade:["attack","minDamage","maxDamage","critChance","interval"],
      // HL1 (§6 갑옷 상세): the chest no longer gives health (the hero's level does), so its rows are rating and reduction.
      chest:["armorRating","defense","skillWard","lastWard","guardBonus"],
    }[type];
    const weapon = type === "blade" && s && item;
    const rows = comparison.rows.filter(row => row.value && !row.key.startsWith("affix-") && !row.key.startsWith("total-") && (!allowed || allowed.includes(row.key)) &&
      !(weapon && ["attack","minDamage","maxDamage","interval"].includes(row.key))).map(UnitDisplay.row);
    return (weapon ? weaponStats(s, item) : "") + rows.map(row => {
      if (row.key === "maxDamage") return "";
      if (row.key === "minDamage") {
        const high = rows.find(stat => stat.key === "maxDamage")?.value ?? row.value;
        return paragraph("한 방 피해", number(row.value) + (high === row.value ? "" : "–" + number(high)));
      }
      return paragraph(row.label, row.format === "interval" ? HuntStrikes.interval(row.value) : number(row.value) + row.unit);
    }).join("");
  }
  const affixes = item => AffixView.rows(item);
  function mapArea(item) {
    const kind=item.weaponKind || "sword", area=Game.mapRules.weaponArea(kind);
    const cells={sword:[0,1,2],dagger:[1],mace:[0,1,3,4],axe:[1,3,4,5,7]}[kind];
    const diagram=[6,7,8,3,4,5,0,1,2].map(c=>'<i'+(cells.includes(c)?' class="covered"':'')+'></i>').join('');
    const coverage={sword:"가장 가까운 줄",dagger:"가장 가까운 적",mace:"2×2",axe:"십자형"}[kind];
    // PB1 R3: a version 10 map seals the dagger's single-target multiplier with its balance revision; the next
    // entry uses the newest revision once it may be entered (web/map-balance.js `weapon.single.dagger`).
    const eq=Game.mapEquations, sealed=kind==="dagger"&&Game.mapRules.unitAdmissible()?eq.revision(eq.latest())?.params["weapon.single.dagger"]:undefined;
    const amount=area.limit===1?'주 대상 물리 '+(sealed ?? area.singlePercent)+'%':'모두 같은 직격 피해 100%';
    return '<div class="equipment-map-area"><span class="equipment-area-diagram" aria-hidden="true">'+diagram+'</span><div><b>지도 평타 · '+escapeHtml(area.name)+'</b><br>'+coverage+' · 최대 '+area.limit+'마리 · '+amount+'</div></div>';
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
  // BC1 (design-boss-challenge.md 확인 4, 안 A): the same piece at the worn piece's enhancement level, by the game's comparison.
  function sameLevel(s, item, type) {
    const found = GearCompareView.sameLevel(s,item,type);
    return found ? '<p class="equipment-same-level" data-same-level>같은 +' + found.level + '이면 장비 점수 ' + found.score.toLocaleString("ko-KR",{maximumFractionDigits:2}) +
      ' <i aria-hidden="true">▲</i> · 착용보다 +' + found.gain.toLocaleString("ko-KR",{maximumFractionDigits:2}) + '</p>' : "";
  }
  function render(s, item, type, options = {}) {
    const comparison = options.comparison || Game.compareGear(s,item,type);
    const kind = type === "blade" ? Game.blades.weaponProfile(item).name : type === "chest" || type === "legacyArmor" ? "흉갑" :
      type === "legacyWeapon" ? "기록 무기" : Game.outfit.slots.find(slot => slot.kind === item.kind)?.name.replace(/ [12]$/, "") || "장비";
    const meta = [kind,ItemDisplay.metadata(item,{detail:true})].filter(Boolean).join(" · ");
    const warning = (item.corrupted ? '<p class="equipment-warning">잠김 · 타락 · 불씨 사용 불가 · 재련·승급 가능</p>' : "") + (options.warnings || "");
    return '<article class="equipment-tooltip" data-type="' + type + '" data-item-id="' + escapeHtml(item.id || item.recordId || type) + '">' +
      (options.art ? '<div class="bag-detail-art equipment-art" aria-hidden="true">' + options.art + '</div>' : '') +
      '<div class="equipment-meta">' + escapeHtml(meta) + '</div>' +
      section(stats(comparison,type,s,item),"equipment-stats","장비 수치") +
      section((type==="blade"?mapArea(item):"") + (options.traits || "") + effects(item),"equipment-effects","장비 특성") +
      section(affixes(item),"equipment-affixes","접두·접미 옵션") +
      '<footer class="equipment-summary">' + GearCompareView.score(comparison) + '<span class="equipment-status">' + escapeHtml(options.status || (comparison.equipped ? "착용 중" : "미착용")) + '</span></footer>' + sameLevel(s,item,type) + warning +
      fold((options.comparisonInActions ? "" : GearCompareView.detail(comparison,type,options.totals || [])) + optionDetails(item) + (options.details || ""),options.comparisonInActions ? "장비 상세" : "비교·상세") +
      '<div class="equipment-actions">' + (options.actions || "") + '</div></article>';
  }
  return {render,fold,effects};
})();
