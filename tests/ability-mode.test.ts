import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../src/cpu/cpu';
import {
  createMatch,
  createPrng,
  observeMatch,
  replayMatch,
  stepMatch,
  TOTAL_TILES,
  type MatchConfig,
  type MatchState,
  type SeatIndex,
} from '../src/engine';

function runFullMatchWithCpu(config: MatchConfig): MatchState {
  let state = createMatch(config);
  let prng = createPrng(9999);
  let guard = 0;
  while (state.phase.type !== 'match_result') {
    guard += 1;
    if (guard > 6000) throw new Error('능력전 무한 루프 의심');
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

describe('P5 능력전과 첫 네 캐릭터', () => {
  it('능력이 꺼진 능력전은 일반전과 패 이동 및 정산이 완전히 동일하다', () => {
    const general = runFullMatchWithCpu({
      seed: 5555,
      mode: 'east',
      abilityEnabled: false,
    });
    const abilityOff = runFullMatchWithCpu({
      seed: 5555,
      mode: 'east',
      abilityEnabled: false,
      characters: ['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'],
    });
    const abilityNone = runFullMatchWithCpu({
      seed: 5555,
      mode: 'east',
      abilityEnabled: true,
      characters: ['none', 'none', 'none', 'none'],
    });

    expect(abilityOff.seats.map((s) => s.score)).toEqual(general.seats.map((s) => s.score));
    expect(abilityOff.actionLog).toEqual(general.actionLog);
    expect(abilityNone.seats.map((s) => s.score)).toEqual(general.seats.map((s) => s.score));
    expect(abilityNone.actionLog).toEqual(general.actionLog);
    expect(abilityNone.abilityLogs.length).toBe(0);
  }, 15000);

  it('에이스이 4인(코마키·하루·하츠미·카스미)이 능력전에서 완주하고 불변식을 지킨다', () => {
    const finalState = runFullMatchWithCpu({
      seed: 202612,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'],
    });

    expect(finalState.phase.type).toBe('match_result');
    expect(
      finalState.seats.reduce((sum, s) => sum + s.score, 0) + finalState.kyoutaku * 1000
    ).toBe(100000);
    expect(finalState.abilityLogs.length).toBeGreaterThan(0);

    // 136장 보존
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

    // 리플레이 일치 확인
    const replayed = replayMatch(finalState.config, finalState.actionLog);
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state.phase).toEqual(finalState.phase);
      expect(replayed.state.abilityLogs).toEqual(finalState.abilityLogs);
    }
  });

  it('절일문(카스미)은 첫 3타패 전 한 색을 선언할 수 있고 국 단위로 초기화된다', () => {
    const state = createMatch({
      seed: 100,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c48_kasumi', 'none', 'none', 'none'],
    });
    const obs0 = observeMatch(state, 0);
    expect(obs0.legalActions.some((a) => a.type === 'declare_suit')).toBe(true);

    const declared = stepMatch(state, 0, { type: 'declare_suit', suit: 'm' });
    expect(declared.ok).toBe(true);
    if (declared.ok) {
      const obsAfter = observeMatch(declared.state, 0);
      expect(obsAfter.seats[0].declaredSuit).toBe('m');
      expect(obsAfter.seats[0].remainingCharges).toBe(7);
      expect(obsAfter.legalActions.some((a) => a.type === 'declare_suit')).toBe(false);
    }
  });

  it('좌석별 관찰은 비공개 능력 교환 기록(abilityLogs)을 노출하지 않는다', () => {
    const state = createMatch({
      seed: 202612,
      mode: 'east',
      abilityEnabled: true,
      characters: ['c44_komaki', 'c46_haru', 'c47_hatsumi', 'c48_kasumi'],
    });
    const obs0 = observeMatch(state, 0);
    expect('abilityLogs' in obs0).toBe(false);
    expect('wall' in obs0).toBe(false);
  });
});
