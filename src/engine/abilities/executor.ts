import { nextRandom, shuffleArray, type PrngState } from '../rng';
import { calculateShanten, calculateShantenFromCounts } from '../shanten';
import {
  countKinds,
  doraFromIndicator,
  isRedFive,
  kindToSuit,
  tileIdToKind,
  TOTAL_TILE_KINDS,
} from '../tiles';
import type { SeatIndex, Suit, TileId, TileKind, Wind } from '../types';
import type {
  AbilityTriggerEvent,
  ActiveAbilityGoal,
  BeforeNormalDrawRule,
  CharacterId,
  CompiledAbilityCatalog,
  CompiledAbilityPlan,
  NormalDrawCondition,
  NormalDrawContext,
  NormalDrawExecutionResult,
  ObservationGrantKind,
  OpeningDealCondition,
  OpeningGoalKind,
  SeatAbilityState,
  StateConsumeKind,
  TileSelector,
  WaveState,
} from './types';

const WIND_TO_TILE_KIND: Readonly<Record<Wind, TileKind>> = {
  east: 27,
  south: 28,
  west: 29,
  north: 30,
};

const WAVE_STATES: readonly WaveState[] = ['high', 'normal', 'low'];

export function createInitialSeatAbility(characterId: CharacterId): SeatAbilityState {
  return {
    characterId,
    copiedCharacterId: null,
    declaredSuit: null,
    remainingCharges: null,
    declaredThisRound: false,
    awakenedRemainingHands: 0,
    tabooBroken: false,
    counterAttackActive: false,
    postCallBoostCharges: 0,
    rinshanBoostActive: false,
    disruptOthersNextDraws: 0,
    firstRiichiBoostActive: false,
    sealedThisRound: false,
    haiteiReservedTileId: null,
    activeGoal: null,
    teruChainCount: 0,
    teruLastBasePoints: null,
    teruChainBroken: false,
    takamiSeeds: [],
    takamiHarvested: false,
    teamReservationActiveThisRound: false,
    roundTier: null,
    roundWaveState: null,
    wonThisRound: false,
    wonLastRound: false,
    sealChargesRemaining: null,
    sealedTargetSeat: null,
    sealedTargetThisRound: false,
    sealedTargetAttempted: false,
    duelTargetSeat: null,
    duelRemainingDraws: 0,
    duelUsedThisRound: false,
  };
}

export function getEffectiveSeatPlan(
  seatAbility: SeatAbilityState,
  catalog: CompiledAbilityCatalog
): CompiledAbilityPlan {
  const effectiveId = seatAbility.copiedCharacterId ?? seatAbility.characterId;
  return catalog.byCharacterId.get(effectiveId) ?? catalog.byCharacterId.get(seatAbility.characterId)!;
}

export function listEligibleCopyTargets(params: {
  readonly catalog: CompiledAbilityCatalog;
  readonly ownerPlan: CompiledAbilityPlan;
  readonly isTeamRelay: boolean;
}): CharacterId[] {
  const { catalog, ownerPlan, isTeamRelay } = params;
  const policy = ownerPlan.copyPoolPolicy;
  if (!policy) return [];

  const eligible: CharacterId[] = [];
  for (const charDef of catalog.characterList) {
    const plan = catalog.byCharacterId.get(charDef.id);
    if (!plan) continue;
    if (policy.requireRefId && charDef.refId === undefined) continue;
    if (policy.excludeSelf && plan.characterId === ownerPlan.characterId) continue;
    if (policy.excludeRecursiveCopy && plan.copyPoolPolicy !== null) continue;
    if (policy.excludeTeamOnly && plan.teamOnly && !isTeamRelay) continue;
    const ruleCount =
      plan.beforeOpeningDealRules.length +
      plan.beforeNormalDrawRules.length +
      plan.beforeRinshanDrawRules.length +
      plan.beforeCallResponseRules.length +
      plan.beforeDiscardLegalRules.length +
      plan.beforeSettlementRules.length +
      plan.suppressDrawEffectRules.length +
      plan.observationRules.length +
      plan.declareActionRules.length +
      plan.eventTriggerRules.length;
    if (policy.excludeNoAbility && ruleCount === 0) continue;
    eligible.push(plan.characterId);
  }
  return eligible.sort();
}

export function resolveCopiedCharacterForRound(params: {
  readonly catalog: CompiledAbilityCatalog;
  readonly ownerPlan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly isTeamRelay: boolean;
  readonly prng: PrngState;
}): { readonly copiedCharacterId: CharacterId | null; readonly nextPrng: PrngState } {
  const { catalog, ownerPlan, abilityEnabled, isTeamRelay, prng } = params;
  if (!abilityEnabled || !ownerPlan.copyPoolPolicy) {
    return { copiedCharacterId: null, nextPrng: prng };
  }
  const eligible = listEligibleCopyTargets({ catalog, ownerPlan, isTeamRelay });
  if (eligible.length === 0) {
    return { copiedCharacterId: null, nextPrng: prng };
  }
  const [r, nextPrng] = nextRandom(prng);
  const chosen = eligible[Math.floor(r * eligible.length)] ?? eligible[0]!;
  return { copiedCharacterId: chosen, nextPrng };
}
export function resetSeatAbilityForNewRound(prev: SeatAbilityState): SeatAbilityState {
  // If previous round used a copied ability, clear match-scoped copied state on new copy round
  const wasCopy = prev.copiedCharacterId !== null;
  return {
    ...createInitialSeatAbility(prev.characterId),
    awakenedRemainingHands: wasCopy
      ? 0
      : prev.awakenedRemainingHands > 0
        ? prev.awakenedRemainingHands - 1
        : 0,
    tabooBroken: wasCopy ? false : prev.tabooBroken,
    counterAttackActive: wasCopy ? false : prev.counterAttackActive,
    teruChainCount: wasCopy ? 0 : prev.teruChainCount,
    teruLastBasePoints: wasCopy ? null : prev.teruLastBasePoints,
    teruChainBroken: wasCopy ? false : prev.teruChainBroken,
    takamiSeeds: wasCopy ? [] : prev.takamiSeeds,
    takamiHarvested: wasCopy ? false : prev.takamiHarvested,
    wonLastRound: wasCopy ? false : prev.wonThisRound,
    sealChargesRemaining: wasCopy ? null : prev.sealChargesRemaining,
  };
}

