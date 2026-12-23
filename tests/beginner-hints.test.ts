import { describe, expect, it } from 'vitest';
import {
  analyzeCallActionGuidance,
  analyzeHandGuidance,
  suitAndNumberToKind,
  type SeatObservation,
  type TileId,
} from '../src/engine';

function makeTileIds(kinds: readonly number[]): TileId[] {
  const used = new Map<number, number>();
  return kinds.map((k) => {
    const c = used.get(k) ?? 0;
    used.set(k, c + 1);
    return k * 4 + c;
  });
}

function makeBaseObs(overrides: Partial<SeatObservation> = {}): SeatObservation {
  const emptySeat = (seat: 0 | 1 | 2 | 3, wind: 'east' | 'south' | 'west' | 'north') => ({
    seat,
    wind,
    score: 25000,
    handCount: 13,
    isDealer: seat === 0,
    isRiichi: false,
    isDoubleRiichi: false,
    melds: [],
    discards: [],
    characterId: 'none' as const,
    abilitySummary: '',
    copiedCharacterId: null,
    declaredSuit: null,
    remainingCharges: null,
    awakenedRemainingHands: 0,
    tabooBroken: false,
    counterAttackActive: false,
    postCallBoostActive: false,
    targetingLeader: false,
    teruChainCount: 0,
    takamiSeedCount: 0,
    sealedThisRound: false,
    haiteiReserved: false,
    teamReservationActive: false,
    roundTier: null,
    roundWaveState: null,
    wonLastRound: false,
    sealChargesRemaining: null,
    sealedTargetSeat: null,
    sealedTargetAttempted: false,
    duelTargetSeat: null,
    duelRemainingDraws: 0,
  });

  return {
    mode: 'east',
    abilityEnabled: false,
    firstRiichiSeat: null,
    roundWind: 'east',
    roundNumber: 0,
    honba: 0,
    kyoutaku: 0,
    remainingWallCount: 60,
    doraIndicators: [suitAndNumberToKind('m', 1)], // dora = 2m
    mySeat: 0,
    myHand: [],
    drawnTileId: null,
    seats: [
      emptySeat(0, 'east'),
      emptySeat(1, 'south'),
      emptySeat(2, 'west'),
      emptySeat(3, 'north'),
    ],
    phaseType: 'discard',
    turnSeat: 0,
    discardedTileId: null,
    fromSeat: null,
    legalActions: [],
    furiten: { isFuriten: false, reason: null },
    winningHands: [],
    drawHands: [],
    roundResult: null,
    matchResult: null,
    ...overrides,
  };
}

