import React from 'react';
import {
  calculateHuXi,
  formatCardLabel,
  getNextPlayer,
  type LegalAction,
  type PlayerAction,
  type PlayerIndex,
} from '../rules/hengyang';
import type { GameState } from '../engine';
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
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onHumanAction: (action: PlayerAction) => void;
  onNextRound: () => void;
  onBackHome: () => void;
  onOpenRules: () => void;
  canUndo: boolean;
  onUndo: () => void;
  animationsEnabled: boolean;
  statusMessage?: string;
}

export const GameTable: React.FC<GameTableProps> = ({
  state,
  viewerSeat = 0,
  roomBadge,
  selectedCardId,
  onSelectCard,
  onHumanAction,
  onNextRound,
  onBackHome,
  onOpenRules,
  canUndo,
  onUndo,
  animationsEnabled,
  statusMessage,
}) => {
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
    </div>
  );
};