function evaluateCondition(cond: NormalDrawCondition, ctx: NormalDrawContext): boolean {
  switch (cond.kind) {
    case 'menzen':
      return ctx.isMenzen;
    case 'declaredSuitActive':
      return (
        ctx.declaredSuit !== null &&
        ctx.remainingCharges !== null &&
        ctx.remainingCharges > 0
      );
    case 'firstRiichiExists':
      return ctx.firstRiichiDiscards !== null;
    case 'awakened':
      return ctx.seatAbility.awakenedRemainingHands > 0;
    case 'counterAttackActive':
      return ctx.seatAbility.counterAttackActive;
    case 'tabooIntact':
      return !ctx.seatAbility.tabooBroken;
    case 'earlyHands':
      return ctx.handIndex < cond.maxHandsExclusive;
    case 'lateHands':
      return ctx.handIndex >= cond.minHandsInclusive;
    case 'lateHandsByMode':
      return ctx.handIndex >= ((ctx.mode ?? 'east') === 'east' ? cond.eastMin : cond.hanchanMin);
    case 'postCallBoostActive':
      return ctx.seatAbility.postCallBoostCharges > 0;
    case 'disruptOthersActive':
      return ctx.seatAbility.disruptOthersNextDraws > 0;
    case 'firstRiichiBoostActive':
      return ctx.seatAbility.firstRiichiBoostActive;
    case 'meldCountAtLeast': {
      const count = cond.includeAnkan ? ctx.meldsCount : ctx.nonAnkanMeldCount;
      return count >= cond.count;
    }
    case 'ownerTenpai':
      return ctx.ownerWinningWaits.length > 0;
    case 'rinshanBoostActive':
      return ctx.seatAbility.rinshanBoostActive;
    case 'liveWallWinningCountAtMost':
      return (
        ctx.ownerWinningWaits.length > 0 &&
        (ctx.liveWallWinningCount ?? 0) >= 1 &&
        (ctx.liveWallWinningCount ?? 0) <= cond.maxCount
      );
    case 'riichiIppatsuHighValue':
      return (
        ctx.ownerWinningWaits.length > 0 &&
        ctx.isRiichi === true &&
        ctx.isIppatsu === true &&
        (ctx.ownerMaxIppatsuHan ?? 0) >= cond.minHan
      );
    case 'exactWaitPatternSet': {
      const waits = ctx.structuralWaits ?? [];
      if (waits.length === 0) return false;
      const patterns = ctx.waitPatternSets?.[cond.patternSetId];
      if (!patterns) return false;
      const waitSet = new Set(waits);
      return patterns.some(
        (p) => p.kinds.length === waitSet.size && p.kinds.every((k) => waitSet.has(k))
      );
    }
    case 'hasActiveGoal':
      return ctx.seatAbility.activeGoal !== null;
    case 'notSealedThisRound':
      return !ctx.seatAbility.sealedThisRound;
    case 'isHaiteiDraw':
      return ctx.isHaiteiDraw === true;
    case 'scoreAtMost':
      return (ctx.ownerScore ?? 25000) <= cond.maxScore;
    case 'ownerChasingRiichi':
      return (
        ctx.isRiichi === true &&
        ctx.firstRiichiSeat !== undefined &&
        ctx.firstRiichiSeat !== null &&
        ctx.ownerSeat !== undefined &&
        ctx.firstRiichiSeat !== ctx.ownerSeat
      );
    case 'seatWindIs':
      return ctx.seatWind === cond.wind;
    case 'hasMeldOfKinds': {
      const kindSet = new Set(cond.kinds);
      const melds = ctx.ownerMelds ?? [];
      const matched = melds.filter((m) => m.tiles.length > 0 && kindSet.has(tileIdToKind(m.tiles[0]!))).length;
      return matched >= (cond.minCount ?? 1);
    }
    case 'selfDiscardCountAtLeast':
      return (ctx.ownerDiscardCount ?? 0) >= cond.count;
    case 'selfDiscardCountBelow':
      return (ctx.ownerDiscardCount ?? 0) < cond.count;
    case 'otherTenpaiOrRiichiExists':
      return ctx.otherTenpaiOrRiichiExists === true;
    case 'roundTierAtLeast':
      return ctx.seatAbility.roundTier !== null && ctx.seatAbility.roundTier >= cond.minTier;
    case 'roundTierAtMost':
      return ctx.seatAbility.roundTier !== null && ctx.seatAbility.roundTier <= cond.maxTier;
    case 'roundWaveIs':
      return ctx.seatAbility.roundWaveState === cond.state;
    case 'notSelfWonLastRound':
      return !ctx.seatAbility.wonLastRound;
    case 'duelActive':
      return ctx.seatAbility.duelTargetSeat !== null && ctx.seatAbility.duelRemainingDraws > 0;
  }
}

const KOKUSHI_KINDS: readonly TileKind[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

function computeGoalTarget(
  goal: OpeningGoalKind,
  hand: readonly TileId[]
): ActiveAbilityGoal {
  const counts = countKinds(hand.map(tileIdToKind));
  if (goal === 'kan_triplets') {
    const tripletKinds: TileKind[] = [];
    for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
      if ((counts[k] ?? 0) >= 2) tripletKinds.push(k);
    }
    return { name: '암각·깡 재료', targetKinds: tripletKinds };
  }
  if (goal === 'koromo_honors_pairs') {
    return { name: '자패·또이츠 성향', targetKinds: [27, 28, 29, 30, 31, 32, 33] };
  }
  if (goal === 'yakuman_seed') {
    return { name: '국사무쌍 기회', targetKinds: KOKUSHI_KINDS };
  }
  if (goal === 'ittsu_or_kokushi') {
    let kokushiScore = 0;
    for (const k of KOKUSHI_KINDS) {
      if ((counts[k] ?? 0) > 0) kokushiScore += 1;
    }
    let bestSuitBase = 0;
    let bestIttsuScore = -1;
    for (const base of [0, 9, 18] as const) {
      let sc = 0;
      for (let i = 0; i < 9; i += 1) {
        if ((counts[base + i] ?? 0) > 0) sc += 1;
      }
      if (sc > bestIttsuScore) {
        bestIttsuScore = sc;
        bestSuitBase = base;
      }
    }
    if (kokushiScore >= bestIttsuScore + 2) {
      return { name: '국사무쌍 지향', targetKinds: KOKUSHI_KINDS };
    }
    const ittsuKinds: TileKind[] = [];
    for (let i = 0; i < 9; i += 1) ittsuKinds.push(bestSuitBase + i);
    return { name: '일기통관 지향', targetKinds: ittsuKinds };
  }
  if (goal === 'sanshoku') {
    let bestStart = 0;
    let bestScore = -1;
    for (let r = 0; r <= 6; r += 1) {
      let sc = 0;
      for (const base of [0, 9, 18]) {
        for (let d = 0; d < 3; d += 1) {
          sc += Math.min(1, counts[base + r + d] ?? 0);
        }
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestStart = r;
      }
    }
    const sanshokuKinds: TileKind[] = [];
    for (const base of [0, 9, 18]) {
      for (let d = 0; d < 3; d += 1) {
        sanshokuKinds.push(base + bestStart + d);
      }
    }
    return { name: `${bestStart + 1}·${bestStart + 2}·${bestStart + 3} 삼색동순`, targetKinds: sanshokuKinds };
  }

  // ryuka_high_hand: pick strongest suit honitsu + honors or sanshoku
  const suitCounts = [0, 0, 0];
  for (let i = 0; i < 27; i += 1) {
    suitCounts[Math.floor(i / 9)]! += counts[i] ?? 0;
  }
  const bestSuitIdx = suitCounts[1]! >= suitCounts[0]! && suitCounts[1]! >= suitCounts[2]! ? 1 : suitCounts[2]! >= suitCounts[0]! ? 2 : 0;
  const base = bestSuitIdx * 9;
  const targetKinds: TileKind[] = [];
  for (let i = 0; i < 9; i += 1) targetKinds.push(base + i);
  for (let z = 27; z < 34; z += 1) targetKinds.push(z);
  const suitLabel = bestSuitIdx === 0 ? '만수' : bestSuitIdx === 1 ? '통수' : '삭수';
  return { name: `${suitLabel} 혼일색(만관+ 목표)`, targetKinds };
}

