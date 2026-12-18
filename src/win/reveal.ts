import type { SeatIndex, SeatObservation, TileId, WinningHand } from '../engine';

export type Pattern = 'sweep' | 'together' | 'outward';

export function choosePattern(sample: number, preferred?: Pattern): Pattern {
  // 40%를 선호 동작에 먼저 배정하고, 나머지 60%를 세 동작에 균등 배정한다.
  if (preferred) {
    if (sample < 0.4) return preferred;
    sample = (sample - 0.4) / 0.6;
  }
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
  readonly seat: SeatIndex;
  readonly tiles: readonly TileId[];
  readonly winningTileId: TileId | null;
  readonly pattern: Pattern;
  readonly timing: ReturnType<typeof revealTiming>;
}

export interface Presentation {
  readonly mode: 'table' | 'score' | 'inspect';
  readonly reveals: readonly Reveal[];
  readonly winner: WinningHand | null;
}

export function revealWin(hand: WinningHand, pattern: Pattern, speed: number): Reveal {
  const tiles = [...hand.concealed, hand.winningTileId];
  return {
    seat: hand.seat, tiles, winningTileId: hand.winningTileId,
    pattern, timing: revealTiming(tiles.length, pattern, speed),
  };
}

export function revealDraw(hand: SeatObservation['drawHands'][number], motion: boolean): Reveal {
  return {
    seat: hand.seat, tiles: hand.concealed, winningTileId: null,
    pattern: 'together', timing: revealTiming(hand.concealed.length, 'together', motion ? 2 : 0),
  };
}

export function settledTable(obs: SeatObservation): Presentation {
  return {
    mode: 'score', winner: null,
    reveals: [
      ...obs.winningHands.map(hand => revealWin(hand, 'together', 0)),
      ...obs.drawHands.map(hand => revealDraw(hand, false)),
    ],
  };
}
