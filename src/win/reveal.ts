import type { WinningHand } from '../engine';

export type Pattern = 'sweep' | 'together' | 'outward';

export function choosePattern(sample: number): Pattern {
  return sample < 1 / 3 ? 'sweep' : sample < 2 / 3 ? 'together' : 'outward';
}

export function revealTiming(count: number, pattern: Pattern, speed: number) {
  const step = pattern === 'sweep' ? 44 : 52;
  const duration = speed === 0 ? 0 : (pattern === 'together' ? 400 : 260) / speed;
  const delays = Array.from({ length: count }, (_, index) => {
    if (speed === 0 || pattern === 'together') return 0;
    const distance = Math.floor(Math.abs(index - (count - 1) / 2));
    return (pattern === 'sweep' ? index : distance) * step / speed;
  });
  const landingTimes = duration === 0 ? [] :
    Array.from(new Set(delays)).sort((a, b) => a - b).map(delay => delay + duration * 0.76);
  return { delays, duration, landingTimes, end: Math.max(0, ...delays) + duration };
}

export interface Reveal {
  readonly hand: WinningHand;
  readonly pattern: Pattern;
  readonly timing: ReturnType<typeof revealTiming>;
}

export interface Presentation {
  readonly reveals: readonly Reveal[];
  readonly announced: number;
  readonly open: boolean;
}
