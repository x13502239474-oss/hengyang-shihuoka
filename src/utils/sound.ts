let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) {
      audioCtx = new Ctor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, durationMs: number, gainVal: number, type: OscillatorType = 'triangle') {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000);
}

export type SoundEffect = 'card' | 'draw' | 'meld' | 'hu' | 'pass';

export function playSound(effect: SoundEffect, enabled: boolean): void {
  if (!enabled) return;
  try {
    if (effect === 'card') {
      playTone(320, 65, 0.08, 'triangle');
    } else if (effect === 'draw') {
      playTone(440, 55, 0.06, 'sine');
    } else if (effect === 'pass') {
      playTone(220, 50, 0.05, 'sine');
    } else if (effect === 'meld') {
      playTone(392, 90, 0.1, 'triangle');
      setTimeout(() => playTone(523, 130, 0.09, 'triangle'), 75);
    } else if (effect === 'hu') {
      playTone(523, 110, 0.12, 'triangle');
      setTimeout(() => playTone(659, 110, 0.12, 'triangle'), 95);
      setTimeout(() => playTone(784, 240, 0.14, 'triangle'), 190);
    }
  } catch {
    // ignore audio errors
  }
}
