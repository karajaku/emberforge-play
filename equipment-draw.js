"use strict";

const EquipmentDraw = (() => {
  const node = typeof module !== "undefined";
  const blades = node ? require("./blade-rules.js") : BladeRules;
  const outfit = node ? require("./regional-gear.js") : RegionalGear;
  const balance = node ? require("./equipment-balance.js") : EquipmentBalance;
  const affixes = node ? require("./affix-craft.js") : AffixCraft;
  const diamond = node ? require("./diamond.js") : Diamond;
  const salvage = node ? require("./salvage-rules.js") : Salvage;
  const types = Object.freeze(["weapon", "armor", "outfit"]);
  const outfitKinds = Object.freeze([...new Set(outfit.slots.map(slot => slot.kind))].filter(kind => kind !== "armor"));
  const elements = Object.freeze(Object.keys(outfit.elements));
  const modes = Object.freeze(["infuse", "expose"]);
  const minStage = 8, first = 12, interval = 60, lastBase = balance.dropBase(60);
  const receipt = Object.freeze({type:"material", name:"장비 뽑기권", icon:"equipment-draw", count:1, rarity:"rare"});
  const reaches = (stage, highest) => Number.isSafeInteger(stage) && stage >= minStage && stage === highest + 1;
  const issued = kills => kills < first ? 0 : 1 + Math.floor((kills - first) / interval);
  const progress = s => s.equipmentDraw;
  const available = s => progress(s) ? issued(progress(s).kills) - progress(s).spent : 0;
  const frontier = s => Math.min(Number.MAX_SAFE_INTEGER, (s.mapHunt?.highest ?? 0) + 1);

  function valid(a) {
    return !!a && typeof a === "object" && !Array.isArray(a) && Object.keys(a).every(key=>["version","seed","kills","spent","guideId","reviewed"].includes(key)) &&
      (a.guideId===undefined || a.spent>0 && typeof a.guideId==="string" && /^[bag][1-9]\d*$/.test(a.guideId)) &&
      (a.reviewed===undefined || a.reviewed===true && a.spent>0 && a.guideId===undefined) &&
      a.version === 1 && Number.isInteger(a.seed) && a.seed >= 0 && a.seed <= 0xffffffff &&
      Number.isSafeInteger(a.kills) && a.kills > 0 && Number.isSafeInteger(a.spent) &&
      a.spent >= 0 && a.spent <= issued(a.kills);
  }

  function reward(s, run) {
    if (run.drawSupply !== 1 || run.stage !== "field" || !reaches(run.tier, s.mapHunt.highest)) return null;
    // Keep a separate stream derived once from an eligible pack. Drawing never advances field RNG.
    const a = s.equipmentDraw ??= {version:1, seed:run.seed >>> 0, kills:0, spent:0};
    if (a.kills === Number.MAX_SAFE_INTEGER) return null;
    const before = issued(a.kills);
    a.kills++;
    return issued(a.kills) !== before ? {...receipt} : null;
  }

  function status(s) {
    const kills = progress(s)?.kills ?? 0, gems = diamond.status(s);
    return {
      tickets:available(s),
      // Diamonds pay for a draw the tickets cannot cover (docs/diamond-draw/plan.md §5.3).
      diamonds:gems.balance, diamondOwned:gems.owned, diamondOpen:gems.open, openStage:gems.openStage,
      price:gems.price, counts:gems.counts, testFree:gems.free,
      remaining:kills < first ? first - kills : interval - ((kills - first) % interval),
      supplyStage:minStage, supplyOpen:frontier(s) >= minStage,
      maxBase:balance.dropBase(Math.min(60, frontier(s))),
      types, weaponKinds:[...blades.weaponKinds], outfitKinds, elements, modes,
    };
  }

  function normalSelection(input, maxBase) {
    const {type, base, kind, element, mode} = input ?? {};
    if (!Number.isInteger(base) || base < 1 || base > maxBase) return null;
    // A weapon is drawn by its base alone: its kind is rolled (user decision 2026-12-17).
    if (type === "weapon" || type === "armor") return {type, base};
    if (type === "outfit" && outfitKinds.includes(kind) && elements.includes(element) && modes.includes(mode))
      return {type, base, kind, element, mode};
    return null;
  }

  function rack(s, type) {
    const forge = s.bladeForge;
    if (type === "outfit") return {owner:forge.outfit, list:"items", sequence:"serial", prefix:"g", capacity:outfit.capacity};
    if (type === "armor") return {owner:forge, list:"armors", sequence:"armorSerial", prefix:"a", capacity:blades.rackCapacity,
      initialSerial:forge.armors ? 0 : 1};
    return {owner:forge, list:"items", sequence:"serial", prefix:"b", capacity:blades.rackCapacity};
  }

  // One button pays with one currency: tickets when they cover the whole count, else diamonds for all of it.
  function quote(s, input, count = 1) {
    const stock = status(s), {maxBase,tickets} = stock, selection = normalSelection(input,maxBase);
    const byTicket = tickets >= count || !stock.diamondOwned;
    // Test switch (diamond-data.js draw.free): the draw goes out for nothing, whatever the save holds.
    const gratis = stock.testFree;
    const cost = gratis ? {currency:"ticket", amount:0} :
      byTicket ? {currency:"ticket", amount:count} : {currency:"diamond", amount:count * stock.price};
    const bases = [];
    let free = 0;
    const refuse = message => ({ok:false,message,token:null,tickets,bases,selection,count,cost,free});
    if (!selection || !s.bladeForge || !stock.counts.includes(count)) return refuse("뽑을 장비 종류와 열린 베이스를 확인하세요.");
    const target = selection.base, neighbors = [target - 1, target + 1].filter(base => base > 0 && base <= maxBase);
    bases.push({base:target, probability:neighbors.length ? 80 : 100});
    for (const base of neighbors) bases.push({base, probability:20 / neighbors.length});
    if (s.affixWallet?.pending) return refuse("대장간에서 새길 카드를 먼저 선택하세요.");
    const {owner,list,sequence,capacity,initialSerial = 0} = rack(s,selection.type);
    free = Math.max(0, capacity - (owner?.[list]?.length ?? 0));
    if (!gratis && byTicket && tickets < count) return refuse(tickets ? "장비 뽑기권이 " + (count - tickets) + "장 모자랍니다." : "장비 뽑기권이 없습니다.");
    if (!gratis && !byTicket && !stock.diamondOpen) return refuse("다이아 뽑기는 " + stock.openStage + "단계부터 열립니다.");
    if (!gratis && !byTicket && stock.diamonds < cost.amount) return refuse("다이아가 " + (cost.amount - stock.diamonds) + " 모자랍니다.");
    if (free < count) return refuse(count === 1 ? "해당 장비 보관함이 가득 찼습니다." :
      "보관함 빈칸 " + free + " · " + count + "회는 " + count + "칸이 필요합니다");
    const serial = owner?.[sequence] ?? initialSerial;
    if (!Number.isSafeInteger(serial + count)) return refuse("장비 번호의 한도에 도달했습니다.");
    const gems = s.diamond;
    const token = JSON.stringify([s._save?.generation ?? s.hunting.id, progress(s)?.spent ?? 0, tickets,
      frontier(s), serial, selection, count, cost, gems ? [gems.earned, gems.spent, gems.draws] : null]);
    return {ok:true,message:"",token,tickets,bases,selection,count,cost,free};
  }

  function defaultSelection(s, requireAvailable = false) {
    const stock = status(s);
    const selection = {type:"weapon",base:stock.maxBase,
      kind:stock.outfitKinds[0],element:stock.elements[0],mode:stock.modes[0]};
    if (!requireAvailable) return selection;
    const type = stock.types.find(part => quote(s, {...selection, type:part}).ok);
    return type ? {...selection, type} : null;
  }

  function random(seed, order) {
    // Mix the saved stream with the full draw index, then use an independent PRNG for this draw.
    let n = (seed ^ Math.imul(order >>> 0, 0x9e3779b9) ^ Math.imul(Math.floor(order / 4294967296), 0x27d4eb2d)) >>> 0;
    return () => {
      n = (n + 0x6d2b79f5) >>> 0;
      let x = Math.imul(n ^ (n >>> 15), n | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  function perform(s, arg) {
    const count = arg?.count ?? 1, offer = quote(s, arg?.selection, count);
    if (!offer.ok || offer.token !== arg?.token)
      return {ok:false,message:offer.message || "장비 뽑기 견적이 바뀌었습니다. 종류와 베이스를 다시 확인하세요."};
    const {type,kind,element,mode} = offer.selection;
    // Tickets and diamonds keep separate streams: a diamond draw never moves the ticket seed or its order.
    const wallet = progress(s), paid = offer.cost.currency, gems = s.diamond;
    const target = rack(s, type);
    const first = (target.owner?.[target.sequence] ?? target.initialSerial ?? 0) + 1;
    // A free test draw spends nothing, so it rolls from the rack's own serial: no saved counter of its own.
    const gratis = offer.cost.amount === 0;
    const [seed, order] = gratis ? [(wallet?.seed ?? diamond.status(s).seed) ^ types.indexOf(type) ^ 0x51ed270b, first - 1] :
      paid === "ticket" ? [wallet.seed, wallet.spent] : [gems.seed, gems.draws];
    // All or nothing: every result is made before anything in the save changes.
    const made = [];
    for (let n = 0; n < count; n++) {
      const rng = random(seed, order + 1 + n);
      let roll = rng() * 100;
      const base = offer.bases.find(candidate => (roll -= candidate.probability) < 0).base;
      const rarity = rng() < 0.8 ? "normal" : "magic";
      // Every weapon kind is equally likely.
      const weaponKind = type === "weapon" ? blades.weaponKinds[Math.floor(rng() * blades.weaponKinds.length)] : undefined;
      const itemLevel = Math.min(frontier(s), base === lastBase ? frontier(s) : base * balance.tuning.stagesPerBase);
      const itemId = target.prefix + (first + n);
      const item = {id:itemId,base,rank:Math.min(itemLevel,60),itemLevel,level:0,grade:0,mods:[],affixVersion:1};
      if (type === "outfit") Object.assign(item,{kind,element,mode});
      else Object.assign(item,{lootVersion:1},type === "armor" ? {type:"armor"} : {weaponKind});
      if (rarity === "magic") affixes.add(item, rng);
      made.push({item, draw:{type,base,rarity,itemId,paid}});
    }
    const owner = type === "outfit" ? outfit.state(s) : target.owner;
    const items = type === "armor" ? blades.armors(s) : owner[target.list];
    const guided = !gratis && paid === "ticket" && count === 1 && !wallet.reviewed;
    // The automatic setting takes a drawn piece apart too; the draw guide's own piece stays to be compared (plan §6).
    for (const {item, draw} of made) {
      const name = type === "outfit" ? outfit.name(item) : blades.name(item);
      const taken = salvage.incoming(s, item, {type, name, count:0, capacity:target.capacity,
        ore:type === "outfit" ? outfit.salvageOre(item) : blades.salvageOre(item), keep:guided});
      if (taken) draw.salvaged = {name, stones:taken.stones, ore:taken.ore};
      else items.push(item);
    }
    owner[target.sequence] = first + count - 1;
    if (gratis) {}
    else if (paid === "ticket") wallet.spent += count;
    else diamond.charge(s, offer.cost.amount, count);
    const {item, draw} = made[0], itemId = item.id;
    // The draw guide follows a single ticket draw only (plan §5.7).
    if (guided) wallet.guideId=itemId;
    const label = type === "outfit" ? outfit.name(item) : blades.name(item);
    const {paid:_, ...single} = draw;
    return {ok:true,message:count === 1 ? label + " 획득" : "장비 " + count + "개 획득",itemId,draw:single,
      draws:made.map(one => one.draw),cost:offer.cost};
  }

  function guide(s) {
    const a=progress(s), id=a?.guideId;
    if (!id || a.reviewed) return {done:a?.reviewed===true};
    const type = id.startsWith("g") ? "outfit" : id.startsWith("a") ? "armor" : "weapon";
    const {owner,list}=rack(s,type);
    return {done:false, id:owner?.[list]?.some(item=>item.id===id) ? id : undefined};
  }
  function review(s,id) {
    if (!id || guide(s).id!==id) return {ok:false,message:"비교할 장비를 다시 확인하세요."};
    const wallet=progress(s);
    delete wallet.guideId;
    wallet.reviewed=true;
    return {ok:true,message:""};
  }
  return {status,quote,defaultSelection,perform,valid,reaches,reward,receipt,guide,review};
})();

if (typeof module !== "undefined") module.exports = EquipmentDraw;
