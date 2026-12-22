import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WORKFORCE_STORE_DIRS } from '@mmg/domain';
import { JARVIS_OWNER_PRINCIPAL_ID, JARVIS_TOOL_NAMES } from '@mmg/domain/jarvis';
import {
  BENCHMARK_SUITE_TOOL_NAMES,
  COMPETENCY_READINESS_TOOL_NAMES,
  DELIVERABLE_TOOL_NAMES,
  MEDIA_TOOL_NAMES,
  NOTEBOOKLM_TOOL_NAMES,
  MEDIA_PRODUCTION_TOOL_NAMES,
  VIDEO_STUDIO_TOOL_NAMES,
  MEETING_ROOM_TOOL_NAMES,
  APPLICATION_STUDIO_TOOL_NAMES,
  SCENARIO_LAB_TOOL_NAMES,
  EXTERNAL_COLLAB_TOOL_NAMES,
  MEMORY_EXPLORER_TOOL_NAMES,
  EXECUTIVE_COMMAND_TOOL_NAMES,
  EMAIL_INTEL_TOOL_NAMES,
  BUSINESS_OPS_TOOL_NAMES,
  ADVANCED_OPS_TOOL_NAMES,
  CAPABILITY_DISCOVERY_TOOL_NAMES,
  PASD_SUPPORT_TOOL_NAMES,
  KNOWLEDGE_FOUNDATIONS_TOOL_NAMES,
  PRINCIPAL_CONTEXT_TOOL_NAMES,
  COMPUTER_USE_TOOL_NAMES,
  WIKI_OPS_TOOL_NAMES,
  OBSERVABILITY_TOOL_NAMES,
  OPERATIONAL_TOOL_NAMES,
  REVIEW_BOARD_TOOL_NAMES,
} from '@mmg/domain/agentSurfaces';

