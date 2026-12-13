/**
 * G6 — Standards compliance service.
 * Determines which Package 04 standards apply to a task and how they are checked.
 * Does not invent a second CI system — returns actionable applicability results.
 */

import {
  IMPLEMENTATION_STANDARDS,
  type ImplementationStandard,
} from './packs/implementationStandards.js';

export type ComplianceCheckKind = ImplementationStandard['complianceMethod'];
export type StandardSeverity = ImplementationStandard['severity'];

export type ApplicableStandard = {
  standardId: string;
  title: string;
  family: string;
  severity: StandardSeverity;
  precedence: number;
  complianceMethod: ComplianceCheckKind;
  evidenceRequired: string[];
  exceptions: string;
  applicable: true;
  reason: string;
};

export type SkippedStandard = {
  standardId: string;
  title: string;
  applicable: false;
  reason: 'language_mismatch' | 'repository_mismatch' | 'not_applicable' | 'approved_exception';
  detail: string;
};

export type ComplianceConflict = {
  higherId: string;
  lowerId: string;
  message: string;
};

export type CompliancePlan = {
  taskId?: string;
  applied: ApplicableStandard[];
  skipped: SkippedStandard[];
  automated: string[];
  agentReview: string[];
  humanReview: string[];
  conflicts: ComplianceConflict[];
  /** Security / precedence-1 items that cannot be waived by task requirements. */
  nonWaivable: string[];
};

export type ComplianceContext = {
  taskId?: string;
  languages?: string[];
  repositoryId?: string;
  /** Approved exception standard ids (human-authorised). */
  approvedExceptionIds?: string[];
  /** Task claims that try to waive standards — never override precedence 1 security. */
  requestedWaivers?: string[];
  families?: string[];
  workKind?: string;
};

function languageMatches(standard: ImplementationStandard, languages: readonly string[] | undefined): boolean {
  if (standard.languages.includes('agnostic')) return true;
  if (!languages || languages.length === 0) return true;
  const set = new Set(languages.map((l) => l.toLowerCase()));
  return standard.languages.some((l) => set.has(l.toLowerCase()));
}

function repositoryMatches(standard: ImplementationStandard, repositoryId: string | undefined): boolean {
  if (!standard.repositories.length) return true;
  if (!repositoryId) return true;
  return standard.repositories.some((r) => r === '*' || r === repositoryId || repositoryId.includes(r));
}

/**
 * Build a compliance plan for a software task.
 * Raises conflicts when a lower-precedence item would override a higher one (especially security).
 */