function scoreHandForGoal(hand: readonly TileId[], goal: ActiveAbilityGoal, goalKind?: OpeningGoalKind): number {
  if (goalKind === 'kan_triplets') {
    const counts = countKinds(hand.map(tileIdToKind));
    let score = 0;
    for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
      if ((counts[k] ?? 0) === 2) score += 2;
      else if ((counts[k] ?? 0) >= 3) score += 5;
    }
    return score;
  }
  const targetSet = new Set(goal.targetKinds);
  let score = 0;
  for (const id of hand) {
    if (targetSet.has(tileIdToKind(id))) score += 1;
  }
  return score;
}

function computeEffectiveTileKinds(
  hand: readonly TileId[],
  meldsCount: number
): Set<TileKind> {
  const handKinds = hand.map(tileIdToKind);
  const counts = countKinds(handKinds);
  const currentShanten = calculateShantenFromCounts(counts, meldsCount);
  const effective = new Set<TileKind>();

  for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
    if ((counts[k] ?? 0) >= 4) continue;
    counts[k] = (counts[k] ?? 0) + 1;
    const nextShanten = calculateShantenFromCounts(counts, meldsCount);
    counts[k] = (counts[k] ?? 0) - 1;
    if (nextShanten < currentShanten) {
      effective.add(k);
    }
  }
  return effective;
}

export function resolveSelectorTargetKinds(
  selector: TileSelector,
  ctx: NormalDrawContext
): Set<TileKind> {
  const targets = new Set<TileKind>();

  switch (selector.kind) {
    case 'dora': {
      if (selector.indicators === 'first') {
        if (ctx.firstDoraIndicator !== undefined) {
          targets.add(doraFromIndicator(ctx.firstDoraIndicator));
        }
      } else {
        for (const ind of ctx.publicDoraIndicators) {
          targets.add(doraFromIndicator(ind));
        }
      }
      return targets;
    }
    case 'publicDoraAndRed': {
      for (const ind of ctx.publicDoraIndicators) {
        targets.add(doraFromIndicator(ind));
      }
      return targets;
    }
    case 'declaredSuit': {
      if (ctx.declaredSuit !== null) {
        for (let k = 0; k < 27; k += 1) {
          if (kindToSuit(k) === ctx.declaredSuit) {
            targets.add(k);
          }
        }
        if (selector.includeHonors === true) {
          for (let k = 27; k < TOTAL_TILE_KINDS; k += 1) {
            targets.add(k);
          }
        }
      }
      return targets;
    }
    case 'avoidDeclaredSuit': {
      if (ctx.declaredSuit !== null) {
        for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
          if (kindToSuit(k) !== ctx.declaredSuit) {
            targets.add(k);
          }
        }
      }
      return targets;
    }
    case 'windTiles': {
      if (ctx.seatWind !== undefined) {
        targets.add(WIND_TO_TILE_KIND[ctx.seatWind]);
      }
      if (selector.includeRoundWindSouth === true && ctx.roundWind === 'south') {
        targets.add(WIND_TO_TILE_KIND.south);
      }
      return targets;
    }
    case 'handExactCount': {
      const counts = countKinds(ctx.hand.map(tileIdToKind));
      for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
        if ((counts[k] ?? 0) === selector.count) {
          targets.add(k);
        }
      }
      return targets;
    }
    case 'firstRiichiDiscards': {
      if (ctx.firstRiichiDiscards !== null) {
        for (const id of ctx.firstRiichiDiscards) {
          targets.add(tileIdToKind(id));
        }
      }
      return targets;
    }
    case 'effectiveDraw': {
      return computeEffectiveTileKinds(ctx.hand, ctx.meldsCount);
    }
    case 'uselessDraw': {
      const effective = computeEffectiveTileKinds(ctx.hand, ctx.meldsCount);
      for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
        if (!effective.has(k)) {
          targets.add(k);
        }
      }
      return targets;
    }
    case 'winningDraw': {
      for (const w of ctx.ownerWinningWaits) {
        targets.add(w);
      }
      return targets;
    }
    case 'effectiveOrWinningDraw': {
      if (ctx.ownerWinningWaits.length > 0) {
        for (const w of ctx.ownerWinningWaits) {
          targets.add(w);
        }
        return targets;
      }
      return computeEffectiveTileKinds(ctx.hand, ctx.meldsCount);
    }
    case 'ownerWinningWaits': {
      for (const w of ctx.ownerWinningWaits) {
        targets.add(w);
      }
      return targets;
    }
    case 'goalDraw': {
      const goal = computeGoalTarget(selector.goal, ctx.hand);
      for (const k of goal.targetKinds) {
        targets.add(k);
      }
      return targets;
    }
    case 'activeGoalDraw': {
      if (ctx.seatAbility.activeGoal) {
        for (const k of ctx.seatAbility.activeGoal.targetKinds) {
          targets.add(k);
        }
      }
      return targets;
    }
    case 'kanMaterialDraw': {
      const counts = countKinds(ctx.hand.map(tileIdToKind));
      for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
        if ((counts[k] ?? 0) === 2 || (counts[k] ?? 0) === 3) {
          targets.add(k);
        }
      }
      return targets;
    }
    case 'tilePredicate': {
      if (selector.suits) {
        const suitSet = new Set(selector.suits);
        for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
          if (suitSet.has(kindToSuit(k))) {
            targets.add(k);
          }
        }
      }
      if (selector.kinds) {
        for (const k of selector.kinds) {
          targets.add(k);
        }
      }
      return targets;
    }
  }
}

