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
  // would be stronger with the worn piece's enhancement and awakening. The copy and the score are the game's.
  function sameLevel(s, item, type) {
    if (!item || (type !== "blade" && type !== "chest") || Game.firstJourney?.fieldOpen?.(s)) return null;
    const worn = type === "blade" ? Game.blades.current(s) : Game.blades.currentArmor(s);
    const even = worn && worn.id !== item.id && Game.forgeItems.evened(worn, item);
    if (!even) return null;
    const now = Game.compareGear(s, item, type);
    if (!now || now.delta >= 0) return null;
    const then = Game.compareGear(s, even, type);
    // level and awakening: the ones that had to be evened, 0 for one that already matched.
    return then && then.delta > 0 ? {level:even.level > item.level ? even.level : 0,
      awakening:(even.awakening || 0) > (item.awakening || 0) ? even.awakening : 0, score:then.score, gain:then.delta} : null;
  }
  // What was evened, in words: `+11이면`, `각성 30회면`, `+11·각성 30회면`. The narrow places say `맞추면` once awakening is in it.
  const evenedWords = found => [found.level && "+" + number(found.level), found.awakening && "각성 " + number(found.awakening) + "회"].filter(Boolean).join("·") +
    (found.awakening ? "면" : "이면");
  const evenedShort = found => found.awakening ? "맞추면" : evenedWords(found);
  function sameLevelMark(found) {
    if (!found) return "";
    return '<small class="bag-compare-label" data-same-level>' + evenedShort(found) + ' ' + number(found.score) +
      ' <i data-tone="up" aria-hidden="true">▲</i></small>';
  }
  const sameLevelText = found => found ? evenedWords(found) + " 장비 점수 " + number(found.score) + ", 착용보다 " + number(found.gain) + " 높음" : "";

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
  return {score, accessible, detail, sameLevel, sameLevelMark, sameLevelText, evenedWords, evenedShort};
})();

