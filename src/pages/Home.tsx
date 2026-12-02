import React from 'react';
import type { PlayerStatistics, StoredGameRecord } from '../storage';
import type { AIDifficulty } from '../rules/hengyang';

export type PageRoute =
  | 'home'
  | 'game'
  | 'online'
  | 'rules'
  | 'guide'
  | 'history'
  | 'settings';

export interface HomePageProps {
  stats: PlayerStatistics;
  recentRecords: StoredGameRecord[];
  hasActiveGame: boolean;
  difficulty: AIDifficulty;
  practiceMode: boolean;
  onStartNewGame: () => void;
  onContinueGame: () => void;
  onNavigate: (route: PageRoute) => void;
}

const DIFF_LABEL: Record<AIDifficulty, string> = {
  novice: '新手',
  easy: '入门',
  normal: '进阶',
  hard: '高手',
  master: '大师',
};

export const HomePage: React.FC<HomePageProps> = ({
  stats,
  recentRecords,
  hasActiveGame,
  difficulty,
  practiceMode,
  onStartNewGame,
  onContinueGame,
  onNavigate,
}) => {
  const winRate =
    stats.totalGames > 0
      ? `${((stats.wins / stats.totalGames) * 100).toFixed(0)}%`
      : '0%';

  return (
    <div className="page-container">
      <div
        className="panel-card"
        style={{
          textAlign: 'center',
          padding: '22px 16px',
          background:
            'radial-gradient(circle at 50% 0%, rgba(185, 36, 28, 0.28) 0%, rgba(28, 19, 12, 0.92) 72%)',
        }}
      >
        <img
          src="./icons/icon-192.png"
          alt="衡阳十胡卡 Logo"
          width={68}
          height={68}
          style={{
            borderRadius: 16,
            marginBottom: 10,
            boxShadow: '0 6px 18px rgba(0,0,0,0.55)',
            border: '1px solid rgba(212,170,90,0.45)',
          }}
        />
        <br />
        <div
          style={{
            display: 'inline-block',
            border: '1px solid var(--gold-accent)',
            borderRadius: 999,
            padding: '2px 12px',
            fontSize: 11,
            color: 'var(--gold-soft)',
            marginBottom: 8,
          }}
        >
          三人制 · 80张传统字牌 · 离线可玩
        </div>
        <h1
          style={{
            margin: '0 0 6px',
            fontFamily: 'var(--font-serif)',
            fontSize: 30,
            letterSpacing: 4,
            color: 'var(--gold-soft)',
          }}
        >
          衡阳十胡卡
        </h1>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
          10胡起胡 · 庄21闲20墩19 · 稳健与进攻双本地AI（{DIFF_LABEL[difficulty]}
          {practiceMode ? ' · 练习模式' : ''}）
        </p>
      </div>

      {/* 主操作 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {hasActiveGame && (
          <button type="button" className="primary-btn" onClick={onContinueGame}>
            继续上次对局
          </button>
        )}
        <button
          type="button"
          className={hasActiveGame ? 'secondary-btn' : 'primary-btn'}
          onClick={onStartNewGame}
        >
          {hasActiveGame ? '开始单机新局' : '单机游戏（离线）'}
        </button>
        <button
          type="button"
          className="secondary-btn"
          style={{
            background: 'linear-gradient(145deg, rgba(44, 122, 91, 0.85) 0%, rgba(25, 77, 56, 0.92) 100%)',
            borderColor: 'var(--gold-accent)',
            color: '#fff6e0',
          }}
          onClick={() => onNavigate('online')}
        >
          好友在线对战（2人+AI / 3人）
        </button>
      </div>

      {/* 战绩概览 */}
      <div className="panel-card">
        <div style={{ fontSize: 12, color: 'var(--gold-accent)', marginBottom: 8 }}>
          累计战绩
        </div>
        <div className="stats-row">
          <div className="stat-item">
            <div className="stat-val">{stats.totalGames}</div>
            <div className="stat-lbl">累计局数</div>
          </div>
          <div className="stat-item">
            <div className="stat-val">{winRate}</div>
            <div className="stat-lbl">胜率</div>
          </div>
          <div className="stat-item">
            <div className="stat-val">
              {stats.totalScore >= 0 ? `+${stats.totalScore}` : stats.totalScore}
            </div>
            <div className="stat-lbl">累计得分</div>
          </div>
        </div>

        {recentRecords.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
            最近一局：{recentRecords[0].settlement.summary}
          </div>
        )}
      </div>

      {/* 功能入口 */}
      <div className="nav-grid">
        <button
          type="button"
          className="secondary-btn"
          onClick={() => onNavigate('rules')}
        >
          游戏规则
        </button>
        <button
          type="button"
          className="secondary-btn"
          onClick={() => onNavigate('guide')}
        >
          牌型图鉴
        </button>
        <button
          type="button"
          className="secondary-btn"
          onClick={() => onNavigate('history')}
        >
          历史战绩与回放
        </button>
        <button
          type="button"
          className="secondary-btn"
          onClick={() => onNavigate('settings')}
        >
          设置与规则配置
        </button>
      </div>
    </div>
  );
};
