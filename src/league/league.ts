import { listPlayableCharacters, createPrng, shuffleArray, type MatchMode, type MatchResult } from '../engine';

export const roster = listPlayableCharacters().map(character => character.id);
export const tableCount = Math.floor(roster.length / 4);

// 순위순으로 원래 좌석과 최종 소지점을 보관해 동점 판정도 유지한다.
export type Scores = readonly (readonly [number, number])[];
export interface League {
  readonly player: string;
  readonly entrants: readonly string[];
  readonly seed: number;
  readonly mode: MatchMode;
  readonly history: readonly Scores[];
}

export function fixture(league: League, index = league.history.length) {
  const round = Math.floor(index / tableCount);
  const table = index % tableCount;
  const [others] = shuffleArray(league.entrants.filter(id => id !== league.player),
    createPrng(league.seed + Math.imul(round, 0x9e3779b9)));
  const start = table * 4;
  const [a, b, c, d] = [league.player, ...others].slice(start, start + 4);
  if (!a || !b || !c || !d) throw new Error('네 명을 편성할 수 없습니다.');
  return {
    seed: (league.seed ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0,
    mode: league.mode,
    abilityEnabled: true,
    characters: [a, b, c, d] as const,
  };
}

export function scores(result: MatchResult): Scores {
  return result.rankings.map(row => [row.seat, row.rawScore]);
}

export function validScores(value: unknown): value is Scores {
  return Array.isArray(value) && value.length === 4 &&
    value.every(pair => Array.isArray(pair) && pair.length === 2 &&
      [0, 1, 2, 3].includes(pair[0]) && Number.isSafeInteger(pair[1])) &&
    new Set(value.map(pair => pair[0])).size === 4 &&
    value.reduce((sum, pair) => sum + pair[1], 0) === 100000 &&
    value.every((pair, i) => !i || pair[1] <= value[i - 1][1]);
}

export function tier(lp: number) {
  const tiers = ['아이언', '브론즈', '실버', '골드', '플래티넘', '에메랄드', '다이아몬드'];
  const division = ['IV', 'III', 'II', 'I'][Math.floor(lp / 100) % 4];
  const name = lp >= 3800 ? '챌린저' : lp >= 3300 ? '그랜드마스터' : '마스터';
  return lp >= 2800 ? `${name} ${lp - 2800} LP` :
    `${tiers[Math.floor(lp / 400)]} ${division} ${lp % 100} LP`;
}

function entrant(id: string) {
  return { id, mmr: 1500, lp: 1000, games: 0, wins: 0 };
}

export function standings(league: League) {
  const players = new Map(league.entrants.map(id => [id, entrant(id)]));
  const games = league.history.map((result, index) => {
    const { characters } = fixture(league, index);
    const before = result.map(([seat]) => {
      const player = players.get(characters[seat] ?? '');
      if (!player) throw new Error('등록되지 않은 선수입니다.');
      return player;
    });
    return before.map((player, rank) => {
      // 여섯 쌍마다 같은 정수 점수를 주고받아 MMR 총합을 보존한다.
      const delta = before.reduce((sum, other, j) => {
        if (j === rank) return sum;
        const gap = (rank < j ? player.mmr - other.mmr : other.mmr - player.mmr);
        const transfer = Math.round(16 / (1 + 10 ** (gap / 400)));
        return sum + (rank < j ? transfer : -transfer);
      }, 0);
      const correction = Math.max(-8, Math.min(8, Math.round((player.mmr - 1500 - (player.lp - 1000) / 2) / 20)));
      const base = [24, 12, -12, -24][rank] ?? 0;
      const lp = Math.max(0, player.lp + base + correction);
      const updated = { id: player.id, mmr: player.mmr + delta, lp,
        games: player.games + 1, wins: player.wins + Number(rank === 0) };
      players.set(player.id, updated);
      return { ...updated, delta, change: lp - player.lp, score: result[rank]?.[1] };
    });
  });
  return { games, board: [...players.values()].sort((a, b) => b.lp - a.lp || b.mmr - a.mmr) };
}
