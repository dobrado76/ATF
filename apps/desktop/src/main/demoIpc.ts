import { ipcMain } from 'electron';
import { IPC, type DemoScenarioMode, type LibraryProfileImageKind } from '../shared/contracts.js';
import { createDemoLibraryService, type DemoLibraryDeps } from './demoLibraryService.js';
import { libraryProfileService } from './libraryProfileService.js';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Library identity and demo library handlers. */
export function registerDemoHandlers(deps: DemoLibraryDeps): void {
  const demos = createDemoLibraryService(deps);

  ipcMain.handle(IPC.libraryProfileGet, async () => libraryProfileService.get());
  ipcMain.handle(IPC.libraryProfileSave, async (_event, profile: unknown) => libraryProfileService.save(profile));
  ipcMain.handle(IPC.libraryProfileImportImage, async (_event, kind: unknown) =>
    libraryProfileService.importImage(text(kind) as LibraryProfileImageKind, deps.getWindow()),
  );

  ipcMain.handle(IPC.demoCatalogue, async () => demos.catalogue());
  ipcMain.handle(IPC.demoHome, async () => demos.demoHome());
  ipcMain.handle(IPC.demoInstall, async (_event, input: unknown) => {
    const body = record(input);
    const instance = text(body.instance).trim();
    return demos.install({
      packageId: text(body.packageId),
      ...(instance ? { instance } : {}),
      useDemoHome: body.useDemoHome !== false,
    });
  });
  ipcMain.handle(IPC.demoReset, async () => demos.reset());
  ipcMain.handle(IPC.demoRemove, async (_event, input: unknown) => demos.remove({ root: text(record(input).root) }));
  ipcMain.handle(IPC.demoValidate, async () => demos.validate());
  ipcMain.handle(IPC.demoScenariosList, async () => demos.scenarios());
  ipcMain.handle(IPC.demoScenarioStart, async (_event, input: unknown) => {
    const body = record(input);
    return demos.startScenario({ scenarioId: text(body.scenarioId), mode: text(body.mode) as DemoScenarioMode });
  });
  ipcMain.handle(IPC.demoScenarioVerify, async (_event, input: unknown) => demos.verifyScenario({ runId: text(record(input).runId) }));
  ipcMain.handle(IPC.demoSettingsSet, async (_event, input: unknown) => {
    const body = record(input);
    return demos.setSettings({
      ...(typeof body.liveAi === 'boolean' ? { liveAi: body.liveAi } : {}),
      ...(typeof body.liveAiBudgetUsd === 'number' ? { liveAiBudgetUsd: body.liveAiBudgetUsd } : {}),
      ...(typeof body.presentationMode === 'boolean' ? { presentationMode: body.presentationMode } : {}),
    });
  });
}
