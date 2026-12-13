import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { createDefaultConnection, providerMeta } from '../shared/aiConnections.js';
import { normaliseJarvisVoice } from '@mmg/domain/jarvis/voice';
import { DEFAULT_WEB_ACCESS_SETTINGS, normalizeWebAccessSettings } from '@mmg/domain/webAccess';
import type { AiConnection, AiConnectionProvider, AppSettings, UiState } from '../shared/contracts.js';
import {
  DAILY_CHECKS_MAX_RESONANCE_DOMAINS,
  DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS,
  DEFAULT_DAILY_CHECKS_RESONANCE_DOMAIN_ICONS,
  DEFAULT_EDITOR_SAVE_DELAY_MS,
  DEFAULT_JOURNAL_TIME_OFFSET,
  DEFAULT_JOURNAL_TOPICS,
  DEFAULT_JOURNAL_REMIX_TARGETS,
  normalizeEditorSaveDelayMs,
  normalizeIntegrationChannels,
  normalizeJournalRemixTargets,
  normalizeJournalTimeOffset,
  normalizeJournalTopics,
} from '../shared/contracts.js';

type StoredConnection = Omit<AiConnection, 'apiKey'> & {
  apiKey?: string;
  apiKeyEnc?: string;
};

/** On-disk shape: API keys are encrypted (OS secure storage), never plaintext. */
interface StoredSettings extends Omit<AppSettings, 'aiApiKey' | 'aiConnections' | 'mediumTokenConfigured' | 'newsletterAdminTokenConfigured'> {
  aiApiKey?: string;
  aiApiKeyEnc?: string;
  aiConnections?: StoredConnection[];
  mediumTokenEnc?: string;
  newsletterAdminTokenEnc?: string;
  webAccessBraveApiKeyEnc?: string;
  webAccessTavilyApiKeyEnc?: string;
}

function encryptSecret(value: string): string | undefined {
  if (!value) return undefined;
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.encryptString(value).toString('base64');
    }
  } catch {
    // fall through
  }
  return undefined;
}

function decryptSecret(enc: string | undefined): string {
  if (!enc) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(enc, 'base64'));
    }
  } catch {
    // fall through
  }
  return '';
}

const DEFAULT_CONNECTION = createDefaultConnection({
  id: 'conn-default-lm-studio',
  name: 'LM Studio',
  provider: 'lm_studio',
  baseUrl: 'http://127.0.0.1:1234/v1',
  model: 'local-model',
  apiKey: '',
});

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  libraryRoot: null,
  librariesHome: null,
  demoLibrariesHome: null,
  shippedDemoPackageIds: [],
  dismissedDemoPackageIds: [],
  recentLibraries: [],
  trackedLibraryRoots: [],
  trackedRemoteLibraryIds: null,
  documentsDropboxRoot: null,
  lsmStudioRoot: null,
  density: 'comfortable',
  aiEnabled: false,
  aiConnections: [DEFAULT_CONNECTION],
  aiActiveConnectionId: DEFAULT_CONNECTION.id,
  aiProvider: 'openai_compatible',
  aiBaseUrl: DEFAULT_CONNECTION.baseUrl,
  aiModel: DEFAULT_CONNECTION.model,
  aiApiKey: '',
  jarvisConnectionId: null,
  jarvisModel: '',
  jarvisVoice: normaliseJarvisVoice(undefined),
  webAccess: { ...DEFAULT_WEB_ACCESS_SETTINGS },
  safeMode: false,
  pathAliases: {},
  dailyChecksScoreGreenAtPct: 100,
  dailyChecksActivityFontPx: 16,
  dailyChecksResonanceDomains: [...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS],
  dailyChecksResonanceDomainIcons: {
    ...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAIN_ICONS,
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
};

