"use strict";
const EmberScene = (() => {
  let host = null,
    active = false,
    currentKey = "",
    selectedId = "",
    selectedN = 0,
    detail = "",
    essenceChoice = "",
    receipt = null,
    cardOperation = "",
    cardIndex = -1,
    timing = null,
    timingFrame = 0,
    sending = false,
    marks = [],
    finalStrikeAt = null,
    homeN = 0, // a bench ember number, or "fit" for the fitted ember (OB1-B §9.2)
    timingFit = false,
    // The first craft's three cards (docs/first-craft-cards/plan.md §6.1): a screen variable, never saved. {id, key, index,
    // numbers} from the third stop until 새기기, leaving the scene or another route.
    journeyPick = null,
    windowBlurred = false;
  const related = (key) => /^(blade(?:Armor)?(?:Work|Final|Lining)|soul:|craft$|final$)/.test(key);
  function isRoute(key) {
    return key.startsWith("affix:") || (active && related(key));
  }
  function route(s, key) {
    if (s.affixWallet?.pending) return "affix:cards";
    if (Game.recordGearRetired(s) && /^affix:(?:item|growth):j:/.test(key)) return "affix:list";
    if (/^inventory-affix-\d+$/.test(key)) return "affix:list|" + Number(key.split("-").at(-1));
    if (key === "bladeCraft" || key === "bladeArmorCraft")
      return (
        "affix:item:" + (key === "bladeArmorCraft" ? Game.blades.currentArmor(s).id : Game.blades.current(s).id)
      );
    return key;
  }
  function ensure() {
    if (host) return host;
    host = document.createElement("section");
    host.id = "emberStage";
    host.hidden = true;
    host.setAttribute("role", "region");

    host.setAttribute("aria-label", "불씨 세공 작업장");
    document.body.append(host);
    return host;
  }
  function equipment(item, idle = false) {
    // The first journey's gear keeps the forge's own picture here too (docs/first-journey-craft/plan.md §5.4, design-pre
    // defect 1): BladeView.artPath decides it from firstForestItem for both screens.
    if (idle && !item.firstForestItem && (!item.kind || ["weapon", "armor"].includes(item.kind)))
      return (
        '<canvas width="128" height="144" data-sprite="' +
        BladeView.sprite(item.kind === "armor" ? { ...item, type: "armor" } : item) +
        '" aria-label="선택한 장비"></canvas>'
      );

    return item.kind && !["weapon", "armor"].includes(item.kind)
      ? OutfitView.art(item.kind)
      : BladeView.artwork(item);
  }
  function button(attr, label, cls = "") {
    return '<button type="button" class="ember-game-button ' + cls + '" ' + attr + ">" + label + "</button>";
  }
  // OB1-B §9.2 (T-f6): the chapter-1 fitted ember has no kind until used. It reuses ember 1's picture (no new art), sits first
  // in the bench tray with the same count line, and its quote resolves the kind from the item (Game.affixQuote(..., 1)).
  function fitButton(s, id, selected) {
    if (s.affixWallet?.fit !== 1) return "";
    const q = Game.affixQuote(s, id, undefined, 1), usable = !q.reason;
    return button('data-goal-step="ember-pick" data-home-ember="fit" aria-pressed="' + (selected === "fit") +
      '" aria-label="맞춤 불씨 · 보유 1개 · ' + (usable ? Game.affixes.currency[q.n - 1] + "로 쓰임" : "세공 불가") + '"',
      EmberView.art(1, 32) + "<small>맞춤</small>", "ember-home-item ember-fit-item" + (usable ? " ember-usable" : ""));
  }
  function emberButtons(s, id, selected, homeTray) {
    return (homeTray ? fitButton(s, id, selected) : "") + Game.affixes.currency.map((name, i) => {
      const n = i + 1;
      if (Game.firstJourney.growing(s) && n!==1) return "";
      // The first journey's ember counts as one ember 1 (plan §5.1): the rules' own sum.
      const owned = Game.affixHeld(s, n);
      const count = fmt(owned);
      const usable = owned > 0 && !Game.affixQuote(s, id, n).reason;
      // OB1 G7 (design-review-v3 R3): the bench ember is step one of the craft; the panel frames it by this name.
      const attr = (homeTray ? 'data-goal-step="ember-pick" data-home-ember' : 'data-ember-currency') + '="' + n +
        '" aria-pressed="' + (selected === n) + '" aria-label="' + escapeHtml(name) + ' · 보유 ' +
        count + '개 · ' + (usable ? '세공 가능' : '세공 불가') + '"';
      const body = EmberView.art(n, homeTray ? 32 : 48) + (homeTray ? '<small>' :
        '<b>' + escapeHtml(name) + '</b><small class="item-quantity">×') + count + '</small>';
      return button(attr, body, (homeTray ? 'ember-home-item' : 'ember-tray-item') + (usable ? ' ember-usable' : ''));
    }).join("");
  }
  function action(name, arg, label, disabled = false, cls = "ember-main-action") {
    return button(
      'data-affix-act="' +
        name +
        '" data-affix-arg="' +
        escapeHtml(JSON.stringify(arg)) +
        '"' +
        (disabled ? " disabled" : ""),
      label,
      cls,
    );
  }
  function parse(s, key) {
    const choosing = key.startsWith("affix:list"),
      growth = key.startsWith("affix:growth:"),
      result = key === "affix:result";
    if (currentKey !== key) {
      detail = "";
      if (choosing) selectedN = Number(key.split("|")[1]) || 0;
      else if (growth) {
        selectedId = key.slice("affix:growth:".length);
        detail = "growth";
      } else if (key.startsWith("affix:item:")) {
        const raw = key.slice(11),
          split = raw.lastIndexOf("|");
        selectedId = split < 0 ? raw : raw.slice(0, split);
        selectedN = split < 0 ? 0 : Number(raw.slice(split + 1));
      } else if (result && receipt) {
        selectedId = receipt.id;
        selectedN = receipt.n;
      } else if (related(key)) detail = "legacy";
      currentKey = key;
    }
    const all = Game.affixList(s);
    if (choosing && !all.some((x) => x.id === selectedId))
      selectedId = all.find((x) => x.id === ForgeItemView.shown?.id)?.id || all[0]?.id || "";
    return { choosing, growth, result, all, entry: all.find((x) => x.id === selectedId) };
  }
  function process(s, item, id) {
    if (id.startsWith("j:")) {
      if (id !== "j:" + s.weapon.recordId)
        return (
          desc("선택한 보관 검을 먼저 착용해야 이 검의 공정을 진행할 수 있습니다.") +
          action("affixEquip", { id, token: Game.affixQuote(s, id, 1).token }, "선택한 검 착용")
        );
      return craftEntry(s) || desc("현재 기록 검의 제작 공정을 모두 마쳤습니다.");
    }
    if (item.kind && !["weapon", "armor"].includes(item.kind))
      return (
        desc("이 부위에는 검 제작 공정이 없습니다.") +
        button('data-forge-item="' + escapeHtml(id) + '"', "이 장비 대장간에서 재련")
      );
    const armor = item.type === "armor",
      worn = armor ? Game.blades.currentArmor(s).id === id : Game.blades.current(s).id === id;
    if (!worn)
      return (
        desc("선택한 장비를 먼저 착용해야 이 장비의 공정을 진행할 수 있습니다.") +
        (armor
          ? btn("bladeArmorEquip", "선택한 흉갑 착용", id, "action")
          : action("affixEquip", { id, token: Game.affixQuote(s, id, 1).token }, "선택한 검 착용"))
      );
    return (
      (armor ? openBtn("bladeArmorLining", "숲 방호 안감") : "") +
        BladeView.processes(s, item) +
        BladeView.soulActions(s, item) || desc("진행할 공정이 없습니다.")
    );
  }
  // Tier odds read from the same weights the roll uses (affix-craft tierWeights), so the guide cannot drift from the rule.
  function tierOdds(rank) {
    const w = Game.affixes.tierWeights(rank), sum = w.reduce((a, b) => a + b, 0);
    return w.map((v, i) => v ? "T" + (i + 1) + " " + Math.round((v / sum) * 1000) / 10 + "%" : "").filter(Boolean).join(" · ");
  }
  function tierGuide(entry, item) {
    const stage = Math.min(60, Math.max(1, Math.trunc(Number(item?.rank)) || 1));
    const own = item
      ? '<p class="tier-odds-own"><b>이 장비</b> · 획득 ' + stage + "단계 · " + tierOdds(stage) + "</p>" +
        (entry?.id?.startsWith("j:") ? "<p>기록 검은 지금 1단계 장비로 계산됩니다(개선 예정).</p>" : "")
      : "";
    const opens = Array.from({ length: 9 }, (_, i) => {
      const t = i + 2, full = 6 * t - 5;
      return "<li>T" + t + " · " + (full - 5) + "단계부터 · " + full + "단계에 최대</li>";
    }).join("");
    const stages = [1, 6, 12, 25, 30, 60].map((r) => "<li>" + r + "단계 · " + tierOdds(r) + "</li>").join("");
    return own + '<details class="tier-odds"><summary>단계별 티어 확률</summary><p>높은 티어는 아래 단계부터 조금씩 나오고, 6단계에 걸쳐 확률이 오릅니다.</p><ul>' +
      opens + "</ul><p>대표 단계의 확률</p><ul>" + stages + "</ul></details>";
  }
  function detailBody(s, entry, key) {
    const item = entry?.item || (key === "affix:result" ? receipt?.item || receipt?.before : null);
    if (detail === "legacy") {
      if (key.startsWith("soul:")) return SoulView.modal(s, key)[1];
      if (key === "craft") return craftWorkshop(s);
      if (key === "final") return finalWorkshop(s);
      return BladeView.modal(s, key)[1];
    }
    if (!item) return desc("선택한 장비가 없습니다.");
    if (detail === "process") return "<h2>기존 공정·영혼 제작</h2>" + process(s, item, selectedId);
    if (detail === "growth") {
      const g = Game.weaponGrowth(s, selectedId);
      if (!g) return desc("이 부위는 대장간의 기존 재련을 따릅니다.");
      const token = Game.affixQuote(s, selectedId, 1).token;
      return (
        "<h2>같은 검 재련·승급</h2>" +
        line("대상", ItemDisplay.name(item) + ItemDisplay.meta(item)) +
        line("재련 단계", "+" + fmt(g.level)) +
        line("검 승급", g.grade + "등급 · 옵션 ×" + (1 + g.grade / 10).toFixed(2)) +
        (g.canPromote
          ? AffixView.promotion(s, selectedId, g)
          : g.canForge
            ? line("다음 재련", fmt(g.cost) + " G · 성공 " + pct(g.success)) +
              desc(
                selectedId.startsWith("j:")
                  ? "기존 기록 검의 재련 성장입니다."
                  : g.grade >= 3
                    ? "최종 승급 완료 · 최고 단계 기록"
                    : "승급까지 +" + g.level + " / +" + g.threshold + " · 이번 재련의 전투 수치 변화 0",
              ) +
              action("affixForge", { id: selectedId, token }, "재련 · " + fmt(g.cost) + " G", s.gold < g.cost)
            : process(s, item, selectedId))
      );
    }
    if (detail === "currency") {
      const keys = [...Game.affixes.pool(item, true)].sort(
        (a, b) => Number(!!Game.affixes.defs[b].exclusiveSlot) - Number(!!Game.affixes.defs[a].exclusiveSlot),
      );
      const guide = Game.monsters.emberGuide();
      return (
        "<h2>불씨·티어 안내</h2><p>" + guide.clear + " 최초 1·2·3·5단계에서는 첫불씨·겹불씨·도약 불씨·별금 불씨를 한 번 받습니다.</p><p>시스템이 옵션 종류 → 티어 → 값을 무작위 결정합니다. T1이 최저, T10이 최고입니다. 장비를 얻은 사냥 단계가 높을수록 높은 티어가 나오며, 드롭과 세공은 같은 확률입니다.</p>" +
        tierGuide(entry, item) +
        Game.affixes.currency
          .map(
            (name, i) =>
              "<details><summary>" +
              EmberView.art(i + 1, 32) +
              escapeHtml(name) +
              "</summary><p>" +
              AffixView.effects[i] +
              "</p><p>사냥에서 불씨 발견 시 " +
              guide.kinds[i] +
              "</p></details>",
          )
          .join("") +
        "<h3>이 부위 옵션 후보·티어 범위</h3>" +
        keys
          .map(
            (k) =>
              "<details><summary>" +
              escapeHtml(
                Game.affixes.defs[k].name +
                  (Game.affixes.defs[k].kind ? " · " + Game.affixes.defs[k].kind : "") +
                  (k === "PN19" ? " · 상처 검술 카드" : ["PN101","SN101"].includes(k) ? " · 새 카드 제외" : Game.affixes.defs[k].exclusiveSlot ? " · 이 부위 전용" : ""),
              ) +
              "</summary>" +
              desc(Game.affixes.defs[k].description || "") + '<div class="item-readout">' +
              Array.from({ length: 10 }, (_, i) => {
                const [a, b, scale] = Game.affixes.bounds(k, i + 1);
                return AffixView.row({key:k,tier:i+1},item,{mode:"range",range:"+" + AffixView.amount(k, a / scale) + AffixView.units(k) + "~" + AffixView.amount(k, b / scale) + AffixView.units(k)});
              }).join("") +
              "</div></details>",
          )
          .join("")
      );
    }
    return (
      "<h2>현재 장비 옵션</h2>" +
      AffixView.options(item) +
      (receipt?.id === selectedId && currentKey === "affix:result"
        ? "<h3>이번 변화</h3>" + AffixView.changes(receipt.before, receipt.item)
        : "")
    );
  }
  const attackCard = ["첫 타격부터", "공격력이 올라 첫 타격부터 더 강해집니다.", "짧은 사냥에서도 효과를 볼 수 있습니다."];
  const defenseCard = ["적에게 맞을 때", "방어력이 올라 적에게 맞았을 때 피해가 줄어듭니다."];
  const healthCard = ["장비 착용 시", "장비를 착용하면 최대 체력이 늘어납니다."];
  const cardEffects = {
    PN01: attackCard,
    PN02: attackCard,
    PN03: defenseCard,
    PN04: defenseCard,
    PN05: healthCard,
    PN06: healthCard,
    PN07: ["공격이 적중할 때", "공격이 적중하면 물리 피해를 더합니다."],
    PN08: ["공격이 적중할 때", "공격이 적중하면 화염 피해를 더합니다."],
    PN09: ["공격이 적중할 때", "공격이 적중하면 냉기 피해를 더합니다."],
    PN10: ["공격이 적중할 때", "공격이 적중하면 번개 피해를 더합니다."],
    PN11: ["일반 공격에만", "내 일반 공격의 직접 피해가 늘어납니다."],
    PN12: ["내 기술의 직접 피해", "강공·반격·파열의 직접 피해가 늘어납니다."],
    PN13: ["강공 기술을 쓸 때", "강공 기술의 직접 피해가 늘어납니다."],
    PN14: ["반격 기술을 쓸 때", "반격 기술의 직접 피해가 늘어납니다."],
    PN15: ["직접 타격의 물리 성분", "직접 타격에서 물리로 남은 비율의 피해가 늘어납니다."],
    PN16: ["직접 타격의 전환 피해", "직접 타격에서 원소로 전환한 피해가 늘어납니다."],
    PN17: ["적의 일반 공격에만", "적의 일반 공격으로 받는 피해가 줄어듭니다."],
    PN18: ["적 기술에 맞을 때", "적 기술로 받는 피해가 줄어듭니다."],
    PN19: ["상처 검술 · 출혈만", "상처 검술로 쌓은 상처의 출혈 피해만 늘어납니다.", "적이 오래 버티면 출혈 피해를 줄 기회가 늘어납니다."],
    SN01: ["내 공격 간격", "다음 공격까지 걸리는 시간이 줄어듭니다."],
    SN02: ["일반 공격이 적중할 때", "일반 공격의 보통 적중이 치명타로 바뀔 확률이 높아집니다."],
    SN03: ["치명타가 나올 때", "치명타가 나면 직접 피해가 더 커집니다."],
    SN04: ["적의 화염 기술", "적의 화염 기술로 받는 피해가 줄어듭니다."],
    SN05: ["적의 냉기 기술", "적의 냉기 기술로 받는 피해가 줄어듭니다."],
    SN06: ["적의 번개 기술", "적의 번개 기술로 받는 피해가 줄어듭니다."],
    SN07: ["적의 원소 기술", "적의 화염·냉기·번개 기술로 받는 피해가 줄어듭니다."],
    SN08: ["적에게 맞을 때", "적에게 받는 피해가 줄어듭니다."],
    SN09: ["기존 숲 전투에서만", "기존 숲 전투에서만 시간에 따라 체력을 회복합니다."],
    SN10: ["적중해 피해를 줄 때", "공격이 적중하고 직접 피해를 주면 체력을 회복합니다."],
    SN11: ["적중해 피해를 줄 때", "적중으로 준 직접 피해의 일부만큼 체력을 회복합니다."],
    SN12: ["적을 처치할 때", "적을 쓰러뜨리면 최대 체력의 일부를 회복합니다."],
    SN13: ["내 화염 피해", "적의 화염 저항을 낮춰 화염 피해를 높입니다."],
    SN14: ["내 냉기 피해", "적의 냉기 저항을 낮춰 냉기 피해를 높입니다."],
    SN15: ["내 번개 피해", "적의 번개 저항을 낮춰 번개 피해를 높입니다."],
    PN101: ["조우 첫 직접 피해", "적을 만난 뒤 처음 주는 직접 피해가 늘어납니다."],
    SN101: ["조우 첫 직접 타격", "새 적에게 가한 첫 직접 타격이 보통 적중이면 치명타로 바뀔 확률이 높아집니다."],
    PN102: ["내 체력 50% 이하", "내 체력이 절반 이하일 때 받는 피해가 줄어듭니다."],
    SN102: ["적 기술을 막을 때", "적 기술을 막으면 최대 체력의 일부를 회복합니다."],
    PN103: ["조우 첫 기술", "적을 만난 뒤 처음 쓰는 기술의 직접 피해가 늘어납니다."],
    SN103: ["적 체력 50% 이상", "적 체력이 절반 이상일 때 치명타 피해가 늘어납니다."],
    PN104: ["강공과 반격 기술", "강공과 반격의 직접 피해가 늘어납니다."],
    SN104: ["반격 후 첫 피해", "반격 기술을 쓴 뒤 처음 받는 피해가 줄어듭니다."],
    PN105: ["내 체력 50% 이하", "내 체력이 절반 이하일 때 받는 회복량이 늘어납니다."],
    SN105: ["내 체력 50% 이하", "내 체력이 절반 이하일 때 공격 간격이 줄어듭니다."],
    PN106: ["상처 난 적 · 일반 공격", "상처가 쌓인 적에게 주는 일반 공격 피해가 늘어납니다."],
    SN106: ["상처 검술 · 일반 치명타", "상처 검술의 일반 공격이 치명타일 때 일정 확률로 상처를 하나 더 쌓습니다."],
    PN107: ["내 원소 전환·추가 피해", "전환으로 생긴 원소 피해와 고정 원소 추가 피해가 늘어납니다."],
    SN107: ["원소 피해가 적중할 때", "적중으로 준 원소 직접 피해의 일부만큼 체력을 회복합니다."],
    PN108: ["적 체력 30% 이하", "적 체력이 30% 이하일 때 직접 피해가 늘어납니다."],
    SN108: ["내 화염·냉기·번개 피해", "적의 화염·냉기·번개 저항을 낮춥니다."],
    PN109: ["내 체력 50% 이하", "내 체력이 절반 이하일 때 적 기술로 받는 피해가 줄어듭니다."],
    SN109: ["내 체력 50% 이하 · 처치", "내 체력이 절반 이하일 때 적을 쓰러뜨리면 최대 체력의 일부를 회복합니다."],
  };
  function cardDetail(mod) {
    const [, effect, context] = cardEffects[mod.key] || [];
    return '<span class="ember-card-effect">' +
      escapeHtml(effect || AffixView.optionDef(mod).description || "이 옵션을 장비에 새깁니다.") + '</span>' +
      (context ? '<small class="ember-card-context">' + escapeHtml(context) + '</small>' : '');
  }
  // The first craft's card faces (plan §9.2): what grows, the option, its amount; the fourth row is the card's own fight
  // number before and after (FirstJourney.cardNumbers). The detail line's words once a card is picked (design-pre §2).
  const journeyCardWords = {
    FJ01: ["한 방", "공격력", "한 대가 세집니다"],
    FJ02: ["빠르기", "공격속도", "더 자주 칩니다"],
    FJ03: ["버티기", "받는 피해", "덜 아프게 맞습니다"],
  };
  function journeyPickValid(s, key) {
    if (!journeyPick || timing || key !== journeyPick.key) return false;
    const q = Game.affixQuote(s, journeyPick.id, 1);
    return !!(q.journey && q.cardChoice && !q.reason);
  }
  // Same bench and card plates as displayCards; one 새기기 in the middle, no re-roll, a way out in the header.
  function displayJourneyCards(s) {
    const item = Game.affixList(s).find(entry => entry.id === journeyPick.id)?.item;
    const keys = Game.firstJourney.craft.cards;
    selectedId = journeyPick.id;
    selectedN = 1;
    detail = "";
    journeyPick.numbers ??= Object.fromEntries(keys.map(key => [key, FirstForestView.craftNumbers(s, key)]));
    const chosen = keys[journeyPick.index], numbers = journeyPick.numbers;
    const itemMeta = item ? ItemDisplay.meta(item) : "";
    const cards = keys.map((key, index) => {
      const [scope, name] = journeyCardWords[key], n = numbers[key], selected = index === journeyPick.index;
      return button('data-goal-step="ember-card" data-ember-card="' + index + '" aria-pressed="' + selected + '"' +
        (selected ? ' aria-describedby="emberCardDetail"' : ''),
        '<small>' + scope + '</small><b>' + name + '</b><strong>' + escapeHtml(n.line) + '</strong>' +
        '<small class="ember-card-scope">' + escapeHtml(n.main.label + " " + n.main.before + " → " + n.main.after) + '</small>',
        "ember-option-card");
    }).join("");
    const pickedInfo = chosen ? (() => {
      const [, name, words] = journeyCardWords[chosen], n = numbers[chosen];
      return '<span class="ember-card-effect">' + name + " " + escapeHtml(n.line) + " · " + words + '</span>' +
        '<small class="ember-card-context">' + escapeHtml(n.sub.label + " " + n.sub.before + " → " + n.sub.after) + '</small>';
    })() : "";
    host.dataset.emberCards = "on";
    host.dataset.emberJourneyCards = "";
    host.dataset.emberResult = "false";
    host.dataset.emberRisk = "false";
    host.removeAttribute("data-ember-journey");
    host.classList.remove("ember-result-destroyed");
    host.innerHTML = '<header class="ember-scene-header"><span>' + EmberView.art(1,24) + escapeHtml(Game.affixes.currency[0]) +
      '</span><b>새길 카드 선택</b>' + button('data-close aria-label="세공대 닫기"', icon("x")) +
      '</header><div class="ember-scene-name"><strong>' + (item ? ItemDisplay.name(item) : "") + '</strong><span>' +
      (itemMeta ? itemMeta + ' · ' : '') + '불씨 1개 사용 · 옵션 한 줄 추가</span></div><div class="ember-scene-centre">' +
      '<div class="ember-scene-gear">' + (item ? equipment(item,true) : "") + '</div></div><div class="ember-option-grid">' + cards +
      '</div><div class="ember-scene-info" id="emberCardDetail" role="status">' + pickedInfo +
      '</div><footer class="ember-scene-footer">' +
      button('data-affix-act="affixChoose" data-ember-journey-choose' + (chosen ? "" : " disabled"),
        controlArt("hammer") + "<b>새기기</b>", "ember-main-action") + '</footer>';
    EmberView.afterRender();
    syncToast();
  }
  // 새기기 (plan §6.2-3): a fresh quote's token, so a level-up while choosing does not refuse it; the ember is spent here.
  function chooseJourney() {
    const card = Game.firstJourney.craft.cards[journeyPick?.index];
    if (!card || sending) return;
    const q = Game.affixQuote(state, journeyPick.id, 1);
    if (q.reason || !q.journey) {
      notify(q.reason || "장비 정보가 바뀌었습니다. 다시 선택해주세요.");
      journeyPick = null;
      display(state, modal);
      return;
    }
    sending = true;
    host.querySelectorAll("button").forEach((b) => (b.disabled = true));
    Promise.resolve(act("affixUse", { id: journeyPick.id, n: 1, card, token: q.token })).finally(() => (sending = false));
  }
  // docs/awaken-early/plan.md §3.4: said before the ember is spent, and on an offer already paid for as its last chance.
  const sealsNote = seals => seals ? '<small class="ember-seals" data-ember-seals>세공하면 이 장비에 전설 불씨를 못 씁니다.</small>' : "";
  function displayCards(s, offer) {
    const item = Game.affixList(s).find(entry => entry.id === offer.id)?.item;
    selectedId = offer.id;
    selectedN = offer.n;
    currentKey = "affix:cards";
    detail = "";
    if (cardOperation !== offer.operationId) {
      cardOperation = offer.operationId;
      cardIndex = -1;
    }
    const chosen = offer.cards[cardIndex];
    const removed = item?.mods?.[offer.removedIndex];
    const itemMeta = item ? ItemDisplay.meta(item) : "";
    const itemNotes = removed
      ? '<span class="ember-card-replacement">' + itemMeta + '<span>교체할 옵션 · ' +
        escapeHtml(AffixView.summary(removed,item)) + '</span></span>'
      : '<span>' + (itemMeta ? itemMeta + ' · ' : '') + '불씨 1개 사용 · 옵션 한 줄 추가</span>';
    const request = { operationId: offer.operationId, revision: s.affixWallet.revision, index: cardIndex };
    const cards = offer.cards.map(({mod, used}, index) => {
      const side = Game.affixes.sideOf(mod) === "P" ? "접두" : "접미";
      const scope = cardEffects[mod.key]?.[0];
      const selected = index === cardIndex;
      // Step four of G7; the workshop itself draws no goal frame (its stops are timing presses).
      return button('data-goal-step="ember-card" data-ember-card="' + index + '" aria-pressed="' + selected + '"' +
        (selected ? ' aria-describedby="emberCardDetail"' : ''),
        '<small>' + side + ' · T' + mod.tier + (used ? ' · 리롤 완료' : '') + '</small><b>' +
        escapeHtml(AffixView.modName(mod)) + '</b><strong>+' + escapeHtml(AffixView.value(mod,item)) + '</strong>' +
        (scope ? '<small class="ember-card-scope">' + escapeHtml(scope) + '</small>' : ''),
        "ember-option-card");
    }).join("");
    host.dataset.emberCards = "on";
    delete host.dataset.emberJourneyCards;
    host.dataset.emberResult = "false";
    host.dataset.emberRisk = "false";
    host.classList.remove("ember-result-destroyed");
    host.innerHTML = '<header class="ember-scene-header"><span>' +
      EmberView.art(offer.n,24) + escapeHtml(Game.affixes.currency[offer.n-1]) + '</span><b>' +
      (offer.cards.length === 4 ? "보너스 카드 등장" : "새길 카드 선택") +
      '</b></header><div class="ember-scene-name"><strong>' + (item ? ItemDisplay.name(item) : "") +
      '</strong>' + itemNotes + '</div><div class="ember-scene-centre"><div class="ember-scene-gear">' +
      (item ? equipment(item,true) : "") + '</div></div><div class="ember-option-grid">' + cards +
      '</div><div class="ember-scene-info" id="emberCardDetail" role="status">' +
      (chosen ? cardDetail(chosen.mod) : '새길 옵션 한 장을 고르세요') + sealsNote(Game.affixPendingSeals(s)) +
      '</div><footer class="ember-scene-footer">' +
      action("affixReroll",request,icon("refresh-cw") + '<b>' + (chosen?.used ? "리롤 완료" : "다시 뽑기") +
        '</b><small>' + (chosen?.used ? "남은 횟수 0" : "이 카드만 · 1회") + '</small>',!chosen || chosen.used) +
      action("affixChoose",request,controlArt("hammer") + "<b>새기기</b>",!chosen) + '</footer>';
    const canvas = host.querySelector(".ember-scene-gear canvas");
    if (canvas && Number.isFinite(finalStrikeAt) && performance.now()-finalStrikeAt < 480)
      canvas.dataset.emberStrikeAt = String(finalStrikeAt);
    EmberView.afterRender();
    syncToast();
  }
  const essenceEffects = {
    PN01:"한 대가 강해짐", SN01:"공격 간격이 줄어듦",
    PN05:"최대 체력이 늘어남", SN08:"적에게 받는 피해가 줄어듦",
  };
  const essenceNames = {attack:"공격 에센스",guard:"수호 에센스"};
  function essenceEntry(s, id, home = false) {
    const quote = Game.essence?.quote(s,id);
    if (!quote?.options.length) return "";
    return button('data-open="affix:essence:'+escapeHtml(id)+(home?"|home":"")+'"',
      "지정 세공", home ? "ember-home-essence" : "ember-scene-essence");
  }
  function displayEssence(s, key) {
    if (currentKey !== key) essenceChoice = "";
    currentKey = key;
    detail = "";
    const [id, origin] = key.slice("affix:essence:".length).split("|");
    const item = Game.affixList(s).find(entry => entry.id === id)?.item;
    const q = Game.essence.quote(s,id);
    if (!q.options.some(option => option.key === essenceChoice)) essenceChoice = "";
    const candidates = q.options.map(({key,name}) => button(
      'data-essence-option="'+escapeHtml(key)+'" aria-pressed="'+(key===essenceChoice)+'"',
      '<b>'+escapeHtml(name)+'</b><small>'+escapeHtml(essenceEffects[key] || "")+'</small>', "ember-essence-option")).join("");
    const own = (item?.mods || []).map(mod=>'<span>'+escapeHtml(AffixView.summary(mod,item))+'</span>').join("");
    const back = origin === "home" ? 'data-close' : 'data-open="affix:item:'+escapeHtml(id)+'|3"';
    host.dataset.emberEssence = "";
    host.dataset.emberResult = "false";
    host.dataset.emberRisk = "false";
    host.classList.remove("ember-result-destroyed");
    host.removeAttribute("data-ember-journey");
    host.innerHTML = '<header class="ember-scene-header"><span>'+EmberView.art(3,28)+'</span><b>지정 세공</b>'+
      button('data-close aria-label="세공대 닫기"',icon("x"))+'</header>'+
      '<div class="ember-scene-name"><strong>'+(item?ItemDisplay.name(item):"장비가 없습니다")+
      '</strong><span>'+(item?.mods?.length===2?"매직 · 2줄 → 희귀 · 3줄":"")+'</span></div>'+
      '<div class="ember-scene-centre">'+(item?'<div class="ember-scene-gear">'+equipment(item,true)+'</div>':"")+
      (own?'<div class="ember-essence-kept"><b>기존 두 줄 유지</b>'+own+'</div>':"")+'</div>'+
      '<div class="ember-scene-info ember-essence-cost" role="status">'+
      '<small><b>도약 불씨 1개</b><span>보유 '+fmt(q.emberCount || 0)+'</span></small>'+
      (q.kind?'<small><b>'+escapeHtml(essenceNames[q.kind])+' 1개</b><span>보유 '+fmt(q.balance || 0)+'</span></small>':"")+
      (q.reason?'<p>'+escapeHtml(q.reason)+'</p>':"")+'</div>'+
      '<div class="ember-scene-tray" aria-label="세 번째 옵션">'+candidates+'</div>'+
      '<footer class="ember-scene-footer">'+button(back,"뒤로")+
      action("essenceCraft",{id,key:essenceChoice,token:q.token},controlArt("hammer")+"<b>새기기</b>",!essenceChoice || !!q.reason || !q.token)+'</footer>';
    EmberView.afterRender();
    syncToast();
  }
  function display(s, key) {
    ensure();
    if (timing && key !== currentKey) cancelTiming();
    active = true;
    host.hidden = false;
    if (!timing) host.removeAttribute("data-timing");
    el("screen").inert = true;
    document.body.dataset.emberScene = "on";
    delete host.dataset.emberEssence;
    if (s.affixWallet?.pending) return displayCards(s,s.affixWallet.pending);
    if (journeyPickValid(s, key)) return displayJourneyCards(s);
    journeyPick = null;
    delete host.dataset.emberCards;
    delete host.dataset.emberJourneyCards;
    if (key.startsWith("affix:essence:")) return displayEssence(s,key);
    const p = parse(s, key),
      item = p.result ? receipt?.item || receipt?.before : p.entry?.item;
    const name = item ? ItemDisplay.label(item) + (p.result && !receipt?.item ? " · 영구 소실" : "") :
      receipt?.displayLabel || p.entry?.label || "장비가 없습니다";
    const q =
      !p.choosing && !p.result && selectedN && p.entry ? Game.affixQuote(s, selectedId, selectedN) : null;
    const risk = detail === "risk";
    host.dataset.emberResult = String(p.result);
    host.toggleAttribute("data-ember-journey", p.result && receipt?.journey === 1);
    host.dataset.emberRisk = String(risk);
    const mods = item?.mods || [],
      prefix = mods.filter((m) => Game.affixes.sideOf(m) === "P").length;
    const status = item
      ? Game.blades.itemRarity(item).name +
        " · 접두 " +
        prefix +
        "/3 · 접미 " +
        (mods.length - prefix) +
        "/3"
      : "사냥에서 장비를 얻으세요";
    const graphic = item ? '<div class="ember-scene-gear">' + equipment(item, true) + "</div>" : "";
    const delta =
      receipt?.item && receipt?.before
        ? (() => {
            let up = 0,
              down = 0;
            for (const m of receipt.item.mods || []) {
              const before = (receipt.before.mods || []).find((x) => x.key === m.key);
              if (before) {
                if (m.value > before.value) up++;
                if (m.value < before.value) down++;
              }
            }
            return up || down
              ? "상승 " + up + "줄 · 하락 " + down + "줄"
              : "옵션 " + (receipt.before.mods?.length || 0) + " → " + (receipt.item.mods?.length || 0) + "개";
          })()
        : "장비 영구 소실 · 복구되지 않음";
    const journeyResult = p.result && receipt?.journey === 1;
    const info = journeyResult
      ? journeyResultInfo(s)
      : p.result && receipt?.essence
      ? '<b>희귀 · 3줄</b><small>'+escapeHtml(AffixView.summary(item.mods.at(-1),item))+' 새김</small>'
      : p.result
      ? escapeHtml(receipt?.message || "세공 결과") +
        "<small>" +
        escapeHtml(delta) +
        " · 남은 불씨 " +
        fmt(s.affixWallet?.counts?.[selectedN - 1] || 0) +
        "개</small>"
      : p.choosing
        ? "세공할 장비를 고르세요"
        : q
          ? "<b>" +
            escapeHtml(Game.affixes.currency[selectedN - 1]) +
            "</b> · " +
            escapeHtml(AffixView.effects[selectedN - 1]) +
            "<small>보유 " +
            fmt(q.count || 0) +
            "개 · 소모 1개" +
            (q.reason ? " · " + escapeHtml(q.reason) : "") +
            "</small>" + sealsNote(q.seals)
          : "✓ 표시된 불씨로 세공할 수 있습니다";
    const tray = risk
      ? '<div class="ember-risk-copy"><strong>' +
        (selectedN === 9 ? "실패 90% · 장비 영구 소실" : "영구 타락 · 이후 불씨 사용 불가") +
        "</strong><span>" +
        (selectedN === 9
          ? "검의 재련·승급·옵션도 함께 사라집니다."
          : "성능이 나빠질 수 있음 · 재련·승급은 가능") +
        "</span><small>소모 1개 · 보유 " +
        fmt(q?.count || 0) +
        "개</small></div>"
      : p.result
        ? ""
        : p.choosing
          ? p.all
              .map((x) =>
                button(
                  'data-ember-equipment-id="' +
                    escapeHtml(x.id) +
                    '" aria-pressed="' +
                    (x.id === selectedId) +
                    '"',
                  equipment(x.item) +
                    "<b>" +
                    ItemDisplay.name(x.item) +
                    "</b><small>" +
                    ItemDisplay.meta(x.item) + " · " + Game.blades.itemRarity(x.item).name +
                    " · " +
                    (x.item.mods?.length || 0) +
                    "옵션</small>",
                  "ember-tray-item",
                ),
              )
              .join("")
          : emberButtons(s, selectedId, selectedN, false);
    let primary;
    if (p.result)
      primary = button(
        'data-open="' + (p.entry ? "affix:item:" + selectedId : "affix:list") + '"' +
          // After the first journey's craft no other ember is held (plan §5.2-6): the button rests.
          (journeyResult && !anyEmber(s) ? " disabled" : ""),
        controlArt("hammer") + "<b>다른 불씨</b>",
        "ember-main-action",
      );
    else if (p.choosing)
      primary = button(
        "data-ember-choose-equipment" + (!item ? " disabled" : ""),
        controlArt("hammer") + "<b>이 장비에 세공</b>",
        "ember-main-action",
      );
    else if (!selectedN)
      primary = button("disabled", controlArt("hammer") + "<b>불씨 선택</b>", "ember-main-action");
    else if (selectedN >= 9)
      primary = button(
        "data-ember-review-risk" + (!p.entry || !q || q.reason ? " disabled" : ""),
        EmberView.art(selectedN, 32) +
          "<b>위험 확인</b><small>불씨 1개 · 보유 " +
          fmt(q?.count || 0) +
          "</small>",
        "ember-main-action",
      );
    else
      primary = action(
        "affixUse",
        { id: selectedId, n: selectedN, token: q?.token },
        controlArt("hammer") + "<b>세공</b><small>불씨 1개 · 보유 " + fmt(q?.count || 0) + "</small>",
        !p.entry || !q || !!q.reason,
      );
    const footer = risk
      ? action(
          "affixUse",
          { id: selectedId, n: selectedN, token: q?.token },
          EmberView.art(selectedN, 32) + "<b>확인하고 세공</b>",
          !q || !!q.reason,
        ) + button("data-ember-close-detail", "취소 · 장비 유지", "ember-main-action")
      : button(
          'data-open="affix:list' + (selectedN ? "|" + selectedN : "") + '"',
          controlArt("bag") + "<span>장비</span>",
        ) +
        primary +
        button('data-ember-detail="currency"', icon("scroll-text") + "<span>도감</span>");
    host.innerHTML =
      '<header class="ember-scene-header"><span>' +
      icon("coins") +
      fmt(s.gold) +
      " G</span><b>불씨 세공대</b>" +
      button('data-close aria-label="세공대 닫기"', icon("x")) +
      '</header><div class="ember-scene-name"><strong>' +
      (item ? ItemDisplay.name(item,{label:name}) : escapeHtml(name)) +
      "</strong><span>" +
      (item ? ItemDisplay.meta(item) + " · " : "") + status +
      '</span></div><div class="ember-scene-centre"' +
      (p.result && receipt?.operationId
        ? ' data-ember-operation="' + escapeHtml(receipt.operationId) + '"'
        : "") +
      ' data-ember-outcome="' +
      (p.result ? escapeHtml(receipt?.outcome || "") : "") +
      '">' +
      graphic +
      (selectedN
        ? '<div class="ember-scene-supply ember-supply">' + EmberView.art(selectedN, 96) + "</div>"
        : "") +
      '<div class="ember-scene-tools">' +
      button('data-ember-detail="options"', icon("circle-help") + "옵션") +
      button('data-ember-detail="growth"', controlArt("hammer") + "승급") +
      button('data-ember-detail="process"', icon("anvil") + "공정") +
      (!p.choosing && !p.result && !detail && selectedN===3 ? essenceEntry(s,selectedId) : "") +
      (p.entry && (selectedId.startsWith("j:") || selectedId.startsWith("b"))
        ? action(
            "affixEquip",
            { id: selectedId, token: Game.affixQuote(s, selectedId, 1).token },
            controlArt("equip") + '<span class="grade-access">사냥에 </span><span>착용</span>',
            false,
            "ember-scene-equip",
          )
        : "") +
      '</div></div><div class="ember-scene-info" role="status">' +
      info +
      '</div><div class="ember-scene-tray" aria-label="' +
      (p.choosing ? "장비 트레이" : "불씨 트레이") +
      '">' +
      tray +
      '</div><footer class="ember-scene-footer">' +
      (journeyResult && Game.firstJourney.growing(s) ? button('data-close data-growth-confirm',"<b>확인</b>","ember-main-action") : footer) +
      "</footer>" +
      (detail && !risk
        ? '<div class="ember-game-overlay"><section class="ember-game-detail" aria-label="세공 상세">' +
          button('data-ember-close-detail aria-label="상세 닫기"', icon("x"), "ember-detail-close") +
          detailBody(s, p.entry, key) +
          "</section></div>"
        : "");
    if (p.result && receipt?.outcome === "destroyed") host.classList.add("ember-result-destroyed");
    else host.classList.remove("ember-result-destroyed");
    if (p.result && Number.isFinite(receipt?.strikeAt) && performance.now() - receipt.strikeAt < 480) {
      const canvas = host.querySelector(".ember-scene-gear canvas");
      if (canvas) canvas.dataset.emberStrikeAt = String(receipt.strikeAt);
    }
    const selected = host.querySelector('.ember-scene-tray [aria-pressed="true"]');
    selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (p.result && receipt?.timingMarks?.length && receipt.journey !== 1) {
      host
        .querySelector(".ember-scene-info")
        ?.insertAdjacentHTML(
          "beforeend",
          '<small class="ember-final-marks">' +
            receipt.timingMarks.map((hit, i) => i + 1 + "타 " + (hit ? "명중" : "비껴감")).join(" · ") +
            "</small>",
        );
    }
    if (timing) paintTiming();
    EmberView.afterRender();
    syncToast();
  }
  const anyEmber = (s) => s.affixWallet?.fit === 1 || Game.affixes.currency.some((_, i) => Game.affixHeld(s, i + 1) > 0);
  // The first journey's craft result (docs/first-craft-cards/plan.md §9.1·§9.3): the card it wrote, the card's main number
  // before and after, and its sub number under it. The numbers are the rules' own (FirstJourney.cardNumbers through
  // FirstForestView.craftNumbers), taken when the result first shows.
  function journeyResultInfo(s) {
    const n = (receipt.journeyNumbers ??= FirstForestView.craftNumbers(s, receipt.card));
    // The card's own option word (journeyCardWords), as on the card: FJ03's def name says 감소 and the amount says −.
    const name = journeyCardWords[n.key]?.[1] ?? Game.affixes.defs[n.key].name;
    return '<b class="ember-journey-line">' + name + ' ' + n.line + ' 새김</b>' +
      '<strong class="ember-journey-hit">' + n.main.label + ' <em>' + n.main.before + ' → ' + n.main.after + '</em></strong>' +
      '<small>' + n.sub.label + ' ' + n.sub.before + ' → ' + n.sub.after + ' · 첫불씨 ' + fmt(Game.affixHeld(s, 1)) + '개</small>' +
      (receipt.deferred ? '<small class="ember-journey-deferred">이번 보스전에는 반영되지 않습니다 · 다음 도전부터 적용</small>' : '');
  }
  function hide() {
    cancelTiming();
    journeyPick = null;
    finalStrikeAt = null;
    if (receipt) receipt.strikeAt = null;
    if (host) host.hidden = true;
    el("screen").inert = false;
    active = false;
    currentKey = "";
    detail = "";
    delete document.body.dataset.emberScene;
  }
  function closeDetail() {
    if (!active || !detail) return false;
    detail = "";
    if (related(modal)) modal = "affix:item:" + selectedId;
    display(state, modal);
    host.querySelector('[data-ember-detail="options"]')?.focus({ preventScroll: true });
    return true;
  }
  function result(r, arg) {
    journeyPick = null;
    receipt = { ...r, id: arg.id, n: arg.n, timingMarks: [...marks], strikeAt: finalStrikeAt };
    finalStrikeAt = null;
  }
  function focus() {
    (
      host?.querySelector('[data-essence-option][aria-pressed="true"]') ||
      host?.querySelector('[data-essence-option]') ||
      host?.querySelector('[data-ember-card][aria-pressed="true"]') ||
      host?.querySelector("[data-ember-card]") ||
      host?.querySelector(".ember-game-detail button:not(:disabled)") ||
      host?.querySelector(".ember-main-action:not(:disabled)") ||
      host?.querySelector("button")
    )?.focus({ preventScroll: true });
  }
  function home(s, layout) {
    // Only the first ember fits this sword during the guided craft.
    if (Game.firstJourney.growing(s)) homeN = s.firstJourney.ember===1 ? 1 : 0;
    const q = archiveBlade
      ? gear === "weapon"
        ? Game.affixList(s).find((x) => x.id === "j:" + s.weapon.recordId)
        : null
      : ForgeItemView.shown;
    if (!q) return;
    // The fitted ember is spent (or was never held): its selection ends with it.
    if (homeN === "fit" && s.affixWallet?.fit !== 1) homeN = 0;
    layout.classList.add("forge-bench-home");
    const strip = document.createElement("section");
    strip.className = "ember-home";
    strip.setAttribute("aria-label", "불씨 세공대");
    strip.innerHTML =
      "<b>불씨 세공대 " +
      "<small>✓ 세공 가능 · 눌러서 설명 보기</small>" +
      '</b><div class="ember-home-tray">' +
      emberButtons(s, q.id, homeN, true) +
      "</div>";
    layout.querySelector(".forge-console").before(strip);
    const fit = homeN === "fit";
    const quote = !homeN ? null : fit ? Game.affixQuote(s, q.id, undefined, 1) : Game.affixQuote(s, q.id, homeN),
      kind = fit ? quote.n || 1 : homeN,
      arg = !homeN ? null : fit ? { id: q.id, n: quote.n, token: quote.token, fit: 1 } : { id: q.id, n: homeN, token: quote.token };
    if (homeN) {
      // The fitted ember names the ember it becomes on this item, then that ember's effect. The first journey's ember
      // writes one fixed line, no card (plan §5.2-5).
      const info =
        "<b>" +
        (fit ? "맞춤 불씨" : escapeHtml(Game.affixes.currency[homeN - 1])) +
        "</b> · " +
        (fit ? (quote.reason ? "착용 무기에 맞춰 쓰이는 불씨" : escapeHtml(Game.affixes.currency[kind - 1]) + "로 쓰임 · " + escapeHtml(AffixView.effects[kind - 1]))
          : quote.journey ? "카드 3장 중 1장 · 일반에 1줄 추가" : escapeHtml(AffixView.effects[homeN - 1])) +
        "<small>보유 " +
        fmt(quote.count || 0) +
        "개 · 소모1개" +
        (quote.reason ? " · " + escapeHtml(quote.reason) : "") +
        "</small>" + sealsNote(quote.seals);
      const summary = layout.querySelector(".forge-item-summary");
      if (summary) {
        summary.className = "forge-item-summary ember-home-info";
        summary.innerHTML = info;
      }
    }
    const previous = layout.querySelector(".forge-strike");
    if (previous) {
      const main = document.createElement("template");
      main.innerHTML = homeN
        ? button(
            'data-goal-step="ember-start" ' + (kind >= 9 ? "data-home-risk" : 'data-affix-act="affixUse"') +
              ' data-affix-arg="' +
              escapeHtml(JSON.stringify(arg)) +
              '"' +
              (quote.reason ? " disabled" : ""),
            EmberView.art(fit ? 1 : homeN, 36) + "<b>세공</b><small>세 번 멈춤</small>",
            "ember-home-start",
          )
        : button(
            "data-home-pick",
            controlArt("hammer") + "<b>불씨 선택</b><small>세공 준비</small>",
            "ember-home-start",
          );
      previous.before(main.content);
      previous.classList.add("ember-home-forge");
      previous.dataset.homeForge = "";
      if (homeN===3) layout.querySelector(".forge-console").insertAdjacentHTML("beforeend",essenceEntry(s,q.id,true));
    }
  }

  function cancelTiming() {
    timing?.cancel();
    timing = null;
    timingFit = false;
    cancelAnimationFrame(timingFrame);
    timingFrame = 0;
    host?.removeAttribute("data-timing");
  }
  function startTiming(arg) {
    if (timing || sending) return;
    const quote = arg.fit === 1 ? Game.affixQuote(state, arg.id, undefined, 1) : Game.affixQuote(state, arg.id, arg.n);
    if (quote.reason || quote.token !== arg.token || (arg.fit === 1 && quote.n !== arg.n)) {
      notify(quote.reason || "장비 정보가 바뀌었습니다. 다시 선택해주세요.");
      return;
    }
    if (!active) showModal("affix:item:" + arg.id + "|" + arg.n);
    marks = [];
    finalStrikeAt = null;
    detail = "";
    timing = EmberTiming.create({ ...arg }, performance.now());
    timingFit = arg.fit === 1;
    syncTimingPause();
    display(state, modal);
    host.querySelector("[data-ember-stop]")?.focus({ preventScroll: true });
  }
  function paintTiming() {
    host.dataset.timing = "on";
    host.querySelector(".ember-scene-info").innerHTML =
      "<b>" +
      (timingFit ? "맞춤 불씨(" + escapeHtml(Game.affixes.currency[selectedN - 1]) + ")" : escapeHtml(Game.affixes.currency[selectedN - 1])) +
      "</b> · 중앙에서 세 번 멈추세요<small>" +
      (journeyQuote() ? "3타 뒤 카드 3장 중 선택<br>새기기 전 취소는 무료 · 타이밍은 연출만" :
        Game.affixQuote(state,selectedId,selectedN).cardChoice ? "3타에 불씨 1개 사용 · 카드 1장 확정<br>그전 취소는 무료 · 타이밍은 연출만" :
        "타이밍은 타격 연출에만 반영 · 결과 확률은 동일") + "</small>";
    host.querySelector(".ember-scene-tray").innerHTML =
      '<div class="ember-timing"><strong data-ember-round aria-live="polite">' +
      timing.round +
      ' / 3</strong><div data-ember-meter role="img" aria-label="좌우로 이동하는 표식과 중앙 목표"><i class="ember-timing-target"></i><i data-ember-marker></i></div><span class="ember-timing-marks">' +
      marks.map((hit, i) => "<b>" + (i + 1) + "타 " + (hit ? "명중" : "비껴감") + "</b>").join(" · ") +
      "</span></div>";
    host.querySelector(".ember-scene-footer").innerHTML =
      button("data-ember-cancel", "취소 · 소모 없음") +
      button("data-ember-stop", controlArt("hammer") + "<b>멈춤</b>", "ember-main-action");
    host.querySelectorAll(".ember-scene-tools button").forEach((b) => (b.disabled = true));
    cancelAnimationFrame(timingFrame);
    tickTiming();
    // Card 4's hand moves from 세공 to the stop, and leaves after the first stop (plan §3.1 row 4).
    FirstForestView.selectGuideTarget();
  }
  const journeyQuote = () => !timingFit && selectedN === 1 && !!Game.affixQuote(state, selectedId, 1).journey;
  function tickTiming() {
    if (!timing || !active) return;
    const marker = host.querySelector("[data-ember-marker]");
    if (marker) marker.style.left = timing.position(performance.now()) * 100 + "%";
    const stop = host.querySelector("[data-ember-stop]");
    if (stop) stop.disabled = timing.paused;
    host.dataset.timingPaused = String(timing.paused);
    timingFrame = requestAnimationFrame(tickTiming);
  }
  function stopTiming() {
    if (!timing || sending) return;
    const result = timing.stop(performance.now());
    if (!result) return;
    sound("forge-tap", 0, true);
    marks = result.marks;
    const canvas = host.querySelector(".ember-scene-gear canvas");
    if (canvas) canvas.dataset.emberStrikeAt = String(performance.now());
    if (motionEnabled()) {
      host
        .querySelector(".ember-scene-gear")
        ?.animate(
          [{ transform: "translateY(0)" }, { transform: "translateY(5px)" }, { transform: "translateY(0)" }],
          { duration: 180 },
        );
    }
    if (result.complete && journeyQuote()) {
      // The first craft (plan §6.1): the third stop opens the three cards; the ember is spent on 새기기, not here.
      finalStrikeAt = performance.now();
      cancelTiming();
      journeyPick = { id: selectedId, key: modal, index: -1, numbers: null };
      display(state, modal);
      FirstForestView.selectGuideTarget();
      focus();
    } else if (result.complete) {
      finalStrikeAt = performance.now();
      const request = timingFit ? { ...result.request, fit: 1 } : result.request;
      cancelTiming();
      sending = true;
      host.dataset.timing = "sending";
      host.querySelectorAll("button").forEach((b) => (b.disabled = true));
      Promise.resolve(act("affixUse", request)).finally(() => (sending = false));
    } else {
      paintTiming();
      const meter = host.querySelector("[data-ember-meter]");
      meter?.insertAdjacentHTML(
        "beforeend",
        '<i class="ember-stop-pin" style="left:' + result.position * 100 + '%"></i>',
      );
      host.querySelector("[data-ember-stop]")?.focus({ preventScroll: true });
    }
  }
  function syncTimingPause() {
    if (!timing) return;
    if (windowBlurred || document.hidden) timing.pause(performance.now());
    else timing.resume(performance.now());
  }
  window.addEventListener("blur", () => {
    windowBlurred = true;
    syncTimingPause();
  });
  window.addEventListener("focus", () => {
    windowBlurred = false;
    syncTimingPause();
  });
  document.addEventListener("visibilitychange", syncTimingPause);
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat && timing && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      const d = b.dataset;
      // The first journey's defeat `검 세공` (plan §10.3) and the defeat guide's `세공` (plan-defeat.md §7.2): the forge opens
      // with this ember (a grade, or the fitted one) picked on the bench.
      if (d.emberPreselect && !timing) homeN = d.emberPreselect === "fit" ? "fit" : Number(d.emberPreselect) || 0;
      if (timing && !("emberStop" in d || "emberCancel" in d || d.go || "close" in d)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (d.homeEmber) {
        const scroll = b.parentElement.scrollLeft;
        homeN = d.homeEmber === "fit" ? "fit" : Number(d.homeEmber);
        render();
        const tray = document.querySelector(".ember-home-tray");
        if (tray) tray.scrollLeft = scroll;
        document.querySelector('[data-home-ember="' + homeN + '"]')?.focus({ preventScroll: true });
      } else if ("homeClear" in d) {
        homeN = 0;
        render();
      } else if ("homePick" in d) {
        document.querySelector("[data-home-ember]")?.focus();
      } else if ("homeRisk" in d) {
        const arg = JSON.parse(d.affixArg);
        showModal("affix:item:" + arg.id + "|" + arg.n);
        detail = "risk";
        display(state, modal);
        focus();
      } else if ("emberJourneyChoose" in d && journeyPick) {
        chooseJourney();
      } else if (d.affixAct === "affixUse") {
        startTiming(JSON.parse(d.affixArg));
      } else if ("emberStop" in d) {
        stopTiming();
      } else if ("emberCancel" in d) {
        cancelTiming();
        display(state, modal);
        focus();
      } else if (timing) {
        if (d.go || "close" in d) cancelTiming();
        else {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  document.addEventListener("click", (e) => {
    const b = e.target.closest("#emberStage button");
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.essenceOption && host.hasAttribute("data-ember-essence")) {
      essenceChoice = d.essenceOption;
      display(state,modal);
      host.querySelector('[data-essence-option][aria-pressed="true"]')?.focus({preventScroll:true});
    } else if ("emberCard" in d && journeyPick && !state.affixWallet?.pending) {
      journeyPick.index = Number(d.emberCard);
      display(state, modal);
      FirstForestView.selectGuideTarget();
      focus();
    } else if ("emberCard" in d && state.affixWallet?.pending) {
      cardIndex = Number(d.emberCard);
      display(state, modal);
      FirstForestView.selectGuideTarget();
      focus();
    } else if (d.emberEquipmentId) {
      selectedId = d.emberEquipmentId;
      if (!selectedId.startsWith("j:")) {
        ForgeItemView.selectItem(state, selectedId);
        noteMainCraftSelection(selectedId);
      }
      display(state, modal);
    } else if ("emberChooseEquipment" in d)
      showModal("affix:item:" + selectedId + (selectedN ? "|" + selectedN : ""), b);
    else if (d.emberCurrency) showModal("affix:item:" + selectedId + "|" + d.emberCurrency, b);
    else if (d.emberDetail) {
      detail = d.emberDetail;
      display(state, modal);
      focus();
    } else if ("emberCloseDetail" in d) {
      closeDetail();
    } else if ("emberReviewRisk" in d) {
      detail = "risk";
      display(state, modal);
      focus();
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  return {
    isRoute,
    home,
    cancelTiming,
    startTiming,
    route,
    display,
    hide,
    closeDetail,
    result,
    focus,
    get visible() {
      return active;
    },
    get host() {
      return host;
    },
    get selectedId() {
      return selectedId;
    },
    // The stops made so far while the timing runs, null when it does not (card 4's hand, first-forest-view.js).
    get timingStops() {
      return timing ? marks.length : null;
    },
    // The first craft's card screen (plan §9.4): the picked card's index (-1 before a pick), null when it is not up.
    get journeyPick() {
      return active && journeyPick && host?.hasAttribute("data-ember-journey-cards") ? journeyPick.index : null;
    },
  };
})();