function buildSelectorMatcher(
  selector: TileSelector,
  ctx: NormalDrawContext
): { readonly hasTargets: boolean; readonly matches: (tileId: TileId) => boolean } {
  const targetKinds = resolveSelectorTargetKinds(selector, ctx);
  if (selector.kind === 'tilePredicate') {
    const includeRedFive = selector.includeRedFive === true;
    const hasTargets = targetKinds.size > 0 || includeRedFive;
    return {
      hasTargets,
      matches: (tileId) =>
        targetKinds.has(tileIdToKind(tileId)) || (includeRedFive && isRedFive(tileId)),
    };
  }
  if (selector.kind === 'publicDoraAndRed') {
    return {
      hasTargets: true,
      matches: (tileId) => targetKinds.has(tileIdToKind(tileId)) || isRedFive(tileId),
    };
  }
  return {
    hasTargets: targetKinds.size > 0,
    matches: (tileId) => targetKinds.has(tileIdToKind(tileId)),
  };
}

/**
 * Performs ability-assisted candidate inspection on the live wall.
 * Preserves the exact E0 identity RNG and logging contract.
 */
export function applyCandidateSwap(params: {
  readonly wall: readonly TileId[];
  readonly targetKinds?: ReadonlySet<TileKind>;
  readonly matcher?: { readonly hasTargets: boolean; readonly matches: (tileId: TileId) => boolean };
  readonly protectedTileIds?: ReadonlySet<TileId>;
  readonly probability: number;
  readonly extraCandidates: number;
  readonly prng: PrngState;
}): {
  readonly nextWall: TileId[];
  readonly nextPrng: PrngState;
  readonly targeted: boolean;
  readonly hit: boolean;
  readonly swapped: boolean;
} {
  const { wall, targetKinds, matcher, protectedTileIds, probability, extraCandidates, prng } = params;
  const resolvedMatcher = matcher ?? {
    hasTargets: (targetKinds?.size ?? 0) > 0,
    matches: (tileId: TileId) => targetKinds?.has(tileIdToKind(tileId)) ?? false,
  };
  const firstTile = wall[0];
  if (firstTile === undefined || !resolvedMatcher.hasTargets) {
    return { nextWall: [...wall], nextPrng: prng, targeted: false, hit: false, swapped: false };
  }

  const firstHit = resolvedMatcher.matches(firstTile);

  const [roll, rngAfterRoll] = nextRandom(prng);
  if (roll >= probability) {
    return {
      nextWall: [...wall],
      nextPrng: rngAfterRoll,
      targeted: true,
      hit: firstHit,
      swapped: false,
    };
  }

  if (
    firstHit ||
    wall.length <= 1 ||
    extraCandidates <= 0 ||
    (protectedTileIds?.has(firstTile) ?? false)
  ) {
    return {
      nextWall: [...wall],
      nextPrng: rngAfterRoll,
      targeted: true,
      hit: firstHit,
      swapped: false,
    };
  }

  // Sample up to extraCandidates distinct indices from 1..wall.length-1 without replacement
  const candidateCount = Math.min(extraCandidates, wall.length - 1);
  const picked = new Set<number>();
  let curRng = rngAfterRoll;
  const indices: number[] = [];

  while (indices.length < candidateCount) {
    const [r, nextRng] = nextRandom(curRng);
    curRng = nextRng;
    const idx = 1 + Math.floor(r * (wall.length - 1));
    if (!picked.has(idx)) {
      picked.add(idx);
      indices.push(idx);
    }
  }

  const nextWall = [...wall];
  for (const idx of indices) {
    const candidate = nextWall[idx];
    if (
      candidate !== undefined &&
      !(protectedTileIds?.has(candidate) ?? false) &&
      resolvedMatcher.matches(candidate)
    ) {
      nextWall[0] = candidate;
      nextWall[idx] = firstTile;
      return {
        nextWall,
        nextPrng: curRng,
        targeted: true,
        hit: true,
        swapped: true,
      };
    }
  }

  return {
    nextWall,
    nextPrng: curRng,
    targeted: true,
    hit: false,
    swapped: false,
  };
}

function applyConsumeState(
  ability: SeatAbilityState,
  consumeState: StateConsumeKind | undefined
): SeatAbilityState {
  if (!consumeState) return ability;
  switch (consumeState) {
    case 'postCallBoost':
      return ability.postCallBoostCharges > 0
        ? { ...ability, postCallBoostCharges: ability.postCallBoostCharges - 1 }
        : ability;
    case 'disruptOthers':
      return ability.disruptOthersNextDraws > 0
        ? { ...ability, disruptOthersNextDraws: ability.disruptOthersNextDraws - 1 }
        : ability;
    case 'rinshanBoost':
      return ability.rinshanBoostActive ? { ...ability, rinshanBoostActive: false } : ability;
    case 'duelDraws': {
      if (ability.duelRemainingDraws <= 0) return ability;
      const nextDraws = ability.duelRemainingDraws - 1;
      return {
        ...ability,
        duelRemainingDraws: nextDraws,
        duelTargetSeat: nextDraws > 0 ? ability.duelTargetSeat : null,
      };
    }
  }
}

export function executeBeforeNormalDraw(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly seatAbility: SeatAbilityState;
  readonly context: NormalDrawContext;
  readonly wall: readonly TileId[];
  readonly prng: PrngState;
  readonly subjectFilter?: 'owner' | 'others' | 'leader' | 'firstRiichi' | 'duelTarget';
}): NormalDrawExecutionResult {
  const { plan, abilityEnabled, seatAbility, context, wall, prng, subjectFilter = 'owner' } = params;
  const matchingRules = plan.beforeNormalDrawRules.filter(
    (r) => (r.subject ?? 'owner') === subjectFilter
  );
  if (!abilityEnabled || matchingRules.length === 0) {
    return {
      nextWall: [...wall],
      nextPrng: prng,
      targeted: false,
      hit: false,
      swapped: false,
      nextAbilityState: seatAbility,
    };
  }

  let curWall = [...wall];
  let curPrng = prng;
  let curAbility = seatAbility;
  let anyTargeted = false;
  let anyHit = false;
  let anySwapped = false;

  for (const rule of matchingRules) {
    const ruleContext: NormalDrawContext = {
      ...context,
      declaredSuit: curAbility.declaredSuit,
      remainingCharges: curAbility.remainingCharges,
      seatAbility: curAbility,
    };
    const conditionsMet = rule.when.every((cond) => evaluateCondition(cond, ruleContext));
    if (!conditionsMet) continue;

    const matcher = buildSelectorMatcher(rule.effect.selector, ruleContext);
    const res = applyCandidateSwap({
      wall: curWall,
      matcher,
      ...(ruleContext.protectedTileIds ? { protectedTileIds: ruleContext.protectedTileIds } : {}),
      probability: rule.effect.probability,
      extraCandidates: rule.effect.extraCandidates,
      prng: curPrng,
    });
    curWall = res.nextWall;
    curPrng = res.nextPrng;
    if (res.targeted) anyTargeted = true;
    if (res.hit) anyHit = true;
    if (res.swapped) anySwapped = true;

    if (
      rule.effect.consumeCharge === true &&
      curAbility.remainingCharges !== null &&
      curAbility.remainingCharges > 0
    ) {
      curAbility = {
        ...curAbility,
        remainingCharges: curAbility.remainingCharges - 1,
      };
    }
    curAbility = applyConsumeState(curAbility, rule.effect.consumeState);
  }

  return {
    nextWall: curWall,
    nextPrng: curPrng,
    targeted: anyTargeted,
    hit: anyHit,
    swapped: anySwapped,
    nextAbilityState: curAbility,
  };
}