const DEFAULT_UI: UiState = {
  lastRoute: '/',
  selectedEntityId: null,
  ipExplorerView: {
    showArchived: false,
    ipFilter: '',
    ipStatus: '',
    assetQ: '',
    assetStatus: '',
    assetType: '',
    collapsedIpIds: [],
  },
  coverageView: {
    showPublication: false,
    assetQ: '',
    ipId: '',
    kind: '',
    state: '',
    sortColumn: 'rank',
    sortDir: 'desc',
  },
  dashboardView: {
    severity: 'all',
    category: '',
    assetQ: '',
    ipId: '',
    showPublication: false,
    sortColumn: 'asset',
    sortDir: 'asc',
  },
  tasksView: {
    showArchived: false,
    titleFilter: '',
    taskTypeFilter: '',
    tagsFilter: '',
    statusFilter: '',
    view: 'grouped',
    sortColumn: 'rank',
    sortDir: 'asc',
    collapsedStatusIds: ['completed', 'rejected', 'cancelled', 'archived'],
  },
  documentsView: {
    collapsedFolderPaths: [],
    seenFolderPaths: [],
    folderDiscoveryPrimed: false,
    splitListPercent: 42,
    selectedCategoryId: null,
    showHidden: false,
    markdownViewMode: 'preview',
    htmlViewMode: 'preview',
    selectedRelativePath: null,
    wordWrap: true,
  },
  dailyChecksView: {
    splitListPercent: 62,
  },
  organizationView: {
    splitMidPercent: 58,
    employeeBudgetOpen: false,
  },
  workspaceView: {
    chatPercent: 64,
    sideTab: 'session',
    sessionHiddenTypes: [],
  },
  skillsView: {
    splitListPercent: 34,
  },
  memoryExplorerView: {
    lens: 'business',
    viewMode: 'table',
    sortBy: 'connections',
    sortDir: 'desc',
    kindFilter: 'all',
    graphLayout: 'yifan_hu',
  },
  marketingView: {
    tab: 'overview',
    lastCampaignId: '',
    campaignStatusFilter: 'current',
    promotionCampaignFilter: '',
    promotionApprovalFilter: '',
    promotionDeliveryFilter: '',
    promotionChannelFilter: '',
    promotionAssetFilter: '',
    promotionScheduleFilter: 'all',
    promotionGroupBy: 'approval',
    contentView: 'promotions',
    ideaCampaignFilter: '',
    ideaTagFilter: '',
    ideaStatusFilter: 'current',
    promotionTagFilter: '',
  },
  journalView: {
    editorMode: 'split',
    mediaView: 'grid',
    panel: 'edit',
    fieldsPercent: 28,
    sourcePercent: 50,
    blogId: '',
    topic: '',
    editorial: '',
    visibility: '',
    sortKey: 'updatedAt',
    sortDir: 'desc',
    pageSize: 25,
    mediaPageSize: 25,
  },
  wikiView: {
    markdownViewMode: 'preview',
    expandedFolderPaths: [],
    selectedPath: '',
    readFilter: 'all',
  },
};

const PROVIDER_IDS = new Set<AiConnectionProvider>([
  'openai',
  'gemini',
  'openrouter',
  'lm_studio',
  'custom',
]);

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function uiStatePath(): string {
  return path.join(app.getPath('userData'), 'ui-state.json');
}

