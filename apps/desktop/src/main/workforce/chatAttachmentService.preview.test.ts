import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const openPathMock = vi.fn(async (_target: string) => '');
let mockLibraryRoot: string | null = null;

vi.mock('electron', () => ({
  shell: {
    openPath: (target: string) => openPathMock(target),
  },
}));

vi.mock('../libraryService.js', () => ({
  libraryService: {
    getRoot: () => mockLibraryRoot,
    status: () => ({ libraryId: 'test-lib' }),
  },
}));

vi.mock('./conversations.js', () => ({
  setCtoConversationMode: vi.fn(),
}));

import { chatAttachmentService } from './chatAttachmentService.js';
import { channelIsMutation, phoneHostAllowsInvoke } from '../libraryAccess/policy.js';
import { IPC } from '../../shared/contracts.js';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRX0AAAAASUVORK5CYII=';

describe('chatAttachmentService.readPreview & openPreview', () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-chat-att-preview-'));
    mockLibraryRoot = tmpRoot;
    openPathMock.mockClear();
  });

  afterEach(() => {
    mockLibraryRoot = null;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('resolves a staged image by attachmentId and returns a data URL', () => {
    const staged = chatAttachmentService.stageClipboardImage({
      employeeId: 'EMP-1',
      conversationId: 'CONV-1',
      dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`,
      name: 'phone-screenshot.png',
    });
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    const att = staged.draft.attachments[0]!;

    // Clear the draft (simulates post-send state: file remains in staged/<id>/).
    chatAttachmentService.clearDraft({ employeeId: 'EMP-1', conversationId: 'CONV-1' });

    const preview = chatAttachmentService.readPreview({ attachmentId: att.id });
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.attachmentId).toBe(att.id);
    expect(preview.name).toBe('phone-screenshot.png');
    expect(preview.mimeType).toBe('image/png');
    expect(preview.isImage).toBe(true);
    expect(preview.dataUrl).toBe(`data:image/png;base64,${TINY_PNG_BASE64}`);
  });

  it('resolves a staged image by stagedPath strictly inside staged/', () => {
    const staged = chatAttachmentService.stageClipboardImage({
      employeeId: 'EMP-1',
      conversationId: 'CONV-1',
      dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`,
      name: 'worklog-shot.png',
    });
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    const att = staged.draft.attachments[0]!;

    const preview = chatAttachmentService.readPreview({ stagedPath: att.stagedPath });
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.attachmentId).toBe(att.id);
    expect(preview.isImage).toBe(true);
    expect(preview.dataUrl).toContain('data:image/png;base64,');
  });

  it('returns metadata without dataUrl for non-image staged files', () => {
    const stagedDir = path.join(tmpRoot, 'workforce', 'chat-attachments', 'staged', 'catt_doc_1');
    fs.mkdirSync(stagedDir, { recursive: true });
    fs.writeFileSync(path.join(stagedDir, 'notes.txt'), 'hello world', 'utf8');

    const preview = chatAttachmentService.readPreview({ attachmentId: 'catt_doc_1' });
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.isImage).toBe(false);
    expect(preview.mimeType).toBe('text/plain');
    expect(preview.name).toBe('notes.txt');
    expect(preview.dataUrl).toBeUndefined();
  });

  it('skips dotfiles like .DS_Store when scanning staged/<id>/', () => {
    const stagedDir = path.join(tmpRoot, 'workforce', 'chat-attachments', 'staged', 'catt_ds_1');
    fs.mkdirSync(stagedDir, { recursive: true });
    fs.writeFileSync(path.join(stagedDir, '.DS_Store'), 'junk', 'utf8');
    fs.writeFileSync(path.join(stagedDir, 'real-shot.png'), Buffer.from(TINY_PNG_BASE64, 'base64'));

    const preview = chatAttachmentService.readPreview({ attachmentId: 'catt_ds_1' });
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.name).toBe('real-shot.png');
    expect(preview.isImage).toBe(true);
  });

  it('blocks path traversal outside workforce/chat-attachments/staged/', () => {
    const secretFile = path.join(tmpRoot, 'secret.txt');
    fs.writeFileSync(secretFile, 'top-secret', 'utf8');
    const draftsFile = path.join(tmpRoot, 'workforce', 'chat-attachments', 'drafts.json');
    fs.mkdirSync(path.dirname(draftsFile), { recursive: true });
    fs.writeFileSync(draftsFile, '{}', 'utf8');
    fs.mkdirSync(path.join(tmpRoot, 'workforce', 'chat-attachments', 'staged'), { recursive: true });

    expect(chatAttachmentService.readPreview({ attachmentId: '../drafts.json' }).ok).toBe(false);
    expect(chatAttachmentService.readPreview({ attachmentId: '../../secret.txt' }).ok).toBe(false);
    expect(chatAttachmentService.readPreview({ attachmentId: '..\\..\\secret.txt' }).ok).toBe(false);
    expect(chatAttachmentService.readPreview({ stagedPath: '../drafts.json' }).ok).toBe(false);
    expect(chatAttachmentService.readPreview({ stagedPath: secretFile }).ok).toBe(false);
  });

  it('opens sent attachments via openPreview even after draft is cleared', () => {
    const staged = chatAttachmentService.stageClipboardImage({
      employeeId: 'EMP-1',
      conversationId: 'CONV-1',
      dataUrl: `data:image/png;base64,${TINY_PNG_BASE64}`,
      name: 'sent-shot.png',
    });
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    const att = staged.draft.attachments[0]!;
    chatAttachmentService.clearDraft({ employeeId: 'EMP-1', conversationId: 'CONV-1' });

    const opened = chatAttachmentService.openPreview(att.id);
    expect(opened.ok).toBe(true);
    expect(openPathMock).toHaveBeenCalledTimes(1);
    expect(String(openPathMock.mock.calls[0]?.[0])).toContain('sent-shot.png');
  });

  it('allows readPreview over phone /v1/invoke as a read-only channel', () => {
    expect(phoneHostAllowsInvoke(IPC.workforceChatAttachmentsReadPreview)).toBe(true);
    expect(channelIsMutation(IPC.workforceChatAttachmentsReadPreview)).toBe(false);
  });
});
