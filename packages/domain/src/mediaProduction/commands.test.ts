import { describe, expect, it } from 'vitest';
import { applyCommandBatch, applyVideoCommand } from './commands.js';
import { createProductionDocument, emptyTimeline, createTrack } from './timeline.js';

function baseDoc() {
  const timeline = emptyTimeline({
    tracks: [createTrack('video', 'V1'), createTrack('audio', 'A1')],
  });
  return createProductionDocument({
    title: 'Test',
    libraryId: 'lib',
    mediaProjectId: 'MPROJ_1',
    timeline,
  });
}

describe('video edit commands', () => {
  it('adds, trims, splits, moves and undoes via inverse', () => {
    let doc = baseDoc();
    const trackId = doc.timeline.tracks[0]!.id;
    const add = applyVideoCommand(doc, {
      type: 'add_clip',
      trackId,
      assetId: 'MMA_a',
      startMs: 0,
      durationMs: 10_000,
      label: 'A',
    });
    expect(add.ok).toBe(true);
    if (!add.ok) return;
    doc = add.document;
    const clipId = doc.timeline.tracks[0]!.clips[0]!.id;

    const trim = applyVideoCommand(doc, {
      type: 'trim_clip',
      trackId,
      clipId,
      durationMs: 8_000,
    });
    expect(trim.ok).toBe(true);
    if (!trim.ok) return;
    doc = trim.document;

    const split = applyVideoCommand(doc, {
      type: 'split_clip',
      trackId,
      clipId,
      atTimelineMs: 3_000,
    });
    expect(split.ok).toBe(true);
    if (!split.ok) return;
    doc = split.document;
    expect(doc.timeline.tracks[0]!.clips).toHaveLength(2);

    const move = applyVideoCommand(doc, {
      type: 'move_clip',
      trackId,
      clipId: doc.timeline.tracks[0]!.clips[1]!.id,
      startMs: 5_000,
    });
    expect(move.ok).toBe(true);
    if (!move.ok) return;
    doc = move.document;

    const undoMove = applyCommandBatch(doc, move.inverse);
    expect(undoMove.ok).toBe(true);
    if (!undoMove.ok) return;
    expect(undoMove.document.timeline.tracks[0]!.clips.find((c) => c.id === move.document.timeline.tracks[0]!.clips[1]!.id)?.startMs)
      .toBe(3_000);
  });

  it('rejects malformed commands without mutating duration falsely', () => {
    const doc = baseDoc();
    const bad = applyVideoCommand(doc, {
      type: 'add_clip',
      trackId: 'missing',
      assetId: 'x',
      startMs: 0,
      durationMs: 1000,
    });
    expect(bad.ok).toBe(false);
    expect(doc.version).toBe(1);
  });
});