function readJson<T>(file: string, fallback: T): T {
  try {
    if (!fs.existsSync(file)) return fallback;
    return { ...fallback, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return fallback;
  }
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function normalizeProvider(value: unknown): AiConnectionProvider {
  return typeof value === 'string' && PROVIDER_IDS.has(value as AiConnectionProvider)
    ? (value as AiConnectionProvider)
    : 'custom';
}

function decryptConnection(raw: StoredConnection): AiConnection {
  const key = raw.apiKeyEnc ? decryptSecret(raw.apiKeyEnc) : (raw.apiKey ?? '');
  const provider = normalizeProvider(raw.provider);
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createDefaultConnection().id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : providerMeta(provider).label,
    provider,
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : providerMeta(provider).defaultBaseUrl,
    model: typeof raw.model === 'string' ? raw.model : '',
    apiKey: key,
  };
}

function encryptConnection(c: AiConnection): StoredConnection {
  const stored: StoredConnection = {
    id: c.id,
    name: c.name,
    provider: c.provider,
    baseUrl: c.baseUrl,
    model: c.model,
  };
  const enc = encryptSecret(c.apiKey ?? '');
  if (enc) stored.apiKeyEnc = enc;
  return stored;
}

/** Mirror active connection onto flat fields used by aiService / publicationService. */
export function syncActiveAiFields(settings: AppSettings): AppSettings {
  const connections = Array.isArray(settings.aiConnections) ? settings.aiConnections : [];
  const active =
    connections.find((c) => c.id === settings.aiActiveConnectionId) ?? connections[0] ?? null;
  if (!active) {
    return {
      ...settings,
      aiConnections: [],
      aiActiveConnectionId: null,
      aiProvider: 'openai_compatible',
      aiBaseUrl: '',
      aiModel: '',
      aiApiKey: '',
    };
  }
  return {
    ...settings,
    aiConnections: connections,
    aiActiveConnectionId: active.id,
    aiProvider: 'openai_compatible',
    aiBaseUrl: active.baseUrl,
    aiModel: active.model,
    aiApiKey: active.apiKey,
  };
}

function migrateLegacyFlatToConnections(partial: {
  aiBaseUrl?: string;
  aiModel?: string;
  aiApiKey?: string;
  aiConnections?: StoredConnection[];
  aiActiveConnectionId?: string | null;
}): { connections: AiConnection[]; activeId: string | null } {
  if (Array.isArray(partial.aiConnections) && partial.aiConnections.length > 0) {
    const connections = partial.aiConnections.map(decryptConnection);
    const activeId =
      (typeof partial.aiActiveConnectionId === 'string' &&
        connections.some((c) => c.id === partial.aiActiveConnectionId) &&
        partial.aiActiveConnectionId) ||
      connections[0]!.id;
    return { connections, activeId };
  }

  const migrated = createDefaultConnection({
    id: 'conn-legacy',
    name: 'Default',
    provider: 'lm_studio',
    baseUrl: partial.aiBaseUrl?.trim() || DEFAULT_CONNECTION.baseUrl,
    model: partial.aiModel?.trim() || DEFAULT_CONNECTION.model,
    apiKey: partial.aiApiKey ?? '',
  });
  return { connections: [migrated], activeId: migrated.id };
}

/** If flat fields changed without touching aiConnections, write them into the active profile. */
function absorbFlatPatchIntoActive(
  current: AppSettings,
  patch: Partial<AppSettings>,
): AiConnection[] {
  if (patch.aiConnections) return patch.aiConnections;

  const connections = current.aiConnections.map((c) => ({ ...c }));
  const activeId = patch.aiActiveConnectionId ?? current.aiActiveConnectionId;
  const idx = connections.findIndex((c) => c.id === activeId);
  if (idx < 0) return connections;

  const next = { ...connections[idx]! };
  if (patch.aiBaseUrl !== undefined) next.baseUrl = patch.aiBaseUrl;
  if (patch.aiModel !== undefined) next.model = patch.aiModel;
  if (patch.aiApiKey !== undefined) next.apiKey = patch.aiApiKey;
  connections[idx] = next;
  return connections;
}

function normalizeDailyChecksScoreGreenAtPct(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 100;
  return Math.max(1, Math.min(100, Math.round(n)));
}

function normalizeDailyChecksActivityFontPx(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 16;
  return Math.max(10, Math.min(28, Math.round(n)));
}

function normalizeMarketingMetricsScheduler(
  value: unknown,
): AppSettings['marketingMetricsScheduler'] {
  const raw =
    value && typeof value === 'object'
      ? (value as Partial<AppSettings['marketingMetricsScheduler']>)
      : {};
  const interval = Number(raw.intervalMinutes);
  const enabled = raw.enabled === true;
  const validState =
    raw.state === 'idle' ||
    raw.state === 'running' ||
    raw.state === 'paused' ||
    raw.state === 'disabled'
      ? raw.state
      : enabled
        ? 'idle'
        : 'disabled';
  return {
    enabled,
    intervalMinutes: Number.isFinite(interval)
      ? Math.max(15, Math.min(24 * 60, Math.round(interval)))
      : 60,
    state: enabled ? validState : 'disabled',
    lastRunAt: typeof raw.lastRunAt === 'string' ? raw.lastRunAt : null,
    nextRunAt: typeof raw.nextRunAt === 'string' ? raw.nextRunAt : null,
    lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
    lastCampaignCount:
      typeof raw.lastCampaignCount === 'number' &&
      Number.isFinite(raw.lastCampaignCount)
        ? Math.max(0, Math.round(raw.lastCampaignCount))
        : 0,
  };
}

export function normalizeResonanceDomains(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const title = raw.trim();
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(title);
    if (out.length >= DAILY_CHECKS_MAX_RESONANCE_DOMAINS) break;
  }
  return out.length > 0 ? out : [...DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS];
}

