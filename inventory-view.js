"use strict";

const GearCompareView = (() => {
  const number = value => value.toLocaleString("ko-KR", {maximumFractionDigits: 2});
  const signed = value => (value < 0 ? "−" : "+") + number(Math.abs(value));
  const tone = delta => delta > 0 ? "up" : delta < 0 ? "down" : "same";

  function score(comparison, compact = false) {
    const {score, delta} = comparison;
    const arrow = delta > 0 ? "▲" : delta < 0 ? "▼" : "";
    const text = compact && score >= 100000 ? score.toLocaleString("ko-KR", {notation:"compact", maximumFractionDigits:1}) : number(score);
    return '<span class="gear-score" data-tone="' + tone(delta) + '"><small>점수</small> <b>' +
      text + (arrow ? ' <i aria-hidden="true">' + arrow + '</i>' : "") + '</b></span>';
  }

  // BC1 (design-boss-challenge.md 확인 4, 안 A): a piece weaker than the worn one now, that the game's own comparison says
  // would be stronger at the worn piece's enhancement level. Only the level changes in the copy; the score is the game's.
  function sameLevel(s, item, type) {
    if (!item || (type !== "blade" && type !== "chest") || Game.firstJourney?.fieldOpen?.(s)) return null;
    const worn = type === "blade" ? Game.blades.current(s) : Game.blades.currentArmor(s);
    if (!worn || worn.id === item.id || worn.growthLevel !== undefined || item.growthLevel !== undefined) return null;
    const level = worn.level;
    if (!(level > item.level)) return null;
    const now = Game.compareGear(s, item, type);
    if (!now || now.delta >= 0) return null;
    const then = Game.compareGear(s, {...item, level}, type);
    return then && then.delta > 0 ? {level, score:then.score, gain:then.delta} : null;
  }
  function sameLevelMark(found) {
    if (!found) return "";
    return '<small class="bag-compare-label" data-same-level>+' + number(found.level) + '이면 ' + number(found.score) +
      ' <i data-tone="up" aria-hidden="true">▲</i></small>';
  }
  const sameLevelText = found => found ? "+" + number(found.level) + "이면 장비 점수 " + number(found.score) + ", 착용보다 " + number(found.gain) + " 높음" : "";

  function accessible(comparison) {
    const {score, delta} = comparison;
    const difference = delta ? ", 현재보다 " + number(Math.abs(delta)) + (delta > 0 ? " 높음" : " 낮음") : "";
    return "장비 점수 " + number(score) + difference;
  }

  function detail(comparison, type, totals = []) {
    const {current, equipped, score, delta, rows} = comparison;
    let name;
    if (current) {
      name = ItemDisplay.label(current,{legacy:type === "legacyWeapon" || type === "legacyArmor",type});
    }
    const slot = Game.outfit.slots.find(it => it.key === comparison.slot);
    const heading = equipped ? "착용 중" : (type === "outfit" && slot ? slot.name + " 기준" : "비교 기준");
    function difference(value, unit, showZero = false) {
      if (value) return '<b data-tone="' + tone(value) + '">' + signed(value) + unit + '</b>';
      return showZero ? '<span class="gear-equal">0' + unit + '</span>' : '<span class="gear-equal" aria-label="변화 없음">—</span>';
    }
    const th = label => '<th scope="col">' + label + '</th>';
    const row = (label, values) => '<tr><th scope="row">' + escapeHtml(label) + '</th>' +
      values.map(value => '<td>' + value + '</td>').join("") + '</tr>';
    function table(columns, body, kind) {
      return '<table class="' + kind + '"><thead><tr>' + columns.map(th).join("") + '</tr></thead><tbody>' + body + '</tbody></table>';
    }
    function itemRow(label, value, change) {
      return row(label, equipped ? [value] : [value, change]);
    }
    const outfit = type === "outfit";
    const columns = [outfit ? "장비 자체" : "능력치", outfit ? "수치" : equipped ? "현재" : "장착 시"];
    if (!equipped) columns.push("증감");
    // The attack interval is neither better nor worse by itself: seconds, and a change without a tone (hand-over §7.5).
    function interval(stat) {
      const change = Math.round(stat.value / 10) - Math.round(stat.before / 10);
      return itemRow(stat.label, HuntStrikes.interval(stat.value), change && stat.before ?
        '<span class="gear-equal">' + (change < 0 ? "−" : "+") + Math.abs(change) / 100 + '초</span>' : '<span class="gear-equal" aria-label="변화 없음">—</span>');
    }
    // PB1 §7.1: a weapon leads with its damage per second and its change (the swap decision), then its map range
    // and attacks per second in the one weapon format. Unit amounts read converted (web/unit-display.js).
    const s = typeof state !== "undefined" ? state : null;
    const weapon = type === "blade" && s && comparison.item;
    let lead = "";
    if (weapon) {
      const next = UnitDisplay.weaponOf(s, comparison.item), now = current ? UnitDisplay.weaponOf(s, current) : null;
      const change = now ? Math.round((next.dps - now.dps) * 10) / 10 : 0;
      lead = itemRow("초당 피해", next.dpsText, change ? '<b data-tone="' + tone(change) + '">' + (change < 0 ? "−" : "+") + Math.abs(change).toFixed(1) + '</b>' : difference(0, "")) +
        itemRow("사냥 한 방", next.range, now && now.range !== next.range ? '<span class="gear-equal">' + now.range + '</span>' : difference(0, "")) +
        itemRow("사냥 공격", "초당 " + next.rateText + "회", now && now.rateText !== next.rateText ? '<span class="gear-equal">' + now.rateText + '회</span>' : difference(0, ""));
    }
    const shown = value => Number.isInteger(value) ? number(value) : value.toFixed(1);
    const individual = itemRow("장비 점수", number(score), difference(delta, "")) + lead + rows
      // HL1 (§6 갑옷 상세): a chest's table leaves out the hero's health, which the level gives and no chest changes.
      .filter(stat => !(weapon && ["attack","minDamage","maxDamage","interval"].includes(stat.key)) && !(type === "chest" && stat.key === "hp")).map(UnitDisplay.row).map(stat =>
      stat.format === "interval" ? interval(stat) :
      itemRow(stat.label, (stat.decimals ? stat.value.toFixed(1) : shown(stat.value)) + stat.unit, difference(stat.delta, stat.deltaUnit))).join("");
    let body = table(columns, individual, "gear-item-stats");
    if (totals.length) {
      const headings = equipped ? ["착용 합계", "현재"] : ["착용 합계", "현재", "교체 후", "증감"];
      body += table(headings, totals.map(UnitDisplay.row).map(stat => {
        const values = [number(stat.before) + stat.unit];
        if (!equipped) values.push(number(stat.value) + stat.unit, difference(stat.delta, stat.deltaUnit, true));
        return row(stat.label, values);
      }).join(""), "gear-worn-stats");
    }
    return '<section class="gear-comparison"><div class="gear-baseline"><span>' + heading + '</span> <strong>' +
      (current ? GearGradeView.colored(current,name) : "빈칸") + '</strong>' +
      (current ? ItemDisplay.meta(current) : "") + '</div>' + body + '</section>';

  }
  return {score, accessible, detail, sameLevel, sameLevelMark, sameLevelText};
})();

