"use strict";

const SkillDraw = (() => {
  const loadout = typeof module !== "undefined" ? require("./skill-loadout.js") : SkillLoadout;
  const actions = ["skillDraw", "skillDrawResolve"];
  const receipt = Object.freeze({type:"material", name:"기술 뽑기권", icon:"skill", count:1, rarity:"rare"});
  const hasHit = s => Object.keys(loadout.skills).some(id => s.skillLoadout?.[id]?.hit > 0);

  function choices(s) {
    const useful = loadout.view(s).entries.filter(entry => !entry.rank || (entry.rank === 1 && entry.copies === 0));
    return useful.map(({id, name, purpose, rank, copies}) =>
      ({id, name, purpose, rank, copies, kind:rank ? "copy" : "unlock", probability:100 / useful.length}));
  }
  function reward(s, run) {
    if (s.skillDraw || run.stage !== "field" || run.firstJourney || run.tier < 11 ||
        run.tier !== (s.mapHunt?.highest ?? 0) + 1 || !hasHit(s) || !choices(s).length) return null;
    // Give this one draw an immutable seed without advancing the combat or loot stream.
    const seed = (run.seed ^ 0x7f4a7c15) >>> 0;
    s.skillDraw = {version:1, seed, result:null};
    return {...receipt};
  }

  function eligibleFrom(s, run, hits) {
    if (hasHit(s)) return -1;
    const index = hits.findIndex(hit => hit.side === "player" && hit.skillId === run.loadoutSkill?.id &&
      hit.skillRank === run.loadoutSkill?.rank && hit.skillDamage > 0);
    return index < 0 ? hits.length : index;
  }
  function payAtKill(s, run, hits, kill, firstEligible) {
    if (s.skillDraw || hits.indexOf(kill) < firstEligible) return null;
    // The same strike can both establish the first hit and kill the target.
    if (firstEligible >= 0) loadout.recordHits(s,run,[hits[firstEligible]]);
    return reward(s,run);
  }

  function quote(s) {
    const wallet = s.skillDraw, result = wallet?.result ?? null;
    const tickets = wallet && !result ? 1 : 0;
    const pool = tickets ? choices(s) : [];
    const settled = {ok:false, tickets, result, choices:pool, token:null};
    if (s.affixWallet?.pending) return {...settled, message:"대장간에서 새길 카드를 먼저 선택하세요."};
    if (!wallet) return {...settled, message:"일반전에서 기술을 맞힌 뒤 최전선에서 얻습니다."};
    const token = JSON.stringify([s._save?.generation ?? s.created, wallet.seed,
      s.skillLoadout?.revision, result, pool.map(entry => entry.id)]);
    if (result) return {...settled, token, message:"기술 뽑기권을 사용했습니다."};
    if (!pool.length) return {...settled, message:"받을 수 있는 기술이 없습니다."};
    if (s.skillLoadout.revision >= Number.MAX_SAFE_INTEGER)
      return {...settled, message:"기술 기록 한도에 도달했습니다."};
    return {...settled, token, ok:true, message:""};
  }

  const refuse = message => ({ok:false,message});
  function draw(s, offer, request) {
    if (!offer.ok || request?.token !== offer.token)
      return refuse(offer.message || "받을 수 있는 기술을 다시 확인하세요.");
    let roll = s.skillDraw.seed;
    roll = Math.imul(roll ^ (roll >>> 16), 0x21f0aaad);
    roll = Math.imul(roll ^ (roll >>> 15), 0x735a2d97);
    roll = (roll ^ (roll >>> 15)) >>> 0;
    const selected = offer.choices[Math.floor(roll / 4294967296 * offer.choices.length)];
    if (!loadout.claimDraw(s,selected.id)) return refuse("받을 수 있는 기술을 다시 확인하세요.");
    const result = {id:selected.id, kind:selected.kind, status:"review"};
    s.skillDraw.result = result;
    return {ok:true,kind:"win",result,message:selected.name + (selected.kind === "copy" ? " 여분 1개 획득" : " 획득")};
  }
  function resolve(s, offer, request) {
    const result = offer.result;
    if (!offer.token || request?.token !== offer.token || !result || result.status === "done")
      return refuse(offer.message || "뽑기 결과를 다시 확인하세요.");
    const choice = request.choice;
    if (choice === "equip" && result.kind === "unlock") {
      if (s.skillLoadout.equipped !== result.id) {
        const change = loadout.act(s,"skillEquip",{id:result.id,revision:s.skillLoadout.revision});
        if (!change.ok) return change;
      }
      result.status = "test";
      return {ok:true,result,message:"다음 전투부터 " + loadout.skills[result.id].name + "을 사용합니다."};
    }
    if (choice === "keep" || (choice === "merge" && result.kind === "copy")) {
      result.status = "done";
      return {ok:true,result,message:choice === "merge" ? "전투 기술에서 합성할 수 있습니다." : "얻은 기술을 보관했습니다."};
    }
    return refuse("뽑기 결과의 선택을 확인하세요.");
  }
  function act(s, action, request) {
    const offer = quote(s);
    return action === "skillDraw" ? draw(s,offer,request) : resolve(s,offer,request);
  }
  function recordHits(s, run, hits) {
    const result = s.skillDraw?.result;
    if (run.stage === "field" && result?.status === "test" && run.loadoutSkill?.id === result.id &&
        hits.some(hit => hit.side === "player" && hit.skillId === result.id && hit.skillDamage > 0)) result.status = "done";
  }

  function valid(s) {
    const wallet = s.skillDraw;
    if (!wallet || !loadout.valid(s.skillLoadout) || !hasHit(s) || Object.keys(wallet).length !== 3 ||
        wallet.version !== 1 || !Number.isInteger(wallet.seed) || wallet.seed < 0 || wallet.seed > 0xffffffff) return false;
    if (wallet.result === null) return true;
    const result = wallet.result;
    const acquired = result && s.skillLoadout[result.id];
    return !!result && Object.keys(result).length === 3 &&
      Object.hasOwn(loadout.skills,result.id) && acquired.rank > 0 &&
      (result.kind === "unlock" || (result.kind === "copy" && result.status !== "test" &&
        (acquired.rank === 2 || acquired.copies > 0))) &&
      ["review","test","done"].includes(result.status);
  }

  return {actions, hasHit, reward, eligibleFrom, payAtKill, quote, act, recordHits, valid};
})();
if (typeof module !== "undefined") module.exports = SkillDraw;