export function executeBeforeRinshanDraw(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly seatAbility: SeatAbilityState;
  readonly context: NormalDrawContext;
  readonly rinshanPool: readonly TileId[];
  readonly prng: PrngState;
}): NormalDrawExecutionResult {
  const { plan, abilityEnabled, seatAbility, context, rinshanPool, prng } = params;
  if (!abilityEnabled || plan.beforeRinshanDrawRules.length === 0) {
    return {
      nextWall: [...rinshanPool],
      nextPrng: prng,
      targeted: false,
      hit: false,
      swapped: false,
      nextAbilityState: seatAbility,
    };
  }

  let curPool = [...rinshanPool];
  let curPrng = prng;
  let curAbility = seatAbility;
  let anyTargeted = false;
  let anyHit = false;
  let anySwapped = false;

  for (const rule of plan.beforeRinshanDrawRules) {
    const ruleContext: NormalDrawContext = {
      ...context,
      declaredSuit: curAbility.declaredSuit,
      remainingCharges: curAbility.remainingCharges,
      seatAbility: curAbility,
    };
    const conditionsMet = rule.when.every((cond) => evaluateCondition(cond, ruleContext));
    if (!conditionsMet) continue;

    const matcher = buildSelectorMatcher(rule.effect.selector, ruleContext);
    const res = applyCandidateSwap({
      wall: curPool,
      matcher,
      probability: rule.effect.probability,
      extraCandidates: rule.effect.extraCandidates,
      prng: curPrng,
    });
    curPool = res.nextWall;
    curPrng = res.nextPrng;
    if (res.targeted) anyTargeted = true;
    if (res.hit) anyHit = true;
    if (res.swapped) anySwapped = true;
    curAbility = applyConsumeState(curAbility, rule.effect.consumeState);
  }

  return {
    nextWall: curPool,
    nextPrng: curPrng,
    targeted: anyTargeted,
    hit: anyHit,
    swapped: anySwapped,
    nextAbilityState: curAbility,
  };
}

function countPairsInHand(hand: readonly TileId[]): number {
  const counts = countKinds(hand.map(tileIdToKind));
  let pairs = 0;
  for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
    if ((counts[k] ?? 0) >= 2) pairs += 1;
  }
  return pairs;
}

function countSuitInHand(hand: readonly TileId[], suit: Suit): number {
  let count = 0;
  for (const id of hand) {
    if (kindToSuit(tileIdToKind(id)) === suit) count += 1;
  }
  return count;
}

function evaluateOpeningCondition(
  cond: OpeningDealCondition,
  ability: SeatAbilityState,
  handIndex: number,
  mode: 'east' | 'hanchan',
  roundNumber: number,
  isOorasu: boolean,
  score: number,
  rank: number
): boolean {
  if (cond === 'counterAttackActive') return ability.counterAttackActive;
  if (cond === 'tabooIntact') return !ability.tabooBroken;
  if (cond === 'evenRound') return roundNumber % 2 === 1;
  if (cond === 'isOorasuNotHarvested') return isOorasu && !ability.takamiHarvested;
  if (cond === 'teruChainActive') return ability.teruChainCount > 0 && !ability.teruChainBroken;
  if (cond === 'hasTeamReservation') return ability.teamReservationActiveThisRound;
  if (cond.kind === 'scoreAtMost') return score <= cond.maxScore;
  if (cond.kind === 'rankAtLeast') return rank >= cond.minRank;
  if (cond.kind === 'roundTierAtLeast') {
    return ability.roundTier !== null && ability.roundTier >= cond.minTier;
  }
  if (cond.kind === 'lateHands') return handIndex >= cond.minHandsInclusive;
  return handIndex >= (mode === 'east' ? cond.eastMin : cond.hanchanMin);
}