const InventoryView = (() => {
  let cleanup = null;
  let cleanupFocus = "";
  let cleanupReturnScroll = 0;

  const forgeButton = (type, label) =>
    '<button class="action" data-go="forge" data-gear="' + type + '">' + label + '</button>';

  function equipment(s, g, type, key, index) {
    const stored = key.startsWith("stored-");
    const deployed = key.startsWith("field-");
    const comparison = Game.compareGear(s, g, type === "weapon" ? "legacyWeapon" : "legacyArmor");
    const status = stored ? "" : deployed ? "배치" : type === "weapon" ? "기록 검" : "기록";
    return {
      key, comparison, gearItem:g, legacy:true, itemType:type, compareLabel:stored || deployed ? "기록 검 기준" : "", rarity:Game.blades.itemRarity(g), equipmentMeta:ItemDisplay.metadata(g), group: "gear", name: Game.name(g, type), mark: "+" + fmt(g.level),
      art: gearPortrait(g, type), status,
      detail() {
        const weapon = type === "weapon", journey = Game.isJourneyGear(s, g);
        let actions;
        if (deployed) {
          actions = btn("recall", s.bag.length >= 20 ? "보관 무기 20칸 가득 참" : "보관함으로 회수", index, "primary", s.bag.length >= 20);
        } else if (stored) {
          actions = btn("equip", "장착", index, "primary");
          if (g.level >= 13 && !journey) {
            const full = s.field.length >= 2 + s.imprints.land;
            actions += btn("deploy", full ? "배치 공간 가득 참" : "사냥터 배치", index, "action", full);
          }
        } else {
          actions = weapon ? '<button class="action" data-archive-blade>기록 검 대장간</button>' : '<button class="action" data-archive-blade="armor">기록 방어구 대장간</button>';
          if (weapon && (Game.canStoreWeapon(g) || journey)) {
            actions += btn("keep", s.bag.length >= 20 ? "보관 무기 20칸 가득 참" : "무기 보관", "", "action", s.bag.length >= 20);
          }
          if (!journey) actions += openBtn("sell-" + type, g.level >= 1 ? "판매" : "판매 조건");
        }
        return EquipmentTooltip.render(s,journey && weapon ? {...g,promotionGrade:g.grade} : g,weapon ? "legacyWeapon" : "legacyArmor",{
          comparison,status:status || "보관 중",
          actions:(journey && weapon ? AffixView.link("j:"+g.recordId) : "") + actions});
      },
    };
  }

  function entries(s) {
    const bladeId = Game.blades.current(s).id, armorId = Game.blades.currentArmor(s).id;
    const items = [
      ...Game.blades.state(s).items.filter(item=>!item.firstJourneyEmpty).map(item => ({gearItem:item, comparison:Game.compareGear(s,item,"blade"), sameLevel:GearCompareView.sameLevel(s,item,"blade"), key: "blade-"+item.id, group: "gear", name: Game.blades.name(item), rarity:Game.blades.itemRarity(item), equipmentMeta:ItemDisplay.metadata(item), mark: "+"+(item.growthLevel ?? item.level),
        wornSlot:item.id === bladeId ? "weapon" : "", id:item.id,
        art: BladeView.artwork(item), status: Game.endgame.info(s).deployed.includes(item.id) ? "배치" : item.ascended ? "초월" : item.id === bladeId ? "주력" : "", detail: () => BladeView.itemDetail(s,item)})),
      ...Game.blades.armors(s).filter(item=>!item.firstJourneyEmpty).map(item => ({gearItem:item, comparison:Game.compareGear(s,item,"chest"), sameLevel:GearCompareView.sameLevel(s,item,"chest"), key:"huntarmor-"+item.id, group:"gear", name:Game.blades.name(item), rarity:Game.blades.itemRarity(item), equipmentMeta:ItemDisplay.metadata(item), mark:"+"+item.level,
        wornSlot:item.id === armorId ? "chest" : "", id:item.id,
        art:BladeView.artwork(item), status:item.id===armorId?"장착":"", detail:()=>BladeView.armorDetail(s,item)})),
      ...OutfitView.entries(s),
      ...(s.firstJourney ? [] : [equipment(s, s.weapon, "weapon", "weapon"), equipment(s, s.armor, "armor", "armor")]),
      ...s.bag.map((g, i) => equipment(s, g, "weapon", "stored-" + i, i)),
      ...s.field.map((g, i) => equipment(s, g, "weapon", "field-" + i, i)),
    ];
    for (const chest of s.chests) {
      const name = chest.name || ["나무 상자", "은장 상자", "황금 상자"][chest.tier] || "보물상자";
      items.push({ key: "chest-" + chest.id, open: chest.source === "tower" ? "towerChest-"+chest.tier : undefined, group: "items", name, mark: "", art: '<i class="chest-art"></i>',
        detail: () => line("발견 장소", escapeHtml(chestOrigin(chest))) + btn("openChest", "상자 열기", escapeHtml(chest.id), "primary") });
    }

    function stack(key, name, count, art, description, actions, status = "", shortName = name) {
      if (count > 0) items.push({ key, group: "items", name, shortName, mark: "×" + fmt(count), art, status,
        detail: () => line("보유 수량", fmt(count)) + desc(description) + actions });
    }
    // OB1-B §9.2 (T-f6): the fitted ember, ember 1's picture, used at the forge bench where the worn gear is.
    stack("affix-fit","맞춤 불씨",s.affixWallet?.fit===1?1:0,EmberView.art(1),"착용 무기에 맞춰 쓰이는 불씨입니다. 일반·1옵션 매직 장비에도 쓸 수 있습니다(유니크 제외).",go("forge","대장간 세공대로","action"));
    const essence=Game.essence?.status(s);
    if (essence) {
      for (const [type,name,mark,source,overflow] of [
        ["attack","공격 에센스","zap","5·9·13단계부터 4단계마다 보스 첫 승리에서 얻습니다.",essence.overflowAttack],
        ["guard","수호 에센스","shield","6단계 이상 아직 넘지 않은 최고 단계에서 매직 이상 적을 처치해 얻습니다.",essence.overflowGuard],
      ]) {
        const note=source+(overflow ? " 수납 대기 "+fmt(overflow)+"개." : "");
        stack(type+"-essence",name,essence[type],icon(mark),note,go("forge","대장간 세공대로","action"));
      }
    }
    Game.affixes?.currency.forEach((name,i)=>stack("affix-"+(i+1),name,s.affixWallet?.counts?.[i] || 0,EmberView.art(i+1),AffixView.effects[i],openBtn("affix:list|"+(i+1),"세공할 장비 선택")));
    Game.blessings.forEach((name, i) => {
      const equipped = s.enabled[i], shortName = ["정령 가호", "대장장이 가호", "신의 가호"][i];
      stack("charm-" + i, name, s.charms[i], '<img src="assets/' + ["leaf", "hammer", "star"][i] + '.png" alt="">',
        guardLabels[i], btn("guard", equipped ? "장착 해제" : "장착", i, "primary"), equipped ? "장착" : "", shortName);
    });
    stack("scrolls", "10% 주문서", s.scrolls, icon("scroll-text"), "강화 시 기본 성공률 ×1.1",
      btn("scroll", s.scrollOn ? "장착 해제" : "장착", "", "primary"), s.scrollOn ? "장착" : "");
    stack("tanks", "산소통", s.tanks, icon("waves"), "심해 광산 탐사에 사용합니다.", go("mine", "광산으로", "action"));
    stack("shards", "별의 파편", s.shards, icon("sparkles"), "별의 제단에서 장비를 각성하거나 대표 유물을 강화합니다.",
      go("altar", "별의 제단으로", "action") + openBtn("relicWorkshop", "유물 강화"));
    stack("fiber", "숲결 섬유", s.forestFiber, icon("trees"), "방어구의 숲 방호 안감을 제작하고 보강합니다.", openBtn("bladeArmorLining","안감 제작"));
    (s.towerFragments || [0,0,0]).forEach((count,i)=>stack("tower-fragment-"+i,["희미한","반짝이는","찬란한"][i]+" 탑 파편",count,icon("gem"),"탑 상자에서 얻은 "+["희미","반짝","찬란"][i]+" 등급 파편입니다. 사용처는 아직 없습니다.",go("tower","탑으로","action"),["희미","반짝","찬란"][i]+" 등급"));
    stack("tickets", "탑 입장권", s.tickets, icon("ticket"), "무한의 탑 1층에서 새 등반을 시작할 때 1장을 사용합니다. 2층 이상 이어가기는 무료입니다.", go("tower", "도전의 탑으로", "action"));
    stack("stones", "전설 제련석", s.stones, icon("gem"), "베이스 IV 무기의 초월 합성에 사용합니다.", openBtn("fusion", "합성 재료 보기"));
    stack("marks", "길드 징표", s.marks, icon("castle"), "개인 길드 창설에 사용합니다.", openBtn("guild", "길드 열기"));
    stack("clues", "단조 단서", s.forgeClues, icon("book-open"), "단조 수첩에서 집중 강화와 최고점 복구에 사용합니다.", forgeButton("weapon", "대장간으로"));
    s.ore.forEach((count, i) => stack("ore-" + i, Game.oreNames[i], count, icon("gem"),
      "광물 시장에서 현재 시세로 판매할 수 있습니다.", openBtn("market", "광물 시장")));
    for (const scroll of RelicShop.scrolls) stack("relic-scroll-" + scroll.id, scroll.name, RelicShop.owned(s, scroll),
      icon("scroll-text"), scroll.text, openBtn("relicWorkshop", "대표 유물 강화"));
    s.relics.forEach((relic, i) => {
      const equipped = s.equippedRelic === i;
      items.push({ key: "relic-" + i, group: "relics", name: "새벽의 인장", mark: "+" + relic.power + "%",
        art: icon("star"), status: equipped ? "대표" : "",
        detail: () => line("레이드 공격력", "+" + relic.power + "%") +
          (relic.extraAttack ? line("추가 공격력", "+" + fmt(shownDamage(relic.extraAttack))) : "") +
          line("남은 강화", (10 - relic.tries) + "회") + line("복구 가능한 실패", relic.failures + "회") +
          (equipped ? openBtn("relicWorkshop", "대표 유물 강화") : btn("relic", "대표 지정", i, "primary")) });
    });
    return items;
  }

  function baseMark(item) {
    if (item?.gearItem) return '<small class="bag-base">' + ItemDisplay.meta(item.gearItem) + '</small>';
    return item?.equipmentMeta ? '<small class="bag-base">' + item.equipmentMeta + '</small>' : "";
  }
  function tile(item, selection, press) {
    const label = [item.rarity?.name, item.name, item.equipmentMeta, item.mark, item.status, item.affix, item.compareLabel,
      item.comparison && GearCompareView.accessible(item.comparison), GearCompareView.sameLevelText(item.sameLevel), selection?.blocked,
      selection?.inspect && selection.picked && "분해 대상으로 선택됨"].filter(Boolean).join(" ");
    const open = item.open || "inventory-" + item.key;
    const control = press ? press : !selection ? ' data-open="' + escapeHtml(open) + '" aria-haspopup="dialog"' :
      selection.inspect ? ' data-open="bagCompare:' + escapeHtml(item.key) + '" aria-haspopup="dialog"' :
        ' data-bag-cleanup="toggle" aria-pressed="' + selection.picked + '"' +
        (selection.blocked ? ' disabled' : '');
    return '<button class="bag-slot"' + GearGradeView.attribute(item.rarity) + ' data-group="' + item.group + '"' +
      (selection ? ' data-cleanup-id="' + escapeHtml(item.id || "") + '"' : '') +
      control + ' aria-label="' + escapeHtml(label) + '">' +
      '<span class="bag-slot-art" aria-hidden="true">' + item.art + '</span>' +
      (item.status ? '<small class="bag-slot-status">' + item.status + '</small>' : '') +
      baseMark(item) +
      '<b class="bag-slot-name">' + (item.gearItem ? ItemDisplay.name(item.gearItem,{label:item.shortName || item.name}) : '<span class="item-name">' + escapeHtml(item.shortName || item.name) + '</span>') + '</b>' +
      (item.affix ? '<small class="bag-slot-affix">'+escapeHtml(item.affix)+'</small>' : '')+
      (item.comparison ? GearCompareView.score(item.comparison,true) : '') +
      (item.compareLabel ? '<small class="bag-compare-label">' + escapeHtml(item.compareLabel) + '</small>' : '') +
      GearCompareView.sameLevelMark(item.sameLevel) +
      (item.mark ? '<span class="bag-slot-mark' + (item.group === "gear" ? '' : ' item-quantity') + '">' + escapeHtml(item.mark) + '</span>' : '') +
      (selection ? '<small class="bag-cleanup-mark"' + (selection.picked || selection.blocked ? ' data-visible' : '') + ' aria-hidden="true">' +
        (selection.blocked ? '보호' : '✓ 선택') + '</small>' : '') + '</button>';
  }

  function markMatchingGear(items) {
    const counts = new Map();
    for (const entry of items.filter(it=>it.gearItem)) {
      const key = entry.rarity.key+entry.name+entry.mark;
      counts.set(key,(counts.get(key)||0)+1);
    }
    for (const entry of items) {
      if (!entry.gearItem || entry.legacy || entry.key.startsWith("outfit-") || counts.get(entry.rarity.key+entry.name+entry.mark)<2) continue;
      const mod = (entry.gearItem.mods || [])[0];
      entry.affix = mod?.ascended ? SoulView.recipes(entry.gearItem)[mod.ascended].name :
        mod ? AffixView.summary(mod,entry.gearItem) : "옵션 없음";
    }
  }
  // The ten-draw result (equipment-draw-view.js): the storage's own cell for each drawn piece, pressed for its comparison.
  function drawTiles(s, ids) {
    const gear = entries(s).filter(item => item.gearItem && !item.legacy);
    return ids.map(id => gear.find(item => item.gearItem.id === id)).filter(Boolean).map((item, order) =>
      tile(item, null, ' data-draw-act="inspect" data-draw-id="' + escapeHtml(item.gearItem.id) + '" style="--draw-order:' + order + '" aria-haspopup="dialog"'));
  }
  function grid(items) {
    return '<div class="bag-grid">' + items.map(item => tile(item)).join("") + '</div>';
  }
  function wornGear(s,items) {
    const slots = [{key:"weapon",name:"무기"}, ...Game.outfit.slots]
      .filter(slot=>!Game.firstJourney.growing(s) || slot.key==="weapon" || (slot.key==="chest" && Game.firstJourney.guide(s).step>=4));
    const cells = slots.map(slot => {
      const item = items.find(entry => entry.wornSlot === slot.key);
      const part = {shoulder:"어깨", legs:"다리"}[slot.key] || slot.name;
      const name = item?.name;
      const open = item ? item.open || "inventory-" + item.key : "outfit:slot:" + slot.key;
      const label = [slot.name, item ? item.rarity.name + " " + item.name + " " + item.equipmentMeta + " " + item.mark : "빈칸", item?.affix, item?.comparison && GearCompareView.accessible(item.comparison)].filter(Boolean).join(" · ");
      return '<button class="bag-slot bag-worn-slot" data-slot="' + slot.key + '" data-empty="' + !item +
        '" data-open="' + escapeHtml(open) + '"' + GearGradeView.attribute(item?.rarity) +
        (item ? ' data-item-id="' + escapeHtml(item.id) + '"' : Game.firstJourney.growing(s)?' disabled':'') + ' aria-haspopup="dialog" aria-label="' + escapeHtml(label) + '">' +
        '<span class="bag-worn-part">' + part + '</span><span class="bag-slot-art" aria-hidden="true">' +
        (item ? item.art : Game.firstJourney.growing(s) ? "" : OutfitView.art(slot.kind)) + '</span>' +
        baseMark(item) +
        '<b class="bag-slot-name">' + (item?.gearItem ? ItemDisplay.name(item.gearItem,{label:name}) : escapeHtml(name || "빈칸")) + '</b>' +
        (item?.affix ? '<small class="bag-slot-affix">' + escapeHtml(item.affix) + '</small>' : '') +
        (item ? GearCompareView.score(item.comparison,true) : '') +
        (item ? '<small class="bag-worn-level">' + item.mark + '</small>' : '') + '</button>';
    });
    const stock = Game.equipmentDraw?.status(s), guide = Game.equipmentDraw?.guide?.(s);
    // The entry always stands once the first journey is over: without a ticket the screen says where tickets come from.
    const draw = stock && (!Game.firstJourney.growing(s) || stock.tickets || stock.diamondOwned || guide?.id && !guide.done)
      ? openBtn("equipmentDraw","장비 뽑기"+(stock.tickets?" · "+fmt(stock.tickets):""),"action") : "";
    // While the test switch stands, a save that has met no skill yet enters the skill draw from here;
    // once it has one, the draw is inside 기술 as before (three buttons do not fit at 320).
    const skill=s.skillLoadout?openBtn('skillLoadout','기술','action'):
      Game.skillDraw.quote(s).free && !Game.firstJourney.growing(s)?openBtn('skillDraw','기술 뽑기','action'):'';
    return '<section class="bag-loadout" aria-labelledby="bag-worn-title"><div class="bag-gear-heading"><h2 id="bag-worn-title">착용 장비 <small>방어력 ' + fmt(Game.blades.armorStats(s).armorRating) + '</small></h2>'+skill+draw+'</div>' +
      '<div class="bag-loadout-grid">' + cells.join("") + '</div></section>';
  }
  function storedSection(group, title, items) {
    if (!items.length) return "";
    return '<section class="bag-section" aria-labelledby="bag-title-' + group + '"><h2 id="bag-title-' +
      group + '">' + title + '</h2>' + grid(items) + '</section>';
  }

  function view(s) {
    if (cleanup) return cleanupView(s);
    const page = phonePage("bag");
    const all = entries(s);
    markMatchingGear(all);
    const items = all.filter(item => !item.wornSlot);
    const elementalCount = s.bladeForge?.outfit?.items?.length ?? 0;
    const gearTitle = Game.firstJourney.growing(s) ? "보관 장비" :
      "보관 장비 · 원소 " + fmt(elementalCount) + "/" + fmt(Game.outfit.capacity);
    if (page === "all") {
      return wornGear(s,all) + phonePages.bag.slice(1).map(([group, title]) =>
        storedSection(group,group === "gear" ? gearTitle : title,items.filter(item => item.group === group))).join("");
    }
    if (page === "gear") return wornGear(s,all) + storedSection("gear",gearTitle,items.filter(item => item.group === "gear"));
    const list = items.filter(item => page === item.group ||
      (page === "stored" && item.key.startsWith("stored-")));
    let html = list.length ? grid(list) :
      desc(({stored: "보관 중인 무기가 없습니다.", items: "보유한 소지품이 없습니다.", relics: "보유한 유물이 없습니다."})[page]);
    if (page === "stored") html += line("보관 무기", s.bag.length + " / 20") + go("bag", "전체 보기", "action");
    if (page === "relics") html += line("보관 유물", s.relics.length + " / 20") + go("shop/points", "포인트 진열대", "action");
    return html;
  }

  function menu(s, key) {
    const item = entries(s).find(item => item.key === key);
    if (!item) return ["아이템", desc("이미 사용했거나 옮긴 아이템입니다.")];
    const detail = item.detail();
    return [item.name + (item.group === "gear" ? " " + item.mark : ""),
      (detail.includes('class="equipment-tooltip"') ? "" : '<div class="bag-detail-art" aria-hidden="true">' + item.art + '</div>') + detail, item.rarity];
  }

  function cleanupDetail(s, key) {
    const entry = entries(s).find(item => item.key === key && item.gearItem);
    if (!entry) return ["장비", desc("이미 사용했거나 옮긴 장비입니다.")];
    const {gearItem:item, comparison, rarity} = entry;
    const type = entry.legacy ? (entry.itemType === "weapon" ? "legacyWeapon" : "legacyArmor") :
      key.startsWith("blade-") ? "blade" : key.startsWith("huntarmor-") ? "chest" : "outfit";
    const quote = cleanup?.quotes.get(entry.id);
    const status = quote ? quote.blocked || "분해 시 각인석 " + fmt(quote.ore) + "개" : "기록 장비 · 정리 보호";
    return [entry.name + " " + entry.mark, EquipmentTooltip.render(s,item,type,{comparison,status}), rarity];
  }

  function cleanupButton(action, label, cls = "action", attributes = "") {
    return '<button type="button" class="' + cls + '" data-bag-cleanup="' + action + '"' + attributes + '>' + label + '</button>';
  }

  function cleanupView(s) {
    if (cleanup.result) {
      return '<section class="bag-cleanup-scene bag-cleanup-result" aria-label="분해 결과">' +
        '<div aria-hidden="true" class="bag-cleanup-reward"></div>' +
        '<h2 data-cleanup-result tabindex="-1">장비 ' + fmt(cleanup.result.count) + '개 분해 완료</h2>' +
        '<p>각인석 <strong>+' + fmt(cleanup.result.ore) + '개</strong></p></section>';
    }
    cleanup.quotes = new Map(Game.forgeItems.bulkList(s).map(item => [item.id,item]));
    const items = entries(s).filter(item => item.group === "gear" && !item.wornSlot);
    markMatchingGear(items);
    const reviewing = !!cleanup.request;
    const shown = reviewing ? items.filter(item => cleanup.request.ids.includes(item.id)) : items;
    const badges = reviewing ? ["normal","magic","rare"].map(key => {
      const matches = shown.filter(item => item.rarity.key === key);
      return matches.length ? '<li>' + matches[0].rarity.name + ' ' + fmt(matches.length) + '개</li>' : '';
    }).join("") : "";
    const tools = reviewing ? '<ul class="bag-cleanup-rarities" aria-label="선택한 장비 등급">' + badges + '</ul>' :
      '<div class="bag-cleanup-tools">' + cleanupButton("recommend","일반 중복 선택") +
      cleanupButton("inspect","비교·상세","action",' aria-pressed="' + cleanup.inspect + '"') + '</div>';
    const cards = shown.map(item => tile(item,{
      inspect:reviewing || cleanup.inspect,
      picked:cleanup.selected.has(item.id),
      blocked:cleanup.quotes.get(item.id)?.blocked ?? "기록 장비는 정리에서 보호됩니다.",
    }));
    return '<section class="bag-cleanup-scene" aria-label="' + (reviewing ? '분해할 장비' : '보관 장비 선택') + '">' +
      tools + '<div class="bag-cleanup-scroll" data-cleanup-view="' + (reviewing ? 'review' : 'select') + '">' +
      (cards.length ? '<div class="bag-grid">' + cards.join("") + '</div>' : desc("보관 장비가 없습니다.")) +
      '</div></section>';
  }

  function recommendation(s) {
    return Game.forgeItems.bulkList(s,[...cleanup.selected]).filter(item => item.recommended && !item.blocked);
  }

  function cleanupTotal() {
    const items = [...cleanup.selected].map(id => cleanup.quotes.get(id)).filter(item => item && !item.blocked);
    return {
      count: items.length,
      ore: items.reduce((total,item) => total + item.ore,0),
    };
  }

  function paintSelection(s) {
    const {count,ore} = cleanup.request ? {count:cleanup.request.ids.length,ore:cleanup.request.ore} : cleanupTotal();
    const review = document.querySelector('[data-bag-cleanup="review"]');
    if (review) {
      review.textContent = fmt(count) + "개 분해 · 각인석 " + fmt(ore) + "개";
      review.disabled = !count;
    }
    const recommend = document.querySelector('[data-bag-cleanup="recommend"]');
    if (recommend) {
      const focused = document.activeElement === recommend;
      recommend.disabled = !recommendation(s).length;
      if (focused && recommend.disabled && count) review?.focus({preventScroll:true});
    }
    for (const button of document.querySelectorAll('[data-bag-cleanup="toggle"]:not(:disabled)')) {
      const selected = cleanup.selected.has(button.dataset.cleanupId);
      button.setAttribute("aria-pressed",String(selected));
      button.querySelector(".bag-cleanup-mark").toggleAttribute("data-visible",selected);
    }
    const message = document.querySelector("[data-cleanup-message]");
    message.textContent = cleanup.message;
    message.hidden = !cleanup.message;
    const live = document.querySelector("[data-cleanup-live]");
    const text = fmt(count) + "개 선택 · 각인석 " + fmt(ore) + "개";
    if (live.textContent !== text) live.textContent = text;
  }

  function beforeRender() {
    const scroller = document.querySelector('[data-cleanup-view="select"]');
    if (cleanup && scroller) cleanup.scrollTop = scroller.scrollTop;
  }

  function afterRender(s) {
    let footer = document.querySelector("[data-bag-cleanup-footer]");
    const bag = !Game.firstJourney.growing(s) && current() === "bag" && ["all","gear"].includes(phonePage("bag"));
    if (!footer && !bag) return;
    if (!footer) {
      footer = document.createElement("div");
      footer.dataset.bagCleanupFooter = "";
      document.querySelector("main").append(footer);
    }
    footer.hidden = !bag;
    if (!bag) return;
    let buttons = cleanupButton("start",controlArt("bag") + "정리");
    if (cleanup) {
      if (cleanup.result) buttons = cleanupButton("back","보관함으로","action");
      else if (cleanup.request) {
        const {ids,ore} = cleanup.request;
        const disabled = cleanup.sending ? " disabled" : "";
        buttons = cleanupButton("back","취소","action",disabled) +
          cleanupButton("confirm",fmt(ids.length) + "개 분해 확정 · 각인석 " + fmt(ore) + "개","primary",disabled);
      } else buttons = cleanupButton("back","닫기") + cleanupButton("review","","primary");
    }
    footer.classList.toggle("bag-cleanup-controls",!!cleanup);
    footer.innerHTML = '<p class="bag-cleanup-message" data-cleanup-message role="status" hidden></p>' +
      '<span class="bag-cleanup-live" data-cleanup-live role="status" aria-live="polite"></span>' +
      '<div class="bag-cleanup-buttons">' + buttons + '</div>';
    if (cleanup && !cleanup.result) {
      paintSelection(s);
      const scroller = document.querySelector('[data-cleanup-view="select"]');
      if (scroller) scroller.scrollTop = cleanup.scrollTop;
    }
    if (cleanupFocus) {
      document.querySelector(cleanupFocus)?.focus({preventScroll:true});
      cleanupFocus = "";
    }
  }

  function closeCleanup() {
    cleanup = null;
    cleanupFocus = "";
  }

  function backCleanup() {
    if (!cleanup || cleanup.sending) return;
    if (cleanup.request) {
      cleanup.request = null;
      cleanupFocus = '[data-bag-cleanup="review"]';
    } else {
      closeCleanup();
      cleanupFocus = '[data-bag-cleanup="start"]';
    }
    render();
    if (!cleanup) el("screen").scrollTop = cleanupReturnScroll;
  }

  function cleanupAction(s,action,id) {
    if (action === "start") {
      cleanupReturnScroll = el("screen").scrollTop;
      cleanup = {selected:new Set(),quotes:new Map(),scrollTop:0,message:"",inspect:false};
      dismissToast();
      cleanupFocus = '[data-bag-cleanup="recommend"]:not(:disabled), [data-bag-cleanup="inspect"]';
      render();
      return;
    }
    if (!cleanup || cleanup.sending) return;
    if (action === "back") return backCleanup();
    if (action === "inspect") {
      cleanup.inspect = !cleanup.inspect;
      cleanupFocus = '[data-bag-cleanup="inspect"]';
      return render();
    }
    if (action === "review") {
      const quote = Game.forgeItems.bulkQuote(s,[...cleanup.selected]);
      if (!quote.ok) {
        finishCleanup(s,quote);
        return render();
      }
      cleanup.request = quote;
      cleanupFocus = '[data-bag-cleanup="back"]';
      return render();
    }
    if (action === "confirm" && cleanup.request) {
      cleanup.sending = true;
      for (const button of document.querySelectorAll("[data-bag-cleanup-footer] button")) button.disabled = true;
      return act("bagGearSalvage",cleanup.request);
    }
    if (action === "recommend") {
      cleanup.inspect = false;
      for (const item of recommendation(s)) cleanup.selected.add(item.id);
      cleanup.message = "";
      if (document.querySelector('[data-bag-cleanup="inspect"][aria-pressed="true"]')) {
        cleanupFocus = '[data-bag-cleanup="review"]';
        return render();
      }
    } else if (action === "toggle") {
      const item = cleanup.quotes.get(id);
      if (!item || item.blocked) return;
      if (!cleanup.selected.delete(id)) cleanup.selected.add(id);
      cleanup.message = "";
    }
    paintSelection(s);
  }

  function finishCleanup(s,result) {
    if (!cleanup) return;
    cleanup.sending = false;
    cleanup.request = null;
    if (result.ok) {
      cleanup.result = result;
      cleanupFocus = "[data-cleanup-result]";
    } else {
      const available = new Set(Game.forgeItems.bulkList(s).filter(item => !item.blocked).map(item => item.id));
      cleanup.selected = new Set([...cleanup.selected].filter(id => available.has(id)));
      cleanup.message = result.message;
      cleanupFocus = '[data-bag-cleanup="review"]:not(:disabled), [data-bag-cleanup="back"]';
    }
  }

  const ownsCleanupRequest = request => !!cleanup?.sending && cleanup.request === request;
  return {view,menu,drawTiles,cleanupDetail,beforeRender,afterRender,cleanupAction,closeCleanup,backCleanup,finishCleanup,ownsCleanupRequest,
    get cleanupActive(){return !!cleanup;}, get cleanupReviewing(){return !!cleanup?.request;},
    get cleanupSending(){return !!cleanup?.sending;}};
})();
