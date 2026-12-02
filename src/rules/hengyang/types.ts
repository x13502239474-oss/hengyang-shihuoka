export type PlayerIndex = 0 | 1 | 2;

export type CardSize = 'small' | 'big';
export type CardColor = 'red' | 'black';
export type CardRank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type SmallFaceCode =
  | 'S1' | 'S2' | 'S3' | 'S4' | 'S5'
  | 'S6' | 'S7' | 'S8' | 'S9' | 'S10';

export type BigFaceCode =
  | 'B1' | 'B2' | 'B3' | 'B4' | 'B5'
  | 'B6' | 'B7' | 'B8' | 'B9' | 'B10';

export type FaceCode = SmallFaceCode | BigFaceCode;

export interface Card {
  /** Unique physical card identity (e.g. "S1#0", "B10#3") */
  readonly cardId: string;
  readonly face: FaceCode;
  readonly size: CardSize;
  readonly rank: CardRank;
  readonly color: CardColor;
  /** Traditional Chinese glyph: 一..十 or 壹..拾 */
  readonly label: string;
  /** Copy index 0..3 among the 4 identical cards */
  readonly copyIndex: 0 | 1 | 2 | 3;
}

export type MeldType =
  | 'kan'      // 起手坎 (3 identical)
  | 'xiao'     // 笑/偎 (2 in hand + 1 self-drawn)
  | 'peng'     // 碰 (2 in hand + 1 public)
  | 'pao'      // 跑 (4 identical from peng/kan + drawn card)
  | 'qing'     // 倾/提 (4 identical from xiao/initial4 + self-drawn)
  | 'qia'      // 恰/吃 (3 cards: sequence / 2-7-10 / 大小三搭)
  | 'shunzi'   // 手牌暗顺 (for hu evaluation)
  | 'erqishi'  // 手牌暗二七十 (for hu evaluation)
  | 'sandan'   // 手牌暗大小三搭 (for hu evaluation)
  | 'duizi';   // 对子/将牌 (2 identical cards)

export type QiaSubType = 'sequence' | 'erqishi' | 'sandan';

export type MeldSource =
  | 'initial_hand'
  | 'self_draw'
  | 'other_draw'
  | 'other_discard'
  | 'upgrade_from_peng'
  | 'upgrade_from_xiao'
  | 'upgrade_from_kan'
  | 'hand_eval';

export interface Meld {
  readonly meldId: string;
  readonly type: MeldType;
  readonly cards: readonly Card[];
  readonly source: MeldSource;
  readonly sourceCardId?: string;
  readonly sourcePlayer?: PlayerIndex;
  /** True for kan, xiao, pao, qing, qia, peng (cannot be arbitrarily split in hand) */
  readonly locked: boolean;
  /** Number of face-down cards in this meld (xiao: 2, qing: 3, kan: 3 hidden to others) */
  readonly faceDownCount: number;
  readonly formedAtTurn: number;
  /** Links pao -> original peng/kan, or qing -> original xiao */
  readonly originMeldId?: string;
  readonly subType?: QiaSubType;
}

export type AIStyle = 'steady' | 'aggressive';
export type AIDifficulty = 'novice' | 'easy' | 'normal' | 'hard' | 'master';

export interface PlayerState {
  readonly id: PlayerIndex;
  readonly name: string;
  readonly isHuman: boolean;
  readonly aiStyle?: AIStyle;
  /** Loose cards in hand (excluding locked melds) */
  hand: Card[];
  /** Formed melds: kan, xiao, peng, pao, qing, qia */
  melds: Meld[];
  /** Discarded cards by this player */
  discards: Card[];
  /** 臭牌：曾跳过碰的牌面 */
  chouPaiPeng: FaceCode[];
  /** 臭牌：曾跳过恰的牌面 */
  chouPaiQia: FaceCode[];
  /** 过张子：曾打出或跳过胡的牌面 */
  guoZhangHu: FaceCode[];
  /** 是否执行过改变手牌结构的吃/碰/打牌动作（地到底判定） */
  hasChangedHandStructure: boolean;
  /** 是否有起手倾（4张同牌起手倾） */
  hasInitialQing: boolean;
  /** 本局是否执行过至少一次出牌 */
  discardCount: number;
  /** 本局跑/倾总次数（重跑不打牌判定） */
  paoQingCount: number;
  /** 累计总分 */
  score: number;
}

