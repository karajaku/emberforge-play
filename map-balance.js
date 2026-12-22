"use strict";
// BL1-1 (docs/balance-equations-design.md §1.6–§1.8, §2): the map balance parameters. The game and the local
// balance page read this one file. A published revision is never edited: a balance change adds a revision,
// and a map in progress finishes on the revision it entered with.
const MapBalance = (() => {
  const freeze = value => {
    if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
  };
  // group: tune (shown), locked (folded, with the reason), stage1 (the first stage block, with its source).
  const definitions = freeze([
    {key:"ref.spendShare", group:"tune", unit:"비율", meaning:"기준 장비가 누적 지도 골드 중 강화에 쓴 몫", basis:"HT1 기준 장비 정의", range:[.3,.8]},
    {key:"ref.rampTier", group:"tune", unit:"단계", meaning:"1단계 블록에서 일반 식으로 넘어가는 단계(첫 강화의 절벽을 몇 단계에 나눠 펴는가)", basis:"HT1 기준점 1·5", range:[3,8], integer:true},
    {key:"hit.bossShare", group:"tune", unit:"비율", meaning:"보스 평타 / 기준 장비 체력(보스 등급 가중 ×1.32 전)", basis:"HT1", range:[.02,.03]},
    {key:"hit.skillCompress", group:"tune", unit:"비율", meaning:"일반 몬스터 기술 배수의 압축(1이면 원래 배수)", basis:"HT1", range:[.3,.6]},
    {key:"hit.slopePer10", group:"tune", unit:"비율/10단계", meaning:"한 방 몫이 10단계마다 커지는 비율(난이도 기울기)", basis:"신규", range:[0,.05]},
    {key:"hp.killHits", group:"tune", unit:"타", meaning:"기준 장비가 일반 몬스터를 잡는 평균 평타 수", basis:"PB1 측정 환산", range:[3,6]},
    {key:"hp.slopePer10", group:"tune", unit:"비율/10단계", meaning:"처치 타수가 10단계마다 커지는 비율(난이도 기울기)", basis:"신규", range:[0,.05]},
    {key:"boss.fightSeconds", group:"tune", unit:"초", meaning:"기준 장비의 첫 보스 전투 시간(지도 효과를 걸기 전). 효과를 건 예측은 화면 4에 나란히 보인다", basis:"지금 보스 체력 환산. 범위 20~50은 PB1 R3에서 판 시간을 맞추려고 넓힘(PD 승인)", range:[20,50]},
    {key:"boss.secondRatio", group:"tune", unit:"배", meaning:"둘째 보스의 전투 시간 비", basis:"540 / 445", range:[1,2]},
    {key:"boss.thirdRatio", group:"tune", unit:"배", meaning:"셋째 보스의 전투 시간 비", basis:"670 / 445", range:[1,2]},
    {key:"windup.killRatio", group:"tune", unit:"배", meaning:"일반 몬스터의 첫 공격 준비 / 기준 장비의 한 마리 처치 시간", basis:"§1.4 가설", range:[1,3]},
    {key:"pack.capStart", group:"tune", unit:"마리", meaning:"1단계 무리 크기 상한", basis:"조사값(무리 3)", range:[4,8], integer:true},
    {key:"pack.capGrowth", group:"tune", unit:"마리/단계", meaning:"단계마다 무리 크기 상한이 느는 수(최대 8)", basis:"지금 값(8)", range:[0,2]},
    {key:"late.rate", group:"tune", unit:"비율", meaning:"60단계 뒤 몬스터 성장의 세기", basis:"지금 depth(t)/depth(60)", range:[.1,.5]},
        {key:"effects.offsetCount", group:"tune", unit:"비율", meaning:"맞는 횟수를 늘리는 지도 효과(기습·격노·몬스터 체력·매직 이상 체력·보스 체력·내 공격 간격)를 식이 상쇄하는 정도. 0이면 표기대로, 1이면 전부 상쇄. 실효 배수 = 표기 배수^(1 − 값)", basis:"BL1-1 측정: 상쇄 0에서 판당 46번(버전 9는 29번). 0.7에서 34~38번(R4)", range:[0,1]},
    {key:"effects.offsetSize", group:"tune", unit:"비율", meaning:"한 번의 피해를 키우는 지도 효과(몬스터 공격력·기술 피해·회복량 감소)를 식이 상쇄하는 정도. 0이면 표기대로, 1이면 전부 상쇄", basis:"BL1-1 측정: 표기대로 두면 한 방의 분포가 버전 9와 1~2% 안에서 같다(R4)", range:[0,1]},
    {key:"skill.openShare", group:"tune", unit:"비율", meaning:"일반 몬스터 가운데 첫 공격이 기술인 비율(종류의 순서와 별개로 더해진다). 맞는 횟수는 그대로이고 그 가운데 기술 한 방의 비중이 오른다. 1단계 블록의 0에서 이음 단계까지 같은 가중으로 이어 간다", basis:"BL1-1 측정: 버전 10의 일반 기술 한 방은 판당 1.3~1.7회(버전 9는 2.3~3.0회)이고 그 차이가 19단계 이상의 사망 부족분이다(R4)", range:[0,.3]},
    {key:"late.span", group:"tune", unit:"단계", meaning:"60단계 뒤 성장이 한 번 두 배가 되는 길이", basis:"지금 depth", range:[10,40]},
    {key:"hit.normalShare", group:"locked", unit:"비율", meaning:"일반 평타 / 기준 장비 체력", basis:"사용자 결정(2026-12-02)", reason:"사용자가 12%로 정했다"},
    {key:"windup.minSeconds", group:"locked", unit:"초", meaning:"첫 공격 준비의 하한", basis:"지금 가장 빠른 첫 공격", reason:"예고를 읽을 시간의 하한"},
    {key:"ref.smoothSpan", group:"locked", unit:"단계", meaning:"기준 장비 계단을 펴는 이동평균의 폭", basis:"베이스가 바뀌는 간격 5", reason:"계단의 폭에서 나오는 값"},
    {key:"effects.table", group:"locked", unit:"배", meaning:"지도 효과 아홉 가지의 표기 배수와 시작 단계(frailty −6%는 기준 체력의 0.94로 식 안에 있어 뺀다)", basis:"지금 코드의 값", reason:"효과의 내용은 콘텐츠다. 세기는 effects.offset으로 조절한다"},
    {key:"weapon.spread", group:"locked", unit:"비율", meaning:"도끼·철퇴·단검의 피해 폭(검은 1단계 블록에서 계산)", basis:"무기 규칙", reason:"무기 종류의 성격"},
    {key:"weapon.single.dagger", group:"locked", unit:"%", meaning:"지도에서 단검 찌르기가 주 대상 한 마리에 주는 물리 피해 배율(한 번에 하나만 쳐서 한 줄 정리가 느린 것을 메운다)", basis:"지금 값 115%(weaponAreas.dagger)", reason:"단검 자신의 수치. 버전 10 지도에만 걸린다(PB1 R3, PD 승인 115~175%)"},
    {key:"level.refShare", group:"tune", unit:"비율", meaning:"기준 플레이어가 그 단계 입장 레벨의 선택(차례 묶음) 가운데 몬스터 세기에 넣는 몫. 1이면 레벨대로 온 플레이어에게 개정판 2와 같은 위험", basis:"HL1 D9, v5 §5.7.4(시작 0.8, 관문 B v5 탐색으로 개정판 3 = 0.95)", range:[.5,1]},
    {key:"armor.rule", group:"locked", unit:"규칙", meaning:"기준 장비의 체력 규칙. 1: 흉갑의 기본·강화 체력(개정판 1·2). 2: 체력은 영웅 레벨에서, 흉갑 강화는 방어등급 상향(HL1)", basis:"사용자 결정(2026-12-02)", reason:"규칙의 선택이다. 개정판 1·2는 1로 계산된다"},
    {key:"hit.skillBasis", group:"locked", unit:"규칙", meaning:"기술·우두머리 기술 한 방의 배율을 정하는 기준. after: 단계마다 경감 뒤 ‘기술 한 방 / 평타 한 방’의 비가 체력 규칙 1의 마지막 공개 개정판과 같도록 다시 푼다(일반 skill, 우두머리 bossSkill). 없으면 경감 전 압축(hit.skillCompress) 하나", basis:"HL1 v5 §5.7.1(관문 B 1차: 기준 방어등급이 커져 큰 한 방이 무거워짐)", reason:"식의 선택이다. 개정판 1·2에는 없다"},
    {key:"counter.cap", group:"locked", unit:"회", meaning:"반격 충전의 상한", basis:"PB1", reason:"반격 규칙"},
    {key:"s1.life", group:"stage1", unit:"체력", meaning:"시작 장비의 내 체력", source:"조사(사용자, 2026-12-02)"},
    {key:"s1.hitMin", group:"stage1", unit:"피해", meaning:"시작 무기 평타의 최솟값", source:"조사"},
    {key:"s1.hitMax", group:"stage1", unit:"피해", meaning:"시작 무기 평타의 최댓값", source:"조사"},
    {key:"s1.attacksPerSecond", group:"stage1", unit:"회/초", meaning:"시작 무기의 초당 공격", source:"조사"},
    {key:"s1.killHits", group:"stage1", unit:"타", meaning:"1단계 일반 몬스터를 잡는 평균 평타 수", source:"조사(두 번에 처치)"},
    {key:"s1.enemyHit", group:"stage1", unit:"피해", meaning:"1단계 일반 몬스터의 평타", source:"조사"},
    {key:"s1.openShare", group:"stage1", unit:"비율", meaning:"1단계 일반 몬스터 가운데 첫 공격이 기술인 비율(더해지는 몫)", source:"조사(1단계 일반 적은 한 방 8·느린 공격 그대로, PD R4 수정)"},
    // OB1-B v3.4 (docs/onboarding-story/plan.md §8.1, §8.2): the third boss of stage 1 alone (id 63), in two sets sealed at
    // admission: "first" for the save's first entry (the ember-guarantee map, S0) and "rally" for the rally and any other
    // stage 1 entry before the first clear (S1~S4). Revision 4 and later; a map with no set (after the clear, stage 2 on,
    // every other mode) carries no key at all, so it plays exactly like revision 3.
    // GS1 (docs/graduate-stage1/plan.md §4.3): "grad" is the guarantee map of a save that finished the first journey (revision 5 on).
    ...[["first","첫 입장(새 저장의 불씨 보장 판, S0)"],["rally","설욕·완주 전 재입장(S1~S4)"],["grad","첫 여정 졸업자의 첫 입장(불씨 보장 판)"]].flatMap(([set,who]) => [
      // v3.5 (PD 3·4): the registered range is the search bound; the real bound is the fairness check named in the meaning.
      {key:"stage1.finalBossLife."+set, group:"stage1", unit:"배", meaning:"1단계 셋째 우두머리(이끼숲의 고목왕) 체력 배수 k_H · "+who+
        ". 실제 상한은 셋째 전투 p90 ≤ 60초가 정함(등록 범위는 탐색 상한)",
        source:"OB1-B §8.2 v3.5: 늘리면 전투가 길어진다. 셋째 전투 p90 60초가 위를 묶는다. 측정 §8.4a로 정한다", range:[1,2]},
      {key:"stage1.finalBossHit."+set, group:"stage1", unit:"배", meaning:"1단계 셋째 우두머리 평타 배수 k_A(기술도 이 공격력을 바탕으로 함) · "+who+
        ". 실제 상한은 평타 한 방 p90 ≤ 25%가 정함(등록 범위는 탐색 상한)",
        source:"OB1-B §8.2 v3.5: 평타 한 방 p90 25%가 위를 묶는다(v3.4 재측정: k_A 1.6에서 평타 p90 9.8%). 측정 §8.4a로 정한다", range:[1,3]},
      {key:"stage1.finalBossSkill."+set, group:"stage1", unit:"배", meaning:"1단계 셋째 우두머리 예고 기술 위력만의 배수 k_S · "+who,
        source:"OB1-B §8.2: 평타를 올리지 않고 위협을 키우는 손잡이. 예고 기술 한 방 p90 55%(잠정 50%에서 측정 근거로 조정)·최대 100% 미만이 위를 묶는다(§8.4). 측정 §8.4a로 정한다", range:[1,3]},
    ]),
    // BC1 (docs/tutorial-guide/plan-boss.md §5, §14): the endless regular pack and the stage boss of map version 13, revision 6 on.
    // Earlier revisions carry none of these keys, so a map of version 12 or below never reads them.
    {key:"field.nFirst", group:"tune", unit:"마리", meaning:"1스테이지의 기준 수 N(1): 옛 한 판의 벽시계 시간 동안 끊김 없이 잡는 일반 처치 수. 옛 한 판 몫(골드·경험치·장비·재료)을 이 수로 나눠 한 마리에 편다. 이음 단계까지 field.nLate로 잇는다", basis:"기준선(boss-baseline.md 6-1): 일반 처치 속도 ÷ 분당 완주 수 = 161(1스테이지)·149(3스테이지)", range:[140,190]},
    {key:"field.nLate", group:"tune", unit:"마리", meaning:"이음 단계(ref.rampTier)부터의 기준 수 N(t)", basis:"기준선: 12·23·25·33스테이지 121·128·130·127", range:[110,150]},
    {key:"field.gearKills", group:"tune", unit:"마리", meaning:"옛 한 판의 장비 주사위를 일반 처치로 센 수(일반 60 ÷ 일반 몫 0.64). 장비 확률 배수 = 이 값 ÷ N(t)", basis:"기준선 3-2: 장비의 우두머리 몫 35~37%", range:[90,98]},
    {key:"field.maxHits", group:"tune", unit:"타", meaning:"일반 적 기본 체력의 상한 = 이 값 × 지금 묶음에 짜인 장비의 평타(능력 포인트의 공격 몫 제외). 어떤 영웅도 1분에 한 마리 이상 잡게 한다(B6)", basis:"plan-boss.md §5.3: 일반 등급 약 18초, 유니크 약 48초", range:[16,32]},
    {key:"field.hold", group:"locked", unit:"규칙", meaning:"일반 전투에서 체력이 바닥났을 때. 1: 버팀(체력이 1 아래로 내려가지 않고 전투가 이어짐). 0: 짐(묶음을 닫고 패배 결과를 남김, 잃는 것 없음 — 개정판 8, 사용자 2026-12-09 \"지는것은 가능\")", basis:"plan-boss.md §4.1 가(추천안), 개정판 8은 plan-defeat.md §5.1", reason:"사용자 시안 선택(체력 바닥)을 기다리는 갈림. 값은 측정용 잠정 기본값이며 갈림은 이 열쇠 하나와 전투 판정의 가지 하나에만 있다(PD 재심사 4장)"},
    {key:"field.enemyHit", group:"tune", unit:"배", meaning:"새 판(버전 13) 일반 묶음의 적 공격(평타·기술)에 곱하는 배수. 보스와 첫 여정 판은 읽지 않음. 일반 묶음 패배(field.hold 0)가 정상 진행한 영웅에게 사실상 없도록 맞춤", basis:"plan-defeat.md §5.2: E1 측정에서 (나)가 1% 이하가 되는 가장 큰 값을 0.05 간격으로", range:[0.6,1]},
    {key:"boss.firstShare", group:"tune", unit:"비율", meaning:"보스 첫 승리 보상 β: 옛 한 판 몫(골드 W·경험치 X) 가운데 그 스테이지 보스를 처음 이길 때 한 번 주는 몫. 기준 체류 = 일반 (1−β)N(t)마리 + 보스 첫 승리 = 옛 한 판 몫", basis:"plan-boss.md §5.5", range:[.15,.45]},
    {key:"boss.gaugeRatio", group:"tune", unit:"비율", meaning:"보스 도전 게이지 비율 κ: 아직 넘지 못한 스테이지의 보스에 도전하려면 채워야 하는 일반 처치 수 g(t) = ⌈κ × (1 − β) × N(t)⌉. 기준 체류의 일반 처치 수 (1 − β)N(t)에 대한 비율. 누구든 스테이지를 넘을 때 그 스테이지 몫 자원의 β + κ(1 − β) 이상을 받는다", basis:"plan-boss.md §5.8.1 (사용자 답 2026-12-08: 스테이지마다 보스 도전 게이지). κ ≥ 0.60이면 '세 스테이지 뒤'보다 앞서지 않고 κ ≥ 0.86이면 '한 스테이지 뒤' 안", range:[.6,.9]},
    {key:"boss.gaugeKeep", group:"tune", unit:"비율", meaning:"남김 비율 h: 그 스테이지의 첫 도전을 못 넘으면(지거나 물러나면) 게이지가 ⌊h × g(t)⌋로 남는다. 1이면 열린 채, 0이면 처음부터", basis:"plan-boss.md §5.8.2 (PD pd-review-v311.md: 0.5에 얼림 — 측정 뒤 옮기는 손잡이가 아님)", range:[.25,.75]},
    {key:"boss.sealChance", group:"tune", unit:"확률", meaning:"초월 인장 확률 p_s: 60스테이지 이상에서 이미 넘은 스테이지의 보스를 다시 이길 때 그 종류의 초월 인장 1개를 주는 확률. 그 스테이지의 첫 승리는 확률과 무관하게 1개. 분당 공급 = p_s × 분당 승리 수", basis:"plan-boss.md §5.7.2: 강한 영웅(+18)의 분당 공급을 옛 지정 우두머리 재도전과 같게 0.136 ÷ 1.366 = 0.0996, 옛 식량 상한(분당 0.1개) ÷ 분당 승리 수 = 0.068(+20)~0.114(기준)", range:[.07,.14]},
    {key:"stageBoss.life", group:"tune", unit:"배", meaning:"스테이지 보스 체력 배수(지금 셋째 우두머리 식 HPb3에 곱함). 위는 전투 p90 75초가 묶는다", basis:"plan-boss.md §5.4, 격자 탐색(boss-measure.md)", range:[1,2.5]},
    {key:"stageBoss.hit", group:"tune", unit:"배", meaning:"스테이지 보스 평타 배수. 평타에만 곱한다(예고 기술은 이 배수를 받지 않고 stageBoss.skill만 받는다). 위는 평타 한 방 p90 25%가 묶는다", basis:"plan-boss.md §5.4, 격자 탐색", range:[1,3.5]},
    {key:"stageBoss.skill", group:"tune", unit:"배", meaning:"스테이지 보스 예고 기술 위력만의 배수(마지막 수단). 위는 예고 기술 한 방 p90 55%·최대 100% 미만이 묶는다", basis:"plan-boss.md §5.4", range:[1,3]},
    {key:"stageBoss.kindHit", group:"tune", unit:"배", meaning:"보스 종류(엄니·무리어미·비늘용·고목왕)마다의 평타 보정. 종류 사이의 승률 차만 고른다", basis:"plan-boss.md §5.4(지정 우두머리 재도전의 boss.kindHit 선례)", range:[.8,1.25]},
    ...[["life","체력"],["hit","평타"],["skill","예고 기술"]].map(([k,name]) =>
      ({key:"stageBoss.s1."+k, group:"stage1", unit:"배", meaning:"1스테이지 보스의 "+name+" 배수. 이음 단계까지 stageBoss."+k+"로 잇는다", source:"plan-boss.md §5.4: 졸업자의 정식 1스테이지는 이길 수 있게(2026-12-07 결정)", range:[1,2]})),
    // BC1 v3.2 (plan-boss.md §5.4 개정안 5번): the stage boss sized from a target. Rule 1 keeps the multipliers above for the first measurements.
    {key:"stageBoss.rule", group:"locked", unit:"규칙", meaning:"스테이지 보스 세기의 식. 1: 셋째 우두머리 식에 배수를 곱함(조각 1의 첫 측정). 2: 목표에서 역산(기준 영웅이 killSeconds초에 잡고 margin배를 버팀)", basis:"plan-boss.md §5.4 (v3)·(v3.2)", reason:"식의 갈림이지 조절값이 아니다"},
    {key:"stageBoss.margin", group:"tune", unit:"배", meaning:"관문 구간(이음 단계부터)에서 기준 영웅의 여유 = 버티는 시간 ÷ 잡는 시간. 실제로 잰 단위의 값이고 식에는 stageBoss.modelRatio로 나눠 들어간다", basis:"plan-boss.md §5.4 (v3.2) 5번", range:[1.05,1.5]},
    {key:"stageBoss.margin.first", group:"stage1", unit:"배", meaning:"1스테이지에서 기준 영웅의 여유(수업). 이음 단계까지 stageBoss.margin으로 잇는다", source:"plan-boss.md §5.4 (v3.2) 5번", range:[1.6,3]},
    {key:"stageBoss.killSeconds", group:"tune", unit:"초", meaning:"기준 영웅이 스테이지 보스를 잡는 시간(효과가 걸린 뒤)", basis:"plan-boss.md §5.4 (v3) 5번", range:[40,60]},
    {key:"stageBoss.skillRatio", group:"tune", unit:"배", meaning:"위력 3인 종류의 경감 뒤 예고 기술 한 방 ÷ 평타 한 방. 종류의 비 = 1 + (이 값 − 1) × (위력 − 1) ÷ 2", basis:"plan-boss.md §5.4 (v3.2): 아래 1.5는 예고 기술의 하한, 위는 공정 한계", range:[1.5,2]},
    {key:"stageBoss.modelRatio", group:"locked", unit:"배", meaning:"모델 보정비 k = 실제로 잰 여유 ÷ 모델의 여유(판정 열 스테이지 기하평균)", basis:"boss-measure.md 축소한 C", reason:"측정으로 한 번 정해 얼리는 모델 입력. 승률을 맞추는 손잡이가 아니다(PD v3-2)"},
    {key:"stageBoss.ampShare", group:"locked", unit:"비율", meaning:"종류 규칙의 1.5배(무리어미: 영웅 체력 절반 이하, 비늘용: 영웅의 직전 행동이 강타)가 걸린 예고 기술의 비율", basis:"boss-measure.md 축소한 C: 판에서 직접 센 값", reason:"종류 규칙의 발동 비율이라는 모델 입력. 승률을 맞추려고 고치지 않는다(PD v3-2 3장 ①)"},
    {key:"stageBoss.smooth", group:"locked", unit:"규칙", meaning:"1: 이웃 기준 영웅의 기하 이동평균(ref.smoothSpan). 0: 그 스테이지의 기준 영웅 그대로(계단)", basis:"plan-boss.md §5.4 (v3.1) F2, PD 고정 문턱 0.93~1.07", reason:"F2의 갈림"},
    {key:"s1.bossShare", group:"stage1", unit:"비율", meaning:"1단계 보스 평타 / 시작 장비 체력", source:"측정(PB1: 0.035 위기 24%, 0.04 34%, 0.05 74%). 개정판 3은 0.055(HL1 v5 §5.7.3: 판 안 레벨업으로 1단계 위기가 줄어 다시 맞춤, 범위 0.04~0.065)"},
  ]);
  // Rules the formulas lean on but nobody tunes: grade weights and the HT1 flask stay with their files.
  // PB1 (2026-12-02): the numbers the PD approved in gates A and B. Revision 1 carried them as an unpublished draft;
  // revision 2 is the first published set and points at the same numbers, so the two can never drift apart.
  const pb1 = {
      "ref.spendShare":.5, "ref.rampTier":6, "hit.bossShare":.028, "hit.skillCompress":.5, "hit.slopePer10":0,
      "hp.killHits":3.4, "hp.slopePer10":0, "boss.fightSeconds":26, "boss.secondRatio":1.21, "boss.thirdRatio":1.5,
      "windup.killRatio":1.35, "pack.capStart":4, "pack.capGrowth":1, "late.rate":.185, "late.span":20, "effects.offsetCount":.7, "effects.offsetSize":0, "skill.openShare":.15,
      "hit.normalShare":.12, "windup.minSeconds":1.6, "ref.smoothSpan":5,
      "effects.table":{vitality:{m:1.08,from:10}, fatigue:{m:1.05,from:11}, might:{m:1.12,from:12}, fury:{m:.92,from:14}, elite:{m:1.12,from:15},
        wither:{m:.82,from:16}, champion:{m:1.12,from:17}, ambush:{m:.75,from:18}, ritual:{m:1.2,from:19}},
      "weapon.spread":{axe:.30, mace:.16, dagger:.10}, "weapon.single.dagger":155, "counter.cap":3,
      "s1.life":58, "s1.hitMin":6, "s1.hitMax":10, "s1.attacksPerSecond":1.45, "s1.killHits":1.75, "s1.enemyHit":8, "s1.openShare":0, "s1.bossShare":.04,
    };
  // Revision 7's numbers (BC1), named so revision 8 can start from them. The values are unchanged; revision 7 stays frozen.
  const bc1 = {...pb1, "level.refShare":.95, "armor.rule":2, "s1.bossShare":.055, "hit.skillBasis":"after",
        "stage1.finalBossLife.first":1.6, "stage1.finalBossHit.first":1.7, "stage1.finalBossSkill.first":1.9,
        "stage1.finalBossLife.rally":1.35, "stage1.finalBossHit.rally":1, "stage1.finalBossSkill.rally":3,
        "stage1.finalBossLife.grad":1.35, "stage1.finalBossHit.grad":1, "stage1.finalBossSkill.grad":2.8,
        "field.nFirst":165, "field.nLate":132, "field.gearKills":94, "field.maxHits":24, "field.hold":1, "boss.firstShare":.3, "boss.sealChance":.1, "boss.gaugeRatio":.86, "boss.gaugeKeep":.5,
        "stageBoss.life":1.4, "stageBoss.hit":2.2, "stageBoss.skill":1, "stageBoss.kindHit":{tusk:1, alpha:1, wyrm:1, elder:1},
        "stageBoss.s1.life":1, "stageBoss.s1.hit":1, "stageBoss.s1.skill":1,
        // v3.2: the target formula (rule 2) with the draft values. ampShare was counted in the reduced C's first measurement (boss-c-first.json:
        // 569 of 1931 landed fangs, 138 of 617 landed breaths); modelRatio is the P4 run's (boss-c-p4.json: 1.02 × 1.233 ÷ 1.2), frozen before any search.
        // Frozen after the second provisional D (pd-review-boss-d2.md §5): margin 1.25, 48 s, ratio 2.0 — provisional (the hold and the always-pressed
        // challenge are assumptions the user has not chosen); measured again if the wall is chosen.
        "stageBoss.rule":2, "stageBoss.margin":1.25, "stageBoss.margin.first":2, "stageBoss.killSeconds":48, "stageBoss.skillRatio":2,
        // After provisional D (pd-review-boss-d.md §3): the moving mean cost stage 12 about 7% of margin (boss-d-diag.json), so the boss is
        // sized for the stage's own reference hero (smooth 0, the F2 branch the PD had allowed).
        // modelRatio was frozen again once, the same way, from the check run on the step formula (boss-d/p4check-step-…-s1600001.json:
        // 1.048 × 1.1747 ÷ 1.2), before the search.
        "stageBoss.modelRatio":1.026, "stageBoss.ampShare":{alpha:.29, wyrm:.22}, "stageBoss.smooth":0};
  const revisions = freeze([
    // draft: the game refuses to admit a map on it (only the balance tool and tests may).
    {id:1, draft:true, date:"2026-12-02", note:"PB1 관문 A 후보(미공개 초안, 공개되지 않음)", economy:"sword-raising-2026-11-30-guards", params:pb1},
    {id:2, date:"2026-12-02", note:"PB1 첫 공개 개정(조사값 1단계, 관문 A·B·C 승인)", economy:"sword-raising-2026-11-30-guards", params:pb1},
    // HL1 (docs/hero-level-design.md §5.3 D9): the reference player carries its entry level. Map version 11 only.
    // v5 §5.7 (unpublished, settled in place): ρ 0.95 (gate B v5 search, start 0.8), the first-stage boss share 0.055, big blows matched after mitigation.
    {id:3, date:"2026-12-02", note:"HL1 영웅 레벨: 체력은 레벨에서, 기준 플레이어에 입장 레벨 묶음(ρ 0.95), 큰 한 방은 경감 뒤 비로", economy:"sword-raising-2026-11-30-guards",
      params:{...pb1, "level.refShare":.95, "armor.rule":2, "s1.bossShare":.055, "hit.skillBasis":"after"}},
    // OB1-B (docs/onboarding-story/plan.md §8.2, §7, §9, §9.2, §8.4a): revision 3 plus the six third-boss multipliers (two sets),
    // the rally map, the first-ember guarantee and its fitted ember (all sealed with ledger version 3). Published 2026-12-03 with
    // the values the PD approved from the v3.5/v3.6 measurement (first 1.6/1.7/1.9: S0 27.5~34% over seeds 0~799; rally
    // 1.35/1/3 with N = 7: both seed sets pass §8.4a, smallest margin 2.3%p; the skill cap 50% -> 55% on the measured
    // conditions). Every key but the six is revision 3's, so other modes and cleared saves fight exactly like revision 3.
    {id:4, date:"2026-12-03", note:"OB1-B: 1단계 셋째 우두머리 계수 두 묶음(첫 입장 1.6·1.7·1.9, 설욕 1.35·1·3), 설욕 판, 첫 불씨 보장(맞춤 불씨)", economy:"sword-raising-2026-11-30-guards",
      params:{...pb1, "level.refShare":.95, "armor.rule":2, "s1.bossShare":.055, "hit.skillBasis":"after",
        "stage1.finalBossLife.first":1.6, "stage1.finalBossHit.first":1.7, "stage1.finalBossSkill.first":1.9,
        "stage1.finalBossLife.rally":1.35, "stage1.finalBossHit.rally":1, "stage1.finalBossSkill.rally":3}},
    // GS1 (docs/graduate-stage1/plan.md §4.3, §6.1): revision 4 plus the third-boss set of a first-journey graduate's guarantee
    // map. Measured with the values slotted into "first" (docs/graduate-stage1/measure.md, 18 cells x 1600 maps: the lowest
    // Wilson bound 89.2%, every loss an announced skill at the third boss). Every other key is revision 4's.
    {id:5, date:"2026-12-07", note:"GS1: 첫 여정 졸업자의 1단계 첫 입장 묶음 grad(1.35·1·3). 그 밖의 값은 개정판 4와 같음", economy:"sword-raising-2026-11-30-guards",
      params:{...pb1, "level.refShare":.95, "armor.rule":2, "s1.bossShare":.055, "hit.skillBasis":"after",
        "stage1.finalBossLife.first":1.6, "stage1.finalBossHit.first":1.7, "stage1.finalBossSkill.first":1.9,
        "stage1.finalBossLife.rally":1.35, "stage1.finalBossHit.rally":1, "stage1.finalBossSkill.rally":3,
        "stage1.finalBossLife.grad":1.35, "stage1.finalBossHit.grad":1, "stage1.finalBossSkill.grad":3}},
    // First-ember journey (docs/first-journey-craft/plan.md appendix v1.2): the graduate now leaves with no wooden armour and
    // the sword's line settled to PN01 18, and the grad set measured under the GS1 bound (lowest Wilson 85.9%). Only the grad
    // skill multiplier moves, 3 -> 2.8 (18 cells x 1600 maps: lowest Wilson 91.4%). Every other key is revision 5's.
    {id:6, date:"2026-12-09", note:"첫불씨 세공 졸업자: grad 묶음의 기술 배수만 3 → 2.8. 그 밖의 값은 개정판 5와 같음", economy:"sword-raising-2026-11-30-guards",
      params:{...pb1, "level.refShare":.95, "armor.rule":2, "s1.bossShare":.055, "hit.skillBasis":"after",
        "stage1.finalBossLife.first":1.6, "stage1.finalBossHit.first":1.7, "stage1.finalBossSkill.first":1.9,
        "stage1.finalBossLife.rally":1.35, "stage1.finalBossHit.rally":1, "stage1.finalBossSkill.rally":3,
        "stage1.finalBossLife.grad":1.35, "stage1.finalBossHit.grad":1, "stage1.finalBossSkill.grad":2.8}},
    // BC1 (docs/tutorial-guide/plan-boss.md §10, §14): revision 6 (was 5 before main shipped 6) plus the keys of map version 13 — the regular pack that never
    // ends (its count N(t), the gear share, the kill-time cap, the hold at 1 health) and the stage boss pressed by the player.
    // Still marked draft, but PLAYED SINCE 2026-12-09: the game page enters it through web/stage-rules-live.js (user: "새 방식을
    // 켜서 출시까지"). Its numbers are FROZEN (tests/boss-stage.test.cjs BC1-FR1): saved maps are checked against them, so a
    // change in place would mark every running save damaged. The next tuning is revision 8. Every key it shares with
    // revision 6 has 6's value, so the first journey's version 12 maps fight exactly as on 6 (BC1-FR2).
    {id:7, draft:true, date:"2026-12-08", note:"BC1 초안(개정판 6 위, grad 기술 배수 2.8): 끝없는 일반 묶음(N 165→132, 장비 94, 상한 24타, 버팀)과 스테이지 보스(β 0.30; 세기는 목표에서 역산 — 여유 1.2·48초·기술 비 1.5, 측정용 초안값). 그 밖의 값은 개정판 5와 같음", economy:"sword-raising-2026-11-30-guards",
      params:bc1},
    // DF1 (docs/tutorial-guide/plan-defeat.md §5.1, §5.2; user 2026-12-09 "일반 사냥에서도 질 수 있다. 다만 밸런스상 질 일이 없을뿐"):
    // revision 7 with the regular pack lost at 0 health (field.hold 0) and the regular enemies' hit scaled by field.enemyHit
    // (map version 13 regular packs only; the first journey's version 12 maps and every boss read neither key).
    // field.enemyHit .6 is PROVISIONAL (PD 2026-12-09: the floor of its range; fixed only after the planner fixes §8.2 and the PD approves again).
    {id:8, draft:true, date:"2026-12-09", note:"DF1: 개정판 7 위, 일반 묶음 패배(hold 0)와 일반 적 공격 배수 field.enemyHit, 쉼 제거에 맞춘 인장 확률 0.095", economy:"sword-raising-2026-11-30-guards",
      // boss.sealChance .1 → .095 (PD 2026-12-09, plan-defeat.md E4-다): with the rest after a boss win gone, re-challenges come faster and the
      // total seal supply at stage 60 measured 0.103 a minute (cap 0.1). (24 − 4 first-win seals) ÷ 205 repeat wins ≈ 0.098, one 0.005 step under.
      params:{...bc1, "field.hold":0, "field.enemyHit":.6, "boss.sealChance":.095}},
  ]);
  // latest: the newest published revision (what the game admits and shows). newest: the newest of all, a draft included.
  const latest = () => { for (let i = revisions.length - 1; i >= 0; i--) if (!revisions[i].draft) return revisions[i].id; return revisions[revisions.length - 1].id; };
  const newest = () => revisions[revisions.length - 1].id;
  // The balance tool searches a draft's numbers in place (BC1 grid search): a patch over a draft revision, never over a
  // published one. revision() gives the patched set. Nothing under web/ calls tuneDraft — test BC1-FR1. Revision 7 is played by
  // the game page (web/stage-rules-live.js) and must never be patched — tune revision 8 instead.
  const tuned = new Map();
  function tuneDraft(id, patch) {
    const r = revisions.find(r => r.id === id);
    if (!r?.draft) throw Error("Only a draft revision can be tuned");
    if (patch) tuned.set(id, freeze({...r, params:{...r.params, ...patch}})); else tuned.delete(id);
  }
  const revision = id => tuned.get(id) || revisions.find(r => r.id === id) || null;
  // The regular-kill budget is shared by the stage rules and the board's drop preview.
  function stageField(params, tier) {
    const w = Math.min(1, (tier - 1) / (params["ref.rampTier"] - 1));
    const count = params["field.nLate"] + (params["field.nFirst"] - params["field.nLate"]) * (1 - w);
    return {w, count, gearFactor: params["field.gearKills"] / count};
  }
  return {definitions, revisions, latest, newest, revision, tuneDraft, stageField};
})();
if (typeof module !== "undefined") module.exports = MapBalance;
