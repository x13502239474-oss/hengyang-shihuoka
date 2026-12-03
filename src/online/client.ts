import type { AIDifficulty, HengyangRuleConfig, PlayerAction } from '../rules/hengyang';
import type {
  ClientToServerMessage,
  RoomMode,
  RoomSnapshot,
  RoundControlAction,
  ServerToClientMessage,
} from './types';

/**
 * 优先走同源 Cloudflare Pages Functions (/ws/:room)，彻底避开国内易被拦截的 *.workers.dev；
 * 若从 github.io 打开，则优先连 hengyang-shihuoka.pages.dev/ws/:room。
 */
export function resolveOnlineWsUrl(roomCode: string): string {
  const encoded = encodeURIComponent(roomCode.toUpperCase());
  if (typeof window !== 'undefined') {
    const host = window.location.host;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    if (host && !host.endsWith('github.io') && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
      return `${proto}//${host}/ws/${encoded}`;
    }
  }
  return `wss://hengyang-shihuoka.pages.dev/ws/${encoded}`;
}

const TOKEN_STORAGE_PREFIX = 'hy_online_token_';
const NICKNAME_STORAGE_KEY = 'hy_online_nickname';
const CONNECT_TIMEOUT_MS = 8000;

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
  private hasEverConnected = false;
  private reconnectTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;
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
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  private openSocket(): void {
    this.clearTimers();
    this.callbacks.onStatusChange(
      this.reconnectAttempts === 0 ? 'connecting' : 'reconnecting'
    );

    const url = resolveOnlineWsUrl(this.roomCode);
    const ws = new WebSocket(url);
    this.ws = ws;

    // 8 秒连接超时保护，避免国内弱网无限转圈
    this.connectTimeoutTimer = window.setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        if (!this.hasEverConnected) {
          this.closedByUser = true;
          this.callbacks.onStatusChange('closed');
          this.callbacks.onError(
            '连接联机服务器超时（8秒）。请确认当前网络可访问 pages.dev，或切换 5G/Wi-Fi 后重试。'
          );
        }
      }
    }, CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      this.clearConnectTimeout();
      this.hasEverConnected = true;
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
      // handled in onclose / timeout
    };

    ws.onclose = () => {
      this.clearTimers();
      if (this.closedByUser) {
        this.callbacks.onStatusChange('closed');
        return;
      }
      if (!this.hasEverConnected) {
        this.closedByUser = true;
        this.callbacks.onStatusChange('closed');
        this.callbacks.onError(
          '无法连接联机房间，请切换网络或直接使用 hengyang-shihuoka.pages.dev 打开重试。'
        );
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

  public requestRoundControl(action: RoundControlAction): void {
    this.send({ type: 'request_round_control', action });
  }

  public voteRoundControl(accept: boolean): void {
    this.send({ type: 'vote_round_control', accept });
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

  private clearConnectTimeout(): void {
    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearConnectTimeout();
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
