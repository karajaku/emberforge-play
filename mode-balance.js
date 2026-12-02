"use strict";
// UC1 (docs/unified-combat-design.md §1.2): the balance parameters of every mode that fights on the common rules.
// Same rule as web/map-balance.js: a published set is never edited, a change adds a set with the next number, and a
// set marked draft cannot be entered from the game. `unitsFrom` names the map revision whose units the hero uses;
// a map revision that changes the units ships a new set of every mode in the same commit (§1.1). Data only.
const ModeBalance = (() => {
  const freeze = value => {
    if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
  };
  // group: tune (shown), locked (content, with the reason).
  const definitions = freeze({
    hunt: [
      {key:"fight.normalSeconds", group:"tune", unit:"초", meaning:"기준 장비(지도 Ref(60))가 재도전의 일반 몬스터 하나를 잡는 시간", basis:"옛 표의 60단계 체력 ÷ 옛 기준 장비의 초당 피해(UC1-1 §2.3)", range:[3,8]},
      {key:"fight.bossSeconds", group:"tune", unit:"초", meaning:"기준 장비가 우두머리(엄니·무리어미)를 잡는 시간. 다른 둘은 종류 비를 곱한다", basis:"UC1-1 §2.3", range:[5,15]},
      {key:"hit.normalShare", group:"tune", unit:"비율", meaning:"일반 평타 / 기준 장비 체력", basis:"옛 공격 31 × 1.37, 방어 뒤 ÷ 옛 기준 체력", range:[.06,.12]},
      {key:"hit.bossRatio", group:"tune", unit:"배", meaning:"우두머리 평타 / 일반 평타", basis:"지금 값 1.2", range:[1,1.5]},
      {key:"enemy.intervalSeconds", group:"tune", unit:"초", meaning:"적의 공격 간격(우두머리·일반 공통)", basis:"지금 값 2000ms", range:[1.5,3]},
      {key:"ref.tier", group:"locked", unit:"단계", meaning:"식이 정규화하는 지도 기준 장비의 단계", basis:"재도전 조건(60단계 완주)", reason:"재도전은 60단계 하나뿐이다"},
      // PD 2026-12-03: 값 하나에 목표 하나. 평타 비는 한 방의 크기, 체력 비는 싸울 수 있게 되는 자리(전투 시간은 확인 대상).
      {key:"boss.kindRatio", group:"tune", unit:"배", meaning:"우두머리 종류별 체력 비(fight.bossSeconds에 곱한다). 목표: 그 우두머리와 정지 없이 싸울 수 있게 되는 강화 단계를 옮기기 전과 같게", basis:"새 규칙에서 기술과의 맞물림이 달라져 다시 정함(옛 값 1 · 1 · 2.7/1.65 · 2.2/1.65)", range:[.5,3]},
      {key:"boss.kindHit", group:"tune", unit:"배", meaning:"우두머리 종류별 평타 비(hit.bossRatio에 곱한다). 목표: 그 우두머리의 기술 한 방 최댓값을 옮기기 전의 +5%p 안, 60% 넘는 한 방이 늘지 않게", basis:"새 규칙에서 기술과의 맞물림이 달라져 다시 정함", range:[.5,2]},
      {key:"level.refShare", group:"tune", unit:"비율", meaning:"기준 장비(지도 Ref(60))에 얹는 기대 레벨 선택의 몫. 1이면 지도 60단계를 마친 Lv.32의 차례 묶음 전부(묶음 3부터)", basis:"HL1 v5 §5.8.3(지도의 ρ 대신 실제 재도전 플레이어)", range:[.8,1]},
      {key:"hit.skillBasis", group:"locked", unit:"규칙", meaning:"우두머리 기술 세기의 기준. after: 경감 뒤 ‘기술 한 방 / 평타 한 방’의 비가 갑옷 규칙 1의 마지막 공개 묶음(묶음 2)과 같도록 우두머리마다 다시 푼다. 없으면 종류의 세기 그대로", basis:"HL1 v5 §5.8.3 조건부 손잡이(HM1 한 방 최댓값)", reason:"식의 선택이다. 묶음 1·2에는 없다"},
    ],
    ...Object.fromEntries(["tower", "trial", "raid"].map(mode => [mode, [
      {key:"level.refShare", group:"tune", unit:"비율", meaning:"진행 지점의 기대 레벨 L_e(t)의 선택 가운데 기준에 넣는 몫(차례 묶음)", basis:"HL1 v5 §5.8.2(ρ_m = 1)", range:[.8,1]},
      {key:"lift.hpWeight", group:"tune", unit:"지수", meaning:mode === "raid" ? "레이드 골드를 나누는 처치 배수 K(t)의 지수" : "적 체력에 곱하는 처치 배수 K(t)의 지수", basis:"HL1 v5 §5.8.4·§5.8.5", range:[.8,1.2]},
      ...(mode === "raid" ? [] : [{key:"lift.hitWeight", group:"tune", unit:"지수", meaning:"적 공격을 다시 푼 배수(a*/a)의 지수", basis:"HL1 v5 §5.8.4", range:[.8,1.2]}]),
    ]])),
  });
  // UC1-1 관문 1(PD 2026-12-03 두 번째 판단: 평타 비는 한 방의 크기, 체력 비는 싸울 수 있게 되는 자리; docs/uc1/gate1-candidate-s8-192.txt).
  // 기획 손계산의 시작값은 normalSeconds 4.9 · bossSeconds 8.1 · normalShare .09 · bossRatio 1.2, 체력 비 1 · 1 · 2.7/1.65 · 2.2/1.65, 평타 비 모두 1이었다.
  const huntStart = {
    "fight.normalSeconds":6.3, "fight.bossSeconds":8.5, "hit.normalShare":.0855, "hit.bossRatio":1.179, "enemy.intervalSeconds":2,
    "ref.tier":60, "boss.kindRatio":{tusk:.98, alpha:.89, wyrm:2, elder:1.22}, "boss.kindHit":{tusk:1, alpha:1.2, wyrm:.74, elder:1.2},
  };
  const revisions = freeze({
    hunt: [
      // draft: the game refuses a hunt on it (only the balance tool and tests may).
      {mode:"hunt", id:1, draft:true, date:"2026-12-02", note:"UC1-1 관문 1 통과값(미공개 초안, 공개되지 않음)", unitsFrom:2, params:huntStart},
      // UC1-1 출시: 첫 공개 묶음. 초안 1과 같은 값을 가리켜 둘이 어긋날 수 없다.
      {mode:"hunt", id:2, date:"2026-12-03", note:"UC1-1 첫 공개 묶음(지정 우두머리 재도전, 관문 1·2 통과)", unitsFrom:2, params:huntStart},
      // HL1 v5 §5.8.3: the reference gear of map revision 3 with the full pick spread of the retry's player (Lv.32).
      // Gate B adjustment 4 (PD 2026-12-03): fight.bossSeconds 8.5 → 8.25, one step down, so the 16 retry cells' mean win
      // gap (set 3 at Lv.32 against set 2 on the shipped rules) sits inside ±2%p (576 runs a cell: −4.0 → −1.8%p).
      {mode:"hunt", id:3, date:"2026-12-03", note:"HL1 영웅 레벨: 기준 = 지도 개정판 3 Ref(60) + Lv.32 차례 묶음 전부, 우두머리 기술은 경감 뒤 비로", unitsFrom:3, params:{...huntStart, "fight.bossSeconds":8.25, "level.refShare":1, "hit.skillBasis":"after"}},
    ],
    // HL1 v5 §5.8.4·§5.8.5: the fixed ladders priced for the expected level at the player's map progress. mapRevision is
    // the map revision whose reference gear G(t) the ladder compares the two armour rules on.
    // Gate B v5 (HM2·HM3·HM6): w_K 0.9 · w_S 0.9 — at 1 · 1 the expected Lv.45 of progress 100 met 21% of the first
    // success cost (target 25–100%); the shipped economy measured 28%.
    tower: [{mode:"tower", id:1, date:"2026-12-03", note:"HL1 진행 지점 환산 사다리(도전의 탑, 균형 층)", mapRevision:3,
      params:{"level.refShare":1, "lift.hpWeight":.9, "lift.hitWeight":.9}}],
    trial: [{mode:"trial", id:1, date:"2026-12-03", note:"HL1 진행 지점 환산 사다리(시련의 탑)", mapRevision:3,
      params:{"level.refShare":1, "lift.hpWeight":1, "lift.hitWeight":1}}],
    raid: [{mode:"raid", id:1, date:"2026-12-03", note:"HL1 레이드 골드 환산(피해 ÷ K)", mapRevision:3,
      params:{"level.refShare":1, "lift.hpWeight":1}}],
  });
  const latest = mode => revisions[mode].at(-1).id;
  const revision = (mode, id) => revisions[mode]?.find(r => r.id === id) || null;
  return {definitions, revisions, latest, revision};
})();
if (typeof module !== "undefined") module.exports = ModeBalance;
