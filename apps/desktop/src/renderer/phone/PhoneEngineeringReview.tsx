import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Code2, Eye, EyeOff, GitBranch, GitMerge, MessageSquarePlus, Play, Smartphone, Trash2, X } from 'lucide-react';
import { reviewDraftConversationId } from '@mmg/domain/chatAttachments/prompt';
import { getQaEvidenceStatus } from '@mmg/domain/workforce/qaGate';
import { getQaLoopStatus } from '@mmg/domain/workforce/qaAutoApproval';
import { employeeLabel, formerEmployeeLabel } from '@mmg/domain/workforce/labels';
import { ModalBackdrop, blockedDismissMessage } from '../components/ModalBackdrop';
import { QaLoopBadge } from '../components/QaLoopBadge';
import { InlineMediaAssetGallery } from '../components/InlineMediaAssetGallery';
import { DiffView } from '../modules/workforce/AgentWorkbench';
import type { ChatAttachmentChip } from '../modules/workforce/ChatAttachmentTray';
import { listOwnerBoardReviews } from '../modules/workforce/pendingEngineeringReviews';
import { ReviewSuggestAttachments, reviewSuggestAttachmentIds } from '../modules/workforce/ReviewSuggestAttachments';
import { departmentalApproveAllowed, hasVisibleArtifactRef } from '@mmg/domain/workforce/ownerReview';
import type { OwnerReviewKind } from '@mmg/domain/workforce/ownerReview';
import { flashStatus } from '../state/statusBar';
import {
  branchPreviewPhoneUrl,
  homePhoneUrl,
  isBranchPreviewPhonePath,
  phonePreviewState,
  phonePreviewStatusCopy,
  taskIdFromBranchPreviewPath,
} from './phoneBranchPreview';
import {
  phoneApproveLooksLikeAlreadySettled,
  phoneApproveLooksLikeConflict,
} from './phoneEngineeringReviewPath';

export type PhoneReviewTask = {
  id: string;
  title: string;
  lifecycle?: string;
  engineer: string;
  /** Assignee employee id — review:<taskId> attachment drafts. */
  engineerEmployeeId?: string;
  branch: string;
  /** True when desk has no live worktree but the assignment is still awaiting review. */
  orphaned?: boolean;
  /** Softeng Preview branch is running for this task (desk.engineering.previews). */
  previewing?: boolean;
  /** Worktree Vite origin known — Open on this phone can navigate. */
  previewPhoneReady?: boolean;
  criteria?: string;
  evidence: Array<{ kind: string; ref: string; note?: string; independent?: boolean }>;
  reviewKind?: OwnerReviewKind;
  artifactRefs?: string[];
};

export type PhoneDeskForReviews = {
  snapshot?: {
    employees?: Array<{ id: string; name?: string; title?: string; positionId?: string }>;
    positions?: Array<{ id: string; title?: string }>;
    tasks?: Array<{
      id: string;
      title: string;
      assignment?: {
        assigneeEmployeeId?: string;
        lifecycle?: string;
        acceptanceCriteria?: string;
        workKind?: string;
        outputRefs?: string[];
        evidence?: Array<{ kind: string; ref: string; note?: string }>;
      };
    }>;
  };
  engineering?: {
    running?: string[];
    queued?: string[];
    qaReviewing?: string[];
    branches?: Record<string, string>;
    previews?: string[];
    previewPhoneReady?: string[];
    previewPhone?: Record<string, { ready: boolean; path: string }>;
  };
};

