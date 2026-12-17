"use strict";
// HM-G1-R2. One source for combat effort, investment, quotes and save validation.
const MonsterGoldEquations = (() => {
  const node=typeof module!=="undefined";
  const economy=node?require("./enhancement-economy.js"):EnhancementEconomy;
  const maps=node?require("./hunting-map.js"):HuntingMap;
  // GD1: monster.gradeShare ÷ 10000 (locked: every drop revision has the same, §4.3).
  const dropTables=node?require("./drop-tables.js"):DropTables;
  const gradeOdds=()=>{const share=dropTables.legacy()["monster.gradeShare"];return ["normal","magic","rare","unique"].map(g=>share[g]/10000);};
  const policyVersion=1, targetLevel=13, targetMaps=3;
  const riskKeys=new Set(["fatigue","frailty","wither","ambush","ritual"]);
  const maxMultiplier=100000/1400*10;
  function anchorCost(target=targetLevel) {
    let total=0,delta=0;
    for(let l=0;l<target;l++){
      const q=economy.quote(l);
      delta=(q.cost+q.drop/100*delta+q.destroy/100*total)/(q.success/100);
      total+=delta;
    }
    return total;
  }
  // Joint finite-resource Markov chain. Consume after the unprotected outcome,
  // exactly as enhance()/spendGuard() do; a god guard also makes this try free.
  function investment(target, guards={}) {
    if(!Number.isInteger(target)||target<1||target>20)throw RangeError("Invalid investment target");
    const names=["spirit","smith","god"],infinite=names.map(k=>guards[k]===Infinity);
    const limits=names.map((k,i)=>infinite[i]?0:guards[k]||0);
    if(limits.some(n=>!Number.isInteger(n)||n<0||n>10))throw RangeError("Invalid guard stock");
    const solved=new Map(),key=stock=>stock.join(":"),zero=()=>Array(5).fill(0);
    for(let god=0;god<=limits[2];god++)for(let smith=0;smith<=limits[1];smith++)for(let spirit=0;spirit<=limits[0];spirit++){
      const stock=[spirit,smith,god],a=Array.from({length:target},(_,i)=>Array.from({length:target+5},(_,j)=>Number(i===j)));
      for(let level=0;level<target;level++){
        const q=economy.quote(level),hasGod=infinite[2]||god>0;
        a[level][target]=hasGod?0:q.cost;a[level][target+1]=1;
        for(const [outcome,p] of [["success",q.success],["hold",q.hold],["drop",q.drop],["destroy",q.destroy]]){
          if(!p)continue;const chance=p/100,next=[...stock];
          let at=outcome==="success"?level+1:outcome==="drop"?Math.max(0,level-1):outcome==="destroy"?0:level;
          const slot=hasGod?2:outcome==="drop"&&(infinite[0]||spirit>0)?0:outcome==="destroy"&&(infinite[1]||smith>0)?1:-1;
          if(slot>=0){if(!infinite[slot])next[slot]--;a[level][target+2+slot]+=chance;
            if(outcome==="drop"||outcome==="destroy")at=level;}
          if(at>=target)continue;
          if(key(next)===key(stock))a[level][at]-=chance;
          else {const previous=solved.get(key(next))[at];for(let c=0;c<5;c++)a[level][target+c]+=chance*previous[c];}
        }
      }
      for(let col=0;col<target;col++){
        let pivot=col;for(let row=col+1;row<target;row++)if(Math.abs(a[row][col])>Math.abs(a[pivot][col]))pivot=row;
        [a[col],a[pivot]]=[a[pivot],a[col]];const divisor=a[col][col];
        if(!Number.isFinite(divisor)||Math.abs(divisor)<1e-16)throw RangeError("Unreachable investment");
        for(let j=col;j<target+5;j++)a[col][j]/=divisor;
        for(let row=0;row<target;row++)if(row!==col){const factor=a[row][col];for(let j=col;j<target+5;j++)a[row][j]-=factor*a[col][j];}
      }
      solved.set(key(stock),a.map(r=>r.slice(target)));
    }
    const result=solved.get(key(limits))[0] || zero();
    return Object.fromEntries(["gold","attempts",...names].map((name,i)=>[name,result[i]]));
  }
  function weight(profile,reference) {
    return profile.maxHp/reference.maxHp*(profile.attack/reference.attack)*(reference.interval/profile.interval);
  }
  function calibration() {
    const reference=maps.goldReferenceProfiles(),base=reference.regular[0];
    const regular=reference.regular.map(e=>weight(e,base)),bosses=reference.bosses.map(e=>weight(e,base));
    const expectedWeight=60*regular.reduce((n,w,i)=>n+w*gradeOdds()[i],0)+bosses.reduce((n,w)=>n+w,0);
    const minDelta=Math.min(...regular.slice(1).map((w,i)=>w-regular[i]));
    const findMultiplier=1+maps.discoveryRewardTable.reduce((sum,row)=>sum+row.chance/10000*(row.supplyBps+row.chestBps)/10000,0);
    const cost=anchorCost(),unit=Math.max(cost/(targetMaps*findMultiplier*expectedWeight),1/minDelta);
    return {unit,anchorCost:cost,expectedWeight,minDelta,findMultiplier};
  }
  function riskBonus(run) {
    const score=maps.preview(run.tier).effects.filter(e=>riskKeys.has(e.key)).reduce((n,e)=>n+e.risk,0);
    return 1+.025*score;
  }
  function amounts(run,{unit,riskBonus:bonus,multiplier}) {
    const base=maps.goldReferenceProfiles().regular[0],goldById=Array(64).fill(0);
    // BC1: a version 13 pack pays its twenty regulars the shipped quote times the sealed γ(t) (web/map-equations.js stage()).
    const factor=run.version>=maps.stageVersion&&run.stage==="field"?run.threat.goldFactor:1;
    for(const enemy of maps.rewardProfiles(run)){
      const gold=Math.max(1,Math.round(unit*weight(enemy,base)*bonus*multiplier*factor*(enemy.pay??1)));
      if(!Number.isSafeInteger(gold))throw RangeError("Gold quote exceeds safe integer");
      goldById[enemy.id]=gold;
    }
    const budget=goldById.reduce((a,b)=>a+b,0);
    if(!Number.isSafeInteger(budget)||!Number.isSafeInteger(budget+Math.round(budget*5)+Math.round(budget*.9)))
      throw RangeError("Map rewards exceed safe integer");
    return {goldById,budget};
  }
  function quote(run,multiplier=1) {
    if(!Number.isFinite(multiplier)||multiplier<1/1400||multiplier>maxMultiplier)throw RangeError("Invalid live multiplier");
    const frozen={policyVersion,unit:calibration().unit,riskBonus:riskBonus(run),multiplier};
    return {...frozen,...amounts(run,frozen)};
  }
  // only: an enemy id. The quote keeps that enemy's share alone (OB1-B §7.2a rally ledger: the third boss, id 63).
  function only(full,id) {
    const goldById=Array(64).fill(0);goldById[id]=full.goldById[id];
    return {goldById,budget:goldById[id]};
  }
  function validQuote(run,d,keep) {
    if(d?.policyVersion!==policyVersion||!Number.isFinite(d.unit)||d.unit<=0||
      !Number.isFinite(d.riskBonus)||d.riskBonus<1||d.riskBonus>1.25||
      !Number.isFinite(d.multiplier)||d.multiplier<1/1400||d.multiplier>maxMultiplier||
      !Array.isArray(d.goldById)||d.goldById.length!==64||d.goldById[0]!==0)return false;
    try{const full=amounts(run,d),expected=keep===undefined?full:only(full,keep);return d.budget===expected.budget&&expected.goldById.every((n,i)=>d.goldById[i]===n);}catch{return false;}
  }
  return {policyVersion,targetLevel,targetMaps,maxMultiplier,anchorCost,investment,weight,calibration,riskBonus,quote,only,validQuote};
})();
if(typeof module!=="undefined")module.exports=MonsterGoldEquations;
