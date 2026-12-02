import {
  calculateRoundSettlement,
  createMeld,
  findBestWinningCombination,
  formatCardLabel,
  getNextPlayer,
  sortCards,
  type Card,
  type LegalAction,
  type PendingCardContext,
  type PlayerAction,
  type PlayerIndex,
  type QiaCombination,
} from '../rules/hengyang';
import type { GameState } from './game-state';

function removeCardsFromHand(hand: Card[], idsToRemove: readonly string[]): Card[] {
  const removeSet = new Set(idsToRemove);
  const removed: Card[] = [];
  const remaining: Card[] = [];
  for (const c of hand) {
    if (removeSet.has(c.cardId)) {
      removed.push(c);
      removeSet.delete(c.cardId);
    } else {
      remaining.push(c);
    }
  }
  if (removeSet.size > 0) {
    throw new Error(`尝试移除不存在的手牌: ${Array.from(removeSet).join(',')}`);
  }
  return sortCards(remaining);
}

export function appendLog(
  state: GameState,
  player: PlayerIndex,
  action: GameState['logs'][number]['action'],
  detail: string,
  card?: Card
): void {
  state.logs.push({
    turn: state.turnCount,
    phase: state.phase,
    player,
    action,
    cardFace: card?.face,
    cardId: card?.cardId,
    detail,
    deckRemaining: state.drawPile.length,
  });
}

/** 记录玩家点击「过」后产生的臭牌 / 过张子状态 */
export function recordPassPenalties(
  state: GameState,
  playerIdx: PlayerIndex,
  pending: PendingCardContext,
  legalActions: readonly LegalAction[]
): void {
  const player = state.players[playerIdx];
  const face = pending.card.face;

  if (
    state.config.enableChouPaiPeng &&
    legalActions.some((a) => a.type === 'peng') &&
    !player.chouPaiPeng.includes(face)
  ) {
    player.chouPaiPeng.push(face);
  }

  if (
    state.config.enableChouPaiQia &&
    legalActions.some((a) => a.type === 'qia') &&
    !player.chouPaiQia.includes(face)
  ) {
    player.chouPaiQia.push(face);
  }

  if (
    state.config.enableGuoZhangHu &&
    pending.fromPlayer !== playerIdx &&
    legalActions.some((a) => a.type === 'hu') &&
    !player.guoZhangHu.includes(face)
  ) {
    player.guoZhangHu.push(face);
  }
}

/** 执行出牌 */
export function applyDiscardAction(
  state: GameState,
  playerIdx: PlayerIndex,
  cardId: string
): Card {
  const player = state.players[playerIdx];
  const card = player.hand.find((c) => c.cardId === cardId);
  if (!card) {
    throw new Error(`出牌失败：玩家 ${playerIdx} 手牌中无 ${cardId}`);
  }

  player.hand = removeCardsFromHand(player.hand, [cardId]);
  player.discardCount += 1;
  player.hasChangedHandStructure = true;
  state.totalDiscardsInRound += 1;

  // 过张子：自己主动打出的牌记入过张胡（不可再接别人同牌面放炮，按配置）
  if (state.config.enableGuoZhangHu && !player.guoZhangHu.includes(card.face)) {
    player.guoZhangHu.push(card.face);
  }

  // 庄家第一张出牌标记（用于地胡判定）
  if (playerIdx === state.dealer && state.isDealerFirstTurn) {
    state.isDealerFirstTurn = false;
    state.isDealerFirstDiscard = true;
  } else {
    state.isDealerFirstDiscard = false;
  }

  appendLog(state, playerIdx, 'discard', `${player.name} 打出 ${formatCardLabel(card.face)}`, card);
  return card;
}

/** 执行碰牌 */
export function applyPengAction(
  state: GameState,
  playerIdx: PlayerIndex,
  pending: PendingCardContext
): void {
  const player = state.players[playerIdx];
  const matching = player.hand.filter((c) => c.face === pending.card.face).slice(0, 2);
  if (matching.length !== 2) {
    throw new Error(`碰牌失败：玩家 ${playerIdx} 手牌不足两张 ${pending.card.face}`);
  }

  player.hand = removeCardsFromHand(player.hand, matching.map((c) => c.cardId));
  player.hasChangedHandStructure = true;
  player.melds.push(
    createMeld({
      type: 'peng',
      cards: [...matching, pending.card],
      source: pending.source === 'discard' ? 'other_discard' : 'other_draw',
      sourceCardId: pending.card.cardId,
      sourcePlayer: pending.fromPlayer,
      formedAtTurn: state.turnCount,
    })
  );

  appendLog(state, playerIdx, 'peng', `${player.name} 碰 ${formatCardLabel(pending.card.face)}`, pending.card);
}

