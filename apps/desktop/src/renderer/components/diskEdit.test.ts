import { describe, expect, it } from 'vitest';
import { normalizeEditorSaveDelayMs } from '../../shared/contracts';
import { changedSpan, decideDiskEdit, mergeDocuments, resolveMerge } from './diskEdit';

const base = {
  known: 'saved',
  external: 'saved',
  current: 'saved',
  saved: 'saved',
  writing: null as string | null,
};

const doc = 'alpha\nbeta\ngamma\n';

describe('decideDiskEdit', () => {
  it('ignores a disk event that is the text already on screen', () => {
    expect(decideDiskEdit(base).action).toBe('unchanged');
  });

  it('loads a foreign edit when the buffer matches the last save', () => {
    expect(decideDiskEdit({ ...base, external: 'from disk' }).action).toBe('load');
  });

  it('loads the first copy of a file that was not dirty', () => {
    expect(decideDiskEdit({ ...base, known: null, external: 'from disk', current: 'saved', saved: 'saved' }).action).toBe('load');
  });

  it('treats the editor text coming back from disk as our own write', () => {
    expect(decideDiskEdit({ ...base, known: 'older', external: 'typed', current: 'typed', saved: 'older' }).action).toBe('echo');
  });

  it('keeps newer keystrokes when the save we just wrote comes back', () => {
    expect(decideDiskEdit({
      ...base,
      known: 'older',
      external: 'typed',
      current: 'typed more',
      saved: 'older',
      writing: 'typed',
    }).action).toBe('ack');
  });

  it('combines edits that touch different lines', () => {
    const decision = decideDiskEdit({
      ...base,
      known: doc,
      saved: doc,
      current: 'alpha\nBETA\ngamma\n',
      external: 'ALPHA\nbeta\ngamma\n',
    });
    expect(decision).toEqual({ action: 'merge', text: 'ALPHA\nBETA\ngamma\n' });
  });

  it('asks when the same line was edited on screen and on disk', () => {
    const decision = decideDiskEdit({
      ...base,
      known: doc,
      saved: doc,
      current: 'alpha\nBETA\ngamma\n',
      external: 'alpha\nbeta 2\ngamma\n',
    });
    expect(decision.action).toBe('conflict');
  });

  it('asks on the first look when a restored draft edits the same line as the file', () => {
    expect(decideDiskEdit({
      ...base,
      known: '\0unseen',
      external: 'from disk',
      current: 'typed',
      saved: 'saved',
    }).action).toBe('conflict');
  });

  it('keeps a restored draft when the first look still matches the last save', () => {
    expect(decideDiskEdit({
      ...base,
      known: '\0unseen',
      external: 'saved',
      current: 'typed',
      saved: 'saved',
    }).action).toBe('ack');
  });

  it('does not ask when the disk is still the last saved copy', () => {
    expect(decideDiskEdit({
      ...base,
      known: 'older',
      external: 'saved',
      current: 'typed',
      saved: 'saved',
    }).action).toBe('ack');
  });
});

describe('mergeDocuments', () => {
  it('keeps a deletion and an edit of a different line', () => {
    const merged = mergeDocuments('a\nb\nc\n', 'a\nc\n', 'a\nb\nC\n');
    expect(merged).toEqual({ clean: true, text: 'a\nC\n' });
  });

  it('treats the same edit on both sides as one change', () => {
    const merged = mergeDocuments('a\nb\n', 'a\nB\n', 'a\nB\n');
    expect(merged).toEqual({ clean: true, text: 'a\nB\n' });
  });

  it('keeps an insertion beside a change on the following line', () => {
    const merged = mergeDocuments('a\nb\n', 'a\nX\nb\n', 'a\nB\n');
    expect(merged).toEqual({ clean: true, text: 'a\nX\nB\n' });
  });

  it('conflicts when both sides insert different text at the same place', () => {
    const merged = mergeDocuments('a\nb\n', 'a\nX\nb\n', 'a\nY\nb\n');
    expect(merged.clean).toBe(false);
    if (merged.clean) return;
    const conflict = merged.conflict.pieces.find((piece) => piece.kind === 'conflict');
    expect(conflict).toEqual({ kind: 'conflict', ours: ['X'], theirs: ['Y'] });
    expect(resolveMerge(merged.conflict, ['both'])).toBe('a\nX\nY\nb\n');
    expect(resolveMerge(merged.conflict, ['ours'])).toBe('a\nX\nb\n');
    expect(resolveMerge(merged.conflict, ['theirs'])).toBe('a\nY\nb\n');
  });

  it('conflicts when one side edits a line the other removes', () => {
    const merged = mergeDocuments('a\nb\nc\n', 'a\nB\nc\n', 'a\nc\n');
    expect(merged.clean).toBe(false);
    if (merged.clean) return;
    expect(resolveMerge(merged.conflict, ['ours'])).toBe('a\nB\nc\n');
    expect(resolveMerge(merged.conflict, ['theirs'])).toBe('a\nc\n');
    expect(resolveMerge(merged.conflict, ['both'])).toBe('a\nB\nc\n');
  });

  it('keeps both versions of one conflicting line and the other edits around it', () => {
    const merged = mergeDocuments(doc, 'alpha\nBETA\ngamma\nextra\n', 'ALPHA\nbeta 2\ngamma\n');
    expect(merged.clean).toBe(false);
    if (merged.clean) return;
    expect(resolveMerge(merged.conflict, ['both'])).toBe('ALPHA\nBETA\nbeta 2\ngamma\nextra\n');
  });
});

describe('normalizeEditorSaveDelayMs', () => {
  it('keeps the default when the value is missing', () => {
    expect(normalizeEditorSaveDelayMs(undefined)).toBe(600);
  });

  it('clamps the delay to the allowed range', () => {
    expect(normalizeEditorSaveDelayMs(50)).toBe(200);
    expect(normalizeEditorSaveDelayMs(8000)).toBe(5000);
    expect(normalizeEditorSaveDelayMs(750.4)).toBe(750);
  });
});

describe('changedSpan', () => {
  it('replaces only the middle of a document', () => {
    expect(changedSpan('alpha MIDDLE omega', 'alpha next omega')).toEqual({
      from: 6,
      to: 12,
      insert: 'next',
    });
  });

  it('returns nothing when the text is the same', () => {
    expect(changedSpan('same', 'same')).toBeNull();
  });
});
