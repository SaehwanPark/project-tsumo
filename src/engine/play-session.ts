import { createPrng, type PrngState } from './rng';
import { createMatch, observeMatch, replayMatch, stepMatch } from './match-engine';
import type {
  MatchConfig,
  MatchEvent,
  MatchState,
  PlayerAction,
  SeatObservation,
} from './match-types';
import type { SeatIndex } from './types';
import type { SavedMatchRecord } from '../storage/match-storage';

export interface PlaySession {
  readonly getObservation: (seat: SeatIndex) => SeatObservation;
  readonly getLegalActions: (seat: SeatIndex) => readonly PlayerAction[];
  readonly submitAction: (
    seat: SeatIndex,
    action: PlayerAction
  ) =>
    | { readonly ok: true; readonly events: readonly MatchEvent[]; readonly phaseType: SeatObservation['phaseType'] }
    | { readonly ok: false; readonly reason: string };
  readonly exportSave: (cpuPrng?: PrngState) => SavedMatchRecord;
  readonly isFinished: () => boolean;
}

export function createPlaySessionFromState(initialState: MatchState): PlaySession {
  let state = initialState;

  return {
    getObservation(seat) {
      return observeMatch(state, seat);
    },
    getLegalActions(seat) {
      return observeMatch(state, seat).legalActions;
    },
    submitAction(seat, action) {
      const res = stepMatch(state, seat, action);
      if (!res.ok) {
        return res;
      }
      state = res.state;
      return {
        ok: true,
        events: res.events,
        phaseType: state.phase.type,
      };
    },
    exportSave(cpuPrng = createPrng((state.config.seed ^ 0x517cc1b7) >>> 0)) {
      return {
        schemaVersion: 2,
        config: {
          ...state.config,
          catalogSnapshot: state.catalogSnapshot,
        },
        actionLog: state.actionLog,
        cpuPrng,
        savedAt: new Date().toISOString(),
      };
    },
    isFinished() {
      return state.phase.type === 'match_result';
    },
  };
}

export function createPlaySession(config: MatchConfig): PlaySession {
  return createPlaySessionFromState(createMatch(config));
}

export function resumePlaySession(
  record: SavedMatchRecord
): { readonly ok: true; readonly session: PlaySession } | { readonly ok: false; readonly reason: string } {
  const replayed = replayMatch(record.config, record.actionLog);
  if (!replayed.ok) {
    return replayed;
  }
  return {
    ok: true,
    session: createPlaySessionFromState(replayed.state),
  };
}
