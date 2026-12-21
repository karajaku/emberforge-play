"use strict";
// Grips and tips are measured on the vertical WA5 masters. Rotation belongs to each view.
const SwordArt = (() => {
  const art = new Map();
  const steps = [1, 7, 13, 20];
  function family(key, axes) {
    axes.forEach(([x, y], stage) => {
      const id = key + "-" + steps[stage], dir = "assets/swords/" + id;
      art.set(id, {id, src:dir + ".png", iconSrc:dir + "-icon.png",
        size:[288,400], height:384, tip:[x,8.5], grip:[144,y]});
    });
  }
  family("rapier", [[144.5,352.5],[144.5,332.5],[144.5,334.5],[145,336.5]]);
  family("bastard", [[143.5,328.5],[144.5,325.5],[144,319.5],[144.5,319.5]]);
  function sprite(item, stage = Game.bladeStage({level:item.level, grade:0})) {
    const key = Game.blades.swordFamily(item);
    return key ? key + "-" + steps[stage] : null;
  }
  return {sprite, get:key => art.get(key) || null};
})();
