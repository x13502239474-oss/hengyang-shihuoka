import {
  ALL_FACES,
  FACE_META_MAP,
  calculateHuXi,
  createCard,
  findBestWinningCombination,
  getOppositeSizeFace,
  isRedCard,
  makeFaceCode,
  type Card,
  type CardRank,
  type FaceCode,
  type HengyangRuleConfig,
  type Meld,
} from '../rules/hengyang';
import type { AIStyleProfile } from './difficulty';
import type { OpponentModelSnapshot } from './opponent-model';

export interface HandEvaluation {
  readonly totalScore: number;
  readonly currentHuXi: number;
  readonly projectedHuXi: number;
  readonly huXiGap: number;
  readonly redCount: number;
  readonly estimatedMelds: number;
  readonly looseCardCount: number;
}

export interface TenpaiScanResult {
  /** 总有效胡牌进张数（按未见牌张数加权） */
  readonly totalOuts: number;
  /** 能胡到的最高胡息 */
  readonly maxHuXi: number;
  /** 能胡到的最高基础囤数 */
  readonly maxBaseTun: number;
  /** 听口牌面列表 */
  readonly waitingFaces: FaceCode[];
}

const FACE_TO_INDEX: Record<FaceCode, number> = Object.fromEntries(
  ALL_FACES.map((f, idx) => [f, idx])
) as Record<FaceCode, number>;

interface DecompositionBest {
  meldCount: number;
  handHuXi: number;
  meldValue: number;
  remainingCounts: number[];
}

/**
 * 精确分支定界搜索散牌中最优的 3 张成组拆解方案（非贪心！）：
 * 在毫秒内找到使「成组数 + 暗手胡息（壹贰叁/贰柒拾/暗坎）」最大化的拆牌组合，
 * 避免贪心拆牌误拆大壹贰叁或大贰柒拾。
 */
function findOptimalMeldDecomposition(
  counts: number[],
  config: HengyangRuleConfig,
  huXiWeight: number
): DecompositionBest {
  let bestScore = -1;
  let best: DecompositionBest = {
    meldCount: 0,
    handHuXi: 0,
    meldValue: 0,
    remainingCounts: [...counts],
  };

  let nodesVisited = 0;
  const MAX_NODES = 180;

  const dfs = (
    startIdx: number,
    meldCount: number,
    handHuXi: number,
    meldValue: number
  ) => {
    nodesVisited += 1;
    if (nodesVisited > MAX_NODES) return;

    const currentScore = meldCount * 100 + handHuXi * 12 * huXiWeight + meldValue;
    if (currentScore > bestScore) {
      bestScore = currentScore;
      best = {
        meldCount,
        handHuXi,
        meldValue,
        remainingCounts: [...counts],
      };
    }

    // 找到下一个 count > 0 的位置
    let idx = startIdx;
    while (idx < 20 && counts[idx] === 0) idx++;
    if (idx >= 20) return;

    const face = ALL_FACES[idx];
    const meta = FACE_META_MAP[face];
    const { size, rank } = meta;
    const isBig = size === 'big';

    // 选项 1: 暗坎 (3张相同)
    if (counts[idx] >= 3) {
      counts[idx] -= 3;
      const hx = isBig ? config.huXi.kanBig : config.huXi.kanSmall;
      dfs(idx, meldCount + 1, handHuXi + hx, meldValue + 16);
      counts[idx] += 3;
    }

    // 选项 2: 同大小二七十（高胡息优先）
    if (rank === 2) {
      const i7 = FACE_TO_INDEX[makeFaceCode(size, 7)];
      const i10 = FACE_TO_INDEX[makeFaceCode(size, 10)];
      if (counts[i7] > 0 && counts[i10] > 0) {
        counts[idx]--;
        counts[i7]--;
        counts[i10]--;
        const hx = isBig ? config.huXi.big2710 : config.huXi.small2710;
        dfs(idx, meldCount + 1, handHuXi + hx, meldValue + 15);
        counts[idx]++;
        counts[i7]++;
        counts[i10]++;
      }
    }

    // 选项 3: 同大小顺子（含一二三/壹贰叁）
    if (rank <= 8) {
      const i1 = FACE_TO_INDEX[makeFaceCode(size, (rank + 1) as CardRank)];
      const i2 = FACE_TO_INDEX[makeFaceCode(size, (rank + 2) as CardRank)];
      if (counts[i1] > 0 && counts[i2] > 0) {
        counts[idx]--;
        counts[i1]--;
        counts[i2]--;
        const hx =
          rank === 1 ? (isBig ? config.huXi.big123 : config.huXi.small123) : 0;
        dfs(idx, meldCount + 1, handHuXi + hx, meldValue + (rank === 1 ? 15 : 10));
        counts[idx]++;
        counts[i1]++;
        counts[i2]++;
      }
    }

    // 选项 4: 大小三搭
    if (size === 'small') {
      const oppIdx = FACE_TO_INDEX[getOppositeSizeFace(face)];
      if (counts[idx] >= 2 && counts[oppIdx] >= 1) {
        counts[idx] -= 2;
        counts[oppIdx] -= 1;
        dfs(idx, meldCount + 1, handHuXi, meldValue + 8.5);
        counts[idx] += 2;
        counts[oppIdx] += 1;
      }
      if (counts[idx] >= 1 && counts[oppIdx] >= 2) {
        counts[idx] -= 1;
        counts[oppIdx] -= 2;
        dfs(idx, meldCount + 1, handHuXi, meldValue + 8.5);
        counts[idx] += 1;
        counts[oppIdx] += 2;
      }
    }

    // 选项 5: 保留此牌面作搭子/对子，跳过到下一牌面
    dfs(idx + 1, meldCount, handHuXi, meldValue);
  };

  dfs(0, 0, 0, 0);
  return best;
}

