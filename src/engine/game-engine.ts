import {
  DEFAULT_HENGYANG_CONFIG,
  calculateRoundSettlement,
  cloneRuleConfig,
  dealThreePlayers,
  extractInitialLockedMelds,
  findBestWinningCombination,
  formatCardLabel,
  generateRandomSeed,
  getLegalDiscardCards,
  getLegalResponseActionsForPlayer,
  getNextPlayer,
  resetMeldIdCounter,
  resolveHighestPriorityAction,
  sortCards,
  validatePlayerAction,
  type HengyangRuleConfig,
  type LegalAction,
  type PlayerAction,
  type PlayerIndex,
  type PlayerState,
} from '../rules/hengyang';
import {
  appendLog,
  applyDiscardAction,
  applyHuAction,
  applyPaoAction,
  applyPengAction,
  applyQiaAction,
  applyQingAction,
  applyXiaoAction,
  commitPendingToDiscards,
  recordPassPenalties,
} from './action-resolver';
import {
  buildPublicViewForPlayer,
  cloneGameState,
  createInitialPlayerState,
  type GameState,
  type PlayerPublicGameView,
} from './game-state';

export interface StartRoundOptions {
  roundNumber?: number;
  dealer?: PlayerIndex;
  seed?: string;
  config?: Partial<HengyangRuleConfig>;
  previousScores?: [number, number, number];
  playerNames?: [string, string, string];
  practiceMode?: boolean;
}

/**
 * 衡阳十胡卡三人制核心游戏引擎（完全独立于 UI）：
 * - 管理 16 态流转、动作合法性校验、优先级仲裁、流局与结算。
 * - 真人玩家与两个 AI 均通过 submitAction() 提交动作。
 */
export class HengyangGameEngine {
  private state: GameState;
  private undoStack: GameState[] = [];

  constructor(options: StartRoundOptions = {}) {
    this.state = this.buildNewRoundState(options);
  }

