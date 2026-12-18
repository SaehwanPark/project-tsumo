import { useCallback, useEffect, useRef, useState } from 'react';
import { narrate } from '../audio/narration';
import type { SeatObservation, WinningHand } from '../engine';
import { winGrade } from './style';
import { readingForHand, type Cue } from './summary';

export function useNarration(obs: SeatObservation, automatic: WinningHand | null, nextWinner?: () => void) {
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

  const play = useCallback((cues: readonly Cue[], delay = 0, onComplete?: () => void) => {
    stop();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    const later = (ms: number, run: () => void) => {
      const timer = window.setTimeout(run, ms);
      signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    };
    setBusy(cues.length > 0);
    const start = () => {
      if (!cues.length) {
        onComplete?.();
        return;
      }
      void narrate(cues, signal, setCue).then(
        () => {
          if (signal.aborted) return;
          stop();
          onComplete?.();
        },
        () => {
          if (signal.aborted) return;
          setBusy(false);
          setCue(null);
          setError(true);
          if (onComplete) later(1600, onComplete);
        },
      );
    };
    if (delay === 0) start();
    else later(delay, start);
  }, [stop]);

  useEffect(() => {
    if (automatic) {
      // 탁에서 이미 선언했으므로 첫 역부터 읽고 마지막 음성이 끝나야 다음 좌석을 부른다.
      play(readingForHand(obs, automatic), winGrade(automatic.score) === 'yakuman' ? 750 : 350, nextWinner);
    } else if (nextWinner) {
      play([], 1800, nextWinner);
    }
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      pending.current?.abort();
    };
  }, [obs, automatic, nextWinner, play, stop]);

  return { busy, cue, error, stop, play };
}
