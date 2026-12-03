import type { GameState } from '../engine';
import type { AIDifficulty, HengyangRuleConfig, PlayerAction, PlayerIndex } from '../rules/hengyang';

export type RoomMode = '3p_human' | '2p_plus_ai';

export type RoundControlAction = 'restart_round' | 'abandon_round';

export interface RoundVoteState {
  readonly action: RoundControlAction;
  readonly initiatorSeat: PlayerIndex;
  readonly initiatorName: string;
  readonly expiresAt: number;
  readonly votes: Record<PlayerIndex, 'agree' | 'pending'>;
}

export interface OnlineSeatInfo {
  readonly seat: PlayerIndex;
  readonly kind: 'empty' | 'human' | 'ai';
  readonly name: string;
  readonly connected: boolean;
  readonly aiStyle?: 'steady' | 'aggressive';
}

export interface RoomSnapshot {
  readonly roomCode: string;
  readonly mode: RoomMode;
  readonly hostSeat: PlayerIndex;
  readonly status: 'waiting' | 'playing';
  readonly difficulty: AIDifficulty;
  readonly seats: [OnlineSeatInfo, OnlineSeatInfo, OnlineSeatInfo];
  readonly yourSeat: PlayerIndex | null;
  readonly yourToken?: string;
  readonly gameState: GameState | null;
  readonly pendingVote: RoundVoteState | null;
  readonly notice?: string;
}

export type ClientToServerMessage =
  | {
      type: 'join';
      name: string;
      token?: string;
      mode?: RoomMode;
      difficulty?: AIDifficulty;
      ruleConfig?: Partial<HengyangRuleConfig>;
    }
  | { type: 'start_game'; fillEmptyWithAI?: boolean }
  | { type: 'submit_action'; action: PlayerAction }
  | { type: 'next_round' }
  | { type: 'request_round_control'; action: RoundControlAction }
  | { type: 'vote_round_control'; accept: boolean }
  | { type: 'ping' };

export type ServerToClientMessage =
  | { type: 'room_state'; snapshot: RoomSnapshot }
  | { type: 'error'; message: string }
  | { type: 'pong' };
