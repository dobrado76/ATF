import { describe, expect, it } from 'vitest';
import {
  canIncreaseFileVersion,
  nextVersionFileName,
  parseFileVersion,
} from '../apps/desktop/src/main/documentsVersion';

describe('documentsVersion', () => {
  it('parses V## at end of stem', () => {
    const parsed = parseFileVersion('Sample Book - V02.docx');
    expect(parsed).toMatchObject({
      stemPrefix: 'Sample Book - ',
      version: 2,
      width: 2,
      vLetter: 'V',
      ext: '.docx',
    });
    expect(nextVersionFileName(parsed!)).toBe('Sample Book - V03.docx');
  });

  it('preserves lowercase v and padding', () => {
    const parsed = parseFileVersion('Draft-v9.md');
    expect(parsed?.vLetter).toBe('v');
    expect(nextVersionFileName(parsed!)).toBe('Draft-v10.md');
  });

  it('rejects stems without trailing version', () => {
    expect(canIncreaseFileVersion('Notes.docx')).toBe(false);
    expect(canIncreaseFileVersion('Version Overview.docx')).toBe(false);
    expect(canIncreaseFileVersion('File-V02-final.docx')).toBe(false);
  });
});
