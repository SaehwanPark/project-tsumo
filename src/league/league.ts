import { listPlayableCharacters, createPrng, shuffleArray, type MatchMode, type MatchResult } from '../engine';

export const roster = listPlayableCharacters().map(character => character.id);
export const tableCount = Math.floor(roster.length / 4);

// 순위순으로 원래 좌석과 최종 소지점을 보관해 동점 판정도 유지한다.
export type Scores = readonly (readonly [number, number])[];

export interface LeagueEpoch {
  readonly player: string;
  readonly entrants: readonly string[];
  readonly tableCount: number;
  readonly startRound: number;
  readonly games: readonly Scores[];
}

export interface League {
  readonly player: string;
  readonly entrants: readonly string[];
  readonly seed: number;
  readonly mode: MatchMode;
  readonly history: readonly Scores[];
  readonly archived?: readonly LeagueEpoch[];
}

export function getRoundOffset(league: League): number {
  if (!league.archived || league.archived.length === 0) return 0;
  return league.archived.reduce(
    (max, epoch) => Math.max(max, epoch.startRound + Math.ceil(epoch.games.length / Math.max(1, epoch.tableCount))),
    0
  );
}

export function totalGames(league: League): number {
  const archivedCount = league.archived?.reduce((sum, epoch) => sum + epoch.games.length, 0) ?? 0;
  return archivedCount + league.history.length;
}

function buildFixture(params: {
  readonly seed: number;
  readonly mode: MatchMode;
  readonly player: string;
  readonly entrants: readonly string[];
  readonly tableCount: number;
  readonly round: number;
  readonly table: number;
  readonly matchIndex: number;
}) {
  const { seed, mode, player, entrants, tableCount: tc, round, table, matchIndex } = params;
  const [others] = shuffleArray(
    entrants.filter(id => id !== player),
    createPrng(seed + Math.imul(round, 0x9e3779b9))
  );
  const start = table * 4;
  const [a, b, c, d] = [player, ...others].slice(start, start + 4);
  if (!a || !b || !c || !d) throw new Error('네 명을 편성할 수 없습니다.');
  return {
    seed: (seed ^ Math.imul(matchIndex + 1, 0x85ebca6b)) >>> 0,
    mode,
    abilityEnabled: true,
    characters: [a, b, c, d] as const,
  };
}