function normalizeResonanceDomainIcons(
  value: unknown,
  resonanceDomains: string[],
): AppSettings['dailyChecksResonanceDomainIcons'] {
  const raw =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  const out: AppSettings['dailyChecksResonanceDomainIcons'] = {};
  for (const domain of resonanceDomains) {
    const key = domain.toLowerCase();
    const candidate = raw[key] ?? DEFAULT_DAILY_CHECKS_RESONANCE_DOMAIN_ICONS[key];
    out[key] =
      typeof candidate === 'string' && /^[A-Za-z][A-Za-z0-9]*$/.test(candidate)
        ? candidate
        : 'CircleDot';
  }
  return out;
}

/** Keep strain monitors as a subset of resonance domains (canonical casing). */
export function normalizeStrainDomains(
  value: unknown,
  resonanceDomains: string[],
): string[] {
  const allowed = new Map(resonanceDomains.map((d) => [d.toLowerCase(), d]));
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const key = raw.trim().toLowerCase();
    const canonical = allowed.get(key);
    if (!canonical || seen.has(key)) continue;
    seen.add(key);
    out.push(canonical);
  }
  return out;
}

function readStoredIntegrationChannels(): AppSettings['integrationChannels'] {
  try {
    const file = settingsPath();
    if (!fs.existsSync(file)) return undefined;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(parsed, 'integrationChannels')) return undefined;
    return normalizeIntegrationChannels(parsed.integrationChannels);
  } catch {
    return undefined;
  }
}