  private buildNewRoundState(options: StartRoundOptions): GameState {
    resetMeldIdCounter();
    const config = cloneRuleConfig(options.config);
    const dealer: PlayerIndex = options.dealer ?? 0;
    const roundNumber = options.roundNumber ?? 1;
    const seed = options.seed ?? generateRandomSeed();
    const scores = options.previousScores ?? [0, 0, 0];
    const names = options.playerNames ?? ['你', '稳健AI · 岳麓', '进攻AI · 衡山'];

    const deal = dealThreePlayers(dealer, seed);

    const players: [PlayerState, PlayerState, PlayerState] = [
      createInitialPlayerState(0, names[0], true, scores[0]),
      createInitialPlayerState(1, names[1], false, scores[1], 'steady'),
      createInitialPlayerState(2, names[2], false, scores[2], 'aggressive'),
    ];

    const state: GameState = {
      roundNumber,
      seed,
      config,
      practiceMode: Boolean(options.practiceMode),
      dealer,
      currentTurnPlayer: dealer,
      phase: 'dealt',
      players,
      drawPile: [...deal.drawPile],
      dealerShownCard: deal.dealerShownCard,
      pendingCard: null,
      pendingResponses: { 0: null, 1: null, 2: null },
      legalActionsByPlayer: { 0: [], 1: [], 2: [] },
      turnCount: 0,
      totalDiscardsInRound: 0,
      isDealerFirstTurn: true,
      isDealerFirstDiscard: false,
      settlement: null,
      logs: [],
      actionHistory: [],
      initialDeal: {
        seed,
        dealer,
        hands: [[...deal.hands[0]], [...deal.hands[1]], [...deal.hands[2]]],
        dealerShownCard: deal.dealerShownCard,
        drawPile: [...deal.drawPile],
      },
    };

    appendLog(
      state,
      dealer,
      'deal',
      `第 ${roundNumber} 局发牌完成（庄家：${players[dealer].name}，示众牌：${formatCardLabel(deal.dealerShownCard.face)}）`,
      deal.dealerShownCard
    );

    // 提取三名玩家的起手坎（3张）和起手倾（4张）
    for (let i = 0; i < 3; i++) {
      const pIdx = i as PlayerIndex;
      const extracted = extractInitialLockedMelds(deal.hands[pIdx], pIdx);
      players[pIdx].hand = extracted.remainingHand;
      players[pIdx].melds.push(...extracted.initialKans, ...extracted.initialQings);
      players[pIdx].paoQingCount = extracted.initialQings.length;
      players[pIdx].hasInitialQing = extracted.initialQings.length > 0;

      for (const kan of extracted.initialKans) {
        appendLog(
          state,
          pIdx,
          'initial_kan',
          `${players[pIdx].name} 起手坎 ${formatCardLabel(kan.cards[0].face)}`,
          kan.cards[0]
        );
      }
      for (const qing of extracted.initialQings) {
        appendLog(
          state,
          pIdx,
          'initial_qing',
          `${players[pIdx].name} 起手倾 ${formatCardLabel(qing.cards[0].face)}`,
          qing.cards[0]
        );
      }

      // 若闲家起手双倾及以上，按 20 + (k-1) 手牌守恒规则从牌墩补牌保持胡牌结构一致
      if (pIdx !== dealer && players[pIdx].paoQingCount >= 2) {
        const needExtra = players[pIdx].paoQingCount - 1;
        for (let e = 0; e < needExtra && state.drawPile.length > 0; e++) {
          const card = state.drawPile.shift()!;
          players[pIdx].hand = sortCards([...players[pIdx].hand, card]);
        }
      }
    }

    // 庄家天胡检查
    const dealerPlayer = players[dealer];
    const tianHuCombo = findBestWinningCombination(dealerPlayer, config);
    if (tianHuCombo) {
      state.phase = 'dealer_initial_check';
      state.legalActionsByPlayer = { 0: [], 1: [], 2: [] };
      state.legalActionsByPlayer[dealer] = [
        {
          player: dealer,
          type: 'hu',
          mandatory: false,
          huPreview: tianHuCombo,
        },
        {
          player: dealer,
          type: 'pass',
          mandatory: false,
        },
      ];
      return state;
    }

    // 若无天胡：如果庄家起手双倾及以上（重倾不打牌），直接轮到下家摸牌；否则庄家出牌
    if (dealerPlayer.paoQingCount >= 2) {
      state.isDealerFirstTurn = false;
      state.currentTurnPlayer = getNextPlayer(dealer);
      state.phase = 'draw_card';
      this.executeDrawStep(state);
    } else {
      this.enterAwaitDiscard(state, dealer);
    }

    return state;
  }

  public getState(): GameState {
    return this.state;
  }

  public getPublicView(player: PlayerIndex): PlayerPublicGameView {
    return buildPublicViewForPlayer(this.state, player);
  }

  public getLegalActions(player: PlayerIndex): LegalAction[] {
    return [...this.state.legalActionsByPlayer[player]];
  }

  public getActiveResponders(): PlayerIndex[] {
    const responders: PlayerIndex[] = [];
    for (const p of [0, 1, 2] as PlayerIndex[]) {
      if (
        this.state.legalActionsByPlayer[p].length > 0 &&
        this.state.pendingResponses[p] === null
      ) {
        responders.push(p);
      }
    }
    return responders;
  }

  public isGameOver(): boolean {
    return (
      this.state.phase === 'round_over_hu' ||
      this.state.phase === 'round_over_draw'
    );
  }

  public canUndo(): boolean {
    return this.state.practiceMode && this.undoStack.length > 0 && !this.isGameOver();
  }

  public undo(): boolean {
    if (!this.canUndo()) return false;
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.state = prev;
    return true;
  }

  public restoreState(saved: GameState): void {
    this.state = cloneGameState(saved);
    this.undoStack = [];
  }