const InventoryView = (() => {
  let sortByPower = false;
  let bagFilter = BagFilter.defaults(), filterDraft;
  let storedGear = [], filteredGear = [];
  let cleanup = null;
  let cleanupFocus = "";
  let cleanupReturnScroll = 0;
  let cleanupPlan = null, confirmTimer = 0;

  const forgeButton = (type, label) =>
    '<button class="action" data-go="forge" data-gear="' + type + '">' + label + '</button>';

  function equipment(s, g, type, key, index) {
    const stored = key.startsWith("stored-");
    const deployed = key.startsWith("field-");
    const comparison = Game.compareGear(s, g, type === "weapon" ? "legacyWeapon" : "legacyArmor");
    const retired = Game.recordGearRetired(s);
    const status = stored ? "" : deployed ? "배치" : retired ? "보조" : type === "weapon" ? "기록 검" : "기록";
    return {
      key, comparison:retired ? null : comparison, gearItem:g, legacy:true, itemType:type, compareLabel:!retired && (stored || deployed) ? "기록 검 기준" : "", rarity:Game.blades.itemRarity(g), equipmentMeta:ItemDisplay.metadata(g), group: "gear", name: Game.name(g, type), mark: "+" + fmt(g.level),
      art: gearPortrait(g, type), status,
      detail() {
        const weapon = type === "weapon", journey = Game.isJourneyGear(s, g);
        let actions;
        if (deployed) {
          actions = btn("recall", s.bag.length >= 20 ? "보관 무기 20칸 가득 참" : "보관함으로 회수", index, "primary", s.bag.length >= 20);
        } else if (stored) {
          const locked = retired && Game.isJourneyGear(s, s.weapon);
          actions = btn("equip", locked ? "사냥 종료 후 장착" : "장착", index, "primary", locked);
          if (g.level >= 13 && !journey) {
            const full = s.field.length >= 2 + s.imprints.land;
            actions += btn("deploy", full ? "배치 공간 가득 참" : "사냥터 배치", index, "action", full);
          }
        } else {
          actions = retired ? "" : weapon ? '<button class="action" data-archive-blade>기록 검 대장간</button>' : '<button class="action" data-archive-blade="armor">기록 방어구 대장간</button>';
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
    const retired = Game.recordGearRetired(s);
    const legacyWorn = retired ? (Game.canStoreWeapon(s.weapon) && !Game.isJourneyGear(s, s.weapon)
      ? [equipment(s, s.weapon, "weapon", "auxiliary-weapon")] : []) :
      [equipment(s, s.weapon, "weapon", "weapon"), equipment(s, s.armor, "armor", "armor")];
    const items = [
      ...Game.blades.state(s).items.filter(item=>!item.firstJourneyEmpty).map(item => ({gearItem:item, comparison:Game.compareGear(s,item,"blade"), sameLevel:GearCompareView.sameLevel(s,item,"blade"), key: "blade-"+item.id, group: "gear", name: Game.blades.name(item), rarity:Game.blades.itemRarity(item), equipmentMeta:ItemDisplay.metadata(item), mark: "+"+(item.growthLevel ?? item.level),
        wornSlot:item.id === bladeId ? "weapon" : "", id:item.id,
        art: BladeView.artwork(item), status: Game.endgame.info(s).deployed.includes(item.id) ? "배치" : item.ascended ? "초월" : item.id === bladeId ? "주력" : "", detail: () => BladeView.itemDetail(s,item)})),
      ...Game.blades.armors(s).filter(item=>!item.firstJourneyEmpty).map(item => ({gearItem:item, comparison:Game.compareGear(s,item,"chest"), sameLevel:GearCompareView.sameLevel(s,item,"chest"), key:"huntarmor-"+item.id, group:"gear", name:Game.blades.name(item), rarity:Game.blades.itemRarity(item), equipmentMeta:ItemDisplay.metadata(item), mark:"+"+item.level,
        wornSlot:item.id === armorId ? "chest" : "", id:item.id,
        art:BladeView.artwork(item), status:item.id===armorId?"장착":"", detail:()=>BladeView.armorDetail(s,item)})),
      ...OutfitView.entries(s),
      ...(s.firstJourney ? [] : legacyWorn),
      ...s.bag.flatMap((g, i) => retired && Game.isJourneyGear(s, g) ? [] : [equipment(s, g, "weapon", "stored-" + i, i)]),
      ...s.field.flatMap((g, i) => retired && Game.isJourneyGear(s, g) ? [] : [equipment(s, g, "weapon", "field-" + i, i)]),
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
    // Awakening stones (docs/salvage-awakening/plan.md): what the cleanup pays and the awakening asks.
    stack("awakening-stone","각성석",Game.salvage.held(s),stoneArt(40),"장비를 분해하면 얻습니다. 무기와 흉갑의 각성에 씁니다.",go("bag/gear","장비 보기","action"));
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
    stack("shards", "별의 파편", s.shards, icon("sparkles"), retired ? "대표 유물을 강화할 때 사용합니다." : "별의 제단에서 장비를 각성하거나 대표 유물을 강화합니다.",
      (retired ? "" : go("altar", "별의 제단으로", "action")) + openBtn("relicWorkshop", "유물 강화"));
    stack("fiber", "숲결 섬유", s.forestFiber, icon("trees"), "방어구의 숲 방호 안감을 제작하고 보강합니다.", openBtn("bladeArmorLining","안감 제작"));
    (s.towerFragments || [0,0,0]).forEach((count,i)=>stack("tower-fragment-"+i,["희미한","반짝이는","찬란한"][i]+" 탑 파편",count,icon("gem"),"탑 상자에서 얻은 "+["희미","반짝","찬란"][i]+" 등급 파편입니다. 사용처는 아직 없습니다.",go("tower","탑으로","action"),["희미","반짝","찬란"][i]+" 등급"));
    stack("tickets", "탑 입장권", s.tickets, icon("ticket"), "무한의 탑 1층에서 새 등반을 시작할 때 1장을 사용합니다. 2층 이상 이어가기는 무료입니다.", go("tower", "도전의 탑으로", "action"));
    stack("stones", "전설 제련석", s.stones, icon("gem"), "승급 IV 무기의 초월 합성에 사용합니다.", openBtn("fusion", "합성 재료 보기"));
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
  function tile(item, press) {
    const power = item.wearPower;
    const label = [item.rarity?.name, item.name, item.equipmentMeta, item.mark, item.status, item.affix, item.compareLabel,
      power !== undefined && "착용 시 전투력 " + (power === null ? "확인 불가" : ProfileRules.whole(power)),
      item.comparison && GearCompareView.accessible(item.comparison), GearCompareView.sameLevelText(item.sameLevel), item.gearItem?.locked && "잠금 중"].filter(Boolean).join(" ");
    const open = item.open || "inventory-" + item.key;
    const control = press || ' data-open="' + escapeHtml(open) + '" aria-haspopup="dialog"';
    return '<button class="bag-slot"' + GearGradeView.attribute(item.rarity) + ' data-group="' + item.group + '"' +
      control + ' aria-label="' + escapeHtml(label) + '">' +
      '<span class="bag-slot-art" aria-hidden="true">' + item.art + '</span>' +
      (item.status || item.gearItem?.locked ? '<small class="bag-slot-status">' + (item.gearItem?.locked ? EquipmentTooltip.lockIcon : "") + item.status + '</small>' : '') +
      baseMark(item) +
      '<b class="bag-slot-name">' + (item.gearItem ? ItemDisplay.name(item.gearItem,{label:item.shortName || item.name}) : '<span class="item-name">' + escapeHtml(item.shortName || item.name) + '</span>') + '</b>' +
      (item.affix ? '<small class="bag-slot-affix">'+escapeHtml(item.affix)+'</small>' : '')+
      (power !== undefined ? '<span class="gear-score bag-wear-power"><img src="assets/first-forest/sword-icon.png" alt=""><b>' +
        ProfileRules.brief(power) + '</b></span>' : item.comparison ? GearCompareView.score(item.comparison,true) : '') +
      (item.compareLabel ? '<small class="bag-compare-label">' + escapeHtml(item.compareLabel) + '</small>' : '') +
      (power === undefined ? GearCompareView.sameLevelMark(item.sameLevel) : '') +
      (item.mark ? '<span class="bag-slot-mark' + (item.group === "gear" ? '' : ' item-quantity') + '">' + escapeHtml(item.mark) + '</span>' : '') + '</button>';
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
  // A piece the automatic setting took apart keeps its place, dimmed, with the stones it paid: nothing is left to press.
  function drawTiles(s, draws) {
    const gear = entries(s).filter(item => item.gearItem && !item.legacy);
    return draws.map((draw, order) => {
      const place = 'style="--draw-order:' + order + '"';
      if (draw.salvaged) return '<div class="bag-slot gear-draw-gone" data-group="gear" ' + place + ' role="img" aria-label="' + escapeHtml(draw.salvaged.name + " · 자동 분해 · " + gainText(draw.salvaged)) + '">' +
        '<span class="bag-slot-art">' + drawnArt(draw) + '</span><small>분해</small><em>' + stoneArt(20) + '+' + Game.salvage.format(draw.salvaged.stones) + '</em></div>';
      const item = gear.find(entry => entry.gearItem.id === draw.itemId);
      return item && tile(item, ' data-draw-act="inspect" data-draw-id="' + escapeHtml(draw.itemId) + '" ' + place + ' aria-haspopup="dialog"');
    }).filter(Boolean);
  }
  // Its picture from what the draw still says: the part, the base and, for a weapon, the kind its name ends with.
  function drawnArt(draw) {
    if (draw.kind) return OutfitView.art(draw.kind);
    const item = {base:draw.base,level:0,grade:0,mods:[],rank:Math.max(1,draw.base * 5)};
    if (draw.type === "armor") return BladeView.artwork({...item,type:"armor"});
    for (const weaponKind of Game.blades.weaponKinds) {
      const original = {...item,id:draw.itemId,weaponKind};
      if (draw.salvaged.name === Game.blades.name(original)) return BladeView.artwork(original);
      if (draw.salvaged.name.endsWith(Game.blades.weaponProfile({weaponKind}).name))
        return BladeView.artwork({...item,weaponKind});
    }
    return BladeView.artwork(item);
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
        (item?.gearItem.locked ? '<small class="bag-worn-lock">' + EquipmentTooltip.lockIcon + '</small>' : '') +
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
  function togglePowerSort() {
    sortByPower = !sortByPower;
    render();
    document.querySelector("[data-bag-power-sort]")?.focus({preventScroll:true});
  }

  // The sheet edits a copy. Closing it, including with Back, never changes the list.
  function beginFilter() {
    filterDraft = {...bagFilter};
  }
  function filterHides(id) {
    return storedGear.some(item => item.id === id) && !filteredGear.some(item => item.id === id);
  }
  function filterCount() {
    return fmt(BagFilter.select(storedGear,filterDraft).length) + "개 보기";
  }
  function filterSheet() {
    const headings = {kind:"종류", rarity:"등급", lock:"잠금"};
    const groups = Object.entries(BagFilter.options()).map(([key, options]) =>
      '<div role="group" aria-label="' + headings[key] + '" class="bag-filter-group ' + key + '"><b>' + headings[key] + '</b>' +
      options.map(([value, label]) => {
        const art = key === "kind" && value && value !== "weapon" ?
          '<span class="salvage-kind" aria-hidden="true">' + kindArt(value) + '</span>' : "";
        return '<button class="salvage-option" data-bag-filter="' + key + '" data-value="' + value +
          '" aria-pressed="' + (filterDraft[key] === value) + '"' + (key === "rarity" ? ' data-rarity="' + value + '"' : '') +
          '>' + art + label + '</button>';
      }).join("") + '</div>').join("");
    return ["장비 필터", '<div class="bag-filter-choices">' + groups + '</div>' +
      '<div class="bag-filter-actions"><button class="action" data-bag-filter-reset>초기화</button>' +
      '<button class="primary" data-bag-filter-apply aria-live="polite">' + filterCount() + '</button></div>'];
  }
  function editFilter({bagFilter:key,value}) {
    if (key) filterDraft[key] = value;
    else filterDraft = BagFilter.defaults();
    const sheet = el("modalBody");
    for (const option of sheet.querySelectorAll("[data-bag-filter]"))
      option.setAttribute("aria-pressed",String(filterDraft[option.dataset.bagFilter] === option.dataset.value));
    sheet.querySelector("[data-bag-filter-apply]").textContent = filterCount();
  }
  function applyFilter(clear = false) {
    bagFilter = clear ? BagFilter.defaults() : filterDraft;
    if (!clear) closeModal(false);
    render();
    document.querySelector('[data-open="bagFilter"]')?.focus({preventScroll:true});
    if (!document.querySelector(".bag-slot.journey-guide-target"))
      document.querySelector(".bag-stored-heading")?.scrollIntoView({block:"start"});
  }
  function filterButtons() {
    const on = BagFilter.active(bagFilter);
    const count = on ? '<small>' + BagFilter.summary(bagFilter) + ' · ' + fmt(filteredGear.length) + '개</small>' : '';
    return '<button data-open="bagFilter" aria-haspopup="dialog" class="bag-filter-open' + (on ? ' primary' : '') + '">' +
      controlArt("filter") + '<span>' + (on ? '✓ ' : '') + '장비 필터' + count + '</span></button>' +
      (on ? '<button data-bag-filter-clear aria-label="장비 필터 해제">해제</button>' : '');
  }

  function storedSection(s, group, title, items) {
    if (!items.length && !(group === "gear" && BagFilter.active(bagFilter))) return "";
    let heading = '<h2 id="bag-title-' + group + '">' + title + '</h2>';
    if (group === "gear") {
      storedGear = items;
      filteredGear = BagFilter.select(items,bagFilter);
      items = filteredGear;
      heading = '<div class="bag-stored-heading">' + heading +
        '<button class="action" data-bag-power-sort aria-label="착용 시 전투력 높은 순으로 정렬" aria-pressed="' + sortByPower + '">' +
        (sortByPower ? '✓ ' : '') + '착용 시 전투력 ↓</button></div>' +
        rackLines(s).map(text => '<p class="bag-rack-full">' + text + '</p>').join("");
      if (sortByPower) items = BagPower.sorted(s,items);
    }
    return '<section class="bag-section" aria-labelledby="bag-title-' + group + '">' + heading +
      (items.length ? grid(items) : '<p class="salvage-empty">조건에 맞는 장비가 없습니다.</p>') + '</section>';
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
        storedSection(s,group,group === "gear" ? gearTitle : title,items.filter(item => item.group === group))).join("");
    }
    if (page === "gear") return wornGear(s,all) + storedSection(s,"gear",gearTitle,items.filter(item => item.group === "gear"));
    const list = items.filter(item => page === item.group ||
      (page === "stored" && item.key.startsWith("stored-")));
    let html = list.length ? grid(list) :
      desc(({stored: "보관 중인 무기가 없습니다.", items: "보유한 소지품이 없습니다.", relics: "보유한 유물이 없습니다."})[page]);
    if (page === "stored") html += line("보관 무기", list.length + " / 20") + go("bag", "전체 보기", "action");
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

  // Taking gear apart in bulk (docs/salvage-awakening/plan.md §5; layout: mockups 1·2·3·5). The rules decide what goes
  // and why the rest stays (Game.forgeItems.bulkPick); this screen keeps the conditions, the pieces pressed in or out
  // by hand, and the order on screen — which changes only when a condition does, never under the finger.
  const stoneArt = size => '<img class="salvage-stone" width="' + size + '" height="' + size + '" src="assets/draw/stone-' + (size > 30 ? 96 : 20) + '.png" alt="">';
  const oreArt = size => '<i class="salvage-ore" style="width:' + size + 'px;height:' + size + 'px" aria-hidden="true"></i>';
  const conditions = {kinds:"종류", base:"베이스", tier:"옵션", rarity:"등급"};
  const confirmHoldMs = 400;
  const gearOf = all => new Map(all.filter(entry => entry.gearItem && !entry.legacy).map(entry => [entry.gearItem.id,entry]));
  const baseShort = base => Game.salvage.baseName(base).replace("베이스 ","");

  function openCleanup(s, {guide = false, hunt = false, from = ""} = {}) {
    cleanupReturnScroll = el("screen").scrollTop;
    const filter = structuredClone(guide ? Game.salvage.defaults.guide : Game.salvage.filterOf(s));
    // mode: "now" takes the bag's gear apart; "auto" sets what happens to new gear, with the bag as its example (mockup 4).
    // ask: the rarities waiting for the yes that a unique needs. log: the record stands over the conditions.
    cleanup = {guide, hunt, from, filter, mode:"now", filters:{now:filter, auto:Game.salvage.autoOf(s).filter}, invested:false,
      put:new Set(), out:new Set(), open:"", ask:null, log:false, switchedAt:-Infinity, scrollTop:0, message:"", key:""};
    dismissToast();
    cleanupFocus = '[data-bag-cleanup="tray"]';
  }
  // Opened from another place (the guide card, the hunt, the draw, the awakening scene): the bag's next drawing starts the cleanup.
  function visitCleanup(options) {
    cleanupPlan = options;
    if (current() !== "bag" || !["all","gear"].includes(phonePage("bag"))) return nav("bag/gear");
    closeModal(false);
    render();
  }

  const auto = () => cleanup.mode === "auto";
  const judged = filter => Game.forgeItems.bulkPick(cleanup.scan,filter ?? cleanup.filter,auto() ? {auto:true} : cleanup);
  function rescan(s) {
    const key = JSON.stringify([s.bladeForge?.items,s.bladeForge?.armors,s.bladeForge?.outfit,s.bladeForge?.equipped,s.bladeForge?.armorEquipped]);
    if (cleanup.key === key) return;
    cleanup.key = key;
    cleanup.scan = Game.forgeItems.bulkScan(s).filter(entry => !entry.wornSlot);
    cleanup.cards = gearOf(entries(s));
    arrange();
  }
  function arrange() {
    const list = judged();
    cleanup.gone = list.filter(entry => entry.pick).map(entry => entry.id);
    cleanup.stay = list.filter(entry => !entry.pick).map(entry => entry.id);
  }
  const picked = () => judged().filter(entry => entry.pick);

  function cleanupButton(action, label, cls = "action", attributes = "") {
    return '<button type="button" class="' + cls + '" data-bag-cleanup="' + action + '"' + attributes + '>' + label + '</button>';
  }
  const foot = entry => entry.pick ? "✓ 분해" : (entry.mark === "잠금" ? EquipmentTooltip.lockIcon : "") + escapeHtml(entry.reason);
  const cellLabel = entry => {
    const card = cleanup.cards.get(entry.id);
    return [card.rarity.name,card.name,card.equipmentMeta,card.mark,entry.pick ? "분해" : "남김 · " + entry.reason].filter(Boolean).join(" ");
  };
  // One piece in its small cell: base at the top left, enhancement at the top right, one word below.
  const look = entry => ' data-open="bagCompare:' + escapeHtml(cleanup.cards.get(entry.id).key) + '" aria-haspopup="dialog" aria-label="' + escapeHtml(cellLabel(entry)) + '"';
  function cell(entry, {control, note, named = false}) {
    const card = cleanup.cards.get(entry.id);
    return '<button type="button" class="bag-slot salvage-cell"' + GearGradeView.attribute(card.rarity) + ' data-group="gear" data-cleanup-id="' +
      escapeHtml(entry.id) + '"' + control + '><span class="salvage-base" aria-hidden="true">' + baseShort(entry.item.base) + '</span>' +
      '<span class="bag-slot-mark" aria-hidden="true">' + escapeHtml(card.mark) + '</span><span class="bag-slot-art" aria-hidden="true">' + card.art + '</span>' +
      (named ? '<b class="salvage-name">' + escapeHtml(card.name) + '</b>' : '') + '<small class="salvage-foot">' + note + '</small></button>';
  }
  const pickCell = entry => cell(entry,{note:foot(entry),control:' data-bag-cleanup="toggle" data-pick="' + entry.pick + '" aria-pressed="' + entry.pick +
    '" aria-label="' + escapeHtml(cellLabel(entry)) + '"' + (entry.mark ? " disabled" : "")});
  const section = (title, cells, cls = "") => '<h3 class="salvage-title' + cls + '">' + title + '</h3><div class="salvage-grid">' + cells.join("") + '</div>';

  // The one condition whose loosening brings the most gear in. Loosening the rarity so that a unique comes in is never offered.
  function loosen() {
    const offers = Object.keys(conditions).filter(key => cleanup.filter[key] !== null).map(key => ({key,
      got:judged({...cleanup.filter,[key]:null}).filter(entry => entry.pick)}))
      .filter(({key,got}) => got.length && !(key === "rarity" && got.some(entry => entry.rarity === "unique"))).sort((a,b) => b.got.length - a.got.length);
    return offers[0] && {key:offers[0].key, count:offers[0].got.length};
  }
  function emptyHint() {
    const {filter, scan} = cleanup;
    if (!scan.length) return "보관 장비가 없습니다.";
    if (scan.every(entry => entry.mark)) return "모두 보호된 장비입니다.";
    const none = Object.keys(conditions).find(key => Array.isArray(filter[key]) && !filter[key].length);
    if (none) return conditions[none] + ({kinds:"를",base:"를",rarity:"을"})[none] + " 하나도 고르지 않았습니다.";
    if (filter.kinds && !scan.some(entry => filter.kinds.includes(entry.facts.kind)))
      return "가방에 " + filter.kinds.map(kind => Game.salvage.kindNames[kind]).join("·") + " 장비가 없습니다.";
    return "남는 이유는 장비마다 적혀 있습니다.";
  }

  function cleanupView(s) {
    if (cleanup.result) {
      const {count, stones, ore} = cleanup.result, n = Game.salvage.format;
      return '<section class="bag-cleanup-scene bag-cleanup-result" aria-label="분해 결과">' +
        '<div aria-hidden="true">' + (stones ? stoneArt(64) : oreArt(64)) + '</div>' +
        '<h2 data-cleanup-result tabindex="-1">장비 ' + fmt(count) + '개 분해 완료</h2>' +
        (stones ? '<p>각성석 <strong>+' + n(stones) + '개</strong> <small>(보유 ' + n(Game.salvage.held(s)) + ')</small></p>' : '') +
        '<p>' + oreArt(22) + ' 각인석 <strong>+' + n(ore) + '개</strong></p></section>';
    }
    rescan(s);
    if (cleanup.request) return reviewView();
    if (auto()) return cleanup.log ? logView(s) : autoView(s);
    const byId = new Map(judged().map(entry => [entry.id,entry]));
    const gone = cleanup.gone.map(id => byId.get(id)), stay = cleanup.stay.map(id => byId.get(id));
    const offer = gone.length ? null : loosen();
    const top = gone.length ? section('분해할 장비 <span data-cleanup-count></span> <small>누르면 뺍니다</small>',gone.map(pickCell)) :
      '<div class="salvage-empty"><b>조건에 맞는 장비가 없습니다</b><p>' + escapeHtml(emptyHint()) + '</p>' +
        (offer ? cleanupButton("loosen",(conditions[offer.key] + (offer.key === "base" || offer.key === "kinds" ? "를" : "을")) + " 모두로 · " + fmt(offer.count) + "개","salvage-option",' data-cleanup-key="' + offer.key + '"') : '') + '</div>';
    return '<section class="bag-cleanup-scene" aria-label="분해할 장비 고르기"><div class="bag-cleanup-scroll" data-cleanup-view="select">' + top +
      (stay.length ? section('남길 장비 <span data-cleanup-stay></span> <small>누르면 넣습니다</small>',stay.map(pickCell)," stay") : '') + '</div></section>';
  }
  const gainText = ({stones, ore}) => '각성석 +' + Game.salvage.format(stones) + ' · 각인석 +' + Game.salvage.format(ore);
  const total = tally => tally.count.reduce((sum,n) => sum + n,0);
  // What new gear would be taken apart, shown on the bag's own gear, which stays. The first line is the state and the total.
  function autoView(s) {
    const {on} = Game.salvage.autoOf(s), log = Game.salvage.logOf(s), sum = total(log.auto), full = total(log.full);
    const byId = new Map(judged().map(entry => [entry.id,entry]));
    const gone = cleanup.gone.map(id => byId.get(id)), stay = cleanup.stay.map(id => byId.get(id)), n = Game.salvage.format;
    const none = Object.keys(conditions).some(key => Array.isArray(cleanup.filter[key]) && !cleanup.filter[key].length);
    const state = '<b data-auto-state="' + (on ? "on" : "off") + '">' + (on ? "켜짐" : "꺼짐") + '</b>';
    const got = sum ? "지금까지 " + n(sum) + "개 → 각성석 +" + n(log.auto.stones) : full ? "가득 차서 분해 " + n(full) + "개" : "";
    const head = got ? cleanupButton("log",state + '<span>' + got + '</span><em>기록</em>',"salvage-option salvage-record") :
      '<p class="salvage-state">' + state + (on ? ' 다음에 얻는 장비부터 분해합니다' : ' 켜면 새로 얻는 장비만 분해합니다') + '</p>';
    return '<section class="bag-cleanup-scene" aria-label="자동 분해">' + head + '<div class="bag-cleanup-scroll" data-cleanup-view="auto">' +
      (gone.length ? section('지금 가방으로 미리 보기 · 이런 장비 <span data-auto-count>' + fmt(gone.length) + '</span>',gone.map(entry =>
        cell(entry,{note:GearCompareView.score(cleanup.cards.get(entry.id).comparison,true),control:look(entry)}))) :
        '<div class="salvage-empty"><b>' + (none ? escapeHtml(emptyHint()) : "지금 가방에는 이런 장비가 없습니다") + '</b>' + (none ? '' : '<p>새로 얻는 장비에는 조건이 적용됩니다.</p>') + '</div>') +
      (stay.length ? section('남길 장비 <span>' + fmt(stay.length) + '</span>',stay.map(entry =>
        cell(entry,{note:foot(entry),control:' data-pick="false"' + look(entry)}))," stay") : '') + '</div></section>';
  }
  function logView(s) {
    const log = Game.salvage.logOf(s), why = {auto:"자동 분해", full:"가득 참"};
    const tally = key => !total(log[key]) ? "" : '<div class="salvage-tally"><b>' + why[key] + ' ' + fmt(total(log[key])) + '개</b><span>' + gainText(log[key]) + '</span>' +
      '<ul class="bag-cleanup-rarities">' + Game.salvage.rarities.map((name,i) => log[key].count[i] ? '<li data-rarity="' + name + '">' + Game.salvage.rarityNames[name] + ' ' + fmt(log[key].count[i]) + '</li>' : '').join("") + '</ul></div>';
    return '<section class="bag-cleanup-scene" aria-label="자동 분해 기록"><div class="bag-cleanup-scroll" data-cleanup-view="log" tabindex="0">' + tally("auto") + tally("full") +
      '<h3 class="salvage-title">최근 ' + fmt(log.recent.length) + '개</h3><ol class="salvage-log">' + log.recent.map(row => '<li><span data-rarity="' + row.rarity + '">' +
        escapeHtml(row.name) + '</span><small>' + Game.salvage.rarityNames[row.rarity] + ' · ' + Game.salvage.baseName(row.base) + ' · ' + why[row.why] + '</small><b>' + stoneArt(20) + ' +' +
        Game.salvage.format(row.stones) + '</b></li>').join("") + '</ol></div></section>';
  }
  function reviewView() {
    const chosen = new Set(cleanup.request.ids), items = cleanup.scan.filter(entry => chosen.has(entry.id));
    const again = entry => entry.invested || entry.better || entry.rarity === "unique";
    const care = items.filter(again), rest = items.filter(entry => !again(entry));
    const badges = Game.salvage.rarities.map(key => [key,items.filter(entry => entry.rarity === key).length]).filter(([,count]) => count)
      .map(([key,count]) => '<li data-rarity="' + key + '">' + Game.salvage.rarityNames[key] + ' ' + fmt(count) + '</li>').join("");
    const why = entry => (entry.invested || (entry.rarity === "unique" ? "유니크" : "더 좋음")) + " · 각성석 +" + Game.salvage.format(entry.stones);
    return '<section class="bag-cleanup-scene" aria-label="분해할 장비"><ul class="bag-cleanup-rarities" aria-label="선택한 장비 등급">' + badges + '</ul>' +
      '<div class="bag-cleanup-scroll" data-cleanup-view="review">' +
      (care.length ? '<h3 class="salvage-title care">다시 볼 장비 ' + fmt(care.length) + ' · 되돌릴 수 없습니다</h3><div class="salvage-grid wide">' +
        care.map(entry => cell(entry,{named:true,note:escapeHtml(why(entry)),control:look({...entry,pick:true})})).join("") + '</div>' : '') +
      (rest.length ? (care.length ? '<h3 class="salvage-title">나머지 ' + fmt(rest.length) + '</h3>' : '') + '<div class="salvage-grid">' +
        rest.map(entry => cell(entry,{note:GearCompareView.score(cleanup.cards.get(entry.id).comparison,true),control:look({...entry,pick:true})})).join("") + '</div>' : '') +
      '</div></section>';
  }

  // Normal and unique gear has no option tier: with only those asked for, the tier condition decides nothing.
  const tierIdle = () => auto() && !!cleanup.filter.rarity?.every(name => name === "normal" || name === "unique");
  function chipText(key) {
    const value = cleanup.filter[key], S = Game.salvage;
    if (key === "tier" && tierIdle()) return "안 쓰임";
    if (value === null) return "모두";
    if (key === "tier") return value + "티어 이하";
    if (value === "worn") return "착용 미만";
    if (!value.length) return "없음";
    if (key === "kinds") return value.length === 1 ? S.kindNames[value[0]] : value.length + "종류";
    if (key === "base") return value.length === 1 ? baseShort(value[0]) : value.length + "개";
    return value.length > 2 ? value.length + "등급" : value.map(name => S.rarityNames[name]).join("·");
  }
  function option(key, value, label, on, extra = "") {
    return cleanupButton("pick",label,"salvage-option",' data-cleanup-key="' + key + '" data-cleanup-value="' + value + '" aria-pressed="' + on + '"' + extra);
  }
  const kindArt = kind => ["sword","axe","mace","dagger"].includes(kind) ?
    BladeView.artwork({id:"b1",base:5,level:0,mods:[],weaponKind:kind,rank:1}) : OutfitView.art(kind === "chest" ? "armor" : kind);
  function tray() {
    const key = cleanup.open, {filter} = cleanup, value = filter[key], all = option(key,"all","모두",value === null);
    const has = v => Array.isArray(value) && value.includes(v);
    if (key === "kinds") return '<div class="salvage-options kinds">' + all + Game.salvage.kinds.map(kind => option(key,kind,
      '<span class="salvage-kind" aria-hidden="true">' + kindArt(kind) + '</span><small>' + Game.salvage.kindNames[kind] + '</small>',has(kind))).join("") + '</div>';
    if (key === "base") return '<p>착용 미만 = 착용한 같은 부위보다 낮은 베이스</p><div class="salvage-options two">' + all + option(key,"worn","착용 미만",value === "worn") +
      '</div><div class="salvage-options six">' + Array.from({length:12},(_,i) => option(key,i + 1,baseShort(i + 1),has(i + 1),' aria-label="베이스 ' + baseShort(i + 1) + '"')).join("") + '</div>';
    if (key === "tier") return '<p>' + (value === null ? "옵션 티어를 따지지 않습니다." : value === 9 ? "<b>10티어가 있으면 남김</b> · 옵션 없으면 통과" : "<b>" + (value + 1) + "티어 이상이 있으면 남김</b> · 옵션 없으면 통과") +
      '</p><div class="salvage-options five">' + all + Array.from({length:9},(_,i) => option(key,i + 1,(i + 1) + (value === i + 1 ? "<small>이하</small>" : ""),value === i + 1,
        ' aria-label="' + (i + 1) + '티어 이하"' + (i + 1 < value ? " data-within" : ""))).join("") + '</div>';
    if (cleanup.ask) return '<p class="ask"><b>유니크도 새로 얻는 즉시 분해할까요?</b> 분해한 장비는 되돌릴 수 없습니다.</p><div class="salvage-options two">' +
      cleanupButton("unique","유니크는 남기기","salvage-option",' data-cleanup-value="keep"') + cleanupButton("unique","유니크도 분해","salvage-option",' data-cleanup-value="take"') + '</div>';
    return '<p>' + (auto() ? "착용 장비보다 좋으면 남깁니다. 일반은 그만한 장비가 이미 있으면 분해합니다." : "여러 개를 고를 수 있습니다.") + '</p><div class="salvage-options five">' + all + Game.salvage.rarities.map(name =>
      option(key,name,Game.salvage.rarityNames[name],has(name),' data-rarity="' + name + '"')).join("") + '</div>' + (auto() ? "" : '<div class="salvage-options">' +
      option("invested","on","강화·각성·세공한 장비도 포함",cleanup.invested) + '</div>');
  }
  function dock() {
    return (cleanup.open ? '<div class="salvage-tray" role="group" aria-label="' + conditions[cleanup.open] + ' 조건">' + tray() + '</div>' : '') +
      '<div class="salvage-chips">' + Object.entries(conditions).map(([key,name]) => cleanupButton("tray",
        '<small>' + name + '</small><b>' + chipText(key) + '</b>',"salvage-chip",' data-cleanup-key="' + key + '" aria-expanded="' + (cleanup.open === key) + '"' + (key === "tier" && tierIdle() ? " disabled" : ""))).join("") + '</div>';
  }

  function cleanupDetail(s, key) {
    const entry = entries(s).find(item => item.key === key && item.gearItem);
    if (!entry) return ["장비", desc("이미 사용했거나 옮긴 장비입니다.")];
    const {gearItem:item, comparison, rarity} = entry;
    const type = key.startsWith("blade-") ? "blade" : key.startsWith("huntarmor-") ? "chest" : "outfit";
    const q = Game.forgeItems.quote(s,item.id);
    // This window only compares; where the piece is worked on is said in one line (docs/awaken-early/plan.md §4.1).
    const acts = "장착·세공" + (type !== "outfit" && Game.awakening.open(s) ? "·각성은" : "은");
    return [entry.name + " " + entry.mark, EquipmentTooltip.render(s,item,type,{comparison,lock:false,status:q ? "분해하면 " + EquipmentTooltip.salvageGain(q) : "",
      actions:'<p class="equipment-same-level" data-cleanup-where>' + acts + ' 보관함에서 합니다.</p>'}), rarity];
  }

  // Counts, totals and the cells' own marks, without moving a cell.
  function paintSelection() {
    const list = judged(), chosen = list.filter(entry => entry.pick), sum = key => chosen.reduce((total,entry) => total + entry[key],0);
    const put = (selector,text) => { const node = document.querySelector(selector); if (node) node.textContent = text; };
    put("[data-cleanup-count]",fmt(chosen.length));
    put("[data-cleanup-stay]",fmt(list.length - chosen.length));
    for (const entry of list) {
      const button = document.querySelector('.salvage-cell[data-bag-cleanup="toggle"][data-cleanup-id="' + CSS.escape(entry.id) + '"]');
      if (!button || button.dataset.pick === String(entry.pick)) continue;
      button.dataset.pick = entry.pick;
      button.setAttribute("aria-pressed",String(entry.pick));
      button.setAttribute("aria-label",cellLabel(entry));
      button.querySelector(".salvage-foot").innerHTML = foot(entry);
    }
    const review = document.querySelector('[data-bag-cleanup="review"]');
    const n = Game.salvage.format, stones = sum("stones"), ore = sum("ore");
    if (review) {
      review.innerHTML = '<b>' + fmt(chosen.length) + '개 분해</b><small>' + (stones || !chosen.length ? stoneArt(14) + ' 각성석 +' + n(stones) + ' · ' : '') + oreArt(14) + ' 각인석 +' + n(ore) + '</small>';
      review.disabled = !chosen.length;
    }
    const message = document.querySelector("[data-cleanup-message]");
    message.textContent = cleanup.message;
    message.hidden = !cleanup.message;
    const live = document.querySelector("[data-cleanup-live]"), text = fmt(chosen.length) + "개 선택 · 각성석 " + n(stones) + "개 · 각인석 " + n(ore) + "개";
    if (live.textContent !== text) live.textContent = text;
  }

  // The gear the player can awaken now: the one the trip started from, then worn gear, then the rest.
  function awakenTarget(s) {
    const list = Game.forgeItems.list(s).filter(entry => entry.type !== "outfit")
      .sort((a,b) => (b.id === cleanup.from) - (a.id === cleanup.from) || !!b.wornSlot - !!a.wornSlot);
    return list.find(entry => Game.awakening.quote(s,entry.id).ok)?.id || "";
  }

  function beforeRender() {
    storedGear = filteredGear = [];
    const scroller = document.querySelector('[data-cleanup-view="select"],[data-cleanup-view="auto"]');
    if (cleanup && scroller) cleanup.scrollTop = scroller.scrollTop;
    if (cleanup && !cleanupFocus && !modal) cleanupFocus = focusKey(document.activeElement);
    // Before the page's title and tabs are drawn, so they are the cleanup's own from the first frame.
    if (cleanupPlan && current() === "bag") {
      const plan = cleanupPlan;
      cleanupPlan = null;
      openCleanup(state,plan);
    }
  }
  // A redraw replaces the cells and buttons; focus goes to the same one again.
  function focusKey(node) {
    const d = node?.dataset;
    if (!d?.bagCleanup) return "";
    return '[data-bag-cleanup="' + d.bagCleanup + '"]' + ["cleanupId","cleanupKey","cleanupValue"].filter(name => d[name] !== undefined)
      .map(name => '[data-' + name.replace(/[A-Z]/g,c => "-" + c.toLowerCase()) + '="' + CSS.escape(d[name]) + '"]').join("");
  }

  const guideCard = s => s.apprentice?.auto === false ? null : Game.guideEngine.card(s, Game.guideDeps);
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
    let buttons = cleanupButton("start",controlArt("bag") + "정리"), above = "";
    if (cleanup) {
      if (cleanup.result) {
        // A guide's reward still to be taken comes first: an awakening done before it would pass the awakening guide by unpaid.
        const target = cleanup.from || guideCard(s)?.ready ? "" : awakenTarget(s);
        buttons = cleanupButton("back",cleanup.from ? "각성으로" : cleanup.guide || cleanup.hunt ? "모험으로" : "보관함으로",target ? "action" : "primary") +
          (target ? cleanupButton("awaken","각성하러 가기","primary",' data-cleanup-id="' + target + '"') : "");
      } else if (cleanup.request) {
        const {ids, stones, ore} = cleanup.request, wait = cleanup.readyAt - performance.now();
        const disabled = cleanup.sending ? " disabled" : "", n = Game.salvage.format;
        above = '<div class="salvage-total">' + (stones ? '<span>' + stoneArt(22) + ' 각성석 <b>+' + n(stones) + '</b></span>' : '') +
          '<span>' + oreArt(22) + ' 각인석 <b>+' + n(ore) + '</b></span></div>';
        buttons = cleanupButton("back","취소","action",disabled) +
          cleanupButton("confirm",fmt(ids.length) + "개 분해 확정","primary",disabled + (wait > 0 ? ' aria-disabled="true"' : ''));
        clearTimeout(confirmTimer);
        if (wait > 0) confirmTimer = setTimeout(() => document.querySelector('[data-bag-cleanup="confirm"]')?.removeAttribute("aria-disabled"),wait);
      } else if (cleanup.log) buttons = cleanupButton("back","돌아가기");
      else if (auto()) {
        const {on} = Game.salvage.autoOf(s), empty = Object.values(cleanup.filter).some(value => Array.isArray(value) && !value.length);
        above = dock();
        buttons = cleanupButton("back","닫기") + cleanupButton("switch",on ? "자동 분해 끄기" : '<b>자동 분해 켜기</b><small>새 장비부터 · 가방은 그대로</small>',on ? "action wide" : "primary",
          ' aria-pressed="' + on + '"' + (!on && (cleanup.ask || empty) ? " disabled" : ""));
      } else {
        above = dock();
        buttons = cleanupButton("back","닫기") + cleanupButton("review","","primary");
      }
    }
    if (!cleanup) buttons = filterButtons() + buttons;
    footer.classList.toggle("bag-cleanup-controls",!!cleanup);
    footer.innerHTML = '<p class="bag-cleanup-message" data-cleanup-message role="status" hidden></p>' +
      '<span class="bag-cleanup-live" data-cleanup-live role="status" aria-live="polite"></span>' + (above ? '<div class="salvage-dock">' + above + '</div>' : '') +
      '<div class="bag-cleanup-buttons">' + buttons + '</div>';
    if (cleanup && !cleanup.result && !cleanup.request && !cleanup.log) {
      if (!auto()) paintSelection();
      const scroller = document.querySelector('[data-cleanup-view="select"],[data-cleanup-view="auto"]');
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
    clearTimeout(confirmTimer);
  }

  function backCleanup() {
    if (!cleanup || cleanup.sending) return;
    if (cleanup.request) {
      cleanup.request = null;
      cleanupFocus = '[data-bag-cleanup="review"]';
    } else if (cleanup.log) {
      cleanup.log = false;
      cleanupFocus = '[data-bag-cleanup="log"]';
    } else if (cleanup.ask) {
      cleanup.ask = null;
      cleanupFocus = '[data-bag-cleanup="pick"][data-cleanup-value="unique"]';
    } else if (cleanup.open && !cleanup.result) {
      cleanupFocus = '[data-bag-cleanup="tray"][data-cleanup-key="' + cleanup.open + '"]';
      cleanup.open = "";
    } else {
      const {from, guide, hunt} = cleanup;
      closeCleanup();
      if (from) return awaken(from);
      if (guide || hunt) return nav("world");
      cleanupFocus = '[data-bag-cleanup="start"]';
    }
    render();
    if (!cleanup) el("screen").scrollTop = cleanupReturnScroll;
  }
  // The awakening scene over the bag; closing it comes back to that piece's own detail.
  function awaken(id) {
    closeCleanup();
    render();
    GearAwakeningView.fromBag(id);
  }

  // The guide's cleanup starts from the guide's own conditions and leaves the saved ones alone.
  function changed(filter) {
    cleanup.filter = cleanup.filters[cleanup.mode] = filter;
    cleanup.message = "";
    cleanup.scrollTop = 0;
    document.querySelector('[data-cleanup-view="select"],[data-cleanup-view="auto"]')?.scrollTo(0,0);
    arrange();
    const action = auto() ? "salvageAuto" : "salvageFilter";
    if (!cleanup.guide) void locked(() => {
      if (Game.perform(state,action,{filter:structuredClone(filter)}).ok) save();
    });
  }
  function choose(key, raw) {
    const {filter} = cleanup;
    if (key === "invested") {
      cleanup.invested = !cleanup.invested;
      cleanup.scrollTop = 0;
      return arrange();
    }
    const unique = rarity => rarity === null || rarity.includes("unique");
    const set = value => {
      if (key === "rarity" && auto() && unique(value) && !unique(filter.rarity)) cleanup.ask = {value, readyAt:performance.now() + confirmHoldMs};
      else changed({...filter,[key]:value});
    };
    if (raw === "all" || raw === "worn") return set(raw === "all" ? null : raw);
    if (key === "tier") return changed({...filter,tier:Number(raw)});
    const value = key === "base" ? Number(raw) : raw, now = Array.isArray(filter[key]) ? filter[key] : [];
    const order = key === "kinds" ? Game.salvage.kinds : key === "rarity" ? Game.salvage.rarities : Array.from({length:12},(_,i) => i + 1);
    set(order.filter(entry => now.includes(entry) !== (entry === value)));
  }

  function cleanupAction(s,action,data = {}) {
    if (action === "start") {
      // While a board guide asks to take gear apart, the cleanup starts from the guide's own conditions (plain gear only)
      // and leads back to the hunt, where its card waits (docs/awaken-early/plan.md §3.8).
      const card = guideCard(s);
      openCleanup(s,{guide:card?.closing === "bag.cleanup"});
      return render();
    }
    if (!cleanup || cleanup.sending) return;
    if (action === "back") return backCleanup();
    if (action === "awaken") return awaken(data.cleanupId);
    if (action === "review") {
      const quote = Game.forgeItems.bulkQuote(s,picked().map(entry => entry.id));
      if (!quote.ok) {
        finishCleanup(s,quote);
        return render();
      }
      cleanup.open = "";
      cleanup.request = quote;
      cleanup.readyAt = performance.now() + confirmHoldMs;
      cleanupFocus = '[data-bag-cleanup="back"]';
      return render();
    }
    if (action === "confirm" && cleanup.request) {
      if (performance.now() < cleanup.readyAt) return;
      cleanup.sending = true;
      for (const button of document.querySelectorAll("[data-bag-cleanup-footer] button")) button.disabled = true;
      return act("bagGearSalvage",cleanup.request);
    }
    if (action === "mode") {
      if (cleanup.mode === data.cleanupValue) return;
      cleanup.mode = data.cleanupValue;
      cleanup.filter = cleanup.filters[cleanup.mode];
      Object.assign(cleanup,{open:"",ask:null,message:"",scrollTop:0});
      document.querySelector('[data-cleanup-view]')?.scrollTo(0,0);
      arrange();
      return render();
    }
    if (action === "log") {
      cleanup.log = true;
      cleanup.open = "";
      cleanup.ask = null;
      cleanupFocus = '[data-bag-cleanup="back"]';
      return render();
    }
    // The answer stands where 유니크 was pressed, so a second tap of that press is not an answer.
    if (action === "unique" && cleanup.ask) {
      if (performance.now() < cleanup.ask.readyAt) return;
      const {value} = cleanup.ask;
      cleanup.ask = null;
      if (data.cleanupValue === "take") changed({...cleanup.filter,rarity:value});
      else if (value === null) changed({...cleanup.filter,rarity:Game.salvage.rarities.filter(name => name !== "unique")});
      cleanupFocus = '[data-bag-cleanup="tray"][data-cleanup-key="rarity"]';
      return render();
    }
    if (action === "switch") {
      if (performance.now() - cleanup.switchedAt < confirmHoldMs) return;
      cleanup.switchedAt = performance.now();
      const filter = structuredClone(cleanup.filter);
      return locked(() => {
        const result = Game.perform(state,"salvageAuto",{on:!Game.salvage.autoOf(state).on,filter});
        if (result.ok) save();
        else if (cleanup) cleanup.message = result.message;
        if (cleanup) cleanupFocus = '[data-bag-cleanup="switch"]';
        render();
      });
    }
    if (action === "tray") {
      cleanup.ask = null;
      cleanup.open = cleanup.open === data.cleanupKey ? "" : data.cleanupKey;
      return render();
    }
    if (action === "pick") {
      choose(data.cleanupKey,data.cleanupValue);
      return render();
    }
    if (action === "loosen") {
      changed({...cleanup.filter,[data.cleanupKey]:null});
      cleanupFocus = '[data-bag-cleanup="review"]';
      return render();
    }
    if (action === "toggle") {
      const id = data.cleanupId, {put, out} = cleanup, entry = judged().find(item => item.id === id);
      if (!entry || entry.mark) return;
      if (entry.pick) { put.delete(id); out.add(id); }
      else {
        out.delete(id);
        if (!judged().find(item => item.id === id).pick) put.add(id);
      }
      cleanup.message = "";
      paintSelection();
    }
  }

  function finishCleanup(s,result) {
    if (!cleanup) return;
    cleanup.sending = false;
    cleanup.request = null;
    if (result.ok) {
      cleanup.result = result;
      cleanup.open = "";
      cleanupFocus = "[data-cleanup-result]";
    } else {
      cleanup.key = "";
      cleanup.message = result.message;
      cleanupFocus = '[data-bag-cleanup="review"]:not(:disabled), [data-bag-cleanup="back"]';
    }
  }

  const cleanupTitle = () => cleanup.request ? "분해 확인" : cleanup.log ? "자동 분해 기록" : auto() ? "자동 분해" : "장비 정리";
  // The two ways of the cleanup, at the right of its title. A trip made for the guide has only the one.
  const cleanupTabs = () => !cleanup || cleanup.guide || cleanup.request || cleanup.result || cleanup.log ? "" : '<div class="salvage-modes" role="group" aria-label="분해 방법">' +
    [["now","지금 정리"],["auto","자동 분해"]].map(([mode,label]) => cleanupButton("mode",label,"salvage-option",' data-cleanup-value="' + mode + '" aria-pressed="' + (cleanup.mode === mode) + '"')).join("") + '</div>';
  // How full the racks are, only once one has reached its number: the stored gear's own line, and the hunt's bag.
  const rackLine = row => row.name + ' ' + fmt(row.count - row.used) + ' / ' + fmt(row.capacity) + ' · 예비 ' + fmt(row.used) + ' / ' + fmt(row.spare);
  const rackLines = s => Game.rackStatus(s).filter(row => row.count >= row.capacity).map(rackLine);
  const ownsCleanupRequest = request => !!cleanup?.sending && cleanup.request === request;
  return {view,menu,drawTiles,togglePowerSort,filterHides,beginFilter,filterSheet,editFilter,applyFilter,
    cleanupDetail,beforeRender,afterRender,cleanupAction,visitCleanup,cleanupTitle,cleanupTabs,rackLines,closeCleanup,backCleanup,finishCleanup,ownsCleanupRequest,stoneArt,gainText,drawnArt,
    get cleanupActive(){return !!cleanup;}, get cleanupReviewing(){return !!cleanup?.request;},
    get cleanupSending(){return !!cleanup?.sending;}};
})();
