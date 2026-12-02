import {
  createMeld,
  type Card,
  type LegalAction,
  type Meld,
  type PlayerAction,
  type QiaCombination,
} from '../rules/hengyang';
import type { PlayerPublicGameView } from '../engine';
import type { AIDifficultyConfig, AIStyleProfile } from './difficulty';
import { evaluateHandState, scanAllTenpaiOuts } from './hand-evaluator';
import type { OpponentModelSnapshot } from './opponent-model';

/**
 * 模拟「执行碰/恰 -> 再打出最优一张牌」后的真实局面评分（业余高手级核心改进）：
 * 避免了传统弱 AI 只看碰/恰瞬间、却忽略必须多打出一张手牌代价的盲区！
 */
function evaluatePostMeldBestDiscard(
  remainingHand: readonly Card[],
  nextMelds: readonly Meld[],
  view: PlayerPublicGameView,
  profile: AIStyleProfile,
  diffCfg: AIDifficultyConfig,
  oppModel: OpponentModelSnapshot
): number {
  if (remainingHand.length === 0) {
    return evaluateHandState(
      remainingHand,
      nextMelds,
      view.config,
      profile,
      oppModel,
      view.deckRemaining
    ).totalScore;
  }

  const uniqueByFace = new Map<string, Card>();
  for (const c of remainingHand) {
    if (!uniqueByFace.has(c.face)) uniqueByFace.set(c.face, c);
  }

  let bestPostScore = -Infinity;
  for (const d of uniqueByFace.values()) {
    const afterDiscard = remainingHand.filter((c) => c.cardId !== d.cardId);
    const evalRes = evaluateHandState(
      afterDiscard,
      nextMelds,
      view.config,
      profile,
      oppModel,
      view.deckRemaining
    );

    let tenpaiBonus = 0;
    if (
      (diffCfg.enableTenpaiLookahead && evalRes.estimatedMelds >= 5) ||
      (diffCfg.difficulty === 'normal' && evalRes.estimatedMelds >= 6)
    ) {
      const scan = scanAllTenpaiOuts(
        { hand: afterDiscard, melds: nextMelds },
        view.config,
        oppModel
      );
      if (scan.totalOuts > 0) {
        tenpaiBonus = 28 + scan.totalOuts * 5.2 + scan.maxBaseTun * 4.5;
      }
    }

    const danger = oppModel.discardDanger[d.face] * profile.safetyWeight;
    const score = evalRes.totalScore + tenpaiBonus - danger;
    if (score > bestPostScore) {
      bestPostScore = score;
    }
  }

  return bestPostScore;
}

/**
 * 响应阶段动作决策器（胡、倾、跑、笑、碰、恰、过）
 */
