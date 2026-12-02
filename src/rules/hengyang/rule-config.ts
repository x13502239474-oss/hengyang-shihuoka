import type { ActionType } from './types';

export interface HuXiConfig {
  pengBig: number;
  pengSmall: number;
  kanBig: number;
  kanSmall: number;
  xiaoBig: number;
  xiaoSmall: number;
  paoBig: number;
  paoSmall: number;
  qingBig: number;
  qingSmall: number;
  big123: number;
  small123: number;
  big2710: number;
  small2710: number;
}

export interface TunTableConfig {
  /**
   * 衡阳十胡卡资料记录的基础囤数查表（存在不连续现象，禁止擅自改为线性公式）
   * 默认：10胡->3囤，11胡->1囤，12胡->2囤，15胡->3囤；15胡以后每增3胡增1囤。
   * 标注：待本地实战确认
   */
  exactTable: Record<number, number>;
  /** 15胡以后基准胡息 */
  linearStartHuXi: number;
  /** 15胡对应囤数 */
  linearBaseTun: number;
  /** 每增加多少胡息增加1囤 */
  linearStepHuXi: number;
  /** 标记该查表是否待本地实战确认 */
  pendingLocalConfirmation: boolean;
}

export interface HengyangRuleConfig {
  readonly version: string;
  readonly variantName: string;

  /** 起胡门槛（十胡卡默认10胡） */
  minHuXi: number;

  /** 各牌型胡息表 */
  huXi: HuXiConfig;

  /** 囤数查表配置 */
  tunTable: TunTableConfig;

  /** 红胡门槛与倍数 */
  hongHuMinRed: number;
  hongHuMultiplier: number;
  hongHuBigMinRed: number;
  hongHuBigMultiplier: number;

  /** 点胡番数（有且仅有1张红字） */
  dianHuMultiplier: number;

  /** 黑胡番数（0张红字） */
  heiHuMultiplier: number;

  /** 自摸倍数 */
  ziMoMultiplier: number;

  /** 天胡番数 */
  tianHuMultiplier: number;

  /** 地胡番数 */
  diHuMultiplier: number;

  /** 地到底番数 */
  diDaoDiMultiplier: number;

  /** 海底胡是否允许及倍数 */
  allowHaiDiHu: boolean;
  haiDiHuMultiplier: number;

  /** 翻醒 / 随醒配置（待本地实战确认） */
  xingMode: 'fan_xing' | 'sui_xing' | 'none';
  /** 翻醒对应关系：next_rank = 翻出大壹醒大贰；same_face = 翻出即醒 */
  fanXingRelation: 'next_rank' | 'same_face';
  /** 每张醒牌增加囤数 */
  xingTunPerCard: number;
  /** 海底胡醒牌处理：sui_xing_fallback = 海底无墩牌时按胡牌张随醒；none = 不计醒 */
  haiDiXingMode: 'sui_xing_fallback' | 'none';

  /** 放炮是否由点炮者承担两家分数（三人制：放炮出两个人的钱） */
  fangPaoPaysTwoPlayers: boolean;
  /** 是否允许接炮胡（放炮胡） */
  allowFangPaoHu: boolean;

  /** 多人同时满足胡牌条件时的处理（待本地实战确认） */
  multiHuMode: 'counter_clockwise_nearest' | 'all_winners';

  /** 恰牌权限与比牌约束（待本地实战确认） */
  qiaAllowSelfDraw: boolean;
  qiaAllowNextPlayerOnDraw: boolean;
  qiaAllowNextPlayerOnDiscard: boolean;
  /** 恰牌时若手中仍有同面牌，是否必须同时比牌（下火） */
  qiaRequireBiPai: boolean;

  /** 动作优先级（从高到低） */
  actionPriority: ActionType[];

  /** 笑/跑/倾是否强制执行（地道衡阳规则默认强制，可改为可选） */
  mandatoryXiao: boolean;
  mandatoryPao: boolean;
  mandatoryQing: boolean;

  /** 臭牌与过张子限制 */
  enableChouPaiPeng: boolean;
  enableChouPaiQia: boolean;
  enableGuoZhangHu: boolean;

  /** 别脚胡开关（待本地实战确认） */
  allowBieJiaoHu: boolean;

  /** 掀明招开关（待本地实战确认） */
  enableXianMingZhao: boolean;

  /** 庄家轮换方式 */
  dealerRotation: 'winner_stays_else_next' | 'always_next';
}

