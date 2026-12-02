import React from 'react';
import { CardView } from '../components/Card';
import { WaistBackButton } from '../components/WaistBackButton';
import { BIG_FACES, SMALL_FACES, createCard, type FaceCode } from '../rules/hengyang';

export interface CardGuidePageProps {
  onBack: () => void;
}

function demoCards(faces: FaceCode[]) {
  return faces.map((f, idx) => createCard(f, (idx % 4) as 0 | 1 | 2 | 3));
}

const PATTERN_EXAMPLES: {
  title: string;
  huXi: string;
  desc: string;
  faces: FaceCode[];
  faceDownCount?: number;
}[] = [
  {
    title: '碰（大字 3胡 / 小字 1胡）',
    huXi: '大3胡 / 小1胡',
    desc: '手中有两张相同牌，他人打出或摸出第三张时碰出，三张全亮。',
    faces: ['B5', 'B5', 'B5'],
  },
  {
    title: '坎（大字 6胡 / 小字 3胡）',
    huXi: '大6胡 / 小3胡',
    desc: '起手即有三张相同牌，锁为独立坎牌，不可拆散。',
    faces: ['S8', 'S8', 'S8'],
  },
  {
    title: '笑 / 偎（大字 6胡 / 小字 3胡）',
    huXi: '大6胡 / 小3胡',
    desc: '手中两张相同牌，自己从牌墩摸到第三张：盖住原两张，亮出新摸张。',
    faces: ['B6', 'B6', 'B6'],
    faceDownCount: 2,
  },
  {
    title: '跑（大字 9胡 / 小字 6胡）',
    huXi: '大9胡 / 小6胡',
    desc: '摸到第四张牌与已碰出的牌相同形成跑（禁止用他人手打牌跑碰）。',
    faces: ['S4', 'S4', 'S4', 'S4'],
  },
  {
    title: '倾（大字 12胡 / 小字 9胡）',
    huXi: '大12胡 / 小9胡',
    desc: '摸到第四张相同牌将笑转为倾（或起手四张）：盖三张，亮一张。',
    faces: ['B10', 'B10', 'B10', 'B10'],
    faceDownCount: 3,
  },
  {
    title: '壹贰叁 / 一二三（大6胡 / 小3胡）',
    huXi: '大6胡 / 小3胡',
    desc: '同大小的一二三特殊顺子，带高额胡息。',
    faces: ['B1', 'B2', 'B3'],
  },
  {
    title: '贰柒拾 / 二七十（大6胡 / 小3胡）',
    huXi: '大6胡 / 小3胡',
    desc: '全红字特殊组合，同大小二七十，不按连续数字算顺子。',
    faces: ['B2', 'B7', 'B10'],
  },
  {
    title: '普通顺子（0胡）',
    huXi: '0胡',
    desc: '同大小三张连续数字（不可大小字混搭）。',
    faces: ['S2', 'S3', 'S4'],
  },
  {
    title: '大小三搭（0胡）',
    huXi: '0胡',
    desc: '两张小字配一张同点大字，或两张大字配一张同点小字。',
    faces: ['S9', 'S9', 'B9'],
  },
  {
    title: '对子 / 将牌（0胡）',
    huXi: '0胡',
    desc: '两张完全相同牌；牌局中出现跑或倾时，胡牌结构须带一对将牌。',
    faces: ['B7', 'B7'],
  },
];

export const CardGuidePage: React.FC<CardGuidePageProps> = ({ onBack }) => {
  return (
    <div className="page-container">
      <WaistBackButton onBackHome={onBack} />
      <header className="page-header">
        <button type="button" className="pill-btn" onClick={onBack}>
          返回
        </button>
        <h1 className="page-title">衡阳十胡卡牌型图鉴</h1>
        <span style={{ width: 42 }} />
      </header>

      <div className="panel-card">
        <div style={{ fontSize: 13, color: 'var(--gold-soft)', marginBottom: 8 }}>
          80 张牌库全览（小字 40 张 + 大字 40 张，每种 4 张；红字为二/七/十、贰/柒/拾）
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
          小字（S1～S10）
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
          {SMALL_FACES.map((f) => (
            <CardView key={f} card={createCard(f, 0)} size="sm" />
          ))}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
          大字（B1～B10）
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {BIG_FACES.map((f) => (
            <CardView key={f} card={createCard(f, 0)} size="sm" />
          ))}
        </div>
      </div>

      {PATTERN_EXAMPLES.map((item) => (
        <div key={item.title} className="panel-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <strong style={{ color: 'var(--gold-soft)', fontSize: 14 }}>
              {item.title}
            </strong>
            <span className="huxi-badge">{item.huXi}</span>
          </div>
          <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--text-muted)' }}>
            {item.desc}
          </p>
          <div style={{ display: 'flex', gap: 6 }}>
            {demoCards(item.faces).map((card, idx) => (
              <CardView
                key={card.cardId}
                card={card}
                size="sm"
                faceDown={Boolean(item.faceDownCount && idx < item.faceDownCount)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
