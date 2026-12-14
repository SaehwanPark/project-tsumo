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
import type { Suit, TileId, TileKind } from '../types';
import type {
  AbilityTriggerEvent,
  BeforeNormalDrawRule,
  CharacterId,
  CompiledAbilityPlan,
  NormalDrawCondition,
  NormalDrawContext,
  NormalDrawExecutionResult,
  ObservationGrantKind,
  OpeningDealCondition,
  SeatAbilityState,
  StateConsumeKind,
  TileSelector,
} from './types';

export function createInitialSeatAbility(characterId: CharacterId): SeatAbilityState {
  return {
    characterId,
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
  };
}

export function resetSeatAbilityForNewRound(prev: SeatAbilityState): SeatAbilityState {
  return {
    ...createInitialSeatAbility(prev.characterId),
    awakenedRemainingHands:
      prev.awakenedRemainingHands > 0 ? prev.awakenedRemainingHands - 1 : 0,
    tabooBroken: prev.tabooBroken,
    counterAttackActive: prev.counterAttackActive,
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
  }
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
  const { wall, targetKinds, matcher, probability, extraCandidates, prng } = params;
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

  if (firstHit || wall.length <= 1 || extraCandidates <= 0) {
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
    if (candidate !== undefined && resolvedMatcher.matches(candidate)) {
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
  }
}

export function executeBeforeNormalDraw(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly seatAbility: SeatAbilityState;
  readonly context: NormalDrawContext;
  readonly wall: readonly TileId[];
  readonly prng: PrngState;
  readonly subjectFilter?: 'owner' | 'others' | 'leader';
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
  mode: 'east' | 'hanchan'
): boolean {
  if (cond === 'counterAttackActive') return ability.counterAttackActive;
  if (cond === 'tabooIntact') return !ability.tabooBroken;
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
} {
  const {
    plans,
    abilityEnabled,
    handIndex = 0,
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
  let curWall = [...wall];
  let curPrng = prng;

  if (!abilityEnabled) {
    return { hands: nextHands, nextWall: curWall, nextPrng: curPrng };
  }

  for (let s = 0; s < 4; s += 1) {
    const plan = plans[s]!;
    const ability = seatAbilities?.[s];
    for (const rule of plan.beforeOpeningDealRules) {
      if (rule.when && ability) {
        const ok = rule.when.every((cond) =>
          evaluateOpeningCondition(cond, ability, handIndex, mode)
        );
        if (!ok) continue;
      }
      const currentHand = nextHands[s]!;
      const pool = [...currentHand, ...curWall];
      if (pool.length < currentHand.length) continue;

      let bestHand = currentHand;
      let bestShanten = calculateShanten(currentHand.map(tileIdToKind), 0);
      let bestPairs = countPairsInHand(currentHand);
      let bestSuitCount =
        rule.effect.kind === 'openingHandSuitFocus'
          ? countSuitInHand(currentHand, rule.effect.suit)
          : 0;
      let bestPoolAfter = curWall;

      for (let c = 1; c < rule.effect.candidateHands; c += 1) {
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
    }
  }

  return {
    hands: nextHands,
    nextWall: curWall,
    nextPrng: curPrng,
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
}): SeatAbilityState {
  const { plan, abilityEnabled, seatAbility, event, meldKind } = params;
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
