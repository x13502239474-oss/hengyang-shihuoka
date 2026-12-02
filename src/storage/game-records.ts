import type { GameState, RecordedStep } from '../engine';
import type {
  AIDifficulty,
  Card,
  GameLogEntry,
  HengyangRuleConfig,
  PlayerIndex,
  RoundSettlement,
} from '../rules/hengyang';
import { STORES, idbDelete, idbGet, idbGetAll, idbPut } from './database';

export interface StoredGameRecord {
  readonly id: string;
  readonly finishedAt: number;
  readonly roundNumber: number;
  readonly seed: string;
  readonly dealer: PlayerIndex;
  readonly playerNames: [string, string, string];
  readonly config: HengyangRuleConfig;
  readonly initialHands: [Card[], Card[], Card[]];
  readonly dealerShownCard: Card;
  readonly steps: RecordedStep[];
  readonly logs: GameLogEntry[];
  readonly settlement: RoundSettlement;
  readonly practiceMode: boolean;
}

export interface SavedActiveGame {
  readonly id: 'current';
  readonly savedAt: number;
  readonly state: GameState;
  readonly difficulty: AIDifficulty;
}

export async function saveCompletedRound(state: GameState): Promise<StoredGameRecord | null> {
  if (!state.settlement) return null;

  const record: StoredGameRecord = {
    id: `rec_${Date.now()}_${state.seed}`,
    finishedAt: Date.now(),
    roundNumber: state.roundNumber,
    seed: state.seed,
    dealer: state.dealer,
    playerNames: [
      state.players[0].name,
      state.players[1].name,
      state.players[2].name,
    ],
    config: state.config,
    initialHands: state.initialDeal.hands,
    dealerShownCard: state.dealerShownCard,
    steps: state.actionHistory,
    logs: state.logs,
    settlement: state.settlement,
    practiceMode: state.practiceMode,
  };

  await idbPut(STORES.RECORDS, record);
  return record;
}

export async function loadAllGameRecords(limit = 50): Promise<StoredGameRecord[]> {
  const all = await idbGetAll<StoredGameRecord>(STORES.RECORDS);
  all.sort((a, b) => b.finishedAt - a.finishedAt);
  return all.slice(0, limit);
}

export async function saveActiveGame(
  state: GameState,
  difficulty: AIDifficulty
): Promise<void> {
  const payload: SavedActiveGame = {
    id: 'current',
    savedAt: Date.now(),
    state,
    difficulty,
  };
  await idbPut(STORES.ACTIVE_GAME, payload);
}

export async function loadActiveGame(): Promise<SavedActiveGame | null> {
  return idbGet<SavedActiveGame>(STORES.ACTIVE_GAME, 'current');
}

export async function clearActiveGame(): Promise<void> {
  await idbDelete(STORES.ACTIVE_GAME, 'current');
}
