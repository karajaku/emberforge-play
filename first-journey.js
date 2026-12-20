"use strict";

const FirstJourney = (() => {
  const T = typeof module !== "undefined" ? require("./tutorial-modules.js") : TutorialModules;
  const tutorialKey = g => g.growth ? "growth." + g.step : g.kind === "open" ? "fj.open" : "fj." + g.step;
  const max = 5, cost = 3;
  // Cards 6~8 (docs/first-journey-next/plan.md §4): one training each, in this order. effect: raw equipment units a step adds
  // (attack to the weapon, life to the sealed flat health, guard to the armour rating). last: the last card shipped.
  const drills = ["attack", "life", "guard"], last = 8;
  const effect = Object.freeze({attack:1, life:12, guard:15});
  // One reward a card (reward-button plan v1.4 §0.1): card 8 gives the hammer alone, cards 6·7 their gold.
  const drillKey = (j, step = j.claimed + 1) => j.growth ? "growth." + (step + 2) : "fj." + step;
  // Diamond loads later than this module in the browser. Resolve it only at settlement time.
  const diamonds = () => typeof module !== "undefined" ? require("./diamond.js") : Diamond;
  const rewardKind = key => T.get(key)?.rewardKind === "diamond" ? "diamond" : "gold";
  const rewardDisplay = key => rewardKind(key) === "diamond" ? {rewardKind:"diamond"} : {};
  const drillReward = j => T.get(drillKey(j)).reward;
  function rewardBlocked(s, key, amount) {
    if (rewardKind(key) === "gold") return natural(s.gold + amount) ? "" : "골드 보유 한도를 확인하세요.";
    const reason = diamonds().guideLimit(s, amount, 1);
    return reason === "diamondHistory" ? "다이아 수령 기록 한도에 도달했습니다." :
      reason ? "다이아 보유 한도에 도달했습니다. 다이아를 사용하고 받으세요." : "";
  }
  function payReward(s, key, amount) {
    if (rewardKind(key) === "diamond") {
      if (amount) diamonds().creditGuide(s, "journey", key, amount);
      return "다이아 " + amount;
    }
    s.gold += amount;
    return amount + "G";
  }
  const drillName = j => T.state(drillKey(j)).title;
  const spares = ["stoneHammer-1"];
  const stepsOf = j => ({attack:j?.attack ?? 0, life:j?.life ?? 0, guard:j?.guard ?? 0});
  function trainingSteps(s) {
    const legacy = stepsOf(s?.firstJourney), field = s?.fieldGrowth?.steps;
    return field ? Object.fromEntries(drills.map(key => [key, Math.max(legacy[key], field[key])])) : legacy;
  }
  // Both training entry points share a total per skill. BladeRules.skills adds the resulting bonus once.
  const trained = s => {
    const n = trainingSteps(s);
    return {attack:effect.attack*n.attack, life:effect.life*n.life, guard:effect.guard*n.guard};
  };
  // Cards 1~5 (docs/first-journey-craft/plan.md §3): card 1 gives the first ember alone, cards 2~5 their gold. The sum stays
  // 70G, the gold of the cards before, so the graduate's wallet does not move (§3.2).
  const rewards = () => Array.from({length:5}, (_, i) => T.get("fj." + (i + 1))?.reward);
  const titles = () => Array.from({length:5}, (_, i) => T.state("fj." + (i + 1)).title);
  // The boss gauge (plan §4.1): the one place its size is written. Rules, save checks, screens and tools read this.
  const gaugeMax = 3;
  const growthGauge = 5;
  // Saves made before the first-ember journey (claimed 5 or more, never migrated) may keep a gauge up to their old size.
  const legacyGauge = 8;
  // The first journey's boss (plan §6.2, recommendation ①, measured in docs/first-journey-craft/balance-measure.md §6):
  // t0 the seconds a hero without the craft line needs, phi the boss's basic-hit interval over 3696 ms, sigma the share of
  // the hero's maximum health one basic hit takes after mitigation, skill the announced skill over the basic hit.
  // docs/first-craft-cards/plan.md §5.6: t0 28 → 26 with sigma 0.055 → 0.059 (the same ratio), so the guard card's win
  // ends inside 30 seconds and the hero without a line still loses (pre-measure.md P2, 42 cells × 800 fights).
  const bossFit = Object.freeze({t0: 26, phi: .12, sigma: .059, skill: 1.6});
  // The first journey's ember (plan §5): kept apart from the ember wallet, it writes one line on the wooden sword. The line
  // is the card the player picks of these three, always the same three in this order (docs/first-craft-cards/plan.md §4):
  // FJ01 a harder hit (+10), FJ02 a quicker swing (+125%), FJ03 a lighter blow taken (−50%).
  const craft = Object.freeze({item: "woodSword-1", cards: Object.freeze(["FJ01", "FJ02", "FJ03"])});
  const craftLine = m => craft.cards.includes(m?.key);
  // (b) of PD condition 2, kept for all three cards (docs/first-craft-cards/plan.md §8.1): opening the adventure map turns
  // the line into the ordinary weapon line of the same meaning at tier 1's top.
  const settled = Object.freeze({
    FJ01: Object.freeze({key: "PN01", tier: 1, value: 18}),
    FJ02: Object.freeze({key: "SN01", tier: 1, value: 1.5}),
    FJ03: Object.freeze({key: "SN08", tier: 1, value: 0.2}),
  });
  const natural = value => Number.isSafeInteger(value) && value >= 0;
  // woodSword, forgeOpen and woodArmor belong to saves from before the first-ember journey; new saves never queue them.
  const noticeOrder = ["woodSword", "bossWon", "forgeOpen", "woodArmor", "trainingOpen", "stoneHammer", "worldOpen", "craftSettled"];
  const legacyNotices = ["woodSword", "forgeOpen", "woodArmor"];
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
    const legacy = j.ember === undefined;
    const unlocked = [legacy && j.claimed >= 2, j.wins === 1, legacy && j.wins === 1, legacy && j.claimed >= 4, j.claimed >= 5,
      j.claimed >= 8, j.forest === 2, !legacy && j.forest === 2];
    return j.version === 2 && Array.isArray(j.notices) && j.notices.length <= noticeOrder.length &&
      j.notices.every((key,index) => {
        const position = noticeOrder.indexOf(key);
        return unlocked[position] && (index === 0 || position > noticeOrder.indexOf(j.notices[index-1]));
      });
  }
  // Cards 1~5: the boss gauge, the forced wooden gear and the claim cards on the forest.
  const active = s => s?.firstJourney?.version === 2 && s.firstJourney.claimed < 5;
  // The journey is finished and the adventure map opened (the one reading of it: the guarantee map, the save check, the title).
  const graduated = s => s?.firstJourney?.version === 2 && s.firstJourney.forest === 2;
  // The food-free moss forest (plan §2): cards 1~5, and a save that claimed card 5 under these rules (forest 1) until
  // the player opens the adventure map (forest 2). A save without the mark keeps the rules it was made under.
  const fieldOpen = s => active(s) || (s?.firstJourney?.version === 2 && s.firstJourney.forest === 1);
  // The onboarding story and the lesson hints wait for the forest to close.
  const worldClosed = s => fieldOpen(s);
  const canJoin = s => !!s?.firstForest;

  // Only the new-player entry opts in. Older saves, including firstForest imports,
  // keep the journey whose rewards they have already received.
  const startGrowth = (game, now) => join(null, game, now, true);
  const growing = s => s?.firstJourney?.growth === 1 && fieldOpen(s);
  function join(s, game, now = Date.now(), growth = false) {
    const f = s?.firstForest;
    const next = game.freshJourney(now);
    next.gold = s?.gold ?? 0;
    if (s?._save) next._save = s._save;
    // The old forge record is structural. The working gear lives in the standard rack.
    delete next.weapon.recordId;
    delete next.weapon.journeyBlade;
    delete next.armor.journeyArmor;
    const claimed = f?.claimed ?? 0;
    // A first-forest save is read in the shape of the cards before the first-ember journey, then moved like any of those
    // saves (plan §9.2). A new save is that shape at card 0.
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
    if (growth) {
      delete next.firstJourney.armorMaterial;
      Object.assign(next.firstJourney,{growth:1,ember:0,notices:[]});
    } else if (claimed < 5) migrate(next, game.blades);
    return next;
  }

  // A save of cards 1~5 from before the first-ember journey (no ember mark). Read once, on load (plan §9.2).
  const needsMigration = s => s?.firstJourney?.version === 2 && s.firstJourney.growth === undefined &&
    s.firstJourney.claimed < 5 && s.firstJourney.ember === undefined;
  // Old cards: 1 bare-handed arrival · 2 three kills (wooden sword) · 3 wear it · 4 the first boss (wooden armour) · 5 enhance
  // the armour. Old 0 and 1 stay; 2~4 become 2 (3 and 5 complete themselves from runs and wins). The sword is worn, the
  // wooden armour goes and the empty armour slot is worn again. No reward is paid back (user, 2026-12-09).
  function migrate(s, blades) {
    if (!needsMigration(s)) return false;
    const j = s.firstJourney, rack = blades.state(s), old = j.claimed;
    const sword = rack.items.find(i => i.firstForestItem === craft.item) ?? addGear(s, blades, "weapon");
    const worn = rack.items.find(i => i.id === rack.equipped);
    if (!worn || worn.firstJourneyEmpty) rack.equipped = sword.id;
    rack.armors = rack.armors.filter(i => i.firstForestItem !== "woodArmor-1");
    if (!rack.armors.some(i => i.id === rack.armorEquipped)) rack.armorEquipped = rack.armors.find(i => i.firstJourneyEmpty)?.id ?? rack.armors[0]?.id;
    j.claimed = Math.min(old, 2);
    j.ember = old >= 1 ? 1 : 0;
    if (old < 2) { j.runs = 0; j.wins = 0; delete j.resumeBoss; }
    j.gauge = Math.min(j.gauge, gaugeMax);
    delete j.armorMaterial;
    if (j.notices) j.notices = j.notices.filter(key => !legacyNotices.includes(key));
    // A map of the old forest in progress was sealed with the old gear (and an old boss carries no fitted numbers).
    if (s.mapHunt?.run?.firstJourney) s.mapHunt.run = null;
    // An old lost boss result has no record of the elder's health (plan §10.1); it goes, as a result shown once.
    const last = s.mapHunt?.last;
    if (last?.firstJourney === "boss" && !last.won && !last.retreated && last.boss === undefined) s.mapHunt.last = null;
    return true;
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

  // Growth uses claimed 0..4 for empty / dropped / equipped / dropped / equipped.
  // The boss and craft use wins and ember. After the practice reward, the
  // original three drills can share the same counters and settlement rules.
  function growthStep(j) {
    if (j.claimed >= 5) return j.claimed + 3;
    if (!j.wins) return j.claimed + 1;
    return j.ember === 1 ? 6 : 7;
  }
  function validGrowth(j) {
    if (j.growth !== 1 || j.version !== 2 || j.resumeBoss !== undefined ||
        j.armorMaterial !== undefined || typeof j.autoField !== "boolean" ||
        j.runs > 1 || (j.claimed < 4 && j.runs) || (j.claimed >= 5) !== (j.forest !== undefined) ||
        (j.wins ? ![1,2].includes(j.ember) : j.ember !== 0) ||
        (j.claimed >= 5 && j.ember !== 2)) return false;
    const step = growthStep(j);
    const gate = step===3 ? j.kills : (step===4 || (step===5 && !j.runs)) ? growthGauge : 0;
    return j.gauge===gate && (step===1 ? j.kills<3 : step===2 ? j.kills>=3 :
      step===3 ? j.kills<growthGauge : step<=6 ? j.kills>=growthGauge : step===7 || j.kills>=3);
  }
  const lessonBoss = Object.freeze({hp:120,attack:4,skill:1,interval:1000,crafted:0});
  const lessonStats = key => ({
    hit:key==="bare"?6:key==="FJ01"?20:10,
    beat:key==="FJ02"?Math.round(690/2.25):690,
    taken:key==="bare"||key==="sword"?4:key==="FJ03"?1:2,
  });
  function lesson(s) {
    if (!growing(s) || !active(s)) return undefined;
    const j=s.firstJourney;
    if (j.claimed<2) return "bare";
    if (j.claimed<4) return "sword";
    if (j.ember!==2) return "armor";
    return s.bladeForge.items.find(i=>i.firstForestItem===craft.item)?.mods.find(craftLine)?.key;
  }
  function growthGuide(s) {
    const j=s.firstJourney, step=growthStep(j);
    const key = "growth." + step, {title,label = ""} = T.state(key);
    if (step>=8) {
      const g=fieldGuide(s);
      return {...g,step,arg:g.step,growth:true,gaugeMax:growthGauge,title,label};
    }
    const [max,route=""] = [[3],[1,"bag/gear"],[growthGauge],[1,"bag/gear"],[1],[1,"ember"],[3]][step-1];
    const count=max>1 ? Math.min(j.kills,max) : 0;
    return {step,arg:step,growth:true,title,count,max,route,label,
      reward:T.get(key).reward ?? 0,...rewardDisplay(key),claimable:step===7&&count===max,ember:0,
      gauge:step>=3&&step<=5?j.gauge:null,gaugeMax:growthGauge,button:buttonState(s),canBoss:canBoss(s)};
  }
  function growthDrop(s,before,blades) {
    const j=s.firstJourney, weapon=j.claimed===0;
    if (!weapon && j.claimed!==2) return null;
    const need=weapon?3:growthGauge;
    if (before>=need || j.kills<need) return null;
    addGear(s,blades,weapon?"weapon":"armor");
    j.claimed++;
    return {index:need-before-1,item:growthGearReceipt(s,blades)};
  }
  // The fixed drop belongs to the first pack after the counter reset only.
  // Equipping closes that pack. Never infer a new drop from the next pack.
  function growthGearReceipt(s,blades) {
    const j=s.firstJourney, weapon=j.claimed===1;
    if (!weapon && j.claimed!==3) return null;
    const items=weapon?s.bladeForge.items:s.bladeForge.armors;
    const item=items.find(i=>i.firstForestItem===(weapon?craft.item:"woodArmor-1"));
    return {type:weapon?"weapon":"armor",itemId:item.id,name:blades.name(item),
      rarity:"normal",count:1,icon:weapon?"wood-sword":"wood-armor"};
  }
  function growthAllowed(s,act,arg) {
    if (!growing(s)) return true;
    const step=growthStep(s.firstJourney);
    switch (act) {
      case "artisanChoose": return s.artisanCache?.status==="pending"; // A pre-reset choice gates entry.
      case "mapStart": case "mapStep": case "mapFirstBoss": case "firstJourneyNotice": return true;
      case "bladeEquip": case "bladeArmorEquip": case "forgeItemEquip": {
        if (step!==2 && step!==4) return false;
        if ((act==="bladeEquip" && step!==2) || (act==="bladeArmorEquip" && step!==4)) return false;
        const items=step===2?s.bladeForge.items:s.bladeForge.armors;
        const id=act==="forgeItemEquip"?arg?.id:arg;
        return items.some(it=>it.id===id && it.firstForestItem===(step===2?craft.item:"woodArmor-1"));
      }
      case "affixUse": return step===6 && arg?.n===1 && arg.fit===undefined;
      case "firstJourneyGuide": return step===7;
      case "firstJourneyTrain": case "firstJourneyClaim": return step>=8 && step<=10;
      case "firstJourneyOpen": return step===11;
      default: return false;
    }
  }
  // Changing the loadout starts a fresh encounter, never a partial kill on the old clock.
  function growthChanged(s,act) {
    const j=s.firstJourney;
    if (["forgeItemEquip","bladeEquip","bladeArmorEquip"].includes(act)) {
      j.claimed++;
      const rack=s.bladeForge, weapon=j.claimed===2;
      const key=weapon?"items":"armors";
      rack[key]=rack[key].filter(i=>!i.firstJourneyEmpty);
      if (weapon) j.kills=0;
    } else if (act==="affixUse") j.kills=0;
    else if (act!=="firstJourneyGuide") return;
    if (s.mapHunt?.run?.firstJourney==="field") s.mapHunt.run=null;
  }

  function valid(j) {
    const drill = (value, from) => value === undefined ? j.claimed <= from :
      Number.isSafeInteger(value) && value >= 1 && value <= max && j.claimed >= from && (j.claimed === from || value === max);
    if (!j || !natural(j.claimed) || j.claimed > last || !natural(j.attack) || j.attack > max ||
        (j.claimed >= 6 && j.attack !== max) || (j.claimed < 5 && j.attack !== 0) ||
        !drill(j.life, 6) || !drill(j.guard, 7) ||
        (j.forest !== undefined && (![1,2].includes(j.forest) || j.version !== 2 || j.claimed < 5 || (j.forest === 2 && j.claimed !== last))) ||
        !natural(j.kills) || !natural(j.runs) || ![0,1].includes(j.wins) || j.runs < j.wins || (j.claimed >= 5 && !j.wins)) return false;
    if (!validNotices(j)) return false;
    if (j.growth!==undefined) return validGrowth(j);
    // A save from before the first-ember journey that had already taken card 5: the old armour material, spent.
    if (j.ember === undefined) {
      if (j.claimed < 5 || j.armorMaterial !== 0 || j.resumeBoss !== undefined) return false;
      if (j.version === 1) return true;
      return j.version === 2 && natural(j.gauge) && j.gauge <= legacyGauge && typeof j.autoField === "boolean";
    }
    // plan §9.3: the ember follows card 1, the craft card 4, the boss button card 2 (so no run before it), the win card 5.
    return j.version === 2 && [0,1,2].includes(j.ember) && j.armorMaterial === undefined &&
      (j.claimed >= 1) === (j.ember >= 1) && (j.claimed < 4 || j.ember === 2) && (j.claimed < 3 || j.runs >= 1) &&
      (j.claimed >= 2 || (j.runs === 0 && j.wins === 0)) &&
      natural(j.gauge) && j.gauge <= gaugeMax && typeof j.autoField === "boolean" &&
      (j.resumeBoss === undefined || ([2,3,4].includes(j.claimed) && j.wins === 0 && j.runs > 0 &&
        j.resumeBoss?.hero > 0 && j.resumeBoss.hero <= 1 && j.resumeBoss?.enemy > 0 && j.resumeBoss.enemy <= 1 &&
        natural(j.resumeBoss.seed) && j.resumeBoss.seed <= 4294967295));
  }

  // Cards 1~5 (plan §3.1). Every card is judged on the state, and is taken in order (claim takes claimed + 1 only).
  // count/max: 1 arrival · 2 kills since card 1 · 3 a boss fight started with the button · 4 the first ember used · 5 the win.
  // route "ember": card 4 points to the forge's ember bench (the screen leads there; plan §3.1 row 4).
  // ember: what the card gives besides gold (card 1, one first ember). button: buttonState(s), the boss button's row.
  function guide(s) {
    if (growing(s)) return growthGuide(s);
    if (!active(s)) return fieldOpen(s) ? fieldGuide(s) : null;
    const j = s.firstJourney, step = j.claimed + 1;
    const [count, max] = [
      [1,1], [Math.min(j.kills,3),3], [Number(j.runs >= 1),1], [Number(j.ember === 2),1], [j.wins,1],
    ][step-1];
    const claimable = count === max && s.mapHunt?.run?.firstJourney !== "boss";
    const route = step === 4 && !count ? "ember" : "";
    return {step,title:T.state("fj." + step).title,count,max,claimable,route,label:route ? T.state("fj." + step).label : "",
      reward:T.get("fj." + step).reward,...rewardDisplay("fj." + step),ember:Number(step === 1),gauge:j.gauge,gaugeMax,button:buttonState(s),canBoss:canBoss(s)};
  }

  // Cards 6~8 on the open forest: a card that points to the forge, then the card that opens the adventure map.
  // No gauge and no boss (plan §2 rule 4): gauge is null so the forest draws neither.
  function fieldGuide(s) {
    const j = s.firstJourney, shared = {gauge:null, gaugeMax, button:"hidden", canBoss:false, claimable:false, ember:0};
    if (j.claimed === last) {
      const {title,label} = T.state(j.growth ? "growth.11" : "fj.open");
      return {...shared,step:last,kind:"open",title,count:1,max:1,route:"",label,reward:0};
    }
    const key = drills[j.claimed - 5], count = stepsOf(j)[key];
    // The reward is taken on the forest's card (tutorial-guide plan §5.4): five steps make the card claimable.
    return {...shared, claimable:count === max, step:j.claimed + 1, kind:"drill", drill:key, title:drillName(j), count, max, route:"forge", label:T.state(drillKey(j)).label, reward:drillReward(j), ...rewardDisplay(drillKey(j))};
  }

  // The boss button (plan §4.2), one table for the rules, the save check and the screen:
  //   "hidden"   no button: the elder has fallen, or cards 1~5 are over
  //   "fighting" a boss fight is on
  //   "charging" ① the gauge is not full (a locked button, `처치 n/3`)
  //   "waiting"  ② the gauge is full but card 2 is not taken (still locked; the white bubble "가이드 2 완료 시 도전 가능")
  //   "ready"    ③ the gauge is full and card 2 is taken (cards 3~5 on, the elder alive): it can be pressed
  function buttonState(s) {
    const j = s?.firstJourney;
    if (!active(s) || j.wins === 1) return "hidden";
    if (s.mapHunt?.run?.firstJourney === "boss") return "fighting";
    if (growing(s)) return j.claimed<2?"hidden":j.gauge<growthGauge?"charging":j.claimed===4?"ready":"waiting";
    if (j.gauge < gaugeMax) return "charging";
    return j.claimed < 2 ? "waiting" : "ready";
  }
  const canBoss = s => buttonState(s) === "ready";
  // A boss fight in progress was started from row ③: the save check asks the same of a stored boss map (plan §4.3).
  const bossRunAllowed = j => (j?.growth ? j.claimed===4 && j.runs===1 : [2,3,4].includes(j?.claimed)) && j.wins === 0 && j.gauge === 0;
  // The defeat result of the first journey's boss (plan §10.3): "craft" while the first ember is held (the 검 세공 button),
  // "applied" when the sword was crafted during that fight (a line, no button), null otherwise.
  function defeatAction(s) {
    const j = s?.firstJourney, last = s?.mapHunt?.last;
    if (!active(s) || last?.firstJourney !== "boss" || last.won || last.retreated) return null;
    return j.ember === 1 ? "craft" : j.ember === 2 ? "applied" : null;
  }
  // The boss fight now on was bound before the sword was crafted: the craft counts from the next fight (plan §7).
  const craftDeferred = s => s?.mapHunt?.run?.firstJourney === "boss" && s.firstJourney?.ember === 2 &&
    s.mapHunt.run.journeyBoss?.crafted === 0;
  // The save the fitted boss is sized on: the same save with the first-ember line taken off every sword (plan §6.2 bare).
  function withoutCraft(s) {
    const rack = s.bladeForge, strip = item => item?.mods?.some(craftLine) ?
      {...item, mods:item.mods.filter(m => !craftLine(m))} : item;
    return {...s, bladeForge:{...rack, items:rack.items.map(strip)}};
  }
  const crafted = s => (s?.bladeForge?.items ?? []).some(item => item?.mods?.some(craftLine));
  // The same save with card `key` on the wooden sword in place of any first-ember line (docs/first-craft-cards/plan.md §9.1):
  // what the card screen and the result compare. Never stored.
  function withCard(s, key) {
    const bare = withoutCraft(s), def = {key, tier: 1};
    return {...bare, bladeForge:{...bare.bladeForge, items:bare.bladeForge.items.map(item => item?.firstForestItem === craft.item ?
      {...item, mods:[...(item.mods ?? []), {...def, value: cardValue(key)}]} : item)}};
  }
  // The cards' stored values live in AffixCraft.defs (fixed). Read when called, so the script order does not matter.
  const cardDef = key => (typeof module !== "undefined" ? require("./affix-craft.js") : AffixCraft).defs[key];
  const cardValue = key => cardDef(key).fixed;
  // Which card a graduate picked, found back from the sword's settled line (plan §8.3); null if that line is gone.
  function settledCard(s) {
    const sword = (s?.bladeForge?.items ?? []).find(item => item?.firstForestItem === craft.item);
    return craft.cards.find(k => sword?.mods?.some(m => m.key === settled[k].key && m.tier === 1 && m.value === settled[k].value)) ?? null;
  }

  function claim(s, arg, blades) {
    const g = guide(s);
    // Cards 1~5 only. A finished drill's card is claimable too, and act() pays it (card 8 brings its three items there).
    if (!g?.claimable || g.kind || String(arg)!==String(g.step)) return {message:"현재 가이드 조건을 확인하세요."};
    const key = tutorialKey(g), blocked = rewardBlocked(s, key, g.reward);
    if (blocked) return {message:blocked};
    const j = s.firstJourney;
    if (g.growth) {
      j.claimed=5;
      j.forest=1;
      return {ok:true,message:"공격 수련 개방 · "+payReward(s, key, g.reward)+" 획득",kind:"loot"};
    }
    // Card 2 counts from its own start (user, 2026-12-09): from here kills holds the kills since card 1 was taken,
    // and card 2's progress is the only place that reads it.
    if (g.step === 1) {
      j.kills = 0;
      j.ember = 1;
    }
    if (g.step === 5) {
      // The moss forest stays open through the cards shipped so far: the map in progress goes on.
      queueNotice(j,"trainingOpen");
      j.forest = 1;
      // The empty weapon slot goes; the empty armour slot stays (a rack needs an armour, plan §8.1).
      const rack = blades.state(s);
      if (rack.items.find(i=>i.id===rack.equipped)?.firstJourneyEmpty)
        rack.equipped = rack.items.find(i=>i.firstForestItem===craft.item)?.id ?? rack.equipped;
      rack.items = rack.items.filter(i=>!i.firstJourneyEmpty);
    }
    j.claimed = g.step;
    const receipt = payReward(s, key, g.reward);
    return {ok:true,message:g.step+"번 완료 · "+(g.step===1?"첫불씨":receipt+(g.rewardKind==="diamond"?" 획득":"")),kind:"loot"};
  }
  // Marked gear stays until card 10 (plan §4.8): salvage, sale, rebirth, ember work and a destroying enhancement refuse it.
  const requiredItem = (s,item) => !!s?.firstJourney && (s.firstJourney.growth?growing(s):s.firstJourney.claimed<10) && !!item?.firstForestItem;
  const protectedReason = "첫 여정에 필요한 장비입니다.";
  // pd-approval.md condition 1, its fallback fixed in advance: the crafted wood sword must win the fitted elder ≥95% at
  // every enhancement the journey reaches. the A-2 measurement of 2026-12-09 (docs/first-journey-craft) passed +0…+5 and missed
  // from +6 (the forge stops the protected sword at +11), so until the elder is beaten the sword stops at +5.
  const swordCap = 5;
  const swordCapReason = "고목왕을 이기기 전에는 나무검을 +" + swordCap + "까지만 강화할 수 있습니다.";
  const enhanceCap = (s, item) => s?.firstJourney?.version === 2 && s.firstJourney.wins === 0 &&
    item?.firstForestItem === craft.item && item.level >= swordCap ? swordCapReason : null;

  function validRack(s) {
    const {items,armors}=s.bladeForge??{};
    if (!Array.isArray(items) || !Array.isArray(armors)) return !active(s) && !growing(s);
    const claimed=s.firstJourney.claimed, count = mark => [...items,...armors].filter(i=>i?.firstForestItem===mark).length;
    // Card 8's hammer: none before it, exactly one while it is protected.
    const released=s.firstJourney.growth && graduated(s);
    if (spares.some(mark => claimed < last ? count(mark) : released ? count(mark)>1 : count(mark)!==1)) return false;
    // The spare sword and armour card 8 gave before plan v1.4: none before it, at most one each after.
    if (["woodSword-2", "woodArmor-2"].some(mark => claimed < last ? count(mark) : count(mark) > 1)) return false;
    // The first-ember line (plan §5.3): on the wooden sword only (AffixCraft.validLines), never on a save from before the
    // first-ember journey, at most one while the moss forest is open and only once the ember is used, and none once the
    // adventure map is open (PD condition 4: it became an ordinary line there). Any of the three cards counts as that line.
    const j = s.firstJourney, lines = [...items,...armors].filter(i=>i?.mods?.some(craftLine)).length;
    if (lines > (j.ember === 2 && j.forest !== 2 ? 1 : 0)) return false;
    if (growing(s)) {
      const rack=s.bladeForge, run=s.mapHunt?.run;
      const slot=(list,id,mark,from)=>{
        const equipped=list.find(i=>i.id===id);
        return count(mark)===Number(claimed>=from) &&
          (claimed>from ? equipped?.firstForestItem===mark : equipped?.firstJourneyEmpty===true);
      };
      return slot(items,rack.equipped,craft.item,1) && slot(armors,rack.armorEquipped,"woodArmor-1",3) &&
        lines===Number(j.ember===2) && (j.runs>j.wins)===(run?.firstJourney==="boss") &&
        (!run || (!!run.firstJourney && run.bankPoints===1 && run.lesson===lesson(s) &&
          !!run.practice===(j.ember===2 && claimed===4 && j.kills===run.kills) &&
          run.hero?.bladeId===rack.equipped && run.hero?.armorId===rack.armorEquipped));
    }
    if (!active(s)) return count("woodSword-1") <= 1 && count("woodArmor-1") <= 1;
    // Cards 1~5: the wooden sword from the start, no wooden armour (plan §8.1).
    return j.ember !== undefined && count("woodSword-1") === 1 && count("woodArmor-1") === 0;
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
        drillName(j) + " " + j[key] + "/" + max + (key === "life" ? " · 최대 체력 증가" : " · 받는 피해 감소") };
    }
    const step = j.claimed + 1, reward = drillReward(j);
    if (String(arg) !== String(step) || count !== max) return { message: attack ? "공격 훈련 5회를 먼저 마치세요." : drillName(j) + " 5회를 먼저 마치세요." };
    const rewardKey = drillKey(j), blocked = rewardBlocked(s, rewardKey, reward);
    if (blocked) return {message:rewardKind(rewardKey)==="gold" ? "보상을 받을 수 있는 골드 한도를 확인하세요." : blocked};
    if (step === last) {
      // One save: the hammer and its notice. No partial grant.
      const rack = blades.state(s);
      if (rack.items.length + 1 > 120) return { message: "보관함에 돌머리망치를 넣을 자리가 필요합니다." };
      addGear(s, blades, "weapon", {id:"stoneHammer-1"}).weaponKind = "mace";
      if (j.version === 2) queueNotice(j, "stoneHammer");
    }
    j.claimed = step;
    const receipt = payReward(s, rewardKey, reward);
    return { ok: true, message: (j.growth?step+2:step) + "번 완료 · " + (step === last ? "돌머리망치 획득" : receipt+" 획득"), kind: "loot" };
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
    // (b), PD condition 2 (user: "그대로 두기", kept for all three cards): the first-ember line becomes the ordinary weapon
    // line of the same meaning at tier 1's top, so the graduate's wooden sword does not outgrow the stage 1~10 drops.
    // A notice says so.
    let settledLines = 0;
    for (const item of s.bladeForge?.items ?? []) {
      const index = item?.mods?.findIndex(craftLine) ?? -1;
      if (index >= 0) { item.mods[index] = {...settled[item.mods[index].key]}; settledLines++; }
    }
    queueNotice(j, ...(j.growth?[]:["worldOpen"]), ...(settledLines ? ["craftSettled"] : []));
    return { ok: true, message: j.growth?"1단계 사냥 시작":"모험 지도 개방", kind: "info" };
  }

  // The drill scene's numbers, in the units the map fights in (plan §4.5): the hero a map would bind right now.
  function mapValues(s, game) {
    const rev = game.mapRules.revisionFor(game.mapRules.pointsVersion), u = game.mapEquations.units(rev);
    const {lifeParts, ...snapshot} = game.mapSnapshot(s, {armorRule:2, heroLevel:game.heroLevel.BASE});
    const lv = game.heroLevel.resolve(s, "current");
    const hero = game.heroLevel.applyMap(game.mapRules.unitHero(snapshot, rev), lifeParts, lv.level, lv.counts, u), st = hero.bladeCombat;
    return {attack:hero.attack * (st.hitScale || 1), life:hero.hp,
      // FJ03 (docs/first-craft-cards/plan.md §4.5): shown only (the training screen), the same factor the fight applies.
      guard:game.mapEquations.mitigated(game.mapEquations.threatAt(1, rev).normal, st.armorRating || 0, st.defense, u.rating) *
        game.affixCombat.journeyWard(st)};
  }

  // docs/first-craft-cards/plan.md §9.1: the numbers of card `key` on the card screen and the result, from the rules alone.
  // Two boss runs are opened as the boss button would open them (never stored): the same save without the line and with
  // card `key` on the wooden sword; the boss is fitted to the hero without the line for both, as entry fits it.
  // display: UnitDisplay (its heroWeapon and weaponOf, the forge's numbers). Returns {line, main, sub}, each {label, before, after}.
  function cardNumbers(s, key, game, display) {
    if (!craft.cards.includes(key)) throw Error("Unknown first craft card: " + key);
    if (growing(s)) {
      const a=lessonStats("armor"), b=lessonStats(key);
      const pair=(label,prop,format=String)=>({label,before:format(a[prop]),after:format(b[prop])});
      const damage=pair("한 대","hit"), speed=pair("공격 간격","beat",v=>v/1000+"초");
      const guard=pair("일반 적 피해","taken");
      return {line:({FJ01:"+10",FJ02:"+125%",FJ03:"−50%"})[key],
        main:key==="FJ01"?damage:key==="FJ02"?speed:guard,sub:key==="FJ01"?speed:damage};
    }
    const rules = game.mapRules, opts = {armorRule:2, heroLevel:game.heroLevel.BASE}, version = rules.pointsVersion;
    const level = s.heroLevel ?? game.heroLevel.fresh(), plain = withoutCraft(s), card = withCard(s, key);
    const fit = rules.fitJourneyBoss(game.mapSnapshot(plain, opts), level, version, bossFit, true);
    const side = save => {
      const run = rules.create(1, game.mapSnapshot(save, opts), 1, "card-" + key, version,
        {level:level.level, xp:level.xp, counts:level.counts}, {firstJourney:"boss", bossSet:"rally", journeyBoss:{...fit}});
      const sword = (save.bladeForge?.items ?? []).find(item => item?.firstForestItem === craft.item);
      return {hero:display.heroWeapon(run.hero), forge:sword ? display.weaponOf(save, sword) : null, blows:rules.journeyBossBlows(run)};
    };
    const b = side(plain), a = side(card), eps = 1e-9;
    const span = e => { const lo = Math.floor(e + eps), hi = Math.ceil(e - eps); return lo === hi ? String(lo) : lo + "–" + hi; };
    const def = cardDef(key);
    const line = key === "FJ01" ? "+" + display.shortDecimal(Number(display.affix(key, def.fixed))) :
      (key === "FJ02" ? "+" : "−") + def.fixed + "%";
    const dps = {label:"초당 피해", before:b.forge?.dpsText ?? "", after:a.forge?.dpsText ?? ""};
    if (key === "FJ01") return {line, main:{label:"한 대", before:b.hero.range, after:a.hero.range}, sub:dps};
    if (key === "FJ02") return {line, main:{label:"초당 공격", before:b.hero.rateText, after:a.hero.rateText}, sub:dps};
    return {line, main:{label:"고목왕 평타", before:span(b.blows.normal), after:span(a.blows.normal), e:[b.blows.normal, a.blows.normal]},
      sub:{label:"고목왕 기술", before:span(b.blows.skill), after:span(a.blows.skill), e:[b.blows.skill, a.blows.skill]}};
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
      step: Math.min(last, j.claimed + 1)+(j.growth?2:0), drill: key, title: key ? drillName(j) : null, steps, values,
      now: key ? values[key] : null, next,
      count, max, cost, reward: key ? drillReward(j) : 0, claimed: !key, gold: s.gold,
      canTrain: !!key && count < max && s.gold >= cost,
      // The empty armour slot of the first journey is no armour: the training scene draws none (plan §8.2).
      weapon: summarize(game.blades.current(s)),
      armor: game.blades.currentArmor(s).firstJourneyEmpty ? null : summarize(game.blades.currentArmor(s)),
      attack: hero.attack, nextAttack: hero.attack + Number(key === "attack" && j.attack < max),
      defense: hero.defense, armorRating: hero.bladeCombat.armorRating,
    };
  }

  return {active,graduated,fieldOpen,worldClosed,last,drills,effect,trainingCost:cost,trainingLimit:max,spares,stepsOf,trainingSteps,trained,canJoin,join,valid,validRack,guide,canBoss,claim,notice,queueNotice,confirmNotice,requiredItem,protectedReason,act,openWorld,training,mapValues,
    startGrowth,growing,growthGauge,growthDrop,growthGearReceipt,growthAllowed,growthChanged,lesson,lessonStats,lessonBoss,
    gaugeMax,tutorialKey,bossFit,craft,settled,swordCap,swordCapReason,enhanceCap,buttonState,bossRunAllowed,defeatAction,craftDeferred,withoutCraft,crafted,craftLine,withCard,settledCard,cardNumbers,needsMigration,migrate,get rewards(){return rewards();},get titles(){return titles();}};
})();
if (typeof module !== "undefined") module.exports = FirstJourney;
