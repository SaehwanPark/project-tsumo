import {
  applyAbilityEventTrigger,
  applyDeclareSuitWithPlan,
  applyRonSettlementProtection,
  applySealTargetWithPlan,
  canDeclareSuitWithPlan,
  canSealTargetWithPlan,
  createInitialSeatAbility,
  evaluateCallResponseBlock,
  evaluateDrawSuppression,
  executeBeforeNormalDraw,
  executeBeforeOpeningDeal,
  executeBeforeRinshanDraw,
  getCharacterPlan,
  getDefaultCatalog,
  getEffectiveSeatPlan,
  getGrantedObservationKinds,
  parseAndCompileCatalog,
  requireCharacterPlan,
  resetSeatAbilityForNewRound,
  resolveCopiedCharacterForRound,
  type AbilityTriggerEvent,
  type CharacterId,
  type CompiledAbilityCatalog,
  type NormalDrawContext,
  type SeatAbilityState,
} from './abilities';
import { decomposeWinningHand } from './hand-decompose';
import type {
  DiscardEntry,
  FuritenStatus,
  MatchConfig,
  MatchEvent,
  MatchResult,
  MatchState,
  PlayerAction,
  PlayerRanking,
  PublicSeatObservation,
  RonWinnerInfo,
  RoundRecord,
  RoundResult,
  SeatObservation,
  SeatState,
  StepResult,
  WinningHand,
} from './match-types';
import { createPrng, shuffleArray } from './rng';
import { evaluateWinningHand } from './scoring';
import { calculateShanten, getWaits } from './shanten';
import {
  countKinds,
  doraFromIndicator,
  isRedFive,
  isTerminalOrHonor,
  kindToSuit,
  sortTileIds,
  tileIdToKind,
  tileIdToLabel,
  TOTAL_TILES,
  TOTAL_TILE_KINDS,
} from './tiles';
import type { Meld, SeatIndex, TileId, TileKind, Wind, WinContext } from './types';

export const ENGINE_VERSION = '0.2.0';
const WINDS: readonly Wind[] = ['east', 'south', 'west', 'north'];
const STARTING_SCORE = 25000;
const RETURN_SCORE = 30000;
const UMA_POINTS: readonly [number, number, number, number] = [30, 10, -10, -30];
const OKA_POINTS = 20;

export function getSeatWind(seat: SeatIndex, dealerSeat: SeatIndex): Wind {
  return WINDS[(seat - dealerSeat + 4) % 4] ?? 'east';
}

function nextSeat(seat: SeatIndex): SeatIndex {
  return ((seat + 1) % 4) as SeatIndex;
}

function relativeSeat(fromSeat: SeatIndex, toSeat: SeatIndex): 1 | 2 | 3 {
  return (((fromSeat - toSeat + 4) % 4) as 1 | 2 | 3);
}

function makeAllTileIds(): TileId[] {
  const ids: TileId[] = [];
  for (let i = 0; i < TOTAL_TILES; i += 1) {
    ids.push(i);
  }
  return ids;
}

function createInitialSeatState(
  seat: SeatIndex,
  score: number,
  hand: TileId[],
  characterId: CharacterId
): SeatState {
  return {
    seat,
    score,
    hand: sortTileIds(hand),
    melds: [],
    discards: [],
    isRiichi: false,
    isDoubleRiichi: false,
    riichiTurn: null,
    isIppatsu: false,
    furitenTemp: false,
    furitenRiichi: false,
    pao: { daisangen: null, daisuushii: null },
    firstTurnPassed: false,
    ability: createInitialSeatAbility(characterId),
  };
}

function setupRound(
  base: Pick<
    MatchState,
    | 'engineVersion'
    | 'catalogVersion'
    | 'catalogHash'
    | 'catalogSnapshot'
    | 'config'
    | 'roundWind'
    | 'roundNumber'
    | 'handIndex'
    | 'honba'
    | 'kyoutaku'
    | 'dealerSeat'
    | 'initialDealerSeat'
    | 'shuffleRng'
    | 'abilityRng'
    | 'abilityLogs'
    | 'actionLog'
    | 'roundHistory'
  >,
  scores: readonly [number, number, number, number],
  prevAbilities?: readonly [SeatAbilityState, SeatAbilityState, SeatAbilityState, SeatAbilityState]
): MatchState {
  const [shuffled, nextShuffleRng] = shuffleArray(makeAllTileIds(), base.shuffleRng);
  const deadWall = shuffled.slice(TOTAL_TILES - 14);
  let cursor = 0;

  const hands: [TileId[], TileId[], TileId[], TileId[]] = [[], [], [], []];
  for (let s = 0; s < 4; s += 1) {
    hands[s] = shuffled.slice(cursor, cursor + 13);
    cursor += 13;
  }

  const initialWall = shuffled.slice(cursor, TOTAL_TILES - 14);
  const chars = base.config.characters ?? ['none', 'none', 'none', 'none'];
  const roundCatalog =
    base.catalogHash === getDefaultCatalog().catalogHash
      ? getDefaultCatalog()
      : (() => {
          const parsed = parseAndCompileCatalog(base.catalogSnapshot);
          if (!parsed.ok) {
            throw new Error(`능력 카탈로그 검증 실패: ${parsed.errors.join(', ')}`);
          }
          return parsed.catalog;
        })();
  const plans = [
    requireCharacterPlan(chars[0], roundCatalog),
    requireCharacterPlan(chars[1], roundCatalog),
    requireCharacterPlan(chars[2], roundCatalog),
    requireCharacterPlan(chars[3], roundCatalog),
  ] as const;

  const teamReservations = base.config.teamReservations ?? [];
  const hasReservationForSeat = (s: SeatIndex): boolean =>
    teamReservations.some(
      (r) =>
        r.seat === s &&
        r.roundWind === base.roundWind &&
        r.roundNumber === base.roundNumber &&
        r.honba === base.honba
    );

  const seatAbilities: [SeatAbilityState, SeatAbilityState, SeatAbilityState, SeatAbilityState] = [
    {
      ...(prevAbilities
        ? resetSeatAbilityForNewRound(prevAbilities[0])
        : createInitialSeatAbility(chars[0])),
      teamReservationActiveThisRound: hasReservationForSeat(0),
    },
    {
      ...(prevAbilities
        ? resetSeatAbilityForNewRound(prevAbilities[1])
        : createInitialSeatAbility(chars[1])),
      teamReservationActiveThisRound: hasReservationForSeat(1),
    },
    {
      ...(prevAbilities
        ? resetSeatAbilityForNewRound(prevAbilities[2])
        : createInitialSeatAbility(chars[2])),
      teamReservationActiveThisRound: hasReservationForSeat(2),
    },
    {
      ...(prevAbilities
        ? resetSeatAbilityForNewRound(prevAbilities[3])
        : createInitialSeatAbility(chars[3])),
      teamReservationActiveThisRound: hasReservationForSeat(3),
    },
  ];

  const isOorasu =
    (base.config.mode === 'east' && base.roundWind === 'east' && base.roundNumber === 3) ||
    (base.config.mode === 'hanchan' && base.roundWind === 'south' && base.roundNumber === 3) ||
    (base.config.mode === 'east' && base.roundWind === 'south') ||
    (base.config.mode === 'hanchan' && base.roundWind === 'west');

  // Resolve Maho (or any copyPoolPolicy character) before opening deal
  let curAbilityRng = base.abilityRng;
  const isTeamRelay = base.config.teamReservations !== undefined;
  for (let s = 0; s < 4; s += 1) {
    const ownerPlan = plans[s]!;
    if (ownerPlan.copyPoolPolicy !== null) {
      const copyRes = resolveCopiedCharacterForRound({
        catalog: roundCatalog,
        ownerPlan,
        abilityEnabled: base.config.abilityEnabled === true,
        isTeamRelay,
        prng: curAbilityRng,
      });
      curAbilityRng = copyRes.nextPrng;
      if (copyRes.copiedCharacterId !== null) {
        seatAbilities[s] = {
          ...seatAbilities[s]!,
          copiedCharacterId: copyRes.copiedCharacterId,
        };
      }
    }
  }

  const effectivePlans = [
    getEffectiveSeatPlan(seatAbilities[0], roundCatalog),
    getEffectiveSeatPlan(seatAbilities[1], roundCatalog),
    getEffectiveSeatPlan(seatAbilities[2], roundCatalog),
    getEffectiveSeatPlan(seatAbilities[3], roundCatalog),
  ] as const;

  const rankedOrder = computeRankOrder(scores, base.initialDealerSeat);
  const ranks: [number, number, number, number] = [
    rankedOrder.indexOf(0) + 1,
    rankedOrder.indexOf(1) + 1,
    rankedOrder.indexOf(2) + 1,
    rankedOrder.indexOf(3) + 1,
  ];

  const dealResult = executeBeforeOpeningDeal({
    plans: effectivePlans,
    abilityEnabled: base.config.abilityEnabled === true,
    handIndex: base.handIndex,
    roundNumber: base.roundNumber,
    isOorasu,
    scores,
    ranks,
    mode: base.config.mode,
    seatAbilities,
    hands,
    wall: initialWall,
    prng: curAbilityRng,
  });

  const dealtHands = dealResult.hands;
  const finalSeatAbilities = dealResult.seatAbilities;
  const wall = dealResult.nextWall;
  const nextAbilityRng = dealResult.nextPrng;
  const firstDraw = wall[0];
  const remainingWall = wall.slice(1);
  if (firstDraw === undefined) {
    throw new Error('패산 초기화에 실패했습니다.');
  }

  const dealerHand = [...(dealtHands[base.dealerSeat] ?? []), firstDraw];
  dealtHands[base.dealerSeat] = dealerHand;

  const seats: [SeatState, SeatState, SeatState, SeatState] = [
    { ...createInitialSeatState(0, scores[0], dealtHands[0], chars[0]), ability: finalSeatAbilities[0] },
    { ...createInitialSeatState(1, scores[1], dealtHands[1], chars[1]), ability: finalSeatAbilities[1] },
    { ...createInitialSeatState(2, scores[2], dealtHands[2], chars[2]), ability: finalSeatAbilities[2] },
    { ...createInitialSeatState(3, scores[3], dealtHands[3], chars[3]), ability: finalSeatAbilities[3] },
  ];

  return {
    ...base,
    abilityRng: nextAbilityRng,
    wall: remainingWall,
    deadWall,
    doraCount: 1,
    pendingKandora: 0,
    seats,
    phase: {
      type: 'discard',
      turnSeat: base.dealerSeat,
      drawnTileId: firstDraw,
      isRinshan: false,
      kuikaeForbiddenKinds: [],
    },
    turnCount: 0,
    kanCount: 0,
    anyCallsMade: false,
    firstRiichiSeat: null,
    shuffleRng: nextShuffleRng,
    currentRoundActionStart: base.actionLog.length,
  };
}

function resolveMatchCatalog(
  config: MatchConfig
): { readonly ok: true; readonly catalog: CompiledAbilityCatalog } | { readonly ok: false; readonly reason: string } {
  const defaultCatalog = getDefaultCatalog();
  let catalog: CompiledAbilityCatalog = defaultCatalog;

  if (config.catalogSnapshot !== undefined) {
    const parsed = parseAndCompileCatalog(config.catalogSnapshot);
    if (!parsed.ok) {
      return {
        ok: false,
        reason: `지원하지 않거나 손상된 능력 카탈로그입니다: ${parsed.errors[0] ?? '검증 실패'}`,
      };
    }
    catalog = parsed.catalog;
  }

  const chars = config.characters ?? ['none', 'none', 'none', 'none'];
  for (const charId of chars) {
    if (!catalog.byCharacterId.has(charId)) {
      return {
        ok: false,
        reason: `카탈로그(${catalog.catalogVersion})에 존재하지 않는 캐릭터 ID '${charId}'입니다.`,
      };
    }
  }

  return { ok: true, catalog };
}

function getStateCatalog(state: MatchState): CompiledAbilityCatalog {
  const defaultCatalog = getDefaultCatalog();
  if (state.catalogHash === defaultCatalog.catalogHash) {
    return defaultCatalog;
  }
  const parsed = parseAndCompileCatalog(state.catalogSnapshot);
  if (!parsed.ok) {
    throw new Error(`대국 상태의 능력 카탈로그가 손상되었습니다: ${parsed.errors.join(', ')}`);
  }
  return parsed.catalog;
}

export function createMatch(config: MatchConfig): MatchState {
  const ids = config.characters?.filter(id => id !== 'none') ?? [];
  if (config.abilityEnabled && new Set(ids).size !== ids.length) {
    throw new Error('한 탁에 같은 캐릭터가 두 번 출전할 수 없습니다.');
  }
  return initializeMatch(config);
}

// 중복 출전이 허용되던 버전의 패보도 당시 편성 그대로 복원한다.
function initializeMatch(config: MatchConfig): MatchState {
  const resolved = resolveMatchCatalog(config);
  if (!resolved.ok) {
    throw new Error(resolved.reason);
  }
  const catalog = resolved.catalog;
  const shuffleRng = createPrng(config.seed);
  const abilityRng = createPrng((config.seed ^ 0x9e3779b9) >>> 0);

  return setupRound(
    {
      engineVersion: ENGINE_VERSION,
      catalogVersion: catalog.catalogVersion,
      catalogHash: catalog.catalogHash,
      catalogSnapshot: catalog.rawCatalog,
      config,
      roundWind: 'east',
      roundNumber: 0,
      handIndex: 0,
      honba: 0,
      kyoutaku: 0,
      dealerSeat: 0,
      initialDealerSeat: 0,
      shuffleRng,
      abilityRng,
      abilityLogs: [],
      actionLog: [],
      roundHistory: [],
    },
    [STARTING_SCORE, STARTING_SCORE, STARTING_SCORE, STARTING_SCORE]
  );
}

function getDoraIndicators(state: MatchState): TileKind[] {
  const indicators: TileKind[] = [];
  for (let i = 0; i < state.doraCount; i += 1) {
    const id = state.deadWall[i];
    if (id !== undefined) indicators.push(tileIdToKind(id));
  }
  return indicators;
}

