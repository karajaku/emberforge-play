"use strict";

const FirstForestView = (() => {
  const states = new WeakMap();
  const base = "assets/first-forest/";
  const art = {
    forest:"assets/hunt/moss-march-far.webp", ground:"assets/hunt/moss-march-ground.webp",
    boar:base+"boar.png", boarWalk:base+"moss-boar-walk.png", elder:"assets/hunt/boss-elder.webp", coin:base+"coin.png",
    swordIcon:base+"sword-icon.png", guardSymbol:base+"guard-symbol.png",
    anvil:base+"anvil.png", mapicon:base+"mapicon.png", crystal:base+"crystal.png",
    woodSword:base+"wood-sword.png", woodArmor:base+"wood-armor.png",
    stoneHammer:base+"stone-hammer.png", healthSymbol:base+"health-symbol.png",
    woodMaterial:"assets/hud/wood.webp", hammer:"assets/hammer.png",
    workshop:"assets/hud/workshop.webp", trainingHall:"assets/hud/armory.webp",
    foregroundHammer:"assets/fp-hammer.webp",
  };
  const names={woodSword:"나무검",woodArmor:"나무갑옷"};
  const navs=[["forge","대장간","anvil",5,65],["gear","장비함","guardSymbol",77,65],
    ["forest","사냥","swordIcon",150,75],["training","훈련소","hammer",241,72]];
  const rewards=["","보상 받기 · 골드 30","골드 20 · 나무검 1","보상 받기 · 골드 10","골드 20 · 나무갑옷 1","보상 받기 · 골드 30"];
  function node(kind,id,x,y,w,h,props={}){return {kind,id,x,y,w,h,...props};}
  function text(id,x,y,w,h,label,size=14,color="#fff1d7",align="center"){return node("text",id,x,y,w,h,{label,size,color,align});}
  function picture(id,x,y,w,h,asset){return node("image",id,x,y,w,h,{asset});}
  function wash(id,x,y,w,h,fill,opacity=1){return node("wash",id,x,y,w,h,{fill,opacity});}
  function button(id,x,y,w,h,label,icon,action,value,props={}){
    return node("button",id,x,y,w,h,{label,icon,action,value,size:14,fill:"#282d2c",...props});
  }
  function bar(id,x,y,w,now,max){return node("bar",id,x,y,w,7,{fraction:Math.max(0,Math.min(1,now/(max||1)))});}
  function hud(v) {
    const out=[picture("goldIcon",8,9,27,27,"coin"),text("gold",39,7,62,29,v.gold,15,"#ffe29a","left")];
    if(v.screen==="forest")out.push(text("zone",193,8,117,27,"이끼숲 초입",13,"#d6e2d1","right"));
    else out.push(text("sectionName",97,7,126,33,v.screen==="gear"?"장비함":"대장간",21));
    const x=v.screen==="forest"?116:267;
    out.push(button("sound",x,0,44,44,v.sound?"소리 켬":"소리 끔","","sound",null,{size:10}));
    return out;
  }
  function facesRight(mob) {return mob.x>132+(mob.id%5)*14;}
  // The approved 90×160 wood sword sits inside this contain box; use the actual ink for contact.
  const swordBox=[216,306,83,191];
  function boarBox(x,y) {
    const size=y<230?39:y<270?47:55,w=size*.64*108/75,h=w*84/112;
    return [x-w/2,FirstForest.fieldY(y)-h,w,h];
  }
  function field(v, combat, waitingForContact) {
    const out=[picture("forest",0,0,320,568,"forest"),picture("ground",0,0,320,568,"ground"),...hud(v),
      node("stage","stage",63,66,137,27,{label:"스테이지 1-1",icon:"mapicon",fill:"#73241e",size:12}),
      node("boss","boss",181,54,55,48,{label:v.boss?"전투 중":v.wins?"토벌 완료":v.canBoss?"보스 도전":"잠김",
        icon:"elder",action:v.canBoss?"boss":null,fill:v.boss||v.canBoss?"#76231c":"#44473e",size:10})];
    if(v.boss || combat?.kind==="boss"&&combat.hits.some(h=>h.killed)) {
      const max=v.boss?.maxHp||combat.bossMax;
      const hp=Math.min(max,(v.boss?.hp||0)+(waitingForContact?combat.damage:0));
      out.push(text("enemyName",25,136,270,29,"고목왕  "+hp+" / "+max,16),
        bar("enemyHp",96,169,128,hp,max),picture("enemy",97,194,125,146,"elder"));
    } else {
      for(let i=0;i<8;i++)out.push(wash("gauge-"+i,79+i*20,110,17,6,i<v.gauge?"#edc469":"#3a4a40"));
      const gate=v.wins?"첫 토벌 완료 · 재도전은 9번 이후":v.canBoss?"8/8 · 3번 수령 · 보스 도전 가능":
        v.step>=4?"가이드 수령 완료 · 처치 "+v.gauge+"/8":(v.gauge===8?"8/8":"일반 적 "+v.gauge+"/8")+" · 3번 카드 수령 필요";
      out.push(text("gateReason",12,121,296,26,gate,13,v.canBoss?"#ffe399":"#eee4cb"),
        text("enemyName",40,160,240,21,"이끼등 멧돼지 무리",14));
      if(combat&&!waitingForContact&&combat.kind!=="boss"){
        const top=FirstForest.fieldY(combat.y-combat.h/2),bottom=FirstForest.fieldY(combat.y+combat.h/2);
        out.push(node("outline","area-"+combat.kind+"-"+combat.serial,combat.x-combat.w/2,top,combat.w,bottom-top));
      }
      for(const m of [...v.mobs].sort((a,b)=>a.y-b.y)){
        out.push({...picture("mob-"+m.id,...boarBox(m.x,m.y),"boar"),mob:m});
        const previousDamage=waitingForContact?combat.hits.find(hit=>hit.id===m.id)?.damage||0:0;
        const hp=Math.min(m.maxHp,m.hp+previousDamage);
        if(hp<m.maxHp)out.push(bar("mobHp-"+m.id,m.x-17,FirstForest.fieldY(m.y)+3,34,hp,m.maxHp));
      }
    }
    if(waitingForContact&&combat.kind!=="boss"){
      for(const hit of combat.hits)if(hit.killed)out.push({...picture("contactTarget-"+hit.id,...boarBox(hit.x,hit.y),"boar"),faceRight:facesRight(hit)});
    }
    if(combat&&!waitingForContact){
      if(combat.kind==="boss"){
        for(const hit of combat.hits)out.push(text("hit-"+combat.serial,206,215,72,30,"−"+hit.damage,19,"#ffe2a2"));
        if(combat.received)out.push(text("received-"+combat.serial,97,431,47,22,"−"+combat.received,16,"#ff9a87"));
      }else{
        for(const hit of combat.hits){
          if(hit.killed)out.push({...picture("fall-"+combat.serial+"-"+hit.id,...boarBox(hit.x,hit.y),"boar"),faceRight:facesRight(hit)});
          out.push(text("damage-"+combat.serial+"-"+hit.id,hit.x-23,FirstForest.fieldY(hit.y)-46,46,22,"−"+hit.damage,15,"#ffe483"));
        }
        if(combat.loot)out.push(text("loot",13,349,155,24,"처치 "+combat.hits.filter(h=>h.killed).length+" · 골드 +"+combat.loot,13,"#ffe599","left"));
      }
    }
    const playerHp=waitingForContact?combat.playerHpBefore:v.hp;
    out.push(text("myName",12,432,190,20,"견습 대장장이",12,"#fff1d7","left"),bar("myHp",12,455,78,playerHp,v.maxHp),
      text("fieldAttack",12,466,193,23,(v.worn.weapon?"나무검":"맨손")+" · 공격 "+v.attack,13,"#ffe4a8","left"));
    if(v.worn.weapon)out.push(picture("blade",...swordBox,"woodSword"));
    return out;
  }

  function gear(v) {
    const key=v.selected,weapon=key==="woodSword",item=v.items[key],worn=v.worn[weapon?"weapon":"armor"]===key;
    const out=[picture("gearBg",0,0,320,568,"trainingHall"),wash("gearShade",0,0,320,510,"#0a1419",.61),...hud(v)];
    const attack=v.attack;
    out.push(text("totalPower",45,43,230,27,"현재 공격 "+attack+(weapon&&item&&!worn?" → 14":""),15,"#ffdd8c"));
    for(const [slot,label,x] of [["woodSword","무기",166],["woodArmor","갑옷",242]])out.push(button("slot-"+(slot==="woodSword"?"weapon":"armor"),x,91,71,44,label,"","select",slot,{pressed:key===slot,fill:key===slot?"#7c602d":"#28302b"}));
    if(!item){
      out.push(text("emptySlot",16,217,288,42,(weapon?"무기":"갑옷")+" 칸이 비어 있습니다",19),
        text("emptyGuide",12,267,296,66,weapon?"일반 적 3마리를 처치하고 2번 카드에서 나무검을 받으세요.":"첫 보스 승리 후 4번 카드에서 나무갑옷을 받으세요.",14,"#ffdda1"));
      return out;
    }
    out.push(button("item-"+key,113,160,94,124,"","","select",key,{fill:"#74582a",access:names[key]+" 선택"}),picture("itemArt",124,163,72,73,key),
      text("itemName",114,237,92,22,names[key],14,"#ffe8ba"),text("itemWorn",114,258,92,21,(worn?"착용 ":"")+"☆0",12,worn?"#bedfb0":"#ead1a9"),
      text("gearIdentity",8,290,304,32,names[key]+" · "+(worn?"착용 중":"미착용"),18),
      text("gearValue",6,323,308,24,weapon?"장착 시 내 공격 "+attack+" → "+14:
        "흉갑 · 강화 +"+item.level,13,"#ffe5ae"),
      text("gearCopies",6,349,308,24,"☆0   ·   본체 1   ·   동일 여분 0",14),
      button("equip",96,443,128,51,worn?"착용 중":"장착","",worn?null:"equip",key,{fill:worn?"#304037":"#745c35"}));
    return out;
  }
  function forge(v,hammerFx){
    const out=[picture("workshop",0,0,320,568,"workshop"),...hud(v)];
    if(!v.worn.armor){
      out.push(text("emptyBench",26,207,268,37,"작업대가 비어 있습니다",20),
        text("gearName",17,258,286,63,v.items.woodArmor?"장비함에서 나무갑옷을 착용하세요":"첫 보스 승리 후 4번 카드에서 나무갑옷을 받으세요",15,"#ffe2a4"),
        button("benchGear",91,435,138,54,"장비함 열기","guardSymbol","menu","gear"));return out;
    }
    const level=v.items.woodArmor.level;
    out.push(picture("armor",82,151,156,147,"woodArmor"),text("gearName",25,308,270,35,"나무갑옷 +"+level,21),
      text("materialCount",20,348,280,29,"흉갑 재료 "+v.materials+"개 보유 · 강화에 1개 사용",14,"#ffe6a2"),
      button("hammer",106,441,110,55,level?"강화 완료":"강화","hammer",!level&&v.materials?"enhance":null,"woodArmor",{size:17}));
    if(hammerFx)out.push(picture("strikeHammer",147,175,146,166,"foregroundHammer"));
    return out;
  }
  function guide(v,forest){
    const y=forest?381:91;
    if(v.done)return text("guideComplete",8,y,151,44,"가이드 5개 완료",14,"#ffdc89","left");
    return node(v.claimable?"questDone":"quest","quest",8,y,151,44,{label:v.step+". "+v.title,extra:v.claimable?rewards[v.step]:v.dialogue+"  "+v.count+"/"+v.goal,
      icon:v.step===2||v.step===4?"woodMaterial":"coin",size:12,action:v.claimable?"claim":null,value:v.step,fill:v.claimable?"#806625":"#32231c"});
  }
  function aids(v,nodes){
    if(!v.guideTarget||v.done)return [];
    const ids={gear:nodes.some(n=>n.id==="benchGear")?"benchGear":"tab-gear",forge:"tab-forge",forest:"tab-forest",boss:"boss",claim:"quest",equip:"equip",enhance:"hammer","slot-weapon":"slot-weapon","slot-armor":"slot-armor"};
    const t=nodes.find(n=>n.id===ids[v.guideTarget]&&n.action);
    if(!t)return [];
    let x=t.x+t.w/2,y=t.y+t.h/2,bubble=null;
    const hint=(bx,by,bw,bh,label,dock)=>node("bubble","bubble",bx,by,bw,bh,{label,dock,size:12});
    if(t.id==="boss"){x=208;y=70;}
    else if(t.id==="quest"){x=30;y=t.y+18;bubble=hint(8,t.y-37,151,33,v.guideHint,22/151);}
    else if(t.id.startsWith("tab-")){y=t.y+16;const bx=Math.min(168,Math.max(5,x-70));bubble=hint(bx,492,147,22,v.guideHint,(x-bx)/147);}
    else if(t.id.startsWith("slot-")){x=t.x+13;y=t.y+11;bubble=hint(t.x-7,57,89,26,t.id==="slot-armor"?"갑옷을 열어요":"무기를 열어요",.26);}
    else if(t.id==="equip"){x=t.x+5;y=t.y+3;}
    else{x=t.x+22;y=t.y+t.h*.48;const bx=Math.max(6,Math.min(168,x-67));bubble=hint(bx,t.y-49,146,37,v.guideHint,(x-bx)/146);}
    return [...(bubble&&bubble.label?[bubble]:[]),node("halo","halo",x-21,y-21,42,42),node("pointer","pointer",x-8,y-2,32,34)];
  }
  function notice(v){
    const n=v.notice,item=n.items?.[0],out=[wash("noticeVeil",0,0,320,568,item?"#0c141d":"#070d17",item ? .85 : .82)];
    if(item){
      out.push(wash("noticeBand",0,104,320,280,"#182138",.95),text("noticeTitle",7,123,306,42,n.title,23,"#ffe093"),
        picture("grant-"+item.id,129,184,62,79,item.id),text("grantName",111,266,98,33,names[item.id]+" ×"+item.count,14,"#ffebbe"),
        text("noticeBody",14,318,292,61,n.body,14));
    }else{
      out.push(wash("noticeBand",0,177,320,198,"#19213b",.94),picture("noticeIcon",129,196,62,62,n.icon),
        text("noticeTitle",16,263,288,40,n.title,22,"#ffda82"),text("noticeBody",22,308,276,54,n.body,14));
    }
    out.push(button("noticeClose",100,413,120,46,"확인","","noticeClose",n.id,{size:15}));return out;
  }
  function putText(el,value){const next=String(value??"");if(el.textContent!==next)el.textContent=next;}
  function sprite(parent,key){
    const img=document.createElement("img");img.alt="";img.draggable=false;img.src=art[key];parent.append(img);return img;
  }
  const knownClasses={quest:"ff-card",boss:"ff-boss-button",enemy:"ff-boss",blade:"ff-held",pointer:"ff-pointer",hammer:"ff-use",noticeClose:"ff-confirm"};
  function element(n){
    const control=n.kind==="button"||n.kind==="boss"||n.kind==="questDone";
    const el=document.createElement(control?"button":"div");
    if(control)el.type="button";
    el.dataset.node=n.id;
    if(n.id==="noticeTitle")el.id="ff-notice-title";
    if(n.id==="noticeBody")el.id="ff-notice-body";
    el.className="ff-node ff-"+n.kind+" "+(knownClasses[n.id]||"");
    if(n.id.startsWith("received-"))el.classList.add("ff-received");
    if(n.id.startsWith("hit-")||n.id.startsWith("damage-"))el.classList.add("ff-hit");
    if(n.id.startsWith("fall-"))el.classList.add("ff-fallen");
    if(n.kind==="stage"){sprite(el,n.icon);el.append(document.createElement("b"));}
    else if(n.kind==="boss"){const dot=document.createElement("div");dot.className="ff-dot";sprite(dot,n.icon);el.append(dot,document.createElement("span"));}
    else if(n.kind==="quest"||n.kind==="questDone"){
      const medal=document.createElement("div"),copy=document.createElement("div");
      medal.className="ff-medal";copy.className="ff-copy";sprite(medal,n.icon);copy.append(document.createElement("b"),document.createElement("small"));el.append(medal,copy);
    }else if(n.kind==="bar")el.append(document.createElement("i"));
    else if(n.kind==="button"){if(n.icon)sprite(el,n.icon);el.append(document.createElement("span"));}
    else if(n.kind==="pointer"){el.textContent="👆";el.setAttribute("aria-hidden","true");}
    if(["wash","halo","image","outline"].includes(n.kind)&&!n.access)el.setAttribute("aria-hidden","true");
    return el;
  }
  function paintNode(el,n){
    const style=el.style;
    style.left=n.x+"px";style.top=n.y+"px";style.width=n.w+"px";style.height=n.h+"px";
    if(n.fill)style.backgroundColor=n.fill;
    if(n.size)style.fontSize=n.size+"px";
    if(n.color)style.color=n.color;
    if(n.opacity!=null)style.opacity=n.opacity;
    if(n.kind==="text"){
      style.justifyContent=n.align==="left"?"flex-start":n.align==="right"?"flex-end":"center";style.textAlign=n.align;putText(el,n.label);
    }else if(n.kind==="image"&&!n.mob){style.backgroundImage='url("'+art[n.asset]+'")';}
    else if(n.kind==="bar")el.firstChild.style.width=n.fraction*100+"%";
    else if(n.kind==="stage"||n.kind==="boss"||n.kind==="button"){
      putText(el.lastChild,n.label);
      if(n.kind==="boss"){el.firstChild.style.backgroundColor=n.fill;style.backgroundColor="transparent";}
      if(n.kind==="button")style.backgroundImage='linear-gradient('+n.fill+'d4,'+n.fill+'d4),url("assets/hud/iron.webp")';
    }else if(n.kind==="quest"||n.kind==="questDone"){
      const copy=el.lastChild;putText(copy.firstChild,n.label);putText(copy.lastChild,n.extra);
    }else if(n.kind==="bubble"){putText(el,n.label);style.setProperty("--tail",n.dock*100+"%");}
    if(el.tagName==="BUTTON"){
      el.disabled=!n.action;
      if(n.action)el.dataset.ffAct=n.action;else delete el.dataset.ffAct;
      if(n.value!=null)el.dataset.ffValue=n.value;else delete el.dataset.ffValue;
      if(n.pressed!=null)el.setAttribute("aria-pressed",String(n.pressed));
      el.setAttribute("aria-label",n.access||[n.label,n.extra].filter(Boolean).join(" · ")||n.id);
    }
  }
  function layer(container,nodes,ui){
    const old=new Map([...container.children].map(el=>[el.dataset.node,el]));
    let previous=null;
    for(const n of nodes){
      const signature=n.kind+"|"+(n.icon||"");let el=old.get(n.id);
      const reused=el?.dataset.kind===signature;
      if(!reused){el?.remove();el=element(n);el.dataset.kind=signature;}
      old.delete(n.id);
      if((previous?previous.nextElementSibling:container.firstElementChild)!==el)container.insertBefore(el,previous?previous.nextElementSibling:container.firstElementChild);
      previous=el;paintNode(el,n);
      if(n.mob)ui.walkers.push({mob:n.mob,el});
      if(n.faceRight)el.style.scale="-1 1";
    }
    for(const left of old.values())left.remove();
  }
  // Render from the combat clock. Painting a menu or reloading a save must not start a new walk.
  function drawMarch(ui,now){
    const v=ui.vm;
    if(document.hidden||ui.root.hidden||ui.screen!=="forest"||v.boss)return;
    const windowMs=v.marchWindow||0;
    const elapsed=Math.min(windowMs,Math.max(0,now-(v.marchAt||0)));
    let keepWalking=false;
    for(const {mob,el} of ui.walkers){
      const pose=FirstForest.walkPose(mob,elapsed);
      const remaining=Math.max(0,(mob.approachLeft||0)-elapsed);
      const moving=remaining>0, direction=facesRight(mob)?-1:1;
      const frame=pose.walking&&v.motion?((Math.floor(-remaining/150)+mob.id)%4+4)%4:0;
      const asset=moving?"boarWalk":"boar";
      if(el.dataset.pose!==asset){
        el.dataset.pose=asset;el.classList.toggle("ff-walking",moving);
        el.style.backgroundImage='url("'+art[asset]+'")';
      }
      el.style.backgroundPosition=moving?(frame*100/3)+"% bottom":"center bottom";
      el.style.transform="translate("+ (pose.x-mob.x)+"px,"+(pose.y-FirstForest.fieldY(mob.y))+"px) scale("+direction*pose.scale+","+pose.scale+")";
      el.style.zIndex=String(Math.round(pose.y*10));
      if(moving&&elapsed<windowMs)keepWalking=true;
    }
    if(keepWalking)ui.marchFrame=requestAnimationFrame(t=>drawMarch(ui,t));
  }

  function swingWoodSword(ui, strike) {
    const blade=ui.scene.querySelector('[data-node="blade"]');
    const [x,y,w,h]=swordBox,scale=w/90,padY=(h-160*scale)/2;
    const pivot=[75*scale,padY+139*scale],grip=[x+pivot[0],y+pivot[1]];
    const tip=[(8-75)*scale,(4-139)*scale];
    const body=boarBox(strike.x,strike.y);
    const target=strike.kind==="boss"?[160,265]:[strike.x,body[1]+body[3]*.54];
    blade.style.transformOrigin=pivot[0]+"px "+pivot[1]+"px";
    const frames=HuntFP.aimedSwing({grip,tip,target,rotation:-8,scale:1.1});
    ui.swing=blade.animate(frames,{duration:HuntFP.swingDuration});
    ui.contactTimer=setTimeout(()=>{
      ui.pendingContact=false;
      if(ui.root.hidden||document.hidden)return;
      render(ui.root,ui.vm,ui.send);
      for(const hit of strike.hits){
        const id=strike.kind==="boss"?"enemy":hit.killed?"fall-"+strike.serial+"-"+hit.id:"mob-"+hit.id;
        const actor=ui.scene.querySelector('[data-node="'+id+'"]');
        actor?.animate([{filter:"brightness(1.65)"},{filter:"brightness(1)"}],{duration:125});
      }
    },HuntFP.swingDuration*HuntFP.swingContact);
  }
  function init(root){
    root.innerHTML='<div class="ff-frame"><section class="ff-scene" aria-label="첫 이끼숲 여정"></section><section class="ff-overlay" role="dialog" aria-modal="true" aria-labelledby="ff-notice-title" aria-describedby="ff-notice-body" hidden></section></div><div class="ff-announcement" aria-live="polite"></div>';
    const ui={root,frame:root.querySelector(".ff-frame"),scene:root.querySelector(".ff-scene"),overlay:root.querySelector(".ff-overlay"),announcement:root.querySelector(".ff-announcement"),
      screen:null,serial:null,combat:null,notice:null,level:null,hammerFx:false,lastAcknowledgement:-Infinity,pressed:null};
    function scale(){
      const size=Math.min(1.12,root.clientWidth/320,root.clientHeight/568);
      if(size>0)ui.frame.style.setProperty("--ff-scale",size);
    }
    scale();ui.resize=new ResizeObserver(scale);ui.resize.observe(root);
    const receipt=b=>b&&["claim","noticeClose"].includes(b.dataset.ffAct);
    const buttonFor=e=>e.target.closest("button[data-ff-act]");
    root.addEventListener("pointerdown",e=>{const b=buttonFor(e);ui.pressed=receipt(b)?[b.dataset.ffAct,b.dataset.ffValue]:null;});
    root.addEventListener("keydown",e=>{
      if(e.key==="Tab"&&ui.vm.notice){e.preventDefault();ui.overlay.querySelector("button")?.focus();return;}
      if(e.key!=="Enter"&&e.key!==" ")return;
      const b=buttonFor(e);
      if(receipt(b)){if(e.repeat)e.preventDefault();else ui.pressed=[b.dataset.ffAct,b.dataset.ffValue];}
    });
    root.addEventListener("click",e=>{
      const b=buttonFor(e);if(!b||b.disabled||!root.contains(b))return;
      const key=b.dataset.ffAct,val=b.dataset.ffValue;
      if(receipt(b)){
        const origin=ui.pressed;ui.pressed=null;
        if(origin&&(origin[0]!==key||origin[1]!==val))return;
        if(ui.lastReceipt===key&&(e.detail>1||performance.now()-ui.lastAcknowledgement<330))return;
        ui.lastReceipt=key;
        ui.lastAcknowledgement=performance.now();
      }else {ui.lastReceipt=null;ui.lastAcknowledgement=-Infinity;}
      ui.send(key,key==="claim"?Number(val):val);
    });
    states.set(root,ui);return ui;
  }
  function render(root,v,send){
    const ui=states.get(root)||init(root),entering=ui.screen!==v.screen,noticeId=v.notice?.id||null;
    const fading=v.strike&&v.strike.serial!==ui.serial&&ui.screen!==null&&!entering&&!document.hidden&&!root.hidden;
    // A new victory receipt can share the last confirmed blow. Keep input locked until the sword returns.
    const canMove=v.screen==="forest"&&v.motion&&v.worn.weapon==="woodSword"&&!document.hidden&&!root.hidden;
    const finishing=fading&&canMove&&!ui.notice&&noticeId==="victory"&&v.strike.kind==="boss"&&v.strike.hits.some(hit=>hit.killed);
    if(!canMove||entering||!v.strike||noticeId!=="victory")ui.holdVictory=false;
    if(finishing){
      ui.holdVictory=true;
      clearTimeout(ui.victoryTimer);
      ui.victoryTimer=setTimeout(()=>{ui.holdVictory=false;if(!root.hidden)render(root,ui.vm,ui.send);},HuntFP.swingDuration);
    }
    const showNotice=v.notice&&!ui.holdVictory;
    const swingNow=fading&&canMove&&!showNotice&&v.strike.hits.length&&(v.strike.kind==="sword"||v.strike.kind==="boss");
    if(fading||!canMove||showNotice||!v.strike){
      ui.swing?.cancel();ui.swing=null;clearTimeout(ui.contactTimer);ui.pendingContact=false;
    }
    const playerHpBefore=ui.vm?.hp??v.hp;
    ui.vm=v;ui.send=send;
    if(fading){
      ui.pendingContact=!!swingNow;
      ui.combat={...v.strike,bossMax:v.boss?.maxHp||ui.bossMax||80,playerHpBefore};
      clearTimeout(ui.fxTimer);
      ui.fxTimer=setTimeout(()=>{ui.combat=null;if(!root.hidden)render(root,ui.vm,ui.send);},720);
    }
    if(entering||document.hidden||!v.strike)ui.combat=null;
    ui.serial=v.strike?.serial??null;
    if(v.boss)ui.bossMax=v.boss.maxHp;
    const level=v.items.woodArmor?.level??0;
    if(!entering&&v.screen==="forge"&&ui.level!==null&&level>ui.level&&v.motion&&!document.hidden){
      ui.hammerFx=true;clearTimeout(ui.hammerTimer);
      ui.hammerTimer=setTimeout(()=>{ui.hammerFx=false;if(!root.hidden)render(root,ui.vm,ui.send);},400);
    }else if(entering)ui.hammerFx=false;
    ui.level=level;ui.screen=v.screen;ui.frame.dataset.motion=String(!!v.motion);
    const forest=v.screen==="forest";
    const scene=forest?field(v,ui.combat,ui.pendingContact):v.screen==="gear"?gear(v):forge(v,ui.hammerFx);
    scene.push(guide(v,forest),wash("navBand",0,512,320,56,"#121c27",.95));
    for(const [key,label,icon,x,w] of navs)if(key==="forest"||v.menus[key])scene.push(button("tab-"+key,x,516,w,47,label,icon,"menu",key,{size:12,pressed:v.screen===key,fill:v.screen===key?"#765b30":"#1a2830"}));
    const sound=scene.find(n=>n.id==="sound");sound.pressed=v.sound;
    if(!v.notice)scene.push(...aids(v,scene));
    if(ui.marchFrame)cancelAnimationFrame(ui.marchFrame);
    ui.walkers=[];
    ui.scene.dataset.scene=v.screen;
    layer(ui.scene,scene,ui);
    if(forest)drawMarch(ui,performance.now());
    if(swingNow)swingWoodSword(ui,v.strike);
    ui.scene.inert=!!v.notice;ui.overlay.hidden=!showNotice;
    if(showNotice){
      layer(ui.overlay,notice(v),ui);
      if(noticeId!==ui.notice)ui.overlay.querySelector("button")?.focus({preventScroll:true});
    }else{
      ui.overlay.replaceChildren();
      if(ui.notice){
        const next=ui.scene.querySelector('[data-ff-act="claim"]')||ui.scene.querySelector('[data-ff-act="menu"][data-ff-value="'+v.guideTarget+'"]');
        next?.focus({preventScroll:true});
      }
    }
    if(v.done&&v.message?.includes("훈련은"))putText(ui.announcement,v.message);else putText(ui.announcement,"");
    ui.announcement.classList.toggle("ff-visible-message",!!ui.announcement.textContent);
    ui.notice=showNotice?noticeId:null;
  }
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
    const armor=escapeHtml(v.armor.name)+' +'+v.armor.level;
    const mark=v.drill?art[drillMarks[v.drill]]:'';
    const title=v.drill?'<img class="ff-drill-mark" src="'+mark+'" alt="">'+v.title+' '+v.count+'/'+v.max:'수련 완료';
    const stats=v.drill?'<p id="ff-drill-stat">'+line(v.drill)+'</p>':
      '<div id="ff-drill-stat">'+["attack","life","guard"].map(key=>'<p>'+line(key)+'</p>').join('')+'</div>';
    const action=v.canClaim?'firstJourneyClaim':'firstJourneyTrain';
    const enabled=v.canTrain||v.canClaim;
    const fee=(v.canClaim?v.reward:v.cost)+'G';
    const balance='보유 '+fmt(v.gold)+' G';
    const goldHint=!enabled&&v.gold<v.cost?balance+' · '+fmt(v.cost-v.gold)+' G 부족':balance;
    const controls=!v.drill?'':'<div class="ff-drill-controls">'+
      '<button type="button" class="ff-drill-action" data-act="'+action+'" data-arg="'+(v.canClaim?v.step:v.count)+'" aria-describedby="ff-drill-stat ff-drill-gold"'+
      (enabled?'':' disabled')+'><img src="'+(v.canClaim?art.coin:mark)+'" alt=""><span><b>'+
      (v.canClaim?'수령':'수련')+'</b><small>'+fee+'</small></span></button>'+
      '<p id="ff-drill-gold">'+goldHint+'</p></div>';
    return '<section class="ff-drill" data-drill="'+(v.drill??'done')+'" aria-labelledby="ff-drill-title"'+(moving?' data-struck style="--drill-age:-'+Math.round(age)+'ms"':'')+'>'+
      '<header class="ff-drill-heading"><h2 id="ff-drill-title" tabindex="-1">'+title+'</h2>'+stats+'</header>'+
      '<div class="ff-drill-actors" aria-hidden="true"><span class="ff-drill-dummy"></span>'+trainingArt(v.weapon,'blade')+'</div>'+
      '<div class="ff-drill-loadout"><div class="ff-drill-equipped">'+trainingArt(v.armor,'armor')+'<span>'+weapon+'<br>'+armor+'</span></div></div>'+
      controls+'</section>';
  }
  // After the open forest closes the forge keeps its notebook: the three trained values stand above it, a line each.
  function trainedValues(v) {
    return '<div class="ff-trained" role="group" aria-label="수련 완료">'+["attack","life","guard"].map(key=>
      '<p>'+drillStats[key]+' <strong>'+drillValue(key,v.values[key])+'</strong></p>').join('')+'</div>';
  }
  const noticeViews = {
    woodSword: {title:"나무검 획득", image:"woodSword", amount:"나무검 1자루", hint:"나무검을 선택해 직접 장착하세요"},
    bossWon: {title:"고목왕 토벌", image:"elder", amount:"흉갑 강화 재료 1개"},
    forgeOpen: {title:"대장간 개방", image:"anvil", hint:"나무갑옷을 얻어 첫 강화를 준비하세요"},
    woodArmor: {title:"나무갑옷 획득", image:"woodArmor", amount:"나무갑옷 1벌", hint:"보관함에서 나무갑옷을 입으세요"},
    trainingOpen: {title:"훈련소 개방", image:"hammer", hint:"대장간의 수련에서 공격력을 올리세요"},
    stoneHammer: {title:"돌머리망치 획득", image:"stoneHammer", amount:"돌머리망치 1자루", hint:"나무검 1자루 · 나무갑옷 1벌"},
    worldOpen: {title:"모험 지도 개방", image:"mapicon", hint:"모험에서 지도를 골라 입장하세요"},
  };
  // These two open where the claim button was pressed: they take no input for their first 300ms.
  const guardedNotices=new Set(["stoneHammer","worldOpen"]);
  let shownNotice=null,noticeShownAt=-Infinity,hammerGuide=false;
  const noticeReady=key=>!guardedNotices.has(key)||key!==shownNotice||performance.now()-noticeShownAt>=300;
  function journeyNotice(key) {
    const notice = noticeViews[key];
    if (!notice) return "";
    if (key !== shownNotice) {shownNotice = key; noticeShownAt = performance.now();}
    if (key === "stoneHammer") hammerGuide = true;
    return '<section class="journey-notice" data-journey-notice="'+key+'" aria-labelledby="journey-notice-title">'+
      '<h2 id="journey-notice-title">'+notice.title+'</h2><img src="'+art[notice.image]+'" alt="">'+
      (notice.amount?'<strong>'+notice.amount+'</strong>':'')+(notice.hint?'<p>'+notice.hint+'</p>':'')+
      '<button type="button" data-act="firstJourneyNotice" data-arg="'+key+'">확인</button></section>';
  }

  function journeyGate(s) {
    const g=Game.firstJourney.guide(s);
    // No gauge once the elder has fallen: nothing there can be pressed (plan §2 rule 4).
    if(!g || g.gauge===null || s.firstJourney.wins)return "";
    const j=s.firstJourney, fighting=s.mapHunt?.run?.firstJourney==="boss";
    const status=fighting?"고목왕과 전투 중":j.wins?"고목왕 토벌 완료":
      "처치 "+j.gauge+"/8"+(j.claimed<3?" · 3번 미수령":"");
    const locked=!g.canBoss;
    return '<div class="journey-gate" data-journey-gate data-ready="'+!locked+'">'+
      '<div class="journey-gate-progress"><div class="journey-gauge" aria-hidden="true">'+
      Array.from({length:8},(_,i)=>'<i data-journey-cell data-filled="'+(i<j.gauge)+'"></i>').join('')+
      '</div><span id="journey-gate-status">'+status+'</span></div>'+
      '<button type="button" class="journey-boss-button" data-map-action="first-boss" aria-label="고목왕 도전" '+
      'aria-describedby="journey-gate-status"'+(locked?' disabled':'')+'><img src="'+art.elder+
      '" alt=""><span>'+(fighting?"전투 중":j.wins?"완료":locked?"잠김":"도전")+'</span></button></div>';
  }

  let guideContext=null, guidePanel=null, guideSignature="", guideObserver=null;
  let guideCue=null, guideTarget=null, guideFrame=null;
  const guideTargetClass="journey-guide-target";

  function placeGuideCard() {
    const hunt=guidePanel?.closest(".hunt-map");
    if(!hunt)return;
    const root=hunt.getBoundingClientRect();
    const landmarks=hunt.querySelectorAll(".hm-status-line, .hm-player, .field-bag-button");
    const safe=Math.min(...Array.from(landmarks, el=>el.getBoundingClientRect().top));
    if(Number.isFinite(safe))
      guidePanel.style.setProperty("--journey-card-bottom",Math.max(0,root.bottom-safe+8)+"px");
    // The last card stays until it is pressed. On a compact field its usual place is the front row of the pack,
    // so it stands under the target lines (four at most, 52px) and above the back row's health bars.
    const scene=hunt.querySelector(".hm-scene");
    const lift=root.width<=334 && !!scene && !!guidePanel.querySelector("button[data-act=firstJourneyOpen]");
    guidePanel.toggleAttribute("data-lift",lift);
    if(lift)guidePanel.style.setProperty("--journey-card-top",scene.getBoundingClientRect().top-root.top+57+"px");
  }

  function placeJourneyGate() {
    const gate=document.querySelector(".hunt-map .journey-gate");
    if(!gate || getComputedStyle(gate).visibility==="hidden")return;
    const map=gate.closest(".hunt-map"), row=gate.parentElement.getBoundingClientRect();
    const half=gate.offsetHeight/2, gap=6;
    const viewport=window.visualViewport;
    const preferred=(viewport?.offsetTop??0)+(viewport?.height??innerHeight)*.30;
    let center=Math.max(preferred,row.bottom+half+gap);
    const name=map.querySelector(".hm-target");
    if(name){
      const label=name.getBoundingClientRect();
      const oldShift=parseFloat(name.style.getPropertyValue("--journey-name-shift"))||0;
      const top=label.top-oldShift, bottom=label.bottom-oldShift;
      let shift=0;
      if(center+half+gap>top && center-half-gap<bottom){
        const away=center+half+gap-top;
        const cardTop=map.querySelector(".journey-guide")?.getBoundingClientRect().top??
          map.querySelector(".hm-status-line").getBoundingClientRect().top;
        const compact=map.getBoundingClientRect().width<=334;
        if(compact && bottom+away+gap<cardTop)shift=away;
        else center=bottom+half+gap;
      }
      if(shift!==oldShift)name.style.setProperty("--journey-name-shift",shift+"px");
    }
    gate.style.setProperty("--journey-gate-y",center-row.top+"px");
  }

  function cueReader(target) {
    return target.closest(".equipment-sheet #modalBody")||
      target.closest("#screen > .journey-guide,#screen .bag-slot")?.closest("#screen");
  }

  function revealCueTarget(target, reader) {
    const bounds=reader.getBoundingClientRect(), button=target.getBoundingClientRect();
    if(button.top<bounds.top)reader.scrollTop-=bounds.top-button.top+6;
    else if(button.bottom>bounds.bottom)reader.scrollTop+=button.bottom-bounds.bottom+6;
  }

  function placeCue() {
    if(!guideCue || !guideTarget?.isConnected)return;
    const box=guideTarget.getBoundingClientRect();
    const point=box.left+box.width/2, contact=box.top+box.height/2;
    const reader=cueReader(guideTarget)?.getBoundingClientRect();
    guideCue.hidden=!!reader && (contact<reader.top || contact>=reader.bottom);
    if(guideCue.hidden)return;
    const phone=document.querySelector("#mobileNav")?.getBoundingClientRect();
    const viewport=window.visualViewport;
    const viewLeft=viewport?.offsetLeft??0, viewTop=viewport?.offsetTop??0;
    const viewRight=viewLeft+(viewport?.width??innerWidth), viewBottom=viewTop+(viewport?.height??innerHeight);
    const left=Math.max(viewLeft,phone?.width?phone.left:viewLeft)+6;
    const right=Math.min(viewRight,phone?.width?phone.right:viewRight)-6;
    const top=viewTop+6, bottom=viewBottom-6;
    guideCue.style.left=point+"px";
    guideCue.style.top=contact+"px";
    guideCue.classList.toggle("journey-cue-at-edge",right-point<19);

    const bubble=guideCue.querySelector(".journey-cue-text");
    bubble.style.setProperty("--journey-bubble-max",Math.max(0,right-left)+"px");
    const width=bubble.offsetWidth, height=bubble.offsetHeight;
    const modal=guideTarget.closest("#shade");
    const controls=modal?"button,summary":"button:not(:disabled),summary";
    const equipment=modal?.classList.contains("equipment-sheet");
    const details=modal?
      ".journey-notice h2,.journey-notice img,.journey-notice strong,.journey-notice p,"+
      ".dialog-head,.equipment-art":
      ".hm-heading,.hm-target,.hm-player,.journey-gate,.journey-gate-progress,[data-journey-card],"+
      ".forge-step-stat,.forge-four-odds,.forge-layout .caption,.ff-drill-heading,.ff-drill-loadout,#ff-drill-gold";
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
    const centered=clamp(point-width/2,left,right-width);
    const above=clamp(box.top-height-8,top,bottom-height);
    const below=clamp(box.bottom+8,top,bottom-height);
    const aboveBagTab=guideTarget.matches('#mobileNav [data-go="bag"]');
    const sideOf=(x,y)=>y+height<=box.top-4?"above":y>=box.bottom+4?"below":
        x+width<=box.left-4?"left":x>=box.right+4?"right":null;
    const overlap=(x,y,rect)=>Math.max(0,Math.min(x+width,rect.right)-Math.max(x,rect.left))*
      Math.max(0,Math.min(y+height,rect.bottom)-Math.max(y,rect.top));
    let best=(aboveBagTab?[above]:[above,below]).map(y=>({x:centered,y,side:sideOf(centered,y)}))
      .find(({x,y,side})=>side && !regions.some(rect=>overlap(x,y,rect)));
    if(!best){
      const xs=new Set(aboveBagTab?[centered]:
        [centered,left,right-width,clamp(box.left-width-8,left,right-width),clamp(box.right+8,left,right-width)]);
      const ys=new Set([above,below,clamp(contact-height/2,top,bottom-height)]);
      for(const rect of regions){
        if(!aboveBagTab){
          xs.add(clamp(rect.left-width-6,left,right-width));
          xs.add(clamp(rect.right+6,left,right-width));
        }
        ys.add(clamp(rect.top-height-6,top,bottom-height));
        ys.add(clamp(rect.bottom+6,top,bottom-height));
      }
      for(const x of xs)for(const y of ys){
        const side=sideOf(x,y);
        if(!side || aboveBagTab && side!=="above")continue;
        const dx=Math.max(box.left-x-width,x-box.right,0), dy=Math.max(box.top-y-height,y-box.bottom,0);
        const collision=regions.reduce((area,rect)=>area+overlap(x,y,rect),0);
        const sideways=side==="left" || side==="right";
        const score=(collision?10000+collision*4:0)+dx+dy+
          (sideways?Math.abs(y+height/2-contact):Math.abs(x+width/2-point)*.35)+
          (side==="above"?0:side==="below"?9:14);
        if(!best || score<best.score)best={x,y,side,score};
      }
    }
    const spot=best??(aboveBagTab?{x:centered,y:above,side:"above"}:{x:left,y:top,side:"below"});
    bubble.dataset.side=spot.side;
    bubble.style.setProperty("--journey-bubble-left",spot.x-point+"px");
    bubble.style.setProperty("--journey-bubble-top",spot.y-contact+"px");
    bubble.style.setProperty("--journey-bubble-tail",point-spot.x+"px");
  }

  function scheduleGuidePlacement() {
    if(guideFrame!==null)return;
    guideFrame=requestAnimationFrame(()=>{
      guideFrame=null;
      placeGuideCard();
      placeJourneyGate();
      placeCue();
    });
  }

  // quiet: the words alone beside a control that cannot be pressed now. No hand and no ring.
  function cue(target, hint, quiet=false) {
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
        '<span class="journey-cue-hand" aria-hidden="true"><span class="journey-cue-palm">👆</span>'+
        '<span class="journey-cue-finger">👆</span></span><span class="journey-cue-text" id="journey-cue-text"></span>';
    }
    if(!guideCue.isConnected)document.body.append(guideCue);
    guideCue.toggleAttribute("data-quiet",quiet);
    const bubble=guideCue.querySelector(".journey-cue-text");
    if(bubble.textContent!==hint)bubble.textContent=hint;
    target.classList.add(guideTargetClass);
    const described=(target.getAttribute("aria-describedby")||"").split(/\s+/).filter(Boolean);
    if(!described.includes("journey-cue-text"))target.setAttribute("aria-describedby",[...described,"journey-cue-text"].join(" "));
    placeCue();
    scheduleGuidePlacement();
  }

  function selectGuideTarget() {
    const find=selector=>document.querySelector(selector);
    const modalOpen=!find("#shade")?.hidden;
    const notice=modalOpen && find(".journey-notice [data-act=firstJourneyNotice]");
    if(notice){cue(notice,"확인하고 계속하세요");return;}
    if(!guideContext){cue(null);return;}
    const {s,id,g,poor}=guideContext;
    const drill=!modalOpen && find(".ff-drill-action");
    if(drill){
      const words={attack:"공격을 수련하세요",life:"체력을 수련하세요",guard:"방어를 수련하세요"};
      if(drill.disabled)cue(drill,"골드 "+Game.firstJourney.training(s,Game,BladeView.artPath).cost+"G가 필요합니다",true);
      else cue(drill,drill.dataset.act==="firstJourneyClaim"?"보상을 받으세요":words[drill.closest(".ff-drill").dataset.drill]);
      return;
    }
    // Card 8's hammer: one optional walk to the bag. Wearing it, or going out to the forest, folds it.
    const hammer=hammerGuide && s.bladeForge.items.find(it=>it.firstForestItem==="stoneHammer-1");
    if(hammerGuide && (!hammer || s.bladeForge.equipped===hammer.id || id==="forest" || s.firstJourney?.claimed!==Game.firstJourney.last))hammerGuide=false;
    if(hammerGuide){
      let target, hint="돌머리망치를 들어 보세요";
      if(modalOpen){
        target=find('#modalBody [data-act="bladeEquip"][data-arg="'+CSS.escape(hammer.id)+'"]');
        hint="장착";
      }else if(id!=="bag")target=find('#mobileNav [data-go="bag"]');
      else{
        target=Array.from(document.querySelectorAll('#screen [data-open="inventory-blade-'+CSS.escape(hammer.id)+'"]')).find(button=>button.getClientRects().length);
        if(!target && phonePage(id)!=="gear"){
          target=find('#pageNav [data-go="bag/gear"]');
          hint="장비를 여세요";
        }
      }
      cue(target,hint);
      return;
    }
    if(!g || g.kind==="open"){cue(null);return;}
    if(g.kind==="drill"){
      // The claim is the drill button's. From here the hand only leads to it, and not at all while gold is short.
      let target, hint=g.count===g.max?"보상을 받으세요":"대장간에서 수련하세요";
      if(modalOpen || poor || id==="forest" && find(".hunt-map[data-field-bag-open=true], .hm-details"))target=null;
      else if(id!=="forge")target=find('#mobileNav [data-go="forge"]');
      else{
        target=find('.ui-forge-rail [data-go="forge/training"]') || find('#pageNav [data-go="forge/training"]');
        hint="수련을 여세요";
      }
      cue(target,hint);
      return;
    }
    if(id==="forest" && find(".hunt-map[data-field-bag-open=true], .hm-details")){
      cue(null);return;
    }
    const sword=g.step===3;
    const rack=s.bladeForge;
    const item=(sword?rack.items:rack.armors).find(it=>it.firstForestItem===(sword?"woodSword-1":"woodArmor-1"));
    const label=sword?"나무검":"나무갑옷";
    let target, hint;
    if(modalOpen){
      if(g.route==="bag/gear" && item){
        target=find('#modalBody [data-act="'+(sword?"bladeEquip":"bladeArmorEquip")+'"][data-arg="'+CSS.escape(item.id)+'"]');
        hint="장착";
      }
    }else if(g.claimable){
      target=guidePanel?.querySelector("[data-act]");
      hint=g.step===1?"도착 보상을 받으세요":id==="forest"?"가이드 보상을 받으세요":"수령";
    }else if(g.canBoss && id==="forest"){
      target=find("[data-journey-gate] [data-map-action=first-boss]");
      hint="보스 도전";
    }else if(g.route==="bag/gear"){
      if(id!=="bag"){
        target=find('#mobileNav [data-go="bag"]');
        hint="보관함을 여세요";
      }else if(item){
        const selector='#screen [data-open="inventory-'+(sword?"blade-":"huntarmor-")+CSS.escape(item.id)+'"]';
        target=Array.from(document.querySelectorAll(selector)).find(button=>button.getClientRects().length);
        hint=label+" 선택";
        if(!target && phonePage(id)!=="gear"){
          target=find('#pageNav [data-go="bag/gear"]');
          hint="장비를 여세요";
        }
      }
    }else if(g.route==="forge"){
      if(id!=="forge"){
        target=find('#mobileNav [data-go="forge"]');
        hint="대장간을 여세요";
      }else if(phonePage(id)==="work"){
        const armorShown=find('#screen .ff-forge-equipment[src$="wood-armor.png"]');
        target=armorShown?find('#screen [data-forge-action="forgeItemEnhance"]:not(:disabled)'):find('#screen [data-gear="armor"]');
        hint=armorShown?"갑옷 강화":"흉갑을 선택하세요";
      }else{
        target=find('#pageNav [data-go="forge"]');
        hint="작업대를 여세요";
      }
    }else if(id!=="forest"){
      target=find('#mobileNav [data-go="world"]');
      hint="이끼숲으로 돌아가세요";
    }
    cue(target,hint);
  }

  function mountGuide(s,id) {
    const g=Game.firstJourney.guide(s);
    const screen=document.getElementById("screen");
    const hunt=id==="forest" && screen?.querySelector(".hunt-map:not([data-sheet-mode]):not([data-level-mode]):not([data-discovery-mode])");
    const outside=id==="bag" || id==="forge" && phonePage(id)==="work";
    const drilling=g?.kind==="drill" && Game.firstJourney.training(s,Game,BladeView.artPath);
    const poor=!!drilling && drilling.count<drilling.max && drilling.gold<drilling.cost;
    guideContext=(g||s.firstJourney?.claimed>=5)?{s,id,g,poor}:null;
    if(!g || !hunt && !outside){
      guidePanel?.remove();
      selectGuideTarget();
    }else{
      if(!guidePanel){
        guidePanel=document.createElement("aside");
        guidePanel.className="journey-guide";
        guidePanel.dataset.journeyCard="";
        guidePanel.setAttribute("aria-label","첫 여정 가이드");
        guidePanel.addEventListener("keydown",e=>{
          if(e.repeat && (e.key==="Enter" || e.key===" "))e.preventDefault();
        });
        guidePanel.addEventListener("click",e=>{
          if(e.detail>1){e.preventDefault();e.stopPropagation();}
        });
      }
      const fighting=s.mapHunt?.run?.firstJourney==="boss";
      // The last card opens the adventure map from the forest only: its one place, in the thumb's half of the screen.
      const opening=g.kind==="open", pressable=g.claimable || opening && !!hunt;
      const progress=opening?(hunt?"모험 지도":"모험에서 지도 열기"):
        g.kind==="drill"?g.count+"/"+g.max+" · "+(g.count===g.max?"대장간에서 수령":poor?"골드 "+drilling.cost+"G 필요":g.label):
        g.step===2?"일반 적 "+g.count+"/"+g.max:
        fighting?"고목왕 전투 중":g.route?g.label:g.step===4&&!g.claimable?
        (g.canBoss?"상단에서 고목왕 도전":"일반 처치 "+g.gauge+"/8"):"";
      const reward=g.claimable?(g.step===2?"나무검 1자루 · ":g.step===4?"나무갑옷 1벌 · ":"")+g.reward+"G":"";
      const heading=opening?g.title:g.step+". "+g.title;
      const signature=[g.step,heading,progress,reward,pressable].join("|");
      guidePanel.dataset.step=g.step;
      if(signature!==guideSignature){
        const iconArt=opening?art.mapicon:g.kind==="drill"?art[drillMarks[g.drill]]:g.step===2||g.step===4?art.woodMaterial:art.coin;
        const lines='<img src="'+iconArt+'" alt=""><span class="journey-guide-copy"><b>'+
          escapeHtml(heading)+'</b>'+(progress?'<small>'+escapeHtml(progress)+'</small>':'')+
          (reward?'<small>'+escapeHtml(reward)+'</small>':'')+'</span>';
        guidePanel.innerHTML=pressable?'<button type="button" data-act="'+(opening?"firstJourneyOpen":"firstJourneyGuide")+'" data-arg="'+g.step+'">'+
          lines+'<strong>'+(opening?"열기":"수령")+'</strong></button>':'<span class="journey-guide-progress">'+lines+'</span>';
        guideSignature=signature;
      }
      if(hunt){
        if(guidePanel.parentElement!==hunt)hunt.append(guidePanel);
        placeGuideCard();
      }else if(guidePanel.parentElement!==screen)screen.prepend(guidePanel);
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
  return {render,training,trainedValues,drillReady,noticeReady,mountGuide,journeyGate,journeyNotice,placeGuideCard,selectGuideTarget};
})();
if(typeof window!=="undefined")window.FirstForestView=FirstForestView;
