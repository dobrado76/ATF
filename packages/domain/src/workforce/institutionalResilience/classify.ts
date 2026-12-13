import type { FailureDomain, RetryClass } from './types.js';

/**
 * Distinguish operations that are safe to retry from those needing reconciliation or human review.
 * Prevents duplicate consequential execution after restart.
 */
export function classifyFailure(domain: FailureDomain): {
  retryClass: RetryClass;
  restartInsufficient: boolean;
  diagnostics: string[];
  recoveryActions: string[];
} {
  switch (domain) {
    case 'renderer_crash':
      return {
        retryClass: 'idempotent_resume',
        restartInsufficient: false,
        diagnostics: ['Renderer exited; main process and library files may be intact.'],
        recoveryActions: ['Reload UI', 'Re-list Work Specs', 'Do not re-submit consequential steps'],
      };
    case 'main_process_crash':
      return {
        retryClass: 'idempotent_resume',
        restartInsufficient: false,
        diagnostics: ['Main process stopped; durable Work Specs and leases must be recovered on next boot.'],
        recoveryActions: ['Supervisor or OS restart', 'recoverWork on open specs', 'Release expired leases'],
      };
    case 'supervisor_crash':
      return {
        retryClass: 'reconcile_required',
        restartInsufficient: true,
        diagnostics: ['Supervisor ownership lost; development restart path unavailable until supervisor returns.'],
        recoveryActions: ['Restart npm run supervisor', 'Verify .mmg/supervisor.json', 'Do not assume deploy finished'],
      };
    case 'database_failure':
      return {
        retryClass: 'human_review_required',
        restartInsufficient: true,
        diagnostics: ['Canonical store unavailable or inconsistent. Restart does not repair corruption.'],
        recoveryActions: ['Enter safe mode', 'Restore from backup', 'Rebuild indexes from authoritative data'],
      };
    case 'network_disconnection':
      return {
        retryClass: 'safe_retry',
        restartInsufficient: false,
        diagnostics: ['Network path failed; local authoritative state should remain.'],
        recoveryActions: ['Retry when online', 'Keep work state', 'Queue remote sync'],
      };
    case 'provider_outage':
      return {
        retryClass: 'reconcile_required',
        restartInsufficient: false,
        diagnostics: ['AI provider unavailable; preserve work and check authorised fallbacks only.'],
        recoveryActions: ['Classify outage', 'Check eligible fallback runtimes', 'Resume within policy', 'Report capability change'],
      };
    case 'model_timeout':
      return {
        retryClass: 'safe_retry',
        restartInsufficient: false,
        diagnostics: ['Model call timed out; step evidence may be incomplete.'],
        recoveryActions: ['Bounded retry', 'Record attempt', 'Escalate per MIR policy if repeats'],
      };
    case 'tool_failure':
      return {
        retryClass: 'reconcile_required',
        restartInsufficient: false,
        diagnostics: ['Tool returned error; side effects may be partial.'],
        recoveryActions: ['Inspect tool output', 'Retry only if idempotent', 'Otherwise human review'],
      };
    case 'agent_session_loss':
      return {
        retryClass: 'idempotent_resume',
        restartInsufficient: false,
        diagnostics: ['Session memory lost; Work Spec + resumeBrief carry durable context.'],
        recoveryActions: ['Resume from specification', 'Use resumeBrief', 'Do not invent missing conversation'],
      };
    case 'interrupted_assignment':
      return {
        retryClass: 'idempotent_resume',
        restartInsufficient: false,
        diagnostics: ['Assignment interrupted; board link (workSpecId, workStepId) is idempotent.'],
        recoveryActions: ['recoverWork', 'Re-materialize assignment once', 'Prevent duplicate tasks'],
      };
    case 'incomplete_filesystem_operation':
      return {
        retryClass: 'reconcile_required',
        restartInsufficient: true,
        diagnostics: ['Partial write detected; prefer atomic temp→replace recovery.'],
        recoveryActions: ['Discard incomplete temp', 'Restore last good revision', 'Never leave half-written canonical'],
      };
    case 'corrupted_retrieval_index':
      return {
        retryClass: 'safe_retry',
        restartInsufficient: true,
        diagnostics: ['Disposable index corrupt; authoritative seeds/library remain.'],
        recoveryActions: ['Rebuild entity index', 'Rebuild Context Seed indexes', 'Do not treat cache as sole knowledge'],
      };
    case 'invalid_software_update':
      return {
        retryClass: 'human_review_required',
        restartInsufficient: true,
        diagnostics: ['Update failed health checks; organisation must not stay irrecoverably broken.'],
        recoveryActions: ['Enter recovery mode', 'Roll back via supervisor/package', 'Restore captured state'],
      };
    case 'broken_dependency':
      return {
        retryClass: 'human_review_required',
        restartInsufficient: true,
        diagnostics: ['Required dependency missing or incompatible.'],
        recoveryActions: ['Report capability change', 'Block deploy', 'Repair from known-good lockfile/backup'],
      };
    case 'interrupted_deployment':
      return {
        retryClass: 'reconcile_required',
        restartInsufficient: true,
        diagnostics: ['Deployment mid-flight; gates may be incomplete.'],
        recoveryActions: ['Inspect deployment plan gates', 'Health check', 'Rollback or recovery mode'],
      };
    default:
      return {
        retryClass: 'human_review_required',
        restartInsufficient: true,
        diagnostics: ['Unknown failure domain.'],
        recoveryActions: ['Human review'],
      };
  }
}

export function isConsequentialDuplicateRisk(retryClass: RetryClass): boolean {
  return retryClass === 'reconcile_required' || retryClass === 'human_review_required' || retryClass === 'do_not_retry';
}
