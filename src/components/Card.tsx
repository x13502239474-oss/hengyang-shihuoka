import React from 'react';
import type { Card as CardModel } from '../rules/hengyang';

export interface CardProps {
  card?: CardModel;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selected?: boolean;
  highlighted?: boolean;
  locked?: boolean;
  lockLabel?: string;
  animatePop?: boolean;
  onClick?: () => void;
  onTouchStart?: (e: React.TouchEvent) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
}

export const CardView: React.FC<CardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  selected = false,
  highlighted = false,
  locked = false,
  lockLabel,
  animatePop = false,
  onClick,
  onTouchStart,
  onTouchEnd,
}) => {
  if (faceDown || !card) {
    return (
      <div
        className={`zipai-card face-down ${size} ${animatePop ? 'card-pop' : ''}`}
        aria-label="暗牌"
      >
        <span className="zipai-back-emblem">十</span>
      </div>
    );
  }

  const cls = [
    'zipai-card',
    size,
    card.color,
    card.size,
    selected ? 'selected' : '',
    highlighted ? 'highlighted' : '',
    locked ? 'locked' : '',
    animatePop ? 'card-pop' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={cls}
      onClick={onClick}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={`${card.size === 'big' ? '大' : '小'}${card.label}`}
    >
      {locked && lockLabel && <span className="zipai-lock-tag">{lockLabel}</span>}
      {card.size === 'big' && <span className="zipai-size-dot" />}
      <span className="zipai-corner">{card.label}</span>
      <span className="zipai-main-char">{card.label}</span>
      <span className="zipai-corner zipai-corner-bottom">{card.label}</span>
    </div>
  );
};