  public startNextRound(overrides?: Partial<StartRoundOptions>): GameState {
    const nextDealer =
      this.state.settlement?.nextDealer ?? getNextPlayer(this.state.dealer);
    const prevScores: [number, number, number] = [
      this.state.players[0].score,
      this.state.players[1].score,
      this.state.players[2].score,
    ];
    this.undoStack = [];
    this.state = this.buildNewRoundState({
      roundNumber: this.state.roundNumber + 1,
      dealer: overrides?.dealer ?? nextDealer,
      seed: overrides?.seed,
      config: overrides?.config ?? this.state.config,
      previousScores: overrides?.previousScores ?? prevScores,
      playerNames: [
        this.state.players[0].name,
        this.state.players[1].name,
        this.state.players[2].name,
      ],
      practiceMode: overrides?.practiceMode ?? this.state.practiceMode,
    });
    return this.state;
  }

  /**
   * 重新开始当前局：保留当前局数、庄家与累计积分，作废本局并重新洗牌发牌。
   */
  public restartCurrentRound(overrides?: Partial<StartRoundOptions>): GameState {
    const prevScores: [number, number, number] = [
      this.state.players[0].score,
      this.state.players[1].score,
      this.state.players[2].score,
    ];
    this.undoStack = [];
    this.state = this.buildNewRoundState({
      roundNumber: this.state.roundNumber,
      dealer: overrides?.dealer ?? this.state.dealer,
      seed: overrides?.seed,
      config: overrides?.config ?? this.state.config,
      previousScores: overrides?.previousScores ?? prevScores,
      playerNames: [
        this.state.players[0].name,
        this.state.players[1].name,
        this.state.players[2].name,
      ],
      practiceMode: overrides?.practiceMode ?? this.state.practiceMode,
    });
    return this.state;
  }

  /**
   * 统一动作提交入口：所有真人与 AI 动作必须通过此方法进入状态机。
   */
  public submitAction(action: PlayerAction): { ok: boolean; error?: string } {
    if (this.isGameOver()) {
      return { ok: false, error: '本局已结束' };
    }

    const s = this.state;

    // 练习模式下，在真人提交动作前保存快照供悔棋
    if (s.practiceMode && s.players[action.player].isHuman) {
      this.undoStack.push(cloneGameState(s));
      if (this.undoStack.length > 20) this.undoStack.shift();
    }

    // 1. 庄家天胡检查阶段
    if (s.phase === 'dealer_initial_check') {
      const legal = s.legalActionsByPlayer[action.player];
      const check = validatePlayerAction(action, legal);
      if (!check.valid) return { ok: false, error: check.reason };

      this.recordStep(action);
      if (action.type === 'hu') {
        applyHuAction(s, action, null, [action]);
        return { ok: true };
      }
      // 放弃天胡 -> 庄家正常出牌（或重倾不打牌）
      if (s.players[s.dealer].paoQingCount >= 2) {
        s.isDealerFirstTurn = false;
        s.currentTurnPlayer = getNextPlayer(s.dealer);
        s.phase = 'draw_card';
        this.executeDrawStep(s);
      } else {
        this.enterAwaitDiscard(s, s.dealer);
      }
      return { ok: true };
    }

    // 2. 等待当前玩家出牌阶段
    if (s.phase === 'await_discard') {
      if (action.player !== s.currentTurnPlayer) {
        return { ok: false, error: `当前轮到玩家 ${s.currentTurnPlayer} 出牌` };
      }
      const discardable = getLegalDiscardCards(s.players[action.player]);
      const check = validatePlayerAction(action, s.legalActionsByPlayer[action.player], discardable);
      if (!check.valid) return { ok: false, error: check.reason };

      this.recordStep(action);
      const discardedCard = applyDiscardAction(s, action.player, action.cardId!);
      s.turnCount += 1;

      s.pendingCard = {
        card: discardedCard,
        fromPlayer: action.player,
        source: 'discard',
        isLastDeckCard: false,
      };
      this.enterResponsePhase(s, 'await_discard_response');
      return { ok: true };
    }

    // 3. 出牌后 / 摸牌后响应阶段
    if (s.phase === 'await_discard_response' || s.phase === 'await_draw_response') {
      const legal = s.legalActionsByPlayer[action.player];
      if (legal.length === 0) {
        return { ok: false, error: `玩家 ${action.player} 当前无响应权限` };
      }
      if (s.pendingResponses[action.player] !== null) {
        return { ok: false, error: `玩家 ${action.player} 已提交本轮响应` };
      }
      const check = validatePlayerAction(action, legal);
      if (!check.valid) return { ok: false, error: check.reason };

      this.recordStep(action);
      s.pendingResponses[action.player] = action;

      // 若所有有合法动作的玩家都已提交响应，则立即按优先级仲裁
      const stillWaiting = this.getActiveResponders();
      if (stillWaiting.length === 0) {
        this.resolvePendingResponses(s);
      }
      return { ok: true };
    }

    return { ok: false, error: `未知状态: ${s.phase}` };
  }