function getUraDoraIndicators(state: MatchState): TileKind[] {
  const indicators: TileKind[] = [];
  for (let i = 0; i < state.doraCount; i += 1) {
    const id = state.deadWall[5 + i];
    if (id !== undefined) indicators.push(tileIdToKind(id));
  }
  return indicators;
}

function getOwnedCounts(seatState: SeatState): number[] {
  const kinds = [
    ...seatState.hand.map(tileIdToKind),
    ...seatState.melds.flatMap((m) => m.tiles.map(tileIdToKind)),
  ];
  return countKinds(kinds);
}

export function getSeatWaits(seatState: SeatState): TileKind[] {
  if (seatState.hand.length % 3 !== 1) return [];
  return getWaits(
    seatState.hand.map(tileIdToKind),
    seatState.melds.length,
    getOwnedCounts(seatState)
  );
}

export function getFuritenStatus(seatState: SeatState): FuritenStatus {
  if (seatState.furitenRiichi) {
    return {
      isFuriten: true,
      reason: '리치 후 화료패를 지나쳐 국이 끝날 때까지 론할 수 없어요. 쯔모로만 날 수 있어요.',
    };
  }
  if (seatState.furitenTemp) {
    return {
      isFuriten: true,
      reason: '방금 론할 수 있는 패를 지나쳐 다음 타패 전까지 론할 수 없어요.',
    };
  }
  const waits = getSeatWaits(seatState);
  if (waits.length > 0) {
    const discardKinds = new Set(seatState.discards.map((d) => tileIdToKind(d.tileId)));
    if (waits.some((w) => discardKinds.has(w))) {
      return {
        isFuriten: true,
        reason: '내가 버린 패가 대기에 있어요. 지금은 쯔모로만 날 수 있어요.',
      };
    }
  }
  return { isFuriten: false, reason: null };
}

function isMenzen(seatState: SeatState): boolean {
  return seatState.melds.every((m) => m.kind === 'ankan');
}

function buildWinContext(
  state: MatchState,
  seat: SeatIndex,
  options: {
    isTsumo: boolean;
    isRinshan?: boolean;
    isChankan?: boolean;
    isHaitei?: boolean;
    isHoutei?: boolean;
    isTenhou?: boolean;
    isChiihou?: boolean;
  }
): WinContext {
  const seatState = state.seats[seat];
  return {
    seatWind: getSeatWind(seat, state.dealerSeat),
    roundWind: state.roundWind,
    isTsumo: options.isTsumo,
    isRiichi: seatState.isRiichi,
    isDoubleRiichi: seatState.isDoubleRiichi,
    isIppatsu: seatState.isIppatsu,
    isRinshan: options.isRinshan ?? false,
    isChankan: options.isChankan ?? false,
    isHaitei: options.isHaitei ?? false,
    isHoutei: options.isHoutei ?? false,
    isTenhou: options.isTenhou ?? false,
    isChiihou: options.isChiihou ?? false,
    doraIndicators: getDoraIndicators(state),
    uraDoraIndicators: getUraDoraIndicators(state),
    honba: state.honba,
    kyoutaku: state.kyoutaku,
    isDealer: seat === state.dealerSeat,
  };
}

function canRiichiAnkan(seatState: SeatState, kind: TileKind, drawnTileId: TileId): boolean {
  if (!seatState.isRiichi) return false;
  const handWithoutDrawn = seatState.hand.filter((id) => id !== drawnTileId);
  if (handWithoutDrawn.length % 3 !== 1) return false;

  const beforeKinds = handWithoutDrawn.map(tileIdToKind);
  const beforeWaits = getWaits(beforeKinds, seatState.melds.length, getOwnedCounts(seatState));
  if (beforeWaits.length === 0) return false;

  const afterClosedIds = seatState.hand.filter((id) => tileIdToKind(id) !== kind);
  const afterKinds = afterClosedIds.map(tileIdToKind);
  const afterWaits = getWaits(afterKinds, seatState.melds.length + 1, getOwnedCounts(seatState));

  if (beforeWaits.length !== afterWaits.length) return false;
  const afterWaitSet = new Set(afterWaits);
  if (!beforeWaits.every((w) => afterWaitSet.has(w))) return false;

  // Songi check: in every decomposition of (handWithoutDrawn + wait), `kind` must never be part of a shuntsu or pair
  for (const w of beforeWaits) {
    const decomps = decomposeWinningHand([...beforeKinds, w], seatState.melds, w, false);
    for (const d of decomps) {
      if (d.form !== 'standard') return false;
      if (d.pairKind === kind) return false;
      for (const m of d.melds) {
        if (m.type === 'shuntsu') {
          if (kind >= m.firstKind && kind <= m.firstKind + 2) {
            return false;
          }
        }
      }
    }
  }
  return true;
}

function canKyuushu(state: MatchState, seatState: SeatState, drawnTileId: TileId | null): boolean {
  if (drawnTileId === null) return false;
  if (seatState.firstTurnPassed || state.anyCallsMade) return false;
  const uniqueTermHonors = new Set<TileKind>();
  for (const id of seatState.hand) {
    const k = tileIdToKind(id);
    if (isTerminalOrHonor(k)) uniqueTermHonors.add(k);
  }
  return uniqueTermHonors.size >= 9;
}

function getDiscardLegalActions(state: MatchState, seat: SeatIndex): PlayerAction[] {
  if (state.phase.type !== 'discard' || state.phase.turnSeat !== seat) {
    return [];
  }
  const seatState = state.seats[seat];
  const actions: PlayerAction[] = [];
  const drawnId = state.phase.drawnTileId;
  const forbidden = new Set(state.phase.kuikaeForbiddenKinds);

  // Tsumo win check
  if (drawnId !== null) {
    const handWithoutDrawn = seatState.hand.filter((id) => id !== drawnId);
    const isTenhou =
      !seatState.firstTurnPassed && !state.anyCallsMade && seat === state.dealerSeat;
    const isChiihou =
      !seatState.firstTurnPassed && !state.anyCallsMade && seat !== state.dealerSeat;
    const isHaitei = state.wall.length === 0 && !state.phase.isRinshan;
    const ctx = buildWinContext(state, seat, {
      isTsumo: true,
      isRinshan: state.phase.isRinshan,
      isHaitei,
      isTenhou,
      isChiihou,
    });
    if (evaluateWinningHand(handWithoutDrawn, seatState.melds, drawnId, ctx) !== null) {
      actions.push({ type: 'tsumo' });
    }
  }

  // Kyuushu
  if (canKyuushu(state, seatState, drawnId)) {
    actions.push({ type: 'kyuushu' });
  }

  // Declare suit (e.g. painter: before first 3 discards, not in riichi, once per round)
  const seatPlan = getEffectiveSeatPlan(seatState.ability, getStateCatalog(state));
  if (
    seatPlan !== undefined &&
    canDeclareSuitWithPlan({
      plan: seatPlan,
      abilityEnabled: state.config.abilityEnabled === true,
      seatAbility: seatState.ability,
      isRiichi: seatState.isRiichi,
      discardCount: seatState.discards.length,
    })
  ) {
    actions.push({ type: 'declare_suit', suit: 'm' });
    actions.push({ type: 'declare_suit', suit: 'p' });
    actions.push({ type: 'declare_suit', suit: 's' });
  }

  // Seal target (e.g. Sae: choose one opponent to seal for the round using match-lifetime charges)
  if (
    seatPlan !== undefined &&
    canSealTargetWithPlan({
      plan: seatPlan,
      abilityEnabled: state.config.abilityEnabled === true,
      seatAbility: seatState.ability,
      isRiichi: seatState.isRiichi,
      discardCount: seatState.discards.length,
    })
  ) {
    for (const targetSeat of [0, 1, 2, 3] as const) {
      if (targetSeat !== seat) {
        actions.push({ type: 'seal_target', targetSeat });
      }
    }
  }

  if (seatState.ability.activeGoal !== null) {
    actions.push({ type: 'abandon_goal' });
  }

  // Ankan & Kakan
  if (drawnId !== null && state.kanCount < 4 && state.wall.length >= 1) {
    const closedCounts = countKinds(seatState.hand.map(tileIdToKind));
    for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
      if ((closedCounts[k] ?? 0) === 4) {
        if (!seatState.isRiichi || canRiichiAnkan(seatState, k, drawnId)) {
          actions.push({ type: 'ankan', kind: k });
        }
      }
    }
    if (!seatState.isRiichi) {
      for (const m of seatState.melds) {
        if (m.kind === 'pon') {
          const ponKind = tileIdToKind(m.tiles[0]);
          const matchingId = seatState.hand.find((id) => tileIdToKind(id) === ponKind);
          if (matchingId !== undefined) {
            actions.push({ type: 'kakan', tileId: matchingId });
          }
        }
      }
    }
  }

  // Discards
  if (seatState.isRiichi && drawnId !== null) {
    actions.push({ type: 'discard', tileId: drawnId, riichi: false });
  } else {
    const canDeclareRiichi =
      isMenzen(seatState) &&
      !seatState.isRiichi &&
      seatState.score >= 1000 &&
      state.wall.length >= 4 &&
      drawnId !== null;

    const seenNormalDiscard = new Set<string>();
    for (const id of seatState.hand) {
      const kind = tileIdToKind(id);
      if (forbidden.has(kind)) continue;

      const dedupKey = `${id}`;
      if (!seenNormalDiscard.has(dedupKey)) {
        seenNormalDiscard.add(dedupKey);
        actions.push({ type: 'discard', tileId: id, riichi: false });
      }

      if (canDeclareRiichi) {
        const remainingKinds = seatState.hand
          .filter((hid) => hid !== id)
          .map(tileIdToKind);
        if (calculateShanten(remainingKinds, seatState.melds.length) === 0) {
          const waits = getWaits(remainingKinds, seatState.melds.length, getOwnedCounts(seatState));
          if (waits.length > 0) {
            actions.push({ type: 'discard', tileId: id, riichi: true });
          }
        }
      }
    }
  }

  // E6 beforeDiscardLegal (e.g. Kirame forbids dangerous discards only if safe discards exist)
  if (
    state.config.abilityEnabled === true &&
    seatPlan !== undefined &&
    seatPlan.beforeDiscardLegalRules.length > 0
  ) {
    const ownerCtx = buildNormalDrawContextForSeat(state, seat, seat, state.wall);
    const hasActiveRule = seatPlan.beforeDiscardLegalRules.some((r) =>
      r.when.every((cond) => {
        if (cond.kind === 'scoreAtMost') return (ownerCtx.ownerScore ?? 25000) <= cond.maxScore;
        if (cond.kind === 'ownerTenpai') return ownerCtx.ownerWinningWaits.length > 0;
        return true;
      })
    );
    if (hasActiveRule) {
      const dangerousKinds = new Set<TileKind>();
      for (const s of [0, 1, 2, 3] as const) {
        if (s === seat) continue;
        const opp = state.seats[s];
        if (getFuritenStatus(opp).isFuriten) continue;
        const oppWaits = getSeatWaits(opp);
        if (oppWaits.length === 0) continue;
        const ctx = buildWinContext(state, s, { isTsumo: false });
        for (const k of oppWaits) {
          if (evaluateWinningHand(opp.hand, opp.melds, k * 4, ctx) !== null) {
            dangerousKinds.add(k);
          }
        }
      }
      if (dangerousKinds.size > 0) {
        const safeDiscards = actions.filter(
          (a) => a.type === 'discard' && !dangerousKinds.has(tileIdToKind(a.tileId))
        );
        if (safeDiscards.length > 0) {
          return actions.filter(
            (a) => a.type !== 'discard' || !dangerousKinds.has(tileIdToKind(a.tileId))
          );
        }
      }
    }
  }

  return actions;
}

function getChiCombinations(
  hand: readonly TileId[],
  discardedId: TileId
): Array<readonly [TileId, TileId]> {
  const kind = tileIdToKind(discardedId);
  if (kind >= 27) return [];
  const num = (kind % 9) + 1;
  const base = Math.floor(kind / 9) * 9;

  const byKind = new Map<TileKind, TileId[]>();
  for (const id of hand) {
    const k = tileIdToKind(id);
    const list = byKind.get(k) ?? [];
    list.push(id);
    byKind.set(k, list);
  }

  const pickDistinctVariants = (k: TileKind): TileId[] => {
    const list = byKind.get(k) ?? [];
    if (list.length === 0) return [];
    // Distinguish red 5 vs normal 5 so player can choose
    const red = list.find((id) => id === 16 || id === 52 || id === 88);
    const normal = list.find((id) => id !== 16 && id !== 52 && id !== 88);
    const out: TileId[] = [];
    if (normal !== undefined) out.push(normal);
    if (red !== undefined) out.push(red);
    return out;
  };

  const combos: Array<readonly [TileId, TileId]> = [];
  const patterns: Array<[number, number, TileKind[]]> = [];
  if (num >= 3) {
    const forbidden = num === 4 ? [kind, base + 0] : [kind]; //Wait: 23 + 4 -> 1 and 4 forbidden; 12 + 3 -> only 3 forbidden
    patterns.push([kind - 2, kind - 1, num >= 4 ? [kind, kind - 3] : [kind]]);
    void forbidden;
  }
  if (num >= 2 && num <= 8) {
    patterns.push([kind - 1, kind + 1, [kind]]);
  }
  if (num <= 7) {
    patterns.push([kind + 1, kind + 2, num <= 6 ? [kind, kind + 3] : [kind]]);
  }

  for (const [k1, k2, forbidden] of patterns) {
    const v1s = pickDistinctVariants(k1);
    const v2s = pickDistinctVariants(k2);
    for (const id1 of v1s) {
      for (const id2 of v2s) {
        const remaining = hand.filter((h) => h !== id1 && h !== id2);
        const hasLegalDiscard = remaining.some((h) => !forbidden.includes(tileIdToKind(h)));
        if (hasLegalDiscard) {
          combos.push([id1, id2]);
        }
      }
    }
  }

  return combos;
}