describe('초보자 가이드 분석 엔진 (beginner-hints)', () => {
  it('텐파이 타패 호버 시 대기패와 남은 매수·역 유무를 정확히 계산한다', () => {
    // 123m 456p 789s 23s + 55z(백) + 9p(버릴 패) -> 9p 버리면 14s 대기 텐파이
    const handKinds = [
      suitAndNumberToKind('m', 1),
      suitAndNumberToKind('m', 2),
      suitAndNumberToKind('m', 3),
      suitAndNumberToKind('p', 4),
      suitAndNumberToKind('p', 5),
      suitAndNumberToKind('p', 6),
      suitAndNumberToKind('s', 7),
      suitAndNumberToKind('s', 8),
      suitAndNumberToKind('s', 9),
      suitAndNumberToKind('s', 2),
      suitAndNumberToKind('s', 3),
      suitAndNumberToKind('z', 5),
      suitAndNumberToKind('z', 5),
      suitAndNumberToKind('p', 9),
    ];
    const hand = makeTileIds(handKinds);
    const discard9p = hand[hand.length - 1]!;
    const obs = makeBaseObs({
      myHand: hand,
      drawnTileId: discard9p,
      legalActions: [
        ...hand.map((tileId) => ({ type: 'discard' as const, tileId, riichi: false })),
        { type: 'discard' as const, tileId: discard9p, riichi: true },
      ],
    });

    const guidance = analyzeHandGuidance(obs, false);
    const guide9p = guidance.discardGuides.get(discard9p);
    expect(guide9p).toBeDefined();
    expect(guide9p?.nextShanten).toBe(0);
    expect(guide9p?.waitDetails.map((w) => w.kind)).toEqual([
      suitAndNumberToKind('s', 1),
      suitAndNumberToKind('s', 4),
    ]);
    expect(guide9p?.totalRemaining).toBe(8);
    expect(guide9p?.isRecommended).toBe(true);
    // 1s wait has no yaku without riichi/tsumo (only 4s could be tanyao? no, 123m & 789s & 백 pair -> no yaku on ron!)
    expect(guide9p?.waitDetails[0]?.ronHasYaku).toBe(false);
    // With riichi assumed, both waits have yaku
    const riichiGuidance = analyzeHandGuidance(obs, true);
    expect(riichiGuidance.discardGuides.get(discard9p)?.waitDetails[0]?.hasYaku).toBe(true);
  });

  it('상대 리치 시 현물·스지·무스지 위험도를 구분한다', () => {
    const m1 = suitAndNumberToKind('m', 1);
    const m4 = suitAndNumberToKind('m', 4);
    const m7 = suitAndNumberToKind('m', 7);
    const hand = makeTileIds([
      m1, m4, m7,
      suitAndNumberToKind('p', 2), suitAndNumberToKind('p', 3), suitAndNumberToKind('p', 4),
      suitAndNumberToKind('s', 2), suitAndNumberToKind('s', 3), suitAndNumberToKind('s', 4),
      suitAndNumberToKind('s', 6), suitAndNumberToKind('s', 7), suitAndNumberToKind('s', 8),
      suitAndNumberToKind('z', 5), suitAndNumberToKind('z', 5),
    ]);

    const base = makeBaseObs({
      myHand: hand,
      legalActions: hand.map((tileId) => ({ type: 'discard', tileId, riichi: false })),
    });
    const seats = [...base.seats] as [
      (typeof base.seats)[0],
      (typeof base.seats)[1],
      (typeof base.seats)[2],
      (typeof base.seats)[3],
    ];
    seats[1] = {
      ...seats[1],
      isRiichi: true,
      discards: [
        { tileId: m4 * 4 + 3, isTsumogiri: false, isRiichi: true, calledBySeat: null },
      ],
    };

    const guidance = analyzeHandGuidance({ ...base, seats }, false);
    expect(guidance.hasRiichiOpponent).toBe(true);
    expect(guidance.discardGuides.get(hand[1]!)?.dangerLevel).toBe('safe'); // 4m 현물
    expect(guidance.discardGuides.get(hand[0]!)?.dangerLevel).toBe('suji'); // 1m (4m 스지)
    expect(guidance.discardGuides.get(hand[3]!)?.dangerLevel).toBe('danger'); // 2p 무스지
  });

  it('울기(치·퐁·넘기기) 상황에 맞는 초보자 안내를 반환한다', () => {
    const hakuKind = suitAndNumberToKind('z', 5);
    const hakuHand = makeTileIds([hakuKind, hakuKind, suitAndNumberToKind('m', 1), suitAndNumberToKind('m', 9)]);
    const obs = makeBaseObs({
      myHand: hakuHand,
      phaseType: 'call_response',
      discardedTileId: hakuKind * 4 + 3,
      fromSeat: 1,
      legalActions: [
        { type: 'pon', tiles: [hakuHand[0]!, hakuHand[1]!] },
        { type: 'pass' },
      ],
    });

    const ponGuide = analyzeCallActionGuidance(obs, obs.legalActions[0]!);
    expect(ponGuide.tone).toBe('positive');
    expect(ponGuide.badge).toBe('역패 확정');

    const chiHand = makeTileIds([
      suitAndNumberToKind('m', 1),
      suitAndNumberToKind('m', 2),
      suitAndNumberToKind('s', 9),
    ]);
    const chiObs = makeBaseObs({
      myHand: chiHand,
      phaseType: 'call_response',
      discardedTileId: suitAndNumberToKind('m', 3) * 4,
      fromSeat: 3,
      legalActions: [
        { type: 'chi', tiles: [chiHand[0]!, chiHand[1]!] },
        { type: 'ron' },
        { type: 'pass' },
      ],
    });

    const chiGuide = analyzeCallActionGuidance(chiObs, chiObs.legalActions[0]!);
    expect(chiGuide.tone).toBe('caution');
    expect(chiGuide.badge).toBe('멘젠 깨짐');

    const passGuide = analyzeCallActionGuidance(chiObs, chiObs.legalActions[2]!);
    expect(passGuide.tone).toBe('caution');
    expect(passGuide.badge).toBe('후리텐 주의');
  });
});
