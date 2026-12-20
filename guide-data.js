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
  "economy": "9b0bf8bbeb5155a8",
  "journeyEconomy": "3f468b4e4241110c"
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
   "unit": "품목 단위(골드는 G, 다이아와 장비는 개)",
   "meaning": "보상 수량. 도중 지급의 보상도 같다",
   "range": {
    "골드": [
     1,
     100000
    ],
    "다이아": [
     1,
     1000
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
      "receipt": 5,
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
  ],
  "adoption": {
   "weaponDone": [
    "gvx4pll",
    "main.drop.weapon"
   ],
   "armorGrant": "glt72cq",
   "armorAt": 5
  },
  "modules": [
   {
    "id": "main.craft.first",
    "on": true,
    "group": "context",
    "key": "main.craft.first",
    "states": {
     "default": {
      "title": "첫불씨 새기기",
      "fact": "{item}",
      "action": "main-craft",
      "hand": "card",
      "mark": "coin",
      "place": "forge",
      "hint": "첫불씨 새기기",
      "button": "대장간"
     }
    },
    "priority": 110
   },
   {
    "id": "main.train",
    "on": true,
    "group": "context",
    "key": "main.train",
    "states": {
     "default": {
      "title": "전투 중 수련하기",
      "fact": "공격 · 체력 · 방어",
      "action": "main-growth",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "전투 중 수련하기"
     }
    },
    "priority": 20
   },
   {
    "id": "main.craft.effect",
    "on": true,
    "group": "context",
    "key": "main.craft.effect",
    "states": {
     "default": {
      "title": "새긴 효과 확인",
      "fact": "{effect}",
      "action": "",
      "hand": "",
      "mark": "coin",
      "place": "forest",
      "hint": "새긴 효과 확인 · {effect}"
     }
    },
    "priority": 30
   },
   {
    "id": "main.enhance",
    "on": true,
    "group": "context",
    "key": "main.enhance",
    "states": {
     "default": {
      "title": "착용 장비 강화하기",
      "fact": "{slot}",
      "action": "main-growth",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "착용 장비 강화하기"
     }
    },
    "priority": 140
   },
   {
    "id": "main.craft.second",
    "on": true,
    "group": "context",
    "key": "main.craft.second",
    "states": {
     "default": {
      "title": "겹불씨로 한 줄 추가",
      "fact": "{item}",
      "action": "main-craft",
      "hand": "card",
      "mark": "coin",
      "place": "forge",
      "hint": "겹불씨로 한 줄 추가",
      "button": "대장간"
     }
    },
    "priority": 120
   },
   {
    "id": "main.craft.rare",
    "on": true,
    "group": "context",
    "key": "main.craft.rare",
    "states": {
     "default": {
      "title": "첫 희귀 장비 만들기",
      "fact": "{item}",
      "action": "main-craft",
      "hand": "card",
      "mark": "coin",
      "place": "forge",
      "hint": "첫 희귀 장비 만들기",
      "button": "대장간"
     }
    },
    "priority": 130
   },
   {
    "id": "main.gear.next",
    "on": true,
    "group": "context",
    "key": "main.gear.next",
    "states": {
     "default": {
      "title": "{label} 강화하기",
      "fact": "{comparison}",
      "action": "main-growth",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "{label} 강화하기 · {comparison}"
     },
     "compare": {
      "title": "{label} 비교하기",
      "fact": "{comparison}",
      "action": "main-other-compare",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "{label} 비교하기 · {comparison}",
      "button": "비교"
     }
    },
    "priority": 60
   },
   {
    "id": "main.gear.draw",
    "on": true,
    "group": "context",
    "key": "main.gear.draw",
    "states": {
     "default": {
      "title": "장비 뽑기권 사용하기",
      "fact": "보유 {tickets}장",
      "action": "main-draw",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "장비 뽑기권 사용하기",
      "button": "뽑기"
     },
     "compare": {
      "title": "뽑은 장비",
      "fact": "{item}",
      "action": "main-draw",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "뽑은 장비 비교하기",
      "button": "비교"
     },
     "noItem": {
      "title": "뽑은 장비",
      "fact": "보유 {tickets}장",
      "action": "main-draw",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "뽑은 장비 비교하기",
      "button": "비교"
     }
    },
    "priority": 70
   },
   {
    "id": "main.essence.craft",
    "on": true,
    "group": "context",
    "key": "main.essence.craft",
    "states": {
     "default": {
      "title": "세 번째 옵션 지정하기",
      "fact": "{item}",
      "action": "main-essence",
      "hand": "card",
      "mark": "coin",
      "place": "forge",
      "hint": "세 번째 옵션 지정하기",
      "button": "지정"
     }
    },
    "priority": 80
   },
   {
    "id": "main.essence.source",
    "on": true,
    "group": "context",
    "key": "main.essence.source",
    "states": {
     "default": {
      "title": "에센스 획득처 고르기",
      "fact": "{stage}단계",
      "action": "main-essence-source",
      "hand": "card",
      "mark": "map",
      "place": "forest",
      "hint": "에센스 획득처 고르기",
      "button": "획득처"
     },
     "seek": {
      "title": "{name} 얻기",
      "fact": "{detail}",
      "action": "",
      "hand": "",
      "mark": "map",
      "place": "forest",
      "hint": "{name} 얻기"
     }
    },
    "priority": 90
   },
   {
    "id": "main.skill.equip",
    "on": true,
    "group": "context",
    "key": "main.skill.equip",
    "states": {
     "default": {
      "title": "사냥 기술 장착하기",
      "fact": "{skill}",
      "action": "main-skill",
      "hand": "card",
      "mark": "map",
      "place": "forest",
      "hint": "사냥 기술 장착하기 · {skill}",
      "button": "기술"
     },
     "test": {
      "title": "사냥에서 기술 발동 확인",
      "fact": "{skill}",
      "action": "",
      "hand": "",
      "mark": "map",
      "place": "forest",
      "hint": "사냥에서 기술 발동 확인 · {skill}"
     }
    },
    "priority": 150
   },
   {
    "id": "main.skill.merge",
    "on": true,
    "group": "context",
    "key": "main.skill.merge",
    "states": {
     "default": {
      "title": "같은 기술 합성하기",
      "fact": "{skill} · 여분 {copies}개",
      "action": "main-skill",
      "hand": "card",
      "mark": "map",
      "place": "forest",
      "hint": "같은 기술 합성하기 · {skill} · 여분 {copies}개",
      "button": "기술"
     },
     "equip": {
      "title": "합성한 기술 장착하기",
      "fact": "{skill} · 2단계",
      "action": "main-skill",
      "hand": "card",
      "mark": "map",
      "place": "forest",
      "hint": "합성한 기술 장착하기 · {skill} · 2단계",
      "button": "기술"
     },
     "test": {
      "title": "합성한 기술 써 보기",
      "fact": "{skill} · 2단계",
      "action": "",
      "hand": "",
      "mark": "map",
      "place": "forest",
      "hint": "합성한 기술 써 보기 · {skill} · 2단계"
     }
    },
    "priority": 160
   },
   {
    "id": "planned.main.18",
    "on": true,
    "group": "context",
    "key": "main.skill.draw",
    "states": {
     "default": {
      "title": "기술 뽑기권 사용하기",
      "fact": "보유 1장",
      "action": "main-skill-draw",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "기술 뽑기권 사용하기",
      "button": "뽑기"
     },
     "review": {
      "title": "뽑은 기술 쓰임 비교하기",
      "fact": "{skill}",
      "action": "main-skill-draw",
      "hand": "card",
      "mark": "coin",
      "place": "forest",
      "hint": "뽑은 기술 쓰임 비교하기",
      "button": "비교"
     },
     "test": {
      "title": "뽑은 기술 써 보기",
      "fact": "{skill}",
      "action": "",
      "hand": "",
      "mark": "map",
      "place": "forest",
      "hint": "뽑은 기술 써 보기"
     }
    },
    "priority": 50
   },
   {
    "id": "planned.main.19",
    "on": true,
    "group": "context",
    "key": "main.awakening.craft",
    "states": {
     "default": {
      "title": "열린 세공 칸에 별금 쓰기",
      "fact": "{item}",
      "action": "main-craft",
      "hand": "card",
      "mark": "coin",
      "place": "forge",
      "hint": "열린 세공 칸에 별금 쓰기",
      "button": "대장간"
     }
    },
    "priority": 170
   },
   {
    "id": "growth.1",
    "on": true,
    "group": "growth",
    "key": "growth.1",
    "states": {
     "default": {
      "title": "몬스터 3마리 사냥",
      "fact": "{count}/{max}",
      "label": "",
      "mark": "woodSword"
     }
    }
   },
   {
    "id": "growth.2",
    "on": true,
    "group": "growth",
    "key": "growth.2",
    "states": {
     "default": {
      "title": "나무검 장착",
      "fact": "보관함에서 장착",
      "label": "보관함에서 장착",
      "mark": "woodSword"
     }
    }
   },
   {
    "id": "growth.3",
    "on": true,
    "group": "growth",
    "key": "growth.3",
    "states": {
     "default": {
      "title": "몬스터 5마리 사냥",
      "fact": "{count}/{max}",
      "label": "",
      "mark": "woodArmor"
     }
    }
   },
   {
    "id": "growth.4",
    "on": true,
    "group": "growth",
    "key": "growth.4",
    "states": {
     "default": {
      "title": "나무갑옷 장착",
      "fact": "보관함에서 장착",
      "label": "보관함에서 장착",
      "mark": "woodArmor"
     }
    }
   },
   {
    "id": "growth.5",
    "on": true,
    "group": "growth",
    "key": "growth.5",
    "states": {
     "default": {
      "title": "고목왕 처치",
      "fact": "보스 도전",
      "label": "",
      "mark": "elder"
     },
     "fighting": {
      "fact": "고목왕 전투 중"
     }
    }
   },
   {
    "id": "growth.6",
    "on": true,
    "group": "growth",
    "key": "growth.6",
    "states": {
     "default": {
      "title": "나무검 불씨 세공",
      "fact": "대장간에서 세공",
      "label": "대장간에서 세공",
      "mark": "ember"
     }
    }
   },
   {
    "id": "growth.7",
    "on": true,
    "group": "growth",
    "key": "growth.7",
    "states": {
     "default": {
      "title": "세공 후 3마리 사냥",
      "fact": "{count}/{max}",
      "label": "",
      "mark": "",
      "action": "firstJourneyGuide"
     }
    },
    "reward": 70
   },
   {
    "id": "growth.8",
    "on": true,
    "group": "growth",
    "key": "growth.8",
    "states": {
     "default": {
      "title": "공격 수련",
      "fact": "{count}/{max}",
      "label": "대장간에서 수련",
      "action": "firstJourneyClaim"
     },
     "training": {
      "fact": "{count}/{max} · {label}"
     },
     "poor": {
      "fact": "{count}/{max} · 골드 {cost}G 필요"
     }
    },
    "reward": 10
   },
   {
    "id": "growth.9",
    "on": true,
    "group": "growth",
    "key": "growth.9",
    "states": {
     "default": {
      "title": "체력 수련",
      "fact": "{count}/{max}",
      "label": "대장간에서 수련",
      "action": "firstJourneyClaim"
     },
     "training": {
      "fact": "{count}/{max} · {label}"
     },
     "poor": {
      "fact": "{count}/{max} · 골드 {cost}G 필요"
     }
    },
    "reward": 10
   },
   {
    "id": "growth.10",
    "on": true,
    "group": "growth",
    "key": "growth.10",
    "states": {
     "default": {
      "title": "방어 수련",
      "fact": "{count}/{max}",
      "label": "대장간에서 수련",
      "action": "firstJourneyClaim"
     },
     "training": {
      "fact": "{count}/{max} · {label}"
     },
     "poor": {
      "fact": "{count}/{max} · 골드 {cost}G 필요"
     }
    },
    "reward": 0
   },
   {
    "id": "growth.11",
    "on": true,
    "group": "growth",
    "key": "growth.11",
    "states": {
     "default": {
      "title": "1단계로 출발",
      "label": "출발",
      "button": "출발",
      "fact": "",
      "action": "firstJourneyOpen"
     }
    }
   },
   {
    "id": "fj.1",
    "on": true,
    "group": "journey",
    "key": "fj.1",
    "states": {
     "default": {
      "title": "이끼숲 도착",
      "fact": "",
      "action": "firstJourneyGuide"
     }
    },
    "reward": 0
   },
   {
    "id": "fj.2",
    "on": true,
    "group": "journey",
    "key": "fj.2",
    "states": {
     "default": {
      "title": "일반 적 처치",
      "fact": "일반 적 {count}/{max}",
      "action": "firstJourneyGuide"
     }
    },
    "reward": 10
   },
   {
    "id": "fj.3",
    "on": true,
    "group": "journey",
    "key": "fj.3",
    "states": {
     "default": {
      "title": "보스에 도전",
      "fact": "도전 {count}/{max}",
      "action": "firstJourneyGuide"
     },
     "gauge": {
      "fact": "보스 게이지 {gauge}/{gaugeMax}"
     },
     "fighting": {
      "fact": "고목왕 전투 중"
     }
    },
    "reward": 10
   },
   {
    "id": "fj.4",
    "on": true,
    "group": "journey",
    "key": "fj.4",
    "states": {
     "default": {
      "title": "검 세공하기",
      "fact": "대장간에서 세공 {count}/{max}",
      "action": "firstJourneyGuide",
      "label": "대장간에서 세공"
     },
     "fighting": {
      "fact": "고목왕 전투 중"
     }
    },
    "reward": 20
   },
   {
    "id": "fj.5",
    "on": true,
    "group": "journey",
    "key": "fj.5",
    "states": {
     "default": {
      "title": "보스 처치",
      "fact": "고목왕 처치 {count}/{max}",
      "action": "firstJourneyGuide"
     },
     "fighting": {
      "fact": "고목왕 전투 중"
     }
    },
    "reward": 30
   },
   {
    "id": "fj.6",
    "on": true,
    "group": "journey",
    "key": "fj.6",
    "states": {
     "default": {
      "title": "공격 수련",
      "fact": "{count}/{max}",
      "label": "대장간에서 수련",
      "action": "firstJourneyClaim"
     },
     "training": {
      "fact": "{count}/{max} · {label}"
     },
     "poor": {
      "fact": "{count}/{max} · 골드 {cost}G 필요"
     }
    },
    "reward": 10
   },
   {
    "id": "fj.7",
    "on": true,
    "group": "journey",
    "key": "fj.7",
    "states": {
     "default": {
      "title": "체력 수련",
      "fact": "{count}/{max}",
      "label": "대장간에서 수련",
      "action": "firstJourneyClaim"
     },
     "training": {
      "fact": "{count}/{max} · {label}"
     },
     "poor": {
      "fact": "{count}/{max} · 골드 {cost}G 필요"
     }
    },
    "reward": 10
   },
   {
    "id": "fj.8",
    "on": true,
    "group": "journey",
    "key": "fj.8",
    "states": {
     "default": {
      "title": "방어 수련",
      "fact": "{count}/{max}",
      "label": "대장간에서 수련",
      "action": "firstJourneyClaim"
     },
     "training": {
      "fact": "{count}/{max} · {label}"
     },
     "poor": {
      "fact": "{count}/{max} · 골드 {cost}G 필요"
     }
    },
    "reward": 0
   },
   {
    "id": "fj.open",
    "on": true,
    "group": "journey",
    "key": "fj.open",
    "states": {
     "default": {
      "title": "첫 여정 8/8",
      "label": "모험 지도 열기",
      "button": "열기",
      "fact": "모험 지도",
      "action": "firstJourneyOpen"
     }
    }
   },
   {
    "id": "c1.enter",
    "on": true,
    "group": "chapter",
    "key": "c1.enter",
    "states": {
     "default": {
      "title": "1단계 사냥",
      "button": "숲 사냥",
      "hint": "숲 입구의 멧돼지 무리가 돌다리를 막고 있습니다. 모험 화면에 있으면 1단계 사냥이 저절로 시작됩니다."
     }
    },
    "goal": {
     "counted": true,
     "when": [],
     "done": [
      [
       "entered",
       1
      ]
     ],
     "target": "enter"
    }
   },
   {
    "id": "c1.pick",
    "on": true,
    "group": "chapter",
    "key": "c1.pick",
    "states": {
     "default": {
      "title": "능력 고르기",
      "button": "능력 고르기",
      "hint": "레벨이 오르면 능력 포인트가 생깁니다. 공격·체력·방어에 쓰면 계속 남습니다. 바로 고르지 않아도 포인트로 남아 Lv 옆에서 쓸 수 있습니다."
     }
    },
    "goal": {
     "counted": true,
     "when": [
      [
       "pickTurn"
      ]
     ],
     "done": [
      [
       "picked"
      ],
      [
       "entered",
       2
      ]
     ],
     "target": "sheet"
    },
    "task": "level"
   },
   {
    "id": "c1.boss",
    "on": true,
    "group": "chapter",
    "key": "c1.boss",
    "states": {
     "default": {
      "title": "1단계 사냥",
      "button": "숲 사냥",
      "hint": "모험 화면에 있으면 사냥이 이어집니다. 마지막 우두머리 고목왕을 쓰러뜨리면 지도를 완주합니다."
     }
    },
    "goal": {
     "counted": true,
     "when": [],
     "done": [
      [
       "firstMapEnded"
      ],
      [
       "stage",
       1
      ]
     ],
     "target": "resume"
    }
   },
   {
    "id": "c1.equip",
    "on": true,
    "group": "chapter",
    "key": "c1.equip",
    "states": {
     "default": {
      "title": "새 장비 착용",
      "button": "착용",
      "hint": "주운 장비 가운데 지금보다 센 것이 있습니다. 강화하기 전에 먼저 갈아입으세요."
     }
    },
    "priority": 50,
    "goal": {
     "when": [
      [
       "firstMapEnded"
      ]
     ],
     "done": [
      [
       "noBetter"
      ],
      [
       "entered",
       2
      ]
     ],
     "target": "equip"
    }
   },
   {
    "id": "c1.craft",
    "on": true,
    "group": "chapter",
    "key": "c1.craft",
    "states": {
     "default": {
      "title": "불씨 세공",
      "button": "불씨 세공",
      "hint": "주운 불씨로 착용한 장비에 옵션 한 줄을 새깁니다."
     }
    },
    "priority": 60,
    "goal": {
     "counted": true,
     "when": [
      [
       "firstMapEnded"
      ],
      [
       "emberUsable"
      ],
      [
       "noBetter"
      ]
     ],
     "done": [
      [
       "crafted"
      ],
      [
       "entered",
       2
      ]
     ],
     "target": "craft"
    },
    "task": "craft"
   },
   {
    "id": "c1.weapon",
    "on": true,
    "group": "chapter",
    "key": "c1.weapon",
    "states": {
     "default": {
      "title": "무기 강화",
      "button": "무기 강화 +7",
      "hint": "고목왕을 빨리 쓰러뜨리려면 무기를 +7까지 강화하세요."
     },
     "won": {
      "hint": "고목왕을 넘었습니다. +7까지는 실패해도 단계가 내려가지 않습니다. 2단계 전에 무기를 강화해 두세요. 건너뛰고 2단계로 가도 됩니다."
     }
    },
    "priority": 70,
    "goal": {
     "counted": true,
     "when": [
      [
       "firstMapEnded"
      ],
      [
       "noBetter"
      ],
      [
       "wearing",
       "weapon"
      ]
     ],
     "done": [
      [
       "enhanced",
       "weapon",
       7
      ],
      [
       "entered",
       2
      ]
     ],
     "target": "weapon"
    },
    "task": "enhance"
   },
   {
    "id": "c1.chest",
    "on": true,
    "group": "chapter",
    "key": "c1.chest",
    "states": {
     "default": {
      "title": "흉갑 강화",
      "button": "흉갑 강화 +7",
      "hint": "흉갑을 +7까지 강화하면 받는 피해가 줄어듭니다."
     },
     "won": {
      "hint": "2단계부터 적의 공격이 세집니다. 흉갑을 +7까지 강화하면 받는 피해가 줄어듭니다. 건너뛰고 2단계로 가도 됩니다."
     }
    },
    "priority": 80,
    "goal": {
     "counted": true,
     "when": [
      [
       "firstMapEnded"
      ],
      [
       "noBetter"
      ],
      [
       "wearing",
       "chest"
      ]
     ],
     "done": [
      [
       "enhanced",
       "chest",
       7
      ],
      [
       "entered",
       2
      ]
     ],
     "target": "chest"
    },
    "task": "enhance"
   },
   {
    "id": "c1.rally",
    "on": true,
    "group": "chapter",
    "key": "c1.rally",
    "states": {
     "default": {
      "title": "고목왕 다시 넘기",
      "button": "숲 사냥",
      "hint": "준비를 마쳤으면 모험 화면으로 돌아가세요. 고목왕에게 곧장 다시 도전합니다."
     }
    },
    "goal": {
     "counted": true,
     "when": [],
     "done": [
      [
       "stage",
       1
      ]
     ],
     "target": "rally"
    }
   },
   {
    "id": "c1.retry",
    "on": true,
    "group": "chapter",
    "key": "c1.retry",
    "states": {
     "default": {
      "title": "1단계 사냥",
      "button": "숲 사냥",
      "hint": "준비를 마쳤으면 모험 화면으로 돌아가세요. 1단계 사냥이 다시 시작됩니다."
     }
    },
    "goal": {
     "when": [],
     "done": [
      [
       "stage",
       1
      ]
     ],
     "target": "enter"
    }
   },
   {
    "id": "c1.next",
    "on": true,
    "group": "chapter",
    "key": "c1.next",
    "states": {
     "default": {
      "title": "2단계 사냥",
      "button": "숲 사냥",
      "hint": "돌다리 너머 2단계 사냥이 모험 화면에서 이어집니다."
     },
     "result": {
      "hint": "고목왕을 넘었습니다. 다리 너머 2단계 사냥이 곧 이어집니다."
     }
    },
    "goal": {
     "counted": true,
     "when": [],
     "done": [
      [
       "entered",
       2
      ]
     ],
     "target": "enter2"
    }
   },
   {
    "id": "c1.level",
    "on": true,
    "group": "chapter",
    "key": "c1.level",
    "states": {
     "default": {
      "title": "능력 고르기",
      "button": "능력 포인트",
      "hint": "능력 포인트가 {points} 남았습니다. Lv 옆 +{points}을 눌러 쓰세요.",
      "fact": "포인트 {points}"
     }
    },
    "task": "level"
   },
   {
    "id": "q.order",
    "on": true,
    "group": "after",
    "key": "q.order",
    "states": {
     "default": {
      "title": "의뢰 수령",
      "button": "의뢰",
      "hint": "달성한 의뢰의 보상을 받으세요.",
      "fact": "{gold} G"
     }
    },
    "priority": 20
   },
   {
    "id": "q.sell",
    "on": true,
    "group": "after",
    "key": "q.sell",
    "states": {
     "default": {
      "title": "+13 판매",
      "button": "판매",
      "hint": "착용하지 않은 +13 장비를 팔아 골드를 마련하세요. 확인 창에서 한 번 더 묻습니다.",
      "fact": "{gold} G"
     }
    },
    "priority": 30
   },
   {
    "id": "q.equip",
    "on": true,
    "group": "after",
    "key": "q.equip",
    "states": {
     "default": {
      "title": "새 장비 착용",
      "button": "착용",
      "hint": "지금보다 센 장비가 있습니다. 먼저 갈아입으세요.",
      "fact": "+{delta}"
     }
    },
    "priority": 40
   },
   {
    "id": "q.craft",
    "on": true,
    "group": "after",
    "key": "q.craft",
    "states": {
     "default": {
      "title": "불씨 세공",
      "button": "세공",
      "hint": "쓰지 않은 맞춤 불씨가 있습니다. 착용한 장비에 옵션 한 줄을 새기세요.",
      "fact": "맞춤 불씨"
     },
     "pending": {
      "hint": "맞춤 불씨의 카드를 고르세요."
     }
    },
    "priority": 50,
    "task": "craft"
   },
   {
    "id": "q.enhance",
    "on": true,
    "group": "after",
    "key": "q.enhance",
    "states": {
     "default": {
      "title": "{slot} 강화",
      "button": "강화",
      "hint": "새 단계에서 졌습니다. 약한 쪽 장비를 한 단계 강화하세요.",
      "fact": "{slot} +{level}"
     }
    },
    "priority": 60,
    "task": "enhance"
   },
   {
    "id": "q.level",
    "on": true,
    "group": "after",
    "key": "q.level",
    "states": {
     "default": {
      "title": "능력 고르기",
      "button": "능력",
      "hint": "능력 포인트가 {points} 남았습니다. Lv 옆 +{points}을 눌러 쓰세요.",
      "fact": "포인트 {points}"
     }
    },
    "priority": 70,
    "task": "level"
   },
   {
    "id": "c1.ember",
    "on": false,
    "group": "chapter",
    "key": "c1.ember",
    "states": {
     "default": {
      "title": "불씨 줍기",
      "button": "불씨 줍기",
      "hint": "사냥 중에 불씨를 주울 수 있습니다."
     }
    },
    "goal": {
     "counted": true,
     "when": [],
     "done": [
      [
       "ember"
      ],
      [
       "entered",
       2
      ]
     ],
     "target": "none"
    }
   },
   {
    "id": "q.enter",
    "on": false,
    "group": "after",
    "key": "q.enter",
    "states": {
     "default": {
      "title": "{stage}단계 사냥",
      "button": "사냥",
      "hint": "모험 화면에 있으면 {stage}단계 사냥이 이어집니다.",
      "fact": "{stage}단계"
     },
     "noTicket": {
      "hint": "{next}단계 지도가 없습니다. {top}단계를 완주하면 지도를 얻습니다."
     }
    },
    "priority": 90
   },
   {
    "id": "q.collect",
    "on": false,
    "group": "after",
    "key": "q.collect",
    "states": {
     "default": {
      "title": "수익 수령",
      "button": "수익",
      "hint": "모인 수익을 받으세요.",
      "fact": "{gold} G"
     }
    },
    "priority": 80
   },
   {
    "id": "q.hunt",
    "on": false,
    "group": "after",
    "key": "q.hunt",
    "states": {
     "default": {
      "title": "사냥 재개",
      "button": "재개",
      "hint": "저장된 사냥이 남아 있습니다. 숲의 사냥 버튼으로 이어 가세요.",
      "fact": "숲"
     }
    },
    "priority": 10
   },
   {
    "id": "main.boss.status",
    "on": true,
    "group": "context",
    "key": "main.boss.status",
    "states": {
     "default": {
      "title": "1단계 보스에 도전하기",
      "fact": "{kills} / {need}",
      "action": "",
      "hand": "boss",
      "mark": "map",
      "place": "forest",
      "hint": "1단계 보스에 도전하기"
     },
     "fighting": {
      "title": "1단계 보스와 전투 중",
      "fact": "",
      "action": "",
      "hand": "",
      "mark": "map",
      "place": "forest",
      "hint": "1단계 보스와 전투 중"
     }
    },
    "priority": 10
   },
   {
    "id": "main.reward.claim",
    "on": true,
    "group": "context",
    "key": "main.reward.claim",
    "states": {
     "default": {
      "title": "{name} 완료",
      "fact": "다이아 ×{diamond}",
      "action": "main-claim",
      "hand": "card",
      "mark": "diamond",
      "place": "forest",
      "hint": "{name} 완료 · 다이아 {diamond} 받기",
      "button": "수령"
     }
    },
    "priority": 40
   },
   {
    "id": "main.gauge",
    "on": true,
    "group": "context",
    "key": "main.gauge",
    "states": {
     "default": {
      "title": "사냥하며 보스 게이지 채우기",
      "fact": "{gauge}",
      "action": "",
      "hand": "",
      "mark": "map",
      "place": "forest",
      "hint": "사냥하며 보스 게이지 채우기"
     }
    },
    "priority": 100
   },
   {
    "id": "legacy.cart",
    "on": true,
    "group": "legacy",
    "key": "cart",
    "states": {
     "default": {
      "title": "보상 선택",
      "button": "보상 선택",
      "hint": "수레 보상을 하나 고르세요. 장비와 골드 중 지금 필요한 것을 선택합니다."
     }
    }
   },
   {
    "id": "legacy.hunt",
    "on": true,
    "group": "legacy",
    "key": "hunt",
    "states": {
     "default": {
      "title": "사냥 재개",
      "button": "사냥 재개",
      "hint": "저장된 사냥이 남아 있습니다. 숲의 사냥 버튼으로 이어 가세요. 숲의 재개 버튼을 눌러야 사냥이 이어집니다."
     }
    }
   },
   {
    "id": "reveal.ember",
    "on": true,
    "group": "alert",
    "key": "reveal.ember",
    "states": {
     "default": {
      "title": "불씨로 장비에 옵션을 새길 수 있다"
     }
    },
    "priority": 10
   },
   {
    "id": "c1.end",
    "on": true,
    "group": "alert",
    "key": "c1.end",
    "states": {
     "default": {
      "title": "대장간 작업대가 늘었다"
     }
    },
    "priority": 20
   },
   {
    "id": "reveal.guards",
    "on": true,
    "group": "alert",
    "key": "reveal.guards",
    "states": {
     "default": {
      "title": "가호: 하락·파괴를 막는다"
     }
    },
    "priority": 30
   },
   {
    "id": "notice.woodSword",
    "on": true,
    "group": "notice",
    "key": "notice.woodSword",
    "states": {
     "default": {
      "title": "나무검 획득",
      "image": "woodSword",
      "fact": "나무검 1자루",
      "hint": "나무검을 선택해 직접 장착하세요",
      "button": "확인"
     }
    }
   },
   {
    "id": "notice.bossWon",
    "on": true,
    "group": "notice",
    "key": "notice.bossWon",
    "states": {
     "default": {
      "title": "고목왕 토벌",
      "image": "elder",
      "fact": "",
      "hint": "",
      "button": "확인"
     }
    }
   },
   {
    "id": "notice.forgeOpen",
    "on": true,
    "group": "notice",
    "key": "notice.forgeOpen",
    "states": {
     "default": {
      "title": "대장간 개방",
      "image": "anvil",
      "fact": "",
      "hint": "나무갑옷을 얻어 첫 강화를 준비하세요",
      "button": "확인"
     }
    }
   },
   {
    "id": "notice.woodArmor",
    "on": true,
    "group": "notice",
    "key": "notice.woodArmor",
    "states": {
     "default": {
      "title": "나무갑옷 획득",
      "image": "woodArmor",
      "fact": "나무갑옷 1벌",
      "hint": "보관함에서 나무갑옷을 입으세요",
      "button": "확인"
     }
    }
   },
   {
    "id": "notice.trainingOpen",
    "on": true,
    "group": "notice",
    "key": "notice.trainingOpen",
    "states": {
     "default": {
      "title": "훈련소 개방",
      "image": "hammer",
      "fact": "",
      "hint": "대장간의 수련에서 공격력을 올리세요",
      "button": "확인"
     }
    }
   },
   {
    "id": "notice.stoneHammer",
    "on": true,
    "group": "notice",
    "key": "notice.stoneHammer",
    "states": {
     "default": {
      "title": "돌머리망치 획득",
      "image": "stoneHammer",
      "fact": "돌머리망치 1자루",
      "hint": "",
      "button": "확인"
     }
    }
   },
   {
    "id": "notice.worldOpen",
    "on": true,
    "group": "notice",
    "key": "notice.worldOpen",
    "states": {
     "default": {
      "title": "모험 지도 개방",
      "image": "mapicon",
      "fact": "",
      "hint": "모험에서 지도를 골라 입장하세요",
      "button": "확인"
     }
    }
   },
   {
    "id": "notice.craftSettled",
    "on": true,
    "group": "notice",
    "key": "notice.craftSettled",
    "states": {
     "default": {
      "title": "첫 세공 정리",
      "image": "woodSword",
      "fact": "{effect}",
      "hint": "첫 여정의 옵션이 일반 옵션으로 바뀌었습니다",
      "button": "확인"
     },
     "FJ01": {
      "label": "공격력",
      "hint": "첫 여정의 공격력 +10이 일반 공격력 옵션으로 바뀌었습니다"
     },
     "FJ02": {
      "label": "공격속도",
      "hint": "첫 여정의 공격속도 +125%가 일반 공격속도 옵션으로 바뀌었습니다"
     },
     "FJ03": {
      "label": "받는 피해",
      "hint": "첫 여정의 받는 피해 감소가 일반 옵션으로 바뀌었습니다"
     }
    }
   },
   {
    "id": "defeat.level",
    "on": true,
    "group": "defeat",
    "key": "defeat.level",
    "states": {
     "default": {
      "title": "능력 고르기",
      "fact": "능력 포인트 {points}"
     }
    },
    "priority": 10,
    "points": 3,
    "task": "level"
   },
   {
    "id": "defeat.enhance",
    "on": true,
    "group": "defeat",
    "key": "defeat.enhance",
    "states": {
     "default": {
      "title": "장비 강화",
      "fact": "{slot} +{from} → +{to} · {cost} G"
     }
    },
    "priority": 20,
    "task": "enhance"
   },
   {
    "id": "defeat.craft",
    "on": true,
    "group": "defeat",
    "key": "defeat.craft",
    "states": {
     "default": {
      "title": "세공",
      "fact": "불씨 {held}개 · {slot}에 한 줄"
     }
    },
    "priority": 30,
    "task": "craft"
   },
   {
    "id": "defeat.levelFallback",
    "on": true,
    "group": "defeat",
    "key": "defeat.levelFallback",
    "states": {
     "default": {
      "title": "능력 고르기",
      "fact": "능력 포인트 {points}"
     }
    },
    "priority": 40,
    "points": 1,
    "task": "level"
   }
  ]
 }
}/*JSON*/;
if (typeof module !== "undefined") module.exports = GuideData;
