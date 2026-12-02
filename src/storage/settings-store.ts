import {
  DEFAULT_HENGYANG_CONFIG,
  cloneRuleConfig,
  type AIDifficulty,
  type HengyangRuleConfig,
} from '../rules/hengyang';
import { STORES, idbGet, idbPut } from './database';

export interface AppSettings {
  readonly id: 'app_settings';
  difficulty: AIDifficulty;
  animationsEnabled: boolean;
  soundEnabled: boolean;
  bgmEnabled: boolean;
  voiceEnabled: boolean;
  practiceMode: boolean;
  ruleConfig: HengyangRuleConfig;
}

export function createDefaultSettings(): AppSettings {
  return {
    id: 'app_settings',
    difficulty: 'normal',
    animationsEnabled: true,
    soundEnabled: true,
    bgmEnabled: true,
    voiceEnabled: true,
    practiceMode: false,
    ruleConfig: cloneRuleConfig(DEFAULT_HENGYANG_CONFIG),
  };
}

export async function loadSettings(): Promise<AppSettings> {
  const saved = await idbGet<AppSettings>(STORES.SETTINGS, 'app_settings');
  if (!saved) return createDefaultSettings();
  return {
    ...createDefaultSettings(),
    ...saved,
    ruleConfig: cloneRuleConfig(saved.ruleConfig),
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await idbPut(STORES.SETTINGS, settings);
}
