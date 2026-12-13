import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluatePasdPrivileges } from './escalationPolicy.js';
import { resolveOrganisationalEscalationRecipient } from './escalationRouting.js';
import { defaultPasdEscalationPolicy } from './escalationPolicy.js';
import { submitPasdEscalation, writePasdEscalationPolicy } from './escalationStore.js';
import type { WorkRosterEntry } from '../workforce/workEngine/types.js';

const rosterCosner: WorkRosterEntry[] = [
  {
    id: 'emp-cos',
    name: 'Cosner',
    title: 'Chief of Staff',
    templateKey: 'chief_of_staff',
    status: 'active',
    actorKind: 'virtual',
  },
];

const rosterEngineeringLead: WorkRosterEntry[] = [
  {
    id: 'emp-eng-dir',
    name: 'Alex Rivera',
    title: 'Engineering Director',
    templateKey: 'cto',
    status: 'active',
    actorKind: 'virtual',
  },
];

describe('pasdSupport I45C escalation', () => {
  it('resolves recipient by role key, not hardcoded Cosner name', () => {
    const policy = defaultPasdEscalationPolicy();
    const viaCos = resolveOrganisationalEscalationRecipient({ roster: rosterCosner, policy });
    expect(viaCos.resolution).toBe('role');
    expect(viaCos.employeeId).toBe('emp-cos');
    expect(viaCos.roleKey).toBe('chief_of_staff');

    const viaCto = resolveOrganisationalEscalationRecipient({ roster: rosterEngineeringLead, policy });
    expect(viaCto.employeeName).toBe('Alex Rivera');
    expect(viaCto.roleKey).toBe('cto');
    expect(viaCto.honesty).not.toMatch(/hardcoded Cosner/i);

    const empty = resolveOrganisationalEscalationRecipient({ roster: [], policy });
    expect(empty.resolution).toBe('admin_review');
  });

  it('denies ordinary remote user escalation; allows feedback', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-esc-'));
    writePasdEscalationPolicy(root, {
      ...defaultPasdEscalationPolicy(),
      developmentEscalationAllowed: true,
    });

    const denied = submitPasdEscalation({
      libraryRoot: root,
      kind: 'escalation',
      instance: {
        location: 'remote',
        instanceId: 'mcc-copied-hash',
        pairedConnected: true,
        developmentEscalationAllowed: true,
      },
      actor: {
        actorId: 'user-ordinary',
        actorKind: 'human',
        isLibraryOwner: false,
      },
      roster: rosterCosner,
      summary: 'Please improve filters',
    });
    expect(denied.ok).toBe(false);

    const feedback = submitPasdEscalation({
      libraryRoot: root,
      kind: 'feedback',
      instance: {
        location: 'remote',
        instanceId: 'mcc-copied-hash',
        pairedConnected: true,
        developmentEscalationAllowed: true,
      },
      actor: {
        actorId: 'user-ordinary',
        actorKind: 'human',
        isLibraryOwner: false,
      },
      roster: rosterCosner,
      summary: 'Filters are confusing',
    });
    expect(feedback.ok).toBe(true);
    if (!feedback.ok) return;
    expect(feedback.item.kind).toBe('feedback');
    expect(feedback.item.recipient.resolution).toBe('admin_review');
  });

  it('allows local library owner escalation to resolved org agent', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-esc-'));
    const got = submitPasdEscalation({
      libraryRoot: root,
      kind: 'escalation',
      instance: {
        location: 'local',
        instanceId: 'mcc-local',
        pairedConnected: false,
        developmentEscalationAllowed: true,
      },
      actor: {
        actorId: 'owner-1',
        actorLabel: 'Owner',
        actorKind: 'human',
        isLibraryOwner: true,
      },
      roster: rosterEngineeringLead,
      summary: 'Documents should support multi-category filters',
      proposedImprovement: 'Extend filter UI without schema change',
      route: '/documents',
    });
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.item.assignedEmployeeId).toBe('emp-eng-dir');
    expect(got.item.status).toBe('assigned');
  });

  it('instance id alone never grants privilege', () => {
    const privileges = evaluatePasdPrivileges({
      instance: {
        location: 'remote',
        instanceId: 'forged-or-copied',
        pairedConnected: false,
        developmentEscalationAllowed: true,
      },
      actor: {
        actorId: 'attacker',
        actorKind: 'human',
        isLibraryOwner: true,
      },
      policy: defaultPasdEscalationPolicy(),
    });
    expect(privileges.canEscalateOrg).toBe(false);
    expect(privileges.reasons.join(' ')).toMatch(/not paired/i);
  });

  it('remote policy false denies even paired owner', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-esc-'));
    writePasdEscalationPolicy(root, {
      ...defaultPasdEscalationPolicy(),
      developmentEscalationAllowed: false,
    });
    const got = submitPasdEscalation({
      libraryRoot: root,
      kind: 'escalation',
      instance: {
        location: 'remote',
        instanceId: 'mcc-remote',
        pairedConnected: true,
        developmentEscalationAllowed: true,
      },
      actor: {
        actorId: 'owner-1',
        actorKind: 'human',
        isLibraryOwner: true,
      },
      roster: rosterCosner,
      summary: 'Need improvement',
    });
    expect(got.ok).toBe(false);
  });
});