  private recordStep(action: PlayerAction): void {
    this.state.actionHistory.push({
      stepIndex: this.state.actionHistory.length,
      turn: this.state.turnCount,
      phase: this.state.phase,
      action,
      timestamp: Date.now(),
    });
  }

  private enterAwaitDiscard(state: GameState, playerIdx: PlayerIndex): void {
    const player = state.players[playerIdx];
    // 兜底保护：若玩家已无散牌可打（极少见全锁定情况），直接推进到下家摸牌避免死锁
    if (player.hand.length === 0) {
      state.currentTurnPlayer = getNextPlayer(playerIdx);
      state.phase = 'draw_card';
      this.executeDrawStep(state);
      return;
    }

    state.phase = 'await_discard';
    state.currentTurnPlayer = playerIdx;
    state.pendingResponses = { 0: null, 1: null, 2: null };
    state.legalActionsByPlayer = { 0: [], 1: [], 2: [] };
    state.legalActionsByPlayer[playerIdx] = [
      {
        player: playerIdx,
        type: 'discard',
        mandatory: true,
      },
    ];
  }

  private enterResponsePhase(
    state: GameState,
    phase: 'await_discard_response' | 'await_draw_response'
  ): void {
    const pending = state.pendingCard;
    if (!pending) {
      throw new Error('进入响应阶段时缺少 pendingCard');
    }

    state.phase = phase;
    state.pendingResponses = { 0: null, 1: null, 2: null };
    state.legalActionsByPlayer = { 0: [], 1: [], 2: [] };

    let anyResponder = false;
    for (const pIdx of [0, 1, 2] as PlayerIndex[]) {
      const actions = getLegalResponseActionsForPlayer(
        state.players[pIdx],
        pending,
        state.config
      );
      state.legalActionsByPlayer[pIdx] = actions;
      if (actions.length > 0) {
        anyResponder = true;
      }
    }

    // 没有任何人可响应 -> 直接归入弃牌区并轮到下家摸牌
    if (!anyResponder) {
      const nextDrawer = commitPendingToDiscards(state);
      state.currentTurnPlayer = nextDrawer;
      state.phase = 'draw_card';
      this.executeDrawStep(state);
    }
  }

