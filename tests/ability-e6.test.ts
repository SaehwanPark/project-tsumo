import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  applyRonSettlementProtection,
  createInitialSeatAbility,
  createMatch,
  createPrng,
  evaluateDrawSuppression,
  executeBeforeOpeningDeal,
  getDefaultCatalog,
  observeMatch,
  replayMatch,
  requireCharacterPlan,
  stepMatch,
  TOTAL_TILES,
  type MatchConfig,
  type MatchState,
  type NormalDrawContext,
  type SeatIndex,
} from '../src/engine';

function runFullMatch(config: MatchConfig): MatchState {
  let state = createMatch(config);
  let prng = createPrng(9999);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) throw new Error('E6 대국 무한 루프 의심');
    for (let i = 0; i < 4; i += 1) {
      const s = i as SeatIndex;
      const obs = observeMatch(state, s);
      if (obs.legalActions.length > 0) {
        const { action, nextPrng } = chooseCpuAction(obs, prng, { level: 'standard' });
        prng = nextPrng;
        const res = stepMatch(state, s, action);
        expect(res.ok).toBe(true);
        if (res.ok) state = res.state;
        break;
      }
    }
  }
  return state;
}

function makeCtx(overrides: Partial<NormalDrawContext> = {}): NormalDrawContext {
  return {
    isMenzen: true,
    firstDoraIndicator: 0,
    publicDoraIndicators: [0],
    declaredSuit: null,
    remainingCharges: null,
    hand: [],
    meldsCount: 0,
    nonAnkanMeldCount: 0,
    firstRiichiDiscards: null,
    handIndex: 0,
    mode: 'east',
    seatAbility: createInitialSeatAbility('none'),
    ownerWinningWaits: [],
    ...overrides,
  };
}

describe('E6 장 지배·배패 충돌·생존 캐릭터 3명', () => {
  it('C18 시즈노: 후반(동풍 2국 이상)에서 타가 쯔모 능력 효과를 확률적으로 억제한다', () => {
    const shizunoPlan = requireCharacterPlan('c18_shizuno');
    const earlySupp = evaluateDrawSuppression({
      opponentPlans: [shizunoPlan],
      opponentContexts: [makeCtx({ handIndex: 1, mode: 'east' })],
      abilityEnabled: true,
      prng: createPrng(1),
    });
    expect(earlySupp.suppressed).toBe(false);

    let suppressedCount = 0;
    let rng = createPrng(10);
    for (let i = 0; i < 20; i += 1) {
      const res = evaluateDrawSuppression({
        opponentPlans: [shizunoPlan],
        opponentContexts: [makeCtx({ handIndex: 2, mode: 'east' })],
        abilityEnabled: true,
        prng: rng,
      });
      rng = res.nextPrng;
      if (res.suppressed) suppressedCount += 1;
    }
    expect(suppressedCount).toBeGreaterThan(0);
    expect(suppressedCount).toBeLessThan(20);
  });

  it('C28 키라메: 론 방총 보호 시 최소 100점을 남기고 복수 론 수령액도 비례 조정해 총액을 보존한다', () => {
    const kiramePlan = requireCharacterPlan('c28_kirame');
    const single = applyRonSettlementProtection({
      loserPlan: kiramePlan,
      loserScore: 3000,
      abilityEnabled: true,
      baseWinnerPayments: [8000],
    });
    expect(single.totalFromLoser).toBe(2900);
    expect(single.adjustedPayments).toEqual([2900]);

    // 더블 론: 8000 + 4000 = 12000, 키라메 소지점 3100 -> 최대 지급 3000
    const doubleRon = applyRonSettlementProtection({
      loserPlan: kiramePlan,
      loserScore: 3100,
      abilityEnabled: true,
      baseWinnerPayments: [8000, 4000],
    });
    expect(doubleRon.totalFromLoser).toBe(3000);
    expect(doubleRon.adjustedPayments.reduce((a, b) => a + b, 0)).toBe(3000);
  });

  it('C37 아와이: 2명 이상 아와이의 배패 제약이 136장 풀을 깨지 않고 동시에 해결된다', () => {
    const catalog = getDefaultCatalog();
    const awaiPlan = requireCharacterPlan('c37_awai', catalog);
    const yasukoPlan = requireCharacterPlan('c16_yasuko', catalog);

    const dealRes = executeBeforeOpeningDeal({
      plans: [awaiPlan, awaiPlan, yasukoPlan, yasukoPlan],
      abilityEnabled: true,
      scores: [20000, 22000, 29000, 29000],
      ranks: [4, 3, 1, 2],
      hands: [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25],
        [26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38],
        [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51],
      ],
      wall: Array.from({ length: 70 }, (_, i) => 52 + i),
      prng: createPrng(55),
    });

    const combined = [
      ...dealRes.hands[0],
      ...dealRes.hands[1],
      ...dealRes.hands[2],
      ...dealRes.hands[3],
      ...dealRes.nextWall,
    ];
    expect(combined.length).toBe(122);
    expect(new Set(combined).size).toBe(122);
  });

  it('E6 3명 조합(시즈노·키라메·아와이·코로모) 대국이 완주되고 불변식과 리플레이를 지킨다', () => {
    const match = runFullMatch({
      seed: 20261224,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c18_shizuno', 'c28_kirame', 'c37_awai', 'c07_koromo'],
    });

    expect(match.phase.type).toBe('match_result');
    expect(match.seats.reduce((sum, s) => sum + s.score, 0) + match.kyoutaku * 1000).toBe(100000);
    const allIds = [
      ...match.wall,
      ...match.deadWall,
      ...match.seats.flatMap((s) => [
        ...s.hand,
        ...s.melds.flatMap((md) => md.tiles),
        ...s.discards.filter((d) => d.calledBySeat === null).map((d) => d.tileId),
      ]),
    ];
    expect(allIds.length).toBe(TOTAL_TILES);
    expect(new Set(allIds).size).toBe(TOTAL_TILES);

    const replayed = replayMatch(
      { ...match.config, catalogSnapshot: match.catalogSnapshot },
      match.actionLog
    );
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state.phase).toEqual(match.phase);
    }
  });
});
