import type { AIDifficulty, HengyangRuleConfig, PlayerAction } from '../rules/hengyang';
import type {
  ClientToServerMessage,
  RoomMode,
  RoomSnapshot,
  ServerToClientMessage,
} from './types';

export const ONLINE_WS_BASE = 'wss://hengyang-shihuoka-ws.food-note-ai.workers.dev';

const TOKEN_STORAGE_PREFIX = 'hy_online_token_';
const NICKNAME_STORAGE_KEY = 'hy_online_nickname';

export function getSavedNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveNickname(name: string): void {
  try {
    localStorage.setItem(NICKNAME_STORAGE_KEY, name);
  } catch {
    // ignore
  }
}

export function getRoomToken(roomCode: string): string | undefined {
  try {
    return localStorage.getItem(`${TOKEN_STORAGE_PREFIX}${roomCode.toUpperCase()}`) || undefined;
  } catch {
    return undefined;
  }
}

export function saveRoomToken(roomCode: string, token: string): void {
  try {
    localStorage.setItem(`${TOKEN_STORAGE_PREFIX}${roomCode.toUpperCase()}`, token);
  } catch {
    // ignore
  }
}

export function generateRoomCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export interface OnlineClientCallbacks {
  onSnapshot: (snapshot: RoomSnapshot) => void;
  onStatusChange: (status: 'connecting' | 'connected' | 'reconnecting' | 'closed') => void;
  onError: (message: string) => void;
}

export class OnlineRoomClient {
  private ws: WebSocket | null = null;
  private closedByUser = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempts = 0;

  private readonly roomCode: string;
  private readonly joinParams: {
    name: string;
    mode?: RoomMode;
    difficulty?: AIDifficulty;
    ruleConfig?: Partial<HengyangRuleConfig>;
  };
  private readonly callbacks: OnlineClientCallbacks;

  constructor(
    roomCode: string,
    joinParams: {
      name: string;
      mode?: RoomMode;
      difficulty?: AIDifficulty;
      ruleConfig?: Partial<HengyangRuleConfig>;
    },
    callbacks: OnlineClientCallbacks
  ) {
    this.roomCode = roomCode.toUpperCase();
    this.joinParams = joinParams;
    this.callbacks = callbacks;
  }

  public connect(): void {
    this.closedByUser = false;
    this.openSocket();
  }

  private openSocket(): void {
    this.clearTimers();
    this.callbacks.onStatusChange(
      this.reconnectAttempts === 0 ? 'connecting' : 'reconnecting'
    );

    const url = `${ONLINE_WS_BASE}/ws/${encodeURIComponent(this.roomCode)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.callbacks.onStatusChange('connected');
      const existingToken = getRoomToken(this.roomCode);
      this.send({
        type: 'join',
        name: this.joinParams.name,
        token: existingToken,
        mode: this.joinParams.mode,
        difficulty: this.joinParams.difficulty,
        ruleConfig: this.joinParams.ruleConfig,
      });

      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping' });
      }, 20000);
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as ServerToClientMessage;
        if (msg.type === 'room_state') {
          if (msg.snapshot.yourToken) {
            saveRoomToken(this.roomCode, msg.snapshot.yourToken);
          }
          this.callbacks.onSnapshot(msg.snapshot);
        } else if (msg.type === 'error') {
          this.callbacks.onError(msg.message);
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };

    ws.onclose = () => {
      this.clearTimers();
      if (this.closedByUser) {
        this.callbacks.onStatusChange('closed');
        return;
      }
      this.reconnectAttempts += 1;
      const delay = Math.min(6000, 1000 * this.reconnectAttempts);
      this.callbacks.onStatusChange('reconnecting');
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.closedByUser) {
          this.openSocket();
        }
      }, delay);
    };
  }

  public send(msg: ClientToServerMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public startGame(fillEmptyWithAI = false): void {
    this.send({ type: 'start_game', fillEmptyWithAI });
  }

  public submitAction(action: PlayerAction): void {
    this.send({ type: 'submit_action', action });
  }

  public nextRound(): void {
    this.send({ type: 'next_round' });
  }

  public disconnect(): void {
    this.closedByUser = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, 'leave');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
