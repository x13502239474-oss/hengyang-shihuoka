import { getNextPlayer } from './dealer';
import { findBestWinningCombination } from './hu-check';
import { findQiaCombinations } from './meld';
import type { HengyangRuleConfig } from './rule-config';
import type {
  Card,
  LegalAction,
  PendingCardContext,
  PlayerAction,
  PlayerState,
} from './types';

export interface ResponseValidationContext {
  readonly players: readonly [PlayerState, PlayerState, PlayerState];
  readonly pending: PendingCardContext;
  readonly config: HengyangRuleConfig;
}

/** 检查玩家是否可以把 targetCard 与已有笑/坎升级为倾（仅限自己摸到的牌） */
export function canPlayerQing(
  player: PlayerState,
  pending: PendingCardContext
): boolean {
  if (pending.source !== 'self_draw' || pending.fromPlayer !== player.id) {
    return false;
  }
  return player.melds.some(
    (m) =>
      (m.type === 'xiao' || m.type === 'kan') &&
      m.cards[0].face === pending.card.face
  );
}

/**
 * 检查玩家是否可以跑牌：
 * 1. 必须符合摸牌来源要求（不能把其他玩家手中打出的牌随意拿来跑碰出的牌）。
 * 2. 自己摸到第四张牌，且与自己已碰出的牌相同 -> 跑。
 * 3. 其他玩家摸牌示众时，若与自己的坎相同 -> 亦可跑（非手打牌，严格符合摸牌来源）。
 */
export function canPlayerPao(
  player: PlayerState,
  pending: PendingCardContext
): boolean {
  if (pending.source !== 'self_draw') {
    // 严格禁止把其他玩家从手牌打出的牌直接拿来跑
    return false;
  }

  if (pending.fromPlayer === player.id) {
    // 自己摸到的牌，与已碰出的牌相同 -> 跑
    return player.melds.some(
      (m) => m.type === 'peng' && m.cards[0].face === pending.card.face
    );
  }

  // 其他玩家摸牌示众，与自己已碰出或起手坎相同 -> 跑
  return player.melds.some(
    (m) =>
      (m.type === 'peng' || m.type === 'kan') &&
      m.cards[0].face === pending.card.face
  );
}

/**
 * 检查玩家是否可以笑（偎）：
 * 必须是自己从牌墩摸到第三张相同牌，且手牌中已有两张相同牌。
 */
export function canPlayerXiao(
  player: PlayerState,
  pending: PendingCardContext
): boolean {
  if (pending.source !== 'self_draw' || pending.fromPlayer !== player.id) {
    return false;
  }
  const sameInHand = player.hand.filter((c) => c.face === pending.card.face).length;
  return sameInHand === 2;
}

/**
 * 检查玩家是否可以碰：
 * 手中有两张相同牌，且不是自己摸牌（自己摸牌走笑），且未触发臭碰限制。
 */
export function canPlayerPeng(
  player: PlayerState,
  pending: PendingCardContext,
  config: HengyangRuleConfig
): boolean {
  if (pending.fromPlayer === player.id) return false;
  if (config.enableChouPaiPeng && player.chouPaiPeng.includes(pending.card.face)) {
    return false;
  }
  const sameInHand = player.hand.filter((c) => c.face === pending.card.face).length;
  return sameInHand === 2;
}

/**
 * 检查玩家是否可以恰牌，并返回所有合法恰牌组合（含比牌约束）。
 */
export function getPlayerQiaOptions(
  player: PlayerState,
  pending: PendingCardContext,
  config: HengyangRuleConfig
) {
  if (config.enableChouPaiQia && player.chouPaiQia.includes(pending.card.face)) {
    return [];
  }

  const nextOfSource = getNextPlayer(pending.fromPlayer);

  let allowed = false;
  if (pending.source === 'self_draw') {
    if (player.id === pending.fromPlayer && config.qiaAllowSelfDraw) {
      allowed = true;
    } else if (player.id === nextOfSource && config.qiaAllowNextPlayerOnDraw) {
      allowed = true;
    }
  } else if (pending.source === 'discard') {
    if (player.id === nextOfSource && config.qiaAllowNextPlayerOnDiscard) {
      allowed = true;
    }
  }

  if (!allowed) return [];

  return findQiaCombinations(player.hand, pending.card, config.qiaRequireBiPai);
}

/**
 * 检查玩家是否可以对 pending.card 胡牌（含过张胡、海底胡、放炮胡限制）。
 */
