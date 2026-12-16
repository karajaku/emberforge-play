"use strict";

const EquipmentDrawView = (() => {
  const parts = {weapon:"무기",armor:"흉갑",outfit:"원소 장비"};
  const modes = {infuse:"깃든",expose:"침식"};
  let host = null, selection = null, receipt = "", pending = "", notice = "", sending = false;

  function enter(s) {
    const stock = Game.equipmentDraw.status(s);
    selection = {type:"weapon",base:stock.maxBase,weaponKind:stock.weaponKinds[0],
      kind:stock.outfitKinds[0],element:stock.elements[0],mode:stock.modes[0]};
    const guide = Game.equipmentDraw.guide?.(s);
    receipt = guide?.done ? "" : guide?.id || "";
    notice = "";
  }
  const roman = base => "베이스 " + ["","I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"][base];
  const baseName = base => Game.blades.bases[base].name.replace(/ 검신$/,"");
  const weaponName = key => Game.blades.weaponProfile({weaponKind:key}).name;
  const outfitName = key => Game.outfit.slots.find(slot=>slot.kind===key)?.name.replace(/ \d+$/,"") || key;
  const route = entry => entry.type==="outfit" ? "outfit:item:"+entry.id :
    "inventory-"+(entry.type==="chest"?"huntarmor-":"blade-")+entry.id;
  function picture(item) {
    if (item.kind && item.kind!=="armor") return OutfitView.art(item.kind);
    return '<canvas width="128" height="144" data-sprite="'+escapeHtml(BladeView.sprite(item))+'" aria-hidden="true"></canvas>';
  }
  function button(name, action, opt={}) {
    return '<button type="button" class="'+(opt.primary?"primary":"action")+'" data-draw-act="'+action+'"'+
      (opt.value?' data-draw-type="'+opt.value+'" aria-pressed="'+String(opt.selected)+'"':"")+
      (opt.disabled?" disabled":"")+'>'+escapeHtml(name)+'</button>';
  }
  function pick(name, key, entries, label) {
    return '<label>'+escapeHtml(name)+'<select data-draw-field="'+key+'">'+entries.map(value=>
      '<option value="'+escapeHtml(String(value))+'"'+(selection[key]===value?" selected":"")+'>'+
      escapeHtml(label(value))+'</option>').join("")+'</select></label>';
  }
  function head(title) {
    return '<header class="skill-station-head"><h2 id="equipment-draw-title">'+title+'</h2>'+button("닫기","close")+"</header>";
  }
  function printResult(s, entry) {
    const {item,type}=entry, diff=Game.compareGear(s,item,type);
    return head("뽑기 결과")+'<div class="gear-draw-hero">'+picture(item)+
      '<strong>'+ItemDisplay.name(item)+'</strong><p>'+escapeHtml(Game.blades.itemRarity(item).name)+
      ' · '+ItemDisplay.meta(item)+'</p>'+
      '<p>장비 점수 '+fmt(diff.currentScore)+' → '+fmt(diff.score)+'</p></div>'+
      '<p role="status" class="gear-draw-notice">'+escapeHtml(notice)+'</p>'+
      '<div class="gear-draw-acts">'+button("보관","keep",{disabled:sending})+
      button("장비 비교","compare",{primary:true,disabled:sending})+'</div>';
  }
  function printDraw(s, stock) {
    const target=stock.types.includes(selection.type)?selection.type:"weapon";
    selection.base=Math.min(stock.maxBase,selection.base);
    const offer=Game.equipmentDraw.quote(s,selection), preview={...selection,type:target==="armor"?"armor":undefined,
      kind:target==="outfit"?selection.kind:undefined,level:0,rank:1,itemLevel:1,grade:0,mods:[]};
    const label = target==="outfit"?Game.outfit.name(preview):Game.blades.name(preview);
    const odds=offer.bases.map(({base,probability})=>roman(base)+" "+probability+"%").join(" · ");
    const basePick=pick("목표 베이스","base",Array.from({length:stock.maxBase},(_,i)=>i+1),base=>roman(base)+" · "+baseName(base));
    const partPick=target==="weapon"?pick("무기 종류","weaponKind",stock.weaponKinds,weaponName):
      target==="outfit"?pick("원소 부위","kind",stock.outfitKinds,outfitName):"";
    const extra = target==="outfit" ? pick("원소","element",stock.elements,k=>Game.outfit.elements[k])+
      pick("효과","mode",stock.modes,k=>modes[k]) : "";
    host.drawQuote=offer;
    return head("장비 뽑기")+'<div class="gear-draw-hero">'+picture(preview)+
      '<strong>목표 · '+escapeHtml(label)+'</strong><p>'+escapeHtml(odds)+'</p></div>'+
      '<div class="gear-draw-types" aria-label="장비 부위">'+stock.types.map(k=>button(parts[k],"type",{value:k,selected:k===target})).join("")+'</div>'+
      '<div class="gear-draw-fields">'+partPick+basePick+extra+'</div>'+
      '<p class="gear-draw-cost">일반 80% · 매직 20%<br>장비 뽑기권 1장 · 보유 '+fmt(stock.tickets)+'장</p>'+
      '<p role="status" class="gear-draw-notice">'+escapeHtml(notice || offer.message || "")+'</p>'+
      button("뽑기","draw",{primary:true,disabled:sending || !offer.ok});
  }
  function display(s) {
    if (!host) {
      host=document.createElement("section");
      host.className="skill-station equipment-draw-station";
      host.setAttribute("role","dialog");
      host.setAttribute("aria-modal","true");
      host.setAttribute("aria-labelledby","equipment-draw-title");
      document.body.append(host);
    }
    host.hidden=false;
    const active=host.contains(document.activeElement)?document.activeElement:null;
    const stock=Game.equipmentDraw.status(s), entry=receipt && Game.forgeItems.list(s).find(row=>row.id===receipt);
    host.innerHTML=entry?printResult(s,entry):printDraw(s,stock);
    if (active) focus(active.dataset.drawAct,active.dataset.drawType,active.dataset.drawField);
  }
  function focus(action="close",type="",field="") {
    const target=field ? '[data-draw-field="'+CSS.escape(field)+'"]' : '[data-draw-act="'+CSS.escape(action)+'"]'+
      (type?'[data-draw-type="'+CSS.escape(type)+'"]':"");
    (host?.querySelector(target+':not(:disabled)') || host?.querySelector('[data-draw-act="close"]'))?.focus({preventScroll:true});
  }
  function hide() { if (host) host.hidden=true; }
  function saved() {
    if (!pending) return;
    receipt=pending;
    pending="";
  }
  function press(b) {
    if (modal!=="equipmentDraw" || !host?.contains(b) || sending) return;
    const action=b.dataset.drawAct;
    if (action==="close") { closeModal(); return; }
    if (action==="type") {
      selection.type=b.dataset.drawType;
      notice="";
      display(state);
      return;
    }
    const quote=host.drawQuote, id=receipt;
    if (action==="draw" && !quote?.token) return;
    sending=true;
    b.disabled=true;
    return locked(()=>{
      if (modal!=="equipmentDraw") return;
      if (action==="draw") {
        const result=Game.perform(state,"equipmentDraw",{selection:quote.selection,token:quote.token});
        notice=result.ok?"":result.message;
        if (result.ok) {
          pending=result.itemId;
          try {save();} catch (error) {if (!store.pending) pending="";throw error;}
        }
        sending=false;
        render();
        display(state);
        focus(receipt?"compare":"draw");
      } else if (action==="keep" || action==="compare") {
        const entry=Game.forgeItems.list(state).find(row=>row.id===id);
        const result=Game.perform(state,"equipmentDrawReview",{id});
        if (result.ok) save();
        closeModal(false);
        if (action==="compare" && entry) {
          if (current()!=="bag") {
            location.hash="#bag/gear";
            addEventListener("hashchange",()=>showModal(route(entry)),{once:true});
          } else showModal(route(entry));
        } else {
          refreshGuide();
          document.querySelector('[data-open="equipmentDraw"]')?.focus();
        }
      }
    }).finally(()=>{sending=false;b.disabled=false;});
  }
  document.addEventListener("change",e=>{
    const field=e.target.dataset?.drawField;
    if (!field || modal!=="equipmentDraw" || !host?.contains(e.target) || sending) return;
    const value=e.target.value;
    selection[field]=field==="base"?Number(value):value;
    notice="";
    display(state);
  });
  return {enter,display,hide,press,focus,saved,get host(){return host;},get visible(){return !!host && !host.hidden;}};
})();
