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
  const response = await fetch(`/voices/${pack}.mp3`, { signal: loading });
  if (!response.ok) throw new Error('음성 파일을 열 수 없습니다.');
  // 기기의 출력 주파수와 관계없이 원본 모노 24kHz 크기로만 보관한다.
  const decoder = new OfflineAudioContext(1, 1, 24000);
  const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
  signal.throwIfAborted();
  decoded.set(pack, buffer);
  return buffer;
}

function playWord(ctx: AudioContext, buffer: AudioBuffer, pack: Pack, key: string, signal: AbortSignal) {
  const [start, duration] = offsets[pack][key] ?? [];
  if (start === undefined || duration === undefined) throw new Error('음성 구간이 없습니다.');
  return new Promise<void>((resolve, reject) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = pack === 'narration' ? 1.08 : 1;
    source.connect(ctx.destination);
    const stop = () => {
      source.stop();
      source.disconnect();
      reject(signal.reason);
    };
    source.onended = () => {
      signal.removeEventListener('abort', stop);
      resolve();
    };
    source.start(0, start, duration);
    signal.addEventListener('abort', stop, { once: true });
  });
}

export async function narrate(cues: readonly Cue[], signal: AbortSignal, focus: (cue: Cue) => void) {
  const ctx = getAudioContext();
  if (!ctx) throw new Error('소리를 재생할 수 없습니다.');
  const pack = cues[0]?.explanation ? 'explanations' : 'narration';
  const buffer = await loadPack(pack, signal);
  if (ctx.state !== 'running') throw new Error('음성 재생이 차단되었습니다.');
  for (const cue of cues) {
    signal.throwIfAborted();
    focus(cue);
    for (const word of cue.words) {
      signal.throwIfAborted();
      await playWord(ctx, buffer, pack, word, signal);
    }
  }
}
