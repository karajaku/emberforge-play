"use strict";

// Diamond values (docs/diamond-draw/plan.md §6, §12.1). Pure data between the two markers, like drop-data.js:
// the rules (diamond.js, equipment-draw.js) read every number from here and keep no copy.
const DiamondData = /*JSON*/{
 "format": 1,
 "name": "diamond",
 "definitions": [
  {"key": "draw.price", "unit": "다이아/회", "meaning": "장비 뽑기 1회의 다이아 값. 권 1장과 같은 값", "basis": "docs/diamond-draw/plan.md 6절", "range": [50, 500], "integer": true},
  {"key": "draw.counts", "unit": "회", "meaning": "한 번에 뽑는 횟수 버튼", "range": [1, 10], "integer": true},
  {"key": "draw.openStage", "unit": "단계", "meaning": "다이아로 치를 수 있는 최전선 단계", "basis": "E1 측정: 8단계는 30분 골드/분 +13.95%로 반려, 10단계는 통과", "range": [8, 30], "integer": true},
  {"key": "draw.free", "unit": "0/1", "meaning": "1이면 장비 뽑기가 뽑기권·다이아 없이 나가고, 기술 뽑기도 조건·뽑기권 없이 거듭 열린다(기술 기록이 없는 저장에는 기록을 만든다). 테스트용, 2026-12-17 사용자 요청. 공개 밸런스로 돌아가려면 0", "range": [0, 1], "integer": true},
  {"key": "wallet.cap", "unit": "다이아", "meaning": "잔액 상한", "range": [9999, 9999999], "integer": true},
  {"key": "guide.grants", "unit": "다이아", "meaning": "가이드 완료 보상", "basis": "5.2절, E1·E2 측정", "range": [0, 1000], "integer": true, "step": 50}
 ],
 "params": {
  "draw": {"price": 100, "counts": [1, 10], "openStage": 10, "free": 1},
  "wallet": {"cap": 999999},
  "guide": {"grants": [
   {"id": "main.gear.draw", "board": "main.gear.draw", "name": "장비 뽑기 비교", "diamond":0,"planned":200},
   {"id": "main.awakening.first", "board": "planned.main.12", "name": "첫 각성", "diamond":0,"planned":100},
   {"id": "main.essence.craft", "board": "main.essence.craft", "name": "세 번째 옵션 지정", "diamond":0,"planned":100},
   {"id": "main.skill.equip", "board": "main.skill.equip", "name": "기술 발동 확인", "diamond":0,"planned":100},
   {"id": "main.skill.merge", "board": "main.skill.merge", "name": "기술 합성", "diamond":0,"planned":200},
   {"id": "main.skill.draw", "board": "planned.main.18", "name": "기술 뽑기 비교", "diamond":0,"planned":200},
   {"id": "main.awakening.craft", "board": "planned.main.19", "name": "별금 세공", "diamond":0,"planned":300}
  ]}
 }
}/*JSON*/;

if (typeof module !== "undefined") module.exports = DiamondData;
