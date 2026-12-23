import { expect, it } from 'vitest';
import { playCpuMatch } from '../src/cpu/headless';
import { replayMatch } from '../src/engine';
import { fixture, parseAndMigrateLeague, roster, scores, standings, tableCount, tier, validScores, type League, type Scores } from '../src/league/league';

const league: League = { entrants: roster, player: 'c20_kuro', seed: 99, mode: 'east', history: [] };
const result: Scores = [[0, 40000], [1, 30000], [2, 20000], [3, 10000]];

it('매 회차 선수들을 중복 없이 추첨하고 내 좌석과 대국 길이를 유지한다', () => {
  const expectedCount = tableCount * 4;
  expect(tableCount).toBe(Math.floor(roster.length / 4));
  for (let round = 0; round < 20; round++) {
    const tables = Array.from({ length: tableCount }, (_, i) => fixture(league, round * tableCount + i));
    expect(tables[0]?.characters[0]).toBe(league.player);
    expect(new Set(tables.flatMap(table => table.characters)).size).toBe(expectedCount);
    expect(tables.every(table => table.mode === 'east')).toBe(true);
    expect(tables[0]?.characters).not.toEqual(fixture(league, (round + 1) * tableCount).characters);
  }
});

it('Elo 합계를 보존하고 저장한 순위와 점수에서 LP·전적까지 복원한다', () => {
  const history = Array.from({ length: tableCount * 30 }, () => result);
  const season = { ...league, history };
  const { board, games } = standings(season);
  expect(games[0]?.map(row => row.delta)).toEqual([24, 8, -8, -24]);
  expect(games[0]?.map(row => row.change)).toEqual([24, 12, -12, -24]);
  expect(board.reduce((sum, row) => sum + row.mmr, 0)).toBe(roster.length * 1500);
  expect(board.find(row => row.id === league.player)).toMatchObject({ games: 30, wins: 30 });
  expect(standings(structuredClone(season)).board).toEqual(board);
});

it('구 47명 리그를 리셋 없이 마이그레이션하고 신규 캐릭터를 기본 티어로 편입한다', () => {
  const legacy47 = [
    ...roster.filter(id => !id.startsWith('c44_') && !id.startsWith('c45_') && !id.startsWith('c46_') && !id.startsWith('c47_') && !id.startsWith('c48_') && !id.startsWith('c49_') && !id.startsWith('c50_') && !id.startsWith('c51_') && !id.startsWith('c52_') && !id.startsWith('c53_') && !id.startsWith('c54_') && !id.startsWith('c55_') && !id.startsWith('c56_') && !id.startsWith('c57_') && !id.startsWith('c58_')),
    'collector', 'painter', 'twins', 'sentinel',
  ];
  expect(legacy47).toHaveLength(47);
  const legacyLeague: League = {
    player: 'c20_kuro',
    entrants: legacy47,
    seed: 77,
    mode: 'east',
    history: Array.from({ length: 11 * 2 }, () => result),
  };
  const before = standings(legacyLeague);
  const kuroBefore = before.board.find(row => row.id === 'c20_kuro')!;
  expect(kuroBefore.games).toBe(2);

  const { league: migrated, migrated: changed } = parseAndMigrateLeague(legacyLeague, roster);
  expect(changed).toBe(true);
  expect(migrated.entrants).toEqual(roster);
  expect(migrated.player).toBe('c20_kuro');
  expect(migrated.archived).toHaveLength(1);
  expect(fixture(migrated, 0).seed).not.toBe(fixture(legacyLeague, 0).seed);

  const after = standings(migrated);
  expect(after.board).toHaveLength(roster.length);
  expect(after.board.find(row => row.id === 'c20_kuro')).toEqual(kuroBefore);
  for (const removed of ['collector', 'painter', 'twins', 'sentinel']) {
    expect(after.board.find(row => row.id === removed)).toBeUndefined();
  }
  const komaki = after.board.find(row => row.id === 'c44_komaki')!;
  expect(komaki).toEqual({ id: 'c44_komaki', mmr: 1500, lp: 1000, games: 0, wins: 0 });
  expect(tier(komaki.lp)).toBe('실버 II 0 LP');
});

it('구 리그의 플레이어가 제거된 4인 중 한 명이면 유효한 선수로 전환하며 기록을 보존한다', () => {
  const legacy47 = [
    ...roster.filter(id => !id.startsWith('c44_') && !id.startsWith('c45_') && !id.startsWith('c46_') && !id.startsWith('c47_') && !id.startsWith('c48_') && !id.startsWith('c49_') && !id.startsWith('c50_') && !id.startsWith('c51_') && !id.startsWith('c52_') && !id.startsWith('c53_') && !id.startsWith('c54_') && !id.startsWith('c55_') && !id.startsWith('c56_') && !id.startsWith('c57_') && !id.startsWith('c58_')),
    'collector', 'painter', 'twins', 'sentinel',
  ];
  const { league: migrated, migrated: changed } = parseAndMigrateLeague(
    { player: 'collector', entrants: legacy47, seed: 12, mode: 'east', history: [result] },
    roster
  );
  expect(changed).toBe(true);
  expect(roster).toContain(migrated.player);
  expect(standings(migrated).games).toHaveLength(1);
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
