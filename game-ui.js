/* Approved visual layout; ui.js owns rendering and durable actions. */
const GameUI = (() => {
  // FW1's first-weapon guide is merged into the chapter panel and its gold frame (plan §11). The damage line under
  // 숲 사냥 stays for chapter 1 while the worn weapon is in view; the fixed column widths keep the hammer still (D1).
  function forestDamageLine(s, layout) {
    if (archiveBlade || Apprentice.progress(s).finished) return;
    const shown = ForgeItemView.shown, target = layout.querySelector('.forge-actions [data-go="forest"]');
    if (!target || shown?.wornSlot !== 'weapon') return;
    const text = (() => { try { return UnitDisplay.weaponOf(s, shown.item || Game.blades.current(s)).dpsText; } catch { return ''; } })();
    if (!text) return;
    const line = document.createElement('small');
    line.id = 'first-weapon-attack';
    line.textContent = '초당 ' + text;
    target.setAttribute('aria-label', '숲 사냥 · 초당 피해 ' + text);
    target.append(line);
  }

  function forge(s, html) {
    if (phonePage('forge') !== 'work') return html;
    const template = document.createElement('template');
    template.innerHTML = html;
    const layout = template.content.querySelector('.forge-layout');
    const panel = layout?.querySelector('.panel');
    if (!panel) return html;
    layout.classList.add('forge-control-layout');
    const scene = layout.querySelector('.scene');
    if (!layout.classList.contains("blade-layout") && s.swordRecord && s.weapon.recordId === s.swordRecord.id && s.weapon.grade > 0 &&
        scene.querySelector('canvas[data-sprite^="blade"]')) {
      scene.dataset.swordGrade = s.weapon.grade;
      const emblem = ['map-pin', 'gem', 'sparkles', 'crown'][s.weapon.grade];
      scene.querySelector('.location svg').outerHTML = icon(emblem);
    }
    panel.className = 'forge-console';
    const stats = panel.querySelector('.stats');
    stats.className = 'forge-readout';
    const risk = panel.querySelector('.forge-support .round');
    risk.className = 'forge-help';
    stats.querySelector('.line').append(risk);
    const primary = panel.querySelector(':scope > .primary');
    if (panel.querySelector(':scope > .action')) layout.classList.add('forge-extra-action');
    const support = panel.querySelector('.forge-support');
    support.className = 'forge-actions';
    if (primary) {
      primary.className = 'forge-strike';
      const symbol = primary.querySelector("svg,.control-art");
      const cost = primary.querySelector('small');
      symbol?.remove(); cost?.remove();
      const label = document.createElement('b');
      label.textContent = primary.textContent.replace('강화하기', '강화');
      primary.replaceChildren();
      if (symbol) primary.append(symbol);
      primary.append(label);
      if (cost) primary.append(cost);
      support.insertBefore(primary, support.children[1]);
    } else support.classList.add('forge-actions--secondary');
    ForgeItemView.decorate(s,layout);
    EmberScene.home(s,layout);
    forestDamageLine(s,layout);
    return template.innerHTML;
  };
  function shell() {
    if(!state) return;
    let tools=document.querySelector('.ui-utilities');
    if(!tools) {
      tools=document.createElement('details');tools.className='ui-utilities';
      const testEntry = testMenuAvailable() ? openBtn('testMenu',icon('flame')+'테스트','ghost') : '';
      tools.innerHTML='<summary>'+icon('menu')+'<span>메뉴</span></summary><div class="ui-utility-content">'+openBtn('settings',icon('settings')+'설정','ghost')+testEntry+'</div>';
      document.querySelector('header .headwrap').append(tools);
    }
    const content=tools.querySelector('.ui-utility-content');
    const titleActions=document.querySelector('#title .title-actions');
    content.querySelector('.title-actions')?.remove();if(titleActions)content.append(titleActions);
    // The screen's own item (data-menu-lead: the hunt's `지도 효과`) stands first, before `설정` (docs/boss-auto/plan.md §6).
    for(const old of content.querySelectorAll(':scope>[data-menu-lead]'))old.remove();
    const lead=titleActions?.querySelector('[data-menu-lead]');
    if(lead)content.prepend(lead);
    if(current()==='forge'&&phonePage('forge')==='work') {
      const rail=document.createElement('nav');rail.className='ui-forge-rail';rail.setAttribute('aria-label','대장간 작업');
      const armor = gear === "armor";
      const stage = document.querySelector('.forge-layout .stage-side');
      if (!stage || stage.closest(".forge-empty-results")) return;
      if (archiveBlade) {
        rail.innerHTML = go('forge/craft',icon('anvil')+'<span>제작</span>', '') + go('forge/training',icon('hammer')+'<span>수련</span>', '') +
          '<button data-blade-home="'+gear+'">'+icon(armor?'shield':'sword')+'<span>'+(armor?'방어구':'무기')+' 복귀</span></button>';
      } else if (ForgeItemView.shown && !ForgeItemView.shown.wornSlot) {
        const q = ForgeItemView.shown;
        const collection = q.type === "outfit" ? openBtn("outfit:slots",icon("shield") + "<span>착용 장비</span>") :
          openBtn(armor ? "bladeArmorCollection" : "bladeCollection",icon(armor ? "shield" : "sword") + "<span>" + (armor ? "방어구함" : "무기함") + "</span>");
        const styles = stage.parentElement.querySelector('.forge-actions [data-open="bladeStyles"]');
        styles.insertAdjacentHTML("beforebegin",ForgeItemView.equipButton(q));
        // 검술 버튼은 세우지 않는다(2026-12-16). 작업 줄로 옮기면 숨긴 칸이 줄 맨 위에 빈 자리로 남으므로 여기서 뺀다.
        styles.remove();
        rail.insertAdjacentHTML("beforeend",collection + go("forge/orders",icon("scroll-text") + "<span>의뢰</span>"));
      } else if (forgeOutfitSlot) {
        rail.innerHTML = openBtn('outfit:forgeEquip:' + forgeOutfitSlot,icon('backpack')+'<span>장비 선택</span>') +
          go('forge/orders',icon('scroll-text')+'<span>의뢰</span>');
      } else {
        rail.innerHTML = openBtn(armor ? 'bladeArmorCraft' : 'bladeCraft',icon('anvil')+'<span>제작</span>') +
          openBtn(armor ? 'bladeArmorCollection' : 'bladeCollection',icon(armor ? 'shield' : 'sword')+'<span>'+(armor?'방어구함':'무기함')+'</span>') +
          go('forge/orders',icon('scroll-text')+'<span>의뢰</span>');
        const item = armor ? Game.blades.currentArmor(state) : Game.blades.current(state);
        if (item.level === 7 && Swordcraft.stageIndex(item) === 0) {
          const craft = rail.firstElementChild;
          const title = armor ? Game.blades.armorStageNames[0] : Swordcraft.stages[0].title;
          craft.classList.add('forge-first-process');
          craft.querySelector('span').textContent = title;
          craft.insertAdjacentHTML('beforeend','<small>+'+Swordcraft.stages[0].target+' 제작</small>');
        }
      }
      // Cards 6~8 of the first journey train in the drill scene: this is the way back to it from the bench.
      const drillOpen = state.firstJourney && state.firstJourney.claimed >= 5 && state.firstJourney.claimed < Game.firstJourney.last;
      if (drillOpen && !rail.querySelector('[data-go="forge/training"]')) {
        rail.insertAdjacentHTML('afterbegin', go('forge/training',icon('hammer')+'<span>수련</span>', ''));
        queueMicrotask(() => FirstForestView.selectGuideTarget());
      }
      const orderButton = rail.querySelector('[data-go="forge/orders"]');
      if (orderButton) {
        const order = Game.currentOrder(state);
        const progress = order ? Math.max(0, Math.min(1, state.best / order[0])) : 1;
        const description = !order ? '모든 의뢰 완료' : state.best >= order[0] ? '보상 수령 가능' :
          '진척도 ' + state.best + ' / ' + order[0];
        orderButton.classList.add('forge-order-progress');
        orderButton.setAttribute('aria-label', '의뢰 · ' + description);
        orderButton.insertAdjacentHTML('beforeend', '<span class="order-menu-track" aria-hidden="true"><i style="width:' +
          progress * 100 + '%"></i></span>');
      }
      if (Game.affixList && (!archiveBlade || gear === "weapon")) {
        const q = ForgeItemView.shown;
        const id = archiveBlade ? (gear === "weapon" && state.weapon.recordId ? "j:"+state.weapon.recordId : null) : q?.id;
        const craft = rail.querySelector('[data-open="bladeCraft"],[data-open="bladeArmorCraft"],[data-go="forge/craft"]') || (q && !q.wornSlot ? rail.querySelector('[data-open="bladeCollection"],[data-open="bladeArmorCollection"],[data-open="outfit:slots"]') : null);
        const html = id ? AffixView.link(id,"옵션 제작") : openBtn("affix:list",icon("anvil")+"옵션 제작");
        if(craft && ["bladeCraft","bladeArmorCraft"].includes(craft.dataset.open)) {
          if(!craft.classList.contains("forge-first-process")) craft.querySelector("span").textContent="옵션 제작";
        } else if(craft) craft.outerHTML=html;
        else rail.insertAdjacentHTML("afterbegin",html);
      }
      stage.append(rail);
      if (!archiveBlade) stage.insertAdjacentHTML("beforeend",ForgeItemView.disposalButtons());
      if (state.best > 0) {
        const duel = document.createElement('button');
        duel.className = 'ui-daily-duel';
        duel.dataset.duel = '';
        duel.innerHTML = icon('swords') + '<span>오늘의 시검</span>';
        stage.append(duel);
      }
      reveal(stage);
    }
    revealShell();
    const growth=document.querySelector('.progression-stage');if(growth)growth.innerHTML=icon('sparkles');
  }
  // OB1 progressive disclosure (plan §11) and the panel's cells (plan §6.2 v3.2, design-review-v3 R2·R4). A hidden
  // control keeps its place in the grid or rail (so the hammer and the hunt button never move) and leaves the tab order
  // and the accessibility tree. Visibility comes from the saved progress only.
  function hide(node) {
    if (!node) return;
    node.dataset.reveal = 'off';
    node.inert = true;
    node.setAttribute('aria-hidden', 'true');
  }
  function reveal(stage) {
    const layout = stage.closest('.forge-layout');
    let r;
    try { r = Apprentice.reveal(state); } catch (error) { console.error(error); return; }
    const chapter = Apprentice.progress(state);
    const actions = layout.querySelector('.forge-actions');
    const rail = stage.querySelector('.ui-forge-rail:not(.forge-dispose-rail)');
    const styleCell = actions?.querySelector(':scope > [data-open="bladeStyles"]');
    const railStyle = rail?.querySelector('[data-open="bladeStyles"]');
    const emberCell = actions?.querySelector(':scope > .ember-home-start');
    // An ember picked on the bench turns the ember cell into 세공 · 세 번 멈춤 (D10). A pick that can no longer craft
    // (the ember was spent, or it does not fit this piece) leaves a disabled button: that is not a pick, the panel returns.
    const picking = !!emberCell?.matches('[data-affix-act]:not(:disabled),[data-home-risk]:not(:disabled)');
    // Rails (§11 3·6~9). 오늘의 시검 has no other entrance, so it is never folded on 320 either (PD R10).
    if (!r.affixRail) for (const node of stage.querySelectorAll(':is([data-open="bladeCraft"],[data-open="bladeArmorCraft"],[data-open^="affix:"]):not(.forge-first-process)'))
      if (node.closest('.ui-forge-rail')) hide(node);
    if (!r.bladeCollection) hide(rail?.querySelector('[data-open="bladeCollection"],[data-open="bladeArmorCollection"]'));
    if (!r.orders) hide(rail?.querySelector('[data-go="forge/orders"]'));
    if (!r.disposal) for (const node of stage.querySelectorAll('.forge-dispose-rail [data-forge-preview]')) hide(node);
    if (!r.dailyBlade) hide(stage.querySelector('.ui-daily-duel'));
    // The ember bench row (§11 1): hidden in place until the first ember, so the rows below keep their height.
    if (!r.emberBench) hide(layout.querySelector('.ember-home'));
    // Guards (§11 5) and the slot choices (§11 10).
    if (!r.guards) hide(layout.querySelector('.forge-guard-button'));
    if (!r.filters) for (const node of layout.querySelectorAll('.forge-slot-switch :is([data-open="outfit:forge"],[data-open="forgeItem:filter"])'))
      hide(node);
    if (Game.firstJourney.growing(state)) {
      // During the first craft the bench only offers the fitted sword and its single ember.
      for (const node of layout.querySelectorAll('button:not(.ember-home-start):not([data-home-ember="1"])')) hide(node);
      if (state.firstJourney.ember!==1) {
        hide(layout.querySelector('.ember-home'));
        hide(emberCell);
      }
      return;
    }
    if (!actions) return;
    if (styleCell) {
      // Through the first chapter the two early-game cells stay hidden in place (an ember pick shows its own cell).
      if (!chapter.finished) {
        hide(styleCell);
        if (!picking) hide(emberCell);
      } else {
        if (!r.style) hide(styleCell);
        if (!r.emberPick && !picking) hide(emberCell);
      }
    } else {
      // 착용 keeps its own cell, as does an available craft action.
      if (railStyle && !r.style) hide(railStyle);
      if (!chapter.finished) { if (!picking) hide(emberCell); }
      else if (!r.emberPick && !picking) hide(emberCell);
    }
  }
  // Outside the forge rails: the shop tab's red dot and the menu's old play guide (§11 11·13).
  function revealShell() {
    let r;
    try { r = Apprentice.reveal(state); } catch { return; }
    if (!r.shopDot) for (const node of document.querySelectorAll('#mobileNav [data-alert]')) {
      node.removeAttribute('data-alert');
      node.removeAttribute('aria-label');
    }
  }
  // Safari may not synthesize click for a tap on non-interactive scene/HUD content.
  document.addEventListener('pointerdown',event=>{
    const menu = document.querySelector('.ui-utilities[open]');
    if (menu && !menu.contains(event.target)) menu.open = false;
  },true);
  document.addEventListener('click',event=>{
    const menu = document.querySelector('.ui-utilities[open]');
    if (menu && (!menu.contains(event.target) || event.target.closest('[data-go],[data-open],[data-lesson],[data-map-action]'))) menu.open = false;
  },true);
  document.addEventListener('keydown',event=>{
    const menu = document.querySelector('.ui-utilities[open]');
    if (event.key === 'Escape' && menu) {
      menu.open = false;
      menu.querySelector('summary').focus({preventScroll:true});
      event.preventDefault();
    }
  });
  return {forge, shell};
})();
