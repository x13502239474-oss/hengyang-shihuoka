/**
 * 牌桌背景音乐播放器（./bgm/festive.mp3）：
 * 欢乐棋牌背景音乐，打包进 PWA 离线缓存并循环播放。
 */
class RealAudioBgmPlayer {
  private audio: HTMLAudioElement | null = null;
  private enabled = false;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const el = new Audio('./bgm/festive.mp3');
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.34;
      this.audio = el;
    }
    return this.audio;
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
    if (!this.enabled) return;
    const el = this.ensureAudio();
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {
        // 等待用户首次点击屏幕解锁 iOS/Chrome 自动播放限制
      });
    }
  }

  /** 在用户首次触碰屏幕时调用，立即解锁并起播 */
  public unlock(): void {
    if (this.enabled) {
      this.start();
    }
  }

  public stop(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  }
}

export const bgmPlayer = new RealAudioBgmPlayer();
