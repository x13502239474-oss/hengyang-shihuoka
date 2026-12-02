import {
  ALL_FACES,
  FACE_META_MAP,
  makeFaceCode,
  type CardRank,
  type FaceCode,
} from '../rules/hengyang';
import type { PlayerPublicGameView } from '../engine';

export interface OpponentModelSnapshot {
  /** 每种牌面当前已公开/自己持有可见的数量 (0..4) */
  readonly seenCounts: Record<FaceCode, number>;
  /** 估算每张牌面剩余未见张数 (0..4) */
  readonly unseenCounts: Record<FaceCode, number>;
  /** 估算打出某牌面给对手点炮/喂碰的危险度 (0..10) */
  readonly discardDanger: Record<FaceCode, number>;
}

/**
 * 仅使用公开信息构建对手模型（严禁访问对手暗手牌）。
 */
export function buildOpponentModel(view: PlayerPublicGameView): OpponentModelSnapshot {
  const seenCounts = Object.fromEntries(ALL_FACES.map((f) => [f, 0])) as Record<FaceCode, number>;

  // 1. 统计自己手牌与所有牌组
  for (const c of view.self.hand) seenCounts[c.face] += 1;
  for (const m of view.self.melds) {
    for (const c of m.cards) seenCounts[c.face] += 1;
  }

  // 2. 统计所有公开弃牌
  for (const c of view.visibleDiscards) {
    seenCounts[c.face] += 1;
  }

  // 3. 统计对手公开牌组（碰、跑、恰）
  for (const opp of view.opponents) {
    for (const m of opp.publicMelds) {
      for (const c of m.cards) seenCounts[c.face] += 1;
    }
  }

  if (view.pendingCard) {
    seenCounts[view.pendingCard.card.face] += 1;
  }

  const unseenCounts = Object.fromEntries(
    ALL_FACES.map((f) => [f, Math.max(0, 4 - seenCounts[f])])
  ) as Record<FaceCode, number>;

  const discardDanger = Object.fromEntries(ALL_FACES.map((f) => [f, 0])) as Record<FaceCode, number>;

  // 牌墩越少，放炮危险系数越高
  const lateGameFactor = view.deckRemaining <= 6 ? 1.5 : view.deckRemaining <= 11 ? 1.2 : 1.0;

  for (const face of ALL_FACES) {
    const meta = FACE_META_MAP[face];
    let danger = 0;

    // 已经出现 3 张及以上，安全度极高
    if (seenCounts[face] >= 3) {
      danger += 0.5;
    } else if (unseenCounts[face] >= 2) {
      danger += 2.2;
    } else {
      danger += 1.2;
    }

    // 关键胡息牌（1/2/3/7/10，尤其是大字）对对手更有价值
    if (meta.rank === 2 || meta.rank === 7 || meta.rank === 10) {
      danger += meta.size === 'big' ? 2.2 : 1.3;
    } else if (meta.rank === 1 || meta.rank === 3) {
      danger += meta.size === 'big' ? 1.6 : 0.9;
    }

    // 如果对手已经打过这张牌，相对安全（对方过张胡且通常不需要）
    for (const opp of view.opponents) {
      if (opp.discards.some((d) => d.face === face)) {
        danger -= 1.4;
      }
      // 如果对手已公开较多牌组（接近听牌），整体提高危险度
      if (opp.publicMelds.length + opp.hiddenMeldCounts.kan + opp.hiddenMeldCounts.xiao >= 3) {
        danger += 1.0;
      }
      // 邻近牌面在对手弃牌中都出现过则更安全
      if (meta.rank > 1) {
        const prev = makeFaceCode(meta.size, (meta.rank - 1) as CardRank);
        if (opp.discards.some((d) => d.face === prev)) danger -= 0.3;
      }
      if (meta.rank < 10) {
        const next = makeFaceCode(meta.size, (meta.rank + 1) as CardRank);
        if (opp.discards.some((d) => d.face === next)) danger -= 0.3;
      }
    }

    discardDanger[face] = Math.max(0, Math.min(10, danger * lateGameFactor));
  }

  return { seenCounts, unseenCounts, discardDanger };
}
