import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  applyAbilityEventTrigger,
  applyCandidateSwap,
  createInitialSeatAbility,
  createMatch,
  createPrng,
  executeBeforeRinshanDraw,
  observeMatch,
  replayMatch,
  requireCharacterPlan,
  stepMatch,
  TOTAL_TILES,
  type MatchConfig,
  type MatchState,
  type SeatIndex,
} from '../src/engine';

function runFullMatch(config: MatchConfig): MatchState {
  let state = createMatch(config);
  let prng = createPrng(9999);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) throw new Error('E5 대국 무한 루프 의심');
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

describe('E5 영상패·해저·예지 캐릭터 3명', () => {
  it('C01 사키: 타가 깡 시 해당 국 봉인되고, 미봉인 시 영상패 보정이 동작한다', () => {
    const plan = requireCharacterPlan('c01_saki');
    const init = createInitialSeatAbility('c01_saki');

    const activeRinshan = executeBeforeRinshanDraw({
      plan,
      abilityEnabled: true,
      seatAbility: init,
      context: {
        isMenzen: false,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36],
        meldsCount: 1,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: init,
        ownerWinningWaits: [],
      },
      rinshanPool: [108, 112, 116, 120],
      prng: createPrng(17),
    });
    expect(activeRinshan.targeted).toBe(true);

    const sealed = applyAbilityEventTrigger({
      plan,
      abilityEnabled: true,
      seatAbility: init,
      event: 'onOpponentKanConfirmed',
    });
    expect(sealed.sealedThisRound).toBe(true);

    const sealedRinshan = executeBeforeRinshanDraw({
      plan,
      abilityEnabled: true,
      seatAbility: sealed,
      context: {
        isMenzen: false,
        firstDoraIndicator: 0,
        publicDoraIndicators: [0],
        declaredSuit: null,
        remainingCharges: null,
        hand: [0, 4, 8, 12, 16, 20, 24, 28, 32, 36],
        meldsCount: 1,
        nonAnkanMeldCount: 0,
        firstRiichiDiscards: null,
        handIndex: 0,
        seatAbility: sealed,
        ownerWinningWaits: [],
      },
      rinshanPool: [108, 112, 116, 120],
      prng: createPrng(17),
    });
    expect(sealedRinshan.targeted).toBe(false);
  });

  it('C07 코로모: protectedTileIds로 보호된 예약 패는 다른 candidateSwap이 훔치지 않는다', () => {
    const protectedSet = new Set([0, 1]);
    const res = applyCandidateSwap({
      wall: [4, 0, 1, 8, 12],
      targetKinds: new Set([0]),
      protectedTileIds: protectedSet,
      probability: 1,
      extraCandidates: 2,
      prng: createPrng(5),
    });
    expect(res.swapped).toBe(false);
    expect(res.nextWall[0]).toBe(4);
  });

  it('C24 토키: 예지 조회를 반복해도 난수를 소비하지 않으며 동일한 예측을 반환한다', () => {
    const match = createMatch({
      seed: 20261222,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c24_toki', 'none', 'none', 'none'],
    });
    const obsA = observeMatch(match, 0);
    const obsB = observeMatch(match, 0);

    expect(obsA.abilityObservation?.futureDraws).toBeDefined();
    expect(obsA.abilityObservation?.futureDraws?.isConditional).toBe(true);
    expect(obsA.abilityObservation?.futureDraws?.kinds.length).toBe(1);
    expect(obsA.abilityObservation?.futureDraws).toEqual(obsB.abilityObservation?.futureDraws);
  });

  it('E5 3명 전체 대국 완주, 136장·100,000점 보존 및 리플레이 일치를 확인한다', () => {
    const match = runFullMatch({
      seed: 20261223,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c01_saki', 'c07_koromo', 'c24_toki', 'none'],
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