export function selectBestResponseAction(
  view: PlayerPublicGameView,
  profile: AIStyleProfile,
  diffCfg: AIDifficultyConfig,
  oppModel: OpponentModelSnapshot
): PlayerAction {
  const legal = view.legalActions;
  if (legal.length === 0) {
    throw new Error(`AI ${view.viewer} 当前无合法响应动作`);
  }

  // 1. 能胡必胡
  const huAct = legal.find((a) => a.type === 'hu');
  if (huAct) {
    return { player: view.viewer, type: 'hu' };
  }

  // 2. 必选动作（倾、跑、笑）直接执行
  for (const mandatoryType of ['qing', 'pao', 'xiao'] as const) {
    const act = legal.find((a) => a.type === mandatoryType);
    if (act) {
      return { player: view.viewer, type: act.type };
    }
  }

  const pending = view.pendingCard;
  const passAction: PlayerAction = { player: view.viewer, type: 'pass' };
  if (!pending) {
    return legal.some((a) => a.type === 'pass')
      ? passAction
      : { player: view.viewer, type: legal[0].type };
  }

  // 计算「过」之后的基准局面分（含若已听牌的听牌分）
  const baselineEval = evaluateHandState(
    view.self.hand,
    view.self.melds,
    view.config,
    profile,
    oppModel,
    view.deckRemaining
  );
  let baselineScore = baselineEval.totalScore;
  if (diffCfg.enableTenpaiLookahead && baselineEval.estimatedMelds >= 5) {
    const baseScan = scanAllTenpaiOuts(view.self, view.config, oppModel);
    if (baseScan.totalOuts > 0) {
      baselineScore += 28 + baseScan.totalOuts * 5.2 + baseScan.maxBaseTun * 4.5;
    }
  }

  let bestAction: PlayerAction = passAction;
  let bestGain = 0;

  // 3. 评估碰牌（模拟碰 + 最优打出一张后的净收益！）
  const pengAct = legal.find((a) => a.type === 'peng');
  if (pengAct) {
    const matching = view.self.hand.filter((c) => c.face === pending.card.face).slice(0, 2);
    if (matching.length === 2) {
      const remHand = view.self.hand.filter(
        (c) => c.cardId !== matching[0].cardId && c.cardId !== matching[1].cardId
      );
      const nextMelds: Meld[] = [
        ...view.self.melds,
        createMeld({
          type: 'peng',
          cards: [...matching, pending.card],
          source: 'other_discard',
          formedAtTurn: 0,
        }),
      ];

      const postScore = evaluatePostMeldBestDiscard(
        remHand,
        nextMelds,
        view,
        profile,
        diffCfg,
        oppModel
      );
      const gain = postScore - baselineScore;

      if (gain >= profile.pengMinGain && gain > bestGain) {
        bestGain = gain;
        bestAction = { player: view.viewer, type: 'peng' };
      }
    }
  }

  // 4. 评估恰牌（遍历全部合法恰牌+比牌方案，均模拟恰后最优出牌）
  const qiaAct = legal.find((a) => a.type === 'qia');
  if (qiaAct && qiaAct.qiaOptions && qiaAct.qiaOptions.length > 0) {
    let bestQiaIndex = -1;
    let bestQiaCombo: QiaCombination | undefined;
    let bestQiaGain = -Infinity;

    qiaAct.qiaOptions.forEach((combo, idx) => {
      const removeIds = new Set<string>([
        ...combo.handCards.map((c) => c.cardId),
        ...combo.biMelds.flatMap((b) => b.cards.map((c) => c.cardId)),
      ]);
      const remHand = view.self.hand.filter((c) => !removeIds.has(c.cardId));
      const addedMelds: Meld[] = [
        createMeld({
          type: 'qia',
          cards: [pending.card, ...combo.handCards],
          source: 'other_discard',
          formedAtTurn: 0,
          subType: combo.subType,
        }),
        ...combo.biMelds.map((b) =>
          createMeld({
            type: 'qia',
            cards: b.cards,
            source: 'initial_hand',
            formedAtTurn: 0,
            subType: b.subType,
          })
        ),
      ];

      const postScore = evaluatePostMeldBestDiscard(
        remHand,
        [...view.self.melds, ...addedMelds],
        view,
        profile,
        diffCfg,
        oppModel
      );

      const noise =
        diffCfg.noiseAmplitude > 0
          ? (Math.random() - 0.5) * diffCfg.noiseAmplitude
          : 0;
      const gain = postScore - baselineScore + noise;

      if (gain > bestQiaGain) {
        bestQiaGain = gain;
        bestQiaIndex = idx;
        bestQiaCombo = combo;
      }
    });

    if (
      bestQiaIndex !== -1 &&
      bestQiaGain >= profile.qiaMinGain &&
      bestQiaGain > bestGain
    ) {
      bestGain = bestQiaGain;
      bestAction = {
        player: view.viewer,
        type: 'qia',
        qiaChoiceIndex: bestQiaIndex,
        qiaCombo: bestQiaCombo,
      };
    }
  }

  if (bestAction.type === 'pass' && !legal.some((a: LegalAction) => a.type === 'pass')) {
    return { player: view.viewer, type: legal[0].type };
  }

  return bestAction;
}
