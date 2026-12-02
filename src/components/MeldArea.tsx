import React from 'react';
import { calculateMeldHuXi, type HengyangRuleConfig, type Meld } from '../rules/hengyang';
import { CardView } from './Card';

const MELD_LABELS: Record<Meld['type'], string> = {
  peng: '碰',
  kan: '坎',
  xiao: '笑',
  pao: '跑',
  qing: '倾',
  qia: '恰',
  shunzi: '顺',
  erqishi: '二七十',
  sandan: '三搭',
  duizi: '将',
};

export interface MeldAreaProps {
  melds: readonly Meld[];
  config: HengyangRuleConfig;
  isOwnerView: boolean;
  cardSize?: 'xs' | 'sm';
}

export const MeldArea: React.FC<MeldAreaProps> = ({
  melds,
  config,
  isOwnerView,
  cardSize = 'xs',
}) => {
  if (melds.length === 0) return null;

  return (
    <div className="meld-strip">
      {melds.map((meld) => {
        const huXi = calculateMeldHuXi(meld, config);
        // 对手视角下，坎/笑/倾需遵守盖牌规则；本人视角可清晰看清牌面（笑盖2亮1、倾盖3亮1在对手视角生效）
        return (
          <div key={meld.meldId} className="meld-group">
            <span className="meld-group-label">
              {MELD_LABELS[meld.type]}
              {isOwnerView || (meld.type !== 'kan' && meld.type !== 'xiao' && meld.type !== 'qing')
                ? huXi > 0
                  ? ` +${huXi}胡`
                  : ''
                : ''}
            </span>
            <div className="meld-cards-row">
              {meld.cards.map((card, idx) => {
                const shouldHide =
                  !isOwnerView && idx < meld.faceDownCount;
                return (
                  <CardView
                    key={card.cardId}
                    card={card}
                    faceDown={shouldHide}
                    size={cardSize}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
