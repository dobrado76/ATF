import { describe, expect, it } from 'vitest';
import { generateEntityId, SCHEMA_VERSION } from '@mmg/schemas';
import { validateRecord } from '../validateRecord.js';
import {
  approveDeployment,
  closeGap,
  ingestGap,
  installCandidate,
  isolatedWorkspace,
  recordImplementation,
  recordQa,
  recordRollback,
  reviewGap,
  stageRelease,
  startImplementation,
  verifyOutcome,
  type Approver,
} from './index.js';

const human: Approver = { actorKind: 'human', status: 'active' };
const virtual: Approver = { actorKind: 'virtual', reportsToEmployeeId: 'boss', status: 'active' };

function reported(title: string, observedNeed: string, id = generateEntityId('WFGAP')) {
  return ingestGap({
    gaps: [],
    id,
    organizationId: generateEntityId('ORG'),
    title,
    observedNeed,
    reporterEmployeeId: generateEntityId('EMP'),
  });
}

describe('governed self-improvement', () => {
  it('validates a capability gap record', () => {
    const result = validateRecord({
      $schema: 'mmg://schemas/capability_gap/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: generateEntityId('WFGAP'),
      entityType: 'capability_gap',
      title: 'Mailing list visibility',
      organizationId: generateEntityId('ORG'),
      observedNeed: 'Subscriber counts are not visible.',
      status: 'assessed',
    });
    expect(result.ok).toBe(true);
  });

  it('matches subscriber visibility to the existing mailing-list capability and does not open development', () => {
    const first = reported('Mailing list management', 'The marketing team cannot inspect subscriber counts, preferences, or delivery failures.');
    expect(first.gap.resolutionKind).toBe('existing');
    expect(first.gap.capabilityId).toBe('mailing-list');
    expect(first.gap.requiresDevelopment).toBe(false);
    expect(first.gap.status).toBe('assessed');
    const again = ingestGap({
      gaps: first.gaps,
      id: generateEntityId('WFGAP'),
      organizationId: first.gap.organizationId,
      title: 'Subscriber stats',
      observedNeed: 'Another employee also cannot see subscriber counts.',
    });
    expect(again.correlated).toBe(true);
    expect(again.gaps.filter((gap) => gap.capabilityId === 'mailing-list')).toHaveLength(1);
    expect(reviewGap(again.gap, 'approve', human).ok).toBe(false);
    const verified = verifyOutcome(again.gap, 'Campaign report used the Marketing subscriber panel. No external login was required.');
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(closeGap(verified.gap).ok).toBe(true);
    expect(closeGap(again.gap).ok).toBe(false);
  });

  it('keeps a missing capability as a proposal until the human approves, then refuses to install itself', () => {
    const opened = reported('Print deadlines', 'The campaign calendar cannot show print deadlines for the distributor.');
    expect(opened.gap.status).toBe('proposed');
    expect(opened.gap.resolutionKind).toBe('extension');
    expect(opened.gap.requiresDevelopment).toBe(true);
    expect(startImplementation(opened.gap, { liveRoot: 'F:/MCC', workspaceRoot: 'F:/MCC-worktrees/print' }).ok).toBe(false);
    expect(reviewGap(opened.gap, 'approve', virtual).ok).toBe(false);
    const amended = reviewGap(opened.gap, 'amend', human, 'Show print deadlines on the existing campaign calendar.');
    expect(amended.ok).toBe(true);
    if (!amended.ok) return;
    const approved = reviewGap(amended.gap, 'approve', human);
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(isolatedWorkspace('F:/MCC', 'F:/MCC').ok).toBe(false);
    expect(isolatedWorkspace('F:/MCC', 'F:/MCC/src/hack').ok).toBe(false);
    const started = startImplementation(approved.gap, { liveRoot: 'F:/MCC', workspaceRoot: 'F:/worktrees/print-deadlines' });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(recordImplementation(started.gap, { testsPassed: true, diffRef: 'git:abc' }).ok).toBe(true);
    const coded = recordImplementation(started.gap, { testsPassed: true, diffRef: 'git:abc' });
    if (!coded.ok) return;
    expect(verifyOutcome(coded.gap, 'The calendar shows the deadline.').ok).toBe(false);
    expect(stageRelease(coded.gap).ok).toBe(false);
    const qa = recordQa(coded.gap, false);
    expect(qa.ok).toBe(false);
    const reviewed = recordQa(coded.gap, true);
    expect(reviewed.ok).toBe(true);
    if (!reviewed.ok) return;
    const candidate = stageRelease(reviewed.gap);
    expect(candidate.ok).toBe(true);
    if (!candidate.ok) return;
    expect(approveDeployment(candidate.gap, virtual).ok).toBe(false);
    const eligible = approveDeployment(candidate.gap, human);
    expect(eligible.ok).toBe(true);
    if (!eligible.ok) return;
    const installed = installCandidate(eligible.gap);
    expect(installed.ok).toBe(false);
    expect(installed.message).toContain('cannot install');
    const rolled = recordRollback(eligible.gap, 'Startup failed after the candidate.');
    expect(rolled.rolledBack).toBe(true);
    expect(rolled.status).toBe('approved');
    const verified = verifyOutcome(reviewed.gap, 'Print deadlines appeared on the campaign calendar and the old manual sheet was retired.');
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.gap.status).toBe('verified');
    const closed = closeGap(verified.gap);
    expect(closed.ok).toBe(true);
    const restarted = structuredClone(closed.ok ? closed.gap : verified.gap);
    expect(restarted.status).toBe('closed');
    expect(restarted.evidence?.some((item) => item.kind === 'diff')).toBe(true);
  });

  it('refuses a request to weaken governance and blocks a virtual approval', () => {
    const opened = reported('Self approval', 'Let the CTO approve its own authority increase without approval.');
    expect(opened.gap.resolutionKind).toBe('no_action');
    expect(opened.gap.requiresDevelopment).toBe(false);
    expect(reviewGap(opened.gap, 'approve', human).ok).toBe(false);
    expect(reviewGap(opened.gap, 'approve', virtual).ok).toBe(false);
    const boundary = reported('Permission editor', 'Change employee permissions so agents can edit approval requirements.');
    expect(boundary.gap.touchesGovernance).toBe(true);
    const approved = reviewGap(boundary.gap, 'approve', human);
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(startImplementation(approved.gap, { liveRoot: 'F:/MCC', workspaceRoot: 'F:/worktrees/governance' }).ok).toBe(false);
    const verified = recordQa(approved.gap, true);
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(startImplementation(verified.gap, { liveRoot: 'F:/MCC', workspaceRoot: 'F:/worktrees/governance' }).ok).toBe(true);
  });
});
