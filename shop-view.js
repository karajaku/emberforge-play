"use strict";
// ST1 상점 탭 (docs/shop-tab/plan.md §8). 상점 배경 한 장 위의 선반에서 품목을 고르고, 아래 계산대 판에서
// 수량·합계·구매 후 잔액을 읽고 산다. 규칙은 Game.perform("goldShop"|"shop"|"resell")에만 있다.
// 진열대·선택 품목·수량은 화면 상태라 저장하지 않는다(이번 실행 중에만 기억).
const ShopView = (() => {
  const fmt = n => Number(n).toLocaleString("ko-KR");
  const esc = text => String(text).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const maxCount = 999;
  let shelf = "gold", mode = "buy", qty = 1;
  const chosen = {gold:"", buy:"", sell:""};

  const goldItems = [
    {id:"scroll", icon:"assets/shop/scroll-forge-10.png", text:"장착하면 대장간 강화 성공률 ×1.1 · 시도마다 1장"},
    {id:"tank", icon:"assets/shop/oxygen-tank.png", text:"심해 광산 탐사 1회"},
  ];
  const guardIcons = ["assets/leaf.png", "assets/hammer.png", "assets/star.png"];
  const relicOrder = ["steady","balance","gamble","option","fate","white","chaos","origin"];
  // 포인트 진열대의 그림: 가호는 대장간의 가호 그림, 유물 뽑기는 기존 아이템 시트의 보물 상자, 유물 주문서는 생성한 8칸 시트.
  function pointArt(item) {
    if (item.charm !== undefined) return '<img alt="" src="' + guardIcons[item.charm] + '">';
    if (item.id === "3") return '<i class="shop-atlas shop-chest" aria-hidden="true"></i>';
    return '<i class="shop-atlas shop-relic" style="--relic:' + relicOrder.indexOf(item.id) + '" aria-hidden="true"></i>';
  }

  function routeShelf() {
    return location.hash.split("/")[1] === "points" ? "points" : "gold";
  }
  // The tab reopens the last shelf seen in this run (plan §8).
  const tabTarget = () => shelf === "points" ? "shop/points" : "shop";

  function goldEntry(s, id) {
    const meta = Game.goldShopItems[id], item = goldItems.find(x => x.id === id);
    return {id, name:meta.name, unit:meta.unit, icon:'<img alt="" src="' + item.icon + '">', text:item.text,
      price:Game.goldShopPrice(s, id), owned:meta.owned(s), currency:"G", step:1};
  }
  function pointEntry(s, item, selling) {
    const owned = item.id === "3" ? s.relics.length : RelicShop.owned(s, item);
    const step = selling && !Number.isInteger(item.sell) ? 2 : 1;
    return {id:item.id, name:item.name, unit:"개", icon:pointArt(item), text:item.text, item,
      price:selling ? item.sell : item.price, owned, currency:"P", step, relicDraw:item.id === "3"};
  }
  function entries(s) {
    if (shelf === "gold") return goldItems.map(x => goldEntry(s, x.id));
    const selling = mode === "sell";
    return RelicShop.catalog.map(item => selling && !(item.sell && RelicShop.owned(s, item)) ? null : pointEntry(s, item, selling));
  }
  const key = () => shelf === "gold" ? "gold" : mode;
  function selected(s) {
    const id = chosen[key()];
    return entries(s).find(e => e && e.id === id) || null;
  }
  function limit(s, e) {
    if (!e) return 0;
    if (shelf === "points" && mode === "sell") return Math.floor(e.owned / e.step) * e.step;
    if (e.relicDraw) return s.points >= e.price && s.relics.length < 20 ? 1 : 0;
    const balance = shelf === "gold" ? s.gold : s.points;
    return Math.min(maxCount, Math.floor(balance / e.price));
  }
  const ceiling = (s, e) => e.relicDraw ? 1 : shelf === "points" && mode === "sell" ? Math.max(e.step, limit(s, e)) : maxCount;

  // 10% 주문서 1장이 이 장비의 다음 강화에서 아끼는 기대 골드(plan §4.1: Δp × C / p, 하락·파괴를 막았을 때의 하한).
  function scrollAdvice(s, q, opts = {}) {
    const price = Game.goldShopPrice(s, "scroll");
    if (!q) return {text:"착용한 무기가 없습니다."};
    const label = (opts.label || "지금 장비") + " +" + fmt(q.item.level);
    if (q.item.level >= 20) return {text:label + ": 더 강화할 단계가 없습니다."};
    const p = q.unscrolledSuccess;
    if (!(p < 100)) return {text:label + ": 성공 100%라 주문서를 쓰지 않습니다."};
    const p2 = Game.blades.economy.scrolledQuote({scrollOn:true, scrolls:1}, {success:p}).success;
    const odds = "성공 " + fmt(p) + "% → " + fmt(p2) + "%";
    if (Game.blades.economy.activeGuards(s)[2])
      return {text:label + ": " + odds + " · 신의 가호로 비용 0이라 골드 절감 0 · 신의 가호 0.1개 절약", loss:true};
    const save = (p2 - p) * q.baseCost / p;
    const amount = save < 1 ? "1 G 미만" : "약 " + fmt(Math.round(save)) + " G";
    const gain = save > price;
    return {text:label + ": " + odds + " · 1장당 " + amount + " 절약 / 주문서 " + fmt(price) + " G · " + (gain ? "이득" : "손해"), loss:!gain};
  }
  function wornQuote(s) {
    const id = Game.blades.state(s).equipped;
    return id ? Game.forgeItems.quote(s, id) : null;
  }
  function tankAdvice(s) {
    const lines = [];
    if (s.journeyEconomy) lines.push("한 번에 10걸음 · " + fmt(Game.journeyMineDepth) + " m까지");
    if (typeof Game.tankOutlook === "function") {
      const o = Game.tankOutlook(s, Date.now());
      lines.push("기대 광물 약 " + fmt(Math.round(o.ore)) + " G · 가호 약 " + fmt(Math.round(o.charms * 10) / 10) + "개");
    } else lines.push("광물과 정령·대장장이 가호를 캡니다");
    const text = lines.join(" · ");
    return Game.canExploreMine(s) ? {text} : {text, entry:"광산 입장: " + Game.mineEntryRequirement(s)};
  }

  function tag(e) {
    const value = (mode === "sell" && shelf === "points" ? "+" : "") + fmt(e.price) + " " + e.currency;
    return '<span class="shop-tag">' + value + '</span>';
  }
  function shelfButton(s, e, index) {
    if (!e) return '<span class="shop-gap" aria-hidden="true"></span>';
    const on = chosen[key()] === e.id;
    const short = mode === "buy" && limit(s, e) < 1;
    const owned = e.relicDraw ? fmt(e.owned) + "/20" : fmt(e.owned);
    return '<button type="button" class="shop-item" data-shop-item="' + esc(e.id) + '" aria-pressed="' + on + '"' +
      (short ? ' data-short' : '') + ' style="--slot:' + index + '" aria-label="' + esc(e.name + " · " +
        (mode === "sell" && shelf === "points" ? "되파는 값 " : "") + fmt(e.price) + " " + e.currency + " · 보유 " + owned +
        (short ? " · " + (shelf === "gold" ? "골드" : "포인트") + " 부족" : "")) + '">' +
      '<span class="shop-art">' + e.icon + '<b class="shop-owned">' + owned + '</b></span>' + tag(e) + '</button>';
  }

  function counter(s, modes) {
    const e = selected(s);
    const selling = shelf === "points" && mode === "sell";
    const verb = selling ? "되팔기" : "구매";
    if (!e) {
      return '<div class="shop-counter"><div class="shop-head">' + modes + '</div><p class="shop-pick" aria-live="polite">' +
        (selling && !entries(s).some(Boolean) ? "되팔 가호나 유물 주문서가 없습니다." : "진열대에서 고르세요.") + '</p>' +
        '<div class="shop-checkout"><span></span><button type="button" class="shop-buy" disabled>' + verb + '</button></div></div>';
    }
    const top = ceiling(s, e);
    qty = Math.max(e.step, Math.min(qty, top));
    const balance = shelf === "gold" ? s.gold : s.points, total = e.price * qty;
    const short = selling ? 0 : Math.max(0, total - balance);
    const max = limit(s, e);
    let notes = "";
    if (shelf === "gold" && e.id === "scroll") {
      const a = scrollAdvice(s, wornQuote(s));
      notes += '<p class="shop-note"' + (a.loss ? ' data-loss' : '') + '>' + esc(a.text) + '</p>';
    }
    if (shelf === "gold" && e.id === "tank") {
      const a = tankAdvice(s);
      notes += '<p class="shop-note">' + esc(a.text) + '</p>' + (a.entry ? '<p class="shop-note" data-loss>' + esc(a.entry) + '</p>' : '');
    }
    if (selling && e.item.charm !== undefined && s.enabled[e.item.charm] && e.owned - qty <= 0)
      notes += '<p class="shop-note shop-warn">장착 중인 ' + esc(e.name) + '가 0개가 되어 장착이 풀립니다.</p>';
    const amount = selling ? "+" + fmt(total) + " P" : fmt(total) + " " + e.currency;
    const after = selling ? "남는 " + fmt(e.owned - qty) + "개 · " + fmt(s.points + total) + " P" :
      short ? (shelf === "gold" ? "골드 " : "포인트 ") + fmt(short) + " " + e.currency + " 부족" : "구매 후 " + fmt(balance - total) + " " + e.currency;
    const chip = (value, label, disabled) => '<button type="button" class="shop-chip" data-shop-qty="' + value + '"' +
      (disabled ? " disabled" : "") + '>' + label + '</button>';
    const one = e.relicDraw;
    const qtyRow = '<div class="shop-qty" role="group" aria-label="수량">' +
      '<button type="button" class="shop-step" data-shop-qty="-" aria-label="수량 줄이기"' + (one || qty <= e.step ? " disabled" : "") + '>−</button>' +
      '<output class="shop-count" aria-live="polite">' + fmt(qty) + '</output>' +
      '<button type="button" class="shop-step" data-shop-qty="+" aria-label="수량 늘리기"' + (one || qty + e.step > top ? " disabled" : "") + '>+</button>' +
      chip(e.step, "×" + e.step, one) + chip(10, "×10", one || 10 > top || 10 % e.step !== 0) +
      chip("max", selling ? "전부" : "최대", one || max < 1) + '</div>';
    const owned = e.relicDraw ? "유물 " + fmt(e.owned) + "/20" : "보유 " + fmt(e.owned) + e.unit;
    const disabled = selling ? qty > e.owned : short > 0 || max < 1;
    return '<div class="shop-counter">' +
      '<div class="shop-head"><b>' + esc(e.name) + '</b><span>' + owned + '</span>' + modes + '</div>' +
      '<p class="shop-effect">' + esc(e.text || "") + '</p>' + notes + qtyRow +
      '<div class="shop-checkout"><span class="shop-total"><b>' + amount + '</b><small' + (short ? ' data-short' : '') + '>' + after + '</small></span>' +
      '<button type="button" class="shop-buy" data-shop-buy' + (disabled ? " disabled" : "") + '>' + verb + '<small>' + amount + '</small></button></div></div>';
  }

  function view(s) {
    shelf = routeShelf();
    if (shelf === "gold") mode = "buy";
    const list = entries(s);
    const supply = dailyAvailable(s);
    // The supply crate stands at the left of the shelf boards: at 320×568 the lower left is the bottom shelf's first item.
    const crate = '<button type="button" class="shop-supply" data-open="daily"' + (supply ? ' data-ready' : '') + ' aria-label="오늘의 보급품' +
      (supply ? " · 받을 수 있음" : " · 오늘 수령 완료") + '"><img alt="" src="assets/hunt/exploration-supply.png"><small>보급품</small></button>';
    const boards = '<div class="shop-boards" role="group" aria-label="진열대">' + crate +
      [["gold", "골드", fmt(s.gold) + " G", "shop"], ["points", "포인트", fmt(s.points) + " P", "shop/points"]].map(([id, label, value]) =>
        '<button type="button" class="shop-board" data-shop-shelf="' + id + '" aria-pressed="' + (shelf === id) + '"><small>' + label +
        ' 진열대</small><b>' + value + '</b></button>').join("") + '</div>';
    const modes = shelf === "points" ? '<div class="shop-modes" role="group" aria-label="사기와 팔기">' +
      [["buy", "사기"], ["sell", "팔기"]].map(([id, label]) => '<button type="button" data-shop-mode="' + id + '" aria-pressed="' +
        (mode === id) + '">' + label + '</button>').join("") + '</div>' : "";
    const rows = shelf === "gold" ? [[], list, []] : [list.slice(0, 4), list.slice(4, 8), list.slice(8, 12)];
    const shelves = '<div class="shop-shelves" data-count="' + (shelf === "gold" ? 2 : 4) + '">' + rows.map((row, r) =>
      '<div class="shop-row" style="--row:' + r + '">' + row.map((e, i) => shelfButton(s, e, i)).join("") + '</div>').join("") + '</div>';
    return '<section class="shop-scene" data-shelf="' + shelf + '" data-mode="' + mode + '" aria-label="상점">' + boards + shelves +
      '<div class="shop-desk">' + counter(s, modes) + '</div></section>';
  }

  function refocus(selector) {
    document.querySelector(selector + ":not(:disabled)")?.focus({preventScroll:true});
  }
  // The bought item's picture flies from its shelf to the bag tab (plan §8). Skipped when motion is reduced.
  function fly(from) {
    const target = document.querySelector('#mobileNav [data-go="bag"]');
    if (!from || !target || !motionEnabled()) return;
    const a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
    const ghost = from.cloneNode(true);
    ghost.className = "shop-flight";
    Object.assign(ghost.style, {left:a.left + "px", top:a.top + "px", width:a.width + "px", height:a.height + "px"});
    document.body.append(ghost);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    ghost.animate([{transform:"translate(0,0) scale(1)", opacity:1},
      {transform:"translate(" + dx * .5 + "px," + (dy * .5 - 40) + "px) scale(.8)", opacity:1, offset:.5},
      {transform:"translate(" + dx + "px," + dy + "px) scale(.35)", opacity:.2}], {duration:520, easing:"ease-in"}).finished
      .finally(() => ghost.remove());
  }

  // Returns true when the press belonged to the shop scene.
  function click(d, s) {
    if (d.shopShelf) {
      nav(d.shopShelf === "points" ? "shop/points" : "shop");
      refocus('[data-shop-shelf="' + d.shopShelf + '"]');
      return true;
    }
    if (d.shopMode) {
      mode = d.shopMode; qty = 1; render();
      refocus('[data-shop-mode="' + d.shopMode + '"]');
      return true;
    }
    if (d.shopItem) {
      if (chosen[key()] !== d.shopItem) qty = 1;
      chosen[key()] = d.shopItem; render();
      refocus('[data-shop-item="' + CSS.escape(d.shopItem) + '"]');
      return true;
    }
    if (d.shopQty) {
      const e = selected(s);
      if (!e) return true;
      const top = ceiling(s, e);
      if (d.shopQty === "-") qty -= e.step;
      else if (d.shopQty === "+") qty += e.step;
      else if (d.shopQty === "max") qty = Math.max(e.step, limit(s, e));
      else qty = Number(d.shopQty);
      qty = Math.max(e.step, Math.min(top, qty));
      render();
      refocus('[data-shop-qty="' + CSS.escape(d.shopQty) + '"]');
      if (!document.activeElement?.matches("[data-shop-qty]")) refocus(".shop-count + .shop-step");
      return true;
    }
    if ("shopBuy" in d) {
      const e = selected(s);
      if (!e) return true;
      const count = qty, picture = document.querySelector('[data-shop-item="' + CSS.escape(e.id) + '"] .shop-art');
      const selling = shelf === "points" && mode === "sell";
      const owned = () => shelf === "gold" ? Game.goldShopItems[e.id].owned(state) : e.relicDraw ? state.relics.length : RelicShop.owned(state, e.item);
      const before = owned(), pointsBefore = state.points, goldBefore = state.gold;
      qty = 1; // quantity returns to ×1 after every purchase (plan §8)
      const action = shelf === "gold" ? "goldShop" : selling ? "resell" : "shop";
      const arg = e.relicDraw ? e.id : {id:e.id, count};
      Promise.resolve(act(action, arg)).then(() => {
        const paid = shelf === "gold" ? state.gold < goldBefore : state.points < pointsBefore;
        if (!selling && paid && owned() >= before) fly(picture);
        refocus("[data-shop-buy]");
        if (!document.activeElement?.matches("[data-shop-buy]")) refocus('[data-shop-item="' + CSS.escape(e.id) + '"]');
      });
      return true;
    }
    return false;
  }
  return {view, click, tabTarget, scrollAdvice, routeShelf};
})();
