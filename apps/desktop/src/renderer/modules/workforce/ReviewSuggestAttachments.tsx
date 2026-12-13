import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, Paperclip } from 'lucide-react';
import { reviewDraftConversationId } from '@mmg/domain/chatAttachments/prompt';
import { preparePhoneUpload } from '../../phone/phoneImageUpload';
import { flashStatus } from '../../state/statusBar';
import { ChatAttachmentTray, type ChatAttachmentChip } from './ChatAttachmentTray';

function friendlyAttachMessage(message: string): string {
  if (/open a local library/i.test(message)) return 'Open a local library before attaching files.';
  return message;
}

/**
 * Attach / Paste staging for Verify Suggest and desktop Request changes.
 * Draft key: review:<taskId> against the assignee employeeId.
 */
export function ReviewSuggestAttachments({
  taskId,
  employeeId,
  phoneMode = false,
  disabled = false,
  onAttachmentsChange,
}: {
  taskId: string;
  employeeId: string;
  phoneMode?: boolean;
  disabled?: boolean;
  onAttachmentsChange?: (attachments: ChatAttachmentChip[]) => void;
}) {
  const conversationId = reviewDraftConversationId(taskId);
  const [attachments, setAttachments] = useState<ChatAttachmentChip[]>([]);
  const [summaryLabel, setSummaryLabel] = useState('');
  const [trayCollapsed, setTrayCollapsed] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const phoneFileInputId = `review-attach-input-${taskId}`;

  const publish = (next: ChatAttachmentChip[], label?: string) => {
    setAttachments(next);
    if (label !== undefined) setSummaryLabel(label);
    onAttachmentsChange?.(next);
  };

  useEffect(() => {
    if (!employeeId || !conversationId) {
      setAttachments([]);
      setSummaryLabel('');
      onAttachmentsChange?.([]);
      return;
    }
    let live = true;
    void window.mmg.workforce.chatAttachmentsGetDraft({ employeeId, conversationId }).then((result) => {
      if (!live) return;
      if (!result.ok) {
        setAttachments([]);
        setSummaryLabel('');
        onAttachmentsChange?.([]);
        return;
      }
      const draftRow = result.draft as { attachments?: ChatAttachmentChip[] } | undefined;
      const summary = result.summary as { label?: string } | undefined;
      const next = Array.isArray(draftRow?.attachments) ? draftRow.attachments : [];
      setAttachments(next);
      setSummaryLabel(summary?.label ?? '');
      onAttachmentsChange?.(next);
    });
    return () => { live = false; };
    // Intentionally reload only when the review draft key changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onAttachmentsChange is a stable setter from parents
  }, [employeeId, conversationId]);

  const applyDraftResult = (result: Record<string, unknown>) => {
    if (!result.ok) {
      flashStatus(friendlyAttachMessage(String(result.message ?? 'Attachment update failed.')), 'warning');
      return;
    }
    const draftRow = result.draft as { attachments?: ChatAttachmentChip[] } | undefined;
    const summary = result.summary as { label?: string } | undefined;
    publish(Array.isArray(draftRow?.attachments) ? draftRow.attachments : [], summary?.label ?? '');
    setTrayCollapsed(false);
    if (typeof result.message === 'string' && result.message) {
      flashStatus(result.message, 'warning');
    }
  };

  const stagePaths = async (paths: string[]) => {
    if (!employeeId || !paths.length) return;
    const result = await window.mmg.workforce.chatAttachmentsStagePaths({
      employeeId,
      conversationId,
      paths,
    });
    applyDraftResult(result);
  };

  const stageDataUrl = async (dataUrl: string, name?: string): Promise<boolean> => {
    if (!employeeId || !dataUrl) return false;
    const result = await window.mmg.workforce.chatAttachmentsStageClipboard({
      employeeId,
      conversationId,
      dataUrl,
      ...(name ? { name } : {}),
    });
    applyDraftResult(result);
    if (!result.ok) throw new Error(friendlyAttachMessage(String(result.message ?? 'Could not attach that file.')));
    return true;
  };

  const stageBrowserFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setAttaching(true);
    let okCount = 0;
    let lastError = '';
    try {
      for (const file of list) {
        try {
          const prepared = await preparePhoneUpload(file);
          await stageDataUrl(prepared.dataUrl, prepared.name);
          okCount += 1;
        } catch (error) {
          lastError = error instanceof Error ? error.message : 'Could not attach that file.';
        }
      }
      if (okCount === list.length) {
        flashStatus(okCount === 1 ? `Attached ${list[0]?.name ?? 'file'}.` : `Attached ${okCount} files.`, 'success');
      } else if (okCount > 0) {
        flashStatus(`Attached ${okCount} of ${list.length}. ${lastError}`, 'warning');
      } else {
        flashStatus(lastError || 'Could not attach those files.', 'warning');
      }
    } finally {
      setAttaching(false);
    }
  };

  const pasteClipboardImage = async () => {
    if (!employeeId) {
      flashStatus('Waiting for engineer identity on this review.', 'warning');
      return;
    }
    setAttaching(true);
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const type = item.types.find((entry) => entry.startsWith('image/'));
          if (!type) continue;
          const blob = await item.getType(type);
          const file = new File([blob], `screenshot.${type.split('/')[1] || 'png'}`, { type });
          const prepared = await preparePhoneUpload(file);
          await stageDataUrl(prepared.dataUrl, prepared.name);
          flashStatus(`Attached ${prepared.name}.`, 'success');
          return;
        }
      }
      flashStatus('Copy a screenshot first, then Paste.', 'warning');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Clipboard access was refused.';
      flashStatus(/denied|permission|secure/i.test(message)
        ? 'Allow clipboard access, or paste into the suggestion box after copying a screenshot.'
        : message, 'warning');
    } finally {
      setAttaching(false);
    }
  };

  const attachFiles = async () => {
    if (!employeeId) {
      flashStatus('Waiting for engineer identity on this review.', 'warning');
      return;
    }
    if (phoneMode) {
      fileInputRef.current?.click();
      return;
    }
    const paths = await window.mmg.shell.pickFiles({
      title: 'Attach to suggestion',
    }).catch((error: unknown) => {
      flashStatus(error instanceof Error ? error.message : 'Files cannot be attached from here.', 'warning');
      return [];
    });
    if (Array.isArray(paths) && paths.length) await stagePaths(paths.map(String));
  };

  const removeAttachment = async (id: string) => {
    const result = await window.mmg.workforce.chatAttachmentsRemove({
      employeeId,
      conversationId,
      attachmentId: id,
    });
    applyDraftResult(result);
  };

  const previewAttachment = async (id: string) => {
    if (phoneMode) {
      flashStatus('Open attachments on the desktop to preview files.', 'info');
      return;
    }
    const result = await window.mmg.workforce.chatAttachmentsOpenPreview({
      employeeId,
      conversationId,
      attachmentId: id,
    });
    if (!result.ok) flashStatus(String(result.message ?? 'Could not open that file.'), 'warning');
  };

  if (!employeeId) return null;

  return (
    <div className="review-suggest-attachments" data-testid="review-suggest-attachments">
      {phoneMode ? (
        <input
          ref={fileInputRef}
          id={phoneFileInputId}
          type="file"
          accept="image/*,.pdf,.txt,.md,.json,application/pdf,text/plain"
          multiple
          hidden
          onChange={(event) => {
            const files = event.target.files;
            event.target.value = '';
            if (files?.length) void stageBrowserFiles(files);
          }}
        />
      ) : null}
      <div className="review-suggest-attach-actions">
        <button
          type="button"
          className="kf-icon-btn"
          disabled={disabled || attaching}
          title="Attach a screenshot or file"
          aria-label="Attach"
          data-testid="review-suggest-attach"
          onClick={() => void attachFiles()}
        >
          <Paperclip size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          disabled={disabled || attaching}
          title="Paste a screenshot from the clipboard"
          aria-label="Paste"
          data-testid="review-suggest-paste"
          onClick={() => void pasteClipboardImage()}
        >
          <ClipboardPaste size={16} aria-hidden />
        </button>
        {attaching ? <span className="page-sub">Attaching…</span> : null}
      </div>
      <ChatAttachmentTray
        attachments={attachments}
        summaryLabel={summaryLabel || undefined}
        collapsed={trayCollapsed}
        onToggleCollapsed={() => setTrayCollapsed((value) => !value)}
        onRemove={(id) => void removeAttachment(id)}
        onPreview={(id) => void previewAttachment(id)}
        onAttachFiles={() => void attachFiles()}
        onPasteImage={() => void pasteClipboardImage()}
        actionsExternal
      />
    </div>
  );
}

export function reviewSuggestAttachmentIds(attachments: ChatAttachmentChip[]): string[] {
  return attachments.map((item) => item.id);
}
