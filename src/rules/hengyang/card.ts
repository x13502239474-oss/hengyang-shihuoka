import type { Card, CardColor, CardRank, CardSize, FaceCode } from './types';

const SMALL_LABELS: Record<CardRank, string> = {
  1: '一', 2: '二', 3: '三', 4: '四', 5: '五',
  6: '六', 7: '七', 8: '八', 9: '九', 10: '十',
};

const BIG_LABELS: Record<CardRank, string> = {
  1: '壹', 2: '贰', 3: '叁', 4: '肆', 5: '伍',
  6: '陆', 7: '柒', 8: '捌', 9: '玖', 10: '拾',
};

/** 衡阳十胡卡红字定义：小二/小七/小十，大贰/大柒/大拾 */
export const RED_RANKS: ReadonlySet<CardRank> = new Set([2, 7, 10]);

export const ALL_RANKS: readonly CardRank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const SMALL_FACES: readonly FaceCode[] = [
  'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10',
];

export const BIG_FACES: readonly FaceCode[] = [
  'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10',
];

export const ALL_FACES: readonly FaceCode[] = [...SMALL_FACES, ...BIG_FACES];

export interface FaceMeta {
  readonly face: FaceCode;
  readonly size: CardSize;
  readonly rank: CardRank;
  readonly color: CardColor;
  readonly label: string;
}

export function getCardColor(rank: CardRank): CardColor {
  return RED_RANKS.has(rank) ? 'red' : 'black';
}

export function isRedCard(card: Pick<Card, 'color'>): boolean {
  return card.color === 'red';
}

export function isBigCard(card: Pick<Card, 'size'>): boolean {
  return card.size === 'big';
}

export function makeFaceCode(size: CardSize, rank: CardRank): FaceCode {
  return `${size === 'small' ? 'S' : 'B'}${rank}` as FaceCode;
}

export function parseFaceCode(face: FaceCode): FaceMeta {
  const size: CardSize = face[0] === 'B' ? 'big' : 'small';
  const rank = Number(face.slice(1)) as CardRank;
  const color = getCardColor(rank);
  const label = size === 'small' ? SMALL_LABELS[rank] : BIG_LABELS[rank];
  return { face, size, rank, color, label };
}

export const FACE_META_MAP: Readonly<Record<FaceCode, FaceMeta>> = Object.fromEntries(
  ALL_FACES.map((face) => [face, parseFaceCode(face)])
) as Readonly<Record<FaceCode, FaceMeta>>;

export function createCard(face: FaceCode, copyIndex: 0 | 1 | 2 | 3): Card {
  const meta = FACE_META_MAP[face];
  return {
    cardId: `${face}#${copyIndex}`,
    face: meta.face,
    size: meta.size,
    rank: meta.rank,
    color: meta.color,
    label: meta.label,
    copyIndex,
  };
}

/** 翻醒下一张牌面：1->2, ..., 9->10, 10->1 (同大小) */
export function getNextRankFace(face: FaceCode): FaceCode {
  const meta = FACE_META_MAP[face];
  const nextRank = (meta.rank === 10 ? 1 : meta.rank + 1) as CardRank;
  return makeFaceCode(meta.size, nextRank);
}

/** 获取对应大小字牌面 (S5 <-> B5) */
export function getOppositeSizeFace(face: FaceCode): FaceCode {
  const meta = FACE_META_MAP[face];
  return makeFaceCode(meta.size === 'small' ? 'big' : 'small', meta.rank);
}

/** 牌面排序权值：小字 1..10, 大字 11..20 */
export function getFaceSortOrder(face: FaceCode): number {
  const meta = FACE_META_MAP[face];
  return (meta.size === 'big' ? 10 : 0) + meta.rank;
}

export function sortCards(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => {
    const diff = getFaceSortOrder(a.face) - getFaceSortOrder(b.face);
    if (diff !== 0) return diff;
    return a.copyIndex - b.copyIndex;
  });
}

export function formatCardLabel(face: FaceCode): string {
  const meta = FACE_META_MAP[face];
  return `${meta.size === 'big' ? '大' : '小'}${meta.label}`;
}
