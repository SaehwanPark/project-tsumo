import explanations from '../data/explanations.json';
import narration from '../data/narration.json';
import type { Cue } from '../win/summary';
import { getAudioContext } from './sound-effects';

type Pack = 'explanations' | 'narration';
const offsets: Record<Pack, Record<string, readonly number[]>> = { explanations, narration };
const decoded = new Map<Pack, AudioBuffer>();

async function loadPack(pack: Pack, signal: AbortSignal) {
  const cached = decoded.get(pack);
  if (cached) return cached;
  // 응답이 끊긴 파일 하나 때문에 다음 화료자까지 기다리게 하지 않는다.
  const loading = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  // 같은 주소의 음원이 갱신되면 이전 파일에 새 강조 시각을 적용하지 않도록 재검증한다.
  const response = await fetch(`/voices/${pack}.mp3`, { signal: loading, cache: 'no-cache' });
  if (!response.ok) throw new Error('음성 파일을 열 수 없습니다.');
  // 기기의 출력 주파수와 관계없이 원본 모노 24kHz 크기로만 보관한다.
  const decoder = new OfflineAudioContext(1, 1, 24000);
  const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
  signal.throwIfAborted();
  decoded.set(pack, buffer);
  return buffer;
}

export interface Phrase {
  readonly key: string;
  readonly cues: readonly Cue[];
  readonly spokenText?: string;
}

export function phrasesFor(cues: readonly Cue[]): Phrase[] {
  const phrases: Phrase[] = [];
  for (let i = 0; i < cues.length;) {
    const first = cues[i];
    if (!first) break;
    if (first.explanation) {
      phrases.push({ key: first.target, cues: [first] });
      i++;
      continue;
    }
    // 한 호흡으로 녹음한 가장 긴 구절을 찾는다. 낱말도 뒤에 역이 더 있으면 이어 읽는 음원을 쓴다.
    const words: string[] = [];
    let match: Phrase | undefined;
    for (let j = i; j < cues.length; j++) {
      const cue = cues[j];
      if (!cue || cue.explanation || cue.seat !== first.seat) break;
      words.push(cue.word);
      const next = cues[j + 1];
      const ending = next?.seat === first.seat && !next.explanation ? ',' : '!';
      const key = words.join(', ') + ending;
      if (Object.hasOwn(narration, key)) match = { key, cues: cues.slice(i, j + 1) };
    }
    if (!match) {
      // 사전 녹음 파일에 아직 없는 판수 등은 브라우저 한국어 음성 폴백으로 넘긴다.
      if (first.spokenText !== undefined) {
        phrases.push({ key: first.word, cues: [first], spokenText: first.spokenText });
        i++;
        continue;
      }
      throw new Error(`정산 음성 구간이 없습니다. ${first.word}`);
    }
    phrases.push(match);
    i += match.cues.length;
  }
  return phrases;
}

function playSpokenFallback(phrase: Phrase, signal: AbortSignal, focus: (cue: Cue) => void) {
  const cue = phrase.cues[0];
  if (cue) focus(cue);
  const text = phrase.spokenText;
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    return Promise.resolve();
  }
  const synth = window.speechSynthesis;
  const koVoice = synth.getVoices().find(voice => voice.lang.toLowerCase().startsWith('ko'));
  // 한국어 음성이 없는 환경(예: 헤드리스 검증)에서는 외국어 음성으로 읽지 않고 건너뛴다.
  if (!koVoice) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = koVoice;
    utterance.lang = koVoice.lang;
    utterance.rate = 1.08;
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      utterance.onend = null;
      utterance.onerror = null;
    };
    const stop = () => {
      cleanup();
      synth.cancel();
      reject(signal.reason);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      synth.cancel();
      resolve();
    }, 1800);
    utterance.onend = () => {
      cleanup();
      resolve();
    };
    utterance.onerror = () => {
      cleanup();
      resolve();
    };
    signal.addEventListener('abort', stop, { once: true });
    try {
      synth.speak(utterance);
    } catch {
      cleanup();
      resolve();
    }
  });
}

function playPhrase(ctx: AudioContext, buffer: AudioBuffer, pack: Pack, phrase: Phrase,
  signal: AbortSignal, focus: (cue: Cue) => void, pause: number) {
  const [start, duration, ...changes] = offsets[pack][phrase.key] ?? [];
  if (start === undefined || duration === undefined || changes.length !== phrase.cues.length - 1) {
    throw new Error('음성 구간과 읽을 내용이 일치하지 않습니다.');
  }
  return new Promise<void>((resolve, reject) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const at = ctx.currentTime + pause;
    let frame = 0;
    let index = 0;
    // 강조는 음성 시계를 따라간다. 프레임이 늦어져도 소리나 다음 화료자를 지연시키지 않는다.
    const highlight = () => {
      const elapsed = ctx.currentTime - at;
      while (index < phrase.cues.length && elapsed >= (changes[index - 1] ?? 0)) {
        const cue = phrase.cues[index++];
        if (cue) focus(cue);
      }
      if (index < phrase.cues.length) frame = requestAnimationFrame(highlight);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      source.onended = null;
      source.stop();
      source.disconnect();
      reject(signal.reason);
    };
    source.onended = () => {
      cancelAnimationFrame(frame);
      signal.removeEventListener('abort', stop);
      source.disconnect();
      resolve();
    };
    source.start(at, start, duration);
    signal.addEventListener('abort', stop, { once: true });
    highlight();
  });
}

export async function narrate(cues: readonly Cue[], signal: AbortSignal, focus: (cue: Cue) => void) {
  const phrases = phrasesFor(cues);
  const needsPack = phrases.some(phrase => phrase.spokenText === undefined);
  const ctx = needsPack ? getAudioContext() : null;
  if (needsPack && !ctx) throw new Error('소리를 재생할 수 없습니다.');
  const pack = cues[0]?.explanation ? 'explanations' : 'narration';
  const buffer = needsPack ? await loadPack(pack, signal) : null;
  if (needsPack && ctx?.state !== 'running') throw new Error('음성 재생이 차단되었습니다.');
  let previous: Cue['seat'] | undefined;
  for (const phrase of phrases) {
    signal.throwIfAborted();
    const seat = phrase.cues[0]?.seat;
    const pause = previous !== undefined && previous !== seat ? 0.36 : 0;
    if (phrase.spokenText !== undefined) {
      await playSpokenFallback(phrase, signal, focus);
    } else if (ctx && buffer) {
      await playPhrase(ctx, buffer, pack, phrase, signal, focus, pause);
    }
    previous = seat;
  }
}
