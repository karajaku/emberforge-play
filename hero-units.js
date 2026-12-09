"use strict";
// UC1 (docs/unified-combat-design.md §1.1): one hero for every mode. The bound equipment state
// (Game.mapSnapshot) converts once into the researched units of PB1: health, damage and time scale, armour
// rating stays and the mitigation constant moves instead. Damage stays fractional until the final hit is
// rounded. The map and every mode that moves to the common rules call this, never a copy of it.
const HeroUnits = (() => {
  // The exact mark a converted hero carries; save checks compare against it.
  const mark = (kind, u) => ({health:u.health,damage:u.damage,time:u.time,rating:u.rating,
    counter:u.counter,counterGain:{...u.counterGain},spread:u.spread[kind] ?? 0});
  function bind(snapshot, u) {
    const hero=JSON.parse(JSON.stringify(snapshot)), st=hero.bladeCombat;
    const spread=u.spread[hero.kind] ?? 0, a=st.attack*u.damage, scale=k=>st[k]*u.damage;
    // The first journey's fixed line (FJ01) moves the range without widening it (docs/first-journey-craft/plan.md §5.3).
    const fixed=st.fixedAttack===undefined?0:st.fixedAttack*u.damage, low=fixed+(a-fixed)*(1-spread), high=fixed+(a-fixed)*(1+spread);
    const hp=Math.max(1,Math.round(st.hp*u.health));
    hero.bladeCombat={...st,attack:a,strike:scale("strike"),heavy:scale("heavy"),counter:scale("counter"),rupture:scale("rupture"),
      minDamage:low,maxDamage:high,spread,hp,...(fixed?{fixedAttack:fixed}:{}),
      ...(st.affix?{affix:{...st.affix,...(st.affix.bleedPower!==undefined?{bleedPower:st.affix.bleedPower*u.damage}:{})}}:{}),
      units:mark(hero.kind,u)};
    Object.assign(hero,{hp,attack:a,minDamage:low,maxDamage:high,intervalMs:Math.round(hero.intervalMs*u.time)});
    if(hero.lowHpIntervalMs!==undefined) hero.lowHpIntervalMs=Math.round(hero.lowHpIntervalMs*u.time);
    return hero;
  }
  return {mark, bind};
})();
if (typeof module !== "undefined") module.exports = HeroUnits;