function getPonCombinations(
  hand: readonly TileId[],
  discardedKind: TileKind
): Array<readonly [TileId, TileId]> {
  const matching = hand.filter((id) => tileIdToKind(id) === discardedKind);
  if (matching.length < 2) return [];
  const remaining = hand.filter((id) => tileIdToKind(id) !== discardedKind);
  if (remaining.length === 0) return [];

  const red = matching.find((id) => id === 16 || id === 52 || id === 88);
  const normals = matching.filter((id) => id !== 16 && id !== 52 && id !== 88);
  const combos: Array<readonly [TileId, TileId]> = [];
  if (normals.length >= 2) {
    combos.push([normals[0]!, normals[1]!]);
  }
  if (red !== undefined && normals.length >= 1) {
    combos.push([red, normals[0]!]);
  }
  return combos;
}

function getCallResponseLegalActions(state: MatchState, seat: SeatIndex): PlayerAction[] {
  if (state.phase.type !== 'call_response') return [];
  if (!state.phase.pendingSeats.includes(seat)) return [];
  if (state.phase.responses[seat] !== undefined) return [];

  const seatState = state.seats[seat];
  const discardedId = state.phase.discardedTileId;
  const discardedKind = tileIdToKind(discardedId);
  const actions: PlayerAction[] = [];

  // Ron check
  const furiten = getFuritenStatus(seatState);
  if (!furiten.isFuriten) {
    const ctx = buildWinContext(state, seat, {
      isTsumo: false,
      isHoutei: state.wall.length === 0,
    });
    if (evaluateWinningHand(seatState.hand, seatState.melds, discardedId, ctx) !== null) {
      actions.push({ type: 'ron' });
    }
  }

  // Calls only if not riichi and live wall > 0
  if (!seatState.isRiichi && state.wall.length > 0) {
    // Minkan
    if (state.kanCount < 4 && state.wall.length >= 1) {
      const matching = seatState.hand.filter((id) => tileIdToKind(id) === discardedKind);
      if (matching.length === 3) {
        actions.push({ type: 'minkan' });
      }
    }

    // Pon
    for (const pair of getPonCombinations(seatState.hand, discardedKind)) {
      actions.push({ type: 'pon', tiles: pair });
    }

    // Chi (only from 상가)
    if (nextSeat(state.phase.fromSeat) === seat) {
      for (const pair of getChiCombinations(seatState.hand, discardedId)) {
        actions.push({ type: 'chi', tiles: pair });
      }
    }
  }

  if (actions.length > 0) {
    actions.push({ type: 'pass' });
  }
  return actions;
}

function getKanResponseLegalActions(state: MatchState, seat: SeatIndex): PlayerAction[] {
  if (state.phase.type !== 'kan_response') return [];
  if (!state.phase.pendingSeats.includes(seat)) return [];
  if (state.phase.responses[seat] !== undefined) return [];

  const seatState = state.seats[seat];
  if (getFuritenStatus(seatState).isFuriten) return [];

  const ctx = buildWinContext(state, seat, {
    isTsumo: false,
    isChankan: true,
  });
  const winResult = evaluateWinningHand(seatState.hand, seatState.melds, state.phase.tileId, ctx);
  if (winResult === null) return [];

  // On ankan, only kokushi can chankan
  if (state.phase.kanKind === 'ankan') {
    const isKokushi = winResult.yaku.some((y) => y.id === 'kokushi');
    if (!isKokushi) return [];
  }

  return [{ type: 'ron' }, { type: 'pass' }];
}

export function getLegalActions(state: MatchState, seat: SeatIndex): PlayerAction[] {
  switch (state.phase.type) {
    case 'discard':
      return getDiscardLegalActions(state, seat);
    case 'call_response':
      return getCallResponseLegalActions(state, seat);
    case 'kan_response':
      return getKanResponseLegalActions(state, seat);
    case 'round_result':
      return seat === 0 ? [{ type: 'next_round' }] : [];
    case 'match_result':
      return [];
  }
}

function actionsEqual(a: PlayerAction, b: PlayerAction): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'discard':
      return b.type === 'discard' && a.tileId === b.tileId && a.riichi === b.riichi;
    case 'declare_suit':
      return b.type === 'declare_suit' && a.suit === b.suit;
    case 'seal_target':
      return b.type === 'seal_target' && a.targetSeat === b.targetSeat;
    case 'abandon_goal':
      return b.type === 'abandon_goal';
    case 'ankan':
      return b.type === 'ankan' && a.kind === b.kind;
    case 'kakan':
      return b.type === 'kakan' && a.tileId === b.tileId;
    case 'chi':
      return (
        b.type === 'chi' &&
        ((a.tiles[0] === b.tiles[0] && a.tiles[1] === b.tiles[1]) ||
          (a.tiles[0] === b.tiles[1] && a.tiles[1] === b.tiles[0]))
      );
    case 'pon':
      return (
        b.type === 'pon' &&
        ((a.tiles[0] === b.tiles[0] && a.tiles[1] === b.tiles[1]) ||
          (a.tiles[0] === b.tiles[1] && a.tiles[1] === b.tiles[0]))
      );
    default:
      return true;
  }
}

function getPaoSeatForWin(seatState: SeatState, yakuIds: readonly string[]): SeatIndex | null {
  if (yakuIds.includes('daisangen') && seatState.pao.daisangen !== null) {
    return seatState.pao.daisangen;
  }
  if (yakuIds.includes('daisuushii') && seatState.pao.daisuushii !== null) {
    return seatState.pao.daisuushii;
  }
  return null;
}

function isOorasuOrExtension(state: MatchState): {
  isOorasu: boolean;
  isExtension: boolean;
  isExtensionLimit: boolean;
} {
  if (state.config.mode === 'east') {
    const isOorasu = state.roundWind === 'east' && state.roundNumber === 3;
    const isExtension = state.roundWind === 'south';
    const isExtensionLimit = state.roundWind === 'south' && state.roundNumber === 3;
    return { isOorasu, isExtension, isExtensionLimit };
  }
  const isOorasu = state.roundWind === 'south' && state.roundNumber === 3;
  const isExtension = state.roundWind === 'west';
  const isExtensionLimit = state.roundWind === 'west' && state.roundNumber === 3;
  return { isOorasu, isExtension, isExtensionLimit };
}

function computeRankOrder(
  scores: readonly [number, number, number, number],
  initialDealerSeat: SeatIndex
): SeatIndex[] {
  const seats: SeatIndex[] = [0, 1, 2, 3];
  return seats.sort((a, b) => {
    const diff = scores[b] - scores[a];
    if (diff !== 0) return diff;
    const distA = (a - initialDealerSeat + 4) % 4;
    const distB = (b - initialDealerSeat + 4) % 4;
    return distA - distB;
  });
}

function checkMatchEndsAfterRound(
  state: MatchState,
  newScores: readonly [number, number, number, number],
  dealerContinues: boolean
): boolean {
  if (newScores.some((s) => s < 0)) {
    return true; // 토비
  }
  const { isOorasu, isExtension, isExtensionLimit } = isOorasuOrExtension(state);
  const maxScore = Math.max(...newScores);
  const ranked = computeRankOrder(newScores, state.initialDealerSeat);
  const dealerIsFirst = ranked[0] === state.dealerSeat;

  if (isExtension) {
    if (maxScore >= RETURN_SCORE) return true;
    if (isExtensionLimit && !dealerContinues) return true;
    return false;
  }

  if (isOorasu) {
    if (!dealerContinues) {
      return maxScore >= RETURN_SCORE;
    }
    // 오라스 아가리야메/텐파이야메: 친이 1위이고 30,000점 이상이면 종료
    if (dealerIsFirst && maxScore >= RETURN_SCORE) {
      return true;
    }
  }

  return false;
}

function buildMatchResult(
  state: MatchState,
  scores: readonly [number, number, number, number],
  kyoutaku: number
): MatchResult {
  const ranked = computeRankOrder(scores, state.initialDealerSeat);
  const adjustedScores: [number, number, number, number] = [...scores];
  const firstSeat = ranked[0]!;
  adjustedScores[firstSeat] = adjustedScores[firstSeat] + kyoutaku * 1000;

  const rankings: PlayerRanking[] = ranked.map((seat, idx) => {
    const rawScore = adjustedScores[seat];
    const uma = UMA_POINTS[idx] ?? 0;
    const oka = idx === 0 ? OKA_POINTS : 0;
    const finalPoints = Number(((rawScore - RETURN_SCORE) / 1000 + uma + oka).toFixed(1));
    return {
      seat,
      rank: (idx + 1) as 1 | 2 | 3 | 4,
      rawScore,
      finalPoints,
    };
  });

  const reason: MatchResult['reason'] = scores.some((s) => s < 0)
    ? 'tobi'
    : isOorasuOrExtension(state).isExtensionLimit
      ? 'extension_limit'
      : 'normal';

  return { rankings, reason };
}

function triggerSeatAbilityEvent(
  state: MatchState,
  seat: SeatIndex,
  event: AbilityTriggerEvent,
  options?: {
    readonly meldKind?: 'chi' | 'pon' | 'daiminkan' | 'kakan' | 'ankan';
    readonly discardKind?: TileKind;
    readonly winBasePoints?: number;
    readonly actorSeat?: SeatIndex;
  }
): SeatAbilityState {
  const seatState = state.seats[seat];
  const catalog = getStateCatalog(state);
  const plan = getEffectiveSeatPlan(seatState.ability, catalog);
  return applyAbilityEventTrigger({
    plan,
    abilityEnabled: state.config.abilityEnabled === true,
    seatAbility: seatState.ability,
    event,
    ...(options?.meldKind !== undefined ? { meldKind: options.meldKind } : {}),
    ...(options?.discardKind !== undefined ? { discardKind: options.discardKind } : {}),
    ...(options?.winBasePoints !== undefined ? { winBasePoints: options.winBasePoints } : {}),
    ...(options?.actorSeat !== undefined ? { actorSeat: options.actorSeat } : {}),
  });
}

function getSeatWinningWaits(state: MatchState, seat: SeatIndex): TileKind[] {
  const seatState = state.seats[seat];
  const structuralWaits = getSeatWaits(seatState);
  if (structuralWaits.length === 0) return [];
  const ctx = buildWinContext(state, seat, { isTsumo: true });
  return structuralWaits.filter((k) => {
    const sampleId = k * 4;
    return evaluateWinningHand(seatState.hand, seatState.melds, sampleId, ctx) !== null;
  });
}

function getSeatMaxIppatsuHan(state: MatchState, seat: SeatIndex, waits: readonly TileKind[]): number {
  if (waits.length === 0) return 0;
  const seatState = state.seats[seat];
  if (!seatState.isRiichi || !seatState.isIppatsu) return 0;
  let maxHan = 0;
  const ctx = buildWinContext(state, seat, { isTsumo: true });
  for (const k of waits) {
    const sampleId = k * 4;
    const res = evaluateWinningHand(seatState.hand, seatState.melds, sampleId, ctx);
    if (res && res.han > maxHan) {
      maxHan = res.han;
    }
  }
  return maxHan;
}

function planUsesConditionKind(
  plan: ReturnType<typeof getEffectiveSeatPlan>,
  kind: 'otherTenpaiOrRiichiExists'
): boolean {
  const check = (conds: readonly { readonly kind: string }[]) => conds.some((c) => c.kind === kind);
  return (
    plan.beforeNormalDrawRules.some((r) => check(r.when)) ||
    plan.beforeRinshanDrawRules.some((r) => check(r.when)) ||
    plan.beforeCallResponseRules.some((r) => check(r.when)) ||
    plan.beforeDiscardLegalRules.some((r) => check(r.when)) ||
    plan.suppressDrawEffectRules.some((r) => check(r.when)) ||
    plan.observationRules.some((r) => check(r.when))
  );
}

function buildNormalDrawContextForSeat(
  state: MatchState,
  ownerSeat: SeatIndex,
  handSeat: SeatIndex,
  liveWall: readonly TileId[]
): NormalDrawContext {
  const owner = state.seats[ownerSeat];
  const handSource = state.seats[handSeat];
  const ownerPlan = getEffectiveSeatPlan(owner.ability, getStateCatalog(state));
  const publicDoraIndicators = getDoraIndicators(state);
  const firstDoraId = state.deadWall[0];
  const firstRiichiDiscards =
    state.firstRiichiSeat !== null
      ? state.seats[state.firstRiichiSeat].discards.map((d) => d.tileId)
      : null;
  const ownerWinningWaits = getSeatWinningWaits(state, ownerSeat);
  let liveWallWinningCount = 0;
  if (ownerWinningWaits.length > 0 && liveWall.length > 0) {
    const waitSet = new Set(ownerWinningWaits);
    for (const id of liveWall) {
      if (waitSet.has(tileIdToKind(id))) {
        liveWallWinningCount += 1;
      }
    }
  }
  const protectedTileIds = new Set<TileId>();
  for (const s of state.seats) {
    if (s.ability.haiteiReservedTileId !== null) {
      protectedTileIds.add(s.ability.haiteiReservedTileId);
    }
  }
  const otherTenpaiOrRiichiExists = planUsesConditionKind(ownerPlan, 'otherTenpaiOrRiichiExists')
    ? state.seats.some((s) => s.seat !== ownerSeat && (s.isRiichi || getSeatWaits(s).length > 0))
    : false;
  return {
    isMenzen: isMenzen(handSource),
    firstDoraIndicator: firstDoraId !== undefined ? tileIdToKind(firstDoraId) : undefined,
    publicDoraIndicators,
    declaredSuit: owner.ability.declaredSuit,
    remainingCharges: owner.ability.remainingCharges,
    hand: handSource.hand,
    meldsCount: handSource.melds.length,
    nonAnkanMeldCount: handSource.melds.filter((m) => m.kind !== 'ankan').length,
    firstRiichiDiscards,
    handIndex: state.handIndex,
    mode: state.config.mode,
    seatAbility: owner.ability,
    ownerWinningWaits,
    liveWallWinningCount,
    isRiichi: owner.isRiichi,
    isIppatsu: owner.isIppatsu,
    ownerMaxIppatsuHan: getSeatMaxIppatsuHan(state, ownerSeat, ownerWinningWaits),
    structuralWaits: getSeatWaits(owner),
    waitPatternSets: getStateCatalog(state).waitPatternSets,
    isHaiteiDraw: liveWall.length === 1,
    protectedTileIds,
    ownerScore: owner.score,
    seatWind: getSeatWind(ownerSeat, state.dealerSeat),
    roundWind: state.roundWind,
    ownerMelds: owner.melds,
    ownerDiscardCount: owner.discards.length,
    ownerSeat,
    firstRiichiSeat: state.firstRiichiSeat,
    otherTenpaiOrRiichiExists,
    targetSeat: handSeat,
  };
}

