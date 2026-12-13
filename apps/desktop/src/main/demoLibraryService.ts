import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dialog, type BrowserWindow } from 'electron';
import {
  DEMO_OWNED_PATHS,
  DEMO_PACKAGES,
  brandBanner,
  brandIcon,
  demoCoverageAudit,
  demoGeneratedIds,
  demoInstanceSlug,
  demoLibraryId,
  demoPackageById,
  demoPackageSummary,
  generateDemoLibrary,
  readDemoLocalSettings,
  readDemoMarker,
  readDemoScenarios,
  readLibrarySummary,
  readScenarioRuns,
  readSeedConfig,
  recordScenarioRun,
  verifyScenario,
  writeDemoLocalSettings,
  type DemoPackage,
  type ScenarioRun,
} from '@mmg/domain';
import type {
  CreateLibraryResult,
  DemoLocalSettingsDto,
  DemoPackageDto,
  DemoScenarioDto,
  DemoScenarioMode,
  DemoStatusDto,
  DemoValidateResult,
  LibraryStatus,
  OpenLibraryResult,
} from '../shared/contracts.js';
import { contextSeedService } from './contextSeedService.js';
import { forgetDemoCache } from './demoIsolation.js';
import { demoStatus } from './libraryProfileService.js';
import { libraryService } from './libraryService.js';
import { workEngineService } from './workforce/workEngineService.js';
import { loadSettings, saveSettings } from './settingsStore.js';

export type DemoLibraryDeps = {
  getWindow: () => BrowserWindow | null;
  openLibraryAt: (root: string) => OpenLibraryResult;
  libraryFolderError: (root: string) => string | null;
  knownLibraryRoots: () => string[];
};

const MODES: readonly DemoScenarioMode[] = ['guided', 'manual', 'deterministic', 'live_ai'];

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

/**
 * The open library's demo package, but only if the library is the one MCC generated.
 * The library id is derived from the package, so a production library can never match.
 */
function ownedDemo(root: string | null): { root: string; pkg: DemoPackage; instance?: string } | { error: string } {
  if (!root) return { error: 'Open a demo library first.' };
  const marker = readDemoMarker(root);
  if (!marker) return { error: 'This library is not a demo library. MCC only resets or removes demo libraries.' };
  const pkg = demoPackageById(marker.packageId);
  if (!pkg) return { error: `This demo (${marker.packageId}) is not part of this version of MCC.` };
  const summary = readLibrarySummary(root);
  if (!summary || summary.id !== demoLibraryId(pkg, marker.instance)) {
    return { error: 'This library is marked as a demo, but its id does not match the demo package. MCC will not reset or remove it.' };
  }
  return { root, pkg, ...(marker.instance ? { instance: marker.instance } : {}) };
}

async function confirm(win: BrowserWindow | null, message: string, detail: string, button: string): Promise<boolean> {
  const options = { type: 'warning' as const, buttons: [button, 'Cancel'], defaultId: 1, cancelId: 1, message, detail, noLink: true };
  const answer = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
  return answer.response === 0;
}

async function indexSeeds(root: string): Promise<void> {
  for (const seed of readSeedConfig(root).seeds) {
    if (seed.enabled) await contextSeedService.rebuild(seed.id, true);
  }
}

/** Prefer a dedicated demo parent folder, separate from production libraries. */
export function resolveDemoLibrariesHome(): string {
  const settings = loadSettings();
  if (settings.demoLibrariesHome?.trim()) return path.resolve(settings.demoLibrariesHome.trim());
  if (settings.librariesHome?.trim()) {
    const parent = path.dirname(path.resolve(settings.librariesHome.trim()));
    const legacyDemo = path.join(parent, 'MMG-Demo-Libraries');
    const bccDemo = path.join(parent, 'BCC-Demo-Libraries');
    if (fs.existsSync(legacyDemo) && !fs.existsSync(bccDemo)) return legacyDemo;
    return bccDemo;
  }
  for (const root of depsKnownRootsFallback()) {
    const normalised = root.replace(/\\/g, '/');
    const match = normalised.match(/^(.*\/)(?:BCC|MMG)-Libraries(?:\/|$)/i);
    if (match?.[1]) {
      const parent = match[1];
      const legacyDemo = path.resolve(`${parent}MMG-Demo-Libraries`);
      const bccDemo = path.resolve(`${parent}BCC-Demo-Libraries`);
      if (fs.existsSync(legacyDemo) && !fs.existsSync(bccDemo)) return legacyDemo;
      return bccDemo;
    }
  }
  const legacyDefault = path.resolve('F:\\Sites-MMG\\MMG-Demo-Libraries');
  const bccDefault = path.resolve('F:\\Sites-MMG\\BCC-Demo-Libraries');
  if (fs.existsSync(legacyDefault) && !fs.existsSync(bccDefault)) return legacyDefault;
  return bccDefault;
}

