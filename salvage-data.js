"use strict";

// Awakening stone values (docs/salvage-awakening/plan.md §3.4). Pure data between the two markers, like drop-data.js:
// the rules (salvage-rules.js) read every number from here and keep no copy. null in a filter means "all".
const SalvageData = /*JSON*/{
 "format": 1,
 "name": "salvage",
 "definitions": [
  {"key": "stone.start", "unit": "각성석", "meaning": "기본량의 시작값. 베이스 1 일반 장비는 시작값 + 베이스당", "range": [0, 20], "integer": true},
  {"key": "stone.perBase", "unit": "각성석/베이스", "meaning": "베이스가 하나 오를 때 더하는 기본량", "range": [0, 5], "integer": true},
  {"key": "stone.rarity", "unit": "배", "meaning": "등급 배수: 일반·매직·레어·유니크. 유니크는 일반의 10배 이하(전설 불씨의 기대 이득을 0으로 두는 상한)", "range": [1, 10], "integer": true},
  {"key": "stone.tierPercent", "unit": "%/티어", "meaning": "가장 높은 옵션 티어 하나에 붙는 보탬", "range": [0, 10], "integer": true},
  {"key": "stone.legacyTiers", "unit": "티어", "meaning": "옛 1~4티어 옵션을 지금 티어로 셀 때의 값", "range": [1, 10], "integer": true},
  {"key": "stone.levelFrom", "unit": "아이템 레벨", "meaning": "이 레벨을 넘은 뒤부터 고레벨 몫을 센다", "range": [60, 100], "integer": true},
  {"key": "stone.levelStep", "unit": "아이템 레벨", "meaning": "고레벨 몫 1이 오르는 간격", "range": [10, 50], "integer": true},
  {"key": "stone.levelMax", "unit": "각성석", "meaning": "고레벨 몫의 최댓값", "range": [0, 12], "integer": true},
  {"key": "stone.enhanceFrom", "unit": "강화", "meaning": "이 강화 단계부터 보탬이 붙는다", "range": [12, 20], "integer": true},
  {"key": "stone.enhancePercent", "unit": "%/단계", "meaning": "강화 한 단계의 보탬. 11을 넘으면 강화하고 분해하는 이득이 생긴다", "range": [0, 11], "integer": true},
  {"key": "stone.refundPercent", "unit": "%", "meaning": "분해·판매·환생 때 돌려주는, 그 장비에 쓴 각성석", "range": [50, 100], "integer": true},
  {"key": "stone.cap", "unit": "각성석", "meaning": "보유 상한", "range": [99999, 999999999], "integer": true},
  {"key": "awaken.from", "unit": "회", "meaning": "각성 비용 구간이 시작되는 횟수", "range": [1, 30], "integer": true},
  {"key": "awaken.units", "unit": "기본량", "meaning": "구간마다 1회에 드는 기본량의 배수. 줄어들지 않는다", "range": [1, 10], "integer": true},
  {"key": "rack.spare", "unit": "칸", "meaning": "보관함마다 정원 뒤에 두는 예비 칸. 이미 채운 저장이 열려야 하므로 줄이지 않는다", "range": [80, 80], "integer": true},
  {"key": "filter", "unit": "조건", "meaning": "일괄·자동·가이드의 첫 조건. null은 모두", "basis": "docs/salvage-awakening/plan.md 5.2절"}
 ],
 "params": {
  "stone": {"start": 4, "perBase": 1, "rarity": [1, 2, 5, 10], "tierPercent": 5, "legacyTiers": [3, 5, 8, 10],
   "levelFrom": 60, "levelStep": 20, "levelMax": 6, "enhanceFrom": 12, "enhancePercent": 10, "refundPercent": 100, "cap": 9999999},
  "awaken": {"from": [1, 6, 21], "units": [1, 2, 3]},
  "rack": {"spare": 80},
  "filter": {
   "bulk": {"kinds": null, "base": null, "tier": 3, "rarity": ["normal", "magic"]},
   "auto": {"kinds": null, "base": null, "tier": 3, "rarity": ["normal"]},
   "guide": {"kinds": null, "base": null, "tier": 3, "rarity": ["normal"]}
  }
 }
}/*JSON*/;

if (typeof module !== "undefined") module.exports = SalvageData;
