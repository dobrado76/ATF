import { describe, expect, it } from 'vitest';
import {
  assigneeDefaultsToToolLoop,
  findActiveComputerUseOperator,
  resolveAssignmentRouting,
  resolveDispatchExecutionPath,
} from './assignmentRouting.js';
import type { Employee, Position } from './engine.js';

describe('assigneeDefaultsToToolLoop', () => {
  it('defaults marketing seats to tool-loop even when they hold delegate_task (Marq regression)', () => {
    expect(
      assigneeDefaultsToToolLoop({
        allowedCapabilities: ['marketing', 'plan', 'delegate'],
        workKind: 'marketing',
      }),
    ).toBe(true);
  });

  it('defaults knowledge / research / writing seats to tool-loop', () => {
    expect(assigneeDefaultsToToolLoop({ allowedCapabilities: ['knowledge', 'research'] })).toBe(true);
    expect(assigneeDefaultsToToolLoop({ allowedCapabilities: ['research'] })).toBe(true);
    expect(assigneeDefaultsToToolLoop({ allowedCapabilities: ['writing', 'marketing'] })).toBe(true);
  });

  it('does not default software / GitHub Copilot-engineer seats', () => {
    expect(assigneeDefaultsToToolLoop({ allowedCapabilities: ['code', 'tests'], workKind: 'software' })).toBe(false);
    expect(assigneeDefaultsToToolLoop({ allowedCapabilities: ['code'], workKind: 'general' })).toBe(false);
    expect(assigneeDefaultsToToolLoop({ allowedCapabilities: ['marketing'], workKind: 'software' })).toBe(false);
  });

  it('keeps Computer Use on the tool loop even when the request was classified as software', () => {
    expect(assigneeDefaultsToToolLoop({ allowedCapabilities: ['computer_use'], workKind: 'software' })).toBe(true);
    expect(
      resolveDispatchExecutionPath({
        allowedCapabilities: ['computer_use'],
        workKind: 'software',
        isExecutiveOfficer: false,
        copilotAvailable: true,
        softwareEngineerPathEligible: true,
      }),
    ).toBe('tool_loop');
  });
});

