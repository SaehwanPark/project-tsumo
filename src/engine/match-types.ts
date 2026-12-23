import type { AbilityCatalog, AbilityDrawLog, CharacterId, SeatAbilityState, WaveState } from './abilities';
import type { PrngState } from './rng';
import type {
  HandScoreResult,
  Meld,
  SeatIndex,
  Suit,
  TileId,
  TileKind,
  Wind,
} from './types';

export type MatchMode = 'east' | 'hanchan';

export interface DiscardEntry {
  readonly tileId: TileId;
  readonly isTsumogiri: boolean;
  readonly isRiichi: boolean;
  readonly calledBySeat: SeatIndex | null;
}

export interface PaoState {
  readonly daisangen: SeatIndex | null;
  readonly daisuushii: SeatIndex | null;
}

export interface SeatState {
  readonly seat: SeatIndex;
  readonly score: number;
  readonly hand: readonly TileId[];
  readonly melds: readonly Meld[];
  readonly discards: readonly DiscardEntry[];
  readonly isRiichi: boolean;
  readonly isDoubleRiichi: boolean;
  readonly riichiTurn: number | null;
  readonly isIppatsu: boolean;
  readonly furitenTemp: boolean;
  readonly furitenRiichi: boolean;
  readonly pao: PaoState;
  readonly firstTurnPassed: boolean;
  readonly ability: SeatAbilityState;
}

export type PlayerAction =
  | { readonly type: 'discard'; readonly tileId: TileId; readonly riichi: boolean }
  | { readonly type: 'declare_suit'; readonly suit: Exclude<Suit, 'z'> }
  | { readonly type: 'seal_target'; readonly targetSeat: SeatIndex }
  | { readonly type: 'abandon_goal' }
  | { readonly type: 'tsumo' }
  | { readonly type: 'kyuushu' }
  | { readonly type: 'ankan'; readonly kind: TileKind }
  | { readonly type: 'kakan'; readonly tileId: TileId }
  | { readonly type: 'ron' }
  | { readonly type: 'chi'; readonly tiles: readonly [TileId, TileId] }
  | { readonly type: 'pon'; readonly tiles: readonly [TileId, TileId] }
  | { readonly type: 'minkan' }
  | { readonly type: 'pass' }
  | { readonly type: 'next_round' };

export type Phase =
  | {
      readonly type: 'discard';
      readonly turnSeat: SeatIndex;
      readonly drawnTileId: TileId | null;
      readonly isRinshan: boolean;
      readonly kuikaeForbiddenKinds: readonly TileKind[];
    }
  | {
      readonly type: 'call_response';
      readonly fromSeat: SeatIndex;
      readonly discardedTileId: TileId;
      readonly isRiichiDiscard: boolean;
      readonly pendingSeats: readonly SeatIndex[];
      readonly responses: Partial<Record<SeatIndex, PlayerAction>>;
    }
  | {
      readonly type: 'kan_response';
      readonly fromSeat: SeatIndex;
      readonly kanKind: 'kakan' | 'ankan';
      readonly tileId: TileId;
      readonly pendingSeats: readonly SeatIndex[];
      readonly responses: Partial<Record<SeatIndex, PlayerAction>>;
    }
  | {
      readonly type: 'round_result';
      readonly result: RoundResult;
    }
  | {
      readonly type: 'match_result';
      readonly result: MatchResult;
    };

export interface RonWinnerInfo {
  readonly seat: SeatIndex;
  readonly scoreResult: HandScoreResult;
  readonly scoreDelta: number;
  readonly paoSeat: SeatIndex | null;
}