export function loadSettings(): AppSettings {
  const stored = readJson<StoredSettings>(settingsPath(), {
    ...DEFAULT_SETTINGS,
    aiConnections: [encryptConnection(DEFAULT_CONNECTION)],
  } as StoredSettings);

  const {
    aiApiKeyEnc,
    aiApiKey,
    aiConnections: storedConns,
    mediumTokenEnc,
    newsletterAdminTokenEnc,
    webAccessBraveApiKeyEnc,
    webAccessTavilyApiKeyEnc,
    ...rest
  } = stored;
  const legacyKey = aiApiKeyEnc ? decryptSecret(aiApiKeyEnc) : (aiApiKey ?? '');

  const { connections, activeId } = migrateLegacyFlatToConnections({
    aiBaseUrl: stored.aiBaseUrl,
    aiModel: stored.aiModel,
    aiApiKey: legacyKey,
    aiConnections: storedConns,
    aiActiveConnectionId: stored.aiActiveConnectionId,
  });

  const normalizedWebAccess = normalizeWebAccessSettings(stored.webAccess);
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...rest,
    aiConnections: connections,
    aiActiveConnectionId: activeId,
    aiApiKey: legacyKey,
    aiProvider: 'openai_compatible',
    mediumTokenConfigured: Boolean(mediumTokenEnc && decryptSecret(mediumTokenEnc)),
    newsletterAdminTokenConfigured: Boolean(newsletterAdminTokenEnc && decryptSecret(newsletterAdminTokenEnc)),
    webAccess: {
      ...normalizedWebAccess,
      braveApiKeyConfigured: Boolean(webAccessBraveApiKeyEnc && decryptSecret(webAccessBraveApiKeyEnc)),
      tavilyApiKeyConfigured: Boolean(webAccessTavilyApiKeyEnc && decryptSecret(webAccessTavilyApiKeyEnc)),
    },
  };
  if (!Array.isArray(merged.recentLibraries)) merged.recentLibraries = [];
  if (!Array.isArray(merged.trackedLibraryRoots)) merged.trackedLibraryRoots = [];
  if (merged.trackedRemoteLibraryIds != null) {
    merged.trackedRemoteLibraryIds = Array.isArray(merged.trackedRemoteLibraryIds)
      ? merged.trackedRemoteLibraryIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : null;
  }
  merged.documentsDropboxRoot =
    typeof merged.documentsDropboxRoot === 'string' && merged.documentsDropboxRoot.trim()
      ? merged.documentsDropboxRoot.trim()
      : null;
  merged.demoLibrariesHome =
    typeof merged.demoLibrariesHome === 'string' && merged.demoLibrariesHome.trim()
      ? merged.demoLibrariesHome.trim()
      : null;
  merged.shippedDemoPackageIds = Array.isArray(merged.shippedDemoPackageIds)
    ? merged.shippedDemoPackageIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  merged.dismissedDemoPackageIds = Array.isArray(merged.dismissedDemoPackageIds)
    ? merged.dismissedDemoPackageIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  merged.librariesHome =
    typeof merged.librariesHome === 'string' && merged.librariesHome.trim()
      ? merged.librariesHome.trim()
      : null;
  merged.dailyChecksScoreGreenAtPct = normalizeDailyChecksScoreGreenAtPct(
    merged.dailyChecksScoreGreenAtPct,
  );
  merged.dailyChecksActivityFontPx = normalizeDailyChecksActivityFontPx(
    merged.dailyChecksActivityFontPx,
  );
  merged.dailyChecksResonanceDomains = normalizeResonanceDomains(
    merged.dailyChecksResonanceDomains,
  );
  merged.dailyChecksResonanceDomainIcons = normalizeResonanceDomainIcons(
    merged.dailyChecksResonanceDomainIcons,
    merged.dailyChecksResonanceDomains,
  );
  merged.dailyChecksStrainDomains = normalizeStrainDomains(
    merged.dailyChecksStrainDomains,
    merged.dailyChecksResonanceDomains,
  );
  merged.marketingMetricsScheduler = normalizeMarketingMetricsScheduler(
    merged.marketingMetricsScheduler,
  );
  merged.journalTopics = normalizeJournalTopics(merged.journalTopics);
  merged.journalRemixTargets = normalizeJournalRemixTargets(merged.journalRemixTargets);
  merged.journalTimeOffset = normalizeJournalTimeOffset(merged.journalTimeOffset);
  merged.editorSaveDelayMs = normalizeEditorSaveDelayMs(merged.editorSaveDelayMs);
  merged.jarvisVoice = normaliseJarvisVoice(merged.jarvisVoice);
  merged.integrationChannels = readStoredIntegrationChannels();
  return syncActiveAiFields(merged);
}

