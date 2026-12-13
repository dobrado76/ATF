import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildAttachment } from '@mmg/domain/chatAttachments/draft';
import { IPC } from '../../shared/contracts';
import { createPhoneBridge } from './phoneBridge';
import { phoneInvokeAllowed } from './phoneBridgePolicy';
import { PHONE_ATTACH_PASTE_EMPTY_HINT } from './phoneAttachAllPath';
import {
  isGenericPhoneRefusal,
  ownerPromptWithAttachments,
  PHONE_ATTACH_DRAFT_CHANNEL,
  PHONE_ATTACH_REFUSED_PATH_CHANNEL,
  PHONE_ATTACH_STAGE_CHANNEL,
  phonePasteSkipsGallerySave,
} from './phoneAttachPastePath';

describe('phone Attach + Paste screenshot path', () => {
  it('1. Attach: phone may stage dataUrl/clipboard on home (not disk paths)', () => {
    expect(phoneInvokeAllowed(PHONE_ATTACH_STAGE_CHANNEL, [{
      employeeId: 'cos',
      conversationId: 'c1',
      dataUrl: 'data:image/jpeg;base64,aa',
      name: 'photo.jpg',
    }])).toBe(true);
    expect(phoneInvokeAllowed(PHONE_ATTACH_DRAFT_CHANNEL, [{
      employeeId: 'cos',
      conversationId: 'c1',
    }])).toBe(true);
    expect(phoneInvokeAllowed(PHONE_ATTACH_REFUSED_PATH_CHANNEL, [{
      paths: ['C:\\Users\\x\\photo.jpg'],
    }])).toBe(false);
  });

  it('1. Attach: bridge forwards stageClipboard and refuses stagePaths without calling home', async () => {
    const invoked: string[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string; args?: unknown[] } : {};
      if (body.channel) invoked.push(body.channel);
      return new Response(JSON.stringify({
        ok: true,
        result: {
          ok: true,
          draft: {
            attachments: [{ id: 'a1', name: 'photo.jpg', kind: 'image', sourceKind: 'clipboard_image' }],
          },
          summary: { label: '1 attachment' },
        },
      }), { status: 200 });
    };
    const bridge = createPhoneBridge({
      baseUrl: 'http://127.0.0.1:47321',
      token: 'token',
      libraryId: 'lib',
      fetchImpl,
    });

    const staged = await bridge.workforce.chatAttachmentsStageClipboard({
      employeeId: 'cos',
      conversationId: 'c1',
      dataUrl: 'data:image/jpeg;base64,aaa',
      name: 'photo.jpg',
    }) as { ok?: boolean; draft?: { attachments?: Array<{ name: string }> } };
    expect(staged.ok).toBe(true);
    expect(staged.draft?.attachments?.[0]?.name).toBe('photo.jpg');
    expect(invoked).toEqual([IPC.workforceChatAttachmentsStageClipboard]);

    const refused = await bridge.workforce.chatAttachmentsStagePaths({
      employeeId: 'cos',
      conversationId: 'c1',
      paths: ['C:\\x.png'],
    });
    expect(refused).toMatchObject({ ok: false });
    expect(String((refused as { message?: string }).message ?? '')).not.toMatch(/not available/i);
    expect(invoked).toEqual([IPC.workforceChatAttachmentsStageClipboard]);
  });

  it('1. Attach: paperclip uses a label-linked off-screen file input (Android-safe)', () => {
    const root = path.dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(path.resolve(root, '../styles/app.css'), 'utf8');
    expect(css).toMatch(/\.phone-file-input\s*\{[^}]*position:\s*absolute[^}]*left:\s*-10000px/s);
    expect(css).not.toMatch(/\.phone-file-input\s*\{[^}]*display:\s*none/s);

    const workbench = readFileSync(path.resolve(root, '../modules/workforce/AgentWorkbench.tsx'), 'utf8');
    expect(workbench).toMatch(/htmlFor=\{conversationId && !attaching \? phoneFileInputId/);
    expect(workbench).toMatch(/data-testid="workforce-attach-files"/);
    expect(workbench).toMatch(/preparePhoneUpload\(file\)/);
    expect(workbench).toMatch(/chatAttachmentsStageClipboard/);
  });

  it('2. Paste: clipboard image stages without requiring a gallery save', async () => {
    expect(phonePasteSkipsGallerySave()).toBe(true);

    const workbench = readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../modules/workforce/AgentWorkbench.tsx'),
      'utf8',
    );
    expect(workbench).toMatch(/pasteClipboardImage/);
    expect(workbench).toMatch(/navigator\.clipboard/);
    expect(workbench).toMatch(/data-testid="workforce-attach-paste"/);
    expect(workbench).toContain('PHONE_ATTACH_PASTE_EMPTY_HINT');
    expect(PHONE_ATTACH_PASTE_EMPTY_HINT).toBe(
      'No image on the clipboard. Copy a screenshot, then tap Paste.',
    );

    const attachment = buildAttachment({
      name: 'screenshot.png',
      sourceKind: 'clipboard_image',
      mimeType: 'image/png',
      byteSize: 1200,
      stagedPath: '/library/workforce/chat-attachments/staged/a1/screenshot.png',
    });
    expect(attachment.sourceKind).toBe('clipboard_image');
    expect(attachment.kind).toBe('image');
  });

  it('2. Paste: generic phone refusals are not treated as Attach restart failures', () => {
    expect(isGenericPhoneRefusal('That operation is not available on the phone.')).toBe(true);
    expect(isGenericPhoneRefusal('That operation is not available through library access.')).toBe(false);
    expect(isGenericPhoneRefusal('Phone Attach is blocked by a stale home main process.')).toBe(false);
  });

  it('3. Send: Cosner owner prompt includes the attachment manifest', () => {
    const attachment = buildAttachment({
      name: 'shot.jpg',
      sourceKind: 'clipboard_image',
      mimeType: 'image/jpeg',
      byteSize: 4096,
      stagedPath: 'F:/lib/workforce/chat-attachments/staged/x/shot.jpg',
    });
    const prompt = ownerPromptWithAttachments('What do you see?', [attachment]);
    expect(prompt).toContain('The owner says:\nWhat do you see?');
    expect(prompt).toContain('Attachments (inspect authorised paths');
    expect(prompt).toContain('[image] shot.jpg');
    expect(prompt).toContain('shot.jpg');
  });

  it('3. Send: phone say may carry attachmentIds to home', () => {
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{
      action: 'say',
      employeeId: 'cos',
      text: 'See attached.',
      attachmentIds: ['a1'],
    }])).toBe(true);

    const conversation = readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), './PhoneConversation.tsx'),
      'utf8',
    );
    expect(conversation).toMatch(/attachmentIds:\s*item\.attachmentIds/);
  });
});
