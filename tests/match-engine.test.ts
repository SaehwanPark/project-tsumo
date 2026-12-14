import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createMatch,
  getLegalActions,
  observeMatch,
  replayMatch,
  stepMatch,
  TOTAL_TILES,
  type MatchState,
  type PlayerAction,
  type SeatIndex,
} from '../src/engine';

function collectAllOwnedTileIds(state: MatchState): number[] {
  const ids: number[] = [...state.wall, ...state.deadWall];
  for (const s of state.seats) {
    ids.push(...s.hand);
    for (const m of s.melds) {
      ids.push(...m.tiles);
    }
    for (const d of s.discards) {
      // 부로로 가져간 패는 meld.tiles에 있으므로 중복 집계하지 않는다
      if (d.calledBySeat === null) {
        ids.push(d.tileId);
      }
    }
  }
  return ids;
}

function assertInvariants(state: MatchState): void {
  const ids = collectAllOwnedTileIds(state);
  expect(ids.length).toBe(TOTAL_TILES);
  expect(new Set(ids).size).toBe(TOTAL_TILES);

  const totalPoints =
    state.seats.reduce((sum, s) => sum + s.score, 0) + state.kyoutaku * 1000;
  expect(totalPoints).toBe(100000);
}

function pickSimpleLegalAction(actions: readonly PlayerAction[]): PlayerAction {
  const tsumo = actions.find((a) => a.type === 'tsumo');
  if (tsumo) return tsumo;
  const ron = actions.find((a) => a.type === 'ron');
  if (ron) return ron;
  const pass = actions.find((a) => a.type === 'pass');
  if (pass) return pass;
  const next = actions.find((a) => a.type === 'next_round');
  if (next) return next;
  const discard = actions.find((a) => a.type === 'discard' && !a.riichi);
  if (discard) return discard;
  return actions[0]!;
}

function runHeadlessMatch(seed: number, mode: 'east' | 'hanchan' = 'east'): MatchState {
  let state = createMatch({ seed, mode });
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    assertInvariants(state);
    guard += 1;
    if (guard > 4000) {
      throw new Error(`무한 루프 의심: seed=${seed}`);
    }

    let acted = false;
    for (let i = 0; i < 4; i += 1) {
      const seat = i as SeatIndex;
      const legal = getLegalActions(state, seat);
      if (legal.length > 0) {
        const action = pickSimpleLegalAction(legal);
        const res = stepMatch(state, seat, action);
        expect(res.ok).toBe(true);
        if (res.ok) {
          state = res.state;
        }
        acted = true;
        break;
      }
    }
    expect(acted).toBe(true);
  }
  assertInvariants(state);
  return state;
}

describe('P2 대국 진행 엔진과 불변식', () => {
  it('동풍전 한 판을 처음부터 끝까지 진행하고 동일한 행동 기록으로 재현한다', () => {
    const finalState = runHeadlessMatch(20261213, 'east');
    expect(finalState.phase.type).toBe('match_result');
    if (finalState.phase.type === 'match_result') {
      const sumFinalPoints = finalState.phase.result.rankings.reduce(
        (sum, r) => sum + r.finalPoints,
        0
      );
      expect(Math.round(sumFinalPoints * 10) / 10).toBe(0);
    }

    // 동일 행동 로그로 재현 검증
    const replayed = replayMatch(finalState.config, finalState.actionLog);
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state.seats.map((s) => s.score)).toEqual(
        finalState.seats.map((s) => s.score)
      );
      expect(replayed.state.phase).toEqual(finalState.phase);
    }
  });

  it('잘못된 행동을 거부하며 상태와 난수를 변경하지 않는다', () => {
    const state = createMatch({ seed: 42, mode: 'east' });
    const res = stepMatch(state, 1, { type: 'discard', tileId: 0, riichi: false });
    expect(res.ok).toBe(false);
    // 원본 상태 불변 확인
    expect(state.turnCount).toBe(0);
    expect(state.actionLog.length).toBe(0);
  });

  it('좌석별 관찰(SeatObservation)은 비공개 정보(타가 손패·패산) 변화에 영향을 받지 않는다', () => {
    const state = createMatch({ seed: 99, mode: 'east' });
    const obs0Before = observeMatch(state, 0);

    // 좌석 1의 손패 순서를 바꾸거나 비공개 패산을 뒤섞어도 좌석 0의 관찰은 동일
    const mutated: MatchState = {
      ...state,
      seats: [
        state.seats[0],
        { ...state.seats[1], hand: [...state.seats[1].hand].reverse() },
        state.seats[2],
        state.seats[3],
      ],
      wall: [...state.wall].reverse(),
    };
    const obs0After = observeMatch(mutated, 0);
    expect(obs0After).toEqual(obs0Before);
  });

  it('fast-check 속성 검증: 임의 시드에서도 136장·100,000점 보존과 완주가 성립한다', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), (seed) => {
        const finalState = runHeadlessMatch(seed, 'east');
        expect(finalState.phase.type).toBe('match_result');
      }),
      { numRuns: 10 }
    );
  });
});
