import {
  createMeld,
  type LegalAction,
  type Meld,
  type PlayerAction,
  type QiaCombination,
} from '../rules/hengyang';
import type { PlayerPublicGameView } from '../engine';
import type { AIDifficultyConfig, AIStyleProfile } from './difficulty';
import { evaluateHandState } from './hand-evaluator';
import type { OpponentModelSnapshot } from './opponent-model';

/**
 * 响应阶段动作决策器（胡、倾、跑、笑、碰、恰、过）：
 * - 有胡必胡
 * - 必选动作（倾/跑/笑）直接执行
 * - 碰/恰通过模拟执行后的手牌估值净收益与风格阈值对比决策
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
    if (act && (act.mandatory || true)) {
      return { player: view.viewer, type: act.type };
    }
  }

  const pending = view.pendingCard;
  const passAction: PlayerAction = { player: view.viewer, type: 'pass' };
  if (!pending) {
    return legal.some((a) => a.type === 'pass') ? passAction : { player: view.viewer, type: legal[0].type };
  }

  // 计算当前“过”之后的基准手牌分
  const baseline = evaluateHandState(
    view.self.hand,
    view.self.melds,
    view.config,
    profile,
    oppModel,
    view.deckRemaining
  );

  let bestAction: PlayerAction = passAction;
  let bestGain = 0;

  // 3. 评估碰牌净收益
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
      const afterPeng = evaluateHandState(
        remHand,
        nextMelds,
        view.config,
        profile,
        oppModel,
        view.deckRemaining
      );
      const gain = afterPeng.totalScore - baseline.totalScore;
      // 稳健型不轻易碰收益低的小字，进攻型更积极
      if (gain >= profile.pengMinGain && gain > bestGain) {
        bestGain = gain;
        bestAction = { player: view.viewer, type: 'peng' };
      }
    }
  }

  // 4. 评估恰牌（遍历所有合法恰牌+比牌方案，取最优）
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
      const afterQia = evaluateHandState(
        remHand,
        [...view.self.melds, ...addedMelds],
        view.config,
        profile,
        oppModel,
        view.deckRemaining
      );

      const noise =
        diffCfg.noiseAmplitude > 0
          ? (Math.random() - 0.5) * diffCfg.noiseAmplitude
          : 0;
      const gain = afterQia.totalScore - baseline.totalScore + noise;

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

  // 若不能 pass（保底返回首个合法动作）
  if (bestAction.type === 'pass' && !legal.some((a: LegalAction) => a.type === 'pass')) {
    return { player: view.viewer, type: legal[0].type };
  }

  return bestAction;
}
