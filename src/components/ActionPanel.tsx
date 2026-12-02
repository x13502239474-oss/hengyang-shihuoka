import React, { useState } from 'react';
import {
  formatCardLabel,
  type Card,
  type LegalAction,
  type PlayerAction,
  type QiaCombination,
} from '../rules/hengyang';
import { CardView } from './Card';

const ACTION_LABELS: Record<LegalAction['type'], string> = {
  hu: '胡',
  qing: '倾',
  pao: '跑',
  xiao: '笑',
  peng: '碰',
  qia: '恰',
  discard: '出牌',
  pass: '过',
};

const SUBTYPE_LABEL: Record<QiaCombination['subType'], string> = {
  sequence: '顺子',
  erqishi: '二七十',
  sandan: '大小三搭',
};

export interface ActionPanelProps {
  viewerSeat?: 0 | 1 | 2;
  legalActions: readonly LegalAction[];
  canDiscard: boolean;
  selectedCardId: string | null;
  pendingCard?: Card | null;
  onAction: (action: PlayerAction) => void;
}

export const ActionPanel: React.FC<ActionPanelProps> = ({
  viewerSeat = 0,
  legalActions,
  canDiscard,
  selectedCardId,
  pendingCard,
  onAction,
}) => {
  const [showQiaPicker, setShowQiaPicker] = useState(false);

  const qiaAction = legalActions.find((a) => a.type === 'qia');
  const qiaOptions = qiaAction?.qiaOptions ?? [];

  const handleTrigger = (la: LegalAction) => {
    if (la.type === 'qia') {
      if (qiaOptions.length === 1) {
        onAction({
          player: viewerSeat,
          type: 'qia',
          qiaChoiceIndex: 0,
          qiaCombo: qiaOptions[0],
        });
      } else if (qiaOptions.length > 1) {
        setShowQiaPicker(true);
      }
      return;
    }

    onAction({
      player: viewerSeat,
      type: la.type,
    });
  };

  if (canDiscard) {
    return (
      <div className="action-panel">
        <button
          type="button"
          className="action-seal-btn discard"
          disabled={!selectedCardId}
          onClick={() => {
            if (selectedCardId) {
              onAction({ player: viewerSeat, type: 'discard', cardId: selectedCardId });
            }
          }}
        >
          {selectedCardId ? '确认出牌' : '请选择手牌'}
        </button>
      </div>
    );
  }

  if (legalActions.length === 0) return null;

  return (
    <>
      <div className="action-panel">
        {legalActions.map((la) => (
          <button
            key={la.type}
            type="button"
            className={`action-seal-btn ${la.type}`}
            onClick={() => handleTrigger(la)}
          >
            {ACTION_LABELS[la.type]}
            {la.mandatory ? '（必）' : ''}
            {la.type === 'hu' && la.huPreview ? ` ${la.huPreview.totalHuXi}胡` : ''}
          </button>
        ))}
      </div>

      {showQiaPicker && pendingCard && (
        <div className="modal-backdrop" onClick={() => setShowQiaPicker(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">
              选择恰牌组合（目标：{formatCardLabel(pendingCard.face)}）
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {qiaOptions.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="panel-card"
                  style={{
                    textAlign: 'left',
                    color: 'var(--text-light)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                  onClick={() => {
                    setShowQiaPicker(false);
                    onAction({
                      player: viewerSeat,
                      type: 'qia',
                      qiaChoiceIndex: idx,
                      qiaCombo: opt,
                    });
                  }}
                >
                  <div style={{ fontSize: 12, color: 'var(--gold-soft)' }}>
                    方案 {idx + 1} · {SUBTYPE_LABEL[opt.subType]}
                    {opt.biMelds.length > 0 ? `（含比牌 ${opt.biMelds.length} 组）` : ''}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 3 }}>
                      <CardView card={pendingCard} size="sm" highlighted />
                      {opt.handCards.map((c) => (
                        <CardView key={c.cardId} card={c} size="sm" />
                      ))}
                    </div>
                    {opt.biMelds.map((bi, bIdx) => (
                      <div key={bIdx} style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                        <span style={{ fontSize: 11, color: 'var(--gold-accent)' }}>比:</span>
                        {bi.cards.map((c) => (
                          <CardView key={c.cardId} card={c} size="xs" />
                        ))}
                      </div>
                    ))}
                  </div>
                </button>
              ))}
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setShowQiaPicker(false)}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
