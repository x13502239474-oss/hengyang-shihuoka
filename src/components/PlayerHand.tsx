import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getFaceSortOrder, type Card } from '../rules/hengyang';
import { CardView } from './Card';

export interface PlayerHandProps {
  cards: readonly Card[];
  canDiscard: boolean;
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onDiscardCard: (cardId: string) => void;
}

/**
 * 衡阳字牌自动竖列归组算法（目标 7~10 列，每列 1~4 张）：
 * 1. 同牌面（对子/多张）自动叠为一列
 * 2. 其余单张按大小与点数顺序每列叠放 2~3 张，确保手机竖屏清晰可辨
 */
function buildAutoColumns(cards: readonly Card[]): string[][] {
  const sorted = [...cards].sort((a, b) => {
    const diff = getFaceSortOrder(a.face) - getFaceSortOrder(b.face);
    return diff !== 0 ? diff : a.copyIndex - b.copyIndex;
  });

  const byFace = new Map<string, Card[]>();
  for (const c of sorted) {
    const arr = byFace.get(c.face) ?? [];
    arr.push(c);
    byFace.set(c.face, arr);
  }

  const columns: string[][] = [];
  const singles: Card[] = [];

  for (const group of byFace.values()) {
    if (group.length >= 2) {
      columns.push(group.map((c) => c.cardId));
    } else {
      singles.push(group[0]);
    }
  }

  // 把单张按同大小相邻点数 2~3 张归列，使总列数尽量保持在 7~9 列
  const targetMaxCols = 9;
  const slotsLeft = Math.max(1, targetMaxCols - columns.length);
  const perCol = Math.min(4, Math.max(2, Math.ceil(singles.length / slotsLeft)));

  for (let i = 0; i < singles.length; i += perCol) {
    columns.push(singles.slice(i, i + perCol).map((c) => c.cardId));
  }

  return columns;
}

export const PlayerHand: React.FC<PlayerHandProps> = ({
  cards,
  canDiscard,
  selectedCardId,
  onSelectCard,
  onDiscardCard,
}) => {
  const [columns, setColumns] = useState<string[][]>(() => buildAutoColumns(cards));
  const [arrangeMode, setArrangeMode] = useState(false);
  const touchStartYRef = useRef<number | null>(null);

  const cardMap = useMemo(() => {
    const m = new Map<string, Card>();
    for (const c of cards) m.set(c.cardId, c);
    return m;
  }, [cards]);

  // 同步新增/移除手牌，同时保留用户手动调整好的列顺序
  useEffect(() => {
    setColumns((prev) => {
      const currentIds = new Set(cards.map((c) => c.cardId));
      const keptIds = new Set<string>();

      const cleaned = prev
        .map((col) =>
          col.filter((id) => {
            if (currentIds.has(id) && !keptIds.has(id)) {
              keptIds.add(id);
              return true;
            }
            return false;
          })
        )
        .filter((col) => col.length > 0);

      const added = cards.filter((c) => !keptIds.has(c.cardId));
      if (cleaned.length === 0) {
        return buildAutoColumns(cards);
      }

      for (const newCard of added) {
        // 优先合并到同牌面列，否则放到最后一列或新建一列
        const sameFaceCol = cleaned.find(
          (col) => col.length < 4 && cardMap.get(col[0])?.face === newCard.face
        );
        if (sameFaceCol) {
          sameFaceCol.push(newCard.cardId);
        } else if (cleaned.length < 9) {
          cleaned.push([newCard.cardId]);
        } else {
          cleaned[cleaned.length - 1].push(newCard.cardId);
        }
      }
      return cleaned;
    });
  }, [cards, cardMap]);

  const handleAutoSort = () => {
    setColumns(buildAutoColumns(cards));
    setArrangeMode(false);
  };

  const handleCardTap = (cardId: string) => {
    if (arrangeMode) {
      if (!selectedCardId) {
        onSelectCard(cardId);
      } else if (selectedCardId === cardId) {
        onSelectCard(null);
      } else {
        // 将已选中的牌移动到当前被点击牌所在的列
        moveCardToTargetColumn(selectedCardId, cardId);
        onSelectCard(null);
      }
      return;
    }

    if (selectedCardId === cardId) {
      if (canDiscard) {
        onDiscardCard(cardId);
        onSelectCard(null);
      } else {
        onSelectCard(null);
      }
    } else {
      onSelectCard(cardId);
    }
  };

  const moveCardToTargetColumn = (movingId: string, targetCardId: string) => {
    setColumns((prev) => {
      const next = prev.map((col) => col.filter((id) => id !== movingId));
      const targetCol = next.find((col) => col.includes(targetCardId));
      if (targetCol && targetCol.length < 4) {
        targetCol.push(movingId);
      } else {
        next.push([movingId]);
      }
      return next.filter((col) => col.length > 0);
    });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (cardId: string, e: React.TouchEvent) => {
    if (!canDiscard || arrangeMode || touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const deltaY = touchStartYRef.current - endY;
    touchStartYRef.current = null;
    if (deltaY > 42) {
      onDiscardCard(cardId);
      onSelectCard(null);
    }
  };

  return (
    <div>
      <div className="hand-helper-bar">
        <span>
          {arrangeMode
            ? '理牌模式：先点一张牌，再点目标列换列'
            : canDiscard
              ? '轮到你出牌：双击或上滑打出'
              : `散牌 ${cards.length} 张`}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="pill-btn"
            onClick={() => {
              setArrangeMode((v) => !v);
              onSelectCard(null);
            }}
          >
            {arrangeMode ? '完成理牌' : '手动理牌'}
          </button>
          <button type="button" className="pill-btn" onClick={handleAutoSort}>
            自动理牌
          </button>
        </div>
      </div>

      <div className="hand-columns-wrap" role="region" aria-label="你的手牌">
        {columns.map((col, colIdx) => (
          <div
            key={`col-${colIdx}`}
            className={`hand-column ${arrangeMode && selectedCardId ? 'drop-target' : ''}`}
          >
            {col.map((cardId) => {
              const card = cardMap.get(cardId);
              if (!card) return null;
              return (
                <div key={cardId} className="hand-col-card-slot">
                  <CardView
                    card={card}
                    size="md"
                    selected={selectedCardId === cardId}
                    onClick={() => handleCardTap(cardId)}
                    onTouchStart={handleTouchStart}
                    onTouchEnd={(e) => handleTouchEnd(cardId, e)}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
