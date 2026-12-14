import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  createMatch,
  createPrng,
  observeMatch,
  replayMatch,
  stepMatch,
  tileIdToKind,
  type SeatIndex,
} from '../src/engine';

describe('P4 반장전·CPU 수비·복기 검증', () => {
  it('표준 CPU 4명으로 반장전 한 판을 완주하고 패보 재현이 일치한다', () => {
    let state = createMatch({ seed: 77777, mode: 'hanchan' });
    let prng = createPrng(88888);
    let steps = 0;

    while (state.phase.type !== 'match_result') {
      steps += 1;
      if (steps > 8000) throw new Error('반장전 무한 루프 의심');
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

    expect(state.phase.type).toBe('match_result');
    if (state.phase.type === 'match_result') {
      if (state.phase.result.reason !== 'tobi') {
        expect(state.roundHistory.length).toBeGreaterThanOrEqual(8);
      }
    }
    expect(
      state.seats.reduce((sum, s) => sum + s.score, 0) + state.kyoutaku * 1000
    ).toBe(100000);

    const replayed = replayMatch(state.config, state.actionLog);
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state.phase).toEqual(state.phase);
    }
  });

  it('수비형/표준 CPU는 타가 리치 시 2샨텐 이상이면 현물을 우선 버린다', () => {
    const state = createMatch({ seed: 123, mode: 'east' });
    const obs = observeMatch(state, 0);
    // 좌석 1이 리치 상태이고, 좌석 0의 첫 번째 손패와 같은 종류를 버린 상황 시뮬레이션
    const safeTileId = obs.myHand[0]!;
    const safeKind = tileIdToKind(safeTileId);
    const modifiedObs = {
      ...obs,
      seats: [
        obs.seats[0],
        {
          ...obs.seats[1],
          isRiichi: true,
          discards: [{ tileId: safeKind * 4 + 3, isTsumogiri: false, isRiichi: true, calledBySeat: null }],
        },
        obs.seats[2],
        obs.seats[3],
      ] as typeof obs.seats,
    };
    const { action } = chooseCpuAction(modifiedObs, createPrng(1), {
      level: 'standard',
      style: 'defensive',
    });
    expect(action.type).toBe('discard');
    if (action.type === 'discard') {
      expect(tileIdToKind(action.tileId)).toBe(safeKind);
    }
  });
});
