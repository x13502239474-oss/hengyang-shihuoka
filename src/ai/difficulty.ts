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
  readonly description: string;
  /** 是否在出牌时做全20张听牌前瞻扫描 */
  readonly enableTenpaiLookahead: boolean;
  /** 启动听牌扫描的最低已成型组数 */
  readonly tenpaiScanMinMelds: number;
  /** 是否在碰/恰决策时也进行听牌前瞻 */
  readonly enableMeldTenpaiLookahead: boolean;
  /** 防放炮安全系数倍率 */
  readonly defenseMultiplier: number;
  /** 评估扰动幅度（低难度适度放水，高难度为0） */
  readonly noiseAmplitude: number;
  /** 思考表现延迟范围（ms，仅用于 UI 表现） */
  readonly thinkDelayMs: [number, number];
}

export const AI_DIFFICULTY_ORDER: readonly AIDifficulty[] = [
  'novice',
  'easy',
  'normal',
  'hard',
  'master',
];

export const AI_DIFFICULTY_CONFIGS: Record<AIDifficulty, AIDifficultyConfig> = {
  novice: {
    difficulty: 'novice',
    label: '新手',
    description: '高容错、节奏轻松，适合刚熟悉衡阳十胡卡规则',
    enableTenpaiLookahead: false,
    tenpaiScanMinMelds: 99,
    enableMeldTenpaiLookahead: false,
    defenseMultiplier: 0.45,
    noiseAmplitude: 6.5,
    thinkDelayMs: [280, 480],
  },
  easy: {
    difficulty: 'easy',
    label: '入门',
    description: '懂基本牌型与胡息，偶有松散出牌',
    enableTenpaiLookahead: false,
    tenpaiScanMinMelds: 99,
    enableMeldTenpaiLookahead: false,
    defenseMultiplier: 0.75,
    noiseAmplitude: 3.2,
    thinkDelayMs: [320, 560],
  },
  normal: {
    difficulty: 'normal',
    label: '进阶',
    description: '标准启发式拆牌，接近听牌时自动搜索听口',
    enableTenpaiLookahead: true,
    tenpaiScanMinMelds: 5,
    enableMeldTenpaiLookahead: false,
    defenseMultiplier: 1.0,
    noiseAmplitude: 0.6,
    thinkDelayMs: [420, 760],
  },
  hard: {
    difficulty: 'hard',
    label: '高手',
    description: '全20张听口进张计算 + 碰恰最优出牌模拟 + 放炮盯防',
    enableTenpaiLookahead: true,
    tenpaiScanMinMelds: 4,
    enableMeldTenpaiLookahead: true,
    defenseMultiplier: 1.2,
    noiseAmplitude: 0,
    thinkDelayMs: [500, 880],
  },
  master: {
    difficulty: 'master',
    label: '大师',
    description: '零失误最优拆牌、早期全听口前瞻、强残局防放炮与高番博弈',
    enableTenpaiLookahead: true,
    tenpaiScanMinMelds: 3,
    enableMeldTenpaiLookahead: true,
    defenseMultiplier: 1.45,
    noiseAmplitude: 0,
    thinkDelayMs: [560, 960],
  },
};
