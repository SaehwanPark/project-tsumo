import { getDefaultCatalog } from './abilities';
import { createMatch, replayMatch, stepMatch } from './match-engine';
import type {
  MatchEvent,
  MatchMode,
  MatchState,
  PlayerAction,
  RecordedAction,
  TeamReservationKey,
} from './match-types';
import type { CharacterId } from './abilities/types';
import type { SeatIndex, Wind } from './types';

export interface TeamDefinition {
  readonly name: string;
  readonly roster: readonly CharacterId[];
}

export interface TeamRelayConfig {
  readonly seed: number;
  readonly legMode: MatchMode;
  readonly abilityEnabled: boolean;
  readonly startingTeamScore: number;
  readonly teams: readonly [TeamDefinition, TeamDefinition, TeamDefinition, TeamDefinition];
}

export interface TeamRelayReservation {
  readonly teamIndex: SeatIndex;
  readonly targetLegIndex: number;
  readonly producerCharacterId: CharacterId;
  readonly targetCharacterId: CharacterId;
  readonly roundWind: Wind;
  readonly roundNumber: number;
  readonly honba: number;
  readonly consumed: boolean;
}

export interface TeamRelayLegSummary {
  readonly legIndex: number;
  readonly characters: readonly [CharacterId, CharacterId, CharacterId, CharacterId];
  readonly seatDeltas: readonly [number, number, number, number];
  readonly actionLog: readonly RecordedAction[];
}

export interface TeamRelayState {
  readonly config: TeamRelayConfig;
  readonly currentLegIndex: number;
  readonly teamScores: readonly [number, number, number, number];
  readonly reservations: readonly TeamRelayReservation[];
  readonly legHistory: readonly TeamRelayLegSummary[];
  readonly currentMatch: MatchState | null;
  readonly finished: boolean;
}

function buildLegMatch(
  config: TeamRelayConfig,
  legIndex: number,
  reservations: readonly TeamRelayReservation[]
): MatchState {
  const chars: [CharacterId, CharacterId, CharacterId, CharacterId] = [
    config.teams[0].roster[legIndex]!,
    config.teams[1].roster[legIndex]!,
    config.teams[2].roster[legIndex]!,
    config.teams[3].roster[legIndex]!,
  ];
  const legReservations: TeamReservationKey[] = [];
  for (const r of reservations) {
    if (
      !r.consumed &&
      r.targetLegIndex === legIndex &&
      chars[r.teamIndex] === r.targetCharacterId
    ) {
      legReservations.push({
        seat: r.teamIndex,
        roundWind: r.roundWind,
        roundNumber: r.roundNumber,
        honba: r.honba,
      });
    }
  }
  return createMatch({
    seed: (config.seed + legIndex * 7919) >>> 0,
    mode: config.legMode,
    abilityEnabled: config.abilityEnabled,
    characters: chars,
    catalogSnapshot: getDefaultCatalog().rawCatalog,
    ...(legReservations.length > 0 ? { teamReservations: legReservations } : {}),
  });
}

export function createTeamRelay(config: TeamRelayConfig): TeamRelayState {
  const rosterLen = config.teams[0].roster.length;
  if (rosterLen < 2 || config.teams.some((t) => t.roster.length !== rosterLen)) {
    throw new Error('단체전 릴레이는 4팀 모두 동일한 2명 이상의 선수 로스터가 필요합니다.');
  }
  const s = config.startingTeamScore;
  return {
    config,
    currentLegIndex: 0,
    teamScores: [s, s, s, s],
    reservations: [],
    legHistory: [],
    currentMatch: buildLegMatch(config, 0, []),
    finished: false,
  };
}