export type ActionType =
  | 'hu'
  | 'qing'
  | 'pao'
  | 'xiao'
  | 'peng'
  | 'qia'
  | 'discard'
  | 'pass';

export interface QiaCombination {
  /** The 2 hand cards that pair with the target card */
  handCards: Card[];
  subType: QiaSubType;
  /** 比牌（下火）：if player still holds identical face(s) in hand, required companion melds */
  biMelds: {
    cards: Card[];
    subType: QiaSubType;
  }[];
}

export interface LegalAction {
  readonly player: PlayerIndex;
  readonly type: ActionType;
  readonly mandatory: boolean;
  readonly cardId?: string;
  readonly targetCard?: Card;
  readonly qiaOptions?: QiaCombination[];
  readonly huPreview?: WinningCombination;
}

export interface PlayerAction {
  readonly player: PlayerIndex;
  readonly type: ActionType;
  readonly cardId?: string;
  readonly qiaChoiceIndex?: number;
  readonly qiaCombo?: QiaCombination;
}

export type MingTangKey =
  | 'dian_hu'     // 点胡 (1张红字)
  | 'hong_hu_10'  // 红胡 (10张红字)
  | 'hong_hu_13'  // 大红胡 (13张及以上红字)
  | 'hei_hu'      // 黑胡 (0张红字)
  | 'zi_mo'       // 自摸
  | 'tian_hu'     // 天胡
  | 'di_hu'       // 地胡
  | 'di_dao_di'   // 地到底
  | 'hai_di_hu'   // 海底胡
  | 'bie_jiao_hu'; // 别脚胡

export interface MingTangItem {
  readonly key: MingTangKey;
  readonly name: string;
  readonly multiplier: number;
  readonly mode: 'multiply' | 'fan';
  readonly description: string;
}

export interface WinningCombination {
  readonly melds: Meld[];
  readonly pair?: [Card, Card];
  readonly totalHuXi: number;
  readonly baseTun: number;
  readonly redCardCount: number;
  readonly winningCard?: Card;
}

export interface XingInfo {
  readonly mode: 'fan_xing' | 'sui_xing' | 'none';
  readonly revealedCard?: Card;
  readonly xingFace?: FaceCode;
  readonly matchedCount: number;
  readonly bonusTun: number;
  readonly isHaiDiSpecial: boolean;
  readonly description: string;
}

export interface RoundSettlement {
  readonly roundNumber: number;
  readonly seed: string;
  readonly isDraw: boolean;
  readonly winner?: PlayerIndex;
  readonly winners?: PlayerIndex[];
  readonly paoPayer?: PlayerIndex; // 点炮者 (放炮时)
  readonly isSelfDraw: boolean;
  readonly isHaiDi: boolean;
  readonly huXi: number;
  readonly baseTun: number;
  readonly xingInfo?: XingInfo;
  readonly totalTun: number;
  readonly mingTang: MingTangItem[];
  readonly totalMultiplier: number;
  readonly winningCombination?: WinningCombination;
  readonly playerDeltas: [number, number, number];
  readonly nextDealer: PlayerIndex;
  readonly summary: string;
}

export type GamePhase =
  | 'init'
  | 'dealt'
  | 'dealer_initial_check'  // 庄家起手倾/天胡检查
  | 'await_discard'         // 等待当前玩家出牌
  | 'await_discard_response'// 出牌后等待其他玩家响应（胡/碰/恰）
  | 'draw_card'             // 从牌墩摸牌
  | 'await_draw_response'   // 摸牌示众后等待玩家响应（胡/倾/跑/笑/碰/恰）
  | 'round_over_hu'         // 胡牌结算
  | 'round_over_draw';      // 流局结算

export type PendingCardSource = 'dealer_shown' | 'self_draw' | 'discard';

export interface PendingCardContext {
  readonly card: Card;
  readonly fromPlayer: PlayerIndex;
  readonly source: PendingCardSource;
  readonly isLastDeckCard: boolean;
}

export interface GameLogEntry {
  readonly turn: number;
  readonly phase: GamePhase;
  readonly player: PlayerIndex;
  readonly action: ActionType | 'deal' | 'draw' | 'dealer_show' | 'initial_kan' | 'initial_qing' | 'round_end';
  readonly cardFace?: FaceCode;
  readonly cardId?: string;
  readonly detail: string;
  readonly deckRemaining: number;
}
