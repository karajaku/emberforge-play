"use strict";

// The old first forest no longer runs. Its saves are still read: `valid` checks one before it is handed to the
// first journey, and `fresh` builds one for the tests and tools that exercise that handoff.
const FirstForest = (() => {
  const kinds = ["woodSword", "woodArmor"];
  const natural = n => Number.isSafeInteger(n) && n >= 0;
  const bounded = (n, min, max) => natural(n) && n >= min && n <= max;
  const maxHp = 60, bossHp = 80, period = 1000;
  const approachDuration = id => 1200 + (id % 651) * 173 % 651;
  const freshMob = (id, x, y) => ({id, x, y, hp:18, maxHp:18, approachLeft:approachDuration(id)});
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
  return {fresh,valid};
})();
if(typeof module!=="undefined")module.exports=FirstForest;
