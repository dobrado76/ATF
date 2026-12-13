import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JarvisMessageAttachmentMeta } from '@mmg/domain/jarvis';
import {
  JARVIS_MAX_ATTACHMENTS,
  JARVIS_MAX_TEXT_BYTES,
  clearJarvisAttachmentPreviewCache,
  extractFilesFromClipboardData,
  formatAttachmentSize,
  hydrateJarvisMessageAttachmentPreviews,
  prepareJarvisAttachmentsFromFiles,
  readJarvisAttachmentFromClipboard,
  rememberJarvisAttachmentPreviews,
  resolveAttachmentPreviewUrl,
  toJarvisAttachmentPayloads,
} from './jarvisAttachments';

const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('jarvisAttachments', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates and prepares supported image files (PNG, GIF) and rejects HEIC', async () => {
    const png = new File([TINY_PNG_BYTES], 'screenshot.png', { type: 'image/png' });
    const gif = new File([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])], 'anim.gif', {
      type: 'image/gif',
    });
    const heic = new File([new Uint8Array([1, 2, 3])], 'photo.heic', { type: 'image/heic' });

    const res = await prepareJarvisAttachmentsFromFiles([png, gif, heic]);
    expect(res.attachments).toHaveLength(2);
    expect(res.attachments[0]).toMatchObject({
      name: 'screenshot.png',
      kind: 'image',
      mimeType: 'image/png',
    });
    expect(res.attachments[0]?.dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(res.attachments[1]).toMatchObject({
      name: 'anim.gif',
      kind: 'image',
      mimeType: 'image/gif',
    });
    expect(res.attachments[1]?.dataUrl).toMatch(/^data:image\/gif;base64,/);

    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toMatch(/HEIC/i);

    const payloads = toJarvisAttachmentPayloads(res.attachments);
    expect(payloads[0]).toMatchObject({
      name: 'screenshot.png',
      kind: 'image',
      mimeType: 'image/png',
    });
    expect('id' in payloads[0]!).toBe(false);
  });

  it('extracts UTF-8 text from supported text/code files and rejects oversized text files', async () => {
    const md = new File(['# Architecture\nAll green.\n'], 'notes.md', { type: 'text/markdown' });
    const ts = new File(['export const x = 42;\n'], 'sample.ts', { type: '' });
    const huge = new File(['A'.repeat(JARVIS_MAX_TEXT_BYTES + 512)], 'huge.log', {
      type: 'text/plain',
    });

    const res = await prepareJarvisAttachmentsFromFiles([md, ts, huge]);
    expect(res.attachments).toHaveLength(2);
    expect(res.attachments[0]).toMatchObject({
      name: 'notes.md',
      kind: 'text',
      textContent: '# Architecture\nAll green.\n',
    });
    expect(res.attachments[1]).toMatchObject({
      name: 'sample.ts',
      kind: 'text',
      textContent: 'export const x = 42;\n',
    });
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toMatch(/huge\.log.*too large.*24 KB/i);
  });

  it('returns clear human-readable errors for unsupported binary types and enforces max 5 attachments', async () => {
    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'report.pdf', {
      type: 'application/pdf',
    });
    const zip = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'archive.zip', {
      type: 'application/zip',
    });
    const unsupported = await prepareJarvisAttachmentsFromFiles([pdf, zip]);
    expect(unsupported.attachments).toHaveLength(0);
    expect(unsupported.errors).toHaveLength(2);
    expect(unsupported.errors[0]).toMatch(/Unsupported file type.*report\.pdf/i);
    expect(unsupported.errors[1]).toMatch(/Unsupported file type.*archive\.zip/i);

    const many = Array.from({ length: JARVIS_MAX_ATTACHMENTS + 2 }, (_, idx) =>
      new File([`file ${idx}`], `doc-${idx}.txt`, { type: 'text/plain' }),
    );
    const capped = await prepareJarvisAttachmentsFromFiles(many, 0);
    expect(capped.attachments).toHaveLength(JARVIS_MAX_ATTACHMENTS);
    expect(capped.errors).toHaveLength(1);
    expect(capped.errors[0]).toMatch(/up to 5/i);
  });

  it('extracts pasted image/file items from clipboardData while leaving plain-text paste untouched', () => {
    const plainTextTransfer = {
      items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }],
      files: [],
    } as unknown as DataTransfer;
    expect(extractFilesFromClipboardData(plainTextTransfer)).toEqual([]);

    const blob = new Blob([TINY_PNG_BYTES], { type: 'image/png' });
    const imageTransfer = {
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => blob }],
      files: [],
    } as unknown as DataTransfer;
    const files = extractFilesFromClipboardData(imageTransfer);
    expect(files).toHaveLength(1);
    expect(files[0]?.type).toBe('image/png');
    expect(files[0]?.name).toMatch(/^pasted-image-.*\.png$/);
  });

  it('reads clipboard images via navigator.clipboard.read() and formats sizes cleanly', async () => {
    expect(formatAttachmentSize(512)).toBe('512 B');
    expect(formatAttachmentSize(2048)).toBe('2.0 KB');
    expect(formatAttachmentSize(1_572_864)).toBe('1.5 MB');

    vi.stubGlobal('navigator', {
      clipboard: {
        read: vi.fn().mockResolvedValue([
          {
            types: ['image/png'],
            getType: vi.fn().mockResolvedValue(new Blob([TINY_PNG_BYTES], { type: 'image/png' })),
          },
        ]),
      },
    });
    try {
      const res = await readJarvisAttachmentFromClipboard(0);
      expect(res.errors).toEqual([]);
      expect(res.attachments).toHaveLength(1);
      expect(res.attachments[0]?.kind).toBe('image');
      expect(res.attachments[0]?.dataUrl).toMatch(/^data:image\/png;base64,/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('remembers and hydrates safe image attachment preview data URLs across thread refreshes', () => {
    clearJarvisAttachmentPreviewCache();
    const validPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';

    expect(
      resolveAttachmentPreviewUrl({
        name: 'shot.png',
        kind: 'image',
        mimeType: 'image/png',
        sizeBytes: 68,
        dataUrl: validPng,
      }),
    ).toBe(validPng);
    expect(
      resolveAttachmentPreviewUrl({
        name: 'bad.svg',
        kind: 'image',
        mimeType: 'image/svg+xml',
        sizeBytes: 32,
        dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
      }),
    ).toBeNull();

    rememberJarvisAttachmentPreviews('thread-1', [
      {
        name: 'shot.png',
        kind: 'image',
        mimeType: 'image/png',
        sizeBytes: 68,
        dataUrl: validPng,
      },
    ]);

    const hydrated = hydrateJarvisMessageAttachmentPreviews('thread-1', [
      {
        id: 'm1',
        role: 'user',
        content: 'Check this',
        attachments: [
          { name: 'shot.png', kind: 'image', mimeType: 'image/png', sizeBytes: 68 },
          { name: 'notes.txt', kind: 'text', mimeType: 'text/plain', sizeBytes: 12 },
        ] as JarvisMessageAttachmentMeta[],
      },
    ]);

    expect(hydrated[0]?.attachments?.[0]?.previewDataUrl).toBe(validPng);
    expect(hydrated[0]?.attachments?.[1]?.previewDataUrl).toBeUndefined();
    clearJarvisAttachmentPreviewCache();
  });
});