describe('resolveDispatchExecutionPath', () => {
  it('routes marketing assignee to tool_loop when toolLoop flag is omitted', () => {
    expect(
      resolveDispatchExecutionPath({
        allowedCapabilities: ['marketing', 'plan', 'delegate'],
        workKind: 'marketing',
        isExecutiveOfficer: false,
        copilotAvailable: true,
        softwareEngineerPathEligible: false,
      }),
    ).toBe('tool_loop');
  });

  it('keeps CoS/CTO on executive_copilot when GitHub Copilot is available and they are not a tool-loop seat', () => {
    expect(
      resolveDispatchExecutionPath({
        toolLoopFlag: true,
        allowedCapabilities: ['plan', 'delegate'],
        workKind: 'general',
        isExecutiveOfficer: true,
        copilotAvailable: true,
        softwareEngineerPathEligible: false,
      }),
    ).toBe('executive_copilot');
  });

  it('blocks an explicit non-Copilot executive or software pin instead of substituting Copilot', () => {
    expect(resolveDispatchExecutionPath({
      allowedCapabilities: ['plan', 'delegate'],
      workKind: 'general',
      preferredProviderId: 'openai',
      isExecutiveOfficer: true,
      copilotAvailable: true,
      softwareEngineerPathEligible: false,
    })).toBe('blocked_provider_pin');
    expect(resolveDispatchExecutionPath({
      allowedCapabilities: ['code', 'tests'],
      workKind: 'software',
      preferredProviderId: 'lm_studio',
      isExecutiveOfficer: false,
      copilotAvailable: true,
      softwareEngineerPathEligible: true,
    })).toBe('blocked_provider_pin');
  });

  it('keeps explicit LM Studio tool-loop seats on their existing tool loop', () => {
    expect(resolveDispatchExecutionPath({
      allowedCapabilities: ['computer_use'],
      workKind: 'software',
      preferredProviderId: 'lm_studio',
      isExecutiveOfficer: false,
      copilotAvailable: true,
      softwareEngineerPathEligible: true,
    })).toBe('tool_loop');
  });

  it('keeps CoS/CTO on executive_copilot even when they hold knowledge/operations capabilities (Cosner regression)', () => {
    expect(
      resolveDispatchExecutionPath({
        allowedCapabilities: ['plan', 'delegate', 'knowledge', 'operations'],
        workKind: 'operations',
        isExecutiveOfficer: true,
        copilotAvailable: true,
        softwareEngineerPathEligible: false,
      }),
    ).toBe('executive_copilot');
    expect(
      resolveDispatchExecutionPath({
        toolLoopFlag: true,
        allowedCapabilities: ['plan', 'delegate', 'knowledge', 'operations'],
        workKind: 'general',
        isExecutiveOfficer: true,
        copilotAvailable: true,
        softwareEngineerPathEligible: false,
      }),
    ).toBe('executive_copilot');
  });

  it('sends a GUI pass to the Computer Use Operator and a script to the Scripted Tester', () => {
    const positions: Position[] = [
      { id: 'pos-lead', title: 'Test Lead', organizationId: 'org', unitId: 'unit', status: 'active', templateKey: 'test_lead' },
      { id: 'pos-script', title: 'Scripted Tester', organizationId: 'org', unitId: 'unit', status: 'active', templateKey: 'scripted_tester' },
      { id: 'pos-op', title: 'Computer Use Operator', organizationId: 'org', unitId: 'unit', status: 'active', templateKey: 'computer_use_operator' },
    ];
    const lead: Employee = {
      id: 'lead',
      title: 'Test Lead',
      organizationId: 'org',
      positionId: 'pos-lead',
      unitId: 'unit',
      actorKind: 'virtual',
      status: 'active',
      allowedCapabilities: ['plan', 'delegate', 'review'],
    };
    const script: Employee = {
      id: 'script',
      title: 'Scripted Tester',
      organizationId: 'org',
      positionId: 'pos-script',
      unitId: 'unit',
      actorKind: 'virtual',
      status: 'active',
      allowedCapabilities: ['code', 'tests'],
    };
    const operator: Employee = {
      id: 'op',
      title: 'Computer Use Operator',
      organizationId: 'org',
      positionId: 'pos-op',
      unitId: 'unit',
      actorKind: 'virtual',
      status: 'active',
      allowedCapabilities: ['computer_use'],
    };
    const engineer: Employee = {
      id: 'eng',
      title: 'Software Engineer',
      organizationId: 'org',
      positionId: 'pos-eng',
      unitId: 'eng-unit',
      actorKind: 'virtual',
      status: 'active',
      allowedCapabilities: ['code', 'tests'],
    };
    const snapshot = {
      employees: [lead, script, operator, engineer],
      positions: [
        ...positions,
        { id: 'pos-eng', title: 'Software Engineer', organizationId: 'org', unitId: 'eng-unit', status: 'active', templateKey: 'software_engineer' },
      ],
    };
    expect(findActiveComputerUseOperator(snapshot)?.id).toBe('op');

    const gui = resolveAssignmentRouting({
      snapshot,
      requestedEmployee: lead,
      requestText: 'Use computer use to click through the save dialog',
    });
    expect(gui.outcome).toBe('routed');
    if (gui.outcome === 'routed') expect(gui.targetEmployee.id).toBe('op');

    const scripted = resolveAssignmentRouting({
      snapshot,
      requestedEmployee: lead,
      requestText: 'Add a Playwright test for the save guard',
    });
    expect(scripted.outcome).toBe('routed');
    if (scripted.outcome === 'routed') expect(scripted.targetEmployee.id).toBe('script');

    const desktop = resolveAssignmentRouting({
      snapshot,
      requestedEmployee: lead,
      requestText: String.raw`add a test for MyFileExplorer.exe in C:\Apps\MyFileExplorer`,
    });
    expect(desktop.outcome).toBe('routed');
    if (desktop.outcome === 'routed') expect(desktop.targetEmployee.id).toBe('op');
  });

  it('sends a software fix to the Software Engineer when that role is on the desk', () => {
    const positions: Position[] = [
      { id: 'pos-lead', title: 'Test Lead', organizationId: 'org', unitId: 'unit', status: 'active', templateKey: 'test_lead' },
      { id: 'pos-script', title: 'Scripted Tester', organizationId: 'org', unitId: 'unit', status: 'active', templateKey: 'scripted_tester' },
      { id: 'pos-eng', title: 'Software Engineer', organizationId: 'org', unitId: 'unit', status: 'active', templateKey: 'software_engineer' },
    ];
    const lead: Employee = {
      id: 'lead',
      title: 'Test Lead',
      organizationId: 'org',
      positionId: 'pos-lead',
      unitId: 'unit',
      actorKind: 'virtual',
      status: 'active',
      allowedCapabilities: ['plan', 'delegate', 'review'],
    };
    const script: Employee = {
      id: 'script',
      title: 'Scripted Tester',
      organizationId: 'org',
      positionId: 'pos-script',
      unitId: 'unit',
      actorKind: 'virtual',
      status: 'active',
      allowedCapabilities: ['code', 'tests'],
    };
    const engineer: Employee = {
      id: 'eng',
      title: 'Software Engineer',
      organizationId: 'org',
      positionId: 'pos-eng',
      unitId: 'unit',
      actorKind: 'virtual',
      status: 'active',
      preferredProviderId: 'copilot',
      allowedCapabilities: ['code', 'tests'],
    };
    const snapshot = { employees: [lead, script, engineer], positions };
    const fix = resolveAssignmentRouting({
      snapshot,
      requestedEmployee: lead,
      requestText: 'Fix the runner so an unexpected modal is not reported as a launcher failure',
    });
    expect(fix.outcome).toBe('routed');
    if (fix.outcome === 'routed') expect(fix.targetEmployee.id).toBe('eng');

    for (const requestText of [
      'Add a desktop automation modality\nVerify the capability with regression tests.',
      'Implement a new testing framework',
      'Fix computer use',
    ]) {
      const capability = resolveAssignmentRouting({ snapshot, requestedEmployee: lead, requestText });
      expect(capability.outcome).toBe('routed');
      if (capability.outcome === 'routed') {
        expect(capability.targetEmployee.id).toBe('eng');
        expect(capability.workKind).toBe('software');
      }
    }

    const authored = resolveAssignmentRouting({
      snapshot,
      requestedEmployee: script,
      requestText: 'Add a Playwright test for the save guard',
    });
    expect(authored.outcome).toBe('accepted');
    if (authored.outcome === 'accepted') expect(authored.targetEmployee.id).toBe('script');

    const fromLead = resolveAssignmentRouting({
      snapshot,
      requestedEmployee: lead,
      requestText: String.raw`add a test for Viewer.exe in C:\Apps\Viewer`,
    });
    expect(fromLead.outcome).toBe('routed');
    if (fromLead.outcome === 'routed') expect(fromLead.targetEmployee.id).toBe('script');
  });

  it('keeps Softeng on software_engineer when GitHub Copilot is available', () => {
    expect(
      resolveDispatchExecutionPath({
        allowedCapabilities: ['code', 'tests'],
        workKind: 'software',
        isExecutiveOfficer: false,
        copilotAvailable: true,
        softwareEngineerPathEligible: true,
      }),
    ).toBe('software_engineer');
  });
});
