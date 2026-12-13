/**
 * Turns an independent self-check miss, or a repeated real failure, into a
 * planning proposal for the Software Engineer. The proposal stays proposed.
 * Nothing here edits product code, baselines, skips, or quarantines.
 */

import { generateEntityId } from '@mmg/schemas';
import { isPlantedSelfCheckCase } from '../testing/selfCheck.js';
import { syncFailureLoop } from './failureLoop.js';
import { isDuplicateFingerprint, planningFingerprint, qualityGate } from './planning/qualityGate.js';
import { listPlanningProposals, writePlanningProposal } from './planning/records.js';
import type { PlanningEvidence, PlanningProposal } from './planning/types.js';

export { ensureSoftwareEngineer, softwareEngineerOnDesk } from './testDesk.js';

export const FIX_BOUNDARY =
  'After approval, add a regression that fails on the current build for this reason, then implement the fix on a branch. Do not merge. Do not change the external harness, baselines, skips, or quarantines unless this proposal names that change.';

export type RepeatedFailure = {
  caseId: string;
  caseTitle?: string;
  failureCategory?: string;
  errorMessage?: string;
  rerunCommand?: string;
  runId: string;
};

export type FailureGroup = {
  signature: string;
  count: number;
  sample: RepeatedFailure;
  runIds: string[];
};

export type HarnessMiss = {
  id: string;
  title: string;
  reasons: string[];
  text?: string;
  rerunCommand?: string;
  runId?: string;
  expectExit: number;
  expectCategory?: string;
};