/** Same filter as desktop WorkforcePage "Waiting for you" — Owner review board (eng + departmental). */
export function extractPendingEngineeringReviews(desk: PhoneDeskForReviews | null | undefined): PhoneReviewTask[] {
  const tasks = desk?.snapshot?.tasks ?? [];
  const branches = desk?.engineering?.branches ?? {};
  const engineering = desk?.engineering;
  const previews = new Set(desk?.engineering?.previews ?? []);
  const previewReady = new Set(desk?.engineering?.previewPhoneReady ?? []);
  const employees = desk?.snapshot?.employees ?? [];
  const positions = desk?.snapshot?.positions ?? [];

  const personName = (employeeId?: string): string => {
    if (!employeeId) return 'Engineer';
    const emp = employees.find((item) => item.id === employeeId);
    if (!emp) return formerEmployeeLabel(employeeId);
    const pos = positions.find((item) => item.id === emp.positionId);
    return employeeLabel(emp, pos?.title);
  };

  return listOwnerBoardReviews(tasks, {
    branches,
    running: engineering?.running,
    queued: engineering?.queued,
    qaReviewing: engineering?.qaReviewing,
  }).map((item) => {
    const orphaned = item.kind === 'engineering' && !branches[item.id];
    return {
      id: item.id,
      title: item.title,
      lifecycle: item.lifecycle,
      engineer: personName(item.assigneeEmployeeId),
      engineerEmployeeId: item.assigneeEmployeeId,
      branch: item.artifactLabel,
      orphaned,
      previewing: previews.has(item.id),
      previewPhoneReady: previewReady.has(item.id) || Boolean(desk?.engineering?.previewPhone?.[item.id]?.ready),
      criteria: item.criteria,
      evidence: item.evidence,
      reviewKind: item.kind,
      artifactRefs: item.artifactRefs,
    };
  });
}

