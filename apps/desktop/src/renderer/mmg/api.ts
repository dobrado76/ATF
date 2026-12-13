import { useEffect } from 'react';
import type { AppInfo, AppSettings, TaskAnalyticsDto } from '../../shared/contracts';
import { DEFAULT_EDITOR_SAVE_DELAY_MS, DEFAULT_JOURNAL_REMIX_TARGETS, DEFAULT_JOURNAL_TIME_OFFSET, DEFAULT_JOURNAL_TOPICS } from '../../shared/contracts';

export const FALLBACK_SETTINGS: AppSettings = {
  theme: 'dark',
  libraryRoot: null,
  librariesHome: null,
  demoLibrariesHome: null,
  recentLibraries: [],
  trackedLibraryRoots: [],
  trackedRemoteLibraryIds: null,
  documentsDropboxRoot: null,
  lsmStudioRoot: null,
  density: 'comfortable',
  aiEnabled: false,
  aiConnections: [],
  aiActiveConnectionId: null,
  aiProvider: 'openai_compatible',
  aiBaseUrl: '',
  aiModel: '',
  aiApiKey: '',
  jarvisConnectionId: null,
  jarvisModel: '',
  jarvisVoice: {
    duplex: 'full',
    interactionMode: 'live',
    sttProvider: 'openai',
    ttsProvider: 'openai',
    sttModel: 'whisper-1',
    ttsModel: 'gpt-4o-mini-tts',
    realtimeModel: 'gpt-realtime-2.1',
    voice: 'cedar',
    browserVoiceName: '',
    speechRate: 1,
    autoSpeak: true,
    vadSilenceMs: 800,
    vadThreshold: 0.005,
    minTranscriptChars: 2,
    minSpeechMs: 400,
    pauseWhileCapsLock: true,
    capsLockGateMode: 'hold_or_toggle',
    autoScreenCapture: true,
    autoNavigate: true,
  },
  webAccess: {
    enabled: true,
    preferredProvider: 'auto',
    braveApiKeyConfigured: false,
    tavilyApiKeyConfigured: false,
  },
  safeMode: false,
  pathAliases: {},
  dailyChecksScoreGreenAtPct: 100,
  dailyChecksActivityFontPx: 16,
  dailyChecksResonanceDomains: ['Physical', 'Creative', 'Connected', 'Cognitive'],
  dailyChecksResonanceDomainIcons: {
    physical: 'Dumbbell',
    creative: 'Palette',
    connected: 'Users',
    cognitive: 'Brain',
  },
  dailyChecksStrainDomains: [],
  marketingMetricsScheduler: {
    enabled: false,
    intervalMinutes: 60,
    state: 'disabled',
    lastRunAt: null,
    nextRunAt: null,
    lastError: null,
    lastCampaignCount: 0,
  },
  updateSource: '',
  helpUrl: '',
  journalTopics: [...DEFAULT_JOURNAL_TOPICS],
  journalRemixTargets: DEFAULT_JOURNAL_REMIX_TARGETS.map((target) => ({ ...target })),
  journalTimeOffset: DEFAULT_JOURNAL_TIME_OFFSET,
  editorSaveDelayMs: DEFAULT_EDITOR_SAVE_DELAY_MS,
  mediumTokenConfigured: false,
  newsletterAdminTokenConfigured: false,
  screenshotShortcut: 'CommandOrControl+Shift+S',
  screenshotCaptureMode: 'region',
  screenshotOpenComposer: true,
  screenshotDestinationEmployeeId: '',
  screenshotMaxAttachments: 12,
  screenshotComposerBounds: null,
  shippedDemoPackageIds: [],
  dismissedDemoPackageIds: [],
};

export const FALLBACK_APP_INFO: AppInfo = {
  version: 'unavailable',
  packaged: false,
  schemaVersion: '—',
};

/** True when the Electron preload bridge (or browser mock) is available. */
export function hasMmg(): boolean {
  return typeof window !== 'undefined' && Boolean((window as { mmg?: unknown }).mmg);
}

/** Safe wrapper — returns a no-op unsubscribe when preload is missing. */
export function subscribeDataChanged(callback: (payload: { reason: string }) => void): () => void {
  if (!hasMmg()) return () => {};
  return window.mmg.onDataChanged(callback);
}

export function useDataChanged(reload: () => void | Promise<void>): void {
  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => {
      void reload();
    });
  }, [reload]);
}

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value : [];
}

export function normalizeTaskAnalytics(raw: unknown): TaskAnalyticsDto | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<TaskAnalyticsDto>;
  const flow = o.flow;
  if (!flow || typeof flow !== 'object') return null;
  return {
    conflicts: asArray(o.conflicts),
    flow: {
      throughput: typeof flow.throughput === 'number' ? flow.throughput : 0,
      avgCycleTimeDays: flow.avgCycleTimeDays ?? null,
      wipByStatus: flow.wipByStatus && typeof flow.wipByStatus === 'object' ? flow.wipByStatus : {},
    },
  };
}
