import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/contracts.js';
import { longRunningChannel } from './client.js';
import { forwardDecision, remoteBlockMessage } from './policy.js';
import { librarySession } from './session.js';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const handlers = new Map<string, Handler>();
let installed = false;

export function installLibraryIpcRouter(): void {
  if (installed) return;
  installed = true;
  const original = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = ((channel: string, listener: Handler) => {
    handlers.set(channel, listener);
    return original(channel, (async (event, ...args) => {
      const decision = forwardDecision(channel, librarySession().mode());
      if (decision === 'blocked') throw new Error(remoteBlockMessage(channel));
      if (decision === 'forward') {
        const { shouldServeDocumentsLocally, ensureDocumentsMirror } = await import('./documentsMirror.js');
        if (shouldServeDocumentsLocally(channel)) {
          if (channel !== IPC.documentsGet) await ensureDocumentsMirror();
          return listener(event, ...args);
        }
        const timeout = longRunningChannel(channel) ? 15 * 60 * 1000 : 45_000;
        return librarySession().forward(channel, args, timeout);
      }
      return listener(event, ...args);
    }) as typeof listener);
  }) as typeof ipcMain.handle;
}

/** Run the home handler for a remote request. Do not forward it again. */
export function invokeRegisteredHandler(channel: string, args: unknown[]): Promise<unknown> {
  const handler = handlers.get(channel);
  if (!handler) throw new Error(`Unknown library operation: ${channel}`);
  return Promise.resolve(handler({ sender: null } as unknown as IpcMainInvokeEvent, ...args));
}
