import type { HengyangRuleConfig, PlayerIndex } from '../rules/hengyang';
import { HengyangGameEngine } from './game-engine';
import { cloneGameState, type GameState, type RecordedStep } from './game-state';

export interface ReplayRecord {
  readonly id: string;
  readonly seed: string;
  readonly roundNumber: number;
  readonly dealer: PlayerIndex;
  readonly config: HengyangRuleConfig;
  readonly playerNames: [string, string, string];
  readonly steps: RecordedStep[];
}

/**
 * 牌局回放引擎：
 * 基于随机种子 + 动作序列，确定性地重建任意一局的每一步状态快照。
 */
export class ReplayEngine {
  private readonly frames: GameState[] = [];

  constructor(record: ReplayRecord) {
    const engine = new HengyangGameEngine({
      roundNumber: record.roundNumber,
      dealer: record.dealer,
      seed: record.seed,
      config: record.config,
      playerNames: record.playerNames,
    });

    this.frames.push(cloneGameState(engine.getState()));

    for (const step of record.steps) {
      const res = engine.submitAction(step.action);
      if (!res.ok) {
        break;
      }
      this.frames.push(cloneGameState(engine.getState()));
    }
  }

  public getTotalFrames(): number {
    return this.frames.length;
  }

  public getFrame(index: number): GameState {
    const clamped = Math.max(0, Math.min(this.frames.length - 1, index));
    return this.frames[clamped];
  }
}
