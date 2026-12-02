import { describe, expect, it } from 'vitest';
import {
  ALL_FACES,
  DEFAULT_HENGYANG_CONFIG,
  calculateHuXi,
  calculateRoundSettlement,
  calculateTun,
  canPlayerPao,
  canPlayerXiao,
  cloneRuleConfig,
  createCard,
  createFullDeck,
  createMeld,
  dealThreePlayers,
  findBestWinningCombination,
  findQiaCombinations,
  findWinningCombinations,
  getLegalResponseActionsForPlayer,
  isValidErQiShi,
  isValidMeld,
  isValidSanDan,
  isValidSequence,
  resolveHighestPriorityAction,
  shuffleDeck,
  type Card,
  type FaceCode,
  type PlayerIndex,
  type PlayerState,
} from '../rules/hengyang';

function makeCards(faces: FaceCode[], copyStart = 0): Card[] {
  const counts = new Map<FaceCode, number>();
  return faces.map((face) => {
    const c = (counts.get(face) ?? copyStart) as 0 | 1 | 2 | 3;
    counts.set(face, c + 1);
    return createCard(face, (c % 4) as 0 | 1 | 2 | 3);
  });
}

function makePlayer(id: PlayerIndex, handFaces: FaceCode[] = []): PlayerState {
  return {
    id,
    name: `玩家${id}`,
    isHuman: id === 0,
    hand: makeCards(handFaces),
    melds: [],
    discards: [],
    chouPaiPeng: [],
    chouPaiQia: [],
    guoZhangHu: [],
    hasChangedHandStructure: false,
    hasInitialQing: false,
    discardCount: 0,
    paoQingCount: 0,
    score: 0,
  };
}

describe('13.1 牌库测试', () => {
  it('牌库总数80张，小字40张，大字40张，每种4张，红字24张，cardId唯一', () => {
    const deck = createFullDeck();
    expect(deck).toHaveLength(80);
    expect(deck.filter((c) => c.size === 'small')).toHaveLength(40);
    expect(deck.filter((c) => c.size === 'big')).toHaveLength(40);

    // 红字：小二/小七/小十 + 大贰/大柒/大拾 = 6种 * 4张 = 24张
    const reds = deck.filter((c) => c.color === 'red');
    expect(reds).toHaveLength(24);
    expect(reds.every((c) => [2, 7, 10].includes(c.rank))).toBe(true);

    const ids = new Set(deck.map((c) => c.cardId));
    expect(ids.size).toBe(80);

    for (const face of ALL_FACES) {
      expect(deck.filter((c) => c.face === face)).toHaveLength(4);
    }
  });

  it('洗牌保持80张不丢失不重复，固定种子可复现', () => {
    const deck = createFullDeck();
    const s1 = shuffleDeck(deck, 'seed-alpha');
    const s2 = shuffleDeck(deck, 'seed-alpha');
    const s3 = shuffleDeck(deck, 'seed-beta');

    expect(s1).toHaveLength(80);
    expect(new Set(s1.map((c) => c.cardId)).size).toBe(80);
    expect(s1.map((c) => c.cardId)).toEqual(s2.map((c) => c.cardId));
    expect(s1.map((c) => c.cardId)).not.toEqual(s3.map((c) => c.cardId));
  });
});

describe('13.2 三人发牌测试', () => {
  it('庄家21张，闲家各20张，牌墩19张，共80张无重复，庄家示众牌正确', () => {
    const deal = dealThreePlayers(1, 'hy-test-deal-01');
    expect(deal.hands[1]).toHaveLength(21);
    expect(deal.hands[2]).toHaveLength(20);
    expect(deal.hands[0]).toHaveLength(20);
    expect(deal.drawPile).toHaveLength(19);

    // 庄家第21张即示众牌
    expect(deal.hands[1][20].cardId).toBe(deal.dealerShownCard.cardId);

    const allIds = new Set([
      ...deal.hands[0].map((c) => c.cardId),
      ...deal.hands[1].map((c) => c.cardId),
      ...deal.hands[2].map((c) => c.cardId),
      ...deal.drawPile.map((c) => c.cardId),
    ]);
    expect(allIds.size).toBe(80);
  });

  it('相同种子复现完全一致，不同种子发牌不同', () => {
    const d1 = dealThreePlayers(0, 'repro-123');
    const d2 = dealThreePlayers(0, 'repro-123');
    const d3 = dealThreePlayers(0, 'repro-456');

    expect(d1.hands[0].map((c) => c.cardId)).toEqual(d2.hands[0].map((c) => c.cardId));
    expect(d1.dealerShownCard.cardId).toBe(d2.dealerShownCard.cardId);
    expect(d1.hands[0].map((c) => c.cardId)).not.toEqual(d3.hands[0].map((c) => c.cardId));
  });
});

