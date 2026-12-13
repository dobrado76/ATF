import { describe, it, expect } from 'vitest';
import { resolvePathAlias, toAliasedPath, isConflictCopy, detectConflictCopies } from './pathAliases.js';

describe('portable path aliases', () => {
  const aliases = { DropboxRoot: 'C:/Users/me/Dropbox', Shared: 'D:/Shared' };

  it('resolves aliased paths to absolute', () => {
    expect(resolvePathAlias(aliases, '${DropboxRoot}/MMG/a.pdf')).toBe('C:/Users/me/Dropbox/MMG/a.pdf');
  });

  it('leaves unknown aliases intact', () => {
    expect(resolvePathAlias(aliases, '${Unknown}/x')).toBe('${Unknown}/x');
  });

  it('aliases an absolute path using the longest matching root', () => {
    expect(toAliasedPath(aliases, 'C:/Users/me/Dropbox/MMG/a.pdf')).toBe('${DropboxRoot}/MMG/a.pdf');
    expect(toAliasedPath(aliases, 'E:/elsewhere/a.pdf')).toBe('E:/elsewhere/a.pdf');
  });
});

describe('conflict-copy detection', () => {
  it('detects Dropbox and Syncthing conflict copies', () => {
    expect(isConflictCopy('asset (Alice conflicted copy 2026-07-01).json')).toBe(true);
    expect(isConflictCopy('notes.sync-conflict-20260701.md')).toBe(true);
    expect(isConflictCopy('asset.json')).toBe(false);
  });

  it('filters a list of names', () => {
    const names = ['a.json', 'b (conflicted copy).json', 'c.json'];
    expect(detectConflictCopies(names)).toEqual(['b (conflicted copy).json']);
  });
});
