import { getOppositeSizeFace, makeFaceCode, sortCards } from './card';
import type {
  Card,
  CardRank,
  FaceCode,
  Meld,
  MeldSource,
  MeldType,
  PlayerIndex,
  QiaCombination,
  QiaSubType,
} from './types';

let meldSeqCounter = 0;

export function createMeldId(prefix: MeldType): string {
  meldSeqCounter += 1;
  return `${prefix}_${meldSeqCounter}`;
}

export function resetMeldIdCounter(): void {
  meldSeqCounter = 0;
}

/** 校验三张牌是否为同大小连续顺子（不能大小混搭） */
export function isValidSequence(cards: readonly Card[]): boolean {
  if (cards.length !== 3) return false;
  const size = cards[0].size;
  if (!cards.every((c) => c.size === size)) return false;
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
  return ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1;
}

/** 校验三张牌是否为同大小二七十（小二七十 或 大贰柒拾） */
export function isValidErQiShi(cards: readonly Card[]): boolean {
  if (cards.length !== 3) return false;
  const size = cards[0].size;
  if (!cards.every((c) => c.size === size)) return false;
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
  return ranks[0] === 2 && ranks[1] === 7 && ranks[2] === 10;
}

/** 校验三张牌是否为同大小一二三（小一二三 或 大壹贰叁） */
export function isValidOneTwoThree(cards: readonly Card[]): boolean {
  if (cards.length !== 3) return false;
  const size = cards[0].size;
  if (!cards.every((c) => c.size === size)) return false;
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
  return ranks[0] === 1 && ranks[1] === 2 && ranks[2] === 3;
}

/** 校验三张牌是否为大小三搭（两张大字+一张同点数小字，或两张小字+一张同点数大字） */
export function isValidSanDan(cards: readonly Card[]): boolean {
  if (cards.length !== 3) return false;
  const rank = cards[0].rank;
  if (!cards.every((c) => c.rank === rank)) return false;
  const bigCount = cards.filter((c) => c.size === 'big').length;
  const smallCount = 3 - bigCount;
  return (bigCount === 2 && smallCount === 1) || (smallCount === 2 && bigCount === 1);
}

/** 校验三张牌是否为合法恰牌组合，返回组合子类型或 null */
export function classifyThreeCardCombo(cards: readonly Card[]): QiaSubType | null {
  if (cards.length !== 3) return null;
  if (isValidErQiShi(cards)) return 'erqishi';
  if (isValidSequence(cards)) return 'sequence';
  if (isValidSanDan(cards)) return 'sandan';
  return null;
}

/** 校验 N 张牌是否牌面完全相同 */
export function isAllSameFace(cards: readonly Card[], expectedCount: number): boolean {
  if (cards.length !== expectedCount) return false;
  const face = cards[0].face;
  return cards.every((c) => c.face === face);
}

/** 校验合法牌组 */
export function isValidMeld(type: MeldType, cards: readonly Card[]): boolean {
  switch (type) {
    case 'duizi':
      return isAllSameFace(cards, 2);
    case 'peng':
    case 'kan':
    case 'xiao':
      return isAllSameFace(cards, 3);
    case 'pao':
    case 'qing':
      return isAllSameFace(cards, 4);
    case 'shunzi':
      return isValidSequence(cards);
    case 'erqishi':
      return isValidErQiShi(cards);
    case 'sandan':
      return isValidSanDan(cards);
    case 'qia':
      return classifyThreeCardCombo(cards) !== null;
    default:
      return false;
  }
}

