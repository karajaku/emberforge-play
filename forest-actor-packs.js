"use strict";

window.ForestActorPacks = (() => {
  const packs = ForestActorPackData;
  const images = new Map();
  const sum = times => times.reduce((total, ms) => total + ms, 0);
  // The tree's first fall cell is still fully rooted. Borrow just that drawing for
  // a living flinch, then play the original branch rebound and return to rest.
  const treeHurt = { ms: [80, 70, 70], row: packs.tree.clips.hurt.row };
  const clipFor = (kind, action) => kind === "tree" && action === "hurt" && !displayFor(kind)
    ? treeHurt : packs[kind]?.clips[action];
  const duration = (kind, action) => sum(clipFor(kind, action)?.ms || []);
  const url = kind => "assets/monsters/moss-v1/" + (packs[kind].asset || kind + ".png");
  const available = kind => !window.MoleTiming && Object.hasOwn(packs, kind);
  const usesFinalWolf = () => packs.wolf?.asset === "wolf-final-motion.png";
  const usesFinalFern = () => packs["hollow-stag"]?.asset === "fern-stag-final-motion.png";
  const displayFor = kind => available(kind) && packs[kind].restAsset && packs[kind].display;
  const stillFor = kind => displayFor(kind) ? "assets/monsters/moss-v1/" + packs[kind].restAsset : null;
  // Transparent space under the earlier rest drawing. Preserve its visible foot or flight line.
  const legacyInsets = {golem:2/64, moth:14/64, tree:2/64, tusk:2/96, alpha:2/96,
    wyrm:8/96, elder:2/96, mole:2/64, goblin:2/64, "mud-person":8/128};

  const artBaseline = ({ anchor, baselineAnchor = anchor, cell }) => baselineAnchor / cell;

  function legacyGoblin(narrow) {
    const display = displayFor("goblin");
    if (!display) return null;
    const scale = display.cell / (display.referenceWidth ?? display.width) * (narrow ? display.narrowScale ?? 1 : 1);
    const inset = legacyInsets.goblin;
    const baseline = artBaseline(display);
    const pack = packs.goblin;
    const head = Math.min(pack.head, ...(pack.clips.idle.heads || []), ...(pack.clips.hurt.heads || []));
    return {
      scale,
      bottom: inset - scale * (1 - baseline),
      plateHead: 1 - inset - scale * (baseline - head)
    };
  }

  function displayStyle(kind) {
    const display = displayFor(kind);
    if (!display) return "";
    const { width, cell, referenceWidth = width, narrowScale = 1 } = display;
    return "--pack-base-scale:" + cell / referenceWidth + ";--pack-narrow-scale:" + narrowScale +
      ";--pack-anchor:" + artBaseline(display) + ";--pack-legacy-inset:" + (legacyInsets[kind] ?? 0) +
      ";--pack-head:" + packs[kind].head + ";";
  }

  function displayMarkup(kind, content) {
    return displayFor(kind) ? '<div class="hm-final-art"><div class="hm-final-pose">' + content +
      '</div></div>' : content;
  }
  const holdContact = 55;
  const counterWindup = 55;
  const impactReturn = 150; // Settle on the return pose, before the next paint at 180ms.
  // Face anchors measured on the final contact cells. Entries are [x, y, maximum scale].
  const approachProfiles = {
    boar: [[.50, .43, 1.70], [.50, .65, 1.70]],
    wolf: [[.50, .35, 1.62], [.50, .72, 1.62]],
    golem: [[.50, .40, 1.55], [.50, .46, 1.55]],
    moth: [[.50, .49, 1.65]],
    tree: [[.50, .53, 1.52]],
    tusk: [[.61, .33, 1.45], [.50, .68, 1.45]],
    alpha: [[.51, .55, 1.40], [.54, .67, 1.40]],
    wyrm: [[.52, .39, 1.38]],
    elder: [[.50, .51, 1.34]],
    mole: [[.50, .52, 1.60]],
    "hollow-stag": [[.50, .48, 1.62], [.50, .50, 1.62]],
    "mud-person": [[.28, .37, 1.55], [.50, .43, 1.55]],
  };
  const approaches = new Map();
  let approachFrame = 0;
  // In these shipped sheets the first attack, technique and hurt cells are the rest drawing.
  const restLead = new Set(["golem", "moth", "tree", "tusk", "alpha", "wyrm", "elder"]);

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

  function pose(node, kind, action, elapsed = 0, leadWithSecond = false) {
    const pack = packs[kind];
    const clip = clipFor(kind, action);
    if (!clip) return 0;
    const loop = action === "idle" || action === "walk";
    let age = Math.max(0, elapsed);
    if (loop) age %= duration(kind, action);
    let index = 0;
    while (index < clip.ms.length - 1 && age >= clip.ms[index]) age -= clip.ms[index++];
    const delay = Math.max(0, clip.ms[index] - age);
    if (leadWithSecond && index === 0 && clip !== treeHurt) index = 1;
    if (node.dataset.packPicture !== kind || node.dataset.actorPose !== action || Number(node.dataset.actorFrame) !== index) {
      node.dataset.packPicture = kind;
      node.dataset.actorPose = action;
      node.dataset.actorFrame = index;
      const body = clip.heads && node.closest(".hm-body");
      if (body) {
        if (displayFor(kind)) body.style.setProperty("--pack-head", clip.heads[index]);
        else body.style.setProperty("--head", (clip.heads[index] * 100) + "%");
      }
      node.style.backgroundImage = "url(" + url(kind) + ")";
      node.style.backgroundSize = pack.columns * 100 + "% " + pack.rows * 100 + "%";
      const row = clip === treeHurt && index === 0 ? pack.clips.death.row : clip.row;
      node.style.backgroundPosition = (100 * index / (pack.columns - 1)) + "% " + (100 * row / (pack.rows - 1)) + "%";
    }
    return delay;
  }

  function pictureMarkup(kind) {
    const forward = (kind === "wolf" && usesFinalWolf()) ||
      (kind === "hollow-stag" && usesFinalFern()) || displayFor(kind) ? " data-pack-forward" : "";
    return '<div class="hm-pixels forest-pack-picture" data-pack-picture="' + kind + '"' + forward + ' aria-hidden="true"></div>';
  }

  function mount(unit, kind) {
    const body = unit.querySelector(".hm-body");
    if (!body) return null;
    const art = body.querySelector(".hm-final-pose, .hm-boss-art, .hm-boar-art, .hm-wolf-art, .hm-fern-art") || body;
    let node = art.querySelector(".forest-pack-picture");
    if (!node) {
      art.insertAdjacentHTML("beforeend", pictureMarkup(kind));
      node = art.lastElementChild;
      body.dataset.forestPack = kind;
      if (!displayFor(kind) && packs[kind].head !== undefined) body.style.setProperty("--head", (packs[kind].head * 100) + "%");
    }
    return node;
  }

  function attackClip(kind, cue) {
    const pack = packs[kind];
    return pack.clips.technique && cue.hit.skill === pack.skill ? "technique" : "attack";
  }

  const smooth = t => t * t * (3 - 2 * t);

  function stopApproach(node) {
    const previous = approaches.get(node);
    if (!previous) return;
    approaches.delete(node);
    previous.body.removeAttribute("data-pack-approach");
    node.style.removeProperty("transform");
    node.style.removeProperty("transform-origin");
  }

  function resetApproaches() {
    cancelAnimationFrame(approachFrame);
    approachFrame = 0;
    for (const node of approaches.keys()) stopApproach(node);
  }

  function paintApproach(node, approach, now) {
    if (now >= approach.end || !node.isConnected || document.hidden || document.body.dataset.motion !== "on") {
      stopApproach(node);
      return;
    }
    const { max, advance, contact, hold, end } = approach;
    const strength = now < contact ? smooth(Math.max(0, (now - advance) / (contact - advance)))
      : now <= hold ? 1 : smooth((end - now) / (end - hold));
    const scale = (1 + (max - 1) * strength).toFixed(4);
    const transform = "scale(" + scale + ")";
    if (node.style.transform !== transform) node.style.transform = transform;
  }

  function paintApproaches() {
    const now = performance.now();
    for (const [node, approach] of approaches) paintApproach(node, approach, now);
    approachFrame = approaches.size ? requestAnimationFrame(paintApproaches) : 0;
  }

  function approachAttack(node, unit, kind, action, event, now) {
    const profile = approachProfiles[kind]?.[action === "technique" ? 1 : 0];
    if (!profile || event?.hit.side !== "enemy" || MonsterMotion.mode(event.hit.skill) !== "melee") {
      stopApproach(node);
      return;
    }
    const advance = Math.min(event.contact - 1, event.start + 40);
    const end = event.contact + duration(kind, action) - packs[kind].clips[action].contact;
    if (now < advance || now >= end) {
      stopApproach(node);
      return;
    }
    let approach = approaches.get(node);
    if (approach?.key !== event.key || approach.width !== innerWidth || approach.height !== innerHeight) {
      stopApproach(node);
      const [x, y, preferred] = profile;
      const body = node.closest(".hm-body");
      const rect = node.getBoundingClientRect();
      const map = unit.closest(".hunt-map");
      const scene = unit.closest(".hm-scene").getBoundingClientRect();
      const lower = map.querySelector("[data-journey-card], .hm-player")?.getBoundingClientRect().top ?? innerHeight;
      const faceX = rect.left + x * rect.width, faceY = rect.top + y * rect.height;
      const sideRoom = Math.min(faceX - scene.left, scene.right - faceX) / (rect.width * .20);
      const verticalRoom = Math.min(faceY - scene.top, lower - faceY) / (rect.height * .15);
      const max = Math.min(preferred - (innerWidth <= 340 ? .10 : 0), sideRoom, verticalRoom);
      if (max <= 1 || !Number.isFinite(max)) return;
      approach = { key: event.key, body, max, advance, contact: event.contact,
        hold: Math.min(event.contact + 40, end - 1), end, width: innerWidth, height: innerHeight };
      node.style.transformOrigin = (x * 100) + "% " + (y * 100) + "%";
      body.setAttribute("data-pack-approach", "");
      approaches.set(node, approach);
    }
    paintApproach(node, approach, now);
    if (!approachFrame && approaches.size) approachFrame = requestAnimationFrame(paintApproaches);
  }

  function physical(cue) {
    const hit = cue.hit;
    if (hit.side !== "player" || hit.defeated) return false;
    const verdict = MonsterMotion.verdict({result:hit.result,damage:hit.damage,critical:hit.critical,bleedOnly:cue.bleedOnly});
    return verdict === "hurt" || verdict === "critical-hurt" || verdict === "guard-damage";
  }

  // Sample the selected hurt pose's clock, so a redraw cannot restart the flash.
  // Individual transforms leave the sheet's facing and the formation untouched.
  function impact(node, unit, age) {
    if (age >= impactReturn) {
      if (node.dataset.impact) {
        delete node.dataset.impact;
        node.style.translate = node.style.scale = node.style.transformOrigin = "";
      }
      return;
    }
    node.dataset.impact = age < 45 ? "flash" : "recoil";
    const shake = Math.cos(Math.PI * age / 32) * Math.max(0, 1 - age / 120);
    const retreat = Math.min(1, .5 + age / 80, (impactReturn - age) / (impactReturn - 65));
    const display = displayFor(unit.dataset.kind);
    const pivot = display ? artBaseline(display) : 1 - (unit.forestPoint?.sole ?? 0);
    node.style.transformOrigin = "50% " + (100 * pivot) + "%";
    node.style.translate = "calc(min(3%, 4px) * " + shake.toFixed(3) + ")";
    node.style.scale = (1 - .06 * retreat).toFixed(4);
  }

  function mapFrame(node, unit, kind, cues, now, motion, active) {
    delete node.dataset.actorEvent;
    if (!motion) {
      stopApproach(node);
      impact(node, unit, Infinity);
      pose(node, kind, "rest");
      return Infinity;
    }
    const hurtDuration = duration(kind, "hurt");
    const attack = cues.findLast(cue => {
      if (cue.hit.side !== "enemy" || now < cue.start) return false;
      const name = attackClip(kind, cue);
      const clip = packs[kind].clips[name];
      return clip && now < cue.contact + duration(kind, name) - clip.contact;
    });
    let action, age, event, counter = false, next = Infinity;
    const reaction = cues.findLast(cue => cue.contact <= now && now < cue.contact + hurtDuration + holdContact && physical(cue));
    if (reaction) {
      const simultaneous = cues.findLast(cue => cue.hit.side === "enemy" &&
        cue.contact <= reaction.contact && reaction.contact < cue.contact + holdContact);
      const started = simultaneous ? simultaneous.contact + holdContact : reaction.contact;
      // A counter consumes the earlier recoil, even after its own recovery has ended.
      // A new hit at or after contact has its own reaction and is never consumed by that strike.
      const answered = cues.some(cue => cue.hit.side === "enemy" && reaction.contact < cue.contact && cue.contact <= now);
      counter = attack && reaction.contact < attack.contact;
      // A late hit can interrupt an exposed windup. If a previous hit occupied the
      // first part of the attack, keep the final windup instead of losing it entirely.
      let recoilEnd = Infinity;
      if (counter) {
        const prepareAt = attack.contact - counterWindup;
        const needsWindup = reaction.contact < prepareAt || cues.some(cue =>
          cue.contact < prepareAt && cue.contact + hurtDuration > attack.start && physical(cue));
        recoilEnd = needsWindup ? prepareAt : attack.contact;
      }
      if (!answered && now >= started && now < started + hurtDuration && now < recoilEnd) {
        action = "hurt";
        age = now - started;
        event = reaction;
        next = recoilEnd - now;
      } else if (started > now) next = started - now;
    }
    if (!event && attack) {
      action = attackClip(kind, attack);
      age = now - attack.contact + packs[kind].clips[action].contact;
      event = attack;
    }
    if (event) node.dataset.actorEvent = event.key;
    if (!action) {
      // The player walks up to a standing enemy, so every unit waits in its idle clip.
      action = "idle";
      age = active ? now + Number(unit.dataset.cell || 0) * 197 : 0;
    }
    // For the short recoil before a counter, show the bent neck / raised paw immediately.
    const useSecond = (!displayFor(kind) && restLead.has(kind) &&
      (action === "attack" || action === "technique" || action === "hurt")) ||
      (counter && action === "hurt" && (kind === "wolf" || kind === "boar"));
    const delay = pose(node, kind, action, age, useSecond);
    if (action === "hurt") stopApproach(node);
    impact(node, unit, action === "hurt" ? age : Infinity);
    if (active) {
      approachAttack(node, unit, kind, action, event, now);
      const advance = event?.hit.side === "enemy" ? event.start + 40 - now : 0;
      if (advance > 0 && MonsterMotion.mode(event.hit.skill) === "melee") next = Math.min(next, advance);
    } else stopApproach(node);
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
      if (!available(kind)) continue;
      if (unit.dataset.fallen === "true" || unit.dataset.monsterHidden) {
        const previous = unit.querySelector(".forest-pack-picture");
        if (previous) {
          stopApproach(previous);
          impact(previous, unit, Infinity);
        }
        continue;
      }
      if (!ready(kind)) {
        whenReady(kind, repaint);
        // The earlier drawing of this monster is never shown first and swapped. A still of the pack itself may stand.
        unit.toggleAttribute("data-pack-wait", waiting(kind) && !unit.querySelector('.hm-pixels img[src*="/moss-v1/"]'));
        continue;
      }
      unit.removeAttribute("data-pack-wait");
      const node = mount(unit, kind);
      if (node) next = Math.min(next, mapFrame(node, unit, kind, current.get(unit.dataset.unit) || [], now, motion, active));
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

  return {available, ready, waiting, whenReady, pose, duration, pictureMarkup, draw, resetApproaches, usesFinalWolf, usesFinalFern,
    displayFor, displayStyle, displayMarkup, stillFor, legacyGoblin};
})();