/** 执行笑牌（偎）：盖两张，亮新摸到的第三张 */
export function applyXiaoAction(
  state: GameState,
  playerIdx: PlayerIndex,
  pending: PendingCardContext
): void {
  const player = state.players[playerIdx];
  const matching = player.hand.filter((c) => c.face === pending.card.face).slice(0, 2);
  if (matching.length !== 2) {
    throw new Error(`笑牌失败：玩家 ${playerIdx} 手牌不足两张 ${pending.card.face}`);
  }

  player.hand = removeCardsFromHand(player.hand, matching.map((c) => c.cardId));
  player.melds.push(
    createMeld({
      type: 'xiao',
      cards: [...matching, pending.card],
      source: 'self_draw',
      sourceCardId: pending.card.cardId,
      sourcePlayer: playerIdx,
      formedAtTurn: state.turnCount,
    })
  );

  appendLog(state, playerIdx, 'xiao', `${player.name} 笑 ${formatCardLabel(pending.card.face)}`, pending.card);
}

/**
 * 执行跑牌：碰或坎 + 摸到的第4张 -> 跑（保留原牌组 originMeldId）
 * 返回是否需要出牌（首次跑/倾后需要出牌；重跑不打牌！）
 */
export function applyPaoAction(
  state: GameState,
  playerIdx: PlayerIndex,
  pending: PendingCardContext
): { mustDiscard: boolean } {
  const player = state.players[playerIdx];
  const idx = player.melds.findIndex(
    (m) => (m.type === 'peng' || m.type === 'kan') && m.cards[0].face === pending.card.face
  );
  if (idx === -1) {
    throw new Error(`跑牌失败：玩家 ${playerIdx} 无对应碰/坎 ${pending.card.face}`);
  }

  const origin = player.melds[idx];
  const upgraded = createMeld({
    type: 'pao',
    cards: [...origin.cards, pending.card],
    source: origin.type === 'peng' ? 'upgrade_from_peng' : 'upgrade_from_kan',
    sourceCardId: pending.card.cardId,
    sourcePlayer: pending.fromPlayer,
    formedAtTurn: state.turnCount,
    originMeldId: origin.meldId,
  });

  player.melds[idx] = upgraded;
  player.paoQingCount += 1;
  player.hasChangedHandStructure = true;

  appendLog(state, playerIdx, 'pao', `${player.name} 跑 ${formatCardLabel(pending.card.face)}`, pending.card);
  // 重跑不打牌：第1次跑/倾后需要打1张牌，第2次及以上不打牌！
  return { mustDiscard: player.paoQingCount === 1 && player.hand.length > 0 };
}

/**
 * 执行倾牌（提）：笑或坎 + 自己摸到的第4张 -> 倾（盖三张亮一张，保留 originMeldId）
 * 返回是否需要出牌（重跑/重倾不打牌）
 */
export function applyQingAction(
  state: GameState,
  playerIdx: PlayerIndex,
  pending: PendingCardContext
): { mustDiscard: boolean } {
  const player = state.players[playerIdx];
  const idx = player.melds.findIndex(
    (m) => (m.type === 'xiao' || m.type === 'kan') && m.cards[0].face === pending.card.face
  );
  if (idx === -1) {
    throw new Error(`倾牌失败：玩家 ${playerIdx} 无对应笑/坎 ${pending.card.face}`);
  }

  const origin = player.melds[idx];
  const upgraded = createMeld({
    type: 'qing',
    cards: [...origin.cards, pending.card],
    source: origin.type === 'xiao' ? 'upgrade_from_xiao' : 'upgrade_from_kan',
    sourceCardId: pending.card.cardId,
    sourcePlayer: playerIdx,
    formedAtTurn: state.turnCount,
    originMeldId: origin.meldId,
  });

  player.melds[idx] = upgraded;
  player.paoQingCount += 1;

  appendLog(state, playerIdx, 'qing', `${player.name} 倾 ${formatCardLabel(pending.card.face)}`, pending.card);
  return { mustDiscard: player.paoQingCount === 1 && player.hand.length > 0 };
}