/**
 * Architecture conformance. Each rule encodes a boundary from
 * docs/architecture/governance-boundaries.md. Allowlists are ratchets: adding
 * an entry is a reviewed decision, not a way to silence a failure.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function sourceFiles(relativeDir: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) out.push(full);
    }
  };
  walk(path.join(ROOT, relativeDir));
  return out;
}

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join('/');
const read = (file: string) => fs.readFileSync(file, 'utf8');

function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const re = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of source.matchAll(re)) specs.push(match[1] ?? match[2] ?? match[3]!);
  return specs;
}

function importersOf(files: string[], target: RegExp): string[] {
  return files.filter((file) => importSpecifiers(read(file)).some((spec) => target.test(spec))).map(rel).sort();
}

const MAIN = sourceFiles('apps/desktop/src/main');
const DOMAIN = sourceFiles('packages/domain/src');

describe('layering', () => {
  it('keeps the renderer away from Node, Electron and the main process', () => {
    const offenders = sourceFiles('apps/desktop/src/renderer').filter((file) =>
      importSpecifiers(read(file)).some(
        (spec) =>
          spec.startsWith('node:') ||
          ['fs', 'path', 'child_process', 'os', 'electron'].includes(spec) ||
          /(^|\/)main\//.test(spec),
      ),
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it('keeps the renderer off node-bearing domain barrels', () => {
    // `@mmg/domain` and `@mmg/domain/workforce` re-export Node modules (node:url, node:crypto).
    // Vite evaluates those re-exports in dev and the client fails to boot.
    // Prefer browser-safe subpaths (e.g. `@mmg/domain/chatAttachments/prompt`, `@mmg/domain/workforce/qaGate`).
    // `import type` from a barrel is erased and allowed; value imports are not.
    const rendererRoot = path.join(ROOT, 'apps/desktop/src/renderer');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(rendererRoot);
    const offenders = files.filter((file) =>
      /(?:^|\n)\s*import\s+(?!type\b)(?:type\s+\{[^}]*\}\s*,\s*)?[^'"]*?from\s+['"]@mmg\/domain(?:\/workforce)?['"]/.test(
        read(file),
      ),
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it('keeps preload free of main-process modules', () => {
    const offenders = sourceFiles('apps/desktop/src/preload').filter((file) =>
      importSpecifiers(read(file)).some((spec) => /(^|\/)main\//.test(spec)),
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it('keeps domain logic free of Electron, React and the desktop app', () => {
    const offenders = DOMAIN.filter((file) =>
      importSpecifiers(read(file)).some(
        (spec) => /^(electron|react|react-dom)(\/|$)/.test(spec) || /apps\/desktop/.test(spec),
      ),
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it('keeps schemas independent of domain', () => {
    const offenders = sourceFiles('packages/schemas/src').filter((file) =>
      importSpecifiers(read(file)).some((spec) => spec.startsWith('@mmg/domain')),
    );
    expect(offenders.map(rel)).toEqual([]);
  });
});

describe('outbound publication has one gated path', () => {
  it('limits who can construct provider clients', () => {
    expect(importersOf(MAIN, /\/directProviderClients\.js$/)).toEqual([
      'apps/desktop/src/main/marketingPublishingService.ts',
      // Read-only identity inspection (`inspect`), never `publish`.
      'apps/desktop/src/main/providerValidationService.ts',
      'apps/desktop/src/main/providerValidationStore.ts',
    ]);
    expect(importersOf(MAIN, /\/bufferClientFactory\.js$/)).toEqual([
      // Analytics reads only.
      'apps/desktop/src/main/marketingMetricsService.ts',
      'apps/desktop/src/main/marketingPublishingService.ts',
      // Connection and destination discovery only.
      'apps/desktop/src/main/marketingTransportService.ts',
    ]);
    expect(importersOf(MAIN, /\/mediumClient\.js$/)).toEqual(['apps/desktop/src/main/journalIpc.ts']);
  });

  it('reaches the publishing service only from human IPC and the gated executors', () => {
    expect(importersOf(MAIN, /\/marketingPublishingService\.js$/)).toEqual([
      // Reads the last Buffer queue snapshot for exceptions; bulk review stays human IPC.
      'apps/desktop/src/main/distributionCampaignService.ts',
      'apps/desktop/src/main/ipc.ts',
      'apps/desktop/src/main/publishingExecutorInstance.ts',
    ]);
  });

  it('marks background publishing calls as automation so they cannot backfill approval', () => {
    const source = read(path.join(ROOT, 'apps/desktop/src/main/marketingPublishingService.ts'));
    const internalCalls = [...source.matchAll(/this\.execute\(\{([\s\S]*?)\}\)/g)].map((match) => match[1]!);
    expect(internalCalls.length).toBeGreaterThan(0);
    for (const call of internalCalls) expect(call).toMatch(/origin:\s*'automation'/);
  });

  it('keeps promotion approval inside the review transition', () => {
    const transitions = MAIN.filter((file) => /allowPromotionApprovalTransition:\s*true/.test(read(file))).map(rel);
    expect(transitions).toEqual(['apps/desktop/src/main/libraryService.ts']);
    const bridges = MAIN.filter((file) => /syncPromotionApproval\(/.test(read(file))).map(rel).sort();
    expect(bridges).toEqual(['apps/desktop/src/main/hitlService.ts', 'apps/desktop/src/main/libraryService.ts']);
  });
});

describe('agent tools prepare; people publish', () => {
  const ALLOWED_VERBS = new Set([
    'list', 'get', 'search', 'read', 'sync', 'create', 'update', 'move', 'schedule', 'upsert',
    'propose', 'analyse', 'assess', 'prioritise', 'prepare', 'request', 'write', 'submit',
    // Read-only UI navigation (e.g. Jarvis navigateToView) — never mutates, publishes, or approves.
    'navigate',
    // Inbound-only feed refresh (e.g. Jarvis refreshNewsFolio) — fetches RSS/feeds into local Folio vault, never publishes, sends, deletes, or approves.
    'refresh',
    // Read-only SSRF-guarded web page fetch (e.g. Jarvis fetchWebPage) — never mutates, publishes, sends, deletes, or approves.
    'fetch',
    // Read-only SSRF-guarded web page image extraction (extractWebPageImages) — never mutates, publishes, sends, deletes, or approves.
    'extract',
    // Local-only SSRF-guarded inbound media import into Media Manager (importWebImage) — never publishes, sends, deletes, deploys, or approves.
    'import',
  ]);

  it('uses only preparation verbs', () => {
    const names = [
      ...OPERATIONAL_TOOL_NAMES,
      ...REVIEW_BOARD_TOOL_NAMES,
      ...MEDIA_TOOL_NAMES,
      ...DELIVERABLE_TOOL_NAMES,
      ...OBSERVABILITY_TOOL_NAMES,
      ...BENCHMARK_SUITE_TOOL_NAMES,
      ...COMPETENCY_READINESS_TOOL_NAMES,
      ...NOTEBOOKLM_TOOL_NAMES,
      ...MEDIA_PRODUCTION_TOOL_NAMES,
      ...VIDEO_STUDIO_TOOL_NAMES,
      ...MEETING_ROOM_TOOL_NAMES,
      ...APPLICATION_STUDIO_TOOL_NAMES,
      ...SCENARIO_LAB_TOOL_NAMES,
      ...EXTERNAL_COLLAB_TOOL_NAMES,
      ...MEMORY_EXPLORER_TOOL_NAMES,
      ...EXECUTIVE_COMMAND_TOOL_NAMES,
      ...EMAIL_INTEL_TOOL_NAMES,
      ...BUSINESS_OPS_TOOL_NAMES,
      ...ADVANCED_OPS_TOOL_NAMES,
      ...CAPABILITY_DISCOVERY_TOOL_NAMES,
      ...PASD_SUPPORT_TOOL_NAMES,
      ...KNOWLEDGE_FOUNDATIONS_TOOL_NAMES,
      ...PRINCIPAL_CONTEXT_TOOL_NAMES,
      ...COMPUTER_USE_TOOL_NAMES,
      ...WIKI_OPS_TOOL_NAMES,
      ...JARVIS_TOOL_NAMES,
    ];
    const verbs = names.map((name) => ({ name, verb: /^[a-z]+/.exec(name)?.[0] ?? '' }));
    expect(verbs.filter(({ verb }) => !ALLOWED_VERBS.has(verb)).map(({ name }) => name)).toEqual([]);
    expect(names.filter((name) => /publish|send|post|deploy|delete|approve(?!al)|transmit/i.test(name))).toEqual([]);
    // Outbound email send is human-only via HITL; agents only sync (read-only) and prepare drafts.
    expect(EMAIL_INTEL_TOOL_NAMES).toContain('syncEmailMailbox');
    expect(EMAIL_INTEL_TOOL_NAMES).toContain('prepareEmailReply');
    expect(EMAIL_INTEL_TOOL_NAMES).toContain('prepareEmailCompose');
    expect(BUSINESS_OPS_TOOL_NAMES).toContain('listLeads');
    expect(BUSINESS_OPS_TOOL_NAMES).toContain('prepareLeadCreate');
    expect(BUSINESS_OPS_TOOL_NAMES).toContain('prepareLeadStateUpdate');
  });

  it('keeps the agent adapter away from transport, approval and publish entry points', () => {
    const file = path.join(ROOT, 'apps/desktop/src/main/workforce/operationalWorkspace.ts');
    const source = read(file);
    const specs = importSpecifiers(source);
    expect(
      specs.filter((spec) =>
        /(marketingPublishingService|marketingTransportService|hitlService|journalService|journalIpc|mediumClient|publicationService|directProviderClients|bufferClient|settingsStore|aiConnections|publishingAccounts)\.js$/.test(spec),
      ),
    ).toEqual([]);
    expect(source).not.toMatch(/\.(publish|reviewPromotion|execute|decide|approve)\(/);
  });
});

describe('background work is registered', () => {
  it('runs recurring timers only from known schedulers', () => {
    expect(MAIN.filter((file) => /setInterval\(/.test(read(file))).map(rel).sort()).toEqual([
      'apps/desktop/src/main/jarvis/capsLockHoldMonitor.ts',
      'apps/desktop/src/main/libraryAccess/service.ts',
      'apps/desktop/src/main/newsIntelligenceScheduler.ts',
      'apps/desktop/src/main/publishingExecutor.ts',
      'apps/desktop/src/main/workforce/attentionService.ts',
      'apps/desktop/src/main/workforce/workforceService.ts',
    ]);
    expect(DOMAIN.filter((file) => /setInterval\(/.test(read(file))).map(rel)).toEqual([]);
  });
});

describe('library storage', () => {
  /** Entity folders (MMG-id files validated as entities) and non-record folders. */
  const NOT_RECORD_STORES = new Set([
    'units', 'positions', 'employees', 'teams', 'proposals', 'plans', 'executions', 'events', 'budgets', 'gaps', 'intents',
    'skills', 'skills-inbox', 'sessions', 'roles',
  ]);

  it('registers every workforce record store with library validation', () => {
    const dirs = new Set<string>();
    for (const file of [...MAIN, ...DOMAIN]) {
      for (const match of read(file).matchAll(/path\.join\(\s*\w+,\s*'workforce',\s*'([a-z0-9-]+)'/g)) dirs.add(match[1]!);
    }
    expect(dirs.size).toBeGreaterThan(20);
    expect([...dirs].filter((dir) => !WORKFORCE_STORE_DIRS.has(dir) && !NOT_RECORD_STORES.has(dir)).sort()).toEqual([]);
  });

  /**
   * Direct `writeFileSync` is not atomic. Canonical library writes use
   * `atomicWriteJson` / temp-then-rename. These files predate the rule or
   * write app-private state; new files must not join the list casually.
   */
  const DIRECT_WRITE_ALLOWLIST = [
    'apps/desktop/src/main/aiService.ts',
    'apps/desktop/src/main/automationMeasuresStore.ts',
    'apps/desktop/src/main/dailyChecksService.ts',
    'apps/desktop/src/main/dailyMotivationService.ts',
    'apps/desktop/src/main/documentsService.ts',
    'apps/desktop/src/main/documentAdsService.ts',
    'apps/desktop/src/main/ads/adsWin32.ts',
    'apps/desktop/src/main/workforce/deliverablesService.ts',
    'apps/desktop/src/main/githubService.ts',
    'apps/desktop/src/main/installAuth/ownerKeyStore.ts',
    'apps/desktop/src/main/installAuth/registryStore.ts',
    'apps/desktop/src/main/installAuth/store.ts',
    'apps/desktop/src/main/integrationsService.ts',
    'apps/desktop/src/main/journalCredentials.ts',
    'apps/desktop/src/main/journalMediaLibrary.ts',
    'apps/desktop/src/main/journalThumbnails.ts',
    'apps/desktop/src/main/libraryAccess/service.ts',
    'apps/desktop/src/main/libraryAccess/store.ts',
    'apps/desktop/src/main/libraryProfileService.ts',
    'apps/desktop/src/main/libraryService.ts',
    'apps/desktop/src/main/localPublishQueue.ts',
    'apps/desktop/src/main/marketingMetricsService.ts',
    'apps/desktop/src/main/marketingPublishingService.ts',
    'apps/desktop/src/main/marketingTransportService.ts',
    'apps/desktop/src/main/onboardingService.ts',
    'apps/desktop/src/main/providerValidationStore.ts',
    'apps/desktop/src/main/publicationService.ts',
    'apps/desktop/src/main/publishingAccounts.ts',
    'apps/desktop/src/main/publishingExecutorLock.ts',
    'apps/desktop/src/main/recoveryDrafts.ts',
    'apps/desktop/src/main/remoteUpdate/publish.ts',
    'apps/desktop/src/main/remoteUpdate/stamp.ts',
    'apps/desktop/src/main/searchService.ts',
    'apps/desktop/src/main/settingsStore.ts',
    'apps/desktop/src/main/soeFiles.ts',
    'apps/desktop/src/main/soeService.ts',
    'apps/desktop/src/main/telegram/store.ts',
    'apps/desktop/src/main/wikiService.ts',
    'apps/desktop/src/main/windowState.ts',
    'apps/desktop/src/main/workforce/capabilityService.ts',
    'apps/desktop/src/main/workforce/chatAttachmentService.ts',
    'apps/desktop/src/main/workforce/conversations.ts',
    'apps/desktop/src/main/workforce/engineerWorkspace.ts',
    'apps/desktop/src/main/workforce/jevService.ts',
    'apps/desktop/src/main/workforce/pendingCtoTurns.ts',
    'apps/desktop/src/main/workforce/skillsBankService.ts',
    'apps/desktop/src/main/workforce/workforceService.ts',
    'packages/domain/src/atomicWrite.ts',
    'packages/domain/src/atomicWriteText.ts',
    'packages/domain/src/backupRestore.ts',
    'packages/domain/src/channelIntelligence/store.ts',
    'packages/domain/src/demoLibraries/generate.ts',
    'packages/domain/src/demoLibraries/isolation.ts',
    'packages/domain/src/demoLibraries/scenarios.ts',
    'packages/domain/src/knowledgePackages/demoInstall.ts',
    'packages/domain/src/hitl/store.ts',
    'packages/domain/src/indexBuilder.ts',
    'packages/domain/src/initLibrary.ts',
    'packages/domain/src/journal/echoPublication.ts',
    'packages/domain/src/libraryProfile/io.ts',
    'packages/domain/src/marketingCampaignEngine/store.ts',
    'packages/domain/src/newsIntelligence/store.ts',
    'packages/domain/src/workforce/jevInstall.ts',
    'packages/domain/src/workforce/reviewBoard/store.ts',
    'packages/domain/src/personalities/store.ts',
    'packages/domain/src/personalities/load.ts',
    'packages/domain/src/personalities/validate.ts',

    'packages/domain/src/workforce/skillCatalogInstall.ts',
    'packages/domain/src/workforce/skillsBank.ts',
    'packages/domain/src/workforce/workEngine/skill.ts',
    // Binary PNG run artifacts and visual baselines; atomicWriteText is UTF-8 text only.
    'apps/desktop/src/main/testing/flowRunnerService.ts',
    // Per-attempt `.scr` script in a disposable NX workspace, not library storage.
    'apps/desktop/src/main/testing/nxAdapterService.ts',
    // Recorder PowerShell script under os.tmpdir(), not library storage.
    'apps/desktop/src/main/testing/uiaRecorderDriver.ts',
    // NX exports and model dump inside a disposable workspace, not library storage.
    'packages/domain/src/testing/nxAdapter.ts',
    // Known debt: release JUnit XML and release note under testing/releases are written directly.
    // Migrate to atomicWriteText and drop this entry.
    'packages/domain/src/testing/reports.ts',
  ];

  it('does not add new non-atomic writers', () => {
    const writers = [...MAIN, ...DOMAIN].filter((file) => /writeFileSync\(/.test(read(file))).map(rel).sort();
    expect(writers.filter((file) => !DIRECT_WRITE_ALLOWLIST.includes(file))).toEqual([]);
  });
});

