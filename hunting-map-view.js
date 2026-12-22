/* A single first-person forest route. Its clock runs only while this scene is visible. */
const HuntingMapView = (() => {
  // BC1 stage sheet: the picked cell, the detail toggle, and the list's scroll kept across renders while it is open.
  let stagePick = 0, stageMore = false, stageScroll = false, stageListTop = 0, stageFocus = '';
  let tier = 0, legacy = false, panel = '', playing = false, liveId = '', busy = false, stamp = 0, generation = 0;
  let selectedResultId = '', heroArt = null;
  let startPending = false;
  // A boss press that landed while a hunt command was being saved: pressed again once it is saved (plan-boss.md §7.6, 16.11).
  let bossQueued = '';
  let autoAttempt = '';
  let guideFocus='';
  let discoveryBusy = false;
  let openingDiscovery = null;
  let discoveryClock = null, discoveryAnnouncement = null, discoveryTitleFocused = false;
  const discoveryWait = 7000;
  const discoveryRead = 6000;
  // HL1 (docs/hero-level-design.md §6): a level-up row opens locked for 0.7 s (its fade-in); a press shows the chosen
  // cell for 0.6 s, then the pick is made. The experience bar brightens for 0.3 s on a kill.
  let levelOpen = null, levelChosen = null, levelFocused = '', levelLockTimer = 0, levelFocus = false, xpSeen = null, xpFlashAt = -1e9;
  const levelTotals = new Map();
  const levelLock = 700, levelShow = 600, xpFlash = 300;
  // HL2 (docs/level-up-fanfare-design.md §6.1): a level-up kill seen in this tab opens its stop with the fanfare — title,
  // burst, chime (at +120 ms), the health bar filling from 150 to 650 ms — and its cells rise from 350 ms, so the 0.7 s
  // lock ends at 1,050 ms. A stop opened any other way (2/2, after the map, a reload) shows the cells at once.
  // `levelRise` is the fill the rules made (mapLevelFill); the screen only animates toward the rules' health.
  let levelBurst = null, levelRise = null, levelFillFrame = 0, paintedPlayer = null;
  const levelBurstDelay = 350, levelChime = 120, fillFrom = 150, fillFor = 500, levelStagger = 80;
  // LP1 (docs/level-points-design.md §5.4): a version 12 stop banks its levels as points after 7 s on screen. The clock
  // starts at the stop's first sight and runs only while the stop is seen and played; it keeps what is left when it stops.
  // levelBanking: the bank command in flight. sheet: the character sheet (§6.2) and how the hunt stood when it opened.
  let levelClock = null, levelBanking = false, sheet = null, pointsFlashAt = -1e9;
  const levelWaitMs = 7000;
  let oldBoxes = new Map(), approachTimer;
  const grades = {normal:'일반',magic:'매직',rare:'희귀',unique:'유니크',boss:'보스'};
  const units = {ore:'광석',fiber:'섬유',shards:'파편',seals:'인장'};
  const html = value => escapeHtml(String(value ?? ''));
  const time = ms => { const sec = Math.floor((ms || 0)/1000); return Math.floor(sec/60)+'분 '+String(sec%60).padStart(2,'0')+'초'; };
  const btn = (key, label, primary = false, disabled = false) => '<button data-map-action="'+key+'"'+(primary?' class="hm-primary"':'')+(disabled?' disabled':'')+'>'+label+'</button>';
  // Ephemeral scene receipts: inventory has already been committed. Keeping the
  // source in root coordinates prevents the victory layout moving the ground.
  const drops=[],seenDrops=new Set();
  let pickupTimer,receiptSerial=0,lootContext=null,receiptPlayer=null;
  let fieldBagOpen=false,fieldBagKey='',fieldBagDock=null,fieldBagReader=null,fieldBagFocus=null;
  let fieldBagScroll={top:0,left:0};
  let fieldBagItemsSignature='';
  const fieldBagHosts=()=>'<div class="field-bag-dock-host" data-field-bag-dock-host></div><div class="field-bag-reader-host" data-field-bag-reader-host></div>';
  // RL1 recent loot rail (docs/recent-loot-rail.md §5). The record is RecentLoot's; this screen only
  // decides when a recorded row may be seen (when its flight reaches the bag) and where its cell stands.
  const recentLog=RecentLoot.create(),railLedger=new Map();
  let rail=null,railCells={cells:[],floor:0,limit:0},railLayoutKey='',railTimer=0,railEdge=0,railFocus=null;
  const railCell=44,railLeft=4,railRight=48;
  const railGuard=RecentLoot.detailGuard();
  const railFilter=()=>RecentLoot.filter(prefs.recentLootFilter);
  const dropFor=240,flyAt=520,pickupAt=880,lifetime=2100;
  // WD1: the ledger is already saved. Only the forest presentation waits for a step.
  // Freeze the resting pose instead of running the 24 ms flight timer for the whole fight.
  const worldTail=600,readFor=650,flightFor=pickupAt-flyAt;
  const arrivalOf=d=>d.world ? d.sweep?.arrival ?? Infinity : d.at+pickupAt;
  const endOf=d=>arrivalOf(d)+(d.world?worldTail:lifetime-pickupAt);
  function dropAge(d,now){
    if(!d.world)return now-d.at;
    const arrival=arrivalOf(d);
    if(now>=arrival)return pickupAt+now-arrival;
    if(!d.sweep || d.still || now<d.sweep.start)return Math.min(now-d.at,dropFor+140);
    return flyAt+(pickupAt-flyAt)*(now-d.sweep.start)/(arrival-d.sweep.start);
  }
  function sweepLoot(group,now,still=false,terminal=false){
    if(!group.length)return;
    // Use the existing 2.1 s boss result window to read the larger pile before it flies.
    const start=Math.max(now,...group.map(d=>d.at+(terminal?lifetime-worldTail-flightFor:d.still?0:dropFor)));
    const sweep={start,arrival:start+flightFor};
    for(const d of group){
      d.sweep=sweep;d.still||=still;
      // The first step precedes the forest redraw. Launch from the last displayed ground.
      if(start===now&&!d.still)for(const layout of d.layout||[]){
        if(layout.pin)layout.launch=groundOrigin(layout);
      }
    }
    if(terminal)return;
    // One wake-up also covers a step from the independent forest animation loop.
    clearTimeout(pickupTimer);
    pickupTimer=setTimeout(paintPickups,0);
  }
  function collectOnStep(run,distance,now,still=false){
    const group=drops.filter(d=>d.world&&!d.sweep&&d.at<=now&&
      (String(d.mapId)===String(run)?d.distance<distance:d.mapId===seamFrom));
    sweepLoot(group,now,still);
  }
  function settleWorld(now){
    const map=Game.mapStatus(state);
    if(!map.run && (map.last?.stage || map.last?.firstJourney)){
      sweepLoot(drops.filter(d=>d.world&&!d.sweep&&d.mapId===map.last.id),now,false,true);
    }
    for(const d of drops){
      if(!d.world || d.labelAt!==undefined || now<d.at+(d.still?0:dropFor))continue;
      d.labelAt=now;
    }
    // Count from the first painted label, even if the browser missed the landing frame.
    for(const d of drops)if(d.sweep && !d.pickupSounded && d.labelAt!==undefined)
      d.sweep.arrival=Math.max(d.sweep.arrival,d.labelAt+readFor);
    for(const d of drops)if(d.sweep && now>=d.sweep.arrival && !d.pickupSounded){
      for(const add of d.reveals||[])add.at=d.sweep.arrival;
      d.reveals=null;
      if(d.stones){tallyStones(d.stones,d.sweep.arrival);d.stones=null;}
    }
  }
  const pickupSlot=()=>'<div class="hunt-pickup-slot" data-hunt-pickups role="status" aria-live="polite" aria-atomic="true"></div>';
  const outfitKinds=new Set(['helm','shoulder','armor','legs','gloves','neck','ring','cloak']);
  const materialCells={ore:[3,0],fiber:[0,3],shards:[3,0],seal:[1,1],seals:[1,1],ascensionSeal:[3,3],proof:[3,3],spirit:[2,1],smith:[0,2],god:[3,3],charm:[2,1],'base-copy':[1,1]};
  const lootGrades={normal:'일반',common:'보통',magic:'매직',rare:'희귀',unique:'유니크',exotic:'최희귀'};
  const important=item=>['gear','weapon','armor','outfit','ember','skill'].includes(item.type);
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  // Rarity belongs to the committed item, never to the enemy or its materials.
  const emberLights=['#ffac43','#7ee7e2','#ffd269','#ff9d72','#ffe68d','#cf9fff','#b5f1ff','#d6c9ff','#ffdc8b','#ff90cf'];
  function lootIdentity(item){
    const family=item.type==='ember'?'ember':important(item)?'gear':'material';
    const rank=family==='gear'?({normal:0,magic:1,rare:2,unique:3}[item.rarity]||0):family==='ember'?({common:0,rare:2,exotic:3}[item.rarity]||0):0;
    const light=family==='ember'?(emberLights[item.n-1]||'#ffc281'):['#e9e3cc','#b9eaff','#ffe09a','#ffc395'][rank];
    return {family,rank,light};
  }
  function selectLoot(group){
    let selected=null,fallback=null;
    for(const drop of group)for(let index=0;index<drop.items.length;index++){
      const item=drop.items[index],identity=lootIdentity(item),row={drop,index,item,...identity};
      if(identity.family!=='material'){
        // Strictly greater preserves the receipt's payout order on every tie.
        if(!selected||identity.rank>selected.rank)selected=row;
      }else if(!fallback||item.type==='gold'&&fallback.item.type!=='gold')fallback=row;
    }
    return selected||fallback;
  }
  const lootGroupKey=drop=>drop.eventKey;
  const lootTail=selected=>selected?.rank===3?600:selected?.rank===2?380:240;
  function lootData(item,focus,motion){
    const {family,rank}=lootIdentity(item);
    return ' data-loot-family="'+family+'" data-loot-rank="'+rank+'" data-loot-focus="'+focus+'" data-loot-reduced="'+!motion+'"';
  }
  // A piece taken apart as it arrived flies and is heard as the stones it paid, not as the gear it was.
  const flown=item=>item.type==='stone'?{type:'material',icon:'stone',name:'각성석',rarity:'normal',count:item.count,salvaged:true}:item;
  const gearPickup = item => ['gear','weapon','armor','outfit'].includes(item.type);
  const gearRarity = {normal:'일반',magic:'매직',rare:'레어',unique:'유니크'};
  function pickupLabel(item, compact=false){
    if(item.type==='gold')return '+'+fmt(item.count)+' G';
    if(item.type==='diamond')return '+'+fmt(item.count)+' 다이아';
    if(item.icon==='base-copy')return item.name+' '+fmt(item.count)+'장';
    if(item.type==='skill')return item.name+' '+fmt(item.count)+'개';
    const gear=gearPickup(item);
    const rarity=(gear?gearRarity[item.rarity]:lootGrades[item.rarity]) || item.rarity || '';
    const name=!compact&&rarity&&!item.name.startsWith(rarity+' · ')?rarity+' · '+item.name:item.name;
    const level=gear?(ItemDisplay.equipmentLevel(item) || ItemDisplay.baseGrade(item)):'';
    return name+(level?' · '+level:'')+' ×'+fmt(item.count||1);
  }
  function atlas(x,y,extra=''){
    return '<i class="hunt-loot-atlas '+extra+'" aria-hidden="true" style="background-position:'+x*100/3+'% '+y*100/3+'%"></i>';
  }
  function pickupArt(item){
    const key=item.icon||item.type;
    if(item.type==='diamond')return '<img src="assets/draw/diamond-96.png" alt="" aria-hidden="true">';
    if(key==='stone')return '<img src="assets/draw/stone-96.png" alt="" aria-hidden="true">';
    if(item.type==='gold')return atlas(0,1,'hunt-loot-coin');
    if(item.type==='ember')return EmberView.art(item.n,26);
    if(item.type==='skill')return '<img src="assets/first-forest/sword-icon.png" alt="" aria-hidden="true">';
    if(key==='wood-sword'||key==='wood-armor')return '<img src="'+BladeView.firstArt(key)+'" alt="" aria-hidden="true">';
    if(item.icon==='food')return '<img src="assets/hunt-food.png" alt="" aria-hidden="true">';
    if(item.type==='outfit'&&outfitKinds.has(item.kind))return OutfitView.art(item.kind);
    if(item.type==='gear'&&outfitKinds.has(key))return OutfitView.art(key);
    const weapon=String(key).match(/^(?:assets\/hunt\/fp-)?(blade(?:[123]|-(?:axe|mace|dagger|sword))?|cuirass)(?:\.webp)?$/);
    const sprite=weapon?weapon[1].replace('blade-sword','blade'):item.type==='armor'?'cuirass':item.type==='weapon'?'blade':null;
    // Keep old receipts intact. Resolve a weapon only when its recorded item and
    // name agree; the owned copy may since have been equipped, sold, or enhanced.
    // A legacy kill can announce a new drop without an item ID. Only use the
    // named variant if the kind and the title agree; a generic receipt stays generic.
    if(item.type==='gear' && weapon && sprite.startsWith('blade-')){
      const kind=sprite.slice(6),title=Game.blades.weaponFamilyName(kind);
      const art=title && item.name?.endsWith(' '+title) && SwordArt.get(kind+'-1');
      if(art)return BladeView.swordPortrait(art);
    }
    if(item.type==='weapon' && item.itemId && weapon && sprite.startsWith('blade')){
      const weaponKind=sprite.split('-')[1] || 'sword';
      const original={id:item.itemId,weaponKind,base:item.base};
      const stage=Number(sprite.slice(5))||0;
      const art=SwordArt.get(SwordArt.sprite(original,stage));
      if(art && item.name?.endsWith(Game.blades.name(original)))return BladeView.swordPortrait(art);
    }
    if(sprite)return '<span class="gear-portrait" aria-hidden="true" style="background-image:url(assets/'+sprite+'-sheet.png)"></span>';
    const cell=materialCells[key]||materialCells[item.type];
    return cell?atlas(...cell):atlas(2,0);
  }
  // Persistent scene controls are held across the application's screen render.
  // A flight's 24ms paint never recreates the button, list or its keyboard focus.
  function beforeRender(){
    const guideButton=document.activeElement?.closest('.journey-guide button, .journey-boss-button');
    guideFocus=guideButton?.dataset.arg || guideButton?.dataset.mapAction || '';
    const dock=document.querySelector('[data-field-bag-dock]'),reader=document.querySelector('[data-field-bag-reader]');
    if(dock)fieldBagDock=dock;
    if(reader)fieldBagReader=reader;
    const list=reader?.querySelector('[data-field-bag-list]');
    if(list)fieldBagScroll={top:list.scrollTop,left:list.scrollLeft};
    const focus=document.activeElement;
    fieldBagFocus=focus&&(dock?.contains(focus)||reader?.contains(focus))?focus:null;
    railFocus=focus&&rail?.contains(focus)?focus:null;
    discoveryTitleFocused=focus?.id==='hm-discovery-title';
    levelFocused=focus?.id==='hm-level-title'?'#hm-level-title':focus?.dataset?.levelPick?'[data-level-pick="'+focus.dataset.levelPick+'"]':'';
  }
  function closeFieldBag(focus=false){
    fieldBagOpen=false;
    updateFieldBag();
    FirstForestView.selectGuideTarget();
    if(focus)document.querySelector('[data-field-bag]')?.focus({preventScroll:true});
  }
  function bagItemText(item){
    const gear=gearPickup(item);
    const rarity=item.type==='ember'?lootGrades[item.rarity]:gear?gearRarity[item.rarity]:'';
    const name=rarity&&item.name.startsWith(rarity+' · ')?item.name.slice(rarity.length+3):item.name;
    const meta=[gear?ItemDisplay.metadata(item):'',rarity].filter(Boolean).join(' · ');
    return {name,meta};
  }
  function updateFieldBag(deferRail=false){
    const root=document.querySelector('.hunt-map,.watch-ground');
    if(!root||current()!=='forest'||phonePage()!=='hunt'){
      fieldBagOpen=false;fieldBagKey='';fieldBagDock=null;fieldBagReader=null;fieldBagFocus=null;fieldBagScroll={top:0,left:0};fieldBagItemsSignature='';return;
    }
    const isLegacy=root.matches('.watch-ground'),bag=Game.huntBag(state,isLegacy);
    const dockHost=root.querySelector('[data-field-bag-dock-host]'),readerHost=root.querySelector('[data-field-bag-reader-host]');
    if(!dockHost||!readerHost)return;
    // Do not show a piece in the open field bag while it is still lying on the ground.
    // Read a copy: last.bagItems can be the actual saved receipt.
    if(fieldBagOpen && bag && !isLegacy){
      const pending=drops.filter(d=>d.world && d.mapId===bag.id && !d.pickupSounded);
      if(pending.length){
        const ids=new Set(),counts=new Map();
        for(const d of pending)for(const stone of d.stones||[])
          counts.set('material:각인석',(counts.get('material:각인석')||0)+stone.ore);
        for(const d of pending)for(const item of d.items){
          if(item.itemId)ids.add(item.itemId);
          else if(item.type!=='gold'){
            const key=railKey(item);
            counts.set(key,(counts.get(key)||0)+item.count);
          }
        }
        bag.items=bag.items.filter(item=>!item.itemId || !ids.has(item.itemId)).map(item=>{
          const count=counts.get(railKey(item));
          return count?{...item,count:item.count-count}:item;
        }).filter(item=>item.count>0);
      }
    }
    const key=bag?(isLegacy?'legacy:':'map:')+bag.id:'';
    if(key!==fieldBagKey){
      fieldBagKey=key;fieldBagOpen=false;fieldBagDock=null;fieldBagReader=null;fieldBagFocus=null;fieldBagScroll={top:0,left:0};fieldBagItemsSignature='';
    }
    if(!bag){dockHost.replaceChildren();readerHost.replaceChildren();delete root.dataset.fieldBagOpen;return;}
    if(!fieldBagDock){
      fieldBagDock=document.createElement('div');fieldBagDock.className='field-bag-dock';fieldBagDock.dataset.fieldBagDock='';
      fieldBagDock.innerHTML='<button type="button" class="field-bag-button" data-field-bag data-loot-receiver data-map-action="loot" aria-controls="fieldBagReader" aria-expanded="false" aria-label="이번 사냥 전리품 가방"><img class="field-bag-art" src="assets/hunt/field-bag-open.png" alt=""><i class="field-bag-mouth" data-field-bag-mouth aria-hidden="true"></i><span class="field-bag-label">가방</span><b class="field-bag-got" aria-hidden="true">획득</b></button><div data-field-bag-gold></div>';
    }
    if(!fieldBagReader){
      fieldBagReader=document.createElement('section');fieldBagReader.id='fieldBagReader';fieldBagReader.className='field-bag-reader';fieldBagReader.dataset.fieldBagReader='';
      fieldBagReader.setAttribute('aria-label','이번 사냥에서 획득한 전리품');
      fieldBagReader.innerHTML='<div class="field-bag-reader-heading"><b>이번 사냥 전리품</b><small data-field-bag-status></small></div><button type="button" class="field-bag-close" data-field-bag-close aria-label="전리품 닫기">×</button>'+railFilterRow()+'<div class="field-bag-racks" data-field-bag-racks hidden></div><div class="field-bag-list" data-field-bag-list tabindex="0" role="list" aria-label="획득한 물건"></div><p class="field-bag-empty" data-field-bag-empty>아직 주운 물건 없음</p>';
    }
    syncRailFilters(isLegacy);
    const racks=isLegacy?[]:InventoryView.rackLines(state),rackRow=fieldBagReader.querySelector('[data-field-bag-racks]');
    const rackHTML=racks.length?'<p>'+racks.join('<br>')+''+rackFate()+'</p><button type="button" class="action" data-salvage-hunt>장비 정리</button>':'';
    if(rackRow.dataset.content!==rackHTML){rackRow.innerHTML=rackHTML;rackRow.dataset.content=rackHTML;}
    rackRow.hidden=!racks.length;
    fieldBagDock.querySelector('.field-bag-label').textContent=racks.length?'가득':'가방';
    const oldList=fieldBagReader.querySelector('[data-field-bag-list]');
    if(fieldBagReader.isConnected)fieldBagScroll={top:oldList.scrollTop,left:oldList.scrollLeft};
    if(fieldBagDock.parentElement!==dockHost)dockHost.replaceChildren(fieldBagDock);
    if(fieldBagReader.parentElement!==readerHost)readerHost.replaceChildren(fieldBagReader);
    if(fieldBagDock.dataset.bagId!==bag.id)fieldBagDock.dataset.bagId=bag.id;
    const gold=fieldBagDock.querySelector('[data-field-bag-gold]'),goldHTML=!isLegacy && stagedRules(state)?'':HuntWatch.goldTally(state,isLegacy);
    if(gold.dataset.content!==goldHTML){gold.innerHTML=goldHTML;gold.dataset.content=goldHTML;}
    const list=fieldBagReader.querySelector('[data-field-bag-list]');
    // A closed bag does not build its inventory. While open, unchanged receipts
    // reuse every image, glyph and attribute through ordinary combat renders.
    if(fieldBagOpen){
      const signature=JSON.stringify(bag.items);
      if(signature!==fieldBagItemsSignature){
        const rows=new Map([...list.children].map(row=>[row.dataset.bagKey,row])),occurrences=new Map(),seen=new Set();
        bag.items.forEach((item,index)=>{
          const identity=JSON.stringify([item.type,item.name,item.rarity,item.kind,item.n,item.icon,item.grade,item.itemLevel]);
          const occurrence=occurrences.get(identity)||0;occurrences.set(identity,occurrence+1);
          const key=identity+':'+occurrence;seen.add(key);
          let row=rows.get(key);
          if(!row){row=document.createElement('div');row.className='field-bag-item';row.dataset.bagKey=key;row.setAttribute('role','listitem');list.append(row);}
          row.dataset.bagItem=String(index);
          const {name,meta}=bagItemText(item);
          const content='<span class="field-bag-item-art" aria-hidden="true">'+pickupArt(item)+'</span><span class="field-bag-item-copy"><b>'+html(name)+'</b>'+(meta?'<small>'+html(meta)+'</small>':'')+'</span><strong>×'+fmt(item.count)+'</strong>';
          if(row.dataset.content!==content){row.innerHTML=content;row.dataset.content=content;}
          row.dataset.rarity=item.rarity||'';row.dataset.lootFamily=lootIdentity(item).family;
          row.setAttribute('aria-label',pickupLabel(item));
        });
        for(const row of [...list.children])if(!seen.has(row.dataset.bagKey))row.remove();
        fieldBagItemsSignature=signature;
      }
    }
    const active=isLegacy?HuntWatch.active:playing;
    const run=isLegacy?state.hunt:Game.mapStatus(state).run;
    const choosing=isLegacy?run?.exploration||state.artisanCache?.status==='pending':run?.event;
    const revealed=!isLegacy && Game.mapRules.discovery?.(run)?.selected != null;
    const statusText=(revealed?'발견 결과':choosing?'선택 대기':run?.powerHeld?'전투 준비':active?'사냥 중':run?'멈춤':'사냥 종료')+(bag.partial?' · 기록분':'');
    const statusNode=fieldBagReader.querySelector('[data-field-bag-status]');
    if(statusNode.textContent!==statusText)statusNode.textContent=statusText;
    const empty=fieldBagReader.querySelector('[data-field-bag-empty]');
    if(empty.hidden!==(bag.items.length>0))empty.hidden=bag.items.length>0;
    const button=fieldBagDock.querySelector('[data-field-bag]');
    if(button.getAttribute('aria-expanded')!==String(fieldBagOpen))button.setAttribute('aria-expanded',String(fieldBagOpen));
    fieldBagReader.hidden=!fieldBagOpen;root.dataset.fieldBagOpen=String(fieldBagOpen);
    placeFieldBag(root,isLegacy);
    if(!isLegacy){
      FirstForestView.placeGuideCard();
      FirstForestView.selectGuideTarget();
    }
    if(fieldBagFocus?.isConnected){fieldBagFocus.focus({preventScroll:true});fieldBagFocus=null;}
    // Detached scroll containers can report zero until their measured header
    // slot exists again. Restore after placement and focus, not before them.
    list.scrollTop=fieldBagScroll.top;list.scrollLeft=fieldBagScroll.left;
    if(rail&&!isLegacy&&!deferRail)updateRail();
    refreshDiscoveryClock();
  }
  function placeFieldBag(root,isLegacy){
    if(!fieldBagDock)return;
    const bounds=root.getBoundingClientRect();
    fieldBagDock.dataset.legacy=String(isLegacy);
    if(isLegacy){
      const player=root.querySelector('.player>.watch-readout')?.getBoundingClientRect();
      const controls=root.querySelector('.watch-home-actions')?.getBoundingClientRect();
      let y=player?player.top-bounds.top+18:bounds.height-105;
      if(controls)y=Math.min(y,controls.top-bounds.top-36);
      let left=clamp((player?player.right-bounds.left+52:Math.min(bounds.width*.65,bounds.width-116))-22,4,bounds.width-141),top=y-16;
      if(player){
        left=clamp(player.right-bounds.left+6,4,bounds.width-112);
        fieldBagDock.style.width='112px';
        top=player.top-bounds.top-4;
      }else fieldBagDock.style.width=Math.max(133,Math.min(184,bounds.width-left))+'px';
      if(controls)top=Math.min(top,controls.top-bounds.top-fieldBagDock.offsetHeight-5);
      fieldBagDock.style.left=left+'px';fieldBagDock.style.top=top+'px';fieldBagDock.style.right=fieldBagDock.style.bottom='';
    }else{
      // Main screen (plan §4): the bag stands 8px left of the flask's cell on the same bottom line, and the map's
      // gold is one line 4px over that cell, ending on its right edge. The dock is the box around the three.
      // It hangs from the map's lower right corner, as the cell does, so the bag stays on the cell whatever the
      // map's top does before the next placement.
      const slot=root.querySelector('.hm-flask-slot')?.getBoundingClientRect();
      if(slot){
        fieldBagDock.style.width=slot.width+52+'px';fieldBagDock.style.height=slot.height+20+'px';
        fieldBagDock.style.left=fieldBagDock.style.top='auto';
        fieldBagDock.style.right=bounds.right-slot.right+'px';fieldBagDock.style.bottom=bounds.bottom-slot.bottom+'px';
      }
    }
    const heading=root.querySelector(isLegacy?'.watch-stage':'.hm-heading,.hm-gate-row'),tools=root.querySelector('.hm-tools');
    if(heading){
      const h=heading.getBoundingClientRect(),bottom=tools?tools.getBoundingClientRect().bottom:h.bottom;
      const height=Math.max(44,bottom-h.top),host=root.querySelector('[data-field-bag-reader-host]');
      // RL1 §4: the rail's filter row is added below the heading; the list keeps its own height.
      const filters=!isLegacy&&fieldBagOpen?fieldBagReader?.querySelector('[data-rl-filters]'):null;
      const extra=filters?filters.offsetHeight+(fieldBagReader.querySelector('[data-field-bag-racks]')?.offsetHeight||0):0;
      host.style.top=h.top-bounds.top+'px';host.style.height=height+extra+'px';host.dataset.compact=String(height<72);
    }
    if(isLegacy){
      const link=document.querySelector('#screen>[data-map-action="maps"]');
      if(link&&heading){link.classList.add('field-bag-map-link');heading.append(link);}
      const hint=root.querySelector('.watch-arena .watch-motion-hint');
      if(hint&&heading)heading.append(hint);
    }
  }
  function fieldBagReceipt(root,receiving,age,motion){
    const button=root.querySelector('[data-field-bag]');
    if(!button)return;
    if(button.dataset.received!==String(receiving))button.dataset.received=String(receiving);
    button.style.setProperty('--receive-scale',receiving&&motion?1+Math.sin(age/240*Math.PI)*.2:1);
  }
  // ---- RL1 recent loot rail -------------------------------------------------------------
  function railFilterRow(){
    return '<div class="recent-loot-filters" data-rl-filters role="group" aria-label="최근 획득 줄에 보일 것">'+
      RecentLoot.categories.map(name=>'<button type="button" data-rl-filter="'+name+'" aria-pressed="false">'+RecentLoot.names[name]+'</button>').join('')+
      '<small class="recent-loot-off" data-rl-off hidden>최근 줄 꺼짐</small></div>';
  }
  function syncRailFilters(isLegacy){
    const row=fieldBagReader?.querySelector('[data-rl-filters]');
    if(!row)return;
    row.hidden=isLegacy;fieldBagReader.toggleAttribute('data-rl-filtered',!isLegacy);
    const on=railFilter();
    for(const button of row.querySelectorAll('[data-rl-filter]')){
      const pressed=String(on.has(button.dataset.rlFilter));
      if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
    }
    const off=row.querySelector('[data-rl-off]');
    if(off.hidden!==(on.size>0))off.hidden=on.size>0;
  }
  // The bag's identity for one paid row (the ore of a full storage is stacked as 각인석).
  function railKey(item){
    if(item.type==='ember')return 'ember:'+item.n;
    if(item.type==='ore')return 'material:각인석';
    if(item.type==='material')return 'material:'+String(item.name).replace(/ \+1$/,'');
    return [item.type,item.name,item.itemLevel??'',item.rarity].join('|');
  }
  // The rail joins its own sweep. Hidden or restored receipts have no flight.
  function delayReveal(d,add){
    add.at=d.world?Infinity:arrivalOf(d);
    if(d.world)(d.reveals??=[]).push(add);
  }
  function deferRailRow(item,add,now){
    const key=railKey(item);
    for(const d of drops){
      if(arrivalOf(d)<=now || !d.world&&!motionEnabled())continue;
      for(let i=0;i<d.items.length;i++){
        // The receipt already has a unique map, enemy and hit. Only its own flights need claims.
        if(d.claims?.has(i)||railKey(d.items[i])!==key)continue;
        (d.claims??=new Set()).add(i);
        return delayReveal(d,add);
      }
    }
  }
  // Pieces taken apart as they arrived (docs/salvage-awakening/plan.md §6): one cell at the column's floor counts their
  // stones since this page opened, and a press says how many went and why. A reload counts the running map's own.
  const stoneTally={auto:{n:0,stones:0,ore:0},full:{n:0,stones:0,ore:0},adds:[]};
  function tallyStones(items,at){
    for(const item of items||[])if(item?.type==='stone'){
      const row=stoneTally[item.why==='full'?'full':'auto'];
      row.n++;row.stones+=item.count;row.ore+=item.ore;
      stoneTally.adds.push({at,count:item.count});
    }
  }
  function stoneRow(now){
    const count=stoneTally.adds.reduce((sum,add)=>sum+(add.at<=now?add.count:0),0);
    if(stoneTally.adds.length>60 && count){
      stoneTally.adds=[{at:now,count},...stoneTally.adds.filter(add=>add.at>now)];
    }
    return count?{id:'stone',ids:['stone'],key:'stone',item:flown({type:'stone',count}),count}:null;
  }
  const stoneText=()=>[['auto','자동 분해'],['full','가득 참']].filter(([key])=>stoneTally[key].n).map(([key,word])=>
    word+' '+fmt(stoneTally[key].n)+'개 · '+InventoryView.gainText(stoneTally[key])).join('\n');
  // What happens to the next piece for each full rack: past its spare slots even a rare one is taken apart.
  function rackFate(){
    const full=Game.rackStatus(state).filter(row=>row.count>=row.capacity);
    const over=full.filter(row=>row.used>=row.spare),rest=full.filter(row=>row.used<row.spare);
    const names=(rows,tail)=>rows.length?'<small>'+(over.length?rows.map(row=>row.name).join('·')+': ':'')+tail+'</small>':'';
    return names(over,'<b>레어·유니크도 모두 분해</b>')+names(rest,'일반·매직은 분해 · 레어·유니크·더 좋은 장비는 예비 칸(겹치는 일반 제외)');
  }
  // A rack at its number (plan §6): the words under the boss gauge, and what stops a first challenge.
  function rackWords(s){
    const full=Game.rackStatus(s).filter(row=>row.count>=row.capacity).sort((a,b)=>b.used-a.used);
    if(!full.length)return '';
    const row=full[0],more=full.length>1?' 외 '+(full.length-1)+'곳':'';
    return row.used>=row.spare?row.name+' 보관함'+more+'에 자리가 없습니다 · 새 장비는 분해됨':row.name+' 보관함'+more+' 가득 · 예비 '+fmt(row.used)+' / '+fmt(row.spare);
  }
  const rackFull=s=>Game.rackStatus(s).some(row=>row.used>=row.spare);
  function observeRecent(){
    if(!document.querySelector('.hunt-map'))return;
    const seeding=!recentLog.ready;
    if(seeding && !stoneTally.adds.length)tallyStones(Game.mapStatus(state).run?.pickups,performance.now());
    RecentLoot.observe(recentLog,Game.mapStatus(state),railFilter());
    const now=performance.now(),live=new Set();
    for(const entry of recentLog.entries){
      live.add(entry.id);
      let row=railLedger.get(entry.id);
      if(!row){row={total:0,adds:[]};railLedger.set(entry.id,row);}
      if(entry.count>row.total){
        const add={at:now,count:entry.count-row.total,quiet:seeding};
        if(!seeding)deferRailRow(entry.item,add,now);
        row.adds.push(add);row.total=entry.count;
      }
      // Keep pending flights and the one-second arrival highlight, including filtered stones.
      for(let i=row.adds.length-1;i>=0;i--)if(now-row.adds[i].at>=1000)row.adds.splice(i,1);
    }
    for(const id of railLedger.keys())if(!live.has(id))railLedger.delete(id);
  }
  function railShown(entry,now){
    const row=railLedger.get(entry.id);
    if(!row)return entry.count;
    return row.adds.reduce((sum,add)=>sum-(add.at>now?add.count:0),row.total);
  }
  // RL2 §R2-3: one fixed column of buttons over the forest. Its place depends on the screen size only:
  // it is measured from the bottom group's bottom edge, which is the same in every hunt state, so a pack, a boss, a
  // find or a result never moves it. The bottom clears my health where it stands highest (a lost map's
  // result, above the entry line): 8px there, 27px (24px on a short screen) above it in a fight.
  // The column ends above the guide card in every size (the room was measured for the 전투 성장 button, gone with GT1).
  const railFloorGap=174;
  function railLayout(root){
    const b=root.getBoundingClientRect(),base=root.querySelector('.hm-base')?.getBoundingClientRect();
    const floor=Math.round((base?base.bottom-b.top:root.clientHeight)-railFloorGap);
    const limit=railLimit(root);
    return {cells:Array.from({length:limit},(_,i)=>({top:floor-(i+1)*railCell})),floor,limit};
  }
  // On the narrow phone the full rack's words and their button reach the column's upper rows.
  function railLimit(root){return root.clientWidth<340?(root.querySelector('.journey-gate-note button')?3:railLimitNarrow):railLimitWide;}
  const railLimitWide=8,railLimitNarrow=4;
  function railKeyOf(root){return [root.clientWidth,root.clientHeight,innerWidth,innerHeight,railLimit(root)].join('|');}
  // What a press on this row does (RL2 §R2-4): the detail of the owned item, or a short note.
  function railTarget(item){
    if(item.icon==='stone')return {kind:'stone'};
    if(!['weapon','armor','outfit'].includes(item.type))return {kind:'info'};
    if(Game.firstJourney.growing(state))return {kind:'info'};
    if(!item.itemId)return {kind:'unrecorded'};
    const entry=RecentLoot.owned(Game.forgeItems.list(state),item);
    return entry?{kind:'detail',key:ForgeItemView.detailKey(entry)}:{kind:'gone'};
  }
  const railSuffix={stone:' · 자동 분해 요약',detail:' · 장비 상세',info:' · 정보',gone:' · 보관함에 없음',unrecorded:' · 상세 기록 없음'};
  let railNoteTimer=0;
  function railNote(cell,text){
    const note=rail?.querySelector('[data-rl-note]'),root=document.querySelector('.hunt-map');
    if(!note||!root)return;
    clearTimeout(railNoteTimer);
    note.textContent=text;note.hidden=false;
    note.style.top=(parseFloat(cell.style.top)+railCell/2)+'px';
    const slot=root.querySelector('[data-hunt-pickups]');
    if(slot)slot.textContent=text;
    railNoteTimer=setTimeout(()=>{note.hidden=true;},2500);
  }
  function updateRail(){
    clearTimeout(railTimer);
    const root=document.querySelector('.hunt-map'),host=root?.querySelector('[data-recent-loot-host]');
    if(!host){railEdge=0;return;}
    if(!rail){
      rail=document.createElement('div');rail.className='recent-loot-rail';rail.dataset.recentLoot='';rail.setAttribute('role','group');
      rail.innerHTML='<p class="recent-loot-note" data-rl-note hidden aria-hidden="true"></p>';
    }
    if(rail.parentElement!==host)host.replaceChildren(rail);
    // Measured again only when the screen size changes (RL2 §R2-3).
    const key=railKeyOf(root);
    if(key!==railLayoutKey){railLayoutKey=key;railCells=railLayout(root);rail.dataset.rlLayout=JSON.stringify({floor:Math.round(railCells.floor),limit:railCells.limit});}
    const on=railFilter(),now=performance.now(),motion=motionEnabled();
    // A discovery's three finds and a level-up's three cells (.hm-level-pick is also .hm-discovery-slot, HL1 PD) both
    // stand where the rail would: the rule clock is stopped in both, so the rail has nothing new to show until a pick.
    // A result's choices do the same on the narrowest screen (a lost map's two buttons at 320): they are the next press, so the rail gives way.
    const finding=[...root.querySelectorAll('.hm-discovery-slot,.hm-trophy .hm-choice button')].some(slot=>{const box=slot.getBoundingClientRect();return box.width>0&&box.left-root.getBoundingClientRect().left<railRight;});
    // The rail returns with what the boss shower brought when it reaches the bag.
    const finale=drops.some(d=>d.finale&&now>=d.at&&now<(d.world?arrivalOf(d):endOf(d)));
    const free=railCells.cells,limit=free.length;
    const shown={entries:recentLog.entries.filter(entry=>entry.item.icon!=='stone').map(entry=>({...entry,count:railShown(entry,now)})).filter(entry=>entry.count>0)};
    // Even when all filters are off, compact old salvage payments during long hunts.
    const tally=on.size||stoneTally.adds.length>60?stoneRow(now):null;
    const stones=on.size?tally:null;
    const rows=on.size?RecentLoot.visible(shown,on,limit-(stones?1:0)):[];
    if(stones)rows.push(stones);
    // The open growth panel stands where the column does; its choices are the next press.
    const hidden=!on.size||finding||finale||!!fieldGrowthView||!rows.length;
    rail.hidden=hidden;
    root.toggleAttribute('data-rail-shown',!hidden);
    railEdge=hidden?0:railRight+2;
    const summary=RecentLoot.summary(rows);
    if(rail.getAttribute('aria-label')!==summary)rail.setAttribute('aria-label',summary);
    // Existing cells keep their nodes (R1): only a new row is created, and the oldest leaves at the top.
    const reader=fieldBagOpen?root.querySelector('[data-field-bag-reader-host]'):null,rootTop=root.getBoundingClientRect().top;
    const readerBox=reader?{top:reader.getBoundingClientRect().top-rootTop,bottom:reader.getBoundingClientRect().bottom-rootTop}:null;
    const existing=new Map([...rail.querySelectorAll('[data-rl-id]')].map(cell=>[cell.dataset.rlId,cell])),seen=new Set();
    rows.forEach((row,index)=>{
      const id=String(row.id),slot=free[rows.length-1-index];
      seen.add(id);
      let cell=existing.get(id);
      if(!cell){
        const item=row.item,{family,rank,light}=lootIdentity(item),unique=RecentLoot.category(item)==='unique';
        const level=unique?3:family==='ember'?rank:family==='gear'?rank:0;
        cell=document.createElement('button');cell.type='button';cell.className='recent-loot-cell';cell.dataset.rlId=id;
        cell.dataset.rlFamily=family;cell.dataset.rlRank=String(level);cell.dataset.rlInterest=String(RecentLoot.interest(item));
        cell.style.setProperty('--rl-light',light);
        cell.innerHTML='<span class="recent-loot-plate" aria-hidden="true"></span><span class="recent-loot-art" aria-hidden="true">'+pickupArt(item)+'</span>'+(unique?'<i class="recent-loot-spark" aria-hidden="true"></i>':'')+
          (item.type==='ember'?'<b class="recent-loot-n" aria-hidden="true">'+item.n+'</b>':'')+'<b class="recent-loot-count" aria-hidden="true"></b><b class="recent-loot-gone" aria-hidden="true">없음</b>';
        // A new rare or better row lights briefly when it arrives; reduced motion shows it still.
        if(motion&&level>=2&&rows.length>0&&railLedger.get(row.ids.at(-1))?.adds.some(add=>!add.quiet&&now-add.at<1000))cell.dataset.rlArrive=String(now);
        rail.append(cell);
      }
      cell.rlItem=row.item;cell.rlCount=row.count;
      const count=row.count>1?'×'+fmt(row.count):'';
      const counter=cell.querySelector('.recent-loot-count');
      if(counter.textContent!==count)counter.textContent=count;
      // A salvaged or sold item stays in the column, dimmed and marked (RL2 §R2-4).
      const target=railTarget(row.item),gone=String(target.kind==='gone');
      if(cell.dataset.rlGone!==gone)cell.dataset.rlGone=gone;
      const label=pickupLabel({...row.item,count:row.count})+railSuffix[target.kind];
      if(cell.getAttribute('aria-label')!==label)cell.setAttribute('aria-label',label);
      const top=slot.top+'px';
      if(cell.style.top!==top)cell.style.top=top;
      cell.style.left=railLeft+'px';
      // The open loot reader is drawn over the rail: a cell under it is covered, not seen through it.
      const covered=String(!!readerBox&&slot.top<readerBox.bottom&&slot.top+railCell>readerBox.top);
      if(cell.dataset.rlCovered!==covered)cell.dataset.rlCovered=covered;
      if(cell.dataset.rlArrive){
        const age=now-Number(cell.dataset.rlArrive);
        if(age>1200||!motion)delete cell.dataset.rlArrive;
        else cell.style.setProperty('--rl-arrive-age','-'+Math.round(age)+'ms');
      }
    });
    for(const [id,cell] of existing)if(!seen.has(id))cell.remove();
    // Keyboard order: oldest (top) first, the newest last, just before the hunt's own buttons.
    const order=rows.map(row=>rail.querySelector('[data-rl-id="'+row.id+'"]'));
    if(order.some((cell,i)=>rail.querySelectorAll('[data-rl-id]')[i]!==cell))for(const cell of order)rail.append(cell);
    if(railFocus?.isConnected&&rail.contains(railFocus)&&document.activeElement!==railFocus&&!modal)railFocus.focus({preventScroll:true});
    railFocus=null;
    keepBarsBesideRail(root);
    // Wake at the next arrival at the bag.
    const finaleEnd=drops.filter(d=>d.finale).map(endOf);
    const next=Math.min(...[...[...railLedger.values(),stoneTally].flatMap(row=>row.adds.map(add=>add.at)),...finaleEnd,...drops.filter(d=>d.finale).map(d=>d.at)].filter(at=>at>now));
    if(Number.isFinite(next))railTimer=setTimeout(updateRail,Math.max(1,Math.ceil(next-now)+1));
  }
  // RL2 §R2-3 / C2: an enemy's health bar is read, so it stands beside the column, never under a plate.
  function keepBarsBesideRail(root){
    const bars=root.querySelectorAll('.hm-mob-hp');
    if(!bars.length)return;
    const b=root.getBoundingClientRect(),cells=railEdge?[...rail.querySelectorAll('.recent-loot-cell')].filter(c=>c.dataset.rlCovered!=='true'):[];
    const top=cells.length?Math.min(...cells.map(c=>parseFloat(c.style.top))):Infinity,bottom=railCells.floor;
    for(const bar of bars){
      bar.style.removeProperty('margin-left');
      if(!cells.length)continue;
      const r=bar.getBoundingClientRect(),left=r.left-b.left;
      if(left<railEdge&&r.bottom-b.top>top&&r.top-b.top<bottom)bar.style.marginLeft=(railEdge-left)+'px';
    }
  }
  document.addEventListener('click',e=>{
    const cell=e.target.closest?.('.recent-loot-cell');
    if(!cell||!cell.rlItem)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!ready||storageError||modal)return;
    const target=railTarget(cell.rlItem);
    if(target.kind==='detail'){
      // RL2 §R2-5: only this detail lets the hunt continue behind it.
      RecentLoot.railOpened(railGuard,target.key);
      showModal(target.key,cell);
      return;
    }
    railNote(cell,target.kind==='stone'?stoneText():target.kind==='info'?pickupLabel({...cell.rlItem,count:cell.rlCount}):
      target.kind==='gone'?'보관함에 없음 · 분해·판매한 장비':'상세 기록 없음');
  });
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('[data-rl-filter]');
    if(!button)return;
    e.preventDefault();e.stopImmediatePropagation();
    const on=railFilter(),name=button.dataset.rlFilter;
    if(on.has(name))on.delete(name);else on.add(name);
    prefs.recentLootFilter=RecentLoot.categories.filter(category=>on.has(category));
    savePrefs();
    syncRailFilters(false);
    // The row below the heading may have gained or lost the note.
    const root=document.querySelector('.hunt-map');
    if(root)placeFieldBag(root,false);
    updateRail();
  });
  function dropSound(group,phase){
    if(!prefs.sound)return;
    if(phase==='drop'){GameSound.play('loot-drop',0,true);return;}
    const selected=selectLoot(group);
    if(!selected)return;
    const items=group.flatMap(drop=>drop.items);
    // Keep one texture even in a full boss purse. A proof or shard can then
    // be heard alongside the equipment instead of always hearing the first ore.
    const materialRank=item=>item.rarity==='unique'?2:item.rarity==='rare'?1:0;
    let material=null;
    for(const entry of items)if(entry.type!=='gold' && !important(entry) &&
        (!material || materialRank(entry)>materialRank(material)))material=entry;
    const gold=items.find(item=>item.type==='gold');
    const item=selected.family==='material' ? material || selected.item : selected.item;
    const secondary=(item===material ? gold : material || gold);
    const kind=important(item)?(item.type==='ember'?'loot-ember':'loot-gear'):(item.type==='gold'?'loot-gold':'loot-material');
    GameSound.play(kind,0,true,item.rarity,item,secondary===item?null:secondary||null);
  }
  function rarityFx(item,layout,age,point,focus,motion,unit,protectedHealth){
    const identity=lootIdentity(item),{family,rank,light}=identity;
    if(family==='material'||family==='gear'&&!rank)return '';
    const received=age>=pickupAt;
    if(received&&!focus)return '';
    if(received&&age>=pickupAt+(rank===3?600:rank===2?380:240))return '';
    const stage=!motion?(received?'receipt':'rest'):received?'receipt':age<dropFor?'anticipation':age<dropFor+140?'landing':age<flyAt?'rest':'flight';
    const effect=family==='ember'?(rank===3?'ember-bloom':rank===2?'ember-flare':'ember-core'):rank===3?'metal-crown':rank===2?'metal-burst':'metal-glint';
    // An ordinary ember keeps its own bright core, without a large outer bloom.
    // Only the one winning item in a simultaneous batch gets the full accent.
    const emphasis=focus?1:.36;
    let energy=motion?(stage==='anticipation'?(rank===3?Math.sin(clamp(age/dropFor,0,1)*Math.PI)*.85:.15):stage==='landing'?1-clamp((age-dropFor)/220,0,1)*.3:stage==='rest'?(rank===3?.64:rank===2?.48:.34):stage==='flight'?.70:Math.pow(1-clamp((age-pickupAt)/(rank===3?600:rank===2?380:240),0,1),1.3)):.64;
    energy*=emphasis;
    const size=received?(rank===3?76:rank===2?64:50):Math.min(144,layout.size*(rank===3?2.3:rank===2?1.9:1.16));
    const expansion=motion&&stage==='landing'?clamp((age-dropFor)/150,0,1):received&&motion?clamp((age-pickupAt)/300,0,1):.55;
    const rotate=motion?(age-(received?pickupAt:dropFor))*(family==='ember'?.08:.025):0;
    const pieces=[];
    if(family==='gear'){
      if(rank>=2)pieces.push('<i class="hunt-loot-metal-ring" style="transform:translate(-50%,-50%) scale('+(.38+expansion*.62)+',.32);opacity:'+energy.toFixed(3)+'"></i>');
      const count=rank===3?6:rank===2?4:2;
      for(let n=0;n<count;n++){
        const angle=n*360/count+(rank===3?30:45),radius=(rank===3?size*.42:rank===2?size*.37:size*.32)*(received?.76:1);
        const flare=stage==='anticipation'&&rank===3?1-expansion:expansion;
        pieces.push('<i class="hunt-loot-metal-facet" style="--facet-angle:'+(angle+rotate)+'deg;--facet-distance:'+(radius*(.72+flare*.28))+'px;--facet-length:'+(rank===3?25:rank===2?17:9)+'px;opacity:'+energy.toFixed(3)+'"></i>');
      }
      const frame=stage==='landing'?Math.min(6,Math.floor((age-dropFor)/25)):stage==='receipt'?Math.min(6,Math.floor((age-pickupAt)/45)):2;
      pieces.push('<i class="hunt-loot-metal-spark" style="background-position:'+clamp(frame,0,6)*100/7+'% 80%;opacity:'+energy.toFixed(3)+';transform:translate(-50%,-50%) scale('+(rank===3?1:.72)+')"></i>');
    }else{
      pieces.push('<i class="hunt-loot-ember-heart" style="opacity:'+(energy*(rank?1:.26)).toFixed(3)+';transform:translate(-50%,-50%) scale('+(motion?.86+.14*Math.sin(age/(rank===3?42:75)):1)+')"></i>');
      const count=rank===3?6:rank===2?3:2;
      for(let n=0;n<count;n++){
        const angle=n*360/count+rotate,reach=rank===3?size*.42:rank===2?size*.36:size*.15;
        pieces.push('<i class="hunt-loot-ember-petal" style="--petal-angle:'+angle+'deg;--petal-distance:'+(reach*(.72+expansion*.28))+'px;--petal-size:'+(rank===3?30:rank===2?21:7)+'px;opacity:'+(energy*(rank?1:.32)).toFixed(3)+'"></i>');
      }
      if(rank>=2&&stage==='flight')pieces.push('<i class="hunt-loot-ember-tail" style="opacity:'+energy.toFixed(3)+';transform:translate(-50%,-50%) rotate('+(rotate*.5-30)+'deg)"></i>');
    }
    const clipped=protectedHealth&&point[0]-size/2<protectedHealth.right&&point[0]+size/2>protectedHealth.left?Math.max(0,point[1]+size/2-protectedHealth.top+5):0;
    return '<span class="hunt-loot-fx" data-loot-effect="'+effect+'" data-loot-stage="'+stage+'" data-drop-unit="'+html(unit)+'" data-loot-item-index="'+layout.index+'" data-rarity="'+html(item.rarity)+'"'+lootData(item,focus,motion)+' style="left:'+point[0].toFixed(2)+'px;top:'+point[1].toFixed(2)+'px;width:'+size+'px;height:'+size+'px;clip-path:inset(0 0 '+clipped+'px 0);--loot-light:'+light+';--loot-energy:'+energy.toFixed(3)+'">'+pieces.join('')+'</span>';
  }
  function lootPoint(d,arena){
    const W=arena.clientWidth,H=arena.clientHeight;
    if(d.legacy)return [W*.65,H*.67];
    // The forest camera can finish panning after the receipt was issued.
    // Use the defeated unit's projected feet at contact, then keep the flight in HUD space.
    const cue=d.forestCue;
    if(cue?.forestPoint){
      const [x,y,,h]=cue.pose,look=ForestEncounter.focus;
      return [W*x/100+look.x,Math.min(H-18,H*(1-(y+.06*h)/100)+look.y)];
    }
    const [x,y,w,h]=d.pose,[ratio]=bodies[d.kind]||bodies.tree;
    const height=Math.min(W*w/100/ratio,H*h/100);
    return [W*x/100,Math.min(H-18,H*(1-y/100-h/200)+height*.44)];
  }
  function prepareDrop(d,arena,root){
    if(d.layout)return;
    const a=arena.getBoundingClientRect(),r=root.getBoundingClientRect();
    const player=root.querySelector('.player>.watch-readout')?.getBoundingClientRect();
    const W=d.legacy?arena.clientWidth*.72:arena.clientWidth;
    let H=d.legacy&&player?Math.min(arena.clientHeight,player.top-a.top-88):arena.clientHeight;
    const source=lootPoint(d,arena),offset=[a.left-r.left,a.top-r.top];
    const map=Game.mapStatus(state);
    d.finale=(!d.legacy&&map.last?.id===d.mapId&&map.last.won)||d.legacy&&d.items.length>=6;
    if(d.finale)H-=22;
    d.origin=[source[0]+offset[0],source[1]+offset[1]];
    const majors=d.items.map((item,i)=>important(item)?i:-1).filter(i=>i>=0);
    const minors=d.items.map((item,i)=>!important(item)?i:-1).filter(i=>i>=0);
    d.layout=d.items.map((item,i)=>{
      let x,y,size,noteWidth,caption=null,number=0;
      if(d.finale){
        if(important(item)){
          const n=majors.indexOf(i),rows=Math.ceil(majors.length/2),column=n%2;
          const captionBack=H-clamp(H*.26,82,100);
          const back=H<330?H-58:captionBack,front=H-(H<330?36:48);
          const depth=Math.floor(n/3),columns=Math.min(3,majors.length-depth*3);
          // Actual bodies lie on the visible clearing. Captions above them are
          // only text; they no longer double as an airborne inventory rack.
          size=clamp(H*.115,38,58)*(depth?1.08:.96);
          x=W*(n%3+.5)/Math.max(1,columns)+(n%2?3:-3);
          y=(depth?front:back)+(n%3===1?4:0);
          noteWidth=(W-12)/2-8;
          const rowHeight=Math.min(52,Math.max(24,(captionBack-size/2-76)/Math.max(1,rows)));
          caption=[6+column*(W-12)/2+offset[0],65+Math.floor(n/2)*rowHeight+rowHeight/2+offset[1]];
          number=n+1;
        }else{
          const n=minors.indexOf(i),space=(W-28)/Math.max(1,minors.length);
          x=14+space*(n+.5);y=H-12;size=20;noteWidth=Math.max(32,space-2);
        }
      }else{
        const space=d.items.length>2?46:52,extent=(d.items.length-1)*space/2;
        const center=clamp(d.legacy?W*.32:source[0],extent+35,W-extent-35);
        x=center+(i-(d.items.length-1)/2)*space;
        size=item.type==='ember'?48:important(item)?62:item.type==='gold'?34:30;
        y=Math.min(H-size/2-9,source[1]+(i%2?-7:0));noteWidth=important(item)?Math.min(150,W*.31):78;
      }
      const floor=[x+offset[0],y+offset[1]];
      const angle=((Number(d.enemyId)||7)*17+i*47)%43-21;
      return {floor,size,noteWidth,angle,index:i,caption,number};
    });
  }
  function lootReceiverPoint(a,root){
    const mouth=root.querySelector('[data-field-bag-mouth]')?.getBoundingClientRect();
    if(mouth)return [mouth.left+mouth.width/2-a.left,mouth.top+mouth.height/2-a.top];
    const player=root.querySelector('.hm-player,.player>.watch-readout');
    const p=player?.getBoundingClientRect();
    if(p&&root.matches('.watch-ground'))return [p.left-a.left+p.width*.55,p.top-a.top-62];
    const x=p?clamp(p.right-a.left+56,42,a.width-36):a.width*.38;
    const y=p?p.top-a.top+13:a.height-7;
    return [x,y];
  }
  // Keep the four layers tied to this scene. A full render or clearPickups discards them.
  function updateLootLayer(layer,markup,event){
    if(layer.lootMarkup===markup&&layer.lootEvent===event)return;
    layer.innerHTML=markup;
    layer.lootMarkup=markup;
    layer.lootEvent=event;
  }
  // WD1. Keep separate equipment rolls, but count each material only once on the ground.
  function worldNotes(rows,host){
    const grouped=new Map();
    for(const row of rows){
      const {item}=row;
      const key=important(item)?row:item.type==='gold'?'gold':'material:'+item.name;
      const prior=grouped.get(key);
      if(prior)prior.item.count+=item.count;
      else grouped.set(key,{...row,item:{...item}});
    }
    const priority=({item})=>important(item)?3+lootIdentity(item).rank:item.type==='gold'?0:item.rarity==='rare'||item.icon==='stone'?2:1;
    const entries=[...grouped.values()].sort((a,b)=>priority(b)-priority(a));
    // A merged material keeps its first landing site, even as the quantity grows.
    host.noteLayouts=entries.map(row=>row.layout);
    return entries.map(({item,x,y,unit,data})=>{
      const grade=gearPickup(item)?gearRarity[item.rarity]:item.type==='ember'?lootGrades[item.rarity]:item.type==='skill'?'스킬':'';
      const name=grade&&!item.name.startsWith(grade+' ')?grade+' '+item.name:item.name.replace(' · ',' ');
      const text=item.type==='gold'?fmt(item.count)+' G':name+(item.count>1?' ×'+fmt(item.count):'');
      return '<span class="hunt-loot-note hunt-world-note" data-pickup="'+html(item.type)+'" data-drop-unit="'+html(unit)+'" data-received="false" data-rarity="'+html(item.rarity)+'"'+data+
        ' data-x="'+Math.round(x)+'" data-y="'+Math.round(y)+'" aria-label="'+html(pickupLabel(item))+'">'+html(text)+'</span>';
    }).join('');
  }
  // Store the ground coordinate once. Only the flight uses a fixed screen-space origin.
  function groundOrigin({base,shiftX,shiftY}){
    return [base[0]+shiftX,base[1]+shiftY];
  }
  function projectGroundLoot(arena,layout){
    const point=ForestEncounter.groundPosition(arena,layout.pin);
    if(!point)return;
    layout.shiftX=point[0]-layout.base[0];
    layout.shiftY=point[1]-layout.base[1];
  }
  function moveGroundLoot(arena,project=true){
    const host=arena.lootHost;
    if(!host?.pins?.length||!host.isConnected)return;
    const [ground,lights,pieces]=host.children;
    for(const {layout,index,fx,flight} of host.pins){
      if(project)projectGroundLoot(arena,layout);
      const x=layout.shiftX.toFixed(2)+'px',y=layout.shiftY.toFixed(2)+'px';
      const shift='translate('+x+','+y+')';
      ground.children[index].style.transform=shift;
      if(!flight){
        pieces.children[index].style.translate=x+' '+y;
        if(fx>=0)lights.children[fx].style.transform=shift;
      }
    }
    if(project)moveWorldNotes(host);
  }
  function paintDrops(now,focusGroups,focused,live){
    const arena=document.querySelector('.hm-scene,.watch-arena[data-fp]');
    if(!arena)return;
    const root=arena.closest('.hunt-map,.watch-ground');
    let host=arena.querySelector('[data-loot-drops]');
    if(!host){host=document.createElement('div');host.className='hunt-loot-drops';host.dataset.lootDrops='';arena.append(host);}
    if(!host.firstElementChild)host.innerHTML='<div class="hunt-loot-ground" aria-hidden="true"></div><div class="hunt-loot-effects" aria-hidden="true"></div><div class="hunt-loot-objects" aria-hidden="true"></div><div class="hunt-loot-notes" data-loot-notes></div>';
    const [ground,lights,pieces,labels]=host.children;
    const motion=motionEnabled()&&!live.some(d=>d.still),W=arena.clientWidth,H=arena.clientHeight;
    const health=root.querySelector('.hm-player,.player>.watch-readout')?.getBoundingClientRect(),bounds=arena.getBoundingClientRect();
    const protectedHealth=health?{left:health.left-bounds.left,right:health.right-bounds.left,top:health.top-bounds.top}:null;
    const scene=root.getBoundingClientRect();
    const rootPoint=point=>[point[0]+scene.left-bounds.left,point[1]+scene.top-bounds.top];
    const railSafe=railEdge?railEdge-(bounds.left-scene.left):0;
    const receiver=lootReceiverPoint(bounds,root),objects=[],notes=[],materialCaptions=[],receivedNotes=[],shadows=[],effects=[],audible=new Map();
    const world=[],pins=[];

    let receiving=false,finale=false,receiveAge=Infinity;
    for(const d of live){
      const age=dropAge(d,now);
      prepareDrop(d,arena,root);finale||=d.finale;
      const origin=rootPoint(d.origin);
      receiving||=age>=pickupAt&&age<pickupAt+240;
      if(age>=pickupAt&&age<pickupAt+240)receiveAge=Math.min(receiveAge,age-pickupAt);
      if(age<pickupAt&&!d.dropSounded){
        const key=lootGroupKey(d),group=focusGroups.get(key);
        group.forEach(drop=>{drop.dropSounded=true;});
        audible.set(key,group);
      }
      const materialNotes=[];
      d.items.forEach((item,i)=>{
        const layout=d.layout[i],land=rootPoint(layout.floor),major=important(item);
        const selected=focused.get(lootGroupKey(d)),focus=major&&selected?.drop===d&&selected.index===i;
        const identity=lootIdentity(item),data=lootData(item,focus,motion);
        const phase=age<dropFor?'scatter':age<flyAt?'rest':age<pickupAt?'fly':'received';
        if(age<pickupAt){
          let pin;
          if(d.world&&!d.still&&!d.finale&&motion){
            layout.pin??=window.ForestEncounter?.groundPin(arena,...land);
            if(layout.pin){
              layout.base=land;
              projectGroundLoot(arena,layout);
              pin={layout,index:objects.length,fx:-1,flight:age>=flyAt};
              pins.push(pin);
            }
          }
          const fall=clamp(age/dropFor,0,1),travel=clamp((age-flyAt)/(pickupAt-flyAt),0,1);
          const flight=clamp(travel/.94,0,1),approach=1-Math.pow(1-flight,3),arc=(major?49:32)+(i%3)*8;
          let x=origin[0]+(land[0]-origin[0])*fall;
          let y=origin[1]-28+(land[1]-origin[1]+28)*fall-4*arc*fall*(1-fall);
          let scale=.65+.35*fall,angle=layout.angle+(1-fall)*(i%2?100:-95);
          if(age>=dropFor){x=land[0];y=land[1];scale=1;angle=layout.angle;}
          if(age>=flyAt){
            const from=layout.pin?(layout.launch??=groundOrigin(layout)):land;
            x=from[0]+(receiver[0]-from[0])*approach;
            y=from[1]+(receiver[1]-from[1])*flight*flight-Math.sin(flight*Math.PI)*(major?55:32);
            const growing=1+.72*Math.sin(travel*Math.PI/2),tuck=clamp((travel-.84)/.16,0,1);
            scale=growing+(1.14-growing)*tuck;
            if(d.legacy){
              // The legacy HP band is wider. Fold into the mouth above it,
              // then descend only after the item fits beside the health text.
              const fold=clamp((travel-.64)/.20,0,1),descent=clamp((travel-.84)/.16,0,1);
              scale=growing+(.68-growing)*fold;
              const high=Math.min(y,receiver[1]-80);
              y=high+(receiver[1]-high)*descent*descent;
            }
            angle=layout.angle*(1-approach);
          }
          if(!motion){x=land[0];y=land[1];scale=1;angle=layout.angle;}
          const shadow=motion?1-travel:1;
          shadows.push('<i class="hunt-loot-shadow" style="left:'+land[0]+'px;top:'+(land[1]+layout.size*.30)+'px;width:'+layout.size*.8+'px;opacity:'+shadow*.46+'"></i>');
          const sheen=identity.family==='gear'&&identity.rank&&age>=dropFor?'<span class="hunt-loot-metal-sheen" style="--sheen-position:'+((motion?(age-dropFor)%280/280:.5)*160-30)+'%;opacity:'+(focus ? .9 : .35)+'">'+pickupArt(item)+'</span>':'';
          objects.push('<span class="hunt-loot-piece" data-drop-unit="'+html(d.enemyId)+'" data-drop-item="'+html(item.type)+'" data-drop-at="'+d.at+'" data-phase="'+(motion?phase:'still')+'" data-rarity="'+html(item.rarity)+'"'+data+' data-origin-x="'+origin[0]+'" data-origin-y="'+origin[1]+'" data-land-x="'+land[0]+'" data-land-y="'+land[1]+'" style="--loot-size:'+layout.size+'px;--loot-light:'+identity.light+';left:'+x.toFixed(2)+'px;top:'+y.toFixed(2)+'px;transform:translate(-50%,-50%) scale('+scale.toFixed(3)+') rotate('+angle.toFixed(2)+'deg)">'+pickupArt(item)+sheen+(layout.number?'<b class="hunt-loot-number">'+layout.number+'</b>':'')+'</span>');
          const effect=rarityFx(item,layout,age,[x,y],focus,motion,d.enemyId,protectedHealth);
          if(effect){
            if(pin)pin.fx=effects.length;
            effects.push(effect);
          }
        }else{
          const effect=rarityFx(item,layout,age,receiver,focus,motion,d.enemyId,protectedHealth);
          if(effect)effects.push(effect);
        }
        if(d.world){
          if(age<pickupAt&&(!motion||age>=dropFor))
            world.push({item,layout,x:land[0],y:land[1]+Math.max(24,layout.size/2)+2,unit:d.enemyId,data});
          return;
        }
        if(((motion?age>=dropFor:age>=0)||item.type==='gold')&&!item.salvaged){
          const received=age>=pickupAt;
          if(d.finale&&!major){
            materialNotes.push('<span class="hunt-loot-note hunt-loot-material-note" data-pickup="'+html(item.type)+'" data-drop-unit="'+html(d.enemyId)+'" data-received="'+received+'" data-rarity="'+html(item.rarity)+'"'+data+' aria-label="'+html(pickupLabel(item)+' 획득')+'">'+html(pickupLabel(item,true))+'</span>');
            return;
          }
          const inline=d.finale&&major,below=false;
          const caption=layout.caption?rootPoint(layout.caption):null;
          // A flying label passes beside the recent loot rail, never across it (RL1 §5).
          const x=inline?caption[0]:clamp(land[0],Math.max(layout.noteWidth/2+3,railSafe+layout.noteWidth/2+2),W-layout.noteWidth/2-3);
          let y=inline?caption[1]:land[1]-layout.size/2-(d.finale?4:major?24:8);
          if(received&&!d.finale){receivedNotes.push({item,unit:d.enemyId,focus});return;}
          notes.push('<span class="hunt-loot-note'+(major?' hunt-loot-important':'')+'" data-pickup="'+html(item.type)+'" data-drop-unit="'+html(d.enemyId)+'" data-received="'+received+'" data-rarity="'+html(item.rarity)+'"'+data+' data-below="'+below+'" data-inline="'+inline+'" aria-label="'+html(pickupLabel(item)+' 획득')+'" style="left:'+x+'px;top:'+y+'px;width:'+layout.noteWidth+'px">'+(layout.number?'<strong>'+layout.number+' · </strong>':'')+html(pickupLabel(item,!major))+'</span>');
        }
      });
      if(materialNotes.length)materialCaptions.push('<div class="hunt-loot-material-caption" data-drop-unit="'+html(d.enemyId)+'" style="left:5px;top:80px;width:'+(d.legacy?W*.72-10:W-10)+'px">'+materialNotes.join('')+'</div>');
    }
    const grouped=new Map();
    for(const row of receivedNotes){
      const key=JSON.stringify([row.item.type,row.item.rarity,row.item.name,row.item.grade,row.item.itemLevel]),prior=grouped.get(key);
      if(prior)prior.item.count+=row.item.count;else grouped.set(key,{...row,item:{...row.item}});
    }
    const recent=[...grouped.values()].sort((a,b)=>Number(important(b.item))-Number(important(a.item)));
    recent.forEach(({item,unit,focus},i)=>notes.push('<span class="hunt-loot-note hunt-loot-receipt" data-pickup="'+html(item.type)+'" data-drop-unit="'+html(unit)+'" data-received="true" data-rarity="'+html(item.rarity)+'"'+lootData(item,focus,motion)+' aria-label="'+html(pickupLabel(item)+' 획득')+'" style="left:'+W*.73+'px;top:'+(H-7-(recent.length-1-i)*32)+'px;width:'+W*.51+'px"><em>획득 </em>'+html(pickupLabel(item))+'</span>'));
    if(root.dataset.lootFinale!==String(finale))root.dataset.lootFinale=String(finale);
    const event=live.map(d=>d.eventKey+':'+d.enemyId).join('|');
    if(!world.length)host.noteLayouts=host.worldLabels=null;
    updateLootLayer(labels,notes.join('')+materialCaptions.join('')+(world.length?worldNotes(world,host):''),event);
    fieldBagReceipt(root,receiving,receiveAge,motion);
    // Combat text can move even when caption markup is identical. Measure it before
    // changing the independent, absolutely positioned flight layers.
    if(!world.length||host.worldLabels?.boxes[0]?.el!==labels.firstElementChild)settleLootNotes(host,root);
    updateLootLayer(ground,shadows.join(''),event);
    updateLootLayer(lights,effects.join(''),event);
    updateLootLayer(pieces,objects.join(''),event);
    arena.lootHost=host;
    host.pins=pins;
    moveGroundLoot(arena,false);
    for(const group of audible.values())dropSound(group,'drop');
  }
  // Only a new receipt or a changed obstacle needs measurements. The moving forest
  // shares these boxes for its whole camera pass, including the flight to the bag.
  function settleWorldNotes(host,root,labels){
    const scene=host.getBoundingClientRect();
    const blocked=[...root.querySelectorAll('.journey-gate,.journey-guide,.hm-player,.field-bag-button,.hm-base button,.hm-choice button,.hm-growth,.hm-trophy>*,.recent-loot-cell,.recent-loot-note:not([hidden]),[data-hit-at]'),
      ...document.querySelectorAll('.journey-cue-hand,.journey-cue-text')].map(el=>{
        const b=el.getBoundingClientRect();
        // hm-damage-rise grows from .86 to 1.16 and rises 10px after the first read.
        const hit=el.hasAttribute('data-hit-at'),dx=hit?b.width*.18:0;
        return {left:b.left-scene.left-dx,right:b.right-scene.left+dx,top:b.top-scene.top-(hit?10+b.height*.27:0),
          bottom:b.bottom-scene.top+(hit?6:0),reason:hit?'hit':'hud'};
      }).filter(b=>b.right-b.left>1&&b.bottom-b.top>1);
    const boxes=labels.map((el,i)=>({el,box:el.getBoundingClientRect(),layout:host.noteLayouts[i],
      x:Number(el.dataset.x),y:Number(el.dataset.y),minor:el.dataset.lootFamily==='material'}));
    let summary=host.querySelector('[data-world-more]');
    if(!summary&&boxes.length>4){
      summary=document.createElement('span');
      summary.className='hunt-world-note';
      summary.dataset.worldMore='';
      summary.hidden=true;
      host.querySelector('[data-loot-notes]').append(summary);
    }
    host.worldLabels={scene,blocked,boxes,summary};
    moveWorldNotes(host);
  }
  function moveWorldNotes(host){
    if(!host?.worldLabels)return;
    const {scene,blocked,boxes,summary}=host.worldLabels;
    const placed=[],occupied=blocked.slice();
    // Test the projected point first. Only a clash can displace it. Recompute from
    // the original point every frame, so a cleared obstacle leaves no drift behind.
    function fit({el,box,x,y,layout,minor}){
      const left=x+(layout?.shiftX||0)-box.width/2,top=y+(layout?.shiftY||0);
      const x0=clamp(left,1,scene.width-box.width-1),y0=clamp(top,24,scene.height+30-box.height);
      const minY=minor&&placed.length>=4?scene.height*.73:24;
      if(y0<minY)return false;
      let best,score=Infinity,reason=left!==x0||top!==y0?'edge':'';
      function tryRow(ty){
        if(ty<minY||ty+box.height>scene.height+30||Math.abs(ty-y0)>score)return;
        const hits=occupied.filter(b=>b.top<ty+box.height+3&&b.bottom>ty-3);
        function tryX(tx){
          if(tx<0||tx+box.width>scene.width)return;
          const blocker=hits.find(b=>b.left<tx+box.width+3&&b.right>tx-3);
          if(blocker){if(!reason)reason=blocker.reason;return;}
          const distance=Math.abs(tx-x0)+Math.abs(ty-y0);
          if(distance<score){
            score=distance;
            best={left:tx,right:tx+box.width,top:ty,bottom:ty+box.height,reason:'tag'};
          }
        }
        tryX(x0);
        if(score===0)return;
        for(const b of hits){tryX(b.left-box.width-4);tryX(b.right+4);}
      }
      tryRow(y0);
      if(score>0)for(const b of occupied){
        tryRow(b.top-box.height-4);tryRow(b.bottom+4);
      }
      if(!best)return false;
      el.worldCorrection=reason?{x:best.left-left,y:best.top-top,reason}:null;
      placed.push({el,rect:best});occupied.push(best);return true;
    }
    for(const row of boxes)fit(row);
    if(summary&&placed.length<boxes.length){
      const more={el:summary,box:{width:66,height:23},x:scene.width/2,y:scene.height-7,layout:boxes[0].layout};
      while(!fit(more)&&placed.length){placed.pop();occupied.pop();}
      const text='외 '+(boxes.length-placed.length+1)+'종';
      if(summary.textContent!==text)summary.textContent=text;
      summary.hidden=placed.length===0;
    }else if(summary)summary.hidden=true;
    for(const {el} of boxes)el.style.visibility=placed.some(p=>p.el===el)?'':'hidden';
    for(const {el,rect} of placed)el.style.translate=rect.left+'px '+rect.top+'px';
  }
  // Caption rows use the actual font metrics, not guessed line counts. Keep
  // the nearest free place to each object and give combat text priority.
  function settleLootNotes(host,root){
    const labels=[...host.querySelectorAll('.hunt-loot-note:not(.hunt-loot-material-note)')];
    const captions=host.querySelectorAll('.hunt-loot-material-caption');
    if(!labels.length&&!captions.length)return;
    if(labels[0]?.classList.contains('hunt-world-note'))return settleWorldNotes(host,root,labels);
    const final=root.dataset.lootFinale==='true';
    const scene=host.getBoundingClientRect(),placed=[];
    const obstacles=[...root.querySelectorAll('.recent-loot-note:not([hidden]),[data-hit-at],.hm-player,.hm-base button,.hm-choice button,.hm-discovery-heading,.hm-discovery-slot,.watch-readout,.watch-start,.watch-home-actions>button,.watch-recent-loot,.watch-defeat,.field-bag-button,[data-field-bag-gold]')].map(el=>el.getBoundingClientRect());
    const overlaps=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1;
    labels.sort((a,b)=>Number(important({type:b.dataset.pickup}))-Number(important({type:a.dataset.pickup})));
    const offsets=final?[0]:[0,-18,-36,-54,18,36,-72,-90,-108,-126];
    // The captions have fixed-width absolute boxes. A top change translates the
    // measured box vertically, so candidate positions need no layout reads.
    const measured=labels.map(label=>({label,top:parseFloat(label.style.top),box:label.getBoundingClientRect()}));
    for(const {label,top,box} of measured){
      const initial=Number(label.dataset.lootNoteTop??top);
      let best=initial,bestRect,bestScore=Infinity;
      for(const offset of offsets){
        const candidate=initial+offset,shift=candidate-top;
        const rect={left:box.left,right:box.right,top:box.top+shift,bottom:box.bottom+shift};
        const score=placed.filter(p=>overlaps(rect,p)).length*100+obstacles.filter(p=>overlaps(rect,p)).length*30+
          (rect.top<scene.top+8||rect.bottom>scene.bottom?200:0)+Math.abs(offset)/100;
        if(score<bestScore){bestScore=score;best=candidate;bestRect=rect;}
        if(score===0)break;
      }
      if(label.dataset.lootNoteTop===undefined)label.dataset.lootNoteTop=initial;
      if(top!==best)label.style.top=best+'px';
      placed.push({...bestRect,label});
    }
    for(const caption of captions){
      const own=placed.filter(({label})=>label.dataset.dropUnit===caption.dataset.dropUnit&&label.dataset.inline==='true');
      const bottom=own.length?Math.max(...own.map(rect=>rect.bottom))-scene.top:75;
      caption.style.top=bottom+6+'px';
    }
  }
  function paintPickups(){
    clearTimeout(pickupTimer);
    const now=performance.now();
    if(document.hidden||storageError||current()!=='forest'||phonePage()!=='hunt'){clearPickups();return;}
    if(lootContext){
      const map=Game.mapStatus(state),id=lootContext.legacy?(state.hunt?.id||state.lastHunt?.id):(map.run?.id||map.last?.id);
      if(id!==lootContext.id && lootContext.id!==seamFrom){clearPickups();return;}
    }
    if(drops.some(d=>d.world&&!d.pickupSounded))settleWorld(now);
    const groups=new Map(),eventGroups=new Map();
    for(const d of drops){
      const key=lootGroupKey(d);
      if(!eventGroups.has(key))eventGroups.set(key,[]);
      eventGroups.get(key).push(d);
    }
    for(const d of drops)if(now>=arrivalOf(d)){
      d.claims=null;
      if(d.pickupSounded)continue;
      const key=d.sweep||lootGroupKey(d),group=d.sweep?drops.filter(x=>x.sweep===key):eventGroups.get(key);
      group.forEach(drop=>{drop.pickupSounded=true;});groups.set(key,group);
    }
    for(const group of groups.values())dropSound(group,'pickup');
    if([...groups.values()].some(group=>group[0].world)){
      if(fieldBagOpen)updateFieldBag(true);
      updateRail();
    }
    const hadDrops=drops.length>0;
    for(let i=drops.length-1;i>=0;i--)if(now>=endOf(drops[i]))drops.splice(i,1);
    // A pick left over from the map (HL1 §6 ①) waits for the loot shower, then takes the clearing.
    if(hadDrops&&!drops.length&&receiptPlayer&&!Game.mapStatus(state).run){receiptPlayer=null;render();return;}
    // OB1-B: the result has settled once its loot has landed; a chapter-1 result scene (rescue, bridge) may open now.
    if(hadDrops&&!drops.length&&typeof autoStory==='function')queueMicrotask(()=>autoStory());
    const live=drops.filter(d=>now>=d.at);
    const slot=document.querySelector('[data-hunt-pickups]');
    if(slot){const text=live.flatMap(d=>d.items.map(pickupLabel)).join(' · ');if(slot.textContent!==text)slot.textContent=text;}
    // The sound and timer include the expiring receipts. Only the remaining members
    // can win the visible accent. Most groups have exactly the same members here.
    const focusGroups=new Map(),focused=new Map(),tails=new Map();
    for(const [key,group] of eventGroups){
      const selected=selectLoot(group);
      tails.set(key,lootTail(selected));
      const visible=group.some(d=>now>=endOf(d))?group.filter(d=>now<endOf(d)):group;
      if(!visible.length)continue;
      focusGroups.set(key,visible);
      focused.set(key,visible===group?selected:selectLoot(visible));
    }
    paintDrops(now,focusGroups,focused,live);
    const times=[];
    for(const d of drops){
      const arrival=arrivalOf(d),start=d.world?d.sweep?.start:d.at+flyAt,tail=arrival+tails.get(lootGroupKey(d));
      for(const t of [d.at,d.at+dropFor,d.at+dropFor+140,start,arrival-4,arrival,arrival+240,tail,endOf(d)])
        if(t>now&&Number.isFinite(t))times.push(t);
      if(!d.still && motionEnabled() && now>=d.at && now<tail && (now<d.at+dropFor+140 || now>=start))
        times.push(now+24);
    }
    if(times.length)pickupTimer=setTimeout(paintPickups,Math.max(1,Math.min(...times)-now+1));
    else if(autoWait && !autoWait.timer)queueMicrotask(()=>autoHunt());
  }
  function receiveLoot(items,receipts){
    if(document.hidden||storageError||modal||current()!=='forest'||phonePage()!=='hunt'){
      if(Array.isArray(receipts))tallyStones(items,performance.now());
      return;
    }
    const now=performance.now(),legacyContext=!Array.isArray(receipts),map=Game.mapStatus(state);
    const id=legacyContext?(state.hunt?.id||state.lastHunt?.id):(map.run?.id||(seamFrom && receipts[0]?.mapId===seamFrom?seamFrom:map.last?.id));
    if(lootContext&&((lootContext.id!==id&&lootContext.id!==seamFrom)||lootContext.legacy!==legacyContext))clearPickups();
    lootContext={id,legacy:legacyContext};
    const incoming=Array.isArray(receipts)?receipts:[{mapId:'legacy-'+ ++receiptSerial,enemyId:'legacy',legacy:true,items:items||[]}];
    const arena=document.querySelector('.hm-scene,.watch-arena[data-fp]'),root=arena?.closest('.hunt-map,.watch-ground');
    for(const receipt of incoming){
      const key=[receipt.mapId,receipt.enemyId,receipt.at].join(':');
      if(seenDrops.has(key)||!receipt.items?.some(item=>item.count>0))continue;
      seenDrops.add(key);if(seenDrops.size>4096)seenDrops.delete(seenDrops.values().next().value);
      const cue=signals.find(c=>c.runId===receipt.mapId&&c.hit.side==='player'&&c.hit.defeated&&c.hit.enemyId===receipt.enemyId&&c.hit.at===receipt.at);
      const pose=cue?.pose||(Number.isInteger(receipt.cell)?encounterPose(receipt.cell,receipt.grade==='boss',fixedApproach(shownRun || map.run)):slots[0]);
      const at=receipt.legacy?now:Math.max(now,cue?.contact||signals.at(-1)?.contact||now);
      const eventKey=[receipt.mapId,receipt.at??'legacy-'+receiptSerial].join(':');
      const drop={...receipt,pose,at,eventKey,sourceAt:receipt.at,items:receipt.items.filter(item=>item.count>0).map(flown)};
      const source=[map.run,map.last,shownRun].find(r=>r?.id===receipt.mapId);
      if(!legacyContext && (source?.stage || source?.firstJourney || receipt.mapId===seamFrom)){
        drop.world=true;
        drop.distance=cue?.distance??Number(root?.dataset.pathDistance);
        drop.still=!motionEnabled()||HuntDepth.forestUnavailable;
      }
      if(drop.world){
        const stones=receipt.items.filter(item=>item.type==='stone');
        if(stones.length)drop.stones=stones;
      }else if(!legacyContext)tallyStones(receipt.items,now+(motionEnabled()?pickupAt:0));
      if(cue&&arena?.style.getPropertyValue('--mw-look'))drop.forestCue=cue;
      else if(arena&&root)prepareDrop(drop,arena,root);
      drops.push(drop);
    }
    paintPickups();
    observeRecent();updateRail();
  }
  function clearPickups(){
    for(const d of drops)if(d.stones)tallyStones(d.stones,performance.now());
    clearTimeout(pickupTimer);drops.length=0;lootContext=null;receiptPlayer=null;
    // Without the flights, every row still waiting for the bag is seen at once.
    const now=performance.now();
    for(const row of [...railLedger.values(),stoneTally])for(const add of row.adds)if(add.at>now)add.at=now;
    document.querySelectorAll('[data-hunt-pickups]').forEach(el=>el.replaceChildren());
    document.querySelectorAll('[data-loot-drops]').forEach(host=>{
      delete host.parentElement.lootHost;
      host.remove();
    });
    document.querySelectorAll('[data-loot-finale]').forEach(el=>delete el.dataset.lootFinale);
  }
  // Signals live only in this tab. The save commits the entire batch first; a repaint
  // can then restore the remainder of a lunge without replaying its sound or starting a new hit.
  const signals = [];
  let signalTimer, signalMapId, shownRun;
  const frames = [];
  const visibleFor = 900, lungeFor = 300, windupFor = 135;
  const guardFor = 400, hurtFor = 285, markerFor = 340, stillMarkerFor = 450;
  // HT1 heals are receipts of settled rules, read beside the player's health under any received hit.
  const heals=[];
  const healFor=1200;
  let healAnnouncement=null;
  // Six figures and more are read in 만 so the amount stays beside the health bar on a 320px screen.
  const healAmount=n=>n>=1e8?brief(n):n>=1e5?fmt(Math.floor(n/1e4))+'만':fmt(n);
  function clearHits(){
    frames.length=0;shownRun=null;heals.length=0;
    signals.length=0;signalMapId=null;clearTimeout(signalTimer);
    document.querySelectorAll('[data-map-signals],.hm-attacker-cue,.hm-fx').forEach(el=>{el.replaceChildren();delete el.dataset.content;});
    const scene=document.querySelector('.hunt-map');
    window.ForestActorPacks?.resetApproaches?.();
    if(scene){showHandReaction(scene,null,0);showPunch(scene,null);showWood(scene,null);MonsterMotion.reset(scene);}
  }
  // Use the second boar art slot for the wolf. Reading the original roll is pure:
  // the saved enemy, its skill, targeting, drops and the random stream stay intact.
  function forestAppearance(run,e){
    if(!window.ForestEncounter || HuntDepth.forestUnavailable || !e || e.kind!=='boar' || run.stage!=='field' ||
        run.firstJourney || e.grade==='boss' || !Game.mapRules.hasFixedFormation(run))return e;
    if(Math.floor(Game.mapRules.randomAt(run.seed,e.id,2)*6)===3)return {...e,kind:'wolf',name:'불씨 늑대'};
    const coat=Game.mapRules.randomAt(run.seed,e.id,47);
    if(window.ForestActorPacks?.available('mole') && coat<1/3)
      return {...e,kind:'mole',name:'옥발 두더지'};
    // HS1: the second third of the remaining ordinary boars, for both the formation and its cues.
    if(run.rosterRevision===1 && run.tier>=6 && run.tier<=9 && e.grade==='normal' &&
        coat>=1/3 && coat<2/3 && window.ForestActorPacks?.available('hollow-stag'))
      return {...e,kind:'hollow-stag',name:finalFernFor('hollow-stag')?'고사리뿔 사슴':'속빈 사슴'};
    return e;
  }
  function usesBareHand(run,item){
    return run?.lesson==='bare' || (item?.firstJourneyEmpty===true && item.id===run?.hero.bladeId);
  }
  function receiveHits(id,hits,beforeRun){
    const map=Game.mapStatus(state);
    // The step that ended a pack of twenty leaves neither a run nor a result: its blows are still drawn, over the next pack.
    const packEnd=!map.run && beforeRun?.id===id && (beforeRun.stage==='field' || beforeRun.firstJourney==='field') && map.last?.id!==id;
    if(!drawing() || (map.run?.id ?? map.last?.id)!==id && !packEnd)return;
    if(packEnd)seamFrom=id;
    // The ended pack's last blows and the formation they land on keep their time on screen when the next pack's first
    // blows come; the next pack is drawn right after them.
    const seam=!!signalMapId && signalMapId===seamFrom && id!==seamFrom;
    if(seam){if(!frames.length)shownRun=null;}
    else if(signalMapId!==id)clearHits();
    signalMapId=id;
    const windup=motionEnabled()?windupFor:0;
    let before=beforeRun?.id===id?Game.mapRules.holdFormation(beforeRun):null;
    if(!frames.length)shownRun=before;
    else if(seam)frames.push({time:frames.at(-1).time,run:before});
    const quick=windup && before?.openingRevision===1;
    let contactShift=0, arrival, distance;
    // Rules and saves settle immediately. Hold the previous formation on screen through contact:
    // a fallen unit receives its own blow before the next one can take its place.
    for(let i=0;i<hits.length;){
      const at=hits[i].at, approach=fixedApproach(before);
      const enemies=before?.enemies.map(e=>({...e}));
      if(i===0 || (quick && distance!==approach?.distance)){
        const now=performance.now(), tail=frames.at(-1);
        let start=Math.max(now,tail?.time || 0,signals.at(-1)?.start || 0);
        const opening=quick && approach && enemies.some(e=>e.front && e.attacks===0);
        const prior=opening && signals.findLast(c=>c.runId===id && c.distance===approach.distance);
        const walk=approach && !prior && window.ForestEncounter?.arrival(id,approach.row,approach.distance,signals,start);
        if(walk){
          // Keep the last fall visible before walking. Shorten the walk to catch up with queued contacts.
          const behind=start-now, hold=walk.far?1300:700;
          const least=walk.far?Math.min(900,Math.max(250,1300-.8*behind)):behind>1200?250:450;
          start=Math.max(start,Math.min(walk.from+walk.left,Math.max(now+hold,walk.from+Math.min(walk.left,least))));
        }
        const startAt=opening ? Math.min(at,...enemies.filter(e=>e.front && e.attacks===0).map(e=>e.readyAt)) : at-windup;
        if(prior){
          contactShift=Math.max(now+windup-at,prior.contact-prior.hit.at);
          // Once a closer contact is queued, end the previous batch's last hold at that contact.
          if(tail && tail.time>at+contactShift)tail.time=at+contactShift;
        }else contactShift=start-startAt;
        distance=approach?.distance;
        // The first intended strike, not the player's preceding windup, sets where the walk ends.
        arrival=opening ? startAt+contactShift : undefined;
      }
      const contact=at+contactShift;
      let lostUnit=false;
      do {
        const h=hits[i++], key=[id,h.at,h.side,h.enemyId].join(':');
        if(signals.some(c=>c.key===key))continue;
        const original=enemies?.find(e=>e.id===h.enemyId);
        const e=forestAppearance(before,original);
        const index=before?.enemies.findIndex(e=>e.id===h.enemyId) ?? -1;
        const pose=Number.isInteger(h.cell)?encounterPose(h.cell,e?.grade==='boss',approach):slots[Math.max(0,index)] || slots[0];
        const combat=before?.hero.bladeCombat;
        const bleedOnly=h.damage>0 && (h.result==='miss' || h.result==='guard' ||
          (h.result==='blocked' && !(combat?.passesBlocks ?? combat?.blockedDamagePercent===40)));
        // PB1 §7.1: the own swing lasts 40% of the own interval (never longer than before) and meets the
        // enemy at the same 45% of its length, so a fast weapon leaves room for the reaction to a blow.
        const own=h.side==='player' && !h.secondary;
        const run=before||map.run;
        const weapon=own && run && Game.blades.state(state).items.find(item=>item.id===run.hero.bladeId);
        const bare=own && usesBareHand(run,weapon);
        const wood=own && run?.hero.kind==='sword' && !!weapon?.firstForestItem?.startsWith('woodSword-');
        const interval=run?.lesson && (bare || wood)?Game.firstJourney.lessonStats(run.lesson).beat:run?.hero.intervalMs;
        const swing=own?Math.min(lungeFor,Math.round(.4*(interval || lungeFor/.4))):lungeFor;
        const lead=windup?Math.round(swing*windupFor/lungeFor):0;
        signals.push({key,bare,wood,runId:id,row:approach?.row,distance:approach?.distance,arrival,openingStrike:!!quick && h.side==='enemy' && original?.attacks===0,hit:e!==original?{...h,enemyName:e.name}:h,start:contact-(own?lead:windup),contact,swing,form:own&&!wood?nextForm():undefined,lead:own?lead:windup,shown:shownAmount(h,combat),pose,kind:e?.kind,grade:e?.grade,planted:!!approach,bleedOnly,motionEpoch:MonsterMotion.epoch,sounded:false});
        if(original && h.side==='player'){
          const beforeHp=original.hp;
          original.hp=Math.max(0,beforeHp-h.damage);
          if(original.hp<beforeHp)signals.at(-1).loss={from:beforeHp,to:original.hp};
          lostUnit ||= h.defeated;
        }
      } while(i<hits.length && hits[i].at===at);
      if(before){
        // A long tick can include several distinct exchanges, healing and reinforcements.
        // Read the exact intermediate formation from the same deterministic rules; the last
        // normal group already has that state in the committed result.
        const ending=i===hits.length;
        const settled=ending && map.run?map.run:Game.mapRules.step(before,at-before.elapsed);
        receiptPlayer={id,hp:settled.hp,maxHp:settled.maxHp};
        if(windup || lostUnit){
          const frozen={...before,elapsed:at,hp:settled.hp,maxHp:settled.maxHp,kills:settled.kills,bossWins:settled.bossWins,enemies,
            ...(settled.potion?{potion:settled.potion}:{})};
          frames.push({time:contact,run:frozen});
          const hold=windup?160:300;
          const linger=ending?hold:Math.min(hold,(hits[i].at-at)/2);
          frames.push({time:contact+linger,run:ending?map.run:settled});
        }
        before=settled;
      }
    }
  }
  function receiveHeals(id,list){
    const map=Game.mapStatus(state);
    if(!drawing() || (map.run?.id ?? map.last?.id)!==id)return;
    if(signalMapId!==id)clearHits();
    signalMapId=id;
    const now=performance.now();
    for(const [index,h] of list.entries()){
      // An automatic drink answers an enemy blow and a rally the last kill of the same rule instant.
      const cue=h.kind==='potion'?null:signals.findLast(c=>c.hit.at===h.at);
      heals.push({key:[id,h.at,h.kind,index].join(':'),heal:h,show:Math.max(now,cue?.contact ?? now)});
    }
    const total=list.reduce((sum,h)=>sum+h.amount,0),drunk=list.some(h=>h.kind!=='rally');
    announce((list.some(h=>h.kind==='auto')?'회복약 자동 사용 · ':list.some(h=>h.kind==='potion')?'회복약 사용 · ':'')+
      '체력 '+fmt(total)+' 회복'+(drunk&&map.run?.potion?' · 남은 회복약 '+map.run.potion.charges+'개':''));
  }
  // The screen reader's heal line (HT1), shared by the flask's heals and the level-up's fill (HL2 §4.4).
  function announce(text){
    if(!healAnnouncement?.isConnected){
      healAnnouncement=document.createElement('div');
      healAnnouncement.className='hunt-pickup-slot';
      healAnnouncement.dataset.healAnnouncement='';
      healAnnouncement.setAttribute('role','status');
      healAnnouncement.setAttribute('aria-atomic','true');
      document.querySelector('main')?.append(healAnnouncement);
    }
    healAnnouncement.textContent=text;
  }
  const levelSound=(kind,delay=0,choice='')=>{if(prefs.sound && !document.hidden)GameSound.play(kind,delay/1000,true,choice);};
  // HL2 §5.2·§6.1: called once with a mapStep's result. A kill that raised the level (the rules' own levelOf before and
  // after) opens the fanfare: in a stop, when its row is first drawn; past the pick cap (Lv.76+, no stop) right after the
  // kill is shown. The fill is the rules' mapLevelFill; nothing here computes a heal. A won map shows its result instead.
  function receiveLevel(id,beforeRun,fill){
    const map=Game.mapStatus(state),run=map.run;
    if(!drawing() || document.hidden || !run || run.id!==id || beforeRun?.id!==id)return;
    const before=Game.mapRules.levelOf(beforeRun),after=Game.mapRules.levelOf(run);
    if(!before || !after || after.level<=before.level)return;
    const amount=fill?.amount>0?fill.amount:0;
    if(amount)announce('레벨 업 · 체력 '+fmt(amount)+' 회복');
    if(run.phase==='level'){
      levelBurst={key:levelKey(state,run),received:performance.now(),opened:false};
      levelRise=amount?{id,at:fill.at,amount,start:null,made:performance.now()}:null;
      return;
    }
    // No stop: the kill's own frame comes first, then the chime and the fill.
    const start=Math.max(performance.now(),frames.at(-1)?.time || 0);
    levelRise={id,at:amount?fill.at:run.elapsed,amount,start};
    levelSound('level-up',start-performance.now()+levelChime);
    if(motionEnabled())xpFlashAt=start;
    paintLevelFill();
  }
  // How much of the fill is shown (0 → 1). Before its start the bar still reads the health the kill left.
  function fillShare(f,now=performance.now()){
    if(f.start===null || now<f.start)return 0;
    if(!motionEnabled())return 1;
    const t=Math.max(0,Math.min(1,(now-f.start-fillFrom)/fillFor));
    return 1-(1-t)*(1-t);
  }
  // The health the screen shows for a run frame: the rules' health less the part of the fill not yet animated.
  // It follows the rules' health, so a blow landing during the fill (no stop, Lv.76+) lowers it at once.
  function shownHp(p,now){
    const f=levelRise;
    if(!f || !f.amount || p?.id!==f.id || !(p.elapsed>=f.at))return p.hp;
    const left=f.amount*(1-fillShare(f,now));
    return Math.max(Math.min(p.hp,1),p.hp-left);
  }
  function paintLevelFill(){
    cancelAnimationFrame(levelFillFrame);
    const f=levelRise,p=paintedPlayer,el=document.querySelector('.hunt-map .hm-player');
    if(f?.start===null && performance.now()-f.made>3000)levelRise=null;
    if(!levelRise || !p || !el)return;
    const hp=shownHp(p),share=fillShare(f);
    const num=el.querySelector('.hm-hp-num'),bar=el.querySelector('.hm-meter i');
    if(num)num.textContent=Math.ceil(hp)+' / '+Math.ceil(p.maxHp);
    if(bar)bar.style.width=Math.min(100,Math.max(0,100*hp/Math.max(1,p.maxHp)))+'%';
    const r=Game.mapStatus(state).run;
    if(threatRun(r) && p.id===r.id){
      if(hp>0 && hp<=p.maxHp*crisisShare)el.dataset.crisis='true';else delete el.dataset.crisis;
    }
    if(f.start!==null && !el.hasAttribute('data-level-fill'))markFill(el,f);
    if(f.start===null || share<1)levelFillFrame=requestAnimationFrame(paintLevelFill);
  }
  function markFill(el,f){
    el.setAttribute('data-level-fill','');
    el.style.setProperty('--hm-fill-age',-Math.round(performance.now()-f.start-fillFrom)+'ms');
  }
  // PB1 §7.1: a blow that fells its target (the enemy's or mine) shows what it rolled, not the health that
  // was left. Version 10 records the rolled amount. A shared area hit copies the lead hit's record; without
  // bleeding that is exactly its own rolled amount, with bleeding (wound style) only its capped amount is known.
  function shownAmount(h,combat){
    if(!Number.isInteger(h.rolled))return h.damage;
    if(h.secondary)return combat && combat.style!=='wound'?h.rolled:h.damage;
    return h.rolled;
  }
  function resultLabel(h,amount=h.damage){
    if(h.result==='miss')return '빗나감';
    if(h.result==='blocked')return (h.side==='enemy'?'방어':'막힘')+(amount?' −'+amount:'');
    const critical=h.critical || h.result==='critical';
    if(!amount)return (critical?'치명':'명중')+' · 피해 0';
    return (critical?'치명 ':'')+'−'+amount;
  }
  function restartPhase(element,klass,cue,age,duration=lungeFor){
    if(!element || age>=duration || element.dataset.mapMotion===cue.key)return;
    element.dataset.mapMotion=cue.key;
    element.style.animationDelay='-'+Math.floor(age)+'ms';element.classList.add(klass);
  }
  function monsterReaction(c){
    const h=c.hit;
    // A blocked swing can still tick old wounds. Its defender braces, but the
    // small pulse must not turn that bleeding into an invented physical hit.
    return MonsterMotion.verdict({result:h.result,damage:h.damage,critical:h.critical,bleedOnly:c.bleedOnly,defeated:h.defeated});
  }
  function planMonster(c,W,H){
    const [x,y,w,h]=c.pose,[ratio]=bodies[c.kind]||bodies.tree;
    const height=Math.min(W*w/100/ratio,H*h/100),width=height*ratio;
    const peers=signals.filter(other=>other.hit.side==='enemy' && MonsterMotion.mode(other.hit.skill)==='melee' && other.motionEpoch===MonsterMotion.epoch && Math.abs(other.contact-c.contact)<150)
      .filter((other,i,list)=>list.findIndex(item=>item.hit.enemyId===other.hit.enemyId)===i)
      .sort((a,b)=>a.pose[0]-b.pose[0] || a.hit.enemyId-b.hit.enemyId);
    return MonsterMotion.closePlan(c.kind,{box:{left:W*x/100-width/2,top:H*(1-y/100-h/200)-height/2,width,height},W,H,
      move:c.hit.skill,boss:c.grade==='boss',miss:c.hit.result==='miss',contact:windupFor/lungeFor,planted:c.planted,
      peers:peers.length,lane:Math.max(0,peers.indexOf(c))});
  }
  function monsterFlight(c,time){
    return signals.filter(other=>other.hit.side==='enemy' && other.hit.enemyId===c.hit.enemyId && other.motionEpoch===MonsterMotion.epoch &&
      other.close && time>=other.start && time<other.start+lungeFor).sort((a,b)=>b.start-a.start)[0];
  }
  function movingBodyPoint(c,W,H,time){
    const flight=motionEnabled()?monsterFlight(c,time):null;
    return flight?MonsterMotion.pointAt(flight.close,bodyPoint(flight.pose,flight.kind,W,H),time-flight.start):bodyPoint(c.pose,c.kind,W,H);
  }
  function monsterGhost(c,unit,age){
    if(!c.ghost && unit){
      const picture=unit.querySelector('.hm-pixels'),body=unit.querySelector('.hm-body');
      if(picture && body)c.ghost={picture:picture.outerHTML,ratio:body.style.getPropertyValue('--body-ratio')};
    }
    if(!c.ghost || age<0 || age>=MonsterMotion.duration.death)return '';
    const [x,y,w,h]=c.pose;
    if(window.ForestActorPacks?.ready(c.kind)){
      const packs=window.ForestActorPacks, displayStyle=packs.displayStyle?.(c.kind) || "";
      return '<div class="hm-mob hm-monster-ghost" data-monster-ghost="'+html(c.key)+'" data-monster-unit="'+html(c.hit.enemyId)+'" data-monster-at="'+c.hit.at+'" data-grade="'+html(c.grade)+'" aria-hidden="true" style="--x:'+x+'%;--y:'+y+'%;--w:'+w+'%;--h:'+h+'%">'+
        '<div class="hm-body"'+(displayStyle?' data-final-pack':'')+' style="--body-ratio:'+c.ghost.ratio+';'+displayStyle+'">'+
        (displayStyle?packs.displayMarkup(c.kind,packs.pictureMarkup(c.kind)):packs.pictureMarkup(c.kind))+'</div></div>';
    }
    if(stillFor(c.kind) || window.ForestActorPacks?.waiting(c.kind))return '';
    const pixels=c.ghost.picture,flight=monsterFlight(c,c.contact);
    if(age>=0 && c.ghost.transform===undefined)c.ghost.transform=flight?MonsterMotion.transformAt(flight.close,c.contact-flight.start):'none';
    return '<div class="hm-mob hm-monster-ghost" data-monster-ghost="'+html(c.key)+'" data-monster-unit="'+html(c.hit.enemyId)+'" data-monster-at="'+c.hit.at+'" data-grade="'+html(c.grade)+'" data-monster-family="'+MonsterMotion.family(c.kind)+'" aria-hidden="true" style="--x:'+x+'%;--y:'+y+'%;--w:'+w+'%;--h:'+h+'%;--monster-age:-'+Math.floor(age)+'ms">'+
      '<div class="hm-body" style="--body-ratio:'+c.ghost.ratio+'"><div class="hm-ghost-location" style="transform:'+(c.ghost.transform||'none')+'"><div class="hm-death-pose">'+pixels+'</div></div></div></div>';
  }
  // Tip and grip coordinates in the approved 384×512 foreground artwork.
  const tips={blade:[141,153],blade1:[141,144],blade2:[162,138],blade3:[141,147],
    'wood-sword':[130,181.6],'stone-hammer':[160,168],'blade-axe':[287,207],'blade-dagger':[133,198],'blade-mace':[226,193]};
  // The axe picture was drawn with its edge facing away from the enemy. Mirror it
  // across its own shaft (through the grip, degrees on screen): the grip, the shaft
  // and the silhouette stay where they were and only the edge turns to the enemy.
  const mirrors={'blade-axe':74.4};
  const mirrorTransform=art=>mirrors[art]==null?'':'rotate('+mirrors[art]+'deg) scaleY(-1) rotate('+(-mirrors[art])+'deg)';
  function tipOf(art){
    const tip=tips[art] || tips.blade, phi=mirrors[art];
    if(phi==null)return tip;
    const r=phi*Math.PI/180,ux=Math.cos(r),uy=Math.sin(r),vx=tip[0]-238,vy=tip[1]-430,along=vx*ux+vy*uy;
    return [238+2*along*ux-vx,430+2*along*uy-vy];
  }
  // Three swings per weapon so a run of plain strikes does not repeat one motion:
  // 0 the cut from the right, 1 the backhand from the left, 2 the blow from above.
  // draw [x of width, y of height, degrees, scale] · pass [x, y of width, turn].
  // Every form meets the same resolved enemy at the same 45% contact.
  const strokes={
    sword:[
      {draw:[.075,.10,19,.96], pass:[-.035,-.01,-13], reach:1.50},
      {draw:[-.05,.13,-30,.95],pass:[.05,-.03,15],    reach:1.50},
      {draw:[.01,-.20,9,.88],  pass:[-.01,.09,-12],   reach:1.50},
    ],
    dagger:[
      {draw:[.055,.065,11,.96],pass:[-.075,-.055,-2],reach:1.39},
      {draw:[-.04,.09,-24,.95],pass:[.06,-.04,12],   reach:1.39},
      {draw:[.03,.14,2,.88],   pass:[-.03,-.08,0],   reach:1.39},
    ],
    axe:[
      {draw:[.09,-.035,29,.96],pass:[-.045,.025,-14],reach:1.53},
      {draw:[-.05,.10,-26,.95],pass:[.05,-.02,14],   reach:1.53},
      {draw:[.01,-.24,10,.86], pass:[-.01,.10,-12],  reach:1.53},
    ],
    mace:[
      {draw:[.045,-.15,24,.96],pass:[-.012,.07,-5],  reach:1.48},
      {draw:[-.05,.09,-28,.95],pass:[.05,-.03,13],   reach:1.48},
      {draw:[0,-.09,13,.94],   pass:[-.04,.03,-16],  reach:1.48},
    ],
  };
  let lastForm=0;
  // Presentation only: never the same form twice in a row, chosen once per blow.
  function nextForm(){
    lastForm=(lastForm+1+Math.floor(Math.random()*2))%3;
    return lastForm;
  }
  function weaponFrame(weapon,oldTip){
    const vertical=SwordArt.get(weapon.dataset.art);
    const {grip,tip,size}=vertical || {grip:[238,430],tip:oldTip,size:[384,512]};
    const css=vertical && getComputedStyle(weapon);
    const width=vertical?parseFloat(css.width):weapon.offsetWidth;
    const height=vertical?parseFloat(css.height):weapon.offsetHeight;
    const left=vertical?parseFloat(css.left):weapon.offsetLeft;
    const top=vertical?parseFloat(css.top):weapon.offsetTop;
    return {
      vertical, gx:left+width*grip[0]/size[0], gy:top+height*grip[1]/size[1],
      bladeX:width*(tip[0]-grip[0])/size[0], bladeY:height*(tip[1]-grip[1])/size[1],
    };
  }
  function aim(weapon,c){
    const scene=weapon.offsetParent,W=scene.clientWidth,H=scene.clientHeight;
    if(!W || !H)return;
    const width=weapon.offsetWidth, height=weapon.offsetHeight;
    const kind=weapon.dataset.kind, form=c.form || 0, stroke=(strokes[kind] || strokes.sword)[form];
    const heavy=c.hit.skill==='heavyStrike' || c.hit.skill==='rupture',miss=c.hit.result==='miss';
    const [x,y]=movingBodyPoint(c,W,H,c.contact),tip=tipOf(weapon.dataset.art);
    const look=window.ForestEncounter?.aim(c,W,H,movingBodyPoint);
    const cx=x+(look?.x||0),cy=y+(look?.y||0);
    const {vertical,gx,gy,bladeX,bladeY}=weaponFrame(weapon,tip);
    // The upright blade meets its resolved target at the very tip.
    // Keep the wrist low on the right. With older artwork a close enemy meets the middle of the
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
    const depth=vertical&&!miss?Math.max(.94,Math.min(nominal,distance/length)):
      sword?(miss?nominal:Math.max(nominal,Math.min(nominal+.14,distance/length))):Math.max(.88,distance/length);
    // Vertical masters keep the head and the shaft at one scale throughout the swing.
    const reach=vertical||sword?depth:Math.min(nominal,depth*1.5);
    const extension=sword&&(!vertical||miss)?1:depth*length/Math.max(1,distance);
    const dx=cx-vx*extension-gx,dy=cy-vy*extension-gy,angle=direction+(miss?22:0);
    const pose=(x,y,deg,wide,along=wide)=>{
      let transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) rotate('+deg.toFixed(1)+'deg)';
      if(vertical || sword || wide===along)return transform+' scale('+wide.toFixed(3)+')';
      return transform+' rotate('+bladeAngle.toFixed(3)+'deg) scale('+along.toFixed(3)+','+wide.toFixed(3)+') rotate('+(-bladeAngle).toFixed(3)+'deg)';
    };
    const [drawX,drawY,drawAngle,drawScale]=stroke.draw,[passX,passY,turn]=stroke.pass;
    // A heavy blow winds the same form farther back in its own direction.
    const drawDepth=heavy?(sword && !form ? .29 : drawY*1.75):drawY;
    const draw=pose(width*(heavy?drawX*1.85:drawX),height*drawDepth,heavy?drawAngle+Math.sign(drawAngle)*9:drawAngle,heavy ? drawScale-.04 : drawScale);
    const through=pose(dx+passX*width,dy+passY*width,angle+(miss?turn*.45:turn),reach-(miss ? .07 : .04),depth*(miss ? .94 : .975));
    weapon.dataset.swingStyle=miss?'miss':heavy?'heavy':'basic';
    weapon.dataset.swingForm=form;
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
    const tip=tipOf(weapon.dataset.art);
    const {gx:gripX,gy:gripY,bladeX:vx,bladeY:vy}=weaponFrame(weapon,tip), length=Math.hypot(vx,vy);
    if(!length)return;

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
  // WS2: the blade and its trail share the same source frame, origin and clock.
  // [tip x, tip y, grip x, grip y] measured before positioning in the forest.
  const woodSize=192,woodCells=[[89,12,99,155],[141,22,61,146],[20,58,146,136],[21,56,146,136],[47,26,130,148]];
  const woodArcBase=[null,[113,42],[26,77],[25,77],null];
  const woodPoses=['draw','advance','contact','pass','return'];
  const woodRestAngle=Math.atan2(2-140,11-71)*180/Math.PI;
  const woodRestLength=1.8*Math.hypot(11-71,2-140)/384;
  let woodSheet,woodTrail;
  function woodArt(){
    if(!woodSheet && motionEnabled()){
      woodSheet=new Image();
      woodTrail=new Image();
      woodSheet.src='assets/first-forest/wood-sword-ws2.png';
      woodTrail.src='assets/first-forest/wood-trail-ws2.png';
    }
    return '<img alt="" src="'+BladeView.firstArt('wood-sword')+'"><i class="hm-wood-cell"><i class="hm-wood-trail"></i><i class="hm-wood-face"></i></i>';
  }
  function showWood(scene,stroke){
    const weapon=scene.querySelector('.hm-weapon[data-art="wood-sword"]');
    if(!weapon)return;
    if(!stroke || !woodSheet?.complete || !woodTrail?.complete ||
        woodSheet.naturalWidth!==woodSize*woodCells.length || woodSheet.naturalHeight!==woodSize ||
        woodTrail.naturalWidth!==woodSheet.naturalWidth || woodTrail.naturalHeight!==woodSize){
      if(weapon.hasAttribute('data-wood-pose')){
        weapon.classList.remove('hm-swing');
        weapon.style.removeProperty('transform');
        delete weapon.dataset.woodPose;
      }
      return;
    }
    const {cue,age,point,boundary}=stroke;
    // A boss challenge can discard a pending field cue before it ever draws.
    // Only a visible swing consumes a direction in the non-repeating sequence.
    const form=cue.form??=nextForm();
    const area=weapon.offsetParent,W=area.clientWidth,H=area.clientHeight;
    const w=weapon.offsetWidth,h=weapon.offsetHeight;
    const gx=weapon.offsetLeft+w*238/384,gy=weapon.offsetTop+h*430/512;
    const look=window.ForestEncounter?.aim(cue,W,H,movingBodyPoint);
    const cx=point[0]+(look?.x||0),cy=point[1]+(look?.y||0);
    const miss=cue.hit.result==='miss',heavy=cue.hit.skill==='heavyStrike'||cue.hit.skill==='rupture';
    const {draw,pass}=strokes.sword[form];
    const lead=cue.lead,passAt=Math.round(cue.swing*.65),drawAt=Math.round(cue.swing*.25);
    // A short hit (e.g. 25ms after the speed lesson) keeps its bright contact
    // for the full window. Do not squeeze a second pose into a single refresh.
    const arcEnd=passAt-lead>=42?lead+Math.round((passAt-lead)*.62):passAt;
    // A late paint can jump straight from advance to recovery. Hold the missed
    // contact for one refresh within this cue, even if another timer repaints
    // immediately. Never extend the swing or replay a contact already shown.
    if(age>=lead && cue.woodContactEnd===undefined){
      cue.woodContactEnd=age<arcEnd || miss?arcEnd:Math.min(cue.swing,Math.max(passAt,age+16));
    }
    const contactEnd=cue.woodContactEnd??arcEnd;
    const frame=age<drawAt?0:age<lead?1:age<contactEnd?2:age<passAt?3:4;
    const [tx,ty,hx,hy]=woodCells[frame];
    const angle=Math.atan2(ty-hy,tx-hx)*180/Math.PI;
    const restAngle=woodRestAngle,restLength=w*woodRestLength;
    const rest=[gx,gy,restAngle+parseFloat(getComputedStyle(weapon).getPropertyValue('--rest')),restLength];
    const ready=[gx+w*Math.min(.045,draw[0]*(heavy?1.4:1)),gy+h*Math.min(.014,draw[1]*(heavy?1.4:1)),
      restAngle+draw[2]*(heavy?1.25:1),restLength*draw[3]];
    const wristX=Math.max(.68*W,Math.min(.93*W,cx+.22*W));
    const wristY=Math.min(H+.10*W,Math.max(H+.025*W,cy+Math.abs(wristX-cx)*1.74));
    const rad=Math.atan2(cy-wristY,cx-wristX);
    const length=Math.max(restLength*.77,Math.hypot(cx-wristX,cy-wristY)-.05*w);
    const hit=[cx-length*Math.cos(rad),cy-length*Math.sin(rad),rad*180/Math.PI+(miss?22:0),length];
    const through=[hit[0]+pass[0]*w,hit[1]+pass[1]*w,hit[2]+pass[2]*(miss ? .45 : 1),length*.98];
    const mix=(from,to,t)=>from.map((v,i)=>v+(to[i]-v)*t);
    const [x,y,turn,len]=age<drawAt?mix(rest,ready,(age/drawAt)**2):
      age<lead?mix(ready,hit,(age-drawAt)/(lead-drawAt)):
      age<contactEnd?hit:
      age<passAt?mix(hit,through,((age-arcEnd)/(passAt-arcEnd))**2):
      mix(rest,arcEnd===passAt?hit:through,((cue.swing-age)/(cue.swing-passAt))**2);
    const cell=weapon.querySelector('.hm-wood-cell');
    if(weapon.dataset.woodPose!==woodPoses[frame]){
      const side=woodRestLength*woodSize/Math.hypot(hx-tx,hy-ty);
      cell.style.width=(side*100)+'%';
      cell.style.backgroundPosition=frame*100/(woodCells.length-1)+'% 0';
      cell.style.transformOrigin=(hx/woodSize*100)+'% '+(hy/woodSize*100)+'%';
      cell.style.transform='translate('+(-hx/woodSize*100)+'%,'+(-hy/woodSize*100)+'%) rotate('+(restAngle-angle)+'deg)';
      // The source arc is behind a left-to-right stroke. Reflect it about the
      // blade axis for the other two paths; the grain and contact stay put.
      let arc=form===1?'none':'rotate('+angle+'deg) scaleY(-1) rotate('+(-angle)+'deg)';
      if(form===2 && woodArcBase[frame]){
        // Pivot the overhead tail around its first opaque cluster, keeping it
        // attached to the blade even as its direction turns toward the canopy.
        const [u,v]=woodArcBase[frame],dx=(u-hx)*100/woodSize,dy=(v-hy)*100/woodSize;
        arc+=' translate('+dx+'%,'+dy+'%) rotate(58deg) translate('+(-dx)+'%,'+(-dy)+'%)';
      }
      cell.querySelector('.hm-wood-trail').style.transform=arc;
      weapon.dataset.woodPose=woodPoses[frame];
    }
    // The guard/hurt motion may take over the grip during recovery. Keep the
    // return face visible until the end of this stroke, even at a 307ms beat.
    const reacting=frame===4 && !!weapon.dataset.reaction;
    weapon.classList.toggle('hm-swing',!reacting);
    weapon.dataset.mapMotion=cue.key;
    weapon.dataset.swingForm=form;
    weapon.dataset.swingStyle=miss?'miss':heavy?'heavy':'basic';
    weapon.style.setProperty('--hm-swing-ms',cue.swing+'ms');
    if(reacting)weapon.style.removeProperty('transform');
    else weapon.style.transform='translate('+(x-gx)+'px,'+(y-gy)+'px) rotate('+(turn-restAngle)+'deg) scale('+(len/restLength)+')';
    boundary.push(Math.min(16,[drawAt,lead,contactEnd,passAt,cue.swing][frame]-age));
  }
  // BH2: the complete four-cell strip must be available before hiding BH1.
  let punchSheet;
  function bareHand(){
    if(!punchSheet && motionEnabled()){
      punchSheet=new Image();
      punchSheet.src='assets/first-forest/bare-punch.png';
    }
    return '<span class="hm-punch"></span><img class="hm-bare-hand" alt="" src="assets/first-forest/bare-hand.png">';
  }
  // Leading knuckle in the four 128px cells (art/player/bare-hand/bh2).
  const punchPoses=[['draw',11,13],['advance',10,12],['contact',9,11],['return',10,12]];
  function showPunch(scene,punch){
    const layer=scene.querySelector('.hm-punch');
    if(!layer)return;
    if(!punch || punchSheet?.naturalWidth!==512 || punchSheet.naturalHeight!==128){
      if(layer.hasAttribute('data-pose')){
        delete layer.dataset.pose;
        delete layer.dataset.punchKey;
      }
      return;
    }
    const {cue,age,point,boundary}=punch;
    const idle=layer.nextElementSibling,px=idle.offsetWidth/64;
    const restX=idle.offsetLeft+7*px,restY=idle.offsetTop+15*px;
    const pullX=restX+6*px,pullY=restY+2*px;
    const arena=layer.parentElement;
    const look=window.ForestEncounter?.aim(cue,arena.clientWidth,arena.clientHeight,movingBodyPoint);
    const offset=5*px+2;
    const targetX=point[0]+(look?.x||0)+offset,targetY=point[1]+(look?.y||0)+offset;
    const lead=cue.lead;
    const drawEnd=lead>55?55:lead/2;
    const recovery=cue.swing-lead;
    const through=lead+(recovery>55?55:recovery/2);
    const pose=age<drawEnd?0:age<lead?1:age<through?2:3;
    const [name,kx,ky]=punchPoses[pose];
    let x=targetX,y=targetY;
    if(pose===0){
      const t=age/drawEnd;
      x=restX+(pullX-restX)*t;y=restY+(pullY-restY)*t;
    }else if(pose===1){
      const t=(age-drawEnd)/(lead-drawEnd);
      x=pullX+(targetX-pullX)*t;y=pullY+(targetY-pullY)*t;
    }else if(pose===3){
      const t=((cue.swing-age)/(cue.swing-through))**2;
      x=restX+(targetX-restX)*t;y=restY+(targetY-restY)*t;
    }
    // On short screens the arm enters at a shallower angle, above the incoming hit number.
    const lift=Math.max(0,Math.min(1,(2.1-innerHeight/innerWidth)*3));
    const angle=pose===0?-12:pose===2?-6-21*lift:-7-19*lift;
    const size=idle.offsetWidth*2;
    layer.style.width=size+'px';
    layer.style.backgroundPosition=(-pose*size)+'px 0';
    layer.style.transformOrigin=(kx*px)+'px '+(ky*px)+'px';
    layer.style.transform='translate('+Math.round(x-kx*px)+'px,'+Math.round(y-ky*px)+'px) rotate('+angle+'deg)';
    layer.dataset.punchKey=cue.key;
    layer.dataset.pose=name;
    const end=[drawEnd,lead,through,cue.swing][pose];
    boundary.push(Math.min(16,end-age));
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
  // FC1. Strike points on the displayed square, including transparent margins.
  // The camera can move the actor independently of the formation's logical slot.
  const meleeAnchors={tree:[.22,.73],elder:[.68,.69],wolf:[.79,.81],boar:[.5,.53],
    golem:[.73,.63],moth:[.72,.62],tusk:[.5,.6],alpha:[.5,.6],wyrm:[.7,.68]};
  const meleeFlashFor=135;
  function meleeContact(W,H){return [W*.86,H-Math.min(W*.055,22)];}
  // FC2A. The front row sends up to two attackers. Freeze their screen order
  // once per simultaneous strike, before the HP update can rebuild the pack.
  function pairStrike(c,arena){
    const h=c.hit;
    if(c.pair || h.side!=='enemy' || h.secondary)return;
    const other=signals.find(p=>p.runId===c.runId && p.hit.at===h.at &&
      p.hit.side==='enemy' && !p.hit.secondary && p.hit.enemyId!==h.enemyId);
    if(!other || other.pair)return;
    const centre=p=>{
      const box=arena?.querySelector('[data-unit="'+CSS.escape(String(p.hit.enemyId))+'"] .hm-body')?.getBoundingClientRect();
      return box?.width?box.left+box.width/2:null;
    };
    const a=centre(c),b=centre(other);
    const leftFirst=(a!=null && b!=null && a!==b)?a<b:c.pose[0]<other.pose[0];
    const [left,right]=leftFirst?[c,other]:[other,c];
    const close=p=>p.hit.result!=='blocked' && MonsterMotion.mode(p.hit.skill)==='melee';
    // Short damage numbers share one line. Land the two effects at the same
    // depth too, so neither number reads as belonging to the nearer attack.
    const short=p=>/^−[0-9]$/.test(resultLabel(p.hit,p.shown));
    const aligned=short(left) && short(right);
    const split=left.hit.result!=='miss' && right.hit.result!=='miss';
    const xs=aligned?[.66,.86]:!split?[null,null]:close(right)?[close(left)?.66:null,null]:[.43,.75];
    left.pair={side:'left',x:xs[0],key:c.key,aligned};
    right.pair={side:'right',x:xs[1],key:c.key,aligned};
  }
  function strikeEnd(c,W,H){
    const h=c.hit;
    const near=c.pair?.aligned || (h.result!=='blocked' && MonsterMotion.mode(h.skill)==='melee');
    const end=near?meleeContact(W,H):receiverPoint(h,W,H);
    if(c.pair?.x)end[0]=W*c.pair.x;
    return end;
  }
  function meleeCut(c,age,W,H,unit,arena){
    const h=c.hit,miss=h.result==='miss';
    const progress=Math.min(1,Math.max(0,(age+90)/90));
    if(!progress)return '';
    // HP and formation updates can rebuild the pack even during preparation.
    // Keep the first measured origin for this cut unless the viewport changed.
    if(c.cutOrigin && (c.cutOrigin.W!==W || c.cutOrigin.H!==H))delete c.cutOrigin;
    if(!c.cutOrigin){
      const actor=unit?.querySelector('.hm-body')?.getBoundingClientRect();
      const plane=arena?.querySelector('.hm-fx')?.getBoundingClientRect();
      if(actor?.width && plane?.width && plane.height){
        const [ax,ay]=meleeAnchors[c.kind]||[.5,.6];
        // The square pack is bottom-aligned in the actor's box.
        const x=Math.max(6,Math.min(W-6,(actor.left+actor.width*ax-plane.left)*W/plane.width));
        const y=(actor.bottom-actor.width*(1-ay)-plane.top)*H/plane.height;
        c.cutOrigin={x,y,W,H};
      }
    }
    if(!c.cutOrigin)return '';
    const {x,y}=c.cutOrigin;
    const left=c.pair?c.pair.side==='left':x<W*.5;
    const end=miss?[W*(left?.02:.98),H*.88]:strikeEnd(c,W,H);
    const dx=end[0]-x,dy=end[1]-y;
    const reach=.12+.88*progress*progress;
    const angle=Math.atan2(dy,dx)*180/Math.PI;
    const opacity=.94*(1-Math.max(0,age)/55);
    const style='--cut-length:'+(Math.hypot(dx,dy)*reach/55).toFixed(3)+';opacity:'+opacity.toFixed(2);
    const attrs=(age<0?'data-fx-travel="enemy" ':'')+'data-fx-kind="'+html(c.kind)+'" data-fx-unit="'+html(h.enemyId)+'" data-melee-cut';
    return '<span style="'+style+'">'+effect(x+dx*reach/2,y+dy*reach/2,1,3,attrs,angle)+'</span>';
  }
  function strikeTrail(c,weapon,impactAge,W,H,point){
    const lead=enemy=>enemy?windupFor:(c.lead||windupFor);
    const enemy=c.hit.side==='enemy', t=Math.max(0,Math.min(1,(impactAge+lead(enemy))/lead(enemy)));
    const kind=weapon?.dataset.kind,origin=enemy?point:[W*.96,H*.92],end=enemy?strikeEnd(c,W,H):point;
    const travel=Math.min(1,t*t*1.1)*(c.hit.result==='miss'?.76:1);
    const dx=end[0]-origin[0],dy=end[1]-origin[1],length=Math.hypot(dx,dy) || 1;
    const x=origin[0]+dx*travel,y=origin[1]+dy*travel,angle=Math.atan2(dy,dx)*180/Math.PI+43;
    const attrs='data-fx-travel="'+c.hit.side+'" data-fx-kind="'+html(enemy?c.kind:kind)+'"';
    const frame=2+Math.min(3,Math.floor(t*4));
    if(!enemy)return effect(x,y,kind==='axe'?1:kind==='mace'?4:0,frame,attrs,angle);
    const magic=MonsterMotion.mode(c.hit.skill)==='ranged';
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
    const h=c.hit,melee=MonsterMotion.mode(h.skill)==='melee',t=motion?Math.min(1,age/(melee?meleeFlashFor:285)):0;
    const [x,y]=strikeEnd(c,W,H);
    const ranged=MonsterMotion.mode(h.skill)==='ranged',moth=ranged && c.kind==='moth',root=ranged && (c.kind==='tree'||c.kind==='elder');
    const color=moth?'violet':root?'moss':c.kind==='golem'?'stone':'fire';
    const strong=pose==='critical-hurt',size=melee?Math.min(W*(strong?.22:.18),strong?92:76):
      c.pair?.aligned?W*.26:Math.min(W*(strong?.46:.37),strong?184:148);
    const frame=motion?Math.min(3,Math.floor(t*4)):0;
    const attrs='data-fx-from="enemy" data-fx-unit="'+html(h.enemyId)+'" data-reaction-at="'+h.at+'" data-reaction="'+pose+'"';
    let fx=chip(x,y,size,frame,'impact',strong?-12:5,attrs);
    if(!motion)return melee?'<span class="hm-melee-impact">'+fx+'</span>':fx;
    for(let i=0;i<(melee?2:4);i++){
      const angle=(195+i*49)*Math.PI/180;
      const radius=size*(.18+.49*t);
      fx+=chip(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius,size*(.34-.12*t),Math.min(3,frame+1),moth && i%2?'teal':color,i*28);
    }
    return melee?'<span class="hm-melee-impact">'+fx+'</span>':fx;
  }
  // A damage number on the leftmost enemy stands beside the recent loot rail (RL1 §5, one way only).
  function keepBesideRail(host,scene){
    const safe=railEdge-(host.getBoundingClientRect().left-scene.getBoundingClientRect().left)+2;
    for(const number of host.querySelectorAll(':scope>b')){
      const x=parseFloat(number.style.left),half=number.offsetWidth/2;
      if(x-half<safe)number.style.left=(safe+half)+'px';
    }
  }
  // 속빈 사슴은 가슴 한가운데가 공격 기관이다. 타격과 효과의 원점은 그대로 두고
  // 판정문만 흉곽 양옆에 놓는다. 동시 타격이면 앞줄 몸통 안에서 한 줄 낮춘다.
  function besideStagChest(host,scene){
    if(!host.querySelector('[data-stag-chest]'))return;
    const box=host.getBoundingClientRect(),bounds=scene.getBoundingClientRect();
    const left=bounds.left-box.left+railEdge+3,right=bounds.right-box.left-3;
    // hm-damage-rise의 최대 확대율 1.16을 포함한다.
    const labels=Array.from(host.children,el=>({
      el,x:parseFloat(el.style.left),y:parseFloat(el.style.top),half:el.offsetWidth*.58+2,h:el.offsetHeight
    }));
    for(const tag of labels){
      if(!tag.el.hasAttribute('data-stag-chest'))continue;
      const span=Number(tag.el.dataset.stagChest);
      // 몸 중앙의 밝은 추를 남기고, 숫자가 이웃 적의 중심까지 멀어지지 않게 한다.
      const gap=span*.04+tag.half;
      const candidates=[];
      for(const direction of [-1,1]){
        const x=tag.x+direction*gap;
        if(x-tag.half<left||x+tag.half>right)continue;
        const neighbors=labels.filter(other=>tag!==other&&Math.abs(x-other.x)<tag.half+other.half);
        const down=Math.max(0,...neighbors.filter(other=>other.y-tag.y<tag.h*.45+other.h*.77+3)
          .map(other=>other.y-tag.y+tag.h*.77+other.h*.45+3));
        candidates.push({x,down});
      }
      if(!candidates.length)continue;
      const best=candidates.sort((a,b)=>Math.min(a.down,span*.16)-Math.min(b.down,span*.16))[0];
      // 아래 줄의 숫자는 어깨 바깥이 아닌 옆구리 선에 붙인다.
      tag.x=best.down?tag.x+Math.sign(best.x-tag.x)*tag.half:best.x;
      tag.y+=Math.min(best.down,span*.16);
      tag.el.style.left=tag.x+'px';
      tag.el.style.top=tag.y+'px';
    }
  }
  function separateSweepHits(host){
    const extra=Array.from(host.querySelectorAll('[data-hit-skill="sweep"][data-secondary=true]'));
    if(!extra.length)return;
    const others=Array.from(host.children).filter(node=>!extra.includes(node));
    const box=node=>({x:parseFloat(node.style.left),y:parseFloat(node.style.top),w:node.offsetWidth*.58,h:node.offsetHeight*.58});
    const placed=others.map(box);
    for(const node of extra){
      const tag=box(node), step=tag.h*2+4;
      const separated=[0,step,-step,2*step,-2*step].map(offset=>tag.y+offset).find(y=>
        y-tag.h>=0 && y+tag.h<=host.clientHeight && !placed.some(other=>
          Math.abs(other.x-tag.x)<other.w+tag.w+3 && Math.abs(other.y-y)<other.h+tag.h+3));
      if(separated!==undefined){tag.y=separated;node.style.top=separated+'px';}
      placed.push(tag);
    }
  }
  // FC3B. The number and the actor share the camera translation. Use the
  // corrected torso position and the projected sole, including sprite padding.
  function damageArc(tag,cue,host,scene){
    const plane=host.getBoundingClientRect(),bounds=scene.getBoundingClientRect();
    const half=tag.offsetWidth/2,h=tag.offsetHeight;
    const left=bounds.left+railEdge+3-plane.left+half,right=bounds.right-3-plane.left-half;
    const x=Math.max(left,Math.min(right,parseFloat(tag.style.left)));
    const y=parseFloat(tag.style.top);
    const [,bottom,,height]=cue.pose;
    const sole=host.clientHeight*(1-(bottom+height*(cue.forestPoint?.sole||0))/100);
    let ceiling=bounds.top+3;
    for(const bar of scene.querySelectorAll('.hm-mob-hp,.journey-gate')){
      const r=bar.getBoundingClientRect();
      if(r.right>=plane.left+x-half && r.left<=plane.left+x+half && r.bottom<=plane.top+y)
        ceiling=Math.max(ceiling,r.bottom+3);
    }
    const rise=Math.max(0,Math.min(parseFloat(getComputedStyle(tag).fontSize),plane.top+y-.65*h-ceiling));
    tag.style.left=x+'px';
    tag.style.setProperty('--hit-peak',-rise+'px');
    tag.style.setProperty('--hit-ground',(Math.min(sole,bounds.bottom-plane.top-3)-y-.35*h)+'px');
  }
  function hitText(label){
    const pieces=/^(.*?) (−?\d+)$/.exec(label);
    if(!pieces)return html(label);
    return '<em>'+html(pieces[1])+' </em><span>'+html(pieces[2])+'</span>';
  }
  // The red fill already shows the settled HP. Only the newest lost interval belongs to this bar.
  function paintEnemyLoss(scene,now){
    const hold=125, shrink=220;
    if(!signals.some(c=>c.loss && now>=c.contact && now<c.contact+hold+shrink))return;
    for(const bar of scene.querySelectorAll('.hm-mob[data-unit] .hm-mob-hp')){
      const id=bar.closest('[data-unit]').dataset.unit;
      const cue=signals.findLast(c=>c.loss && c.runId===scene.dataset.pathRun && String(c.hit.enemyId)===id &&
        c.motionEpoch===MonsterMotion.epoch && now>=c.contact);
      if(!cue || cue.loss.to!==Number(bar.getAttribute('aria-valuenow')))continue;
      const age=now-cue.contact,old=bar.querySelector('.hm-hp-loss');
      if(age>=hold+shrink || old?.dataset.event===cue.key)continue;
      const max=Number(bar.getAttribute('aria-valuemax'));
      const trail=document.createElement('span');
      trail.className='hm-hp-loss';
      trail.dataset.event=cue.key;
      trail.setAttribute('aria-hidden','true');
      trail.style.left=100*cue.loss.to/max+'%';
      trail.style.width=100*(cue.loss.from-cue.loss.to)/max+'%';
      old?.remove();
      bar.append(trail);
      // On a redraw, continue from the same contact rather than flashing again.
      const anim=trail.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],
        {delay:hold-age,duration:shrink,fill:'both'});
      anim.onfinish=()=>trail.remove();
    }
  }
  function paintHits(){
    clearTimeout(signalTimer);
    const now=performance.now(), scene=document.querySelector('.hunt-map');
    if(!scene || modal || panel || document.hidden){window.ForestEncounter?.hold();clearHits();return;}
    if(frames.length && frames[0].time<=now){
      while(frames.length && frames[0].time<=now)shownRun=frames.shift().run;
      render();return;
    }
    for(let i=signals.length-1;i>=0;i--)if(now-signals[i].contact>=visibleFor)signals.splice(i,1);
    const m=Game.mapStatus(state);
    if(signalMapId && signalMapId!==(m.run?.id ?? m.last?.id) && signalMapId!==seamFrom){clearHits();return;}
    const incoming=[],outgoing=new Map(),badges=new Map(),effects=[],ghosts=[],reactions=new Map(),boundary=frames.length?[frames[0].time-now]:[];
    const arena=scene.querySelector('.hm-scene'),W=arena?.clientWidth,H=arena?.clientHeight, motion=motionEnabled();
    window.ForestEncounter?.prepare(scene,signals,stamp,motion,MonsterMotion.epoch,
      ()=>allowed()&&!fieldBagOpen&&!sheet,bodyPoint,movingBodyPoint,collectOnStep,moveGroundLoot);
    if((!motion||HuntDepth.forestUnavailable||!window.ForestEncounter) && scene.hasAttribute('data-approach-row'))
      collectOnStep(scene.dataset.pathRun,Number(scene.dataset.pathDistance),now,true);
    if(motion)for(const c of signals)if(c.kind!=='wolf' && c.hit.side==='enemy' && c.motionEpoch===MonsterMotion.epoch){
      if(stillFor(c.kind) || window.ForestActorPacks?.ready(c.kind)){delete c.close;continue;}
      const key=W+':'+H+':'+signals.filter(other=>other.hit.side==='enemy' && MonsterMotion.mode(other.hit.skill)==='melee' && Math.abs(other.contact-c.contact)<150).map(other=>other.key).join('|');
      if(c.closeSize!==key){c.close=planMonster(c,W,H);c.closeSize=key;}
    }
    let hand=null,punch=null,wood=null,ownSwing=false;
    const pairLabels=new Map();
    for(const c of signals){
      const age=now-c.start, impactAge=now-c.contact;
      if(age<0){boundary.push(-age);continue;}
      const h=c.hit,enemy=h.side==='enemy',point=movingBodyPoint(c,W,H,enemy?now:c.contact),unit=scene.querySelector('[data-unit="'+CSS.escape(String(h.enemyId))+'"]');
      if(enemy)pairStrike(c,arena);
      const moving=motion && c.motionEpoch===MonsterMotion.epoch;
      const packed=window.ForestActorPacks?.ready(c.kind);
      const skill=DiceCombat.enemySkills[h.skill]?.name || '공격';
      if(moving && c.bare && c.lead>0 && age<c.swing)punch={cue:c,age,point,boundary};
      if(moving && c.wood && c.lead>0 && age<c.swing)wood={cue:c,age,point,boundary};
      if(moving && !enemy && h.defeated){
        if(impactAge<0)monsterGhost(c,unit,impactAge);
        else{
          const ghost=monsterGhost(c,unit,impactAge);
          if(ghost){ghosts.push(ghost);boundary.push(Math.min(24,MonsterMotion.duration.death-impactAge));}
          if(unit)unit.dataset.monsterHidden='true';
        }
      }
      if(!enemy && impactAge>=0){
        // Once the pack advances, the previous occupant's numbers and particles
        // must not linger over its replacement, even when motion is reduced.
        const cell=Number.isInteger(h.cell)?scene.querySelector('.hm-mob[data-cell="'+h.cell+'"]'):null;
        if((h.defeated && !unit) || (cell && cell!==unit) || (unit?.hasAttribute('data-cell') && Number(unit.dataset.cell)!==h.cell))continue;
      }
      const pose=receiverPose(h);
      if(moving && enemy && pose){
        const blocking=h.result==='blocked',from=blocking?c.start:c.contact,duration=blocking?guardFor:hurtFor;
        const elapsed=now-from;
        if(elapsed>=0 && elapsed<duration){
          if(!hand || from>=hand.from)hand={cue:c,pose,from};
          boundary.push(duration-elapsed);
        }
      }
      if(moving && age<(enemy?lungeFor:c.swing||lungeFor)){
        if(enemy){
          if(c.kind!=='wolf' && unit && !unit.hasAttribute('data-monster-hidden')){
            if(!packed && !stillFor(c.kind)){
            const actor=unit.querySelector('.hm-action-pose');
            actor.classList.add('hm-lunge');
            MonsterMotion.attack(actor,c.kind,{key:c.key,at:h.at,age,contact:windupFor/lungeFor,boss:c.grade==='boss',miss:h.result==='miss',move:h.skill,close:c.close});
            actor.dataset.monsterPhase=impactAge<0?'prepare':'recover';
            const sprite=unit.querySelector('.hm-sheet img');
            if(sprite && sprite.dataset.monsterKey!==c.key){
              const animation=sprite.animate([{transform:'translateX(-50%)',offset:0},
                {transform:'translateX(-62.5%)',offset:.25},{transform:'translateX(-75%)',offset:.5},
                {transform:'translateX(-87.5%)',offset:.75},{transform:'translateX(-87.5%)',offset:1}],{duration:lungeFor,easing:'steps(1,end)',fill:'none'});
              animation.currentTime=age;sprite.dataset.monsterKey=c.key;
            }
            }
            boundary.push(Math.min(24,lungeFor-age));
          }
        }
        else if(!h.secondary){
          // The recovery after the follow-through (65%) gives way to the reaction to an enemy blow (PB1 §7.1).
          const swing=c.swing||lungeFor,through=Math.round(swing*.65);
          if(age<through){ownSwing=true;boundary.push(through-age);}
          else boundary.push(swing-age);
          const weapon=scene.querySelector('.hm-weapon');
          if(weapon && !c.wood && weapon.dataset.mapMotion!==c.key && age<through){
            weapon.dataset.strike=Number.isInteger(h.cell)&&h.skill==='strike'?weapon.dataset.kind:'';
            weapon.style.setProperty('--hm-swing-ms',swing+'ms');
            aim(weapon,c);restartPhase(weapon,'hm-swing',c,age,swing);
          }
        }
      }
      if(c.kind!=='wolf' && (c.kind==='boar' || !stillFor(c.kind)) && enemy && unit)badges.set(unit.dataset.unit,skill);
      if(impactAge<0){
        if(moving && !h.secondary){
          // WS2 carries its own white arc. The fist and the wooden sword both
          // follow their resolved targets without a second generic travel line.
          if(enemy && MonsterMotion.mode(h.skill)==='melee')
            effects.push(meleeCut(c,impactAge,W,H,unit,arena));
          else if(!c.wood && (enemy || !scene.querySelector(".hm-bare-hand")))
            effects.push(strikeTrail(c,scene.querySelector('.hm-weapon'),impactAge,W,H,point));
          boundary.push(17);
        }
        boundary.push(-impactAge);continue;
      }
      if(!c.sounded){
        c.sounded=true;
        if(prefs.sound && !h.secondary){
          // A wound can still tick on a miss. Follow the strike verdict, not total damage.
          const sound=h.result==='miss'?'miss':h.result==='blocked'?'block':
            enemy && h.damage>0 && !c.bleedOnly?'received':'slash';
          GameSound.play(sound,0,true);
        }
      }
      if(moving && h.damage && enemy)restartPhase(scene.querySelector('.hm-player'),'hm-foe-hit',c,impactAge);
      if(c.kind!=='wolf' && moving && !enemy && unit && !h.defeated){
        const name=packed || stillFor(c.kind)?null:monsterReaction(c),duration=MonsterMotion.duration[name];
        if(name && impactAge<duration){
          const prior=reactions.get(unit);
          if(!prior || c.contact>prior.c.contact || (c.contact===prior.c.contact &&
            MonsterMotion.priority[name]>MonsterMotion.priority[prior.name]))reactions.set(unit,{c,name,age:impactAge});
          boundary.push(Math.min(24,duration-impactAge));
        }
      }
      const skillName=Game.skillLoadout.skills[h.skillId]?.name;
      const label=resultLabel(h,skillName?h.skillDamage:c.shown),critical=h.critical || h.result==='critical';
      if(enemy){
        const text='<span data-attack-from="'+html(h.enemyId)+'" data-hit-at="'+h.at+'"><b data-critical="'+critical+'">'+hitText(label)+'</b></span>';
        if(!c.pair)incoming.push(text);
        else {
          let pair=pairLabels.get(c.pair.key);
          if(!pair){
            pair={index:incoming.length,left:'',right:''};
            pairLabels.set(c.pair.key,pair);
          }
          pair[c.pair.side]=text;
          incoming[pair.index]='<span class="hm-paired-hits"'+(c.pair.aligned?' data-short-hits':'')+'>'+pair.left+pair.right+'</span>';
        }
      }else if(scene.querySelector('.hm-pack')){
        const pos='left:'+point[0]+'px;top:'+point[1]+'px';
        const oldStag=c.kind==='hollow-stag'&&!finalFernFor(c.kind);
        const chest=oldStag?' data-stag-chest="'+Math.round(c.pose[2]*W/100)+'"':'';
        // PB1 §7.1: one number above one enemy, the newest; at 690 ms an older number would still be up.
        const prior=outgoing.get(h.enemyId);
        const hitLabel=skillName && !h.secondary?skillName+' · '+label:label;
        const face=skillName && !h.damage?'<em>'+html(hitLabel)+'</em>':hitText(hitLabel);
        const arc=moving && h.damage>0 && /−\d/.test(label);
        if(arc && impactAge<560)boundary.push(560-impactAge);
        if(!prior || prior.contact<=c.contact)outgoing.set(h.enemyId,{contact:c.contact,html:arc && impactAge>=560?'':'<b data-hit-at="'+h.at+'"'+(arc?' data-hit-arc':'')+(Number.isInteger(h.cell)?' data-hit-cell="'+h.cell+'"':'')+' data-hit-unit="'+html(h.enemyId)+'" data-secondary="'+!!h.secondary+'" data-critical="'+critical+'"'+chest+
          (skillName?' data-hit-skill="'+html(h.skillId)+'"':'')+' style="'+pos+'" aria-label="'+html(h.enemyName+' '+(skillName && h.secondary?skillName+' · ':'')+hitLabel)+'">'+face+(h.defeated?'<small>격파</small>':'')+'</b>'});
      }
      const melee=enemy && MonsterMotion.mode(h.skill)==='melee';
      if(melee && moving && !h.secondary && impactAge<55){
        effects.push(meleeCut(c,impactAge,W,H,unit,arena));
        boundary.push(Math.min(17,55-impactAge));
      }
      const life=motion?(enemy && h.result==='blocked'?235:melee?meleeFlashFor:markerFor):stillMarkerFor;
      if(pose && impactAge<life && scene.querySelector('.hm-pack')){
        const [x,y]=enemy?strikeEnd(c,W,H):point;
        effects.push(h.result==='blocked'?ward(c,pose,x,y,impactAge,moving,W):receivedImpact(c,W,H,impactAge,moving,pose));
        boundary.push(moving?Math.min(24,life-impactAge):life-impactAge);
      }else if(!pose && moving && !enemy && impactAge<300 && h.result!=='miss' && h.damage){
        const weapon=scene.querySelector('.hm-weapon'),kind=weapon?.dataset.kind;
        const row=kind==='mace'||scene.querySelector('.hm-bare-hand')?4:kind==='axe'?1:0, frame=Math.min(7,2+Math.floor(impactAge/47));
        // 사슴 피격 시 잔광과 불꽃은 튕기는 어깨(128칸 정면에서 화면 오른쪽)에 남긴다.
        // 검의 접촉점과 전투 시계, 중앙을 향한 카메라, 판정문은 원래 좌표를 쓴다.
        const shoulder=c.kind==='hollow-stag' && !finalFernFor(c.kind) && packed &&
          ['hurt','critical-hurt','guard-damage'].includes(monsterReaction(c));
        const unitPx=shoulder?Math.min(c.pose[2]*W,c.pose[3]*H)/12800:0;
        const x=point[0]+15*unitPx,y=point[1]-19*unitPx;
        const attrs='data-fx-from="player" data-fx-unit="'+html(h.enemyId)+'" data-fx-kind="'+html(kind || '')+'" data-fx-small="'+!!h.secondary+'"';
        // Keep the impact spark and damage number. Secondary damage never
        // starts another arc on the wooden sword.
        if(!c.wood && !(h.secondary && weapon?.dataset.art==='wood-sword'))
          effects.push(effect(x,y,row,frame,attrs,kind==='dagger'?-22:kind==='sword'?24:0));
        if(!h.secondary && impactAge<205)effects.push(effect(x,y,4,Math.min(7,2+Math.floor(impactAge/36)), 'data-fx-core="'+(critical?'critical':'player')+'"'));
        boundary.push(Math.min(24,300-impactAge));
      }
      boundary.push(visibleFor-impactAge);
    }
    // Words in the middle of the forest own the moment; health and the flask count still show the heal.
    const centred=!!scene.querySelector('.hm-stage,.hm-discovery') || scene.dataset.lootFinale==='true';
    // The same for both sides' hit words: a result or a discovery in the middle never stands with them.
    if(centred){incoming.length=0;outgoing.clear();}
    for(let i=heals.length-1;i>=0;i--)if(now-heals[i].show>=healFor)heals.splice(i,1);
    for(const c of heals){
      const age=now-c.show;
      if(age<0){boundary.push(-age);continue;}
      boundary.push(healFor-age);
      if(centred)continue;
      incoming.push('<span data-heal-key="'+html(c.key)+'" data-heal="'+c.heal.kind+'"><b><em>'+(c.heal.kind==='auto'?'자동 회복':'회복')+' </em><span>+'+healAmount(c.heal.amount)+'</span></b></span>');
    }
    for(const [unit,{c,name,age}] of reactions)MonsterMotion.reaction(unit.querySelector('.hm-react-pose'),name,
      {key:c.key,at:c.hit.at,age,kind:c.kind,boss:c.grade==='boss',direction:c.pose[0]<50?-1:1});
    let remains=scene.querySelector('.hm-monster-remains');
    if(!remains && ghosts.length){remains=document.createElement('div');remains.className='hm-monster-remains';remains.setAttribute('aria-hidden','true');arena?.append(remains);}
    if(remains){
      const key=signals.filter(c=>motion && c.motionEpoch===MonsterMotion.epoch && c.hit.side==='player' && c.hit.defeated && now>=c.contact && now<c.contact+MonsterMotion.duration.death).map(c=>c.key).join('|');
      if(remains.dataset.monsterContent!==key){remains.innerHTML=ghosts.join('');remains.dataset.monsterContent=key;}
    }
    window.ForestEncounter?.sync(scene,signals);
    const packDelay=window.ForestActorPacks?.draw(scene,signals,now,motion,MonsterMotion.epoch,paintHits);
    if(packDelay)boundary.push(packDelay);
    showHandReaction(scene,ownSwing?null:hand,now);
    if(punchSheet)showPunch(scene,punch);
    if(woodSheet)showWood(scene,wood);
    scene.querySelectorAll('.hm-attacker-cue').forEach(el=>{el.textContent=badges.get(el.closest('[data-unit]').dataset.unit)||'';});
    let changedText=false;
    for(const [selector,rows] of [['[data-map-signals="player"]',incoming],['[data-map-signals="enemy"]',[...outgoing.values()].map(o=>o.html)],['.hm-fx',effects]]){
      const host=scene.querySelector(selector);
      if(host){
        const markup=rows.join('');
        if(host.dataset.content!==markup){
          host.innerHTML=markup;host.dataset.content=markup;
          changedText||=host.matches('[data-map-signals]');
          if(host.matches('[data-map-signals="enemy"]')){
            if(railEdge)keepBesideRail(host,scene);
            besideStagChest(host,scene);
            separateSweepHits(host);
          }
          if(motion && host.matches('[data-map-signals]')){
            for(const tag of host.querySelectorAll('[data-hit-at]')){
              const cue=signals.find(c=>c.hit.at===Number(tag.dataset.hitAt) &&
                (!tag.dataset.hitUnit || (c.hit.side==='player' && String(c.hit.enemyId)===tag.dataset.hitUnit)));
              const number=tag.matches('b')?tag:tag.querySelector('b');
              if(cue && tag.hasAttribute('data-hit-arc'))damageArc(tag,cue,host,scene);
              if(cue && number)number.style.animationDelay=-Math.max(0,now-cue.contact)+'ms';
            }
            for(const tag of host.querySelectorAll('[data-heal-key]')){
              const cue=heals.find(c=>c.key===tag.dataset.healKey);
              if(cue)tag.querySelector('b').style.animationDelay=-Math.max(0,now-cue.show)+'ms';
            }
          }
        }
      }
    }
    if(changedText){
      const loot=scene.querySelector('[data-loot-drops]');
      if(loot)settleLootNotes(loot,scene);
    }
    if(motion)paintEnemyLoss(scene,now);
    if(boundary.length)signalTimer=setTimeout(paintHits,Math.max(1,Math.ceil(Math.min(...boundary))));
  }
  function pause(keepHits=false) {
    window.ForestEncounter?.hold();
    clearTimeout(approachTimer);
    HuntDepth.finish();
    playing=false;liveId='';generation++;
    stopDiscoveryClock(true);
    if(!keepHits)clearHits();
  }
  function play(id) {
    stopDiscoveryClock(true);
    playing=true;liveId=id;stamp=performance.now();generation++;packSeam='';
  }
  function legacyHeld(s) {
    return !!(s.hunt || s.artisanCache?.status==='pending' || s.chests?.some(c=>c.source==='forest' && c.id===s.lastHunt?.chestId));
  }
  function usesLegacy(s) {
    // A restored fight has no session selection yet. Keep its own result/retreat
    // route after the final action, until the player explicitly returns to maps.
    if(legacyHeld(s)||HuntWatch.active)legacy=true;
    return legacyHeld(s) || legacy && !Game.mapStatus(s).run || HuntWatch.active;
  }
  function legacyLink(s) { return legacyHeld(s)||HuntWatch.active?'':btn('maps','지도 사냥으로'); }
  // RL2 §R2-5: the detail opened from a rail cell is the one modal the hunt continues behind.
  const allowed = () => ready && !storageError && !restarting && !document.hidden && current()==='forest' && phonePage()==='hunt' && (!modal || RecentLoot.exempt(railGuard,modal)) && !panel;
  // Pictures are not drawn behind any modal: the rail records the loot by comparing states.
  const drawing = () => allowed() && !modal;
  function limits(m) {return Math.max(1,m.highest+(m.tickets>0?1:0));}
  function selection(m) {
    const resultId=m.last?.id || '';
    // Apply the result's default once, so later renders preserve manual replay choices.
    if(selectedResultId!==resultId){
      selectedResultId=resultId;
      tier=m.last?m.last.tier+(m.last.won?1:0):0;
    }
    tier = Math.min(stageLimit(m),Math.max(1,tier || m.highest || 1));
    return tier;
  }
  const meter=(cur,max)=>'<span class="hm-meter"><i style="width:'+Math.min(100,Math.max(0,100*cur/Math.max(1,max)))+'%"></i></span>';
  // HT1: a map entered under the threat rules carries a flask. Older runs keep their old screen.
  const threatRun=r=>!!r?.potion && r.version>=Game.mapRules.threatVersion;
  const crisisShare=.25;
  // The basic blow of dice-combat.js before guard, wards and affixes: an estimate for the entry sheet.
  // Version 10 keeps the armour rating and moves the mitigation constant instead (PB1 §1.2: 8 → 23.448).
  // Version 10 rounds a blow on its expected value (7.5 lands as 7 or 8 half the time each), so its sheet shows
  // that expected value to one decimal; earlier versions round to the nearest whole point.
  function basicHit(attack,hero,c=8,exact=false){
    const st=hero.bladeCombat||{},rating=st.armorRating||0;
    return (exact?n=>n:Math.round)(attack*(1-(rating>0?Math.min(.5,rating/(rating+c*attack)):0))*(1-(st.defense||0)/100));
  }
  // PB1: a map of version 10 fights in the researched units. The next entry is one when its balance revision
  // may be entered (a draft is refused until gate C publishes it).
  const unitRun=r=>!!r && r.version>=Game.mapRules.unitVersion;
  const nextUnits=()=>Game.mapRules.unitAdmissible();
  const fallsBy=new Set(['frailty','fury','wither','ambush']);
  // The written multiplier of an effect (its label), and the strength the rules apply: version 10 seals the
  // effective one (m^(1 − offset), web/map-equations.js); earlier versions use the written one.
  const writtenOf=e=>1+(fallsBy.has(e.key)?-1:1)*e.value/100;
  function effectsOf(r,tier){
    if(unitRun(r))return r.threat.effects;
    if(!r && nextUnits())return Game.mapEquations.effects(tier,Game.mapEquations.latest());
    return null;
  }
  function mapEffect(r,key){
    if(unitRun(r))return r.threat.effects?.[key] ?? 1;
    const e=Game.mapRules.preview(r.tier).effects.find(e=>e.key===key);
    return e?writtenOf(e):1;
  }
  // One effect line in the strength it really has (PB1 §12.6-2). An effect outside the formula keeps its label.
  function effectLabel(e,sealed){
    const m=sealed?.[e.key];
    return m===undefined?e.label:e.label.replace(/[+−]\d+%/,UnitDisplay.effectPercent(m));
  }
  function flaskState(r){
    const p=r.potion,wait=Math.max(0,p.readyAt-r.elapsed);
    // The rule clock stands still at a find: a wait started there cannot count down, so no seconds are promised.
    return {charges:p.charges,wait,state:p.charges<1?'empty':wait>0?(r.phase==='event'||r.phase==='level'?'held':'cooling'):r.hp>=r.maxHp?'full':'ready'};
  }
  // The flask stands in its own cell at the bottom right (70×58), on every font: the cell is empty when a map has none.
  function flask(r){
    const {charges,wait,state}=flaskState(r),seconds=Math.ceil(wait/1000);
    const note={empty:'남은 회복약 없음',cooling:seconds+'초 뒤 사용 가능',held:'사냥을 이어가면 다시 사용',full:'체력 가득',ready:''}[state];
    return '<button type="button" class="hm-side hm-flask" data-map-action="heal" data-flask="'+state+'" aria-disabled="'+(state!=='ready')+
      '" aria-label="회복약 사용, 남은 '+charges+'개'+(note?', '+note:'')+'">'+
      '<span class="hm-flask-face" aria-hidden="true"><i class="hm-flask-art"></i><b>'+charges+'</b><small>'+(state==='cooling'?seconds+'초':'회복')+'</small>'+
      (state==='cooling'?meter(r.threat.cooldown-wait,r.threat.cooldown):'')+'</span></button>';
  }
  // The running map's sheet (`지도 효과`) is opened from the menu (docs/boss-auto/plan.md §6), under the condition its
  // button in the tools row had: a map is running and the screen is not a stage's (the stage sheet shows a stage's own
  // effects). Not met: no item at all, and a press that arrives late is dropped.
  function effectsShown(s){
    if(usesLegacy(s))return false;
    const r=Game.mapStatus(s).run;
    return !!r && !(!Game.firstJourney.fieldOpen(s) && stagedRules(s) && r.version>=Game.mapRules.stageVersion);
  }
  // The scene has no way out of its own any more: the menu carries the adventure map and, once shown, the field income.
  // data-menu-lead: the screen's own item, which the menu puts first (game-ui.js shell).
  function menuLink(s){
    let income=false;
    try { income=Apprentice.reveal(s).fieldIncome; } catch {}
    return (effectsShown(s)?'<button type="button" class="ghost" data-map-action="effects" data-menu-lead>'+icon('scroll-text')+'지도 효과</button>':'')+
      go('world/map',icon('compass')+'모험 지도','ghost')+(income?go('forest/field',icon('hand-coins')+'배치 수익','ghost'):'');
  }
  function threatLines(m,p,hero,selected){
    // The next entry uses the threat rules; a running older map never shows these lines.
    if(m.run && !threatRun(m.run))return '';
    const units=m.run?unitRun(m.run):nextUnits();
    const rules=m.run?m.run.threat:Game.mapRules.threatAt(selected,units?Game.mapRules.unitVersion:Game.mapRules.threatVersion);
    // A preview's hero is the older-unit snapshot: its health converts once, as admission does.
    const hp=units&&!m.run?UnitDisplay.health(hero.hp):hero.hp;
    const maxHp=m.run?m.run.maxHp:Math.max(1,Math.round(hp*(p.effects.length>=4?.94:1)));
    const might=units?(rules.effects?.might ?? 1):p.effects.some(e=>e.key==='might')?1.12:1;
    const hit=basicHit(rules.normal*might,hero,units?(m.run?.hero.bladeCombat.units?.rating ?? UnitDisplay.units().rating):8,units);
    return '<p data-map-threat>일반 한 방 약 '+(units?UnitDisplay.shortDecimal(hit):fmt(hit))+' · 내 체력 '+fmt(maxHp)+' (약 '+Math.round(100*hit/maxHp)+'%)</p>'+
      '<p data-map-flask-rule>회복약 시작 '+Game.mapRules.threatRules.start+' · 최대 '+rules.cap+' · 체력 '+Math.round(rules.auto*100)+'% 이하 자동 사용</p>';
  }
  function preview(s, m, selected) {
    const p=Game.mapRules.preview(selected),base=Game.mapRules.preview(1);
    const hero=m.run?.hero || Game.mapSnapshot(s);
    const sealed=m.run?(threatRun(m.run)?effectsOf(m.run):null):effectsOf(null,selected);
    const units=m.run?unitRun(m.run):nextUnits();
    const weapon=units?(m.run?UnitDisplay.heroWeapon(m.run.hero):UnitDisplay.weaponOf(s,Game.blades.current(s))):null;
    const f=n=>Number(n.toFixed(3))+'%';
    const goldRule=m.run?.delivery?.version===1 ? '진행 중인 지도는 출발 때 정한 이전 골드 지급 규칙을 유지합니다. 다음 입장부터 적의 강함에 따른 골드를 받습니다.' :
      '처치 골드는 적의 체력·공격력·공격 간격과 지도 위험에 따라 달라지며, 처치 즉시 받습니다. 보급·상자 골드는 이 지도의 기준 보상에 비례합니다.';
    const [threat,flaskRule='']=threatLines(m,p,hero,selected).split(/(?=<p data-map-flask-rule>)/);
    const share=Math.round(Game.heroLevel.penalty.share*100);
    return {
      entry:'<p data-auto-entry>'+selected+'단계 · '+(selected===1 || selected<=m.highest?'지도 없이 입장':'도전 지도 1장 사용')+' · 지도 효과 '+p.effects.length+'개</p>',
      risk:nextUnits() && selected>=Game.heroLevel.penalty.fromTier?'<p data-auto-risk>패배 시 경험치 −'+share+'%</p>':'',
      threat,flaskRule,
      best:'<p>최고 완주 '+m.highest+'단계 · '+(m.highest+1)+'단계 지도 '+m.tickets+'장</p>',
      weapon:weapon?'<p data-map-weapon>출발 장비 '+UnitDisplay.text(weapon).split(' · ').concat('초당 '+weapon.rateText+'회').map(part=>'<span>'+part+'</span>').join(' · ')+'</p>':'<p>출발 장비 기본 평타 '+HuntStrikes.interval(hero.intervalMs)+'</p>',
      gold:'<p data-map-gold-rule>'+goldRule+'</p>',
      // The count stands on the entry line; the list has no second copy of it.
      effects:p.effects.length?'<ul aria-label="지도 효과">'+p.effects.map(e=>'<li>'+html(effectLabel(e,sealed))+'</li>').join('')+'</ul>':'',
      odds:'<p>처치당 장비 획득 확률</p><ul>'+Object.entries(p.odds).map(([id,o])=>'<li>'+html(grades[id] || id)+' · 희귀 이상 '+(p.effects.length?f(base.displayOdds[id].rarePlus)+' → ':'')+f(p.displayOdds[id].rarePlus)+' · 유니크 '+(p.effects.length?f(base.odds[id].unique)+' → ':'')+f(o.unique)+'</li>').join('')+'</ul>'};
  }
  // The running map's sheet (`지도 효과`): everything about it, the gold rule included.
  function effectsSheet(s,m,n){
    const v=preview(s,m,n);
    return '<div class="hm-details"><h2>지도 효과</h2>'+v.risk+v.entry+v.threat+v.flaskRule+v.best+v.weapon+v.gold+v.effects+v.odds+btn('close','돌아가기')+'</div>';
  }
  // BC1 stage sheet (plan-boss.md §7 (v2), design-boss-challenge.md 시안 56·57 안 A): opened from the stage name. The chosen
  // cell's boss, its effects in short words and, on `자세히`, the gear odds and the gold rule; under them every stage reached
  // (1 to highest + 1) as a cell, and `닫기`·`이동`. `이동` is the rules' mapStage. A boss fight cannot move (§5.4).
  const stageEffectWords={vitality:'적 체력',fatigue:'내 공격 간격',might:'적 공격력',frailty:'내 최대 체력',fury:'적 공격 간격',
    elite:'매직↑ 체력',wither:'회복량',champion:'보스 체력',ambush:'적 첫 공격 준비',ritual:'적 기술 피해'};
  const stageRevision=()=>Game.mapRules.revisionFor(Game.mapRules.stageVersion);
  function stageEffect(e,sealed){
    const m=sealed?.[e.key],percent=m===undefined?(e.label.match(/[+−]\d+%/)||[''])[0]:UnitDisplay.effectPercent(m);
    return stageEffectWords[e.key]?stageEffectWords[e.key]+' '+percent:effectLabel(e,sealed);
  }
  const stageFighting=r=>r?.stage==='boss' && r.version>=Game.mapRules.stageVersion;
  const stageLockWhy='보스와 싸우는 중에는 스테이지를 옮길 수 없습니다';
  function stageSheet(s,m){
    const now=Game.mapStage(s),top=m.highest+1,pick=Math.min(top,Math.max(1,stagePick||now)),r=m.run,fighting=stageFighting(r);
    const kind=Game.mapRules.stageBossKind(pick),boss=Game.trail.enemy(1,kind).name;
    // GD1 [v2-c5]: the stage of the map in progress shows the drop revision that map sealed; any other stage the latest.
    const p=Game.mapRules.stageOdds(pick,r),rev=stageRevision(),sealed=Game.mapEquations.effects(pick,rev);
    const effects=p.effects.length?'<ul class="hm-stage-effects" aria-label="스테이지 효과">'+p.effects.map(e=>'<li>'+html(stageEffect(e,sealed))+'</li>').join('')+'</ul>':
      '<p class="hm-stage-effects" data-none>효과 없음</p>';
    // A pack's gear odds carry the stage's sealed share (hunting-map.js gearShare); the boss leaves one piece on its first win.
    const share=Game.mapEquations.stage(rev,pick)?.gearFactor ?? 1,f=n=>Number((n*share).toPrecision(2))+'%';
    const fieldGearOdds=(id,key,legacy)=>{
      const gear=p.fieldGear?.[id];
      if(!gear?.boosted)return f(legacy);
      const chance=DropTables.atLeastOne(gear.expected,gear[key]);
      const shown=Number((chance*100).toPrecision(2));
      return shown===100 && chance<1?'99% 초과':shown+'%';
    };
    const more=stageMore?'<div class="hm-stage-more" id="hm-stage-more"><p>처치당 장비 획득 확률</p><ul>'+
      ['normal','magic','rare','unique'].map(id=>'<li>'+html(grades[id] || id)+' · 등장 '+p.gradeShare[id]/100+'% · 희귀 이상 '+fieldGearOdds(id,'displayRarePlus',p.displayOdds[id].rarePlus)+' · 유니크 '+fieldGearOdds(id,'unique',p.odds[id].unique)+'</li>').join('')+
      '<li>보스 · 처음 이길 때 '+(p.bossRareFloor?'레어 이상 ':'')+'장비 1개</li></ul><p data-map-gold-rule>골드는 처치 즉시 받습니다. 스테이지 보스는 처음 이길 때 골드를 더 줍니다.</p></div>':'';
    const cells=[];
    for(let i=1;i<=top;i++){
      const tag=i===now?'지금':i===top?'최고':'';
      cells.push('<button type="button" data-map-action="stage-pick" data-stage="'+i+'" aria-pressed="'+(i===pick)+'"'+(tag?' data-tag="'+(i===now?'now':'top')+'"':'')+
        ' aria-label="'+i+'단계'+(tag?' · '+tag:'')+'"><b>'+i+'</b>'+(tag?'<small>'+tag+'</small>':'')+'</button>');
    }
    const off=fighting || pick===now || startPending;
    const essence=Game.essence?.status(s), sources=fighting || pick!==now ? [] : Game.essence?.sources(s) ?? [];
    const sourceButtons=sources.length ? '<div class="hm-row hm-essence-goals" role="group" aria-label="에센스 획득처">'+
      sources.map(e=>'<button type="button" data-map-action="essence-source" data-essence-kind="'+html(e.id)+
        '" aria-pressed="'+(essence.source===e.id)+'"><b>'+html(e.name)+'</b><small>'+html(e.detail)+'</small></button>').join('')+'</div>' : '';
    return '<section class="hm-details hm-auto-sheet hm-stage-sheet" data-stage-sheet role="dialog" aria-labelledby="hm-stage-title"><header class="hm-auto-head"><h2 id="hm-stage-title">스테이지</h2></header>'+
      '<p class="hm-stage-boss"><img alt="" src="'+bossFace(kind)+'"><b>'+pick+'단계 보스 · '+html(boss)+'</b></p>'+
      '<div class="hm-auto-detail" tabindex="0" role="group" aria-label="스테이지 상세">'+effects+
      '<button type="button" class="hm-stage-more-toggle" data-map-action="stage-more" aria-expanded="'+stageMore+'" aria-controls="hm-stage-more">'+(stageMore?'접기':'자세히')+'</button>'+more+'</div>'+
      '<div class="hm-stage-list" role="group" aria-label="스테이지 목록">'+cells.join('')+'</div>'+
      (fighting?'<p class="hm-stage-why" data-stage-lock>'+stageLockWhy+'</p>':'')+sourceButtons+
      '<div class="hm-row hm-auto-go">'+btn('close','닫기')+'<button type="button" data-map-action="stage-move" class="hm-primary"'+(off?' disabled':'')+'>이동</button></div></section>';
  }
  // The stage sheet (plan §2.5, design-map-select.md §1): where to hunt and how. Opening it holds the hunt; `이동` makes
  // the choice the setting. The sheet itself never scrolls: only the detail in the middle does, so the three rows of
  // controls stand at its bottom on a 320×568 screen.
  function details(s,m) {
    const n=selection(m), max=stageLimit(m), r=m.run, first=m.highest<1, v=preview(s,m,n);
    const canRetry=!r&&Game.blades.state(s).cleared>=60;
    const leaving=moveAsked && !!r && r.tier!==n;
    const rally=first && !r && rallyReady(s,m);
    const mode=(key,name,note)=>'<button type="button" data-map-action="auto-mode" data-mode="'+key+'" aria-pressed="'+(pickMode===key)+'"'+(leaving?' disabled':'')+'><b>'+name+'</b><small>'+note+'</small></button>';
    const ways=rally?'<div class="hm-row hm-auto-modes"><button type="button" data-map-action="auto-rally"><b>고목왕 설욕</b><small>우두머리만 바로</small></button><button type="button" data-map-action="auto-restart"><b>1단계 처음부터</b><small>무리부터 다시</small></button></div>':
      first?'':'<div class="hm-row hm-auto-modes" role="group" aria-label="사냥 방식">'+mode('advance','전진','이기면 다음 단계')+mode('repeat','반복','이 단계만')+'</div>';
    const off=leaving || rally;
    return '<section class="hm-details hm-auto-sheet" data-auto-sheet><header class="hm-auto-head"><h2>지도 선택</h2>'+(canRetry?btn('legacy','우두머리 재도전'):'')+go('world/map','모험 지도','hm-go')+'</header>'+
      '<div class="hm-auto-summary">'+v.entry+v.risk+v.threat+v.best+'</div>'+
      '<div class="hm-auto-detail" tabindex="0" role="group" aria-label="지도 상세">'+v.effects+v.odds+v.flaskRule+v.weapon+'</div>'+
      '<div class="hm-row hm-auto-stage">'+btn('down','이전',false,off||n<=1)+'<input type="number" data-map-tier aria-label="이끼숲 단계" min="1" max="'+max+'" value="'+n+'"'+(off?' disabled':'')+'>'+btn('up','다음',false,off||n>=max)+'</div>'+
      ways+(leaving?'<p data-auto-leave>지금 지도와 완주 보상을 포기합니다 · 주운 전리품은 보관</p>':'')+
      '<div class="hm-row hm-auto-go">'+(leaving?btn('auto-move','포기하고 이동')+btn('close','계속 도전',true):btn('close','닫기')+(rally?'<span></span>':btn('auto-move','이동',true)))+'</div></section>';
  }
  // The face of the picture the boss fights with, cut from its pack by tools/boss-faces.lua.
  const bossFace=kind=>'assets/hunt/boss-face-'+kind+'.png';
  const mudPersonStill='assets/monsters/moss-v1/mud-person-rest.png';
  const finalWolfFor=kind=>kind==='wolf'&&window.ForestActorPacks?.usesFinalWolf?.();
  const finalFernFor=kind=>kind==='hollow-stag'&&window.ForestActorPacks?.usesFinalFern?.();
  const stillFor=kind=>window.ForestActorPacks?.stillFor?.(kind) || (kind==='boar'?'assets/monsters/moss-v1/boar-final-rest.png':
    finalWolfFor(kind)?'assets/monsters/moss-v1/wolf-final-rest.png':
    finalFernFor(kind)?'assets/monsters/moss-v1/fern-stag-final-rest.png':
    kind==='mud-person'?mudPersonStill:kind==='hollow-stag'?'assets/monsters/moss-v1/hollow-stag-rest.png':null);
  // Visible head and centre of each approved image (mirrored), measured inside its
  // square canvas or native boss image. Bars and contacts follow the ink, not the cell.
  const bodies={boar:[1,14/176,.50,.62],golem:[1,.10,.48,.53],tree:[1,.08,.47,.55],
    moth:[1,.16,.48,.55],wolf:[1,.03,.50,.50],goblin:[1,.12,.47,.55],mole:[1,.37,.50,.68],'mud-person':[1,.15,.50,.59],
    'hollow-stag':[1,21/128,.50,.58],
    tusk:[1.5,0,.50,.54],elder:[285/280,0,.50,.56],alpha:[300/239,0,.49,.54],wyrm:[282/280,0,.49,.55]};
  const gradeMarks={magic:'◆',rare:'✦',unique:'✧',boss:'♛'};
  function bodyPoint(pose,kind,W,H){
    const [x,y,w,h]=pose, [ratio,,cx,cy]=bodies[kind] || bodies.tree;
    const height=Math.min(W*w/100/ratio,H*h/100),width=height*ratio;
    return [W*x/100+width*(cx-.5),H*(1-y/100-h/200)+height*(cy-.5)];
  }
  function creature(e,elapsed){
    const mark=gradeMarks[e.grade]?'<i class="hm-grade-mark" role="img" aria-label="'+grades[e.grade]+'">'+gradeMarks[e.grade]+'</i>':'';
    const finalWolf=finalWolfFor(e.kind),finalFern=finalFernFor(e.kind);
    if(e.kind==='wolf' && !finalWolf && window.ForestEncounter)return ForestEncounter.creature(e,elapsed,html,mark);
    const kind=bodies[e.kind]?e.kind:'tree', [ratio,oldHead]=bodies[kind],head=finalWolf?13/176:finalFern?14/256:oldHead;
    const packs=window.ForestActorPacks, displayStyle=packs?.displayStyle?.(kind);
    const boar=kind==='boar',sheet=!displayStyle&&(kind==='golem' || kind==='mole'),boss=['alpha','elder','wyrm','tusk'].includes(kind);
    const src=stillFor(kind) || (sheet?'assets/'+(kind==='mole'?'boar':kind)+'-sheet.png':'assets/hunt/'+(boss?'boss-':'')+kind+'.webp');
    const health=e.hp>0 && e.hp<e.maxHp;
    const phase=Math.round((playing?performance.now():elapsed)+e.id*397);
    const figure='<div class="hm-action-pose" data-monster-role="attack"><div class="hm-react-pose" data-monster-role="reaction"><div class="hm-idle-pose"'+(kind==='hollow-stag'?' style="animation:none"':'')+'><div class="hm-pixels'+(sheet?' hm-sheet':'')+'"><img alt="" draggable="false" src="'+src+'"></div></div></div></div>';
    const bodyStyle='--body-ratio:'+ratio+';--idle-phase:-'+phase+'ms;'+(displayStyle || '--head:'+head*100+'%;');
    const artClass=boss?'hm-boss-art':boar?'hm-boar-art':finalWolf?'hm-wolf-art':finalFern?'hm-fern-art':'';
    let art=figure+mark;
    if(displayStyle)art=packs.displayMarkup(kind,figure)+mark;
    else if(artClass)art='<div class="'+artClass+'">'+art+'</div>';
    return '<div class="hm-body"'+(displayStyle?' data-final-pack':'')+' style="'+bodyStyle+'">'+art+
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
  function fixedApproach(run) {
    return run && Game.mapRules.hasFixedFormation(run) ? Game.mapRules.approach(run) : null;
  }
  function encounterPose(cell,boss,approach,distance=approach?.distance) {
    if (!approach) return cellPose(cell,boss);
    const row = Math.max(0, Math.floor(cell/3)-approach.row+(approach.distance-distance)/approach.spacing);
    if (boss) {
      const scale = 1/(1+row*.34);
      return [50,12+48*(1-Math.exp(-row*.48)),73*scale,67*scale];
    }
    const col = cell%3;
    if (row>=2) {
      const [x,y,w,h] = cellPose(6+col);
      const scale = 1/(1+(row-2)*.33);
      return [50+(x-50)*scale,y+19*(1-scale),w*scale,h*scale];
    }
    const section = Math.floor(row);
    const from = cellPose(section*3+col), to = cellPose((section+1)*3+col);
    return from.map((n,i)=>n+(to[i]-n)*(row-section));
  }
  function projectFormation(scene,approach,distance,bob) {
    scene.style.setProperty('--hm-walk-bob',(bob*1.8).toFixed(2)+'px');
    for (const unit of scene.querySelectorAll('.hm-mob[data-cell]')) {
      const [x,y,w,h]=encounterPose(Number(unit.dataset.cell),unit.dataset.boss==='true',approach,distance);
      unit.style.setProperty('--x',x.toFixed(3)+'%');
      unit.style.setProperty('--y',y.toFixed(3)+'%');
      unit.style.setProperty('--w',w.toFixed(3)+'%');
      unit.style.setProperty('--h',h.toFixed(3)+'%');
    }
  }
  function syncSceneDepth() {
    clearTimeout(approachTimer);
    const scene=document.querySelector('.hunt-map'), id=scene?.dataset.pathRun ?? null;
    const active=scene?.dataset.pathWalk==='true' && !modal && !panel && !document.hidden;
    const distance=scene?.hasAttribute('data-path-distance') ? Number(scene.dataset.pathDistance) : null;
    const approach=scene?.hasAttribute('data-approach-row') ? {
      distance, row:Number(scene.dataset.approachRow), spacing:Number(scene.dataset.approachSpacing),
    } : null;
    const currentForest=!!scene?.hasAttribute('data-current-forest');
    if(HuntDepth.useForest(currentForest,()=>{
      if(!document.querySelector('.hunt-map'))return;
      if(HuntDepth.forestUnavailable){render();return;}
      syncSceneDepth();
      paintHits();
    }) && approach)return;
    window.ForestEncounter?.hold();
    if(currentForest)return;
    // Keep the last fall and its ground contact visible before changing the viewpoint.
    const hitContact=distance!==null && active && motionEnabled() && id===signalMapId && distance>HuntDepth.position
      ? signals.findLast(c=>c.hit.defeated)?.contact : null;
    const wait=hitContact==null ? 0 : hitContact+dropFor-performance.now();
    if (!frames.length && wait>0) approachTimer=setTimeout(syncSceneDepth,Math.ceil(wait)+1);
    const formation=distance===null ? undefined : {
      distance,
      project:approach ? (travel,bob)=>projectFormation(scene,approach,travel,bob) : null,
    };
    HuntDepth.sync(id,Number(scene?.dataset.pathKills ?? 0),active,frames.length>0 || wait>0,formation);
  }
  function combat(s,r) {
    const approach=fixedApproach(r), formed=r.version>=2 || !!approach;
    const targetId=Game.mapRules.formation(r).targetId;
    const scene=document.querySelector('.hm-scene');
    oldBoxes=scene && !approach?new Map([...scene.querySelectorAll('[data-unit]')].map(el=>[el.dataset.unit,el.getBoundingClientRect()])):new Map();
    const mobs=r.enemies.map((enemy,i)=>{
      const e=forestAppearance(r,enemy);
      const [x,y,w,h]=formed?encounterPose(e.cell,e.grade==='boss',approach):slots[i];
      const advance=formed||e.front?0:Math.min(6,Math.max(0,(e.readyAt-r.elapsed)/650));
      const depth=formed?12-Math.floor(e.cell/3)*3:12-i;
      const cell=formed?' data-ready-at="'+e.readyAt+'" data-elapsed="'+r.elapsed+'" data-cell="'+e.cell+'" data-boss="'+(e.grade==='boss')+'" data-primary="'+(e.id===targetId)+'"':'';
      return '<div class="hm-mob" data-unit="'+html(e.id)+'" data-kind="'+html(e.kind)+'" data-grade="'+e.grade+'" data-fallen="'+(!e.hp)+'"'+cell+' data-front="'+(!!e.front)+'" style="--x:'+x+'%;--y:'+(y+advance)+'%;--w:'+(w-advance)+'%;--h:'+(h-advance)+'%;z-index:'+depth+'">'+creature(e,r.elapsed)+'</div>';
    }).join('');
    // The picture follows the weapon the run fights with, so a swap shows at once, in a pack or a stage boss fight
    // (the rules rebuild the hero; a first journey boss keeps the weapon it met). A destroy at the forge moves the run's
    // reference to the weapon worn next (FD2 §6.4) and the picture goes with it. The picture is held only in the odd
    // case that the weapon the run names is not in the rack.
    const original=Game.blades.state(s).items.find(item=>item.id===r.hero.bladeId) || Game.blades.current(s);
    const bare=usesBareHand(r,original);
    if(heroArt?.run!==r.id || original.id===r.hero.bladeId || r.firstJourney==="field"){
      const mark=original.firstForestItem||"";
      const art=mark.startsWith("woodSword-")&&r.hero.kind==="sword"?"wood-sword":
        mark.startsWith("stoneHammer-")&&r.hero.kind==="mace"?"stone-hammer":BladeView.sprite({...original,weaponKind:r.hero.kind});
      heroArt={run:r.id,id:r.hero.bladeId,art,bare};
    }
    const art=heroArt.art,vertical=SwordArt.get(art);
    const handStyle=vertical?';--sword-gx:'+vertical.grip[0]/vertical.size[0]+';--sword-gy:'+vertical.grip[1]/vertical.size[1]:'';
    const hand=' class="hm-weapon" style="--hm-breath-delay:-'+Math.round(performance.now())+'ms'+
      handStyle+(mirrors[art]==null?'':';--hm-mirror:'+mirrorTransform(art))+'" data-art="'+html(art)+'" data-kind="'+html(r.hero.kind)+'"';
    const weapon=bare?bareHand():
      original.firstJourneyEmpty?'':art==="wood-sword"?'<span'+hand+'>'+woodArt()+'</span>':
      art==="stone-hammer"?'<span'+hand+'><img alt="" src="'+BladeView.firstArt(art)+'"></span>':
      vertical?'<span'+hand+' data-vertical-sword="'+vertical.id+'" data-gauntlet>'+
        '<img data-part="back" alt="" src="assets/swords/gauntlet-back.png">'+
        '<img data-part="sword" alt="" src="'+vertical.src+'">'+
        '<img data-part="front" alt="" src="assets/swords/gauntlet-front.png"></span>':
      '<img'+hand+' alt="" src="'+HuntFP.art(art)+'">';
    return '<div class="hm-pack"'+(formed?' data-formation="'+r.version+'"':'')+'>'+mobs+'</div>'+
      '<div class="hm-foreground" aria-hidden="true">'+weapon+'</div><div class="hm-fx" aria-hidden="true"></div><div class="hm-outgoing'+(formed?' hm-cell-hits':'')+'" data-map-signals="enemy"></div>';
  }
  // The scene carries no text for the enemies (2026-12-10 user decision): their names, grade, level and the
  // forecast of their blows are not drawn. A hurt enemy's health bar still carries its name for screen readers.
  // The own skill's wait (PB1 §7.1): version 10 counts own attacks.
  // Same rule as AttackSpeedCombat.nextSkill ("nearer": up to half an interval early) and the momentum it needs.
  function ownSkill(r){
    const loadout=Game.mapRules.loadoutSkillStatus(r);
    if(loadout){
      const name=Game.skillLoadout.skills[loadout.id].name;
      if(loadout.energy<loadout.cost)return html(name)+' · 마나 부족';
      const shape=Game.mapRules.formation(r);
      const target=r.enemies.find(e=>e.id===shape.targetId);
      const eligible=loadout.id==='sweep'?shape.targets.length>=2:target && target.hp<=target.maxHp*.3;
      if(!eligible)return html(name)+' · 조건 대기';
      const spacing=Math.max(1,Math.round(r.hero.intervalMs*mapEffect(r,'fatigue')));
      const wait=Math.max(0,r.loadoutSkillState.readyAt-Math.max(r.elapsed,r.nextPlayerAt));
      return html(name)+' · '+(Math.ceil(wait/spacing)+1)+'번 뒤';
    }
    const st=r.hero.bladeCombat,style=r.hero.skill;
    if(!unitRun(r))
      return html(({heavy:'일격',counter:'반격',wound:'파열'})[style]||'공격')+' · '+Math.max(0,Math.ceil(((r.skillReady[style==='counter'?'counter':'heavyStrike']||r.nextPlayerAt)-r.elapsed)/1000))+'초 뒤';
    if(style==='counter')return '반격 · 충전 '+(r.counterCharges||0);
    if(style==='wound'){
      const t=r.enemies.find(e=>e.id===Game.mapRules.formation(r).targetId),need=st.ruptureAt??3;
      return '파열 · 상처 '+Math.min(t?.wounds||0,need)+'/'+need;
    }
    const spacing=Math.max(1,Math.round(r.hero.intervalMs*mapEffect(r,'fatigue'))),half=r.hero.intervalMs/2;
    const beats=Math.max(0,Math.floor((r.skillReady.heavyStrike-r.nextPlayerAt-half)/spacing)+1);
    return '일격 · '+(Math.max(beats,2-(r.momentum??1))+1)+'번 뒤';
  }
  // Auto hunt (docs/tutorial-guide/plan-v2.md §2). While this screen is seen the hunt runs by itself: AutoHunt.plan
  // decides the next entry and autoHunt() (below, after the render) drives it. Leaving the screen or opening a sheet
  // only holds the hunt; no stop is saved. The way of hunting is the device setting prefs.autoHunt.
  // autoWait: the rest after a result. autoMemo: results counted in this tab. autoHold: why nothing is asked for
  // (the gold cap, a refused entry). autoBefore: the way of hunting a defeat changed, for its `다시 도전`.
  let autoWait=null,autoMemo=null,autoHold=null,autoBefore=null,autoAnnouncement=null,autoPref=null;
  // A pack of twenty that ended (a stage pack, or the first journey's) leaves no result and is followed by the next at once:
  // the hunt enters it without waiting for the last blows and drops to finish, so the screen never stands empty between
  // packs (user, 2026-12-09: "20마리 죽일때마다 화면이 덜컹거리고 초기화 되는 느낌"). The id of the pack that ended.
  // seamFrom: the pack that ended and was followed at once; its last blows and drops keep playing over the next pack.
  let packSeam='',seamFrom='';
  // DF1 (plan-defeat.md §5.5, option A): after a pack lost or a boss not passed the hunt stops on the defeat guide.
  // defeatLeft: the result whose guide was walked away from (another screen) or answered with `사냥 계속` — this tab
  // only, so a reload stands the guide again. wonLinger: a stage boss won, its title kept over the next pack's approach (§6).
  let defeatLeft='',wonLinger=null;
  const wonLingerFor=2600;
  let autoMoving=false,moveAsked=false,pickMode='advance',autoWhy='';
  const autoRest=5000;
  const autoModes={advance:'전진',repeat:'반복'};
  function savePrefs(){try{localStorage.setItem(settingsKey,JSON.stringify(prefs));}catch{}}
  // Kept in memory too: a setting that cannot be stored still holds for this tab (PD condition 3).
  const huntPref=()=>autoPref ??= AutoHunt.pref(prefs.autoHunt);
  function setHuntPref(value,why=''){autoWhy=why;autoPref=AutoHunt.pref(value);prefs.autoHunt={...autoPref};savePrefs();}
  // BC1: once the stage rules are open the hunt is the standing stage's pack (AutoHunt.plan env.staged).
  const stagedRules=s=>Game.mapRules.stageAdmissible() && !Game.firstJourney.fieldOpen(s);
  const autoEnv=m=>({penaltyFrom:nextUnits()?Game.heroLevel.penalty.fromTier:Infinity,
    fieldOpen:Game.firstJourney.fieldOpen(state),rallyOpen:rallyReady(state,m),
    ...(stagedRules(state)?{staged:true,stage:Game.mapStage(state)}:{})});
  const autoNext=(m,chosen=huntPref())=>AutoHunt.plan(state,m,chosen,autoMemo,autoEnv(m));
  const stageLimit=m=>Math.max(limits(m),m.run?.tier||0);
  function autoSay(text){
    if(!autoAnnouncement?.isConnected){
      autoAnnouncement=document.createElement('div');
      autoAnnouncement.className='hunt-pickup-slot';
      autoAnnouncement.dataset.autoAnnouncement='';
      autoAnnouncement.setAttribute('role','status');
      autoAnnouncement.setAttribute('aria-atomic','true');
      document.querySelector('main')?.append(autoAnnouncement);
    }
    if(autoAnnouncement)autoAnnouncement.textContent=text;
  }
  function dropAutoWait(){
    const w=autoWait;
    if(!w)return;
    clearTimeout(w.timer);cancelAnimationFrame(w.frame);autoWait=null;
  }
  // Called while the screen is built: a finished map is counted once. A defeat changes the way of hunting (§2.4),
  // and every new result rests before the next entry. A first-journey pack leaves no result, so it has no rest.
  function settleAuto(m){
    if(m.run || !m.last || autoMemo?.seen===m.last.id)return;
    const last=m.last,env=autoEnv(m);
    autoMemo=AutoHunt.record(autoMemo,last);
    autoBefore=null;autoHold=null;dropAutoWait();
    if(autoMoving)return;   // the sheet's 이동 enters at once
    if(last.firstJourney==="boss" && last.won && Game.firstJourney.growing(state))return;
    // DF1 (plan-defeat.md §5.5, §6): under the stage rules a pack lost or a boss not passed stands as the defeat guide
    // (no rest, no change of the way of hunting), and a stage boss won has no rest: the next pack follows its show.
    if(stagedRules(state) && (last.stage==='boss' || last.stage==='field'))return;
    if(!last.won && !last.retreated){
      const before=huntPref(),after=AutoHunt.afterDefeat(m,last,before,autoMemo,env);
      if(m.highest>=1 && !last.firstJourney){
        // What `다시 도전` restores: the advance onto that stage, or the repeat of it.
        const back=last.tier>m.highest || before.mode==='advance'?{mode:'advance',tier:last.tier}:{mode:'repeat',tier:last.tier};
        if(after.mode!==back.mode || after.tier!==back.tier)autoBefore={id:last.id,pref:back};
      }
      if(after.mode!==before.mode || after.tier!==before.tier)setHuntPref(after,after.tier<last.tier && autoMemo.streak>=2 && !autoBefore?'2연패로 내려옴':last.tier+'단계 패배 뒤');
    }
    autoWait={lastId:last.id,left:autoRest,startedAt:null,timer:null,frame:null};
    const next=autoNext(m),rack=rackWords(state),full=rack?rack+' · ':'';
    autoSay(full+(next.enter?autoLabel(next,last)+' '+(autoRest/1000)+'초':''));
  }
  const autoLeft=(w,now=performance.now())=>Math.max(0,w.left-(w.startedAt===null?0:now-w.startedAt));
  // The rest between maps runs only on the open result screen, after its loot has been received.
  // LP1 §6.4: points left over do not hold the rest (they are spent on the sheet); an open sheet does.
  const autoResting=()=>allowed() && !fieldBagOpen && !sheet && !drops.length && !frames.length && !Game.mapStatus(state).run;
  function refreshAutoClock(){
    const w=autoWait;
    if(!w)return;
    const m=Game.mapStatus(state);
    if(m.run || m.last?.id!==w.lastId){dropAutoWait();return;}
    if(!autoResting()){
      if(w.startedAt!==null){w.left=autoLeft(w);w.startedAt=null;}
      clearTimeout(w.timer);cancelAnimationFrame(w.frame);w.timer=w.frame=null;
      return;
    }
    const bar=document.querySelector('[data-auto-progress]');
    if(!bar){if(!w.asked){w.asked=true;render();}return;}
    w.asked=false;
    if(w.startedAt===null)w.startedAt=performance.now();
    bar.value=autoRest-autoLeft(w);
    if(w.frame===null){
      const animate=()=>{
        w.frame=null;
        if(autoWait!==w || w.startedAt===null)return;
        const live=document.querySelector('[data-auto-progress]');
        if(live)live.value=autoRest-autoLeft(w);
        if(autoLeft(w)>0)w.frame=requestAnimationFrame(animate);
      };
      w.frame=requestAnimationFrame(animate);
    }
    if(w.timer===null)w.timer=setTimeout(()=>{
      w.timer=null;
      if(autoWait!==w)return;
      if(!autoResting() || autoLeft(w)>0){refreshAutoClock();return;}
      // The rest is over: the driver decides again at the door (the setting and the maps may have changed).
      dropAutoWait();
      autoHunt();
    },Math.ceil(autoLeft(w))+1);
  }
  async function enter(stage,extra={},fromInput=true){
    if(Game.mapStatus(state).run || startPending)return;
    startPending=true;
    try{
      if(fromInput){
        if(prefs.sound)GameSound.unlock();
        GameMusic.unlock();
      }
      const serial=state.hunting.serial+1;
      const request={tier:stage,serial,finds:2,itemLevelRules:1,fixedFormation:1,goldRules:1,earlyDamageRules:1,threatRules:1,...(nextUnits()?{unitRules:1,levelRules:1,pointRules:1}:{}),...extra};
      await act('mapStart',request);
      const started=Game.mapStatus(state).run;
      if(started && state.hunting.lastStart?.request===serial){
        autoHold=null;packSeam='';
        if(allowed())play(started.id);
      }else if(!started){
        // The hold says why in the rules' own words: the same request on a copy of the save gives the refusal again.
        let why='';
        try{const refused=Game.perform(structuredClone(state),'mapStart',request);why=refused.ok?'':String(refused.message||'');}catch{}
        autoHold={kind:'locked',why};
      }
    }finally{
      startPending=false;
    }
    render();
    pressQueued();
  }
  // What the rest waits for, in the words of the entry line that stood over the old button (§2.8).
  function autoLabel(next,last){
    const e=next.enter;
    // The first journey's boss lost (docs/first-journey-craft/plan.md §10.2): the moss forest's hunt goes on.
    if(elderLost(last))return '다음 사냥까지';
    if(next.reason==='rally')return '고목왕 설욕 입장까지';
    if(next.reason==='restart')return '1단계 처음부터 입장까지';
    return (last?.won && next.reason!=='repeat'?'다음 '+e.tier+'단계':e.tier+'단계'+(next.reason==='journey'?'':' 반복'))+' 입장까지';
  }
  function autoLines(m,last){
    const lines=[],full=rackWords(state),lost=!last.won && !last.retreated;
    if(full)lines.push('<small data-auto-full>'+full+'</small>');
    const w=autoWait;
    if(w && w.lastId===last.id && !drops.length && !frames.length){
      const next=autoNext(m);
      if(next.enter){
        const e=next.enter,label=autoLabel(next,last),share=Math.round(Game.heroLevel.penalty.share*100);
        lines.push('<label class="hm-discovery-clock hm-auto-clock"><span>'+label+
          (e.ticket?'<span class="hm-auto-risk"> · <i>도전 </i>지도 1장<i> 사용</i></span>':'')+
          (e.risk?'<span class="hm-auto-risk"> · <i>패배 시 </i>경험치 −'+share+'%</span>':'')+'</span>'+
          '<progress data-auto-progress aria-label="'+label+' '+(autoRest/1000)+'초 진행" max="'+autoRest+'" value="'+(autoRest-autoLeft(w))+'"></progress></label>');
      }
    }
    const buttons=[];
    if(autoBefore?.id===last.id){
      const back=autoNext(m,autoBefore.pref),tier=autoBefore.pref.tier,share=Math.round(Game.heroLevel.penalty.share*100);
      // The second line is what the retry costs. With no challenge map left it first runs the highest cleared stage for one.
      const cost=back.reason==='ticket'?back.enter.tier+'단계 완주 뒤 올라감':back.enter?.risk?'패배 시 경험치 −'+share+'%':back.enter?.ticket?'도전 지도 1장 사용':'';
      buttons.push('<button data-map-action="auto-retry"><b>'+tier+'단계 다시 도전</b>'+(cost?'<small>'+cost+'</small>':'')+'</button>');
    }
    // The first journey's boss: no `장비 강화` (it led to a 1G enhancement, design-pre (e)). While the first ember is held,
    // `검 세공` opens the forge with it picked (plan §10.3, user's choice A); a sword crafted during that fight says so.
    const journeyDefeat=elderLost(last) && Game.firstJourney.defeatAction(state);
    if(journeyDefeat==='craft')buttons.push('<button class="hm-go hm-journey-craft" data-go="forge" data-gear="weapon" data-ember-preselect="1">'+
      EmberView.art(1,28)+'<b>검 세공</b></button>');
    else if(journeyDefeat==='applied')lines.push('<small data-journey-applied>세공한 검은 다음 도전부터 적용됩니다</small>');
    if(lost && !elderLost(last))buttons.push(go('forge','장비 강화','hm-go'));
    if(full)buttons.push(go('bag','보관함','hm-go'));
    return lines.join('')+(buttons.length?choice(...buttons):'');
  }
  const elderLost=last=>last?.firstJourney==='boss' && !last.won && !last.retreated;
  // The elder's health when the first journey's boss fight was lost (plan §10.1): its face and a bar, n% left.
  function elderLeft(last) {
    const b=last.boss;
    if(!b || !(b.maxHp>0))return '';
    const n=Math.round(100*b.hp/b.maxHp);
    return '<div class="hm-elder-left" role="img" aria-label="고목왕 체력 '+n+'% 남음"><img src="'+bossFace('elder')+'" alt="">'+
      '<span>고목왕 체력</span><i style="--elder-left:'+n+'%"></i><b>'+n+'%</b></div>';
  }
  // DF1 (plan-defeat.md §5.4): the result that stands as the defeat guide — a stage's pack lost (fell) or its boss not
  // passed, retreat included (notYet). The first journey's own forest keeps its elder's result.
  function defeatResult(s,m){
    const l=m.last;
    if(m.run || !l || l.won || !stagedRules(s) || !(l.stage==='field' || l.stage==='boss'))return null;
    const kind=Game.mapResult(s).kind;
    return kind==='fell' || kind==='notYet'?l:null;
  }
  // The guide stops the hunt until it is answered (`사냥 계속`, a stage move, the boss) or walked away from.
  const defeatStands=(s,m)=>{const l=defeatResult(s,m);return !!l && defeatLeft!==l.id;};
  // BA1 (docs/boss-auto/plan.md §6A, user 2026-12-10): the guide closes by itself after ten seconds of being seen, as if
  // `사냥 계속` had been pressed. The clock runs only while the guide is drawn and nothing covers the hunt (the rest's
  // conditions, an open menu and a keyboard focus inside the guide included); a hold shorter than defeatFloor is
  // raised to it when the cover goes. This tab only: a reload stands the guide again and counts from the start.
  const defeatFor=10000,defeatFloor=3000;
  let defeatClock=null;
  const defeatClockLeft=(c,now=performance.now())=>Math.max(0,c.left-(c.startedAt===null?0:now-c.startedAt));
  function dropDefeatClock(){
    const c=defeatClock;
    if(!c)return;
    clearTimeout(c.timer);cancelAnimationFrame(c.frame);defeatClock=null;
  }
  // Covered = the same windows the auto challenge waits behind (bossAutoInput's `window`), the loot detail included.
  const defeatSeen=()=>allowed() && !fieldBagOpen && !sheet && !panel && !modal && !menuOpen() && !drops.length && !frames.length &&
    !document.querySelector('[data-defeat-guide] :focus-visible');
  function refreshDefeatClock(){
    if(typeof state==='undefined' || !state)return;
    const m=Game.mapStatus(state),l=defeatResult(state,m);
    if(!l || defeatLeft===l.id || bossHeld(m)){dropDefeatClock();return;}
    let c=defeatClock;
    if(!c || c.id!==l.id){dropDefeatClock();c=defeatClock={id:l.id,left:defeatFor,startedAt:null,timer:null,frame:null,held:false};}
    const bar=document.querySelector('[data-defeat-progress]');
    if(!bar || !defeatSeen()){
      if(c.startedAt!==null){c.left=defeatClockLeft(c);c.startedAt=null;}
      clearTimeout(c.timer);cancelAnimationFrame(c.frame);c.timer=c.frame=null;c.held=true;
      if(bar)bar.value=defeatFor-c.left;
      return;
    }
    if(c.startedAt===null){
      if(c.held && c.left<defeatFloor)c.left=defeatFloor;
      c.held=false;c.startedAt=performance.now();
    }
    bar.value=defeatFor-defeatClockLeft(c);
    if(c.frame===null){
      const animate=()=>{
        c.frame=null;
        if(defeatClock!==c || c.startedAt===null)return;
        const live=document.querySelector('[data-defeat-progress]');
        if(live)live.value=defeatFor-defeatClockLeft(c);
        if(defeatClockLeft(c)>0)c.frame=requestAnimationFrame(animate);
      };
      c.frame=requestAnimationFrame(animate);
    }
    if(c.timer===null)c.timer=setTimeout(()=>{
      c.timer=null;
      if(defeatClock!==c)return;
      if(!defeatSeen() || defeatClockLeft(c)>0){refreshDefeatClock();return;}
      dropDefeatClock();
      defeatContinue();
    },Math.ceil(defeatClockLeft(c))+1);
  }
  // `사냥 계속`, pressed or counted down: the guide is answered and the stage's next pack is entered at once.
  function defeatContinue(){
    const m=Game.mapStatus(state),l=defeatResult(state,m);
    if(!l || m.run || startPending)return false;
    // Safety net (PD review): a defeat is never answered while the auto challenge it should end is still on.
    const auto=bossAutoNow();
    if(auto.on && auto.after!==l.id){setBossAuto(null);notify(BossAuto.words.defeat);}
    defeatLeft=l.id;autoAttempt='';dropDefeatClock();
    autoHunt();
    return true;
  }
  // The card's task now (tutorial-guide plan-C): the guide's growth button never says the same task (plan-defeat U3).
  function cardTask(s) {
    try {
      const card = typeof lessonContext === "function" ? Apprentice.card(s,lessonContext()) : null;
      return TutorialModules.get(card?.id)?.task || "";
    } catch { return ""; }
  }
  const slotWord=slot=>slot==="weapon"?"무기":"흉갑";

  function defeatGrowButton(s) {
    const said=cardTask(s), pts=heroPointsLeft(s);
    const worn=[["weapon",Game.blades.current(s)],["armor",Game.blades.currentArmor(s)]].filter(([,item])=>item && !item.firstJourneyEmpty);
    const level = row => pts >= row.points ? {attrs:'data-map-action="hero-sheet"',values:{points:pts}} : null;
    const choices = {
      "defeat.level":level,
      "defeat.levelFallback":level,
      "defeat.enhance":() => {
        let best=null;
        for(const [slot,item] of worn){
          let q=null;try{q=Game.forgeItems.quote(s,item.id);}catch{}
          if(!q || q.enhanceBlocked || !(q.cost<=(s.gold||0)))continue;
          if(!best || q.cost<best.cost)best={slot,item,cost:q.cost};
        }
        if(!best)return null;
        const attrs=(Game.fieldGrowth.gate(s).ok?'data-map-action="defeat-enhance"':'data-go="forge"')+' data-gear="'+best.slot+'"';
        return {attrs,values:{slot:slotWord(best.slot),from:best.item.level,to:best.item.level+1,cost:fmt(best.cost)}};
      },
      "defeat.craft":() => {
        const w=s.affixWallet,counts=w?.counts||[],held=counts.reduce((a,b)=>a+(b||0),0)+(w?.fit===1?1:0);
        if(held<=0 || w?.pending)return null;
        for(const [slot,item] of worn){
          const usable=(n,fit)=>{try{return !(fit?Game.affixQuote(s,item.id,undefined,1):Game.affixQuote(s,item.id,n)).reason;}catch{return false;}};
          const n=counts.findIndex((c,i)=>c>0 && usable(i+1)),pick=n>=0?String(n+1):w?.fit===1 && usable(0,true)?"fit":"";
          if(pick)return {attrs:'data-go="forge" data-gear="'+slot+'" data-ember-preselect="'+pick+'"',values:{held,slot:slotWord(slot)}};
        }
        return null;
      }
    };
    return TutorialModules.first("defeat",s,row=>{
      if(row.task===said)return null;
      const action=choices[row.key](row);
      if(!action)return null;
      const words=TutorialModules.state(row.key,"default",action.values);
      return '<button class="hm-go" '+action.attrs+' data-defeat-grow="'+row.task+'"><b>'+html(words.title)+'</b><small>'+html(words.fact)+'</small></button>';
    }) || "";
  }
  // §7.1: the defeat guide, the first journey's elder result (its face and bar, a line, a choice) on a stage's result.
  function defeatGuide(s,l){
    const boss=l.stage==='boss',g=Game.mapGauge(s);
    const kind=boss?Game.mapRules.stageBossKind(l.tier):l.foe?.kind;
    const left=boss?l.bossLeft:l.foeLeft,who=boss?'보스 체력':'적 체력';
    // The face is the fight's own picture (creature): a boss's portrait, a regular enemy's still (its sheet's first frame).
    const own=bodies[kind]?kind:'tree',sheetFace=!boss && (own==='boar' || own==='golem');
    const face=boss?'<img src="'+bossFace(kind)+'" alt="">':sheetFace?'<span class="hm-sheet hm-defeat-face"><img src="assets/'+own+'-sheet.png" alt=""></span>':
      '<img src="'+(own==='mud-person'?stillFor(own):'assets/hunt/'+own+'.webp')+'" alt="">';
    const line=boss?'골드·장비 그대로'+(g?.standing?' · 보스 게이지 '+g.kills+'/'+g.need+'부터':''):'잃은 것 없음 · 주운 골드·장비 그대로';
    const grow=defeatGrowButton(s);
    return '<div class="hm-stage hm-trophy hm-elder-trophy" data-defeat-guide="'+(boss?'boss':'field')+'"><h3>'+(boss?'보스를 넘지 못함':l.tier+'단계에서 쓰러짐')+'</h3>'+
      '<div class="hm-elder-left" role="img" aria-label="'+who+' '+left+'% 남음">'+face+'<span>'+who+'</span><i style="--elder-left:'+left+'%"></i><b>'+left+'%</b></div>'+
      '<small>'+line+'</small>'+choice(grow,'<button data-map-action="defeat-continue"'+(grow?'':' class="hm-primary"')+'><b>사냥 계속</b>'+
        '<progress data-defeat-progress aria-label="10초 뒤 사냥이 이어집니다" max="'+defeatFor+'" value="'+(defeatClock?.id===l.id?defeatFor-defeatClockLeft(defeatClock):0)+'"></progress></button>')+'</div>';
  }
  // §6: the title of a stage boss won stays over the next pack while it walks in, and goes with the first blow (the
  // forest's centre never carries words and blow numbers at once) or after wonLingerFor.
  // The stage's own first-win pay: stones, or the copy voucher of a fight opened before them (docs/salvage-awakening/plan.md §8).
  const firstPay=spoils=>spoils?.stones?'<small data-first-stones><img src="assets/draw/stone-96.png" alt="" aria-hidden="true">각성석 '+fmt(spoils.stones)+'개 획득</small>':
    spoils?.baseCopyVoucher?'<small data-base-copy-reward>원형 여분 교환권 '+fmt(spoils.baseCopyVoucher)+'장 획득</small>':'';
  const attackEssenceReward = won => won ? '<small data-attack-essence>공격 에센스 1개 획득</small>' : "";
  function lingerTitle(r){
    const w=wonLinger;
    if(!w || !r || r.id===w.id || r.stage!=='field')return '';
    const now=performance.now();
    if(!w.run){w.run=r.id;w.at=now;setTimeout(()=>{if(wonLinger===w){wonLinger=null;render();}},wonLingerFor+20);}
    if(w.run!==r.id || now-w.at>=wonLingerFor || signalMapId===r.id || r.kills>0){wonLinger=null;return '';}
    return '<div class="hm-stage hm-trophy hm-won-linger" data-stage-won data-linger aria-hidden="true" style="--linger-age:-'+Math.round(now-w.at)+'ms"><h3>'+w.tier+'단계 보스 처치</h3>'+
      firstPay(w.spoils)+attackEssenceReward(w.essence)+(w.next>w.tier?'<b>'+w.next+'단계로 이동</b>':'')+'</div>';
  }
  function receipt(last,m) {
    if(!last)return '';
    if(last.firstJourney==="boss" && last.won && Game.firstJourney.growing(state))
      return '<div class="hm-stage hm-trophy"><h3>고목왕 처치</h3><b>첫불씨 1개 획득</b></div>';
    if(elderLost(last))return '<div class="hm-stage hm-trophy hm-elder-trophy"><h3>고목왕에게 패배</h3><b>'+time(last.elapsed)+'</b>'+
      elderLeft(last)+levelReceipt(last.level)+autoLines(m,last)+'</div>';
    // BC1 (plan-boss.md §7): a stage boss won says so and where the hunt goes next; no clock, no map ticket. The rest's own
    // line (autoLines) still stands: the auto hunt's rest is timed on it.
    if(last.stage==='boss' && last.won){
      const next=Game.mapStage(state);
      return '<div class="hm-stage hm-trophy" data-stage-won><h3>'+last.tier+'단계 보스 처치</h3>'+firstPay(last.spoils)+attackEssenceReward(last.first===1 && state.essences?.claimed.includes(last.tier))+
        (next>last.tier?'<b>'+next+'단계로 이동</b>':'')+(last.gear?.length?'<small data-gear-count>획득 장비 '+last.gear.length+'개</small>':'')+levelReceipt(last.level)+autoLines(m,last)+'</div>';
    }
    // OB1-B §7.2: a rally names itself.
    return '<div class="hm-stage hm-trophy"><h3>'+last.tier+'단계 '+(last.rally?'설욕 ':'')+(last.won?'완주':last.retreated?'철수':'패배')+'</h3><b>'+time(last.elapsed)+'</b>'+
      (last.previousBest?'<small>이전 최고 '+time(last.previousBest)+'</small>':'')+
      (last.won&&last.tier===m.highest?'<small>'+m.highest+'단계 지도 없이 입장 · '+(m.highest+1)+'단계 지도 +1</small>':'')+
      (last.won?'<small>획득 장비 '+last.gear.length+'개</small>':'<small>지도 진행 종료 · 주운 전리품 보관</small>')+
      levelReceipt(last.level)+autoLines(m,last)+'</div>';
  }
  // HL1 §6: a stage-20 defeat names what it took; any map that raised the level names the levels.
  function levelReceipt(lv) {
    if(!lv)return '';
    const H=Game.heroLevel,share=x=>Math.floor(100*x/lv.need)+'%';
    if(lv.loss>0)return '<small data-level-receipt>경험치 −'+Math.round(H.penalty.share*100)+'% · Lv.'+lv.to+' '+share(lv.xpBefore)+' → '+share(lv.xpAfter)+'</small>';
    return lv.to>lv.from?'<small data-level-receipt>Lv.'+lv.from+' → Lv.'+lv.to+'</small>':'';
  }
  // HL1: the level the screen shows. A version 11 map counts its own kills; otherwise the save's record.
  function heroLevelNow(s,r) {
    const lv=r?Game.mapRules.levelOf(r):null;
    if(lv)return lv;
    const H=Game.heroLevel,h=s.heroLevel;
    return h&&H.valid(h)?h:H.fresh();
  }
  // The experience bar along the top of the bottom row: absolutely placed, so the buttons never move (HC8).
  function xpBar(s,r) {
    const H=Game.heroLevel,lv=heroLevelNow(s,r),share=Math.max(0,Math.min(100,Math.floor(100*lv.xp/H.need(lv.level))));
    const age=performance.now()-xpFlashAt;
    return '<div class="hm-xp" data-hero-xp role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+share+
      '" aria-valuetext="Lv.'+lv.level+' · '+share+'%"'+(age<xpFlash?' data-flash style="--hm-xp-age:-'+Math.round(age)+'ms"':'')+'><i style="width:'+share+'%"></i></div>';
  }
  // What a pick gives (§6 two lines): the sheet's own reading (web/hero-sheet.js), in a map the rules' pick on a copy of
  // the run (HC9), outside the next map's hero at the selected stage.
  const levelOptions=(s,r,tier)=>HeroSheet.options(s,r,tier);
  // The gains read the rules (HL1 v5: attack +4%, guard +25), so a retune never leaves the labels behind. Health's gain
  // is the fight's own (the cell's 'after' − 'before', e.g. 95 → 99 is +4), not the raw pick (+12): the name and the
  // line under it speak the same unit, as attack's and guard's do (PD release condition, design record 2026-12-03).
  const levelNames={attack:['sword','공격',()=>'+'+Math.round(Game.heroLevel.bonus.attack*100)+'%'],life:['heart','체력',o=>'+'+fmt(o.after-o.before)],guard:['shield','방어',()=>'+'+Game.heroLevel.bonus.guard]};
  const levelNumber={attack:v=>(Math.round(v*10)/10).toFixed(1),life:v=>fmt(v),guard:v=>fmt(Math.round(v))};
  // A version 12 stop is also told apart by the level it answers (a banked stop leaves the picks as they were).
  const levelKey=(s,r)=>r?r.id+':'+r.picks.length+(r.levelAck!==undefined?':'+r.levelAck:''):'out:'+Game.heroLevel.sum(s.heroLevel.counts);
  // The discovery's clearing and its row of three (design record: row bottom 8px over the health line, the rail
  // hidden by the discovery's own test, the foreground weapon and blow numbers hidden, the enemies left standing).
  function levelScene(s,r,tier) {
    const lv=Game.mapRules.levelOf(r),key=levelKey(s,r),now=performance.now(),points=pointsRun(r);
    if(levelOpen?.key!==key){
      // HL2 §6.1: time 0 is this first sight, as in v3.20. Only the stop of a kill seen in this tab has the fanfare.
      const burst=levelBurst?.key===key && !levelBurst.opened && now-levelBurst.received<3000 && !document.hidden;
      if(levelBurst?.key===key)levelBurst.opened=true;
      levelOpen={key,at:now,burst,delay:burst&&motionEnabled()?levelBurstDelay:0};levelFocus=true;
      if(burst){levelSound('level-up',levelChime);if(motionEnabled())xpFlashAt=now;}
      if(levelRise?.id===r.id && levelRise.start===null)levelRise.start=now;
    }
    const age=now-levelOpen.at,locked=age<levelOpen.delay+levelLock,motion=motionEnabled();
    // `1/2`: the picks one stop asks for (the rules' stop: LP1 §6.1, never the points left from before), counted from
    // its first sight (a kill never lands while the stop stands).
    const stop=r.id+':'+r.kills+':'+r.bossWins;
    if(!levelTotals.has(stop)){if(levelTotals.size>16)levelTotals.clear();levelTotals.set(stop,lv.stop);}
    const total=Math.max(lv.stop,levelTotals.get(stop)),step=total-lv.stop+1;
    const chosen=levelChosen?.key===key?levelChosen.choice:null;
    const cells=levelOptions(s,r,tier).map((o,i)=>{
      const [art,name,gainOf]=levelNames[o.choice],n=levelNumber[o.choice],gain=gainOf(o);
      const word=o.choice==='life'?'최대 체력':name;
      const label=o.capped?name+' 최대, 더 올릴 수 없음':name+' '+gain+', '+word+' '+n(o.before)+', 고르면 '+n(o.after);
      const value=o.capped?n(o.before):(o.choice==='life'?'최대 ':'')+n(o.before)+' → <b>'+n(o.after)+'</b>';
      return '<button type="button" class="hm-discovery-slot hm-level-pick" data-map-action="level-pick" data-level-pick="'+o.choice+'"'+
        (o.capped?' disabled':' aria-disabled="'+(locked||chosen!==null)+'"'+(locked?' data-locked':''))+
        (chosen!==null?' data-selected="'+(chosen===o.choice)+'"':'')+' aria-label="'+html(label)+'" style="--hm-cell-at:'+(levelOpen.delay+i*levelStagger)+'ms">'+
        '<span class="hm-level-name">'+icon(art)+name+' '+(o.capped?'최대':gain)+'</span><span class="hm-level-value">'+value+'</span></button>';
    }).join('');
    // LP1 §6.1: a version 12 stop's line under the title is its 7 s clock (the discovery clock's build). The first stop of
    // a save adds that a point keeps (320 drops the addition; the apprentice says it). Version 11 keeps its line.
    const line=points?'<label class="hm-discovery-clock hm-level-clock"><span>안 고르면 포인트로'+(firstPick(s,r)?'<span class="hm-level-clock-more"> · 나중에 써도 됨</span>':'')+'</span>'+
        '<progress data-level-progress aria-label="안 고르면 7초 뒤 포인트로 남깁니다" max="'+levelWaitMs+'" value="'+levelClockValue()+'"></progress></label>':
      '<p>'+(firstPick(s,r)?'하나 고르기 · 계속 남는다':'능력 하나 고르기')+'</p>';
    return '<div class="hm-level" data-map-level="map"'+(levelOpen.burst?' data-level-burst':'')+' style="--hm-level-age:-'+Math.round(age)+'ms">'+
      '<header class="hm-discovery-heading">'+(levelOpen.burst&&motion?'<i class="hm-level-burst" aria-hidden="true"></i>':'')+'<h3 id="hm-level-title" tabindex="-1">레벨 업'+(total>1?' '+step+'/'+total:'')+' · Lv.'+lv.level+'</h3>'+line+'</header>'+
      '<div class="hm-discovery-row" role="group" aria-labelledby="hm-level-title">'+cells+'</div>'+(points?choice(levelLater(locked)):'')+'</div>';
  }
  // OB1 G3 (plan §6.1): the very first pick of a save says the choice stays; later picks keep the short line.
  function firstPick(s,r) {
    try { return Game.heroLevel.sum(s.heroLevel?.counts||{attack:0,life:0,guard:0})+(r?r.picks.length:0)===0; } catch { return false; }
  }
  // OB1-B §7.2: after the first fall at the third boss, before the first clear, the rally (the third boss alone) is open.
  // True only when the rules can admit it (a published revision 4 entry), so the auto hunt never asks for a refusal.
  function rallyReady(s,m) {
    const fall=s.mapHunt?.firstFall;
    if(fall?.bossWins!==2 || (m.highest||0)>=1 || !nextUnits())return false;
    try { return Game.mapRules.revisionFor(Game.mapRules.levelVersion)>=Game.mapRules.rallyRevision; } catch { return false; }
  }
  // LP1 §6.1: a version 12 stop's `나중에` banks the stop at once. It stands under the three cells and waits out their
  // 0.7 s lock and the chosen cell's 0.6 s, as the cells do (HL2's dimming while it waits).
  const pointsRun=r=>!!r && r.version>=Game.mapRules.pointsVersion;
  function levelLater(locked) {
    const wait=locked || !!levelChosen || levelBanking;
    return '<button data-map-action="level-later" class="hm-primary" aria-disabled="'+wait+'"'+(wait?' data-locked':'')+' aria-label="나중에 · 포인트로 남기고 사냥 계속">나중에</button>';
  }
  function unlockLevel() {
    document.querySelectorAll('[data-level-pick][data-locked]').forEach(button=>{
      button.removeAttribute('data-locked');
      if(!levelChosen)button.setAttribute('aria-disabled','false');
    });
    const later=document.querySelector('.hm-level [data-map-action=level-later][data-locked]');
    if(later && !levelChosen && !levelBanking){later.removeAttribute('data-locked');later.setAttribute('aria-disabled','false');}
  }
  const levelUnlocked=()=>!!levelOpen && performance.now()-levelOpen.at>=levelOpen.delay+levelLock;
  // The clock's filled share: what has run of the 7 s; with reduced motion it moves in whole seconds.
  function levelClockValue(now=performance.now()) {
    const c=levelClock;
    if(!c || c.key!==levelOpen?.key)return 0;
    const ran=levelWaitMs-levelClockLeft(c,now);
    return motionEnabled()?Math.round(ran):Math.floor(ran/1000)*1000;
  }
  const levelClockLeft=(c,now=performance.now())=>Math.max(0,c.left-(c.startedAt===null?0:now-c.startedAt));
  function levelClockRuns(c) {
    const r=Game.mapStatus(state).run;
    return !!c && levelClock===c && !!levelOpen && levelOpen.key===c.key && pointsRun(r) && r.phase==='level' && levelKey(state,r)===c.key &&
      playing && liveId===r.id && allowed() && !sheet && !fieldBagOpen && !levelChosen && !levelBanking && !busy &&
      !!document.querySelector('.hunt-map #hm-level-title');
  }
  function stopLevelClock(clear=false) {
    const c=levelClock;
    if(!c)return;
    c.left=levelClockLeft(c);c.startedAt=null;
    clearTimeout(c.timer);cancelAnimationFrame(c.frame);c.timer=c.frame=null;c.token++;
    if(clear)levelClock=null;
  }
  // Called after every render: starts, keeps or stops the stop's clock; at 0 the stop is banked (no sound).
  function refreshLevelClock() {
    const r=Game.mapStatus(state).run;
    if(!levelOpen || !pointsRun(r) || r.phase!=='level' || levelKey(state,r)!==levelOpen.key){stopLevelClock(true);return;}
    if(levelClock?.key!==levelOpen.key){
      stopLevelClock(true);
      levelClock={key:levelOpen.key,left:levelWaitMs,startedAt:null,timer:null,frame:null,token:0,first:true};
    }
    const c=levelClock;
    if(!levelClockRuns(c)){if(c.startedAt!==null)stopLevelClock();return;}
    // Time 0 is the stop's first sight when it is played from that sight on (§5.4: the step that drew it may still be
    // settling for a moment); a clock that stood still resumes from what it had left.
    if(c.startedAt===null){const now=performance.now();c.startedAt=c.first && now-levelOpen.at<400?levelOpen.at:now;}
    c.first=false;
    const token=c.token,paint=()=>{const bar=document.querySelector('[data-level-progress]');if(bar)bar.value=levelClockValue();};
    paint();
    if(c.frame===null){
      const animate=()=>{
        c.frame=null;
        if(c.token!==token || !levelClockRuns(c)){refreshLevelClock();return;}
        paint();
        if(levelClockLeft(c)>0)c.frame=requestAnimationFrame(animate);
      };
      c.frame=requestAnimationFrame(animate);
    }
    if(c.timer===null)c.timer=setTimeout(()=>{
      c.timer=null;
      if(c.token!==token || !levelClockRuns(c) || levelClockLeft(c)>0){refreshLevelClock();return;}
      paint();
      // The bank's own guard re-reads what the screen shows, not the clock (the bank itself stops the clock).
      const key=c.key,id=Game.mapStatus(state).run?.id;
      void bankLevel(()=>levelOpen?.key===key && playing && liveId===id && allowed() && !sheet && !fieldBagOpen && !levelChosen &&
        !!document.querySelector('.hunt-map #hm-level-title'));
    },Math.ceil(levelClockLeft(c))+1);
  }
  // `나중에` or the clock: the stop's levels become points, the fight goes on where it stood (no time passes).
  async function bankLevel(guard=null) {
    const r=Game.mapStatus(state).run;
    if(!pointsRun(r) || r.phase!=='level' || levelChosen || levelBanking || busy || !allowed())return;
    if(!guard && !levelUnlocked())return;
    const key=levelKey(state,r);
    levelBanking=true;busy=true;stopLevelClock();
    try{
      await act('mapLevel',{id:r.id,elapsed:r.elapsed,choice:'bank'},undefined,()=>{
        const now=Game.mapStatus(state).run;
        return now?.id===r.id && now.phase==='level' && now.elapsed===r.elapsed && levelKey(state,now)===key && (!guard || guard())?'mapLevel':null;
      });
    }finally{
      levelBanking=false;busy=false;
    }
    const after=Game.mapStatus(state).run;
    if(after?.id===r.id && after.phase!=='level'){
      const left=Game.mapRules.levelOf(after).pending;
      pointsFlashAt=performance.now();
      announce('능력 포인트 '+left);
      // As a pick: the fight resumes on its own (a stop seen after a reload is played from here).
      if(allowed() && (!playing || liveId!==r.id))play(r.id);
    }
    render();
  }
  async function chooseLevel(choice) {
    const m=Game.mapStatus(state),r=m.run?.phase==='level'?m.run:null;
    if(levelChosen || levelBanking || !levelOpen || performance.now()-levelOpen.at<levelOpen.delay+levelLock || !allowed())return;
    // LP1 §6.4: there is no stop outside a map; points left there are spent on the sheet.
    if(!r)return;
    const key=levelKey(state,r);
    if(levelOpen.key!==key || !Game.heroLevel.choices.includes(choice) || heroLevelNow(state,r).counts[choice]>=Game.heroLevel.cap)return;
    levelChosen={key,choice};stopLevelClock();levelSound('level-pick',0,choice);render();
    await new Promise(done=>setTimeout(done,levelShow));
    try{
      const now=Game.mapStatus(state).run;
      if(now?.id!==r.id || now.phase!=='level' || levelKey(state,now)!==key)return;
      await act('mapLevel',{id:now.id,elapsed:now.elapsed,choice});
      const after=Game.mapStatus(state).run;
      // The fight resumes on its own after the pick (§6). A pick that leaves a level of the stop
      // (1/2) opens the next one with its own 0.7 s lock and, in version 12, a new 7 s (LP1 §5.4).
      if(after?.id===r.id && after.phase!=='level' && allowed() && (!playing || liveId!==r.id))play(r.id);
    }finally{
      levelChosen=null;
      render();
    }
  }
  const choice=(...buttons)=>'<div class="hm-choice">'+buttons.join('')+'</div>';
  const discoveryPlaces=['왼쪽','가운데','오른쪽'];
  function discoveryVisible(kind,selected) {
    if(!allowed() || fieldBagOpen || document.querySelector('.hm-details'))return false;
    const scene=document.querySelector('[data-map-discovery]');
    return scene?.dataset.mapDiscovery===kind && scene.dataset.revealed===String(selected!==null);
  }
  function timeLeft(clock,now=performance.now()) {
    return Math.max(0,clock.left-(clock.startedAt===null ? 0 : now-clock.startedAt));
  }
  function paintDiscoveryClock(progress,clock) {
    if(progress)progress.value=clock.total-timeLeft(clock);
  }
  function stopDiscoveryClock(clear=false) {
    const clock=discoveryClock;
    if(!clock)return;
    clock.left=timeLeft(clock);
    clock.startedAt=null;
    clearTimeout(clock.deadline);
    cancelAnimationFrame(clock.frame);
    clock.deadline=null;
    clock.frame=null;
    clock.token++;
    if(clear)discoveryClock=null;
  }
  function discoveryStillActive(clock,token) {
    if(discoveryClock!==clock || clock.token!==token || clock.startedAt===null || !playing ||
      liveId!==clock.id || !discoveryVisible(clock.kind,clock.selected))return false;
    const run=Game.mapStatus(state).run;
    const find=Game.mapRules.discovery(run);
    return run?.id===clock.id && find?.kind===clock.kind && find.selected===clock.selected;
  }
  function refreshDiscoveryClock() {
    // LP1 §6.2: the sheet holds the discovery's clock where it stood; closing it lets the clock run on.
    if(sheet){stopDiscoveryClock();return;}
    const run=Game.mapStatus(state).run;
    const find=Game.mapRules.discovery(run);
    if(!playing || !find || liveId!==run.id){stopDiscoveryClock(true);return;}
    let clock=discoveryClock;
    if(clock && (clock.id!==run.id || clock.kind!==find.kind || clock.selected!==find.selected)){
      stopDiscoveryClock(true);
      clock=null;
    }
    if(!discoveryVisible(find.kind,find.selected)){
      if(clock?.startedAt!=null)stopDiscoveryClock();
      return;
    }
    if(!clock){
      const total=find.selected===null ? discoveryWait : discoveryRead;
      discoveryClock=clock={id:run.id,kind:find.kind,selected:find.selected,total,left:total,
        startedAt:null,deadline:null,frame:null,token:0};
    }
    if(clock.startedAt===null)clock.startedAt=performance.now();
    const progress=document.querySelector('[data-discovery-progress]');
    paintDiscoveryClock(progress,clock);
    const token=clock.token;
    if(progress && clock.frame===null){
      const animate=()=>{
        clock.frame=null;
        if(!discoveryStillActive(clock,token)){refreshDiscoveryClock();return;}
        paintDiscoveryClock(document.querySelector('[data-discovery-progress]'),clock);
        if(timeLeft(clock)>0)clock.frame=requestAnimationFrame(animate);
      };
      clock.frame=requestAnimationFrame(animate);
    }
    if(clock.deadline!==null || discoveryBusy)return;
    clock.deadline=setTimeout(()=>{
      clock.deadline=null;
      if(!discoveryStillActive(clock,token) || timeLeft(clock)>0){refreshDiscoveryClock();return;}
      paintDiscoveryClock(document.querySelector('[data-discovery-progress]'),clock);
      const choice=clock.selected===null ? Math.floor(Math.random()*3) : 'continue';
      void settleDiscovery(run,choice,false,()=>discoveryStillActive(clock,token));
    },Math.ceil(timeLeft(clock)));
  }
  function discoveryScene(find,run,active) {
    const supply=find.kind==='food',results=find.selected!==null;
    const title=supply?'보급 발견':'상자 발견';
    const clockLabel=results?'자동 재개까지':'자동 선택까지';
    const duration=results?discoveryRead:discoveryWait;
    const clock=active
      ? '<label class="hm-discovery-clock"><span>'+clockLabel+'</span><progress data-discovery-progress aria-label="'+clockLabel+' '+(duration/1000)+'초 진행" max="'+duration+'" value="0"></progress></label>'
      : '<span class="hm-discovery-clock">'+(results?'결과 확인 중':'')+'</span>';
    const opening=results && openingDiscovery?.id===run.id && openingDiscovery.kind===find.kind &&
      performance.now()<openingDiscovery.until && motionEnabled();
    const art=supply?'supply':results?'chest-open':'chest-closed';
    const object='<img class="hm-discovery-art" alt="" draggable="false" src="assets/hunt/exploration-'+art+'.png">';
    const mostGold=results?Math.max(...find.options.map(option=>option.gold)):null;
    const hasClearBest=results && find.options.filter(option=>option.gold===mostGold).length===1;
    const slots=discoveryPlaces.map((place,index)=>{
      if(!results){
        const label=place+' '+(supply?'보급':'상자')+' 고르기';
        return '<button type="button" class="hm-discovery-slot hm-discovery-pick" data-map-action="discover" data-discovery-slot="'+index+
          '" aria-label="'+label+'"><span class="hm-discovery-object">'+object+'</span></button>';
      }
      const option=find.options[index],chosen=index===find.selected;
      const best=hasClearBest && option.gold===mostGold;
      const gold=fmt(option.gold).split(',').map(html).join(',<wbr>');
      const details=supply?'<span>체력 +'+fmt(option.healed)+' <small>('+option.healPercent+'%)</small></span>':'';
      return '<div class="hm-discovery-slot" data-discovery-slot="'+index+'" data-selected="'+chosen+'"'+(best?' data-best-reward':'')+'>'+
        '<span class="hm-discovery-object">'+object+(opening&&!supply?'<img class="hm-discovery-shutter" alt="" src="assets/hunt/exploration-chest-closed.png">':'')+'</span>'+
        '<div class="hm-discovery-reward"'+(chosen?' id="hm-picked-reward"':'')+'><div class="hm-discovery-rank"><b>'+
        (chosen?'획득':'미선택')+'</b><span class="hm-discovery-tier">'+
        (best?'<i aria-hidden="true">◆</i>':'')+option.tier+'등급</span></div><strong>+'+gold+'&nbsp;G</strong>'+details+'</div></div>';
    }).join('');
    return '<div class="hm-discovery" data-map-discovery="'+find.kind+'" data-revealed="'+results+'">'+
      '<header class="hm-discovery-heading"><h3 id="hm-discovery-title"'+(results?' tabindex="-1" aria-describedby="hm-picked-reward"':'')+'>'+title+'</h3>'+
      '<p>'+(!results?'하나 고르기':'')+'</p>'+clock+'</header>'+
      '<div class="hm-discovery-row" role="group" aria-labelledby="hm-discovery-title">'+slots+'</div>'+choice(results?btn('continue','사냥 계속',true):btn('pass','지나가기'))+'</div>';
  }
  // LP1 §6.3: the points the Lv button counts. A stop's own levels are not yet points (they are asked for there).
  function heroPoints(s,r) {
    if(r){const lv=Game.mapRules.levelOf(r);return pointsRun(r)&&lv?Math.max(0,lv.pending-lv.stop):0;}
    return heroPointsLeft(s);
  }
  function heroButton(level,points,off) {
    const age=performance.now()-pointsFlashAt;
    return '<button type="button" class="hm-lv" data-map-action="hero-sheet" data-hero-sheet'+(off?' aria-disabled="true"':'')+
      (points&&age<600?' data-flash style="--hm-points-age:-'+Math.round(age)+'ms"':'')+
      ' aria-label="캐릭터 정보 · Lv.'+level+(points?' · 능력 포인트 '+points:'')+'">Lv.'+level+(points?'<span class="hm-lv-points">+'+points+'</span>':'')+'</button>';
  }
  const sheetClose=()=>'<button data-map-action="sheet-close" class="hm-primary">닫기</button>';
  const growthDrills={attack:['공격','sword-icon'],life:['체력','health-symbol'],guard:['방어','guard-symbol']};
  const growthSlots={weapon:'무기',armor:'흉갑'};
  const growthHammer='<img src="assets/hammer.png" alt="">';
  // GT1 (docs/growth-tab/plan.md §4.3·§5, handoff-view.md): the growth panel. The bottom menu's `성장` opens it over the
  // adventure, right above the menu; the hunt and a boss fight go on under it. fieldGrowthView: the panel is wanted open
  // (it is drawn while nothing stands over the hunt). growthMemory: the page and the gear last looked at, this visit only.
  // growthWanted: `성장` pressed on another screen — the panel opens as the adventure is drawn.
  let fieldGrowthView=null, fieldGrowthFocus='', fieldGrowthBusy=false, fieldGrowthPending=null, fieldGrowthRiskTimer;
  let growthMemory={mode:'train',slot:'weapon'}, growthWanted=null;

  // focus: the `성장` tab takes the keyboard focus (Esc); a press on a tab keeps the focus where it was pressed.
  function closeFieldGrowth(focus=false){
    if(fieldGrowthView)growthMemory={mode:fieldGrowthView.mode,slot:fieldGrowthView.slot};
    fieldGrowthView=null;growthWanted=null;
    clearTimeout(fieldGrowthRiskTimer);
    fieldGrowthFocus=focus?'tab':'';
  }
  // Drawn: the adventure's hunt screen with no window over it. Acting needs no boss press on its way besides.
  const growthShown=()=>allowed() && !modal && !menuOpen() && !sheet && !fieldBagOpen;
  const growthRoom=()=>growthShown() && !bossQueued;
  const growthHere=()=>current()==='forest' && phonePage()==='hunt';
  // The panel's page and gear for an opening: what was asked, else what this visit last showed. A guide's other-gear
  // offer (otherGear) and a guided slot keep the rules the guide card's buttons had. false: that guided target is gone.
  // exact: a board guide counts only the piece it names, so the panel opens on that one, short of gold or not.
  function growthTarget({mode,slot,otherGear='',exact=false}={}){
    const offer=otherGear && Game.nextGearGuide.candidate(state);
    if(otherGear && (offer?.id!==otherGear || offer.mode!=="enhance"))return false;
    const kept=fieldGrowthView ?? growthMemory;
    let nextMode=offer?'gear':mode==='gear' || mode==='train'?mode:kept.mode;
    let nextSlot=offer?.slot || (Object.hasOwn(growthSlots,slot)?slot:kept.slot);
    if(!offer && !exact && mode==='gear' && Object.hasOwn(growthSlots,slot) && Game.fieldGrowth.quote(state,'attack')){
      const otherSlot=slot==='weapon'?'armor':'weapon';
      const available=[slot,otherSlot].find(kind=>{
        const now=Game.fieldGrowth.quote(state,kind);
        return now && !now.blocked;
      });
      if(!available)return false;
      nextSlot=available;
    }
    return {mode:nextMode,slot:nextSlot,notice:'',riskKey:'',readyAt:0,confirmedAt:0,otherGear};
  }
  // Opens the panel ({mode:'train'|'gear', slot:'weapon'|'armor', otherGear}). On another screen the request waits for
  // the adventure (the caller goes there: ui.js pressGrowthTab). Whatever stands over the hunt closes first; a defeat
  // guide is answered as `사냥 계속` does (§3.3 나). Returns whether the panel opens.
  function openGrowthPanel(options={}){
    if(typeof state==='undefined' || !state || !ready || storageError || restarting)return false;
    if(!Game.fieldGrowth.gate(state).ok)return false;
    if(!growthHere()){growthWanted={options,at:performance.now()};return true;}
    if(modal)return false;
    const next=growthTarget(options);
    if(!next)return false;
    document.querySelector('.ui-utilities[open]')?.removeAttribute('open');
    if(fieldBagOpen){fieldBagOpen=false;updateFieldBag();}
    if(panel){panel='';moveAsked=false;}
    if(sheet){sheet=null;sheetFocus=false;sheetReturn=false;}
    const m=Game.mapStatus(state);
    if(defeatStands(state,m))defeatContinue();
    fieldGrowthView=next;
    fieldGrowthFocus=next.mode==='gear'?'growth-slot-'+next.slot:'growth-apply-attack';
    render();
    return true;
  }
  // Closes it ({focus:true}: the `성장` tab takes the focus). A guide's other-gear offer it was opened for is put off.
  function closeGrowthPanel({focus=false}={}){
    if(!fieldGrowthView)return false;
    const id=fieldGrowthView.otherGear;
    closeFieldGrowth(focus);render();
    if(id)void deferNextGear(id);
    return true;
  }
  function growthButton(action,face,{cls='',pressed=undefined,off='',quote=null,label=''}={}){
    return '<button type="button" data-map-action="growth-'+action+'"'+(cls?' class="'+cls+'"':'')+
      (pressed===undefined?'':' aria-pressed="'+pressed+'"')+(off?' aria-disabled="true" aria-description="'+html(off)+'" title="'+html(off)+'"':'')+
      (quote?' data-growth-quote="'+html(JSON.stringify(growthRequest(quote)))+'"':'')+
      (label?' aria-label="'+html(label)+'"':'')+'>'+face+'</button>';
  }
  const growthRequest=({kind,tier,runId,attempt,id,token})=>({kind,tier,runId,attempt,id,token});
  function growthRisk(q,growth){
    const key=q?.risk?.noticeNeeded?q.id+':'+q.token:'';
    if(key!==growth.riskKey){
      growth.riskKey=key;
      growth.readyAt=key?performance.now()+800:0;
      clearTimeout(fieldGrowthRiskTimer);
      const wait=Math.max(growth.readyAt,growth.confirmedAt)-performance.now();
      if(wait>0)fieldGrowthRiskTimer=setTimeout(()=>{if(fieldGrowthView===growth)render();},wait+10);
    }
    return !!key && performance.now()<growth.readyAt;
  }
  function growthGear(s,growth,waiting){
    const quotes=Object.fromEntries(Object.keys(growthSlots).map(slot=>[slot,Game.fieldGrowth.quote(s,slot)]));
    const q=quotes[growth.slot];
    const waitingGear=q?[]:Game.forgeItems.list(s);
    const targets=Object.entries(growthSlots).map(([slot,label])=>{
      const item=quotes[slot]?.item ?? waitingGear.find(entry=>entry.wornSlot===(slot==='armor'?'chest':slot))?.item;
      const worn=item?.id && !item.firstJourneyEmpty;
      return growthButton('slot-'+slot,(worn?BladeView.artwork(item):'')+'<span><b>'+label+'</b><small>'+
        (worn?'+'+fmt(item.level):'미착용')+'</small></span>',
        {cls:'hm-growth-gear',pressed:growth.slot===slot,label:worn?BladeView.label(item):label+' 미착용'});
    }).join('');
    const needsAck=!!q?.risk?.noticeNeeded;
    const riskWait=growthRisk(q,growth);
    const blocked=waiting || q?.blocked || (riskWait?'위험 안내를 읽을 시간':
      performance.now()<growth.confirmedAt?'확인한 뒤 잠시 기다리세요':'');
    const face=growthHammer+'<span><b>'+(needsAck?'위험 확인':'강화')+'</b><small>'+
      (needsAck?'골드 사용 전':q?.cost!==undefined?fmt(q.cost)+' G':'')+'</small></span>';
    // A locked piece is never struck where it may be lost. Its own button unlocks this one piece and nothing more:
    // the strike comes back in its place only after a pause, so a second tap of the same press is not a strike.
    const unlocking=q?.locked && q.enhanceBlocked===Game.salvage.lockedRisk;
    const action=unlocking?growthButton('unlock','<span><b>잠금 풀기</b><small>강화 안 함</small></span>',{cls:'hm-growth-apply hm-growth-unlock',off:waiting,quote:q,
      label:BladeView.label(q.item)+' 잠금 풀기'}):growthButton(needsAck?'risk-ack':'enhance',face,{cls:'hm-growth-apply',off:blocked,quote:q});
    const guardMode=q?.item?forgeGuardMode(s):'꺼짐';
    const guards=guardMode==='꺼짐'?'':' · '+guardMode;
    const scroll=q?.scrolled?' · 주문서 적용':'';
    const itemLabel=q?.item?html(BladeView.label(q.item))+guards+scroll:'';
    const next=q?.risk?.after;
    const fallback=next?.name?html(next.name)+' +'+fmt(next.level)+' 착용':'착용 칸 비움';
    const odds=q?.item?'성공 '+q.success+'% · 유지 '+q.hold+'% · 하락 '+q.drop+'% · '+
      (q.destroy?'<b>파괴 '+q.destroy+'%</b>':'파괴 0%'):'';
    const stoneLoss=q?.refund?' · 각성석 '+Game.salvage.format(q.refund)+'개도 사라집니다':'';
    const risk=q?.risk?'<p class="hm-growth-risk">장비 소실 시 '+fallback+stoneLoss+'</p>':'';
    return '<p class="hm-growth-quote">'+(itemLabel || html(blocked))+'</p><p class="hm-growth-risk">'+odds+'</p>'+risk+
      '<div class="hm-growth-choices">'+targets+action+'</div>';
  }
  // §4.3: the panel stays over a pack's end, a boss's start, its win and the next stage. It closes when the hero falls
  // (the defeat guide takes the scene), when a refinement waits to be paid, and where the panel does not serve the hunt.
  // hero: the health the covered health line would read ({player, hpShown}); the panel's head line shows it (§5.4).
  function growthMarkup(s,m,hero){
    if(growthWanted){
      const {options,at}=growthWanted;
      growthWanted=null;
      if(performance.now()-at<3000 && growthHere() && !modal && Game.fieldGrowth.gate(s).ok){
        const next=growthTarget(options);
        // (Leaving the adventure already answered a defeat guide, so none stands on the way back.)
        if(next){
          fieldGrowthView=next;
          fieldGrowthFocus=next.mode==='gear'?'growth-slot-'+next.slot:'growth-apply-attack';
        }
      }
    }
    if(fieldGrowthView && (defeatStands(s,m) || !Game.fieldGrowth.gate(s).ok))closeFieldGrowth();
    const growth=fieldGrowthView;
    if(!growth || !growthShown())return '';
    const quote=Game.fieldGrowth.quote(s,'attack');
    const waiting=fieldGrowthBusy?'저장 중':!quote || bossQueued?'다음 전투 준비':'';
    const train=growth.mode==='train';
    const choices=train?'<div class="hm-growth-choices">'+Object.entries(growthDrills).map(([kind,[label,icon]])=>{
      const q=Game.fieldGrowth.quote(s,kind);
      const count=q?.count ?? Game.firstJourney.trainingSteps(s)[kind];
      const limit=q?.limit ?? Game.firstJourney.trainingLimit;
      const cost=q?.cost ?? Game.firstJourney.trainingCost;
      const gain=q?.gain ?? Game.firstJourney.effect[kind];
      const face='<img src="assets/first-forest/'+icon+'.png" alt=""><span><b>'+label+' +'+gain+
        '</b><small>'+fmt(cost)+' G · '+count+'/'+limit+'</small></span>';
      return growthButton('apply-'+kind,face,{cls:'hm-growth-train',off:waiting || q?.blocked,quote:q,
        label:'기초 '+label+' '+gain+' 증가 · '+fmt(cost)+' 골드 · 수련 '+count+'/'+limit});
    }).join('')+'</div>':growthGear(s,growth,waiting);
    const buttons=growthButton('train','수련',{pressed:train})+growthButton('gear','강화',{pressed:!train});
    const status=waiting || (train?['기초 능력',growth.notice].filter(Boolean).join(' · '):growth.notice || '장비 강화');
    // §5.4: my health on the head line's right end (the health line is covered). It turns to the crisis colour where
    // the flask's cell would (crisisShare), in a pack as in a boss fight. Not pressed.
    const {player,hpShown}=hero ?? {};
    const hp=player?'<span class="hm-growth-hp"'+(hpShown>0 && hpShown<=player.maxHp*crisisShare?' data-crisis="true"':'')+
      ' role="img" aria-label="내 체력 '+Math.ceil(hpShown)+' / '+Math.ceil(player.maxHp)+'">체력 <b>'+Math.ceil(hpShown)+' / '+Math.ceil(player.maxHp)+'</b>'+
      meter(hpShown,player.maxHp)+'</span>':'';
    // §5.3: the one button over the panel's upper edge, on the left: the old growth screen (the hunt holds there).
    // §5.5: my hit results and the flask's heal stand over the upper edge on the right while the panel is drawn.
    const records='<button type="button" class="hm-growth-records" data-map-action="growth-records" aria-label="성장 기록 · 사냥 멈춤"><b>성장 기록</b><small>사냥 멈춤</small></button>';
    return '<section class="hm-growth" id="growthPanel" role="region" data-growth-panel data-growth-mode="'+growth.mode+'" data-growth-slot="'+growth.slot+'" aria-label="성장">'+
      '<div class="hm-incoming" data-map-signals="player"></div>'+
      '<div class="hm-growth-head"><p class="hm-growth-status" role="status">'+html(status)+'</p>'+hp+'</div>'+choices+
      '<div class="hm-growth-tools">'+buttons+'</div>'+records+'</section>';
  }
  function finishFieldGrowth(growth,result,action){
    if(fieldGrowthView!==growth)return;
    growth.notice=result.message || (action==='fieldGrowthRiskAck'?'강화 위험을 확인했습니다.':'');
    if(result.ok && action==='fieldGrowthRiskAck'){
      growth.confirmedAt=performance.now()+400;
      clearTimeout(fieldGrowthRiskTimer);
      fieldGrowthRiskTimer=setTimeout(()=>{if(fieldGrowthView===growth)render();},410);
      fieldGrowthFocus='growth-enhance';
    }
  }
  function fieldGrowthSaved(){
    if(!fieldGrowthPending)return;
    const {growth,result,action}=fieldGrowthPending;
    fieldGrowthPending=null;
    fieldGrowthBusy=false;
    finishFieldGrowth(growth,result,action);
  }
  async function applyFieldGrowth(button,action){
    const growth=fieldGrowthView;
    if(!growth || !growthRoom() || fieldGrowthBusy || !button.dataset.growthQuote)return;
    const request=JSON.parse(button.dataset.growthQuote);
    const q=Game.fieldGrowth.quote(state,request.kind);
    if(!q)return;
    if(q.blocked){finishFieldGrowth(growth,{message:q.blocked},action);render();return;}
    if(request.kind===growth.slot && performance.now()<Math.max(growth.readyAt,growth.confirmedAt))return;
    fieldGrowthBusy=true;
    await locked(()=>{
      if(fieldGrowthView!==growth || !growthRoom())return;
      const result=Game.perform(state,action,request);
      if(result.ok){
        fieldGrowthPending={growth,result,action};
        try{save();}
        catch(error){if(!store.pending)fieldGrowthPending=null;throw error;}
      }else finishFieldGrowth(growth,result,action);
    });
    fieldGrowthBusy=false;
    if(!storageError)render();
  }
  async function unlockFieldGrowth(button){
    const growth=fieldGrowthView;
    if(!growth || !growthRoom() || fieldGrowthBusy || !button.dataset.growthQuote)return;
    const {kind,id}=JSON.parse(button.dataset.growthQuote);
    fieldGrowthBusy=true;
    await locked(()=>{
      if(fieldGrowthView!==growth || !growthRoom() || growth.slot!==kind || Game.fieldGrowth.quote(state,kind)?.id!==id)return;
      const result=Game.perform(state,'gearLock',{id,on:false});
      growth.notice=result.message;
      if(!result.ok)return;
      growth.confirmedAt=performance.now()+800;
      clearTimeout(fieldGrowthRiskTimer);
      fieldGrowthRiskTimer=setTimeout(()=>{if(fieldGrowthView===growth)render();},810);
      fieldGrowthFocus='growth-slot-'+kind;
      save();
    });
    fieldGrowthBusy=false;
    if(!storageError)render();
  }
  function pressFieldGrowth(button,action){
    if(!fieldGrowthView)return;
    // The old growth screen (rebirth, imprint, transcendence, guild): the hunt holds there, as on any other screen.
    if(action==='growth-records'){openGrowthRecords();return;}
    if(action==='growth-train' || action==='growth-gear'){
      fieldGrowthView.mode=action==='growth-train'?'train':'gear';
      fieldGrowthView.notice='';render();return;
    }
    if(action==='growth-slot-weapon' || action==='growth-slot-armor'){
      fieldGrowthView.slot=action.slice('growth-slot-'.length);fieldGrowthView.notice='';render();return;
    }
    if(action==='growth-unlock'){void unlockFieldGrowth(button);return;}
    void applyFieldGrowth(button,action==='growth-risk-ack'?'fieldGrowthRiskAck':
      action==='growth-enhance'?'fieldGrowthEnhance':'fieldGrowthTrain');
  }
  function openGrowthRecords(){nav('growth');}
  function view(s) {
    const m=Game.mapStatus(s);
    const visibleRun=frames.length && (shownRun?.id===(m.run?.id ?? m.last?.id) || !!seamFrom && shownRun?.id===seamFrom)?shownRun:m.run;
    const r=visibleRun?Game.mapRules.holdFormation(visibleRun):null;
    // The ended pack's last blows drawn over the next pack, which is the one playing: not a reason to stop.
    if(playing && (!r||r.id!==liveId) && !(r && r.id===seamFrom && m.run?.id===liveId))pause(!r);
    settleAuto(m);
    const fieldOpen=Game.firstJourney.fieldOpen(s);
    const planned=r?null:autoNext(m);
    const defeat=r?null:defeatResult(s,m);
    // The stage on the heading: the running map's, the sheet's choice while it is open, otherwise the next entry's.
    const gate=bossGate(s,m),journeyGate=gate.markup;
    // While a stage boss's result is still shown, the heading names the stage it was fought on (§7.6.2).
    const n=r?r.tier:gate.held&&gatePressed?.id===m.last?.id?gatePressed.tier:panel==='select'?selection(m):planned.enter?.tier ?? selection(m);
    const bossCount=r?.bossWins || 0;
    // HL1 §6: a level-up stops the fight before any discovery it brought. LP1 §6.4: points left after a map are no stop.
    const leveling=r?.phase==='level';
    const picking=leveling;
    // LP1 §6.2: the character sheet stands over the forest in the scene's place; the hunt is held while it is open.
    const sheeting=sheet?.from==='hunt' && !picking;
    const event=leveling?null:r?.event;
    const find=event&&Game.mapRules.discovery(r);
    // The ended pack's last steps and blows are still played while the next pack's clock already runs.
    const active=r && playing && (liveId===r.id || r.id===seamFrom && m.run?.id===liveId);
    if(r && Game.mapRules.levelOf(r)){
      if(xpSeen?.id===r.id && r.kills>xpSeen.kills)xpFlashAt=performance.now();
      xpSeen={id:r.id,kills:r.kills};
    }
    const pathRun = r || m.last;
    const approach = fixedApproach(r);
    const distance = r ? approach?.distance : m.last?.pathDistance;
    const path = (Number.isFinite(distance) ? ' data-path-distance="'+distance+'"' : '') +
      (approach ? ' data-approach-row="'+approach.row+'" data-approach-spacing="'+approach.spacing+'"' : '');
    const walk = active && !event && !leveling && (approach || !r.enemies.some(enemy => enemy.grade === 'boss'));
    const supply=!find&&event==='food'?Math.min(r.maxHp-r.hp,Math.round(r.maxHp*.18*mapEffect(r,'wither'))):0;
    // What the auto hunt waits on stands in the scene with its one way out (plan §2.6).
    const held=r && autoHold?.kind==='gold' && !find && !picking?'<div class="hm-hold" data-auto-hold="gold"><p>골드 보유 한도 · 골드를 쓰면 이어집니다</p>'+choice(go('forge','대장간','hm-go'))+'</div>':'';
    const locked=!r && autoHold?.kind==='locked'?'<div class="hm-stage" data-auto-hold="locked"><h3>입장 보류</h3><p data-auto-why>'+html(autoHold.why || '지금은 이 단계에 들어갈 수 없습니다')+'</p>'+choice(stagedRules(s)?btn('stage-sheet','스테이지 선택',true):btn('select','지도 선택',true))+'</div>':'';
    // Every choice of a stop stands in the scene, under what it chooses between (plan §2.9): there is no button row.
    const scene=sheeting ? HeroSheet.markup(HeroSheet.data(s,n),{chosen:sheet.chosen,place:'hunt'}).replace(/<\/div>$/,choice(sheetClose())+'</div>') :
      picking ? combat(s,r)+levelScene(s,r,n) :
      r ? find?discoveryScene(find,r,active):event?'<div class="hm-stage"><img alt="" src="assets/hunt/exploration-'+(event==='food'?'supply':'chest-closed')+'.png"><h3>'+(event==='food'?'보급 발견':'상자 발견')+'</h3><p>'+(event==='food'?'체력 +'+supply:fmt(Math.max(1,Math.round(Game.bladePrizeGold(n)*.25)))+' G')+'</p>'+
        choice(btn('pass','지나가기'),btn('take',event==='food'?'보급 받기':'상자 열기',true))+'</div>':combat(s,r)+held+lingerTitle(r)
      // Between two packs the field goes on (the moss forest's and a stage's alike): the forest stands empty, never the boss's stage art.
      // DF1: a stage's pack lost or boss not passed stands as the defeat guide once its last blows and loot have played
      // (gate.held); a stage boss won keeps its result until the next pack is entered (no rest, §6). With the stage rules
      // switched off a pack lost draws no old result (§5.8: an empty scene).
      : locked || (m.last?(defeat?(gate.held || !defeatStands(s,m)?'':defeatGuide(s,defeat)):m.last.stage==='field'?'':receipt(m.last,m)):fieldOpen||stagedRules(s)?'':'<div class="hm-stage"><img alt="" src="assets/hunt/boss-elder.webp"><h3>이끼숲 초입</h3><p>중간보스 둘 · 최종보스 하나</p></div>');
    const overlay=panel==='stage'?stageSheet(s,m):panel==='select'?details(s,m):panel==='effects'?effectsSheet(s,m,n):panel==='boss'?'<div class="hm-details"><h2>재도전할 우두머리</h2><p>일반 둘과 선택한 보스'+(Game.foodRetired()?'':' · 식량 1 · 보유 '+fmt(Game.huntingStatus(s).free+Game.huntingStatus(s).purchased))+'</p>'+[45,50,55,60].map((rank,i)=>btn('boss-'+i,html(Game.trail.enemy(rank,Game.trail.region(rank).boss).name))).join('')+btn('close','닫기')+'</div>':'';
    const player=r||(receiptPlayer?.id===m.last?.id?receiptPlayer:null);
    // BC1 (plan-boss.md §7): the flask's cell stands only in a stage boss fight; a stage's pack has no flask to drink.
    const stagedNow=!fieldOpen && stagedRules(s);
    const potion=threatRun(r) && !Game.firstJourney.growing(s) && !(stagedNow && r.version>=Game.mapRules.stageVersion && r.stage!=='boss');
    // HL2: the health line reads the fill in progress (the rules' health less what is still to rise).
    const now=performance.now(),hpShown=player?shownHp(player,now):0;
    paintedPlayer=player;
    const filling=!!player && levelRise?.id===player.id && levelRise.start!==null && levelRise.amount>0 && player.elapsed>=levelRise.at && now<levelRise.start+fillFrom+fillFor+400;
    const crisis=potion && hpShown>0 && hpShown<=r.maxHp*crisisShare;
    const heroLv=heroLevelNow(s,r);
    // LP1 §6.3: Lv is the sheet's button (+n while points are left); it waits while a stop stands (§6.1).
    const points=heroPoints(s,r);
    const lv=Game.firstJourney.growing(s)?'<span class="hm-lv">Lv.'+heroLv.level+'</span>':heroButton(heroLv.level,points,picking||sheeting);
    // §7.6.3: under the stage rules the heading keeps the stage's name, a boss not passed (one line) and a full storage.
    const staged=!fieldOpen && stagedRules(s) && (!r || r.version>=Game.mapRules.stageVersion);
    // The way of hunting is always read on the heading (PD condition 1), and a full storage beside it (condition 7).
    const mode=huntPref().mode;
    const way=fieldOpen || staged || m.highest<1?'':'<span class="hm-way" data-auto-way="'+mode+'"><b>'+autoModes[mode]+'</b><small>'+(autoWhy || (mode==='advance'?'이기면 '+(n+(r||!m.last?.won?1:0))+'단계':'이 단계만'))+'</small></span>';
    const rack=rackWords(s),full=rack?' · '+rack:'';
    // The bottom group (plan §4), stacked up from the bottom menu: the experience bar across the screen, the health line
    // on the left, the bag (placed by placeFieldBag) and the flask's cell on the right. The guide card stands over the health line.
    const line=player?'<div class="hm-player"'+(crisis?' data-crisis="true"':'')+(filling?' data-level-fill style="--hm-fill-age:'+(-Math.round(now-levelRise.start-fillFrom))+'ms"':'')+'>'+lv+' · <span class="hm-hp-word">내 체력 </span><span class="hm-hp-num">'+Math.ceil(hpShown)+' / '+Math.ceil(player.maxHp)+'</span>'+meter(hpShown,player.maxHp)+'<small>'+(r?r.lesson?"":ownSkill(r):defeat && defeatStands(s,m)?'사냥 멈춤':'전리품 획득')+'</small></div>':
      '<div class="hm-player" data-idle>'+lv+'<small>'+(autoHold?'사냥 보류':defeat && defeatStands(s,m)?'사냥 멈춤':'다음 사냥 준비')+'</small></div>';
    // BA1 (docs/boss-auto/plan.md §3): the first journey's forest and a stage's screen have no title line. The gate under
    // the currency row names the stage, counts to the boss and carries the stage sheet's button. X1 (the stage rules
    // with no gauge value): the bar alone. X2 (an older map's screen): the title line and the tools row as they were,
    // and no gate (its boss cannot be started there).
    const gated=fieldOpen || staged;
    const gateRow=!gated?'':journeyGate || FirstForestView.gateMarkup({mark:'data-boss-gauge="none"',id:'boss-gauge-status',
      title:n+'단계 · 땅의 이끼숲',sheet:true,sheetLocked:stageFighting(r),sheetWhy:stageLockWhy,note:rack});
    const headLine=(r?.rally===1?'보스 3 / 3 · '+time(r.elapsed):r?'처치 '+r.kills+' / 60 · 보스 '+bossCount+' / 3 · '+time(r.elapsed):'최고 완주 '+m.highest+'단계 · '+(m.best[n]?'최고 기록 '+time(m.best[n]):'첫 기록 도전'))+full;
    const head=gated?'<div class="hm-gate-row">'+gateRow+'</div>':
      '<header class="hm-heading"><h2>'+n+'단계 · '+(r?.rally===1?'고목왕 설욕':'땅의 이끼숲')+'</h2><small>'+headLine+'</small></header>'+
      '<div class="hm-tools">'+btn('select','지도 선택')+way+'</div>';
    const currentForest=approach || !r && (fieldOpen || staged);
    // GT1: while the panel is drawn the things it covers (the guide card, the health line, the bag, the flask) keep
    // their places and take no press (hunting-map.css [data-growth-open]).
    const growthPanel=growthMarkup(s,m,{player,hpShown});
    return '<section class="hunt-map"'+(growthPanel?' data-growth-open':'')+' data-stage-tier="'+n+'" data-playing="'+!!(active&&!find&&!picking)+'" data-path-run="'+html(pathRun?.id ?? '')+'" data-path-kills="'+(pathRun?.kills ?? 0)+'" data-path-walk="'+!!walk+'"'+path+(currentForest?' data-current-forest':'')+(find&&!sheeting?' data-discovery-mode':'')+(picking?' data-level-mode':'')+(sheeting?' data-sheet-mode':'')+(fieldOpen||Game.firstJourney.guide(s)?' data-journey-map':'')+(staged?' data-boss-gate':'')+'>'+head+
      // RL2: the rail's buttons come after the tools and before the hunt's own buttons in keyboard order.
      '<div class="recent-loot-host" data-recent-loot-host></div>'+
      '<div class="hm-scene">'+scene+'</div><footer class="hm-base">'+(growthPanel?'':'<div class="hm-incoming" data-map-signals="player"></div>')+line+
      '<div class="hm-flask-slot">'+(potion?flask(r):'')+'</div>'+xpBar(s,r)+pickupSlot()+'</footer>'+growthPanel+overlay+fieldBagHosts()+'</section>';
  }
  const journeyBagBounds = new ResizeObserver(([entry])=>{
    const root=entry?.target;
    if(!root?.isConnected || !root.contains(fieldBagDock))return;
    placeFieldBag(root,false);
    FirstForestView.placeGuideCard();
  });
  function afterRender() {
    updateFieldBag(true); // observeRecent below updates the rail once with the new pickups.
    journeyBagBounds.disconnect();
    const journeyMap=document.querySelector(".hunt-map[data-journey-map]");
    if(journeyMap)journeyBagBounds.observe(journeyMap);
    if(current()==='forest')FirstForestView.mountGuide(state,'forest');
    if(guideFocus && document.activeElement===document.body){
      const button=guideFocus==='first-boss'?document.querySelector('.journey-boss-button:not(:disabled)'):document.querySelector('.journey-guide button');
      if((button?.dataset.arg || button?.dataset.mapAction)===guideFocus)button.focus({preventScroll:true});
      guideFocus='';
    }
    observeRecent();updateRail();
    const scene=document.querySelector('.hunt-map');
    if(fieldGrowthFocus){
      (fieldGrowthFocus==='tab'?document.querySelector('#mobileNav [data-nav="growth"]'):
        scene?.querySelector('.hm-growth [data-map-action="'+fieldGrowthFocus+'"]'))?.focus({preventScroll:true});
      fieldGrowthFocus='';
    }
    if(effectsFocus){
      const to=effectsFocus==='open'?scene?.querySelector('.hm-details [data-map-action=close]'):document.querySelector('.ui-utilities summary');
      effectsFocus='';to?.focus({preventScroll:true});
    }
    syncSceneDepth();
    // BA1: the gauge is a row over the scene now, so a stage's result is under it by layout (first-forest-view.css
    // gives the result its 8px of air). The padding that was measured here ran only on a full redraw, so the same
    // result stood in two places (0 or 57px down at 320×568).
    // The stage sheet's list opens on the standing stage and keeps where it was scrolled while the sheet stays open.
    const stageList=scene?.querySelector('.hm-stage-list');
    if(stageList){
      const cell=stageScroll && stageList.querySelector('[aria-pressed=true]');
      stageList.scrollTop=cell?Math.max(0,cell.offsetTop-(stageList.clientHeight-cell.offsetHeight)/2):stageListTop;
      stageScroll=false;stageListTop=stageList.scrollTop;
      stageList.addEventListener('scroll',()=>{stageListTop=stageList.scrollTop;},{passive:true});
      if(stageFocus){scene.querySelector('.hm-stage-sheet '+stageFocus)?.focus({preventScroll:true});stageFocus='';}
    }
    if(discoveryTitleFocused)scene?.querySelector('#hm-discovery-title[tabindex]')?.focus({preventScroll:true});
    if(scene?.hasAttribute('data-discovery-mode') && !discoveryAnnouncement){
      discoveryAnnouncement=document.createElement('div');
      discoveryAnnouncement.className='hunt-pickup-slot';
      discoveryAnnouncement.dataset.discoveryAnnouncement='';
      discoveryAnnouncement.setAttribute('role','status');
      discoveryAnnouncement.setAttribute('aria-atomic','true');
      scene.closest('main').append(discoveryAnnouncement);
    }
    const foreground=scene?.querySelector('.hm-foreground'),side=scene?.querySelector('.hm-flask-slot');
    if(foreground && side){
      const button=side.getBoundingClientRect();
      foreground.style.setProperty('--hm-under',Math.max(0,button.top+button.height*.19-foreground.getBoundingClientRect().bottom)+'px');
    }
    if(scene && !scene.hasAttribute('data-approach-row') && playing && motionEnabled()){
      scene.querySelectorAll('[data-unit]').forEach(el=>{
        const now=el.getBoundingClientRect(),prior=oldBoxes.get(el.dataset.unit);
        const dx=prior?prior.x-now.x:0,dy=prior?prior.y-now.y:-14,scale=prior?prior.width/now.width:.7;
        if(Math.abs(dx)+Math.abs(dy)>2)el.animate([{translate:dx+'px '+dy+'px',scale},{translate:'0 0',scale:1}],{duration:280,easing:'ease-out'});
      });
    }
    oldBoxes.clear();
    paintHits();
    paintPickups();
    refreshDiscoveryClock();
    if(levelRise)paintLevelFill();
    // HL1: the level-up row unlocks after its 0.7 s; a new row takes the focus off the now-disabled main button,
    // so the next Tab reaches the first cell (title → attack → health → guard).
    clearTimeout(levelLockTimer);
    if(levelOpen && scene?.querySelector('[data-level-pick][data-locked]'))
      levelLockTimer=setTimeout(unlockLevel,Math.max(0,levelOpen.delay+levelLock-(performance.now()-levelOpen.at))+1);
    const levelTitle=scene?.querySelector('#hm-level-title');
    // A keyboard pick that ends the stop hands the focus to the main button, which resumed in the same box.
    if(!levelTitle){if(levelOpen && levelFocused)scene?.querySelector('.hm-flask:not([aria-disabled=true]),[data-hero-sheet]:not([aria-disabled=true])')?.focus({preventScroll:true});levelOpen=null;levelFocus=false;}
    else if(levelFocused && !levelFocus)scene.querySelector(levelFocused)?.focus({preventScroll:true});
    else if(levelFocus){
      levelFocus=false;
      const focus=document.activeElement;
      // Only a focus already in the hunt moves (a fresh page keeps none, so nothing is drawn around the title).
      if(focus && scene.contains(focus) && !focus.closest('.recent-loot-rail,.field-bag-dock,.field-bag-reader'))levelTitle.focus({preventScroll:true});
    }
    refreshLevelClock();
    autoHunt();
    if(sheet && sheetFocus){
      sheetFocus=false;
      const pick=sheet.focusPick && document.querySelector('[data-sheet-pick="'+sheet.focusPick+'"]:not(:disabled)');
      (pick||document.querySelector('#hm-sheet-title'))?.focus({preventScroll:true});
    }else if(!sheet && sheetReturn){
      sheetReturn=false;
      document.querySelector('[data-hero-sheet]:not([aria-disabled=true])')?.focus({preventScroll:true});
    }
  }
  // The one driver of the auto hunt (plan §2.2): called after every render and at the head of every tick.
  // A map that stands still is played; with no map the result rests, then the plan's entry is asked for once.
  function autoHunt() {
    if(typeof state==='undefined' || !state)return;
    // BA1 §6A: the defeat guide's ten seconds are looked at on every call (a cover holds them, its going resumes them).
    refreshDefeatClock();
    // A window over the result (a story scene) or another screen holds the rest where it stands.
    if(!allowed()){if(autoWait)refreshAutoClock();return;}
    if(startPending || usesLegacy(state))return;
    // BA1: the auto challenge is judged before any entry (plan §4.2). A boss asked for here holds the entry below.
    if(bossAutoStep())return;
    const m=Game.mapStatus(state);
    if(autoHold?.kind==='gold' && state.gold!==autoHold.gold)autoHold=null;
    if(m.run){
      packSeam='';
      if(playing && liveId===m.run.id)return;
      if(sheet || busy || autoHold?.kind==='gold')return;
      // As the sheet's close always did: the stop's and the discovery's clocks keep what they had left.
      stopDiscoveryClock();
      playing=true;liveId=m.run.id;stamp=performance.now();generation++;
      queueMicrotask(render);
      return;
    }
    const seam=!!packSeam;
    if((!seam && (frames.length || drops.length)) || busy || fieldBagOpen || sheet || autoMoving)return;
    // A result this tab has not counted yet (the tick came before the screen was built): count it first.
    // Its defeat rule and its rest come before any entry, so a lost stage is never entered again unlowered.
    if(m.last && autoMemo?.seen!==m.last.id){settleAuto(m);queueMicrotask(render);return;}
    if(autoWait){refreshAutoClock();return;}
    if(autoHold)return;
    // DF1 (plan-defeat.md §5.5, option A): the defeat guide holds the next entry until it is answered or left.
    if(defeatStands(state,m))return;
    const next=autoNext(m);
    if(!next.enter)return;   // only "running", and a run was ruled out above
    // One request per entry number and stage: a refusal is not asked again until something changes.
    const key=state.hunting.id+':'+state.hunting.serial+':'+next.enter.tier+':'+Number(next.enter.rally);
    if(autoAttempt===key)return;
    autoAttempt=key;
    queueMicrotask(()=>{
      if(allowed() && !usesLegacy(state) && !Game.mapStatus(state).run && !autoWait && !autoHold && !defeatStands(state,Game.mapStatus(state))){
        // §6: a stage boss won keeps its title over the next pack's approach.
        const l=Game.mapStatus(state).last;
        if(stagedRules(state) && l?.stage==='boss' && l.won && wonLinger?.id!==l.id)
          wonLinger={id:l.id,tier:l.tier,next:Game.mapStage(state),run:'',at:0,spoils:l.spoils,essence:l.first===1 && state.essences?.claimed.includes(l.tier)};
        void enter(next.enter.tier,next.enter.stage==='field'?{stageRules:1}:next.enter.rally?{rally:1}:{},false);
      }else autoAttempt='';
    });
  }
  // ---- The boss gate (plan-boss.md §7.6): the first journey's 처치 n/8 and the stage's boss gauge, one part ----
  // A boss's result is still being shown: its blows, the formations held through them and its loot — what the auto hunt
  // waits for before the next entry (autoHunt). The rules changed the gauge when the fight ended; the gate keeps the
  // gauge it was pressed on until then (§7.6.2). A reload has none of this and draws the saved gauge at once.
  let gateHeldId='',gateLeave=null,gatePressed=null,gateTimer=0;
  const gateLeaveFor=600;
  function bossHeld(m){
    const l=m.last;
    // DF1: a stage's pack lost is held the same way, so its guide stands after the last blows (plan-defeat.md §5.5).
    if(!l || m.run || !(l.stage==='boss' || l.stage==='field' || l.firstJourney==='boss'))return false;
    const now=performance.now();
    return signalMapId===l.id && (frames.length>0 || signals.some(c=>now-c.contact<visibleFor)) ||
      lootContext?.id===l.id && drops.length>0;
  }
  // Drawn while held: looked at again shortly, so the gate changes once the result has been shown.
  function watchGate(){
    if(gateTimer)return;
    gateTimer=setTimeout(()=>{gateTimer=0;if(!gateHeldId)return;if(bossHeld(Game.mapStatus(state)))watchGate();else render();},100);
  }
  // Which gate stands, and whether it is held. The first journey's while its forest is open; the stage's once the stage
  // rules are open (Game.mapGauge is null otherwise).
  function bossGate(s,m){
    const held=bossHeld(m),now=performance.now();
    if(held)gateHeldId=m.last.id;
    else if(gateHeldId){
      // The hold has just ended: a stage boss not passed gives cells back, and they empty once (§7.6.4).
      if(gateHeldId===m.last?.id && Game.mapResult(s).kind==='notYet' && m.last.stage==='boss' && motionEnabled())gateLeave={id:m.last.id,at:now};
      gateHeldId='';
    }
    if(held)watchGate();
    // The boss this gate leads to is fetched now, so that it walks in with its own picture.
    window.ForestActorPacks?.ready(Game.firstJourney.fieldOpen(s)?'elder':Game.mapRules.stageBossKind(Game.mapStage(s)));
    if(Game.firstJourney.fieldOpen(s))return {held,markup:FirstForestView.journeyGate(s,held)};
    return {held,markup:stageGate(s,m,held,now)};
  }
  function stageGate(s,m,held,now){
    const g=Game.mapGauge(s);
    if(!g)return '';
    const r=m.run,fighting=r?.stage==='boss';
    if(fighting)gatePressed={id:r.id,tier:r.tier,need:g.standing&&g.tier===r.tier?g.need:null};
    const pressed=held&&gatePressed?.id===m.last.id?gatePressed:fighting?gatePressed:null;
    const tier=pressed?pressed.tier:Game.mapStage(s),kind=Game.mapRules.stageBossKind(tier);
    const face=bossFace(kind),name=Game.trail.enemy(1,kind).name;
    // BA1 (docs/boss-auto/plan.md §3.3·3.4): the bar carries the stage's name (the stage sheet's button) and the count;
    // the words under the face say what is happening now. title: the stage the bar names (the pressed one while held).
    const auto=bossAutoNow().on,locked=fighting || !!pressed,crowded=fighting?'':Game.bossCrowded(s);
    const base={mark:'data-boss-gauge="stage"',id:'boss-gauge-status',action:'stage-boss',face,name,
      title:tier+'단계 · 땅의 이끼숲',sheet:true,sheetLocked:locked,sheetWhy:stageLockWhy,
      ...(crowded?{note:crowded+' 보관함에 자리가 없습니다<br>정리하면 보스에 도전합니다',tidy:true}:{note:rackWords(s).replace('없습니다 · ','없습니다<br>'),tidy:rackFull(s)})};
    if(pressed){
      // S4·S5 (a stage not passed: the press toggles the setting while the fight runs, and is dropped while its result
      // is shown) and P2 (a passed stage: nothing to press).
      const toggles=pressed.need!==null;
      return FirstForestView.gateMarkup({...base,fill:toggles?{k:pressed.need,need:pressed.need}:null,count:toggles?pressed.need+'/'+pressed.need:'완료',
        label:BossAuto.label(true,auto),tone:'fight',ready:toggles && fighting,quiet:!(toggles && fighting),
        ...(toggles?{pressed:auto,auto}:{}),describe:'도전 중'});
    }
    // P1 — a stage already passed: its boss is always open, there is no gauge, and one press is one fight (§4.5).
    if(!g.standing)return FirstForestView.gateMarkup({...base,fill:null,count:'완료',label:BossAuto.label(false,false),tone:'idle',
      ready:true,full:true,describe:'완료한 스테이지'});
    const age=gateLeave && gateLeave.id===m.last?.id?now-gateLeave.at:Infinity;
    if(age>=gateLeaveFor)gateLeave=null;
    // S1~S3, S5b~S8 — a stage not passed: the button is the auto challenge's switch whatever the gauge reads. While a
    // pack's result is still shown (held) the press is dropped, and the button keeps its look.
    const label=BossAuto.label(false,auto);
    return FirstForestView.gateMarkup({...base,fill:{k:g.kills,need:g.need},count:g.kills+'/'+g.need,label,tone:auto?'auto':'idle',
      ready:!held,quiet:held,full:g.kills>=g.need,pressed:auto,auto,describe:label+' · 보스까지 '+g.kills+'/'+g.need,
      leaving:age<gateLeaveFor?{from:1,age}:null});
  }
  // One press of the boss's face. A press that lands while a hunt command is being saved waits for it, instead of
  // being dropped (16.11: the first journey's tap that did not start the fight).
  function bossReady(action){
    const m=Game.mapStatus(state);
    if(bossHeld(m))return false;
    if(action==='first-boss')return !!Game.firstJourney.guide(state)?.canBoss;
    const g=Game.mapGauge(state);
    return !!g && m.run?.stage!=='boss' && (!g.standing || g.open);
  }
  async function pressBoss(action){
    if(!bossReady(action) || !allowed())return;
    if(startPending || busy){bossQueued=action;return;}
    bossQueued='';
    await sendBoss(action);
  }
  // The boss command itself: the press above (the first journey's and a passed stage's) and the auto challenge's start.
  async function sendBoss(action){
    const r=Game.mapStatus(state).run;
    startPending=true;
    // The pack left for the boss plays out the blows already settled, as one pack does over the next.
    if(r && signalMapId===r.id && allowed()){seamFrom=r.id;pause(true);}
    try{
      const serial=state.hunting.serial+1;
      if(action==='first-boss')await act('mapFirstBoss',{id:r?.id??null,serial});
      else await act('mapBoss',{serial,tier:Game.mapStage(state),id:r?.id??null});
      const next=Game.mapStatus(state).run;
      if((next?.firstJourney==='boss' || next?.stage==='boss') && next.id!==r?.id && allowed())play(next.id);
    }finally{startPending=false;}
    render();
  }
  function pressQueued(){
    if(!bossQueued)return;
    const action=bossQueued;bossQueued='';
    queueMicrotask(()=>void pressBoss(action));
  }
  // ---- BA1 auto challenge (docs/boss-auto/plan.md §4): the boss button of a stage not passed yet turns it on and off ----
  // The setting is the device's (prefs.bossAuto, tied to this save's hunt id); BossAuto decides, this screen reads the
  // inputs, shows the notice and sends the one mapBoss. bossAsked: the request sent last (a refusal is not repeated).
  // bossPressAt: the press taken last (a second touch within 300 ms is dropped, §4.3).
  let bossAsked='',bossPressAt=-Infinity;
  // `지도 효과` is opened from the menu: the focus goes into the sheet, and back to `메뉴` when it closes (plan §6).
  let effectsFocus='';
  const bossAutoNow=()=>BossAuto.read(prefs.bossAuto,state.hunting.id);
  function setBossAuto(value){
    if(value)prefs.bossAuto={...value};else delete prefs.bossAuto;
    savePrefs();
  }
  const menuOpen=()=>!!document.querySelector('.ui-utilities[open]');
  const defeatKind=kind=>kind==='fell' || kind==='notYet';
  function bossAutoInput(m){
    const a=bossAutoNow(),r=m.run,l=m.last;
    return {on:a.on,after:a.after,journey:Game.firstJourney.fieldOpen(state),
      staged:stagedRules(state) && !usesLegacy(state) && (!r || r.version>=Game.mapRules.stageVersion),
      gauge:Game.mapGauge(state),run:r?(r.stage==='boss'?'boss':'field'):null,
      last:l?{id:l.id,kind:Game.mapResult(state).kind}:null,held:bossHeld(m),answered:!!l && defeatLeft===l.id,
      visible:ready && !storageError && !restarting && !document.hidden && current()==='forest' && phonePage()==='hunt',
      window:!!(sheet || fieldBagOpen || panel || modal || menuOpen()),
      stop:!!r && (r.phase==='level' || !!Game.mapRules.discovery(r)) || !!levelChosen || levelBanking || discoveryBusy,
      saving:busy || startPending,hold:!!autoHold || !!Game.bossCrowded(state),
      key:BossAuto.key(state.hunting.id,state.hunting.serial,Game.mapStage(state)),asked:bossAsked};
  }
  // Called at the head of the auto hunt (before any entry is decided: a defeat turns the setting off before the next
  // pack can clear its result) and right after a step of a running pack has been saved (the gauge fills there).
  function bossAutoStep(){
    if(typeof state==='undefined' || !state)return false;
    const d=BossAuto.decide(bossAutoInput(Game.mapStatus(state)));
    if(d.off){
      setBossAuto(null);
      if(d.off!=='quiet')notify(BossAuto.words[d.off==='defeat'?'defeat':'off']);
      queueMicrotask(render);
      return false;
    }
    if(!d.start)return false;
    bossAsked=d.key;
    void sendBoss('stage-boss');
    return true;
  }
  // One press of the boss button under the stage rules. A stage not passed: the setting, never the fight itself.
  async function pressStageBoss(m){
    const g=Game.mapGauge(state),a=bossAutoNow();
    const what=BossAuto.press(g?.standing?'stage':'passed',a.on,bossHeld(m));
    if(what==='once'){await pressBoss('stage-boss');return;}
    if(!what || !allowed())return;
    const now=performance.now();
    if(now-bossPressAt<300)return;
    bossPressAt=now;
    if(what==='on'){
      const defeat=!m.run && m.last && defeatKind(Game.mapResult(state).kind)?m.last.id:'';
      setBossAuto(BossAuto.turnedOn(state.hunting.id,defeat));
      bossAsked='';
      // A full gauge pressed over the defeat guide: the press is the guide's answer, and the decision starts the boss.
      if(defeat && g.kills>=g.need)defeatLeft=defeat;
      if(prefs.sound)GameSound.unlock();
      GameMusic.unlock();
      if(Game.bossCrowded(state))notify('자동 도전 켬 · 장비를 정리하면 도전');
      else notify(BossAuto.words.on,'boss-auto-on');
    }else{
      setBossAuto(null);
      notify(BossAuto.words.off);
    }
    render();
  }
  // ---- LP1 character sheet (docs/level-points-design.md §6.2) ----
  // Opened from Lv (forest) or the hero line (growth). In the forest the hunt is held while the sheet stands: the
  // discovery clock keeps what it had left, and closing lets the auto hunt go on from a fresh reference time, so the
  // time the sheet was open never enters the rules' time.
  let sheetFocus=false,sheetReturn=false;
  const sheetTier=()=>{const m=Game.mapStatus(state);return m.run?m.run.tier:autoNext(m).enter?.tier ?? selection(m);};
  function openSheet(from) {
    if(sheet || !ready || storageError)return;
    const r=Game.mapStatus(state).run;
    if(from==='hunt'){
      if(r?.phase==='level' || levelChosen || levelBanking || panel)return;
      clearTimeout(approachTimer);HuntDepth.finish();
      playing=false;liveId='';generation++;
      stopDiscoveryClock();
    }
    sheet={from,chosen:null,focusPick:''};sheetFocus=true;
    render();
  }
  // A growth page tab pressed over the sheet: it goes without taking focus back to the hero line (the page renders).
  function dropSheet(){if(sheet?.from==='growth'){sheet=null;sheetFocus=false;}}
  function closeSheet() {
    if(!sheet)return;
    sheet=null;sheetReturn=true;
    render();
  }
  async function spendSheet(choice,keyboard) {
    if(!sheet || sheet.chosen || busy || !ready || storageError)return;
    const r=Game.mapStatus(state).run;
    if(sheet.from==='hunt' && r?.phase==='level')return;
    const d=HeroSheet.data(state,sheetTier()),cell=d.cells.find(c=>c.choice===choice);
    if(!cell || cell.capped || d.pending<1 || (choice==='life' && d.lifeHeld))return;
    // One press is one point; the pressed cell shows for 0.6 s and every cell waits (a burst of taps spends one).
    const mark={choice};
    sheet.chosen=mark;sheet.focusPick=keyboard?choice:'';sheetFocus=keyboard;
    levelSound('level-pick',0,choice);
    busy=true;
    try{
      if(r)await act('mapLevel',{id:r.id,elapsed:r.elapsed,choice},undefined,()=>{const now=Game.mapStatus(state).run;return sheet && now?.id===r.id && now.elapsed===r.elapsed?'mapLevel':null;});
      else await act('heroLevelPick',{choice},undefined,()=>sheet && !Game.mapStatus(state).run?'heroLevelPick':null);
    }finally{busy=false;}
    if(sheet)sheetFocus=keyboard;
    render();
    setTimeout(()=>{if(sheet?.chosen===mark){sheet.chosen=null;sheetFocus=keyboard;render();}},levelShow);
  }
  // The growth tab's sheet: the same reading over the sanctuary, its close button in the main button's place.
  function sheetView(s) {
    const d=HeroSheet.data(s,sheetTier());
    return '<section class="hero-sheet-page" data-sheet-mode><header class="hm-heading"><h2>캐릭터</h2><small>'+
      (d.run?d.run.tier+'단계 지도 진행 중 · 그 지도에 바로 반영':'공격·체력·방어에 능력 포인트 쓰기')+'</small></header>'+
      '<div class="hm-scene">'+HeroSheet.markup(d,{chosen:sheet?.chosen||null,place:'growth'})+'</div>'+
      '<footer class="hm-sheet-foot">'+sheetClose()+'</footer></section>';
  }
  // One clock owns the run: a drink waits for a step in flight, and a step waits for a drink.
  let drinking=false,drinkWaiting=false;
  async function drink() {
    const r=Game.mapStatus(state).run;
    if(!threatRun(r) || flaskState(r).state!=='ready')return;
    if(busy){drinkWaiting=!drinking;return;}
    busy=drinking=true;
    try {await act('mapHeal',{id:r.id,elapsed:r.elapsed,fixedFormation:1});}
    finally {busy=drinking=false;}
  }
  async function tick() {
    if(!playing && !busy)autoHunt();
    if(!playing ||busy)return;
    const r=Game.mapStatus(state).run;
    if(!r || r.id!==liveId){
      // The 8000ms boss hit and the 8280ms wood-sword finish can arrive together.
      // The latter's return then falls after this 450ms tick. Stop the rule clock
      // without deleting the already committed formation before it has played out.
      const last=!r && Game.mapStatus(state).last;
      const finishing=last?.id===liveId && signalMapId===liveId && frames.length>0 &&
        last.firstJourney==='boss' && last.won && signals.some(c=>c.wood && c.hit.defeated);
      pause(finishing);return;
    }
    // A discovery and a level-up (HL1) both stop the rule clock until the player chooses.
    if(Game.mapRules.discovery(r) || r.phase==='level')return;
    // A modal that stops the hunt (any but a rail detail) also redraws the scene as stopped.
    if(!allowed()){pause();render();return;}
    const token=generation,now=performance.now(),ms=Math.min(1000,Math.max(0,Math.round(now-stamp)));
    if(!ms)return;stamp=now;busy=true;
    try {
      await act('mapStep',{id:r.id,elapsed:r.elapsed,ms,fixedFormation:1},undefined,()=>allowed()&&generation===token?'mapStep':null);
      {const m=Game.mapStatus(state);if(!m.run && (r.stage==='field' || r.firstJourney==='field') && m.last?.id!==r.id)packSeam=r.id;}
      // A step the rules refuse (the gold cap) is told by its own notice; the hunt is held instead of pushing against it.
      const after=Game.mapStatus(state).run;
      if(generation===token && allowed() && after?.id===r.id && after.elapsed===r.elapsed && after.phase!=='level' && !Game.mapRules.discovery(after)){
        autoHold={kind:'gold',gold:state.gold};pause(true);render();
      }
    }
    finally {
      busy=false;
      if(drinkWaiting){drinkWaiting=false;void drink();}
      pressQueued();
      // BA1 (PD condition C2): the auto hunt's driver is not called while a pack plays, so the step that filled the
      // gauge is judged here, once it has been saved.
      if(!bossQueued && allowed())bossAutoStep();
      // The pack just ended: the next one is entered now, not on the next tick (450 ms of an empty forest otherwise).
      // The last blows stay on screen (keepHits) and play out over the new pack's approach.
      if(packSeam===r.id && !Game.mapStatus(state).run && allowed()){seamFrom=r.id;pause(true);autoHunt();}
      // The step that raised a level drew its stop while it was in flight: the stop's clock starts now.
      if(levelOpen)refreshLevelClock();
    }
  }
  setInterval(tick,450);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clearPickups();if(playing){pause();render();}}});
  window.addEventListener('pagehide',()=>{clearPickups();pause();});
  window.addEventListener('hashchange',()=>{
    // LP1: the sheet closes with the page it was opened over.
    if(sheet && (sheet.from==='growth'?current()!=='growth':current()!=='forest'||phonePage()!=='hunt')){sheet=null;sheetFocus=false;}
    if(current()!=='forest'||phonePage()!=='hunt'){
      // Leaving only holds the hunt. A refused entry is judged once more on the way back.
      clearPickups();pause();closeFieldGrowth();panel='';legacy=false;moveAsked=false;autoAttempt='';
      if(autoHold?.kind==='locked')autoHold=null;
      // DF1 (plan-defeat.md §5.5): leaving the adventure screen answers the defeat guide; the hunt goes on on the way back.
      if(typeof state!=='undefined' && state){const m=Game.mapStatus(state),l=defeatResult(state,m);if(l)defeatLeft=l.id;}
    }});
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && sheet && !modal){e.preventDefault();closeSheet();}});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !e.defaultPrevented && !modal && !panel && !sheet && !fieldBagOpen && fieldGrowthView){
      e.preventDefault();closeGrowthPanel({focus:true});
    }
    if(e.repeat && [' ','Enter'].includes(e.key) && e.target.closest('.hm-growth button'))e.preventDefault();
  });
  document.addEventListener('click',e=>{
    const bag=e.target.closest('[data-field-bag]'),close=e.target.closest('[data-field-bag-close]');
    if(!bag&&!close)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(close){closeFieldBag(true);return;}
    fieldBagOpen=!fieldBagOpen;updateFieldBag();FirstForestView.selectGuideTarget();
    if(fieldBagOpen)fieldBagReader?.querySelector('[data-field-bag-close]')?.focus({preventScroll:true});
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&fieldBagOpen){e.preventDefault();e.stopImmediatePropagation();closeFieldBag(true);}
  });
  document.addEventListener('change',e=>{
    if(!e.target.matches('[data-map-tier]'))return;
    tier=Math.min(stageLimit(Game.mapStatus(state)),Math.max(1,Math.trunc(Number(e.target.value)||1)));moveAsked=false;render();
  });
  async function settleDiscovery(run,choice,focusResult=false,autoGuard=null) {
    const find=Game.mapRules.discovery(run);
    if(!find||discoveryBusy||!discoveryVisible(find.kind,find.selected))return;
    const selecting=Number.isInteger(choice);
    if(selecting && (find.selected!==null || choice<0 || choice>2))return;
    if(choice==='continue' && find.selected===null)return;
    if(choice==='pass' && find.selected!==null)return;
    discoveryBusy=true;
    if(selecting)openingDiscovery={id:run.id,kind:find.kind,until:performance.now()+650};
    try{
      await act('mapEvent',{id:run.id,event:find.kind,choice,fixedFormation:1},undefined,autoGuard&&(()=>autoGuard()?'mapEvent':null));
      const next=Game.mapStatus(state).run;
      if(next?.id!==run.id||!allowed()||fieldBagOpen)return;
      const revealed=Game.mapRules.discovery(next);
      if(selecting && revealed?.selected===choice){
        if(focusResult)document.querySelector('#hm-discovery-title')?.focus({preventScroll:true});
        if(autoGuard && discoveryAnnouncement){
          const prize=revealed.options[choice];
          const text=[(find.kind==='food'?'보급':'상자')+' 자동 획득',prize.tier+'등급',fmt(prize.gold)+' G',
            prize.healed>0?'체력 '+fmt(prize.healed)+' 회복':''].filter(Boolean).join(' · ');
          discoveryAnnouncement.textContent=text;
        }
      }else if(!selecting && !next.event){
        openingDiscovery=null;
        play(run.id);
        render();
      }else if(autoGuard?.()){
        // A refused reward (the gold cap) leaves a manual choice instead of retrying at zero.
        autoHold={kind:'gold',gold:state.gold};
        pause(true);
        render();
      }
    }finally{
      discoveryBusy=false;
      refreshDiscoveryClock();
    }
  }
  document.addEventListener('click',async e=>{
    const button=e.target.closest('[data-map-action]');
    const action=button?.dataset.mapAction;
    if(!action || !ready || storageError)return;
    if(action.startsWith('growth-')){pressFieldGrowth(button,action);return;}
    const m=Game.mapStatus(state),r=m.run;
    if(/^boss-[0-3]$/.test(action) && !r && Game.blades.state(state).cleared>=60){
      await act('bladeMaster',Number(action.slice(-1)));HuntWatch.selectMaster();legacy=true;panel='';render();return;
    }
    switch(action){
      case 'first-boss':await pressBoss(action);return;
      case 'stage-boss':await pressStageBoss(m);return;
      case 'maps': legacy=false;panel='';render();return;
      case 'legacy': if(!r && Game.blades.state(state).cleared>=60){panel='boss';render();}return;
      case 'loot':fieldBagOpen=true;updateFieldBag();FirstForestView.selectGuideTarget();return;
      case 'heal':await drink();return;
      case 'effects':
        // Pressed in the menu: a map that ended while the menu stood open has no sheet to show.
        if(!effectsShown(state))return;
        if(!Game.mapRules.discovery(r))pause();
        panel=action;effectsFocus='open';render();return;
      case 'select':
        pause();panel=action;moveAsked=false;pickMode=huntPref().mode;
        // The sheet opens on the stage being hunted (or about to be), not on the last result's default.
        selectedResultId=m.last?.id || '';
        tier=r?r.tier:autoNext(m).enter?.tier ?? selection(m);
        render();return;
      case 'stage-sheet':
        if(button.getAttribute('aria-disabled')==='true'){notify(stageLockWhy);return;}
        if(!stagedRules(state))return;
        pause();panel='stage';stagePick=Game.mapStage(state);stageMore=false;stageScroll=true;stageFocus='';
        render();return;
      case 'essence-source':{
        const kind=button.dataset.essenceKind;
        if(panel!=='stage' || busy || startPending || stageFighting(r) ||
            !Game.essence.sources(state).some(source=>source.id===kind))return;
        await act('essenceSource',{kind});
        if(Game.essence.status(state).source===kind){panel='';render();}
        return;
      }
      case 'stage-pick':{
        const n=Number(button.dataset.stage);
        if(panel!=='stage' || !Number.isInteger(n))return;
        stagePick=n;stageFocus='[data-map-action=stage-pick][data-stage="'+n+'"]';render();return;
      }
      case 'stage-more':if(panel==='stage'){stageMore=!stageMore;stageFocus='[data-map-action=stage-more]';render();}return;
      case 'stage-move':{
        if(panel!=='stage' || startPending || busy || stageFighting(r))return;
        const stage=stagePick;
        if(stage===Game.mapStage(state))return;
        if(prefs.sound)GameSound.unlock();
        autoHold=null;dropAutoWait();
        await act('mapStage',{stage,id:r?.id??null});
        if(Game.mapStage(state)===stage){panel='';stagePick=0;closeFieldGrowth();}
        render();return;
      }
      case 'close':if(moveAsked){moveAsked=false;render();return;}if(panel==='effects')effectsFocus='menu';panel='';render();return;
      case 'auto-mode':if(AutoHunt.modes.includes(button.dataset.mode)){pickMode=button.dataset.mode;moveAsked=false;render();}return;
      case 'up':case 'down':tier=Math.min(stageLimit(m),Math.max(1,tier+(action==='up'?1:-1)));moveAsked=false;render();return;
      // The sheet's `이동`: the way and the stage become the setting. The same stage only closes the sheet; another one
      // leaves the running map (a retreat: no penalty, the loot stays) after one more press, and enters at once.
      case 'auto-move':{
        if(startPending || busy)return;
        const stage=selection(m),chosen={mode:pickMode,tier:stage};
        if(r && r.tier!==stage && !moveAsked){moveAsked=true;render();return;}
        setHuntPref(chosen);autoBefore=null;autoHold=null;dropAutoWait();moveAsked=false;panel='';
        if(r && r.tier===stage){render();return;}
        if(prefs.sound)GameSound.unlock();
        if(r){
          autoMoving=true;
          try{await act('mapRetreat',{id:r.id,fixedFormation:1});}finally{autoMoving=false;}
          if(Game.mapStatus(state).run){render();return;}
        }
        await enter(stage);
        return;
      }
      // OB1-B §7.2: before the first clear the sheet offers the rally (the third boss alone) and stage 1 from the start.
      case 'auto-rally':case 'auto-restart':
        if(r || startPending || (action==='auto-rally' && !rallyReady(state,m)))return;
        autoBefore=null;autoHold=null;dropAutoWait();panel='';
        await enter(1,action==='auto-rally'?{rally:1}:{});
        return;
      // The defeat's `다시 도전`: the way of hunting goes back to what it was; the plan decides the entry (PD condition 2).
      case 'auto-retry':
        if(r || startPending || !autoBefore || autoBefore.id!==m.last?.id)return;
        setHuntPref(autoBefore.pref);autoBefore=null;autoHold=null;dropAutoWait();
        if(prefs.sound)GameSound.unlock();
        GameMusic.unlock();
        render();return;
      // DF1 (plan-defeat.md §5.5): `사냥 계속` enters the stage's next pack at once; that entry clears the result.
      case 'defeat-continue':{
        if(!defeatResult(state,m) || r || startPending)return;
        if(prefs.sound)GameSound.unlock();
        GameMusic.unlock();
        defeatContinue();return;
      }
      case 'defeat-enhance':{
        if(!defeatResult(state,m) || r || startPending)return;
        if(prefs.sound)GameSound.unlock();
        GameMusic.unlock();
        openGrowthPanel({mode:'gear',slot:button.dataset.gear});return;
      }
      case 'level-pick':await chooseLevel(button.dataset.levelPick);return;
      case 'level-later':await bankLevel();return;
      case 'hero-sheet':if(button.getAttribute('aria-disabled')!=='true')openSheet(current()==='growth'?'growth':'hunt');return;
      case 'sheet-close':closeSheet();return;
      case 'sheet-pick':if(button.getAttribute('aria-disabled')!=='true')await spendSheet(button.dataset.sheetPick,e.detail===0);return;
      case 'discover':await settleDiscovery(r,Number(button.dataset.discoverySlot),e.detail===0);return;
      case 'continue':await settleDiscovery(r,'continue');return;
      case 'pass':
        if(Game.mapRules.discovery(r)){await settleDiscovery(r,'pass');return;}
        // The older map rules use their original take/pass step.
        if(r?.event)await act('mapEvent',{id:r.id,event:r.event,choice:action,fixedFormation:1});
        return;
      case 'take':if(r?.event)await act('mapEvent',{id:r.id,event:r.event,choice:action,fixedFormation:1});return;
    }
  });
  // RL2: ui.js tells every modal change, so a detail left even for a moment no longer keeps the hunt going.
  const railDetail=key=>RecentLoot.exempt(railGuard,key);
  // The map has ended, its result stands and its loot has landed (story-view's result place). The rest before the
  // next entry runs behind it; a window opened then holds the rest (allowed()).
  function resultSettled(){
    const m=Game.mapStatus(state);
    return !legacy && !panel && !startPending && !m.run && !!m.last && !drops.length && !frames.length &&
      !levelChosen && !sheet && !fieldBagOpen;
  }
  return {get resultSettled(){return resultSettled();},get fieldGrowthOpen(){return !!fieldGrowthView;},
    // GT1 (docs/growth-tab/handoff-view.md): open — the panel is drawn now; held — it is wanted open but a window covers it.
    get growthPanel(){return {open:!!fieldGrowthView && growthShown(),held:!!fieldGrowthView,mode:(fieldGrowthView ?? growthMemory).mode,slot:(fieldGrowthView ?? growthMemory).slot,
      // The guide's other-gear offer it was opened for (the guide's hand stays on it: first-forest-view.js).
      otherGear:fieldGrowthView?.otherGear || ''};},
    openGrowthPanel,closeGrowthPanel,openGrowthRecords,fieldGrowthSaved,
    railDetail,view,beforeRender,afterRender,refreshDiscoveryClock,refreshFieldBag:updateFieldBag,placeFieldBag(){const root=document.querySelector('.hunt-map');if(root&&root.contains(fieldBagDock))placeFieldBag(root,false);},fieldBagHosts,pickupSlot,receiveLoot,receiveHits,receiveHeals,receiveLevel,menuLink,usesLegacy,sheetView,sheetTier,dropSheet,get sheetOpen(){return sheet?.from||'';},legacyLink,pause,get active(){return playing;}};
})();
