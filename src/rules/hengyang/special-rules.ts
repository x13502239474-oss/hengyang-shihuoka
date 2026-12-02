import { formatCardLabel, getNextRankFace } from './card';
import type { HengyangRuleConfig } from './rule-config';
import type {
  Card,
  FaceCode,
  MingTangItem,
  PlayerIndex,
  PlayerState,
  WinningCombination,
  XingInfo,
} from './types';

export interface SpecialRuleContext {
  readonly winner: PlayerState;
  readonly dealer: PlayerIndex;
  readonly winningCombo: WinningCombination;
  readonly isSelfDraw: boolean;
  readonly isDealerFirstTurn: boolean;
  readonly isDealerFirstDiscard: boolean;
  readonly isHaiDi: boolean;
  readonly totalDiscardsInRound: number;
}

/**
 * 评估所有衡阳十胡卡名堂（点胡、红胡、黑胡、自摸、天胡、地胡、地到底、海底胡等）
 */
export function evaluateMingTang(
  ctx: SpecialRuleContext,
  config: HengyangRuleConfig
): MingTangItem[] {
  const items: MingTangItem[] = [];
  const redCount = ctx.winningCombo.redCardCount;

  // 1. 黑胡：0张红字（5番）
  if (redCount === 0) {
    items.push({
      key: 'hei_hu',
      name: '黑胡',
      multiplier: config.heiHuMultiplier,
      mode: 'fan',
      description: '胡牌时无任何红字（二/七/十、贰/柒/拾）',
    });
  }
  // 2. 点胡：有且仅有1张红字（3番）
  else if (redCount === 1) {
    items.push({
      key: 'dian_hu',
      name: '点胡',
      multiplier: config.dianHuMultiplier,
      mode: 'fan',
      description: '胡牌时有且仅有 1 张红字',
    });
  }
  // 3. 大红胡（13张及以上红字，翻5倍） / 红胡（10~12张红字，翻2倍）
  else if (redCount >= config.hongHuBigMinRed) {
    items.push({
      key: 'hong_hu_13',
      name: `大红胡（${redCount}红）`,
      multiplier: config.hongHuBigMultiplier,
      mode: 'multiply',
      description: `胡牌时红字达到 ${config.hongHuBigMinRed} 张及以上`,
    });
  } else if (redCount >= config.hongHuMinRed) {
    items.push({
      key: 'hong_hu_10',
      name: `红胡（${redCount}红）`,
      multiplier: config.hongHuMultiplier,
      mode: 'multiply',
      description: `胡牌时红字达到 ${config.hongHuMinRed} 张`,
    });
  }

  // 4. 天胡：庄家起手即胡（5番）
  if (ctx.winner.id === ctx.dealer && ctx.isDealerFirstTurn) {
    items.push({
      key: 'tian_hu',
      name: '天胡',
      multiplier: config.tianHuMultiplier,
      mode: 'fan',
      description: '庄家起手 21 张直接胡牌',
    });
  }

  // 5. 地胡：庄家打出的第一张牌，闲家直接胡牌（5番）
  const isDiHu =
    ctx.winner.id !== ctx.dealer &&
    ctx.isDealerFirstDiscard &&
    !ctx.isSelfDraw;

  if (isDiHu) {
    items.push({
      key: 'di_hu',
      name: '地胡',
      multiplier: config.diHuMultiplier,
      mode: 'fan',
      description: '闲家直接胡庄家打出的第一张牌',
    });
  }

  // 6. 地到底：闲家未进行改变手牌结构的动作（如起手倾后直接胡等），独立于普通地胡
  const isDiDaoDi =
    ctx.winner.id !== ctx.dealer &&
    !isDiHu &&
    !ctx.winner.hasChangedHandStructure &&
    ctx.winner.discardCount === 0 &&
    (ctx.winner.hasInitialQing || ctx.totalDiscardsInRound <= 3);

  if (isDiDaoDi) {
    items.push({
      key: 'di_dao_di',
      name: '地到底',
      multiplier: config.diDaoDiMultiplier,
      mode: 'fan',
      description: '闲家未改变手牌结构直接胡牌（含起手倾直胡）',
    });
  }

  // 7. 自摸：自己从牌墩摸牌胡牌（翻2倍；天胡不重复叠自摸）
  if (ctx.isSelfDraw && !(ctx.winner.id === ctx.dealer && ctx.isDealerFirstTurn)) {
    items.push({
      key: 'zi_mo',
      name: '自摸',
      multiplier: config.ziMoMultiplier,
      mode: 'multiply',
      description: '自己从牌墩摸到胡牌张',
    });
  }

  // 8. 海底胡
  if (ctx.isHaiDi && config.allowHaiDiHu) {
    items.push({
      key: 'hai_di_hu',
      name: '海底胡',
      multiplier: config.haiDiHuMultiplier,
      mode: 'multiply',
      description: '摸到牌墩最后一张牌胡牌',
    });
  }

  return items;
}

