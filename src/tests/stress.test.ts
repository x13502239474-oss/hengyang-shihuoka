import { describe, expect, it } from 'vitest';
import { chooseAIAction } from '../ai';
import {
  HengyangGameEngine,
  ReplayEngine,
  countAllCardsInState,
} from '../engine';
import type { AIStyle, PlayerIndex } from '../rules/hengyang';

function runFullAutoRound(seed: string, dealer: PlayerIndex) {
  const engine = new HengyangGameEngine({
    roundNumber: 1,
    dealer,
    seed,
  });

  const styles: Record<PlayerIndex, AIStyle> = {
    0: 'steady',
    1: 'steady',
    2: 'aggressive',
  };

  let actions = 0;
  let illegalActions = 0;
  const maxActions = 300;

  while (!engine.isGameOver() && actions < maxActions) {
    const responders = engine.getActiveResponders();
    if (responders.length === 0) {
      throw new Error(`死锁：无活动响应玩家 (seed=${seed}, phase=${engine.getState().phase})`);
    }

    for (const p of responders) {
      if (engine.isGameOver()) break;
      const view = engine.getPublicView(p);
      // 严禁读取对手隐藏手牌：验证公开视图中对手对象不包含 hand 字段
      for (const opp of view.opponents) {
        expect((opp as unknown as Record<string, unknown>).hand).toBeUndefined();
      }

      const action = chooseAIAction(view, styles[p], 'normal');
      const res = engine.submitAction(action);
      if (!res.ok) {
        illegalActions += 1;
        throw new Error(`AI 非法动作 (seed=${seed}, player=${p}, action=${action.type}): ${res.error}`);
      }
      actions += 1;
    }
  }

  const finalState = engine.getState();
  const cardAudit = countAllCardsInState(finalState);

  return {
    engine,
    finalState,
    actions,
    illegalActions,
    cardAudit,
  };
}

describe('13.5 & 13.6 AI 合法性与 1000 局完整牌局压力测试', () => {
  it('连续执行 1000 局三人十胡卡自动对局：0 非法动作、0 异常、0 死循环、牌数恒为80', () => {
    const TOTAL_ROUNDS = 1000;
    let totalActions = 0;
    let huCount = 0;
    let ziMoCount = 0;
    let fangPaoCount = 0;
    let drawCount = 0;
    let totalIllegal = 0;
    let exceptions = 0;

    for (let i = 0; i < TOTAL_ROUNDS; i++) {
      const seed = `stress-hy-${i}`;
      const dealer = (i % 3) as PlayerIndex;
      try {
        const res = runFullAutoRound(seed, dealer);
        expect(res.engine.isGameOver()).toBe(true);
        expect(res.illegalActions).toBe(0);
        expect(res.cardAudit.total).toBe(80);
        expect(res.cardAudit.uniqueCount).toBe(80);
        expect(res.cardAudit.duplicateIds).toHaveLength(0);

        totalActions += res.actions;
        totalIllegal += res.illegalActions;

        const settlement = res.finalState.settlement!;
        expect(settlement).not.toBeNull();
        if (settlement.isDraw) {
          drawCount += 1;
        } else {
          huCount += 1;
          if (settlement.isSelfDraw) ziMoCount += 1;
          else fangPaoCount += 1;
          // 验证三人得分和恒为 0（零和结算）
          const sum =
            settlement.playerDeltas[0] +
            settlement.playerDeltas[1] +
            settlement.playerDeltas[2];
          expect(sum).toBe(0);
        }
      } catch (err) {
        exceptions += 1;
        throw err;
      }
    }

    const avgActions = (totalActions / TOTAL_ROUNDS).toFixed(1);
    const huRate = ((huCount / TOTAL_ROUNDS) * 100).toFixed(1);
    const ziMoRate = ((ziMoCount / TOTAL_ROUNDS) * 100).toFixed(1);
    const fangPaoRate = ((fangPaoCount / TOTAL_ROUNDS) * 100).toFixed(1);
    const drawRate = ((drawCount / TOTAL_ROUNDS) * 100).toFixed(1);

    console.log(
      `[1000局压力测试统计] 平均动作数=${avgActions}, 胡牌率=${huRate}% (自摸=${ziMoRate}%, 放炮=${fangPaoRate}%), 流局率=${drawRate}%, 非法动作=${totalIllegal}, 异常=${exceptions}`
    );

    expect(totalIllegal).toBe(0);
    expect(exceptions).toBe(0);
    expect(huCount + drawCount).toBe(TOTAL_ROUNDS);
  }, 60000);

  it('确定性回放引擎能够按随机种子精确重建完整牌局', () => {
    const res = runFullAutoRound('replay-verify-seed-99', 2);
    const s = res.finalState;

    const replay = new ReplayEngine({
      id: 'test-replay',
      seed: s.seed,
      roundNumber: s.roundNumber,
      dealer: s.dealer,
      config: s.config,
      playerNames: [s.players[0].name, s.players[1].name, s.players[2].name],
      steps: s.actionHistory,
    });

    expect(replay.getTotalFrames()).toBe(s.actionHistory.length + 1);
    const lastFrame = replay.getFrame(replay.getTotalFrames() - 1);
    expect(lastFrame.phase).toBe(s.phase);
    expect(lastFrame.settlement?.summary).toBe(s.settlement?.summary);
    expect(lastFrame.settlement?.playerDeltas).toEqual(s.settlement?.playerDeltas);
  });

  it('棋力对抗基准测试（300局）：困难AI vs 两个简单AI 必须取得显著正向胜率与净得分优势', () => {
    const ROUNDS = 300;
    let hardWins = 0;
    let easyAvgWins = 0;
    let hardTotalScore = 0;

    for (let i = 0; i < ROUNDS; i++) {
      const hardSeat = (i % 3) as PlayerIndex;
      const dealer = ((i + 1) % 3) as PlayerIndex;
      const engine = new HengyangGameEngine({
        roundNumber: i + 1,
        dealer,
        seed: `bench-hard-vs-easy-${i}`,
      });

      let steps = 0;
      while (!engine.isGameOver() && steps < 300) {
        for (const p of engine.getActiveResponders()) {
          if (engine.isGameOver()) break;
          const view = engine.getPublicView(p);
          const isHard = p === hardSeat;
          const action = chooseAIAction(
            view,
            isHard ? 'steady' : 'aggressive',
            isHard ? 'hard' : 'easy'
          );
          const res = engine.submitAction(action);
          expect(res.ok).toBe(true);
          steps += 1;
        }
      }

      const st = engine.getState().settlement!;
      if (!st.isDraw) {
        if (st.winner === hardSeat) hardWins += 1;
        else easyAvgWins += 0.5;
      }
      hardTotalScore += st.playerDeltas[hardSeat];
    }

    console.log(
      `[300局棋力对抗] 困难AI胜=${hardWins}局 vs 简单AI单席均胜=${easyAvgWins.toFixed(1)}局, 困难AI净得分=${hardTotalScore}`
    );

    expect(hardWins).toBeGreaterThan(easyAvgWins);
    expect(hardTotalScore).toBeGreaterThan(0);
  }, 60000);
});
