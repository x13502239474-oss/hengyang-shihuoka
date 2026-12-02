import type { RoundSettlement } from '../rules/hengyang';
import { STORES, idbGet, idbPut } from './database';

export interface PlayerStatistics {
  readonly id: 'human_stats';
  totalGames: number;
  wins: number;
  losses: number;
  draws: number;
  huCount: number;
  ziMoCount: number;
  fangPaoCount: number;
  hongHuCount: number;
  heiHuCount: number;
  dianHuCount: number;
  totalScore: number;
  bestSingleWin: number;
  updatedAt: number;
}

export function createEmptyStatistics(): PlayerStatistics {
  return {
    id: 'human_stats',
    totalGames: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    huCount: 0,
    ziMoCount: 0,
    fangPaoCount: 0,
    hongHuCount: 0,
    heiHuCount: 0,
    dianHuCount: 0,
    totalScore: 0,
    bestSingleWin: 0,
    updatedAt: Date.now(),
  };
}

export async function loadStatistics(): Promise<PlayerStatistics> {
  const saved = await idbGet<PlayerStatistics>(STORES.STATS, 'human_stats');
  return saved ?? createEmptyStatistics();
}

export async function recordSettlementToStats(
  settlement: RoundSettlement
): Promise<PlayerStatistics> {
  const stats = await loadStatistics();
  const humanDelta = settlement.playerDeltas[0];

  stats.totalGames += 1;
  stats.totalScore += humanDelta;
  stats.updatedAt = Date.now();

  if (settlement.isDraw) {
    stats.draws += 1;
  } else if (settlement.winner === 0) {
    stats.wins += 1;
    stats.huCount += 1;
    if (settlement.isSelfDraw) stats.ziMoCount += 1;
    if (humanDelta > stats.bestSingleWin) stats.bestSingleWin = humanDelta;

    for (const mt of settlement.mingTang) {
      if (mt.key === 'hong_hu_10' || mt.key === 'hong_hu_13') stats.hongHuCount += 1;
      if (mt.key === 'hei_hu') stats.heiHuCount += 1;
      if (mt.key === 'dian_hu') stats.dianHuCount += 1;
    }
  } else {
    stats.losses += 1;
    if (settlement.paoPayer === 0) {
      stats.fangPaoCount += 1;
    }
  }

  await idbPut(STORES.STATS, stats);
  return stats;
}

export async function resetStatistics(): Promise<PlayerStatistics> {
  const empty = createEmptyStatistics();
  await idbPut(STORES.STATS, empty);
  return empty;
}
