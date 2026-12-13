/**
 * Phone Attach after home supervisor restart.
 *
 * Root cause of “Attach needs a restarted home BCC”: a stale main process still had
 * stage-clipboard in STAY_LOCAL. Source + invokeHost phone-attachment allowlist load
 * only after Workforce → Restart development instance.
 *
 * After owner restarts home and hard-refreshes phone:
 * 1. Attach JPG — chip / success hint; no library-access or restart hint.
 * 2. Multi-select Attach — chips or clear per-file errors (“Attached N of M. …”).
 * 3. Paste screenshot — chip on the same stageClipboard path.
 */

import { IPC } from '../../shared/contracts';
import {
  phoneAttachProgressHint,
  phoneAttachResultHint,
} from './phoneAttachAllPath';

/** Phone Attach / Paste stage on the library owner (never home disk paths). */
export const PHONE_ATTACH_AFTER_RESTART_STAGE = IPC.workforceChatAttachmentsStageClipboard;

/** Exact UI hint when home main is still stale (must not appear after a real restart). */
export const ATTACH_DESKTOP_RESTART_HINT =
  'Attach is blocked by a stale home main process. On the home computer Workforce page, tap the orange Restart icon (top bar) once — phone Restart cannot load that fix until desktop has restarted once.';

/** Exact host error when invokeHost still refuses chatAttachments (stale allowlist). */
export const ATTACH_HOST_STALE_PROCESS_HINT =
  'Phone Attach is blocked by a stale home main process. On the home computer Workforce page, tap the orange Restart icon in the top bar once. Phone Restart cannot load that fix until desktop has restarted once.';

export const ATTACH_LIBRARY_ACCESS_REFUSAL =
  'That operation is not available through library access.';

/** True when the status/hint is a library-access or home-restart failure — not a chip/success. */
export function isAttachRestartOrLibraryAccessHint(message: string): boolean {
  if (!message.trim()) return false;
  return /not available through library access|stale home main process|orange Restart|Phone Attach needs a|Attach is blocked by a stale|main-process restart|Restart development instance/i.test(
    message,
  );
}

/** Single JPG success hint after stageClipboard (chip tray updates separately). */
export function phoneAttachJpgSuccessHint(fileName: string): string {
  return phoneAttachResultHint({ okCount: 1, total: 1, singleName: fileName });
}

/** Multi-select progress + all-ok / partial / all-fail copy. */
export function phoneAttachMultiSelectHints(input: {
  total: number;
  okCount: number;
  lastError?: string;
}): { progress: string; result: string } {
  return {
    progress: phoneAttachProgressHint(input.total),
    result: phoneAttachResultHint({
      okCount: input.okCount,
      total: input.total,
      lastError: input.lastError,
    }),
  };
}

/** Paste screenshot success hint (same stageClipboard path as Attach). */
export function phonePasteScreenshotSuccessHint(fileName: string): string {
  return `Attached ${fileName}.`;
}
