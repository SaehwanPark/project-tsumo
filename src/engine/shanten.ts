import {
  countKinds,
  TERMINAL_OR_HONOR_KINDS,
  TOTAL_TILE_KINDS,
} from './tiles';
import type { TileKind } from './types';

function calculateChiitoitsuShanten(counts: readonly number[]): number {
  let pairs = 0;
  let uniqueKinds = 0;
  for (let i = 0; i < TOTAL_TILE_KINDS; i += 1) {
    const c = counts[i] ?? 0;
    if (c >= 1) uniqueKinds += 1;
    if (c >= 2) pairs += 1;
  }
  return 6 - pairs + Math.max(0, 7 - uniqueKinds);
}

function calculateKokushiShanten(counts: readonly number[]): number {
  let unique = 0;
  let hasPair = 0;
  for (const k of TERMINAL_OR_HONOR_KINDS) {
    const c = counts[k] ?? 0;
    if (c >= 1) unique += 1;
    if (c >= 2) hasPair = 1;
  }
  return 13 - unique - hasPair;
}

interface SuitGroups {
  melds: number;
  taatsu: number;
}

function collectSuitCombinations(
  c: number[],
  idx: number,
  melds: number,
  taatsu: number,
  out: SuitGroups[]
): void {
  while (idx < 9 && (c[idx] ?? 0) === 0) {
    idx += 1;
  }
  if (idx >= 9) {
    out.push({ melds, taatsu });
    return;
  }

  const count = c[idx] ?? 0;

  // 1. Koutsu
  if (count >= 3) {
    c[idx] = count - 3;
    collectSuitCombinations(c, idx, melds + 1, taatsu, out);
    c[idx] = count;
  }

  // 2. Shuntsu
  if (idx <= 6 && (c[idx + 1] ?? 0) >= 1 && (c[idx + 2] ?? 0) >= 1) {
    c[idx] = count - 1;
    c[idx + 1] = (c[idx + 1] ?? 0) - 1;
    c[idx + 2] = (c[idx + 2] ?? 0) - 1;
    collectSuitCombinations(c, idx, melds + 1, taatsu, out);
    c[idx] = count;
    c[idx + 1] = (c[idx + 1] ?? 0) + 1;
    c[idx + 2] = (c[idx + 2] ?? 0) + 1;
  }

  // 3. Pair as taatsu
  if (count >= 2) {
    c[idx] = count - 2;
    collectSuitCombinations(c, idx, melds, taatsu + 1, out);
    c[idx] = count;
  }

  // 4. Ryanmen / Penchan taatsu
  if (idx <= 7 && (c[idx + 1] ?? 0) >= 1) {
    c[idx] = count - 1;
    c[idx + 1] = (c[idx + 1] ?? 0) - 1;
    collectSuitCombinations(c, idx, melds, taatsu + 1, out);
    c[idx] = count;
    c[idx + 1] = (c[idx + 1] ?? 0) + 1;
  }

  // 5. Kanchan taatsu
  if (idx <= 6 && (c[idx + 2] ?? 0) >= 1) {
    c[idx] = count - 1;
    c[idx + 2] = (c[idx + 2] ?? 0) - 1;
    collectSuitCombinations(c, idx, melds, taatsu + 1, out);
    c[idx] = count;
    c[idx + 2] = (c[idx + 2] ?? 0) + 1;
  }

  // 6. Skip this tile
  c[idx] = count - 1;
  collectSuitCombinations(c, idx, melds, taatsu, out);
  c[idx] = count;
}

function pruneSuitOptions(options: SuitGroups[]): SuitGroups[] {
  const bestByMeld = new Map<number, number>();
  for (const opt of options) {
    const prev = bestByMeld.get(opt.melds);
    if (prev === undefined || opt.taatsu > prev) {
      bestByMeld.set(opt.melds, opt.taatsu);
    }
  }
  const result: SuitGroups[] = [];
  for (const [melds, taatsu] of bestByMeld.entries()) {
    result.push({ melds, taatsu });
  }
  return result;
}

