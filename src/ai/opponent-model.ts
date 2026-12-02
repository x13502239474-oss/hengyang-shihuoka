import {
  ALL_FACES,
  FACE_META_MAP,
  calculatePublicHuXi,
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
  /** 估算打出某牌面给对手点炮/喂碰的危险度 (0..12) */
  readonly discardDanger: Record<FaceCode, number>;
  /** 场上最高对手听牌威胁度 (0..1) */
  readonly maxOpponentThreat: number;
  /** 仅针对下家（可恰牌）的喂恰风险 (0..4) */
  readonly nextPlayerQiaRisk: Record<FaceCode, number>;
}

/**
 * 业余高手级对手建模（严格仅读公开信息，绝不窥探对手暗手牌）：
 * - 追踪全部可见牌面与剩余未见张数
 * - 评估两位对手的听牌威胁度（明胡息 + 明暗牌组数 + 残局系数）
 * - 专门计算“放炮出两家钱”下的安全张/危险张与下家喂恰风险
 */
export function buildOpponentModel(view: PlayerPublicGameView): OpponentModelSnapshot {
  const seenCounts = Object.fromEntries(ALL_FACES.map((f) => [f, 0])) as Record<FaceCode, number>;

  for (const c of view.self.hand) seenCounts[c.face] += 1;
  for (const m of view.self.melds) {
    for (const c of m.cards) seenCounts[c.face] += 1;
  }
  for (const c of view.visibleDiscards) {
    seenCounts[c.face] += 1;
  }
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

  // 评估每位对手的听牌威胁度 (0..1)
  let maxOpponentThreat = 0;
  const oppThreats = new Map<number, number>();
  for (const opp of view.opponents) {
    const publicHuXi = calculatePublicHuXi({ melds: opp.publicMelds }, view.config);
    const totalMelds =
      opp.publicMelds.length +
      opp.hiddenMeldCounts.kan +
      opp.hiddenMeldCounts.xiao +
      opp.hiddenMeldCounts.qing;
    // 估算暗胡息（每组坎/笑约 4.5 胡，倾约 10 胡）
    const estTotalHuXi =
      publicHuXi +
      (opp.hiddenMeldCounts.kan + opp.hiddenMeldCounts.xiao) * 4.5 +
      opp.hiddenMeldCounts.qing * 10;

    let threat = 0;
    if (totalMelds >= 4 || opp.handCount <= 8) threat += 0.45;
    else if (totalMelds >= 3 || opp.handCount <= 11) threat += 0.25;

    if (estTotalHuXi >= view.config.minHuXi) threat += 0.35;
    else if (estTotalHuXi >= 6) threat += 0.18;

    if (view.deckRemaining <= 6) threat += 0.25;
    else if (view.deckRemaining <= 10) threat += 0.1;

    threat = Math.min(1, threat);
    oppThreats.set(opp.id, threat);
    if (threat > maxOpponentThreat) maxOpponentThreat = threat;
  }

  const nextPlayerId = ((view.viewer + 1) % 3);
  const nextOpp = view.opponents.find((o) => o.id === nextPlayerId);

  const discardDanger = Object.fromEntries(ALL_FACES.map((f) => [f, 0])) as Record<FaceCode, number>;
  const nextPlayerQiaRisk = Object.fromEntries(ALL_FACES.map((f) => [f, 0])) as Record<FaceCode, number>;

  const lateGameFactor =
    view.deckRemaining <= 5 ? 1.65 : view.deckRemaining <= 10 ? 1.25 : 1.0;

  for (const face of ALL_FACES) {
    const meta = FACE_META_MAP[face];
    let danger = 0;

    // 1. 熟张极安全，生张风险高
    if (seenCounts[face] >= 3) {
      danger += 0.3;
    } else if (seenCounts[face] === 2) {
      danger += 1.4;
    } else {
      danger += 2.8;
    }

    // 2. 高胡息核心牌（红字 2/7/10 与 1/3，大字权重更高）
    if (meta.rank === 2 || meta.rank === 7 || meta.rank === 10) {
      danger += meta.size === 'big' ? 2.5 : 1.5;
    } else if (meta.rank === 1 || meta.rank === 3) {
      danger += meta.size === 'big' ? 1.8 : 1.0;
    }

    // 3. 逐个对手检查过张安全与威胁度
    for (const opp of view.opponents) {
      const threat = oppThreats.get(opp.id) ?? 0;
      const oppDiscardedSame = opp.discards.some((d) => d.face === face);

      if (oppDiscardedSame) {
        // 对手自己打过这张牌（过张子不可接炮胡），极度安全！
        danger -= 2.4;
      } else {
        danger += threat * 2.6;
      }

      // 邻近牌面在对手弃牌中出现，说明该区间顺子概率降低
      if (meta.rank > 1) {
        const prev = makeFaceCode(meta.size, (meta.rank - 1) as CardRank);
        if (opp.discards.some((d) => d.face === prev)) danger -= 0.35;
      }
      if (meta.rank < 10) {
        const next = makeFaceCode(meta.size, (meta.rank + 1) as CardRank);
        if (opp.discards.some((d) => d.face === next)) danger -= 0.35;
      }
    }

    // 4. 下家喂恰风险
    let qiaRisk = 0;
    if (nextOpp) {
      const nextDiscardedSame = nextOpp.discards.some((d) => d.face === face);
      if (!nextDiscardedSame) {
        if (meta.rank === 1 || meta.rank === 2 || meta.rank === 3 || meta.rank === 7 || meta.rank === 10) {
          qiaRisk += meta.size === 'big' ? 1.4 : 0.9;
        } else {
          qiaRisk += 0.5;
        }
        qiaRisk *= 1 + (oppThreats.get(nextOpp.id) ?? 0);
      }
    }

    nextPlayerQiaRisk[face] = qiaRisk;
    discardDanger[face] = Math.max(0, Math.min(12, danger * lateGameFactor + qiaRisk * 0.6));
  }

  return {
    seenCounts,
    unseenCounts,
    discardDanger,
    maxOpponentThreat,
    nextPlayerQiaRisk,
  };
}
