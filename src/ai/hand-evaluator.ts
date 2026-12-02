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
  type PlayerState,
} from '../rules/hengyang';
import type { AIStyleProfile } from './difficulty';
import type { OpponentModelSnapshot } from './opponent-model';

export interface HandEvaluation {
  readonly totalScore: number;
  readonly currentHuXi: number;
  readonly huXiGap: number;
  readonly redCount: number;
  readonly estimatedMelds: number;
}

/**
 * 衡阳十胡卡手牌启发式评估函数：
 * 综合评估已有胡息、距离10胡起胡差距、暗手牌成组潜力（一二三/二七十/对子/顺子/大小三搭）、
 * 红黑名堂潜力以及剩余牌墩进张机会。
 */
export function evaluateHandState(
  hand: readonly Card[],
  melds: readonly Meld[],
  config: HengyangRuleConfig,
  profile: AIStyleProfile,
  oppModel: OpponentModelSnapshot,
  deckRemaining: number
): HandEvaluation {
  const currentHuXi = calculateHuXi({ melds }, config);
  const huXiGap = Math.max(0, config.minHuXi - currentHuXi);

  const allCards: Card[] = [...melds.flatMap((m) => m.cards), ...hand];
  const redCount = allCards.filter((c) => isRedCard(c)).length;

  const counts = Object.fromEntries(ALL_FACES.map((f) => [f, 0])) as Record<FaceCode, number>;
  for (const c of hand) {
    counts[c.face] += 1;
  }

  let score = 0;

  // 1. 已成型胡息价值（越接近10胡收益越高）
  score += currentHuXi * 2.4 * profile.huXiWeight;
  if (currentHuXi >= config.minHuXi) {
    score += 12;
  } else {
    score -= huXiGap * 1.1;
  }

  // 已锁定牌组数量（距离7组胡牌越近越好）
  score += melds.length * 6.5;

  // 2. 暗手牌高胡息组合（大壹贰叁 / 小一二三 / 大贰柒拾 / 小二七十）
  const work = { ...counts };
  let estimatedMelds = melds.length;

  // 优先提取高胡息完整组合
  const specialTriples: { faces: [FaceCode, FaceCode, FaceCode]; bonus: number }[] = [
    { faces: ['B1', 'B2', 'B3'], bonus: 15 * profile.huXiWeight },
    { faces: ['B2', 'B7', 'B10'], bonus: 15 * profile.huXiWeight },
    { faces: ['S1', 'S2', 'S3'], bonus: 10.5 * profile.huXiWeight },
    { faces: ['S2', 'S7', 'S10'], bonus: 10.5 * profile.huXiWeight },
  ];

  for (const sp of specialTriples) {
    while (work[sp.faces[0]] > 0 && work[sp.faces[1]] > 0 && work[sp.faces[2]] > 0) {
      work[sp.faces[0]]--;
      work[sp.faces[1]]--;
      work[sp.faces[2]]--;
      score += sp.bonus;
      estimatedMelds += 1;
    }
  }

  // 3. 对子（可碰/笑/做将）
  for (const face of ALL_FACES) {
    if (work[face] >= 2) {
      const meta = FACE_META_MAP[face];
      const unseen = oppModel.unseenCounts[face];
      const pairValue = (meta.size === 'big' ? 6.8 : 4.2) + unseen * 1.2;
      score += pairValue;
      work[face] -= 2;
    }
  }

  // 4. 普通顺子
  for (const size of ['big', 'small'] as const) {
    for (let r = 1; r <= 8; r++) {
      const f1 = makeFaceCode(size, r as CardRank);
      const f2 = makeFaceCode(size, (r + 1) as CardRank);
      const f3 = makeFaceCode(size, (r + 2) as CardRank);
      while (work[f1] > 0 && work[f2] > 0 && work[f3] > 0) {
        work[f1]--;
        work[f2]--;
        work[f3]--;
        score += 7.2;
        estimatedMelds += 1;
      }
    }
  }

  // 5. 大小三搭
  for (let r = 1; r <= 10; r++) {
    const sf = makeFaceCode('small', r as CardRank);
    const bf = makeFaceCode('big', r as CardRank);
    if (work[sf] >= 2 && work[bf] >= 1) {
      work[sf] -= 2;
      work[bf] -= 1;
      score += 6.2;
      estimatedMelds += 1;
    } else if (work[bf] >= 2 && work[sf] >= 1) {
      work[bf] -= 2;
      work[sf] -= 1;
      score += 6.2;
      estimatedMelds += 1;
    }
  }

  // 6. 搭子（两张连牌 / 缺一张二七十 / 异大小同点）与孤张惩罚
  for (const face of ALL_FACES) {
    const cnt = work[face];
    if (cnt <= 0) continue;
    const meta = FACE_META_MAP[face];
    let connected = false;

    if (meta.rank <= 9) {
      const next = makeFaceCode(meta.size, (meta.rank + 1) as CardRank);
      if (work[next] > 0) {
        score += 1.8;
        connected = true;
      }
    }
    if (meta.rank <= 8) {
      const next2 = makeFaceCode(meta.size, (meta.rank + 2) as CardRank);
      if (work[next2] > 0) {
        score += 1.0;
        connected = true;
      }
    }
    const opp = getOppositeSizeFace(face);
    if (work[opp] > 0) {
      score += 1.1;
      connected = true;
    }

    if (!connected) {
      // 孤张扣分
      score -= 1.8 * cnt;
    }
  }

  // 7. 红黑牌型潜力（黑胡 / 点胡 / 红胡）
  if (redCount === 0) {
    score += 7.5 * profile.colorSynergyWeight;
  } else if (redCount === 1) {
    score += 4.5 * profile.colorSynergyWeight;
  } else if (redCount >= 9) {
    score += (redCount - 7) * 3.0 * profile.colorSynergyWeight;
  }

  // 8. 残局（牌墩少）时更强调接近成型
  if (deckRemaining <= 6 && estimatedMelds >= 5 && currentHuXi >= config.minHuXi) {
    score += 6.0;
  }

  return {
    totalScore: score,
    currentHuXi,
    huXiGap,
    redCount,
    estimatedMelds,
  };
}

/**
 * 困难模式听牌进张扫描：检查当前手牌摸到哪些未见牌面能直接胡牌，返回有效进张总张数。
 */
export function countTenpaiOuts(
  player: Pick<PlayerState, 'hand' | 'melds'>,
  config: HengyangRuleConfig,
  oppModel: OpponentModelSnapshot,
  maxFacesToScan: number
): number {
  let outs = 0;
  // 优先扫描与手牌相关或剩余张数多的牌面
  const candidates = ALL_FACES.filter((f) => oppModel.unseenCounts[f] > 0).slice(0, maxFacesToScan);

  for (const face of candidates) {
    const virtualCard = createCard(face, 3);
    const win = findBestWinningCombination(player, config, {
      extraCard: virtualCard,
    });
    if (win) {
      outs += oppModel.unseenCounts[face];
    }
  }
  return outs;
}
