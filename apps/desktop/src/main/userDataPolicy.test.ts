import { describe, expect, it } from 'vitest';
import { explicitUserDataDirFromArgv, resolveStartupUserDataAction } from './userDataPolicy.js';

describe('userDataPolicy', () => {
  it('uses stable userData profile for normal desktop launches', () => {
    expect(resolveStartupUserDataAction(['electron', 'out/main/index.js'], {})).toEqual({
      kind: 'use-stable',
    });
  });

  it('keeps explicit --user-data-dir=<path> instead of clobbering live userData', () => {
    const argv = ['electron', 'out/main/index.js', '--user-data-dir=C:\\Temp\\mmg-e2e-user-123'];
    expect(explicitUserDataDirFromArgv(argv)).toBe('C:\\Temp\\mmg-e2e-user-123');
    expect(resolveStartupUserDataAction(argv, { MMG_E2E_LIBRARY_ROOT: 'C:\\Temp\\mmg-e2e-lib-123' })).toEqual({
      kind: 'keep-explicit',
      dir: 'C:\\Temp\\mmg-e2e-user-123',
    });
  });

  it('keeps explicit --user-data-dir <path> separate-arg form', () => {
    const argv = ['electron', '--user-data-dir', '/tmp/custom-profile', 'out/main/index.js'];
    expect(resolveStartupUserDataAction(argv, {})).toEqual({
      kind: 'keep-explicit',
      dir: '/tmp/custom-profile',
    });
  });

  it('never targets the live userData profile when MMG_E2E_LIBRARY_ROOT is set without --user-data-dir', () => {
    const action = resolveStartupUserDataAction(['electron', 'out/main/index.js'], {
      MMG_E2E_LIBRARY_ROOT: '/tmp/mmg-e2e-lib',
    });
    expect(action.kind).toBe('e2e-fallback');
  });
});
