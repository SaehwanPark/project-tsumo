import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { declareWin, playChime, playLandings } from '../audio/win';
import type { SeatObservation } from '../engine';
import { winGrade, winStyle } from './style';
import { choosePattern, revealTiming, type Presentation } from './reveal';

export function usePresentation(obs: SeatObservation | null, sound: boolean, voice: boolean, speed: number) {
  const [presentation, setPresentation] = useState<Presentation | null>(null);
  const [liveWin, setLiveWin] = useState(false);
  const [confirmed, setConfirmed] = useState<SeatObservation | null>(null);
  const previous = useRef<SeatObservation | null>(null);
  const pending = useRef<AbortController | null>(null);
  const skip = useCallback(() => {
    pending.current?.abort();
    setLiveWin(false);
    setPresentation(null);
  }, []);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = obs;
    setConfirmed(obs?.roundResult ? obs : null);
    setLiveWin(false);
    // 로비에서 정산으로 곧장 복원하거나 설정만 변경할 때는 선언하지 않는다.
    if (!before || before.roundResult || !obs?.winningHands.length) return;
    setLiveWin(true);
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    const later = (ms: number, run: () => void) => {
      const id = window.setTimeout(run, ms);
      signal.addEventListener('abort', () => clearTimeout(id), { once: true });
    };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const yakuman = obs.winningHands.some(hand => winGrade(hand.score) === 'yakuman');
    const reveals = obs.winningHands.filter(hand => hand.seat !== obs.mySeat).map(hand => {
      const style = winStyle(obs.abilityEnabled ? obs.seats[hand.seat].characterId : 'none');
      const pattern = choosePattern(Math.random(), style.preferred);
      const timing = revealTiming(hand.concealed.length + 1, pattern, reduced ? 0 : speed);
      return { hand, pattern, timing, voice: style.voice };
    });
    if (reveals.length === 0) {
      if (sound) playChime(signal, yakuman);
    } else {
      const wait = reveals[0]?.hand.method === 'tsumo' ? 250 : 0;
      const interval = voice ? 790 : 380;
      setPresentation({ reveals, announced: 0, open: false });
      reveals.forEach(({ hand, voice: tone }, index) => {
        later(wait + index * interval, () => {
          setPresentation({ reveals, announced: index + 1, open: false });
          if (voice) declareWin(tone, hand.method, signal, interval);
        });
      });
      const start = wait + reveals.length * interval;
      later(start, () => {
        setPresentation({ reveals, announced: reveals.length, open: true });
        if (sound) {
          for (const { timing, pattern } of reveals) {
            if (timing.landingTimes.length) playLandings(timing.landingTimes, pattern === 'together', signal);
          }
        }
      });
      const end = start + Math.max(...reveals.map(r => r.timing.end));
      if (sound) later(end + 60, () => playChime(signal, yakuman));
      later(end + (yakuman ? 1400 : 1050), () => setPresentation(null));
    }
    window.addEventListener('pagehide', skip, { signal });
    return () => {
      controller.abort();
      pending.current = null;
      setPresentation(null);
    };
  }, [obs, sound, voice, speed, skip]);

  useEffect(() => {
    if (!presentation) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      event.preventDefault();
      if (!event.repeat) skip();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [presentation, skip]);

  return { presentation, skip, liveWin, showSettlement: !!obs?.roundResult && confirmed === obs && !presentation };
}
