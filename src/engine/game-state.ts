import {
  DEFAULT_HENGYANG_CONFIG,
  cloneRuleConfig,
  type Card,
  type FaceCode,
  type GameLogEntry,
  type GamePhase,
  type HengyangRuleConfig,
  type LegalAction,
  type Meld,
  type PendingCardContext,
  type PlayerAction,
  type PlayerIndex,
  type PlayerState,
  type RoundSettlement,
} from '../rules/hengyang';

export interface InitialDealSnapshot {
  readonly seed: string;
  readonly dealer: PlayerIndex;
  readonly hands: [Card[], Card[], Card[]];
  readonly dealerShownCard: Card;
  readonly drawPile: Card[];
}

export interface RecordedStep {
  readonly stepIndex: number;
  readonly turn: number;
  readonly phase: GamePhase;
  readonly action: PlayerAction;
  readonly timestamp: number;
}

export interface GameState {
  readonly roundNumber: number;
  readonly seed: string;
  readonly config: HengyangRuleConfig;
  readonly practiceMode: boolean;
  dealer: PlayerIndex;
  currentTurnPlayer: PlayerIndex;
  phase: GamePhase;
  players: [PlayerState, PlayerState, PlayerState];
  drawPile: Card[];
  dealerShownCard: Card;
  pendingCard: PendingCardContext | null;
  pendingResponses: Record<PlayerIndex, PlayerAction | null>;
  legalActionsByPlayer: Record<PlayerIndex, LegalAction[]>;
  turnCount: number;
  totalDiscardsInRound: number;
  isDealerFirstTurn: boolean;
  isDealerFirstDiscard: boolean;
  settlement: RoundSettlement | null;
  logs: GameLogEntry[];
  actionHistory: RecordedStep[];
  initialDeal: InitialDealSnapshot;
}

/**
 * 面向 AI 或对手视角的公开牌局视图：
 * 严禁包含其他玩家的隐藏手牌或暗坎/暗笑/暗倾的暗面细节！
 */
export interface PublicOpponentView {
  readonly id: PlayerIndex;
  readonly name: string;
  readonly isHuman: boolean;
  readonly handCount: number;
  readonly publicMelds: Meld[];
  readonly hiddenMeldCounts: {
    kan: number;
    xiao: number;
    qing: number;
  };
  readonly discards: readonly Card[];
  readonly paoQingCount: number;
  readonly score: number;
}

export interface PlayerPublicGameView {
  readonly viewer: PlayerIndex;
  readonly roundNumber: number;
  readonly dealer: PlayerIndex;
  readonly currentTurnPlayer: PlayerIndex;
  readonly phase: GamePhase;
  readonly self: PlayerState;
  readonly opponents: PublicOpponentView[];
  readonly deckRemaining: number;
  readonly dealerShownCard: Card;
  readonly pendingCard: PendingCardContext | null;
  readonly legalActions: LegalAction[];
  readonly config: HengyangRuleConfig;
  readonly visibleDiscards: readonly Card[];
}

export function createInitialPlayerState(
  id: PlayerIndex,
  name: string,
  isHuman: boolean,
  score = 0,
  aiStyle?: 'steady' | 'aggressive'
): PlayerState {
  return {
    id,
    name,
    isHuman,
    aiStyle,
    hand: [],
    melds: [],
    discards: [],
    chouPaiPeng: [],
    chouPaiQia: [],
    guoZhangHu: [],
    hasChangedHandStructure: false,
    hasInitialQing: false,
    discardCount: 0,
    paoQingCount: 0,
    score,
  };
}

export function cloneGameState(state: GameState): GameState {
  return {
    ...state,
    config: cloneRuleConfig(state.config),
    players: [
      clonePlayer(state.players[0]),
      clonePlayer(state.players[1]),
      clonePlayer(state.players[2]),
    ],
    drawPile: [...state.drawPile],
    pendingCard: state.pendingCard ? { ...state.pendingCard } : null,
    pendingResponses: { ...state.pendingResponses },
    legalActionsByPlayer: {
      0: [...state.legalActionsByPlayer[0]],
      1: [...state.legalActionsByPlayer[1]],
      2: [...state.legalActionsByPlayer[2]],
    },
    logs: [...state.logs],
    actionHistory: [...state.actionHistory],
  };
}

function clonePlayer(p: PlayerState): PlayerState {
  return {
    ...p,
    hand: [...p.hand],
    melds: p.melds.map((m) => ({ ...m, cards: [...m.cards] })),
    discards: [...p.discards],
    chouPaiPeng: [...p.chouPaiPeng],
    chouPaiQia: [...p.chouPaiQia],
    guoZhangHu: [...p.guoZhangHu],
  };
}

export function buildPublicViewForPlayer(
  state: GameState,
  viewer: PlayerIndex
): PlayerPublicGameView {
  const self = clonePlayer(state.players[viewer]);
  const opponents: PublicOpponentView[] = [];

  for (const p of state.players) {
    if (p.id === viewer) continue;
    const publicMelds = p.melds.filter(
      (m) => m.type === 'peng' || m.type === 'pao' || m.type === 'qia'
    );
    const kan = p.melds.filter((m) => m.type === 'kan').length;
    const xiao = p.melds.filter((m) => m.type === 'xiao').length;
    const qing = p.melds.filter((m) => m.type === 'qing').length;

    opponents.push({
      id: p.id,
      name: p.name,
      isHuman: p.isHuman,
      handCount: p.hand.length,
      publicMelds: publicMelds.map((m) => ({ ...m, cards: [...m.cards] })),
      hiddenMeldCounts: { kan, xiao, qing },
      discards: [...p.discards],
      paoQingCount: p.paoQingCount,
      score: p.score,
    });
  }

  const visibleDiscards = [
    ...state.players[0].discards,
    ...state.players[1].discards,
    ...state.players[2].discards,
  ];

  return {
    viewer,
    roundNumber: state.roundNumber,
    dealer: state.dealer,
    currentTurnPlayer: state.currentTurnPlayer,
    phase: state.phase,
    self,
    opponents,
    deckRemaining: state.drawPile.length,
    dealerShownCard: state.dealerShownCard,
    pendingCard: state.pendingCard ? { ...state.pendingCard } : null,
    legalActions: [...state.legalActionsByPlayer[viewer]],
    config: state.config ?? DEFAULT_HENGYANG_CONFIG,
    visibleDiscards,
  };
}

export function countAllCardsInState(state: GameState): {
  total: number;
  uniqueCount: number;
  duplicateIds: string[];
  faceCounts: Record<FaceCode, number>;
} {
  const all: Card[] = [
    ...state.drawPile,
    ...(state.pendingCard ? [state.pendingCard.card] : []),
  ];
  for (const p of state.players) {
    all.push(...p.hand, ...p.discards);
    for (const m of p.melds) {
      all.push(...m.cards);
    }
  }

  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const faceCounts = {} as Record<FaceCode, number>;

  for (const c of all) {
    if (seen.has(c.cardId)) {
      duplicateIds.push(c.cardId);
    }
    seen.add(c.cardId);
    faceCounts[c.face] = (faceCounts[c.face] ?? 0) + 1;
  }

  return {
    total: all.length,
    uniqueCount: seen.size,
    duplicateIds,
    faceCounts,
  };
}