export function executeBeforeOpeningDeal(params: {
  readonly plans: readonly [
    CompiledAbilityPlan,
    CompiledAbilityPlan,
    CompiledAbilityPlan,
    CompiledAbilityPlan,
  ];
  readonly abilityEnabled: boolean;
  readonly handIndex?: number;
  readonly roundNumber?: number;
  readonly isOorasu?: boolean;
  readonly scores?: readonly [number, number, number, number];
  readonly ranks?: readonly [number, number, number, number];
  readonly mode?: 'east' | 'hanchan';
  readonly seatAbilities?: readonly [
    SeatAbilityState,
    SeatAbilityState,
    SeatAbilityState,
    SeatAbilityState,
  ];
  readonly hands: readonly [TileId[], TileId[], TileId[], TileId[]];
  readonly wall: readonly TileId[];
  readonly prng: PrngState;
}): {
  readonly hands: [TileId[], TileId[], TileId[], TileId[]];
  readonly nextWall: TileId[];
  readonly nextPrng: PrngState;
  readonly seatAbilities: [SeatAbilityState, SeatAbilityState, SeatAbilityState, SeatAbilityState];
} {
  const {
    plans,
    abilityEnabled,
    handIndex = 0,
    roundNumber = 0,
    isOorasu = false,
    scores = [25000, 25000, 25000, 25000],
    ranks = [1, 2, 3, 4],
    mode = 'east',
    seatAbilities,
    hands,
    wall,
    prng,
  } = params;
  const nextHands: [TileId[], TileId[], TileId[], TileId[]] = [
    [...hands[0]],
    [...hands[1]],
    [...hands[2]],
    [...hands[3]],
  ];
  const nextAbilities: [SeatAbilityState, SeatAbilityState, SeatAbilityState, SeatAbilityState] = [
    seatAbilities?.[0] ?? createInitialSeatAbility(plans[0].characterId),
    seatAbilities?.[1] ?? createInitialSeatAbility(plans[1].characterId),
    seatAbilities?.[2] ?? createInitialSeatAbility(plans[2].characterId),
    seatAbilities?.[3] ?? createInitialSeatAbility(plans[3].characterId),
  ];
  const openingDisruptImmuneSeats = new Set<number>();
  let curWall = [...wall];
  let curPrng = prng;

  if (!abilityEnabled) {
    return { hands: nextHands, nextWall: curWall, nextPrng: curPrng, seatAbilities: nextAbilities };
  }

  // Pass 1: Positive opening builders & harvests
  for (let s = 0; s < 4; s += 1) {
    const plan = plans[s]!;
    let ability = nextAbilities[s]!;
    for (const rule of plan.beforeOpeningDealRules) {
      if (rule.effect.kind === 'disruptOpponentOpeningHands') continue;
      if (rule.when) {
        const ok = rule.when.every((cond) =>
          evaluateOpeningCondition(
            cond,
            ability,
            handIndex,
            mode,
            roundNumber,
            isOorasu,
            scores[s]!,
            ranks[s]!
          )
        );
        if (!ok) continue;
      }

      if (rule.effect.kind === 'rollRoundTier') {
        const [roll, nextRng] = nextRandom(curPrng);
        curPrng = nextRng;
        const tier = 1 + Math.floor(roll * rule.effect.maxTier);
        ability = { ...ability, roundTier: Math.min(rule.effect.maxTier, Math.max(1, tier)) };
        nextAbilities[s] = ability;
        continue;
      }

      if (rule.effect.kind === 'rollRoundWave') {
        const [roll, nextRng] = nextRandom(curPrng);
        curPrng = nextRng;
        const wave = WAVE_STATES[Math.min(WAVE_STATES.length - 1, Math.floor(roll * WAVE_STATES.length))] ?? 'normal';
        ability = { ...ability, roundWaveState: wave };
        nextAbilities[s] = ability;
        continue;
      }

      const currentHand = nextHands[s]!;
      const pool = [...currentHand, ...curWall];
      if (pool.length < currentHand.length) continue;

      if (rule.effect.kind === 'takamiHarvest') {
        const chosen: TileId[] = [];
        const remaining: TileId[] = [...pool];
        for (const seedKind of ability.takamiSeeds) {
          if (chosen.length >= currentHand.length) break;
          const idx = remaining.findIndex((id) => tileIdToKind(id) === seedKind);
          if (idx !== -1) {
            chosen.push(remaining[idx]!);
            remaining.splice(idx, 1);
          }
        }
        while (chosen.length < currentHand.length && remaining.length > 0) {
          chosen.push(remaining.shift()!);
        }
        nextHands[s] = chosen;
        curWall = remaining;
        ability = { ...ability, takamiHarvested: true };
        nextAbilities[s] = ability;
        continue;
      }

      if (rule.effect.kind === 'openingHandGoal') {
        if (rule.effect.probability !== undefined) {
          const [roll, nextRng] = nextRandom(curPrng);
          curPrng = nextRng;
          if (roll >= rule.effect.probability) {
            continue;
          }
        }
        let bestHand = currentHand;
        let bestGoal = computeGoalTarget(rule.effect.goal, currentHand);
        let bestGoalScore = scoreHandForGoal(currentHand, bestGoal, rule.effect.goal);
        let bestPoolAfter = curWall;

        for (let c = 1; c < rule.effect.candidateHands; c += 1) {
          const [shuffledPool, nextRng] = shuffleArray(pool, curPrng);
          curPrng = nextRng;
          const candidateHand = shuffledPool.slice(0, currentHand.length);
          const candidateGoal = computeGoalTarget(rule.effect.goal, candidateHand);
          const candidateScore = scoreHandForGoal(candidateHand, candidateGoal, rule.effect.goal);
          if (candidateScore > bestGoalScore) {
            bestGoalScore = candidateScore;
            bestGoal = candidateGoal;
            bestHand = candidateHand;
            bestPoolAfter = shuffledPool.slice(currentHand.length);
          }
        }
        nextHands[s] = bestHand;
        curWall = bestPoolAfter;
        // Note: activeGoal is only set for explicit goal-tracking characters;
        // kan_triplets and koromo_honors_pairs are pure opening-hand preferences without abandon_goal UI.
        if (rule.effect.goal !== 'kan_triplets' && rule.effect.goal !== 'koromo_honors_pairs') {
          ability = { ...ability, activeGoal: bestGoal };
        }
        nextAbilities[s] = ability;
        continue;
      }

      const candidateCount =
        rule.effect.kind === 'openingHandQuality' && rule.effect.scaleWithTeruChain === true
          ? Math.min(8, rule.effect.candidateHands + ability.teruChainCount)
          : rule.effect.candidateHands;

      let bestHand = currentHand;
      let bestShanten = calculateShanten(currentHand.map(tileIdToKind), 0);
      let bestPairs = countPairsInHand(currentHand);
      let bestSuitCount =
        rule.effect.kind === 'openingHandSuitFocus'
          ? countSuitInHand(currentHand, rule.effect.suit)
          : 0;
      let bestPoolAfter = curWall;

      for (let c = 1; c < candidateCount; c += 1) {
        const [shuffledPool, nextRng] = shuffleArray(pool, curPrng);
        curPrng = nextRng;
        const candidateHand = shuffledPool.slice(0, currentHand.length);
        const candidateShanten = calculateShanten(candidateHand.map(tileIdToKind), 0);
        const candidatePairs = countPairsInHand(candidateHand);
        const candidateSuitCount =
          rule.effect.kind === 'openingHandSuitFocus'
            ? countSuitInHand(candidateHand, rule.effect.suit)
            : 0;

        const isBetter =
          rule.effect.kind === 'openingHandPairs'
            ? candidatePairs > bestPairs ||
              (candidatePairs === bestPairs && candidateShanten < bestShanten)
            : rule.effect.kind === 'openingHandSuitFocus'
              ? candidateSuitCount > bestSuitCount ||
                (candidateSuitCount === bestSuitCount && candidateShanten < bestShanten)
              : candidateShanten < bestShanten;

        if (isBetter) {
          bestShanten = candidateShanten;
          bestPairs = candidatePairs;
          bestSuitCount = candidateSuitCount;
          bestHand = candidateHand;
          bestPoolAfter = shuffledPool.slice(currentHand.length);
        }
      }

      nextHands[s] = bestHand;
      curWall = bestPoolAfter;
      if (
        rule.effect.kind === 'openingHandQuality' &&
        rule.effect.grantsOpeningDisruptImmunity === true
      ) {
        openingDisruptImmuneSeats.add(s);
      }
    }
  }

  // Pass 2: Opponent opening hand disruptions (respecting immunity, symmetric across multiple sources)
  for (let s = 0; s < 4; s += 1) {
    const plan = plans[s]!;
    const ability = nextAbilities[s]!;
    for (const rule of plan.beforeOpeningDealRules) {
      if (rule.effect.kind !== 'disruptOpponentOpeningHands') continue;
      if (rule.when) {
        const ok = rule.when.every((cond) =>
          evaluateOpeningCondition(
            cond,
            ability,
            handIndex,
            mode,
            roundNumber,
            isOorasu,
            scores[s]!,
            ranks[s]!
          )
        );
        if (!ok) continue;
      }

      for (let target = 0; target < 4; target += 1) {
        if (target === s) continue;
        const targetPlan = plans[target]!;
        if (
          rule.effect.respectedImmunityFlag === 'immuneToOpeningDisrupt' &&
          (targetPlan.immuneToOpeningDisrupt || openingDisruptImmuneSeats.has(target))
        ) {
          continue;
        }
        const currentTargetHand = nextHands[target]!;
        const pool = [...currentTargetHand, ...curWall];
        if (pool.length < currentTargetHand.length) continue;

        let worstHand = currentTargetHand;
        let worstShanten = calculateShanten(currentTargetHand.map(tileIdToKind), 0);
        let worstPoolAfter = curWall;

        for (let c = 1; c < rule.effect.candidateHands; c += 1) {
          const [shuffledPool, nextRng] = shuffleArray(pool, curPrng);
          curPrng = nextRng;
          const candidateHand = shuffledPool.slice(0, currentTargetHand.length);
          const candidateShanten = calculateShanten(candidateHand.map(tileIdToKind), 0);
          if (
            candidateShanten > worstShanten &&
            worstShanten < rule.effect.minTargetShanten
          ) {
            worstShanten = candidateShanten;
            worstHand = candidateHand;
            worstPoolAfter = shuffledPool.slice(currentTargetHand.length);
          }
        }
        nextHands[target] = worstHand;
        curWall = worstPoolAfter;
      }
    }
  }

  return {
    hands: nextHands,
    nextWall: curWall,
    nextPrng: curPrng,
    seatAbilities: nextAbilities,
  };
}

