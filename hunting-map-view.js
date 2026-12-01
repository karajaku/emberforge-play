/* A single first-person forest route. Its clock runs only while this scene is visible. */
const HuntingMapView = (() => {
  let tier = 0, legacy = false, panel = '', playing = false, liveId = '', busy = false, stamp = 0, generation = 0;
  let selectedResultId = '';
  let oldBoxes = new Map();
  const grades = {normal:'일반',magic:'매직',rare:'희귀',unique:'유니크',boss:'보스'};
  const units = {ore:'광석',fiber:'섬유',shards:'파편',seals:'인장'};
  const html = value => escapeHtml(String(value ?? ''));
  const time = ms => { const sec = Math.floor((ms || 0)/1000); return Math.floor(sec/60)+'분 '+String(sec%60).padStart(2,'0')+'초'; };
  const btn = (key, label, primary = false, disabled = false) => '<button data-map-action="'+key+'"'+(primary?' class="hm-primary"':'')+(disabled?' disabled':'')+'>'+label+'</button>';
  // These receipts exist only in this tab, after the save succeeds. The durable
  // inventory never depends on reaching an animation's final frame.
  const pickups = [], drops = [], seenDrops = new Set();
  let pickupTimer, receiptSerial=0, lootContext=null;
  const dropFor=180, restFor=350, flyFor=350, lifetime=1600;
  const pickupSlot = () => '<div class="hunt-pickup-slot" data-hunt-pickups role="status" aria-live="polite" aria-atomic="true"></div>';
  const outfitKinds = new Set(['helm','shoulder','armor','legs','gloves','neck','ring','cloak']);
  const materials = {ore:'gem',fiber:'trees',shards:'sparkles',seal:'crown',ascensionSeal:'crown',proof:'crown',spirit:'shield',smith:'hammer',god:'star',charm:'shield'};
  const lootGrades={normal:'일반',common:'보통',magic:'매직',rare:'희귀',unique:'유니크',exotic:'최희귀'};
  const itemKey=item=>[item.type,item.icon,item.n,item.name,item.rarity].join('/');
  function pickupLabel(item){
    if(item.type==='gold')return '+'+fmt(item.count)+' G';
    const grade=(['gear','weapon','armor','outfit'].includes(item.type)?{normal:'일반',magic:'매직',rare:'레어',unique:'유니크'}[item.rarity]:lootGrades[item.rarity]) || item.rarity || '';
    return (grade && !item.name.startsWith(grade+' · ')?grade+' · ':'')+item.name+' ×'+fmt(item.count||1);
  }
  function pickupArt(item) {
    const key=item.icon||item.type;
    if(item.type==='gold')return '<i class="hunt-loot-coin" aria-hidden="true"></i>';
    if(item.type==='ember') return EmberView.art(item.n,26);
    if(item.type==='outfit' && outfitKinds.has(item.kind)) return OutfitView.art(item.kind);
    if(item.type==='gear' && outfitKinds.has(key)) return OutfitView.art(key);
    const weapon=String(key).match(/^(?:assets\/hunt\/fp-)?(blade(?:[123]|-(?:axe|mace|dagger|sword))?|cuirass)(?:\.webp)?$/);
    const sprite=weapon?weapon[1].replace('blade-sword','blade'):item.type==='armor'?'cuirass':item.type==='weapon'?'blade':null;
    if(sprite)return '<span class="gear-portrait" aria-hidden="true" style="background-image:url(assets/'+sprite+'-sheet.png)"></span>';
    if(materials[key])return icon(materials[key]);
    return controlArt('bag');
  }
  function dropSound(group,phase){
    if(!prefs.sound)return;
    const items=group.flatMap(d=>d.items);
    const kind=phase==='drop'?'loot-drop':items.some(i=>i.type==='ember')?'loot-ember':
      items.some(i=>['gear','weapon','armor','outfit'].includes(i.type))?'loot-gear':'loot-gold';
    GameSound.play(kind,0,true);
  }
  function lootPoint(d,arena){
    const W=arena.clientWidth,H=arena.clientHeight;
    if(d.legacy){
      return [W*.65,H*.70];
    }
    const [x,y,w,h]=d.pose,[ratio]=bodies[d.kind] || bodies.tree;
    const height=Math.min(W*w/100/ratio,H*h/100);
    return [W*x/100,Math.min(H-18,H*(1-y/100-h/200)+height*.44)];
  }
  function paintDrops(now){
    const arena=document.querySelector('.hm-scene,.watch-arena[data-fp]');
    if(!arena)return;
    let host=arena.querySelector('[data-loot-drops]');
    if(!host){host=document.createElement('div');host.className='hunt-loot-drops';host.dataset.lootDrops='';host.setAttribute('aria-hidden','true');arena.append(host);}
    const motion=motionEnabled(),W=arena.clientWidth,H=arena.clientHeight,rows=[];
    const audible=new Map();
    for(const d of drops){
      const age=now-d.at;
      if(age<0 || age>dropFor+restFor+flyFor)continue;
      for(const phase of ['drop','pickup']){
        const due=phase==='drop'?0:dropFor+restFor+flyFor;
        if(age>=due && !d[phase+'Sounded']){
          d[phase+'Sounded']=true;
          const key=phase+':'+Math.round(d.at/50);
          if(!audible.has(key))audible.set(key,{phase,group:[]});
          audible.get(key).group.push(d);
        }
      }
      const [x,y]=lootPoint(d,arena),phase=age<dropFor?'drop':age<dropFor+restFor?'rest':'fly';
      const t=Math.max(0,Math.min(1,(age-dropFor-restFor)/flyFor));
      const collect=t*t,fall=Math.min(1,age/dropFor);
      d.items.forEach((item,i)=>{
        const spread=(i-(d.items.length-1)/2)*Math.min(28,(W-40)/Math.max(1,d.items.length-1));
        const sx=Math.max(18,Math.min(W-18,x+spread)),sy=motion?y-Math.sin(fall*Math.PI)*21:y;
        const px=motion?sx+(W*.28-sx)*collect:sx,py=motion?sy+(H-3-sy)*collect:sy;
        const scale=motion?1-collect*.65:1,opacity=motion?1-Math.max(0,(t-.72)/.28):1;
        rows.push('<span class="hunt-loot-piece" data-drop-unit="'+html(d.enemyId)+'" data-drop-item="'+html(item.type)+'" data-drop-at="'+d.at+'" data-phase="'+(motion?phase:'still')+'" data-rarity="'+html(item.rarity)+'" style="left:'+px.toFixed(1)+'px;top:'+py.toFixed(1)+'px;transform:translate(-50%,-50%) scale('+scale.toFixed(3)+');opacity:'+opacity.toFixed(2)+'">'+pickupArt(item)+(item.type==='gold'?'<b>+'+fmt(item.count)+' G</b>':'')+'</span>');
      });
    }
    for(const {group,phase} of audible.values())dropSound(group,phase);
    host.innerHTML=rows.join('');
  }
  function paintPickups() {
    clearTimeout(pickupTimer);
    const now=performance.now();
    if(document.hidden || storageError || current()!=='forest' || phonePage()!=='hunt'){
      clearPickups();return;
    }
    if(lootContext){
      const map=Game.mapStatus(state),id=lootContext.legacy?(state.hunt?.id || state.lastHunt?.id):(map.run?.id || map.last?.id);
      if(id!==lootContext.id){clearPickups();return;}
    }
    // Trigger collection sounds at the arrival boundary before discarding the visual.
    const arrivals=drops.filter(d=>!d.pickupSounded && now>=d.at+dropFor+restFor+flyFor);
    const groups=new Map();
    for(const d of arrivals){d.pickupSounded=true;const k=Math.round(d.at/50);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(d);}
    for(const group of groups.values())dropSound(group,'pickup');
    for(let i=drops.length-1;i>=0;i--)if(now>drops[i].at+dropFor+restFor+flyFor)drops.splice(i,1);
    for(let i=pickups.length-1;i>=0;i--)if(pickups[i].until<=now)pickups.splice(i,1);
    const slot=document.querySelector('[data-hunt-pickups]');
    if(slot){
      const recent=pickups.filter(p=>p.at<=now).slice(0,2);
      const key=recent.map(p=>p.id+':'+p.item.count).join('/');
      if(key!==slot.dataset.sequence){
        slot.dataset.sequence=key;
        slot.innerHTML=recent.map(({item})=>'<span class="hunt-pickup" data-pickup="'+html(item.type)+'" data-rarity="'+html(item.rarity)+'" aria-label="'+html(pickupLabel(item)+' 획득')+'"><i aria-hidden="true">'+pickupArt(item)+'</i><span>'+html(pickupLabel(item))+'</span></span>').join('');
      }
    }
    paintDrops(now);
    const times=[...pickups.flatMap(p=>[p.at,p.until]),...drops.flatMap(d=>[d.at,d.at+dropFor+restFor+flyFor])].filter(t=>t>now);
    if(drops.some(d=>d.at<=now) && motionEnabled())times.push(now+24);
    if(times.length)pickupTimer=setTimeout(paintPickups,Math.max(1,Math.min(...times)-now+1));
  }
  function receiveLoot(items,receipts) {
    if(document.hidden || storageError || current()!=='forest' || phonePage()!=='hunt')return;
    const now=performance.now();
    const legacyContext=!Array.isArray(receipts),map=Game.mapStatus(state);
    const id=legacyContext?(state.hunt?.id || state.lastHunt?.id):(map.run?.id || map.last?.id);
    if(lootContext && (lootContext.id!==id || lootContext.legacy!==legacyContext))clearPickups();
    lootContext={id,legacy:legacyContext};
    const incoming=Array.isArray(receipts)?receipts:[{mapId:'legacy-'+ ++receiptSerial,enemyId:'legacy',legacy:true,items:items||[]}];
    const accepted=[];
    for(const receipt of incoming){
      const key=[receipt.mapId,receipt.enemyId,receipt.at].join(':');
      if(seenDrops.has(key) || !receipt.items?.some(item=>item.count>0))continue;
      seenDrops.add(key);if(seenDrops.size>4096)seenDrops.delete(seenDrops.values().next().value);
      const cue=signals.find(c=>c.hit.side==='player' && c.hit.defeated && c.hit.enemyId===receipt.enemyId && c.hit.at===receipt.at);
      const pose=cue?.pose || (Number.isInteger(receipt.cell)?cellPose(receipt.cell,receipt.grade==='boss'):slots[0]);
      const at=receipt.legacy?now:Math.max(now,cue?.contact || signals.at(-1)?.contact || now);
      const d={...receipt,pose,at,items:receipt.items.filter(item=>item.count>0)};
      drops.push(d);accepted.push(d);
    }
    const grouped=new Map();
    for(const d of accepted)for(const item of d.items){
      const key=itemKey(item),prior=grouped.get(key);
      if(prior){prior.item.count+=item.count;prior.ready=Math.max(prior.ready,d.at+dropFor);}
      else grouped.set(key,{item:{...item},ready:d.at+dropFor});
    }
    const ordered=[...grouped.values()].sort((a,b)=>(a.item.type==='gold')-(b.item.type==='gold'));
    // Two text rows take turns without a '+more' truncation. Identical pending
    // resources merge, while every distinct item keeps its full name and grade.
    for(const row of ordered){
      const pending=pickups.find(p=>p.at>now && p.at>=row.ready && itemKey(p.item)===itemKey(row.item));
      if(pending){pending.item.count+=row.item.count;continue;}
      let at=row.ready;
      while(pickups.filter(p=>p.at<=at&&p.until>at).length>=2)at=Math.min(...pickups.filter(p=>p.until>at).map(p=>p.until));
      pickups.push({id:++receiptSerial,item:row.item,at,until:at+lifetime});
    }
    paintPickups();
  }
  function clearPickups(){
    clearTimeout(pickupTimer);pickups.length=0;drops.length=0;lootContext=null;
    document.querySelectorAll('[data-hunt-pickups],[data-loot-drops]').forEach(el=>{el.replaceChildren();delete el.dataset.sequence;});
  }
  // Signals live only in this tab. The save commits the entire batch first; a repaint
  // can then restore the remainder of a lunge without replaying its sound or starting a new hit.
  const signals = [];
  let signalTimer, signalMapId, shownRun;
  const frames = [];
  const visibleFor = 900, lungeFor = 300, windupFor = 135;
  const guardFor = 400, hurtFor = 285, markerFor = 340, stillMarkerFor = 450;
  function clearHits(){
    frames.length=0;shownRun=null;
    signals.length=0;signalMapId=null;clearTimeout(signalTimer);
    document.querySelectorAll('[data-map-signals],.hm-attacker-cue,.hm-fx').forEach(el=>{el.replaceChildren();delete el.dataset.content;});
    const scene=document.querySelector('.hunt-map');
    if(scene)showHandReaction(scene,null,0);
  }
  function receiveHits(id,hits,beforeRun){
    const map=Game.mapStatus(state);
    if(!allowed() || (map.run?.id ?? map.last?.id)!==id)return;
    if(signalMapId!==id)clearHits();
    signalMapId=id;
    const start=Math.max(performance.now(),frames.at(-1)?.time || 0,signals.at(-1)?.start || 0);
    const windup=motionEnabled()?windupFor:0, first=hits[0].at;
    let before=beforeRun?.id===id?beforeRun:null;
    if(!frames.length)shownRun=before;
    // Rules and saves settle immediately. Hold the previous formation on screen through contact:
    // a fallen unit receives its own blow before the next one can take its place.
    for(let i=0;i<hits.length;){
      const at=hits[i].at, contact=start+at-first+windup;
      const enemies=before?.enemies.map(e=>({...e}));
      let lostUnit=false;
      do {
        const h=hits[i++], key=[id,h.at,h.side,h.enemyId].join(':');
        if(signals.some(c=>c.key===key))continue;
        const e=enemies?.find(e=>e.id===h.enemyId);
        const index=before?.enemies.findIndex(e=>e.id===h.enemyId) ?? -1;
        const pose=Number.isInteger(h.cell)?cellPose(h.cell,e?.grade==='boss'):slots[Math.max(0,index)] || slots[0];
        signals.push({key,hit:h,start:contact-windup,contact,pose,kind:e?.kind,grade:e?.grade,sounded:false});
        if(e && h.side==='player'){e.hp=Math.max(0,e.hp-h.damage);lostUnit ||= h.defeated;}
      } while(i<hits.length && hits[i].at===at);
      if(before){
        // A long tick can include several distinct exchanges, healing and reinforcements.
        // Read the exact intermediate formation from the same deterministic rules; the last
        // normal group already has that state in the committed result.
        const ending=i===hits.length;
        const settled=ending && map.run?map.run:Game.mapRules.step(before,at-before.elapsed);
        if(windup || lostUnit){
          const frozen={...before,elapsed:at,hp:settled.hp,kills:settled.kills,bossWins:settled.bossWins,enemies};
          frames.push({time:contact,run:frozen});
          const hold=windup?160:300;
          const linger=ending?hold:Math.min(hold,(hits[i].at-at)/2);
          frames.push({time:contact+linger,run:ending?map.run:settled});
        }
        before=settled;
      }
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
  // Tip and grip coordinates in the approved 384×512 foreground artwork.
  const tips={blade:[141,153],blade1:[141,144],blade2:[162,138],blade3:[141,147],
    'blade-axe':[287,207],'blade-dagger':[133,198],'blade-mace':[226,193]};
  const strokes={
    sword: {draw:[.075,.10,19], pass:[-.035,-.01,-13], reach:1.50},
    dagger:{draw:[.055,.065,11],pass:[-.075,-.055,-2],reach:1.39},
    axe:   {draw:[.09,-.035,29],pass:[-.045,.025,-14],reach:1.53},
    mace:  {draw:[.045,-.15,24],pass:[-.012,.07,-5],reach:1.48},
  };
  function aim(weapon,c){
    const scene=weapon.offsetParent,W=scene.clientWidth,H=scene.clientHeight;
    if(!W || !H)return;
    const width=weapon.offsetWidth, height=weapon.offsetHeight;
    const kind=weapon.dataset.kind, stroke=strokes[kind] || strokes.sword;
    const heavy=c.hit.skill==='heavyStrike' || c.hit.skill==='rupture',miss=c.hit.result==='miss';
    const [cx,cy]=bodyPoint(c.pose,c.kind,W,H),tip=tips[weapon.dataset.art] || tips.blade;
    const gx=weapon.offsetLeft+width*238/384, gy=weapon.offsetTop+height*430/512;
    const bladeX=width*(tip[0]-238)/384,bladeY=height*(tip[1]-430)/512;
    // Keep the wrist low on the right. A close enemy meets the middle of the
    // cutting edge; a distant enemy meets its tip. The grip never follows the tip.
    const sword=kind==='sword';
    const wristX=sword?Math.max(.68*W,Math.min(.93*W,cx+.22*W)):Math.max(.72*W,Math.min(.93*W,cx+.36*W));
    const wristY=Math.min(H+Math.min((sword ? .10 : .17)*W,68),Math.max(H+.025*W,cy+Math.abs(wristX-cx)*(sword ? 1.74 : .85)));
    const vx=cx-wristX,vy=cy-wristY,distance=Math.hypot(vx,vy),length=Math.hypot(bladeX,bladeY);
    const nominal=miss?1.22:heavy?1.82:stroke.reach;
    const bladeAngle=Math.atan2(bladeY,bladeX)*180/Math.PI;
    const direction=Math.atan2(vy,vx)*180/Math.PI-bladeAngle;
    // Short weapons contact with their head or point. Compress along the actual
    // shaft, not the image's y-axis (a curved dagger points up and to the left).
    // At very close range move the hand farther down the same line instead of
    // flattening the head; the point still meets the exact resolved enemy.
    const depth=sword?(miss?nominal:Math.max(nominal,Math.min(nominal+.14,distance/length))):Math.max(.88,distance/length);
    const reach=sword?depth:Math.min(nominal,depth*1.5);
    const extension=sword?1:depth*length/Math.max(1,distance);
    const dx=cx-vx*extension-gx,dy=cy-vy*extension-gy,angle=direction+(miss?22:0);
    const pose=(x,y,deg,wide,along=wide)=>{
      let transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) rotate('+deg.toFixed(1)+'deg)';
      if(sword || wide===along)return transform+' scale('+wide.toFixed(3)+')';
      return transform+' rotate('+bladeAngle.toFixed(3)+'deg) scale('+along.toFixed(3)+','+wide.toFixed(3)+') rotate('+(-bladeAngle).toFixed(3)+'deg)';
    };
    const [drawX,drawY,drawAngle]=stroke.draw,[passX,passY,turn]=stroke.pass;
    const drawDepth=heavy?(sword ? .29 : drawY*1.75):drawY;
    const draw=pose(width*(heavy?drawX*1.85:drawX),height*drawDepth,heavy?drawAngle+9:drawAngle,heavy ? .92 : .96);
    const through=pose(dx+passX*width,dy+passY*width,angle+(miss?turn*.45:turn),reach-(miss ? .07 : .04),depth*(miss ? .94 : .975));
    weapon.dataset.swingStyle=miss?'miss':heavy?'heavy':'basic';
    weapon.style.setProperty('--hm-draw',draw);
    weapon.style.setProperty('--hm-contact',pose(dx,dy,angle,reach,depth));
    weapon.style.setProperty('--hm-through',through);
  }
  function receiverPose(h){
    if(h.result==='blocked')return h.side==='player'?'enemy-guard':h.damage?'guard-break':'guard';
    if(h.side==='enemy' && h.result!=='miss' && h.damage>0)return h.critical || h.result==='critical'?'critical-hurt':'hurt';
    return '';
  }
  function receiverPoint(h,W,H){
    // Keep the guard on the near edge of the forest and clear the health readout.
    if(h.result==='blocked')return [W*.57,Math.min(H*.85,H-Math.min(W*.13,51)-24)];
    return [W*.62,Math.min(H*.88,H-Math.min(W*.13,53)-20)];
  }
  function setGuardAngle(weapon,W,H){
    const width=weapon.offsetWidth,height=weapon.offsetHeight,tip=tips[weapon.dataset.art] || tips.blade;
    const vx=(tip[0]-238)*width/384,vy=(tip[1]-430)*height/512, length=Math.hypot(vx,vy);
    if(!length)return;
    const gripX=weapon.offsetLeft+width*238/384,gripY=weapon.offsetTop+height*430/512;
    const [blockX,blockY]=receiverPoint({result:'blocked'},W,H);
    // Raise the cutting edge across the near plane, with the hand just past the
    // right edge. Place the shield and the incoming trail on that very edge.
    const radians=-161*Math.PI/180, nextX=W*1.035, span=(nextX-blockX)/-Math.cos(radians);
    const nextY=blockY-Math.sin(radians)*span, fraction=weapon.dataset.kind==='sword'?.67:.85;
    const angle=-161-Math.atan2(vy,vx)*180/Math.PI, scale=span/(fraction*length);
    const pose=(x,y,a)=>'translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) rotate('+a.toFixed(1)+'deg) scale('+scale.toFixed(3)+')';
    weapon.style.setProperty('--hm-braced',pose(nextX-gripX,nextY-gripY,angle));
    // Pivot the slipping edge down around the shield's *moving* contact point.
    const tipped=radians-15*Math.PI/180;
    weapon.style.setProperty('--hm-yield',pose(blockX+W*.075-Math.cos(tipped)*span-gripX,
      blockY+W*.063-Math.sin(tipped)*span-gripY,angle-15));
  }
  function showHandReaction(scene,pick,now){
    const weapon=scene.querySelector('.hm-weapon'),pack=scene.querySelector('.hm-pack');
    if(!weapon)return;
    if(!pick){
      delete weapon.dataset.reaction;delete weapon.dataset.reactionKey;
      if(pack)delete pack.dataset.recoil;
      return;
    }
    const {cue,pose,from}=pick;
    if(weapon.dataset.reactionKey===cue.key)return;
    if(weapon.classList.contains('hm-swing')){
      weapon.classList.remove('hm-swing');weapon.style.removeProperty('animation-delay');
    }
    if(pose==='guard' || pose==='guard-break'){
      const plane=weapon.offsetParent;
      setGuardAngle(weapon,plane.clientWidth,plane.clientHeight);
    }
    // Web renders can rebuild this element mid-reaction. Resume only the remaining
    // phase; no extra contact, audio, or health update belongs to presentation.
    const repeat=weapon.dataset.reaction===pose;
    weapon.dataset.reactionKey=cue.key;
    weapon.dataset.reaction=pose;
    const delay=-Math.max(0,now-from)+'ms';
    weapon.style.setProperty('--hm-react-age',delay);
    if(pack){
      if(pose==='hurt' || pose==='critical-hurt'){
        pack.dataset.recoil=pose;pack.style.setProperty('--hm-react-age',delay);
      }else delete pack.dataset.recoil;
    }
    if(repeat){
      for(const el of [weapon,pack])el?.getAnimations().forEach(a=>{
        if(a.animationName?.startsWith('hm-self-') || a.animationName==='hm-hit-view')a.currentTime=0;
      });
    }
  }
  function ward(c,pose,x,y,age,motion,width){
    const h=c.hit, ally=h.side==='enemy';
    const yielded=pose==='guard-break';
    const slide=yielded?(motion?Math.min(1,age/74):1):0;
    const alpha=ally && motion?Math.min(1,Math.max(0,(235-age)/100)):1;
    const place='left:'+x.toFixed(1)+'px;top:'+y.toFixed(1)+'px;--hm-slip:'+slide.toFixed(2)+';opacity:'+alpha.toFixed(2)+';';
    const attrs='data-fx-from="'+h.side+'" data-fx-unit="'+html(h.enemyId)+'" data-reaction-at="'+h.at+'" data-reaction="'+pose+'"';
    let fx='<span class="hm-ward" aria-hidden="true" '+attrs+' style="'+place+'">'+icon('shield')+'</span>';
    if((motion && age<(yielded?220:160)) || (yielded && !motion)){
      const frame=motion?Math.min(3,Math.floor(age/(yielded?56:44))):0;
      fx+=chip(x+10+slide*width*.075,y+4+slide*width*.063,yielded?67:ally?43:30,frame,yielded?'impact':'steel',-20);
    }
    return fx;
  }
  function effect(x,y,row,frame,attributes,angle=0){
    return '<i aria-hidden="true" '+attributes+' style="left:'+x.toFixed(1)+'px;top:'+y.toFixed(1)+'px;--fx-angle:'+angle+'deg;background-position:'+(frame*100/7)+'% '+row*20+'%"></i>';
  }
  // The four approved foreground impact frames have a solid pixel core. Use
  // them for the projectile and its burst; the atlas adds the thinner trails.
  function chip(x,y,size,frame,palette,angle=0,attributes=''){
    return '<i aria-hidden="true" '+attributes+' data-fx-chip="'+palette+'" style="left:'+x.toFixed(1)+'px;top:'+y.toFixed(1)+'px;width:'+size.toFixed(1)+'px;--fx-angle:'+angle+'deg;background-position-x:'+frame*100/3+'%"></i>';
  }
  function strikeTrail(c,weapon,impactAge,W,H,point){
    const enemy=c.hit.side==='enemy', t=Math.max(0,Math.min(1,(impactAge+windupFor)/windupFor));
    const kind=weapon?.dataset.kind,origin=enemy?point:[W*.96,H*.92],end=enemy?receiverPoint(c.hit,W,H):point;
    const travel=Math.min(1,t*t*1.1)*(c.hit.result==='miss'?.76:1);
    const dx=end[0]-origin[0],dy=end[1]-origin[1],length=Math.hypot(dx,dy) || 1;
    const x=origin[0]+dx*travel,y=origin[1]+dy*travel,angle=Math.atan2(dy,dx)*180/Math.PI+43;
    const attrs='data-fx-travel="'+c.hit.side+'" data-fx-kind="'+html(enemy?c.kind:kind)+'"';
    const frame=2+Math.min(3,Math.floor(t*4));
    if(!enemy)return effect(x,y,kind==='axe'?1:kind==='mace'?4:0,frame,attrs,angle);
    const magic=c.kind==='moth' || c.kind==='tree' || c.kind==='elder';
    const crystal=c.kind==='golem', violet=c.kind==='moth';
    const light=magic?(violet?'violet':'moss'):crystal?'stone':'fire';
    let trail=effect(x,y,magic?0:1,frame,attrs,angle);
    // Coloured motes spread on both sides of a spell. A charge leaves shorter,
    // heavier parallel scratches and a burst of dust at the attacker's feet.
    const scale=W/364,nx=-dy/length,ny=dx/length;
    for(let i=0;i<4;i++){
      const progress=Math.max(0,travel-i*.105);
      const side=(i%2?-1:1)*(magic?10+i*3:6+i*2)*scale;
      const px=origin[0]+dx*progress+nx*side,py=origin[1]+dy*progress+ny*side;
      trail+=chip(px,py,(magic?43-i*4:36-i*3)*scale,i%2,magic && i%2?'teal':light,angle+i*24);
      if(!magic && i<2)trail+=effect(px,py,0,frame,'data-fx-travel="enemy" data-fx-scratch',angle-12+i*26);
    }
    return trail;
  }
  function receivedImpact(c,W,H,age,motion,pose){
    const h=c.hit,[x,y]=receiverPoint(h,W,H),t=motion?Math.min(1,age/285):0;
    const moth=c.kind==='moth',root=c.kind==='tree'||c.kind==='elder';
    const color=moth?'violet':root?'moss':c.kind==='golem'?'stone':'fire';
    const strong=pose==='critical-hurt',size=Math.min(W*(strong?.46:.37),strong?184:148);
    const frame=motion?Math.min(3,Math.floor(t*4)):0;
    const attrs='data-fx-from="enemy" data-fx-unit="'+html(h.enemyId)+'" data-reaction-at="'+h.at+'" data-reaction="'+pose+'"';
    let fx=chip(x,y,size,frame,'impact',strong?-12:5,attrs);
    if(!motion)return fx;
    for(let i=0;i<4;i++){
      const angle=(195+i*49)*Math.PI/180;
      const radius=size*(.18+.49*t);
      fx+=chip(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius,size*(.34-.12*t),Math.min(3,frame+1),moth && i%2?'teal':color,i*28);
    }
    return fx;
  }
  function hitText(label){
    const pieces=/^(.*?) (−?\d+)$/.exec(label);
    if(!pieces)return html(label);
    return '<em>'+html(pieces[1])+' </em><span>'+html(pieces[2])+'</span>';
  }
  function paintHits(){
    clearTimeout(signalTimer);
    const now=performance.now(), scene=document.querySelector('.hunt-map');
    if(!scene || modal || panel || document.hidden){clearHits();return;}
    if(frames.length && frames[0].time<=now){
      while(frames.length && frames[0].time<=now)shownRun=frames.shift().run;
      render();return;
    }
    for(let i=signals.length-1;i>=0;i--)if(now-signals[i].contact>=visibleFor)signals.splice(i,1);
    const m=Game.mapStatus(state);
    if(signalMapId && signalMapId!==(m.run?.id ?? m.last?.id)){clearHits();return;}
    const incoming=[],outgoing=[],badges=new Map(),effects=[],boundary=frames.length?[frames[0].time-now]:[];
    const arena=scene.querySelector('.hm-scene'),W=arena?.clientWidth,H=arena?.clientHeight, motion=motionEnabled();
    let hand=null,ownSwing=false;
    for(const c of signals){
      const age=now-c.start, impactAge=now-c.contact;
      if(age<0){boundary.push(-age);continue;}
      const h=c.hit,enemy=h.side==='enemy',point=bodyPoint(c.pose,c.kind,W,H),unit=scene.querySelector('[data-unit="'+CSS.escape(String(h.enemyId))+'"]');
      const skill=DiceCombat.enemySkills[h.skill]?.name || '공격';
      if(!enemy && impactAge>=0){
        // Once the pack advances, the previous occupant's numbers and particles
        // must not linger over its replacement, even when motion is reduced.
        const cell=Number.isInteger(h.cell)?scene.querySelector('.hm-mob[data-cell="'+h.cell+'"]'):null;
        if((h.defeated && !unit) || (cell && cell!==unit) || (unit?.hasAttribute('data-cell') && Number(unit.dataset.cell)!==h.cell))continue;
      }
      const pose=receiverPose(h);
      if(motion && enemy && pose){
        const blocking=h.result==='blocked',from=blocking?c.start:c.contact,duration=blocking?guardFor:hurtFor;
        const elapsed=now-from;
        if(elapsed>=0 && elapsed<duration){
          if(!hand || from>=hand.from)hand={cue:c,pose,from};
          boundary.push(duration-elapsed);
        }
      }
      if(motion && age<lungeFor){
        if(enemy)restartPhase(unit?.querySelector('.hm-action-pose'),'hm-lunge',c,age);
        else if(!h.secondary){
          ownSwing=true;boundary.push(lungeFor-age);
          const weapon=scene.querySelector('.hm-weapon');
          if(weapon && weapon.dataset.mapMotion!==c.key){
            weapon.dataset.strike=Number.isInteger(h.cell)&&h.skill==='strike'?weapon.dataset.kind:'';
            aim(weapon,c);restartPhase(weapon,'hm-swing',c,age);
          }
        }
      }
      if(enemy && unit)badges.set(unit.dataset.unit,skill);
      if(impactAge<0){
        if(motion && !h.secondary){
          effects.push(strikeTrail(c,scene.querySelector('.hm-weapon'),impactAge,W,H,point));
          boundary.push(17);
        }
        boundary.push(-impactAge);continue;
      }
      if(!c.sounded){
        c.sounded=true;
        if(prefs.sound && !h.secondary)GameSound.play(h.result==='blocked'?'block':'slash',0,true);
      }
      if(motion && h.damage)restartPhase(enemy?scene.querySelector('.hm-player'):unit,'hm-foe-hit',c,impactAge);
      const label=resultLabel(h),critical=h.critical || h.result==='critical';
      if(enemy){
        incoming.push('<span data-attack-from="'+html(h.enemyId)+'" data-hit-at="'+h.at+'">'+html(h.enemyName)+' · '+html(skill)+' <b data-critical="'+critical+'">'+hitText(label)+'</b></span>');
      }else if(scene.querySelector('.hm-pack')){
        const pos='left:'+point[0]+'px;top:'+point[1]+'px';
        outgoing.push('<b data-hit-at="'+h.at+'"'+(Number.isInteger(h.cell)?' data-hit-cell="'+h.cell+'"':'')+' data-hit-unit="'+html(h.enemyId)+'" data-secondary="'+!!h.secondary+'" data-critical="'+critical+'" style="'+pos+'" aria-label="'+html(h.enemyName+' '+label)+'">'+hitText(label)+(h.defeated?'<small>격파</small>':'')+'</b>');
      }
      const life=motion?(enemy && h.result==='blocked'?235:markerFor):stillMarkerFor;
      if(pose && impactAge<life && scene.querySelector('.hm-pack')){
        const [x,y]=enemy?receiverPoint(h,W,H):point;
        effects.push(h.result==='blocked'?ward(c,pose,x,y,impactAge,motion,W):receivedImpact(c,W,H,impactAge,motion,pose));
        boundary.push(motion?Math.min(24,life-impactAge):life-impactAge);
      }else if(!pose && motion && !enemy && impactAge<300 && h.result!=='miss' && h.damage){
        const kind=scene.querySelector('.hm-weapon')?.dataset.kind;
        const row=kind==='mace'?4:kind==='axe'?1:0, frame=Math.min(7,2+Math.floor(impactAge/47));
        const attrs='data-fx-from="player" data-fx-unit="'+html(h.enemyId)+'" data-fx-kind="'+html(kind || '')+'" data-fx-small="'+!!h.secondary+'"';
        effects.push(effect(point[0],point[1],row,frame,attrs,kind==='dagger'?-22:kind==='sword'?24:0));
        if(!h.secondary && impactAge<205)effects.push(effect(point[0],point[1],4,Math.min(7,2+Math.floor(impactAge/36)), 'data-fx-core="'+(critical?'critical':'player')+'"'));
        boundary.push(Math.min(24,300-impactAge));
      }
      boundary.push(visibleFor-impactAge);
    }
    showHandReaction(scene,ownSwing?null:hand,now);
    scene.querySelectorAll('.hm-attacker-cue').forEach(el=>{el.textContent=badges.get(el.closest('[data-unit]').dataset.unit)||'';});
    for(const [selector,rows] of [['[data-map-signals="player"]',incoming],['[data-map-signals="enemy"]',outgoing],['.hm-fx',effects]]){
      const host=scene.querySelector(selector);
      if(host){
        const markup=rows.join('');
        if(host.dataset.content!==markup){
          host.innerHTML=markup;host.dataset.content=markup;
          if(motion && host.matches('[data-map-signals]')){
            for(const tag of host.querySelectorAll('[data-hit-at]')){
              const cue=signals.find(c=>c.hit.at===Number(tag.dataset.hitAt));
              const number=tag.matches('b')?tag:tag.querySelector('b');
              if(cue && number)number.style.animationDelay=-Math.max(0,now-cue.contact)+'ms';
            }
          }
        }
      }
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
    const resultId=m.last?.id || '';
    // Apply the result's default once, so later renders preserve manual replay choices.
    if(selectedResultId!==resultId){
      selectedResultId=resultId;
      tier=m.last?m.last.tier+(m.last.won?1:0):0;
    }
    tier = Math.min(limits(m),Math.max(1,tier || m.highest || 1));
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
  // Visible head and centre of each approved image (mirrored), measured inside its
  // square canvas or native boss image. Bars and contacts follow the ink, not the cell.
  const bodies={boar:[1,.40,.53,.68],golem:[1,.10,.48,.53],tree:[1,.08,.47,.55],
    moth:[1,.16,.48,.55],wolf:[1,.30,.55,.65],goblin:[1,.12,.47,.55],
    tusk:[1.5,0,.50,.54],elder:[285/280,0,.50,.56],alpha:[300/239,0,.49,.54],wyrm:[282/280,0,.49,.55]};
  const gradeMarks={magic:'◆',rare:'✦',unique:'✧',boss:'♛'};
  function bodyPoint(pose,kind,W,H){
    const [x,y,w,h]=pose, [ratio,,cx,cy]=bodies[kind] || bodies.tree;
    const height=Math.min(W*w/100/ratio,H*h/100),width=height*ratio;
    return [W*x/100+width*(cx-.5),H*(1-y/100-h/200)+height*(cy-.5)];
  }
  function creature(e,elapsed){
    const kind=bodies[e.kind]?e.kind:'tree', [ratio,head]=bodies[kind];
    const sheet=kind==='boar' || kind==='golem',boss=['alpha','elder','wyrm','tusk'].includes(kind);
    const src=sheet?'assets/'+kind+'-sheet.png':'assets/hunt/'+(boss?'boss-':'')+kind+'.webp';
    const health=e.hp>0 && e.hp<e.maxHp;
    const phase=Math.round((playing?performance.now():elapsed)+e.id*397);
    return '<div class="hm-body" style="--body-ratio:'+ratio+';--head:'+head*100+'%;--idle-phase:-'+phase+'ms">'+
      '<div class="hm-action-pose"><div class="hm-idle-pose"><div class="hm-pixels'+(sheet?' hm-sheet':'')+'"><img alt="" draggable="false" src="'+src+'"></div></div></div>'+
      (gradeMarks[e.grade]?'<i class="hm-grade-mark" aria-label="'+grades[e.grade]+'">'+gradeMarks[e.grade]+'</i>':'')+
      (health?'<span class="hm-mob-hp" role="meter" aria-label="'+html(e.name)+' 체력" aria-valuemin="0" aria-valuemax="'+e.maxHp+'" aria-valuenow="'+e.hp+'"><i style="width:'+100*e.hp/e.maxHp+'%"></i></span>':'')+
      '<small class="hm-attacker-cue"></small></div>';
  }
  const slots=[[49,15,48,60],[20,27,34,51],[77,25,36,52],[34,42,27,39],[63,45,27,38],[11,48,22,31],[88,48,22,31],[51,55,22,31]];
  // From front to back the lanes converge toward the clearing's vanishing point.
  function cellPose(cell,boss=false){
    if(boss)return [50,12,73,67];
    const row=Math.floor(cell/3),column=cell%3-1;
    return [50+column*[32,28,23][row],[3,30,52][row],[39,30,23][row],[44,34,25][row]];
  }
  function combat(s,r) {
    const formed=r.version>=2;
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
      return '<div class="hm-mob" data-unit="'+html(e.id)+'" data-kind="'+html(e.kind)+'" data-grade="'+e.grade+'" data-fallen="'+(!e.hp)+'"'+cell+' data-front="'+(!!e.front)+'" style="--x:'+x+'%;--y:'+(y+advance)+'%;--w:'+(w-advance)+'%;--h:'+(h-advance)+'%;z-index:'+depth+'">'+creature(e,r.elapsed)+'</div>';
    }).join('');
    const original=Game.blades.state(s).items.find(item=>item.id===r.hero.bladeId) || Game.blades.current(s);
    const art=BladeView.sprite({...original,weaponKind:r.hero.kind});
    return '<div class="hm-pack"'+(formed?' data-formation="'+r.version+'"':'')+'>'+mobs+'</div>'+(target?'<div class="hm-target"><b>'+html(target.name)+'</b> · '+html(grades[target.grade])+' Lv.'+r.tier+'<small>'+(!targetId?'접근 중':target.front?html(DiceCombat.enemySkills[target.skill]?.name || '기술')+' '+target.skillIn+'번 뒤':'')+threats.map(e=>'<br>'+html(e.name)+' · '+Math.max(0,Math.ceil((e.nextAttack-r.elapsed)/1000))+'초 뒤 공격').join('')+'</small></div>':'')+
      '<div class="hm-foreground" aria-hidden="true"><img class="hm-weapon" style="--hm-breath-delay:-'+Math.round(performance.now())+'ms" data-art="'+html(art)+'" data-kind="'+html(r.hero.kind)+'" alt="" src="'+HuntFP.art(art)+'"></div><div class="hm-fx" aria-hidden="true"></div><div class="hm-outgoing'+(formed?' hm-cell-hits':'')+'" data-map-signals="enemy"></div>';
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
    const m=Game.mapStatus(s);
    const r=frames.length && shownRun?.id===(m.run?.id ?? m.last?.id)?shownRun:m.run,n=r?r.tier:selection(m);
    if(playing && (!r||r.id!==liveId))pause(!r);
    const bossCount=r?.bossWins || 0;
    const event=r?.event;
    const supply=event==='food'?Math.min(r.maxHp-r.hp,Math.round(r.maxHp*.18*(Game.mapRules.preview(n).effects.some(e=>e.key==='wither')?.82:1))):0;
    const scene=r ? event?'<div class="hm-stage"><img alt="" src="assets/hunt/exploration-'+(event==='food'?'supply':'chest-closed')+'.png"><h3>'+(event==='food'?'보급 발견':'상자 발견')+'</h3><p>'+(event==='food'?'체력 +'+supply+(Game.mapFoodAvailable(s)?' · 식량 +1':''):fmt(Math.max(1,Math.round(Game.bladePrizeGold(n)*.25)))+' G')+'</p></div>':combat(s,r)
      : m.last?receipt(m.last,m):'<div class="hm-stage"><img alt="" src="assets/hunt/boss-elder.webp"><h3>이끼숲 초입</h3><p>중간보스 둘 · 최종보스 하나</p></div>';
    const overlay=panel==='select'?details(s,m):panel==='loot'&&m.last?loot(m.last):panel==='effects'?'<div class="hm-details"><h2>지도 효과</h2>'+preview(s,m,n)+btn('close','돌아가기')+'</div>':panel==='boss'?'<div class="hm-details"><h2>재도전할 우두머리</h2><p>일반 둘과 선택한 보스 · 식량 1</p>'+[45,50,55,60].map((rank,i)=>btn('boss-'+i,html(Game.trail.enemy(rank,Game.trail.region(rank).boss).name))).join('')+btn('close','닫기')+'</div>':panel==='retreat'?'<div class="hm-details"><h2>지도를 포기할까요?</h2><p>이번 지도와 완주 보상을 포기합니다. 이미 주운 전리품은 보관합니다.</p>'+btn('close','계속 도전',true)+btn('confirm-retreat','지도 포기')+'</div>':'';
    const active=r && playing && liveId===r.id;
    const entry=n===1||n<=m.highest?'지도 없이':'지도 1장';
    return '<section class="hunt-map" data-playing="'+!!active+'"><header class="hm-heading"><h2>'+n+'단계 · 땅의 이끼숲</h2><small>'+(r?'처치 '+r.kills+' / 60 · 보스 '+bossCount+' / 3 · '+time(r.elapsed):'최고 완주 '+m.highest+'단계 · '+(m.best[n]?'최고 기록 '+time(m.best[n]):'첫 기록 도전'))+'</small></header>'+
      '<div class="hm-tools">'+btn(r?'effects':'select',r?'지도 효과':'지도 선택')+(r?btn('retreat','지도 포기'):Game.blades.state(s).cleared>=60?btn('legacy','우두머리 재도전'):'')+'</div>'+
      '<div class="hm-scene">'+scene+'</div><div class="hm-status-line"><div class="hm-incoming" data-map-signals="player"></div>'+(r?'<div class="hm-player">내 체력 '+Math.ceil(r.hp)+' / '+Math.ceil(r.maxHp)+meter(r.hp,r.maxHp)+'<small>'+html(({heavy:'일격',counter:'반격',wound:'파열'})[r.hero.skill] || '공격')+' · '+Math.max(0,Math.ceil(((r.skillReady[r.hero.skill==='counter'?'counter':'heavyStrike']||r.nextPlayerAt)-r.elapsed)/1000))+'초 뒤</small></div>':'')+
      pickupSlot()+'</div><footer class="hm-footer">'+(!r?'<small>'+entry+' · 식량 1 · 효과 '+Game.mapRules.preview(n).effects.length+'개</small>':'')+
      '<div class="hm-actions">'+(!event?go('forest/field',icon('hand-coins')+'배치 수익','hm-side'):'')+(r?(event&&active?btn('pass','지나가기')+btn('take',event==='food'?'보급 받기':'상자 열기',true):btn(active?'pause':'resume',active?'잠시 멈춤':'사냥 재개',true)):
        btn('start',controlArt('hunt')+n+'단계 입장',true))+(!event?go('world/map',controlArt('compass')+'모험 지도','hm-side'):'')+'</div></footer>'+overlay+'</section>';
  }
  function afterRender() {
    paintPickups();
    const scene=document.querySelector('.hunt-map');
    const foreground=scene?.querySelector('.hm-foreground'),side=scene?.querySelector('.hm-actions .hm-side:last-child');
    if(foreground && side){
      const button=side.getBoundingClientRect();
      foreground.style.setProperty('--hm-under',Math.max(0,button.top+button.height*.19-foreground.getBoundingClientRect().bottom)+'px');
    }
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
