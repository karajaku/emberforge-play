"use strict";

const FirstForestSession = (() => {
  let timer = null, startedAt = 0, deadline = 0, generation = 0, strike = null, audioUnlocked = false;
  const timingKey = "emberforge.firstForestTiming.v1";
  function isLocal() { return ["localhost","127.0.0.1","[::1]"].includes(location.hostname); }
  function stopClock(){
    clearTimeout(timer);timer=null;deadline=0;startedAt=0;generation++;
  }
  function paint(){
    const root=document.getElementById("firstForestRoot");
    if(root&&!root.hidden&&state?.firstForest){
      syncMusic();
      const vm=FirstForest.model(state,strike,prefs.sound,motionEnabled());
      vm.marchAt=startedAt;
      vm.marchWindow=!document.hidden&&!storageError&&!vm.boss&&deadline?vm.wait:0;
      FirstForestView.render(root,vm,send);
    }
  }
  function effects(result){
    if(result.strike)strike=result.strike;
    if(!document.hidden&&prefs.sound&&audioUnlocked){
      const f=state.firstForest, hit=result.strike;
      const victory=hit?.kind==="boss"&&hit.hits.some(h=>h.killed);
      const swing=hit&&f.worn.weapon==="woodSword"&&f.screen==="forest"&&
        (!f.notices?.length||victory)&&motionEnabled();
      const delay=swing?HuntFP.swingDuration*HuntFP.swingContact/1000:0;
      if(result.sound)GameSound.play(result.sound,delay);
      if(result.rewardSound)GameSound.play(result.rewardSound,delay+.08,true);
    }
  }
  // The legacy loop remains idle. Its save lock also serializes first-forest inputs and strikes.
  function transaction(fn){
    return locked(()=>{
      if(storageError||!state?.firstForest||restarting)return;
      store.check();fn();
    },true);
  }
  function schedule(){
    stopClock();if(document.hidden||storageError||!state?.firstForest){paint();return;}
    const token=generation,delay=state.firstForest.wait;
    startedAt=performance.now();
    deadline=startedAt+delay;
    timer=setTimeout(()=>transaction(()=>{
      if(token!==generation||document.hidden)return;
      const result=FirstForest.hit(state,delay);
      state.firstForest.wait=FirstForest.period;
      save();strike=null;effects(result);schedule();
    }),delay);
    paint();
  }
  function remaining(){
    return deadline?Math.max(0,Math.min(FirstForest.period,Math.ceil(deadline-performance.now()))):state.firstForest.wait;
  }
  function applyWait(wait){
    const f=state.firstForest;
    if(wait===f.wait)return false;
    if(!f.boss)FirstForest.advanceApproach(state,f.wait-wait);
    f.wait=wait;
    return true;
  }
  // The browser may leave before the locked save finishes. This same-tab record
  // can restore timing only for the exact committed revision it observed.
  function rememberTiming(wait){
    const {generation,revision}=state._save;
    try {sessionStorage.setItem(timingKey,JSON.stringify({generation,revision,wait}));} catch {}
  }
  function restoreTiming(){
    let timing;
    try {
      timing=JSON.parse(sessionStorage.getItem(timingKey));
      sessionStorage.removeItem(timingKey);
    } catch {}
    const {generation,revision}=state._save;
    if(timing?.generation!==generation||timing.revision!==revision||
       !Number.isInteger(timing.wait)||timing.wait<0||timing.wait>state.firstForest.wait)return;
    if(applyWait(timing.wait))save();
  }
  function send(key,arg){
    if(storageError||document.hidden)return;
    if(prefs.sound||key==="sound"){GameSound.unlock();audioUnlocked=true;}
    if(key==="sound"){
      prefs.sound=!prefs.sound;if(!prefs.sound)GameSound.stop();
      try{localStorage.setItem(settingsKey,JSON.stringify(prefs));}catch{}
      paint();return;
    }
    transaction(()=>{
      if(document.hidden)return;
      const previous=state.firstForest.wait,walking=!state.firstForest.boss,wait=remaining();
      const result=FirstForest.act(state,key,arg);if(!result)return;
      if(walking)FirstForest.advanceApproach(state,previous-wait);
      if(key!=="boss")state.firstForest.wait=wait;
      if(Game.firstJourney.canJoin(state)){
        resumeSaved();
        return;
      }
      save();effects(result);schedule();
    });
  }
  function mount(){
    restoreTiming();
    let root=document.getElementById("firstForestRoot");
    if(!root){root=document.createElement("main");root.id="firstForestRoot";document.body.append(root);}
    root.hidden=false;root.inert=false;strike=null;schedule();
  }
  function suspend(){
    if(!state?.firstForest||!deadline)return;
    const wait=remaining();
    rememberTiming(wait);stopClock();strike=null;GameSound.stop();
    transaction(()=>{
      if(applyWait(wait))save();
      paint();
    });
  }
  function wake(){
    if(state?.firstForest&&!document.hidden&&!storageError&&!deadline)
      transaction(()=>{if(!deadline)schedule();});
  }
  function unmount(){
    stopClock();strike=null;
    const root=document.getElementById("firstForestRoot");if(root)root.hidden=true;
    document.body.classList.remove("first-forest-active");
  }
  document.addEventListener("visibilitychange",()=>document.hidden?suspend():wake());
  window.addEventListener("pagehide",suspend);window.addEventListener("pageshow",wake);
  return {mount,unmount,isLocal,stopClock,paint};
})();