export function PhoneEngineeringReviewCard({
  task,
  onDone,
  onDirtyChange,
  defaultShowDiff = false,
  /** Inbox/list chips keep framed `.phone-card`; sheet body is already the surface. */
  chrome = 'card',
}: {
  task: PhoneReviewTask;
  onDone: (nextDesk?: unknown, opts?: { keepOpen?: boolean }) => void | Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  defaultShowDiff?: boolean;
  chrome?: 'card' | 'sheet';
}) {
  const [comment, setComment] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachmentChip[]>([]);
  const [busy, setBusy] = useState<'approve' | 'markDone' | 'resolve' | 'resume' | 'suggest' | 'discard' | 'preview' | 'stopPreview' | null>(null);
  const [actionError, setActionError] = useState('');
  const errorRef = useRef<HTMLDivElement>(null);
  const [preferMarkDone, setPreferMarkDone] = useState(false);
  const [showDiff, setShowDiff] = useState(defaultShowDiff);
  const [diff, setDiff] = useState<string | null>(null);
  const [diffError, setDiffError] = useState('');
  const [localPreviewing, setLocalPreviewing] = useState(Boolean(task.previewing));
  const [localPreviewReady, setLocalPreviewReady] = useState(Boolean(task.previewPhoneReady));
  const canSuggest = Boolean(comment.trim() || attachments.length);

  useEffect(() => {
    setLocalPreviewing(Boolean(task.previewing));
    setLocalPreviewReady(Boolean(task.previewPhoneReady));
  }, [task.previewing, task.previewPhoneReady, task.id]);

  // While Launching…, poll home desk until the phone mount is ready (or preview stopped).
  useEffect(() => {
    if (!localPreviewing || localPreviewReady || task.orphaned) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await window.mmg?.workforce?.snapshot?.() as { ok?: boolean; desk?: PhoneDeskForReviews } | null;
        if (cancelled || !res?.ok || !res.desk) return;
        const running = (res.desk.engineering?.previews ?? []).includes(task.id);
        if (!running) {
          setLocalPreviewing(false);
          setLocalPreviewReady(false);
          return;
        }
        const ready = (res.desk.engineering?.previewPhoneReady ?? []).includes(task.id)
          || Boolean(res.desk.engineering?.previewPhone?.[task.id]?.ready);
        if (ready) setLocalPreviewReady(true);
      } catch {
        /* ignore transient poll errors */
      }
    };
    const timer = window.setInterval(() => void poll(), 2000);
    void poll();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [localPreviewing, localPreviewReady, task.orphaned, task.id]);

  const departmental = task.reviewKind === 'departmental';
  const checks = task.evidence.filter((item) => item.kind === 'test');
  const failureNote = task.evidence.find((item) => item.kind === 'error' || item.kind === 'blocker')?.note;
  const stat = task.evidence.find((item) => item.kind === 'diff')?.note;
  const isFailed = task.lifecycle === 'failed';
  const failedChecks = checks.filter((item) => !item.note?.startsWith('Passed'));
  const passing = task.lifecycle === 'awaiting_review' && checks.length > 0 && failedChecks.length === 0;
  const previewState = phonePreviewState({
    orphaned: task.orphaned,
    previewing: localPreviewing,
    previewPhoneReady: localPreviewReady,
  });
  const previewCopy = phonePreviewStatusCopy(previewState, task.orphaned);
  const onPreviewMount = typeof window !== 'undefined'
    && isBranchPreviewPhonePath(window.location.pathname)
    && taskIdFromBranchPreviewPath(window.location.pathname) === task.id;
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
      ? 'Approve needs a visible deliverable or artifact reference. Suggest returns revision notes; Discard rejects without deleting library identity.'
      : '')
    : isFailed
      ? 'Run failed before passing checks. Suggest changes to continue on this branch, or Discard.'
      : checks.length === 0
        ? 'No verification checks recorded. Suggest changes to re-run checks, or Discard.'
        : failedChecks.length > 0
          ? `${failedChecks.length} check${failedChecks.length === 1 ? '' : 's'} failed. Suggest changes or Discard.`
          : '';

  useEffect(() => {
    onDirtyChange?.(Boolean(comment.trim() || attachments.length) || busy !== null);
  }, [comment, attachments.length, busy, onDirtyChange]);

  useEffect(() => {
    if (actionError) errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [actionError]);

  useEffect(() => {
    if (departmental || !showDiff || diff !== null || diffError) return;
    let live = true;
    void window.mmg?.workforce?.command({ action: 'runDiff', taskId: task.id })
      .then((res) => {
        if (!live) return;
        const typed = res as { ok?: boolean; diff?: string; message?: string };
        if (typed?.ok) setDiff(typed.diff ?? '');
        else setDiffError(typed?.message || 'Could not load diff.');
      })
      .catch((err) => {
        if (!live) return;
        setDiffError(err instanceof Error ? err.message : 'Could not load diff.');
      });
    return () => { live = false; };
  }, [showDiff, diff, diffError, task.id]);

  const runCommand = async (payload: Record<string, unknown>) => (
    await window.mmg.workforce.command(payload) as { ok?: boolean; desk?: unknown; message?: string }
  );

  const navigateHomePhone = () => {
    const target = homePhoneUrl(window.location.origin);
    if (target) window.location.assign(target);
  };

  const openPreviewOnPhone = () => {
    const target = branchPreviewPhoneUrl(window.location.origin, task.id);
    if (!target) {
      flashStatus('Could not build the preview phone URL.', 'warning');
      return;
    }
    flashStatus('Opening branch UI on this phone…', 'success');
    window.location.assign(target);
  };

  const act = async (
    kind: 'approve' | 'markDone' | 'resolve' | 'resume' | 'suggest' | 'discard' | 'preview' | 'stopPreview',
    payload: Record<string, unknown>,
    opts?: { keepOpen?: boolean },
  ) => {
    setBusy(kind);
    setActionError('');
    try {
      const res = await runCommand(payload) as {
        ok?: boolean;
        desk?: unknown;
        message?: string;
        phoneReady?: boolean;
        phonePath?: string;
      };
      const message = res?.message
        || (kind === 'approve' ? 'Approved and merged.'
          : kind === 'markDone' ? 'Marked completed.'
            : kind === 'resolve' ? 'Synced with main — engineer is resolving conflicts.'
              : kind === 'resume' ? 'Resumed on existing branch.'
                : kind === 'suggest' ? 'Sent back for revision on the same branch.'
                  : kind === 'preview' ? 'Launching preview…'
                    : kind === 'stopPreview' ? 'Stopped preview.'
                      : 'Branch deleted.');

      if (res?.ok) {
        if (kind === 'preview') {
          setLocalPreviewing(true);
          setLocalPreviewReady(Boolean(res.phoneReady));
          flashStatus(message, 'success');
          await onDone(res.desk, { keepOpen: true });
          return;
        }
        if (kind === 'stopPreview') {
          setLocalPreviewing(false);
          setLocalPreviewReady(false);
          flashStatus(message, 'success');
          await onDone(res.desk, { keepOpen: true });
          if (onPreviewMount || isBranchPreviewPhonePath(window.location.pathname)) {
            navigateHomePhone();
          }
          return;
        }
        if (kind === 'suggest' && attachments.length) {
          flashStatus(
            `Suggestion sent with ${attachments.length} image${attachments.length === 1 ? '' : 's'} — revision queued on the same branch.`,
            'success',
          );
        } else {
          flashStatus(message, 'success');
        }
        setComment('');
        setAttachments([]);
        setPreferMarkDone(false);
        await onDone(res.desk, opts);
        return;
      }
      const failure = message || 'Action failed.';
      // Already merged / completed elsewhere — dismiss instead of leaving a red Approve error.
      if (kind === 'approve' && phoneApproveLooksLikeAlreadySettled(failure)) {
        flashStatus('Already settled — this run is no longer waiting for review.', 'success');
        setComment('');
        setPreferMarkDone(false);
        await onDone(res?.desk);
        return;
      }
      // Never silently fall back from Approve to completeWithoutApply — that would delete
      // the engineer branch without merging. Keep the review open and show the exact error.
      flashStatus(failure, 'warning', 12_000);
      setActionError(failure);
      if (kind === 'approve' && phoneApproveLooksLikeConflict(failure)) setPreferMarkDone(true);
    } catch (err) {
      const failure = err instanceof Error ? err.message : 'Action failed.';
      if (kind === 'approve' && phoneApproveLooksLikeAlreadySettled(failure)) {
        flashStatus('Already settled — this run is no longer waiting for review.', 'success');
        setComment('');
        setPreferMarkDone(false);
        await onDone();
        return;
      }
      flashStatus(failure, 'warning', 12_000);
      setActionError(failure);
      if (kind === 'approve' && phoneApproveLooksLikeConflict(failure)) setPreferMarkDone(true);
    } finally {
      setBusy(null);
    }
  };

  const rootClass = chrome === 'sheet'
    ? 'phone-review-card phone-review-card--sheet'
    : 'phone-card phone-review-card';

  return (
    <div className={rootClass} data-testid={`phone-review-${task.id}`}>
      {actionError ? (
        <div ref={errorRef} className="phone-review-notice is-fail" role="alert">
          <p>{actionError}</p>
          {preferMarkDone ? (
            <p className="phone-muted">
              Tap <strong>Sync &amp; resolve</strong> to land a clean branch on main and push it, or to send real conflicts to the engineer. Use <strong>Mark done (skip merge)</strong> only if the fix is already on <code>main</code>.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="phone-item-head">
        <strong className="phone-item-title">{task.title}</strong>
        <span className={`kf-badge ${isFailed ? 'is-danger' : passing ? 'is-ok' : 'is-warn'}`}>
          {isFailed ? 'Failed' : passing ? 'Ready' : 'Needs checks'}
        </span>
      </div>
      <QaLoopBadge evidence={task.evidence} testId="phone-review-qa-badge" />
      <div className="phone-tap-row-meta phone-review-meta">
        <span>{task.engineer}</span>
        <span>·</span>
        <span className="phone-review-branch">
          <GitBranch size={11} aria-hidden="true" />
          {task.branch}
        </span>
      </div>

      {lockReason ? (
        <div className={`phone-review-notice${isFailed ? ' is-fail' : ''}`} role="status">
          <p>{lockReason}</p>
          {failureNote ? <p className="phone-muted">{failureNote}</p> : null}
        </div>
      ) : passing ? (
        <div className="phone-review-note" role="status">
          <p>
            {task.orphaned
              ? 'The temporary branch is already gone. Tap Mark done to close this review and unblock the engineer. No Preview — worktree is gone.'
              : <>
                  Verify the Softeng UI on phone via <strong>Preview branch</strong> → <strong>Open on this phone</strong> before <strong>Approve &amp; merge</strong>. Approve merges into <code>main</code>, pushes <code>origin/main</code>, and deletes this temporary branch. Uncommitted edits on main are set aside and restored.
                </>}
          </p>
        </div>
      ) : null}

      <div className="phone-review-note phone-review-preview-status" role="status" data-testid="phone-preview-status">
        <p>{previewCopy}</p>
      </div>

      {task.criteria && task.criteria !== task.title ? (
        <details className="phone-review-details">
          <summary>Assignment</summary>
          <p>{task.criteria}</p>
        </details>
      ) : null}

      {checks.length > 0 || getQaEvidenceStatus(task.evidence).state !== 'none' ? (
        <ul className="phone-review-checks">
          {checks.map((check) => {
            const ok = Boolean(check.note?.startsWith('Passed'));
            return (
              <li key={check.ref} className={ok ? 'is-pass' : 'is-fail'}>
                <strong>{ok ? 'Passed' : 'Failed'}</strong>
                <span>{check.ref}</span>
              </li>
            );
          })}
          {(() => {
            const qa = getQaEvidenceStatus(task.evidence);
            if (qa.state === 'passed') {
              return (
                <li className="is-pass">
                  <strong>QA passed</strong>
                  <span>{qa.note?.replace(/^Passed\s*/i, '')}</span>
                </li>
              );
            }
            if (qa.state === 'failed') {
              return (
                <li className="is-fail">
                  <strong>QA failed</strong>
                  <span>{qa.note?.replace(/^Failed\s*/i, '')}</span>
                </li>
              );
            }
            if (qa.state === 'bypassed') {
              return (
                <li>
                  <strong>QA bypassed</strong>
                  <span>{qa.note?.replace(/^Bypassed:\s*/i, '')}</span>
                </li>
              );
            }
            return null;
          })()}
        </ul>
      ) : null}

      {(() => {
        const qaLoop = getQaLoopStatus(task.evidence);
        if (qaLoop?.state !== 'escalated' || (!qaLoop.verifiedCriteria?.length && !qaLoop.subjectiveOrUnverifiedCriteria?.length)) {
          return null;
        }
        return (
          <div className="phone-review-criteria" data-testid="phone-qa-escalation-split" role="status">
            {qaLoop.verifiedCriteria?.length ? (
              <div className="phone-review-criteria-block">
                <strong className="phone-review-criteria-head">Verified objectively by QA</strong>
                <ul className="phone-review-checks">
                  {qaLoop.verifiedCriteria.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            ) : null}
            {qaLoop.subjectiveOrUnverifiedCriteria?.length ? (
              <div className="phone-review-criteria-block">
                <strong className="phone-review-criteria-head">Needs Owner judgment</strong>
                <ul className="phone-review-checks">
                  {qaLoop.subjectiveOrUnverifiedCriteria.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            ) : null}
          </div>
        );
      })()}

      <InlineMediaAssetGallery
        outputRefs={task.artifactRefs}
        evidence={task.evidence}
        heading="Generated media"
        testId="phone-review-inline-media-gallery"
      />

      {departmental ? (
        <ul className="phone-review-checks" data-testid="phone-departmental-artifacts">
          {(task.artifactRefs ?? []).length === 0 ? (
            <li className="phone-muted">No deliverable/artifact reference yet — Approve stays disabled.</li>
          ) : (
            (task.artifactRefs ?? []).map((ref) => (
              <li key={ref}><strong>Artifact</strong> <code>{ref}</code></li>
            ))
          )}
        </ul>
      ) : null}

      {!departmental && stat ? <pre className="phone-review-stat">{stat}</pre> : null}

      {!departmental ? (
        <>
          <button
            type="button"
            className="phone-review-diff-toggle"
            onClick={() => setShowDiff((prev) => !prev)}
          >
            {showDiff ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Code2 size={14} />
            <span>{showDiff ? 'Hide diff' : 'View diff'}</span>
          </button>

          {showDiff ? (
            <div className="phone-review-diff-wrap">
              {diffError ? (
                <p className="phone-muted">{diffError}</p>
              ) : diff === null ? (
                <p className="phone-muted">Loading changes…</p>
              ) : !diff.trim() ? (
                <p className="phone-muted">No file changes were produced on this branch.</p>
              ) : (
                <DiffView patch={diff} />
              )}
            </div>
          ) : null}
        </>
      ) : (
        <p className="phone-muted" data-testid="phone-departmental-semantics">
          Approve accepts the deliverable into the departmental path. Suggest returns revision notes. Discard rejects without deleting library identity.
        </p>
      )}

      <label className="phone-review-suggest-field">
        <span className="phone-muted">{departmental ? 'Suggest changes (revision notes)' : 'Suggest changes (continues on same branch)'}</span>
        {task.engineerEmployeeId ? (
          <ReviewSuggestAttachments
            taskId={task.id}
            employeeId={task.engineerEmployeeId}
            phoneMode
            disabled={busy !== null}
            onAttachmentsChange={setAttachments}
          />
        ) : null}
        <textarea
          className="phone-input phone-review-textarea"
          rows={2}
          value={comment}
          placeholder={departmental ? 'What should change? Attach or paste screenshots above.' : 'What should the engineer change? Attach or paste screenshots above.'}
          onChange={(e) => setComment(e.target.value)}
        />
      </label>

      <div className="phone-review-actions">
        {departmental ? (
          <>
            <button
              type="button"
              className="btn primary"
              disabled={busy !== null || !canDeptApprove}
              title={canDeptApprove ? 'Accept deliverable into the departmental path. Does not publish externally.' : 'Needs a visible deliverable/artifact reference first.'}
              data-testid="phone-departmental-approve"
              onClick={() => void act('approve', { action: 'approveRun', taskId: task.id })}
            >
              <Check size={14} /> {busy === 'approve' ? 'Approving…' : 'Approve'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy !== null || !canSuggest}
              title="Send revision notes back to the assignee."
              data-testid="phone-review-suggest"
              onClick={() => {
                const ids = reviewSuggestAttachmentIds(attachments);
                void act('suggest', {
                  action: 'requestChanges',
                  taskId: task.id,
                  comment: comment.trim(),
                  conversationId: reviewDraftConversationId(task.id),
                  ...(ids.length ? { attachmentIds: ids } : {}),
                });
              }}
            >
              <MessageSquarePlus size={14} /> {busy === 'suggest' ? 'Sending…' : 'Suggest'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy !== null}
              title="Reject this assignment. Canonical library identity is not deleted."
              data-testid="phone-departmental-discard"
              onClick={() => {
                if (!window.confirm(`Discard “${task.title}”? The assignment is rejected; library identity is not deleted.`)) return;
                void act('discard', { action: 'discardRun', taskId: task.id });
              }}
            >
              <Trash2 size={14} /> {busy === 'discard' ? 'Discarding…' : 'Discard'}
            </button>
          </>
        ) : (
          <>
            {!task.orphaned ? (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={busy !== null}
                  title={localPreviewing
                    ? 'Stop the branch preview (desktop window and phone mount).'
                    : 'Launch this branch’s UI (desktop preview window + phone-reachable mount).'}
                  data-testid="phone-preview-toggle"
                  onClick={() => void act(
                    localPreviewing ? 'stopPreview' : 'preview',
                    { action: localPreviewing ? 'stopPreview' : 'previewBranch', taskId: task.id },
                    { keepOpen: true },
                  )}
                >
                  {localPreviewing
                    ? <><EyeOff size={14} /> {busy === 'stopPreview' ? 'Stopping…' : 'Stop preview'}</>
                    : <><Eye size={14} /> {busy === 'preview' ? 'Launching…' : 'Preview branch'}</>}
                </button>
                {previewState === 'ready' && !onPreviewMount ? (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busy !== null}
                    title="Switch this phone / WebView to the branch UI (not main)."
                    data-testid="phone-preview-open"
                    onClick={openPreviewOnPhone}
                  >
                    <Smartphone size={14} /> Open on this phone
                  </button>
                ) : null}
                {onPreviewMount ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy !== null}
                    title="Return to normal home /#/phone without stopping the desktop preview."
                    data-testid="phone-preview-back-home"
                    onClick={navigateHomePhone}
                  >
                    <Smartphone size={14} /> Back to home phone
                  </button>
                ) : null}
              </>
            ) : null}
            {task.orphaned ? null : (
              <button
                type="button"
                className="btn"
                disabled={busy !== null}
                title="Merge latest main into this branch. If that is clean, land it on main and push to origin. Conflicts go to the engineer."
                onClick={() => void act('resolve', { action: 'resolveConflict', taskId: task.id })}
              >
                <GitMerge size={14} /> {busy === 'resolve' ? 'Syncing…' : 'Sync & resolve'}
              </button>
            )}
            {isFailed || task.lifecycle === 'paused' || task.lifecycle === 'revision_required' ? (
              <button
                type="button"
                className="btn primary"
                disabled={busy !== null}
                title="Resume this interrupted or failed run on its existing branch."
                onClick={() => void act('resume', { action: 'dispatch', taskId: task.id })}
              >
                <Play size={14} /> {busy === 'resume' ? 'Resuming…' : 'Resume'}
              </button>
            ) : null}
            {!task.orphaned ? (
              <button
                type="button"
                className={`btn${preferMarkDone || isFailed || task.lifecycle === 'paused' || task.lifecycle === 'revision_required' ? '' : ' primary'}`}
                disabled={busy !== null || !passing}
                title={passing
                  ? 'Merge the engineer branch into main, push origin/main, then delete the temporary branch.'
                  : 'Requires passing checks.'}
                onClick={() => void act('approve', { action: 'approveRun', taskId: task.id })}
              >
                <Check size={14} /> {busy === 'approve' ? 'Merging…' : 'Approve & merge'}
              </button>
            ) : null}
            <button
              type="button"
              className={`btn${task.orphaned ? ' primary' : ''}`}
              disabled={busy !== null || !passing}
              title="Close this review without merging (use only if the fix is already on main; deletes the temporary branch)."
              onClick={() => void act('markDone', { action: 'approveRun', taskId: task.id, completeWithoutApply: true })}
            >
              <Check size={14} /> {busy === 'markDone' ? 'Closing…' : 'Mark done (skip merge)'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy !== null || !canSuggest}
              title="Send your suggestion and any screenshots to the engineer on this branch."
              data-testid="phone-review-suggest"
              onClick={() => {
                const ids = reviewSuggestAttachmentIds(attachments);
                void act('suggest', {
                  action: 'requestChanges',
                  taskId: task.id,
                  comment: comment.trim(),
                  conversationId: reviewDraftConversationId(task.id),
                  ...(ids.length ? { attachmentIds: ids } : {}),
                });
              }}
            >
              <MessageSquarePlus size={14} /> {busy === 'suggest' ? 'Sending…' : 'Suggest'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy !== null}
              title="Throws away all unmerged changes on this temporary branch. Main is untouched."
              onClick={() => {
                if (!window.confirm(`Delete branch “${task.branch}” and throw away its unmerged changes? Main is untouched.`)) return;
                void act('discard', { action: 'discardRun', taskId: task.id });
              }}
            >
              <Trash2 size={14} /> {busy === 'discard' ? 'Deleting…' : 'Delete branch'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function PhoneReviewSheet({
  task,
  onClose,
  onDone,
}: {
  task: PhoneReviewTask;
  onClose: () => void;
  onDone: (nextDesk?: unknown, opts?: { keepOpen?: boolean }) => void | Promise<void>;
}) {
  const [dirty, setDirty] = useState(false);

  return (
    <ModalBackdrop
      className="modal-backdrop phone-review-sheet-backdrop"
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      ignoreDismissMs={450}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog phone-review-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`Verify ${task.title}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="phone-review-sheet-head">
          <strong>Verify run</strong>
          <button type="button" className="kf-icon-btn" title="Close" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="phone-review-sheet-body">
          <PhoneEngineeringReviewCard
            task={task}
            chrome="sheet"
            onDirtyChange={setDirty}
            onDone={async (nextDesk, opts) => {
              // Parent adopts desk and closes unless Preview / Stop asked to keep the sheet open.
              await onDone(nextDesk, opts);
            }}
          />
        </div>
      </div>
    </ModalBackdrop>
  );
}
