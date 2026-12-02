import React, { useMemo, useState } from 'react';
import { CardView } from '../components/Card';
import { MeldArea } from '../components/MeldArea';
import { WaistBackButton } from '../components/WaistBackButton';
import { ReplayEngine } from '../engine';
import type { PlayerStatistics, StoredGameRecord } from '../storage';

export interface HistoryPageProps {
  stats: PlayerStatistics;
  records: StoredGameRecord[];
  onBack: () => void;
  onResetStats: () => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  stats,
  records,
  onBack,
  onResetStats,
}) => {
  const [activeReplayRecord, setActiveReplayRecord] = useState<StoredGameRecord | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);

  const replayEngine = useMemo(() => {
    if (!activeReplayRecord) return null;
    return new ReplayEngine({
      id: activeReplayRecord.id,
      seed: activeReplayRecord.seed,
      roundNumber: activeReplayRecord.roundNumber,
      dealer: activeReplayRecord.dealer,
      config: activeReplayRecord.config,
      playerNames: activeReplayRecord.playerNames,
      steps: activeReplayRecord.steps,
    });
  }, [activeReplayRecord]);

  const currentFrame = replayEngine ? replayEngine.getFrame(frameIndex) : null;
  const totalFrames = replayEngine ? replayEngine.getTotalFrames() : 0;

  return (
    <div className="page-container">
      <WaistBackButton onBackHome={onBack} />
      <header className="page-header">
        <button type="button" className="pill-btn" onClick={onBack}>
          返回
        </button>
        <h1 className="page-title">历史战绩与牌局回放</h1>
        <button type="button" className="pill-btn" onClick={onResetStats}>
          清空统计
        </button>
      </header>

      {/* 战绩总览 */}
      <div className="panel-card">
        <div className="stats-row" style={{ marginBottom: 8 }}>
          <div className="stat-item">
            <div className="stat-val">{stats.totalGames}</div>
            <div className="stat-lbl">总局数</div>
          </div>
          <div className="stat-item">
            <div className="stat-val">
              {stats.wins}/{stats.losses}/{stats.draws}
            </div>
            <div className="stat-lbl">胜/负/平</div>
          </div>
          <div className="stat-item">
            <div className="stat-val">{stats.totalScore}</div>
            <div className="stat-lbl">累计得分</div>
          </div>
        </div>

        <div className="stats-row">
          <div className="stat-item">
            <div className="stat-val">{stats.ziMoCount}</div>
            <div className="stat-lbl">自摸次数</div>
          </div>
          <div className="stat-item">
            <div className="stat-val">{stats.fangPaoCount}</div>
            <div className="stat-lbl">放炮次数</div>
          </div>
          <div className="stat-item">
            <div className="stat-val">
              {stats.hongHuCount}/{stats.heiHuCount}/{stats.dianHuCount}
            </div>
            <div className="stat-lbl">红/黑/点胡</div>
          </div>
        </div>
      </div>

      {/* 回放播放器 */}
      {activeReplayRecord && currentFrame && (
        <div className="panel-card" style={{ borderColor: 'var(--gold-accent)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>
              回放：第 {activeReplayRecord.roundNumber} 局（步骤 {frameIndex + 1}/{totalFrames}）
            </strong>
            <button
              type="button"
              className="pill-btn"
              onClick={() => {
                setActiveReplayRecord(null);
                setFrameIndex(0);
              }}
            >
              关闭
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <button
              type="button"
              className="pill-btn"
              disabled={frameIndex <= 0}
              onClick={() => setFrameIndex(0)}
            >
              开局
            </button>
            <button
              type="button"
              className="pill-btn"
              disabled={frameIndex <= 0}
              onClick={() => setFrameIndex((v) => Math.max(0, v - 1))}
            >
              上一步
            </button>
            <button
              type="button"
              className="pill-btn"
              disabled={frameIndex >= totalFrames - 1}
              onClick={() => setFrameIndex((v) => Math.min(totalFrames - 1, v + 1))}
            >
              下一步
            </button>
            <button
              type="button"
              className="pill-btn"
              disabled={frameIndex >= totalFrames - 1}
              onClick={() => setFrameIndex(totalFrames - 1)}
            >
              终局
            </button>
          </div>

          <div style={{ fontSize: 12, color: 'var(--gold-soft)', marginBottom: 8 }}>
            {currentFrame.logs[currentFrame.logs.length - 1]?.detail ?? '开局状态'} · 牌墩余 {currentFrame.drawPile.length} 张
          </div>

          {currentFrame.players.map((p) => (
            <div
              key={p.id}
              style={{
                padding: '6px 0',
                borderTop: '1px solid rgba(212,170,90,0.15)',
                fontSize: 12,
              }}
            >
              <div style={{ marginBottom: 4 }}>
                <strong>{p.name}</strong>
                {currentFrame.dealer === p.id ? '（庄）' : ''} · 手牌 {p.hand.length} 张
              </div>
              <MeldArea
                melds={p.melds}
                config={currentFrame.config}
                isOwnerView={true}
                cardSize="xs"
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginTop: 4 }}>
                {p.hand.map((c) => (
                  <CardView key={c.cardId} card={c} size="xs" />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 最近牌局列表 */}
      <div className="panel-card">
        <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>
          最近完整牌局记录（{records.length} 局）
        </strong>

        {records.length === 0 ? (
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
            暂无历史牌局记录，完成一局后将自动保存在本地 IndexedDB。
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {records.map((rec) => {
              const humanDelta = rec.settlement.playerDeltas[0];
              return (
                <div
                  key={rec.id}
                  style={{
                    background: 'rgba(18, 12, 8, 0.72)',
                    border: '1px solid rgba(212,170,90,0.22)',
                    borderRadius: 8,
                    padding: 10,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'var(--gold-soft)', fontWeight: 600 }}>
                      第 {rec.roundNumber} 局 · {rec.settlement.isDraw ? '流局' : `${rec.settlement.huXi}胡`}
                    </span>
                    <span
                      style={{
                        fontWeight: 700,
                        color:
                          humanDelta > 0
                            ? '#7ce2a4'
                            : humanDelta < 0
                              ? '#ff8b80'
                              : 'var(--text-muted)',
                      }}
                    >
                      {humanDelta > 0 ? `+${humanDelta}` : humanDelta} 分
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {rec.settlement.summary}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {new Date(rec.finishedAt).toLocaleString()} · 种子 {rec.seed.slice(0, 12)}
                    </span>
                    <button
                      type="button"
                      className="pill-btn"
                      onClick={() => {
                        setActiveReplayRecord(rec);
                        setFrameIndex(0);
                      }}
                    >
                      回放牌局
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