export function planStandardsCompliance(
  context: ComplianceContext,
  catalog: readonly ImplementationStandard[] = IMPLEMENTATION_STANDARDS,
): CompliancePlan {
  const approved = new Set(context.approvedExceptionIds ?? []);
  const waivers = new Set(context.requestedWaivers ?? []);
  const applied: ApplicableStandard[] = [];
  const skipped: SkippedStandard[] = [];
  const conflicts: ComplianceConflict[] = [];
  const nonWaivable: string[] = [];

  for (const standard of catalog) {
    if (context.families && context.families.length > 0 && !context.families.includes(standard.family)) {
      skipped.push({
        standardId: standard.id,
        title: standard.title,
        applicable: false,
        reason: 'not_applicable',
        detail: `Family ${standard.family} not in scope for this task.`,
      });
      continue;
    }

    if (!languageMatches(standard, context.languages)) {
      skipped.push({
        standardId: standard.id,
        title: standard.title,
        applicable: false,
        reason: 'language_mismatch',
        detail: `Standard languages ${standard.languages.join(', ')} do not match task languages.`,
      });
      continue;
    }

    if (!repositoryMatches(standard, context.repositoryId)) {
      skipped.push({
        standardId: standard.id,
        title: standard.title,
        applicable: false,
        reason: 'repository_mismatch',
        detail: `Repository ${context.repositoryId} is outside standard scope.`,
      });
      continue;
    }

    if (approved.has(standard.id)) {
      skipped.push({
        standardId: standard.id,
        title: standard.title,
        applicable: false,
        reason: 'approved_exception',
        detail: 'Human-authorised exception on record. Agents must not invent exceptions.',
      });
      continue;
    }

    if (standard.precedence === 1 || (standard.family === 'security' && standard.severity === 'mandatory')) {
      nonWaivable.push(standard.id);
      if (waivers.has(standard.id)) {
        conflicts.push({
          higherId: standard.id,
          lowerId: 'task-requirements',
          message: `Task waiver for ${standard.id} is refused. Security / precedence-1 policy cannot be overridden by task requirements.`,
        });
      }
    } else if (waivers.has(standard.id) && standard.severity === 'mandatory') {
      conflicts.push({
        higherId: standard.id,
        lowerId: 'task-requirements',
        message: `Mandatory standard ${standard.id} was waived by task text without an approved exception. Raise for human authorisation.`,
      });
    }

    applied.push({
      standardId: standard.id,
      title: standard.title,
      family: standard.family,
      severity: standard.severity,
      precedence: standard.precedence,
      complianceMethod: standard.complianceMethod,
      evidenceRequired: standard.evidenceRequired,
      exceptions: standard.exceptions,
      applicable: true,
      reason: `Applies at precedence ${standard.precedence} (${standard.severity}).`,
    });
  }

  // Prefer higher precedence when two applied standards contradict via related notes — lightweight signal
  const byPrecedence = [...applied].sort((a, b) => a.precedence - b.precedence);
  for (let i = 0; i < byPrecedence.length; i += 1) {
    for (let j = i + 1; j < byPrecedence.length; j += 1) {
      const higher = byPrecedence[i]!;
      const lower = byPrecedence[j]!;
      if (higher.family === 'security' && lower.severity === 'recommended' && waivers.has(higher.standardId) === false) {
        // no conflict unless waiver attempted — already handled
      }
      if (higher.precedence < lower.precedence && waivers.has(higher.standardId) && !nonWaivable.includes(higher.standardId)) {
        conflicts.push({
          higherId: higher.standardId,
          lowerId: lower.standardId,
          message: `Conflict: lower-precedence work attempted to supersede ${higher.standardId}. Keep higher authority or document an approved exception.`,
        });
      }
    }
  }

  const automated = applied.filter((s) => s.complianceMethod === 'automated' || s.complianceMethod === 'mixed').map((s) => s.standardId);
  const agentReview = applied.filter((s) => s.complianceMethod === 'agent_review' || s.complianceMethod === 'mixed').map((s) => s.standardId);
  const humanReview = applied.filter((s) => s.complianceMethod === 'human_review' || s.complianceMethod === 'mixed').map((s) => s.standardId);

  return {
    taskId: context.taskId,
    applied,
    skipped,
    automated,
    agentReview,
    humanReview,
    conflicts,
    nonWaivable: [...new Set(nonWaivable)],
  };
}

export function formatCompliancePlanMarkdown(plan: CompliancePlan): string {
  const lines = [
    '# Standards compliance plan',
    '',
    ...(plan.taskId ? [`- Task: ${plan.taskId}`] : []),
    `- Applied: ${plan.applied.length}`,
    `- Skipped: ${plan.skipped.length}`,
    `- Conflicts: ${plan.conflicts.length}`,
    `- Non-waivable: ${plan.nonWaivable.length}`,
    '',
    '## Applied',
    '',
  ];
  for (const item of plan.applied) {
    lines.push(
      `- **${item.standardId}** (${item.severity}, P${item.precedence}, ${item.complianceMethod}) — ${item.title}`,
    );
  }
  if (plan.conflicts.length) {
    lines.push('', '## Conflicts', '');
    for (const c of plan.conflicts) lines.push(`- ${c.message}`);
  }
  if (plan.skipped.length) {
    lines.push('', '## Skipped', '');
    for (const s of plan.skipped) lines.push(`- ${s.standardId}: ${s.reason} — ${s.detail}`);
  }
  lines.push('', 'Agents must not silently disable security requirements.', '');
  return lines.join('\n');
}
