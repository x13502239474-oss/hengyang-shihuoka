import { ALL_FACES, FACE_META_MAP, getOppositeSizeFace, isRedCard, makeFaceCode } from './card';
import { calculateMeldsHuXi } from './hu-xi';
import { createMeld } from './meld';
import type { HengyangRuleConfig } from './rule-config';
import type { Card, CardRank, FaceCode, Meld, PlayerState, WinningCombination } from './types';

/**
 * 计算囤数（提前独立供 hu-check 填充预览，与 scoring.ts 共享）
 * 严格按照衡阳十胡卡可配置查表计算，禁止私自改为纯线性公式。
 */
export function calculateTun(huXi: number, config: HengyangRuleConfig): number {
  if (huXi < config.minHuXi) return 0;

  const { exactTable, linearStartHuXi, linearBaseTun, linearStepHuXi } = config.tunTable;
  if (Object.prototype.hasOwnProperty.call(exactTable, huXi)) {
    return exactTable[huXi];
  }

  if (huXi >= linearStartHuXi) {
    const extraSteps = Math.floor((huXi - linearStartHuXi) / Math.max(1, linearStepHuXi));
    return linearBaseTun + extraSteps;
  }

  // 若配置被用户自定义为低于 linearStartHuXi 且未在 exactTable 中列出的胡息，按最近低键回退
  let fallback = 1;
  for (let h = huXi - 1; h >= config.minHuXi; h--) {
    if (Object.prototype.hasOwnProperty.call(exactTable, h)) {
      fallback = exactTable[h];
      break;
    }
  }
  return fallback;
}

const FACE_TO_INDEX: Record<FaceCode, number> = Object.fromEntries(
  ALL_FACES.map((f, idx) => [f, idx])
) as Record<FaceCode, number>;

interface PartitionMeldSpec {
  type: 'kan' | 'shunzi' | 'erqishi' | 'sandan' | 'peng';
  faces: [FaceCode, FaceCode, FaceCode];
  huXi: number;
}

function getSpecHuXi(spec: Omit<PartitionMeldSpec, 'huXi'>, config: HengyangRuleConfig): number {
  const firstMeta = FACE_META_MAP[spec.faces[0]];
  const isBig = firstMeta.size === 'big';

  if (spec.type === 'kan') {
    return isBig ? config.huXi.kanBig : config.huXi.kanSmall;
  }
  if (spec.type === 'peng') {
    return isBig ? config.huXi.pengBig : config.huXi.pengSmall;
  }
  if (spec.type === 'erqishi') {
    return isBig ? config.huXi.big2710 : config.huXi.small2710;
  }
  if (spec.type === 'shunzi') {
    const ranks = spec.faces.map((f) => FACE_META_MAP[f].rank).sort((a, b) => a - b);
    if (ranks[0] === 1 && ranks[1] === 2 && ranks[2] === 3) {
      return isBig ? config.huXi.big123 : config.huXi.small123;
    }
  }
  return 0;
}

/**
 * 递归枚举剩余暗手牌的所有合法 3 张牌组拆解方案（含记忆化剪枝，防止指数级爆炸）。
 * 返回所有合法拆解的 PartitionMeldSpec 列表（去重保留所有不同胡息/不同结构组合）。
 */
