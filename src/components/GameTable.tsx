import React, { useEffect, useRef, useState } from 'react';
import {
  calculateHuXi,
  formatCardLabel,
  getNextPlayer,
  type LegalAction,
  type PlayerAction,
  type PlayerIndex,
} from '../rules/hengyang';
import type { GameState } from '../engine';
import type { RoundVoteState } from '../online/types';
import { playSound } from '../utils/sound';
import { announceAction, announceCard, getSeatVoicePitch } from '../utils/voice';
import { ActionPanel } from './ActionPanel';
import { CardView } from './Card';
import { MeldArea } from './MeldArea';
import { PlayerHand } from './PlayerHand';
import { PlayerSeat } from './PlayerSeat';
import { SettlementPanel } from './SettlementPanel';

export interface GameTableProps {
  state: GameState;
  viewerSeat?: PlayerIndex;
  roomBadge?: string;
  isOnline?: boolean;
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onHumanAction: (action: PlayerAction) => void;
  onNextRound: () => void;
  onRestartRound?: () => void;
  onAbandonRound?: () => void;
  pendingVote?: RoundVoteState | null;
  onVoteRoundControl?: (accept: boolean) => void;
  onBackHome: () => void;
  onOpenRules: () => void;
  canUndo: boolean;
  onUndo: () => void;
  animationsEnabled: boolean;
  soundEnabled?: boolean;
  voiceEnabled?: boolean;
  bgmEnabled?: boolean;
  onToggleBgm?: () => void;
  statusMessage?: string;
}