export type RoundResult =
  | {
      readonly kind: 'ron';
      readonly fromSeat: SeatIndex;
      readonly winningTileId: TileId;
      readonly winners: readonly RonWinnerInfo[];
      readonly scoreDeltas: readonly [number, number, number, number];
      readonly dealerContinues: boolean;
      readonly matchEnds: boolean;
    }
  | {
      readonly kind: 'tsumo';
      readonly winnerSeat: SeatIndex;
      readonly winningTileId: TileId;
      readonly scoreResult: HandScoreResult;
      readonly paoSeat: SeatIndex | null;
      readonly scoreDeltas: readonly [number, number, number, number];
      readonly dealerContinues: boolean;
      readonly matchEnds: boolean;
    }
  | {
      readonly kind: 'exhaustive_draw';
      readonly tenpaiSeats: readonly SeatIndex[];
      readonly scoreDeltas: readonly [number, number, number, number];
      readonly dealerContinues: boolean;
      readonly matchEnds: boolean;
    }
  | {
      readonly kind: 'abortive_draw';
      readonly reason:
        | 'kyuushu'
        | 'suufon_renda'
        | 'suucha_riichi'
        | 'suukan_sanra'
        | 'triple_ron';
      readonly reasonLabel: string;
      readonly scoreDeltas: readonly [number, number, number, number];
      readonly dealerContinues: true;
      readonly matchEnds: false;
    };

export interface PlayerRanking {
  readonly seat: SeatIndex;
  readonly rank: 1 | 2 | 3 | 4;
  readonly rawScore: number;
  readonly finalPoints: number;
}

export interface MatchResult {
  readonly rankings: readonly PlayerRanking[];
  readonly reason: 'normal' | 'tobi' | 'extension_limit';
}

export interface RecordedAction {
  readonly seat: SeatIndex;
  readonly action: PlayerAction;
}

export interface RoundRecord {
  readonly roundWind: Wind;
  readonly roundNumber: number;
  readonly honba: number;
  readonly kyoutaku: number;
  readonly dealerSeat: SeatIndex;
  readonly doraIndicators: readonly TileKind[];
  readonly uraDoraIndicators: readonly TileKind[];
  readonly result: RoundResult;
  readonly actionStartIndex: number;
  readonly actionEndIndex: number;
}

export interface TeamReservationKey {
  readonly seat: SeatIndex;
  readonly roundWind: Wind;
  readonly roundNumber: number;
  readonly honba: number;
}

export interface MatchConfig {
  readonly seed: number;
  readonly mode: MatchMode;
  readonly abilityEnabled?: boolean;
  readonly characters?: readonly [CharacterId, CharacterId, CharacterId, CharacterId];
  readonly catalogSnapshot?: AbilityCatalog;
  readonly teamReservations?: readonly TeamReservationKey[];
}

export interface MatchState {
  readonly engineVersion: string;
  readonly catalogVersion: string;
  readonly catalogHash: string;
  readonly catalogSnapshot: AbilityCatalog;
  readonly config: MatchConfig;
  readonly roundWind: Wind;
  readonly roundNumber: number; // 0..3
  readonly handIndex: number; // 실제 진행된 배패 횟수 (연짱·유국 포함)
  readonly honba: number;
  readonly kyoutaku: number;
  readonly dealerSeat: SeatIndex;
  readonly initialDealerSeat: SeatIndex;
  readonly wall: readonly TileId[]; // live wall (index 0 = next draw)
  readonly deadWall: readonly TileId[]; // 14 tiles
  readonly doraCount: number; // 1..5
  readonly pendingKandora: number;
  readonly seats: readonly [SeatState, SeatState, SeatState, SeatState];
  readonly phase: Phase;
  readonly turnCount: number;
  readonly kanCount: number;
  readonly anyCallsMade: boolean;
  readonly firstRiichiSeat: SeatIndex | null;
  readonly shuffleRng: PrngState;
  readonly abilityRng: PrngState;
  readonly abilityLogs: readonly AbilityDrawLog[];
  readonly actionLog: readonly RecordedAction[];
  readonly roundHistory: readonly RoundRecord[];
  readonly currentRoundActionStart: number;
}

export interface MatchEvent {
  readonly type: string;
  readonly seat?: SeatIndex;
  readonly tileId?: TileId;
  readonly message: string;
}

export type StepResult =
  | {
      readonly ok: true;
      readonly state: MatchState;
      readonly events: readonly MatchEvent[];
    }
  | {
      readonly ok: false;
      readonly reason: string;
    };

