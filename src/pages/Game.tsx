import React, { useCallback, useEffect, useRef, useState } from 'react';
import { chooseAIAction, getAIThinkDelay } from '../ai';
import { GameTable } from '../components/GameTable';
import { HengyangGameEngine, cloneGameState, type GameState } from '../engine';
import type { PlayerAction, PlayerIndex } from '../rules/hengyang';
import {
  clearActiveGame,
  recordSettlementToStats,
  saveActiveGame,
  saveCompletedRound,
  type AppSettings,
} from '../storage';
import { playSound } from '../utils/sound';

export interface GamePageProps {
  settings: AppSettings;
  resumedState: GameState | null;
  onToggleBgm?: () => void;
  onBackHome: () => void;
  onOpenRules: () => void;
  onRoundSaved: () => void;
}

export const GamePage: React.FC<GamePageProps> = ({
  settings,
  resumedState,
  onToggleBgm,
  onBackHome,
  onOpenRules,
  onRoundSaved,
}) => {
  const engineRef = useRef<HengyangGameEngine | null>(null);
  if (!engineRef.current) {
    const eng = new HengyangGameEngine({
      config: settings.ruleConfig,
      practiceMode: settings.practiceMode,
      dealer: 0,
    });
    if (resumedState) {
      eng.restoreState(resumedState);
    }
    engineRef.current = eng;
  }

  const [gameState, setGameState] = useState<GameState>(() =>
    cloneGameState(engineRef.current!.getState())
  );
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const savedRoundSeedRef = useRef<string | null>(null);

  const syncState = useCallback(() => {
    const eng = engineRef.current!;
    const snapshot = cloneGameState(eng.getState());
    setGameState(snapshot);

    if (eng.isGameOver()) {
      clearActiveGame();
      if (snapshot.settlement && savedRoundSeedRef.current !== snapshot.seed) {
        savedRoundSeedRef.current = snapshot.seed;
        Promise.all([
          saveCompletedRound(snapshot),
          recordSettlementToStats(snapshot.settlement),
        ]).then(() => onRoundSaved());
      }
    } else {
      saveActiveGame(snapshot, settings.difficulty);
    }
  }, [onRoundSaved, settings.difficulty]);

  const handleHumanAction = useCallback(
    (action: PlayerAction) => {
      const eng = engineRef.current!;
      const res = eng.submitAction(action);
      if (!res.ok) {
        setStatusMessage(res.error ?? '操作无效');
        return;
      }

      if (action.type === 'hu') playSound('hu', settings.soundEnabled);
      else if (action.type === 'discard') playSound('card', settings.soundEnabled);
      else if (action.type === 'pass') playSound('pass', settings.soundEnabled);
      else playSound('meld', settings.soundEnabled);

      setStatusMessage('');
      setSelectedCardId(null);
      syncState();
    },
    [settings.soundEnabled, syncState]
  );

  // 驱动本地 AI A（1）与 AI B（2）按自然思考延迟执行合法动作
  useEffect(() => {
    const eng = engineRef.current!;
    if (eng.isGameOver()) return;

    const responders = eng.getActiveResponders();
    const aiResponders = responders.filter((p) => p !== 0);
    if (aiResponders.length === 0) return;

    const nextAi: PlayerIndex = aiResponders[0];
    const aiPlayer = eng.getState().players[nextAi];
    const delay = settings.animationsEnabled
      ? getAIThinkDelay(settings.difficulty)
      : 120;

    setStatusMessage(`${aiPlayer.name} 思考中…`);

    const timer = window.setTimeout(() => {
      if (eng.isGameOver()) return;
      const view = eng.getPublicView(nextAi);
      const style = aiPlayer.aiStyle ?? (nextAi === 1 ? 'steady' : 'aggressive');
      const aiAction = chooseAIAction(view, style, settings.difficulty);
      const res = eng.submitAction(aiAction);
      if (res.ok) {
        if (aiAction.type === 'hu') playSound('hu', settings.soundEnabled);
        else if (aiAction.type === 'discard') playSound('card', settings.soundEnabled);
        else if (aiAction.type !== 'pass') playSound('meld', settings.soundEnabled);
        setStatusMessage('');
        syncState();
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [gameState, settings.animationsEnabled, settings.difficulty, settings.soundEnabled, syncState]);

  const handleNextRound = () => {
    const eng = engineRef.current!;
    savedRoundSeedRef.current = null;
    eng.startNextRound({
      config: settings.ruleConfig,
      practiceMode: settings.practiceMode,
    });
    setSelectedCardId(null);
    setStatusMessage('');
    playSound('draw', settings.soundEnabled);
    syncState();
  };

  const handleRestartRound = () => {
    const eng = engineRef.current!;
    savedRoundSeedRef.current = null;
    eng.restartCurrentRound({
      config: settings.ruleConfig,
      practiceMode: settings.practiceMode,
    });
    setSelectedCardId(null);
    setStatusMessage('已重新开始本局');
    playSound('deal', settings.soundEnabled);
    syncState();
  };

  const handleAbandonRound = () => {
    clearActiveGame();
    setSelectedCardId(null);
    onBackHome();
  };

  const handleUndo = () => {
    const eng = engineRef.current!;
    if (eng.undo()) {
      setSelectedCardId(null);
      setStatusMessage('已悔棋一步（练习模式）');
      syncState();
    }
  };

  return (
    <GameTable
      state={gameState}
      selectedCardId={selectedCardId}
      onSelectCard={setSelectedCardId}
      onHumanAction={handleHumanAction}
      onNextRound={handleNextRound}
      onRestartRound={handleRestartRound}
      onAbandonRound={handleAbandonRound}
      onBackHome={onBackHome}
      onOpenRules={onOpenRules}
      canUndo={engineRef.current!.canUndo()}
      onUndo={handleUndo}
      animationsEnabled={settings.animationsEnabled}
      soundEnabled={settings.soundEnabled}
      voiceEnabled={settings.voiceEnabled}
      bgmEnabled={settings.bgmEnabled}
      onToggleBgm={onToggleBgm}
      statusMessage={statusMessage}
    />
  );
};
