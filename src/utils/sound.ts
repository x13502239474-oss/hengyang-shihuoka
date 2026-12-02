let audioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (Ctor) {
      audioCtx = new Ctor();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationMs: number,
  gainVal: number,
  type: OscillatorType = 'triangle',
  delayMs = 0
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const start = ctx.currentTime + delayMs / 1000;
  const end = start + durationMs / 1000;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainVal, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

/** 短促白噪声模拟纸牌刷桌/落牌声 */
function playCardSnap(gainVal = 0.09, durationMs = 55) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const length = Math.floor((ctx.sampleRate * durationMs) / 1000);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.pow(1 - i / length, 2.2);
    data[i] = (Math.random() * 2 - 1) * env;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1400;
  filter.Q.value = 1.2;

  const gain = ctx.createGain();
  gain.gain.value = gainVal;

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start();
}

export type SoundEffect =
  | 'card'
  | 'draw'
  | 'meld'
  | 'heavy_meld'
  | 'hu'
  | 'pass'
  | 'turn_prompt'
  | 'deal';

export function playSound(effect: SoundEffect, enabled: boolean): void {
  if (!enabled) return;
  try {
    switch (effect) {
      case 'card':
        // 清脆落牌 + 木桌轻击
        playCardSnap(0.11, 55);
        playTone(210, 65, 0.07, 'triangle', 5);
        break;
      case 'draw':
        // 轻快摸牌声
        playCardSnap(0.06, 40);
        playTone(460, 50, 0.05, 'sine', 10);
        break;
      case 'deal':
        playCardSnap(0.07, 35);
        playTone(392, 60, 0.05, 'triangle', 40);
        playTone(523, 70, 0.05, 'triangle', 90);
        break;
      case 'turn_prompt':
        // 轮到你出牌/响应：清脆双音叮咚提示
        playTone(659.25, 95, 0.08, 'sine', 0);
        playTone(880, 140, 0.09, 'sine', 85);
        break;
      case 'pass':
        playTone(240, 60, 0.05, 'sine', 0);
        break;
      case 'meld':
        // 碰 / 恰：厚重拍桌 + 上扬双音
        playCardSnap(0.13, 60);
        playTone(392, 95, 0.1, 'triangle', 0);
        playTone(523.25, 130, 0.1, 'triangle', 75);
        break;
      case 'heavy_meld':
        // 笑 / 跑 / 倾：古钟明亮三连音
        playCardSnap(0.14, 65);
        playTone(440, 100, 0.1, 'triangle', 0);
        playTone(587.33, 110, 0.1, 'triangle', 70);
        playTone(880, 180, 0.11, 'triangle', 140);
        break;
      case 'hu':
        // 胡牌喜庆五声琶音（C5-D5-E5-G5-A5-C6）
        playTone(523.25, 110, 0.12, 'triangle', 0);
        playTone(587.33, 100, 0.11, 'triangle', 85);
        playTone(659.25, 110, 0.12, 'triangle', 165);
        playTone(783.99, 130, 0.13, 'triangle', 245);
        playTone(1046.5, 320, 0.15, 'triangle', 340);
        break;
    }
  } catch {
    // ignore audio errors
  }
}
