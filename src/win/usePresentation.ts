import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { declareWin, playChime, playLandings } from '../audio/win';
import type { SeatObservation, WinningHand } from '../engine';
import { winGrade, winStyle } from './style';
import { choosePattern, revealDraw, revealWin, settledTable, type Presentation, type Reveal } from './reveal';

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

interface Scene {
  obs: SeatObservation;
  sound: boolean;
  voice: boolean;
  speed: number;
  signal: AbortSignal;
  show: (frame: Presentation) => void;
}

async function presentDraw({ obs, speed, signal, show }: Scene) {
  const reveals: Reveal[] = [];
  for (const hand of obs.drawHands) {
    const reveal = revealDraw(hand, speed > 0);
    reveals.push(reveal);
    show({ mode: 'table', reveals: [...reveals], winner: null });
    await pause(reveal.timing.end + 150, signal);
    if (signal.aborted) return;
  }
  await pause(850, signal);
  if (!signal.aborted) show({ mode: 'score', reveals, winner: null });
}

async function presentWinner(
  { obs, sound, voice, speed, signal, show }: Scene, winner: WinningHand, previous: readonly Reveal[],
) {
  const style = winStyle(obs.abilityEnabled ? obs.seats[winner.seat].characterId : 'none');
  // 앞 화료자의 마지막 점수와 다음 론이 붙어 들리지 않게 탁에서 한 박자 쉰다.
  if (previous.length || winner.method === 'tsumo') {
    show({ mode: 'table', reveals: previous, winner: null });
    await pause(previous.length ? 360 : 250, signal);
    if (signal.aborted) return;
  }
  show({ mode: 'table', reveals: previous, winner });
  // 재생이 차단되거나 음소거해도 선언 자막을 읽을 시간은 남긴다.
  await Promise.all([
    pause(420, signal),
    voice && declareWin(style.voice, winner.method, signal).catch(() => {}),
  ]);
  if (signal.aborted) return;

  const own = winner.seat === obs.mySeat;
  const pattern = own ? 'together' : choosePattern(Math.random(), style.preferred);
  const reveal = revealWin(winner, pattern, own ? 0 : speed);
  const reveals = [...previous, reveal];
  show({ mode: 'table', reveals, winner });
  if (sound && reveal.timing.landingTimes.length) {
    playLandings(reveal.timing.landingTimes, pattern === 'together', signal);
  }
  await pause(reveal.timing.end + 60, signal);
  if (signal.aborted) return;
  const yakuman = winGrade(winner.score) === 'yakuman';
  if (sound) playChime(signal, yakuman);
  await pause(yakuman ? 1050 : 700, signal);
  if (!signal.aborted) show({ mode: 'score', reveals, winner });
}

export function usePresentation(obs: SeatObservation | null, sound: boolean, voice: boolean, speed: number) {
  const [presentation, setPresentation] = useState<Presentation | null>(null);
  const previous = useRef<SeatObservation | null>(null);
  const pending = useRef<AbortController | null>(null);

  const skip = useCallback(() => {
    pending.current?.abort();
    if (obs?.roundResult) setPresentation(settledTable(obs));
  }, [obs]);

  const begin = useCallback((reveals: readonly Reveal[]) => {
    if (!obs?.roundResult) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = { obs, sound, voice, speed: reduced ? 0 : speed, signal: controller.signal, show: setPresentation };
    const winner = obs.winningHands[reveals.length];
    if (winner) void presentWinner(scene, winner, reveals);
    else void presentDraw(scene);
    window.addEventListener('pagehide', skip, { signal: controller.signal });
  }, [obs, sound, voice, speed, skip]);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = obs;
    // 복원한 정산이나 최종 순위에서는 앞서 공개한 손패만 되살린다.
    if (obs?.roundResult && before && !before.roundResult && !before.matchResult) begin([]);
    else setPresentation(obs?.roundResult || obs?.matchResult ? settledTable(obs) : null);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [obs, begin]);

  const onTable = presentation?.mode === 'table' || presentation?.mode === 'inspect';
  useEffect(() => {
    if (!onTable) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      event.preventDefault();
      if (!event.repeat) skip();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [onTable, skip]);

  const advance = useCallback(() => {
    if (presentation) begin(presentation.reveals);
  }, [begin, presentation]);
  const inspect = () => {
    if (presentation) setPresentation({ ...presentation, mode: 'inspect', winner: null });
  };
  const more = obs && presentation && presentation.reveals.length < obs.winningHands.length;
  return { presentation, skip, onTable, inspect, nextWinner: more ? advance : undefined };
}
