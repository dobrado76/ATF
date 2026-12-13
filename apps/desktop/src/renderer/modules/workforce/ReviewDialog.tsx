import { useEffect, useState } from 'react';
import { reviewDraftConversationId } from '@mmg/domain/chatAttachments/prompt';
import { getQaEvidenceStatus } from '@mmg/domain/workforce/qaGate';
import { getQaLoopStatus } from '@mmg/domain/workforce/qaAutoApproval';
import { departmentalApproveAllowed, hasVisibleArtifactRef } from '@mmg/domain/workforce/ownerReview';
import type { OwnerReviewKind } from '@mmg/domain/workforce/ownerReview';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { QaLoopBadge } from '../../components/QaLoopBadge';
import { InlineMediaAssetGallery } from '../../components/InlineMediaAssetGallery';
import { flashStatus } from '../../state/statusBar';
import { DiffView } from './AgentWorkbench';
import type { ChatAttachmentChip } from './ChatAttachmentTray';
import { ReviewSuggestAttachments, reviewSuggestAttachmentIds } from './ReviewSuggestAttachments';

export type ReviewTask = {
  id: string;
  title: string;
  lifecycle?: string;
  engineer: string;
  /** Assignee employee id — used for review:<taskId> attachment drafts. */
  engineerEmployeeId?: string;
  branch: string;
  criteria?: string;
  evidence: Array<{ kind: string; ref: string; note?: string; independent?: boolean }>;
  /** engineering = Softeng branch Verify; departmental = Marq/Chev/… deliverable review. */
  reviewKind?: OwnerReviewKind;
  artifactRefs?: string[];
};

