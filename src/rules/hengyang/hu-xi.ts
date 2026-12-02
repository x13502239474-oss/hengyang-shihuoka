import { isValidErQiShi, isValidOneTwoThree } from './meld';
import type { HengyangRuleConfig } from './rule-config';
import type { Meld } from './types';

/** 计算单个牌组的胡息 */
export function calculateMeldHuXi(meld: Meld, config: HengyangRuleConfig): number {
  if (meld.cards.length === 0) return 0;
  const isBig = meld.cards[0].size === 'big';

  switch (meld.type) {
    case 'peng':
      return isBig ? config.huXi.pengBig : config.huXi.pengSmall;
    case 'kan':
      return isBig ? config.huXi.kanBig : config.huXi.kanSmall;
    case 'xiao':
      return isBig ? config.huXi.xiaoBig : config.huXi.xiaoSmall;
    case 'pao':
      return isBig ? config.huXi.paoBig : config.huXi.paoSmall;
    case 'qing':
      return isBig ? config.huXi.qingBig : config.huXi.qingSmall;
    case 'qia':
    case 'shunzi':
    case 'erqishi': {
      if (isValidOneTwoThree(meld.cards)) {
        return isBig ? config.huXi.big123 : config.huXi.small123;
      }
      if (isValidErQiShi(meld.cards)) {
        return isBig ? config.huXi.big2710 : config.huXi.small2710;
      }
      return 0;
    }
    case 'sandan':
    case 'duizi':
    default:
      return 0;
  }
}

/** 计算一组牌组（去重 meldId 后）的总胡息 */
export function calculateMeldsHuXi(
  melds: readonly Meld[],
  config: HengyangRuleConfig
): number {
  const seen = new Set<string>();
  let total = 0;
  for (const meld of melds) {
    if (seen.has(meld.meldId)) continue;
    seen.add(meld.meldId);
    total += calculateMeldHuXi(meld, config);
  }
  return total;
}

/**
 * 统一胡息计算入口：计算玩家当前已成型牌组（桌面亮牌 + 起手坎/笑/倾）的总胡息。
 */
export function calculateHuXi(
  playerState: { readonly melds: readonly Meld[] },
  config: HengyangRuleConfig
): number {
  return calculateMeldsHuXi(playerState.melds, config);
}

/** 计算玩家当前公开可见的胡息（不含暗坎/暗笑/暗倾，仅用于对手视角估算或 UI 展示） */
export function calculatePublicHuXi(
  playerState: { readonly melds: readonly Meld[] },
  config: HengyangRuleConfig
): number {
  const publicMelds = playerState.melds.filter(
    (m) => m.type === 'peng' || m.type === 'pao' || m.type === 'qia'
  );
  return calculateMeldsHuXi(publicMelds, config);
}
