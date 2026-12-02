import type { AIDifficulty, AIStyle, PlayerAction } from '../rules/hengyang';
import type { PlayerPublicGameView } from '../engine';
import { selectBestResponseAction } from './action-selector';
import { AI_DIFFICULTY_CONFIGS, AI_STYLE_PROFILES } from './difficulty';
import { selectBestDiscardCard } from './discard-strategy';
import { buildOpponentModel } from './opponent-model';

/**
 * 衡阳十胡卡本地 AI 总入口：
 * - 严格只读取 PlayerPublicGameView（绝不访问其他玩家暗手牌）。
 * - 严格只返回规则引擎合法动作列表中的动作。
 * - 不依赖任何在线 API。
 */
export function chooseAIAction(
  view: PlayerPublicGameView,
  style: AIStyle = 'steady',
  difficulty: AIDifficulty = 'normal'
): PlayerAction {
  const profile = AI_STYLE_PROFILES[style];
  const diffCfg = AI_DIFFICULTY_CONFIGS[difficulty];
  const oppModel = buildOpponentModel(view);

  if (view.phase === 'await_discard') {
    const card = selectBestDiscardCard(view, profile, diffCfg, oppModel);
    return {
      player: view.viewer,
      type: 'discard',
      cardId: card.cardId,
    };
  }

  if (view.phase === 'dealer_initial_check') {
    const canHu = view.legalActions.some((a) => a.type === 'hu');
    return {
      player: view.viewer,
      type: canHu ? 'hu' : 'pass',
    };
  }

  return selectBestResponseAction(view, profile, diffCfg, oppModel);
}

export function getAIThinkDelay(difficulty: AIDifficulty): number {
  const [min, max] = AI_DIFFICULTY_CONFIGS[difficulty].thinkDelayMs;
  return Math.floor(min + Math.random() * (max - min));
}
