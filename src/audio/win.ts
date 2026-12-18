import type { Voice } from '../win/style';
import { getAudioContext } from './sound-effects';

export function declareWin(voice: Voice, method: 'ron' | 'tsumo', signal: AbortSignal, windowMs: number) {
  try {
    const clip = new Audio(`/voices/${voice}-${method}.wav`);
    // 느린 네트워크에서 뒤늦게 시작한 음성이 다음 선언과 겹치지 않게 한다.
    const deadline = window.setTimeout(() => clip.pause(), windowMs);
    signal.addEventListener('abort', () => {
      clearTimeout(deadline);
      clip.pause();
    }, { once: true });
    void clip.play().catch(() => {});
  } catch {
    // 재생할 수 없어도 자막과 공개 시계는 계속 간다.
  }
}

function tone(ctx: AudioContext, signal: AbortSignal, start: number, frequency: number,
  duration: number, volume: number, attack: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration);
  signal.addEventListener('abort', () => gain.disconnect(), { once: true });
}

// 짧은 충격음 뒤에 패와 탁의 서로 다른 공명이 남는다.
function impact(ctx: AudioContext, heavy: boolean) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let noise = 13;
  for (let i = 0; i < samples.length; i++) {
    const t = i / ctx.sampleRate;
    const angle = t * 2 * Math.PI;
    noise = (noise * 16807) % 2147483647;
    const click = (noise / 1073741824 - 1) * Math.exp(-720 * t);
    const tile = (Math.sin(1820 * angle) + Math.sin(3260 * angle) * 0.58) * Math.exp(-360 * t);
    const table = Math.sin((heavy ? 160 : 385) * angle) * Math.exp((heavy ? -65 : -175) * t);
    samples[i] = (click + tile * 0.43 + table * 0.62) * (heavy ? 0.36 : 0.19);
  }
  return buffer;
}

export function playLandings(times: readonly number[], heavy: boolean, signal: AbortSignal) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const buffer = impact(ctx, heavy);
  const now = ctx.currentTime;
  times.forEach((ms, i) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.96 + (i * 7 % 5) * 0.024;
    source.connect(ctx.destination);
    source.start(now + ms / 1000);
    signal.addEventListener('abort', () => source.disconnect(), { once: true });
  });
}

export function playChime(signal: AbortSignal, yakuman: boolean) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = yakuman
    ? [293.66, 440, 587.33, 739.99, 880, 1174.66, 1479.98]
    : [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) =>
    tone(ctx, signal, now + i * 0.08, freq, yakuman ? 0.48 : 0.36, 0.13, 0.02));
}
