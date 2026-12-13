import { describe, expect, it } from 'vitest';
import { classifyAttachment, summarizeAttachments } from './classify.js';
import {
  appendAttachment,
  buildAttachment,
  createComposerDraft,
  findDraft,
  formatAttachmentManifestForPrompt,
  formatFollowUpFeedbackWithAttachments,
  formatRevisionFeedbackWithAttachments,
  reviewDraftConversationId,
  formatOwnerPromptWithAttachments,
  prepareDraftForGet,
  removeAttachment,
  upsertDraft,
  emptyDraftStore,
} from './draft.js';

describe('chat attachments', () => {
  it('classifies common kinds without trusting extension alone for mime', () => {
    expect(classifyAttachment({ name: 'a.bin', mimeType: 'image/png' })).toBe('image');
    expect(classifyAttachment({ name: 'report.pdf' })).toBe('pdf');
    expect(classifyAttachment({ name: 'main.ts' })).toBe('code');
    expect(classifyAttachment({ name: 'src', isDirectory: true })).toBe('folder');
  });

  it('isolates drafts per conversation and employee', () => {
    let store = emptyDraftStore();
    const a = createComposerDraft({ libraryId: 'L', employeeId: 'E1', conversationId: 'C1' });
    a.prompt = 'for knorator';
    const b = createComposerDraft({ libraryId: 'L', employeeId: 'E2', conversationId: 'C1' });
    b.prompt = 'for cosner';
    store = upsertDraft(store, a);
    store = upsertDraft(store, b);
    expect(findDraft(store, 'C1', 'E1')?.prompt).toBe('for knorator');
    expect(findDraft(store, 'C1', 'E2')?.prompt).toBe('for cosner');
  });

  it('prepareDraftForGet does not mark an existing draft as created (avoids stale getDraft write-back)', () => {
    let store = emptyDraftStore();
    const existing = createComposerDraft({ libraryId: 'L', employeeId: 'E1', conversationId: 'C1' });
    existing.prompt = 'still typing';
    store = upsertDraft(store, existing);
    const hit = prepareDraftForGet(store, { libraryId: 'L', employeeId: 'E1', conversationId: 'C1' });
    expect(hit.created).toBe(false);
    expect(hit.draft.prompt).toBe('still typing');
    expect(hit.store).toBe(store);

    const miss = prepareDraftForGet(emptyDraftStore(), { libraryId: 'L', employeeId: 'E1', conversationId: 'C1' });
    expect(miss.created).toBe(true);
    expect(miss.draft.prompt).toBe('');
    expect(miss.store.drafts).toHaveLength(1);
  });

  it('appends and removes attachments and summarises the tray', () => {
    let draft = createComposerDraft({ libraryId: 'L', employeeId: 'E1', conversationId: 'C1' });
    const att = buildAttachment({
      name: 'shot.png',
      sourceKind: 'clipboard_image',
      mimeType: 'image/png',
      byteSize: 2048,
    });
    draft = appendAttachment(draft, att);
    expect(draft.attachments).toHaveLength(1);
    expect(summarizeAttachments(draft.attachments).label).toMatch(/1 attachment/);
    draft = removeAttachment(draft, att.id);
    expect(draft.attachments).toHaveLength(0);
  });

  it('formats a prompt manifest with stable numbering', () => {
    const a = buildAttachment({ name: 'a.png', sourceKind: 'external_file', mimeType: 'image/png', stagedPath: 'F:/tmp/a.png' });
    const b = buildAttachment({ name: 'b.pdf', sourceKind: 'external_file', mimeType: 'application/pdf', stagedPath: 'F:/tmp/b.pdf' });
    const text = formatAttachmentManifestForPrompt([a, b]);
    expect(text).toContain('1. [image] a.png');
    expect(text).toContain('2. [pdf] b.pdf');
  });

  it('formats the Cosner owner prompt with optional attachments', () => {
    const shot = buildAttachment({
      name: 'shot.jpg',
      sourceKind: 'clipboard_image',
      mimeType: 'image/jpeg',
      stagedPath: 'F:/tmp/shot.jpg',
    });
    expect(formatOwnerPromptWithAttachments('Hello', [])).toBe('The owner says:\nHello');
    const withShot = formatOwnerPromptWithAttachments('What do you see?', [shot]);
    expect(withShot).toContain('The owner says:\nWhat do you see?');
    expect(withShot).toContain('[image] shot.jpg');
  });

  it('builds Verify draft keys and revision / follow-up feedback with readable paths', () => {
    expect(reviewDraftConversationId('TASK-1')).toBe('review:TASK-1');
    const shot = buildAttachment({
      name: 'bug.png',
      sourceKind: 'clipboard_image',
      mimeType: 'image/png',
      stagedPath: 'F:/lib/workforce/chat-attachments/staged/x/bug.png',
    });
    const revision = formatRevisionFeedbackWithAttachments('Fix the padding', [shot]);
    expect(revision).toContain('The owner reviewed your work');
    expect(revision).toContain('Fix the padding');
    expect(revision).toContain('F:/lib/workforce/chat-attachments/staged/x/bug.png');
    const attachOnly = formatRevisionFeedbackWithAttachments('', [shot]);
    expect(attachOnly).toContain('See attachments');
    expect(attachOnly).toContain('bug.png');
    const follow = formatFollowUpFeedbackWithAttachments('Also tighten copy', [shot]);
    expect(follow).toContain('Follow-up from the owner');
    expect(follow).toContain('Also tighten copy');
    expect(follow).toContain('bug.png');
  });
});