function extractMairuReservationsFromLeg(
  config: TeamRelayConfig,
  legIndex: number,
  finishedMatch: MatchState
): TeamRelayReservation[] {
  const nextLegIndex = legIndex + 1;
  if (nextLegIndex >= config.teams[0].roster.length) return [];

  const created: TeamRelayReservation[] = [];
  const seenKeys = new Set<string>();

  for (const teamIdx of [0, 1, 2, 3] as const) {
    const producer = config.teams[teamIdx].roster[legIndex];
    const nextPlayer = config.teams[teamIdx].roster[nextLegIndex];
    if (producer !== 'c31_mairu' || nextPlayer !== 'c32_himeko') {
      continue;
    }
    for (const rec of finishedMatch.roundHistory) {
      const wonByMairu =
        (rec.result.kind === 'tsumo' && rec.result.winnerSeat === teamIdx) ||
        (rec.result.kind === 'ron' && rec.result.winners.some((w) => w.seat === teamIdx));
      if (!wonByMairu) continue;
      const key = `${teamIdx}:${rec.roundWind}:${rec.roundNumber}:${rec.honba}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      created.push({
        teamIndex: teamIdx,
        targetLegIndex: nextLegIndex,
        producerCharacterId: 'c31_mairu',
        targetCharacterId: 'c32_himeko',
        roundWind: rec.roundWind,
        roundNumber: rec.roundNumber,
        honba: rec.honba,
        consumed: false,
      });
    }
  }
  return created;
}

export function stepTeamRelay(
  relay: TeamRelayState,
  seat: SeatIndex,
  action: PlayerAction
):
  | { readonly ok: true; readonly state: TeamRelayState; readonly events: readonly MatchEvent[] }
  | { readonly ok: false; readonly reason: string } {
  if (relay.finished || relay.currentMatch === null) {
    return { ok: false, reason: '이미 종료된 단체전 릴레이입니다.' };
  }
  const res = stepMatch(relay.currentMatch, seat, action);
  if (!res.ok) return res;

  if (res.state.phase.type !== 'match_result') {
    return {
      ok: true,
      state: { ...relay, currentMatch: res.state },
      events: res.events,
    };
  }

  // Leg finished: settle team scores and record Mairu -> Himeko reservations
  const matchRes = res.state.phase.result;
  const rawBySeat = (s: SeatIndex): number =>
    matchRes.rankings.find((r) => r.seat === s)?.rawScore ?? res.state.seats[s].score;
  const seatDeltas: [number, number, number, number] = [
    rawBySeat(0) - 25000,
    rawBySeat(1) - 25000,
    rawBySeat(2) - 25000,
    rawBySeat(3) - 25000,
  ];
  const nextTeamScores: [number, number, number, number] = [
    relay.teamScores[0] + seatDeltas[0],
    relay.teamScores[1] + seatDeltas[1],
    relay.teamScores[2] + seatDeltas[2],
    relay.teamScores[3] + seatDeltas[3],
  ];

  // Mark any reservations that were active in this leg's rounds as consumed
  const reachedKeys = new Set(
    res.state.roundHistory.map((r) => `${r.roundWind}:${r.roundNumber}:${r.honba}`)
  );
  const updatedReservations = relay.reservations.map((r) => {
    if (
      r.targetLegIndex === relay.currentLegIndex &&
      reachedKeys.has(`${r.roundWind}:${r.roundNumber}:${r.honba}`)
    ) {
      return { ...r, consumed: true };
    }
    return r;
  });

  const newReservations = extractMairuReservationsFromLeg(
    relay.config,
    relay.currentLegIndex,
    res.state
  );

  const legSummary: TeamRelayLegSummary = {
    legIndex: relay.currentLegIndex,
    characters: [
      relay.config.teams[0].roster[relay.currentLegIndex]!,
      relay.config.teams[1].roster[relay.currentLegIndex]!,
      relay.config.teams[2].roster[relay.currentLegIndex]!,
      relay.config.teams[3].roster[relay.currentLegIndex]!,
    ],
    seatDeltas,
    actionLog: res.state.actionLog,
  };

  return {
    ok: true,
    state: {
      ...relay,
      teamScores: nextTeamScores,
      reservations: [...updatedReservations, ...newReservations],
      legHistory: [...relay.legHistory, legSummary],
      currentMatch: res.state,
    },
    events: res.events,
  };
}

export function advanceTeamRelayLeg(relay: TeamRelayState): TeamRelayState {
  if (relay.finished || relay.currentMatch?.phase.type !== 'match_result') {
    return relay;
  }
  const nextLegIndex = relay.currentLegIndex + 1;
  if (nextLegIndex >= relay.config.teams[0].roster.length) {
    return {
      ...relay,
      currentMatch: null,
      finished: true,
    };
  }
  return {
    ...relay,
    currentLegIndex: nextLegIndex,
    currentMatch: buildLegMatch(relay.config, nextLegIndex, relay.reservations),
  };
}

export function replayTeamRelay(
  config: TeamRelayConfig,
  legActionLogs: readonly (readonly RecordedAction[])[]
): { readonly ok: true; readonly state: TeamRelayState } | { readonly ok: false; readonly reason: string } {
  let relay = createTeamRelay(config);
  for (let legIdx = 0; legIdx < legActionLogs.length; legIdx += 1) {
    if (legIdx > 0) {
      relay = advanceTeamRelayLeg(relay);
    }
    const actions = legActionLogs[legIdx]!;
    if (relay.currentMatch === null) {
      return { ok: false, reason: `${legIdx + 1}차전 대국이 존재하지 않습니다.` };
    }
    const replayed = replayMatch(relay.currentMatch.config, actions);
    if (!replayed.ok) return replayed;
    // Apply final leg state via stepTeamRelay on last action or direct state sync
    for (const entry of actions) {
      const stepRes = stepTeamRelay(relay, entry.seat, entry.action);
      if (!stepRes.ok) return stepRes;
      relay = stepRes.state;
    }
  }
  return { ok: true, state: relay };
}
