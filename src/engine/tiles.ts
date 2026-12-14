import type { Suit, TileId, TileKind, Wind } from './types';

export const TOTAL_TILE_KINDS = 34;
export const TOTAL_TILES = 136;

export const RED_FIVE_IDS: readonly TileId[] = [
  4 * 4, // 5m copy 0 (id 16)
  13 * 4, // 5p copy 0 (id 52)
  22 * 4, // 5s copy 0 (id 88)
];

export const TERMINAL_KINDS: readonly TileKind[] = [0, 8, 9, 17, 18, 26];
export const HONOR_KINDS: readonly TileKind[] = [27, 28, 29, 30, 31, 32, 33];
export const TERMINAL_OR_HONOR_KINDS: readonly TileKind[] = [
  ...TERMINAL_KINDS,
  ...HONOR_KINDS,
];
export const GREEN_KINDS: readonly TileKind[] = [19, 20, 21, 23, 25, 32]; // 2s,3s,4s,6s,8s,발

const WIND_NAMES_KO: Record<Wind, string> = {
  east: '동',
  south: '남',
  west: '서',
  north: '북',
};

const HONOR_LABELS_KO: readonly string[] = [
  '동',
  '남',
  '서',
  '북',
  '백',
  '발',
  '중',
];

const SUIT_LABELS_KO: Record<'m' | 'p' | 's', string> = {
  m: '만',
  p: '통',
  s: '삭',
};

export function tileIdToKind(id: TileId): TileKind {
  return Math.floor(id / 4);
}

export function isRedFive(id: TileId): boolean {
  return id === 16 || id === 52 || id === 88;
}

export function kindToSuit(kind: TileKind): Suit {
  if (kind < 9) return 'm';
  if (kind < 18) return 'p';
  if (kind < 27) return 's';
  return 'z';
}

export function kindToNumber(kind: TileKind): number {
  if (kind < 27) return (kind % 9) + 1;
  return kind - 26; // 1..7 for honors
}

export function suitAndNumberToKind(suit: Suit, num: number): TileKind {
  if (suit === 'm') return num - 1;
  if (suit === 'p') return 9 + (num - 1);
  if (suit === 's') return 18 + (num - 1);
  return 27 + (num - 1);
}

export function windToKind(wind: Wind): TileKind {
  switch (wind) {
    case 'east':
      return 27;
    case 'south':
      return 28;
    case 'west':
      return 29;
    case 'north':
      return 30;
  }
}

export function windToLabelKo(wind: Wind): string {
  return WIND_NAMES_KO[wind];
}

export function tileKindToLabel(kind: TileKind): string {
  if (kind >= 27) {
    return HONOR_LABELS_KO[kind - 27] ?? '?';
  }
  const suit = kindToSuit(kind);
  if (suit === 'z') return '?';
  return `${kindToNumber(kind)}${SUIT_LABELS_KO[suit]}`;
}

export function tileIdToLabel(id: TileId): string {
  const base = tileKindToLabel(tileIdToKind(id));
  return isRedFive(id) ? `적${base}` : base;
}

export function tileKindToCode(kind: TileKind): string {
  const suit = kindToSuit(kind);
  return `${kindToNumber(kind)}${suit}`;
}

export function tileIdToCode(id: TileId): string {
  if (isRedFive(id)) {
    const suit = kindToSuit(tileIdToKind(id));
    return `0${suit}`;
  }
  return tileKindToCode(tileIdToKind(id));
}

export function isTerminal(kind: TileKind): boolean {
  if (kind >= 27) return false;
  const n = kind % 9;
  return n === 0 || n === 8;
}

export function isHonor(kind: TileKind): boolean {
  return kind >= 27 && kind <= 33;
}

export function isTerminalOrHonor(kind: TileKind): boolean {
  return isTerminal(kind) || isHonor(kind);
}

export function isSimple(kind: TileKind): boolean {
  return !isTerminalOrHonor(kind);
}

export function isDragon(kind: TileKind): boolean {
  return kind >= 31 && kind <= 33;
}

export function isGreenTile(kind: TileKind): boolean {
  return GREEN_KINDS.includes(kind);
}

export function doraFromIndicator(indicator: TileKind): TileKind {
  if (indicator < 27) {
    const base = Math.floor(indicator / 9) * 9;
    return base + ((indicator + 1) % 9);
  }
  if (indicator <= 30) {
    return 27 + ((indicator - 27 + 1) % 4);
  }
  return 31 + ((indicator - 31 + 1) % 3);
}

/**
 * Parse compact MPSZ notation like "23456799m34p55z" or "0m" (red 5m) into TileIds.
 * Allocates distinct physical TileIds (0..135) for each tile.
 */
export function parseTilesNotation(notation: string): TileId[] {
  const used = new Set<TileId>();
  const result: TileId[] = [];
  let digits: number[] = [];

  const allocate = (suit: Suit, digit: number): TileId => {
    const isRed = digit === 0;
    const actualNum = isRed ? 5 : digit;
    if (suit === 'z' && (actualNum < 1 || actualNum > 7)) {
      throw new Error(`잘못된 자패 번호: ${digit}${suit}`);
    }
    if (suit !== 'z' && (actualNum < 1 || actualNum > 9)) {
      throw new Error(`잘못된 수패 번호: ${digit}${suit}`);
    }
    const kind = suitAndNumberToKind(suit, actualNum);
    const startCopy = isRed ? 0 : actualNum === 5 && suit !== 'z' ? 1 : 0;
    for (let c = startCopy; c < 4; c += 1) {
      const id = kind * 4 + c;
      if (!used.has(id)) {
        used.add(id);
        return id;
      }
    }
    // If red 5 was already used or non-red requested after 3 normal copies, allow copy 0 if unallocated
    for (let c = 0; c < 4; c += 1) {
      const id = kind * 4 + c;
      if (!used.has(id)) {
        used.add(id);
        return id;
      }
    }
    throw new Error(`같은 패가 4장을 초과했습니다: ${digit}${suit}`);
  };

  for (const ch of notation.trim()) {
    if (ch === ' ' || ch === '·' || ch === ',') continue;
    if (ch >= '0' && ch <= '9') {
      digits.push(Number(ch));
      continue;
    }
    if (ch === 'm' || ch === 'p' || ch === 's' || ch === 'z') {
      for (const d of digits) {
        result.push(allocate(ch, d));
      }
      digits = [];
      continue;
    }
    throw new Error(`알 수 없는 패 기호: ${ch}`);
  }
  if (digits.length > 0) {
    throw new Error(`패 문양(m/p/s/z)이 누락되었습니다: ${digits.join('')}`);
  }
  return result;
}

export function countKinds(kinds: readonly TileKind[]): number[] {
  const counts = new Array<number>(TOTAL_TILE_KINDS).fill(0);
  for (const k of kinds) {
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}

export function sortTileIds(ids: readonly TileId[]): TileId[] {
  return [...ids].sort((a, b) => a - b);
}
