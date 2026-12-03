import React, { useEffect, useRef, useState } from 'react';
import { AI_DIFFICULTY_CONFIGS, AI_DIFFICULTY_ORDER } from '../ai';
import { GameTable } from '../components/GameTable';
import { WaistBackButton } from '../components/WaistBackButton';
import {
  OnlineRoomClient,
  generateRoomCode,
  getSavedNickname,
  saveNickname,
} from '../online/client';
import type { RoomMode, RoomSnapshot } from '../online/types';
import type { AIDifficulty, PlayerAction } from '../rules/hengyang';
import type { AppSettings } from '../storage';
import { playSound } from '../utils/sound';

export interface OnlinePageProps {
  settings: AppSettings;
  initialRoomCode?: string;
  onToggleBgm?: () => void;
  onBackHome: () => void;
  onOpenRules: () => void;
}

export const OnlinePage: React.FC<OnlinePageProps> = ({
  settings,
  initialRoomCode = '',
  onToggleBgm,
  onBackHome,
  onOpenRules,
}) => {
  const [nickname, setNickname] = useState<string>(
    () => getSavedNickname() || `衡阳牌友${Math.floor(10 + Math.random() * 89)}`
  );
  const [createMode, setCreateMode] = useState<RoomMode>('2p_plus_ai');
  const [roomDifficulty, setRoomDifficulty] = useState<AIDifficulty>(settings.difficulty);
  const [joinCodeInput, setJoinCodeInput] = useState<string>(
    initialRoomCode.toUpperCase()
  );
  const [connStatus, setConnStatus] = useState<
    'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed'
  >('idle');
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copiedTip, setCopiedTip] = useState<string>('');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const clientRef = useRef<OnlineRoomClient | null>(null);

  useEffect(() => {
    return () => {
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, []);

  const connectToRoom = (roomCode: string, mode?: RoomMode) => {
    const cleanCode = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,12}$/.test(cleanCode)) {
      setErrorMsg('请输入 4～12 位有效房间号（字母或数字）');
      return;
    }
    const cleanName = nickname.trim() || '衡阳牌友';
    saveNickname(cleanName);
    setErrorMsg('');

    clientRef.current?.disconnect();
    const client = new OnlineRoomClient(
      cleanCode,
      {
        name: cleanName,
        mode,
        difficulty: roomDifficulty,
        ruleConfig: settings.ruleConfig,
      },
      {
        onSnapshot: (next) => {
          setSnapshot(next);
          setErrorMsg('');
        },
        onStatusChange: (st) => {
          setConnStatus(st);
        },
        onError: (msg) => {
          setErrorMsg(msg);
        },
      }
    );
    clientRef.current = client;
    client.connect();
  };

  const handleLeaveRoom = () => {
    clientRef.current?.disconnect();
    clientRef.current = null;
    setSnapshot(null);
    setConnStatus('idle');
    setSelectedCardId(null);
    onBackHome();
  };

  const handleCopyInvite = async () => {
    if (!snapshot) return;
    const base = `${window.location.origin}${window.location.pathname}`;
    const inviteUrl = `${base}?room=${snapshot.roomCode}`;
    const text = `来打衡阳十胡卡！房间号：${snapshot.roomCode}\n点击直达：${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTip('已复制邀请链接，发给微信好友即可进房');
      window.setTimeout(() => setCopiedTip(''), 2500);
    } catch {
      setCopiedTip(`房间号：${snapshot.roomCode}（长按复制）`);
    }
  };

  const handleOnlineAction = (action: PlayerAction) => {
    if (action.type === 'hu') playSound('hu', settings.soundEnabled);
    else if (action.type === 'discard') playSound('card', settings.soundEnabled);
    else if (action.type === 'pass') playSound('pass', settings.soundEnabled);
    else playSound('meld', settings.soundEnabled);

    setSelectedCardId(null);
    clientRef.current?.submitAction(action);
  };

  // 已开局 -> 渲染实时联机三人牌桌
  if (snapshot && snapshot.status === 'playing' && snapshot.gameState && snapshot.yourSeat !== null) {
    const statusText =
      connStatus === 'reconnecting'
        ? '网络波动，正在自动重连…'
        : errorMsg || snapshot.notice || undefined;

    return (
      <GameTable
        state={snapshot.gameState}
        viewerSeat={snapshot.yourSeat}
        roomBadge={`房 ${snapshot.roomCode}`}
        isOnline={true}
        selectedCardId={selectedCardId}
        onSelectCard={setSelectedCardId}
        onHumanAction={handleOnlineAction}
        onNextRound={() => clientRef.current?.nextRound()}
        onRestartRound={() => clientRef.current?.requestRoundControl('restart_round')}
        onAbandonRound={() => clientRef.current?.requestRoundControl('abandon_round')}
        pendingVote={snapshot.pendingVote}
        onVoteRoundControl={(accept) => clientRef.current?.voteRoundControl(accept)}
        onBackHome={handleLeaveRoom}
        onOpenRules={onOpenRules}
        canUndo={false}
        onUndo={() => {}}
        animationsEnabled={settings.animationsEnabled}
        soundEnabled={settings.soundEnabled}
        voiceEnabled={settings.voiceEnabled}
        bgmEnabled={settings.bgmEnabled}
        onToggleBgm={onToggleBgm}
        statusMessage={statusText}
      />
    );
  }

  // 等候室（已进入房间但尚未开局）
  if (snapshot && snapshot.status === 'waiting') {
    const isHost = snapshot.yourSeat === snapshot.hostSeat;
    const readyCount = snapshot.seats.filter((s) => s.kind !== 'empty').length;
    const humanCount = snapshot.seats.filter((s) => s.kind === 'human').length;

    return (
      <div className="page-container">
        <WaistBackButton onBackHome={handleLeaveRoom} />
        <header className="page-header">
          <button type="button" className="pill-btn" onClick={handleLeaveRoom}>
            退出房间
          </button>
          <h1 className="page-title">联机候战室</h1>
          <span className="huxi-badge">
            {connStatus === 'connected' ? '在线' : '重连中'}
          </span>
        </header>

        <div className="panel-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            房间号（{snapshot.mode === '2p_plus_ai' ? '2人好友 + 1 AI 补位' : '3人好友房'}
            {' · '}补位AI：{AI_DIFFICULTY_CONFIGS[snapshot.difficulty]?.label ?? '高手'}）
          </div>
          <div
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: 32,
              letterSpacing: 6,
              color: 'var(--gold-soft)',
              fontWeight: 700,
              margin: '6px 0 10px',
            }}
          >
            {snapshot.roomCode}
          </div>
          <button type="button" className="secondary-btn" onClick={handleCopyInvite}>
            一键复制邀请链接发给好友
          </button>
          {copiedTip && (
            <div style={{ fontSize: 12, color: '#7ce2a4', marginTop: 8 }}>
              {copiedTip}
            </div>
          )}
          {snapshot.notice && (
            <div style={{ fontSize: 12, color: 'var(--gold-soft)', marginTop: 8 }}>
              {snapshot.notice}
            </div>
          )}
        </div>

        <div className="panel-card">
          <div style={{ fontSize: 13, color: 'var(--gold-soft)', marginBottom: 8 }}>
            三人座位状态（{readyCount}/3）
          </div>
          {snapshot.seats.map((seat) => (
            <div key={seat.seat} className="setting-row">
              <span>
                座位 {seat.seat + 1} · {seat.name}
                {seat.seat === snapshot.hostSeat ? '（房主）' : ''}
                {seat.seat === snapshot.yourSeat ? '（你）' : ''}
              </span>
              <span
                style={{
                  fontSize: 12,
                  color:
                    seat.kind === 'empty'
                      ? 'var(--text-muted)'
                      : seat.kind === 'ai'
                        ? 'var(--gold-accent)'
                        : seat.connected
                          ? '#7ce2a4'
                          : '#ff8b80',
                }}
              >
                {seat.kind === 'empty'
                  ? '等待加入…'
                  : seat.kind === 'ai'
                    ? '服务端 AI 就绪'
                    : seat.connected
                      ? '已就绪'
                      : '离线重连中'}
              </span>
            </div>
          ))}
        </div>

        {errorMsg && (
          <div style={{ color: '#ff8b80', fontSize: 12, textAlign: 'center' }}>
            {errorMsg}
          </div>
        )}

        {isHost ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              className="primary-btn"
              disabled={readyCount < 3}
              onClick={() => clientRef.current?.startGame(false)}
            >
              {readyCount >= 3 ? '全员就绪 · 开始对局' : `等待好友加入（当前 ${humanCount} 位真人）`}
            </button>
            {readyCount < 3 && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => clientRef.current?.startGame(true)}
              >
                用 AI 补齐空位立即开局
              </button>
            )}
          </div>
        ) : (
          <div className="panel-card" style={{ textAlign: 'center', fontSize: 13, color: 'var(--gold-soft)' }}>
            等待房主开始对局…
          </div>
        )}
      </div>
    );
  }

  // 联机大厅（创建或加入房间）
  return (
    <div className="page-container">
      <WaistBackButton onBackHome={onBackHome} />
      <header className="page-header">
        <button type="button" className="pill-btn" onClick={onBackHome}>
          返回
        </button>
        <h1 className="page-title">好友在线对战</h1>
        <span style={{ width: 42 }} />
      </header>

      <div className="panel-card">
        <div style={{ fontSize: 13, color: 'var(--gold-soft)', marginBottom: 6 }}>
          你的牌桌昵称
        </div>
        <input
          type="text"
          className="setting-input"
          style={{ width: '100%', textAlign: 'left', padding: '10px 12px', fontSize: 15 }}
          maxLength={12}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="输入昵称"
        />
      </div>

      {/* 创建房间 */}
      <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ color: 'var(--gold-soft)', fontSize: 15 }}>创建好友房</strong>
        <div className="setting-row" style={{ padding: '4px 0' }}>
          <span>对局模式</span>
          <select
            className="setting-select"
            value={createMode}
            onChange={(e) => setCreateMode(e.target.value as RoomMode)}
          >
            <option value="2p_plus_ai">2 人好友 + 1 AI 补位（推荐）</option>
            <option value="3p_human">3 人纯真人好友局</option>
          </select>
        </div>
        <div className="setting-row" style={{ padding: '4px 0' }}>
          <div>
            <div>补位 AI 难度</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
              {AI_DIFFICULTY_CONFIGS[roomDifficulty]?.description}
            </div>
          </div>
          <select
            className="setting-select"
            value={roomDifficulty}
            onChange={(e) => setRoomDifficulty(e.target.value as AIDifficulty)}
          >
            {AI_DIFFICULTY_ORDER.map((diff) => (
              <option key={diff} value={diff}>
                {AI_DIFFICULTY_CONFIGS[diff].label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="primary-btn"
          disabled={connStatus === 'connecting'}
          onClick={() => connectToRoom(generateRoomCode(), createMode)}
        >
          {connStatus === 'connecting' ? '正在连接联机房间…' : '创建房间并生成邀请码'}
        </button>
      </div>

      {/* 加入房间 */}
      <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ color: 'var(--gold-soft)', fontSize: 15 }}>输入房间号加入</strong>
        <input
          type="text"
          className="setting-input"
          style={{
            width: '100%',
            padding: '10px 12px',
            fontSize: 18,
            letterSpacing: 4,
            textTransform: 'uppercase',
          }}
          maxLength={12}
          value={joinCodeInput}
          onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
          placeholder="输入 6 位房间号"
        />
        <button
          type="button"
          className="secondary-btn"
          disabled={connStatus === 'connecting' || joinCodeInput.trim().length < 4}
          onClick={() => connectToRoom(joinCodeInput)}
        >
          加入好友房间
        </button>
      </div>

      {errorMsg && (
        <div style={{ color: '#ff8b80', fontSize: 13, textAlign: 'center' }}>
          {errorMsg}
        </div>
      )}

      <div className="panel-card" style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
        说明：联机房间由 Cloudflare 权威服务端实时发牌与校验动作（防作弊、支持断线自动重连）。严格采用衡阳三人制十胡卡规则，两人游玩时由 AI 自动补位组成完整三人局。
      </div>
    </div>
  );
};
