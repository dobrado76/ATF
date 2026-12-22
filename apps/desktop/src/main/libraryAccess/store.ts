import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { LIBRARY_ACCESS_PORT } from './policy.js';
import {
  emptyLibraryAccessState,
  type LibraryAccessState,
  type PairedServer,
} from './registry.js';
import { renameSyncWithRetry } from '@mmg/domain';

type DiskPaired = Omit<PairedServer, 'token' | 'connected' | 'message'> & { tokenEnc?: string };

type DiskState = Omit<LibraryAccessState, 'server' | 'paired'> & {
  server: Omit<LibraryAccessState['server'], 'token'> & { tokenEnc?: string };
  paired: DiskPaired | null;
};

function accessPath(): string {
  return path.join(app.getPath('userData'), 'library-access.json');
}

function encrypt(value: string): string | undefined {
  if (!value) return undefined;
  try {
    if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(value).toString('base64');
  } catch {
    return undefined;
  }
  return undefined;
}

function decrypt(value: string | undefined): string {
  if (!value) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(value, 'base64'));
  } catch {
    return '';
  }
  return '';
}

export function loadLibraryAccess(): LibraryAccessState {
  const fallback = emptyLibraryAccessState(LIBRARY_ACCESS_PORT);
  try {
    if (!fs.existsSync(accessPath())) return fallback;
    const disk = JSON.parse(fs.readFileSync(accessPath(), 'utf8')) as DiskState;
    const pairedRaw = disk.paired
      ? {
          id: disk.paired.id,
          label: disk.paired.label,
          baseUrl: disk.paired.baseUrl,
          remoteInstanceId: disk.paired.remoteInstanceId,
          token: decrypt(disk.paired.tokenEnc),
          connected: false,
          message: null,
        }
      : null;
    const paired = pairedRaw && pairedRaw.token ? pairedRaw : null;
    // Without a usable pair token, never resurrect a cached remote catalogue.
    const remoteLibraries = paired && Array.isArray(disk.remoteLibraries) ? disk.remoteLibraries : [];
    return {
      ...fallback,
      ...disk,
      localLibraries: Array.isArray(disk.localLibraries) ? disk.localLibraries : [],
      remoteLibraries,
      unlinkedLocalRoots: Array.isArray(disk.unlinkedLocalRoots)
        ? disk.unlinkedLocalRoots.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [],
      server: {
        enabled: Boolean(disk.server?.enabled),
        listenHost: disk.server?.listenHost || '127.0.0.1',
        port: Number(disk.server?.port) || LIBRARY_ACCESS_PORT,
        token: decrypt(disk.server?.tokenEnc),
      },
      paired,
      selectedLibraryId: typeof disk.selectedLibraryId === 'string' ? disk.selectedLibraryId : null,
    };
  } catch {
    return fallback;
  }
}

export function saveLibraryAccess(state: LibraryAccessState): void {
  const serverToken = encrypt(state.server.token);
  if (state.server.token && !serverToken) {
    throw new Error('The library server token was not saved. OS encryption is unavailable.');
  }
  const pairedToken = state.paired ? encrypt(state.paired.token) : undefined;
  if (state.paired?.token && !pairedToken) {
    throw new Error('The pairing token was not saved. OS encryption is unavailable.');
  }
  const disk: DiskState = {
    version: 1,
    instanceId: state.instanceId,
    instanceLabel: state.instanceLabel,
    selectedLibraryId: state.selectedLibraryId,
    localLibraries: state.localLibraries,
    remoteLibraries: state.remoteLibraries,
    unlinkedLocalRoots: state.unlinkedLocalRoots ?? [],
    server: {
      enabled: state.server.enabled,
      listenHost: state.server.listenHost,
      port: state.server.port,
      ...(serverToken ? { tokenEnc: serverToken } : {}),
    },
    paired: state.paired && pairedToken
      ? {
          id: state.paired.id,
          label: state.paired.label,
          baseUrl: state.paired.baseUrl,
          remoteInstanceId: state.paired.remoteInstanceId,
          tokenEnc: pairedToken,
        }
      : null,
  };
  const file = accessPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(disk, null, 2), 'utf8');
  renameSyncWithRetry(temp, file);
}