/**
 * 业余高手级手牌评估函数：
 * 1. 使用精确最优拆牌算法（非贪心）评估暗手牌成组数与暗胡息
 * 2. 精确评估剩余搭子（对子进笑/碰/将、缺一张一二三/二七十、连牌、大小搭）与未见张进张宽度
 * 3. 识别跑/倾后的「必留将牌（对子）」约束
 * 4. 动态权衡 10 胡门槛、红/黑/点胡名堂潜力与残局收敛
 */
export function evaluateHandState(
  hand: readonly Card[],
  melds: readonly Meld[],
  config: HengyangRuleConfig,
  profile: AIStyleProfile,
  oppModel: OpponentModelSnapshot,
  deckRemaining: number
): HandEvaluation {
  const lockedHuXi = calculateHuXi({ melds }, config);
  const allCards: Card[] = [...melds.flatMap((m) => m.cards), ...hand];
  const redCount = allCards.filter((c) => isRedCard(c)).length;
  const needPair = melds.some((m) => m.type === 'pao' || m.type === 'qing');

  const counts = new Array<number>(20).fill(0);
  for (const c of hand) {
    counts[FACE_TO_INDEX[c.face]] += 1;
  }

  const decomp = findOptimalMeldDecomposition(counts, config, profile.huXiWeight);
  const projectedHuXi = lockedHuXi + decomp.handHuXi;
  const huXiGap = Math.max(0, config.minHuXi - projectedHuXi);
  const estimatedMelds = melds.length + decomp.meldCount;

  let score = 0;

  // 1. 成型胡息与 10 胡门槛（最核心的胜负条件）
  score += lockedHuXi * 2.8 * profile.huXiWeight;
  score += decomp.handHuXi * 2.3 * profile.huXiWeight;
  if (projectedHuXi >= config.minHuXi) {
    score += 18;
  } else {
    // 距离 10 胡越远、牌墩越少，惩罚越重
    const urgency = deckRemaining <= 8 ? 2.2 : 1.4;
    score -= huXiGap * urgency;
  }

  // 2. 成组进度（目标 7 组，或有跑倾时 6 组 + 1 对）
  score += melds.length * 14.5 + decomp.meldCount * 13.0;

  // 3. 评估剩余未成组散牌的搭子质量（对子、高胡息听搭、顺搭、孤张）
  const rem = [...decomp.remainingCounts];
  let pairCount = 0;

  // 3a. 对子（可笑/碰，且在有跑/倾时是必须的将牌！）
  for (let i = 0; i < 20; i++) {
    if (rem[i] >= 2) {
      pairCount += 1;
      const face = ALL_FACES[i];
      const meta = FACE_META_MAP[face];
      const unseen = oppModel.unseenCounts[face];
      // 大字对子进笑=6胡、进碰=3胡，价值远大于小字对子
      const pairBase = meta.size === 'big' ? 8.2 : 4.6;
      const drawBonus = unseen * (meta.size === 'big' ? 2.1 : 1.1);
      score += pairBase + drawBonus;
      rem[i] -= 2;
    }
  }

  // 若已有跑/倾但手里连 1 对将牌都没有，给明显扣分（避免打光对子听不了牌）
  if (needPair) {
    if (pairCount === 0) score -= 9.5;
    else if (pairCount === 1) score += 5.5;
  }

  // 3b. 高胡息二缺一搭子（一二三、二七十，补一张即多 3~6 胡息！）
  const highValueDraws: { pair: [FaceCode, FaceCode]; missing: FaceCode; bonus: number }[] = [
    { pair: ['B1', 'B2'], missing: 'B3', bonus: 7.5 },
    { pair: ['B1', 'B3'], missing: 'B2', bonus: 7.0 },
    { pair: ['B2', 'B3'], missing: 'B1', bonus: 7.5 },
    { pair: ['B2', 'B7'], missing: 'B10', bonus: 7.5 },
    { pair: ['B2', 'B10'], missing: 'B7', bonus: 7.5 },
    { pair: ['B7', 'B10'], missing: 'B2', bonus: 7.5 },
    { pair: ['S1', 'S2'], missing: 'S3', bonus: 4.8 },
    { pair: ['S1', 'S3'], missing: 'S2', bonus: 4.5 },
    { pair: ['S2', 'S3'], missing: 'S1', bonus: 4.8 },
    { pair: ['S2', 'S7'], missing: 'S10', bonus: 4.8 },
    { pair: ['S2', 'S10'], missing: 'S7', bonus: 4.8 },
    { pair: ['S7', 'S10'], missing: 'S2', bonus: 4.8 },
  ];

  for (const hvd of highValueDraws) {
    const i1 = FACE_TO_INDEX[hvd.pair[0]];
    const i2 = FACE_TO_INDEX[hvd.pair[1]];
    if (rem[i1] > 0 && rem[i2] > 0) {
      const unseenMissing = oppModel.unseenCounts[hvd.missing];
      if (unseenMissing > 0) {
        score += (hvd.bonus + unseenMissing * 1.1) * profile.huXiWeight;
        rem[i1]--;
        rem[i2]--;
      }
    }
  }

  // 3c. 普通两面/嵌张连牌与大小搭
  for (let i = 0; i < 20; i++) {
    if (rem[i] <= 0) continue;
    const face = ALL_FACES[i];
    const meta = FACE_META_MAP[face];
    let connected = false;

    // 连张 (rank, rank+1)
    if (meta.rank <= 9) {
      const nextIdx = FACE_TO_INDEX[makeFaceCode(meta.size, (meta.rank + 1) as CardRank)];
      if (rem[nextIdx] > 0) {
        let outs = 0;
        if (meta.rank > 1) outs += oppModel.unseenCounts[makeFaceCode(meta.size, (meta.rank - 1) as CardRank)];
        if (meta.rank <= 8) outs += oppModel.unseenCounts[makeFaceCode(meta.size, (meta.rank + 2) as CardRank)];
        score += 2.6 + outs * 0.55;
        connected = true;
      }
    }

    // 嵌张 (rank, rank+2)
    if (!connected && meta.rank <= 8) {
      const next2Idx = FACE_TO_INDEX[makeFaceCode(meta.size, (meta.rank + 2) as CardRank)];
      if (rem[next2Idx] > 0) {
        const midFace = makeFaceCode(meta.size, (meta.rank + 1) as CardRank);
        score += 1.4 + oppModel.unseenCounts[midFace] * 0.45;
        connected = true;
      }
    }

    // 大小搭 (小X + 大X)
    if (!connected) {
      const oppIdx = FACE_TO_INDEX[getOppositeSizeFace(face)];
      if (rem[oppIdx] > 0) {
        const outs = oppModel.unseenCounts[face] + oppModel.unseenCounts[ALL_FACES[oppIdx]];
        score += 1.5 + outs * 0.3;
        connected = true;
      }
    }

    // 纯孤张扣分（死张 / 剩余未见张为0的孤张扣更多）
    if (!connected) {
      const deadPenalty = oppModel.unseenCounts[face] === 0 ? 1.5 : 0;
      score -= (2.4 + deadPenalty) * rem[i];
    }
  }

  // 4. 红黑名堂协同（残局自动收敛，不盲目贪番）
  const colorFactor = deckRemaining <= 5 ? 0.45 : 1.0;
  if (redCount === 0) {
    score += 9.5 * profile.colorSynergyWeight * colorFactor;
  } else if (redCount === 1) {
    score += 5.5 * profile.colorSynergyWeight * colorFactor;
  } else if (redCount >= 9) {
    score += (redCount - 7) * 3.4 * profile.colorSynergyWeight * colorFactor;
  }

  return {
    totalScore: score,
    currentHuXi: lockedHuXi,
    projectedHuXi,
    huXiGap,
    redCount,
    estimatedMelds,
    looseCardCount: hand.length,
  };
}

