import { describe, expect, it } from 'vitest';
import { shouldIgnoreDocumentsWatchPath } from '../apps/desktop/src/main/documentsWatcher';

describe('documentsRootsWatcher ignore rules', () => {
  it('ignores Office lock and OS junk', () => {
    expect(shouldIgnoreDocumentsWatchPath('~$Book.docx')).toBe(true);
    expect(shouldIgnoreDocumentsWatchPath('folder/Thumbs.db')).toBe(true);
    expect(shouldIgnoreDocumentsWatchPath('draft.tmp')).toBe(true);
    expect(shouldIgnoreDocumentsWatchPath('.DS_Store')).toBe(true);
  });

  it('keeps real documents', () => {
    expect(shouldIgnoreDocumentsWatchPath('Sample - V02.docx')).toBe(false);
    expect(shouldIgnoreDocumentsWatchPath('Archives/Sample - V01.docx')).toBe(false);
  });
});