export function fixture(league: League, index = league.history.length) {
  const tc = Math.max(1, Math.floor(league.entrants.length / 4));
  const roundOffset = getRoundOffset(league);
  const round = roundOffset + Math.floor(index / tc);
  const table = index % tc;
  return buildFixture({
    seed: league.seed,
    mode: league.mode,
    player: league.player,
    entrants: league.entrants,
    tableCount: tc,
    round,
    table,
    matchIndex: roundOffset * tc + index,
  });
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

function validEpoch(value: unknown): value is LeagueEpoch {
  return typeof value === 'object' && value !== null &&
    'player' in value && typeof value.player === 'string' &&
    'entrants' in value && Array.isArray(value.entrants) && value.entrants.length >= 4 &&
    value.entrants.every(id => typeof id === 'string') &&
    new Set(value.entrants).size === value.entrants.length &&
    'tableCount' in value && typeof value.tableCount === 'number' &&
    Number.isInteger(value.tableCount) && value.tableCount >= 1 &&
    'startRound' in value && typeof value.startRound === 'number' &&
    Number.isInteger(value.startRound) && value.startRound >= 0 &&
    'games' in value && Array.isArray(value.games) && value.games.every(validScores);
}

/**
 * Validates and non-destructively migrates saved leagues across roster updates.
 * Past matches stay anchored to their original entrants and table count, while
 * newly added characters start at the default tier (1500 MMR / 1000 LP).
 */
export function parseAndMigrateLeague(
  raw: unknown,
  currentRoster: readonly string[] = roster
): { readonly league: League; readonly migrated: boolean } {
  if (
    typeof raw !== 'object' || raw === null ||
    !('player' in raw) || typeof raw.player !== 'string' ||
    !('entrants' in raw) || !Array.isArray(raw.entrants) ||
    raw.entrants.length < 4 ||
    !raw.entrants.every((id): id is string => typeof id === 'string') ||
    new Set(raw.entrants).size !== raw.entrants.length ||
    !('seed' in raw) || typeof raw.seed !== 'number' || !Number.isSafeInteger(raw.seed) ||
    !('mode' in raw) || (raw.mode !== 'east' && raw.mode !== 'hanchan') ||
    !('history' in raw) || !Array.isArray(raw.history) || !raw.history.every(validScores)
  ) {
    throw new Error('랭크 기록 오류');
  }

  let archived: LeagueEpoch[] = [];
  if ('archived' in raw && raw.archived !== undefined) {
    if (!Array.isArray(raw.archived) || !raw.archived.every(validEpoch)) {
      throw new Error('랭크 기록 오류');
    }
    archived = [...raw.archived];
  }

  const savedEntrants = raw.entrants;
  const savedPlayer = raw.player;
  const rosterSet = new Set(currentRoster);
  const matchesCurrentRoster =
    savedEntrants.length === currentRoster.length &&
    savedEntrants.every(id => rosterSet.has(id)) &&
    rosterSet.has(savedPlayer);

  if (matchesCurrentRoster) {
    return {
      league: {
        player: savedPlayer,
        entrants: savedEntrants,
        seed: raw.seed,
        mode: raw.mode,
        history: raw.history,
        ...(archived.length > 0 ? { archived } : {}),
      },
      migrated: false,
    };
  }

  const prevTc = Math.max(1, Math.floor(savedEntrants.length / 4));
  const prevOffset = archived.reduce(
    (max, epoch) => Math.max(max, epoch.startRound + Math.ceil(epoch.games.length / Math.max(1, epoch.tableCount))),
    0
  );
  if (raw.history.length > 0) {
    archived.push({
      player: savedPlayer,
      entrants: savedEntrants,
      tableCount: prevTc,
      startRound: prevOffset,
      games: raw.history,
    });
  }
  const nextPlayer = rosterSet.has(savedPlayer)
    ? savedPlayer
    : (rosterSet.has('c01_saki') ? 'c01_saki' : currentRoster[0]!);

  return {
    league: {
      player: nextPlayer,
      entrants: [...currentRoster],
      seed: raw.seed,
      mode: raw.mode,
      history: [],
      ...(archived.length > 0 ? { archived } : {}),
    },
    migrated: true,
  };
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

export interface GameStandingRow {
  readonly id: string;
  readonly mmr: number;
  readonly lp: number;
  readonly games: number;
  readonly wins: number;
  readonly delta: number;
  readonly change: number;
  readonly score: number | undefined;
}

export interface GameMeta {
  readonly round: number;
  readonly table: number;
  readonly isMine: boolean;
}

function applyMatchScores(
  players: Map<string, ReturnType<typeof entrant>>,
  characters: readonly string[],
  result: Scores,
  allowLegacyIds: boolean
): GameStandingRow[] {
  const before = result.map(([seat]) => {
    const id = characters[seat] ?? '';
    let player = players.get(id);
    if (!player) {
      if (!allowLegacyIds) throw new Error('등록되지 않은 선수입니다.');
      // Preserve Elo transfer math for removed legacy characters during replay.
      player = entrant(id);
      players.set(id, player);
    }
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
}

export function standings(league: League) {
  const players = new Map(league.entrants.map(id => [id, entrant(id)]));
  const activeSet = new Set(league.entrants);
  const games: GameStandingRow[][] = [];
  const gameMeta: GameMeta[] = [];

  for (const epoch of league.archived ?? []) {
    const tc = Math.max(1, epoch.tableCount);
    epoch.games.forEach((result, i) => {
      const round = epoch.startRound + Math.floor(i / tc);
      const table = i % tc;
      const { characters } = buildFixture({
        seed: league.seed,
        mode: league.mode,
        player: epoch.player,
        entrants: epoch.entrants,
        tableCount: tc,
        round,
        table,
        matchIndex: round * tc + table,
      });
      games.push(applyMatchScores(players, characters, result, true));
      gameMeta.push({ round: round + 1, table, isMine: table === 0 });
    });
  }

  const tc = Math.max(1, Math.floor(league.entrants.length / 4));
  const roundOffset = getRoundOffset(league);
  league.history.forEach((result, index) => {
    const { characters } = fixture(league, index);
    games.push(applyMatchScores(players, characters, result, false));
    gameMeta.push({
      round: roundOffset + Math.floor(index / tc) + 1,
      table: index % tc,
      isMine: index % tc === 0,
    });
  });

  const board = [...players.values()]
    .filter(player => activeSet.has(player.id))
    .sort((a, b) => b.lp - a.lp || b.mmr - a.mmr);
  return { games, gameMeta, board };
}
