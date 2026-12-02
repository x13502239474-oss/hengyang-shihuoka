import { FACE_META_MAP, type ActionType, type FaceCode } from '../rules/hengyang';

const SMALL_SPOKEN: Record<number, string> = {
  1: '小一', 2: '小二', 3: '小三', 4: '小四', 5: '小五',
  6: '小六', 7: '小七', 8: '小八', 9: '小九', 10: '小十',
};

const BIG_SPOKEN: Record<number, string> = {
  1: '大一', 2: '大二', 3: '大三', 4: '大四', 5: '大五',
  6: '大六', 7: '大七', 8: '大八', 9: '大九', 10: '大十',
};

const ACTION_SPOKEN: Partial<Record<ActionType | 'zi_mo' | 'tian_hu' | 'draw_end', string>> = {
  peng: '碰！',
  qia: '恰！',
  xiao: '笑！',
  pao: '跑！',
  qing: '倾！',
  hu: '胡啦！',
  zi_mo: '自摸！',
  tian_hu: '天胡！',
  pass: '过',
  draw_end: '流局',
};

// 记录已确认不存在的静态语音包 key，避免重复 404 请求
const missingStaticClips = new Set<string>();
const audioClipCache = new Map<string, HTMLAudioElement>();

/**
 * 尝试播放预生成的静态语音包（例如由 Google AI Studio Gemini TTS 离线生成的 ./voices/<key>.mp3）。
 * 若不存在则立即返回 false，无缝降级为本地中文语音合成。
 */
function tryPlayStaticClip(clipKey: string): Promise<boolean> {
  if (typeof window === 'undefined' || missingStaticClips.has(clipKey)) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const cached = audioClipCache.get(clipKey);
    if (cached) {
      cached.currentTime = 0;
      cached
        .play()
        .then(() => resolve(true))
        .catch(() => resolve(false));
      return;
    }

    const audio = new Audio(`./voices/${clipKey}.mp3`);
    audio.preload = 'auto';
    audio.oncanplaythrough = () => {
      audioClipCache.set(clipKey, audio);
      audio
        .play()
        .then(() => resolve(true))
        .catch(() => resolve(false));
    };
    audio.onerror = () => {
      missingStaticClips.add(clipKey);
      resolve(false);
    };
  });
}

function speakLocalChinese(text: string, pitch = 1.0, rate = 1.15): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'zh-CN';
    utter.rate = rate;
    utter.pitch = pitch;
    utter.volume = 0.92;

    const voices = synth.getVoices();
    const zhVoice =
      voices.find((v) => v.lang.toLowerCase().includes('zh-cn')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
    if (zhVoice) {
      utter.voice = zhVoice;
    }
    synth.speak(utter);
  } catch {
    // ignore speech errors
  }
}

/** 播报打出的牌面（例如「小二」「大柒」） */
export function announceCard(face: FaceCode, enabled: boolean, seatPitch = 1.0): void {
  if (!enabled) return;
  const meta = FACE_META_MAP[face];
  const text = meta.size === 'big' ? BIG_SPOKEN[meta.rank] : SMALL_SPOKEN[meta.rank];
  const clipKey = face.toLowerCase();

  tryPlayStaticClip(clipKey).then((played) => {
    if (!played) {
      speakLocalChinese(text, seatPitch, 1.18);
    }
  });
}

/** 播报动作语音（碰 / 恰 / 笑 / 跑 / 倾 / 胡啦 / 自摸 / 天胡） */
export function announceAction(
  action: ActionType | 'zi_mo' | 'tian_hu' | 'draw_end',
  enabled: boolean,
  seatPitch = 1.0
): void {
  if (!enabled) return;
  const text = ACTION_SPOKEN[action];
  if (!text) return;

  tryPlayStaticClip(`act_${action}`).then((played) => {
    if (!played) {
      const rate = action === 'hu' || action === 'zi_mo' ? 1.05 : 1.22;
      speakLocalChinese(text, seatPitch, rate);
    }
  });
}

/** 为 3 个座位分配略有区分的音色音高，听起来更有三人同桌感 */
export function getSeatVoicePitch(seat: 0 | 1 | 2): number {
  if (seat === 0) return 1.02;
  if (seat === 1) return 0.92; // 稳健AI 偏沉稳
  return 1.12; // 进攻AI 偏清亮
}
