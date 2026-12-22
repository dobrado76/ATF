import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renameSyncWithRetry } from './atomicWriteText.js';

const realPlatform = process.platform;

function setPlatform(value: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { value, configurable: true });
}

function errno(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${code}: rename`), { code });
}

afterEach(() => {
  vi.restoreAllMocks();
  setPlatform(realPlatform);
});

describe('renameSyncWithRetry', () => {
  it('retries transient Windows EPERM until the rename succeeds', () => {
    setPlatform('win32');
    const rename = vi
      .spyOn(fs, 'renameSync')
      .mockImplementationOnce(() => { throw errno('EPERM'); })
      .mockImplementationOnce(() => { throw errno('EBUSY'); })
      .mockImplementationOnce(() => undefined);
    renameSyncWithRetry('a.tmp', 'a');
    expect(rename).toHaveBeenCalledTimes(3);
  });

  it('gives up after the bounded retries and rethrows the original error', () => {
    setPlatform('win32');
    const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw errno('EACCES'); });
    expect(() => renameSyncWithRetry('a.tmp', 'a')).toThrow(/EACCES/);
    expect(rename).toHaveBeenCalledTimes(7);
  });

  it('does not retry non-transient errors or on other platforms', () => {
    setPlatform('win32');
    const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw errno('ENOENT'); });
    expect(() => renameSyncWithRetry('a.tmp', 'a')).toThrow(/ENOENT/);
    expect(rename).toHaveBeenCalledTimes(1);

    rename.mockClear();
    rename.mockImplementation(() => { throw errno('EPERM'); });
    setPlatform('linux');
    expect(() => renameSyncWithRetry('a.tmp', 'a')).toThrow(/EPERM/);
    expect(rename).toHaveBeenCalledTimes(1);
  });
});
