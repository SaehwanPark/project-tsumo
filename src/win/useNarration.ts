import { useCallback, useEffect, useRef, useState } from 'react';
import { narrate } from '../audio/narration';
import type { SeatObservation } from '../engine';
import { winGrade } from './style';
import { readingOrder, type Cue } from './summary';

export function useNarration(obs: SeatObservation, auto: boolean) {
  const [cue, setCue] = useState<Cue | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setCue(null);
    setError(false);
  }, []);

  const play = useCallback((cues: readonly Cue[], delay = 0) => {
    stop();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    const start = () => {
      void narrate(cues, controller.signal, setCue).then(
        () => { if (!controller.signal.aborted) stop(); },
        () => {
          if (controller.signal.aborted) return;
          stop();
          setError(true);
        },
      );
    };
    if (delay === 0) start();
    else {
      const timer = window.setTimeout(start, delay);
      controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    }
  }, [stop]);

  useEffect(() => {
    if (auto && obs.winningHands.length) {
      const yakuman = obs.winningHands.some(h => winGrade(h.score) === 'yakuman');
      play(readingOrder(obs), yakuman ? 1050 : 700);
    }
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      pending.current?.abort();
    };
  }, [obs, auto, play, stop]);

  return { busy, cue, error, stop, play };
}
