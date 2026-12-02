import type { HengyangRuleConfig } from './rule-config';
import type { PlayerIndex } from './types';

export const PLAYER_COUNT = 3;

export function getNextPlayer(current: PlayerIndex): PlayerIndex {
  return ((current + 1) % PLAYER_COUNT) as PlayerIndex;
}

export function getPreviousPlayer(current: PlayerIndex): PlayerIndex {
  return ((current + 2) % PLAYER_COUNT) as PlayerIndex;
}

/** 返回从 startPlayer 开始的 3 人固定行动顺序 */
export function getTurnOrderFrom(startPlayer: PlayerIndex): [PlayerIndex, PlayerIndex, PlayerIndex] {
  return [
    startPlayer,
    getNextPlayer(startPlayer),
    getNextPlayer(getNextPlayer(startPlayer)),
  ];
}

/**
 * 三人轮庄逻辑：
 * - winner_stays_else_next：胡牌者坐庄（若庄家胡则连庄，若闲家胡则换该闲家坐庄，流局则轮到下家坐庄）
 * - always_next：每局结束后固定轮换给下家坐庄
 */
export function determineNextDealer(
  currentDealer: PlayerIndex,
  winner: PlayerIndex | undefined,
  config: HengyangRuleConfig
): PlayerIndex {
  if (config.dealerRotation === 'always_next') {
    return getNextPlayer(currentDealer);
  }
  if (winner !== undefined) {
    return winner;
  }
  return getNextPlayer(currentDealer);
}