function searchThreeCardPartitions(
  counts: number[],
  remaining: number,
  config: HengyangRuleConfig,
  winningCardFace: FaceCode | undefined,
  winningCardIsPublic: boolean,
  memoFailed: Set<string>,
  results: PartitionMeldSpec[][],
  current: PartitionMeldSpec[],
  maxResults = 64
): void {
  if (results.length >= maxResults) return;

  if (remaining === 0) {
    results.push([...current]);
    return;
  }

  // 找到第一个 count > 0 的牌面索引
  let firstIdx = -1;
  for (let i = 0; i < 20; i++) {
    if (counts[i] > 0) {
      firstIdx = i;
      break;
    }
  }
  if (firstIdx === -1) return;

  const stateKey = counts.join(',');
  if (memoFailed.has(stateKey)) return;

  const beforeCount = results.length;
  const face = ALL_FACES[firstIdx];
  const meta = FACE_META_MAP[face];
  const { size, rank } = meta;

  const tryCombo = (
    indices: [number, number, number],
    type: PartitionMeldSpec['type']
  ) => {
    counts[indices[0]]--;
    counts[indices[1]]--;
    counts[indices[2]]--;

    if (counts[indices[0]] >= 0 && counts[indices[1]] >= 0 && counts[indices[2]] >= 0) {
      const faces: [FaceCode, FaceCode, FaceCode] = [
        ALL_FACES[indices[0]],
        ALL_FACES[indices[1]],
        ALL_FACES[indices[2]],
      ];
      const huXi = getSpecHuXi({ type, faces }, config);
      current.push({ type, faces, huXi });
      searchThreeCardPartitions(
        counts,
        remaining - 3,
        config,
        winningCardFace,
        winningCardIsPublic,
        memoFailed,
        results,
        current,
        maxResults
      );
      current.pop();
    }

    counts[indices[0]]++;
    counts[indices[1]]++;
    counts[indices[2]]++;
  };

  // 1. 三张相同（暗坎 或 接炮碰成三张）
  if (counts[firstIdx] >= 3) {
    // 若最后一张是别人打出/公共牌凑成三张，记为碰胡息；若是自己暗手/自摸凑成三张，记为坎/笑胡息
    const tripleType: PartitionMeldSpec['type'] =
      winningCardIsPublic && winningCardFace === face && counts[firstIdx] === 3
        ? 'peng'
        : 'kan';
    tryCombo([firstIdx, firstIdx, firstIdx], tripleType);
  }

  // 2. 同大小二七十（当 firstIdx 是 2 时）
  if (rank === 2) {
    const idx7 = FACE_TO_INDEX[makeFaceCode(size, 7)];
    const idx10 = FACE_TO_INDEX[makeFaceCode(size, 10)];
    if (counts[idx7] > 0 && counts[idx10] > 0) {
      tryCombo([firstIdx, idx7, idx10], 'erqishi');
    }
  }

  // 3. 同大小顺子 (rank, rank+1, rank+2)
  if (rank <= 8) {
    const idx1 = FACE_TO_INDEX[makeFaceCode(size, (rank + 1) as CardRank)];
    const idx2 = FACE_TO_INDEX[makeFaceCode(size, (rank + 2) as CardRank)];
    if (counts[idx1] > 0 && counts[idx2] > 0) {
      tryCombo([firstIdx, idx1, idx2], 'shunzi');
    }
  }

  // 4. 大小三搭：因为 firstIdx 是最小非零索引，所以：
  //    如果 face 是小字，opp 是大字（idx > firstIdx）：
  //    4a) 2张小字 + 1张大字
  //    4b) 1张小字 + 2张大字
  if (size === 'small') {
    const oppIdx = FACE_TO_INDEX[getOppositeSizeFace(face)];
    if (counts[firstIdx] >= 2 && counts[oppIdx] >= 1) {
      tryCombo([firstIdx, firstIdx, oppIdx], 'sandan');
    }
    if (counts[firstIdx] >= 1 && counts[oppIdx] >= 2) {
      tryCombo([firstIdx, oppIdx, oppIdx], 'sandan');
    }
  }

  if (results.length === beforeCount) {
    memoFailed.add(stateKey);
  }
}

function materializeMelds(
  specs: readonly PartitionMeldSpec[],
  availableCards: readonly Card[],
  pairFace?: FaceCode
): { melds: Meld[]; pair?: [Card, Card] } | null {
  const pool = new Map<FaceCode, Card[]>();
  for (const c of availableCards) {
    const arr = pool.get(c.face) ?? [];
    arr.push(c);
    pool.set(c.face, arr);
  }

  const take = (face: FaceCode): Card | undefined => {
    const arr = pool.get(face);
    if (!arr || arr.length === 0) return undefined;
    return arr.shift();
  };

  let pair: [Card, Card] | undefined;
  if (pairFace) {
    const p1 = take(pairFace);
    const p2 = take(pairFace);
    if (!p1 || !p2) return null;
    pair = [p1, p2];
  }

  const melds: Meld[] = [];
  for (const spec of specs) {
    const c1 = take(spec.faces[0]);
    const c2 = take(spec.faces[1]);
    const c3 = take(spec.faces[2]);
    if (!c1 || !c2 || !c3) return null;
    melds.push(
      createMeld({
        type: spec.type,
        cards: [c1, c2, c3],
        source: 'hand_eval',
        formedAtTurn: -1,
      })
    );
  }

  return { melds, pair };
}

export interface FindWinningOptions {
  /** 即将计入胡牌的新牌（摸到或点炮牌）；天胡检查时可省略 */
  extraCard?: Card;
  /** extraCard 是否来自其他玩家打出（用于区分凑成三张时按碰还是按坎/笑算胡息） */
  extraCardFromOtherDiscard?: boolean;
  /** 覆盖最低胡息检查（默认使用 config.minHuXi） */
  ignoreMinHuXi?: boolean;
}

/**
 * 核心胡牌判定算法：
 * 枚举玩家（已锁定牌组 + 暗手牌 + extraCard）所有满足衡阳十胡卡结构与起胡门槛的合法胡牌组合。
 * 返回按总胡息降序排列的全部合法组合（不会在找到第一个组合时提前停止）。
 */