function calculateStandardShanten(
  counts: readonly number[],
  meldCount: number
): number {
  const maxGroups = 4 - meldCount;
  let bestShanten = 8 - 2 * meldCount;

  const evaluateWithoutPair = (work: number[], hasPair: boolean): number => {
    const suitResults: SuitGroups[][] = [];
    for (let s = 0; s < 3; s += 1) {
      const slice = work.slice(s * 9, s * 9 + 9);
      const raw: SuitGroups[] = [];
      collectSuitCombinations(slice, 0, 0, 0, raw);
      suitResults.push(pruneSuitOptions(raw));
    }

    let honorMelds = 0;
    let honorTaatsu = 0;
    for (let k = 27; k < TOTAL_TILE_KINDS; k += 1) {
      const c = work[k] ?? 0;
      if (c >= 3) honorMelds += 1;
      else if (c === 2) honorTaatsu += 1;
    }

    let minShanten = 8 - 2 * meldCount;
    const s0 = suitResults[0] ?? [{ melds: 0, taatsu: 0 }];
    const s1 = suitResults[1] ?? [{ melds: 0, taatsu: 0 }];
    const s2 = suitResults[2] ?? [{ melds: 0, taatsu: 0 }];

    for (const a of s0) {
      for (const b of s1) {
        for (const c of s2) {
          const totalMelds = a.melds + b.melds + c.melds + honorMelds;
          const totalTaatsu = a.taatsu + b.taatsu + c.taatsu + honorTaatsu;
          const usableTaatsu = Math.min(totalTaatsu, Math.max(0, maxGroups - totalMelds));
          const score = 2 * totalMelds + usableTaatsu + (hasPair ? 1 : 0);
          const shanten = 8 - 2 * meldCount - score;
          if (shanten < minShanten) {
            minShanten = shanten;
          }
        }
      }
    }
    return minShanten;
  };

  const work = [...counts];
  // Without explicit pair
  bestShanten = Math.min(bestShanten, evaluateWithoutPair(work, false));

  // With each possible pair
  for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
    if ((work[k] ?? 0) >= 2) {
      work[k] = (work[k] ?? 0) - 2;
      bestShanten = Math.min(bestShanten, evaluateWithoutPair(work, true));
      work[k] = (work[k] ?? 0) + 2;
    }
  }

  return bestShanten;
}

export function calculateShantenFromCounts(
  counts: readonly number[],
  meldCount: number
): number {
  let best = calculateStandardShanten(counts, meldCount);
  if (meldCount === 0) {
    best = Math.min(
      best,
      calculateChiitoitsuShanten(counts),
      calculateKokushiShanten(counts)
    );
  }
  return best;
}

export function calculateShanten(
  closedKinds: readonly TileKind[],
  meldCount: number
): number {
  const counts = countKinds(closedKinds);
  return calculateShantenFromCounts(counts, meldCount);
}

/**
 * Returns all TileKinds (0..33) that complete a 13-tile (after melds) closed hand.
 * Excludes tiles where all 4 copies are already in closedCounts (or totalOwnedCounts if provided).
 */
export function getWaits(
  closedKinds: readonly TileKind[],
  meldCount: number,
  totalOwnedCounts?: readonly number[]
): TileKind[] {
  const counts = countKinds(closedKinds);
  if (calculateShantenFromCounts(counts, meldCount) > 0) {
    return [];
  }
  const waits: TileKind[] = [];
  for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
    const owned = totalOwnedCounts ? (totalOwnedCounts[k] ?? 0) : (counts[k] ?? 0);
    if (owned >= 4) continue;
    counts[k] = (counts[k] ?? 0) + 1;
    if (calculateShantenFromCounts(counts, meldCount) === -1) {
      waits.push(k);
    }
    counts[k] = (counts[k] ?? 0) - 1;
  }
  return waits;
}

export interface DiscardWaitAnalysis {
  readonly discardKind: TileKind;
  readonly shanten: number;
  readonly waits: readonly TileKind[];
}

export function analyzeDiscardOptions(
  closed14Kinds: readonly TileKind[],
  meldCount: number,
  totalOwnedCounts?: readonly number[]
): DiscardWaitAnalysis[] {
  const counts = countKinds(closed14Kinds);
  const results: DiscardWaitAnalysis[] = [];

  for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
    if ((counts[k] ?? 0) === 0) continue;
    counts[k] = (counts[k] ?? 0) - 1;
    const shanten = calculateShantenFromCounts(counts, meldCount);
    let waits: TileKind[] = [];
    if (shanten === 0) {
      waits = [];
      for (let w = 0; w < TOTAL_TILE_KINDS; w += 1) {
        const owned = totalOwnedCounts ? (totalOwnedCounts[w] ?? 0) : (counts[w] ?? 0);
        if (owned >= 4) continue;
        counts[w] = (counts[w] ?? 0) + 1;
        if (calculateShantenFromCounts(counts, meldCount) === -1) {
          waits.push(w);
        }
        counts[w] = (counts[w] ?? 0) - 1;
      }
    }
    results.push({ discardKind: k, shanten, waits });
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return results;
}
