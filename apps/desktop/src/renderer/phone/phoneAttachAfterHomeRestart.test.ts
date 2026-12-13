import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IPC } from '../../shared/contracts';
import { createPhoneBridge } from './phoneBridge';
import { phoneInvokeAllowed } from './phoneBridgePolicy';
import {
  ATTACH_DESKTOP_RESTART_HINT,
  ATTACH_HOST_STALE_PROCESS_HINT,
  ATTACH_LIBRARY_ACCESS_REFUSAL,
  isAttachRestartOrLibraryAccessHint,
  PHONE_ATTACH_AFTER_RESTART_STAGE,
  phoneAttachJpgSuccessHint,
  phoneAttachMultiSelectHints,
  phonePasteScreenshotSuccessHint,
} from './phoneAttachAfterHomeRestart';

const root = path.dirname(fileURLToPath(import.meta.url));

function readWorkbench(): string {
  return readFileSync(path.resolve(root, '../modules/workforce/AgentWorkbench.tsx'), 'utf8');
}

function readPolicy(): string {
  return readFileSync(path.resolve(root, '../../main/libraryAccess/policy.ts'), 'utf8');
}

function readService(): string {
  return readFileSync(path.resolve(root, '../../main/libraryAccess/service.ts'), 'utf8');
}

describe('phone Attach after home supervisor restart', () => {
  it('allowlist: stage-clipboard is not STAY_LOCAL; phoneHostAllowsInvoke is exported for invokeHost', () => {
    expect(PHONE_ATTACH_AFTER_RESTART_STAGE).toBe(IPC.workforceChatAttachmentsStageClipboard);

    const policy = readPolicy();
    expect(policy).toMatch(/Draft\/clipboard\/dataUrl staging runs on the library owner/);
    expect(policy).toMatch(/export function phoneHostChannel/);
    expect(policy).toMatch(/export function phoneHostAllowsInvoke/);
    // stage-clipboard must not be listed inside the STAY_LOCAL set literal.
    const stayLocalBlock = policy.match(/const STAY_LOCAL = new Set<string>\(\[([\s\S]*?)\]\);/);
    expect(stayLocalBlock?.[1] ?? '').not.toMatch(/workforceChatAttachmentsStageClipboard/);
    expect(stayLocalBlock?.[1] ?? '').toMatch(/workforceChatAttachmentsStagePaths/);
    expect(stayLocalBlock?.[1] ?? '').toMatch(/workforceChatAttachmentsOpenPreview/);

    const service = readService();
    expect(service).toMatch(/phoneHostChannel/);
    expect(service).toContain(ATTACH_HOST_STALE_PROCESS_HINT);
  });

  it('1. Attach JPG — success hint / chip path; no library-access or restart hint', async () => {
    expect(phoneInvokeAllowed(PHONE_ATTACH_AFTER_RESTART_STAGE, [{
      employeeId: 'cos',
      conversationId: 'c1',
      dataUrl: 'data:image/jpeg;base64,aa',
      name: 'photo.jpg',
    }])).toBe(true);

    const success = phoneAttachJpgSuccessHint('photo.jpg');
    expect(success).toBe('Attached photo.jpg.');
    expect(isAttachRestartOrLibraryAccessHint(success)).toBe(false);
    expect(isAttachRestartOrLibraryAccessHint(ATTACH_DESKTOP_RESTART_HINT)).toBe(true);
    expect(isAttachRestartOrLibraryAccessHint(ATTACH_HOST_STALE_PROCESS_HINT)).toBe(true);
    expect(isAttachRestartOrLibraryAccessHint(ATTACH_LIBRARY_ACCESS_REFUSAL)).toBe(true);

    const invoked: string[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string } : {};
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
    }) as { ok?: boolean; draft?: { attachments?: Array<{ name: string }> }; message?: string };
    expect(staged.ok).toBe(true);
    expect(staged.draft?.attachments?.[0]?.name).toBe('photo.jpg');
    expect(invoked).toEqual([IPC.workforceChatAttachmentsStageClipboard]);
    expect(isAttachRestartOrLibraryAccessHint(String(staged.message ?? ''))).toBe(false);

    const workbench = readWorkbench();
    expect(workbench).toMatch(/preparePhoneUpload\(file\)/);
    expect(workbench).toMatch(/chatAttachmentsStageClipboard/);
    expect(workbench).toMatch(/data-testid="workforce-attach-hint"/);
    expect(workbench).toContain('ATTACH_DESKTOP_RESTART_HINT');
    expect(workbench).toMatch(/ChatAttachmentTray/);
  });

  it('2. Multi-select Attach — chips or clear per-file errors', () => {
    const allOk = phoneAttachMultiSelectHints({ total: 3, okCount: 3 });
    expect(allOk.progress).toBe('Attaching 3 files…');
    expect(allOk.result).toBe('Attached 3 files.');
    expect(isAttachRestartOrLibraryAccessHint(allOk.result)).toBe(false);

    const heic = 'HEIC photos are not supported on phone Attach yet. Convert to JPG in Gallery, or take a screenshot and tap Paste.';
    const partial = phoneAttachMultiSelectHints({ total: 3, okCount: 2, lastError: heic });
    expect(partial.result).toBe(`Attached 2 of 3. ${heic}`);
    expect(isAttachRestartOrLibraryAccessHint(partial.result)).toBe(false);

    const allFail = phoneAttachMultiSelectHints({
      total: 2,
      okCount: 0,
      lastError: ATTACH_HOST_STALE_PROCESS_HINT,
    });
    expect(allFail.result).toBe(ATTACH_HOST_STALE_PROCESS_HINT);
    expect(isAttachRestartOrLibraryAccessHint(allFail.result)).toBe(true);

    const workbench = readWorkbench();
    expect(workbench).toMatch(/\bmultiple\b/);
    expect(workbench).toMatch(/phoneAttachResultHint\(/);
    expect(workbench).toMatch(/for \(const file of list\)/);
  });

  it('3. Paste screenshot — chip on the same stageClipboard path', async () => {
    const pasteHint = phonePasteScreenshotSuccessHint('screenshot.png');
    expect(pasteHint).toBe('Attached screenshot.png.');
    expect(isAttachRestartOrLibraryAccessHint(pasteHint)).toBe(false);

    const workbench = readWorkbench();
    expect(workbench).toMatch(/pasteClipboardImage/);
    expect(workbench).toMatch(/navigator\.clipboard/);
    expect(workbench).toMatch(/data-testid="workforce-attach-paste"/);
    expect(workbench).toMatch(/preparePhoneUpload\(file\)/);
    expect(workbench).toMatch(/chatAttachmentsStageClipboard/);
    expect(workbench).toMatch(/Attached \$\{prepared\.name\}\./);

    const invoked: string[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) as { channel?: string } : {};
      if (body.channel) invoked.push(body.channel);
      return new Response(JSON.stringify({
        ok: true,
        result: {
          ok: true,
          draft: {
            attachments: [{ id: 'a2', name: 'screenshot.png', kind: 'image', sourceKind: 'clipboard_image' }],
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
      dataUrl: 'data:image/png;base64,bbb',
      name: 'screenshot.png',
    }) as { ok?: boolean; draft?: { attachments?: Array<{ name: string }> } };
    expect(staged.ok).toBe(true);
    expect(staged.draft?.attachments?.[0]?.name).toBe('screenshot.png');
    expect(invoked).toEqual([IPC.workforceChatAttachmentsStageClipboard]);
  });
});
