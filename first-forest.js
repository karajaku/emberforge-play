"use strict";

// The first five guide receipts are contiguous. The wallet belongs to the character.
const FirstForest = (() => {
  const goldRewards = [30, 20, 10, 20, 30];
  const guideTitles = ["맨손으로 이끼숲 도착", "일반 적 처치", "첫 가로베기", "첫 보스 토벌", "나무갑옷 입고 강화"];
  const guideLines = ["숲에 도착하기", "일반 적 처치", "나무검 직접 장착", "첫 보스 승리", "갑옷 착용 · 강화"];
  const notices = {
    sword: {title:"나무검 획득",body:"장비함이 열렸습니다. 나무검을 선택해 직접 장착하세요.",icon:"woodSword",items:[{id:"woodSword",count:1}]},
    victory: {title:"보스 토벌",body:"흉갑 강화 재료 ×1 자동 지급 · 보유 1개",icon:"crystal"},
    forge: {title:"대장간 개방",body:"4번 카드에서 나무갑옷을 받고 입으면 이 재료로 강화할 수 있어요.",icon:"anvil"},
    armor: {title:"나무갑옷 획득",body:"장비함에서 나무갑옷을 직접 입은 뒤 대장간으로 가세요.",icon:"woodArmor",items:[{id:"woodArmor",count:1}]},
    training: {title:"훈련소 개방",body:"골드로 자신의 전투 능력을 훈련하세요.",icon:"hammer"},
    defeat: {title:"보스 패배",body:"일반 사냥에서 8칸을 다시 채운 뒤 도전하세요.",icon:"crystal"}
  };
  const kinds = ["woodSword", "woodArmor"];
  const natural = n => Number.isSafeInteger(n) && n >= 0;
  const bounded = (n, min, max) => natural(n) && n >= min && n <= max;
  const maxHp = 60, bossHp = 80, period = 1000;
  const attackOf = f => f.worn.weapon === "woodSword" ? 14 : 10;
  const approachDuration = id => 1200 + (id % 651) * 173 % 651;
  const freshMob = (id, x, y) => ({id, x, y, hp:18, maxHp:18, approachLeft:approachDuration(id)});
  const fieldY = y => 285+(y-206)*.54;
  function walkPose(mob, elapsed=0) {
    const left=Math.max(0,(mob.approachLeft||0)-elapsed);
    if(!left)return {x:mob.x,y:fieldY(mob.y),scale:1,walking:false};
    const lane=mob.id%5, duration=approachDuration(mob.id), lead=lane*55;
    const progress=Math.max(0,1-left/(duration-lead));
    const distance=progress**1.12, startX=132+lane*14, startY=270+(mob.id%3)*2;
    return {x:startX+(mob.x-startX)*distance,y:startY+(fieldY(mob.y)-startY)*distance,
      scale:.34+.66*distance,walking:progress>0};
  }
  function advanceApproach(s, elapsed) {
    let changed=false;
    for(const mob of s.firstForest.mobs){
      if(!mob.approachLeft||elapsed<=0)continue;
      mob.approachLeft=Math.max(0,mob.approachLeft-elapsed);
      changed=true;
    }
    return changed;
  }
  function fresh() {
    const field = [[86,265],[156,265],[231,266],[159,239],[231,209]];
    return {version:3, gold:0, firstForest:{
      version:1, claimed:0, kills:0, gauge:0, wins:0, runs:0, materials:0, hp:maxHp, boss:null,
      items:{woodSword:null, woodArmor:null}, worn:{weapon:null, armor:null}, selected:"woodSword",
      screen:"forest", mobs:field.map(([x,y],i)=>freshMob(i+1,x,y)), nextMob:field.length, seed:7139,
      serial:0, wait:period, message:"이끼숲에 도착했습니다."
    }};
  }
  function valid(s) {
    const f=s?.firstForest;
    if(s.version!==3||!natural(s.gold)||f?.version!==1||!bounded(f.claimed,0,5)||!natural(f.kills)||
      !bounded(f.gauge,0,8)||!bounded(f.wins,0,1)||!natural(f.runs)||!bounded(f.materials,0,1)||
      !bounded(f.hp,1,maxHp)||!bounded(f.wait,0,period)||!bounded(f.seed,0,4294967295)||
      !natural(f.serial)||!natural(f.nextMob)||typeof f.message!=="string"||!kinds.includes(f.selected)||
      !["forest","gear","forge"].includes(f.screen)||!f.items||!f.worn)return false;
    if(!Array.isArray(f.mobs)||f.mobs.length!==5||new Set(f.mobs.map(m=>m?.id)).size!==5||
      !f.mobs.every(m=>m&&bounded(m.id,1,f.nextMob)&&bounded(m.hp,1,18)&&m.maxHp===18&&bounded(m.x,0,320)&&bounded(m.y,0,568)))return false;
    if(f.mobs.some(m=>m.approachLeft!==undefined&&!bounded(m.approachLeft,0,approachDuration(m.id))))return false;
    for(const [i,key] of kinds.entries()){
      const item=f.items[key], acquired=f.claimed>=(i===0?2:4);
      if(acquired?(!item||item.id!==key+"-1"||!bounded(item.level,0,i===0?0:1)):item!==null)return false;
      const worn=f.worn[i===0?"weapon":"armor"];
      if(worn!==null&&(worn!==key||!item))return false;
    }
    if(f.claimed>=3&&!f.worn.weapon||f.claimed>=4&&!f.wins||f.claimed===5&&(!f.worn.armor||f.items.woodArmor.level!==1))return false;
    if(f.materials+(f.items.woodArmor?.level||0)!==f.wins||f.wins>f.runs||f.wins&&f.claimed<3)return false;
    if(f.boss!==null&&(!f.boss||!bounded(f.boss.hp,1,bossHp)||f.boss.run!==f.runs||f.runs<1||f.claimed<3||f.wins||f.gauge!==0))return false;
    if(!f.boss&&f.hp!==maxHp||f.screen==="gear"&&f.claimed<2||f.screen==="forge"&&!f.wins)return false;
    if(f.notices!==undefined){
      const eligible = {
        sword:f.claimed===2, victory:f.wins===1&&f.claimed===3, forge:f.wins===1&&f.claimed===3,
        armor:f.claimed===4, training:f.claimed===5, defeat:f.claimed===3&&f.runs>0&&!f.wins&&!f.boss
      };
      if(!Array.isArray(f.notices)||f.notices.length>2||!f.notices.every(id=>eligible[id]===true)||
        f.notices.length===2&&(f.notices[0]!=="victory"||f.notices[1]!=="forge"))return false;
    }
    return true;
  }
  function next(f) {return Math.min(5,f.claimed+1);}
  function progress(f) {
    switch(next(f)){
      case 1:return [1,1];
      case 2:return [Math.min(3,f.kills),3];
      case 3:return [Number(f.worn.weapon==="woodSword"),1];
      case 4:return [f.wins,1];
      case 5:return [Number(f.worn.armor==="woodArmor"&&f.items.woodArmor?.level===1),1];
    }
  }
  function canBoss(f){return f.claimed>=3&&!f.boss&&!f.wins&&f.gauge===8;}
  function claim(s,expected) {
    const f=s.firstForest, step=next(f), [count,goal]=progress(f);
    if(expected!==step||f.claimed===5||count!==goal)return null;
    if(step===2||step===4){
      const key=step===2?"woodSword":"woodArmor";
      f.items[key]={id:key+"-1",level:0};
      if(step===2)f.selected=key;
    }
    if(step===2)f.notices=["sword"];
    if(step===4)f.notices=["armor"];
    if(step===5)f.notices=["training"];
    f.claimed=step; s.gold+=goldRewards[step-1];
    f.message=["도착 보상 · 30G","나무검 획득 · 20G","나무검 장착 확인 · 10G","나무갑옷 획득 · 20G","나무갑옷 +1 · 30G · 훈련소 개방"][step-1];
    return {sound:"chest"};
  }
  function act(s,key,arg) {
    const f=s.firstForest;
    if(f.notices?.length){
      if(key!=="noticeClose"||arg!==f.notices[0])return null;
      f.notices.shift();
      return {};
    }
    if(key==="claim")return claim(s,arg);
    if(key==="menu"){
      if(arg==="training"&&f.claimed===5){f.message="훈련소가 열렸습니다. 훈련은 다음 여정에서 시작합니다.";return {};}
      if(arg!=="forest"&&!(arg==="gear"&&f.claimed>=2)&&!(arg==="forge"&&f.wins))return null;
      f.screen=arg;return {};
    }
    if(key==="select"&&f.screen==="gear"&&kinds.includes(arg)){f.selected=arg;return {};}
    if(key==="equip"&&f.screen==="gear"&&kinds.includes(arg)&&f.selected===arg&&f.items[arg]){
      const slot=arg==="woodSword"?"weapon":"armor";if(f.worn[slot]===arg)return null;
      f.worn[slot]=arg;f.message=arg==="woodSword"?"나무검 장착 · 가로 베기":"나무갑옷 착용";return {sound:"loot-gear"};
    }
    if(key==="boss"&&f.screen==="forest"&&canBoss(f)){
      f.gauge=0;f.runs++;f.boss={run:f.runs,hp:bossHp};f.hp=maxHp;f.wait=period;
      f.message="고목왕에게 도전합니다.";return hit(s,0);
    }
    if(key==="enhance"&&arg==="woodArmor"&&f.screen==="forge"&&f.worn.armor===arg&&f.items[arg]?.level===0&&f.materials===1){
      f.materials--;f.items[arg].level++;f.message="나무갑옷 +1 · 흉갑 재료 1개 사용";return {sound:"forge-success",enhanced:true};
    }
    return null;
  }
  function rand(f){f.seed=(Math.imul(f.seed,1664525)+1013904223)>>>0;return f.seed/4294967296;}
  function replenish(f){
    let x,y;
    for(let i=0;i<15;i++){
      x=Math.round(51+rand(f)*213);y=Math.round(206+rand(f)*88);
      if(f.mobs.every(m=>Math.abs(m.x-x)>29||Math.abs(m.y-y)>18))break;
    }
    f.mobs.push(freshMob(++f.nextMob,x,y));
  }
  // Distances are in the scene's 320 × 568 logical coordinates, regardless of the device.
  function attackArea(mobs,kind){
    const distance=m=>Math.hypot(m.x-160,m.y-330);
    const target=mobs.reduce((a,b)=>distance(a)<=distance(b)?a:b);
    const [w,h]=kind==="sword"?[176,26]:kind==="hammer"?[58,58]:[26,26];
    const targets=kind==="hand"?[target]:mobs.filter(m=>Math.abs(m.x-target.x)<=w/2&&Math.abs(m.y-target.y)<=h/2);
    return {x:target.x,y:target.y,w,h,targets};
  }
  function hit(s,elapsed=period){
    const f=s.firstForest, sword=f.worn.weapon==="woodSword", attack=attackOf(f);
    let ready;
    if(!f.boss){
      advanceApproach(s,elapsed);
      ready=f.mobs.filter(m=>!m.approachLeft);
      if(!ready.length)return {};
    }
    const strike={serial:++f.serial,kind:f.boss?"boss":sword?"sword":"hand",x:160,y:245,w:0,h:0,hits:[],loot:0};
    if(f.boss){
      const damage=Math.min(f.boss.hp,attack);
      f.boss.hp-=damage;strike.damage=damage;strike.hits.push({id:"boss",x:160,y:245,damage,killed:f.boss.hp===0});
      if(f.boss.hp===0){
        f.wins++;f.materials++;f.boss=null;f.hp=maxHp;f.message="고목왕 토벌 · 흉갑 재료 +1 · 대장간 개방";
        f.notices=["victory","forge"];
        return {strike,sound:"slash",rewardSound:"loot-material"};
      }
      strike.received=Math.min(f.hp,8);
      f.hp-=strike.received;
      if(!f.hp){f.boss=null;f.hp=maxHp;f.notices=["defeat"];f.message="패배 · 체력을 회복했습니다. 새 게이지를 채워 다시 도전하세요.";}
      return {strike,sound:"slash"};
    }
    const {targets,...bounds}=attackArea(ready,strike.kind);
    Object.assign(strike,bounds);
    for(const m of targets){
      const damage=Math.min(m.hp,attack);m.hp-=damage;
      strike.hits.push({id:m.id,x:m.x,y:m.y,damage,killed:m.hp===0});
    }
    const dead=strike.hits.filter(m=>m.killed).length;
    if(dead){f.kills+=dead;f.gauge=Math.min(8,f.gauge+dead);strike.loot=dead*5;s.gold+=strike.loot;
      f.mobs=f.mobs.filter(m=>m.hp>0);for(let i=0;i<dead;i++)replenish(f);}
    return {strike,sound:sword?"slash":"block",rewardSound:dead?"loot-gold":null};
  }
  function guide(f,step,claimable){
    if(f.notices?.length)return ["noticeClose",""];
    if(claimable)return ["claim","가이드 완료!\n보상을 받으세요"];
    if(f.claimed===5)return ["",""];
    const needed=step===3?"woodSword":step===5&&!f.worn.armor?"woodArmor":null;
    if(needed){
      if(f.screen!=="gear")return ["gear","장비함을 열어요"];
      if(f.selected!==needed)return [needed==="woodSword"?"slot-weapon":"slot-armor","받은 장비를 선택해요"];
      return ["equip",needed==="woodSword"?"나무검을 장착해요":"나무갑옷을 착용해요"];
    }
    if(step===4){
      if(f.screen!=="forest")return ["forest","숲으로 돌아가요"];
      if(canBoss(f))return ["boss","준비되면 도전해요"];
    }
    if(step===5)return f.screen==="forge"?["enhance","나무갑옷을 강화해요"]:["forge","대장간을 열어요"];
    return ["",""];
  }
  function model(s,strike,sound,motion){
    const f=s.firstForest,step=next(f),[count,goal]=progress(f);
    const claimable=f.claimed<5&&count===goal&&!f.notices?.length,[guideTarget,guideHint]=guide(f,step,claimable);
    const id=f.notices?.[0],notice=id?{id,...notices[id]}:null;
    return {...f,step,done:f.claimed===5,gold:s.gold,claimable,count,goal,attack:attackOf(f),title:guideTitles[step-1],
      dialogue:guideLines[step-1],canBoss:canBoss(f),boss:f.boss&&{...f.boss,maxHp:bossHp},maxHp,
      guideTarget,guideHint,notice,menus:{gear:f.claimed>=2,forge:f.wins>0,training:f.claimed>=5},strike,sound,motion};
  }
  return {fresh,valid,act,hit,model,attackArea,advanceApproach,fieldY,walkPose,period};
})();
if(typeof module!=="undefined")module.exports=FirstForest;
