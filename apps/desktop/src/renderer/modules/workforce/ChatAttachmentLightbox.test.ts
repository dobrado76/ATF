import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ChatAttachmentLightbox,
  clearChatAttachmentPreviewCache,
  fetchChatAttachmentPreview,
} from './ChatAttachmentLightbox';
import { MessageAttachmentChips, isImageAttachmentChip } from './ChatAttachmentTray';
import { WorkLogAttachmentChip } from './WorkLogPanel';

describe('ChatAttachmentLightbox & MessageAttachmentChips', () => {
  afterEach(() => {
    clearChatAttachmentPreviewCache();
    delete (globalThis as { window?: unknown }).window;
  });

  it('identifies image attachment chips by kind or filename extension', () => {
    expect(isImageAttachmentChip({ kind: 'image', name: 'blob' })).toBe(true);
    expect(isImageAttachmentChip({ kind: 'file', name: 'screenshot.PNG' })).toBe(true);
    expect(isImageAttachmentChip({ kind: 'file', name: 'photo.webp' })).toBe(true);
    expect(isImageAttachmentChip({ kind: 'document', name: 'spec.pdf' })).toBe(false);
  });

  it('renders clickable buttons for sent message attachments when onOpenAttachment is provided', () => {
    const html = renderToStaticMarkup(
      createElement(MessageAttachmentChips, {
        attachments: [
          { id: 'catt_img_1', name: 'phone-shot.png', kind: 'image' },
          { id: 'catt_doc_1', name: 'notes.pdf', kind: 'pdf' },
        ],
        onOpenAttachment: () => {},
      }),
    );
    expect(html).toContain('data-testid="workforce-msg-attachment-catt_img_1"');
    expect(html).toContain('data-testid="workforce-msg-attachment-catt_doc_1"');
    expect(html).toContain('phone-shot.png');
    expect(html).toContain('notes.pdf');
    expect(html).toContain('<button');
  });

  it('renders the lightbox modal with filename, close button, and Desktop external viewer button', () => {
    const html = renderToStaticMarkup(
      createElement(ChatAttachmentLightbox, {
        item: { id: 'catt_img_1', name: 'phone-shot.png', at: '2026-12-03T10:00:00.000Z', byteSize: 2048 },
        onClose: () => {},
        onOpenExternal: () => {},
      }),
    );
    expect(html).toContain('data-testid="chat-attachment-lightbox"');
    expect(html).toContain('phone-shot.png');
    expect(html).toContain('data-testid="chat-lightbox-open-external"');
    expect(html).toContain('data-testid="chat-lightbox-close"');
  });

  it('hides the OS external viewer button on Phone', () => {
    const html = renderToStaticMarkup(
      createElement(ChatAttachmentLightbox, {
        item: { id: 'catt_img_1', name: 'phone-shot.png' },
        onClose: () => {},
        onOpenExternal: () => {},
        isPhone: true,
      }),
    );
    expect(html).toContain('data-testid="chat-attachment-lightbox"');
    expect(html).not.toContain('data-testid="chat-lightbox-open-external"');
  });

  it('caches successful chatAttachmentsReadPreview calls by attachmentId', async () => {
    const readPreview = vi.fn(async ({ attachmentId }: { attachmentId?: string }) => ({
      ok: true,
      attachmentId,
      name: 'shot.png',
      mimeType: 'image/png',
      isImage: true,
      byteSize: 123,
      dataUrl: 'data:image/png;base64,AAAA',
    }));
    (globalThis as { window?: unknown }).window = {
      mmg: { workforce: { chatAttachmentsReadPreview: readPreview } },
    };

    const first = await fetchChatAttachmentPreview('catt_cached_1');
    const second = await fetchChatAttachmentPreview('catt_cached_1');
    expect(first.ok).toBe(true);
    expect(second.dataUrl).toBe('data:image/png;base64,AAAA');
    expect(readPreview).toHaveBeenCalledTimes(1);
  });

  it('renders Work Log staged catt_* inputRefs as clickable buttons and non-staged refs as static spans', () => {
    const stagedHtml = renderToStaticMarkup(
      createElement(WorkLogAttachmentChip, {
        att: { kind: 'input', ref: 'catt_worklog_1' },
        onOpen: () => {},
      }),
    );
    expect(stagedHtml).toContain('<button');
    expect(stagedHtml).toContain('data-testid="worklog-attachment-catt_worklog_1"');

    const nonStagedHtml = renderToStaticMarkup(
      createElement(WorkLogAttachmentChip, {
        att: { kind: 'deliverable', ref: 'MMG-DELIV-001' },
        onOpen: () => {},
      }),
    );
    expect(nonStagedHtml).not.toContain('<button');
    expect(nonStagedHtml).toContain('<span');
    expect(nonStagedHtml).toContain('MMG-DELIV-001');
  });
});
