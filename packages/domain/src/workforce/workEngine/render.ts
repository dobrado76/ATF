import { WORK_POLICY_LABELS } from './policy.js';
import type { WorkSpecification } from './types.js';

function list(items: readonly string[], empty = '_None._'): string {
  return items.length ? items.map((item) => `- ${item}`).join('\n') : empty;
}

/** Human-readable rendering. The JSON next to it is the canonical, machine-actionable copy. */
export function renderWorkSpecification(spec: WorkSpecification, names: Record<string, string> = {}): string {
  const who = (id?: string) => (id ? names[id] ?? id : 'unassigned');
  const lines = [
    `# ${spec.title}`,
    '',
    `> Work Specification \`${spec.id}\` · revision ${spec.revision} · ${spec.state.replaceAll('_', ' ')} · ${WORK_POLICY_LABELS[spec.policy].title} · ${spec.mode} lifecycle`,
    '',
    '## Request',
    '',
    spec.request,
    '',
    '## Objective',
    '',
    spec.objective,
    '',
    '## Context',
    '',
    spec.context.summary,
    '',
    list(spec.context.refs.map((ref) => `[${ref.kind}] ${ref.title ?? ref.ref} — \`${ref.ref}\`${ref.authority ? ` (${ref.authority})` : ''}`)),
    '',
    '## Requirements',
    '',
    list(spec.requirements),
    '',
    '## Constraints',
    '',
    list(spec.constraints),
    '',
    '## Approach',
    '',
    spec.approach,
    spec.alternatives.length ? `\nAlternatives considered: ${spec.alternatives.join('; ')}.` : '',
    '',
    '## Plan',
    '',
    ...spec.steps.flatMap((step, index) => [
      `${index + 1}. **${step.title}** — ${who(step.employeeId)} · ${step.executor.replaceAll('_', ' ')} · _${step.state.replaceAll('_', ' ')}_`,
      `   - Actions: ${step.actions.join(', ')}`,
      step.dependsOn.length ? `   - After: ${step.dependsOn.map((id) => spec.steps.find((item) => item.id === id)?.title ?? id).join(', ')}` : '',
      step.requiredSkills.length ? `   - Skills: ${step.requiredSkills.join(', ')}` : '',
      step.taskId ? `   - Assignment: \`${step.taskId}\`${step.delivery ? (step.delivery.confirmed ? ' (delivery confirmed)' : ' (delivery NOT confirmed)') : ''}` : '',
      step.skipReason ? `   - Skipped: ${step.skipReason}` : '',
      step.error ? `   - Note: ${step.error}` : '',
      step.output ? `   - Output: ${step.output.slice(0, 400).replaceAll('\n', ' ')}` : '',
    ].filter(Boolean)),
    '',
    '## Independent verification',
    '',
    ...(spec.independentReview
      ? [
        `- Levels: ${spec.independentReview.requiredLevels.join(', ')} · disposition _${spec.independentReview.disposition}_`,
        `- Reviewers: ${spec.independentReview.assignedReviewerIds.map((id) => who(id)).join(', ') || 'none assigned'}`,
        `- Repair attempts: ${spec.independentReview.repairAttempts}/${spec.independentReview.maxRepairRounds}`,
        ...spec.independentReview.rationale.map((line) => `- ${line}`),
        ...(spec.reviewFindings ?? []).map((item) => `- Finding [${item.severity}${item.blocking ? ', blocking' : ''}] _${item.status}_: ${item.description}${item.location ? ` @ ${item.location}` : ''}`),
      ]
      : ['_No independent review plan._']),
    '',
    '## Acceptance criteria',
    '',
    ...spec.acceptanceCriteria.map((item) => `- [${item.status === 'met' ? 'x' : ' '}] ${item.text} — _${item.status}_. Verified by: ${item.verification.description}${item.note ? ` ${item.note}` : ''}`),
    '',
    '## Deliverables',
    '',
    list(spec.deliverables.map((item) => `${item.produced ? '✓' : '○'} ${item.title}${item.ref ? ` — \`${item.ref}\`` : ''}`)),
    '',
    '## Risks and approvals',
    '',
    list(spec.risks.map((item) => `${item.level}: ${item.text}`), '_No consequential risk was detected in the request._'),
    '',
    list(spec.approvals.map((item) => `${item.state}: ${item.scope} — ${item.reason}`), '_No approval requests._'),
    '',
    '## Limits and usage',
    '',
    `- Cost: $${spec.usage.costUsd.toFixed(3)} of $${spec.limits.maxCostUsd.toFixed(2)}`,
    `- Model calls: ${spec.usage.modelCalls} of ${spec.limits.maxModelCalls}`,
    `- Steps executed: ${spec.usage.stepsExecuted} of ${spec.limits.maxSteps}`,
    '',
  ];
  if (spec.result) {
    lines.push(
      '## Result',
      '',
      `**${spec.result.outcome.replaceAll('_', ' ')}** — ${spec.result.summary}`,
      '',
      spec.result.unresolved.length ? `Unresolved:\n${list(spec.result.unresolved)}` : 'Nothing unresolved.',
      '',
    );
  }
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
