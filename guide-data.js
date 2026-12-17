"use strict";
// 잿불 대장간 게임 자료 · 가이드 (GA1). 협업판 '안내' 탭의 '게임에 적용'과 tools/guide-data-check.cjs가 이 파일을 다시 씁니다.
// /*JSON*/ 두 표시 사이의 JSON만 바뀝니다. 손으로 고치지 않습니다. 검사: node tools/guide-data-check.cjs
// 엔진(web/guide-engine.js)은 여기의 값만 읽고 숫자·글의 사본을 갖지 않습니다. 각 값의 뜻·단위·범위는 definitions에 있습니다.
const GuideData = /*JSON*/{
 "format": 1,
 "name": "guide",
 "source": {
  "board": "docs/ui-structure/board.json",
  "note": "판의 '게임에 적용'이 쓴다. 손으로 고치지 않는다",
  "economy": "9b0bf8bbeb5155a8"
 },
 "definitions": [
  {
   "key": "guides",
   "unit": "개",
   "meaning": "엔진이 판의 순서대로 실행하는 가이드",
   "range": [
    0,
    64
   ],
   "integer": true
  },
  {
   "key": "guides[].objective.total",
   "unit": "회",
   "meaning": "기능을 채우는 횟수",
   "range": [
    1,
    9999
   ],
   "integer": true
  },
  {
   "key": "guides[].rewards[].amount",
   "unit": "품목 단위(골드는 G, 장비는 개)",
   "meaning": "보상 수량. 도중 지급의 보상도 같다",
   "range": {
    "골드": [
     1,
     100000
    ],
    "무기": [
     1,
     3
    ],
    "흉갑": [
     1,
     3
    ]
   },
   "integer": true
  },
  {
   "key": "guides[].grants[].at",
   "unit": "번째 진행",
   "meaning": "도중 지급이 들어오는 진행 수",
   "range": [
    1,
    "objective.total"
   ],
   "integer": true
  },
  {
   "key": "guides[].rewards[].pay",
   "meaning": "guide = 가이드가 지급, show = 표시만(게임의 다른 정산이 지급)",
   "values": [
    "guide",
    "show"
   ]
  },
  {
   "key": "guides[].claim",
   "meaning": "참이면 완료 뒤 카드의 보상 칸을 눌러 받는다. 거짓이면 완료 순간 자동으로 들어온다",
   "values": [
    true,
    false
   ]
  },
  {
   "key": "guides[].yield",
   "meaning": "준비 수치를 기다리는 동안 코드가 고르는 카드에 자리를 내준다",
   "values": [
    true,
    false
   ]
  },
  {
   "key": "guides[].stuck",
   "meaning": "할 수 없을 때(입을 장비가 없음): wait = 카드를 세우고 기다림, give = 카드를 세우지 않고 자리를 내주며 기다림, skip = 보상 없이 지나감",
   "values": [
    "wait",
    "give",
    "skip"
   ]
  },
  {
   "key": "guides[].after",
   "meaning": "앞선 일. 그 일이 끝날 때까지 카드를 세우지 않고 횟수도 세지 않는다. 뒤에 놓인 가이드도 함께 기다린다",
   "values": [
    "firstEmber"
   ]
  },
  {
   "key": "guides[].passIf",
   "meaning": "보상 없이 지나가는 조건(하나라도 맞으면). 한 번이라도 진행했으면 보지 않는다",
   "values": [
    "awakened",
    "stones"
   ]
  },
  {
   "key": "guides[].later",
   "meaning": "참이면 안내로 연 각성 창에 '나중에'가 있고, 누르면 보상 없이 끝난다",
   "values": [
    true,
    false
   ]
  },
  {
   "key": "stage",
   "unit": "스테이지",
   "meaning": "objective.stage = 적 처치를 세는 스테이지, 보상의 stage = 장비 굴림 스테이지. 비우면 어디든 / 받는 순간 서 있는 곳",
   "range": [
    1,
    9999
   ],
   "integer": true
  },
  {
   "key": "engine.offClaims",
   "meaning": "안내를 끈 저장의 수령 보상: auto = 완료 즉시 자동 지급, hold = 켤 때까지 보류",
   "values": [
    "auto",
    "hold"
   ]
  },
  {
   "key": "words",
   "unit": "자",
   "meaning": "엔진이 카드에 쓰는 글(준비 수치의 글, 수령 손의 말풍선, 기능 이름)의 길이",
   "range": [
    1,
    20
   ],
   "integer": true
  }
 ],
 "params": {
  "objectiveNames": {
   "bossChallenge": "보스 도전 버튼 터치"
  },
  "engine": {
   "offClaims": "auto"
  },
  "words": {
   "prep": {
    "bossChallenge": "보스 게이지",
    "awaken": "각성석"
   },
   "claimBubble": "가이드 완료 보상을 받으세요"
  },
  "targets": {
   "t01": {
    "name": "하단 메뉴 '보관함'",
    "control": "tab.bag"
   },
   "t03": {
    "name": "보관 장비의 나무검 칸",
    "control": "bag.item"
   },
   "t06": {
    "name": "보관 장비의 나무갑옷 칸",
    "control": "bag.item"
   }
  },
  "guides": [
   {
    "id": "gvx4pll",
    "title": "1. 이끼숲 도착",
    "doing": "이끼숲에 들어간다",
    "done": "",
    "open": "",
    "claim": true,
    "rewards": [
     {
      "type": "골드",
      "amount": 100,
      "icon": "assets/first-forest/coin.png",
      "pay": "guide"
     }
    ],
    "grants": [],
    "steps": [],
    "yield": false,
    "stuck": "wait"
   },
   {
    "id": "main.drop.weapon",
    "title": "2. 적 처치",
    "doing": "적 처치 0/3 · 보상:무기",
    "done": "무기를 획득하면 종료. 이미 쓸 무기가 있으면 생략",
    "open": "",
    "claim": true,
    "objective": {
     "action": "kill",
     "total": 3
    },
    "rewards": [
     {
      "type": "무기",
      "amount": 1,
      "icon": "assets/first-forest/sword-icon.png",
      "pay": "guide"
     }
    ],
    "grants": [],
    "steps": [],
    "yield": false,
    "stuck": "wait"
   },
   {
    "id": "main.equip.weapon",
    "title": "3. 무기 착용하기",
    "doing": "무기 착용하기 · 획득한 무기 이름",
    "done": "첫 무기를 착용하면 완료. 이미 무기를 착용했다면 생략",
    "open": "",
    "claim": true,
    "objective": {
     "action": "equip",
     "total": 1,
     "label": "무기 장착",
     "target": {
      "type": "slot",
      "slot": "weapon"
     }
    },
    "rewards": [
     {
      "type": "골드",
      "amount": 100,
      "icon": "assets/first-forest/coin.png",
      "pay": "guide"
     }
    ],
    "grants": [],
    "steps": [
     {
      "target": "t01",
      "bubble": "보관함 열기"
     },
     {
      "target": "t03",
      "bubble": ""
     }
    ],
    "yield": false,
    "stuck": "wait"
   },
   {
    "id": "glt72cq",
    "title": "적 처치",
    "doing": "",
    "done": "",
    "open": "",
    "claim": true,
    "objective": {
     "action": "kill",
     "total": 8
    },
    "rewards": [
     {
      "type": "골드",
      "amount": 100,
      "icon": "assets/first-forest/coin.png",
      "pay": "guide"
     }
    ],
    "grants": [
     {
      "at": 5,
      "rewards": [
       {
        "type": "흉갑",
        "amount": 1,
        "icon": ""
       }
      ]
     }
    ],
    "steps": [],
    "yield": false,
    "stuck": "wait"
   },
   {
    "id": "main.equip.armor",
    "title": "03. 흉갑 착용하기",
    "doing": "적 처치 0/5 · 보상:흉갑 → 흉갑 착용하기",
    "done": "흉갑 실제 장착. 이미 입었으면 생략",
    "open": "보관함",
    "claim": false,
    "objective": {
     "action": "equip",
     "total": 1,
     "label": "흉갑 장착",
     "target": {
      "type": "slot",
      "slot": "armor"
     }
    },
    "rewards": [
     {
      "type": "흉갑",
      "amount": 1,
      "icon": "assets/first-forest/guard-symbol.png",
      "pay": "show"
     }
    ],
    "grants": [],
    "steps": [
     {
      "target": "t01",
      "bubble": ""
     },
     {
      "target": "t06",
      "bubble": ""
     }
    ],
    "yield": false,
    "stuck": "wait"
   },
   {
    "id": "gsu09y6",
    "title": "적 처치",
    "doing": "",
    "done": "",
    "open": "",
    "claim": true,
    "objective": {
     "action": "kill",
     "total": 20
    },
    "rewards": [
     {
      "type": "골드",
      "amount": 100,
      "icon": "assets/first-forest/coin.png",
      "pay": "guide"
     }
    ],
    "grants": [],
    "steps": [],
    "yield": false,
    "stuck": "wait"
   },
   {
    "id": "main.boss",
    "title": "보스 도전",
    "doing": "100 / 100",
    "done": "실제 첫 승리로 완료. 이미 승리했으면 생략. 패배하면 기존 손실 없는 재개와 현재 가능한 성장으로 연결",
    "open": "",
    "claim": false,
    "objective": {
     "action": "bossChallenge",
     "total": 1
    },
    "rewards": [
     {
      "type": "첫불씨",
      "amount": 1,
      "icon": "assets/embers.png",
      "pay": "show"
     },
     {
      "type": "원소 장비",
      "amount": 1,
      "icon": "",
      "pay": "show"
     }
    ],
    "grants": [],
    "steps": [],
    "yield": true,
    "stuck": "wait"
   },
   {
    "id": "awaken.salvage",
    "title": "장비 분해하기",
    "doing": "",
    "done": "장비 분해 1회. 이미 각성했거나 첫 각성 비용이 있으면 보상 없이 생략",
    "open": "보관함",
    "claim": true,
    "objective": {
     "action": "salvage",
     "total": 1
    },
    "rewards": [
     {
      "type": "골드",
      "amount": 100,
      "icon": "assets/first-forest/coin.png",
      "pay": "guide"
     }
    ],
    "grants": [],
    "steps": [
     {
      "target": "t01",
      "bubble": ""
     }
    ],
    "yield": false,
    "stuck": "give",
    "after": "firstEmber",
    "passIf": [
     "awakened",
     "stones"
    ]
   },
   {
    "id": "awaken.first",
    "title": "장비 각성하기",
    "doing": "",
    "done": "각성 1회. 이미 각성했으면 생략. 각성 창의 '나중에'를 누르면 보상 없이 끝남",
    "open": "보관함",
    "claim": true,
    "objective": {
     "action": "awaken",
     "total": 1
    },
    "rewards": [
     {
      "type": "골드",
      "amount": 100,
      "icon": "assets/first-forest/coin.png",
      "pay": "guide"
     }
    ],
    "grants": [],
    "steps": [
     {
      "target": "t01",
      "bubble": ""
     }
    ],
    "yield": false,
    "stuck": "give",
    "passIf": [
     "awakened"
    ],
    "later": true
   }
  ]
 }
}/*JSON*/;
if (typeof module !== "undefined") module.exports = GuideData;