function getLeaderOpponentSeat(state: MatchState, ownerSeat: SeatIndex): SeatIndex {
  let bestSeat: SeatIndex = ownerSeat === 0 ? 1 : 0;
  let bestScore = state.seats[bestSeat].score;
  for (const s of [0, 1, 2, 3] as const) {
    if (s === ownerSeat) continue;
    const sc = state.seats[s].score;
    if (sc > bestScore) {
      bestScore = sc;
      bestSeat = s;
    }
  }
  return bestSeat;
}

function finalizeRound(
  state: MatchState,
  result: RoundResult,
  newKyoutaku: number,
  actionSeat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): MatchState {
  const newScores: [number, number, number, number] = [
    state.seats[0].score + result.scoreDeltas[0],
    state.seats[1].score + result.scoreDeltas[1],
    state.seats[2].score + result.scoreDeltas[2],
    state.seats[3].score + result.scoreDeltas[3],
  ];
  const updatedSeats = state.seats.map((s, idx) => {
    let nextAbility = s.ability;
    if (result.kind === 'tsumo') {
      nextAbility = triggerSeatAbilityEvent(
        state,
        s.seat,
        s.seat === result.winnerSeat ? 'onSelfWin' : 'onOtherWin',
        s.seat === result.winnerSeat ? { winBasePoints: result.scoreResult.basePoints } : undefined
      );
    } else if (result.kind === 'ron') {
      const winnerInfo = result.winners.find((w) => w.seat === s.seat);
      if (winnerInfo) {
        nextAbility = triggerSeatAbilityEvent(state, s.seat, 'onSelfWin', {
          winBasePoints: winnerInfo.scoreResult.basePoints,
        });
      } else {
        nextAbility = triggerSeatAbilityEvent(state, s.seat, 'onOtherWin');
        if (s.seat === result.fromSeat) {
          nextAbility = applyAbilityEventTrigger({
            plan: getEffectiveSeatPlan(nextAbility, getStateCatalog(state)),
            abilityEnabled: state.config.abilityEnabled === true,
            seatAbility: nextAbility,
            event: 'onDirectDealIn',
          });
        }
      }
    }
    return {
      ...s,
      score: newScores[idx]!,
      ability: nextAbility,
    };
  }) as [SeatState, SeatState, SeatState, SeatState];

  const actionLog = [...state.actionLog, { seat: actionSeat, action }];
  const roundRecord: RoundRecord = {
    roundWind: state.roundWind,
    roundNumber: state.roundNumber,
    honba: state.honba,
    kyoutaku: newKyoutaku,
    dealerSeat: state.dealerSeat,
    doraIndicators: getDoraIndicators(state),
    uraDoraIndicators: getUraDoraIndicators(state),
    result,
    actionStartIndex: state.currentRoundActionStart,
    actionEndIndex: actionLog.length,
  };

  void events;

  return {
    ...state,
    kyoutaku: newKyoutaku,
    seats: updatedSeats,
    phase: { type: 'round_result', result },
    actionLog,
    roundHistory: [...state.roundHistory, roundRecord],
  };
}

function drawNextTileAndEnterDiscard(
  state: MatchState,
  seat: SeatIndex,
  fromDeadWall: boolean,
  pendingKandoraAfter?: boolean
): MatchState {
  let newWall = [...state.wall];
  let newDeadWall = [...state.deadWall];
  let nextAbilityRng = state.abilityRng;
  let nextAbilityLogs = state.abilityLogs;
  let drawnTileId: TileId | undefined;
  let seatAbilityUpdate: SeatState['ability'] | null = null;
  const otherAbilityUpdates = new Map<SeatIndex, SeatAbilityState>();
  const abilityEnabled = state.config.abilityEnabled === true;
  const catalog = abilityEnabled ? getStateCatalog(state) : null;

  if (fromDeadWall) {
    const targetSeat = state.seats[seat];
    const charId = targetSeat.ability.characterId;
    if (abilityEnabled && catalog && charId !== 'none') {
      const plan = getEffectiveSeatPlan(targetSeat.ability, catalog);
      if (plan.beforeRinshanDrawRules.length > 0) {
        const oppSeats: SeatIndex[] = [];
        const oppPlans = [];
        const oppContexts = [];
        for (const oIdx of [0, 1, 2, 3] as const) {
          if (oIdx === seat) continue;
          const oPlan = getEffectiveSeatPlan(state.seats[oIdx].ability, catalog);
          if (oPlan.suppressDrawEffectRules.length > 0) {
            oppSeats.push(oIdx);
            oppPlans.push(oPlan);
            oppContexts.push(buildNormalDrawContextForSeat(state, oIdx, seat, newWall));
          }
        }
        const supp = evaluateDrawSuppression({
          opponentPlans: oppPlans,
          opponentContexts: oppContexts,
          abilityEnabled,
          prng: nextAbilityRng,
          targetSeat: seat,
          targetImmuneToDrawSeal: plan.immuneToDrawSeal,
        });
        nextAbilityRng = supp.nextPrng;
        for (const idx of supp.sealedByOpponentIndices) {
          const sealerSeat = oppSeats[idx];
          if (sealerSeat !== undefined && plan.beforeRinshanDrawRules.length > 0) {
            const cur = otherAbilityUpdates.get(sealerSeat) ?? state.seats[sealerSeat].ability;
            if (!cur.sealedTargetAttempted) {
              otherAbilityUpdates.set(sealerSeat, { ...cur, sealedTargetAttempted: true });
            }
          }
        }

        if (!supp.suppressed) {
          const rinshanPool = newDeadWall.slice(10, 14);
          const res = executeBeforeRinshanDraw({
            plan,
            abilityEnabled,
            seatAbility: targetSeat.ability,
            context: buildNormalDrawContextForSeat(state, seat, seat, newWall),
            rinshanPool,
            prng: nextAbilityRng,
          });
          newDeadWall = [...newDeadWall.slice(0, 10), ...res.nextWall];
          nextAbilityRng = res.nextPrng;
          if (res.targeted) {
            nextAbilityLogs = [
              ...nextAbilityLogs,
              {
                seat,
                characterId: charId,
                roundIndex: state.roundHistory.length,
                targeted: res.targeted,
                hit: res.hit,
                swapped: res.swapped,
              },
            ];
          }
          if (res.nextAbilityState !== targetSeat.ability) {
            seatAbilityUpdate = res.nextAbilityState;
          }
        }
      }
    }

    drawnTileId = newDeadWall[10];
    const repl = newWall.pop();
    if (drawnTileId === undefined || repl === undefined) {
      throw new Error('영상패 보충에 실패했습니다.');
    }
    newDeadWall = [...newDeadWall.slice(0, 10), ...newDeadWall.slice(11), repl];
  } else {
    const targetSeat = state.seats[seat];
    const charId = targetSeat.ability.characterId;

    if (abilityEnabled && catalog && charId !== 'none') {
      const plan = getEffectiveSeatPlan(targetSeat.ability, catalog);
      const oppSeats: SeatIndex[] = [];
      const oppPlans = [];
      const oppContexts = [];
      for (const oIdx of [0, 1, 2, 3] as const) {
        if (oIdx === seat) continue;
        const oPlan = getEffectiveSeatPlan(state.seats[oIdx].ability, catalog);
        if (oPlan.suppressDrawEffectRules.length > 0) {
          oppSeats.push(oIdx);
          oppPlans.push(oPlan);
          oppContexts.push(buildNormalDrawContextForSeat(state, oIdx, seat, newWall));
        }
      }
      const supp = evaluateDrawSuppression({
        opponentPlans: oppPlans,
        opponentContexts: oppContexts,
        abilityEnabled,
        prng: nextAbilityRng,
        targetSeat: seat,
        targetImmuneToDrawSeal: plan.immuneToDrawSeal,
      });
      nextAbilityRng = supp.nextPrng;
      for (const idx of supp.sealedByOpponentIndices) {
        const sealerSeat = oppSeats[idx];
        const hasOwnerDrawRule = plan.beforeNormalDrawRules.some((r) => (r.subject ?? 'owner') === 'owner');
        if (sealerSeat !== undefined && hasOwnerDrawRule) {
          const cur = otherAbilityUpdates.get(sealerSeat) ?? state.seats[sealerSeat].ability;
          if (!cur.sealedTargetAttempted) {
            otherAbilityUpdates.set(sealerSeat, { ...cur, sealedTargetAttempted: true });
          }
        }
      }

      if (!supp.suppressed) {
        const res = executeBeforeNormalDraw({
          plan,
          abilityEnabled,
          seatAbility: targetSeat.ability,
          context: buildNormalDrawContextForSeat(state, seat, seat, newWall),
          wall: newWall,
          prng: nextAbilityRng,
          subjectFilter: 'owner',
        });
        newWall = res.nextWall;
        nextAbilityRng = res.nextPrng;

        if (res.targeted) {
          nextAbilityLogs = [
            ...nextAbilityLogs,
            {
              seat,
              characterId: charId,
              roundIndex: state.roundHistory.length,
              targeted: res.targeted,
              hit: res.hit,
              swapped: res.swapped,
            },
          ];
        }

        if (res.nextAbilityState !== targetSeat.ability) {
          seatAbilityUpdate = res.nextAbilityState;
        }
      } else if (targetSeat.ability.haiteiReservedTileId !== null) {
        seatAbilityUpdate = { ...targetSeat.ability, haiteiReservedTileId: null };
      }
    }

    if (abilityEnabled && catalog) {
      for (const otherIdx of [0, 1, 2, 3] as const) {
        if (otherIdx === seat) continue;
        const otherSeat = state.seats[otherIdx];
        const otherPlan = getEffectiveSeatPlan(otherSeat.ability, catalog);
        const hasOtherRules = otherPlan.beforeNormalDrawRules.some(
          (r) =>
            r.subject === 'others' ||
            r.subject === 'leader' ||
            r.subject === 'firstRiichi' ||
            r.subject === 'duelTarget'
        );
        if (!hasOtherRules) continue;

        const baseOtherCtx = buildNormalDrawContextForSeat(state, otherIdx, seat, newWall);

        let curOtherAbility = otherAbilityUpdates.get(otherIdx) ?? otherSeat.ability;
        const othersRes = executeBeforeNormalDraw({
          plan: otherPlan,
          abilityEnabled,
          seatAbility: curOtherAbility,
          context: { ...baseOtherCtx, seatAbility: curOtherAbility },
          wall: newWall,
          prng: nextAbilityRng,
          subjectFilter: 'others',
        });
        newWall = othersRes.nextWall;
        nextAbilityRng = othersRes.nextPrng;
        curOtherAbility = othersRes.nextAbilityState;
        if (othersRes.targeted) {
          nextAbilityLogs = [
            ...nextAbilityLogs,
            {
              seat: otherIdx,
              characterId: otherSeat.ability.characterId,
              roundIndex: state.roundHistory.length,
              targeted: othersRes.targeted,
              hit: othersRes.hit,
              swapped: othersRes.swapped,
            },
          ];
        }

        if (getLeaderOpponentSeat(state, otherIdx) === seat) {
          const leaderRes = executeBeforeNormalDraw({
            plan: otherPlan,
            abilityEnabled,
            seatAbility: curOtherAbility,
            context: { ...baseOtherCtx, seatAbility: curOtherAbility },
            wall: newWall,
            prng: nextAbilityRng,
            subjectFilter: 'leader',
          });
          newWall = leaderRes.nextWall;
          nextAbilityRng = leaderRes.nextPrng;
          curOtherAbility = leaderRes.nextAbilityState;
          if (leaderRes.targeted) {
            nextAbilityLogs = [
              ...nextAbilityLogs,
              {
                seat: otherIdx,
                characterId: otherSeat.ability.characterId,
                roundIndex: state.roundHistory.length,
                targeted: leaderRes.targeted,
                hit: leaderRes.hit,
                swapped: leaderRes.swapped,
              },
            ];
          }
        }

        if (state.firstRiichiSeat !== null && state.firstRiichiSeat === seat) {
          const firstRiichiRes = executeBeforeNormalDraw({
            plan: otherPlan,
            abilityEnabled,
            seatAbility: curOtherAbility,
            context: { ...baseOtherCtx, seatAbility: curOtherAbility },
            wall: newWall,
            prng: nextAbilityRng,
            subjectFilter: 'firstRiichi',
          });
          newWall = firstRiichiRes.nextWall;
          nextAbilityRng = firstRiichiRes.nextPrng;
          curOtherAbility = firstRiichiRes.nextAbilityState;
          if (firstRiichiRes.targeted) {
            nextAbilityLogs = [
              ...nextAbilityLogs,
              {
                seat: otherIdx,
                characterId: otherSeat.ability.characterId,
                roundIndex: state.roundHistory.length,
                targeted: firstRiichiRes.targeted,
                hit: firstRiichiRes.hit,
                swapped: firstRiichiRes.swapped,
              },
            ];
          }
        }

        if (
          curOtherAbility.duelTargetSeat === seat &&
          curOtherAbility.duelRemainingDraws > 0
        ) {
          const duelRes = executeBeforeNormalDraw({
            plan: otherPlan,
            abilityEnabled,
            seatAbility: curOtherAbility,
            context: { ...baseOtherCtx, seatAbility: curOtherAbility },
            wall: newWall,
            prng: nextAbilityRng,
            subjectFilter: 'duelTarget',
          });
          newWall = duelRes.nextWall;
          nextAbilityRng = duelRes.nextPrng;
          curOtherAbility = duelRes.nextAbilityState;
          if (duelRes.targeted) {
            nextAbilityLogs = [
              ...nextAbilityLogs,
              {
                seat: otherIdx,
                characterId: otherSeat.ability.characterId,
                roundIndex: state.roundHistory.length,
                targeted: duelRes.targeted,
                hit: duelRes.hit,
                swapped: duelRes.swapped,
              },
            ];
          }
        }

        if (curOtherAbility !== otherSeat.ability) {
          otherAbilityUpdates.set(otherIdx, curOtherAbility);
        }
      }

      // Koromo physical haitei reservation (keeps tile in wall[wall.length - 1] without duplication)
      if (newWall.length >= 2) {
        const haiteiSeat = ((seat + newWall.length - 1) % 4) as SeatIndex;
        const protectedSet = new Set<TileId>();
        for (const sIdx of [0, 1, 2, 3] as const) {
          const ab = otherAbilityUpdates.get(sIdx) ?? (sIdx === seat ? seatAbilityUpdate : null) ?? state.seats[sIdx].ability;
          if (ab.haiteiReservedTileId !== null) protectedSet.add(ab.haiteiReservedTileId);
        }
        for (const sIdx of [0, 1, 2, 3] as const) {
          const st = state.seats[sIdx];
          const sPlan = getEffectiveSeatPlan(st.ability, catalog);
          const hasHaiteiRule = sPlan.beforeNormalDrawRules.some((r) =>
            r.when.some((w) => w.kind === 'isHaiteiDraw')
          );
          if (!hasHaiteiRule) continue;

          let curAb =
            otherAbilityUpdates.get(sIdx) ??
            (sIdx === seat ? seatAbilityUpdate : null) ??
            st.ability;
          const waits = getSeatWinningWaits(state, sIdx);
          const waitSet = new Set(waits);

          if (curAb.haiteiReservedTileId !== null) {
            const stillInWall = newWall.includes(curAb.haiteiReservedTileId);
            const stillValidWait = waitSet.has(tileIdToKind(curAb.haiteiReservedTileId));
            if (!stillInWall || !stillValidWait || haiteiSeat !== sIdx) {
              protectedSet.delete(curAb.haiteiReservedTileId);
              curAb = { ...curAb, haiteiReservedTileId: null };
              if (sIdx === seat) seatAbilityUpdate = curAb;
              else otherAbilityUpdates.set(sIdx, curAb);
            }
          }

          if (curAb.haiteiReservedTileId === null && haiteiSeat === sIdx && waits.length > 0) {
            const lastIdx = newWall.length - 1;
            const lastTile = newWall[lastIdx]!;
            if (waitSet.has(tileIdToKind(lastTile))) {
              curAb = { ...curAb, haiteiReservedTileId: lastTile };
              protectedSet.add(lastTile);
            } else {
              const candIdx = newWall.findIndex(
                (id, idx) =>
                  idx > 0 &&
                  idx < lastIdx &&
                  !protectedSet.has(id) &&
                  waitSet.has(tileIdToKind(id))
              );
              if (candIdx !== -1 && !protectedSet.has(lastTile)) {
                const reservedTile = newWall[candIdx]!;
                const swappedWall = [...newWall];
                swappedWall[candIdx] = lastTile;
                swappedWall[lastIdx] = reservedTile;
                newWall = swappedWall;
                curAb = { ...curAb, haiteiReservedTileId: reservedTile };
                protectedSet.add(reservedTile);
              }
            }
            if (sIdx === seat) seatAbilityUpdate = curAb;
            else otherAbilityUpdates.set(sIdx, curAb);
          }
        }
      }
    }

    drawnTileId = newWall[0];
    newWall = newWall.slice(1);
    if (drawnTileId === undefined) {
      throw new Error('패산이 비어 쯔모할 수 없습니다.');
    }
  }

  const updatedSeats = state.seats.map((s, idx) => {
    if (idx === seat) {
      return {
        ...s,
        hand: sortTileIds([...s.hand, drawnTileId]),
        ability: seatAbilityUpdate ?? s.ability,
      };
    }
    const otherAbility = otherAbilityUpdates.get(idx as SeatIndex);
    return otherAbility !== undefined ? { ...s, ability: otherAbility } : s;
  }) as [SeatState, SeatState, SeatState, SeatState];

  void pendingKandoraAfter;

  return {
    ...state,
    wall: newWall,
    deadWall: newDeadWall,
    seats: updatedSeats,
    abilityRng: nextAbilityRng,
    abilityLogs: nextAbilityLogs,
    phase: {
      type: 'discard',
      turnSeat: seat,
      drawnTileId,
      isRinshan: fromDeadWall,
      kuikaeForbiddenKinds: [],
    },
    turnCount: state.turnCount + 1,
  };
}

