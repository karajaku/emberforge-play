"use strict";

// A read-only view of the receipts belonging to one forest entry.
const HuntBag = (() => {
  const rewards = typeof module !== "undefined" ? require("./map-rewards.js") : MapRewards;
  const materialTypes = {
    ore:["각인석","normal"], fiber:["숲결 섬유","normal"], shards:["별의 파편","rare"], seal:["우두머리 인장","rare"],
    spirit:["정령의 가호","rare"], smith:["대장장이의 가호","rare"], god:["신의 가호","rare"],
    stone:["각성석","normal"], food:["식량","normal"], scroll:["주문서","normal"]
  };
  const material = (icon,count) => ({type:"material",icon,name:materialTypes[icon][0],rarity:materialTypes[icon][1],count});
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const gearGrades = {일반:"normal",매직:"magic",레어:"rare",유니크:"unique"};

  function collect(entries) {
    const rows=[], stacks=new Map();
    const parts = entry => entry?.type === "stone" ? [material("stone",entry.count),material("ore",entry.ore)] : [entry];
    for (const entry of entries.flatMap(parts)) {
      if (!entry || entry.type==="gold" || !positive(entry.count)) continue;
      let item=entry;
      if (entry.type==="ore") item=material("ore",entry.count);
      if (item.type==="material" && item.icon==="proof") item={...item,name:item.name.replace(/ \+1$/,"")};
      if (item.type==="material" || item.type==="ember") {
        const key=item.type==="ember"?"ember:"+item.n:"material:"+item.name;
        if (stacks.has(key)) {stacks.get(key).count+=item.count;continue;}
        item={...item};
        stacks.set(key,item);
      }
      rows.push(item);
    }
    return rows;
  }
  function mapItems(run,clear=[]) {
    return collect([...(run.pickups || []).map(rewards.displayPickup),
      run.delivery?.emberPaid && rewards.ember(run.delivery.emberN),
      run.foodPaid && material("food",1),...clear]);
  }
  function currencyItems(record) {
    return [material("ore",record.ore),material("fiber",record.fiber),material("shards",record.shards),
      material("seal",record.seals),material("scroll",record.scrolls),
      ...["spirit","smith","god"].map((icon,i)=>material(icon,record.charms?.[i]))].filter(row=>positive(row.count));
  }
  function recordedMaterials(text) {
    const rows=[];
    for (const part of text.split(" · ")) {
      const match=/^(.+) \+(\d+)$/.exec(part);
      if (!match) continue;
      const icon=Object.keys(materialTypes).find(k=>materialTypes[k][0]===match[1]);
      if (icon) rows.push(material(icon,Number(match[2])));
      else if (match[1].endsWith("초월 인장")) rows.push({type:"material",name:match[1],rarity:"unique",icon:"proof",count:Number(match[2])});
    }
    return rows;
  }
  function oldMapItems(last) {
    const gear=last.gear.map(name=>({type:"gear",rarity:gearGrades[name.split(" · ")[0]] || "",name,count:1}));
    const overflow=Array.isArray(last.overflow)?last.overflow.filter(v=>typeof v==="string"):[];
    const embers=Array.isArray(last.embers)?last.embers.filter(n=>Number.isInteger(n)&&n>=1&&n<=10):[];
    return collect([...gear,...overflow.flatMap(recordedMaterials),...embers.map(rewards.ember),
      ...currencyItems(last),...recordedMaterials(typeof last.bossProof==="string"?last.bossProof:"")]);
  }
  function legacyItems(receipt) {
    return [
      ...(receipt.gearDrops||[]).map(item=>rewards.describe(item,item.type==="armor"?"armor":"weapon")),
      ...(receipt.outfitDrops || (receipt.outfitDrop?[receipt.outfitDrop]:[])).map(item=>rewards.describe(item,"outfit")),
      ...(receipt.emberDrops||[]).map(drop=>({...rewards.ember(drop.n),count:drop.count})),
      ...recordedMaterials(receipt.materialPrize || (receipt.materials||[]).join(" · ")),
      receipt.outfitSalvaged && material("ore",1)
    ];
  }
  function waveItems(hunt) {
    return collect((hunt.killLoot?.rows || []).filter(Boolean).flatMap(legacyItems));
  }
  function retreat(s) {
    const receipt=s.fieldBagRetreat;
    if (!receipt) return null;
    // A hunt migrated from before entry IDs has a synthetic id and can lack lastStart.
    return receipt.id===s.hunting?.lastStart?.id || receipt.serial===s.hunting?.serial ? receipt : null;
  }
  function read(s,legacy=false) {
    if (!legacy) {
      const map=s.mapHunt, run=map?.run, last=map?.last;
      if (run) return {id:run.id,items:mapItems(run),partial:!!run.supplies && run.foodPaid===undefined};
      if (!last) return null;
      return {id:last.id,items:last.bagItems || oldMapItems(last),partial:!last.bagItems || !!last.bagPartial};
    }
    if (s.hunt) return {id:s.hunt.id,items:waveItems(s.hunt),partial:false};
    const withdrawn=retreat(s);
    if (withdrawn) return {id:withdrawn.id,items:withdrawn.items,partial:false};
    const last=s.lastHunt;
    if (!last) return null;
    if (last.bagItems) return {id:last.id,items:last.bagItems,partial:false};
    const receiptId=last.receiptId || last.chestId;
    const claimed=receiptId && s.lastChest?.id===receiptId ? s.lastChest : null;
    const pending=receiptId && s.chests.some(chest=>chest.id===receiptId);
    const paidChest=last.bagChestItems || (claimed?currencyItems(claimed):[]);
    const unknownChest=!!receiptId && !pending && !claimed && !last.bagChestItems && last.encounterVersion!==1;
    return {id:last.id,items:collect([...legacyItems(last),...paidChest,
      last.exploration?.food===1 && material("food",1)]),
      partial:unknownChest || (!receiptId && last.encounterVersion===1 && !last.gearDrops)};
  }
  function validItems(rows) {
    return Array.isArray(rows) && rows.length<=128 && rows.every(item=>item && positive(item.count) &&
      ["weapon","armor","outfit","ember","material"].includes(item.type) &&
      (item.itemLevel===undefined || (["weapon","armor","outfit"].includes(item.type) && positive(item.itemLevel))) &&
      typeof item.name==="string" && item.name.length>0 && item.name.length<=180 &&
      ["normal","magic","rare","unique","common","exotic"].includes(item.rarity) &&
      (item.type!=="ember" || Number.isInteger(item.n) && item.n>=1 && item.n<=10) &&
      (item.icon===undefined || typeof item.icon==="string" && item.icon.length<=100) &&
      (item.kind===undefined || typeof item.kind==="string" && item.kind.length<=32));
  }
  return {read,mapItems,waveItems,retreat,currencyItems,validItems};
})();
if (typeof module !== "undefined") module.exports=HuntBag;
