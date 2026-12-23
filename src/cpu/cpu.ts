import {
  calculateShantenFromCounts,
  countKinds,
  doraFromIndicator,
  getCharacterPlan,
  getWaits,
  isRedFive,
  isTerminalOrHonor,
  kindToSuit,
  nextRandom,
  tileIdToKind,
  TOTAL_TILE_KINDS,
  type PlayerAction,
  type PrngState,
  type SeatObservation,
  type Suit,
  type TileId,
  type TileKind,
} from '../engine';

export type CpuLevel = 'basic' | 'standard';
export type CpuStyle = 'balanced' | 'fast' | 'menzen' | 'honitsu' | 'defensive';

export interface CpuOptions {
  readonly level?: CpuLevel;
  readonly style?: CpuStyle;
}

export function estimateVisibleCounts(obs: SeatObservation): number[] {
  const counts = new Array<number>(TOTAL_TILE_KINDS).fill(0);
  for (const id of obs.myHand) {
    const k = tileIdToKind(id);
    counts[k] = (counts[k] ?? 0) + 1;
  }
  for (const d of obs.doraIndicators) {
    counts[d] = (counts[d] ?? 0) + 1;
  }
  for (const seat of obs.seats) {
    for (const m of seat.melds) {
      for (const id of m.tiles) {
        const k = tileIdToKind(id);
        counts[k] = (counts[k] ?? 0) + 1;
      }
    }
    for (const disc of seat.discards) {
      if (disc.calledBySeat === null) {
        const k = tileIdToKind(disc.tileId);
        counts[k] = (counts[k] ?? 0) + 1;
      }
    }
  }
  return counts;
}

function estimateUkeire(
  closedCounts: number[],
  meldCount: number,
  visibleCounts: readonly number[],
  currentShanten: number
): number {
  let score = 0;
  for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
    const rem = Math.max(0, 4 - (visibleCounts[k] ?? 0));
    if (rem === 0) continue;
    closedCounts[k] = (closedCounts[k] ?? 0) + 1;
    const nextShanten = calculateShantenFromCounts(closedCounts, meldCount);
    closedCounts[k] = (closedCounts[k] ?? 0) - 1;
    if (nextShanten < currentShanten) {
      score += rem;
    }
  }
  return score;
}

function isSujiOfDiscards(kind: TileKind, discardKinds: ReadonlySet<TileKind>): boolean {
  if (kind >= 27) return false;
  const base = Math.floor(kind / 9) * 9;
  const num = (kind % 9) + 1;
  if (num <= 3) return discardKinds.has(base + num + 2); // 1<-4, 2<-5, 3<-6
  if (num >= 7) return discardKinds.has(base + num - 4); // 7<-4, 8<-5, 9<-6
  if (num === 4) return discardKinds.has(base + 0) && discardKinds.has(base + 6);
  if (num === 5) return discardKinds.has(base + 1) && discardKinds.has(base + 7);
  if (num === 6) return discardKinds.has(base + 2) && discardKinds.has(base + 8);
  return false;
}

function getDangerScore(
  kind: TileKind,
  obs: SeatObservation
): number {
  let danger = 0;
  for (const seat of obs.seats) {
    if (seat.seat === obs.mySeat || !seat.isRiichi) continue;
    const discardKinds = new Set(seat.discards.map((d) => tileIdToKind(d.tileId)));
    if (discardKinds.has(kind)) continue; // 현물
    if (kind >= 27) {
      danger += 12;
      continue;
    }
    const n = (kind % 9) + 1;
    const baseDanger = n >= 3 && n <= 7 ? 36 : 22;
    danger += isSujiOfDiscards(kind, discardKinds) ? Math.round(baseDanger * 0.55) : baseDanger;
  }
  return danger;
}

function isOorasuRound(obs: SeatObservation): boolean {
  return (
    (obs.mode === 'east' && obs.roundWind === 'east' && obs.roundNumber === 3) ||
    (obs.mode === 'hanchan' && obs.roundWind === 'south' && obs.roundNumber === 3)
  );
}