describe('owner Jarvis principal surface', () => {
  it('keeps Jarvis as principal-scoped storage under workforce/jarvis, not staff or sqlite', () => {
    expect(WORKFORCE_STORE_DIRS.has('jarvis')).toBe(true);
    expect(JARVIS_OWNER_PRINCIPAL_ID).toBe('principal_owner');
    expect(JARVIS_OWNER_PRINCIPAL_ID).not.toMatch(/employee|org_unit|position/i);
    expect(JARVIS_TOOL_NAMES.length).toBeGreaterThan(0);

    const jarvisDomain = DOMAIN.filter((file) => rel(file).includes('packages/domain/src/jarvis/'));
    expect(jarvisDomain.length).toBeGreaterThan(0);
    for (const file of jarvisDomain) {
      const source = read(file);
      expect(source).not.toMatch(/better-sqlite3/);
      expect(source).not.toMatch(/from ['"]electron['"]/);
      expect(source).not.toMatch(/from ['"]react['"]/);
    }

    const service = path.join(ROOT, 'apps/desktop/src/main/jarvis/jarvisService.ts');
    expect(fs.existsSync(service)).toBe(true);
    const serviceSource = read(service);
    expect(serviceSource).not.toMatch(/better-sqlite3/);
    expect(serviceSource).toMatch(/@mmg\/domain\/jarvis/);
  });
});
