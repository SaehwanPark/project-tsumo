export interface PrngState {
  readonly state: number;
}

export function createPrng(seed: number): PrngState {
  return { state: seed >>> 0 };
}

/**
 * Pure Mulberry32 PRNG step returning [float in [0, 1), nextState].
 */
export function nextRandom(prng: PrngState): [number, PrngState] {
  const next = (prng.state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, { state: next }];
}

export function shuffleArray<T>(
  items: readonly T[],
  prng: PrngState
): [T[], PrngState] {
  const arr = [...items];
  let current = prng;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const [r, next] = nextRandom(current);
    current = next;
    const j = Math.floor(r * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j] as T;
    arr[j] = tmp as T;
  }
  return [arr, current];
}
