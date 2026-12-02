import { getAudioContext } from './sound';

/**
 * 喜庆「欢乐斗地主」风格中国风轻快牌桌背景音乐（132 BPM，多轨 Web Audio 合成）：
 * - 主旋律：明亮琵琶/扬琴弹拨 + 温暖谐波（欢快 C 大调五声跳进，A/B 两段 64 步循环）
 * - 伴奏：经典「咚-哒-咚-哒」欢快反拍和弦扫弦 + 弹跳低音贝斯
 * - 打击乐：轻脆底鼓 + 喜庆竹板/沙锤律动
 * - 零外链、完全离线可用、自动经过主总线柔化不遮盖出牌语音
 */
class FestiveCardTableBgm {
  private timer: number | null = null;
  private step = 0;
  private enabled = false;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // 音高表 (Hz)
  private readonly N = {
    _: 0,
    G3: 196.0, A3: 220.0, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0,
    C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, C6: 1046.5,
  } as const;

  // 64 步（8 小节，每小节 8 个八分音符，132 BPM => 每步 ~227ms）欢快上头五声主旋律
  private readonly melody: readonly number[];
  // 8 小节和弦进行：C -> G -> Am -> Em -> F -> C -> Dm -> G (每小节对应低音 + 反拍三和弦)
  private readonly barBass: readonly [number, number][];
  private readonly barChords: readonly [number, number, number][];

  constructor() {
    const { _, G4, A4, C5, D5, E5, G5, A5, C6, C4, D4, E4, F4, G3, A3 } = this.N;

    // A 段（喜庆弹跳起句）+ B 段（高昂欢快扬句）
    this.melody = [
      // Bar 1 (C): 哆咪嗦 嗦拉嗦 咪哆
      C5, E5, G5, _, A5, G5, E5, C5,
      // Bar 2 (G): 来咪嗦 嗦 来 嗦
      D5, E5, G5, _, D5, _, G4, _,
      // Bar 3 (Am): 拉哆咪 咪嗦咪 哆拉
      A4, C5, E5, _, G5, E5, C5, A4,
      // Bar 4 (Em/G): 嗦咪来 哆来咪 嗦
      G5, E5, D5, C5, D5, E5, G5, _,
      // Bar 5 (F): 拉拉哆 拉嗦咪 哆拉
      A5, _, A5, C6, A5, G5, E5, C5,
      // Bar 6 (C): 嗦嗦拉 嗦咪哆 咪嗦
      G5, _, G5, A5, G5, E5, C5, E5,
      // Bar 7 (Dm): 来咪嗦 拉嗦咪 来哆
      D5, E5, G5, A5, G5, E5, D5, C5,
      // Bar 8 (G -> C): 来咪嗦 嗦拉哆（喜庆收尾！）
      D5, _, E5, G5, A5, G5, C6, _,
    ];

    // 每小节交替根音 + 五度音（经典欢乐「咚-哒-咚-哒」贝斯）
    this.barBass = [
      [C4 * 0.5, G3 * 0.5],     // C
      [G3 * 0.5, D4 * 0.5],     // G
      [A3 * 0.5, E4 * 0.5],     // Am
      [E4 * 0.5, G3 * 0.5],     // Em
      [F4 * 0.5, C4 * 0.5],     // F
      [C4 * 0.5, G3 * 0.5],     // C
      [D4 * 0.5, A3 * 0.5],     // Dm
      [G3 * 0.5, D4 * 0.5],     // G
    ];

    // 每小节反拍轻快和弦扫弦
    this.barChords = [
      [C4, E4, G4],
      [G3, D4, G4],
      [A3, C4, E4],
      [E4, G4, C5],
      [F4, A4, C5],
      [C4, E4, G4],
      [D4, F4, A4],
      [G3, D4, G4],
    ];
  }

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

    // 132 BPM 八分音符 ≈ 227ms，欢快有弹性
    this.timer = window.setInterval(() => {
      if (!this.enabled) return;
      const ctx = getAudioContext();
      if (!ctx || ctx.state !== 'running') return;

      const master = this.ensureMaster(ctx);
      const stepIdx = this.step % this.melody.length;
      const barIdx = Math.floor(stepIdx / 8);
      const beatInBar = stepIdx % 8; // 0..7

      const melFreq = this.melody[stepIdx];
      const [rootBass, fifthBass] = this.barBass[barIdx];
      const chord = this.barChords[barIdx];

      // 1. 欢快琵琶/扬琴主旋律（带轻快八度泛音）
      if (melFreq > 0) {
        const accent = beatInBar === 0 || beatInBar === 4 ? 1.15 : 0.92;
        this.playFestiveLead(ctx, master, melFreq, 0.14 * accent, 0.23);
      }

      // 2. 经典欢乐「咚-哒-咚-哒」贝斯与反拍和弦
      if (beatInBar === 0) {
        this.playBouncyBass(ctx, master, rootBass, 0.22, 0.24);
        this.playSoftKick(ctx, master, 0.16);
      } else if (beatInBar === 4) {
        this.playBouncyBass(ctx, master, fifthBass, 0.19, 0.22);
        this.playSoftKick(ctx, master, 0.13);
      } else if (beatInBar === 2 || beatInBar === 6) {
        // 反拍欢快和弦扫弦 + 轻脆竹板
        this.playOffbeatChord(ctx, master, chord, 0.055, 0.12);
        this.playClapper(ctx, master, 0.06);
      }

      // 3. 轻柔沙锤律动（每拍点缀）
      if (beatInBar % 2 === 1) {
        this.playShaker(ctx, master, 0.025);
      }

      this.step += 1;
    }, 225);
  }

  public stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private ensureMaster(ctx: AudioContext): GainNode {
    if (this.masterGain && this.masterGain.context === ctx) {
      return this.masterGain;
    }
    const master = ctx.createGain();
    master.gain.value = 0.24; // 整体克制柔和，欢快但不盖过报牌语音
    master.connect(ctx.destination);
    this.masterGain = master;
    return master;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.08);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** 明亮琵琶/扬琴弹拨音色（双振子：基音三角波 + 泛音正弦，快起快收） */
  private playFestiveLead(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    vol: number,
    dur: number
  ): void {
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now); // 八度清亮泛音

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.28, now);
    osc2Gain.gain.exponentialRampToValueAtTime(0.02, now + dur * 0.7);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3600, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
  }

  /** 弹跳低音贝斯 */
  private playBouncyBass(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    vol: number,
    dur: number
  ): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** 欢快反拍和弦扫弦（“哒”音） */
  private playOffbeatChord(
    ctx: AudioContext,
    dest: AudioNode,
    freqs: readonly [number, number, number],
    vol: number,
    dur: number
  ): void {
    const now = ctx.currentTime;
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.008;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });
  }

  /** 轻柔弹性底鼓 */
  private playSoftKick(ctx: AudioContext, dest: AudioNode, vol: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** 喜庆竹板/响板轻击 */
  private playClapper(ctx: AudioContext, dest: AudioNode, vol: number): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.035);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** 轻柔沙锤 */
  private playShaker(ctx: AudioContext, dest: AudioNode, vol: number): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.ensureNoiseBuffer(ctx);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5200;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + 0.05);
  }
}

export const bgmPlayer = new FestiveCardTableBgm();
