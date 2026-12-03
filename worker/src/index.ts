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
  RoundControlAction,
  RoundVoteState,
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
  private pendingVote: RoundVoteState | null = null;
  private voteTimer: ReturnType<typeof setTimeout> | null = null;
  private notice: string | undefined = undefined;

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
      const att = this.sockets.get(server);
      this.sockets.delete(server);
      if (att) {
        this.handleDisconnectDuringVote(att.seat);
      }
      this.broadcastAll();
    });

    server.addEventListener('error', () => {
      const att = this.sockets.get(server);
      this.sockets.delete(server);
      if (att) {
        this.handleDisconnectDuringVote(att.seat);
      }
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
      pendingVote: this.pendingVote
        ? {
            ...this.pendingVote,
            votes: { ...this.pendingVote.votes },
          }
        : null,
      notice: this.notice,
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
      return;
    }

    if (msg.type === 'request_round_control') {
      this.handleRequestRoundControl(ws, att, msg.action);
      return;
    }

    if (msg.type === 'vote_round_control') {
      this.handleVoteRoundControl(ws, att, Boolean(msg.accept));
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

    this.clearPendingVote();
    this.notice = undefined;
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

    this.notice = undefined;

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

    if (this.engine.isGameOver()) {
      this.clearPendingVote();
    }

    this.broadcastAll();
    this.scheduleAITurnsIfNeeded();
  }

  private handleNextRound(ws: WebSocket): void {
    if (!this.engine || !this.engine.isGameOver()) {
      this.sendToSocket(ws, { type: 'error', message: '当前牌局尚未结束' });
      return;
    }

    this.clearPendingVote();
    this.notice = undefined;
    this.engine.startNextRound({
      config: this.ruleConfig,
      practiceMode: false,
    });

    this.syncSeatsToEngine();
    this.broadcastAll();
    this.scheduleAITurnsIfNeeded();
  }

  private syncSeatsToEngine(): void {
    if (!this.engine) return;
    const st = this.engine.getState();
    for (const pIdx of [0, 1, 2] as PlayerIndex[]) {
      (st.players[pIdx] as { isHuman: boolean }).isHuman =
        this.seats[pIdx].kind === 'human';
      if (this.seats[pIdx].kind === 'ai') {
        (st.players[pIdx] as { aiStyle?: 'steady' | 'aggressive' }).aiStyle =
          this.seats[pIdx].aiStyle ?? 'steady';
      }
    }
  }

  private clearPendingVote(): void {
    if (this.voteTimer) {
      clearTimeout(this.voteTimer);
      this.voteTimer = null;
    }
    this.pendingVote = null;
  }

  private handleDisconnectDuringVote(seat: PlayerIndex): void {
    if (!this.pendingVote) return;
    // 若该座位已完全离线，默认视为同意，避免断线卡住其余玩家
    if (!this.isSeatConnected(seat) && this.pendingVote.votes[seat] === 'pending') {
      const nextVotes: Record<PlayerIndex, 'agree' | 'pending'> = {
        ...this.pendingVote.votes,
        [seat]: 'agree',
      };
      this.pendingVote = {
        ...this.pendingVote,
        votes: nextVotes,
      };
      if (this.isVoteUnanimous(nextVotes)) {
        this.executeRoundControl(this.pendingVote.action);
      }
    }
  }

  private isVoteUnanimous(votes: Record<PlayerIndex, 'agree' | 'pending'>): boolean {
    return votes[0] === 'agree' && votes[1] === 'agree' && votes[2] === 'agree';
  }

  private handleRequestRoundControl(
    ws: WebSocket,
    att: ClientAttachment,
    action: RoundControlAction
  ): void {
    if (!this.engine || this.status !== 'playing') {
      this.sendToSocket(ws, { type: 'error', message: '当前不在对局中' });
      return;
    }

    if (this.pendingVote) {
      this.sendToSocket(ws, { type: 'error', message: '当前已有进行中的投票，请先表决' });
      return;
    }

    this.notice = undefined;
    const votes: Record<PlayerIndex, 'agree' | 'pending'> = {
      0: 'agree',
      1: 'agree',
      2: 'agree',
    };

    for (const pIdx of [0, 1, 2] as PlayerIndex[]) {
      if (pIdx === att.seat) {
        votes[pIdx] = 'agree';
      } else if (this.seats[pIdx].kind === 'human' && this.isSeatConnected(pIdx)) {
        votes[pIdx] = 'pending';
      } else {
        // AI 或离线玩家默认同意
        votes[pIdx] = 'agree';
      }
    }

    if (this.isVoteUnanimous(votes)) {
      this.executeRoundControl(action);
      return;
    }

    const VOTE_TIMEOUT_MS = 30_000;
    this.pendingVote = {
      action,
      initiatorSeat: att.seat,
      initiatorName: this.seats[att.seat].name,
      expiresAt: Date.now() + VOTE_TIMEOUT_MS,
      votes,
    };

    this.voteTimer = setTimeout(() => {
      this.voteTimer = null;
      if (this.pendingVote) {
        this.executeRoundControl(this.pendingVote.action);
      }
    }, VOTE_TIMEOUT_MS);

    this.broadcastAll();
  }

  private handleVoteRoundControl(
    ws: WebSocket,
    att: ClientAttachment,
    accept: boolean
  ): void {
    if (!this.pendingVote) {
      this.sendToSocket(ws, { type: 'error', message: '当前没有进行中的投票' });
      return;
    }

    const actionLabel =
      this.pendingVote.action === 'restart_round' ? '重新开始本局' : '放弃本局';

    if (!accept) {
      this.clearPendingVote();
      this.notice = `${this.seats[att.seat].name} 拒绝了「${actionLabel}」，对局继续`;
      this.broadcastAll();
      return;
    }

    const nextVotes: Record<PlayerIndex, 'agree' | 'pending'> = {
      ...this.pendingVote.votes,
      [att.seat]: 'agree',
    };
    this.pendingVote = {
      ...this.pendingVote,
      votes: nextVotes,
    };

    if (this.isVoteUnanimous(nextVotes)) {
      this.executeRoundControl(this.pendingVote.action);
      return;
    }

    this.broadcastAll();
  }

  private executeRoundControl(action: RoundControlAction): void {
    this.clearPendingVote();
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }

    if (!this.engine) return;

    if (action === 'restart_round') {
      this.engine.restartCurrentRound({
        config: this.ruleConfig,
        practiceMode: false,
      });
      this.syncSeatsToEngine();
      this.notice = '已重新开始本局（重新洗牌发牌）';
      this.broadcastAll();
      this.scheduleAITurnsIfNeeded();
      return;
    }

    // abandon_round：本局作废，全员退回联机候战室并保留房间与座位
    this.engine = null;
    this.status = 'waiting';
    this.notice = '已放弃本局，全员返回联机候战室';
    this.broadcastAll();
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
