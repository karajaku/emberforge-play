"use strict";

window.ForestActorPacks = (() => {
  const packs = ForestActorPackData;
  const images = new Map();
  const sum = times => times.reduce((total, ms) => total + ms, 0);
  const duration = (kind, action) => sum(packs[kind]?.clips[action]?.ms || []);
  const url = kind => "assets/monsters/moss-v1/" + (packs[kind].asset || kind + ".png");
  const available = kind => !window.MoleTiming && Object.hasOwn(packs, kind);
  const holdContact = 55;

  function ready(kind) {
    if (!available(kind)) return false;
    if (!images.has(kind)) {
      const image = new Image();
      images.set(kind, image);
      image.src = url(kind);
    }
    const image = images.get(kind);
    return image.complete && image.naturalWidth > 0;
  }

  // Still on its way. A pack that failed to load is not waited for: the earlier picture stands in for it.
  const waiting = kind => available(kind) && !ready(kind) && !images.get(kind).complete;

  function whenReady(kind, repaint) {
    if (!waiting(kind)) return;
    const image = images.get(kind);
    image.addEventListener("load", repaint, {once:true});
    image.addEventListener("error", repaint, {once:true});
  }

  // Magic and rare monsters keep their drawing and its shading; only the hue moves to the grade's colour.
  // Each sheet is coloured once and reused, so no colour filter runs while the hunt is animating.
  const tintMix = .74;
  const tints = {
    magic: [[.03,.12,.36,.85], [.07,.34,.70,.97], [.20,.72,1,1]],
    rare: [[.14,.62,1,1], [.04,.32,.74,.97], [.02,.05,.20,.72]],
  };
  const coloured = new Map();

  function tint(pixels, grade) {
    const ramps = tints[grade].map(stops => Float32Array.from({length:256}, (_, light) => {
      const at = light / 85, low = Math.min(2, Math.floor(at));
      return 255 * tintMix * (stops[low] + (stops[low + 1] - stops[low]) * (at - low));
    }));
    const lightAt = i => Math.round(.3 * pixels[i] + .59 * pixels[i + 1] + .11 * pixels[i + 2]);
    // A dark species reaches the same bright colour: its lightest tenth is lifted to one common level.
    const count = new Uint32Array(256);
    let left = 0, top = 255;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3]) { count[lightAt(i)]++; left += .1; }
    while (top > 1 && (left -= count[top]) > 0) top--;
    const lift = Math.min(2, Math.max(1, 190 / top));
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue;
      const light = Math.min(255, Math.round(lightAt(i) * lift));
      for (let c = 0; c < 3; c++) pixels[i + c] = ramps[c][light] + (1 - tintMix) * pixels[i + c];
    }
    return pixels;
  }

  // The plain sheet stands until the coloured one is decoded, and stays if the browser refuses to read pixels.
  function sheet(kind, grade, repaint) {
    if (!Object.hasOwn(tints, grade) || !ready(kind)) return url(kind);
    const key = kind + "/" + grade;
    if (!coloured.has(key)) {
      const entry = {url:null};
      coloured.set(key, entry);
      try {
        const image = images.get(kind), canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d", {willReadFrequently:true});
        context.drawImage(image, 0, 0);
        const data = context.getImageData(0, 0, canvas.width, canvas.height);
        tint(data.data, grade);
        context.putImageData(data, 0, 0);
        canvas.toBlob(blob => {
          if (!blob) return;
          const picture = entry.image = new Image();
          picture.src = URL.createObjectURL(blob);
          picture.decode().then(() => {
            entry.url = picture.src;
            repaint?.();
          }, () => {});
        });
      } catch { /* The outline, glow and size still mark the grade. */ }
    }
    return coloured.get(key).url || url(kind);
  }

  function pose(node, kind, action, elapsed = 0, repaint) {
    const pack = packs[kind];
    const clip = pack.clips[action];
    if (!clip) return 0;
    const loop = action === "idle" || action === "walk";
    let age = Math.max(0, elapsed);
    if (loop) age %= duration(kind, action);
    let index = 0;
    while (index < clip.ms.length - 1 && age >= clip.ms[index]) age -= clip.ms[index++];
    const picture = sheet(kind, node.closest(".hm-mob")?.dataset.grade, repaint);
    if (node.packSheet !== picture || node.dataset.packPicture !== kind || node.dataset.actorPose !== action || Number(node.dataset.actorFrame) !== index) {
      node.packSheet = picture;
      node.dataset.packPicture = kind;
      node.dataset.actorPose = action;
      node.dataset.actorFrame = index;
      if (clip.heads) node.closest(".hm-body").style.setProperty("--head", (clip.heads[index] * 100) + "%");
      node.style.backgroundImage = "url(" + picture + ")";
      node.style.backgroundSize = pack.columns * 100 + "% " + pack.rows * 100 + "%";
      node.style.backgroundPosition = (100 * index / (pack.columns - 1)) + "% " + (100 * clip.row / (pack.rows - 1)) + "%";
    }
    return Math.max(0, clip.ms[index] - age);
  }

  function pictureMarkup(kind) {
    return '<div class="hm-pixels forest-pack-picture" data-pack-picture="' + kind + '" aria-hidden="true"></div>';
  }

  function mount(unit, kind) {
    const body = unit.querySelector(".hm-body");
    if (!body) return null;
    const art = body.querySelector(".hm-boss-art") || body;
    let node = art.querySelector(".forest-pack-picture");
    if (!node) {
      art.insertAdjacentHTML("beforeend", pictureMarkup(kind));
      node = art.lastElementChild;
      body.dataset.forestPack = kind;
      if (packs[kind].head !== undefined) body.style.setProperty("--head", (packs[kind].head * 100) + "%");
    }
    return node;
  }

  function attackClip(kind, cue) {
    const pack = packs[kind];
    return pack.clips.technique && cue.hit.skill === pack.skill ? "technique" : "attack";
  }

  function physical(cue) {
    const hit = cue.hit;
    if (hit.side !== "player" || hit.defeated) return false;
    const verdict = MonsterMotion.verdict({result:hit.result,damage:hit.damage,critical:hit.critical,bleedOnly:cue.bleedOnly});
    return verdict === "hurt" || verdict === "critical-hurt" || verdict === "guard-damage";
  }

  function mapFrame(node, unit, kind, cues, now, motion, active, repaint) {
    delete node.dataset.actorEvent;
    if (!motion) {
      pose(node, kind, "rest", 0, repaint);
      return Infinity;
    }
    const hurtDuration = duration(kind, "hurt");
    const attack = cues.findLast(cue => {
      if (cue.hit.side !== "enemy" || now < cue.start) return false;
      const name = attackClip(kind, cue);
      return now < cue.contact + duration(kind, name) - packs[kind].clips[name].contact;
    });
    let action, age, event, next = Infinity;
    const reaction = cues.findLast(cue => cue.contact <= now && now < cue.contact + hurtDuration + holdContact && physical(cue));
    if (reaction) {
      const simultaneous = cues.findLast(cue => cue.hit.side === "enemy" &&
        cue.contact <= reaction.contact && reaction.contact < cue.contact + holdContact);
      const started = simultaneous ? simultaneous.contact + holdContact : reaction.contact;
      const atAttackContact = attack && now >= attack.contact && now < attack.contact + holdContact;
      if (now >= started && now < started + hurtDuration && !atAttackContact) {
        action = "hurt";
        age = now - started;
        event = reaction;
      } else if (started > now) next = started - now;
    }
    if (!event && attack) {
      action = attackClip(kind, attack);
      age = now - attack.contact + packs[kind].clips[action].contact;
      event = attack;
    }
    if (event) node.dataset.actorEvent = event.key;
    if (!action) {
      const cycle = Number(unit.dataset.forestGait);
      const walking = active && packs[kind].clips.walk && Number.isFinite(cycle);
      action = walking ? "walk" : "idle";
      age = walking ? cycle * duration(kind, action) : active ? now + Number(unit.dataset.cell || 0) * 197 : 0;
      if (walking) next = Math.min(next, 24);
    }
    const delay = pose(node, kind, action, age, repaint);
    return delay > 0 && (event || active) ? Math.min(delay, next) : next;
  }

  function draw(scene, signals, now, motion, epoch, repaint) {
    if (window.MoleTiming) return 0;
    const active = scene.dataset.playing === "true";
    const current = new Map();
    const ghosts = new Map();
    for (const cue of signals) {
      if (cue.motionEpoch !== epoch || !available(cue.kind)) continue;
      if (cue.hit.defeated && cue.hit.side === "player") ghosts.set(cue.key, cue);
      if (cue.runId !== scene.dataset.pathRun) continue;
      const id = String(cue.hit.enemyId);
      const events = current.get(id) || [];
      events.push(cue);
      current.set(id, events);
    }
    let next = Infinity;
    for (const unit of scene.querySelectorAll(".hm-mob[data-unit]")) {
      const kind = unit.dataset.kind;
      if (!available(kind) || unit.dataset.fallen === "true" || unit.dataset.monsterHidden) continue;
      if (!ready(kind)) {
        whenReady(kind, repaint);
        // The earlier drawing of this monster is never shown first and swapped. A still of the pack itself may stand.
        unit.toggleAttribute("data-pack-wait", waiting(kind) && !unit.querySelector('.hm-pixels img[src*="/moss-v1/"]'));
        continue;
      }
      unit.removeAttribute("data-pack-wait");
      const node = mount(unit, kind);
      if (node) next = Math.min(next, mapFrame(node, unit, kind, current.get(unit.dataset.unit) || [], now, motion, active, repaint));
    }
    for (const ghost of scene.querySelectorAll(".hm-monster-ghost[data-monster-ghost]")) {
      const cue = ghosts.get(ghost.dataset.monsterGhost);
      const node = ghost.querySelector(".forest-pack-picture");
      if (!cue || !node) continue;
      node.dataset.actorEvent = cue.key;
      const delay = pose(node, cue.kind, "death", now - cue.contact);
      if (delay > 0) next = Math.min(next, delay);
    }
    return Number.isFinite(next) ? next : 0;
  }

  return {available, ready, waiting, whenReady, pose, duration, pictureMarkup, draw, tint};
})();