export function checkPlayerCanHuOnPending(
  player: PlayerState,
  pending: PendingCardContext,
  config: HengyangRuleConfig
) {
  const isSelf = pending.fromPlayer === player.id;
  const isDiscard = pending.source === 'discard';

  // 若配置关闭接炮胡，则不允许胡他人打出的牌
  if (isDiscard && !isSelf && !config.allowFangPaoHu) {
    return null;
  }

  // 海底胡限制
  if (pending.isLastDeckCard && !config.allowHaiDiHu) {
    return null;
  }

  // 过张胡限制（对他人出牌/公共牌）
  if (
    !isSelf &&
    config.enableGuoZhangHu &&
    player.guoZhangHu.includes(pending.card.face)
  ) {
    return null;
  }

  // 玩家不能胡自己刚打出的牌
  if (isDiscard && isSelf) {
    return null;
  }

  return findBestWinningCombination(player, config, {
    extraCard: pending.card,
    extraCardFromOtherDiscard: isDiscard,
  });
}

/**
 * 获取某位玩家在当前响应阶段的全部合法动作列表（真人与 AI 必须共用此函数！）。
 */
export function getLegalResponseActionsForPlayer(
  player: PlayerState,
  pending: PendingCardContext,
  config: HengyangRuleConfig
): LegalAction[] {
  const actions: LegalAction[] = [];

  // 1. 胡
  const huCombo = checkPlayerCanHuOnPending(player, pending, config);
  if (huCombo) {
    actions.push({
      player: player.id,
      type: 'hu',
      mandatory: false,
      targetCard: pending.card,
      huPreview: huCombo,
    });
  }

  // 2. 倾
  if (canPlayerQing(player, pending)) {
    actions.push({
      player: player.id,
      type: 'qing',
      mandatory: config.mandatoryQing,
      targetCard: pending.card,
    });
  }

  // 3. 跑
  if (canPlayerPao(player, pending)) {
    actions.push({
      player: player.id,
      type: 'pao',
      mandatory: config.mandatoryPao,
      targetCard: pending.card,
    });
  }

  // 4. 笑
  if (canPlayerXiao(player, pending)) {
    actions.push({
      player: player.id,
      type: 'xiao',
      mandatory: config.mandatoryXiao,
      targetCard: pending.card,
    });
  }

  // 5. 碰
  if (canPlayerPeng(player, pending, config)) {
    actions.push({
      player: player.id,
      type: 'peng',
      mandatory: false,
      targetCard: pending.card,
    });
  }

  // 6. 恰
  const qiaOptions = getPlayerQiaOptions(player, pending, config);
  if (qiaOptions.length > 0) {
    actions.push({
      player: player.id,
      type: 'qia',
      mandatory: false,
      targetCard: pending.card,
      qiaOptions,
    });
  }

  // 若存在必选动作（如笑/跑/倾，且当前未选择胡），则不提供 pass（若可胡则允许选胡或选必选动作）
  const hasMandatory = actions.some((a) => a.mandatory);
  if (actions.length > 0 && !hasMandatory) {
    actions.push({
      player: player.id,
      type: 'pass',
      mandatory: false,
      targetCard: pending.card,
    });
  }

  return actions;
}

/** 获取出牌阶段的合法出牌列表（严禁打出不在手牌中或已锁定的牌） */
export function getLegalDiscardCards(player: PlayerState): Card[] {
  return [...player.hand];
}

/** 统一校验单个玩家动作是否合法（真人 UI 与 AI 共用） */
export function validatePlayerAction(
  action: PlayerAction,
  legalActions: readonly LegalAction[],
  discardableCards?: readonly Card[]
): { valid: boolean; reason?: string } {
  if (action.type === 'discard') {
    if (!discardableCards) {
      return { valid: false, reason: '当前阶段不允许出牌' };
    }
    if (!action.cardId) {
      return { valid: false, reason: '缺少出牌 cardId' };
    }
    const found = discardableCards.some((c) => c.cardId === action.cardId);
    if (!found) {
      return { valid: false, reason: `非法出牌：手牌中不存在或已锁定 (${action.cardId})` };
    }
    return { valid: true };
  }

  const matching = legalActions.find(
    (la) => la.player === action.player && la.type === action.type
  );
  if (!matching) {
    return { valid: false, reason: `动作 ${action.type} 不在当前合法动作列表中` };
  }

  if (action.type === 'qia') {
    const options = matching.qiaOptions ?? [];
    if (options.length === 0) {
      return { valid: false, reason: '没有可用的恰牌组合' };
    }
    if (action.qiaChoiceIndex !== undefined) {
      if (action.qiaChoiceIndex < 0 || action.qiaChoiceIndex >= options.length) {
        return { valid: false, reason: '恰牌组合索引越界' };
      }
    }
  }

  return { valid: true };
}