export interface FuritenStatus {
  readonly isFuriten: boolean;
  readonly reason: string | null;
}

export interface PublicSeatObservation {
  readonly seat: SeatIndex;
  readonly wind: Wind;
  readonly score: number;
  readonly handCount: number;
  readonly melds: readonly Meld[];
  readonly discards: readonly DiscardEntry[];
  readonly isRiichi: boolean;
  readonly isDoubleRiichi: boolean;
  readonly isDealer: boolean;
  readonly characterId: CharacterId;
  readonly abilitySummary: string;
  readonly copiedCharacterId: CharacterId | null;
  readonly declaredSuit: Exclude<Suit, 'z'> | null;
  readonly remainingCharges: number | null;
  readonly awakenedRemainingHands: number;
  readonly tabooBroken: boolean;
  readonly counterAttackActive: boolean;
  readonly postCallBoostActive: boolean;
  readonly targetingLeader: boolean;
  readonly teruChainCount: number;
  readonly takamiSeedCount: number;
  readonly sealedThisRound: boolean;
  readonly haiteiReserved: boolean;
  readonly teamReservationActive: boolean;
  readonly roundTier: number | null;
  readonly roundWaveState: WaveState | null;
  readonly wonLastRound: boolean;
  readonly sealChargesRemaining: number | null;
  readonly sealedTargetSeat: SeatIndex | null;
  readonly sealedTargetAttempted: boolean;
  readonly duelTargetSeat: SeatIndex | null;
  readonly duelRemainingDraws: number;
}

export interface WinningHand {
  readonly seat: SeatIndex;
  readonly method: 'ron' | 'tsumo';
  readonly concealed: readonly TileId[];
  readonly winningTileId: TileId;
  readonly melds: readonly Meld[];
  readonly score: HandScoreResult;
  readonly uraDoraIndicators: readonly TileKind[];
  readonly paoSeat: SeatIndex | null;
  readonly delta: number;
}

export interface SeatObservation {
  readonly winningHands: readonly WinningHand[];
  readonly drawHands: readonly {
    readonly seat: SeatIndex;
    readonly concealed: readonly TileId[];
  }[];
  readonly mySeat: SeatIndex;
  readonly myHand: readonly TileId[];
  readonly drawnTileId: TileId | null;
  readonly mode: MatchMode;
  readonly abilityEnabled: boolean;
  readonly firstRiichiSeat: SeatIndex | null;
  readonly roundWind: Wind;
  readonly roundNumber: number;
  readonly honba: number;
  readonly kyoutaku: number;
  readonly remainingWallCount: number;
  readonly doraIndicators: readonly TileKind[];
  readonly seats: readonly [
    PublicSeatObservation,
    PublicSeatObservation,
    PublicSeatObservation,
    PublicSeatObservation,
  ];
  readonly phaseType: Phase['type'];
  readonly turnSeat: SeatIndex | null;
  readonly discardedTileId: TileId | null;
  readonly fromSeat: SeatIndex | null;
  readonly legalActions: readonly PlayerAction[];
  readonly furiten: FuritenStatus;
  readonly abilityObservation?: {
    readonly tenpaiSeats?: readonly SeatIndex[];
    readonly dangerTileKindsBySeat?: ReadonlyArray<{
      readonly seat: SeatIndex;
      readonly dangerousKinds: readonly TileKind[];
    }>;
    readonly opponentHandSuits?: ReadonlyArray<{
      readonly seat: SeatIndex;
      readonly counts: { readonly m: number; readonly p: number; readonly s: number; readonly z: number };
    }>;
    readonly targetGoal?: {
      readonly name: string;
      readonly targetKinds: readonly TileKind[];
      readonly missingKinds: readonly TileKind[];
    };
    readonly futureDraws?: {
      readonly kinds: readonly TileKind[];
      readonly isConditional: true;
    };
  };
  readonly roundResult: RoundResult | null;
  readonly matchResult: MatchResult | null;
}
