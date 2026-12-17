"use strict";

const SkillLoadout = (() => {
  const skills = Object.freeze({
    sweep:Object.freeze({name:"연속베기", purpose:"여러 적", firstStage:11, source:"11단계 이상 홀수 스테이지"}),
    execute:Object.freeze({name:"마무리", purpose:"체력이 낮은 한 적", firstStage:12, source:"12단계 이상 짝수 스테이지"}),
  });
  const ids = Object.keys(skills), limit = 99;
  const actions = ["skillEquip","skillMerge","skillGuideDefer"];
  const fresh = () => ({rank:0, copies:0, kills:0, hit:0});
  const book = () => ({version:1, revision:0, equipped:null, sweep:fresh(), execute:fresh()});
  const known = id => ids.includes(id);
  const validNumber = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
  const object = value => value && typeof value === "object" && !Array.isArray(value);
  function valid(data) {
    if (!object(data) || Object.keys(data).length !== 5 || data.version !== 1 ||
        !validNumber(data.revision, 0, Number.MAX_SAFE_INTEGER) ||
        (data.equipped !== null && (!known(data.equipped) || !data[data.equipped]?.rank))) return false;
    return ids.every(id => {
      const r = data[id];
      return object(r) && Object.keys(r).every(key => ["rank","copies","kills","hit","deferred"].includes(key)) &&
        (r.deferred === undefined || r.deferred === true && r.rank === 1 && r.copies > 0) && validNumber(r.rank, 0, 2) &&
        validNumber(r.kills, 0, r.rank ? 29 : 5) && validNumber(r.copies, 0, r.rank ? limit : 0) &&
        validNumber(r.hit, 0, r.rank) && (r.copies < limit || r.kills === 0);
    });
  }
  function view(s) {
    const {revision, equipped, version, ...record} = s.skillLoadout ?? book();
    return {revision, equipped, entries:ids.map(id => {
      const one = record[id];
      return {id, ...skills[id], ...one, limit, next:one.copies === limit ? 0 : (one.rank ? 30 : 6) - one.kills};
    })};
  }
  function snapshot(s) {
    const owned = s.skillLoadout, id = owned?.equipped;
    return id ? {id, rank:owned[id].rank} : undefined;
  }
  function act(s, action, arg) {
    const fail = message => ({ok:false,message});
    const owned = s.skillLoadout, id = arg?.id;
    if (!owned || arg?.revision !== owned.revision || owned.revision >= Number.MAX_SAFE_INTEGER)
      return fail("기술 보유 상태를 다시 확인하세요.");
    if (action === "skillEquip") {
      if (id !== null && (!known(id) || !owned[id].rank)) return fail("아직 얻지 않은 기술입니다.");
      if (id === owned.equipped) return fail("이미 적용한 조합입니다.");
      owned.equipped = id;
      owned.revision++;
      return {ok:true, message:"다음 전투부터 " + (id ? skills[id].name : "기존 검술") + "을 사용합니다."};
    }
    if (!known(id) || owned[id].rank !== 1 || owned[id].copies < 1)
      return fail("합성할 같은 기술 여분이 필요합니다.");
    if (action === "skillGuideDefer") {
      if (owned[id].deferred) return fail("이미 여분을 보관했습니다.");
      owned[id].deferred = true;
      owned.revision++;
      return {ok:true, message:"여분을 보관했습니다."};
    }
    owned[id].copies--;
    owned[id].rank = 2;
    delete owned[id].deferred;
    owned.revision++;
    return {ok:true, message:skills[id].name + " 2단계 · 기술 피해 10% 증가"};
  }
  function claimDraw(s, id, open = false) {
    // A test draw (skill-draw.js gratis) opens the book for a save that has not met a skill yet.
    if (open) s.skillLoadout ??= book();
    const owned = s.skillLoadout, entry = owned?.[id];
    if (!known(id) || !entry || owned.revision >= Number.MAX_SAFE_INTEGER ||
        (entry.rank !== 0 && (entry.rank !== 1 || entry.copies !== 0))) return false;
    if (entry.rank === 0) entry.rank = 1;
    else entry.copies++;
    owned.revision++;
    return true;
  }
  function sourceAt(tier) {
    const id = tier % 2 ? "sweep" : "execute";
    return tier >= skills[id].firstStage ? id : null;
  }
  function reward(s, run) {
    const id = run.skillSupply && run.stage === "field" && sourceAt(run.tier);
    if (!id) return null;
    const owned = s.skillLoadout ??= book();
    const entry = owned[id];
    if (entry.copies === limit) return null;
    if (++entry.kills < (entry.rank ? 30 : 6)) return null;
    entry.kills = 0;
    if (entry.rank) entry.copies++;
    else entry.rank = 1;
    if (owned.revision < Number.MAX_SAFE_INTEGER) owned.revision++;
    return {type:"skill", id, rarity:"magic", name:skills[id].name, count:1, icon:"skill"};
  }
  function recordHits(s, run, hits) {
    if (run.stage !== "field" || !run.loadoutSkill || !s.skillLoadout) return;
    const {id,rank} = run.loadoutSkill, record = s.skillLoadout[id];
    if (record.hit >= rank) return;
    if (hits.some(hit => hit.side === "player" && hit.skillId === id && hit.skillRank === rank && hit.skillDamage > 0))
      record.hit = rank;
  }
  return {actions, skills, view, snapshot, act, claimDraw, sourceAt, reward, recordHits, valid};
})();

if (typeof module !== "undefined") module.exports = SkillLoadout;