export function findWinningCombinations(
  playerState: Pick<PlayerState, 'hand' | 'melds'>,
  config: HengyangRuleConfig,
  options: FindWinningOptions = {}
): WinningCombination[] {
  const existingMelds = [...playerState.melds];
  const baseHand = options.extraCard
    ? [...playerState.hand, options.extraCard]
    : [...playerState.hand];

  // 计算所有牌的红字总数（已亮牌组 + 手牌 + extraCard）
  const allCards: Card[] = [
    ...existingMelds.flatMap((m) => m.cards),
    ...baseHand,
  ];
  const redCardCount = allCards.filter((c) => isRedCard(c)).length;

  // 检查是否包含 4 张牌组（跑或倾）
  const paoQingCount = existingMelds.filter(
    (m) => m.type === 'pao' || m.type === 'qing'
  ).length;

  // 若 extraCard 与已有碰/笑/坎凑成跑/倾，需额外考虑该升级路径！
  const candidateStates: {
    melds: Meld[];
    looseCards: Card[];
    paoQingCount: number;
  }[] = [
    {
      melds: existingMelds,
      looseCards: baseHand,
      paoQingCount,
    },
  ];

  if (options.extraCard) {
    const ec = options.extraCard;
    // 若摸牌/接牌可升级已有的碰/笑/坎为跑/倾（放炮不可跑碰，仅自摸/摸牌可）
    if (!options.extraCardFromOtherDiscard) {
      for (let i = 0; i < existingMelds.length; i++) {
        const m = existingMelds[i];
        if (
          (m.type === 'peng' || m.type === 'xiao' || m.type === 'kan') &&
          m.cards[0].face === ec.face
        ) {
          const upgradedType = m.type === 'peng' ? 'pao' : 'qing';
          const upgradedMeld = createMeld({
            type: upgradedType,
            cards: [...m.cards, ec],
            source: m.type === 'peng' ? 'upgrade_from_peng' : m.type === 'xiao' ? 'upgrade_from_xiao' : 'upgrade_from_kan',
            sourceCardId: ec.cardId,
            formedAtTurn: -1,
            originMeldId: m.meldId,
          });
          const nextMelds = [...existingMelds];
          nextMelds[i] = upgradedMeld;
          candidateStates.push({
            melds: nextMelds,
            looseCards: [...playerState.hand],
            paoQingCount: paoQingCount + 1,
          });
        }
      }
    }
  }

  const winningResults: WinningCombination[] = [];
  const seenResultKey = new Set<string>();
  const minHuXi = options.ignoreMinHuXi ? 0 : config.minHuXi;

  for (const state of candidateStates) {
    const needPair = state.paoQingCount > 0;
    const n = state.looseCards.length;

    if (needPair) {
      if (n < 2 || (n - 2) % 3 !== 0) continue;
    } else {
      if (n % 3 !== 0) continue;
    }

    const baseHuXi = calculateMeldsHuXi(state.melds, config);
    const counts = new Array<number>(20).fill(0);
    for (const c of state.looseCards) {
      counts[FACE_TO_INDEX[c.face]]++;
    }

    const tryWithPair = (pairFace?: FaceCode) => {
      const workCounts = [...counts];
      let remaining = n;
      if (pairFace) {
        const idx = FACE_TO_INDEX[pairFace];
        if (workCounts[idx] < 2) return;
        workCounts[idx] -= 2;
        remaining -= 2;
      }

      const partitions: PartitionMeldSpec[][] = [];
      const memoFailed = new Set<string>();
      searchThreeCardPartitions(
        workCounts,
        remaining,
        config,
        options.extraCard?.face,
        Boolean(options.extraCardFromOtherDiscard),
        memoFailed,
        partitions,
        []
      );

      for (const specs of partitions) {
        const handHuXi = specs.reduce((acc, s) => acc + s.huXi, 0);
        const totalHuXi = baseHuXi + handHuXi;
        if (totalHuXi < minHuXi) continue;

        const mat = materializeMelds(specs, state.looseCards, pairFace);
        if (!mat) continue;

        const fullMelds = [...state.melds, ...mat.melds];
        const sig =
          `H:${totalHuXi}|P:${pairFace ?? ''}|M:` +
          fullMelds
            .map((m) => `${m.type}:${m.cards.map((c) => c.face).join(',')}`)
            .sort()
            .join(';');

        if (seenResultKey.has(sig)) continue;
        seenResultKey.add(sig);

        winningResults.push({
          melds: fullMelds,
          pair: mat.pair,
          totalHuXi,
          baseTun: calculateTun(totalHuXi, config),
          redCardCount,
          winningCard: options.extraCard,
        });
      }
    };

    if (needPair) {
      for (let i = 0; i < 20; i++) {
        if (counts[i] >= 2) {
          tryWithPair(ALL_FACES[i]);
        }
      }
    } else {
      tryWithPair(undefined);
    }
  }

  // 按总胡息降序排列，确保首选最高胡息的合法胡牌方案
  winningResults.sort((a, b) => b.totalHuXi - a.totalHuXi);
  return winningResults;
}

/** 便捷方法：返回最高胡息的合法胡牌组合（若不能胡则返回 null） */
export function findBestWinningCombination(
  playerState: Pick<PlayerState, 'hand' | 'melds'>,
  config: HengyangRuleConfig,
  options: FindWinningOptions = {}
): WinningCombination | null {
  const combos = findWinningCombinations(playerState, config, options);
  return combos.length > 0 ? combos[0] : null;
}