export function createMeld(params: {
  type: MeldType;
  cards: readonly Card[];
  source: MeldSource;
  sourceCardId?: string;
  sourcePlayer?: PlayerIndex;
  formedAtTurn: number;
  originMeldId?: string;
  subType?: QiaSubType;
}): Meld {
  if (!isValidMeld(params.type, params.cards)) {
    throw new Error(`非法牌组: type=${params.type}, cards=${params.cards.map((c) => c.face).join(',')}`);
  }

  let faceDownCount = 0;
  if (params.type === 'kan') faceDownCount = 3;
  else if (params.type === 'xiao') faceDownCount = 2;
  else if (params.type === 'qing') faceDownCount = 3;

  const locked =
    params.type === 'kan' ||
    params.type === 'xiao' ||
    params.type === 'peng' ||
    params.type === 'pao' ||
    params.type === 'qing' ||
    params.type === 'qia';

  return {
    meldId: createMeldId(params.type),
    type: params.type,
    cards: sortCards(params.cards),
    source: params.source,
    sourceCardId: params.sourceCardId,
    sourcePlayer: params.sourcePlayer,
    locked,
    faceDownCount,
    formedAtTurn: params.formedAtTurn,
    originMeldId: params.originMeldId,
    subType: params.subType ?? (params.type === 'qia' ? classifyThreeCardCombo(params.cards) ?? undefined : undefined),
  };
}

/**
 * 开局理牌：从起手牌中提取不可拆分的起手坎（3张相同）和起手倾（4张相同）。
 * 注意：庄家第21张示众牌不直接合并为起手坎，但在起手4张时可识别为起手倾。
 */
export function extractInitialLockedMelds(
  dealtCards: readonly Card[],
  player: PlayerIndex
): { remainingHand: Card[]; initialKans: Meld[]; initialQings: Meld[] } {
  const byFace = new Map<FaceCode, Card[]>();
  for (const c of dealtCards) {
    const list = byFace.get(c.face) ?? [];
    list.push(c);
    byFace.set(c.face, list);
  }

  const remainingHand: Card[] = [];
  const initialKans: Meld[] = [];
  const initialQings: Meld[] = [];

  for (const [, cards] of byFace.entries()) {
    if (cards.length === 4) {
      initialQings.push(
        createMeld({
          type: 'qing',
          cards,
          source: 'initial_hand',
          sourcePlayer: player,
          formedAtTurn: 0,
        })
      );
    } else if (cards.length === 3) {
      initialKans.push(
        createMeld({
          type: 'kan',
          cards,
          source: 'initial_hand',
          sourcePlayer: player,
          formedAtTurn: 0,
        })
      );
    } else {
      remainingHand.push(...cards);
    }
  }

  return {
    remainingHand: sortCards(remainingHand),
    initialKans,
    initialQings,
  };
}

