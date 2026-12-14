export type SoundEffectType = 'discard' | 'draw' | 'call' | 'riichi' | 'win' | 'click';

const SOUND_FILES: Record<Exclude<SoundEffectType, 'win'>, string> = {
  discard: '/sounds/click1.wav',
  draw: '/sounds/rollover2.wav',
  call: '/sounds/click3.wav',
  riichi: '/sounds/switch10.wav',
  click: '/sounds/mouseclick1.wav',
};

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playWinChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.38);
    });
  } catch {
    // Ignore Web Audio errors in restricted environments
  }
}

export function playSoundEffect(type: SoundEffectType, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  if (type === 'win') {
    playWinChime();
    return;
  }
  if (typeof Audio === 'undefined') return;
  try {
    const audio = new Audio(SOUND_FILES[type]);
    audio.volume = type === 'draw' ? 0.32 : type === 'riichi' ? 0.65 : 0.52;
    void audio.play().catch(() => {
      // Autoplay blocked before user gesture; ignore silently
    });
  } catch {
    // Ignore audio playback errors
  }
}
