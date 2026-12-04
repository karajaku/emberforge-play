/* LP1 character sheet (docs/level-points-design.md §6.2): the hero's level, experience, health, attack and guard, and
   the three point cells. One reading for the forest (over the scene) and the growth tab (over the sanctuary).
   In a map the values are the run's own (the rules' pick on a copy of the run); outside a map they are the next map's
   hero at the selected stage, built as admission builds it. The level-up stop's cells read the same function. */
const HeroSheet = (() => {
  const html = value => escapeHtml(String(value ?? ''));
  const H = () => Game.heroLevel, maps = () => Game.mapRules;
  // The hero outside a map: entry's own snapshot, sealed hero and units, the selected stage's frailty included.
  function outsideHero(s, tier, counts, level) {
    const rules = maps(), revision = rules.revisionFor(rules.levelVersion), units = Game.mapEquations.units(revision);
    const {lifeParts, ...snapshot} = Game.mapSnapshot(s, {armorRule:2, heroLevel:H().BASE});
    const bound = rules.unitHero(snapshot, revision), frail = rules.preview(tier).effects.length >= 4 ? .94 : 1;
    const hero = H().applyMap(bound, lifeParts, level, counts, units);
    return {hero, maxHp:Math.max(1, Math.round(hero.hp*frail))};
  }
  const read = (hero, maxHp) => ({attack:hero.bladeCombat.attack, life:maxHp, guard:hero.bladeCombat.armorRating});
  // What one more point in each cell gives (the stop's and the sheet's two lines).
  function options(s, r, tier) {
    const lv = r ? maps().levelOf(r) : s.heroLevel;
    let before, after;
    if (r) {
      before = read(r.hero, r.maxHp);
      after = choice => { const next = maps().pickLevel(r, choice); return read(next.hero, next.maxHp); };
    } else {
      const at = counts => { const o = outsideHero(s, tier, counts, lv.level); return read(o.hero, o.maxHp); };
      before = at(lv.counts);
      after = choice => at({...lv.counts, [choice]:lv.counts[choice] + 1});
    }
    return H().choices.map(choice => {
      const capped = lv.counts[choice] >= H().cap;
      const next = capped ? before : after(choice);
      return {choice, capped, before:before[choice], after:next[choice]};
    });
  }
  // Everything the sheet shows, from the run when one stands, else from the save.
  function data(s, tier) {
    const run = Game.mapStatus(s).run, lv = run ? maps().levelOf(run) : null;
    const h = lv || (s.heroLevel && H().valid(s.heroLevel) ? s.heroLevel : H().fresh());
    let hero, maxHp;
    if (run) ({hero, maxHp} = {hero:run.hero, maxHp:run.maxHp});
    else ({hero, maxHp} = outsideHero(s, tier, h.counts, h.level));
    // A version 11 map in progress keeps its own rules: points are spent only at its stops (none stand outside them).
    const canSpend = run ? !!lv && run.version >= maps().pointsVersion : true;
    return {run, tier:run ? run.tier : tier, level:h.level, xp:h.xp, need:H().need(h.level), pending:canSpend ? h.pending : 0,
      counts:h.counts, maxHp, attack:hero.bladeCombat.attack, guard:hero.bladeCombat.armorRating,
      // Only a field the fight itself reads (PD condition): the swing interval (hunting-map.js passes run.hero.intervalMs).
      // The critical chance is not shown: the fight computes it (affix-combat.js critChance adds affix and opening bonuses).
      speed:Number.isFinite(hero.intervalMs) && hero.intervalMs > 0 ? 1000/hero.intervalMs : null,
      lifeHeld:!!run && canSpend && !!maps().foodHeld?.(run),
      cells:lv || !run ? options(s, run, tier) : []};
  }
  // The gains read the rules (attack +4%, guard +25); health's is the fight's own (after − before), as on the stop.
  const names = {attack:['sword','공격',() => '+' + Math.round(H().bonus.attack*100) + '%'], life:['heart','체력',o => '+' + fmt(o.after - o.before)],
    guard:['shield','방어',() => '+' + H().bonus.guard]};
  const number = {attack:v => (Math.round(v*10)/10).toFixed(1), life:v => fmt(v), guard:v => fmt(Math.round(v))};
  // chosen: {choice} while the pressed cell shows (0.6 s); every cell is locked then.
  function markup(d, {chosen = null, place = 'hunt'} = {}) {
    const H_ = H(), share = Math.max(0, Math.min(100, Math.floor(100*d.xp/d.need)));
    const speed = d.speed !== null ? ' · <span>공격속도 <b>' + (Math.round(d.speed*100)/100).toFixed(2) + '회/초</b></span>' : '';
    const cells = d.cells.map(o => {
      const [art, name, gainOf] = names[o.choice], n = number[o.choice], count = d.counts[o.choice];
      const held = o.choice === 'life' && d.lifeHeld, off = o.capped || d.pending < 1 || held;
      const word = o.choice === 'life' ? '최대 체력' : name;
      const label = o.capped ? name + ' 최대, 더 올릴 수 없음' : held ? name + ', 보급을 받은 뒤 계속하면 올릴 수 있습니다' :
        d.pending < 1 ? name + ' ' + count + '/' + H_.cap + ', 포인트 없음' :
        name + ' ' + gainOf(o) + ', ' + word + ' ' + n(o.before) + ', 누르면 ' + n(o.after) + ', ' + count + '/' + H_.cap;
      const value = o.capped ? n(o.before) : held ? '보급 뒤 계속' : (o.choice === 'life' ? '최대 ' : '') + n(o.before) + ' → <b>' + n(o.after) + '</b>';
      return '<button type="button" class="hm-sheet-pick" data-map-action="sheet-pick" data-sheet-pick="' + o.choice + '"' +
        (off ? ' disabled' : ' aria-disabled="' + (chosen !== null) + '"') + (chosen !== null ? ' data-selected="' + (chosen.choice === o.choice) + '"' : '') +
        ' aria-label="' + html(label) + '"><span class="hm-level-name">' + icon(art) + name + (held ? '' : ' ' + (o.capped ? '최대' : gainOf(o))) + '</span>' +
        '<span class="hm-level-value">' + value + '</span><small class="hm-sheet-count" aria-hidden="true">' + count + '/' + H_.cap + '</small></button>';
    }).join('');
    const where = d.run ? '' : ' · ' + d.tier + '단계 입장 기준';
    const hint = d.pending < 1 ? '레벨을 올리면 포인트' : '누를 때마다 포인트 1';
    return '<div class="hm-hero-sheet" data-sheet-place="' + place + '" role="group" aria-labelledby="hm-sheet-title">' +
      '<header class="hm-sheet-head"><h3 id="hm-sheet-title" tabindex="-1">Lv.' + d.level + ' · 포인트 ' + d.pending + '</h3>' +
      '<span class="hm-sheet-xp" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + share + '"><i style="width:' + share + '%"></i></span>' +
      '<small>다음 레벨까지 ' + fmt(Math.max(0, d.need - d.xp)) + where + '</small></header>' +
      '<div class="hm-sheet-stats"><p><span>최대 체력 <b>' + fmt(Math.ceil(d.maxHp)) + '</b></span> · <span>방어 <b>' + fmt(Math.round(d.guard)) + '</b></span></p>' +
      '<p><span>공격 <b>' + number.attack(d.attack) + '</b></span>' + speed + '</p></div>' +
      '<p class="hm-sheet-hint">' + hint + '</p>' +
      '<div class="hm-discovery-row hm-sheet-row" role="group" aria-label="능력 포인트 쓰기">' + cells + '</div></div>';
  }
  return {options, data, markup, names, number};
})();
