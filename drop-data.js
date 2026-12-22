"use strict";
// 잿불 대장간 게임 자료 · 드랍 (GD1). 협업판 '아이템·드랍' 탭이 이 파일을 다시 씁니다.
// /*JSON*/ 두 표시 사이의 JSON만 바뀝니다. 손으로 고친 뒤에는 node tools/game-data-check.cjs web/drop-data.js
const DropData = /*JSON*/{
 "format": 1,
 "name": "drops",
 "definitions": [
  {
   "key": "monster.gradeShare",
   "group": "locked",
   "name": "몬스터 등급 출현률",
   "unit": "만분율",
   "meaning": "지도 일반 몬스터가 일반·매직·레어·유니크로 나올 몫. 굴림 기준값은 누적 ÷ 10000",
   "basis": "GD1 이전 코드 값(hunting-map.js:258 gradeFor의 .70/.90/.98, map-equations.js:7, monster-gold-equations.js:61). 등급 체계: docs/hunt-monster-ranks.md",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    0,
    10000
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "eq": 10000
   },
   "reason": "지도 밸런스 식이 같은 비율을 가정한다(map-equations.js gradeOdds: 기준 장비의 기대 골드·매직 이상 체력 몫, monster-gold-equations.js 골드 단가 보정). 바꾸면 봉인된 진행 중 판의 위협 수치 재계산이 달라져 손상 판정된다. 지도 밸런스 개정판과 함께 바꾸는 후속(GD-M)에서 푼다",
   "used": [
    "hunting-map.js gradeFor",
    "map-equations.js gradeOdds",
    "monster-gold-equations.js calibration"
   ]
  },
  {
   "key": "monster.gradeHp",
   "group": "tune",
   "name": "등급별 체력",
   "unit": "배",
   "meaning": "일반 몬스터의 체력을 1로 본 배율. 새 묶음부터 적용. 개정판 1로 들어간 판은 이 값을 읽지 않고 옛 식으로 계산한다. 허용 범위 안이라도 패배율이 안전하다는 뜻은 아니다.",
   "basis": "docs/monster-grade-power/plan.md (임시). 디아블로 2 확장판의 챔피언 체력 2~3배·피해 1.66~1.9배·경험치 3배, 유니크 체력 2~4배·경험치 5배(팬 위키)를 참고. 정상 진행 영웅의 패배율 0.1% 이하에서 고른 값 실판 PoE2 실험 허용 범위: docs/monster-grade-power/poe2-trial.md.",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    1,
    29
   ],
   "integer": false,
   "decimals": 2,
   "used": [
    "hunting-map.js monster"
   ]
  },
  {
   "key": "monster.gradeAttack",
   "group": "tune",
   "name": "등급별 공격",
   "unit": "배",
   "meaning": "일반 몬스터의 공격을 1로 본 배율(기술 포함). 새 묶음부터 적용. 개정판 1로 들어간 판은 이 값을 읽지 않고 옛 식으로 계산한다. 허용 범위 안이라도 패배율이 안전하다는 뜻은 아니다. 등급이 높아도 공격 배율을 낮출 수 있습니다.",
   "basis": "docs/monster-grade-power/plan.md (임시). 디아블로 2 확장판의 챔피언 체력 2~3배·피해 1.66~1.9배·경험치 3배, 유니크 체력 2~4배·경험치 5배(팬 위키)를 참고. 피할 수 없는 자동 전투라 낮춘 값 실판 PoE2 실험 허용 범위: docs/monster-grade-power/poe2-trial.md.",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    0.65,
    2
   ],
   "integer": false,
   "decimals": 2,
   "used": [
    "hunting-map.js monster"
   ]
  },
  {
   "key": "monster.gradeGold",
   "group": "tune",
   "name": "등급별 골드",
   "unit": "배",
   "meaning": "일반 몬스터의 골드를 1로 본 배율. 체력·공격 배율과 따로 정한다. 새 묶음부터 적용. 개정판 1로 들어간 판은 이 값을 읽지 않고 옛 식으로 계산한다. 개정판 1의 골드는 옛 식의 근삿값",
   "basis": "docs/monster-grade-power/plan.md (임시). 체력 배율보다 크게 주는 자체 값. 방치형의 보스 골드 10배(클리커 히어로즈, 검색 요약)보다 낮춤",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    1,
    20
   ],
   "integer": false,
   "decimals": 2,
   "used": [
    "hunting-map.js rewardProfiles",
    "monster-gold-equations.js amounts"
   ]
  },
  {
   "key": "monster.gradeXp",
   "group": "tune",
   "name": "등급별 경험치",
   "unit": "배",
   "meaning": "일반 몬스터의 경험치를 1로 본 배율. 새 묶음부터 적용. 개정판 1로 들어간 판은 이 값을 읽지 않고 옛 식으로 계산한다.",
   "basis": "docs/monster-grade-power/plan.md (임시). 디아블로 2 확장판의 챔피언 체력 2~3배·피해 1.66~1.9배·경험치 3배, 유니크 체력 2~4배·경험치 5배(팬 위키)를 참고",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    1,
    20
   ],
   "integer": false,
   "decimals": 2,
   "used": [
    "hunting-map.js fieldXp"
   ]
  },
  {
   "key": "monster.gradeGearQuantity",
   "group": "tune",
   "name": "장비 드랍 수량 보정",
   "unit": "%",
   "meaning": "기존 장비 기대 개수에 1 + 이 값 ÷ 100을 곱합니다. 정수 개수를 먼저 지급하고 소수 부분은 한 번 굴립니다.",
   "basis": "PoE2 등급별 수치와 잿불 대장간의 변환식: docs/monster-grade-power/poe2-trial.md.",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    0,
    2400
   ],
   "integer": true,
   "decimals": 0,
   "used": [
    "drop-tables.js fieldGear",
    "hunting-map.js killGear"
   ]
  },
  {
   "key": "monster.gradeGearRarity",
   "group": "tune",
   "name": "장비 드랍 희귀도 보정",
   "unit": "%",
   "meaning": "일반 이외의 장비 등급 가중치에 1 + 이 값 ÷ 100을 곱하고 합계 100%로 환산합니다.",
   "basis": "PoE2 등급별 수치와 잿불 대장간의 변환식: docs/monster-grade-power/poe2-trial.md.",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    0,
    1500
   ],
   "integer": true,
   "decimals": 0,
   "used": [
    "drop-tables.js fieldGear",
    "hunting-map.js killGear"
   ]
  },
  {
   "key": "map.gear.chance",
   "group": "tune",
   "name": "처치 1마리당 장비 확률",
   "unit": "%",
   "meaning": "지도 일반 몬스터를 잡았을 때 장비가 떨어질 확률. 스테이지 판에서는 여기에 스테이지 장비 몫(field.gearKills ÷ N)을 곱한다",
   "basis": "GD1 이전 코드 값(hunting-map.js:175 gearRate). 처음 정한 문서 미확인",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    0,
    100
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "hunting-map.js rollGear",
    "hunting-map-view.js 스테이지 창 자세히"
   ]
  },
  {
   "key": "map.gear.bossChance",
   "group": "locked",
   "name": "옛 지도 보스 장비 확률",
   "unit": "%",
   "meaning": "버전 12 이하 지도의 보스를 잡았을 때 장비가 떨어질 확률. 스테이지 보스는 첫 승리에 늘 1개를 주며 이 값은 그 계산에서 약분된다",
   "basis": "GD1 이전 코드 값(hunting-map.js:175 gearRate[4]). 처음 정한 문서 미확인",
   "shape": "number",
   "range": [
    0,
    100
   ],
   "integer": false,
   "decimals": 4,
   "reason": "스테이지 보스는 첫 승리에 늘 장비 1개를 주므로(hunting-map.js stageBossGear) 이 값은 결과를 거의 바꾸지 않는다. 버전 12 이하 지도 전용",
   "used": [
    "hunting-map.js rollGear(boss)",
    "hunting-map.js stageBossGear"
   ]
  },
  {
   "key": "map.gear.rarePlus",
   "group": "tune",
   "name": "장비가 나왔을 때 레어 이상(위험 0)",
   "unit": "%",
   "meaning": "장비가 떨어졌을 때 레어 이상일 확률(위험 점수 0 기준). 위험 1점마다 map.gear.riskRarePlus만큼 더한다",
   "basis": "GD1 이전 코드 값(hunting-map.js:175 rareRate). 처음 정한 문서 미확인",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique",
    "boss"
   ],
   "range": [
    0,
    100
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "hunting-map.js rollGear",
    "hunting-map-view.js 스테이지 창 자세히"
   ]
  },
  {
   "key": "map.gear.unique",
   "group": "tune",
   "name": "장비가 나왔을 때 유니크(위험 0)",
   "unit": "%",
   "meaning": "장비가 떨어졌을 때 유니크일 확률(위험 점수 0 기준). 위험 1점마다 (1 + 위험 × map.gear.riskUnique)배",
   "basis": "GD1 이전 코드 값(hunting-map.js:175 uniqueRate). 처음 정한 문서 미확인",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique",
    "boss"
   ],
   "range": [
    0,
    100
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "hunting-map.js rollGear",
    "hunting-map-view.js 스테이지 창 자세히"
   ]
  },
  {
   "key": "map.gear.riskRarePlus",
   "group": "tune",
   "name": "위험 1점당 레어 이상 증가",
   "unit": "%p/위험 점수",
   "meaning": "지도 효과의 위험 점수 1점마다 레어 이상 확률(%)에 더하는 값",
   "basis": "GD1 이전 코드 값(hunting-map.js:181 risk*.85). 처음 정한 문서 미확인",
   "shape": "number",
   "range": [
    0,
    2
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "hunting-map.js rollGear"
   ]
  },
  {
   "key": "map.gear.riskUnique",
   "group": "tune",
   "name": "위험 1점당 유니크 배율 증가",
   "unit": "배율/위험 점수",
   "meaning": "지도 효과의 위험 점수 1점마다 유니크 확률에 곱하는 배율의 증가분",
   "basis": "GD1 이전 코드 값(hunting-map.js:182 (1+risk*.08)). 처음 정한 문서 미확인",
   "shape": "number",
   "range": [
    0,
    0.2
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "hunting-map.js rollGear"
   ]
  },
  {
   "key": "map.gear.riskMax",
   "group": "locked",
   "name": "위험 점수 최댓값",
   "unit": "점",
   "meaning": "지도 효과 10개의 위험 합. 검증이 위험 0과 이 값에서 레어 이상·유니크 순서를 확인한다",
   "basis": "hunting-map.js:157-163 지도 효과의 위험 합에서 나오는 값(검사가 HuntingMap.preview(20).risk와 대조)",
   "shape": "number",
   "range": [
    0,
    100
   ],
   "integer": true,
   "decimals": 0,
   "reason": "지도 효과의 위험 합에서 나오는 값이다. 지도 효과를 바꾸는 코드 변경과 함께만 바뀐다",
   "used": [
    "drop-tables.js 검증 map.order"
   ]
  },
  {
   "key": "map.gear.magicShare",
   "group": "tune",
   "name": "레어 미만 장비 가운데 매직 몫",
   "unit": "비율",
   "meaning": "레어 미만으로 떨어진 장비 가운데 매직의 몫. 나머지는 일반",
   "basis": "GD1 이전 코드 값(hunting-map.js:251 (odds.gear-odds.rarePlus)*.45). 처음 정한 문서 미확인",
   "shape": "number",
   "range": [
    0,
    1
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "hunting-map.js rollGear"
   ]
  },
  {
   "key": "map.gear.typeWeights",
   "group": "tune",
   "name": "장비 종류 나눔",
   "unit": "가중치",
   "meaning": "떨어진 장비가 무기·흉갑·착용 장비 가운데 무엇인가의 가중치",
   "basis": "GD1 이전 코드 값(hunting-map.js:252 Math.floor(typeRoll*3), 셋이 같은 몫)",
   "shape": "byKey",
   "parts": [
    "weapon",
    "armor",
    "outfit"
   ],
   "range": [
    0,
    100
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "min": 1
   },
   "used": [
    "hunting-map.js rollGear"
   ]
  },
  {
   "key": "clear.ore",
   "group": "tune",
   "name": "각인석(옛 한 판 평균)",
   "unit": "개",
   "meaning": "옛 지도 한 판 완주가 주던 각인석 평균. 스테이지 일반 처치마다 값 ÷ N(t)의 확률로 1개, 보스 첫 승리는 β × 값",
   "basis": "GD1 이전 코드 값(map-rewards.js:122 clearMaterials.ore). docs/tutorial-guide/plan-boss.md §5.2·v3.7",
   "shape": "number",
   "range": [
    0,
    5
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials",
    "map-rewards.js spoilsMax"
   ]
  },
  {
   "key": "clear.shards",
   "group": "tune",
   "name": "별의 파편(옛 한 판 평균)",
   "unit": "개",
   "meaning": "옛 지도 한 판 완주가 주던 별의 파편 평균. 쓰는 방식은 각인석과 같다",
   "basis": "GD1 이전 코드 값(map-rewards.js:122, :76(옛 정산)). docs/tutorial-guide/plan-boss.md §5.2·v3.7",
   "shape": "number",
   "range": [
    0,
    5
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials",
    "map-rewards.js credit",
    "map-rewards.js spoilsMax"
   ]
  },
  {
   "key": "clear.seals",
   "group": "tune",
   "name": "우두머리 인장(옛 한 판 평균)",
   "unit": "개",
   "meaning": "옛 지도 한 판 완주가 주던 우두머리 인장 평균. 쓰는 방식은 각인석과 같다",
   "basis": "GD1 이전 코드 값(map-rewards.js:122). docs/tutorial-guide/plan-boss.md §5.2·v3.7",
   "shape": "number",
   "range": [
    0,
    3
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials",
    "map-rewards.js spoilsMax"
   ]
  },
  {
   "key": "clear.charm",
   "group": "tune",
   "name": "가호(옛 한 판 평균)",
   "unit": "개",
   "meaning": "옛 지도 한 판 완주가 주던 가호 평균. 종류는 charm.kindWeights",
   "basis": "GD1 이전 코드 값(map-rewards.js:122, :78(옛 정산)). docs/tutorial-guide/plan-boss.md §5.2·v3.7",
   "shape": "number",
   "range": [
    0,
    1
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials",
    "map-rewards.js credit",
    "map-rewards.js spoilsMax"
   ]
  },
  {
   "key": "clear.fiber",
   "group": "tune",
   "name": "숲결 섬유(옛 한 판 개수, 단계별)",
   "unit": "개",
   "meaning": "옛 지도 한 판 완주의 숲결 섬유 개수. from 단계부터 count개(계단표). 스테이지 처치·보스 첫 승리의 평균 M으로 쓴다",
   "basis": "GD1 이전 코드 값(game.js:675 forestYield: 16단계부터 3, 6단계부터 2, 그 아래 1)",
   "shape": "steps",
   "parts": [
    "from",
    "count"
   ],
   "range": [
    0,
    10
   ],
   "integer": true,
   "decimals": 0,
   "used": [
    "game.js forestYield",
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials",
    "map-rewards.js spoilsMax",
    "save-store.js 옛 숲 보물함 검증"
   ]
  },
  {
   "key": "clear.ember",
   "group": "tune",
   "name": "반복 불씨 확률(옛 한 판)",
   "unit": "확률",
   "meaning": "옛 한 판에 반복 불씨 1개가 나올 확률. fifth는 5의 배수 단계. 종류는 ember.kindWeights",
   "basis": "GD1 이전 코드 값(map-rewards.js:136·:157·:222, loot-delivery.js:19, affix-forge.js:41의 .2/.4). docs/tutorial-guide/plan-boss.md §5.2",
   "shape": "byKey",
   "parts": [
    "normal",
    "fifth"
   ],
   "range": [
    0,
    1
   ],
   "integer": false,
   "decimals": 4,
   "used": [
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials",
    "map-rewards.js spoilsMax",
    "loot-delivery.js create",
    "affix-forge.js grant"
   ]
  },
  {
   "key": "charm.kindWeights",
   "group": "tune",
   "name": "가호 종류 나눔",
   "unit": "가중치",
   "meaning": "가호가 나왔을 때 정령·대장장이·신 가호의 나눔",
   "basis": "GD1 이전 코드 값(hunt-monsters.js:59, map-rewards.js:78·:132·:154의 [60,30,10])",
   "shape": "byKey",
   "parts": [
    "spirit",
    "smith",
    "god"
   ],
   "range": [
    0,
    100
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "eq": 100
   },
   "used": [
    "hunt-monsters.js rollDrops",
    "map-rewards.js credit",
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials",
    "blade-view.js 옛 숲 확률표 문구"
   ]
  },
  {
   "key": "ember.kindWeights",
   "group": "tune",
   "name": "불씨 종류 가중치(불씨 1~10)",
   "unit": "가중치",
   "meaning": "불씨가 나올 때 1~10번 가운데 어느 종류인가의 가중치",
   "basis": "GD1 이전 코드 값(hunt-monsters.js:12, affix-forge.js:14, loot-delivery.js:5)",
   "shape": "list",
   "parts": [
    "불씨 1",
    "불씨 2",
    "불씨 3",
    "불씨 4",
    "불씨 5",
    "불씨 6",
    "불씨 7",
    "불씨 8",
    "불씨 9",
    "불씨 10"
   ],
   "range": [
    0,
    10000
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "eq": 10000
   },
   "used": [
    "hunt-monsters.js emberWeights",
    "affix-forge.js grant",
    "loot-delivery.js create",
    "map-rewards.js fieldDrops",
    "map-rewards.js firstMaterials"
   ]
  },
  {
   "key": "baseGrade.rare",
   "group": "tune",
   "name": "품질 2 가중치",
   "unit": "만분율 · 만분율/단계 · 단계",
   "meaning": "장비 품질 2의 가중치 = from 단계부터 base + slope × (단계 − from). 5단계마다 보스 보너스(잠김)를 곱할 수 있다. 품질 1은 10000 − (2 + 3 + 4의 가중치)",
   "basis": "GD1 이전 코드 값(hunt-loot.js:27 400 + 20 × (단계 − 1))",
   "shape": "byKey",
   "parts": [
    "base",
    "slope",
    "from"
   ],
   "range": {
    "base": [
     0,
     5000
    ],
    "slope": [
     0,
     100
    ],
    "from": [
     1,
     60
    ]
   },
   "integer": {
    "base": false,
    "slope": false,
    "from": true
   },
   "decimals": {
    "base": 4,
    "slope": 4,
    "from": 0
   },
   "used": [
    "hunt-loot.js weights",
    "hunt-loot.js rollGrade"
   ]
  },
  {
   "key": "baseGrade.epic",
   "group": "tune",
   "name": "품질 3 가중치",
   "unit": "만분율 · 만분율/단계 · 단계",
   "meaning": "장비 품질 3의 가중치 = from 단계부터 base + slope × (단계 − from), 그 전에는 0",
   "basis": "GD1 이전 코드 값(hunt-loot.js:28 11단계부터 50 + 10 × (단계 − 11))",
   "shape": "byKey",
   "parts": [
    "base",
    "slope",
    "from"
   ],
   "range": {
    "base": [
     0,
     5000
    ],
    "slope": [
     0,
     100
    ],
    "from": [
     1,
     60
    ]
   },
   "integer": {
    "base": false,
    "slope": false,
    "from": true
   },
   "decimals": {
    "base": 4,
    "slope": 4,
    "from": 0
   },
   "used": [
    "hunt-loot.js weights",
    "hunt-loot.js rollGrade"
   ]
  },
  {
   "key": "baseGrade.legend",
   "group": "tune",
   "name": "품질 4 가중치",
   "unit": "만분율 · 만분율/단계 · 단계",
   "meaning": "장비 품질 4의 가중치 = from 단계부터 base + slope × (단계 − from), 그 전에는 0",
   "basis": "GD1 이전 코드 값(hunt-loot.js:29 31단계부터 2 + 2 × (단계 − 31))",
   "shape": "byKey",
   "parts": [
    "base",
    "slope",
    "from"
   ],
   "range": {
    "base": [
     0,
     5000
    ],
    "slope": [
     0,
     100
    ],
    "from": [
     1,
     60
    ]
   },
   "integer": {
    "base": false,
    "slope": false,
    "from": true
   },
   "decimals": {
    "base": 4,
    "slope": 4,
    "from": 0
   },
   "used": [
    "hunt-loot.js weights",
    "hunt-loot.js rollGrade"
   ]
  },
  {
   "key": "baseGrade.bossBonus",
   "group": "locked",
   "name": "5단계마다 보스 보너스 배수",
   "unit": "배",
   "meaning": "보스 보너스를 켠 굴림에서 5의 배수 단계의 품질 2·3·4 가중치에 곱하는 배수",
   "basis": "GD1 이전 코드 값(hunt-loot.js:27-29의 1.5, 2, 2.5)",
   "shape": "byKey",
   "parts": [
    "rare",
    "epic",
    "legend"
   ],
   "range": [
    1,
    5
   ],
   "integer": false,
   "decimals": 4,
   "reason": "지도 장비는 보스 보너스 없이 굴린다(blade-rules.js:406 !options.monsterRules). 옛 숲·탐험에서만 쓰여 지금 진입 경로에서 고쳐도 효과가 없다",
   "used": [
    "hunt-loot.js weights(bossBonus)"
   ]
  },
  {
   "key": "baseGrade.legacyItemPercent",
   "group": "locked",
   "name": "옛 숲 장비 확률",
   "unit": "%",
   "meaning": "옛 숲·탐험 승리의 장비 확률. 5단계마다와 첫 판(1단계 넘김)은 bossOrFirst",
   "basis": "GD1 이전 코드 값(hunt-loot.js:33의 20/100)",
   "shape": "byKey",
   "parts": [
    "normal",
    "bossOrFirst"
   ],
   "range": [
    0,
    100
   ],
   "integer": true,
   "decimals": 0,
   "reason": "옛 숲·탐험에서만 쓴다(blade-rules.js:387). 새 저장에서는 닿지 않는 길이다",
   "used": [
    "hunt-loot.js dropOdds"
   ]
  },
  {
   "key": "lines.magic",
   "group": "tune",
   "name": "매직 옵션 줄 수(1/2/3줄)",
   "unit": "가중치",
   "meaning": "매직 장비의 옵션 줄 수가 1·2·3줄일 가중치",
   "basis": "GD1 이전 코드 값(affix-craft.js:295 [50,35,15])",
   "shape": "list",
   "parts": [
    "1줄",
    "2줄",
    "3줄"
   ],
   "range": [
    0,
    100
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "eq": 100
   },
   "used": [
    "affix-craft.js generateDrop"
   ]
  },
  {
   "key": "lines.rare",
   "group": "tune",
   "name": "레어 옵션 줄 수(4/5/6줄)",
   "unit": "가중치",
   "meaning": "레어 장비의 옵션 줄 수가 4·5·6줄일 가중치",
   "basis": "GD1 이전 코드 값(affix-craft.js:295 [70,25,5])",
   "shape": "list",
   "parts": [
    "4줄",
    "5줄",
    "6줄"
   ],
   "range": [
    0,
    100
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "eq": 100
   },
   "used": [
    "affix-craft.js generateDrop"
   ]
  },
  {
   "key": "lines.unrated",
   "group": "tune",
   "name": "희귀도 없이 만든 장비의 줄 수(0~6줄)",
   "unit": "가중치",
   "meaning": "희귀도를 정하지 않고 만든 장비(첫 선물 3종 등)의 옵션 줄 수가 0~6줄일 가중치",
   "basis": "GD1 이전 코드 값(affix-craft.js:294 [5000,2100,1400,900,450,135,15]. 첫 선물 3종이 이 길을 탄다(map-rewards.js:178))",
   "shape": "list",
   "parts": [
    "0줄",
    "1줄",
    "2줄",
    "3줄",
    "4줄",
    "5줄",
    "6줄"
   ],
   "range": [
    0,
    10000
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "eq": 10000
   },
   "used": [
    "affix-craft.js generateDrop"
   ]
  },
  {
   "key": "stage.monsterGradeShare",
   "group": "tune",
   "name": "6단계 이후 몬스터 등급 출현률",
   "unit": "만분율",
   "meaning": "6단계부터 일반 무리의 몬스터 등급별 등장 비중. 1~5단계와 첫 여정 및 옛 지도는 기존 출현표 사용.",
   "basis": "이끼숲 드랍·등장 조율 v1.0. 20처치 내 레어 이상 조우 90% 이상, 유니크 조우 30~40%.",
   "shape": "byKey",
   "parts": [
    "normal",
    "magic",
    "rare",
    "unique"
   ],
   "range": [
    0,
    10000
   ],
   "integer": true,
   "decimals": 0,
   "sum": {
    "eq": 10000
   },
   "used": [
    "hunting-map.js fieldGrade",
    "hunting-map-view.js 스테이지 자세히"
   ]
  },
  {
   "key": "stage.bossRareFloor",
   "group": "tune",
   "name": "첫 보스 장비 레어 하한",
   "unit": "0·1",
   "meaning": "1이면 스테이지 보스 첫 승리의 기본 장비를 레어 이상으로 지급. 유니크 확률은 그대로 적용.",
   "basis": "이끼숲 드랍·등장 조율 v1.0. 첫 돌파 장비 1개에 등급 하한 적용.",
   "shape": "number",
   "range": [
    0,
    1
   ],
   "integer": true,
   "decimals": 0,
   "used": [
    "hunting-map.js stageBossGear",
    "hunting-map-view.js 스테이지 자세히"
   ]
  }
 ],
 "revisions": [
  {
   "id": 1,
   "date": "2026-12-11",
   "note": "GD1: 코드에 있던 값을 그대로 옮김",
   "params": {
    "monster.gradeShare": {
     "normal": 7000,
     "magic": 2000,
     "rare": 800,
     "unique": 200
    },
    "monster.gradeHp": {
     "normal": 1,
     "magic": 1.18,
     "rare": 1.4,
     "unique": 2.2
    },
    "monster.gradeAttack": {
     "normal": 1,
     "magic": 1.08,
     "rare": 1.16,
     "unique": 1.24
    },
    "monster.gradeGold": {
     "normal": 1,
     "magic": 1.27,
     "rare": 1.62,
     "unique": 2.73
    },
    "monster.gradeXp": {
     "normal": 1,
     "magic": 1,
     "rare": 1,
     "unique": 1
    },
    "map.gear.chance": {
     "normal": 3,
     "magic": 6,
     "rare": 15,
     "unique": 40
    },
    "map.gear.bossChance": 60,
    "map.gear.rarePlus": {
     "normal": 6,
     "magic": 15,
     "rare": 38,
     "unique": 65,
     "boss": 60
    },
    "map.gear.unique": {
     "normal": 0.12,
     "magic": 0.3,
     "rare": 1,
     "unique": 3,
     "boss": 4
    },
    "map.gear.riskRarePlus": 0.85,
    "map.gear.riskUnique": 0.08,
    "map.gear.riskMax": 19,
    "map.gear.magicShare": 0.45,
    "map.gear.typeWeights": {
     "weapon": 1,
     "armor": 1,
     "outfit": 1
    },
    "clear.ore": 1.35,
    "clear.shards": 0.65,
    "clear.seals": 1,
    "clear.charm": 0.05,
    "clear.fiber": [
     {
      "from": 1,
      "count": 1
     },
     {
      "from": 6,
      "count": 2
     },
     {
      "from": 16,
      "count": 3
     }
    ],
    "clear.ember": {
     "normal": 0.2,
     "fifth": 0.4
    },
    "charm.kindWeights": {
     "spirit": 60,
     "smith": 30,
     "god": 10
    },
    "ember.kindWeights": [
     2200,
     1700,
     800,
     600,
     2500,
     600,
     100,
     800,
     100,
     600
    ],
    "baseGrade.rare": {
     "base": 400,
     "slope": 20,
     "from": 1
    },
    "baseGrade.epic": {
     "base": 50,
     "slope": 10,
     "from": 11
    },
    "baseGrade.legend": {
     "base": 2,
     "slope": 2,
     "from": 31
    },
    "baseGrade.bossBonus": {
     "rare": 1.5,
     "epic": 2,
     "legend": 2.5
    },
    "baseGrade.legacyItemPercent": {
     "normal": 20,
     "bossOrFirst": 100
    },
    "lines.magic": [
     50,
     35,
     15
    ],
    "lines.rare": [
     70,
     25,
     5
    ],
    "lines.unrated": [
     5000,
     2100,
     1400,
     900,
     450,
     135,
     15
    ],
    "stage.monsterGradeShare": {
     "normal": 7000,
     "magic": 2000,
     "rare": 800,
     "unique": 200
    },
    "stage.bossRareFloor": 0,
    "monster.gradeGearQuantity": {
     "normal": 0,
     "magic": 0,
     "rare": 0,
     "unique": 0
    },
    "monster.gradeGearRarity": {
     "normal": 0,
     "magic": 0,
     "rare": 0,
     "unique": 0
    }
   }
  },
  {
   "id": 2,
   "date": "2026-12-18",
   "note": "임시: 매직·레어·유니크를 더 세게, 보상은 그보다 더 크게",
   "params": {
    "monster.gradeShare": {
     "normal": 7000,
     "magic": 2000,
     "rare": 800,
     "unique": 200
    },
    "monster.gradeHp": {
     "normal": 1,
     "magic": 1.3,
     "rare": 1.7,
     "unique": 2.8
    },
    "monster.gradeAttack": {
     "normal": 1,
     "magic": 1.1,
     "rare": 1.25,
     "unique": 1.5
    },
    "monster.gradeGold": {
     "normal": 1,
     "magic": 2,
     "rare": 4,
     "unique": 8
    },
    "monster.gradeXp": {
     "normal": 1,
     "magic": 2,
     "rare": 3,
     "unique": 5
    },
    "map.gear.chance": {
     "normal": 3,
     "magic": 6,
     "rare": 15,
     "unique": 40
    },
    "map.gear.bossChance": 60,
    "map.gear.rarePlus": {
     "normal": 6,
     "magic": 15,
     "rare": 38,
     "unique": 65,
     "boss": 60
    },
    "map.gear.unique": {
     "normal": 0.12,
     "magic": 0.3,
     "rare": 1,
     "unique": 3,
     "boss": 4
    },
    "map.gear.riskRarePlus": 0.85,
    "map.gear.riskUnique": 0.08,
    "map.gear.riskMax": 19,
    "map.gear.magicShare": 0.45,
    "map.gear.typeWeights": {
     "weapon": 1,
     "armor": 1,
     "outfit": 1
    },
    "clear.ore": 1.35,
    "clear.shards": 0.65,
    "clear.seals": 1,
    "clear.charm": 0.05,
    "clear.fiber": [
     {
      "from": 1,
      "count": 1
     },
     {
      "from": 6,
      "count": 2
     },
     {
      "from": 16,
      "count": 3
     }
    ],
    "clear.ember": {
     "normal": 0.2,
     "fifth": 0.4
    },
    "charm.kindWeights": {
     "spirit": 60,
     "smith": 30,
     "god": 10
    },
    "ember.kindWeights": [
     2200,
     1700,
     800,
     600,
     2500,
     600,
     100,
     800,
     100,
     600
    ],
    "baseGrade.rare": {
     "base": 400,
     "slope": 20,
     "from": 1
    },
    "baseGrade.epic": {
     "base": 50,
     "slope": 10,
     "from": 11
    },
    "baseGrade.legend": {
     "base": 2,
     "slope": 2,
     "from": 31
    },
    "baseGrade.bossBonus": {
     "rare": 1.5,
     "epic": 2,
     "legend": 2.5
    },
    "baseGrade.legacyItemPercent": {
     "normal": 20,
     "bossOrFirst": 100
    },
    "lines.magic": [
     50,
     35,
     15
    ],
    "lines.rare": [
     70,
     25,
     5
    ],
    "lines.unrated": [
     5000,
     2100,
     1400,
     900,
     450,
     135,
     15
    ],
    "stage.monsterGradeShare": {
     "normal": 7000,
     "magic": 2000,
     "rare": 800,
     "unique": 200
    },
    "stage.bossRareFloor": 0,
    "monster.gradeGearQuantity": {
     "normal": 0,
     "magic": 0,
     "rare": 0,
     "unique": 0
    },
    "monster.gradeGearRarity": {
     "normal": 0,
     "magic": 0,
     "rare": 0,
     "unique": 0
    }
   }
  },
  {
   "id": 3,
   "date": "2026-12-18",
   "note": "이끼숲 드랍·등장 조율 v1.0",
   "params": {
    "monster.gradeShare": {
     "normal": 7000,
     "magic": 2000,
     "rare": 800,
     "unique": 200
    },
    "monster.gradeHp": {
     "normal": 1,
     "magic": 1.3,
     "rare": 1.7,
     "unique": 2.8
    },
    "monster.gradeAttack": {
     "normal": 1,
     "magic": 1.1,
     "rare": 1.25,
     "unique": 1.5
    },
    "monster.gradeGold": {
     "normal": 1,
     "magic": 2,
     "rare": 4,
     "unique": 8
    },
    "monster.gradeXp": {
     "normal": 1,
     "magic": 2,
     "rare": 3,
     "unique": 5
    },
    "map.gear.chance": {
     "normal": 3,
     "magic": 7,
     "rare": 25,
     "unique": 91
    },
    "map.gear.bossChance": 60,
    "map.gear.rarePlus": {
     "normal": 6,
     "magic": 15,
     "rare": 38,
     "unique": 65,
     "boss": 60
    },
    "map.gear.unique": {
     "normal": 0.12,
     "magic": 0.3,
     "rare": 1,
     "unique": 3,
     "boss": 4
    },
    "map.gear.riskRarePlus": 0.85,
    "map.gear.riskUnique": 0.08,
    "map.gear.riskMax": 19,
    "map.gear.magicShare": 0.45,
    "map.gear.typeWeights": {
     "weapon": 1,
     "armor": 1,
     "outfit": 1
    },
    "clear.ore": 1.35,
    "clear.shards": 0.65,
    "clear.seals": 1,
    "clear.charm": 0.05,
    "clear.fiber": [
     {
      "from": 1,
      "count": 1
     },
     {
      "from": 6,
      "count": 2
     },
     {
      "from": 16,
      "count": 3
     }
    ],
    "clear.ember": {
     "normal": 0.2,
     "fifth": 0.4
    },
    "charm.kindWeights": {
     "spirit": 60,
     "smith": 30,
     "god": 10
    },
    "ember.kindWeights": [
     2200,
     1700,
     800,
     600,
     2500,
     600,
     100,
     800,
     100,
     600
    ],
    "baseGrade.rare": {
     "base": 400,
     "slope": 20,
     "from": 1
    },
    "baseGrade.epic": {
     "base": 50,
     "slope": 10,
     "from": 11
    },
    "baseGrade.legend": {
     "base": 2,
     "slope": 2,
     "from": 31
    },
    "baseGrade.bossBonus": {
     "rare": 1.5,
     "epic": 2,
     "legend": 2.5
    },
    "baseGrade.legacyItemPercent": {
     "normal": 20,
     "bossOrFirst": 100
    },
    "lines.magic": [
     50,
     35,
     15
    ],
    "lines.rare": [
     70,
     25,
     5
    ],
    "lines.unrated": [
     5000,
     2100,
     1400,
     900,
     450,
     135,
     15
    ],
    "stage.monsterGradeShare": {
     "normal": 7000,
     "magic": 1800,
     "rare": 1000,
     "unique": 200
    },
    "stage.bossRareFloor": 1,
    "monster.gradeGearQuantity": {
     "normal": 0,
     "magic": 0,
     "rare": 0,
     "unique": 0
    },
    "monster.gradeGearRarity": {
     "normal": 0,
     "magic": 0,
     "rare": 0,
     "unique": 0
    }
   }
  }
 ]
}/*JSON*/;
if (typeof module !== "undefined") module.exports = DropData;