  private resolvePendingResponses(state: GameState): void {
    const pending = state.pendingCard;
    if (!pending) return;

    const submitted: PlayerAction[] = [];
    for (const pIdx of [0, 1, 2] as PlayerIndex[]) {
      const act = state.pendingResponses[pIdx];
      if (act) {
        submitted.push(act);
        if (act.type === 'pass') {
          recordPassPenalties(state, pIdx, pending, state.legalActionsByPlayer[pIdx]);
        }
      }
    }

    const { winningAction, coWinningHuActions } = resolveHighestPriorityAction(
      submitted,
      pending.fromPlayer,
      state.config
    );

    if (!winningAction) {
      // 全部选择过 -> 牌入弃牌区，下家摸牌
      const nextDrawer = commitPendingToDiscards(state);
      state.currentTurnPlayer = nextDrawer;
      state.phase = 'draw_card';
      this.executeDrawStep(state);
      return;
    }

    // 只要不是胡牌，先清空 pendingCard 引用，再执行对应动作
    if (winningAction.type === 'hu') {
      applyHuAction(state, winningAction, pending, coWinningHuActions);
      return;
    }

    const actor = winningAction.player;
    state.turnCount += 1;
    state.isDealerFirstDiscard = false;

    if (winningAction.type === 'qing') {
      state.pendingCard = null;
      const { mustDiscard } = applyQingAction(state, actor, pending);
      if (mustDiscard) {
        this.enterAwaitDiscard(state, actor);
      } else {
        state.currentTurnPlayer = getNextPlayer(actor);
        state.phase = 'draw_card';
        this.executeDrawStep(state);
      }
      return;
    }

    if (winningAction.type === 'pao') {
      state.pendingCard = null;
      const { mustDiscard } = applyPaoAction(state, actor, pending);
      if (mustDiscard) {
        this.enterAwaitDiscard(state, actor);
      } else {
        state.currentTurnPlayer = getNextPlayer(actor);
        state.phase = 'draw_card';
        this.executeDrawStep(state);
      }
      return;
    }

    if (winningAction.type === 'xiao') {
      state.pendingCard = null;
      applyXiaoAction(state, actor, pending);
      this.enterAwaitDiscard(state, actor);
      return;
    }

    if (winningAction.type === 'peng') {
      state.pendingCard = null;
      applyPengAction(state, actor, pending);
      this.enterAwaitDiscard(state, actor);
      return;
    }

    if (winningAction.type === 'qia') {
      const legalQia = state.legalActionsByPlayer[actor].find((a) => a.type === 'qia');
      const chosenCombo =
        winningAction.qiaCombo ??
        legalQia?.qiaOptions?.[winningAction.qiaChoiceIndex ?? 0];
      if (!chosenCombo) {
        throw new Error('恰牌失败：未找到对应组合');
      }
      state.pendingCard = null;
      applyQiaAction(state, actor, pending, chosenCombo);
      this.enterAwaitDiscard(state, actor);
      return;
    }
  }

  private executeDrawStep(state: GameState): void {
    // 牌墩耗尽 -> 流局结算
    if (state.drawPile.length === 0) {
      const settlement = calculateRoundSettlement(
        {
          roundNumber: state.roundNumber,
          seed: state.seed,
          dealer: state.dealer,
          players: state.players,
          drawPile: [],
          totalDiscardsInRound: state.totalDiscardsInRound,
          isDraw: true,
        },
        state.config
      );
      state.settlement = settlement;
      state.phase = 'round_over_draw';
      state.legalActionsByPlayer = { 0: [], 1: [], 2: [] };
      state.pendingResponses = { 0: null, 1: null, 2: null };
      appendLog(state, state.currentTurnPlayer, 'round_end', settlement.summary);
      return;
    }

    const drawnCard = state.drawPile.shift()!;
    const isLastDeckCard = state.drawPile.length === 0;
    const drawer = state.currentTurnPlayer;
    state.turnCount += 1;
    state.isDealerFirstDiscard = false;

    appendLog(
      state,
      drawer,
      'draw',
      `${state.players[drawer].name} 摸牌 ${formatCardLabel(drawnCard.face)}${isLastDeckCard ? '（海底牌）' : ''}`,
      drawnCard
    );

    state.pendingCard = {
      card: drawnCard,
      fromPlayer: drawer,
      source: 'self_draw',
      isLastDeckCard,
    };

    this.enterResponsePhase(state, 'await_draw_response');
  }
}

export function createDefaultEngine(options?: StartRoundOptions): HengyangGameEngine {
  return new HengyangGameEngine({
    config: DEFAULT_HENGYANG_CONFIG,
    ...options,
  });
}
