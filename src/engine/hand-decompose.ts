import {
  countKinds,
  kindToNumber,
  kindToSuit,
  TERMINAL_OR_HONOR_KINDS,
  tileIdToKind,
  TOTAL_TILE_KINDS,
} from './tiles';
import type {
  ChiitoitsuDecomposition,
  DecomposedMeld,
  HandDecomposition,
  KokushiDecomposition,
  Meld,
  StandardDecomposition,
  TileKind,
  WaitType,
} from './types';

function meldToDecomposed(meld: Meld): DecomposedMeld {
  const firstId = meld.tiles[0];
  const firstKind = tileIdToKind(firstId);
  switch (meld.kind) {
    case 'chi': {
      const kinds = meld.tiles.map(tileIdToKind).sort((a, b) => a - b);
      return {
        type: 'shuntsu',
        firstKind: kinds[0] ?? firstKind,
        isOpen: true,
      };
    }
    case 'pon':
      return { type: 'koutsu', tileKind: firstKind, isOpen: true };
    case 'minkan':
    case 'kakan':
      return { type: 'kantsu', tileKind: firstKind, isOpen: true };
    case 'ankan':
      return { type: 'kantsu', tileKind: firstKind, isOpen: false };
  }
}

function extractClosedMelds(
  counts: number[],
  idx: number,
  targetMelds: number,
  current: DecomposedMeld[],
  out: DecomposedMeld[][]
): void {
  if (current.length === targetMelds) {
    for (let i = 0; i < TOTAL_TILE_KINDS; i += 1) {
      if ((counts[i] ?? 0) !== 0) return;
    }
    out.push([...current]);
    return;
  }

  while (idx < TOTAL_TILE_KINDS && (counts[idx] ?? 0) === 0) {
    idx += 1;
  }
  if (idx >= TOTAL_TILE_KINDS) return;

  const c = counts[idx] ?? 0;
  // Koutsu
  if (c >= 3) {
    counts[idx] = c - 3;
    current.push({ type: 'koutsu', tileKind: idx, isOpen: false });
    extractClosedMelds(counts, idx, targetMelds, current, out);
    current.pop();
    counts[idx] = c;
  }

  // Shuntsu (only suited tiles 0..26, number <= 7)
  if (idx < 27 && idx % 9 <= 6 && (counts[idx + 1] ?? 0) >= 1 && (counts[idx + 2] ?? 0) >= 1) {
    counts[idx] = c - 1;
    counts[idx + 1] = (counts[idx + 1] ?? 0) - 1;
    counts[idx + 2] = (counts[idx + 2] ?? 0) - 1;
    current.push({ type: 'shuntsu', firstKind: idx, isOpen: false });
    extractClosedMelds(counts, idx, targetMelds, current, out);
    current.pop();
    counts[idx] = c;
    counts[idx + 1] = (counts[idx + 1] ?? 0) + 1;
    counts[idx + 2] = (counts[idx + 2] ?? 0) + 1;
  }
}

function determineWaitType(meld: DecomposedMeld, winKind: TileKind): WaitType | null {
  if (meld.isOpen) return null;
  if (meld.type === 'koutsu') {
    return meld.tileKind === winKind ? 'shanpon' : null;
  }
  if (meld.type === 'shuntsu') {
    const f = meld.firstKind;
    if (winKind === f + 1) return 'kanchan';
    if (winKind === f) {
      // e.g. 789 waiting on 7 -> penchan
      return kindToNumber(f) === 7 ? 'penchan' : 'ryanmen';
    }
    if (winKind === f + 2) {
      // e.g. 123 waiting on 3 -> penchan
      return kindToNumber(f) === 1 ? 'penchan' : 'ryanmen';
    }
  }
  return null;
}

function decomposeChiitoitsu(counts: readonly number[]): ChiitoitsuDecomposition | null {
  const pairs: TileKind[] = [];
  for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
    const c = counts[k] ?? 0;
    if (c === 0) continue;
    if (c !== 2) return null;
    pairs.push(k);
  }
  if (pairs.length !== 7) return null;
  return { form: 'chiitoitsu', pairs };
}

function decomposeKokushi(counts: readonly number[]): KokushiDecomposition | null {
  let pairKind: TileKind | null = null;
  let total = 0;
  for (const k of TERMINAL_OR_HONOR_KINDS) {
    const c = counts[k] ?? 0;
    if (c === 0) return null;
    if (c === 2) {
      if (pairKind !== null) return null;
      pairKind = k;
    } else if (c !== 1) {
      return null;
    }
    total += c;
  }
  if (total !== 14 || pairKind === null) return null;
  return { form: 'kokushi', pairKind };
}

export function decomposeWinningHand(
  closedKindsWithWin: readonly TileKind[],
  openMelds: readonly Meld[],
  winKind: TileKind,
  isTsumo: boolean
): HandDecomposition[] {
  const results: HandDecomposition[] = [];
  const counts = countKinds(closedKindsWithWin);

  if (openMelds.length === 0) {
    const chiitoi = decomposeChiitoitsu(counts);
    if (chiitoi) results.push(chiitoi);

    const kokushi = decomposeKokushi(counts);
    if (kokushi) results.push(kokushi);
  }

  const fixedMelds = openMelds.map(meldToDecomposed);
  const neededClosedMelds = 4 - fixedMelds.length;
  const work = [...counts];

  for (let pairKind = 0; pairKind < TOTAL_TILE_KINDS; pairKind += 1) {
    if ((work[pairKind] ?? 0) < 2) continue;
    work[pairKind] = (work[pairKind] ?? 0) - 2;
    const closedMeldSets: DecomposedMeld[][] = [];
    extractClosedMelds(work, 0, neededClosedMelds, [], closedMeldSets);
    work[pairKind] = (work[pairKind] ?? 0) + 2;

    for (const closedSet of closedMeldSets) {
      const allMelds = [...closedSet, ...fixedMelds];

      // Tanki wait
      if (pairKind === winKind) {
        const decomp: StandardDecomposition = {
          form: 'standard',
          pairKind,
          melds: allMelds,
          waitType: 'tanki',
          winningMeldIndex: null,
        };
        results.push(decomp);
      }

      // Meld waits (only on closed melds)
      for (let i = 0; i < closedSet.length; i += 1) {
        const meld = closedSet[i];
        if (!meld) continue;
        const wt = determineWaitType(meld, winKind);
        if (wt === null) continue;
        // On ron, a shanpon-completed triplet is treated as open for fu (minko)
        const adjustedMelds = allMelds.map((m, idx) => {
          if (idx === i && !isTsumo && m.type === 'koutsu') {
            return { ...m, isOpen: true };
          }
          return m;
        });
        const decomp: StandardDecomposition = {
          form: 'standard',
          pairKind,
          melds: adjustedMelds,
          waitType: wt,
          winningMeldIndex: i,
        };
        results.push(decomp);
      }
    }
  }

  // Deduplicate identical decompositions (same pair, melds, waitType, winningMeldIndex)
  const seen = new Set<string>();
  return results.filter((d) => {
    const key =
      d.form === 'standard'
        ? `S:${d.pairKind}:${d.waitType}:${d.winningMeldIndex}:${d.melds
            .map((m) =>
              m.type === 'shuntsu'
                ? `s${m.firstKind}${m.isOpen ? 'o' : 'c'}`
                : `${m.type[0]}${m.tileKind}${m.isOpen ? 'o' : 'c'}`
            )
            .join(',')}`
        : `${d.form}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function isSameSuit(kinds: readonly TileKind[]): boolean {
  const suits = new Set(kinds.map(kindToSuit));
  return suits.size === 1;
}
