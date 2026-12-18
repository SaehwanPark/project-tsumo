import { describe, expect, it } from 'vitest';
import { observeMatch, replayMatch, sortTileIds } from '../src/engine';
import { choosePattern, revealTiming } from '../src/win/reveal';
import { winScene } from './win-scene';

describe('화료 확정 전후의 관찰', () => {
  it.each([
    { seed: 102, round: 0, seats: [1] },
    { seed: 105, round: 0, seats: [2] },
    { seed: 110, round: 0, seats: [3] },
    { seed: 101, round: 0, seats: [0] },
    { seed: 100, round: 0, seats: [] },
    { seed: 160, round: 2, seats: [2, 3] },
    { seed: 184, round: 0, seats: [0, 1] },
  ])('$seed 시드에서 확정된 순서와 실물 패만 공개한다', ({ seed, round, seats }) => {
    const { before, after } = winScene(seed, round);
    for (const viewer of [0, 1, 2, 3] as const) {
      expect(observeMatch(before, viewer).winningHands).toEqual([]);
      const obs = observeMatch(after, viewer);
      expect(obs.winningHands.map(w => w.seat)).toEqual(seats);
      for (const w of obs.winningHands) {
        const player = after.seats[w.seat];
        const ids = [...w.concealed, w.winningTileId, ...w.melds.flatMap(m => m.tiles)];
        expect(new Set(ids).size).toBe(ids.length);
        expect(w.concealed.length + w.melds.length * 3).toBe(13);
        expect(sortTileIds(w.method === 'ron' ? w.concealed : [...w.concealed, w.winningTileId]))
          .toEqual(sortTileIds(player.hand));
        expect(w.uraDoraIndicators.length).toBe(player.isRiichi ? after.doraCount : 0);
      }
    }
    const replay = replayMatch(after.config, after.actionLog);
    expect(replay.ok && replay.state).toEqual(after);
  });
});

describe('공개 시계', () => {
  it('왼쪽부터, 동시에, 중앙부터 착지하는 세 패턴을 재현한다', () => {
    expect([0, .45, .9].map(sample => choosePattern(sample))).toEqual(['sweep', 'together', 'outward']);
    expect(revealTiming(14, 'sweep', 1).end).toBe(832);
    expect(revealTiming(14, 'together', 1).landingTimes).toEqual([304]);
    expect(revealTiming(6, 'outward', 1).delays).toEqual([104, 52, 0, 0, 52, 104]);
    expect(revealTiming(5, 'outward', 1).landingTimes).toHaveLength(3);
    expect(revealTiming(2, 'sweep', 2).end).toBe(152);
    expect(revealTiming(14, 'outward', 0)).toMatchObject({ end: 0, landingTimes: [] });
  });
});
