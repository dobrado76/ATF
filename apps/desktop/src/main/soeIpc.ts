import path from 'node:path';
import { app, ipcMain, safeStorage } from 'electron';
import { IPC } from '../shared/contracts.js';
import { createR2ObjectStore } from './journalR2Store.js';
import { readSharedAdminSecrets } from './journalCredentials.js';
import { libraryService } from './libraryService.js';
import { SoeService } from './soeService.js';

export const soeService = new SoeService({
  root: () => libraryService.getRoot(),
  adminSecrets: () => readSharedAdminSecrets({
    filePath: path.join(app.getPath('userData'), 'journal-r2.v1.json'),
    secrets: safeStorage,
  }),
  createStore: (input) => createR2ObjectStore(input),
});

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'SOE request failed';
}

export function registerSoeHandlers(): void {
  ipcMain.handle(IPC.soeList, () => {
    try {
      return { ok: true as const, soes: soeService.list() };
    } catch (error) {
      return { ok: false as const, message: message(error), soes: [] };
    }
  });
  ipcMain.handle(IPC.soeSection, (_event, id: unknown, file: unknown) => {
    try {
      return soeService.section(String(id ?? ''), String(file ?? ''));
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeSaveRecord, (_event, input: unknown) => {
    try {
      return soeService.saveRecord(input as Parameters<SoeService['saveRecord']>[0]);
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeCreateRecord, (_event, input: unknown) => {
    try {
      return soeService.createRecord(input as Parameters<SoeService['createRecord']>[0]);
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeDeleteRecord, (_event, input: unknown) => {
    try {
      return soeService.deleteRecord(input as Parameters<SoeService['deleteRecord']>[0]);
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeAssets, (_event, id: unknown) => {
    try {
      return soeService.assets(String(id ?? ''));
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeImportAsset, (_event, input: unknown) => {
    try {
      const body = (input ?? {}) as { id?: string; publicPath?: string; bytesBase64?: string };
      const bytes = Buffer.from(body.bytesBase64 ?? '', 'base64');
      return soeService.importAsset({ id: body.id ?? '', publicPath: body.publicPath ?? '', bytes });
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeMaterializeAsset, async (_event, id: unknown, publicPath: unknown) => {
    try {
      return await soeService.materializeAsset(String(id ?? ''), String(publicPath ?? ''));
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeRefresh, async (_event, id: unknown) => {
    try {
      return await soeService.refresh(String(id ?? ''));
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soePublish, async (_event, id: unknown) => {
    try {
      return await soeService.publish(String(id ?? ''));
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeCreate, (_event, input: unknown) => {
    try {
      return soeService.create(input as Parameters<SoeService['create']>[0]);
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeConfig, (_event, id: unknown) => {
    try {
      return soeService.config(String(id ?? ''));
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeSaveConfig, (_event, input: unknown) => {
    try {
      return soeService.saveConfig(input as Parameters<SoeService['saveConfig']>[0]);
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
  ipcMain.handle(IPC.soeTest, async (_event, id: unknown) => {
    try {
      return await soeService.test(String(id ?? ''));
    } catch (error) {
      return { ok: false as const, message: message(error) };
    }
  });
}
