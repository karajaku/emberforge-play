/* A single first-person forest route. Its clock runs only while this scene is visible. */
const HuntingMapView = (() => {
  let tier = 0, legacy = false, panel = '', playing = false, liveId = '', busy = false, stamp = 0, generation = 0;
  let oldBoxes = new Map();
  const grades = {normal:'일반',magic:'매직',rare:'희귀',unique:'유니크',boss:'보스'};
  const units = {ore:'광석',fiber:'섬유',shards:'파편',seals:'인장'};
  const html = value => escapeHtml(String(value ?? ''));
  const time = ms => { const sec = Math.floor((ms || 0)/1000); return Math.floor(sec/60)+'분 '+String(sec%60).padStart(2,'0')+'초'; };
  const btn = (key, label, primary = false, disabled = false) => '<button data-map-action="'+key+'"'+(primary?' class="hm-primary"':'')+(disabled?' disabled':'')+'>'+label+'</button>';
  // Only a successful save command publishes pickups. Repainting and restoring a save never enqueue them.
  const pickups = [];
  let pickupTimer;
  const lifetime = 1450;
  const pickupSlot = () => '<div class="hunt-pickup-slot" data-hunt-pickups role="status" aria-live="polite" aria-atomic="true"></div>';
  const outfitKinds = new Set(['helm','shoulder','armor','legs','gloves','neck','ring','cloak']);
  const materials = {ore:'gem',fiber:'trees',shards:'sparkles',seal:'crown',ascensionSeal:'crown',proof:'crown',spirit:'shield',smith:'hammer',god:'star',charm:'shield'};
  function pickupArt(item) {
    const key=item.icon||item.type;
    if(item.type==='ember') return EmberView.art(item.n,26);
    if(item.type==='outfit' && outfitKinds.has(item.kind)) return OutfitView.art(item.kind);
    if(item.type==='gear' && outfitKinds.has(key)) return OutfitView.art(key);
    const weapon=String(key).match(/^(?:assets\/hunt\/fp-)?(blade(?:[123]|-(?:axe|mace|dagger|sword))?|cuirass)(?:\.webp)?$/);
    const sprite=weapon?weapon[1].replace('blade-sword','blade'):item.type==='armor'?'cuirass':item.type==='weapon'?'blade':null;
    if(sprite)return '<span class="gear-portrait" aria-hidden="true" style="background-image:url(assets/'+sprite+'-sheet.png)"></span>';
    if(materials[key])return icon(materials[key]);
    return controlArt('bag');
  }
  function paintPickups() {
    clearTimeout(pickupTimer);
    const now=performance.now();
    while(pickups.length && pickups[0].until<=now) pickups.shift();
    const slot=document.querySelector('[data-hunt-pickups]');
    if(slot) {
      const grouped=new Map();
      for(const {item} of pickups){
        const key=[item.type,item.icon,item.n,item.name,item.rarity].join('/');
        const prior=grouped.get(key);
        if(prior)prior.count+=item.count||1;else grouped.set(key,{...item,count:item.count||1});
      }
      const priority=item=>['gear','weapon','armor','outfit','ember'].includes(item.type)
        ? 10+({magic:1,rare:2,unique:3,exotic:3}[item.rarity]||0) : 0;
      const recent=[...grouped.values()].reverse().sort((a,b)=>priority(b)-priority(a)).slice(0,3);
      const overflow=grouped.size-recent.length;
      const key=recent.map(item=>[item.name,item.count,item.icon].join(':')).join('/')+'+'+overflow;
      if(key!==slot.dataset.sequence) {
        slot.dataset.sequence=key;
        slot.innerHTML=recent.map(item=>'<span class="hunt-pickup" data-pickup="'+html(item.type)+'" data-rarity="'+html(item.rarity)+'" role="img" aria-label="'+html(item.name)+' '+html(item.count||1)+'개 획득">'+pickupArt(item)+
          ((item.count||1)>1?'<b aria-hidden="true">×'+html(item.count)+'</b>':'')+'</span>').join('')+
          (overflow?'<small>+'+overflow+'</small>':'');
      }
    }
    if(pickups.length) pickupTimer=setTimeout(paintPickups,Math.max(1,pickups[0].until-now+1));
  }
  function receiveLoot(items) {
    if(!items?.length || document.hidden || current()!=='forest' || phonePage()!=='hunt') return;
    const until=performance.now()+lifetime;
    for(const item of items)if(item.count>0)pickups.push({item,until});
    paintPickups();
  }
  function clearPickups(){pickups.length=0;paintPickups();}
  // Signals live only in this tab. The save commits the entire batch first; a repaint
  // can then restore the remainder of a lunge without replaying its sound or starting a new hit.
  const signals = [];
  let signalTimer, signalMapId;
  const visibleFor = 900, lungeFor = 300;
  function clearHits(){
    signals.length=0;signalMapId=null;clearTimeout(signalTimer);
    document.querySelectorAll('[data-map-signals],.hm-attacker-cue').forEach(el=>el.replaceChildren());
  }
  function receiveHits(id,hits){
    if(!allowed() || (Game.mapStatus(state).run?.id ?? Game.mapStatus(state).last?.id)!==id)return;
    if(signalMapId!==id)clearHits();
    signalMapId=id;
    // If a delayed save made two ticks return close together, the later tick follows
    // the earlier batch's last scheduled strike (including simultaneous hits).
    const start=Math.max(performance.now(),signals.at(-1)?.start || 0),first=hits[0].at;
    for(const h of hits){
      const key=[id,h.at,h.side,h.enemyId].join(':');
      if(!signals.some(c=>c.key===key))signals.push({key,hit:h,start:start+h.at-first,sounded:false});
    }
  }
  function resultLabel(h){
    if(h.result==='miss')return '빗나감';
    if(h.result==='blocked')return (h.side==='enemy'?'방어':'막힘')+(h.damage?' −'+h.damage:'');
    const critical=h.critical || h.result==='critical';
    if(!h.damage)return (critical?'치명':'명중')+' · 피해 0';
    return (critical?'치명 ':'')+'−'+h.damage;
  }
  function restartPhase(element,klass,cue,age){
    if(!element || age>=lungeFor || element.dataset.mapMotion===cue.key)return;
    element.dataset.mapMotion=cue.key;
    element.style.animationDelay='-'+Math.floor(age)+'ms';element.classList.add(klass);
  }
  function paintHits(){
    clearTimeout(signalTimer);
    const now=performance.now(), scene=document.querySelector('.hunt-map');
    for(let i=signals.length-1;i>=0;i--)if(now-signals[i].start>=visibleFor)signals.splice(i,1);
    if(!scene || modal || panel || document.hidden){clearHits();return;}
    const m=Game.mapStatus(state);
    if(signalMapId && signalMapId!==(m.run?.id ?? m.last?.id)){clearHits();return;}
    const incoming=[],outgoing=[],badges=new Map(),boundary=[];
    for(const c of signals){
      const age=now-c.start;
      if(age<0){boundary.push(-age);continue;}
      const h=c.hit,enemy=h.side==='enemy',unit=scene.querySelector('[data-unit="'+CSS.escape(String(h.enemyId))+'"]');
      const skill=DiceCombat.enemySkills[h.skill]?.name || '공격';
      if(!c.sounded){
        c.sounded=true;
        if(prefs.sound && !h.secondary)GameSound.play(h.result==='blocked'?'block':'slash',0,true);
      }
      if(motionEnabled()){
        if(enemy){
          restartPhase(unit?.querySelector('img,canvas'),'hm-lunge',c,age);
          if(h.damage)restartPhase(scene.querySelector('.hm-player'),'hm-foe-hit',c,age);
        }else{
          if(!h.secondary){
            const weapon=scene.querySelector('.hm-weapon');
            if(weapon && age<lungeFor){
              weapon.dataset.strike=Number.isInteger(h.cell)&&h.skill==='strike'?weapon.dataset.kind:'';
              restartPhase(weapon,'hm-swing',c,age);
            }
          }
          if(h.damage)restartPhase(unit,'hm-foe-hit',c,age);
        }
      }
      const label=resultLabel(h);
      if(enemy){
        if(unit)badges.set(unit.dataset.unit,skill);
        incoming.push('<span data-attack-from="'+html(h.enemyId)+'" data-hit-at="'+h.at+'">'+html(h.enemyName)+' · '+html(skill)+' <b>'+html(label)+'</b></span>');
      }else if(scene.querySelector('.hm-pack')){
        if(Number.isInteger(h.cell)){
          const [x,y,,height]=cellPose(h.cell,unit?.dataset.boss==='true');
          outgoing.push('<b data-hit-at="'+h.at+'" data-hit-cell="'+h.cell+'" data-hit-unit="'+html(h.enemyId)+'" data-secondary="'+!!h.secondary+'" style="left:'+x+'%;bottom:'+(y+height*.42)+'%" aria-label="'+html(h.enemyName+' '+label)+'">'+html(label)+(h.defeated?'<small>격파</small>':'')+'</b>');
        }else outgoing.push('<b data-hit-at="'+h.at+'">'+html(label)+'</b>');
      }
      boundary.push(visibleFor-age);
    }
    scene.querySelectorAll('.hm-attacker-cue').forEach(el=>{el.textContent=badges.get(el.parentElement.dataset.unit)||'';});
    for(const [name,rows] of [['player',incoming],['enemy',outgoing]]){
      const host=scene.querySelector('[data-map-signals="'+name+'"]');
      if(host){const markup=rows.join('');if(host.innerHTML!==markup)host.innerHTML=markup;}
    }
    if(boundary.length)signalTimer=setTimeout(paintHits,Math.max(1,Math.ceil(Math.min(...boundary))));
  }
  function pause(keepHits=false) { playing=false;liveId='';generation++;if(!keepHits)clearHits(); }
  function play(id) { playing=true;liveId=id;stamp=performance.now();generation++; }
  function legacyHeld(s) {
    return !!(s.hunt || s.artisanCache?.status==='pending' || s.chests?.some(c=>c.source==='forest' && c.id===s.lastHunt?.chestId));
  }
  function usesLegacy(s) { return legacyHeld(s) || legacy && !Game.mapStatus(s).run || HuntWatch.active; }
  function legacyLink(s) { return legacyHeld(s)||HuntWatch.active?'':btn('maps','지도 사냥으로'); }
  const allowed = () => ready && !storageError && !restarting && !document.hidden && current()==='forest' && phonePage()==='hunt' && !modal && !panel;
  function limits(m) {return Math.max(1,m.highest+(m.tickets>0?1:0));}
  function selection(m) {
    tier = Math.min(limits(m),Math.max(1,tier || m.last?.tier || m.highest || 1));
    return tier;
  }
  const meter=(cur,max)=>'<span class="hm-meter"><i style="width:'+Math.min(100,Math.max(0,100*cur/Math.max(1,max)))+'%"></i></span>';
  function preview(s, m, selected) {
    const p=Game.mapRules.preview(selected),base=Game.mapRules.preview(1);
    const hero=m.run?.hero || Game.mapSnapshot(s);
    const f=n=>Number(n.toFixed(3))+'%';
    return '<p>'+selected+'단계 · '+(selected===1 || selected<=m.highest?'지도 없이 입장':'도전 지도 1장 사용')+' · 식량 1</p><p>최고 완주 '+m.highest+'단계 · '+(m.highest+1)+'단계 지도 '+m.tickets+'장</p>'+
      '<p>출발 장비 기본 평타 '+HuntStrikes.interval(hero.intervalMs)+'</p>'+
      '<p>지도 효과 '+p.effects.length+'개</p><ul>'+p.effects.map(e=>'<li>'+html(e.label)+'</li>').join('')+'</ul>'+
      '<p>처치당 장비 획득 확률</p><ul>'+Object.entries(p.odds).map(([id,o])=>'<li>'+html(grades[id] || id)+' · 희귀 이상 '+(p.effects.length?f(base.odds[id].rarePlus)+' → ':'')+f(o.rarePlus)+' · 유니크 '+(p.effects.length?f(base.odds[id].unique)+' → ':'')+f(o.unique)+'</li>').join('')+'</ul>';
  }
  function details(s,m) {
    const n=selection(m), max=limits(m);
    return '<section class="hm-details"><h2>사냥 지도 선택</h2><label>이끼숲 단계 <input type="number" data-map-tier min="1" max="'+max+'" value="'+n+'"></label><div class="hm-actions">'+btn('down','이전',false,n<=1)+btn('up','다음',false,n>=max)+'</div>'+preview(s,m,n)+btn('close','선택 완료',true)+ '</section>';
  }
  function picture(e) {
    const kind=e.kind;
    if(['boar','golem'].includes(kind)) return '<canvas aria-hidden="true" width="144" height="144" data-sprite="'+kind+'"></canvas>';
    const boss=String(kind).replace(/^boss-/,'');
    const file=['alpha','elder','wyrm','tusk'].includes(boss)?'boss-'+boss:['wolf','tree','goblin','moth'].includes(kind)?kind:e.grade==='boss'?'boss-elder':'tree';
    return '<img alt="" src="assets/hunt/'+file+'.webp">';
  }
  const slots=[[49,15,48,60],[20,27,34,51],[77,25,36,52],[34,42,27,39],[63,45,27,38],[11,48,22,31],[88,48,22,31],[51,55,22,31]];
  // From front to back the lanes converge toward the clearing's vanishing point.
  function cellPose(cell,boss=false){
    if(boss)return [50,12,73,67];
    const row=Math.floor(cell/3),column=cell%3-1;
    return [50+column*[32,28,23][row],[3,30,52][row],[39,30,23][row],[44,34,25][row]];
  }
  function combat(s,r) {
    const formed=r.version===2;
    const targetId=Game.mapRules.formation(r).targetId;
    const target=r.enemies.find(e=>e.id===targetId) || r.enemies.find(e=>e.front);
    const threats=r.enemies.filter(e=>e.id!==target?.id&&e.front);
    const scene=document.querySelector('.hm-scene');
    oldBoxes=scene?new Map([...scene.querySelectorAll('[data-unit]')].map(el=>[el.dataset.unit,el.getBoundingClientRect()])):new Map();
    const mobs=r.enemies.map((e,i)=>{
      const [x,y,w,h]=formed?cellPose(e.cell,e.grade==='boss'):slots[i];
      const advance=formed||e.front?0:Math.min(6,Math.max(0,(e.readyAt-r.elapsed)/650));
      const depth=formed?12-Math.floor(e.cell/3)*3:12-i;
      const cell=formed?' data-cell="'+e.cell+'" data-boss="'+(e.grade==='boss')+'" data-primary="'+(e.id===targetId)+'"':'';
      return '<div class="hm-mob" data-unit="'+html(e.id)+'"'+cell+' data-front="'+(!!e.front)+'" style="--x:'+x+'%;--y:'+(y+advance)+'%;--w:'+(w-advance)+'%;--h:'+(h-advance)+'%;z-index:'+depth+'">'+picture(e)+'<small class="hm-attacker-cue"></small></div>';
    }).join('');
    const original=Game.blades.state(s).items.find(item=>item.id===r.hero.bladeId) || Game.blades.current(s);
    const art=BladeView.sprite({...original,weaponKind:r.hero.kind});
    return '<div class="hm-pack"'+(formed?' data-formation="2"':'')+'>'+mobs+'</div>'+(target?'<div class="hm-target"><b>'+html(target.name)+'</b> · '+html(grades[target.grade])+' Lv.'+r.tier+meter(target.hp,target.maxHp)+'<small>'+Math.ceil(target.hp)+' / '+Math.ceil(target.maxHp)+(!targetId?' · 접근 중':target.front?' · '+html(DiceCombat.enemySkills[target.skill]?.name || '기술')+' '+target.skillIn+'번 뒤':'')+threats.map(e=>'<br>'+html(e.name)+' · '+Math.max(0,Math.ceil((e.nextAttack-r.elapsed)/1000))+'초 뒤 공격').join('')+'</small></div>':'')+
      '<img class="hm-weapon" data-kind="'+html(r.hero.kind)+'" alt="" src="'+HuntFP.art(art)+'"><div class="hm-outgoing'+(formed?' hm-cell-hits':'')+'" data-map-signals="enemy"></div>';
  }
  function receipt(last,m) {
    if(!last)return '';
    return '<div class="hm-stage hm-trophy"><h3>'+last.tier+'단계 '+(last.won?'완주':last.retreated?'철수':'패배')+'</h3><b>'+time(last.elapsed)+'</b>'+
      (last.previousBest?'<small>이전 최고 '+time(last.previousBest)+'</small>':'')+
      (last.won&&last.tier===m.highest?'<small>'+m.highest+'단계 지도 없이 입장 · '+(m.highest+1)+'단계 지도 +1</small>':'')+
      (last.won?'<small>+'+fmt(last.gold)+' G · 장비 '+last.gear.length+'개</small>'+btn('loot','전리품 보기'):'<small>지도 진행 종료 · 주운 전리품 보관</small>'+((last.gear?.length || last.overflow?.length)?btn('loot','전리품 보기'):''))+'</div>';
  }
  function loot(last) {
    return '<div class="hm-details"><h2>'+(last.won?'완주 전리품':'획득한 전리품')+'</h2>'+(last.won?'<p>'+fmt(last.gold)+' G</p>':'')+'<ul>'+[
      ...last.gear,...(last.bossProof?[last.bossProof]:[]),...Object.entries(units).filter(([k])=>last[k]).map(([k,v])=>v+' '+last[k]),
      ...(last.embers||[]).map(n=>'불씨 '+n+'등급'),...(last.charms||[]).map((n,i)=>n?'가호 '+(i+1)+'등급 ×'+n:'').filter(Boolean),...(last.overflow||[])
    ].map(t=>'<li>'+html(t)+'</li>').join('')+'</ul>'+btn('close','돌아가기')+'</div>';
  }
  function view(s) {
    const m=Game.mapStatus(s),r=m.run,n=r?r.tier:selection(m);
    if(playing && (!r||r.id!==liveId))pause(!r);
    const bossCount=r?.bossWins || 0;
    const event=r?.event;
    const supply=event==='food'?Math.min(r.maxHp-r.hp,Math.round(r.maxHp*.18*(Game.mapRules.preview(n).effects.some(e=>e.key==='wither')?.82:1))):0;
    const scene=r ? event?'<div class="hm-stage"><img alt="" src="assets/hunt/exploration-'+(event==='food'?'supply':'chest-closed')+'.png"><h3>'+(event==='food'?'보급 발견':'상자 발견')+'</h3><p>'+(event==='food'?'체력 +'+supply+(Game.mapFoodAvailable(s)?' · 식량 +1':''):fmt(Math.max(1,Math.round(Game.bladePrizeGold(n)*.25)))+' G')+'</p></div>':combat(s,r)
      : m.last?receipt(m.last,m):'<div class="hm-stage"><img alt="" src="assets/hunt/boss-elder.webp"><h3>이끼숲 초입</h3><p>중간보스 둘 · 최종보스 하나</p></div>';
    const overlay=panel==='select'?details(s,m):panel==='loot'&&m.last?loot(m.last):panel==='effects'?'<div class="hm-details"><h2>지도 효과</h2>'+preview(s,m,n)+btn('close','돌아가기')+'</div>':panel==='boss'?'<div class="hm-details"><h2>재도전할 우두머리</h2><p>일반 둘과 선택한 보스 · 식량 1</p>'+[45,50,55,60].map((rank,i)=>btn('boss-'+i,html(Game.trail.enemy(rank,Game.trail.region(rank).boss).name))).join('')+btn('close','닫기')+'</div>':panel==='retreat'?'<div class="hm-details"><h2>지도를 포기할까요?</h2><p>이번 지도와 완주 보상을 포기합니다. 이미 주운 전리품은 보관합니다.</p>'+btn('close','계속 도전',true)+btn('confirm-retreat','지도 포기')+'</div>':'';
    const active=r && playing && liveId===r.id;
    const entry=n===1||n<=m.highest?'지도 없이':'지도 1장';
    return '<section class="hunt-map"><header class="hm-heading"><h2>'+n+'단계 · 땅의 이끼숲</h2><small>'+(r?'처치 '+r.kills+' / 60 · 보스 '+bossCount+' / 3 · '+time(r.elapsed):'최고 완주 '+m.highest+'단계 · '+(m.best[n]?'최고 기록 '+time(m.best[n]):'첫 기록 도전'))+'</small></header>'+
      '<div class="hm-tools">'+btn(r?'effects':'select',r?'지도 효과':'지도 선택')+(r?btn('retreat','지도 포기'):Game.blades.state(s).cleared>=60?btn('legacy','우두머리 재도전'):'')+'</div>'+
      '<div class="hm-scene">'+scene+'</div><div class="hm-status-line"><div class="hm-incoming" data-map-signals="player"></div>'+(r?'<div class="hm-player">내 체력 '+Math.ceil(r.hp)+' / '+Math.ceil(r.maxHp)+meter(r.hp,r.maxHp)+'<small>'+html(({heavy:'일격',counter:'반격',wound:'파열'})[r.hero.skill] || '공격')+' · '+Math.max(0,Math.ceil(((r.skillReady[r.hero.skill==='counter'?'counter':'heavyStrike']||r.nextPlayerAt)-r.elapsed)/1000))+'초 뒤</small></div>':'')+
      pickupSlot()+'</div><footer class="hm-footer">'+(!r?'<small>'+entry+' · 식량 1 · 효과 '+Game.mapRules.preview(n).effects.length+'개</small>':'')+
      '<div class="hm-actions">'+(!event?go('forest/field',icon('hand-coins')+'배치 수익','hm-side'):'')+(r?(event&&active?btn('pass','지나가기')+btn('take',event==='food'?'보급 받기':'상자 열기',true):btn(active?'pause':'resume',active?'잠시 멈춤':'사냥 재개',true)):
        btn('start',controlArt('hunt')+n+'단계 입장',true))+(!event?go('world/map',controlArt('compass')+'모험 지도','hm-side'):'')+'</div></footer>'+overlay+'</section>';
  }
  function afterRender() {
    paintPickups();
    const scene=document.querySelector('.hunt-map');
    if(scene && playing && motionEnabled()){
      scene.querySelectorAll('[data-unit]').forEach(el=>{
        const now=el.getBoundingClientRect(),prior=oldBoxes.get(el.dataset.unit);
        const dx=prior?prior.x-now.x:0,dy=prior?prior.y-now.y:-14,scale=prior?prior.width/now.width:.7;
        if(Math.abs(dx)+Math.abs(dy)>2)el.animate([{translate:dx+'px '+dy+'px',scale},{translate:'0 0',scale:1}],{duration:280,easing:'ease-out'});
      });
    }
    oldBoxes.clear();
    paintHits();
  }
  async function tick() {
    if(!playing ||busy)return;
    const r=Game.mapStatus(state).run;
    if(!allowed()||!r||r.id!==liveId){pause();return;}
    const token=generation,now=performance.now(),ms=Math.min(1000,Math.max(0,Math.round(now-stamp)));
    if(!ms)return;stamp=now;busy=true;
    try {await act('mapStep',{id:r.id,elapsed:r.elapsed,ms},undefined,()=>allowed()&&generation===token?'mapStep':null);}
    finally {busy=false;}
  }
  setInterval(tick,450);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clearPickups();if(playing){pause();render();}}});
  window.addEventListener('pagehide',()=>{clearPickups();pause();});
  window.addEventListener('hashchange',()=>{if(current()!=='forest'||phonePage()!=='hunt'){clearPickups();pause();panel='';legacy=false;}});
  document.addEventListener('change',e=>{
    if(!e.target.matches('[data-map-tier]'))return;
    tier=Math.min(limits(Game.mapStatus(state)),Math.max(1,Math.trunc(Number(e.target.value)||1)));render();
  });
  document.addEventListener('click',async e=>{
    const action=e.target.closest('[data-map-action]')?.dataset.mapAction;
    if(!action || !ready || storageError)return;
    const m=Game.mapStatus(state),r=m.run;
    if(/^boss-[0-3]$/.test(action) && !r && Game.blades.state(state).cleared>=60){
      await act('bladeMaster',Number(action.slice(-1)));HuntWatch.selectMaster();legacy=true;panel='';render();return;
    }
    switch(action){
      case 'maps': legacy=false;panel='';render();return;
      case 'legacy': if(!r && Game.blades.state(state).cleared>=60){panel='boss';render();}return;
      case 'select':case 'effects':case 'retreat':case 'loot':pause();panel=action;render();return;
      case 'close':panel='';render();return;
      case 'up':case 'down':tier=Math.min(limits(m),Math.max(1,tier+(action==='up'?1:-1)));render();return;
      case 'start':
        if(r)return;
        if(prefs.sound)GameSound.unlock();
        GameMusic.unlock();
        await act('mapStart',{tier:selection(m),serial:state.hunting.serial+1});
        {const started=Game.mapStatus(state).run;if(started&&allowed()){play(started.id);render();}}
        return;
      case 'resume':if(r){if(prefs.sound)GameSound.unlock();play(r.id);render();}return;
      case 'pause':pause();render();return;
      case 'confirm-retreat':if(r){panel='';pause();await act('mapRetreat',{id:r.id});}return;
      case 'take':case 'pass':if(r?.event){await act('mapEvent',{id:r.id,event:r.event,choice:action});}return;
    }
  });
  return {view,afterRender,pickupSlot,receiveLoot,receiveHits,usesLegacy,legacyLink,pause,get active(){return playing;}};
})();
