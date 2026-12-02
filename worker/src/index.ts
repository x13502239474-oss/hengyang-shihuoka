import { DurableObject } from 'cloudflare:workers';
import { chooseAIAction } from '../../src/ai';
import { HengyangGameEngine, cloneGameState, type GameState } from '../../src/engine';
import {
  DEFAULT_HENGYANG_CONFIG,
  cloneRuleConfig,
  createCard,
  type AIDifficulty,
  type HengyangRuleConfig,
  type PlayerIndex,
} from '../../src/rules/hengyang';
import type {
  ClientToServerMessage,
  OnlineSeatInfo,
  RoomMode,
  RoomSnapshot,
  ServerToClientMessage,
} from '../../src/online/types';

interface Env {
  GAME_ROOMS: DurableObjectNamespace<GameRoomDO>;
}

interface InternalSeat {
  seat: PlayerIndex;
  kind: 'empty' | 'human' | 'ai';
  name: string;
  token?: string;
  aiStyle?: 'steady' | 'aggressive';
}

interface ClientAttachment {
  seat: PlayerIndex;
  token: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function createHiddenPlaceholderCard(index: number) {
  const base = createCard('S1', (index % 4) as 0 | 1 | 2 | 3);
  return { ...base, cardId: `hidden_${index}` };
}

/**
 * 面向某位在线玩家裁剪 GameState：
 * 对局进行中隐藏其他玩家的暗手牌与牌墩内容（彻底防作弊），仅在局终结算时完整公开。
 */
function sanitizeGameStateForSeat(
  raw: GameState,
  viewerSeat: PlayerIndex
): GameState {
  const cloned = cloneGameState(raw);
  const isOver =
    cloned.phase === 'round_over_hu' || cloned.phase === 'round_over_draw';

  if (!isOver) {
    // 隐藏牌墩具体牌面（保留数量）
    cloned.drawPile = cloned.drawPile.map((_, idx) =>
      createHiddenPlaceholderCard(100 + idx)
    );

    // 隐藏其他玩家暗手牌与合法动作细节
    for (const pIdx of [0, 1, 2] as PlayerIndex[]) {
      if (pIdx === viewerSeat) continue;
      cloned.players[pIdx].hand = cloned.players[pIdx].hand.map((_, idx) =>
        createHiddenPlaceholderCard(pIdx * 30 + idx)
      );
      cloned.legalActionsByPlayer[pIdx] = [];
    }
  }

  return cloned;
}

export class GameRoomDO extends DurableObject<Env> {
  private roomCode = 'ROOM';
  private mode: RoomMode = '3p_human';
  private hostSeat: PlayerIndex = 0;
  private status: 'waiting' | 'playing' = 'waiting';
  private difficulty: AIDifficulty = 'hard';
  private ruleConfig: HengyangRuleConfig = cloneRuleConfig(DEFAULT_HENGYANG_CONFIG);
  private seats: [InternalSeat, InternalSeat, InternalSeat] = [
    { seat: 0, kind: 'empty', name: '空位 1' },
    { seat: 1, kind: 'empty', name: '空位 2' },
    { seat: 2, kind: 'empty', name: '空位 3' },
  ];
  private engine: HengyangGameEngine | null = null;
  private sockets = new Map<WebSocket, ClientAttachment>();
  private aiTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const codeParam = url.searchParams.get('room');
    if (codeParam) {
      this.roomCode = codeParam.toUpperCase();
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response(
        JSON.stringify({
          roomCode: this.roomCode,
          status: this.status,
          mode: this.mode,
        }),
        { headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
      );
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    server.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as ClientToServerMessage;
        this.handleMessage(server, msg);
      } catch {
        this.sendToSocket(server, { type: 'error', message: '消息格式错误' });
      }
    });

    server.addEventListener('close', () => {
      this.sockets.delete(server);
      this.broadcastAll();
    });

