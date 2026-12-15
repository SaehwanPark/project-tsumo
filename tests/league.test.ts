import { expect, it } from 'vitest';
import { playCpuMatch } from '../src/cpu/headless';
import { replayMatch } from '../src/engine';
import { fixture, roster, scores, standings, tableCount, tier, validScores, type League, type Scores } from '../src/league/league';

const league: League = { entrants: roster, player: 'c20_kuro', seed: 99, mode: 'east', history: [] };
const result: Scores = [[0, 40000], [1, 30000], [2, 20000], [3, 10000]];

it('매 회차 선수 44명을 중복 없이 추첨하고 내 좌석과 대국 길이를 유지한다', () => {
  expect(tableCount).toBe(11);
  for (let round = 0; round < 20; round++) {
    const tables = Array.from({ length: tableCount }, (_, i) => fixture(league, round * tableCount + i));
    expect(tables[0]?.characters[0]).toBe(league.player);
    expect(new Set(tables.flatMap(table => table.characters)).size).toBe(44);
    expect(tables.every(table => table.mode === 'east')).toBe(true);
    expect(tables[0]?.characters).not.toEqual(fixture(league, (round + 1) * tableCount).characters);
  }
});

it('Elo 합계를 보존하고 저장한 순위와 점수에서 LP·전적까지 복원한다', () => {
  const history = Array.from({ length: 11 * 30 }, () => result);
  const season = { ...league, history };
  const { board, games } = standings(season);
  expect(games[0]?.map(row => row.delta)).toEqual([24, 8, -8, -24]);
  expect(games[0]?.map(row => row.change)).toEqual([24, 12, -12, -24]);
  expect(board.reduce((sum, row) => sum + row.mmr, 0)).toBe(47 * 1500);
  expect(board.find(row => row.id === league.player)).toMatchObject({ games: 30, wins: 30 });
  expect(standings(structuredClone(season)).board).toEqual(board);
});

it('티어와 상위 리그의 경계를 표시한다', () => {
  expect([0, 999, 1000, 2799, 2800, 3300, 3800].map(tier)).toEqual([
    '아이언 IV 0 LP', '실버 III 99 LP', '실버 II 0 LP', '다이아몬드 I 99 LP',
    '마스터 0 LP', '그랜드마스터 500 LP', '챌린저 1000 LP',
  ]);
});

it('좌석 중복, 점수 손실, 순위 역전이 있는 결과를 거부한다', () => {
  expect(validScores([[0, 40000], [0, 30000], [2, 20000], [3, 10000]])).toBe(false);
  expect(validScores([[0, 40000], [1, 30000], [2, 20000], [3, 0]])).toBe(false);
  expect(validScores([...result].reverse())).toBe(false);
});

it('CPU 전용 반장전의 실제 행동을 재생하면 같은 정산에 도달한다', () => {
  const config = fixture({ ...league, mode: 'hanchan' }, 1);
  const { state, result } = playCpuMatch(config);
  expect(validScores(scores(result))).toBe(true);
  const replayed = replayMatch(config, state.actionLog);
  expect(replayed.ok && replayed.state.phase).toEqual({ type: 'match_result', result });
}, 20000);
