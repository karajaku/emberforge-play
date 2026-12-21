"use strict";
const BladeView = (() => {
  const rules = () => Game.blades;
  // `marks`: the wounds the worn weapon needs for a rupture (the dagger's four).
  const styleHints = marks => ({
    heavy: "기세를 모아 일격을 가합니다.",
    counter: "적 스킬 예고에 일반 타격을 방어로 바꿉니다. 막으면 다음 공격으로 되받습니다.",
    wound: "상처는 출혈을 일으켜 내 공격에 더해집니다. 상처 " + marks + "개부터 다음 공격이 방어를 뚫고 파열됩니다.",
  });
  const sideLabel = {prefix: "접두", suffix: "접미"};
  const isArmor = item => item.type === "armor";
  const label = item => ItemDisplay.label(item);
  const prefix = item => isArmor(item) ? "bladeArmor" : "blade";
  function sprite(item, stage = Game.bladeStage({level:item.level, grade:0})) {
    if (isArmor(item)) return "cuirass";
    const sword = SwordArt.sprite(item, stage);
    if (sword) return sword;
    return ["axe","mace","dagger"].includes(item.weaponKind) ? "blade-" + item.weaponKind : "blade" + (stage || "");
  }
  function damageRange(stats) {
    return stats.minDamage === stats.maxDamage ? fmt(stats.minDamage) : fmt(stats.minDamage) + "–" + fmt(stats.maxDamage);
  }
  // Preview the selected weapon with the rest of the worn equipment, as at entry.
  // Map difficulty and effects that only trigger during a fight are excluded.
  function timing(s,item,place) {
    const haste=rules().skills(s,item).mods.haste || 0;
    const calc=place==="boss" ? AttackSpeedCombat.timing : AttackSpeedCombat.mapTiming;
    return calc(item.weaponKind ?? "sword",haste);
  }
  // PB1: the one weapon format of the game (web/unit-display.js). UC1-1: the boss retry fights at the map's pace, so
  // its own "지정 보스" line is gone.
  function hitLine(s,item) {
    return UnitDisplay.weapon(s,item);
  }
  const hitMark=(s,item,place)=>'<span class="gear-pace">'+hitLine(s,item,place)+'</span>';
  // The first journey's own pictures: the stone-headed hammer, and the wooden pair for every other marked item.
  const journeyArt = item => item.firstForestItem.startsWith("stoneHammer-") ? "stone-hammer" : item.type === "armor" ? "wood-armor" : "wood-sword";
  const firstArt = name => "assets/first-forest/" + name + ".png" + (name === "wood-sword" ? "?v=ws1" : "");
  const artPath = item => {
    if (item.firstForestItem) return firstArt(journeyArt(item));
    const key = sprite(item);
    return SwordArt.get(key)?.iconSrc || "assets/" + key + "-sheet.png";
  };
  // FL1 A: in the forge scene the wooden sword is the rim-lit picture (the fire's side lit), back to the plain one if it fails.
  const sceneArt = item => !item.firstForestItem ? "" : journeyArt(item) === "wood-sword" ?
    '<img class="ff-forge-equipment" alt="" data-forge-light="wood-sword" src="assets/first-forest/wood-sword-rimlit.png?v=ws1" onerror="this.onerror=null;this.src=\'' + artPath(item) + '\'">' :
    '<img class="ff-forge-equipment" alt="" src="' + artPath(item) + '">';
  const swordPortrait = art => '<span class="gear-portrait" aria-hidden="true" data-sword-art="' +
    art.id + '" style="--sword-icon:url(' + art.iconSrc + ')"></span>';
  function artwork(item) {
    const sword = !item.firstForestItem && SwordArt.get(sprite(item));
    if (sword) return swordPortrait(sword);
    return '<span class="gear-portrait" aria-hidden="true" style="background-image:url(' + artPath(item) + ')' +
      (item.firstForestItem ? ';background-size:contain;background-position:center;background-repeat:no-repeat' : '') + '"></span>';
  }

  // WA8. Triple the old 128×144 drawing resolution, preserving its layout and the hammer's cell coordinates.
  const swordImages = new Map();
  const radians = degrees => degrees * Math.PI / 180;
  const angle = radians(-12);
  const cx = 192, cy = 216;
  // WA11. [pivot offset from canvas centre at −12°, metal point on the upright art].
  // The hammer strikes inside the axe edge, mace flange or dagger blade, away from the grip.
  const forgeMetal = {
    "axe-1": [43,115,136,43], "axe-7": [53,116,131,37],
    "axe-13": [61,115,138,46], "axe-20": [73,109,126,66],
    "mace-1": [30,116,144,68], "mace-7": [33,115,144,82],
    "mace-13": [41,116,144,78], "mace-20": [47,116,144,101],
    "dagger-1": [12,125,144,128], "dagger-7": [3,113,144,134],
    "dagger-13": [2,93,144,126], "dagger-20": [4,114,144,130],
  };
  function swordSheet(art) {
    const part = forgeMetal[art.id];
    if (part) {
      const [dx, dy, u, v] = part, [gx, gy] = art.grip;
      const x = (cx + dx + (u - gx) * Math.cos(angle) - (v - gy) * Math.sin(angle)) / 3;
      const y = (cy + dy + (u - gx) * Math.sin(angle) + (v - gy) * Math.cos(angle)) / 3;
      return [[26, 8, 102, 136], [x, y, x], art.id.startsWith("dagger-") ? "blade" : "head"];
    }
    // Strike the centre line two thirds down from the point. The hammer must not slide off a narrow rapier.
    const dy = art.tip[1] + art.height * .66 - art.size[1] / 2;
    const x = (cx - dy * Math.sin(angle)) / 3, y = (cy + dy * Math.cos(angle)) / 3;
    return [[43, 8, 93, 136], [x, y, x]];
  }
  function swordImage(art) {
    let image = swordImages.get(art.src);
    if (!image) {
      image = new Image();
      image.src = art.src;
      swordImages.set(art.src, image);
    }
    return image;
  }
  function drawSword(canvas, art, frame) {
    const image = swordImage(art);
    // A streamed PNG exposes its dimensions before it can be drawn. Do not cache a blank idle frame.
    if (!image.complete || !image.naturalWidth) return;
    if (canvas.width !== 2 * cx || canvas.height !== 2 * cy) {
      canvas.width = 2 * cx;
      canvas.height = 2 * cy;
    }
    canvas.dataset.swordArt = art.id;
    // The 180ms contact is on frame 8. Recoil only after contact and pivot at the actual grip.
    const recoil = frame === 9 ? -4 : frame === 10 ? 1.5 : 0;
    const bob = [0, -1, -2, -3, -2, -1, 0, 0, 0, 5, -1, 0][frame];
    const [gx, gy] = art.grip;
    const dy = gy - art.size[1] / 2;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    const part = forgeMetal[art.id];
    if (part) ctx.translate(cx + part[0], cy + part[1] + bob);
    else ctx.translate(cx - dy * Math.sin(angle), cy + dy * Math.cos(angle) + bob);
    ctx.rotate(angle + radians(recoil));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, -gx, -gy);
    ctx.restore();
    canvas.dataset.frame = frame;
  }
  function switches(type) {
    const quick = [["weapon","hunt","무기"],["armor","equip","흉갑"]].map(([id,ic,label]) =>
      '<button data-gear="' + id + '" aria-pressed="' + (type === id) + '">' + controlArt(ic) + label + "</button>");
    return '<div class="segment gear-switch forge-slot-switch">' + quick.join("") +
      '<button data-open="outfit:forge" aria-haspopup="dialog" class="' + (type === "outfit" ? "sel" : "") + '">' +
      icon("layers") + '부위 선택</button>' + openBtn("forgeItem:filter",controlArt("filter") + "필터", ForgeItemView.filtering() ? "sel" : "") + '</div>';
  }
  function forge(s, quote) {
    const b = rules(), item = quote.item, style = b.state(s).style;
    // Resolve the artwork ahead of the strike so the first frame after a stage change is already decoded.
    const art = SwordArt.get(sprite(item));
    if (art) {
      swordImage(art);
      const upcoming = SwordArt.get(sprite({...item, level:item.level + 1}));
      if (upcoming && upcoming !== art) swordImage(upcoming);
    }
    // The first journey's +5 lock (ForgeItemView.capped): no enhancement to preview, the odds say why.
    const next = item.level >= 20 || ForgeItemView.capped(quote) ? "" : ' <span class="mint">→ ' + UnitDisplay.weaponOf(s, {...item, level:item.level + 1}).dpsText + "</span>";
    const odds = ForgeItemView.odds(quote);
    const main = ForgeItemView.strike(s,quote);
    return '<div class="columns forge-layout blade-layout"><div class="stage-side">' + switches("weapon") +
      scene("forge", label(item), "", [ItemDisplay.equipmentLevel(item) || ItemDisplay.baseGrade(item), b.styles[style] + " 검술"].filter(Boolean).join(" · "), item.firstForestItem ? "" : sprite(item), 0, null, sceneArt(item), item) + '</div><section class="panel"><div class="stats">' +
      line("초당 피해", UnitDisplay.weaponOf(s,item).dpsText + next) + '<div class="forge-odds journey-odds">' + odds + "</div></div>" + main +
      '<div class="actions forge-support">' + openBtn("bladeStyles", icon("swords")+"검술") + go("forest", controlArt("hunt")+"숲 사냥", "action") +
      '<button class="round" data-open="' + ForgeItemView.detailKey(quote) + '" aria-label="무기 능력과 강화 조건">' + icon("circle-help") + "</button></div></section></div>";
  }
  // No chest worn (the first journey's bare chest): the slot stands empty like an outfit slot.
  function emptyArmor(s) {
    const spare=Game.forgeItems.list(s).some(entry=>entry.kind==="chest");
    return '<div class="columns forge-layout blade-layout" data-empty="true"><div class="stage-side">'+switches("armor")+
      scene("forge","흉갑","","흉갑","",0,null,OutfitView.art("armor"),null)+'</div><section class="panel"><div class="stats">'+
      line("착용 장비","빈칸")+'<div class="forge-odds journey-odds"><span>'+(spare?"옆으로 넘겨 보관 중인 흉갑을 고르세요.":"숲 사냥에서 흉갑을 얻을 수 있습니다.")+'</span></div></div>'+
      '<button class="primary" disabled>'+icon("hammer")+'강화 대기</button><div class="actions forge-support">'+
      go("forest",controlArt("hunt")+"숲 사냥","action")+
      '<button class="round" data-open="outfit:forge" aria-haspopup="dialog" aria-label="빈 흉갑 · 부위 선택">'+icon("circle-help")+'</button></div></section></div>';
  }
  function armor(s,quote) {
    if(!quote)return emptyArmor(s);
    const b=rules(), item=quote.item, stats=b.armorStats(s,item), done=item.level>=20;

    // HL1 v5 (HC9b): the chest's enhancement now grows its damage reduction (+2%p a level, capped) more than its rating,
    // so the step shows both: the rating as before and, under it, the reduction this enhancement would give.
    const guard=done?"":b.armorStats(s,item,item.level+1).defense;
    const reduction='<small class="forge-step-sub">피해 감소 '+pct(stats.defense)+(done?"":' → <b>'+pct(guard)+'</b>')+'</small>';
    const readout=line("흉갑 방어력",fmt(b.armorRating(item))+(done?"":' <span class="mint">→ '+fmt(b.armorRating(item,item.level+1))+'</span>')).replace(/<\/div>$/,reduction+'</div>');
    const meter=done ? "<b>방어구 완성</b><span>숲 적용 +20</span>" : ForgeItemView.odds(quote);
    const button=ForgeItemView.strike(s,quote);
    return '<div class="columns forge-layout blade-layout"><div class="stage-side">'+switches("armor")+
      scene("forge",label(item),"",[ItemDisplay.equipmentLevel(item) || ItemDisplay.baseGrade(item), "착용 방어력 " + fmt(stats.armorRating)].filter(Boolean).join(" · "),item.firstForestItem ? "" : "cuirass",0,null,sceneArt(item),item)+'</div><section class="panel"><div class="stats">'+
      readout+'<div class="forge-odds journey-odds">'+meter+'</div></div>'+button+'<div class="actions forge-support">'+
      openBtn("bladeStyles",icon("swords")+"검술")+go("forest",controlArt("hunt")+"숲 사냥","action")+
      '<button class="round" data-open="'+ForgeItemView.detailKey(quote)+'" aria-label="방어구 능력">'+icon("circle-help")+'</button></div></section></div>';
  }
  function slots(item, polish = false, ore = 0) {
    return AffixView.options(item);
  }

  function info(s, item, equip = "", extra = {}) {
    return EquipmentTooltip.render(s,item,"blade",{actions:equip, status:extra.status});
  }
  function itemDetail(s, item) {
    const b = rules(), on = b.current(s).id === item.id;
    if (Game.firstJourney.growing(s))
      return info(s,item,on?"":actionRow(btn("bladeEquip","장착",item.id,"primary")),{status:on?"착용 중":"미착용"});
    const g=Game.endgame.info(s), deployed=g.deployed.includes(item.id);
    const field = item.level >= 13 ?
      (deployed ? btn("bladeRecall","배치 회수",item.id) : !on ? btn("bladeDeploy","사냥터 배치",item.id,"action",g.deployed.length >= (g.unlocked.land?2:1) || item.id===s.hunt?.bladeId || !!item.soulChoice) : "") : "";
    // A map run keeps the weapon it began with until it ends (blade-rules: bladeSalvage refuses it).
    const mapBound = item.id===s.mapHunt?.run?.hero?.bladeId;
    const guideBound = Game.firstJourney.requiredItem(s,item);
    // ID1 §5 (사용자 결정 2026-12-11): 장착·세공·분해를 한 줄에 짧은 글로. 못 누르는 분해만 이유를 둘째 줄에.
    const why = guideBound ? "첫 여정" : mapBound || item.id===s.hunt?.bladeId ? "사냥 중" : deployed ? "배치 중" : item.soulChoice ? "옵션 선택 중" : item.locked ? "잠금" : "";
    const first = on ? openBtn("bladeCraft","옵션 제작","primary") + AffixView.link(item.id) :
      btn("bladeEquip",short("장착",deployed ? "배치 중" : ""),item.id,"primary",deployed) + AffixView.link(item.id) +
      openBtn("bladeSalvage-" + item.id,short("분해",why),"action",!!why);
    return info(s,item,actionRow(first) + field + soulActions(s,item),{status:deployed ? "사냥터 배치 중" : on ? "착용 중" : "미착용"});
  }
  function soulActions(s,item) {
    const g=Game.endgame.info(s), deployed=g.deployed.includes(item.id);
    const soul = (item.soulChoice || g.unlocked.luck || g.unlocked.lung || SoulView.tokensFor(s,item).length)
      ? SoulView.open("craft:"+item.id,item.soulChoice?"남길 옵션 선택":"영혼 제작·전승","action",deployed) : "";
    const endgame = (SoulView.canOffer(s,item) ? SoulView.open("offer:"+item.id,"환생 · 옵션 전승") : "") +
      (item.level===20 ? SoulView.open("ascend:"+item.id,item.ascended?"초월 효과":"초월 공정","action",deployed) : "");
    return soul + endgame;
  }
  function collection(s) {
    const b = rules(), rack = b.state(s);
    return line("무기",rack.items.length+" / 120자루") + (Game.endgame.info(s).gift ? SoulView.open("lessons","첫 +20 선물 선택","primary") : "") + rack.items.slice().reverse().map(item => row(GearGradeView.colored(item,label(item)),
      ItemDisplay.meta(item) + " · " + GearCompareView.score(Game.compareGear(s,item,"blade")) + " · " + hitMark(s,item) + " · 명중 시 치명타 " + pct(b.weaponStats(item).critChance) + (item.id === rack.equipped ? " · 장착 중" : [rack.deployed,rack.extraDeployed].includes(item.id) ? " · 배치 중" : ""),
      openBtn("bladeItem-"+item.id,"살펴보기","mini"),"",artwork(item))).join("") +
      (Game.recordGearRetired(s) ? "" : '<button class="action" data-archive-blade>기록 검 대장간</button>');
  }
  function processes(s, item) {
    const index = Swordcraft.stageIndex(item);
    let work = "";
    if (index >= 0 && (!isArmor(item) || item.level < 20) && !item.finalTrial) {
      const stage = Swordcraft.stages[index];
      work = btn(prefix(item)+"WorkStart", icon(stage.icon) + (item.work ? "공정 계속 · " : "제작 · ") + (isArmor(item) ? armorStageNames[index] : stage.title) +
        "<small>마감 " + fmt(Swordcraft.fee(item, Game.price, index)) + " G</small>", "", "action split");
    }
    if (item.level === 19 && (item.finalTrial || Breakthrough.choices(item, Game.price).length))
      work += openBtn(prefix(item)+"Final", item.finalTrial ? "마지막 돌파 계속" : "+20 돌파 방식 선택");
    return work;
  }
  function workshop(s, armor = false) {
    const b = rules(), item = armor ? b.currentArmor(s) : b.current(s), rack = b.state(s);
    if (item.soulChoice) return SoulView.modal(s,"soul:craft:"+item.id)[1];
    if (Game.affixList) return processes(s,item) + AffixView.link(item.id,"세공 작업장") + SoulView.open("craft:"+item.id,"영혼 제작·전승");
    const available = b.available(item).map(key => [key, b.modDefs[key]]);
    if (item.soulChoice) return SoulView.modal(s,"soul:craft:"+item.id)[1];
    const firstProcess = item.level===7 && Swordcraft.stageIndex(item)===0;
    const choice = firstProcess ? line("일반 강화 → +8",fmt(Game.forgeItems.quote(s,item.id).cost)+" G · 성공 "+pct(Game.forgeItems.quote(s,item.id).success)) +
      line((armor ? armorStageNames[0] : Swordcraft.stages[0].title)+" → +"+Swordcraft.stages[0].target,"연마 3회 후 마감") : "";
    return line(armor ? "장착 방어구" : "장착 무기", ItemDisplay.name(item) + ItemDisplay.meta(item)) + (armor ? "" : line("한 방", hitLine(s,item))) + line("각인석 / 우두머리 인장",fmt(rack.ore)+"개 / "+fmt(rack.seals || 0)+"개") + choice + processes(s,item) +
      slots(item,true,rack.ore) + (available.length ? btn(prefix(item)+"Etch",icon("sparkles")+"무작위 각인 · 2석","","primary",rack.ore<2) +
        '<label for="bladeTarget">지정 각인</label><select id="bladeTarget">' + available.map(([key,def]) =>
          '<option value="'+key+'">'+sideLabel[def.side]+" · "+escapeHtml(def.name)+'</option>').join("") +
        '</select><button class="action" data-blade-target="'+prefix(item)+'Etch"'+(rack.ore<8 || !rack.seals?' disabled':'')+'>지정 각인 · 8석 + 인장 1</button>' : '') +
      SoulView.open("craft:"+item.id,"영혼 제작·전승") + desc("각인은 빈자리에 새 옵션을 새깁니다. 연마는 선택한 옵션의 등급을 유지하고 수치를 다시 뽑습니다.");
  }
  // ID1 §5: a short label, and the reason a button cannot be pressed on its second line.
  function short(label, why) {
    return label + (why ? '<small class="equipment-action-why">' + why + '</small>' : "");
  }
  const actionRow = buttons => '<div class="equipment-action-row">' + buttons + '</div>';
  function armorDetail(s, item) {
    const b=rules(), current=b.currentArmor(s), equipped=item.id===current.id;
    if (Game.firstJourney.growing(s)) return EquipmentTooltip.render(s,item,"chest",{
      status:equipped?"착용 중":"미착용", actions:equipped?"":actionRow(btn("bladeArmorEquip","장착",item.id,"primary"))});
    const mapBound = item.id===s.mapHunt?.run?.hero?.armorId;
    const guideBound = Game.firstJourney.requiredItem(s,item);
    const why = guideBound ? "첫 여정" : mapBound || item.id===s.hunt?.armorId ? "사냥 중" : item.soulChoice ? "옵션 선택 중" : item.locked ? "잠금" : "";
    return EquipmentTooltip.render(s,item,"chest",{
      actions:actionRow(equipped ? openBtn("bladeArmorCraft","옵션 제작","primary") :
        btn("bladeArmorEquip","장착",item.id,"primary") + openBtn("bladeArmorSalvage-"+item.id,short("분해",why),"action",!!why)) + soulActions(s,item)});
  }
  function armorModal(s, key) {
    const b=rules(), item=b.currentArmor(s), list=b.armors(s);
    if (key==="bladeArmorLining") return ["숲 방호 안감",liningCard(s,true)];
    if (key==="bladeArmorCraft") return ["방어구 제작",openBtn("bladeArmorLining",icon("shield")+"숲 방호 안감") + workshop(s,true)];
    if (key==="bladeArmorWork") return craftWorkshop({...s,weapon:item},"armor");
    if (key==="bladeArmorFinal") return finalWorkshop({...s,weapon:item},"armor");
    if (key==="bladeArmorInfo") return [label(item),armorDetail(s,item),b.itemRarity(item)];
    const target=list.find(it=>key==="bladeArmorItem-"+it.id || key==="bladeArmorSalvage-"+it.id);
    if (target) {
      if (key.startsWith("bladeArmorSalvage-")) return ["방어구 분해",
        line("분해할 방어구",GearGradeView.colored(target,label(target))+" · "+target.id.toUpperCase()) +
        EquipmentTooltip.salvageLines(s,Game.forgeItems.quote(s,target.id)) + desc("방어구 한 벌과 강화·옵션이 함께 소모됩니다.") +
        (SoulView.canOffer(s,target) ? SoulView.open("offer:"+target.id,"환생 보상 보기 · 영혼 5 P와 전승 재료") : "") + openBtn("bladeArmorItem-"+target.id,"방어구로 돌아가기") +
        btn("bladeArmorSalvage","분해 확정",target.id,"action",!!Game.forgeItems.quote(s,target.id).disposeBlocked)];
      return [label(target),armorDetail(s,target),b.itemRarity(target)];
    }
    return ["방어구 보관함",OutfitView.loadout() + line("흉갑",list.length+" / 120벌") + (Game.endgame.info(s).gift ? SoulView.open("lessons","첫 +20 선물 선택","primary") : "") + list.slice().reverse().map(it=>
      row(GearGradeView.colored(it,label(it)),ItemDisplay.meta(it)+" · "+GearCompareView.score(Game.compareGear(s,it,"chest"))+" · 방어력 "+fmt(b.armorRating(it))+" · 피해 감소 "+pct(b.armorStats(s,it).defense)+(it.id===item.id?" · 장착 중":""),
        openBtn("bladeArmorItem-"+it.id,"살펴보기","mini"),"",artwork(it))).join("")+
      (Game.recordGearRetired(s) ? "" : '<button class="action" data-archive-blade="armor">기록 방어구 대장간</button>')];
  }
  function lootPreview(s, rank) {
    if (!Number.isSafeInteger(rank) || rank<1) rank=1;
    const m=Game.monsters, percent=n=>Number(n.toFixed(5))+'%', keys=Object.keys(m.grades);
    const head='<thead><tr><th>적 등급</th>'+keys.map(k=>'<th>'+m.grades[k].name+'</th>').join('')+'</tr></thead>';
    const row=(name,values)=>'<tr><th scope="row">'+name+'</th>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
    const rates=label=>keys.map(k=>percent(m.grades[k][label]));
    const table='<table class="loot-table"><caption>적 1마리 처치당 지급률</caption>'+head+'<tbody>'+row('주 조우 등장률',rates('chance'))+row('장비 1개',rates('gear'))+row('불씨 1개',rates('ember'))+row('각인석 · 보통',keys.map(k=>percent(m.grades[k].ore)+' · '+m.grades[k].oreCount+'개'))+row('섬유 · 보통',rates('fiber'))+row('파편 · 희귀',rates('shards'))+row('가호 1개',rates('charm'))+'</tbody></table>';
    const threeLineShare=DropTables.threeLineMagicShare(DropTables.legacy());
    const rarityRates=key=>{
      const [normal,magic,rare,unique]=m.grades[key].rarities;
      const moved=magic*threeLineShare;
      return [normal,magic-moved,rare+moved,unique];
    };
    const rarities='<table class="loot-table"><caption>장비가 나왔을 때 · 희귀도 조건부 확률</caption>'+head+'<tbody>'+['일반','매직','레어','유니크'].map((name,i)=>row(name,keys.map(k=>percent(rarityRates(k)[i])))).join('')+'</tbody></table>';
    const embers='<table class="loot-table"><caption>처치당 개별 불씨 지급률</caption>'+head+'<tbody>'+Game.affixes.currency.map((name,i)=>row(name+' · '+m.emberRarity(i+1).name,keys.map(k=>{const weights=m.emberWeights(k);return percent(m.grades[k].ember*weights[i]/weights.reduce((a,b)=>a+b,0));}))).join('')+'</tbody></table>';
    const materialNames=m.materialRarities;
    return ['몬스터 등급별 획득 확률','<label for="lootRank">사냥 단계</label><input id="lootRank" type="number" inputmode="numeric" min="1" max="'+Number.MAX_SAFE_INTEGER+'" step="1" value="'+rank+'">'+
      desc('다음 새 출발 기준입니다. 주 조우 2회는 각각 독립 추첨하며, 우두머리는 네 종류가 각각 25%입니다. 레어 고블린 15%는 별도 추가 조우입니다. 재접속해도 상대는 바뀌지 않습니다.')+table+rarities+
      desc('장비가 나오면 무기 35% · 흉갑 30% · 기타 35%이며 기타 7부위는 균등합니다. 일반 0줄, 매직 1~2줄, 레어 3~6줄이며 유니크는 고유 효과를 가집니다. 장비 생성레벨은 60까지이고, 획득 단계는 별도로 남습니다.')+
      '<details class="loot-rules"><summary>불씨별 고유 희귀도와 지급률</summary>'+embers+'</details>'+
      '<details class="loot-rules"><summary>재료 · 가호 · 인장</summary>'+desc('섬유 수량은 이 단계에서 '+Game.forestYield(Math.min(60,rank))+'개입니다. 가호가 나왔을 때 '+m.charmShareText()+'입니다.')+
      line('정령 가호',materialNames.spirit)+line('대장장이 가호',materialNames.smith)+line('신 가호',materialNames.god)+line('우두머리 인장',materialNames.seal+' · 실제 우두머리 처치당 1개')+line('초월 인장',materialNames.ascensionSeal+' · 60단계 이상 실제 우두머리 처치당 해당 종류 1개')+'</details>'+
      desc('단계 전체를 승리해야 처치별 전리품을 합산해 한 번 받습니다. 패배·퇴각과 달아난 고블린은 전리품을 주지 않습니다. 첫 1단계 장비와 첫 1·2·3·5단계 불씨는 별도 학습 선물입니다. 보물함·수레는 이 전투 드롭표와 다른 획득처입니다. 우두머리 재도전은 일반 2회와 선택한 우두머리 1회이며 단계 진척은 없습니다. 이전 저장의 진행 중 전투는 당시 규칙으로 끝납니다.')];
  }
  function styles(s) {
    const b = rules(), st=b.skills(s), chosen=b.state(s).style, hints=styleHints(st.ruptureAt ?? 3);
    // One hit of each move with the worn weapon, beside its interval (hand-over §7.5).
    const hit = HuntStrikes.hitValues(st, st.hitScale ?? 1), each = value => fmt(UnitDisplay.damage(value));
    return Object.entries(b.styles).map(([key,name]) => {
      const special = st.ascension === key && Game.endgame.transform[key];
      return row(special ? name+" · "+special.name : name,special ? special.detail : hints[key],btn("bladeStyle",chosen===key?"선택됨":"선택",key,"mini",chosen===key));
    }).join("") +
      line("사냥 공격", "초당 " + UnitDisplay.weaponOf(s,b.current(s)).rateText + "회") +
      line("일반 타격 / 기세 일격", each(hit.strike)+" / "+each(hit.heavy)) +
      line("반격 / 파열", each(hit.counter)+" / "+each(hit.rupture)) + line("체력 / 상시 피해 감소",fmt(UnitDisplay.health(st.hp))+" / "+pct(st.defense)) +
      line("착용 방어력",fmt(st.armorRating)) +
      (s.hunt ? desc("선택한 검술은 다음 사냥에 적용됩니다.") : "");
  }
  function modal(s, key) {
    const b=rules(), item=b.current(s);
    if (key.startsWith("bladeArmor")) return armorModal(s, key);
    if (key.startsWith("bladeLoot-")) return lootPreview(s, Number(key.slice(10)));
    if (key === "bladeWork") return craftWorkshop({...s,weapon:item},true);
    if (key === "bladeFinal") return finalWorkshop({...s,weapon:item},true);
    if (key === "bladeInfo") {
      const q = Game.forgeItems.quote(s,item.id);
      const terms = item.level < 20 && !q.enhanceBlocked ? line("이번 일반 강화",fmt(q.cost) + " G · " + forgeGuardMode(s)) + line("보호 전 판정","하락 " + pct(q.baseOdds.drop) + " · 파괴 " + pct(q.baseOdds.destroy)) : "";
      return [label(item),info(s,item,"",{details:terms}) + openBtn("bladeCraft","옵션 제작"),b.itemRarity(item)];
    }
    if (key === "bladeStyles") return ["검술 선택",styles(s)];
    if (key === "bladeCraft") return ["무기 제작",workshop(s)];
    if (key === "bladeCollection") return ["무기 보관함",collection(s)];
    if (key === "bladeGuide") return ["무기 제작 수업", desc("숲에서는 한손검·도끼·철퇴·단검이 떨어집니다. 무기마다 공격 간격과 한 방의 피해 범위, 명중 시 치명타 확률이 다릅니다. 공격 굴림의 20도 치명타이며, 치명타는 1.5배 피해를 줍니다. 흉갑·투구·어깨·다리·장갑·망토의 방어력은 합산됩니다.") + OutfitView.loadout() +
      line("강화", "공격력 증가 · 최고 +20") + line("각인", "접두·접미에 새 옵션") +
      desc("+7·+9·+11 제작 공정에서 특성을 고르면 +19에 마무리 공법이 열립니다. 각인석은 숲 승리와 여분 무기 분해로 모읍니다. 사냥 전에 검술을 고르면 숲 전투에서 자동으로 발동합니다.") +
      openBtn("bladeLoot-1","단계별 장비 획득 확률") + openBtn("bladeStyles","검술 고르기") + go("forest","숲 사냥","primary")];
    const target=b.state(s).items.find(it=>key==="bladeItem-"+it.id || key==="bladeSalvage-"+it.id);
    if (!target) return ["무기 보관함",collection(s)];
    if (key.startsWith("bladeSalvage-")) return ["무기 분해", line("분해할 무기",GearGradeView.colored(target,label(target))+" · "+target.id.toUpperCase()) +
      EquipmentTooltip.salvageLines(s,Game.forgeItems.quote(s,target.id)) + desc("강화와 옵션을 포함해 무기 한 자루를 소모합니다.") + (SoulView.canOffer(s,target) ? SoulView.open("offer:"+target.id,"환생 보상 보기 · 영혼 5 P와 전승 재료") : "") + openBtn("bladeItem-"+target.id,"무기로 돌아가기") +
      btn("bladeSalvage","분해 확정",target.id,"action",!!Game.forgeItems.quote(s,target.id).disposeBlocked)];
    return [label(target),itemDetail(s,target),b.itemRarity(target)];
  }
  return {forge, armor, switches, modal, sprite, artwork, swordPortrait, swordSheet, drawSword, artPath, firstArt, sceneArt, damageRange, hitLine, hitMark, itemDetail, armorDetail, label, processes, soulActions};
})();
