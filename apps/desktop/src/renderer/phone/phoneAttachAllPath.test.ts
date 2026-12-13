import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PHONE_ATTACH_PASTE_EMPTY_HINT,
  PHONE_ATTACH_STILL_TOO_LARGE_AFTER_COMPRESSION,
  PHONE_ATTACH_TOO_LARGE_WITHOUT_COMPRESSION,
  phoneAttachProgressHint,
  phoneAttachResultHint,
} from './phoneAttachAllPath';
import { isHeic, looksLikeCompressibleImage } from './phoneImageUpload';

const root = path.dirname(fileURLToPath(import.meta.url));

function readWorkbench(): string {
  return readFileSync(path.resolve(root, '../modules/workforce/AgentWorkbench.tsx'), 'utf8');
}

function readCss(): string {
  return readFileSync(path.resolve(root, '../styles/app.css'), 'utf8');
}

describe('phone Attach all after Android MIME/label fix', () => {
  it('1. Paperclip opens gallery via label-driven off-screen picker (not display:none / click())', () => {
    const css = readCss();
    expect(css).toMatch(/\.phone-file-input\s*\{[^}]*position:\s*absolute[^}]*left:\s*-10000px/s);
    expect(css).not.toMatch(/\.phone-file-input\s*\{[^}]*display:\s*none/s);

    const workbench = readWorkbench();
    expect(workbench).toMatch(/htmlFor=\{conversationId && !attaching(?:\s*&&\s*!sending)?\s*\?\s*phoneFileInputId/);
    expect(workbench).toMatch(/data-testid="workforce-attach-files"/);
    expect(workbench).toMatch(/type="file"/);
    expect(workbench).toMatch(/\bmultiple\b/);
    expect(workbench).toMatch(/className="phone-file-input"/);
    // Programmatic click remains only as a desktop/fallback path, not the phone paperclip.
    expect(workbench).toMatch(/\{\/\* Phone: native <label> opens the picker/);
    expect(workbench).toMatch(/phoneAttach \? \(/);
  });

  it('2. Single JPG/PNG shows “Attaching…” then a success chip hint', () => {
    expect(phoneAttachProgressHint(1)).toBe('Attaching…');
    expect(phoneAttachResultHint({
      okCount: 1,
      total: 1,
      singleName: 'photo.jpg',
    })).toBe('Attached photo.jpg.');

    const workbench = readWorkbench();
    expect(workbench).toMatch(/phoneAttachProgressHint\(list\.length\)/);
    expect(workbench).toMatch(/phoneAttachResultHint\(/);
    expect(workbench).toMatch(/preparePhoneUpload\(file\)/);
    expect(workbench).toMatch(/data-testid="workforce-attach-hint"/);
  });

  it('3. Multi-select (“Attach all”) reports progress, all-ok, or Attached N of M + exact error', () => {
    expect(phoneAttachProgressHint(3)).toBe('Attaching 3 files…');
    expect(phoneAttachResultHint({ okCount: 3, total: 3 })).toBe('Attached 3 files.');

    const lastError = 'HEIC photos are not supported on phone Attach yet. Convert to JPG in Gallery, or take a screenshot and tap Paste.';
    expect(phoneAttachResultHint({
      okCount: 2,
      total: 3,
      lastError,
    })).toBe(`Attached 2 of 3. ${lastError}`);

    expect(phoneAttachResultHint({
      okCount: 0,
      total: 2,
      lastError: PHONE_ATTACH_TOO_LARGE_WITHOUT_COMPRESSION,
    })).toBe(PHONE_ATTACH_TOO_LARGE_WITHOUT_COMPRESSION);
  });

  it('4. Empty-MIME Android Camera_*.jpg is compressible (must not skip to raw “too large”)', () => {
    const camera = new File([new Uint8Array([1, 2, 3])], 'Camera_001.jpg', { type: '' });
    expect(isHeic(camera)).toBe(false);
    expect(looksLikeCompressibleImage(camera)).toBe(true);

    const png = new File([new Uint8Array([1, 2, 3])], 'IMG_99.PNG', { type: 'application/octet-stream' });
    expect(looksLikeCompressibleImage(png)).toBe(true);

    const upload = readFileSync(path.resolve(root, './phoneImageUpload.ts'), 'utf8');
    expect(upload).toMatch(/Android gallery picks often omit MIME/);
    expect(upload).toMatch(/looksLikeCompressibleImage\(file\)/);
    expect(upload).toContain(PHONE_ATTACH_TOO_LARGE_WITHOUT_COMPRESSION);
    expect(upload).toContain(PHONE_ATTACH_STILL_TOO_LARGE_AFTER_COMPRESSION);
  });

  it('5. Paste screenshot still works on the same prepare + stageClipboard path', () => {
    const workbench = readWorkbench();
    expect(workbench).toMatch(/pasteClipboardImage/);
    expect(workbench).toMatch(/navigator\.clipboard/);
    expect(workbench).toMatch(/data-testid="workforce-attach-paste"/);
    expect(workbench).toContain('PHONE_ATTACH_PASTE_EMPTY_HINT');
    expect(PHONE_ATTACH_PASTE_EMPTY_HINT).toBe(
      'No image on the clipboard. Copy a screenshot, then tap Paste.',
    );
    expect(workbench).toMatch(/preparePhoneUpload\(file\)/);
    expect(workbench).toMatch(/chatAttachmentsStageClipboard/);
  });
});
