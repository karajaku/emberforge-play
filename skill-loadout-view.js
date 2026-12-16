"use strict";

const SkillLoadoutView = (() => {
  const art = '<img src="assets/first-forest/sword-icon.png" alt="">';
  const marks = id => art + (id === "sweep" ? art : "");
  const words = {sweep:"적이 둘 이상일 때 연속 공격", execute:"체력이 낮은 적에게 강한 공격"};
  let host, picked = "", merging = false, notice = "", sending = false, pending = null, guideMerge = "";

  function enter(id, allowDefer=false, previewMerge=false) {
    picked = Game.skillLoadout.skills[id] ? id : "";
    guideMerge = allowDefer ? picked : "";
    merging = previewMerge;
    notice = "";
  }
  function button(label, action, options = {}) {
    const {className="action", id="", off=false, selected} = options;
    return '<button type="button" class="'+className+'" data-skill-view="'+action+'"'+
      (id?' data-skill-id="'+id+'"':'')+(action==='defer'?' data-skill-act="skillGuideDefer"':'')+
      (selected===undefined?'':' aria-pressed="'+selected+'"')+(off?' disabled':'')+'>'+label+'</button>';
  }
  function symbol(id) {
    return '<span class="skill-emblem" data-skill-symbol="'+(id || "empty")+'" aria-hidden="true">'+(id?marks(id):'')+'</span>';
  }
  const stock = entry => entry.rank ? '여분 '+fmt(entry.copies)+'개'+(entry.copies===entry.limit?' · 한도':'') : '미보유 · '+fmt(entry.next)+'마리';
  function choice(entry, equipped) {
    const flags = [entry.id===picked?'선택':'', entry.id===equipped?'장착 중':''].filter(Boolean).join(' · ');
    const details = entry.rank ? entry.rank+'단계 · '+stock(entry) : stock(entry);
    return button(marks(entry.id)+'<span><b>'+escapeHtml(entry.name)+'</b><small>'+escapeHtml(details)+'</small>'+
      (flags?'<small class="skill-choice-state">'+flags+'</small>':'')+'</span>', 'pick',
      {className:'skill-select',id:entry.id,selected:entry.id===picked});
  }
  function display(s) {
    if(!host){
      host=document.createElement('section');
      host.className='skill-station';
      host.setAttribute('role','dialog');
      host.setAttribute('aria-modal','true');
      host.setAttribute('aria-labelledby','skill-station-title');
      document.body.append(host);
    }
    host.hidden=false;
    const {entries,equipped,revision}=Game.skillLoadout.view(s);
    const worn=entries.find(entry=>entry.id===equipped);
    if(!picked)picked=worn?.id || entries.find(entry=>entry.rank)?.id || entries[0].id;
    const choiceItem=entries.find(entry=>entry.id===picked);
    const canMerge=choiceItem.rank===1 && choiceItem.copies>0;
    if(!canMerge)merging=false;
    const equippedHere=equipped===picked;
    const hero=merging?'<div class="skill-twin">'+symbol(picked)+'<span>+</span>'+symbol(picked)+'</div><strong>'+
      escapeHtml(choiceItem.name)+' 1 → 2단계</strong><p>같은 기술 여분 1개 사용</p>':
      symbol(equipped)+'<strong>'+(worn?escapeHtml(worn.name)+' '+worn.rank+'단계':'빈 기술 슬롯')+'</strong><p>'+
      (worn?'현재 장착':'기존 검술 사용')+'</p>';
    const about=merging?'<p>기술 피해 10% 증가</p><p>여분 '+fmt(choiceItem.copies)+'개 → '+fmt(choiceItem.copies-1)+'개</p>':
      '<p>'+escapeHtml(words[picked])+'</p><p>'+(choiceItem.rank ? '장착 변경은 다음 전투부터 적용' :
        escapeHtml(choiceItem.source)+' · '+fmt(choiceItem.next)+'마리 남음')+'</p>';
    const canEquip=choiceItem.rank>0;
    const equip=equippedHere?button('해제','remove',{off:sending}):button(escapeHtml(choiceItem.name)+' 장착','equip',
      {className:canEquip?'primary':'action',off:!canEquip || sending});
    const defer=guideMerge===picked && !choiceItem.deferred && canMerge?button('여분 보관','defer',{off:sending}):'';
    const actions=(merging?button('취소','cancel')+button('합성','merge',{className:'primary',off:sending}):equip+
      (choiceItem.rank?button('여분 합성','preview',{off:!canMerge || sending}):''))+defer;
    const active=host.contains(document.activeElement)?document.activeElement:null;
    const focusKey=active?.dataset.skillView;
    const focusId=active?.dataset.skillId;
    const drawEntry = !merging && SkillDrawView.available(s) ? '<div class="skill-draw-entry">' +
      button("기술 뽑기","draw",{off:sending}) + '</div>' : "";
    host.dataset.revision=revision;
    host.innerHTML='<header class="skill-station-head"><h2 id="skill-station-title">전투 기술</h2>'+button('기존 검술','legacy')+
      button('닫기','close')+'</header>'+drawEntry+'<div class="skill-hero">'+hero+'</div><div class="skill-choices">'+
      entries.map(entry=>choice(entry,equipped)).join('')+'</div><div class="skill-quote">'+about+'</div>'+
      '<p class="skill-feedback" role="status" tabindex="-1">'+escapeHtml(notice)+'</p><div class="skill-acts">'+actions+'</div>';
    if(focusKey)focus(focusKey,focusId);
  }
  function focus(action="close", id="") {
    const match=host?.querySelector('[data-skill-view="'+CSS.escape(action)+'"]'+(id?'[data-skill-id="'+CSS.escape(id)+'"]':'')+':not(:disabled)');
    (match || host?.querySelector('[data-skill-view="close"]'))?.focus({preventScroll:true});
  }
  function saved() {
    if(!pending)return;
    notice=pending.message;
    merging=false;
    pending=null;
  }
  function hide() { if(host)host.hidden=true; }
  async function press(b) {
    if(modal!=="skillLoadout" || !host?.contains(b) || sending)return;
    const action=b.dataset.skillView;
    if(action==="close"){closeModal();return;}
    if(action==="legacy"){openSkillLegacy(b);return;}
    if(action==="draw"){showModal("skillDraw",b);return;}
    if(action==="pick" || action==="preview" || action==="cancel"){
      if(action==="pick")picked=b.dataset.skillId;
      merging=action==="preview";
      notice="";
      display(state);
      if(action!=="pick")focus(merging?"cancel":"preview");
      return;
    }
    const revision=Number(host.dataset.revision), id=action==="remove"?null:picked;
    const operation=action==="defer"?"skillGuideDefer":action==="merge"?"skillMerge":"skillEquip";
    sending=true;
    b.disabled=true;
    try {
      await locked(()=>{
        if(modal!=="skillLoadout")return;
        const result=Game.perform(state,operation,{id,revision});
        if(result.ok){
          pending={message:operation==="skillEquip"?'다음 전투 적용 · '+(id?Game.skillLoadout.skills[id].name:'기존 검술'):result.message};
          try {save();} catch(error) {if(!store.pending)pending=null;throw error;}
        } else notice=result.message;
        sending=false;
        render();
        display(state);
        host.querySelector('.skill-feedback').focus({preventScroll:true});
      });
    } finally {
      sending=false;
      b.disabled=false;
    }
  }
  return {enter,display,hide,focus,press,saved,symbol,get host(){return host;},get visible(){return !!host && !host.hidden;}};
})();
