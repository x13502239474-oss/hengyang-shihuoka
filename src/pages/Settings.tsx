import React from 'react';
import { AI_DIFFICULTY_CONFIGS, AI_DIFFICULTY_ORDER } from '../ai';
import { WaistBackButton } from '../components/WaistBackButton';
import {
  DEFAULT_HENGYANG_CONFIG,
  cloneRuleConfig,
  type AIDifficulty,
  type HengyangRuleConfig,
} from '../rules/hengyang';
import type { AppSettings } from '../storage';

export interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onBack: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onUpdateSettings,
  onBack,
}) => {
  const cfg = settings.ruleConfig;

  const updateRule = (patch: Partial<HengyangRuleConfig>) => {
    onUpdateSettings({
      ...settings,
      ruleConfig: cloneRuleConfig({ ...cfg, ...patch }),
    });
  };

  const updateTunExact = (huXiKey: number, val: number) => {
    const safeVal = Math.max(1, Math.min(20, Math.floor(val) || 1));
    onUpdateSettings({
      ...settings,
      ruleConfig: cloneRuleConfig({
        ...cfg,
        tunTable: {
          ...cfg.tunTable,
          exactTable: {
            ...cfg.tunTable.exactTable,
            [huXiKey]: safeVal,
          },
        },
      }),
    });
  };

  const handleResetDefaults = () => {
    onUpdateSettings({
      ...settings,
      ruleConfig: cloneRuleConfig(DEFAULT_HENGYANG_CONFIG),
    });
  };

  return (
    <div className="page-container">
      <WaistBackButton onBackHome={onBack} />
      <header className="page-header">
        <button type="button" className="pill-btn" onClick={onBack}>
          返回
        </button>
        <h1 className="page-title">设置与规则配置中心</h1>
        <button type="button" className="pill-btn" onClick={handleResetDefaults}>
          恢复默认
        </button>
      </header>

      {/* 对局体验设置 */}
      <div className="panel-card">
        <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>基础体验与 AI 五档难度</strong>

        <div className="setting-row">
          <div>
            <div>AI 难度</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
              {AI_DIFFICULTY_CONFIGS[settings.difficulty]?.description}
            </div>
          </div>
          <select
            className="setting-select"
            value={settings.difficulty}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                difficulty: e.target.value as AIDifficulty,
              })
            }
          >
            {AI_DIFFICULTY_ORDER.map((diff) => (
              <option key={diff} value={diff}>
                {AI_DIFFICULTY_CONFIGS[diff].label}
              </option>
            ))}
          </select>
        </div>

        <div className="setting-row">
          <span>练习模式（允许悔棋，正式模式关闭）</span>
          <input
            type="checkbox"
            checked={settings.practiceMode}
            onChange={(e) =>
              onUpdateSettings({ ...settings, practiceMode: e.target.checked })
            }
          />
        </div>

        <div className="setting-row">
          <span>启用牌桌动画</span>
          <input
            type="checkbox"
            checked={settings.animationsEnabled}
            onChange={(e) =>
              onUpdateSettings({ ...settings, animationsEnabled: e.target.checked })
            }
          />
        </div>

        <div className="setting-row">
          <span>启用纸牌音效与出牌提示音</span>
          <input
            type="checkbox"
            checked={settings.soundEnabled}
            onChange={(e) =>
              onUpdateSettings({ ...settings, soundEnabled: e.target.checked })
            }
          />
        </div>

        <div className="setting-row">
          <span>启用出牌与动作语音播报</span>
          <input
            type="checkbox"
            checked={settings.voiceEnabled}
            onChange={(e) =>
              onUpdateSettings({ ...settings, voiceEnabled: e.target.checked })
            }
          />
        </div>

        <div className="setting-row">
          <span>启用传统五声背景音乐</span>
          <input
            type="checkbox"
            checked={settings.bgmEnabled}
            onChange={(e) =>
              onUpdateSettings({ ...settings, bgmEnabled: e.target.checked })
            }
          />
        </div>
      </div>

      {/* 核心规则配置 */}
      <div className="panel-card">
        <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>
          衡阳十胡卡规则配置（{cfg.version}）
        </strong>

        <div className="setting-row">
          <span>起胡门槛（胡息）</span>
          <input
            type="number"
            className="setting-input"
            value={cfg.minHuXi}
            min={6}
            max={20}
            onChange={(e) => updateRule({ minHuXi: Number(e.target.value) || 10 })}
          />
        </div>

        <div className="setting-row">
          <span>
            囤数查表：10胡 / 11胡 / 12胡 / 15胡
            <span className="tag-pending">待确认</span>
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            {[10, 11, 12, 15].map((h) => (
              <input
                key={h}
                type="number"
                className="setting-input"
                style={{ width: 42, padding: '4px 2px' }}
                title={`${h}胡对应囤数`}
                value={cfg.tunTable.exactTable[h] ?? 1}
                onChange={(e) => updateTunExact(h, Number(e.target.value))}
              />
            ))}
          </div>
        </div>

        <div className="setting-row">
          <span>
            醒牌模式
            <span className="tag-pending">待确认</span>
          </span>
          <select
            className="setting-select"
            value={cfg.xingMode}
            onChange={(e) =>
              updateRule({ xingMode: e.target.value as HengyangRuleConfig['xingMode'] })
            }
          >
            <option value="fan_xing">翻醒（翻出下张为醒）</option>
            <option value="sui_xing">随醒（胡牌张为醒）</option>
            <option value="none">不计醒牌</option>
          </select>
        </div>

        <div className="setting-row">
          <span>放炮出两个人的钱</span>
          <input
            type="checkbox"
            checked={cfg.fangPaoPaysTwoPlayers}
            onChange={(e) => updateRule({ fangPaoPaysTwoPlayers: e.target.checked })}
          />
        </div>

        <div className="setting-row">
          <span>
            一炮多响处理
            <span className="tag-pending">待确认</span>
          </span>
          <select
            className="setting-select"
            value={cfg.multiHuMode}
            onChange={(e) =>
              updateRule({
                multiHuMode: e.target.value as HengyangRuleConfig['multiHuMode'],
              })
            }
          >
            <option value="counter_clockwise_nearest">逆时针最近家优先</option>
            <option value="all_winners">记录多家同胡</option>
          </select>
        </div>

        <div className="setting-row">
          <span>笑 / 跑 / 倾强制执行（地道规则）</span>
          <input
            type="checkbox"
            checked={cfg.mandatoryXiao && cfg.mandatoryPao && cfg.mandatoryQing}
            onChange={(e) =>
              updateRule({
                mandatoryXiao: e.target.checked,
                mandatoryPao: e.target.checked,
                mandatoryQing: e.target.checked,
              })
            }
          />
        </div>

        <div className="setting-row">
          <span>
            恰牌启用比牌（下火）约束
            <span className="tag-pending">待确认</span>
          </span>
          <input
            type="checkbox"
            checked={cfg.qiaRequireBiPai}
            onChange={(e) => updateRule({ qiaRequireBiPai: e.target.checked })}
          />
        </div>

        <div className="setting-row">
          <span>启用臭牌（臭碰/臭恰）限制</span>
          <input
            type="checkbox"
            checked={cfg.enableChouPaiPeng && cfg.enableChouPaiQia}
            onChange={(e) =>
              updateRule({
                enableChouPaiPeng: e.target.checked,
                enableChouPaiQia: e.target.checked,
              })
            }
          />
        </div>

        <div className="setting-row">
          <span>启用过张子（过胡）限制</span>
          <input
            type="checkbox"
            checked={cfg.enableGuoZhangHu}
            onChange={(e) => updateRule({ enableGuoZhangHu: e.target.checked })}
          />
        </div>

        <div className="setting-row">
          <span>庄家轮换方式</span>
          <select
            className="setting-select"
            value={cfg.dealerRotation}
            onChange={(e) =>
              updateRule({
                dealerRotation: e.target.value as HengyangRuleConfig['dealerRotation'],
              })
            }
          >
            <option value="winner_stays_else_next">胡牌坐庄（流局下家）</option>
            <option value="always_next">每局固定轮换下家</option>
          </select>
        </div>
      </div>

      {/* 名堂番数配置 */}
      <div className="panel-card">
        <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>名堂番数与倍数</strong>

        <div className="setting-row">
          <span>自摸倍数</span>
          <input
            type="number"
            className="setting-input"
            value={cfg.ziMoMultiplier}
            min={1}
            max={10}
            onChange={(e) => updateRule({ ziMoMultiplier: Number(e.target.value) || 2 })}
          />
        </div>
        <div className="setting-row">
          <span>点胡番数（1张红字）</span>
          <input
            type="number"
            className="setting-input"
            value={cfg.dianHuMultiplier}
            min={1}
            max={10}
            onChange={(e) => updateRule({ dianHuMultiplier: Number(e.target.value) || 3 })}
          />
        </div>
        <div className="setting-row">
          <span>黑胡番数（0张红字）</span>
          <input
            type="number"
            className="setting-input"
            value={cfg.heiHuMultiplier}
            min={1}
            max={10}
            onChange={(e) => updateRule({ heiHuMultiplier: Number(e.target.value) || 5 })}
          />
        </div>
        <div className="setting-row">
          <span>红胡倍数（10红 / 13红）</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="number"
              className="setting-input"
              style={{ width: 54 }}
              value={cfg.hongHuMultiplier}
              onChange={(e) => updateRule({ hongHuMultiplier: Number(e.target.value) || 2 })}
            />
            <input
              type="number"
              className="setting-input"
              style={{ width: 54 }}
              value={cfg.hongHuBigMultiplier}
              onChange={(e) => updateRule({ hongHuBigMultiplier: Number(e.target.value) || 5 })}
            />
          </div>
        </div>
        <div className="setting-row">
          <span>天胡 / 地胡 / 地到底番数</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              type="number"
              className="setting-input"
              style={{ width: 46 }}
              value={cfg.tianHuMultiplier}
              onChange={(e) => updateRule({ tianHuMultiplier: Number(e.target.value) || 5 })}
            />
            <input
              type="number"
              className="setting-input"
              style={{ width: 46 }}
              value={cfg.diHuMultiplier}
              onChange={(e) => updateRule({ diHuMultiplier: Number(e.target.value) || 5 })}
            />
            <input
              type="number"
              className="setting-input"
              style={{ width: 46 }}
              value={cfg.diDaoDiMultiplier}
              onChange={(e) => updateRule({ diDaoDiMultiplier: Number(e.target.value) || 5 })}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
