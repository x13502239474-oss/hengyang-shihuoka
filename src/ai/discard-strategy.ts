import { getLegalDiscardCards, type Card } from '../rules/hengyang';
import type { PlayerPublicGameView } from '../engine';
import type { AIDifficultyConfig, AIStyleProfile } from './difficulty';
import { evaluateHandState, scanAllTenpaiOuts } from './hand-evaluator';
import type { OpponentModelSnapshot } from './opponent-model';

/**
 * 业余高手级出牌决策器：
 * 1. 遍历所有合法出牌（按牌面去重），使用精确最优拆牌评估打出后的手牌价值
 * 2. 在困难模式或接近听牌时，执行全 20 张牌面听牌进张扫描（优先保留宽听口 + 高胡息/高囤数）
 * 3. 动态结合对手听牌威胁度，在残局或对手高威胁时主动切入防放炮（因为放炮出两家钱！）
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

  const uniqueByFace = new Map<string, Card>();
  for (const c of discardables) {
    if (!uniqueByFace.has(c.face)) {
      uniqueByFace.set(c.face, c);
    }
  }

  // 当对手高度威胁且自己还差得远时，大幅拉高安全权重（防守保分）
  const dynamicSafetyWeight =
    profile.safetyWeight * (1 + oppModel.maxOpponentThreat * 0.9);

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

    // 听牌精确扫描（普通模式在接近听牌时也开启，困难模式全程在 >=5 组时开启）
    let tenpaiBonus = 0;
    const shouldScanTenpai =
      (diffCfg.enableTenpaiLookahead && evalRes.estimatedMelds >= 4) ||
      (diffCfg.difficulty === 'normal' && evalRes.estimatedMelds >= 5);

    if (shouldScanTenpai) {
      const scan = scanAllTenpaiOuts(
        { hand: remainingHand, melds: view.self.melds },
        view.config,
        oppModel
      );
      if (scan.totalOuts > 0) {
        // 听牌即获得显著奖励：进张越宽、囤数越高越优！
        tenpaiBonus = 28 + scan.totalOuts * 5.2 + scan.maxBaseTun * 4.5;
      }
    }

    // 如果自己已经听牌且听口很宽，可适当放宽一点防守去搏胡；否则严防点炮
    const effectiveSafetyWeight =
      tenpaiBonus >= 45 ? dynamicSafetyWeight * 0.65 : dynamicSafetyWeight;

    const dangerPenalty = oppModel.discardDanger[candidate.face] * effectiveSafetyWeight;

    // 尽量避免轻易打出自己手里已有对子的牌（除非拆散后直接听牌）
    const sameFaceCount = view.self.hand.filter((c) => c.face === candidate.face).length;
    const breakPairPenalty =
      sameFaceCount === 2 && tenpaiBonus === 0
        ? profile.breakStructurePenalty * 1.4
        : 0;

    const noise =
      diffCfg.noiseAmplitude > 0
        ? (Math.random() - 0.5) * diffCfg.noiseAmplitude
        : 0;

    const total = evalRes.totalScore + tenpaiBonus - dangerPenalty - breakPairPenalty + noise;

    if (total > bestScore) {
      bestScore = total;
      bestCard = candidate;
    }
  }

  return bestCard;
}