describe('13.3 牌型与胡息测试', () => {
  it('顺子、二七十、大小三搭、碰坎笑跑倾、对子与非法牌组校验', () => {
    expect(isValidSequence(makeCards(['S2', 'S3', 'S4']))).toBe(true);
    expect(isValidSequence(makeCards(['S2', 'B3', 'S4']))).toBe(false); // 禁止大小混搭顺子
    expect(isValidErQiShi(makeCards(['B2', 'B7', 'B10']))).toBe(true);
    expect(isValidErQiShi(makeCards(['S2', 'B7', 'S10']))).toBe(false);
    expect(isValidSanDan(makeCards(['B9', 'B9', 'S9']))).toBe(true);
    expect(isValidSanDan(makeCards(['S9', 'S9', 'B9']))).toBe(true);
    expect(isValidSanDan(makeCards(['B9', 'B9', 'B9']))).toBe(false);
    expect(isValidMeld('duizi', makeCards(['S5', 'S5']))).toBe(true);
    expect(isValidMeld('duizi', makeCards(['S5', 'B5']))).toBe(false);
    expect(isValidMeld('pao', makeCards(['B5', 'B5', 'B5', 'B5']))).toBe(true);
    expect(isValidMeld('qia', makeCards(['S1', 'S4', 'S9']))).toBe(false);
  });

  it('各牌型胡息计算严格匹配衡阳十胡卡标准', () => {
    const p = makePlayer(0);
    p.melds = [
      createMeld({ type: 'peng', cards: makeCards(['B4', 'B4', 'B4']), source: 'other_discard', formedAtTurn: 1 }), // 3
      createMeld({ type: 'peng', cards: makeCards(['S4', 'S4', 'S4']), source: 'other_discard', formedAtTurn: 2 }), // 1
      createMeld({ type: 'kan', cards: makeCards(['B5', 'B5', 'B5']), source: 'initial_hand', formedAtTurn: 0 }), // 6
      createMeld({ type: 'xiao', cards: makeCards(['S5', 'S5', 'S5']), source: 'self_draw', formedAtTurn: 3 }), // 3
      createMeld({ type: 'pao', cards: makeCards(['B6', 'B6', 'B6', 'B6']), source: 'upgrade_from_peng', formedAtTurn: 4 }), // 9
      createMeld({ type: 'qing', cards: makeCards(['S6', 'S6', 'S6', 'S6']), source: 'upgrade_from_xiao', formedAtTurn: 5 }), // 9
      createMeld({ type: 'qia', cards: makeCards(['B1', 'B2', 'B3']), source: 'other_discard', formedAtTurn: 6 }), // 6
      createMeld({ type: 'qia', cards: makeCards(['S2', 'S7', 'S10']), source: 'other_discard', formedAtTurn: 7 }), // 3
    ];
    expect(calculateHuXi(p, DEFAULT_HENGYANG_CONFIG)).toBe(3 + 1 + 6 + 3 + 9 + 9 + 6 + 3);
  });

  it('恰牌比牌（下火）约束正确验证', () => {
    // 手牌有 S2, S3, S4, S1；目标牌 S2 -> 恰 S2+S3+S4 后手里还剩一张 S2？不，这里手牌有 S2, S3, S4, S1, S3
    const hand = makeCards(['S2', 'S3', 'S4', 'S1', 'S3']);
    const target = createCard('S2', 3);
    const combosWithBi = findQiaCombinations(hand, target, true);
    // 主恰 S2+S3+S4，手中剩余 S2 可与 S1+S3 组成比牌 (S1,S2,S3)
    expect(combosWithBi.length).toBeGreaterThan(0);
    expect(combosWithBi.some((c) => c.biMelds.length === 1)).toBe(true);

    // 若手中剩余 S2 无法组成任何合法组合，启用比牌时应返回空
    const handCannotBi = makeCards(['S2', 'S3', 'S4', 'B8']);
    expect(findQiaCombinations(handCannotBi, target, true)).toHaveLength(0);
    expect(findQiaCombinations(handCannotBi, target, false).length).toBeGreaterThan(0);
  });

  it('跑牌来源严格限制：不能用他人手打牌跑已碰出的牌；笑牌仅限自己摸牌', () => {
    const p = makePlayer(0, ['S8', 'S8']);
    p.melds.push(
      createMeld({
        type: 'peng',
        cards: makeCards(['B3', 'B3', 'B3']),
        source: 'other_discard',
        formedAtTurn: 1,
      })
    );

    const fourthB3 = createCard('B3', 3);
    // 他人手打出 B3 -> 不可跑
    expect(
      canPlayerPao(p, {
        card: fourthB3,
        fromPlayer: 1,
        source: 'discard',
        isLastDeckCard: false,
      })
    ).toBe(false);

    // 自己摸到 B3 -> 可跑
    expect(
      canPlayerPao(p, {
        card: fourthB3,
        fromPlayer: 0,
        source: 'self_draw',
        isLastDeckCard: false,
      })
    ).toBe(true);

    // 他人摸到 S8 -> 不可笑；自己摸到 S8 -> 可笑
    const thirdS8 = createCard('S8', 2);
    expect(
      canPlayerXiao(p, {
        card: thirdS8,
        fromPlayer: 1,
        source: 'self_draw',
        isLastDeckCard: false,
      })
    ).toBe(false);
    expect(
      canPlayerXiao(p, {
        card: thirdS8,
        fromPlayer: 0,
        source: 'self_draw',
        isLastDeckCard: false,
      })
    ).toBe(true);
  });
});