function resolveExhaustiveDraw(
  state: MatchState,
  actionSeat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): MatchState {
  const tenpaiSeats: SeatIndex[] = [];
  for (let i = 0; i < 4; i += 1) {
    const s = i as SeatIndex;
    if (getSeatWaits(state.seats[s]).length > 0) {
      tenpaiSeats.push(s);
    }
  }

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  if (tenpaiSeats.length > 0 && tenpaiSeats.length < 4) {
    const winEach = 3000 / tenpaiSeats.length;
    const loseEach = 3000 / (4 - tenpaiSeats.length);
    for (let i = 0; i < 4; i += 1) {
      const s = i as SeatIndex;
      deltas[s] = tenpaiSeats.includes(s) ? winEach : -loseEach;
    }
  }

  const newScores: [number, number, number, number] = [
    state.seats[0].score + deltas[0],
    state.seats[1].score + deltas[1],
    state.seats[2].score + deltas[2],
    state.seats[3].score + deltas[3],
  ];
  const dealerContinues = tenpaiSeats.includes(state.dealerSeat);
  const matchEnds = checkMatchEndsAfterRound(state, newScores, dealerContinues);

  events.push({ type: 'exhaustive_draw', message: '황패유국입니다.' });
  return finalizeRound(
    state,
    {
      kind: 'exhaustive_draw',
      tenpaiSeats,
      scoreDeltas: deltas,
      dealerContinues,
      matchEnds,
    },
    state.kyoutaku,
    actionSeat,
    action,
    events
  );
}

function resolveAbortiveDraw(
  state: MatchState,
  reason: 'kyuushu' | 'suufon_renda' | 'suucha_riichi' | 'suukan_sanra' | 'triple_ron',
  reasonLabel: string,
  actionSeat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): MatchState {
  events.push({ type: 'abortive_draw', message: `${reasonLabel}(으)로 유국되었습니다.` });
  return finalizeRound(
    state,
    {
      kind: 'abortive_draw',
      reason,
      reasonLabel,
      scoreDeltas: [0, 0, 0, 0],
      dealerContinues: true,
      matchEnds: false,
    },
    state.kyoutaku,
    actionSeat,
    action,
    events
  );
}

function checkSuufonRenda(state: MatchState): boolean {
  if (state.anyCallsMade) return false;
  const firstKinds: TileKind[] = [];
  for (let i = 0; i < 4; i += 1) {
    const d = state.seats[i]!.discards;
    if (d.length !== 1) return false;
    const k = tileIdToKind(d[0]!.tileId);
    if (k < 27 || k > 30) return false;
    firstKinds.push(k);
  }
  return firstKinds.every((k) => k === firstKinds[0]);
}

function checkSuukanSanra(state: MatchState): boolean {
  if (state.kanCount < 4) return false;
  const seatsWithKan = state.seats.filter((s) =>
    s.melds.some((m) => m.kind === 'ankan' || m.kind === 'minkan' || m.kind === 'kakan')
  ).length;
  return seatsWithKan >= 2;
}

function advanceAfterNoCall(
  state: MatchState,
  fromSeat: SeatIndex,
  isRiichiDiscard: boolean,
  actionSeat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): MatchState {
  let working = state;

  // Finalize riichi declaration if discard passed without ron
  if (isRiichiDiscard) {
    const s = working.seats[fromSeat];
    const isDouble = !s.firstTurnPassed && !working.anyCallsMade;
    const isFirstRiichi = working.firstRiichiSeat === null;
    const updatedSeats = working.seats.map((seatState, idx) =>
      idx === fromSeat
        ? {
            ...seatState,
            score: seatState.score - 1000,
            isRiichi: true,
            isDoubleRiichi: isDouble,
            riichiTurn: seatState.discards.length - 1,
            isIppatsu: true,
            ...(isFirstRiichi
              ? { ability: triggerSeatAbilityEvent(working, fromSeat, 'onFirstRiichiConfirmed') }
              : {}),
          }
        : !isFirstRiichi
          ? {
              ...seatState,
              ability: triggerSeatAbilityEvent(
                working,
                idx as SeatIndex,
                'onOpponentChasingRiichiConfirmed',
                { actorSeat: fromSeat }
              ),
            }
          : seatState
    ) as [SeatState, SeatState, SeatState, SeatState];
    working = {
      ...working,
      kyoutaku: working.kyoutaku + 1,
      firstRiichiSeat: working.firstRiichiSeat ?? fromSeat,
      seats: updatedSeats,
    };
    events.push({ type: 'riichi_accepted', seat: fromSeat, message: '리치가 성립했습니다.' });

    // 4-riichi abortive draw
    if (working.seats.every((st) => st.isRiichi)) {
      return resolveAbortiveDraw(working, 'suucha_riichi', '사가리치', actionSeat, action, events);
    }
  }

  // Reveal pending kandora (from minkan/kakan)
  if (working.pendingKandora > 0) {
    working = {
      ...working,
      doraCount: Math.min(5, working.doraCount + working.pendingKandora),
      pendingKandora: 0,
    };
  }

  if (checkSuufonRenda(working)) {
    return resolveAbortiveDraw(working, 'suufon_renda', '사풍연타', actionSeat, action, events);
  }
  if (checkSuukanSanra(working)) {
    return resolveAbortiveDraw(working, 'suukan_sanra', '사깡산료', actionSeat, action, events);
  }

  if (working.wall.length === 0) {
    return resolveExhaustiveDraw(working, actionSeat, action, events);
  }

  const next = nextSeat(fromSeat);
  const drawn = drawNextTileAndEnterDiscard(working, next, false);
  return {
    ...drawn,
    actionLog: [...working.actionLog, { seat: actionSeat, action }],
  };
}

function resolveRonWinners(
  state: MatchState,
  fromSeat: SeatIndex,
  tileId: TileId,
  winnerSeats: SeatIndex[],
  isChankan: boolean,
  actionSeat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): MatchState {
  if (winnerSeats.length >= 3) {
    return resolveAbortiveDraw(state, 'triple_ron', '트리플 론', actionSeat, action, events);
  }

  // Sort by counter-clockwise order from fromSeat (head-bump priority)
  const ordered = [...winnerSeats].sort(
    (a, b) => ((a - fromSeat + 4) % 4) - ((b - fromSeat + 4) % 4)
  );

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const winners: RonWinnerInfo[] = [];
  const fromSeatBasePayments: number[] = [];
  const kyoutakuBonuses: number[] = [];
  const paoPayments: Array<{ readonly paoSeat: SeatIndex; readonly amount: number } | null> = [];

  ordered.forEach((wSeat, idx) => {
    const isHeadBump = idx === 0;
    const ctx = buildWinContext(state, wSeat, {
      isTsumo: false,
      isChankan,
      isHoutei: !isChankan && state.wall.length === 0,
    });
    const scoreRes = evaluateWinningHand(
      state.seats[wSeat].hand,
      state.seats[wSeat].melds,
      tileId,
      ctx
    );
    if (!scoreRes) {
      throw new Error('론 판정 중 유효한 역을 찾지 못했습니다.');
    }

    const baseRon = scoreRes.payments.ron ?? 0;
    const honbaBonus = isHeadBump ? state.honba * 300 : 0;
    const kyoutakuBonus = isHeadBump ? state.kyoutaku * 1000 : 0;

    const paoSeat =
      scoreRes.yakumanCount > 0
        ? getPaoSeatForWin(
            state.seats[wSeat],
            scoreRes.yaku.map((y) => y.id)
          )
        : null;

    if (paoSeat !== null && paoSeat !== fromSeat) {
      const half = baseRon / 2;
      paoPayments.push({ paoSeat, amount: half });
      fromSeatBasePayments.push(half + honbaBonus);
    } else {
      paoPayments.push(null);
      fromSeatBasePayments.push(baseRon + honbaBonus);
    }
    kyoutakuBonuses.push(kyoutakuBonus);

    winners.push({
      seat: wSeat,
      scoreResult: scoreRes,
      scoreDelta: baseRon + honbaBonus + kyoutakuBonus,
      paoSeat,
    });
  });

  const loserPlan = getEffectiveSeatPlan(
    state.seats[fromSeat].ability,
    getStateCatalog(state)
  );
  const protection = applyRonSettlementProtection({
    loserPlan,
    loserScore: state.seats[fromSeat].score,
    abilityEnabled: state.config.abilityEnabled === true,
    baseWinnerPayments: fromSeatBasePayments,
  });

  deltas[fromSeat] -= protection.totalFromLoser;
  ordered.forEach((wSeat, idx) => {
    const pao = paoPayments[idx];
    if (pao) {
      deltas[pao.paoSeat] -= pao.amount;
    }
    const gain =
      (protection.adjustedPayments[idx] ?? 0) + (pao?.amount ?? 0) + (kyoutakuBonuses[idx] ?? 0);
    deltas[wSeat] += gain;
    winners[idx] = {
      ...winners[idx]!,
      scoreDelta: gain,
    };
  });

  const newScores: [number, number, number, number] = [
    state.seats[0].score + deltas[0],
    state.seats[1].score + deltas[1],
    state.seats[2].score + deltas[2],
    state.seats[3].score + deltas[3],
  ];
  const dealerContinues = ordered.includes(state.dealerSeat);
  const matchEnds = checkMatchEndsAfterRound(state, newScores, dealerContinues);

  events.push({ type: 'ron', message: '론 화료!' });
  return finalizeRound(
    state,
    {
      kind: 'ron',
      fromSeat,
      winningTileId: tileId,
      winners,
      scoreDeltas: deltas,
      dealerContinues,
      matchEnds,
    },
    0,
    actionSeat,
    action,
    events
  );
}

