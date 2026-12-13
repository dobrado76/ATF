import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendAttachment,
  createEmptyDraft,
  dismissDraft,
  discardDraft,
  findResumableDraft,
  readScreenshotStore,
  removeAttachment,
  setDraftPrompt,
  upsertScreenshotDraft,
  writeScreenshotStore,
  beginSend,
  markSendFailed,
  markSent,
  createScreenshotAsset,
  upsertScreenshotAsset,
  writeScreenshotBinary,
} from '@mmg/domain/screenshots';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-shot-'));
  roots.push(root);
  return root;
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('screenshot capture drafts', () => {
  it('preserves prompt and attachments when dismissed, then appends on reopen', () => {
    let draft = createEmptyDraft({ libraryId: 'lib-a', destinationEmployeeId: 'cos' });
    draft = appendAttachment(draft, 'shot_1');
    draft = setDraftPrompt(draft, 'Look at this issue.');
    draft = dismissDraft(draft);
    expect(draft.state).toBe('dismissed');
    expect(draft.prompt).toBe('Look at this issue.');
    expect(draft.attachments.map((item) => item.assetId)).toEqual(['shot_1']);

    draft = appendAttachment(draft, 'shot_2');
    draft = appendAttachment(draft, 'shot_3');
    expect(draft.state).toBe('composing');
    expect(draft.prompt).toBe('Look at this issue.');
    expect(draft.attachments.map((item) => item.assetId)).toEqual(['shot_1', 'shot_2', 'shot_3']);
  });

  it('survives restart via registry and resumes after a third capture', () => {
    const root = tempRoot();
    const now = '2026-03-22T10:00:00.000Z';
    let store = readScreenshotStore(root, 'lib-a', now);
    let draft = createEmptyDraft({ libraryId: 'lib-a', destinationEmployeeId: 'cos', now });
    const written = writeScreenshotBinary(root, 'shot_a', TINY_PNG);
    const asset = createScreenshotAsset({
      libraryId: 'lib-a',
      title: 'Shot 1',
      captureMode: 'region',
      relativePath: written.relativePath,
      width: 1,
      height: 1,
      byteSize: written.byteSize,
      contentHash: written.contentHash,
      draftId: draft.id,
      now,
    });
    store = upsertScreenshotAsset(store, asset, now);
    draft = appendAttachment(draft, asset.id, now);
    draft = setDraftPrompt(draft, 'Partial prompt', now);
    draft = dismissDraft(draft, now);
    store = upsertScreenshotDraft(store, draft, now);
    writeScreenshotStore(root, store);

    const reloaded = readScreenshotStore(root, 'lib-a');
    const resumed = findResumableDraft(reloaded, 'cos');
    expect(resumed?.prompt).toBe('Partial prompt');
    expect(resumed?.attachments).toHaveLength(1);

    const written2 = writeScreenshotBinary(root, 'shot_b', TINY_PNG);
    const asset2 = createScreenshotAsset({
      libraryId: 'lib-a',
      title: 'Shot 2',
      captureMode: 'screen',
      relativePath: written2.relativePath,
      width: 1,
      height: 1,
      byteSize: written2.byteSize,
      contentHash: written2.contentHash,
      draftId: resumed!.id,
    });
    let next = upsertScreenshotAsset(reloaded, asset2, new Date().toISOString());
    const draft2 = appendAttachment(resumed!, asset2.id);
    next = upsertScreenshotDraft(next, draft2, draft2.updatedAt);
    writeScreenshotStore(root, next);

    const again = readScreenshotStore(root, 'lib-a');
    const active = findResumableDraft(again, 'cos');
    expect(active?.attachments.map((item) => item.assetId)).toEqual([asset.id, asset2.id]);
    expect(active?.prompt).toBe('Partial prompt');
  });

  it('keeps attachments after send failure and supports remove/reorder', () => {
    let draft = createEmptyDraft({ libraryId: 'lib-a', destinationEmployeeId: 'cos' });
    draft = appendAttachment(draft, 'a');
    draft = appendAttachment(draft, 'b');
    draft = appendAttachment(draft, 'c');
    draft = beginSend(draft);
    draft = markSendFailed(draft, 'offline');
    expect(draft.state).toBe('send_failed');
    expect(draft.attachments).toHaveLength(3);
    draft = removeAttachment(draft, 'b');
    expect(draft.attachments.map((item) => item.assetId)).toEqual(['a', 'c']);
    draft = markSent(draft, 'evt_1');
    expect(draft.state).toBe('sent');
    const discarded = discardDraft(draft);
    expect(discarded.state).toBe('discarded');
    expect(discarded.attachments).toHaveLength(0);
  });

  it('isolates drafts by destination and does not cross libraries in the store id', () => {
    const root = tempRoot();
    let store = readScreenshotStore(root, 'lib-a');
    const draftA = createEmptyDraft({ libraryId: 'lib-a', destinationEmployeeId: 'cos' });
    const draftB = createEmptyDraft({ libraryId: 'lib-a', destinationEmployeeId: 'cto' });
    store = upsertScreenshotDraft(store, dismissDraft(appendAttachment(draftA, 'x')), new Date().toISOString());
    store = upsertScreenshotDraft(store, dismissDraft(appendAttachment(draftB, 'y')), new Date().toISOString());
    writeScreenshotStore(root, store);
    const loaded = readScreenshotStore(root, 'lib-a');
    expect(findResumableDraft(loaded, 'cos')?.attachments[0]?.assetId).toBe('x');
    expect(findResumableDraft(loaded, 'cto')?.attachments[0]?.assetId).toBe('y');
    expect(loaded.libraryId).toBe('lib-a');
  });
});
