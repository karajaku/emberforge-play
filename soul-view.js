"use strict";
const SoulView = (() => {
  const grade = tier => (["", "초벌", "중급", "상급", "최상급"][tier] || "T"+tier);
  const bosses = ["황금엄니 우두머리", "잿불 무리어미", "안개 비늘용", "천년 고목왕"];
  const lessons = {
    luck: "장비마다 한 번, 무작위 각인 후보 두 줄 중 하나를 고릅니다.",
    lung: "장비마다 한 번, 기존 수치와 연마한 수치 중 하나를 고릅니다.",
    land: "무기 배치 자리가 한 칸 늘어납니다.",
  };
  const soulAction = (name, arg, title, disabled = false, cls = "action") =>
    '<button class="' + cls + '" data-soul-act="' + name + '" data-soul-arg="' + escapeHtml(JSON.stringify(arg)) +
    '"' + (disabled ? ' disabled' : '') + '>' + title + '</button>';
  const open = (path, title, cls = "action", disabled = false) => openBtn("soul:" + path, title, cls, disabled);
  const armor = item => item.type === "armor";
  const kind = item => armor(item) ? "방어구" : "무기";
  const gear = s => [...Game.blades.state(s).items, ...Game.blades.armors(s)];
  const recipes = item => armor(item) ? Game.endgame.armorTransform : Game.endgame.transform;
  const tokensFor = (s,item) => Game.endgame.info(s).tokens.filter(t=>t.id.startsWith("a")===armor(item));
  const unit = key => AffixView.units(key);
  const prop = (m,item,mode = "current") => AffixView.row(m,item,{mode});
  const choice = (m,item,subtitle,action,mode = "current",range) => '<section class="item-readout item-choice">' + AffixView.row(m,item,{mode,range}) +
    '<small>' + escapeHtml(subtitle) + '</small><div class="item-choice-action">' + action + '</div></section>';
  function where(s,item) {
    const b=Game.blades.state(s);
    if (item.id===b.equipped || item.id===b.armorEquipped) return "장착 중";
    if (item.id===b.deployed || item.id===b.extraDeployed) return "배치 중";
    return (armor(item)?s.hunt?.armorId:s.hunt?.bladeId) === item.id ? "사냥 중" : "보관 중";
  }
  const identity = item => ItemDisplay.name(item) + ItemDisplay.meta(item) + " · " + escapeHtml(item.id.toUpperCase());
  const normMods = item => item.mods.filter(m => !m.ascended);
  const canOffer = (s, item) => item.level === 20 && where(s,item) === "보관 중" && !item.locked && !item.soulChoice && normMods(item).length>0;
  const mark = () => '<div class="progression-stage" aria-hidden="true"></div>';
  function growth(s, page) {
    const g = Game.endgame.info(s), b = Game.blades.state(s);
    let body;
    if (page === "imprint") {
      body = card("영혼각인", line("영구 기술", Object.values(g.unlocked).filter(Boolean).length + " / 3") +
        line("사용할 영혼", fmt(g.souls) + " P") + open("lessons",g.gift ? "첫 +20 선물 선택" : "기술 살펴보기","primary"), "sparkles");
    } else if (page === "fusion") {
      body = card("장비 초월", line("60단계 토벌", b.cleared>=60 ? "완료" : b.cleared + " / 60") +
        open("targets:ascend","초월할 장비 선택","primary"), "anvil");
    } else {
      const inventory = gear(s), count = inventory.filter(it=>canOffer(s,it)).length;
      const peak = Math.max(...inventory.map(it=>it.level));
      body = card("장비 환생", (!g.first ? line("첫 기술 개방", "장비 +" + peak + " / +20") : "") + line("바칠 여분 +20", count+"개") + line("전승 재료", g.tokens.length+"개") +
        (g.gift ? open("lessons","첫 +20 선물 선택","primary") : "") +
        open("offer", count ? "바칠 장비 고르기" : "환생 조건 보기",g.gift?"action":"primary") + (g.tokens.length ? open("targets:transfer","전승 재료 쓰기") : ""), "flame");
    }
    // HL1: the hero level's lasting bonuses, one line over every growth page (views.js heroLevelLine).
    const hero = typeof heroLevelLine === "function" ? heroLevelLine(s) : "";
    const archive = Game.recordGearRetired(s) ? "" : open("archive","기록 검 성장","mini soul-archive");
    return mark() + '<div class="soul-growth">' + hero + body + archive + "</div>";
  }
  function skillLearn(s) {
    const g = Game.endgame.info(s);
    return [g.gift ? "첫 +20 영혼각인" : "영혼각인", line("보유 영혼",fmt(g.souls)+" P") +
      (g.gift ? desc("완성한 장비를 간직하고 기술 하나를 무료로 배웁니다.") : !g.first ? desc("무기 또는 방어구를 처음 +20으로 완성하면 기술 하나를 무료로 배웁니다.") : "") +
      Object.keys(lessons).map(key => row(g.names[key],lessons[key],g.unlocked[key] ? "<strong>습득</strong>" :
        soulAction("soulLearn",{key,free:g.gift},g.gift ? "무료 습득" : g.costs[key]+" P",!g.first || (!g.gift && g.souls<g.costs[key]),"mini"))).join("")];
  }
  function offering(s,item,key) {
    if (!item) {
      const candidates = gear(s).filter(it=>canOffer(s,it));
      return ["환생할 장비", desc("여분의 +20 무기나 방어구 하나를 바치고 영혼 5 P와 선택한 옵션 한 줄의 전승 재료를 얻습니다.") +
        (candidates.length ? candidates.map(it=>row(identity(it), normMods(it).map(m=>escapeHtml(AffixView.summary(m,it))).join(" · "),open("offer:"+it.id,"선택","mini"),"",BladeView.artwork(it))).join("") :
          line("필요 장비","옵션이 붙은 보관 중 +20 무기·방어구") + openBtn("bladeCollection","무기함 열기") + openBtn("bladeArmorCollection","방어구함 열기"))];
    }
    const m = normMods(item).find(mod=>mod.key===key);
    if (!m) return ["전승할 옵션 선택", line("환생할 "+kind(item),identity(item)) + line("장비 상태",where(s,item)) + desc("장비 하나에서 한 줄의 종류와 등급을 전승할 수 있습니다.") +
      normMods(item).map(mod=>open("offer:"+item.id+":"+mod.key,prop(mod,item),"action item-choice",!canOffer(s,item))).join("")];
    const targets = Game.endgame.transferTargets(s,{id:item.id,key});
    return ["환생 미리보기",line("소모할 "+kind(item), identity(item)) + line("전승 재료",grade(m.tier)+" "+AffixView.compatibility(m.key).name) +
      line("지금 전승 가능한 장비",targets.length+"개") + (targets.length === 1 ? line("전승 가능",identity(targets[0])) :
        targets.length ? "" : desc("재료는 보관됩니다. 같은 부위에 맞는 빈 옵션이 생기면 전승할 수 있습니다.")) +
      line("추가 보상","영혼 5 P") + (Game.salvage.refund(item) ? desc("넣어 둔 각성석 " + Game.salvage.format(Game.salvage.refund(item)) + "개는 돌려받습니다.") : "") + (item.ascended ? line("함께 소멸",recipes(item)[item.ascended.style].name) : "") + desc("환생하면 이 장비와 남은 옵션을 잃습니다. 같은 부위에 전승할 때 수치를 다시 뽑습니다.") +
      open("offer:"+item.id,"다시 선택") + soulAction("soulRebirth",{id:item.id,key}, kind(item)+" 바치고 환생",!canOffer(s,item),"primary")];
  }
  function transfer(s,item,tokenId) {
    const g = Game.endgame.info(s), tokens=tokensFor(s,item), staged = tokens.find(t=>String(t.id)===tokenId);
    const allowed = Game.blades.available(item);
    const ready = !item.inherited && !item.soulChoice && !g.deployed.includes(item.id);
    if (!staged) return ["옵션 전승",line("전승받을 "+kind(item),identity(item)) +
      (item.inherited ? desc("이 장비는 이미 한 줄을 전승받았습니다.") : desc("같은 부위 재료로 빈자리에 한 줄을 전승합니다. 같은 종류의 옵션은 중복되지 않습니다.")) +
      (tokens.length ? tokens.map(t=>choice(t,item,"전승 재료 · 재굴림 범위",
        open("transfer:"+item.id+":"+t.id,allowed.includes(t.key)?"미리보기":"자리 없음","mini",!ready || !allowed.includes(t.key)),"range",AffixView.compatibility(t.key).ranges[t.tier-1].map(v=>AffixView.amount(t.key,v)).join("~")+unit(t.key))).join("") : line(kind(item)+" 전승 재료","0개")) + open("targets:transfer","다른 장비 선택")];
    const tier = Math.min(staged.tier,Game.blades.maxTier(item.rank));
    return ["전승 미리보기",line("전승받을 "+kind(item),identity(item)) + line("쓸 재료",grade(staged.tier)+" "+AffixView.compatibility(staged.key).name) +
      '<section class="item-readout">'+AffixView.row({...staged,tier},item,{mode:"range",range:AffixView.compatibility(staged.key).ranges[tier-1].map(v=>AffixView.amount(staged.key,v)).join("~")+unit(staged.key)})+'</section>' +
      desc("재료 한 개를 소모합니다. 장비 하나가 받을 수 있는 전승은 한 줄입니다.") +
      soulAction("soulTransfer",{id:item.id,token:staged.id},"재료를 써서 전승",!ready || !allowed.includes(staged.key),"primary")];
  }
  function craft(s,item) {
    const g=Game.endgame.info(s), b=Game.blades.state(s);
    if(item.soulChoice) return ["남길 옵션 선택",line(kind(item),identity(item)) +
      // A line chosen here may leave the first slot mark, like an ember's (docs/awaken-early/plan.md §3.4).
      (item.soulChoice.type==="luck" && GearAwakening.firstMark(item,item.mods.length+1) ? '<p class="affix-warning" data-ember-seals>세공하면 이 장비에 전설 불씨를 못 씁니다.</p>' : "") + item.soulChoice.mods.map((m,i)=>
      choice(m,item,item.soulChoice.type==="lung"?(i?"새 연마 수치":"기존 실효값"):"각인 후보 "+(i+1),soulAction("soulChoose",{id:item.id,index:i},"선택",false,"mini"),item.soulChoice.type==="lung" && !i ? "current" : "candidate")).join("")];
    const mods=normMods(item).filter(m=>m.value<AffixView.compatibility(m.key).ranges[m.tier-1][1]);
    return ["영혼 제작",AffixView.options(item)+line("장비 ID",escapeHtml(item.id.toUpperCase()))+line("각인석",fmt(b.ore)+"개") +
      (g.unlocked.luck ? line("행운",item.luckUsed?"사용 완료":"장비마다 1회") +
        soulAction("soulLuck",{id:item.id},"후보 두 줄 보기 · 2석",item.luckUsed || b.ore<2 || Game.blades.available(item).length<2) : "") +
      (g.unlocked.lung ? line("폐활량",item.lungUsed?"사용 완료":"기존·새 수치 중 선택 · 3석") +
        (item.lungUsed ? "" : mods.map(m=>choice(m,item,"현재 실효값 · 선택 연마",soulAction("soulPolish",{id:item.id,key:m.key},"3석",b.ore<3,"mini"))).join("") || desc("연마할 수 있는 옵션이 없습니다.")) : "") +
      (!g.unlocked.luck && !g.unlocked.lung ? open("lessons","영혼각인 배우기") : "") + open("transfer:"+item.id,"전승 재료 · "+tokensFor(s,item).length+"개")];
  }
  function ascension(s,item,style,family) {
    const g=Game.endgame.info(s), b=Game.blades.state(s), defs=recipes(item);
    if(item.ascended) {
      const def=defs[item.ascended.style];
      return ["초월 "+kind(item),line("완성한 장비",identity(item))+line("초월",def.name)+desc(def.detail)];
    }
    const def=defs[style], m=def && item.mods.find(m=>m.key===def.key && !m.ascended);
    if(!def) return ["초월 공정",line("대상 "+kind(item),identity(item)) + desc(armor(item)?"이 흉갑을 착용한 채 60단계 이상 우두머리를 잡으세요. 사냥 구역에서 지정 우두머리 재도전도 가능합니다. 같은 우두머리의 인장 3개로 접두 한 줄을 바꿉니다.":"이 무기에 맞는 검술을 장착하고 60단계 이상 우두머리를 잡으세요. 사냥 구역에서 지정 우두머리 재도전도 가능합니다. 초월에는 같은 우두머리의 인장 3개가 필요합니다.") +
      Object.entries(defs).map(([key,d])=>row((armor(item)?AffixView.compatibility(d.key).name:Game.blades.styles[key])+" · "+d.name,d.detail,open("ascend:"+item.id+":"+key,"조건","mini"))).join("")];
    const mask=(armor(item) ? item.bossProofs : item.proofs?.[style]) || 0;
    const condition = armor(item) ? "이 흉갑으로" : "이 검술로";
    if(family===undefined) return [def.name,line(kind(item),identity(item)) + line("필요 강화", "+"+item.level+" / +20") +
      '<section class="item-readout"><h4>대체할 접두</h4>' + (m ? prop(m,item) : escapeHtml(AffixView.compatibility(def.key).name)+" 필요") + '</section>' + desc(def.detail) +
      bosses.map((boss,i)=>row(boss,condition+(mask&(1<<i)?" 토벌 완료":" 토벌 필요")+" · 고유 인장 "+g.bossSeals[i]+"/"+def.cost,
        open("ascend:"+item.id+":"+style+":"+i,"미리보기","mini",!m || item.level!==20 || b.cleared<60 || !(mask&(1<<i)) || g.bossSeals[i]<def.cost || !!item.soulChoice))).join("")];
    const i=Number(family);
    return ["초월 미리보기",line(kind(item),identity(item)) + '<section class="item-readout"><h4>대체할 접두</h4>' + (m?prop(m,item):"없음") + '</section>' +
      line("완성 효과",def.name) + desc(def.detail) + line("쓸 인장",bosses[i]+" ×"+def.cost) +
      desc("선택한 접두 한 줄이 이 효과로 바뀝니다. 장비 하나에서 초월은 한 번입니다.") +
      soulAction("soulAscend",{id:item.id,style,family:i},"인장을 써서 초월",!m || item.level!==20 || b.cleared<60 || !!item.soulChoice || !(mask&(1<<i)) || g.bossSeals[i]<def.cost,"primary")];
  }
  function modal(s, route) {
    const [,view,id,option,family] = route.split(":");
    if (view==="targets") {
      const ascend=id==="ascend", progress=Game.endgame.info(s);
      const tokenKeys=new Set(progress.tokens.map(t=>t.key));
      const hasArmor=progress.tokens.some(t=>t.id.startsWith("a")), hasWeapon=progress.tokens.some(t=>t.id.startsWith("b"));
      const candidates=gear(s).filter(it=>ascend ? it.level===20 || where(s,it)==="장착 중" : armor(it) ? hasArmor : hasWeapon);
      return [ascend ? "초월할 장비 선택" : "전승받을 장비 선택", candidates.map(it=>{
        const deployed=progress.deployed.includes(it.id);
        const fits=ascend || Game.blades.available(it).some(k=>tokenKeys.has(k));
        const reason=ascend ? (it.ascended ? "초월 효과" : it.level===20 ? "초월 공정" : "+20 필요") :
          it.inherited ? "전승 완료" : !fits ? "맞는 빈자리 없음" : "선택";
        return row(identity(it),where(s,it),open((ascend?"ascend:":"transfer:")+it.id,reason,"mini",deployed || (!ascend && (it.inherited || !fits || !!it.soulChoice))),"",BladeView.artwork(it));
      }).join("") || line("전승 재료","0개")];
    }
    const item=gear(s).find(it=>it.id===id);
    if(view==="lessons") return skillLearn(s);
    if(view==="archive") {
      if (Game.recordGearRetired(s)) return ["성장 기록", growth(s, "rebirth")];
      const page=["rebirth","imprint","fusion"].includes(id)?id:"rebirth";
      return ["기록 검 성장",["rebirth","imprint","fusion"].map((p,i)=>open("archive:"+p,["환생","영혼각인","초월"][i],"mini",page===p)).join("")+growthView(s,page)];
    }
    if(view==="offer" && (!id || item)) return offering(s,item,option);
    if(!item) return ["장비 보관함",openBtn("bladeCollection","무기함으로")+openBtn("bladeArmorCollection","방어구함으로")];
    if(view==="transfer") return transfer(s,item,option);
    if(view==="craft") return craft(s,item);
    return ascension(s,item,option,family);
  }
  return {growth,modal,open,canOffer,prop,recipes,tokensFor};
})();
