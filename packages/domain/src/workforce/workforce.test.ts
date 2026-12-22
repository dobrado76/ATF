import { describe, expect, it } from 'vitest';
import { generateEntityId, SCHEMA_VERSION } from '@mmg/schemas';
import { validateRecord } from '../validateRecord.js';
import {
  addIndependentReview,
  applyProposal,
  assembleContext,
  authorize,
  compactTechnicalEvents,
  completionAllowed,
  criticalPath,
  dependencyCycle,
  derivePresence,
  draftStaffingProposal,
  editProposal,
  emptySnapshot,
  evaluateDispatch,
  explain,
  positionFromTemplate,
  objectiveHash,
  proposeDelegation,
  reportCycle,
  reserveBudget,
  routeProvider,
  transitionProposal,
  unitCycle,
  workforceBackgroundTick,
  type Employee,
  type WorkforceSnapshot,
  type WorkforceTask,
} from './index.js';

function ids() {
  return {
    org: generateEntityId('ORG'),
    unit: generateEntityId('UNIT'),
    ctoPosition: generateEntityId('POSITION'),
    engPosition: generateEntityId('POSITION'),
    qaPosition: generateEntityId('POSITION'),
    ceo: generateEntityId('EMP'),
    cto: generateEntityId('EMP'),
    engineer: generateEntityId('EMP'),
    qa: generateEntityId('EMP'),
    proposal: generateEntityId('WFPROP'),
    parent: generateEntityId('TASK'),
    child: generateEntityId('TASK'),
    qaTask: generateEntityId('TASK'),
    policy: generateEntityId('WFPOL'),
  };
}

function employee(partial: Partial<Employee> & Pick<Employee, 'id' | 'title' | 'actorKind'>): Employee {
  return {
    organizationId: 'org',
    positionId: 'position',
    unitId: 'unit',
    status: 'active',
    ...partial,
  };
}