    server.addEventListener('error', () => {
      this.sockets.delete(server);
      this.broadcastAll();
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private isSeatConnected(seatIdx: PlayerIndex): boolean {
    if (this.seats[seatIdx].kind === 'ai') return true;
    for (const att of this.sockets.values()) {
      if (att.seat === seatIdx) return true;
    }
    return false;
  }

  private buildSnapshotFor(seatIdx: PlayerIndex, token?: string): RoomSnapshot {
    const publicSeats = this.seats.map((s) => ({
      seat: s.seat,
      kind: s.kind,
      name: s.name,
      connected: this.isSeatConnected(s.seat),
      aiStyle: s.aiStyle,
    })) as [OnlineSeatInfo, OnlineSeatInfo, OnlineSeatInfo];

    return {
      roomCode: this.roomCode,
      mode: this.mode,
      hostSeat: this.hostSeat,
      status: this.status,
      difficulty: this.difficulty,
      seats: publicSeats,
      yourSeat: seatIdx,
      yourToken: token,
      gameState: this.engine
        ? sanitizeGameStateForSeat(this.engine.getState(), seatIdx)
        : null,
    };
  }

  private sendToSocket(ws: WebSocket, msg: ServerToClientMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket closed
    }
  }

  private broadcastAll(): void {
    for (const [ws, att] of this.sockets.entries()) {
      this.sendToSocket(ws, {
        type: 'room_state',
        snapshot: this.buildSnapshotFor(att.seat, att.token),
      });
    }
  }

  private handleMessage(ws: WebSocket, msg: ClientToServerMessage): void {
    if (msg.type === 'ping') {
      this.sendToSocket(ws, { type: 'pong' });
      return;
    }

    if (msg.type === 'join') {
      this.handleJoin(ws, msg);
      return;
    }

    const att = this.sockets.get(ws);
    if (!att) {
      this.sendToSocket(ws, { type: 'error', message: '尚未加入房间' });
      return;
    }

    if (msg.type === 'start_game') {
      this.handleStartGame(ws, att, Boolean(msg.fillEmptyWithAI));
      return;
    }

    if (msg.type === 'submit_action') {
      this.handleSubmitAction(ws, att, msg.action);
      return;
    }

    if (msg.type === 'next_round') {
      this.handleNextRound(ws);
    }
  }

  private handleJoin(
    ws: WebSocket,
    msg: Extract<ClientToServerMessage, { type: 'join' }>
  ): void {
    const cleanName = (msg.name || '').trim().slice(0, 12) || '牌友';

    // 1. 断线重连：按 token 找回原座位
    if (msg.token) {
      const existing = this.seats.find(
        (s) => s.kind === 'human' && s.token === msg.token
      );
      if (existing) {
        existing.name = cleanName;
        // 踢掉同座位旧连接
        for (const [oldWs, oldAtt] of this.sockets.entries()) {
          if (oldAtt.seat === existing.seat && oldWs !== ws) {
            this.sockets.delete(oldWs);
            try {
              oldWs.close(1000, 'replaced');
            } catch {
              // ignore
            }
          }
        }
        this.sockets.set(ws, { seat: existing.seat, token: msg.token });
        this.broadcastAll();
        return;
      }
    }

    // 2. 新玩家入座：若房间全空，当前玩家为房主并初始化房间配置
    const allEmpty = this.seats.every((s) => s.kind === 'empty');
    if (allEmpty) {
      this.mode = msg.mode ?? '3p_human';
      this.difficulty = msg.difficulty ?? 'hard';
      this.ruleConfig = cloneRuleConfig(msg.ruleConfig ?? DEFAULT_HENGYANG_CONFIG);
      this.hostSeat = 0;
      this.status = 'waiting';
      this.engine = null;

      if (this.mode === '2p_plus_ai') {
        this.seats[2] = {
          seat: 2,
          kind: 'ai',
          name: '补位AI · 衡山',
          aiStyle: 'aggressive',
        };
      }
    }

    if (this.status === 'playing') {
      this.sendToSocket(ws, { type: 'error', message: '该房间已开局，无法中途加入' });
      return;
    }

    const emptySeat = this.seats.find((s) => s.kind === 'empty');
    if (!emptySeat) {
      this.sendToSocket(ws, { type: 'error', message: '房间已满（固定三人局）' });
      return;
    }

    const newToken = crypto.randomUUID();
    emptySeat.kind = 'human';
    emptySeat.name = cleanName;
    emptySeat.token = newToken;

    this.sockets.set(ws, { seat: emptySeat.seat, token: newToken });
    this.broadcastAll();
  }

  private handleStartGame(
    ws: WebSocket,
    att: ClientAttachment,
    fillEmptyWithAI: boolean
  ): void {
    if (att.seat !== this.hostSeat) {
      this.sendToSocket(ws, { type: 'error', message: '只有房主可以开始对局' });
      return;
    }

    const humanCount = this.seats.filter((s) => s.kind === 'human').length;
    if (humanCount < 2 && !fillEmptyWithAI) {
      this.sendToSocket(ws, {
        type: 'error',
        message: '至少需要 2 名真人玩家才能开启好友联机（或点 AI 补位开局）',
      });
      return;
    }

    // 用 AI 自动补齐剩余空位（确保严格三人制！）
    for (const s of this.seats) {
      if (s.kind === 'empty') {
        if (!fillEmptyWithAI && this.mode === '3p_human') {
          this.sendToSocket(ws, {
            type: 'error',
            message: '三人好友房尚有空位，可等待好友加入或点击「AI 补位开局」',
          });
          return;
        }
        s.kind = 'ai';
        s.name = s.seat === 1 ? '补位AI · 岳麓' : '补位AI · 衡山';
        s.aiStyle = s.seat === 1 ? 'steady' : 'aggressive';
      }
    }

    const playerNames: [string, string, string] = [
      this.seats[0].name,
      this.seats[1].name,
      this.seats[2].name,
    ];

    this.engine = new HengyangGameEngine({
      roundNumber: 1,
      dealer: 0,
      config: this.ruleConfig,
      playerNames,
      practiceMode: false,
    });

    // 同步 isHuman 标记（多人联机中非 AI 座位均为真人）
    const st = this.engine.getState();
    for (const pIdx of [0, 1, 2] as PlayerIndex[]) {
      (st.players[pIdx] as { isHuman: boolean }).isHuman =
        this.seats[pIdx].kind === 'human';
      if (this.seats[pIdx].kind === 'ai') {
        (st.players[pIdx] as { aiStyle?: 'steady' | 'aggressive' }).aiStyle =
          this.seats[pIdx].aiStyle ?? 'steady';
      }
    }

    this.status = 'playing';
    this.broadcastAll();
    this.scheduleAITurnsIfNeeded();
  }

  private handleSubmitAction(
    ws: WebSocket,
    att: ClientAttachment,
    action: Extract<ClientToServerMessage, { type: 'submit_action' }>['action']
  ): void {
    if (!this.engine || this.status !== 'playing') {
      this.sendToSocket(ws, { type: 'error', message: '对局尚未开始' });
      return;
    }

    // 服务端强校验：只能提交自己座位的动作（防伪造他人出牌）
    const authoritativeAction = {
      ...action,
      player: att.seat,
    };

    const res = this.engine.submitAction(authoritativeAction);
    if (!res.ok) {
      this.sendToSocket(ws, { type: 'error', message: res.error ?? '非法动作' });
      return;
    }

    this.broadcastAll();
    this.scheduleAITurnsIfNeeded();
  }

  private handleNextRound(ws: WebSocket): void {
    if (!this.engine || !this.engine.isGameOver()) {
      this.sendToSocket(ws, { type: 'error', message: '当前牌局尚未结束' });
      return;
    }

    this.engine.startNextRound({
      config: this.ruleConfig,
      practiceMode: false,
    });

    const st = this.engine.getState();
    for (const pIdx of [0, 1, 2] as PlayerIndex[]) {
      (st.players[pIdx] as { isHuman: boolean }).isHuman =
        this.seats[pIdx].kind === 'human';
      if (this.seats[pIdx].kind === 'ai') {
        (st.players[pIdx] as { aiStyle?: 'steady' | 'aggressive' }).aiStyle =
          this.seats[pIdx].aiStyle ?? 'steady';
      }
    }

    this.broadcastAll();
    this.scheduleAITurnsIfNeeded();
  }

  private scheduleAITurnsIfNeeded(): void {
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    if (!this.engine || this.engine.isGameOver()) return;

    const responders = this.engine.getActiveResponders();
    const aiSeat = responders.find((p) => this.seats[p].kind === 'ai');
    if (aiSeat === undefined) return;

    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (!this.engine || this.engine.isGameOver()) return;
      const view = this.engine.getPublicView(aiSeat);
      const style = this.seats[aiSeat].aiStyle ?? 'steady';
      const action = chooseAIAction(view, style, this.difficulty);
      const res = this.engine.submitAction(action);
      if (res.ok) {
        this.broadcastAll();
        this.scheduleAITurnsIfNeeded();
      }
    }, 480);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response(
        JSON.stringify({ ok: true, service: 'hengyang-shihuoka-ws' }),
        { headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
      );
    }

    const match = url.pathname.match(/^\/ws\/([A-Za-z0-9_-]{4,12})$/);
    if (match) {
      const roomCode = match[1].toUpperCase();
      const id = env.GAME_ROOMS.idFromName(roomCode);
      const stub = env.GAME_ROOMS.get(id);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set('room', roomCode);
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    return new Response('Hengyang Shi Hu Ka Multiplayer Server', {
      status: 200,
      headers: CORS_HEADERS,
    });
  },
};
