import { ALL_FACES, createCard } from './card';
import type { Card, PlayerIndex } from './types';

export const TOTAL_CARDS = 80;
export const DEALER_INITIAL_COUNT = 21;
export const NON_DEALER_INITIAL_COUNT = 20;
export const INITIAL_DECK_REMAINING = 19;

/**
 * Deterministic PRNG (Mulberry32 seeded from string hash via FNV-1a)
 * Enables exact replay and reproducible stress tests by seed.
 */
function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seed: string): () => number {
  let a = hashSeed(seed) || 0x9e3779b9;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateRandomSeed(): string {
  const now = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `hy-${now}-${rand}`;
}

/** 创建标准 80 张衡阳十胡卡牌库（小字40张 + 大字40张，每种4张） */
export function createFullDeck(): Card[] {
  const deck: Card[] = [];
  for (const face of ALL_FACES) {
    for (let copy = 0; copy < 4; copy++) {
      deck.push(createCard(face, copy as 0 | 1 | 2 | 3));
    }
  }
  return deck;
}

/** Fisher-Yates 洗牌，支持固定种子复现 */
export function shuffleDeck(cards: readonly Card[], seed: string): Card[] {
  const rng = createSeededRng(seed);
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

export interface ThreePlayerDealResult {
  readonly seed: string;
  readonly dealer: PlayerIndex;
  readonly shuffledDeck: Card[];
  readonly hands: [Card[], Card[], Card[]];
  /** 庄家第21张示众牌 */
  readonly dealerShownCard: Card;
  /** 剩余19张牌墩 */
  readonly drawPile: Card[];
}

/**
 * 衡阳十胡卡三人制发牌：
 * - 庄家 21 张（第21张单独标记为庄家示众牌）
 * - 闲家 A 20 张
 * - 闲家 B 20 张
 * - 牌墩 19 张
 * 总计 80 张，严禁重复或遗漏。
 */
export function dealThreePlayers(
  dealer: PlayerIndex,
  seed: string = generateRandomSeed()
): ThreePlayerDealResult {
  const full = createFullDeck();
  const shuffledDeck = shuffleDeck(full, seed);

  const hands: [Card[], Card[], Card[]] = [[], [], []];
  const order: PlayerIndex[] = [
    dealer,
    ((dealer + 1) % 3) as PlayerIndex,
    ((dealer + 2) % 3) as PlayerIndex,
  ];

  let cursor = 0;
  // 每人先发20张
  for (let i = 0; i < NON_DEALER_INITIAL_COUNT; i++) {
    for (const p of order) {
      hands[p].push(shuffledDeck[cursor++]);
    }
  }

  // 庄家发第21张示众牌
  const dealerShownCard = shuffledDeck[cursor++];
  hands[dealer].push(dealerShownCard);

  // 剩余19张为牌墩
  const drawPile = shuffledDeck.slice(cursor);

  // 运行时强校验
  if (
    hands[dealer].length !== DEALER_INITIAL_COUNT ||
    hands[order[1]].length !== NON_DEALER_INITIAL_COUNT ||
    hands[order[2]].length !== NON_DEALER_INITIAL_COUNT ||
    drawPile.length !== INITIAL_DECK_REMAINING
  ) {
    throw new Error('三人发牌数量校验失败');
  }

  return {
    seed,
    dealer,
    shuffledDeck,
    hands,
    dealerShownCard,
    drawPile,
  };
}