describe('workforce engine', () => {
  it('validates a canonical org unit', () => {
    const result = validateRecord({
      $schema: 'mmg://schemas/org_unit/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: generateEntityId('UNIT'),
      entityType: 'org_unit',
      title: 'Engineering',
      organizationId: generateEntityId('ORG'),
      status: 'active',
    });
    expect(result.ok).toBe(true);
  });

  it('rejects organizational and reporting cycles and keeps deactivated employees', () => {
    const unit = generateEntityId('UNIT');
    const child = generateEntityId('UNIT');
    expect(unitCycle([{ id: unit, title: 'A', organizationId: 'o', parentUnitId: child, status: 'active' }, { id: child, title: 'B', organizationId: 'o', parentUnitId: unit, status: 'active' }], unit, child)).toBe(true);
    const manager = generateEntityId('EMP');
    const report = generateEntityId('EMP');
    const people = [
      employee({ id: manager, title: 'Manager', actorKind: 'virtual', reportsToEmployeeId: report }),
      employee({ id: report, title: 'Report', actorKind: 'virtual', reportsToEmployeeId: manager }),
    ];
    expect(reportCycle(people, manager, report)).toBe(true);
    const disabled = employee({ id: report, title: 'Report', actorKind: 'virtual', status: 'disabled' });
    expect(disabled.id).toBe(report);
    expect(disabled.status).toBe('disabled');
  });

  it('does not grant authority from a title and blocks unapproved high-impact changes', () => {
    const cto = employee({
      id: generateEntityId('EMP'),
      title: 'Chief Technology Officer',
      actorKind: 'virtual',
      standingAuthority: ['delegate_task', 'prepare_draft'],
    });
    expect(authorize({ actor: cto, action: 'hire' }).ok).toBe(false);
    expect(authorize({ actor: cto, action: 'delegate_task' }).ok).toBe(true);
    expect(authorize({ actor: cto, action: 'manage_organization' }).ok).toBe(false);
    const cos = {
      ...cto,
      id: generateEntityId('EMP'),
      title: 'Chief of Staff',
      standingAuthority: ['manage_organization', 'delegate_task', 'prepare_draft'],
    };
    expect(authorize({ actor: cos, action: 'hire' }).ok).toBe(true);
    expect(authorize({ actor: cos, action: 'create_unit' }).ok).toBe(true);
    expect(authorize({ actor: cos, action: 'manage_organization' }).ok).toBe(true);
  });

  it('runs the observable engineering journey without calling a provider while idle or waiting', () => {
    const id = ids();
    let snapshot: WorkforceSnapshot = emptySnapshot();
    snapshot.units.push({ id: id.unit, title: 'Engineering', organizationId: id.org, status: 'active' });
    snapshot.positions.push(
      positionFromTemplate({ id: id.ctoPosition, organizationId: id.org, unitId: id.unit, templateKey: 'cto' })!,
      positionFromTemplate({ id: id.engPosition, organizationId: id.org, unitId: id.unit, templateKey: 'software_engineer' })!,
      positionFromTemplate({ id: id.qaPosition, organizationId: id.org, unitId: id.unit, templateKey: 'qa_engineer' })!,
    );
    snapshot.employees.push(
      employee({ id: id.ceo, title: 'Founder', actorKind: 'human', organizationId: id.org, positionId: id.ctoPosition, unitId: id.unit }),
      employee({
        id: id.cto,
        title: 'CTO',
        actorKind: 'virtual',
        organizationId: id.org,
        positionId: id.ctoPosition,
        unitId: id.unit,
        reportsToEmployeeId: id.ceo,
        standingAuthority: ['delegate_task', 'prepare_draft'],
        allowedCapabilities: ['plan', 'delegate', 'review'],
        maxDelegationDepth: 2,
      }),
    );
    snapshot.policies.push({
      id: id.policy,
      title: 'Organization budget',
      organizationId: id.org,
      scope: 'organization',
      scopeId: id.org,
      monthlyLimit: 10,
      spent: 0,
      reserved: 0,
      allowPaidFallback: false,
    });

    let proposal = draftStaffingProposal({
      snapshot,
      id: id.proposal,
      organizationId: id.org,
      proposerEmployeeId: id.cto,
      title: 'Hire an engineer',
      requiredCapabilities: ['code', 'tests'],
      unitId: id.unit,
      positionId: id.engPosition,
      reportsToEmployeeId: id.cto,
      hireId: id.engineer,
      hireTitle: 'Engineer',
    });
    expect(proposal.operations[0]?.op).toBe('hire');
    const edited = editProposal(proposal, { title: 'Hire the software engineer', rationale: 'CEO edited the title.' });
    expect(edited.ok).toBe(true);
    proposal = edited.ok ? edited.proposal : proposal;
    const submitted = transitionProposal(proposal, 'awaiting_approval');
    expect(submitted.ok).toBe(true);
    proposal = submitted.ok ? submitted.proposal : proposal;
    const approved = transitionProposal(proposal, 'approved');
    expect(approved.ok).toBe(true);
    proposal = approved.ok ? approved.proposal : proposal;
    snapshot.proposals.push(proposal);
    const applied = applyProposal(snapshot, proposal.id);
    expect(applied.ok).toBe(true);
    snapshot = applied.snapshot;
    expect(snapshot.employees.find((item) => item.id === id.engineer)?.reportsToEmployeeId).toBe(id.cto);

    const rejected = draftStaffingProposal({
      snapshot: emptySnapshot(),
      id: generateEntityId('WFPROP'),
      organizationId: id.org,
      title: 'Rejected hire',
      requiredCapabilities: ['code'],
      unitId: id.unit,
      positionId: id.engPosition,
      hireId: generateEntityId('EMP'),
      hireTitle: 'Extra',
    });
    const rejectedSubmitted = transitionProposal(rejected, 'awaiting_approval');
    expect(rejectedSubmitted.ok).toBe(true);
    if (rejectedSubmitted.ok) {
      const rejectedFinal = transitionProposal(rejectedSubmitted.proposal, 'rejected');
      expect(rejectedFinal.ok).toBe(true);
      if (rejectedFinal.ok) expect(applyProposal({ ...emptySnapshot(), proposals: [rejectedFinal.proposal] }, rejectedFinal.proposal.id).ok).toBe(false);
    }

    const parent: WorkforceTask = {
      id: id.parent,
      title: 'Improve the mailing list view',
      status: 'planned',
      projectId: 'mailing-list',
      assignment: { lifecycle: 'accepted', assigneeEmployeeId: id.cto, workKind: 'software' },
    };
    snapshot.tasks.push(parent);
    const delegated = proposeDelegation({
      snapshot,
      supervisorId: id.cto,
      assigneeId: id.engineer,
      estimatedCost: 1,
      task: {
        id: id.child,
        title: 'Implement the subscriber summary',
        status: 'inbox',
        parentTaskId: id.parent,
        projectId: 'mailing-list',
        dependsOn: [],
        assignment: { workKind: 'software', acceptanceCriteria: 'Tests pass.' },
      },
    });
    expect(delegated.ok).toBe(true);
    if (!delegated.ok) return;
    snapshot.tasks.push(delegated.task);
    const started = evaluateDispatch(snapshot, id.child);
    expect(started.callProvider).toBe(true);
    snapshot.executions.push({
      id: generateEntityId('WFEXEC'),
      title: 'Engineer execution',
      organizationId: id.org,
      assignmentTaskId: id.child,
      employeeId: id.engineer,
      providerId: 'copilot',
      processState: 'working',
      duplicateGuard: `${id.child}:${delegated.task.assignment?.objectiveHash}`,
      liveVerified: false,
      missingTelemetry: ['command_started'],
      usage: { estimatedCost: 1, costPrecision: 'estimated', billingKind: 'subscription' },
    });
    snapshot.events.push({
      id: generateEntityId('WFEVT'),
      title: 'Engineer started',
      organizationId: id.org,
      at: '2026-11-03T00:00:00.000Z',
      category: 'execution_started',
      actorEmployeeId: id.engineer,
      assignmentTaskId: id.child,
      executionId: snapshot.executions[0]!.id,
      confidentiality: 'business',
      severity: 'info',
    });
    expect(derivePresence(snapshot, id.engineer).presence).toBe('unknown');
    snapshot.events.push({
      id: generateEntityId('WFEVT'),
      title: 'Test command finished',
      organizationId: id.org,
      at: '2026-11-03T00:05:00.000Z',
      category: 'test_result',
      actorEmployeeId: id.engineer,
      executionId: snapshot.executions[0]!.id,
      confidentiality: 'technical',
      severity: 'info',
    });
    expect(derivePresence(snapshot, id.engineer).presence).toBe('working');
    snapshot.events.push({
      id: generateEntityId('WFEVT'),
      title: 'Blocked on the schema change',
      organizationId: id.org,
      at: '2026-11-03T00:06:00.000Z',
      category: 'blocker',
      actorEmployeeId: id.engineer,
      assignmentTaskId: id.child,
      confidentiality: 'business',
    });
    snapshot.tasks.push({
      id: id.qaTask,
      title: 'QA review',
      status: 'planned',
      dependsOn: [id.child],
      assignment: { lifecycle: 'delegated', assigneeEmployeeId: id.qa, workKind: 'software' },
    });
    expect(evaluateDispatch(snapshot, id.qaTask).callProvider).toBe(false);
    snapshot.tasks = snapshot.tasks.map((task) =>
      task.id === id.child
        ? { ...task, status: 'completed', assignment: { ...task.assignment, lifecycle: 'completed', evidence: [
          { kind: 'test', ref: 'vitest', independent: true },
          { kind: 'diff', ref: 'git', independent: true },
        ] } }
        : task,
    );
    expect(evaluateDispatch(snapshot, id.qaTask).reason).toContain('Dispatch');
    const reviewed = addIndependentReview(delegated.task, { kind: 'review', ref: 'qa-report', note: 'Independent findings' });
    expect(reviewed.assignment?.evidence?.some((item) => item.independent)).toBe(true);
    const answer = explain(snapshot, id.engineer, 'Why did you do this?');
    expect(answer.reasoningAvailable).toBe(false);
    expect(answer.facts.join(' ')).toContain('Blocked on the schema change');
    const revised = {
      ...delegated.task,
      title: 'Implement the subscriber summary, including preferences',
      assignment: { ...delegated.task.assignment, lifecycle: 'revision_required' as const },
    };
    expect(revised.assignment?.lifecycle).toBe('revision_required');
    const finished = {
      ...revised,
      assignment: {
        ...revised.assignment,
        lifecycle: 'completed' as const,
        evidence: [
          { kind: 'test', ref: 'vitest', independent: true },
          { kind: 'diff', ref: 'git', independent: true },
        ],
      },
    };
    expect(completionAllowed(finished, false).ok).toBe(true);
    const restarted = structuredClone(snapshot);
    expect(restarted.events.length).toBe(snapshot.events.length);
    expect(workforceBackgroundTick().providerCalls).toBe(0);
    expect(criticalPath(snapshot.tasks).length).toBeGreaterThan(0);
    const context = assembleContext({
      instructions: 'Stay inside the project.',
      task: delegated.task,
      events: snapshot.events,
      orgContextSummary: '# Organisational context\n\n## Strategy\n- [fact] Ship Harborlight (Campaign)',
    });
    expect(context.text).toContain('Implement the subscriber summary');
    expect(context.text).toContain('Ship Harborlight');
    expect(reserveBudget(snapshot, snapshot.employees.find((item) => item.id === id.cto)!, 100).ok).toBe(false);
    expect(routeProvider({
      employee: { ...snapshot.employees.find((item) => item.id === id.cto)!, preferredProviderId: 'lm_studio', fallbackProviderId: 'openai' },
      requiredCapabilities: ['plan'],
      allowPaidFallback: false,
      providers: [
        { id: 'lm_studio', capabilities: [], billing: 'local', available: false },
        { id: 'openai', capabilities: ['plan'], billing: 'metered', available: true },
      ],
    }).ok).toBe(false);
    expect(dependencyCycle([{ id: 'a', title: 'A', status: 'planned', dependsOn: ['b'] }, { id: 'b', title: 'B', status: 'planned', dependsOn: ['a'] }], 'a', ['b'])).toBe(true);
  });

  it('routes Marketing Manager when the preferred provider advertises marketing', () => {
    const marq = {
      id: 'EMP-MARQ',
      title: 'Marketing Manager',
      name: 'Marq',
      actorKind: 'virtual' as const,
      organizationId: 'ORG-1',
      status: 'active' as const,
      preferredProviderId: 'openai',
      allowedCapabilities: ['marketing', 'plan', 'delegate'],
    };
    const providers = [
      { id: 'openai', capabilities: ['writing', 'marketing', 'review', 'plan', 'delegate', 'operations', 'research', 'knowledge'], billing: 'metered' as const, available: true },
      { id: 'gemini', capabilities: ['writing', 'marketing', 'plan', 'review', 'research', 'knowledge'], billing: 'metered' as const, available: true },
    ];
    const ok = routeProvider({
      employee: marq,
      requiredCapabilities: (marq.allowedCapabilities ?? []).filter((cap) => cap !== 'knowledge' && cap !== 'research'),
      allowPaidFallback: false,
      allowImplicit: false,
      providers,
    });
    expect(ok).toEqual({ ok: true, providerId: 'openai' });

    const blocked = routeProvider({
      employee: marq,
      requiredCapabilities: ['marketing', 'plan', 'delegate'],
      allowPaidFallback: false,
      allowImplicit: false,
      providers: [{ id: 'openai', capabilities: ['writing', 'review', 'plan', 'delegate', 'operations'], billing: 'metered', available: true }],
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.message).toContain('does not advertise required capabilities: marketing');
  });

  it('does not silently substitute LM Studio or OpenAI when Copilot is unavailable', () => {
    const blocked = routeProvider({
      employee: {
        id: 'EMP-1',
        title: 'Writer',
        organizationId: 'ORG-1',
        positionId: 'POS-1',
        unitId: 'UNIT-1',
        actorKind: 'virtual',
        status: 'active',
        preferredProviderId: 'copilot',
        fallbackProviderId: 'lm_studio',
        allowedCapabilities: ['writing'],
      },
      requiredCapabilities: ['writing'],
      allowPaidFallback: true,
      allowImplicit: true,
      providers: [
        { id: 'copilot', capabilities: ['writing'], billing: 'subscription', available: false },
        { id: 'lm_studio', capabilities: ['writing'], billing: 'local', available: true },
        { id: 'openai', capabilities: ['writing'], billing: 'metered', available: true },
      ],
    });
    expect(blocked.ok).toBe(false);
  });

  it('keeps LM Studio as an explicit opt-in provider', () => {
    const selected = routeProvider({
      employee: {
        id: 'EMP-LOCAL',
        title: 'Computer Use Operator',
        organizationId: 'ORG-1',
        positionId: 'POS-1',
        unitId: 'UNIT-1',
        actorKind: 'virtual',
        status: 'active',
        preferredProviderId: 'lm_studio',
        allowedCapabilities: ['writing'],
      },
      requiredCapabilities: ['writing'],
      allowPaidFallback: false,
      allowImplicit: false,
      providers: [{ id: 'lm_studio', capabilities: ['writing'], billing: 'local', available: true }],
    });
    expect(selected).toEqual({ ok: true, providerId: 'lm_studio' });
  });

  it('prefers an existing employee over hiring', () => {
    const org = generateEntityId('ORG');
    const unit = generateEntityId('UNIT');
    const position = generateEntityId('POSITION');
    const engineer = generateEntityId('EMP');
    const snapshot = emptySnapshot();
    snapshot.employees.push(employee({
      id: engineer,
      title: 'Engineer',
      actorKind: 'virtual',
      organizationId: org,
      allowedCapabilities: ['code', 'tests'],
    }));
    const proposal = draftStaffingProposal({
      snapshot,
      id: generateEntityId('WFPROP'),
      organizationId: org,
      title: 'Staff the work',
      requiredCapabilities: ['code'],
      unitId: unit,
      positionId: position,
      hireId: generateEntityId('EMP'),
      hireTitle: 'Another engineer',
    });
    expect(proposal.operations).toEqual([]);
    expect(proposal.rationale).toContain('Engineer');
  });

  it('keeps business events when technical telemetry is compacted', () => {
    const events = [
      ...Array.from({ length: 3 }, (_, index) => ({
        id: `tech-${index}`,
        title: `telemetry ${index}`,
        organizationId: 'org',
        at: '2026-11-03T00:00:00.000Z',
        category: 'test_result',
        confidentiality: 'technical' as const,
      })),
      {
        id: 'decision',
        title: 'Approved the hire',
        organizationId: 'org',
        at: '2026-11-03T00:00:00.000Z',
        category: 'decision',
        confidentiality: 'business' as const,
      },
    ];
    const kept = compactTechnicalEvents(events, 1);
    expect(kept.filter((event) => event.confidentiality === 'technical')).toHaveLength(1);
    expect(kept.some((event) => event.id === 'decision')).toBe(true);
  });

  it('identical-work guard blocks only open duplicates; completed/canceled allow re-assign', () => {
    const id = ids();
    const snapshot = emptySnapshot();
    snapshot.employees.push(
      employee({
        id: id.cto,
        title: 'CTO',
        actorKind: 'virtual',
        organizationId: id.org,
        positionId: id.ctoPosition,
        unitId: id.unit,
        standingAuthority: ['delegate_task'],
        maxDelegationDepth: 3,
      }),
      employee({
        id: id.engineer,
        title: 'Software Engineer',
        actorKind: 'virtual',
        organizationId: id.org,
        positionId: id.engPosition,
        unitId: id.unit,
        reportsToEmployeeId: id.cto,
        status: 'active',
      }),
    );

    const title = 'Fix identical-work guard for completed Softeng rows';
    const hash = objectiveHash('', id.engineer, title);
    const makeTask = (
      taskId: string,
      lifecycle: NonNullable<NonNullable<WorkforceTask['assignment']>['lifecycle']>,
      status: string,
    ): WorkforceTask => ({
      id: taskId,
      title,
      status,
      assignment: {
        lifecycle,
        assigneeEmployeeId: id.engineer,
        supervisorEmployeeId: id.cto,
        objectiveHash: hash,
        workKind: 'software',
      },
    });

    const propose = (taskId: string) =>
      proposeDelegation({
        snapshot,
        supervisorId: id.cto,
        assigneeId: id.engineer,
        task: {
          id: taskId,
          title,
          status: 'inbox',
          assignment: { workKind: 'software', acceptanceCriteria: 'Re-assign succeeds after close.' },
        },
      });

    snapshot.tasks.push(makeTask(id.child, 'completed', 'completed'));
    const afterCompleted = propose(generateEntityId('TASK'));
    expect(afterCompleted.ok).toBe(true);

    snapshot.tasks.length = 0;
    snapshot.tasks.push(makeTask(id.child, 'canceled', 'cancelled'));
    const afterCanceled = propose(generateEntityId('TASK'));
    expect(afterCanceled.ok).toBe(true);

    snapshot.tasks.length = 0;
    snapshot.tasks.push(makeTask(id.child, 'completed', 'archived'));
    const afterArchived = propose(generateEntityId('TASK'));
    expect(afterArchived.ok).toBe(true);

    // Legacy Softeng rows sometimes closed on board status `done` while lifecycle lagged.
    snapshot.tasks.length = 0;
    snapshot.tasks.push(makeTask(id.child, 'executing', 'done'));
    const afterDoneStatus = propose(generateEntityId('TASK'));
    expect(afterDoneStatus.ok).toBe(true);

    snapshot.tasks.length = 0;
    snapshot.tasks.push(makeTask(id.child, 'delegated', 'rejected'));
    const afterRejected = propose(generateEntityId('TASK'));
    expect(afterRejected.ok).toBe(true);

    snapshot.tasks.length = 0;
    const openId = id.child;
    snapshot.tasks.push(makeTask(openId, 'delegated', 'planned'));
    const openDuplicate = propose(generateEntityId('TASK'));
    expect(openDuplicate.ok).toBe(false);
    if (!openDuplicate.ok) {
      expect(openDuplicate.message).toContain('Identical work is already assigned');
      expect(openDuplicate.message).toContain(openId);
    }
  });

  it('rejects a second dispatch while an execution is indeterminate', () => {
    const taskId = generateEntityId('TASK');
    const employeeId = generateEntityId('EMP');
    const snapshot = emptySnapshot();
    snapshot.tasks.push({
      id: taskId,
      title: 'Partial edit',
      status: 'in_progress',
      assignment: { lifecycle: 'executing', assigneeEmployeeId: employeeId, objectiveHash: 'same' },
    });
    snapshot.executions.push({
      id: generateEntityId('WFEXEC'),
      title: 'Partial edit',
      organizationId: 'org',
      assignmentTaskId: taskId,
      employeeId,
      providerId: 'copilot',
      processState: 'indeterminate',
      duplicateGuard: `${taskId}:same`,
      liveVerified: false,
    });
    const decision = evaluateDispatch(snapshot, taskId);
    expect(decision.callProvider).toBe(false);
    expect(decision.reason).toContain('already open');
  });

  it('queues Reach/Cana behind an executing Marq marketing run (workKind mutex) instead of silent stall', () => {
    const now = '2026-12-08T12:00:00.000Z';
    const marqId = generateEntityId('EMP');
    const reachId = generateEntityId('EMP');
    const marqTask = generateEntityId('TASK');
    const reachTask = generateEntityId('TASK');
    const snapshot = emptySnapshot();
    snapshot.employees.push(
      employee({
        id: marqId,
        title: 'Marketing Manager',
        name: 'Marq',
        actorKind: 'virtual',
        allowedCapabilities: ['marketing'],
        standingAuthority: ['delegate_task'],
      }),
      employee({
        id: reachId,
        title: 'Audience & Channel Researcher',
        name: 'Reach',
        actorKind: 'virtual',
        allowedCapabilities: ['research', 'marketing'],
        reportsToEmployeeId: marqId,
      }),
    );
    snapshot.tasks.push(
      {
        id: marqTask,
        title: 'PASD strategy campaign',
        status: 'in_progress',
        assignment: {
          lifecycle: 'executing',
          workKind: 'marketing',
          assigneeEmployeeId: marqId,
          acceptedAt: '2026-12-08T11:00:00.000Z',
        },
      },
      {
        id: reachTask,
        title: 'Channel research for PASD',
        status: 'backlog',
        assignment: {
          lifecycle: 'accepted',
          workKind: 'marketing',
          assigneeEmployeeId: reachId,
          acceptedAt: '2026-12-08T11:00:00.000Z',
        },
      },
    );
    const presence = derivePresence(snapshot, reachId, { now });
    expect(presence.presence).toBe('queued');
    expect(presence.note).toMatch(/Marq/i);
    expect(presence.note).toContain('PASD strategy campaign');
    expect(presence.nextAction).toMatch(/Marq/i);

    const blocked = evaluateDispatch(snapshot, reachTask);
    expect(blocked.callProvider).toBe(false);
    expect(blocked.processState).toBe('queued');
    expect(blocked.reason).toMatch(/Marq/i);
    expect(blocked.reason).toContain('PASD strategy campaign');
  });

  it('requires manuscript evidence before a virtual writing assignment completes', () => {
    const task: WorkforceTask = {
      id: generateEntityId('TASK'),
      title: 'Revise the chapter',
      status: 'founder_review',
      assignment: {
        lifecycle: 'awaiting_review',
        workKind: 'writing',
        evidence: [{ kind: 'revision', ref: 'manuscript-diff' }],
      },
    };
    expect(completionAllowed(task, false).ok).toBe(false);
    const reviewed = addIndependentReview(task, { kind: 'review', ref: 'editorial-note' });
    expect(completionAllowed(reviewed, false).ok).toBe(true);
  });

  it('does not change a reporting line when people collaborate across units', () => {
    const manager = generateEntityId('EMP');
    const writer = generateEntityId('EMP');
    const snapshot = emptySnapshot();
    snapshot.employees.push(
      employee({ id: manager, title: 'Editor', actorKind: 'human', reportsToEmployeeId: undefined }),
      employee({ id: writer, title: 'Writer', actorKind: 'virtual', reportsToEmployeeId: manager, unitId: 'editorial' }),
    );
    snapshot.teams.push({
      id: generateEntityId('TEAM'),
      title: 'Launch note',
      organizationId: 'org',
      objectiveTaskId: generateEntityId('TASK'),
      members: [
        { employeeId: writer, responsibility: 'author' },
        { employeeId: manager, responsibility: 'approver' },
      ],
    });
    expect(snapshot.employees.find((item) => item.id === writer)?.reportsToEmployeeId).toBe(manager);
    expect(snapshot.employees.find((item) => item.id === writer)?.unitId).toBe('editorial');
  });

  it('rolls a failed proposal back to the organization that existed before apply', () => {
    const proposalId = generateEntityId('WFPROP');
    const snapshot = emptySnapshot();
    snapshot.proposals.push({
      id: proposalId,
      title: 'Broken hire',
      organizationId: generateEntityId('ORG'),
      state: 'approved',
      operations: [{ op: 'hire', title: 'Ghost' }],
    });
    const applied = applyProposal(snapshot, proposalId);
    expect(applied.ok).toBe(false);
    expect(applied.snapshot.employees).toHaveLength(0);
    expect(applied.snapshot.proposals[0]?.state).toBe('failed');
    expect(applied.snapshot.proposals[0]?.failure).toContain('employeeId');
  });

  it('enforces the presence invariant: idle only when open assignment count is zero', () => {
    const empId = generateEntityId('EMP');
    const now = '2026-12-03T12:00:00.000Z';
    const base = emptySnapshot();
    base.employees.push(employee({ id: empId, title: 'Knorator', actorKind: 'virtual' }));

    // Zero open assignments (completed + canceled excluded) -> idle
    base.tasks.push(
      {
        id: generateEntityId('TASK'),
        title: 'Done work',
        status: 'completed',
        assignment: { lifecycle: 'completed', assigneeEmployeeId: empId },
      },
      {
        id: generateEntityId('TASK'),
        title: 'Canceled work',
        status: 'cancelled',
        assignment: { lifecycle: 'canceled', assigneeEmployeeId: empId },
      },
    );
    const idleResult = derivePresence(base, empId, { now });
    expect(idleResult.presence).toBe('idle');
    expect(idleResult.assignmentCount).toBe(0);
    expect(idleResult.reason).toBeTruthy();

    // Knorator-style case: accepted assignment with no execution -> queued within threshold, stalled past threshold, never idle.
    const knoratorTaskId = generateEntityId('TASK');
    const recentSnapshot = structuredClone(base);
    recentSnapshot.tasks.push({
      id: knoratorTaskId,
      title: 'Fix sidebar layout',
      status: 'backlog',
      assignment: {
        lifecycle: 'accepted',
        assigneeEmployeeId: empId,
        acceptedAt: '2026-12-03T11:55:00.000Z',
      },
    });
    const queuedResult = derivePresence(recentSnapshot, empId, { now });
    expect(queuedResult.presence).toBe('queued');
    expect(queuedResult.assignmentCount).toBe(1);
    expect(queuedResult.nextAction).toBeTruthy();

    const stalledSnapshot = structuredClone(base);
    stalledSnapshot.tasks.push({
      id: knoratorTaskId,
      title: 'Fix sidebar layout',
      status: 'backlog',
      assignment: {
        lifecycle: 'accepted',
        assigneeEmployeeId: empId,
        acceptedAt: '2026-12-03T11:00:00.000Z',
      },
    });
    const stalledResult = derivePresence(stalledSnapshot, empId, { now });
    expect(stalledResult.presence).toBe('stalled');
    expect(stalledResult.assignmentCount).toBe(1);
    expect(stalledResult.reason).toContain('threshold');
    expect(stalledResult.nextAction).toBeTruthy();

    // Invariant sweep across every open lifecycle (with no execution, idle execution, or completed execution)
    const openLifecycles = [
      'proposed',
      'accepted',
      'planned',
      'delegated',
      'executing',
      'awaiting_review',
      'revision_required',
      'failed',
      'paused',
      'blocked',
      'awaiting_credentials',
      'awaiting_approval',
      'indeterminate',
    ] as const;
    for (const lifecycle of openLifecycles) {
      for (const execState of [null, 'idle', 'completed'] as const) {
        const snap = emptySnapshot();
        const taskId = generateEntityId('TASK');
        snap.employees.push(employee({ id: empId, title: 'Staff', actorKind: 'virtual' }));
        snap.tasks.push({
          id: taskId,
          title: `Task (${lifecycle})`,
          status: 'in_progress',
          assignment: { lifecycle, assigneeEmployeeId: empId, acceptedAt: '2026-12-03T11:58:00.000Z' },
        });
        if (execState) {
          snap.executions.push({
            id: generateEntityId('WFEXEC'),
            title: 'Prior run',
            organizationId: 'org',
            assignmentTaskId: taskId,
            employeeId: empId,
            providerId: 'copilot',
            processState: execState,
          });
        }
        const derived = derivePresence(snap, empId, { now });
        expect(derived.assignmentCount).toBe(1);
        expect(derived.presence).not.toBe('idle');
        expect(derived.reason.length).toBeGreaterThan(0);
      }
    }
  });

  it('derives queued (naming blocking job), waiting_for_dependency (naming assignment), awaiting_your_approval, and blocked (reason + nextAction)', () => {
    const empId = generateEntityId('EMP');
    const now = '2026-12-03T12:00:00.000Z';

    // queued naming blocking job
    const queuedSnap = emptySnapshot();
    const blockingId = generateEntityId('TASK');
    const queuedId = generateEntityId('TASK');
    queuedSnap.employees.push(employee({ id: empId, title: 'Engineer', actorKind: 'virtual' }));
    queuedSnap.tasks.push(
      {
        id: blockingId,
        title: 'Refactor auth middleware',
        status: 'in_progress',
        assignment: { lifecycle: 'executing', assigneeEmployeeId: generateEntityId('EMP'), workKind: 'software' },
      },
      {
        id: queuedId,
        title: 'Add sidebar count badge',
        status: 'backlog',
        assignment: { lifecycle: 'accepted', assigneeEmployeeId: empId, workKind: 'software', acceptedAt: '2026-12-03T11:55:00.000Z' },
      },
    );
    const queued = derivePresence(queuedSnap, empId, { now });
    expect(queued.presence).toBe('queued');
    expect(queued.note).toContain('Refactor auth middleware');
    expect(queued.assignmentCount).toBe(1);

    // waiting_for_dependency naming blocking assignment
    const depSnap = emptySnapshot();
    const depId = generateEntityId('TASK');
    const childId = generateEntityId('TASK');
    depSnap.employees.push(employee({ id: empId, title: 'QA', actorKind: 'virtual' }));
    depSnap.tasks.push(
      {
        id: depId,
        title: 'Ship API schema v2',
        status: 'in_progress',
        assignment: { lifecycle: 'executing', assigneeEmployeeId: generateEntityId('EMP') },
      },
      {
        id: childId,
        title: 'Run integration suite',
        status: 'planned',
        dependsOn: [depId],
        assignment: { lifecycle: 'delegated', assigneeEmployeeId: empId },
      },
    );
    const waiting = derivePresence(depSnap, empId, { now });
    expect(waiting.presence).toBe('waiting_for_dependency');
    expect(waiting.note).toContain('Ship API schema v2');
    expect(waiting.nextAction).toContain('Ship API schema v2');

    // awaiting_your_approval
    const approvalSnap = emptySnapshot();
    approvalSnap.employees.push(employee({ id: empId, title: 'Writer', actorKind: 'virtual' }));
    approvalSnap.tasks.push({
      id: generateEntityId('TASK'),
      title: 'Publish Q4 release note',
      status: 'founder_review',
      assignment: { lifecycle: 'awaiting_approval', assigneeEmployeeId: empId },
    });
    const approval = derivePresence(approvalSnap, empId, { now });
    expect(approval.presence).toBe('awaiting_your_approval');
    expect(approval.nextAction).toContain('Approve');

    // blocked with reason and nextAction
    const blockedSnap = emptySnapshot();
    blockedSnap.employees.push(employee({ id: empId, title: 'Ops', actorKind: 'virtual' }));
    blockedSnap.tasks.push({
      id: generateEntityId('TASK'),
      title: 'Sync billing export',
      status: 'blocked',
      assignment: {
        lifecycle: 'blocked',
        assigneeEmployeeId: empId,
        blockedReason: 'Missing Stripe read-only API token.',
      },
    });
    const blocked = derivePresence(blockedSnap, empId, { now });
    expect(blocked.presence).toBe('blocked');
    expect(blocked.reason).toBe('Missing Stripe read-only API token.');
    expect(blocked.nextAction).toBeTruthy();
  });
});
