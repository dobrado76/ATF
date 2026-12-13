import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  filterAndSortScreenshots,
  readChatAttachmentImageDataUrl,
  resolveChatAttachmentImagePath,
  scanChatAttachmentScreenshots,
  type WorkforceSnapshotLike,
} from './chatAttachmentScreenshots.js';

const tempDirs: string[] = [];

function makeTempLibrary(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-chat-shots-'));
  tempDirs.push(dir);
  return dir;
}

function writeStagedFile(root: string, rel: string, content: Buffer | string): string {
  const full = path.join(root, 'workforce', 'chat-attachments', 'staged', rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('chatAttachmentScreenshots read-only projection', () => {
  it('scans staged chat images, joins workforce event metadata, excludes non-images, and never duplicates files', () => {
    const root = makeTempLibrary();
    const pngPath = writeStagedFile(root, 'att_png_1/dashboard.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));
    writeStagedFile(root, 'att_jpg_2/photo.jpeg', Buffer.from([0xff, 0xd8, 0xff]));
    writeStagedFile(root, 'att_webp_3/diagram.webp', Buffer.from('RIFFWEBP'));
    writeStagedFile(root, 'att_gif_4/clip.gif', Buffer.from('GIF89a'));
    // Non-image attachments that must be excluded
    writeStagedFile(root, 'att_pdf_5/spec.pdf', Buffer.from('%PDF-1.4'));
    writeStagedFile(root, 'att_txt_6/notes.txt', 'plain text attachment');

    const snapshot: WorkforceSnapshotLike = {
      employees: [
        { id: 'emp_cosner', name: 'Cosner', title: 'Chief of Staff' },
        { id: 'emp_eng', name: 'Ada', title: 'Software Engineer' },
      ],
      events: [
        {
          id: 'ev_1',
          title: 'Please check the revenue chart',
          at: '2026-12-03T10:15:00.000Z',
          actorEmployeeId: 'emp_cosner',
          assignmentTaskId: 'task_42',
          correlationId: 'conv_1',
          detail: JSON.stringify({
            attachments: [
              { id: 'att_png_1', name: 'dashboard.png', stagedPath: pngPath },
            ],
          }),
        },
        {
          id: 'ev_2',
          title: 'Revision screenshot from phone',
          at: '2026-12-03T11:30:00.000Z',
          actorEmployeeId: 'emp_eng',
          assignmentTaskId: 'task_99',
          detail: JSON.stringify({
            kind: 'owner_revision_feedback',
            feedback: 'Fix the header spacing',
            attachmentIds: ['att_jpg_2'],
          }),
        },
      ],
    };

    const items = scanChatAttachmentScreenshots(root, snapshot);
    expect(items).toHaveLength(4);
    expect(items.map((item) => item.title).sort()).toEqual([
      'clip.gif',
      'dashboard.png',
      'diagram.webp',
      'photo.jpeg',
    ]);

    const pngItem = items.find((item) => item.title === 'dashboard.png');
    expect(pngItem).toBeDefined();
    expect(pngItem?.source).toBe('chat_attachment');
    expect(pngItem?.employeeId).toBe('emp_cosner');
    expect(pngItem?.employeeName).toBe('Cosner');
    expect(pngItem?.createdAt).toBe('2026-12-03T10:15:00.000Z');
    expect(pngItem?.caption).toBe('Please check the revenue chart');
    expect(pngItem?.taskId).toBe('task_42');
    expect(pngItem?.eventId).toBe('ev_1');
    expect(pngItem?.absolutePath).toBe(pngPath);

    const jpgItem = items.find((item) => item.title === 'photo.jpeg');
    expect(jpgItem?.employeeId).toBe('emp_eng');
    expect(jpgItem?.employeeName).toBe('Ada');
    expect(jpgItem?.caption).toBe('Fix the header spacing');
    expect(jpgItem?.taskId).toBe('task_99');

    // Verify no duplicate files were created in media/screenshots/ and staged files remain intact
    expect(fs.existsSync(path.join(root, 'media', 'screenshots'))).toBe(false);
    expect(fs.existsSync(pngPath)).toBe(true);
  });

  it('filters by source (all, capture, chat_attachment) and search query', () => {
    const combined = [
      {
        id: 'shot_1',
        source: 'capture' as const,
        title: 'Region capture',
        createdAt: '2026-12-03T09:00:00.000Z',
        tags: ['ui'],
      },
      {
        id: 'chatatt:att_1/phone.png',
        source: 'chat_attachment' as const,
        title: 'phone.png',
        createdAt: '2026-12-03T12:00:00.000Z',
        employeeName: 'Cosner',
        caption: 'Invoice mismatch on phone',
        taskId: 'task_77',
        tags: ['chat-attachment', 'Cosner'],
      },
    ];

    const all = filterAndSortScreenshots(combined, { source: 'all' });
    expect(all.map((x) => x.id)).toEqual(['chatatt:att_1/phone.png', 'shot_1']);

    const capturesOnly = filterAndSortScreenshots(combined, { source: 'capture' });
    expect(capturesOnly.map((x) => x.id)).toEqual(['shot_1']);

    const chatOnly = filterAndSortScreenshots(combined, { source: 'chat_attachment' });
    expect(chatOnly.map((x) => x.id)).toEqual(['chatatt:att_1/phone.png']);

    const byEmployee = filterAndSortScreenshots(combined, { q: 'cosner' });
    expect(byEmployee.map((x) => x.id)).toEqual(['chatatt:att_1/phone.png']);

    const byCaption = filterAndSortScreenshots(combined, { q: 'invoice' });
    expect(byCaption.map((x) => x.id)).toEqual(['chatatt:att_1/phone.png']);
  });

  it('reads staged image data URLs and blocks path traversal or non-image files', () => {
    const root = makeTempLibrary();
    writeStagedFile(root, 'att_1/sample.png', Buffer.from([1, 2, 3, 4]));
    writeStagedFile(root, 'att_2/doc.pdf', Buffer.from('%PDF'));

    const ok = readChatAttachmentImageDataUrl(root, 'chatatt:att_1/sample.png');
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.dataUrl).toBe(`data:image/png;base64,${Buffer.from([1, 2, 3, 4]).toString('base64')}`);
    }

    expect(resolveChatAttachmentImagePath(root, 'chatatt:../drafts.json')).toBeNull();
    expect(resolveChatAttachmentImagePath(root, 'chatatt:att_2/doc.pdf')).toBeNull();
    const bad = readChatAttachmentImageDataUrl(root, 'chatatt:att_2/doc.pdf');
    expect(bad.ok).toBe(false);
  });
});
