import { getAudioContext } from './sound';

/**
 * 传统中国风五声调式（C大调宫商角徵羽）轻松循环牌桌背景音乐：
 * - 纯 Web Audio API 实时合成（古筝/中阮弹拨质感 + 柔和木鱼律动），零外链、断网可用
 * - 音量克制柔和，不遮盖出牌语音与音效
 */
class TraditionalBgmPlayer {
  private timer: number | null = null;
  private step = 0;
  private enabled = false;

  // 32 拍轻松欢快江南/湖湘小调五声旋律 (Hz, 0 = 休止)
  private readonly melody: readonly number[] = [
    523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0, 0,
    440.0, 523.25, 587.33, 659.25, 587.33, 0, 523.25, 0,
    659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25, 0,
    587.33, 659.25, 523.25, 440.0, 392.0, 440.0, 523.25, 0,
  ];

  // 低音衬底（每 4 拍换一次）
  private readonly bass: readonly number[] = [
    130.81, 0, 0, 0, 146.83, 0, 0, 0,
    110.0, 0, 0, 0, 130.81, 0, 0, 0,
    164.81, 0, 0, 0, 146.83, 0, 0, 0,
    196.0, 0, 0, 0, 130.81, 0, 0, 0,
  ];

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      this.start();
    } else {
      this.stop();
    }
  }

  public start(): void {
    if (!this.enabled || typeof window === 'undefined') return;
    if (this.timer !== null) return;

    this.timer = window.setInterval(() => {
      if (!this.enabled) return;
      const ctx = getAudioContext();
      if (!ctx || ctx.state !== 'running') return;

      const idx = this.step % this.melody.length;
      const note = this.melody[idx];
      const bassNote = this.bass[idx];

      if (note > 0) {
        this.playPluck(ctx, note, 0.026, 0.34);
      }
      if (bassNote > 0) {
        this.playBass(ctx, bassNote, 0.024, 0.65);
      }
      // 轻柔木鱼节拍（偶拍）
      if (idx % 2 === 0) {
        this.playWoodblock(ctx, idx % 4 === 0 ? 780 : 620, 0.008);
      }

      this.step += 1;
    }, 310);
  }

  public stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private playPluck(ctx: AudioContext, freq: number, vol: number, durSec: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 3.2, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.1, now + durSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  }

  private playBass(ctx: AudioContext, freq: number, vol: number, durSec: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.03);
  }

  private playWoodblock(ctx: AudioContext, freq: number, vol: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.045);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }
}

export const bgmPlayer = new TraditionalBgmPlayer();