function updatePaoOnMeld(
  seatState: SeatState,
  newMeld: Meld,
  fromSeat: SeatIndex
): SeatState['pao'] {
  const kind = tileIdToKind(newMeld.tiles[0]);
  const allMelds = [...seatState.melds, newMeld];
  let daisangen = seatState.pao.daisangen;
  let daisuushii = seatState.pao.daisuushii;

  if (kind >= 31 && kind <= 33 && daisangen === null) {
    const dragonCount = allMelds.filter((m) => {
      const k = tileIdToKind(m.tiles[0]);
      return k >= 31 && k <= 33;
    }).length;
    if (dragonCount === 3) daisangen = fromSeat;
  }

  if (kind >= 27 && kind <= 30 && daisuushii === null) {
    const windCount = allMelds.filter((m) => {
      const k = tileIdToKind(m.tiles[0]);
      return k >= 27 && k <= 30;
    }).length;
    if (windCount === 4) daisuushii = fromSeat;
  }

  return { daisangen, daisuushii };
}

function computeKuikaeForChi(
  tiles: readonly [TileId, TileId],
  calledId: TileId
): TileKind[] {
  const calledKind = tileIdToKind(calledId);
  const kinds = [...tiles.map(tileIdToKind), calledKind].sort((a, b) => a - b);
  const forbidden: TileKind[] = [calledKind];
  const minK = kinds[0]!;
  const maxK = kinds[2]!;
  if (calledKind === minK && maxK % 9 < 8) {
    forbidden.push(maxK + 1);
  } else if (calledKind === maxK && minK % 9 > 0) {
    forbidden.push(minK - 1);
  }
  return forbidden;
}

function executeCallMeld(
  state: MatchState,
  callerSeat: SeatIndex,
  fromSeat: SeatIndex,
  discardedTileId: TileId,
  isRiichiDiscard: boolean,
  callAction: Extract<PlayerAction, { type: 'chi' | 'pon' | 'minkan' }>,
  actionSeat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): MatchState {
  let working = state;

  // Finalize riichi if discard was a riichi declaration (called by chi/pon/minkan, so riichi still succeeds!)
  if (isRiichiDiscard) {
    const s = working.seats[fromSeat];
    const isDouble = !s.firstTurnPassed && !working.anyCallsMade;
    const isFirstRiichi = working.firstRiichiSeat === null;
    const updated = working.seats.map((st, idx) =>
      idx === fromSeat
        ? {
            ...st,
            score: st.score - 1000,
            isRiichi: true,
            isDoubleRiichi: isDouble,
            riichiTurn: st.discards.length - 1,
            isIppatsu: true,
          }
        : !isFirstRiichi
          ? {
              ...st,
              ability: triggerSeatAbilityEvent(
                working,
                idx as SeatIndex,
                'onOpponentChasingRiichiConfirmed',
                { actorSeat: fromSeat }
              ),
            }
          : st
    ) as [SeatState, SeatState, SeatState, SeatState];
    working = {
      ...working,
      kyoutaku: working.kyoutaku + 1,
      firstRiichiSeat: working.firstRiichiSeat ?? fromSeat,
      seats: updated,
    };
  }

  const caller = working.seats[callerSeat];
  const rel = relativeSeat(fromSeat, callerSeat);
  let newMeld: Meld;
  let removedFromHand: TileId[];
  let kuikaeForbiddenKinds: TileKind[] = [];

  if (callAction.type === 'chi') {
    newMeld = {
      kind: 'chi',
      tiles: [discardedTileId, callAction.tiles[0], callAction.tiles[1]],
      calledTileId: discardedTileId,
      fromRelative: 3,
    };
    removedFromHand = [...callAction.tiles];
    kuikaeForbiddenKinds = computeKuikaeForChi(callAction.tiles, discardedTileId);
  } else if (callAction.type === 'pon') {
    newMeld = {
      kind: 'pon',
      tiles: [discardedTileId, callAction.tiles[0], callAction.tiles[1]],
      calledTileId: discardedTileId,
      fromRelative: rel,
    };
    removedFromHand = [...callAction.tiles];
    kuikaeForbiddenKinds = [tileIdToKind(discardedTileId)];
  } else {
    const matching = caller.hand.filter(
      (id) => tileIdToKind(id) === tileIdToKind(discardedTileId)
    );
    newMeld = {
      kind: 'minkan',
      tiles: [discardedTileId, matching[0]!, matching[1]!, matching[2]!],
      calledTileId: discardedTileId,
      fromRelative: rel,
    };
    removedFromHand = matching.slice(0, 3);
  }

  const newPao = updatePaoOnMeld(caller, newMeld, fromSeat);

  // Mark discard as called and clear everyone's ippatsu
  const updatedSeats = working.seats.map((st, idx) => {
    let nextDiscards = st.discards;
    if (idx === fromSeat && nextDiscards.length > 0) {
      const last = nextDiscards[nextDiscards.length - 1]!;
      nextDiscards = [
        ...nextDiscards.slice(0, -1),
        { ...last, calledBySeat: callerSeat },
      ];
    }
    if (idx === callerSeat) {
      const removeSet = new Set(removedFromHand);
      return {
        ...st,
        hand: sortTileIds(st.hand.filter((id) => !removeSet.has(id))),
        melds: [...st.melds, newMeld],
        discards: nextDiscards,
        isIppatsu: false,
        furitenTemp: false,
        pao: newPao,
      };
    }
    return {
      ...st,
      discards: nextDiscards,
      isIppatsu: false,
    };
  }) as [SeatState, SeatState, SeatState, SeatState];

  working = {
    ...working,
    seats: updatedSeats,
    anyCallsMade: true,
    pendingKandora: callAction.type === 'minkan' ? working.pendingKandora + 1 : working.pendingKandora,
    kanCount: callAction.type === 'minkan' ? working.kanCount + 1 : working.kanCount,
  };

  const confirmedMeldKind = callAction.type === 'minkan' ? 'daiminkan' : callAction.type;
  const callerAbilityAfterMeld = triggerSeatAbilityEvent(
    working,
    callerSeat,
    'onMeldConfirmed',
    { meldKind: confirmedMeldKind }
  );
  if (callerAbilityAfterMeld !== working.seats[callerSeat].ability) {
    working = {
      ...working,
      seats: working.seats.map((st, idx) =>
        idx === callerSeat ? { ...st, ability: callerAbilityAfterMeld } : st
      ) as [SeatState, SeatState, SeatState, SeatState],
    };
  }
  if (confirmedMeldKind === 'daiminkan') {
    working = {
      ...working,
      seats: working.seats.map((st, idx) =>
        idx !== callerSeat
          ? { ...st, ability: triggerSeatAbilityEvent(working, idx as SeatIndex, 'onOpponentKanConfirmed') }
          : st
      ) as [SeatState, SeatState, SeatState, SeatState],
    };
  }

  events.push({
    type: callAction.type,
    seat: callerSeat,
    tileId: discardedTileId,
    message: `${callAction.type === 'chi' ? '치' : callAction.type === 'pon' ? '퐁' : '깡'} 선언`,
  });

  if (callAction.type === 'minkan') {
    const drawn = drawNextTileAndEnterDiscard(working, callerSeat, true);
    return {
      ...drawn,
      actionLog: [...working.actionLog, { seat: actionSeat, action }],
    };
  }

  return {
    ...working,
    phase: {
      type: 'discard',
      turnSeat: callerSeat,
      drawnTileId: null,
      isRinshan: false,
      kuikaeForbiddenKinds,
    },
    actionLog: [...working.actionLog, { seat: actionSeat, action }],
  };
}

function markTempAndRiichiFuritenForPass(
  state: MatchState,
  passedSeats: readonly SeatIndex[],
  tileId: TileId,
  isChankan: boolean
): MatchState {
  if (passedSeats.length === 0) return state;
  const updatedSeats = state.seats.map((st, idx) => {
    const s = idx as SeatIndex;
    if (!passedSeats.includes(s)) return st;
    const ctx = buildWinContext(state, s, {
      isTsumo: false,
      isChankan,
      isHoutei: !isChankan && state.wall.length === 0,
    });
    const couldRon = evaluateWinningHand(st.hand, st.melds, tileId, ctx) !== null;
    if (!couldRon) return st;
    return {
      ...st,
      furitenTemp: true,
      furitenRiichi: st.isRiichi ? true : st.furitenRiichi,
    };
  }) as [SeatState, SeatState, SeatState, SeatState];
  return { ...state, seats: updatedSeats };
}