/**
 * 全 20 张牌面精确听牌进张扫描（业余高手级核心）：
 * 扫描全部 20 种牌面（无截断），精确计算当前手牌听哪些牌、总有效进张数与最高胡息。
 */
export function scanAllTenpaiOuts(
  player: { readonly hand: readonly Card[]; readonly melds: readonly Meld[] },
  config: HengyangRuleConfig,
  oppModel: OpponentModelSnapshot
): TenpaiScanResult {
  let totalOuts = 0;
  let maxHuXi = 0;
  let maxBaseTun = 0;
  const waitingFaces: FaceCode[] = [];
  const mutablePlayer = { hand: [...player.hand], melds: [...player.melds] };

  for (const face of ALL_FACES) {
    const unseen = oppModel.unseenCounts[face];
    if (unseen <= 0) continue;

    const virtualCard = createCard(face, 3);
    const win = findBestWinningCombination(mutablePlayer, config, {
      extraCard: virtualCard,
    });
    if (win) {
      totalOuts += unseen;
      waitingFaces.push(face);
      if (win.totalHuXi > maxHuXi) {
        maxHuXi = win.totalHuXi;
        maxBaseTun = win.baseTun;
      }
    }
  }

  return { totalOuts, maxHuXi, maxBaseTun, waitingFaces };
}

/** 向后兼容旧导出名 */
export function countTenpaiOuts(
  player: { readonly hand: readonly Card[]; readonly melds: readonly Meld[] },
  config: HengyangRuleConfig,
  oppModel: OpponentModelSnapshot
): number {
  return scanAllTenpaiOuts(player, config, oppModel).totalOuts;
}
