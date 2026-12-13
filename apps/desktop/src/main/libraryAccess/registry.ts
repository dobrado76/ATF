import { randomUUID } from 'node:crypto';
import os from 'node:os';

export type LocalLibraryRecord = {
  id: string;
  name: string;
  root: string;
  schemaVersion: string;
  available: boolean;
};

export type RemoteLibraryRecord = {
  id: string;
  name: string;
  schemaVersion: string;
  ownerInstanceId: string;
  ownerLabel: string;
  serverId: string;
  available: boolean;
  entityCount: number;
  lastError?: string;
};

export type PairedServer = {
  id: string;
  label: string;
  baseUrl: string;
  token: string;
  remoteInstanceId: string;
  connected: boolean;
  message: string | null;
};

export type LibraryAccessState = {
  version: 1;
  instanceId: string;
  instanceLabel: string;
  selectedLibraryId: string | null;
  localLibraries: LocalLibraryRecord[];
  remoteLibraries: RemoteLibraryRecord[];
  /**
   * Library folder paths the user removed from My Libraries without deleting files.
   * Home discovery must not re-add these until the user opens that folder again.
   */
  unlinkedLocalRoots: string[];
  server: {
    enabled: boolean;
    listenHost: string;
    port: number;
    token: string;
  };
  paired: PairedServer | null;
};

export type PublicLibrary = {
  id: string;
  name: string;
  schemaVersion: string;
};

export function emptyLibraryAccessState(port: number, label = os.hostname()): LibraryAccessState {
  return {
    version: 1,
    instanceId: `mcc-${randomUUID()}`,
    instanceLabel: label,
    selectedLibraryId: null,
    localLibraries: [],
    remoteLibraries: [],
    unlinkedLocalRoots: [],
    server: { enabled: false, listenHost: '127.0.0.1', port, token: '' },
    paired: null,
  };
}

function samePath(a: string, b: string): boolean {
  return a.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() === b.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
}

export function normalizeLibraryRootKey(root: string): string {
  return root.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
}

export function isUnlinkedLocalRoot(state: LibraryAccessState, root: string): boolean {
  const key = normalizeLibraryRootKey(root);
  return state.unlinkedLocalRoots.some((item) => normalizeLibraryRootKey(item) === key);
}

export function upsertLocalLibrary(
  state: LibraryAccessState,
  library: { id: string; name: string; root: string; schemaVersion: string },
  options: { select?: boolean } = {},
): LibraryAccessState {
  const rest = state.localLibraries.filter((item) => item.id !== library.id && !samePath(item.root, library.root));
  const next: LocalLibraryRecord = { ...library, available: true };
  const key = normalizeLibraryRootKey(library.root);
  return {
    ...state,
    localLibraries: [next, ...rest],
    // Opening or registering again clears a prior “remove from list”.
    unlinkedLocalRoots: state.unlinkedLocalRoots.filter((item) => normalizeLibraryRootKey(item) !== key),
    selectedLibraryId: options.select === false ? state.selectedLibraryId : library.id,
  };
}

export function selectLibrary(state: LibraryAccessState, id: string): { state: LibraryAccessState; error?: string } {
  const known = state.localLibraries.some((item) => item.id === id) || state.remoteLibraries.some((item) => item.id === id);
  if (!known) return { state, error: 'That library is not on this computer or the paired server.' };
  return { state: { ...state, selectedLibraryId: id } };
}

export function selectedRecord(state: LibraryAccessState): LocalLibraryRecord | RemoteLibraryRecord | null {
  if (!state.selectedLibraryId) return null;
  return (
    state.localLibraries.find((item) => item.id === state.selectedLibraryId) ??
    state.remoteLibraries.find((item) => item.id === state.selectedLibraryId) ??
    null
  );
}

export function selectedLocation(state: LibraryAccessState): 'local' | 'remote' | 'none' {
  const selected = selectedRecord(state);
  if (!selected) return 'none';
  return state.localLibraries.some((item) => item.id === selected.id) ? 'local' : 'remote';
}

export function mergeDiscoveredLibraries(
  state: LibraryAccessState,
  server: { id: string; instanceId: string; label: string },
  libraries: readonly PublicLibrary[],
): LibraryAccessState {
  const previous = state.remoteLibraries.filter((item) => item.serverId === server.id);
  const seen = new Set(libraries.map((item) => item.id));
  const updated: RemoteLibraryRecord[] = libraries.map((item) => {
    const prior = previous.find((entry) => entry.id === item.id);
    return {
      id: item.id,
      name: item.name,
      schemaVersion: item.schemaVersion,
      ownerInstanceId: server.instanceId,
      ownerLabel: server.label,
      serverId: server.id,
      available: true,
      entityCount: prior?.entityCount ?? 0,
    };
  });
  const missing = previous
    .filter((item) => !seen.has(item.id))
    .map((item) => ({
      ...item,
      available: false,
      lastError: 'This library is no longer listed by the home server.',
    }));
  const others = state.remoteLibraries.filter((item) => item.serverId !== server.id);
  return { ...state, remoteLibraries: [...others, ...updated, ...missing] };
}