function depsKnownRootsFallback(): string[] {
  const settings = loadSettings();
  return [settings.libraryRoot, ...(settings.recentLibraries ?? []), ...(settings.trackedLibraryRoots ?? [])]
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function demoFolderName(pkg: DemoPackage, instance?: string): string {
  const base = pkg.id.replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
  return instance ? `${base}-${instance}` : base;
}

function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0))];
}

function markDemoShipped(packageId: string): void {
  const settings = loadSettings();
  saveSettings({
    shippedDemoPackageIds: uniqueIds([...(settings.shippedDemoPackageIds ?? []), packageId]),
  });
}

function markDemoDismissed(packageId: string): void {
  const settings = loadSettings();
  saveSettings({
    dismissedDemoPackageIds: uniqueIds([...(settings.dismissedDemoPackageIds ?? []), packageId]),
    shippedDemoPackageIds: uniqueIds([...(settings.shippedDemoPackageIds ?? []), packageId]),
  });
}

export type SampleShipPlan =
  | { action: 'create'; packageId: string; target: string }
  | { action: 'skip'; packageId: string; reason: 'dismissed' | 'present' | 'already_shipped' | 'foreign_folder' };

/** Pure decision for one sample package — used by ensure + tests. */
export function planSampleShip(input: {
  packageId: string;
  target: string;
  dismissed: ReadonlySet<string>;
  shipped: ReadonlySet<string>;
  folderExists: boolean;
  folderEmpty: boolean;
  isOwnedDemo: boolean;
}): SampleShipPlan {
  const { packageId, target } = input;
  if (input.dismissed.has(packageId)) return { action: 'skip', packageId, reason: 'dismissed' };
  if (input.isOwnedDemo) return { action: 'skip', packageId, reason: 'present' };
  if (input.shipped.has(packageId)) return { action: 'skip', packageId, reason: 'already_shipped' };
  if (input.folderExists && !input.folderEmpty) return { action: 'skip', packageId, reason: 'foreign_folder' };
  return { action: 'create', packageId, target };
}

/**
 * Materialise shipped fictional samples once under the demo home.
 * Skips packages the user removed (dismissed) or that were already shipped
 * (so deleting the folder does not bring them back on upgrade).
 * Does not require installation authorisation.
 */
export function ensureShippedDemoSamples(): { home: string; created: string[]; skipped: string[] } {
  const home = resolveDemoLibrariesHome();
  fs.mkdirSync(home, { recursive: true });
  if (!loadSettings().demoLibrariesHome) {
    saveSettings({ demoLibrariesHome: home });
  }
  const settings = loadSettings();
  const dismissed = new Set(settings.dismissedDemoPackageIds ?? []);
  const shipped = new Set(settings.shippedDemoPackageIds ?? []);
  const created: string[] = [];
  const skipped: string[] = [];

  for (const pkg of DEMO_PACKAGES) {
    const target = path.join(home, demoFolderName(pkg));
    const existingMarker = readDemoMarker(target);
    const folderExists = fs.existsSync(target);
    const folderEmpty = !folderExists || fs.readdirSync(target).length === 0;
    const isOwnedDemo = Boolean(existingMarker?.packageId === pkg.id && readLibrarySummary(target));
    const plan = planSampleShip({
      packageId: pkg.id,
      target,
      dismissed,
      shipped,
      folderExists,
      folderEmpty,
      isOwnedDemo,
    });
    if (plan.action === 'skip') {
      if (plan.reason === 'present' || plan.reason === 'foreign_folder') markDemoShipped(pkg.id);
      if (plan.reason === 'already_shipped') markDemoDismissed(pkg.id);
      skipped.push(pkg.id);
      continue;
    }
    try {
      fs.mkdirSync(target, { recursive: true });
      generateDemoLibrary(pkg, target);
      markDemoShipped(pkg.id);
      shipped.add(pkg.id);
      created.push(pkg.id);
    } catch {
      skipped.push(pkg.id);
    }
  }
  forgetDemoCache();
  return { home, created, skipped };
}

