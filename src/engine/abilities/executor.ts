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
  CharacterId,
  CompiledAbilityPlan,
  NormalDrawCondition,
  NormalDrawContext,
  NormalDrawExecutionResult,
  SeatAbilityState,
  TileSelector,
} from './types';

export function createInitialSeatAbility(characterId: CharacterId): SeatAbilityState {
  return {
    characterId,
    declaredSuit: null,
    remainingCharges: null,
    declaredThisRound: false,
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
      if (ctx.firstDoraIndicator !== undefined) {
        targets.add(doraFromIndicator(ctx.firstDoraIndicator));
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

export function executeBeforeNormalDraw(params: {
  readonly plan: CompiledAbilityPlan;
  readonly abilityEnabled: boolean;
  readonly seatAbility: SeatAbilityState;
  readonly context: NormalDrawContext;
  readonly wall: readonly TileId[];
  readonly prng: PrngState;
}): NormalDrawExecutionResult {
  const { plan, abilityEnabled, seatAbility, context, wall, prng } = params;
  if (!abilityEnabled || plan.beforeNormalDrawRules.length === 0) {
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

  for (const rule of plan.beforeNormalDrawRules) {
    const ruleContext: NormalDrawContext = {
      ...context,
      declaredSuit: curAbility.declaredSuit,
      remainingCharges: curAbility.remainingCharges,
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

export function executeBeforeOpeningDeal(params: {
  readonly plans: readonly [
    CompiledAbilityPlan,
    CompiledAbilityPlan,
    CompiledAbilityPlan,
    CompiledAbilityPlan,
  ];
  readonly abilityEnabled: boolean;
  readonly hands: readonly [TileId[], TileId[], TileId[], TileId[]];
  readonly wall: readonly TileId[];
  readonly prng: PrngState;
}): {
  readonly hands: [TileId[], TileId[], TileId[], TileId[]];
  readonly nextWall: TileId[];
  readonly nextPrng: PrngState;
} {
  const { plans, abilityEnabled, hands, wall, prng } = params;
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
    for (const rule of plan.beforeOpeningDealRules) {
      if (rule.effect.kind !== 'openingHandQuality') continue;
      const currentHand = nextHands[s]!;
      const pool = [...currentHand, ...curWall];
      if (pool.length < currentHand.length) continue;

      let bestHand = currentHand;
      let bestShanten = calculateShanten(currentHand.map(tileIdToKind), 0);
      let bestPoolAfter = curWall;

      for (let c = 1; c < rule.effect.candidateHands; c += 1) {
        const [shuffledPool, nextRng] = shuffleArray(pool, curPrng);
        curPrng = nextRng;
        const candidateHand = shuffledPool.slice(0, currentHand.length);
        const candidateShanten = calculateShanten(candidateHand.map(tileIdToKind), 0);
        if (candidateShanten < bestShanten) {
          bestShanten = candidateShanten;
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
