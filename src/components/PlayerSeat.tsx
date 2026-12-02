import React from 'react';
import { calculatePublicHuXi, type HengyangRuleConfig, type PlayerState } from '../rules/hengyang';
import { MeldArea } from './MeldArea';

export interface PlayerSeatProps {
  player: PlayerState;
  isDealer: boolean;
  isCurrentTurn: boolean;
  config: HengyangRuleConfig;
  revealHidden?: boolean;
}

export const PlayerSeat: React.FC<PlayerSeatProps> = ({
  player,
  isDealer,
  isCurrentTurn,
  config,
  revealHidden = false,
}) => {
  const publicHuXi = calculatePublicHuXi(player, config);

  return (
    <div className={`seat-box ${isCurrentTurn ? 'is-turn active-turn-pulse' : ''}`}>
      <div className="seat-header">
        <div className="seat-name-group">
          {isDealer && <span className="dealer-seal">庄</span>}
          <span>{player.name}</span>
          {player.aiStyle && (
            <span className="style-tag">
              {player.aiStyle === 'steady' ? '稳健' : '进攻'}
            </span>
          )}
        </div>
        <div className="seat-stats">
          <span>余 {player.hand.length} 张</span>
          <span>明胡 {publicHuXi}</span>
          <span className="seat-score">
            {player.score >= 0 ? `+${player.score}` : player.score}
          </span>
        </div>
      </div>

      <div className="seat-melds-and-discards">
        <MeldArea
          melds={player.melds}
          config={config}
          isOwnerView={revealHidden}
          cardSize="xs"
        />
        <div className="discard-strip" aria-label="已打出的牌">
          {player.discards.slice(-10).map((c) => (
            <span key={c.cardId} className={`discard-chip ${c.color}`}>
              {c.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
