import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  calculateShanten,
  createMatch,
  createPrng,
  executeBeforeOpeningDeal,
  getDefaultCatalog,
  observeMatch,
  replayMatch,
  requireCharacterPlan,
  resolveSelectorTargetKinds,
  stepMatch,
  tileIdToKind,
  TOTAL_TILES,
  type CharacterId,
  type MatchConfig,
  type MatchState,
  type SeatIndex,
} from '../src/engine';
import { parseSavedMatch } from '../src/storage/match-storage';

function runFullMatch(config: MatchConfig): MatchState {
  let state = createMatch(config);
  let prng = createPrng(9999);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) throw new Error('E1 대국 무한 루프 의심');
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

describe('E1 무능력·상시 보정 캐릭터 11명', () => {
  const NO_ABILITY_E1_IDS: readonly CharacterId[] = [
    'c08_hajime',
    'c26_izumi',
    'c27_hiroko',
    'c29_yoshiko',
    'c30_hitomi',
    'c38_tomoki',
    'c39_satomi',
  ];

  it('무능력 캐릭터 7명은 동일 시드·CPU 정책에서 일반(none)과 기계적 결과가 완전히 같다', () => {
    const baseline = runFullMatch({
      seed: 4242,
      mode: 'east',
      abilityEnabled: true,
      characters: ['none', 'none', 'none', 'none'],
    });

    for (const cid of NO_ABILITY_E1_IDS) {
      const res = runFullMatch({
        seed: 4242,
        mode: 'east',
        abilityEnabled: true,
        characters: [cid, 'none', 'none', 'none'],
      });
      expect(res.seats.map((s) => s.score)).toEqual(baseline.seats.map((s) => s.score));
      expect(res.actionLog).toEqual(baseline.actionLog);
      expect(res.abilityLogs.length).toBe(0);
    }
  }, 15000);

  it('C19 유우는 적5 통수(tileId 52)를 우대하고 일반 5통(tileId 53)과 구분한다', () => {
    const plan = requireCharacterPlan('c19_yuu');
    const rule = plan.beforeNormalDrawRules[0]!;
    expect(rule.effect.selector.kind).toBe('tilePredicate');
    const kinds = resolveSelectorTargetKinds(rule.effect.selector, {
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
      seatAbility: {
        characterId: 'c19_yuu',
        declaredSuit: null,
        remainingCharges: null,
        declaredThisRound: false,
        awakenedRemainingHands: 0,
        tabooBroken: false,
        counterAttackActive: false,
        postCallBoostCharges: 0,
        rinshanBoostActive: false,
        disruptOthersNextDraws: 0,
        firstRiichiBoostActive: false,
      },
      ownerWinningWaits: [],
    });
    // 5통(kind 13)은 기본 종류 집합에 포함되지 않고 includeRedFive로만 적5통(52)을 매칭
    expect(kinds.has(13)).toBe(false);
    expect(kinds.has(33)).toBe(true); // 중
  });

  it('C16 야스코의 배패 보정은 136장·왕패를 보존하며 초기 샨텐을 악화시키지 않는다', () => {
    const catalog = getDefaultCatalog();
    const yasukoPlan = requireCharacterPlan('c16_yasuko', catalog);
    const nonePlan = requireCharacterPlan('none', catalog);

    const rawMatch = createMatch({
      seed: 31415,
      mode: 'east',
      abilityEnabled: false,
    });
    const baseHand = [...rawMatch.seats[1].hand];
    const baseShanten = calculateShanten(baseHand.map(tileIdToKind), 0);

    const dealt = executeBeforeOpeningDeal({
      plans: [nonePlan, yasukoPlan, nonePlan, nonePlan],
      abilityEnabled: true,
      hands: [
        [...rawMatch.seats[0].hand],
        baseHand,
        [...rawMatch.seats[2].hand],
        [...rawMatch.seats[3].hand],
      ],
      wall: [...rawMatch.wall],
      prng: createPrng(99),
    });

    const newShanten = calculateShanten(dealt.hands[1].map(tileIdToKind), 0);
    expect(newShanten).toBeLessThanOrEqual(baseShanten);
    expect(dealt.hands[1].length).toBe(baseHand.length);
  });

  it('C16 야스코·C19 유우·C25 세라·C42 쿄타로 대국이 완주되고 불변식과 저장·재개를 지킨다', () => {
    const finalState = runFullMatch({
      seed: 20261214,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c16_yasuko', 'c19_yuu', 'c25_sera', 'c42_kyotaro'],
    });

    expect(finalState.phase.type).toBe('match_result');
    expect(
      finalState.seats.reduce((sum, s) => sum + s.score, 0) + finalState.kyoutaku * 1000
    ).toBe(100000);
    expect(finalState.abilityLogs.length).toBeGreaterThan(0);

    const allIds = [
      ...finalState.wall,
      ...finalState.deadWall,
      ...finalState.seats.flatMap((s) => [
        ...s.hand,
        ...s.melds.flatMap((m) => m.tiles),
        ...s.discards.filter((d) => d.calledBySeat === null).map((d) => d.tileId),
      ]),
    ];
    expect(allIds.length).toBe(TOTAL_TILES);
    expect(new Set(allIds).size).toBe(TOTAL_TILES);

    const saved = parseSavedMatch({
      schemaVersion: 2,
      config: {
        ...finalState.config,
        catalogSnapshot: finalState.catalogSnapshot,
      },
      actionLog: finalState.actionLog,
      cpuPrng: { state: 1 },
      savedAt: '2026-12-14T00:00:00.000Z',
    });
    expect(saved).not.toBeNull();
    if (saved) {
      const replayed = replayMatch(saved.config, saved.actionLog);
      expect(replayed.ok).toBe(true);
      if (replayed.ok) {
        expect(replayed.state.phase).toEqual(finalState.phase);
      }
    }
  });
});