export function evaluateDrawSuppression(params: {
  readonly opponentPlans: readonly CompiledAbilityPlan[];
  readonly opponentContexts: readonly NormalDrawContext[];
  readonly abilityEnabled: boolean;
  readonly prng: PrngState;
  readonly targetSeat?: SeatIndex;
  readonly targetImmuneToDrawSeal?: boolean;
}): {
  readonly suppressed: boolean;
  readonly sealedByOpponentIndices: readonly number[];
  readonly nextPrng: PrngState;
} {
  const {
    opponentPlans,
    opponentContexts,
    abilityEnabled,
    prng,
    targetSeat,
    targetImmuneToDrawSeal = false,
  } = params;
  if (!abilityEnabled) {
    return { suppressed: false, sealedByOpponentIndices: [], nextPrng: prng };
  }
  let curPrng = prng;
  const sealedByOpponentIndices: number[] = [];

  // Pass 1: Deterministic single-target seal (e.g. Sae) takes priority over probabilistic global suppression
  if (targetSeat !== undefined && !targetImmuneToDrawSeal) {
    for (let i = 0; i < opponentPlans.length; i += 1) {
      const plan = opponentPlans[i]!;
      const ctx = opponentContexts[i]!;
      for (const rule of plan.suppressDrawEffectRules) {
        if (rule.targetMode !== 'sealedTarget') continue;
        if (ctx.seatAbility.sealedTargetSeat !== targetSeat) continue;
        if (!rule.when.every((cond) => evaluateCondition(cond, ctx))) continue;
        if (rule.probability >= 1) {
          sealedByOpponentIndices.push(i);
          break;
        }
        const [roll, nextRng] = nextRandom(curPrng);
        curPrng = nextRng;
        if (roll < rule.probability) {
          sealedByOpponentIndices.push(i);
          break;
        }
      }
    }
    if (sealedByOpponentIndices.length > 0) {
      return { suppressed: true, sealedByOpponentIndices, nextPrng: curPrng };
    }
  }

  // Pass 2: Global / probabilistic suppression (e.g. Shizuno)
  for (let i = 0; i < opponentPlans.length; i += 1) {
    const plan = opponentPlans[i]!;
    const ctx = opponentContexts[i]!;
    for (const rule of plan.suppressDrawEffectRules) {
      if (rule.targetMode === 'sealedTarget') continue;
      if (!rule.when.every((cond) => evaluateCondition(cond, ctx))) continue;
      const [roll, nextRng] = nextRandom(curPrng);
      curPrng = nextRng;
      if (roll < rule.probability) {
        return { suppressed: true, sealedByOpponentIndices: [], nextPrng: curPrng };
      }
    }
  }
  return { suppressed: false, sealedByOpponentIndices: [], nextPrng: curPrng };
}

export function applyRonSettlementProtection(params: {
  readonly loserPlan: CompiledAbilityPlan;
  readonly loserScore: number;
  readonly abilityEnabled: boolean;
  readonly baseWinnerPayments: readonly number[];
}): { readonly adjustedPayments: number[]; readonly totalFromLoser: number } {
  const { loserPlan, loserScore, abilityEnabled, baseWinnerPayments } = params;
  const totalBase = baseWinnerPayments.reduce((sum, p) => sum + p, 0);
  if (!abilityEnabled || loserPlan.beforeSettlementRules.length === 0 || totalBase === 0) {
    return { adjustedPayments: [...baseWinnerPayments], totalFromLoser: totalBase };
  }
  const rule = loserPlan.beforeSettlementRules[0]!;
  const maxPayable = Math.max(0, loserScore - rule.effect.minRemainingScore);
  if (totalBase <= maxPayable) {
    return { adjustedPayments: [...baseWinnerPayments], totalFromLoser: totalBase };
  }
  if (maxPayable === 0) {
    return { adjustedPayments: baseWinnerPayments.map(() => 0), totalFromLoser: 0 };
  }
  const ratio = maxPayable / totalBase;
  const scaled = baseWinnerPayments.map((p) => Math.floor((p * ratio) / 100) * 100);
  const scaledSum = scaled.reduce((sum, p) => sum + p, 0);
  const remainder = maxPayable - scaledSum;
  if (remainder > 0 && scaled.length > 0) {
    scaled[0] = scaled[0]! + remainder;
  }
  return {
    adjustedPayments: scaled,
    totalFromLoser: scaled.reduce((sum, p) => sum + p, 0),
  };
}

export function evaluateCallResponseBlock(params: {
  readonly discarderPlan: CompiledAbilityPlan;
  readonly responderPlan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly context: NormalDrawContext;
}): { readonly blocked: boolean; readonly applyFuritenOnBlockedRon: boolean } {
  const { discarderPlan, responderPlan, abilityEnabled, context } = params;
  if (!abilityEnabled || discarderPlan.beforeCallResponseRules.length === 0) {
    return { blocked: false, applyFuritenOnBlockedRon: false };
  }
  for (const rule of discarderPlan.beforeCallResponseRules) {
    const met = rule.when.every((cond) => evaluateCondition(cond, context));
    if (!met) continue;
    if (
      rule.effect.respectedImmunityFlag === 'immuneToResponseBlock' &&
      responderPlan.immuneToResponseBlock
    ) {
      continue;
    }
    return {
      blocked: true,
      applyFuritenOnBlockedRon: rule.effect.applyFuritenOnBlockedRon,
    };
  }
  return { blocked: false, applyFuritenOnBlockedRon: false };
}