describe('13.4 胡牌、囤数查表与名堂结算测试', () => {
  it('不连续囤数查表严格按配置计算', () => {
    expect(calculateTun(9, DEFAULT_HENGYANG_CONFIG)).toBe(0);
    expect(calculateTun(10, DEFAULT_HENGYANG_CONFIG)).toBe(3);
    expect(calculateTun(11, DEFAULT_HENGYANG_CONFIG)).toBe(1);
    expect(calculateTun(12, DEFAULT_HENGYANG_CONFIG)).toBe(2);
    expect(calculateTun(15, DEFAULT_HENGYANG_CONFIG)).toBe(3);
    expect(calculateTun(18, DEFAULT_HENGYANG_CONFIG)).toBe(4);
    expect(calculateTun(21, DEFAULT_HENGYANG_CONFIG)).toBe(5);
  });

  it('10胡起胡判定与未达门槛拒胡', () => {
    // 7组牌=21张，全为普通顺子（0胡）-> 不能胡
    const pLow = makePlayer(0, [
      'S4', 'S5', 'S6',
      'S4', 'S5', 'S6',
      'S7', 'S8', 'S9',
      'B4', 'B5', 'B6',
      'B4', 'B5', 'B6',
      'B7', 'B8', 'B9',
      'S3', 'S4',
    ]);
    const lowWin = findWinningCombinations(pLow, DEFAULT_HENGYANG_CONFIG, {
      extraCard: createCard('S5', 3),
    });
    expect(lowWin).toHaveLength(0);

    // 2组大壹贰叁(12胡) + 5组普通顺子 = 21张 -> 12胡 >= 10胡 -> 可胡
    const pHigh = makePlayer(0, [
      'B1', 'B2', 'B3',
      'B1', 'B2', 'B3',
      'S4', 'S5', 'S6',
      'S7', 'S8', 'S9',
      'B4', 'B5', 'B6',
      'B7', 'B8', 'B9',
      'S4', 'S5',
    ]);
    const highWin = findBestWinningCombination(pHigh, DEFAULT_HENGYANG_CONFIG, {
      extraCard: createCard('S6', 3),
    });
    expect(highWin).not.toBeNull();
    expect(highWin!.totalHuXi).toBe(12);
    expect(highWin!.baseTun).toBe(2);
  });

  it('带倾（4张）时必须带1对将牌才能胡牌', () => {
    const p = makePlayer(0, [
      'S4', 'S5', 'S6',
      'S7', 'S8', 'S9',
      'B4', 'B5', 'B6',
      'B7', 'B8', 'B9',
      'S1', 'S2', 'S3',
      'B5',
    ]);
    p.melds.push(
      createMeld({
        type: 'qing',
        cards: makeCards(['B1', 'B1', 'B1', 'B1']), // 12胡
        source: 'initial_hand',
        formedAtTurn: 0,
      })
    );
    // 摸到 B5 凑成对子 (4 + 5*3 + 2 = 21) -> 胡牌 12 + 3 = 15胡
    const win = findBestWinningCombination(p, DEFAULT_HENGYANG_CONFIG, {
      extraCard: createCard('B5', 3),
    });
    expect(win).not.toBeNull();
    expect(win!.pair).toBeDefined();
    expect(win!.totalHuXi).toBe(15);
  });

  it('名堂结算：黑胡(5番)、点胡(3番)、红胡(10红2倍/13红5倍)、自摸(2倍)、放炮出两家钱', () => {
    // 1. 黑胡 + 自摸 + 翻醒
    const pBlack = makePlayer(0, [
      'S4', 'S5', 'S6',
      'S4', 'S5', 'S6',
      'B4', 'B5', 'B6',
      'B4', 'B5', 'B6',
      'S1', 'S1',
    ]);
    pBlack.melds.push(
      createMeld({ type: 'kan', cards: makeCards(['B8', 'B8', 'B8']), source: 'initial_hand', formedAtTurn: 0 }), // 6胡
      createMeld({ type: 'kan', cards: makeCards(['B9', 'B9', 'B9']), source: 'initial_hand', formedAtTurn: 0 })  // 6胡
    );
    const winBlack = findBestWinningCombination(pBlack, DEFAULT_HENGYANG_CONFIG, {
      extraCard: createCard('S1', 2), // 3胡 -> 总15胡，全黑字
    });
    expect(winBlack).not.toBeNull();
    expect(winBlack!.redCardCount).toBe(0);

    const players: [PlayerState, PlayerState, PlayerState] = [
      pBlack,
      makePlayer(1),
      makePlayer(2),
    ];

    const settlement = calculateRoundSettlement(
      {
        roundNumber: 1,
        seed: 's-black',
        dealer: 0,
        players,
        drawPile: [createCard('B7', 0)], // 翻出大柒 -> 醒大捌（中3张 -> +3囤）
        totalDiscardsInRound: 8,
        isDraw: false,
        winner: 0,
        isSelfDraw: true,
        winningCard: createCard('S1', 2),
        winningCombination: winBlack!,
      },
      DEFAULT_HENGYANG_CONFIG
    );

    expect(settlement.mingTang.some((m) => m.key === 'hei_hu')).toBe(true);
    expect(settlement.mingTang.some((m) => m.key === 'zi_mo')).toBe(true);
    expect(settlement.xingInfo?.xingFace).toBe('B8');
    expect(settlement.xingInfo?.matchedCount).toBe(3);
    expect(settlement.totalTun).toBe(3 + 3); // 15胡=3囤 + 3醒囤 = 6囤
    expect(settlement.totalMultiplier).toBe(5 * 2); // 黑胡5番 * 自摸2倍 = 10
    expect(settlement.playerDeltas).toEqual([120, -60, -60]);

    // 2. 放炮出两个人的钱（玩家1点炮给玩家0，玩家2不扣分）
    const paoSettlement = calculateRoundSettlement(
      {
        roundNumber: 2,
        seed: 's-pao',
        dealer: 1,
        players,
        drawPile: [createCard('S3', 0)], // 翻出小三 -> 醒小四（中2张）
        totalDiscardsInRound: 10,
        isDraw: false,
        winner: 0,
        paoPayer: 1,
        isSelfDraw: false,
        winningCard: createCard('S1', 2),
        winningCombination: winBlack!,
      },
      DEFAULT_HENGYANG_CONFIG
    );
    expect(paoSettlement.playerDeltas[2]).toBe(0);
    expect(paoSettlement.playerDeltas[0]).toBe(-paoSettlement.playerDeltas[1]);
    expect(paoSettlement.playerDeltas[0]).toBeGreaterThan(0);
  });

  it('动作优先级仲裁：胡 > 倾 > 跑 > 笑 > 碰 > 恰', () => {
    const res = resolveHighestPriorityAction(
      [
        { player: 1, type: 'qia' },
        { player: 2, type: 'peng' },
      ],
      0,
      DEFAULT_HENGYANG_CONFIG
    );
    expect(res.winningAction?.type).toBe('peng');
    expect(res.winningAction?.player).toBe(2);

    const resHu = resolveHighestPriorityAction(
      [
        { player: 1, type: 'peng' },
        { player: 2, type: 'hu' },
      ],
      0,
      DEFAULT_HENGYANG_CONFIG
    );
    expect(resHu.winningAction?.type).toBe('hu');
    expect(resHu.winningAction?.player).toBe(2);
  });

  it('臭碰限制生效：跳过碰后不能再碰同牌面', () => {
    const p1 = makePlayer(1, ['B4', 'B4']);
    p1.chouPaiPeng.push('B4');
    const actions = getLegalResponseActionsForPlayer(
      p1,
      {
        card: createCard('B4', 2),
        fromPlayer: 0,
        source: 'discard',
        isLastDeckCard: false,
      },
      cloneRuleConfig({ enableChouPaiPeng: true })
    );
    expect(actions.some((a) => a.type === 'peng')).toBe(false);
  });
});
