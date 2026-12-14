import { nextRandom, type PrngState } from './rng';
import { countKinds, doraFromIndicator, kindToSuit, tileIdToKind, TOTAL_TILE_KINDS } from './tiles';
import type { SeatIndex, Suit, TileId, TileKind } from './types';

export type CharacterId = 'none' | 'collector' | 'painter' | 'twins' | 'sentinel';

export interface CharacterMeta {
  readonly id: CharacterId;
  readonly name: string;
  readonly summary: string;
  readonly extraCandidates: number;
  readonly probability: number;
  readonly maxCharges: number | null;
}

export const CHARACTERS: Record<CharacterId, CharacterMeta> = {
  none: {
    id: 'none',
    name: '일반 (능력 없음)',
    summary: '보정 없이 순수한 패산 순서대로 쯔모합니다.',
    extraCandidates: 0,
    probability: 0,
    maxCharges: null,
  },
  collector: {
    id: 'collector',
    name: '수집가',
    summary: '멘젠일 때 최초 표도라 표시패가 가리키는 도라 종류를 우대합니다.',
    extraCandidates: 2,
    probability: 0.75,
    maxCharges: null,
  },
  painter: {
    id: 'painter',
    name: '염색가',
    summary: '국당 1회, 첫 3번의 타패 전 한 색을 공개 선언해 6회 동안 그 색 수패를 우대합니다.',
    extraCandidates: 2,
    probability: 0.85,
    maxCharges: 6,
  },
  twins: {
    id: 'twins',
    name: '쌍둥이',
    summary: '쯔모 직전 손안(부로 제외)에 정확히 1장 있는 종류를 우대합니다.',
    extraCandidates: 2,
    probability: 0.7,
    maxCharges: null,
  },
  sentinel: {
    id: 'sentinel',
    name: '파수꾼',
    summary: '타가 리치가 성립하면 첫 리치자의 버림패와 같은 종류(현물)를 우대합니다.',
    extraCandidates: 2,
    probability: 0.8,
    maxCharges: null,
  },
};

export interface SeatAbilityState {
  readonly characterId: CharacterId;
  readonly declaredSuit: Exclude<Suit, 'z'> | null;
  readonly remainingCharges: number | null;
  readonly declaredThisRound: boolean;
}

export interface AbilityDrawLog {
  readonly seat: SeatIndex;
  readonly characterId: CharacterId;
  readonly roundIndex: number;
  readonly targeted: boolean;
  readonly hit: boolean;
  readonly swapped: boolean;
}

export function createInitialSeatAbility(characterId: CharacterId): SeatAbilityState {
  return {
    characterId,
    declaredSuit: null,
    remainingCharges: null,
    declaredThisRound: false,
  };
}

export function getAbilityTargetKinds(options: {
  readonly characterId: CharacterId;
  readonly isMenzen: boolean;
  readonly firstDoraIndicator: TileKind | undefined;
  readonly declaredSuit: Exclude<Suit, 'z'> | null;
  readonly remainingCharges: number | null;
  readonly hand: readonly TileId[];
  readonly firstRiichiDiscards: readonly TileId[] | null;
}): Set<TileKind> {
  const targets = new Set<TileKind>();
  const { characterId } = options;

  if (characterId === 'collector') {
    if (options.isMenzen && options.firstDoraIndicator !== undefined) {
      targets.add(doraFromIndicator(options.firstDoraIndicator));
    }
    return targets;
  }

  if (characterId === 'painter') {
    if (
      options.declaredSuit !== null &&
      options.remainingCharges !== null &&
      options.remainingCharges > 0
    ) {
      for (let k = 0; k < 27; k += 1) {
        if (kindToSuit(k) === options.declaredSuit) {
          targets.add(k);
        }
      }
    }
    return targets;
  }

  if (characterId === 'twins') {
    const counts = countKinds(options.hand.map(tileIdToKind));
    for (let k = 0; k < TOTAL_TILE_KINDS; k += 1) {
      if ((counts[k] ?? 0) === 1) {
        targets.add(k);
      }
    }
    return targets;
  }

  if (characterId === 'sentinel') {
    if (options.firstRiichiDiscards !== null) {
      for (const id of options.firstRiichiDiscards) {
        targets.add(tileIdToKind(id));
      }
    }
    return targets;
  }

  return targets;
}

/**
 * Performs ability-assisted candidate inspection on the live wall.
 * Never mutates the input wall or touches deadWall.
 */
export function applyAbilityNormalDraw(params: {
  readonly wall: readonly TileId[];
  readonly characterId: CharacterId;
  readonly abilityEnabled: boolean;
  readonly targetKinds: ReadonlySet<TileKind>;
  readonly prng: PrngState;
}): {
  readonly nextWall: TileId[];
  readonly nextPrng: PrngState;
  readonly targeted: boolean;
  readonly hit: boolean;
  readonly swapped: boolean;
} {
  const { wall, characterId, abilityEnabled, targetKinds, prng } = params;
  const firstTile = wall[0];
  if (firstTile === undefined) {
    return { nextWall: [...wall], nextPrng: prng, targeted: false, hit: false, swapped: false };
  }

  if (!abilityEnabled || characterId === 'none' || targetKinds.size === 0) {
    return { nextWall: [...wall], nextPrng: prng, targeted: false, hit: false, swapped: false };
  }

  const meta = CHARACTERS[characterId];
  const firstHit = targetKinds.has(tileIdToKind(firstTile));

  const [roll, rngAfterRoll] = nextRandom(prng);
  if (roll >= meta.probability) {
    return {
      nextWall: [...wall],
      nextPrng: rngAfterRoll,
      targeted: true,
      hit: firstHit,
      swapped: false,
    };
  }

  if (firstHit || wall.length <= 1 || meta.extraCandidates <= 0) {
    return {
      nextWall: [...wall],
      nextPrng: rngAfterRoll,
      targeted: true,
      hit: firstHit,
      swapped: false,
    };
  }

  // Sample up to extraCandidates distinct indices from 1..wall.length-1 without replacement
  const candidateCount = Math.min(meta.extraCandidates, wall.length - 1);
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
    if (candidate !== undefined && targetKinds.has(tileIdToKind(candidate))) {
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