export const DEFAULT_HENGYANG_CONFIG: HengyangRuleConfig = {
  version: '1.0.0-hy-shihuoka-3p',
  variantName: '衡阳十胡卡 · 三人标准配置',

  minHuXi: 10,

  huXi: {
    pengBig: 3,
    pengSmall: 1,
    kanBig: 6,
    kanSmall: 3,
    xiaoBig: 6,
    xiaoSmall: 3,
    paoBig: 9,
    paoSmall: 6,
    qingBig: 12,
    qingSmall: 9,
    big123: 6,
    small123: 3,
    big2710: 6,
    small2710: 3,
  },

  tunTable: {
    exactTable: {
      10: 3,
      11: 1,
      12: 2,
      13: 2,
      14: 2,
      15: 3,
    },
    linearStartHuXi: 15,
    linearBaseTun: 3,
    linearStepHuXi: 3,
    pendingLocalConfirmation: true,
  },

  hongHuMinRed: 10,
  hongHuMultiplier: 2,
  hongHuBigMinRed: 13,
  hongHuBigMultiplier: 5,

  dianHuMultiplier: 3,
  heiHuMultiplier: 5,
  ziMoMultiplier: 2,
  tianHuMultiplier: 5,
  diHuMultiplier: 5,
  diDaoDiMultiplier: 5,

  allowHaiDiHu: true,
  haiDiHuMultiplier: 1,

  xingMode: 'fan_xing',
  fanXingRelation: 'next_rank',
  xingTunPerCard: 1,
  haiDiXingMode: 'sui_xing_fallback',

  fangPaoPaysTwoPlayers: true,
  allowFangPaoHu: true,

  multiHuMode: 'counter_clockwise_nearest',

  qiaAllowSelfDraw: true,
  qiaAllowNextPlayerOnDraw: true,
  qiaAllowNextPlayerOnDiscard: true,
  qiaRequireBiPai: true,

  actionPriority: ['hu', 'qing', 'pao', 'xiao', 'peng', 'qia'],

  mandatoryXiao: true,
  mandatoryPao: true,
  mandatoryQing: true,

  enableChouPaiPeng: true,
  enableChouPaiQia: true,
  enableGuoZhangHu: true,

  allowBieJiaoHu: true,
  enableXianMingZhao: false,

  dealerRotation: 'winner_stays_else_next',
};

export function cloneRuleConfig(
  overrides?: Partial<HengyangRuleConfig>
): HengyangRuleConfig {
  return {
    ...DEFAULT_HENGYANG_CONFIG,
    ...overrides,
    huXi: {
      ...DEFAULT_HENGYANG_CONFIG.huXi,
      ...(overrides?.huXi ?? {}),
    },
    tunTable: {
      ...DEFAULT_HENGYANG_CONFIG.tunTable,
      ...(overrides?.tunTable ?? {}),
      exactTable: {
        ...DEFAULT_HENGYANG_CONFIG.tunTable.exactTable,
        ...(overrides?.tunTable?.exactTable ?? {}),
      },
    },
    actionPriority: overrides?.actionPriority
      ? [...overrides.actionPriority]
      : [...DEFAULT_HENGYANG_CONFIG.actionPriority],
  };
}

export interface PendingConfirmationNote {
  readonly key: string;
  readonly title: string;
  readonly currentDefault: string;
  readonly note: string;
}

export const PENDING_LOCAL_CONFIRMATIONS: readonly PendingConfirmationNote[] = [
  {
    key: 'tunTable',
    title: '不连续囤数查表（10/11/12/15胡）',
    currentDefault: '10胡=3囤，11胡=1囤，12~14胡=2囤，15胡=3囤，15胡后每+3胡+1囤',
    note: '本地资料存在不连续现象，已独立为查表配置，待本地实战确认。',
  },
  {
    key: 'xingMode',
    title: '翻醒 / 随醒与海底醒牌细则',
    currentDefault: '默认翻醒（翻出下张为醒，每张醒牌+1囤），海底胡按随醒兜底',
    note: '衡阳不同县区对翻醒（上醒/下醒/本醒）与随醒计囤方式有差异，已做独立配置。',
  },
  {
    key: 'qiaRules',
    title: '恰牌权限与比牌（下火）约束',
    currentDefault: '摸牌示众允许自己及下家恰，出牌仅下家可恰，默认启用比牌约束',
    note: '不同桌局对恰牌范围和下火限制略有不同，可在规则配置中心即时切换。',
  },
  {
    key: 'multiHuMode',
    title: '一炮多响处理方式',
    currentDefault: '按行动顺序逆时针最近一家优先胡牌',
    note: '可在规则配置中心切换为多家同胡或顺序截胡。',
  },
  {
    key: 'bieJiaoAndXianMingZhao',
    title: '别脚胡与掀明招细则',
    currentDefault: '允许别脚胡、默认关闭掀明招',
    note: '已预留独立状态位与规则配置开关，待本地实战进一步细化。',
  },
];