export const GameTable: React.FC<GameTableProps> = ({
  state,
  viewerSeat = 0,
  roomBadge,
  isOnline = false,
  selectedCardId,
  onSelectCard,
  onHumanAction,
  onNextRound,
  onRestartRound,
  onAbandonRound,
  pendingVote = null,
  onVoteRoundControl,
  onBackHome,
  onOpenRules,
  canUndo,
  onUndo,
  animationsEnabled,
  soundEnabled = true,
  voiceEnabled = true,
  bgmEnabled = true,
  onToggleBgm,
  statusMessage,
}) => {
  const [roundMenuOpen, setRoundMenuOpen] = useState(false);
  const [voteSecondsLeft, setVoteSecondsLeft] = useState(0);

  useEffect(() => {
    if (!pendingVote) {
      setVoteSecondsLeft(0);
      return;
    }
    const updateLeft = () => {
      const left = Math.max(0, Math.ceil((pendingVote.expiresAt - Date.now()) / 1000));
      setVoteSecondsLeft(left);
    };
    updateLeft();
    const timer = window.setInterval(updateLeft, 500);
    return () => window.clearInterval(timer);
  }, [pendingVote]);

  const nextSeat = getNextPlayer(viewerSeat);
  const prevSeat = getNextPlayer(nextSeat);

  const human = state.players[viewerSeat];
  const topOpponent = state.players[prevSeat];
  const midOpponent = state.players[nextSeat];

  const humanLegal = state.legalActionsByPlayer[viewerSeat];
  const canHumanDiscard =
    state.phase === 'await_discard' && state.currentTurnPlayer === viewerSeat;
  const humanHuXi = calculateHuXi(human, state.config);

  const pending = state.pendingCard;
  const lastLog = state.logs[state.logs.length - 1];

  // 统一监听最新日志事件，自动播报所有玩家（含 AI 与联机好友）的出牌语音与音效
  const lastProcessedLogCountRef = useRef<number>(state.logs.length);
  useEffect(() => {
    if (state.logs.length < lastProcessedLogCountRef.current) {
      lastProcessedLogCountRef.current = 0;
    }
    if (state.logs.length === lastProcessedLogCountRef.current) return;

    const latest = state.logs[state.logs.length - 1];
    lastProcessedLogCountRef.current = state.logs.length;
    if (!latest) return;

    const pitch = getSeatVoicePitch(latest.player);

    if (latest.action === 'discard' && latest.cardFace) {
      playSound('card', soundEnabled);
      announceCard(latest.cardFace, voiceEnabled, pitch);
    } else if (latest.action === 'draw') {
      playSound('draw', soundEnabled);
    } else if (latest.action === 'deal') {
      playSound('deal', soundEnabled);
    } else if (latest.action === 'peng' || latest.action === 'qia') {
      playSound('meld', soundEnabled);
      announceAction(latest.action, voiceEnabled, pitch);
    } else if (latest.action === 'xiao' || latest.action === 'pao' || latest.action === 'qing') {
      playSound('heavy_meld', soundEnabled);
      announceAction(latest.action, voiceEnabled, pitch);
    } else if (latest.action === 'hu') {
      playSound('hu', soundEnabled);
      const isSelfDraw = Boolean(state.settlement?.isSelfDraw);
      announceAction(isSelfDraw ? 'zi_mo' : 'hu', voiceEnabled, pitch);
    } else if (latest.action === 'round_end') {
      announceAction('draw_end', voiceEnabled, 1.0);
    }
  }, [state.logs, state.settlement?.isSelfDraw, soundEnabled, voiceEnabled]);

  // 轮到本机玩家出牌或可响应（碰/恰/胡）时播放清脆提示音
  const prevNeedActionRef = useRef<boolean>(false);
  useEffect(() => {
    const needAction = canHumanDiscard || humanLegal.length > 0;
    if (needAction && !prevNeedActionRef.current) {
      playSound('turn_prompt', soundEnabled);
    }
    prevNeedActionRef.current = needAction;
  }, [canHumanDiscard, humanLegal.length, soundEnabled]);

  return (
    <div className={`game-page ${animationsEnabled ? 'anim-enabled' : ''}`}>
      {/* 顶栏 */}
      <header className="game-topbar">
        <div className="topbar-left">
          <button type="button" className="pill-btn" onClick={onBackHome}>
            大厅
          </button>
          <span className="round-badge">
            第 {state.roundNumber} 局
            {roomBadge ? ` · ${roomBadge}` : state.practiceMode ? ' · 练习' : ''}
          </span>
        </div>
        <div className="topbar-right">
          {onToggleBgm && (
            <button
              type="button"
              className="pill-btn"
              onClick={onToggleBgm}
              aria-label="切换背景音乐"
            >
              {bgmEnabled ? '乐开' : '乐关'}
            </button>
          )}
          {state.practiceMode && (
            <button
              type="button"
              className="pill-btn"
              disabled={!canUndo}
              onClick={onUndo}
            >
              悔棋
            </button>
          )}
          {(onRestartRound || onAbandonRound) && (
            <button
              type="button"
              className="pill-btn"
              onClick={() => setRoundMenuOpen(true)}
            >
              本局
            </button>
          )}
          <button type="button" className="pill-btn" onClick={onOpenRules}>
            规则
          </button>
        </div>
      </header>

      {/* 顶部：上家对手 */}
      <PlayerSeat
        player={topOpponent}
        isDealer={state.dealer === topOpponent.id}
        isCurrentTurn={state.currentTurnPlayer === topOpponent.id}
        config={state.config}
      />

      {/* 中间偏上：牌墩、庄家示众牌、当前动作牌与回合提示 */}
      <section className="center-arena" aria-label="牌桌中央">
        <div className="arena-row">
          <div className="deck-widget">
            <div className="deck-stack">
              <span style={{ fontSize: 10, opacity: 0.75 }}>牌墩</span>
              <span className="deck-count-num">{state.drawPile.length}</span>
            </div>
            <span>余 {state.drawPile.length} 张</span>
          </div>

          <div className="pending-spotlight">
            {pending ? (
              <>
                <span className="pending-caption">
                  {state.players[pending.fromPlayer].name}
                  {pending.source === 'self_draw' ? ' 摸牌' : ' 打出'}
                  {pending.isLastDeckCard ? ' · 海底' : ''}
                </span>
                <CardView
                  card={pending.card}
                  size="lg"
                  highlighted
                  animatePop={animationsEnabled}
                />
              </>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                {state.phase === 'await_discard'
                  ? `等待 ${state.players[state.currentTurnPlayer].name} 出牌`
                  : '对局进行中'}
              </div>
            )}
          </div>

          <div className="dealer-shown-widget">
            <span>庄家示众</span>
            <CardView card={state.dealerShownCard} size="sm" />
            <span>{formatCardLabel(state.dealerShownCard.face)}</span>
          </div>
        </div>

        <div className="turn-banner">
          {statusMessage || lastLog?.detail || `当前轮到 ${state.players[state.currentTurnPlayer].name}`}
        </div>
      </section>

      {/* 中间偏下：下家对手 */}
      <PlayerSeat
        player={midOpponent}
        isDealer={state.dealer === midOpponent.id}
        isCurrentTurn={state.currentTurnPlayer === midOpponent.id}
        config={state.config}
      />

      {/* 底部：当前视角真人玩家状态栏、公开牌组、操作区、竖列手牌 */}
      <section className="human-area">
        <div className="human-status-row">
          <div className="seat-name-group">
            {state.dealer === viewerSeat && <span className="dealer-seal">庄</span>}
            <span>{human.name}</span>
            <span className="seat-score">
              {human.score >= 0 ? `+${human.score}` : human.score} 分
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="huxi-badge">
              胡息 {humanHuXi} / {state.config.minHuXi}
            </span>
            {human.discards.length > 0 && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                已打 {human.discards.length}
              </span>
            )}
          </div>
        </div>

        {human.melds.length > 0 && (
          <MeldArea
            melds={human.melds}
            config={state.config}
            isOwnerView={true}
            cardSize="xs"
          />
        )}

        <ActionPanel
          viewerSeat={viewerSeat}
          legalActions={humanLegal as LegalAction[]}
          canDiscard={canHumanDiscard}
          selectedCardId={selectedCardId}
          pendingCard={pending?.card}
          onAction={(act) => {
            onSelectCard(null);
            onHumanAction(act);
          }}
        />

        <PlayerHand
          cards={human.hand}
          canDiscard={canHumanDiscard}
          selectedCardId={selectedCardId}
          onSelectCard={onSelectCard}
          onDiscardCard={(cardId) =>
            onHumanAction({ player: viewerSeat, type: 'discard', cardId })
          }
        />
      </section>

      {state.settlement && (
        <SettlementPanel
          settlement={state.settlement}
          players={state.players}
          config={state.config}
          onNextRound={onNextRound}
          onBackHome={onBackHome}
        />
      )}

      {/* 本局管理弹窗（重新开始本局 / 放弃本局） */}
      {roundMenuOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="本局操作"
          onClick={() => setRoundMenuOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">本局操作 · 第 {state.roundNumber} 局</h2>
            <p
              style={{
                margin: '0 0 14px',
                fontSize: 12,
                color: 'var(--text-muted)',
                textAlign: 'center',
                lineHeight: 1.6,
              }}
            >
              {isOnline
                ? '联机模式需在线真人投票同意（AI 自动同意，30 秒超时默认同意）。'
                : '本局尚未结束，重开或放弃均不计入胜负战绩。'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {onRestartRound && (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => {
                    setRoundMenuOpen(false);
                    onRestartRound();
                  }}
                >
                  <div>重新开始本局</div>
                  <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.88, marginTop: 3 }}>
                    保留第 {state.roundNumber} 局与庄家，重新洗牌发牌
                  </div>
                </button>
              )}
              {onAbandonRound && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setRoundMenuOpen(false);
                    onAbandonRound();
                  }}
                >
                  <div>放弃本局</div>
                  <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.8, marginTop: 3 }}>
                    {isOnline
                      ? '结束本局，全员退回联机候战室（保留房间与座位）'
                      : '作废当前进度并返回首页大厅'}
                  </div>
                </button>
              )}
              <button
                type="button"
                className="pill-btn"
                style={{ width: '100%', padding: '10px 14px', fontSize: 14 }}
                onClick={() => setRoundMenuOpen(false)}
              >
                继续打牌
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 联机投票弹窗（30 秒倒计时） */}
      {pendingVote && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="本局投票"
        >
          <div className="modal-card">
            <h2 className="modal-title">
              {pendingVote.action === 'restart_round'
                ? '投票：重新开始本局'
                : '投票：放弃本局'}
            </h2>
            <p
              style={{
                margin: '0 0 12px',
                fontSize: 13,
                color: 'var(--text-main)',
                textAlign: 'center',
                lineHeight: 1.6,
              }}
            >
              <strong>{pendingVote.initiatorName}</strong> 申请
              {pendingVote.action === 'restart_round'
                ? '作废本局并重新洗牌发牌'
                : '放弃本局并返回联机候战室'}
              <br />
              <span style={{ fontSize: 12, color: 'var(--gold-soft)' }}>
                剩余 {voteSecondsLeft} 秒（超时自动同意）
              </span>
            </p>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                marginBottom: 14,
              }}
            >
              {([0, 1, 2] as PlayerIndex[]).map((pIdx) => {
                const p = state.players[pIdx];
                const agreed = pendingVote.votes[pIdx] === 'agree';
                return (
                  <div
                    key={pIdx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(18, 12, 8, 0.65)',
                      border: '1px solid rgba(212, 170, 90, 0.22)',
                      fontSize: 13,
                    }}
                  >
                    <span>
                      {p.name}
                      {pIdx === viewerSeat ? '（你）' : ''}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: agreed ? '#7ce2a4' : 'var(--gold-soft)',
                      }}
                    >
                      {agreed ? '已同意' : '待表决'}
                    </span>
                  </div>
                );
              })}
            </div>

            {pendingVote.votes[viewerSeat] === 'pending' && onVoteRoundControl ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onVoteRoundControl(false)}
                >
                  拒绝
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onVoteRoundControl(true)}
                >
                  同意
                </button>
              </div>
            ) : (
              <div
                style={{
                  textAlign: 'center',
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  padding: '6px 0',
                }}
              >
                你已同意，正在等待其他在线好友表决…
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
