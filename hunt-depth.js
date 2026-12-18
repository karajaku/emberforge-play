/* The trail can project a fixed encounter with the same camera. */
const HuntDepth = (() => {
  const walkMs = 520;
  const trail = [
    ['trunk', -1, 1], ['fern', 1, 4],
    ['ruin', -1, 13], ['stone', 1, 16],
    ['fern', -1, 23], ['trunk', 1, 28],
    ['ruin', -1, 35], ['stone', 1, 42],
    ['trunk', -1, 49], ['fern', 1, 53],
    ['ruin', 1, 63], ['stone', -1, 66],
  ];
  const scenery = document.querySelector('.hm-depth');
  const far = scenery.querySelector('[data-hunt-distance=far]');
  const ground = scenery.querySelector('[data-hunt-distance=ground]');
  const propLayer = scenery.querySelector('[data-hunt-props]');
  let props = [];
  let route = null, position = 0, destination = 0, frame = 0;
  let project = null, bob = 0, fixed = false;
  const clamp = (number, low, high) => Math.min(high, Math.max(low, number));
  const pixels = number => number.toFixed(2) + 'px';

  function mountProps() {
    props = trail.map(([kind, side, distance]) => {
      const element = document.createElement('img');
      element.alt = '';
      element.decoding = 'async';
      element.className = 'hm-depth-prop';
      element.dataset.huntProp = kind;
      element.dataset.huntLandmark = distance;
      element.src = 'assets/hunt/moss-march-' + kind + '.webp';
      element.style.setProperty('--prop-order', 67 - distance);
      return { element, side, distance };
    });
    propLayer.replaceChildren(...props.map(prop => prop.element));
  }

  function layer(element, scale, y) {
    element.style.setProperty('--depth-scale', scale.toFixed(4));
    element.style.setProperty('--depth-y', pixels(y));
  }

  // The current forest has one canvas for fights, their results and the next entry.
  let drawForest, loading=false, requested=false, forest=false, unavailable=false, forestPosition=0;
  function useForest(enabled, refresh) {
    requested=enabled;
    if (!enabled) {
      if (forest) {
        route=null;
        forest=false;
      }
      delete scenery.dataset.forest;
      unavailable=false;
      return false;
    }

    if (!drawForest) {
      scenery.dataset.forest=unavailable?'unavailable':'loading';
      if (!loading && !unavailable) {
        loading=true;
        const loaded=draw=>{
          loading=false;
          drawForest=draw;
          unavailable=requested && !draw;
          if (requested) refresh();
        };
        Promise.resolve(window.PathScene?.mount(far)).then(loaded,()=>loaded(null));
      }
      return false;
    }

    if (!forest) {
      cancelAnimationFrame(frame);
      frame=0;project=null;route=null;
      forest=true;
      paint(forestPosition);
      scenery.dataset.forest='ready';
    }
    return true;
  }

  function paint(distance, step = 0, lookX, lookY) {
    position = distance;
    bob = step;
    scenery.dataset.huntPosition = distance.toFixed(2);
    const width = scenery.clientWidth, height = scenery.clientHeight;
    if (forest) {
      forestPosition=distance;
      drawForest(distance,width,height,lookX,lookY);
      return;
    }
    layer(far, fixed ? 1.02 + distance * .0105 : 1.018 + distance * .0021, distance * .06 + step * .18);
    if (fixed) HuntRoad.paint(ground, distance);
    else layer(ground, 1.024 + distance * .0048, distance * .18 + step);
    for (const prop of props) {
      const depth = prop.distance - distance;
      const visible = clamp((depth + 6) / 4, 0, 1) * clamp((37 - depth) / 13, 0, 1);
      prop.element.style.setProperty('--prop-opacity', visible.toFixed(3));
      if (!visible) continue;
      const scale = 1 / (1 + Math.max(-3.4, depth) * .13);
      const x = width * (.5 + prop.side * (.07 + .45 * scale));
      const y = height * (.43 + .42 * scale) + step * scale;
      prop.element.style.setProperty('--prop-left', pixels(x));
      prop.element.style.setProperty('--prop-top', pixels(y));
      prop.element.style.setProperty('--prop-scale', (.14 + 1.03 * scale).toFixed(4));
    }
    project?.(position, bob);
  }

  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    scenery.removeAttribute('data-walking');
    if (route !== null) paint(destination);
  }

  function walk(to) {
    cancelAnimationFrame(frame);
    const from = position, start = performance.now();
    destination = to;
    scenery.setAttribute('data-walking', '');
    function advance(now) {
      if (!motionEnabled() || document.hidden || now - start >= walkMs) {
        finish();
        return;
      }
      const progress = clamp((now - start) / walkMs, 0, 1);
      const eased = progress * progress * (3 - 2 * progress);
      paint(from + (to - from) * eased, Math.sin(progress * Math.PI) * 1.6);
      frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
  }

  function distanceForKills(kills) {
    // Each boss waits at the position reached after the fourth walk in its section.
    const segment = Math.floor((Math.max(1, kills) - 1) / 20);
    const steps = Math.min(4, Math.floor((kills - segment * 20) / 4));
    return (segment * 4 + steps) * 5;
  }

  function sync(id, kills, active, defer, formation) {
    if (forest && formation?.march) {
      scenery.toggleAttribute('data-walking',active);
      destination=formation.distance;
      if (route!==id || position!==destination) paint(destination,0,active&&route===id?formation.lookX:undefined,formation.lookY);
      else if (!active) window.PathScene.frame?.ensureView?.();
      route=id;
      return;
    }
    project = formation?.project ?? null;
    fixed = Number.isFinite(formation?.distance);
    ground.classList.toggle('hm-road-projected', fixed);
    if (id === null) {
      finish();
      route = null;
      return;
    }
    if (!props.length) mountProps();
    const to = formation?.distance ?? distanceForKills(kills);
    if (route !== id || !active) {
      route = id;
      destination = to;
      finish();
    } else if (!motionEnabled()) {
      if (!defer) destination = to;
      finish();
    } else {
      if (!defer && to > destination) walk(to);
      project?.(position, bob);
    }
  }

  new ResizeObserver(() => {
    if ((forest || route !== null) && !frame) paint(position);
  }).observe(scenery);

  return { sync, finish, useForest, get forestUnavailable() { return unavailable; }, get position() { return position; } };
})();
