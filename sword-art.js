"use strict";
// Grips and contact points on the vertical WA5 and WA9 masters. Rotation belongs to each view.
const SwordArt = (() => {
  const art = new Map();
  const steps = [1, 7, 13, 20];
  function family(key, axes) {
    axes.forEach(([gx, gy, tx, ty], stage) => {
      const id = key + "-" + steps[stage], dir = "assets/swords/" + id;
      art.set(id, {id, src:dir + ".png", iconSrc:dir + "-icon.png",
        size:[288,400], height:384, tip:[tx,ty], grip:[gx,gy]});
    });
  }
  family("rapier", [[144,352.5,144.5,8.5],[144,332.5,144.5,8.5],[144,334.5,144.5,8.5],[144,336.5,145,8.5]]);
  family("bastard", [[144,328.5,143.5,8.5],[144,325.5,144.5,8.5],[144,319.5,144,8.5],[144,319.5,144.5,8.5]]);
  family("axe", [[161,318.5,106.5,45.5],[162,318.5,84.5,53.5],[176.5,318.5,84.5,48.5],[191.5,318.5,66.5,84.5]]);
  family("mace", [[144,318.5,116.5,57.5],[144.5,318.5,102.5,74.5],[144.5,318.5,80.5,73.5],[144.5,318.5,51.5,95.5]]);
  family("dagger", [[144.5,330.5,144.5,8.5],[144,318.5,144.5,8.5],[144.5,295.5,145,8.5],[144,318.5,144.5,8.5]]);
  function sprite(item, stage = Game.bladeStage({level:item.level, grade:0})) {
    const key = Game.blades.weaponFamily(item);
    return key ? key + "-" + steps[stage] : null;
  }
  return {sprite, get:key => art.get(key) || null};
})();
