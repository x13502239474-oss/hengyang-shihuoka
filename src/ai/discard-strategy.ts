import { getLegalDiscardCards, type Card } from '../rules/hengyang';
import type { PlayerPublicGameView } from '../engine';
import type { AIDifficultyConfig, AIStyleProfile } from './difficulty';
import { countTenpaiOuts, evaluateHandState } from './hand-evaluator';
import type { OpponentModelSnapshot } from './opponent-model';

/**
 * 为 AI 选择最优合法出牌：
 * 遍历所有可打出的散牌（按牌面去重计算以提升速度），综合：
 * 1. 打出后的手牌估值（结构完整性、胡息潜力、红黑协同）
 * 2. 对手模型危险度（安全出牌惩罚）
 * 3. 困难模式下的听牌进张前瞻
 */
export function selectBestDiscardCard(
  view: PlayerPublicGameView,
  profile: AIStyleProfile,
  diffCfg: AIDifficultyConfig,
  oppModel: OpponentModelSnapshot
): Card {
  const discardables = getLegalDiscardCards(view.self);
  if (discardables.length === 0) {
    throw new Error(`AI ${view.viewer} 无可出之牌`);
  }
  if (discardables.length === 1) {
    return discardables[0];
  }

  // 按牌面去重评估（同牌面选第一张即可）
  const uniqueByFace = new Map<string, Card>();
  for (const c of discardables) {
    if (!uniqueByFace.has(c.face)) {
      uniqueByFace.set(c.face, c);
    }
  }

  let bestCard = discardables[0];
  let bestScore = -Infinity;

  for (const candidate of uniqueByFace.values()) {
    const remainingHand = view.self.hand.filter((c) => c.cardId !== candidate.cardId);

    const evalRes = evaluateHandState(
      remainingHand,
      view.self.melds,
      view.config,
      profile,
      oppModel,
      view.deckRemaining
    );

    const dangerPenalty = oppModel.discardDanger[candidate.face] * profile.safetyWeight;

    let tenpaiBonus = 0;
    if (diffCfg.enableTenpaiLookahead && evalRes.estimatedMelds >= 5) {
      const outs = countTenpaiOuts(
        { hand: remainingHand, melds: view.self.melds },
        view.config,
        oppModel,
        diffCfg.lookaheadSamples
      );
      tenpaiBonus = outs * 3.5;
    }

    const noise =
      diffCfg.noiseAmplitude > 0
        ? (Math.random() - 0.5) * diffCfg.noiseAmplitude
        : 0;

    const total = evalRes.totalScore - dangerPenalty + tenpaiBonus + noise;

    if (total > bestScore) {
      bestScore = total;
      bestCard = candidate;
    }
  }

  return bestCard;
}
