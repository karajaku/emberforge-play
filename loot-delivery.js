"use strict";
// A persisted payment schedule, separate from the combat RNG and equipment ledger.
const LootDelivery = (() => {
  const gold = typeof module!=="undefined" ? require("./monster-gold-equations.js") : MonsterGoldEquations;
  const dropTables = typeof module!=="undefined" ? require("./drop-tables.js") : DropTables;
  // GD1: ledgers 1~3 belong to maps of version 12 or older (no new entry): their repeating ember reads drop revision 1.
  // A version 13 map's ember is a kill's own dice (map-rewards.js), on the revision that map sealed. Read when used, so a page
  // whose drop data failed its check still loads to the protection screen (ui.js).
  const firstRevision = () => dropTables.legacy();
  const count = run => run.kills + run.bossWins;
  const portion = (budget, n, total) => Math.floor(budget / total) * n + Math.floor((budget % total) * n / total);
  function create(run, budget, options) {
    let draw=0;
    const random = () => {
      // Mix every seed before drawing: adjacent map seeds must not bias the first roll.
      let n=(run.seed ^ 0xa341316c ^ Math.imul(++draw,0x9e3779b9))>>>0;
      n=Math.imul(n^(n>>>16),0x85ebca6b);
      n=Math.imul(n^(n>>>13),0xc2b2ae35);
      return ((n^(n>>>16))>>>0)/4294967296;
    };
    let emberN = 0, emberAt = 0;
    const startCount = count(run), remaining = 63 - startCount;
    const old = firstRevision(), weights = old["ember.kindWeights"];
    if (random() < old["clear.ember"][run.tier % 5 === 0 ? "fifth" : "normal"]) {
      let value = random() * weights.reduce((a,b) => a+b,0);
      emberN = weights.findIndex(w => (value -= w) < 0) + 1;
      emberAt = startCount + 1 + Math.floor(random() * remaining);
    }
    const legacy={version:1,startCount,budget,paid:0,emberN,emberAt,emberPaid:false};
    if(options?.ledger===4)return fourth(run,options);
    if(options?.goldRules!==1)return legacy;
    if(startCount!==0)throw RangeError("New gold policy starts at admission");
    const quoted={...legacy,...gold.quote(run,options.multiplier),version:2,paidIds:[]};
    if(options.ledger!==3)return quoted;
    return third(run,quoted,options.rally===1?1:0,options.guarantee===1?1:0);
  }
  // OB1-B ledger version 3 (revision 4 maps, docs/onboarding-story/plan.md §7.2a, §9). The same quote and ember draw as
  // version 2, then: a rally map keeps the third boss's gold share alone and no ember; a guarantee map (the save's first
  // stage 1 entry with no ember history, decided at admission) pays one fitted ember (v3.4 §9.2: emberFit 1, its kind is
  // chosen when it is used; emberN stays 1 for the receipts) at kill 16 to 19, by the seed.
  const guaranteeAt = seed => {
    let n=(seed ^ 0x2545f491 ^ Math.imul(0x16a,0x9e3779b9))>>>0;
    n=Math.imul(n^(n>>>16),0x85ebca6b);
    n=Math.imul(n^(n>>>13),0xc2b2ae35);
    return 16+Math.floor(((n^(n>>>16))>>>0)/4294967296*4);
  };
  function third(run,quoted,rally,guarantee) {
    if(guarantee && (rally || run.tier!==1))throw RangeError("Invalid ember guarantee");
    const out={...quoted,version:3,rally,guarantee};
    if(rally)Object.assign(out,gold.only(quoted,63),{emberN:0,emberAt:0});
    if(guarantee)Object.assign(out,{emberN:1,emberAt:guaranteeAt(run.seed),emberFit:1});
    return out;
  }
  // BC1 ledger version 4 (map version 13, docs/tutorial-guide/plan-boss.md §5.2, §5.5).
  //  · a pack ("field"): the quote of its twenty regulars (already × γ), paid kill by kill. No repeating ember is sealed
  //    (that one is a kill's own dice now); only the first-ember guarantee stays: a fitted ember at kill 16 to 19, by the seed.
  //  · the stage boss ("boss"): one amount, β × W(t) × the live multiplier, paid on the first win; nothing on a later win.
  const bossGold = (run,multiplier) => run.first===1 ? Math.max(1,Math.round(run.threat.bossGold*multiplier)) : 0;
  function fourth(run,options) {
    const multiplier=options.multiplier ?? 1, guarantee=options.guarantee===1?1:0;
    if(run.stage==="boss"){
      if(guarantee || !Number.isFinite(multiplier) || multiplier<1/1400 || multiplier>gold.maxMultiplier)throw RangeError("Invalid boss ledger");
      const budget=bossGold(run,multiplier);
      if(!Number.isSafeInteger(budget))throw RangeError("Boss reward exceeds safe integer");
      return {version:4,multiplier,budget,paid:0};
    }
    if(guarantee && run.tier!==1)throw RangeError("Invalid ember guarantee");
    return {version:4,startCount:0,...gold.quote(run,multiplier),paid:0,paidIds:[],guarantee,
      emberN:guarantee,emberAt:guarantee?guaranteeAt(run.seed):0,emberPaid:false,...(guarantee?{emberFit:1}:{})};
  }
  function validFourth(run,d) {
    const integer = (n,min,max) => Number.isSafeInteger(n) && n >= min && n <= max;
    if(run.stage==="boss")return Object.keys(d).length===4 && Number.isFinite(d.multiplier) && d.multiplier>=1/1400 && d.multiplier<=gold.maxMultiplier &&
      d.budget===bossGold(run,d.multiplier) && d.paid===(run.phase==="won"?d.budget:0);
    if(run.stage!=="field" || ![0,1].includes(d.guarantee) || (d.guarantee && run.tier!==1) || d.rally!==undefined ||
        d.emberFit!==(d.guarantee?1:undefined) || d.startCount!==0 || !gold.validQuote(run,d) || !Array.isArray(d.paidIds) ||
        !Array.isArray(run.defeatedIds) || d.paidIds.length!==run.kills || d.paidIds.length!==run.defeatedIds.length ||
        d.paidIds.some((id,i)=>!integer(id,1,20)||id!==run.defeatedIds[i]) || new Set(d.paidIds).size!==d.paidIds.length ||
        d.paid!==d.paidIds.reduce((sum,id)=>sum+d.goldById[id],0))return false;
    return d.emberN===d.guarantee && d.emberAt===(d.guarantee?guaranteeAt(run.seed):0) && typeof d.emberPaid==="boolean" &&
      d.emberPaid===!!(d.emberN && run.kills>=d.emberAt);
  }
  function valid(run) {
    const d = run.delivery, integer = (n,min,max) => Number.isSafeInteger(n) && n >= min && n <= max;
    if((d?.version===4)!==(run.version>=13))return false;
    if(d?.version===4)return validFourth(run,d);
    if(d?.version===2 || d?.version===3){
      const v3=d.version===3, rally=v3 && d.rally===1;
      if(v3 && (![0,1].includes(d.rally) || ![0,1].includes(d.guarantee) || d.rally!==(run.rally===1?1:0) ||
          (d.guarantee && (rally || run.tier!==1))))return false;
      if(!v3 && (d.rally!==undefined || d.guarantee!==undefined || run.rally!==undefined))return false;
      if(d.emberFit!==(v3 && d.guarantee===1 ? 1 : undefined))return false;
      if(d.startCount!==0 || !gold.validQuote(run,d,rally?63:undefined) || !Array.isArray(d.paidIds) ||
          !Array.isArray(run.defeatedIds) || d.paidIds.length!==count(run) || d.paidIds.length!==run.defeatedIds.length ||
          d.paidIds.some((id,i)=>!integer(id,1,63)||id!==run.defeatedIds[i]) ||
          new Set(d.paidIds).size!==d.paidIds.length ||
          d.paid!==d.paidIds.reduce((sum,id)=>sum+d.goldById[id],0))return false;
      const drawn=create({...run,kills:0,bossWins:0},420);
      const expected=rally ? {emberN:0,emberAt:0} : v3 && d.guarantee ? {emberN:1,emberAt:guaranteeAt(run.seed)} : drawn;
      return d.emberN===expected.emberN && d.emberAt===expected.emberAt && typeof d.emberPaid==="boolean" &&
        d.emberPaid===!!(d.emberN && count(run)>=d.emberAt);
    }
    if (!d || d.version !== 1 || !integer(d.startCount,0,62) || d.startCount > count(run) ||
        !integer(d.budget,63,Number.MAX_SAFE_INTEGER) || !integer(d.emberN,0,10) ||
        typeof d.emberPaid !== "boolean") return false;
    if (d.paid !== portion(d.budget,count(run)-d.startCount,63-d.startCount)) return false;
    const expected=create({...run,kills:d.startCount,bossWins:0},d.budget);
    if(d.emberN!==expected.emberN || d.emberAt!==expected.emberAt)return false;
    if (!d.emberN) return d.emberAt === 0 && !d.emberPaid;
    return integer(d.emberAt,d.startCount+1,63) && d.emberPaid === (count(run) >= d.emberAt);
  }
  const payment = (run,id,ordinal) => run.delivery.version>=2 ? run.delivery.goldById[id] :
    portion(run.delivery.budget,ordinal,63-run.delivery.startCount)-run.delivery.paid;
  return {create,valid,count,portion,payment,guaranteeAt};
})();
if (typeof module !== "undefined") module.exports = LootDelivery;