export function normalizeFailureMessage(message: string): string {
  return message
    .toLowerCase()
    .replace(/[a-z]:\\[^\s]+/gi, '<path>')
    .replace(/\/[^\s]+/g, '<path>')
    .replace(/\b\d+ms\b/g, '<ms>')
    .replace(/\b\d+\b/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function groupRepeatedFailures(failures: readonly RepeatedFailure[], minCount = 2): FailureGroup[] {
  const buckets = new Map<string, FailureGroup>();
  for (const failure of failures) {
    if (isPlantedSelfCheckCase(failure.caseId)) continue;
    const message = normalizeFailureMessage(failure.errorMessage ?? '');
    const signature = message
      ? `${failure.failureCategory ?? 'unknown'}|${message}`
      : `${failure.failureCategory ?? 'unknown'}|${failure.caseId}`;
    const existing = buckets.get(signature);
    if (existing) {
      existing.count += 1;
      if (!existing.runIds.includes(failure.runId)) existing.runIds.push(failure.runId);
      continue;
    }
    buckets.set(signature, { signature, count: 1, sample: failure, runIds: [failure.runId] });
  }
  return [...buckets.values()].filter((group) => group.count >= minCount);
}

export function harnessMisses(
  probes: ReadonlyArray<{ id: string; title: string; ok: boolean; reasons: string[]; text?: string; rerunCommand?: string; runId?: string; expectExit: number; expectCategory?: string }>,
): HarnessMiss[] {
  return probes
    .filter((probe) => !probe.ok)
    .map((probe) => ({
      id: probe.id,
      title: probe.title,
      reasons: probe.reasons,
      text: probe.text,
      rerunCommand: probe.rerunCommand,
      runId: probe.runId,
      expectExit: probe.expectExit,
      expectCategory: probe.expectCategory,
    }));
}

export function buildFixProposal(input: {
  id?: string;
  organizationId: string;
  proposerEmployeeId?: string;
  engineerEmployeeId: string;
  fingerprintSeed: string;
  title: string;
  problem: string;
  expectedBehaviour: string;
  evidence: PlanningEvidence[];
  now?: string;
}): PlanningProposal {
  const now = input.now ?? new Date().toISOString();
  const proposal: PlanningProposal = {
    id: input.id ?? generateEntityId('WFPROP'),
    title: input.title,
    description: input.problem,
    type: 'delegate_assignment',
    state: 'proposed',
    organizationId: input.organizationId,
    strategicObjective: 'ATF reports its own failures correctly, and a person approves each code change.',
    problemOrOpportunity: input.problem,
    evidence: input.evidence,
    expectedBenefit: 'The reproduced defect stays covered after the fix lands.',
    priority: 'high',
    urgency: 'soon',
    effortEstimate: 'One branch with a failing regression first.',
    recommendedEmployeeId: input.engineerEmployeeId,
    dependencies: [],
    risks: ['Changing the harness, a baseline, a skip, or a quarantine to make this look green hides the defect.'],
    acceptanceCriteria: 'A regression fails on the build that showed this problem. The candidate passes that regression and the existing self-check. The independent harness decides whether the candidate passed.',
    proposedNextAction: 'Wait for approval. Then add the failing regression and implement the fix on a branch.',
    authorisedAction: FIX_BOUNDARY,
    whyThisAction: input.expectedBehaviour,
    whyNow: 'The failure is reproduced. The next candidate should have to face the same check.',
    ifNotDone: 'A later build can report a pass for a run that did not meet the independent check.',
    alreadyBeingDone: 'The Scripted Tester writes product tests. This proposal is a change to ATF and waits for the Software Engineer after approval.',
    verificationPlan: 'Run the self-check. The build that showed this problem fails the independent check. The candidate passes it. Detection probes still fail inside ATF and still pass the harness.',
    fingerprint: planningFingerprint(input.fingerprintSeed),
    ...(input.proposerEmployeeId ? { proposerEmployeeId: input.proposerEmployeeId } : {}),
    createdAt: now,
    updatedAt: now,
    history: [{ at: now, to: 'proposed', note: 'Written by the independent self-check. Not applied.' }],
  };
  return proposal;
}

export function proposalForHarnessMiss(input: {
  miss: HarnessMiss;
  organizationId: string;
  proposerEmployeeId?: string;
  engineerEmployeeId: string;
  now?: string;
}): PlanningProposal {
  const evidence: PlanningEvidence[] = [
    { kind: 'self-check', ref: input.miss.id, note: input.miss.reasons.join('; ') },
  ];
  if (input.miss.runId) evidence.push({ kind: 'run', ref: input.miss.runId });
  if (input.miss.rerunCommand) evidence.push({ kind: 'rerun', ref: input.miss.rerunCommand });
  return buildFixProposal({
    organizationId: input.organizationId,
    proposerEmployeeId: input.proposerEmployeeId,
    engineerEmployeeId: input.engineerEmployeeId,
    fingerprintSeed: `atf-harness:${input.miss.id}`,
    title: `ATF self-check disagreed: ${input.miss.title}`,
    problem: `${input.miss.reasons.join('; ')}${input.miss.text ? ` Report: ${input.miss.text.slice(0, 500)}` : ''}`,
    expectedBehaviour: `Exit ${input.miss.expectExit}${input.miss.expectCategory ? `, category ${input.miss.expectCategory}` : ''}. ${FIX_BOUNDARY}`,
    evidence,
    now: input.now,
  });
}

export function proposalForRepeatedFailure(input: {
  group: FailureGroup;
  organizationId: string;
  proposerEmployeeId?: string;
  engineerEmployeeId: string;
  now?: string;
}): PlanningProposal {
  const sample = input.group.sample;
  const title = sample.caseTitle || sample.caseId;
  return buildFixProposal({
    organizationId: input.organizationId,
    proposerEmployeeId: input.proposerEmployeeId,
    engineerEmployeeId: input.engineerEmployeeId,
    fingerprintSeed: `atf-repeat:${input.group.signature}`,
    title: `Repeated failure: ${title}`,
    problem: `Seen ${input.group.count} times as ${sample.failureCategory ?? 'an unclassified failure'}. ${sample.errorMessage ?? ''}`.trim(),
    expectedBehaviour: `Reproduce the smallest case, then make that case pass for the right reason. ${FIX_BOUNDARY}`,
    evidence: input.group.runIds.slice(0, 5).map((runId) => ({ kind: 'run', ref: runId, note: sample.rerunCommand })),
    now: input.now,
  });
}

export function queueFixProposal(
  libraryRoot: string,
  proposal: PlanningProposal,
): { queued: boolean; proposal: PlanningProposal; reason?: string } {
  const gate = qualityGate(proposal);
  if (!gate.ok) return { queued: false, proposal, reason: `Proposal is incomplete: ${gate.missing.join(', ')}` };
  const existing = listPlanningProposals(libraryRoot);
  if (isDuplicateFingerprint(proposal.fingerprint, existing)) {
    const prior = existing.find((item) => item.fingerprint === proposal.fingerprint);
    return { queued: false, proposal: prior ?? proposal, reason: 'An open proposal already covers this failure.' };
  }
  writePlanningProposal(libraryRoot, proposal);
  return { queued: true, proposal };
}

export function reviewRepeatedRunFailures(libraryRoot: string, _minCount = 2) {
  return syncFailureLoop(libraryRoot);
}