export function getGrantedObservationKinds(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly context: NormalDrawContext;
}): Set<ObservationGrantKind> {
  const granted = new Set<ObservationGrantKind>();
  const { plan, abilityEnabled, context } = params;
  if (!abilityEnabled || plan.observationRules.length === 0) {
    return granted;
  }
  for (const rule of plan.observationRules) {
    if (rule.when.every((cond) => evaluateCondition(cond, context))) {
      granted.add(rule.grant);
    }
  }
  return granted;
}

export function applyAbilityEventTrigger(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly seatAbility: SeatAbilityState;
  readonly event: AbilityTriggerEvent;
  readonly meldKind?: 'chi' | 'pon' | 'daiminkan' | 'kakan' | 'ankan';
  readonly discardKind?: TileKind;
  readonly winBasePoints?: number;
  readonly actorSeat?: SeatIndex;
}): SeatAbilityState {
  const { plan, abilityEnabled, seatAbility, event, meldKind, discardKind, winBasePoints, actorSeat } = params;
  if (!abilityEnabled || plan.eventTriggerRules.length === 0) {
    return seatAbility;
  }
  let next = seatAbility;
  for (const rule of plan.eventTriggerRules) {
    if (rule.event !== event) continue;
    if (event === 'onMeldConfirmed' && rule.meldKinds) {
      if (!meldKind || !rule.meldKinds.includes(meldKind)) continue;
    }
    switch (rule.action) {
      case 'setAwakened':
        next = { ...next, awakenedRemainingHands: rule.value ?? 2 };
        break;
      case 'clearAwakened':
        next = { ...next, awakenedRemainingHands: 0 };
        break;
      case 'setCounterAttack':
        next = { ...next, counterAttackActive: true };
        break;
      case 'clearCounterAttack':
        next = { ...next, counterAttackActive: false };
        break;
      case 'breakTaboo':
        next = { ...next, tabooBroken: true };
        break;
      case 'grantPostCallBoost':
        next = { ...next, postCallBoostCharges: rule.value ?? 1 };
        break;
      case 'grantRinshanBoost':
        next = { ...next, rinshanBoostActive: true };
        break;
      case 'grantDisruptOthers':
        next = { ...next, disruptOthersNextDraws: rule.value ?? 3 };
        break;
      case 'setFirstRiichiBoost':
        next = { ...next, firstRiichiBoostActive: true };
        break;
      case 'recordTakamiSeed': {
        if (discardKind !== undefined && next.takamiSeeds.length < 13) {
          next = { ...next, takamiSeeds: [...next.takamiSeeds, discardKind] };
        }
        break;
      }
      case 'updateTeruChain': {
        if (winBasePoints === undefined || next.teruChainBroken) break;
        if (next.teruLastBasePoints === null) {
          next = { ...next, teruChainCount: 1, teruLastBasePoints: winBasePoints };
        } else if (winBasePoints >= next.teruLastBasePoints) {
          if (winBasePoints >= 8000) {
            next = { ...next, teruChainCount: 0, teruLastBasePoints: null };
          } else {
            next = {
              ...next,
              teruChainCount: next.teruChainCount + 1,
              teruLastBasePoints: winBasePoints,
            };
          }
        } else {
          next = { ...next, teruChainCount: 0, teruChainBroken: true };
        }
        break;
      }
      case 'sealThisRound':
        next = { ...next, sealedThisRound: true };
        break;
      case 'markWonThisRound':
        next = { ...next, wonThisRound: true };
        break;
      case 'setDuelTarget': {
        if (actorSeat !== undefined && !next.duelUsedThisRound && next.duelTargetSeat === null) {
          next = {
            ...next,
            duelTargetSeat: actorSeat,
            duelRemainingDraws: rule.value ?? 3,
            duelUsedThisRound: true,
          };
        }
        break;
      }
    }
  }
  return next;
}

export function canDeclareSuitWithPlan(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly seatAbility: SeatAbilityState;
  readonly isRiichi: boolean;
  readonly discardCount: number;
}): boolean {
  const { plan, abilityEnabled, seatAbility, isRiichi, discardCount } = params;
  if (!abilityEnabled) return false;
  const rule = plan.declareActionRules.find((r) => r.actionKind === 'declare_suit');
  if (!rule) return false;
  if (rule.oncePerRound && seatAbility.declaredThisRound) return false;
  if (rule.forbidInRiichi && isRiichi) return false;
  if (discardCount >= rule.maxDiscardsExclusive) return false;
  return true;
}

export function applyDeclareSuitWithPlan(params: {
  readonly plan: CompiledAbilityPlan;
  readonly seatAbility: SeatAbilityState;
  readonly suit: Exclude<Suit, 'z'>;
}): SeatAbilityState {
  const { plan, seatAbility, suit } = params;
  const rule = plan.declareActionRules.find((r) => r.actionKind === 'declare_suit');
  return {
    ...seatAbility,
    declaredSuit: suit,
    remainingCharges: rule ? rule.charges : null,
    declaredThisRound: true,
  };
}

export function canSealTargetWithPlan(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly seatAbility: SeatAbilityState;
  readonly isRiichi: boolean;
  readonly discardCount: number;
}): boolean {
  const { plan, abilityEnabled, seatAbility, isRiichi, discardCount } = params;
  if (!abilityEnabled) return false;
  const rule = plan.declareActionRules.find((r) => r.actionKind === 'seal_target');
  if (!rule) return false;
  const remaining = seatAbility.sealChargesRemaining ?? rule.charges;
  if (remaining <= 0) return false;
  if (rule.oncePerRound && seatAbility.sealedTargetThisRound) return false;
  if (rule.forbidInRiichi && isRiichi) return false;
  if (discardCount >= rule.maxDiscardsExclusive) return false;
  return true;
}

export function applySealTargetWithPlan(params: {
  readonly plan: CompiledAbilityPlan;
  readonly seatAbility: SeatAbilityState;
  readonly targetSeat: SeatIndex;
}): SeatAbilityState {
  const { plan, seatAbility, targetSeat } = params;
  const rule = plan.declareActionRules.find((r) => r.actionKind === 'seal_target');
  const currentCharges = seatAbility.sealChargesRemaining ?? rule?.charges ?? 0;
  return {
    ...seatAbility,
    sealedTargetSeat: targetSeat,
    sealedTargetThisRound: true,
    sealedTargetAttempted: false,
    sealChargesRemaining: Math.max(0, currentCharges - 1),
  };
}