export function ReviewDialog({
  task,
  previewing = false,
  onClose,
  onSettled,
}: {
  task: ReviewTask;
  previewing?: boolean;
  onClose: () => void;
  onSettled?: (result: { ok: boolean; desk?: Record<string, unknown>; message?: string }) => void;
}) {
  const departmental = task.reviewKind === 'departmental';
  const [diff, setDiff] = useState<string | null>(null);
  const [diffError, setDiffError] = useState('');
  const [comment, setComment] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachmentChip[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const checks = task.evidence.filter((item) => item.kind === 'test');
  const qaStatus = getQaEvidenceStatus(task.evidence);
  const failureNote = task.evidence.find((item) => item.kind === 'error' || item.kind === 'blocker')?.note;
  const stat = task.evidence.find((item) => item.kind === 'diff')?.note;
  const isFailed = task.lifecycle === 'failed';
  const failedChecks = checks.filter((item) => !item.note?.startsWith('Passed'));
  const passing = task.lifecycle === 'awaiting_review' && checks.length > 0 && failedChecks.length === 0;
  const canRequestChanges = Boolean(comment.trim() || attachments.length);
  const dirty = Boolean(comment.trim() || attachments.length || busy);
  const artifactRefs = task.artifactRefs?.length
    ? task.artifactRefs
    : task.evidence.map((item) => item.ref).filter(Boolean);
  const deptGate = departmentalApproveAllowed({
    id: task.id,
    title: task.title,
    assignment: {
      lifecycle: task.lifecycle,
      evidence: task.evidence,
      outputRefs: task.artifactRefs,
    },
  });
  const canDeptApprove = departmental && deptGate.ok && hasVisibleArtifactRef({
    id: task.id,
    assignment: { lifecycle: task.lifecycle, evidence: task.evidence, outputRefs: task.artifactRefs },
  });

  const lockReason = departmental
    ? (!canDeptApprove
      ? 'Approve needs a visible deliverable or artifact reference. Suggest returns revision notes; Discard rejects this assignment without deleting library identity.'
      : '')
    : isFailed
      ? 'This engineering run failed before passing checks. Approve and merge is locked — type instructions below and click Request changes to continue on this branch, or click Discard to delete the temporary branch.'
      : checks.length === 0
        ? 'No verification checks were recorded on this branch. Approve and merge requires passing checks — Request changes to re-run checks, or Discard if this work is already done.'
        : failedChecks.length > 0
          ? `${failedChecks.length} check${failedChecks.length === 1 ? '' : 's'} failed. Review the results above, then Request changes or Discard.`
          : '';

  useEffect(() => {
    if (departmental) {
      setDiff('');
      setDiffError('');
      return;
    }
    let live = true;
    void window.mmg.workforce.command({ action: 'runDiff', taskId: task.id }).then((result) => {
      if (!live) return;
      if (result.ok) setDiff(result.diff ?? '');
      else setDiffError(result.message);
    });
    return () => { live = false; };
  }, [task.id, departmental]);

  const act = async (input: Record<string, unknown>, opts?: { keepOpen?: boolean }) => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await window.mmg.workforce.command(input);
      const text = result.message ?? (result.ok ? 'Saved.' : 'Action failed.');
      const pushOrStashProblem = /Push to origin failed|still in git stash|could not be restored/i.test(text);
      flashStatus(text, result.ok && !pushOrStashProblem ? 'success' : 'warning');
      setNotice({ ok: Boolean(result.ok) && !pushOrStashProblem, text });
      if (result.ok && result.desk) onSettled?.({ ok: true, desk: result.desk, message: text });
      if (result.ok && !opts?.keepOpen && !pushOrStashProblem) onClose();
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Action failed.';
      flashStatus(text, 'warning');
      setNotice({ ok: false, text });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div className="modal-dialog workforce-review" role="dialog" aria-modal="true" aria-label={`Review ${task.title}`} onClick={(event) => event.stopPropagation()}>
        <header className="workforce-review-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2>{task.title}</h2>
              <span className={`kf-badge ${
                departmental
                  ? (canDeptApprove ? 'is-ok' : 'is-warn')
                  : isFailed ? 'is-danger' : passing ? 'is-ok' : 'is-warn'
              }`}
              >
                {departmental
                  ? (canDeptApprove ? 'Ready to approve' : 'Needs artifact')
                  : isFailed ? 'Failed' : passing ? 'Ready to apply' : 'Needs checks'}
              </span>
              <QaLoopBadge evidence={task.evidence} testId="review-qa-loop-badge" />
            </div>
            <p className="page-sub">
              {task.engineer}
              {departmental
                ? <> · deliverable <code>{task.branch}</code></>
                : <> · branch <code>{task.branch}</code></>}
            </p>
          </div>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </header>
        {notice ? (
          <div className={`workforce-review-notice workforce-review-result${notice.ok ? '' : ' is-fail'}`} role="alert">
            <p>{notice.text}</p>
          </div>
        ) : null}
        {lockReason ? (
          <div className={`workforce-review-notice${isFailed ? ' is-fail' : ''}`} role="status">
            <p>{lockReason}</p>
            {failureNote ? <p className="page-sub">{failureNote}</p> : null}
          </div>
        ) : null}
        {task.criteria && task.criteria !== task.title ? (
          <details className="workforce-review-brief">
            <summary>Assignment</summary>
            <p>{task.criteria}</p>
          </details>
        ) : null}
        <InlineMediaAssetGallery
          outputRefs={task.artifactRefs}
          evidence={task.evidence}
          heading="Generated media"
          testId="review-inline-media-gallery"
        />
        {departmental ? (
          <ul className="workforce-review-checks" data-testid="departmental-artifact-refs">
            {artifactRefs.length === 0 ? (
              <li className="page-sub">No deliverable/artifact reference yet — Approve stays disabled.</li>
            ) : (
              artifactRefs.map((ref) => (
                <li key={ref} className="is-pass">
                  <strong>Artifact</strong> <code>{ref}</code>
                </li>
              ))
            )}
          </ul>
        ) : (
          <ul className="workforce-review-checks">
            {checks.length === 0 ? <li className="page-sub">No checks were recorded.</li> : null}
            {checks.map((check) => (
              <li key={check.ref} className={check.note?.startsWith('Passed') ? 'is-pass' : 'is-fail'} title={check.note}>
                <strong>{check.note?.startsWith('Passed') ? 'Passed' : 'Failed'}</strong> {check.ref}
              </li>
            ))}
            {qaStatus.state === 'passed' ? (
              <li className="is-pass" title={qaStatus.note}>
                <strong>QA passed</strong> {qaStatus.note?.replace(/^Passed\s*/i, '')}
              </li>
            ) : qaStatus.state === 'failed' ? (
              <li className="is-fail" title={qaStatus.note}>
                <strong>QA failed</strong> {qaStatus.note?.replace(/^Failed\s*/i, '')}
              </li>
            ) : qaStatus.state === 'bypassed' ? (
              <li className="page-sub" title={qaStatus.note}>
                <strong>QA bypassed</strong> {qaStatus.note?.replace(/^Bypassed:\s*/i, '')}
              </li>
            ) : null}
          </ul>
        )}
        {!departmental ? (() => {
          const qaLoop = getQaLoopStatus(task.evidence);
          if (qaLoop?.state !== 'escalated' || (!qaLoop.verifiedCriteria?.length && !qaLoop.subjectiveOrUnverifiedCriteria?.length)) {
            return null;
          }
          return (
            <div className="workforce-review-notice" data-testid="review-qa-escalation-split" role="status">
              {qaLoop.verifiedCriteria?.length ? (
                <div>
                  <strong>Verified objectively by QA</strong>
                  <ul>
                    {qaLoop.verifiedCriteria.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              ) : null}
              {qaLoop.subjectiveOrUnverifiedCriteria?.length ? (
                <div>
                  <strong>Needs Owner judgment</strong>
                  <ul>
                    {qaLoop.subjectiveOrUnverifiedCriteria.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              ) : null}
            </div>
          );
        })() : null}
        {!departmental && stat ? <pre className="workforce-review-stat">{stat}</pre> : null}
        {!departmental ? (
          <div className="workforce-review-diff">
            {diffError ? (
              <p className="page-sub">{diffError}</p>
            ) : diff === null ? (
              <p className="page-sub">Loading the changes…</p>
            ) : !diff.trim() ? (
              <p className="page-sub">No file changes were produced on this branch.</p>
            ) : (
              <DiffView patch={diff} />
            )}
          </div>
        ) : (
          <p className="page-sub" data-testid="departmental-review-semantics">
            <strong>Approve</strong> accepts this deliverable into the departmental path (assignment completes).
            {' '}<strong>Suggest</strong> returns revision notes.
            {' '}<strong>Discard</strong> rejects the assignment — it does not delete canonical library identity.
          </p>
        )}
        <label className="form-field">
          <span>{departmental ? 'Revision notes (for Suggest)' : 'Changes you want (for Request changes)'}</span>
          {task.engineerEmployeeId ? (
            <ReviewSuggestAttachments
              taskId={task.id}
              employeeId={task.engineerEmployeeId}
              disabled={busy}
              onAttachmentsChange={setAttachments}
            />
          ) : null}
          <textarea
            rows={3}
            value={comment}
            placeholder={departmental ? 'What should change? Attach screenshots above if helpful.' : 'What should the engineer change? Attach screenshots above if helpful.'}
            onChange={(event) => setComment(event.target.value)}
          />
        </label>
        <div className="workforce-review-actions">
          {departmental ? (
            <>
              <span className="workforce-tip" title={canDeptApprove ? 'Accept the deliverable into the departmental path. Does not publish externally.' : 'Needs a visible deliverable/artifact reference first.'}>
                <button
                  type="button"
                  className="btn primary"
                  data-testid="departmental-approve"
                  disabled={busy || !canDeptApprove}
                  onClick={() => void act({ action: 'approveRun', taskId: task.id })}
                >
                  Approve
                </button>
              </span>
              <span className="workforce-tip" title="Send revision notes back. The assignee continues on this assignment.">
                <button
                  type="button"
                  className="btn"
                  data-testid="departmental-suggest"
                  disabled={busy || !canRequestChanges}
                  onClick={() => {
                    const ids = reviewSuggestAttachmentIds(attachments);
                    void act({
                      action: 'requestChanges',
                      taskId: task.id,
                      comment,
                      conversationId: reviewDraftConversationId(task.id),
                      ...(ids.length ? { attachmentIds: ids } : {}),
                    });
                  }}
                >
                  Suggest
                </button>
              </span>
              <span className="workforce-tip" title="Reject this assignment. Canonical library pages and campaigns are not deleted.">
                <button
                  type="button"
                  className="btn"
                  data-testid="departmental-discard"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`Discard “${task.title}”? The assignment is rejected; library identity is not deleted.`)) return;
                    void act({ action: 'discardRun', taskId: task.id });
                  }}
                >
                  Discard
                </button>
              </span>
            </>
          ) : (
            <>
              <span className="workforce-tip" title={previewing ? 'Stop the separate preview window for this branch.' : 'Launch this branch in a separate preview window so you can test the live UI before merging.'}>
                <button
                  type="button"
                  className={previewing ? 'btn' : 'btn'}
                  disabled={busy}
                  onClick={() => void act({ action: previewing ? 'stopPreview' : 'previewBranch', taskId: task.id }, { keepOpen: true })}
                >
                  {previewing ? 'Stop preview' : 'Preview branch'}
                </button>
              </span>
              <span className="workforce-tip" title={passing ? 'Merge this branch into main, push origin/main, and delete the temporary branch. Uncommitted edits on main are set aside and restored.' : 'Available once the typecheck and tests pass.'}>
                <button type="button" className="btn primary" disabled={busy || !passing} onClick={() => void act({ action: 'approveRun', taskId: task.id })}>Approve and merge</button>
              </span>
              <span className="workforce-tip" title="Merge latest main into this branch. If that is clean, land it on main and push to origin. If there are conflicts, the engineer resolves them.">
                <button type="button" className="btn" disabled={busy} onClick={() => void act({ action: 'resolveConflict', taskId: task.id })}>Sync &amp; resolve</button>
              </span>
              <span className="workforce-tip" title="Close without merging (use only if the fix is already on main; deletes the temporary branch).">
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !passing}
                  onClick={() => void act({ action: 'approveRun', taskId: task.id, completeWithoutApply: true })}
                >
                  Mark done (skip merge)
                </button>
              </span>
              <span className="workforce-tip" title="Send your comments and any screenshots to the engineer. They continue on the same branch.">
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !canRequestChanges}
                  onClick={() => {
                    const ids = reviewSuggestAttachmentIds(attachments);
                    void act({
                      action: 'requestChanges',
                      taskId: task.id,
                      comment,
                      conversationId: reviewDraftConversationId(task.id),
                      ...(ids.length ? { attachmentIds: ids } : {}),
                    });
                  }}
                >
                  Request changes
                </button>
              </span>
              <span className="workforce-tip" title="Throws away all unmerged changes on this temporary branch. Main is untouched.">
                <button type="button" className="btn" disabled={busy} onClick={() => void act({ action: 'discardRun', taskId: task.id })}>Delete branch</button>
              </span>
            </>
          )}
        </div>
      </div>
    </ModalBackdrop>
  );
}
