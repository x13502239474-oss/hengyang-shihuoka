import { determineNextDealer } from './dealer';
import { calculateTun } from './hu-check';
import type { HengyangRuleConfig } from './rule-config';
import { evaluateMingTang, evaluateXing } from './special-rules';
import type {
  Card,
  PlayerIndex,
  PlayerState,
  RoundSettlement,
  WinningCombination,
} from './types';

export { calculateTun };

export interface SettlementInput {
  readonly roundNumber: number;
  readonly seed: string;
  readonly dealer: PlayerIndex;
  readonly players: readonly [PlayerState, PlayerState, PlayerState];
  readonly drawPile: readonly Card[];
  readonly totalDiscardsInRound: number;
  readonly isDraw: boolean;
  readonly winner?: PlayerIndex;
  readonly winners?: PlayerIndex[];
  readonly paoPayer?: PlayerIndex;
  readonly isSelfDraw?: boolean;
  readonly isDealerFirstTurn?: boolean;
  readonly isDealerFirstDiscard?: boolean;
  readonly isHaiDi?: boolean;
  readonly winningCard?: Card;
  readonly winningCombination?: WinningCombination;
}

/**
 * 衡阳十胡卡三人制统一结算引擎：
 * - 胡息、基础囤数、醒牌加囤、名堂番数、最终三人得分变化全部独立明细输出。
 * - 三人制放炮：点炮者承担两家分数（出两个人的钱），另一闲家不扣分。
 * - 自摸：其余两家各付赢家 1 份分数。
 */
export function calculateRoundSettlement(
  input: SettlementInput,
  config: HengyangRuleConfig
): RoundSettlement {
  if (input.isDraw || input.winner === undefined || !input.winningCombination) {
    const nextDealer = determineNextDealer(input.dealer, undefined, config);
    return {
      roundNumber: input.roundNumber,
      seed: input.seed,
      isDraw: true,
      isSelfDraw: false,
      isHaiDi: false,
      huXi: 0,
      baseTun: 0,
      totalTun: 0,
      mingTang: [],
      totalMultiplier: 1,
      playerDeltas: [0, 0, 0],
      nextDealer,
      summary: '牌墩摸完，本局流局（荒庄）',
    };
  }

  const winnerId = input.winner;
  const winnerState = input.players[winnerId];
  const isSelfDraw = Boolean(input.isSelfDraw);
  const isHaiDi = Boolean(input.isHaiDi);
  const winningCombo = input.winningCombination;

  const huXi = winningCombo.totalHuXi;
  const baseTun = calculateTun(huXi, config);

  const xingInfo = evaluateXing({
    winningCombo,
    drawPile: input.drawPile,
    winningCard: input.winningCard ?? winningCombo.winningCard,
    isHaiDi,
    config,
  });

  const totalTun = baseTun + xingInfo.bonusTun;

  const mingTang = evaluateMingTang(
    {
      winner: winnerState,
      dealer: input.dealer,
      winningCombo,
      isSelfDraw,
      isDealerFirstTurn: Boolean(input.isDealerFirstTurn),
      isDealerFirstDiscard: Boolean(input.isDealerFirstDiscard),
      isHaiDi,
      totalDiscardsInRound: input.totalDiscardsInRound,
    },
    config
  );

  // 总倍数：各名堂番数/倍数相乘（无名堂时为 1）
  const totalMultiplier = mingTang.reduce(
    (acc, item) => acc * Math.max(1, item.multiplier),
    1
  );

  // 单家基础应付分数
  const unitScore = totalTun * totalMultiplier;

  const playerDeltas: [number, number, number] = [0, 0, 0];

  if (isSelfDraw || input.paoPayer === undefined || input.paoPayer === winnerId) {
    // 自摸 / 天胡：其余两家各自支付 unitScore
    for (let i = 0; i < 3; i++) {
      if (i === winnerId) {
        playerDeltas[i] = unitScore * 2;
      } else {
        playerDeltas[i] = -unitScore;
      }
    }
  } else {
    // 放炮：按衡阳十胡卡规则，点炮者出两个人的钱（配置可调）
    const paoPayer = input.paoPayer;
    if (config.fangPaoPaysTwoPlayers) {
      playerDeltas[winnerId] = unitScore * 2;
      playerDeltas[paoPayer] = -unitScore * 2;
    } else {
      playerDeltas[winnerId] = unitScore;
      playerDeltas[paoPayer] = -unitScore;
    }
  }

  const nextDealer = determineNextDealer(input.dealer, winnerId, config);
  const mingTangDesc =
    mingTang.length > 0 ? `【${mingTang.map((m) => m.name).join(' · ')}】` : '【平胡】';

  const modeLabel = isSelfDraw
    ? '自摸'
    : input.paoPayer !== undefined
      ? `放炮（${input.players[input.paoPayer].name}点炮）`
      : '胡牌';

  const summary = `${winnerState.name} ${modeLabel} ${mingTangDesc} ${huXi}胡 ${totalTun}囤 ×${totalMultiplier}倍`;

  return {
    roundNumber: input.roundNumber,
    seed: input.seed,
    isDraw: false,
    winner: winnerId,
    winners: input.winners ?? [winnerId],
    paoPayer: isSelfDraw ? undefined : input.paoPayer,
    isSelfDraw,
    isHaiDi,
    huXi,
    baseTun,
    xingInfo,
    totalTun,
    mingTang,
    totalMultiplier,
    winningCombination: winningCombo,
    playerDeltas,
    nextDealer,
    summary,
  };
}
