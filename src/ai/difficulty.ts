import type { AIDifficulty, AIStyle } from '../rules/hengyang';

export interface AIStyleProfile {
  readonly style: AIStyle;
  readonly label: string;
  readonly description: string;
  /** 碰牌意愿阈值（越高越谨慎） */
  readonly pengMinGain: number;
  /** 恰牌意愿阈值（越高越谨慎） */
  readonly qiaMinGain: number;
  /** 出牌安全权重（防点炮） */
  readonly safetyWeight: number;
  /** 高胡息牌型（壹贰叁/贰柒拾/大字对）偏好权重 */
  readonly huXiWeight: number;
  /** 红黑名堂（红胡/黑胡/点胡）追求权重 */
  readonly colorSynergyWeight: number;
  /** 拆散已有顺子/对子的惩罚 */
  readonly breakStructurePenalty: number;
}

export const AI_STYLE_PROFILES: Record<AIStyle, AIStyleProfile> = {
  steady: {
    style: 'steady',
    label: '稳健型',
    description: '重结构与安全出牌，不轻易碰低收益小字，重视红黑牌型潜力',
    pengMinGain: 4.5,
    qiaMinGain: 3.5,
    safetyWeight: 1.8,
    huXiWeight: 1.15,
    colorSynergyWeight: 1.4,
    breakStructurePenalty: 2.2,
  },
  aggressive: {
    style: 'aggressive',
    label: '进攻型',
    description: '积极抢胡息与进张，主动碰恰提速，残局敢于冒险搏高番',
    pengMinGain: 1.2,
    qiaMinGain: 1.0,
    safetyWeight: 0.75,
    huXiWeight: 1.7,
    colorSynergyWeight: 1.1,
    breakStructurePenalty: 1.0,
  },
};

export interface AIDifficultyConfig {
  readonly difficulty: AIDifficulty;
  readonly label: string;
  /** 是否在出牌时做听牌/进张前瞻扫描 */
  readonly enableTenpaiLookahead: boolean;
  /** 前瞻抽样上限 */
  readonly lookaheadSamples: number;
  /** 评估微扰（仅简单模式引入轻微失误，仍严格合法） */
  readonly noiseAmplitude: number;
  /** 思考表现延迟范围（ms，仅用于 UI 表现） */
  readonly thinkDelayMs: [number, number];
}

export const AI_DIFFICULTY_CONFIGS: Record<AIDifficulty, AIDifficultyConfig> = {
  easy: {
    difficulty: 'easy',
    label: '简单',
    enableTenpaiLookahead: false,
    lookaheadSamples: 0,
    noiseAmplitude: 3.2,
    thinkDelayMs: [320, 560],
  },
  normal: {
    difficulty: 'normal',
    label: '普通',
    enableTenpaiLookahead: false,
    lookaheadSamples: 0,
    noiseAmplitude: 0.4,
    thinkDelayMs: [450, 820],
  },
  hard: {
    difficulty: 'hard',
    label: '困难',
    enableTenpaiLookahead: true,
    lookaheadSamples: 10,
    noiseAmplitude: 0,
    thinkDelayMs: [550, 950],
  },
};
