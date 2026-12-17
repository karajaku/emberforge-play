"use strict";

// 잿불 대장간 게임 자료 · 각성석 (docs/salvage-awakening/plan.md 3.4절). 협업판 '아이템·드랍' 탭의 각성석 묶음이 이 파일을 다시 씁니다.
// 규칙(salvage-rules.js)은 모든 숫자를 여기서 읽고 사본을 두지 않습니다. 조건(filter)의 null은 '모두'입니다.
// 두 표시 사이의 JSON만 바뀝니다. 손으로 고친 뒤에는 node tools/salvage-data-check.cjs --format
const SalvageData = /*JSON*/{
 "format": 1,
 "name": "salvage",
 "definitions": [
  {
   "key": "stone.start",
   "name": "기본량 시작값",
   "unit": "각성석",
   "meaning": "기본량의 시작값. 베이스 1 일반 장비는 시작값 + 베이스당",
   "range": [
    0,
    20
   ],
   "integer": true
  },
  {
   "key": "stone.perBase",
   "name": "베이스당 기본량",
   "unit": "각성석/베이스",
   "meaning": "베이스가 하나 오를 때 더하는 기본량",
   "range": [
    0,
    5
   ],
   "integer": true
  },
  {
   "key": "stone.rarity",
   "name": "등급 배수",
   "unit": "배",
   "meaning": "등급 배수: 일반·매직·레어·유니크. 유니크는 일반의 10배 이하(전설 불씨의 기대 이득을 0으로 두는 상한)",
   "range": [
    1,
    10
   ],
   "integer": true,
   "parts": [
    "일반",
    "매직",
    "레어",
    "유니크"
   ],
   "rule": "뒤로 갈수록 작아지지 않고 유니크는 일반의 10배 이하"
  },
  {
   "key": "stone.tierPercent",
   "name": "옵션 티어 보탬",
   "unit": "%/티어",
   "meaning": "가장 높은 옵션 티어 하나에 붙는 보탬",
   "range": [
    0,
    10
   ],
   "integer": true
  },
  {
   "key": "stone.legacyTiers",
   "name": "옛 옵션의 티어 환산",
   "unit": "티어",
   "meaning": "옛 1~4티어 옵션을 지금 티어로 셀 때의 값",
   "range": [
    1,
    10
   ],
   "integer": true,
   "parts": [
    "옛 1티어",
    "옛 2티어",
    "옛 3티어",
    "옛 4티어"
   ],
   "rule": "뒤로 갈수록 작아지지 않는 값"
  },
  {
   "key": "stone.levelFrom",
   "name": "고레벨 몫 시작",
   "unit": "아이템 레벨",
   "meaning": "이 레벨을 넘은 뒤부터 고레벨 몫을 센다",
   "range": [
    60,
    100
   ],
   "integer": true
  },
  {
   "key": "stone.levelStep",
   "name": "고레벨 몫 간격",
   "unit": "아이템 레벨",
   "meaning": "고레벨 몫 1이 오르는 간격",
   "range": [
    10,
    50
   ],
   "integer": true
  },
  {
   "key": "stone.levelMax",
   "name": "고레벨 몫 최댓값",
   "unit": "각성석",
   "meaning": "고레벨 몫의 최댓값",
   "range": [
    0,
    12
   ],
   "integer": true
  },
  {
   "key": "stone.enhanceFrom",
   "name": "강화 보탬 시작",
   "unit": "강화",
   "meaning": "이 강화 단계부터 보탬이 붙는다",
   "range": [
    12,
    20
   ],
   "integer": true
  },
  {
   "key": "stone.enhancePercent",
   "name": "강화 보탬",
   "unit": "%/단계",
   "meaning": "강화 한 단계의 보탬. 11을 넘으면 강화하고 분해하는 이득이 생긴다",
   "range": [
    0,
    11
   ],
   "integer": true
  },
  {
   "key": "stone.refundPercent",
   "name": "쓴 각성석 반환",
   "unit": "%",
   "meaning": "분해·판매·환생 때 돌려주는, 그 장비에 쓴 각성석",
   "range": [
    50,
    100
   ],
   "integer": true
  },
  {
   "key": "stone.cap",
   "name": "보유 상한",
   "unit": "각성석",
   "meaning": "보유 상한",
   "range": [
    9999999,
    9999999
   ],
   "integer": true,
   "locked": "낮추면 그보다 많이 가진 저장이 열리지 않습니다."
  },
  {
   "key": "awaken.from",
   "name": "각성 비용 구간",
   "unit": "회",
   "meaning": "각성 비용 구간이 시작되는 횟수",
   "range": [
    1,
    30
   ],
   "integer": true,
   "parts": [
    "첫 구간",
    "둘째 구간",
    "셋째 구간"
   ],
   "rule": "첫 구간은 1이고 뒤로 갈수록 커지는 값"
  },
  {
   "key": "awaken.units",
   "name": "구간별 비용 배수",
   "unit": "기본량",
   "meaning": "구간마다 1회에 드는 기본량의 배수. 줄어들지 않는다",
   "range": [
    1,
    10
   ],
   "integer": true,
   "parts": [
    "첫 구간",
    "둘째 구간",
    "셋째 구간"
   ],
   "rule": "뒤로 갈수록 작아지지 않는 값"
  },
  {
   "key": "boss.stages",
   "name": "첫 보스 지급 단계",
   "unit": "단계",
   "meaning": "첫 보스 승리에 각성석을 주는 단계. 앞에서부터 커진다",
   "range": [
    1,
    60
   ],
   "integer": true,
   "parts": [
    "첫째",
    "둘째",
    "셋째",
    "넷째",
    "다섯째"
   ],
   "rule": "뒤로 갈수록 커지는 값"
  },
  {
   "key": "boss.gear",
   "name": "첫 보스 지급량",
   "unit": "일반 장비 개수분",
   "meaning": "그 단계에서 나오는 일반 장비 몇 개를 분해한 양을 주는가",
   "range": [
    0,
    10
   ],
   "integer": true
  },
  {
   "key": "rack.spare",
   "name": "예비 칸",
   "unit": "칸",
   "meaning": "보관함마다 정원 뒤에 두는 예비 칸. 이미 채운 저장이 열려야 하므로 줄이지 않는다",
   "range": [
    80,
    80
   ],
   "integer": true,
   "locked": "줄이면 이미 채운 저장이 열리지 않습니다."
  },
  {
   "key": "filter.bulk",
   "name": "지금 정리의 첫 조건",
   "unit": "조건",
   "meaning": "이 조건에 모두 맞는 장비만 고른다. 이미 조건을 저장한 플레이어는 자기 조건을 그대로 쓴다"
  },
  {
   "key": "filter.auto",
   "name": "자동 분해의 첫 조건",
   "unit": "조건",
   "meaning": "이 조건에 모두 맞는 새 장비만 분해한다. 이미 조건을 저장한 플레이어는 자기 조건을 그대로 쓴다"
  },
  {
   "key": "filter.guide",
   "name": "각성 안내의 첫 조건",
   "unit": "조건",
   "meaning": "각성 안내가 여는 정리 화면의 조건"
  }
 ],
 "params": {
  "stone": {
   "start": 4,
   "perBase": 1,
   "rarity": [
    1,
    2,
    5,
    10
   ],
   "tierPercent": 5,
   "legacyTiers": [
    3,
    5,
    8,
    10
   ],
   "levelFrom": 60,
   "levelStep": 20,
   "levelMax": 6,
   "enhanceFrom": 12,
   "enhancePercent": 10,
   "refundPercent": 100,
   "cap": 9999999
  },
  "awaken": {
   "from": [
    1,
    6,
    21
   ],
   "units": [
    1,
    2,
    3
   ]
  },
  "boss": {
   "stages": [
    2,
    4,
    6,
    8,
    10
   ],
   "gear": 2
  },
  "rack": {
   "spare": 80
  },
  "filter": {
   "bulk": {
    "kinds": null,
    "base": null,
    "tier": 3,
    "rarity": [
     "normal",
     "magic"
    ]
   },
   "auto": {
    "kinds": null,
    "base": null,
    "tier": 3,
    "rarity": [
     "normal"
    ]
   },
   "guide": {
    "kinds": null,
    "base": null,
    "tier": 3,
    "rarity": [
     "normal"
    ]
   }
  }
 }
}/*JSON*/;

if (typeof module !== "undefined") module.exports = SalvageData;
