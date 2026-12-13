import { describe, expect, it } from 'vitest';
import {
  clearListedRemotes,
  emptyLibraryAccessState,
  forgetLocalLibrary,
  isUnlinkedLocalRoot,
  mayListRemoteLibraries,
  pruneUnselectedDemoLocals,
  upsertLocalLibrary,
  type LibraryAccessState,
} from './registry.js';

function withLocals(state: LibraryAccessState, locals: LibraryAccessState['localLibraries']): LibraryAccessState {
  return { ...state, localLibraries: locals };
}

describe('mayListRemoteLibraries', () => {
  it('requires Access Manager approval and pairing', () => {
    expect(mayListRemoteLibraries({ installAuthorised: false, paired: false })).toBe(false);
    expect(mayListRemoteLibraries({ installAuthorised: false, paired: true })).toBe(false);
    expect(mayListRemoteLibraries({ installAuthorised: true, paired: false })).toBe(false);
    expect(mayListRemoteLibraries({ installAuthorised: true, paired: true })).toBe(true);
  });
});

describe('clearListedRemotes', () => {
  it('drops cached remote rows and clears a remote selection', () => {
    const state: LibraryAccessState = {
      ...emptyLibraryAccessState(47321, 'LAPTOP'),
      selectedLibraryId: 'remote-1',
      remoteLibraries: [
        {
          id: 'remote-1',
          name: 'MMG IP Library',
          schemaVersion: '1.0.0',
          ownerInstanceId: 'home',
          ownerLabel: 'QUADONYX',
          serverId: 'pair-1',
          available: true,
          entityCount: 12,
        },
      ],
      paired: {
        id: 'pair-1',
        label: 'QUADONYX',
        baseUrl: 'http://100.1.2.3:47321',
        token: 'secret',
        remoteInstanceId: 'home',
        connected: true,
        message: null,
      },
    };
    const next = clearListedRemotes(state);
    expect(next.remoteLibraries).toEqual([]);
    expect(next.selectedLibraryId).toBeNull();
    expect(next.paired?.token).toBe('secret');
  });
});

describe('pruneUnselectedDemoLocals', () => {
  it('keeps real libraries and only the selected demo', () => {
    const state = withLocals(emptyLibraryAccessState(47321), [
      { id: 'real', name: 'Personal', root: 'F:/libs/Personal', schemaVersion: '1.0.0', available: true },
      { id: 'demo-open', name: 'Meridian', root: 'F:/demos/Meridian', schemaVersion: '1.0.0', available: true },
      { id: 'demo-idle', name: 'Watershed', root: 'F:/demos/Watershed', schemaVersion: '1.0.0', available: true },
    ]);
    state.selectedLibraryId = 'demo-open';
    const next = pruneUnselectedDemoLocals(state, (root) => root.includes('/demos/'));
    expect(next.localLibraries.map((item) => item.id)).toEqual(['real', 'demo-open']);
    expect(next.selectedLibraryId).toBe('demo-open');
  });

  it('removes every unselected demo from My Libraries', () => {
    const state = withLocals(emptyLibraryAccessState(47321), [
      { id: 'demo-idle', name: 'Emberforge', root: 'F:/demos/Emberforge', schemaVersion: '1.0.0', available: true },
    ]);
    state.selectedLibraryId = null;
    const next = pruneUnselectedDemoLocals(state, () => true);
    expect(next.localLibraries).toEqual([]);
  });
});

describe('forgetLocalLibrary unlink memory', () => {
  it('remembers unlinked roots so discovery cannot silently re-add them', () => {
    let state = upsertLocalLibrary(
      emptyLibraryAccessState(47321),
      { id: 'personal', name: 'Personal', root: 'F:/Sites-MMG/MMG-Libraries/Personal', schemaVersion: '1.0.0' },
      { select: true },
    );
    state = forgetLocalLibrary(state, 'personal', { rememberUnlink: true });
    expect(state.localLibraries).toEqual([]);
    expect(isUnlinkedLocalRoot(state, 'F:\\Sites-MMG\\MMG-Libraries\\Personal')).toBe(true);
    state = upsertLocalLibrary(
      state,
      { id: 'personal', name: 'Personal', root: 'F:/Sites-MMG/MMG-Libraries/Personal', schemaVersion: '1.0.0' },
      { select: true },
    );
    expect(isUnlinkedLocalRoot(state, 'F:/Sites-MMG/MMG-Libraries/Personal')).toBe(false);
  });
});
