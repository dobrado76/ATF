/**
 * Single source of truth for Owner review board listing and departmental Approve gates.
 * Softeng Status / Waiting for you / Phone Verify / pendingReviews must share these predicates.
 */

export type OwnerReviewEvidence = {
  kind?: string;
  ref?: string;
  note?: string;
  independent?: boolean;
};

export type OwnerReviewAssignment = {
  lifecycle?: string;
  workKind?: string;
  outputRefs?: readonly string[];
  evidence?: readonly OwnerReviewEvidence[];
  assigneeEmployeeId?: string;
  acceptanceCriteria?: string;
};

export type OwnerReviewTask = {
  id: string;
  title?: string;
  status?: string;
  assignment?: OwnerReviewAssignment;
};

export type OwnerReviewExclusion = {
  running?: readonly string[];
  queued?: readonly string[];
  qaReviewing?: readonly string[];
};

export type OwnerReviewContext = OwnerReviewExclusion & {
  /** Live engineering worktree branches keyed by task id. */
  branches?: Record<string, string | undefined | null>;
};

export type OwnerReviewKind = 'engineering' | 'departmental';

export type OwnerReviewListItem = {
  task: OwnerReviewTask;
  kind: OwnerReviewKind;
  /** Display branch or primary artifact ref. */
  artifactLabel: string;
  artifactRefs: string[];
};

function trimRef(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return /^media\\/i.test(trimmed) ? trimmed.replaceAll('\\', '/') : trimmed;
}

/** True when a ref identifies a generated or library media asset (`media/...`, `MASSET_*`, `MMA_*`, `media-asset:*`). */
export function isGeneratedMediaArtifactRef(ref: string): boolean {
  const normalized = trimRef(ref);
  if (!normalized) return false;
  return (
    /^media\//i.test(normalized)
    || /^MASSET_[A-Za-z0-9_-]+$/i.test(normalized)
    || /^MMA_[A-Za-z0-9_-]+$/i.test(normalized)
    || /^media-asset:.+/i.test(normalized)
  );
}

/** True when task must stay out of Owner Verify (Softeng run, queue, or live QA). */
export function isExcludedFromOwnerReview(
  taskId: string,
  exclusion: OwnerReviewExclusion | null | undefined,
): boolean {
  const running = exclusion?.running ?? [];
  const queued = exclusion?.queued ?? [];
  const qaReviewing = exclusion?.qaReviewing ?? [];
  return running.includes(taskId) || queued.includes(taskId) || qaReviewing.includes(taskId);
}

/** Visible deliverable / artifact refs (outputRefs + evidence.ref). */
export function visibleArtifactRefs(task: OwnerReviewTask): string[] {
  const concrete: string[] = [];
  const synthetic: string[] = [];
  const push = (raw: unknown) => {
    const trimmed = trimRef(raw);
    if (!trimmed) return;
    if (/^assignment-result:/i.test(trimmed)) synthetic.push(trimmed);
    else concrete.push(trimmed);
  };
  for (const ref of task.assignment?.outputRefs ?? []) push(ref);
  for (const item of task.assignment?.evidence ?? []) push(item.ref);
  return [...new Set([...concrete, ...synthetic])];
}

export function hasVisibleArtifactRef(task: OwnerReviewTask): boolean {
  return visibleArtifactRefs(task).length > 0;
}

function looksLikeEngineeringBranchRef(ref: string): boolean {
  return /^wf\//i.test(ref) || /^refs\//i.test(ref) || /worktree/i.test(ref);
}

/**
 * Engineering Owner review: software branch Verify (live worktree or orphaned with branch/diff evidence).
 * Includes `failed` so Request changes / Discard stay available.
 */