/**
 * 计算翻醒 / 随醒信息（独立处理海底胡醒牌逻辑）
 */
export function evaluateXing(params: {
  winningCombo: WinningCombination;
  drawPile: readonly Card[];
  winningCard?: Card;
  isHaiDi: boolean;
  config: HengyangRuleConfig;
}): XingInfo {
  const { winningCombo, drawPile, winningCard, isHaiDi, config } = params;

  if (config.xingMode === 'none') {
    return {
      mode: 'none',
      matchedCount: 0,
      bonusTun: 0,
      isHaiDiSpecial: false,
      description: '当前配置未启用醒牌',
    };
  }

  const allWinnerCards: Card[] = [
    ...winningCombo.melds.flatMap((m) => m.cards),
    ...(winningCombo.pair ?? []),
  ];

  // 海底胡醒牌独立处理：牌墩已空，不能套用普通翻醒
  if (isHaiDi || drawPile.length === 0) {
    if (config.haiDiXingMode === 'none' || !winningCard) {
      return {
        mode: config.xingMode,
        matchedCount: 0,
        bonusTun: 0,
        isHaiDiSpecial: true,
        description: '海底胡牌墩已空，按配置不计醒牌',
      };
    }

    const xingFace = winningCard.face;
    const matchedCount = allWinnerCards.filter((c) => c.face === xingFace).length;
    const bonusTun = matchedCount * config.xingTunPerCard;
    return {
      mode: 'sui_xing',
      revealedCard: winningCard,
      xingFace,
      matchedCount,
      bonusTun,
      isHaiDiSpecial: true,
      description: `海底随醒：以胡牌张 ${formatCardLabel(xingFace)} 为醒，中 ${matchedCount} 张（+${bonusTun} 囤）`,
    };
  }

  // 随醒模式：胡牌最终张即为醒牌
  if (config.xingMode === 'sui_xing') {
    if (!winningCard) {
      return {
        mode: 'sui_xing',
        matchedCount: 0,
        bonusTun: 0,
        isHaiDiSpecial: false,
        description: '无最终胡牌张，不计随醒',
      };
    }
    const xingFace = winningCard.face;
    const matchedCount = allWinnerCards.filter((c) => c.face === xingFace).length;
    const bonusTun = matchedCount * config.xingTunPerCard;
    return {
      mode: 'sui_xing',
      revealedCard: winningCard,
      xingFace,
      matchedCount,
      bonusTun,
      isHaiDiSpecial: false,
      description: `随醒：胡牌张 ${formatCardLabel(xingFace)}，手牌中 ${matchedCount} 张（+${bonusTun} 囤）`,
    };
  }

  // 翻醒模式：翻开牌墩第一张牌
  const revealedCard = drawPile[0];
  const xingFace: FaceCode =
    config.fanXingRelation === 'next_rank'
      ? getNextRankFace(revealedCard.face)
      : revealedCard.face;
  const matchedCount = allWinnerCards.filter((c) => c.face === xingFace).length;
  const bonusTun = matchedCount * config.xingTunPerCard;

  return {
    mode: 'fan_xing',
    revealedCard,
    xingFace,
    matchedCount,
    bonusTun,
    isHaiDiSpecial: false,
    description: `翻醒：翻出 ${formatCardLabel(revealedCard.face)} → 醒 ${formatCardLabel(xingFace)}，中 ${matchedCount} 张（+${bonusTun} 囤）`,
  };
}
