import { describe, expect, it } from 'vitest';
import { createMatch, observeMatch, replayMatch, sortTileIds, stepMatch } from '../src/engine';
import { choosePattern, revealDraw, revealTiming, settledTable } from '../src/win/reveal';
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
      expect(observeMatch(before, viewer).drawHands).toEqual([]);
      const obs = observeMatch(after, viewer);
      expect(obs.winningHands.map(w => w.seat)).toEqual(seats);
      if (seats.length) expect(obs.drawHands).toEqual([]);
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

  it('황패유국과 구종구패에서 각 관찰자에게 나머지 세 손만 공개하고 다음 국에서 거둔다', () => {
    const start = createMatch({ seed: 895, mode: 'east' });
    const abort = stepMatch(start, 0, { type: 'kyuushu' });
    if (!abort.ok) throw new Error(abort.reason);
    expect(observeMatch(start, 0).drawHands).toEqual([]);
    expect(observeMatch(abort.state, 0).roundResult?.kind).toBe('abortive_draw');
    for (const state of [winScene(100, 2).after, abort.state]) {
      for (const viewer of [0, 1, 2, 3] as const) {
        const obs = observeMatch(state, viewer);
        expect(obs.winningHands).toEqual([]);
        expect(obs.drawHands).toEqual(state.seats.filter(s => s.seat !== viewer).map(s => ({
          seat: s.seat, concealed: sortTileIds(s.hand),
        })));
        for (const hand of obs.drawHands) {
          const reveal = revealDraw(hand, true);
          expect(reveal.timing.end).toBe(200);
          expect(reveal.timing.delays.every(delay => delay === 0)).toBe(true);
          expect(reveal.winningTileId).toBeNull();
        }
        expect(settledTable(obs).reveals.every(r => r.timing.end === 0)).toBe(true);
      }
      const next = stepMatch(state, 0, { type: 'next_round' });
      if (!next.ok) throw new Error(next.reason);
      expect(observeMatch(next.state, 0).drawHands).toEqual([]);
    }
  });

  it('최종 순위로 넘어가도 공개한 마지막 손을 유지한다', () => {
    const { after } = winScene(101, 5);
    const final = stepMatch(after, 0, { type: 'next_round' });
    if (!final.ok) throw new Error(final.reason);
    expect(final.state.phase.type).toBe('match_result');
    const last = settledTable(observeMatch(after, 0));
    expect(last.reveals.length).toBeGreaterThan(0);
    expect(settledTable(observeMatch(final.state, 0))).toEqual(last);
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
