"use strict";

const FirstJourney = (() => {
  const max = 5, cost = 3, reward = 10;
  const rewards = [30, 20, 10, 20, 30];
  const titles = ["맨손으로 이끼숲 도착", "일반 적 처치", "나무검 장착", "첫 보스 토벌", "나무갑옷 입고 강화"];
  const natural = value => Number.isSafeInteger(value) && value >= 0;
  const noticeOrder = ["woodSword", "bossWon", "forgeOpen", "woodArmor", "trainingOpen"];
  const notice = s => s?.firstJourney?.notices?.[0] ?? null;

  function queueNotice(j, ...keys) {
    (j.notices ??= []).push(...keys);
  }

  function confirmNotice(s, key) {
    if (!key || key !== notice(s)) return {message: "현재 안내를 먼저 확인하세요."};
    s.firstJourney.notices.shift();
    return {ok:true,message:""};
  }

  function validNotices(j) {
    if (j.notices === undefined) return true;
    const unlocked = [j.claimed >= 2, j.wins === 1, j.wins === 1, j.claimed >= 4, j.claimed >= 5];
    return j.version === 2 && Array.isArray(j.notices) && j.notices.length <= noticeOrder.length &&
      j.notices.every((key,index) => {
        const position = noticeOrder.indexOf(key);
        return unlocked[position] && (index === 0 || position > noticeOrder.indexOf(j.notices[index-1]));
      });
  }
  const active = s => s?.firstJourney?.version === 2 && s.firstJourney.claimed < 5;
  const canJoin = s => !!s?.firstForest;

  function join(s, game, now = Date.now()) {
    const f = s?.firstForest;
    const next = game.freshJourney(now);
    next.gold = s?.gold ?? 0;
    if (s?._save) next._save = s._save;
    // The old forge record is structural. The working gear lives in the standard rack.
    delete next.weapon.recordId;
    delete next.weapon.journeyBlade;
    delete next.armor.journeyArmor;
    const claimed = f?.claimed ?? 0;
    next.firstJourney = {
      version: 2, claimed, attack: 0, kills: f?.kills ?? 0, gauge: f?.gauge ?? 0,
      runs: f?.runs ?? 0, wins: f?.wins ?? 0, armorMaterial: f?.materials ?? 0,
      autoField: claimed < 5,
    };
    if (f?.boss) next.firstJourney.resumeBoss = {hero:f.hp/60, enemy:f.boss.hp/80, seed:f.seed};
    const rack = game.blades.state(next);
    const shellSword = game.blades.current(next), shellArmor = game.blades.currentArmor(next);
    shellSword.firstJourneyEmpty = true;
    shellArmor.firstJourneyEmpty = true;
    if (claimed >= 2) addGear(next, game.blades, "weapon", f?.items.woodSword);
    if (claimed >= 4) addGear(next, game.blades, "armor", f?.items.woodArmor);
    if (f?.worn.weapon) rack.equipped = "b2";
    if (f?.worn.armor) rack.armorEquipped = "a2";
    if (claimed === 5) {
      rack.items = rack.items.filter(i=>!i.firstJourneyEmpty);
      rack.armors = rack.armors.filter(i=>!i.firstJourneyEmpty);
    }
    return next;
  }

  function addGear(s, blades, slot, original) {
    const weapon = slot === "weapon", rack = blades.state(s);
    const id = weapon ? "b" + ++rack.serial : "a" + ++rack.armorSerial;
    const item = blades.starter(weapon ? "blade" : "armor", id);
    item.level = original?.level ?? 0;
    item.firstForestItem = original?.id ?? (weapon ? "woodSword-1" : "woodArmor-1");
    (weapon ? rack.items : rack.armors).push(item);
  }

  function valid(j) {
    if (!j || !natural(j.claimed) || j.claimed > 6 || !natural(j.attack) || j.attack > max ||
        (j.claimed === 6 && j.attack !== max) || (j.claimed < 5 && j.attack !== 0) ||
        !natural(j.kills) || !natural(j.runs) || ![0,1].includes(j.wins) || j.runs < j.wins ||
        ![0,1].includes(j.armorMaterial) || j.armorMaterial > j.wins || (j.claimed >= 4 && !j.wins) ||
        (j.claimed >= 5 && j.armorMaterial !== 0)) return false;
    if (!validNotices(j)) return false;
    if (j.version === 1) return j.claimed >= 5;
    return j.version === 2 && natural(j.gauge) && j.gauge <= 8 && typeof j.autoField === "boolean" &&
      (j.resumeBoss === undefined || (j.claimed === 3 && j.wins === 0 && j.runs > 0 &&
        j.resumeBoss?.hero > 0 && j.resumeBoss.hero <= 1 && j.resumeBoss?.enemy > 0 && j.resumeBoss.enemy <= 1 &&
        natural(j.resumeBoss.seed) && j.resumeBoss.seed <= 4294967295));
  }

  function guide(s) {
    if (!active(s)) return null;
    const j = s.firstJourney, step = j.claimed + 1, rack = s.bladeForge;
    const sword = rack.items.find(item=>item.id===rack.equipped);
    const armor = rack.armors.find(item=>item.id===rack.armorEquipped);
    const target = [
      [1,1], [Math.min(j.kills,3),3], [Number(sword?.firstForestItem==="woodSword-1"),1],
      [j.wins,1], [Number(armor?.firstForestItem==="woodArmor-1" && armor.level>=1),1],
    ][step-1];
    const [count, max] = target;
    const claimable = count === max && s.mapHunt?.run?.firstJourney !== "boss";
    const route = step === 3 && !count || step === 5 && armor?.firstForestItem !== "woodArmor-1" ? "bag/gear" :
      step === 5 && !count ? "forge" : "";
    return {step,title:titles[step-1],count,max,claimable,materials:j.armorMaterial,route,
      label:route === "bag/gear" ? "보관함에서 착용" : "대장간에서 강화",
      reward:rewards[step-1],gauge:j.gauge,canBoss:canBoss(s)};
  }

  const canBoss = s => active(s) && s.firstJourney.claimed===3 && !s.firstJourney.wins &&
    s.firstJourney.gauge===8 && s.mapHunt?.run?.firstJourney!=="boss";

  function claim(s, arg, blades) {
    const g = guide(s);
    if (!g?.claimable || String(arg)!==String(g.step)) return {message:"현재 가이드 조건을 확인하세요."};
    if (!natural(s.gold + g.reward)) return {message:"골드 보유 한도를 확인하세요."};
    const j = s.firstJourney;
    if (g.step === 2) {
      addGear(s,blades,"weapon");
      queueNotice(j,"woodSword");
    }
    if (g.step === 4) {
      addGear(s,blades,"armor");
      queueNotice(j,"woodArmor");
    }
    if (g.step === 5) {
      queueNotice(j,"trainingOpen");
      j.autoField = false;
      const rack = blades.state(s);
      rack.items = rack.items.filter(i=>!i.firstJourneyEmpty);
      rack.armors = rack.armors.filter(i=>!i.firstJourneyEmpty);
      if (s.mapHunt?.run?.firstJourney === "field") s.mapHunt.run = null;
    }
    j.claimed = g.step;
    s.gold += g.reward;
    return {ok:true,message:g.step+"번 완료 · "+g.reward+"G"+(g.step===2?" · 나무검":g.step===4?" · 나무갑옷":""),kind:"loot"};
  }

  function armorWork(s, item) {
    if (!active(s) || item?.firstForestItem !== "woodArmor-1" || item.level !== 0) return null;
    return s.bladeForge.armorEquipped !== item.id ? "나무갑옷을 먼저 착용하세요." :
      !s.firstJourney.armorMaterial ? "흉갑 강화 재료가 필요합니다." : "";
  }
  const requiredItem = (s,item) => active(s) && !!item?.firstForestItem;
  const protectedReason = "첫 여정에 필요한 장비입니다.";

  function validRack(s) {
    if (!active(s)) return true;
    const {items,armors}=s.bladeForge??{};
    if (!Array.isArray(items) || !Array.isArray(armors)) return false;
    const claimed=s.firstJourney.claimed;
    return items.filter(i=>i?.firstForestItem==="woodSword-1").length===Number(claimed>=2) &&
      armors.filter(i=>i?.firstForestItem==="woodArmor-1").length===Number(claimed>=4);
  }

  function act(s, action, arg) {
    const j = s.firstJourney;
    if (!j || j.claimed !== 5) return { message: "이미 완료했거나 아직 열리지 않은 훈련입니다." };
    if (action === "firstJourneyTrain") {
      if (j.attack >= max || String(arg) !== String(j.attack)) return { message: "현재 훈련 단계를 다시 확인하세요." };
      if (s.gold < cost) return { message: "훈련에 골드 " + cost + "G가 필요합니다." };
      s.gold -= cost;
      j.attack += 1;
      return { ok: true, message: "공격 훈련 " + j.attack + "/" + max + " · 공격력 +1", kind: "info" };
    }
    if (String(arg) !== "6" || j.attack !== max) return { message: "공격 훈련 5회를 먼저 마치세요." };
    if (!natural(s.gold + reward)) return { message: "보상을 받을 수 있는 골드 한도를 확인하세요." };
    j.claimed = 6;
    s.gold += reward;
    return { ok: true, message: "6번 완료 · " + reward + "G 획득", kind: "loot" };
  }

  function training(s, game, artwork) {
    const j = s.firstJourney;
    const hero = game.mapSnapshot(s);
    const summarize = item => ({ name: game.blades.name(item), level: item.level, art: artwork(item) });
    return {
      count: j.attack, max, cost, reward, claimed: j.claimed === 6, gold: s.gold,
      canTrain: j.claimed === 5 && j.attack < max && s.gold >= cost,
      canClaim: j.claimed === 5 && j.attack === max,
      weapon: summarize(game.blades.current(s)), armor: summarize(game.blades.currentArmor(s)),
      attack: hero.attack, nextAttack: hero.attack + Number(j.attack < max),
      defense: hero.defense, armorRating: hero.bladeCombat.armorRating,
    };
  }

  return {active,canJoin,join,valid,validRack,guide,canBoss,claim,notice,queueNotice,confirmNotice,armorWork,requiredItem,protectedReason,act,training};
})();
if (typeof module !== "undefined") module.exports = FirstJourney;