function stepDiscardPhase(
  state: MatchState,
  seat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): StepResult {
  if (state.phase.type !== 'discard') {
    return { ok: false, reason: '타패 단계가 아닙니다.' };
  }
  const drawnId = state.phase.drawnTileId;
  const seatState = state.seats[seat];

  if (action.type === 'tsumo') {
    if (drawnId === null) {
      return { ok: false, reason: '쯔모한 패가 없습니다.' };
    }
    const handWithoutDrawn = seatState.hand.filter((id) => id !== drawnId);
    const isTenhou = !seatState.firstTurnPassed && !state.anyCallsMade && seat === state.dealerSeat;
    const isChiihou = !seatState.firstTurnPassed && !state.anyCallsMade && seat !== state.dealerSeat;
    const isHaitei = state.wall.length === 0 && !state.phase.isRinshan;
    const ctx = buildWinContext(state, seat, {
      isTsumo: true,
      isRinshan: state.phase.isRinshan,
      isHaitei,
      isTenhou,
      isChiihou,
    });
    const scoreRes = evaluateWinningHand(handWithoutDrawn, seatState.melds, drawnId, ctx);
    if (!scoreRes) {
      return { ok: false, reason: '화료 조건(역)을 만족하지 않습니다.' };
    }

    const deltas: [number, number, number, number] = [0, 0, 0, 0];
    const paoSeat =
      scoreRes.yakumanCount > 0
        ? getPaoSeatForWin(
            seatState,
            scoreRes.yaku.map((y) => y.id)
          )
        : null;

    if (paoSeat !== null) {
      const total = scoreRes.payments.totalFromLosers + state.honba * 300;
      deltas[paoSeat] -= total;
      deltas[seat] += total + state.kyoutaku * 1000;
    } else {
      for (const s of [0, 1, 2, 3] as const) {
        if (s === seat) continue;
        const pay =
          s === state.dealerSeat
            ? (scoreRes.payments.tsumoDealer ?? 0)
            : (scoreRes.payments.tsumoNonDealer ?? 0);
        const totalPay = pay + state.honba * 100;
        deltas[s] -= totalPay;
        deltas[seat] += totalPay;
      }
      deltas[seat] += state.kyoutaku * 1000;
    }

    const newScores: [number, number, number, number] = [
      state.seats[0].score + deltas[0],
      state.seats[1].score + deltas[1],
      state.seats[2].score + deltas[2],
      state.seats[3].score + deltas[3],
    ];
    const dealerContinues = seat === state.dealerSeat;
    const matchEnds = checkMatchEndsAfterRound(state, newScores, dealerContinues);

    events.push({ type: 'tsumo', seat, tileId: drawnId, message: '쯔모 화료!' });
    return {
      ok: true,
      state: finalizeRound(
        state,
        {
          kind: 'tsumo',
          winnerSeat: seat,
          winningTileId: drawnId,
          scoreResult: scoreRes,
          paoSeat,
          scoreDeltas: deltas,
          dealerContinues,
          matchEnds,
        },
        0,
        seat,
        action,
        events
      ),
      events,
    };
  }

  if (action.type === 'declare_suit') {
    const seatPlan = getEffectiveSeatPlan(state.seats[seat].ability, getStateCatalog(state));
    const updatedSeats = state.seats.map((st, idx) =>
      idx === seat
        ? {
            ...st,
            ability: applyDeclareSuitWithPlan({
              plan: seatPlan,
              seatAbility: st.ability,
              suit: action.suit,
            }),
          }
        : st
    ) as [SeatState, SeatState, SeatState, SeatState];
    const suitLabel = action.suit === 'm' ? '만수' : action.suit === 'p' ? '통수' : '삭수';
    events.push({
      type: 'declare_suit',
      seat,
      message: `${seatPlan.name}: ${suitLabel} 선언`,
    });
    return {
      ok: true,
      state: {
        ...state,
        seats: updatedSeats,
        actionLog: [...state.actionLog, { seat, action }],
      },
      events,
    };
  }

  if (action.type === 'seal_target') {
    const seatPlan = getEffectiveSeatPlan(state.seats[seat].ability, getStateCatalog(state));
    const updatedSeats = state.seats.map((st, idx) =>
      idx === seat
        ? {
            ...st,
            ability: applySealTargetWithPlan({
              plan: seatPlan,
              seatAbility: st.ability,
              targetSeat: action.targetSeat,
            }),
          }
        : st
    ) as [SeatState, SeatState, SeatState, SeatState];
    events.push({
      type: 'seal_target',
      seat,
      message: `${seatPlan.name}: 좌석 ${action.targetSeat + 1} 표적 봉인`,
    });
    return {
      ok: true,
      state: {
        ...state,
        seats: updatedSeats,
        actionLog: [...state.actionLog, { seat, action }],
      },
      events,
    };
  }

  if (action.type === 'abandon_goal') {
    const updatedSeats = state.seats.map((st, idx) =>
      idx === seat
        ? {
            ...st,
            ability: {
              ...st.ability,
              activeGoal: null,
            },
          }
        : st
    ) as [SeatState, SeatState, SeatState, SeatState];
    events.push({
      type: 'abandon_goal',
      seat,
      message: '목표 패형을 포기하고 일반 진행으로 전환했습니다.',
    });
    return {
      ok: true,
      state: {
        ...state,
        seats: updatedSeats,
        actionLog: [...state.actionLog, { seat, action }],
      },
      events,
    };
  }

  if (action.type === 'kyuushu') {
    return {
      ok: true,
      state: resolveAbortiveDraw(state, 'kyuushu', '구종구패', seat, action, events),
      events,
    };
  }

  if (action.type === 'ankan') {
    const tiles = seatState.hand.filter((id) => tileIdToKind(id) === action.kind);
    const newMeld: Meld = {
      kind: 'ankan',
      tiles: [tiles[0]!, tiles[1]!, tiles[2]!, tiles[3]!],
    };
    const removeSet = new Set(tiles);
    const updatedSeats = state.seats.map((st, idx) =>
      idx === seat
        ? {
            ...st,
            hand: sortTileIds(st.hand.filter((id) => !removeSet.has(id))),
            melds: [...st.melds, newMeld],
            isIppatsu: false,
            firstTurnPassed: true,
          }
        : { ...st, isIppatsu: false }
    ) as [SeatState, SeatState, SeatState, SeatState];

    // Check chankan for kokushi
    const working: MatchState = {
      ...state,
      seats: updatedSeats,
      kanCount: state.kanCount + 1,
      doraCount: Math.min(5, state.doraCount + 1), // 안깡은 즉시 공개
    };
    const sampleTileId = tiles[0]!;
    const pendingSeats: SeatIndex[] = [];
    for (let offset = 1; offset <= 3; offset += 1) {
      const other = ((seat + offset) % 4) as SeatIndex;
      const candidateState: MatchState = {
        ...working,
        phase: {
          type: 'kan_response',
          fromSeat: seat,
          kanKind: 'ankan',
          tileId: sampleTileId,
          pendingSeats: [other],
          responses: {},
        },
      };
      if (getKanResponseLegalActions(candidateState, other).length > 0) {
        pendingSeats.push(other);
      }
    }

    events.push({ type: 'ankan', seat, tileId: sampleTileId, message: '안깡 선언' });
    if (pendingSeats.length > 0) {
      return {
        ok: true,
        state: {
          ...working,
          phase: {
            type: 'kan_response',
            fromSeat: seat,
            kanKind: 'ankan',
            tileId: sampleTileId,
            pendingSeats,
            responses: {},
          },
          actionLog: [...working.actionLog, { seat, action }],
        },
        events,
      };
    }
    const confirmedWorking: MatchState = {
      ...working,
      seats: working.seats.map((st, idx) =>
        idx === seat
          ? { ...st, ability: triggerSeatAbilityEvent(working, seat, 'onMeldConfirmed', { meldKind: 'ankan' }) }
          : { ...st, ability: triggerSeatAbilityEvent(working, idx as SeatIndex, 'onOpponentKanConfirmed') }
      ) as [SeatState, SeatState, SeatState, SeatState],
    };
    const nextState = drawNextTileAndEnterDiscard(confirmedWorking, seat, true);
    return {
      ok: true,
      state: { ...nextState, actionLog: [...confirmedWorking.actionLog, { seat, action }] },
      events,
    };
  }

  if (action.type === 'kakan') {
    const addedId = action.tileId;
    const ponKind = tileIdToKind(addedId);
    const updatedMelds = seatState.melds.map((m) => {
      if (m.kind === 'pon' && tileIdToKind(m.tiles[0]) === ponKind) {
        return {
          kind: 'kakan' as const,
          tiles: [m.tiles[0], m.tiles[1], m.tiles[2], addedId] as const,
          calledTileId: m.calledTileId,
          addedTileId: addedId,
          fromRelative: m.fromRelative,
        };
      }
      return m;
    });

    const updatedSeats = state.seats.map((st, idx) =>
      idx === seat
        ? {
            ...st,
            hand: sortTileIds(st.hand.filter((id) => id !== addedId)),
            melds: updatedMelds,
            isIppatsu: false,
          }
        : { ...st, isIppatsu: false }
    ) as [SeatState, SeatState, SeatState, SeatState];

    // 가깡은 후공개이므로 pendingKandora 증가
    const working: MatchState = {
      ...state,
      seats: updatedSeats,
      kanCount: state.kanCount + 1,
      pendingKandora: state.pendingKandora + 1,
    };

    const pendingSeats: SeatIndex[] = [];
    for (let offset = 1; offset <= 3; offset += 1) {
      const other = ((seat + offset) % 4) as SeatIndex;
      const probe: MatchState = {
        ...working,
        phase: {
          type: 'kan_response',
          fromSeat: seat,
          kanKind: 'kakan',
          tileId: addedId,
          pendingSeats: [other],
          responses: {},
        },
      };
      if (getKanResponseLegalActions(probe, other).length > 0) {
        pendingSeats.push(other);
      }
    }

    events.push({ type: 'kakan', seat, tileId: addedId, message: '가깡 선언' });
    if (pendingSeats.length > 0) {
      return {
        ok: true,
        state: {
          ...working,
          phase: {
            type: 'kan_response',
            fromSeat: seat,
            kanKind: 'kakan',
            tileId: addedId,
            pendingSeats,
            responses: {},
          },
          actionLog: [...working.actionLog, { seat, action }],
        },
        events,
      };
    }

    const confirmedWorking: MatchState = {
      ...working,
      seats: working.seats.map((st, idx) =>
        idx === seat
          ? { ...st, ability: triggerSeatAbilityEvent(working, seat, 'onMeldConfirmed', { meldKind: 'kakan' }) }
          : { ...st, ability: triggerSeatAbilityEvent(working, idx as SeatIndex, 'onOpponentKanConfirmed') }
      ) as [SeatState, SeatState, SeatState, SeatState],
    };
    const nextState = drawNextTileAndEnterDiscard(confirmedWorking, seat, true);
    return {
      ok: true,
      state: { ...nextState, actionLog: [...confirmedWorking.actionLog, { seat, action }] },
      events,
    };
  }

  if (action.type === 'discard') {
    const isTsumogiri = drawnId !== null && action.tileId === drawnId;
    const discardEntry: DiscardEntry = {
      tileId: action.tileId,
      isTsumogiri,
      isRiichi: action.riichi,
      calledBySeat: null,
    };

    const publicDoraKinds = new Set(getDoraIndicators(state).map(doraFromIndicator));
    const discardedKind = tileIdToKind(action.tileId);
    const discardedIsPublicDoraOrRed =
      isRedFive(action.tileId) || publicDoraKinds.has(discardedKind);
    const isFirstDiscard = state.seats[seat].discards.length === 0;
    const catalogForSeat = getStateCatalog(state);
    const seatPlan = getEffectiveSeatPlan(state.seats[seat].ability, catalogForSeat);
    let nextSeatAbility = state.seats[seat].ability;
    if (isFirstDiscard) {
      nextSeatAbility = applyAbilityEventTrigger({
        plan: seatPlan,
        abilityEnabled: state.config.abilityEnabled === true,
        seatAbility: nextSeatAbility,
        event: 'onFirstDiscard',
        discardKind: discardedKind,
      });
    }
    if (discardedIsPublicDoraOrRed) {
      nextSeatAbility = applyAbilityEventTrigger({
        plan: seatPlan,
        abilityEnabled: state.config.abilityEnabled === true,
        seatAbility: nextSeatAbility,
        event: 'onDiscardPublicDoraOrRed',
      });
    }

    const updatedSeats = state.seats.map((st, idx) => {
      if (idx === seat) {
        return {
          ...st,
          hand: sortTileIds(st.hand.filter((id) => id !== action.tileId)),
          discards: [...st.discards, discardEntry],
          isIppatsu: false,
          furitenTemp: false,
          firstTurnPassed: true,
          ...(nextSeatAbility !== st.ability ? { ability: nextSeatAbility } : {}),
        };
      }
      return st;
    }) as [SeatState, SeatState, SeatState, SeatState];

    const working: MatchState = {
      ...state,
      seats: updatedSeats,
    };

    // Determine who can respond to this discard (respecting E3 response block & immunity)
    let workingAfterBlock = working;
    const pendingSeats: SeatIndex[] = [];
    const catalogForDiscard = getStateCatalog(working);
    const discarderPlan = getEffectiveSeatPlan(working.seats[seat].ability, catalogForDiscard);
    const discarderCtx = buildNormalDrawContextForSeat(working, seat, seat, working.wall);

    for (let offset = 1; offset <= 3; offset += 1) {
      const other = ((seat + offset) % 4) as SeatIndex;
      const probe: MatchState = {
        ...workingAfterBlock,
        phase: {
          type: 'call_response',
          fromSeat: seat,
          discardedTileId: action.tileId,
          isRiichiDiscard: action.riichi,
          pendingSeats: [other],
          responses: {},
        },
      };
      const legalResp = getCallResponseLegalActions(probe, other);
      if (legalResp.length === 0) continue;

      const responderPlan = getEffectiveSeatPlan(
        workingAfterBlock.seats[other].ability,
        catalogForDiscard
      );
      const blockRes = evaluateCallResponseBlock({
        discarderPlan,
        responderPlan,
        abilityEnabled: workingAfterBlock.config.abilityEnabled === true,
        context: discarderCtx,
      });

      if (blockRes.blocked) {
        const hadLegalRon = legalResp.some((a) => a.type === 'ron');
        if (blockRes.applyFuritenOnBlockedRon && hadLegalRon) {
          workingAfterBlock = markTempAndRiichiFuritenForPass(
            workingAfterBlock,
            [other],
            action.tileId,
            false
          );
        }
        continue;
      }

      pendingSeats.push(other);
    }

    events.push({
      type: 'discard',
      seat,
      tileId: action.tileId,
      message: `${tileIdToLabel(action.tileId)} 버림${action.riichi ? ' (리치)' : ''}`,
    });

    if (pendingSeats.length === 0) {
      return {
        ok: true,
        state: advanceAfterNoCall(workingAfterBlock, seat, action.riichi, seat, action, events),
        events,
      };
    }

    return {
      ok: true,
      state: {
        ...workingAfterBlock,
        phase: {
          type: 'call_response',
          fromSeat: seat,
          discardedTileId: action.tileId,
          isRiichiDiscard: action.riichi,
          pendingSeats,
          responses: {},
        },
        actionLog: [...workingAfterBlock.actionLog, { seat, action }],
      },
      events,
    };
  }

  return { ok: false, reason: '허용되지 않는 행동입니다.' };
}

function stepCallResponsePhase(
  state: MatchState,
  seat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): StepResult {
  if (state.phase.type !== 'call_response') {
    return { ok: false, reason: '응답 단계가 아닙니다.' };
  }
  const responses: Partial<Record<SeatIndex, PlayerAction>> = {
    ...state.phase.responses,
    [seat]: action,
  };

  const allResponded = state.phase.pendingSeats.every((s) => responses[s] !== undefined);
  if (!allResponded) {
    return {
      ok: true,
      state: {
        ...state,
        phase: { ...state.phase, responses },
        actionLog: [...state.actionLog, { seat, action }],
      },
      events,
    };
  }

  // All pending seats responded: resolve by priority (ron > pon/minkan > chi > pass)
  const ronSeats: SeatIndex[] = [];
  const passedSeats: SeatIndex[] = [];
  let ponOrKan: { seat: SeatIndex; action: Extract<PlayerAction, { type: 'pon' | 'minkan' }> } | null =
    null;
  let chiCall: { seat: SeatIndex; action: Extract<PlayerAction, { type: 'chi' }> } | null = null;

  for (const s of state.phase.pendingSeats) {
    const resp = responses[s];
    if (!resp) continue;
    if (resp.type === 'ron') {
      ronSeats.push(s);
    } else {
      passedSeats.push(s);
      if (resp.type === 'pon' || resp.type === 'minkan') {
        ponOrKan = { seat: s, action: resp };
      } else if (resp.type === 'chi') {
        chiCall = { seat: s, action: resp };
      }
    }
  }

  if (ronSeats.length > 0) {
    return {
      ok: true,
      state: resolveRonWinners(
        state,
        state.phase.fromSeat,
        state.phase.discardedTileId,
        ronSeats,
        false,
        seat,
        action,
        events
      ),
      events,
    };
  }

  // Mark furiten for seats that passed a ron
  const afterFuriten = markTempAndRiichiFuritenForPass(
    state,
    passedSeats,
    state.phase.discardedTileId,
    false
  );

  if (ponOrKan !== null) {
    return {
      ok: true,
      state: executeCallMeld(
        afterFuriten,
        ponOrKan.seat,
        state.phase.fromSeat,
        state.phase.discardedTileId,
        state.phase.isRiichiDiscard,
        ponOrKan.action,
        seat,
        action,
        events
      ),
      events,
    };
  }

  if (chiCall !== null) {
    return {
      ok: true,
      state: executeCallMeld(
        afterFuriten,
        chiCall.seat,
        state.phase.fromSeat,
        state.phase.discardedTileId,
        state.phase.isRiichiDiscard,
        chiCall.action,
        seat,
        action,
        events
      ),
      events,
    };
  }

  return {
    ok: true,
    state: advanceAfterNoCall(
      afterFuriten,
      state.phase.fromSeat,
      state.phase.isRiichiDiscard,
      seat,
      action,
      events
    ),
    events,
  };
}

function stepKanResponsePhase(
  state: MatchState,
  seat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): StepResult {
  if (state.phase.type !== 'kan_response') {
    return { ok: false, reason: '창깡 응답 단계가 아닙니다.' };
  }
  const responses: Partial<Record<SeatIndex, PlayerAction>> = {
    ...state.phase.responses,
    [seat]: action,
  };
  const allResponded = state.phase.pendingSeats.every((s) => responses[s] !== undefined);
  if (!allResponded) {
    return {
      ok: true,
      state: {
        ...state,
        phase: { ...state.phase, responses },
        actionLog: [...state.actionLog, { seat, action }],
      },
      events,
    };
  }

  const ronSeats: SeatIndex[] = [];
  const passedSeats: SeatIndex[] = [];
  for (const s of state.phase.pendingSeats) {
    const r = responses[s];
    if (r?.type === 'ron') ronSeats.push(s);
    else passedSeats.push(s);
  }

  if (ronSeats.length > 0) {
    return {
      ok: true,
      state: resolveRonWinners(
        state,
        state.phase.fromSeat,
        state.phase.tileId,
        ronSeats,
        true,
        seat,
        action,
        events
      ),
      events,
    };
  }

  const afterFuriten = markTempAndRiichiFuritenForPass(
    state,
    passedSeats,
    state.phase.tileId,
    true
  );
  const kanSeat = state.phase.fromSeat;
  const kanKind = state.phase.kanKind;
  const afterKanConfirm: MatchState = {
    ...afterFuriten,
    seats: afterFuriten.seats.map((st, idx) =>
      idx === kanSeat
        ? {
            ...st,
            ability: triggerSeatAbilityEvent(afterFuriten, kanSeat, 'onMeldConfirmed', {
              meldKind: kanKind,
            }),
          }
        : {
            ...st,
            ability: triggerSeatAbilityEvent(afterFuriten, idx as SeatIndex, 'onOpponentKanConfirmed'),
          }
    ) as [SeatState, SeatState, SeatState, SeatState],
  };
  const drawn = drawNextTileAndEnterDiscard(afterKanConfirm, kanSeat, true);
  return {
    ok: true,
    state: {
      ...drawn,
      actionLog: [...afterKanConfirm.actionLog, { seat, action }],
    },
    events,
  };
}

