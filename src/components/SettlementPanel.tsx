import React from 'react';
import {
  formatCardLabel,
  type HengyangRuleConfig,
  type PlayerState,
  type RoundSettlement,
} from '../rules/hengyang';
import { CardView } from './Card';
import { MeldArea } from './MeldArea';

export interface SettlementPanelProps {
  settlement: RoundSettlement;
  players: readonly [PlayerState, PlayerState, PlayerState];
  config: HengyangRuleConfig;
  onNextRound: () => void;
  onBackHome: () => void;
}

export const SettlementPanel: React.FC<SettlementPanelProps> = ({
  settlement,
  players,
  config,
  onNextRound,
  onBackHome,
}) => {
  const winnerName =
    settlement.winner !== undefined ? players[settlement.winner].name : '流局';

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <h2 className="modal-title">
          {settlement.isDraw ? '本局流局（荒庄）' : `${winnerName} 胡牌！`}
        </h2>

        <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--gold-soft)', margin: '0 0 12px' }}>
          {settlement.summary}
        </p>

        {!settlement.isDraw && (
          <>
            <div className="stats-row" style={{ marginBottom: 12 }}>
              <div className="stat-item">
                <div className="stat-val">{settlement.huXi}</div>
                <div className="stat-lbl">总胡息</div>
              </div>
              <div className="stat-item">
                <div className="stat-val">
                  {settlement.baseTun}
                  {settlement.xingInfo && settlement.xingInfo.bonusTun > 0
                    ? `+${settlement.xingInfo.bonusTun}`
                    : ''}
                </div>
                <div className="stat-lbl">囤数（基础+醒）</div>
              </div>
              <div className="stat-item">
                <div className="stat-val">×{settlement.totalMultiplier}</div>
                <div className="stat-lbl">名堂倍数</div>
              </div>
            </div>

            {settlement.mingTang.length > 0 && (
              <div className="panel-card" style={{ marginBottom: 10, padding: 10 }}>
                <div style={{ fontSize: 12, color: 'var(--gold-accent)', marginBottom: 6 }}>
                  名堂明细
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {settlement.mingTang.map((mt) => (
                    <span
                      key={mt.key}
                      style={{
                        fontSize: 12,
                        padding: '3px 8px',
                        borderRadius: 6,
                        background: 'rgba(185, 36, 28, 0.35)',
                        border: '1px solid var(--gold-accent)',
                        color: 'var(--gold-soft)',
                      }}
                    >
                      {mt.name} ×{mt.multiplier}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {settlement.xingInfo && settlement.xingInfo.mode !== 'none' && (
              <div className="panel-card" style={{ marginBottom: 10, padding: 10, fontSize: 12 }}>
                <div style={{ color: 'var(--gold-accent)', marginBottom: 4 }}>醒牌明细</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {settlement.xingInfo.revealedCard && (
                    <CardView card={settlement.xingInfo.revealedCard} size="xs" highlighted />
                  )}
                  <span>{settlement.xingInfo.description}</span>
                </div>
              </div>
            )}

            {settlement.winningCombination && (
              <div className="panel-card" style={{ marginBottom: 10, padding: 10 }}>
                <div style={{ fontSize: 12, color: 'var(--gold-accent)', marginBottom: 6 }}>
                  胡牌牌型展示（红字 {settlement.winningCombination.redCardCount} 张）
                </div>
                <MeldArea
                  melds={settlement.winningCombination.melds}
                  config={config}
                  isOwnerView={true}
                  cardSize="xs"
                />
                {settlement.winningCombination.pair && (
                  <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>将牌：</span>
                    {settlement.winningCombination.pair.map((c) => (
                      <CardView key={c.cardId} card={c} size="xs" />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="panel-card" style={{ marginBottom: 14, padding: 10 }}>
          <div style={{ fontSize: 12, color: 'var(--gold-accent)', marginBottom: 6 }}>
            本局得分变化（下局庄家：{players[settlement.nextDealer].name}）
          </div>
          {players.map((p, idx) => {
            const delta = settlement.playerDeltas[idx];
            return (
              <div key={p.id} className="setting-row" style={{ padding: '6px 0' }}>
                <span>
                  {p.name}
                  {settlement.paoPayer === p.id ? '（点炮）' : ''}
                  {settlement.winner === p.id ? '（赢家）' : ''}
                </span>
                <span
                  style={{
                    fontWeight: 700,
                    color:
                      delta > 0 ? '#7ce2a4' : delta < 0 ? '#ff8b80' : 'var(--text-muted)',
                  }}
                >
                  {delta > 0 ? `+${delta}` : delta} （累计 {p.score}）
                </span>
              </div>
            );
          })}
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
            牌局种子：{settlement.seed}
            {settlement.winningCombination?.winningCard
              ? ` · 终张 ${formatCardLabel(settlement.winningCombination.winningCard.face)}`
              : ''}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" className="primary-btn" onClick={onNextRound}>
            下一局（自动轮庄）
          </button>
          <button type="button" className="secondary-btn" onClick={onBackHome}>
            返回大厅
          </button>
        </div>
      </div>
    </div>
  );
};
