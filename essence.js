"use strict";

function createEssence(forge, rules) {
  const kinds = {
    attack:{name:"공격 에센스", icon:"attack-essence", keys:["PN01","SN01"]},
    guard:{name:"수호 에센스", icon:"guard-essence", keys:["PN05","SN08"]},
  };
  const first = 8, repeat = 84, bagCap = 99;
  const attackStage = tier => Number.isSafeInteger(tier) && tier >= 5 && (tier-5)%4===0;
  const sealed = (stage,tier,highest) => stage==="boss" ? attackStage(tier) && tier===highest+1 :
    stage==="field" && tier>=6 && tier===highest+1;
  const amount = (eligible) => eligible < first ? 0 : 1 + Math.floor((eligible-first)/repeat);
  const wallet = s => s.essences ??= {version:1, attack:0, guard:0, eligible:0, claimed:[], used:false};
  const item = key => ({type:"material", name:kinds[key].name, icon:kinds[key].icon, rarity:"rare", count:1});
  const available = (s,key) => Math.min(bagCap,s.essences?.[key] ?? 0);
  function status(s) {
    const record=s.essences, eligible=record?.eligible ?? 0;
    return {attack:available(s,"attack"), guard:available(s,"guard"), eligible, claimed:[...(record?.claimed ?? [])],
      source:record?.source ?? null, nextGuard:eligible<first ? first-eligible : repeat-(eligible-first)%repeat,
      overflowAttack:Math.max(0,(record?.attack ?? 0)-bagCap), overflowGuard:Math.max(0,(record?.guard ?? 0)-bagCap)};
  }
  function valid(record,highest) {
    return record && record.version===1 && Object.keys(record).every(key=>["version","attack","guard","eligible","claimed","used","source"].includes(key)) &&
      (record.source===undefined || ["attack","guard","done"].includes(record.source)) &&
      ["attack","guard","eligible"].every(k=>Number.isSafeInteger(record[k]) && record[k]>=0) &&
      Array.isArray(record.claimed) && record.claimed.every((tier,i,a)=>attackStage(tier) && tier<=highest &&
        !a.slice(0,i).includes(tier)) && record.attack<=record.claimed.length &&
      record.guard<=amount(record.eligible) && typeof record.used==="boolean";
  }
  function payField(s,run,highest,grade) {
    if (run.essenceSupply!==1 || !sealed("field",run.tier,highest) || !["magic","rare","unique"].includes(grade)) return null;
    const record = wallet(s);
    if (record.eligible >= Number.MAX_SAFE_INTEGER) return null;
    record.eligible++;
    if (record.eligible===first || (record.eligible>first && (record.eligible-first)%repeat===0)) {
      record.guard++;
      if (record.source==="guard") record.source="done";
      return item("guard");
    }
    return null;
  }
  function payBoss(s,run,highest) {
    if (run.essenceSupply!==1 || run.first!==1 || !sealed("boss",run.tier,highest)) return null;
    const record = wallet(s);
    if (record.claimed.includes(run.tier)) return null;
    record.claimed.push(run.tier);
    record.attack++;
    if (record.source==="attack") record.source="done";
    return item("attack");
  }
  function quote(s,id) {
    const q = forge.quote(s,id,3), type=q.item && rules.kindOf(q.item);
    const kind = type==="weapon" ? "attack" : type==="chest" || type==="armor" ? "guard" : undefined;
    const target = typeof id==="string" && /^(a|b)[1-9]\d*$/.test(id) && !q.item?.firstJourneyEmpty && kind;
    const allowed = target && q.item.mods?.length===2 ? rules.candidates(q.item) : [];
    const options = target ? kinds[kind].keys.filter(key=>allowed.includes(key)).map(key=>({key,name:rules.defs[key].name})) : [];
    const balance = target ? available(s,kind) : 0;
    const reason = !options.length ? "이 장비에 지정할 옵션이 없습니다." :
      s.affixWallet?.pending ? "대장간에서 새길 카드를 먼저 선택하세요." :
      q.reason || (!balance ? kinds[kind].name+"가 부족합니다." : "");
    return {id,kind:target ? kind : undefined,options,balance,emberCount:q.count ?? 0,reason,
      token:reason ? null : JSON.stringify([q.token,s.essences[kind],options.map(o=>o.key)])};
  }
  function craft(s,arg,rng) {
    const q=quote(s,arg?.id);
    if (!q.token || arg?.token!==q.token || !q.options.some(option=>option.key===arg?.key))
      return {ok:false,message:q.reason || "장비와 새길 옵션을 다시 확인하세요."};
    const applied=forge.designate(s,arg.id,arg.key,rng);
    if (!applied.ok) return applied;
    s.essences[q.kind]--;
    s.essences.used=true;
    return {...applied,essence:true};
  }
  function sources(s) {
    const map=s.mapHunt;
    if (!map || map.run?.stage==="boss" || s.essences?.source==="done" ||
        s.affixWallet?.pending || (map.stage ?? map.highest+1)!==map.highest+1) return [];
    const tier=map.highest+1, sources=[];
    if (attackStage(tier)) sources.push({id:"attack",name:kinds.attack.name,detail:tier+"단계 첫 보스 승리"});
    if (tier>=6) sources.push({id:"guard",name:kinds.guard.name,detail:"매직 이상 적 "+status(s).nextGuard+"마리"});
    return sources;
  }
  function choose(s,key) {
    if (!sources(s).some(source=>source.id===key)) return {ok:false,message:"현재 단계에서 구할 수 있는 에센스를 확인하세요."};
    wallet(s).source=key;
    return {ok:true,message:kinds[key].name+" 획득을 선택했습니다."};
  }
  return {status,valid,sealed,payField,payBoss,quote,craft,sources,choose};

}

if (typeof module !== "undefined") module.exports = createEssence;