export function saveSettings(
  patch: Partial<AppSettings> & {
    mediumIntegrationToken?: string;
    newsletterAdminToken?: string;
    webAccessBraveApiKey?: string;
    webAccessTavilyApiKey?: string;
  },
): AppSettings {
  const tokenUpdate = Object.prototype.hasOwnProperty.call(patch, 'mediumIntegrationToken')
    ? (patch.mediumIntegrationToken ?? '')
    : undefined;
  const newsletterTokenUpdate = Object.prototype.hasOwnProperty.call(patch, 'newsletterAdminToken')
    ? (patch.newsletterAdminToken ?? '')
    : undefined;
  const braveKeyUpdate = Object.prototype.hasOwnProperty.call(patch, 'webAccessBraveApiKey')
    ? (patch.webAccessBraveApiKey ?? '')
    : undefined;
  const tavilyKeyUpdate = Object.prototype.hasOwnProperty.call(patch, 'webAccessTavilyApiKey')
    ? (patch.webAccessTavilyApiKey ?? '')
    : undefined;
  const current = loadSettings();
  const connections = absorbFlatPatchIntoActive(current, patch);
  const {
    mediumIntegrationToken: _token,
    newsletterAdminToken: _newsletterToken,
    webAccessBraveApiKey: _braveKey,
    webAccessTavilyApiKey: _tavilyKey,
    ...settingsPatch
  } = patch;
  const nextRaw: AppSettings = {
    ...current,
    ...settingsPatch,
    aiConnections: connections,
    aiProvider: 'openai_compatible',
    webAccess: normalizeWebAccessSettings({
      ...current.webAccess,
      ...(settingsPatch.webAccess ?? {}),
    }),
  };
  nextRaw.dailyChecksScoreGreenAtPct = normalizeDailyChecksScoreGreenAtPct(
    nextRaw.dailyChecksScoreGreenAtPct,
  );
  nextRaw.dailyChecksActivityFontPx = normalizeDailyChecksActivityFontPx(
    nextRaw.dailyChecksActivityFontPx,
  );
  nextRaw.dailyChecksResonanceDomains = normalizeResonanceDomains(
    nextRaw.dailyChecksResonanceDomains,
  );
  nextRaw.dailyChecksResonanceDomainIcons = normalizeResonanceDomainIcons(
    nextRaw.dailyChecksResonanceDomainIcons,
    nextRaw.dailyChecksResonanceDomains,
  );
  nextRaw.dailyChecksStrainDomains = normalizeStrainDomains(
    nextRaw.dailyChecksStrainDomains,
    nextRaw.dailyChecksResonanceDomains,
  );
  nextRaw.marketingMetricsScheduler = normalizeMarketingMetricsScheduler(
    nextRaw.marketingMetricsScheduler,
  );
  nextRaw.journalTopics = normalizeJournalTopics(nextRaw.journalTopics);
  nextRaw.journalRemixTargets = normalizeJournalRemixTargets(nextRaw.journalRemixTargets);
  nextRaw.journalTimeOffset = normalizeJournalTimeOffset(nextRaw.journalTimeOffset);
  nextRaw.editorSaveDelayMs = normalizeEditorSaveDelayMs(nextRaw.editorSaveDelayMs);
  nextRaw.jarvisVoice = normaliseJarvisVoice(nextRaw.jarvisVoice);
  nextRaw.integrationChannels = nextRaw.integrationChannels === undefined
    ? undefined
    : normalizeIntegrationChannels(nextRaw.integrationChannels);
  if (patch.aiActiveConnectionId !== undefined) {
    nextRaw.aiActiveConnectionId = patch.aiActiveConnectionId;
  }
  const next = syncActiveAiFields(nextRaw);

  const { aiApiKey: _omitKey, aiConnections: _omitConns, mediumTokenConfigured: _configured, newsletterAdminTokenConfigured: _newsletterConfigured, ...rest } = next;
  const stored: StoredSettings = {
    ...rest,
    aiConnections: next.aiConnections.map(encryptConnection),
  };

  const flatEnc = encryptSecret(next.aiApiKey ?? '');
  if (flatEnc) {
    stored.aiApiKeyEnc = flatEnc;
  } else {
    delete stored.aiApiKeyEnc;
  }

  const previous = readJson<StoredSettings>(settingsPath(), {} as StoredSettings);
  let mediumTokenEnc = previous.mediumTokenEnc;
  if (tokenUpdate !== undefined) {
    const trimmed = tokenUpdate.trim();
    const enc = encryptSecret(trimmed);
    if (trimmed && !enc) throw new Error('Medium token was not saved. OS encryption is unavailable.');
    mediumTokenEnc = enc;
  }
  if (mediumTokenEnc) stored.mediumTokenEnc = mediumTokenEnc;
  else delete stored.mediumTokenEnc;
  next.mediumTokenConfigured = Boolean(mediumTokenEnc && decryptSecret(mediumTokenEnc));

  let newsletterAdminTokenEnc = previous.newsletterAdminTokenEnc;
  if (newsletterTokenUpdate !== undefined) {
    const trimmed = newsletterTokenUpdate.trim();
    const enc = encryptSecret(trimmed);
    if (trimmed && !enc) throw new Error('Newsletter admin token was not saved. OS encryption is unavailable.');
    newsletterAdminTokenEnc = enc;
  }
  if (newsletterAdminTokenEnc) stored.newsletterAdminTokenEnc = newsletterAdminTokenEnc;
  else delete stored.newsletterAdminTokenEnc;
  next.newsletterAdminTokenConfigured = Boolean(newsletterAdminTokenEnc && decryptSecret(newsletterAdminTokenEnc));

  let webAccessBraveApiKeyEnc = previous.webAccessBraveApiKeyEnc;
  if (braveKeyUpdate !== undefined) {
    const trimmed = braveKeyUpdate.trim();
    const enc = encryptSecret(trimmed);
    if (trimmed && !enc) throw new Error('Brave Search API key was not saved. OS encryption is unavailable.');
    webAccessBraveApiKeyEnc = enc;
  }
  if (webAccessBraveApiKeyEnc) stored.webAccessBraveApiKeyEnc = webAccessBraveApiKeyEnc;
  else delete stored.webAccessBraveApiKeyEnc;

  let webAccessTavilyApiKeyEnc = previous.webAccessTavilyApiKeyEnc;
  if (tavilyKeyUpdate !== undefined) {
    const trimmed = tavilyKeyUpdate.trim();
    const enc = encryptSecret(trimmed);
    if (trimmed && !enc) throw new Error('Tavily API key was not saved. OS encryption is unavailable.');
    webAccessTavilyApiKeyEnc = enc;
  }
  if (webAccessTavilyApiKeyEnc) stored.webAccessTavilyApiKeyEnc = webAccessTavilyApiKeyEnc;
  else delete stored.webAccessTavilyApiKeyEnc;

  next.webAccess = {
    ...next.webAccess,
    braveApiKeyConfigured: Boolean(webAccessBraveApiKeyEnc && decryptSecret(webAccessBraveApiKeyEnc)),
    tavilyApiKeyConfigured: Boolean(webAccessTavilyApiKeyEnc && decryptSecret(webAccessTavilyApiKeyEnc)),
  };
  stored.webAccess = { ...next.webAccess };

  writeJson(settingsPath(), stored);
  return next;
}

export function readWebAccessSecrets(): { braveApiKey: string; tavilyApiKey: string } {
  const stored = readJson<StoredSettings>(settingsPath(), {} as StoredSettings);
  return {
    braveApiKey: decryptSecret(stored.webAccessBraveApiKeyEnc),
    tavilyApiKey: decryptSecret(stored.webAccessTavilyApiKeyEnc),
  };
}

export function readMediumToken(): string {
  const stored = readJson<StoredSettings>(settingsPath(), {} as StoredSettings);
  return decryptSecret(stored.mediumTokenEnc);
}

export function readNewsletterAdminToken(): string {
  const stored = readJson<StoredSettings>(settingsPath(), {} as StoredSettings);
  return decryptSecret(stored.newsletterAdminTokenEnc);
}

export function loadUiState(): UiState {
  return readJson(uiStatePath(), DEFAULT_UI);
}

export function saveUiState(patch: Partial<UiState>): UiState {
  const next = { ...loadUiState(), ...patch };
  writeJson(uiStatePath(), next);
  return next;
}
