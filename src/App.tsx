import React, { useCallback, useEffect, useState } from 'react';
import type { GameState } from './engine';
import { CardGuidePage } from './pages/CardGuide';
import { GamePage } from './pages/Game';
import { HistoryPage } from './pages/History';
import { HomePage, type PageRoute } from './pages/Home';
import { OnlinePage } from './pages/Online';
import { RulesPage } from './pages/Rules';
import { SettingsPage } from './pages/Settings';
import {
  clearActiveGame,
  createDefaultSettings,
  createEmptyStatistics,
  loadActiveGame,
  loadAllGameRecords,
  loadSettings,
  loadStatistics,
  resetStatistics,
  saveSettings,
  type AppSettings,
  type PlayerStatistics,
  type StoredGameRecord,
} from './storage';

function getInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export const App: React.FC = () => {
  const [initialRoomCode] = useState<string>(() => getInitialRoomCodeFromUrl());
  const [route, setRoute] = useState<PageRoute>(() =>
    getInitialRoomCodeFromUrl() ? 'online' : 'home'
  );
  const [previousRoute, setPreviousRoute] = useState<PageRoute>('home');
  const [settings, setSettings] = useState<AppSettings>(() => createDefaultSettings());
  const [stats, setStats] = useState<PlayerStatistics>(() => createEmptyStatistics());
  const [records, setRecords] = useState<StoredGameRecord[]>([]);
  const [savedActiveState, setSavedActiveState] = useState<GameState | null>(null);
  const [gameSessionKey, setGameSessionKey] = useState(0);
  const [resumedStateForGame, setResumedStateForGame] = useState<GameState | null>(null);

  const refreshPersistence = useCallback(async () => {
    const [loadedSettings, loadedStats, loadedRecords, active] = await Promise.all([
      loadSettings(),
      loadStatistics(),
      loadAllGameRecords(50),
      loadActiveGame(),
    ]);
    setSettings(loadedSettings);
    setStats(loadedStats);
    setRecords(loadedRecords);
    setSavedActiveState(active?.state ?? null);
  }, []);

  useEffect(() => {
    refreshPersistence();
  }, [refreshPersistence]);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleStartNewGame = async () => {
    await clearActiveGame();
    setSavedActiveState(null);
    setResumedStateForGame(null);
    setGameSessionKey((k) => k + 1);
    setRoute('game');
  };

  const handleContinueGame = () => {
    if (!savedActiveState) {
      handleStartNewGame();
      return;
    }
    setResumedStateForGame(savedActiveState);
    setGameSessionKey((k) => k + 1);
    setRoute('game');
  };

  const navigateTo = (next: PageRoute) => {
    setPreviousRoute(route);
    setRoute(next);
  };

  return (
    <div className="app-shell">
      {route === 'home' && (
        <HomePage
          stats={stats}
          recentRecords={records}
          hasActiveGame={Boolean(savedActiveState)}
          difficulty={settings.difficulty}
          practiceMode={settings.practiceMode}
          onStartNewGame={handleStartNewGame}
          onContinueGame={handleContinueGame}
          onNavigate={navigateTo}
        />
      )}

      {route === 'game' && (
        <GamePage
          key={gameSessionKey}
          settings={settings}
          resumedState={resumedStateForGame}
          onBackHome={() => {
            refreshPersistence();
            setRoute('home');
          }}
          onOpenRules={() => navigateTo('rules')}
          onRoundSaved={refreshPersistence}
        />
      )}

      {route === 'online' && (
        <OnlinePage
          settings={settings}
          initialRoomCode={initialRoomCode}
          onBackHome={() => {
            try {
              window.history.replaceState({}, '', window.location.pathname);
            } catch {
              // ignore
            }
            setRoute('home');
          }}
          onOpenRules={() => navigateTo('rules')}
        />
      )}

      {route === 'rules' && (
        <RulesPage
          config={settings.ruleConfig}
          onBack={() =>
            setRoute(
              previousRoute === 'game' || previousRoute === 'online'
                ? previousRoute
                : 'home'
            )
          }
          onBackHome={() => setRoute('home')}
          onOpenSettings={() => navigateTo('settings')}
        />
      )}

      {route === 'guide' && (
        <CardGuidePage onBack={() => setRoute('home')} />
      )}

      {route === 'history' && (
        <HistoryPage
          stats={stats}
          records={records}
          onBack={() => setRoute('home')}
          onResetStats={async () => {
            const empty = await resetStatistics();
            setStats(empty);
          }}
        />
      )}

      {route === 'settings' && (
        <SettingsPage
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onBack={() => setRoute('home')}
        />
      )}
    </div>
  );
};

export default App;
