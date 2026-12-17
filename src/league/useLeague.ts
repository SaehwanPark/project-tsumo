import { useEffect, useState } from 'react';
import { createMatch, createPrng, replayMatch, type MatchMode, type MatchState, type PrngState } from '../engine';
import { parseSavedMatch } from '../storage/match-storage';
import { fixture, roster, scores, tableCount, validScores, type League } from './league';

const key = 'project-tsumo:league:v1';
const activeKey = key + ':active';

function load(): League | null {
  const raw: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
  if (raw === null) return null;
  if (typeof raw === 'object' && 'player' in raw && typeof raw.player === 'string' &&
    'entrants' in raw && Array.isArray(raw.entrants) && raw.entrants.length === roster.length &&
    new Set(raw.entrants).size === roster.length && raw.entrants.every(id => roster.includes(id)) &&
    roster.includes(raw.player) && 'seed' in raw && typeof raw.seed === 'number' &&
    Number.isSafeInteger(raw.seed) && 'mode' in raw && (raw.mode === 'east' || raw.mode === 'hanchan') &&
    'history' in raw && Array.isArray(raw.history) && raw.history.every(validScores)) {
    return { entrants: raw.entrants, player: raw.player, mode: raw.mode, seed: raw.seed, history: raw.history };
  }
  throw new Error('랭크 기록 오류');
}

function initial() {
  try {
    return { league: load(), error: '' };
  } catch {
    return { league: null, error: '랭크 기록을 읽을 수 없어 기존 저장을 보호하고 있습니다.' };
  }
}

function assertCurrent(previous: League) {
  // 다른 탭이 먼저 정산한 기록을 뒤늦게 끝난 워커가 덮어쓰지 않게 한다.
  const saved = load();
  if (saved?.seed !== previous.seed || saved.history.length !== previous.history.length) {
    throw new Error('다른 탭에서 리그가 변경되었습니다.');
  }
}

function persist(league: League, previous?: League) {
  if (previous) assertCurrent(previous);
  localStorage.setItem(key, JSON.stringify(league));
}

export function useLeague(match: MatchState | null, cpuPrng: PrngState) {
  const [{ league, error }, set] = useState(initial);
  const [playing, setPlaying] = useState(false);
  const pending = league ? league.history.length % tableCount : 0;

  function end() {
    if (!league) return false;
    try {
      assertCurrent(league);
      localStorage.removeItem(activeKey);
      localStorage.removeItem(key);
      setPlaying(false);
      set({ league: null, error: '' });
      return true;
    } catch {
      set({ league, error: '랭크를 종료할 수 없습니다. 저장된 리그를 다시 확인해 주세요.' });
      return false;
    }
  }

  function start(player: string, mode: MatchMode) {
    if (error || pending) return;
    try {
      const current = load() ?? { entrants: roster, player, mode, seed: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0, history: [] };
      if (current.history.length % tableCount) {
        set({ league: current, error: '' });
        return;
      }
      const config = fixture(current);
      const raw = localStorage.getItem(activeKey);
      const saved = raw ? parseSavedMatch(JSON.parse(raw)) : null;
      if (raw && !saved) throw new Error();
      let state = createMatch(config);
      let random = createPrng(config.seed ^ 0x517cc1b7);
      if (saved && saved.config.seed === config.seed) {
        if (saved.config.mode !== config.mode || !saved.config.abilityEnabled ||
          config.characters.some((id, i) => id !== saved.config.characters?.[i])) throw new Error();
        const replay = replayMatch(saved.config, saved.actionLog);
        if (!replay.ok) throw new Error();
        state = replay.state;
        random = saved.cpuPrng;
      }
      persist(current);
      set({ league: current, error: '' });
      setPlaying(true);
      return { state, random };
    } catch {
      set({ league, error: '랭크 대국을 열 수 없습니다. 브라우저 저장 공간과 기록을 확인해 주세요.' });
    }
  }

  useEffect(() => {
    if (!playing || !match || !league || error || pending || fixture(league).seed !== match.config.seed) return;
    try {
      if (match.phase.type === 'match_result') {
        const next = { ...league, history: [...league.history, scores(match.phase.result)] };
        persist(next, league);
        set({ league: next, error: '' });
        localStorage.removeItem(activeKey);
      } else {
        assertCurrent(league);
        localStorage.setItem(activeKey, JSON.stringify({
          config: { ...match.config, catalogSnapshot: match.catalogSnapshot },
          actionLog: match.actionLog, cpuPrng, savedAt: new Date().toISOString(),
        }));
      }
    } catch {
      set({ league, error: '랭크 저장 실패 · 저장 공간을 확보한 뒤 다시 시도해 주세요.' });
    }
  }, [playing, match, cpuPrng, league, pending, error]);

  // 한 회차의 남은 탁만 순서대로 진행한다. 새로고침하면 미완료 탁부터 다시 계산한다.
  const running = pending > 0 && !error;
  useEffect(() => {
    if (!running || !league) return;
    const worker = new Worker(new URL('./league.worker.ts', import.meta.url), { type: 'module' });
    let current = league;
    function fail() {
      worker.terminate();
      set({ league: current, error: 'CPU 경기 진행 또는 저장에 실패했습니다.' });
    }
    worker.onerror = fail;
    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!validScores(data)) return fail();
      const next = { ...current, history: [...current.history, data] };
      try {
        persist(next, current);
        current = next;
        set({ league: next, error: '' });
      } catch {
        fail();
      }
    };
    worker.postMessage(Array.from({ length: tableCount - pending }, (_, i) =>
      fixture(league, league.history.length + i)));
    return () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    };
  }, [running]);

  return { league, playing, pending, start, end, leave: () => setPlaying(false), error,
    retry: () => set(initial()) };
}