/** First shipped sample root that still exists (for unauthorised try-out boot). */
export function firstShippedDemoRoot(): string | null {
  const home = resolveDemoLibrariesHome();
  for (const pkg of DEMO_PACKAGES) {
    const root = path.join(home, demoFolderName(pkg));
    if (readDemoMarker(root) && readLibrarySummary(root)) return root;
  }
  return null;
}

export function createDemoLibraryService(deps: DemoLibraryDeps) {
  return {
    demoHome(): { home: string } {
      return { home: resolveDemoLibrariesHome() };
    },

    ensureShipped(): { home: string; created: string[]; skipped: string[] } {
      return ensureShippedDemoSamples();
    },

    catalogue(): DemoPackageDto[] {
      const open = libraryService.getRoot();
      const installed = deps.knownLibraryRoots().flatMap((root) => {
        const marker = readDemoMarker(root);
        const summary = readLibrarySummary(root);
        return marker && summary ? [{ root, marker, name: summary.name }] : [];
      });
      return DEMO_PACKAGES.map((pkg) => {
        const summary = demoPackageSummary(pkg);
        return {
          ...summary,
          iconDataUrl: svgDataUrl(brandIcon(pkg.brand)),
          bannerDataUrl: svgDataUrl(brandBanner(pkg.brand)),
          installed: installed
            .filter((item) => item.marker.packageId === pkg.id)
            .map((item) => ({
              root: item.root,
              name: item.name,
              ...(item.marker.instance ? { instance: item.marker.instance } : {}),
              open: !!open && path.resolve(open) === path.resolve(item.root),
            })),
        };
      });
    },

    async install(input: {
      packageId: string;
      instance?: string;
      /** When true, install under the demo home without a folder picker. */
      useDemoHome?: boolean;
    }): Promise<CreateLibraryResult> {
      const pkg = demoPackageById(input.packageId);
      if (!pkg) return { ok: false, error: 'That demo is not available.' };
      const instance = input.instance ? demoInstanceSlug(input.instance) : undefined;
      if (input.instance && !instance) return { ok: false, error: 'Use letters or numbers for the copy name.' };
      const clash = deps.knownLibraryRoots().find((root) => {
        const marker = readDemoMarker(root);
        return marker?.packageId === pkg.id && (marker.instance ?? '') === (instance ?? '');
      });
      if (clash) {
        return { ok: false, error: `This demo is already installed at ${clash}. Open it, reset it, or install a copy with a different name.` };
      }

      let target: string;
      const preferHome = input.useDemoHome !== false;
      if (preferHome) {
        const home = resolveDemoLibrariesHome();
        fs.mkdirSync(home, { recursive: true });
        if (!loadSettings().demoLibrariesHome) {
          saveSettings({ demoLibrariesHome: home });
        }
        target = path.join(home, demoFolderName(pkg, instance));
        if (fs.existsSync(target) && fs.readdirSync(target).length > 0) {
          return {
            ok: false,
            error: `Demo folder already exists and is not empty:\n${target}\nOpen it from the library list, or remove it first.`,
          };
        }
      } else {
        const win = deps.getWindow();
        const home = resolveDemoLibrariesHome();
        const options = {
          title: `Choose an empty folder for the ${pkg.name} demo`,
          buttonLabel: 'Install demo here',
          defaultPath: home,
          properties: ['openDirectory' as const, 'createDirectory' as const, 'promptToCreate' as const],
        };
        const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
        if (picked.canceled || !picked.filePaths[0]) return { ok: false, error: 'Selection cancelled', cancelled: true };
        target = path.resolve(picked.filePaths[0]);
        if (fs.existsSync(target) && fs.readdirSync(target).length > 0) {
          return { ok: false, error: 'Choose an empty folder. Each demo is its own library.' };
        }
      }

      const blocked = deps.libraryFolderError(target);
      if (blocked) return { ok: false, error: blocked };
      try {
        fs.mkdirSync(target, { recursive: true });
        generateDemoLibrary(pkg, target, instance ? { instance } : {});
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
      forgetDemoCache();
      const opened = deps.openLibraryAt(target);
      if (!opened.ok) return opened;
      await indexSeeds(target);
      return opened;
    },

    async reset(): Promise<{ ok: true; status: LibraryStatus } | { ok: false; message: string; cancelled?: boolean }> {
      const owned = ownedDemo(libraryService.getRoot());
      if ('error' in owned) return { ok: false, message: owned.error };
      const ok = await confirm(
        deps.getWindow(),
        `Reset “${owned.pkg.name}”?`,
        'Everything in this demo goes back to its starting state. Work done in the demo, scenario runs and approvals are removed. Your other libraries are not touched.',
        'Reset demo',
      );
      if (!ok) return { ok: false, message: 'Reset cancelled.', cancelled: true };
      for (const relative of DEMO_OWNED_PATHS) {
        fs.rmSync(path.join(owned.root, relative), { recursive: true, force: true });
      }
      generateDemoLibrary(owned.pkg, owned.root, owned.instance ? { instance: owned.instance } : {});
      forgetDemoCache();
      const opened = deps.openLibraryAt(owned.root);
      if (!opened.ok) return { ok: false, message: opened.error };
      await indexSeeds(owned.root);
      return { ok: true, status: opened.status };
    },

    async remove(input: { root: string }): Promise<{ ok: true } | { ok: false; message: string; cancelled?: boolean }> {
      const owned = ownedDemo(path.resolve(input.root));
      if ('error' in owned) return { ok: false, message: owned.error };
      const ok = await confirm(
        deps.getWindow(),
        `Remove the “${owned.pkg.name}” demo?`,
        `This deletes the demo library folder:\n${owned.root}\n\nShipped samples are not recreated after you remove them (including on upgrade). You can still install a fresh copy later from Demo libraries.`,
        'Remove demo',
      );
      if (!ok) return { ok: false, message: 'Removal cancelled.', cancelled: true };
      const open = libraryService.getRoot();
      if (open && path.resolve(open) === owned.root) libraryService.close();
      fs.rmSync(owned.root, { recursive: true, force: true });
      // Default shipped instance only — named copies do not block reinstall of the sample.
      if (!owned.instance) markDemoDismissed(owned.pkg.id);
      forgetDemoCache();
      return { ok: true };
    },

    validate(): DemoValidateResult {
      const root = libraryService.getRoot();
      if (!root || !readDemoMarker(root)) return { ok: false, message: 'Open a demo library first.' };
      const validation = libraryService.validate();
      const coverage = demoCoverageAudit(root);
      const empty = coverage.filter((row) => !row.ok);
      return {
        ok: true,
        valid: validation.ok && empty.length === 0,
        findings: validation.findings,
        coverage,
        message: [
          validation.ok ? 'Every record passes its schema.' : `${validation.findings.length} record problem(s).`,
          empty.length ? `${empty.length} section(s) have less content than a demo needs.` : 'Every visible section has content.',
        ].join(' '),
      };
    },

    scenarios(): { ok: true; scenarios: DemoScenarioDto[] } | { ok: false; message: string } {
      const root = libraryService.getRoot();
      if (!root || !readDemoMarker(root)) return { ok: false, message: 'Open a demo library first.' };
      const runs = readScenarioRuns(root);
      const pkg = demoPackageById(readDemoMarker(root)!.packageId);
      const names = new Map(pkg?.employees.map((item) => [item.key, item.name]) ?? []);
      return {
        ok: true,
        scenarios: readDemoScenarios(root).map((item) => ({
          id: item.id,
          title: item.title,
          problem: item.problem,
          initialState: item.initialState,
          prompt: item.prompt,
          coordinatorEmployeeId: item.coordinatorEmployeeId,
          coordinatorName: names.get(item.coordinatorKey) ?? item.coordinatorKey,
          capabilities: item.capabilities,
          successCriteria: item.successCriteria.map((criterion) => ({ id: criterion.id, text: criterion.text })),
          verification: item.verification,
          requiredAccess: item.requiredAccess,
          inferenceBudgetUsd: item.inferenceBudgetUsd,
          affectedRecords: item.affectedRecords.map(({ id, title, entityType }) => ({ id, title, entityType })),
          runs: runs.filter((run) => run.scenarioId === item.id),
        })),
      };
    },

    /**
     * Guided and manual runs only record a start time; the person drives MCC. Deterministic
     * runs submit the prompt to the Work Engine on the offline mock provider. Live AI runs
     * need the per-library opt-in and stay inside the scenario's budget. Nothing skips HITL.
     */
    async startScenario(input: { scenarioId: string; mode: DemoScenarioMode }) {
      const root = libraryService.getRoot();
      if (!root || !readDemoMarker(root)) return { ok: false as const, message: 'Open a demo library first.' };
      if (!MODES.includes(input.mode)) return { ok: false as const, message: 'Unknown scenario mode.' };
      const scenario = readDemoScenarios(root).find((item) => item.id === input.scenarioId);
      if (!scenario) return { ok: false as const, message: 'That scenario is not in this demo.' };
      const settings = readDemoLocalSettings(root);
      if (input.mode === 'live_ai' && !settings.liveAi) {
        return { ok: false as const, message: 'Live AI is off for this demo. Turn it on first; it uses your configured providers and can cost money.' };
      }
      const run: ScenarioRun = { id: randomUUID(), scenarioId: scenario.id, mode: input.mode, startedAt: new Date().toISOString() };
      if (input.mode === 'deterministic' || input.mode === 'live_ai') {
        const live = input.mode === 'live_ai';
        const submitted = await workEngineService.submit({
          request: scenario.prompt,
          coordinatorEmployeeId: scenario.coordinatorEmployeeId,
          maxCostUsd: live ? Math.min(scenario.inferenceBudgetUsd, settings.liveAiBudgetUsd) : 0,
          permittedActions: ['modify_canonical_data'],
          allowExternalProviders: live,
          start: true,
        });
        if (!submitted.ok) return { ok: false as const, message: submitted.message };
        run.workSpecId = submitted.spec.id;
      }
      recordScenarioRun(root, run);
      const message = {
        guided: 'Scenario started. Follow the steps, then verify.',
        manual: 'Scenario started. Work through it in MCC, then verify.',
        deterministic: 'Scripted run started on the offline mock provider. This shows the workflow, not a model’s reasoning.',
        live_ai: 'Live AI run started. Employees use your configured providers within the scenario budget.',
      }[input.mode];
      return { ok: true as const, run, message };
    },

    verifyScenario(input: { runId: string }) {
      const root = libraryService.getRoot();
      const marker = readDemoMarker(root);
      if (!root || !marker) return { ok: false as const, message: 'Open a demo library first.' };
      const run = readScenarioRuns(root).find((item) => item.id === input.runId);
      if (!run) return { ok: false as const, message: 'That run is not in this demo.' };
      const scenario = readDemoScenarios(root).find((item) => item.id === run.scenarioId);
      const pkg = demoPackageById(marker.packageId);
      if (!scenario || !pkg) return { ok: false as const, message: 'That scenario is not in this demo.' };
      const verification = verifyScenario({
        root,
        scenario,
        run,
        baselineIds: demoGeneratedIds(pkg, marker.instance),
        now: new Date().toISOString(),
      });
      return { ok: true as const, verification };
    },

    setSettings(input: Partial<DemoLocalSettingsDto>): { ok: true; demo: DemoStatusDto } | { ok: false; message: string } {
      const root = libraryService.getRoot();
      if (!root || !readDemoMarker(root)) return { ok: false, message: 'Open a demo library first.' };
      const current = readDemoLocalSettings(root);
      writeDemoLocalSettings(root, {
        liveAi: typeof input.liveAi === 'boolean' ? input.liveAi : current.liveAi,
        liveAiBudgetUsd: typeof input.liveAiBudgetUsd === 'number' && input.liveAiBudgetUsd >= 0 ? Math.min(input.liveAiBudgetUsd, 50) : current.liveAiBudgetUsd,
        presentationMode: typeof input.presentationMode === 'boolean' ? input.presentationMode : current.presentationMode,
      });
      return { ok: true, demo: demoStatus(root)! };
    },
  };
}
