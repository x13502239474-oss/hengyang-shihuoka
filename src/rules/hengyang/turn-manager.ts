import { getNextPlayer, getTurnOrderFrom } from './dealer';
import type { HengyangRuleConfig } from './rule-config';
import type { ActionType, PlayerAction, PlayerIndex } from './types';

export function getActionPriorityRank(
  type: ActionType,
  config: HengyangRuleConfig
): number {
  const idx = config.actionPriority.indexOf(type);
  return idx === -1 ? 999 : idx;
}

/**
 * 衡阳十胡卡三人制动作优先级仲裁器：
 * 给定三名玩家的响应动作，按规则配置的优先级 + 行动顺序（从 fromPlayer 开始逆时针）
 * 决定最终生效的动作（严格禁止 UI 抢点）。
 */
export function resolveHighestPriorityAction(
  actions: readonly PlayerAction[],
  fromPlayer: PlayerIndex,
  config: HengyangRuleConfig
): {
  winningAction: PlayerAction | null;
  coWinningHuActions: PlayerAction[];
} {
  const active = actions.filter((a) => a.type !== 'pass');
  if (active.length === 0) {
    return { winningAction: null, coWinningHuActions: [] };
  }

  const turnOrder = getTurnOrderFrom(fromPlayer);
  const orderRank = (p: PlayerIndex): number => turnOrder.indexOf(p);

  const sorted = [...active].sort((a, b) => {
    const prioDiff =
      getActionPriorityRank(a.type, config) - getActionPriorityRank(b.type, config);
    if (prioDiff !== 0) return prioDiff;

    // 同优先级按逆时针行动顺序（从当前牌来源者起：自己 -> 下家 -> 上家）
    return orderRank(a.player) - orderRank(b.player);
  });

  const best = sorted[0];

  // 多人同时胡牌处理
  if (best.type === 'hu') {
    const allHus = sorted.filter((a) => a.type === 'hu');
    if (config.multiHuMode === 'all_winners') {
      return { winningAction: best, coWinningHuActions: allHus };
    }
    return { winningAction: best, coWinningHuActions: [best] };
  }

  return { winningAction: best, coWinningHuActions: [] };
}

/** 计算某动作完成后的下一个摸牌玩家 */
export function getNextDrawPlayerAfterNoResponse(fromPlayer: PlayerIndex): PlayerIndex {
  return getNextPlayer(fromPlayer);
}
