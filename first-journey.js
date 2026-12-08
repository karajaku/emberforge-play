"use strict";

const FirstJourney = (() => {
  const max = 5, cost = 3;
  // Cards 6~8 (docs/first-journey-next/plan.md §4): one training each, in this order. effect: raw equipment units a step adds
  // (attack to the weapon, life to the sealed flat health, guard to the armour rating). last: the last card shipped.
  const drills = ["attack", "life", "guard"], last = 8;
  const effect = Object.freeze({attack:1, life:12, guard:15});
  const drillNames = {attack:"공격 수련", life:"체력 수련", guard:"방어 수련"};
  // One reward a card (reward-button plan v1.4 §0.1): card 8 gives the hammer alone, cards 6·7 their gold.
  const drillRewards = [10, 10, 0];
  const spares = ["stoneHammer-1"];
  const stepsOf = j => ({attack:j?.attack ?? 0, life:j?.life ?? 0, guard:j?.guard ?? 0});
  // What the trainings add to the hero, in raw equipment units. BladeRules.skills is the one place that adds them.
  const trained = s => { const n = stepsOf(s?.firstJourney); return {attack:effect.attack*n.attack, life:effect.life*n.life, guard:effect.guard*n.guard}; };
  // Cards 2 and 4 give their gear alone (plan v1.4 §0.1).
  const rewards = [30, 0, 10, 0, 30];
  const titles = ["맨손으로 이끼숲 도착", "일반 적 처치", "나무검 장착", "첫 보스 토벌", "나무갑옷 입고 강화"];
  const natural = value => Number.isSafeInteger(value) && value >= 0;
  const noticeOrder = ["woodSword", "bossWon", "forgeOpen", "woodArmor", "trainingOpen", "stoneHammer", "worldOpen"];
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
    const unlocked = [j.claimed >= 2, j.wins === 1, j.wins === 1, j.claimed >= 4, j.claimed >= 5, j.claimed >= 8, j.forest === 2];
    return j.version === 2 && Array.isArray(j.notices) && j.notices.length <= noticeOrder.length &&
      j.notices.every((key,index) => {
        const position = noticeOrder.indexOf(key);
        return unlocked[position] && (index === 0 || position > noticeOrder.indexOf(j.notices[index-1]));
      });
  }
  // Cards 1~5: the boss gauge, the forced wooden gear and the claim cards on the forest.
  const active = s => s?.firstJourney?.version === 2 && s.firstJourney.claimed < 5;
  // The food-free moss forest (plan §2): cards 1~5, and a save that claimed card 5 under these rules (forest 1) until
  // the player opens the adventure map (forest 2). A save without the mark keeps the rules it was made under.
  const fieldOpen = s => active(s) || (s?.firstJourney?.version === 2 && s.firstJourney.forest === 1);
  // The onboarding story and the lesson hints wait for the forest to close.
  const worldClosed = s => fieldOpen(s);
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
    return item;
  }

  function valid(j) {
    const drill = (value, from) => value === undefined ? j.claimed <= from :
      Number.isSafeInteger(value) && value >= 1 && value <= max && j.claimed >= from && (j.claimed === from || value === max);
    if (!j || !natural(j.claimed) || j.claimed > last || !natural(j.attack) || j.attack > max ||
        (j.claimed >= 6 && j.attack !== max) || (j.claimed < 5 && j.attack !== 0) ||
        !drill(j.life, 6) || !drill(j.guard, 7) ||
        (j.forest !== undefined && (![1,2].includes(j.forest) || j.version !== 2 || j.claimed < 5 || (j.forest === 2 && j.claimed !== last))) ||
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
    if (!active(s)) return fieldOpen(s) ? fieldGuide(s) : null;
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

  // Cards 6~8 on the open forest: a card that points to the forge, then the card that opens the adventure map.
  // No gauge and no boss (plan §2 rule 4): gauge is null so the forest draws neither.
  function fieldGuide(s) {
    const j = s.firstJourney, shared = {materials:0, gauge:null, canBoss:false, claimable:false};
    if (j.claimed === last) return {...shared, step:last, kind:"open", title:"첫 여정 " + last + "/" + last, count:1, max:1, route:"", label:"모험 지도 열기", reward:0};
    const key = drills[j.claimed - 5], count = stepsOf(j)[key];
    // The reward is taken on the forest's card (tutorial-guide plan §5.4): five steps make the card claimable.
    return {...shared, claimable:count === max, step:j.claimed + 1, kind:"drill", drill:key, title:drillNames[key], count, max, route:"forge", label:"대장간에서 수련", reward:drillRewards[j.claimed - 5]};
  }

  const canBoss = s => active(s) && s.firstJourney.claimed===3 && !s.firstJourney.wins &&
    s.firstJourney.gauge===8 && s.mapHunt?.run?.firstJourney!=="boss";

  function claim(s, arg, blades) {
    const g = guide(s);
    // Cards 1~5 only. A finished drill's card is claimable too, and act() pays it (card 8 brings its three items there).
    if (!g?.claimable || g.kind || String(arg)!==String(g.step)) return {message:"현재 가이드 조건을 확인하세요."};
    if (!natural(s.gold + g.reward)) return {message:"골드 보유 한도를 확인하세요."};
    const j = s.firstJourney;
    // Card 2 counts from its own start (user, 2026-12-09): from here kills holds the kills since card 1 was taken,
    // and card 2's progress is the only place that reads it.
    if (g.step === 1) j.kills = 0;
    if (g.step === 2) {
      addGear(s,blades,"weapon");
      queueNotice(j,"woodSword");
    }
    if (g.step === 4) {
      addGear(s,blades,"armor");
      queueNotice(j,"woodArmor");
    }
    if (g.step === 5) {
      // The moss forest stays open through the cards shipped so far: the map in progress goes on.
      queueNotice(j,"trainingOpen");
      j.forest = 1;
      const rack = blades.state(s);
      rack.items = rack.items.filter(i=>!i.firstJourneyEmpty);
      rack.armors = rack.armors.filter(i=>!i.firstJourneyEmpty);
    }
    j.claimed = g.step;
    s.gold += g.reward;
    return {ok:true,message:g.step+"번 완료 · "+(g.step===2?"나무검":g.step===4?"나무갑옷":g.reward+"G"),kind:"loot"};
  }

  function armorWork(s, item) {
    if (!active(s) || item?.firstForestItem !== "woodArmor-1" || item.level !== 0) return null;
    return s.bladeForge.armorEquipped !== item.id ? "나무갑옷을 먼저 착용하세요." :
      !s.firstJourney.armorMaterial ? "흉갑 강화 재료가 필요합니다." : "";
  }
  // Marked gear stays until card 10 (plan §4.8): salvage, sale, rebirth, ember work and a destroying enhancement refuse it.
  const requiredItem = (s,item) => !!s?.firstJourney && s.firstJourney.claimed < 10 && !!item?.firstForestItem;
  const protectedReason = "첫 여정에 필요한 장비입니다.";

  function validRack(s) {
    const {items,armors}=s.bladeForge??{};
    if (!Array.isArray(items) || !Array.isArray(armors)) return !active(s);
    const claimed=s.firstJourney.claimed, count = mark => [...items,...armors].filter(i=>i?.firstForestItem===mark).length;
    // Card 8's hammer: none before it, exactly one while it is protected.
    if (spares.some(mark => claimed < last ? count(mark) : count(mark) !== 1)) return false;
    // The spare sword and armour card 8 gave before plan v1.4: none before it, at most one each after.
    if (["woodSword-2", "woodArmor-2"].some(mark => claimed < last ? count(mark) : count(mark) > 1)) return false;
    if (!active(s)) return count("woodSword-1") <= 1 && count("woodArmor-1") <= 1;
    return items.filter(i=>i?.firstForestItem==="woodSword-1").length===Number(claimed>=2) &&
      armors.filter(i=>i?.firstForestItem==="woodArmor-1").length===Number(claimed>=4);
  }

  function act(s, action, arg, blades) {
    const j = s.firstJourney, key = j && drills[j.claimed - 5];
    if (!key) return { message: "이미 완료했거나 아직 열리지 않은 훈련입니다." };
    const count = stepsOf(j)[key], attack = key === "attack";
    if (action === "firstJourneyTrain") {
      if (count >= max || String(arg) !== String(count)) return { message: "현재 훈련 단계를 다시 확인하세요." };
      if (s.gold < cost) return { message: "훈련에 골드 " + cost + "G가 필요합니다." };
      s.gold -= cost;
      j[key] = count + 1;
      return { ok: true, trained: key, kind: "info", message: attack ? "공격 훈련 " + j.attack + "/" + max + " · 공격력 +1" :
        drillNames[key] + " " + j[key] + "/" + max + (key === "life" ? " · 최대 체력 증가" : " · 받는 피해 감소") };
    }
    const step = j.claimed + 1, reward = drillRewards[j.claimed - 5];
    if (String(arg) !== String(step) || count !== max) return { message: attack ? "공격 훈련 5회를 먼저 마치세요." : drillNames[key] + " 5회를 먼저 마치세요." };
    if (!natural(s.gold + reward)) return { message: "보상을 받을 수 있는 골드 한도를 확인하세요." };
    if (step === last) {
      // One save: the hammer and its notice. No partial grant.
      const rack = blades.state(s);
      if (rack.items.length + 1 > 120) return { message: "보관함에 돌머리망치를 넣을 자리가 필요합니다." };
      addGear(s, blades, "weapon", {id:"stoneHammer-1"}).weaponKind = "mace";
      if (j.version === 2) queueNotice(j, "stoneHammer");
    }
    j.claimed = step;
    s.gold += reward;
    return { ok: true, message: step + "번 완료 · " + (step === last ? "돌머리망치 획득" : reward + "G 획득"), kind: "loot" };
  }

  // The card after card 8 (plan §2 rule 6): one save closes the moss forest and opens the food maps.
  function openWorld(s, arg) {
    const j = s.firstJourney;
    if (j?.version !== 2 || j.forest !== 1 || j.claimed !== last || String(arg) !== String(last))
      return { message: "이미 열었거나 아직 열 수 없습니다." };
    j.forest = 2;
    j.autoField = false;
    if (s.mapHunt?.run?.firstJourney) s.mapHunt.run = null;
    // The moss forest's last result goes with it: the story and the chapter 1 guide read mapHunt.last as "a food map was played".
    if (s.mapHunt?.last?.firstJourney) s.mapHunt.last = null;
    queueNotice(j, "worldOpen");
    return { ok: true, message: "모험 지도 개방", kind: "info" };
  }

  // The drill scene's numbers, in the units the map fights in (plan §4.5): the hero a map would bind right now.
  function mapValues(s, game) {
    const rev = game.mapRules.revisionFor(game.mapRules.pointsVersion), u = game.mapEquations.units(rev);
    const {lifeParts, ...snapshot} = game.mapSnapshot(s, {armorRule:2, heroLevel:game.heroLevel.BASE});
    const lv = game.heroLevel.resolve(s, "current");
    const hero = game.heroLevel.applyMap(game.mapRules.unitHero(snapshot, rev), lifeParts, lv.level, lv.counts, u), st = hero.bladeCombat;
    return {attack:hero.attack * (st.hitScale || 1), life:hero.hp,
      guard:game.mapEquations.mitigated(game.mapEquations.threatAt(1, rev).normal, st.armorRating || 0, st.defense, u.rating)};
  }

  function training(s, game, artwork) {
    const j = s.firstJourney, steps = stepsOf(j);
    const hero = game.mapSnapshot(s);
    const summarize = item => ({ name: game.blades.name(item), level: item.level, art: artwork(item) });
    const key = drills[j.claimed - 5] ?? null, count = key ? steps[key] : max;
    const values = mapValues(s, game);
    let next = null;
    if (key && count < max) {
      const after = {...s, firstJourney:{...j, [key]:count + 1}};
      next = mapValues(after, game)[key];
    }
    return {
      step: Math.min(last, j.claimed + 1), drill: key, title: key ? drillNames[key] : null, steps, values,
      now: key ? values[key] : null, next,
      count, max, cost, reward: key ? drillRewards[j.claimed - 5] : 0, claimed: !key, gold: s.gold,
      canTrain: !!key && count < max && s.gold >= cost,
      weapon: summarize(game.blades.current(s)), armor: summarize(game.blades.currentArmor(s)),
      attack: hero.attack, nextAttack: hero.attack + Number(key === "attack" && j.attack < max),
      defense: hero.defense, armorRating: hero.bladeCombat.armorRating,
    };
  }

  return {active,fieldOpen,worldClosed,last,drills,effect,spares,stepsOf,trained,canJoin,join,valid,validRack,guide,canBoss,claim,notice,queueNotice,confirmNotice,armorWork,requiredItem,protectedReason,act,openWorld,training,mapValues};
})();
if (typeof module !== "undefined") module.exports = FirstJourney;
