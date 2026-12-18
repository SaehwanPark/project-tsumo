export type SoundEffectType = 'discard' | 'draw' | 'call' | 'riichi' | 'click';

const SOUND_FILES: Record<SoundEffectType, string> = {
  discard: '/sounds/click1.wav',
  draw: '/sounds/rollover2.wav',
  call: '/sounds/click3.wav',
  riichi: '/sounds/switch10.wav',
  click: '/sounds/mouseclick1.wav',
};

let audioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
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

export function playSoundEffect(type: SoundEffectType, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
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
