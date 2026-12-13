import { BrowserWindow, dialog, ipcMain } from 'electron';
import { IPC } from '../shared/contracts.js';
import { isProductionBuild } from './runtimeEnv.js';

type Level = 'log' | 'info' | 'warn' | 'error' | 'debug';

let installed = false;

function serialize(args: unknown[]): string {
  return args
    .map((a) => {
      if (typeof a === 'string') return a;
      if (a instanceof Error) return `${a.name}: ${a.message}\n${a.stack ?? ''}`.trim();
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ');
}

function broadcast(level: Level, message: string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC.debugLog, { level, message });
    }
  }
}

/**
 * Forward main-process diagnostics to the renderer's in-app Debug Console:
 * console.warn/error, uncaught exceptions, unhandled rejections, and every IPC
 * handler error (so a thrown handler is visible without opening a terminal).
 */
export function installDebugForwarder(): void {
  if (installed) return;
  installed = true;

  for (const level of ['warn', 'error'] as const) {
    const original = console[level] as (...args: unknown[]) => void;
    console[level] = (...args: unknown[]) => {
      broadcast(level, serialize(args));
      original.apply(console, args);
    };
  }

  process.on('uncaughtException', (err) => {
    broadcast('error', `[main] uncaughtException: ${err.stack ?? err.message}`);
    console.error('uncaughtException', err);
    // Packaged installs have no terminal — surface a dialog so a boot failure is never silent.
    if (isProductionBuild() && BrowserWindow.getAllWindows().length === 0) {
      try {
        dialog.showErrorBox(
          'Business Control Centre failed to start',
          err.stack ?? err.message ?? String(err),
        );
      } catch {
        /* ignore */
      }
    }
  });

  process.on('unhandledRejection', (reason) => {
    broadcast('error', `[main] unhandledRejection: ${serialize([reason])}`);
    console.error('unhandledRejection', reason);
  });

  // Wrap ipcMain.handle so any thrown/rejected handler is reported and then
  // re-thrown to preserve the existing renderer error contract.
  const originalHandle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = ((channel: string, listener: (...args: unknown[]) => unknown) => {
    originalHandle(channel, async (...args: unknown[]) => {
      try {
        return await (listener as (...a: unknown[]) => unknown)(...args);
      } catch (err) {
        const detail = err instanceof Error ? (err.stack ?? err.message) : String(err);
        broadcast('error', `[ipc:${channel}] ${detail}`);
        throw err;
      }
    });
  }) as typeof ipcMain.handle;
}