export function isEngineeringOwnerReview(
  task: OwnerReviewTask,
  branches: Record<string, string | undefined | null> | null | undefined,
): boolean {
  const life = task.assignment?.lifecycle ?? '';
  if (life !== 'awaiting_review' && life !== 'failed') return false;
  if (branches?.[task.id]) return true;
  const workKind = task.assignment?.workKind ?? '';
  if (workKind === 'software') return true;
  const hasDiff = (task.assignment?.evidence ?? []).some((item) => item.kind === 'diff' && trimRef(item.ref));
  if (hasDiff) return true;
  return (task.assignment?.outputRefs ?? []).some((ref) => looksLikeEngineeringBranchRef(trimRef(ref)));
}

/**
 * Non-dev departmental review: awaiting_review without an engineering branch Verify path
 * (Marq, Chev, Quill, Knorator, …).
 */
export function isDepartmentalOwnerReview(
  task: OwnerReviewTask,
  branches: Record<string, string | undefined | null> | null | undefined,
): boolean {
  if (task.assignment?.lifecycle !== 'awaiting_review') return false;
  if (isEngineeringOwnerReview(task, branches)) return false;
  return true;
}

export function ownerReviewKind(
  task: OwnerReviewTask,
  branches: Record<string, string | undefined | null> | null | undefined,
): OwnerReviewKind | null {
  if (isEngineeringOwnerReview(task, branches)) return 'engineering';
  if (isDepartmentalOwnerReview(task, branches)) return 'departmental';
  return null;
}

function artifactLabelFor(
  task: OwnerReviewTask,
  kind: OwnerReviewKind,
  branches: Record<string, string | undefined | null> | null | undefined,
  refs: string[],
): string {
  if (kind === 'engineering') {
    const branch = trimRef(branches?.[task.id]);
    if (branch) return branch;
    const branchish = refs.find((ref) => looksLikeEngineeringBranchRef(ref));
    if (branchish) return branchish;
    return refs[0] || '(branch cleared)';
  }
  return refs[0] || '(no artifact yet)';
}

/**
 * Tasks that MUST appear on the Owner review board (Waiting for you / Phone Verify).
 * Softeng may claim “Waiting for your review” only when the open task is in this list.
 */
export function listOwnerReviewTasks(
  tasks: readonly OwnerReviewTask[],
  ctx: OwnerReviewContext | null | undefined,
): OwnerReviewListItem[] {
  const branches = ctx?.branches ?? {};
  const out: OwnerReviewListItem[] = [];
  for (const task of tasks) {
    if (isExcludedFromOwnerReview(task.id, ctx)) continue;
    const kind = ownerReviewKind(task, branches);
    if (!kind) continue;
    const artifactRefs = visibleArtifactRefs(task);
    out.push({
      task,
      kind,
      artifactLabel: artifactLabelFor(task, kind, branches, artifactRefs),
      artifactRefs,
    });
  }
  return out;
}

export function listOwnerReviewTaskIds(
  tasks: readonly OwnerReviewTask[],
  ctx: OwnerReviewContext | null | undefined,
): string[] {
  return listOwnerReviewTasks(tasks, ctx).map((item) => item.task.id);
}

/** Softeng / assignee Status may claim Owner review only for listed tasks. */
export function canClaimOwnerReviewPresence(
  taskId: string,
  listedIds: ReadonlySet<string> | readonly string[],
): boolean {
  return [...listedIds].includes(taskId);
}

export function ownerReviewPresenceNote(taskTitle: string): string {
  return `Waiting for your review on “${taskTitle}”.`;
}

/**
 * Departmental Approve requires a visible deliverable/artifact ref.
 * Does not invent publish/HITL gates — only assignment acceptance.
 */
export function departmentalApproveAllowed(task: OwnerReviewTask): { ok: true; refs: string[] } | { ok: false; message: string } {
  if (task.assignment?.lifecycle !== 'awaiting_review') {
    return { ok: false, message: 'Only work awaiting review can be approved.' };
  }
  const refs = visibleArtifactRefs(task);
  if (!refs.length) {
    return {
      ok: false,
      message: 'Approve needs a visible deliverable or artifact reference first.',
    };
  }
  return { ok: true, refs };
}