function evaluateDiscardUtility(
  tileId: TileId,
  riichi: boolean,
  obs: SeatObservation,
  visibleCounts: readonly number[],
  options: CpuOptions
): number {
  const level = options.level ?? 'standard';
  const style = options.style ?? 'balanced';
  const mySeat = obs.seats[obs.mySeat];
  const meldCount = mySeat.melds.length;
  const remaining = obs.myHand.filter((id) => id !== tileId);
  const remainingCounts = countKinds(remaining.map(tileIdToKind));
  const shanten = calculateShantenFromCounts(remainingCounts, meldCount);
  const ukeire = estimateUkeire(remainingCounts, meldCount, visibleCounts, shanten);

  let utility = -shanten * 1000 + ukeire * 18;
  if (riichi && shanten === 0) {
    const waits = getWaits(remaining.map(tileIdToKind), meldCount);
    const waitCount = waits.reduce(
      (sum, w) => sum + Math.max(0, 4 - (visibleCounts[w] ?? 0)),
      0
    );
    utility += 180 + waitCount * 15;
  }

  // Prefer keeping dora & red 5
  const kind = tileIdToKind(tileId);
  const doraKinds = obs.doraIndicators.map(doraFromIndicator);
  if (doraKinds.includes(kind)) utility -= 60;
  if (isRedFive(tileId)) utility -= 45;

  // Prefer keeping East/North for North-wind kimon rule (c47_hatsumi)
  const effectiveId = mySeat.copiedCharacterId ?? mySeat.characterId;
  if (
    obs.abilityEnabled &&
    mySeat.wind === 'north' &&
    effectiveId === 'c47_hatsumi' &&
    (kind === 27 || kind === 30)
  ) {
    utility -= 80;
  }

  // Myeonghwa (c56_myeonghwa): retain own seat wind (and south in south round)
  if (obs.abilityEnabled && effectiveId === 'c56_myeonghwa') {
    const seatWindKind =
      mySeat.wind === 'east' ? 27 : mySeat.wind === 'south' ? 28 : mySeat.wind === 'west' ? 29 : 30;
    if (kind === seatWindKind || (obs.roundWind === 'south' && kind === 28)) {
      utility -= 75;
    }
  }

  // Toyone (c53_toyone): prefer chasing riichi to trigger senbu against first riichi opponent
  if (
    obs.abilityEnabled &&
    effectiveId === 'c53_toyone' &&
    riichi &&
    obs.firstRiichiSeat !== null &&
    obs.firstRiichiSeat !== obs.mySeat
  ) {
    utility += 120;
  }

  // Prefer discarding isolated terminals/honors slightly on ties
  if (isTerminalOrHonor(kind)) {
    utility += 6;
  }

  if (style === 'honitsu') {
    const suitCounts = [0, 0, 0];
    for (const id of remaining) {
      const k = tileIdToKind(id);
      if (k < 27) {
        const s = Math.floor(k / 9);
        suitCounts[s] = (suitCounts[s] ?? 0) + 1;
      }
    }
    const maxSuit = Math.max(...suitCounts);
    if (kind < 27 && Math.floor(kind / 9) === suitCounts.indexOf(maxSuit)) {
      utility -= 40;
    }
  }

  // Defense & score-situation awareness in standard level
  if (level === 'standard' && !riichi && shanten >= 1) {
    const anyRiichi = obs.seats.some((s) => s.seat !== obs.mySeat && s.isRiichi);
    if (anyRiichi) {
      const danger = getDangerScore(kind, obs);
      const myScore = obs.seats[obs.mySeat].score;
      const topScore = Math.max(...obs.seats.map((s) => s.score));
      const inOorasu = isOorasuRound(obs);
      const isTrailingHard = inOorasu && topScore - myScore >= 4000;
      const isLeadingSafely = inOorasu && myScore === topScore;
      let defenseWeight = style === 'defensive' ? 4.5 : shanten >= 2 ? 3.0 : 1.2;
      if (isLeadingSafely) defenseWeight *= 1.4;
      if (isTrailingHard && shanten === 1) defenseWeight *= 0.4;
      utility -= danger * defenseWeight;
    }
  }

  return utility;
}