export function markServerOffline(state: LibraryAccessState, serverId: string, message: string): LibraryAccessState {
  return {
    ...state,
    paired: state.paired && state.paired.id === serverId ? { ...state.paired, connected: false, message } : state.paired,
    remoteLibraries: state.remoteLibraries.map((item) =>
      item.serverId === serverId ? { ...item, available: false, lastError: message } : item,
    ),
  };
}

export function markServerOnline(
  state: LibraryAccessState,
  serverId: string,
  libraries: readonly PublicLibrary[],
  owner: { instanceId: string; label: string },
): LibraryAccessState {
  const merged = mergeDiscoveredLibraries(state, { id: serverId, ...owner }, libraries);
  return {
    ...merged,
    paired: merged.paired && merged.paired.id === serverId
      ? { ...merged.paired, connected: true, message: null, label: owner.label, remoteInstanceId: owner.instanceId }
      : merged.paired,
  };
}

export function rememberRemoteCount(state: LibraryAccessState, id: string, entityCount: number): LibraryAccessState {
  return {
    ...state,
    remoteLibraries: state.remoteLibraries.map((item) => (item.id === id ? { ...item, entityCount } : item)),
  };
}

export function unpairServer(state: LibraryAccessState): LibraryAccessState {
  const removed = new Set(state.remoteLibraries.map((item) => item.id));
  const selected = state.selectedLibraryId && removed.has(state.selectedLibraryId) ? null : state.selectedLibraryId;
  return { ...state, paired: null, remoteLibraries: [], selectedLibraryId: selected };
}

export function forgetRemoteLibrary(state: LibraryAccessState, id: string): LibraryAccessState {
  const selected = state.selectedLibraryId === id ? null : state.selectedLibraryId;
  return {
    ...state,
    selectedLibraryId: selected,
    remoteLibraries: state.remoteLibraries.filter((item) => item.id !== id),
  };
}

/**
 * Remove a local library from the registry without touching files on disk.
 * When `rememberUnlink` is true (default), home discovery will not re-add that folder
 * until the user opens it again.
 */
export function forgetLocalLibrary(
  state: LibraryAccessState,
  id: string,
  options: { rememberUnlink?: boolean } = {},
): LibraryAccessState {
  const rememberUnlink = options.rememberUnlink !== false;
  const local = state.localLibraries.find((item) => item.id === id);
  const selected = state.selectedLibraryId === id ? null : state.selectedLibraryId;
  let unlinkedLocalRoots = state.unlinkedLocalRoots;
  if (local) {
    const key = normalizeLibraryRootKey(local.root);
    unlinkedLocalRoots = state.unlinkedLocalRoots.filter((item) => normalizeLibraryRootKey(item) !== key);
    if (rememberUnlink) unlinkedLocalRoots = [...unlinkedLocalRoots, local.root];
  }
  return {
    ...state,
    selectedLibraryId: selected,
    localLibraries: state.localLibraries.filter((item) => item.id !== id),
    unlinkedLocalRoots,
  };
}

/**
 * Hide the remote catalogue from Library Manager when this device is not allowed
 * to use home libraries (no Access Manager licence and/or not paired).
 * Pair credentials may still be kept on disk for after a grant.
 */
export function clearListedRemotes(state: LibraryAccessState): LibraryAccessState {
  if (state.remoteLibraries.length === 0) {
    const location = selectedLocation(state);
    if (location !== 'remote') return state;
  }
  const selectedRemote = state.remoteLibraries.some((item) => item.id === state.selectedLibraryId);
  return {
    ...state,
    remoteLibraries: [],
    selectedLibraryId: selectedRemote ? null : state.selectedLibraryId,
  };
}

/** Whether Library Manager may show remote home rows. */
export function mayListRemoteLibraries(options: {
  installAuthorised: boolean;
  paired: boolean;
}): boolean {
  return options.installAuthorised && options.paired;
}

/**
 * Drop auto-discovered demo folders from My Libraries.
 * Keeps a demo only when it is the current selection (user opened it).
 */
export function pruneUnselectedDemoLocals(
  state: LibraryAccessState,
  isDemoRoot: (root: string) => boolean,
): LibraryAccessState {
  const kept = state.localLibraries.filter((item) => {
    if (!isDemoRoot(item.root)) return true;
    return item.id === state.selectedLibraryId;
  });
  if (kept.length === state.localLibraries.length) return state;
  const selectedStillLocal = kept.some((item) => item.id === state.selectedLibraryId);
  return {
    ...state,
    localLibraries: kept,
    selectedLibraryId: selectedStillLocal ? state.selectedLibraryId : null,
  };
}
