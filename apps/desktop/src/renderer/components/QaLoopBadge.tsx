import { CheckCheck, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getQaLoopStatus } from '@mmg/domain/workforce/qaAutoApproval';

type EvidenceLike = { kind: string; ref: string; note?: string; independent?: boolean };

const TONE_CLASS = {
  ok: 'is-ok',
  warn: 'is-warn',
  danger: 'is-danger',
  info: 'is-accent',
} as const;

/**
 * Shared QA tier / verdict badge for Workforce activity, Assignments and the Verify sheet (desktop + phone):
 * `QA verifying (round 1/2)`, `QA iterating (round 1/2)`, `QA auto-merged`, `Escalated to Owner: <reason>`.
 * Renders nothing when the task never entered the QA loop.
 */
export function QaLoopBadge({ evidence, testId }: { evidence?: readonly EvidenceLike[]; testId?: string }) {
  const status = getQaLoopStatus(evidence);
  if (!status) return null;
  const Icon = status.state === 'auto_merged'
    ? CheckCheck
    : status.state === 'escalated'
      ? ShieldAlert
      : status.state === 'iterating'
        ? RefreshCw
        : ShieldCheck;
  const title = status.detail ? `${status.label}. ${status.detail}` : status.label;
  return (
    <span
      className={`kf-badge qa-loop-badge ${TONE_CLASS[status.tone]}`}
      data-testid={testId ?? 'qa-loop-badge'}
      data-qa-state={status.state}
      title={title}
      aria-label={title}
    >
      <Icon size={12} strokeWidth={1.75} aria-hidden="true" />
      <span className="qa-loop-badge-text">{status.label}</span>
    </span>
  );
}
