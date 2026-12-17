"use strict";

// The equipment draw (docs/diamond-draw/design-prereview.md §3, plan.md §9): the chosen gear is the picture, what to
// draw is chosen under it, and the two price buttons stand at the bottom on every state of the screen.
const EquipmentDrawView = (() => {
  const parts = {weapon:"무기",armor:"흉갑",outfit:"원소 장비"};
  const modes = {infuse:"깃든",expose:"침식"};
  // Codex-generated, Aseprite-finished (docs/diamond-draw/assets.md). A diamond is drawn only for a save that has
  // the diamond ledger: without it neither the word nor the picture appears anywhere on this screen.
  const coins = {ticket:{name:"장비 뽑기권",art:"assets/draw/ticket-20.png"},diamond:{name:"다이아",art:"assets/draw/diamond-20.png"}};
  // equipment-draw.js rolls the grade from these two as literals; the screen repeats them.
  const grades = [["일반",80],["매직",20]];
  // shown: the result on screen {draws, count}; a draw is {itemId} or, taken apart as it came, {salvaged, type, base …}. pending: the same, until its save has landed.
  // stage: "" | "odds" | "chest" | "open" (the two scenes of the box). resume: a comparison opened from a result.
  let host = null, selection = null, shown = null, pending = null, notice = "", sending = false;
  let stage = "", timer = 0, fresh = false, resume = null;

  function enter(s, guided = false) {
    const guide = Game.equipmentDraw.guide(s);
    shown = guide.done || !guide.id ? null : {draws:[{itemId:guide.id}],count:1};
    selection = (guided && !shown && Game.equipmentDraw.defaultSelection(s,true)) || Game.equipmentDraw.defaultSelection(s);
    notice = "";
    pending = resume = null;
    rest();
  }
  const roman = base => "베이스 " + ["","I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"][base];
  const baseName = base => Game.blades.bases[base].name.replace(/ 검신$/,"");
  const weaponName = key => Game.blades.weaponProfile({weaponKind:key}).name;
  const outfitName = key => Game.outfit.slots.find(slot=>slot.kind===key)?.name.replace(/ \d+$/,"") || key;
  const percent = n => (Number.isInteger(n) ? n : n.toFixed(1)) + "%";
  const route = entry => entry.type==="outfit" ? "outfit:item:"+entry.id :
    "inventory-"+(entry.type==="chest"?"huntarmor-":"blade-")+entry.id;
  const moving = () => motionEnabled() && !prefs.drawSkip;
  function rest() {
    clearTimeout(timer);
    stage = "";
    fresh = false;
  }
  function picture(item) {
    if (item.kind && item.kind!=="armor") return OutfitView.art(item.kind);
    return '<canvas width="128" height="144" data-sprite="'+escapeHtml(BladeView.sprite(item))+'" aria-hidden="true"></canvas>';
  }
  function button(name, action, opt={}) {
    return '<button type="button" class="'+(opt.primary?"primary":"action")+(opt.corner?" gear-draw-corner":"")+'" data-draw-act="'+action+'"'+
      (opt.value?' data-draw-type="'+opt.value+'"':"")+(opt.selected!==undefined?' aria-pressed="'+String(opt.selected)+'"':"")+
      (opt.disabled?" disabled":"")+'>'+escapeHtml(name)+'</button>';
  }
  function pick(name, key, entries, label) {
    return '<label>'+escapeHtml(name)+'<select data-draw-field="'+key+'">'+entries.map(value=>
      '<option value="'+escapeHtml(String(value))+'"'+(selection[key]===value?" selected":"")+'>'+
      escapeHtml(label(value))+'</option>').join("")+'</select></label>';
  }
  const coin = (kind, amount) => '<span class="gear-draw-coin" data-coin="'+kind+'"><img src="'+coins[kind].art+
    '" width="20" height="20" alt="'+coins[kind].name+'">'+fmt(amount)+'</span>';
  function head(title, stock, close) {
    return '<header class="skill-station-head"><h2 id="equipment-draw-title">'+title+'</h2>'+
      '<span class="gear-draw-wallet">'+coin("ticket",stock.tickets)+(stock.diamondOwned?coin("diamond",stock.diamonds):"")+'</span>'+
      (close?button(close[0],close[1],{disabled:sending && close[1]==="keep"}):"")+"</header>";
  }
  // What the next draw aims at, in words (the result screens draw again with it).
  function chosen() {
    const t=selection.type;
    return [parts[t], t==="weapon"?"종류 무작위":t==="outfit"?outfitName(selection.kind)+" · "+
      Game.outfit.elements[selection.element]+" "+modes[selection.mode]:"", roman(selection.base)].filter(Boolean).join(" · ");
  }
  // The price buttons: each draws what its quote says, in the one currency the quote chose (plan §5.3).
  // The refusal, and under it what the main guide still has to give, stand right above them.
  function foot(s, stock, more) {
    const quotes=stock.counts.map(count=>Game.equipmentDraw.quote(s,selection,count));
    host.drawQuotes=quotes;
    const refused=quotes.find(quote=>!quote.ok);
    const reason=notice || (!refused ? "" : refused!==quotes[0] && !refused.message.includes(refused.count+"회") ?
      refused.count+"회 · "+refused.message : refused.message);
    const due=Game.diamond.claimable(s).length, left=Game.diamond.remaining(s);
    const supply=[stock.diamondOwned && (left.count?"남은 가이드 보상 "+left.count+"개 · 다이아 "+fmt(left.diamond):"남은 가이드 보상 없음"),
      due && "받을 보상 "+due+(stock.diamondOwned?"":" · 모험의 가이드 카드에서 수령"),
      // Without a ticket: where the next one comes from (equipment-draw.js reward).
      stock.testFree ? "테스트 중 · 재화 없이 뽑습니다" : !stock.tickets && (stock.supplyOpen?"다음 뽑기권까지 "+fmt(stock.remaining)+"처치 · 새 스테이지 사냥에서":
        "뽑기권은 "+stock.supplyStage+"단계부터 새 스테이지 사냥에서 나옵니다")].filter(Boolean).join(" · ");
    // A rack without the empty slots: the way to make them stands beside the reason.
    const crowded=refused && refused.free<refused.count && reason.includes("보관함");
    return '<div class="gear-draw-foot"><div class="gear-draw-refusal"><p role="status" class="gear-draw-notice">'+escapeHtml(reason)+'</p>'+
      (crowded?button("장비 정리","salvage",{disabled:sending}):"")+'</div>'+
      '<p class="gear-draw-supply">'+escapeHtml(supply)+'</p><div class="gear-draw-pays">'+quotes.map(quote=>{
        const {currency,amount}=quote.cost, held=currency==="ticket"?stock.tickets:stock.diamonds;
        const pay=quote.ok?"ok":currency==="diamond" && !stock.diamondOpen?"closed":held<amount?"short":"blocked";
        return '<button type="button" class="primary gear-draw-pay" data-draw-act="draw" data-draw-count="'+quote.count+
          '" data-pay="'+pay+'"'+(sending || !quote.ok?" disabled":"")+'><b>'+quote.count+'회'+(more?" 더":"")+'</b>'+
          coin(currency,amount)+'</button>';
      }).join("")+'</div></div>';
  }
  function printResult(s, stock, entry) {
    const {item,type}=entry, diff=Game.compareGear(s,item,type);
    return head("뽑기 결과",stock,["보관","keep"])+'<div class="gear-draw-hero">'+picture(item)+
      '<strong>'+ItemDisplay.name(item)+'</strong><p>'+escapeHtml(Game.blades.itemRarity(item).name)+
      ' · '+ItemDisplay.meta(item)+'</p>'+
      '<p>장비 점수 '+fmt(diff.currentScore)+' → '+fmt(diff.score)+'</p>'+
      button("장비 비교","compare",{disabled:sending})+'</div>'+
      '<p class="gear-draw-target">'+escapeHtml(chosen())+'</p>'+foot(s,stock,true);
  }
  // One draw the automatic setting took apart: there is nothing to compare or keep, only what it paid.
  function printTaken(s, stock, draw) {
    return head("뽑기 결과",stock,["닫기","keep"])+'<div class="gear-draw-hero gear-draw-taken"><span aria-hidden="true">'+InventoryView.drawnArt(draw)+'</span>'+
      '<strong>'+escapeHtml(draw.salvaged.name)+'</strong><p>'+(draw.rarity==="magic"?"매직":"일반")+' · '+roman(draw.base)+'</p>'+
      '<p class="gear-draw-sum">자동 분해 → '+InventoryView.gainText(draw.salvaged)+'</p></div>'+
      '<p class="gear-draw-target">'+escapeHtml(chosen())+'</p>'+foot(s,stock,true);
  }
  // Ten results: the storage's own cells without their level and option lines, so only magic stands out.
  function printMany(s, stock, got) {
    const cells=InventoryView.drawTiles(s,shown.draws), taken=shown.draws.filter(draw=>draw.salvaged);
    const magic=got.filter(entry=>Game.blades.itemRarity(entry.item).key==="magic").length;
    const better=got.filter(entry=>{const diff=Game.compareGear(s,entry.item,entry.type);return diff.score>diff.currentScore;}).length;
    const sum=taken.length?"보관 "+got.length+" · 자동 분해 "+taken.length+" → 각성석 +"+Game.salvage.format(taken.reduce((n,draw)=>n+draw.salvaged.stones,0)):
      "매직 "+magic+" · 지금 것보다 점수가 높은 것 "+better;
    return head("뽑기 결과 · "+cells.length+"개",stock,[got.length?"보관":"닫기","keep"])+
      '<p class="gear-draw-sum">'+sum+'</p>'+
      '<p class="gear-draw-target">'+escapeHtml(chosen())+'</p>'+
      '<div class="gear-draw-grid"'+(fresh?" data-fresh":"")+'>'+cells.join("")+'</div>'+foot(s,stock,true);
  }
  function preview(target) {
    return {...selection,type:target==="armor"?"armor":undefined,kind:target==="outfit"?selection.kind:undefined,
      level:0,rank:1,itemLevel:1,grade:0,mods:[]};
  }
  // A weapon's kind is rolled, so its target shows every kind side by side.
  const aim = (target, item) => target!=="weapon" ? picture(item) : '<span class="gear-draw-kinds">'+
    Game.blades.weaponKinds.map(weaponKind=>picture({...item,weaponKind})).join("")+'</span>';
  const label = (target,item) => target==="weapon"?baseName(item.base)+" 무기":target==="outfit"?Game.outfit.name(item):Game.blades.name(item);
  function printDraw(s, stock) {
    const target=selection.type, item=preview(target);
    const offer=Game.equipmentDraw.quote(s,selection);
    const odds=offer.bases.map(({base,probability})=>roman(base)+" "+percent(probability)).join(" · ");
    const basePick=pick("목표 베이스","base",Array.from({length:stock.maxBase},(_,i)=>i+1),base=>roman(base)+" · "+baseName(base));
    const partPick=target==="outfit"?pick("원소 부위","kind",stock.outfitKinds,outfitName):"";
    const extra = target==="outfit" ? pick("원소","element",stock.elements,k=>Game.outfit.elements[k])+
      pick("효과","mode",stock.modes,k=>modes[k]) : "";
    return head("장비 뽑기",stock,["닫기","close"])+'<div class="gear-draw-hero">'+
      button("확률","odds",{corner:true})+button("연출 생략","skip",{corner:true,selected:!!prefs.drawSkip})+aim(target,item)+
      '<strong>목표 · '+escapeHtml(label(target,item))+'</strong><p>'+escapeHtml(odds)+'</p>'+
      '<p class="gear-draw-grades">'+grades.map(([name,rate])=>name+" "+rate+"%").join(" · ")+'</p></div>'+
      '<div class="gear-draw-types" aria-label="장비 부위">'+stock.types.map(k=>button(parts[k],"type",{value:k,selected:k===target})).join("")+'</div>'+
      '<div class="gear-draw-fields">'+partPick+basePick+extra+'</div>'+foot(s,stock,false);
  }
  // 확률: the whole table of the chosen target, opened from the picture's corner.
  function printOdds(s, stock) {
    const target=selection.type, offer=Game.equipmentDraw.quote(s,selection);
    const row=(name,rate)=>'<li><span>'+escapeHtml(name)+'</span><b>'+percent(rate)+'</b></li>';
    return head("확률",stock,["닫기","odds-close"])+'<div class="gear-draw-odds">'+
      '<strong>목표 · '+escapeHtml(label(target,preview(target)))+'</strong>'+
      '<h3>베이스</h3><ul>'+offer.bases.map(({base,probability})=>row(roman(base)+" · "+baseName(base),probability)).join("")+'</ul>'+
      (target==="weapon"?'<h3>무기 종류</h3><ul>'+stock.weaponKinds.map(kind=>row(weaponName(kind),100/stock.weaponKinds.length)).join("")+'</ul>':"")+
      '<h3>등급</h3><ul>'+grades.map(([name,rate])=>row(name,rate)).join("")+'</ul>'+
      '<p>고른 베이스가 80%, 열려 있는 이웃 베이스가 나머지 20%를 나눕니다. 이웃이 없으면 고른 베이스만 나옵니다.</p>'+
      '<p>10회는 같은 확률로 한 번씩 따로 굴립니다.</p>'+
      '<p>1회 값 · '+coins.ticket.name+' 1장'+(stock.diamondOwned?" 또는 "+coins.diamond.name+" "+fmt(stock.price)+
        ". 그 횟수를 뽑기권으로 다 낼 수 있으면 뽑기권, 아니면 다이아로 치릅니다.":"")+'</p></div>';
  }
  // The box of the adventure's finds (assets/treasure.png) and the level-up burst: no new picture (design §3.4).
  function printScene(stock) {
    return head("장비 뽑기",stock)+'<button type="button" class="gear-draw-scene" data-draw-act="open" data-scene="'+stage+'">'+
      '<i class="gear-draw-burst" aria-hidden="true"></i><i class="gear-draw-chest" aria-hidden="true"></i><span>눌러서 열기</span></button>';
  }
  function display(s) {
    if (!host) {
      host=document.createElement("section");
      host.className="skill-station equipment-draw-station";
      host.setAttribute("role","dialog");
      host.setAttribute("aria-modal","true");
      host.setAttribute("aria-labelledby","equipment-draw-title");
      // Anywhere on the scene opens the box at once.
      host.addEventListener("click",e=>{if (!e.target.closest("button")) advance();});
      document.body.append(host);
    }
    host.hidden=false;
    const scene=stage==="chest" || stage==="open";
    // A redraw in the middle of a scene would start its frames again.
    if (scene && host.dataset.stage===stage) return;
    const active=host.contains(document.activeElement)?document.activeElement:null;
    const stock=Game.equipmentDraw.status(s), rows=Game.forgeItems.list(s);
    const got=shown ? shown.draws.map(draw=>!draw.salvaged && rows.find(row=>row.id===draw.itemId)).filter(Boolean) : [];
    const taken=shown?.draws.find(draw=>draw.salvaged);
    if (shown && !got.length && !taken) shown=null;
    if (!stock.types.includes(selection.type)) selection.type="weapon";
    selection.base=Math.min(stock.maxBase,selection.base);
    host.dataset.stage=stage;
    host.innerHTML=scene?printScene(stock):stage==="odds"?printOdds(s,stock):
      !shown?printDraw(s,stock):shown.count>1?printMany(s,stock,got):taken?printTaken(s,stock,taken):printResult(s,stock,got[0]);
    fresh=false;
    if (active) focus(active.dataset.drawAct,active.dataset.drawType,active.dataset.drawField,active.dataset.drawId,active.dataset.drawCount);
  }
  function focus(action="",type="",field="",id="",count="") {
    const target=field ? '[data-draw-field="'+CSS.escape(field)+'"]' : action ? '[data-draw-act="'+CSS.escape(action)+'"]'+
      (type?'[data-draw-type="'+CSS.escape(type)+'"]':"")+(id?'[data-draw-id="'+CSS.escape(id)+'"]':"")+
      (count?'[data-draw-count="'+CSS.escape(count)+'"]':"") : "";
    (target && host?.querySelector(target+':not(:disabled)') ||
      host?.querySelector('[data-draw-act="close"],[data-draw-act="odds-close"],[data-draw-act="keep"],[data-draw-act="open"]'))?.focus({preventScroll:true});
  }
  function hide() {
    if (host) host.hidden=true;
    rest();
  }
  function saved() {
    if (!pending) return;
    shown=pending;
    pending=null;
  }
  // The box: it waits 0.6s for a press, opens in 0.54s, and the result follows. A press skips the step it is in.
  function advance() {
    if (stage==="chest") {
      clearTimeout(timer);
      stage="open";
      timer=setTimeout(advance,540);
    } else if (stage==="open") {
      rest();
      fresh=true;
    } else return;
    display(state);
    focus(stage?"open":shown?.count>1?"keep":"compare");
  }
  // 확률 closes back to the choice (Escape and the back key come here through ui.js dismissModal).
  function back() {
    if (stage!=="odds") return false;
    stage="";
    display(state);
    focus("odds");
    return true;
  }
  // A comparison opened from a result closes back to that result (ui.js dismissModal).
  const returning = key => resume?.key===key ? resume : null;
  const forget = () => { resume=null; };
  function restore(kept) {
    shown=kept.shown;
    selection=kept.selection;
    notice="";
    resume=null;
    rest();
  }
  function compare(entry) {
    const kept={key:route(entry),id:entry.id,shown,selection,origin:lastFocus};
    closeModal(false);
    resume=kept;
    if (current()!=="bag") {
      location.hash="#bag/gear";
      addEventListener("hashchange",()=>showModal(kept.key),{once:true});
    } else showModal(kept.key);
  }
  function press(b) {
    if (modal!=="equipmentDraw" || !host?.contains(b) || sending) return;
    const action=b.dataset.drawAct;
    if (action==="close") { closeModal(); return; }
    if (action==="open") { advance(); return; }
    if (action==="salvage") { closeModal(false); InventoryView.visitCleanup({}); return; }
    if (action==="odds") { stage="odds"; display(state); focus("odds-close"); return; }
    if (action==="odds-close") { back(); return; }
    if (action==="skip") {
      // A setting of this device, kept with the other screen preferences and never in the save.
      prefs.drawSkip=!prefs.drawSkip;
      try {localStorage.setItem(settingsKey,JSON.stringify(prefs));} catch {}
      display(state);
      return;
    }
    if (action==="type") {
      selection.type=b.dataset.drawType;
      notice="";
      display(state);
      return;
    }
    const count=Number(b.dataset.drawCount), quote=action==="draw" && host.drawQuotes?.find(offer=>offer.count===count);
    const id=action==="inspect"?b.dataset.drawId:shown?.draws[0].itemId, single=shown?.count===1;
    if (action==="draw" && !quote?.token) return;
    sending=true;
    const held=Array.from(host.querySelectorAll('[data-draw-act="draw"]:enabled,[data-draw-act="keep"],[data-draw-act="compare"]'));
    for (const node of held) node.disabled=true;
    return locked(()=>{
      if (modal!=="equipmentDraw") return;
      if (action==="draw") {
        const result=Game.perform(state,"equipmentDraw",{selection:quote.selection,token:quote.token,count});
        notice=result.ok?"":result.message;
        if (result.ok) {
          // The price, the gear and the save are settled before any scene plays (plan §5.4).
          pending={draws:result.draws.map(draw=>({...draw,kind:draw.type==="outfit"?quote.selection.kind:undefined})),count};
          try {save();} catch (error) {if (!store.pending) pending=null;throw error;}
        }
        sending=false;
        render();
        if (result.ok && shown && moving()) {
          stage="chest";
          timer=setTimeout(advance,600);
        }
        display(state);
        focus(stage?"open":!result.ok?"draw":count>1?"keep":"compare","","","",result.ok?"":String(count));
      } else if (action==="keep" || action==="compare" || action==="inspect") {
        const entry=Game.forgeItems.list(state).find(row=>row.id===id);
        // The draw guide ends on the one ticket draw it follows; other results have nothing to record.
        if (action!=="inspect" && single && Game.equipmentDraw.guide(state).id===id &&
            Game.perform(state,"equipmentDrawReview",{id}).ok) save();
        sending=false;
        if (action!=="keep" && entry) compare(entry);
        else {
          closeModal(false);
          // The storage's entry shows the tickets that are left (it stays without one).
          render();
          refreshGuide();
          document.querySelector('[data-open="equipmentDraw"]')?.focus();
        }
      }
    }).finally(()=>{
      sending=false;
      for (const node of held) if (node.isConnected) node.disabled=false;
    });
  }
  document.addEventListener("change",e=>{
    const field=e.target.dataset?.drawField;
    if (!field || modal!=="equipmentDraw" || !host?.contains(e.target) || sending) return;
    const value=e.target.value;
    selection[field]=field==="base"?Number(value):value;
    notice="";
    display(state);
  });
  return {enter,display,hide,press,focus,saved,back,returning,forget,restore,
    get host(){return host;},get visible(){return !!host && !host.hidden;}};
})();