/** 执行恰牌（含比牌/下火） */
export function applyQiaAction(
  state: GameState,
  playerIdx: PlayerIndex,
  pending: PendingCardContext,
  combo: QiaCombination
): void {
  const player = state.players[playerIdx];

  const allRemoveIds = [
    ...combo.handCards.map((c) => c.cardId),
    ...combo.biMelds.flatMap((b) => b.cards.map((c) => c.cardId)),
  ];

  player.hand = removeCardsFromHand(player.hand, allRemoveIds);
  player.hasChangedHandStructure = true;

  // 主恰牌组
  player.melds.push(
    createMeld({
      type: 'qia',
      cards: [pending.card, ...combo.handCards],
      source:
        pending.source === 'discard'
          ? 'other_discard'
          : pending.fromPlayer === playerIdx
            ? 'self_draw'
            : 'other_draw',
      sourceCardId: pending.card.cardId,
      sourcePlayer: pending.fromPlayer,
      formedAtTurn: state.turnCount,
      subType: combo.subType,
    })
  );

  // 比牌牌组（下火）
  for (const bi of combo.biMelds) {
    player.melds.push(
      createMeld({
        type: 'qia',
        cards: bi.cards,
        source: 'initial_hand',
        sourcePlayer: playerIdx,
        formedAtTurn: state.turnCount,
        subType: bi.subType,
      })
    );
  }

  const biDesc = combo.biMelds.length > 0 ? `（比牌 ${combo.biMelds.length} 组）` : '';
  appendLog(
    state,
    playerIdx,
    'qia',
    `${player.name} 恰 ${formatCardLabel(pending.card.face)}${biDesc}`,
    pending.card
  );
}

/** 执行胡牌并生成完整结算明细 */
export function applyHuAction(
  state: GameState,
  winnerAction: PlayerAction,
  pending: PendingCardContext | null,
  coWinningActions: readonly PlayerAction[]
): void {
  const winnerIdx = winnerAction.player;
  const winner = state.players[winnerIdx];
  const isSelfDraw =
    pending === null || (pending.source === 'self_draw' && pending.fromPlayer === winnerIdx);
  const isDiscard = pending !== null && pending.source === 'discard';
  const isHaiDi = Boolean(pending?.isLastDeckCard);

  const bestCombo = findBestWinningCombination(winner, state.config, {
    extraCard: pending?.card,
    extraCardFromOtherDiscard: isDiscard,
  });

  if (!bestCombo) {
    throw new Error(`胡牌校验失败：玩家 ${winnerIdx} 不满足胡牌条件`);
  }

  // 把胡牌张放回牌局记录（避免总牌数校验丢失）
  const winningCard = pending?.card;
  if (winningCard) {
    winner.hand = sortCards([...winner.hand, winningCard]);
  }
  state.pendingCard = null;

  const settlement = calculateRoundSettlement(
    {
      roundNumber: state.roundNumber,
      seed: state.seed,
      dealer: state.dealer,
      players: state.players,
      drawPile: state.drawPile,
      totalDiscardsInRound: state.totalDiscardsInRound,
      isDraw: false,
      winner: winnerIdx,
      winners: coWinningActions.map((a) => a.player),
      paoPayer: !isSelfDraw && pending ? pending.fromPlayer : undefined,
      isSelfDraw,
      isDealerFirstTurn: state.isDealerFirstTurn,
      isDealerFirstDiscard: state.isDealerFirstDiscard,
      isHaiDi,
      winningCard,
      winningCombination: bestCombo,
    },
    state.config
  );

  for (let i = 0; i < 3; i++) {
    state.players[i].score += settlement.playerDeltas[i];
  }

  state.settlement = settlement;
  state.phase = 'round_over_hu';
  state.legalActionsByPlayer = { 0: [], 1: [], 2: [] };
  state.pendingResponses = { 0: null, 1: null, 2: null };

  appendLog(state, winnerIdx, 'hu', settlement.summary, winningCard);
}

/** 将无人响应的 pendingCard 归入来源者的弃牌区 */
export function commitPendingToDiscards(state: GameState): PlayerIndex {
  const pending = state.pendingCard;
  if (!pending) {
    return getNextPlayer(state.currentTurnPlayer);
  }
  state.players[pending.fromPlayer].discards.push(pending.card);
  state.pendingCard = null;
  return getNextPlayer(pending.fromPlayer);
}