function stepRoundResultPhase(
  state: MatchState,
  seat: SeatIndex,
  action: PlayerAction,
  events: MatchEvent[]
): StepResult {
  if (state.phase.type !== 'round_result' || action.type !== 'next_round') {
    return { ok: false, reason: '국 정산 단계가 아닙니다.' };
  }
  const res = state.phase.result;
  const scores: [number, number, number, number] = [
    state.seats[0].score,
    state.seats[1].score,
    state.seats[2].score,
    state.seats[3].score,
  ];
  const actionLog = [...state.actionLog, { seat, action }];

  if (res.matchEnds) {
    const matchResult = buildMatchResult(state, scores, state.kyoutaku);
    events.push({ type: 'match_end', message: '대국이 종료되었습니다.' });
    return {
      ok: true,
      state: {
        ...state,
        phase: { type: 'match_result', result: matchResult },
        actionLog,
      },
      events,
    };
  }

  const nextHonba =
    res.kind === 'exhaustive_draw' || res.kind === 'abortive_draw' || res.dealerContinues
      ? state.honba + 1
      : 0;
  let nextDealerSeat = state.dealerSeat;
  let nextRoundNumber = state.roundNumber;
  let nextRoundWind = state.roundWind;

  if (!res.dealerContinues) {
    nextDealerSeat = nextSeat(state.dealerSeat);
    nextRoundNumber += 1;
    if (nextRoundNumber >= 4) {
      nextRoundNumber = 0;
      const windIdx = WINDS.indexOf(state.roundWind);
      nextRoundWind = WINDS[(windIdx + 1) % 4] ?? 'east';
    }
  }

  const nextState = setupRound(
    {
      engineVersion: state.engineVersion,
      catalogVersion: state.catalogVersion,
      catalogHash: state.catalogHash,
      catalogSnapshot: state.catalogSnapshot,
      config: state.config,
      roundWind: nextRoundWind,
      roundNumber: nextRoundNumber,
      handIndex: state.handIndex + 1,
      honba: nextHonba,
      kyoutaku: state.kyoutaku,
      dealerSeat: nextDealerSeat,
      initialDealerSeat: state.initialDealerSeat,
      shuffleRng: state.shuffleRng,
      abilityRng: state.abilityRng,
      abilityLogs: state.abilityLogs,
      actionLog,
      roundHistory: state.roundHistory,
    },
    scores,
    [
      state.seats[0].ability,
      state.seats[1].ability,
      state.seats[2].ability,
      state.seats[3].ability,
    ]
  );

  events.push({ type: 'round_start', message: '새 국을 시작합니다.' });
  return { ok: true, state: nextState, events };
}

export function stepMatch(
  state: MatchState,
  seat: SeatIndex,
  action: PlayerAction
): StepResult {
  const legal = getLegalActions(state, seat);
  if (!legal.some((a) => actionsEqual(a, action))) {
    return { ok: false, reason: '현재 상태에서 허용되지 않는 행동입니다.' };
  }

  const events: MatchEvent[] = [];
  switch (state.phase.type) {
    case 'discard':
      return stepDiscardPhase(state, seat, action, events);
    case 'call_response':
      return stepCallResponsePhase(state, seat, action, events);
    case 'kan_response':
      return stepKanResponsePhase(state, seat, action, events);
    case 'round_result':
      return stepRoundResultPhase(state, seat, action, events);
    case 'match_result':
      return { ok: false, reason: '이미 종료된 대국입니다.' };
  }
}

// 응답 도중에는 론을 선택한 좌석도 비공개다. 확정된 순서로만 공개한다.
function observeWinningHands(state: MatchState, result: RoundResult | undefined): readonly WinningHand[] {
  if (result?.kind !== 'ron' && result?.kind !== 'tsumo') return [];
  const winners = result.kind === 'ron' ? result.winners : [{
    seat: result.winnerSeat,
    scoreResult: result.scoreResult,
    paoSeat: result.paoSeat,
  }];
  return winners.map(({ seat, scoreResult, paoSeat }) => {
    const player = state.seats[seat];
    return {
      seat,
      method: result.kind,
      concealed: sortTileIds(player.hand.filter(id => id !== result.winningTileId)),
      winningTileId: result.winningTileId,
      melds: player.melds,
      score: scoreResult,
      uraDoraIndicators: player.isRiichi ? getUraDoraIndicators(state) : [],
      paoSeat,
      delta: result.scoreDeltas[seat],
    };
  });
}

export function observeMatch(state: MatchState, seat: SeatIndex): SeatObservation {
  // 최종 순위에서도 마지막 탁을 유지한다. 새 국이 시작되면 이전 기록을 참조하지 않는다.
  const settled = state.phase.type === 'round_result' ? state.phase.result :
    state.phase.type === 'match_result' ? state.roundHistory.at(-1)?.result : undefined;
  const mySeatState = state.seats[seat];
  const catalog = getStateCatalog(state);
  const abilityEnabled = state.config.abilityEnabled === true;
  const publicSeats = state.seats.map((s) => {
    const plan = getEffectiveSeatPlan(s.ability, catalog);
    const hasLeaderRule =
      abilityEnabled &&
      (plan?.beforeNormalDrawRules.some((r) => r.subject === 'leader') ?? false);
    const targetingLeader = hasLeaderRule && getSeatWinningWaits(state, s.seat).length > 0;
    return {
      seat: s.seat,
      wind: getSeatWind(s.seat, state.dealerSeat),
      score: s.score,
      handCount: s.hand.length,
      melds: s.melds,
      discards: s.discards,
      isRiichi: s.isRiichi,
      isDoubleRiichi: s.isDoubleRiichi,
      isDealer: s.seat === state.dealerSeat,
      characterId: s.ability.characterId,
      abilitySummary: plan.summary,
      copiedCharacterId: s.ability.copiedCharacterId,
      declaredSuit: s.ability.declaredSuit,
      remainingCharges: s.ability.remainingCharges,
      awakenedRemainingHands: s.ability.awakenedRemainingHands,
      tabooBroken: s.ability.tabooBroken,
      counterAttackActive: s.ability.counterAttackActive,
      postCallBoostActive: s.ability.postCallBoostCharges > 0 || s.ability.rinshanBoostActive,
      targetingLeader,
      teruChainCount: s.ability.teruChainCount,
      takamiSeedCount: s.ability.takamiSeeds.length,
      sealedThisRound: s.ability.sealedThisRound,
      haiteiReserved: s.ability.haiteiReservedTileId !== null,
      teamReservationActive: s.ability.teamReservationActiveThisRound,
      roundTier: s.ability.roundTier,
      roundWaveState: s.ability.roundWaveState,
      wonLastRound: s.ability.wonLastRound,
      sealChargesRemaining: s.ability.sealChargesRemaining,
      sealedTargetSeat: s.ability.sealedTargetSeat,
      sealedTargetAttempted: s.ability.sealedTargetAttempted,
      duelTargetSeat: s.ability.duelTargetSeat,
      duelRemainingDraws: s.ability.duelRemainingDraws,
    };
  }) as [
    PublicSeatObservation,
    PublicSeatObservation,
    PublicSeatObservation,
    PublicSeatObservation,
  ];

  const drawnTileId =
    state.phase.type === 'discard' && state.phase.turnSeat === seat
      ? state.phase.drawnTileId
      : null;

  const discardedTileId =
    state.phase.type === 'call_response'
      ? state.phase.discardedTileId
      : state.phase.type === 'kan_response'
        ? state.phase.tileId
        : null;

  const fromSeat =
    state.phase.type === 'call_response' || state.phase.type === 'kan_response'
      ? state.phase.fromSeat
      : null;

  const turnSeat = state.phase.type === 'discard' ? state.phase.turnSeat : null;

  const myPlan = getEffectiveSeatPlan(mySeatState.ability, catalog);
  const grantedObs =
    abilityEnabled && myPlan.observationRules.length > 0
      ? getGrantedObservationKinds({
          plan: myPlan,
          abilityEnabled,
          context: buildNormalDrawContextForSeat(state, seat, seat, state.wall),
        })
      : new Set();

  let abilityObservation: SeatObservation['abilityObservation'];
  if (grantedObs.size > 0) {
    const obsData: {
      tenpaiSeats?: SeatIndex[];
      dangerTileKindsBySeat?: Array<{ seat: SeatIndex; dangerousKinds: TileKind[] }>;
      opponentHandSuits?: Array<{
        seat: SeatIndex;
        counts: { m: number; p: number; s: number; z: number };
      }>;
      targetGoal?: {
        name: string;
        targetKinds: readonly TileKind[];
        missingKinds: TileKind[];
      };
      futureDraws?: {
        kinds: TileKind[];
        isConditional: true;
      };
    } = {};

    if (grantedObs.has('tenpaiSeats')) {
      const tenpaiSeats: SeatIndex[] = [];
      for (const s of [0, 1, 2, 3] as const) {
        if (s === seat) continue;
        if (getSeatWaits(state.seats[s]).length > 0) {
          tenpaiSeats.push(s);
        }
      }
      obsData.tenpaiSeats = tenpaiSeats;
    }

    if (grantedObs.has('dangerTileKinds')) {
      const dangerTileKindsBySeat: Array<{ seat: SeatIndex; dangerousKinds: TileKind[] }> = [];
      for (const s of [0, 1, 2, 3] as const) {
        if (s === seat) continue;
        const opp = state.seats[s];
        const waits = getSeatWaits(opp);
        if (waits.length === 0) continue;
        // Exact legal ron evaluation (checks yaku and furiten!)
        const oppFuriten = getFuritenStatus(opp);
        if (oppFuriten.isFuriten) continue;
        const ctx = buildWinContext(state, s, { isTsumo: false });
        const dangerousKinds = waits.filter((k) => {
          const sampleId = k * 4;
          return evaluateWinningHand(opp.hand, opp.melds, sampleId, ctx) !== null;
        });
        if (dangerousKinds.length > 0) {
          dangerTileKindsBySeat.push({ seat: s, dangerousKinds });
        }
      }
      obsData.dangerTileKindsBySeat = dangerTileKindsBySeat;
    }

    if (grantedObs.has('opponentHandSuits')) {
      const opponentHandSuits: Array<{
        seat: SeatIndex;
        counts: { m: number; p: number; s: number; z: number };
      }> = [];
      for (const s of [0, 1, 2, 3] as const) {
        if (s === seat) continue;
        const counts = { m: 0, p: 0, s: 0, z: 0 };
        for (const id of state.seats[s].hand) {
          counts[kindToSuit(tileIdToKind(id))] += 1;
        }
        opponentHandSuits.push({ seat: s, counts });
      }
      obsData.opponentHandSuits = opponentHandSuits;
    }

    if (grantedObs.has('targetGoal') && mySeatState.ability.activeGoal !== null) {
      const handSet = new Set(mySeatState.hand.map(tileIdToKind));
      const missingKinds = mySeatState.ability.activeGoal.targetKinds.filter(
        (k) => !handSet.has(k)
      );
      obsData.targetGoal = {
        name: mySeatState.ability.activeGoal.name,
        targetKinds: mySeatState.ability.activeGoal.targetKinds,
        missingKinds,
      };
    }

    if (
      grantedObs.has('futureDraws') &&
      (state.phase.type === 'discard' ||
        state.phase.type === 'call_response' ||
        state.phase.type === 'kan_response')
    ) {
      const maxOppScore = Math.max(
        ...state.seats.filter((s) => s.seat !== seat).map((s) => s.score)
      );
      const leaderGap = Math.max(0, maxOppScore - mySeatState.score);
      const depth = leaderGap >= 32000 ? 3 : leaderGap >= 12000 ? 2 : 1;
      const refSeat =
        state.phase.type === 'discard' ? state.phase.turnSeat : state.phase.fromSeat;
      const nextDrawer = nextSeat(refSeat);
      const offset = (seat - nextDrawer + 4) % 4;
      const kinds: TileKind[] = [];
      for (let i = 0; i < depth; i += 1) {
        const idx = offset + i * 4;
        const id = state.wall[idx];
        if (id !== undefined) {
          kinds.push(tileIdToKind(id));
        }
      }
      obsData.futureDraws = { kinds, isConditional: true };
    }

    abilityObservation = obsData;
  }

  return {
    mySeat: seat,
    winningHands: observeWinningHands(state, settled),
    drawHands: settled?.kind === 'exhaustive_draw' || settled?.kind === 'abortive_draw'
      ? state.seats.filter(s => s.seat !== seat).map(s => ({ seat: s.seat, concealed: sortTileIds(s.hand) }))
      : [],
    myHand: mySeatState.hand,
    drawnTileId,
    mode: state.config.mode,
    abilityEnabled: state.config.abilityEnabled === true,
    firstRiichiSeat: state.firstRiichiSeat,
    roundWind: state.roundWind,
    roundNumber: state.roundNumber,
    honba: state.honba,
    kyoutaku: state.kyoutaku,
    remainingWallCount: state.wall.length,
    doraIndicators: getDoraIndicators(state),
    seats: publicSeats,
    phaseType: state.phase.type,
    turnSeat,
    discardedTileId,
    fromSeat,
    legalActions: getLegalActions(state, seat),
    furiten: getFuritenStatus(mySeatState),
    ...(abilityObservation !== undefined ? { abilityObservation } : {}),
    roundResult: state.phase.type === 'round_result' ? state.phase.result : null,
    matchResult: state.phase.type === 'match_result' ? state.phase.result : null,
  };
}

export function replayMatch(
  config: MatchConfig,
  actions: ReadonlyArray<{ readonly seat: SeatIndex; readonly action: PlayerAction }>
): StepResult {
  const resolved = resolveMatchCatalog(config);
  if (!resolved.ok) {
    return resolved;
  }
  let state = initializeMatch(config);
  const allEvents: MatchEvent[] = [];
  for (const entry of actions) {
    const res = stepMatch(state, entry.seat, entry.action);
    if (!res.ok) {
      return res;
    }
    state = res.state;
    allEvents.push(...res.events);
  }
  return { ok: true, state, events: allEvents };
}