export function chooseCpuAction(
  obs: SeatObservation,
  prng: PrngState,
  options: CpuOptions = {}
): { action: PlayerAction; nextPrng: PrngState } {
  const actions = obs.legalActions;
  if (actions.length === 0) {
    throw new Error('CPU가 선택할 합법 행동이 없습니다.');
  }

  // Always win
  const tsumo = actions.find((a) => a.type === 'tsumo');
  if (tsumo) return { action: tsumo, nextPrng: prng };
  const ron = actions.find((a) => a.type === 'ron');
  if (ron) return { action: ron, nextPrng: prng };

  const visibleCounts = estimateVisibleCounts(obs);
  const mySeatInfo = obs.seats[obs.mySeat];
  const effectiveCharId = mySeatInfo.copiedCharacterId ?? mySeatInfo.characterId;
  const cpuPolicy = getCharacterPlan(effectiveCharId)?.cpuPolicy;
  const style: CpuStyle =
    options.style ??
    (obs.abilityEnabled &&
    ((mySeatInfo.declaredSuit !== null && cpuPolicy?.declaredSuitStyle === 'honitsu') ||
      (cpuPolicy?.awakenedStyle === 'honitsu' &&
        obs.abilityObservation?.dangerTileKindsBySeat !== undefined))
      ? 'honitsu'
      : obs.abilityEnabled && cpuPolicy?.preferredStyle === 'menzen'
        ? 'menzen'
        : 'balanced');

  // Suit declaration guided by character CPU policy
  const declareActions = actions.filter(
    (a): a is Extract<PlayerAction, { type: 'declare_suit' }> => a.type === 'declare_suit'
  );
  if (declareActions.length > 0 && obs.abilityEnabled && cpuPolicy) {
    const suitCounts: Record<Exclude<Suit, 'z'>, number> = { m: 0, p: 0, s: 0 };
    for (const id of obs.myHand) {
      const s = kindToSuit(tileIdToKind(id));
      if (s !== 'z') suitCounts[s] += 1;
    }
    const suits: Array<Exclude<Suit, 'z'>> = ['m', 'p', 's'];
    const bestSuit = suits.sort(
      (a, b) => suitCounts[b] - suitCounts[a]
    )[0]!;
    if (
      suitCounts[bestSuit] >= cpuPolicy.suitDeclarationMinCount ||
      mySeatInfo.discards.length >= cpuPolicy.suitDeclarationDiscardFallback
    ) {
      const match = declareActions.find((a) => a.suit === bestSuit);
      if (match) return { action: match, nextPrng: prng };
    }
  }

  // Target seal guided by opponent ability threat & score (e.g. c52_sae)
  const sealActions = actions.filter(
    (a): a is Extract<PlayerAction, { type: 'seal_target' }> => a.type === 'seal_target'
  );
  if (sealActions.length > 0 && obs.abilityEnabled) {
    const candidates = sealActions
      .map((action) => {
        const opp = obs.seats[action.targetSeat];
        const oppPlan = getCharacterPlan(opp.copiedCharacterId ?? opp.characterId);
        const drawRuleCount =
          (oppPlan?.beforeNormalDrawRules.filter((r) => (r.subject ?? 'owner') === 'owner').length ?? 0) +
          (oppPlan?.beforeRinshanDrawRules.length ?? 0);
        const isAbilityThreat = drawRuleCount > 0 || oppPlan?.copyPoolPolicy !== null;
        return { action, score: opp.score, drawRuleCount, isAbilityThreat };
      })
      .filter((c) => c.isAbilityThreat)
      .sort((a, b) => b.score - a.score || b.drawRuleCount - a.drawRuleCount);
    if (candidates.length > 0) {
      return { action: candidates[0]!.action, nextPrng: prng };
    }
  }

  // Call response phase
  if (obs.phaseType === 'call_response' || obs.phaseType === 'kan_response') {
    const mySeat = obs.seats[obs.mySeat];
    const currentCounts = countKinds(obs.myHand.map(tileIdToKind));
    const currentShanten = calculateShantenFromCounts(currentCounts, mySeat.melds.length);

    if (style !== 'menzen') {
      // Check pon / chi / minkan that reduces shanten (or maintains shanten if ability benefits from calls)
      for (const a of actions) {
        if (a.type === 'minkan' && obs.abilityEnabled && cpuPolicy?.preferAnkanAndKakan === true) {
          return { action: a, nextPrng: prng };
        }
        if (a.type === 'pon' || a.type === 'chi') {
          const removeSet = new Set<TileId>(a.tiles);
          const after = obs.myHand.filter((id) => !removeSet.has(id)).map(tileIdToKind);
          const nextShanten = calculateShantenFromCounts(
            countKinds(after),
            mySeat.melds.length + 1
          );
          if (
            nextShanten < currentShanten ||
            ((style === 'fast' || (obs.abilityEnabled && cpuPolicy?.preferCallsForAbility === true)) &&
              nextShanten <= currentShanten)
          ) {
            return { action: a, nextPrng: prng };
          }
        }
      }
    }
    const pass = actions.find((a) => a.type === 'pass');
    return { action: pass ?? actions[0]!, nextPrng: prng };
  }

  // Ankan / Kakan when ability benefits from rinshan/calls (e.g. C01 Saki, C22 Ako)
  if (
    obs.abilityEnabled &&
    (cpuPolicy?.preferCallsForAbility === true || cpuPolicy?.preferAnkanAndKakan === true)
  ) {
    if (cpuPolicy?.preferAnkanAndKakan === true) {
      const ankanAction = actions.find((a) => a.type === 'ankan');
      if (ankanAction) return { action: ankanAction, nextPrng: prng };
    }
    const kakanAction = actions.find((a) => a.type === 'kakan');
    if (kakanAction) {
      return { action: kakanAction, nextPrng: prng };
    }
  }

  // Consider abandoning active goal if late wall and still far from tenpai
  const abandonGoal = actions.find((a) => a.type === 'abandon_goal');
  if (abandonGoal && obs.remainingWallCount < 18) {
    const myCounts = countKinds(obs.myHand.map(tileIdToKind));
    const curShanten = calculateShantenFromCounts(myCounts, obs.seats[obs.mySeat].melds.length);
    if (curShanten >= 2) {
      return { action: abandonGoal, nextPrng: prng };
    }
  }

  // Discard phase
  const discardActions = actions.filter(
    (a): a is Extract<PlayerAction, { type: 'discard' }> => a.type === 'discard'
  );
  if (discardActions.length > 0) {
    let filteredDiscards = discardActions;
    if (
      obs.abilityEnabled &&
      cpuPolicy?.avoidPublicDoraDiscard === true &&
      !mySeatInfo.tabooBroken
    ) {
      const publicDoraKinds = new Set(obs.doraIndicators.map(doraFromIndicator));
      const nonDoraDiscards = discardActions.filter(
        (a) => !isRedFive(a.tileId) && !publicDoraKinds.has(tileIdToKind(a.tileId))
      );
      if (nonDoraDiscards.length > 0) {
        filteredDiscards = nonDoraDiscards;
      }
    }

    if (
      obs.abilityEnabled &&
      cpuPolicy?.avoidDangerWhenObserved === true &&
      obs.abilityObservation?.dangerTileKindsBySeat
    ) {
      const dangerousSet = new Set<TileKind>();
      for (const entry of obs.abilityObservation.dangerTileKindsBySeat) {
        for (const k of entry.dangerousKinds) {
          dangerousSet.add(k);
        }
      }
      if (dangerousSet.size > 0) {
        const safeDiscards = filteredDiscards.filter(
          (a) => !dangerousSet.has(tileIdToKind(a.tileId))
        );
        if (safeDiscards.length > 0) {
          filteredDiscards = safeDiscards;
        }
      }
    }

    let bestUtility = -Infinity;
    let bestCandidates: Array<Extract<PlayerAction, { type: 'discard' }>> = [];

    for (const a of filteredDiscards) {
    const u = evaluateDiscardUtility(a.tileId, a.riichi, obs, visibleCounts, options);
    const goalPenalty =
      obs.abilityObservation?.targetGoal?.targetKinds.includes(tileIdToKind(a.tileId))
        ? -25
        : 0;
    const adjusted = u + goalPenalty;
      if (adjusted > bestUtility) {
        bestUtility = adjusted;
        bestCandidates = [a];
      } else if (adjusted === bestUtility) {
        bestCandidates.push(a);
      }
    }

    const [r, nextPrng] = nextRandom(prng);
    const chosen = bestCandidates[Math.floor(r * bestCandidates.length)] ?? bestCandidates[0]!;
    return { action: chosen, nextPrng };
  }

  const [r, nextPrng] = nextRandom(prng);
  const fallback = actions[Math.floor(r * actions.length)] ?? actions[0]!;
  return { action: fallback, nextPrng };
}
