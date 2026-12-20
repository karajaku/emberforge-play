"use strict";

const FirstForestView = (() => {
  const base = "assets/first-forest/";
  const art = {
    elder:"assets/hunt/boss-face-elder.png", coin:base+"coin.png",
    swordIcon:base+"sword-icon.png", guardSymbol:base+"guard-symbol.png",
    anvil:base+"anvil.png", mapicon:base+"mapicon.png",
    woodSword:base+"wood-sword.png?v=ws1", woodArmor:base+"wood-armor.png",
    stoneHammer:base+"stone-hammer.png", healthSymbol:base+"health-symbol.png",
    woodMaterial:"assets/hud/wood.webp", hammer:"assets/hammer.png",
    // The guide reward's mark (Codex-generated, art/diamond.aseprite; docs/diamond-draw/assets.md).
    diamond:"assets/draw/diamond-96.png",
    stone:"assets/draw/stone-96.png",
  };
  function trainingArt(item,kind) {
    const artPath=escapeHtml(item.art);
    if(artPath.endsWith("-sheet.png")){
      return '<span class="ff-drill-art ff-drill-'+kind+' ff-drill-sheet" style="background-image:url(&quot;'+artPath+'&quot;)" aria-hidden="true"></span>';
    }
    return '<img class="ff-drill-art ff-drill-'+kind+'" src="'+artPath+'" alt="">';
  }
  let requestedTrainingCount=null,lastTrainingAt=-Infinity;
  // The next card's button stands where the claim was: a second tap within 300ms must not spend its gold.
  let shownDrill=null,drillShownAt=-Infinity;
  const drillReady=()=>performance.now()-drillShownAt>=300;
  const drillMarks={attack:"swordIcon",life:"healthSymbol",guard:"guardSymbol"};
  const drillStats={attack:"한 방",life:"최대 체력",guard:"멧돼지 한 방"};
  // The map's own units (plan §4.5): a whole number for health, one decimal for an expected hit.
  const drillValue=(key,value)=>key==="life"?fmt(value):value.toFixed(1);
  function bindTrainingControl(previous) {
    const button=document.querySelector(".ff-drill-action");
    if(button){
      button.onclick=()=>{
        if(button.dataset.act==="firstJourneyTrain"&&drillReady())requestedTrainingCount=Number(button.dataset.arg);
      };
      button.onkeydown=e=>{if(e.repeat&&(e.key==="Enter"||e.key===" "))e.preventDefault();};
    }
    selectGuideTarget();
    if(previous?.classList.contains("ff-drill-action")&&!previous.isConnected&&document.activeElement===document.body){
      const next=button&&!button.disabled?button:document.querySelector("#ff-drill-title");
      next?.focus({preventScroll:true});
    }
  }
  function training(v) {
    const previous=document.activeElement;
    queueMicrotask(()=>bindTrainingControl(previous));
    const now=performance.now();
    if(v.drill!==shownDrill){
      if(shownDrill)drillShownAt=now;
      shownDrill=v.drill;
    }
    if(requestedTrainingCount!==null){
      if(v.count===requestedTrainingCount+1)lastTrainingAt=now;
      requestedTrainingCount=null;
    }
    const age=now-lastTrainingAt;
    const moving=age<300&&motionEnabled();
    const line=key=>drillStats[key]+' <strong>'+drillValue(key,v.values[key])+
      (key===v.drill&&v.next!==null?' → '+drillValue(key,v.next):'')+'</strong>';
    const weapon=escapeHtml(v.weapon.name)+' +'+v.weapon.level;
    // The empty armour slot of the first journey: no armour line (plan §8.2; the scene's final look is the designer's).
    const armor=v.armor?escapeHtml(v.armor.name)+' +'+v.armor.level:'';
    const mark=v.drill?art[drillMarks[v.drill]]:'';
    const title=v.drill?'<img class="ff-drill-mark" src="'+mark+'" alt="">'+v.title+' '+v.count+'/'+v.max:'수련 완료';
    const stats=v.drill?'<p id="ff-drill-stat">'+line(v.drill)+'</p>':
      '<div id="ff-drill-stat">'+["attack","life","guard"].map(key=>'<p>'+line(key)+'</p>').join('')+'</div>';
    // Five steps done: the button rests and the reward is taken on the forest's card (tutorial-guide plan §5.4).
    const done=v.count===v.max;
    const enabled=v.canTrain;
    const balance='보유 '+fmt(v.gold)+' G';
    const goldHint=done?'모험에서 보상 수령':!enabled&&v.gold<v.cost?balance+' · '+fmt(v.cost-v.gold)+' G 부족':balance;
    const controls=!v.drill?'':'<div class="ff-drill-controls">'+
      '<button type="button" class="ff-drill-action" data-act="firstJourneyTrain" data-arg="'+v.count+'" aria-describedby="ff-drill-stat ff-drill-gold"'+
      (enabled?'':' disabled')+'><img src="'+mark+'" alt=""><span><b>'+
      (done?'수련 완료':'수련')+'</b><small>'+(done?v.count+'/'+v.max:v.cost+'G')+'</small></span></button>'+
      '<p id="ff-drill-gold">'+goldHint+'</p></div>';
    return '<section class="ff-drill" data-drill="'+(v.drill??'done')+'" aria-labelledby="ff-drill-title"'+(moving?' data-struck style="--drill-age:-'+Math.round(age)+'ms"':'')+'>'+
      '<header class="ff-drill-heading"><h2 id="ff-drill-title" tabindex="-1">'+title+'</h2>'+stats+'</header>'+
      '<div class="ff-drill-actors" aria-hidden="true"><span class="ff-drill-dummy"></span>'+trainingArt(v.weapon,'blade')+'</div>'+
      '<div class="ff-drill-loadout"><div class="ff-drill-equipped">'+(v.armor?trainingArt(v.armor,'armor'):'')+'<span>'+weapon+(armor?'<br>'+armor:'')+'</span></div></div>'+
      controls+'</section>';
  }
  // The first craft's card numbers (docs/first-craft-cards/plan.md §9.1): the rules' own (FirstJourney.cardNumbers, the
  // map's hero with and without the card, the fitted boss's plain blow). key: the card; without it, the card on the sword.
  function craftNumbers(s, key) {
    const J=Game.firstJourney, sword=(s.bladeForge?.items??[]).find(item=>item?.firstForestItem===J.craft.item);
    const card=key ?? sword?.mods?.find(J.craftLine)?.key ?? J.craft.cards[0];
    return {key:card, ...J.cardNumbers(s,card,Game,UnitDisplay)};
  }
  // After the open forest closes the forge keeps its notebook: the three trained values stand above it, a line each.
  function trainedValues(v) {
    return '<div class="ff-trained" role="group" aria-label="수련 완료">'+["attack","life","guard"].map(key=>
      '<p>'+drillStats[key]+' <strong>'+drillValue(key,v.values[key])+'</strong></p>').join('')+'</div>';
  }
  const noticeViews = {
    woodSword: {title:"나무검 획득", image:"woodSword", amount:"나무검 1자루", hint:"나무검을 선택해 직접 장착하세요"},
    bossWon: {title:"고목왕 토벌", image:"elder"},
    forgeOpen: {title:"대장간 개방", image:"anvil", hint:"나무갑옷을 얻어 첫 강화를 준비하세요"},
    woodArmor: {title:"나무갑옷 획득", image:"woodArmor", amount:"나무갑옷 1벌", hint:"보관함에서 나무갑옷을 입으세요"},
    trainingOpen: {title:"훈련소 개방", image:"hammer", hint:"대장간의 수련에서 공격력을 올리세요"},
    stoneHammer: {title:"돌머리망치 획득", image:"stoneHammer", amount:"돌머리망치 1자루"},
    worldOpen: {title:"모험 지도 개방", image:"mapicon", hint:"모험에서 지도를 골라 입장하세요"},
    // pd-approval.md condition 2 (b), a default before the user's review: opening the map turned the first-ember line
    // (FJ01, +10 on the map) into the ordinary flat attack line. The two numbers are the rules' own, in the map's units.
    craftSettled: {title:"첫 세공 정리", image:"woodSword", amount:()=>craftSettledLine(), hint:()=>craftSettledHint()},
  };
  // docs/first-craft-cards/plan.md §8.3: which card the graduate picked is read back from the sword's settled line; if that
  // line is gone (changed by another ember before the notice) the notice says it without a card name.
  const settledWords = {
    FJ01:{name:"공격력", hint:"첫 여정의 공격력 +10이 일반 공격력 옵션으로 바뀌었습니다"},
    FJ02:{name:"공격속도", hint:"첫 여정의 공격속도 +125%가 일반 공격속도 옵션으로 바뀌었습니다"},
    FJ03:{name:"받는 피해", hint:"첫 여정의 받는 피해 감소가 일반 옵션으로 바뀌었습니다"},
  };
  const settledState = () => typeof state!=="undefined" ? state : null;
  function craftSettledHint() {
    const card=Game.firstJourney.settledCard(settledState());
    return card ? settledWords[card].hint : "첫 여정의 옵션이 일반 옵션으로 바뀌었습니다";
  }
  function craftSettledLine() {
    const J=Game.firstJourney, s=settledState(), card=J.settledCard(s);
    if (!card) return "";
    const sword=s?.bladeForge?.items.find(i=>i.firstForestItem===J.craft.item), line=J.settled[card];
    const after=sword && typeof AffixView!=="undefined" ? AffixView.value(line,sword) : UnitDisplay.affix(line.key,line.value);
    if (card==="FJ01") return "공격력 +"+Number(UnitDisplay.affix(card,Game.affixes.defs[card].fixed))+" → +"+after;
    // The general line keeps the card's direction: 공격속도 goes up (+), 받는 피해 goes down (−; SN08 is 받는 피해 감소).
    return settledWords[card].name+" "+(card==="FJ02"?"+125% → +":"−50% → −")+after;
  }
  // These two open where the claim button was pressed: they take no input for their first 300ms.
  const guardedNotices=new Set(["stoneHammer","worldOpen","craftSettled"]);
  let shownNotice=null,noticeShownAt=-Infinity,hammerGuide=false,hammerLeft=false;
  const noticeReady=key=>!guardedNotices.has(key)||key!==shownNotice||performance.now()-noticeShownAt>=300;
  function journeyNotice(key) {
    const notice = noticeViews[key];
    if (!notice) return "";
    if (key !== shownNotice) {shownNotice = key; noticeShownAt = performance.now();}
    if (key === "stoneHammer" && !hammerGuide && !Game.firstJourney.growing(settledState())) {hammerGuide = true; hammerLeft = false;}
    return '<section class="journey-notice" data-journey-notice="'+key+'" aria-labelledby="journey-notice-title">'+
      '<h2 id="journey-notice-title">'+notice.title+'</h2><img src="'+art[notice.image]+'" alt="">'+
      (notice.amount?'<strong>'+escapeHtml(typeof notice.amount==="function"?notice.amount():notice.amount)+'</strong>':'')+(notice.hint?'<p>'+escapeHtml(typeof notice.hint==="function"?notice.hint():notice.hint)+'</p>':'')+
      '<button type="button" data-act="firstJourneyNotice" data-arg="'+key+'">확인</button></section>';
  }

  // The boss gate (docs/boss-auto/plan.md §3): one thick bar and the boss's face at its right end, on one axis, with a
  // word under the face. The bar carries the map's picture, the stage's name and the count over one continuous fill.
  // One part for the first journey's gauge and the stage's boss gauge. o:
  //   mark, id            the gate's own attribute and the id of the hidden sentence the button is described by
  //   title, sheet        the name in the bar; sheet: the bar is the stage sheet's button (▾), sheetLocked: it cannot open
  //                       now (the ▾ goes, the bar keeps its look), sheetWhy: the hidden reason of the lock
  //   fill, count, note   fill: {k, need} or null (no fill); count: the words at the bar's right end; note: under the bar
  //   action, face, name  the boss button (no action: no button — the bar alone, F7·X1)
  //   label, tone         the word under the face and its colour: idle · auto · fight · locked
  //   ready, quiet        ready: the press is taken. Not ready: disabled, or with quiet aria-disabled alone (same look)
  //   full, auto, pressed full: the gold edge of a full gauge; auto: the gold halo of the auto challenge;
  //                       pressed: aria-pressed when it is a switch (undefined: one press is one fight)
  //   describe, bubble    the screen reader's sentence; the white bubble under the word (described by the button too)
  //   leaving: {from, age} the share a boss not passed gave back, drawn while it empties (from: share it was drawn at)
  function gateMarkup(o) {
    const share=o.fill?Math.max(0,Math.min(1,o.fill.k/o.fill.need)):0, percent=n=>Math.round(n*1e4)/100+"%";
    const leaving=o.leaving&&o.fill&&o.leaving.from>share?o.leaving:null;
    // A need of ten or less reads as steps: a 1px line at each (the first journey's three).
    const ticks=o.fill&&o.fill.need<=10?Array.from({length:o.fill.need-1},(_,i)=>'<i class="journey-gauge-tick" style="left:'+percent((i+1)/o.fill.need)+'"></i>').join(''):'';
    const opens=!!o.sheet, locked=opens&&!!o.sheetLocked;
    const gauge='<img class="journey-gate-icon" src="'+art.mapicon+'" alt="">'+
      '<span class="journey-gauge"'+(o.fill?' data-full="'+(share>=1)+'"':' data-fill="none"')+'><span class="journey-gauge-track">'+
      (o.fill?'<i class="journey-gauge-fill" data-journey-fill aria-hidden="true" style="width:'+percent(share)+'"></i>':'')+
      (leaving?'<i class="journey-gauge-leave" data-leaving aria-hidden="true" style="left:'+percent(share)+';width:'+percent(leaving.from-share)+';--gate-leave-age:'+(-Math.round(leaving.age))+'ms"></i>':'')+
      ticks+'<b class="journey-gauge-name">'+o.title+'</b>'+(opens&&!locked?'<i class="journey-gauge-caret" aria-hidden="true">▾</i>':'')+
      (o.count?'<em class="journey-gauge-count" aria-hidden="true">'+o.count+'</em>':'')+'</span></span>';
    const bar=opens?'<button type="button" class="journey-gate-bar" data-map-action="stage-sheet" aria-haspopup="dialog"'+
        (locked?' aria-disabled="true" aria-describedby="hm-stage-lock" data-locked':'')+'>'+gauge+'</button>'+
        (locked&&o.sheetWhy?'<span id="hm-stage-lock" hidden>'+o.sheetWhy+'</span>':''):
      '<div class="journey-gate-bar">'+gauge+'</div>';
    const bubble=o.bubble?'<p class="journey-gate-bubble" id="'+o.id+'-why">'+o.bubble+'</p>':'';
    const switching=o.pressed!==undefined;
    const face=o.action?'<button type="button" class="journey-boss-button" data-map-action="'+o.action+'" aria-label="'+o.name+(switching?' 자동 도전':' 도전')+'"'+
      (switching?' aria-pressed="'+!!o.pressed+'"':'')+' aria-describedby="'+o.id+(bubble?' '+o.id+'-why':'')+'"'+
      (o.ready?'':o.quiet?' aria-disabled="true"':' disabled')+'><img src="'+o.face+'" alt=""><span class="journey-boss-word" data-boss-word>'+o.label+'</span></button>'+
      '<span id="'+o.id+'" hidden>'+o.describe+'</span>':'';
    return '<div class="journey-gate" '+o.mark+(o.state?' data-state="'+o.state+'"':'')+' data-tone="'+(o.tone||'idle')+'" data-ready="'+!!o.ready+'"'+
      (o.full?' data-full':'')+(o.auto?' data-auto':'')+(face?'':' data-face="none"')+'>'+bar+face+
      (o.note?'<div class="journey-gate-note"><p data-gate-note>'+o.note+'</p>'+(o.tidy?'<button type="button" class="action" data-salvage-hunt>장비 정리</button>':'')+'</div>':'')+bubble+'</div>';
  }
  // held: the boss's result is still being shown (hunting-map-view.js bossHeld). The rules empty the gauge when the boss
  // is pressed; the gate keeps the full gauge it was pressed on through the fight and its result (plan-boss.md §7.6.2).
  // The rows of docs/boss-auto/plan.md §3.2 (F1~F7): no auto challenge here, the bar is not pressed, one press is one fight.
  function journeyGate(s, held=false) {
    const g=Game.firstJourney.guide(s), j=s.firstJourney;
    const base={mark:"data-journey-gate", id:"journey-gate-status", title:(s.mapHunt?.run?.tier ?? 1)+"단계 · 땅의 이끼숲"};
    // F7 — once the elder has fallen there is no boss here: the bar alone, with the name (plan §3.2).
    if(!g || g.gauge===null || j.wins && !held)return gateMarkup({...base,state:"none"});
    const fighting=s.mapHunt?.run?.firstJourney==="boss" || held;
    // The button's row of the rules' table (docs/first-journey-craft/plan.md §4.2): fighting, charging ①, waiting ②, ready ③.
    // A result still shown (held) reads as the fight it ends, with the full gauge it was pressed on.
    const row=held?"fighting":fighting?"fighting":g.button, open=row==="ready";
    const k=fighting?g.gaugeMax:j.gauge;
    // ② The white bubble says why it cannot be pressed yet (user's spec, 2026-12-09): under the word, its tail up,
    // inside the gate so it moves with it. It is not the guide's cream bubble (that one asks for a press, plan §4.2).
    return gateMarkup({...base, state:row, fill:{k,need:g.gaugeMax}, count:k+"/"+g.gaugeMax,
      bubble:row==="waiting"?(g.growth?"나무갑옷 장착 후 도전":"가이드 2 완료 시 도전 가능"):"", action:"first-boss", face:art.elder, name:"고목왕",
      label:fighting?"도전 중":"보스 도전", tone:fighting?"fight":open?"idle":"locked", ready:open, quiet:fighting, full:open,
      describe:fighting?"도전 중":"처치 "+k+"/"+g.gaugeMax});
  }

  let guideContext=null, guidePanel=null, guideSignature="", guideObserver=null;
  let guideCue=null, guideTarget=null, guideFrame=null;
  const guideTargetClass="journey-guide-target";

  const rewardArt={gold:"coin",woodSword:"woodSword",woodArmor:"woodArmor",stoneHammer:"stoneHammer"};
  // Card 1's first ember is the ember sheet's first cell (plan §3.1, no new picture); the others are pictures of their own.
  const rewardPicture=kind=>kind==="ember"?EmberView.art(1,28):'<img src="'+art[rewardArt[kind]]+'" alt="">';
  // The reward box of cards 1~8: each reward's picture with its amount under it. Dark while the step is on its way,
  // on the face of the map's buttons and glowing when it can be taken (plan §4.2·4.3). Words to read are in the
  // button's name when it gives now, and in a hidden line while it does not.
  function rewardBox(items,ready) {
    const cells=GuideRewards.cells(items);
    const cell=c=>'<span class="journey-guide-reward-item" data-reward="'+c.kind+'">'+rewardPicture(c.kind)+
      (c.text?'<small aria-hidden="true">'+escapeHtml(c.text)+'</small>':'')+'</span>';
    return '<span class="journey-guide-reward" data-guide-reward data-ready="'+ready+'" data-count="'+cells.length+'">'+cells.map(cell).join('')+
      (ready?'':'<span class="journey-guide-voice">보상: '+escapeHtml(GuideRewards.speech(items))+'</span>')+'</span>';
  }

  function placeGuideCard() {
    const hunt=guidePanel?.closest(".hunt-map");
    if(!hunt)return;
    const root=hunt.getBoundingClientRect();
    const landmarks=hunt.querySelectorAll(".hm-player");
    const safe=Math.min(...Array.from(landmarks, el=>el.getBoundingClientRect().top));
    if(Number.isFinite(safe))
      guidePanel.style.setProperty("--journey-card-bottom",Math.max(0,root.bottom-safe+8)+"px");
  }

  // The gate stands under the currency row (docs/boss-auto/plan.md §3.1): its place is the style sheet's. What is left
  // to measure is the result under it: a result's words (the elder's defeat) step down under the gate, its word and its
  // white bubble where the screen is too short for both (320×568).
  function placeJourneyGate() {
    const gate=document.querySelector(".hunt-map[data-journey-map] .journey-gate");
    if(!gate)return;
    const trophy=gate.closest(".hunt-map").querySelector(".hm-trophy");
    if(!trophy)return;
    const words=trophy.querySelector("h3")?.getBoundingClientRect(), old=parseFloat(trophy.style.getPropertyValue("--journey-trophy-shift"))||0;
    const bottom=Math.max(...[gate,...gate.querySelectorAll("*")].map(n=>n.getClientRects().length?n.getBoundingClientRect().bottom:-Infinity));
    const shift=words?Math.max(0,bottom+6-(words.top-old)):0;
    if(shift!==old)trophy.style.setProperty("--journey-trophy-shift",shift+"px");
  }

  function cueReader(target) {
    return target.closest(".equipment-sheet #modalBody")||
      target.closest("#screen .bag-slot")?.closest("#screen");
  }

  function revealCueTarget(target, reader) {
    const bounds=reader.getBoundingClientRect(), button=target.getBoundingClientRect();
    if(button.top<bounds.top)reader.scrollTop-=bounds.top-button.top+6;
    else if(button.bottom>bounds.bottom)reader.scrollTop+=button.bottom-bounds.bottom+6;
  }

  // Where the twice-as-large hand touches and from which side it comes (user decision 2026-12-08, mock-ups 44·45).
  // One place to change. A way is {flip, from, dy}: flip turns the hand over so that it comes down from above;
  // from is the line dy is counted from (the control's "top", "bottom", the middle of its picture "art", or that
  // picture's upper edge "artTop").
  //   tab    a bottom tab: down onto the tab's picture, clear of the tab's name
  //   press  the card's word and the forge's strike: down onto the upper edge, clear of their words
//   reward the first journey's card that gives now: down onto its reward box, 10px below the box's upper edge, clear
//          of the amounts under the pictures (reward-button plan §4.5); keep: always the left lean it has
  //          stood in, so a loot button on the ground does not turn it onto the title (GT1)
  //   slot   a storage cell: up onto the top of the item's picture, the hand over the picture and clear of the name
  //   boss   the boss button under the currency row: up onto its lower edge, always (the menu stands over it); the hand
  //          may cover the word under the face, which the cue's own words repeat (docs/boss-auto/design-pre.md §4.5)
  //   else   any other control: down onto its upper edge or up onto its lower edge, whichever covers less
  // Of the ways of a kind, and of the two leans of the hand, the one that covers the least of the controls and
  // words around the target is taken; the first is kept when they cover the same. body: the room the hand takes
  // from its fingertip (toward its lean, away from it, and along its length).
  const cueContact={
    tab:[{flip:true,from:"art",dy:0}],
    press:[{flip:true,from:"top",dy:2}],
    reward:[{flip:true,from:"rewardTop",dy:10,keep:true}],
    slot:[{flip:false,from:"artTop",dy:0}],
    boss:[{flip:false,from:"bottom",dy:-2}],
    stageBoss:[{flip:true,from:"art",dy:4}],
    // 새기기 on the first craft's cards: the fingertip just right of the word, level with the hammer, the hand hanging
    // over the button's own right half, clear of the cards and the detail line above (first-craft-cards mock-ups 02~05).
    // The fingertip stands 12px past the word, so the ring (21px) round it leaves the word clear.
    choose:[{flip:false,from:"art",dy:0}],
    // docs/awaken-early/plan.md §4.2: in the awakening window the turned hand comes down on the button's upper right corner,
    // clear of the warning, the numbers and the button's own words.
    awaken:[{flip:true,from:"top",dy:2,inset:12,keep:true}],
    else:[{flip:true,from:"top",dy:2},{flip:false,from:"bottom",dy:-2}],
    // GT1 §6.2 H2 (measured at 320, 390 and 414): on a training card the turned hand comes down on the upper edge, the
    // fingertip at 85% of the card's width, so it stands right of the `성장 기록` button over the panel and covers the
    // head line's empty middle only. On the enhance button it hangs from the lower edge at 60%, over the plate of the
    // gear tab beside its word: from above it would cover my health on the head line.
    growthCard:[{flip:true,from:"top",dy:2,at:.85}],
    growthPress:[{flip:false,from:"bottom",dy:-2,at:.6}],
    body:{lean:40,back:14,length:48},
    // A board guide's words over a bottom tab give way to the hand alone once they cover more than this share of my
    // health number or of the bag's picture (GA1 plan §9.3 D3, PD's condition).
    tabWords:{cover:.1}
  };
  function cueKind(target) {
    return target.closest("#mobileNav")?"tab":
      target.matches("[data-journey-card] button") && target.querySelector("[data-guide-reward]")?"reward":
      target.matches('[data-journey-card] button,.forge-strike,[data-forge-action="forgeItemEnhance"]')?"press":
      target.closest("#awakeningStage")?"awaken":target.closest("#screen .bag-slot")?"slot":target.matches('[data-map-action="stage-boss"]')?"stageBoss":
      target.matches(".journey-boss-button")?"boss":
      target.matches('.hm-growth [data-map-action^="growth-apply-"]')?"growthCard":
      target.matches('.hm-growth :is([data-map-action="growth-enhance"],[data-map-action="growth-risk-ack"],[data-map-action="growth-unlock"])')?"growthPress":
      target.matches("[data-ember-journey-choose],[data-growth-confirm]")?"choose":"else";
  }

  function placeCue() {
    if(!guideCue || !guideTarget?.isConnected)return;
    const box=guideTarget.getBoundingClientRect();
    // On the card the hand comes down on what is pressed: its reward box, or its word (`열기`).
    const card=guideTarget.matches("[data-journey-card] button");
    const reward=card && guideTarget.querySelector("[data-guide-reward]")?.getBoundingClientRect();
    const word=reward || card && guideTarget.querySelector("strong")?.getBoundingClientRect();
    const chooseWord=guideTarget.matches("[data-ember-journey-choose],[data-growth-confirm]") && guideTarget.querySelector("b")?.getBoundingClientRect();
    const equip=guideContext?.g?.growth && guideTarget.matches('[data-act="bladeEquip"],[data-act="bladeArmorEquip"]');
    const {at:share,inset}=cueContact[cueKind(guideTarget)][0];
    const point=chooseWord?chooseWord.right+12:word?word.left+word.width/2:inset?box.right-inset:box.left+box.width*(share ?? (equip ? .82 : .5));
    const phone=document.querySelector("#mobileNav")?.getBoundingClientRect();
    const viewport=window.visualViewport;
    const viewLeft=viewport?.offsetLeft??0, viewTop=viewport?.offsetTop??0;
    const viewRight=viewLeft+(viewport?.width??innerWidth), viewBottom=viewTop+(viewport?.height??innerHeight);
    const left=Math.max(viewLeft,phone?.width?phone.left:viewLeft)+6;
    const right=Math.min(viewRight,phone?.width?phone.right:viewRight)-6;
    const top=viewTop+6, bottom=viewBottom-6;

    const bubble=guideCue.querySelector(".journey-cue-text");
    const modal=guideTarget.closest("#shade");
    const controls=modal?"button,summary":"button:not(:disabled),summary";
    const equipment=modal?.classList.contains("equipment-sheet");
    const details=modal?
      ".journey-notice h2,.journey-notice img,.journey-notice strong,.journey-notice p,"+
      ".dialog-head":
      ".hm-heading,.hm-player,.journey-gate,.journey-gate-bar,[data-journey-card],.hm-growth-status,.hm-growth-hp,"+
      ".forge-step-stat,.forge-four-odds,.forge-layout .caption,.ff-drill-heading,.ff-drill-loadout,#ff-drill-gold,"+
      ".hm-trophy h3,.hm-trophy>b,.hm-elder-left,.hm-auto-clock,[data-journey-applied]";
    const scene=modal||document.querySelector("main");
    const occupied=[...scene.querySelectorAll(controls+","+details)];
    if(!modal)occupied.push(...document.querySelectorAll("body>header,#mobileNav"));
    const visible=el=>!el.closest("[hidden]") && getComputedStyle(el).visibility==="visible";
    const obstacles=occupied.filter(el=>!el.contains(guideTarget) && !guideTarget.contains(el) && visible(el))
      .map(el=>el.getBoundingClientRect());
    if(equipment){
      const range=document.createRange();
      const reader=modal.querySelector("#modalBody").getBoundingClientRect();
      const details=modal.querySelector(".equipment-tooltip");
      const labels=document.createTreeWalker(details,NodeFilter.SHOW_TEXT);
      while(labels.nextNode()){
        const label=labels.currentNode;
        if(!label.textContent.trim() || label.parentElement.closest("button,summary"))continue;
        range.selectNodeContents(label);
        for(const rect of range.getClientRects()){
          if(rect.bottom>reader.top && rect.top<reader.bottom)obstacles.push(rect);
        }
      }
    }
    const regions=obstacles.filter(rect=>rect.width && rect.height && rect.bottom>top && rect.top<bottom);
    function clamp(value, min, max){return Math.min(Math.max(value,min),Math.max(min,max));}
    // The hand: the way and the lean that cover the least.
    const picture=guideTarget.querySelector(".bag-slot-art,.control-art,.item-art,img")?.getBoundingClientRect();
    const art=picture?.height?picture:box, body=cueContact.body;
    const shared=(a,rect)=>Math.max(0,Math.min(a.right,rect.right)-Math.max(a.left,rect.left))*
      Math.max(0,Math.min(a.bottom,rect.bottom)-Math.max(a.top,rect.top));
    let hand=null;
    for(const way of cueContact[cueKind(guideTarget)])for(const mirrored of [false,true]){
      if(way.keep && mirrored)continue;
      const y=(way.from==="top"?box.top:way.from==="bottom"?box.bottom:way.from==="rewardTop"?reward.top:
        way.from==="artTop"?art.top:art.top+art.height/2)+way.dy;
      // Unturned, the hand leans right and hangs below its fingertip; turned over, it leans left and stands above.
      const toRight=way.flip===mirrored;
      const room={left:point-(toRight?body.back:body.lean),right:point+(toRight?body.lean:body.back),
        top:way.flip?y-body.length:y,bottom:way.flip?y:y+body.length};
      const outside=Math.max(0,viewLeft-room.left)+Math.max(0,room.right-viewRight)+Math.max(0,viewTop-room.top)+Math.max(0,room.bottom-viewBottom);
      const cover=regions.reduce((area,rect)=>area+shared(room,rect),0)+outside*10000;
      if(!hand || cover<hand.cover)hand={way,mirrored,y,room,cover};
    }
    const contact=hand.y;
    const reader=cueReader(guideTarget)?.getBoundingClientRect();
    guideCue.hidden=!!reader && (contact<reader.top || contact>=reader.bottom);
    if(guideCue.hidden)return;
    guideCue.style.left=point+"px";
    guideCue.style.top=contact+"px";
    guideCue.toggleAttribute("data-flip",hand.way.flip);
    guideCue.classList.toggle("journey-cue-at-edge",hand.mirrored);

    // The words stand clear of the hand as well as of the control.
    bubble.style.setProperty("--journey-bubble-max",Math.max(0,right-left)+"px");
    if(guideCue.hasAttribute("data-tab")){
      // A board guide's words over a bottom tab (GA1 plan §9.3 D3): not searched for. Their lower edge stands 4px above
      // the hand (the tail fills the gap), centred on the tab and kept 6px inside the screen. The search would lift
      // them over the guide card, a hundred pixels from the tab, where they read as the card's words.
      guideCue.removeAttribute("data-tab-covered");
      const w=bubble.offsetWidth, h=bubble.offsetHeight;
      const x=clamp(point-w/2,left,right-w), y=hand.room.top-4-h;
      // PD's condition on D3: where the words would hide my health number or the bag's picture, the hand stands alone
      // (measured 2026-12-17: 320×568 only, 35% of the bag's picture; 390 and 414 touch neither).
      const words={left:x,right:x+w,top:y,bottom:y+h};
      const hidden=[...document.querySelectorAll("#screen .hm-player .hm-hp-num,#screen .field-bag-art")].filter(visible)
        .map(el=>el.getBoundingClientRect()).some(rect=>shared(words,rect)>rect.width*rect.height*cueContact.tabWords.cover);
      guideCue.toggleAttribute("data-tab-covered",hidden);
      if(hidden)return;
      bubble.dataset.side="above";
      bubble.style.setProperty("--journey-bubble-left",x-point+"px");
      bubble.style.setProperty("--journey-bubble-top",y-contact+"px");
      bubble.style.setProperty("--journey-bubble-tail",point-x+"px");
      return;
    }
    const width=bubble.offsetWidth, height=bubble.offsetHeight;
    const kept=guideCue.hasAttribute("data-quiet")?box:{left:Math.min(box.left,hand.room.left),right:Math.max(box.right,hand.room.right),
      top:Math.min(box.top,hand.room.top),bottom:Math.max(box.bottom,hand.room.bottom)};
    const centered=clamp(point-width/2,left,right-width);
    const above=clamp(kept.top-height-8,top,bottom-height);
    const below=clamp(kept.bottom+8,top,bottom-height);
    const sideOf=(x,y)=>y+height<=kept.top-4?"above":y>=kept.bottom+4?"below":
        x+width<=kept.left-4?"left":x>=kept.right+4?"right":null;
    const overlap=(x,y,rect)=>Math.max(0,Math.min(x+width,rect.right)-Math.max(x,rect.left))*
      Math.max(0,Math.min(y+height,rect.bottom)-Math.max(y,rect.top));
    let best=[above,below].map(y=>({x:centered,y,side:sideOf(centered,y)}))
      .find(({x,y,side})=>side && !regions.some(rect=>overlap(x,y,rect)));
    if(!best){
      const xs=new Set([centered,left,right-width,clamp(kept.left-width-8,left,right-width),clamp(kept.right+8,left,right-width)]);
      const ys=new Set([above,below,clamp(contact-height/2,top,bottom-height)]);
      for(const rect of regions){
        xs.add(clamp(rect.left-width-6,left,right-width));
        xs.add(clamp(rect.right+6,left,right-width));
        ys.add(clamp(rect.top-height-6,top,bottom-height));
        ys.add(clamp(rect.bottom+6,top,bottom-height));
      }
      for(const x of xs)for(const y of ys){
        const side=sideOf(x,y);
        if(!side)continue;
        const dx=Math.max(kept.left-x-width,x-kept.right,0), dy=Math.max(kept.top-y-height,y-kept.bottom,0);
        const collision=regions.reduce((area,rect)=>area+overlap(x,y,rect),0);
        const sideways=side==="left" || side==="right";
        const score=(collision?10000+collision*4:0)+dx+dy+
          (sideways?Math.abs(y+height/2-contact):Math.abs(x+width/2-point)*.35)+
          (side==="above"?0:side==="below"?9:14);
        if(!best || score<best.score)best={x,y,side,score};
      }
    }
    const spot=best??{x:left,y:top,side:"below"};
    bubble.dataset.side=spot.side;
    bubble.style.setProperty("--journey-bubble-left",spot.x-point+"px");
    bubble.style.setProperty("--journey-bubble-top",spot.y-contact+"px");
    bubble.style.setProperty("--journey-bubble-tail",point-spot.x+"px");
  }

  function scheduleGuidePlacement() {
    if(guideFrame!==null)return;
    guideFrame=requestAnimationFrame(()=>{
      guideFrame=null;
      // The bag is placed with the card: both stand on the bottom group, and both follow it in the same frame.
      if(typeof HuntingMapView!=="undefined")HuntingMapView.placeFieldBag();
      placeGuideCard();
      placeJourneyGate();
      placeCue();
    });
  }

  // quiet: the words alone beside a control that cannot be pressed now. No hand and no ring.
  // voice: "reward" is the card's reward words: one row at 15px (plan v1.4 §0.1).
  // voice: "silent" keeps the ring and the hand and leaves the words to screen readers. A bottom-menu tab is always
  // silent, on every screen (plan-C §5.2): its words covered the forge's cost line and the forest's bottom group.
  // voice: "tab" is the one exception (GA1 plan §9.3 D3): a hand step of a board guide whose bubble is switched on and
  // has words. One row at 15px in a fixed place just above the hand (placeCue).
  function cue(target, hint, quiet=false, voice="") {
    if(!quiet && target?.matches(":disabled, [aria-disabled=true]") ||
        target && (!target.getClientRects().length || getComputedStyle(target).visibility!=="visible"))
      target=null;
    if(guideTarget!==target && guideTarget){
      guideTarget.classList.remove(guideTargetClass);
      const remaining=(guideTarget.getAttribute("aria-describedby")||"").split(/\s+/).filter(id=>id&&id!=="journey-cue-text");
      if(remaining.length)guideTarget.setAttribute("aria-describedby",remaining.join(" "));
      else guideTarget.removeAttribute("aria-describedby");
    }
    if(target && guideTarget!==target){
      const reader=cueReader(target);
      if(reader?.id==="screen")requestAnimationFrame(()=>{
        // A page change restores its scroll position after rendering the new target.
        if(guideTarget!==target || !target.isConnected)return;
        revealCueTarget(target,reader);
        placeCue();
      });
      else if(reader)revealCueTarget(target,reader);
    }
    guideTarget=target??null;
    if(!target){guideCue?.remove();return;}
    if(!guideCue){
      guideCue=document.createElement("div");
      guideCue.className="journey-cue";
      guideCue.dataset.journeyCue="";
      guideCue.innerHTML='<span class="journey-cue-ring" aria-hidden="true"></span>'+
        '<span class="journey-cue-wave" aria-hidden="true"></span>'+
        '<span class="journey-cue-hand" aria-hidden="true"><span class="journey-cue-art"></span></span>'+
        '<span class="journey-cue-text" id="journey-cue-text"></span>';
    }
    if(!guideCue.isConnected)document.body.append(guideCue);
    guideCue.toggleAttribute("data-quiet",quiet);
    guideCue.toggleAttribute("data-silent",voice==="silent" || voice!=="tab" && !!target.closest("#mobileNav") || !!guideContext?.g?.growth);
    guideCue.toggleAttribute("data-reward",voice==="reward");
    guideCue.toggleAttribute("data-tab",voice==="tab");
    guideCue.removeAttribute("data-tab-covered");
    const bubble=guideCue.querySelector(".journey-cue-text");
    if(bubble.textContent!==hint)bubble.textContent=hint;
    target.classList.add(guideTargetClass);
    const described=(target.getAttribute("aria-describedby")||"").split(/\s+/).filter(Boolean);
    if(!described.includes("journey-cue-text"))target.setAttribute("aria-describedby",[...described,"journey-cue-text"].join(" "));
    placeCue();
    scheduleGuidePlacement();
  }

  // ---------- chapter 1 and after (tutorial-guide plan-C): the same card and the same hand ----------
  function lessonCard(s) {
    if(Game.firstJourney.worldClosed(s) || typeof lessonContext!=="function")return null;
    const ctx=lessonContext();
    return ctx?Apprentice.card(s,ctx):null;
  }
  // A control that can be pressed now: on screen, enabled, and not under something else.
  function available(selector, root=document) {
    if(!selector)return null;
    return [...root.querySelectorAll(selector)].find(node=>{
      if(!node.matches("button,a[href],summary") ||
          node.closest('[hidden],[inert],[aria-disabled="true"],[aria-hidden="true"],button:disabled,[data-locked]'))return false;
      const {left,top,width,height}=node.getBoundingClientRect();
      if(!width || !height || getComputedStyle(node).visibility!=="visible")return false;
      const hit=document.elementFromPoint(left+width/2,top+height/2);
      return hit && node.contains(hit);
    })||null;
  }
  const lessonHints = {"main-bag":"보관함을 여세요","main-craft":"대장간을 여세요",sheet:"능력표를 여세요",
    "main-claim":"가이드 완료 보상을 받으세요"};
  // The hand of a chapter goal: its control when it is on this screen, else the bottom tab that leads there. The
  // words are left to screen readers: the control carries its own name.
  // GA1 (docs/tutorial-growth/guide-board-apply/plan.md §4.4·§9.4): the hand of a board guide. The engine hands over the
  // steps in the board's order and the control that ends the objective; of these the hand takes the last one that is
  // on this screen and can be pressed now. A step's words show only when the board gave it words. Nothing of a
  // guide is written here: the controls below are the materials' (guide-engine.js materials.controls).
  // The bottom menu's cell by its name (growth, forge, world, bag, shop). The growth cell goes nowhere and the middle
  // cell closes the panel while it is drawn, so a cell is not found by where it leads.
  const navCell=name=>document.querySelector('#mobileNav [data-nav="'+name+'"]');
  const growthDrawn=()=>!!document.querySelector("#screen .hunt-map[data-growth-open]");
  // GT1 §6.3: what the guide asks of the growth panel now ({mode,slot,otherGear}), or null. The cell opens the panel
  // on it (ui.js pressGrowthTab). A board guide asks by its steps (guide-engine.js materials.controls).
  function growthAsk() {
    const lesson=guideContext?.lesson;
    if(!lesson)return null;
    if(lesson.engine){
      const named=name=>lesson.engine.steps.some(step=>step.control===name) || lesson.engine.closing===name;
      if(lesson.engine.ready)return null;
      return named("growth.enhance") || named("growth.gear")?{mode:"gear",slot:lesson.engine.slot,exact:true}:
        named("growth.train")?{mode:"train"}:null;
    }
    if(lesson.press!=="main-growth")return null;
    return lesson.tip.guide==="main.gear.next"?{mode:"gear",slot:lesson.tip.slot,otherGear:lesson.tip.id}:
      {mode:lesson.tip.mode,slot:lesson.tip.slot};
  }
  // H2: where a step stands in the drawn panel. train: the attack card; gear: the gear tab; enhance: the button that
  // enhances (or unlocks a locked piece, or asks the risk, first). A step on the other tab, or on the other piece, is led there first.
  function growthControl(step,slot) {
    const panel=document.querySelector("#screen .hm-growth[data-growth-panel]");
    if(!panel)return null;
    const button=name=>available('[data-map-action="growth-'+name+'"]',panel);
    const gear=panel.dataset.growthMode==="gear";
    if(step==="train")return gear?button("train"):button("apply-attack");
    if(!gear)return button("gear");
    if(step==="gear")return null;
    if(slot && panel.dataset.growthSlot!==slot)return button("slot-"+slot);
    return button("unlock") || button("risk-ack") || button("enhance");
  }
  // H3: the reward is on the covered card, so the hand stands on the cell that closes the panel.
  function closeForReward() {
    cue(document.querySelector("#mobileNav [data-nav-close]"),"닫고 보상을 받으세요",false,"silent");
  }
  // A hidden guide item still belongs to the player. Point at the one-tap
  // reset until they reveal it, without changing their filter behind a sheet.
  function revealBagItem(itemId) {
    if (!itemId || !["all","gear"].includes(phonePage("bag")) || !InventoryView.filterHides(itemId)) return null;
    return document.querySelector("[data-bag-filter-clear]");
  }
  function engineTarget(s,id,modalOpen,resting) {
    const lesson=guideContext.lesson, e=lesson.engine;
    const find=selector=>document.querySelector(selector);
    const tab=navCell;
    const forest=id==="forest", blocked=modalOpen || (typeof modal==="string" && !!modal);
    // GT1 §6.2: while the growth panel is drawn the card rests and its hand with it, but for the panel's own target
    // (H2) and the close cell when a reward waits on the covered card (H3).
    const growing=forest && growthDrawn();
    if(typeof EmberScene!=="undefined" && EmberScene.visible){cue(null);return;}
    // The card rests with the bag and the detail windows; so does its hand. A side page of the forest has no card.
    if(forest && !blocked && (resting || !guidePanel?.isConnected)){cue(null);return;}
    // A defeat's guide is a stop that asks: the card rests under it (first-forest-view.css) and its hand with it, so a
    // reward is not taken by a press meant for the stop's own two buttons (plan §13 V10).
    if(forest && find("#screen .hunt-map [data-defeat-guide]")){cue(null);return;}
    const home=()=>cue(blocked?null:tab("world"),"모험으로 돌아가세요",false,"silent");
    if(e.ready){
      // The reward is taken on the forest's card: the hand on its reward box with the data's words, else the way back.
      if(!forest){home();return;}
      if(growing){closeForReward();return;}
      cue(blocked?null:guidePanel.querySelector("button[data-act]"),e.bubble||lesson.voice,false,e.bubble?"reward":"silent");
      return;
    }
    // Nothing to wear: the card waits at 0/1 without a hand (plan §6-3).
    if(e.closing==="sheet.equip" && !e.target){cue(null);return;}
    const item=CSS.escape(e.target?.item||""), opened=typeof modal==="string"?modal:"";
    const controls={
      "tab.bag":()=>!blocked && id!=="bag" && tab("bag"),
      "tab.forge":()=>!blocked && id!=="forge" && tab("forge"),
      "tab.world":()=>!blocked && !forest && tab("world"),
      "bag.item":()=>{
        if(blocked || id!=="bag" || !item)return null;
        return Array.from(document.querySelectorAll('#screen [data-open="inventory-blade-'+item+'"],#screen [data-open="inventory-huntarmor-'+item+'"]'))
          .find(button=>button.getClientRects().length) || revealBagItem(e.target.item) ||
          (phonePage(id)!=="gear"?find('#pageNav [data-go="bag/gear"]'):null);
      },
      // The sheet scrolls its equip button into view for the hand (cue), as on the first journey's steps 3 and 5.
      "sheet.equip":()=>blocked && item?find('#modalBody [data-act="bladeEquip"][data-arg="'+item+'"],#modalBody [data-act="bladeArmorEquip"][data-arg="'+item+'"]'):null,
      // The bag's own 정리. Inside the cleanup nothing is pointed at: which pieces go is the player's choice.
      "bag.cleanup":()=>opened.startsWith("awakening:")?find('#awakeningStage [data-awaken-act="salvage"]'):!blocked && id==="bag"?find('[data-bag-cleanup="start"]') || (["all","gear"].includes(phonePage(id))?null:find('#pageNav [data-go="bag/gear"]')):null,
      // The piece's window leads to the awakening, whose own button ends it; short of stones, its way to the cleanup.
      "sheet.awaken":()=>!blocked || !item?null:opened==="awakening:"+e.target.item?
        awakenControl():
        find('#modalBody [data-open="awakening:'+item+'"]'),
      "boss.button":()=>!blocked && forest?available('[data-map-action="stage-boss"]',document.getElementById("screen")):null,
      "card":()=>!blocked && forest?guidePanel.querySelector("button"):null,
      "tab.growth":()=>!blocked && forest && !growing?tab("growth"):null,
      "growth.train":()=>growing?growthControl("train"):null,
      "growth.gear":()=>growing?growthControl("gear"):null,
      "growth.enhance":()=>growing?growthControl("enhance",e.slot):null,
    };
    // Taking apart and awakening are in the bag: their way there is pointed at even when the board named no step.
    const way=e.closing==="bag.cleanup"?["tab.bag"]:e.closing==="sheet.awaken"?["tab.bag","bag.item"]:[];
    const unnamed=control=>control && !e.steps.some(step=>step.control===control);
    const steps=[...way.filter(unnamed).map(control=>({control,bubble:""})),...e.steps,
      ...[e.closing].filter(unnamed).map(control=>({control,bubble:""}))];
    for(let i=steps.length-1;i>=0;i--){
      if(growing && !steps[i].control.startsWith("growth."))continue;
      const target=controls[steps[i].control]?.();
      if(!target)continue;
      if(target.hasAttribute("data-bag-filter-clear")){cue(target,"필터 해제",false,"silent");return;}
      const words=steps[i].bubble;
      cue(target,words||target.getAttribute("aria-label")||target.textContent.trim(),false,
        !words?"silent":target.closest("#mobileNav")?"tab":"");
      return;
    }
    // No step of this guide is here: the forest's task leads back to the forest.
    if(!forest && lesson.place==="forest")home();else cue(null);
  }
  const awakenControl=()=>document.querySelector('#awakeningStage [data-awaken-act="confirm"]:not(:disabled)') ||
    document.querySelector('#awakeningStage [data-awaken-act="salvage"]');
  function lessonTarget(s,id,modalOpen,resting) {
    const lesson=guideContext.lesson;
    // GT1 §6.2 H2: the panel opened for the guide's other-gear offer keeps the hand on its enhance button. The offer's
    // own card stands on a clear field only, so it is not the lesson while the panel is drawn.
    const offered=id==="forest" && !modalOpen && !InventoryView.cleanupActive && growthDrawn() && HuntingMapView.growthPanel.otherGear;
    if(offered && !growthAsk()){cue(growthControl("enhance",HuntingMapView.growthPanel.slot),"강화",false,"silent");return;}
    if(!lesson || InventoryView.cleanupActive){cue(null);return;}
    if(lesson.engine){engineTarget(s,id,modalOpen,resting);return;}
    const find=selector=>document.querySelector(selector);
    const screen=document.getElementById("screen");
    const pick=selector=>available(selector,screen);
    const tab=navCell;
    const point=(target,hint)=>cue(target||null,hint,false,"silent");
    const t=lesson.tip, mainCraft=lesson.press==="main-craft";
    const craft=mainCraft || t.id==="c1.craft" || t.id==="q.craft";
    const opened=typeof modal==="string"?modal:"";
    if(typeof EmberScene!=="undefined" && EmberScene.visible){
      point(craft && s.affixWallet?.pending?available('#emberStage[data-ember-cards] [data-affix-act="affixChoose"]'):null,"새기기");
      return;
    }
    if(modalOpen || opened){
      const sheet=id==="bag" && lesson.place==="bag" && t.item && ["inventory-blade-","inventory-huntarmor-"].some(prefix=>opened===prefix+t.item);
      // The sheet scrolls its equip button into view for the hand (cue), as on the first journey's steps 3 and 5.
      const arg='[data-arg="'+CSS.escape(t.item||"")+'"]';
      point(sheet?find('#modalBody [data-act="bladeEquip"]'+arg+',#modalBody [data-act="bladeArmorEquip"]'+arg):null,"장착");
      return;
    }
    if(id==="forest"){
      // The card rests with the bag and the detail windows; so does its hand. A side page of the forest has no card.
      if(resting || !guidePanel?.isConnected){cue(null);return;}
      // GT1 §6.2: the bottom menu's growth cell (H1), then the panel's own target (H2). While the panel is drawn every
      // other hand rests but the close cell's, when a reward waits on the covered card (H3).
      if(growthDrawn()){
        const ask=growthAsk();
        if(ask)point(growthControl(ask.mode==="gear"?"enhance":"train",ask.slot),lesson.bold);
        else if(guidePanel.querySelector("button [data-guide-reward], button[data-act=guideRewardClaim]"))closeForReward();
        else cue(null);
        return;
      }
      if(lesson.press==="main-growth"){point(tab("growth"),lesson.bold);return;}
      if(lesson.hand==="card"){
        const hint=lesson.press==="main-draw"?lesson.voice:lessonHints[lesson.press]||lesson.bold;
        point(guidePanel.querySelector("button"),hint);
      }
      else if(lesson.hand==="boss")point(pick('[data-map-action="stage-boss"]'),"보스 도전");
      else if(lesson.hand==="tab")point(tab(lesson.place),lesson.place==="bag"?"보관함을 여세요":"대장간을 여세요");
      else cue(null);
      return;
    }
    if(lesson.place==="forest"){point(tab("world"),"모험으로 돌아가세요");return;}
    if(lesson.place==="bag"){
      if(id!=="bag"){point(tab("bag"),"보관함을 여세요");return;}
      const item=CSS.escape(t.item||"");
      let target=Array.from(document.querySelectorAll('#screen [data-open="inventory-blade-'+item+'"],#screen [data-open="inventory-huntarmor-'+item+'"]'))
        .find(button=>button.getClientRects().length), hint="새 장비 선택";
      if(!target && (target=revealBagItem(t.item)))hint="필터 해제";
      if(!target && phonePage(id)!=="gear"){target=find('#pageNav [data-go="bag/gear"]');hint="장비를 여세요";}
      point(target,hint);
      return;
    }
    if(id!=="forge"){point(tab("forge"),"대장간을 여세요");return;}
    if(phonePage(id)!=="work"){
      point(pick(t.selector) || find('#pageNav [data-go="forge"]'),"작업대를 여세요");
      return;
    }
    const shown=ForgeItemView.shown;
    if(t.item && shown?.id!==t.item)point(pick('[data-forge-step="'+ForgeItemView.directionTo(t.item)+'"]'),"장비를 넘기세요");
    else if(t.slot && !t.item && shown?.wornSlot!==t.slot)
      point(pick('[data-gear="'+(t.slot==="chest"?"armor":"weapon")+'"]'),t.slot==="chest"?"흉갑을 선택하세요":"무기를 선택하세요");
    else if(mainCraft){
      const material=pick('[data-home-ember="'+t.n+'"].ember-usable');
      const selected=material?.getAttribute("aria-pressed")==="true";
      point(selected?pick('[data-goal-step="ember-start"]'):material,"세공");
    }
    else if(craft)point(pick('[data-goal-step="ember-start"]') || pick('[data-goal-step="ember-pick"].ember-usable'),"세공");
    else if(t.id==="q.order")point(pick('[data-go="forge/orders"]'),"의뢰를 여세요");
    else point(pick(t.selector),t.id==="q.sell"?"판매":"강화");
  }
  // GA1 (plan §4.4·§9.4): the card of a board guide, in two looks. A guide whose reward is taken on the card is the first
  // journey's reward-box card: the box dark on its way, on a button face and glowing when it gives, the whole card
  // pressed then and no word on its right. Any other guide is the chapter card: a 24px mark (the first shown-only
  // reward's picture and +n, bright), the words and the board's word on a button face when it leads somewhere.
  // The title, the progress words, the pictures and the button's word are all the data's (card.engine).
  function enginePicture(cell,size) {
    // An ember is a cell of the ember sheet, never the sheet's path as a picture (it is 320×128, not a single picture).
    const ember=Game.affixes.currency.indexOf(cell.type)+1;
    return ember>0?EmberView.art(ember,size):'<img src="'+escapeHtml(cell.icon)+'" alt="">';
  }
  function engineLines(lesson) {
    const e=lesson.engine, word=!e.ready && lesson.press==="main-bag" && e.open;
    const copy='<span class="journey-guide-copy"><b>'+escapeHtml(lesson.bold)+'</b>'+
      (lesson.fact?'<small class="journey-guide-fact">'+escapeHtml(lesson.fact)+'</small>':'')+'</span>';
    const heard=e.ready || !e.rewards.length?'':'<span class="journey-guide-voice">보상: '+escapeHtml(GuideRewards.engineSpeech(e.rewards))+'</span>';
    if(e.claim && !word){
      const cell=GuideRewards.engineCells(e.rewards.filter(r=>r.pay==="guide"))[0];
      const box='<span class="journey-guide-reward" data-guide-reward data-ready="'+e.ready+'" data-count="1">'+
        (cell?'<span class="journey-guide-reward-item">'+enginePicture(cell,28)+
          (cell.text?'<small aria-hidden="true">'+escapeHtml(cell.text)+'</small>':'')+'</span>'+
          (cell.more?'<small class="journey-guide-more" aria-hidden="true">'+escapeHtml(cell.more)+'</small>':''):'')+heard+'</span>';
      return e.ready?'<button type="button" data-act="guideRewardClaim" data-arg="'+escapeHtml(lesson.tip.id)+
        '" aria-label="'+escapeHtml(lesson.voice)+'">'+box+copy+'</button>':'<span class="journey-guide-progress">'+box+copy+'</span>';
    }
    const cell=GuideRewards.engineCells(e.rewards)[0];
    const mark=cell?'<span class="journey-guide-mark">'+enginePicture(cell,24)+
      (cell.more?'<small class="journey-guide-more" aria-hidden="true">'+escapeHtml(cell.more)+'</small>':'')+heard+'</span>':
      '<img src="'+art[lesson.mark==="map"?"mapicon":"coin"]+'" alt="">'+heard;
    return word?'<button type="button" data-go="bag/gear" data-guide-open="bag">'+mark+copy+'<strong>'+escapeHtml(e.open)+'</strong></button>':
      '<span class="journey-guide-progress">'+mark+copy+'</span>';
  }
  // The card names the task and the action or destination when it can be pressed.
  function lessonLines(lesson) {
    const sheet=document.querySelector("#screen [data-hero-sheet]");
    const pressable=lesson.press==="sheet" && !!sheet && sheet.getAttribute("aria-disabled")!=="true";
    const mark='<img src="'+art[lesson.mark==="map"?"mapicon":["diamond","stone"].includes(lesson.mark)?lesson.mark:"coin"]+'" alt="">';
    const lines=mark+'<span class="journey-guide-copy"><b>'+escapeHtml(lesson.bold)+'</b>'+
      (lesson.fact?'<small class="journey-guide-fact">'+escapeHtml(lesson.fact)+'</small>':'')+'</span>';
    // A finished guide's reward (plan §9.3-2): the pressed card, its word 수령; the claim itself opens no window.
    if(lesson.press==="main-claim")
      return '<button type="button" data-act="guideRewardClaim" data-arg="'+escapeHtml(lesson.tip.id)+'">'+lines+'<strong>수령</strong></button>';
    if(lesson.press==="main-bag")
      return '<button type="button" data-go="bag/gear" data-guide-open="bag">'+lines+'<strong>보관함</strong></button>';
    if(lesson.press==="main-craft")
      return '<button type="button" data-guide-open="craft" data-forge-item="'+escapeHtml(lesson.tip.item)+
        '" data-ember-preselect="'+lesson.tip.n+'">'+lines+'<strong>대장간</strong></button>';
    if(lesson.press==="main-draw")
      return '<button type="button" data-open="equipmentDraw" data-equipment-draw-guide>'+lines+
        '<strong>'+(lesson.tip.item?"비교":"뽑기")+'</strong></button>';
    if(lesson.press==="main-essence-source")
      return '<button type="button" data-map-action="stage-sheet">'+lines+'<strong>획득처</strong></button>';
    if(lesson.press==="main-essence")
      return '<button type="button" data-open="affix:essence:'+escapeHtml(lesson.tip.item)+'">'+lines+'<strong>지정</strong></button>';
    if(lesson.press==="main-skill-draw")
      return '<button type="button" data-open="skillDraw">'+lines+'<strong>'+(lesson.tip.reviewing?"비교":"뽑기")+'</strong></button>';
    if(lesson.press==="main-skill")
      return '<button type="button" data-open="skillLoadout" data-skill-focus="'+escapeHtml(lesson.tip.id)+'">'+lines+'<strong>기술</strong></button>';
    if(lesson.press==="main-other-compare")
      return '<button type="button" data-other-gear="'+escapeHtml(lesson.tip.id)+'" data-guide-open="other-gear">'+lines+'<strong>비교</strong></button>';
    // GT1 §6.3: training and enhancing are entered from the bottom menu's growth cell alone, so their card is not
    // pressed: it says the task, and the hand stands on the cell.
    return pressable?'<button type="button" data-map-action="hero-sheet" data-guide-open="sheet">'+lines+'<strong>열기</strong></button>':
      '<span class="journey-guide-progress">'+lines+'</span>';
  }

  function selectGuideTarget() {
    const find=selector=>document.querySelector(selector);
    const modalOpen=!find("#shade")?.hidden;
    const notice=modalOpen && find(".journey-notice [data-act=firstJourneyNotice]");
    if(notice){cue(notice,"확인하고 계속하세요");return;}
    if(!guideContext){cue(null);return;}
    const {s,id,g,poor}=guideContext;
    // A rest of the forest's scene (a stop that asks, the character sheet) rests the hand too (plan-C §5.1 rule 6).
    if(id==="forest" && find("#screen .hunt-map:is([data-sheet-mode],[data-level-mode],[data-discovery-mode])")){cue(null);return;}
    const forest=id==="forest";
    const tab=navCell;
    // One place at a time.
    const lead=(name,hint)=>cue(tab(name),hint);
    const home=hint=>cue(tab("world"),hint);
    const resting=forest && !!find(".hunt-map[data-field-bag-open=true], .hm-details");
    // Card 8's hammer: one optional walk to the bag. Wearing it, or coming back to the forest, folds it.
    const hammer=hammerGuide && s.bladeForge.items.find(it=>it.firstForestItem==="stoneHammer-1");
    if(hammerGuide && !forest)hammerLeft=true;
    if(hammerGuide && (!hammer || s.bladeForge.equipped===hammer.id || forest && hammerLeft || s.firstJourney?.claimed!==Game.firstJourney.last))hammerGuide=false;
    if(hammerGuide){
      let target, hint="돌머리망치를 들어 보세요";
      if(modalOpen){
        target=find('#modalBody [data-act="bladeEquip"][data-arg="'+CSS.escape(hammer.id)+'"]');
        hint="장착";
      }else if(resting)target=null;
      else if(id!=="bag"){lead("bag",hint);return;}
      else{
        target=Array.from(document.querySelectorAll('#screen [data-open="inventory-blade-'+CSS.escape(hammer.id)+'"]')).find(button=>button.getClientRects().length);
        if(!target && (target=revealBagItem(hammer.id)))hint="필터 해제";
        if(!target && phonePage(id)!=="gear"){
          target=find('#pageNav [data-go="bag/gear"]');
          hint="장비를 여세요";
        }
      }
      cue(target,hint);
      return;
    }
    const words={attack:"공격을 수련하세요",life:"체력을 수련하세요",guard:"방어를 수련하세요"};
    if(!g){
      if(!Game.firstJourney.worldClosed(s))lessonTarget(s,id,modalOpen,resting);
      else cue(null);
      return;
    }
    if(resting){cue(null);return;}
    // Card 4's walk (docs/first-journey-craft/plan.md §3.1 row 4, design-pre §b): the forge's bench, its first ember,
    // `세공`, the first stop, then back. It stands in the forge and the ember scene whenever the first ember is held after
    // card 2, so the defeat's `검 세공` (plan §10.3, card 3 maybe not taken yet) meets the same hand.
    const emberScene=typeof EmberScene!=="undefined" && EmberScene.visible;
    if(g.growth && g.step===7 && emberScene){
      cue(find("#emberStage [data-growth-confirm]"),"확인");
      return;
    }
    if(s.firstJourney?.ember===1 && s.firstJourney.claimed>=2 && (id==="forge" && !modalOpen || emberScene)){
      craftCue(s,id,emberScene);
      return;
    }
    const sword=g.step===(g.growth?2:3);
    const rack=s.bladeForge;
    const item=g.route==="bag/gear" && (sword?rack.items:rack.armors).find(it=>it.firstForestItem===(sword?"woodSword-1":"woodArmor-1"));
    if(modalOpen){
      // An equipment sheet: its equip button is the step. Any other window is the player's own errand.
      const equip=item && find('#modalBody [data-act="'+(sword?"bladeEquip":"bladeArmorEquip")+'"][data-arg="'+CSS.escape(item.id)+'"]');
      cue(equip||null,"장착");
      return;
    }
    // Rewards are taken on the forest's card, and the last card opens there: elsewhere the hand leads back.
    if(g.kind==="open"){
      if(forest)cue(g.growth?guidePanel?.querySelector("button"):null,g.label);else home(g.growth?"모험에서 1단계로 출발하세요":"모험에서 지도를 여세요");
      return;
    }
    if(g.claimable){
      // The hand on the reward box and the words above it, the same words on every card (reward-button plan §4.6).
      if(forest)cue(guidePanel?.querySelector("button[data-act]"),"가이드 완료 보상을 받으세요",false,"reward");
      else home("모험에서 보상을 받으세요");
      return;
    }
    if(g.kind==="drill"){
      if(poor){
        if(forest)cue(null);else home("모험에서 골드를 모으세요");
      }else if(id!=="forge")lead("forge","대장간을 여세요");
      else{
        const drill=find(".ff-drill-action:not(:disabled)");
        if(drill)cue(drill,words[g.drill]);
        else cue(find('.ui-forge-rail [data-go="forge/training"]') || find('#pageNav [data-go="forge/training"]'),"수련을 여세요");
      }
      return;
    }
    // The boss button on cards 3 and 5 only: card 4 leads to the forge even with the gauge full (design-pre §a).
    if(g.route==="ember"){
      if(forest || id!=="forge")lead("forge","대장간을 여세요");
      return;
    }
    if(g.growth && g.step===5 && !forest){home("모험에서 보스에게 도전하세요");return;}
    if(g.canBoss && forest){
      cue(find("[data-journey-gate] [data-map-action=first-boss]"),"보스 도전");
      return;
    }
    if(g.route==="bag/gear"){
      if(id!=="bag"){lead("bag","보관함을 여세요");return;}
      let target, hint;
      if(item){
        const selector='#screen [data-open="inventory-'+(sword?"blade-":"huntarmor-")+CSS.escape(item.id)+'"]';
        target=Array.from(document.querySelectorAll(selector)).find(button=>button.getClientRects().length);
        hint=(sword?"나무검":"나무갑옷")+" 선택";
        if(!target && phonePage(id)!=="gear"){
          target=find('#pageNav [data-go="bag/gear"]');
          hint="장비를 여세요";
        }
      }
      cue(target,hint);
      return;
    }
    if(g.route==="forge"){
      if(id!=="forge"){lead("forge","대장간을 여세요");return;}
      let target, hint;
      if(phonePage(id)==="work"){
        const armorShown=find('#screen .ff-forge-equipment[src$="wood-armor.png"]');
        target=armorShown?find('#screen [data-forge-action="forgeItemEnhance"]:not(:disabled)'):find('#screen [data-gear="armor"]');
        hint=armorShown?"갑옷 강화":"흉갑을 선택하세요";
      }else{
        target=find('#pageNav [data-go="forge"]');
        hint="작업대를 여세요";
      }
      cue(target,hint);
      return;
    }
    // The step is the forest's own: fight on.
    if(forest)cue(null);else home("모험으로 돌아가세요");
  }

  // The steps of card 4's walk inside the forge. Each hand leaves its words to screen readers: the control names itself.
  function craftCue(s,id,emberScene) {
    const find=selector=>document.querySelector(selector);
    const point=target=>cue(target||null,"",false,"silent");
    if(emberScene){
      // The first craft's cards (docs/first-craft-cards/plan.md §9.4): no hand on the cards (a pointed card reads as the
      // answer); once one is picked, 새기기.
      const pick=EmberScene.journeyPick;
      if(pick!==null){point(pick>=0?find('#emberStage [data-ember-journey-choose]:not(:disabled)'):null);return;}
      // The scene's own 세공 before the stops, then the stop until the first one is made.
      const stops=EmberScene.timingStops;
      point(stops===0?find("#emberStage [data-ember-stop]:not(:disabled)"):
        stops===null?find('#emberStage [data-affix-act="affixUse"]:not(:disabled)'):null);
      return;
    }
    if(phonePage(id)!=="work"){point(find('#pageNav [data-go="forge"]'));return;}
    const sword=s.bladeForge.items.find(i=>i.firstForestItem===Game.firstJourney.craft.item);
    if(sword && ForgeItemView.shown?.id!==sword.id){point(find('#screen [data-gear="weapon"]'));return;}
    point(find('#screen [data-goal-step="ember-start"]:not(:disabled)') ||
      find('#screen [data-goal-step="ember-pick"][data-home-ember="1"]'));
  }

  function mountGuide(s,id) {
    const g=Game.firstJourney.guide(s);
    const screen=document.getElementById("screen");
    const hunt=id==="forest" && screen?.querySelector(".hunt-map:not([data-sheet-mode]):not([data-level-mode]):not([data-discovery-mode])");
    const drilling=g?.kind==="drill" && Game.firstJourney.training(s,Game,BladeView.artPath);
    const poor=!!drilling && drilling.count<drilling.max && drilling.gold<drilling.cost;
    // One step at a time, from one order of providers: the first journey while its forest is open, then chapter 1
    // and after (plan-C §6.1). The card changes within this one call, so no drawing is left without a card.
    const lesson=g?null:lessonCard(s);
    guideContext=(g||s.firstJourney?.claimed>=5||!Game.firstJourney.worldClosed(s))?{s,id,g,poor,lesson}:null;
    // The card stands on the forest's hunt scene only. Everywhere else the hand leads to the step and back.
    if(!(g||lesson) || !hunt){
      guidePanel?.remove();
      selectGuideTarget();
    }else{
      if(!guidePanel){
        guidePanel=document.createElement("aside");
        guidePanel.className="journey-guide";
        guidePanel.dataset.journeyCard="";
        guidePanel.setAttribute("aria-label","튜토리얼 가이드");
        guidePanel.addEventListener("keydown",e=>{
          if(e.repeat && (e.key==="Enter" || e.key===" "))e.preventDefault();
        });
        guidePanel.addEventListener("click",e=>{
          if(e.detail>1){e.preventDefault();e.stopPropagation();}
        });
      }
      if(lesson){
        const e=lesson.engine;
        const signature=["lesson",lesson.id,lesson.bold,lesson.fact,lesson.press,lesson.tip.item,lesson.tip.n,
          lesson.tip.id,lesson.tip.slot,lesson.tip.reviewing,
          document.querySelector("#screen [data-hero-sheet]")?.getAttribute("aria-disabled")||"",
          e?JSON.stringify([e.claim,e.ready,e.open,e.rewards,lesson.voice]):""].join("|");
        delete guidePanel.dataset.step;
        guidePanel.dataset.goal=lesson.id;
        const changed=signature!==guideSignature;
        if(changed){guidePanel.innerHTML=e?engineLines(lesson):lessonLines(lesson);guideSignature=signature;}
        if(guidePanel.parentElement!==hunt)hunt.append(guidePanel);
        // A task that takes two rows folds the fact under it: the card keeps its height (plan-C §6.2). A board guide
        // does not fold: its title is one row (two beside a word) and its progress always shows (GA1 plan §9.4).
        const copy=guidePanel.querySelector(".journey-guide-copy");
        guidePanel.removeAttribute("data-fold");
        if(e)guidePanel.dataset.engine=guidePanel.querySelector("strong")?"word":guidePanel.querySelector("[data-guide-reward]")?"claim":"mark";
        else delete guidePanel.dataset.engine;
        if(!e && copy.scrollHeight>48)guidePanel.setAttribute("data-fold","");
        const status=document.getElementById("guide-status");
        const resting=hunt.matches("[data-field-bag-open=true]") || !!hunt.querySelector(".hm-details");
        if(status && !resting && status.textContent!==lesson.voice)status.textContent=lesson.voice;
      }else{
      delete guidePanel.dataset.goal;
      delete guidePanel.dataset.engine;
      guidePanel.removeAttribute("data-fold");
      const fighting=s.mapHunt?.run?.firstJourney==="boss";
      // The last card opens the adventure map from the forest only: its one place, in the thumb's half of the screen.
      const opening=g.kind==="open", pressable=g.claimable || opening;
      // The progress alone: what a card gives stands in its reward box (reward-button plan §4.1).
      const progress=opening?(g.growth?"":"모험 지도"):
        g.kind==="drill"?g.count+"/"+g.max+(g.claimable?"":" · "+(poor?"골드 "+drilling.cost+"G 필요":g.label)):
        g.growth?(fighting?"고목왕 전투 중":g.label || (g.step===5?"보스 도전":g.count+"/"+g.max)):
        g.step===2?"일반 적 "+g.count+"/"+g.max:
        fighting?"고목왕 전투 중":
        // Cards 3~5 (design-pre §d): the gauge until the button can be pressed, then the try; the craft; the win.
        g.step===3?(g.count||g.gauge>=g.gaugeMax?"도전 "+g.count+"/"+g.max:"보스 게이지 "+g.gauge+"/"+g.gaugeMax):
        g.step===4?"대장간에서 세공 "+g.count+"/"+g.max:
        g.step===5?"고목왕 처치 "+g.count+"/"+g.max:"";
      const heading=opening?g.title:g.step+". "+g.title;
      const rewards=opening?[]:GuideRewards.list(g,Game.firstJourney);
      const ready=g.claimable&&!opening;
      const signature=[g.step,heading,progress,JSON.stringify(rewards),ready,pressable].join("|");
      guidePanel.dataset.step=g.step;
      if(signature!==guideSignature){
        const copy='<span class="journey-guide-copy"><b>'+escapeHtml(heading)+'</b>'+
          (progress?'<small>'+escapeHtml(progress)+'</small>':'')+'</span>';
        // The last card opens the map: its picture and its word stay. Cards 1~8 lead with what they give.
        const item=g.growth && ["","woodSword","woodSword","woodArmor","woodArmor","elder"][g.step];
        const mark=item?'<img src="'+art[item]+'" alt="">':g.growth&&g.step===6?EmberView.art(1,28):"";
        const lines=opening?'<img src="'+art.mapicon+'" alt="">'+copy:(rewards.length?rewardBox(rewards,ready):mark)+copy;
        guidePanel.innerHTML=pressable?'<button type="button" data-act="'+(opening?"firstJourneyOpen":g.kind==="drill"?"firstJourneyClaim":"firstJourneyGuide")+'" data-arg="'+(g.arg??g.step)+'"'+
          (opening?'':' aria-label="'+escapeHtml(GuideRewards.label(heading,progress,rewards))+'"')+'>'+
          lines+(opening?'<strong>'+(g.growth?'출발':'열기')+'</strong>':'')+'</button>':'<span class="journey-guide-progress">'+lines+'</span>';
        guideSignature=signature;
      }
      if(guidePanel.parentElement!==hunt)hunt.append(guidePanel);
      }
      placeGuideCard();
      selectGuideTarget();
    }
    if(hunt){
      placeJourneyGate();
      placeCue();
      scheduleGuidePlacement();
    }
    if(!guideObserver && (guideContext || s.firstJourney)){
      guideObserver=new MutationObserver(selectGuideTarget);
      guideObserver.observe(document.getElementById("shade"),{attributes:true,attributeFilter:["hidden"]});
      guideObserver.observe(document.getElementById("modalBody"),{childList:true});
      const resize=new ResizeObserver(scheduleGuidePlacement);
      resize.observe(document.querySelector("main"));
      addEventListener("resize",scheduleGuidePlacement);
      addEventListener("scroll",scheduleGuidePlacement,true);
      window.visualViewport?.addEventListener("resize",scheduleGuidePlacement);
      window.visualViewport?.addEventListener("scroll",scheduleGuidePlacement);
    }
  }
  // The guide is drawn inside the render that follows a saved action; a slip here must not read as a failed save.
  const guarded=fn=>(...args)=>{try{return fn(...args);}catch(error){console.error(error);}};
  return {training,trainedValues,drillReady,noticeReady,craftNumbers,growthAsk,mountGuide:guarded(mountGuide),journeyGate,gateMarkup,journeyNotice,
    placeGuideCard:guarded(placeGuideCard),selectGuideTarget:guarded(selectGuideTarget),placeGuide:scheduleGuidePlacement};
})();
if(typeof window!=="undefined")window.FirstForestView=FirstForestView;
