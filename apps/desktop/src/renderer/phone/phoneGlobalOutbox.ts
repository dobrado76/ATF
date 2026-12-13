import {
  flushPhoneChatOutbox,
  listPhoneChatOutbox,
} from './phoneChatOutbox';
import {
  flushPhoneJarvisOutbox,
  listPhoneJarvisOutbox,
} from './phoneJarvisOutbox';
import {
  JARVIS_COMPOSER_SCOPE,
  chatComposerScope,
  clearPhoneComposerDraftIfUnchanged,
} from './phoneComposerDraft';
import { flashStatus } from '../state/statusBar';

export const PHONE_OUTBOX_DELIVERED_EVENT = 'mmg:phone-outbox-delivered';

export function totalPendingPhonePromptCount(): number {
  return listPhoneChatOutbox().length + listPhoneJarvisOutbox().length;
}

/**
 * Flush ALL durable phone prompt outboxes (Workforce chat across EVERY employee +
 * Jarvis across EVERY thread) using each item's stable `clientRequestId`.
 *
 * Runs optimistically on app boot, foreground/visibility, network online, home recover,
 * and a 15s retry interval whenever items remain — so the owner can tap Send and
 * immediately lock the phone or close the app without ever losing a prompt or
 * creating duplicates.
 */
export async function flushAllPhonePromptOutboxes(): Promise<{
  chatSent: number;
  jarvisSent: number;
  remaining: number;
}> {
  let chatSent = 0;
  let jarvisSent = 0;

  if (listPhoneChatOutbox().length > 0 && window.mmg?.workforce?.command) {
    const res = await flushPhoneChatOutbox(async (item) => {
      try {
        const result = (await window.mmg.workforce.command({
          action: 'say',
          employeeId: item.employeeId,
          text: item.text,
          clientRequestId: item.id,
          ...(item.conversationId ? { conversationId: item.conversationId } : {}),
          attachmentIds: item.attachmentIds,
          ...(item.mode ? { mode: item.mode } : {}),
        })) as { ok?: boolean };
        const ok = Boolean(result?.ok);
        if (ok) clearPhoneComposerDraftIfUnchanged(chatComposerScope(item.employeeId), item.text);
        return ok;
      } catch {
        return false;
      }
    });
    chatSent = res.sent;
  }

  if (listPhoneJarvisOutbox().length > 0 && window.mmg?.jarvis?.send) {
    const res = await flushPhoneJarvisOutbox(async (item) => {
      try {
        const result = (await window.mmg.jarvis.send({
          threadId: item.threadId || undefined,
          text: item.text,
          mode: item.mode ?? 'agent',
          clientRequestId: item.id,
          ...(item.attachments && item.attachments.length > 0
            ? { attachments: item.attachments }
            : {}),
        })) as { ok?: boolean };
        const ok = Boolean(result?.ok);
        if (ok) clearPhoneComposerDraftIfUnchanged(JARVIS_COMPOSER_SCOPE, item.text);
        return ok;
      } catch {
        return false;
      }
    });
    jarvisSent = res.sent;
  }

  const totalSent = chatSent + jarvisSent;
  const remaining = totalPendingPhonePromptCount();
  if (totalSent > 0) {
    flashStatus(
      remaining > 0
        ? `Delivered ${totalSent} queued prompt(s) · ${remaining} remaining.`
        : `Delivered ${totalSent} queued prompt(s).`,
      'success',
    );
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(PHONE_OUTBOX_DELIVERED_EVENT));
    }
  }
  return { chatSent, jarvisSent, remaining };
}