/** 找出给定手牌中与 targetCard 组成单个 3 张恰牌的所有 2 张手牌方案 */
function findSingleQiaPairs(
  hand: readonly Card[],
  targetCard: Card
): { handCards: [Card, Card]; subType: QiaSubType }[] {
  const results: { handCards: [Card, Card]; subType: QiaSubType }[] = [];
  const seenKeys = new Set<string>();

  const findCardByFace = (face: FaceCode, excludeIds: Set<string>): Card | undefined =>
    hand.find((c) => c.face === face && !excludeIds.has(c.cardId));

  const tryAdd = (faceA: FaceCode, faceB: FaceCode, subType: QiaSubType) => {
    const exclude = new Set<string>();
    const cardA = findCardByFace(faceA, exclude);
    if (!cardA) return;
    exclude.add(cardA.cardId);
    const cardB = findCardByFace(faceB, exclude);
    if (!cardB) return;

    const sortedFaces = [cardA.face, cardB.face].sort().join('+');
    const key = `${subType}:${sortedFaces}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    if (classifyThreeCardCombo([targetCard, cardA, cardB]) === subType) {
      results.push({ handCards: [cardA, cardB], subType });
    }
  };

  const { size, rank } = targetCard;

  // 1. 同大小顺子
  if (rank >= 3) {
    tryAdd(makeFaceCode(size, (rank - 2) as CardRank), makeFaceCode(size, (rank - 1) as CardRank), 'sequence');
  }
  if (rank >= 2 && rank <= 9) {
    tryAdd(makeFaceCode(size, (rank - 1) as CardRank), makeFaceCode(size, (rank + 1) as CardRank), 'sequence');
  }
  if (rank <= 8) {
    tryAdd(makeFaceCode(size, (rank + 1) as CardRank), makeFaceCode(size, (rank + 2) as CardRank), 'sequence');
  }

  // 2. 同大小二七十
  if (rank === 2) {
    tryAdd(makeFaceCode(size, 7), makeFaceCode(size, 10), 'erqishi');
  } else if (rank === 7) {
    tryAdd(makeFaceCode(size, 2), makeFaceCode(size, 10), 'erqishi');
  } else if (rank === 10) {
    tryAdd(makeFaceCode(size, 2), makeFaceCode(size, 7), 'erqishi');
  }

  // 3. 大小三搭：
  // 情况 a: targetCard + 1张同面 + 1张异大小同点数
  const oppFace = getOppositeSizeFace(targetCard.face);
  tryAdd(targetCard.face, oppFace, 'sandan');
  // 情况 b: targetCard + 2张异大小同点数
  tryAdd(oppFace, oppFace, 'sandan');

  return results;
}

/**
 * 递归查找比牌（下火）组合：
 * 当玩家恰 targetCard 后，若手中仍有与 targetCard 同牌面的牌，
 * 必须把剩余同牌面逐一与剩余手牌组成合法三张组合。
 */
function findBiPaiSolutions(
  remainingHand: readonly Card[],
  targetFace: FaceCode
): { cards: Card[]; subType: QiaSubType }[][] {
  const sameCard = remainingHand.find((c) => c.face === targetFace);
  if (!sameCard) {
    return [[]]; // 手中已无同牌面，无需继续比牌
  }

  const handWithoutSame = remainingHand.filter((c) => c.cardId !== sameCard.cardId);
  const pairs = findSingleQiaPairs(handWithoutSame, sameCard);
  if (pairs.length === 0) {
    return []; // 无法比牌，原恰牌方案不合法
  }

  const solutions: { cards: Card[]; subType: QiaSubType }[][] = [];
  const seenSig = new Set<string>();

  for (const pair of pairs) {
    const usedIds = new Set<string>([
      sameCard.cardId,
      pair.handCards[0].cardId,
      pair.handCards[1].cardId,
    ]);
    const nextHand = remainingHand.filter((c) => !usedIds.has(c.cardId));
    const subSolutions = findBiPaiSolutions(nextHand, targetFace);

    for (const sub of subSolutions) {
      const meld = {
        cards: sortCards([sameCard, pair.handCards[0], pair.handCards[1]]),
        subType: pair.subType,
      };
      const full = [meld, ...sub];
      const sig = full
        .map((m) => `${m.subType}:${m.cards.map((c) => c.face).join(',')}`)
        .sort()
        .join('|');
      if (!seenSig.has(sig)) {
        seenSig.add(sig);
        solutions.push(full);
      }
    }
  }

  return solutions;
}

/**
 * 查找玩家对 targetCard 的所有合法恰牌方案（含可选比牌约束）。
 * 注意：手牌中若已有 3 张或 4 张相同牌（已锁定为坎/倾），不会出现在 loose hand 中。
 */
export function findQiaCombinations(
  hand: readonly Card[],
  targetCard: Card,
  requireBiPai: boolean
): QiaCombination[] {
  const primaryPairs = findSingleQiaPairs(hand, targetCard);
  if (primaryPairs.length === 0) return [];

  const results: QiaCombination[] = [];
  const seenKeys = new Set<string>();

  for (const primary of primaryPairs) {
    const usedIds = new Set<string>([
      primary.handCards[0].cardId,
      primary.handCards[1].cardId,
    ]);
    const remaining = hand.filter((c) => !usedIds.has(c.cardId));

    if (!requireBiPai) {
      const key = `${primary.subType}:${primary.handCards.map((c) => c.face).sort().join(',')}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          handCards: [...primary.handCards],
          subType: primary.subType,
          biMelds: [],
        });
      }
      continue;
    }

    const biSolutions = findBiPaiSolutions(remaining, targetCard.face);
    for (const biMelds of biSolutions) {
      const key =
        `${primary.subType}:${primary.handCards.map((c) => c.face).sort().join(',')}||` +
        biMelds
          .map((b) => `${b.subType}:${b.cards.map((c) => c.face).join(',')}`)
          .sort()
          .join('|');
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          handCards: [...primary.handCards],
          subType: primary.subType,
          biMelds,
        });
      }
    }
  }

  return results;
}
